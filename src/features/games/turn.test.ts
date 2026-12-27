import { describe, expect, it } from 'vitest';
import { GAME_IDS, type Answered, type GameId, type GameMove, type GameSession } from './model';
import { isMyTurn, waitingFor } from './turn';

const ME = 'me-id';
const YOU = 'you-id';
const order: [string, string] = [ME, YOU];
const session = (game: GameId, over: Partial<GameSession> = {}) =>
  ({ id: 's', couple_id: 'c', game, created_by: ME, seed: 7, rounds: 4, round: 0, status: 'active', rev: 0, mood: 'mix', extra: [], deck_v: 2, ...over }) as GameSession;
type M = [slot: string, player: string, payload?: Record<string, unknown>, round?: number];
const moves = (...list: M[]) =>
  list.map(([slot, player, payload = {}, round = 0], i) => ({ id: String(i), seq: i, session_id: 's', round, slot, player, sealed: false, payload, created_at: '' })) as GameMove[];
const ask = (s: GameSession, ...list: M[]) => {
  const m = moves(...list);
  const answered: Answered[] = m.map(({ round, slot, player }) => ({ round, slot, player }));
  return waitingFor(s, m, answered, order, ME);
};

describe('whose turn it is', () => {
  it('answers for every game without failing', () => {
    for (const g of GAME_IDS) expect([null, 'me', 'partner', 'both']).toContain(ask(session(g)));
  });

  it('sealed rounds wait for whoever has not answered', () => {
    for (const [g, slot] of [
      ['mind-reader', 'answer'],
      ['this-or-that', 'answer'],
      ['doodle-duel', 'drawing'],
    ] as const) {
      expect(ask(session(g))).toBe('me');
      expect(ask(session(g), [slot, ME])).toBe('partner');
      expect(ask(session(g), [slot, YOU])).toBe('me');
      expect(ask(session(g), [slot, ME], [slot, YOU])).toBe('both');
    }
  });

  it('truth or dare follows the player of the round', () => {
    expect(ask(session('truth-or-dare'))).toBe('me');
    expect(ask(session('truth-or-dare', { round: 1 }))).toBe('partner');
    expect(ask(session('truth-or-dare', { round: 1 }), ['choice', YOU, { kind: 'truth' }, 1])).toBe('partner');
    expect(ask(session('truth-or-dare', { round: 1 }), ['choice', YOU, { kind: 'truth' }, 1], ['done', YOU, {}, 1])).toBe('both');
  });

  it('story together alternates lines, then either ends it', () => {
    expect(ask(session('story-together'))).toBe('me');
    expect(ask(session('story-together'), ['line', ME])).toBe('partner');
    expect(ask(session('story-together', { rounds: 2 }), ['line', ME], ['line', YOU])).toBe('both');
  });

  it('emoji detective: clue, guess, verdict', () => {
    const s = session('emoji-detective');
    expect(ask(s)).toBe('me');
    expect(ask(s, ['clue', ME])).toBe('partner');
    expect(ask(s, ['clue', ME], ['guess', YOU])).toBe('me');
    expect(ask(s, ['clue', ME], ['guess', YOU], ['judge', ME])).toBe('both');
  });

  it('who knows who: the subject judges once both answered', () => {
    expect(ask(session('who-knows'), ['answer', ME], ['answer', YOU])).toBe('me');
    expect(ask(session('who-knows', { round: 1 }), ['answer', ME, {}, 1], ['answer', YOU, {}, 1])).toBe('partner');
  });

  it('two truths: the teller writes, the other finds the lie', () => {
    const s = session('two-truths');
    expect(ask(s, ['lie', ME])).toBe('me'); // lie sealed, statements not sent yet
    expect(ask(s, ['lie', ME], ['statements', ME])).toBe('partner');
    expect(ask(s, ['lie', ME], ['statements', ME], ['lie', YOU])).toBe('both');
  });

  it('shared boards have no turns', () => {
    expect(ask(session('love-bingo'))).toBeNull();
    expect(isMyTurn(null)).toBe(false);
  });
});
