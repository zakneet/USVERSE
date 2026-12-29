import { angleDelta, type Circle, clamp, dist, type Point, type Seat, settle } from './map';

/**
 * How one moves about the island, and what the two of us do together. Numbers
 * only: the drawing follows.
 */
export type Act = 'wave' | 'dance' | 'blow' | 'cheer' | 'clap' | 'laugh' | 'shy' | 'think' | 'surprise' | 'oops' | 'stroke' | 'dig' | 'lie' | 'warm' | 'guitar' | 'point' | 'toss' | 'paint';
export const ACTS: readonly Act[] = ['wave', 'dance', 'blow', 'cheer', 'clap', 'laugh', 'shy', 'think', 'surprise', 'oops', 'stroke', 'dig', 'lie', 'warm', 'guitar', 'point', 'toss', 'paint'];
/** Things that need both of us: they only happen when both want them. */
export type Want = 'hug' | 'kiss' | 'slow';
export const WANTS: readonly Want[] = ['hug', 'kiss', 'slow'];

const LASTS: Partial<Record<Act, number>> = { wave: 2.4, blow: 1.9, cheer: 2.8, clap: 2.8, laugh: 2.8, shy: 3.6, think: 3.6, surprise: 1.6, oops: 2.2, stroke: 3.6, dig: 1.5, point: 2.2, toss: 0.85 };
const ASKING: Record<Want, number> = { hug: 14, kiss: 9, slow: 14 };
/** Distance between us, and how long it lasts. */
export const PAIR: Record<Want, { gap: number; lasts: number; reach: number }> = {
  hug: { gap: 0.5, lasts: 6, reach: 3.4 },
  kiss: { gap: 0.6, lasts: 3.8, reach: 2.6 },
  slow: { gap: 0.56, lasts: Infinity, reach: 3.4 },
};

export const WALK = 1.75;
export const RUN = 4.7;
const GRAVITY = 13;
const LEAP = 4.5;
const BODY_GAP = 0.6;
const HAND_REACH = 3.4;
/** Side by side, hand in hand. */
export const HAND_GAP = 0.62;

export type Body = Point & {
  y: number;
  yaw: number;
  speed: number;
  /** Height above the ground while jumping, and the speed of it. */
  up: number;
  vy: number;
  act: Act | null;
  since: number;
  want: Want | null;
  asked: number;
  hand: boolean;
  seat: string | null;
};
export const body = (x: number, z: number, yaw: number, y = 0): Body => ({ x, z, y, yaw, speed: 0, up: 0, vy: 0, act: null, since: 0, want: null, asked: 0, hand: false, seat: null });

export type Land = {
  blocks: readonly Circle[];
  seats: readonly Seat[];
  /** The height of the ground, for someone who is now at `y`. */
  floor: (x: number, z: number, y: number) => number;
  /** Where one really gets to on the way from `from` to `to`; without it, round obstacles and the rim of the island. */
  settle?: (to: Point, from: Point, y: number) => Point;
};
export type News = 'jump' | 'land' | 'sit' | 'stand' | 'blow' | 'hug' | 'kiss' | 'slow' | 'apart' | 'hands' | 'handsOff';

export class Walker {
  me = body(0, 0, 0);
  /** My partner as last seen; null when not here. */
  you: Body | null = null;
  /** Where to go: x and y as on the screen, turned by the camera's yaw. */
  way = { x: 0, y: 0 };
  slow = false;
  /** Wings on the feet: how much faster than usual. */
  boost = 1;
  view = 0;
  target: Point | null = null;
  frozen = false;
  /** What we are doing together, and for how long. */
  pair: Want | null = null;
  pairFor = 0;
  holding = false;
  /** Which of my hands holds theirs. */
  side: 'L' | 'R' = 'L';
  tell: (n: News) => void = () => undefined;
  private stuck = 0;

  constructor(public land: Land) {}

  arrive(p: Point & { yaw: number; y?: number }) {
    const y = p.y ?? 0;
    this.me = body(p.x, p.z, p.yaw, this.land.floor(p.x, p.z, y));
    this.target = null;
    this.pair = null;
  }
  goTo(p: Point) {
    if (this.frozen) return;
    this.target = this.free(p);
    this.stuck = 0;
  }
  /** The nearest place one can stand, coming from there. */
  private free(to: Point, from: Point = to) {
    return this.land.settle ? this.land.settle(to, from, this.me.y) : settle(to, this.land.blocks);
  }
  get busy() {
    return !!this.me.seat || !!this.pair || !!this.me.act;
  }

  /** Starts a gesture; the same one again stops it. */
  act(a: Act | null) {
    const { me } = this;
    if (this.frozen || me.up > 0) return;
    this.target = null;
    this.part();
    // On a seat, only what one does sitting.
    if (me.seat && a !== 'warm' && a !== 'guitar' && a !== 'wave' && a !== 'laugh' && a !== 'clap' && a !== 'blow') this.stand();
    me.act = me.act === a ? null : a;
    me.since = 0;
    if (me.act === 'blow') this.tell('blow');
  }
  /** Asks for something for two, or answers it. */
  ask(w: Want | null) {
    const { me } = this;
    if (this.frozen) return;
    if (me.seat) this.stand();
    if (this.pair) this.part();
    me.want = me.want === w ? null : w;
    me.asked = 0;
    me.act = null;
    this.target = null;
  }
  jump() {
    const { me } = this;
    if (this.frozen || me.up > 0 || this.pair) return;
    if (me.seat) return this.stand();
    me.act = null;
    me.want = null;
    me.vy = LEAP;
    me.up = 0.001;
    this.tell('jump');
  }
  sit(s: Seat) {
    const taken = this.you?.seat === s.id;
    // The place next to it when this one is taken.
    const at = taken ? (this.land.seats.find((o) => o.id !== s.id && o.id.slice(0, -1) === s.id.slice(0, -1)) ?? s) : s;
    this.part();
    Object.assign(this.me, { x: at.x, z: at.z, yaw: at.yaw, seat: at.id, act: null, want: null, speed: 0, up: 0, vy: 0 });
    this.target = null;
    this.tell('sit');
  }
  stand() {
    const { me } = this;
    const s = this.land.seats.find((o) => o.id === me.seat);
    me.seat = null;
    me.act = null;
    if (s) Object.assign(me, this.free({ x: s.x + Math.sin(s.yaw) * 0.55, z: s.z + Math.cos(s.yaw) * 0.55 }));
    this.tell('stand');
  }
  private part() {
    if (this.pair) {
      this.pair = null;
      this.tell('apart');
    }
    this.me.want = null;
  }

  update(dt: number) {
    const { me, land } = this;
    me.since += dt;
    me.asked += dt;
    if (me.act && me.since > (LASTS[me.act] ?? Infinity)) me.act = null;
    if (me.want && !this.pair && me.asked > ASKING[me.want]) me.want = null;

    let vx = 0;
    let vz = 0;
    const push = Math.hypot(this.way.x, this.way.y);
    if (this.frozen) this.target = null;
    else if (push > 0.05) {
      this.target = null;
      const s = Math.sin(this.view);
      const c = Math.cos(this.view);
      vx = this.way.x * -c + this.way.y * s;
      vz = this.way.x * s + this.way.y * c;
      const v = (this.slow ? WALK : WALK * 0.7 + (RUN - WALK * 0.7) * clamp((push - 0.15) / 0.8, 0, 1)) * this.boost;
      vx *= v / push;
      vz *= v / push;
    } else if (this.target) {
      const d = dist(me, this.target);
      if (d < 0.14 || this.stuck > 0.45) this.target = null;
      else {
        const v = Math.min(d > 3 ? RUN * 0.8 : WALK, d * 3 + 0.3);
        vx = ((this.target.x - me.x) / d) * v;
        vz = ((this.target.z - me.z) / d) * v;
      }
    }
    const moving = Math.hypot(vx, vz) > 0.02;
    if (moving) {
      if (me.seat) this.stand();
      if (this.pair) this.part();
      me.act = null;
      if (me.want && me.asked > 0.4) me.want = null;
    }

    this.together(dt);
    if (!this.pair && !me.seat) {
      const led = !moving && this.led();
      if (led) [vx, vz] = led;
      const goal = Math.hypot(vx, vz);
      // Feet need a moment to start and to stop.
      me.speed += (goal - me.speed) * Math.min(1, dt * (goal > me.speed ? 9 : 14));
      if (goal > 0.02) {
        const k = me.speed / goal;
        const next = this.free({ x: me.x + vx * k * dt, z: me.z + vz * k * dt }, me);
        const went = dist(me, next);
        this.stuck = went < me.speed * dt * 0.2 ? this.stuck + dt : 0;
        if (went < me.speed * dt * 0.5 && dt > 0) me.speed *= 0.86;
        me.x = next.x;
        me.z = next.z;
        me.yaw += angleDelta(me.yaw, Math.atan2(vx, vz)) * Math.min(1, dt * (me.up > 0 ? 5 : 11));
      } else if (me.speed < 0.05) me.speed = 0;
    } else me.speed = 0;

    if (me.up > 0) {
      me.vy -= GRAVITY * dt;
      me.up += me.vy * dt;
      if (me.up <= 0) {
        me.up = me.vy = 0;
        this.tell('land');
      }
    }
    // The ground comes smoothly: no steps on the bridge or the pier.
    const y = land.floor(me.x, me.z, me.y);
    me.y += (y - me.y) * (Math.abs(y - me.y) > 1.2 ? 1 : 1 - Math.exp(-dt * 16));
  }

  /** Hugs, kisses, dances: when both want the same and are near. */
  private together(dt: number) {
    const { me, you } = this;
    const both = you && me.want && me.want === you.want && !you.seat && !me.seat && me.up <= 0 ? me.want : null;
    const d = you ? dist(me, you) : Infinity;
    if (both && !this.pair && d < PAIR[both].reach) {
      this.pair = both;
      this.pairFor = 0;
      this.tell(both);
    }
    if (this.pair && you) {
      this.pairFor += dt;
      const p = PAIR[this.pair];
      if (!both || this.pairFor > p.lasts) this.part();
      else {
        const n = d > 0.01 ? { x: (you.x - me.x) / d, z: (you.z - me.z) / d } : { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
        // Each walks half of the way.
        const step = clamp((d - p.gap) / 2, -1, 1) * Math.min(1, dt * 6);
        me.x += n.x * step;
        me.z += n.z * step;
        me.yaw += angleDelta(me.yaw, Math.atan2(n.x, n.z)) * Math.min(1, dt * 9);
      }
    } else if (this.pair) this.part();

    const hold = !!you && me.hand && you.hand && !me.seat && !you.seat && !this.pair && d < HAND_REACH;
    if (hold !== this.holding) {
      this.holding = hold;
      if (hold) {
        // The hand on their side.
        const right = -(you!.x - me.x) * Math.cos(me.yaw) + (you!.z - me.z) * Math.sin(me.yaw);
        this.side = right > 0 ? 'R' : 'L';
      }
      this.tell(hold ? 'hands' : 'handsOff');
    }
    if (you && !this.pair && !this.holding && !me.seat && !you.seat && d < BODY_GAP) {
      const a = d > 0.01 ? Math.atan2(me.x - you.x, me.z - you.z) : me.yaw + Math.PI / 2;
      const out = (BODY_GAP - d) * Math.min(1, dt * 8);
      Object.assign(me, this.free({ x: me.x + Math.sin(a) * out, z: me.z + Math.cos(a) * out }, me));
    }
  }

  /** Hand in hand, whoever has no wish of their own comes along, at the other's side. */
  private led(): [number, number] | null {
    const { me, you } = this;
    if (!this.holding || !you) return null;
    // My left hand holds theirs: I am on their right.
    const s = this.side === 'L' ? -1 : 1;
    const goal = { x: you.x + Math.cos(you.yaw) * HAND_GAP * s, z: you.z - Math.sin(you.yaw) * HAND_GAP * s };
    const d = dist(me, goal);
    if (you.speed < 0.25 && d < 0.5) {
      me.yaw += angleDelta(me.yaw, you.yaw) * 0.06;
      return null;
    }
    if (d < 0.05) return null;
    const v = Math.min(RUN * 1.25, you.speed * 0.92 + d * 4);
    const ahead = you.speed > 0.4 ? 0.35 : 0;
    const gx = goal.x + Math.sin(you.yaw) * ahead - me.x;
    const gz = goal.z + Math.cos(you.yaw) * ahead - me.z;
    const l = Math.hypot(gx, gz) || 1;
    return [(gx / l) * v, (gz / l) * v];
  }
}

// ─────────── what travels to the other phone
export type Wire = { t: number; x: number; z: number; y: number; w: number; u: number; a: Act | null; h: 0 | 1; s: string | null; q: Want | null };
const r2 = (v: number) => Math.round(v * 100) / 100;
export const toWire = (b: Body, t: number): Wire => ({
  t: Math.round(t * 1000) / 1000,
  x: r2(b.x),
  z: r2(b.z),
  y: r2(b.y + b.up),
  w: r2(b.yaw),
  u: b.up > 0 ? 1 : 0,
  a: b.act,
  h: b.hand ? 1 : 0,
  s: b.seat,
  q: b.want,
});
/** Accepts only a well-formed position. */
export function readWire(v: Record<string, unknown>): Wire | null {
  if (![v.t, v.x, v.z, v.y, v.w].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  const w = v as unknown as Wire;
  if (Math.hypot(w.x, w.z) > 45 || Math.abs(w.y) > 30) return null;
  return {
    t: w.t,
    x: w.x,
    z: w.z,
    y: w.y,
    w: w.w,
    u: w.u ? 1 : 0,
    a: ACTS.includes(w.a as Act) ? w.a : null,
    h: w.h ? 1 : 0,
    s: typeof w.s === 'string' ? w.s.slice(0, 12) : null,
    q: WANTS.includes(w.q as Want) ? w.q : null,
  };
}
