import { describe, expect, it } from 'vitest';
import { MAX_SEED } from '../sim/run';
import { KEYS, memoryStore, writeSave } from '../sim/save';
import { DAILY_KEEP, dailyDate, dailyResultLine, dailySeed, loadDailyBests, recordDaily } from './daily';

describe('Daily Challenge', () => {
  it('takes the date in UTC, so the day is the same everywhere', () => {
    expect(dailyDate(new Date('2026-12-05T23:30:00-05:00'))).toBe('2026-12-06');
    expect(dailyDate(new Date('2026-12-05T00:10:00Z'))).toBe('2026-12-05');
  });

  it('makes one fixed, valid seed per date, different from day to day', () => {
    const seed = dailySeed('2026-12-05');
    expect(dailySeed('2026-12-05')).toBe(seed);
    expect(dailySeed('2026-12-06')).not.toBe(seed);
    const week = ['01', '02', '03', '04', '05', '06', '07'].map((d) => dailySeed(`2027-01-${d}`));
    expect(new Set(week).size).toBe(7);
    for (const s of [seed, ...week]) expect(s >= 1 && s <= MAX_SEED && Number.isInteger(s)).toBe(true);
  });

  it('keeps the best Score per date', () => {
    const store = memoryStore();
    expect(recordDaily(store, '2026-12-05', 9_000)).toEqual({ date: '2026-12-05', best: 9_000, newBest: true });
    expect(recordDaily(store, '2026-12-05', 7_000)).toEqual({ date: '2026-12-05', best: 9_000, newBest: false });
    expect(recordDaily(store, '2026-12-05', 12_000)).toMatchObject({ best: 12_000, newBest: true });
    expect(recordDaily(store, '2026-12-06', 1_000)).toMatchObject({ best: 1_000, newBest: true });
    expect(loadDailyBests(store)).toEqual({ '2026-12-05': 12_000, '2026-12-06': 1_000 });
  });

  it('forgets the oldest dates and ignores damaged entries', () => {
    const store = memoryStore();
    for (let d = 1; d <= DAILY_KEEP + 5; d++)
      recordDaily(
        store,
        `2027-${String(Math.ceil(d / 28)).padStart(2, '0')}-${String(((d - 1) % 28) + 1).padStart(2, '0')}`,
        d,
      );
    const bests = loadDailyBests(store);
    expect(Object.keys(bests)).toHaveLength(DAILY_KEEP);
    expect(bests['2027-01-01']).toBeUndefined();
    writeSave(store, KEYS.daily, { '2026-12-05': 'lots', nonsense: 5, '2026-12-06': 300 }, 1);
    expect(loadDailyBests(store)).toEqual({ '2026-12-06': 300 });
  });

  it('writes a result line to share', () => {
    const line = dailyResultLine({
      date: '2026-12-05',
      score: 31_200,
      won: true,
      endless: false,
      daysSurvived: 28,
      movements: 1_904,
    });
    expect(line).toBe('✈ Airport Auto Battler · Daily 2026-12-05 · 🏆 Won · Score 31,200 · 28 Days · 1,904 Movements');
    expect(
      dailyResultLine({
        date: '2026-12-05',
        score: 4_000,
        won: false,
        endless: false,
        daysSurvived: 3,
        movements: 120,
      }),
    ).toContain('✗ Lost');
  });
});
