import { nextAnniversary, type CalendarDate } from '@/i18n/format';
import type { ReminderPrefs } from '@/lib/types';

export type RewindFolder = { id: string; title: string; visited_on: CalendarDate; place_name: string | null; count: number };
export type PlannedReminder =
  | { kind: 'rewind'; at: Date; folder: RewindFolder }
  | { kind: 'onthisday'; at: Date; folder: RewindFolder; years: number };

/** Next cadence slots after `now`, in the device's local time. */
export function cadenceSlots(prefs: Pick<ReminderPrefs, 'cadence' | 'hour' | 'minute' | 'weekday'>, now: Date, count: number): Date[] {
  const slots: Date[] = [];
  const d = new Date(now);
  d.setSeconds(0, 0);
  d.setHours(prefs.hour, prefs.minute);
  if (prefs.cadence === 'daily') {
    if (d <= now) d.setDate(d.getDate() + 1);
    for (let i = 0; i < count; i++) {
      slots.push(new Date(d));
      d.setDate(d.getDate() + 1);
    }
  } else if (prefs.cadence === 'weekly') {
    // weekday: 1 = Monday … 7 = Sunday (ISO)
    const target = prefs.weekday % 7; // JS: 0 = Sunday
    while (d.getDay() !== target || d <= now) d.setDate(d.getDate() + 1);
    for (let i = 0; i < count; i++) {
      slots.push(new Date(d));
      d.setDate(d.getDate() + 7);
    }
  } else {
    // monthly: first Sunday-of-choice of each month is complicated for people;
    // we use "the same day number as today's first slot", clamped to month end.
    if (d <= now) d.setDate(d.getDate() + 1);
    const day = d.getDate();
    for (let i = 0; i < count; i++) {
      const m = new Date(d.getFullYear(), d.getMonth() + i, 1, prefs.hour, prefs.minute);
      const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
      m.setDate(Math.min(day, last));
      slots.push(m);
    }
  }
  return slots;
}

/**
 * Plans each person's own memory reminders: regular "rewinds" that bring back
 * a folder with photos/videos, and "on this day" anniversaries of visits.
 * Deterministic for a given seed so both devices of one person agree.
 */
export function planReminders(
  prefs: ReminderPrefs,
  folders: RewindFolder[],
  now: Date,
  today: CalendarDate,
  seed = 1,
): PlannedReminder[] {
  if (!prefs.enabled) return [];
  const withMedia = folders.filter((f) => f.count > 0);
  const out: PlannedReminder[] = [];
  if (withMedia.length) {
    const slots = cadenceSlots(prefs, now, prefs.cadence === 'daily' ? 14 : prefs.cadence === 'weekly' ? 8 : 4);
    let s = seed >>> 0 || 1;
    let last = -1;
    for (const at of slots) {
      s = (s * 1103515245 + 12345) >>> 0;
      let idx = s % withMedia.length;
      if (withMedia.length > 1 && idx === last) idx = (idx + 1) % withMedia.length;
      last = idx;
      out.push({ kind: 'rewind', at, folder: withMedia[idx] });
    }
  }
  if (prefs.on_this_day) {
    for (const f of folders) {
      const next = nextAnniversary(f.visited_on, today);
      if (next.years >= 1 && next.inDays <= 60) {
        const [y, m, d] = next.date.split('-').map(Number);
        const at = new Date(y, m - 1, d, 10, 0, 0);
        if (at > now) out.push({ kind: 'onthisday', at, folder: f, years: next.years });
      }
    }
  }
  // iOS keeps at most 64 pending local notifications per app.
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 40);
}
