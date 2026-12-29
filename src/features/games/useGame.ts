import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '@/design/components';
import { useSession } from '@/features/session/store';
import i18n from '@/i18n';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { DECK, players, type Answered, type GameId, type GameMove, type GameSession, type Mood } from './model';
import { waitingFor, type Waiting } from './turn';
import { announce } from '@/features/notifications/push';

const LIST_COLUMNS = 'id, couple_id, game, created_by, seed, rounds, round, status, rev, created_at, updated_at, finished_at, mood, spicy, deck_start, deck_v';

export const gameKeys = { list: ['games'] as const, one: (id: string) => ['game', id] as const };

type GameData = { session: GameSession; moves: GameMove[]; answered: Answered[] };

async function load(id: string): Promise<GameData> {
  const [s, m, p] = await Promise.all([
    supabase.from('game_sessions').select('*').eq('id', id).single(),
    supabase.from('game_moves').select('*').eq('session_id', id).order('seq'),
    supabase.rpc('game_progress', { p_session: id }),
  ]);
  if (s.error) throw s.error;
  if (m.error) throw m.error;
  if (p.error) throw p.error;
  return { session: s.data as GameSession, moves: (m.data ?? []) as GameMove[], answered: (p.data ?? []) as Answered[] };
}

export function useGameList() {
  return useQuery({
    queryKey: gameKeys.list,
    queryFn: async () => {
      // The list leaves out each session's copy of the couple's own cards: only an open game needs them.
      const { data, error } = await supabase.from('game_sessions').select(LIST_COLUMNS).order('updated_at', { ascending: false }).limit(60);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...(r as object), extra: [] }) as unknown as GameSession);
    },
  });
}

/** Whose turn it is in each game in progress. Keyed by revision: any move by either of you refreshes it. */
export function useTurns(sessions: GameSession[]): Map<string, Waiting> {
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const results = useQueries({ queries: sessions.map((s) => ({ queryKey: ['game-turn', s.id, s.rev], queryFn: () => load(s.id), staleTime: Infinity, enabled: !!me && !!partner })) });
  const out = new Map<string, Waiting>();
  if (!me || !partner) return out;
  sessions.forEach((s, i) => {
    const d = results[i]?.data;
    if (d && d.session.status === 'active') out.set(s.id, waitingFor(d.session, d.moves, d.answered, players(d.session, me.id, partner.id), me.id));
  });
  return out;
}

export function useStartGame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ game, rounds, mood = 'mix' }: { game: GameId; rounds: number; mood?: Mood }) => {
      const { data, error } = await supabase.rpc('start_game', { p_game: game, p_rounds: rounds, p_mood: mood, p_deck: DECK });
      if (error) throw error;
      announce('game', data as string);
      return data as string;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: gameKeys.list }),
    onError: (e) => toast({ title: i18n.t(errorKey(e)), tone: 'warning' }),
  });
}

const HERE_MS = 12_000;

/**
 * One game for both phones. The session row's revision changes on every move,
 * so a single realtime subscription tells us when to reload what we may see;
 * sealed answers only arrive once both partners have answered.
 */
export function useGame(id: string) {
  const qc = useQueryClient();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const coupleId = useSession((s) => s.couple?.id);
  const query = useQuery({ queryKey: gameKeys.one(id), queryFn: () => load(id), staleTime: 5_000 });
  const [partnerSeen, setPartnerSeen] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const refetch = useRef(query.refetch);
  refetch.current = query.refetch;

  useEffect(() => {
    if (!coupleId || !me) return;
    let ready = false;
    const db = supabase
      .channel(`game-db:${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_sessions', filter: `id=eq.${id}` }, () => {
        void refetch.current();
        void qc.invalidateQueries({ queryKey: gameKeys.list });
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void refetch.current(); // catch up on anything missed while connecting
      });
    // "here" signal: lets each of you see the other has the game open, nothing more.
    const here = supabase.channel(`couple:${coupleId}:game:${id}`, { config: { private: true, broadcast: { self: false } } });
    here.on('broadcast', { event: 'here' }, ({ payload }) => {
      if ((payload as { user?: string }).user !== me.id) setPartnerSeen(Date.now());
    });
    here.on('broadcast', { event: 'bye' }, () => setPartnerSeen(0));
    const ping = () => ready && void here.send({ type: 'broadcast', event: 'here', payload: { user: me.id } });
    here.subscribe((status) => {
      ready = status === 'SUBSCRIBED';
      ping();
    });
    const beat = setInterval(() => {
      ping();
      setNow(Date.now());
    }, 4_000);
    return () => {
      clearInterval(beat);
      void supabase.removeChannel(db);
      const bye = ready ? here.send({ type: 'broadcast', event: 'bye', payload: { user: me.id } }) : Promise.resolve();
      ready = false;
      void bye.finally(() => void supabase.removeChannel(here));
    };
  }, [id, coupleId, me, qc]);

  const data = query.data;
  const session = data?.session;
  const order = useMemo<[string, string] | null>(() => (session && me && partner ? players(session, me.id, partner.id) : null), [session, me, partner]);

  const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await fn();
    if (error) {
      const msg = String((error as { message?: string }).message ?? '');
      // Someone else moved first: just catch up.
      if (!/wrong_round|game_over|already_answered/.test(msg)) toast({ title: i18n.t(errorKey(error)), tone: 'warning' });
    }
    await refetch.current();
    return !error;
  };

  // When the partner isn't on the game screen, a move lets their phone know it's their turn (at most once per round).
  const partnerAway = !(partnerSeen > 0 && now - partnerSeen < HERE_MS);
  const tellAway = (ok: boolean) => {
    if (ok && partnerAway) announce('turn', id);
    return ok;
  };

  const actions = {
    /** A public move (a story line, a card flip, a bingo mark). */
    play: (slot: string, payload: Record<string, unknown>) =>
      run(() => supabase.rpc('game_move', { p_session: id, p_round: session?.round ?? 0, p_slot: slot, p_payload: payload, p_sealed: false })).then(tellAway),
    /** A sealed answer: hidden from the partner until both have answered this slot. */
    seal: (slot: string, payload: Record<string, unknown>) =>
      run(() => supabase.rpc('game_move', { p_session: id, p_round: session?.round ?? 0, p_slot: slot, p_payload: payload, p_sealed: true })).then(tellAway),
    next: () => run(() => supabase.rpc('game_advance', { p_session: id, p_from: session?.round ?? 0 })),
    end: (finished: boolean) => run(() => supabase.rpc('game_end', { p_session: id, p_finished: finished })),
  };

  const answeredBy = (slot: string, player?: string, round = session?.round ?? 0) => !!data?.answered.some((a) => a.round === round && a.slot === slot && (!player || a.player === player));

  return { query, session, moves: data?.moves ?? [], answered: data?.answered ?? [], me: me!, partner, order, partnerHere: partnerSeen > 0 && now - partnerSeen < HERE_MS, answeredBy, ...actions };
}

export type GameApi = ReturnType<typeof useGame>;
