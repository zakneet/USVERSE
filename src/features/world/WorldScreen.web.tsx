import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useEvents } from '@/features/couple/api';
import { nameOf } from '@/features/games/ui/kit';
import { useSession } from '@/features/session/store';
import { useAutoFill } from '@/lib/fullscreen';
import type { CoupleEvent, Profile } from '@/lib/types';
import { type Air, GAMES } from './hud';
import { Festive } from './ui/Festive';
import { HUDS } from './ui/GameHud';
import { useHud } from './ui/glass';
import { HomeHud } from './ui/HomeHud';
import { IslandHud } from './ui/IslandHud';
import { InviteCard, Loading, WishCard } from './ui/Overlays';
import { keepAir, useWorld } from './useWorld';
import type { World } from './world';

const NONE: CoupleEvent[] = [];
const FILL = { position: 'absolute', inset: 0 } as const;

/** Our world in 3D, on foot: the island, everything on it, and the games. */
export function WorldScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  useAutoFill();
  const params = useLocalSearchParams<{ play?: string; with?: string; opts?: string }>();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const events = useEvents();
  const box = useRef<HTMLDivElement>(null);
  const { world, retry } = useWorld(box, t('world.view'));

  // From the first page or the games, down onto the grass.
  const asked = useRef(params);
  /** Back from a letter or a memory, the list of games does not open again. */
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (!world) return () => undefined;
    world.show(null);
    const { play, with: who, opts } = asked.current;
    const game = GAMES.find((g) => g === play);
    const left = () => setAgain(true);
    if (!game || (who !== 'solo' && who !== 'duo')) return left;
    asked.current = {};
    let o: Record<string, unknown> = {};
    try {
      o = JSON.parse(opts ?? '{}') as Record<string, unknown>;
    } catch {
      // Its usual rules, then.
    }
    const go = () => (who === 'solo' ? world.match.solo(game, o) : world.wish(game, o));
    if (world.hud.getState().loading === null) {
      go();
      return left;
    }
    const stop = world.hud.subscribe((h) => {
      if (h.loading !== null) return;
      stop();
      go();
    });
    return () => {
      stop();
      left();
    };
  }, [world]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return (
    <View style={{ flex: 1, backgroundColor: '#1B0F18', overflow: 'hidden' }}>
      <div ref={box} style={FILL} />
      {world && me ? (
        <Over
          world={world}
          me={me}
          partner={partner}
          since={couple?.started_on ?? null}
          events={events.data ?? NONE}
          onBack={back}
          onAir={keepAir}
          play={params.with || again ? undefined : params.play}
        />
      ) : null}
      <Loading world={world} onRetry={retry} />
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
      <WishCard world={world} name={name} />
    </>
  );
}
