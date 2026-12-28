import { describe, expect, it } from 'vitest';
import { unlocked } from '@/features/universe/progress';
import { BIOMES } from '@/features/universe/progress';
import { catches, COUNTDOWN, FALL_SECONDS, makeShower, play, readMessage, scoreOf, SHOWER_SECONDS, starHeight, warmth, type Play } from './games';
import { DECOR, dist, EASELS, edgeAt, freePoint, isFree, obstacles, random, seatsFor, settle, spotsFor } from './model';
import { lightAt } from './sky';
import { HUG_SECONDS, IslandWorld, readWire } from './world';

const all = unlocked(10);
const blocks = obstacles(all, 8);
const make = () => new IslandWorld(blocks, seatsFor(all), true);
const run = (w: IslandWorld, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    each?.();
    w.update(1 / 60);
  }
};

describe('the island', () => {
  it('starts on free ground at every level', () => {
    for (let level = 1; level <= 10; level++) {
      const b = obstacles(unlocked(level), 8);
      expect(isFree({ x: 0.6, z: 0.6 }, b)).toBe(true);
    }
  });
  it('keeps the scenery on the grass and off the picture frames', () => {
    expect(DECOR.length).toBeGreaterThan(30);
    for (const d of DECOR) {
      expect(Math.hypot(d.x, d.z)).toBeLessThan(edgeAt(Math.atan2(d.x, d.z)) - 0.5);
      for (const e of EASELS) expect(dist(d, e)).toBeGreaterThan(1.7);
    }
  });
  it('never lets anyone leave the island or stand inside something', () => {
    const rnd = random(3);
    for (let i = 0; i < 500; i++) {
      const p = settle({ x: (rnd() - 0.5) * 60, z: (rnd() - 0.5) * 60 }, blocks);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(edgeAt(Math.atan2(p.x, p.z)) - 0.6);
    }
    for (let i = 0; i < 200; i++) expect(isFree(freePoint(rnd, blocks), blocks)).toBe(true);
  });
  it('puts every spot within reach of a walker', () => {
    for (const s of spotsFor(all, 8)) expect(dist(settle(s, blocks), s)).toBeLessThan(s.r);
  });
});

describe('walking', () => {
  it('goes where the stick points, as seen on screen', () => {
    const w = make();
    w.camera.yaw = 0;
    w.input = { f: 1, s: 0 };
    run(w, 0.5);
    expect(w.me.z).toBeLessThan(-0.5);
    expect(Math.abs(w.me.x - 0.6)).toBeLessThan(0.05);
    w.input = { f: 0, s: 1 };
    const x = w.me.x;
    run(w, 0.5);
    expect(w.me.x).toBeGreaterThan(x + 1);
  });
  it('walks to a tapped point and stops there', () => {
    const w = make();
    w.walkTo({ x: 3, z: 1.2 });
    run(w, 3);
    expect(dist(w.me, { x: 3, z: 1.2 })).toBeLessThan(0.2);
    expect(w.target).toBeNull();
  });
  it('gives up when something is in the way', () => {
    const w = make();
    w.walkTo({ x: -8, z: -9 });
    run(w, 12);
    expect(w.target).toBeNull();
  });
  it('stands up when walking away from a seat', () => {
    const w = make();
    w.sit(w.seats[0]);
    expect(w.me.seat).toBe('log0a');
    w.input = { f: 1, s: 0 };
    run(w, 0.3);
    expect(w.me.seat).toBeNull();
    expect(w.me.act).toBe('none');
  });
  it('offers the place next to a taken one', () => {
    const w = make();
    w.receive({ x: 0, z: 0, w: 0, a: 'sit', h: false, s: 'log0a' });
    w.sit(w.seats[0]);
    expect(w.me.seat).toBe('log0b');
  });
});

describe('together', () => {
  it('ends a hug for both, whichever phone finishes first', () => {
    const w = make();
    const at = { x: w.me.x + 1, z: w.me.z, w: 0, h: false, s: null };
    w.receive({ ...at, a: 'hug' });
    w.act('hug');
    run(w, 2);
    expect(w.hugging).toBeGreaterThan(1);
    w.receive({ ...at, a: 'none' });
    run(w, 0.1);
    expect(w.me.act).toBe('none');
    expect(w.hugging).toBe(0);
  });
  it('never lets us stand inside each other, and hides who hid the gift', () => {
    const w = make();
    w.start('left');
    w.receive({ x: w.me.x, z: w.me.z, w: 0, a: 'none', h: false, s: null });
    run(w, 1.5);
    expect(dist(w.me, w.partner)).toBeGreaterThan(0.55);
    w.me.x = -6;
    w.start();
    expect(w.me.x).toBe(-0.55);
  });
  const pair = () => {
    const a = make();
    const b = make();
    b.me.x = 2.2;
    const sync = () => {
      a.receive(b.wire());
      b.receive(a.wire());
    };
    sync();
    const step = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        sync();
        a.update(1 / 60);
        b.update(1 / 60);
      }
    };
    return { a, b, step };
  };
  it('hugs only when both want to, then lets go', () => {
    const { a, b, step } = pair();
    let hugs = 0;
    a.onEvent = (e) => (hugs += e === 'hug' ? 1 : 0);
    a.act('hug');
    step(1);
    expect(a.hugging).toBe(0);
    expect(hugs).toBe(0);
    b.act('hug');
    step(2);
    expect(a.hugging).toBeGreaterThan(1);
    expect(b.hugging).toBeGreaterThan(1);
    expect(dist(a.me, b.me)).toBeLessThan(0.75);
    step(HUG_SECONDS + 1);
    expect(a.hugging).toBe(0);
    expect(a.me.act).toBe('none');
    expect(hugs).toBe(1);
  });
  it('leads the other by the hand', () => {
    const { a, b, step } = pair();
    a.me.hand = b.me.hand = true;
    a.camera.yaw = 0;
    a.input = { f: -1, s: 0 };
    a.me.x = 2.8;
    step(0.6);
    expect(a.holding && b.holding).toBe(true);
    expect(dist(a.me, b.me)).toBeLessThan(1.6);
    expect(b.me.z).toBeGreaterThan(0.8);
  });
  it('refuses malformed positions', () => {
    expect(readWire({ x: 'a', z: 1, w: 0 })).toBeNull();
    expect(readWire({ x: 900, z: 1, w: 0 })).toBeNull();
    expect(readWire(null)).toBeNull();
    expect(readWire({ x: 1, z: 1, w: 0, a: 'fly' })?.a).toBe('none');
  });
});

describe('Star Shower', () => {
  it('is the same on both phones, reachable, and over in time', () => {
    for (let seed = 1; seed < 30; seed++) {
      const s = makeShower(seed, true, blocks);
      expect(s).toEqual(makeShower(seed, true, blocks));
      expect(s.length).toBeGreaterThan(35);
      for (const star of s) {
        expect(isFree(star, blocks)).toBe(true);
        expect(star.at + FALL_SECONDS).toBeLessThan(SHOWER_SECONDS);
      }
    }
    expect(COUNTDOWN).toBeGreaterThan(0);
  });
  it('never asks one person alone for a heart', () => {
    expect(makeShower(5, false, blocks).some((s) => s.kind === 'heart')).toBe(false);
    expect(makeShower(5, true, blocks).some((s) => s.kind === 'heart')).toBe(true);
  });
  it('lands, waits, then goes', () => {
    const s = makeShower(2, true, blocks)[0];
    expect(starHeight(s, s.at - 0.1)).toBeNull();
    expect(starHeight(s, s.at)).toBeGreaterThan(5);
    expect(starHeight(s, s.at + FALL_SECONDS)).toBe(0);
    expect(starHeight(s, s.at + 20)).toBeNull();
  });
  it('needs both for a heart, one for a star, and counts each once', () => {
    const stars = makeShower(5, true, blocks);
    const heart = stars.find((s) => s.kind === 'heart')!;
    const t = heart.at + FALL_SECONDS;
    const away = { x: heart.x + 9, z: heart.z };
    const only = [heart];
    expect(catches(only, new Set(), t, heart, null)).toEqual([]);
    expect(catches(only, new Set(), t, heart, away)).toEqual([]);
    expect(catches(only, new Set(), t, heart, heart)).toEqual([heart.i]);
    expect(catches(only, new Set([heart.i]), t, heart, heart)).toEqual([]);
    expect(scoreOf(stars, new Set([heart.i]))).toBe(5);
  });
});

describe('playing together', () => {
  const none: Play = { kind: 'none' };
  it('agrees on one game when both start at once', () => {
    const m1 = { g: 'stars', id: 'a', seed: 1, duo: true } as const;
    const m2 = { g: 'hunt', id: 'b', hider: 'x' } as const;
    expect(play(play(none, m1, 0), m2, 0.2)).toMatchObject({ id: 'a' });
    expect(play(play(none, m2, 0), m1, 0.2)).toMatchObject({ id: 'a' });
    // Later on, a new game replaces the old one.
    expect(play(play(none, m1, 0), m2, 90)).toMatchObject({ id: 'b' });
  });
  it('counts a star caught by both only once', () => {
    let s = play(none, { g: 'stars', id: 'a', seed: 1, duo: true }, 0);
    s = play(s, { g: 'catch', id: 'a', i: 3 }, 1);
    s = play(s, { g: 'catch', id: 'a', i: 3 }, 1.1);
    s = play(s, { g: 'catch', id: 'old', i: 4 }, 1.2);
    expect(s.kind === 'stars' && [...s.caught]).toEqual([3]);
  });
  it('hides, seeks and finds in order', () => {
    let s = play(none, { g: 'hunt', id: 'h', hider: 'me' }, 0);
    expect(play(s, { g: 'found', id: 'h', took: 3 }, 1)).toBe(s);
    s = play(s, { g: 'hidden', id: 'h', x: 1, z: 2, note: 'hi' }, 5);
    expect(s).toMatchObject({ phase: 'seek', spot: { x: 1, z: 2 }, note: 'hi', since: 5 });
    s = play(s, { g: 'found', id: 'h', took: 12 }, 17);
    expect(s).toMatchObject({ phase: 'found', took: 12 });
    expect(play(s, { g: 'missed', id: 'h' }, 18)).toBe(s);
    expect(play(s, { g: 'stop', id: 'h' }, 19)).toEqual(none);
  });
  it('gets warmer closer to the gift', () => {
    expect([20, 10, 6, 3, 1].map(warmth)).toEqual([0, 1, 2, 3, 4]);
  });
  it('refuses malformed messages', () => {
    expect(readMessage({ g: 'hidden', id: 'a', x: 1e9, z: 0 })).toBeNull();
    expect(readMessage({ g: 'catch', id: 'a', i: 1.5 })).toBeNull();
    expect(readMessage({ g: 'nope', id: 'a' })).toBeNull();
    expect(readMessage({ g: 'hidden', id: 'a', x: 1, z: 0, note: 'x'.repeat(999) })).toMatchObject({ note: 'x'.repeat(140) });
  });
});

describe('the sky', () => {
  it('is bright at noon, dark at midnight, and valid all day in every world', () => {
    expect(lightAt(12, 'floating-island').night).toBe(0);
    expect(lightAt(0, 'floating-island').night).toBe(1);
    expect(lightAt(12, 'space-planet').night).toBe(1);
    for (const b of BIOMES)
      for (let h = 0; h <= 24; h += 0.25) {
        const l = lightAt(h, b);
        expect(l.top).toMatch(/^#[0-9a-f]{6}$/i);
        expect(Number.isFinite(l.sunPower)).toBe(true);
      }
  });
});
