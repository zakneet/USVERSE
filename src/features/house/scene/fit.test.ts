import { describe, expect, it } from 'vitest';
import { boxUv, stretch } from './fit';

describe('stretch', () => {
  it('keeps the ends of a widened sofa and stretches its middle', () => {
    // 2.9 m sofa with 0.3 m arms made 3.5 m wide.
    expect(stretch(1.45, 2.9, 3.5, 0.3)).toBeCloseTo(1.75);
    expect(stretch(-1.2, 2.9, 3.5, 0.3)).toBeCloseTo(-1.5);
    expect(stretch(1.15, 2.9, 3.5, 0.3)).toBeCloseTo(1.45);
    expect(stretch(0, 2.9, 3.5, 0.3)).toBe(0);
    expect(stretch(0.575, 2.9, 3.5, 0.3)).toBeCloseTo(0.725);
  });

  it('is continuous where the margin starts', () => {
    const a = stretch(1.15 - 1e-6, 2.9, 2.2, 0.3);
    const b = stretch(1.15 + 1e-6, 2.9, 2.2, 0.3);
    expect(Math.abs(a - b)).toBeLessThan(1e-4);
  });

  it('scales evenly without a margin or without room for one', () => {
    expect(stretch(0.5, 1, 2)).toBeCloseTo(1);
    expect(stretch(0.5, 1, 0.6, 0.3)).toBeCloseTo(0.3);
    expect(stretch(0.3, 2.9, 0.5, 0.3)).toBeCloseTo((0.3 * 0.5) / 2.9);
  });
});

describe('boxUv', () => {
  it('projects from the side a vertex faces, in metres', () => {
    const uv = boxUv([1, 2, 3, 1, 2, 3, 1, 2, 3], [1, 0, 0, 0, -1, 0, 0, 0.2, 0.9]);
    expect([...uv]).toEqual([3, 2, 1, 3, 1, 2]);
  });
});
