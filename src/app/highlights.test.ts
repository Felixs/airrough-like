import { describe, expect, it } from 'vitest';
import type { Moment } from '../sim/analysis';
import { TILE_SIZE } from '../sim/layout';
import { HIGHLIGHT, HighlightDirector, type DirectedCamera } from './highlights';

/** A camera that records where it was sent. */
function fakeCamera() {
  const flights: Array<{ to: unknown; ms?: number }> = [];
  const camera: DirectedCamera & { touched: number } = {
    touched: -Infinity,
    cameraState: () => ({ x: 1, z: 2, radius: 300 }) as ReturnType<DirectedCamera['cameraState']>,
    flyTo: (to, ms) => void flights.push({ to, ms }),
  };
  return { camera, flights };
}

const moment = (
  kind: Moment['kind'],
  severity: Moment['severity'],
  focus: Moment['focus'] = { x: 10, y: 4 },
): Moment => ({ minute: 600, kind, text: kind, severity, focus });
const fast = { running: true, speed: 4, enabled: true };

describe('Highlights', () => {
  it('slows a fast Day for a moment and looks at the most severe new moment', () => {
    const { camera, flights } = fakeCamera();
    const d = new HighlightDirector(camera);
    const moments = [moment('holding', 'warn'), moment('crash', 'danger', { x: 20, y: 8 })];
    d.step(1000, moments, fast);
    expect(d.active(1000)).toBe(true);
    expect(d.captionAt(1000)?.kind).toBe('crash');
    expect(flights[0]!.to).toEqual({ x: 20 * TILE_SIZE, y: 8 * TILE_SIZE, radius: HIGHLIGHT.radius });
    expect(d.active(1000 + HIGHLIGHT.ms)).toBe(false);
  });

  it('flies the camera back afterwards, unless the Player moved it meanwhile', () => {
    const { camera, flights } = fakeCamera();
    const d = new HighlightDirector(camera);
    const moments = [moment('jam', 'warn')];
    d.step(1000, moments, fast);
    d.step(1000 + HIGHLIGHT.ms, moments, fast);
    expect(flights).toHaveLength(2);
    expect(flights[1]!.to).toEqual({ x: 1, z: 2, radius: 300 });

    const other = fakeCamera();
    const d2 = new HighlightDirector(other.camera);
    d2.step(1000, moments, fast);
    other.camera.touched = 1500; // the Player drags the camera during the Highlight
    d2.step(1000 + HIGHLIGHT.ms, moments, fast);
    expect(other.flights).toHaveLength(1);
  });

  it('only captions at 1×, with the Option off, or for minor moments', () => {
    for (const [play, m] of [
      [{ ...fast, speed: 1 }, moment('crash', 'danger')],
      [{ ...fast, enabled: false }, moment('crash', 'danger')],
      [fast, moment('goAround', 'info')],
    ] as const) {
      const { camera, flights } = fakeCamera();
      const d = new HighlightDirector(camera);
      d.step(1000, [m], play);
      expect(d.active(1000)).toBe(false);
      expect(d.captionAt(1000)).toBe(m);
      expect(d.captionAt(1000 + HIGHLIGHT.captionMs)).toBeNull();
      expect(flights).toHaveLength(0);
    }
  });

  it('waits a few seconds before the next Highlight, and looks at each moment once', () => {
    const { camera, flights } = fakeCamera();
    const d = new HighlightDirector(camera);
    const moments = [moment('crash', 'danger')];
    d.step(1000, moments, fast);
    moments.push(moment('jam', 'warn'));
    d.step(1000 + HIGHLIGHT.ms, moments, fast); // inside the gap: caption only, and the camera goes back
    expect(d.active(1000 + HIGHLIGHT.ms)).toBe(false);
    expect(d.captionAt(1000 + HIGHLIGHT.ms)?.kind).toBe('jam');
    d.step(1000 + HIGHLIGHT.gapMs, moments, fast); // nothing new
    expect(d.active(1000 + HIGHLIGHT.gapMs)).toBe(false);
    expect(flights).toHaveLength(2);
  });

  it('ignores moments between Days and starts again from the first after a reset', () => {
    const { camera } = fakeCamera();
    const d = new HighlightDirector(camera);
    d.step(1000, [moment('crash', 'danger')], { ...fast, running: false });
    expect(d.captionAt(1000)).toBeNull();
    d.reset();
    d.step(2000, [moment('crash', 'danger')], fast);
    expect(d.active(2000)).toBe(true);
  });

  it('puts the camera straight back when the Day ends mid-Highlight', () => {
    const { camera, flights } = fakeCamera();
    const d = new HighlightDirector(camera);
    d.step(1000, [moment('crash', 'danger')], fast);
    d.endDay();
    expect(flights[1]).toEqual({ to: { x: 1, z: 2, radius: 300 }, ms: 1 });
    d.endDay();
    expect(flights).toHaveLength(2);
  });

  it('plays a Highlight at its own slow speed, never faster than chosen', () => {
    const d = new HighlightDirector(fakeCamera().camera);
    expect(d.slowSpeed(8, 7.5)).toBeCloseTo(HIGHLIGHT.minutesPerSecond / 7.5);
    expect(d.slowSpeed(0.05, 7.5)).toBe(0.05);
  });
});
