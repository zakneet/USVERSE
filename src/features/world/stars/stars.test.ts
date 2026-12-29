import { describe, expect, it } from 'vitest';
import { dist, obstacles } from '../island/map';
import { ARENA, FALL, gain, heightOf, makeShower, PAIR_REACH, REACH, reach, REST, SECONDS, starsFor, times, TOP } from './rules';

const blocks = obstacles(new Set(['tree', 'flowers', 'pond', 'lanterns', 'lampions']), 8);
const me = (x: number, z: number, up = 0) => ({ x, z, up });

describe('star shower', () => {
  it('is the same on both phones, and another one each time', () => {
    expect(makeShower(7, true, blocks)).toEqual(makeShower(7, true, blocks));
    expect(makeShower(7, true, blocks)).not.toEqual(makeShower(8, true, blocks));
  });
  it('falls only where one can stand, and ends in time', () => {
    for (const duo of [true, false])
      for (let seed = 1; seed < 40; seed++) {
        const all = makeShower(seed, duo, blocks);
        expect(all.length).toBeGreaterThan(35);
        expect(all.length).toBeLessThan(110);
        for (const s of all) {
          expect(dist(s, ARENA)).toBeLessThanOrEqual(ARENA.r + 0.01);
          expect(blocks.every((b) => dist(s, b) >= b.r + 0.3)).toBe(true);
          expect(s.at + FALL).toBeLessThan(SECONDS);
        }
      }
  });
  it('has hearts only for two', () => {
    expect(makeShower(3, false, blocks).some((s) => s.kind === 'heart')).toBe(false);
    expect(makeShower(3, true, blocks).filter((s) => s.kind === 'heart').length).toBeGreaterThan(3);
  });
  it('comes down, rests and goes out', () => {
    const s = { i: 0, kind: 'star' as const, at: 10, x: 0, z: 0 };
    expect(heightOf(s, 9.9)).toBeNull();
    expect(heightOf(s, 10)).toBe(TOP);
    expect(heightOf(s, 10 + FALL + 1)).toBe(0);
    expect(heightOf(s, 10 + FALL + REST.star + 0.1)).toBeNull();
  });
  it('is caught near by, and earlier with a jump', () => {
    const s = { i: 0, kind: 'star' as const, at: 0, x: 0, z: 0 };
    expect(reach(s, FALL + 1, me(REACH + 0.1, 0), null)).toBeNull();
    expect(reach(s, FALL + 1, me(REACH - 0.1, 0), null)).toEqual({ flight: false });
    const high = FALL * (1 - 2.4 / TOP);
    expect(reach(s, high, me(0, 0), null)).toBeNull();
    expect(reach(s, high, me(0, 0, 0.7), null)).toEqual({ flight: true });
  });
  it('gives a heart only to both', () => {
    const s = { i: 0, kind: 'heart' as const, at: 0, x: 0, z: 0 };
    expect(reach(s, FALL + 1, me(0, 0), null)).toBeNull();
    expect(reach(s, FALL + 1, me(0, 0), { x: PAIR_REACH + 0.2, z: 0 })).toBeNull();
    expect(reach(s, FALL + 1, me(0, 0), { x: PAIR_REACH - 0.2, z: 0 })).not.toBeNull();
  });
  it('pays more for flight and for a chain', () => {
    expect(gain('star', false, 0)).toBe(1);
    expect(gain('star', true, 0)).toBe(2);
    expect(gain('gold', true, 5)).toBe(12);
    expect(times(200)).toBe(4);
    expect([0, 50, 120, 200].map((n) => starsFor(n, false))).toEqual([0, 1, 2, 3]);
  });
});
