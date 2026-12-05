/**
 * First-time Tips: the first time something happens (the first Plan Mode, the first Go-Around, the first Taxiway
 * jam…) a short card explains what it means and what to do about it. Each Tip shows once, ever (remembered in the
 * browser, not part of the Run or the Air Miles), and never pauses the Day.
 */
import type { Moment } from '../sim/analysis';
import { KEYS, readSave, writeSave, type KeyValueStore } from '../sim/save';

export type TipId =
  | 'plan'
  | 'build'
  | 'liveDay'
  | 'report'
  | 'contract'
  | 'goAround'
  | 'holding'
  | 'stands'
  | 'jam'
  | 'diversion'
  | 'crash'
  | 'incident'
  | 'taxiIncident'
  | 'mayday';

export interface Tip {
  readonly title: string;
  readonly text: string;
}

export const TIPS: Record<TipId, Tip> = {
  plan: {
    title: 'Plan Mode',
    text: 'Between Days you build and upgrade. Read the Forecast and any Money Warnings first: they say what tomorrow brings and what would lose fees.',
  },
  build: {
    title: 'Build Mode',
    text: 'Draw Taxiways by dragging, then place Stands next to them. Stands touching their Terminal or Cargo Hub turn aircraft round fastest. Nothing is built until you confirm.',
  },
  liveDay: {
    title: 'The Live Day',
    text: 'The ATC Tower handles the traffic on its own. Watch the Quota bar: handle enough Movements by midnight or the Run ends. Emergency Actions help in a pinch.',
  },
  report: {
    title: 'The Day report',
    text: '"Where the Day went" lists what held the airport back, worst first, each with a fix and a Replay of its worst stretch.',
  },
  contract: {
    title: 'Airline Contracts',
    text: 'A won Week earns a Contract: it changes which flights come for the rest of the Run and pays a bonus. Pick the one your airport is built for.',
  },
  goAround: {
    title: 'Go-Around',
    text: 'An aircraft broke off its landing and went back to Holding. Harmless now and then; ILS and better Radar make them rarer.',
  },
  holding: {
    title: 'The Holding stack is growing',
    text: 'Aircraft circle when no Runway, Stand or Holding Bay is free. More Stands or Holding Bays, or a second Runway, shorten the stack.',
  },
  stands: {
    title: 'Stands full',
    text: 'Aircraft are waiting for a kind of Stand. Build more Stands of that kind (the Day report names it), or a Holding Bay so they can wait on the ground.',
  },
  jam: {
    title: 'Taxiway jam',
    text: 'Aircraft are standing still on the Taxiways. A second Taxiway or a way round lets them pass each other.',
  },
  diversion: {
    title: 'Diversion',
    text: 'An aircraft went to another airport: its fees and Movements are lost. After 20:00 only Lit Runways take arrivals.',
  },
  crash: {
    title: 'Crash',
    text: 'A Crash closes its Runway for about an hour. The Risk Meter shows how likely errors are; Tower upgrades, ILS and a Fire & Rescue Station help.',
  },
  incident: {
    title: 'Runway Incident',
    text: 'A mishap blocks the Runway for a while. A Fire & Rescue Station clears it faster; a second Runway keeps traffic moving.',
  },
  taxiIncident: {
    title: 'Taxiway Incident',
    text: 'A ground mishap closes part of a Taxiway; others detour or wait. Ground Radar makes them rarer, Fire & Rescue clears them faster.',
  },
  mayday: {
    title: 'Mayday',
    text: 'An aircraft low on fuel lands next and every Runway stops for it. Fewer aircraft in Holding means fewer low-fuel calls.',
  },
};

/** The Tip for a Highlight-worthy moment of the Live Day. */
export const momentTip = (kind: Moment['kind']): TipId => kind;

/** Tips waiting to be shown, one at a time; each is marked seen as it shows. */
export class TipQueue {
  private readonly queue: TipId[] = [];
  private shown: TipId | null = null;

  constructor(private readonly seen: Set<TipId>) {}

  /** Something happened: its Tip waits its turn, unless it was shown before or is already waiting. */
  trigger(id: TipId): void {
    if (this.seen.has(id) || this.queue.includes(id) || this.shown === id) return;
    this.queue.push(id);
  }

  /** The Tip on screen now; takes the next one when none is. Returns whether it just changed. */
  next(): boolean {
    if (this.shown || this.queue.length === 0) return false;
    this.shown = this.queue.shift()!;
    this.seen.add(this.shown);
    return true;
  }

  get current(): TipId | null {
    return this.shown;
  }

  dismiss(): void {
    this.shown = null;
  }

  /** Every Tip shown so far (to save). */
  get seenIds(): TipId[] {
    return [...this.seen];
  }
}

const TIP_IDS = new Set(Object.keys(TIPS));

/** The Tips shown in earlier sessions (unknown ids from an older or newer game are dropped). */
export function loadSeenTips(store: KeyValueStore): Set<TipId> {
  const r = readSave(store, KEYS.tips, 1);
  if (r.kind !== 'ok' || !Array.isArray(r.data)) return new Set();
  return new Set(r.data.filter((id): id is TipId => typeof id === 'string' && TIP_IDS.has(id)));
}

export function saveSeenTips(store: KeyValueStore, ids: readonly TipId[]): void {
  writeSave(store, KEYS.tips, ids, 1);
}
