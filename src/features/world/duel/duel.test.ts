import { describe, expect, it } from 'vitest';
import { random } from '../island/map';
import { byCat, HEART, KINDS, make, needleAt, plan, Try, verdict } from './rules';

const seeds = Array.from({ length: 60 }, (_, i) => i * 7919 + 3);

describe('fast duels', () => {
  it('plays every game before one returns, and never twice in a row', () => {
    for (const s of seeds) {
      const p = plan(s);
      expect(new Set(p.slice(0, KINDS.length)).size).toBe(KINDS.length);
      p.forEach((k, i) => i && expect(k).not.toBe(p[i - 1]));
      expect(plan(s)).toEqual(p);
    }
  });
  it('is the same on both phones', () => {
    for (const k of KINDS) for (const s of seeds.slice(0, 10)) expect(make(k, s, 0.5)).toEqual(make(k, s, 0.5));
  });
  it('asks questions that have one right answer', () => {
    for (const s of seeds)
      for (const heat of [0, 1]) {
        for (const k of ['odd', 'count', 'colour', 'memo'] as const) {
          const spec = make(k, s, heat);
          if (!('questions' in spec)) throw new Error(k);
          for (const q of spec.questions) {
            expect(q.right).toBeGreaterThanOrEqual(0);
            expect(q.right).toBeLessThan(q.options.length);
            if (k === 'odd') expect(q.options.filter((o) => o === q.options[q.right])).toHaveLength(1);
            if (k === 'count') expect(q.options[q.right]).toBe(String(q.show.filter((x) => x === HEART).length));
            if (k === 'memo') {
              expect(q.show).not.toContain(q.options[q.right]);
              expect(q.options.filter((o) => !q.show.includes(o))).toHaveLength(1);
              expect(new Set(q.options).size).toBe(q.options.length);
            }
          }
        }
        const pop = make('pop', s, heat);
        if (pop.kind === 'pop') expect(pop.drops.filter((d) => !d.bad).length).toBeGreaterThan(8);
        const h = make('hearts', s, heat);
        if (h.kind === 'hearts') expect(h.faces.filter((f) => f === HEART)).toHaveLength(6);
      }
  });
  it('punishes a false start and rewards the quicker hand', () => {
    const spec = make('draw', 5);
    if (spec.kind !== 'draw') throw new Error();
    const [early, quick, slow] = [new Try(spec), new Try(spec), new Try(spec)];
    expect(early.press(spec.at - 0.05)).toBe('bad');
    expect(quick.press(spec.at + 0.21)).toBe('good');
    slow.press(spec.at + 0.35);
    expect(early.done?.early).toBe(true);
    expect(verdict(quick.done!, slow.done!)).toBe('me');
    expect(verdict(early.done!, slow.done!)).toBe('you');
    const never = new Try(spec);
    never.tick(spec.limit + 0.01);
    expect(verdict(never.done!, early.done!)).toBe('both');
  });
  it('counts hearts once each', () => {
    const spec = make('hearts', 11);
    if (spec.kind !== 'hearts') throw new Error();
    const all = new Try(spec);
    const greedy = new Try(spec);
    spec.faces.forEach((f, i) => {
      const t = (i + 0.4) * spec.pace;
      if (f === HEART) {
        expect(all.press(t)).toBe('good');
        expect(all.press(t + 0.05)).toBe(null);
      }
      greedy.press(t);
    });
    all.tick(spec.limit);
    greedy.tick(spec.limit);
    expect(all.done?.n).toBe(6);
    expect(verdict(all.done!, greedy.done!)).toBe('me');
  });
  it('stops the needle where one sees it', () => {
    const spec = make('needle', 4);
    if (spec.kind !== 'needle') throw new Error();
    const good = new Try(spec);
    // Exactly in the middle, three times.
    for (let k = 1; k < 4; k++) good.press((Math.PI * 4 * k - spec.phase) / spec.speed);
    expect(good.done?.pct).toBe(100);
    expect(needleAt(spec, 0)).toBeCloseTo(Math.sin(spec.phase));
    const bad = new Try(spec);
    for (let k = 1; k < 4; k++) bad.press((Math.PI * (4 * k + 0.5) - spec.phase) / spec.speed);
    expect(bad.done?.pct).toBe(0);
    expect(verdict(good.done!, bad.done!)).toBe('me');
  });
  it('gives answers their worth: right before quick', () => {
    const spec = make('colour', 9);
    if (!('questions' in spec)) throw new Error();
    const [sure, hasty] = [new Try(spec), new Try(spec)];
    spec.questions.forEach((q, i) => {
      sure.choose(i * 2 + 1, q.right);
      hasty.choose(i * 0.2 + 0.1, i === 0 ? (q.right + 1) % 4 : q.right);
    });
    expect(sure.done?.n).toBe(5);
    expect(hasty.done?.n).toBe(4);
    expect(verdict(sure.done!, hasty.done!)).toBe('me');
  });
  it('waits until a picture is gone', () => {
    const spec = make('memo', 9);
    if (!('questions' in spec)) throw new Error();
    const t = new Try(spec);
    expect(t.choose(0.5, spec.questions[0].right)).toBe(null);
    expect(t.hidden(0.5)).toBeGreaterThan(1);
    expect(t.choose(spec.questions[0].look! + 0.1, spec.questions[0].right)).toBe('good');
    expect(t.hidden(spec.questions[0].look! + 0.2)).toBeGreaterThan(1);
  });
  it('starts a row of arrows over after a slip', () => {
    const spec = make('arrows', 2);
    if (spec.kind !== 'arrows') throw new Error();
    const t = new Try(spec);
    const row = spec.rows[0];
    t.arrow(1, row[0]);
    expect(t.arrow(1.1, ((row[1] + 1) % 4) as 0)).toBe('bad');
    expect(t.inside).toBe(0);
    let at = 2;
    for (const r of spec.rows) for (const d of r) expect(t.arrow((at += 0.1), d)).toBe('good');
    expect(t.done?.n).toBe(3);
  });
  it('pops what is there and nothing else', () => {
    const spec = make('pop', 21);
    if (spec.kind !== 'pop') throw new Error();
    const t = new Try(spec);
    expect(t.pop(spec.drops[0].at - 0.1, 0)).toBe(null);
    expect(t.pop(spec.drops[0].at + 0.1, 0)).toBe('good');
    expect(t.pop(spec.drops[0].at + 0.2, 0)).toBe(null);
    expect(t.n).toBe(1);
  });
  it('gives the cat a fair paw: better with skill, and never out of time', () => {
    const wins = (a: number, b: number) => {
      let [x, y] = [0, 0];
      for (const k of KINDS)
        for (const s of seeds) {
          const spec = make(k, s, 0.4);
          const r = random(s + 1);
          const p = byCat(spec, a, r);
          const q = byCat(spec, b, r);
          expect(p.at).toBeLessThanOrEqual(spec.limit + 3);
          const w = verdict(p.got, q.got);
          if (w === 'me') x++;
          if (w === 'you') y++;
        }
      return x / (x + y);
    };
    expect(wins(0.9, 0.2)).toBeGreaterThan(0.72);
    expect(Math.abs(wins(0.5, 0.5) - 0.5)).toBeLessThan(0.07);
  });
});
