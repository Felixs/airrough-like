/** Booking a finished Live Day, so that a broken analysis or report never loses the Day. */
import type { DayAnalysis } from '../sim/analysis';
import { endDay, type RunState } from '../sim/run';
import type { Simulation } from '../sim/simTypes';

/**
 * The Day's result with its analysis; if the analysis breaks, without it (the report then shows less). `run` is
 * null only when even that fails: the caller then goes back to the Main Menu (never silently into Plan Mode on the
 * same Day again). `errors` lists what broke, to report.
 */
export function bookDay(
  run: RunState,
  sim: Simulation,
  analyse: () => DayAnalysis,
): { run: RunState | null; errors: string[] } {
  const errors: string[] = [];
  try {
    return { run: endDay(run, sim, analyse()), errors };
  } catch (e) {
    errors.push((e as Error).message);
  }
  try {
    return { run: endDay(run, sim), errors };
  } catch (e) {
    errors.push((e as Error).message);
    return { run: null, errors };
  }
}
