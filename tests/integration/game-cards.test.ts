import { describe, expect, it } from 'vitest';
import { newUser, pairedCouple } from './helpers';

describe('games — our own cards, moods and decks that never repeat', () => {
  it('lets only the couple see their cards; only the author edits, either partner deletes', async () => {
    const { a, b } = await pairedCouple();
    const other = await pairedCouple();
    const loner = await newUser('Solo');

    const added = await a.client.rpc('add_game_card', { p_bank: 'truth', p_body: { text: '  What did you think the first time we met?  ' } });
    expect(added.error).toBeNull();
    const id = added.data as string;

    const seenByB = (await b.client.from('game_cards').select('id, author, bank, body')).data ?? [];
    expect(seenByB).toEqual([{ id, author: a.id, bank: 'truth', body: { text: 'What did you think the first time we met?' } }]);
    expect((await other.a.client.from('game_cards').select('id')).data).toEqual([]);
    expect((await loner.client.from('game_cards').select('id')).data).toEqual([]);
    expect((await loner.client.rpc('add_game_card', { p_bank: 'truth', p_body: { text: 'hi' } })).error?.message).toContain('not_paired');

    // no direct writes
    expect((await a.client.from('game_cards').insert({ couple_id: '00000000-0000-0000-0000-000000000000', author: a.id, bank: 'truth', body: { text: 'x' } })).error).not.toBeNull();

    expect((await b.client.rpc('update_game_card', { p_id: id, p_body: { text: 'changed' } })).error?.message).toContain('not_yours');
    expect((await other.a.client.rpc('delete_game_card', { p_id: id })).error?.message).toContain('not_found');
    expect((await a.client.from('game_cards').select('id')).data).toHaveLength(1);
    expect((await a.client.rpc('update_game_card', { p_id: id, p_body: { text: 'changed' } })).error).toBeNull();
    expect((await b.client.rpc('delete_game_card', { p_id: id })).error).toBeNull();
    expect((await a.client.from('game_cards').select('id')).data).toEqual([]);

    // validation
    expect((await a.client.rpc('add_game_card', { p_bank: 'wyr', p_body: { a: 'only one side' } })).error?.message).toContain('invalid_card');
    expect((await a.client.rpc('add_game_card', { p_bank: 'truth', p_body: { text: 'x'.repeat(201) } })).error?.message).toContain('invalid_card');
    expect((await a.client.rpc('add_game_card', { p_bank: 'nope', p_body: { text: 'x' } })).error?.message).toContain('invalid_card');

    // exported with my data
    await a.client.rpc('add_game_card', { p_bank: 'dare', p_body: { text: 'Slow dance in the kitchen' } });
    const exported = (await b.client.rpc('export_my_data')).data as { game_cards: unknown[] };
    expect(exported.game_cards).toHaveLength(1);
  });

  it('needs both partners to say yes before a spicy game', async () => {
    const { a, b } = await pairedCouple();
    expect((await a.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'spicy' })).error?.message).toContain('spicy_off');
    await a.client.from('profiles').update({ games_spicy: true }).eq('id', a.id);
    expect((await a.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'spicy' })).error?.message).toContain('spicy_off');
    // a partner cannot switch it on for the other
    await a.client.from('profiles').update({ games_spicy: true }).eq('id', b.id);
    expect((await a.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'spicy' })).error?.message).toContain('spicy_off');
    await b.client.from('profiles').update({ games_spicy: true }).eq('id', b.id);
    const ok = await a.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'spicy' });
    expect(ok.error).toBeNull();
    const s = (await b.client.from('game_sessions').select('mood, spicy').eq('id', ok.data).single()).data!;
    expect(s).toEqual({ mood: 'spicy', spicy: true });
    // hard is locked and opened the same way; medium never is
    const hard = await b.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'hard', p_deck: 3 });
    expect((await a.client.from('game_sessions').select('mood, spicy, deck_v').eq('id', hard.data).single()).data).toEqual({ mood: 'hard', spicy: true, deck_v: 3 });
    await a.client.from('profiles').update({ games_spicy: false }).eq('id', a.id);
    expect((await b.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'hard', p_deck: 3 })).error?.message).toContain('spicy_off');
    expect((await b.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'medium', p_deck: 3 })).error).toBeNull();
    expect((await a.client.rpc('start_game', { p_game: 'truth-or-dare', p_rounds: 3, p_mood: 'sultry' })).error?.message).toContain('invalid_mood');
  });

  it('keeps the level of our own cards, and drops anything else', async () => {
    const { a } = await pairedCouple();
    await a.client.rpc('add_game_card', { p_bank: 'dare', p_body: { text: 'Our own dare', level: 'hard', extra: 'x' } });
    await a.client.rpc('add_game_card', { p_bank: 'mind', p_body: { text: 'A word', level: 'hard' } });
    const bodies = (await a.client.from('game_cards').select('bank, body').order('bank')).data!;
    expect(bodies).toEqual([
      { bank: 'dare', body: { text: 'Our own dare', level: 'hard' } },
      { bank: 'mind', body: { text: 'A word' } },
    ]);
  });

  it('continues the deck from game to game and snapshots our cards', async () => {
    const { a, b } = await pairedCouple();
    await b.client.rpc('add_game_card', { p_bank: 'wyr', p_body: { a: 'Paris at dawn', b: 'Tokyo at night' } });
    await a.client.rpc('add_game_card', { p_bank: 'truth', p_body: { text: 'Not for this game' } });
    const first = (await a.client.rpc('start_game', { p_game: 'would-you-rather', p_rounds: 4, p_mood: 'romantic' })).data as string;
    // the deck moves on by the cards actually played: two rounds here
    await a.client.rpc('game_advance', { p_session: first, p_from: 0 });
    await a.client.rpc('game_advance', { p_session: first, p_from: 1 });
    const second = (await b.client.rpc('start_game', { p_game: 'would-you-rather', p_rounds: 3, p_mood: 'romantic' })).data as string;
    const third = (await b.client.rpc('start_game', { p_game: 'would-you-rather', p_rounds: 3, p_mood: 'fun' })).data as string;
    const rows = (await a.client.from('game_sessions').select('id, deck_start, deck_v, spicy, extra').in('id', [first, second, third])).data!;
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(by[first].deck_start).toBe(0);
    expect(by[second].deck_start).toBe(2);
    expect(by[third].deck_start).toBe(0);
    expect(by[first].deck_v).toBe(2);
    expect(by[first].spicy).toBe(false);
    expect(by[first].extra).toEqual([expect.objectContaining({ bank: 'wyr', body: { a: 'Paris at dawn', b: 'Tokyo at night' } })]);
  });
});
