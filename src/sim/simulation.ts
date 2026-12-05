/**
 * The Live Day simulation: flights moving through the airport in fixed steps.
 * Pure TypeScript, no rendering or DOM (ADR 0001). Each step returns a new Simulation.
 */
import { AIRCRAFT_TYPES } from './aircraft';
import { createDay, isDayOver, STEP_MINUTES, type Day } from './clock';
import { block, countMovement, crash, divert, earnFee, incident, logEvent, releaseSpots } from './flightEvents';
import { advanceAlong, landingPath, takeoffPath } from './flightPaths';
import { parkedHeading, runwayNames, spotEntry, TILE_SIZE } from './layout';
import { createRandom, mixSeed, type Random } from './random';
import {
  accessOf,
  alongRoute,
  bayById,
  fits,
  fittingRunways,
  freeFittingBay,
  freeFittingStand,
  holdFor,
  holdOf,
  isDark,
  isLowFuel,
  landingUsable,
  lit,
  nightRunwayFor,
  riskMeter,
  runwayUsableFor,
  separationOf,
  standById,
  tileCentre,
  turnaroundMinutes,
  usable,
  windAt,
} from './simQueries';
import {
  ALERTS,
  ATC,
  HOURS,
  landingOutcome,
  PAUSING_EVENTS,
  takeoffOutcome,
  taxiIncidentChance,
  TIMINGS,
} from './simTuning';
import type {
  Flight,
  FlightPhase,
  Mutable,
  MutableSim,
  Point,
  ScheduledFlight,
  Simulation,
  SimulationSetup,
} from './simTypes';
import {
  buildTaxiNetwork,
  departureHolds,
  detour,
  exitFor,
  exitsFor,
  holdPointFor,
  rejectExit,
  routeBetween,
  routeFromStand,
  routeToStand,
  TAKEOFF_TILES,
  taxiRoute,
  type RunwayAccess,
  type Spot,
  type Tile,
} from './taxi';
import { near, taxiAhead, taxiwayClosures, type Closures } from './taxiConflicts';
import { landingHeading, wantsReverse, WIND_RULES, windTimeline } from './wind';

// The public API of the Live Day simulation: this module and the parts it is split into.
export {
  TIMINGS,
  HOURS,
  ATC,
  SAFETY,
  ACTIONS,
  ACTION_IDS,
  ACTION_EFFECTS,
  ALERTS,
  secondRollChance,
  PAUSING_EVENTS,
  landingOutcome,
  takeoffOutcome,
  blockageMinutes,
  taxiIncidentChance,
  runwaySeparation,
} from './simTuning';
export type { ActionId, LandingOutcome, TakeoffOutcome } from './simTuning';
export type {
  PendingAlert,
  ScheduledFlight,
  FlightPhase,
  Point,
  Flight,
  Simulation,
  RunwayWindow,
  SimEvent,
  DiversionReason,
  SimulationSetup,
} from './simTypes';
export {
  standDistanceFactor,
  turnaroundMinutes,
  separationOf,
  riskMeter,
  isDark,
  windAt,
  holdOf,
  holdFor,
  radarLoad,
  runwayBusy,
} from './simQueries';
export { advanceAlong, landingPath, takeoffPath } from './flightPaths';
export { waitsOf } from './waits';
export type { WaitCause, WaitSample } from './waits';
export {
  actionAvailability,
  mostUrgentHolding,
  useAction,
  resolveEmergency,
  resolveFuel,
  acknowledgeAlert,
} from './emergencyActions';
export type { ActionStatus } from './emergencyActions';

const T = TILE_SIZE;

export function createSimulation(setup: SimulationSetup): Simulation {
  const sim: MutableSim = {
    layout: setup.layout,
    network: buildTaxiNetwork(setup.layout),
    clock: createDay(),
    seed: setup.seed,
    money: setup.money ?? 0,
    movements: 0,
    fees: 0,
    contractFees: 0,
    movementsByHour: new Array<number>(24).fill(0),
    crashes: 0,
    diversions: 0,
    landings: 0,
    groundRadarLevel: setup.groundRadarLevel ?? 1,
    fireRescueLevel: setup.fireRescueLevel ?? 0,
    riskMultiplier: setup.riskMultiplier ?? 1,
    windows: setup.windows ?? [],
    noLights: setup.noLights ?? false,
    taxiSpeedFactor: setup.taxiSpeedFactor ?? 1,
    feeFactor: setup.feeFactor ?? 1,
    turnaroundFactor: setup.turnaroundFactor ?? 1,
    cargoNightTurnaroundFactor: setup.cargoNightTurnaroundFactor ?? 1,
    blockageFactor: setup.blockageFactor ?? 1,
    pauseOnEvents: setup.pauseOnEvents ?? false,
    askOnLowFuel: setup.askOnLowFuel ?? false,
    cooldownFactor: setup.cooldownFactor ?? 1,
    runwayBlockedUntil: setup.layout.runways.map(() => setup.runwayBlockedUntil ?? 0),
    events: [],
    cooldownUntil: { rushTurnaround: 0, manualDivert: 0, priorityLanding: 0 },
    mayday: [],
    pendingAlert: null,
    radarLevel: setup.radarLevel ?? 1,
    controllerTrainingLevel: setup.controllerTrainingLevel ?? 1,
    runwayBusyUntil: setup.layout.runways.map(() => 0),
    runwayReverse: setup.layout.runways.map(() => false),
    changeoverUntil: setup.layout.runways.map(() => 0),
    wind: setup.wind ? windTimeline(setup.wind) : [],
    standOccupant: {},
    bayOccupant: {},
    flights: [],
  };
  sim.flights = setup.schedule.map((f) => {
    const flight: Mutable<Flight> = {
      ...f,
      phase: 'scheduled',
      phaseStart: 0,
      standId: null,
      bayId: null,
      landedSeq: 0,
      route: [],
      routeProgress: 0,
      unloaded: false,
      position: null,
      heading: 90,
      // the Fuel Farm Boost/building adds to whatever the flight brings
      fuelMinutes:
        (f.fuelMinutes ?? ATC.fuelReserveMinutes[AIRCRAFT_TYPES[f.type].size]) + (setup.fuelBonusMinutes ?? 0),
      pendingOutcome: null,
      runway: -1,
      reverse: false,
      stoppedUntil: 0,
      waitingSince: undefined, // every flight has every field, so copying flights each step stays fast
      exitTile: null,
      holdTile: null,
      altitude: 0,
      pendingCause: null,
      priority: false,
      rushed: false,
    };
    const stand = f.overnight ? freeFittingStand(sim, flight) : undefined;
    const bay = f.overnight && !stand ? freeFittingBay(sim, flight) : undefined;
    if (stand) {
      sim.standOccupant[stand.id] = f.id;
      Object.assign(flight, {
        phase: 'onStand',
        phaseStart: sim.clock.minute,
        standId: stand.id,
        unloaded: f.arrivalFeePaid ?? true,
      });
      place(sim, flight, sim.clock.minute);
    } else if (bay) {
      // No Stand free for it (e.g. one was demolished): it waits in a Holding Bay for one, already on the ground.
      sim.bayOccupant[bay.id] = f.id;
      Object.assign(flight, {
        phase: 'inBay',
        phaseStart: sim.clock.minute,
        bayId: bay.id,
        landedSeq: 0,
        unloaded: f.arrivalFeePaid ?? true,
      });
      place(sim, flight, sim.clock.minute);
    } else if (f.overnight) {
      // Nowhere on the ground for it: it arrives when operations start instead, without paying its Arrival Fee again.
      flight.arrivalMinute = HOURS.operationsStart;
      flight.unloaded = f.arrivalFeePaid ?? true;
    }
    return flight;
  });
  return sim;
}

/** A taxi route, or null when there is no way there (the two places are in separate parts of the network). */
function tryRoute(route: () => Tile[]): Tile[] | null {
  try {
    return route();
  } catch {
    return null;
  }
}

/** Advances the simulation by one fixed step (15 in-game seconds). */
export function stepSimulation(prev: Simulation): Simulation {
  if (isDayOver(prev.clock) || prev.pendingAlert) return prev;
  const sim: MutableSim = {
    ...prev,
    standOccupant: { ...prev.standOccupant },
    bayOccupant: { ...prev.bayOccupant },
    events: [...prev.events],
    flights: prev.flights,
    runwayBusyUntil: [...prev.runwayBusyUntil],
    runwayBlockedUntil: [...prev.runwayBlockedUntil],
    runwayReverse: [...prev.runwayReverse],
    changeoverUntil: [...prev.changeoverUntil],
  };
  const now = prev.clock.minute;
  const rng = createRandom(mixSeed(prev.seed, Math.round(now / STEP_MINUTES)));
  const closed = taxiwayClosures(prev, prev.flights, now);
  const flights = prev.flights.map((f) => stepFlight(sim, { ...f }, now, closed));
  rollTaxiIncident(sim, flights, now, rng);
  updateDirections(sim, flights, now);
  const blocked = releaseBays(sim, flights, now);
  assignRunway(sim, flights, now, blocked, rng);
  if (now + STEP_MINUTES >= HOURS.curfew) {
    for (const f of flights) {
      if (f.phase === 'holding' || f.phase === 'scheduled') divert(sim, f, now, 'curfew');
      // a landing still rolling at 24:00 that was about to go around is airborne again: Diverted (Curfew); one about
      // to crash crashes (the Runway is not blocked any more today)
      else if (f.phase === 'landing' && f.pendingOutcome === 'goAround') divert(sim, f, now, 'curfew');
      else if (f.phase === 'landing' && f.pendingOutcome === 'crash') crash(sim, f, now, false);
    }
  } else if (sim.pauseOnEvents && !sim.pendingAlert) {
    const fresh = sim.events.slice(prev.events.length).filter((e) => PAUSING_EVENTS.has(e.kind));
    if (fresh.length) sim.pendingAlert = { kind: 'event', flightId: fresh[0]!.flightId, minute: now, events: fresh };
  }
  for (const f of flights) place(sim, f, now + STEP_MINUTES);
  sim.flights = flights;
  sim.clock = { ...prev.clock, minute: now + STEP_MINUTES };
  return sim;
}

/**
 * Landed aircraft waiting for a Stand (in or on their way to a Holding Bay) get freed Stands strictly in landing order.
 * Returns free Stands held back for a waiting aircraft that is still taxiing to its Bay.
 */
function releaseBays(sim: MutableSim, flights: Mutable<Flight>[], now: number): Set<string> {
  const blocked = new Set<string>();
  const waiting = flights.filter((f) => f.bayId && !f.standId).sort((a, b) => a.landedSeq - b.landedSeq);
  for (const f of waiting) {
    const from = bayById(sim, f.bayId);
    const stand = freeFittingStand(sim, f, blocked, from && spotEntry(from));
    if (!stand) continue;
    if (f.phase !== 'inBay') {
      blocked.add(stand.id);
      continue;
    }
    const bay = bayById(sim, f.bayId)!;
    sim.standOccupant[stand.id] = f.id;
    delete sim.bayOccupant[bay.id];
    f.standId = stand.id;
    f.bayId = null;
    f.route = routeBetween(sim.network, bay, stand);
    f.routeProgress = 0;
    f.phase = 'taxiIn';
    f.phaseStart = now;
  }
  return blocked;
}

/**
 * The hold point a departure taxis to from `from`: of the full-length hold and the intersections with enough Runway
 * ahead for its takeoff run, the one with the shortest taxi. The Tower still clears them in the order they got there.
 */
function chooseHold(
  sim: Simulation,
  f: Flight,
  a: RunwayAccess,
  route: (hold: Tile) => readonly Tile[],
): { hold: Tile; route: Tile[] } | null {
  const holds = departureHolds(a, sim.runwayReverse[a.index] ?? false, AIRCRAFT_TYPES[f.type].size);
  let best: { hold: Tile; route: Tile[] } | null = null;
  for (const hold of holds) {
    let r: Tile[];
    try {
      r = [...route(hold)];
    } catch {
      continue;
    }
    if (!best || r.length < best.route.length) best = { hold, route: r };
  }
  return best; // null: no hold point can be reached from here
}

/**
 * The ATC Tower turns a Runway round when the tailwind gets too strong: a short changeover with no new
 * Movements; departures already heading for the old hold point taxi on to the new one.
 */
function updateDirections(sim: MutableSim, flights: Mutable<Flight>[], now: number): void {
  if (!sim.wind.length) return;
  const wind = windAt(sim, now);
  for (const a of sim.network.runways) {
    const current = sim.runwayReverse[a.index] ?? false;
    if (wantsReverse(wind, a.vertical, current) === current) continue;
    sim.runwayReverse[a.index] = !current;
    sim.changeoverUntil[a.index] = Math.max(now, sim.runwayBusyUntil[a.index] ?? 0) + WIND_RULES.changeoverMinutes;
    sim.events.push({ minute: now, kind: 'runwayChange', flightId: `RWY ${activeName(sim, a, !current)}`, cost: 0 });
    for (const f of flights) {
      if (f.runway !== a.index || f.phase !== 'holdShort') continue;
      const at = f.route[f.route.length - 1] ?? holdPointFor(a, current);
      const next = chooseHold(sim, f, a, (h) => taxiRoute(sim.network, at, h));
      if (!next) continue; // no way to the new hold point: it waits where it is
      f.holdTile = next.hold;
      f.route = next.route;
      f.routeProgress = 0;
      f.phase = 'taxiOut';
      f.phaseStart = now;
    }
  }
}

const activeName = (sim: Simulation, a: RunwayAccess, reverse: boolean) => {
  const ends = runwayNames(sim.layout)[a.index]!;
  return reverse ? ends.reverse : ends.forward;
};

function departureRunway(
  sim: Simulation,
  flights: readonly Flight[],
  f: Flight,
  now: number,
): RunwayAccess | undefined {
  const queue = (a: RunwayAccess) =>
    flights.filter((o) => o.runway === a.index && (o.phase === 'taxiOut' || o.phase === 'holdShort')).length;
  // only Runways whose hold point is reachable from the aircraft's Stand
  const stand = standById(sim, f.standId);
  const entry = stand ? spotEntry(stand) : undefined;
  const here = entry ? sim.network.component.get(`${entry.x},${entry.y}`) : undefined;
  const reachable = (a: RunwayAccess) => {
    const hold = holdOf(sim, a);
    return here === undefined || sim.network.component.get(`${hold.x},${hold.y}`) === here;
  };
  // after dark only a Lit or ILS Runway will do
  const candidates = fittingRunways(sim, f).filter((a) => reachable(a) && (!isDark(now) || lit(sim, a)));
  return (
    candidates.sort((a, b) => queue(a) - queue(b) || a.index - b.index)[0] ??
    (isDark(now) ? undefined : sim.network.runways.find((a) => reachable(a) && fits(a, f)))
  );
}

/**
 * At dusk a departure taxiing to, or holding short of, a Runway that can't be used at night goes to a fitting Lit or
 * ILS Runway it can reach; if there is none it turns round to a free Stand (else a Holding Bay) and
 * stays there for the night. With nowhere free it stays where it is.
 */
function nightTurnBack(sim: MutableSim, f: Mutable<Flight>, now: number): void {
  const access = accessOf(sim, f);
  const at =
    f.phase === 'holdShort' && access
      ? holdFor(sim, f, access)
      : f.route[Math.min(Math.floor(f.routeProgress), f.route.length - 1)];
  if (!at || !sim.network.tiles.has(`${at.x},${at.y}`)) return; // still leaving its Stand: decide once on the Taxiway
  const here = sim.network.component.get(`${at.x},${at.y}`);
  const litOut = fittingRunways(sim, f).find((a) => {
    const hold = holdOf(sim, a);
    return lit(sim, a) && sim.network.component.get(`${hold.x},${hold.y}`) === here;
  });
  const next = litOut ? chooseHold(sim, f, litOut, (h) => taxiRoute(sim.network, at, h)) : null;
  if (litOut && next) {
    f.runway = litOut.index;
    f.holdTile = next.hold;
    f.route = next.route;
  } else {
    // only a Stand or Bay it can taxi to from here
    const stand = freeFittingStand(sim, f, undefined, at);
    const spot = stand ?? freeFittingBay(sim, f, at);
    if (!spot) return;
    if (stand) {
      sim.standOccupant[stand.id] = f.id;
      f.standId = stand.id;
    } else {
      sim.bayOccupant[spot.id] = f.id;
      f.bayId = spot.id;
    }
    f.runway = -1;
    f.route = routeToStand(sim.network, at, spot);
    f.phase = 'taxiIn';
  }
  f.routeProgress = 0;
  f.waitingSince = undefined;
  f.phaseStart = now;
}

/** More aircraft taxiing at once means more chance two of them meet; the Incident stops one of them. */
function rollTaxiIncident(sim: MutableSim, flights: Mutable<Flight>[], now: number, rng: Random): void {
  // only aircraft on the move can run into trouble: ones standing in a queue (waiting in line) don't count
  const taxiing = flights.filter(
    (f) => (f.phase === 'taxiIn' || f.phase === 'taxiOut') && f.stoppedUntil <= now && f.waitingSince === undefined,
  );
  if (rng.next() >= taxiIncidentChance(taxiing.length, sim.groundRadarLevel)) return;
  const f = rng.pick(taxiing);
  f.stoppedUntil = incident(sim, f, now, 'taxiIncident');
}

/** Rolls ATC and Pilot Error for a landing or takeoff starting now. */
function rollError(sim: Simulation, rng: Random, runway: number): { roll: number; cause: 'atc' | 'pilot' } | null {
  const risk = riskMeter(sim, runway);
  const atc = rng.next() < risk.atc;
  const pilot = rng.next() < risk.pilot;
  const roll = rng.next();
  return atc ? { roll, cause: 'atc' } : pilot ? { roll, cause: 'pilot' } : null;
}

/** The ATC Tower gives each Runway to one aircraft at a time. */
function assignRunway(
  sim: MutableSim,
  flights: Mutable<Flight>[],
  now: number,
  blocked: ReadonlySet<string>,
  rng: Random,
): void {
  // A Mayday: every Runway stops for it; it lands on the first fitting Runway that is free, and nothing else
  // lands or takes off anywhere until it is down.
  const inEmergency = (f: Flight | undefined) => f?.phase === 'holding' || f?.phase === 'landing';
  sim.mayday = sim.mayday.filter((id) => inEmergency(flights.find((f) => f.id === id)));
  const mayday = flights.find((f) => f.id === sim.mayday[0]);
  if (mayday && !flights.some((f) => sim.mayday.includes(f.id) && f.phase === 'landing')) {
    {
      const access = sim.network.runways.find(
        (a) =>
          (sim.runwayBusyUntil[a.index] ?? 0) <= now &&
          usable(sim, a, now) &&
          fits(a, mayday) &&
          landingUsable(sim, a, now),
      );
      if (access) startMovement(sim, mayday, access, now, blocked, rng);
    }
    return;
  }
  if (sim.mayday.length) return; // a Mayday aircraft is landing: nothing else moves on any Runway
  for (const access of sim.network.runways) {
    if ((sim.runwayBusyUntil[access.index] ?? 0) > now || !usable(sim, access, now)) continue;
    const holding = flights
      .filter((f) => f.phase === 'holding' && fits(access, f) && landingUsable(sim, access, now))
      .sort(
        (a, b) =>
          Number(b.priority) - Number(a.priority) ||
          Number(isLowFuel(b)) - Number(isLowFuel(a)) ||
          (isLowFuel(a) ? a.fuelMinutes - b.fuelMinutes : 0) ||
          a.phaseStart - b.phaseStart,
      );
    const departures = flights
      .filter((f) => f.phase === 'holdShort' && f.runway === access.index && f.phaseStart < now)
      .sort((a, b) => a.phaseStart - b.phaseStart);
    const departure = departures[0];
    // Only land an aircraft whose way off the Runway is clear, so a blocked exit never keeps departures waiting.
    const closed = holding.length ? taxiwayClosures(sim, flights, now) : undefined;
    const exits = new Map<string, Tile>();
    const landable = holding.find((f) => {
      const spot = freeFittingStand(sim, f, blocked) ?? freeFittingBay(sim, f);
      const exit = spot ? clearExit(sim, closed!, access, sim.runwayReverse[access.index] ?? false, f, spot) : null;
      if (exit) exits.set(f.id, exit);
      return !!exit;
    });
    const urgent = landable && (isLowFuel(landable) || landable.priority) ? landable : undefined;
    const departureDue = departure && now - departure.phaseStart >= ATC.departureMaxWaitMinutes;
    const next = urgent ?? (departureDue ? departure : (landable ?? departure));
    if (!next) continue;
    if (next.phase === 'holding') next.exitTile = exits.get(next.id) ?? null;
    startMovement(sim, next, access, now, blocked, rng);
  }
}

/** Tiles of the way off the Runway that must be free before an aircraft may land. */
const EXIT_CLEAR_TILES = 6;

/**
 * The exit a landing aircraft will take: the first one past its landing roll whose way off the Runway is clear (it
 * rolls on past a blocked one). An exit is clear when the first tiles of the taxi route from it hold no aircraft that
 * is stopped, holding short or waiting in line, and no departure is on its way to hold short there; and no Incident
 * closes the way to the Stand with no way round. Null when no exit is clear.
 */
function clearExit(
  sim: Simulation,
  closed: Closures,
  access: RunwayAccess,
  reverse: boolean,
  f: Flight,
  spot: Spot,
): Tile | null {
  const holdsComing = sim.flights
    .filter((o) => o.phase === 'taxiOut' && o.id !== f.id)
    .map((o) => o.route[o.route.length - 1]!)
    .filter(Boolean);
  for (const exit of exitsFor(access, reverse, AIRCRAFT_TYPES[f.type].size)) {
    let route: Tile[];
    try {
      route = routeToStand(sim.network, exit, spot);
    } catch {
      continue;
    }
    const first = route.slice(0, EXIT_CLEAR_TILES);
    const taken =
      closed.occupants.some(
        (o) =>
          o.id !== f.id &&
          (o.heading === null || o.waitingSince !== undefined) &&
          first.some((t) => near(t, o.at, o.clearance + 1)),
      ) || holdsComing.some((h) => first.some((t) => near(t, h, 2)));
    if (taken || first.some((t) => closed.incident.has(`${t.x},${t.y}`))) continue;
    if (
      closed.incident.size &&
      route.some((t) => closed.incident.has(`${t.x},${t.y}`)) &&
      !detour(sim.network, route, 1, closed.incident)
    )
      continue;
    return exit;
  }
  return null;
}

function startMovement(
  sim: MutableSim,
  next: Mutable<Flight>,
  access: RunwayAccess,
  now: number,
  blocked: ReadonlySet<string>,
  rng: Random,
): void {
  const separation = separationOf(sim);
  const error = rollError(sim, rng, access.index);
  next.pendingCause = error?.cause ?? null;
  next.runway = access.index;
  next.reverse = sim.runwayReverse[access.index] ?? false;
  if (next.phase === 'holding') {
    next.pendingOutcome = error === null ? null : landingOutcome(error.roll);
    // no fuel to go around: on a Mayday a Go-Around is a Crash
    if (sim.mayday.includes(next.id) && next.pendingOutcome === 'goAround') next.pendingOutcome = 'crash';
    const stand = freeFittingStand(sim, next, blocked);
    const bay = stand ? undefined : freeFittingBay(sim, next);
    if (stand) {
      sim.standOccupant[stand.id] = next.id;
      next.standId = stand.id;
    } else if (bay) {
      sim.bayOccupant[bay.id] = next.id;
      next.bayId = bay.id;
    } // a Mayday may land with nowhere to park: it waits by its exit until a Stand or Holding Bay frees up
    sim.landings += 1;
    next.landedSeq = sim.landings;
    next.phase = 'landing';
    sim.runwayBusyUntil[access.index] = now + separation.landing;
  } else {
    next.pendingOutcome = error === null ? null : takeoffOutcome(error.roll);
    next.phase = 'takeoff';
    sim.runwayBusyUntil[access.index] = now + separation.takeoff;
  }
  next.phaseStart = now;
  if (next.pendingOutcome === 'crash') {
    const radarNeeded = next.pendingCause === 'atc' ? ALERTS.atcEmergencyRadar : ALERTS.pilotEmergencyRadar;
    if (sim.radarLevel >= radarNeeded) sim.pendingAlert = { kind: 'emergency', flightId: next.id, minute: now };
  }
}

function burnFuel(sim: MutableSim, f: Mutable<Flight>, now: number): void {
  const before = f.fuelMinutes;
  f.fuelMinutes = Math.max(0, f.fuelMinutes - STEP_MINUTES);
  if (before >= ATC.lowFuelMinutes && f.fuelMinutes < ATC.lowFuelMinutes) {
    logEvent(sim, now, 'lowFuel', f);
    // a decision for the Player (whatever the Radar or pop-up setting): divert now, or declare a Mayday and land
    if (sim.askOnLowFuel) sim.pendingAlert = { kind: 'fuel', flightId: f.id, minute: now };
  }
}

function stepFlight(sim: MutableSim, f: Mutable<Flight>, now: number, closed: Closures): Mutable<Flight> {
  const stand = standById(sim, f.standId);
  const enter = (phase: FlightPhase) => {
    f.phase = phase;
    f.phaseStart = now;
  };
  if ((f.phase === 'taxiOut' || f.phase === 'holdShort') && isDark(now)) {
    const access = accessOf(sim, f);
    if (!access || !lit(sim, access)) nightTurnBack(sim, f, now);
  }
  switch (f.phase) {
    case 'scheduled':
      if (now < f.arrivalMinute) break;
      if (now >= HOURS.holdingCloses) {
        divert(sim, f, now, 'curfew');
        break;
      }
      enter('holding');
      burnFuel(sim, f, now);
      break;
    case 'holding': {
      const nightfall = isDark(now) && !nightRunwayFor(sim, f);
      if (nightfall || (f.fuelMinutes <= ATC.minimumFuelMinutes && !runwayUsableFor(sim, f, now))) {
        divert(sim, f, now, nightfall ? 'dark' : 'noRunway');
        break;
      }
      if (f.fuelMinutes <= 0) {
        // out of fuel in the air: no Runway is blocked (also not the one it went around from)
        crash(sim, f, now, false);
        break;
      }
      burnFuel(sim, f, now);
      break;
    }
    case 'landing': {
      if (now < f.phaseStart + separationOf(sim).landing) break;
      const outcome = f.pendingOutcome;
      f.pendingOutcome = null;
      if (outcome === 'crash') {
        crash(sim, f, now, true);
        break;
      }
      const access = accessOf(sim, f)!;
      const spot = stand ?? bayById(sim, f.bayId);
      const firstExit = f.exitTile ?? exitFor(access, f.reverse, AIRCRAFT_TYPES[f.type].size);
      const mayday = sim.mayday.includes(f.id);
      // roll on to the next exit if the planned one got blocked; go around only if none is clear (never on a Mayday)
      const exit =
        outcome === 'incident' || !spot
          ? firstExit
          : (clearExit(sim, closed, access, f.reverse, f, spot) ?? (mayday ? firstExit : null));
      if (outcome === 'goAround' || !exit) {
        logEvent(sim, now, 'goAround', f);
        releaseSpots(sim, f);
        f.landedSeq = 0;
        enter('holding');
        break;
      }
      if (outcome === 'incident') block(sim, f.runway, incident(sim, f, now, 'incident'));
      countMovement(sim, now);
      f.exitTile = exit;
      const toSpot = spot ? tryRoute(() => routeToStand(sim.network, exit, spot)) : null;
      // a Mayday's Stand may be cut off from its exit: it gives it up and waits by the exit for one it can reach
      if (spot && !toSpot) releaseSpots(sim, f);
      f.route = toSpot ?? [exit];
      f.routeProgress = 0;
      enter('taxiIn');
      break;
    }
    case 'taxiIn':
    case 'taxiOut': {
      if (now < f.stoppedUntil) break;
      const size = AIRCRAFT_TYPES[f.type].size;
      const budget = TIMINGS.taxiTilesPerMinute * TIMINGS.taxiSpeedFactor[size] * sim.taxiSpeedFactor * STEP_MINUTES;
      f.routeProgress = taxiAhead(
        sim,
        f,
        now,
        closed,
        advanceAlong(f.route, f.routeProgress, budget, TIMINGS.turnTileCost[size]),
      );
      if (f.routeProgress < f.route.length - 1) break;
      if (f.phase === 'taxiOut') {
        // the Runway may have turned round while it was taxiing: carry on to a hold point for its new direction it
        // can reach; with none, wait here (never hold short away from a hold point)
        const access = accessOf(sim, f);
        const hold = access ? holdFor(sim, f, access) : undefined;
        const at = f.route[f.route.length - 1]!;
        if (access && hold && (hold.x !== at.x || hold.y !== at.y)) {
          const next = chooseHold(sim, f, access, (h) => taxiRoute(sim.network, at, h));
          if (!next) break;
          f.holdTile = next.hold;
          if (next.hold.x !== at.x || next.hold.y !== at.y) {
            f.route = next.route;
            f.routeProgress = 0;
            break;
          }
        }
        enter('holdShort');
      } else if (!f.standId && !f.bayId) {
        // landed on a Mayday with nowhere to park: wait here until a Stand or Holding Bay frees up
        const at = f.route[f.route.length - 1]!;
        const stand = freeFittingStand(sim, f, undefined, at);
        const bay = stand ? undefined : freeFittingBay(sim, f, at);
        if (stand) {
          sim.standOccupant[stand.id] = f.id;
          f.standId = stand.id;
        } else if (bay) {
          sim.bayOccupant[bay.id] = f.id;
          f.bayId = bay.id;
        } else break;
        f.route = routeToStand(sim.network, at, (stand ?? bay)!);
        f.routeProgress = 0;
      } else enter(f.standId ? 'onStand' : 'inBay');
      break;
    }
    case 'onStand': {
      const turnaround = turnaroundMinutes(f, stand!, sim);
      if (!f.unloaded && now >= f.phaseStart + turnaround * TIMINGS.unloadShare) {
        f.unloaded = true;
        earnFee(sim, f);
      }
      if (now < f.phaseStart + turnaround) break;
      if (isDark(now) && !nightRunwayFor(sim, f)) break; // stays overnight
      const out = departureRunway(sim, sim.flights, f, now);
      if (!out) break; // no usable Runway at all
      f.runway = out.index;
      const leave = chooseHold(sim, f, out, (h) => routeFromStand(sim.network, stand!, h));
      if (!leave) break; // no hold point it can reach: it stays on its Stand
      f.holdTile = leave.hold;
      f.route = leave.route;
      f.routeProgress = 0;
      delete sim.standOccupant[stand!.id];
      f.standId = null;
      enter('taxiOut');
      break;
    }
    case 'holdShort':
    case 'inBay':
      break;
    case 'takeoff': {
      if (now < f.phaseStart + separationOf(sim).takeoff) break;
      const outcome = f.pendingOutcome;
      f.pendingOutcome = null;
      if (outcome === 'crash') {
        crash(sim, f, now, true);
        break;
      }
      if (outcome === 'rejectedTakeoff' || outcome === 'incident') {
        const access = accessOf(sim, f);
        logEvent(sim, now, 'rejectedTakeoff', f);
        if (outcome === 'incident') block(sim, f.runway, incident(sim, f, now, 'incident'));
        // it has braked to a stop and left the Runway at the next exit: taxi back and line up again
        const exit = access
          ? rejectExit(access, f.reverse, AIRCRAFT_TYPES[f.type].size, holdFor(sim, f, access))
          : null;
        const back = access && exit ? chooseHold(sim, f, access, (h) => taxiRoute(sim.network, exit, h)) : null;
        if (!back) {
          enter('holdShort');
          break;
        }
        f.holdTile = back.hold;
        f.route = back.route;
        f.routeProgress = 0;
        enter('taxiOut');
        break;
      }
      earnFee(sim, f);
      countMovement(sim, now);
      enter('departed');
      break;
    }
    case 'departed':
    case 'crashed':
    case 'diverted':
      break;
  }
  return f;
}

/** Sets the flight's world position for rendering, as of minute `t`. */
function place(sim: Simulation, f: Mutable<Flight>, t: number): void {
  f.altitude = 0;
  const share = (minutes: number) => Math.min(1, (t - f.phaseStart) / minutes);
  const access = accessOf(sim, f);
  /** Point along the Runway centre line: `along` in world units from its landing threshold. */
  /** Point on the centre line, `d` world units from the threshold of the direction in use. */
  const onRunway = (a: RunwayAccess, reverse: boolean, d: number): Point => {
    const r = a.runway;
    const len = (a.vertical ? r.h : r.w) * T;
    const along = reverse ? len - d : d;
    return a.vertical ? { x: (r.x + r.w / 2) * T, y: r.y * T + along } : { x: r.x * T + along, y: (r.y + r.h / 2) * T };
  };
  const fromStart = (a: RunwayAccess, reverse: boolean, tile: Tile) => {
    const r = a.runway;
    const along = a.vertical ? (tile.y + 0.5 - r.y) * T : (tile.x + 0.5 - r.x) * T;
    return reverse ? (a.vertical ? r.h : r.w) * T - along : along;
  };
  switch (f.phase) {
    case 'landing': {
      if (!access) break;
      const exit = f.exitTile ?? exitFor(access, f.reverse, AIRCRAFT_TYPES[f.type].size);
      const path = landingPath(fromStart(access, f.reverse, exit), share(separationOf(sim).landing));
      f.position = onRunway(access, f.reverse, path.along);
      f.altitude = path.altitude;
      f.heading = landingHeading(access.vertical, f.reverse);
      return;
    }
    case 'taxiIn':
    case 'taxiOut': {
      const at = alongRoute(f.route, f.routeProgress, f.heading);
      f.position = at.position;
      f.heading = at.heading;
      break;
    }
    case 'inBay':
    case 'onStand': {
      const stand = (standById(sim, f.standId) ?? bayById(sim, f.bayId))!;
      f.position = { x: (stand.x + stand.w / 2) * T, y: (stand.y + stand.h / 2) * T };
      f.heading = parkedHeading(stand);
      break;
    }
    case 'holdShort':
      f.position = tileCentre(access ? holdFor(sim, f, access) : sim.network.holdPoint);
      f.heading = access?.vertical ? 90 : 180;
      break;
    case 'takeoff': {
      if (!access) break;
      const size = AIRCRAFT_TYPES[f.type].size;
      const lineUp = holdFor(sim, f, access);
      const from = fromStart(access, f.reverse, lineUp);
      const s = share(separationOf(sim).takeoff);
      f.heading = landingHeading(access.vertical, f.reverse);
      if (f.pendingOutcome === 'rejectedTakeoff' || f.pendingOutcome === 'incident') {
        // accelerates, aborts and brakes to a stop at the exit it leaves by
        const stop = fromStart(access, f.reverse, rejectExit(access, f.reverse, size, lineUp));
        f.position = onRunway(access, f.reverse, from + (stop - from) * (s * s * (3 - 2 * s)));
        f.altitude = 0;
        return;
      }
      const to = (access.vertical ? access.runway.h : access.runway.w) * T + 60;
      const path = takeoffPath(to - from, TAKEOFF_TILES[size] * T * 0.8, s);
      f.position = onRunway(access, f.reverse, from + path.along);
      f.altitude = path.altitude;
      return;
    }
    default:
      f.position = null;
  }
}

/**
 * Runs as many steps as `newClock` is ahead of the simulation's clock (see clock.advance). `onStep` sees every step
 * (the state before and after it), e.g. to record the Day for its report and replays.
 */
export function runTo(
  sim: Simulation,
  newClock: Day,
  onStep?: (prev: Simulation, next: Simulation) => void,
): Simulation {
  let s = sim;
  while (s.clock.minute + 1e-9 < newClock.minute && !isDayOver(s.clock) && !s.pendingAlert) {
    const next = stepSimulation(s);
    onStep?.(s, next);
    s = next;
  }
  if (s.pendingAlert) return { ...s, clock: { ...s.clock, pendingRealMs: 0 } };
  return { ...s, clock: { ...s.clock, pendingRealMs: newClock.pendingRealMs } };
}

/**
 * Landings still rolling out at 24:00 have touched down: each counts as a Movement (in the last hour) and the aircraft
 * stays overnight. One about to go around or crash does not count.
 */
/** A landing still rolling out that will touch down (not one about to go around or crash). */
const touchesDown = (f: Flight) =>
  f.phase === 'landing' && f.pendingOutcome !== 'goAround' && f.pendingOutcome !== 'crash';

/** Whether an aircraft has landed today (one rolling out at 24:00 counts, see settleLandings) and is still here. */
export function hasLanded(f: Flight): boolean {
  if (f.landedSeq <= 0 || ['holding', 'crashed', 'diverted'].includes(f.phase)) return false;
  return f.phase !== 'landing' || touchesDown(f);
}

export function settleLandings(sim: Simulation): Simulation {
  const rolling = sim.flights.filter(touchesDown).length;
  if (!rolling) return sim;
  const movementsByHour = [...sim.movementsByHour];
  movementsByHour[23] = (movementsByHour[23] ?? 0) + rolling;
  return { ...sim, movements: sim.movements + rolling, movementsByHour };
}

/**
 * Aircraft still on the ground at the end of the Day become the next Day's overnight aircraft; one landing at 24:00
 * counts only if it touches down (see settleLandings), not if it was about to go around or crash.
 */
export function carryOver(sim: Simulation): ScheduledFlight[] {
  const onGround: readonly FlightPhase[] = ['landing', 'taxiIn', 'inBay', 'onStand', 'taxiOut', 'holdShort'];
  return sim.flights
    .filter((f) => onGround.includes(f.phase) && (f.phase !== 'landing' || touchesDown(f)))
    .map((f) => ({ id: f.id, type: f.type, arrivalMinute: 0, overnight: true, arrivalFeePaid: f.unloaded }));
}

/**
 * True when nothing else can happen today: no aircraft still to arrive, in the air or moving, and every
 * aircraft left on the ground stays overnight. The Day can then end early.
 */
export function daySettled(sim: Simulation): boolean {
  const now = sim.clock.minute;
  return sim.flights.every((f) => {
    if (f.phase === 'departed' || f.phase === 'crashed' || f.phase === 'diverted') return true;
    if (f.phase === 'onStand' || f.phase === 'inBay') return isDark(now) && !nightRunwayFor(sim, f);
    return false;
  });
}

/** Ends the Day now (used once it is settled); the clock jumps to 24:00. */
export function finishDay(sim: Simulation): Simulation {
  return { ...sim, clock: { minute: HOURS.curfew, pendingRealMs: 0 } };
}
