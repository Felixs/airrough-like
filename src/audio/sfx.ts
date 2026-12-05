import type { AtcLine, Cue } from '../app/soundCues';

/**
 * Sound effects, synthesised live with Web Audio (no audio files): a soft cash tick per Movement, a radio squelch for
 * each clearance, a two-note chime for alerts, a low warble for a Crash and a little fanfare when the Quota or a
 * Stretch goal is reached. The ATC lines are read by the browser's speech synthesis, now and then (see SFX_PACE).
 * Nothing plays until the first click or key press (browsers block sound before that) or while the tab is hidden.
 */
export const SFX_PACE = {
  /** At most one tick per this many ms, so 8× doesn't turn into a buzz. */
  tickMs: 90,
  /** At most one squelch per this many ms. */
  radioMs: 400,
  /** A routine clearance is read only if nothing was read for this many ms. */
  routineGapMs: 20_000,
  /** An urgent line (Go-Around, Mayday) waits at least this long after the last line. */
  urgentGapMs: 3_000,
} as const;

/** Whether to read an ATC line now, given when the last one started and whether one is still being read. */
export function shouldSpeak(line: AtcLine, now: number, lastAt: number, speaking: boolean): boolean {
  if (speaking) return false;
  return now - lastAt >= (line.urgent ? SFX_PACE.urgentGapMs : SFX_PACE.routineGapMs);
}

export class SfxPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.6;
  private voiceOn = true;
  private hidden = false;
  private lastTick = -Infinity;
  private lastRadio = -Infinity;
  private lastLine = -Infinity;

  /** Call on a user gesture: creates the audio context. */
  unlock(): void {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.gainFor(this.volume);
    this.master.connect(this.ctx.destination);
    const length = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  }

  /** 0…1; 0 silences the effects and the voice. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(this.gainFor(this.volume), this.ctx.currentTime, 0.05);
  }

  setVoice(on: boolean): void {
    this.voiceOn = on;
    if (!on) this.stopSpeaking();
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) this.stopSpeaking();
  }

  /** Plays the sounds of one Live Day step. */
  play(cues: readonly Cue[], lines: readonly AtcLine[] = []): void {
    const ctx = this.ctx;
    if (!ctx || this.hidden || this.volume === 0) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const now = performance.now();
    const t = ctx.currentTime + 0.01;
    // the bigger news drowns out the small: a fanfare or alarm instead of the tick that came with it
    if (cues.includes('quotaMet')) this.fanfare(t, [72, 76, 79, 84]);
    else if (cues.includes('stretch')) this.fanfare(t, [76, 79, 84]);
    else if (cues.includes('crash')) this.warble(t);
    else if (cues.includes('alert')) this.chime(t);
    else if (cues.includes('movement') && now - this.lastTick >= SFX_PACE.tickMs) {
      this.lastTick = now;
      this.tick(t);
    }
    if (cues.includes('radio') && now - this.lastRadio >= SFX_PACE.radioMs) {
      this.lastRadio = now;
      this.squelch(t);
    }
    if (this.voiceOn) {
      const speaking = typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking;
      const line = lines.find((l) => l.urgent) ?? lines[0];
      if (line && shouldSpeak(line, now, this.lastLine, speaking)) {
        this.lastLine = now;
        this.speak(line.text);
      }
    }
  }

  private gainFor(v: number) {
    return v * v * 0.5;
  }

  private speak(text: string): void {
    if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    u.rate = 1.15;
    u.pitch = 0.9;
    u.volume = Math.min(1, this.volume * 1.2);
    const english = speechSynthesis.getVoices().find((v) => v.lang.startsWith('en'));
    if (english) u.voice = english;
    speechSynthesis.speak(u);
  }

  private stopSpeaking(): void {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }

  private note(hz: number, t: number, length: number, gain: number, type: OscillatorType = 'triangle'): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(g).connect(this.master!);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  /** A soft coin tick. */
  private tick(t: number): void {
    this.note(1_760, t, 0.06, 0.12, 'square');
    this.note(2_637, t + 0.03, 0.08, 0.08, 'square');
  }

  /** Radio squelch: a short burst of band-passed noise. */
  private squelch(t: number): void {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2_200;
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(filter).connect(g).connect(this.master!);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.15);
  }

  /** Two-note alert chime (like a cockpit's). */
  private chime(t: number): void {
    this.note(988, t, 0.35, 0.22, 'sine');
    this.note(784, t + 0.18, 0.45, 0.22, 'sine');
  }

  /** A low, wavering alarm for a Crash. */
  private warble(t: number): void {
    for (let i = 0; i < 4; i++) this.note(i % 2 ? 330 : 440, t + i * 0.16, 0.18, 0.2, 'sawtooth');
  }

  /** Rising arpeggio. */
  private fanfare(t: number, midi: readonly number[]): void {
    for (const [i, m] of midi.entries())
      this.note(440 * 2 ** ((m - 69) / 12), t + i * 0.09, i === midi.length - 1 ? 0.6 : 0.2, 0.2);
  }
}
