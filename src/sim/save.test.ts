import { describe, expect, it } from 'vitest';
import { buyUpgrade } from './plan';
import { playDay, startRun } from './run';
import { SAVE_VERSION, clearRun, loadRun, memoryStore, saveRun, type KeyValueStore } from './save';

describe('Saving a Run', () => {
  it('round-trips a Run, rebuilding the layout so its lists share the structures', () => {
    const store = memoryStore();
    const run = playDay(startRun(4));
    saveRun(store, run);
    const loaded = loadRun(store);
    expect(loaded.kind).toBe('run');
    if (loaded.kind !== 'run') return;
    expect(loaded.run).toEqual(run);
    expect(loaded.run.layout.structures).toContain(loaded.run.layout.runways[0]);
    // upgrades that find structures by identity still work after loading
    expect(buyUpgrade({ ...loaded.run, money: 100_000 }, 'surface').layout.runways[0]!.surface).toBe('lit');
  });

  it('reports no save when there is none, and clears', () => {
    const store = memoryStore();
    expect(loadRun(store).kind).toBe('none');
    saveRun(store, startRun(1));
    clearRun(store);
    expect(loadRun(store).kind).toBe('none');
  });

  it('discards an incompatible or broken save with a message', () => {
    const store = memoryStore();
    store.set('aab.run', JSON.stringify({ version: SAVE_VERSION - 1, data: {} })); // an older game's save
    const old = loadRun(store);
    expect(old.kind).toBe('discarded');
    expect(store.get('aab.run')).toBe(null);
    store.set('aab.run', '{not json');
    const broken = loadRun(store);
    expect(broken).toMatchObject({ kind: 'discarded' });
    if (broken.kind === 'discarded') expect(broken.reason.length).toBeGreaterThan(0);
  });

  it('discards a save with missing parts instead of crashing later', () => {
    const store = memoryStore();
    const { history: _history, ...noHistory } = startRun(1);
    store.set('aab.run', JSON.stringify({ version: SAVE_VERSION, data: noHistory }));
    expect(loadRun(store).kind).toBe('discarded');
    expect(store.get('aab.run')).toBe(null);
    store.set('aab.run', JSON.stringify({ version: SAVE_VERSION, data: { ...startRun(1), modifiers: null } }));
    expect(loadRun(store).kind).toBe('discarded');
  });

  it('does not break the game when storage fails', () => {
    const failing: KeyValueStore = {
      get: () => {
        throw new Error('denied');
      },
      set: () => {
        throw new Error('quota');
      },
      remove: () => {
        throw new Error('denied');
      },
    };
    expect(saveRun(failing, startRun(1))).toBe(false);
    expect(loadRun(failing).kind).toBe('none');
    expect(() => clearRun(failing)).not.toThrow();
  });
});

describe('Saving meta-progression', () => {
  it('round-trips and falls back to a fresh start', async () => {
    const { emptyMeta } = await import('./meta');
    const { saveMeta, loadMeta } = await import('./save');
    const store = memoryStore();
    expect(loadMeta(store)).toEqual(emptyMeta());
    const meta = { ...emptyMeta(), airMiles: 1234, unlocks: ['adminOffice' as const] };
    saveMeta(store, meta);
    expect(loadMeta(store)).toEqual(meta);
  });

  it('refunds the Air Miles of the retired Lower Crash Fines Boost', async () => {
    const { emptyMeta } = await import('./meta');
    const { saveMeta, loadMeta } = await import('./save');
    const store = memoryStore();
    saveMeta(store, { ...emptyMeta(), airMiles: 100, boosts: { lowerCrashFines: 2, higherFees: 1 } as never });
    const meta = loadMeta(store);
    expect(meta.airMiles).toBe(100 + 500 + 1_000);
    expect(meta.boosts).toEqual({ higherFees: 1 });
  });

  it('starts damaged fields empty, so the game still loads', async () => {
    const { emptyMeta } = await import('./meta');
    const { loadMeta, META_VERSION } = await import('./save');
    const store = memoryStore();
    const data = { airMiles: 'lots', unlocks: null, boosts: { higherFees: 2, lowerUpkeep: 'x' }, credited: 3 };
    store.set('aab.meta', JSON.stringify({ version: META_VERSION, data }));
    expect(loadMeta(store)).toEqual({ ...emptyMeta(), boosts: { higherFees: 2 } });
  });
});

describe('Options', () => {
  it('round-trip with defaults, and Reset progress wipes meta and the Run but not options', async () => {
    const { DEFAULT_OPTIONS, loadOptions, saveOptions, resetProgress, saveMeta, loadMeta } = await import('./save');
    const { emptyMeta } = await import('./meta');
    const store = memoryStore();
    expect(loadOptions(store)).toEqual(DEFAULT_OPTIONS);
    saveOptions(store, { ...DEFAULT_OPTIONS, autoSlow: false });
    saveMeta(store, { ...emptyMeta(), airMiles: 50 });
    saveRun(store, startRun(1));
    resetProgress(store);
    expect(loadOptions(store).autoSlow).toBe(false);
    expect(loadMeta(store)).toEqual(emptyMeta());
    expect(loadRun(store).kind).toBe('none');
  });

  it('fall back to the default for a value the game cannot use', async () => {
    const { DEFAULT_OPTIONS, loadOptions } = await import('./save');
    const store = memoryStore();
    const data = { defaultSpeed: 3, musicVolume: 400, autoSlow: 'no', theme: 'pink', radarView: false };
    store.set('aab.options', JSON.stringify({ version: 1, data }));
    expect(loadOptions(store)).toEqual({ ...DEFAULT_OPTIONS, musicVolume: 100, radarView: false });
  });
});

describe('Reduce motion', () => {
  it('is the Player’s choice when set, else follows the system (off where there is none)', async () => {
    const { reduceMotion, DEFAULT_OPTIONS } = await import('./save');
    expect(reduceMotion({ ...DEFAULT_OPTIONS, reduceMotion: true })).toBe(true);
    expect(reduceMotion({ ...DEFAULT_OPTIONS, reduceMotion: false })).toBe(false);
    expect(reduceMotion(DEFAULT_OPTIONS)).toBe(false); // no matchMedia outside a browser
  });
});

describe('Retired Unlockables', () => {
  it('refund the Second Terminal (a whole Terminal is always buildable now)', async () => {
    const { emptyMeta } = await import('./meta');
    const { saveMeta, loadMeta } = await import('./save');
    const store = memoryStore();
    saveMeta(store, {
      ...emptyMeta(),
      airMiles: 10,
      unlocks: ['secondTerminal', 'terminalWing', 'remoteStands', 'adminOffice'] as never,
    });
    const meta = loadMeta(store);
    expect(meta.airMiles).toBe(10 + 1_500 + 400 + 300); // Remote Stands too: every Stand may stand away now
    expect(meta.unlocks).toEqual(['adminOffice']);
  });
});

describe('Saves after the second review', () => {
  const put = (store: KeyValueStore, key: string, version: number, data: unknown) =>
    store.set(key, JSON.stringify({ version, data }));

  it('discard a Run with a broken structure, an unknown aircraft or an unknown Contract', () => {
    const run = startRun(1);
    const broken = [
      { ...run, layout: { ...run.layout, structures: [...run.layout.structures, null] } },
      { ...run, overnight: [{ id: 'X', type: 'Concorde', arrivalMinute: 0, overnight: true }] },
      { ...run, contracts: [{ id: 'retiredContract', tier: 1 }] },
      { ...run, airportName: 42 },
    ];
    for (const data of broken) {
      const store = memoryStore();
      put(store, 'aab.run', SAVE_VERSION, data);
      expect(loadRun(store).kind).toBe('discarded');
    }
  });

  it('fill in modifiers and totals an older Run does not have yet', () => {
    const store = memoryStore();
    const run = startRun(1);
    const { blockageFactor: _b, ...modifiers } = run.modifiers;
    const { largeLandings: _l, ...stats } = run.stats;
    put(store, 'aab.run', SAVE_VERSION, { ...run, modifiers, stats });
    const loaded = loadRun(store);
    expect(loaded.kind).toBe('run');
    if (loaded.kind !== 'run') return;
    expect(loaded.run.modifiers.blockageFactor).toBe(1);
    expect(loaded.run.stats.largeLandings).toBe(0);
  });

  it('keep a save from a newer version of the game, and never overwrite it', async () => {
    const { META_VERSION, loadMeta, saveMeta } = await import('./save');
    const { emptyMeta } = await import('./meta');
    const store = memoryStore();
    put(store, 'aab.run', SAVE_VERSION + 1, { future: true });
    expect(loadRun(store).kind).toBe('discarded');
    expect(store.get('aab.run')).not.toBeNull();
    expect(saveRun(store, startRun(1))).toBe(false);
    put(store, 'aab.meta', META_VERSION + 1, { airMiles: 999 });
    expect(saveMeta(store, emptyMeta())).toBe(false);
    expect(JSON.parse(store.get('aab.meta')!).data.airMiles).toBe(999);
    expect(loadMeta(store)).toEqual(emptyMeta());
  });

  it('keep Boost levels whole and within their range', async () => {
    const { META_VERSION, loadMeta } = await import('./save');
    const store = memoryStore();
    put(store, 'aab.meta', META_VERSION, {
      airMiles: 0,
      boosts: { higherFees: -3, lowerUpkeep: 2.7, startingMoney: 999, lowerCrashFines: 1e9 },
    });
    const meta = loadMeta(store);
    expect(meta.boosts).toEqual({ lowerUpkeep: 2, startingMoney: 3 });
    expect(meta.airMiles).toBe(500 * (1 + 2 + 3 + 4 + 5)); // the retired Boost refunds at most its top level
  });
});
