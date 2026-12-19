import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { admin, newUser, pairedCouple } from './helpers';

const audio = () => new Blob([new Uint8Array([26, 69, 223, 163, 1, 2, 3, 4])], { type: 'audio/webm' });
const jpg = () => new Blob([new Uint8Array([255, 216, 255, 1])], { type: 'image/jpeg' });
const inAMonth = () => new Date(Date.now() + 30 * 86400_000).toISOString();

describe('love check-in', () => {
  it('stays private until both partners share the same week, and sharing can be taken back', async () => {
    const { a, b } = await pairedCouple();
    const outsider = await newUser('Outsider');

    const first = await a.client.rpc('save_love_checkin', { p_receive: ['words', 'time'], p_give: ['touch'], p_note: 'A walk by the sea?', p_share: true });
    expect(first.error).toBeNull();
    expect((first.data as { swapped: boolean }).swapped).toBe(false);
    // B learns that A is ready, not what A wrote.
    expect((await b.client.rpc('love_week_status')).data).toMatchObject({ partner_ready: true });
    expect((await b.client.from('love_checkins').select('id')).data).toEqual([]);

    // B answers without sharing: still nothing crosses over, and A is not told B answered.
    await b.client.rpc('save_love_checkin', { p_receive: ['gifts'], p_share: false });
    expect((await b.client.from('love_checkins').select('user_id')).data).toEqual([{ user_id: b.id }]);
    expect((await a.client.from('love_checkins').select('user_id')).data).toEqual([{ user_id: a.id }]);
    expect((await a.client.rpc('love_week_status')).data).toMatchObject({ partner_ready: false });

    await new Promise((r) => setTimeout(r, 2100)); // one save every two seconds
    const swap = await b.client.rpc('save_love_checkin', { p_receive: ['gifts'], p_give: ['words'], p_share: true });
    expect((swap.data as { swapped: boolean }).swapped).toBe(true);
    const seen = (await b.client.from('love_checkins').select('user_id, receive, note').eq('user_id', a.id).single()).data;
    expect(seen).toEqual({ user_id: a.id, receive: ['words', 'time'], note: 'A walk by the sea?' });
    expect((await outsider.client.from('love_checkins').select('id')).data).toEqual([]);

    // A stops sharing: B no longer sees A's check-in.
    await new Promise((r) => setTimeout(r, 2100));
    await a.client.rpc('save_love_checkin', { p_receive: ['words'], p_share: false });
    expect((await b.client.from('love_checkins').select('id').eq('user_id', a.id)).data).toEqual([]);

    const data = (await b.client.rpc('export_my_data')).data as { love_checkins: unknown[] };
    expect(data.love_checkins).toHaveLength(1);
  });

  it('accepts only the five languages, at most two of each, and no direct writes', async () => {
    const { a } = await pairedCouple();
    expect((await a.client.rpc('save_love_checkin', { p_receive: [] })).error?.message).toContain('invalid_checkin');
    expect((await a.client.rpc('save_love_checkin', { p_receive: ['words', 'time', 'gifts'] })).error?.message).toContain('invalid_checkin');
    expect((await a.client.rpc('save_love_checkin', { p_receive: ['money'] })).error?.message).toContain('invalid_checkin');
    expect((await a.client.rpc('save_love_checkin', { p_receive: ['words', 'words'] })).error?.message).toContain('invalid_checkin');
    expect((await a.client.rpc('save_love_checkin', { p_receive: ['words'], p_note: 'x'.repeat(281) })).error?.message).toContain('invalid_checkin');
    const direct = await a.client.from('love_checkins').insert({ couple_id: randomUUID(), week: '2026-12-14', receive: ['words'] });
    expect(direct.error).not.toBeNull();
    expect((await (await newUser('Solo')).client.rpc('save_love_checkin', { p_receive: ['words'] })).error?.message).toContain('not_paired');
  });
});

describe('our songs', () => {
  it('lets both partners add, edit, choose “our song” and remove songs, linked to shared places only', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const place = (await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Sidi Bou Said' }).select().single()).data!;
    const secret = (await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Gift ideas', is_private: true }).select().single()).data!;

    const id = (await a.client.rpc('save_song', { p_id: null, p_title: 'La Vie en rose', p_artist: 'Édith Piaf', p_url: 'https://open.spotify.com/track/abc', p_folder: place.id })).data as string;
    expect(id).toBeTruthy();
    const other = (await b.client.rpc('save_song', { p_id: null, p_title: 'Habibi', p_url: 'https://youtu.be/xyz' })).data as string;

    expect((await a.client.rpc('save_song', { p_id: null, p_title: 'x', p_url: 'http://open.spotify.com/track/abc' })).error?.message).toContain('invalid_song');
    expect((await a.client.rpc('save_song', { p_id: null, p_title: 'x', p_url: 'https://evil.example/open.spotify.com' })).error?.message).toContain('invalid_song');
    expect((await a.client.rpc('save_song', { p_id: null, p_title: 'x', p_url: 'https://open.spotify.com.evil.example/x' })).error?.message).toContain('invalid_song');
    expect((await a.client.rpc('save_song', { p_id: null, p_title: '', p_artist: 'x' })).error?.message).toContain('invalid_song');
    expect((await a.client.rpc('save_song', { p_id: null, p_title: 'x', p_folder: secret.id })).error?.message).toContain('invalid_song');

    // Either partner edits and chooses our song; there is only ever one.
    expect((await b.client.rpc('save_song', { p_id: id, p_title: 'La Vie en rose', p_artist: 'Édith Piaf', p_note: 'Our first dance', p_folder: place.id })).error).toBeNull();
    await b.client.rpc('set_our_song', { p_id: id });
    await a.client.rpc('set_our_song', { p_id: other });
    const ours = (await a.client.from('songs').select('id, is_ours, note').order('created_at')).data!;
    expect(ours).toEqual([
      { id, is_ours: false, note: 'Our first dance' },
      { id: other, is_ours: true, note: null },
    ]);
    await a.client.rpc('set_our_song', { p_id: other, p_on: false });
    expect((await b.client.from('songs').select('id').eq('is_ours', true)).data).toEqual([]);

    expect((await outsider.client.from('songs').select('id')).data).toEqual([]);
    expect((await outsider.client.rpc('delete_song', { p_id: id })).error?.message).toContain('not_found');
    expect((await outsider.client.rpc('save_song', { p_id: id, p_title: 'Hacked' })).error?.message).toContain('not_paired');
    expect((await a.client.from('songs').update({ title: 'Direct' }).eq('id', id).select()).data ?? []).toEqual([]);

    expect(((await a.client.rpc('export_my_data')).data as { songs: unknown[] }).songs).toHaveLength(2);
    expect((await b.client.rpc('delete_song', { p_id: id })).error).toBeNull();
    expect((await a.client.from('songs').select('id')).data).toEqual([{ id: other }]);
  });
});

describe('surprises and voice notes in letters', () => {
  it('keeps a surprise’s words and chosen photos sealed until its day', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const place = (await a.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Our trip' }).select().single()).data!;
    const secret = (await b.client.from('memory_folders').insert({ couple_id: coupleId, title: 'Mine', is_private: true }).select().single()).data!;
    const photoPath = `${coupleId}/${place.id}/${randomUUID()}.jpg`;
    await b.client.storage.from('memories').upload(photoPath, jpg());
    const photo = (await b.client.from('memory_items').insert({ couple_id: coupleId, folder_id: place.id, kind: 'photo', storage_path: photoPath, mime: 'image/jpeg' }).select().single()).data!;
    const privPath = `${coupleId}/private/${b.id}/${randomUUID()}.jpg`;
    await b.client.storage.from('memories').upload(privPath, jpg());
    const hidden = (await b.client.from('memory_items').insert({ couple_id: coupleId, folder_id: secret.id, kind: 'photo', storage_path: privPath, mime: 'image/jpeg' }).select().single()).data!;

    // A cannot pick a photo from B's private folder (A cannot even see it), nor add photos to plain letters.
    expect((await a.client.rpc('send_letter', { p_kind: 'surprise', p_body: 'x', p_opens_at: inAMonth(), p_photos: [hidden.id] })).error?.message).toContain('invalid_photos');
    expect((await a.client.rpc('send_letter', { p_kind: 'letter', p_body: 'x', p_photos: [photo.id] })).error?.message).toContain('invalid_photos');
    expect((await a.client.rpc('send_letter', { p_kind: 'surprise', p_body: 'x', p_opens_at: new Date(Date.now() + 6 * 365 * 86400_000).toISOString() })).error?.message).toContain(
      'invalid_open_date',
    );

    const id = (await a.client.rpc('send_letter', { p_kind: 'surprise', p_title: 'Happy anniversary', p_body: 'Two years of us', p_opens_at: inAMonth(), p_photos: [photo.id] })).data as string;
    expect((await b.client.from('letters').select('kind, title').eq('id', id).single()).data).toEqual({ kind: 'surprise', title: 'Happy anniversary' });
    expect((await b.client.from('letter_bodies').select('body, photos').eq('letter_id', id)).data).toEqual([]);
    expect((await a.client.from('letter_bodies').select('body, photos').eq('letter_id', id).single()).data).toEqual({ body: 'Two years of us', photos: [photo.id] });

    await admin()
      .from('letters')
      .update({ opens_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', id);
    expect((await b.client.from('letter_bodies').select('body, photos').eq('letter_id', id).single()).data).toEqual({ body: 'Two years of us', photos: [photo.id] });

    // A surprise for a day that has come opens right away.
    const now = (await a.client.rpc('send_letter', { p_kind: 'surprise', p_body: 'Today!', p_opens_at: new Date(Date.now() - 60_000).toISOString() })).data as string;
    expect((await b.client.from('letter_bodies').select('body').eq('letter_id', now).single()).data?.body).toBe('Today!');
  });

  it('lets the partner play a letter’s voice note only once the letter has opened', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const path = `${coupleId}/letters/${a.id}/${randomUUID()}.webm`;

    expect((await b.client.storage.from('memories').upload(`${coupleId}/letters/${a.id}/${randomUUID()}.webm`, audio())).error).not.toBeNull();
    expect((await a.client.storage.from('memories').upload(path, audio())).error).toBeNull();
    // Not even the partner can play it before it belongs to a letter.
    expect((await b.client.storage.from('memories').download(path)).error).not.toBeNull();

    expect((await b.client.rpc('send_letter', { p_kind: 'note', p_body: '', p_voice_path: path, p_voice_ms: 4000 })).error?.message).toContain('invalid_voice');
    expect((await a.client.rpc('send_letter', { p_kind: 'note', p_body: '', p_voice_path: path })).error?.message).toContain('invalid_voice');
    const id = (await a.client.rpc('send_letter', { p_kind: 'capsule', p_body: '', p_voice_path: path, p_voice_ms: 4000, p_opens_at: inAMonth() })).data as string;
    expect(id).toBeTruthy();
    expect((await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'again', p_voice_path: path, p_voice_ms: 4000 })).error?.message).toContain('invalid_voice');

    expect((await a.client.storage.from('memories').download(path)).error).toBeNull();
    expect((await b.client.storage.from('memories').download(path)).error).not.toBeNull();
    expect((await b.client.from('letter_bodies').select('voice_path').eq('letter_id', id)).data).toEqual([]);

    await admin()
      .from('letters')
      .update({ opens_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', id);
    expect((await b.client.from('letter_bodies').select('voice_path, voice_ms').eq('letter_id', id).single()).data).toEqual({ voice_path: path, voice_ms: 4000 });
    expect((await b.client.storage.from('memories').download(path)).error).toBeNull();
    expect((await outsider.client.storage.from('memories').download(path)).error).not.toBeNull();
  });
});
