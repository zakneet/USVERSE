import { Group, Mesh, type MeshStandardMaterial, type PerspectiveCamera, SphereGeometry, Vector3 } from 'three';
import { dress } from '../engine/dress';
import { models } from '../engine/models';
import { surfaceMaterial } from '../engine/surfaces';
import type { Session } from '../hud';
import { clamp, dist, floorHeight, PLAZA, type Point, settle, smooth } from '../island/map';
import type { Lamp } from '../island/scenery';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import { beam, light } from '../stars/shapes';
import { GIFTS, heat, HIDE, keepBest, NOTE_MAX, pulse, REACH, SEEK, spotFor, starsFor, warmth, type Warmth, winner } from './rules';

export type HuntHud = {
  count: number;
  duo: boolean;
  phase: 'wait' | 'hide' | 'seek' | 'show' | 'over';
  /** What I do in this round. */
  role: 'hide' | 'seek';
  r: number;
  rounds: number;
  left: number;
  warm: Warmth;
  /** Metres from the seeker to the gift, for the one who hid it. */
  far: number;
  digging: boolean;
  /** How warm the last hole was. */
  hole: { id: number; warm: Warmth } | null;
  found: boolean;
  took: number;
  note: string;
  mine: number | null;
  theirs: number | null;
  over: { who: 'me' | 'you' | 'both' | 'solo'; stars: number | null; total: number; best: number; record: boolean } | null;
};
const v = new Vector3();
const DIG = 1.45;

export class HuntMode implements Mode {
  private readonly root = new Group();
  private readonly gift: Mesh;
  private readonly paint: MeshStandardMaterial;
  private readonly mark: Mesh;
  private readonly lamp: Lamp = { at: new Vector3(0, -999, 0), color: [1, 0.75, 0.4], reach: 6, power: 0 };
  private readonly duo: boolean;
  private phase: HuntHud['phase'] = 'wait';
  private r = 0;
  private at = 0;
  private spot: Point | null = null;
  private note = '';
  private dug: { at: number; x: number; z: number; mine: boolean } | null = null;
  private hole: HuntHud['hole'] = null;
  private holes = 0;
  private result: { took: number | null; next: number } | null = null;
  private times: { me: number | null; you: number | null } = { me: null, you: null };
  private total = 0;
  private count = 4;
  private beatAt = 0;
  private up = 0;
  private over: HuntHud['over'] = null;
  private overAt = 0;
  private key = '';
  private time = 0;
  private ticked = 99;
  private burying = false;

  static async load(island: Island, s: Session) {
    const set = await models('race', island.world.engine.quality.detail);
    const mode = new HuntMode(island, s, set.get('gift').solid!);
    await island.world.engine.warm(island);
    return mode;
  }
  private constructor(
    private readonly island: Island,
    private readonly session: Session,
    gift: Mesh['geometry'],
  ) {
    const { world, scene, land } = island;
    this.duo = session.duo && !!world.looks.you;
    this.paint = surfaceMaterial(world.engine.surfaces, {});
    this.gift = new Mesh(gift, this.paint);
    gift.computeBoundingSphere();
    this.gift.scale.setScalar(0.42 / (gift.boundingSphere?.radius ?? 0.5));
    this.gift.castShadow = true;
    this.gift.visible = false;
    this.mark = new Mesh(beam({ x: 0, z: 0 }, '#ffb648', 0.8, 5), light(0.8));
    this.mark.visible = false;
    this.root.add(this.gift, this.mark);
    scene.add(this.root);
    land.extra.push(this.lamp);
    island.arrive();
    world.sound.prepare(['shovel', 'tick', 'go', 'no', 'ok', 'solved', 'applause', 'gong', 'sparkle', 'heart', 'pop', 'ding', 'drumroll', 'giggle', 'land']);
    world.sound.score('tower');
  }
  /** Who hides first is up to the seed; then we change. */
  private get role(): 'hide' | 'seek' {
    if (!this.duo) return 'seek';
    const first = ((this.session.seed & 1) === 0) === this.island.world.link.leads;
    return first === (this.r % 2 === 0) ? 'hide' : 'seek';
  }
  private get rounds() {
    return this.duo ? 2 : GIFTS;
  }
  get walks() {
    return this.phase === 'seek' || (this.phase === 'hide' && this.role === 'hide') || (this.phase === 'show' && this.time - this.up > 2.5);
  }
  private now() {
    return this.island.world.link.now();
  }
  /** Metres from the seeker to the gift. */
  private distance() {
    const { me, you } = this.island.walker;
    const s = this.role === 'seek' ? me : you;
    return this.spot && s ? dist(s, this.spot) : 99;
  }
  warmNow() {
    return this.phase === 'seek' && this.role === 'seek' ? heat(this.distance()) : 0;
  }

  // ─────────── what the buttons do
  /** Buries the gift where I stand, with a little note. */
  bury(note: string) {
    if (this.phase !== 'hide' || this.role !== 'hide' || this.burying) return;
    this.burying = true;
    const { walker, world } = this.island;
    const p = settle({ x: walker.me.x + Math.sin(walker.me.yaw) * 0.55, z: walker.me.z + Math.cos(walker.me.yaw) * 0.55 }, walker.land.blocks);
    const said = note.trim().slice(0, NOTE_MAX);
    walker.act('dig');
    this.dug = { at: this.time, ...p, mine: true };
    world.sound.play('shovel', { gain: 0.6 });
    world.sound.play('shovel', { gain: 0.6, delay: 0.74 });
    const at = this.now() + DIG + 0.4;
    world.link.send({ k: 'bury', r: this.r, x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100, n: said, at });
    this.hidden(p, said, at);
  }
  private hidden(p: Point, note: string, at: number) {
    this.spot = p;
    this.note = note;
    this.at = at;
  }
  dig() {
    if (this.phase !== 'seek' || this.role !== 'seek' || this.dug || !this.spot) return;
    const { walker, world } = this.island;
    if (walker.me.up > 0) return;
    if (walker.me.seat) walker.stand();
    walker.act('dig');
    const p = { x: walker.me.x + Math.sin(walker.me.yaw) * 0.5, z: walker.me.z + Math.cos(walker.me.yaw) * 0.5 };
    this.dug = { at: this.time, ...p, mine: true };
    world.sound.play('shovel', { gain: 0.6 });
    world.sound.play('shovel', { gain: 0.6, delay: 0.74 });
    if (this.duo) world.link.send({ k: 'dig', r: this.r, x: p.x, z: p.z });
  }
  /** The shovel is down: is it here? */
  private look() {
    const d = this.dug!;
    this.dug = null;
    this.mound(d);
    if (this.phase !== 'seek' || this.role !== 'seek' || !this.spot) return;
    const { me } = this.island.walker;
    const far = Math.min(dist(d, this.spot), dist(me, this.spot));
    if (far <= REACH) {
      this.settle(Math.max(0.1, this.now() - this.at));
      return;
    }
    this.hole = { id: ++this.holes, warm: warmth(far) };
    this.island.world.sound.play('no', { gain: 0.35 });
    navigator.vibrate?.(30);
  }
  private settle(took: number | null) {
    const next = this.now() + (this.duo ? 7 : 3.2);
    if (this.duo) this.island.world.link.send({ k: 'dug', r: this.r, t: took, next });
    this.told(took, next);
  }
  private told(took: number | null, next: number) {
    if (this.phase !== 'seek') return;
    this.phase = 'show';
    this.result = { took, next };
    this.up = this.time;
    const time = took ?? SEEK;
    if (this.role === 'seek') this.times.me = time;
    else this.times.you = time;
    this.total += time;
    const { sound } = this.island.world;
    const s = this.spot!;
    const y = floorHeight(s.x, s.z);
    this.gift.position.set(s.x, y, s.z);
    this.gift.visible = true;
    if (took !== null) {
      sound.play('solved', { gain: 0.6 });
      sound.play('sparkle', { gain: 0.6, delay: 0.3 });
      this.island.bits.burst({ kind: 'star', at: { x: s.x, y: y + 0.6, z: s.z }, n: 34, spread: 0.4, speed: 3 });
      this.island.bits.burst({ kind: 'confetti', at: { x: s.x, y: y + 1.2, z: s.z }, n: 60, spread: 0.5, size: 0.08, speed: 3.4, life: 3 });
      navigator.vibrate?.([30, 40, 90]);
      if (this.role === 'seek') this.island.walker.act('cheer');
    } else {
      sound.play('gong', { gain: 0.4 });
      if (this.role === 'hide') this.island.walker.act('laugh');
    }
  }
  /** Loose earth where someone dug. */
  private mound(p: Point) {
    const m = new Mesh(dress(new SphereGeometry(0.42, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.24, 0.9), { layer: 'path', tint: '#8a6a50', size: 1.4 }), this.paint);
    m.position.set(p.x, floorHeight(p.x, p.z) - 0.02, p.z);
    m.rotation.y = p.x * 9;
    m.receiveShadow = true;
    this.root.add(m);
  }

  // ─────────── the line
  hear(p: Packet) {
    if (p.r !== this.r) return;
    if (p.k === 'bury' && this.role === 'seek' && typeof p.x === 'number' && typeof p.z === 'number' && typeof p.at === 'number' && Math.hypot(p.x, p.z) < 45)
      this.hidden({ x: p.x, z: p.z }, typeof p.n === 'string' ? p.n.slice(0, NOTE_MAX) : '', p.at);
    else if (p.k === 'dig' && this.role === 'hide' && typeof p.x === 'number' && typeof p.z === 'number') {
      this.dug = { at: this.time, x: p.x, z: p.z, mine: false };
      this.island.world.sound.play('shovel', { gain: 0.4, at: { x: p.x, y: floorHeight(p.x, p.z), z: p.z }, reach: 8 });
    } else if (p.k === 'dug' && this.role === 'hide' && typeof p.next === 'number') this.told(typeof p.t === 'number' ? clamp(p.t, 0, SEEK) : null, p.next);
  }
  here(on: boolean) {
    // Hiding needs someone who seeks.
    if (!on && this.duo && this.phase !== 'over') this.island.world.match.leave();
  }

  private begin(r: number, at: number) {
    this.r = r;
    this.at = at;
    this.spot = null;
    this.note = '';
    this.dug = null;
    this.hole = null;
    this.result = null;
    this.burying = false;
    this.gift.visible = this.mark.visible = false;
    this.ticked = 99;
    const { walker, world } = this.island;
    if (this.duo) {
      this.phase = 'hide';
      if (r) this.island.arrive();
      world.sound.play('go', { gain: 0.5 });
    } else {
      this.phase = 'seek';
      this.hidden(spotFor(this.session.seed, r, r ? walker.me : PLAZA, walker.land.blocks), '', at);
      world.sound.play('go', { gain: 0.5 });
    }
  }

  update(dt: number, time: number) {
    this.time = time;
    const { world, walker } = this.island;
    const { match, sound } = world;
    if (this.phase === 'wait') {
      const since = match.startAt === null ? -99 : this.now() - match.startAt;
      const n = since < -90 ? 4 : clamp(Math.ceil(-since), 0, 4);
      if (n !== this.count && n > 0 && n < 4) sound.play('tick', { gain: 0.5 });
      this.count = n;
      if (since >= 0) this.begin(0, match.startAt!);
    } else if (this.phase === 'hide') {
      if (this.spot) {
        if (this.now() >= this.at) {
          this.phase = 'seek';
          this.ticked = 99;
          sound.play('drumroll', { gain: 0.35 });
          sound.play('go', { gain: 0.6, delay: 0.4 });
          if (this.role === 'seek') this.island.arrive();
        }
      } else if (this.role === 'hide' && this.now() - this.at > HIDE) this.bury('');
    } else if (this.phase === 'seek') {
      const d = this.distance();
      if (this.role === 'seek') {
        if (world.input.hit('work') || world.input.hit('use')) this.dig();
        if (time > this.beatAt && !this.dug) {
          this.beatAt = time + pulse(d);
          const w = warmth(d);
          sound.play('heart', { gain: 0.05 + 0.1 * w, rate: 0.8 + w * 0.13 });
          if (w === 4) navigator.vibrate?.(14);
        }
        if (this.now() - this.at > SEEK) this.settle(null);
      } else if (this.now() - this.at > SEEK + 5) this.told(null, this.now() + 5);
    } else if (this.phase === 'show' && this.result && this.now() >= this.result.next) {
      if (this.r + 1 < this.rounds) this.begin(this.r + 1, this.result.next);
      else this.end();
    }
    const left = this.left();
    if (left > 0 && left < this.ticked && left <= 5) sound.play('tick', { gain: 0.5 });
    this.ticked = left;
    if (this.dug) {
      const t = time - this.dug.at;
      const u = (t * 1.35) % 1;
      if (u > 0.5 && u < 0.5 + dt * 1.35 + 0.01)
        this.island.bits.burst({
          kind: 'dust',
          at: { x: this.dug.x, y: floorHeight(this.dug.x, this.dug.z) + 0.15, z: this.dug.z },
          n: 9,
          spread: 0.2,
          speed: 1.1,
          up: 1.2,
          size: 0.1,
          color: [0.34, 0.22, 0.14],
        });
      if (t > DIG) {
        if (this.dug.mine) this.look();
        else {
          this.mound(this.dug);
          this.dug = null;
        }
      }
    }
    if (!this.walks) this.stand(dt);
    this.draw(dt);
    this.show();
  }
  private left() {
    if (this.phase === 'hide' && !this.spot) return Math.max(0, Math.ceil(HIDE - (this.now() - this.at)));
    if (this.phase === 'seek') return Math.max(0, Math.ceil(SEEK - (this.now() - this.at)));
    return 0;
  }
  private stand(dt: number) {
    const { me, you, walker } = this.island;
    for (const [p, b, mine] of [
      [me, walker.me, true],
      [you, walker.you, false],
    ] as const) {
      if (!p || !b) continue;
      p.root.position.set(b.x, b.y, b.z);
      p.root.rotation.y = b.yaw;
      if (this.phase === 'over' && this.over) p.act(this.time - this.overAt < 3.4 ? ((this.over.who === 'you') === mine ? 'clap' : 'cheer') : null);
      else p.act(b.act);
      p.update(dt, { speed: 0, up: false, ground: floorHeight, look: null, hold: null });
    }
  }
  private end() {
    this.phase = 'over';
    this.overAt = this.time;
    const { sound } = this.island.world;
    const { me, you } = this.times;
    const who = this.duo ? winner(me ?? SEEK, you ?? SEEK) : 'solo';
    const kept = this.duo ? { best: 0, record: false } : keepBest(Math.round(this.total));
    this.over = { who, stars: this.duo ? null : starsFor(this.total), total: Math.round(this.total), ...kept };
    this.island.walker.me.speed = 0;
    sound.play(who === 'you' ? 'gong' : 'solved', { gain: 0.6 });
    sound.play('applause', { gain: 0.4 });
  }

  private draw(dt: number) {
    const s = this.spot;
    const { gift, mark, lamp } = this;
    // Only the one who hid it sees where it is.
    mark.visible = !!s && this.role === 'hide' && (this.phase === 'seek' || (this.phase === 'hide' && !this.dug));
    if (s) mark.position.set(s.x, floorHeight(s.x, s.z), s.z);
    let glow = 0;
    if (gift.visible && s) {
      const t = this.time - this.up;
      const k = smooth(t, 0, 0.7);
      const y = floorHeight(s.x, s.z);
      gift.position.set(s.x, y + k * (1.15 + Math.sin(this.time * 2) * 0.05), s.z);
      gift.rotation.set(0, this.time * 1.2, Math.sin(this.time * 1.7) * 0.08);
      glow = 1.3 * k;
      if (Math.random() < dt * 9) this.island.bits.burst({ kind: 'spark', at: gift.position, n: 1, spread: 0.35, speed: 0.4, size: 0.04 });
      lamp.at.copy(gift.position);
      lamp.at.y += 0.5;
    }
    lamp.power += (glow - lamp.power) * (1 - Math.exp(-dt * 5));
  }

  /** Whoever seeks has their eyes on the clouds while the other hides. */
  camera(): boolean {
    const { island } = this;
    if (this.phase !== 'hide' || this.role !== 'seek') return false;
    const camera = island.camera as PerspectiveCamera;
    const a = this.time * 0.03 + 0.6;
    camera.position.set(PLAZA.x, floorHeight(PLAZA.x, PLAZA.z) + 15, PLAZA.z);
    v.set(PLAZA.x + Math.sin(a) * 10, camera.position.y + 6.5, PLAZA.z + Math.cos(a) * 10);
    camera.lookAt(v);
    island.tag.on = false;
    return true;
  }

  private show() {
    const d = this.distance();
    const next: HuntHud = {
      count: this.phase === 'wait' ? this.count : 0,
      duo: this.duo,
      phase: this.phase,
      role: this.role,
      r: this.r,
      rounds: this.rounds,
      left: this.left(),
      warm: this.role === 'seek' && this.phase === 'seek' ? warmth(d) : 0,
      far: this.role === 'hide' && this.phase === 'seek' ? Math.min(99, Math.round(d)) : 0,
      digging: !!this.dug && this.dug.mine,
      hole: this.hole,
      found: this.result?.took !== null && !!this.result,
      took: Math.round(this.result?.took ?? 0),
      note: this.phase === 'show' ? this.note : '',
      mine: this.times.me === null ? null : Math.round(this.times.me),
      theirs: this.times.you === null ? null : Math.round(this.times.you),
      over: this.phase === 'over' && this.time - this.overAt > 1.4 ? this.over : null,
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.island.world.hud.setState({ game: next });
  }
  /** For trying things out: walks to the gift and digs. */
  drive() {
    if (this.role === 'hide' && this.phase === 'hide') this.bury('test');
    else if (this.role === 'seek' && this.phase === 'seek' && this.spot) {
      Object.assign(this.island.walker.me, settle(this.spot, this.island.walker.land.blocks));
      this.dig();
    }
  }

  dispose() {
    const { island } = this;
    const { extra } = island.land;
    extra.splice(extra.indexOf(this.lamp), 1);
    island.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o instanceof Mesh && o !== this.gift) o.geometry.dispose();
    });
    (this.mark.material as MeshStandardMaterial).dispose();
    this.paint.dispose();
    island.me.act(null);
    island.you?.act(null);
  }
}
