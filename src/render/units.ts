import { TILE_SIZE } from '../sim/layout';

/**
 * The 3D view uses the simulation's world units (1 tile = TILE_SIZE units) on the ground plane: the simulation's x is
 * east, its y is south, so a point (x, y) is drawn at (x, height, −y). One tile stands for 16 m.
 */
export const METRE = TILE_SIZE / 16;

/** Highest point of a landing or takeoff on the map, in world units (the simulation's altitude 1). */
export const CLIMB = 45;

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
