import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { cared, type Care, type OurPet, readPet } from './model';

export const petKeys = { ours: ['pet'] as const };

export function usePet() {
  return useQuery({
    queryKey: petKeys.ours,
    queryFn: async () => {
      const { data, error } = await supabase.from('pets').select('*').limit(1);
      if (error) throw error;
      return readPet(data[0] ?? null);
    },
  });
}

export function useAdoptPet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Pick<OurPet, 'name' | 'kind' | 'coat' | 'collar'>) => {
      const { error } = await supabase.rpc('adopt_pet', { p_name: v.name, p_kind: v.kind, p_coat: v.coat, p_collar: v.collar });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: petKeys.ours }),
  });
}

export function useDressPet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Pick<OurPet, 'name' | 'collar'>) => {
      const { error } = await supabase.rpc('dress_pet', { p_name: v.name, p_collar: v.collar });
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: petKeys.ours }),
  });
}

export function useCareForPet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (care: Care) => {
      const { error } = await supabase.rpc('care_for_pet', { p_care: care });
      if (error) throw error;
    },
    onMutate: (care) => {
      qc.setQueryData<OurPet | null>(petKeys.ours, (p) => (p ? cared(p, care, new Date().toISOString()) : p));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: petKeys.ours }),
  });
}
