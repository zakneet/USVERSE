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
};

export type GameMove<P = Record<string, unknown>> = { id: string; seq: number; session_id: string; round: number; slot: string; player: string; sealed: boolean; payload: P; created_at: string };

export type Answered = { round: number; slot: string; player: string };

/**
 * Prompt banks live in the locale files (games.c.<bank>.<n>…). Sizes are fixed
 * here so a deck can be drawn the same way on both phones from the session seed.
 */
export const BANKS = { mind: 20, who: 20, tot: 24, wyr: 20, truth: 16, dare: 16, future: 14, doodle: 20, emoji: 20, story: 10, bingo: 24, mission: 16, trivia: 16 } as const;
export type Bank = keyof typeof BANKS;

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

/** The prompt of a round: walks the deck, never repeating until the bank is used up. */
export function card(session: Pick<GameSession, 'seed' | 'round'>, bank: Bank, round = session.round): number {
  const d = deck(session.seed, BANKS[bank], bank);
  return d[round % d.length];
}

/** Turn order: whoever started plays first. */
export function players(session: Pick<GameSession, 'created_by'>, me: string, partner: string): [string, string] {
  return session.created_by === partner ? [partner, me] : [me, partner];
}

export const turnOf = (order: [string, string], i: number) => order[i % 2];
