/**
 * Read-only questions about a Simulation: where things are, which Runways and Stands a flight can use, what is
 * dark, how risky a Movement is now.
 */
import { AIRCRAFT_TYPES, runwayServes, sizeRank } from './aircraft';
import { spotEntry, standGap, TILE_SIZE, type AirportLayout, type HoldingBay, type Stand } from './layout';
import { ACTION_EFFECTS, ATC, HOURS, runwaySeparation, SAFETY, TIMINGS } from './simTuning';
import type { Flight, Point, RunwayWindow, Simulation } from './simTypes';
import { departureHolds, holdPointFor, type RunwayAccess, type Spot, type Tile } from './taxi';
import { WIND_RULES, type Wind } from './wind';

const T = TILE_SIZE;

export const tileCentre = (t: Tile): Point => ({ x: (t.x + 0.5) * T, y: (t.y + 0.5) * T });

const headingOf = (from: Point, to: Point, fallback: number) =>
  from.x === to.x && from.y === to.y ? fallback : (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;

export function alongRoute(
  route: readonly Tile[],
  progress: number,
  fallbackHeading: number,
): { position: Point; heading: number } {
  const i = Math.min(Math.floor(progress), route.length - 1);
  const a = tileCentre(route[i]!);
  const b = tileCentre(route[Math.min(i + 1, route.length - 1)]!);
  const f = Math.min(1, progress - i);
  return {
    position: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f },
    heading: headingOf(a, b, fallbackHeading),
  };
}

export const accessOf = (sim: Simulation, f: Flight): RunwayAccess | undefined =>
  sim.network.runways.find((a) => a.index === f.runway);

/**
 * How much longer Turnarounds take on a Stand for its distance from its building: ×1 attached, then +15% per tile of
 * gap (TIMINGS.standDistancePerTile) up to ×2 (standDistanceMax); ×2 with no such building at all.
 */
export function standDistanceFactor(layout: AirportLayout, stand: Stand): number {
  return 1 + Math.min(TIMINGS.standDistanceMax, standGap(layout, stand) * TIMINGS.standDistancePerTile);
}

export function turnaroundMinutes(flight: Flight, stand: Stand, sim?: Simulation): number {
  const base =
    TIMINGS.turnaroundMinutes[AIRCRAFT_TYPES[flight.type].size] *
    (sim?.turnaroundFactor ?? 1) *
    (flight.turnaroundBonus ?? 1);
  // Cargo apron lighting: cargo Turnarounds that start after dusk are quicker
  const night =
    sim && AIRCRAFT_TYPES[flight.type].purpose === 'cargo' && isDark(flight.phaseStart)
      ? sim.cargoNightTurnaroundFactor
      : 1;
  const placed = base * (sim ? standDistanceFactor(sim.layout, stand) : 1) * night;
  return flight.rushed ? placed * ACTION_EFFECTS.rushTurnaroundFactor : placed;
}

/** A Stand fits aircraft of its Size Class or smaller and of its Purpose; the smallest fitting free Stand is used. */
/** Whether an aircraft at `from` can taxi to the Spot (no `from`: it only has to be reachable from a Runway). */
function reachableFrom(sim: Simulation, spot: Spot, from?: Tile): boolean {
  if (!from) return true;
  const entry = spotEntry(spot);
  const here = sim.network.component.get(`${from.x},${from.y}`);
  return here !== undefined && sim.network.component.get(`${entry.x},${entry.y}`) === here;
}

export function freeFittingStand(
  sim: Simulation,
  flight: Flight,
  blocked?: ReadonlySet<string>,
  from?: Tile,
): Stand | undefined {
  const type = AIRCRAFT_TYPES[flight.type];
  const serves = type.purpose === 'passenger' ? 'terminal' : 'cargoHub';
  return sim.layout.stands
    .filter(
      (s) =>
        s.serves === serves &&
        sizeRank(s.size) >= sizeRank(type.size) &&
        !sim.standOccupant[s.id] &&
        !blocked?.has(s.id) &&
        sim.network.reachableSpots.has(s.id) &&
        reachableFrom(sim, s, from),
    )
    .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))[0];
}

export function freeFittingBay(sim: Simulation, flight: Flight, from?: Tile): HoldingBay | undefined {
  const size = sizeRank(AIRCRAFT_TYPES[flight.type].size);
  return sim.layout.holdingBays
    .filter(
      (b) =>
        sizeRank(b.size) >= size &&
        !sim.bayOccupant[b.id] &&
        sim.network.reachableSpots.has(b.id) &&
        reachableFrom(sim, b, from),
    )
    .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))[0];
}

export const standById = (sim: Simulation, id: string | null) =>
  id ? sim.layout.stands.find((s) => s.id === id) : undefined;

export const bayById = (sim: Simulation, id: string | null) =>
  id ? sim.layout.holdingBays.find((b) => b.id === id) : undefined;

export const isLowFuel = (f: Flight) => f.fuelMinutes < ATC.lowFuelMinutes;

export function separationOf(sim: Simulation) {
  return runwaySeparation(sim.radarLevel, sim.controllerTrainingLevel);
}

/** Current error chances at a risky moment on the Runway; shown as the Risk Meter. */
export function riskMeter(sim: Simulation, runwayIndex?: number): { atc: number; pilot: number; total: number } {
  const training = Math.max(0, 1 - SAFETY.trainingReduction * (sim.controllerTrainingLevel - 1));
  const radar = 1 + SAFETY.overRadarIncrease * radarLoad(sim).over;
  const surface = (sim.layout.runways[runwayIndex ?? sim.network.runways[0]?.index ?? 0] ?? sim.network.runway).surface;
  const atc = Math.min(1, SAFETY.atcErrorChance * training * radar * sim.riskMultiplier);
  const pilot = Math.min(1, SAFETY.pilotErrorChance * SAFETY.surfacePilotFactor[surface] * sim.riskMultiplier);
  return { atc, pilot, total: 1 - (1 - atc) * (1 - pilot) };
}

export const blockMinutes = (sim: Simulation, base: number) =>
  base * (SAFETY.fireRescueFactor[sim.fireRescueLevel] ?? 1) * sim.blockageFactor;

export const isDark = (now: number) => now >= HOURS.dusk;

export const lit = (sim: Simulation, a: RunwayAccess) =>
  !sim.noLights && (a.runway.surface === 'lit' || a.runway.surface === 'ils');

const hasIls = (sim: Simulation, a: RunwayAccess) => !sim.noLights && a.runway.surface === 'ils';

/** Whether any usable Runway can operate at night. */
const inWindow = (sim: Simulation, a: RunwayAccess, now: number, kind: RunwayWindow['kind']) =>
  sim.windows.some(
    (w) => w.kind === kind && (w.runway === undefined || w.runway === a.index) && now >= w.from && now < w.to,
  );

/** Whether a Runway can take a Movement right now (open, operating hours, light). */
export const usable = (sim: Simulation, a: RunwayAccess, now: number) =>
  now >= (sim.changeoverUntil[a.index] ?? 0) &&
  now >= (sim.runwayBlockedUntil[a.index] ?? 0) &&
  now >= HOURS.operationsStart &&
  (!isDark(now) || lit(sim, a)) &&
  !inWindow(sim, a, now, 'closed');

/** Whether a Runway can take a landing right now (usable, and ILS when the weather demands it). */
export const landingUsable = (sim: Simulation, a: RunwayAccess, now: number) =>
  usable(sim, a, now) && (!inWindow(sim, a, now, 'ilsOnly') || hasIls(sim, a));

/** Whether a Runway is long enough and of a surface that takes this aircraft (Grass: Small only). */
export const fits = (a: RunwayAccess, f: Flight) => runwayServes(a.runway, AIRCRAFT_TYPES[f.type].size);

export const fittingRunways = (sim: Simulation, f: Flight) => sim.network.runways.filter((a) => fits(a, f));

/** Some Runway that fits the aircraft is usable now. */
export const runwayUsableFor = (sim: Simulation, f: Flight, now: number) =>
  fittingRunways(sim, f).some((a) => landingUsable(sim, a, now));

/** Some Runway that fits the aircraft works after dark. */
export const nightRunwayFor = (sim: Simulation, f: Flight) => fittingRunways(sim, f).some((a) => lit(sim, a));

/** The Runway a departure taxis to: a fitting one, the one with the shortest queue first. */
/** The wind now (calm when the Day has no wind). */
export function windAt(sim: Simulation, minute: number): Wind {
  return (
    sim.wind[Math.min(sim.wind.length - 1, Math.floor(minute / WIND_RULES.sampleMinutes))] ?? { direction: 0, knots: 0 }
  );
}

/** Where departures hold short for a Runway in its current direction. */
export const holdOf = (sim: Simulation, a: RunwayAccess): Tile => holdPointFor(a, sim.runwayReverse[a.index] ?? false);

const sameTile = (p: Tile, q: Tile) => p.x === q.x && p.y === q.y;

/** Where this departure holds short: its intersection if it still has enough Runway ahead, else the full length. */
export function holdFor(sim: Simulation, f: Flight, a: RunwayAccess): Tile {
  const h = f.holdTile;
  if (
    h &&
    departureHolds(a, sim.runwayReverse[a.index] ?? false, AIRCRAFT_TYPES[f.type].size).some((t) => sameTile(t, h))
  )
    return h;
  return holdOf(sim, a);
}

/** Aircraft in the air near the airport against what the Radar can track. */
export function radarLoad(sim: Simulation): { airborne: number; capacity: number; over: number } {
  const airborne = sim.flights.filter(
    (f) => f.phase === 'holding' || f.phase === 'landing' || f.phase === 'takeoff',
  ).length;
  const capacity = ATC.radarBase + ATC.radarPerLevel * sim.radarLevel;
  return { airborne, capacity, over: Math.max(0, airborne - capacity) };
}

/** Whether a Runway was taking a Movement (or keeping its Runway Separation) at a minute. */
export const runwayBusy = (sim: Simulation, index: number, minute: number) =>
  (sim.runwayBusyUntil[index] ?? 0) > minute;
