import { describe, expect, it } from 'vitest';
import { HouseSyncEngine, type EngineEvent } from '../../src/features/house/sync/engine';
import { SupabaseHouseTransport } from '../../src/features/house/sync/supabaseTransport';
import type { Item, Opening, Wall } from '../../src/features/house/model/types';
import { newUser, pairedCouple, sleep, waitFor } from './helpers';

const wall: Wall = { type: 'wall', level: 'L0', a: [0, 0], b: [5, 0], thickness: 0.2, height: 2.7, left: { mat: 'paint-warm-white' }, right: { mat: 'plaster-sand' } };
const sofa: Item = { type: 'item', level: 'L0', cat: 'sofa-l', pos: [2, 0, 1.5], rot: 0, mats: { fabric: { mat: 'linen-sand' } } };

async function twoEditors() {
  const { a, b, coupleId } = await pairedCouple();
  const project = await a.client.from('house_projects').insert({ couple_id: coupleId, name: 'Our villa' }).select().single();
  if (project.error) throw project.error;
  const ea = new HouseSyncEngine(new SupabaseHouseTransport(a.client), project.data.id);
  const eb = new HouseSyncEngine(new SupabaseHouseTransport(b.client), project.data.id);
  await ea.start();
  await eb.start();
  await waitFor(() => ea.status === 'live' && eb.status === 'live');
  await sleep(300); // let both realtime subscriptions settle
  return { a, b, ea, eb, projectId: project.data.id as string };
}

describe('Our Dream House — real backend, two accounts', () => {
  it('TEST 1 — both partners open the same project; outsiders cannot', async () => {
    const { b, projectId } = await twoEditors();
    const seen = await b.client.from('house_projects').select('id');
    expect(seen.data!.map((r) => r.id)).toContain(projectId);
    const eve = await newUser('Eve');
    expect((await eve.client.from('house_projects').select('id')).data).toHaveLength(0);
    const hack = await eve.client.rpc('submit_house_ops', { p_project: projectId, p_batch: crypto.randomUUID(), p_ops: [{ k: 'create', id: 'x', data: wall, base: 0 }] });
    expect(hack.error).not.toBeNull();
    // clients cannot bypass the op pipeline
    const direct = await b.client
      .from('house_projects')
      .update({ doc: {} } as never)
      .eq('id', projectId);
    expect(direct.error).not.toBeNull();
  });

  it('TEST 2/3/4 — wall, sofa and material changes reach the partner in real time', async () => {
    const { ea, eb } = await twoEditors();
    ea.apply([{ k: 'create', id: 'w1', data: wall, base: 0 }], 'wall');
    await waitFor(() => !!eb.view.w1);
    eb.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }], 'sofa');
    await waitFor(() => !!ea.view.s1);
    expect((ea.view.s1 as Item).pos).toEqual([2, 0, 1.5]);
    ea.apply([{ k: 'update', id: 's1', patch: { mats: { fabric: { mat: 'velvet-berry' } } }, base: 0 }]);
    await waitFor(() => (eb.view.s1 as Item).mats?.fabric.mat === 'velvet-berry');
    const win: Opening = { type: 'opening', wall: 'w1', kind: 'full-window', offset: 2.5, width: 2, height: 2.4, sill: 0.1, frame: { mat: 'metal-black' } };
    ea.apply([{ k: 'create', id: 'o1', data: win, base: 0 }]);
    await waitFor(() => !!eb.view.o1);
  });

  it('TEST 5 — simultaneous edits in different rooms are all kept', async () => {
    const { ea, eb } = await twoEditors();
    const jobs: Promise<unknown>[] = [];
    for (let i = 0; i < 6; i++) {
      ea.apply([{ k: 'create', id: `a${i}`, data: { ...wall, a: [0, i], b: [4, i] }, base: 0 }]);
      eb.apply([{ k: 'create', id: `b${i}`, data: { ...wall, a: [10, i], b: [14, i] }, base: 0 }]);
      jobs.push(sleep(10));
    }
    await Promise.all(jobs);
    await waitFor(() => Object.keys(ea.view).length === 12 && Object.keys(eb.view).length === 12 && !ea.hasUnsaved && !eb.hasUnsaved);
    expect(ea.rev).toBe(eb.rev);
    expect(Object.keys(ea.view).sort()).toEqual(Object.keys(eb.view).sort());
  });

  it('TEST 6 — same object, same field: predictable winner + explicit feedback', async () => {
    const { ea, eb } = await twoEditors();
    ea.apply([{ k: 'create', id: 's1', data: sofa, base: 0 }]);
    await waitFor(() => !!eb.view.s1);
    const events: EngineEvent[] = [];
    eb.on((e) => events.push(e));
    // both move the sofa from the same known revision
    ea.apply([{ k: 'update', id: 's1', patch: { pos: [1, 0, 1] }, base: 0 }]);
    await waitFor(() => !ea.hasUnsaved);
    // eb has not necessarily seen it yet; force an edit based on its stale rev
    const staleBase = 1;
    eb['pending'].push({ batch: { id: crypto.randomUUID(), ops: [{ k: 'update', id: 's1', patch: { pos: [4, 0, 4] }, base: staleBase }] } });
    void eb.flush();
    await waitFor(() => events.some((e) => e.type === 'conflict'));
    await waitFor(() => JSON.stringify((eb.view.s1 as Item).pos) === JSON.stringify([1, 0, 1]));
    expect((ea.view.s1 as Item).pos).toEqual([1, 0, 1]);
  });

  it('TEST 8 — closing and reopening restores the complete house', async () => {
    const { a, ea, projectId } = await twoEditors();
    ea.apply([
      { k: 'create', id: 'w1', data: wall, base: 0 },
      { k: 'create', id: 's1', data: sofa, base: 0 },
    ]);
    await waitFor(() => !ea.hasUnsaved);
    ea.dispose();
    const reopened = new HouseSyncEngine(new SupabaseHouseTransport(a.client), projectId);
    await reopened.start();
    expect(Object.keys(reopened.view).sort()).toEqual(['s1', 'w1']);
    reopened.dispose();
  });

  it('TEST 9 — a partner that missed events converges after reconnecting', async () => {
    const { b, ea, eb, projectId } = await twoEditors();
    eb.dispose(); // B goes away
    for (let i = 0; i < 5; i++) ea.apply([{ k: 'create', id: `w${i}`, data: { ...wall, a: [0, i], b: [3, i] }, base: 0 }]);
    await waitFor(() => !ea.hasUnsaved);
    const back = new HouseSyncEngine(new SupabaseHouseTransport(b.client), projectId);
    await back.start();
    expect(Object.keys(back.view)).toHaveLength(5);
    expect(back.rev).toBe(ea.rev);
    back.dispose();
  });

  it('saves versions server-side and restores them through the op pipeline', async () => {
    const { a, ea, eb, projectId } = await twoEditors();
    ea.apply([{ k: 'create', id: 'w1', data: wall, base: 0 }]);
    await waitFor(() => !ea.hasUnsaved);
    const v = await a.client.rpc('save_house_version', { p_project: projectId, p_name: 'Before the extension' });
    expect(v.error).toBeNull();
    ea.apply([{ k: 'delete', id: 'w1', base: 0 }]);
    await waitFor(() => !eb.view.w1);
    const saved = await a.client.from('house_versions').select('doc').eq('id', v.data).single();
    const { diffDocs } = await import('../../src/features/house/model/ops');
    ea.apply(diffDocs(ea.view, saved.data!.doc), 'restore');
    await waitFor(() => !!eb.view.w1);
  });

  it('helper proposals need the other partner: author cannot self-approve, outsiders see nothing', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const project = await a.client.from('house_projects').insert({ couple_id: coupleId, name: 'Proposals' }).select().single();
    const ops = [{ k: 'create', id: 'sofa-1', data: sofa, base: 0 }];
    const prop = await a.client.from('house_proposals').insert({ project_id: project.data!.id, couple_id: coupleId, title: 'Furnish the living room', ops }).select().single();
    expect(prop.error).toBeNull();
    expect(prop.data!.status).toBe('pending');
    expect(prop.data!.author_id).toBe(a.id);

    // status and author are not client-writable
    const forged = await a.client.from('house_proposals').insert({ project_id: project.data!.id, couple_id: coupleId, title: 'x', ops, status: 'approved' } as never);
    expect(forged.error).not.toBeNull();

    expect((await a.client.rpc('decide_house_proposal', { p_id: prop.data!.id, p_approve: true })).error).not.toBeNull();
    const eve = await newUser('Eve');
    expect((await eve.client.from('house_proposals').select('id')).data).toHaveLength(0);
    expect((await eve.client.rpc('decide_house_proposal', { p_id: prop.data!.id, p_approve: true })).error).not.toBeNull();
    const intrude = await eve.client.from('house_proposals').insert({ project_id: project.data!.id, couple_id: coupleId, title: 'x', ops });
    expect(intrude.error).not.toBeNull();

    // the partner cannot delete it, only decide
    await b.client.from('house_proposals').delete().eq('id', prop.data!.id);
    expect((await a.client.from('house_proposals').select('id').eq('id', prop.data!.id)).data).toHaveLength(1);
    const decided = await b.client.rpc('decide_house_proposal', { p_id: prop.data!.id, p_approve: true });
    expect(decided.data).toBe('approved');
    expect((await b.client.rpc('decide_house_proposal', { p_id: prop.data!.id, p_approve: false })).data).toBe('approved');
    // a decided proposal can no longer be withdrawn
    await a.client.from('house_proposals').delete().eq('id', prop.data!.id);
    expect((await a.client.from('house_proposals').select('status').eq('id', prop.data!.id).single()).data!.status).toBe('approved');

    const second = await b.client.from('house_proposals').insert({ project_id: project.data!.id, couple_id: coupleId, title: 'Garden', ops }).select().single();
    await b.client.from('house_proposals').delete().eq('id', second.data!.id);
    expect((await a.client.from('house_proposals').select('id').eq('id', second.data!.id)).data).toHaveLength(0);
  });
});
