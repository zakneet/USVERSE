import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '@/features/session/store';
import { supabase } from '@/lib/supabase';
import type { CoupleEvent, HouseProject, MemoryFolder, MemoryItem, MoodCheckin, NudgeKind, ReminderPrefs } from '@/lib/types';
import { announce } from '@/features/notifications/push';

export const keys = {
  folders: ['folders'] as const,
  folder: (id: string) => ['folder', id] as const,
  items: (folderId: string) => ['items', folderId] as const,
  events: ['events'] as const,
  checkins: ['checkins'] as const,
  projects: ['projects'] as const,
  reminders: ['reminders'] as const,
  itemCounts: ['itemCounts'] as const,
  sharedPhotos: ['sharedPhotos'] as const,
};

async function unwrap<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw error;
  return data as T;
}

export function useFolders() {
  return useQuery({
    queryKey: keys.folders,
    queryFn: () => unwrap<MemoryFolder[]>(supabase.from('memory_folders').select('*').order('visited_on', { ascending: false }).order('created_at', { ascending: false })),
  });
}

export function useFolder(id: string) {
  return useQuery({ queryKey: keys.folder(id), queryFn: () => unwrap<MemoryFolder>(supabase.from('memory_folders').select('*').eq('id', id).single()) });
}

export type SharedPhoto = { id: string; storage_path: string; folder_id: string; created_at: string; folder: { title: string } };

/** Photos both partners can see (never from a private folder), newest first. */
export function useSharedPhotos() {
  return useQuery({
    queryKey: keys.sharedPhotos,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('memory_items')
        .select('id, storage_path, folder_id, created_at, folder:memory_folders!memory_items_folder_id_fkey!inner(title)')
        .eq('kind', 'photo')
        .eq('folder.is_private', false)
        .order('created_at', { ascending: false })
        .limit(400);
      if (error) throw error;
      return data as unknown as SharedPhoto[];
    },
  });
}

export function useItems(folderId: string) {
  return useQuery({
    queryKey: keys.items(folderId),
    queryFn: () => unwrap<MemoryItem[]>(supabase.from('memory_items').select('*').eq('folder_id', folderId).order('created_at', { ascending: true })),
  });
}

/** Number of memories per folder (one light query for the whole list). */
export function useItemCounts() {
  return useQuery({
    queryKey: keys.itemCounts,
    queryFn: async () => {
      const rows = await unwrap<{ folder_id: string; kind: string; storage_path: string | null; id: string }[]>(
        supabase.from('memory_items').select('id, folder_id, kind, storage_path').order('created_at', { ascending: false }).limit(2000),
      );
      const counts = new Map<string, { total: number; photos: number; cover?: string | null }>();
      for (const r of rows) {
        const c = counts.get(r.folder_id) ?? { total: 0, photos: 0, cover: null };
        c.total++;
        if (r.kind === 'photo') {
          c.photos++;
          c.cover ??= r.storage_path;
        }
        counts.set(r.folder_id, c);
      }
      return counts;
    },
  });
}

export function useEvents() {
  return useQuery({ queryKey: keys.events, queryFn: () => unwrap<CoupleEvent[]>(supabase.from('couple_events').select('*').order('starts_on')) });
}

export function useCheckins() {
  return useQuery({
    queryKey: keys.checkins,
    queryFn: () =>
      unwrap<MoodCheckin[]>(
        supabase
          .from('mood_checkins')
          .select('*')
          .gte('created_at', new Date(Date.now() - 36 * 3600 * 1000).toISOString())
          .order('created_at', { ascending: false }),
      ),
  });
}

export function useProjects() {
  return useQuery({
    queryKey: keys.projects,
    queryFn: () => unwrap<HouseProject[]>(supabase.from('house_projects').select('id, couple_id, name, style, favorite, rev, created_at, updated_at').order('updated_at', { ascending: false })),
  });
}

export function useReminderPrefs() {
  const uid = useSession((s) => s.profile?.id);
  return useQuery({ queryKey: keys.reminders, enabled: !!uid, queryFn: () => unwrap<ReminderPrefs>(supabase.from('memory_reminders').select('*').eq('user_id', uid!).single()) });
}

export function useSendNudge() {
  const couple = useSession((s) => s.couple);
  return useMutation({
    mutationFn: async (kind: NudgeKind) => {
      const { data, error } = await supabase.from('nudges').insert({ couple_id: couple!.id, kind }).select('id').single();
      if (error) throw error;
      announce('nudge', data.id);
    },
  });
}

export function useAddEvent() {
  const qc = useQueryClient();
  const couple = useSession((s) => s.couple);
  return useMutation({
    mutationFn: async (e: Pick<CoupleEvent, 'title' | 'starts_on' | 'kind' | 'yearly'>) => {
      const { error } = await supabase.from('couple_events').insert({ ...e, couple_id: couple!.id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.events }),
  });
}
