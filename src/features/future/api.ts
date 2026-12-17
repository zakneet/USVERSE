import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { FutureCategory, FutureItem, FutureStatus, FutureStep } from './model';
import { announce } from '@/features/notifications/push';

export const futureKeys = { all: ['future'] as const };

export type FutureData = { items: FutureItem[]; steps: Map<string, FutureStep[]> };

export function useFuture() {
  return useQuery({
    queryKey: futureKeys.all,
    queryFn: async (): Promise<FutureData> => {
      const [i, s] = await Promise.all([supabase.from('future_items').select('*').limit(500), supabase.from('future_steps').select('*').order('created_at').limit(5000)]);
      if (i.error) throw i.error;
      if (s.error) throw s.error;
      const steps = new Map<string, FutureStep[]>();
      for (const st of s.data as FutureStep[]) steps.set(st.item_id, [...(steps.get(st.item_id) ?? []), st]);
      return { items: i.data as FutureItem[], steps };
    },
  });
}

function useRpc<V>(fn: (v: V) => PromiseLike<{ error: unknown; data?: unknown }>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => {
      const { data, error } = await fn(v);
      if (error) throw error;
      return data;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: futureKeys.all }),
  });
}

export const useSaveFutureItem = () =>
  useRpc(async (v: { id: string | null; title: string; note: string; category: FutureCategory; targetYear: number | null }) => {
    const res = await supabase.rpc('save_future_item', { p_id: v.id, p_title: v.title, p_note: v.note || null, p_category: v.category, p_target_year: v.targetYear });
    if (!res.error && !v.id) announce('dream', res.data as string);
    return res;
  });
export const useSetFutureStatus = () => useRpc((v: { id: string; status: FutureStatus }) => supabase.rpc('set_future_status', { p_id: v.id, p_status: v.status }));
export const useDeleteFutureItem = () => useRpc((id: string) => supabase.rpc('delete_future_item', { p_id: id }));
export const useAddStep = () => useRpc((v: { item: string; title: string }) => supabase.rpc('add_future_step', { p_item: v.item, p_title: v.title }));
export const useToggleStep = () => useRpc((id: string) => supabase.rpc('toggle_future_step', { p_step: id }));
export const useDeleteStep = () => useRpc((id: string) => supabase.rpc('delete_future_step', { p_step: id }));
