// Unlockables, Boosts and buildings the Player pays for: each must change what it promises.
import { describe, expect, it } from 'vitest';
import { checkChange, openBuild } from './build';
import { emptyMeta, type MetaState } from './meta';
import { createLayout, type Structure } from './layout';
import {
  BONUS_TWIST_SCORE_PER_WEEK,
  canTakeBonusTwist,
  dayPlan,
  dayTwists,
  endDay,
  runScore,
  setBonusTwist,
  startLiveDay,
  startRun,
  type RunState,
} from './run';
import { turnaroundMinutes } from './simQueries';
import type { Flight } from './simulation';
import { simulationEffects } from './twists';

const withUnlocks = (...unlocks: MetaState['unlocks'][number][]): MetaState => ({ ...emptyMeta(), unlocks });
const withBuilding = (run: RunState, role: Extract<Structure, { kind: 'supportBuilding' }>['role']): RunState => ({
  ...run,
  layout: createLayout(run.layout.width, run.layout.height, [
    ...run.layout.structures,
    { kind: 'supportBuilding', role, x: 2, y: 14, w: 3, h: 2 },
  ]),
});
/** Ends the Run's next Day with its Quota met. */
const meetQuota = (run: RunState): RunState => {
  const live = startLiveDay(run);
  return endDay(run, { ...live, movements: dayPlan(run).quota, clock: { ...live.clock, minute: 24 * 60 } });
};

describe('Bonus Twists', () => {
  const unlocked = startRun(1, withUnlocks('bonusTwists'));

  it('need the Unlockable and a weekday', () => {
    expect(setBonusTwist(startRun(1), true).bonusTwist).toBe(false);
    expect(canTakeBonusTwist({ ...unlocked, weekday: 5 })).toBe(false);
    expect(setBonusTwist({ ...unlocked, weekday: 5 }, true).bonusTwist).toBe(false);
    expect(setBonusTwist(unlocked, true).bonusTwist).toBe(true);
  });

  it('add one Twist of a family the Day does not have yet', () => {
    const on = setBonusTwist(unlocked, true);
    const plain = dayTwists(unlocked);
    const twists = dayTwists(on);
    expect(twists).toHaveLength(plain.length + 1);
    expect(new Set(twists.map((t) => t.family)).size).toBe(twists.length);
  });

  it('pay 3,000 Score × Week for a met Quota, once', () => {
    const on = { ...setBonusTwist(unlocked, true), week: 2 };
    const next = meetQuota(on);
    const without = meetQuota({ ...on, bonusTwist: false });
    expect(next.stats.bonusScore).toBe(BONUS_TWIST_SCORE_PER_WEEK * 2);
    expect(runScore(next) - runScore(without)).toBe(6_000);
    expect(next.bonusTwist).toBe(false); // the next Day has none unless chosen again
  });
});

describe('Fuel Farm and Cargo apron lighting', () => {
  it('a Fuel Farm gives arrivals 5 more minutes of holding fuel', () => {
    const plain = startRun(3);
    const firstFuel = (r: RunState) => startLiveDay(r).flights.find((f) => !f.overnight)!.fuelMinutes;
    expect(firstFuel(withBuilding(plain, 'fuelFarm'))).toBe(firstFuel(plain) + 5);
  });

  it('Cargo apron lighting makes cargo Turnarounds after dusk 20% quicker', () => {
    const sim = startLiveDay(startRun(3, withUnlocks('cargoApronLighting')));
    expect(sim.cargoNightTurnaroundFactor).toBe(0.8);
    expect(startLiveDay(startRun(3)).cargoNightTurnaroundFactor).toBe(1);
    const stand = sim.layout.stands.find((s) => s.serves === 'cargoHub')!;
    const cargo = (type: Flight['type'], phaseStart: number) => ({ ...sim.flights[0]!, type, phaseStart }) as Flight;
    const day = turnaroundMinutes(cargo('C208F', 12 * 60), stand, sim);
    expect(turnaroundMinutes(cargo('C208F', 21 * 60), stand, sim)).toBeCloseTo(day * 0.8);
    // passenger aircraft are not sped up
    expect(turnaroundMinutes(cargo('C208', 21 * 60), stand, sim)).toBeCloseTo(
      turnaroundMinutes(cargo('C208', 12 * 60), stand, sim),
    );
  });
});

describe('Weather Station and De-icing Pad', () => {
  const storm = [{ family: 'weather' as const, severity: 3 }];
  const ilsWindow = (e: ReturnType<typeof simulationEffects>) => {
    const w = e.windows.find((x) => x.kind === 'ilsOnly')!;
    return w.to - w.from;
  };

  it('a higher Weather Station level softens the risk and shortens the storm', () => {
    const level1 = simulationEffects(storm, 1, 1);
    const level3 = simulationEffects(storm, 1, 3);
    expect(level3.riskMultiplier - 1).toBeCloseTo((level1.riskMultiplier - 1) * 0.7);
    expect(ilsWindow(level3)).toBeLessThan(ilsWindow(level1));
  });

  it('a De-icing Pad takes another 30% off the weather risk', () => {
    const plain = simulationEffects(storm, 1, 1);
    const iced = simulationEffects(storm, 1, 1, true);
    expect(iced.riskMultiplier - 1).toBeCloseTo((plain.riskMultiplier - 1) * 0.7);
  });
});

describe('Cheaper Taxiways and Cheaper Land', () => {
  const taxiway: Structure = { kind: 'taxiway', x: 20, y: 28, w: 3, h: 3 };
  const prices = (meta: MetaState) => {
    const session = openBuild({ ...startRun(1, meta), money: 1e6 });
    return {
      taxiway: checkChange(session, { kind: 'add', structure: taxiway }).cost,
      plot: checkChange(session, { kind: 'buyPlot', plot: { px: 3, py: 0 } }).cost,
    };
  };

  it('take 10% per level off Taxiways and Land Plots', () => {
    const plain = prices(emptyMeta());
    const cheap = prices({ ...emptyMeta(), boosts: { cheaperTaxiways: 1, cheaperLand: 2 } });
    expect(plain.taxiway).toBeGreaterThan(0);
    expect(cheap.taxiway).toBe(Math.round(plain.taxiway * 0.9));
    expect(plain.plot).toBe(20_000);
    expect(cheap.plot).toBe(16_000);
  });
});
