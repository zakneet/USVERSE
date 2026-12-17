import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple, type TestUser } from './helpers';

const sparks = async (u: TestUser) => (await u.client.from('couple_world').select('sparks').single()).data?.sparks as number;
const likes = async (u: TestUser, idea: number) => ((await u.client.from('date_likes').select('user_id').eq('idea', idea)).data ?? []).map((r) => r.user_id).sort();

describe('date lab', () => {
  it('keeps a heart private until both partners heart the same idea', async () => {
    const { a, b } = await pairedCouple();
    const before = await sparks(a);
    expect((await a.client.rpc('toggle_date_like', { p_idea: 7 })).data).toEqual({ liked: true, match: false });
    // B cannot see A's heart yet
    expect(await likes(b, 7)).toEqual([]);
    expect(await likes(a, 7)).toEqual([a.id]);

    expect((await b.client.rpc('toggle_date_like', { p_idea: 7 })).data).toEqual({ liked: true, match: true });
    expect(await likes(b, 7)).toEqual([a.id, b.id].sort());
    expect(await likes(a, 7)).toEqual([a.id, b.id].sort());
    expect(await sparks(a)).toBe(before + 2);

    // un-hearting hides the partner's heart again
    expect((await b.client.rpc('toggle_date_like', { p_idea: 7 })).data).toEqual({ liked: false, match: false });
    expect(await likes(b, 7)).toEqual([]);
    expect((await a.client.rpc('toggle_date_like', { p_idea: 900 })).error?.message).toContain('invalid_plan');
  });

  it('plans, edits and completes a date with either partner', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('save_date', { p_id: null, p_title: 'Picnic by the lake', p_idea: 3, p_planned_on: '2027-05-01', p_place: 'Lac du Bourget', p_budget: 25.456, p_currency: 'eur' }))
      .data as string;
    const row = (await b.client.from('planned_dates').select('*').eq('id', id).single()).data;
    expect(row).toMatchObject({ title: 'Picnic by the lake', planned_on: '2027-05-01', budget: 25.46, currency: 'EUR', status: 'planned', created_by: a.id });

    // B edits it: equal powers
    expect((await b.client.rpc('save_date', { p_id: id, p_title: 'Sunset picnic', p_planned_on: '2027-05-02', p_budget: null, p_currency: 'EUR' })).error).toBeNull();
    expect((await a.client.from('planned_dates').select('title, budget, currency').eq('id', id).single()).data).toEqual({ title: 'Sunset picnic', budget: null, currency: null });

    const before = await sparks(a);
    await b.client.rpc('set_date_status', { p_id: id, p_status: 'done' });
    await b.client.rpc('set_date_status', { p_id: id, p_status: 'planned' });
    await a.client.rpc('set_date_status', { p_id: id, p_status: 'done' });
    expect(await sparks(a)).toBe(before + 3); // only the first time

    expect((await a.client.rpc('save_date', { p_id: null, p_title: '  ' })).error?.message).toContain('invalid_plan');
    expect((await a.client.rpc('save_date', { p_id: null, p_title: 'x', p_budget: -1, p_currency: 'EUR' })).error?.message).toContain('invalid_plan');
    expect((await a.client.rpc('save_date', { p_id: null, p_title: 'x', p_budget: 10, p_currency: 'euros' })).error?.message).toContain('invalid_plan');

    expect((await b.client.rpc('delete_date', { p_id: id })).error).toBeNull();
    expect((await a.client.from('planned_dates').select('id').eq('id', id)).data).toEqual([]);
  });

  it('keeps dates and hearts inside the couple', async () => {
    const { a } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const id = (await a.client.rpc('save_date', { p_id: null, p_title: 'Museum night' })).data as string;
    await a.client.rpc('toggle_date_like', { p_idea: 1 });
    expect((await outsider.client.from('planned_dates').select('id')).data).toEqual([]);
    expect((await outsider.client.from('date_likes').select('idea')).data).toEqual([]);
    expect((await outsider.client.rpc('save_date', { p_id: id, p_title: 'Hijack' })).error?.message).toContain('not_paired');
    expect((await outsider.client.rpc('toggle_date_like', { p_idea: 1 })).error?.message).toContain('not_paired');
    const { a: other } = await pairedCouple();
    expect((await other.client.rpc('save_date', { p_id: id, p_title: 'Hijack' })).error?.message).toContain('not_allowed');
    expect((await other.client.rpc('delete_date', { p_id: id })).error?.message).toContain('not_allowed');
    expect((await a.client.from('planned_dates').insert({ couple_id: id, title: 'direct' })).error).not.toBeNull();
  });
});

describe('our future', () => {
  it('builds a shared dream with steps, and lives it', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('save_future_item', { p_id: null, p_title: 'See the northern lights', p_note: 'In a glass igloo', p_category: 'travel', p_target_year: 2028 })).data as string;
    const s1 = (await b.client.rpc('add_future_step', { p_item: id, p_title: 'Pick a month' })).data as string;
    await a.client.rpc('add_future_step', { p_item: id, p_title: 'Save for the trip' });
    expect((await b.client.rpc('toggle_future_step', { p_step: s1 })).data).toBe(true);
    const steps = (await a.client.from('future_steps').select('title, done').eq('item_id', id).order('created_at')).data;
    expect(steps).toEqual([
      { title: 'Pick a month', done: true },
      { title: 'Save for the trip', done: false },
    ]);

    await b.client.rpc('set_future_status', { p_id: id, p_status: 'planning' });
    const before = await sparks(a);
    await a.client.rpc('set_future_status', { p_id: id, p_status: 'done' });
    expect((await b.client.from('future_items').select('status, done_at').eq('id', id).single()).data?.status).toBe('done');
    expect(await sparks(a)).toBe(before + 5);

    expect((await a.client.rpc('save_future_item', { p_id: null, p_title: 'x', p_category: 'chores' })).error?.message).toContain('invalid_dream');
    expect((await a.client.rpc('save_future_item', { p_id: null, p_title: 'x', p_target_year: 1990 })).error?.message).toContain('invalid_dream');

    // deleting the dream removes its steps
    expect((await b.client.rpc('delete_future_item', { p_id: id })).error).toBeNull();
    expect((await a.client.from('future_steps').select('id').eq('item_id', id)).data).toEqual([]);
  });

  it('keeps the board inside the couple and appears in the data export', async () => {
    const { a, b } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const id = (await a.client.rpc('save_future_item', { p_id: null, p_title: 'Learn to dance' })).data as string;
    await a.client.rpc('add_future_step', { p_item: id, p_title: 'Find a class' });
    expect((await outsider.client.from('future_items').select('id')).data).toEqual([]);
    expect((await outsider.client.from('future_steps').select('id')).data).toEqual([]);
    expect((await outsider.client.rpc('add_future_step', { p_item: id, p_title: 'x' })).error?.message).toContain('not_paired');
    const { a: other } = await pairedCouple();
    expect((await other.client.rpc('add_future_step', { p_item: id, p_title: 'x' })).error?.message).toContain('not_allowed');

    await b.client.rpc('toggle_date_like', { p_idea: 4 });
    const data = (await a.client.rpc('export_my_data')).data as Record<string, unknown[]>;
    expect(data.future_items).toHaveLength(1);
    expect(data.future_steps).toHaveLength(1);
    expect(data.date_likes).toEqual([]); // B's heart is not a match, so A's export does not show it
  });
});
