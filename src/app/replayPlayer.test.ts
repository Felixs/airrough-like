import { describe, expect, it } from 'vitest';
import { STEP_MINUTES } from '../sim/clock';
import type { ReplayWindow } from '../sim/analysis';
import { createRecording, recordInput, recordStep, type DayRecording } from '../sim/replay';
import { startLiveDay, startRun } from '../sim/run';
import { acknowledgeAlert, resolveFuel, stepSimulation, type Simulation } from '../sim/simulation';
import { REPLAY_SPEEDS, ReplayPlayer } from './replayPlayer';

/** A Day recorded up to `until`, answering any Alert. */
function recordedDay(until: number): { rec: DayRecording; sim: Simulation } {
  let sim = startLiveDay(startRun(7));
  const rec = createRecording(sim);
  while (sim.clock.minute < until) {
    if (sim.pendingAlert) {
      sim = recordInput(
        rec,
        sim,
        sim.pendingAlert.kind === 'fuel' ? (s) => resolveFuel(s, 'divert') : acknowledgeAlert,
      );
      continue;
    }
    sim = stepSimulation(sim);
    recordStep(rec, sim);
  }
  return { rec, sim };
}

const { rec } = recordedDay(9 * 60);
const stretch: ReplayWindow = { from: 7 * 60, to: 7 * 60 + 30, focus: null, label: 'test' };
const reopen = () => {};

describe('replay player', () => {
  it('starts at the stretch, playing at Normal speed', () => {
    const p = new ReplayPlayer();
    const r = p.start(rec, stretch, reopen);
    expect(r.minute).toBe(stretch.from);
    expect(r.playing).toBe(true);
    expect(REPLAY_SPEEDS[r.speed]!.label).toBe('Normal');
    expect(p.shown()!.sim.clock.minute).toBe(stretch.from);
  });

  it('plays on by real time at the chosen speed, the drawn step trailing the minute shown', () => {
    const p = new ReplayPlayer();
    p.start(rec, stretch, reopen);
    p.setSpeed(2);
    p.step(rec, 1000);
    const r = p.current!;
    expect(r.minute).toBeCloseTo(stretch.from + REPLAY_SPEEDS[2].perSecond);
    const { sim, fraction } = p.shown()!;
    expect(sim.clock.minute).toBeLessThanOrEqual(r.minute);
    expect(r.minute - sim.clock.minute).toBeLessThan(STEP_MINUTES + 1e-9);
    expect(fraction).toBeGreaterThanOrEqual(0);
    expect(fraction).toBeLessThanOrEqual(1);
  });

  it('stops at the end of the stretch; Play then starts it again at the same speed', () => {
    const p = new ReplayPlayer();
    p.start(rec, stretch, reopen);
    p.setSpeed(2);
    for (let i = 0; i < 20; i++) p.step(rec, 1000);
    expect(p.current!.minute).toBe(stretch.to);
    expect(p.current!.playing).toBe(false);
    expect(p.finished).toBe(true);
    const again = p.start(rec, stretch, reopen);
    expect(again.minute).toBe(stretch.from);
    expect(again.speed).toBe(2);
  });

  it('pauses and resumes', () => {
    const p = new ReplayPlayer();
    p.start(rec, stretch, reopen);
    p.togglePlaying();
    p.step(rec, 5000);
    expect(p.current!.minute).toBe(stretch.from);
    expect(p.finished).toBe(false);
    p.togglePlaying();
    p.step(rec, 1000);
    expect(p.current!.minute).toBeGreaterThan(stretch.from);
  });

  it('shows the Day without its Alerts, and closes back to the report', () => {
    let reopened = 0;
    const p = new ReplayPlayer();
    p.start(rec, stretch, () => reopened++);
    expect(p.shown()!.sim.pendingAlert).toBeNull();
    p.close()!.reopen();
    expect(reopened).toBe(1);
    expect(p.current).toBeNull();
    expect(p.shown()).toBeNull();
    expect(p.close()).toBeNull();
  });
});
