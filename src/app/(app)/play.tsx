import { router, useLocalSearchParams } from 'expo-router';
import { Play as PlayIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Avatar, Button, Chip, ErrorState, OrbitLoader, Screen, SectionTitle, Sheet, Surface, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { GAME_IDS, GAMES, type GameId, type GameSession } from '@/features/games/model';
import { GAME_ICONS } from '@/features/games/ui/icons';
import { nameOf } from '@/features/games/ui/kit';
import { useGameList, useStartGame } from '@/features/games/useGame';
import { useSession } from '@/features/session/store';
import { relativeDays } from '@/i18n/format';
import { errorKey } from '@/lib/errors';

const ROUND_CHOICES: Partial<Record<GameId, number[]>> = {
  'story-together': [8, 12, 20],
  'who-knows': [4, 8, 12],
  'two-truths': [2, 4, 6],
  'emoji-detective': [4, 6, 10],
  'doodle-duel': [1, 3, 5],
  'truth-or-dare': [6, 10, 16],
};
const roundChoices = (g: GameId) => {
  const def = GAMES[g];
  if (def.style === 'team' || g === 'secret-mission') return null;
  return ROUND_CHOICES[g] ?? [5, def.rounds, 12].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
};

export default function PlayScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const partner = useSession((s) => s.partner);
  const list = useGameList();
  const start = useStartGame();
  const [pick, setPick] = useState<GameId | null>(null);
  const [rounds, setRounds] = useState(0);
  // Home shortcuts open a game's start sheet directly.
  const { game: asked } = useLocalSearchParams<{ game?: string }>();
  useEffect(() => {
    if (asked && (GAME_IDS as readonly string[]).includes(asked)) {
      setPick(asked as GameId);
      setRounds(GAMES[asked as GameId].rounds);
      router.setParams({ game: undefined });
    }
  }, [asked]);
  const cols = width >= 700 ? 3 : 2;
  // Screen content is at most 760 wide; round down so the last card of a row never wraps on fractional widths.
  const contentW = Math.min(width, 760) - space[5] * 2;
  const cardW = Math.floor((contentW - space[3] * (cols - 1)) / cols) - 1;
  const active = (list.data ?? []).filter((s) => s.status === 'active');
  const played = (list.data ?? []).filter((s) => s.status === 'finished').slice(0, 10);
  const name = nameOf(partner);

  const open = (g: GameId) => {
    setPick(g);
    setRounds(GAMES[g].rounds);
  };
  const begin = async () => {
    if (!pick) return;
    const id = await start.mutateAsync({ game: pick, rounds: roundChoices(pick) ? rounds : GAMES[pick].rounds });
    setPick(null);
    router.push(`/game/${id}`);
  };
  const ago = (iso: string) => relativeDays(-Math.round((Date.now() - Date.parse(iso)) / 86400000), i18n.language);

  const sessionRow = (s: GameSession) => {
    const Icon = GAME_ICONS[s.game];
    const a = accents[GAMES[s.game].accent];
    const theirs = s.created_by === partner?.id;
    return (
      <Tap key={s.id} onPress={() => router.push(`/game/${s.id}`)} accessibilityLabel={t(`games.g.${s.game}.name`)} testID={`session-${s.game}`}>
        <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: a.soft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon size={22} color={a.ink} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{t(`games.g.${s.game}.name`)}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {s.status === 'active'
                ? [theirs ? t('games.startedBy', { name }) : null, GAMES[s.game].style === 'team' ? null : t('games.round', { n: s.round + 1, total: s.rounds }), ago(s.updated_at)]
                    .filter(Boolean)
                    .join(' · ')
                : t('games.playedOn', { when: ago(s.finished_at ?? s.updated_at) })}
            </Text>
          </View>
          {theirs && s.status === 'active' ? <Avatar spec={partner?.avatar} accent={partner?.accent} size={30} /> : null}
        </Surface>
      </Tap>
    );
  };

  return (
    <Screen
      scroll
      eyebrow={t('games.eyebrow')}
      title={t('games.title')}
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={colors.textMuted} />}
    >
      <Text variant="quote" tone="muted">
        {t('games.subtitle')}
      </Text>

      {list.isLoading ? (
        <OrbitLoader />
      ) : list.error ? (
        <ErrorState message={t(errorKey(list.error))} retryLabel={t('common.retry')} onRetry={() => list.refetch()} />
      ) : active.length ? (
        <View style={{ gap: space[2] }}>
          <SectionTitle title={t('games.inProgress')} />
          {active.slice(0, 6).map(sessionRow)}
        </View>
      ) : null}

      <View style={{ gap: space[3] }}>
        <SectionTitle title={t('games.all')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {GAME_IDS.map((g, i) => {
            const def = GAMES[g];
            const Icon = GAME_ICONS[g];
            const a = accents[def.accent];
            return (
              <Animated.View key={g} entering={FadeInDown.delay(i * 25)} style={{ width: cardW }}>
                <Tap onPress={() => open(g)} accessibilityLabel={t(`games.g.${g}.name`)} accessibilityHint={t(`games.g.${g}.tagline`)} testID={`game-${g}`} pressScale={0.97}>
                  <Surface style={{ gap: space[2], minHeight: 168 }}>
                    <View style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: a.soft, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon size={24} color={a.ink} />
                    </View>
                    <Text variant="bodyStrong">{t(`games.g.${g}.name`)}</Text>
                    <Text variant="caption" tone="muted" numberOfLines={3} style={{ flex: 1 }}>
                      {t(`games.g.${g}.tagline`)}
                    </Text>
                    <Text variant="caption" tone="subtle">
                      {[t(`games.style.${def.style}`), def.minutes ? t('games.minutes', { count: def.minutes }) : t('games.anytime')].join(' · ')}
                    </Text>
                  </Surface>
                </Tap>
              </Animated.View>
            );
          })}
        </View>
      </View>

      {played.length ? (
        <View style={{ gap: space[2] }}>
          <SectionTitle title={t('games.playedTogether')} />
          {played.map(sessionRow)}
        </View>
      ) : null}

      <Sheet
        open={!!pick}
        onClose={() => setPick(null)}
        title={pick ? t(`games.g.${pick}.name`) : ''}
        footer={<Button label={t('games.start')} icon={PlayIcon} full size="lg" loading={start.isPending} onPress={begin} testID="start-game" />}
      >
        {pick ? (
          <View style={{ gap: space[4] }}>
            <Text>{t(`games.g.${pick}.how`, { name })}</Text>
            {roundChoices(pick) ? (
              <View style={{ gap: space[2] }}>
                <Text variant="label" tone="muted">
                  {pick === 'story-together' ? t('games.linesLabel') : t('games.roundsLabel')}
                </Text>
                <View style={{ flexDirection: 'row', gap: space[2] }}>
                  {roundChoices(pick)!.map((n) => (
                    <Chip key={n} label={String(n)} selected={rounds === n} onPress={() => setRounds(n)} />
                  ))}
                </View>
              </View>
            ) : null}
            <Surface tone="sunken" lift="flat">
              <Text variant="caption" tone="muted">
                {GAMES[pick].style === 'together' ? t('games.sealedNote', { name }) : GAMES[pick].style === 'turns' ? t('games.turnsNote', { name }) : t('games.teamNote', { name })}
              </Text>
            </Surface>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
