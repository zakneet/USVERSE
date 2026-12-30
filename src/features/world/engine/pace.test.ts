import { describe, expect, it } from 'vitest';
import { Pace, STEPS } from './pace';

/** Plays pictures that last a whole number of screen refreshes, unevenly, `fps` a second on average. */
function play(p: Pace, seconds: number, fps: (step: number) => number, calm = false) {
  let owed = 0;
  let changes = 0;
  for (let t = 0, i = 0; t < seconds; i++) {
    owed += 60 / fps(p.step) + (i % 2 ? 0.8 : -0.8);
    const n = Math.max(1, Math.round(owed));
    owed -= n;
    t += n / 60;
    if (p.tick(n / 60, calm)) changes++;
  }
  return changes;
}

describe('pace', () => {
  it('leaves a device alone that keeps up', () => {
    const p = new Pace();
    expect(play(p, 60, () => 60)).toBe(0);
    expect(p.step).toBe(0);
  });

  it('sees uneven pictures at 35 a second as slow, within three seconds', () => {
    const p = new Pace();
    play(p, 3, () => 35);
    expect(p.step).toBeGreaterThan(0);
  });

  it('settles where the device keeps up, and stays there', () => {
    const p = new Pace();
    const speed = (s: number) => [38, 46, 60, 60, 60][s];
    play(p, 10, speed);
    expect(p.step).toBe(2);
    // Tries to give something back now and then, less and less often.
    expect(play(p, 300, speed)).toBeLessThanOrEqual(8);
  });

  it('gives everything back when there is room again', () => {
    const p = new Pace(3);
    play(p, 60, () => 60);
    expect(p.step).toBe(0);
  });

  it('says when nothing more can be done', () => {
    const p = new Pace();
    play(p, 20, () => 24);
    expect(p.step).toBe(STEPS.length - 1);
    expect(p.spent).toBe(true);
  });

  it('takes thirty on purpose for sixty, and a pause for nothing', () => {
    const p = new Pace();
    expect(play(p, 30, () => 30, true)).toBe(0);
    for (let i = 0; i < 50; i++) expect(p.tick(3)).toBe(false);
  });

  it('keeps its sharpness at forty-five a second when that is enough', () => {
    const p = new Pace(0, 40);
    play(p, 20, () => 46);
    expect(p.step).toBe(0);
    play(p, 5, () => 33);
    expect(p.step).toBeGreaterThan(0);
  });

  it('starts from what it had learnt, whatever was stored', () => {
    expect(new Pace(2).step).toBe(2);
    expect(new Pace(NaN).step).toBe(0);
    expect(new Pace(99).step).toBe(STEPS.length - 1);
  });
});
