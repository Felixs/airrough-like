/**
 * Where and why aircraft are waiting, step by step (for the Day's analysis).
 */
import { AIRCRAFT_TYPES } from './aircraft';
import {
  accessOf,
  fittingRunways,
  freeFittingBay,
  freeFittingStand,
  landingUsable,
  runwayUsableFor,
  usable,
} from './simQueries';
import { HOURS } from './simTuning';
import type { Flight, Simulation } from './simTypes';
import type { Tile } from './taxi';

/**
 * Why an aircraft is not getting on with its Day: `stands` (no fitting Stand free: Holding with nowhere to park, or in a
 * Holding Bay), `runway` (waiting its turn for a Runway: Holding or holding short), `closed` (every fitting Runway is
 * closed: Crash, Incident, Twist, wind changeover, dark), `taxiway` (standing still on a Taxiway behind or in front of
 * other aircraft) or `incident` (stopped by a Taxiway Incident, or waiting in front of one).
 */
export type WaitCause = 'stands' | 'runway' | 'closed' | 'taxiway' | 'incident';

export interface WaitSample {
  readonly flightId: string;
  readonly cause: WaitCause;
  /** `stands`: the kind of Stand it waits for, e.g. "terminal:medium" (the smallest Stand that fits it). */
  readonly group?: string;
  /** `runway` / `closed`: the Runway (index into layout.runways) it waits for, when known. */
  readonly runway?: number;
  /** On the ground: the tile it stands on. */
  readonly tile?: Tile;
}

/** Every aircraft that spent the step `prev` → `next` waiting, and why. Each sample stands for one step (STEP_MINUTES). */
export function waitsOf(prev: Simulation, next: Simulation): WaitSample[] {
  const now = prev.clock.minute;
  if (now < HOURS.operationsStart) return [];
  const before = new Map(prev.flights.map((f) => [f.id, f]));
  const out: WaitSample[] = [];
  const groupOf = (f: Flight) =>
    `${AIRCRAFT_TYPES[f.type].purpose === 'passenger' ? 'terminal' : 'cargoHub'}:${AIRCRAFT_TYPES[f.type].size}`;
  const incidentActive = next.flights.some((f) => f.stoppedUntil > now);
  const tileOf = (f: Flight): Tile | undefined => f.route[Math.min(Math.floor(f.routeProgress), f.route.length - 1)];
  for (const f of next.flights) {
    const was = before.get(f.id);
    if (!was) continue;
    switch (f.phase) {
      case 'holding': {
        if (was.phase !== 'holding') break; // just arrived this step
        if (!runwayUsableFor(next, f, now)) {
          const fitting = fittingRunways(next, f)[0];
          out.push({ flightId: f.id, cause: 'closed', ...(fitting ? { runway: fitting.index } : {}) });
        } else if (!freeFittingStand(next, f) && !freeFittingBay(next, f))
          out.push({ flightId: f.id, cause: 'stands', group: groupOf(f) });
        else
          out.push({
            flightId: f.id,
            cause: 'runway',
            runway: fittingRunways(next, f).find((a) => landingUsable(next, a, now))?.index ?? -1,
          });
        break;
      }
      case 'inBay':
        if (!f.standId) out.push({ flightId: f.id, cause: 'stands', group: groupOf(f) });
        break;
      case 'holdShort': {
        if (was.phase !== 'holdShort') break;
        const access = accessOf(next, f);
        const open = access && usable(next, access, now);
        out.push({
          flightId: f.id,
          cause: open ? 'runway' : 'closed',
          runway: f.runway,
          ...(tileOf(f) ? { tile: tileOf(f)! } : {}),
        });
        break;
      }
      case 'taxiIn':
      case 'taxiOut': {
        if (f.phase === 'taxiIn' && !f.standId && !f.bayId && f.routeProgress >= f.route.length - 1) {
          out.push({ flightId: f.id, cause: 'stands', group: groupOf(f) }); // a Mayday by its exit, nowhere to park
          break;
        }
        if (was.phase !== f.phase || was.route !== f.route) break;
        const tile = tileOf(f);
        const still =
          f.stoppedUntil > now ||
          f.waitingSince !== undefined ||
          (f.routeProgress === was.routeProgress && f.routeProgress < f.route.length - 1);
        if (!still) break;
        // stopped by an Incident, or waiting in line while one closes a Taxiway; otherwise held up by other aircraft
        const incident = f.stoppedUntil > now || (f.waitingSince !== undefined && incidentActive);
        out.push({ flightId: f.id, cause: incident ? 'incident' : 'taxiway', ...(tile ? { tile } : {}) });
        break;
      }
      default:
        break;
    }
  }
  return out;
}
