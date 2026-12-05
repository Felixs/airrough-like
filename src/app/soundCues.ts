/**
 * Sound feedback for the Live Day: which sounds a step of the Simulation calls for (a tick per Movement, a radio
 * squelch when an aircraft is cleared to land or take off, a chime for an alert, a fanfare when the Quota or a Stretch
 * goal is reached) and the ATC lines the Tower may read out ("Lufthansa 347, runway 09, cleared to land."). Pure: the
 * player in `audio/sfx.ts` decides how often to actually play and speak them.
 */
import { runwayNames } from '../sim/layout';
import type { StretchGoal } from '../sim/stretch';
import type { Simulation } from '../sim/simTypes';

export type Cue = 'movement' | 'radio' | 'alert' | 'crash' | 'quotaMet' | 'stretch';

export interface AtcLine {
  readonly text: string;
  /** Urgent lines (Go-Around, Mayday) are read even when routine ones are skipped. */
  readonly urgent: boolean;
}

export interface StepSounds {
  readonly cues: Cue[];
  readonly lines: AtcLine[];
}

const ALERTS = new Set(['goAround', 'rejectedTakeoff', 'incident', 'taxiIncident', 'lowFuel', 'mayday', 'diversion']);

/** The sounds one step of the Live Day calls for, from the Simulation before and after it. */
export function stepSounds(
  prev: Simulation,
  next: Simulation,
  quota: number,
  stretch: readonly StretchGoal[] = [],
): StepSounds {
  const cues: Cue[] = [];
  const lines: AtcLine[] = [];
  for (let i = prev.movements; i < next.movements; i++) cues.push('movement');
  if (prev.movements < quota && next.movements >= quota) cues.push('quotaMet');
  else if (stretch.some((g) => prev.movements < g.movements && next.movements >= g.movements)) cues.push('stretch');

  const names = runwayNames(next.layout);
  const runway = (f: Simulation['flights'][number]) => {
    const n = names[f.runway];
    return n ? (f.reverse ? n.reverse : n.forward) : null;
  };
  const before = new Map(prev.flights.map((f) => [f.id, f.phase]));
  for (const f of next.flights) {
    const was = before.get(f.id);
    if (was === f.phase) continue;
    const name = f.spoken ?? f.callsign ?? f.id;
    const rw = runway(f);
    if (f.phase === 'landing' && was !== undefined) {
      cues.push('radio');
      lines.push({ text: `${name}, ${rw ? `runway ${spokenRunway(rw)}, ` : ''}cleared to land.`, urgent: false });
    } else if (f.phase === 'takeoff' && was !== undefined) {
      cues.push('radio');
      lines.push({ text: `${name}, ${rw ? `runway ${spokenRunway(rw)}, ` : ''}cleared for takeoff.`, urgent: false });
    }
  }

  const byId = new Map(next.flights.map((f) => [f.id, f]));
  for (const e of next.events.slice(prev.events.length)) {
    if (e.kind === 'crash') cues.push('crash');
    else if (ALERTS.has(e.kind) && !(e.kind === 'diversion' && (e.reason === 'manual' || e.reason === 'lowFuel')))
      cues.push('alert');
    const f = byId.get(e.flightId);
    const name = f?.spoken ?? f?.callsign ?? e.flightId;
    if (e.kind === 'goAround') lines.push({ text: `${name}, go around.`, urgent: true });
    if (e.kind === 'mayday') lines.push({ text: `${name}, Mayday acknowledged, you are number one.`, urgent: true });
  }
  return { cues, lines };
}

const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
const SIDE: Record<string, string> = { L: 'left', R: 'right', C: 'center' };

/** A Runway designator as ATC says it: "09L" → "zero nine left". */
export function spokenRunway(designator: string): string {
  const m = /^(\d+)([LRC]?)$/.exec(designator);
  if (!m) return designator;
  const digits = [...m[1]!].map((d) => DIGITS[Number(d)]).join(' ');
  return m[2] ? `${digits} ${SIDE[m[2]]}` : digits;
}
