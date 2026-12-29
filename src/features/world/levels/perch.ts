import { Vector3 } from 'three';
import type { NudgeKind } from '@/lib/types';
import { shared } from '../engine/gl';
import { PLACES } from '../front/places';
import { fit, flight, FLIGHT, HOME, isWide, type Shot, type View } from '../front/view';
import { ahead, groundHeight, POST } from '../island/map';
import type { Lamp } from '../island/scenery';
import { type Act, body } from '../island/walk';
import type { Island, Mode } from './island';

const GIFT = { x: 0.55, z: -17.6 };
const NO_MARGINS = { bottom: 0, left: 0, right: 0 };
/** What my partner does while I open what they sent. */
const GESTURE: Record<Exclude<NudgeKind, 'hug'>, Act> = { kiss: 'blow', flower: 'shy', thinking: 'think', miss: 'shy', laugh: 'laugh', proud: 'clap' };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const soft = (k: number) => k * k * (3 - 2 * k);

/** The camera as numbers: position, aim, and how the picture lies on the screen. */
type Pose = { at: Vector3; to: Vector3; f: number; x: number; y: number };
const pose = (): Pose => ({ at: new Vector3(), to: new Vector3(), f: 700, x: 195, y: 422 });

/**
 * The island as a picture behind the first screens of the app: we sit on our
 * swing, or stand in front of a game. Nobody walks and the line is down. My
 * partner's figure is part of the picture; it never says where they are.
 */
export class Perch implements Mode {
  readonly walks = false;
  readonly sits = true;
  view: View = { at: 'home' };
  private clock = 0;
  /** Seconds since the flight began; null when there is none. */
  private flown: number | null = null;
  private from = pose();
  private now = pose();
  private want = pose();
  private glide = 1;
  private readonly keys: Lamp[] = [0, 1].map(() => ({ at: new Vector3(), color: [1, 0.62, 0.38], reach: 4, power: 0 }));
  private readonly shown: boolean;

  constructor(private readonly island: Island) {
    this.shown = !!island.you;
    island.land.extra.push(...this.keys);
    const { walker } = island;
    if (this.shown) walker.you = body(0, 0, 0);
    if (island.you) island.you.root.visible = true;
  }

  show(view: View, how: 'cut' | 'glide' | 'fly' = 'cut') {
    const { island } = this;
    const { hud, setup } = island.world;
    this.view = view;
    this.clock = 0;
    this.flown = how === 'fly' && !setup.still ? 0 : null;
    this.pair();
    this.aim();
    island.front?.shine(this.flown === null ? 1 : 0);
    if (how === 'glide' && !setup.still) {
      Object.assign(this.from, { at: this.now.at.clone(), to: this.now.to.clone(), f: this.now.f, x: this.now.x, y: this.now.y });
      this.glide = 0;
    } else this.glide = 1;
    hud.setState({ front: this.flown === null ? 'there' : 'flying' });
  }
  /** Ends the flight at once. */
  land() {
    if (this.flown === null) return;
    this.flown = null;
    this.glide = 1;
    this.island.front?.shine(1);
    this.island.world.hud.setState({ front: 'there' });
  }

  /** Puts the two of us where this view wants us. */
  private pair() {
    const { island, view } = this;
    const { me, you } = island.walker;
    for (const b of [me, you]) if (b) Object.assign(b, { act: null, since: 0, want: null, seat: null, hand: false, speed: 0, up: 0 });
    const [a, b] = this.keys;
    a.power = b.power = 0;
    if (view.at === 'place') {
      const p = PLACES[view.game];
      for (const [w, off, turn] of [
        [me, p.me, p.turn[0]],
        [you, p.you, p.turn[1]],
      ] as const) {
        if (!w) continue;
        const q = ahead(p.on, off[0], off[1]);
        Object.assign(w, { ...q, y: island.floor(q.x, q.z), yaw: p.on.yaw + turn, act: p.act });
      }
      const k = ahead(p.on, p.me[0] + 1.5, (p.me[1] + p.you[1]) / 2 - 0.4);
      a.at.set(k.x, island.floor(k.x, k.z) + 2, k.z);
      a.color = [1, 0.66, 0.42];
      a.reach = 5;
      a.power = p.key;
      return;
    }
    const seat = (w: typeof me, id: string) => {
      const s = island.seat(id);
      Object.assign(w, { x: s.x, z: s.z, y: island.floor(s.x, s.z), yaw: s.yaw, seat: id, hand: view.at === 'home' });
    };
    seat(me, 'swinga');
    if (view.at === 'gift' && you) {
      Object.assign(you, { ...GIFT, y: island.floor(GIFT.x, GIFT.z), yaw: 0.02, ...(view.kind === 'hug' ? { want: 'hug' } : { act: GESTURE[view.kind] }) });
      this.beat = 0;
      const g = groundHeight(GIFT.x, GIFT.z);
      a.at.set(-0.2, g + 1.9, -16.0);
      a.color = [1, 0.66, 0.42];
      a.reach = 3.4;
      a.power = 2.4;
      b.at.set(1.7, g + 1.6, -16.5);
      b.color = [1, 0.52, 0.5];
      b.reach = 3;
      b.power = 1.3;
      return;
    }
    if (you) seat(you, 'swingb');
    a.at.set(2.5, groundHeight(2.3, -20) + 1.9, -18);
    a.color = [1, 0.55, 0.26];
    a.reach = 5;
    a.power = 0.55;
    b.at.set(1.55, groundHeight(POST.x, POST.z) + 1, -13.6);
    b.color = [1, 0.62, 0.34];
    b.reach = 2.2;
    b.power = 0.5;
  }

  /** The camera this view asks for, on this screen. */
  private aim() {
    const { w, h } = this.island.world.engine.size;
    const wide = isWide(w, h);
    const { view, want } = this;
    const { margins } = this.island.world;
    let shot: Shot;
    if (view.at === 'home') shot = wide ? HOME.wide : HOME.tall;
    else if (view.at === 'gift') {
      const g = groundHeight(GIFT.x, GIFT.z);
      shot = wide
        ? { at: [0.5, g + 1.36, -15.55], to: [0.6, g + 1.44, -17.6], f: 560, cx: 240, cy: 170, w: 844, h: 390, low: 390 }
        : { at: [0.5, g + 1.36, -15.55], to: [0.6, g + 1.52, -17.6], f: 860, cx: 195, cy: 318, w: 390, h: 844, low: 844 };
    } else {
      const p = PLACES[view.game];
      const g = groundHeight(p.on.x, p.on.z);
      const [c, t] = [ahead(p.on, p.cam[0], p.cam[1]), ahead(p.on, p.to[0], p.to[1])];
      const f = 422 / Math.tan((p.fov * Math.PI) / 360);
      shot = wide
        ? { at: [c.x, g + p.cam[2], c.z], to: [t.x, g + p.to[2], t.z], f: f * 0.72, cx: 270, cy: 150, w: 844, h: 390, low: 390 }
        : { at: [c.x, g + p.cam[2], c.z], to: [t.x, g + p.to[2], t.z], f, cx: 195, cy: 422 - p.up, w: 390, h: 844, low: 844 };
    }
    const on = fit(shot, w, h, view.at === 'home' ? margins : NO_MARGINS);
    want.at.set(...shot.at);
    want.to.set(...shot.to);
    want.f = shot.f * on.s;
    want.x = on.x(shot.cx);
    want.y = on.y(shot.cy);
    // On a lying phone the words stand on one side: the place is shown in what is left.
    if (view.at === 'place' && wide) want.x = (margins.left + w - margins.right) / 2;
    return shot;
  }

  camera(dt: number): boolean {
    const { island, now, want, from } = this;
    const { camera } = island;
    const { w, h } = island.world.engine.size;
    const shot = this.aim();
    if (this.flown !== null) {
      this.flown += dt;
      const t = this.flown / FLIGHT;
      const p = flight(t, shot);
      now.at.set(...p.at);
      now.to.set(...p.to);
      const k = soft(Math.min(1, Math.max(0, (t - 0.45) / 0.55)));
      now.f = mix(h / 2 / Math.tan((57 * Math.PI) / 360), want.f, k);
      now.x = mix(w / 2, want.x, k);
      now.y = mix(h / 2, want.y, k);
      // The lights come on as we arrive.
      const lit = (this.flown - FLIGHT + 0.5) / 0.9;
      if (lit > 0) {
        const n = island.front?.shine(lit) ?? 0;
        if (n !== this.lit && n % 5 === 0) island.world.sound.play('tick', { gain: 0.12 });
        this.lit = n;
      }
      if (lit >= 1) this.land();
    } else if (this.glide < 1) {
      this.glide = Math.min(1, this.glide + dt / 0.95);
      const k = soft(this.glide);
      now.at.lerpVectors(from.at, want.at, k);
      now.to.lerpVectors(from.to, want.to, k);
      now.f = mix(from.f, want.f, k);
      now.x = mix(from.x, want.x, k);
      now.y = mix(from.y, want.y, k);
    } else {
      now.at.copy(want.at);
      now.to.copy(want.to);
      Object.assign(now, { f: want.f, x: want.x, y: want.y });
    }
    camera.position.copy(now.at);
    camera.lookAt(now.to);
    camera.fov = (Math.atan(h / 2 / now.f) * 360) / Math.PI;
    camera.setViewOffset(w, h, w / 2 - now.x, h / 2 - now.y, w, h);
    camera.updateMatrixWorld();
    island.follow.at.copy(now.to);
    shared.uSee.value.w = 0;
    island.world.engine.calm = this.flown === null && this.glide >= 1;
    return true;
  }
  private lit = 0;
  private beat = 0;

  update(dt: number) {
    const { island, view } = this;
    this.clock += dt;
    const { you, me } = island.walker;
    if (view.at === 'gift' && you) {
      // Hearts leave the hand each time; after a few, a quiet smile.
      if (this.clock > this.beat * 2.4 + 0.95) {
        this.beat++;
        if (this.beat <= 3) this.burst(view.kind, you.x + 0.02, you.y + 1.24, you.z + 0.45);
      }
      if (this.clock > 7.2 && (you.act || you.want)) Object.assign(you, { act: null, want: null, since: 0 });
    } else if (view.at === 'home') {
      if (me.act && this.clock > 2.4) Object.assign(me, { act: null, since: 0, hand: true });
      if (you?.act && this.clock > 3.4) Object.assign(you, { act: null, since: 0, hand: true });
      if (this.sent && you && !you.act && this.clock > 1.3 && this.clock < 2) {
        Object.assign(you, { act: 'laugh', since: 0 });
        island.love(you, 7);
        this.sent = false;
      }
    }
  }
  private sent = false;
  private burst(kind: NudgeKind, x: number, y: number, z: number) {
    const { bits, world } = this.island;
    const at = { x, y, z };
    if (kind === 'flower') bits.burst({ kind: 'confetti', at, n: 22, spread: 0.12, size: 0.034, color: [1.1, 0.42, 0.56] });
    else bits.burst({ kind: 'heart', at, n: 6, spread: 0.06, speed: 0.35, up: 0.5 });
    if (this.beat === 1) world.sound.play(kind === 'kiss' ? 'kiss' : kind === 'hug' ? 'hug' : 'heart', { gain: 0.5 });
  }

  /** I send something from the swing: my figure does it, theirs is touched by it. */
  give(kind: NudgeKind) {
    const { island } = this;
    const { me, you } = island.walker;
    if (this.view.at !== 'home' || !you) return;
    this.clock = 0;
    this.sent = true;
    Object.assign(me, { act: 'blow', since: 0, hand: false });
    you.hand = false;
    island.world.sound.play(kind === 'kiss' ? 'kiss' : 'heart', { gain: 0.5, delay: 0.7 });
    const p = island.me.root.position;
    island.later(0.85, () => this.burstFrom(kind, p.x, p.y + 1.15, p.z + 0.4));
  }
  private burstFrom(kind: NudgeKind, x: number, y: number, z: number) {
    this.beat = 9;
    this.burst(kind, x, y, z);
  }

  dispose() {
    const { island } = this;
    const { extra } = island.land;
    for (const k of this.keys) extra.splice(extra.indexOf(k), 1);
    island.camera.clearViewOffset();
    island.front?.shine(1);
    island.world.engine.calm = false;
    for (const b of [island.walker.me]) Object.assign(b, { act: null, want: null, seat: null, hand: false });
    island.walker.you = null;
    if (island.you) island.you.root.visible = false;
  }
}
