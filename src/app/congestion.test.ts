import { describe, expect, it } from 'vitest';
import { createTally } from '../sim/analysis';
import { startLiveDay, startRun } from '../sim/run';
import { congestionCells } from './congestion';

const sim = startLiveDay(startRun(7));

describe('congestion overlay', () => {
  it('draws a 3 × 3 patch round each tile where aircraft stood, stronger with more waiting, leaving out faint ones', () => {
    const t = createTally(sim);
    t.heat.set('10,5', 15);
    t.heat.set('20,6', 300);
    t.heat.set('30,7', 1);
    expect(congestionCells(t, sim.layout)).toEqual([
      { x: 9, y: 4, w: 3, h: 3, level: 0.5 },
      { x: 19, y: 5, w: 3, h: 3, level: 1 },
    ]);
  });

  it('marks every Stand of a kind aircraft are waiting for', () => {
    const t = createTally(sim);
    const stand = sim.layout.stands[0]!;
    const group = `${stand.serves}:${stand.size}`;
    t.now = {
      holding: 0,
      samples: [
        { flightId: 'a', cause: 'stands', group },
        { flightId: 'b', cause: 'stands', group },
        { flightId: 'c', cause: 'runway' },
      ],
    };
    const cells = congestionCells(t, sim.layout);
    const sameKind = sim.layout.stands.filter((s) => s.serves === stand.serves && s.size === stand.size);
    expect(cells).toHaveLength(sameKind.length);
    expect(cells[0]).toEqual({ x: stand.x, y: stand.y, w: stand.w, h: stand.h, level: 0.55 });
  });

  it('draws nothing on a quiet airfield', () => {
    expect(congestionCells(createTally(sim), sim.layout)).toEqual([]);
  });
});
