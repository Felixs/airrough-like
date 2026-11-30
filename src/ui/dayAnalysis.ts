import { ANALYSIS, WAIT_CAUSES, bucketStart, formatMinutes, type Bottleneck, type BottleneckKind, type DayAnalysis, type ReplayWindow } from '../sim/analysis';
import { formatClock } from '../sim/clock';
import { HOURS, type WaitCause } from '../sim/simulation';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const hhmm = (minute: number) => formatClock({ minute, pendingRealMs: 0 });

/** Icon and short name of each kind of Bottleneck (never colour alone). */
export const CAUSE: Record<BottleneckKind, { icon: string; name: string }> = {
  stands: { icon: '▣', name: 'Stands full' },
  runway: { icon: '═', name: 'Runway queue' },
  closed: { icon: '⛔', name: 'Runway closed' },
  taxiway: { icon: '⋯', name: 'Taxiway jam' },
  incident: { icon: '⚠', name: 'Incident' },
  lights: { icon: '☾', name: 'No lights' },
};

/** One Bottleneck as a card: what, how bad (a bar against the worst), what helps, and a button to watch it. */
function card(b: Bottleneck, index: number, worst: number): string {
  const weight = b.waitedMinutes + b.movementsLost * 30;
  const cost = [b.waitedMinutes ? `${formatMinutes(b.waitedMinutes)} waited` : '', b.movementsLost ? `−${b.movementsLost} Movements` : ''].filter(Boolean).join(' · ');
  return `<li class="bottleneck c-${b.kind}">
      <div class="b-head"><span class="b-icon" aria-hidden="true">${CAUSE[b.kind].icon}</span><b>${esc(b.title)}</b><span class="b-cost">${cost}</span></div>
      <span class="b-bar" aria-hidden="true"><span style="width:${Math.max(4, Math.round((weight / Math.max(1, worst)) * 100))}%"></span></span>
      <p>${esc(b.detail)}</p>
      <p class="b-fix"><b>Fix:</b> ${esc(b.fix)}</p>
      <button type="button" class="watch" data-watch="${index}" title="${esc(b.worst.label)}">▶ Watch ${hhmm(b.worst.from)}–${hhmm(b.worst.to)}</button>
    </li>`;
}

/** The Day as a strip of 15-minute slices: aircraft-minutes waited, stacked by cause; a click replays the slice. */
function timeline(a: DayAnalysis): string {
  const max = Math.max(10, ...a.timeline.map((r) => WAIT_CAUSES.reduce((n, c) => n + r[c], 0)));
  const slices = a.timeline.map((r, i) => {
    const total = WAIT_CAUSES.reduce((n, c) => n + r[c], 0);
    const from = bucketStart(i);
    const parts = WAIT_CAUSES.filter((c) => r[c] > 0).map((c) => `${CAUSE[c].name} ${Math.round(r[c])} min`);
    const tip = `${hhmm(from)}–${hhmm(from + ANALYSIS.bucketMinutes)} · ${total ? parts.join(', ') : 'no waiting'} · ${a.holdingPeak[i] ?? 0} in Holding at most${total ? ' · click to watch' : ''}`;
    const bars = WAIT_CAUSES.map((c) => (r[c] > 0 ? `<span class="c-${c}" style="height:${(r[c] / max) * 100}%"></span>` : '')).join('');
    return `<button type="button" class="slice${i % 4 === 0 ? ' hour-start' : ''}" data-slice="${i}" title="${esc(tip)}" aria-label="${esc(tip)}"${total ? '' : ' tabindex="-1"'}>${bars}</button>`;
  }).join('');
  const hours = a.timeline.map((_, i) => (i % 8 === 4 ? `<span style="left:${(i / a.timeline.length) * 100}%">${hhmm(bucketStart(i)).slice(0, 2)}</span>` : '')).join('');
  const legend = (WAIT_CAUSES as readonly WaitCause[]).map((c) => `<span class="c-${c}"><i aria-hidden="true"></i>${CAUSE[c].icon} ${CAUSE[c].name}</span>`).join('');
  return `<div class="day-timeline"><div class="slices">${slices}</div><div class="timeline-hours" aria-hidden="true">${hours}</div><div class="legend">${legend}</div></div>`;
}

/** "Where the Day went": the Day's Bottlenecks, worst first, and the timeline. `limit` cards (all when left out). */
export function analysisSection(a: DayAnalysis, limit?: number): string {
  const list = limit ? a.bottlenecks.slice(0, limit) : a.bottlenecks;
  const worst = Math.max(...a.bottlenecks.map((b) => b.waitedMinutes + b.movementsLost * 30), 1);
  const more = limit && a.bottlenecks.length > limit ? `<p class="lead">${a.bottlenecks.length - limit} more on the Details tab.</p>` : '';
  return `<section class="day-analysis"><h3>Where the Day went <small>${a.totalWaitedMinutes ? `aircraft waited ${formatMinutes(a.totalWaitedMinutes)} in all` : ''}</small></h3>
      ${list.length
        ? `<ol class="bottlenecks">${list.map((b) => card(b, a.bottlenecks.indexOf(b), worst)).join('')}</ol>${more}`
        : '<p class="ok">No Bottleneck: the airport kept up all Day.</p>'}
      ${timeline(a)}</section>`;
}

/** Wires the Watch buttons and timeline slices of an analysis section. */
export function wireAnalysis(el: HTMLElement, a: DayAnalysis, onWatch: (w: ReplayWindow) => void): void {
  el.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const watch = target.closest<HTMLButtonElement>('button[data-watch]');
    if (watch) {
      const b = a.bottlenecks[Number(watch.dataset.watch)];
      if (b) onWatch(b.worst);
      return;
    }
    const slice = target.closest<HTMLButtonElement>('button[data-slice]');
    if (slice) {
      const i = Number(slice.dataset.slice);
      const from = Math.max(HOURS.operationsStart, bucketStart(i) - 2);
      onWatch({ from, to: from + ANALYSIS.bucketMinutes + 4, focus: null, label: `${hhmm(bucketStart(i))}–${hhmm(bucketStart(i) + ANALYSIS.bucketMinutes)}: the whole airport` });
    }
  });
}
