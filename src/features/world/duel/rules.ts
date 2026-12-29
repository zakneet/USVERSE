import { clamp, random } from '../island/map';

/**
 * Eleven quick games, a few seconds each. Everything that happens in one comes
 * from its seed, so both phones play exactly the same; only what one did with
 * it travels. Times are seconds since the round began on that phone.
 */
export const KINDS = ['draw', 'hearts', 'needle', 'mash', 'clock', 'odd', 'count', 'colour', 'memo', 'arrows', 'pop'] as const;
export type Kind = (typeof KINDS)[number];
/** Won rounds that win the duel. */
export const GOAL = 4;
export const HEART = '❤️';
const DECOYS = ['🌹', '🍃', '🎈', '🧸', '🍒', '🌷', '🎁', '⭐', '🐚'];
/** Pairs that look alike at a glance. */
const TWINS: [string, string][] = [
  ['🍒', '🍓'],
  ['🌙', '🌗'],
  ['☀️', '🌻'],
  ['✉️', '💌'],
  ['⭐', '✨'],
  ['🥰', '🤗'],
  ['🐱', '🐶'],
  ['🌱', '🍃'],
  ['❤️', '💕'],
  ['☁️', '⛈️'],
];
/** Told apart without seeing red from green. */
export const INKS = ['#FF5B6E', '#5BB6FF', '#FFD24A', '#FFFFFF'] as const;
export type Arrow = 0 | 1 | 2 | 3;

export type Question = { show: string[]; options: string[]; right: number; /** Seconds the picture stays. */ look?: number; word?: number; ink?: number };
export type Drop = { id: number; at: number; x: number; y: number; life: number; bad: boolean };
export type Spec = { limit: number } & (
  | { kind: 'draw'; at: number; fakes: { at: number; face: string }[] }
  | { kind: 'hearts'; faces: string[]; pace: number }
  | { kind: 'needle'; speed: number; phase: number; stops: number }
  | { kind: 'mash' }
  | { kind: 'clock'; target: number; hide: number }
  | { kind: 'odd' | 'count' | 'colour' | 'memo'; questions: Question[] }
  | { kind: 'arrows'; rows: Arrow[][] }
  | { kind: 'pop'; drops: Drop[] }
);

/** What one did with a round: `v` decides, the rest is said. */
export type Got = { v: number; ms?: number; n?: number; pct?: number; early?: boolean };
export const NOTHING: Got = { v: 0 };
/** Something just went well or badly, for the sound and the flash. */
export type Beat = 'good' | 'bad' | null;

export type Rnd = () => number;
const pick = <T>(a: readonly T[], r: Rnd) => a[Math.floor(r() * a.length)];
export function shuffle<T>(a: readonly T[], r: Rnd): T[] {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
}

/** The order of the rounds: an easy one first, never two of the same in a row, all of them before one returns. */
export function plan(seed: number, rounds = 22): Kind[] {
  const r = random(seed ^ 0x51f15e);
  const out: Kind[] = [];
  while (out.length < rounds) {
    let bag = shuffle(KINDS, r);
    if (!out.length) {
      const first = pick(['draw', 'mash', 'odd'] as const, r);
      bag = [first, ...bag.filter((k) => k !== first)];
    } else if (bag[0] === out[out.length - 1]) bag.push(bag.shift()!);
    out.push(...bag);
  }
  return out.slice(0, rounds);
}

/** One round. `heat` grows from 0 to 1 as the duel goes on: everything gets faster. */
export function make(kind: Kind, seed: number, heat = 0): Spec {
  const r = random(seed);
  switch (kind) {
    case 'draw': {
      const n = Math.floor(r() * 3);
      const fakes: { at: number; face: string }[] = [];
      let t = 0.9 + r() * 0.9;
      for (let i = 0; i < n; i++) {
        fakes.push({ at: t, face: pick(DECOYS, r) });
        t += 0.9 + r() * 1.1;
      }
      const at = t + 0.3 + r() * 1.6;
      return { kind, limit: at + 2, at, fakes };
    }
    case 'hearts': {
      const n = 13 + Math.round(heat * 3);
      const pace = 0.72 - heat * 0.2;
      const hearts = new Set(shuffle([...Array(n - 1).keys()], r).slice(0, 6));
      return { kind, limit: n * pace + 0.4, pace, faces: Array.from({ length: n }, (_, i) => (hearts.has(i - 1) ? HEART : pick(DECOYS, r))) };
    }
    case 'needle':
      return { kind, limit: 12, speed: 2.5 + heat * 1.7 + r() * 0.5, phase: r() * 6.28, stops: 3 };
    case 'mash':
      return { kind, limit: 6 };
    case 'clock':
      return { kind, target: 5 + Math.floor(r() * 5), hide: 2.2 - heat * 0.8, limit: 14 };
    case 'odd': {
      const size = 9 + Math.round(heat) * 3;
      const questions = shuffle(TWINS, r)
        .slice(0, 3)
        .map(([a, b]) => {
          const [base, odd] = r() < 0.5 ? [a, b] : [b, a];
          const right = Math.floor(r() * size);
          return { show: [], options: Array.from({ length: size }, (_, i) => (i === right ? odd : base)), right };
        });
      return { kind, limit: 14, questions };
    }
    case 'count': {
      const questions = [0, 1].map(() => {
        const n = 4 + Math.floor(r() * 5) + Math.round(heat * 2);
        const others = 3 + Math.floor(r() * 4);
        const show = shuffle([...Array(n).fill(HEART), ...Array.from({ length: others }, () => pick(DECOYS, r))], r);
        const low = Math.max(1, n - Math.floor(r() * 4));
        const options = [low, low + 1, low + 2, low + 3].map(String);
        return { show, options, right: options.indexOf(String(n)), look: 2 - heat * 0.5 };
      });
      return { kind, limit: 13, questions };
    }
    case 'colour': {
      let last = -1;
      const questions = Array.from({ length: 5 }, () => {
        let ink = Math.floor(r() * INKS.length);
        if (ink === last) ink = (ink + 1) % INKS.length;
        last = ink;
        // The word lies three times out of four.
        const word = r() < 0.25 ? ink : (ink + 1 + Math.floor(r() * (INKS.length - 1))) % INKS.length;
        return { show: [], options: INKS.map((_, i) => String(i)), right: ink, word, ink };
      });
      return { kind, limit: 13, questions };
    }
    case 'memo': {
      const questions = [0, 1].map((k) => {
        const size = 4 + k + Math.round(heat);
        const faces = shuffle([...DECOYS, '🐱', '🌙', '☕', '💌'], r);
        const before = faces.slice(0, size);
        const right = Math.floor(r() * size);
        const after = shuffle(before, r);
        after[right] = faces[size];
        return { show: before, options: after, right, look: 2.3 - heat * 0.5 };
      });
      return { kind, limit: 15, questions };
    }
    case 'arrows': {
      const row = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 4) as Arrow);
      return { kind, limit: 14, rows: [row(4), row(5), row(6 + Math.round(heat))] };
    }
    case 'pop': {
      const drops: Drop[] = [];
      const n = 24 + Math.round(heat * 6);
      for (let i = 0; i < n; i++) {
        const at = 0.2 + (i / n) * 7.2 + r() * 0.15;
        let [x, y] = [0, 0];
        // Never on top of one that is still there.
        for (let k = 0; k < 20; k++) {
          [x, y] = [0.09 + r() * 0.82, 0.12 + r() * 0.76];
          if (drops.every((d) => d.at + d.life < at || Math.hypot(d.x - x, d.y - y) > 0.24)) break;
        }
        drops.push({ id: i, at, x, y, life: 1.35 - heat * 0.35, bad: i > 2 && r() < 0.24 });
      }
      return { kind, limit: 8.8, drops };
    }
  }
}

/** Where the needle points: -1 to 1, 0 is the middle. */
export const needleAt = (s: { speed: number; phase: number }, t: number) => Math.sin(s.phase + s.speed * t);
const missed = (ms: number) => ms / 1000;

/** One person playing one round. */
export class Try {
  done: Got | null = null;
  /** When it was done. */
  doneAt = 0;
  /** Question, row or stop one is at. */
  step = 0;
  /** Steps right inside a row of arrows. */
  inside = 0;
  /** What was caught so far. */
  n = 0;
  /** Stops of the needle, for the marks they leave. */
  readonly marks: number[] = [];
  readonly gone = new Set<number>();
  private slips = 0;
  private quick = 0;
  /** When the question on the screen could first be answered. */
  private since = 0;
  private seen = -1;

  constructor(readonly spec: Spec) {}

  /** How far one is, for the other's eyes. */
  get part() {
    const s = this.spec;
    if (this.done) return 1;
    switch (s.kind) {
      case 'mash':
        return this.n;
      case 'hearts':
      case 'pop':
        return this.n;
      case 'needle':
        return this.step / s.stops;
      case 'arrows':
        return this.step / s.rows.length;
      case 'draw':
      case 'clock':
        return 0;
      default:
        return this.step / s.questions.length;
    }
  }
  /** Seconds the picture of a question still shows; 0 when one may answer. */
  hidden(t: number) {
    const s = this.spec;
    if (!('questions' in s)) return 0;
    const look = s.questions[this.step]?.look ?? 0;
    return Math.max(0, this.since + look - t);
  }
  private end(t: number, got: Got): void {
    this.done = got;
    this.doneAt = t;
  }

  /** The big button. */
  press(t: number): Beat {
    const s = this.spec;
    if (this.done || t < 0) return null;
    switch (s.kind) {
      case 'draw': {
        const ms = Math.round((t - s.at) * 1000);
        if (ms < 0) {
          this.end(t, { v: 0, early: true });
          return 'bad';
        }
        this.end(t, { v: 100000 - ms, ms });
        return 'good';
      }
      case 'hearts': {
        const i = Math.floor(t / s.pace);
        if (i >= s.faces.length || this.seen === i) return null;
        this.seen = i;
        if (s.faces[i] !== HEART) {
          this.slips++;
          this.n = Math.max(0, this.n - 1);
          return 'bad';
        }
        this.n++;
        this.quick += t - i * s.pace;
        return 'good';
      }
      case 'needle': {
        const x = needleAt(s, t);
        this.marks.push(x);
        this.step++;
        if (this.step >= s.stops) {
          const pct = Math.round(100 - (this.marks.reduce((a, b) => a + Math.abs(b), 0) / s.stops) * 100);
          this.end(t, { v: Math.max(1, 10000 - Math.round(this.marks.reduce((a, b) => a + Math.abs(b), 0) * 3000)), pct });
        }
        return Math.abs(x) < 0.3 ? 'good' : 'bad';
      }
      case 'mash':
        this.n++;
        return 'good';
      case 'clock': {
        const ms = Math.round(t * 1000);
        const off = Math.abs(ms - s.target * 1000);
        this.end(t, { v: Math.max(1, 100000 - off), ms });
        return off < 400 ? 'good' : 'bad';
      }
      default:
        return null;
    }
  }
  /** One of the answers. */
  choose(t: number, i: number): Beat {
    const s = this.spec;
    if (this.done || t < 0 || !('questions' in s) || this.hidden(t) > 0) return null;
    const q = s.questions[this.step];
    const ok = i === q.right;
    // Finding the odd one goes on until it is found; other questions are asked once.
    if (!ok) this.slips++;
    else this.n++;
    if (!ok && s.kind === 'odd') return 'bad';
    this.step++;
    this.since = t;
    if (this.step >= s.questions.length) this.end(t, this.sum(t));
    return ok ? 'good' : 'bad';
  }
  /** Right answers first, then time; a slip costs two seconds. */
  private sum(t: number): Got {
    const ms = Math.round(t * 1000);
    return { v: Math.max(this.n ? 1 : 0, this.n * 100000 - ms - this.slips * 2000), n: this.n, ms };
  }
  arrow(t: number, d: Arrow): Beat {
    const s = this.spec;
    if (this.done || t < 0 || s.kind !== 'arrows') return null;
    const row = s.rows[this.step];
    if (row[this.inside] !== d) {
      this.inside = 0;
      this.slips++;
      return 'bad';
    }
    this.inside++;
    if (this.inside === row.length) {
      this.inside = 0;
      this.step++;
      this.n++;
      if (this.step >= s.rows.length) this.end(t, { v: Math.max(1, this.n * 100000 - Math.round(t * 1000)), n: this.n, ms: Math.round(t * 1000) });
    }
    return 'good';
  }
  /** One of the things that float by. */
  pop(t: number, id: number): Beat {
    const s = this.spec;
    if (this.done || s.kind !== 'pop' || this.gone.has(id)) return null;
    const d = s.drops[id];
    if (!d || t < d.at || t > d.at + d.life + 0.12) return null;
    this.gone.add(id);
    if (d.bad) {
      this.n = Math.max(0, this.n - 2);
      return 'bad';
    }
    this.n++;
    this.quick += t - d.at;
    return 'good';
  }
  /** Time passes; at the end of it, what there is counts. */
  tick(t: number) {
    const s = this.spec;
    if (this.done || t < s.limit) return;
    switch (s.kind) {
      case 'draw':
      case 'clock':
        return this.end(t, NOTHING);
      case 'mash':
        return this.end(t, { v: this.n, n: this.n });
      case 'hearts':
      case 'pop':
        // Equal catches: the quicker hand.
        return this.end(t, { v: this.n ? this.n * 1000 - Math.round(clamp(this.quick / Math.max(1, this.n), 0, 0.99) * 900) : 0, n: this.n });
      case 'needle':
        return this.end(t, { v: 0, pct: 0 });
      case 'arrows':
        return this.end(t, { v: this.n * 100000 - (this.n ? Math.round(s.limit * 1000) : 0), n: this.n });
      default:
        return this.end(t, { ...this.sum(s.limit), ms: undefined });
    }
  }
}

/** Who takes the round; both when it is exactly equal. */
export const verdict = (me: Got, you: Got): 'me' | 'you' | 'both' => (me.v === you.v ? 'both' : me.v > you.v ? 'me' : 'you');

/** What a cat with a given skill (0 to 1) makes of a round, and when. */
export function byCat(spec: Spec, skill: number, r: Rnd): { got: Got; at: number } {
  const off = (r() + r() + r()) / 1.5 - 1; // around 0, mostly small
  const t = new Try(spec);
  switch (spec.kind) {
    case 'draw': {
      if (r() < 0.1 - skill * 0.07) return { got: { v: 0, early: true }, at: spec.at - 0.3 };
      const ms = Math.round(clamp(430 - skill * 190 + off * 110, 170, 900));
      return { got: { v: 100000 - ms, ms }, at: spec.at + missed(ms) };
    }
    case 'hearts': {
      const all = spec.faces.filter((f) => f === HEART).length;
      const n = clamp(Math.round(all * (0.55 + skill * 0.45) + off * 1.5), 1, all);
      return { got: { v: n * 1000 - Math.round(420 - skill * 160), n }, at: spec.limit };
    }
    case 'needle': {
      const pct = Math.round(clamp(62 + skill * 30 + off * 14, 20, 98));
      return { got: { v: Math.round(1000 + pct * 90), pct }, at: 3 + r() * 3 };
    }
    case 'mash': {
      const n = Math.round(24 + skill * 22 + off * 6);
      return { got: { v: n, n }, at: spec.limit };
    }
    case 'clock': {
      const ms = Math.round(spec.target * 1000 + off * (1500 - skill * 1100));
      return { got: { v: 100000 - Math.abs(ms - spec.target * 1000), ms }, at: ms / 1000 };
    }
    case 'pop': {
      const good = spec.drops.filter((d) => !d.bad).length;
      const n = clamp(Math.round(good * (0.42 + skill * 0.4) + off * 2), 2, good);
      return { got: { v: n * 1000 - 600, n }, at: spec.limit };
    }
    case 'arrows': {
      const steps = spec.rows.reduce((s, x) => s + x.length, 0);
      const s = 1.6 + steps * (0.62 - skill * 0.3) + off;
      const ms = Math.round(clamp(s, 3, spec.limit - 0.2) * 1000);
      return { got: { v: 300000 - ms, n: 3, ms }, at: ms / 1000 };
    }
    default: {
      // Question by question.
      let at = 0;
      for (const q of spec.questions) {
        at += (q.look ?? 0) + clamp(2.1 - skill * 1.15 + off * 0.5 + r() * 0.5, 0.5, 4);
        const ok = r() < 0.72 + skill * 0.26;
        if (!ok && spec.kind === 'odd') at += 1;
        t.choose(at, ok || spec.kind === 'odd' ? q.right : (q.right + 1) % q.options.length);
      }
      return { got: t.done ?? NOTHING, at };
    }
  }
}
