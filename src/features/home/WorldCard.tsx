import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Box, Gamepad2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Tap, Text } from '@/design/components';
import { useContentWidth } from '@/design/page';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { useSession } from '@/features/session/store';
import { nextUnlock, progressFor } from '@/features/universe/progress';
import { useEvents } from '@/features/couple/api';
import { islandCover } from '@/features/world/covers';
import { special } from '@/features/world/special';
import { hourIn } from '@/i18n/format';

const BADGE = { paddingHorizontal: space[3], paddingVertical: 6, borderRadius: radius.lg, backgroundColor: 'rgba(24,12,28,0.66)' } as const;

/** The way into our world: the island by today's light, what grows next, and the games. */
export function WorldCard() {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const w = useContentWidth();
  const tz = useSession((s) => s.profile?.timezone ?? 'UTC');
  const sparks = useSession((s) => s.world?.sparks ?? 0);
  const since = useSession((s) => s.couple?.started_on ?? null);
  const today = special(new Date(), since, useEvents().data);
  const progress = progressFor(sparks);
  const next = nextUnlock(progress.level);
  const h = Math.round(Math.min(w * 0.7, 360));
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ borderRadius: radius.xl, overflow: 'hidden', height: h, backgroundColor: colors.surfaceSunken }}>
        <Tap onPress={() => router.push('/island')} accessibilityLabel={t('world.enter')} accessibilityHint={t('world.enterHint')} pressScale={0.985} testID="open-island" style={{ flex: 1 }}>
          <Image source={islandCover(hourIn(tz))} style={{ width: '100%', height: h }} contentFit="cover" transition={300} />
        </Tap>
        <LinearGradient pointerEvents="none" colors={['rgba(24,12,28,0)', 'rgba(24,12,28,0.78)']} style={{ position: 'absolute', start: 0, end: 0, bottom: 0, height: Math.round(h * 0.55) }} />
        <View pointerEvents="none" style={{ position: 'absolute', top: space[3], start: space[3], end: space[3], alignItems: 'flex-start', gap: space[2] }}>
          <View style={BADGE}>
            <Text variant="label" color="#FFFFFF">
              {t('home.level', { level: progress.level })}
            </Text>
          </View>
          {today ? (
            <View style={BADGE} testID="today">
              <Text variant="label" color="#FFE2A6">
                🎆 {t(`world.special.home.${today.id}`, { n: today.n, title: today.title })}
              </Text>
            </View>
          ) : null}
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', start: space[4], end: space[4], bottom: space[4], gap: space[3] }}>
          <Text variant="headline" color="#FFFFFF" pointerEvents="none">
            {t('world.ours')}
          </Text>
          <View pointerEvents="box-none" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            <Pill icon={Box} label={t('world.enter')} solid onPress={() => router.push('/island')} />
            <Pill icon={Gamepad2} label={t('world.games')} onPress={() => router.push('/island?play=1')} testID="open-island-play" />
          </View>
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceSunken, overflow: 'hidden' }}>
          <View style={{ width: `${Math.max(4, progress.ratio * 100)}%`, height: 8, borderRadius: 4, backgroundColor: accent.base }} />
        </View>
        <Text variant="caption" tone="muted">
          {next ? t('home.nextUnlock', { count: progress.remaining, what: t(`universe.unlock.${next.key}`) }) : t('home.allUnlocked')}
        </Text>
      </View>
    </View>
  );
}

function Pill({ icon: Icon, label, solid, onPress, testID }: { icon: typeof Box; label: string; solid?: boolean; onPress: () => void; testID?: string }) {
  const ink = solid ? '#3A1530' : '#FFFFFF';
  return (
    <Tap onPress={onPress} accessibilityLabel={label} testID={testID}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 7,
          minHeight: 44,
          paddingHorizontal: space[4],
          borderRadius: radius.pill,
          backgroundColor: solid ? '#FFFFFF' : 'rgba(255,255,255,0.2)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.55)',
        }}
      >
        <Icon size={17} color={ink} />
        <Text variant="label" color={ink}>
          {label}
        </Text>
      </View>
    </Tap>
  );
}
