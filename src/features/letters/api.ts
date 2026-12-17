import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Letter, LetterKind } from './model';
import { announce } from '@/features/notifications/push';

export const letterKeys = { all: ['letters'] as const };

type Envelope = Omit<Letter, 'body'>;

/** The newest letters with their words (RLS leaves sealed capsules without them). */
export function useLetters() {
  return useQuery({
    queryKey: letterKeys.all,
    queryFn: async (): Promise<Letter[]> => {
      const env = await supabase.from('letters').select('*').order('created_at', { ascending: false }).limit(300);
      if (env.error) throw env.error;
      const list = (env.data ?? []) as Envelope[];
      const bodies = new Map<string, string>();
      for (let i = 0; i < list.length; i += 100) {
        const ids = list.slice(i, i + 100).map((l) => l.id);
        const b = await supabase.from('letter_bodies').select('letter_id, body').in('letter_id', ids);
        if (b.error) throw b.error;
        for (const row of b.data as { letter_id: string; body: string }[]) bodies.set(row.letter_id, row.body);
      }
      return list.map((l) => ({ ...l, body: bodies.get(l.id) ?? null })).reverse();
    },
  });
}

export function useSendLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { kind: LetterKind; body: string; title?: string | null; opensAt?: Date | null }) => {
      const { data, error } = await supabase.rpc('send_letter', { p_kind: v.kind, p_body: v.body, p_title: v.title ?? null, p_opens_at: v.opensAt?.toISOString() ?? null });
      if (error) throw error;
      announce('letter', data as string);
      return data as string;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: letterKeys.all }),
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        const { error } = await supabase.rpc('mark_letter_read', { p_letter: id });
        if (error) throw error;
      }
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: letterKeys.all }),
  });
}

export function useDeleteLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_letter', { p_letter: id });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: letterKeys.all }),
  });
}
