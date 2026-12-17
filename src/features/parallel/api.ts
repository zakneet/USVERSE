import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { extFor, uploadMedia } from '@/features/places/media';
import { supabase } from '@/lib/supabase';
import { shiftDay, type Answer, type Entry } from './model';
import { announce } from '@/features/notifications/push';

export const parallelKeys = { all: ['parallel'] as const };

export type ParallelData = { entries: Entry[]; answers: Map<string, Answer> };

/** The last 60 days: who answered (always visible) and the answers RLS lets me read. */
export function useParallelDays(today: string) {
  return useQuery({
    queryKey: parallelKeys.all,
    queryFn: async (): Promise<ParallelData> => {
      const since = shiftDay(today, -60);
      const [e, a] = await Promise.all([
        supabase.from('parallel_entries').select('*').gte('day', since).order('day', { ascending: false }),
        supabase.from('parallel_answers').select('*').gte('day', since),
      ]);
      if (e.error) throw e.error;
      if (a.error) throw a.error;
      return { entries: (e.data ?? []) as Entry[], answers: new Map(((a.data ?? []) as Answer[]).map((r) => [r.entry_id, r])) };
    },
  });
}

export type Photo = { uri: string; mime: string };

export function useAnswerParallel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { coupleId: string; me: string; day: string; body: string; photo: Photo | null; keepPath: string | null }) => {
      let path = v.keepPath;
      if (v.photo) {
        path = `${v.coupleId}/parallel/${v.me}/${v.day}/${randomUUID()}.${extFor(v.photo.mime)}`;
        await uploadMedia(path, v.photo.uri, v.photo.mime);
      }
      const { data, error } = await supabase.rpc('answer_parallel_day', { p_day: v.day, p_body: v.body.trim() || null, p_photo_path: path });
      if (error) throw error;
      announce('parallel', v.day);
      return data as { revealed: boolean };
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: parallelKeys.all }),
  });
}
