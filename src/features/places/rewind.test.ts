import { describe, expect, it } from 'vitest';
import { cadenceSlots, planReminders, type RewindFolder } from './rewind';
import type { ReminderPrefs } from '@/lib/types';

const prefs: ReminderPrefs = { user_id: 'u', enabled: true, cadence: 'weekly', hour: 20, minute: 0, weekday: 7, on_this_day: true };
const folders: RewindFolder[] = [
  { id: 'a', title: 'Sidi Bou Said', visited_on: '2025-07-02', place_name: 'Sidi Bou Said', count: 12 },
  { id: 'b', title: 'Paris', visited_on: '2024-12-20', place_name: 'Paris', count: 4 },
  { id: 'c', title: 'Empty', visited_on: '2026-01-01', place_name: null, count: 0 },
];

describe('memory rewind reminders', () => {
  const now = new Date(2026, 5, 10, 12, 0); // Wed 10 June 2026, local time

  it('weekly slots land on the chosen weekday and time, in the future', () => {
    const slots = cadenceSlots(prefs, now, 3);
    expect(slots.map((d) => d.getDay())).toEqual([0, 0, 0]); // Sunday
    expect(slots[0].getHours()).toBe(20);
    expect(slots[0] > now).toBe(true);
    expect(slots[1].getTime() - slots[0].getTime()).toBeGreaterThanOrEqual(6.9 * 86400000);
  });

  it('daily slots skip today when the time already passed', () => {
    const slots = cadenceSlots({ ...prefs, cadence: 'daily', hour: 9 }, now, 2);
    expect(slots[0].getDate()).toBe(11);
  });

  it('monthly slots clamp to short months', () => {
    const slots = cadenceSlots({ ...prefs, cadence: 'monthly' }, new Date(2026, 0, 31, 22), 2);
    expect(slots[1].getMonth()).toBe(2);
  });

  it('only rewinds folders that actually contain memories', () => {
    const plan = planReminders(prefs, folders, now, '2026-06-10');
    const rewinds = plan.filter((p) => p.kind === 'rewind');
    expect(rewinds.length).toBeGreaterThan(0);
    expect(rewinds.every((r) => r.folder.id !== 'c')).toBe(true);
  });

  it('schedules "on this day" anniversaries of visits', () => {
    const plan = planReminders(prefs, folders, now, '2026-06-10');
    const otd = plan.find((p) => p.kind === 'onthisday');
    expect(otd?.folder.id).toBe('a');
    expect(otd && otd.kind === 'onthisday' ? otd.years : 0).toBe(1);
  });

  it('respects the off switch', () => {
    expect(planReminders({ ...prefs, enabled: false }, folders, now, '2026-06-10')).toHaveLength(0);
  });
});
