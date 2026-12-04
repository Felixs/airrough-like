/**
 * The Live Day's tuning tables (timings, hours, ATC, safety, Emergency Actions, Alerts) and the formulas built
 * directly on them. The balance lab overrides these tables by name.
 */
import { DAY_END_MINUTE } from './clock';
import type { SizeClass, SupportRole } from './layout';
import { mixSeed } from './random';
import type { SimEvent } from './simTypes';

/** Timings *(first guess, from the prototypes)*. */
export const TIMINGS = {
  /** Straight-line taxi speed of Small and Medium aircraft. */
  taxiTilesPerMinute: 6,
  /** Taxi speed by Size Class on straight Taxiway (wide-bodies taxi a little slower). */
  taxiSpeedFactor: { small: 1, medium: 1, large: 0.85 },
  /**
   * A tile where the route turns costs this many tiles' worth of time: everyone slows down for a turn (real airliners
   * taxi at ~20 kt straight and ~10 kt in turns), the larger the aircraft the more.
   */
  turnTileCost: { small: 1.3, medium: 1.6, large: 2 },
  turnaroundMinutes: { small: 25, medium: 40, large: 60 },
  /** A Stand not attached to its building turns aircraft round this much slower per tile of gap, up to the most. */
  standDistancePerTile: 0.15,
  standDistanceMax: 1,
  /** Arrival Fee is paid when unloading finishes, this far into the Turnaround. */
  unloadShare: 0.4,
} as const;

/** The Day's operating hours (minutes after midnight). */
export const HOURS = {
  /** No Movements before this (Curfew ends). */
  operationsStart: 6 * 60,
  /** From now on only Lit or ILS Runways can be used. */
  dusk: 20 * 60,
  /** No new arrivals enter Holding after this. */
  holdingCloses: 22 * 60,
  /** Anything still airborne is Diverted (Curfew). */
  curfew: DAY_END_MINUTE,
} as const;

/** ATC rules *(first guess, from the prototypes)*. */
export const ATC = {
  fuelReserveMinutes: { small: 40, medium: 45, large: 55 },
  /** Below this an aircraft is low-fuel and gets landing priority. */
  lowFuelMinutes: 10,
  /** A departure that has held short this long goes before normal arrivals. */
  departureMaxWaitMinutes: 3,
  radarBase: 2,
  radarPerLevel: 2,
  /** Runway Separation at the lowest and highest Tower levels. */
  separation: { landing: [4, 2], takeoff: [3, 1.5] },
  maxModuleLevel: 5,
  /** A Holding aircraft this low on fuel is Diverted if no Runway that fits it is usable. */
  minimumFuelMinutes: 5,
} as const;

/** Errors and safety *(first guess, from the prototypes)*. */
export const SAFETY = {
  atcErrorChance: 0.0125,
  /** ATC Error chance drops this share per Controller Training level above 1. */
  trainingReduction: 0.15,
  /** ATC Error chance rises this share per aircraft over Radar capacity. */
  overRadarIncrease: 0.4,
  pilotErrorChance: 0.0075,
  surfacePilotFactor: { grass: 1.3, asphalt: 1, lit: 1, ils: 0.6 },
  landingOutcomes: { goAround: 0.8, incident: 0.19 },
  takeoffOutcomes: { rejectedTakeoff: 0.85, incident: 0.14 },
  /**
   * How long Incidents and Crashes block their Runway or Taxiway, in minutes, by Size Class (before Fire & Rescue).
   * Each one varies by ±`blockSpread` around it. Nothing costs money: the blockage is the whole penalty.
   */
  blockMinutes: {
    taxiIncident: { small: 10, medium: 15, large: 20 },
    incident: { small: 15, medium: 20, large: 30 },
    crash: { small: 45, medium: 60, large: 90 },
  },
  blockSpread: 0.3,
  /** Blockage multiplier by Fire & Rescue Station level 0–5. */
  fireRescueFactor: [1, 0.75, 0.55, 0.4, 0.3, 0.2],
  /** Taxiway Incident chance per step for each extra aircraft taxiing at the same time. */
  taxiIncidentPerAircraft: 0.0005,
  /** Ground Radar lowers Taxiway Incidents by this share per level above 1. */
  groundRadarReduction: 0.15,
} as const;

/** Emergency Actions *(first guess)*. */
export const ACTIONS = {
  rushTurnaround: { cooldownMinutes: 90, needs: 'rampAgentStation' },
  manualDivert: { cooldownMinutes: 60, needs: 'adminOffice' },
  priorityLanding: { cooldownMinutes: 90, needs: 'airlineOffice' },
} as const satisfies Record<string, { cooldownMinutes: number; needs: SupportRole | null }>;

export type ActionId = keyof typeof ACTIONS;

export const ACTION_IDS = Object.keys(ACTIONS) as ActionId[];

/** How much of the Turnaround a Rush Turnaround keeps. */
export const ACTION_EFFECTS = { rushTurnaroundFactor: 0.5 } as const;

/** Radar levels that unlock the automatic pauses. */
export const ALERTS = {
  atcEmergencyRadar: 3,
  pilotEmergencyRadar: 4,
  secondRollBase: 0.5,
  secondRollPerTraining: 0.1,
} as const;

/** Chance the Emergency Alert's second roll avoids the Crash. */
export function secondRollChance(controllerTrainingLevel: number): number {
  return Math.min(1, ALERTS.secondRollBase + ALERTS.secondRollPerTraining * (controllerTrainingLevel - 1));
}

/** Events that pause the Day with an info pop-up when pauseOnEvents is on. */
export const PAUSING_EVENTS: ReadonlySet<SimEvent['kind']> = new Set([
  'incident',
  'taxiIncident',
  'crash',
  'diversion',
]);

export type LandingOutcome = 'goAround' | 'incident' | 'crash';

export type TakeoffOutcome = 'rejectedTakeoff' | 'incident' | 'crash';

/** What an error at landing becomes, for a uniform roll in [0, 1). */
export function landingOutcome(roll: number): LandingOutcome {
  const o = SAFETY.landingOutcomes;
  return roll < o.goAround ? 'goAround' : roll < o.goAround + o.incident - 1e-12 ? 'incident' : 'crash';
}

/** What an error at takeoff becomes, for a uniform roll in [0, 1). */
export function takeoffOutcome(roll: number): TakeoffOutcome {
  const o = SAFETY.takeoffOutcomes;
  return roll < o.rejectedTakeoff
    ? 'rejectedTakeoff'
    : roll < o.rejectedTakeoff + o.incident - 1e-12
      ? 'incident'
      : 'crash';
}

/**
 * Minutes an Incident or Crash blocks its Runway or Taxiway before Fire & Rescue: by Size Class, times 0.7–1.3 from
 * the event itself (seed, flight, minute), so it draws nothing from the Day's random rolls.
 */
export function blockageMinutes(
  kind: keyof typeof SAFETY.blockMinutes,
  size: SizeClass,
  seed: number,
  flightId: string,
  minute: number,
): number {
  let h = 0;
  for (let i = 0; i < flightId.length; i++) h = Math.imul(h ^ flightId.charCodeAt(i), 16777619) >>> 0;
  const u = mixSeed(seed, h, Math.round(minute * 4), kind.length) / 2 ** 32;
  return SAFETY.blockMinutes[kind][size] * (1 - SAFETY.blockSpread + 2 * SAFETY.blockSpread * u);
}

/** Chance per step of a Taxiway Incident with `taxiing` aircraft on the Taxiways. */
export function taxiIncidentChance(taxiing: number, groundRadarLevel: number): number {
  const reduction = Math.max(0, 1 - SAFETY.groundRadarReduction * (groundRadarLevel - 1));
  return Math.max(0, taxiing - 1) * SAFETY.taxiIncidentPerAircraft * reduction;
}

/**
 * Runway Separation in minutes: how long a landing or takeoff occupies the Runway.
 * Linear in (Radar + Controller Training − 2), from Level 1 + 1 to Level 5 + 5.
 */
export function runwaySeparation(
  radarLevel: number,
  controllerTrainingLevel: number,
): { landing: number; takeoff: number } {
  const span = 2 * (ATC.maxModuleLevel - 1);
  const t = Math.min(1, Math.max(0, (radarLevel + controllerTrainingLevel - 2) / span));
  const lerp = ([a, b]: readonly [number, number]) => a + (b - a) * t;
  return { landing: lerp(ATC.separation.landing), takeoff: lerp(ATC.separation.takeoff) };
}
