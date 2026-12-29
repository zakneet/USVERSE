import { clamp } from '../island/map';
import { CHARGE, type Puff, type Racer, type Wish } from './fly';
import { spot, type Thing, type Track } from './track';

const f = spot();
type View = { track: Track; things: readonly Thing[]; puffs: readonly Puff[]; gap: number | null; /** A kiss is on its way. */ chased: boolean };

/** Flies by itself: Mochi's instinct, and the one who brings the plane home after the finish. */
export class Pilot {
  private goal = { u: 0, v: 0 };
  private next = 0;
  private wob = { u: 0, v: 0 };
  private held = 0;

  /** `skill` from 0 (dreaming) to 1 (hunting). */
  constructor(
    private readonly skill: number,
    private readonly rnd: () => number,
  ) {}

  think(r: Racer, t: number, dt: number, w: View): Wish {
    const { skill, rnd } = this;
    this.held = r.item ? this.held + dt : 0;
    if (t >= this.next) {
      this.next = t + 0.12 + (1 - skill) * 0.3 * rnd();
      this.goal = r.done === null ? this.choose(r, t, w) : { u: Math.sin(t * 0.7) * 1.5, v: 1 + Math.cos(t * 0.6) };
      const e = (1 - skill) * 2.1;
      this.wob = { u: (rnd() * 2 - 1) * e, v: (rnd() * 2 - 1) * e };
    }
    const wish: Wish = { x: clamp((this.goal.u + this.wob.u - r.u) * 0.75 - r.du * 0.06, -1, 1), y: clamp((this.goal.v + this.wob.v - r.v) * 0.75 - r.dv * 0.06, -1, 1) };
    // A good start, but not always.
    if (t < 0) return { x: 0, y: 0, turbo: t > -0.05 && rnd() < skill * 0.25 };
    if (r.done !== null) return wish;
    const straight = Math.abs(w.track.at(r.s + 12, f).k) < 0.03;
    if (r.hearts >= CHARGE * (skill > 0.6 ? 1 : 2) && r.boost <= 0 && straight && rnd() < dt * (0.6 + skill * 2)) wish.turbo = true;
    if (r.item && this.held > 1.1 - skill * 0.6) {
      const { gap } = w;
      const now =
        r.item === 'turbo'
          ? r.boost <= 0 && straight
          : r.item === 'bubble'
            ? w.chased || this.held > 5
            : r.item === 'puff'
              ? gap === null || (gap < -5 && gap > -45) || this.held > 9
              : gap !== null && Math.abs(gap) > 5 && Math.abs(gap) < 90;
      if (now) wish.use = true;
    }
    if (w.chased && rnd() < dt * skill * 1.1) wish.roll = rnd() < 0.5 ? -1 : 1;
    return wish;
  }

  /** Weighs a few lines through what lies ahead. */
  private choose(r: Racer, t: number, w: View) {
    const { track, things } = w;
    const L = track.length;
    const here = track.wrap(r.s);
    const far = 26 + this.skill * 24;
    const ahead: { d: number; q: { kind: Thing['kind'] | 'puff'; u: number; v: number; r: number } }[] = [];
    for (const q of things) {
      const d = track.wrap(q.s - here);
      if (d > 1.5 && d < far && !((q.kind === 'heart' || q.kind === 'gift') && t - (r.got.get(q.i) ?? -99) < 5)) ahead.push({ d, q });
    }
    for (const p of w.puffs) {
      const d = track.wrap(p.s - here);
      if (p.until > t && d > 1 && d < far) ahead.push({ d, q: { kind: 'puff', u: p.u, v: p.v, r: 2 } });
    }
    const inside = Math.sign(track.at(here + 14, f).k) * Math.min(4.5, Math.abs(f.k) * 130);
    const lines = [
      { u: inside, v: 0 },
      { u: r.u, v: r.v },
      ...ahead.filter((a) => a.q.kind !== 'puff').map((a) => (a.q.kind === 'rock' || a.q.kind === 'storm' ? dodge(a.q, r) : { u: a.q.u, v: a.q.v })),
    ];
    let best = lines[0];
    let top = -1e9;
    for (const g of lines) {
      const way = Math.hypot(g.u - r.u, g.v - r.v);
      let score = -way * 0.05 + (g.u * inside > 0 ? 0.25 : 0);
      for (const { d, q } of ahead) {
        // How far along the change of line we are when this comes.
        const k = clamp((d / Math.max(12, r.speed)) * (10 / Math.max(way, 1)), 0, 1);
        const apart = Math.hypot(r.u + (g.u - r.u) * k - q.u, r.v + (g.v - r.v) * k - q.v);
        const soon = 1.3 - d / far;
        if (q.kind === 'ring') score += apart < q.r - 0.3 ? 5 * soon : 0;
        else if (q.kind === 'heart') score += apart < q.r ? 1.1 * soon : 0;
        else if (q.kind === 'gift') score += apart < q.r && !r.item ? 4 * soon : 0;
        else if (L > 0) score -= apart < q.r + 1.5 ? 9 * soon * (0.35 + this.skill * 0.65) : 0;
      }
      if (score > top) [top, best] = [score, g];
    }
    return { u: best.u, v: best.v };
  }
}
/** Past something hard, on the side one is on. */
function dodge(q: { u: number; v: number; r: number }, r: Racer) {
  let [x, y] = [r.u - q.u, r.v - q.v];
  let l = Math.hypot(x, y);
  if (l < 0.2) [x, y, l] = [q.u > 0 ? -1 : 1, 0.3, 1.04];
  const k = (q.r + 2.2) / l;
  return { u: clamp(q.u + x * k, -7, 7), v: clamp(q.v + y * k, -7, 7) };
}
