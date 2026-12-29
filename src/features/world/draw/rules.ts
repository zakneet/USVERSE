import type { Level } from '@/features/games/model';
import { LEVELS } from '@/features/games/model';
import { random } from '../island/map';

/** Free: one canvas for two. Guess: one draws, the other finds the word. Halves: each a half, unseen. */
export const WAYS = ['free', 'guess', 'halves'] as const;
export type Way = (typeof WAYS)[number];
/** Words written for each level, in `world.draw.<level>`, and figures for the halves, in `world.draw.figure`. */
export const WORDS = 36;
export const FIGURES = 18;
export const ROUNDS = 6;
export const PICK_SECONDS = 12;
export const DRAW_SECONDS = 80;
export const HALF_SECONDS = 75;
/** Letters to choose from. */
export const TILES = 12;

export const wayOf = (o: Record<string, unknown> | undefined): Way => (WAYS.includes(o?.way as Way) ? (o!.way as Way) : 'free');
export const levelIn = (o: Record<string, unknown> | undefined): Level => (LEVELS.includes(o?.level as Level) ? (o!.level as Level) : 'easy');

const shuffled = <T>(list: readonly T[], rnd: () => number): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Three words to choose from in every round, none of them twice. */
export function plan(seed: number, rounds = ROUNDS, words = WORDS): number[][] {
  const all = shuffled(
    Array.from({ length: words }, (_, i) => i),
    random(seed),
  );
  return Array.from({ length: rounds }, (_, r) => all.slice(r * 3, r * 3 + 3));
}
export const figureOf = (seed: number) => Math.floor(random(seed ^ 0x51ab)() * FIGURES);

/** The letters one looks for: capitals, without accents or signs. A gap stands before a new word. */
export function letters(word: string): { ch: string; gap: boolean }[] {
  const out: { ch: string; gap: boolean }[] = [];
  let gap = false;
  const flat = word.replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').normalize('NFD').replace(/\p{M}/gu, '').toLocaleUpperCase('en');
  for (const ch of flat) {
    if (/\p{L}|\p{N}/u.test(ch)) {
      out.push({ ch, gap: gap && out.length > 0 });
      gap = false;
    } else gap = true;
  }
  return out;
}
const LATIN = 'AAABCDEEEEFGHIIILLMNNOOPRRSSTTUUV';
const ARABIC = 'اااابتثجحخدذرزسشصضطعغفقكلللممنننهوويي';
/** The letters of the word among others, in no order. */
export function tilesFor(word: string, seed: number): string[] {
  const own = letters(word).map((l) => l.ch);
  const rnd = random(seed ^ 0x1f3d);
  const from = /[\u0600-\u06ff]/.test(own.join('')) ? ARABIC : LATIN;
  const n = Math.max(TILES, own.length + 3);
  while (own.length < n) own.push(from[Math.floor(rnd() * from.length)]);
  return shuffled(own, rnd);
}

/** A word found quickly is worth more, for both of us together. */
export const worth = (left: number, level: Level) => Math.round((60 + Math.max(0, left)) * { easy: 1, medium: 1.25, hard: 1.4 }[level]);
export const starsFor = (found: number, rounds = ROUNDS) => (found >= rounds ? 3 : found >= rounds - 2 ? 2 : found >= 2 ? 1 : 0);
