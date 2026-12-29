import { describe, expect, it } from 'vitest';
import { drawIdea, filterIdeas, groupDates, IDEAS, matches, NO_FILTERS, parseBudget, planTitle, type Like, type PlannedDate, VIBES } from './model';

const like = (idea: number, user_id: string): Like => ({ couple_id: 'c', idea, user_id, created_at: '' });
const date = (id: string, p: Partial<PlannedDate>): PlannedDate => ({
  id,
  couple_id: 'c',
  created_by: null,
  title: id,
  idea: null,
  notes: null,
  planned_on: null,
  place: null,
  budget: null,
  currency: null,
  status: 'planned',
  done_at: null,
  created_at: '2026-12-01',
  updated_at: '',
  ...p,
});

describe('date lab', () => {
  it('filters ideas by vibe, budget and distance', () => {
    expect(filterIdeas(NO_FILTERS)).toHaveLength(IDEAS.length);
    const free = filterIdeas({ vibe: null, maxBudget: 0, apart: false, here: false });
    expect(free.every((n) => IDEAS[n].budget === 0)).toBe(true);
    const apartFood = filterIdeas({ vibe: 'food', maxBudget: 3, apart: true, here: false });
    expect(apartFood.length).toBeGreaterThan(0);
    expect(apartFood.every((n) => IDEAS[n].vibe === 'food' && IDEAS[n].apart)).toBe(true);
    // every vibe has at least one idea for couples apart
    for (const v of ['cozy', 'food', 'culture', 'adventure'] as const) expect(filterIdeas({ vibe: v, maxBudget: 3, apart: true, here: false }).length, v).toBeGreaterThan(0);
  });

  it('has a corner for Tunisia, with something for every mood', () => {
    const here = filterIdeas({ ...NO_FILTERS, here: true });
    expect(here.length).toBeGreaterThanOrEqual(16);
    for (const v of VIBES) expect(filterIdeas({ ...NO_FILTERS, vibe: v, here: true }).length, v).toBeGreaterThan(0);
  });

  it('draws a different idea than the last one when it can', () => {
    expect(drawIdea([4, 9], 4, () => 0)).toBe(9);
    expect(drawIdea([4], 4, () => 0.5)).toBe(4);
    expect(drawIdea([], null)).toBeNull();
  });

  it('finds matches from the hearts both of us gave', () => {
    expect(matches([like(1, 'me'), like(1, 'you'), like(2, 'me'), like(3, 'you')], 'me')).toEqual([1]);
  });

  it('groups dates into upcoming, someday and lived', () => {
    const g = groupDates(
      [
        date('later', { planned_on: '2027-02-01' }),
        date('soon', { planned_on: '2026-12-20' }),
        date('missed', { planned_on: '2026-12-01' }),
        date('someday', {}),
        date('lived', { status: 'done', done_at: '2026-11-01T10:00:00Z' }),
        date('skipped', { status: 'skipped' }),
      ],
      '2026-12-17',
    );
    expect(g.upcoming.map((d) => d.id)).toEqual(['soon', 'later']);
    expect(g.past.map((d) => d.id)).toEqual(['missed']);
    expect(g.someday.map((d) => d.id)).toEqual(['someday']);
    expect(g.lived.map((d) => d.id)).toEqual(['lived']);
  });

  it('reads budgets typed in any locale', () => {
    expect(parseBudget('')).toBeNull();
    expect(parseBudget('25')).toBe(25);
    expect(parseBudget('25,50')).toBe(25.5);
    expect(parseBudget('1 200.5')).toBe(1200.5);
    expect(parseBudget('1.200')).toBe(1200);
    expect(parseBudget('1,234.56')).toBe(1234.56);
    expect(parseBudget('٣٠٫٥')).toBe(30.5);
    expect(parseBudget('abc')).toBeNaN();
  });
});

describe('planTitle', () => {
  const texts: Record<string, string[]> = { en: ['Picnic'], fr: ['Pique-nique'] };
  const text = (n: number, l: string) => texts[l]?.[n];
  it('shows an unedited idea in the reader’s language', () => {
    expect(planTitle({ title: 'Pique-nique', idea: 0 }, text, 'en', ['en', 'fr'])).toBe('Picnic');
  });
  it('keeps a title the planner changed, or one without an idea', () => {
    expect(planTitle({ title: 'Pique-nique au lac', idea: 0 }, text, 'en', ['en', 'fr'])).toBe('Pique-nique au lac');
    expect(planTitle({ title: 'Our own plan', idea: null }, text, 'fr', ['en', 'fr'])).toBe('Our own plan');
  });
});
