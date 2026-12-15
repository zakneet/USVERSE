import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { HouseOp, Vec2 } from '../model/types';

/** What I share with my partner while we design together (nothing is stored). */
export type PresenceState = {
  user: string;
  level: string | null;
  selection: string | null;
  cursor: Vec2 | null;
  /** Live preview of what I'm dragging or drawing (never stored). */
  preview: HouseOp[] | null;
  view: '2d' | '3d';
  at: number;
};

const STALE_MS = 15000;

/**
 * Private broadcast channel per project. Ephemeral by design: positions and
 * selections are never written to the database and disappear when either of
 * us leaves the project.
 */
export function usePresence(coupleId: string | undefined, projectId: string, userId: string | undefined) {
  const [partner, setPartner] = useState<PresenceState | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const last = useRef<Omit<PresenceState, 'at' | 'user'> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef(0);
  // Only broadcast over an open socket; before SUBSCRIBED, supabase-js falls back to REST.
  const ready = useRef(false);

  useEffect(() => {
    if (!coupleId || !userId) return;
    const ch = supabase.channel(`couple:${coupleId}:house:${projectId}`, { config: { private: true, broadcast: { self: false } } });
    ch.on('broadcast', { event: 'presence' }, ({ payload }) => {
      const p = payload as PresenceState;
      if (p.user !== userId) setPartner({ ...p, at: Date.now() });
    });
    ch.on('broadcast', { event: 'leave' }, ({ payload }) => {
      if ((payload as { user: string }).user !== userId) setPartner(null);
    });
    ready.current = false;
    ch.subscribe((status) => {
      ready.current = status === 'SUBSCRIBED';
      if (ready.current && last.current) void ch.send({ type: 'broadcast', event: 'presence', payload: { ...last.current, user: userId, at: Date.now() } });
    });
    channel.current = ch;
    const stale = setInterval(() => setPartner((p) => (p && Date.now() - p.at > STALE_MS ? null : p)), 5000);
    // Heartbeat so a partner who opens the project later still sees us.
    const beat = setInterval(() => {
      if (ready.current && last.current) void ch.send({ type: 'broadcast', event: 'presence', payload: { ...last.current, user: userId, at: Date.now() } });
    }, 5000);
    return () => {
      clearInterval(stale);
      clearInterval(beat);
      if (timer.current) clearTimeout(timer.current);
      const bye = ready.current ? ch.send({ type: 'broadcast', event: 'leave', payload: { user: userId } }) : Promise.resolve();
      ready.current = false;
      void bye.finally(() => void supabase.removeChannel(ch));
      channel.current = null;
    };
  }, [coupleId, projectId, userId]);

  /** Throttled (~12 Hz) broadcast of my latest state. */
  const share = (state: Omit<PresenceState, 'at' | 'user'>) => {
    last.current = state;
    if (timer.current) return; // the scheduled send picks up the latest state
    const wait = Math.max(0, 80 - (Date.now() - lastSent.current));
    timer.current = setTimeout(() => {
      timer.current = null;
      lastSent.current = Date.now();
      if (channel.current && ready.current && userId && last.current) void channel.current.send({ type: 'broadcast', event: 'presence', payload: { ...last.current, user: userId, at: Date.now() } });
    }, wait);
  };

  return { partner, share };
}
