import { describe, expect, it } from 'vitest';
import { createLayout, startingAirport, type Structure } from './layout';
import { planDay } from './schedule';
import { freeFittingStand } from './simQueries';
import { createSimulation, stepSimulation, type Flight, type Simulation } from './simulation';

// The starting airport plus a second Runway with its own Taxiways and a Stand, joined to nothing else: two separate
// parts of the taxi network.
const base = startingAirport();
const island: Structure[] = [
  { kind: 'stand', id: '9', x: 8, y: 31, w: 2, h: 3, size: 'small', serves: 'terminal' },
  { kind: 'taxiway', x: 6, y: 34, w: 36, h: 3 },
  { kind: 'taxiway', x: 6, y: 37, w: 3, h: 3 },
  { kind: 'taxiway', x: 39, y: 37, w: 3, h: 3 },
  { kind: 'runway', x: 6, y: 40, w: 36, h: 4, length: 'medium', surface: 'asphalt' },
];
const layout = createLayout(base.width, base.height, [...base.structures, ...island]);
const mainTile = { x: 16, y: 12 }; // on the first airport's apron lane

const simWith = (crafted: Partial<Flight>, occupied: Record<string, string> = {}): Simulation => {
  const sim = createSimulation({
    layout,
    seed: 5,
    schedule: [{ id: 'A', type: 'C208', arrivalMinute: 1200 }],
  });
  return {
    ...sim,
    standOccupant: { ...sim.standOccupant, ...occupied },
    flights: sim.flights.map((f) => ({ ...f, ...crafted }) as Flight),
  };
};

describe('A taxi network in two parts', () => {
  it('gives an aircraft only Stands it can taxi to from where it is', () => {
    // every small-fitting Stand of the first airport taken: only the island's Stand is free
    const full = { '1': 'X', '2': 'X', '3': 'X' };
    const sim = simWith({}, full);
    const flight = sim.flights[0]!;
    expect(freeFittingStand(sim, flight)?.id).toBe('9');
    expect(freeFittingStand(sim, flight, undefined, mainTile)).toBeUndefined();
    expect(freeFittingStand(sim, flight, undefined, { x: 9, y: 34 })?.id).toBe('9');
  });

  it('does not crash when a Mayday landed with a Stand it cannot reach: it waits by its exit', () => {
    const sim = simWith(
      { phase: 'landing', phaseStart: 0, runway: 0, reverse: false, standId: '9', pendingOutcome: null },
      { '9': 'A' },
    );
    const next = stepSimulation({ ...sim, mayday: ['A'], clock: { minute: 12 * 60, pendingRealMs: 0 } });
    const a = next.flights.find((f) => f.id === 'A')!;
    expect(a.phase).toBe('taxiIn');
    expect(a.standId).toBeNull();
    expect(a.route).toHaveLength(1);
    expect(next.standOccupant['9']).toBeUndefined();
  });

  it('plays a whole Day without crashing', () => {
    const plan = planDay({ layout, week: 2, weekday: 3, seed: 11, includeOvernight: true });
    let sim = createSimulation({ layout, seed: 11, schedule: plan.schedule, askOnLowFuel: false });
    while (sim.clock.minute < 24 * 60) sim = stepSimulation(sim);
    expect(sim.movements).toBeGreaterThan(0);
  });
});
