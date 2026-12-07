/**
 * Quota Pledge (being explored in the balance lab, not yet in the game's UI): before a weekday the Player may set the
 * Day's Quota themselves. Above the normal Daily Quota a met pledge pays a reward at 24:00 (Money, Score, and/or
 * Boss Relief: a lower Quota on the Week's Boss Day); below it each Movement costs Money. A missed pledge either loses
 * the Run or, in the softer mode, costs Money per Movement short (the Run is lost only below the normal Quota). The
 * Sunday Boss Day keeps its fixed Quota (less any Boss Relief). Stretch goals stay measured from the normal Quota.
 */

/** Pledge tuning *(first guesses, for the lab)*. */
export const PLEDGE = {
  /** Lowest pledge, as a share of every Movement the Day's Demand wants (two per flight; the normal Quota is 75%). */
  minShare: 0.5,
  /** Money per pledged Movement above the normal Quota, paid at 24:00 when the pledge is met. */
  bonusPerMovement: 250,
  /** Score per pledged Movement above the normal Quota, when the pledge is met. */
  scorePerMovement: 0,
  /** Boss Relief per pledged Movement above the normal Quota, when met: Movements off the Week's Boss Quota. */
  bossReliefPerMovement: 0,
  /** Boss Relief lowers the Boss Quota by at most this share. */
  bossReliefMaxShare: 0.15,
  /** Money per Movement the pledge is below the normal Quota, charged at 24:00. */
  chargePerMovement: 250,
  /** 1: a missed pledge loses the Run. 0: it costs `penaltyPerMovement` per Movement short instead. */
  loseOnMiss: 1,
  /** Money per Movement short of a missed pledge (when `loseOnMiss` is 0). */
  penaltyPerMovement: 500,
};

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

export interface PledgeOutcome {
  /** The Run goes on (the Quota that counts was met). */
  readonly kept: boolean;
  /** The pledge itself was met. */
  readonly met: boolean;
  /** Money paid (positive) or charged (negative) at 24:00. */
  readonly money: number;
  /** Score earned. */
  readonly score: number;
  /** Boss Relief earned (Movements, may be fractional). */
  readonly relief: number;
}

/** What a Day with this pledge and these Movements brings. */
export function pledgeOutcome(r: PledgeRange, pledge: number, movements: number): PledgeOutcome {
  const p = clampPledge(r, pledge);
  const met = movements >= p;
  if (p < r.normal) return { kept: met, met, money: -(r.normal - p) * PLEDGE.chargePerMovement, score: 0, relief: 0 };
  const above = p - r.normal;
  if (met)
    return {
      kept: true,
      met,
      money: above * PLEDGE.bonusPerMovement,
      score: above * PLEDGE.scorePerMovement,
      relief: above * PLEDGE.bossReliefPerMovement,
    };
  if (PLEDGE.loseOnMiss || movements < r.normal) return { kept: false, met, money: 0, score: 0, relief: 0 };
  return { kept: true, met, money: -(p - movements) * PLEDGE.penaltyPerMovement, score: 0, relief: 0 };
}

/** The Boss Quota after Boss Relief. */
export const relievedBossQuota = (quota: number, relief: number) =>
  quota - Math.min(Math.floor(relief), Math.floor(quota * PLEDGE.bossReliefMaxShare));
