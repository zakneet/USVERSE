import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { admin, newUser, pairedCouple } from './helpers';

type Story = {
  photos?: { id: string; path: string }[];
  sentences?: { by: string; at: string; text: string }[];
  places?: { title: string; on: string }[];
  events?: { title: string; on: string }[];
  dates?: { title: string; on: string }[];
  songs?: { title: string; place: string | null }[];
  began?: string;
};

const start = (c: SupabaseClient, game: string, rounds: number) => c.rpc('start_game', { p_game: game, p_rounds: rounds });
const session = async (c: SupabaseClient, id: string) =>
  (await c.from('game_sessions').select('game, rounds, mood, story').eq('id', id).single()).data as { game: string; rounds: number; mood: string; story: Story } | null;
const daysAgo = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);

async function folder(couple: string, by: string, title: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await admin()
    .from('memory_folders')
    .insert({ couple_id: couple, created_by: by, title, ...extra })
    .select('id')
    .single();
  if (error) throw error;
  return data.id as string;
}

async function photos(couple: string, by: string, folderId: string, n: number, dir = folderId) {
  const rows = Array.from({ length: n }, (_, i) => ({ couple_id: couple, folder_id: folderId, author_id: by, kind: 'photo', storage_path: `${couple}/${dir}/p${i}.jpg`, mime: 'image/jpeg' }));
  const { error } = await admin().from('memory_items').insert(rows);
  if (error) throw error;
}

async function letter(couple: string, by: string, kind: string, body: string, opensAt?: string) {
  const db = admin();
  const { data, error } = await db
    .from('letters')
    .insert({ couple_id: couple, sender_id: by, kind, ...(opensAt ? { opens_at: opensAt } : {}) })
    .select('id')
    .single();
  if (error) throw error;
  const b = await db.from('letter_bodies').insert({ letter_id: data.id, couple_id: couple, body });
  if (b.error) throw b.error;
}

describe('games from our story', () => {
  it('say what is missing when there is not enough shared material yet', async () => {
    const { a } = await pairedCouple();
    expect((await start(a.client, 'photo-match', 1)).error?.message).toContain('not_enough_photos');
    expect((await start(a.client, 'finish-sentence', 6)).error?.message).toContain('not_enough_letters');
    expect((await start(a.client, 'remember-when', 8)).error?.message).toContain('not_enough_story');
    expect((await (await newUser('Solo')).client.rpc('start_game', { p_game: 'photo-match', p_rounds: 1 })).error?.message).toContain('not_paired');
  });

  it('deal photo memory cards only from shared folders, and only the couple sees them', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const shared = await folder(coupleId, a.id, 'Sidi Bou Said');
    const secret = await folder(coupleId, a.id, 'Gift ideas', { is_private: true });
    await photos(coupleId, a.id, shared, 5);
    await photos(coupleId, a.id, secret, 6, `private/${a.id}`);

    const id = (await start(b.client, 'photo-match', 9)).data as string;
    const s = await session(a.client, id);
    expect(s?.rounds).toBe(1);
    expect(s?.story.photos).toHaveLength(5);
    expect(s?.story.photos!.every((p) => p.path.startsWith(`${coupleId}/${shared}/`))).toBe(true);
    expect(await session(outsider.client, id)).toBeNull();
  });

  it('finish sentences only from letters that have opened, never a sealed capsule or surprise', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const outsider = await newUser('Outsider');
    await letter(coupleId, a.id, 'note', 'I love the way you laugh at my terrible jokes every morning. You make every ordinary day softer for me.');
    await letter(coupleId, b.id, 'letter', 'Thank you for the tea you made me when I was sick.\nI will never forget that quiet evening with you.');
    const later = new Date(Date.now() + 30 * 86400_000).toISOString();
    await letter(coupleId, a.id, 'capsule', 'This secret capsule sentence must stay hidden until next year.', later);
    await letter(coupleId, b.id, 'surprise', 'This secret surprise sentence must stay hidden until the day.', later);

    const id = (await start(a.client, 'finish-sentence', 40)).data as string;
    const s = await session(b.client, id);
    const texts = s!.story.sentences!.map((x) => x.text);
    expect(texts.sort()).toEqual(
      [
        'I love the way you laugh at my terrible jokes every morning.',
        'I will never forget that quiet evening with you.',
        'Thank you for the tea you made me when I was sick.',
        'You make every ordinary day softer for me.',
      ].sort(),
    );
    expect(texts.some((x) => x.includes('secret'))).toBe(false);
    // Rounds are capped by the sentences there are.
    expect(s?.rounds).toBe(4);
    expect(new Set(s!.story.sentences!.map((x) => x.by))).toEqual(new Set([a.id, b.id]));
    expect(await session(outsider.client, id)).toBeNull();
  });

  it('ask "Remember when…" about lived, shared memories only', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const db = admin();
    const tunis = await folder(coupleId, a.id, 'Tunis medina', { visited_on: daysAgo(400) });
    await folder(coupleId, b.id, 'Carthage', { visited_on: daysAgo(200) });
    await folder(coupleId, a.id, 'Ring shopping', { visited_on: daysAgo(10), is_private: true });
    await db.from('couple_events').insert([
      { couple_id: coupleId, created_by: a.id, title: 'First trip', starts_on: daysAgo(300), kind: 'trip' },
      { couple_id: coupleId, created_by: a.id, title: 'Next summer', starts_on: daysAgo(-120), kind: 'trip' },
      { couple_id: coupleId, created_by: b.id, title: 'Sam’s birthday', starts_on: daysAgo(50), kind: 'birthday' },
    ]);
    await db.from('songs').insert({ couple_id: coupleId, added_by: a.id, title: 'La Vie en rose', folder_id: tunis, is_ours: true });

    const id = (await start(b.client, 'remember-when', 40)).data as string;
    const s = await session(a.client, id);
    expect(s?.story.places!.map((p) => p.title).sort()).toEqual(['Carthage', 'Tunis medina']);
    expect(s?.story.events!.map((e) => e.title)).toEqual(['First trip']);
    expect(s?.story.songs).toEqual([expect.objectContaining({ title: 'La Vie en rose', place: 'Tunis medina' })]);
    expect(s?.story.began).toBeTruthy();
    // One question per memory, plus when our story began.
    expect(s?.rounds).toBe(4);
    expect(s?.mood).toBe('mix');

    // Answers stay sealed until both answered, as in every quiz.
    await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'answer', p_payload: { choice: 1 }, p_sealed: true });
    expect((await b.client.from('game_moves').select('id').eq('session_id', id)).data).toEqual([]);
  });
});
