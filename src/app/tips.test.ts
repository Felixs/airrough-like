import { describe, expect, it } from 'vitest';
import { KEYS, memoryStore, writeSave } from '../sim/save';
import { loadSeenTips, momentTip, saveSeenTips, TipQueue, TIPS } from './tips';

describe('First-time Tips', () => {
  it('shows each Tip once, in the order things happened', () => {
    const q = new TipQueue(new Set());
    q.trigger('plan');
    q.trigger('build');
    q.trigger('plan'); // already waiting
    expect(q.next()).toBe(true);
    expect(q.current).toBe('plan');
    expect(q.next()).toBe(false); // one at a time
    q.dismiss();
    expect(q.next()).toBe(true);
    expect(q.current).toBe('build');
    q.dismiss();
    q.trigger('plan'); // seen
    expect(q.next()).toBe(false);
    expect(q.current).toBeNull();
    expect(q.seenIds).toEqual(['plan', 'build']);
  });

  it('never shows a Tip seen in an earlier session', () => {
    const q = new TipQueue(new Set(['jam']));
    q.trigger('jam');
    expect(q.next()).toBe(false);
  });

  it('remembers the Tips shown, and drops ids it does not know', () => {
    const store = memoryStore();
    expect(loadSeenTips(store).size).toBe(0);
    saveSeenTips(store, ['plan', 'crash']);
    expect([...loadSeenTips(store)]).toEqual(['plan', 'crash']);
    writeSave(store, KEYS.tips, ['plan', 'someday', 7], 1);
    expect([...loadSeenTips(store)]).toEqual(['plan']);
    store.set(KEYS.tips, 'not json');
    expect(loadSeenTips(store).size).toBe(0);
  });

  it('has a Tip for every kind of Highlight moment', () => {
    for (const kind of [
      'crash',
      'incident',
      'taxiIncident',
      'goAround',
      'mayday',
      'diversion',
      'jam',
      'holding',
      'stands',
    ] as const)
      expect(TIPS[momentTip(kind)].title).toBeTruthy();
  });
});
