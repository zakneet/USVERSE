import { random } from '../island/map';

/**
 * Two rooms, one wall between them. Every lock has a machine in one room and
 * its clue in the other: neither is of any use alone. Numbers only.
 */
export type Side = 'a' | 'b';
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

/** Each colour goes with a shape, so that nobody has to tell them apart by hue. */
export const TINTS = ['heart', 'star', 'clover', 'drop', 'ring', 'gem'] as const;
export const GLYPHS = ['sun', 'moon', 'key', 'crown', 'anchor', 'cat', 'fish', 'bell', 'tree', 'umbrella', 'mushroom', 'boat'] as const;

export const KINDS = ['maze', 'valves', 'safe', 'runes', 'clock', 'stars', 'bells'] as const;
export type Kind = (typeof KINDS)[number];
export type Hard = 0 | 1 | 2;
export type Face = { mark: number; h: number; m: number };

export type Puzzle = { machine: Side } & (
  | { kind: 'maze'; n: number; open: number[]; from: number; to: number; back: boolean }
  | { kind: 'valves'; mix: number[][]; base: number[]; goal: number[] }
  | { kind: 'safe'; order: number[]; digits: number[] }
  | { kind: 'runes'; board: number[]; seq: number[] }
  | { kind: 'clock'; mark: number; faces: Face[]; step: number }
  | { kind: 'stars'; n: number; line: number[] }
  | { kind: 'bells'; n: number; tune: number[] }
);
export type PuzzleOf<K extends Kind> = Extract<Puzzle, { kind: K }>;

/** A machine at any moment is a few numbers: small enough to travel often. */
export type State = number[];
/** What a touch did: turned something, was right, was wrong, or opened the lock. */
export type Hit = 'step' | 'right' | 'wrong' | 'done';

type Rnd = () => number;
const pick = <T>(r: Rnd, a: readonly T[]): T => a[Math.floor(r() * a.length)];
export function shuffle<T>(r: Rnd, a: readonly T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

// ─────────── the marble under dark glass
/** North, east, south, west: the bit of an open side, and the way there. */
export const WAYS = [
  { id: 'n', bit: 1, dx: 0, dy: -1, back: 4 },
  { id: 'e', bit: 2, dx: 1, dy: 0, back: 8 },
  { id: 's', bit: 4, dx: 0, dy: 1, back: 1 },
  { id: 'w', bit: 8, dx: -1, dy: 0, back: 2 },
] as const;
const next = (n: number, c: number, w: (typeof WAYS)[number]) => {
  const x = (c % n) + w.dx;
  const y = Math.floor(c / n) + w.dy;
  return x < 0 || y < 0 || x >= n || y >= n ? -1 : y * n + x;
};
/** Steps from a place to every other one. */
export function steps(n: number, open: readonly number[], from: number): number[] {
  const d = Array<number>(n * n).fill(-1);
  d[from] = 0;
  const line = [from];
  for (const c of line)
    for (const w of WAYS) {
      if (!(open[c] & w.bit)) continue;
      const o = next(n, c, w);
      if (d[o] < 0) {
        d[o] = d[c] + 1;
        line.push(o);
      }
    }
  return d;
}
function maze(r: Rnd, hard: Hard) {
  const n = 4 + hard + 1;
  const open = Array<number>(n * n).fill(0);
  const join = (c: number, w: (typeof WAYS)[number]) => {
    open[c] |= w.bit;
    open[next(n, c, w)] |= w.back;
  };
  const seen = new Set([Math.floor(r() * n * n)]);
  const trail = [...seen];
  while (trail.length) {
    const c = trail[trail.length - 1];
    const free = WAYS.filter((w) => next(n, c, w) >= 0 && !seen.has(next(n, c, w)));
    if (!free.length) {
      trail.pop();
      continue;
    }
    const w = pick(r, free);
    join(c, w);
    seen.add(next(n, c, w));
    trail.push(next(n, c, w));
  }
  // A few shortcuts: more than one way leads there.
  for (let i = 0; i < hard + 1; i++) {
    const c = Math.floor(r() * n * n);
    const w = pick(r, WAYS);
    if (next(n, c, w) >= 0) join(c, w);
  }
  const from = pick(r, [0, n - 1, n * (n - 1), n * n - 1]);
  const d = steps(n, open, from);
  const far = Math.max(...d);
  const to = pick(
    r,
    upTo(n * n).filter((c) => d[c] >= Math.max(n, far * 0.7)),
  );
  return { kind: 'maze' as const, n, open, from, to, back: hard > 0 };
}

// ─────────── the boiler
export const TURNS = 8;
/** How far off a needle may be. The dials go from 0 to 10. */
export const SLACK = 0.55;
export const needles = (p: PuzzleOf<'valves'>, s: State) => p.mix.map((row, i) => Math.max(0, Math.min(10, p.base[i] + row.reduce((a, k, j) => a + k * s[j], 0))));
function valves(r: Rnd, hard: Hard) {
  for (;;) {
    // Which valve moves which needle is for the two of them to find out.
    const to = shuffle(r, [0, 1, 2]);
    const side = shuffle(r, [0, 1, 2]);
    const mix: number[][] = upTo(3).map((i) => upTo(3).map((j) => (to[j] === i ? (hard ? 0.95 : 1.1) : 0)));
    if (hard) mix[(to[side[0]] + 1) % 3][side[0]] = 0.45;
    if (hard) mix[(to[side[1]] + 2) % 3][side[1]] = hard > 1 ? -0.5 : 0.45;
    if (hard > 1) mix[(to[side[2]] + 1) % 3][side[2]] = -0.45;
    const base = mix.map((row) => (row.some((k) => k < 0) ? 3 : 0.4));
    const p: PuzzleOf<'valves'> = { machine: 'a', kind: 'valves', mix, base, goal: [0, 0, 0] };
    const turn = upTo(3).map(() => 2 + Math.floor(r() * (TURNS - 2)));
    p.goal = needles(p, turn);
    const rest = needles(p, [0, 0, 0]);
    if (p.goal.every((g, i) => g > 1 && g < 9 && Math.abs(g - rest[i]) > 1)) return { kind: p.kind, mix, base, goal: p.goal };
  }
}

// ─────────── the safe
function safe(r: Rnd, hard: Hard) {
  const shown = shuffle(r, upTo(6)).slice(0, 4 + hard);
  const nums = shuffle(r, upTo(10));
  const digits = upTo(6).map((i) => (shown.includes(i) ? nums[i] : -1));
  let order = shuffle(r, shown).slice(0, 3 + (hard ? 1 : 0));
  // The hardest one asks for a colour twice.
  if (hard > 1) order = [...order, order[Math.floor(r() * 3)]];
  // The dial rests on zero: that one is never first.
  if (digits[order[0]] === 0) order.reverse();
  return { kind: 'safe' as const, order, digits };
}

// ─────────── stones, clocks, stars and bells
function sequence(r: Rnd, of: number, length: number, near = of): number[] {
  for (;;) {
    const out = [Math.floor(r() * of)];
    while (out.length < length) {
      const last = out[out.length - 1];
      const can = upTo(of).filter((i) => i !== last && Math.abs(i - last) <= near && out.filter((x) => x === i).length < 2);
      if (!can.length) break;
      out.push(pick(r, can));
    }
    if (out.length === length) return out;
  }
}
const runes = (r: Rnd, hard: Hard) => ({ kind: 'runes' as const, board: shuffle(r, upTo(GLYPHS.length)).slice(0, 9), seq: sequence(r, 9, 4 + hard) });
const bells = (r: Rnd, hard: Hard) => ({ kind: 'bells' as const, n: hard > 1 ? 6 : 5, tune: sequence(r, hard > 1 ? 6 : 5, 4 + hard, 2) });
function clock(r: Rnd, hard: Hard) {
  const step = [6, 3, 1][hard];
  const marks = shuffle(r, upTo(GLYPHS.length)).slice(0, [3, 4, 6][hard]);
  const faces: Face[] = [];
  for (const mark of marks)
    for (;;) {
      // The clock itself stands at twelve.
      const f = { mark, h: 1 + Math.floor(r() * 11), m: Math.floor((r() * 12) / step) * step };
      if (!faces.some((o) => o.h === f.h && o.m === f.m)) {
        faces.push(f);
        break;
      }
    }
  return { kind: 'clock' as const, mark: pick(r, marks), faces, step };
}
function stars(r: Rnd, hard: Hard) {
  const n = hard > 1 ? 5 : 4;
  for (;;) {
    const line = [Math.floor(r() * n * n)];
    while (line.length < 5 + hard + (hard > 1 ? 1 : 0)) {
      const c = line[line.length - 1];
      const can = upTo(n * n).filter((o) => {
        const dx = Math.abs((o % n) - (c % n));
        const dy = Math.abs(Math.floor(o / n) - Math.floor(c / n));
        // Never a line straight over another place: one could not tell whether that one shines.
        return !line.includes(o) && dx <= 2 && dy <= 2 && !(dx % 2 === 0 && dy % 2 === 0);
      });
      if (!can.length) break;
      line.push(pick(r, can));
    }
    if (line.length >= 5 + hard) return { kind: 'stars' as const, n, line };
  }
}

const MAKE = { maze, valves, safe, runes, clock, stars, bells };
export const make = (kind: Kind, machine: Side, r: Rnd, hard: Hard): Puzzle => ({ machine, ...MAKE[kind](r, hard) }) as Puzzle;

/** The machine before anyone touched it. */
export function rest(p: Puzzle): State {
  switch (p.kind) {
    case 'maze':
      return [p.from, 0];
    case 'valves':
      return [0, 0, 0];
    case 'safe':
      return [0, 0];
    case 'clock':
      return [0, 0];
    default:
      return [0];
  }
}
/** What can be touched on it. */
export function parts(p: Puzzle): string[] {
  switch (p.kind) {
    case 'maze':
      return WAYS.map((w) => w.id);
    case 'valves':
      return ['0-', '0+', '1-', '1+', '2-', '2+'];
    case 'safe':
      return ['left', 'right', 'ok'];
    case 'clock':
      return ['h-', 'h+', 'm-', 'm+', 'ok'];
    case 'runes':
      return p.board.map((_, i) => String(i));
    case 'stars':
      return upTo(p.n * p.n).map(String);
    case 'bells':
      return upTo(p.n).map(String);
  }
}
export const maskOf = (line: readonly number[]) => line.reduce((m, c) => m | (1 << c), 0);

export function isDone(p: Puzzle, s: State): boolean {
  switch (p.kind) {
    case 'maze':
      return s[0] === p.to;
    case 'valves':
      return needles(p, s).every((v, i) => Math.abs(v - p.goal[i]) <= SLACK);
    case 'safe':
      return s[1] >= p.order.length;
    case 'clock': {
      const f = p.faces.find((x) => x.mark === p.mark)!;
      return s[2] === 1 && s[0] === f.h && s[1] === f.m;
    }
    case 'runes':
      return s[0] >= p.seq.length;
    case 'stars':
      return s[0] === maskOf(p.line);
    case 'bells':
      return s[0] >= p.tune.length;
  }
}

const row = (seq: readonly number[], at: number, i: number): { s: State; hit: Hit } => {
  if (seq[at] === i) return { s: [at + 1], hit: at + 1 === seq.length ? 'done' : 'right' };
  // Wrong, but it may be the beginning of a new try.
  return { s: [seq[0] === i ? 1 : 0], hit: 'wrong' };
};
/** Touches a part of a machine. */
export function press(p: Puzzle, s: State, part: string): { s: State; hit: Hit } {
  if (isDone(p, s)) return { s, hit: 'done' };
  const i = parseInt(part, 10);
  const out = ((): { s: State; hit: Hit } => {
    switch (p.kind) {
      case 'maze': {
        const w = WAYS.find((x) => x.id === part);
        if (!w) return { s, hit: 'step' };
        if (p.open[s[0]] & w.bit) return { s: [next(p.n, s[0], w), s[1]], hit: 'step' };
        return { s: [p.back ? p.from : s[0], s[1] + 1], hit: 'wrong' };
      }
      case 'valves': {
        const v = Math.max(0, Math.min(TURNS, s[i] + (part.endsWith('+') ? 1 : -1)));
        return { s: s.map((x, j) => (j === i ? v : x)), hit: 'step' };
      }
      case 'safe': {
        if (part !== 'ok') return { s: [(s[0] + (part === 'right' ? 1 : 9)) % 10, s[1]], hit: 'step' };
        return p.digits[p.order[s[1]]] === s[0] ? { s: [s[0], s[1] + 1], hit: 'right' } : { s: [s[0], 0], hit: 'wrong' };
      }
      case 'clock': {
        const d = part.endsWith('+') ? 1 : -1;
        if (part[0] === 'h') return { s: [(s[0] + d + 12) % 12, s[1]], hit: 'step' };
        if (part[0] === 'm') return { s: [s[0], (s[1] + d * p.step + 12) % 12], hit: 'step' };
        const right = isDone(p, [s[0], s[1], 1]);
        return { s: right ? [s[0], s[1], 1] : s, hit: right ? 'done' : 'wrong' };
      }
      case 'stars':
        return { s: [s[0] ^ (1 << i)], hit: 'step' };
      case 'runes':
        return row(p.seq, s[0], i);
      case 'bells':
        return row(p.tune, s[0], i);
    }
  })();
  return isDone(p, out.s) ? { s: out.s, hit: 'done' } : out;
}

/** The next right touch, for those who ask for help. */
export function advice(p: Puzzle, s: State): string | null {
  if (isDone(p, s)) return null;
  const turn = (from: number, to: number, of: number, less: string, more: string) => ((to - from + of) % of <= of / 2 ? more : less);
  switch (p.kind) {
    case 'maze': {
      const d = steps(p.n, p.open, p.to);
      return WAYS.find((w) => p.open[s[0]] & w.bit && d[next(p.n, s[0], w)] < d[s[0]])!.id;
    }
    case 'valves': {
      let best: number[] | null = null;
      let least = Infinity;
      for (let c = 0; c < (TURNS + 1) ** 3; c++) {
        const v = [c % (TURNS + 1), Math.floor(c / (TURNS + 1)) % (TURNS + 1), Math.floor(c / (TURNS + 1) ** 2)];
        const far = v.reduce((a, x, i) => a + Math.abs(x - s[i]), 0);
        if (far < least && isDone(p, v)) [best, least] = [v, far];
      }
      const i = best!.findIndex((x, j) => x !== s[j]);
      return `${i}${best![i] > s[i] ? '+' : '-'}`;
    }
    case 'safe': {
      const to = p.digits[p.order[s[1]]];
      return to === s[0] ? 'ok' : turn(s[0], to, 10, 'left', 'right');
    }
    case 'clock': {
      const f = p.faces.find((x) => x.mark === p.mark)!;
      return f.h !== s[0] ? turn(s[0], f.h, 12, 'h-', 'h+') : f.m !== s[1] ? turn(s[1], f.m, 12, 'm-', 'm+') : 'ok';
    }
    case 'stars': {
      const wrong = maskOf(p.line) ^ s[0];
      return String(upTo(p.n * p.n).find((i) => (wrong >> i) & 1));
    }
    case 'runes':
      return String(p.seq[s[0]]);
    case 'bells':
      return String(p.tune[s[0]]);
  }
}

// ─────────── a whole evening in the tower
export type Rank = 'novice' | 'adventurer' | 'master';
export const RANKS: readonly { id: Rank; locks: number; hard: Hard; stars: [number, number] }[] = [
  { id: 'novice', locks: 3, hard: 0, stars: [210, 360] },
  { id: 'adventurer', locks: 5, hard: 1, stars: [420, 660] },
  { id: 'master', locks: 6, hard: 2, stars: [600, 900] },
];
export const rankOf = (id: unknown) => RANKS.find((r) => r.id === id) ?? RANKS[0];
export const starsFor = (rank: Rank, time: number) => (time <= rankOf(rank).stars[0] ? 3 : time <= rankOf(rank).stars[1] ? 2 : 1);

/** Where things can stand in each room: along the back wall, along the side wall, or in the middle. */
export const SLOTS = ['n1', 'n2', 'n3', 'w1', 'w2', 't'] as const;
export type Slot = (typeof SLOTS)[number];
export type Half = { lock: number; kind: Kind; clue: boolean; side: Side; slot: Slot };
/** Things that look good from all around may stand in the middle; the first of them does. */
const FREE = (h: Omit<Half, 'slot'>) => (h.clue ? (h.kind === 'bells' ? 2 : 0) : h.kind === 'maze' ? 3 : h.kind === 'runes' || h.kind === 'stars' ? 1 : 0);

export type Plan = { locks: Puzzle[]; halves: Half[] };
/** Everything of an evening follows from one number: both phones build the same rooms. */
export function plan(seed: number, rank: Rank, duo: boolean): Plan {
  const { locks: count, hard } = rankOf(rank);
  const r = random(seed);
  // The boiler needs someone at the valves and someone at the dials, at once.
  const pool = KINDS.filter((k) => duo || k !== 'valves');
  for (;;) {
    const kinds = shuffle(r, pool).slice(0, count);
    // With two, at least one lock where one sees and the other acts.
    if (duo && !kinds.includes('maze') && !kinds.includes('valves')) continue;
    const first: Side = r() < 0.5 ? 'a' : 'b';
    const locks = kinds.map((k, i) => make(k, i % 2 ? other(first) : first, r, hard));
    const halves: Half[] = [];
    for (const side of ['a', 'b'] as const) {
      const mine = locks.flatMap((p, lock) => [{ lock, kind: p.kind, clue: p.machine !== side, side }]);
      const mid = [...mine].sort((x, y) => FREE(y) - FREE(x))[0];
      const wall = shuffle(
        r,
        mine.filter((h) => h !== mid || !FREE(mid)),
      );
      // The back wall is seen best.
      const at: Slot[] = wall.length <= 3 ? shuffle(r, ['n1', 'n2', 'n3']) : [...shuffle(r, ['n1', 'n2', 'n3'] as Slot[]), ...shuffle(r, ['w1', 'w2'] as Slot[])];
      wall.forEach((h, i) => halves.push({ ...h, slot: at[i] }));
      if (FREE(mid)) halves.push({ ...mid, slot: 't' });
    }
    if (halves.every((h) => h.slot)) return { locks, halves };
  }
}
