import { describe, expect, it } from 'vitest';
import { addPending, confirmBuild, newHoldingBay, newStand, openBuild, placementChecks } from './build';
import { startRun } from './run';
import { emptyMeta } from './meta';
import { planDay } from './schedule';
import { buildTaxiNetwork, routeToStand } from './taxi';

const run = () => ({ ...startRun(1, emptyMeta()), money: 500_000 });
const failing = (session: ReturnType<typeof openBuild>, s: Parameters<typeof placementChecks>[1]) =>
  placementChecks(session, s)
    .items.filter((c: { ok: boolean }) => !c.ok)
    .map((c: { label: string }) => c.label);

describe('Stand footprints', () => {
  it('are 3 tiles deep and 2 / 3 / 4 wide by Size Class, opening onto the Taxiway below', () => {
    const session = openBuild(run());
    expect(newStand(session, { x: 15, y: 8 }, 'small', 'terminal')).toMatchObject({
      kind: 'stand',
      w: 2,
      h: 3,
      size: 'small',
      serves: 'terminal',
    });
    expect(newStand(session, { x: 35, y: 8 }, 'large', 'cargoHub')).toMatchObject({ w: 4, h: 3 });
    expect(newHoldingBay(session, { x: 38, y: 8 }, 'medium')).toMatchObject({
      kind: 'holdingBay',
      w: 3,
      h: 3,
      id: 'B3',
    });
  });

  it('get fresh ids per kind', () => {
    const session = openBuild(run());
    expect(newStand(session, { x: 15, y: 8 }, 'small', 'terminal').id).toBe('4');
    expect(newStand(session, { x: 35, y: 8 }, 'medium', 'cargoHub').id).toBe('C3');
    expect(newStand(session, { x: 20, y: 15 }, 'medium', 'terminal').id).toBe('4'); // away from the Terminal: the same kind
  });
});

describe('Stand and Holding Bay prices', () => {
  it('cost Small 8k / Medium 16k / Large 36k wherever they stand, Bays 4k / 8k / 16k, however many are built', () => {
    const session = openBuild(run());
    const cost = (s: Parameters<typeof placementChecks>[1]) => placementChecks(session, s).cost;
    // three Small and two Medium Contact Stands and one Medium Holding Bay already exist
    expect(cost(newStand(session, { x: 15, y: 8 }, 'small', 'terminal'))).toBe(8_000);
    expect(cost(newStand(session, { x: 15, y: 8 }, 'medium', 'terminal'))).toBe(16_000);
    expect(cost(newStand(session, { x: 20, y: 15 }, 'medium', 'terminal'))).toBe(16_000);
    expect(cost(newHoldingBay(session, { x: 38, y: 8 }, 'medium'))).toBe(8_000);
  });

  it('keeps the price of the next one while one is pending', () => {
    const first = newStand(openBuild(run()), { x: 20, y: 15 }, 'medium', 'terminal');
    const session = addPending(openBuild(run()), first);
    expect(placementChecks(session, newStand(session, { x: 24, y: 15 }, 'medium', 'terminal')).cost).toBe(16_000);
  });
});

describe('Invalid placements explain why', () => {
  it('covers overlap and owned land; without a Taxiway or away from its building a Stand is fine, only flagged', () => {
    const session = openBuild(run());
    expect(failing(session, newStand(session, { x: 13, y: 8 }, 'medium', 'terminal'))).toContain(
      'Clear of other structures',
    );
    const noTaxiway = newStand(session, { x: 30, y: 40 }, 'medium', 'terminal');
    expect(failing(session, noTaxiway).filter((f) => f !== 'Inside owned land')).toEqual([]);
    expect(
      placementChecks(session, newStand(session, { x: 22, y: 28 }, 'medium', 'terminal')).items.some((i) =>
        i.label.startsWith('No Taxiway in front yet'),
      ),
    ).toBe(true);
    expect(failing(session, newStand(session, { x: 50, y: 13 }, 'medium', 'terminal'))).toContain('Inside owned land');
    const away = newStand(session, { x: 20, y: 15 }, 'medium', 'terminal');
    expect(failing(session, away)).toEqual([]);
    expect(placementChecks(session, away).items.find((i) => i.warn)?.label).toBe(
      '7 tiles from the Terminal: Turnaround +100%',
    );
  });
});

describe('After building', () => {
  it('aircraft can taxi to the new Stand', () => {
    const session = openBuild(run());
    const stand = newStand(session, { x: 20, y: 15 }, 'medium', 'terminal');
    const built = confirmBuild(addPending(session, stand));
    const network = buildTaxiNetwork(built.layout);
    const s = built.layout.stands.find((x) => x.id === stand.id)!;
    expect(routeToStand(network, network.runwayExit, s).length).toBeGreaterThan(0);
  });

  it('the next Forecast sends more flights of that size', () => {
    const before = run();
    const session = openBuild(before);
    const built = confirmBuild(addPending(session, newStand(session, { x: 15, y: 8 }, 'medium', 'terminal')));
    const day = (layout: typeof before.layout) => planDay({ layout, week: 4, weekday: 5, seed: 5 }).forecast;
    expect(day(built.layout).turnedAway.standCapacity).toBeLessThan(day(before.layout).turnedAway.standCapacity);
  });
});

describe('Stands on any side of a building', () => {
  it('count as attached when at least one full tile touches the building', async () => {
    const { sharesEdge } = await import('./layout');
    expect(sharesEdge({ x: 0, y: 0, w: 3, h: 3 }, { x: 3, y: 2, w: 3, h: 3 })).toBe(true); // one tile of the side
    expect(sharesEdge({ x: 0, y: 0, w: 3, h: 3 }, { x: 3, y: 3, w: 3, h: 3 })).toBe(false); // corner only
  });

  it('can sit beside the Cargo Hub and open onto the Taxiway in front of them', () => {
    let session = openBuild(run());
    // a spur north from the apron taxilane, in the room left of the Cargo Hub (x 30–36, y 4–7)
    session = addPending(session, { kind: 'taxiway', x: 24, y: 4, w: 3, h: 7 });
    const stand = newStand(session, { x: 27, y: 4 }, 'medium', 'cargoHub');
    expect(stand).toMatchObject({ facing: 'west' });
    expect(placementChecks(session, stand).ok).toBe(true);
    const built = confirmBuild(addPending(session, stand));
    expect(buildTaxiNetwork(built.layout).reachableSpots.has(stand.id)).toBe(true);
  });

  it('turn to whichever side has a Taxiway', () => {
    const session = openBuild(run());
    const stand = newStand(session, { x: 44, y: 11 }, 'medium', 'terminal'); // the apron taxilane ends at x 43
    expect(stand.facing).toBe('west');
    expect(placementChecks(session, stand).items.some((i) => i.label.startsWith('No Taxiway in front yet'))).toBe(
      false,
    );
    const built = confirmBuild(addPending(session, stand));
    const network = buildTaxiNetwork(built.layout);
    const route = routeToStand(network, network.runwayExit, built.layout.stands.find((s) => s.id === stand.id)!);
    expect(route.slice(-2)).toEqual([
      { x: 44, y: 12 },
      { x: 45, y: 12 },
    ]);
  });
});

describe('Stands away from their building', () => {
  it('turn aircraft round 15% slower per tile of gap to the nearest building of their kind, at most twice as slow', async () => {
    const { standGap } = await import('./layout');
    const { standDistanceFactor } = await import('./simulation');
    const layout = run().layout;
    const at = (x: number, y: number, serves: 'terminal' | 'cargoHub' = 'terminal') => ({
      kind: 'stand' as const,
      id: 'X',
      x,
      y,
      w: 3,
      h: 3,
      size: 'medium' as const,
      serves,
    });
    // the Terminal is x 8–17, y 4–7
    expect(standGap(layout, at(12, 8))).toBe(0); // attached below it
    expect(standDistanceFactor(layout, at(12, 8))).toBe(1);
    expect(standGap(layout, at(20, 15))).toBe(7); // the nearest gap in x or y
    expect(standDistanceFactor(layout, at(20, 15))).toBeCloseTo(2, 5);
    expect(standGap(layout, at(18, 9))).toBe(1); // corner to corner
    expect(standDistanceFactor(layout, at(18, 9))).toBeCloseTo(1.15, 5);
    expect(standDistanceFactor(layout, at(24, 9))).toBeCloseTo(1.9, 5); // 6 tiles east of the Terminal: +90%
  });
});

describe('Planning ahead', () => {
  it('a Stand built before its Taxiway brings no flights, then turns to open onto the Taxiway when it comes', async () => {
    const { planDay } = await import('./schedule');
    const { reachableSpotsOf } = await import('./taxi');
    const before = run();
    // a Medium Stand on open ground west of the apron (x 1–3, rows 13–15), no Taxiway next to it
    let session = openBuild(before);
    const stand = { ...newStand(session, { x: 1, y: 13 }, 'medium', 'terminal'), facing: 'north' as const };
    expect(placementChecks(session, stand).ok).toBe(true);
    const planned = confirmBuild(addPending(session, stand));
    expect(reachableSpotsOf(planned.layout).has(stand.id)).toBe(false);
    const day = (layout: typeof before.layout) => planDay({ layout, week: 4, weekday: 5, seed: 5 }).forecast;
    expect(day(planned.layout).turnedAway.standCapacity).toBe(day(before.layout).turnedAway.standCapacity);
    // later: a Taxiway along its south side, joining the parallel Taxiway: the Stand turns to face it and is reached
    session = openBuild(planned);
    const built = confirmBuild(addPending(session, { kind: 'taxiway', x: 0, y: 16, w: 6, h: 3 }));
    expect(built.layout.stands.find((s) => s.id === stand.id)!.facing).toBe('south');
    expect(reachableSpotsOf(built.layout).has(stand.id)).toBe(true);
  });
});
