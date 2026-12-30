import { usePicture } from '@/lib/picture';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from 'expo-router';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';
import { useEvents, useFolders, useItemCounts } from '@/features/couple/api';
import { nameOf } from '@/features/games/ui/kit';
import { useGameSounds } from '@/features/games/sound';
import { usePet } from '@/features/pet/api';
import { COLLAR, grown } from '@/features/pet/model';
import { useSession } from '@/features/session/store';
import { levelFor, unlocked } from '@/features/universe/progress';
import { daysBetween, todayIn } from '@/i18n/format';
import type { Profile } from '@/lib/types';
import type { Air } from './hud';
import { MEMORIES } from './island/map';
import { keeper } from './keeper';
import { evening, special } from './special';
import type { World } from './world';

const AIR_KEY = 'usverse.world.air';
/** Light and season as outside, until we choose another sky. */
const AIR: Air = { sky: 'real', season: 'auto', weather: 'clear' };
export const keepAir = (a: Air) => void AsyncStorage.setItem(AIR_KEY, JSON.stringify(a)).catch(() => undefined);

const whoOf = (p: Profile, seed: number) => ({ id: p.id, name: nameOf(p), who: { avatar: { ...p.avatar, made: null }, accent: p.accent, presentation: p.presentation, seed } });

/**
 * Our world in this box, as long as its screen is the one in front.
 * `hands` is what the picture is called where fingers steer it; null where it is only looked at.
 */
export function useWorld(box: RefObject<HTMLDivElement | null>, hands: string | null) {
  const still = useReducedMotion();
  const focused = useIsFocused();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const sparks = useSession((s) => s.world?.sparks ?? 0);
  const folders = useFolders();
  const counts = useItemCounts();
  const events = useEvents();
  const sounds = useGameSounds();
  const pet = usePet().data;
  const [world, setWorld] = useState<World | null>(null);
  const [attempt, setAttempt] = useState(0);

  const level = levelFor(sparks);
  const has = useMemo(() => unlocked(level), [level]);
  // Shared places only: a private folder never leaves its owner's screens, even here.
  const places = useMemo(
    () =>
      (folders.data ?? [])
        .filter((f) => !f.is_private)
        .slice(0, MEMORIES.length)
        .map((f) => ({
          id: f.id,
          title: f.title,
          emoji: f.emoji ?? '📍',
          tint: f.tint ?? '#C2416F',
          cover: counts.data?.get(f.id)?.cover ?? null,
          day: f.visited_on,
          where: f.place_name,
          photos: counts.data?.get(f.id)?.photos ?? 0,
        })),
    [folders.data, counts.data],
  );
  const since = couple?.started_on ?? null;
  const days = since ? daysBetween(since, todayIn(me?.timezone ?? 'UTC')) : null;
  const counted = days !== null && days >= 0 ? days : null;
  const known = !!me && !!couple && !folders.isPending && !counts.isPending;
  // Everything the world is built from. Photo links are renewed all the time: only which photo it is counts.
  const sign = known ? JSON.stringify([couple.id, whoOf(me, 0), partner && whoOf(partner, 1), [...has], places.map((p) => ({ ...p, cover: p.cover?.split('?')[0] })), counted, still, attempt]) : '';
  const latest = useRef({ me, partner, has, places, still, counted, events: events.data });
  latest.current = { me, partner, has, places, still, counted, events: events.data };

  useEffect(() => {
    const el = box.current;
    if (!sign || !focused || !el || !couple) return;
    let gone = false;
    void (async () => {
      let air = AIR;
      try {
        air = { ...AIR, ...(JSON.parse((await AsyncStorage.getItem(AIR_KEY)) ?? '{}') as Partial<Air>) };
      } catch {
        // An unreadable choice: the light outside.
      }
      const s = latest.current;
      if (gone || !s.me) return;
      // Fireworks want a dark sky.
      const d = new Date();
      if (special(d, couple.started_on, s.events) && evening(d)) air = { ...air, sky: 'night', weather: 'clear' };
      let fresh = false;
      const w = keeper.take(
        el,
        sign,
        (canvas, touch) => {
          fresh = true;
          return {
            canvas,
            touch,
            couple: couple.id,
            me: whoOf(s.me!, 0),
            you: s.partner ? whoOf(s.partner, 1) : null,
            has: s.has,
            places: s.places,
            days: s.counted,
            still: s.still,
            air,
            picture: usePicture.getState().picture,
          };
        },
        hands,
      );
      setWorld(w);
      if (fresh) await w.start();
    })().catch(() => undefined);
    return () => {
      gone = true;
      setWorld(null);
      keeper.drop(el);
    };
  }, [box, sign, focused, couple, hands]);

  useEffect(() => {
    if (!world) return;
    world.sound.level = sounds.on ? 1 : 0;
    world.sound.music = sounds.on && sounds.music ? 1 : 0;
  }, [world, sounds.on, sounds.music]);

  const picture = usePicture((s) => s.picture);
  useEffect(() => world?.engine.look(picture), [world, picture]);

  // Our animal moves in, or changes its collar, without building anything again.
  useEffect(() => {
    if (!world) return;
    const put = () => {
      if (world.hud.getState().loading !== null) return false;
      world.island?.setPet(pet ? { kind: pet.kind, coat: pet.coat, collar: COLLAR[pet.collar].rgb } : null, pet ? grown(pet) : 1);
      return true;
    };
    if (put()) return;
    const stop = world.hud.subscribe(() => put() && stop());
    return stop;
  }, [world, pet]);

  return {
    world,
    retry: () => {
      keeper.end();
      setAttempt((n) => n + 1);
    },
  };
}
