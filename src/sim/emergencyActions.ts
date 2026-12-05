/**
 * The Player's side of a Live Day: Emergency Actions and answering Alerts (Emergency, Fuel).
 */
import { AIRCRAFT_TYPES, sizeRank } from './aircraft';
import { STEP_MINUTES } from './clock';
import { divert, logEvent } from './flightEvents';
import type { Stand, SupportRole } from './layout';
import { createRandom, mixSeed } from './random';
import { standById, turnaroundMinutes } from './simQueries';
import { ACTION_IDS, ACTIONS, secondRollChance, type ActionId } from './simTuning';
import type { Flight, Mutable, MutableSim, Simulation } from './simTypes';

export interface ActionStatus {
  readonly ready: boolean;
  /** Minutes until the cooldown ends (0 when ready). */
  readonly cooldownLeft: number;
  /** Support Building the action needs but the airport lacks. */
  readonly missing: SupportRole | null;
}

export function actionAvailability(sim: Simulation): Record<ActionId, ActionStatus> {
  const roles = new Set(sim.layout.structures.flatMap((s) => (s.kind === 'supportBuilding' ? [s.role] : [])));
  const now = sim.clock.minute;
  const out = {} as Record<ActionId, ActionStatus>;
  for (const id of ACTION_IDS) {
    const needs = ACTIONS[id].needs;
    const missing = needs && !roles.has(needs) ? needs : null;
    const cooldownLeft = Math.max(0, sim.cooldownUntil[id] - now);
    out[id] = { ready: !missing && cooldownLeft === 0, cooldownLeft, missing };
  }
  return out;
}

/** The Holding aircraft most in need: lowest Fuel Reserve. */
export function mostUrgentHolding(sim: Simulation): Flight | undefined {
  return sim.flights.filter((f) => f.phase === 'holding').sort((a, b) => a.fuelMinutes - b.fuelMinutes)[0];
}

/** Uses an Emergency Action; throws if it isn't ready or has no valid target. */
export function useAction(prev: Simulation, id: ActionId, targetId?: string): Simulation {
  const status = actionAvailability(prev)[id];
  if (!status.ready)
    throw new Error(
      status.missing ? `Needs a ${status.missing}` : `On cooldown for ${Math.ceil(status.cooldownLeft)} min`,
    );
  const now = prev.clock.minute;
  const sim: MutableSim = {
    ...prev,
    standOccupant: { ...prev.standOccupant },
    bayOccupant: { ...prev.bayOccupant },
    events: [...prev.events],
    flights: prev.flights.map((f) => ({ ...f })),
    cooldownUntil: { ...prev.cooldownUntil, [id]: now + ACTIONS[id].cooldownMinutes * prev.cooldownFactor },
    runwayBusyUntil: [...prev.runwayBusyUntil],
    runwayBlockedUntil: [...prev.runwayBlockedUntil],
    runwayReverse: [...prev.runwayReverse],
    changeoverUntil: [...prev.changeoverUntil],
  };
  const flights = sim.flights as Mutable<Flight>[];
  const holdingTarget = () => {
    const target = targetId
      ? flights.find((f) => f.id === targetId)
      : (mostUrgentHolding(sim) as Mutable<Flight> | undefined);
    if (target?.phase !== 'holding') throw new Error('No Holding aircraft to target');
    return flights.find((f) => f.id === target.id)!;
  };
  switch (id) {
    case 'priorityLanding':
      holdingTarget().priority = true;
      break;
    case 'manualDivert':
      divert(sim, holdingTarget(), now, 'manual');
      break;
    case 'rushTurnaround': {
      // The Stand the most urgent Holding aircraft waits for: of the Stands that fit it, the one that frees first.
      const waiting = holdingTarget();
      const remaining = (f: Flight) => f.phaseStart + turnaroundMinutes(f, standById(sim, f.standId)!, sim) - now;
      const occupant = flights
        .filter((f) => f.phase === 'onStand' && !f.rushed && f.standId)
        .filter((f) => {
          const stand = standById(sim, f.standId)!;
          return freeFittingStandAmong(waiting, [stand]);
        })
        .sort((a, b) => remaining(a) - remaining(b))[0];
      if (!occupant) throw new Error('No Stand to rush for that aircraft');
      occupant.rushed = true;
      break;
    }
  }
  return sim;
}

function freeFittingStandAmong(flight: Flight, stands: readonly Stand[]): boolean {
  const type = AIRCRAFT_TYPES[flight.type];
  const serves = type.purpose === 'passenger' ? 'terminal' : 'cargoHub';
  return stands.some((s) => s.serves === serves && sizeRank(s.size) >= sizeRank(type.size));
}

/** Emergency Alert: the Player intervenes and gets a second roll to avoid the Crash. */
export function resolveEmergency(prev: Simulation): Simulation {
  const alert = prev.pendingAlert;
  if (alert?.kind !== 'emergency') return prev;
  const rng = createRandom(mixSeed(prev.seed, Math.round(prev.clock.minute / STEP_MINUTES), 0xe1));
  const saved = rng.next() < secondRollChance(prev.controllerTrainingLevel);
  return {
    ...prev,
    pendingAlert: null,
    flights: prev.flights.map((f) =>
      f.id !== alert.flightId || !saved
        ? f
        : // saved: a landing goes around, except on a Mayday (no fuel for that): it gets down safely
          {
            ...f,
            pendingOutcome: f.phase !== 'landing' ? 'rejectedTakeoff' : prev.mayday.includes(f.id) ? null : 'goAround',
          },
    ),
  };
}

/**
 * The low-fuel decision: `divert` sends the aircraft away now (no fees, no Movement, no fine); `mayday` declares an
 * emergency: it lands next, every Runway stops for it until it is down, and if its landing goes wrong it crashes,
 * having no fuel to go around.
 */
export function resolveFuel(prev: Simulation, choice: 'divert' | 'mayday'): Simulation {
  const alert = prev.pendingAlert;
  if (alert?.kind !== 'fuel') return prev;
  const sim = {
    ...prev,
    pendingAlert: null,
    events: [...prev.events],
    flights: prev.flights.map((f) => ({ ...f })),
    standOccupant: { ...prev.standOccupant },
    bayOccupant: { ...prev.bayOccupant },
  } as unknown as MutableSim;
  const f = sim.flights.find((x) => x.id === alert.flightId) as Mutable<Flight> | undefined;
  if (f?.phase !== 'holding') return { ...prev, pendingAlert: null };
  if (choice === 'divert') divert(sim, f, prev.clock.minute, 'lowFuel');
  else {
    sim.mayday = [...sim.mayday, f.id];
    f.priority = true;
    logEvent(sim, prev.clock.minute, 'mayday', f);
  }
  return sim as unknown as Simulation;
}

/** Clears a pending Alert so the Day can go on. An Emergency Alert takes its second roll; a low-fuel aircraft declares a Mayday. */
export function acknowledgeAlert(sim: Simulation): Simulation {
  if (sim.pendingAlert?.kind === 'emergency') return resolveEmergency(sim);
  if (sim.pendingAlert?.kind === 'fuel') return resolveFuel(sim, 'mayday');
  return { ...sim, pendingAlert: null };
}
