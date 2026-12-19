import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import type { Letter, LetterKind } from './model';
import { announce } from '@/features/notifications/push';
import { useSession } from '@/features/session/store';
import { removeVoice, uploadVoice, type Recording } from '@/features/voice/upload';

export const letterKeys = { all: ['letters'] as const };

type Envelope = Omit<Letter, 'body' | 'voice_path' | 'voice_ms' | 'photos'>;
type Body = Pick<Letter, 'body' | 'voice_path' | 'voice_ms' | 'photos'> & { letter_id: string };

/** The newest letters with their words (RLS leaves sealed capsules without them). */
export function useLetters() {
  return useQuery({
    queryKey: letterKeys.all,
    queryFn: async (): Promise<Letter[]> => {
      const env = await supabase.from('letters').select('*').order('created_at', { ascending: false }).limit(300);
      if (env.error) throw env.error;
      const list = (env.data ?? []) as Envelope[];
      const bodies = new Map<string, Body>();
      for (let i = 0; i < list.length; i += 100) {
        const ids = list.slice(i, i + 100).map((l) => l.id);
        const b = await supabase.from('letter_bodies').select('letter_id, body, voice_path, voice_ms, photos').in('letter_id', ids);
        if (b.error) throw b.error;
        for (const row of b.data as Body[]) bodies.set(row.letter_id, row);
      }
      return list
        .map((l) => {
          const b = bodies.get(l.id);
          return { ...l, body: b?.body ?? null, voice_path: b?.voice_path ?? null, voice_ms: b?.voice_ms ?? null, photos: b?.photos ?? [] };
        })
        .reverse();
    },
  });
}

export type NewLetter = { kind: LetterKind; body: string; title?: string | null; opensAt?: Date | null; voice?: Recording | null; photos?: string[] };

export function useSendLetter() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: NewLetter) => {
      const { couple, profile } = useSession.getState();
      // A voice note goes up first, into my own letters folder; nobody can play it until it belongs to a letter.
      const voice = v.voice && couple && profile ? await uploadVoice(`${couple.id}/letters/${profile.id}`, v.voice) : null;
      const { data, error } = await supabase.rpc('send_letter', {
        p_kind: v.kind,
        p_body: v.body,
        p_title: v.title ?? null,
        p_opens_at: v.opensAt?.toISOString() ?? null,
        p_voice_path: voice?.path ?? null,
        p_voice_ms: voice ? Math.round(v.voice!.ms) : null,
        p_photos: v.photos?.length ? v.photos : null,
      });
      if (error) {
        if (voice) await removeVoice(voice.path);
        throw error;
      }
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
    mutationFn: async (letter: Pick<Letter, 'id' | 'voice_path'>) => {
      const { error } = await supabase.rpc('delete_letter', { p_letter: letter.id });
      if (error) throw error;
      // Taking a letter back also takes its voice note away.
      if (letter.voice_path) await removeVoice(letter.voice_path);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: letterKeys.all }),
  });
}
