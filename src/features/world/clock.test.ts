import { describe, expect, it } from 'vitest';
import { moodFor, sun } from './clock';

const real = { sky: 'real', season: 'auto', weather: 'clear' } as const;
const at = (month: number, day: number, h: number) => moodFor(real, new Date(2026, month - 1, day, Math.floor(h), (h % 1) * 60));

describe('the light outside', () => {
  it('follows the sun through the year', () => {
    expect(sun(new Date(2026, 11, 21)).set).toBeCloseTo(17.1, 0);
    expect(sun(new Date(2026, 5, 21)).set).toBeCloseTo(19.6, 0);
    expect(at(12, 29, 13)).toBe('day');
    expect(at(12, 29, 16)).toBe('golden');
    expect(at(12, 29, 17.4)).toBe('dusk');
    expect(at(12, 29, 18.6)).toBe('night');
    expect(at(6, 21, 18.6)).toBe('golden');
    expect(at(6, 21, 20)).toBe('dusk');
    expect(at(6, 21, 23)).toBe('night');
  });
  it('is never dark at noon nor bright at midnight', () => {
    for (let m = 1; m <= 12; m++) {
      expect(at(m, 15, 12)).toBe('day');
      expect(at(m, 15, 0)).toBe('night');
    }
  });
  it('keeps a sky we have chosen', () => {
    expect(moodFor({ ...real, sky: 'dusk' }, new Date(2026, 5, 1, 12))).toBe('dusk');
  });
});
