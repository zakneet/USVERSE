import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { announce } from '@/features/notifications/push';

export type HouseComment = { id: string; project_id: string; author_id: string; entity_id: string | null; body: string; created_at: string; resolved_at: string | null; resolved_by: string | null };

export const commentKeys = { all: ['house-comments'] as const, project: (id: string) => ['house-comments', id] as const };

export function useHouseComments(projectId: string) {
  return useQuery({
    queryKey: commentKeys.project(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('house_comments')
        .select('id, project_id, author_id, entity_id, body, created_at, resolved_at, resolved_by')
        .eq('project_id', projectId)
        .order('created_at', { ascending: true })
        .limit(500);
      if (error) throw error;
      return data as HouseComment[];
    },
  });
}

export function useAddComment(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { body: string; entity: string | null }) => {
      const { data, error } = await supabase.rpc('add_house_comment', { p_project: projectId, p_entity: v.entity, p_body: v.body });
      if (error) throw error;
      announce('comment', data as string);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: commentKeys.project(projectId) }),
  });
}

export function useResolveComment(projectId: string) {
  const qc = useQueryClient();
  const key = commentKeys.project(projectId);
  return useMutation({
    mutationFn: async (v: { id: string; done: boolean }) => {
      const { error } = await supabase.rpc('resolve_house_comment', { p_id: v.id, p_done: v.done });
      if (error) throw error;
    },
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<HouseComment[]>(key);
      qc.setQueryData<HouseComment[]>(key, (list) => list?.map((c) => (c.id === v.id ? { ...c, resolved_at: v.done ? new Date().toISOString() : null } : c)));
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.before),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

export function useDeleteComment(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_house_comment', { p_id: id });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: commentKeys.project(projectId) }),
  });
}
