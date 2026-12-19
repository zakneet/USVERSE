import { describe, expect, it } from 'vitest';
import type { Moment } from '@/features/story/model';
import { onThisDay, sparkOfDay, SPARKS } from './moment';

describe('daily spark', () => {
  it('is stable for a couple and a day, and stays in range', () => {
    expect(sparkOfDay('c1', '2026-12-19')).toBe(sparkOfDay('c1', '2026-12-19'));
    const seen = new Set<number>();
    for (let d = 1; d <= 28; d++) {
      const n = sparkOfDay('c1', `2026-02-${String(d).padStart(2, '0')}`);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(SPARKS);
      seen.add(n);
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('on this day', () => {
  const m = (kind: Moment['kind'], day: string): Moment => ({ kind, day, at: day, id: `${kind}${day}`, title: 'x' }) as Moment;
  it('finds an earlier year on the same day, preferring places, then the oldest', () => {
    const r = onThisDay([m('games', '2025-12-19'), m('place', '2024-12-19'), m('place', '2025-12-19'), m('letter', '2026-12-19')], '2026-12-19');
    expect(r?.moment.day).toBe('2024-12-19');
    expect(r?.years).toBe(2);
  });
  it('ignores today and other days', () => {
    expect(onThisDay([m('place', '2026-12-19'), m('place', '2025-12-18')], '2026-12-19')).toBeNull();
  });
});
