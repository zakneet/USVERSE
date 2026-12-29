import { type BufferGeometry, Color, Group, Mesh, type MeshBasicMaterial, type MeshStandardMaterial, Vector3 } from 'three';
import { Bits } from '../engine/bits';
import { surfaceMaterial } from '../engine/surfaces';
import type { Air, Session } from '../hud';
import { clamp, floorHeight } from '../island/map';
import type { Lamp } from '../island/scenery';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import { CHAIN, COMET, FALL, gain, heightOf, keepBest, makeShower, reach, REST, SECONDS, type Star, type StarKind, starsFor, times, waited } from './rules';
import { beam, COLORS, light, shine } from './shapes';

export type StarsHud = {
  count: number;
  duo: boolean;
  left: number;
  score: number;
  chain: number;
  times: number;
  fast: boolean;
  flash: { id: number; kind: StarKind; n: number; flight: boolean; mine: boolean } | null;
  over: { stars: number; score: number; caught: number; flight: number; hearts: number; chain: number; best: number; record: boolean } | null;
};
type Shown = { star: Star; body: Mesh; glow: Mesh<BufferGeometry, MeshBasicMaterial>; seen: boolean; landed: boolean };
const c = new Color();

/** Under a clear night, stars rain on the meadow. */
export class StarsMode implements Mode {
  readonly stars: Star[];
  private readonly root = new Group();
  private readonly bits = new Bits(900);
  private readonly paint: MeshStandardMaterial;
  private readonly shapes: Record<StarKind, BufferGeometry>;
  private readonly shown = new Map<number, Shown>();
  private readonly got = new Map<number, number>();
  private readonly lamps: Lamp[] = [];
  private readonly air: Air;
  private readonly duo: boolean;
  private together: boolean;
  private score = 0;
  private chain = 0;
  private longest = 0;
  private flights = 0;
  private hearts = 0;
  private last = -9;
  private fastTill = -9;
  private flash: StarsHud['flash'] = null;
  private flashes = 0;
  private count = 4;
  private ended = -1;
  private over: StarsHud['over'] = null;
  private key = '';
  private ticked = 99;

  constructor(
    private readonly island: Island,
    session: Session,
  ) {
    const { world, scene, land } = island;
    this.duo = this.together = session.duo && !!world.looks.you;
    this.stars = makeShower(session.seed, this.duo, island.walker.land.blocks);
    this.paint = surfaceMaterial(world.engine.surfaces, {});
    this.shapes = { star: shine('star'), gold: shine('gold'), heart: shine('heart'), comet: shine('comet') };
    scene.add(this.root);
    this.root.add(this.bits);
    for (let i = 0; i < 4; i++) this.lamps.push({ at: new Vector3(0, -999, 0), color: [1, 1, 1], reach: 5.5, power: 0 });
    land.extra.push(...this.lamps);
    this.air = world.hud.getState().air;
    island.setAir({ ...this.air, sky: 'night', weather: 'clear' }, false);
    island.arrive();
    island.follow.want = 6.6;
    island.follow.rest = 0.46;
    island.follow.pitch = 0.46;
    world.sound.prepare(['star', 'sparkle', 'pop', 'heart', 'tick', 'go', 'solved', 'applause', 'boost', 'gong', 'kiss']);
    world.sound.score('dance');
  }
  get walks() {
    return this.count === 0 && this.ended < 0;
  }
  private t() {
    const { match, link } = this.island.world;
    return match.startAt === null ? -99 : link.now() - match.startAt;
  }

  hear(p: Packet) {
    if (p.k !== 'grab' || typeof p.i !== 'number' || typeof p.p !== 'number') return;
    const s = this.stars[p.i];
    if (s) this.take(s, clamp(Math.round(p.p), 0, 80), p.f === true, false);
  }
  here(on: boolean) {
    if (!on) this.together = false;
  }

  /** One of us has it. When both think so, the smaller gain counts, on both phones. */
  private take(s: Star, points: number, flight: boolean, mine: boolean) {
    const old = this.got.get(s.i);
    if (old !== undefined) {
      const p = Math.min(old, points);
      this.score += p - old;
      this.got.set(s.i, p);
      return;
    }
    const { sound } = this.island.world;
    const t = this.t();
    this.got.set(s.i, points);
    this.score += points;
    this.chain++;
    this.longest = Math.max(this.longest, this.chain);
    this.last = t;
    if (flight) this.flights++;
    if (s.kind === 'heart') this.hearts++;
    const y = floorHeight(s.x, s.z) + 1;
    const at = { x: s.x, y, z: s.z };
    c.set(COLORS[s.kind]);
    const color = [c.r * 5, c.g * 5, c.b * 5] as const;
    if (s.kind === 'heart') {
      this.bits.burst({ kind: 'heart', at, n: 26, spread: 0.4, speed: 1.6, size: 0.12 });
      sound.play('kiss', { gain: 0.6 });
      sound.play('heart', { gain: 0.6, delay: 0.25 });
    } else this.bits.burst({ kind: 'star', at, n: flight ? 26 : 14, spread: 0.25, speed: flight ? 3 : 1.8, color });
    const up = Math.min(10, this.chain - 1);
    sound.play(s.kind === 'star' ? 'pop' : 'sparkle', { gain: mine ? 0.6 : 0.35, rate: 2 ** (up / 12), ...(mine ? {} : { at }) });
    if (mine) {
      navigator.vibrate?.(flight ? [16, 20, 30] : 16);
      if (s.kind === 'comet') {
        this.fastTill = t + COMET;
        sound.play('boost', { gain: 0.4 });
      }
    }
    this.flash = { id: ++this.flashes, kind: s.kind, n: points, flight, mine };
  }

  /** For trying things out: runs to the next star by itself. */
  auto = false;
  private hunter(t: number) {
    const { me } = this.island.walker;
    let goal: Star | null = null;
    let near = Infinity;
    for (const s of this.stars) {
      if (this.got.has(s.i) || s.kind === 'heart' || heightOf(s, t) === null) continue;
      const d = Math.hypot(s.x - me.x, s.z - me.z);
      const late = s.at + FALL + REST[s.kind] - t - d / 4.4;
      if (late < 0) continue;
      const cost = Math.max(d / 4.4, s.at + FALL - t) - s.kind.length * 0.05;
      if (cost < near) [near, goal] = [cost, s];
    }
    if (goal) this.island.walker.goTo(goal);
  }

  update(dt: number, time: number) {
    const { world, walker } = this.island;
    const { sound } = world;
    const t = this.t();
    if (this.count > 0) {
      const n = t < -90 ? 4 : clamp(Math.ceil(-t), 0, 4);
      if (n !== this.count) {
        if (n > 0 && n < 4) sound.play('tick', { gain: 0.5 });
        if (n === 0) sound.play('go', { gain: 0.6 });
        this.count = n;
      }
    }
    if (this.count > 0 || this.ended >= 0) this.stand(dt);
    if (t >= 0 && this.ended < 0) {
      if (this.auto) this.hunter(t);
      const me = walker.me;
      const other = this.together && walker.you ? walker.you : null;
      for (const s of this.stars) {
        if (this.got.has(s.i) || s.at > t) continue;
        // Of a heart, one of us decides for both.
        if (s.kind === 'heart' && !world.link.leads) continue;
        const hit = reach(s, t, me, other);
        if (!hit) continue;
        const p = gain(s.kind, hit.flight, this.chain);
        if (this.together) world.link.send({ k: 'grab', i: s.i, p, f: hit.flight });
        this.take(s, p, hit.flight, true);
      }
      if (this.chain && t - this.last > CHAIN) this.chain = 0;
      const left = Math.ceil(SECONDS - t);
      if (left < this.ticked && left <= 5 && left > 0) sound.play('tick', { gain: 0.5, rate: 1 + (5 - left) * 0.05 });
      this.ticked = left;
      if (t >= SECONDS) this.end();
    }
    walker.boost = t < this.fastTill && this.ended < 0 ? 1.42 : 1;
    if (walker.boost > 1 && walker.me.speed > 2) {
      c.set(COLORS.comet);
      this.bits.burst({
        kind: 'spark',
        at: { x: walker.me.x, y: walker.me.y + 0.25, z: walker.me.z },
        n: 2,
        spread: 0.18,
        speed: 0.4,
        up: 0.3,
        life: 0.6,
        size: 0.05,
        color: [c.r * 5, c.g * 5, c.b * 5],
      });
    }
    this.draw(dt, t, time);
    this.bits.update(dt);
    this.show(t);
  }
  /** Before and after, we stand and look on. */
  private stand(dt: number) {
    const { me, you, walker } = this.island;
    const cheer = this.ended >= 0 && this.t() - this.ended < 3.4;
    for (const [p, b] of [
      [me, walker.me],
      [you, walker.you],
    ] as const) {
      if (!p || !b) continue;
      p.root.position.set(b.x, b.y, b.z);
      p.root.rotation.y = b.yaw;
      p.act(cheer ? 'cheer' : null);
      p.update(dt, { speed: 0, up: false, ground: floorHeight, look: null, hold: null });
    }
  }
  private end() {
    this.ended = this.t();
    const { sound } = this.island.world;
    this.island.walker.me.speed = 0;
    const kept = keepBest(this.score, this.duo);
    this.over = { stars: starsFor(this.score, this.duo), score: this.score, caught: this.got.size, flight: this.flights, hearts: this.hearts, chain: this.longest, ...kept };
    sound.play('solved', { gain: 0.6 });
    sound.play('applause', { gain: 0.4 });
    const { me } = this.island.walker;
    this.bits.burst({ kind: 'confetti', at: { x: me.x, y: me.y + 2.4, z: me.z }, n: 80, spread: 1.4, size: 0.09, speed: 3, life: 3.2 });
  }

  private draw(dt: number, t: number, time: number) {
    const near: { d: number; s: Shown; y: number }[] = [];
    const cam = this.island.camera.position;
    for (const s of this.stars) {
      const h = this.got.has(s.i) || this.ended >= 0 ? null : heightOf(s, t);
      let o = this.shown.get(s.i);
      if (h === null) {
        if (o) this.drop(o);
        continue;
      }
      if (!o) {
        const body = new Mesh(this.shapes[s.kind], this.paint);
        const glow = new Mesh(beam(s, COLORS[s.kind], s.kind === 'heart' ? 1.7 : 1.05, 7), light(0));
        glow.position.set(s.x, floorHeight(s.x, s.z), s.z);
        glow.renderOrder = 4;
        this.root.add(body, glow);
        o = { star: s, body, glow, seen: true, landed: false };
        this.shown.set(s.i, o);
        this.island.world.sound.play('star', { gain: 0.32, at: { x: s.x, y: 6, z: s.z }, reach: 9, rate: s.kind === 'gold' ? 1.2 : s.kind === 'heart' ? 0.8 : 1 });
      }
      const y0 = floorHeight(s.x, s.z);
      const rest = waited(s, t);
      const slant = h * 0.42;
      const float = rest > 0 ? 0.85 + Math.sin(time * 2.4 + s.i) * 0.09 : 0.85;
      o.body.position.set(s.x + slant * Math.sin(s.i * 2.1), y0 + h + float, s.z + slant * Math.cos(s.i * 2.1));
      o.body.rotation.set(rest > 0 ? 0 : time * 3 + s.i, time * (rest > 0 ? 1.7 : 5) + s.i, 0);
      const going = rest > 0 ? clamp((REST[s.kind] - rest) / 1.3, 0, 1) : 1;
      const blink = going < 1 ? 0.55 + 0.45 * Math.sin(time * 22) : 1;
      o.body.scale.setScalar((s.kind === 'heart' ? 1.5 : s.kind === 'gold' ? 1.25 : 1) * (0.55 + 0.45 * going) * (going < 1 && blink < 0.4 ? 0.8 : 1));
      const age = t - s.at;
      o.glow.material.opacity = clamp(age / 0.5, 0, 1) * (rest > 0 ? 0.55 * going : 0.5 + 0.35 * Math.sin(time * (6 + age * 3))) * blink;
      if (rest < 0) {
        c.set(COLORS[s.kind]);
        this.bits.burst({ kind: 'spark', at: o.body.position, n: 3, spread: 0.1, speed: 0.5, up: 0.2, life: 0.75, gravity: 0.2, size: 0.085, color: [c.r * 4, c.g * 4, c.b * 4] });
      } else if (!o.landed) {
        o.landed = true;
        this.bits.burst({ kind: 'ring', at: { x: s.x, y: y0 + 0.12, z: s.z }, size: 0.7 });
        this.island.world.sound.play('land', { gain: 0.2, at: { x: s.x, y: y0, z: s.z }, reach: 5, rate: 1.5 });
      }
      near.push({ d: o.body.position.distanceToSquared(cam) + h * h * 4, s: o, y: o.body.position.y });
    }
    // Four of them light up the meadow.
    near.sort((a, b) => a.d - b.d);
    this.lamps.forEach((l, i) => {
      const n = near[i];
      l.power += ((n ? 1.25 : 0) - l.power) * (1 - Math.exp(-dt * 8));
      if (!n) return;
      l.at.copy(n.s.body.position);
      l.at.y += 0.3;
      c.set(COLORS[n.s.star.kind]);
      l.color = [c.r, c.g, c.b];
    });
  }
  private drop(o: Shown) {
    this.root.remove(o.body, o.glow);
    o.glow.geometry.dispose();
    o.glow.material.dispose();
    this.shown.delete(o.star.i);
  }

  private show(t: number) {
    const next: StarsHud = {
      count: this.count,
      duo: this.duo,
      left: clamp(Math.ceil(SECONDS - Math.max(0, t)), 0, SECONDS),
      score: this.score,
      chain: this.chain,
      times: times(this.chain),
      fast: t < this.fastTill,
      flash: this.flash,
      over: this.over && t - this.ended > 1.6 ? this.over : null,
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.island.world.hud.setState({ game: next });
  }

  dispose() {
    const { island } = this;
    for (const o of [...this.shown.values()]) this.drop(o);
    const { extra } = island.land;
    for (const l of this.lamps) extra.splice(extra.indexOf(l), 1);
    island.scene.remove(this.root);
    this.bits.dispose();
    this.paint.dispose();
    for (const g of Object.values(this.shapes)) g.dispose();
    island.walker.boost = 1;
    island.follow.want = 4.9;
    island.follow.rest = 0.2;
    island.follow.pitch = 0.2;
    island.me.act(null);
    island.you?.act(null);
    island.setAir(this.air, false);
  }
}
