/**
 * Local saves: the Run (saved at the start of each Plan Mode) and, separately, meta-progression.
 * Saves are versioned JSON; anything incompatible or broken is discarded, and storage errors never throw.
 */
import { AIRCRAFT_TYPES } from './aircraft';
import { CONTRACTS } from './contracts';
import { createLayout } from './layout';
import type { RunState } from './run';
import { BOOST_COST_PER_LEVEL, BOOSTS, emptyMeta, type MetaState } from './meta';

export const SAVE_VERSION = 4; // 4: square Land Plots and the new starting airport
/** Meta-progression has its own version so Run format changes don't wipe Air Miles. */
export const META_VERSION = 2;
export const KEYS = { run: 'aab.run', meta: 'aab.meta', options: 'aab.options' } as const;

/** The part of localStorage the game uses (so tests can pass a fake). */
export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function memoryStore(): KeyValueStore {
  const data = new Map<string, string>();
  return { get: (k) => data.get(k) ?? null, set: (k, v) => void data.set(k, v), remove: (k) => void data.delete(k) };
}

/** Wraps window.localStorage (or nothing, when it isn't available). */
export function browserStore(): KeyValueStore {
  const ls = (): Storage | null => {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
      return null;
    }
  };
  return {
    get: (k) => ls()?.getItem(k) ?? null,
    set: (k, v) => ls()?.setItem(k, v),
    remove: (k) => ls()?.removeItem(k),
  };
}

export type LoadResult<T> = { kind: 'none' } | { kind: 'discarded'; reason: string } | ({ kind: 'run' } & { run: T });

/** The version of what is stored under `key` (null: nothing, or unreadable). */
function storedVersion(store: KeyValueStore, key: string): number | null {
  try {
    const text = store.get(key);
    const v = text === null ? null : (JSON.parse(text) as { version?: unknown }).version;
    return typeof v === 'number' ? v : null;
  } catch {
    return null;
  }
}

/**
 * Writes a versioned JSON value; returns false when storage fails. A save from a newer version of the game (another
 * tab already updated, or this one rolled back) is never overwritten.
 */
export function writeSave(store: KeyValueStore, key: string, data: unknown, version = SAVE_VERSION): boolean {
  const stored = storedVersion(store, key);
  if (stored !== null && stored > version) return false;
  try {
    store.set(key, JSON.stringify({ version, data }));
    return true;
  } catch {
    return false;
  }
}

/** Reads a versioned JSON value; discards (and removes) anything incompatible. */
export function readSave(
  store: KeyValueStore,
  key: string,
  version = SAVE_VERSION,
): { kind: 'none' } | { kind: 'discarded'; reason: string } | { kind: 'ok'; data: unknown } {
  let text: string | null;
  try {
    text = store.get(key);
  } catch {
    return { kind: 'none' };
  }
  if (text === null) return { kind: 'none' };
  const discard = (reason: string) => {
    try {
      store.remove(key);
    } catch {
      // ignore: storage is unavailable
    }
    return { kind: 'discarded' as const, reason };
  };
  try {
    const parsed = JSON.parse(text) as { version?: unknown; data?: unknown; run?: unknown };
    // a newer game's save stays where it is, for that game (this one just can't read it)
    if (typeof parsed.version === 'number' && parsed.version > version)
      return {
        kind: 'discarded',
        reason: 'The saved game is from a newer version of the game; reload the page to play it.',
      };
    if (parsed.version !== version)
      return discard(`The saved game is from another version (${String(parsed.version)}) and was discarded.`);
    return { kind: 'ok', data: parsed.data };
  } catch {
    return discard('The saved game was damaged and was discarded.');
  }
}

export function saveRun(store: KeyValueStore, run: RunState): boolean {
  return writeSave(store, KEYS.run, run);
}

export function loadRun(store: KeyValueStore): LoadResult<RunState> {
  const r = readSave(store, KEYS.run);
  if (r.kind !== 'ok') return r;
  const damaged = (): LoadResult<RunState> => {
    clearRun(store);
    return { kind: 'discarded', reason: 'The saved game was damaged and was discarded.' };
  };
  const raw = r.data as RunState | undefined;
  if (!isRunLike(raw)) return damaged();
  try {
    // Rebuild the layout so its Runway/Stand lists point at the same structure objects again.
    const layout = createLayout(raw.layout.width, raw.layout.height, raw.layout.structures);
    return {
      kind: 'run',
      run: { ...raw, layout, modifiers: withModifiers(raw.modifiers), stats: withStats(raw.stats) },
    };
  } catch {
    return damaged();
  }
}

const STRUCTURE_KINDS = new Set([
  'runway',
  'taxiway',
  'terminal',
  'cargoHub',
  'stand',
  'holdingBay',
  'atcTower',
  'supportBuilding',
]);
const isStructure = (s: unknown) =>
  isObject(s) && STRUCTURE_KINDS.has(s.kind as string) && ['x', 'y', 'w', 'h'].every((k) => isNumber(s[k]));
const knownContracts = (list: unknown) =>
  list === undefined ||
  list === null ||
  (Array.isArray(list) && list.every((c) => isObject(c) && CONTRACTS.some((d) => d.id === c.id) && isNumber(c.tier)));

/** Modifiers from an older save: a factor it doesn't have yet is neutral. */
function withModifiers(m: RunState['modifiers']): RunState['modifiers'] {
  const n = (v: unknown, fallback: number) => (isNumber(v) ? v : fallback);
  return {
    ...m,
    feeFactor: n(m.feeFactor, 1),
    upkeepFactor: n(m.upkeepFactor, 1),
    fuelBonusMinutes: n(m.fuelBonusMinutes, 0),
    cooldownFactor: n(m.cooldownFactor, 1),
    turnaroundFactor: n(m.turnaroundFactor, 1),
    taxiwayCostFactor: n(m.taxiwayCostFactor, 1),
    landCostFactor: n(m.landCostFactor, 1),
    blockageFactor: n(m.blockageFactor, 1),
  };
}

/** Run totals from an older save: a count it doesn't have yet starts at 0. */
function withStats(st: RunState['stats']): RunState['stats'] {
  const n = (v: unknown) => (isNumber(v) ? v : 0);
  return {
    ...st,
    daysSurvived: n(st.daysSurvived),
    movements: n(st.movements),
    fees: n(st.fees),
    spending: n(st.spending),
    crashes: n(st.crashes),
    diversions: n(st.diversions),
    largeLandings: n(st.largeLandings),
    ...(st.bonusScore === undefined ? {} : { bonusScore: n(st.bonusScore) }),
  };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Whether a saved Run has everything the game reads from it (a half-written or edited save may not). */
function isRunLike(raw: unknown): raw is RunState {
  if (!isObject(raw) || !isObject(raw.layout)) return false;
  const { layout, modifiers } = raw;
  return (
    isNumber(layout.width) &&
    isNumber(layout.height) &&
    Array.isArray(layout.structures) &&
    layout.structures.every(isStructure) &&
    Array.isArray(raw.overnight) &&
    raw.overnight.every((f) => isObject(f) && (f.type as string) in AIRCRAFT_TYPES) &&
    knownContracts(raw.contracts) &&
    knownContracts(raw.contractOffer) &&
    (raw.airportName === undefined || typeof raw.airportName === 'string') &&
    ['seed', 'dayIndex', 'week', 'weekday', 'money', 'fireRescueLevel'].every((k) => isNumber(raw[k])) &&
    ['ownedPlots', 'history', 'overnight'].every((k) => Array.isArray(raw[k])) &&
    isObject(raw.stats) &&
    isObject(raw.towerModules) &&
    isObject(modifiers) &&
    Array.isArray(modifiers.unlocks) &&
    typeof raw.status === 'string'
  );
}

export function clearRun(store: KeyValueStore): void {
  try {
    store.remove(KEYS.run);
  } catch {
    // ignore: storage is unavailable
  }
}

/** Meta-progression is saved separately and always. */
export function saveMeta(store: KeyValueStore, meta: MetaState): boolean {
  return writeSave(store, KEYS.meta, meta, META_VERSION);
}

/** Meta-progression as saved; a field that is missing or of the wrong type starts empty, so the game always loads. */
export function loadMeta(store: KeyValueStore): MetaState {
  const r = readSave(store, KEYS.meta, META_VERSION);
  if (r.kind !== 'ok' || !isObject(r.data)) return emptyMeta();
  const d = r.data;
  const numbers = (v: unknown): Record<string, number> =>
    isObject(v) ? (Object.fromEntries(Object.entries(v).filter(([, n]) => isNumber(n))) as Record<string, number>) : {};
  const lifetime = isObject(d.lifetime) && isNumber(d.lifetime.runs) ? { runs: d.lifetime.runs } : { runs: 0 };
  return refundRetiredBoosts({
    airMiles: isNumber(d.airMiles) ? d.airMiles : 0,
    unlocks: Array.isArray(d.unlocks) ? (d.unlocks.filter((u) => typeof u === 'string') as MetaState['unlocks']) : [],
    boosts: boostLevels(d.boosts),
    lifetime,
    credited: numbers(d.credited),
  });
}

/**
 * Saved Boost levels as whole numbers from 0 to the Boost's top level (a retired one up to its old top, 5), so an
 * edited save can't make a factor negative or a refund run on forever.
 */
function boostLevels(v: unknown): MetaState['boosts'] {
  if (!isObject(v)) return {};
  const out: Record<string, number> = {};
  for (const [id, level] of Object.entries(v)) {
    if (!isNumber(level)) continue;
    const max = BOOSTS.find((b) => b.id === id)?.maxLevel ?? (RETIRED_BOOSTS.includes(id) ? 5 : 0);
    const clamped = Math.min(max, Math.max(0, Math.floor(level)));
    if (clamped > 0) out[id] = clamped;
  }
  return out as MetaState['boosts'];
}

/** Boosts the game no longer has (Lower Crash Fines went with the fines): their Air Miles come back. */
const RETIRED_BOOSTS = ['lowerCrashFines'];

/**
 * Unlockables the game no longer has, with what they cost: a second Terminal, Grass strips and wings are always
 * buildable, and every Stand may now stand away from its building (Remote Stands).
 */
const RETIRED_UNLOCKS: Record<string, number> = {
  secondTerminal: 1_500,
  grassStrip: 300,
  terminalWing: 400,
  cargoWing: 400,
  remoteStands: 300,
};

function refundRetiredBoosts(meta: MetaState): MetaState {
  const boosts: Record<string, number> = { ...meta.boosts };
  let airMiles = meta.airMiles;
  const unlocks = meta.unlocks.filter((u) => {
    const refund = RETIRED_UNLOCKS[u];
    if (refund !== undefined) airMiles += refund;
    return refund === undefined;
  });
  for (const id of RETIRED_BOOSTS) {
    const level = boosts[id] ?? 0;
    for (let l = 1; l <= level; l++) airMiles += BOOST_COST_PER_LEVEL * l;
    delete boosts[id];
  }
  return { ...meta, airMiles, unlocks, boosts: boosts as MetaState['boosts'] };
}

/** Player options, kept between sessions. */
export interface Options {
  /** Speed a Live Day starts at. */
  readonly defaultSpeed: 1 | 2 | 4 | 8;
  /** Drop to 1× while aircraft land or take off. */
  readonly autoSlow: boolean;
  /** Pause with an info pop-up on Incidents, Crashes and Diversions. */
  readonly eventPopups: boolean;
  /** Highlights: a fast Day slows down for a moment and points the camera at what matters (unset: on). */
  readonly highlights?: boolean;
  /** Congestion overlay: the map glows where aircraft stand waiting (unset: on). */
  readonly congestionOverlay?: boolean;
  /** Radar view: at 4× and 8× moving aircraft are markers with trails instead of 3D models (unset: on). */
  readonly radarView?: boolean;
  /** Steady instead of flashing aircraft lights; unset follows the system's reduced-motion setting. */
  readonly reduceMotion?: boolean;
  /** Keep the Live Day running while the game's tab is hidden (otherwise it pauses). */
  readonly runInBackground?: boolean;
  /** Background music: "off", "random" or a song id. */
  readonly music?: string;
  /** Music volume, 0–100. */
  readonly musicVolume?: number;
  /** The look of the menus and panels: dark (default) or light ("tower by day"). The 3D view keeps its own light. */
  readonly theme?: 'dark' | 'light';
}

/** Whether to reduce motion: the Player's choice, else the system setting. */
export function reduceMotion(options: Options): boolean {
  if (options.reduceMotion !== undefined) return options.reduceMotion;
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const DEFAULT_OPTIONS: Options = {
  defaultSpeed: 1,
  autoSlow: true,
  eventPopups: false,
  music: 'random',
  musicVolume: 40,
};

/** The saved Options; a value the game can't use (an unknown speed, a volume out of range) falls back to its default. */
export function loadOptions(store: KeyValueStore): Options {
  const r = readSave(store, KEYS.options, 1);
  if (r.kind !== 'ok' || !isObject(r.data)) return DEFAULT_OPTIONS;
  const d = r.data as Partial<Record<keyof Options, unknown>>;
  const options: Record<string, unknown> = { ...DEFAULT_OPTIONS };
  for (const key of [
    'autoSlow',
    'eventPopups',
    'highlights',
    'congestionOverlay',
    'radarView',
    'reduceMotion',
    'runInBackground',
  ] as const)
    if (typeof d[key] === 'boolean') options[key] = d[key];
  if ([1, 2, 4, 8].includes(d.defaultSpeed as number)) options.defaultSpeed = d.defaultSpeed;
  if (typeof d.music === 'string') options.music = d.music;
  if (isNumber(d.musicVolume)) options.musicVolume = Math.min(100, Math.max(0, d.musicVolume));
  if (d.theme === 'dark' || d.theme === 'light') options.theme = d.theme;
  return options as unknown as Options;
}

export function saveOptions(store: KeyValueStore, options: Options): boolean {
  return writeSave(store, KEYS.options, options, 1);
}

/** Wipes Air Miles, Unlockables, Boosts and the saved Run. */
export function resetProgress(store: KeyValueStore): void {
  for (const key of [KEYS.meta, KEYS.run]) {
    try {
      store.remove(key);
    } catch {
      // ignore: storage is unavailable
    }
  }
}
