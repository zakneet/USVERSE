import { describe, expect, it } from 'vitest';
import { catchUpDay, missionFor, MISSIONS, revealedDays, shiftDay, stateOf, type Entry } from './model';

const entry = (day: string, user_id: string): Entry => ({ id: `${day}-${user_id}`, day, user_id, created_at: '', updated_at: '' });

describe('parallel day missions', () => {
  it('gives both partners the same mission and never repeats one within a cycle', () => {
    const couple = '6f1c2a10-8a43-4c1b-9a43-0d6a2b7c9e11';
    expect(missionFor(couple, '2026-12-17')).toBe(missionFor(couple, '2026-12-17'));
    const cycle = Array.from({ length: MISSIONS.length }, (_, i) => missionFor(couple, shiftDay('2026-12-17', i)));
    expect(new Set(cycle).size).toBe(MISSIONS.length);
    // another couple gets another order
    const other = Array.from({ length: 10 }, (_, i) => missionFor('11111111-2222-3333-4444-555555555555', shiftDay('2026-12-17', i)));
    expect(other).not.toEqual(cycle.slice(0, 10));
  });

  it('shifts calendar days across months and years', () => {
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2027-03-01', -1)).toBe('2027-02-28');
    expect(shiftDay('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('tracks who answered and what is left to do', () => {
    const today = '2026-12-17';
    const entries = [entry('2026-12-15', 'me'), entry('2026-12-15', 'you'), entry('2026-12-16', 'you'), entry(today, 'me')];
    expect(stateOf(entries, 'me', today)).toBe('waiting');
    expect(stateOf(entries, 'me', '2026-12-16')).toBe('yourTurn');
    expect(stateOf(entries, 'me', '2026-12-15')).toBe('revealed');
    expect(stateOf(entries, 'me', '2026-12-14')).toBe('todo');
    expect(catchUpDay(entries, 'me', today)).toBe('2026-12-16');
    expect(catchUpDay(entries, 'you', today)).toBeNull();
    expect(revealedDays([...entries, entry('2026-12-10', 'me'), entry('2026-12-10', 'you')], 'me')).toEqual(['2026-12-15', '2026-12-10']);
  });
});
