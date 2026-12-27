import { latest, memoryState, phaseOf, storyTurn } from './logic';
import { turnOf, type Answered, type GameMove, type GameSession } from './model';
import { sentenceRounds } from './story';

/** Who a game is waiting for. `both`: either of you can move on. `null`: a shared board with no turns. */
export type Waiting = 'me' | 'partner' | 'both' | null;

const SLOT: Partial<Record<GameSession['game'], string>> = { 'doodle-duel': 'drawing' };

/** Mirrors what each game screen asks for, so the lists can say whose turn it is. */
export function waitingFor(s: GameSession, moves: GameMove[], answered: Answered[], order: [string, string], me: string): Waiting {
  const who = (player: string): Waiting => (player === me ? 'me' : 'partner');
  const other = (player: string) => (player === order[0] ? order[1] : order[0]);
  const has = (slot: string, player?: string, round = s.round) => answered.some((a) => a.round === round && a.slot === slot && (!player || a.player === player));
  const sealed = (slot: string): Waiting => ({ answer: 'me', waiting: 'partner', reveal: 'both' })[phaseOf(s, answered, me, slot)] as Waiting;
  const active = turnOf(order, s.round);

  switch (s.game) {
    case 'love-bingo':
    case 'puzzle-partners':
      return null;
    case 'memory-match':
    case 'photo-match': {
      const flips = moves.filter((m) => m.slot === 'flip') as unknown as GameMove<{ card: number }>[];
      const st = s.game === 'photo-match' ? memoryState(s.seed, flips, order, s.story?.photos?.length ?? 0, 'photos') : memoryState(s.seed, flips, order);
      return st.done ? 'both' : who(st.turn);
    }
    case 'story-together': {
      const lines = moves.filter((m) => m.slot === 'line') as unknown as GameMove<{ text: string }>[];
      return lines.length >= s.rounds ? 'both' : who(storyTurn(lines, order));
    }
    case 'truth-or-dare':
      return latest(moves, s.round, 'done', active) ? 'both' : who(active);
    case 'who-knows': {
      const phase = sealed('answer');
      return phase !== 'both' || latest(moves, s.round, 'judge') ? phase : who(active);
    }
    case 'emoji-detective':
      if (!has('clue', active)) return who(active);
      if (!has('guess')) return who(other(active));
      return has('judge') ? 'both' : who(active);
    case 'two-truths':
      if (!has('statements', active)) return who(active);
      return has('lie', other(active)) ? 'both' : who(other(active));
    case 'finish-sentence': {
      const r = sentenceRounds(s.story ?? {}, s.seed, order, s.rounds)[s.round];
      if (!r) return null;
      return has('guess', r.guesser) ? 'both' : who(r.guesser);
    }
    case 'secret-mission': {
      if (s.round > 0) return sealed('guess');
      const did = (p: string) => has('done', p, 0);
      if (!did(me)) return 'me';
      return did(other(me)) ? 'both' : 'partner';
    }
    default:
      return sealed(SLOT[s.game] ?? 'answer');
  }
}

export const isMyTurn = (w: Waiting | undefined) => w === 'me' || w === 'both';
