import type { Picture } from '@/lib/picture';

/** A screen: its short side in pixels of the page, how many real ones each has, and whether it is held in the hand. */
export type Screen = { side: number; dpr: number; phone: boolean; cap: number };

/** Lines on the short side while moving, step by step. Grass and smoothing go first; never under 540. */
const MOVING: Record<Picture, readonly number[]> = { smooth: [540, 540, 540, 540, 540], balanced: [720, 720, 720, 630, 540], full: [1080, 1080, 1080, 1080, 1080] };
/** Lines drawn while nobody walks. A device too slow for them gathers the sharp picture from several ordinary ones. */
const RESTING: Record<Picture, readonly number[]> = { smooth: [], balanced: [1080], full: [] };
/** The first thing one sees, from the swing: every pixel of the screen, thirty times a second; less only if that is too much. */
const POSED = [1080, 900, 720];
export const posed = (step: number, s: Screen) => (s.phone ? Math.min(s.dpr, POSED[Math.min(step, POSED.length - 1)] / s.side) : Math.min(2, s.dpr));

/** Computers have pixels to spare: a share of what they are given. */
const SHARE: Record<Picture, readonly number[]> = { smooth: [0.8, 0.8, 0.8, 0.73, 0.66], balanced: [1, 1, 0.9, 0.81, 0.7], full: [1, 1, 1, 1, 1] };

/** Real pixels for each pixel of the page while moving. */
export function moving(p: Picture, step: number, s: Screen): number {
  if (!s.phone) return Math.min(s.dpr, p === 'full' ? Math.max(2, s.cap) : s.cap) * SHARE[p][step];
  return Math.min(s.dpr, MOVING[p][step] / s.side);
}

/** Whether resting pictures are gathered: each a hair beside the last, laid together at the full sharpness of the canvas. */
export const gathers = (p: Picture, rest: number, s: Screen) => s.phone && p !== 'full' && rest >= RESTING[p].length;

/** The same while resting, or null when there is nothing to gain. */
export function resting(p: Picture, rest: number, step: number, s: Screen): number | null {
  const lines = s.phone ? RESTING[p][rest] : undefined;
  if (!lines) return null;
  const k = Math.min(s.dpr, lines / s.side);
  return k > moving(p, step, s) * 1.05 ? k : null;
}

/**
 * Whether we are at rest, and whether the device draws the sharp picture calmly enough.
 * Rest begins after a moment without steps and ends with the first one.
 */
export class Rest {
  on = false;
  /** 1 once drawing at full sharpness has turned out too much for this device. */
  step = 0;
  private quiet = 0;
  private mean = 1 / 30;
  private slow = 0;

  /** `last`: the step that is never judged; `patience`: seconds of slowness before giving up. */
  constructor(
    private readonly last = 1,
    private readonly patience = 0.8,
  ) {}

  /** One picture later. Returns whether anything has changed. */
  tick(dt: number, still: boolean): boolean {
    if (!still) {
      const was = this.on;
      this.on = false;
      this.quiet = 0;
      return was;
    }
    if (dt > 0.4) return false;
    this.quiet += dt;
    if (!this.on) {
      if (this.quiet < 0.5) return false;
      this.on = true;
      this.mean = 1 / 30;
      // The first pictures also prepare the bigger sheet.
      this.slow = -0.6;
      return true;
    }
    if (this.step >= this.last) return false;
    this.mean += (Math.min(dt, 0.2) - this.mean) * 0.1;
    this.slow = this.slow < 0 ? this.slow + dt : this.mean > 1 / 23 ? this.slow + dt : 0;
    if (this.slow < this.patience) return false;
    this.step++;
    this.mean = 1 / 30;
    this.slow = -0.6;
    return true;
  }
  again(step = 0) {
    this.on = false;
    this.step = step;
    this.quiet = this.slow = 0;
  }
}
