/**
 * Quota Pledge: before a weekday the Player may raise the Day's Quota. A met pledge earns Boss Relief (Movements off
 * the Week's Boss Quota, capped); a missed one costs Money per Movement short and wipes the Week's Boss Relief so far,
 * and the Run goes on as long as the normal Quota was met. The Sunday Boss Day's Quota can't be pledged. Stretch goals
 * stay measured from the normal Quota.
 *
 * The table also holds the variants the balance lab tried (Money or Score rewards, pledging lower, a miss losing the
 * Run): set by the lab's overrides, off in the game. See docs/balance-lab.md, "Quota Pledge".
 */

/** Pledge tuning (chosen with the balance lab, 7 Dec 2026). */
export const PLEDGE = {
  /** 1: a pledge may go below the normal Quota (down to `minShare`, for a charge); 0: the normal Quota is the lowest. */
  allowBelow: 0,
  /** Lowest pledge, as a share of every Movement the Day's Demand wants (two per flight; the normal Quota is 75%). */
  minShare: 0.5,
  /** Money per pledged Movement above the normal Quota, paid at 24:00 when the pledge is met. */
  bonusPerMovement: 0,
  /** Score per pledged Movement above the normal Quota, when the pledge is met. */
  scorePerMovement: 0,
  /** Boss Relief per pledged Movement above the normal Quota, when met: Movements off the Week's Boss Quota. */
  bossReliefPerMovement: 0.25,
  /** Boss Relief lowers the Boss Quota by at most this share. */
  bossReliefMaxShare: 0.15,
  /** Money per Movement the pledge is below the normal Quota, charged at 24:00. */
  chargePerMovement: 250,
  /** 1: a missed pledge loses the Run. 0: it costs `penaltyPerMovement` per Movement short instead. */
  loseOnMiss: 0,
  /** Money per Movement short of a missed pledge (when `loseOnMiss` is 0). */
  penaltyPerMovement: 500,
  /** 1: a missed pledge also wipes the Boss Relief earned so far this Week. */
  missWipesRelief: 1,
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
  const lowest = PLEDGE.allowBelow ? Math.ceil(max * PLEDGE.minShare - 1e-9) : normal;
  return { min: Math.min(normal, lowest), normal, max, open: true };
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
  /** The Boss Relief earned so far this Week is lost (a missed pledge, when `missWipesRelief`). */
  readonly wipesRelief: boolean;
}

/** What a Day with this pledge and these Movements brings. */
export function pledgeOutcome(r: PledgeRange, pledge: number, movements: number): PledgeOutcome {
  const p = clampPledge(r, pledge);
  const met = movements >= p;
  if (p < r.normal) {
    const money = -(r.normal - p) * PLEDGE.chargePerMovement;
    return { kept: met, met, money, score: 0, relief: 0, wipesRelief: false };
  }
  const above = p - r.normal;
  if (met)
    return {
      kept: true,
      met,
      money: above * PLEDGE.bonusPerMovement,
      score: above * PLEDGE.scorePerMovement,
      relief: above * PLEDGE.bossReliefPerMovement,
      wipesRelief: false,
    };
  const wipesRelief = !!PLEDGE.missWipesRelief;
  if (PLEDGE.loseOnMiss || movements < r.normal)
    return { kept: false, met, money: 0, score: 0, relief: 0, wipesRelief };
  return { kept: true, met, money: -(p - movements) * PLEDGE.penaltyPerMovement, score: 0, relief: 0, wipesRelief };
}

/** The Boss Quota after Boss Relief. */
export const relievedBossQuota = (quota: number, relief: number) =>
  quota - Math.min(Math.floor(relief), Math.floor(quota * PLEDGE.bossReliefMaxShare));
