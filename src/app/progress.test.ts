import { describe, expect, it } from 'vitest';
import { emptyMeta, type MetaState } from '../sim/meta';
import { airMiles, playDay, startRun } from '../sim/run';
import { META_VERSION, loadMeta, memoryStore, saveMeta, type KeyValueStore } from '../sim/save';
import { buy, payRun } from './progress';

const played = { ...playDay(startRun(4)), runId: 'r1' };
const rich: MetaState = { ...emptyMeta(), airMiles: 5_000 };
const failing = (): KeyValueStore => ({
  get: () => null,
  set: () => {
    throw new Error('quota');
  },
  remove: () => {},
});

describe('Air Miles across tabs and storage failures', () => {
  it('pay a Run on top of what another tab saved meanwhile', () => {
    expect(airMiles(played)).toBeGreaterThan(0);
    const store = memoryStore();
    saveMeta(store, rich); // the other tab
    const change = payRun(store, emptyMeta(), played);
    expect(change.problem).toBeNull();
    expect(change.meta.airMiles).toBe(5_000 + airMiles(played));
    expect(loadMeta(store)).toEqual(change.meta);
  });

  it('keep what this tab holds when storage is blocked, and say it is not saved', () => {
    const change = payRun(failing(), rich, played);
    expect(change.meta.airMiles).toBe(5_000 + airMiles(played));
    expect(change.problem).toMatch(/could not be saved/);
  });

  it('refuse to save over a newer version’s progress, and say so', () => {
    const store = memoryStore();
    store.set('aab.meta', JSON.stringify({ version: META_VERSION + 1, data: { airMiles: 1 } }));
    expect(payRun(store, rich, played).problem).toMatch(/newer version/);
    expect(JSON.parse(store.get('aab.meta')!).data.airMiles).toBe(1);
  });

  it('buy with the Air Miles another tab left, not with an old copy', () => {
    const store = memoryStore();
    saveMeta(store, { ...rich, airMiles: 0 }); // the other tab spent everything
    const change = buy(store, rich, { kind: 'boost', id: 'higherFees' });
    expect(change.problem).not.toBeNull();
    expect(change.meta.airMiles).toBe(0);
    expect(loadMeta(store).boosts).toEqual({});
  });

  it('save a purchase it can afford', () => {
    const store = memoryStore();
    saveMeta(store, rich);
    const change = buy(store, emptyMeta(), { kind: 'boost', id: 'higherFees' });
    expect(change.problem).toBeNull();
    expect(loadMeta(store).boosts).toEqual({ higherFees: 1 });
    expect(loadMeta(store).airMiles).toBeLessThan(5_000);
  });
});
