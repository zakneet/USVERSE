import { clamp, random } from '../island/map';
import type { Packet } from '../net/flow';
import { fly, hurt, type Item, type News, type Puff, type Racer, racer, START, type Wish } from './fly';
import { Pilot } from './pilot';
import { type CourseId, courseOf, layOut, type Thing, Track } from './track';

export type Kiss = { id: string; mine: boolean; s: number; u: number; v: number; t: number; /** Arrived, waiting for what the other phone says. */ there: boolean };
export type Who = 'me' | 'you';
export const LAPS = 3;
/** So long the race goes on after the first has finished. */
export const PATIENCE = 25;

type Wires = { fast: (p: Packet) => void; send: (p: Packet) => void; direct: () => boolean };
export type RaceOptions = {
  course: CourseId;
  back: boolean;
  seed: number;
  /** Flying with someone on the other phone, with the cat, or with nobody. */ rival: 'you' | 'mochi' | null;
  leads: boolean;
  skill?: number;
  pace?: number;
};

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const BITS = { boost: 1, stun: 2, roll: 4, shield: 8, left: 16 };

/**
 * A race as one phone sees it. Each phone flies its own plane and tells where
 * it is; what a kiss or a cloud does is decided by the phone of whoever it
 * reaches, so nobody is ever hit by something they had dodged.
 */
export class Race {
  readonly track: Track;
  readonly things: Thing[];
  readonly me: Racer;
  readonly you: Racer | null;
  puffs: Puff[] = [];
  kisses: Kiss[] = [];
  onNews: (n: News, who: Who, more?: { kiss?: Kiss; puff?: Puff }) => void = () => undefined;
  private readonly rnd: () => number;
  private auto: Pilot;
  private cat: Pilot | null = null;
  private last: { t: number; s: number; u: number; v: number; w: number; f: number; h: number; du: number; dv: number } | null = null;
  private sentAt = 0;
  private count = 0;
  private gone = false;

  constructor(
    readonly o: RaceOptions,
    private readonly wires: Wires,
  ) {
    this.track = new Track(courseOf(o.course), o.back);
    this.things = layOut(this.track, o.seed);
    this.rnd = random((o.seed ^ (o.leads ? 0x2b : 0x91)) >>> 0);
    // Side by side at the line: the same picture on both phones.
    const side = o.rival === 'you' && !o.leads ? 1 : -1;
    this.me = racer(side * 3.2, 0);
    this.you = o.rival ? racer(-side * 3.2, o.rival === 'mochi' ? 0.4 : 0) : null;
    this.auto = new Pilot(0.9, this.rnd);
    if (o.rival === 'mochi') {
      this.cat = new Pilot(o.skill ?? 0.5, this.rnd);
      this.you!.pace = o.pace ?? 0.97;
    }
  }

  /** Metres the other is ahead. */
  get gap() {
    return this.you && !this.gone ? this.you.s - this.me.s : null;
  }
  get place(): 1 | 2 {
    const { me, you } = this;
    if (!you) return 1;
    if (me.done !== null && you.done !== null) return me.done <= you.done ? 1 : 2;
    if (me.done !== null || you.done !== null) return me.done !== null ? 1 : 2;
    return me.s >= you.s ? 1 : 2;
  }
  /** Everybody is home, or has been waited for long enough. */
  over(t: number) {
    const { me, you } = this;
    if (me.done === null) return you?.done != null && t > you.done + PATIENCE;
    return !you || this.gone || you.done !== null || t > me.done + PATIENCE;
  }

  update(dt: number, t: number, wish: Wish) {
    const { me, you, track, things } = this;
    const apart = you ? Math.hypot(me.u - you.u, me.v - you.v) : 99;
    this.puffs = this.puffs.filter((p) => p.until > t);
    const air = (gap: number | null, who: Who) => ({ track, things, laps: LAPS, puffs: this.puffs, gap, apart, rnd: this.rnd, tell: (n: News) => this.told(n, who, t) });
    const { gap } = this;
    const w = me.done === null ? wish : this.auto.think(me, t, dt, { track, things, puffs: [], gap: null, chased: false });
    // Small steps, so that a slow phone does not fly through rings.
    const steps = Math.max(1, Math.ceil(dt / 0.034));
    for (let i = 0; i < steps; i++) fly(me, i ? { x: w.x, y: w.y } : w, dt / steps, t - dt + (dt * (i + 1)) / steps, air(gap, 'me'));
    if (you && this.cat) {
      // The cat likes company: she waits a little, and hurries when left behind.
      const back = gap ?? 0;
      const base = this.o.pace ?? 0.97;
      you.pace = you.done !== null ? 1 : base * (1 - clamp((back - 30) / 90, 0, 0.06) + clamp((-back - 30) / 120, 0, 0.05));
      const g = this.cat.think(you, t, dt, { track, things, puffs: this.puffs, gap: gap === null ? null : -gap, chased: this.kisses.some((k) => k.mine) });
      // The gentle help for the one behind is only between people.
      for (let i = 0; i < steps; i++) fly(you, i ? { x: g.x, y: g.y } : g, dt / steps, t - dt + (dt * (i + 1)) / steps, { ...air(gap === null ? null : Math.min(-gap, 14), 'you'), apart });
    } else if (you) this.follow(dt, t);
    this.keepApart(dt);
    this.love(dt, t);
    if (this.o.rival === 'you' && !this.gone) this.report(dt, t);
  }

  /** Wing beside wing, but never one plane inside the other. */
  private keepApart(dt: number) {
    const { me, you } = this;
    if (!you || this.gone) return;
    const near = 1 - Math.abs(me.s - you.s) / 4.2;
    if (near <= 0) return;
    let [x, y] = [(me.u - you.u) / 4.3, (me.v - you.v) / 2];
    let d = Math.hypot(x, y);
    if (d >= 1) return;
    if (d < 0.05) [x, y, d] = [this.o.leads ? 1 : -1, 0, 1];
    const push = (1 - d) * Math.min(1, near * 2) * 16 * dt;
    const away = (r: Racer, k: number) => {
      r.u += (x / d) * push * k;
      r.v += (y / d) * push * k * 0.6;
    };
    away(me, 1);
    if (this.o.rival === 'mochi') away(you, -1);
  }

  private told(n: News, who: Who, t: number) {
    const r = who === 'me' ? this.me : this.you!;
    if (n.n === 'puff') {
      const puff: Puff = { id: this.id(), s: this.track.wrap(r.s - 4), u: r.u, v: r.v, until: t + 14, mine: who === 'me' };
      this.puffs.push(puff);
      if (who === 'me') this.wires.send({ k: 'puff', id: puff.id, s: puff.s, u: puff.u, v: puff.v });
      this.onNews(n, who, { puff });
      return;
    }
    if (n.n === 'kiss') {
      const kiss: Kiss = { id: this.id(), mine: who === 'me', s: r.s + 1.5, u: r.u, v: r.v, t, there: false };
      this.kisses.push(kiss);
      if (who === 'me') this.wires.send({ k: 'smack', id: kiss.id, s: kiss.s, u: kiss.u, v: kiss.v });
      this.onNews(n, who, { kiss });
      return;
    }
    if (n.n === 'done' && who === 'me') this.wires.send({ k: 'home', t: n.at });
    if (n.n === 'hit' && n.by === 'puff' && who === 'me') this.wires.send({ k: 'poof', ids: this.puffs.filter((p) => p.until === 0).map((p) => p.id) });
    this.onNews(n, who);
  }
  private id() {
    return `${this.o.leads ? 'a' : 'b'}${++this.count}`;
  }

  /** Kisses on their way: always a little faster than the one they are for. */
  private love(dt: number, t: number) {
    const { me, you } = this;
    this.kisses = this.kisses.filter((k) => {
      const to = k.mine ? you : me;
      if (!to || this.gone) return false;
      const d = to.s - k.s;
      const e = 1 - Math.exp(-dt * 5);
      k.u += (to.u - k.u) * e;
      k.v += (to.v - k.v) * e;
      const go = 42 * dt;
      if (Math.abs(d) > go + 0.5) {
        k.s += Math.sign(d) * go + to.speed * dt;
        // Too far away, or lost on the line: it fades.
        return t - k.t < 5;
      }
      k.s = to.s;
      // The other phone knows whether they rolled away.
      if (k.mine && this.o.rival === 'you') {
        k.there = true;
        return t - k.t < 6;
      }
      const how = hurt(to, 'kiss', (n) => this.onNews(n, k.mine ? 'you' : 'me', { kiss: k }));
      if (!k.mine && this.o.rival === 'you') this.wires.send({ k: 'smacked', id: k.id, how });
      return false;
    });
  }

  /** My side of the story, many times a second. */
  private report(dt: number, t: number) {
    this.sentAt += dt;
    if (this.sentAt < (this.wires.direct() ? 0.045 : 0.15)) return;
    this.sentAt = 0;
    const { me } = this;
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const flags = (me.boost > 0 ? BITS.boost : 0) | (me.stun > 0 ? BITS.stun : 0) | (me.roll > 0 ? BITS.roll : 0) | (me.shield > 0 ? BITS.shield : 0) | (me.side < 0 ? BITS.left : 0);
    this.wires.fast({ k: 'fly', t: Math.round(t * 1000) / 1000, s: r2(me.s), u: r2(me.u), v: r2(me.v), w: r2(me.speed), f: flags, h: me.hearts });
  }
  /** The other plane: where it said it was, carried on to this moment. */
  private follow(dt: number, t: number) {
    const you = this.you!;
    const l = this.last;
    if (!l) return;
    const age = clamp(t - l.t, 0, 1.2);
    const s = l.s + l.w * age;
    you.speed += (l.w - you.speed) * (1 - Math.exp(-dt * 8));
    you.s += l.w * dt * (age < 1.2 ? 1 : 0);
    you.s += (s - you.s) * (1 - Math.exp(-dt * (Math.abs(s - you.s) > 25 ? 30 : 5)));
    const g = Math.min(age, 0.3);
    const [pu, pv] = [you.u, you.v];
    const e = 1 - Math.exp(-dt * 9);
    you.u += (l.u + l.du * g - you.u) * e;
    you.v += (l.v + l.dv * g - you.v) * e;
    if (dt > 0) {
      const q = 1 - Math.exp(-dt * 8);
      you.du += ((you.u - pu) / dt - you.du) * q;
      you.dv += ((you.v - pv) / dt - you.dv) * q;
    }
    const down = (v: number) => Math.max(0, v - dt);
    you.boost = l.f & BITS.boost ? 0.3 : down(you.boost);
    you.stun = l.f & BITS.stun ? Math.max(0.2, down(you.stun)) : 0;
    you.shield = l.f & BITS.shield ? 1 : 0;
    you.side = l.f & BITS.left ? -1 : 1;
    you.roll = l.f & BITS.roll ? (you.roll > 0 ? down(you.roll) : 0.6) : 0;
    you.hearts = l.h;
  }

  hear(p: Packet, t: number) {
    const { you } = this;
    if (!you || this.o.rival !== 'you') return;
    if (p.k === 'fly') {
      if (![p.t, p.s, p.u, p.v, p.w, p.f, p.h].every(num)) return;
      const q = p as unknown as { t: number; s: number; u: number; v: number; w: number; f: number; h: number };
      const was = this.last;
      if (was && q.t <= was.t) return;
      const h = was ? Math.max(0.03, q.t - was.t) : 1;
      this.last = {
        t: q.t,
        s: clamp(q.s, START, this.track.length * (LAPS + 6)),
        u: clamp(q.u, -10, 10),
        v: clamp(q.v, -10, 10),
        w: clamp(q.w, 0, 60),
        f: q.f | 0,
        h: q.h | 0,
        du: was ? clamp((q.u - was.u) / h, -18, 18) : 0,
        dv: was ? clamp((q.v - was.v) / h, -18, 18) : 0,
      };
      if (!was) Object.assign(you, { s: q.s, u: q.u, v: q.v, speed: q.w });
    } else if (p.k === 'puff' && typeof p.id === 'string' && num(p.s) && num(p.u) && num(p.v)) {
      const puff: Puff = { id: p.id, s: this.track.wrap(p.s), u: p.u, v: p.v, until: t + 14, mine: false };
      this.puffs.push(puff);
      this.onNews({ n: 'puff' }, 'you', { puff });
    } else if (p.k === 'poof' && Array.isArray(p.ids)) {
      const ids = p.ids as unknown[];
      for (const q of this.puffs) if (ids.includes(q.id)) q.until = 0;
      this.onNews({ n: 'hit', by: 'puff' }, 'you');
    } else if (p.k === 'smack' && typeof p.id === 'string' && num(p.s) && num(p.u) && num(p.v)) {
      const kiss: Kiss = { id: p.id, mine: false, s: p.s, u: p.u, v: p.v, t, there: false };
      this.kisses.push(kiss);
      this.onNews({ n: 'kiss' }, 'you', { kiss });
    } else if (p.k === 'smacked') {
      const kiss = this.kisses.find((x) => x.mine && x.id === p.id);
      this.kisses = this.kisses.filter((x) => x !== kiss);
      if (p.how === 'hit' || p.how === 'saved') this.onNews({ n: p.how, by: 'kiss' }, 'you', { kiss });
    } else if (p.k === 'home' && num(p.t) && you.done === null) {
      you.done = p.t;
      this.onNews({ n: 'done', at: p.t }, 'you');
    }
  }
  /** The other one has left: the race goes on. */
  alone() {
    this.gone = true;
  }
}
export const EMOJI: Record<Item, string> = { turbo: '🚀', puff: '☁️', kiss: '💋', bubble: '🫧' };
