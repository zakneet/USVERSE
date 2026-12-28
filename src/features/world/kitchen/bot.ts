import { cellX, cellZ, COLS, cookedAt, job, joins, type Item, type Kitchen, ready, RECIPES, ROWS, type Spot, type Topping, useOf, type Who } from './rules';
import { type Cook, colAt, reach, rowAt } from './steps';

/**
 * A cook that knows the recipes. Nobody plays against it: it exists to try out
 * every kitchen, so that the stars asked for can really be reached.
 */
export class Bot {
  private goal: { spot: Spot; do: 'use' | 'work' } | null = null;
  private wait = 0;
  private stuck = 0;
  private mine: number | null = null;

  constructor(
    private readonly who: Who,
    /** Seconds it hesitates before each thing it does. */
    private readonly slow = 0.28,
  ) {}

  /** Way to walk and buttons to press now. */
  think(k: Kitchen, t: number, dt: number, me: Cook, solid: boolean[]): { x: number; z: number; use?: boolean; work?: boolean } {
    const still = { x: 0, z: 0 };
    if (k.busy[this.who] !== null) return still;
    this.wait -= dt;
    if (this.wait > 0) return still;
    this.stuck += dt;
    if (!this.goal || this.stuck > 5 || !this.valid(k, this.goal, t)) {
      this.goal = this.plan(k, t, me, solid);
      this.stuck = 0;
      if (!this.goal) {
        this.wait = 0.3;
        return still;
      }
    }
    const { spot } = this.goal;
    const s = k.spots[spot.i];
    const way = this.path(me, s, solid);
    const at = reach(k, me, this.who, t);
    if (at?.i === s.i && Math.hypot(me.vx, me.vz) < 3.4) {
      const { do: what } = this.goal;
      this.goal = null;
      this.wait = this.slow;
      this.stuck = 0;
      return { ...still, [what]: true };
    }
    return way;
  }
  private valid(k: Kitchen, g: NonNullable<Bot['goal']>, t: number) {
    const s = k.spots[g.spot.i];
    const hand = k.hands[this.who];
    return g.do === 'use' ? !!useOf(k, s, hand, t) : job(s, hand) > 0 && !s.by;
  }

  private path(me: Cook, s: Spot, solid: boolean[]) {
    const c0 = Math.max(0, Math.min(COLS - 1, colAt(me.x)));
    const r0 = Math.max(0, Math.min(ROWS - 1, rowAt(me.z)));
    const from = new Int16Array(COLS * ROWS).fill(-1);
    const start = r0 * COLS + c0;
    const todo = [start];
    from[start] = start;
    let end = -1;
    for (let i = 0; i < todo.length; i++) {
      const at = todo[i];
      const c = at % COLS;
      const r = (at - c) / COLS;
      if (Math.abs(c - s.col) + Math.abs(r - s.row) === 1) {
        end = at;
        break;
      }
      for (const [a, b] of [
        [c + 1, r],
        [c - 1, r],
        [c, r + 1],
        [c, r - 1],
      ]) {
        const n = b * COLS + a;
        if (a < 0 || b < 0 || a >= COLS || b >= ROWS || solid[n] || from[n] >= 0) continue;
        from[n] = at;
        todo.push(n);
      }
    }
    if (end < 0) return { x: 0, z: 0 };
    let next = end;
    while (from[next] !== start && next !== start) next = from[next];
    const here = next === start;
    // On the last cell: towards the place itself.
    const tx = here ? s.x : cellX(next % COLS);
    const tz = here ? s.z : cellZ(Math.floor(next / COLS));
    const l = Math.max(0.01, Math.hypot(tx - me.x, tz - me.z));
    return { x: (tx - me.x) / l, z: (tz - me.z) / l };
  }

  private plan(k: Kitchen, t: number, me: Cook, solid: boolean[]): Bot['goal'] {
    const { who } = this;
    const you: Who = who === 'a' ? 'b' : 'a';
    const hand = k.hands[who];
    const map = this.steps(me, solid);
    const far = (s: Spot) => map[s.row * COLS + s.col];
    const nearest = (f: (s: Spot) => boolean) => k.spots.filter((s) => f(s) && far(s) < 99).sort((a, b) => far(a) - far(b))[0];
    const use = (s?: Spot): Bot['goal'] => (s && useOf(k, s, hand, t) ? { spot: s, do: 'use' } : null);
    const free = (s: Spot) => s.kind === 'counter' && !s.item && !s.fire;
    const fire = nearest((s) => s.fire);
    const pizzas = k.spots.filter((s) => s.item?.kind === 'pizza');
    /** Guests nobody is cooking for yet. */
    const left = [...k.orders].sort((a, b) => a.until - b.until);
    const cover = (it: Item | null) => {
      if (it?.kind !== 'pizza' || it.cooked === 'burnt') return;
      const i = left.findIndex((o) => it.on!.every((x) => RECIPES[o.recipe].includes(x)) && (it.cooked === 'raw' || RECIPES[o.recipe].length === it.on!.length));
      if (i >= 0) left.splice(i, 1);
    };
    // The older pizza is for the guest who came first; so two cooks never wait for each other.
    const mine = hand?.kind === 'pizza' ? hand.id : this.mine;
    const older = [...pizzas.map((s) => s.item!), ...(k.hands[you]?.kind === 'pizza' ? [k.hands[you]!] : [])].filter((x) => x.id !== mine && (mine === null || x.id < mine || x.cooked !== 'raw'));
    older.forEach(cover);
    const forIt = (it: Item) =>
      [...k.orders]
        .sort((a, b) => a.until - b.until)
        .filter((o) => left.includes(o) || it.cooked !== 'raw')
        .find((o) => it.on!.every((x) => RECIPES[o.recipe].includes(x))) ?? null;
    const missing = (it: Item): Topping | null => {
      const o = forIt(it);
      return o ? (RECIPES[o.recipe].find((x) => !it.on!.includes(x)) ?? null) : null;
    };

    if (hand) {
      if (hand.kind === 'spray') return fire ? { spot: fire, do: 'work' } : use(nearest((s) => s.kind === 'stand'));
      if (hand.kind === 'ball') return use(nearest(free)) ?? use(nearest((s) => s.kind === 'bin'));
      if (hand.kind === 'pizza') {
        this.mine = hand.id;
        if (hand.cooked === 'burnt') return use(nearest((s) => s.kind === 'bin'));
        if (hand.cooked === 'done') return use(nearest((s) => s.kind === 'pass')) ?? use(nearest(free)) ?? use(nearest((s) => s.kind === 'bin'));
        const o = forIt(hand);
        if (o && RECIPES[o.recipe].length === hand.on!.length) return use(nearest((s) => s.kind === 'oven' && !s.item && !s.fire)) ?? use(nearest(free));
        return use(nearest(free));
      }
      if (!ready(hand)) return use(nearest((s) => s.kind === 'board' && !s.item && !s.fire)) ?? use(nearest(free));
      const onto = k.spots.filter((s) => s.item && joins(hand, s.item) && (s.item.id === this.mine || this.mine === null));
      return use(onto.sort((a, b) => far(a) - far(b))[0]) ?? use(nearest(free)) ?? use(nearest((s) => s.kind === 'bin'));
    }
    if (fire && k.hands[you]?.kind !== 'spray') return use(nearest((s) => s.kind === 'stand' && !!s.item));
    const done = nearest((s) => s.kind === 'oven' && !!s.item && !s.fire && cookedAt(s, t) !== 'raw');
    if (done) return use(done);
    let own = k.spots.find((s) => s.item?.id === this.mine && s.kind !== 'oven');
    if (!own) {
      // One that nobody has touched for a while.
      own = nearest((s) => s.item?.kind === 'pizza' && s.kind !== 'oven' && !s.fire && t - s.since > 3.5 && (s.item.cooked === 'raw' ? !!forIt(s.item) : true));
      this.mine = own?.item?.id ?? null;
    }
    const ball = k.spots.find((s) => s.item?.kind === 'ball' && !s.by && job(s, null));
    if (ball) {
      this.mine = ball.item!.id;
      return { spot: ball, do: 'work' };
    }
    if (own?.item?.kind === 'pizza' && own.item.cooked !== 'raw')
      return own.item.cooked === 'burnt' || k.orders.some((o) => RECIPES[o.recipe].length === own.item!.on!.length && RECIPES[o.recipe].every((x) => own.item!.on!.includes(x))) ? use(own) : null;
    if (own?.item?.kind === 'pizza' && own.item.cooked === 'raw') {
      const m = missing(own.item);
      if (!m) {
        const o = forIt(own.item);
        if (!o) return null;
        return k.spots.some((s) => s.kind === 'oven' && !s.item && !s.fire) ? use(own) : null;
      }
      const cut = nearest((s) => s.item?.kind === m && ready(s.item) && !s.fire);
      if (cut) return use(cut);
      const raw = nearest((s) => s.kind === 'board' && s.item?.kind === m && !s.item.cut);
      if (raw) return raw.by ? null : { spot: raw, do: 'work' };
      // Every board taken by things nobody asked for: clear one.
      const knife = m === 'cheese' || m === 'mushroom' || m === 'pepper';
      if (knife && !k.spots.some((s) => s.kind === 'board' && !s.item && !s.fire)) return use(nearest((s) => s.kind === 'board' && !!s.item && !s.by && s.item.id !== this.mine));
      return use(nearest((s) => s.gives === m));
    }
    this.mine = null;
    if (left.length) return use(nearest((s) => s.gives === 'ball'));
    return null;
  }
  /** Cells to walk, to every place that can be reached. */
  private steps(me: Cook, solid: boolean[]) {
    const out = new Int16Array(COLS * ROWS).fill(99);
    const start = Math.max(0, Math.min(ROWS - 1, rowAt(me.z))) * COLS + Math.max(0, Math.min(COLS - 1, colAt(me.x)));
    const todo = [start];
    out[start] = 0;
    for (let i = 0; i < todo.length; i++) {
      const at = todo[i];
      const c = at % COLS;
      const r = (at - c) / COLS;
      for (const [a, b] of [
        [c + 1, r],
        [c - 1, r],
        [c, r + 1],
        [c, r - 1],
      ]) {
        const n = b * COLS + a;
        if (a < 0 || b < 0 || a >= COLS || b >= ROWS || out[n] <= out[at] + 1) continue;
        out[n] = out[at] + 1;
        if (!solid[n]) todo.push(n);
      }
    }
    return out;
  }
}
