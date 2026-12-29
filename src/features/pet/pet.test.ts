import { describe, expect, it } from 'vitest';
import { cared, fancies, grown, type OurPet, readPet, stageOf } from './model';

const now = Date.parse('2027-01-20T12:00:00Z');
const ago = (h: number) => new Date(now - h * 3600e3).toISOString();
const pet = (more: Partial<OurPet> = {}): OurPet => ({
  couple_id: 'c',
  name: 'Loukoum',
  kind: 'cat',
  coat: 'ginger',
  collar: 'red',
  born_at: ago(24 * 30),
  love: 10,
  fed_at: ago(1),
  washed_at: ago(1),
  played_at: ago(1),
  stroked_at: ago(1),
  ...more,
});

describe('our pet', () => {
  it('grows by days and by care, and never shrinks', () => {
    expect(grown(pet({ born_at: ago(0), love: 0 }), now)).toBe(0);
    expect(grown(pet({ born_at: ago(24 * 14), love: 40 }), now)).toBe(1);
    let last = 0;
    for (let d = 0; d < 60; d++) {
      const g = grown(pet({ born_at: ago(24 * d), love: d }), now);
      expect(g).toBeGreaterThanOrEqual(last);
      last = g;
    }
    expect([0, 0.5, 1].map(stageOf)).toEqual(['baby', 'young', 'grown']);
  });
  it('fancies what is longest ago, or nothing', () => {
    expect(fancies(pet(), now)).toBeNull();
    expect(fancies(pet({ fed_at: ago(9) }), now)).toBe('feed');
    expect(fancies(pet({ fed_at: ago(9), played_at: ago(48) }), now)).toBe('play');
    expect(fancies(pet({ fed_at: null, washed_at: null, played_at: null, stroked_at: null, born_at: ago(0) }), now)).toBe(null);
    expect(fancies(pet({ fed_at: null, born_at: ago(1) }), now)).toBe('feed');
  });
  it('counts the same care once an hour', () => {
    expect(cared(pet({ fed_at: ago(2) }), 'feed', new Date(now).toISOString()).love).toBe(11);
    expect(cared(pet({ fed_at: ago(0.5) }), 'feed', new Date(now).toISOString()).love).toBe(10);
  });
  it('reads only what it can draw', () => {
    expect(readPet(null)).toBeNull();
    expect(readPet(pet())).not.toBeNull();
    expect(readPet({ ...pet(), coat: 'husky' })).toBeNull();
  });
});
