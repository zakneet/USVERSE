import { angleDelta, clamp, dist, groundHeight, settle, type Point, type Seat } from './model';

/**
 * What happens on the island, frame by frame: my walk, my partner's position as
 * it arrives, gestures, hugs and holding hands. No drawing here.
 */
export type Act = 'none' | 'wave' | 'dance' | 'hug' | 'kiss' | 'sit';
export const ACTS: readonly Act[] = ['none', 'wave', 'dance', 'hug', 'kiss', 'sit'];

export type Actor = Point & { y: number; yaw: number; speed: number; act: Act; actTime: number; hand: boolean; seat: string | null };
/** What one phone tells the other, about ten times a second while moving. Never stored. */
export type Wire = { x: number; z: number; w: number; a: Act; h: boolean; s: string | null };

const actor = (x: number, z: number, yaw: number): Actor => ({ x, z, y: groundHeight(x, z), yaw, speed: 0, act: 'none', actTime: 0, hand: false, seat: null });

export const WALK = 3.4;
const LASTS: Record<Act, number> = { none: Infinity, wave: 2.2, dance: 9, hug: 12, kiss: 1.8, sit: Infinity };
/** Close enough to hug, and to take each other's hand. */
export const HUG_REACH = 2.8;
const HUG_GAP = 0.56;
/** Two bodies side by side, never one inside the other. */
const BODY_GAP = 0.62;
export const HUG_SECONDS = 4.2;
const HAND_REACH = 3.2;
const HAND_LENGTH = 0.62;

export type WorldEvent = 'hug' | 'kiss' | 'theirKiss' | 'theirWave';

export class IslandWorld {
  me = actor(0.6, 0.6, 0);
  partner = actor(-0.4, 0.2, 0);
  partnerHere = false;
  /** Joystick or keys: f forward, s to the right, as seen on screen. */
  input = { f: 0, s: 0 };
  target: Point | null = null;
  camera = { yaw: 0.35, pitch: 0.42, dist: 7.2 };
  hugging = 0;
  holding = false;
  frozen = false;
  onEvent: (e: WorldEvent) => void = () => undefined;
  private goal: Wire | null = null;
  private stuck = 0;
  private side: 'left' | 'right' = 'right';

  constructor(
    public blocks: readonly (Point & { r: number })[],
    public seats: readonly Seat[],
    public pond: boolean,
  ) {}

  // ─────────── me
  /** Each of us arrives on our own side of the path. */
  start(side = this.side) {
    this.side = side;
    Object.assign(this.me, actor(side === 'left' ? -0.55 : 0.6, 0.6, 0));
    this.target = null;
  }

  walkTo(p: Point) {
    if (this.frozen) return;
    this.target = settle(p, this.blocks);
    this.stuck = 0;
  }

  /** Starts a gesture; the same one again stops it. */
  act(a: Act) {
    if (this.frozen) return;
    const me = this.me;
    this.target = null;
    if (me.seat && a !== 'sit') this.stand();
    me.act = me.act === a ? 'none' : a;
    me.actTime = 0;
    if (me.act === 'kiss') this.onEvent('kiss');
  }

  sit(seat: Seat) {
    const me = this.me;
    // The place next to it when this one is taken.
    const taken = this.partnerHere && this.partner.seat === seat.id;
    const s = taken ? (this.seats.find((o) => o.id !== seat.id && o.id.slice(0, -1) === seat.id.slice(0, -1)) ?? seat) : seat;
    Object.assign(me, { x: s.x, z: s.z, yaw: s.yaw, seat: s.id, act: 'sit' as Act, actTime: 0, speed: 0, hand: false });
    this.target = null;
  }

  stand() {
    const me = this.me;
    const seat = this.seats.find((s) => s.id === me.seat);
    me.seat = null;
    me.act = 'none';
    if (seat) Object.assign(me, settle({ x: seat.x + Math.sin(seat.yaw) * 0.55, z: seat.z + Math.cos(seat.yaw) * 0.55 }, this.blocks));
  }

  wire(): Wire {
    const m = this.me;
    const r = (v: number) => Math.round(v * 100) / 100;
    return { x: r(m.x), z: r(m.z), w: r(m.yaw), a: m.act, h: m.hand, s: m.seat };
  }

  // ─────────── my partner
  receive(w: Wire) {
    const p = this.partner;
    if (!this.partnerHere) {
      // Arriving: appear in place instead of sliding across the island.
      Object.assign(p, { x: w.x, z: w.z, yaw: w.w, speed: 0 });
      this.partnerHere = true;
    }
    if (w.a !== p.act) {
      p.actTime = 0;
      if (w.a === 'kiss') this.onEvent('theirKiss');
      if (w.a === 'wave') this.onEvent('theirWave');
    }
    p.act = w.a;
    p.hand = w.h;
    p.seat = w.s;
    this.goal = w;
  }

  left() {
    this.partnerHere = false;
    this.goal = null;
    this.hugging = 0;
    this.holding = false;
  }

  // ─────────── every frame
  update(delta: number) {
    const dt = Math.min(delta, 0.1);
    const me = this.me;
    const p = this.partner;
    me.actTime += dt;
    p.actTime += dt;

    const push = Math.hypot(this.input.f, this.input.s);
    let vx = 0;
    let vz = 0;
    if (!this.frozen && push > 0.12) {
      this.target = null;
      const { yaw } = this.camera;
      const k = Math.min(1, push) / push;
      const f = this.input.f * k;
      const s = this.input.s * k;
      vx = -Math.sin(yaw) * f + Math.cos(yaw) * s;
      vz = -Math.cos(yaw) * f - Math.sin(yaw) * s;
    } else if (!this.frozen && this.target) {
      const d = dist(me, this.target);
      if (d < 0.12 || this.stuck > 0.5) this.target = null;
      else {
        const k = Math.min(1, d / 0.5) / d;
        vx = (this.target.x - me.x) * k;
        vz = (this.target.z - me.z) * k;
      }
    }

    const moving = Math.hypot(vx, vz) > 0.01;
    if (moving && this.hugging <= 0) {
      if (me.seat) this.stand();
      if (me.act !== 'none') me.act = 'none';
      const next = settle({ x: me.x + vx * WALK * dt, z: me.z + vz * WALK * dt }, this.blocks);
      const went = dist(me, next);
      this.stuck = went < WALK * dt * 0.15 ? this.stuck + dt : 0;
      me.x = next.x;
      me.z = next.z;
      me.yaw += angleDelta(me.yaw, Math.atan2(vx, vz)) * Math.min(1, dt * 12);
      me.speed += (Math.hypot(vx, vz) * WALK - me.speed) * Math.min(1, dt * 10);
    } else me.speed += (0 - me.speed) * Math.min(1, dt * 12);
    if (me.actTime > LASTS[me.act]) {
      me.act = 'none';
      me.actTime = 0;
    }

    this.together(dt, moving);

    // My partner glides towards the last position received.
    if (this.partnerHere && this.goal) {
      const g = this.goal;
      const from = { x: p.x, z: p.z };
      const far = dist(p, g) > 4;
      const k = far ? 1 : 1 - Math.exp(-dt * 9);
      p.x += (g.x - p.x) * k;
      p.z += (g.z - p.z) * k;
      p.yaw += angleDelta(p.yaw, g.w) * k;
      const v = far || dt <= 0 ? 0 : dist(from, p) / dt;
      p.speed += (Math.min(WALK * 1.2, v) - p.speed) * Math.min(1, dt * 8);
    }
    for (const a of [me, p]) a.y = a.seat ? groundHeight(a.x, a.z) : groundHeight(a.x, a.z, this.pond);
  }

  /** Hugs happen when both open their arms; hands join when both reach out. */
  private together(dt: number, moving: boolean) {
    const me = this.me;
    const p = this.partner;
    const d = dist(me, p);
    const both = this.partnerHere && me.act === 'hug' && p.act === 'hug' && d < HUG_REACH;
    if (both) {
      if (this.hugging <= 0) {
        this.hugging = 0.001;
        this.onEvent('hug');
      } else this.hugging += dt;
      // Each walks half of the way.
      const n = d > 0.01 ? { x: (p.x - me.x) / d, z: (p.z - me.z) / d } : { x: Math.sin(me.yaw), z: Math.cos(me.yaw) };
      const step = clamp((d - HUG_GAP) / 2, -1, 1) * Math.min(1, dt * 5);
      me.x += n.x * step;
      me.z += n.z * step;
      me.yaw += angleDelta(me.yaw, Math.atan2(n.x, n.z)) * Math.min(1, dt * 9);
      if (this.hugging > HUG_SECONDS) {
        this.hugging = 0;
        me.act = 'none';
      }
    } else {
      // The hug ended on the other phone first: my arms come down too.
      if (this.hugging > 0 && me.act === 'hug') me.act = 'none';
      this.hugging = 0;
    }

    if (this.partnerHere && !both && !me.seat && !p.seat && d < BODY_GAP) {
      const a = d > 0.01 ? Math.atan2(me.x - p.x, me.z - p.z) : me.yaw + Math.PI / 2;
      const out = (BODY_GAP - d) * Math.min(1, dt * 8);
      Object.assign(me, settle({ x: me.x + Math.sin(a) * out, z: me.z + Math.cos(a) * out }, this.blocks));
    }

    this.holding = this.partnerHere && me.hand && p.hand && !me.seat && !p.seat && d < HAND_REACH;
    // Walking hand in hand: whoever stands still is led along.
    if (this.holding && !both && !moving && !this.frozen && d > HAND_LENGTH + 0.12) {
      const go = Math.min(WALK * 1.1 * dt, d - HAND_LENGTH);
      const next = settle({ x: me.x + ((p.x - me.x) / d) * go, z: me.z + ((p.z - me.z) / d) * go }, this.blocks);
      me.speed += (dist(me, next) / Math.max(dt, 1e-3) - me.speed) * Math.min(1, dt * 10);
      me.x = next.x;
      me.z = next.z;
      me.yaw += angleDelta(me.yaw, p.yaw) * Math.min(1, dt * 8);
    }
  }
}

/** Accepts only a well-formed position from the channel. */
export function readWire(v: unknown): Wire | null {
  const w = v as Partial<Wire> | null;
  if (!w || ![w.x, w.z, w.w].every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  if (Math.hypot(w.x!, w.z!) > 20) return null;
  return { x: w.x!, z: w.z!, w: w.w!, a: ACTS.includes(w.a as Act) ? (w.a as Act) : 'none', h: w.h === true, s: typeof w.s === 'string' ? w.s.slice(0, 12) : null };
}
