/**
 * The shape of landings and takeoffs: how far along the Runway and how high an aircraft is at each moment.
 */
import { TILE_SIZE } from './layout';
import type { Tile } from './taxi';

const T = TILE_SIZE;

/**
 * How far along a route an aircraft gets with `budget` tiles' worth of taxiing from `progress`: each tile where the
 * route turns costs `turnCost` instead of 1, so aircraft slow down through turns.
 */
export function advanceAlong(route: readonly Tile[], progress: number, budget: number, turnCost: number): number {
  const last = route.length - 1;
  let at = progress;
  let left = budget;
  while (left > 1e-9 && at < last) {
    const i = Math.floor(at);
    const a = route[i - 1];
    const b = route[i]!;
    const c = route[i + 1]!;
    // the tile being crossed is a turn when the way in and the way out differ
    const turning = !!a && (b.x - a.x !== c.x - b.x || b.y - a.y !== c.y - b.y);
    const cost = turning ? turnCost : 1;
    const step = Math.min(i + 1 - at, left / cost);
    at += step;
    left -= step * cost;
  }
  return Math.min(at, last);
}

/** Approach before the threshold, in world units (drawn descending onto the Runway). */
const APPROACH_UNITS = 60;

/** Touchdown point past the threshold, in world units. */
const TOUCHDOWN_UNITS = 2 * T;

/**
 * A landing over its share `s` (0…1) of the landing time: a steady descent from the approach to touchdown, then braking
 * evenly to taxi speed at the exit (`exitAlong` from the threshold). Altitude 1 at the start of the approach, 0 on the ground.
 */
export function landingPath(exitAlong: number, s: number): { along: number; altitude: number } {
  const air = APPROACH_UNITS + TOUCHDOWN_UNITS;
  const roll = Math.max(1, exitAlong - TOUCHDOWN_UNITS);
  // same speed at touchdown, braking evenly to a stop: the roll takes twice as long per unit as the air part
  const flare = air / (air + 2 * roll);
  if (s < flare) return { along: -APPROACH_UNITS + air * (s / flare), altitude: 1 - s / flare };
  const u = (s - flare) / (1 - flare);
  return { along: TOUCHDOWN_UNITS + roll * (1 - (1 - u) * (1 - u)), altitude: 0 };
}

/** A takeoff over its share `s`: accelerating down the Runway, lifting off after `rotate` units and climbing away. */
export function takeoffPath(total: number, rotate: number, s: number): { along: number; altitude: number } {
  const along = total * s * s;
  return { along, altitude: along <= rotate ? 0 : Math.min(1, (along - rotate) / Math.max(1, total - rotate)) };
}
