import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Box, Palette } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Chip, IconButton, Screen, Sheet, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { CloseToHeart, ComingUp, DaysTogether, LettersCard, LoveRow, ParallelDayCard, PlanTogether, PlayTogether, StoryCard, WeatherPair, YourTurn } from '@/features/home/sections';
import { useSession } from '@/features/session/store';
import { BIOMES, nextUnlock, progressFor } from '@/features/universe/progress';
import { Universe } from '@/features/universe/Universe';
import { formatCalendarDate, hourIn, partOfDay, todayIn } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Biome } from '@/lib/types';

export default function Home() {
  const { t, i18n } = useTranslation();
  const { colors, accent } = useTheme();
  const { width } = useWindowDimensions();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile)!;
  const partner = useSession((s) => s.partner);
  const world = useSession((s) => s.world);
  const reload = useSession((s) => s.reload);
  const [refreshing, setRefreshing] = useState(false);
  const [biomeOpen, setBiomeOpen] = useState(false);

  const part = partOfDay(hourIn(me.timezone));
  const today = todayIn(me.timezone);
  const progress = progressFor(world?.sparks ?? 0);
  const next = nextUnlock(progress.level);
  const uw = Math.min(width, 760) - space[5] * 2;

  async function refresh() {
    setRefreshing(true);
    await Promise.all([reload(), qc.invalidateQueries()]);
    setRefreshing(false);
  }

  async function setBiome(b: Biome) {
    const { error } = await supabase.rpc('set_world_biome', { p_biome: b });
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else if (world) useSession.getState().setWorld({ ...world, biome: b });
    setBiomeOpen(false);
  }

  return (
    <Screen refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.love} />}>
      <Animated.View entering={FadeInDown.duration(500)} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Text variant="overline" tone="muted">
            {formatCalendarDate(today, i18n.language, 'long')}
          </Text>
          <Text variant="title" accessibilityRole="header">
            {t(`home.greeting.${part}`, { name: me.nickname || me.display_name })}
          </Text>
        </View>
      </Animated.View>

      <DaysTogether />
      <YourTurn />

      <Animated.View entering={FadeInDown.delay(80).duration(500)} style={{ gap: space[3] }}>
        <View>
          <Tap onPress={() => router.push('/island')} accessibilityLabel={t('island.enter')} accessibilityHint={t('island.enterHint')} pressScale={0.985} testID="open-island">
            <Universe width={uw} height={Math.round(uw * 0.62)} biome={world?.biome} level={progress.level} me={me} partner={partner} label={t('home.universeLabel', { level: progress.level })} />
            <View pointerEvents="none" style={{ position: 'absolute', bottom: space[3], start: 0, end: 0, alignItems: 'center' }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: space[4],
                  paddingVertical: space[2],
                  borderRadius: radius.pill,
                  backgroundColor: 'rgba(34,21,42,0.72)',
                }}
              >
                <Box size={16} color="#FFFFFF" />
                <Text variant="label" color="#FFFFFF">
                  {t('island.enter')}
                </Text>
              </View>
            </View>
          </Tap>
          <View style={{ position: 'absolute', top: space[3], left: space[3], right: space[3], flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ paddingHorizontal: space[3], paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.82)' }}>
              <Text variant="label" color="#2B1A22">
                {t('home.level', { level: progress.level })}
              </Text>
            </View>
            <IconButton icon={Palette} label={t('home.changeWorld')} tone="glass" size={38} onPress={() => setBiomeOpen(true)} />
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
      </Animated.View>

      <LoveRow />
      <ParallelDayCard />
      <LettersCard />
      <WeatherPair />
      <CloseToHeart />
      <PlanTogether />
      <PlayTogether />
      <ComingUp />
      <StoryCard />

      <Sheet open={biomeOpen} onClose={() => setBiomeOpen(false)} title={t('home.changeWorld')}>
        <Text tone="muted">{t('home.changeWorldBody')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {BIOMES.map((b) => (
            <Chip key={b} label={t(`universe.biome.${b}`)} selected={world?.biome === b} onPress={() => setBiome(b)} />
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
