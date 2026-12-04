import { describe, expect, it } from 'vitest';
import { AIRPORT_NAME_MAX, cleanAirportName, randomAirportName } from './airportNames';
import { createRandom } from './random';
import { startRun } from './run';

describe('Airport Name', () => {
  it('suggests airport-like names, the same ones for the same seed', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    for (let i = 0; i < 200; i++) {
      const name = randomAirportName(a);
      expect(name).toBe(randomAirportName(b));
      expect(name).toMatch(/ (Airport|International|Regional|Airfield)$/);
      expect(name.length).toBeLessThanOrEqual(AIRPORT_NAME_MAX);
      expect(name).not.toMatch(/hh|dd|ww|kk|ss|nn|tt/); // no letter doubled where the two parts of the place meet
    }
  });

  it('suggests different names', () => {
    const random = createRandom(1);
    const names = new Set(Array.from({ length: 50 }, () => randomAirportName(random)));
    expect(names.size).toBeGreaterThan(40);
  });

  it('tidies what the Player typed and falls back to the suggestion when it is empty', () => {
    expect(cleanAirportName('  Felix   Field \n', 'X')).toBe('Felix Field');
    expect(cleanAirportName('Tower\u0000​ One', 'X')).toBe('Tower One');
    expect(cleanAirportName('   ', 'Ashford Regional')).toBe('Ashford Regional');
    expect(cleanAirportName(undefined, 'Ashford Regional')).toBe('Ashford Regional');
    expect(cleanAirportName('✈'.repeat(50), 'X')).toBe('✈'.repeat(AIRPORT_NAME_MAX));
  });

  it('is kept by the Run', () => {
    expect(startRun(1, undefined, 'Felix Field').airportName).toBe('Felix Field');
    expect(startRun(1).airportName).toBeUndefined();
  });
});
