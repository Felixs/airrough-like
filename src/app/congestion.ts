/** Where the congestion overlay draws red: where aircraft stand waiting, and over the Stands they wait for. */
import { standsWaitingNow, type DayTally } from '../sim/analysis';
import type { AirportLayout } from '../sim/layout';
import type { CongestionCell } from '../render/congestion';

/** Aircraft-minutes of recent waiting on a tile that draw at full strength. */
const FULL_HEAT = 30;
/** Weaker patches are left out. */
const MIN_LEVEL = 0.1;

export function congestionCells(t: DayTally, layout: AirportLayout): CongestionCell[] {
  const cells: CongestionCell[] = [];
  // a 3 × 3 patch round each tile where aircraft have been standing
  for (const [key, v] of t.heat) {
    const level = Math.min(1, v / FULL_HEAT);
    if (level < MIN_LEVEL) continue;
    const [x, y] = key.split(',').map(Number) as [number, number];
    cells.push({ x: x - 1, y: y - 1, w: 3, h: 3, level });
  }
  // every Stand of a kind aircraft are waiting for, stronger the more are waiting
  for (const [group, n] of standsWaitingNow(t)) {
    const [serves, size] = group.split(':');
    for (const st of layout.stands) {
      if (st.serves === serves && st.size === size)
        cells.push({ x: st.x, y: st.y, w: st.w, h: st.h, level: Math.min(1, 0.25 + 0.15 * n) });
    }
  }
  return cells;
}
