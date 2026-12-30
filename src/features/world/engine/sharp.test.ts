import { describe, expect, it } from 'vitest';
import { gathers, moving, posed, Rest, resting, type Screen } from './sharp';

const phone: Screen = { side: 392, dpr: 2.75, phone: true, cap: 1.35 };
const lines = (k: number | null) => (k === null ? null : Math.round(k * phone.side));
const STEPS = [0, 1, 2, 3, 4];

describe('sharpness', () => {
  it('moves in 720 lines and rests in full HD', () => {
    expect(lines(moving('balanced', 0, phone))).toBe(720);
    // 392 x 2.75: every pixel the screen has.
    expect(lines(resting('balanced', 0, 0, phone))).toBe(1078);
  });
  it('never goes under 540 lines, and gives up grass before sharpness', () => {
    for (const p of ['smooth', 'balanced', 'full'] as const) for (const s of STEPS) expect(lines(moving(p, s, phone))).toBeGreaterThanOrEqual(540);
    expect(lines(moving('balanced', 2, phone))).toBe(720);
  });
  it('stays in full HD when asked to, whatever happens', () => {
    for (const s of STEPS) expect(lines(moving('full', s, phone))).toBe(1078);
  });
  it('never draws more than the screen has', () => {
    expect(moving('full', 0, { ...phone, dpr: 1.5 })).toBe(1.5);
    expect(resting('balanced', 0, 0, { ...phone, dpr: 1.5 })).toBeNull();
  });
  it('opens with every pixel of the screen, and never under 720 lines', () => {
    expect([0, 1, 2, 3].map((s) => lines(posed(s, phone)))).toEqual([1078, 900, 720, 720]);
  });
  it('gathers the sharp picture on a device too slow to draw it', () => {
    expect(resting('balanced', 1, 0, phone)).toBeNull();
    expect([gathers('balanced', 0, phone), gathers('balanced', 1, phone), gathers('smooth', 0, phone), gathers('full', 1, phone)]).toEqual([false, true, true, false]);
  });
});

describe('rest', () => {
  const run = (r: Rest, s: number, fps: number, still = true) => {
    for (let t = 0; t < s; t += 1 / fps) r.tick(1 / fps, still);
  };
  it('begins after a moment and ends with the first step', () => {
    const r = new Rest();
    run(r, 0.3, 60);
    expect(r.on).toBe(false);
    run(r, 0.4, 60);
    expect(r.on).toBe(true);
    expect(r.tick(1 / 60, false)).toBe(true);
    expect(r.on).toBe(false);
  });
  it('keeps the sharp picture when it is drawn calmly', () => {
    const r = new Rest();
    run(r, 20, 30);
    expect(r.step).toBe(0);
  });
  it('learns when that is too slow', () => {
    const r = new Rest();
    run(r, 3, 14);
    expect(r.step).toBe(1);
    expect(r.on).toBe(true);
  });
});
