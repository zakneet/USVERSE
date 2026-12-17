import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple } from './helpers';

async function houseFor() {
  const couple = await pairedCouple();
  const project = await couple.a.client.from('house_projects').insert({ couple_id: couple.coupleId, name: 'Our villa' }).select().single();
  if (project.error) throw project.error;
  return { ...couple, projectId: project.data.id as string };
}

describe('Dream House comments', () => {
  it('lets both partners comment, pin to a part and mark done; only the author deletes', async () => {
    const { a, b, projectId } = await houseFor();
    const general = (await a.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: '  More light in the kitchen?  ' })).data as string;
    const pinned = (await b.client.rpc('add_house_comment', { p_project: projectId, p_entity: 'wall_1', p_body: 'A window here 🌅' })).data as string;
    const seen = (await b.client.from('house_comments').select('id, body, entity_id, author_id').eq('project_id', projectId).order('created_at')).data ?? [];
    expect(seen.map((c) => [c.body, c.entity_id])).toEqual([
      ['More light in the kitchen?', null],
      ['A window here 🌅', 'wall_1'],
    ]);

    expect((await a.client.rpc('resolve_house_comment', { p_id: pinned, p_done: true })).error).toBeNull();
    const done = (await b.client.from('house_comments').select('resolved_at, resolved_by').eq('id', pinned).single()).data;
    expect(done?.resolved_at).not.toBeNull();
    expect(done?.resolved_by).toBe(a.id);
    expect((await b.client.rpc('resolve_house_comment', { p_id: pinned, p_done: false })).error).toBeNull();
    expect((await a.client.from('house_comments').select('resolved_at').eq('id', pinned).single()).data?.resolved_at).toBeNull();

    expect((await b.client.rpc('delete_house_comment', { p_id: general })).error?.message).toContain('not_allowed');
    expect((await a.client.rpc('delete_house_comment', { p_id: general })).error).toBeNull();
    expect((await a.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: '   ' })).error?.message).toContain('invalid_comment');
    expect((await a.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: 'x'.repeat(1001) })).error?.message).toContain('invalid_comment');

    const data = (await b.client.rpc('export_my_data')).data as { house_comments: { body: string }[] };
    expect(data.house_comments.map((c) => c.body)).toEqual(['A window here 🌅']);
  });

  it('keeps comments inside the couple and blocks direct writes', async () => {
    const { a, projectId } = await houseFor();
    const outsider = await newUser('Outsider');
    const other = await pairedCouple();
    const id = (await a.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: 'Pool by the terrace' })).data as string;

    expect((await outsider.client.from('house_comments').select('id')).data).toEqual([]);
    expect((await other.a.client.from('house_comments').select('id')).data).toEqual([]);
    expect((await outsider.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: 'hi' })).error?.message).toContain('not_paired');
    expect((await other.a.client.rpc('add_house_comment', { p_project: projectId, p_entity: null, p_body: 'hi' })).error?.message).toContain('not_allowed');
    expect((await other.a.client.rpc('resolve_house_comment', { p_id: id, p_done: true })).error?.message).toContain('not_allowed');
    expect((await other.a.client.rpc('delete_house_comment', { p_id: id })).error?.message).toContain('not_allowed');

    const direct = await a.client.from('house_comments').insert({ project_id: projectId, couple_id: other.coupleId, body: 'sneaky' });
    expect(direct.error).not.toBeNull();
    expect((await a.client.from('house_comments').update({ body: 'edited' }).eq('id', id).select()).data ?? []).toEqual([]);
    expect((await a.client.from('house_comments').select('body').eq('id', id).single()).data?.body).toBe('Pool by the terrace');
  });
});
