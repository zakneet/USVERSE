import type { StoreApi } from 'zustand/vanilla';
import { GAMES, type Game, type Hud, type Invite, type Session } from './hud';
import type { Packet } from './net/flow';

const id = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const seedOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
/** Everyone's race and rooms of the day are the same. */
export const today = (d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export const daily = (game: Game, d = new Date()) => seedOf(`${game} ${today(d)}`);

type Wires = {
  hud: StoreApi<Hud>;
  send: (p: Packet) => void;
  here: () => boolean;
  leads: boolean;
  now: () => number;
  /** Opens the game on this phone. */
  open: (s: Session) => void;
  /** Goes back to the island. */
  close: () => void;
};

/** Getting into a game together: ask, answer, wait for each other, start at the same moment. */
export class Match {
  /** Shared time at which the running game begins; null while waiting. */
  startAt: number | null = null;
  private mine = false;
  private theirs = false;
  private pause = 0.6;

  constructor(private readonly w: Wires) {}

  invite(game: Game, opts: Record<string, unknown> = {}) {
    const { hud, send, here } = this.w;
    if (!here()) return;
    const invite: Invite = { id: id(), game, by: 'me', opts };
    hud.setState({ invite });
    send({ k: 'ask', id: invite.id, game, opts });
  }
  solo(game: Game, opts: Record<string, unknown> = {}) {
    const i = id();
    this.enter({ id: i, game, duo: false, seed: typeof opts.seed === 'number' ? opts.seed : seedOf(i), opts });
  }
  accept() {
    const { hud, send } = this.w;
    const { invite } = hud.getState();
    if (invite?.by !== 'you') return;
    send({ k: 'yes', id: invite.id });
    this.together(invite);
  }
  decline() {
    const { hud, send } = this.w;
    const { invite } = hud.getState();
    if (!invite) return;
    send({ k: 'no', id: invite.id });
    hud.setState({ invite: null });
  }
  private together(i: Invite) {
    this.enter({ id: i.id, game: i.game, duo: true, seed: typeof i.opts.seed === 'number' ? i.opts.seed : seedOf(i.id), opts: i.opts });
  }
  private enter(session: Session) {
    this.startAt = null;
    this.mine = this.theirs = false;
    this.w.hud.setState({ invite: null, session, waiting: session.duo, game: null, swaps: 0 });
    this.w.open(session);
  }

  /** Called by a game once it can be played here. */
  ready(delay = 0.6) {
    const s = this.w.hud.getState().session;
    if (!s) return;
    this.mine = true;
    this.pause = delay;
    if (!s.duo) this.startAt = this.w.now() + delay;
    else {
      this.w.send({ k: 'ready', id: s.id });
      this.both();
    }
  }
  private both() {
    const s = this.w.hud.getState().session;
    if (!s || !this.mine || !this.theirs || !this.w.leads || this.startAt !== null) return;
    this.startAt = this.w.now() + this.pause + 0.4;
    this.w.hud.setState({ waiting: false });
    this.w.send({ k: 'go', id: s.id, at: this.startAt });
  }

  /** Another round of the same game, or its next part: both screens start it. */
  again(seed?: number, opts?: Record<string, unknown>) {
    const s = this.w.hud.getState().session;
    if (!s) return;
    const next: Session = { ...s, id: id(), seed: seed ?? seedOf(id()), opts: opts ?? s.opts };
    if (s.duo) this.w.send({ k: 'more', from: s.id, id: next.id, seed: next.seed, opts: next.opts });
    this.enter(next);
  }
  /** Leaves the game, for both. */
  leave() {
    const s = this.w.hud.getState().session;
    if (!s) return;
    if (s.duo) this.w.send({ k: 'end', id: s.id });
    this.out();
  }
  private out() {
    this.startAt = null;
    this.w.hud.setState({ session: null, waiting: false, game: null });
    this.w.close();
  }

  /** My partner left the world. A game for two goes on alone, or ends: the game decides. */
  alone() {
    const { hud } = this.w;
    const s = hud.getState().session;
    hud.setState({ invite: null });
    if (s?.duo && this.startAt === null) this.out();
  }

  hear(p: Packet) {
    const { hud, leads } = this.w;
    const { invite, session } = hud.getState();
    switch (p.k) {
      case 'ask': {
        const game = GAMES.find((g) => g === p.game);
        if (!game || typeof p.id !== 'string') return;
        const theirs: Invite = { id: p.id, game, by: 'you', opts: p.opts && typeof p.opts === 'object' ? (p.opts as Record<string, unknown>) : {} };
        // Both asked at the same moment for the same thing: that is a yes. The leader's one counts.
        if (invite?.by === 'me' && invite.game === game) this.together(leads ? invite : theirs);
        else if (!session?.duo) hud.setState({ invite: theirs });
        return;
      }
      case 'yes':
        if (invite?.by === 'me' && invite.id === p.id) this.together(invite);
        return;
      case 'no':
        if (invite && invite.id === p.id) hud.setState({ invite: null });
        return;
      case 'ready':
        if (session?.id === p.id) {
          this.theirs = true;
          this.both();
        }
        return;
      case 'go':
        if (session?.id === p.id && typeof p.at === 'number') {
          this.startAt = p.at;
          hud.setState({ waiting: false });
        }
        return;
      case 'more':
        if (session?.duo && session.id === p.from && typeof p.id === 'string' && typeof p.seed === 'number')
          this.enter({ ...session, id: p.id, seed: p.seed, opts: p.opts && typeof p.opts === 'object' ? (p.opts as Record<string, unknown>) : session.opts });
        return;
      case 'end':
        if (session?.duo && session.id === p.id) this.out();
    }
  }
}
