import { type PerspectiveCamera, Vector3 } from 'three';
import { angleDelta, type Circle, clamp } from '../island/map';

const eye = new Vector3();
const dir = new Vector3();

/** Tall things the camera must not end up in: circles with the height of their top. */
export type Tall = Circle & { top: number };

/** The camera behind us: it follows, one may turn it, and it never goes through a wall or the ground. */
export class Follow {
  /** Where it looks: the same angles as for people. */
  yaw = Math.PI;
  pitch = 0.2;
  dist = 4.9;
  /** The usual distance, changed by pinching, and the height the view comes back to. */
  want = 4.9;
  rest = 0.2;
  private room = 1;
  private idle = 9;
  private wide = 50;
  private tilt = 0;
  readonly at = new Vector3();
  private fresh = true;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly ground: (x: number, z: number) => number,
    private readonly tall: readonly Tall[],
    /** Between walls: how many metres the view reaches backwards. */
    private readonly reach?: (at: Vector3, dir: Vector3, far: number) => number,
  ) {}
  /** Indoors the picture is wider, for there is less room to step back. */
  open = 0;

  jump() {
    this.fresh = true;
  }

  update(
    dt: number,
    o: {
      focus: Vector3;
      drag: { x: number; y: number };
      zoom: number;
      /** Sideways push of the stick: turns the view gently, so that one can steer with one thumb. */
      turn?: number;
      /** A place to look at the two of us from, for tender moments. */
      scene?: { yaw: number; pitch: number; dist: number; fov: number } | null;
      lift?: number;
      /** Looks up at the sky, 0 to 1, with us at the bottom of the picture. */
      up?: number;
    },
  ) {
    const { camera } = this;
    const portrait = camera.aspect < 0.85;
    this.idle += dt;
    if (o.drag.x || o.drag.y) this.idle = 0;
    const k = 0.0052 * (portrait ? 1.25 : 1);
    this.yaw -= o.drag.x * k;
    this.pitch = clamp(this.pitch + o.drag.y * k * 0.8, -0.32, 1.25);
    this.want = clamp(this.want * (1 + o.zoom * 0.14), 2.2, 11);
    if (o.turn && this.idle > 0.7) this.yaw -= o.turn * dt * 1.25;
    this.tilt += ((o.up ?? 0) - this.tilt) * (1 - Math.exp(-dt * 1.6));
    let fov = (portrait ? 61 : 50) + this.open + 7 * this.tilt;
    let reach = this.want * (portrait ? 1.08 : 1);
    if (o.scene && this.idle > 1.5) {
      const e = 1 - Math.exp(-dt * 2.2);
      this.yaw += angleDelta(this.yaw, o.scene.yaw) * e;
      this.pitch += (o.scene.pitch - this.pitch) * e;
      reach = o.scene.dist * (portrait ? 1.25 : 1);
      fov = o.scene.fov * (portrait ? 1.15 : 1);
    } else if (this.idle > 4 && !o.scene) this.pitch += (this.rest - this.pitch) * (1 - Math.exp(-dt * 0.5)) * Math.min(1, Math.abs(o.turn ?? 0) + 0.1);
    this.dist += (reach - this.dist) * (1 - Math.exp(-dt * 4));
    this.wide += (fov - this.wide) * (1 - Math.exp(-dt * 3));
    if (Math.abs(camera.fov - this.wide) > 0.02) {
      camera.fov = this.wide;
      camera.updateProjectionMatrix();
    }
    if (this.fresh) this.at.copy(o.focus);
    else {
      // Quick sideways, calmer up and down: jumps do not shake the picture.
      const e = 1 - Math.exp(-dt * 12);
      this.at.x += (o.focus.x - this.at.x) * e;
      this.at.z += (o.focus.z - this.at.z) * e;
      this.at.y += (o.focus.y - this.at.y) * (1 - Math.exp(-dt * 6));
    }
    const pitch = Math.max(-0.32, this.pitch - 0.33 * this.tilt);
    const c = Math.cos(pitch);
    dir.set(-Math.sin(this.yaw) * c, Math.sin(pitch), -Math.cos(this.yaw) * c);
    // How far back one can go before a wall.
    let free = this.reach ? clamp(this.reach(this.at, dir, this.dist + 0.1) / this.dist, 0.05, 1) : 1;
    const steps = this.reach ? 0 : 14;
    for (let i = 3; i <= steps; i++) {
      const f = i / steps;
      eye.copy(this.at).addScaledVector(dir, this.dist * f);
      const wall = this.tall.some((t) => eye.y < t.top && (eye.x - t.x) ** 2 + (eye.z - t.z) ** 2 < (t.r + 0.25) ** 2 && (this.at.x - t.x) ** 2 + (this.at.z - t.z) ** 2 > (t.r + 0.1) ** 2);
      if (wall) {
        free = Math.max(0.2, (i - 1) / steps);
        break;
      }
    }
    if (this.fresh) this.room = free;
    this.room += (free - this.room) * (1 - Math.exp(-dt * (free < this.room ? (this.reach ? 40 : 16) : 2.5)));
    eye.copy(this.at).addScaledVector(dir, this.dist * this.room);
    const low = this.ground(eye.x, eye.z) + (this.reach ? 0.12 : 0.38);
    if (eye.y < low) eye.y = low;
    camera.position.copy(eye);
    camera.lookAt(this.at.x, this.at.y + (o.lift ?? 0) + 0.75 * this.tilt, this.at.z);
    this.fresh = false;
  }
}
