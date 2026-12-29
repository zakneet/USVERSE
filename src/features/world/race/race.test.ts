import { describe, expect, it } from 'vitest';
import { edgeAt, groundHeight, random } from '../island/map';
import type { Packet } from '../net/flow';
import { CHARGE, CRUISE, hurt, type News, racer } from './fly';
import { Pilot } from './pilot';
import { LAPS, Race, type RaceOptions } from './race';
import { type CourseId, COURSES, layOut, roomAt, Track } from './track';

const quiet = { fast: () => undefined, send: () => undefined, direct: () => true };
const options = (o: Partial<RaceOptions> = {}): RaceOptions => ({ course: 'tour', back: false, seed: 7, rival: null, leads: true, ...o });

/** Flies a whole race with a pilot in my seat. */
function whole(o: Partial<RaceOptions>, skill: number, seed = 1) {
  const r = new Race(options(o), quiet);
  const p = new Pilot(skill, random(seed));
  const news: News[] = [];
  r.onNews = (n, who) => who === 'me' && news.push(n);
  let t = -1;
  for (; t < 220 && !r.over(t); t += 1 / 30) r.update(1 / 30, t, p.think(r.me, t, 1 / 30, { track: r.track, things: r.things, puffs: r.puffs, gap: r.gap, chased: r.kisses.some((k) => !k.mine) }));
  return { r, news, t };
}

describe.each(COURSES.map((c) => c.id))('the way %s', (id: CourseId) => {
  const course = COURSES.find((c) => c.id === id)!;
  it.each([false, true])('is a closed, soft line clear of the island (back: %s)', (back) => {
    const t = new Track(course, back);
    expect(t.length).toBeGreaterThan(450);
    const PT = [0, 0.02, 0.06, 0.14, 0.26, 0.42, 0.6, 0.78, 0.92, 1];
    const PR = [1, 1.012, 1, 0.965, 0.88, 0.7, 0.47, 0.27, 0.11, 0];
    const rock = (d: number) => {
      const i = Math.max(
        1,
        PT.findIndex((p) => p >= Math.min(1, d)),
      );
      return PR[i - 1] + ((Math.min(1, d) - PT[i - 1]) / (PT[i] - PT[i - 1])) * (PR[i] - PR[i - 1]);
    };
    let last = t.at(t.length - 1);
    let [px, py, pz] = [last.x, last.y, last.z];
    for (let s = 0; s < t.length; s += 1) {
      const f = t.at(s);
      expect(Math.hypot(f.x - px, f.y - py, f.z - pz)).toBeLessThan(2.2);
      [px, py, pz] = [f.x, f.y, f.z];
      // The whole width fits into every bend.
      expect(1 / Math.max(1e-4, Math.abs(f.k))).toBeGreaterThan(f.r * 1.7);
      // Right, up and ahead stand square.
      expect(Math.abs(f.rx * f.tx + f.rz * f.tz)).toBeLessThan(1e-6);
      expect(f.ux * f.tx + f.uy * f.ty + f.uz * f.tz).toBeCloseTo(0, 5);
      expect(f.uy).toBeGreaterThan(0.8);
      for (let a = 0; a < 6.28; a += 0.5) {
        const p = t.point(s, Math.cos(a) * f.r, Math.sin(a) * f.r, { x: 0, y: 0, z: 0 });
        const r = Math.hypot(p.x, p.z);
        const e = edgeAt(Math.atan2(p.x, p.z));
        if (p.y <= 0) expect(r).toBeGreaterThan(e * rock(-p.y / 24) * 1.16 + 1.4);
        else if (r < e + 2) expect(p.y - groundHeight(p.x, p.z)).toBeGreaterThan(7.5);
      }
    }
    last = t.at(0);
    expect(t.at(t.length).x).toBeCloseTo(last.x, 3);
  });

  it('has something to do everywhere, the same on both phones', () => {
    for (const seed of [1, 2, 3, 99, 123456]) {
      const t = new Track(course);
      const a = layOut(t, seed);
      expect(a).toEqual(layOut(new Track(course), seed));
      expect(a.map((x) => x.i)).toEqual(a.map((_, i) => i));
      for (const q of a) expect(Math.hypot(q.u, q.v)).toBeLessThan(roomAt(t, q.s, t.at(q.s).r) + 0.1);
      expect(a.filter((x) => x.kind === 'gift').length).toBeGreaterThanOrEqual(3);
      expect(a.filter((x) => x.kind === 'ring').length).toBeGreaterThanOrEqual(2);
      expect(a.filter((x) => x.kind === 'heart').length).toBeGreaterThan(25);
    }
  });

  it('three stars are for good pilots, and in reach', () => {
    const times = (skill: number) => [1, 2, 3, 4].map((k) => whole({ course: id, seed: k * 31, rival: 'mochi', skill: 0.4 }, skill, k).r.me.done!);
    const [good, poor] = [times(1), times(0)];
    if (process.env.TELL) console.log(id, 'good', good.map((x) => x.toFixed(1)).join(' '), 'poor', poor.map((x) => x.toFixed(1)).join(' '));
    expect(Math.min(...good)).toBeLessThan(course.stars[0]);
    expect(Math.max(...good)).toBeLessThan(course.stars[1]);
    const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length;
    expect(mean(poor)).toBeGreaterThan(mean(good));
    // Straight on without a turbo is not enough.
    expect((new Track(course).length * LAPS) / CRUISE).toBeGreaterThan(course.stars[1]);
  });
});

describe('flying', () => {
  it('hearts fill the turbo, the turbo makes fast', () => {
    const r = new Race(options(), quiet);
    r.me.hearts = CHARGE;
    r.me.speed = 25;
    r.update(0.03, 1, { x: 0, y: 0, turbo: true });
    expect(r.me.hearts).toBe(0);
    for (let t = 1; t < 1.8; t += 0.03) r.update(0.03, t, { x: 0, y: 0 });
    expect(r.me.speed).toBeGreaterThan(31);
  });
  it('a roll saves from kisses, a bubble from everything, once', () => {
    const news: News[] = [];
    const tell = (n: News) => void news.push(n);
    const r = racer();
    r.roll = 0.3;
    expect(hurt(r, 'kiss', tell)).toBe('miss');
    r.roll = 0;
    r.shield = 3;
    expect(hurt(r, 'rock', tell)).toBe('saved');
    r.safe = 0;
    expect(hurt(r, 'rock', tell)).toBe('hit');
    expect(r.stun).toBeGreaterThan(0.5);
    expect(hurt(r, 'storm', tell)).toBe('miss');
  });
  it('a well timed start gives a push, too early gives nothing', () => {
    const push = (at: number) => {
      const r = new Race(options(), quiet);
      for (let t = -1.5; t < 1; t += 0.02) r.update(0.02, t, { x: 0, y: 0, turbo: Math.abs(t - at) < 0.011 });
      return r.me.s;
    };
    expect(push(0.05)).toBeGreaterThan(push(-0.8) + 4);
    expect(push(-0.8)).toBeCloseTo(push(9), 5);
  });
  it('a slow phone flies the same race', () => {
    const run = (dt: number) => {
      const r = new Race(options(), quiet);
      for (let t = dt; t < 30; t += dt) r.update(dt, t, { x: 0, y: 0 });
      return r.me.s;
    };
    expect(Math.abs(run(0.1) - run(0.016))).toBeLessThan(9);
  });
  it('Mochi is a rival, not a wall: both can win', () => {
    let wins = 0;
    for (let k = 0; k < 12; k++) wins += Number(whole({ rival: 'mochi', seed: k * 17 + 3, skill: 0.55, pace: 0.966 }, 0.75, k + 1).r.place === 1);
    expect(wins).toBeGreaterThan(1);
    expect(wins).toBeLessThan(12);
    if (process.env.TELL) console.log('won against Mochi', wins, 'of 12');
  });
});

describe('two phones', () => {
  /** Two races joined by a line with delay. */
  function pair(delay: number, seed = 5) {
    const post: { at: number; to: 0 | 1; p: Packet }[] = [];
    let t = -1;
    const wires = (to: 0 | 1) => ({ fast: (p: Packet) => void post.push({ at: t + delay, to, p }), send: (p: Packet) => void post.push({ at: t + delay, to, p }), direct: () => delay < 0.1 });
    const a = new Race(options({ rival: 'you', leads: true, seed }), wires(1));
    const b = new Race(options({ rival: 'you', leads: false, seed }), wires(0));
    const pilots = [new Pilot(0.9, random(seed)), new Pilot(0.6, random(seed + 1))];
    const step = (each?: (t: number) => void) => {
      for (const m of post.filter((x) => x.at <= t)) (m.to ? b : a).hear(JSON.parse(JSON.stringify(m.p)) as Packet, t);
      for (let i = post.length - 1; i >= 0; i--) if (post[i].at <= t) post.splice(i, 1);
      [a, b].forEach((r, i) => r.update(1 / 30, t, pilots[i].think(r.me, t, 1 / 30, { track: r.track, things: r.things, puffs: r.puffs, gap: r.gap, chased: r.kisses.some((k) => !k.mine) })));
      each?.(t);
      t += 1 / 30;
    };
    return { a, b, step, time: () => t };
  }
  it.each([0.04, 0.3])('see each other where they are, and agree on who won (delay %s s)', (delay) => {
    const { a, b, step, time } = pair(delay);
    let far = 0;
    let n = 0;
    while (time() < 200 && !(a.over(time()) && b.over(time())))
      step((t) => {
        if (t < 3 || a.me.done !== null || b.me.done !== null) return;
        far += Math.abs(a.you!.s - b.me.s) + Math.abs(b.you!.s - a.me.s);
        n += 2;
      });
    expect(far / n).toBeLessThan(delay < 0.1 ? 0.8 : 3.5);
    expect(a.me.done).not.toBeNull();
    expect(a.you!.done).toBe(b.me.done);
    expect(b.you!.done).toBe(a.me.done);
    expect(a.place + b.place).toBe(3);
    expect(a.me.s / a.track.length).toBeGreaterThanOrEqual(LAPS);
  });
  it('a kiss arrives once, and both phones know', () => {
    const { a, b, step, time } = pair(0.05);
    const seen: string[] = [];
    a.onNews = (n, who) => n.n === 'hit' && n.by === 'kiss' && seen.push(`a:${who}`);
    b.onNews = (n, who) => n.n === 'hit' && n.by === 'kiss' && seen.push(`b:${who}`);
    while (time() < 6) step();
    a.me.item = 'kiss';
    a.me.stun = 0;
    Object.assign(b.me, { safe: 0, shield: 0, roll: 0, item: null });
    b.me.rest = 99;
    a.update(0.001, time(), { x: 0, y: 0, use: true });
    const end = time() + 4;
    // No rock may get there first, and no bubble may save them.
    while (time() < end && !seen.length) step(() => void Object.assign(b.me, { safe: 0, shield: 0, item: null }));
    const after = time() + 0.5;
    while (time() < after) step();
    expect(seen.sort()).toEqual(['a:you', 'b:me']);
    expect(a.kisses.length + b.kisses.length).toBe(0);
  });
  it('goes on when one leaves', () => {
    const { a, step, time } = pair(0.05);
    while (time() < 20) step();
    a.alone();
    expect(a.gap).toBeNull();
    while (time() < 200 && !a.over(time())) step();
    expect(a.me.done).not.toBeNull();
  });
  it('strange messages change nothing', () => {
    const { a, step, time } = pair(0.05);
    while (time() < 3) step();
    for (const p of [
      { k: 'fly' },
      { k: 'fly', t: 'x', s: 1, u: 1, v: 1, w: 1, f: 0, h: 0 },
      { k: 'puff', id: 4 },
      { k: 'smack' },
      { k: 'smacked', id: 'zz', how: 'hit' },
      { k: 'home', t: NaN },
      { k: 'poof' },
    ] as Packet[])
      a.hear(p, time());
    expect(a.you!.done).toBeNull();
    expect(a.puffs.filter((p) => typeof p.id !== 'string')).toHaveLength(0);
  });
});
