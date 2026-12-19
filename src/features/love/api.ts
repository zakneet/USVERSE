import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { announce } from '@/features/notifications/push';
import { supabase } from '@/lib/supabase';
import type { LoveCheckin, LoveLang } from './model';

export const loveKeys = { all: ['love'] as const };

/** This week (by my time zone), whether my partner is ready to swap, and every check-in I may see. */
export function useLoveWeek() {
  return useQuery({
    queryKey: loveKeys.all,
    queryFn: async () => {
      const [status, rows] = await Promise.all([supabase.rpc('love_week_status'), supabase.from('love_checkins').select('*').order('week', { ascending: false }).limit(60)]);
      if (status.error) throw status.error;
      if (rows.error) throw rows.error;
      const s = status.data as { week: string; partner_ready: boolean };
      return { week: s.week, partnerReady: s.partner_ready, rows: rows.data as LoveCheckin[] };
    },
  });
}

export function useSaveLove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { receive: LoveLang[]; give: LoveLang[]; note: string; share: boolean }) => {
      const { data, error } = await supabase.rpc('save_love_checkin', { p_receive: v.receive, p_give: v.give, p_note: v.note, p_share: v.share });
      if (error) throw error;
      const res = data as { week: string; swapped: boolean };
      if (res.swapped) announce('love', res.week);
      return res;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: loveKeys.all }),
  });
}

export function useDeleteLove() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_love_checkin', { p_id: id });
      if (error) throw error;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: loveKeys.all }),
  });
}
