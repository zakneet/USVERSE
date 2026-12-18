import { describe, expect, it } from 'vitest';
import { despeckle, grain, meter } from './develop';

const W = 12;
const H = 10;

function image(paint: (x: number, y: number) => number) {
  const px = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const v = paint(x, y);
      px.set([v, v, v, 1], (y * W + x) * 4);
    }
  return px;
}
const at = (px: Float32Array, x: number, y: number) => px[(y * W + x) * 4];

describe('photo development', () => {
  it('meters the log-average brightness', () => {
    expect(
      meter(
        image(() => 0.18),
        W,
        H,
        1,
      ),
    ).toBeCloseTo(0.18, 3);
    // A few very bright pixels barely move a log average.
    expect(
      meter(
        image((x, y) => (x === 3 && y === 3 ? 50 : 0.18)),
        W,
        H,
        1,
      ),
    ).toBeLessThan(0.2);
  });

  it('removes lone bright and dark pixels but keeps edges', () => {
    const px = image((x, y) => (x === 4 && y === 4 ? 40 : x === 8 && y === 6 ? 0 : x < 6 ? 0.2 : 0.8));
    despeckle(px, W, H, false, 0.4);
    expect(at(px, 4, 4)).toBeCloseTo(0.2);
    expect(at(px, 8, 6)).toBeCloseTo(0.8);
    // The step between the dark and light halves stays a sharp step.
    expect(at(px, 5, 2)).toBeCloseTo(0.2);
    expect(at(px, 6, 2)).toBeCloseTo(0.8);
  });

  it('matches a sorted median on random noise', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2;
    const px = image(() => rnd());
    const src = px.slice();
    despeckle(px, W, H, false, 1);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const around: number[] = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around.push(src[((y + dy) * W + x + dx) * 4]);
        around.sort((a, b) => a - b);
        expect(at(px, x, y)).toBeCloseTo(around[4], 5);
      }
  });

  it('only touches outliers once a photo is well sampled', () => {
    const px = image((x, y) => (x === 4 && y === 4 ? 40 : (x + y) % 2 ? 0.3 : 0.5));
    const changed = despeckle(px, W, H, true, 0.4);
    expect(changed).toBe(1);
    expect(at(px, 4, 4)).toBeLessThan(1);
  });

  it('measures grain from neighbouring pixels', () => {
    expect(
      grain(
        image(() => 0.5),
        W,
        H,
        1,
      ),
    ).toBe(0);
    const noisy = grain(
      image((x, y) => ((x * 7 + y * 3) % 5) * 0.1),
      W,
      H,
      1,
    );
    expect(noisy).toBeGreaterThan(0.1);
  });
});
