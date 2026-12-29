import { describe, expect, it } from 'vitest';
import { random } from '../island/map';
import { advice, type Hard, isDone, KINDS, make, needles, parts, plan, press, type Puzzle, type PuzzleOf, RANKS, rest, SLACK, starsFor, type State, steps, TURNS, WAYS } from './rules';

const HARD: Hard[] = [0, 1, 2];
const some = (f: (p: Puzzle, seed: number, hard: Hard) => void, kinds = KINDS as readonly Puzzle['kind'][]) => {
  for (const kind of kinds) for (const hard of HARD) for (let seed = 1; seed <= 60; seed++) f(make(kind, 'a', random(seed * 77), hard), seed, hard);
};
/** Someone who sees both rooms. */
function solve(p: Puzzle): string[] {
  switch (p.kind) {
    case 'maze': {
      const d = steps(p.n, p.open, p.to);
      const out: string[] = [];
      for (let c = p.from; c !== p.to;) {
        const w = WAYS.find((x) => p.open[c] & x.bit && d[c + x.dx + x.dy * p.n] === d[c] - 1)!;
        out.push(w.id);
        c += w.dx + w.dy * p.n;
      }
      return out;
    }
    case 'valves': {
      for (let a = 0; a <= TURNS; a++)
        for (let b = 0; b <= TURNS; b++) for (let c = 0; c <= TURNS; c++) if (isDone(p, [a, b, c])) return [...Array(a).fill('0+'), ...Array(b).fill('1+'), ...Array(c).fill('2+')];
      return [];
    }
    case 'safe':
      return p.order.reduce<{ at: number; out: string[] }>(({ at, out }, t) => ({ at: p.digits[t], out: [...out, ...Array((p.digits[t] - at + 10) % 10).fill('right'), 'ok'] }), { at: 0, out: [] })
        .out;
    case 'clock': {
      const f = p.faces.find((x) => x.mark === p.mark)!;
      return [...Array(f.h).fill('h+'), ...Array(f.m / p.step).fill('m+'), 'ok'];
    }
    case 'runes':
      return p.seq.map(String);
    case 'stars':
      return p.line.map(String);
    case 'bells':
      return p.tune.map(String);
  }
}
const play = (p: Puzzle, moves: string[], s: State = rest(p)) => moves.reduce((x, m) => press(p, x, m).s, s);

describe('the locks of the tower', () => {
  it('can all be opened, and are shut to begin with', () => {
    some((p) => {
      expect(isDone(p, rest(p))).toBe(false);
      const moves = solve(p);
      expect(moves.length).toBeGreaterThan(1);
      for (const m of moves) expect(parts(p)).toContain(m);
      const almost = play(p, moves.slice(0, -1));
      expect(isDone(p, almost)).toBe(false);
      expect(press(p, almost, moves.at(-1)!).hit).toBe('done');
    });
  });
  it('open for those who follow the advice, from anywhere', () => {
    some((p, seed) => {
      const r = random(seed);
      let s = rest(p);
      for (let i = 0; i < 12 && !isDone(p, s); i++) s = press(p, s, parts(p)[Math.floor(r() * parts(p).length)]).s;
      let n = 0;
      for (let a = advice(p, s); a; a = advice(p, s)) {
        s = press(p, s, a).s;
        expect(++n).toBeLessThan(60);
      }
      expect(isDone(p, s)).toBe(true);
    });
  });
  it('stay open once opened', () => {
    some((p) => {
      const open = play(p, solve(p));
      for (const x of parts(p)) expect(press(p, open, x)).toEqual({ s: open, hit: 'done' });
    });
  });
  it('are small enough to travel often', () => some((p) => expect(JSON.stringify(play(p, solve(p))).length).toBeLessThan(24)));

  it('lead the marble along open ways only, and back to the start in the harder ones', () => {
    some(
      (p, _s, hard) => {
        const m = p as PuzzleOf<'maze'>;
        // Every place can be reached.
        expect(Math.min(...steps(m.n, m.open, m.from))).toBe(0);
        const shut = WAYS.find((w) => !(m.open[m.from] & w.bit))!;
        expect(press(m, rest(m), shut.id)).toEqual({ s: [m.from, 1], hit: 'wrong' });
        const one = solve(m)[0];
        const s = play(m, [one]);
        const wall = WAYS.find((w) => !(m.open[s[0]] & w.bit));
        if (wall) expect(press(m, s, wall.id).s[0]).toBe(hard ? m.from : s[0]);
      },
      ['maze'],
    );
  });
  it('never leave a needle beyond its dial, and move some needle with every valve', () => {
    some(
      (p) => {
        const v = p as PuzzleOf<'valves'>;
        for (const g of v.goal) expect(g > SLACK && g < 10 - SLACK).toBe(true);
        for (let j = 0; j < 3; j++) {
          const before = needles(v, [4, 4, 4]);
          const after = needles(
            v,
            [4, 4, 4].map((x, i) => (i === j ? 5 : x)),
          );
          expect(after.some((x, i) => Math.abs(x - before[i]) > 0.3)).toBe(true);
        }
      },
      ['valves'],
    );
  });
  it('start over after a wrong stone, unless it was the first of a new try', () => {
    const p: Puzzle = { machine: 'a', kind: 'runes', board: [0, 1, 2, 3, 4, 5, 6, 7, 8], seq: [2, 5, 2, 7] };
    expect(press(p, [2], '4')).toEqual({ s: [0], hit: 'wrong' });
    expect(press(p, [1], '2')).toEqual({ s: [1], hit: 'wrong' });
    expect(press(p, [2], '2')).toEqual({ s: [3], hit: 'right' });
  });
  it('do not give the time away: a wrong one only brings the cuckoo out', () => {
    const p: Puzzle = { machine: 'a', kind: 'clock', mark: 3, step: 6, faces: [{ mark: 3, h: 4, m: 6 }] };
    expect(press(p, [4, 0], 'ok')).toEqual({ s: [4, 0], hit: 'wrong' });
    expect(press(p, [4, 6], 'h+').hit).toBe('step');
    expect(press(p, [4, 6], 'ok').hit).toBe('done');
  });
  it('cannot be guessed quickly from the machine alone', () => {
    // Many random touches from someone who never asks: hardly any lock opens.
    const open: Record<string, number> = {};
    some((p, seed, hard) => {
      if (!hard) return;
      const r = random(seed);
      let s = rest(p);
      const can = parts(p);
      for (let i = 0; i < 60; i++) s = press(p, s, can[Math.floor(r() * can.length)]).s;
      if (isDone(p, s)) open[p.kind] = (open[p.kind] ?? 0) + 1;
    });
    for (const k of KINDS) expect(open[k] ?? 0, k).toBeLessThan(120 * 0.12);
  });
});

describe('an evening in the tower', () => {
  it('is the same on both phones and different every time', () => {
    for (const { id } of RANKS) expect(plan(42, id, true)).toEqual(plan(42, id, true));
    expect(new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(plan(s, 'adventurer', true)))).size).toBe(6);
  });
  it('gives every lock a machine in one room and its clue in the other', () => {
    for (const { id, locks } of RANKS)
      for (const duo of [true, false])
        for (let seed = 0; seed < 200; seed++) {
          const p = plan(seed, id, duo);
          expect(p.locks).toHaveLength(locks);
          expect(new Set(p.locks.map((l) => l.kind)).size).toBe(locks);
          p.locks.forEach((l, i) => {
            const [m, c] = [p.halves.find((h) => h.lock === i && !h.clue)!, p.halves.find((h) => h.lock === i && h.clue)!];
            expect(m.side).toBe(l.machine);
            expect(c.side).not.toBe(l.machine);
          });
          // Nothing stands on top of something else.
          expect(new Set(p.halves.map((h) => h.side + h.slot)).size).toBe(p.halves.length);
          // Both have about as much to do.
          const a = p.locks.filter((l) => l.machine === 'a').length;
          expect(Math.abs(a - (locks - a))).toBeLessThan(2);
          if (!duo) expect(p.locks.some((l) => l.kind === 'valves')).toBe(false);
          else expect(p.locks.some((l) => l.kind === 'valves' || l.kind === 'maze')).toBe(true);
        }
  });
  it('rewards quick ones', () => {
    expect([100, 300, 2000].map((x) => starsFor('novice', x))).toEqual([3, 2, 1]);
  });
});
