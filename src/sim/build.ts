/**
 * Build Mode: a session of pending placements on top of the Run's layout, validated with a checks list,
 * paid for and applied on Confirm. The simulation routes on the new layout from the next Day.
 */
import {
  airportSurface,
  createLayout,
  LENGTH_NAME,
  RUNWAY_END_CLEAR_TILES,
  runwayEndZones,
  sharesEdge,
  SIZE_NAME,
  spotEntry,
  standGap,
  tilesOf,
  WORLD,
  type Facing,
  type AirportLayout,
  type HoldingBay,
  type Runway,
  type RunwayLength,
  type SizeClass,
  type Stand,
  type Structure,
  type SupportBuilding,
  type SupportRole,
  type TileRect,
} from './layout';
import { structureUpkeep, UPKEEP, type LandPlot, type RunState } from './run';
import { AIRCRAFT_TYPES, sizeRank } from './aircraft';
import { unlockableName, type UnlockableId } from './meta';
import { standDistanceFactor } from './simulation';
import { usableRunwaysOf, type Tile } from './taxi';

/** Prices *(first guess)*. */
export const BUILD_COSTS = {
  taxiwayPerTile: 600,
  /** Taxiways have one width that fits every aircraft. */
  taxiwayWidth: 3,
  stand: { small: 8_000, medium: 16_000, large: 36_000 },
  holdingBay: { small: 4_000, medium: 8_000, large: 16_000 },
  runway: { short: 30_000, medium: 80_000, long: 160_000 },
  runwayTiles: { short: 24, medium: 36, long: 48 },
  runwayWidth: 4,
  supportBuilding: {
    rampAgentStation: 12_000,
    adminOffice: 15_000,
    airlineOffice: 20_000,
    fireRescueStation: 25_000,
    fuelFarm: 18_000,
    deIcingPad: 22_000,
  },
  /** A Short Grass Runway (Grass strip Unlockable). */
  grassStrip: 12_000,
  supportBuildingSize: { w: 3, h: 2 },
  /** Terminal and Cargo Hub wings, per tile. */
  wingPerTile: 1_500,
  /** Demolish refunds this share of the price of building it again (100% while testing how layouts play). */
  refundShare: 1,
  /** Land Plot n (counting from the first bought) costs this × n. */
  /** Price of a Land Plot: flat, so a second Runway (which needs several plots) is reachable by Week 2. */
  plotBase: 20_000,
  /** 1: each plot costs plotBase × how many have been bought (the old rising price); 0: every plot costs plotBase. */
  plotGrowth: 0,
  startingPlots: 6,
} as const;

/** Stand and Holding Bay footprints (outline plus clearance), in tiles; they open onto the Taxiway below. */
export const FOOTPRINT = { small: { w: 2, h: 3 }, medium: { w: 3, h: 3 }, large: { w: 4, h: 3 } } as const;

/** A change in Build Mode. Structures are matched by identity within the session's layout. */
export type Change =
  | { readonly kind: 'add'; readonly structure: Structure }
  | { readonly kind: 'remove'; readonly structure: Structure }
  | { readonly kind: 'move'; readonly from: Structure; readonly to: Structure }
  | { readonly kind: 'replace'; readonly from: Structure; readonly to: Structure }
  | { readonly kind: 'buyPlot'; readonly plot: LandPlot };

export type PendingChange = Change & {
  readonly label: string;
  /** Money paid (negative for refunds). */
  readonly cost: number;
  /** Change in daily Upkeep. */
  readonly upkeep: number;
};

export interface BuildSession {
  readonly base: RunState;
  readonly pending: readonly PendingChange[];
  /** The base layout with every pending change applied. */
  readonly layout: AirportLayout;
  readonly ownedPlots: readonly LandPlot[];
}

export interface Check {
  readonly label: string;
  readonly ok: boolean;
  /** Fine, but worth knowing (shown in amber), e.g. a Stand away from its building. */
  readonly warn?: boolean;
}

/** "6 tiles from the Terminal: Turnaround +90%" (or "No Terminal: Turnaround +100%"). */
export function standDistanceLabel(layout: AirportLayout, s: Stand): string {
  const gap = standGap(layout, s);
  const building = s.serves === 'terminal' ? 'Terminal' : 'Cargo Hub';
  const slower = `Turnaround +${Math.round((standDistanceFactor(layout, s) - 1) * 100)}%`;
  if (gap === 0) return `Attached to the ${building}`;
  return Number.isFinite(gap)
    ? `${gap} tile${gap === 1 ? '' : 's'} from the ${building}: ${slower}`
    : `No ${building}: ${slower}`;
}

export interface PlacementCheck {
  readonly ok: boolean;
  readonly items: readonly Check[];
  readonly cost: number;
  readonly upkeep: number;
  readonly label: string;
}

export function openBuild(run: RunState): BuildSession {
  return { base: run, pending: [], layout: run.layout, ownedPlots: run.ownedPlots };
}

/** A straight 3-wide Taxiway along the dominant drag axis, centred on the dragged line. */
export function taxiwayFromDrag(from: Tile, to: Tile): Structure {
  const half = Math.floor(BUILD_COSTS.taxiwayWidth / 2);
  const vertical = Math.abs(to.y - from.y) >= Math.abs(to.x - from.x);
  return vertical
    ? {
        kind: 'taxiway',
        x: from.x - half,
        y: Math.min(from.y, to.y),
        w: BUILD_COSTS.taxiwayWidth,
        h: Math.abs(to.y - from.y) + 1,
      }
    : {
        kind: 'taxiway',
        x: Math.min(from.x, to.x),
        y: from.y - half,
        w: Math.abs(to.x - from.x) + 1,
        h: BUILD_COSTS.taxiwayWidth,
      };
}

/**
 * The Taxiway Build Mode draws for a drag: as taxiwayFromDrag, then fitted to the Taxiways already there, so strips
 * join cleanly without the Player having to hit the exact middle row. Its centre line moves onto a parallel Taxiway
 * whose centre line is up to TAXIWAY_SNAP_TILES away and that it touches or overlaps along its length; an end that
 * stops inside, or one tile short of, a Taxiway crossing its way is stretched across that Taxiway's full width.
 */
export function snappedTaxiway(layout: AirportLayout, from: Tile, to: Tile): Structure {
  const W = BUILD_COSTS.taxiwayWidth;
  const half = Math.floor(W / 2);
  const vertical = Math.abs(to.y - from.y) >= Math.abs(to.x - from.x);
  // along: the drag's axis; across: the other one
  const along = (t: Tile) => (vertical ? t.y : t.x);
  let centre = vertical ? from.x : from.y;
  let lo = Math.min(along(from), along(to));
  let hi = Math.max(along(from), along(to));
  const strips = layout.structures.filter((o): o is Extract<Structure, { kind: 'taxiway' }> => o.kind === 'taxiway');
  // a square piece (a short connector) runs neither way, so it is left alone
  const runsAlong = (o: TileRect) => (vertical ? o.w === W && o.h > W : o.h === W && o.w > W);
  const runsAcross = (o: TileRect) => (vertical ? o.h === W && o.w > W : o.w === W && o.h > W);
  const span = (o: TileRect) => (vertical ? [o.y, o.y + o.h - 1] : [o.x, o.x + o.w - 1]) as [number, number];
  const acrossSpan = (o: TileRect) => (vertical ? [o.x, o.x + o.w - 1] : [o.y, o.y + o.h - 1]) as [number, number];
  // 1. onto a parallel Taxiway's centre line
  let best: number | null = null;
  for (const o of strips.filter(runsAlong)) {
    const c = acrossSpan(o)[0] + half;
    const [a, b] = span(o);
    if (Math.abs(c - centre) > TAXIWAY_SNAP_TILES || a > hi + 1 || b < lo - 1) continue;
    if (best === null || Math.abs(c - centre) < Math.abs(best - centre)) best = c;
  }
  if (best !== null) centre = best;
  // 2. ends across a crossing Taxiway's full width
  for (const o of strips.filter(runsAcross)) {
    // it must run across our centre line, and its rows (or columns) are what our end stretches across
    if (centre < (vertical ? o.x : o.y) || centre > (vertical ? o.x + o.w - 1 : o.y + o.h - 1)) continue;
    const [a, b] = span(o);
    if (lo >= a && lo <= b + 1) lo = Math.min(lo, a);
    if (hi >= a - 1 && hi <= b) hi = Math.max(hi, b);
  }
  return vertical
    ? { kind: 'taxiway', x: centre - half, y: lo, w: W, h: hi - lo + 1 }
    : { kind: 'taxiway', x: lo, y: centre - half, w: hi - lo + 1, h: W };
}

/** How far (in tiles) a dragged Taxiway's centre line moves to line up with a parallel one. */
export const TAXIWAY_SNAP_TILES = 2;

/** Tiles of a Taxiway not already Taxiway on the layout: what building it costs (painting over Taxiway is free). */
export function newTaxiwayTiles(layout: AirportLayout, t: TileRect): number {
  let n = 0;
  for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) if (!isTaxiwayAt(layout, { x, y })) n++;
  return n;
}

const overlaps = (a: TileRect, b: TileRect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function ownsTile(owner: { readonly ownedPlots: readonly LandPlot[] }, t: Tile): boolean {
  if (t.x < WORLD.x0 || t.y < WORLD.y0 || t.x >= WORLD.x0 + WORLD.width || t.y >= WORLD.y0 + WORLD.height) return false;
  const px = Math.floor(t.x / WORLD.plotW);
  const py = Math.floor(t.y / WORLD.plotH);
  return owner.ownedPlots.some((p) => p.px === px && p.py === py);
}

function isTaxiwayAt(layout: AirportLayout, t: Tile): boolean {
  return layout.structures.some(
    (s) => s.kind === 'taxiway' && t.x >= s.x && t.x < s.x + s.w && t.y >= s.y && t.y < s.y + s.h,
  );
}

/** At least one end cap of a Taxiway strip touches (or overlaps) a Taxiway, or meets a Runway's side; dead ends are fine. */
function connectsAtAnEnd(layout: AirportLayout, t: TileRect): boolean {
  const width = BUILD_COSTS.taxiwayWidth;
  // The strip runs along whichever side is not the Taxiway width (both are tried for a square or odd strip).
  const orientations =
    t.w === width && t.h !== width ? [true] : t.h === width && t.w !== width ? [false] : [true, false];
  const runwayAt = (p: Tile) =>
    layout.runways.some((r) => p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h);
  return orientations.some((vertical) => {
    const ends: Array<[Tile[], Tile[]]> = vertical
      ? [
          [tilesOf({ x: t.x, y: t.y - 1, w: t.w, h: 1 }), tilesOf({ x: t.x, y: t.y, w: t.w, h: 1 })],
          [tilesOf({ x: t.x, y: t.y + t.h, w: t.w, h: 1 }), tilesOf({ x: t.x, y: t.y + t.h - 1, w: t.w, h: 1 })],
        ]
      : [
          [tilesOf({ x: t.x - 1, y: t.y, w: 1, h: t.h }), tilesOf({ x: t.x, y: t.y, w: 1, h: t.h })],
          [tilesOf({ x: t.x + t.w, y: t.y, w: 1, h: t.h }), tilesOf({ x: t.x + t.w - 1, y: t.y, w: 1, h: t.h })],
        ];
    const sides = vertical
      ? [tilesOf({ x: t.x - 1, y: t.y, w: 1, h: t.h }), tilesOf({ x: t.x + t.w, y: t.y, w: 1, h: t.h })]
      : [tilesOf({ x: t.x, y: t.y - 1, w: t.w, h: 1 }), tilesOf({ x: t.x, y: t.y + t.h, w: t.w, h: 1 })];
    // an end cap, or a long side, that meets the existing network
    return (
      ends.some(
        ([outside, inside]) =>
          [...outside, ...inside].some((tile) => isTaxiwayAt(layout, tile)) || outside.every(runwayAt),
      ) || sides.some((side) => side.some((tile) => isTaxiwayAt(layout, tile)))
    );
  });
}

function nextId(layout: AirportLayout, prefix: string, numeric: boolean): string {
  const used = new Set(layout.structures.flatMap((s) => ('id' in s ? [s.id] : [])));
  for (let n = 1; ; n++) {
    const id = numeric ? String(n) : `${prefix}${n}`;
    if (!used.has(id)) return id;
  }
}

/** A new Stand with its top-left tile at `at`, numbered for its building (1, 2… / C1, C2…). */
const FACINGS: readonly Facing[] = ['south', 'north', 'east', 'west'];

/** The same footprint opening another way (same size on the map) onto a Taxiway: for a spot planned before its Taxiway. */
function otherFacings(layout: AirportLayout, s: TileRect & { readonly facing?: Facing }): Facing[] {
  const across = (f: Facing) => f === 'south' || f === 'north';
  return FACINGS.filter(
    (f) =>
      f !== (s.facing ?? 'south') &&
      (s.w === s.h || across(f) === across(s.facing ?? 'south')) &&
      isTaxiwayAt(layout, spotEntry({ ...s, facing: f })),
  );
}

/**
 * Stands and Holding Bays planned before their Taxiway turn to open onto one once it is there (only ways that keep
 * the same footprint: a square Stand any way, the others the opposite way). Done when the build is confirmed.
 */
export function faceSpots(layout: AirportLayout): AirportLayout {
  let changed = false;
  const structures = layout.structures.map((s) => {
    if ((s.kind !== 'stand' && s.kind !== 'holdingBay') || isTaxiwayAt(layout, spotEntry(s))) return s;
    const facing = otherFacings(layout, s)[0];
    if (!facing) return s;
    changed = true;
    return { ...s, facing };
  });
  return changed ? createLayout(layout.width, layout.height, structures) : layout;
}

/**
 * Footprint and facing for a new Stand or Holding Bay with its top-left at `at`: it opens towards whichever side has
 * a Taxiway right in front (preferring the side away from its building), so it can sit on any side of a building.
 */
export function placeSpot(
  layout: AirportLayout,
  at: Tile,
  size: SizeClass,
  building?: 'terminal' | 'cargoHub',
): TileRect & { facing: Facing } {
  const options = FACINGS.map((facing) => {
    const dims =
      facing === 'south' || facing === 'north' ? FOOTPRINT[size] : { w: FOOTPRINT[size].h, h: FOOTPRINT[size].w };
    return { x: at.x, y: at.y, ...dims, facing };
  });
  const back: Record<Facing, (r: TileRect) => TileRect> = {
    south: (r) => ({ x: r.x, y: r.y - 1, w: r.w, h: 1 }),
    north: (r) => ({ x: r.x, y: r.y + r.h, w: r.w, h: 1 }),
    east: (r) => ({ x: r.x - 1, y: r.y, w: 1, h: r.h }),
    west: (r) => ({ x: r.x + r.w, y: r.y, w: 1, h: r.h }),
  };
  const open = options.filter((o) => isTaxiwayAt(layout, spotEntry(o)));
  const towardsBuilding = building
    ? open.find((o) => layout.structures.some((b) => b.kind === building && overlaps(b, back[o.facing](o))))
    : undefined;
  return towardsBuilding ?? open[0] ?? options[0]!;
}

/** A Stand anywhere with Taxiway access; facing away from its building when it is attached (standGap). */
export function newStand(session: BuildSession, at: Tile, size: SizeClass, serves: Stand['serves']): Stand {
  const id = serves === 'terminal' ? nextId(session.layout, '', true) : nextId(session.layout, 'C', false);
  const spot = placeSpot(session.layout, at, size, serves);
  return { kind: 'stand', id, ...spot, size, serves };
}

export function newHoldingBay(session: BuildSession, at: Tile, size: SizeClass): HoldingBay {
  return { kind: 'holdingBay', id: nextId(session.layout, 'B', false), ...placeSpot(session.layout, at, size), size };
}

/**
 * A new Runway: a Grass strip is always Short (Small aircraft only); a paved one is Medium or Long (asking for Short
 * gives Medium) and gets the airport's Runway Surface (Lit and ILS carry over).
 */
export function newRunway(
  session: BuildSession,
  at: Tile,
  length: RunwayLength,
  vertical: boolean,
  grass = false,
): Runway {
  const size = grass ? 'short' : length === 'short' ? 'medium' : length;
  const long = BUILD_COSTS.runwayTiles[size];
  const wide = BUILD_COSTS.runwayWidth;
  const paved = airportSurface(session.layout);
  return {
    kind: 'runway',
    x: at.x,
    y: at.y,
    w: vertical ? wide : long,
    h: vertical ? long : wide,
    length: size,
    surface: grass ? 'grass' : paved === 'grass' ? 'asphalt' : paved,
  };
}

/** A whole Terminal or Cargo Hub (the size of the Starting Airport's): buildable anywhere, any time, no Unlockable. */
export const MAIN_BUILDING = { terminal: { w: 10, h: 4 }, cargoHub: { w: 7, h: 4 } } as const;

/** A whole Terminal or Cargo Hub rather than a wing (wings are smaller). */
export const isMainBuilding = (s: Structure) =>
  (s.kind === 'terminal' || s.kind === 'cargoHub') && s.w * s.h >= MAIN_BUILDING[s.kind].w * MAIN_BUILDING[s.kind].h;

/** The Unlockable a new structure needs, if any. */
export function unlockNeeded(s: Structure): UnlockableId | null {
  if (isMainBuilding(s)) return null;
  if (s.kind === 'supportBuilding') return s.role;
  return null;
}

export function newBuilding(_session: BuildSession, at: Tile, role: SupportRole): SupportBuilding {
  return { kind: 'supportBuilding', role, x: at.x, y: at.y, ...BUILD_COSTS.supportBuildingSize };
}

export const ROLE_NAME: Record<SupportRole, string> = {
  rampAgentStation: 'Ramp Agent Station',
  adminOffice: 'Admin Office',
  airlineOffice: 'Airline Office',
  fireRescueStation: 'Fire & Rescue Station',
  fuelFarm: 'Fuel farm',
  deIcingPad: 'De-icing pad',
};

/** The price of building it. */
function basePrice(s: Structure): number {
  switch (s.kind) {
    case 'taxiway':
      return s.w * s.h * BUILD_COSTS.taxiwayPerTile;
    case 'stand':
      return BUILD_COSTS.stand[s.size];
    case 'holdingBay':
      return BUILD_COSTS.holdingBay[s.size];
    case 'runway':
      return s.surface === 'grass' ? BUILD_COSTS.grassStrip : BUILD_COSTS.runway[s.length];
    case 'supportBuilding':
      return BUILD_COSTS.supportBuilding[s.role];
    case 'terminal':
    case 'cargoHub':
      return s.w * s.h * BUILD_COSTS.wingPerTile;
    default:
      return 0;
  }
}

function describe(s: Structure): string {
  switch (s.kind) {
    case 'taxiway':
      return `Taxiway, ${s.w * s.h} tiles`;
    case 'stand':
      return `${SIZE_NAME[s.size]} Stand ${s.id} (${s.serves === 'terminal' ? 'Terminal' : 'Cargo Hub'})`;
    case 'holdingBay':
      return `${SIZE_NAME[s.size]} Holding Bay ${s.id}`;
    case 'runway':
      return `${s.surface === 'grass' ? 'Grass strip' : `${LENGTH_NAME[s.length]} Runway`} (${s.w >= s.h ? '09-27' : '18-36'})`;
    case 'supportBuilding':
      return ROLE_NAME[s.role];
    case 'terminal':
      return `Terminal wing, ${s.w * s.h} tiles`;
    case 'cargoHub':
      return `Cargo Hub wing, ${s.w * s.h} tiles`;
    case 'atcTower':
      return 'ATC Tower';
  }
}

/**
 * Price of a new structure on `layout`: fixed, however many of the same are already built; a Taxiway pays only for
 * its tiles that are not Taxiway yet.
 */
export function priceOf(layout: AirportLayout, s: Structure): number {
  if (s.kind === 'taxiway') return newTaxiwayTiles(layout, s) * BUILD_COSTS.taxiwayPerTile;
  return Math.round(basePrice(s));
}

/** Structures are matched by value, so they survive merges and rebuilt layouts. */
export const sameStructure = (a: Structure, b: Structure) => JSON.stringify(a) === JSON.stringify(b);
const without = (layout: AirportLayout, ...gone: Structure[]) =>
  createLayout(
    layout.width,
    layout.height,
    layout.structures.filter((o) => !gone.some((g) => sameStructure(o, g))),
  );

/** Stands attached to a Terminal or Cargo Hub building (they move with it). */
export function attachedStands(layout: AirportLayout, b: Structure): Stand[] {
  if (b.kind !== 'terminal' && b.kind !== 'cargoHub') return [];
  return layout.stands.filter((st) => st.serves === b.kind && sharesEdge(b, st));
}

/** Collinear, touching Taxiways (or same-height building wings) become one structure. */
function mergeInto(structures: Structure[], s: Structure): Structure[] {
  if (s.kind !== 'taxiway' && s.kind !== 'terminal' && s.kind !== 'cargoHub') return [...structures, s];
  let merged: Structure = s;
  let rest = structures;
  for (;;) {
    const m = merged;
    const partner = rest.find(
      (o) =>
        o.kind === m.kind &&
        ((o.y === m.y && o.h === m.h && o.x <= m.x + m.w && m.x <= o.x + o.w) ||
          (m.kind === 'taxiway' && o.x === m.x && o.w === m.w && o.y <= m.y + m.h && m.y <= o.y + o.h)),
    );
    if (!partner) break;
    const x = Math.min(m.x, partner.x);
    const y = Math.min(m.y, partner.y);
    merged = {
      ...m,
      x,
      y,
      w: Math.max(m.x + m.w, partner.x + partner.w) - x,
      h: Math.max(m.y + m.h, partner.y + partner.h) - y,
    } as Structure;
    rest = rest.filter((o) => o !== partner);
  }
  return [...rest, merged];
}

/** Where a structure may stand on `layout` (shared by new placements, Moves and lengthening). */
function siteChecks(session: BuildSession, layout: AirportLayout, s: Structure, isNew = true): Check[] {
  const items: Check[] = [];
  const clearOfAll = !layout.structures.some((o) => overlaps(o, s));
  switch (s.kind) {
    case 'taxiway':
      // may stand alone: it only carries traffic once it joins the network
      if (!connectsAtAnEnd(layout, s))
        items.push({
          label: 'Not joined to a Taxiway or Runway yet: no aircraft can use it until it is',
          ok: true,
          warn: true,
        });
      items.push({ label: 'Crosses no Runway', ok: !layout.runways.some((r) => overlaps(r, s)) });
      items.push({
        label: 'Clear of buildings and Stands',
        ok: !layout.structures.some((o) => o.kind !== 'taxiway' && o.kind !== 'runway' && overlaps(o, s)),
      });
      break;
    case 'stand':
    case 'holdingBay': {
      items.push({ label: 'Clear of other structures', ok: clearOfAll });
      // may be planned ahead of its Taxiway: it is only used once a Taxiway runs past its open side
      if (!isTaxiwayAt(layout, spotEntry(s)) && !otherFacings(layout, s).length) {
        items.push({ label: 'No Taxiway in front yet: unused until one runs past it', ok: true, warn: true });
      }
      if (s.kind === 'stand') {
        // anywhere: away from its building it only turns aircraft round slower
        const gap = standGap(layout, s);
        const building = s.serves === 'terminal' ? 'Terminal' : 'Cargo Hub';
        items.push(
          gap === 0
            ? { label: `Attached to the ${building}: full-speed Turnaround`, ok: true }
            : { label: standDistanceLabel(layout, s), ok: true, warn: true },
        );
      }
      break;
    }
    case 'terminal':
    case 'cargoHub': {
      items.push({ label: 'Clear of other structures', ok: clearOfAll });
      const touches = (b: TileRect) =>
        ((b.x + b.w === s.x || s.x + s.w === b.x) && s.y < b.y + b.h && b.y < s.y + s.h) ||
        ((b.y + b.h === s.y || s.y + s.h === b.y) && s.x < b.x + b.w && b.x < s.x + s.w);
      // a whole Terminal or Cargo Hub, or a wing, stands where it likes; a wing alone is a small building of its own
      const freeStanding =
        isMainBuilding(s) || layout.structures.some((b) => b.kind === s.kind && b !== s && touches(b));
      if (isNew && !freeStanding)
        items.push({
          label: `Stands alone: a small ${s.kind === 'terminal' ? 'Terminal' : 'Cargo Hub'} of its own`,
          ok: true,
          warn: true,
        });
      break;
    }
    default:
      items.push({ label: 'Clear of other structures', ok: clearOfAll });
  }
  // nothing past a Runway's ends (4 / 8 / 12 tiles by its length), and a new Runway needs its own ends clear
  items.push({
    label: 'Clear of the Runway ends',
    ok: !layout.runways.some((r) => r !== s && runwayEndZones(r).some((z) => overlaps(z, s))),
  });
  if (s.kind === 'runway')
    items.push({
      label: `Nothing built past its ends (${RUNWAY_END_CLEAR_TILES[s.length]} tiles)`,
      ok: !layout.structures.some((o) => o !== s && runwayEndZones(s).some((z) => overlaps(z, o))),
    });
  items.push({ label: 'Inside owned land', ok: tilesOf(s).every((t) => ownsTile(session, t)) });
  return items;
}

/** Overnight aircraft still fit on the remaining Stands. */
function overnightFits(run: RunState, layout: AirportLayout): boolean {
  const free = new Set(layout.stands.map((s) => s.id));
  const aircraft = [...run.overnight].sort(
    (a, b) => sizeRank(AIRCRAFT_TYPES[b.type].size) - sizeRank(AIRCRAFT_TYPES[a.type].size),
  );
  for (const f of aircraft) {
    const t = AIRCRAFT_TYPES[f.type];
    const serves = t.purpose === 'passenger' ? 'terminal' : 'cargoHub';
    const stand = layout.stands
      .filter((s) => free.has(s.id) && s.serves === serves && sizeRank(s.size) >= sizeRank(t.size))
      .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))[0];
    if (!stand) return false;
    free.delete(stand.id);
  }
  return true;
}

const adjacentPlot = (plots: readonly LandPlot[], p: LandPlot) =>
  plots.some((o) => Math.abs(o.px - p.px) + Math.abs(o.py - p.py) === 1);

/** Fails a change that would leave no Runway aircraft can use (with Taxiway connectors) where there was one. */
function keepsUsableRunway(before: AirportLayout, after: AirportLayout): Check[] {
  if (!after.runways.length || !usableRunwaysOf(before).length) return [];
  return [{ label: 'Leaves a Runway aircraft can use', ok: usableRunwaysOf(after).length > 0 }];
}

/** Checks a change against the session (with everything already pending), with its cost and Upkeep. */
export function checkChange(session: BuildSession, change: Change): PlacementCheck {
  const run = session.base;
  const layout = session.layout;
  let items: Check[] = [];
  let cost = 0;
  let upkeepCost = 0;
  let label = '';
  switch (change.kind) {
    case 'add': {
      const s = change.structure;
      items = siteChecks(session, layout, s);
      const needs = unlockNeeded(s);
      if (needs && !run.modifiers.unlocks.includes(needs))
        items.unshift({ label: `🔒 Needs Unlockable: ${unlockableName(needs)}`, ok: false });
      cost = Math.round(priceOf(layout, s) * (s.kind === 'taxiway' ? run.modifiers.taxiwayCostFactor : 1));
      upkeepCost = s.kind === 'taxiway' ? newTaxiwayTiles(layout, s) * UPKEEP.taxiwayPerTile : structureUpkeep(s);
      label = isMainBuilding(s)
        ? `${s.kind === 'terminal' ? 'Terminal' : 'Cargo Hub'}, ${s.w * s.h} tiles`
        : describe(s);
      break;
    }
    case 'move': {
      label = `Move ${describe(change.from).replace(/ wing, \d+ tiles/, '')}`;
      const stands = attachedStands(layout, change.from);
      const dx = change.to.x - change.from.x;
      const dy = change.to.y - change.from.y;
      const rest = without(layout, change.from, ...stands);
      items = siteChecks(session, rest, change.to, false);
      const movedStands = stands.map((st) => ({ ...st, x: st.x + dx, y: st.y + dy }));
      const withBuilding = createLayout(rest.width, rest.height, [...rest.structures, change.to, ...movedStands]);
      if (movedStands.length) {
        items.push({
          label: 'Its Stands stay clear',
          ok: movedStands.every((st) => !rest.structures.some((o) => overlaps(o, st))),
        });
        items.push({
          label: 'Its Stands keep Taxiway access',
          ok: movedStands.every((st) => isTaxiwayAt(withBuilding, spotEntry(st))),
        });
      }
      items.push(...keepsUsableRunway(layout, withBuilding));
      break;
    }
    case 'replace': {
      const { from, to } = change;
      label =
        from.kind === 'runway' && to.kind === 'runway'
          ? `Lengthen Runway to ${LENGTH_NAME[to.length]}`
          : `Change ${describe(from)}`;
      items = siteChecks(session, without(layout, from), to);
      // a Grass strip stays Short (Small aircraft only): for more length, build a paved Runway
      if (from.kind === 'runway' && from.surface === 'grass')
        items.unshift({ label: 'Grass strips can’t be lengthened: build a paved Runway', ok: false });
      cost = Math.max(0, basePrice(to) - basePrice(from));
      upkeepCost = structureUpkeep(to) - structureUpkeep(from);
      break;
    }
    case 'remove': {
      const s = change.structure;
      const after = without(layout, s);
      label = `Demolish ${describe(s)}`;
      // 100% back: what building it again costs (with the Cheaper Taxiways Boost, the discounted price)
      const factor = s.kind === 'taxiway' ? run.modifiers.taxiwayCostFactor : 1;
      cost = -Math.round(priceOf(after, s) * factor * BUILD_COSTS.refundShare);
      upkeepCost = s.kind === 'taxiway' ? -newTaxiwayTiles(after, s) * UPKEEP.taxiwayPerTile : -structureUpkeep(s);
      if (s.kind === 'runway') items.push({ label: 'Not the last Runway', ok: after.runways.length > 0 });
      // a Runway without Taxiway connectors can't be used: keep at least one that can (also when a connector goes)
      items.push(...keepsUsableRunway(layout, after));
      if (s.kind === 'atcTower') items.push({ label: 'Not the ATC Tower', ok: false });
      if (s.kind === 'terminal' || s.kind === 'cargoHub') {
        // Stands attached to it would be left standing alone: move or demolish them first
        items.push({ label: 'No Stands attached', ok: attachedStands(layout, s).length === 0 });
      }
      if (s.kind === 'stand') items.push({ label: 'Not in use by an aircraft', ok: overnightFits(run, after) });
      break;
    }
    case 'buyPlot': {
      const { plot } = change;
      label = `Land Plot ${plot.px + 1}-${plot.py + 1}`;
      cost = nextPlotPrice(session);
      const inWorld =
        plot.px * WORLD.plotW >= WORLD.x0 &&
        plot.py * WORLD.plotH >= WORLD.y0 &&
        (plot.px + 1) * WORLD.plotW <= WORLD.x0 + WORLD.width &&
        (plot.py + 1) * WORLD.plotH <= WORLD.y0 + WORLD.height;
      items.push({ label: 'Not owned yet', ok: !session.ownedPlots.some((o) => o.px === plot.px && o.py === plot.py) });
      items.push({ label: 'Borders owned land', ok: inWorld && adjacentPlot(session.ownedPlots, plot) });
      break;
    }
  }
  // the money once the pending changes are built: refunds among them may already have paid off the Debt
  const left = run.money - pendingTotal(session).cost;
  if (cost > 0) {
    if (run.inDebt && left < 0) items.push({ label: 'Not in Debt', ok: false });
    items.push({ label: 'Affordable', ok: left >= cost });
  } // a refund or a free change (Move, a free Land Grant plot) never makes the money worse: allowed in Debt too
  return { ok: items.every((c) => c.ok), items, cost, upkeep: upkeepCost, label };
}

/** Same as checkChange for a new structure (kept for the placement ghost). */
export function placementChecks(session: BuildSession, s: Structure): PlacementCheck {
  return checkChange(session, { kind: 'add', structure: s });
}

/** Adds a valid change to the pending list; throws with the failed checks otherwise. */
export function applyChange(session: BuildSession, change: Change): BuildSession {
  const check = checkChange(session, change);
  if (!check.ok)
    throw new Error(
      check.items
        .filter((c) => !c.ok)
        .map((c) => c.label)
        .join(', '),
    );
  return withPending(session, [
    ...session.pending,
    { ...change, label: check.label, cost: check.cost, upkeep: check.upkeep },
  ]);
}

export function addPending(session: BuildSession, s: Structure): BuildSession {
  return applyChange(session, { kind: 'add', structure: s });
}

export function undoPending(session: BuildSession): BuildSession {
  return withPending(session, session.pending.slice(0, -1));
}

function withPending(session: BuildSession, pending: readonly PendingChange[]): BuildSession {
  const base = session.base.layout;
  let structures: Structure[] = [...base.structures];
  let plots: LandPlot[] = [...session.base.ownedPlots];
  for (const p of pending) {
    switch (p.kind) {
      case 'add':
        structures = mergeInto(structures, p.structure);
        break;
      case 'remove':
        structures = structures.filter((s) => !sameStructure(s, p.structure));
        break;
      case 'move': {
        const layout = createLayout(base.width, base.height, structures);
        const stands = attachedStands(layout, p.from);
        const dx = p.to.x - p.from.x;
        const dy = p.to.y - p.from.y;
        structures = structures.map((s) =>
          sameStructure(s, p.from)
            ? p.to
            : stands.some((st) => sameStructure(st, s))
              ? ({ ...s, x: s.x + dx, y: s.y + dy } as Structure)
              : s,
        );
        break;
      }
      case 'replace':
        structures = structures.map((s) => (sameStructure(s, p.from) ? p.to : s));
        break;
      case 'buyPlot':
        plots = [...plots, p.plot];
        break;
    }
  }
  return { ...session, pending, layout: createLayout(base.width, base.height, structures), ownedPlots: plots };
}

export function pendingTotal(session: BuildSession): { cost: number; upkeep: number } {
  return session.pending.reduce((t, p) => ({ cost: t.cost + p.cost, upkeep: t.upkeep + p.upkeep }), {
    cost: 0,
    upkeep: 0,
  });
}

/** Pays for and applies every pending change. */
export function confirmBuild(session: BuildSession): RunState {
  const run = session.base;
  const { cost } = pendingTotal(session);
  if (cost > 0 && run.money < cost) throw new Error(run.inDebt ? 'In Debt: pay it off first' : 'Not enough Money');
  // Upkeep follows from the layout, so it changes with it.
  return {
    ...run,
    layout: faceSpots(session.layout),
    ownedPlots: session.ownedPlots,
    money: run.money - cost,
    // a refund (demolishing) can pay off the Debt at once
    inDebt: run.money - cost < 0,
    ...(run.freePlots
      ? { freePlots: Math.max(0, run.freePlots - (session.ownedPlots.length - run.ownedPlots.length)) }
      : {}),
    stats: { ...run.stats, spending: run.stats.spending + Math.max(0, cost) },
  };
}

/** The structure drawn on top at a tile (buildings over Stands over Runways over Taxiways). */
export function structureAt(layout: AirportLayout, t: Tile): Structure | undefined {
  const rank: Record<Structure['kind'], number> = {
    atcTower: 0,
    supportBuilding: 0,
    terminal: 1,
    cargoHub: 1,
    stand: 2,
    holdingBay: 2,
    runway: 3,
    taxiway: 4,
  };
  return layout.structures
    .filter((s) => t.x >= s.x && t.x < s.x + s.w && t.y >= s.y && t.y < s.y + s.h)
    .sort((a, b) => rank[a.kind] - rank[b.kind])[0];
}

/**
 * The same Runway one length class longer, or null when already Long. It grows at its `end` (east or south, the
 * default) or at its `start` (west or north), keeping the other end where it is.
 */
export function lengthened(r: Runway, side: 'start' | 'end' = 'end'): Runway | null {
  const next: RunwayLength | undefined = r.length === 'short' ? 'medium' : r.length === 'medium' ? 'long' : undefined;
  if (!next) return null;
  const tiles = BUILD_COSTS.runwayTiles[next];
  if (r.w >= r.h) return { ...r, x: side === 'start' ? r.x + r.w - tiles : r.x, w: tiles, length: next };
  return { ...r, y: side === 'start' ? r.y + r.h - tiles : r.y, h: tiles, length: next };
}

/** Plot price for the next purchase in this session. */
export function nextPlotPrice(session: BuildSession): number {
  // a Land Grant makes the next plots free
  if (session.ownedPlots.length - session.base.ownedPlots.length < (session.base.freePlots ?? 0)) return 0;
  const bought = session.ownedPlots.length - session.base.startingPlots;
  return Math.round(
    BUILD_COSTS.plotBase * (BUILD_COSTS.plotGrowth ? bought + 1 : 1) * session.base.modifiers.landCostFactor,
  );
}

/**
 * Fix-it: where a new Stand of this size and building would do most good, for the ghost Build Mode opens with.
 * Every spot on owned land with a Taxiway in front that passes the placement checks is a candidate; the best has no
 * warnings, is closest to its building (attached first, so the fastest Turnaround) and then closest to the building's
 * middle. Null when no spot fits.
 */
export function suggestStand(session: BuildSession, size: SizeClass, serves: Stand['serves']): Stand | null {
  const layout = session.layout;
  const buildings = layout.structures.filter((s) => s.kind === serves);
  const centre = (r: TileRect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const distance = (r: TileRect) =>
    Math.min(
      Infinity,
      ...buildings.map((b) => Math.abs(centre(b).x - centre(r).x) + Math.abs(centre(b).y - centre(r).y)),
    );
  let best: { stand: Stand; score: number } | null = null;
  const seen = new Set<string>();
  for (const plot of session.ownedPlots) {
    for (let y = plot.py * WORLD.plotH; y < (plot.py + 1) * WORLD.plotH; y++) {
      for (let x = plot.px * WORLD.plotW; x < (plot.px + 1) * WORLD.plotW; x++) {
        const stand = newStand(session, { x, y }, size, serves);
        const key = `${stand.x},${stand.y},${stand.facing}`;
        if (seen.has(key) || !isTaxiwayAt(layout, spotEntry(stand))) continue;
        seen.add(key);
        const gap = standGap(layout, stand);
        const score = (Number.isFinite(gap) ? gap : 99) * 1_000 + distance(stand);
        if (best && score >= best.score) continue;
        const check = checkChange(session, { kind: 'add', structure: stand });
        if (!check.ok) continue;
        const total = score + (check.items.some((i) => i.warn) ? 100_000 : 0);
        if (!best || total < best.score) best = { stand, score: total };
      }
    }
  }
  return best?.stand ?? null;
}
