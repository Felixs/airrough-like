/**
 * Replays of the Day just played (started from the Day report): a stretch of the recording played again, slowly or
 * fast, paused and restarted. This holds the replay's state; drawing it and moving the camera are the caller's.
 */
import { STEP_MINUTES } from '../sim/clock';
import { createTally, tallyStep, type DayTally, type ReplayWindow } from '../sim/analysis';
import { advanceReplay, replayAt, type DayRecording, type ReplayCursor } from '../sim/replay';
import type { Simulation } from '../sim/simulation';

/** Replay speeds: the label on the button and game minutes per real second. */
export const REPLAY_SPEEDS = [
  { label: 'Slow', perSecond: 0.5 },
  { label: 'Normal', perSecond: 1.5 },
  { label: 'Fast', perSecond: 4 },
] as const;
/** A first replay plays at Normal. */
const DEFAULT_SPEED = 1;

export interface Replay {
  readonly window: ReplayWindow;
  cursor: ReplayCursor;
  /** The minute shown, between two recorded steps while it plays. */
  minute: number;
  playing: boolean;
  /** Index into `REPLAY_SPEEDS`. */
  speed: number;
  /** Where aircraft waited in the replayed stretch (for the overlay and the "now" panel). */
  readonly tally: DayTally;
  /** Shows the Day report again when the replay is closed. */
  readonly reopen: () => void;
}

export class ReplayPlayer {
  private replay: Replay | null = null;

  get current(): Replay | null {
    return this.replay;
  }

  /** Plays the stretch from its start (keeping the speed of a replay already open). */
  start(recording: DayRecording, window: ReplayWindow, reopen: () => void): Replay {
    const cursor = replayAt(recording, window.from);
    this.replay = {
      window,
      cursor,
      minute: cursor.sim.clock.minute,
      playing: true,
      speed: this.replay?.speed ?? DEFAULT_SPEED,
      tally: createTally(cursor.sim),
      reopen,
    };
    return this.replay;
  }

  /** Played to its end and stopped there (Play then starts it again). */
  get finished(): boolean {
    return !!this.replay && !this.replay.playing && this.replay.minute >= this.replay.window.to;
  }

  togglePlaying(): void {
    if (this.replay) this.replay.playing = !this.replay.playing;
  }

  setSpeed(index: number): void {
    if (this.replay && REPLAY_SPEEDS[index]) this.replay.speed = index;
  }

  /** Closes the replay; returns it (for its `reopen`), or null if none was open. */
  close(): Replay | null {
    const closed = this.replay;
    this.replay = null;
    return closed;
  }

  /** Plays on by `ms` of real time, stopping at the end of the stretch. */
  step(recording: DayRecording, ms: number): void {
    const r = this.replay;
    if (!r?.playing) return;
    r.minute = Math.min(r.window.to, r.minute + (REPLAY_SPEEDS[r.speed]!.perSecond * ms) / 1000);
    const target = Math.floor(r.minute / STEP_MINUTES + 1e-9) * STEP_MINUTES;
    r.cursor = advanceReplay(recording, r.cursor, target, (prev, next) => tallyStep(r.tally, prev, next));
    if (r.minute >= r.window.to) r.playing = false;
  }

  /** What to draw: the Day as it was then (without its Alerts), and how far into the next step (0…1). */
  shown(): { sim: Simulation; fraction: number } | null {
    const r = this.replay;
    if (!r) return null;
    const sim = { ...r.cursor.sim, pendingAlert: null };
    return { sim, fraction: Math.min(1, Math.max(0, (r.minute - sim.clock.minute) / STEP_MINUTES)) };
  }
}
