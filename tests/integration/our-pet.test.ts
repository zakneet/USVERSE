import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple } from './helpers';

const LOUKOUM = { p_name: ' Loukoum ', p_kind: 'cat', p_coat: 'ginger', p_collar: 'red' };

describe('our pet', () => {
  it('is adopted once for both, dressed and cared for by either', async () => {
    const { a, b } = await pairedCouple();
    expect((await a.client.rpc('adopt_pet', { ...LOUKOUM, p_name: '  ' })).error?.message).toContain('invalid_pet');
    expect((await a.client.rpc('adopt_pet', { ...LOUKOUM, p_coat: 'husky' })).error?.message).toContain('invalid_pet');
    expect((await a.client.rpc('adopt_pet', LOUKOUM)).error).toBeNull();
    expect((await b.client.rpc('adopt_pet', LOUKOUM)).error?.message).toContain('already_adopted');
    expect((await b.client.from('pets').select('name, kind, love').single()).data).toEqual({ name: 'Loukoum', kind: 'cat', love: 0 });

    expect((await b.client.rpc('dress_pet', { p_name: 'Harissa', p_collar: 'blue' })).error).toBeNull();
    expect((await b.client.rpc('dress_pet', { p_name: 'x'.repeat(25), p_collar: 'blue' })).error?.message).toContain('invalid_pet');

    expect((await a.client.rpc('care_for_pet', { p_care: 'feed' })).error).toBeNull();
    expect((await b.client.rpc('care_for_pet', { p_care: 'feed' })).error).toBeNull(); // welcome, but it was just fed
    expect((await b.client.rpc('care_for_pet', { p_care: 'stroke' })).error).toBeNull();
    expect((await a.client.rpc('care_for_pet', { p_care: 'scold' })).error?.message).toContain('invalid_care');
    expect((await a.client.from('pets').select('name, collar, love').single()).data).toEqual({ name: 'Harissa', collar: 'blue', love: 2 });

    const data = (await a.client.rpc('export_my_data')).data as { pet: { name: string } };
    expect(data.pet.name).toBe('Harissa');
  });

  it('stays inside the couple, and is only changed through its functions', async () => {
    const { a } = await pairedCouple();
    const { a: other } = await pairedCouple();
    const outsider = await newUser('Outsider');
    await a.client.rpc('adopt_pet', LOUKOUM);
    expect((await other.client.from('pets').select('name')).data).toEqual([]);
    expect((await outsider.client.from('pets').select('name')).data).toEqual([]);
    expect((await outsider.client.rpc('adopt_pet', LOUKOUM)).error?.message).toContain('not_paired');
    expect((await outsider.client.rpc('care_for_pet', { p_care: 'feed' })).error?.message).toContain('not_paired');
    expect((await other.client.rpc('care_for_pet', { p_care: 'feed' })).error?.message).toContain('not_found');
    expect((await a.client.from('pets').update({ love: 999 }).eq('name', 'Loukoum').select()).data ?? []).toEqual([]);
    expect((await a.client.from('pets').select('love').single()).data?.love).toBe(0);
  });
});
