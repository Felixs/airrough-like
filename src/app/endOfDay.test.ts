import { describe, expect, it } from 'vitest';
import { analyseDay, createTally } from '../sim/analysis';
import { startLiveDay, startRun } from '../sim/run';
import { bookDay } from './endOfDay';

const run = startRun(1);
const sim = (() => {
  const s = startLiveDay(run);
  return { ...s, clock: { ...s.clock, minute: 24 * 60 } };
})();

describe('Booking a Day', () => {
  it('books the Day with its analysis', () => {
    const booked = bookDay(run, sim, () => analyseDay(createTally(sim), sim));
    expect(booked.errors).toEqual([]);
    expect(booked.run?.dayIndex).toBe(run.dayIndex + 1);
    expect(booked.run?.history.at(-1)?.analysis).toBeDefined();
  });

  it('still books the Day when its analysis breaks, and reports what broke', () => {
    const booked = bookDay(run, sim, () => {
      throw new Error('analysis broke');
    });
    expect(booked.errors).toEqual(['analysis broke']);
    expect(booked.run?.dayIndex).toBe(run.dayIndex + 1);
    expect(booked.run?.history.at(-1)?.analysis).toBeUndefined();
  });

  it('gives no Run (back to the Main Menu) when the Day cannot be booked at all', () => {
    const broken = { ...sim, flights: null } as never;
    const booked = bookDay(run, broken, () => {
      throw new Error('analysis broke');
    });
    expect(booked.run).toBeNull();
    expect(booked.errors).toHaveLength(2);
  });
});
