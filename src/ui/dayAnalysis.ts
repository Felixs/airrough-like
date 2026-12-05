import {
  ANALYSIS,
  WAIT_CAUSES,
  bucketStart,
  formatMinutes,
  type Bottleneck,
  type BottleneckKind,
  type DayAnalysis,
  type ReplayWindow,
  type TimelineMarker,
} from '../sim/analysis';
import { DAY_START_MINUTE, hhmm } from '../sim/clock';
import type { FixCheck } from '../sim/fixCheck';
import { fixItFor, fixItLabel } from '../sim/fixIt';
import { HOURS } from '../sim/simulation';
import { esc } from '../sim/text';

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
function card(
  b: Bottleneck,
  index: number,
  worst: number,
  compact: boolean,
  canWatch: boolean,
  canFix: boolean,
): string {
  const weight = b.waitedMinutes + b.movementsLost * 30;
  const cost = [
    b.waitedMinutes ? `${formatMinutes(b.waitedMinutes)} waited` : '',
    b.movementsLost ? `−${b.movementsLost} Movements` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const watch = canWatch
    ? `<button type="button" class="watch" data-watch="${index}" title="${esc(b.worst.label)}">▶ Watch ${hhmm(b.worst.from)}–${hhmm(b.worst.to)}</button>`
    : '';
  return `<li class="bottleneck c-${b.kind}${compact ? ' compact' : ''}">
      <div class="b-head"><span class="b-icon" aria-hidden="true">${CAUSE[b.kind].icon}</span><b>${esc(b.title)}</b><span class="b-cost">${cost}</span></div>
      ${
        compact
          ? ''
          : `<span class="b-bar" aria-hidden="true"><span style="width:${Math.max(4, Math.round((weight / Math.max(1, worst)) * 100))}%"></span></span>
      <p>${esc(b.detail)}</p>`
      }
      <p class="b-fix"><b>Fix:</b> ${esc(b.fix)}</p>
      ${watch}${fixButton(b, index, canFix)}
    </li>`;
}

/** Fix-it: a button to the fix (Build Mode with a ghost, or the upgrades), where the report can lead there. */
function fixButton(b: Bottleneck, index: number, canFix: boolean): string {
  const fix = canFix ? fixItFor(b) : null;
  return fix ? `<button type="button" class="fix-it" data-fix="${index}">${fixItLabel(fix)}</button>` : '';
}

const MARK: Record<TimelineMarker['kind'], { icon: string; cls: string }> = {
  crash: { icon: '✖', cls: 'mk-bad' },
  incident: { icon: '⚠', cls: 'mk-bad' },
  taxiIncident: { icon: '⚠', cls: 'mk-warn' },
  mayday: { icon: 'M', cls: 'mk-bad' },
  diversion: { icon: '↗', cls: 'mk-warn' },
};

/**
 * The Day as one chart, 15 minutes a column: Movements above the line, aircraft-minutes waited below it (stacked by
 * cause), Crashes, Incidents, Maydays and Diversions marked between them, and Runway closures shaded. A column
 * replays its slice when clicked (if the Day can still be replayed).
 */
export function dayChart(a: DayAnalysis, canWatch: boolean): string {
  const n = Math.max(1, a.timeline.length);
  const span = n * ANALYSIS.bucketMinutes;
  const at = (minute: number) => `${Math.max(0, Math.min(100, ((minute - DAY_START_MINUTE) / span) * 100))}%`;
  const maxMoves = Math.max(4, ...a.movements);
  const maxWait = Math.max(10, ...a.timeline.map((r) => WAIT_CAUSES.reduce((m, c) => m + r[c], 0)));
  const cols = a.timeline
    .map((r, i) => {
      const total = WAIT_CAUSES.reduce((m, c) => m + r[c], 0);
      const moves = a.movements[i] ?? 0;
      const from = bucketStart(i);
      const marks = a.markers.filter((m) => m.minute >= from && m.minute < from + ANALYSIS.bucketMinutes);
      const parts = WAIT_CAUSES.filter((c) => r[c] > 0).map((c) => `${CAUSE[c].name} ${Math.round(r[c])} min`);
      const tip = [
        `${hhmm(from)}–${hhmm(from + ANALYSIS.bucketMinutes)}`,
        `${moves} Movement${moves === 1 ? '' : 's'}`,
        total ? `waited: ${parts.join(', ')}` : 'no waiting',
        `${a.holdingPeak[i] ?? 0} in Holding at most`,
        ...marks.map((m) => `${hhmm(m.minute)} ${m.text}`),
        ...(canWatch ? ['click to watch'] : []),
      ].join(' · ');
      const waits = WAIT_CAUSES.map((c) =>
        r[c] > 0 ? `<span class="c-${c}" style="height:${(r[c] / maxWait) * 100}%"></span>` : '',
      ).join('');
      return `<button type="button" class="col${i % 4 === 0 ? ' hour-start' : ''}" data-slice="${i}" title="${esc(tip)}" aria-label="${esc(tip)}"${canWatch ? '' : ' data-static'}>
        <span class="moves"><span style="height:${(moves / maxMoves) * 100}%"></span></span>
        <span class="waits">${waits}</span>
      </button>`;
    })
    .join('');
  const closures = a.closures
    .map(
      (c) =>
        `<span class="closure" style="left:${at(c.from)};width:calc(${at(c.to)} - ${at(c.from)})" title="Runway blocked ${hhmm(c.from)}–${hhmm(c.to)}"></span>`,
    )
    .join('');
  const marks = a.markers
    .map(
      (m) =>
        `<span class="mark ${MARK[m.kind].cls}" style="left:${at(m.minute)}" title="${esc(`${hhmm(m.minute)} ${m.text}`)}" aria-hidden="true">${MARK[m.kind].icon}</span>`,
    )
    .join('');
  const hours = a.timeline
    .map((_, i) =>
      i % 8 === 4 ? `<span style="left:${(i / n) * 100}%">${hhmm(bucketStart(i)).slice(0, 2)}</span>` : '',
    )
    .join('');
  const legend = [
    `<span class="moves-key"><i aria-hidden="true"></i>Movements</span>`,
    ...WAIT_CAUSES.map(
      (c) => `<span class="c-${c}"><i aria-hidden="true"></i>${CAUSE[c].icon} ${CAUSE[c].name}</span>`,
    ),
    `<span class="closure-key"><i aria-hidden="true"></i>Runway blocked (Crash or Incident)</span>`,
    `<span><b class="mk-bad">✖</b> Crash</span>`,
    `<span><b class="mk-bad">⚠</b> Runway Incident</span>`,
    `<span><b class="mk-warn">⚠</b> Taxiway Incident</span>`,
    `<span><b class="mk-bad">M</b> Mayday</span>`,
    `<span><b class="mk-warn">↗</b> Diverted</span>`,
  ].join('');
  return `<figure class="day-chart${canWatch ? ' can-watch' : ''}">
      <figcaption><b>The Day, every 15 minutes</b><small>${canWatch ? 'Point at a column for its numbers; click it to watch it again.' : 'Point at a column for its numbers. (Replays last until the page is reloaded.)'}</small></figcaption>
      <span class="axis">▲ Movements (top of the chart: ${maxMoves})</span>
      <div class="chart">
        <div class="closures" aria-hidden="true">${closures}</div>
        <div class="cols">${cols}</div>
        <div class="marks">${marks}</div>
      </div>
      <div class="timeline-hours" aria-hidden="true">${hours}</div>
      <span class="axis">▼ Aircraft-minutes waited (bottom of the chart: ${Math.round(maxWait)})</span>
      <div class="legend">${legend}</div>
    </figure>`;
}

/** "Where the Day went": the Bottlenecks worst first, `limit` of them as short cards (all, in full, when left out). */
export function bottleneckList(a: DayAnalysis, canWatch: boolean, limit?: number, canFix = false): string {
  const list = limit ? a.bottlenecks.slice(0, limit) : a.bottlenecks;
  const worst = Math.max(...a.bottlenecks.map((b) => b.waitedMinutes + b.movementsLost * 30), 1);
  const more =
    limit && a.bottlenecks.length > limit
      ? `<p class="lead">${a.bottlenecks.length - limit} more on the Details tab.</p>`
      : '';
  return `<section class="day-analysis"><h3>Where the Day went <small>${a.totalWaitedMinutes ? `aircraft waited ${formatMinutes(a.totalWaitedMinutes)} in all` : ''}</small></h3>
      ${
        list.length
          ? `<ol class="bottlenecks">${list.map((b) => card(b, a.bottlenecks.indexOf(b), worst, !!limit, canWatch, canFix)).join('')}</ol>${more}`
          : '<p class="ok">No Bottleneck: the airport kept up all Day.</p>'
      }</section>`;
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
      onWatch({
        from,
        to: from + ANALYSIS.bucketMinutes + 4,
        focus: null,
        label: `${hhmm(bucketStart(i))}–${hhmm(bucketStart(i) + ANALYSIS.bucketMinutes)}: the whole airport`,
      });
    }
  });
}

const cost = (b: { readonly waitedMinutes: number; readonly movementsLost: number }) =>
  `${formatMinutes(b.waitedMinutes)} waited${b.movementsLost ? `, −${b.movementsLost} Movements` : ''}`;

const VERDICT: Record<FixCheck['verdict'], { icon: string; word: string; cls: string }> = {
  gone: { icon: '✓', word: 'Fixed', cls: 'ok' },
  better: { icon: '✓', word: 'Better', cls: 'ok' },
  same: { icon: '≈', word: 'About the same', cls: 'warn' },
  worse: { icon: '✗', word: 'Worse', cls: 'bad' },
};

/** "Did my fix work?": the previous Day's worst Bottleneck and how the same cause did today. */
export function fixCheckCard(c: FixCheck): string {
  const v = VERDICT[c.verdict];
  const traffic =
    c.moreFlights === null || c.moreFlights === 0
      ? ''
      : ` Today had ${Math.abs(c.moreFlights)} ${c.moreFlights > 0 ? 'more' : 'fewer'} flight${Math.abs(c.moreFlights) === 1 ? '' : 's'}.`;
  const what = c.after
    ? `${cost(c.before)} yesterday → ${cost(c.after)} today.${c.stillWorst ? ' Still the worst: see its fix below.' : ''}`
    : `It didn't hold the airport back today (yesterday: ${cost(c.before)}).`;
  return `<section class="fix-check fix-${v.cls}"><h3>Yesterday's worst: ${esc(c.before.title)}</h3>
      <p><b class="${v.cls}">${v.icon} ${v.word}.</b> ${esc(what)}${esc(traffic)}</p></section>`;
}
