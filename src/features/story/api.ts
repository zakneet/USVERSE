import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/session/store';
import { supabase } from '@/lib/supabase';
import type { StorySource } from './model';

export const storyKeys = { source: ['story'] as const, trackers: ['trackers'] as const };

async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as T[];
}

/** Just the columns the timeline needs, from everything the couple shares. */
export function useStorySource() {
  const couple = useSession((s) => s.couple);
  return useQuery({
    queryKey: storyKeys.source,
    enabled: !!couple,
    queryFn: async (): Promise<StorySource> => {
      const [events, folders, letters, parallel, dates, likes, dreams, games, houses, songs] = await Promise.all([
        rows<StorySource['events'][number]>(supabase.from('couple_events').select('id, title, starts_on').limit(1000)),
        rows<StorySource['folders'][number]>(supabase.from('memory_folders').select('id, title, place_name, visited_on, emoji').limit(2000)),
        rows<StorySource['letters'][number]>(supabase.from('letters').select('id, sender_id, kind, title, opens_at, created_at').limit(5000)),
        rows<StorySource['parallel'][number]>(supabase.from('parallel_entries').select('day, user_id').limit(5000)),
        rows<StorySource['dates'][number]>(supabase.from('planned_dates').select('id, title, status, done_at').limit(2000)),
        rows<StorySource['likes'][number]>(supabase.from('date_likes').select('idea, user_id, created_at').limit(2000)),
        rows<StorySource['dreams'][number]>(supabase.from('future_items').select('id, title, status, done_at, created_at').limit(1000)),
        rows<StorySource['games'][number]>(supabase.from('game_sessions').select('id, game, status, finished_at').eq('status', 'finished').limit(5000)),
        rows<StorySource['houses'][number]>(supabase.from('house_projects').select('id, name, created_at').limit(200)),
        rows<StorySource['songs'][number]>(supabase.from('songs').select('id, title, artist, created_at').limit(1000)),
      ]);
      return { startedOn: couple!.started_on, pairedAt: couple!.created_at, events, folders, letters, parallel, dates, likes, dreams, games, houses, songs };
    },
  });
}

export type Tracker = { id: string; couple_id: string; created_by: string | null; title: string; emoji: string; count: number; last_at: string | null; created_at: string };

export function useTrackers() {
  return useQuery({ queryKey: storyKeys.trackers, queryFn: () => rows<Tracker>(supabase.from('trackers').select('*').order('created_at')) });
}

export function useSaveTracker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string | null; title: string; emoji: string }) => {
      const { data, error } = await supabase.rpc('save_tracker', { p_id: v.id, p_title: v.title, p_emoji: v.emoji });
      if (error) throw error;
      return data as string;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: storyKeys.trackers }),
  });
}

/** +1 / -1, shown at once and corrected by the server's answer. */
export function useBumpTracker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; delta: 1 | -1 }) => {
      const { data, error } = await supabase.rpc('bump_tracker', { p_id: v.id, p_delta: v.delta });
      if (error) throw error;
      return data as number;
    },
    onMutate: (v) => {
      qc.setQueryData<Tracker[]>(storyKeys.trackers, (list) => list?.map((t) => (t.id === v.id ? { ...t, count: Math.max(0, t.count + v.delta) } : t)));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: storyKeys.trackers }),
  });
}

export function useDeleteTracker() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_tracker', { p_id: id });
      if (error) throw error;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: storyKeys.trackers }),
  });
}
