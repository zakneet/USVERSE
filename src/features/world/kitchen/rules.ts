/**
 * The pizza kitchen as plain numbers: what lies where, who holds what, what was
 * ordered. Both phones apply the same list of actions in the same order, so
 * they always see the same kitchen. Nothing here draws or makes a sound.
 */
export type Topping = 'sauce' | 'cheese' | 'basil' | 'mushroom' | 'pepper' | 'olive' | 'shrimp';
export const TOPPINGS: readonly Topping[] = ['sauce', 'cheese', 'mushroom', 'pepper', 'olive', 'shrimp', 'basil'];
export type Thing = Topping | 'ball' | 'pizza' | 'spray';
export type Item = { id: number; kind: Thing; cut?: boolean; on?: Topping[]; cooked?: Cooked };
export type Cooked = 'raw' | 'done' | 'burnt';
export type Who = 'a' | 'b';

export type RecipeId = 'margherita' | 'funghi' | 'verdura' | 'mare' | 'bianca' | 'capricciosa' | 'tutta' | 'goulette';
export const RECIPES: Record<RecipeId, Topping[]> = {
  margherita: ['sauce', 'cheese', 'basil'],
  funghi: ['sauce', 'cheese', 'mushroom'],
  verdura: ['sauce', 'cheese', 'pepper', 'olive'],
  mare: ['sauce', 'cheese', 'shrimp'],
  bianca: ['cheese', 'mushroom', 'basil'],
  capricciosa: ['sauce', 'cheese', 'mushroom', 'olive'],
  tutta: ['sauce', 'cheese', 'mushroom', 'pepper', 'shrimp'],
  /** From the harbour of Tunis, where the Sicilians made their pizzas. */
  goulette: ['sauce', 'cheese', 'shrimp', 'olive'],
};

export type SpotKind = 'source' | 'counter' | 'board' | 'oven' | 'pass' | 'bin' | 'stand' | 'belt';
const LETTERS: Record<string, { kind: SpotKind; gives?: Thing; dir?: 1 | -1 }> = {
  D: { kind: 'source', gives: 'ball' },
  T: { kind: 'source', gives: 'sauce' },
  C: { kind: 'source', gives: 'cheese' },
  M: { kind: 'source', gives: 'mushroom' },
  P: { kind: 'source', gives: 'pepper' },
  L: { kind: 'source', gives: 'basil' },
  O: { kind: 'source', gives: 'olive' },
  S: { kind: 'source', gives: 'shrimp' },
  '#': { kind: 'counter' },
  B: { kind: 'board' },
  V: { kind: 'oven' },
  W: { kind: 'pass' },
  X: { kind: 'bin' },
  E: { kind: 'stand' },
  '>': { kind: 'belt', dir: 1 },
  '<': { kind: 'belt', dir: -1 },
};
export const COLS = 8;
export const ROWS = 6;
export const CELL = 0.95;
export const cellX = (c: number) => (c + 0.5 - COLS / 2) * CELL;
export const cellZ = (r: number) => (r + 0.5 - ROWS / 2) * CELL;

export type Spot = {
  i: number;
  col: number;
  row: number;
  x: number;
  z: number;
  kind: SpotKind;
  gives?: Thing;
  dir?: 1 | -1;
  item: Item | null;
  /** Part of the chopping, rolling or putting out that is done, up to `since`. */
  work: number;
  by: Who | null;
  /** When the work, the baking or the fire began. */
  since: number;
  fire: boolean;
  /** Where the thing on it came from, for the belt. */
  from: number | null;
  moved: number;
};
export type Order = { id: number; recipe: RecipeId; from: number; until: number };
export type Flying = { item: Item; by: Who; x0: number; z0: number; x1: number; z1: number; t0: number; t1: number; who?: Who; spot?: number };
export type Loose = { item: Item; x: number; z: number };
export type ChaosKind = 'dark' | 'slip' | 'rush' | 'flour' | 'cat';
/** Mochi on her way: cells she passes, what she is after, and what she already has. */
export type Trip = {
  path: number[];
  mode: 'in' | 'wait' | 'out' | 'cuddle';
  spot: number | null;
  t0: number;
  t1: number;
  mouth: Item | null;
  /** Where she stood, when not in the middle of the first cell. */ from?: { x: number; z: number; up: number };
};
export type Kitchen = {
  spots: Spot[];
  hands: Record<Who, Item | null>;
  /** The place each of us is working at. */
  busy: Record<Who, number | null>;
  orders: Order[];
  flying: Flying[];
  loose: Loose[];
  chaos: { kind: ChaosKind; until: number } | null;
  cat: Trip | null;
  score: number;
  served: number;
  late: number;
  burnt: number;
  streak: number;
  best: number;
  next: number;
  over: boolean;
};

export const CHOP = 2.3;
export const ROLL = 2.0;
export const DOUSE = 1.5;
export const BAKE = 9;
/** After this long in the oven a pizza is coal; a little later it burns. */
export const COAL = 18;
export const FIRE = 23;
export const FLIGHT = 0.5;
export const BELT = 1.1;
/** Points for being nice to a hungry cat. */
export const CUDDLE = { points: 8, for: 1.8 };

const wantsKnife = (k: Thing) => k === 'cheese' || k === 'mushroom' || k === 'pepper';
const isTopping = (k: Thing): k is Topping => (TOPPINGS as readonly string[]).includes(k);
/** A topping that can go on a pizza as it is. */
export const ready = (it: Item) => isTopping(it.kind) && (!wantsKnife(it.kind) || !!it.cut);

export function setUp(map: readonly string[]): Kitchen {
  const spots: Spot[] = [];
  map.forEach((line, row) =>
    line
      .split(/\s+/)
      .filter(Boolean)
      .forEach((ch, col) => {
        const l = LETTERS[ch];
        if (l) spots.push({ i: spots.length, col, row, x: cellX(col), z: cellZ(row), ...l, item: null, work: 0, by: null, since: 0, fire: false, from: null, moved: 0 });
      }),
  );
  const k: Kitchen = {
    spots,
    hands: { a: null, b: null },
    busy: { a: null, b: null },
    orders: [],
    flying: [],
    loose: [],
    chaos: null,
    cat: null,
    score: 0,
    served: 0,
    late: 0,
    burnt: 0,
    streak: 0,
    best: 0,
    next: 1,
    over: false,
  };
  const stand = spots.find((s) => s.kind === 'stand');
  if (stand) stand.item = { id: k.next++, kind: 'spray' };
  return k;
}

/** How a pizza in the oven looks by now. */
export function cookedAt(s: Spot, t: number): Cooked {
  if (s.kind !== 'oven' || s.item?.cooked !== 'raw') return s.item?.cooked ?? 'raw';
  const d = t - s.since;
  return d >= COAL ? 'burnt' : d >= BAKE ? 'done' : 'raw';
}
/** What can be worked on here, and for how long; 0 when nothing. */
export function job(s: Spot, hand: Item | null): number {
  if (s.fire) return hand?.kind === 'spray' ? DOUSE : 0;
  if (hand || !s.item) return 0;
  if (s.item.kind === 'ball' && (s.kind === 'board' || s.kind === 'counter')) return ROLL;
  if (wantsKnife(s.item.kind) && !s.item.cut && s.kind === 'board') return CHOP;
  return 0;
}
/** Part of the work that is done, 0 to 1. */
export function workAt(s: Spot, t: number, hand: Item | null = null): number {
  if (!s.by) return s.work;
  const j = job(s, hand);
  return j ? Math.min(1, s.work + (t - s.since) / j) : s.work;
}

const same = (a: readonly Topping[], b: readonly Topping[]) => a.length === b.length && a.every((x) => b.includes(x));
/** Whether the two become one: a topping and a raw, rolled pizza. */
export function joins(a: Item, b: Item): boolean {
  const [p, t] = a.kind === 'pizza' ? [a, b] : [b, a];
  return p.kind === 'pizza' && p.cooked === 'raw' && ready(t) && !p.on!.includes(t.kind as Topping) && p.on!.length < 6;
}
const holds = (s: Spot) => s.kind === 'counter' || s.kind === 'board' || s.kind === 'belt';

export type Use = 'take' | 'put' | 'join' | 'bake' | 'serve' | 'bin' | null;
/** What the main button does at this place with what I hold. */
export function useOf(k: Kitchen, s: Spot, hand: Item | null, t: number): Use {
  if (s.fire) return null;
  if (!hand) {
    if (s.kind === 'source') return 'take';
    return s.item ? 'take' : null;
  }
  if (s.kind === 'bin') return hand.kind === 'spray' ? null : 'bin';
  if (s.kind === 'pass') return hand.kind === 'pizza' && hand.cooked === 'done' && k.orders.some((o) => same(RECIPES[o.recipe], hand.on!)) ? 'serve' : null;
  if (s.kind === 'stand') return hand.kind === 'spray' && !s.item ? 'put' : null;
  if (s.kind === 'oven') {
    if (s.item) return null;
    return hand.kind === 'pizza' && hand.cooked === 'raw' && hand.on!.length > 0 ? 'bake' : null;
  }
  if (s.kind === 'source') return null;
  void t;
  if (!s.item) return 'put';
  return joins(hand, s.item) ? 'join' : null;
}

export type Action =
  | { do: 'use'; who: Who; spot: number }
  | { do: 'work'; who: Who; spot: number }
  | { do: 'stop'; who: Who }
  | { do: 'throw'; who: Who; x0: number; z0: number; x1: number; z1: number; to?: Who; spot?: number }
  | { do: 'pick'; who: Who; id: number }
  /** The rest comes from the phone that keeps the time. */
  | { do: 'land'; id: number; who?: Who; spot?: number }
  | { do: 'worked'; spot: number }
  | { do: 'order'; recipe: RecipeId; wait: number }
  | { do: 'late'; id: number }
  | { do: 'fire'; spot: number }
  | { do: 'belt' }
  | { do: 'chaos'; kind: ChaosKind; until: number }
  | { do: 'calm' }
  | { do: 'cat'; path: number[] | null; mode?: Trip['mode']; spot?: number | null; for?: number; from?: Trip['from'] }
  | { do: 'snatch'; spot: number }
  | { do: 'cuddle'; who: Who; cell: number; from: NonNullable<Trip['from']> }
  | { do: 'end' };
/** What happened, for sounds and small effects. */
export type News =
  | { n: 'take' | 'put' | 'join' | 'bin' | 'bake' | 'out'; who?: Who; spot: number; kind: Thing }
  | { n: 'burnt'; spot: number }
  | { n: 'served'; who: Who; spot: number; points: number; order: number; streak: number }
  | { n: 'work'; who: Who; spot: number }
  | { n: 'cut' | 'rolled' | 'doused'; spot: number; who: Who | null }
  | { n: 'throw'; who: Who }
  | { n: 'caught'; who: Who }
  | { n: 'fell'; x: number; z: number }
  | { n: 'steal'; spot: number; kind: Thing }
  | { n: 'cuddle'; who: Who; x: number; z: number }
  | { n: 'order'; id: number }
  | { n: 'late'; id: number }
  | { n: 'fire'; spot: number }
  | { n: 'chaos'; kind: ChaosKind }
  | { n: 'calm' }
  | { n: 'end' };

function letGo(k: Kitchen, who: Who, t: number) {
  const i = k.busy[who];
  k.busy[who] = null;
  if (i === null) return;
  const s = k.spots[i];
  if (s.by !== who) return;
  s.work = workAt(s, t, k.hands[who]);
  s.by = null;
}
function settle(k: Kitchen, s: Spot, item: Item, t: number) {
  s.item = item;
  s.work = 0;
  s.by = null;
  s.since = t;
  s.from = null;
  s.moved = t;
  void k;
}
function join(a: Item, b: Item): Item {
  const [p, top] = a.kind === 'pizza' ? [a, b] : [b, a];
  return { ...p, on: [...p.on!, top.kind as Topping] };
}
export const pointsFor = (o: Order, t: number, streak: number) => {
  const left = (o.until - t) / (o.until - o.from);
  return 20 + (RECIPES[o.recipe].length - 2) * 5 + (left > 0.6 ? 10 : left > 0.3 ? 5 : 0) + Math.min(5, streak) * 2;
};

/** Applies one action at time `t`. Returns what happened, or null if it cannot be done (then nothing changed). */
export function apply(k: Kitchen, a: Action, t: number): News[] | null {
  if (k.over) return null;
  switch (a.do) {
    case 'use': {
      const s = k.spots[a.spot];
      if (!s) return null;
      const hand = k.hands[a.who];
      const use = useOf(k, s, hand, t);
      if (!use) return null;
      letGo(k, a.who, t);
      if (use === 'take') {
        if (s.kind === 'source') {
          const it: Item = { id: k.next++, kind: s.gives! };
          k.hands[a.who] = it;
          return [{ n: 'take', who: a.who, spot: s.i, kind: it.kind }];
        }
        const it = s.item!;
        const cooked = cookedAt(s, t);
        if (s.by) k.busy[s.by] = null;
        k.hands[a.who] = it.cooked ? { ...it, cooked } : it;
        s.item = null;
        s.by = null;
        s.work = 0;
        if (s.kind === 'oven') {
          if (cooked === 'burnt') k.burnt++;
          return [{ n: 'out', who: a.who, spot: s.i, kind: it.kind }];
        }
        return [{ n: 'take', who: a.who, spot: s.i, kind: it.kind }];
      }
      const held = hand!;
      k.hands[a.who] = null;
      if (use === 'bin') return [{ n: 'bin', who: a.who, spot: s.i, kind: held.kind }];
      if (use === 'serve') {
        // The one that has waited longest.
        const o = k.orders.filter((x) => same(RECIPES[x.recipe], held.on!)).sort((x, y) => x.until - y.until)[0];
        k.orders = k.orders.filter((x) => x !== o);
        const points = pointsFor(o, t, k.streak);
        k.score += points;
        k.served++;
        k.streak++;
        k.best = Math.max(k.best, k.streak);
        return [{ n: 'served', who: a.who, spot: s.i, points, order: o.id, streak: k.streak }];
      }
      if (use === 'join') {
        const at = s.item!;
        if (s.by) k.busy[s.by] = null;
        settle(k, s, join(held, at), t);
        return [{ n: 'join', who: a.who, spot: s.i, kind: (held.kind === 'pizza' ? at : held).kind }];
      }
      settle(k, s, held, t);
      return [{ n: use, who: a.who, spot: s.i, kind: held.kind }];
    }
    case 'work': {
      const s = k.spots[a.spot];
      if (!s || (s.by && s.by !== a.who) || !job(s, k.hands[a.who])) return null;
      if (s.by === a.who) return null;
      letGo(k, a.who, t);
      if (s.fire) s.work = 0;
      s.by = a.who;
      s.since = t;
      k.busy[a.who] = s.i;
      return [{ n: 'work', who: a.who, spot: s.i }];
    }
    case 'stop':
      if (k.busy[a.who] === null) return null;
      letGo(k, a.who, t);
      return [];
    case 'worked': {
      const s = k.spots[a.spot];
      if (!s?.by) return null;
      const who = s.by;
      k.busy[who] = null;
      s.by = null;
      s.work = 0;
      if (s.fire) {
        s.fire = false;
        s.since = t;
        if (s.item?.kind === 'pizza') s.item = { ...s.item, cooked: 'burnt' };
        return [{ n: 'doused', spot: s.i, who }];
      }
      if (!s.item) return null;
      if (s.item.kind === 'ball') {
        s.item = { id: s.item.id, kind: 'pizza', on: [], cooked: 'raw' };
        return [{ n: 'rolled', spot: s.i, who }];
      }
      s.item = { ...s.item, cut: true };
      return [{ n: 'cut', spot: s.i, who }];
    }
    case 'throw': {
      const item = k.hands[a.who];
      if (!item || item.kind === 'pizza' || item.kind === 'spray') return null;
      letGo(k, a.who, t);
      k.hands[a.who] = null;
      k.flying.push({ item, by: a.who, x0: a.x0, z0: a.z0, x1: a.x1, z1: a.z1, t0: t, t1: t + FLIGHT, who: a.to, spot: a.spot });
      return [{ n: 'throw', who: a.who }];
    }
    case 'land': {
      const f = k.flying.find((x) => x.item.id === a.id);
      if (!f) return null;
      k.flying = k.flying.filter((x) => x !== f);
      if (a.who && !k.hands[a.who]) {
        letGo(k, a.who, t);
        k.hands[a.who] = f.item;
        return [{ n: 'caught', who: a.who }];
      }
      const s = a.spot === undefined ? undefined : k.spots[a.spot];
      if (s && !s.fire) {
        if (s.kind === 'bin') return [{ n: 'bin', spot: s.i, kind: f.item.kind }];
        if (holds(s) && !s.item) {
          settle(k, s, f.item, t);
          return [{ n: 'put', spot: s.i, kind: f.item.kind }];
        }
        if (holds(s) && s.item && joins(f.item, s.item)) {
          if (s.by) k.busy[s.by] = null;
          settle(k, s, join(f.item, s.item), t);
          return [{ n: 'join', spot: s.i, kind: f.item.kind }];
        }
      }
      k.loose.push({ item: f.item, x: f.x1, z: f.z1 });
      return [{ n: 'fell', x: f.x1, z: f.z1 }];
    }
    case 'pick': {
      const l = k.loose.find((x) => x.item.id === a.id);
      if (!l || k.hands[a.who]) return null;
      letGo(k, a.who, t);
      k.loose = k.loose.filter((x) => x !== l);
      k.hands[a.who] = l.item;
      return [{ n: 'take', who: a.who, spot: -1, kind: l.item.kind }];
    }
    case 'order': {
      const o: Order = { id: k.next++, recipe: a.recipe, from: t, until: t + a.wait };
      k.orders.push(o);
      return [{ n: 'order', id: o.id }];
    }
    case 'late': {
      if (!k.orders.some((o) => o.id === a.id)) return null;
      k.orders = k.orders.filter((o) => o.id !== a.id);
      k.score = Math.max(0, k.score - 10);
      k.late++;
      k.streak = 0;
      return [{ n: 'late', id: a.id }];
    }
    case 'fire': {
      const s = k.spots[a.spot];
      if (!s || s.fire) return null;
      if (s.by) k.busy[s.by] = null;
      Object.assign(s, { fire: true, by: null, work: 0, since: t });
      if (s.item?.kind === 'pizza') s.item = { ...s.item, cooked: 'burnt' };
      return [{ n: 'fire', spot: s.i }];
    }
    case 'belt': {
      const at = (c: number, r: number) => k.spots.find((s) => s.col === c && s.row === r);
      let any = false;
      for (const dir of [1, -1] as const) {
        const row = k.spots.filter((s) => s.kind === 'belt' && s.dir === dir).sort((x, y) => (y.col - x.col) * dir);
        for (const s of row) {
          const to = at(s.col + dir, s.row);
          if (!s.item || !to || to.item || to.fire || !holds(to) || t - s.moved < BELT * 0.9) continue;
          settle(k, to, s.item, t);
          to.from = s.i;
          s.item = null;
          any = true;
        }
      }
      return any ? [] : null;
    }
    case 'cat':
      k.cat = a.path ? { path: a.path, mode: a.mode ?? 'in', spot: a.spot ?? null, t0: t, t1: t + (a.for ?? 0), mouth: k.cat?.mouth ?? null, from: a.from } : null;
      return [];
    case 'snatch': {
      const s = k.spots[a.spot];
      if (!k.cat || k.cat.mouth || !s?.item || s.fire || s.by) return null;
      k.cat.mouth = s.item;
      s.item = null;
      s.work = 0;
      return [{ n: 'steal', spot: s.i, kind: k.cat.mouth.kind }];
    }
    case 'cuddle': {
      // A cuddle is better than cheese: she lets go of what she took.
      if (!k.cat || k.cat.mode === 'cuddle') return null;
      const { mouth } = k.cat;
      const { x, z } = a.from;
      if (mouth) {
        const s = k.spots.find((q) => q.row * COLS + q.col === a.cell);
        if (s && !s.item && !s.fire && holds(s)) s.item = mouth;
        else if (!s) k.loose.push({ item: mouth, x, z });
      }
      k.cat = { path: [a.cell], mode: 'cuddle', spot: null, t0: t, t1: t + CUDDLE.for, mouth: null, from: a.from };
      k.score += CUDDLE.points;
      return [{ n: 'cuddle', who: a.who, x, z }];
    }
    case 'chaos':
      k.chaos = { kind: a.kind, until: a.until };
      return [{ n: 'chaos', kind: a.kind }];
    case 'calm':
      if (!k.chaos) return null;
      k.chaos = null;
      return [{ n: 'calm' }];
    case 'end':
      k.over = true;
      k.busy = { a: null, b: null };
      return [{ n: 'end' }];
  }
}
