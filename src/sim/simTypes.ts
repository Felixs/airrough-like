/**
 * The Live Day simulation's data: flights, the Simulation itself, and its events.
 */
import type { AircraftTypeId } from './aircraft';
import type { Day } from './clock';
import type { AirportLayout } from './layout';
import type { ActionId, LandingOutcome, TakeoffOutcome } from './simTuning';
import type { TaxiNetwork, Tile } from './taxi';
import type { Wind, WindSetup } from './wind';

export interface PendingAlert {
  /** fuel/emergency: Radar-driven alerts; event: an Incident, Crash or Diversion just happened. */
  readonly kind: 'fuel' | 'emergency' | 'event';
  readonly flightId: string;
  readonly minute: number;
  /** For 'event': what happened in that moment. */
  readonly events?: readonly SimEvent[];
}

export interface ScheduledFlight {
  readonly id: string;
  /** ATC callsign shown to the Player, e.g. "LH 347"; falls back to the id. */
  readonly callsign?: string;
  /** Spoken form, e.g. "Lufthansa 347". */
  readonly spoken?: string;
  readonly type: AircraftTypeId;
  readonly arrivalMinute: number;
  /** Parked overnight: starts the Day on a Stand with unloading done. */
  readonly overnight?: boolean;
  /** Fuel Reserve on arrival in minutes; defaults by Size Class. */
  readonly fuelMinutes?: number;
  /** Overnight aircraft only: whether yesterday's unloading finished (default true). */
  readonly arrivalFeePaid?: boolean;
  /** × its fees from Airline Contracts (default 1). */
  readonly feeBonus?: number;
  /** × its Turnaround from Airline Contracts (default 1). */
  readonly turnaroundBonus?: number;
}

export type FlightPhase =
  | 'scheduled'
  | 'holding'
  | 'landing'
  | 'taxiIn'
  | 'inBay'
  | 'onStand'
  | 'taxiOut'
  | 'holdShort'
  | 'takeoff'
  | 'departed'
  | 'crashed'
  | 'diverted';

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Flight extends ScheduledFlight {
  readonly phase: FlightPhase;
  /** Minute the current phase started. */
  readonly phaseStart: number;
  readonly standId: string | null;
  /** Holding Bay reserved or used while waiting for a Stand. */
  readonly bayId: string | null;
  /** Position in landing order (1 = first to land today); 0 before landing. */
  readonly landedSeq: number;
  readonly route: readonly Tile[];
  /** Tiles travelled along `route`. */
  readonly routeProgress: number;
  readonly unloaded: boolean;
  /** Fuel Reserve left; counts down while Holding. */
  readonly fuelMinutes: number;
  /** Index (into layout.runways) of the Runway it is using or taxiing to; -1 when none. */
  readonly runway: number;
  /** Direction of its current landing or takeoff (true = 27 / 36). */
  readonly reverse: boolean;
  /** Error result rolled when the current landing or takeoff started. */
  readonly pendingOutcome: LandingOutcome | TakeoffOutcome | null;
  /** Stopped on the Taxiway by an Incident until this minute. */
  readonly stoppedUntil: number;
  /** The Runway exit a landing aircraft will take (set when it is cleared to land). */
  readonly exitTile?: Tile | null;
  /** Since when it has been waiting in line in front of a Taxiway closed by an Incident (unset while it can move). */
  readonly waitingSince?: number;
  /** Which error caused the pending outcome. */
  readonly pendingCause: 'atc' | 'pilot' | null;
  /** Priority Landing: first in the landing queue. */
  readonly priority: boolean;
  /** Rush Turnaround: shorter Turnaround on its Stand. */
  readonly rushed: boolean;
  /** Where a departure holds short and lines up (an intersection, when that is a shorter taxi); null = full length. */
  readonly holdTile: Tile | null;
  /** World position (units) and heading in degrees (0 = north, 90 = east); null when not on the airfield. */
  readonly position: Point | null;
  readonly heading: number;
  /** How high it flies, 0 (on the ground) … 1 (leaving the airfield), for drawing the climb and descent. */
  readonly altitude: number;
}

export interface Simulation {
  readonly layout: AirportLayout;
  readonly network: TaxiNetwork;
  readonly clock: Day;
  readonly seed: number;
  readonly money: number;
  /** Landings and takeoffs handled today. */
  readonly movements: number;
  /** Arrival and Departure Fees earned today. */
  readonly fees: number;
  /** The part of today's fees that Airline Contracts added. */
  readonly contractFees?: number;
  /** Movements by hour of the Day (index 0–23). */
  readonly movementsByHour: readonly number[];
  /** Crashes today. */
  readonly crashes: number;
  readonly diversions: number;
  readonly landings: number;
  readonly groundRadarLevel: number;
  readonly fireRescueLevel: number;
  /** Multiplies error chances (Twists, tests). */
  readonly riskMultiplier: number;
  readonly windows: readonly RunwayWindow[];
  readonly noLights: boolean;
  readonly taxiSpeedFactor: number;
  readonly feeFactor: number;
  readonly cooldownFactor: number;
  readonly turnaroundFactor: number;
  readonly cargoNightTurnaroundFactor: number;
  readonly blockageFactor: number;
  readonly pauseOnEvents: boolean;
  /** Ask the Player at low fuel: divert, or declare a Mayday (on in a played Live Day; off in a bare simulation). */
  readonly askOnLowFuel: boolean;
  /** Per Runway (layout order): can't be used before this minute (Crash, Incident, Twist). */
  readonly runwayBlockedUntil: readonly number[];
  /** Everything notable that happened today, oldest first. */
  readonly events: readonly SimEvent[];
  /** Minute each Emergency Action is ready again. */
  readonly cooldownUntil: Readonly<Record<ActionId, number>>;
  /** Aircraft that declared a Mayday, in order: every Runway stops for them until they are down. */
  readonly mayday: readonly string[];
  /** A Fuel or Emergency Alert waiting for the Player; the Day is paused until it is handled. */
  readonly pendingAlert: PendingAlert | null;
  readonly radarLevel: number;
  readonly controllerTrainingLevel: number;
  /** Per Runway: occupied by a Movement until this minute (Runway Separation). */
  readonly runwayBusyUntil: readonly number[];
  /** Per Runway: landing in its reverse direction (27 / 36) because of the wind. */
  readonly runwayReverse: readonly boolean[];
  /** Per Runway: changing direction until this minute (no new Movements). */
  readonly changeoverUntil: readonly number[];
  /** Wind every 30 minutes; empty means calm (Runways keep 09 / 18). */
  readonly wind: readonly Wind[];
  /** Stand id → flight id currently using (or reserved for) it. */
  readonly standOccupant: Readonly<Record<string, string>>;
  /** Holding Bay id → flight id using (or reserved for) it. */
  readonly bayOccupant: Readonly<Record<string, string>>;
  readonly flights: readonly Flight[];
}

/** A stretch of the Day when Runways are closed, or take landings only with ILS (Twists). */
export interface RunwayWindow {
  readonly kind: 'closed' | 'ilsOnly';
  readonly from: number;
  readonly to: number;
  /** Runway index; all Runways when left out. */
  readonly runway?: number;
}

export interface SimEvent {
  readonly minute: number;
  readonly kind:
    | 'lowFuel'
    | 'mayday'
    | 'goAround'
    | 'rejectedTakeoff'
    | 'incident'
    | 'taxiIncident'
    | 'crash'
    | 'diversion'
    | 'runwayChange';
  readonly flightId: string;
  /** Money paid: always 0 now (Incidents and Crashes cost nothing); kept for saves. */
  readonly cost: number;
  /** Why a Diversion happened. */
  readonly reason?: DiversionReason;
  /** What went wrong, in a line (Go-Arounds, Rejected Takeoffs, Incidents, Crashes); flavour only. */
  readonly story?: string;
  /** Until when an Incident or Crash blocks its Runway or Taxiway. */
  readonly blockedUntil?: number;
}

export type DiversionReason = 'curfew' | 'dark' | 'noRunway' | 'manual' | 'lowFuel';

export interface SimulationSetup {
  /** Seeded wind for the Day; leave out for calm air. */
  readonly wind?: WindSetup;
  readonly layout: AirportLayout;
  readonly schedule: readonly ScheduledFlight[];
  readonly seed: number;
  readonly money?: number;
  /** Radar Tower Module level, 1–5. */
  readonly radarLevel?: number;
  /** Controller Training Tower Module level, 1–5. */
  readonly controllerTrainingLevel?: number;
  /** Ground Radar Tower Module level, 1–5. */
  readonly groundRadarLevel?: number;
  /** Fire & Rescue Station level, 0 (none) to 5. */
  readonly fireRescueLevel?: number;
  readonly riskMultiplier?: number;
  /** Closes every Runway until this minute. */
  readonly runwayBlockedUntil?: number;
  readonly windows?: readonly RunwayWindow[];
  /** Runway lights and ILS out (Power outage). */
  readonly noLights?: boolean;
  /** Multiplies taxi speed (Taxiway works). */
  readonly taxiSpeedFactor?: number;
  /** Pause with an info pop-up on Incidents, Crashes and Diversions (the game; tests leave it off). */
  readonly pauseOnEvents?: boolean;
  readonly askOnLowFuel?: boolean;
  /** Boosts from meta-progression. */
  readonly feeFactor?: number;
  readonly fuelBonusMinutes?: number;
  readonly cooldownFactor?: number;
  readonly turnaroundFactor?: number;
  /** Cargo Turnarounds after dusk (Cargo apron lighting). */
  readonly cargoNightTurnaroundFactor?: number;
  /** Multiplies how long Crashes and Incidents block a Runway. */
  readonly blockageFactor?: number;
}

export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type MutableSim = Omit<
  Mutable<Simulation>,
  | 'standOccupant'
  | 'bayOccupant'
  | 'events'
  | 'runwayBusyUntil'
  | 'runwayBlockedUntil'
  | 'runwayReverse'
  | 'changeoverUntil'
> & {
  runwayBusyUntil: number[];
  runwayReverse: boolean[];
  changeoverUntil: number[];
  runwayBlockedUntil: number[];
  standOccupant: Record<string, string>;
  bayOccupant: Record<string, string>;
  events: SimEvent[];
};
