import { type Material, type Object3D, Quaternion, Vector3 } from 'three';
import type { ModelSet } from '../engine/models';
import { Doll } from './doll';
import type { Look } from './look';
import { gait, HOLDS, type HoldName, idle, MOVES, type MoveContext, type MoveName, reachFor, stride } from './moves';
import { C, N, type Pose, type Side, SIDES, solve } from './pose';

const q = new Quaternion();
const q2 = new Quaternion();
const a = new Vector3();
const b = new Vector3();
const down = new Vector3(0, -1, 0);

/** Lids turn around the eye: a shape for half way keeps them on it. */
const lidTo = (d: Doll, name: string, x: number) => {
  d.shape(`${name}5`, x < 0.5 ? x * 2 : 2 - x * 2);
  d.shape(name, Math.max(0, x * 2 - 1));
};

/** What a level tells a person every frame. */
export type Drive = {
  /** Metres a second over the ground, for the legs. */
  speed: number;
  /** In the air. */
  up?: boolean;
  /** Ground height under a point of the world, for the feet. */
  ground?: (x: number, z: number) => number;
  /** Where to look, in the world. */
  look?: Vector3 | null;
  /** A hand held out to a place of the world (the other's hand). */
  hold?: { side: Side; at: Vector3 } | null;
};

/** A living person: the doll, what it is doing, and everything that goes on by itself. */
export class Person {
  readonly doll: Doll;
  readonly root: Object3D;
  /** Called when a foot lands: side, strength. */
  onStep: ((side: Side, force: number) => void) | null = null;
  /** The arms follow this while walking. */
  carrying: HoldName | null = null;
  context: MoveContext = {};
  private name: MoveName | null = null;
  private since = 0;
  private time: number;
  private phase = 0;
  private pose: Pose = new Float32Array(N);
  private want: Pose = new Float32Array(N);
  private before: Pose = new Float32Array(N);
  /** What is left of the last pose, fading out. */
  private rest: Pose = new Float32Array(N);
  private drift: Pose = new Float32Array(N);
  private key = '';
  private fresh = true;
  private blink = 2;
  private blinkAt = 0;
  private gaze = [0, 0];
  private feet = [0, 0];
  private hair = [new Vector3(), new Vector3(), new Vector3()];
  private hairV = [new Vector3(), new Vector3(), new Vector3()];
  private looked = [0, 0];
  readonly wide: number;
  private readonly skirted: boolean;
  /** Angle and speed of the four panels: forward and outward. */
  private cloth = new Float32Array(16);
  private last = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0 };

  constructor(set: ModelSet, look: Look, material: Material, seed = 0) {
    this.doll = new Doll(set, look, material);
    this.root = this.doll.root;
    this.time = seed * 7.3;
    this.skirted = look.outfit.startsWith('dress');
    this.wide = this.skirted ? 0.13 : 0.03;
  }

  get doing() {
    return this.name;
  }

  /** Starts a move (or none: standing and walking). */
  act(name: MoveName | null, context: MoveContext = {}, again = false) {
    this.context = context;
    if (name === this.name && !again) return;
    this.name = name;
    this.since = 0;
  }

  /** Changes details of the running move without starting it over. */
  tune(context: MoveContext) {
    Object.assign(this.context, context);
  }

  update(dt: number, d: Drive) {
    this.time += dt;
    this.since += dt;
    const { want, pose, before, rest, drift } = this;
    const ctx = { wide: this.wide, ...this.context };
    const moving = d.speed > 0.06 && !d.up;
    const was = this.phase;
    if (moving) this.phase = (this.phase + (d.speed * dt) / stride(d.speed)) % 1;
    const key = d.up ? 'air' : (this.name ?? (moving ? 'go' : 'idle'));
    if (d.up) MOVES.air(want, this.time, ctx);
    else if (this.name) MOVES[this.name](want, this.since, ctx);
    else if (moving) gait(want, d.speed, this.phase, this.wide);
    else idle(want, this.time, ctx);
    if (this.carrying) HOLDS[this.carrying](want, this.time, ctx);
    if (d.hold) {
      a.copy(d.hold.at);
      this.root.worldToLocal(a);
      reachFor(want, d.hold.side, a.x, a.y, a.z);
    }
    if (d.look) this.lookAt(d.look, dt);
    else this.looked = this.looked.map((v) => v * Math.exp(-dt * 5));
    want[C.nt] += this.looked[0] * 0.8;
    want[C.np] += this.looked[1] * 0.8;
    want[C.ex] += this.looked[0] * 0.35;
    want[C.ey] += this.looked[1] * 0.35;

    // From one pose to the next: the difference is carried over and dies away.
    if (this.fresh) {
      rest.fill(0);
      drift.fill(0);
      this.fresh = false;
    } else if (key !== this.key || (this.carrying ?? '') !== this.held) {
      for (let i = 0; i < N; i++) {
        rest[i] = pose[i] - want[i];
        drift[i] = dt > 0 ? Math.max(-6, Math.min(6, (pose[i] - before[i]) / Math.max(dt, 0.008))) * 0.5 : 0;
      }
      for (const s of SIDES) {
        const k = C[`${s}k`];
        // A hand that reaches from nowhere starts at its goal, one that lets go keeps its last place.
        if (pose[k] < 0.02) for (let i = 1; i < 5; i++) rest[k + i] = drift[k + i] = 0;
      }
    }
    this.key = key;
    this.held = this.carrying ?? '';
    const w = key === 'go' ? 13 : 11;
    const e = Math.exp(-w * dt);
    before.set(pose);
    for (let i = 0; i < N; i++) {
      const v = drift[i] + w * rest[i];
      rest[i] = (rest[i] + v * dt) * e;
      drift[i] = (drift[i] - w * v * dt) * e;
      pose[i] = want[i] + rest[i];
    }
    this.alive(dt);
    const lift = d.ground && !d.up ? this.standOn(d.ground) : 0;
    solve(pose, this.doll.bones, this.doll.rest);
    if (lift) {
      pose[C.hy] -= lift;
    }
    this.strands(dt);
    if (this.skirted) this.skirt(dt);
    if (moving && !this.name) {
      for (const [i, s] of SIDES.entries()) {
        const f = s === 'L' ? 0 : 0.5;
        const p0 = (was + f) % 1;
        const p1 = (this.phase + f) % 1;
        if (p1 < p0 && this.feet[i] < this.time - 0.12) {
          this.feet[i] = this.time;
          this.onStep?.(s, Math.min(1, 0.35 + d.speed * 0.16));
        }
      }
    }
  }
  private held = '';

  /** Head and eyes turn towards a point, as far as a neck allows. */
  private lookAt(at: Vector3, dt: number) {
    a.copy(at);
    this.root.worldToLocal(a);
    a.y -= 1.38;
    let yaw = Math.atan2(a.x, a.z);
    const pitch = -Math.atan2(a.y, Math.hypot(a.x, a.z));
    if (Math.abs(yaw) > 1.9) yaw = 0;
    const k = 1 - Math.exp(-dt * 5);
    this.looked[0] += (Math.max(-1.05, Math.min(1.05, yaw)) - this.looked[0]) * k;
    this.looked[1] += (Math.max(-0.5, Math.min(0.5, pitch)) - this.looked[1]) * k;
  }

  /** Each foot finds its own ground; the hips follow the lower one. */
  private standOn(ground: (x: number, z: number) => number) {
    const p = this.pose;
    const y0 = this.root.position.y;
    const ry = this.root.rotation.y;
    const s = Math.sin(ry);
    const c = Math.cos(ry);
    let low = 0;
    for (const at of [C.lx, C.rx]) {
      const x = p[at];
      const z = p[at + 2];
      const g = Math.max(-0.28, Math.min(0.28, ground(this.root.position.x + x * c + z * s, this.root.position.z - x * s + z * c) - y0));
      p[at + 1] += g;
      low = Math.min(low, g);
    }
    p[C.hy] += low * 0.85;
    return low * 0.85;
  }

  /** Blinks, small eye movements and the expression. */
  private alive(dt: number) {
    const p = this.pose;
    const t = this.time;
    this.blink -= dt;
    if (this.blink < 0) {
      this.blinkAt = t;
      this.blink = Math.random() < 0.16 ? 0.28 : 1.8 + Math.random() * 3.6;
      if (Math.random() < 0.6) this.gaze = [(Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.14];
    }
    const u = (t - this.blinkAt) / 0.17;
    const shut = u < 1 ? Math.sin(Math.min(1, u) * Math.PI) ** 0.6 : 0;
    const { eyes } = this.doll.look;
    const glad = Math.min(1, Math.max(p[C.glad], eyes === 'happy' ? 0.24 : 0));
    const lid = Math.max(0, p[C.lid]) + (eyes === 'sleepy' ? 0.36 : 0.07);
    // The avatar's wink comes back now and then.
    const wink = eyes === 'wink' ? Math.max(0, Math.sin(t * 0.9) - 0.93) * 14 : 0;
    const d = this.doll;
    // Lids share the way down between the laughing eyes and the ordinary blink.
    const open = 1 - glad;
    lidTo(d, 'blinkL', Math.min(1, Math.max(shut, lid, p[C.winkL], wink)) * open);
    lidTo(d, 'blinkR', Math.min(1, Math.max(shut, lid, p[C.winkR])) * open);
    lidTo(d, 'glad', glad);
    d.shape('smile', Math.max(-0.2, Math.min(1, p[C.smile])));
    d.shape('open', Math.max(0, Math.min(1, p[C.open])));
    d.shape('kiss', Math.max(0, Math.min(1, p[C.kiss])));
    d.shape('up', Math.max(0, Math.min(1.2, p[C.up])));
    d.shape('sad', Math.max(0, Math.min(1, p[C.sad])));
    p[C.ex] = Math.max(-0.5, Math.min(0.5, p[C.ex] + this.gaze[0]));
    p[C.ey] = Math.max(-0.35, Math.min(0.35, p[C.ey] + this.gaze[1]));
  }

  /** Hair swings behind the head like three small pendulums. */
  private strands(dt: number) {
    const { bones, rest } = this.doll;
    bones.head.updateWorldMatrix(true, false);
    const step = Math.min(dt, 1 / 30);
    (['hairB', 'hairL', 'hairR'] as const).forEach((n, i) => {
      const bone = bones[n];
      bone.quaternion.identity();
      b.copy(bone.position).applyMatrix4(bones.head.matrixWorld);
      bones.head.getWorldQuaternion(q);
      // It hangs down, but keeps some of the head's shape.
      a.copy(down).applyQuaternion(q).multiplyScalar(0.55).addScaledVector(down, 0.45).normalize().multiplyScalar(0.3).add(b);
      const p = this.hair[i];
      const v = this.hairV[i];
      if (p.distanceToSquared(b) > 1) {
        p.copy(a);
        v.set(0, 0, 0);
      }
      v.addScaledVector(a.sub(p), 150 * step).multiplyScalar(Math.exp(-9 * step));
      p.addScaledVector(v, step);
      a.copy(p).sub(b).normalize().applyQuaternion(q2.copy(q).invert());
      // Never through the back or the face.
      if (n === 'hairB') a.z = Math.min(a.z, 0.12);
      else a.z = Math.max(a.z, -0.18);
      a.normalize();
      bone.quaternion.setFromUnitVectors(down, a);
    });
    void rest;
  }

  /** The skirt: pushed by the knees, thrown out by turns, left behind by starts and stops. */
  private skirt(dt: number) {
    const { bones } = this.doll;
    const { position, rotation } = this.root;
    const step = Math.min(Math.max(dt, 1e-3), 1 / 30);
    const l = this.last;
    const vx = Math.max(-6, Math.min(6, (position.x - l.x) / step));
    const vz = Math.max(-6, Math.min(6, (position.z - l.z) / step));
    const s = Math.sin(rotation.y);
    const c = Math.cos(rotation.y);
    let spin = rotation.y - l.yaw;
    spin = Math.max(-9, Math.min(9, Math.atan2(Math.sin(spin), Math.cos(spin)) / step + this.pose[C.ht] * 4));
    l.vx += (vx - l.vx) * Math.min(1, step * 6);
    l.vz += (vz - l.vz) * Math.min(1, step * 6);
    Object.assign(l, { x: position.x, z: position.z, yaw: rotation.y });
    const drag = -(l.vx * s + l.vz * c) * 0.055;
    const side = -(l.vx * c - l.vz * s) * 0.05;
    const flare = Math.min(0.55, spin * spin * 0.012);
    const lift = (n: 'legL' | 'legR') => {
      a.copy(down).applyQuaternion(bones[n].quaternion);
      return [Math.atan2(a.z, -a.y), Math.atan2(Math.abs(a.x), Math.hypot(a.y, a.z))];
    };
    const [[tl, ol], [tr, or]] = [lift('legL'), lift('legR')];
    const hi = Math.max(tl, tr);
    const lo = Math.min(tl, tr);
    const seated = Math.max(0, Math.min(1, (lo - 0.75) / 0.5));
    const flutter = Math.sin(this.time * 2.7) * 0.02;
    const aims = [
      Math.min(1.15, Math.max(hi * 0.9 - 0.2, drag * 0.4 + flutter)) + flare * (1 - seated),
      seated ? lo * 0.95 * seated + 0.5 * seated : Math.min(lo * 0.9 + 0.2, drag + flutter) - flare,
      Math.max(0, tl * 0.85 - 0.2) * (1 - seated) + lo * 0.8 * seated + drag * 0.5,
      Math.max(0, tr * 0.85 - 0.2) * (1 - seated) + lo * 0.8 * seated + drag * 0.5,
    ];
    const outs = [side * 0.4, side * 0.4, Math.max(side, ol - 0.22, 0) + side * 0.3 + flare - 0.25 * seated, Math.min(side, 0.22 - or, 0) + side * 0.3 - flare + 0.25 * seated];
    (['skF', 'skB', 'skL', 'skR'] as const).forEach((n, i) => {
      const k = this.cloth;
      for (const [o, goal] of [aims[i], outs[i]].entries()) {
        const at = i * 4 + o * 2;
        k[at + 1] = (k[at + 1] + (goal - k[at]) * 170 * step) * Math.exp(-11 * step);
        k[at] += k[at + 1] * step;
      }
      // The cloth never sinks into the thighs.
      if (i === 0) k[0] = Math.max(k[0], Math.min(1.1, hi * 0.9 - 0.25));
      else if (i === 1) k[4] = Math.min(k[4], lo * 0.9 + 0.25);
      else k[i * 4] = Math.max(k[i * 4], Math.min(0.9, (i === 2 ? tl : tr) * 0.85 - 0.25) * (1 - seated));
      bones[n].quaternion.setFromAxisAngle(a.set(1, 0, 0), -k[i * 4]).premultiply(q.setFromAxisAngle(a.set(0, 0, 1), k[i * 4 + 2]));
    });
  }

  /** Where a hand is, in the world. */
  hand(side: Side, out: Vector3) {
    const h = this.doll.bones[`hand${side}`];
    h.updateWorldMatrix(true, false);
    return out
      .set(0, -0.09, 0)
      .applyAxisAngle(a.set(0, 0, 1), side === 'L' ? 0.733 : -0.733)
      .applyMatrix4(h.matrixWorld);
  }

  dispose() {
    this.doll.dispose();
  }
}
