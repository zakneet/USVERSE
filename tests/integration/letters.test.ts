import { describe, expect, it } from 'vitest';
import { admin, newUser, pairedCouple } from './helpers';

const inAWeek = () => new Date(Date.now() + 7 * 86400_000).toISOString();

describe('letters and time capsules', () => {
  it('delivers a note to the partner and lets them mark it read', async () => {
    const { a, b } = await pairedCouple();
    const sent = await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'Thinking of you ☀️' });
    expect(sent.error).toBeNull();
    const id = sent.data as string;
    const body = await b.client.from('letter_bodies').select('body').eq('letter_id', id).single();
    expect(body.data?.body).toBe('Thinking of you ☀️');

    // only the recipient marks it read
    await a.client.rpc('mark_letter_read', { p_letter: id });
    expect((await b.client.from('letters').select('read_at').eq('id', id).single()).data?.read_at).toBeNull();
    await b.client.rpc('mark_letter_read', { p_letter: id });
    expect((await a.client.from('letters').select('read_at').eq('id', id).single()).data?.read_at).not.toBeNull();
  });

  it('keeps a capsule’s words sealed from the partner until its opening date', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('send_letter', { p_kind: 'capsule', p_title: 'For our next anniversary', p_body: 'Open me later', p_opens_at: inAWeek() })).data as string;

    // B sees the envelope and its title, not the words; A can reread hers.
    expect((await b.client.from('letters').select('title').eq('id', id).single()).data?.title).toBe('For our next anniversary');
    expect((await b.client.from('letter_bodies').select('body').eq('letter_id', id)).data).toEqual([]);
    expect((await a.client.from('letter_bodies').select('body').eq('letter_id', id).single()).data?.body).toBe('Open me later');
    // and B cannot mark it read before it opens
    await b.client.rpc('mark_letter_read', { p_letter: id });
    expect((await a.client.from('letters').select('read_at').eq('id', id).single()).data?.read_at).toBeNull();

    await admin()
      .from('letters')
      .update({ opens_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', id);
    expect((await b.client.from('letter_bodies').select('body').eq('letter_id', id).single()).data?.body).toBe('Open me later');
  });

  it('refuses capsules that open too soon and empty or oversized letters', async () => {
    const { a } = await pairedCouple();
    const soon = await a.client.rpc('send_letter', { p_kind: 'capsule', p_body: 'x', p_opens_at: new Date(Date.now() + 60_000).toISOString() });
    expect(soon.error?.message).toContain('invalid_open_date');
    expect((await a.client.rpc('send_letter', { p_kind: 'letter', p_body: '   ' })).error?.message).toContain('invalid_letter');
    expect((await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'x'.repeat(1001) })).error?.message).toContain('invalid_letter');
    expect((await a.client.rpc('send_letter', { p_kind: 'poem', p_body: 'x' })).error?.message).toContain('invalid_letter');
  });

  it('keeps letters inside the couple; only the sender can take one back', async () => {
    const { a, b } = await pairedCouple();
    const outsider = await newUser('Outsider');
    const id = (await a.client.rpc('send_letter', { p_kind: 'letter', p_title: 'Hi', p_body: 'Private words' })).data as string;

    expect((await outsider.client.from('letters').select('id').eq('id', id)).data).toEqual([]);
    expect((await outsider.client.from('letter_bodies').select('body').eq('letter_id', id)).data).toEqual([]);
    expect((await outsider.client.rpc('send_letter', { p_kind: 'note', p_body: 'hello' })).error?.message).toContain('not_paired');

    // no direct writes, even for the couple
    const direct = await b.client.from('letters').insert({ couple_id: '00000000-0000-0000-0000-000000000000', sender_id: b.id, kind: 'note' });
    expect(direct.error).not.toBeNull();
    const edit = await b.client.from('letter_bodies').update({ body: 'changed' }).eq('letter_id', id).select();
    expect(edit.data ?? []).toEqual([]);

    expect((await b.client.rpc('delete_letter', { p_letter: id })).error?.message).toContain('not_allowed');
    expect((await a.client.rpc('delete_letter', { p_letter: id })).error).toBeNull();
    expect((await b.client.from('letters').select('id').eq('id', id)).data).toEqual([]);
  });

  it('includes letters in the data export, without the words of sealed capsules', async () => {
    const { a, b } = await pairedCouple();
    await a.client.rpc('send_letter', { p_kind: 'capsule', p_body: 'Secret for later', p_opens_at: inAWeek() });
    await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'Hello you' });
    const exp = (await b.client.rpc('export_my_data')).data as { letters: { kind: string; body: string | null }[] };
    expect(exp.letters.map((l) => [l.kind, l.body])).toEqual([
      ['capsule', null],
      ['note', 'Hello you'],
    ]);
  });
});
