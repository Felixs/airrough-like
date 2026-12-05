/**
 * Stretch goals: Bronze, Silver and Gold targets above the Daily Quota. Each one reached pays extra Score (so Air
 * Miles), more in later Weeks; they never pay Money, and missing them costs nothing.
 */

export type StretchTier = 'bronze' | 'silver' | 'gold';

/**
 * Each tier sits a share of the way from the Quota to every Movement the Day's Demand wants (two per flight), and
 * pays its Score × the Week number.
 */
export const STRETCH: ReadonlyArray<{
  readonly tier: StretchTier;
  readonly name: string;
  readonly share: number;
  readonly scorePerWeek: number;
}> = [
  { tier: 'bronze', name: 'Bronze', share: 0.3, scorePerWeek: 500 },
  { tier: 'silver', name: 'Silver', share: 0.6, scorePerWeek: 1_000 },
  { tier: 'gold', name: 'Gold', share: 0.9, scorePerWeek: 2_000 },
];

export interface StretchGoal {
  readonly tier: StretchTier;
  readonly name: string;
  /** Movements needed. */
  readonly movements: number;
  /** Score it pays when reached. */
  readonly score: number;
}

/** A Day's stretch goals, lowest first; each needs more Movements than the one before (none when Demand is too low). */
export function stretchGoals(quota: number, demand: number, week: number): StretchGoal[] {
  const all = demand * 2;
  const out: StretchGoal[] = [];
  for (const s of STRETCH) {
    const movements = quota + Math.ceil(s.share * (all - quota) - 1e-9);
    if (movements <= (out[out.length - 1]?.movements ?? quota)) continue;
    out.push({ tier: s.tier, name: s.name, movements, score: s.scorePerWeek * week });
  }
  return out;
}

/** The goals reached with this many Movements. */
export const stretchReached = (goals: readonly StretchGoal[], movements: number) =>
  goals.filter((g) => movements >= g.movements);

/** The next goal still to reach (null: all reached, or none). */
export const nextStretch = (goals: readonly StretchGoal[], movements: number) =>
  goals.find((g) => movements < g.movements) ?? null;
