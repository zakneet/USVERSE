import { describe, expect, it } from 'vitest';
import { zonedInstant } from '@/i18n/format';
import { daysUntil, isSealed, nextCapsule, unread, type Letter } from './model';

const L = (p: Partial<Letter>): Letter => ({
  id: 'x',
  couple_id: 'c',
  sender_id: 'b',
  kind: 'note',
  title: null,
  opens_at: '2026-01-01T00:00:00Z',
  read_at: null,
  created_at: '2026-01-01T00:00:00Z',
  body: 'hi',
  voice_path: null,
  voice_ms: null,
  photos: [],
  ...p,
});
const now = Date.parse('2026-06-01T12:00:00Z');

describe('letters', () => {
  it('opens capsules at 9:00 in the writer’s zone, across DST', () => {
    expect(zonedInstant('2026-07-14', 9, 'Europe/Paris').toISOString()).toBe('2026-07-14T07:00:00.000Z');
    expect(zonedInstant('2026-01-14', 9, 'Europe/Paris').toISOString()).toBe('2026-01-14T08:00:00.000Z');
    expect(zonedInstant('2026-03-29', 9, 'Europe/Paris').toISOString()).toBe('2026-03-29T07:00:00.000Z');
    expect(zonedInstant('2026-11-01', 9, 'America/New_York').toISOString()).toBe('2026-11-01T14:00:00.000Z');
    expect(zonedInstant('2026-07-14', 9, 'Africa/Tunis').toISOString()).toBe('2026-07-14T08:00:00.000Z');
  });

  it('counts only opened, unread letters from the partner', () => {
    const list = [L({ id: '1' }), L({ id: '2', read_at: '2026-01-02T00:00:00Z' }), L({ id: '3', sender_id: 'a' }), L({ id: '4', kind: 'capsule', opens_at: '2026-07-01T00:00:00Z', body: null })];
    expect(unread(list, 'a', now).map((l) => l.id)).toEqual(['1']);
  });

  it('finds the next sealed capsule and counts the days to it', () => {
    const list = [
      L({ id: 'late', kind: 'capsule', opens_at: '2026-12-24T08:00:00Z' }),
      L({ id: 'soon', kind: 'capsule', opens_at: '2026-06-03T07:00:00Z' }),
      L({ id: 'mine', kind: 'capsule', sender_id: 'a', opens_at: '2026-06-02T00:00:00Z' }),
    ];
    expect(nextCapsule(list, 'a', now)?.id).toBe('soon');
    expect(daysUntil('2026-06-03T07:00:00Z', now)).toBe(2);
    expect(daysUntil('2026-05-01T00:00:00Z', now)).toBe(0);
    expect(isSealed({ opens_at: '2026-06-01T12:00:01Z' }, now)).toBe(true);
  });
});
