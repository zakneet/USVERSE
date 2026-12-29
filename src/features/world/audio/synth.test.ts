import { describe, expect, it } from 'vitest';
import { random } from '../island/map';
import { openBank, pack } from './bank';
import { note, type Voice } from './notes';
import { KIT, LOOPS, SOUNDS } from './synth';

const SR = 22050;
type Make = (sr: number, rnd: () => number) => Float32Array;
const measure = (b: Float32Array) => {
  let peak = 0;
  let power = 0;
  for (const v of b) {
    if (!Number.isFinite(v)) return { peak: NaN, rms: NaN };
    peak = Math.max(peak, Math.abs(v));
    power += v * v;
  }
  return { peak, rms: Math.sqrt(power / b.length) };
};

describe('the sounds', () => {
  it.each(Object.entries({ ...SOUNDS, ...LOOPS, ...KIT }))('%s is audible and never clips', (_name, make) => {
    const b = make(SR, random(3));
    const { peak, rms } = measure(b);
    expect(peak).toBeGreaterThan(0.2);
    expect(peak).toBeLessThanOrEqual(1);
    expect(rms).toBeGreaterThan(0.005);
    expect(b.length / SR).toBeLessThan(12);
  });
  it.each(Object.entries(LOOPS))('%s repeats without a click', (_name, make) => {
    const b = make(SR, random(3));
    let usual = 0;
    for (let i = 1; i < b.length; i++) usual = Math.max(usual, Math.abs(b[i] - b[i - 1]));
    expect(Math.abs(b[0] - b[b.length - 1])).toBeLessThanOrEqual(usual * 1.05);
  });
  it.each(['guitar', 'harp', 'mandolin', 'bass', 'box', 'marimba', 'piano', 'accordion', 'pizz', 'stab', 'oud'] as Voice[])('%s is in tune', (v) => {
    const f = v === 'bass' ? 110 : 440;
    const b = note(SR, random(3), v, f);
    expect(measure(b).peak).toBeLessThanOrEqual(1);
    // Strongest repeat distance near the expected one.
    const n = Math.min(4000, b.length / 2);
    const from = Math.floor(SR * 0.06);
    let best = 0;
    let at = 0;
    for (let lag = Math.floor((SR / f) * 0.94); lag <= Math.ceil((SR / f) * 1.06); lag++) {
      let s = 0;
      for (let i = from; i < from + n; i++) s += b[i] * b[i + lag];
      if (s > best) [best, at] = [s, lag];
    }
    expect(Math.abs(SR / at / f - 1)).toBeLessThan(0.03);
  });
  it('come back from the packed file almost unchanged', () => {
    const b = (SOUNDS.ding as Make)(SR, random(3));
    const bank = openBank(
      pack(SR, [
        ['a', (KIT.kick as Make)(SR, random(1))],
        ['fx:ding:0', b],
      ]).buffer,
    );
    const c = bank.get('fx:ding:0')!;
    expect(bank.rate).toBe(SR);
    expect(bank.get('nothing')).toBeNull();
    expect(c).toHaveLength(b.length);
    let [err, all] = [0, 0];
    for (let i = 0; i < b.length; i++) {
      err += (b[i] - c[i]) ** 2;
      all += b[i] ** 2;
    }
    expect(err / all).toBeLessThan(0.01);
  });
});
