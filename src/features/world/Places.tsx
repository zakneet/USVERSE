import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ChevronDown } from 'lucide-react-native';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type GestureResponderEvent, Platform, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sticker, Tap, Text } from '@/design/components';
import { Rail } from '@/design/page';
import { Enamel, INK, MainKey } from '@/design/paper';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { StartGame, WorldBehind } from '@/features/stage/lazy';
import { GAME_COVER, GAME_FACE } from './covers';
import type { BackdropState } from './front/backdrop';
import { isWide, type Margins, type View as Look } from './front/view';
import type { Game } from './hud';

const ORDER = Object.keys(GAME_FACE) as Game[];
const LAST = 'usverse.play.place';
const BAR = 60;

/**
 * The first page of the games: one place of our island at a time, with the two
 * of us in front of it. `turn` is a card game that waits for me.
 */
export function Places({
  width: w,
  height: h,
  focused,
  inSight,
  turn,
  onMore,
}: {
  width: number;
  height: number;
  focused: boolean;
  inSight: boolean;
  turn: { label: string; open: () => void } | null;
  onMore: () => void;
}) {
  const { t } = useTranslation();
  const { rtl } = useTheme();
  const insets = useSafeAreaInsets();
  const rail = useContext(Rail);
  const wide = isWide(w, h);
  const [game, setGame] = useState<Game>(ORDER[0]);
  const [state, setState] = useState<BackdropState>('loading');
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(LAST).then(
      (v) => setGame((g) => ORDER.find((o) => o === v) ?? g),
      () => undefined,
    );
  }, []);
  const go = (g: Game) => {
    setGame(g);
    void AsyncStorage.setItem(LAST, g).catch(() => undefined);
  };
  const strip = useRef<ScrollViewInstance>(null);
  const index = ORDER.indexOf(game);
  useEffect(() => {
    const x = Math.max(0, index * 62 - 120);
    // From right to left, a browser counts the scroll below zero.
    strip.current?.scrollTo({ x: rtl && Platform.OS === 'web' ? -x : x, animated: true });
  }, [index, rtl]);

  // A swipe across the picture goes to the next place.
  const from = useRef<{ x: number; y: number } | null>(null);
  const swipe = {
    onTouchStart: (e: GestureResponderEvent) => (from.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }),
    onTouchEnd: (e: GestureResponderEvent) => {
      const a = from.current;
      from.current = null;
      if (!a) return;
      const dx = e.nativeEvent.pageX - a.x;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(e.nativeEvent.pageY - a.y) * 1.6) return;
      go(ORDER[(index + (dx < 0 !== rtl ? 1 : ORDER.length - 1)) % ORDER.length]);
    },
  };

  const look = useMemo<Look>(() => ({ at: 'place', game }), [game]);
  const under = insets.bottom + (rail ? space[3] : Math.max(space[3] - insets.bottom, 0) + BAR + space[3]);
  const edge = space[5];
  // Lying down, the words stand on the far side of the tabs and the picture takes the rest.
  const words = Math.min(440, w * 0.5);
  const far = edge + (rtl ? insets.left : insets.right);
  const near = rail ? rail + space[3] + (rtl ? insets.right : insets.left) : 0;
  const margins = useMemo<Margins>(() => (wide ? { bottom: 0, left: rtl ? words + far : near, right: rtl ? near : words + far } : { bottom: 0, left: 0, right: 0 }), [wide, rtl, words, far, near]);
  return (
    <View style={{ width: w, height: h, overflow: 'hidden', backgroundColor: '#131938' }}>
      <Image source={GAME_COVER[game]} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, { opacity: state === 'there' ? 1 : 0, transitionProperty: 'opacity', transitionDuration: '600ms' } as object]}>
        <WorldBehind view={look} fly={false} margins={margins} awake={focused && inSight} keep={null} onState={setState} />
      </View>
      {wide ? (
        // The shade lies behind the words only: the two of us stay in the light.
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(9,14,38,0)', 'rgba(9,14,38,0.72)', 'rgba(9,14,38,0.88)']}
          locations={[0, 0.34, 1]}
          start={{ x: rtl ? 1 : 0, y: 0.5 }}
          end={{ x: rtl ? 0 : 1, y: 0.5 }}
          style={{ position: 'absolute', top: 0, bottom: 0, end: 0, width: words + far + 110 }}
        />
      ) : (
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(9,14,38,0)', 'rgba(9,14,38,0.8)', 'rgba(9,14,38,0.94)']}
          locations={[0, 0.42, 1]}
          style={{ position: 'absolute', start: 0, end: 0, bottom: 0, height: Math.min(470, h * 0.6) }}
        />
      )}
      <View style={StyleSheet.absoluteFill} {...swipe} />

      {turn ? (
        <Tap onPress={turn.open} accessibilityLabel={turn.label} testID="play-turn" style={{ position: 'absolute', top: insets.top + space[3], start: edge + (rail ? rail + space[3] : 0) }}>
          <Enamel>
            <Text variant="label" weight="bold" color="#FFFFFF" numberOfLines={1}>
              {turn.label}
            </Text>
          </Enamel>
        </Tap>
      ) : null}

      <View pointerEvents="box-none" style={[{ position: 'absolute', bottom: under, gap: space[3] }, wide ? { end: far, width: words } : { start: 0, end: 0 }]}>
        <View pointerEvents="none" style={{ paddingHorizontal: edge, gap: 6 }}>
          <Text variant="hero" accessibilityRole="header" color="#FFF1D6" numberOfLines={2} testID="place-name">
            {t(`world.game.${game}.name`)}
          </Text>
          <Text variant="body" color="#D9E0F5" numberOfLines={wide ? 3 : 4}>
            {t(`world.game.${game}.about`)}
          </Text>
        </View>
        <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space[2], paddingHorizontal: edge, paddingVertical: 2 }} accessibilityRole="tablist">
          {ORDER.map((g) => {
            const chosen = g === game;
            return (
              <Tap
                key={g}
                haptic="select"
                onPress={() => go(g)}
                accessibilityRole="tab"
                accessibilityState={{ selected: chosen }}
                accessibilityLabel={t(`world.game.${g}.name`)}
                testID={`place-${g}`}
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 18,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: chosen ? '#FFFFFF' : 'rgba(255,255,255,0.16)',
                  borderWidth: 2,
                  borderColor: chosen ? '#FFD27A' : 'rgba(255,255,255,0.22)',
                }}
              >
                <Sticker emoji={GAME_FACE[g]} size={38} />
              </Tap>
            );
          })}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: space[3], paddingHorizontal: edge }}>
          <MainKey
            label={t('world.play')}
            onPress={() => {
              setAsked(true);
              setAsking(true);
            }}
            testID="place-play"
            style={{ flex: 1 }}
          />
          <Tap
            onPress={onMore}
            accessibilityLabel={t('games.all')}
            testID="play-more"
            style={{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.94)' }}
          >
            <ChevronDown size={26} strokeWidth={2.4} color={INK} />
          </Tap>
        </View>
      </View>
      {asked ? <StartGame game={game} open={asking} onClose={() => setAsking(false)} /> : null}
    </View>
  );
}
