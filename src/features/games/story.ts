/**
 * Games made from the couple's own story. The server picks the material when a game starts
 * (only what both partners can already see) and keeps it on the session; both phones turn it
 * into the same questions here, from the session seed. Plain TypeScript, tested by Vitest.
 */
import { deck, rng, type GameMove } from './model';

export type StoryMaterial = {
  photos?: { id: string; path: string }[];
  sentences?: { by: string; at: string; text: string }[];
  began?: string | null;
  places?: { title: string; on: string; emoji: string | null }[];
  events?: { title: string; on: string; kind: string }[];
  dates?: { title: string; on: string }[];
  songs?: { title: string; artist: string | null; place: string | null; ours: boolean }[];
};

export const STORY_GAMES = ['remember-when', 'photo-match', 'finish-sentence'] as const;

// ───────────────────────────────── "Remember when…"

/** An answer is either a month ("2024-06") shown in the reader's language, or a title. */
export type StoryOption = { t: 'month'; v: string } | { t: 'text'; v: string };

export type RememberKind = 'whenPlace' | 'whenEvent' | 'whenDate' | 'whenBegan' | 'whereOn' | 'ourSong' | 'songPlace' | 'whichFirst';

export type RememberQuestion = {
  kind: RememberKind;
  /** Placeholders of the question text; `date` is a calendar date to format. */
  params: { title?: string; date?: string };
  emoji: string;
  options: StoryOption[];
  /** Index of the right option. */
  answer: number;
};

const monthOf = (d: string) => d.slice(0, 7);

export function shiftMonth(ym: string, k: number) {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

function shuffle<T>(items: T[], r: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The right option plus decoys, shuffled; returns the options and where the right one landed. */
function withAnswer(right: StoryOption, decoys: StoryOption[], r: () => number) {
  const all = shuffle([right, ...decoys], r);
  return { options: all, answer: all.indexOf(right) };
}

/** Three months that are not the right one: other months of our story first, then nearby months (never after our latest memory). */
function monthDecoys(right: string, known: string[], r: () => number): StoryOption[] {
  const latest = [...known, right].sort().at(-1)!;
  const picked: string[] = [];
  for (const m of shuffle(known, r)) if (m !== right && !picked.includes(m) && picked.length < 3) picked.push(m);
  for (const k of [-1, 1, -2, 2, -3, 3, -6, 6, -12, 12, -24, -36]) {
    if (picked.length >= 3) break;
    const m = shiftMonth(right, k);
    if (m !== right && m <= latest && !picked.includes(m)) picked.push(m);
  }
  return picked.map((v) => ({ t: 'month', v }));
}

function textDecoys(right: string, pool: string[], r: () => number, n = 3): StoryOption[] {
  const seen = new Set([right.toLowerCase()]);
  const out: StoryOption[] = [];
  for (const v of shuffle(pool, r)) {
    if (out.length >= n || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push({ t: 'text', v });
  }
  return out;
}

/** The questions of a "Remember when…" game, the same on both phones. */
export function rememberQuestions(m: StoryMaterial, seed: number, count: number): RememberQuestion[] {
  const r = rng((seed ^ 0x5eed) >>> 0);
  const places = m.places ?? [];
  const events = m.events ?? [];
  const dates = m.dates ?? [];
  const songs = m.songs ?? [];
  const dated = [...places.map((p) => ({ title: p.title, on: p.on })), ...events, ...dates];
  const known = [...new Set([...dated.map((d) => monthOf(d.on)), ...(m.began ? [monthOf(m.began)] : [])])];
  const pool: RememberQuestion[] = [];

  const when = (kind: RememberKind, title: string, on: string, emoji: string) => {
    const { options, answer } = withAnswer({ t: 'month', v: monthOf(on) }, monthDecoys(monthOf(on), known, r), r);
    pool.push({ kind, params: { title }, emoji, options, answer });
  };

  for (const p of places) {
    // Places whose day is not shared with the others can also be asked the other way round.
    const others = places.filter((o) => o.on !== p.on && o.title.toLowerCase() !== p.title.toLowerCase()).map((o) => o.title);
    if (new Set(others.map((o) => o.toLowerCase())).size >= 2 && r() < 0.5) {
      const { options, answer } = withAnswer({ t: 'text', v: p.title }, textDecoys(p.title, others, r), r);
      pool.push({ kind: 'whereOn', params: { date: p.on }, emoji: p.emoji ?? '📍', options, answer });
    } else when('whenPlace', p.title, p.on, p.emoji ?? '📍');
  }
  for (const e of events) when('whenEvent', e.title, e.on, '📅');
  for (const d of dates) when('whenDate', d.title, d.on, '🥂');
  if (m.began) when('whenBegan', '', m.began, '💞');

  const songTitles = [...new Set(songs.map((s) => s.title))];
  const ours = songs.find((s) => s.ours);
  if (ours && songTitles.length >= 3) {
    const { options, answer } = withAnswer({ t: 'text', v: ours.title }, textDecoys(ours.title, songTitles, r), r);
    pool.push({ kind: 'ourSong', params: {}, emoji: '🎶', options, answer });
  }
  const placeTitles = [...new Set(places.map((p) => p.title))];
  for (const s of songs) {
    if (!s.place || placeTitles.filter((p) => p !== s.place).length < 2) continue;
    const { options, answer } = withAnswer({ t: 'text', v: s.place }, textDecoys(s.place, placeTitles, r), r);
    pool.push({ kind: 'songPlace', params: { title: s.title }, emoji: '🎶', options, answer });
  }

  // "Which came first?" for two memories on different days.
  const order = shuffle(dated, r);
  for (let i = 0; i + 1 < order.length && pool.filter((q) => q.kind === 'whichFirst').length < 2; i += 2) {
    const [a, b] = [order[i], order[i + 1]];
    if (a.on === b.on || a.title.toLowerCase() === b.title.toLowerCase()) continue;
    const first = a.on < b.on ? a : b;
    const { options, answer } = withAnswer({ t: 'text', v: first.title }, [{ t: 'text', v: (first === a ? b : a).title }], r);
    pool.push({ kind: 'whichFirst', params: {}, emoji: '⏳', options, answer });
  }

  if (!pool.length) return [];
  const picked = deck(seed, pool.length, 'remember').map((i) => pool[i]);
  return Array.from({ length: count }, (_, i) => picked[i % picked.length]);
}

/** Points per player: one per right answer, over the rounds both answered. */
export function rememberScores(moves: GameMove<{ choice: number }>[], questions: RememberQuestion[], me: string) {
  let mine = 0;
  let theirs = 0;
  for (const mv of moves) {
    if (mv.slot !== 'answer' || !questions[mv.round]) continue;
    if (mv.payload.choice !== questions[mv.round].answer) continue;
    if (mv.player === me) mine++;
    else theirs++;
  }
  return { mine, theirs };
}

// ───────────────────────────────── "Finish my sentence"

export type SentenceRound = {
  /** Who wrote the sentence, and who guesses how it ends. */
  author: string;
  guesser: string;
  start: string;
  options: string[];
  answer: number;
  at: string;
};

/** Splits a sentence after about half its words, keeping at least three words before and two after. */
export function splitSentence(text: string): { start: string; end: string } {
  const words = text.trim().split(/\s+/);
  let cut = Math.max(3, Math.ceil(words.length / 2));
  if (words.length - cut < 2) cut = words.length - 2;
  return { start: words.slice(0, cut).join(' '), end: words.slice(cut).join(' ') };
}

/**
 * The rounds of a "Finish my sentence" game. Turns alternate: in each round one of you guesses
 * how the other finished a sentence they wrote you; if one of you has no sentences left, the
 * other's are used.
 */
export function sentenceRounds(m: StoryMaterial, seed: number, order: [string, string], count: number): SentenceRound[] {
  const r = rng((seed ^ 0xf1215) >>> 0);
  const all = (m.sentences ?? []).map((s) => ({ ...s, ...splitSentence(s.text) }));
  if (all.length < 3) return [];
  const shuffled = deck(seed, all.length, 'sentence').map((i) => all[i]);
  const used = new Set<number>();
  const rounds: SentenceRound[] = [];
  for (let round = 0; round < count; round++) {
    const want = order[(round + 1) % 2];
    let idx = shuffled.findIndex((s, i) => !used.has(i) && s.by === want);
    if (idx < 0) idx = shuffled.findIndex((_, i) => !used.has(i));
    if (idx < 0) {
      used.clear();
      idx = round % shuffled.length;
    }
    used.add(idx);
    const s = shuffled[idx];
    const others = shuffled.filter((o, i) => i !== idx && o.end.toLowerCase() !== s.end.toLowerCase()).map((o) => o.end);
    const decoys = textDecoys(s.end, others, r, 2).map((o) => o.v);
    const options = shuffle([s.end, ...decoys], r);
    const guesser = s.by === order[0] ? order[1] : order[0];
    rounds.push({ author: s.by, guesser, start: s.start, options, answer: options.indexOf(s.end), at: s.at });
  }
  return rounds;
}

/** One point for each sentence a player finished right. */
export function sentenceScores(moves: GameMove<{ choice: number }>[], rounds: SentenceRound[], me: string) {
  let mine = 0;
  let theirs = 0;
  for (const mv of moves) {
    const q = rounds[mv.round];
    if (mv.slot !== 'guess' || !q || mv.player !== q.guesser || mv.payload.choice !== q.answer) continue;
    if (mv.player === me) mine++;
    else theirs++;
  }
  return { mine, theirs };
}
