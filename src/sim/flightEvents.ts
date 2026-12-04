/**
 * What can happen to a flight during a step (a Diversion, a Crash, an Incident, a fee earned), and the log and
 * blockages that follow. Each mutates the step's working copy of the Simulation.
 */
import { AIRCRAFT_TYPES } from './aircraft';
import { blockMinutes } from './simQueries';
import { blockageMinutes } from './simTuning';
import type { DiversionReason, Flight, Mutable, MutableSim, SimEvent } from './simTypes';
import { storyFor, type StoryKind } from './stories';

export function divert(sim: MutableSim, f: Mutable<Flight>, now: number, reason: DiversionReason): void {
  sim.diversions += 1;
  sim.events.push({ minute: now, kind: 'diversion', flightId: f.id, cost: 0, reason });
  releaseSpots(sim, f);
  f.phase = 'diverted';
  f.phaseStart = now;
}

export function countMovement(sim: MutableSim, now: number): void {
  sim.movements += 1;
  const byHour = [...sim.movementsByHour];
  const hour = Math.min(23, Math.floor(now / 60));
  byHour[hour] = (byHour[hour] ?? 0) + 1;
  sim.movementsByHour = byHour;
}

export function earnFee(sim: MutableSim, f: Flight): void {
  const plain = Math.round(AIRCRAFT_TYPES[f.type].fee * sim.feeFactor);
  const fee = Math.round(AIRCRAFT_TYPES[f.type].fee * sim.feeFactor * (f.feeBonus ?? 1));
  sim.money += fee;
  sim.fees += fee;
  sim.contractFees = (sim.contractFees ?? 0) + fee - plain;
}

export function logEvent(sim: MutableSim, now: number, kind: SimEvent['kind'], f: Flight, blockedUntil?: number): void {
  const story = storyKind(kind, f);
  sim.events.push({
    minute: now,
    kind,
    flightId: f.id,
    cost: 0,
    ...(story ? { story: storyFor(story, f.pendingCause, sim.seed, f.id, now) } : {}),
    ...(blockedUntil !== undefined ? { blockedUntil } : {}),
  });
}

/** Which kind of story an event gets, from what the aircraft was doing. */
function storyKind(kind: SimEvent['kind'], f: Flight): StoryKind | null {
  switch (kind) {
    case 'goAround':
      return 'goAround';
    case 'rejectedTakeoff':
      return 'rejectedTakeoff';
    case 'taxiIncident':
      return 'taxiIncident';
    case 'incident':
      return f.phase === 'takeoff' ? 'takeoffIncident' : 'landingIncident';
    case 'crash':
      return f.phase === 'takeoff' ? 'takeoffCrash' : f.phase === 'holding' ? 'fuelCrash' : 'landingCrash';
    default:
      return null;
  }
}

export function releaseSpots(sim: MutableSim, f: Mutable<Flight>): void {
  if (f.standId) delete sim.standOccupant[f.standId];
  if (f.bayId) delete sim.bayOccupant[f.bayId];
  f.standId = null;
  f.bayId = null;
}

export function crash(sim: MutableSim, f: Mutable<Flight>, now: number, blocksRunway: boolean): void {
  sim.crashes += 1;
  const until =
    blocksRunway && f.runway >= 0
      ? now + blockMinutes(sim, blockageMinutes('crash', AIRCRAFT_TYPES[f.type].size, sim.seed, f.id, now))
      : undefined;
  logEvent(sim, now, 'crash', f, until);
  releaseSpots(sim, f);
  f.phase = 'crashed';
  f.phaseStart = now;
  if (until !== undefined) block(sim, f.runway, until);
}

export function block(sim: MutableSim, runway: number, until: number): void {
  sim.runwayBlockedUntil[runway] = Math.max(sim.runwayBlockedUntil[runway] ?? 0, until);
}

export function incident(sim: MutableSim, f: Flight, now: number, kind: 'incident' | 'taxiIncident'): number {
  const until = now + blockMinutes(sim, blockageMinutes(kind, AIRCRAFT_TYPES[f.type].size, sim.seed, f.id, now));
  logEvent(sim, now, kind, f, until);
  return until;
}
