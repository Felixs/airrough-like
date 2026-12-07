import { describe, expect, it } from 'vitest';
import { withTuning } from './lab/tuning';
import { clampPledge, PLEDGE, pledgeOutcome, pledgeRange, relievedBossQuota } from './pledge';
import { dayPlan, endDay, pledgeHint, pledgeRangeOf, type RunState, setPledge, startLiveDay, startRun } from './run';

describe('Quota Pledge', () => {
  it('ranges from the normal Quota to every Movement wanted; the Boss Day is fixed', () => {
    // a Week 1 Monday: 30 flights, normal Quota 45, 60 Movements wanted
    expect(pledgeRange(45, 30, false)).toEqual({ min: 45, normal: 45, max: 60, open: true });
    expect(pledgeRange(99, 55, true)).toEqual({ min: 99, normal: 99, max: 99, open: false });
    const r = pledgeRange(45, 30, false);
    expect(clampPledge(r, 80)).toBe(60);
    expect(clampPledge(r, 10)).toBe(45);
  });

  it('met, it earns Boss Relief; missed, it costs Money per Movement short and wipes the Relief, the Run goes on', () => {
    const r = pledgeRange(45, 30, false);
    expect(pledgeOutcome(r, 45, 45)).toMatchObject({ kept: true, money: 0, relief: 0 });
    expect(pledgeOutcome(r, 53, 55)).toMatchObject({
      kept: true,
      met: true,
      money: 0,
      relief: 8 * PLEDGE.bossReliefPerMovement,
    });
    expect(pledgeOutcome(r, 53, 50)).toMatchObject({
      kept: true,
      met: false,
      money: -3 * PLEDGE.penaltyPerMovement,
      wipesRelief: true,
    });
    expect(pledgeOutcome(r, 53, 44).kept).toBe(false); // below the normal Quota still loses
  });

  it('Boss Relief lowers the Boss Quota up to a cap', () => {
    expect(relievedBossQuota(200, 5.5)).toBe(195);
    expect(relievedBossQuota(200, 500)).toBe(200 - Math.floor(200 * PLEDGE.bossReliefMaxShare));
  });

  it('the variants the lab tried: Money and Score rewards, pledging lower, a miss losing the Run', () => {
    const tried = {
      'PLEDGE.allowBelow': 1,
      'PLEDGE.loseOnMiss': 1,
      'PLEDGE.bonusPerMovement': 250,
      'PLEDGE.scorePerMovement': 100,
    } as const;
    withTuning(tried, () => {
      const r = pledgeRange(45, 30, false);
      expect(r.min).toBe(30);
      expect(pledgeOutcome(r, 50, 52)).toMatchObject({ money: 5 * 250, score: 500 });
      expect(pledgeOutcome(r, 40, 52)).toMatchObject({ kept: true, money: -5 * PLEDGE.chargePerMovement });
      expect(pledgeOutcome(r, 55, 50).kept).toBe(false);
    });
  });

  /** A Day that ends with this many Movements. */
  const ended = (run: RunState, movements: number) => {
    const s = startLiveDay(run);
    return endDay(run, { ...s, movements, clock: { ...s.clock, minute: 24 * 60 } });
  };

  it('becomes the Day’s Quota; Relief carries to the Boss Day and is spent there', () => {
    let run = startRun(7);
    const { normal } = pledgeRangeOf(run);
    expect(dayPlan(run).quota).toBe(normal);
    expect(pledgeHint(run)).toBeNull();
    const met = ended(setPledge(run, normal + 8), normal + 8);
    expect(met.status).toBe('planning');
    expect(met.history.at(-1)!.quota).toBe(normal + 8);
    expect(met.history.at(-1)!.pledge).toMatchObject({ normal, met: true });
    expect(met.bossRelief).toBe(8 * PLEDGE.bossReliefPerMovement);
    expect(met.pledge).toBeNull();
    expect(pledgeHint(met)).not.toBeNull();
    // missed (normal Quota met): Money and the Relief are gone, the Run goes on
    const missed = ended(setPledge(met, pledgeRangeOf(met).normal + 6), pledgeRangeOf(met).normal + 2);
    expect(missed.status).toBe('planning');
    expect(missed.bossRelief).toBe(0);
    expect(missed.history.at(-1)!.pledge!.money).toBe(-4 * PLEDGE.penaltyPerMovement);
    // Relief earned this Week lowers Sunday's Quota
    run = { ...met, weekday: 6, bossRelief: 10 };
    const plain = dayPlan({ ...run, bossRelief: 0 }).quota;
    expect(dayPlan(run).quota).toBe(relievedBossQuota(plain, 10));
    expect(pledgeRangeOf(run).open).toBe(false);
    expect(ended(run, dayPlan(run).quota).bossRelief).toBe(0);
  });
});
