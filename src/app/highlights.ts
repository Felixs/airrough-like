/**
 * Highlights: on a fast Live Day, a moment worth seeing (a Crash, a Taxiway jam, a growing Holding stack…) slows the
 * Day down for a couple of seconds while the camera looks at it, with a caption. Then the camera goes back to where
 * it was, unless the Player has moved it since.
 */
import type { Moment } from '../sim/analysis';
import { TILE_SIZE } from '../sim/layout';
import type { CameraState } from '../render/view';

/** How slow a Highlight plays (game minutes per real second), how long, how often, and how close the camera goes. */
export const HIGHLIGHT = {
  minutesPerSecond: 1,
  ms: 2600,
  gapMs: 6000,
  captionMs: 1800,
  radius: 150,
  quietAfterDragMs: 4000,
} as const;
/** The moments worth slowing down for; the others only get a caption. */
export const HIGHLIGHT_KINDS: ReadonlySet<Moment['kind']> = new Set([
  'crash',
  'incident',
  'taxiIncident',
  'mayday',
  'jam',
  'stands',
  'holding',
]);
const SEVERITY = { danger: 2, warn: 1, info: 0 } as const;

/** The camera a Highlight moves (the airfield view's). */
export interface DirectedCamera {
  /** When the Player last moved the camera (`performance.now()` time). */
  readonly touched: number;
  cameraState(): CameraState;
  flyTo(to: CameraState | { x: number; y: number; radius: number }, ms?: number): void;
}

/** How the Day is being played right now. */
export interface PlayState {
  /** A Live Day is under way (not between Days, not a replay). */
  readonly running: boolean;
  readonly speed: number;
  /** The Highlights Option. */
  readonly enabled: boolean;
}

export class HighlightDirector {
  /** How many of the Day's moments have been looked at. */
  private seen = 0;
  /** Until when the current Highlight slows the Day, and when the next may start. */
  private until = 0;
  private quietUntil = 0;
  /** Where the camera was before the Highlight moved it. */
  private saved: CameraState | null = null;
  private caption: Moment | null = null;
  private captionUntil = 0;

  constructor(private readonly camera: DirectedCamera) {}

  /** A new Day: its moments start again from the first. */
  reset(): void {
    this.seen = 0;
    this.until = 0;
    this.quietUntil = 0;
    this.saved = null;
    this.caption = null;
    this.captionUntil = 0;
  }

  /** A Highlight is playing: the Day runs slowly and the radar view stays off. */
  active(now: number): boolean {
    return now < this.until;
  }

  /** The caption to show, if any. */
  captionAt(now: number): Moment | null {
    return now < this.captionUntil ? this.caption : null;
  }

  /** The Day's speed while a Highlight plays (at most the speed chosen). */
  slowSpeed(speed: number, minutesPerSecondAt1x: number): number {
    return Math.min(speed, HIGHLIGHT.minutesPerSecond / minutesPerSecondAt1x);
  }

  /**
   * Looks at the moments added since the last call: the most severe gets the caption and, at 2× or faster with the
   * Option on, a Highlight (at most one every few seconds). Also returns the camera when a Highlight is over.
   */
  step(now: number, moments: readonly Moment[], play: PlayState): void {
    if (this.saved && now >= this.until) {
      // the moment is over: back to where the camera was (unless the Player has taken it since)
      if (this.camera.touched < this.until - HIGHLIGHT.ms) this.camera.flyTo(this.saved, 700);
      this.saved = null;
    }
    if (this.seen >= moments.length) return;
    const fresh = moments.slice(this.seen);
    this.seen = moments.length;
    if (!play.running) return;
    const best = fresh.reduce((a, b) => (SEVERITY[b.severity] > SEVERITY[a.severity] ? b : a));
    this.caption = best;
    this.captionUntil = now + HIGHLIGHT.captionMs;
    if (!play.enabled || play.speed < 2 || !HIGHLIGHT_KINDS.has(best.kind) || now < this.quietUntil) return;
    this.until = now + HIGHLIGHT.ms;
    this.quietUntil = now + HIGHLIGHT.gapMs;
    this.captionUntil = this.until;
    const recentlyDragged = now - this.camera.touched < HIGHLIGHT.quietAfterDragMs;
    if (best.focus && !recentlyDragged) {
      this.saved ??= this.camera.cameraState();
      this.camera.flyTo({ x: best.focus.x * TILE_SIZE, y: best.focus.y * TILE_SIZE, radius: HIGHLIGHT.radius }, 600);
    }
  }

  /** The Day is over: put the camera straight back if a Highlight had moved it. */
  endDay(): void {
    if (this.saved) this.camera.flyTo(this.saved, 1);
    this.saved = null;
  }
}
