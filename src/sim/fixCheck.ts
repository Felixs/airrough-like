/**
 * "Did my fix work?": the Day report looks back at the previous Day's worst Bottleneck and says how the same cause
 * did today: gone, better, about the same or worse, with the numbers and how much busier today was.
 */
import type { Bottleneck } from './analysis';

/** A Day's worst Bottleneck in brief, kept for every Day (the full analysis is kept for the last Day only). */
export interface BottleneckBrief {
  /** The cause: its kind, or for Stands which kind of Stand ("Medium Terminal Stands full"). */
  readonly key: string;
  readonly title: string;
  readonly waitedMinutes: number;
  readonly movementsLost: number;
}

/** What counts as better or worse: the weight (minutes waited + 30 per Movement lost) changing by this share. */
export const FIX_CHECK = { better: 0.75, worse: 1.25, movementWeight: 30 } as const;

export const bottleneckKey = (b: Pick<Bottleneck, 'kind' | 'title'>) => (b.kind === 'stands' ? b.title : b.kind);

export const briefOf = (b: Bottleneck): BottleneckBrief => ({
  key: bottleneckKey(b),
  title: b.title,
  waitedMinutes: Math.round(b.waitedMinutes),
  movementsLost: b.movementsLost,
});

const weight = (b: { readonly waitedMinutes: number; readonly movementsLost: number }) =>
  b.waitedMinutes + b.movementsLost * FIX_CHECK.movementWeight;

export interface FixCheck {
  /** The previous Day's worst Bottleneck. */
  readonly before: BottleneckBrief;
  /** The same cause today; null when it isn't a Bottleneck any more. */
  readonly after: BottleneckBrief | null;
  readonly verdict: 'gone' | 'better' | 'same' | 'worse';
  /** Flights today minus the previous Day (null when the previous Day didn't record them). */
  readonly moreFlights: number | null;
  /** Whether it is still today's worst. */
  readonly stillWorst: boolean;
}

/** How the previous Day's worst Bottleneck did today; null when there is nothing to compare. */
export function fixCheck(
  previous: { readonly worst?: BottleneckBrief; readonly flights?: number } | undefined,
  today: { readonly bottlenecks: readonly Bottleneck[]; readonly flights: number },
): FixCheck | null {
  const before = previous?.worst;
  if (!before) return null;
  const index = today.bottlenecks.findIndex((b) => bottleneckKey(b) === before.key);
  const match = today.bottlenecks[index];
  const after = match ? briefOf(match) : null;
  const ratio = after ? weight(after) / Math.max(1, weight(before)) : 0;
  return {
    before,
    after,
    verdict: !after ? 'gone' : ratio <= FIX_CHECK.better ? 'better' : ratio >= FIX_CHECK.worse ? 'worse' : 'same',
    moreFlights: previous.flights === undefined ? null : today.flights - previous.flights,
    stillWorst: index === 0,
  };
}
