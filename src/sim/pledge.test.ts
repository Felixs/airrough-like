import { describe, expect, it } from 'vitest';
import { clampPledge, PLEDGE, pledgeMoney, pledgeRange } from './pledge';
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

  it('pays Money per Movement above the normal Quota and charges per Movement below', () => {
    const r = pledgeRange(45, 30, false);
    expect(pledgeMoney(r, 45)).toBe(0);
    expect(pledgeMoney(r, 50)).toBe(5 * PLEDGE.bonusPerMovement);
    expect(pledgeMoney(r, 40)).toBe(-5 * PLEDGE.chargePerMovement);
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
