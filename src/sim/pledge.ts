/**
 * Quota Pledge (being explored in the balance lab, not yet in the game's UI): before a weekday the Player may set the
 * Day's Quota themselves. Above the normal Daily Quota each pledged Movement pays Money at 24:00; below it each one
 * costs Money. Missing the pledged Quota loses the Run, as missing the normal one does. The Sunday Boss Day keeps its
 * fixed Quota. Stretch goals stay where they are (measured from the normal Quota).
 */

/** Pledge tuning *(first guesses, for the lab)*. */
export const PLEDGE = {
  /** Lowest pledge, as a share of every Movement the Day's Demand wants (two per flight; the normal Quota is 75%). */
  minShare: 0.5,
  /** Money per pledged Movement above the normal Quota, paid at 24:00 when the pledge is met. */
  bonusPerMovement: 250,
  /** Money per Movement the pledge is below the normal Quota, charged at 24:00. */
  chargePerMovement: 250,
} as const;

export interface PledgeRange {
  /** The lowest pledge allowed. */
  readonly min: number;
  /** The normal Daily Quota (the pledge when none is set). */
  readonly normal: number;
  /** Every Movement the Day's Demand wants (two per flight). */
  readonly max: number;
  /** False on the Boss Day: its Quota is fixed. */
  readonly open: boolean;
}

export function pledgeRange(normal: number, demand: number, bossDay: boolean): PledgeRange {
  if (bossDay) return { min: normal, normal, max: normal, open: false };
  const max = Math.max(normal, demand * 2);
  return { min: Math.min(normal, Math.ceil(max * PLEDGE.minShare - 1e-9)), normal, max, open: true };
}

/** A pledge kept inside its range (whole Movements). */
export const clampPledge = (r: PledgeRange, pledge: number) =>
  r.open ? Math.max(r.min, Math.min(r.max, Math.round(pledge))) : r.normal;

/** Money the pledge pays (positive) or costs (negative) at 24:00, if met. */
export function pledgeMoney(r: PledgeRange, pledge: number): number {
  const p = clampPledge(r, pledge);
  return p >= r.normal ? (p - r.normal) * PLEDGE.bonusPerMovement : -(r.normal - p) * PLEDGE.chargePerMovement;
}
