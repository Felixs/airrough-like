import { describe, expect, it } from 'vitest';
import { withTuning } from './lab/tuning';
import { clampPledge, PLEDGE, pledgeOutcome, pledgeRange, relievedBossQuota } from './pledge';
import { dayPlan, endDay, pledgeRangeOf, setPledge, startLiveDay, startRun, type RunState } from './run';

describe('Quota Pledge', () => {
  it('ranges from half of every Movement wanted to all of them; the Boss Day is fixed', () => {
    // a Week 1 Monday: 30 flights, normal Quota 45, 60 Movements wanted
    expect(pledgeRange(45, 30, false)).toEqual({ min: 30, normal: 45, max: 60, open: true });
    expect(pledgeRange(99, 55, true)).toEqual({ min: 99, normal: 99, max: 99, open: false });
    const r = pledgeRange(45, 30, false);
    expect(clampPledge(r, 80)).toBe(60);
    expect(clampPledge(r, 10)).toBe(30);
  });

  it('pays per Movement above the normal Quota and charges per Movement below', () => {
    const r = pledgeRange(45, 30, false);
    expect(pledgeOutcome(r, 45, 45).money).toBe(0);
    expect(pledgeOutcome(r, 50, 52)).toMatchObject({ kept: true, met: true, money: 5 * PLEDGE.bonusPerMovement });
    expect(pledgeOutcome(r, 40, 52)).toMatchObject({ kept: true, money: -5 * PLEDGE.chargePerMovement });
    expect(pledgeOutcome(r, 40, 39).kept).toBe(false);
  });

  it('a missed pledge loses the Run, or in the softer mode costs Money per Movement short', () => {
    const r = pledgeRange(45, 30, false);
    expect(pledgeOutcome(r, 55, 50)).toMatchObject({ kept: false, met: false });
    withTuning({ 'PLEDGE.loseOnMiss': 0 }, () => {
      expect(pledgeOutcome(r, 55, 50)).toMatchObject({ kept: true, met: false, money: -5 * PLEDGE.penaltyPerMovement });
      expect(pledgeOutcome(r, 55, 44).kept).toBe(false); // below the normal Quota still loses
    });
  });

  it('can keep pledges at or above the normal Quota, and a miss can wipe the Week’s Boss Relief', () => {
    withTuning({ 'PLEDGE.allowBelow': 0, 'PLEDGE.loseOnMiss': 0, 'PLEDGE.missWipesRelief': 1 }, () => {
      const r = pledgeRange(45, 30, false);
      expect(r.min).toBe(45);
      expect(pledgeOutcome(r, 55, 50)).toMatchObject({ kept: true, wipesRelief: true });
      expect(pledgeOutcome(r, 55, 56).wipesRelief).toBe(false);
    });
  });

  it('Score and Boss Relief rewards; Relief lowers the Boss Quota up to a cap', () => {
    const r = pledgeRange(45, 30, false);
    withTuning({ 'PLEDGE.scorePerMovement': 100, 'PLEDGE.bossReliefPerMovement': 0.5 }, () => {
      expect(pledgeOutcome(r, 55, 60)).toMatchObject({ score: 1000, relief: 5 });
      expect(relievedBossQuota(200, 5.5)).toBe(195);
      expect(relievedBossQuota(200, 500)).toBe(200 - Math.floor(200 * PLEDGE.bossReliefMaxShare));
    });
  });

  /** A Day that ends with this many Movements. */
  const ended = (run: RunState, movements: number) => {
    const s = startLiveDay(run);
    return endDay(run, { ...s, movements, clock: { ...s.clock, minute: 24 * 60 } });
  };

  it('becomes the Day’s Quota: met, it pays at 24:00; missed, the Run is lost', () => {
    const run = startRun(7);
    const { normal, max } = pledgeRangeOf(run);
    expect(dayPlan(run).quota).toBe(normal);
    const pledged = setPledge(run, normal + 6);
    expect(ended(pledged, normal + 6).money - ended(run, normal + 6).money).toBe(6 * PLEDGE.bonusPerMovement);
    expect(ended(pledged, normal + 6).history.at(-1)!.quota).toBe(normal + 6);
    expect(ended(pledged, normal + 6).pledge).toBeNull();
    // the normal Quota met, the pledge missed: the Run is lost
    expect(ended(pledged, normal + 5).status).toBe('lost');
    // a low pledge costs Money but keeps the Run with fewer Movements
    const low = setPledge(run, normal - 4);
    expect(ended(low, normal - 4).status).toBe('planning');
    expect(ended(low, normal).money - ended(run, normal).money).toBe(-4 * PLEDGE.chargePerMovement);
    expect(setPledge(run, max + 10).pledge).toBe(max);
  });
});
