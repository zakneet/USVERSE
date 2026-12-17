import { describe, expect, it } from 'vitest';
import { daysBetween, formatArea, formatCurrency, formatLength, hourIn, isolate, nextAnniversary, partOfDay, todayIn } from './format';

describe('time zones', () => {
  // 2026-03-29 23:30 UTC: already the 30th in Tunis/Paris (UTC+1/+2), still the 29th in New York.
  const instant = new Date('2026-03-29T23:30:00Z');
  it('computes "today" per partner time zone', () => {
    expect(todayIn('Africa/Tunis', instant)).toBe('2026-03-30');
    expect(todayIn('America/New_York', instant)).toBe('2026-03-29');
    expect(todayIn('Asia/Tokyo', instant)).toBe('2026-03-30');
  });
  it('gives each partner their own greeting hour', () => {
    expect(partOfDay(hourIn('Asia/Tokyo', instant))).toBe('morning');
    expect(partOfDay(hourIn('America/Los_Angeles', instant))).toBe('afternoon');
  });
  it('counts days across DST changes without drift', () => {
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
    expect(daysBetween('2025-10-20', '2025-11-03')).toBe(14);
  });
});

describe('anniversaries', () => {
  it('finds the next occurrence and the number of years', () => {
    expect(nextAnniversary('2021-06-12', '2026-06-01')).toEqual({ date: '2026-06-12', years: 5, inDays: 11 });
    expect(nextAnniversary('2021-06-12', '2026-06-13').date).toBe('2027-06-12');
    expect(nextAnniversary('2021-06-12', '2026-06-12').inDays).toBe(0);
  });
  it('handles 29 February', () => {
    expect(nextAnniversary('2024-02-29', '2027-01-01').date).toBe('2027-02-28');
    expect(nextAnniversary('2024-02-29', '2028-01-01').date).toBe('2028-02-29');
  });
});

describe('architectural units', () => {
  // Locales put a (narrow) no-break space before units; compare with plain spaces.
  const plain = (s: string) => s.replace(/\s/g, ' ');
  it('uses cm below one metre and localised decimals', () => {
    expect(plain(formatLength(0.85, 'en'))).toBe('85 cm');
    expect(plain(formatLength(3.456, 'en'))).toBe('3.46 m');
    expect(plain(formatLength(3.5, 'fr'))).toBe('3,5 m');
    expect(plain(formatLength(0.85, 'ar'))).toBe('85 سم');
    expect(plain(formatArea(31.46, 'fr'))).toBe('31,5 m²');
    expect(plain(formatArea(12, 'ar'))).toBe('12 م²');
  });
});

describe('isolate', () => {
  it('wraps typed text in first-strong isolates and leaves empty text alone', () => {
    expect(isolate('mangue!')).toBe('⁨mangue!⁩');
    expect(isolate('')).toBe('');
  });
});

describe('formatCurrency', () => {
  it('keeps cents when there are some, and drops ".00" otherwise', () => {
    expect(formatCurrency(25.5, 'EUR', 'en')).toBe('€25.50');
    expect(formatCurrency(25, 'EUR', 'en')).toBe('€25');
    expect(formatCurrency(25.5, 'EUR', 'fr').replace(/\s/g, ' ')).toBe('25,50 €');
    expect(formatCurrency(12.5, 'TND', 'en')).toMatch(/12\.500/); // dinar has three decimals
  });
});
