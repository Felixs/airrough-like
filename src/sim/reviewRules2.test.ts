// Rules fixed after the second project review.
import { describe, expect, it } from 'vitest';
import { applyChange, checkChange, confirmBuild, openBuild } from './build';
import { contractEffects, feeBonus, NO_CONTRACT_EFFECTS } from './contracts';
import { emptyMeta } from './meta';
import { createLayout, findOverlaps, startingAirport, type Structure } from './layout';
import { nightRunwayFor, parseSeed, runInfo, startLiveDay, startRun, type RunState } from './run';
import { blockMinutes } from './simQueries';
import { planDay } from './schedule';
import { carryOver, createSimulation, stepSimulation, useAction, type Flight, type Simulation } from './simulation';

const base = startingAirport();
const taxiway: Structure = { kind: 'taxiway', x: 20, y: 28, w: 3, h: 3 };
const runwayOf = (layout = base) => layout.structures.find((s) => s.kind === 'runway')!;

describe('Build Mode money', () => {
  it('refunds a Taxiway at what it cost, with Cheaper Taxiways too', () => {
    const run = { ...startRun(1, { ...emptyMeta(), boosts: { cheaperTaxiways: 3 } }), money: 1e6 };
    const session = openBuild(run);
    const paid = checkChange(session, { kind: 'add', structure: taxiway }).cost;
    const built = confirmBuild(applyChange(session, { kind: 'add', structure: taxiway }));
    const refund = checkChange(openBuild(built), { kind: 'remove', structure: taxiway }).cost;
    expect(paid).toBeGreaterThan(0);
    expect(-refund).toBe(paid);
  });

  it('clears the Debt when a refund pays it off', () => {
    const built = confirmBuild(
      applyChange(openBuild({ ...startRun(1), money: 1e6 }), { kind: 'add', structure: taxiway }),
    );
    const broke: RunState = { ...built, money: -100, inDebt: true };
    const after = confirmBuild(applyChange(openBuild(broke), { kind: 'remove', structure: taxiway }));
    expect(after.money).toBeGreaterThan(0);
    expect(after.inDebt).toBe(false);
  });
});

describe('Keeping a usable Runway', () => {
  const session = openBuild({ ...startRun(1), money: 1e6 });
  const failed = (c: ReturnType<typeof checkChange>) =>
    c.items.find((i) => i.label === 'Leaves a Runway aircraft can use');

  it('will not demolish the Runway’s only connector on one side', () => {
    const connector = session.layout.structures.find((s) => s.kind === 'taxiway' && s.x === 6 && s.y === 21)!;
    expect(failed(checkChange(session, { kind: 'remove', structure: connector }))?.ok).toBe(false);
  });

  it('will not move the Runway away from its connectors', () => {
    const runway = runwayOf(session.layout);
    const check = checkChange(session, { kind: 'move', from: runway, to: { ...runway, y: 40 } });
    expect(failed(check)?.ok).toBe(false);
  });
});

describe('The Starting Holding Bay Boost', () => {
  it('puts the third Bay on free ground', () => {
    const run = startRun(1, { ...emptyMeta(), boosts: { startingHoldingBay: 1 } });
    expect(run.layout.holdingBays).toHaveLength(3);
    expect(findOverlaps(run.layout)).toEqual([]);
  });
});

describe('Seeds', () => {
  it('read back from a pasted bug-report line, and nothing from a typo', () => {
    expect(parseSeed(runInfo(startRun(42), 'dev'))).toBe(42);
    expect(parseSeed(runInfo({ ...startRun(123456), week: 2, dayIndex: 8 }, 'abc1234'))).toBe(123456);
    expect(parseSeed('Seed 42')).toBe(42);
    for (const typo of ['1.5', '-42', '12abc34', '1e3']) expect(parseSeed(typo)).toBeNull();
  });
});

describe('Night Runways', () => {
  const lit = (layout = base) => ({ ...startRun(1), layout });
  const litLayout = (connected: boolean) =>
    createLayout(base.width, base.height, [
      ...base.structures.filter((s) => s.kind !== 'runway' && (connected || !(s.kind === 'taxiway' && s.y === 21))),
      { ...(runwayOf() as Extract<Structure, { kind: 'runway' }>), surface: 'lit' },
    ]);

  it('need Taxiway connectors and no Power outage', () => {
    expect(nightRunwayFor(lit(litLayout(true)))('medium')).toBe(true);
    expect(nightRunwayFor(lit(litLayout(false)))('medium')).toBe(false);
  });

  it('a Power outage keeps the Night Mail extras away', () => {
    const contracts = {
      ...NO_CONTRACT_EFFECTS,
      extras: [{ share: 0.2, purpose: 'cargo' as const, window: [20 * 60, 21 * 60 + 45] as const }],
    };
    const evening = (twist: { family: 'infrastructure'; severity: number } | null) =>
      planDay({ layout: litLayout(true), week: 2, weekday: 2, seed: 3, contracts, twist }).schedule.filter(
        (f) => !f.overnight && f.arrivalMinute >= 20 * 60,
      ).length;
    expect(evening({ family: 'infrastructure', severity: 4 })).toBeLessThan(evening(null));
  });

  it('the Forecast shows no peak hour when no flight comes', () => {
    const noStands = createLayout(
      base.width,
      base.height,
      base.structures.filter((s) => s.kind !== 'stand'),
    );
    expect(planDay({ layout: noStands, week: 1, weekday: 0, seed: 1 }).forecast.peakHour).toBe(-1);
  });
});

describe('Landings and go-arounds', () => {
  const sim = createSimulation({
    layout: base,
    seed: 2,
    schedule: [
      { id: 'A', type: 'A320', arrivalMinute: 1200 },
      { id: 'B', type: 'A320', arrivalMinute: 1200 },
    ],
  });

  it('a landing about to go around at 24:00 does not stay overnight', () => {
    const rolling: Simulation = {
      ...sim,
      flights: sim.flights.map(
        (f) => ({ ...f, phase: 'landing', pendingOutcome: f.id === 'B' ? 'goAround' : null }) as Flight,
      ),
    };
    expect(carryOver(rolling).map((f) => f.id)).toEqual(['A']);
  });

  it('running out of fuel in Holding after a go-around blocks no Runway', () => {
    const dry: Simulation = {
      ...sim,
      clock: { minute: 12 * 60, pendingRealMs: 0 },
      flights: sim.flights.map(
        (f) => ({ ...f, phase: 'holding', fuelMinutes: 0, runway: 0, phaseStart: 700 }) as Flight,
      ),
    };
    const next = stepSimulation(dry);
    expect(next.crashes).toBeGreaterThan(0);
    expect(next.runwayBlockedUntil[0] ?? 0).toBeLessThanOrEqual(12 * 60);
  });
});

describe('Boosts and Contracts that were untested', () => {
  it('Shorter Cooldowns shorten an Emergency Action’s cooldown', () => {
    const layout = createLayout(base.width, base.height, [
      ...base.structures,
      { kind: 'supportBuilding', role: 'adminOffice', x: 8, y: 26, w: 3, h: 2 },
    ]);
    let s = createSimulation({
      layout,
      seed: 1,
      cooldownFactor: 0.8,
      schedule: [{ id: 'H', type: 'B77W', arrivalMinute: 360 }],
    });
    while (s.clock.minute < 400 && !s.pendingAlert) s = stepSimulation(s);
    expect(useAction(s, 'manualDivert', 'H').cooldownUntil.manualDivert).toBe(s.clock.minute + 60 * 0.8);
  });

  it('Faster Fire Crews shorten every blockage', () => {
    const plain = startLiveDay(startRun(1));
    const fast = startLiveDay(
      startRun(1, { ...emptyMeta(), unlocks: ['fireRescueStation'], boosts: { fasterFireCrews: 2 } }),
    );
    expect(fast.blockageFactor).toBeCloseTo(0.8);
    expect(blockMinutes(fast, 60)).toBeCloseTo(blockMinutes(plain, 60) * 0.8);
  });

  it('Night Mail pays double for Cargo after 20:00; Holiday Charter more for Passengers on the Rush Day only', () => {
    const mail = contractEffects([{ id: 'nightMail', tier: 1 }]);
    expect(feeBonus(mail, 'cargo', 'small', 20 * 60, 2)).toBeCloseTo(2);
    expect(feeBonus(mail, 'cargo', 'small', 19 * 60, 2)).toBe(1);
    expect(feeBonus(mail, 'passenger', 'small', 21 * 60, 2)).toBe(1);
    const charter = contractEffects([{ id: 'holidayCharter', tier: 1 }]);
    expect(feeBonus(charter, 'passenger', 'medium', 600, 5)).toBeCloseTo(1.3);
    expect(feeBonus(charter, 'passenger', 'medium', 600, 2)).toBe(1);
  });
});
