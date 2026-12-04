import { describe, expect, it } from 'vitest';
import { advance } from './clock';
import { ANALYSIS, analyseDay, createTally, groupName, tallyStep } from './analysis';
import { createRecording, recordInput, recordStep, replayAt } from './replay';
import { endDay, playDay, startLiveDay, startRun, type RunState } from './run';
import {
  acknowledgeAlert,
  daySettled,
  finishDay,
  resolveFuel,
  runTo,
  stepSimulation,
  type Simulation,
} from './simulation';

/** An unbuilt airport some Days into its Run: busy enough to have Bottlenecks. */
function busyRun(days: number): RunState {
  let run = startRun(7);
  for (let i = 0; i < days && run.status === 'planning'; i++) run = playDay(run);
  return run;
}

/** Plays a Day the way the game does: frame by frame, recording it, answering every Alert (Divert and Mayday in turn). */
function playRecorded(run: RunState) {
  let sim: Simulation = startLiveDay(run);
  const rec = createRecording(sim);
  const tally = createTally(sim);
  const snapshots = new Map<number, Simulation>();
  let choice = 0;
  while (sim.clock.minute < 24 * 60) {
    if (sim.pendingAlert) {
      sim =
        sim.pendingAlert.kind === 'fuel'
          ? recordInput(rec, sim, (s) => resolveFuel(s, choice++ % 2 ? 'mayday' : 'divert'))
          : recordInput(rec, sim, acknowledgeAlert);
      continue;
    }
    if (daySettled(sim)) {
      sim = finishDay(sim);
      break;
    }
    // a frame at 8×: several steps at once
    sim = runTo(sim, advance(sim.clock, 50, 8), (prev, next) => {
      tallyStep(tally, prev, next);
      recordStep(rec, next);
      snapshots.set(next.clock.minute, next);
    });
  }
  return { sim, rec, tally, snapshots };
}

const fingerprint = (s: Simulation) => ({
  minute: s.clock.minute,
  movements: s.movements,
  fees: s.fees,
  crashes: s.crashes,
  diversions: s.diversions,
  flights: s.flights
    .map((f) => `${f.id}:${f.phase}:${f.routeProgress.toFixed(3)}:${f.standId}:${f.fuelMinutes}`)
    .join('|'),
});

describe('Day analysis', () => {
  const run = busyRun(5);
  const day = playRecorded(run);
  const analysis = analyseDay(day.tally, day.sim);

  it('finds what held an under-built airport back, worst first, each with a fix and a stretch to replay', () => {
    expect(analysis.bottlenecks.length).toBeGreaterThan(0);
    expect(analysis.totalWaitedMinutes).toBeGreaterThan(0);
    const weights = analysis.bottlenecks.map((b) => b.waitedMinutes + b.movementsLost * 30);
    for (let i = 1; i < weights.length; i++) expect(weights[i]!).toBeLessThanOrEqual(weights[i - 1]!);
    for (const b of analysis.bottlenecks) {
      expect(b.fix.length).toBeGreaterThan(10);
      expect(b.worst.to).toBeGreaterThan(b.worst.from);
      expect(b.worst.from).toBeGreaterThanOrEqual(6 * 60);
    }
  });

  it('counts two Movements lost for every aircraft that diverted after waiting', () => {
    const lost = analysis.bottlenecks.reduce((n, b) => n + b.movementsLost, 0);
    expect(lost % 2).toBe(0);
    expect(lost).toBeLessThanOrEqual(day.sim.diversions * 2);
  });

  it('keeps a timeline of the whole Day in 15-minute slices', () => {
    expect(ANALYSIS.bucketMinutes).toBe(15);
    expect(analysis.timeline.length).toBeGreaterThan(60);
    expect(analysis.runwayUse[0]!).toBeGreaterThan(0);
    expect(analysis.runwayUse[0]!).toBeLessThanOrEqual(1);
  });

  it('counts every Movement in the timeline and marks the trouble of the Day in time order', () => {
    expect(analysis.movements.reduce((n, m) => n + m, 0)).toBe(day.sim.movements);
    expect(analysis.movements.length).toBe(analysis.timeline.length);
    const minutes = analysis.markers.map((m) => m.minute);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    for (const c of analysis.closures) expect(c.to).toBeGreaterThan(c.from);
  });

  it('is kept with the last Day of the Run only', () => {
    let r = endDay(run, day.sim, analysis);
    expect(r.history[r.history.length - 1]!.analysis).toBe(analysis);
    r = endDay(r, finishDay(startLiveDay(r)));
    expect(r.history.filter((h) => h.analysis)).toHaveLength(0);
    expect(JSON.parse(JSON.stringify(analysis))).toEqual(analysis); // saves as plain data
  });

  it('calls out Highlights as the Day plays', () => {
    expect(day.tally.moments.length).toBeGreaterThan(0);
    for (const m of day.tally.moments) expect(m.text.length).toBeGreaterThan(5);
  });

  it('names kinds of Stand for the Player', () => {
    expect(groupName('terminal:medium')).toBe('Medium Terminal Stands');
    expect(groupName('cargoHub:large')).toBe('Large Cargo Stands');
  });
});

describe('Replays', () => {
  const run = busyRun(5);
  const day = playRecorded(run);

  it('play any moment of the Day again exactly as it happened, Player inputs included', () => {
    expect(day.rec.inputs.length).toBeGreaterThan(0);
    const minutes = [...day.snapshots.keys()].filter((_, i) => i % 97 === 0);
    expect(minutes.length).toBeGreaterThan(10);
    for (const m of minutes) {
      const replay = replayAt(day.rec, m).sim;
      expect(fingerprint(replay)).toEqual(fingerprint(day.snapshots.get(m)!));
    }
  });

  it('keep a keyframe every 15 minutes, not every step', () => {
    expect(day.rec.keyframes.length).toBeLessThanOrEqual(80);
    expect(day.rec.keyframes.length).toBeGreaterThan(40);
  });
});

describe('A Mayday with nowhere to park', () => {
  it('waits by its exit without gridlocking the aircraft behind it (seed 7, Day 6: every low-fuel aircraft declares one)', () => {
    let sim = startLiveDay(busyRun(5));
    const tally = createTally(sim);
    while (sim.clock.minute < 24 * 60) {
      if (sim.pendingAlert) {
        sim = acknowledgeAlert(sim);
        continue;
      }
      if (daySettled(sim)) break;
      const next = stepSimulation(sim);
      tallyStep(tally, sim, next);
      sim = next;
    }
    const longest = Math.max(...[...tally.flights.values()].map((w) => w.taxiway + w.incident));
    expect(longest).toBeLessThan(120);
  });
});
