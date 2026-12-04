/**
 * Replays of a played Day. The simulation is deterministic, so a Day is kept as its states every so often (keyframes)
 * plus the Player's inputs in order (Emergency Actions, low-fuel decisions, Alerts answered); any moment can be played
 * again from the keyframe before it, exactly as it happened. Pure TypeScript.
 */
import { isDayOver } from './clock';
import { stepSimulation, type Simulation } from './simulation';

/** A keyframe is kept every this many game minutes. */
export const KEYFRAME_MINUTES = 15;

/** Something the Player did to the Day, replayed as it was: a pure change of the simulation. */
export type DayInput = (sim: Simulation) => Simulation;

export interface DayRecording {
  /** States of the Day, oldest first, with how many inputs had been made when each was taken. */
  readonly keyframes: Array<{ readonly sim: Simulation; readonly inputs: number }>;
  /** The Player's inputs in order, each with the minute it was made at. */
  readonly inputs: Array<{ readonly minute: number; readonly apply: DayInput }>;
}

export function createRecording(start: Simulation): DayRecording {
  return { keyframes: [{ sim: start, inputs: 0 }], inputs: [] };
}

/** Records a step's result: a keyframe whenever the Day enters a new KEYFRAME_MINUTES slice. */
export function recordStep(rec: DayRecording, next: Simulation): void {
  const last = rec.keyframes[rec.keyframes.length - 1]!;
  if (Math.floor(next.clock.minute / KEYFRAME_MINUTES) > Math.floor(last.sim.clock.minute / KEYFRAME_MINUTES)) {
    rec.keyframes.push({ sim: next, inputs: rec.inputs.length });
  }
}

/** Applies a Player input to the live Day and records it. */
export function recordInput(rec: DayRecording, sim: Simulation, apply: DayInput): Simulation {
  const out = apply(sim);
  rec.inputs.push({ minute: sim.clock.minute, apply });
  return out;
}

/** Where a replay is: its simulation and the next input to apply. */
export interface ReplayCursor {
  readonly sim: Simulation;
  readonly nextInput: number;
}

/** A replay standing at `minute` (or the latest keyframe before it, played on to it). */
export function replayAt(rec: DayRecording, minute: number): ReplayCursor {
  let kf = rec.keyframes[0]!;
  for (const k of rec.keyframes) if (k.sim.clock.minute <= minute + 1e-9) kf = k;
  return advanceReplay(rec, { sim: kf.sim, nextInput: kf.inputs }, minute);
}

/**
 * Plays a replay on to `minute`: before each step it applies the inputs the Player made at that minute, as in the
 * Day itself. Stops early if the Day ends, or at an Alert the Player never answered.
 */
export function advanceReplay(
  rec: DayRecording,
  cursor: ReplayCursor,
  minute: number,
  onStep?: (prev: Simulation, next: Simulation) => void,
): ReplayCursor {
  let { sim, nextInput } = cursor;
  for (;;) {
    while (nextInput < rec.inputs.length && rec.inputs[nextInput]!.minute <= sim.clock.minute + 1e-9) {
      sim = rec.inputs[nextInput]!.apply(sim);
      nextInput++;
    }
    if (sim.clock.minute + 1e-9 >= minute || isDayOver(sim.clock) || sim.pendingAlert) break;
    const next = stepSimulation(sim);
    onStep?.(sim, next);
    sim = next;
  }
  return { sim, nextInput };
}
