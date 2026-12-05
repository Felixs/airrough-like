import { describe, expect, it } from 'vitest';
import { dayPlan, endDay, runScore, startLiveDay, startRun } from './run';
import { nextStretch, stretchGoals, stretchReached } from './stretch';

describe('Stretch goals', () => {
  it('sit 30%, 60% and 90% of the way from the Quota to every Movement the Demand wants, paying more each Week', () => {
    // a Week 1 Monday: 30 flights, Quota 45, 60 Movements wanted
    expect(stretchGoals(45, 30, 1)).toEqual([
      { tier: 'bronze', name: 'Bronze', movements: 50, score: 500 },
      { tier: 'silver', name: 'Silver', movements: 54, score: 1_000 },
      { tier: 'gold', name: 'Gold', movements: 59, score: 2_000 },
    ]);
    // a Boss Day's Quota leaves a narrower gap; Week 3 pays three times as much
    expect(stretchGoals(99, 55, 3).map((g) => [g.movements, g.score])).toEqual([
      [103, 1_500],
      [106, 3_000],
      [109, 6_000],
    ]);
  });

  it('drop tiers that would need no more Movements than the one below', () => {
    // one Movement between the Quota and every flight: only Bronze is left
    expect(stretchGoals(9, 5, 1).map((g) => g.tier)).toEqual(['bronze']);
    expect(stretchGoals(10, 5, 1)).toEqual([]);
  });

  it('tell what is reached and what comes next', () => {
    const goals = stretchGoals(45, 30, 1);
    expect(stretchReached(goals, 54).map((g) => g.tier)).toEqual(['bronze', 'silver']);
    expect(nextStretch(goals, 54)?.tier).toBe('gold');
    expect(nextStretch(goals, 60)).toBeNull();
  });

  it('add their Score to the Day report and the Run', () => {
    const run = startRun(7);
    const plan = dayPlan(run);
    const goals = stretchGoals(plan.quota, plan.demand, run.week);
    const s = startLiveDay(run);
    const played = { ...s, movements: goals[1]!.movements, clock: { ...s.clock, minute: 24 * 60 } };
    const after = endDay(run, played);
    expect(after.history.at(-1)!.stretch).toEqual({ tier: 'silver', score: goals[0]!.score + goals[1]!.score });
    expect(after.stats.stretchScore).toBe(goals[0]!.score + goals[1]!.score);
    const without = endDay(run, { ...played, movements: plan.quota });
    expect(without.history.at(-1)!.stretch).toBeUndefined();
    expect(runScore(after) - runScore(without)).toBe(
      goals[0]!.score + goals[1]!.score + (goals[1]!.movements - plan.quota) * 50,
    );
  });
});
