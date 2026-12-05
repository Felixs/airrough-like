/**
 * Demand, Traffic Mix, Schedule and Daily Quota for one Day, plus the Forecast summary.
 * Numbers are first guesses from the Run loop prototype (docs/prototypes/run-loop.md).
 */
import { AIRCRAFT_TYPES, runwayServes, sizeRank, type AircraftTypeId, type Purpose } from './aircraft';
import { SIZE_CLASSES, type AirportLayout, type SizeClass } from './layout';
import { createRandom, mixSeed, type Random } from './random';
import type { ScheduledFlight } from './simulation';
import { powerOutage, trafficEffects, type TrafficEffects, type TwistRef } from './twists';
import { makeCallsign } from './airlines';
import { NO_CONTRACT_EFFECTS, type ContractEffects } from './contracts';
import { reachableSpotsOf, usableRunwaysOf } from './taxi';
import { HOURS } from './simTuning';

/** Mon..Sun; Saturday is the Rush Day, Sunday the Boss Day. */
export const DAY_FACTORS = [1, 1.05, 1.1, 1.15, 1.2, 2.0, 1.6] as const;
export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
export const BOSS_DAY = 6;
export const RUSH_DAY = 5;

export const SCHEDULE_RULES = {
  baseFlights: 30,
  flightsPerWeek: 20,
  quotaShare: 0.75,
  bossQuotaShare: 0.9,
  cargoShare: 0.25,
  overnightShare: 0.12,
  /** Arrivals per fitting Stand per Day, by Size Class. */
  arrivalsPerStand: { small: 10, medium: 8, large: 6 },
  /**
   * Minutes an arrival can wait in Holding, rolled per flight within this range: its contingency fuel (at least 5% of
   * the trip, so more on long flights) plus extra the airline loaded. Averages 40 / 45 / 60.
   */
  holdingFuelMinutes: { small: [30, 50], medium: [35, 55], large: [45, 75] },
  /** On this many first Days of Week 1, flights finding their Stands full come as Small aircraft instead. */
  smallSwapDays: 3,
  firstArrivalMinute: 6 * 60,
  lastArrivalMinute: 22 * 60,
} as const;

/** Share of Small / Medium / Large in the Traffic Mix. */
export function trafficMix(week: number, weekday: number): Record<SizeClass, number> {
  if (week <= 1) return { small: 0.6, medium: 0.4, large: 0 };
  if (week === 2) {
    const large = [0, 0, 0, 0.04, 0.06, 0.09, 0.12][weekday] ?? 0;
    return { small: 0.5 - large, medium: 0.5, large };
  }
  if (week === 3) return { small: 0.35, medium: 0.5, large: 0.15 };
  return { small: 0.25, medium: 0.5, large: 0.25 };
}

export type TurnAwayReason = 'noFittingRunway' | 'noFittingStand' | 'standCapacity';

export interface Forecast {
  readonly demand: number;
  readonly quota: number;
  readonly arrivalsBySize: Readonly<Record<SizeClass, number>>;
  /** Arrivals by Purpose and Size Class (passenger flights need Terminal Stands, cargo flights Cargo Hub Stands). */
  readonly arrivalsByPurpose: Readonly<Record<Purpose, Readonly<Record<SizeClass, number>>>>;
  readonly turnedAway: Readonly<Record<TurnAwayReason | 'total', number>>;
  /** The flights that won't come, by why, Size Class and Purpose (largest groups first). */
  readonly turnedAwayDetail: readonly {
    readonly reason: TurnAwayReason;
    readonly size: SizeClass;
    readonly purpose: Purpose;
    readonly count: number;
  }[];
  /** The most Movements the Schedule allows: two per arrival (landing and takeoff), one per aircraft parked overnight. */
  readonly maxMovements: number;
  /** Hour (0–23) with the most arrivals. */
  /** -1 when no arrivals come. */
  readonly peakHour: number;
}

export interface DayPlan {
  readonly week: number;
  readonly weekday: number;
  readonly demand: number;
  readonly quota: number;
  /** Sorted by arrival; overnight aircraft first. */
  readonly schedule: readonly ScheduledFlight[];
  readonly forecast: Forecast;
}

export interface DayPlanSetup {
  readonly layout: AirportLayout;
  /** 1-based; Weeks after 4 are Endless and keep the Week 4 mix. */
  readonly week: number;
  /** 0 = Monday … 6 = Sunday. */
  readonly weekday: number;
  readonly seed: number;
  /**
   * Whether some arrivals are instead parked overnight (default true). The Run turns this off after its
   * first Day, because last night's real aircraft carry over.
   */
  readonly includeOvernight?: boolean;
  /** The Day's Twist; a Traffic Surge changes Demand, mix and peaks. */
  readonly twist?: TwistRef | readonly TwistRef[] | null;
  /** What the signed Airline Contracts do to the traffic. */
  readonly contracts?: ContractEffects;
}

export function demandFor(week: number, weekday: number): number {
  return Math.round(
    (SCHEDULE_RULES.baseFlights + SCHEDULE_RULES.flightsPerWeek * (week - 1)) * (DAY_FACTORS[weekday] ?? 1),
  );
}

export function quotaFor(demand: number, weekday: number): number {
  const share = weekday === BOSS_DAY ? SCHEDULE_RULES.bossQuotaShare : SCHEDULE_RULES.quotaShare;
  return Math.ceil(demand * 2 * share - 1e-9);
}

const TYPES_BY = (size: SizeClass, purpose: Purpose) =>
  (Object.keys(AIRCRAFT_TYPES) as AircraftTypeId[]).filter(
    (id) => AIRCRAFT_TYPES[id].size === size && AIRCRAFT_TYPES[id].purpose === purpose,
  );

function pickSize(rng: Random, mix: Record<SizeClass, number>): SizeClass {
  let r = rng.next();
  for (const s of SIZE_CLASSES) {
    r -= mix[s];
    if (r < 0) return s;
  }
  return 'medium';
}

/** The Traffic Mix with a Contract's additions, scaled back to 100%. */
function withSizeAdd(
  mix: Record<SizeClass, number>,
  add: Readonly<Record<SizeClass, number>>,
): Record<SizeClass, number> {
  if (!add.small && !add.medium && !add.large) return mix;
  const raw = { small: mix.small + add.small, medium: mix.medium + add.medium, large: mix.large + add.large };
  const total = raw.small + raw.medium + raw.large;
  return { small: raw.small / total, medium: raw.medium / total, large: raw.large / total };
}

/** Morning and evening peaks with some traffic all day. */
function arrivalMinute(rng: Random, traffic: TrafficEffects): number {
  const { firstArrivalMinute: lo, lastArrivalMinute: hi } = SCHEDULE_RULES;
  const { peakShare: p, peakSpread: sd } = traffic;
  for (;;) {
    const r = rng.next();
    const m =
      r < p ? 8.5 * 60 + rng.normal() * sd : r < 2 * p ? 17.75 * 60 + rng.normal() * sd : lo + rng.next() * (hi - lo);
    if (m >= lo && m < hi) return Math.floor(m);
  }
}

export function planDay(setup: DayPlanSetup): DayPlan {
  const { layout, week, weekday } = setup;
  const contracts = setup.contracts ?? NO_CONTRACT_EFFECTS;
  const rng = createRandom(mixSeed(setup.seed, week, weekday));
  const traffic = trafficEffects(setup.twist);
  const demand = Math.round(demandFor(week, weekday) * traffic.demandFactor * contracts.demandFactor);
  const quota = Math.ceil(quotaFor(demand, weekday) * contracts.quotaFactor - 1e-9);
  const baseMix = withSizeAdd(trafficMix(week, weekday), contracts.sizeAdd);
  const shift = Math.min(baseMix.small - 0.05, traffic.mediumShift + traffic.largeShift);
  const mix = {
    small: baseMix.small - shift,
    medium: baseMix.medium + Math.min(shift, traffic.mediumShift),
    large: baseMix.large + Math.max(0, shift - traffic.mediumShift),
  };
  const cargoShare = Math.min(
    0.9,
    (() => {
      const s = SCHEDULE_RULES.cargoShare * contracts.cargoShareFactor;
      return s + (1 - s) * contracts.cargoConversion;
    })(),
  );
  // Contract rolls use their own stream, so the rest of the Schedule stays as it would be without them
  const contractRng = createRandom(mixSeed(setup.seed, week, weekday, 0xc047));

  // only Runways aircraft can use (with Taxiway connectors), and a Grass strip only for Small aircraft
  const runways = usableRunwaysOf(layout);
  const runwayFor = (size: SizeClass) => runways.some((r) => runwayServes(r, size));
  // only Stands aircraft can reach count: one planned ahead of its Taxiway brings no flights yet
  const reachable = reachableSpotsOf(layout);
  const fittingStands = (size: SizeClass, purpose: Purpose) =>
    layout.stands.filter(
      (s) =>
        s.serves === (purpose === 'passenger' ? 'terminal' : 'cargoHub') &&
        sizeRank(s.size) >= sizeRank(size) &&
        reachable.has(s.id),
    );
  /** Arrivals a Day can take per Size Class and Purpose: so many per fitting Stand. */
  const capacity = (size: SizeClass, purpose: Purpose) =>
    fittingStands(size, purpose).length * SCHEDULE_RULES.arrivalsPerStand[size];
  const reasonAgainst = (size: SizeClass, purpose: Purpose): TurnAwayReason | null =>
    !runwayFor(size) ? 'noFittingRunway' : fittingStands(size, purpose).length === 0 ? 'noFittingStand' : null;

  const turnedAway: Record<TurnAwayReason, number> = { noFittingRunway: 0, noFittingStand: 0, standCapacity: 0 };
  const detail = new Map<string, { reason: TurnAwayReason; size: SizeClass; purpose: Purpose; count: number }>();
  const turnAway = (reason: TurnAwayReason, size: SizeClass, purpose: Purpose) => {
    turnedAway[reason]++;
    const k = `${reason}/${size}/${purpose}`;
    const d = detail.get(k) ?? { reason, size, purpose, count: 0 };
    d.count++;
    detail.set(k, d);
  };
  const arrivals = new Map<string, number>();
  const overnightStandsLeft = new Map<string, Set<string>>(); // purpose → free stand ids for overnight aircraft
  const flights: ScheduledFlight[] = [];

  /** Lets one wanted flight in (or turns it away): Runway and Stands, then the Stands' daily capacity. */
  const admit = (wantedSize: SizeClass, purpose: Purpose, minute: number, typeRoll: number, overnightRoll: number) => {
    let size = wantedSize;
    let reason = reasonAgainst(size, purpose);
    if (reason && week <= 1 && !reasonAgainst('small', purpose)) {
      size = 'small';
      reason = null;
    }
    if (reason) {
      turnAway(reason, size, purpose);
      return;
    }
    const full = (sz: SizeClass) => (arrivals.get(`${sz}/${purpose}`) ?? 0) >= capacity(sz, purpose);
    // The first Days of a Run: a flight that finds its Stands full comes as a Small aircraft instead, if Small ones
    // have room, so an airport left as it is gets through its first Days
    if (full(size) && week <= 1 && weekday < SCHEDULE_RULES.smallSwapDays && size !== 'small' && !full('small'))
      size = 'small';
    const capKey = `${size}/${purpose}`;
    if (full(size)) {
      turnAway('standCapacity', size, purpose);
      return;
    }
    arrivals.set(capKey, (arrivals.get(capKey) ?? 0) + 1);

    const types = TYPES_BY(size, purpose);
    const type = types[Math.floor(typeRoll * types.length)]!;
    // Overnight aircraft need a Stand free at 05:00; smallest fitting Stand first, like the simulation.
    let overnight = false;
    if (setup.includeOvernight !== false && overnightRoll < SCHEDULE_RULES.overnightShare) {
      if (!overnightStandsLeft.has(purpose))
        overnightStandsLeft.set(purpose, new Set(fittingStands('small', purpose).map((s) => s.id)));
      const free = overnightStandsLeft.get(purpose)!;
      const stand = fittingStands(size, purpose)
        .filter((s) => free.has(s.id))
        .sort((a, b) => sizeRank(a.size) - sizeRank(b.size))[0];
      if (stand) {
        free.delete(stand.id);
        overnight = true;
      }
    }
    flights.push(
      overnight ? { id: '', type, arrivalMinute: 0, overnight: true } : { id: '', type, arrivalMinute: minute },
    );
  };

  for (let i = 0; i < demand; i++) {
    let size = pickSize(rng, mix);
    const purpose: Purpose = rng.next() < cargoShare ? 'cargo' : 'passenger';
    const overnightRoll = rng.next();
    const minute = arrivalMinute(rng, traffic);
    const typeRoll = rng.next();
    if (contracts.cargoLargeShare > 0 && purpose === 'cargo' && contractRng.next() < contracts.cargoLargeShare)
      size = 'large';
    admit(size, purpose, minute, typeRoll, overnightRoll);
  }

  // Flights Contracts add on top of Demand (they don't count towards the Quota)
  let extraWanted = 0;
  // evening extras (Night Mail) only come in sizes a lit Runway serves (and with no Power outage turning the lights
  // off); otherwise they would all divert at dusk
  const outage = powerOutage(setup.twist ?? []);
  const litFor = (size: SizeClass) =>
    !outage && runways.some((r) => (r.surface === 'lit' || r.surface === 'ils') && runwayServes(r, size));
  for (const extra of contracts.extras) {
    if (extra.weekday !== undefined && extra.weekday !== weekday) continue;
    const evening = !!extra.window && extra.window[0] >= HOURS.dusk;
    if (evening && !SIZE_CLASSES.some(litFor)) continue;
    const n = Math.round(demandFor(week, weekday) * extra.share);
    extraWanted += n;
    for (let i = 0; i < n; i++) {
      const size = pickSize(contractRng, extra.mix ?? mix);
      if (evening && !litFor(size)) continue;
      const purpose: Purpose = extra.purpose ?? (contractRng.next() < cargoShare ? 'cargo' : 'passenger');
      const minute = extra.window
        ? Math.floor(extra.window[0] + contractRng.next() * (extra.window[1] - extra.window[0]))
        : arrivalMinute(contractRng, traffic);
      admit(size, purpose, minute, contractRng.next(), 1);
    }
  }

  flights.sort((a, b) => a.arrivalMinute - b.arrivalMinute);
  const names = createRandom(mixSeed(setup.seed, week, weekday, 0xca11));
  const taken = new Set<string>();
  // each arrival's holding fuel: contingency plus whatever extra its airline loaded (a separate stream, so the rest
  // of the Schedule stays the same)
  const fuel = createRandom(mixSeed(setup.seed, week, weekday, 0xf0e1));
  const schedule = flights.map((f, i) => {
    const [lo, hi] = SCHEDULE_RULES.holdingFuelMinutes[AIRCRAFT_TYPES[f.type].size];
    const fuelMinutes = Math.round(lo + (hi - lo) * fuel.next());
    return {
      ...f,
      id: `${f.type}-${i + 1}`,
      ...makeCallsign(f.type, names, taken),
      ...(f.overnight ? {} : { fuelMinutes }),
    };
  });
  const arrivalsBySize = { small: 0, medium: 0, large: 0 };
  const arrivalsByPurpose = { passenger: { small: 0, medium: 0, large: 0 }, cargo: { small: 0, medium: 0, large: 0 } };
  const perHour = new Array<number>(24).fill(0);
  for (const f of schedule) {
    arrivalsBySize[AIRCRAFT_TYPES[f.type].size]++;
    arrivalsByPurpose[AIRCRAFT_TYPES[f.type].purpose][AIRCRAFT_TYPES[f.type].size]++;
    if (!f.overnight) perHour[Math.floor(f.arrivalMinute / 60)]!++;
  }
  const total = turnedAway.noFittingRunway + turnedAway.noFittingStand + turnedAway.standCapacity;
  return {
    week,
    weekday,
    demand: demand + extraWanted,
    quota,
    schedule,
    forecast: {
      demand: demand + extraWanted,
      quota,
      arrivalsBySize,
      arrivalsByPurpose,
      turnedAway: { ...turnedAway, total },
      turnedAwayDetail: [...detail.values()].sort((a, b) => b.count - a.count),
      maxMovements: schedule.reduce((n, f) => n + (f.overnight ? 1 : 2), 0),
      peakHour: perHour.some((n) => n > 0) ? perHour.indexOf(Math.max(...perHour)) : -1,
    },
  };
}
