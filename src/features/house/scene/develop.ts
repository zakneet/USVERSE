/** Pixel helpers for developing a path-traced photo (RGBA floats, linear light). */

const luma = (px: Float32Array, i: number) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];

/** Log-average brightness, sampled on a grid: what a camera's light meter reads. */
export function meter(px: Float32Array, width: number, height: number, step = 4): number {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width; x += step) {
      sum += Math.log(1e-4 + luma(px, (y * width + x) * 4));
      n++;
    }
  return Math.exp(sum / Math.max(1, n));
}

// Median of nine (Paeth's network), sorting brightness and pixel index together.
const NET = [1, 2, 4, 5, 7, 8, 0, 1, 3, 4, 6, 7, 1, 2, 4, 5, 7, 8, 0, 3, 5, 8, 4, 7, 3, 6, 1, 4, 2, 5, 4, 7, 4, 2, 6, 4, 4, 2];

/**
 * Speckle filter. Each pixel takes the colour of the middle-brightness pixel
 * of its 3 × 3 neighbourhood: lone bright (a path that hit a light by chance)
 * and dark pixels disappear, edges stay sharp. With `outliersOnly`, only pixels
 * far brighter than that middle one are replaced (for well-sampled photos).
 * Returns how many pixels changed.
 */
export function despeckle(px: Float32Array, width: number, height: number, outliersOnly: boolean, average: number): number {
  const src = px.slice();
  const lum = new Float32Array(width * height);
  for (let i = 0; i < lum.length; i++) lum[i] = luma(src, i * 4);
  const v = new Float64Array(9);
  const at = new Int32Array(9);
  let changed = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = (y + dy) * width + x + dx;
          v[k] = lum[j];
          at[k++] = j;
        }
      for (let n = 0; n < NET.length; n += 2) {
        const a = NET[n];
        const b = NET[n + 1];
        if (v[a] > v[b]) {
          const t = v[a];
          v[a] = v[b];
          v[b] = t;
          const u = at[a];
          at[a] = at[b];
          at[b] = u;
        }
      }
      const self = y * width + x;
      if (at[4] === self) continue;
      if (outliersOnly && lum[self] <= 3 * v[4] + 0.25 * average) continue;
      const i = self * 4;
      const j = at[4] * 4;
      px[i] = src[j];
      px[i + 1] = src[j + 1];
      px[i + 2] = src[j + 2];
      changed++;
    }
  return changed;
}

/**
 * How grainy the image is: the median colour step between neighbouring pixels.
 * Edges are rare, so the median follows the noise rather than the picture.
 */
export function grain(px: Float32Array, width: number, height: number, step = 2): number {
  const cols = Math.ceil((width - 1) / step);
  const steps = new Float32Array(Math.max(0, cols * Math.ceil(height / step)));
  let n = 0;
  for (let y = 0; y < height; y += step)
    for (let x = 0; x < width - 1; x += step) {
      const i = (y * width + x) * 4;
      const r = px[i + 4] - px[i];
      const g = px[i + 5] - px[i + 1];
      const b = px[i + 6] - px[i + 2];
      steps[n++] = Math.sqrt(r * r + g * g + b * b);
    }
  if (!n) return 0;
  steps.sort();
  return steps[n >> 1];
}
