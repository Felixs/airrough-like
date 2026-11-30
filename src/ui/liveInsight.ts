import type { DayTally, Moment, ReplayWindow } from '../sim/analysis';
import { formatClock } from '../sim/clock';
import type { WaitCause } from '../sim/simulation';
import { CAUSE } from './dayAnalysis';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hhmm = (minute: number) => formatClock({ minute, pendingRealMs: 0 });

/** Replay speeds: game minutes per real second (1× of the Day is 7.5). */
export const REPLAY_SPEEDS = [{ label: 'Slow', perSecond: 0.5 }, { label: 'Normal', perSecond: 1.5 }, { label: 'Fast', perSecond: 4 }] as const;

export interface ReplayBarState {
  readonly window: ReplayWindow;
  readonly minute: number;
  readonly playing: boolean;
  readonly speed: number;
}

export interface LiveInsightHandlers {
  onReplayToggle(): void;
  onReplaySpeed(index: number): void;
  onReplayAgain(): void;
  onReplayClose(): void;
}

export interface LiveInsight {
  /** What is waiting right now (null: hide). */
  showNow(tally: DayTally | null): void;
  /** A Highlight caption over the map (null: hide). */
  showHighlight(moment: Moment | null): void;
  /** The replay bar (null: hide). */
  showReplay(state: ReplayBarState | null): void;
}

/** Live Day overlays on the map: what is waiting now, the Highlight caption and the replay bar. */
export function mountLiveInsight(map: HTMLElement, handlers: LiveInsightHandlers): LiveInsight {
  const now = document.createElement('div');
  now.className = 'insight';
  now.setAttribute('aria-label', 'Waiting now');
  now.hidden = true;
  const toast = document.createElement('div');
  toast.className = 'highlight-toast';
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'replay-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Replay');
  bar.hidden = true;
  map.append(now, toast, bar);
  bar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-replay]');
    if (!b) return;
    const act = b.dataset.replay!;
    if (act === 'toggle') handlers.onReplayToggle();
    else if (act === 'again') handlers.onReplayAgain();
    else if (act === 'close') handlers.onReplayClose();
    else if (act.startsWith('speed')) handlers.onReplaySpeed(Number(act.slice(5)));
  });

  let lastNow = '';
  let lastToast = '';
  let lastBarKey = '';
  return {
    showNow(tally) {
      let html = '';
      if (tally) {
        const counts: Record<WaitCause, number> = { stands: 0, runway: 0, closed: 0, taxiway: 0, incident: 0 };
        for (const s of tally.now.samples) counts[s.cause]++;
        const h = tally.now.holding;
        const level = h >= 8 ? 'bad' : h >= 4 ? 'warn' : '';
        const dots = '◎'.repeat(Math.min(h, 12)) + (h > 12 ? '+' : '');
        const waiting = (Object.keys(counts) as WaitCause[]).filter((c) => counts[c] > 0)
          .map((c) => `<span class="c-${c}" title="${esc(CAUSE[c].name)}"><i aria-hidden="true">${CAUSE[c].icon}</i> ${counts[c]}</span>`).join('');
        html = `<div class="holding-stack ${level}" title="Aircraft circling in Holding"><b>${h}</b> in Holding <span class="dots" aria-hidden="true">${dots}</span></div>`
          + `<div class="waiting">${waiting ? `Waiting: ${waiting}` : '<span class="ok">Nothing waiting</span>'}</div>`;
      }
      if (html === lastNow) return;
      lastNow = html;
      now.hidden = !html;
      now.innerHTML = html;
    },
    showHighlight(moment) {
      const key = moment ? `${moment.minute}:${moment.text}` : '';
      if (key === lastToast) return;
      lastToast = key;
      toast.hidden = !moment;
      toast.className = `highlight-toast ${moment?.severity ?? ''}`;
      toast.innerHTML = moment ? `<span class="t">${hhmm(moment.minute)}</span> ${esc(moment.text)}` : '';
    },
    showReplay(state) {
      if (!state) {
        if (!bar.hidden) bar.hidden = true;
        lastBarKey = '';
        return;
      }
      const { window: w, minute } = state;
      const share = Math.min(100, Math.max(0, ((minute - w.from) / Math.max(1, w.to - w.from)) * 100));
      const key = `${w.from}:${w.to}:${state.playing}:${state.speed}:${w.label}`;
      if (key !== lastBarKey) {
        lastBarKey = key;
        bar.hidden = false;
        bar.innerHTML = `<b class="tag">▶ REPLAY</b><span class="clock"></span><span class="label">${esc(w.label)}</span>
          <span class="track" aria-hidden="true"><span class="fill"></span></span>
          <span class="buttons">
            <button type="button" data-replay="toggle" aria-keyshortcuts="Space">${state.playing ? '❚❚ Pause' : '▶ Play'}</button>
            ${REPLAY_SPEEDS.map((s, i) => `<button type="button" data-replay="speed${i}" aria-pressed="${i === state.speed}">${s.label}</button>`).join('')}
            <button type="button" data-replay="again">↺ Again</button>
            <button type="button" data-replay="close" class="primary" aria-keyshortcuts="Escape">✕ Back to report <kbd>Esc</kbd></button>
          </span>`;
      }
      bar.querySelector<HTMLElement>('.clock')!.textContent = `${hhmm(minute)} / ${hhmm(w.to)}`;
      bar.querySelector<HTMLElement>('.fill')!.style.width = `${share}%`;
    },
  };
}
