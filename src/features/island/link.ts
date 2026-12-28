import type { RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef } from 'react';
import { supabase } from '@/lib/supabase';
import { readMessage, type GameMessage } from './games';
import { readWire, type IslandWorld, type Wire } from './world';

const TICK_MS = 140;
const HEARTBEAT_MS = 2500;
const STALE_MS = 9000;

const moved = (a: Wire, b: Wire) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 0.03 || Math.abs(a.w - b.w) > 0.08 || a.a !== b.a || a.h !== b.h || a.s !== b.s;

/**
 * The live link between the two of us on the island: positions, gestures and
 * game moves over the couple's private channel. Nothing is stored, and leaving
 * the island removes me from it at once.
 */
export function useIslandLink(coupleId: string | undefined, userId: string | undefined, world: IslandWorld, on: { game: (m: GameMessage) => void; here: (v: boolean) => void }) {
  const channel = useRef<RealtimeChannel | null>(null);
  const open = useRef(false);
  const handlers = useRef(on);
  handlers.current = on;

  useEffect(() => {
    if (!coupleId || !userId) return;
    const ch = supabase.channel(`couple:${coupleId}:island`, { config: { private: true, broadcast: { self: false } } });
    let sent: Wire | null = null;
    let sentAt = 0;
    let heardAt = 0;
    let away = false;
    const fromPartner = (p: unknown) => (p as { u?: unknown } | null)?.u !== userId;
    const push = () => {
      sent = world.wire();
      sentAt = Date.now();
      void ch.send({ type: 'broadcast', event: 'at', payload: { ...sent, u: userId } });
    };
    ch.on('broadcast', { event: 'at' }, ({ payload }) => {
      const w = fromPartner(payload) ? readWire(payload) : null;
      if (!w) return;
      heardAt = Date.now();
      if (!world.partnerHere) {
        handlers.current.here(true);
        // Let them see me without waiting for my next move.
        if (open.current) push();
      }
      world.receive(w);
    });
    ch.on('broadcast', { event: 'game' }, ({ payload }) => {
      const m = fromPartner(payload) ? readMessage((payload as { m?: unknown }).m) : null;
      if (m) handlers.current.game(m);
    });
    const gone = () => {
      if (!world.partnerHere) return;
      world.left();
      handlers.current.here(false);
    };
    ch.on('broadcast', { event: 'bye' }, ({ payload }) => {
      if (fromPartner(payload)) gone();
    });
    ch.subscribe((status) => {
      open.current = status === 'SUBSCRIBED';
      if (open.current) push();
    });
    channel.current = ch;
    const tick = setInterval(() => {
      const now = Date.now();
      if (world.partnerHere && now - heardAt > STALE_MS) gone();
      if (!open.current || away) return;
      const w = world.wire();
      if (!sent || moved(sent, w) || now - sentAt > HEARTBEAT_MS) push();
    }, TICK_MS);
    // Switching to another app is leaving the island.
    const visibility = () => {
      away = document.visibilityState === 'hidden';
      if (!open.current) return;
      if (away) void ch.send({ type: 'broadcast', event: 'bye', payload: { u: userId } });
      else push();
    };
    const page = typeof document !== 'undefined' && !!document.addEventListener;
    if (page) document.addEventListener('visibilitychange', visibility);
    return () => {
      clearInterval(tick);
      if (page) document.removeEventListener('visibilitychange', visibility);
      const bye = open.current ? ch.send({ type: 'broadcast', event: 'bye', payload: { u: userId } }) : Promise.resolve();
      open.current = false;
      channel.current = null;
      world.left();
      void bye.finally(() => void supabase.removeChannel(ch));
    };
  }, [coupleId, userId, world]);

  return {
    send: (m: GameMessage) => {
      if (channel.current && open.current) void channel.current.send({ type: 'broadcast', event: 'game', payload: { m, u: userId } });
    },
  };
}
