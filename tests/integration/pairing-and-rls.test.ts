import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple } from './helpers';

describe('authentication & pairing', () => {
  it('creates a profile and reminder settings for every new account', async () => {
    const u = await newUser('Nour');
    const { data } = await u.client.from('profiles').select('display_name').single();
    expect(data!.display_name).toBe('Nour');
    const r = await u.client.from('memory_reminders').select('cadence').single();
    expect(r.data!.cadence).toBe('weekly');
  });

  it('requires consent from both partners before a couple exists', async () => {
    const a = await newUser('A');
    const b = await newUser('B');
    const inv = await a.client.rpc('create_invitation');
    expect(inv.data.code).toMatch(/^[A-Z2-9]{6}$/);

    const preview = await b.client.rpc('preview_invitation', { p_code: inv.data.code.toLowerCase() });
    expect(preview.data.display_name).toBe('A');

    const noConsent = await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: false });
    expect(noConsent.error?.message).toContain('consent_required');

    await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
    // claimed but not confirmed: nobody is paired yet
    expect((await b.client.rpc('my_couple_id')).data).toBeNull();
    const pending = await a.client.rpc('pending_claim');
    expect(pending.data.display_name).toBe('B');

    const couple = await a.client.rpc('confirm_pairing', { p_invitation: inv.data.id, p_approve: true });
    expect(couple.data).toBeTruthy();
    expect((await b.client.rpc('my_couple_id')).data).toBe(couple.data);
  });

  it('lets the inviter refuse a claim', async () => {
    const a = await newUser('A');
    const b = await newUser('B');
    const inv = await a.client.rpc('create_invitation');
    await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
    await a.client.rpc('confirm_pairing', { p_invitation: inv.data.id, p_approve: false });
    expect((await a.client.rpc('my_couple_id')).data).toBeNull();
    const again = await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
    expect(again.error?.message).toContain('invalid_invitation');
  });

  it('prevents self-pairing, third partners and code theft', async () => {
    const { a, b } = await pairedCouple();
    const c = await newUser('C');
    const own = await c.client.rpc('create_invitation');
    const self = await c.client.rpc('claim_invitation', { p_code: own.data.code, p_consent: true });
    expect(self.error?.message).toContain('cannot_pair_self');

    // a paired user cannot join another couple
    const steal = await a.client.rpc('claim_invitation', { p_code: own.data.code, p_consent: true });
    expect(steal.error?.message).toContain('already_paired');
    expect((await b.client.rpc('create_invitation')).error?.message).toContain('already_paired');

    // a code already claimed by someone else cannot be claimed again
    const d = await newUser('D');
    const e = await newUser('E');
    await d.client.rpc('claim_invitation', { p_code: own.data.code, p_consent: true });
    const late = await e.client.rpc('claim_invitation', { p_code: own.data.code, p_consent: true });
    expect(late.error?.message).toContain('invalid_invitation');
  });
});

describe('row level security', () => {
  it('isolates couple data from everyone else', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Eve');

    const folder = await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Sidi Bou Said', place_name: 'Sidi Bou Said', latitude: 36.87, longitude: 10.34 }).select().single();
    expect(folder.error).toBeNull();

    // partner sees it, outsider does not
    expect((await b.client.from('memory_folders').select('id')).data).toHaveLength(1);
    expect((await outsider.client.from('memory_folders').select('id')).data).toHaveLength(0);

    // outsider cannot write into the couple
    const intrude = await outsider.client.from('memory_folders').insert({ couple_id: coupleId, title: 'x' });
    expect(intrude.error).not.toBeNull();
    const intrudeItem = await outsider.client.from('memory_items').insert({ couple_id: coupleId, folder_id: folder.data!.id, kind: 'note', body: 'hi' });
    expect(intrudeItem.error).not.toBeNull();

    // profiles: partner visible, outsider invisible
    expect((await b.client.from('profiles').select('id')).data).toHaveLength(2);
    expect((await outsider.client.from('profiles').select('id')).data).toHaveLength(1);
  });

  it('keeps private notes and private folders private', async () => {
    const { a, b, coupleId } = await pairedCouple();
    await a.client.from('private_notes').insert({ body: 'surprise plan' });
    expect((await b.client.from('private_notes').select('id')).data).toHaveLength(0);

    const priv = await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Gift ideas' }).select().single();
    await a.client.rpc('set_folder_privacy', { p_folder: priv.data!.id, p_private: true });
    expect((await b.client.from('memory_folders').select('id')).data).toHaveLength(0);
    // partner cannot flip privacy of someone else's folder
    const flip = await b.client.rpc('set_folder_privacy', { p_folder: priv.data!.id, p_private: false });
    expect(flip.error).not.toBeNull();
  });

  it('shares mood check-ins only when the person chooses to', async () => {
    const { a, b, coupleId } = await pairedCouple();
    await a.client.from('mood_checkins').insert({ couple_id: coupleId, mood: 'rainy', energy: 2, shared: false });
    await a.client.from('mood_checkins').insert({ couple_id: coupleId, mood: 'sunny', energy: 4, need: 'hug', shared: true });
    const seen = await b.client.from('mood_checkins').select('mood');
    expect(seen.data!.map((r) => r.mood)).toEqual(['sunny']);
  });

  it('both partners can rename a shared folder; only the creator deletes it', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const f = await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Beach' }).select().single();
    const rename = await b.client.from('memory_folders').update({ title: 'Hammamet beach day' }).eq('id', f.data!.id).select();
    expect(rename.data![0].title).toBe('Hammamet beach day');
    await b.client.from('memory_folders').delete().eq('id', f.data!.id);
    expect((await a.client.from('memory_folders').select('id')).data).toHaveLength(1);
  });

  it('stores media privately per couple', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Eve');
    const path = `${coupleId}/f1/photo.jpg`;
    const up = await a.client.storage.from('memories').upload(path, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }));
    expect(up.error).toBeNull();
    expect((await b.client.storage.from('memories').download(path)).error).toBeNull();
    expect((await outsider.client.storage.from('memories').download(path)).error).not.toBeNull();
    const intrude = await outsider.client.storage.from('memories').upload(`${coupleId}/f1/x.jpg`, new Blob([new Uint8Array([1])], { type: 'image/jpeg' }));
    expect(intrude.error).not.toBeNull();
    // private area: only the owner
    const privPath = `${coupleId}/private/${a.id}/secret.jpg`;
    await a.client.storage.from('memories').upload(privPath, new Blob([new Uint8Array([9])], { type: 'image/jpeg' }));
    expect((await b.client.storage.from('memories').download(privPath)).error).not.toBeNull();
    // each person lists only their own uploads; fresh uploads are never reported as orphans
    const mine = await a.client.rpc('my_media_paths');
    expect(mine.data).toEqual(expect.arrayContaining([path, privPath]));
    expect((await b.client.rpc('my_media_paths')).data).toEqual([]);
    expect((await a.client.rpc('my_orphaned_media')).data).toEqual([]);
  });

  it('closing the space removes shared data for both partners', async () => {
    const { a, b, coupleId } = await pairedCouple();
    await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'x' });
    expect((await b.client.rpc('close_couple_space', { p_confirm: 'nope' })).error).not.toBeNull();
    await b.client.rpc('close_couple_space', { p_confirm: 'CLOSE' });
    expect((await a.client.rpc('my_couple_id')).data).toBeNull();
    expect((await a.client.from('memory_folders').select('id')).data).toHaveLength(0);
  });

  it('exports and deletes an account', async () => {
    const { a, b } = await pairedCouple();
    const exp = await a.client.rpc('export_my_data');
    expect(exp.data.profile.display_name).toBe('Lina');
    expect(exp.data.partner.display_name).toBe('Sam');
    const del = await a.client.rpc('delete_my_account', { p_confirm: 'DELETE' });
    expect(del.error).toBeNull();
    expect((await b.client.rpc('my_couple_id')).data).toBeNull();
  });
});
