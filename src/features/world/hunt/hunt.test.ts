import { describe, expect, it } from 'vitest';
import { dist, edgeAt, obstacles, PLAZA } from '../island/map';
import { heat, pulse, spotFor, starsFor, warmth, winner } from './rules';

const blocks = obstacles(new Set(['tree', 'flowers', 'pond', 'lanterns', 'lampions']), 8);
describe('treasure hunt', () => {
  it('gets warmer the nearer one is', () => {
    expect([25, 15, 8, 4, 1].map(warmth)).toEqual([0, 1, 2, 3, 4]);
    for (let d = 0; d < 30; d += 0.5) {
      expect(heat(d)).toBeGreaterThanOrEqual(heat(d + 0.5));
      expect(pulse(d)).toBeLessThanOrEqual(pulse(d + 0.5));
    }
  });
  it('hides gifts where one can dig, a walk away', () => {
    for (let seed = 1; seed < 200; seed++) {
      let from: { x: number; z: number } = PLAZA;
      for (let i = 0; i < 3; i++) {
        const p = spotFor(seed, i, from, blocks);
        expect(blocks.every((b) => dist(p, b) >= b.r + 0.3)).toBe(true);
        expect(Math.hypot(p.x, p.z)).toBeLessThan(edgeAt(Math.atan2(p.x, p.z)) - 1.5);
        expect(dist(p, from)).toBeGreaterThan(8);
        expect(spotFor(seed, i, from, blocks)).toEqual(p);
        from = p;
      }
    }
  });
  it('says who was faster', () => {
    expect(winner(10, 20)).toBe('me');
    expect(winner(20, 10)).toBe('you');
    expect(winner(20.2, 20)).toBe('both');
    expect([50, 100, 300].map(starsFor)).toEqual([3, 2, 1]);
  });
});
