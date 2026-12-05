/**
 * The Daily Challenge: one Run a day on a seed made from the date (UTC), so everyone plays the same airport, Schedule
 * and Twists. It starts without Unlockables or Boosts, so results compare; it still pays Air Miles. The best Score
 * per date is kept in the browser, and the Score Screen offers a result line to copy and share.
 */
import { MAX_SEED } from '../sim/run';
import { KEYS, readSave, writeSave, type KeyValueStore } from '../sim/save';

/** Today's date for the Daily Challenge, "YYYY-MM-DD" in UTC (the same day everywhere). */
export const dailyDate = (now: Date): string => now.toISOString().slice(0, 10);

/** The seed of a date's Daily Challenge (FNV-1a of the date; never 0). */
export function dailySeed(date: string): number {
  let h = 0x811c9dc5;
  for (const c of `aab-daily-${date}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h % MAX_SEED || 1;
}

/** Best Score per date; only the newest dates are kept. */
export type DailyBests = Record<string, number>;
export const DAILY_KEEP = 60;

export function loadDailyBests(store: KeyValueStore): DailyBests {
  const r = readSave(store, KEYS.daily, 1);
  if (r.kind !== 'ok' || !r.data || typeof r.data !== 'object') return {};
  const out: DailyBests = {};
  for (const [date, score] of Object.entries(r.data as Record<string, unknown>))
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof score === 'number' && Number.isFinite(score)) out[date] = score;
  return out;
}

export interface DailyResult {
  readonly date: string;
  /** The best Score on this date so far, this Run included. */
  readonly best: number;
  /** This Run beat (or set) the best. */
  readonly newBest: boolean;
}

/** Records a Daily Challenge Score (again after Endless Mode adds to it): keeps the best for its date. */
export function recordDaily(store: KeyValueStore, date: string, score: number): DailyResult {
  const bests = loadDailyBests(store);
  const before = bests[date];
  const newBest = before === undefined || score > before;
  if (newBest) bests[date] = score;
  const kept = Object.fromEntries(
    Object.entries(bests)
      .sort(([a], [b]) => (a < b ? 1 : -1))
      .slice(0, DAILY_KEEP),
  );
  writeSave(store, KEYS.daily, kept, 1);
  return { date, best: newBest ? score : (before ?? score), newBest };
}

/** The line to share: "✈ Airport Auto Battler · Daily 2026-12-05 · 🏆 Won · Score 31,200 · 28 Days · 1,904 Movements". */
export function dailyResultLine(r: {
  readonly date: string;
  readonly score: number;
  readonly won: boolean;
  readonly endless: boolean;
  readonly daysSurvived: number;
  readonly movements: number;
}): string {
  const n = (x: number) => x.toLocaleString('en-US');
  const result = r.endless ? '♾ Endless' : r.won ? '🏆 Won' : '✗ Lost';
  return `✈ Airport Auto Battler · Daily ${r.date} · ${result} · Score ${n(r.score)} · ${n(r.daysSurvived)} Days · ${n(r.movements)} Movements`;
}
