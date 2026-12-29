import { ahead, angleDelta, type Circle, clamp, dist, type Point, settle } from '../island/map';
import type { BeastMove } from '../people/prowl';

/** What we can ask of it. */
export type Order = 'feed' | 'play' | 'stroke' | 'wash' | 'trick' | 'call';
export const ORDERS: readonly Order[] = ['call', 'stroke', 'play', 'feed', 'wash', 'trick'];
export type News = 'voice' | 'glad' | 'munch' | 'splash' | 'grab' | 'drop' | 'star' | 'purr';
export type Human = Point & { yaw: number; speed: number };
/** Seconds the ball is in the air. */
export const FLIGHT = 0.95;
export type Ball = { s: 'fly'; x0: number; z0: number; x1: number; z1: number; t0: number } | { s: 'held' } | { s: 'down'; x: number; z: number };

type Step = {
  /** Where to go first, and how near is near enough. */
  go?: () => Point;
  near?: number;
  /** Then: what it does, for how long, looking where. */
  move?: BeastMove | null;
  secs?: number;
  face?: () => Point;
  /** When it gets there, and while it lasts. */
  on?: () => void;
  each?: (t: number) => void;
  /** Something of its own: it goes on resting afterwards. */
  own?: boolean;
};
const RUN = 5.6;

/** What goes on in its head. Numbers only: whoever draws it follows, on both phones. */
export class Brain {
  x = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  move: BeastMove | null = null;
  ball: Ball | null = null;
  bowl: Point | null = null;
  foam = false;
  /** Whom it walks with: 0 me, 1 my partner. */
  owner = 0;
  tell: (n: News) => void = () => undefined;
  private plan: Step[] = [];
  private there = false;
  private since = 0;
  private lost = 0;
  private coming = false;
  private still = 0;
  private extra = 9;
  private side = 1;

  constructor(
    private readonly dog: boolean,
    private readonly rnd: () => number = Math.random,
  ) {}
  get busy() {
    return this.plan.length > 0;
  }
  put(p: Point, yaw = 0) {
    Object.assign(this, { x: p.x, z: p.z, yaw, speed: 0, still: 0, coming: false });
  }

  /** Something one of us asks for. */
  order(o: Order, who: Human, t: number, blocks: readonly Circle[], index = 0) {
    this.owner = index;
    this.plan = [];
    this.ball = this.bowl = null;
    this.foam = false;
    this.there = false;
    this.since = this.lost = 0;
    const front = (d: number, side = 0) => settle(ahead(who, d, side), blocks);
    const face = () => who;
    const glad = (secs: number, on?: () => void): Step => ({
      move: 'happy',
      secs,
      face,
      on: () => {
        this.tell('glad');
        on?.();
      },
    });
    if (o === 'call') this.plan = [{ on: () => this.tell('voice') }, { go: () => front(0.95), near: 0.25 }, glad(1.7)];
    else if (o === 'feed') {
      const at = front(1.15, 0.1);
      this.bowl = at;
      this.plan = [
        { go: () => at, near: 0.46 },
        { move: 'eat', secs: 5.4, face: () => at, each: (s) => s % 0.62 < 0.02 && this.tell('munch') },
        glad(1.9, () => {
          this.bowl = null;
        }),
      ];
    } else if (o === 'wash') {
      this.plan = [
        { go: () => front(0.8), near: 0.2 },
        { move: 'sit', secs: 3.6, face, on: () => ((this.foam = true), this.tell('voice')) },
        { move: 'wet', secs: 1.8, on: () => ((this.foam = false), this.tell('splash')) },
        glad(1.5),
      ];
    } else if (o === 'play') {
      const from = ahead(who, 0.4, -0.2);
      let to = front(6.6, (this.rnd() - 0.5) * 3);
      // Never over the edge or into a wall: if there is no room ahead, it is a short throw.
      if (dist(to, who) < 2.4) to = settle({ x: who.x + (0 - who.x) * 0.3, z: who.z + (4 - who.z) * 0.3 }, blocks);
      this.ball = { s: 'fly', x0: from.x, z0: from.z, x1: to.x, z1: to.z, t0: t + 0.34 };
      this.plan = [
        { move: 'stalk', secs: 0.85, face: () => to },
        { go: () => to, near: 0.3 },
        { move: 'eat', secs: 0.4, face: () => to, on: () => this.tell('grab') },
        { go: () => front(0.95), near: 0.3, on: () => (this.ball = { s: 'held' }) },
        {
          move: this.dog ? 'play' : 'sit',
          secs: 1.9,
          face,
          on: () => {
            this.ball = { s: 'down', ...ahead(this, 0.32) };
            this.tell('drop');
            this.tell('glad');
          },
        },
        { secs: 0.2, on: () => (this.ball = null) },
      ];
      // The ball is in its mouth from the moment it turns back.
      const back = this.plan[3];
      const on = back.on!;
      back.on = undefined;
      this.plan[2] = { ...this.plan[2], each: (s) => s > 0.3 && this.ball?.s === 'fly' && on() };
    } else if (o === 'stroke')
      this.plan = [{ go: () => front(0.66), near: 0.12 }, { move: this.rnd() < 0.35 ? 'roll' : 'sit', secs: 3.4, face, on: () => (this.tell('purr'), this.tell('glad')) }, glad(1.1)];
    else {
      const tricks: BeastMove[] = this.dog ? ['shake', 'beg', 'roll', 'play'] : ['shake', 'beg', 'roll', 'stretch'];
      this.plan = [{ go: () => front(1.05), near: 0.2 }, { move: tricks[Math.floor(this.rnd() * tricks.length)], secs: 2.8, face, on: () => this.tell('star') }, glad(1)];
    }
  }

  step(dt: number, humans: readonly (Human | null)[], blocks: readonly Circle[], night: boolean) {
    const who = humans[this.owner] ?? humans[0];
    if (!who) return;
    if (!humans[this.owner]) this.owner = 0;
    // After a journey through the clouds, it is simply there too.
    if (dist(this, who) > 24) {
      this.put(settle(ahead(who, -1.2, 0.8 * this.side), blocks), who.yaw);
      this.plan = [];
      this.tell('star');
    }
    const s = this.plan[0];
    if (s) {
      if (s.go && !this.there) {
        const goal = s.go();
        this.lost += dt;
        this.move = null;
        if (dist(this, goal) <= (s.near ?? 0.3) || this.lost > 7) this.there = true;
        else this.walk(dt, goal, RUN, blocks);
        if (!this.there) return;
      }
      if (this.since === 0) {
        s.on?.();
        if (this.plan[0] !== s) return;
      }
      this.since += dt;
      this.speed = 0;
      this.move = s.move ?? null;
      if (s.face) this.turn(dt, s.face());
      s.each?.(this.since);
      if (this.since >= (s.secs ?? 0)) {
        this.plan.shift();
        this.since = this.lost = 0;
        this.there = false;
        if (!s.own) this.still = 0;
      }
      return;
    }

    const d = dist(this, who);
    const goal = settle(ahead(who, who.speed > 0.4 ? -0.55 : 0.1, 1.05 * this.side), blocks);
    if (!this.coming && (d > 3.4 || (who.speed > 0.8 && d > 1.9))) {
      this.coming = true;
      // On the side it already is.
      this.side = Math.cos(who.yaw) * (this.x - who.x) - Math.sin(who.yaw) * (this.z - who.z) > 0 ? 1 : -1;
    } else if (this.coming && who.speed < 0.4 && (dist(this, goal) < 0.3 || d < 1.3)) this.coming = false;
    if (this.coming) {
      this.move = null;
      this.still = 0;
      this.extra = 5 + this.rnd() * 6;
      this.walk(dt, goal, Math.min(RUN, Math.max(who.speed * 1.06, 1.1) + dist(this, goal) * 0.9), blocks);
      return;
    }
    this.speed = 0;
    this.still += dt;
    this.turn(dt * 0.4, who);
    const t = this.still;
    const [sit, lie, sleep] = night ? [1.6, 9, 22] : [2.4, 20, 55];
    if (t > sleep) this.move = 'sleep';
    else if (t > lie) this.move = 'lie';
    else {
      // Now and then it does something of its own.
      this.extra -= dt;
      if (this.extra < 0) {
        const own: BeastMove[] = this.dog ? ['groom', 'stretch', 'play', 'roll'] : ['groom', 'stretch', 'groom', 'roll'];
        this.move = own[Math.floor(this.rnd() * own.length)];
        this.extra = 9 + this.rnd() * 9;
        this.plan = [{ move: this.move, secs: this.move === 'stretch' ? 2 : 3.6, own: true }];
        this.since = 1e-6;
        this.there = true;
        return;
      }
      this.move = t > sit ? 'sit' : null;
    }
  }
  private turn(dt: number, to: Point) {
    const want = Math.atan2(to.x - this.x, to.z - this.z);
    if (dist(this, to) > 0.05) this.yaw += angleDelta(this.yaw, want) * (1 - Math.exp(-dt * 8));
  }
  private walk(dt: number, goal: Point, most: number, blocks: readonly Circle[]) {
    const d = dist(this, goal);
    const want = Math.min(most, 0.5 + d * 3.2);
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (want > this.speed ? 6 : 12)));
    this.turn(dt, goal);
    // It runs where it looks: tight bends slow it down.
    const off = Math.abs(angleDelta(this.yaw, Math.atan2(goal.x - this.x, goal.z - this.z)));
    const v = this.speed * clamp(1.15 - off / 1.6, 0.12, 1);
    const next = settle({ x: this.x + Math.sin(this.yaw) * v * dt, z: this.z + Math.cos(this.yaw) * v * dt }, blocks);
    this.x = next.x;
    this.z = next.z;
  }
}

/** Where the ball is while it flies: up to two metres high, then two small hops. */
export function flight(b: Extract<Ball, { s: 'fly' }>, t: number) {
  const k = clamp((t - b.t0) / FLIGHT, 0, 1);
  const late = Math.max(0, t - b.t0 - FLIGHT);
  const hop = late < 0.36 ? 0.34 * Math.sin((late / 0.36) * Math.PI) : late < 0.56 ? 0.1 * Math.sin(((late - 0.36) / 0.2) * Math.PI) : 0;
  return { x: b.x0 + (b.x1 - b.x0) * k, z: b.z0 + (b.z1 - b.z0) * k, up: (k < 1 ? 1.3 * (1 - k) + 1.7 * 4 * k * (1 - k) : 0) + hop, away: t < b.t0 };
}
