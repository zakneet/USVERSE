import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple } from './helpers';

describe('shared counters', () => {
  it('lets both partners create, bump, rename and delete a counter', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('save_tracker', { p_id: null, p_title: 'Films together', p_emoji: '🎬' })).data as string;
    expect((await b.client.rpc('bump_tracker', { p_id: id, p_delta: 1 })).data).toBe(1);
    expect((await a.client.rpc('bump_tracker', { p_id: id, p_delta: 1 })).data).toBe(2);
    expect((await b.client.rpc('bump_tracker', { p_id: id, p_delta: -1 })).data).toBe(1);
    expect((await b.client.rpc('bump_tracker', { p_id: id, p_delta: -1 })).data).toBe(0);
    expect((await b.client.rpc('bump_tracker', { p_id: id, p_delta: -1 })).data).toBe(0); // never below zero
    expect((await a.client.rpc('bump_tracker', { p_id: id, p_delta: 5 })).error?.message).toContain('invalid_counter');

    expect((await b.client.rpc('save_tracker', { p_id: id, p_title: 'Cinema nights', p_emoji: '🍿' })).error).toBeNull();
    expect((await a.client.from('trackers').select('title, emoji, count').eq('id', id).single()).data).toEqual({ title: 'Cinema nights', emoji: '🍿', count: 0 });
    expect((await a.client.rpc('save_tracker', { p_id: null, p_title: '', p_emoji: '🍿' })).error?.message).toContain('invalid_counter');
    expect((await a.client.rpc('save_tracker', { p_id: null, p_title: 'x'.repeat(41), p_emoji: '🍿' })).error?.message).toContain('invalid_counter');

    const data = (await a.client.rpc('export_my_data')).data as { trackers: unknown[] };
    expect(data.trackers).toHaveLength(1);
    expect((await b.client.rpc('delete_tracker', { p_id: id })).error).toBeNull();
    expect((await a.client.from('trackers').select('id')).data).toEqual([]);
  });

  it('keeps counters inside the couple', async () => {
    const { a } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const { a: other } = await pairedCouple();
    const id = (await a.client.rpc('save_tracker', { p_id: null, p_title: 'Sushi nights', p_emoji: '🍣' })).data as string;
    expect((await outsider.client.from('trackers').select('id')).data).toEqual([]);
    expect((await other.client.from('trackers').select('id')).data).toEqual([]);
    expect((await outsider.client.rpc('bump_tracker', { p_id: id, p_delta: 1 })).error?.message).toContain('not_paired');
    expect((await other.client.rpc('bump_tracker', { p_id: id, p_delta: 1 })).error?.message).toContain('not_allowed');
    expect((await other.client.rpc('delete_tracker', { p_id: id })).error?.message).toContain('not_allowed');
    expect((await a.client.from('trackers').update({ count: 99 }).eq('id', id).select()).data ?? []).toEqual([]);
    expect((await a.client.from('trackers').select('count').eq('id', id).single()).data?.count).toBe(0);
  });
});
