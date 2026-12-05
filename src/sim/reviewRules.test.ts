import { describe, expect, it } from 'vitest';
import { checkChange, openBuild } from './build';
import { NO_CONTRACT_EFFECTS } from './contracts';
import { resolveEmergency } from './emergencyActions';
import { createLayout, startingAirport, type Structure } from './layout';
import { moneyWarnings } from './plan';
import { canRerollContracts, endDay, startLiveDay, startRun, type RunState } from './run';
import { planDay } from './schedule';
import { createSimulation, settleLandings, type Flight, type Simulation } from './simulation';

const base = startingAirport();
const runwayOf = (layout = base) => layout.structures.find((s) => s.kind === 'runway')!;
const swapRunway = (to: Partial<Extract<Structure, { kind: 'runway' }>>) =>
  createLayout(base.width, base.height, [
    ...base.structures.filter((s) => s.kind !== 'runway'),
    { ...(runwayOf() as Extract<Structure, { kind: 'runway' }>), ...to },
  ]);

describe('The Schedule', () => {
  it('brings no Medium or Large aircraft when the only Runway is a Grass strip', () => {
    const plan = planDay({ layout: swapRunway({ surface: 'grass' }), week: 2, weekday: 2, seed: 3 });
    const sizes = plan.forecast.turnedAwayDetail.filter((d) => d.reason === 'noFittingRunway').map((d) => d.size);
    expect(sizes).toContain('medium');
    expect(plan.schedule.every((f) => !['A320', 'B738', 'B738F', 'B77W', 'A350', 'B748F'].includes(f.type))).toBe(true);
  });

  it('brings no Night Mail extras without a Lit Runway', () => {
    const contracts = {
      ...NO_CONTRACT_EFFECTS,
      extras: [{ share: 0.2, purpose: 'cargo' as const, window: [20 * 60, 21 * 60 + 45] as const }],
    };
    const evening = (layout = base) =>
      planDay({ layout, week: 2, weekday: 2, seed: 3, contracts }).schedule.filter(
        (f) => !f.overnight && f.arrivalMinute >= 20 * 60,
      ).length;
    expect(evening(swapRunway({ surface: 'lit' }))).toBeGreaterThan(evening(base));
  });
});

describe('Build Mode', () => {
  it('will not demolish the last Runway aircraft can use', () => {
    const extra: Structure = { kind: 'runway', x: 6, y: 40, w: 36, h: 4, length: 'medium', surface: 'asphalt' };
    const run: RunState = {
      ...startRun(1),
      layout: createLayout(base.width, base.height, [...base.structures, extra]),
      money: 1e6,
    };
    const session = openBuild(run);
    const used = session.layout.structures.find((s) => s.kind === 'runway' && s.y === 24)!;
    const check = checkChange(session, { kind: 'remove', structure: used });
    expect(check.items.find((i) => i.label === 'Leaves a Runway aircraft can use')?.ok).toBe(false);
  });
});

describe('The end of a Day', () => {
  it('counts a landing still rolling out at 24:00, but not one about to go around', () => {
    const sim = createSimulation({
      layout: base,
      seed: 2,
      schedule: [
        { id: 'A', type: 'A320', arrivalMinute: 1200 },
        { id: 'B', type: 'A320', arrivalMinute: 1200 },
      ],
    });
    const rolling: Simulation = {
      ...sim,
      flights: sim.flights.map(
        (f) => ({ ...f, phase: 'landing', pendingOutcome: f.id === 'B' ? 'goAround' : null }) as Flight,
      ),
    };
    const settled = settleLandings(rolling);
    expect(settled.movements).toBe(sim.movements + 1);
    expect(settled.movementsByHour[23]).toBe(1);
  });

  it('reports no busiest hour for a Day without Movements', () => {
    const run = startRun(1);
    const live = startLiveDay(run);
    const next = endDay(run, { ...live, flights: [], clock: { ...live.clock, minute: 24 * 60 } });
    expect(next.history[next.history.length - 1]!.busiestHour).toBe(-1);
  });

  it('puts an overnight aircraft in a Holding Bay when no Stand is free in the morning', () => {
    // two Medium passenger aircraft, one Medium Terminal Stand
    const sim = createSimulation({
      layout: base,
      seed: 2,
      schedule: ['A', 'B'].map((id) => ({ id, type: 'A320' as const, arrivalMinute: 0, overnight: true })),
    });
    const [a, b] = sim.flights;
    expect(a!.phase).toBe('onStand');
    expect(b!.phase).toBe('inBay');
    expect(b!.unloaded).toBe(true); // its Arrival Fee was paid yesterday
  });

  it('warns that the Quota cannot be met only when the overnight aircraft do not make up for it', () => {
    const run: RunState = { ...startRun(1), dayIndex: 3, weekday: 3 };
    const quota = (r: RunState) => moneyWarnings(r).some((w) => w.kind === 'quota');
    const overnight = Array.from({ length: 400 }, (_, i) => ({
      id: `N${i}`,
      type: 'C208' as const,
      arrivalMinute: 0,
      overnight: true,
    }));
    // no Stands: no flight comes, so the Schedule alone can't reach the Quota
    const noStands = createLayout(
      base.width,
      base.height,
      base.structures.filter((s) => s.kind !== 'stand'),
    );
    const starved = { ...run, layout: noStands };
    expect(quota(starved)).toBe(true);
    expect(quota({ ...starved, overnight })).toBe(false);
  });
});

describe('Emergencies', () => {
  it('lets a Mayday aircraft saved by the second roll land instead of going around', () => {
    for (let seed = 1; seed < 50; seed++) {
      const sim = createSimulation({
        layout: base,
        seed,
        controllerTrainingLevel: 5,
        schedule: [{ id: 'A', type: 'A320', arrivalMinute: 1200 }],
      });
      const alerted: Simulation = {
        ...sim,
        mayday: ['A'],
        pendingAlert: { kind: 'emergency', flightId: 'A', minute: sim.clock.minute },
        flights: sim.flights.map((f) => ({ ...f, phase: 'landing', pendingOutcome: 'crash' }) as Flight),
      };
      const after = resolveEmergency(alerted).flights[0]!;
      if (after.pendingOutcome === 'crash') continue; // not saved on this seed
      expect(after.pendingOutcome).toBeNull();
      return;
    }
    throw new Error('no seed saved the aircraft');
  });
});

describe('Airline Contracts', () => {
  it('can only be rerolled while other Contracts are left to offer', () => {
    const run = { ...startRun(1), contractOffer: [{ id: 'nightMail', tier: 1 }] } as RunState;
    expect(canRerollContracts(run)).toBe(true);
    expect(canRerollContracts({ ...run, contractOffer: null })).toBe(false);
  });
});
