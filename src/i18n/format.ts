/**
 * Locale- and time-zone-aware formatting. Calendar dates (relationship
 * start, visit dates) are stored as plain `YYYY-MM-DD` and are never shifted
 * by time zones; instants are formatted in the viewer's zone.
 */

export type CalendarDate = string; // YYYY-MM-DD

const pad = (n: number) => String(n).padStart(2, '0');

/** Today's calendar date in a given IANA time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): CalendarDate {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
}

/** Hour of day (0-23) in a time zone. */
export function hourIn(timeZone: string, now: Date = new Date()): number {
  try {
    const h = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now);
    return parseInt(h, 10) % 24;
  } catch {
    return now.getHours();
  }
}

export function parseCalendarDate(d: CalendarDate): { y: number; m: number; day: number } {
  const [y, m, day] = d.split('-').map((v) => parseInt(v, 10));
  return { y, m, day };
}

const toUTC = (d: CalendarDate) => {
  const { y, m, day } = parseCalendarDate(d);
  return Date.UTC(y, m - 1, day);
};

/** Whole days from a to b (b − a). Independent of DST and time zones. */
export function daysBetween(a: CalendarDate, b: CalendarDate) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

/** Next yearly occurrence of a calendar date on or after `from`. */
export function nextAnniversary(date: CalendarDate, from: CalendarDate): { date: CalendarDate; years: number; inDays: number } {
  const { y, m, day } = parseCalendarDate(date);
  const f = parseCalendarDate(from);
  let year = f.y;
  const make = (yy: number) => {
    // Feb 29 falls back to Feb 28 on non-leap years.
    const leap = (yy % 4 === 0 && yy % 100 !== 0) || yy % 400 === 0;
    const dd = m === 2 && day === 29 && !leap ? 28 : day;
    return `${yy}-${pad(m)}-${pad(dd)}`;
  };
  let candidate = make(year);
  if (daysBetween(from, candidate) < 0) candidate = make(++year);
  return { date: candidate, years: year - y, inDays: daysBetween(from, candidate) };
}

export function formatCalendarDate(d: CalendarDate, locale: string, style: 'long' | 'medium' | 'short' = 'long') {
  const { y, m, day } = parseCalendarDate(d);
  const opts: Intl.DateTimeFormatOptions =
    style === 'long'
      ? { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }
      : style === 'medium'
        ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }
        : { month: 'short', day: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(locale, opts).format(new Date(Date.UTC(y, m - 1, day)));
}

/** "June 2024" from "2024-06", in the reader's language. */
export function formatMonth(ym: string, locale: string) {
  const [y, m] = ym.split('-').map(Number);
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

export function formatTime(date: Date, locale: string, timeZone?: string) {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone }).format(date);
}

/** A moment as a short date and time, e.g. "Dec 17, 2:05 PM". */
export function formatInstant(date: Date, locale: string, timeZone?: string) {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone }).format(date);
}

export function formatNumber(n: number, locale: string, maxFraction = 1) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: maxFraction }).format(n);
}

const unitFormat = (locale: string, unit: 'meter' | 'centimeter', digits: number) => new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: digits });

/** Metres with the right precision for architecture: 3.45 m / 85 cm (localized unit names). */
export function formatLength(m: number, locale: string) {
  if (Math.abs(m) < 1) return unitFormat(locale, 'centimeter', 0).format(Math.round(m * 100));
  return unitFormat(locale, 'meter', 2).format(m);
}

/** ECMA-402 has no square-metre unit, so the symbol is chosen per script. */
export function formatArea(m2: number, locale: string) {
  return `${formatNumber(m2, locale, 1)} ${locale.startsWith('ar') ? 'م²' : 'm²'}`;
}

/** A money amount: whole amounts without decimals, others with the currency's usual decimals. */
export function formatCurrency(amount: number, currency: string, locale: string) {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency, ...(Number.isInteger(amount) ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) }).format(amount);
  } catch {
    return `${formatNumber(amount, locale, 2)} ${currency}`;
  }
}

export function relativeDays(days: number, locale: string) {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (Math.abs(days) < 7) return rtf.format(days, 'day');
  if (Math.abs(days) < 60) return rtf.format(Math.round(days / 7), 'week');
  if (Math.abs(days) < 730) return rtf.format(Math.round(days / 30), 'month');
  return rtf.format(Math.round(days / 365), 'year');
}

export function partOfDay(hour: number): 'morning' | 'afternoon' | 'evening' | 'night' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

/**
 * Wraps text someone typed so it keeps its own direction inside a paragraph of
 * the other direction ("mangue!" in an Arabic screen stays "mangue!").
 */
export const isolate = (text: string) => (text ? `\u2068${text}\u2069` : text);

/** Offset of a time zone from UTC at a given instant, in milliseconds. */
function zoneOffsetMs(instant: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - instant;
}

/** The instant when a calendar date reaches `hour`:00 in a time zone (DST-safe). */
export function zonedInstant(date: CalendarDate, hour: number, timeZone: string): Date {
  const { y, m, day } = parseCalendarDate(date);
  const wall = Date.UTC(y, m - 1, day, hour);
  try {
    const first = wall - zoneOffsetMs(wall, timeZone);
    return new Date(wall - zoneOffsetMs(first, timeZone));
  } catch {
    return new Date(y, m - 1, day, hour);
  }
}
