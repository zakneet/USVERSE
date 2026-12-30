import { PerspectiveCamera, Quaternion, type Scene, Vector3 } from 'three';
import { Bits } from '../engine/bits';
import type { Level } from '../engine/engine';
import { shared } from '../engine/gl';
import type { Sky } from '../engine/sky';
import { type Around, NOWHERE } from '../hud';
import { angleDelta, clamp, dist, type Point, type Seat, type Spot } from '../island/map';
import { type Act, type Body, body, readWire, toWire, type Walker, type Want, type Wire } from '../island/walk';
import type { Packet } from '../net/flow';
import { Motion } from '../net/motion';
import type { MoveName } from '../people/moves';
import type { Person } from '../people/person';
import type { World } from '../world';
import type { Follow } from './follow';

const v = new Vector3();
const v2 = new Vector3();
const hands = new Vector3();
const focus = new Vector3();

export type Whereabouts = 'island' | 'home';

/**
 * A place where the two of us walk about freely and see each other: the island,
 * and the inside of our house. Everything one does with a partner lives here.
 */
export abstract class Walkabout implements Level {
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 700);
  readonly bits = new Bits();
  me!: Person;
  you: Person | null = null;
  walker!: Walker;
  follow!: Follow;
  spots: Spot[] = [];
  /** Where the partner's name floats, in the world. */
  readonly tag = { on: false, at: new Vector3() };
  protected seats: Seat[] = [];
  protected around: Around = NOWHERE;
  protected time = 0;
  private motion = new Motion();
  private last: Wire | null = null;
  private sentAt = 0;
  private sent = '';
  private hearts = 0;
  private moved = false;
  private nudge: { at: number; do: () => void }[] = [];

  abstract readonly where: Whereabouts;

  protected constructor(
    readonly world: World,
    readonly scene: Scene,
    readonly sky: Sky,
  ) {
    scene.add(this.bits);
  }

  /** Nobody walks or jumps, and the eye does not swing round. */
  restful(dt: number) {
    const { me, you } = this.walker;
    const c = this.camera.quaternion;
    // About 0.7 radians a second, however long the picture took.
    const turned = (1 - Math.abs(c.dot(this.eye))) / Math.max(dt, 0.008) ** 2;
    this.eye.copy(c);
    return me.speed < 0.05 && me.up <= 0 && (!you || (you.speed < 0.05 && you.up <= 0)) && turned < 0.06;
  }
  private readonly eye = new Quaternion();

  /** The height one stands on, for someone who is now at this height. */
  abstract floor(x: number, z: number, y: number): number;
  /** The sound and the dust of a step. */
  protected abstract step(b: Body, force: number): void;
  /** Chooses the music of the moment. */
  protected abstract music(): void;
  /** Whether there is something in the sky to look up for. */
  protected get skyward() {
    return false;
  }
  /** Whether one may ask for the things around just now. */
  protected get busy() {
    return false;
  }
  abstract update(dt: number, time: number): void;

  /** Puts the two of us in. */
  protected people() {
    const { world } = this;
    this.walker.tell = (n) => this.news(n);
    this.me = world.person(world.looks.me, 0);
    this.scene.add(this.me.root);
    this.me.onStep = (_s, f) => this.step(this.walker.me, f);
    if (!world.looks.you) return;
    this.you = world.person(world.looks.you, 1);
    this.you.root.visible = false;
    this.scene.add(this.you.root);
    this.you.onStep = (_s, f) => this.walker.you && this.step(this.walker.you, f);
  }

  // ─────────── the two of us
  partner(here: boolean) {
    if (!here) this.away();
  }
  /** My partner is not in this place (any more). */
  private away() {
    this.walker.you = null;
    this.motion.clear();
    this.last = null;
    this.sent = '';
    if (this.you) this.you.root.visible = false;
  }
  /** Returns whether the news was for the two of us. */
  protected meet(p: Packet): boolean {
    if (p.k === 'at') {
      const w = readWire(p);
      if (!w) return true;
      const there: Whereabouts = p.r === 1 ? 'home' : 'island';
      const elsewhere = there === this.where ? null : there;
      if (this.world.hud.getState().elsewhere !== elsewhere) this.world.hud.setState({ elsewhere });
      if (elsewhere) {
        if (this.last) this.away();
        return true;
      }
      this.last = w;
      this.motion.push({ t: w.t, x: w.x, y: w.y, z: w.z, w: w.w });
      return true;
    }
    if (p.k === 'boop') {
      this.love(this.walker.me, 5);
      return true;
    }
    return false;
  }

  private news(n: Parameters<Walker['tell']>[0]) {
    const { sound } = this.world;
    const { me, you } = this.walker;
    const mid = you ? { x: (me.x + you.x) / 2, y: me.y + 1.25, z: (me.z + you.z) / 2 } : { x: me.x, y: me.y + 1.25, z: me.z };
    if (n === 'jump') sound.play('jump', { gain: 0.35 });
    else if (n === 'land') {
      sound.play('land', { gain: 0.5 });
      this.bits.burst({ kind: 'dust', at: { x: me.x, y: me.y + 0.06, z: me.z }, n: 6, spread: 0.18 });
    } else if (n === 'hug') {
      sound.play('hug', { gain: 0.7, delay: 0.35 });
      sound.play('heart', { gain: 0.5, delay: 1.2 });
      this.later(0.6, () => this.bits.burst({ kind: 'heart', at: mid, n: 14, spread: 0.3 }));
      navigator.vibrate?.([30, 60, 30]);
    } else if (n === 'kiss') {
      sound.play('kiss', { gain: 0.8, delay: 0.95 });
      this.later(1, () => this.bits.burst({ kind: 'heart', at: mid, n: 12, spread: 0.18 }));
      navigator.vibrate?.(40);
    } else if (n === 'blow') this.blown(me);
    else if (n === 'hands') sound.play('ok', { gain: 0.35 });
    if (n === 'slow' || n === 'apart') this.music();
  }
  /** A kiss flies from the hand. */
  private blown(b: Body) {
    this.later(0.95, () => {
      this.world.sound.play('kiss', { gain: 0.6, at: { x: b.x, y: b.y + 1.2, z: b.z } });
      const at = { x: b.x + Math.sin(b.yaw) * 0.45, y: b.y + 1.22, z: b.z + Math.cos(b.yaw) * 0.45 };
      this.bits.burst({ kind: 'heart', at, n: 6, spread: 0.06, speed: 0.35, up: 0.5 });
    });
  }
  love(b: Body, n = 6) {
    this.bits.burst({ kind: 'heart', at: { x: b.x, y: b.y + 1.55, z: b.z }, n, spread: 0.16 });
  }
  later(seconds: number, f: () => void) {
    this.nudge.push({ at: this.time + seconds, do: f });
  }

  // ─────────── what the buttons do
  act(a: Act) {
    this.walker.act(a);
    this.music();
  }
  ask(w: Want) {
    const { you, me } = this.walker;
    // A kiss for someone far away flies.
    if (w === 'kiss' && (!you || dist(me, you) > 2.6)) return this.act('blow');
    this.walker.ask(w);
  }
  hand() {
    this.walker.me.hand = !this.walker.me.hand;
  }
  sit(id: string) {
    const s = this.seats.find((x) => x.id === id);
    if (s) this.walker.sit(s);
  }
  /** Fast travel: a step through the clouds. */
  go(p: Point & { yaw?: number; y?: number }) {
    const { post } = this.world.engine;
    post.fade = 1;
    this.walker.arrive({ ...p, yaw: p.yaw ?? 0 });
    this.follow.yaw = p.yaw ?? this.follow.yaw;
    this.follow.jump();
    this.later(0.05, () => this.unveil());
  }
  private unveil() {
    const { post } = this.world.engine;
    const go = () => {
      post.fade = Math.max(0, post.fade - 0.06);
      if (post.fade > 0) this.later(0.016, go);
    };
    go();
  }

  // ─────────── every picture, in this order
  /** What was put off until now. */
  protected due(time: number) {
    this.time = time;
    if (!this.nudge.length) return;
    const due = this.nudge.filter((n) => n.at <= time);
    if (!due.length) return;
    this.nudge = this.nudge.filter((n) => n.at > time);
    for (const n of due) n.do();
  }
  /** The stick and the touches; nothing when a game has taken over. */
  protected steer(walks: boolean) {
    const { walker, follow } = this;
    const { input } = this.world;
    walker.way = walks ? input.way : { x: 0, y: 0 };
    walker.slow = input.slow;
    walker.view = follow.yaw;
    if (!walks) return;
    if (input.hit('jump')) walker.jump();
    if (input.tap) this.tapped(input.tap);
  }
  /** My partner, a moment ago. */
  protected follows(dt: number) {
    const { world, walker, you } = this;
    const { link } = world;
    if (!link.here || !this.last || !you) return;
    const at = this.motion.at(link.now() - (link.direct ? 0.12 : 0.38), dt);
    const w = this.last;
    const b = (walker.you ??= body(at.x, at.z, at.w, at.y));
    const floor = this.floor(at.x, at.z, at.y);
    Object.assign(b, { x: at.x, z: at.z, yaw: at.w, y: floor, up: w.u ? Math.max(0, at.y - floor) : 0, speed: this.motion.speed, hand: !!w.h, seat: w.s, want: w.q });
    if (b.act !== w.a) {
      b.act = w.a;
      b.since = 0;
      if (w.a === 'blow') this.blown(b);
      if (w.a === 'wave') world.sound.play('pop', { gain: 0.4 });
      this.music();
    }
    b.since += dt;
    if (!you.root.visible) {
      you.root.visible = true;
      this.bits.burst({ kind: 'star', at: { x: b.x, y: b.y + 0.9, z: b.z }, n: 22, spread: 0.4 });
    }
  }
  /** What the other phone needs to know. */
  protected tell(dt: number) {
    const { link } = this.world;
    this.sentAt += dt;
    if (!link.here || this.sentAt <= (link.direct ? 0.05 : 0.15)) return;
    const w = { ...toWire(this.walker.me, link.now()), ...(this.where === 'home' ? { r: 1 } : null) };
    const { t, ...rest } = w;
    void t;
    const key = JSON.stringify(rest);
    if (key === this.sent && this.sentAt <= 1) return;
    // After a pause, one more mark at the old place: otherwise the playback would start too early.
    if (this.sentAt > 0.5 && key !== this.sent && this.sent) link.fast({ k: 'at', ...(JSON.parse(this.sent) as object), t: link.now() - 0.05 } as Packet);
    link.fast({ k: 'at', ...w });
    this.sent = key;
    this.sentAt = 0;
  }

  /** Something that moves with the one who sits on it. */
  protected ride(_at: Vector3, _seat: string): void {}

  /** Bodies into their places and poses. */
  protected place(dt: number) {
    const { walker, me, you, world } = this;
    const { leads } = world.link;
    const put = (p: Person, b: Body, mine: boolean) => {
      p.root.position.set(b.x, b.y + b.up, b.z);
      p.root.rotation.y = b.yaw;
      const seat = b.seat ? this.seats.find((s) => s.id === b.seat) : null;
      if (seat) {
        p.root.position.set(seat.x, this.floor(seat.x, seat.z, b.y) + (seat.lie ? seat.h : 0), seat.z);
        p.root.rotation.y = seat.yaw;
        this.ride(p.root.position, seat.id);
      }
      const { pair } = walker;
      const beat = world.sound.rhythm()?.beat;
      const over = mine === leads;
      let move: MoveName | null = b.act;
      const ctx: Parameters<Person['act']>[1] = { over, beat, seat: seat?.h };
      if (pair && (mine || you)) move = pair;
      else if (seat?.lie) move = 'lie';
      else if (seat)
        move = b.act === 'warm' || b.act === 'guitar' ? b.act : b.act === 'wave' || b.act === 'clap' || b.act === 'laugh' || b.act === 'blow' ? b.act : seat.id.startsWith('log') ? 'warm' : 'sit';
      else if (b.want === 'hug') move = 'open';
      else if (b.want === 'kiss') move = 'shy';
      else if (b.want === 'slow') {
        move = 'point';
        ctx.at = [-0.06, 1.0, 0.5];
      }
      p.act(move, ctx);
    };
    put(me, walker.me, true);
    if (you && walker.you) {
      put(you, walker.you, false);
      // In each other's arms, no gap from the line between two phones.
      if (walker.pair) {
        const k = clamp((walker.pairFor - 0.15) / 0.5, 0, 1);
        const gap = Math.max(0.1, dist(walker.me, walker.you));
        const want = { hug: 0.5, kiss: 0.6, slow: 0.56 }[walker.pair];
        const g = gap + (want - gap) * k;
        const a = Math.atan2(walker.you.x - walker.me.x, walker.you.z - walker.me.z);
        you.root.position.set(walker.me.x + Math.sin(a) * g, walker.you.y, walker.me.z + Math.cos(a) * g);
        you.root.rotation.y = a + Math.PI;
        me.root.rotation.y += angleDelta(me.root.rotation.y, a) * k;
        if (walker.pair === 'slow') {
          // Turning slowly on the spot.
          const turn = walker.pairFor * 0.35;
          const mx = (me.root.position.x + you.root.position.x) / 2;
          const mz = (me.root.position.z + you.root.position.z) / 2;
          for (const p of [me, you]) {
            const dx = p.root.position.x - mx;
            const dz = p.root.position.z - mz;
            p.root.position.x = mx + dx * Math.cos(turn) + dz * Math.sin(turn);
            p.root.position.z = mz - dx * Math.sin(turn) + dz * Math.cos(turn);
            p.root.rotation.y += turn;
          }
        }
      }
    }
    // Hands meet between us, a little lower than the elbows.
    let mine: 'L' | 'R' | null = null;
    let theirs: 'L' | 'R' | null = null;
    if (walker.holding && you && walker.you) {
      const [a, b] = [me.root.position, you.root.position];
      hands.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.7, (a.z + b.z) / 2);
      const right = (p: Person, o: Vector3) => -(o.x - p.root.position.x) * Math.cos(p.root.rotation.y) + (o.z - p.root.position.z) * Math.sin(p.root.rotation.y) > 0;
      if (a.distanceTo(b) < 1.5) {
        mine = right(me, b) ? 'R' : 'L';
        theirs = right(you, a) ? 'R' : 'L';
      }
    }
    const near = you && walker.you ? dist(walker.me, walker.you) + Math.abs(walker.me.y - walker.you.y) : Infinity;
    const face = (p: Person) => v2.set(p.root.position.x, p.root.position.y + 1.38, p.root.position.z);
    const steady = (b: Body, p: Person) => !walker.pair && !b.act && near < 5 && b.speed < 1.8 && p.root.visible;
    const feel = (p: Person, b: Body, o: Person | null, side: 'L' | 'R' | null) =>
      p.update(dt, {
        speed: b.speed,
        up: b.up > 0.02,
        ground: b.seat ? undefined : (x, z) => this.floor(x, z, b.y),
        look: o && steady(b, o) ? face(o) : null,
        hold: side ? { side, at: hands } : null,
      });
    feel(me, walker.me, you, mine);
    if (you && walker.you) feel(you, walker.you, me, theirs);
    const feet = shared.uFeet.value;
    feet[0].set(walker.me.x, walker.me.y + walker.me.up, walker.me.z, 0.5);
    if (walker.you) feet[1].set(walker.you.x, walker.you.y + walker.you.up, walker.you.z, 0.5);
    else feet[1].set(0, -999, 0, 0.5);

    // Hearts now and then while we hold each other.
    if (walker.pair !== 'slow' && walker.pair !== 'hug') return;
    this.hearts -= dt;
    if (this.hearts > 0) return;
    this.hearts = 0.9 + Math.random();
    this.bits.burst({ kind: 'heart', at: { x: walker.me.x, y: walker.me.y + 1.5, z: walker.me.z }, n: 1, spread: 0.35 });
  }

  /** The camera behind me, or around the two of us when we hold each other. Returns what it looks at. */
  protected chase(dt: number, time: number) {
    const { walker, follow, world, me } = this;
    const { input } = world;
    const b = me.root.position;
    focus.set(b.x, b.y + (walker.me.seat ? 1.0 : 1.22), b.z);
    let scene: { yaw: number; pitch: number; dist: number; fov: number } | null = null;
    if (walker.you) {
      const y = this.you!.root.position;
      const d = b.distanceTo(y);
      // Close together, both belong in the picture.
      const k = 0.5 * clamp(1 - (d - 1.2) / 5, 0, 1);
      focus.lerp(v.set(y.x, y.y + 1.22, y.z), k);
      if (walker.pair && !world.setup.still) {
        const axis = Math.atan2(y.x - b.x, y.z - b.z);
        const side = angleDelta(follow.yaw, axis + Math.PI / 2);
        const flip = Math.abs(side) > Math.PI / 2 ? Math.PI : 0;
        scene = { yaw: axis + Math.PI / 2 + flip + Math.sin(time * 0.22) * 0.35, pitch: 0.07, dist: walker.pair === 'kiss' ? 1.75 : 2.5, fov: 36 };
      }
    }
    follow.update(dt, { focus, drag: input.drag, zoom: input.zoom, turn: input.way.x * Math.min(1, walker.me.speed / 3), scene, up: this.skyward ? 1 - 0.6 * Math.min(1, walker.me.speed / 2) : 0 });
    return focus;
  }

  /** A touch on the ground is a place to go to; on my partner, a wink. */
  private tapped(t: { x: number; y: number }) {
    const { camera, walker, you } = this;
    v.set(t.x, t.y, 0.5).unproject(camera).sub(camera.position).normalize();
    const o = camera.position;
    if (you && walker.you) {
      const c = v2.set(you.root.position.x, you.root.position.y + 0.8, you.root.position.z).sub(o);
      const along = c.dot(v);
      if (along > 0 && Math.sqrt(Math.max(0, c.lengthSq() - along * along)) < 0.55) {
        this.love(walker.you, 5);
        this.world.sound.play('pop', { gain: 0.5 });
        this.world.link.send({ k: 'boop' });
        return;
      }
    }
    const high = walker.me.y;
    let was = 0;
    for (let s = 1; s < 70; s += 0.2 + s * 0.01) {
      const [x, y, z] = [o.x + v.x * s, o.y + v.y * s, o.z + v.z * s];
      if (y > this.floor(x, z, high)) {
        was = s;
        continue;
      }
      const m = (was + s) / 2;
      const p = { x: o.x + v.x * m, z: o.z + v.z * m };
      if (!this.within(p)) return;
      walker.goTo(p);
      const goal = walker.target ?? p;
      this.bits.burst({ kind: 'ring', at: { x: goal.x, y: this.floor(goal.x, goal.z, high) + 0.12, z: goal.z }, size: 0.32 });
      return;
    }
  }
  /** Whether a touched place belongs to the ground at all. */
  protected within(_p: Point) {
    return true;
  }

  /** The nearest thing one can use. */
  protected spotAt(): Spot | null {
    const { me, pair } = this.walker;
    if (me.seat || pair || this.busy) return null;
    let spot: Spot | null = null;
    let near = 1;
    for (const s of this.spots) {
      if (s.y !== undefined && Math.abs(s.y - me.y) > 1) continue;
      const d = dist(s, me) / s.r;
      // Buildings come before benches.
      const k = s.kind === 'seat' ? d + 0.25 : d;
      if (d < 1 && k < near) {
        near = k;
        spot = s;
      }
    }
    return spot;
  }
  /** Tells the buttons what is around, a few times a second. */
  protected notice(pet = false) {
    const { walker, world } = this;
    const { me, you } = walker;
    const spot = this.spotAt();
    const far = you ? Math.min(99, Math.round(dist(me, you))) : 99;
    const next: Around = {
      spot,
      pet,
      seat: me.seat,
      act: me.act,
      hand: me.hand,
      holding: walker.holding,
      want: me.want,
      pair: walker.pair,
      theyWant: you && !walker.pair && you.want !== me.want ? you.want : null,
      theyReach: !!you?.hand && !me.hand && far < 5,
      far,
    };
    const l = this.around;
    if (spot && l.spot?.id !== spot.id) this.came(spot);
    if ((Object.keys(next) as (keyof Around)[]).some((k) => next[k] !== l[k])) {
      this.around = next;
      world.hud.setState({ around: next });
    }
    if (!this.moved && me.speed > 1) {
      this.moved = true;
      world.hud.setState({ moved: true });
    }
    // The name shows from a distance, or when one has just arrived.
    this.tag.on = !!you && !walker.pair && far > 3;
    if (you) this.tag.at.set(you.x, you.y + you.up + 1.78, you.z);
  }
  /** Just stepped up to something. */
  protected came(_s: Spot): void {}

  protected rest() {
    this.me?.dispose();
    this.you?.dispose();
    this.bits.dispose();
    this.sky.dispose();
  }
  abstract dispose(): void;
}
