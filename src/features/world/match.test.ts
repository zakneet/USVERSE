import { describe, expect, it } from 'vitest';
import { createHud, type Session } from './hud';
import { daily, Match } from './match';
import type { Packet } from './net/flow';

/** Two phones joined by a wire with a little delay. */
function phones() {
  let clock = 100;
  const wire: (() => void)[] = [];
  const make = (leads: boolean) => {
    const hud = createHud();
    const opened: Session[] = [];
    let closed = 0;
    const me = { hud, opened, closed: () => closed, match: null as unknown as Match, other: null as unknown as { match: Match } };
    me.match = new Match({
      hud,
      leads,
      here: () => true,
      now: () => clock,
      send: (p: Packet) => wire.push(() => me.other.match.hear(JSON.parse(JSON.stringify(p)) as Packet)),
      open: (s) => opened.push(s),
      close: () => closed++,
    });
    return me;
  };
  const [a, b] = [make(true), make(false)];
  a.other = b;
  b.other = a;
  const settle = () => {
    while (wire.length) wire.shift()!();
    clock += 0.05;
  };
  return { a, b, settle };
}

describe('playing together', () => {
  it('asks, accepts, waits for both and starts at the same moment', () => {
    const { a, b, settle } = phones();
    b.match.invite('kitchen', { level: 2 });
    settle();
    expect(a.hud.getState().invite).toMatchObject({ game: 'kitchen', by: 'you' });
    a.match.accept();
    settle();
    expect(a.opened[0]).toEqual(b.opened[0]);
    expect(a.opened[0]).toMatchObject({ duo: true, opts: { level: 2 } });
    b.match.ready();
    settle();
    expect(b.match.startAt).toBeNull();
    expect(b.hud.getState().waiting).toBe(true);
    a.match.ready();
    settle();
    expect(a.match.startAt).toBeGreaterThan(100);
    expect(b.match.startAt).toBe(a.match.startAt);
    expect(b.hud.getState().waiting).toBe(false);
  });
  it('two invitations for the same game at once are a yes, with one seed', () => {
    const { a, b, settle } = phones();
    a.match.invite('duel');
    b.match.invite('duel');
    settle();
    expect(a.opened).toHaveLength(1);
    expect(b.opened).toHaveLength(1);
    expect(a.opened[0].seed).toBe(b.opened[0].seed);
    expect(a.opened[0].id).toBe(b.opened[0].id);
  });
  it('can say no, and leave for both', () => {
    const { a, b, settle } = phones();
    a.match.invite('race');
    settle();
    b.match.decline();
    settle();
    expect(a.hud.getState().invite).toBeNull();
    a.match.invite('race');
    settle();
    b.match.accept();
    settle();
    b.match.leave();
    settle();
    expect(a.closed()).toBe(1);
    expect(b.closed()).toBe(1);
    expect(a.hud.getState().session).toBeNull();
  });
  it('plays again with a new seed on both sides', () => {
    const { a, b, settle } = phones();
    a.match.invite('race');
    settle();
    b.match.accept();
    settle();
    a.match.again();
    settle();
    expect(a.opened).toHaveLength(2);
    expect(b.opened[1]).toEqual(a.opened[1]);
    expect(a.opened[1].seed).not.toBe(a.opened[0].seed);
  });
  it('goes home when the other leaves before the start', () => {
    const { a, b, settle } = phones();
    a.match.invite('escape');
    settle();
    b.match.accept();
    settle();
    a.match.alone();
    expect(a.closed()).toBe(1);
  });
  it('has the same daily seed all day and another tomorrow', () => {
    expect(daily('race', new Date(2026, 11, 28, 1))).toBe(daily('race', new Date(2026, 11, 28, 23)));
    expect(daily('race', new Date(2026, 11, 28))).not.toBe(daily('race', new Date(2026, 11, 29)));
    expect(daily('race')).not.toBe(daily('escape'));
  });
});
