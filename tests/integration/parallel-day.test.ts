import { describe, expect, it } from 'vitest';
import { admin, newUser, pairedCouple, type TestUser } from './helpers';

/** The calendar day in a time zone, as YYYY-MM-DD. */
const dayIn = (tz: string, offsetDays = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() + offsetDays * 86400_000));
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const setZone = (u: TestUser, tz: string) => admin().from('profiles').update({ timezone: tz }).eq('id', u.id);
const coupleOf = async (u: TestUser) => (await u.client.rpc('my_couple_id')).data as string;
const sparks = async (u: TestUser) => (await u.client.from('couple_world').select('sparks').single()).data?.sparks as number;

describe('parallel day', () => {
  it('keeps each answer sealed until both partners have answered the same day', async () => {
    const { a, b } = await pairedCouple();
    const day = dayIn('UTC');
    const before = await sparks(a);

    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'Sunny and slow' })).data).toEqual({ revealed: false });
    // B knows A has answered, but cannot read it yet.
    expect((await b.client.from('parallel_entries').select('user_id').eq('day', day)).data).toEqual([{ user_id: a.id }]);
    expect((await b.client.from('parallel_answers').select('body').eq('day', day)).data).toEqual([]);
    // A can change her answer while it is still sealed.
    await new Promise((r) => setTimeout(r, 2100));
    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'Sunny, slow, happy' })).error).toBeNull();

    expect((await b.client.rpc('answer_parallel_day', { p_day: day, p_body: 'Rainy but cosy' })).data).toEqual({ revealed: true });
    const seenByA = (await a.client.from('parallel_answers').select('user_id, body').eq('day', day).order('user_id')).data ?? [];
    expect(seenByA.map((r) => r.body).sort()).toEqual(['Rainy but cosy', 'Sunny, slow, happy']);
    expect(await sparks(a)).toBe(before + 4);

    // Once revealed, answers are final.
    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'changed' })).error?.message).toContain('already_revealed');
  });

  it('lets each partner answer in their own day, across time zones', async () => {
    const { a, b } = await pairedCouple();
    await setZone(a, 'America/Los_Angeles');
    await setZone(b, 'Europe/Paris');
    const aDay = dayIn('America/Los_Angeles');
    const bDay = dayIn('Europe/Paris');

    // A answers her today; for B that day is today or yesterday, so B can match it.
    expect((await a.client.rpc('answer_parallel_day', { p_day: aDay, p_body: 'Morning coffee' })).error).toBeNull();
    expect((await b.client.rpc('answer_parallel_day', { p_day: aDay, p_body: 'Evening tea' })).data).toEqual({ revealed: true });

    // Tomorrow and older days are refused.
    expect((await b.client.rpc('answer_parallel_day', { p_day: shift(bDay, 1), p_body: 'too early' })).error?.message).toContain('invalid_day');
    expect((await a.client.rpc('answer_parallel_day', { p_day: shift(aDay, -2), p_body: 'too late' })).error?.message).toContain('invalid_day');
  });

  it('refuses empty or oversized answers and people outside the couple', async () => {
    const { a, b } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const day = dayIn('UTC');
    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: '   ' })).error?.message).toContain('invalid_answer');
    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'x'.repeat(281) })).error?.message).toContain('invalid_answer');
    expect((await outsider.client.rpc('answer_parallel_day', { p_day: day, p_body: 'hi' })).error?.message).toContain('not_paired');

    await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'mine' });
    await b.client.rpc('answer_parallel_day', { p_day: day, p_body: 'yours' });
    expect((await outsider.client.from('parallel_entries').select('id')).data).toEqual([]);
    expect((await outsider.client.from('parallel_answers').select('body')).data).toEqual([]);
    // no direct writes
    const direct = await a.client.from('parallel_entries').insert({ couple_id: await coupleOf(a), day, user_id: a.id });
    expect(direct.error).not.toBeNull();
  });

  it('keeps a photo answer private until the day is revealed', async () => {
    const { a, b } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const couple = await coupleOf(a);
    const day = dayIn('UTC');
    const path = `${couple}/parallel/${a.id}/${day}/sky.jpg`;
    const jpg = () => new Blob([new Uint8Array([255, 216, 255, 1])], { type: 'image/jpeg' });

    expect((await a.client.storage.from('memories').upload(path, jpg())).error).toBeNull();
    // B cannot write into A's folder, nor answer with A's photo.
    expect((await b.client.storage.from('memories').upload(`${couple}/parallel/${a.id}/${day}/fake.jpg`, jpg())).error).not.toBeNull();
    expect((await b.client.rpc('answer_parallel_day', { p_day: day, p_photo_path: path })).error?.message).toContain('invalid_answer');
    // A cannot point at a file that does not exist.
    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_photo_path: `${couple}/parallel/${a.id}/${day}/nope.jpg` })).error?.message).toContain('invalid_answer');

    expect((await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'Look up!', p_photo_path: path })).error).toBeNull();
    expect((await a.client.storage.from('memories').download(path)).error).toBeNull();
    expect((await b.client.storage.from('memories').download(path)).error).not.toBeNull();

    await b.client.rpc('answer_parallel_day', { p_day: day, p_body: 'Clouds here' });
    expect((await b.client.storage.from('memories').download(path)).error).toBeNull();
    expect((await outsider.client.storage.from('memories').download(path)).error).not.toBeNull();
    // The janitor does not treat answer photos as orphans.
    expect((await a.client.rpc('my_orphaned_media')).data ?? []).not.toContain(path);
  });

  it('exports a partner’s answer only for revealed days', async () => {
    const { a, b } = await pairedCouple();
    const day = dayIn('UTC');
    await b.client.rpc('answer_parallel_day', { p_day: day, p_body: 'secret for now' });
    const sealed = (await a.client.rpc('export_my_data')).data as { parallel_days: { user_id: string; body: string | null }[] };
    expect(sealed.parallel_days).toEqual([expect.objectContaining({ user_id: b.id, body: null })]);

    await a.client.rpc('answer_parallel_day', { p_day: day, p_body: 'mine' });
    const open = (await a.client.rpc('export_my_data')).data as { parallel_days: { body: string | null }[] };
    expect(open.parallel_days.map((d) => d.body).sort()).toEqual(['mine', 'secret for now']);
  });
});
