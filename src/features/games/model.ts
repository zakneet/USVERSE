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
export const BANKS = { mind: 100, who: 120, tot: 120, wyr: 110, truth: 120, dare: 120, future: 100, doodle: 100, emoji: 100, story: 50, bingo: 60, mission: 100, trivia: 60 } as const;
/** Bank sizes before the decks grew: sessions started then (deck_v 1) keep drawing from these. */
export const LEGACY_BANKS: Record<Bank, number> = { mind: 20, who: 20, tot: 24, wyr: 20, truth: 16, dare: 16, future: 14, doodle: 20, emoji: 20, story: 10, bingo: 24, mission: 16, trivia: 16 };
export const bankSize = (s: Pick<GameSession, 'deck_v'>, bank: Bank) => (s.deck_v === 1 ? LEGACY_BANKS[bank] : BANKS[bank]);

export const MOODS = ['mix', 'fun', 'deep', 'romantic', 'spicy'] as const;
export type Mood = (typeof MOODS)[number];
/** Games whose start sheet offers a mood. Every other game plays the whole deck. */
export const MOOD_GAMES: readonly GameId[] = ['who-knows', 'this-or-that', 'would-you-rather', 'truth-or-dare', 'future-predictions'];
/**
 * One letter per card, in deck order: f fun · d deep · r romantic · s spicy.
 * Spicy cards are only drawn in sessions where both partners switched them on.
 * Append only, like the cards: a card keeps its index forever.
 */
export const TAGS: Partial<Record<Bank, string>> = {
  who: 'ffffffffffffrddffffrffffffffffffffffffffffffffffffffffffffffrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrddddddddddddddddddddssssssssss',
  tot: 'frfffrffffrffdfrrfffrfrrffffffffffffffffffffffffffffffffffffffffrrrrrrrrrrrrrrrrrrrrrrrrrrrrdddddddddddddddssssssssssssf',
  wyr: 'rrffffrfrfffffrfrfrfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrfffffffffffffffffffffffffffffffffffdddddddddddddddssssssssss',
  truth: 'rrrdrrffrdrdrfdfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrddddddddddddddddddddddddddddddfffffffffffffffffffffffffssssssssssssss',
  dare: 'ffrfffffffrrfrfrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrffffffffffffffffffffffffffffffffffffffffdddddddddddddddssssssssssssss',
  future: 'rfrrrfrfrffrrdrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrfffffffffffffffffffffffffdddddddddddddddddddddddddssssss',
};
const MOOD_LETTER: Record<Exclude<Mood, 'mix'>, string> = { fun: 'f', deep: 'd', romantic: 'r', spicy: 's' };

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
    if (tag === 's' && !s.spicy) continue;
    if (tags && s.mood !== 'mix' && tag !== MOOD_LETTER[s.mood]) continue;
    out.push(i);
  }
  const own = s.extra.filter((c) => c.bank === bank).length;
  for (let k = 0; k < own; k++) out.push(n + k);
  return out;
}

/**
 * The card of a round. New sessions walk one shuffled deck per couple, bank and mood,
 * starting where the couple's previous games stopped: no card comes back before the
 * whole deck has been played, and every new pass is shuffled again.
 */
export function card(session: Pick<GameSession, 'seed' | 'round' | 'couple_id' | 'mood' | 'spicy' | 'deck_start' | 'extra' | 'deck_v'>, bank: Bank, round = session.round): number {
  if (session.deck_v === 1) {
    const d = deck(session.seed, LEGACY_BANKS[bank], bank);
    return d[round % d.length];
  }
  const p = pool(session, bank);
  if (!p.length) return 0;
  const pos = session.deck_start + round;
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
