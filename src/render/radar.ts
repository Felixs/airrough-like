/**
 * The radar view of a fast Live Day (4× and 8×): moving aircraft are drawn as glowing markers with fading trails of
 * where they have just been, instead of full 3D models that would only flicker past. Arrivals are teal, departures
 * amber, aircraft standing still on the ground red. A small fixed pool of meshes, updated in place every frame.
 */
import {
  Color3,
  Color4,
  Matrix,
  MeshBuilder,
  StandardMaterial,
  Vector3,
  type LinesMesh,
  type Mesh,
  type Scene,
} from '@babylonjs/core';
import type { Flight } from '../sim/simulation';
import { CLIMB } from './units';

/** Trail: game minutes it reaches back, and points kept (one a game minute). */
const TRAIL_MINUTES = 14;
const TRAIL_POINTS = 15;
const MAX_TRAILS = 64;
const DISC_RADIUS = 5;

type Category = 'arriving' | 'departing' | 'stopped';
const COLOUR: Record<Category, string> = { arriving: '#38d0b0', departing: '#f0b54a', stopped: '#ff6b5e' };
const ARRIVING = new Set<Flight['phase']>(['landing', 'taxiIn']);

const categoryOf = (f: Flight, minute: number): Category =>
  f.stoppedUntil > minute || f.waitingSince !== undefined
    ? 'stopped'
    : ARRIVING.has(f.phase)
      ? 'arriving'
      : 'departing';

export class RadarLayer {
  private readonly discs = new Map<Category, Mesh>();
  private readonly trails: LinesMesh;
  private readonly history = new Map<string, { points: Array<{ x: number; y: number; z: number; minute: number }> }>();
  private lastMinute = -1;
  private shown = false;
  private readonly blank: Vector3[][];
  private readonly blankColours: Color4[][];

  constructor(
    private readonly scene: Scene,
    glow: (m: Mesh) => void,
  ) {
    for (const cat of ['arriving', 'departing', 'stopped'] as const) {
      const disc = MeshBuilder.CreateDisc(`radar-${cat}`, { radius: DISC_RADIUS, tessellation: 20 }, scene);
      disc.rotation.x = Math.PI / 2;
      disc.bakeCurrentTransformIntoVertices();
      const m = new StandardMaterial(`radar-${cat}`, scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.FromHexString(COLOUR[cat]);
      m.backFaceCulling = false;
      m.fogEnabled = false;
      disc.material = m;
      disc.isPickable = false;
      disc.alwaysSelectAsActiveMesh = true;
      disc.setEnabled(false);
      glow(disc);
      this.discs.set(cat, disc);
    }
    // a fixed set of polylines (MAX_TRAILS × TRAIL_POINTS) whose points and colours are rewritten each frame
    this.blank = Array.from({ length: MAX_TRAILS }, () =>
      Array.from({ length: TRAIL_POINTS }, () => new Vector3(0, -50, 0)),
    );
    this.blankColours = Array.from({ length: MAX_TRAILS }, () =>
      Array.from({ length: TRAIL_POINTS }, () => new Color4(0, 0, 0, 0)),
    );
    this.trails = MeshBuilder.CreateLineSystem(
      'radar-trails',
      { lines: this.blank, colors: this.blankColours, updatable: true, useVertexAlpha: true },
      scene,
    );
    this.trails.isPickable = false;
    this.trails.alwaysSelectAsActiveMesh = true;
    this.trails.setEnabled(false);
  }

  /** Hides everything (the 3D models are back). */
  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    for (const d of this.discs.values()) d.setEnabled(false);
    this.trails.setEnabled(false);
    this.history.clear();
    this.lastMinute = -1;
  }

  /** Draws these aircraft (those on the map that are not parked) as markers with their trails. */
  update(flights: readonly Flight[], minute: number): void {
    this.shown = true;
    const stepped = minute !== this.lastMinute;
    const present = new Set<string>();
    const byCat = new Map<Category, number[]>([
      ['arriving', []],
      ['departing', []],
      ['stopped', []],
    ]);
    for (const f of flights) {
      if (!f.position) continue;
      present.add(f.id);
      const x = f.position.x;
      const y = f.altitude * CLIMB + 0.8;
      const z = -f.position.y;
      Matrix.TranslationToRef(x, y, z, this.tmp);
      byCat.get(categoryOf(f, minute))!.push(...this.tmp.asArray());
      // the trail: a point every game minute it has moved
      let h = this.history.get(f.id);
      if (!h) this.history.set(f.id, (h = { points: [] }));
      const last = h.points[h.points.length - 1];
      if (
        stepped &&
        (!last || Math.floor(minute) !== Math.floor(last.minute) || Math.hypot(last.x - x, last.z - z) > 40)
      ) {
        if (!last || last.x !== x || last.y !== y || last.z !== z) h.points.push({ x, y, z, minute });
      }
      while (h.points.length > TRAIL_POINTS - 1 || (h.points[0] && minute - h.points[0].minute > TRAIL_MINUTES))
        h.points.shift();
    }
    for (const id of this.history.keys()) if (!present.has(id)) this.history.delete(id);
    this.lastMinute = minute;
    for (const [cat, mats] of byCat) {
      const disc = this.discs.get(cat)!;
      const n = mats.length / 16;
      if (n === 0) {
        disc.setEnabled(false);
        continue;
      }
      disc.setEnabled(true);
      disc.thinInstanceSetBuffer('matrix', new Float32Array(mats), 16, false);
    }
    // trails, newest point at the aircraft, fading out to the oldest
    const lines = this.blank;
    const colours = this.blankColours;
    let i = 0;
    for (const f of flights) {
      const h = f.position ? this.history.get(f.id) : undefined;
      if (!h || i >= MAX_TRAILS) continue;
      const pts = [...h.points, { x: f.position!.x, y: f.altitude * CLIMB + 0.8, z: -f.position!.y, minute }];
      const c = Color3.FromHexString(COLOUR[categoryOf(f, minute)]);
      const line = lines[i]!;
      const col = colours[i]!;
      for (let k = 0; k < TRAIL_POINTS; k++) {
        const p = pts[Math.max(0, pts.length - TRAIL_POINTS + k)]!;
        line[k]!.set(p.x, p.y, p.z);
        const age = (TRAIL_POINTS - 1 - k) / (TRAIL_POINTS - 1);
        col[k]!.set(c.r, c.g, c.b, pts.length - TRAIL_POINTS + k < 0 ? 0 : 0.85 * (1 - age));
      }
      i++;
    }
    for (; i < MAX_TRAILS; i++) for (let k = 0; k < TRAIL_POINTS; k++) colours[i]![k]!.a = 0;
    MeshBuilder.CreateLineSystem('radar-trails', { lines, colors: colours, instance: this.trails }, this.scene);
    this.trails.setEnabled(true);
  }

  private readonly tmp = new Matrix();
}
