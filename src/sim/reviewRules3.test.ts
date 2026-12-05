// Rules fixed after the third project review.
import { describe, expect, it } from 'vitest';
import { AIRCRAFT_TYPES } from './aircraft';
import { applyChange, checkChange, confirmBuild, openBuild } from './build';
import { CONTRACTS, NO_CONTRACT_EFFECTS } from './contracts';
import { HOURS } from './simTuning';
import { STEP_MINUTES } from './clock';
import { emptyMeta } from './meta';
import { createLayout, findOverlaps, startingAirport, type Structure } from './layout';
import { moneyWarnings } from './plan';
import {
  canRerollContracts,
  dayTwists,
  endDay,
  hasNightRunway,
  nightRunwayFor,
  rerollContracts,
  startLiveDay,
  startRun,
  type RunState,
} from './run';
import { planDay } from './schedule';
import { createSimulation, stepSimulation, type Flight, type Simulation } from './simulation';
import { reachableSpotsOf } from './taxi';
import { powerOutage } from './twists';

const base = startingAirport();
const taxiway: Structure = { kind: 'taxiway', x: 20, y: 28, w: 3, h: 3 };
type RunwayStructure = Extract<Structure, { kind: 'runway' }>;
const runwayOf = (layout = base) => layout.structures.find((s) => s.kind === 'runway') as RunwayStructure;
const withRunway = (to: Partial<RunwayStructure>, keepConnectors = true) =>
  createLayout(base.width, base.height, [
    ...base.structures.filter((s) => s.kind !== 'runway' && (keepConnectors || !(s.kind === 'taxiway' && s.y === 21))),
    { ...runwayOf(), ...to },
  ]);
const built = (run: RunState, s: Structure) => confirmBuild(applyChange(openBuild(run), { kind: 'add', structure: s }));

describe('Build Mode in Debt', () => {
  const rich = { ...startRun(1), money: 1e6 };
  const withTwo = built(built(rich, taxiway), { ...taxiway, x: 24 });
  const broke: RunState = { ...withTwo, money: -1e5, inDebt: true };

  it('still lets the Player demolish step by step and move things', () => {
    const session = openBuild(broke);
    const once = applyChange(session, { kind: 'remove', structure: taxiway });
    const twice = applyChange(once, { kind: 'remove', structure: { ...taxiway, x: 24 } });
    const after = confirmBuild(twice);
    expect(after.money).toBeGreaterThan(broke.money);
    expect(after.inDebt).toBe(true); // not paid off yet
    const move = checkChange(session, { kind: 'move', from: taxiway, to: { ...taxiway, x: 28 } });
    expect(move.ok).toBe(true);
  });

  it('builds nothing that costs money while the Debt stays', () => {
    const check = checkChange(openBuild(broke), { kind: 'add', structure: { ...taxiway, x: 28 } });
    expect(check.items.find((i) => i.label === 'Not in Debt')?.ok).toBe(false);
  });

  it('builds once a pending refund has paid the Debt off', () => {
    const slightly: RunState = { ...withTwo, money: -10, inDebt: true };
    const refunded = applyChange(openBuild(slightly), { kind: 'remove', structure: taxiway });
    const check = checkChange(refunded, { kind: 'add', structure: { ...taxiway, x: 28 } });
    expect(check.items.find((i) => i.label === 'Not in Debt')).toBeUndefined();
  });
});

describe('Night Mail', () => {
  // a Short Lit Runway with its own Taxiways next to the Medium unlit one: it only serves Small aircraft
  const shortLit: Structure[] = [
    { kind: 'taxiway', x: 6, y: 34, w: 36, h: 3 },
    { kind: 'taxiway', x: 6, y: 37, w: 3, h: 3 },
    { kind: 'taxiway', x: 39, y: 37, w: 3, h: 3 },
    { kind: 'runway', x: 6, y: 40, w: 36, h: 4, length: 'short', surface: 'lit' },
  ];
  const layout = createLayout(base.width, base.height, [...base.structures, ...shortLit]);
  const contracts = {
    ...NO_CONTRACT_EFFECTS,
    extras: [
      {
        share: 0.3,
        purpose: 'cargo' as const,
        window: [20 * 60, 21 * 60 + 45] as const,
        mix: { small: 0.5, medium: 0.5, large: 0 },
      },
    ],
  };
  const evening = (size: string, withExtras: boolean) =>
    planDay({ layout, week: 2, weekday: 2, seed: 3, ...(withExtras ? { contracts } : {}) }).schedule.filter(
      (f) => !f.overnight && f.arrivalMinute >= HOURS.dusk && AIRCRAFT_TYPES[f.type].size === size,
    ).length;

  it('brings evening extras only in sizes a Lit Runway serves', () => {
    expect(evening('small', true)).toBeGreaterThan(evening('small', false));
    expect(evening('medium', true)).toBe(evening('medium', false));
  });

  it('is offered only with a Lit Runway that has Taxiway connectors', () => {
    expect(hasNightRunway({ ...startRun(1), layout: withRunway({ surface: 'lit' }) })).toBe(true);
    expect(hasNightRunway({ ...startRun(1), layout: withRunway({ surface: 'lit' }, false) })).toBe(false);
  });
});

describe('Night Runways and the dusk warning', () => {
  // a Day with a Power outage: the first one found
  const outageRun = (() => {
    for (let seed = 1; seed < 500; seed++)
      for (let week = 1; week <= 4; week++)
        for (let weekday = 0; weekday < 7; weekday++) {
          const run: RunState = { ...startRun(seed), layout: withRunway({ surface: 'lit' }), week, weekday };
          if (powerOutage(dayTwists(run))) return run;
        }
    throw new Error('no Day with a Power outage');
  })();
  const dark = (run: RunState) => moneyWarnings(run).find((w) => w.kind === 'dark');

  it('a Power outage leaves no Night Runway, and the warning says why', () => {
    expect(nightRunwayFor(outageRun)('small')).toBe(false);
    const warning = dark(outageRun);
    expect(warning?.title).toMatch(/Power outage/);
    expect(warning?.upgrade).toBeNull();
  });

  it('names a Lit Runway without connectors instead of asking to buy Lit again', () => {
    // the Medium Runway works; a second, Lit one lies on its own without Taxiways
    const loose: Structure = { kind: 'runway', x: 6, y: 40, w: 36, h: 4, length: 'medium', surface: 'lit' };
    const layout = createLayout(base.width, base.height, [...base.structures, loose]);
    const run: RunState = { ...startRun(3), layout, week: 1, weekday: 0 };
    expect(dark(run)?.title).toMatch(/no Taxiway connectors/);
    expect(nightRunwayFor(run)('small')).toBe(false);
  });
});

describe('Contracts', () => {
  it('cannot be rerolled once no other Contract is left to offer', () => {
    const repeatable = CONTRACTS.filter((c) => c.repeatable).map((c) => ({ id: c.id, tier: 1 }));
    const signed = CONTRACTS.filter((c) => !c.repeatable).map((c) => ({ id: c.id, tier: 1 }));
    const run = { ...startRun(1), money: 1e6, contracts: signed, contractOffer: repeatable } as RunState;
    expect(canRerollContracts(run)).toBe(false);
    expect(() => rerollContracts(run)).toThrow();
  });
});

describe('The Live Day takes what the Run paid for', () => {
  const withBuilding = (run: RunState, role: Extract<Structure, { kind: 'supportBuilding' }>['role']): RunState => ({
    ...run,
    layout: createLayout(run.layout.width, run.layout.height, [
      ...run.layout.structures,
      { kind: 'supportBuilding', role, x: 2, y: 14, w: 3, h: 2 },
    ]),
  });

  it('Fire & Rescue levels only with the Station', () => {
    const run = { ...startRun(1), fireRescueLevel: 2 };
    expect(startLiveDay(run).fireRescueLevel).toBe(0);
    expect(startLiveDay(withBuilding(run, 'fireRescueStation')).fireRescueLevel).toBe(2);
  });

  it('the Weather Station and the De-icing Pad soften a weather Day', () => {
    let run: RunState | null = null;
    for (let seed = 1; seed < 5000 && !run; seed++) {
      const r = { ...startRun(seed), week: 2, weekday: 1 };
      if (dayTwists(r).some((t) => t.family === 'weather')) run = r;
    }
    if (!run) throw new Error('no weather Day');
    const extra = (r: RunState) => startLiveDay(r).riskMultiplier - 1;
    expect(extra(run)).toBeGreaterThan(0);
    expect(extra(withBuilding(run, 'deIcingPad'))).toBeCloseTo(extra(run) * 0.7);
    expect(extra({ ...run, towerModules: { ...run.towerModules, weatherStation: 3 } })).toBeLessThan(extra(run));
  });
});

describe('The end of a Day', () => {
  const sim = createSimulation({
    layout: base,
    seed: 2,
    schedule: [
      { id: 'A', type: 'A320', arrivalMinute: 1200 },
      { id: 'B', type: 'A320', arrivalMinute: 1200 },
      { id: 'L', type: 'B77W', arrivalMinute: 1200 },
    ],
  });
  const last = HOURS.curfew - STEP_MINUTES;
  const rolling = (outcomes: Record<string, Flight['pendingOutcome']>): Simulation => ({
    ...sim,
    clock: { minute: last, pendingRealMs: 0 },
    flights: sim.flights.map(
      (f) =>
        ({
          ...f,
          phase: 'landing',
          phaseStart: last,
          runway: 0,
          landedSeq: 1,
          pendingOutcome: outcomes[f.id] ?? null,
        }) as Flight,
    ),
  });

  it('a landing about to go around at 24:00 is Diverted (Curfew); one about to crash crashes', () => {
    const next = stepSimulation(rolling({ A: 'goAround', B: 'crash' }));
    expect(next.flights.find((f) => f.id === 'A')!.phase).toBe('diverted');
    expect(next.events.some((e) => e.kind === 'diversion' && e.flightId === 'A' && e.reason === 'curfew')).toBe(true);
    expect(next.flights.find((f) => f.id === 'B')!.phase).toBe('crashed');
    expect(next.crashes).toBe(sim.crashes + 1);
  });

  it('a landing that counts at 24:00 also counts as landed, and as a Large landing', () => {
    const run = startRun(1);
    const played = rolling({ A: 'goAround', B: 'crash' });
    const next = endDay(run, { ...played, clock: { minute: HOURS.curfew, pendingRealMs: 0 } });
    const report = next.history.at(-1)!;
    expect(report.landed?.passenger ?? 0).toBeGreaterThanOrEqual(1); // L (A is going around, B crashing)
    expect(next.stats.largeLandings).toBe(run.stats.largeLandings + 1);
  });
});

describe('A daytime departure', () => {
  it('never takes off from a Runway it does not fit', () => {
    const grass = withRunway({ surface: 'grass' });
    let s = createSimulation({
      layout: grass,
      seed: 4,
      schedule: [{ id: 'H', type: 'A320', arrivalMinute: 0, overnight: true }],
    });
    while (s.clock.minute < 14 * 60) s = stepSimulation(s);
    expect(s.flights[0]!.phase).not.toBe('departed');
    expect(s.movements).toBe(0);
  });
});

describe('The Starting Holding Bay Boost', () => {
  it('puts its Bay on free ground aircraft can reach, off the Cargo Hub frontage', () => {
    const run = startRun(1, { ...emptyMeta(), boosts: { startingHoldingBay: 1 } });
    expect(findOverlaps(run.layout)).toEqual([]);
    const b3 = run.layout.holdingBays.find((b) => b.id === 'B3')!;
    const hub = run.layout.structures.find((s) => s.kind === 'cargoHub')!;
    expect(b3.x >= hub.x + hub.w || b3.x + b3.w <= hub.x).toBe(true);
    expect(reachableSpotsOf(run.layout).has('B3')).toBe(true);
  });
});
