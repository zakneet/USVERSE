import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Doodle } from './logic';
import type { GameMove, GameSession } from './model';

const COLUMNS = 'id, couple_id, game, created_by, seed, rounds, round, status, rev, created_at, updated_at, finished_at, mood, spicy, deck_start, deck_v';

/** Every finished game, newest first. */
export function useFinishedGames() {
  return useQuery({
    queryKey: ['games', 'finished'],
    queryFn: async () => {
      const { data, error } = await supabase.from('game_sessions').select(COLUMNS).eq('status', 'finished').order('finished_at', { ascending: false }).limit(300);
      if (error) throw error;
      return (data ?? []).map((r) => ({ ...(r as object), extra: [] }) as unknown as GameSession);
    },
  });
}

export type GalleryItem = { session: GameSession; move: GameMove<Doodle> };

/** Drawings from Doodle Duel. RLS only returns drawings both partners have revealed. */
export function useDoodleGallery() {
  return useQuery({
    queryKey: ['games', 'doodles'],
    queryFn: async (): Promise<GalleryItem[]> => {
      const s = await supabase.from('game_sessions').select('*').eq('game', 'doodle-duel').order('created_at', { ascending: false }).limit(40);
      if (s.error) throw s.error;
      const sessions = (s.data ?? []) as GameSession[];
      if (!sessions.length) return [];
      const m = await supabase
        .from('game_moves')
        .select('*')
        .eq('slot', 'drawing')
        .in(
          'session_id',
          sessions.map((x) => x.id),
        )
        .order('created_at', { ascending: false });
      if (m.error) throw m.error;
      const byId = new Map(sessions.map((x) => [x.id, x]));
      return ((m.data ?? []) as GameMove<Doodle>[]).filter((mv) => mv.payload?.strokes?.length).map((move) => ({ session: byId.get(move.session_id)!, move }));
    },
  });
}
