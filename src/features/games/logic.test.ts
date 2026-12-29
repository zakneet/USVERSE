import { describe, expect, it } from 'vitest';
import {
  bingoLines,
  bingoMarks,
  choiceScores,
  memoryState,
  MEMORY_FACES,
  normalizeAnswer,
  phaseOf,
  puzzleBoard,
  puzzleStart,
  revealed,
  sameAnswer,
  simplifyStroke,
  syncCount,
  triviaOptions,
  triviaScores,
  twoTruthsPoints,
} from './logic';
import { BANKS, card, cardText, DARE_SECONDS, deck, LEGACY_BANKS, players, pool, TAGS, type ExtraCard, type GameMove, type GameSession } from './model';

let seq = 0;
const mv = <P>(player: string, round: number, slot: string, payload: P): GameMove<P> => ({ id: `m${++seq}`, seq, session_id: 's', round, slot, player, sealed: true, payload, created_at: '' });

describe('decks', () => {
  const base = { seed: 42, round: 0, couple_id: 'c1', mood: 'mix', spicy: false, deck_start: 0, extra: [], deck_v: 3 } satisfies Partial<GameSession>;
  it('draws the same prompts on both phones and never repeats inside a bank', () => {
    expect(deck(42, 20, 'mind')).toEqual(deck(42, 20, 'mind'));
    expect(deck(42, 20, 'mind')).not.toEqual(deck(43, 20, 'mind'));
    const seen = Array.from({ length: BANKS.mind }, (_, r) => card(base, 'mind', r));
    expect(new Set(seen).size).toBe(BANKS.mind);
  });
  it('keeps games started before the decks grew on their old cards', () => {
    const old = { ...base, deck_v: 1 };
    const seen = Array.from({ length: LEGACY_BANKS.truth }, (_, r) => card(old, 'truth', r));
    expect(seen.every((c) => c < LEGACY_BANKS.truth)).toBe(true);
    expect(seen).toEqual(Array.from({ length: LEGACY_BANKS.truth }, (_, r) => deck(42, LEGACY_BANKS.truth, 'truth')[r]));
  });
  it('continues the couple’s deck from one game to the next', () => {
    const first = Array.from({ length: 10 }, (_, r) => card({ ...base, deck_start: 0 }, 'truth', r));
    const second = Array.from({ length: 10 }, (_, r) => card({ ...base, seed: 7, deck_start: 10 }, 'truth', r));
    expect(new Set([...first, ...second]).size).toBe(20);
    // A whole pass through the mood's pool shows every card once.
    const n = pool(base, 'truth').length;
    expect(new Set(Array.from({ length: n }, (_, r) => card(base, 'truth', r))).size).toBe(n);
  });
  it('draws only the chosen mood, and spicy cards only when both said yes', () => {
    const tags = TAGS.truth!;
    const romantic = pool({ ...base, mood: 'romantic' }, 'truth');
    expect(romantic.length).toBeGreaterThan(20);
    expect(romantic.every((i) => tags[i] === 'r')).toBe(true);
    expect(pool(base, 'truth').some((i) => tags[i] === 's')).toBe(false);
    expect(pool({ ...base, spicy: true }, 'truth').some((i) => tags[i] === 's')).toBe(true);
    expect(pool({ ...base, mood: 'spicy' }, 'truth')).toEqual([]);
  });
  it('keeps kisses for medium, and hard cards for couples who both said yes', () => {
    for (const bank of ['truth', 'dare', 'who', 'tot', 'wyr', 'future', 'mission'] as const) {
      const tags = TAGS[bank]!;
      expect(tags.length, bank).toBe(BANKS[bank]);
      const of = (mood: GameSession['mood'], spicy = false) => new Set(pool({ ...base, mood, spicy }, bank).map((i) => tags[i]));
      expect([...of('easy', true)].every((x) => 'fdr'.includes(x))).toBe(true);
      expect([...of('medium')]).toEqual(['k']);
      expect(of('medium', true).has('h')).toBe(false);
      expect(of('hard').size).toBe(0);
      expect([...of('hard', true)]).toEqual(['h']);
      expect(pool({ ...base, mood: 'hard', spicy: true }, bank).length).toBeGreaterThanOrEqual(12);
      // Games without a level never meet them.
      expect(of('mix', true).has('h') || of('mix', true).has('k')).toBe(false);
    }
  });
  it('leaves games in progress on the decks they started with', () => {
    const before = { ...base, deck_v: 2 };
    expect(Math.max(...pool({ ...before, spicy: true }, 'truth'))).toBe(119);
    expect(pool({ ...before, extra: [{ id: 'x', bank: 'truth', body: { text: 'Ours' } }] }, 'truth')).toContain(120);
  });
  it('plays our own cards at the level they were written for', () => {
    const extra: ExtraCard[] = [
      { id: 'a', bank: 'dare', body: { text: 'soft' } },
      { id: 'b', bank: 'dare', body: { text: 'hot', level: 'hard' } },
    ];
    const n = BANKS.dare;
    expect(pool({ ...base, mood: 'easy', extra }, 'dare').filter((i) => i >= n)).toEqual([n]);
    expect(pool({ ...base, mood: 'medium', extra }, 'dare').filter((i) => i >= n)).toEqual([]);
    expect(pool({ ...base, mood: 'hard', spicy: true, extra }, 'dare').filter((i) => i >= n)).toEqual([n + 1]);
  });
  it('gives another card when one is put back', () => {
    const s = { ...base, mood: 'hard' as const, spicy: true };
    for (let r = 0; r < 20; r++) expect(new Set([0, 1, 2].map((k) => card(s, 'dare', r, k))).size).toBe(3);
  });
  it('only times dares that say how long they last', () => {
    for (const i of Object.keys(DARE_SECONDS)) expect(Number(i)).toBeLessThan(BANKS.dare);
    expect(Object.values(DARE_SECONDS).every((x) => x >= 10 && x <= 60)).toBe(true);
  });
  it('mixes in the couple’s own cards and shows their words', () => {
    const s = { ...base, extra: [{ id: 'x', bank: 'truth' as const, body: { text: 'Our own question?' } }] };
    const p = pool(s, 'truth');
    expect(p).toContain(BANKS.truth);
    const t = (k: string) => `key:${k}`;
    expect(cardText(t, s, 'truth', BANKS.truth)).toBe('Our own question?');
    expect(cardText(t, s, 'truth', 3)).toBe('key:games.c.truth.3');
    expect(cardText(t, s, 'tot', 2, 'a')).toBe('key:games.c.tot.2.a');
  });
  it('lets whoever started play first', () => {
    expect(players({ created_by: 'b' }, 'a', 'b')).toEqual(['b', 'a']);
    expect(players({ created_by: 'a' }, 'a', 'b')).toEqual(['a', 'b']);
  });
});

describe('answers in words', () => {
  it('matches the same idea written differently', () => {
    expect(sameAnswer('Pizza!', 'a pizza')).toBe(true);
    expect(sameAnswer('Crème brûlée', 'creme brulee')).toBe(true);
    expect(sameAnswer('roses', 'Rose')).toBe(true);
    expect(sameAnswer('chocolate', 'chocolat')).toBe(true);
    expect(sameAnswer('البحر', 'بحر')).toBe(true);
    expect(sameAnswer('cat', 'car')).toBe(false);
    expect(sameAnswer('', '')).toBe(false);
    expect(normalizeAnswer("  L'amour  ")).toBe('amour');
  });
});

describe('rounds answered together', () => {
  it('reveals only when both answers are there', () => {
    const moves = [mv('a', 0, 'answer', { text: 'x' })];
    expect(revealed(moves, 0, 'answer', 'a')).toBeNull();
    moves.push(mv('b', 0, 'answer', { text: 'y' }));
    expect(revealed(moves, 0, 'answer', 'b')).toEqual({ mine: { text: 'y' }, theirs: { text: 'x' } });
  });
  it('tells where the round stands for me', () => {
    expect(phaseOf({ round: 1 }, [{ round: 1, slot: 'answer', player: 'b' }], 'a')).toBe('answer');
    expect(phaseOf({ round: 1 }, [{ round: 1, slot: 'answer', player: 'a' }], 'a')).toBe('waiting');
    expect(
      phaseOf(
        { round: 1 },
        [
          { round: 1, slot: 'answer', player: 'a' },
          { round: 1, slot: 'answer', player: 'b' },
        ],
        'a',
      ),
    ).toBe('reveal');
  });
  it('scores guesses in this-or-that and sync in mind reader', () => {
    const moves = [
      mv('a', 0, 'answer', { mine: 0 as const, guess: 1 as const }),
      mv('b', 0, 'answer', { mine: 1 as const, guess: 0 as const }),
      mv('a', 1, 'answer', { mine: 1 as const, guess: 1 as const }),
    ];
    expect(choiceScores(moves, 2, 'a')).toEqual({ mine: 1, theirs: 1, same: 0 });
    const words = [mv('a', 0, 'answer', { text: 'Paris' }), mv('b', 0, 'answer', { text: 'paris' }), mv('a', 1, 'answer', { text: 'tea' }), mv('b', 1, 'answer', { text: 'coffee' })];
    expect(syncCount(words, 2, 'b')).toBe(1);
  });
  it('shuffles trivia options but always knows the right one', () => {
    const o = triviaOptions(99, 3);
    expect([...o].sort()).toEqual([0, 1, 2, 3]);
    const moves = [mv('a', 0, 'answer', { choice: 0 }), mv('b', 0, 'answer', { choice: 2 })];
    expect(triviaScores(moves, 1, 'a')).toEqual({ mine: 1, theirs: 0 });
  });
  it('gives the guesser the point for spotting the lie, the teller otherwise', () => {
    const moves = [mv('a', 0, 'lie', { index: 2 }), mv('b', 0, 'lie', { index: 2 }), mv('b', 1, 'lie', { index: 0 }), mv('a', 1, 'lie', { index: 1 })];
    expect(twoTruthsPoints(moves, ['a', 'b'], 2)).toEqual({ a: 0, b: 2 });
  });
});

describe('memory match', () => {
  const order: [string, string] = ['a', 'b'];
  it('keeps the turn on a pair, passes it on a miss, ignores out-of-turn flips', () => {
    const start = memoryState(7, [], order);
    const face = start.faces;
    const first = 0;
    const twin = face.findIndex((f, i) => i !== first && f === face[first]);
    const other = face.findIndex((f) => f !== face[first]);
    const s1 = memoryState(7, [mv('a', 0, 'flip', { card: first }), mv('a', 0, 'flip', { card: twin })], order);
    expect(s1.pairs.a).toBe(1);
    expect(s1.turn).toBe('a');
    const s2 = memoryState(7, [mv('a', 0, 'flip', { card: first }), mv('a', 0, 'flip', { card: other }), mv('a', 0, 'flip', { card: twin })], order);
    expect(s2.turn).toBe('b');
    expect(s2.open).toEqual([first, other]);
    expect(s2.pairs.a).toBe(0);
  });
  it('finishes when every pair is found', () => {
    const { faces } = memoryState(3, [], order);
    const flips: GameMove<{ card: number }>[] = [];
    for (let f = 0; f < MEMORY_FACES.length; f++) {
      const [x, y] = faces.flatMap((v, i) => (v === f ? [i] : []));
      flips.push(mv('a', 0, 'flip', { card: x }), mv('a', 0, 'flip', { card: y }));
    }
    const end = memoryState(3, flips, order);
    expect(end.done).toBe(true);
    expect(end.pairs.a).toBe(MEMORY_FACES.length);
  });
});

describe('puzzle partners', () => {
  it('starts scrambled and is solved by pressing the same cells again, in any order', () => {
    const start = puzzleStart(11);
    expect(start.every(Boolean)).toBe(false);
    // brute force over presses is too big; instead check commutativity and self-inverse
    const p = [mv('a', 0, 'press', { cell: 3 }), mv('b', 0, 'press', { cell: 12 })];
    const q = [mv('b', 0, 'press', { cell: 12 }), mv('a', 0, 'press', { cell: 3 })];
    expect(puzzleBoard(11, p).lit).toEqual(puzzleBoard(11, q).lit);
    expect(puzzleBoard(11, [...p, ...q]).lit).toEqual(start);
  });
});

describe('love bingo', () => {
  it('toggles marks and finds complete lines', () => {
    const marks = [0, 5, 10, 15, 3].map((cell) => mv('a', 0, 'mark', { cell }));
    const marked = bingoMarks(marks);
    expect(bingoLines(marked)).toEqual([[0, 5, 10, 15]]);
    expect(bingoLines(bingoMarks([...marks, mv('b', 0, 'mark', { cell: 10 })]))).toEqual([]);
  });
});

describe('doodles', () => {
  it('drops points that are too close together but keeps the ends', () => {
    const pts = [0, 0, 1, 1, 2, 2, 50, 50, 51, 51, 100, 100];
    const s = simplifyStroke(pts);
    expect(s.slice(0, 2)).toEqual([0, 0]);
    expect(s.slice(-2)).toEqual([100, 100]);
    expect(s.length).toBeLessThan(pts.length);
  });
});
