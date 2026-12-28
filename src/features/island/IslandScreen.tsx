import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Gamepad2, Gift as GiftIcon, Shovel, SunMoon, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, Chip, ErrorState, Field, haptic, IconButton, OrbitLoader, Sheet, Sticker, Surface, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { useFolders, useItemCounts } from '@/features/couple/api';
import { playCue } from '@/features/games/sound';
import { HeartBurst } from '@/features/games/ui/cues';
import { nameOf } from '@/features/games/ui/kit';
import { NOTE_MAX, SEEK_SECONDS, type Star, warmth } from '@/features/island/games';
import { useIslandLink } from '@/features/island/link';
import { dist, EASELS, groundHeight, obstacles, seatsFor, spotsFor, type Spot } from '@/features/island/model';
import { useAssets } from '@/features/island/scene/assets';
import type { Burst } from '@/features/island/scene/Effects';
import { IslandView, WalkStick } from '@/features/island/scene/IslandView';
import type { IslandPlace } from '@/features/island/scene/Scenery';
import { lightAt } from '@/features/island/sky';
import { useIslandGames } from '@/features/island/useIslandGames';
import { IslandWorld, type Act } from '@/features/island/world';
import { useSession } from '@/features/session/store';
import { levelFor, unlocked } from '@/features/universe/progress';

const GESTURES: { act: Act; emoji: string }[] = [
  { act: 'wave', emoji: '👋' },
  { act: 'dance', emoji: '💃' },
  { act: 'kiss', emoji: '😘' },
  { act: 'hug', emoji: '🤗' },
];
const SKIES = { auto: null, day: 12, sunset: 18.4, night: 0 } as const;
type SkyChoice = keyof typeof SKIES;
const WARM_COLORS = ['#8FB8FF', '#B9C6FF', '#FFD98A', '#FF9F80', '#E5486B'];
const DARK = 'rgba(34,21,42,0.72)';

type Around = { spot: Spot | null; cat: boolean; seated: boolean; act: Act; hand: boolean; theyHug: boolean; theyReach: boolean; warm: number };
const NOWHERE: Around = { spot: null, cat: false, seated: false, act: 'none', hand: false, theyHug: false, theyReach: false, warm: 0 };

const nowHour = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

/** The couple's island in 3D: walk around it, meet there live, and play. */
export function IslandScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { rtl } = useTheme();
  const still = useReducedMotion();
  const params = useLocalSearchParams<{ play?: string }>();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const own = useSession((s) => s.world);
  const { assets, failed, retry } = useAssets();
  const folders = useFolders();
  const counts = useItemCounts();
  const name = nameOf(partner);

  const level = levelFor(own?.sparks ?? 0);
  const has = useMemo(() => unlocked(level), [level]);
  // Shared places only: a private folder never leaves its owner's screens, even here.
  const places = useMemo<IslandPlace[]>(
    () =>
      (folders.data ?? [])
        .filter((f) => !f.is_private)
        .slice(0, EASELS.length)
        .map((f) => ({ id: f.id, title: f.title, emoji: f.emoji, tint: f.tint, cover: counts.data?.get(f.id)?.cover ?? null })),
    [folders.data, counts.data],
  );
  const blocks = useMemo(() => obstacles(has, places.length), [has, places.length]);
  // Both phones must agree on where stars can land, whatever each has loaded.
  const playBlocks = useMemo(() => obstacles(has, EASELS.length), [has]);
  const spots = useMemo(() => spotsFor(has, places.length), [has, places.length]);
  const [world] = useState(() => {
    const w = new IslandWorld(blocks, seatsFor(has), has.has('pond'));
    w.start((me?.id ?? '') < (partner?.id ?? '') ? 'left' : 'right');
    return w;
  });
  useEffect(() => {
    world.blocks = blocks;
    world.seats = seatsFor(has);
    world.pond = has.has('pond');
  }, [world, blocks, has]);

  const [here, setHere] = useState(false);
  const [around, setAround] = useState<Around>(NOWHERE);
  const last = useRef(NOWHERE);
  const burst = useRef<Burst | null>(null);
  const [joy, setJoy] = useState(0);
  const [sheet, setSheet] = useState<'none' | 'games' | 'note'>(params.play ? 'games' : 'none');
  const [note, setNote] = useState('');
  const [sky, setSky] = useState<SkyChoice>('auto');
  const [hour, setHour] = useState(nowHour);
  const [moved, setMoved] = useState(false);
  const [catJoy, setCatJoy] = useState(false);
  // What the last dig said, for a moment.
  const [dug, setDug] = useState<number | null>(null);
  const dugTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(dugTimer.current), []);
  const [cat] = useState({ x: 99, z: 99 });
  const sendGame = useRef<(m: Parameters<ReturnType<typeof useIslandLink>['send']>[0]) => void>(() => undefined);

  const games = useIslandGames({
    world,
    blocks: playBlocks,
    userId: me?.id ?? '',
    partnerId: partner?.id ?? null,
    send: (m) => sendGame.current(m),
    onCatch: (s: Star) => {
      const y = groundHeight(s.x, s.z) + 0.8;
      burst.current?.(s.x, y, s.z, s.kind === 'heart' ? 14 : s.kind === 'gold' ? 7 : 4, 0.7);
      playCue(s.kind === 'star' ? 'pop' : 'reveal');
      haptic(s.kind === 'heart' ? 'success' : 'light');
    },
  });
  const { game } = games;
  const link = useIslandLink(couple?.id, me?.id, world, {
    game: (m) => {
      games.receive(m);
      if (m.g === 'stars' || m.g === 'hunt') setSheet('none');
    },
    here: (v) => {
      setHere(v);
      if (v) {
        playCue('reveal');
        haptic('success');
      } else if (game.kind === 'hunt' && game.hider !== null && (game.phase === 'hide' || game.phase === 'seek')) {
        // A hunt needs two; a shower can go on alone.
        games.close();
        toast({ title: t('island.huntLeft', { name }) });
      }
    },
  });
  sendGame.current = link.send;

  useEffect(() => {
    const timer = setInterval(() => setHour(nowHour()), 120000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    world.onEvent = (e) => {
      const { me: a, partner: b } = world;
      const from = e === 'theirKiss' ? b : a;
      if (e === 'hug') {
        burst.current?.((a.x + b.x) / 2, a.y + 1.3, (a.z + b.z) / 2, 16, 0.8);
        playCue('reveal');
        haptic('success');
        setJoy((n) => n + 1);
      } else if (e === 'kiss' || e === 'theirKiss') {
        setTimeout(() => burst.current?.(from.x + Math.sin(from.yaw) * 0.35, from.y + 1.05, from.z + Math.cos(from.yaw) * 0.35, 6, 0.4), 650);
        if (e === 'theirKiss') {
          playCue('pop');
          haptic('light');
        }
      } else haptic('light');
    };
    return () => {
      world.onEvent = () => undefined;
    };
  }, [world]);

  // I hold still behind the blindfold while my partner hides the gift.
  const blind = game.kind === 'hunt' && game.phase === 'hide' && game.hider !== me?.id;
  const iHide = game.kind === 'hunt' && game.phase === 'hide' && game.hider === me?.id;
  const iSeek = game.kind === 'hunt' && game.phase === 'seek' && game.hider !== me?.id;
  useEffect(() => {
    world.frozen = blind;
    if (blind) {
      world.target = null;
      world.input = { f: 0, s: 0 };
    }
  }, [world, blind]);

  const target = game.kind === 'hunt' ? game.spot : null;
  /** Every frame: catch stars, and notice what is within reach (React only hears about changes). */
  const onFrame = () => {
    games.frame();
    const m = world.me;
    let spot: Spot | null = null;
    let near = Infinity;
    if (!m.seat)
      for (const s of spots) {
        const d = dist(s, m);
        if (d < s.r && d < near) {
          near = d;
          spot = s;
        }
      }
    const p = world.partner;
    const next: Around = {
      spot,
      cat: has.has('mochi') && !spot && dist(cat, m) < 1.5,
      seated: !!m.seat,
      act: m.act,
      hand: m.hand,
      theyHug: world.partnerHere && p.act === 'hug' && m.act !== 'hug',
      theyReach: world.partnerHere && p.hand && !m.hand,
      warm: iSeek && target ? warmth(dist(m, target)) : 0,
    };
    const l = last.current;
    if ((Object.keys(next) as (keyof Around)[]).some((k) => (k === 'spot' ? next.spot?.id !== l.spot?.id : next[k] !== l[k]))) {
      last.current = next;
      setAround(next);
    }
    if (!moved && m.speed > 1) setMoved(true);
  };

  const tag = { x: useSharedValue(0), y: useSharedValue(0), on: useSharedValue(0) };
  const tagStyle = useAnimatedStyle(() => ({ opacity: tag.on.value, transform: [{ translateX: tag.x.value - 80 }, { translateY: tag.y.value - 30 }] }));
  const light = useMemo(() => lightAt(SKIES[sky] ?? hour, own?.biome ?? 'floating-island'), [sky, hour, own?.biome]);

  if (!me) return null;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const playing = game.kind === 'stars' ? !games.over : game.kind === 'hunt' && (game.phase === 'hide' || game.phase === 'seek');

  const done = game.kind !== 'none' && !playing;

  const doAct = (a: Act) => {
    world.act(a);
    haptic('light');
    if (a === 'hug' && here && dist(world.me, world.partner) > 3) toast({ title: t('island.hugCloser', { name }) });
    if (a === 'hug' && !here) toast({ title: t('island.hugAlone', { name }) });
  };
  const spotAction = (s: Spot): { label: string; emoji: string; go: () => void } => {
    switch (s.kind) {
      case 'house':
        return { label: t('island.spot.house'), emoji: '🏡', go: () => router.push('/house') };
      case 'letters':
        return { label: t('island.spot.letters'), emoji: '💌', go: () => router.push('/letters') };
      case 'memory':
        return { label: places[s.index!]?.title ?? '', emoji: places[s.index!]?.emoji ?? '📍', go: () => places[s.index!] && router.push(`/folder/${places[s.index!].id}`) };
      case 'tree':
        return { label: t('island.spot.tree'), emoji: '🌸', go: () => router.push('/story') };
      default:
        return {
          label: t('island.spot.sit'),
          emoji: '🪵',
          go: () => {
            const seat = world.seats.find((x) => x.id === s.id);
            if (seat) world.sit(seat);
          },
        };
    }
  };
  const action = around.spot && !playing ? spotAction(around.spot) : null;

  const digHere = () => {
    if (games.dig()) {
      haptic('success');
      if (target) burst.current?.(target.x, groundHeight(target.x, target.z) + 0.7, target.z, 16, 0.9);
      setJoy((n) => n + 1);
    } else {
      haptic('light');
      setDug(around.warm);
      clearTimeout(dugTimer.current);
      dugTimer.current = setTimeout(() => setDug(null), 2200);
    }
  };

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: light.bottom }}>
      {assets ? (
        <Animated.View entering={FadeIn.duration(500)} style={StyleSheet.absoluteFill}>
          <IslandView
            world={world}
            assets={assets}
            biome={own?.biome ?? 'floating-island'}
            has={has}
            places={places}
            light={light}
            me={me}
            partner={partner}
            here={here}
            game={game}
            stars={games.stars}
            gameClock={games.starTime}
            burst={burst}
            onFrame={onFrame}
            still={still}
            tag={tag}
            label={t('island.view')}
            catJoy={catJoy}
            cat={cat}
          />
          <Animated.View pointerEvents="none" style={[styles.tag, tagStyle]}>
            <View style={styles.pill}>
              <Text variant="caption" weight="medium" color="#FFFFFF" numberOfLines={1}>
                {name}
              </Text>
            </View>
          </Animated.View>
        </Animated.View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[4], padding: space[6] }}>
          {failed ? (
            <ErrorState message={t('errors.network')} retryLabel={t('common.retry')} onRetry={retry} />
          ) : (
            <>
              <OrbitLoader />
              <Text variant="bodyStrong" color={light.night > 0.5 ? '#FFFFFF' : '#2B1A22'}>
                {t('island.loading')}
              </Text>
            </>
          )}
        </View>
      )}

      {/* top */}
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[3], start: space[3], end: space[3], flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
        <IconButton icon={ChevronLeft} mirror={rtl} label={t('common.back')} tone="glass" onPress={back} testID="island-back" />
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', gap: space[2] }}>
          {game.kind === 'stars' && !games.over ? (
            <View style={styles.pill} testID="island-score">
              <Text variant="subhead" color="#FFFFFF">{`⭐ ${games.score}   ⏱ ${Math.min(60, games.left)}`}</Text>
            </View>
          ) : iHide || iSeek || (game.kind === 'hunt' && game.phase === 'seek') ? (
            <View style={[styles.pill, { alignItems: 'center', maxWidth: 300 }]}>
              <Text variant="bodyStrong" color="#FFFFFF" align="center">
                {iHide ? t('island.hideNow') : iSeek ? t(dug === null ? `island.warm.${around.warm}` : `island.dig.${dug}`) : t('island.theySeek', { name })}
              </Text>
              {iSeek ? (
                <View style={{ flexDirection: 'row', gap: 4, marginTop: 4 }}>
                  {WARM_COLORS.map((c, i) => (
                    <View key={c} style={{ width: 26, height: 7, borderRadius: 4, backgroundColor: i <= around.warm ? c : 'rgba(255,255,255,0.25)' }} />
                  ))}
                </View>
              ) : null}
              <Text variant="caption" color="#FFFFFF">
                {`⏱ ${games.left}`}
              </Text>
            </View>
          ) : (
            <View style={[styles.pill, { flexDirection: 'row', alignItems: 'center', gap: 6 }]} testID="island-status">
              {here ? <Avatar spec={partner?.avatar} accent={partner?.accent} size={24} seed={3} ring={false} /> : null}
              <Text variant="caption" weight="medium" color="#FFFFFF">
                {here ? t('island.together', { name }) : t('island.alone', { name })}
              </Text>
            </View>
          )}
          {!moved && assets && !playing ? (
            <Animated.View entering={FadeInDown.delay(900)} exiting={FadeOut} pointerEvents="none" style={styles.pill}>
              <Text variant="caption" color="#FFFFFF" align="center">
                {t('island.hint')}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        {playing ? (
          <IconButton icon={X} label={t('island.stopGame')} tone="glass" onPress={games.stop} testID="island-stop" />
        ) : (
          <IconButton icon={Gamepad2} label={t('island.games')} tone="glass" onPress={() => setSheet('games')} testID="island-games" />
        )}
      </View>

      {/* countdown */}
      {game.kind === 'stars' && games.time < 0 ? (
        <View pointerEvents="none" style={styles.center}>
          <Animated.View key={Math.ceil(-games.time)} entering={still ? undefined : FadeIn.duration(180)}>
            <Text style={{ fontSize: 96, lineHeight: 112 }} variant="hero" color="#FFFFFF">
              {String(Math.ceil(-games.time))}
            </Text>
          </Animated.View>
          <Text variant="bodyStrong" color="#FFFFFF" align="center" style={{ maxWidth: 280 }}>
            {game.duo ? t('island.starsHowDuo') : t('island.starsHowSolo')}
          </Text>
        </View>
      ) : null}

      {/* bottom */}
      {assets && !blind && !done ? (
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', bottom: insets.bottom + space[5], start: space[4], end: space[4], flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}
        >
          <WalkStick world={world} label={t('island.walk')} />
          <View pointerEvents="box-none" style={{ alignItems: 'flex-end', gap: space[2], flexShrink: 1 }}>
            {around.theyHug && !playing ? (
              <Animated.View entering={FadeInDown}>
                <Button label={t('island.hugBack', { name })} variant="love" size="sm" onPress={() => doAct('hug')} testID="island-hug-back" />
              </Animated.View>
            ) : around.theyReach && !playing ? (
              <Animated.View entering={FadeInDown}>
                <Button label={t('island.takeHand')} variant="love" size="sm" onPress={() => (world.me.hand = true)} testID="island-take-hand" />
              </Animated.View>
            ) : null}
            {iHide ? <Button label={t('island.hideHere')} icon={GiftIcon} onPress={() => setSheet('note')} testID="island-hide" /> : null}
            {iSeek ? <Button label={t('island.digHere')} icon={Shovel} onPress={digHere} testID="island-dig" /> : null}
            {around.seated && !playing ? <Button label={t('island.stand')} variant="secondary" size="sm" onPress={() => world.stand()} /> : null}
            {action ? (
              <Animated.View key={around.spot!.id} entering={FadeInDown.duration(180)}>
                <Tap onPress={action.go} accessibilityLabel={action.label} testID="island-action">
                  <View style={[styles.pill, { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingVertical: space[2] }]}>
                    <Sticker emoji={action.emoji} size={28} />
                    <Text variant="bodyStrong" color="#FFFFFF" numberOfLines={1} style={{ maxWidth: 170 }}>
                      {action.label}
                    </Text>
                  </View>
                </Tap>
              </Animated.View>
            ) : around.cat && !playing ? (
              <Button
                label={t('island.spot.cat')}
                size="sm"
                variant="secondary"
                onPress={() => {
                  setCatJoy(true);
                  playCue('pop');
                  setTimeout(() => setCatJoy(false), 3400);
                }}
              />
            ) : null}
            {!playing ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {GESTURES.map((g) => (
                  <Tap key={g.act} onPress={() => doAct(g.act)} accessibilityLabel={t(`island.act.${g.act}`)} accessibilityState={{ selected: around.act === g.act }} testID={`island-act-${g.act}`}>
                    <View style={[styles.gesture, around.act === g.act ? styles.on : null]}>
                      <Sticker emoji={g.emoji} size={28} />
                    </View>
                  </Tap>
                ))}
                {here ? (
                  <Tap onPress={() => (world.me.hand = !world.me.hand)} accessibilityLabel={t('island.act.hand')} accessibilityState={{ selected: around.hand }} testID="island-act-hand">
                    <View style={[styles.gesture, around.hand ? styles.on : null]}>
                      <Sticker emoji="🤝" size={28} />
                    </View>
                  </Tap>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* eyes closed while the other hides the gift */}
      {blind ? (
        <Animated.View
          entering={FadeIn}
          exiting={FadeOut}
          style={[StyleSheet.absoluteFill, { backgroundColor: '#22152A', alignItems: 'center', justifyContent: 'center', gap: space[4], padding: space[6] }]}
          testID="island-blind"
        >
          <Sticker emoji="🙈" size={110} />
          <Text variant="headline" color="#FFFFFF" align="center">
            {t('island.closeEyes')}
          </Text>
          <Text color="#D9CEDB" align="center">
            {t('island.theyHide', { name })}
          </Text>
          <Text variant="title" color="#FFFFFF">
            {String(games.left)}
          </Text>
          <Button label={t('island.stopGame')} variant="secondary" size="sm" onPress={games.stop} />
        </Animated.View>
      ) : null}

      {/* results */}
      {games.over && game.kind === 'stars' ? (
        <Result
          emoji="⭐"
          title={t('island.points', { count: games.score })}
          body={games.record ? t('island.newRecord') : t('island.record', { score: games.best })}
          bottom={insets.bottom}
          again={t('island.again')}
          onAgain={games.startStars}
          onClose={games.close}
        />
      ) : null}
      {game.kind === 'hunt' && (game.phase === 'found' || game.phase === 'missed') ? (
        <Result
          emoji="🎁"
          title={
            game.phase === 'missed'
              ? t(game.hider === me.id ? 'island.theyMissed' : 'island.youMissed', { name })
              : game.hider === me.id
                ? t('island.theyFound', { name, count: game.took })
                : t('island.youFound', { count: Math.min(SEEK_SECONDS, game.took) })
          }
          body={game.note ? `« ${game.note} »` : game.hider === null ? t('island.islandHid') : null}
          bottom={insets.bottom}
          again={here ? t(game.hider === me.id ? 'island.nowTheyHide' : 'island.nowIHide', { name }) : t('island.again')}
          onAgain={() => games.startHunt(game.hider !== me.id)}
          onClose={games.close}
        />
      ) : null}
      <HeartBurst trigger={joy} />

      <Sheet open={sheet === 'games'} onClose={() => setSheet('none')} title={t('island.games')}>
        <View style={{ gap: space[3] }}>
          <GameCard
            emoji="🌟"
            title={t('island.stars.name')}
            body={here ? t('island.stars.duo', { name }) : t('island.stars.solo', { name })}
            actions={[
              {
                label: t('island.start'),
                go: () => {
                  setSheet('none');
                  games.startStars();
                },
                id: 'stars',
              },
            ]}
          />
          <GameCard
            emoji="🎁"
            title={t('island.hunt.name')}
            body={here ? t('island.hunt.duo', { name }) : t('island.hunt.solo', { name })}
            actions={
              here
                ? [
                    {
                      label: t('island.iHide'),
                      go: () => {
                        setSheet('none');
                        games.startHunt(true);
                      },
                      id: 'hunt-hide',
                    },
                    {
                      label: t('island.theyHideIt', { name }),
                      go: () => {
                        setSheet('none');
                        games.startHunt(false);
                      },
                      id: 'hunt-seek',
                    },
                  ]
                : [
                    {
                      label: t('island.start'),
                      go: () => {
                        setSheet('none');
                        games.startHunt(false);
                      },
                      id: 'hunt-solo',
                    },
                  ]
            }
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] }}>
            <SunMoon size={18} color="#8C7BE0" />
            <Text variant="label">{t('island.sky.title')}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {(Object.keys(SKIES) as SkyChoice[]).map((k) => (
              <Chip key={k} label={t(`island.sky.${k}`)} selected={sky === k} onPress={() => setSky(k)} />
            ))}
          </View>
        </View>
      </Sheet>
      <Sheet
        open={sheet === 'note' && iHide}
        onClose={() => setSheet('none')}
        title={t('island.noteTitle')}
        footer={
          <Button
            label={t('island.hideHere')}
            icon={GiftIcon}
            full
            size="lg"
            testID="island-hide-confirm"
            onPress={() => {
              games.hide(note);
              setNote('');
              setSheet('none');
            }}
          />
        }
      >
        <Field label={t('island.noteLabel', { name })} value={note} onChangeText={setNote} maxLength={NOTE_MAX} multiline hint={t('island.noteHint')} />
      </Sheet>
    </View>
  );
}

function GameCard({ emoji, title, body, actions }: { emoji: string; title: string; body: string; actions: { label: string; go: () => void; id: string }[] }) {
  return (
    <Surface tone="sunken" lift="flat" style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', gap: space[3], alignItems: 'center' }}>
        <Sticker emoji={emoji} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" tone="muted">
            {body}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {actions.map((a, i) => (
          <Button key={a.id} label={a.label} size="sm" variant={i ? 'soft' : 'primary'} onPress={a.go} testID={`island-${a.id}`} />
        ))}
      </View>
    </Surface>
  );
}

function Result({
  emoji,
  title,
  body,
  again,
  onAgain,
  onClose,
  bottom,
}: {
  emoji: string;
  title: string;
  body: string | null;
  again: string;
  onAgain: () => void;
  onClose: () => void;
  bottom: number;
}) {
  const { t } = useTranslation();
  return (
    <Animated.View entering={FadeInDown} style={{ position: 'absolute', bottom: bottom + space[5], start: space[4], end: space[4], alignItems: 'center' }} testID="island-result">
      <Surface style={{ width: '100%', maxWidth: 420, alignItems: 'center', gap: space[2] }}>
        <Sticker emoji={emoji} size={72} />
        <Text variant="headline" align="center">
          {title}
        </Text>
        {body ? (
          <Text variant="quote" tone="muted" align="center">
            {body}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], marginTop: space[2] }}>
          <Button label={again} onPress={onAgain} testID="island-again" />
          <Button label={t('common.close')} variant="soft" onPress={onClose} testID="island-close" />
        </View>
      </Surface>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tag: { position: 'absolute', top: 0, /* rtl: physical (scene coordinates) */ left: 0, width: 160, alignItems: 'center' },
  pill: { backgroundColor: DARK, borderRadius: radius.lg, paddingHorizontal: space[3], paddingVertical: 6 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: space[2], paddingBottom: 120 },
  gesture: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.78)', alignItems: 'center', justifyContent: 'center' },
  on: { backgroundColor: '#FFFFFF', borderWidth: 2.5, borderColor: '#E5718F' },
});
