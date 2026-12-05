import { describe, expect, it } from 'vitest';
import { startLiveDay, startRun } from '../sim/run';
import type { Flight, SimEvent, Simulation } from '../sim/simTypes';
import { stretchGoals } from '../sim/stretch';
import { shouldSpeak, SFX_PACE } from '../audio/sfx';
import { spokenRunway, stepSounds } from './soundCues';

const base = () => startLiveDay(startRun(5));
const withFlight = (sim: Simulation, patch: Partial<Flight>): Simulation => {
  const [first, ...rest] = sim.flights;
  return { ...sim, flights: [{ ...first!, ...patch }, ...rest] };
};
const event = (kind: SimEvent['kind'], flightId: string, extra: Partial<SimEvent> = {}): SimEvent => ({
  minute: 400,
  kind,
  flightId,
  cost: 0,
  ...extra,
});

describe('Sound cues', () => {
  it('ticks once per Movement and plays a fanfare when the Quota is reached', () => {
    const prev = { ...base(), movements: 38 };
    const s = stepSounds(prev, { ...prev, movements: 40 }, 40);
    expect(s.cues.filter((c) => c === 'movement')).toHaveLength(2);
    expect(s.cues).toContain('quotaMet');
    expect(stepSounds({ ...prev, movements: 41 }, { ...prev, movements: 42 }, 40).cues).not.toContain('quotaMet');
  });

  it('plays the shorter fanfare for a Stretch goal', () => {
    const goals = stretchGoals(40, 30, 1); // Bronze at 46
    const prev = { ...base(), movements: 45 };
    expect(stepSounds(prev, { ...prev, movements: 46 }, 40, goals).cues).toContain('stretch');
  });

  it('squelches the radio and reads the clearance when an aircraft is cleared to land or take off', () => {
    const sim = base();
    const f = sim.flights[0]!;
    const prev = withFlight(sim, { phase: 'holding', runway: 0, reverse: false, spoken: 'Lufthansa 347' });
    const s = stepSounds(prev, withFlight(prev, { phase: 'landing' }), 99);
    expect(s.cues).toContain('radio');
    expect(s.lines).toEqual([{ text: 'Lufthansa 347, runway zero nine, cleared to land.', urgent: false }]);
    const out = withFlight(prev, { phase: 'holdShort', reverse: true });
    expect(stepSounds(out, withFlight(out, { phase: 'takeoff' }), 99).lines[0]!.text).toBe(
      'Lufthansa 347, runway two seven, cleared for takeoff.',
    );
    expect(f.id).toBeTruthy();
  });

  it('chimes for alerts, warbles for a Crash, and reads Go-Arounds and Maydays as urgent', () => {
    const sim = withFlight(base(), { spoken: 'Condor 2104' });
    const id = sim.flights[0]!.id;
    const withEvents = (...events: SimEvent[]) => stepSounds(sim, { ...sim, events: [...sim.events, ...events] }, 99);
    expect(withEvents(event('goAround', id))).toEqual({
      cues: ['alert'],
      lines: [{ text: 'Condor 2104, go around.', urgent: true }],
    });
    expect(withEvents(event('crash', id)).cues).toEqual(['crash']);
    expect(withEvents(event('mayday', id)).lines[0]!.urgent).toBe(true);
    // a Diversion the Player chose is no alert
    expect(withEvents(event('diversion', id, { reason: 'manual' })).cues).toEqual([]);
    expect(withEvents(event('runwayChange', id)).cues).toEqual([]);
  });

  it('says Runways the ATC way', () => {
    expect(spokenRunway('09L')).toBe('zero nine left');
    expect(spokenRunway('27')).toBe('two seven');
    expect(spokenRunway('18C')).toBe('one eight center');
  });

  it('reads routine lines only now and then, urgent ones sooner, never over another', () => {
    const routine = { text: 'x', urgent: false };
    const urgent = { text: 'y', urgent: true };
    expect(shouldSpeak(routine, 10_000, 0, false)).toBe(false);
    expect(shouldSpeak(routine, SFX_PACE.routineGapMs, 0, false)).toBe(true);
    expect(shouldSpeak(urgent, 5_000, 0, false)).toBe(true);
    expect(shouldSpeak(urgent, 5_000, 0, true)).toBe(false);
  });
});
