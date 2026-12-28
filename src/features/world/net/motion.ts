import { angleDelta } from '../island/map';

export type Mark = { t: number; x: number; y: number; z: number; w: number };

/**
 * Someone else's way through the world, from a few positions a second: played
 * back a moment late, so that there is always a next one to go to.
 */
export class Motion {
  private marks: Mark[] = [];
  readonly now: Mark = { t: 0, x: 0, y: 0, z: 0, w: 0 };
  speed = 0;

  /** `jump`: farther than this is a leap, not a walk. */
  constructor(private readonly jump = 6) {}

  push(m: Mark) {
    const last = this.marks[this.marks.length - 1];
    if (last && m.t <= last.t) return;
    if (last && Math.hypot(m.x - last.x, m.y - last.y, m.z - last.z) > this.jump) this.marks = [];
    this.marks.push(m);
    if (this.marks.length > 24) this.marks.shift();
  }
  clear() {
    this.marks = [];
    this.speed = 0;
  }
  get empty() {
    return !this.marks.length;
  }

  /** Where they were at time `t`; a little beyond the last news, they keep going. */
  at(t: number, dt = 0): Mark {
    const q = this.marks;
    const o = this.now;
    if (!q.length) return o;
    const [px, py, pz] = [o.x, o.y, o.z];
    const known = o.t !== 0;
    let i = q.length - 1;
    while (i > 0 && q[i].t > t) i--;
    const a = q[i];
    const b = q[i + 1];
    if (b && t >= a.t) {
      const k = (t - a.t) / (b.t - a.t);
      // Smooth through the points: speeds at both ends come from their neighbours.
      const p = q[i - 1] ?? a;
      const n = q[i + 2] ?? b;
      const h = b.t - a.t;
      const curve = (f: 'x' | 'y' | 'z') => {
        const va = p === a ? (b[f] - a[f]) / h : (b[f] - p[f]) / (b.t - p.t);
        const vb = n === b ? (b[f] - a[f]) / h : (n[f] - a[f]) / (n.t - a.t);
        const k2 = k * k;
        const k3 = k2 * k;
        return (2 * k3 - 3 * k2 + 1) * a[f] + (k3 - 2 * k2 + k) * h * va + (-2 * k3 + 3 * k2) * b[f] + (k3 - k2) * h * vb;
      };
      o.x = curve('x');
      o.y = curve('y');
      o.z = curve('z');
      o.w = a.w + angleDelta(a.w, b.w) * k;
    } else {
      // News are late: go on for a quarter of a second, then wait.
      const p = q[i - 1];
      const late = Math.max(0, Math.min(0.25, t - a.t));
      const k = p && a.t - p.t < 0.6 ? (late * (1 - late * 1.6)) / (a.t - p.t) : 0;
      o.x = a.x + (p ? (a.x - p.x) * k : 0);
      o.y = a.y + (p ? (a.y - p.y) * k : 0);
      o.z = a.z + (p ? (a.z - p.z) * k : 0);
      o.w = a.w;
    }
    o.t = t;
    if (known && dt > 0) {
      const v = Math.hypot(o.x - px, o.z - pz) / dt;
      this.speed += (Math.min(v, 40) - this.speed) * Math.min(1, dt * 14);
      if (v > 60) this.speed = 0;
    }
    void py;
    return o;
  }
}
