import { describe, expect, it } from 'vitest';
import { bar, chord, midi, type Track, TRACKS } from './score';

describe('the music', () => {
  it('reads notes and chords', () => {
    expect(midi('A4')).toBe(69);
    expect(midi('Bb3')).toBe(58);
    expect(chord('F#m7')).toEqual({ root: 6, bass: 6, tones: [0, 3, 7, 10] });
    expect(chord('D/F#').bass).toBe(6);
  });
  it.each(Object.entries(TRACKS) as [string, Track][])('%s is written out in full', (_name, t) => {
    const chords = t.chords.split(' ');
    for (const l of t.layers) {
      const src = 'hits' in l ? l.hits : 'notes' in l ? l.notes : 'tune' in l ? l.tune : null;
      if (src === null) continue;
      const bars = src.split('|').map((b) => b.trim().split(/\s+/));
      if ('tune' in l) expect(bars).toHaveLength(chords.length);
      for (const b of bars) expect(b).toHaveLength(t.steps);
    }
    for (let n = 0; n < chords.length * 2; n++)
      for (const e of bar(t, n, 1)) {
        expect(e.step).toBeGreaterThanOrEqual(0);
        expect(e.gain).toBeGreaterThan(0);
        if ('midi' in e) {
          expect(e.midi).toBeGreaterThanOrEqual(28);
          expect(e.midi).toBeLessThanOrEqual(96);
        }
      }
  });
  it.each(Object.entries(TRACKS) as [string, Track][])('the tune of %s belongs to its chords', (_name, t) => {
    // Long notes on a strong beat must fit the chord or its scale colours.
    const names = t.chords.split(' ');
    let clash = 0;
    let all = 0;
    for (const l of t.layers) {
      if (!('tune' in l)) continue;
      l.tune.split('|').forEach((b, i) => {
        const first = b.trim().split(/\s+/)[0];
        if (first === '.' || first === '-') return;
        const c = chord(names[i]);
        const d = (midi(first) - c.root + 120) % 12;
        all++;
        const third = c.tones.includes(3) ? 4 : 3;
        if (d === 1 || d === 6 || d === third || (d === 8 && !c.tones.includes(8))) clash++;
      });
    }
    expect(clash / Math.max(1, all)).toBeLessThan(0.08);
  });
});
