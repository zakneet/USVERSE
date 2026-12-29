import { describe, expect, it } from 'vitest';
import { fit, flight, HOME, isWide } from './view';

const PHONES = [
  [320, 568],
  [360, 740],
  [390, 844],
  [430, 932],
  [768, 1024],
  [844, 390],
  [667, 375],
  [1440, 900],
];

describe('the first screen', () => {
  it('keeps the swing, the numbers and the mailbox in sight on every screen', () => {
    for (const [w, h] of PHONES) {
      const wide = isWide(w, h);
      const shot = wide ? HOME.wide : HOME.tall;
      const bottom = wide ? 70 : 150;
      const left = wide ? 72 : 0;
      const f = fit(shot, w, h, { bottom, left, right: 0 });
      expect(f.x(0), `${w}x${h}`).toBeGreaterThanOrEqual(left - 0.01);
      expect(f.x(shot.w)).toBeLessThanOrEqual(w + 0.01);
      expect(f.y(shot.low)).toBeCloseTo(h - bottom);
      expect(f.y(0)).toBeGreaterThanOrEqual(-0.01);
    }
  });
  it('shows the picture as it was drawn on the phone it was drawn for', () => {
    const f = fit(HOME.tall, 390, 844, { bottom: 844 - HOME.tall.low, left: 0, right: 0 });
    expect(f.s).toBeCloseTo(1);
    expect(f.x(37)).toBeCloseTo(37);
    expect(f.y(99)).toBeCloseTo(99);
  });
  it('flies down to exactly where the first screen looks from, without a jump on the way', () => {
    for (const end of [HOME.tall, HOME.wide]) {
      const last = flight(1, end);
      last.at.forEach((v, i) => expect(v).toBeCloseTo(end.at[i], 2));
      last.to.forEach((v, i) => expect(v).toBeCloseTo(end.to[i], 2));
      let was = flight(0, end).at;
      for (let t = 0.01; t <= 1; t += 0.01) {
        const now = flight(t, end).at;
        expect(Math.hypot(...now.map((v, i) => v - was[i]))).toBeLessThan(2.4);
        was = now;
      }
    }
  });
});
