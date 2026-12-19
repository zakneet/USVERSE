import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useTranslation } from 'react-i18next';
import { LANG_CODES } from '@/i18n';
import { planTitle, type Like, type PlannedDate } from './model';
import { announce } from '@/features/notifications/push';

export const dateKeys = { likes: ['date-likes'] as const, dates: ['planned-dates'] as const };

export function useDateLikes() {
  return useQuery({
    queryKey: dateKeys.likes,
    queryFn: async () => {
      const { data, error } = await supabase.from('date_likes').select('*');
      if (error) throw error;
      return data as Like[];
    },
  });
}

export function useToggleLike() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (idea: number) => {
      const { data, error } = await supabase.rpc('toggle_date_like', { p_idea: idea });
      if (error) throw error;
      const res = data as { liked: boolean; match: boolean };
      if (res.match) announce('match', idea);
      return res;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: dateKeys.likes }),
  });
}

export function usePlannedDates() {
  return useQuery({
    queryKey: dateKeys.dates,
    queryFn: async () => {
      const { data, error } = await supabase.from('planned_dates').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      return data as PlannedDate[];
    },
  });
}

export type DateDraft = { id: string | null; title: string; idea: number | null; notes: string; plannedOn: string | null; place: string; budget: number | null; currency: string };

export function useSaveDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (d: DateDraft) => {
      const { data, error } = await supabase.rpc('save_date', {
        p_id: d.id,
        p_title: d.title,
        p_idea: d.idea,
        p_notes: d.notes || null,
        p_planned_on: d.plannedOn,
        p_place: d.place || null,
        p_budget: d.budget,
        p_currency: d.budget === null ? null : d.currency,
      });
      if (error) throw error;
      if (!d.id) announce('date', data as string);
      return data as string;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: dateKeys.dates }),
  });
}

export function useSetDateStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; status: PlannedDate['status'] }) => {
      const { error } = await supabase.rpc('set_date_status', { p_id: v.id, p_status: v.status });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: dateKeys.dates }),
  });
}

export function useDeleteDate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_date', { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: dateKeys.dates }),
  });
}

/** Plan titles in the reader's language while they are still an idea's own text. */
export function usePlanTitle() {
  const { i18n } = useTranslation();
  const text = (idea: number, lng: string) => (i18n.getResource(lng, 'translation', `dates.idea.${idea}`) as string | undefined) ?? undefined;
  return (d: Pick<PlannedDate, 'title' | 'idea'>) => planTitle(d, text, i18n.language, LANG_CODES);
}
