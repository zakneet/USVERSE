import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeOut, SlideInUp, SlideOutUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, ErrorState, Sticker, Text } from '@/design/components';
import { space } from '@/design/tokens';
import type { World } from '../world';
import { PLAYABLE } from './games';
import { StakeLine, stakeOf } from './stake';
import { CREAM, GOLD, Plate, useHud } from './glass';

/** While the world is on its way. */
export function Loading({ world, onRetry }: { world: World | null; onRetry: () => void }) {
  const { t } = useTranslation();
  if (!world) return <Veil part={0} text={t('world.loading')} />;
  return <LoadingOf world={world} onRetry={onRetry} />;
}
function LoadingOf({ world, onRetry }: { world: World; onRetry: () => void }) {
  const { t } = useTranslation();
  const part = useHud(world, (h) => h.loading);
  const failed = useHud(world, (h) => h.failed);
  if (failed)
    return (
      <View style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center', padding: space[6], backgroundColor: '#1B0F18' }}>
        <ErrorState message={t('world.failed')} retryLabel={t('common.retry')} onRetry={onRetry} />
      </View>
    );
  return part === null ? null : <Veil part={part} text={t('world.loading')} />;
}
function Veil({ part, text }: { part: number; text: string }) {
  return (
    <Animated.View
      exiting={FadeOut.duration(700)}
      style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, alignItems: 'center', justifyContent: 'center', gap: space[5], backgroundColor: '#1B0F18' }}
      accessibilityRole="progressbar"
      accessibilityLabel={text}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(part * 100) }}
    >
      <Sticker emoji="🏝️" size={84} />
      <Text variant="headline" color={CREAM} align="center">
        {text}
      </Text>
      <View style={{ width: 220, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,243,224,0.16)', overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(4, part * 100)}%`, height: 8, borderRadius: 4, backgroundColor: GOLD }} />
      </View>
    </Animated.View>
  );
}

/** I would like to play this one together: it starts by itself as soon as my partner is here. */
export function WishCard({ world, name }: { world: World; name: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const wish = useHud(world, (h) => h.wish);
  if (!wish) return null;
  const game = PLAYABLE.find((g) => g.game === wish.game);
  if (!game) return null;
  const drop = () => world.hud.setState({ wish: null });
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 68, start: space[4], end: space[4], alignItems: 'center' }}>
      <Plate tone="gold" style={{ backgroundColor: 'rgba(38,20,30,0.92)', padding: space[4], borderRadius: 24, gap: space[3], maxWidth: 380, width: '100%' }} testID="wish">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Sticker emoji={game.emoji} size={42} />
          <Text variant="bodyStrong" color={CREAM} style={{ flex: 1 }}>
            {t('world.wish', { name, game: t(`world.game.${wish.game}.name`) })}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          {game.solo ? <Button size="sm" label={t('world.playSolo')} onPress={() => (drop(), world.match.solo(wish.game, wish.opts))} testID="wish-solo" /> : null}
          <Button size="sm" variant="secondary" label={t('common.cancel')} onPress={drop} testID="wish-cancel" />
        </View>
      </Plate>
    </View>
  );
}

/** "Come and play": from my partner, or on its way to them. */
export function InviteCard({ world, name }: { world: World; name: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const invite = useHud(world, (h) => h.invite);
  if (!invite) return null;
  const game = PLAYABLE.find((g) => g.game === invite.game);
  if (!game) return null;
  const title = t(`world.game.${invite.game}.name`);
  return (
    <Animated.View
      key={invite.id}
      entering={still ? undefined : SlideInUp.springify().damping(16)}
      exiting={still ? undefined : SlideOutUp.duration(180)}
      pointerEvents="box-none"
      style={{ position: 'absolute', top: insets.top + 68, start: space[4], end: space[4], alignItems: 'center' }}
    >
      <Plate tone="gold" style={{ backgroundColor: 'rgba(38,20,30,0.92)', padding: space[4], borderRadius: 24, gap: space[3], maxWidth: 380, width: '100%' }} testID="invite">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Sticker emoji={game.emoji} size={42} />
          <Text variant="bodyStrong" color={CREAM} style={{ flex: 1 }}>
            {invite.by === 'you' ? t('world.invited', { name, game: title }) : t('world.inviting', { name, game: title })}
          </Text>
        </View>
        {game.stake ? <StakeLine level={stakeOf(invite.opts)} /> : null}
        {invite.by === 'you' ? (
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button size="sm" label={t('world.accept')} onPress={() => world.match.accept()} testID="invite-yes" />
            <Button size="sm" variant="secondary" label={t('world.later')} onPress={() => world.match.decline()} testID="invite-no" />
          </View>
        ) : (
          <Button size="sm" variant="secondary" label={t('common.cancel')} onPress={() => world.match.decline()} style={{ alignSelf: 'flex-start' }} />
        )}
      </Plate>
    </Animated.View>
  );
}
