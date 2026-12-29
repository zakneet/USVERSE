import { describe, expect, it } from 'vitest';
import en from '@/i18n/locales/en.json';
import fr from '@/i18n/locales/fr.json';
import ar from '@/i18n/locales/ar.json';
import { FIGURES, figureOf, letters, plan, ROUNDS, starsFor, TILES, tilesFor, WORDS, worth } from './rules';

const ALL = { en, fr, ar } as unknown as Record<string, { world: { draw: Record<string, Record<string, string>> } }>;

describe('drawing together', () => {
  it('offers three words a round, none twice', () => {
    for (let seed = 0; seed < 40; seed++) {
      const p = plan(seed);
      expect(p).toHaveLength(ROUNDS);
      const flat = p.flat();
      expect(new Set(flat).size).toBe(ROUNDS * 3);
      expect(Math.max(...flat)).toBeLessThan(WORDS);
    }
    expect(plan(7)).toEqual(plan(7));
  });
  it('has every word and figure in all three languages, short enough to spell', () => {
    for (const [lang, l] of Object.entries(ALL)) {
      for (const level of ['easy', 'medium', 'hard']) {
        const words = Object.values(l.world.draw[level]);
        expect(words, `${lang} ${level}`).toHaveLength(WORDS);
        expect(new Set(words).size, `${lang} ${level}`).toBe(WORDS);
        for (const w of words) {
          expect(letters(w).length, `${lang} ${w}`).toBeGreaterThan(1);
          expect(letters(w).length, `${lang} ${w}`).toBeLessThanOrEqual(16);
        }
      }
      expect(Object.keys(l.world.draw.figure)).toHaveLength(FIGURES);
    }
  });
  it('spells without accents, and marks where a word begins', () => {
    expect(
      letters('Cœur brisé')
        .map((x) => x.ch)
        .join(''),
    ).toBe('COEURBRISE');
    expect(letters('feu d’artifice').filter((x) => x.gap)).toHaveLength(2);
    expect(
      letters('أرجوحة')
        .map((x) => x.ch)
        .join(''),
    ).toBe('ارجوحة');
  });
  it('always gives the letters of the word', () => {
    for (const w of ['chat', 'montagnes russes', 'شمس', 'رقصة إغراء']) {
      const t = tilesFor(w, 3);
      expect(t.length).toBeGreaterThanOrEqual(TILES);
      const left = [...t];
      for (const { ch } of letters(w)) {
        const i = left.indexOf(ch);
        expect(i).toBeGreaterThanOrEqual(0);
        left.splice(i, 1);
      }
      expect(tilesFor(w, 3)).toEqual(t);
    }
  });
  it('rewards speed, difficulty and many words found', () => {
    expect(worth(60, 'easy')).toBeGreaterThan(worth(10, 'easy'));
    expect(worth(60, 'hard')).toBeGreaterThan(worth(60, 'easy'));
    expect([0, 1, 2, 4, 6].map((n) => starsFor(n))).toEqual([0, 0, 1, 2, 3]);
    expect(figureOf(12)).toBe(figureOf(12));
  });
});
