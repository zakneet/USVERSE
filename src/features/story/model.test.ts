import { describe, expect, it } from 'vitest';
import { byMonth, milestones, ourNumbers, timeline, type StorySource } from './model';

const empty: StorySource = {
  startedOn: null,
  pairedAt: '2026-01-10T09:00:00Z',
  events: [],
  folders: [],
  letters: [],
  parallel: [],
  dates: [],
  likes: [],
  dreams: [],
  games: [],
  houses: [],
  songs: [],
};
const NOW = new Date('2026-12-17T12:00:00Z');

describe('our story timeline', () => {
  it('collects shared moments up to today, newest first, in the reader’s time zone', () => {
    const src: StorySource = {
      ...empty,
      startedOn: '2025-06-01',
      events: [
        { id: 'e1', title: 'Moved in', starts_on: '2026-03-01' },
        { id: 'e2', title: 'Trip', starts_on: '2027-01-05' }, // future: not in the story yet
      ],
      folders: [{ id: 'f1', title: 'Sidi Bou Said', place_name: 'Tunisia', visited_on: '2026-08-14', emoji: '💙' }],
      letters: [
        { id: 'l1', sender_id: 'me', kind: 'letter', title: 'Hi', opens_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T10:00:00Z' },
        { id: 'n1', sender_id: 'me', kind: 'note', title: null, opens_at: '2026-12-02T10:00:00Z', created_at: '2026-12-02T10:00:00Z' },
        { id: 'c1', sender_id: 'you', kind: 'capsule', title: 'Later', opens_at: '2027-06-01T07:00:00Z', created_at: '2026-12-03T10:00:00Z' },
      ],
      parallel: [
        { day: '2026-12-10', user_id: 'me' },
        { day: '2026-12-10', user_id: 'you' },
        { day: '2026-12-11', user_id: 'me' },
      ],
      games: [
        { id: 'g1', game: 'this-or-that', status: 'finished', finished_at: '2026-12-12T20:00:00Z' },
        { id: 'g2', game: 'mind-reader', status: 'finished', finished_at: '2026-12-12T21:00:00Z' },
        { id: 'g3', game: 'this-or-that', status: 'finished', finished_at: '2026-12-12T22:30:00Z' }, // 23:30 in Paris: same day
        { id: 'g4', game: 'trivia', status: 'abandoned', finished_at: null },
      ],
    };
    const m = timeline(src, 'Europe/Paris', NOW);
    expect(m.map((x) => x.kind)).toEqual(['games', 'parallel', 'capsuleSealed', 'letter', 'place', 'event', 'joined', 'began']);
    expect(m[0]).toMatchObject({ day: '2026-12-12', games: ['this-or-that', 'mind-reader'] });
    // the same game at 23:30 UTC is already the next day in Tokyo
    expect(
      timeline(src, 'Asia/Tokyo', NOW)
        .filter((x) => x.kind === 'games')
        .map((x) => x.day),
    ).toEqual(['2026-12-13']);
    expect(byMonth(m).map((g) => g.month)).toEqual(['2026-12', '2026-08', '2026-03', '2026-01', '2025-06']);
  });

  it('shows a capsule opening only once it has opened', () => {
    const src = { ...empty, letters: [{ id: 'c1', sender_id: 'you', kind: 'capsule' as const, title: 'Later', opens_at: '2026-12-15T08:00:00Z', created_at: '2026-11-01T10:00:00Z' }] };
    expect(timeline(src, 'UTC', NOW).map((x) => x.kind)).toEqual(['capsuleOpened', 'capsuleSealed', 'joined']);
    expect(timeline(src, 'UTC', new Date('2026-12-01T00:00:00Z')).map((x) => x.kind)).toEqual(['capsuleSealed', 'joined']);
  });
});

describe('milestones', () => {
  it('marks the day each milestone was reached, and progress towards the rest', () => {
    const src: StorySource = {
      ...empty,
      startedOn: '2026-01-01',
      folders: Array.from({ length: 3 }, (_, i) => ({ id: `f${i}`, title: 'x', place_name: null, visited_on: `2026-0${i + 1}-15`, emoji: null })),
      likes: [
        { idea: 3, user_id: 'me', created_at: '2026-05-01T10:00:00Z' },
        { idea: 3, user_id: 'you', created_at: '2026-05-04T10:00:00Z' },
        { idea: 4, user_id: 'me', created_at: '2026-05-02T10:00:00Z' },
      ],
      games: [
        { id: 'a', game: 'trivia', status: 'finished', finished_at: '2026-04-01T10:00:00Z' },
        { id: 'b', game: 'doodle', status: 'finished', finished_at: '2026-04-02T10:00:00Z' },
      ],
    };
    const ms = Object.fromEntries(milestones(src, 'UTC', 15, NOW).map((m) => [m.id, m]));
    expect(ms.days100).toMatchObject({ reached: '2026-04-11', n: 100 });
    expect(ms.year1).toMatchObject({ reached: null, n: 350, of: 365 });
    expect(ms.firstPlace).toMatchObject({ reached: '2026-01-15' });
    expect(ms.places10).toMatchObject({ reached: null, n: 3, of: 10 });
    expect(ms.firstMatch).toMatchObject({ reached: '2026-05-04' });
    expect(ms.firstGame).toMatchObject({ reached: '2026-04-01' });
    expect(ms.allGames).toMatchObject({ reached: null, n: 2, of: 15 });
    expect(ms.firstLetter.reached).toBeNull();
  });

  it('has no "together" milestones without a start date', () => {
    const ms = milestones(empty, 'UTC', 15, NOW);
    expect(ms.find((m) => m.id === 'days100')).toMatchObject({ reached: null, n: 0 });
  });
});

describe('surprises in the story', () => {
  it('adds a surprise on the day it opens, never before', () => {
    const src: StorySource = {
      ...empty,
      letters: [
        { id: 's1', sender_id: 'a', kind: 'surprise', title: 'Two years', opens_at: '2026-12-10T08:00:00Z', created_at: '2026-11-01T10:00:00Z' },
        { id: 's2', sender_id: 'b', kind: 'surprise', title: 'Later', opens_at: '2027-01-10T08:00:00Z', created_at: '2026-12-01T10:00:00Z' },
      ],
      songs: [{ id: 'm1', title: 'La Vie en rose', artist: 'Édith Piaf', created_at: '2026-12-12T20:00:00Z' }],
    };
    const kinds = timeline(src, 'UTC', NOW).map((m) => `${m.kind}:${m.id}`);
    expect(kinds).toContain('surpriseOpened:s1');
    expect(kinds).toContain('song:m1');
    expect(kinds.some((k) => k.endsWith(':s2'))).toBe(false);
  });

  it('counts our numbers and leaves out the zeros', () => {
    const src: StorySource = {
      ...empty,
      startedOn: '2024-12-17',
      folders: [{ id: 'f', title: 'Tunis', place_name: null, visited_on: '2025-01-01', emoji: null }],
      parallel: [
        { day: '2026-12-01', user_id: 'a' },
        { day: '2026-12-01', user_id: 'b' },
        { day: '2026-12-02', user_id: 'a' },
      ],
      games: [{ id: 'g', game: 'mind-reader', status: 'finished', finished_at: '2026-12-01T10:00:00Z' }],
    };
    expect(ourNumbers(src, '2026-12-17')).toEqual([
      { key: 'days', value: 730 },
      { key: 'places', value: 1 },
      { key: 'parallel', value: 1 },
      { key: 'games', value: 1 },
    ]);
  });
});
