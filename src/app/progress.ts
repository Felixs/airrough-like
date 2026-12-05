/**
 * Air Miles across tabs and storage failures: every payout and purchase builds on the saved progress when it can be
 * read (another tab may have earned or bought meanwhile), else on what this tab holds, so a blocked or full storage
 * never wipes progress during a session.
 */
import { awardRun, buyBoost, buyUnlockable, type BoostId, type MetaState, type UnlockableId } from '../sim/meta';
import type { RunState } from '../sim/run';
import { readMeta, saveMeta, type KeyValueStore } from '../sim/save';

export type Purchase =
  | { readonly kind: 'unlock'; readonly id: UnlockableId }
  | { readonly kind: 'boost'; readonly id: BoostId };

/** What a payout or purchase did: the progress to hold now, and why it isn't saved (null: it is). */
export interface ProgressChange {
  readonly meta: MetaState;
  readonly problem: string | null;
}

/** The progress to build on: the saved one, else (nothing readable) the one this tab holds. */
export function latestMeta(store: KeyValueStore, held: MetaState): MetaState {
  const r = readMeta(store);
  return r.kind === 'ok' ? r.meta : held;
}

function commit(store: KeyValueStore, meta: MetaState): ProgressChange {
  if (saveMeta(store, meta)) return { meta, problem: null };
  const r = readMeta(store);
  return {
    meta,
    problem:
      r.kind === 'newer'
        ? r.reason
        : 'Your Air Miles could not be saved (the browser’s storage is full or blocked); they last until you close the page.',
  };
}

/** Pays a Run's Air Miles. */
export function payRun(store: KeyValueStore, held: MetaState, run: RunState): ProgressChange {
  return commit(store, awardRun(latestMeta(store, held), run));
}

/** Buys an Unlockable or a Boost level; one the latest progress can't afford changes nothing. */
export function buy(store: KeyValueStore, held: MetaState, purchase: Purchase): ProgressChange {
  const meta = latestMeta(store, held);
  try {
    const next = purchase.kind === 'unlock' ? buyUnlockable(meta, purchase.id) : buyBoost(meta, purchase.id);
    return commit(store, next);
  } catch (e) {
    return { meta, problem: (e as Error).message };
  }
}
