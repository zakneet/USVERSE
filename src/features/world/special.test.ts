import { describe, expect, it } from 'vitest';
import { evening, special, toMidnight } from './special';

const at = (y: number, m: number, d: number, h = 20, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s);

describe('evenings with fireworks', () => {
  it('knows the last day of the year and the first day of the next', () => {
    expect(special(at(2026, 12, 30, 23), null)).toBeNull();
    expect(special(at(2026, 12, 31, 9), null)).toMatchObject({ id: 'eve', n: 2027 });
    expect(special(at(2027, 1, 1, 0), null)).toMatchObject({ id: 'newyear', n: 2027 });
    expect(special(at(2027, 1, 2, 0), null)).toBeNull();
  });
  it('celebrates the day we met every year, but not the day itself', () => {
    expect(special(at(2025, 4, 20), '2025-04-20')).toBeNull();
    expect(special(at(2027, 4, 20), '2025-04-20')).toEqual({ id: 'anniversary', n: 2, hearts: true });
    expect(special(at(2027, 4, 21), '2025-04-20')).toBeNull();
  });
  it('celebrates our own dates: birthdays every year, others once', () => {
    const events = [
      { title: 'Sam', starts_on: '1999-06-03', yearly: true },
      { title: 'The trip', starts_on: '2027-07-01', yearly: false },
    ];
    expect(special(at(2027, 6, 3), null, events)).toMatchObject({ id: 'event', title: 'Sam' });
    expect(special(at(2027, 7, 1), null, events)).toMatchObject({ id: 'event', title: 'The trip' });
    expect(special(at(2028, 7, 1), null, events)).toBeNull();
  });
  it('has hearts for Valentine’s day', () => expect(special(at(2027, 2, 14), null)).toMatchObject({ id: 'valentine', hearts: true }));
  it('counts the last hour of the year down', () => {
    expect(toMidnight(at(2026, 12, 31, 22, 59))).toBeNull();
    expect(toMidnight(at(2026, 12, 31, 23, 0))).toBe(3600);
    expect(toMidnight(at(2026, 12, 31, 23, 59, 50))).toBe(10);
    expect(toMidnight(at(2027, 1, 1, 0))).toBeNull();
  });
  it('knows when it is dark', () => expect([1, 12, 19].map((h) => evening(at(2027, 1, 1, h)))).toEqual([true, false, true]));
});
