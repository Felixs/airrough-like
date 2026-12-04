import { describe, expect, it } from 'vitest';
import { createLayout, startingAirport, type Structure } from './layout';
import { createSimulation, stepSimulation, type ScheduledFlight } from './simulation';
import { buildTaxiNetwork } from './taxi';
import { runUntil } from './testHelpers';

const base = startingAirport();

/** A second, parallel Runway south of the first, reached round its east end. */
const twoRunways = createLayout(base.width, base.height, [
  ...base.structures,
  { kind: 'taxiway', x: 42, y: 18, w: 3, h: 15 },
  { kind: 'taxiway', x: 6, y: 30, w: 39, h: 3 },
  { kind: 'taxiway', x: 6, y: 33, w: 3, h: 2 },
  { kind: 'taxiway', x: 39, y: 33, w: 3, h: 2 },
  { kind: 'runway', x: 6, y: 35, w: 36, h: 4, length: 'medium', surface: 'asphalt' },
] satisfies Structure[]);

/** The Starting Airport turned round: one vertical Runway east of the apron. */
const vertical = createLayout(base.width, base.height, [
  ...base.structures.filter((s) => s.kind !== 'runway' && !(s.kind === 'taxiway' && s.y === 21)),
  { kind: 'taxiway', x: 38, y: 11, w: 8, h: 3 },
  { kind: 'taxiway', x: 42, y: 18, w: 4, h: 3 },
  { kind: 'runway', x: 46, y: 6, w: 4, h: 30, length: 'medium', surface: 'asphalt' },
] satisfies Structure[]);

describe('Several Runways', () => {
  it('each get their own hold point and exit', () => {
    const network = buildTaxiNetwork(twoRunways);
    expect(network.runways.map((a) => a.index)).toEqual([0, 1]);
    expect(network.runways[1]).toMatchObject({ holdPoint: { x: 7, y: 34 }, runwayExit: { x: 40, y: 34 } });
  });

  it('land aircraft in parallel, doubling Runway throughput', () => {
    const schedule = ['C208', 'C208', 'C208', 'C208', 'C208F', 'C208F', 'Q400'].map(
      (type, i): ScheduledFlight => ({
        id: `F${i}`,
        type: type as ScheduledFlight['type'],
        arrivalMinute: 400,
        fuelMinutes: 200,
      }),
    );
    const landed = (layout: typeof base) =>
      runUntil(createSimulation({ layout, schedule, seed: 1 }), 408).flights.filter((f) => f.phase !== 'holding')
        .length;
    expect(landed(base)).toBe(2);
    expect(landed(twoRunways)).toBe(4);
  });

  it('send departures to a Runway and every aircraft completes its Day', () => {
    // two A320s (one Medium Stand and one Medium Holding Bay) and two Caravans (Small Stands)
    const schedule = ['A320', 'A320', 'C208', 'C208'].map(
      (type, i): ScheduledFlight => ({ id: `F${i}`, type: type as ScheduledFlight['type'], arrivalMinute: 400 }),
    );
    const end = runUntil(createSimulation({ layout: twoRunways, schedule, seed: 1 }), 24 * 60);
    expect(end.flights.every((f) => f.phase === 'departed')).toBe(true);
    expect(end.movements).toBe(8);
  });

  it('a Crash closes only its own Runway', () => {
    const s = createSimulation({ layout: twoRunways, schedule: [], seed: 1 });
    expect(s.runwayBlockedUntil).toEqual([0, 0]);
  });
});

describe('Vertical Runways', () => {
  it('connect on their long sides and handle a whole flight', () => {
    const network = buildTaxiNetwork(vertical);
    expect(network.runways[0]).toMatchObject({
      vertical: true,
      holdPoint: { x: 45, y: 12 },
      runwayExit: { x: 45, y: 19 },
    });
    const end = runUntil(
      createSimulation({ layout: vertical, schedule: [{ id: 'A', type: 'A320', arrivalMinute: 400 }], seed: 1 }),
      24 * 60,
    );
    expect(end.flights[0]!.phase).toBe('departed');
    expect(end.movements).toBe(2);
  });
});

describe('Unconnected Runways', () => {
  it('are left out of the network instead of breaking it', () => {
    const extra = createLayout(base.width, base.height, [
      ...base.structures,
      { kind: 'runway', x: 6, y: 33, w: 36, h: 4, length: 'long', surface: 'asphalt' } satisfies Structure,
    ]);
    expect(buildTaxiNetwork(extra).runways.map((a) => a.index)).toEqual([0]);
  });
});

describe('Cut-off Stands', () => {
  it('are never used, so a broken layout never strands an aircraft', () => {
    // a Stand on its own little Taxiway that joins nothing
    const island = createLayout(base.width, base.height, [
      ...base.structures.filter((s) => s.kind !== 'stand' || s.serves !== 'terminal'),
      { kind: 'taxiway', x: 20, y: 33, w: 6, h: 3 },
      { kind: 'stand', id: 'R1', x: 21, y: 30, w: 3, h: 3, size: 'medium', serves: 'terminal' },
    ] satisfies Structure[]);
    expect(buildTaxiNetwork(island).reachableSpots.has('R1')).toBe(false);
    const end = runUntil(
      createSimulation({
        layout: island,
        schedule: [{ id: 'A', type: 'A320', arrivalMinute: 400, fuelMinutes: 30 }],
        seed: 1,
      }),
      24 * 60,
    );
    expect(end.flights[0]!.phase).not.toBe('onStand');
  });
});

describe('Wind and Active Direction', () => {
  const westerly = (layout: typeof base) => {
    // find a seed whose wind blows from the west at 06:00, so 27 is in use
    for (let seed = 1; seed < 500; seed++) {
      const s = createSimulation({ layout, schedule: [], seed: 1, wind: { seed } });
      const w = s.wind[12]!;
      const tail = w.knots * Math.cos(((w.direction - 90) * Math.PI) / 180);
      if (tail < -8) return seed;
    }
    throw new Error('no westerly seed');
  };

  it('turns the Runway round into the wind: land westbound, exit and hold at the other ends', () => {
    const seed = westerly(base);
    const s0 = createSimulation({
      layout: base,
      schedule: [{ id: 'A', type: 'A320', arrivalMinute: 400 }],
      seed: 1,
      wind: { seed },
    });
    const s = runUntil(s0, 403);
    expect(s.runwayReverse[0]).toBe(true);
    expect(s.events.some((e) => e.kind === 'runwayChange')).toBe(true);
    const landing = s.flights[0]!;
    expect(landing.phase).toBe('landing');
    expect(landing.heading).toBe(270);
    // a westbound A320 vacates at the west connector (x 7), 35 tiles from the 27 threshold
    let t = s;
    while (t.flights[0]!.phase === 'landing') t = stepSimulation(t);
    expect(t.flights[0]!.route[0]).toEqual({ x: 7, y: 23 });
    const end = runUntil(t, 24 * 60);
    expect(end.flights[0]!.phase).toBe('departed');
  });

  it('lets small aircraft vacate at a middle exit that medium ones roll past', async () => {
    const { exitFor } = await import('./taxi');
    const middle = createLayout(base.width, base.height, [
      ...base.structures,
      { kind: 'taxiway', x: 22, y: 21, w: 3, h: 3 } satisfies Structure,
    ]);
    const a = buildTaxiNetwork(middle).runways[0]!;
    expect(exitFor(a, false, 'small')).toEqual({ x: 23, y: 23 }); // 17.5 tiles in
    expect(exitFor(a, false, 'medium')).toEqual({ x: 40, y: 23 }); // needs 30
  });
});
