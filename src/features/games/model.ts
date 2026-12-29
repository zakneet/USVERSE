import type { AccentName } from '@/design/tokens';

export const GAME_IDS = [
  'mind-reader',
  'who-knows',
  'this-or-that',
  'would-you-rather',
  'truth-or-dare',
  'memory-match',
  'doodle-duel',
  'emoji-detective',
  'story-together',
  'two-truths',
  'couple-trivia',
  'puzzle-partners',
  'future-predictions',
  'love-bingo',
  'secret-mission',
  'remember-when',
  'photo-match',
  'finish-sentence',
] as const;
export type GameId = (typeof GAME_IDS)[number];

export type GameSession = {
  id: string;
  couple_id: string;
  game: GameId;
  created_by: string;
  seed: number;
  rounds: number;
  round: number;
  status: 'active' | 'finished' | 'abandoned';
  rev: number;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
  mood: Mood;
  /** Both partners allow spicy cards (decided by the server when the game starts). */
  spicy: boolean;
  /** Where this session starts in the couple's shuffled deck, so cards don't repeat across games. */
  deck_start: number;
  /** The couple's own cards for this game, copied when it started. */
  extra: ExtraCard[];
  /** 1: started before the decks grew, drawn the old way. */
  deck_v: number;
  /** Games from our story: what the server picked from the couple's shared memories when the game started. */
  story?: import('./story').StoryMaterial;
};

export type ExtraCard = { id: string; bank: Bank; body: Record<string, string> };

export type GameMove<P = Record<string, unknown>> = { id: string; seq: number; session_id: string; round: number; slot: string; player: string; sealed: boolean; payload: P; created_at: string };

export type Answered = { round: number; slot: string; player: string };

export type Bank = 'mind' | 'who' | 'tot' | 'wyr' | 'truth' | 'dare' | 'future' | 'doodle' | 'emoji' | 'story' | 'bingo' | 'mission' | 'trivia';

/**
 * Prompt banks live in the locale files (games.c.<bank>.<n>…). Sizes are fixed
 * here so a deck can be drawn the same way on both phones from the session seed.
 */
export const BANKS = { mind: 100, who: 152, tot: 164, wyr: 146, truth: 207, dare: 208, future: 122, doodle: 105, emoji: 104, story: 50, bingo: 60, mission: 131, trivia: 67 } as const;
/** Bank sizes before the decks grew, twice: a game keeps drawing from the decks it was started with. */
export const LEGACY_BANKS: Record<Bank, number> = { mind: 20, who: 20, tot: 24, wyr: 20, truth: 16, dare: 16, future: 14, doodle: 20, emoji: 20, story: 10, bingo: 24, mission: 16, trivia: 16 };
const SECOND_BANKS: Record<Bank, number> = { mind: 100, who: 120, tot: 120, wyr: 110, truth: 120, dare: 120, future: 100, doodle: 100, emoji: 100, story: 50, bingo: 60, mission: 100, trivia: 60 };
/** The decks this app knows, sent when a game starts. */
export const DECK = 3;
export const bankSize = (s: Pick<GameSession, 'deck_v'>, bank: Bank) => (s.deck_v === 1 ? LEGACY_BANKS : s.deck_v === 2 ? SECOND_BANKS : BANKS)[bank];

/** Hard cards need a yes from both of you: the server checks it when the game starts. */
export const LEVELS = ['easy', 'medium', 'hard'] as const;
export type Level = (typeof LEVELS)[number];
/** What an easy game can be about. */
export const THEMES = ['easy', 'fun', 'deep', 'romantic'] as const;
/** `mix` is the whole deck of a game without levels; `spicy` only lives on in games started before the levels. */
export type Mood = 'mix' | 'spicy' | Level | (typeof THEMES)[number];
export const levelOf = (m: Mood): Level => (m === 'hard' ? 'hard' : m === 'medium' || m === 'spicy' ? 'medium' : 'easy');
/** Games whose start sheet offers a level. Every other game plays the whole deck. */
export const LEVEL_GAMES: readonly GameId[] = ['truth-or-dare', 'who-knows', 'this-or-that', 'would-you-rather', 'future-predictions', 'secret-mission'];
/**
 * One letter per card, in deck order: f fun · d deep · r romantic · k kisses and hugs · s flirty · h hard.
 * Flirty and hard cards are only drawn in games where both partners said yes.
 * Append only, like the cards: a card keeps its index forever.
 */
export const TAGS: Partial<Record<Bank, string>> = {
  who: 'ffffffffffffrddffffrffffffffffffffffffffffffffffffffffffffffrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrddddddddddddddddddddsssssssssskkkkkkkkkkkkhhhhhhhhhhhhhhhhffrf',
  tot: 'frfffrffffrffdfrrfffrfrrffffffffffffffffffffffffffffffffffffffffrrrrrrrrrrrrrrrrrrrrrrrrrrrrdddddddddddddddssssssssssssfkkkkkkkkkkkkkkhhhhhhhhhhhhhhhhhhhhffrffrfrfr',
  wyr: 'rrffffrfrfffffrfrfrfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrfffffffffffffffffffffffffffffffffffdddddddddddddddsssssssssskkkkkkkkkkkkhhhhhhhhhhhhhhhhhhfrfffr',
  truth:
    'rrrdrrffrdrdrfdfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrddddddddddddddddddddddddddddddfffffffffffffffffffffffffsssssssssssssskkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhffrfrdfrf',
  dare: 'ffrfffffffrrfrfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrffffffffffffffffffffffffffffffffffffffffdddddddddddddddsssssssssssssskkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhfffffrfrff',
  future: 'rfrrrfrfrffrrdrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrfffffffffffffffffffffffffdddddddddddddddddddddddddsssssskkkkkkkkhhhhhhhhhhhhrf',
  mission: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffkkkkkkkkkkkkhhhhhhhhhhhhhhhhfff',
};
const MOOD_LETTERS: Record<Mood, string> = { mix: 'fdrs', fun: 'f', deep: 'd', romantic: 'r', spicy: 's', easy: 'fdr', medium: 'ks', hard: 'h' };
const NEEDS_BOTH = 'sh';

/** Dares played against the clock. */
export const DARE_SECONDS: Readonly<Record<number, number>> = {
  120: 30,
  124: 60,
  126: 60,
  127: 20,
  132: 10,
  133: 15,
  134: 45,
  137: 30,
  138: 10,
  149: 30,
  152: 60,
  154: 20,
  158: 60,
  159: 30,
  161: 30,
  163: 20,
  165: 30,
  170: 20,
  173: 60,
  175: 20,
  178: 20,
  179: 45,
  181: 60,
  184: 30,
  186: 15,
  187: 60,
  192: 30,
  200: 20,
  205: 30,
};

export type GameDef = {
  id: GameId;
  accent: AccentName;
  /** Default number of rounds (lines for Story Together). */
  rounds: number;
  /** Rough minutes for one game, shown on the card. */
  minutes: number;
  /** together: both answer every round · turns: one after the other · team: one shared board. */
  style: 'together' | 'turns' | 'team';
};

export const GAMES: Record<GameId, GameDef> = {
  'mind-reader': { id: 'mind-reader', accent: 'lavender', rounds: 8, minutes: 5, style: 'together' },
  'who-knows': { id: 'who-knows', accent: 'peach', rounds: 8, minutes: 8, style: 'turns' },
  'this-or-that': { id: 'this-or-that', accent: 'mint', rounds: 10, minutes: 4, style: 'together' },
  'would-you-rather': { id: 'would-you-rather', accent: 'sky', rounds: 8, minutes: 5, style: 'together' },
  'truth-or-dare': { id: 'truth-or-dare', accent: 'berry', rounds: 10, minutes: 10, style: 'turns' },
  'memory-match': { id: 'memory-match', accent: 'rose', rounds: 1, minutes: 5, style: 'team' },
  'doodle-duel': { id: 'doodle-duel', accent: 'peach', rounds: 3, minutes: 6, style: 'together' },
  'emoji-detective': { id: 'emoji-detective', accent: 'sky', rounds: 6, minutes: 8, style: 'turns' },
  'story-together': { id: 'story-together', accent: 'lavender', rounds: 12, minutes: 10, style: 'turns' },
  'two-truths': { id: 'two-truths', accent: 'mint', rounds: 4, minutes: 8, style: 'turns' },
  'couple-trivia': { id: 'couple-trivia', accent: 'rose', rounds: 8, minutes: 5, style: 'together' },
  'puzzle-partners': { id: 'puzzle-partners', accent: 'mint', rounds: 1, minutes: 6, style: 'team' },
  'future-predictions': { id: 'future-predictions', accent: 'lavender', rounds: 6, minutes: 8, style: 'together' },
  'love-bingo': { id: 'love-bingo', accent: 'berry', rounds: 1, minutes: 0, style: 'team' },
  'secret-mission': { id: 'secret-mission', accent: 'sky', rounds: 2, minutes: 0, style: 'together' },
  'remember-when': { id: 'remember-when', accent: 'peach', rounds: 8, minutes: 5, style: 'together' },
  'photo-match': { id: 'photo-match', accent: 'rose', rounds: 1, minutes: 5, style: 'team' },
  'finish-sentence': { id: 'finish-sentence', accent: 'lavender', rounds: 6, minutes: 5, style: 'turns' },
};

// ───────────────────────────────── deterministic randomness

/** Small, fast PRNG: the same seed gives the same sequence on both phones. */
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hashSalt = (salt: string) => {
  let h = 2166136261;
  for (let i = 0; i < salt.length; i++) h = Math.imul(h ^ salt.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** A seeded permutation of 0…n-1; `salt` gives independent decks from one seed. */
export function deck(seed: number, n: number, salt = ''): number[] {
  const r = rng((seed ^ hashSalt(salt)) >>> 0);
  const out = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Cards a session can draw from one bank: built-in ones in its mood, then the couple's own (numbered after the built-in ones). */
export function pool(s: Pick<GameSession, 'mood' | 'spicy' | 'extra' | 'deck_v'>, bank: Bank): number[] {
  const n = bankSize(s, bank);
  if (s.deck_v === 1) return Array.from({ length: n }, (_, i) => i);
  const tags = TAGS[bank];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const tag = tags?.[i] ?? 'f';
    if (NEEDS_BOTH.includes(tag) && !s.spicy) continue;
    if (tags && !MOOD_LETTERS[s.mood].includes(tag)) continue;
    out.push(i);
  }
  // Our own cards come at the level they were written for.
  const level = levelOf(s.mood);
  s.extra.filter((c) => c.bank === bank).forEach((c, k) => (c.body.level ?? 'easy') === level && out.push(n + k));
  return out;
}

/**
 * The card of a round. New sessions walk one shuffled deck per couple, bank and mood,
 * starting where the couple's previous games stopped: no card comes back before the
 * whole deck has been played, and every new pass is shuffled again.
 * `swap` counts the cards put back in this round: each takes one from the other half of the deck.
 */
export function card(session: Pick<GameSession, 'seed' | 'round' | 'couple_id' | 'mood' | 'spicy' | 'deck_start' | 'extra' | 'deck_v'>, bank: Bank, round = session.round, swap = 0): number {
  if (session.deck_v === 1) {
    const d = deck(session.seed, LEGACY_BANKS[bank], bank);
    return d[round % d.length];
  }
  const p = pool(session, bank);
  if (!p.length) return 0;
  const pos = session.deck_start + round + swap * (Math.floor(p.length / 2) + 1);
  const pass = Math.floor(pos / p.length);
  const d = deck((hashSalt(session.couple_id) + pass * 7919) >>> 0, p.length, `${bank}:${session.mood}`);
  return p[d[pos % p.length]];
}

/** The couple's own card behind a drawn number, if it is one. */
export function ownCard(s: Pick<GameSession, 'extra' | 'deck_v'>, bank: Bank, c: number): ExtraCard | null {
  const n = bankSize(s, bank);
  return c >= n ? (s.extra.filter((e) => e.bank === bank)[c - n] ?? null) : null;
}

/**
 * Text of a drawn card: a built-in card's locale key, or the couple's own words.
 * `field` picks a or b (pairs) or q, a0…a3 (trivia).
 */
export function cardText(t: (key: string) => string, s: Pick<GameSession, 'extra' | 'deck_v'>, bank: Bank, c: number, field?: string): string {
  const own = ownCard(s, bank, c);
  if (own) return own.body[field ?? 'text'] ?? '';
  return t(`games.c.${bank}.${c}${field ? `.${field}` : ''}`);
}

/** Turn order: whoever started plays first. */
export function players(session: Pick<GameSession, 'created_by'>, me: string, partner: string): [string, string] {
  return session.created_by === partner ? [partner, me] : [me, partner];
}

export const turnOf = (order: [string, string], i: number) => order[i % 2];
