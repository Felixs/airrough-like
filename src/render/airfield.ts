/**
 * The airfield in 3D, built from the layout: painted Runways and Taxiways with their lights; Stands and Holding Bays
 * with markings and numbers; Terminals, Cargo Hubs, the ATC Tower and Support Buildings with flood masts; and round
 * them the landside dressing (landside.ts), grass, trees and fence (scenery.ts).
 * Everything is built in code from the tile rectangles (1 tile = 16 m).
 */
import {
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  type PBRMaterial,
  Quaternion,
  StandardMaterial,
  TransformNode,
  Vector3,
  type Scene,
  type Texture,
} from '@babylonjs/core';
import {
  runwayNames,
  sharesEdge,
  TILE_SIZE,
  WORLD,
  type AirportLayout,
  type Facing,
  type RunwayName,
  type Structure,
  type TileRect,
} from '../sim/layout';
import { holdShortLines, TAXIWAY_INSET, taxiwayEdgeLights } from '../sim/markings';
import { pbr } from './aircraftModels';
import { buildCargoHub, buildSupport, buildTerminal, buildTower, type BuildingKit } from './buildings';
import { groundLines, meshFrom, orient, thinInstances, type Place } from './geometry';
import { buildLandside, type Landside } from './landside';
import { paintName } from './lettering';
import { buildGrass, buildTrees, fieldGrid, plantCountryside, type Area } from './scenery';
import { centreLinePaths } from './taxiLines';
import { blots, canvasTexture, rng, speckle } from './textures';

const T = TILE_SIZE;
/** Heights of the paved layers above the grass. */
const Y = { apron: 0.15, taxi: 0.18, runway: 0.2, paint: 0.03 } as const;

/** What the view needs to light the airfield through the Day. */
export interface Airfield {
  /** Light materials: brightened at night. `day` is how bright they are by day (0…1). */
  readonly lights: ReadonlyArray<{ mat: StandardMaterial; colour: Color3; day: number }>;
  /** Glass that glows from inside at night. */
  readonly litGlass: readonly PBRMaterial[];
  /** Where floodlights hang over the aprons (the view lights the first few at night). */
  readonly floods: readonly Vector3[];
  /** The jet bridge of each Contact Stand at a Terminal, by Stand id. */
  readonly bridges: ReadonlyMap<string, JetBridge>;
}

/** A jet bridge: at rest beside its Stand, or swung out to an aircraft door. */
export interface JetBridge {
  /**
   * Moves the cab a little towards `door` (a point on the fuselage, with `out` pointing away from it) or, with null,
   * back to rest. Called every frame, so the bridge swings out and back rather than jumping.
   */
  dock(door: Vector3 | null, out?: Vector3): void;
}

export interface AirfieldContext {
  readonly scene: Scene;
  readonly caster: (m: Mesh) => void;
  readonly glow: (m: Mesh) => void;
  /** Landside dressing (roads, car parks, service roads): drawn in a Live Day, left out in Build Mode so free tiles look free. */
  readonly dressing?: boolean;
}

/** World-space rectangle of a tile rectangle on the ground: x0…x1 east, z0…z1 (z = −y). */
const box3 = (r: TileRect) => ({
  x0: r.x * T,
  x1: (r.x + r.w) * T,
  z0: -(r.y + r.h) * T,
  z1: -r.y * T,
  cx: (r.x + r.w / 2) * T,
  cz: -(r.y + r.h / 2) * T,
  w: r.w * T,
  d: r.h * T,
});

export function buildAirfield(ctx: AirfieldContext, layout: AirportLayout): Airfield {
  const { scene } = ctx;
  const lights: Array<{ mat: StandardMaterial; colour: Color3; day: number }> = [];
  const litGlass: PBRMaterial[] = [];
  const floods: Vector3[] = [];
  const lightMat = (name: string, hex: string, day = 0.12) => {
    const mat = new StandardMaterial(name, scene);
    mat.disableLighting = true;
    const colour = Color3.FromHexString(hex);
    mat.emissiveColor = colour.scale(day);
    lights.push({ mat, colour, day });
    return mat;
  };
  const lightBoxes = (name: string, hex: string, places: Place[], size = 0.7, day = 0.12) => {
    if (!places.length) return;
    const b = MeshBuilder.CreateBox(name, { size }, scene);
    b.material = lightMat(name, hex, day);
    b.isPickable = false;
    ctx.glow(thinInstances(b, places));
  };
  const textured = (name: string, tex: Texture, rough = 0.85, metal = 0) => {
    const m = pbr(scene, name, '#ffffff', rough, metal);
    m.albedoTexture = tex;
    return m;
  };
  const paint = (name: string, hex: string) => {
    const m = pbr(scene, name, hex, 0.6);
    m.zOffset = -2;
    return m;
  };
  const yellow = paint('paint-yellow', '#e7b928');
  const bridges = new Map<string, JetBridge>();
  const bridgeMat = pbr(scene, 'jet-bridge', '#c9ccd0', 0.4, 0.3);
  const metalMat = pbr(scene, 'bridge-metal', '#b9bec5', 0.32, 0.8);
  const darkMat = pbr(scene, 'bridge-dark', '#1a1c20', 0.65);
  const bridgeGlass = pbr(scene, 'bridge-glass', '#3a5165', 0.12, 0.35);
  const bellowsMat = pbr(scene, 'bridge-bellows', '#454a51', 0.8);
  bridgeGlass.emissiveTexture = canvasTexture(scene, 'bridge-glass-lit', 4, 4, (g, W, H) => {
    g.fillStyle = '#b89a70';
    g.fillRect(0, 0, W, H);
  });
  bridgeGlass.emissiveColor = Color3.Black();
  litGlass.push(bridgeGlass);
  const red = paint('paint-red', '#c0392b');

  // ---- runways
  const names = runwayNames(layout);
  const edgeWhite: Place[] = [];
  const thresholdGreen: Place[] = [];
  const approach: Place[] = [];
  layout.runways.forEach((r, i) => {
    const b = box3(r);
    const vertical = r.h > r.w;
    const len = vertical ? b.d : b.w;
    const wid = vertical ? b.w : b.d;
    const name: RunwayName = names[i] ?? { forward: '09', reverse: '27' };
    const ground = MeshBuilder.CreateGround(`runway${i}`, { width: len, height: wid }, scene);
    ground.position.set(b.cx, Y.runway, b.cz);
    // the texture's length axis runs from the forward threshold (west / north) to the other end
    if (vertical) ground.rotation.y = Math.PI / 2;
    ground.material = textured(
      `runway${i}`,
      paintRunway(scene, `runway${i}`, len, wid, name, r.surface === 'grass'),
      0.82,
    );
    ground.receiveShadows = true;
    ground.isPickable = false;
    if (r.surface !== 'lit' && r.surface !== 'ils') return;
    const along = (d: number, across: number): [number, number] =>
      vertical ? [b.x0 + across, b.z1 - d] : [b.x0 + d, b.z1 - across];
    for (let d = 4; d < len; d += 8) {
      for (const a of [-0.6, wid + 0.6]) {
        const [x, z] = along(d, a);
        edgeWhite.push([x, 0.5, z]);
      }
    }
    for (let c = 1.5; c < wid; c += 2.5) {
      for (const d of [-0.6, len + 0.6]) {
        const [x, z] = along(d, c);
        thresholdGreen.push([x, 0.5, z]);
      }
    }
    if (r.surface !== 'ils') return;
    for (let k = 1; k <= 8; k++) {
      for (const d of [-3 - k * 3, len + 3 + k * 3]) {
        for (const c of k === 4 ? [-6, -3, 0, 3, 6] : [-1.2, 0, 1.2]) {
          const [x, z] = along(d, wid / 2 + c);
          approach.push([x, 0.6, z]);
        }
      }
    }
  });
  lightBoxes('rwy-edge', '#fff4d6', edgeWhite);
  lightBoxes('rwy-threshold', '#3dff7a', thresholdGreen);
  lightBoxes('rwy-approach', '#ffb347', approach, 0.8);

  // ---- taxiways: one paved surface, inset half a tile from open ground, with rounded inside corners
  const taxi = layout.structures.filter((s) => s.kind === 'taxiway');
  const paved = new Set<string>();
  for (const s of taxi)
    for (let x = s.x; x < s.x + s.w; x++) for (let y = s.y; y < s.y + s.h; y++) paved.add(`${x},${y}`);
  const others = new Set<string>();
  for (const s of layout.structures) {
    if (s.kind === 'runway' || s.kind === 'stand' || s.kind === 'holdingBay')
      for (let x = s.x; x < s.x + s.w; x++) for (let y = s.y; y < s.y + s.h; y++) others.add(`${x},${y}`);
  }
  const open = (x: number, y: number) => !paved.has(`${x},${y}`) && !others.has(`${x},${y}`);
  // Taxiways are paved in the same concrete as the aprons and Stands: per tile, inset half a tile along sides that face
  // open ground, the outside corners of ends and turns rounded, and a curved fillet in every inside corner
  const I = TAXIWAY_INSET * T;
  const ROUND = 4; // outside corners: the whole inset corner square
  const FILLET = T; // inside corners
  const taxiPaving = { pos: [] as number[], idx: [] as number[], uv: [] as number[] };
  const vert = (x: number, y: number) => {
    taxiPaving.pos.push(x, Y.taxi, -y);
    taxiPaving.uv.push(x / 32, -y / 32);
    return taxiPaving.pos.length / 3 - 1;
  };
  for (const k of paved) {
    const [tx, ty] = k.split(',').map(Number) as [number, number];
    const l = open(tx - 1, ty) ? I : 0;
    const rr = open(tx + 1, ty) ? I : 0;
    const t = open(tx, ty - 1) ? I : 0;
    const bb = open(tx, ty + 1) ? I : 0;
    const p = { x: tx * T + l, y: ty * T + t, w: T - l - rr, h: T - t - bb };
    // the outline, clockwise from the top-left corner
    const pts: Array<[number, number]> = [];
    const corner = (cx: number, cy: number, dx: -1 | 1, dy: -1 | 1) => {
      const sideX = open(tx + dx, ty);
      const sideY = open(tx, ty + dy);
      if (sideX && sideY) {
        // rounded: a quarter circle from the side before the corner to the side after it
        const r = Math.min(ROUND, p.w, p.h);
        const ox = cx - dx * r;
        const oy = cy - dy * r;
        // walking clockwise (y down) the side before the corner is the vertical one where dx = dy
        const a0 = dx === dy ? Math.atan2(0, dx) : Math.atan2(dy, 0);
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (Math.PI / 2) * (i / 6);
          pts.push([ox + r * Math.cos(a), oy + r * Math.sin(a)]);
        }
      } else if (!sideX && !sideY && open(tx + dx, ty + dy)) {
        // inside corner: an I × I notch (the neighbours are inset there; the fillet paves the curve)
        const first: [number, number] = dx === dy ? [cx, cy - dy * I] : [cx - dx * I, cy];
        const second: [number, number] = dx === dy ? [cx - dx * I, cy] : [cx, cy - dy * I];
        pts.push(first, [cx - dx * I, cy - dy * I], second);
      } else pts.push([cx, cy]);
    };
    corner(p.x, p.y, -1, -1);
    corner(p.x + p.w, p.y, 1, -1);
    corner(p.x + p.w, p.y + p.h, 1, 1);
    corner(p.x, p.y + p.h, -1, 1);
    const centre = vert(p.x + p.w / 2, p.y + p.h / 2);
    const ring = pts.map(([x, y]) => vert(x, y));
    for (let i = 0; i < ring.length; i++) taxiPaving.idx.push(centre, ring[i]!, ring[(i + 1) % ring.length]!);
    // fillet in every inside corner (both neighbours paved, the diagonal open), tangent to both inset edges
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      if (open(tx + dx, ty) || open(tx, ty + dy) || !open(tx + dx, ty + dy)) continue;
      const cx = (dx > 0 ? (tx + 1) * T : tx * T) - dx * I;
      const cy = (dy > 0 ? (ty + 1) * T : ty * T) - dy * I;
      const c = vert(cx, cy);
      let prev = vert(cx + dx * FILLET, cy);
      for (let i = 1; i <= 8; i++) {
        const s = i / 8;
        const next = vert(cx + dx * FILLET * (1 - s) ** 2, cy + dy * FILLET * s * s);
        taxiPaving.idx.push(c, prev, next);
        prev = next;
      }
    }
  }
  const centre = centreLinePaths(layout).map((line) => line.map(([x, y]) => [x, -y] as [number, number]));
  groundLines(scene, 'centre-lines', centre, 0.6, Y.taxi + Y.paint).material = yellow;

  // hold-short lines (two solid, two dashed) and red "09-27" signs
  const holdBars: Array<Array<[number, number]>> = [];
  for (const h of holdShortLines(layout)) {
    const across = h.side === 'north' || h.side === 'south';
    const towardRunway = h.side === 'north' || h.side === 'west' ? 1 : -1;
    const base = across ? (h.side === 'north' ? h.y * T : (h.y + 1) * T) : h.side === 'west' ? h.x * T : (h.x + 1) * T;
    [1.6, 2.6, 4.2, 5.2].forEach((o, i) => {
      const at = base + towardRunway * o;
      const len = ((across ? h.w : h.h) - 2 * TAXIWAY_INSET) * T;
      const start = ((across ? h.x : h.y) + TAXIWAY_INSET) * T;
      for (let p = 0; p < len; p += i >= 2 ? 2.4 : len) {
        const seg = i >= 2 ? 1.4 : len;
        holdBars.push(
          across
            ? [
                [start + p, -at],
                [start + p + seg, -at],
              ]
            : [
                [at, -(start + p)],
                [at, -(start + p + seg)],
              ],
        );
      }
    });
    const sw = 1.6 + h.sign.length * 1.45;
    const sx = across ? h.x * T - sw - 0.5 : h.side === 'west' ? h.x * T - sw - 0.5 : (h.x + 1) * T + 0.5;
    const sy = across ? (h.side === 'north' ? h.y * T + 1 : h.y * T + 3) : h.y * T - 4;
    const sign = MeshBuilder.CreateBox('sign', { width: sw, height: 0.9, depth: 3.4 }, scene);
    sign.position.set(sx + sw / 2, 0.45, -(sy + 1.7));
    sign.material = pbr(scene, 'sign', '#b3261e', 0.5);
    ctx.caster(sign);
    decal(scene, h.sign, sx + sw / 2, sy + 1.7, sw, 3.4, 0.95, '#f2f2f2', null);
  }
  groundLines(scene, 'hold-short', holdBars, 0.5, Y.taxi + Y.paint).material = yellow;
  lightBoxes(
    'taxi-edge',
    '#3d7bff',
    taxiwayEdgeLights(layout).map((l) => [l.x * T, 0.35, -l.y * T] as Place),
    0.5,
  );

  // ---- stands and holding bays
  const concrete = textured(
    'concrete',
    canvasTexture(scene, 'concrete', 512, 512, (g, W, H) => {
      g.fillStyle = '#a2a39e';
      g.fillRect(0, 0, W, H);
      speckle(g, W, H, 20000, 0.12, 1.5, 9);
      blots(g, W, H, 16, 0.06, 26, 3);
      g.strokeStyle = 'rgba(40,40,40,0.3)';
      for (let i = 0; i <= W; i += 128) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i, H);
        g.moveTo(0, i);
        g.lineTo(W, i);
        g.stroke();
      }
    }),
  );
  if (taxiPaving.idx.length) {
    const taxiMesh = orient(meshFrom(scene, 'taxiways', taxiPaving.pos, taxiPaving.idx, taxiPaving.uv), (x, _y, z) => [
      x,
      Y.taxi - 1,
      z,
    ]);
    taxiMesh.material = concrete;
    taxiMesh.receiveShadows = true;
    taxiMesh.isPickable = false;
  }
  const pads: number[] = [];
  const padIdx: number[] = [];
  const padUv: number[] = [];
  const yellowLines: Array<Array<[number, number]>> = [];
  const redDashes: Array<Array<[number, number]>> = [];
  const spots = layout.structures.filter(
    (s): s is Extract<Structure, { kind: 'stand' | 'holdingBay' }> => s.kind === 'stand' || s.kind === 'holdingBay',
  );
  for (const s of spots) {
    const b = box3(s);
    const i = pads.length / 3;
    pads.push(b.x0, Y.apron, b.z0, b.x1, Y.apron, b.z0, b.x1, Y.apron, b.z1, b.x0, Y.apron, b.z1);
    padUv.push(b.x0 / 32, b.z0 / 32, b.x1 / 32, b.z0 / 32, b.x1 / 32, b.z1 / 32, b.x0 / 32, b.z1 / 32);
    padIdx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    const f = frame(s);
    const c = f.across / 2;
    const lane = f.depth + 1.5 * T;
    const stopAt = s.kind === 'stand' ? 3 : 4;
    yellowLines.push([f.p(c, stopAt), f.p(c, lane - 6)]);
    for (const side of [-6, 6]) {
      const curve: Array<[number, number]> = [];
      const a = f.p(c + side, lane);
      const m = f.p(c, lane);
      const e = f.p(c, lane - 6);
      for (let k = 0; k <= 8; k++) {
        const t = k / 8;
        curve.push([
          (1 - t) ** 2 * a[0] + 2 * t * (1 - t) * m[0] + t * t * e[0],
          (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * m[1] + t * t * e[1],
        ]);
      }
      yellowLines.push(curve);
    }
    yellowLines.push([f.p(c - 3.5, stopAt), f.p(c + 3.5, stopAt)]);
    if (s.kind === 'stand') {
      const [ou, ov, ow, oh] = [1.5, 1, f.across - 3, f.depth - 2];
      const dash = (u0: number, v0: number, u1: number, v1: number) => {
        const len = Math.hypot(u1 - u0, v1 - v0);
        for (let q = 0; q < len; q += 2.2) {
          const t0 = q / len;
          const t1 = Math.min(1, (q + 1.2) / len);
          redDashes.push([
            f.p(u0 + (u1 - u0) * t0, v0 + (v1 - v0) * t0),
            f.p(u0 + (u1 - u0) * t1, v0 + (v1 - v0) * t1),
          ]);
        }
      };
      dash(ou, ov, ou + ow, ov);
      dash(ou + ow, ov, ou + ow, ov + oh);
      dash(ou, ov + oh, ou + ow, ov + oh);
      dash(ou, ov, ou, ov + oh);
      // jet bridge from the Terminal to Contact Stands
      if (layout.structures.some((o) => o.kind === 'terminal' && sharesEdge(o, s))) {
        bridges.set(
          s.id,
          jetBridge(scene, s, ctx.caster, {
            bridge: bridgeMat,
            metal: metalMat,
            dark: darkMat,
            glass: bridgeGlass,
            bellows: bellowsMat,
          }),
        );
      }
    } else {
      const corners = [f.p(1, 1), f.p(f.across - 1, 1), f.p(f.across - 1, f.depth - 1), f.p(1, f.depth - 1)];
      yellowLines.push([...corners, corners[0]!]);
    }
    // number at the open side, left of the lead-in line
    const [nx, nz] = f.p(Math.max(2.4, Math.min(3, f.across / 2 - 3)), f.depth - 2.8);
    decal(scene, s.id, nx, -nz, 5, 3, Y.apron + Y.paint + 0.01, '#f2c230', '#14161a');
  }
  if (padIdx.length) {
    const padMesh = orient(meshFrom(scene, 'stands', pads, padIdx, padUv), (x, _y, z) => [x, Y.apron - 1, z]);
    padMesh.material = concrete;
    padMesh.receiveShadows = true;
    padMesh.isPickable = false;
  }
  groundLines(scene, 'stand-lines', yellowLines, 0.6, Y.apron + Y.paint).material = yellow;
  groundLines(scene, 'stand-outlines', redDashes, 0.35, Y.apron + Y.paint).material = red;

  // ---- buildings (src/render/buildings.ts), each turned to face its Stands, else a Taxiway, else south
  const kit: BuildingKit = {
    scene,
    caster: ctx.caster,
    glow: ctx.glow,
    litGlass,
    lamp: lightMat,
    floods,
    noFloods: [],
    label: (text, x, y, w, h, height, colour, yaw) =>
      void decal(scene, text, x, y, w, h, height, colour, null, true, yaw),
  };
  for (const s of layout.structures) {
    if (s.kind === 'terminal') buildTerminal(kit, s, airsideOf(s, layout));
    else if (s.kind === 'cargoHub') buildCargoHub(kit, s, airsideOf(s, layout));
    else if (s.kind === 'atcTower') buildTower(kit, s, airsideOf(s, layout));
    else if (s.kind === 'supportBuilding') buildSupport(kit, s, s.role, airsideOf(s, layout));
  }
  // flood masts: galvanised lattice-grey poles with a service platform and a frame of floodlights angled down at the
  // apron (the lamps glow at night; the view turns a few of the masts into real lights)
  if (floods.length) {
    const steel = pbr(scene, 'flood-steel', '#9ea3a8', 0.55, 0.15);
    const housing = pbr(scene, 'flood-housing', '#3a3e44', 0.5, 0.1);
    const mast = MeshBuilder.CreateCylinder(
      'flood-mast',
      { height: 1, diameterTop: 0.3, diameterBottom: 0.6, tessellation: 10 },
      scene,
    );
    mast.material = steel;
    ctx.caster(
      thinInstances(
        mast,
        floods.map((p) => [p.x, p.y / 2, p.z, 1, p.y, 1] as Place),
      ),
    );
    const frames: Matrix[] = [];
    const platforms: Matrix[] = [];
    const boxesOut: Matrix[] = [];
    const lenses: Matrix[] = [];
    const halls = layout.structures.filter((s) => s.kind === 'terminal' || s.kind === 'cargoHub');
    const TILT = 0.5;
    for (const p of floods) {
      // the head faces the airside of the nearest Terminal or Cargo Hub
      const near = halls.reduce<{ s: TileRect | null; d: number }>(
        (best, s) => {
          const b = box3(s);
          const d = Math.hypot(b.cx - p.x, b.cz - p.z);
          return d < best.d ? { s, d } : best;
        },
        { s: null, d: Infinity },
      ).s;
      const side = near ? airsideOf(near, layout) : 'south';
      const [dx, dz] = { south: [0, -1], north: [0, 1], east: [1, 0], west: [-1, 0] }[side] as [number, number];
      const yaw = Math.atan2(dx, dz);
      const at = (along: number, up: number, out: number, sx: number, sy: number, sz: number, pitch = 0) =>
        Matrix.Compose(
          new Vector3(sx, sy, sz),
          Quaternion.RotationYawPitchRoll(yaw, pitch, 0),
          new Vector3(p.x + dz * along + dx * out, p.y + up, p.z - dx * along + dz * out),
        );
      platforms.push(at(0, -0.9, 0.2, 3.6, 0.12, 1.4));
      frames.push(
        at(0, 0.3, 0.1, 3.4, 0.14, 0.14),
        at(0, -0.6, 0.1, 3.4, 0.14, 0.14),
        at(-1.65, -0.15, 0.1, 0.14, 1.0, 0.14),
        at(1.65, -0.15, 0.1, 0.14, 1.0, 0.14),
      );
      for (const row of [0.2, -0.5]) {
        for (const col of [-1.2, -0.4, 0.4, 1.2]) {
          boxesOut.push(at(col, row, 0.35, 0.7, 0.6, 0.35, TILT));
          lenses.push(at(col, row - 0.09, 0.53, 0.6, 0.5, 0.04, TILT));
        }
      }
    }
    const box = (name: string, list: Matrix[], mat: PBRMaterial) => {
      const m = MeshBuilder.CreateBox(name, { size: 1 }, scene);
      m.material = mat;
      m.isPickable = false;
      ctx.caster(thinInstances(m, list));
    };
    box('flood-platform', platforms, steel);
    box('flood-frame', frames, steel);
    box('flood-housing', boxesOut, housing);
    const lens = MeshBuilder.CreateBox('flood-lens', { size: 1 }, scene);
    lens.material = lightMat('flood-lens', '#fff1cf', 0.08);
    lens.isPickable = false;
    ctx.glow(thinInstances(lens, lenses));
  }

  // ---- landside dressing, grass, trees and fence (decoration only: src/render/landside.ts and scenery.ts)
  const margin = 40 * T;
  const world = box3({ x: WORLD.x0, y: WORLD.y0, w: WORLD.width, h: WORLD.height });
  const ground: Area = { x0: world.x0 - margin, x1: world.x1 + margin, z0: world.z0 - margin, z1: world.z1 + margin };
  const land: Landside =
    ctx.dressing === false
      ? { areas: [], roads: [], lamps: [], trees: [] }
      : buildLandside(scene, ctx.caster, layout, (s) => airsideOf(s, layout), concrete, ground);
  lightBoxes('street-lamp', '#ffd59a', [...land.lamps], 1, 0.05);
  const xs = layout.structures.flatMap((s) => [s.x * T, (s.x + s.w) * T]);
  const zs = layout.structures.flatMap((s) => [-s.y * T, -(s.y + s.h) * T]);
  const fence: Area = {
    x0: Math.min(...xs, ...land.areas.map((a) => a.x0 - 4)) - 1.5 * T,
    x1: Math.max(...xs, ...land.areas.map((a) => a.x1 + 4)) + 1.5 * T,
    z0: Math.min(...zs, ...land.areas.map((a) => a.z0 - 4)) - 1.5 * T,
    z1: Math.max(...zs, ...land.areas.map((a) => a.z1 + 4)) + 1.5 * T,
  };
  const fields = fieldGrid(ground);
  buildGrass(scene, ground, fence, fields);
  const onRoad = (x: number, z: number, pad: number) =>
    land.roads.some((a) => x > a.x0 - pad && x < a.x1 + pad && z > a.z0 - pad && z < a.z1 + pad);
  const clear = (x: number, z: number, rad: number) =>
    (x > fence.x0 - rad - 4 && x < fence.x1 + rad + 4 && z > fence.z0 - rad - 4 && z < fence.z1 + rad + 4) ||
    onRoad(x, z, rad + 2);
  const middle = [(fence.x0 + fence.x1) / 2, (fence.z0 + fence.z1) / 2] as const;
  buildTrees(scene, ctx.caster, [...plantCountryside(ground, fields, middle, clear), ...land.trees]);
  {
    const posts: Place[] = [];
    const post = (x: number, z: number) => {
      if (!onRoad(x, z, 0.5)) posts.push([x, 0.9, z, 0.1, 1.8, 0.1]);
    };
    for (let x = fence.x0; x <= fence.x1; x += 3) post(x, fence.z0), post(x, fence.z1);
    for (let z = fence.z0; z <= fence.z1; z += 3) post(fence.x0, z), post(fence.x1, z);
    const m = MeshBuilder.CreateBox('fence-post', { size: 1 }, scene);
    m.material = pbr(scene, 'fence', '#8e959b', 0.6, 0.1);
    m.isPickable = false;
    thinInstances(m, posts);
  }
  return { lights, litGlass, floods, bridges };
}

/**
 * A jet bridge on a Contact Stand: a rotunda on a column by the Terminal (on the left of an aircraft parked nose-in)
 * with a service stair down to the apron, two telescoping tunnel sections with a window strip (the outer one a little
 * larger), a drive bogie on two legs under the outer section, ribbed bellows and a cab with a canopy. At rest it points
 * out along the Stand, angled away; docked, the canopy meets the door. Sizes in world units (2 m each).
 */
function jetBridge(
  scene: Scene,
  s: TileRect & { facing?: Facing },
  caster: (m: Mesh) => void,
  mat: { bridge: PBRMaterial; metal: PBRMaterial; dark: PBRMaterial; glass: PBRMaterial; bellows: PBRMaterial },
): JetBridge {
  // directions in sim coordinates (x east, y south): `back` from the open side to the Terminal, `left` of a parked aircraft
  const open = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] }[s.facing ?? 'south'] as [number, number];
  const back: [number, number] = [-open[0], -open[1]];
  const left: [number, number] = [back[1], -back[0]];
  const across = open[0] === 0 ? s.w * T : s.h * T;
  const depth = open[0] === 0 ? s.h * T : s.w * T;
  const cx = (s.x + s.w / 2) * T;
  const cy = (s.y + s.h / 2) * T;
  const side = Math.min(7, across / 2 - 1);
  const rx = cx + back[0] * (depth / 2 - 1.6) + left[0] * side;
  const ry = cy + back[1] * (depth / 2 - 1.6) + left[1] * side;
  const H = 2.4; // tunnel height at the rotunda
  const pivot = new Vector3(rx, H, -ry);
  // at rest it points out along the Stand and a little away from it, clear of an aircraft taxiing in
  const rest = new Vector3(rx + open[0] * 6 + left[0] * 4, H, -(ry + open[1] * 6 + left[1] * 4));
  const restOut = new Vector3(open[0] + left[0], 0, -(open[1] + left[1])).normalize();

  const make = (m: Mesh, material: PBRMaterial, parent?: TransformNode | Mesh) => {
    m.material = material;
    m.isPickable = false;
    if (parent) m.parent = parent;
    return m;
  };
  const box = (w: number, h: number, d: number, material: PBRMaterial, parent?: TransformNode | Mesh) =>
    make(MeshBuilder.CreateBox('jet-bridge', { width: w, height: h, depth: d }, scene), material, parent);
  const cyl = (dia: number, h: number, material: PBRMaterial, tess = 16) =>
    make(MeshBuilder.CreateCylinder('jet-bridge', { diameter: dia, height: h, tessellation: tess }, scene), material);
  /** Merges parts built in place into one mesh per material. */
  const merge = (parts: Mesh[], name: string) => {
    const byMat = new Map<PBRMaterial, Mesh[]>();
    for (const p of parts) byMat.set(p.material as PBRMaterial, [...(byMat.get(p.material as PBRMaterial) ?? []), p]);
    return [...byMat.values()].map((g) => {
      const m = g.length > 1 ? Mesh.MergeMeshes(g, true, true)! : g[0]!;
      m.name = name;
      m.isPickable = false;
      caster(m);
      return m;
    });
  };

  // ---- fixed: rotunda on its column, roof cap, and a service stair along the Terminal down to the apron
  const fixed: Mesh[] = [];
  const column = cyl(0.7, H - 0.9, mat.metal, 12);
  column.position.set(rx, (H - 0.9) / 2, -ry);
  const drum = cyl(2.4, 1.9, mat.bridge);
  drum.position.set(rx, H, -ry);
  const band = cyl(2.44, 0.38, mat.glass);
  band.position.set(rx, H + 0.25, -ry);
  const cap = cyl(2.6, 0.16, mat.metal);
  cap.position.set(rx, H + 1.03, -ry);
  fixed.push(column, drum, band, cap);
  const stair = new TransformNode('jet-bridge-stair', scene);
  stair.position.set(rx + left[0] * 1.2, 0, -(ry + left[1] * 1.2));
  stair.rotation.y = Math.atan2(left[1], left[0]); // local +x along `left` (world z = −y)
  const top = H - 0.95;
  const run = 1.9;
  const landing = box(0.9, 0.08, 0.9, mat.metal, stair);
  landing.position.set(0.45, top - 0.04, 0);
  const flight = Math.hypot(run, top);
  const tilt = -Math.atan2(top, run);
  for (const [z, w] of [
    [-0.28, 0.06],
    [0.28, 0.06],
  ] as const) {
    const stringer = box(flight, 0.12, w, mat.metal, stair);
    stringer.position.set(0.9 + run / 2, top / 2, z);
    stringer.rotation.z = tilt;
    const rail = box(flight, 0.04, 0.04, mat.metal, stair);
    rail.position.set(0.9 + run / 2, top / 2 + 0.5, z);
    rail.rotation.z = tilt;
    const post = box(0.04, 0.5, 0.04, mat.metal, stair);
    post.position.set(0.9, top + 0.25, z);
    const newel = box(0.04, 0.5, 0.04, mat.metal, stair);
    newel.position.set(0.9 + run, 0.25, z);
    fixed.push(stringer, rail, post, newel);
  }
  for (let k = 1; k < 7; k++) {
    const step = box(0.22, 0.04, 0.5, mat.metal, stair);
    step.position.set(0.9 + (run * k) / 7, top * (1 - k / 7), 0);
    fixed.push(step);
  }
  fixed.push(landing);
  for (const m of fixed) m.computeWorldMatrix(true);
  merge(fixed, 'bridge-rotunda'); // static: may be frozen
  stair.dispose();

  // ---- moving: everything hangs off `arm`, which sits at the rotunda and looks at the cab
  const arm = new TransformNode('jet-bridge-arm', scene);
  arm.position.copyFrom(pivot);
  const inner = box(1.4, 1.4, 1, mat.bridge, arm);
  box(1.44, 0.3, 0.96, mat.glass, inner).position.y = 0.2;
  const outer = box(1.6, 1.6, 1, mat.bridge, arm);
  box(1.64, 0.32, 0.96, mat.glass, outer).position.y = 0.22;
  const ribs: Mesh[] = [];
  for (let k = 0; k < 5; k++) {
    const r = box(k % 2 ? 1.62 : 1.72, k % 2 ? 1.62 : 1.72, 0.1, mat.bellows);
    r.position.z = 0.05 + k * 0.12;
    r.computeWorldMatrix(true);
    ribs.push(r);
  }
  const bellows = Mesh.MergeMeshes(ribs, true, true)!;
  make(bellows, mat.bellows, arm);
  const cab = box(2.1, 1.7, 2.1, mat.bridge);
  box(2.14, 0.5, 2.14, mat.glass, cab).position.y = 0.32;
  const canopy = box(1.5, 1.55, 0.2, mat.bellows, cab);
  canopy.position.z = 1.1; // the cab's +z faces the door
  // drive bogie: two legs from the outer tunnel down to a beam on a wheeled bogie
  const bogie = new TransformNode('jet-bridge-bogie', scene);
  const wheelParts: Mesh[] = [box(1.0, 0.35, 0.9, mat.dark)];
  wheelParts[0]!.position.y = 0.5;
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.26, 0.26]) {
      const w = cyl(0.6, 0.22, mat.dark, 12);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.3, z);
      wheelParts.push(w);
    }
  }
  for (const m of wheelParts) m.computeWorldMatrix(true);
  make(Mesh.MergeMeshes(wheelParts, true, true)!, mat.dark, bogie);
  const beam = box(1.4, 0.2, 0.4, mat.metal, bogie);
  beam.position.y = 0.77;
  const legs = [-0.5, 0.5].map((x) => {
    const l = make(
      MeshBuilder.CreateCylinder('jet-bridge-leg', { height: 1, diameter: 0.26, tessellation: 8 }, scene),
      mat.metal,
      bogie,
    );
    l.position.x = x;
    return l;
  });
  // every moving part is named jet-bridge… and flagged, so static-mesh freezing leaves it alone
  const moving = [arm, bogie, cab, ...arm.getChildMeshes(), ...cab.getChildMeshes(), ...bogie.getChildMeshes()];
  for (const n of moving) {
    if (!n.name.startsWith('jet-bridge')) n.name = `jet-bridge-${n.name}`;
    n.metadata = { ...(n.metadata ?? {}), moves: true };
  }
  for (const m of [...arm.getChildMeshes(), ...cab.getChildMeshes(), cab, ...bogie.getChildMeshes()]) caster(m as Mesh);

  const end = rest.clone();
  const facing = restOut.clone();
  const place = () => {
    // the cab stands just off the door, facing it; the tunnels and bellows run from the rotunda to the back of the cab
    const cabAt = end.add(facing.scale(1.15));
    cab.position.copyFrom(cabAt);
    cab.rotation.y = Math.atan2(-facing.x, -facing.z);
    const dist = Vector3.Distance(pivot, cabAt);
    const len = Math.max(1.2, dist - 1.05 - 0.6); // tunnel length, then 0.6 of bellows
    arm.lookAt(cabAt);
    // the inner section runs out of the rotunda, the outer one slides over it from the cab end
    const a = len * 0.58;
    const b = len * 0.5;
    inner.position.z = a / 2;
    inner.scaling.z = a;
    outer.position.z = len - b / 2;
    outer.scaling.z = b;
    bellows.position.z = len;
    const foot = Vector3.Lerp(pivot, cabAt, Math.min(0.75, (len - b * 0.35) / dist));
    bogie.position.set(foot.x, 0, foot.z);
    bogie.rotation.y = Math.atan2(cabAt.x - pivot.x, cabAt.z - pivot.z); // (lookAt turns the arm by quaternion)
    const legH = Math.max(0.2, foot.y - 0.8 - 0.87);
    for (const l of legs) {
      l.position.y = 0.87 + legH / 2;
      l.scaling.y = legH;
    }
  };
  place();
  return {
    dock(door, out) {
      const target = door ?? rest;
      const dir = door && out ? out : restOut;
      if (Vector3.DistanceSquared(end, target) < 1e-4 && Vector3.DistanceSquared(facing, dir) < 1e-4) return;
      end.copyFrom(Vector3.Lerp(end, target, 0.06));
      facing.copyFrom(Vector3.Lerp(facing, dir, 0.06).normalize());
      place();
    },
  };
}

/**
 * Which side of a building faces the airside: the side with the most Stand or Holding Bay edge against it, else the
 * most Taxiway edge, else south.
 */
function airsideOf(s: TileRect, layout: AirportLayout): Facing {
  const score: Record<Facing, number> = { south: 0, north: 0, east: 0, west: 0 };
  const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  for (const o of layout.structures) {
    const weight = o.kind === 'stand' || o.kind === 'holdingBay' ? 100 : o.kind === 'taxiway' ? 1 : 0;
    if (!weight) continue;
    const ox = overlap(s.x, s.x + s.w, o.x, o.x + o.w);
    const oy = overlap(s.y, s.y + s.h, o.y, o.y + o.h);
    if (o.y === s.y + s.h) score.south += weight * ox;
    if (o.y + o.h === s.y) score.north += weight * ox;
    if (o.x === s.x + s.w) score.east += weight * oy;
    if (o.x + o.w === s.x) score.west += weight * oy;
  }
  let best: Facing = 'south';
  for (const f of ['north', 'east', 'west'] as const) if (score[f] > score[best]) best = f;
  return best;
}

/** Maps points in a Stand's own frame — u across its open side, v from the back (0) to the open side — onto the ground (x, z). */
function frame(s: TileRect & { facing?: Facing }) {
  const x = s.x * T;
  const y = s.y * T;
  const w = s.w * T;
  const h = s.h * T;
  const facing = s.facing ?? 'south';
  const across = facing === 'south' || facing === 'north' ? w : h;
  const depth = facing === 'south' || facing === 'north' ? h : w;
  const p = (u: number, v: number): [number, number] => {
    switch (facing) {
      case 'north':
        return [x + w - u, -(y + h - v)];
      case 'east':
        return [x + v, -(y + u)];
      case 'west':
        return [x + w - v, -(y + u)];
      default:
        return [x + u, -(y + v)];
    }
  };
  return { across, depth, p };
}

/** Painted Runway: length along the texture's u (from the forward threshold), width along v. Sizes in world units (2 m). */
function paintRunway(scene: Scene, name: string, len: number, wid: number, n: RunwayName, grass: boolean): Texture {
  const W = 4096;
  const H = Math.max(128, Math.min(512, Math.round((W * wid) / len) * 2));
  const kx = W / len;
  const kz = H / wid;
  const PX = (d: number) => d * kx;
  const PZ = (a: number) => (1 - a / wid) * H;
  return canvasTexture(
    scene,
    name,
    W,
    H,
    (g) => {
      const bar = (d: number, a: number, l: number, w: number, colour: string) => {
        g.fillStyle = colour;
        g.fillRect(PX(d), PZ(a + w), l * kx, w * kz);
      };
      const designator = (text: string, d: number, rot: number, size: number, colour: string) => {
        g.save();
        g.translate(PX(d), PZ(wid / 2));
        g.rotate(rot);
        g.scale(kz, kx);
        g.font = `bold ${size}px Arial`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = colour;
        const lines = text.length > 2 ? [text.slice(0, 2), text.slice(2)] : [text];
        for (const [i, l] of lines.entries()) g.fillText(l, 0, (i - (lines.length - 1) / 2) * size * 1.05);
        g.restore();
      };
      if (grass) {
        g.fillStyle = '#4f7f3f';
        g.fillRect(0, 0, W, H);
        for (let d = 0; d < len; d += 12) bar(d, 0, 6, wid, 'rgba(255,255,255,0.07)');
        speckle(g, W, H, 30000, 0.15, 2, 3);
        for (let d = 4; d < len - 2; d += 16) {
          bar(d, 0.3, 2.4, 1, '#f2f2ea');
          bar(d, wid - 1.3, 2.4, 1, '#f2f2ea');
        }
        for (let c = 2; c < wid - 1; c += 6) {
          bar(2, c, 1.2, 2, '#f2f2ea');
          bar(len - 3.2, c, 1.2, 2, '#f2f2ea');
        }
        designator(n.forward, 12, Math.PI / 2, 4, '#f2f2ea');
        designator(n.reverse, len - 12, -Math.PI / 2, 4, '#f2f2ea');
        return;
      }
      g.fillStyle = '#3a3c3f';
      g.fillRect(0, 0, W, H);
      speckle(g, W, H, 50000, 0.22, 1.5, 2);
      blots(g, W, H, 100, 0.06, 20, 4);
      const r = rng(3);
      for (const [a, b] of [
        [10, 70],
        [len - 70, len - 10],
      ] as const) {
        for (let i = 0; i < 700; i++) {
          g.fillStyle = `rgba(10,10,10,${0.08 + r() * 0.12})`;
          g.fillRect(PX(a + r() * (b - a)), PZ(wid / 2 + (r() - 0.5) * 8), (1 + r() * 6) * kx, Math.max(1, 0.25 * kz));
        }
      }
      const mark = '#efefea';
      bar(0, 0.5, len, 0.4, mark);
      bar(0, wid - 0.9, len, 0.4, mark);
      for (let d = 22; d < len - 22; d += 13) bar(d, wid / 2 - 0.4, 7.5, 0.8, mark);
      for (let k = 0; k < 8; k++) {
        const a = 2 + k * ((wid - 4) / 8);
        bar(1.5, a, 7, 1.4, mark);
        bar(len - 8.5, a, 7, 1.4, mark);
      }
      const aim = Math.min(48, len * 0.2);
      for (const d of [aim, len - aim - 9]) {
        bar(d, wid * 0.22, 9, 2.2, mark);
        bar(d, wid * 0.78 - 2.2, 9, 2.2, mark);
      }
      designator(n.forward, 14, Math.PI / 2, 5, mark);
      designator(n.reverse, len - 14, -Math.PI / 2, 5, mark);
    },
    { clamp: true },
  );
}

/**
 * Text painted flat on the ground or a roof (world units), optionally on a plate; `yaw` turns it about its centre.
 * Stand numbers use the UI's monospace font; building names (`name`) spaced sans-serif capitals.
 */
function decal(
  scene: Scene,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  height: number,
  colour: string,
  plate: string | null,
  name = false,
  yaw = 0,
): Mesh {
  const W = name ? 1024 : 256;
  const H = Math.max(32, Math.round((W * h) / w / 8) * 8);
  const tex = canvasTexture(
    scene,
    `decal-${text}`,
    W,
    H,
    (g) => {
      g.clearRect(0, 0, W, H);
      if (plate) {
        g.fillStyle = plate;
        g.fillRect(0, 0, W, H);
      }
      if (name) {
        paintName(g, text, W, H, colour);
        return;
      }
      g.fillStyle = colour;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let size = H * 0.78;
      g.font = `700 ${size}px "JetBrains Mono", monospace`;
      while (g.measureText(text).width > W * 0.92 && size > 6) {
        size -= 2;
        g.font = `700 ${size}px "JetBrains Mono", monospace`;
      }
      g.fillText(text, W / 2, H / 2 + 1);
    },
    { clamp: true, alpha: !plate },
  );
  const mat = new StandardMaterial(`decal-${text}`, scene);
  mat.diffuseTexture = tex;
  mat.useAlphaFromDiffuseTexture = !plate;
  mat.specularColor = Color3.Black();
  mat.emissiveColor = new Color3(0.2, 0.2, 0.2);
  mat.zOffset = -3;
  const m = MeshBuilder.CreateGround(`decal-${text}`, { width: w, height: h }, scene);
  m.position.set(x, height, -y);
  m.rotation.y = yaw;
  m.material = mat;
  m.receiveShadows = true;
  m.isPickable = false;
  return m;
}
