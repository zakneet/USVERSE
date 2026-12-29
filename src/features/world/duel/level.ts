import { Group, Mesh, type MeshStandardMaterial, SphereGeometry, BoxGeometry, type PerspectiveCamera, Vector3 } from 'three';
import { dress } from '../engine/dress';
import { surfaceMaterial } from '../engine/surfaces';
import type { Session } from '../hud';
import { clamp, floorHeight, random, STAGE } from '../island/map';
import type { Island, Mode } from '../levels/island';
import type { Packet } from '../net/flow';
import type { Person } from '../people/person';
import { MOCHI, type Pet } from '../people/pet';
import { keep, kept, skillOf } from './best';
import { type Arrow, type Beat, byCat, GOAL, type Got, type Kind, make, NOTHING, plan, type Spec, Try, verdict } from './rules';

/** Seconds a round is announced, and seconds its end is shown. */
export const INTRO = 2.3;
const VERDICT = 2.9;

export type DuelHud = {
  /** Three, two, one before the first round. */
  count: number;
  phase: 'intro' | 'play' | 'wait' | 'verdict' | 'over';
  r: number;
  kind: Kind;
  /** The red button, on the left, is mine. */
  red: boolean;
  mine: number;
  theirs: number;
  rival: 'you' | 'mochi';
  /** The cat took over for someone who left. */
  instead: boolean;
  step: number;
  inside: number;
  n: number;
  /** How far the other one is. */
  their: number;
  beat: { id: number; ok: boolean } | null;
  verdict: { who: 'me' | 'you' | 'both'; me: Got; you: Got } | null;
  over: { won: boolean; reflex: number | null; record: boolean } | null;
};

const v = new Vector3();
const v2 = new Vector3();
const SIDE = 1.25;
/** From the stage's own frame to the world. */
const onStage = (x: number, z: number) => ({ x: STAGE.x + x * Math.cos(STAGE.yaw) + z * Math.sin(STAGE.yaw), z: STAGE.z - x * Math.sin(STAGE.yaw) + z * Math.cos(STAGE.yaw) });
const readGot = (g: unknown): Got => {
  const o = (g && typeof g === 'object' ? g : {}) as Record<string, unknown>;
  const num = (k: string) => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined);
  return { v: num('v') ?? 0, ms: num('ms'), n: num('n'), pct: num('pct'), early: o.early === true || undefined };
};

type Seat = { person: Person | null; cat: Pet | null; dome: Mesh; paint: MeshStandardMaterial; x: number; down: number; mood: { name: 'cheer' | 'oops' | 'laugh' | 'clap'; until: number } | null };

/** Two buttons, quick games, first to four. */
export class DuelMode implements Mode {
  readonly walks = false;
  readonly kinds: Kind[];
  spec: Spec | null = null;
  mine: Try | null = null;
  private readonly root = new Group();
  private readonly red: boolean;
  private seats!: { me: Seat; you: Seat };
  private won = { me: 0, you: 0 };
  private r = -1;
  /** Shared time at which the running round is announced. */
  private at: number | null = null;
  private phase: DuelHud['phase'] = 'intro';
  private results: { me: Got | null; you: Got | null } = { me: null, you: null };
  private said: DuelHud['verdict'] = null;
  private next = 0;
  private rival: 'you' | 'mochi';
  private instead = false;
  private cat: { got: Got; at: number } | null = null;
  private their = 0;
  private sent = 0;
  private beat: DuelHud['beat'] = null;
  private beats = 0;
  private count = 4;
  private over: DuelHud['over'] = null;
  private overAt = 0;
  private key = '';
  private time = 0;
  private went = false;
  private best = kept();
  private quick: number | null = null;
  private eye = { yaw: 0, near: 0 };

  constructor(
    private readonly island: Island,
    private readonly session: Session,
  ) {
    const { world, scene } = island;
    const duo = session.duo && !!world.looks.you;
    this.rival = duo ? 'you' : 'mochi';
    this.red = !duo || world.link.leads;
    this.kinds = plan(session.seed);
    scene.add(this.root);
    this.root.position.set(STAGE.x, floorHeight(STAGE.x, STAGE.z), STAGE.z);
    this.root.rotation.y = STAGE.yaw;
    const seat = (red: boolean, person: Person | null): Seat => {
      const paint = surfaceMaterial(world.engine.surfaces, { emissive: red ? '#ff2a1c' : '#1c7dff', emissiveIntensity: 0 });
      const dome = new Mesh(dress(new SphereGeometry(0.195, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1), { layer: 'marble', tint: red ? '#d8241c' : '#1f6fd0', rough: 0.45 }), paint);
      const x = red ? -SIDE : SIDE;
      dome.position.set(x, 0.852, 1.15);
      dome.castShadow = true;
      this.root.add(dome);
      return { person, cat: null, dome, paint, x, down: 0, mood: null };
    };
    this.seats = { me: seat(this.red, island.me), you: seat(!this.red, duo ? island.you : null) };
    if (!duo) this.mochi();
    world.input.steers = false;
    world.sound.prepare(['gong', 'drumroll', 'tick', 'go', 'ok', 'no', 'ding', 'pop', 'applause', 'solved', 'clap', 'kiss', 'hug', 'heart', 'owl', 'meow', 'sparkle', 'crash']);
    world.sound.score('duel');
  }

  /** The cat on its crate, a cushion under it. */
  private mochi() {
    const { world } = this.island;
    const s = this.seats.you;
    const paint = surfaceMaterial(world.engine.surfaces, {});
    const crate = new Mesh(dress(new BoxGeometry(0.52, 0.56, 0.46), { layer: 'planks', tint: '#d9b48a', size: 0.8 }), paint);
    crate.position.set(s.x, 0.28, 0.6);
    const cushion = new Mesh(dress(new SphereGeometry(0.27, 28, 14).scale(1, 0.24, 0.9), { layer: 'felt', tint: '#c2416f', size: 1.2 }), paint);
    cushion.position.set(s.x, 0.6, 0.6);
    for (const m of [crate, cushion]) {
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    }
    s.cat = world.pet(MOCHI, 3);
    s.cat.root.position.set(s.x, 0.655, 0.62);
    s.cat.act('sit');
    this.root.add(s.cat.root);
  }

  // ─────────── the line
  hear(p: Packet) {
    if (p.k === 'part' && p.r === this.r && typeof p.v === 'number') {
      if (p.v !== this.their) this.pushed('you');
      this.their = p.v;
    } else if (p.k === 'res' && p.r === this.r) {
      this.results.you = readGot(p.got);
      this.pushed('you');
    } else if (p.k === 'sum' && p.r === this.r && typeof p.at === 'number' && !this.said) {
      this.settle(readGot(p.b), readGot(p.a), p.at);
    }
  }
  here(on: boolean) {
    if (on || this.rival !== 'you' || this.over) return;
    // Someone left: the cat takes the empty place.
    this.rival = 'mochi';
    this.instead = true;
    this.seats.you.person = null;
    this.mochi();
    this.island.bits.burst({ kind: 'star', at: this.over3d('you', 1), n: 20, spread: 0.4 });
    this.island.world.sound.play('meow', { gain: 0.6 });
    if (this.spec && !this.results.you) this.wake();
  }
  private get alone() {
    return this.rival === 'mochi';
  }
  private get leads() {
    return this.alone || this.island.world.link.leads;
  }
  private now() {
    return this.island.world.link.now();
  }
  /** Seconds since one may play this round. */
  t() {
    return this.at === null ? -99 : this.now() - this.at - INTRO;
  }

  // ─────────── what fingers do
  press() {
    this.did(this.mine?.press(this.t()) ?? null, true);
  }
  choose(i: number) {
    this.did(this.mine?.choose(this.t(), i) ?? null);
  }
  arrow(d: Arrow) {
    this.did(this.mine?.arrow(this.t(), d) ?? null);
  }
  pop(id: number) {
    this.did(this.mine?.pop(this.t(), id) ?? null);
  }
  private did(b: Beat, big = false) {
    if (this.phase !== 'play' || !this.mine) return;
    if (!b) return;
    const { sound } = this.island.world;
    const ok = b === 'good';
    const { kind } = this.mine.spec;
    if (big || kind === 'pop') this.pushed('me');
    if (kind === 'mash') sound.play('tap', { gain: 0.5, rate: 0.9 + (this.mine.n % 8) * 0.04 });
    else sound.play(ok ? (kind === 'pop' || kind === 'hearts' ? 'pop' : 'ok') : 'no', { gain: 0.55, rate: ok ? 1 + (this.mine.n % 6) * 0.05 : 1 });
    navigator.vibrate?.(ok ? 12 : [40, 30, 40]);
    this.beat = { id: ++this.beats, ok };
    this.tell();
  }
  /** The other one sees how far I am. */
  private tell() {
    if (this.alone || !this.mine) return;
    const { link } = this.island.world;
    const v = Math.round(this.mine.part * 100) / 100;
    if (this.mine.spec.kind === 'mash' && this.time - this.sent < 0.12) return;
    this.sent = this.time;
    link.fast({ k: 'part', r: this.r, v });
  }
  /** A button goes down, and the hand with it. */
  private pushed(who: 'me' | 'you') {
    const s = this.seats[who];
    s.down = 1;
    s.mood = null;
    s.person?.act('slam', { at: [0, 0.93, 0.5] }, true);
    s.cat?.act('shake');
    if (who === 'you') this.island.world.sound.play('tap', { gain: 0.2, rate: 0.8 });
  }

  // ─────────── round after round
  private begin(r: number) {
    this.r = r;
    this.spec = make(this.kinds[r % this.kinds.length], this.session.seed + r * 977 + 13, Math.min(1, r / 7));
    this.mine = new Try(this.spec);
    this.results = { me: null, you: null };
    this.said = null;
    this.cat = null;
    this.their = 0;
    this.beat = null;
    this.went = false;
    this.phase = 'intro';
    if (this.alone) this.wake();
    this.island.world.sound.play('drumroll', { gain: 0.3 });
  }
  private wake() {
    if (!this.spec) return;
    const skill = this.instead ? 0.5 : skillOf(this.best);
    this.cat = byCat(this.spec, skill, random(this.session.seed ^ (this.r * 31 + 7)));
  }
  /** Both hands are down: who was better? */
  private settle(me: Got, you: Got, next: number) {
    const who = verdict(me, you);
    this.results = { me, you };
    this.said = { who, me, you };
    this.next = next;
    this.phase = 'verdict';
    if (who !== 'you') this.won.me++;
    if (who !== 'me') this.won.you++;
    if (this.spec?.kind === 'draw' && me.ms && (this.quick === null || me.ms < this.quick)) this.quick = me.ms;
    const { sound } = this.island.world;
    sound.play(who === 'you' ? 'no' : 'ding', { gain: 0.6 });
    sound.play('applause', { gain: 0.22 });
    const until = this.time + 2.4;
    const feel = (s: Seat, won: boolean) => {
      s.mood = { name: won ? 'cheer' : who === 'both' ? 'laugh' : 'oops', until };
      s.cat?.act(won ? 'happy' : 'groom');
    };
    feel(this.seats.me, who === 'me');
    feel(this.seats.you, who === 'you');
    if (who !== 'both') this.island.bits.burst({ kind: 'star', at: this.over3d(who, 1.7), n: 16, spread: 0.35, speed: 2 });
  }
  private end() {
    const won = this.won.me > this.won.you;
    this.phase = 'over';
    this.overAt = this.time;
    const { sound } = this.island.world;
    const old = this.best;
    const reflex = this.quick === null ? old.reflex : Math.min(old.reflex ?? 9999, this.quick);
    const record = this.quick !== null && old.reflex !== null && this.quick < old.reflex;
    const versus = this.alone && !this.instead;
    keep({ reflex, wins: old.wins + (versus && won ? 1 : 0), losses: old.losses + (versus && !won ? 1 : 0) });
    this.over = { won, reflex, record };
    sound.play(won ? 'solved' : 'gong', { gain: 0.6 });
    sound.play('applause', { gain: 0.5 });
    const w = won ? 'me' : 'you';
    this.island.bits.burst({ kind: 'confetti', at: this.over3d(w, 2.2), n: 90, spread: 0.9, size: 0.1, speed: 4, life: 3.4 });
    this.seats.me.mood = { name: won ? 'cheer' : 'clap', until: this.time + 3.2 };
    this.seats.you.mood = { name: won ? 'clap' : 'cheer', until: this.time + 3.2 };
    this.seats.you.cat?.act(won ? 'lie' : 'happy');
    navigator.vibrate?.(won ? [40, 40, 120] : 60);
  }

  update(dt: number, time: number) {
    this.time = time;
    const { world } = this.island;
    const { match, sound, link, input } = world;
    if (this.at === null && match.startAt !== null) this.at = match.startAt;
    const since = this.at === null ? -99 : this.now() - this.at;
    if (this.r < 0) {
      const n = since < -90 ? 4 : clamp(Math.ceil(-since), 0, 4);
      if (n !== this.count) {
        if (n > 0 && n < 4) sound.play('tick', { gain: 0.6 });
        this.count = n;
      }
      if (since >= 0) this.begin(0);
    } else if (this.phase === 'verdict') {
      if (this.now() >= this.next) {
        if (Math.max(this.won.me, this.won.you) >= GOAL && this.won.me !== this.won.you) this.end();
        else {
          this.at = this.next;
          this.begin(this.r + 1);
        }
      }
    } else if (this.phase !== 'over' && this.mine && this.spec) {
      const t = since - INTRO;
      if (t >= 0 && this.phase === 'intro') {
        this.phase = 'play';
        if (!this.went) sound.play('go', { gain: 0.6 });
        this.went = true;
      }
      if (this.phase === 'play') {
        if (input.hit('jump') || input.hit('use')) this.press();
        this.mine.tick(t);
        if (this.mine.done) {
          this.phase = 'wait';
          this.results.me = this.mine.done;
          if (!this.alone) link.send({ k: 'res', r: this.r, got: this.mine.done });
        }
      }
      if (this.cat && t > 0) {
        const { got, at } = this.cat;
        const { spec } = this;
        const k = clamp(t / Math.max(0.1, at), 0, 1);
        const n =
          got.n !== undefined && (spec.kind === 'mash' || spec.kind === 'hearts' || spec.kind === 'pop')
            ? Math.floor(got.n * k)
            : 'questions' in spec
              ? Math.floor(k * spec.questions.length) / spec.questions.length
              : k >= 1
                ? 1
                : 0;
        if (n !== this.their) this.pushed('you');
        this.their = n;
        if (t >= at) this.results.you = got;
      }
      if (this.leads && this.results.me && (this.results.you || t > this.spec.limit + 3)) {
        const [me, you] = [this.results.me, this.results.you ?? NOTHING];
        const at = this.now() + VERDICT;
        if (!this.alone) link.send({ k: 'sum', r: this.r, a: me, b: you, at });
        this.settle(me, you, at);
      }
    }
    this.pose(dt);
    this.show();
  }

  // ─────────── the picture
  private over3d(who: 'me' | 'you', y: number) {
    const p = onStage(this.seats[who].x, 0.6);
    return { x: p.x, y: this.root.position.y + y, z: p.z };
  }
  private pose(dt: number) {
    const { me, you } = this.seats;
    const hug = this.phase === 'over' && this.rival === 'you' ? clamp((this.time - this.overAt - 3.2) / 1.1, 0, 1) : 0;
    for (const [who, s] of [
      ['me', me],
      ['you', you],
    ] as const) {
      s.down = Math.max(0, s.down - dt * 5);
      s.dome.position.y = 0.852 - 0.05 * Math.sin(Math.min(1, s.down * 1.4) * Math.PI * 0.5);
      s.paint.emissiveIntensity = 0.12 + s.down * 1.5;
      if (s.cat) {
        const look = this.phase === 'play' ? null : this.island.camera.position;
        if (this.phase !== 'verdict' && this.phase !== 'over' && s.down <= 0 && s.cat) s.cat.act('sit');
        s.cat.update(dt, { speed: 0, look });
      }
      const p = s.person;
      if (!p) continue;
      const mood = s.mood && s.mood.until > this.time ? s.mood.name : null;
      const goal = Math.sign(s.x) * 0.25;
      // After the duel one meets in the middle, on the heart.
      const x = s.x + (goal - s.x) * hug;
      const at = onStage(x, 0.6 - 0.6 * hug);
      p.root.position.set(at.x, this.root.position.y, at.z);
      const yaw = STAGE.yaw;
      const inward = yaw + (s.x < 0 ? Math.PI / 2 : -Math.PI / 2);
      const turn = hug > 0 ? 1 : 0;
      p.root.rotation.set(0, yaw + (inward - yaw) * turn, 0);
      const walking = hug > 0 && hug < 1;
      if (hug >= 1) p.act('hug', { over: who === 'me' ? this.red : !this.red });
      else if (mood) p.act(mood);
      else if (s.down <= 0) p.act(null);
      const other = this.seats[who === 'me' ? 'you' : 'me'];
      const eyes =
        this.phase === 'play'
          ? null
          : other.person
            ? v.copy(other.person.root.position).setY(this.root.position.y + 1.4)
            : other.cat
              ? other.cat.root.getWorldPosition(v).add(v2.set(0, 0.25, 0))
              : null;
      p.update(dt, { speed: walking ? 1.0 : 0, up: false, look: hug > 0 ? null : eyes, hold: null, ground: (x2, z2) => Math.max(floorHeight(x2, z2), this.root.position.y - 0.02) });
    }
    if (hug >= 1 && !this.hugged) {
      this.hugged = true;
      const { sound } = this.island.world;
      sound.play('hug', { gain: 0.6 });
      sound.play('heart', { gain: 0.4, delay: 0.7 });
      this.island.bits.burst({ kind: 'heart', at: { x: STAGE.x, y: this.root.position.y + 1.5, z: STAGE.z }, n: 16, spread: 0.3 });
    }
  }
  private hugged = false;

  /** In front of the stage, like a show: both of us left and right of the game. */
  camera(dt: number): boolean {
    const { island } = this;
    const camera = island.camera as PerspectiveCamera;
    const { still } = island.world.setup;
    const tall = camera.aspect < 0.85;
    const fov = tall ? 65 : 44;
    const half = Math.tan((fov * Math.PI) / 360) * camera.aspect;
    const over = this.phase === 'over' && this.rival === 'you' && this.time - this.overAt > 2.9 ? 1 : 0;
    const e = 1 - Math.exp(-dt * 2.2);
    this.eye.near += (over - this.eye.near) * e;
    const k = this.eye.near;
    // Each of us a good way from the middle; closer together once it is over.
    const far = clamp(SIDE / (half * (tall ? 0.62 : clamp(0.5 + (camera.aspect - 1.5) * 0.12, 0.5, 0.64))), 2.6, 9);
    const sway = still ? 0 : Math.sin(this.time * 0.25) * 0.1;
    const d = far * (1 - k * (tall ? 0.42 : 0.12)) + 0.6;
    const p = onStage(sway * d, d);
    const y0 = this.root.position.y;
    camera.position.set(p.x, y0 + (tall ? 1.75 : 1.5), p.z);
    // The game lies below us on an upright phone, between us on a wide one.
    const low = tall ? -far * 0.2 * (1 - k * 0.35) : 0;
    const side = over && !tall ? 0.75 * k : 0;
    const c = onStage(side, 0.6);
    camera.lookAt(c.x, y0 + (tall ? 1.05 : 1.12) + low, c.z);
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    island.follow.at.set(STAGE.x, y0 + 1, STAGE.z);
    island.tag.on = false;
    return true;
  }

  private show() {
    const { mine } = this;
    const next: DuelHud = {
      count: this.r < 0 ? this.count : 0,
      phase: this.phase,
      r: Math.max(0, this.r),
      kind: this.kinds[Math.max(0, this.r) % this.kinds.length],
      red: this.red,
      mine: this.won.me,
      theirs: this.won.you,
      rival: this.rival,
      instead: this.instead,
      step: mine?.step ?? 0,
      inside: mine?.inside ?? 0,
      n: mine?.n ?? 0,
      their: this.their,
      beat: this.beat,
      verdict: this.said,
      over: this.phase === 'over' && this.time - this.overAt > (this.rival === 'you' ? 5.2 : 2.6) ? this.over : null,
    };
    const key = JSON.stringify(next);
    if (key === this.key) return;
    this.key = key;
    this.island.world.hud.setState({ game: next });
  }
  /** For trying things out: ends the running round with a good or a bad hand. */
  drive(good: boolean) {
    if (!this.mine || !this.spec || this.phase !== 'play') return;
    const { got } = byCat(this.spec, good ? 1 : 0, random(this.r + (good ? 1 : 2)));
    this.mine.done = got;
  }

  dispose() {
    const { island, root } = this;
    const { world } = island;
    for (const s of [this.seats.me, this.seats.you]) {
      s.person?.act(null);
      if (s.cat) {
        root.remove(s.cat.root);
        s.cat.dispose();
      }
    }
    island.scene.remove(root);
    root.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshStandardMaterial).dispose();
      }
    });
    world.input.steers = true;
    if (island.you && world.link.here) island.you.root.visible = true;
    island.arrive();
  }
}
