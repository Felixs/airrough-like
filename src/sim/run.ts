/**
 * The Run loop: Days chain into Weeks, Upkeep is paid at 24:00, the Daily Quota is checked
 * (one miss loses the Run, ADR 0002) and the Score is kept. RunState is a plain, serializable object.
 */
import {
  createLayout,
  startingAirport,
  type AirportLayout,
  type SizeClass,
  type Structure,
  type SupportRole,
} from './layout';
import { mixSeed } from './random';
import { usableRunwaysOf } from './taxi';
import { BOSS_DAY, WEEKDAY_NAMES, planDay, type DayPlan } from './schedule';
import { FAMILIES, describeTwist, powerOutage, simulationEffects, twistsFor, type Twist } from './twists';
import { createRandom } from './random';
import { emptyMeta, modifiersFrom, type MetaState, type RunModifiers } from './meta';
import { AIRCRAFT_TYPES, runwayServes } from './aircraft';
import {
  CONTRACT_RULES,
  contractDef,
  contractEffects,
  feeBonus,
  offerContracts,
  rerollPrice,
  turnaroundBonus,
  type ContractRef,
} from './contracts';
import {
  HOURS,
  TIMINGS,
  acknowledgeAlert,
  type DiversionReason,
  carryOver,
  hasLanded,
  settleLandings,
  createSimulation,
  daySettled,
  finishDay,
  stepSimulation,
  type ScheduledFlight,
  type Simulation,
} from './simulation';
import type { DayAnalysis } from './analysis';
import { briefOf, type BottleneckBrief } from './fixCheck';
import { stretchGoals, stretchReached, type StretchTier } from './stretch';
import { clampPledge, type PledgeRange, pledgeOutcome, pledgeRange, relievedBossQuota } from './pledge';

export interface LandPlot {
  readonly px: number;
  readonly py: number;
}

export interface TowerModules {
  readonly radar: number;
  readonly groundRadar: number;
  readonly weatherStation: number;
  readonly controllerTraining: number;
}

export interface RunStats {
  /** Days whose Daily Quota was met. */
  readonly daysSurvived: number;
  readonly movements: number;
  readonly fees: number;
  /** Upkeep and building. */
  readonly spending: number;
  readonly crashes: number;
  readonly diversions: number;
  readonly largeLandings: number;
  /** Extra Score from Bonus Twists. */
  readonly bonusScore?: number;
  /** Extra Score from stretch goals. */
  readonly stretchScore?: number;
  /** Score earned by met Quota Pledges. */
  readonly pledgeScore?: number;
}

export interface DayReport {
  readonly week: number;
  readonly weekday: number;
  readonly quota: number;
  readonly movements: number;
  readonly fees: number;
  readonly upkeep: number;
  /** Money penalties (none since Incidents and Crashes became free; kept for old saves). */
  readonly penalties: number;
  readonly crashes: number;
  readonly diversions: number;
  readonly quotaMet: boolean;
  readonly moneyAfter: number;
  /** Fees minus Upkeep. */
  readonly net: number;
  /** Aircraft that landed today, by Purpose. */
  readonly landed: { readonly passenger: number; readonly cargo: number };
  readonly diversionsByReason: Readonly<Record<DiversionReason, number>>;
  /** Hour with the most Movements. */
  /** -1 on a Day without Movements. */
  readonly busiestHour: number;
  /** The part of the fees Airline Contracts added. */
  readonly contractFees?: number;
  /** Crashes and Incidents, in order. */
  readonly highlights: readonly DayHighlight[];
  /** Where the Day went (Bottlenecks, the timeline): kept for the last Day played only, to keep saves small. */
  readonly analysis?: DayAnalysis;
  /** The Day's worst Bottleneck in brief, kept for every Day (the next Day's report says whether it was fixed). */
  readonly worst?: BottleneckBrief;
  /** Flights that came (not counting aircraft parked overnight); absent in saves from before it was recorded. */
  readonly flights?: number;
  /** The highest stretch goal reached, and the Score all the reached ones paid (absent: none reached). */
  readonly stretch?: { readonly tier: StretchTier; readonly score: number };
  /** A Quota Pledge other than the normal Quota: the normal one, and the Money it paid (or cost, negative). */
  readonly pledge?: {
    readonly normal: number;
    readonly met: boolean;
    readonly money: number;
    readonly score: number;
    readonly relief: number;
  };
}

export interface DayHighlight {
  readonly minute: number;
  readonly kind: 'crash' | 'incident' | 'taxiIncident';
  /** What went wrong, in a line. */
  readonly story?: string;
  readonly callsign: string;
  readonly aircraft: string;
  readonly cost: number;
}

export type RunStatus = 'planning' | 'lost' | 'won';

/** Surviving this many Weeks wins the Run. */
export const WEEKS_TO_WIN = 4;

export interface RunState {
  readonly seed: number;
  /** Tells this Run apart from other Runs on the same seed, so each pays its own Air Miles; unset in older saves. */
  readonly runId?: string;
  /** The Airport Name the Player gave (or kept from the suggestion) when the Run started; unset in older saves. */
  readonly airportName?: string;
  /** 0-based count of Days started. */
  readonly dayIndex: number;
  /** 1-based; Week 5+ is Endless. */
  readonly week: number;
  /** 0 = Monday … 6 = Sunday (Boss Day). */
  readonly weekday: number;
  readonly status: RunStatus;
  /** Continuing after a win, until a Daily Quota is missed. */
  readonly endless: boolean;
  readonly layout: AirportLayout;
  /** Land Plots owned, by plot column/row (see WORLD). */
  readonly ownedPlots: readonly LandPlot[];
  /** Land Plots the Run started with (they don't count towards the next plot's price). */
  readonly startingPlots: number;
  /** Boosts and Unlockables from meta-progression, fixed when the Run starts. */
  readonly modifiers: RunModifiers;
  readonly towerModules: TowerModules;
  /** 0 = no Fire & Rescue Station. */
  readonly fireRescueLevel: number;
  readonly money: number;
  /** Money below zero: building is blocked until it is paid off. */
  readonly inDebt: boolean;
  /** The next Day carries a Bonus Twist for extra Score. */
  readonly bonusTwist: boolean;
  /** Aircraft left on the ground last night. */
  readonly overnight: readonly ScheduledFlight[];
  readonly stats: RunStats;
  readonly history: readonly DayReport[];
  /** Airline Contracts signed this Run, in order. */
  readonly contracts?: readonly ContractRef[];
  /** Contracts to pick from after winning a Week (the pick comes before the next Plan Mode). */
  readonly contractOffer?: readonly ContractRef[] | null;
  /** Rerolls made of the Contract offer now open (0 or unset: none). */
  readonly contractRerolls?: number;
  /** Land Plots the Player may still buy for free (Land Grant). */
  readonly freePlots?: number;
  /** The date ("YYYY-MM-DD", UTC) of the Daily Challenge this Run plays; unset for other Runs. */
  readonly daily?: string;
  /** The Quota Pledge for the next Day (unset or null: the normal Daily Quota); cleared when the Day ends. */
  readonly pledge?: number | null;
  /** Boss Relief earned by pledges met this Week: Movements off the coming Boss Quota (reset after the Boss Day). */
  readonly bossRelief?: number;
}

/** Daily Upkeep *(first guess)*. */
export const UPKEEP = {
  runway: { short: 300, medium: 600, long: 1_200 },
  surface: { grass: 0, asphalt: 0, lit: 300, ils: 600 },
  stand: { small: 50, medium: 100, large: 200 },
  holdingBay: { small: 30, medium: 60, large: 120 },
  /** Per Tower Module level above 1. */
  towerModuleLevel: 150,
  /** Per Fire & Rescue Station level. */
  fireRescueLevel: 150,
  supportBuilding: 200,
  taxiwayPerTile: 2,
} as const;

export const STARTING_MONEY = 30_000;

export const SCORE = { perDay: 1_000, perMovement: 50, milesPerScore: 1 / 1_000 } as const;

export function startRun(seed: number, meta: MetaState = emptyMeta(), airportName?: string): RunState {
  const lvl = (id: keyof MetaState['boosts']) => meta.boosts[id] ?? 0;
  const plots: LandPlot[] = [0, 1, 2].flatMap((px) => [0, 1].map((py) => ({ px, py })));
  if (lvl('largerStartingLand')) plots.push({ px: 3, py: 0 });
  const run = baseRun(seed);
  const layout = lvl('startingHoldingBay')
    ? createLayout(run.layout.width, run.layout.height, [
        ...run.layout.structures,
        // east of the other two Bays (the Cargo Hub's frontage stays free for its Stands), the apron lane run on to it
        { kind: 'holdingBay', id: 'B3', x: 44, y: 8, w: 3, h: 3, size: 'medium' },
        { kind: 'taxiway', x: 44, y: 11, w: 3, h: 3 },
      ])
    : run.layout;
  return {
    ...run,
    ...(airportName ? { airportName } : {}),
    layout,
    money: run.money + 15_000 * lvl('startingMoney'),
    ownedPlots: plots,
    startingPlots: plots.length,
    towerModules: { ...run.towerModules, radar: 1 + lvl('betterStartingRadar') },
    modifiers: modifiersFrom(meta),
  };
}

function baseRun(seed: number): RunState {
  return {
    seed,
    dayIndex: 0,
    week: 1,
    weekday: 0,
    status: 'planning',
    endless: false,
    bonusTwist: false,
    layout: startingAirport(),
    ownedPlots: [0, 1, 2].flatMap((px) => [0, 1].map((py) => ({ px, py }))),
    startingPlots: 6,
    modifiers: modifiersFrom(emptyMeta()),
    towerModules: { radar: 1, groundRadar: 1, weatherStation: 1, controllerTraining: 1 },
    fireRescueLevel: 0,
    money: STARTING_MONEY,
    inDebt: false,
    overnight: [],
    stats: { daysSurvived: 0, movements: 0, fees: 0, spending: 0, crashes: 0, diversions: 0, largeLandings: 0 },
    history: [],
  };
}

/** Upkeep per Day of one structure. Taxiways are charged per tile instead, each tile once where they overlap. */
export function structureUpkeep(s: Structure): number {
  switch (s.kind) {
    case 'runway':
      return UPKEEP.runway[s.length] + UPKEEP.surface[s.surface];
    case 'stand':
      return UPKEEP.stand[s.size];
    case 'holdingBay':
      return UPKEEP.holdingBay[s.size];
    case 'supportBuilding':
      return UPKEEP.supportBuilding;
    default:
      return 0; // Taxiways: by tile (taxiwayTiles)
  }
}

/** Tiles of Taxiway on the layout, each counted once where Taxiways overlap. */
function taxiwayTiles(run: RunState): number {
  const tiles = new Set<number>();
  for (const s of run.layout.structures) {
    if (s.kind !== 'taxiway') continue;
    for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) tiles.add(y * 4096 + x);
  }
  return tiles.size;
}

export function upkeep(run: RunState): number {
  const modules = Object.values(run.towerModules).reduce((n, level) => n + Math.max(0, level - 1), 0);
  const total =
    run.layout.structures.reduce((n, s) => n + structureUpkeep(s), 0) +
    taxiwayTiles(run) * UPKEEP.taxiwayPerTile +
    modules * UPKEEP.towerModuleLevel +
    fireRescueLevel(run) * UPKEEP.fireRescueLevel;
  return Math.round(total * (run.modifiers?.upkeepFactor ?? 1));
}

/** The current Day's Twists (Endless Boss Days stack several). */
export function dayTwists(run: RunState): Twist[] {
  const twists = twistsFor(run.seed, run.week, run.weekday);
  return run.bonusTwist ? [...twists, bonusTwistFor(run.seed, run.week, run.weekday, twists)] : twists;
}

/** Bonus Twists (Unlockable): extra Score for meeting the Quota with an extra Twist. */
export const BONUS_TWIST_SCORE_PER_WEEK = 3_000;

/** Whether the next Day can take a Bonus Twist (weekdays only, once unlocked). */
export function canTakeBonusTwist(run: RunState): boolean {
  return run.modifiers.unlocks.includes('bonusTwists') && run.weekday < 5;
}

/** Plan Mode toggle for the next Day's Bonus Twist. */
/** The next Day's Quota Pledge range (the Boss Day's is fixed). */
export function pledgeRangeOf(run: RunState): PledgeRange {
  const plan = dayPlan(run);
  return pledgeRange(plan.quota, plan.demand, run.weekday === BOSS_DAY);
}

/** Sets the next Day's Quota Pledge (kept inside its range; null: the normal Quota). */
export function setPledge(run: RunState, pledge: number | null): RunState {
  if (pledge === null) return { ...run, pledge: null };
  const r = pledgeRangeOf(run);
  const p = clampPledge(r, pledge);
  return { ...run, pledge: p === r.normal ? null : p };
}

export function setBonusTwist(run: RunState, on: boolean): RunState {
  return { ...run, bonusTwist: on && canTakeBonusTwist(run) };
}

/** Whether a Support Building of this kind is placed. */
/** Fire & Rescue levels work (and cost Upkeep) only while the Station stands; demolished, they wait for a new one. */
export const fireRescueLevel = (run: RunState) => (hasBuilding(run, 'fireRescueStation') ? run.fireRescueLevel : 0);

export const hasBuilding = (run: RunState, role: SupportRole) =>
  run.layout.structures.some((s) => s.kind === 'supportBuilding' && s.role === role);

export function dayPlan(run: RunState): DayPlan {
  const plan = planDay({
    layout: run.layout,
    week: run.week,
    weekday: run.weekday,
    seed: run.seed,
    includeOvernight: run.dayIndex === 0,
    twist: dayTwists(run),
    contracts: contractEffects(run.contracts),
  });
  // Boss Relief from this Week's met pledges lowers the Boss Quota
  if (run.weekday !== BOSS_DAY || !run.bossRelief) return plan;
  const quota = relievedBossQuota(plan.quota, run.bossRelief);
  return { ...plan, quota, forecast: { ...plan.forecast, quota } };
}

/**
 * What recent Days suggest the current Day can bring, for pledging: the lowest and highest share of its possible
 * Movements each of the last 3 Days reached, applied to today's. Null before the first Day.
 */
export function pledgeHint(run: RunState): { low: number; high: number } | null {
  const recent = run.history.slice(-3).filter((d) => d.flights);
  if (!recent.length) return null;
  const shares = recent.map((d) => Math.min(1, d.movements / (2 * d.flights!)));
  const max = dayPlan(run).forecast.maxMovements;
  return { low: Math.floor(max * Math.min(...shares)), high: Math.floor(max * Math.max(...shares)) };
}

/** Today's flights with the signed Contracts' fee and Turnaround bonuses. */
function withContractBonuses(run: RunState, flights: readonly ScheduledFlight[]): ScheduledFlight[] {
  if (!run.contracts?.length) return [...flights];
  const e = contractEffects(run.contracts);
  return flights.map((f) => {
    const type = AIRCRAFT_TYPES[f.type];
    const fb = feeBonus(e, type.purpose, type.size, f.overnight ? 0 : f.arrivalMinute, run.weekday);
    const tb = turnaroundBonus(e, type.size);
    return { ...f, ...(fb !== 1 ? { feeBonus: fb } : {}), ...(tb !== 1 ? { turnaroundBonus: tb } : {}) };
  });
}

/** The money a Day is expected to make if every flight that comes is handled (no Incidents, Fines or Diversions). */
export interface DayEstimate {
  /** Arrival Fees of today's arrivals. */
  readonly arrivalFees: number;
  /** Departure Fees of aircraft that can leave today (overnight aircraft included; late ones leave tomorrow). */
  readonly departureFees: number;
  readonly fees: number;
  /** Paid at 24:00. */
  readonly upkeep: number;
  /** fees − upkeep. */
  readonly net: number;
  /** Money after the Day, if it goes to plan. */
  readonly moneyAfter: number;
}

/**
 * What the next Day should earn: every arrival pays its Arrival Fee, and every aircraft pays its Departure Fee if it can
 * still leave today (its Turnaround ends before dusk, or a fitting Lit/ILS Runway works tonight). Upkeep is taken off.
 */
/**
 * Whether the next Day has a Runway that works after dusk for a Size Class: Lit or ILS, with Taxiway connectors, and
 * no Power outage that Day.
 */
export function nightRunwayFor(run: RunState): (size: SizeClass) => boolean {
  const outage = powerOutage(dayTwists(run));
  const lit = litRunways(run);
  return (size) => !outage && lit.some((r) => runwayServes(r, size));
}

const litRunways = (run: RunState) =>
  usableRunwaysOf(run.layout).filter((r) => r.surface === 'lit' || r.surface === 'ils');
/** Whether the airport has a Lit or ILS Runway aircraft can use (with Taxiway connectors): Night Contracts need one. */
export const hasNightRunway = (run: RunState) => litRunways(run).length > 0;

export function estimateDay(run: RunState): DayEstimate {
  const plan = dayPlan(run);
  const flights = withContractBonuses(run, [...run.overnight, ...plan.schedule]);
  const nightRunway = nightRunwayFor(run);
  const fee = (f: ScheduledFlight) =>
    Math.round(AIRCRAFT_TYPES[f.type].fee * run.modifiers.feeFactor * (f.feeBonus ?? 1));
  let arrivalFees = 0;
  let departureFees = 0;
  for (const f of flights) {
    const type = AIRCRAFT_TYPES[f.type];
    if (!f.overnight && f.arrivalMinute >= HOURS.dusk && !nightRunway(type.size)) continue; // diverts at dusk: no fees
    if (!(f.overnight && f.arrivalFeePaid !== false)) arrivalFees += fee(f);
    const ready =
      (f.overnight ? HOURS.operationsStart : f.arrivalMinute) +
      TIMINGS.turnaroundMinutes[type.size] * run.modifiers.turnaroundFactor * (f.turnaroundBonus ?? 1);
    if (ready < HOURS.dusk || nightRunway(type.size)) departureFees += fee(f);
  }
  const fees = arrivalFees + departureFees;
  const cost = upkeep(run);
  return { arrivalFees, departureFees, fees, upkeep: cost, net: fees - cost, moneyAfter: run.money + fees - cost };
}

/**
 * The Live Day simulation for the current Day: last night's aircraft plus today's Schedule. `salt` (forecasts only)
 * plays the same Schedule with other luck: other Incidents, wind and Twist timing.
 */
export function startLiveDay(run: RunState, salt = 0): Simulation {
  const plan = dayPlan(run);
  // On the first Day the Schedule's overnight aircraft stand in for "last night"; afterwards the real ones carry over.
  const today = plan.schedule.map((f) => ({ ...f, id: `D${run.dayIndex + 1}-${f.id}` }));
  const effects = simulationEffects(
    dayTwists(run),
    mixSeed(run.seed, run.dayIndex + salt * 0x10000),
    run.towerModules.weatherStation,
    hasBuilding(run, 'deIcingPad'),
  );
  return createSimulation({
    wind: { seed: mixSeed(run.seed, run.dayIndex, 0x3171d + salt), shifts: effects.windShifts },
    riskMultiplier: effects.riskMultiplier,
    windows: effects.windows,
    noLights: effects.noLights,
    taxiSpeedFactor: effects.taxiSpeedFactor,
    layout: run.layout,
    schedule: withContractBonuses(run, [...run.overnight, ...today]),
    seed: mixSeed(run.seed, run.dayIndex, 0x5eed + salt),
    money: run.money,
    radarLevel: run.towerModules.radar,
    controllerTrainingLevel: run.towerModules.controllerTraining,
    groundRadarLevel: run.towerModules.groundRadar,
    fireRescueLevel: fireRescueLevel(run),
    pauseOnEvents: true,
    askOnLowFuel: true,
    feeFactor: run.modifiers.feeFactor,
    fuelBonusMinutes: run.modifiers.fuelBonusMinutes + (hasBuilding(run, 'fuelFarm') ? 5 : 0),
    turnaroundFactor: run.modifiers.turnaroundFactor,
    cargoNightTurnaroundFactor: run.modifiers.unlocks.includes('cargoApronLighting') ? 0.8 : 1,
    blockageFactor: run.modifiers.blockageFactor,
    cooldownFactor: run.modifiers.cooldownFactor,
  });
}

/** At 24:00: pay Upkeep, check the Daily Quota and move to the next Day (or end the Run). */
export function endDay(run: RunState, played: Simulation, analysis?: DayAnalysis): RunState {
  const sim = settleLandings(played);
  const plan = dayPlan(run);
  const pledged = pledgeRangeOf(run);
  const quota = clampPledge(pledged, run.pledge ?? pledged.normal);
  const outcome = pledgeOutcome(pledged, quota, sim.movements);
  const quotaMet = outcome.kept;
  const pledgePaid = outcome.money;
  // stretch goals stay measured from the normal Quota
  const reached = stretchReached(stretchGoals(plan.quota, plan.demand, run.week), sim.movements);
  const stretchScore = reached.reduce((n, g) => n + g.score, 0);
  const endOfWeek = run.weekday === 6;
  const cost = upkeep(run);
  const penalties = sim.events.reduce((n, e) => n + e.cost, 0);
  const money = sim.money - cost + pledgePaid;
  const byId = new Map(sim.flights.map((f) => [f.id, f]));
  const diversionsByReason: Record<DiversionReason, number> = {
    curfew: 0,
    dark: 0,
    noRunway: 0,
    manual: 0,
    lowFuel: 0,
  };
  for (const e of sim.events) if (e.kind === 'diversion') diversionsByReason[e.reason ?? 'noRunway']++;
  const landed = { passenger: 0, cargo: 0 };
  for (const f of sim.flights) {
    if (hasLanded(f)) landed[AIRCRAFT_TYPES[f.type].purpose]++;
  }
  const highlights: DayHighlight[] = sim.events
    .filter(
      (e): e is typeof e & { kind: DayHighlight['kind'] } =>
        e.kind === 'crash' || e.kind === 'incident' || e.kind === 'taxiIncident',
    )
    .map((e) => ({
      minute: e.minute,
      kind: e.kind,
      callsign: byId.get(e.flightId)?.callsign ?? e.flightId,
      aircraft: byId.get(e.flightId)?.type ?? '',
      cost: e.cost,
      ...(e.story ? { story: e.story } : {}),
    }));
  const report: DayReport = {
    week: run.week,
    weekday: run.weekday,
    quota,
    movements: sim.movements,
    fees: sim.fees,
    upkeep: cost,
    penalties,
    crashes: sim.crashes,
    diversions: sim.diversions,
    quotaMet,
    moneyAfter: money,
    net: sim.fees - cost - penalties + pledgePaid,
    landed,
    diversionsByReason,
    busiestHour: sim.movements ? sim.movementsByHour.indexOf(Math.max(...sim.movementsByHour)) : -1,
    highlights,
    ...(sim.contractFees ? { contractFees: sim.contractFees } : {}),
    ...(analysis ? { analysis } : {}),
    ...(analysis?.bottlenecks[0] ? { worst: briefOf(analysis.bottlenecks[0]) } : {}),
    flights: sim.flights.filter((f) => !f.overnight).length,
    ...(reached.length ? { stretch: { tier: reached[reached.length - 1]!.tier, score: stretchScore } } : {}),
    ...(quota !== plan.quota
      ? {
          pledge: {
            normal: pledged.normal,
            met: outcome.met,
            money: outcome.money,
            score: outcome.score,
            relief: outcome.relief,
          },
        }
      : {}),
  };
  const won = quotaMet && !run.endless && endOfWeek && run.week === WEEKS_TO_WIN;
  // A won Week (but not the last of the four) earns a pick of Airline Contracts
  const offer =
    quotaMet && endOfWeek && !won && (run.endless || run.week <= CONTRACT_RULES.lastRegularWeek)
      ? offerContracts({
          seed: run.seed,
          week: run.week,
          signed: run.contracts ?? [],
          unlocks: run.modifiers.unlocks,
          hasLitRunway: hasNightRunway(run),
        })
      : null;
  return {
    ...run,
    bonusTwist: false,
    pledge: null,
    bossRelief:
      run.weekday === BOSS_DAY || outcome.wipesRelief ? 0 : (run.bossRelief ?? 0) + outcome.relief,
    status: !quotaMet ? 'lost' : won ? 'won' : 'planning',
    dayIndex: run.dayIndex + 1,
    week: endOfWeek ? run.week + 1 : run.week,
    weekday: endOfWeek ? 0 : run.weekday + 1,
    money,
    inDebt: money < 0,
    overnight: carryOver(sim),
    stats: {
      daysSurvived: run.stats.daysSurvived + (quotaMet ? 1 : 0),
      movements: run.stats.movements + sim.movements,
      fees: run.stats.fees + sim.fees,
      bonusScore:
        (run.stats.bonusScore ?? 0) + (run.bonusTwist && quotaMet ? BONUS_TWIST_SCORE_PER_WEEK * run.week : 0),
      stretchScore: (run.stats.stretchScore ?? 0) + stretchScore,
      pledgeScore: (run.stats.pledgeScore ?? 0) + outcome.score,
      spending: run.stats.spending + cost + penalties,
      crashes: run.stats.crashes + sim.crashes,
      diversions: run.stats.diversions + sim.diversions,
      largeLandings:
        run.stats.largeLandings +
        sim.flights.filter((f) => AIRCRAFT_TYPES[f.type].size === 'large' && hasLanded(f)).length,
    },
    // only the newest Day keeps its analysis
    history: [...run.history.map(({ analysis: _dropped, ...older }) => older), report],
    contractOffer: offer?.length ? offer : null,
    contractRerolls: 0,
  };
}

/** The Week whose win the open Contract offer rewards. */
const offerWeek = (run: RunState) => run.history[run.history.length - 1]?.week ?? Math.max(1, run.week - 1);

/** What rerolling the open Contract offer costs now (null: no offer open). */
export function contractRerollPrice(run: RunState): number | null {
  return run.contractOffer ? rerollPrice(offerWeek(run), run.contractRerolls ?? 0) : null;
}

/** The offer a reroll would bring (no offer open: none). */
function rerolledOffer(run: RunState): ContractRef[] | null {
  if (!run.contractOffer) return null;
  return offerContracts({
    seed: run.seed,
    week: offerWeek(run),
    reroll: (run.contractRerolls ?? 0) + 1,
    exclude: run.contractOffer,
    signed: run.contracts ?? [],
    unlocks: run.modifiers.unlocks,
    hasLitRunway: hasNightRunway(run),
  });
}

/** Whether a reroll would bring any Contract not on the offer now (late in Endless few may be left). */
export function canRerollContracts(run: RunState): boolean {
  const next = rerolledOffer(run);
  return !!next && next.some((c) => !run.contractOffer!.some((o) => o.id === c.id));
}

/** Pays for three new Contracts in place of the offer (none of the ones shown, while there are enough others). */
export function rerollContracts(run: RunState): RunState {
  const price = contractRerollPrice(run);
  if (price === null) throw new Error('No Contract offer to reroll');
  if (run.money < price) throw new Error('Not enough money to reroll');
  if (!canRerollContracts(run)) throw new Error('No other Contracts left to offer');
  return {
    ...run,
    money: run.money - price,
    contractOffer: rerolledOffer(run),
    contractRerolls: (run.contractRerolls ?? 0) + 1,
    stats: { ...run.stats, spending: run.stats.spending + price },
  };
}

/** Signs one of the Contracts on offer: its one-off money or free Land Plot now, its traffic and fees from the next Day. */
export function signContract(run: RunState, index: number): RunState {
  const ref = run.contractOffer?.[index];
  if (!ref) throw new Error('No such Contract on offer');
  const def = contractDef(ref.id);
  const money = run.money + (def.money?.(ref.tier) ?? 0);
  return {
    ...run,
    money,
    inDebt: money < 0,
    contractOffer: null,
    contracts: [...(run.contracts ?? []), ref],
    freePlots: (run.freePlots ?? 0) + (def.freePlots ?? 0),
  };
}

/** Turns the offer down for a little money. */
export function skipContracts(run: RunState): RunState {
  if (!run.contractOffer) return run;
  const money = run.money + CONTRACT_RULES.skipMoney;
  return { ...run, money, inDebt: money < 0, contractOffer: null };
}

/** After a win: keep playing into Endless Mode. */
export function continueEndless(run: RunState): RunState {
  if (run.status !== 'won') return run;
  return { ...run, status: 'planning', endless: true };
}

/**
 * Movements the current Day is likely to bring, from `trials` plays of it with other luck (no Player input): the
 * lowest, the middle and the highest. What a Plan Mode forecast for the Quota Pledge could show.
 */
export function forecastMovements(
  run: RunState,
  trials = 3,
  play: (run: RunState, salt: number) => RunState = playDay,
): { low: number; mid: number; high: number } {
  const results = Array.from({ length: trials }, (_, i) => play(run, i + 1).history.at(-1)!.movements).sort(
    (a, b) => a - b,
  );
  return { low: results[0]!, mid: results[Math.floor(trials / 2)]!, high: results[trials - 1]! };
}

/** Plays the current Day to the end without any Player input (tests, autoplay). */
export function playDay(run: RunState, salt = 0): RunState {
  let sim = startLiveDay(run, salt);
  while (sim.clock.minute < 24 * 60)
    sim = sim.pendingAlert ? acknowledgeAlert(sim) : daySettled(sim) ? finishDay(sim) : stepSimulation(sim);
  return endDay(run, sim);
}

export function runScore(run: RunState): number {
  return (
    run.stats.daysSurvived * SCORE.perDay +
    run.stats.movements * SCORE.perMovement +
    run.stats.fees +
    (run.stats.bonusScore ?? 0) +
    (run.stats.stretchScore ?? 0) +
    (run.stats.pledgeScore ?? 0)
  );
}

export function airMiles(run: RunState): number {
  return Math.floor(runScore(run) * SCORE.milesPerScore);
}

function bonusTwistFor(seed: number, week: number, weekday: number, existing: readonly Twist[]): Twist {
  const rng = createRandom(mixSeed(seed, week, weekday, 0xb0b));
  const families = FAMILIES.filter((f) => !existing.some((t) => t.family === f));
  return describeTwist(
    { family: rng.pick(families.length ? families : FAMILIES), severity: Math.min(3, week + 1) },
    false,
  );
}

/** One line that pins down where a Run is, for bug reports: replay with the same seed (`?seed=` or the Main Menu). */
export function runInfo(run: RunState, build: string): string {
  return `Seed ${run.seed} · Week ${run.week} · ${WEEKDAY_NAMES[run.weekday]} · Day ${run.dayIndex + 1}${run.endless ? ' · Endless' : ''}${run.daily ? ` · Daily ${run.daily}` : ''} · build ${build}`;
}

/** The largest Run Seed: the random rolls use 32 bits, so a larger number would replay a smaller seed's Run. */
export const MAX_SEED = 0xffff_ffff;

/**
 * Reads a seed typed or pasted by the Player: "42", "Seed 42" or a whole bug-report line ("Seed 42 · Week 1 · …").
 * Anything else ("1.5", "-42", "12abc") is no seed rather than some other one; so is a number out of range.
 */
export function parseSeed(text: string | null | undefined): number | null {
  const m = /^\s*(?:seed\s*)?(\d+)\s*(?:·.*)?$/i.exec(text ?? '');
  const n = m ? Number(m[1]) : Number.NaN;
  return Number.isSafeInteger(n) && n > 0 && n <= MAX_SEED ? n : null;
}
