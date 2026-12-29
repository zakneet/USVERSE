import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Screen, Text } from '@/design/components';
import { useContentWidth, useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { CloseToHeart, ComingUp, DaysTogether, LettersCard, LoveRow, ParallelDayCard, PlanTogether, PlayTogether, StoryCard, WeatherPair, YourTurn } from '@/features/home/sections';
import { WorldCard } from '@/features/home/WorldCard';
import { useSession } from '@/features/session/store';
import { formatCalendarDate, hourIn, partOfDay, todayIn } from '@/i18n/format';

export default function Home() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const me = useSession((s) => s.profile)!;
  const reload = useSession((s) => s.reload);
  const [refreshing, setRefreshing] = useState(false);

  // On a lying phone our days and our island stand side by side, both in sight.
  const lying = useLying();
  const full = useContentWidth();
  const half = (full - space[4]) / 2;
  const part = partOfDay(hourIn(me.timezone));
  const today = todayIn(me.timezone);

  async function refresh() {
    setRefreshing(true);
    await Promise.all([reload(), qc.invalidateQueries()]);
    setRefreshing(false);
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

      <View style={lying ? { flexDirection: 'row', gap: space[4] } : { gap: space[5] }}>
        <View style={lying ? { width: half } : undefined}>
          <DaysTogether />
        </View>
        {lying ? null : <YourTurn />}
        <Animated.View entering={FadeInDown.delay(80).duration(500)} style={lying ? { width: half } : undefined}>
          <WorldCard width={lying ? half : full} />
        </Animated.View>
      </View>
      {lying ? <YourTurn /> : null}

      <LoveRow />
      <ParallelDayCard />
      <LettersCard />
      <WeatherPair />
      <CloseToHeart />
      <PlanTogether />
      <PlayTogether />
      <ComingUp />
      <StoryCard />
    </Screen>
  );
}
