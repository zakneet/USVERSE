import type { Packet } from '../net/flow';
import { type Action, apply, type Kitchen, type News, setUp, type Who } from './rules';
import { catAt, under } from './cat';
import { Host, type Shift } from './shifts';

/**
 * One kitchen on two phones. The one that keeps the time decides what counts
 * and sends the list of what happened; the other shows its own actions at once
 * and corrects itself when the answer is different.
 */
export class Table {
  /** What is shown. */
  k: Kitchen;
  /** Confirmed by the host. */
  private sure: Kitchen;
  private asked: { w: number; a: Action; t: number }[] = [];
  private count = 0;
  private host: Host | null;
  onNews: (n: News, mine: boolean) => void = () => undefined;

  constructor(
    private readonly shift: Shift,
    private readonly seed: number,
    private readonly o: { duo: boolean; leads: boolean; who: Who; send: (p: Packet) => void; close?: (who: Who, x: number, z: number) => boolean },
  ) {
    this.sure = setUp(shift.map);
    this.host = !o.duo || o.leads ? new Host(shift, seed, o.duo) : null;
    this.k = this.host ? this.sure : structuredClone(this.sure);
  }
  get hosts() {
    return !!this.host;
  }

  /** Something I want to do. True if it is possible. */
  wish(a: Action, t: number): boolean {
    const news = apply(this.k, a, t);
    if (!news) return false;
    if (this.host) {
      if (this.o.duo) this.o.send({ k: 'ki', a, t });
    } else {
      const w = ++this.count;
      this.asked.push({ w, a, t });
      this.o.send({ k: 'kw', w, a });
    }
    for (const n of news) this.onNews(n, true);
    return true;
  }

  /** Runs the evening: only on the phone that keeps the time. */
  update(t: number) {
    if (!this.host || this.k.over) return;
    for (const a of this.host.due(this.k, t)) {
      if (a.do === 'land' && a.who && this.o.close) {
        // Caught only by someone who is there.
        const f = this.k.flying.find((x) => x.item.id === a.id);
        if (f && !this.o.close(a.who, f.x1, f.z1)) a.who = undefined;
      }
      this.happen(a, t);
    }
    const { cat } = this.k;
    if (!cat || cat.mode === 'cuddle' || !this.o.close || t - cat.t0 < 0.25) return;
    const m = catAt(this.k, t)!;
    const you: Who = this.o.who === 'a' ? 'b' : 'a';
    for (const who of this.o.duo ? [this.o.who, you] : [this.o.who])
      if (this.o.close(who, m.x, m.z)) {
        const { cell, up } = under(this.k, m.x, m.z);
        this.happen({ do: 'cuddle', who, cell, from: { x: m.x, z: m.z, up } }, t);
        return;
      }
  }
  private happen(a: Action, t: number, w?: number) {
    const news = apply(this.k, a, t);
    if (!news) return false;
    if (this.o.duo) this.o.send(w === undefined ? { k: 'ki', a, t } : { k: 'ki', a, t, w });
    for (const n of news) this.onNews(n, false);
    return true;
  }

  hear(p: Packet, t: number) {
    if (p.k === 'kw' && this.host) {
      const a = p.a as Action;
      // Nobody speaks for the other, and the evening is run here.
      if (!a || !('who' in a) || a.who === this.o.who || a.do === 'land' || a.do === 'cuddle') return;
      if (!this.happen(a, t, p.w as number)) this.o.send({ k: 'kn', w: p.w });
      return;
    }
    if (this.host) return;
    if (p.k === 'kn') this.asked = this.asked.filter((x) => x.w !== p.w);
    else if (p.k === 'ki') {
      const own = typeof p.w === 'number' && this.asked.some((x) => x.w === p.w);
      if (own) this.asked = this.asked.filter((x) => x.w !== p.w);
      const news = apply(this.sure, p.a as Action, p.t as number);
      if (news && !own) for (const n of news) this.onNews(n, false);
    } else return;
    this.again();
  }
  private again() {
    this.k = structuredClone(this.sure);
    for (const x of this.asked) apply(this.k, x.a, x.t);
  }

  /** My partner is gone: the evening goes on from here. */
  alone(t: number) {
    if (!this.host) {
      this.host = new Host(this.shift, this.seed ^ 0x2f, false);
      this.host.resume(t);
      this.k = this.sure = structuredClone(this.k);
      this.asked = [];
    }
    this.o.duo = false;
    const you: Who = this.o.who === 'a' ? 'b' : 'a';
    this.happen({ do: 'stop', who: you }, t);
    this.k.hands[you] = null;
  }
}
