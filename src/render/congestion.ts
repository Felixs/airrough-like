/**
 * The congestion overlay of a Live Day: soft red patches on the ground where aircraft stand waiting (on Taxiways, at
 * hold points) and over the Stands that aircraft wait for. A small pool of flat squares, moved and recoloured as the
 * Day goes on; nothing is built or thrown away while it plays.
 */
import { Color3, MeshBuilder, StandardMaterial, type Mesh, type Scene } from '@babylonjs/core';
import { TILE_SIZE, type TileRect } from '../sim/layout';

/** A patch to draw: a tile rectangle and how strong (0…1). */
export interface CongestionCell extends TileRect {
  readonly level: number;
}

const LEVELS = 5;
const POOL = 160;
const T = TILE_SIZE;

export class CongestionLayer {
  private readonly meshes: Mesh[] = [];
  private readonly mats: StandardMaterial[] = [];

  constructor(scene: Scene) {
    for (let i = 0; i < LEVELS; i++) {
      const m = new StandardMaterial(`congestion-${i}`, scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.FromHexString(i < 2 ? '#ffb347' : '#ff4a3d');
      m.alpha = 0.18 + 0.12 * i;
      m.backFaceCulling = false;
      m.zOffset = -4; // drawn just over the paving it lies on
      m.fogEnabled = false;
      this.mats.push(m);
    }
    for (let i = 0; i < POOL; i++) {
      const g = MeshBuilder.CreateGround(`congestion-${i}`, { width: 1, height: 1 }, scene);
      g.isPickable = false;
      g.setEnabled(false);
      g.alwaysSelectAsActiveMesh = false;
      g.metadata = { moves: true };
      this.meshes.push(g);
    }
  }

  /** Shows these patches (the strongest first if there are too many) and hides the rest. */
  set(cells: readonly CongestionCell[]): void {
    const shown = cells.length > POOL ? [...cells].sort((a, b) => b.level - a.level).slice(0, POOL) : cells;
    this.meshes.forEach((m, i) => {
      const c = shown[i];
      if (!c || c.level <= 0) {
        if (m.isEnabled()) m.setEnabled(false);
        return;
      }
      m.position.set((c.x + c.w / 2) * T, 0.6, -(c.y + c.h / 2) * T);
      m.scaling.set(c.w * T, 1, c.h * T);
      m.material = this.mats[Math.min(LEVELS - 1, Math.floor(Math.min(1, c.level) * LEVELS))]!;
      if (!m.isEnabled()) m.setEnabled(true);
    });
  }

  clear(): void {
    this.set([]);
  }
}
