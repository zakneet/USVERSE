import { LatheGeometry, Mesh, type MeshStandardMaterial, SphereGeometry, Vector2, Vector3 } from 'three';
import { dress } from '../engine/dress';
import { shared } from '../engine/gl';
import { surfaceMaterial } from '../engine/surfaces';
import { floorHeight } from '../island/map';
import type { Act, Body } from '../island/walk';
import type { Island } from '../levels/island';
import type { Packet } from '../net/flow';
import { Motion } from '../net/motion';
import type { Pet, PetLook } from '../people/pet';
import { type BeastMove, MOVES } from '../people/prowl';
import type { Playing } from '../audio/sound';
import { type Ball, Brain, flight, type Human, type News, type Order, ORDERS } from './brain';

const NAMES = Object.keys(MOVES) as BeastMove[];
const NEWS: readonly News[] = ['voice', 'glad', 'munch', 'splash', 'grab', 'drop', 'star', 'purr'];
/** What my hands do meanwhile. */
const HANDS: Record<Order, Act> = { call: 'clap', feed: 'stroke', wash: 'stroke', play: 'toss', stroke: 'stroke', trick: 'point' };
const v = new Vector3();
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) < 1e11;

/** Our animal on the island. One phone thinks for it, and both draw it. */
export class Companion {
  readonly pet: Pet;
  readonly brain: Brain;
  readonly at = new Vector3(0, -999, 0);
  private readonly paint: MeshStandardMaterial;
  private readonly ball: Mesh;
  private readonly bowl: Mesh;
  private readonly food: Mesh;
  private motion = new Motion(10);
  private heard: { m: BeastMove | null; b: Ball | null; o: { x: number; z: number } | null; f: boolean } | null = null;
  private sentAt = 0;
  private sent = '';
  private purr: Playing | null = null;
  private purrs = 0;
  private bowlK = 0;
  private wasHost = true;
  private time = 0;

  constructor(
    private readonly island: Island,
    look: PetLook,
    public age: number,
  ) {
    const { world, scene, walker } = island;
    this.pet = world.pet(look, 7);
    this.pet.grow(age);
    this.brain = new Brain(look.kind === 'dog');
    this.brain.tell = (n) => this.say(n, true);
    this.brain.put({ x: walker.me.x + 1, z: walker.me.z - 0.6 }, walker.me.yaw);
    this.paint = surfaceMaterial(world.engine.surfaces, {});
    this.ball = new Mesh(dress(new SphereGeometry(0.052, 18, 14), { layer: 'felt', tint: '#d9e64a', size: 0.3 }), this.paint);
    const cup = [0.0, 0.0, 0.13, 0.0, 0.14, 0.012, 0.115, 0.07, 0.1, 0.072, 0.088, 0.03, 0, 0.026];
    this.bowl = new Mesh(
      dress(
        new LatheGeometry(
          Array.from({ length: 7 }, (_, i) => new Vector2(cup[i * 2], cup[i * 2 + 1])),
          26,
        ),
        { layer: 'marble', tint: '#5f97c4', rough: 0.4, size: 0.3 },
      ),
      this.paint,
    );
    this.food = new Mesh(dress(new SphereGeometry(0.088, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.42, 1), { layer: 'cobble', tint: '#9c5f33', size: 0.35 }), this.paint);
    this.food.position.y = 0.032;
    this.bowl.add(this.food);
    for (const m of [this.ball, this.bowl]) {
      m.castShadow = true;
      m.visible = false;
      scene.add(m);
    }
    scene.add(this.pet.root);
    this.pet.onStep = (f) => world.sound.play('grass', { at: this.at, gain: 0.05 * f, reach: 3, rate: 1.7 });
    world.sound.prepare(['meow', 'bark', 'squeak', 'chop', 'drop', 'heart', 'pop', 'sparkle'], ['purr']);
  }

  private get host() {
    const { link } = this.island.world;
    return !link.here || link.leads;
  }
  private human(b: Body | null): Human | null {
    return b;
  }

  /** One of us wants something of it. */
  order(o: Order) {
    const { world, walker } = this.island;
    const { me } = walker;
    if (me.seat && o !== 'call') walker.stand();
    walker.act(null);
    if (me.up <= 0 && !walker.pair) walker.act(HANDS[o]);
    if (this.host) this.brain.order(o, me, world.link.now(), walker.land.blocks, 0);
    else world.link.send({ k: 'petdo', a: o });
  }
  hear(p: Packet) {
    const { walker, world } = this.island;
    if (p.k === 'petdo' && this.host && ORDERS.includes(p.a as Order) && walker.you) this.brain.order(p.a as Order, walker.you, world.link.now(), walker.land.blocks, 1);
    else if (p.k === 'petn' && NEWS.includes(p.n as News)) this.say(p.n as News, false);
    else if (p.k === 'pet' && num(p.t) && num(p.x) && num(p.z) && num(p.w)) {
      this.motion.push({ t: p.t, x: p.x, y: 0, z: p.z, w: p.w });
      const b = p.b as number[] | 0 | 1 | undefined;
      const o = p.o as number[] | 0 | undefined;
      const ball: Ball | null =
        b === 1
          ? { s: 'held' }
          : Array.isArray(b) && b.every(num)
            ? b.length === 5
              ? { s: 'fly', x0: b[0], z0: b[1], x1: b[2], z1: b[3], t0: b[4] }
              : b.length === 2
                ? { s: 'down', x: b[0], z: b[1] }
                : null
            : null;
      this.heard = { m: NAMES[p.m as number] ?? null, b: ball, o: Array.isArray(o) && o.length === 2 && o.every(num) ? { x: o[0], z: o[1] } : null, f: p.f === 1 };
    }
  }

  private say(n: News, tell: boolean) {
    const { world, bits } = this.island;
    const { sound } = world;
    const at = this.at;
    const cat = this.pet.look.kind === 'cat';
    const high = 1.28 - 0.28 * this.age;
    if (n === 'voice') sound.play(cat ? 'meow' : 'bark', { gain: 0.5, rate: high, at, reach: 9 });
    else if (n === 'glad') {
      bits.burst({ kind: 'heart', at: { x: at.x, y: at.y + 0.5, z: at.z }, n: 6, spread: 0.12 });
      sound.play('heart', { gain: 0.35, at, reach: 8 });
      if (Math.random() < 0.6) sound.play(cat ? 'meow' : 'bark', { gain: 0.35, rate: high * 1.12, at, reach: 9, delay: 0.3 });
    } else if (n === 'munch') sound.play('chop', { gain: 0.16, rate: 1.6 + Math.random() * 0.4, at, reach: 5 });
    else if (n === 'splash') bits.burst({ kind: 'drop', at: { x: at.x, y: at.y + 0.25, z: at.z }, n: 34, spread: 0.12, speed: 2 });
    else if (n === 'grab') sound.play('squeak', { gain: 0.35, at, reach: 8 });
    else if (n === 'drop') sound.play('drop', { gain: 0.3, at, reach: 6 });
    else if (n === 'star') {
      sound.play('sparkle', { gain: 0.35, at, reach: 8 });
      bits.burst({ kind: 'star', at: { x: at.x, y: at.y + 0.35, z: at.z }, n: 12, spread: 0.2 });
    } else if (n === 'purr') this.purrs = 4.5;
    if (tell && world.link.here) world.link.fast({ k: 'petn', n });
  }

  update(dt: number, time: number, shown: boolean) {
    const { island, brain, pet, ball, bowl } = this;
    const { world, walker } = island;
    const { link } = world;
    this.time = time;
    const host = this.host;
    if (host && !this.wasHost && this.at.y > -900) brain.put(this.at, pet.root.rotation.y);
    this.wasHost = host;
    pet.root.visible = shown;
    if (!shown) {
      ball.visible = bowl.visible = false;
      this.at.y = -999;
      shared.uFeet.value[2].set(0, -999, 0, 0.4);
      return;
    }
    let state: { m: BeastMove | null; b: Ball | null; o: { x: number; z: number } | null; f: boolean };
    let speed = 0;
    if (host || !this.heard) {
      brain.step(dt, [this.human(walker.me), this.human(walker.you)], walker.land.blocks, world.hud.getState().night);
      state = { m: brain.move, b: brain.ball, o: brain.bowl, f: brain.foam };
      speed = brain.speed;
      this.at.set(brain.x, 0, brain.z);
      pet.root.rotation.y = brain.yaw;
      if (host) this.tell(dt, state);
    } else {
      const q = this.motion.at(link.now() - (link.direct ? 0.16 : 0.42), dt);
      state = this.heard;
      speed = this.motion.speed;
      this.at.set(q.x, 0, q.z);
      pet.root.rotation.y = q.w;
    }
    this.at.y = floorHeight(this.at.x, this.at.z);
    pet.root.position.copy(this.at);
    pet.act(speed > 0.15 ? null : state.m);
    pet.context.mouth = state.b?.s === 'held';
    const { me, you } = island;
    const b = walker.me;
    v.set(b.x, b.y + (b.act === 'stroke' ? 0.9 : 1.4), b.z);
    if (walker.you && you && Math.hypot(walker.you.x - this.at.x, walker.you.z - this.at.z) < Math.hypot(b.x - this.at.x, b.z - this.at.z)) v.set(walker.you.x, walker.you.y + 1.4, walker.you.z);
    pet.update(dt, { speed, ground: floorHeight, look: state.m === 'eat' || state.m === 'sleep' || state.m === 'stalk' ? null : v });
    shared.uFeet.value[2].set(this.at.x, this.at.y, this.at.z, 0.4);
    void me;

    // What we play and feed it with.
    ball.visible = !!state.b;
    if (state.b?.s === 'fly') {
      const f = flight(state.b, link.now());
      ball.visible = !f.away;
      ball.position.set(f.x, floorHeight(f.x, f.z) + 0.05 + f.up, f.z);
      ball.rotation.x += dt * 14;
    } else if (state.b?.s === 'held') pet.mouth.getWorldPosition(ball.position);
    else if (state.b) ball.position.set(state.b.x, floorHeight(state.b.x, state.b.z) + 0.05, state.b.z);
    this.bowlK += ((state.o ? 1 : 0) - this.bowlK) * (1 - Math.exp(-dt * 9));
    bowl.visible = this.bowlK > 0.02;
    if (state.o) bowl.position.set(state.o.x, floorHeight(state.o.x, state.o.z), state.o.z);
    bowl.scale.setScalar(Math.max(0.01, this.bowlK));
    if (state.m === 'eat' && state.o) this.food.scale.setScalar(Math.max(0.2, this.food.scale.x - dt * 0.15));
    else if (!state.o) this.food.scale.setScalar(1);
    if (state.f && Math.random() < dt * 40)
      island.bits.burst({
        kind: 'dust',
        at: { x: this.at.x, y: this.at.y + 0.28 * pet.root.scale.x, z: this.at.z },
        n: 2,
        spread: 0.16,
        speed: 0.25,
        up: 0.25,
        size: 0.075,
        life: 1.1,
        gravity: -0.1,
        color: [1.5, 1.6, 1.8],
      });

    this.purrs = Math.max(0, this.purrs - dt);
    const loud = this.pet.look.kind === 'cat' && (this.purrs > 0 || state.m === 'sleep') ? (this.purrs > 0 ? 0.5 : 0.14) : 0;
    if (loud && !this.purr) this.purr = world.sound.loop('purr', { gain: 0, at: this.at });
    this.purr?.set({ gain: loud, at: this.at });
  }

  private tell(dt: number, s: { m: BeastMove | null; b: Ball | null; o: { x: number; z: number } | null; f: boolean }) {
    const { link } = this.island.world;
    this.sentAt += dt;
    if (!link.here || this.sentAt < (link.direct ? 0.08 : 0.2)) return;
    const { x, z, yaw } = this.brain;
    const r = (n: number) => Math.round(n * 100) / 100;
    const { b } = s;
    const body = {
      x: r(x),
      z: r(z),
      w: r(yaw),
      m: s.m ? NAMES.indexOf(s.m) : -1,
      b: !b ? 0 : b.s === 'held' ? 1 : b.s === 'down' ? [r(b.x), r(b.z)] : [r(b.x0), r(b.z0), r(b.x1), r(b.z1), r(b.t0)],
      o: s.o ? [r(s.o.x), r(s.o.z)] : 0,
      f: s.f ? 1 : 0,
    };
    const key = JSON.stringify(body);
    if (key === this.sent && this.sentAt < 1) return;
    this.sent = key;
    this.sentAt = 0;
    link.fast({ k: 'pet', t: Math.round(link.now() * 1000) / 1000, ...body });
  }
  /** My partner's phone is gone, or has just come. */
  partner(here: boolean) {
    if (here) this.sent = '';
    else {
      this.heard = null;
      this.motion.clear();
    }
  }

  dispose() {
    const { scene } = this.island;
    scene.remove(this.pet.root, this.ball, this.bowl);
    for (const m of [this.ball, this.bowl, this.food]) m.geometry.dispose();
    this.paint.dispose();
    this.pet.dispose();
    this.purr?.stop();
    shared.uFeet.value[2].set(0, -999, 0, 0.4);
  }
}
