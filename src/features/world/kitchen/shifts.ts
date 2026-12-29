import type { MoodName } from '../engine/sky';
import { enter, lasts, leave, route } from './cat';
import { BAKE, BELT, type ChaosKind, type Action, COLS, cookedAt, FIRE, type Kitchen, type RecipeId, RECIPES, type Thing, workAt } from './rules';

export type Shift = {
  id: string;
  map: readonly string[];
  recipes: readonly RecipeId[];
  chaos: readonly ChaosKind[];
  /** Length in seconds; 0 goes on until three guests have left. */
  seconds: number;
  mood: MoodName;
  /** Seconds between two guests, and how long they wait, for two cooks. */
  every: number;
  wait: number;
  /** Points for one, two and three stars, for two cooks. */
  goals: readonly [number, number, number];
};

const SQUARE = ['# D T C L V V #', 'M . . . . . . #', 'B . . # # . . W', 'B . . # # . . W', '# . . . . . . #', 'X . . . . . . E'];
const MARKET = ['# D T C M V V #', 'L . . . . . . #', 'O . . B # . . W', 'P . . B # . . W', '# . . . . . . #', 'X . . . . . . E'];
const RIVER = ['# D T C # V V #', 'L . . . # . . #', 'M . . . # . . W', 'P . . . # . . W', 'B . . . O . . #', 'B . X . . . . E'];
const BELTS = ['# D T C M V V #', '# . . . . . . #', 'S . > > > > . W', 'L . < < < < . W', 'B . . . . . . #', 'B . X # # . . E'];
const ISLAND = ['# B # # B V V #', '# . . . . . . #', 'D . L T C . . W', '# . O M P . . W', 'B . . . . . . #', 'X . . S . . . E'];
const MAZE = ['# D B T # V V #', 'L . . . # . . #', 'C . . . # . . W', 'O . . . . . . W', 'M . . . # . . #', 'P . S X # B . E'];
export const MAPS = { SQUARE, MARKET, RIVER, BELTS, ISLAND, MAZE };

export const SHIFTS: readonly Shift[] = [
  { id: '1', map: SQUARE, recipes: ['margherita'], chaos: [], seconds: 150, mood: 'golden', every: 15, wait: 80, goals: [70, 150, 250] },
  { id: '2', map: SQUARE, recipes: ['margherita', 'funghi'], chaos: ['rush'], seconds: 160, mood: 'golden', every: 14, wait: 75, goals: [75, 160, 270] },
  { id: '3', map: MARKET, recipes: ['margherita', 'funghi', 'verdura'], chaos: ['cat'], seconds: 170, mood: 'day', every: 14, wait: 78, goals: [80, 170, 285] },
  { id: '4', map: RIVER, recipes: ['margherita', 'funghi', 'verdura'], chaos: ['rush', 'flour'], seconds: 180, mood: 'golden', every: 15, wait: 80, goals: [65, 140, 230] },
  { id: '5', map: BELTS, recipes: ['funghi', 'mare', 'bianca'], chaos: ['dark', 'cat'], seconds: 180, mood: 'night', every: 13.5, wait: 76, goals: [65, 140, 230] },
  { id: '6', map: ISLAND, recipes: ['margherita', 'goulette', 'capricciosa'], chaos: ['slip', 'rush'], seconds: 180, mood: 'dusk', every: 14, wait: 78, goals: [85, 185, 310] },
  { id: '7', map: MARKET, recipes: ['verdura', 'bianca', 'capricciosa'], chaos: ['dark', 'flour', 'cat'], seconds: 190, mood: 'night', every: 13.5, wait: 74, goals: [75, 160, 265] },
  { id: '8', map: MAZE, recipes: ['mare', 'capricciosa', 'tutta', 'bianca'], chaos: ['slip', 'dark', 'rush', 'cat', 'flour'], seconds: 200, mood: 'night', every: 14, wait: 78, goals: [80, 170, 285] },
];

/** Small, repeatable chance: the same on both phones. */
export function dice(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The special of the day: another kitchen, menu and trouble every day, until three guests have left. */
export function special(seed: number): Shift {
  const r = dice(seed);
  const pick = <T>(all: readonly T[], n: number) => {
    const left = [...all];
    return Array.from({ length: Math.min(n, left.length) }, () => left.splice(Math.floor(r() * left.length), 1)[0]);
  };
  const map = pick([MARKET, BELTS, ISLAND, MAZE, RIVER], 1)[0];
  const has = new Set(map.join(' ').split(/\s+/));
  const can = (['margherita', 'funghi', 'verdura', 'mare', 'bianca', 'capricciosa', 'tutta', 'goulette'] as RecipeId[]).filter((id) => needs(id).every((c) => has.has(c)));
  return {
    id: 'daily',
    map,
    recipes: pick(can, 4),
    chaos: pick(['dark', 'slip', 'rush', 'flour', 'cat'], 4),
    seconds: 0,
    mood: pick<MoodName>(['golden', 'day', 'dusk', 'night'], 1)[0],
    every: 16,
    wait: 86,
    goals: [120, 260, 450],
  };
}
const LETTER: Record<string, string> = { sauce: 'T', cheese: 'C', basil: 'L', mushroom: 'M', pepper: 'P', olive: 'O', shrimp: 'S' };
/** Letters of the map a recipe needs. */
export const needs = (id: RecipeId) => ['D', ...RECIPES[id].map((x) => LETTER[x])];

export const shiftOf = (id: unknown, seed: number): Shift => (id === 'daily' ? special(seed) : (SHIFTS.find((s) => s.id === id) ?? SHIFTS[0]));
/** One pair of hands needs fewer points. */
export const ALONE = 0.65;
export const starsFor = (s: Shift, score: number, duo: boolean) => s.goals.filter((g) => score >= g * (duo ? 1 : ALONE)).length;

/**
 * The one who runs the evening: sends guests, lets them leave, starts trouble.
 * It lives on the phone that keeps the time and only looks at the kitchen.
 */
export class Host {
  private readonly r: () => number;
  private nextOrder = 1.5;
  private nextChaos: number;
  private nextBelt = 0;
  private last: RecipeId | null = null;
  private count = 0;
  private bag: ChaosKind[] = [];

  constructor(
    private readonly shift: Shift,
    seed: number,
    private readonly duo: boolean,
  ) {
    this.r = dice(seed ^ 0x51f15e);
    this.nextChaos = shift.chaos.length ? 26 + this.r() * 8 : Infinity;
  }

  /** Takes over in the middle of an evening. */
  resume(t: number) {
    this.nextOrder = t + 4;
    this.count = 1;
    if (this.nextChaos !== Infinity) this.nextChaos = t + 20;
  }

  /** What should happen now. */
  due(k: Kitchen, t: number): Action[] {
    const out: Action[] = [];
    if (k.over) return out;
    const { shift, duo } = this;
    const endless = shift.seconds === 0;
    if (endless ? k.late >= 3 : t >= shift.seconds) return [{ do: 'end' }];
    for (const f of k.flying) if (t >= f.t1) out.push({ do: 'land', id: f.item.id, who: f.who, spot: f.spot });
    for (const s of k.spots) {
      if (s.by && workAt(s, t, k.hands[s.by]) >= 1) out.push({ do: 'worked', spot: s.i });
      if (s.kind === 'oven' && s.item && !s.fire && cookedAt(s, t) === 'burnt' && t - s.since >= FIRE) out.push({ do: 'fire', spot: s.i });
      // An open fire jumps to the neighbours, but never far.
      if (s.fire && t - s.since > 9 && k.spots.filter((x) => x.fire).length < 4) {
        const n = k.spots.find((x) => !x.fire && (x.kind === 'counter' || x.kind === 'board' || x.kind === 'oven') && Math.abs(x.col - s.col) + Math.abs(x.row - s.row) === 1);
        if (n) out.push({ do: 'fire', spot: n.i });
      }
    }
    if (t >= this.nextBelt && shift.map.some((l) => /[<>]/.test(l))) {
      this.nextBelt = t + BELT;
      out.push({ do: 'belt' });
    }
    for (const o of k.orders) if (t >= o.until) out.push({ do: 'late', id: o.id });
    // Faster and faster as the evening goes on.
    const heat = Math.min(1, t / (endless ? 240 : shift.seconds));
    const most = duo ? 5 : 4;
    const quiet = !endless && t > shift.seconds - BAKE - 14;
    if (!quiet && (t >= this.nextOrder || (k.orders.length === 0 && t > this.nextOrder - shift.every * 0.8)) && k.orders.length < most) {
      out.push(this.order(heat));
      const rush = k.chaos?.kind === 'rush';
      this.nextOrder = t + (rush ? 4 : shift.every * (duo ? 1 : 1.7) * (1.08 - 0.36 * heat) * (0.85 + this.r() * 0.3));
    }
    this.mochi(k, t, out);
    if (k.chaos && t >= k.chaos.until && !k.cat) out.push({ do: 'calm' });
    if (!k.chaos && t >= this.nextChaos && !quiet) {
      if (!this.bag.length) this.bag = [...shift.chaos].sort(() => this.r() - 0.5);
      const kind = this.bag.pop()!;
      const lasts = { dark: 15, slip: 18, rush: 10, flour: 9, cat: 24 }[kind];
      out.push({ do: 'chaos', kind, until: t + lasts });
      if (kind === 'rush') this.nextOrder = t + 0.5;
      this.nextChaos = t + lasts + (endless ? 16 - 8 * heat : 20) + this.r() * 8;
    }
    return out;
  }
  /** She comes in, looks for something good, and goes home with it, unless somebody cuddles her first. */
  private mochi(k: Kitchen, t: number, out: Action[]) {
    const c = k.cat;
    const hungry = k.chaos?.kind === 'cat';
    if (!c) {
      if (!hungry || t >= k.chaos!.until - 6) return;
      const seat = [3, 4, 2, 5, 1, 6].map((q) => 4 * COLS + q).find((q) => !k.spots.some((s) => s.row * COLS + s.col === q));
      const path = seat === undefined ? null : enter(k, seat);
      if (path) out.push({ do: 'cat', path, for: lasts(k, path, 'in') + 0.9 });
      return;
    }
    if (t < c.t1) return;
    const at = c.path[c.path.length - 1];
    const go = () => {
      const path = leave(k, at);
      out.push({ do: 'cat', path, mode: 'out', for: lasts(k, path, 'out', c.from), from: c.path.length > 1 ? undefined : c.from });
    };
    if (c.mode === 'out') {
      out.push({ do: 'cat', path: null });
      if (hungry) out.push({ do: 'calm' });
    } else if (c.mode === 'cuddle' || !hungry || t >= k.chaos!.until) go();
    else {
      const s = c.spot === null ? null : k.spots[c.spot];
      if (s?.item && !s.by && !s.fire) {
        out.push({ do: 'snatch', spot: s.i });
        return go();
      }
      // Whatever lies around, what smells best first; a pizza somebody works on is left alone.
      const likes = (x: Thing) => (({ shrimp: 5, cheese: 4, ball: 1 }) as Partial<Record<Thing, number>>)[x] ?? 0;
      const found = k.spots
        .filter((x) => x.item && x.item.kind !== 'spray' && x.item.kind !== 'pizza' && !x.by && !x.fire && (x.kind === 'counter' || x.kind === 'board' || x.kind === 'belt'))
        .map((x) => ({ x, path: route(k, at, x.row * COLS + x.col) }))
        .filter((x) => x.path)
        .sort((p, q) => likes(q.x.item!.kind) * 1.5 - q.path!.length - (likes(p.x.item!.kind) * 1.5 - p.path!.length))[0];
      if (found) out.push({ do: 'cat', path: found.path, spot: found.x.i, for: lasts(k, found.path!, 'in') + 1.2 });
      else out.push({ do: 'cat', path: [at], mode: 'wait', for: 1 });
    }
  }
  private order(heat: number): Action {
    const { recipes, wait } = this.shift;
    const easy = this.count++ === 0;
    let id = easy ? recipes[0] : recipes[Math.floor(this.r() * recipes.length)];
    // Rarely the same one three times running.
    if (!easy && id === this.last && recipes.length > 1 && this.r() < 0.6) id = recipes[(recipes.indexOf(id) + 1) % recipes.length];
    this.last = id;
    return { do: 'order', recipe: id, wait: Math.round(wait * (this.duo ? 1 : 1.5) * (1.1 - 0.25 * heat)) };
  }
}
