import { describe, expect, it } from 'vitest';
import { admin, newUser, pairedCouple, waitFor } from './helpers';

type Move = { round: number; slot: string; player: string; payload: Record<string, unknown> };
const moves = async (client: Awaited<ReturnType<typeof newUser>>['client'], session: string) =>
  ((await client.from('game_moves').select('round, slot, player, payload').eq('session_id', session).order('seq')).data ?? []) as Move[];

describe('games — sealed answers, rounds and privacy', () => {
  it('keeps an answer hidden until both partners answered, then reveals both', async () => {
    const { a, b } = await pairedCouple();
    const started = await a.client.rpc('start_game', { p_game: 'this-or-that', p_rounds: 3 });
    expect(started.error).toBeNull();
    const id = started.data as string;

    expect((await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'answer', p_payload: { mine: 0, guess: 1 }, p_sealed: true })).error).toBeNull();
    // A sees her own answer, B sees nothing but knows A has answered.
    expect(await moves(a.client, id)).toHaveLength(1);
    expect(await moves(b.client, id)).toHaveLength(0);
    const progress = await b.client.rpc('game_progress', { p_session: id });
    expect(progress.data).toEqual([{ round: 0, slot: 'answer', player: a.id }]);

    // answers are final
    const again = await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'answer', p_payload: { mine: 1, guess: 1 }, p_sealed: true });
    expect(again.error?.message).toContain('already_answered');

    await b.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'answer', p_payload: { mine: 1, guess: 0 }, p_sealed: true });
    const revealedForA = await moves(a.client, id);
    expect(revealedForA.map((m) => m.player).sort()).toEqual([a.id, b.id].sort());
    expect(revealedForA.find((m) => m.player === b.id)!.payload).toEqual({ mine: 1, guess: 0 });
  });

  it('moves through rounds once even if both tap next, then finishes and adds sparks', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const id = (await a.client.rpc('start_game', { p_game: 'mind-reader', p_rounds: 2 })).data as string;
    const before = (await a.client.from('couple_world').select('sparks').single()).data!.sparks;
    expect((await a.client.rpc('game_advance', { p_session: id, p_from: 0 })).data).toBe(1);
    expect((await b.client.rpc('game_advance', { p_session: id, p_from: 0 })).data).toBe(1);
    // round 0 is closed now
    const late = await b.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'answer', p_payload: { text: 'late' }, p_sealed: true });
    expect(late.error?.message).toContain('wrong_round');
    await b.client.rpc('game_advance', { p_session: id, p_from: 1 });
    const s = (await a.client.from('game_sessions').select('status, round').eq('id', id).single()).data!;
    expect(s.status).toBe('finished');
    const after = (await admin().from('couple_world').select('sparks').eq('couple_id', coupleId).single()).data!.sparks;
    expect(after).toBe(before + 4);
    const over = await a.client.rpc('game_move', { p_session: id, p_round: 1, p_slot: 'answer', p_payload: {}, p_sealed: false });
    expect(over.error?.message).toContain('game_over');
  });

  it('reveals per-person sealed slots (secret missions) only when the game is finished', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('start_game', { p_game: 'secret-mission', p_rounds: 2 })).data as string;
    await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: `mission:${a.id}`, p_payload: { card: 3 }, p_sealed: true });
    await b.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: `mission:${b.id}`, p_payload: { card: 7 }, p_sealed: true });
    expect((await moves(b.client, id)).map((m) => m.player)).toEqual([b.id]);
    await a.client.rpc('game_end', { p_session: id, p_finished: true });
    expect(await moves(b.client, id)).toHaveLength(2);
  });

  it('keeps games inside the couple and writes only through the game functions', async () => {
    const { a } = await pairedCouple();
    const eve = await newUser('Eve');
    const id = (await a.client.rpc('start_game', { p_game: 'love-bingo', p_rounds: 1 })).data as string;
    await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'mark', p_payload: { cell: 4 }, p_sealed: false });
    expect((await eve.client.from('game_sessions').select('id')).data).toHaveLength(0);
    expect((await eve.client.from('game_moves').select('id')).data).toHaveLength(0);
    expect((await eve.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'mark', p_payload: { cell: 1 }, p_sealed: false })).error).not.toBeNull();
    expect((await eve.client.rpc('game_progress', { p_session: id })).data).toEqual([]);
    expect((await eve.client.rpc('start_game', { p_game: 'love-bingo', p_rounds: 1 })).error?.message).toContain('not_paired');
    // no direct writes, even for the couple
    const direct = await a.client
      .from('game_sessions')
      .update({ round: 5 } as never)
      .eq('id', id);
    expect(direct.error).not.toBeNull();
    const forged = await a.client.from('game_moves').insert({ session_id: id, round: 0, slot: 'x', payload: {} } as never);
    expect(forged.error).not.toBeNull();
    expect((await a.client.rpc('start_game', { p_game: 'chess', p_rounds: 1 })).error).not.toBeNull();
  });

  it('notifies the partner in real time through the session revision', async () => {
    const { a, b } = await pairedCouple();
    const id = (await a.client.rpc('start_game', { p_game: 'story-together', p_rounds: 1 })).data as string;
    let rev = 0;
    const ch = b.client.channel(`test-game-${id}`).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_sessions', filter: `id=eq.${id}` }, (p) => {
      rev = (p.new as { rev: number }).rev;
    });
    await new Promise<void>((resolve) => ch.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
    await a.client.rpc('game_move', { p_session: id, p_round: 0, p_slot: 'line', p_payload: { text: 'Once upon a time…' }, p_sealed: false });
    await waitFor(() => rev === 1);
    expect((await moves(b.client, id))[0].payload).toEqual({ text: 'Once upon a time…' });
    await b.client.removeChannel(ch);
  });
});
