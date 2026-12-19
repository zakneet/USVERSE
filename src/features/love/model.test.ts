import { describe, expect, it } from 'vitest';
import { splitWeeks, toggleLang, type LoveCheckin } from './model';

describe('love check-in', () => {
  it('keeps at most two languages, dropping the oldest tap', () => {
    expect(toggleLang([], 'words')).toEqual(['words']);
    expect(toggleLang(['words'], 'time')).toEqual(['words', 'time']);
    expect(toggleLang(['words', 'time'], 'touch')).toEqual(['time', 'touch']);
    expect(toggleLang(['words', 'time'], 'words')).toEqual(['time']);
  });

  it('separates this week from earlier swapped weeks', () => {
    const r = (user_id: string, week: string) => ({ id: `${user_id}${week}`, user_id, week }) as LoveCheckin;
    const rows = [r('me', '2026-12-14'), r('you', '2026-12-14'), r('me', '2026-12-07'), r('you', '2026-12-07'), r('me', '2026-11-30')];
    const s = splitWeeks(rows, 'me', '2026-12-14');
    expect(s.mine?.id).toBe('me2026-12-14');
    expect(s.theirs?.id).toBe('you2026-12-14');
    expect(s.past.map((p) => p.week)).toEqual(['2026-12-07']);
  });
});
