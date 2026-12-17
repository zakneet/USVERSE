import { describe, expect, it } from 'vitest';
import { board, progress, type FutureItem, type FutureStep } from './model';

const item = (id: string, p: Partial<FutureItem>): FutureItem => ({
  id,
  couple_id: 'c',
  created_by: null,
  title: id,
  note: null,
  category: 'other',
  target_year: null,
  status: 'dream',
  done_at: null,
  created_at: '2026-12-01',
  updated_at: '',
  ...p,
});
const step = (done: boolean): FutureStep => ({ id: String(Math.random()), item_id: 'i', couple_id: 'c', title: 's', done, created_at: '' });

describe('our future', () => {
  it('measures progress from the steps', () => {
    expect(progress([])).toEqual({ done: 0, total: 0, ratio: 0 });
    expect(progress([step(true), step(false), step(true), step(false)])).toEqual({ done: 2, total: 4, ratio: 0.5 });
  });

  it('sorts the board by status, then nearest target year, then newest', () => {
    const b = board([
      item('someday', { created_at: '2026-12-03' }),
      item('2030', { target_year: 2030 }),
      item('2027', { target_year: 2027 }),
      item('older someday', { created_at: '2026-11-01' }),
      item('planning', { status: 'planning' }),
      item('lived', { status: 'done' }),
    ]);
    expect(b.dream.map((i) => i.id)).toEqual(['2027', '2030', 'someday', 'older someday']);
    expect(b.planning.map((i) => i.id)).toEqual(['planning']);
    expect(b.done.map((i) => i.id)).toEqual(['lived']);
  });
});
