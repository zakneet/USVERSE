import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/design/components';
import i18n from '@/i18n';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Bank } from './model';

/** Banks a couple can write their own cards for, and the game each belongs to. */
export const OWN_BANKS = ['truth', 'dare', 'who', 'wyr', 'tot', 'future', 'trivia', 'mind', 'doodle', 'emoji', 'mission'] as const satisfies readonly Bank[];
export type OwnBank = (typeof OWN_BANKS)[number];
export const FIELDS: Record<OwnBank, readonly string[]> = {
  truth: ['text'],
  dare: ['text'],
  who: ['text'],
  future: ['text'],
  mind: ['text'],
  doodle: ['text'],
  emoji: ['text'],
  mission: ['text'],
  wyr: ['a', 'b'],
  tot: ['a', 'b'],
  trivia: ['q', 'a0', 'a1', 'a2', 'a3'],
};
/** Banks whose cards are written for a level. */
export const LEVEL_BANKS: readonly OwnBank[] = ['truth', 'dare', 'who', 'wyr', 'tot', 'future', 'mission'];
export const fieldMax = (field: string) => (field === 'text' || field === 'q' ? 200 : 80);

export type GameCard = { id: string; couple_id: string; author: string | null; bank: OwnBank; body: Record<string, string>; created_at: string };

const key = ['game-cards'] as const;

export function useGameCards() {
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from('game_cards').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as GameCard[];
    },
  });
}

export function useSaveCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, bank, body }: { id: string | null; bank: OwnBank; body: Record<string, string> }) => {
      const { error } = id ? await supabase.rpc('update_game_card', { p_id: id, p_body: body }) : await supabase.rpc('add_game_card', { p_bank: bank, p_body: body });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast({ title: i18n.t(errorKey(e)), tone: 'warning' }),
  });
}

export function useDeleteCard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_game_card', { p_id: id });
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: key }),
    onError: (e) => toast({ title: i18n.t(errorKey(e)), tone: 'warning' }),
  });
}
