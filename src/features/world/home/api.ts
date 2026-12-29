import { useQuery } from '@tanstack/react-query';
import { keys } from '@/features/couple/api';
import type { HouseDoc } from '@/features/house/model/types';
import { SupabaseHouseTransport } from '@/features/house/sync/supabaseTransport';
import { supabase } from '@/lib/supabase';
import type { Room, World } from '../world';

export type Home = { id: string; name: string };

/** Our houses that have walls already, the favourite one first. */
export function useHomes() {
  return useQuery({
    queryKey: [...keys.projects, 'homes'],
    queryFn: async (): Promise<Home[]> => {
      const { data, error } = await supabase.from('house_projects').select('id, name, doc, favorite, updated_at').order('favorite', { ascending: false }).order('updated_at', { ascending: false });
      if (error) throw error;
      return (data as (Home & { doc: HouseDoc | null })[]).filter((p) => Object.values(p.doc ?? {}).some((e) => e.type === 'wall')).map(({ id, name }) => ({ id, name }));
    },
  });
}

/** The newest state of a house, ready to be walked into. */
export async function openHome(world: World, id: string): Promise<Room> {
  const [{ HomeRoom }, { doc }] = await Promise.all([import('./level'), new SupabaseHouseTransport(supabase).load(id)]);
  const room = await HomeRoom.load(world, doc);
  await world.engine.warm(room);
  return room;
}
