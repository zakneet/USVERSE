import type { Hand } from '@/lib/pad';

/** Where my three cards lie on the screen, in pixels: the picture and the buttons over it use the same places. */
export type Spot = { x: number; y: number; w: number; h: number; tilt: number };
export type Room = { w: number; h: number; left: number; right: number; bottom: number; hand: Hand };
const RATIO = 63 / 88;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export const isWide = (r: { w: number; h: number }) => r.w > r.h * 1.12;

/** In the middle on an upright phone; under the playing thumb when it lies. */
export function handOf(r: Room): Spot[] {
  const wide = isWide(r);
  const h = wide ? clamp(r.h * 0.37, 104, 236) : clamp(Math.min(r.h * 0.215, ((r.w - r.left - r.right - 28) / 3.05 / RATIO) * 1.02), 110, 240);
  const w = h * RATIO;
  const gap = w * (wide ? 1.0 : 1.02);
  const x = !wide ? (r.left + r.w - r.right) / 2 : r.hand === 'right' ? r.w - r.right - 20 - gap - w / 2 : r.left + 20 + gap + w / 2;
  const y = r.h - r.bottom - (wide ? 16 : 26) - h / 2;
  return [-1, 0, 1].map((i) => ({ x: x + i * gap, y: y + Math.abs(i) * h * 0.03, w, h, tilt: i * 0.055 }));
}

/** For buttons and words that belong to something in the picture: `x` counts from the picture's own left edge, in every language. */
export const over = (x: number, o: { width?: number; top?: number; bottom?: number }) => ({ left: x, ...o });
