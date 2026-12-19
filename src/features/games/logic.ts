/**
 * Pure game rules. Every phone derives the same state from the same session
 * and the moves it may see, so there is no game server to trust or keep alive.
 */
import { deck, rng, turnOf, type GameMove, type GameSession } from './model';

// ───────────────────────────────── answers in words

const ARTICLES = /^(the|a|an|le|la|les|l'|un|une|des|du|de la|el|los|las|il|lo|gli|der|die|das|ein|eine)\s+/;

/** Lower-case, accent-free, article-free form used to compare two free answers. */
export function normalizeAnswer(text: string): string {
  let s = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u064b-\u065f\u0670]/g, '') // Arabic diacritics
    .replace(/(^|\s)(l|d|j|qu)['\u2019]/g, '$1') // French elision: l'amour → amour
    .replace(/[.,!?;:"'’`()«»¿¡…-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(ARTICLES, '');
  if (s.startsWith('ال') && s.length > 3) s = s.slice(2);
  // plural "s" (roses → rose, pizzas → pizza)
  if (s.length > 3 && s.endsWith('s') && !s.endsWith('ss')) s = s.slice(0, -1);
  return s;
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** "Pizza" and "a pizza!" match, so do small typos in longer words. */
export function sameAnswer(a: string, b: string): boolean {
  const x = normalizeAnswer(a);
  const y = normalizeAnswer(b);
  if (!x || !y) return false;
  if (x === y) return true;
  return Math.min(x.length, y.length) >= 5 && distance(x, y) <= 1;
}

// ───────────────────────────────── rounds answered by both

export type Pair<P> = { mine: P; theirs: P };

/** The two sealed answers of a round and slot, once both are visible. */
export function revealed<P>(moves: GameMove<P>[], round: number, slot: string, me: string): Pair<P> | null {
  let mine: P | undefined;
  let theirs: P | undefined;
  for (const m of moves) {
    if (m.round !== round || m.slot !== slot) continue;
    if (m.player === me) mine = m.payload;
    else theirs = m.payload;
  }
  return mine !== undefined && theirs !== undefined ? { mine, theirs } : null;
}

export const latest = <P>(moves: GameMove<P>[], round: number, slot: string, player?: string) => {
  let out: GameMove<P> | undefined;
  for (const m of moves) if (m.round === round && m.slot === slot && (!player || m.player === player)) out = m;
  return out;
};

// ───────────────────────────────── this or that · would you rather

export type ChoiceAnswer = { mine: 0 | 1; guess: 0 | 1 };

/** Each person picks for themselves and guesses the other: one point per right guess. */
export function choiceScores(moves: GameMove<ChoiceAnswer>[], rounds: number, me: string) {
  let mine = 0;
  let theirs = 0;
  let same = 0;
  for (let r = 0; r < rounds; r++) {
    const p = revealed(moves, r, 'answer', me);
    if (!p) continue;
    if (p.mine.guess === p.theirs.mine) mine++;
    if (p.theirs.guess === p.mine.mine) theirs++;
    if (p.mine.mine === p.theirs.mine) same++;
  }
  return { mine, theirs, same };
}

// ───────────────────────────────── mind reader

export function syncCount(moves: GameMove<{ text: string }>[], rounds: number, me: string) {
  let n = 0;
  for (let r = 0; r < rounds; r++) {
    const p = revealed(moves, r, 'answer', me);
    if (p && sameAnswer(p.mine.text, p.theirs.text)) n++;
  }
  return n;
}

// ───────────────────────────────── trivia

/** Seeded order of the four options; the right one is option 0 in the bank. */
export function triviaOptions(seed: number, question: number): number[] {
  return deck(seed + question * 7919, 4, 'trivia-options');
}

export function triviaScores(moves: GameMove<{ choice: number }>[], rounds: number, me: string) {
  let mine = 0;
  let theirs = 0;
  for (let r = 0; r < rounds; r++) {
    const p = revealed(moves, r, 'answer', me);
    if (!p) continue;
    if (p.mine.choice === 0) mine++;
    if (p.theirs.choice === 0) theirs++;
  }
  return { mine, theirs };
}

// ───────────────────────────────── judged rounds (who knows who, emoji detective, two truths)

/** Points for the person guessing in rounds the other person judged right. */
export function judgedPoints(moves: GameMove<{ ok?: boolean }>[], order: [string, string], rounds: number, guesserOf: (round: number) => string) {
  const pts: Record<string, number> = { [order[0]]: 0, [order[1]]: 0 };
  for (let r = 0; r < rounds; r++) {
    const j = latest(moves, r, 'judge');
    if (j?.payload.ok) pts[guesserOf(r)] = (pts[guesserOf(r)] ?? 0) + 1;
  }
  return pts;
}

// ───────────────────────────────── two truths and a lie

export function twoTruthsPoints(moves: GameMove<{ index: number }>[], order: [string, string], rounds: number) {
  const pts: Record<string, number> = { [order[0]]: 0, [order[1]]: 0 };
  for (let r = 0; r < rounds; r++) {
    const teller = turnOf(order, r);
    const guesser = turnOf(order, r + 1);
    const lie = latest(moves, r, 'lie', teller);
    const guess = latest(moves, r, 'lie', guesser);
    if (!lie || !guess) continue;
    if (lie.payload.index === guess.payload.index) pts[guesser]++;
    else pts[teller]++;
  }
  return pts;
}

// ───────────────────────────────── story together

export function storyTurn(lines: GameMove<{ text: string }>[], order: [string, string]) {
  return turnOf(order, lines.length);
}

// ───────────────────────────────── memory match

export const MEMORY_FACES = ['💞', '🌙', '🍓', '🌻', '🐱', '☕', '🎈', '🦋'] as const;

export type MemoryState = { faces: number[]; matched: (string | null)[]; open: number[]; turn: string; pairs: Record<string, number>; done: boolean };

/**
 * Replays card flips in order. A flip only counts when it is the player's turn and
 * the card is face down; a found pair keeps the turn, a miss passes it.
 */
export function memoryState(seed: number, flips: GameMove<{ card: number }>[], order: [string, string], pairCount: number = MEMORY_FACES.length, salt = 'memory'): MemoryState {
  const faces = deck(seed, pairCount * 2, salt).map((i) => i % pairCount);
  const matched: (string | null)[] = faces.map(() => null);
  const pairs: Record<string, number> = { [order[0]]: 0, [order[1]]: 0 };
  let open: number[] = [];
  let turn = order[0];
  for (const f of flips) {
    const c = f.payload.card;
    if (f.player !== turn || c < 0 || c >= faces.length || matched[c]) continue;
    if (open.length === 2) open = []; // the previous miss is turned back on the next flip
    if (open.includes(c)) continue;
    open.push(c);
    if (open.length === 2) {
      const [a, b] = open;
      if (faces[a] === faces[b]) {
        matched[a] = matched[b] = turn;
        pairs[turn]++;
        open = [];
      } else {
        turn = turn === order[0] ? order[1] : order[0];
      }
    }
  }
  return { faces, matched, open, turn, pairs, done: matched.every(Boolean) };
}

// ───────────────────────────────── puzzle partners (light up every heart)

export const PUZZLE_SIZE = 5;

const pressCells = (cell: number, n = PUZZLE_SIZE) => {
  const x = cell % n;
  const y = Math.floor(cell / n);
  const out = [cell];
  if (x > 0) out.push(cell - 1);
  if (x < n - 1) out.push(cell + 1);
  if (y > 0) out.push(cell - n);
  if (y < n - 1) out.push(cell + n);
  return out;
};

/** The scrambled start: random presses on a lit board, so it is always solvable. */
export function puzzleStart(seed: number, n = PUZZLE_SIZE): boolean[] {
  const r = rng(seed ^ 0x5a5a5a);
  const lit = Array.from({ length: n * n }, () => true);
  const presses = 6 + Math.floor(r() * 5);
  for (let i = 0; i < presses; i++) for (const c of pressCells(Math.floor(r() * n * n), n)) lit[c] = !lit[c];
  if (lit.every(Boolean)) for (const c of pressCells(Math.floor((n * n) / 2), n)) lit[c] = !lit[c];
  return lit;
}

/** Presses commute, so both partners can tap at once and still agree. */
export function puzzleBoard(seed: number, presses: GameMove<{ cell: number }>[], n = PUZZLE_SIZE) {
  const lit = puzzleStart(seed, n);
  for (const p of presses) {
    const c = p.payload.cell;
    if (c < 0 || c >= n * n) continue;
    for (const k of pressCells(c, n)) lit[k] = !lit[k];
  }
  return { lit, solved: lit.every(Boolean) };
}

// ───────────────────────────────── love bingo

export const BINGO_SIZE = 4;

export function bingoCells(seed: number, bankSize: number): number[] {
  return deck(seed, bankSize, 'bingo').slice(0, BINGO_SIZE * BINGO_SIZE);
}

export function bingoMarks(marks: GameMove<{ cell: number }>[]) {
  const marked = Array.from({ length: BINGO_SIZE * BINGO_SIZE }, () => false);
  for (const m of marks) if (m.payload.cell >= 0 && m.payload.cell < marked.length) marked[m.payload.cell] = !marked[m.payload.cell];
  return marked;
}

export function bingoLines(marked: boolean[], n = BINGO_SIZE): number[][] {
  const lines: number[][] = [];
  for (let i = 0; i < n; i++) {
    lines.push(Array.from({ length: n }, (_, j) => i * n + j));
    lines.push(Array.from({ length: n }, (_, j) => j * n + i));
  }
  lines.push(Array.from({ length: n }, (_, j) => j * n + j));
  lines.push(Array.from({ length: n }, (_, j) => j * n + (n - 1 - j)));
  return lines.filter((l) => l.every((c) => marked[c]));
}

// ───────────────────────────────── doodle duel

/** Strokes are stored as flat [x, y, x, y…] lists on a 0…1000 grid. */
export type Doodle = { strokes: number[][]; colors: string[] };

export function simplifyStroke(points: number[], minStep = 6): number[] {
  if (points.length <= 4) return points;
  const out = [points[0], points[1]];
  for (let i = 2; i < points.length - 2; i += 2) {
    const dx = points[i] - out[out.length - 2];
    const dy = points[i + 1] - out[out.length - 1];
    if (dx * dx + dy * dy >= minStep * minStep) out.push(points[i], points[i + 1]);
  }
  out.push(points[points.length - 2], points[points.length - 1]);
  return out;
}

export function strokePath(points: number[]): string {
  if (points.length < 2) return '';
  if (points.length === 2) return `M${points[0]} ${points[1]}l0.1 0`;
  let d = `M${points[0]} ${points[1]}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = (points[i] + points[i + 2]) / 2;
    const my = (points[i + 1] + points[i + 3]) / 2;
    d += `Q${points[i]} ${points[i + 1]} ${mx} ${my}`;
  }
  return `${d}L${points[points.length - 2]} ${points[points.length - 1]}`;
}

// ───────────────────────────────── round status helpers

export type Phase = 'answer' | 'waiting' | 'reveal';

/** Where a "both answer, then reveal" round stands for me. */
export function phaseOf(session: Pick<GameSession, 'round'>, answered: { round: number; slot: string; player: string }[], me: string, slot = 'answer'): Phase {
  const here = answered.filter((a) => a.round === session.round && a.slot === slot);
  const mine = here.some((a) => a.player === me);
  const theirs = here.some((a) => a.player !== me);
  return !mine ? 'answer' : theirs ? 'reveal' : 'waiting';
}
