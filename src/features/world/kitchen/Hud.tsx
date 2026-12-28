import { type ComponentRef, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, FadeOut, FadeOutUp, LinearTransition, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { CREAM, GOLD, Plate, Round, SHADE, useHud } from '../ui/glass';
import type { GameHudProps } from '../ui/GameHud';
import { StickView, useFrames } from '../ui/live';
import { clock, Count, Leave, Result } from '../ui/play';
import type { Job, KitchenHud } from './level';
import { type Order, RECIPES, type Topping, type Use } from './rules';
import { SHIFTS } from './shifts';

export const TOPPING: Record<Topping, string> = { sauce: '🍅', cheese: '🧀', basil: '🌿', mushroom: '🍄', pepper: '🫑', olive: '🫒', shrimp: '🦐' };
const USE: Record<Exclude<Use, null>, string> = { take: '✋', put: '👇', join: '➕', bake: '🔥', serve: '🛎️', bin: '🗑️' };
const JOB: Record<Exclude<Job, null>, string> = { chop: '🔪', roll: '👐', douse: '🧯', throw: '🤾', dash: '💨' };
const CHAOS = { dark: '🕯️', slip: '💧', rush: '⏰', flour: '🌫️', cat: '🐱' } as const;

type Dom = { style: { transform: string; backgroundColor: string } } | null;
/** An order on its slip of paper; the bar is the guest's patience. */
function Ticket({ order, start, now, small }: { order: Order; start: number; now: () => number; small: boolean }) {
  const { t } = useTranslation();
  const bar = useRef<ComponentRef<typeof View>>(null);
  useFrames(() => {
    const el = bar.current as unknown as Dom;
    if (!el) return;
    const left = Math.max(0, Math.min(1, (order.until - (now() - start)) / (order.until - order.from)));
    el.style.transform = `scaleX(${left.toFixed(3)})`;
    el.style.backgroundColor = left > 0.5 ? '#5FA84A' : left > 0.25 ? '#E8A33C' : '#D8432F';
  });
  const name = t(`world.kitchen.recipe.${order.recipe}`);
  const on = RECIPES[order.recipe];
  const s = small ? 20 : 24;
  return (
    <Animated.View
      layout={LinearTransition.duration(220)}
      entering={FadeInUp.duration(260)}
      exiting={FadeOutUp.duration(200)}
      accessible
      accessibilityLabel={`${name}: ${on.map((x) => t(`world.kitchen.topping.${x}`)).join(', ')}`}
    >
      <View
        style={{
          width: small ? 66 : 80,
          backgroundColor: '#FFF8EA',
          borderRadius: 10,
          paddingHorizontal: 5,
          paddingTop: 5,
          paddingBottom: 6,
          gap: 4,
          borderWidth: 1,
          borderColor: 'rgba(90,50,30,0.25)',
        }}
      >
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2, minHeight: s * 2 + 2, alignContent: 'center' }}>
          {on.map((x) => (
            <Sticker key={x} emoji={TOPPING[x]} size={s} />
          ))}
        </View>
        <View style={{ height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: 'rgba(90,50,30,0.16)' }}>
          <View ref={bar} style={{ height: 6, borderRadius: 3, backgroundColor: '#5FA84A', transformOrigin: 'left' }} />
        </View>
      </View>
    </Animated.View>
  );
}

export function KitchenView({ world, name }: GameHudProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const g = useHud(world, (h) => h.game) as KitchenHud | null;
  const by = useHud(world, (h) => h.by);
  const session = useHud(world, (h) => h.session);
  const tall = height > width;
  const keys = by === 'keys';
  const now = () => world.link.now();
  if (!g) return <Count world={world} n={4} name={name} />;
  const urgent = g.left !== null && g.left <= 20;
  const at = SHIFTS.findIndex((s) => s.id === g.shift);
  const next = g.done && g.done.stars > 0 && at >= 0 ? SHIFTS[at + 1] : undefined;

  const plates = (
    <Plate style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 5, borderRadius: 22 }} testID="kitchen-score">
      {g.left !== null ? (
        <Text variant="subhead" color={urgent ? '#FF8A6B' : CREAM} accessibilityLabel={`${t('world.kitchen.left')} ${clock(g.left)}`} style={{ fontVariant: ['tabular-nums'] }}>
          {clock(g.left)}
        </Text>
      ) : (
        <Text variant="bodyStrong" color={CREAM} accessibilityLabel={t('world.kitchen.late', { count: g.late })}>
          {'❤️'.repeat(Math.max(0, 3 - g.late)) + '🖤'.repeat(Math.min(3, g.late))}
        </Text>
      )}
      <Text variant="subhead" color={GOLD} accessibilityLabel={`${t('world.kitchen.score')} ${g.score}`} style={{ fontVariant: ['tabular-nums'] }}>
        🪙 {g.score}
      </Text>
      {g.streak > 1 ? (
        <Animated.View key={g.streak} entering={ZoomIn.springify().damping(11)}>
          <Text variant="bodyStrong" color="#FF9E6B">
            ×{g.streak}
          </Text>
        </Animated.View>
      ) : null}
    </Plate>
  );
  const tickets = (
    <View pointerEvents="none" style={{ flexDirection: 'row', gap: 6, justifyContent: tall ? 'center' : 'flex-start', flexWrap: 'nowrap' }}>
      {g.start !== null && !g.done ? g.orders.map((o) => <Ticket key={o.id} order={o} start={g.start!} now={now} small={width < 420} />) : null}
    </View>
  );

  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}>
      <StickView world={world} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + space[2], start: space[3], end: space[3], gap: space[2] }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3], zIndex: 3 }}>
          <Leave world={world} />
          {tall ? null : <View style={{ flex: 1 }}>{tickets}</View>}
          <View pointerEvents="none" style={{ flex: tall ? 1 : undefined, alignItems: 'flex-end' }}>
            {plates}
          </View>
        </View>
        {tall ? tickets : null}
        {g.chaos ? (
          <Animated.View key={g.chaos} entering={ZoomIn.springify().damping(12)} exiting={FadeOut} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Plate tone="rose" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(150,36,60,0.88)' }}>
              <Sticker emoji={CHAOS[g.chaos]} size={24} />
              <Text variant="bodyStrong" color={CREAM}>
                {t(`world.kitchen.chaos.${g.chaos}`)}
              </Text>
            </Plate>
          </Animated.View>
        ) : null}
        {g.flash ? (
          <Animated.View key={g.flash.id} entering={FadeInDown.springify().damping(12)} pointerEvents="none" style={{ alignItems: 'center' }}>
            <Fading>
              <Text variant="title" color={GOLD} style={SHADE}>
                +{g.flash.points}
              </Text>
            </Fading>
          </Animated.View>
        ) : null}
      </View>

      {g.hint && !g.done ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: insets.bottom + (tall ? 150 : 20), start: tall ? space[4] : 190, end: tall ? space[4] : 190, alignItems: 'center' }}>
          <Animated.View key={g.hint} entering={FadeInDown.duration(200)}>
            <Plate>
              <Text variant="body" color={CREAM} align="center">
                {t(`world.kitchen.hint.${g.hint}`)}
              </Text>
            </Plate>
          </Animated.View>
        </View>
      ) : null}

      {g.done ? null : (
        <View pointerEvents="box-none" style={{ position: 'absolute', bottom: insets.bottom + space[5], end: space[4], flexDirection: 'row', alignItems: 'flex-end', gap: space[3] }}>
          <Round
            emoji={JOB[g.job ?? 'dash']}
            size={66}
            tone={g.job === 'chop' || g.job === 'roll' || g.job === 'douse' ? 'rose' : undefined}
            label={t(`world.kitchen.job.${g.job ?? 'dash'}`)}
            onHold={(d) => world.input.hold('work', d)}
            hint={keys ? 'F' : undefined}
            testID="kitchen-work"
          />
          <View style={{ opacity: g.use ? 1 : 0.55, marginBottom: 34 }}>
            <Round
              emoji={USE[g.use ?? 'take']}
              size={80}
              tone={g.use ? 'gold' : undefined}
              label={t(`world.kitchen.use.${g.use ?? 'none'}`)}
              onHold={(d) => world.input.hold('use', d)}
              hint={keys ? 'E' : undefined}
              testID="kitchen-use"
            />
          </View>
        </View>
      )}

      <Count world={world} n={g.count} name={name} />
      {g.done ? (
        <Result
          title={t(`world.kitchen.done.${g.done.stars}`)}
          stars={g.shift === 'daily' && !g.done.stars ? undefined : g.done.stars}
          lines={[
            { label: t('world.kitchen.score'), value: String(g.done.score), gold: true },
            { label: t('world.kitchen.served'), value: String(g.done.served) },
            { label: t('world.kitchen.lost'), value: String(g.done.late) },
            { label: g.done.record ? t('world.record') : t('world.best'), value: String(g.done.best), gold: g.done.record },
          ]}
          deeds={[
            ...(next
              ? [{ label: t('world.kitchen.next'), variant: 'primary' as const, onPress: () => world.match.again(undefined, { ...session?.opts, shift: next.id }), testID: 'kitchen-next' }]
              : []),
            {
              label: t('world.again'),
              variant: next ? ('secondary' as const) : ('primary' as const),
              onPress: () => world.match.again(g.shift === 'daily' ? session?.seed : undefined),
              testID: 'kitchen-again',
            },
            { label: t('world.island'), onPress: () => world.match.leave(), testID: 'kitchen-home' },
          ]}
        />
      ) : null}
    </View>
  );
}

/** Shows for a moment, then goes. */
function Fading({ children }: { children: React.ReactNode }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const from = useRef(0);
  useFrames(() => {
    const el = box.current as unknown as { style: { opacity: string } } | null;
    if (!el) return;
    from.current ||= performance.now();
    el.style.opacity = String(Math.max(0, Math.min(1, 2.4 - (performance.now() - from.current) / 500)));
  });
  return <View ref={box}>{children}</View>;
}
