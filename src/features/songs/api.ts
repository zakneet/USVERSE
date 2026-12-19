import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { announce } from '@/features/notifications/push';
import { storyKeys } from '@/features/story/api';
import { supabase } from '@/lib/supabase';
import { sortSongs, type Song } from './model';

export const songKeys = { all: ['songs'] as const };

export function useSongs() {
  return useQuery({
    queryKey: songKeys.all,
    queryFn: async () => {
      const { data, error } = await supabase.from('songs').select('*').order('created_at', { ascending: false }).limit(1000);
      if (error) throw error;
      return sortSongs(data as Song[]);
    },
  });
}

export type SongInput = { id: string | null; title: string; artist: string; url: string; note: string; folderId: string | null };

export function useSaveSong() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SongInput) => {
      const { data, error } = await supabase.rpc('save_song', { p_id: v.id, p_title: v.title, p_artist: v.artist, p_url: v.url, p_note: v.note, p_folder: v.folderId });
      if (error) throw error;
      if (!v.id) announce('song', data as string);
      return data as string;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: songKeys.all });
      void qc.invalidateQueries({ queryKey: storyKeys.source });
    },
  });
}

export function useSetOurSong() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; on: boolean }) => {
      const { error } = await supabase.rpc('set_our_song', { p_id: v.id, p_on: v.on });
      if (error) throw error;
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: songKeys.all }),
  });
}

export function useDeleteSong() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_song', { p_id: id });
      if (error) throw error;
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: songKeys.all });
      void qc.invalidateQueries({ queryKey: storyKeys.source });
    },
  });
}
