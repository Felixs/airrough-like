import { describe, expect, it } from 'vitest';
import type { Bottleneck } from './analysis';
import { checkChange, openBuild, suggestStand } from './build';
import { fixItFor, fixItLabel } from './fixIt';
import { standGap } from './layout';
import { startRun } from './run';

const bottleneck = (kind: Bottleneck['kind'], extra: Partial<Bottleneck> = {}): Bottleneck => ({
  kind,
  title: '',
  detail: '',
  fix: '',
  waitedMinutes: 100,
  movementsLost: 0,
  worst: { from: 360, to: 380, focus: null, label: '' },
  ...extra,
});

describe('Fix-it', () => {
  it('leads Stands full to a ghost of the missing Stand, jams to the Taxiway tool, the rest to their upgrades', () => {
    expect(fixItFor(bottleneck('stands', { stand: { size: 'large', serves: 'cargoHub' } }))).toEqual({
      kind: 'stand',
      size: 'large',
      serves: 'cargoHub',
    });
    expect(fixItFor(bottleneck('taxiway'))).toEqual({ kind: 'taxiway' });
    expect(fixItFor(bottleneck('runway'))).toEqual({ kind: 'upgrades', ids: ['radar', 'controllerTraining'] });
    expect(fixItFor(bottleneck('lights'))).toEqual({ kind: 'upgrades', ids: ['surface'] });
    expect(fixItFor(bottleneck('closed'))?.kind).toBe('upgrades');
    expect(fixItFor(bottleneck('incident'))?.kind).toBe('upgrades');
    // a Stands Bottleneck saved before it named its kind of Stand has nothing to point at
    expect(fixItFor(bottleneck('stands'))).toBeNull();
    expect(fixItLabel({ kind: 'stand', size: 'small', serves: 'terminal' })).toContain('Stand');
  });

  it('suggests a Stand that passes the placement checks, attached to its building when there is room', () => {
    const session = openBuild(startRun(3));
    for (const serves of ['terminal', 'cargoHub'] as const) {
      const stand = suggestStand(session, 'medium', serves);
      expect(stand).not.toBeNull();
      expect(stand!.serves).toBe(serves);
      expect(stand!.size).toBe('medium');
      const check = checkChange(session, { kind: 'add', structure: stand! });
      expect(check.ok).toBe(true);
      expect(standGap(session.layout, stand!)).toBe(0);
    }
  });

  it('suggests nothing when no owned land with a Taxiway in front can take one', () => {
    const run = startRun(3);
    expect(suggestStand({ ...openBuild(run), ownedPlots: [] }, 'large', 'terminal')).toBeNull();
  });
});
