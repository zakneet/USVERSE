import AsyncStorage from '@react-native-async-storage/async-storage';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useEvents, useFolders, useItemCounts } from '@/features/couple/api';
import { nameOf } from '@/features/games/ui/kit';
import { useGameSounds } from '@/features/games/sound';
import { usePet } from '@/features/pet/api';
import { COLLAR, grown } from '@/features/pet/model';
import { useSession } from '@/features/session/store';
import { levelFor, unlocked } from '@/features/universe/progress';
import { useAutoFill } from '@/lib/fullscreen';
import type { CoupleEvent, Profile } from '@/lib/types';
import type { Air } from './hud';
import { MEMORIES } from './island/map';
import { evening, special } from './special';
import { Festive } from './ui/Festive';
import { HUDS } from './ui/GameHud';
import { useHud } from './ui/glass';
import { HomeHud } from './ui/HomeHud';
import { IslandHud } from './ui/IslandHud';
import { InviteCard, Loading } from './ui/Overlays';
import { World } from './world';

const NONE: CoupleEvent[] = [];
const AIR_KEY = 'usverse.world.air';
const AIR: Air = { sky: 'golden', season: 'auto', weather: 'clear' };
const FILL = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', outline: 'none' } as const;

const whoOf = (p: Profile, seed: number) => ({ id: p.id, name: nameOf(p), who: { avatar: p.avatar, accent: p.accent, presentation: p.presentation, seed } });

/** Our world in 3D: the island, everything on it, and the games. */
export function WorldScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const still = useReducedMotion();
  useAutoFill();
  const params = useLocalSearchParams<{ play?: string }>();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const own = useSession((s) => s.world);
  const folders = useFolders();
  const counts = useItemCounts();
  const events = useEvents();
  const sounds = useGameSounds();
  const canvas = useRef<HTMLCanvasElement>(null);
  const touch = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [attempt, setAttempt] = useState(0);

  const has = useMemo(() => unlocked(levelFor(own?.sparks ?? 0)), [own?.sparks]);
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
  const latest = useRef({ me, partner, has, places, still, events: events.data });
  latest.current = { me, partner, has, places, still, events: events.data };
  // Everything the world is built from must be there first; what changes later waits for the next visit.
  const known = !!me && !!couple && !folders.isPending && !counts.isPending;

  useEffect(() => {
    const [c, el] = [canvas.current, touch.current];
    const now = latest.current;
    if (!known || !c || !el || !now.me || !couple) return;
    let gone = false;
    let w: World | null = null;
    let watch: ResizeObserver | null = null;
    void (async () => {
      let air = AIR;
      try {
        air = { ...AIR, ...(JSON.parse((await AsyncStorage.getItem(AIR_KEY)) ?? '{}') as Partial<Air>) };
      } catch {
        // An unreadable choice: the usual evening light.
      }
      if (gone) return;
      const s = latest.current;
      // Fireworks want a dark sky.
      const d = new Date();
      if (special(d, couple.started_on, s.events) && evening(d)) air = { ...air, sky: 'night', weather: 'clear' };
      w = new World({ canvas: c, touch: el, couple: couple.id, me: whoOf(s.me!, 0), you: s.partner ? whoOf(s.partner, 1) : null, has: s.has, places: s.places, still: s.still, air });
      if (__DEV__) Object.assign(globalThis, { world: w });
      const fit = () => w?.engine.resize(c.clientWidth, c.clientHeight);
      fit();
      watch = new ResizeObserver(fit);
      watch.observe(c);
      setWorld(w);
      await w.start();
    })().catch(() => undefined);
    const hidden = () => w?.sound.rest(document.hidden);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', hidden);
      watch?.disconnect();
      setWorld(null);
      w?.dispose();
    };
  }, [known, couple, attempt]);

  useEffect(() => {
    if (!world) return;
    world.sound.level = sounds.on ? 1 : 0;
    world.sound.music = sounds.on && sounds.music ? 1 : 0;
  }, [world, sounds.on, sounds.music]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const onAir = (a: Air) => void AsyncStorage.setItem(AIR_KEY, JSON.stringify(a)).catch(() => undefined);
  return (
    <View style={{ flex: 1, backgroundColor: '#1B0F18', overflow: 'hidden' }}>
      {/* A canvas that lost its picture cannot be used again: another try gets a new one. */}
      <canvas key={attempt} ref={canvas} style={FILL} aria-hidden />
      <div ref={touch} style={FILL} role="application" aria-label={t('world.view')} tabIndex={-1} />
      {world && me ? <Over world={world} me={me} partner={partner} since={couple?.started_on ?? null} events={events.data ?? NONE} onBack={back} onAir={onAir} play={params.play} /> : null}
      <Loading world={world} onRetry={() => setAttempt((n) => n + 1)} />
    </View>
  );
}

function Over({
  world,
  me,
  partner,
  since,
  events,
  onBack,
  onAir,
  play,
}: {
  world: World;
  me: Profile;
  partner: Profile | null;
  since: string | null;
  events: CoupleEvent[];
  onBack: () => void;
  onAir: (a: Air) => void;
  play?: string;
}) {
  const ready = useHud(world, (h) => h.loading === null && !h.failed);
  const session = useHud(world, (h) => h.session);
  const place = useHud(world, (h) => h.place);
  const name = nameOf(partner);
  const pet = usePet().data;
  useEffect(() => {
    if (ready) world.island?.setPet(pet ? { kind: pet.kind, coat: pet.coat, collar: COLLAR[pet.collar].rgb } : null, pet ? grown(pet) : 1);
  }, [ready, world, pet]);
  // Back from a game one is on the island, not in the list again.
  const [played, setPlayed] = useState(false);
  if (session && !played) setPlayed(true);
  if (!ready) return null;
  const Game = session ? HUDS[session.game] : undefined;
  return (
    <>
      {session ? (
        Game ? (
          <Game key={session.id} world={world} me={me} partner={partner} name={name} />
        ) : null
      ) : place === 'home' ? (
        <HomeHud world={world} partner={partner} onAir={onAir} />
      ) : (
        <IslandHud world={world} partner={partner} onBack={onBack} onAir={onAir} play={played ? undefined : play} />
      )}
      {place === 'island' ? <Festive world={world} since={since} events={events} /> : null}
      <InviteCard world={world} name={name} />
    </>
  );
}
