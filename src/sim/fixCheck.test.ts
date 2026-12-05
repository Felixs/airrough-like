import { describe, expect, it } from 'vitest';
import type { Bottleneck } from './analysis';
import { analyseDay, createTally } from './analysis';
import { endDay, startLiveDay, startRun } from './run';
import { bottleneckKey, fixCheck } from './fixCheck';

const bottleneck = (kind: Bottleneck['kind'], title: string, waitedMinutes: number, movementsLost = 0): Bottleneck => ({
  kind,
  title,
  detail: '',
  fix: '',
  waitedMinutes,
  movementsLost,
  worst: { from: 360, to: 380, focus: null, label: '' },
});
const stands = (waited: number, lost = 0) => bottleneck('stands', 'Medium Terminal Stands full', waited, lost);
const yesterday = (b: Bottleneck, flights = 30) => ({
  worst: { key: bottleneckKey(b), title: b.title, waitedMinutes: b.waitedMinutes, movementsLost: b.movementsLost },
  flights,
});

describe('Did my fix work?', () => {
  it('says the worst Bottleneck is gone when its cause no longer shows', () => {
    const c = fixCheck(yesterday(stands(190, 4)), {
      bottlenecks: [bottleneck('runway', 'Runway 09-27 at capacity', 30)],
      flights: 34,
    });
    expect(c).toMatchObject({ verdict: 'gone', after: null, moreFlights: 4, stillWorst: false });
  });

  it('weighs minutes waited and Movements lost to call it better, about the same or worse', () => {
    const check = (b: Bottleneck) => fixCheck(yesterday(stands(190, 4)), { bottlenecks: [b], flights: 30 })!;
    // yesterday 190 + 4 × 30 = 310
    expect(check(stands(40)).verdict).toBe('better');
    expect(check(stands(280)).verdict).toBe('same');
    expect(check(stands(300, 4)).verdict).toBe('worse');
    expect(check(stands(40)).stillWorst).toBe(true);
  });

  it('tells kinds of Stand apart, but Runways by their kind (a new Runway changes the title)', () => {
    const cargo = bottleneck('stands', 'Small Cargo Hub Stands full', 200);
    expect(fixCheck(yesterday(stands(100)), { bottlenecks: [cargo], flights: 30 })!.verdict).toBe('gone');
    const runway = fixCheck(yesterday(bottleneck('runway', 'Runway 09-27 at capacity', 100)), {
      bottlenecks: [bottleneck('runway', 'Runway 09L-27R at capacity', 95)],
      flights: 30,
    });
    expect(runway!.verdict).toBe('same');
  });

  it('has nothing to compare on the first Day or after a Day without a Bottleneck', () => {
    expect(fixCheck(undefined, { bottlenecks: [stands(10)], flights: 30 })).toBeNull();
    expect(fixCheck({ flights: 30 }, { bottlenecks: [stands(10)], flights: 30 })).toBeNull();
    // a save from before flights were recorded: no traffic note
    expect(fixCheck({ worst: yesterday(stands(100)).worst }, { bottlenecks: [], flights: 30 })!.moreFlights).toBeNull();
  });

  it('is recorded for every Day the Run books', () => {
    const run = startRun(3);
    const sim = startLiveDay(run);
    const played = { ...sim, clock: { ...sim.clock, minute: 24 * 60 } };
    const after = endDay(run, played, analyseDay(createTally(played), played));
    const report = after.history.at(-1)!;
    expect(report.flights).toBe(sim.flights.filter((f) => !f.overnight).length);
    expect(report.worst).toBeUndefined(); // nothing waited in a Day that never ran
  });
});
