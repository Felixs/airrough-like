/**
 * The Day's analysis: where aircraft lost time (Bottlenecks), when, and where on the map. Recorded step by step while
 * the Day plays (for the congestion overlay and the Highlights), then summed up for the Day report's "Where the Day
 * went". Pure TypeScript: the DOM and the 3D view only draw it.
 */
import { AIRCRAFT_TYPES } from './aircraft';
import { DAY_START_MINUTE, hhmm, STEP_MINUTES } from './clock';
import { runwayNames, SIZE_CLASSES, SIZE_NAME, TILE_SIZE, type SizeClass } from './layout';
import {
  HOURS,
  runwayBusy,
  waitsOf,
  type Flight,
  type SimEvent,
  type Simulation,
  type WaitCause,
  type WaitSample,
} from './simulation';
import type { Tile } from './taxi';

/** Tuning for the analysis and the Highlights. */
export const ANALYSIS = {
  /** The Day is summed up in slices of this many minutes (the report's timeline, and where a replay starts). */
  bucketMinutes: 15,
  /** The congestion overlay fades with this half-life (game minutes). */
  heatHalfLifeMinutes: 4,
  /** A Bottleneck is listed when aircraft waited at least this long for it (aircraft-minutes), or it lost Movements. */
  minListedMinutes: 15,
  /** A replay starts this many minutes before the worst slice of a Bottleneck and runs this long. */
  replayLeadMinutes: 5,
  replayMinutes: 20,
  /** Highlights: aircraft standing still close together that count as a jam, and how close. */
  jamAircraft: 3,
  jamRadiusTiles: 6,
  /** Highlights: Holding stack sizes that are called out as they are reached. */
  holdingSteps: [4, 8, 12, 16, 24],
  /** Highlights: aircraft waiting for one kind of Stand that is called out. */
  standsWaiting: 3,
  /** Highlights: the same kind of build-up is called out again only after this many game minutes. */
  repeatMinutes: 45,
} as const;

export const WAIT_CAUSES: readonly WaitCause[] = ['stands', 'runway', 'closed', 'taxiway', 'incident'];

/** Something worth seeing while the Day plays fast: the Highlights slow down for it and point the camera at it. */
export interface Moment {
  readonly minute: number;
  readonly kind:
    | 'crash'
    | 'incident'
    | 'taxiIncident'
    | 'goAround'
    | 'mayday'
    | 'diversion'
    | 'jam'
    | 'holding'
    | 'stands';
  /** One line, e.g. "Taxiway jam: 4 aircraft stuck". */
  readonly text: string;
  readonly severity: 'info' | 'warn' | 'danger';
  /** Where to look, in tiles (fractional); none for something in the air. */
  readonly focus: { readonly x: number; readonly y: number } | null;
  readonly flightId?: string;
}

/** The running record of a Day, filled in step by step. */
export interface DayTally {
  /** Aircraft-minutes waited per cause, per slice of the Day (from 05:00). */
  readonly buckets: Array<Record<WaitCause, number>>;
  /** Most aircraft in Holding at once, per slice. */
  readonly holdingPeak: number[];
  /** Movements (landings and takeoffs) per slice. */
  readonly movements: number[];
  /** Aircraft-minutes waited for a kind of Stand ("terminal:medium"), per slice. */
  readonly standGroups: Map<string, number[]>;
  /** Aircraft-minutes waited for (`runway`) or in front of a closed (`closed`) Runway, by Runway index, per slice. */
  readonly runwayWait: Map<number, number[]>;
  readonly closedWait: Map<number, number[]>;
  /** Per slice: aircraft-minutes stood still on each tile ("x,y") on the Taxiways, by cause. */
  readonly tiles: Array<{ taxiway: Map<string, number>; incident: Map<string, number> }>;
  /** Aircraft-minutes each flight waited, by cause. */
  readonly flights: Map<string, Record<WaitCause, number>>;
  /** Minutes each Runway was busy with a Movement (Runway Separation included), and minutes counted. */
  readonly runwayBusy: number[];
  operatingMinutes: number;
  /** Live: congestion per tile ("x,y"), fading; for the map overlay. */
  readonly heat: Map<string, number>;
  /** Live: what is waiting right now. */
  now: { holding: number; samples: readonly WaitSample[] };
  /** Highlights found so far, oldest first. */
  readonly moments: Moment[];
  /** When each kind of build-up was last called out (key → minute), and the Holding step last reached. */
  readonly calledOut: Map<string, number>;
  holdingStep: number;
}

const zero = (): Record<WaitCause, number> => ({ stands: 0, runway: 0, closed: 0, taxiway: 0, incident: 0 });
const bucketOf = (minute: number) => Math.max(0, Math.floor((minute - DAY_START_MINUTE) / ANALYSIS.bucketMinutes));
export const bucketStart = (bucket: number) => DAY_START_MINUTE + bucket * ANALYSIS.bucketMinutes;
const tileKey = (t: Tile) => `${t.x},${t.y}`;
const parseTile = (key: string): Tile => {
  const [x, y] = key.split(',').map(Number);
  return { x: x!, y: y! };
};
const add = <K>(map: Map<K, number[]>, key: K, bucket: number, minutes: number) => {
  let row = map.get(key);
  if (!row) map.set(key, (row = []));
  row[bucket] = (row[bucket] ?? 0) + minutes;
};

export function createTally(sim: Simulation): DayTally {
  return {
    buckets: [],
    holdingPeak: [],
    movements: [],
    standGroups: new Map(),
    runwayWait: new Map(),
    closedWait: new Map(),
    tiles: [],
    flights: new Map(),
    runwayBusy: sim.layout.runways.map(() => 0),
    operatingMinutes: 0,
    heat: new Map(),
    now: { holding: 0, samples: [] },
    moments: [],
    calledOut: new Map(),
    holdingStep: 0,
  };
}

/** Records one simulation step (`prev` → `next`). */
export function tallyStep(t: DayTally, prev: Simulation, next: Simulation): void {
  const now = prev.clock.minute;
  const b = bucketOf(now);
  const samples = waitsOf(prev, next);
  const bucket = (t.buckets[b] ??= zero());
  const tiles = (t.tiles[b] ??= { taxiway: new Map(), incident: new Map() });
  // the overlay fades, then this step's standing aircraft add to it
  const fade = 0.5 ** (STEP_MINUTES / ANALYSIS.heatHalfLifeMinutes);
  for (const [k, v] of t.heat) {
    const left = v * fade;
    if (left < 0.05) t.heat.delete(k);
    else t.heat.set(k, left);
  }
  for (const s of samples) {
    bucket[s.cause] += STEP_MINUTES;
    const mine = t.flights.get(s.flightId) ?? zero();
    mine[s.cause] += STEP_MINUTES;
    t.flights.set(s.flightId, mine);
    if (s.cause === 'stands' && s.group) add(t.standGroups, s.group, b, STEP_MINUTES);
    if (s.cause === 'runway' && s.runway !== undefined) add(t.runwayWait, s.runway, b, STEP_MINUTES);
    if (s.cause === 'closed' && s.runway !== undefined) add(t.closedWait, s.runway, b, STEP_MINUTES);
    if (s.tile && (s.cause === 'taxiway' || s.cause === 'incident')) {
      const k = tileKey(s.tile);
      tiles[s.cause].set(k, (tiles[s.cause].get(k) ?? 0) + STEP_MINUTES);
    }
    if (s.tile) t.heat.set(tileKey(s.tile), (t.heat.get(tileKey(s.tile)) ?? 0) + 1);
  }
  const holding = next.flights.filter((f) => f.phase === 'holding').length;
  t.holdingPeak[b] = Math.max(t.holdingPeak[b] ?? 0, holding);
  t.movements[b] = (t.movements[b] ?? 0) + (next.movements - prev.movements);
  if (now >= HOURS.operationsStart) {
    t.operatingMinutes += STEP_MINUTES;
    next.layout.runways.forEach((_, i) => {
      if (runwayBusy(next, i, now)) t.runwayBusy[i]! += STEP_MINUTES;
    });
  }
  t.now = { holding, samples };
  findMoments(t, prev, next, samples, holding);
}

// ---------------------------------------------------------------- Highlights

const MOMENT_EVENTS: Partial<Record<SimEvent['kind'], [Moment['kind'], Moment['severity'], string]>> = {
  crash: ['crash', 'danger', 'Crash'],
  incident: ['incident', 'danger', 'Runway Incident'],
  taxiIncident: ['taxiIncident', 'warn', 'Taxiway Incident'],
  mayday: ['mayday', 'danger', 'Mayday'],
  goAround: ['goAround', 'info', 'Go-Around'],
};

const tileOfPosition = (f: Flight | undefined) =>
  f?.position ? { x: f.position.x / TILE_SIZE, y: f.position.y / TILE_SIZE } : null;

function findMoments(
  t: DayTally,
  prev: Simulation,
  next: Simulation,
  samples: readonly WaitSample[],
  holding: number,
): void {
  const now = next.clock.minute;
  const byId = new Map(next.flights.map((f) => [f.id, f]));
  const before = new Map(prev.flights.map((f) => [f.id, f]));
  const callsign = (id: string) => byId.get(id)?.callsign ?? id;
  for (const e of next.events.slice(prev.events.length)) {
    // where it is now, or (gone from the map, e.g. after a Crash) where it just was
    const f = byId.get(e.flightId)?.position ? byId.get(e.flightId) : before.get(e.flightId);
    if (e.kind === 'diversion') {
      if (e.reason === 'manual' || e.reason === 'lowFuel') continue; // the Player chose it
      t.moments.push({
        minute: e.minute,
        kind: 'diversion',
        severity: 'warn',
        focus: null,
        flightId: e.flightId,
        text: `${callsign(e.flightId)} diverted${e.reason === 'dark' ? ': no Lit Runway' : e.reason === 'curfew' ? ' at the Curfew' : ': nowhere to land'}`,
      });
      continue;
    }
    const known = MOMENT_EVENTS[e.kind];
    if (!known) continue;
    const [kind, severity, name] = known;
    const until =
      e.blockedUntil !== undefined
        ? `, ${kind === 'taxiIncident' ? 'Taxiway' : 'Runway'} closed for ${Math.round(e.blockedUntil - e.minute)} min`
        : '';
    t.moments.push({
      minute: e.minute,
      kind,
      severity,
      focus: tileOfPosition(f),
      flightId: e.flightId,
      text: `${name}: ${callsign(e.flightId)}${until}`,
    });
  }
  // Holding stack: called out each time it reaches the next step
  const steps = ANALYSIS.holdingSteps;
  const reached = steps.filter((s) => holding >= s).length;
  if (reached > t.holdingStep) {
    t.moments.push({
      minute: now,
      kind: 'holding',
      severity: holding >= 8 ? 'danger' : 'warn',
      focus: null,
      text: `Holding stack: ${holding} aircraft circling`,
    });
  }
  if (holding < (steps[0] ?? 0)) t.holdingStep = 0;
  else t.holdingStep = Math.max(t.holdingStep, reached);
  const due = (key: string) => now - (t.calledOut.get(key) ?? -Infinity) >= ANALYSIS.repeatMinutes;
  // Stands full: several aircraft waiting for the same kind of Stand
  const groups = new Map<string, number>();
  for (const s of samples) if (s.cause === 'stands' && s.group) groups.set(s.group, (groups.get(s.group) ?? 0) + 1);
  for (const [group, n] of groups) {
    if (n < ANALYSIS.standsWaiting || !due(`stands:${group}`)) continue;
    t.calledOut.set(`stands:${group}`, now);
    t.moments.push({
      minute: now,
      kind: 'stands',
      severity: 'warn',
      focus: standsCentre(next, group),
      text: `${n} aircraft waiting for ${groupName(group)}`,
    });
  }
  // Taxiway jam: aircraft standing still close together
  const still = samples.filter(
    (s) => s.tile && (s.cause === 'taxiway' || s.cause === 'incident' || s.cause === 'runway'),
  );
  for (const s of still) {
    const near = still.filter(
      (o) => Math.abs(o.tile!.x - s.tile!.x) + Math.abs(o.tile!.y - s.tile!.y) <= ANALYSIS.jamRadiusTiles,
    );
    if (near.length < ANALYSIS.jamAircraft) continue;
    const area = `jam:${Math.floor(s.tile!.x / 12)},${Math.floor(s.tile!.y / 12)}`;
    if (!due(area)) continue;
    t.calledOut.set(area, now);
    const queue = near.every((o) => o.cause === 'runway');
    t.moments.push({
      minute: now,
      kind: 'jam',
      severity: 'warn',
      focus: { x: s.tile!.x + 0.5, y: s.tile!.y + 0.5 },
      text: queue ? `Departure queue: ${near.length} aircraft lined up` : `Taxiway jam: ${near.length} aircraft stuck`,
    });
    break;
  }
}

// ---------------------------------------------------------------- the Day report

/** "terminal:medium" → "Medium Terminal Stands". */
export function groupName(group: string): string {
  const [serves, size] = group.split(':') as ['terminal' | 'cargoHub', SizeClass];
  return `${SIZE_NAME[size] ?? size} ${serves === 'cargoHub' ? 'Cargo' : 'Terminal'} Stands`;
}

function standsCentre(sim: Simulation, group: string): { x: number; y: number } | null {
  const [serves, size] = group.split(':') as ['terminal' | 'cargoHub', SizeClass];
  const fitting = sim.layout.stands.filter(
    (s) => s.serves === serves && SIZE_CLASSES.indexOf(s.size) >= SIZE_CLASSES.indexOf(size),
  );
  const exact = fitting.filter((s) => s.size === size);
  const list = exact.length ? exact : fitting;
  if (!list.length) return null;
  return {
    x: list.reduce((n, s) => n + s.x + s.w / 2, 0) / list.length,
    y: list.reduce((n, s) => n + s.y + s.h / 2, 0) / list.length,
  };
}

const runwayCentre = (sim: Simulation, i: number) => {
  const r = sim.layout.runways[i] ?? sim.layout.runways[0];
  return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null;
};

/** A stretch of the Day to replay, and where to look. */
export interface ReplayWindow {
  readonly from: number;
  readonly to: number;
  /** Where to point the camera, in tiles (fractional); null: the whole airport. */
  readonly focus: { readonly x: number; readonly y: number } | null;
  /** What to watch for, in a line. */
  readonly label: string;
}

export type BottleneckKind = WaitCause | 'lights';

/** One thing that held the airport back today. */
export interface Bottleneck {
  readonly kind: BottleneckKind;
  /** e.g. "Medium Terminal Stands full", "Runway 09-27 at capacity". */
  readonly title: string;
  /** What happened, in a line. */
  readonly detail: string;
  /** What would help. */
  readonly fix: string;
  /** Aircraft-minutes lost to it. */
  readonly waitedMinutes: number;
  /** Movements lost: two for every aircraft that diverted after waiting mostly for this. */
  readonly movementsLost: number;
  /** Its worst stretch, to replay. */
  readonly worst: ReplayWindow;
  /** For Stands full: which kind of Stand was missing (unset in older saves). */
  readonly stand?: { readonly size: SizeClass; readonly serves: 'terminal' | 'cargoHub' };
}

/** Something to mark on the Day's timeline. */
export interface TimelineMarker {
  readonly minute: number;
  readonly kind: 'crash' | 'incident' | 'taxiIncident' | 'mayday' | 'diversion';
  /** e.g. "Taxiway Incident: EW 231". */
  readonly text: string;
}

export interface DayAnalysis {
  /** Worst first. */
  readonly bottlenecks: readonly Bottleneck[];
  /** Movements per slice of the Day (from 05:00, ANALYSIS.bucketMinutes long). */
  readonly movements: readonly number[];
  /** Crashes, Incidents, Maydays and Diversions (the Player's own excepted), in time order. */
  readonly markers: readonly TimelineMarker[];
  /** When a Runway was closed by a Crash or Incident (minutes; overlapping ones merged). */
  readonly closures: ReadonlyArray<{ readonly from: number; readonly to: number }>;
  /** Aircraft-minutes waited per cause, per slice of the Day (from 05:00, ANALYSIS.bucketMinutes long). */
  readonly timeline: ReadonlyArray<Readonly<Record<WaitCause, number>>>;
  /** Most aircraft in Holding at once, per slice. */
  readonly holdingPeak: readonly number[];
  readonly totalWaitedMinutes: number;
  /** Share of operating time each Runway was busy (0…1), by Runway index. */
  readonly runwayUse: readonly number[];
}

const sum = (row: readonly (number | undefined)[] | undefined) => (row ?? []).reduce<number>((n, v) => n + (v ?? 0), 0);
const worstBucket = (row: readonly (number | undefined)[]) =>
  row.reduce<number>((best, v, i) => ((v ?? 0) > (row[best] ?? 0) ? i : best), 0);
const window = (bucket: number, focus: ReplayWindow['focus'], label: string): ReplayWindow => {
  const from = Math.max(HOURS.operationsStart, bucketStart(bucket) - ANALYSIS.replayLeadMinutes);
  return { from, to: Math.min(HOURS.curfew, from + ANALYSIS.replayMinutes), focus, label };
};
export const formatMinutes = (m: number) => {
  const whole = Math.round(m);
  return whole >= 60 ? `${Math.floor(whole / 60)} h ${String(whole % 60).padStart(2, '0')} min` : `${whole} min`;
};

/** The hottest tile of a cause in a slice. */
function hotTile(t: DayTally, bucket: number, cause: 'taxiway' | 'incident'): { x: number; y: number } | null {
  let best: [string, number] | null = null;
  for (const entry of t.tiles[bucket]?.[cause] ?? []) if (!best || entry[1] > best[1]) best = entry;
  if (!best) return null;
  const tile = parseTile(best[0]);
  return { x: tile.x + 0.5, y: tile.y + 0.5 };
}

/** Sums the Day up: what held the airport back, worst first, with a fix and a stretch to replay for each. */
export function analyseDay(t: DayTally, sim: Simulation): DayAnalysis {
  const names = runwayNames(sim.layout);
  const runwayName = (i: number) => (names[i] ? `${names[i]!.forward}-${names[i]!.reverse}` : 'the Runway');
  const byId = new Map(sim.flights.map((f) => [f.id, f]));
  // Movements lost: each diverted aircraft goes to what it waited for most (its landing and its takeoff)
  const lost = new Map<string, number>();
  const lose = (key: string) => lost.set(key, (lost.get(key) ?? 0) + 2);
  for (const e of sim.events) {
    if (e.kind !== 'diversion') continue;
    const waits = t.flights.get(e.flightId);
    const top = waits ? WAIT_CAUSES.reduce((a, c) => (waits[c] > waits[a] ? c : a), 'stands' as WaitCause) : null;
    if (!waits || !top || waits[top] === 0) {
      if (e.reason === 'dark') lose('lights');
      continue;
    }
    if (top === 'stands') {
      const f = byId.get(e.flightId);
      if (f)
        lose(
          `stands:${AIRCRAFT_TYPES[f.type].purpose === 'passenger' ? 'terminal' : 'cargoHub'}:${AIRCRAFT_TYPES[f.type].size}`,
        );
    } else lose(top);
  }
  const out: Bottleneck[] = [];
  const hasBays = sim.layout.holdingBays.length > 0;
  for (const [group, row] of t.standGroups) {
    const b = worstBucket(row);
    const name = groupName(group);
    const [serves, size] = group.split(':') as ['terminal' | 'cargoHub', SizeClass];
    out.push({
      kind: 'stands',
      title: `${name} full`,
      stand: { size, serves },
      detail: `Aircraft waited ${formatMinutes(sum(row))} for one, in Holding or a Holding Bay; worst around ${hhmm(bucketStart(b))}.`,
      fix: `Build another ${SIZE_NAME[size]} Stand at the ${serves === 'cargoHub' ? 'Cargo Hub' : 'Terminal'}.${hasBays ? '' : ' A Holding Bay lets them land and wait off the Runway meanwhile.'}`,
      waitedMinutes: sum(row),
      movementsLost: lost.get(`stands:${group}`) ?? 0,
      worst: window(
        b,
        standsCentre(sim, group),
        `Watch ${name}: every one is taken while aircraft circle or wait in the Holding Bays.`,
      ),
    });
  }
  const runwayTotal = [...t.runwayWait.values()].reduce((n, r) => n + sum(r), 0);
  if (runwayTotal > 0) {
    const [busiest] = [...t.runwayWait.entries()].filter(([i]) => i >= 0).sort((a, c) => sum(c[1]) - sum(a[1]))[0] ?? [
      0,
    ];
    const all = Array.from({ length: t.buckets.length }, (_, i) => t.buckets[i]?.runway ?? 0);
    const b = worstBucket(all);
    const use = t.operatingMinutes ? (t.runwayBusy[busiest] ?? 0) / t.operatingMinutes : 0;
    out.push({
      kind: 'runway',
      title: `Runway ${runwayName(busiest)} at capacity`,
      detail: `Arrivals and departures queued ${formatMinutes(runwayTotal)} for a Runway; ${runwayName(busiest)} was busy ${Math.round(use * 100)}% of the Day. Worst around ${hhmm(bucketStart(b))}.`,
      fix: 'Radar and Controller Training shorten Runway Separation, so each Movement holds the Runway for less time; a second Runway adds a whole lane.',
      waitedMinutes: runwayTotal,
      movementsLost: lost.get('runway') ?? 0,
      worst: window(
        b,
        runwayCentre(sim, busiest),
        `Watch ${runwayName(busiest)}: aircraft land and take off back to back while others wait their turn.`,
      ),
    });
  }
  const closedTotal = [...t.closedWait.values()].reduce((n, r) => n + sum(r), 0);
  if (closedTotal > 0) {
    const all = Array.from({ length: t.buckets.length }, (_, i) => t.buckets[i]?.closed ?? 0);
    const b = worstBucket(all);
    const [worstRunway] = [...t.closedWait.entries()].sort((a, c) => (c[1][b] ?? 0) - (a[1][b] ?? 0))[0] ?? [0];
    out.push({
      kind: 'closed',
      title: 'Runway closed',
      detail: `Aircraft waited ${formatMinutes(closedTotal)} with no Runway open to them (a Crash or Incident, a Twist, a change of wind); worst around ${hhmm(bucketStart(b))}.`,
      fix: 'A Fire & Rescue Station (and its levels) clears Crashes and Incidents faster; ILS keeps landings going in bad weather; a second Runway keeps traffic moving while one is shut.',
      waitedMinutes: closedTotal,
      movementsLost: lost.get('closed') ?? 0,
      worst: window(b, runwayCentre(sim, worstRunway), 'Watch the Runway: nothing can use it while it is shut.'),
    });
  }
  const taxiRow = Array.from({ length: t.buckets.length }, (_, i) => t.buckets[i]?.taxiway ?? 0);
  if (sum(taxiRow) > 0) {
    const b = worstBucket(taxiRow);
    out.push({
      kind: 'taxiway',
      title: 'Taxiway jams',
      detail: `Aircraft stood still on the Taxiways for ${formatMinutes(sum(taxiRow))}, waiting for others to pass or move up; worst around ${hhmm(bucketStart(b))}.`,
      fix: "Give them a way round where they jam: a second link between apron and Runway, or a parallel Taxiway, so aircraft going opposite ways don't have to wait for each other.",
      waitedMinutes: sum(taxiRow),
      movementsLost: lost.get('taxiway') ?? 0,
      worst: window(
        b,
        hotTile(t, b, 'taxiway'),
        'Watch the jam: aircraft wait for each other to pass where there is only one way through.',
      ),
    });
  }
  const incidentRow = Array.from({ length: t.buckets.length }, (_, i) => t.buckets[i]?.incident ?? 0);
  if (sum(incidentRow) > 0) {
    const b = worstBucket(incidentRow);
    out.push({
      kind: 'incident',
      title: 'Taxiway Incidents',
      detail: `Taxiway Incidents stopped aircraft, and the ones behind them, for ${formatMinutes(sum(incidentRow))}; worst around ${hhmm(bucketStart(b))}.`,
      fix: 'Ground Radar makes Taxiway Incidents rarer and Fire & Rescue clears them faster; a way round lets the others pass.',
      waitedMinutes: sum(incidentRow),
      movementsLost: lost.get('incident') ?? 0,
      worst: window(
        b,
        hotTile(t, b, 'incident'),
        'Watch the Incident: the Taxiway round it is closed and aircraft queue behind it.',
      ),
    });
  }
  const dark = lost.get('lights') ?? 0;
  if (dark > 0) {
    out.push({
      kind: 'lights',
      title: 'No Lit Runway after dusk',
      detail: `${dark / 2} evening arrival${dark === 2 ? '' : 's'} diverted at 20:00: only Lit or ILS Runways work after dusk.`,
      fix: 'Upgrade the Runway Surface to Lit in Plan Mode.',
      waitedMinutes: 0,
      movementsLost: dark,
      worst: window(
        bucketOf(HOURS.dusk) - 1,
        runwayCentre(sim, 0),
        'Watch dusk fall: the Runway goes dark and the arrivals still in the air turn away.',
      ),
    });
  }
  const weight = (b: Bottleneck) => b.waitedMinutes + b.movementsLost * 30;
  const bottlenecks = out
    .filter((b) => b.waitedMinutes >= ANALYSIS.minListedMinutes || b.movementsLost > 0)
    .sort((a, b) => weight(b) - weight(a));
  const slices = Math.max(t.buckets.length, t.movements.length);
  const timeline = Array.from({ length: slices }, (_, i) => t.buckets[i] ?? zero());
  const callsign = (id: string) => byId.get(id)?.callsign ?? id;
  const NAMES = {
    crash: 'Crash',
    incident: 'Runway Incident',
    taxiIncident: 'Taxiway Incident',
    mayday: 'Mayday',
    diversion: 'Diverted',
  } as const;
  const markers: TimelineMarker[] = [];
  const closed: Array<{ from: number; to: number }> = [];
  for (const e of sim.events) {
    if (e.kind === 'diversion' && (e.reason === 'manual' || e.reason === 'lowFuel')) continue;
    if (
      e.kind === 'crash' ||
      e.kind === 'incident' ||
      e.kind === 'taxiIncident' ||
      e.kind === 'mayday' ||
      e.kind === 'diversion'
    ) {
      markers.push({ minute: e.minute, kind: e.kind, text: `${NAMES[e.kind]}: ${callsign(e.flightId)}` });
    }
    if ((e.kind === 'crash' || e.kind === 'incident') && e.blockedUntil !== undefined)
      closed.push({ from: e.minute, to: e.blockedUntil });
  }
  closed.sort((a, b) => a.from - b.from);
  const closures: Array<{ from: number; to: number }> = [];
  for (const c of closed) {
    const last = closures[closures.length - 1];
    if (last && c.from <= last.to) last.to = Math.max(last.to, c.to);
    else closures.push({ ...c });
  }
  return {
    bottlenecks,
    movements: Array.from({ length: slices }, (_, i) => t.movements[i] ?? 0),
    markers: markers.sort((a, b) => a.minute - b.minute),
    closures,
    timeline,
    holdingPeak: Array.from({ length: slices }, (_, i) => t.holdingPeak[i] ?? 0),
    totalWaitedMinutes: timeline.reduce((n, r) => n + WAIT_CAUSES.reduce((m, c) => m + r[c], 0), 0),
    runwayUse: t.runwayBusy.map((m) => (t.operatingMinutes ? m / t.operatingMinutes : 0)),
  };
}

/** Live: aircraft waiting right now for each kind of Stand ("terminal:medium" → count), for the map overlay. */
export function standsWaitingNow(t: DayTally): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of t.now.samples) if (s.cause === 'stands' && s.group) out.set(s.group, (out.get(s.group) ?? 0) + 1);
  return out;
}
