import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Batch, Conflict, HouseDoc, HouseOp } from '../model/types';
import { HouseSyncEngine, type PendingStore, type SyncStatus } from '../sync/engine';
import { SupabaseHouseTransport } from '../sync/supabaseTransport';

/** Offline copy of a project: last confirmed doc + unsent edits survive restarts. */
const asyncStore: PendingStore = {
  async load(projectId) {
    const raw = await AsyncStorage.getItem(`usverse.house.${projectId}`);
    return raw ? (JSON.parse(raw) as { doc: HouseDoc; rev: number; pending: Batch[] }) : null;
  },
  async save(projectId, state) {
    await AsyncStorage.setItem(`usverse.house.${projectId}`, JSON.stringify(state));
  },
};

export async function forgetProjectCache(projectId: string) {
  await AsyncStorage.removeItem(`usverse.house.${projectId}`);
}

export type ProjectState = {
  doc: HouseDoc;
  status: SyncStatus;
  rev: number;
  canUndo: boolean;
  canRedo: boolean;
  unsaved: number;
};

export function useHouseProject(projectId: string, onConflict: (c: Conflict[], label?: string) => void, onRemote?: (authorId: string | null, label?: string | null) => void) {
  const engine = useMemo(() => new HouseSyncEngine(new SupabaseHouseTransport(supabase), projectId, asyncStore), [projectId]);
  const [state, setState] = useState<ProjectState>({ doc: {}, status: 'loading', rev: 0, canUndo: false, canRedo: false, unsaved: 0 });
  const cb = useRef({ onConflict, onRemote });
  cb.current = { onConflict, onRemote };

  useEffect(() => {
    const sync = () =>
      setState({ doc: engine.view, status: engine.status, rev: engine.rev, canUndo: engine.canUndo, canRedo: engine.canRedo, unsaved: engine.pending.length });
    const off = engine.on((e) => {
      if (e.type === 'conflict') cb.current.onConflict(e.conflicts, e.label);
      if (e.type === 'remote') cb.current.onRemote?.(e.batch.authorId, e.batch.label);
      sync();
    });
    void engine.start().then(sync);
    // Coming back online: catch up and flush right away instead of waiting for backoff.
    const net = NetInfo.addEventListener((s) => {
      if (s.isConnected) engine.reconnect();
    });
    return () => {
      off();
      net();
      engine.dispose();
    };
  }, [engine]);

  return {
    ...state,
    engine,
    apply: (ops: HouseOp[], label?: string) => engine.apply(ops, label),
    undo: () => engine.undo(),
    redo: () => engine.redo(),
  };
}
