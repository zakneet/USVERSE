import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { EmptyState, ErrorState, OrbitLoader, Screen, SectionTitle, Segmented, Surface, Tap, Text } from '@/design/components';
import { accents, space } from '@/design/tokens';
import { useDoodleGallery, useFinishedGames } from '@/features/games/history';
import { card, cardText, GAMES, type GameSession } from '@/features/games/model';
import { DoodleView } from '@/features/games/ui/doodle';
import { GAME_ICONS } from '@/features/games/ui/icons';
import { nameOf } from '@/features/games/ui/kit';
import { useSession } from '@/features/session/store';
import { formatCalendarDate, isolate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';

type Tab = 'games' | 'doodles';

export default function GameHistory() {
  const { t, i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const [tab, setTab] = useState<Tab>('games');
  const games = useFinishedGames();
  const doodles = useDoodleGallery();

  const month = (iso: string) => new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(new Date(iso));
  const groups: { label: string; items: GameSession[] }[] = [];
  for (const g of games.data ?? []) {
    const label = month(g.finished_at ?? g.updated_at);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(g);
    else groups.push({ label, items: [g] });
  }
  const tile = Math.floor((Math.min(width, 760) - space[5] * 2 - space[3]) / 2) - 1;

  return (
    <Screen scroll back eyebrow={t('games.historyEyebrow')} title={t('games.historyTitle')} sticker="🏆">
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'games', label: t('games.tabGames') },
          { value: 'doodles', label: t('games.tabDoodles') },
        ]}
      />
      {tab === 'games' ? (
        games.isLoading ? (
          <OrbitLoader />
        ) : games.error ? (
          <ErrorState message={t(errorKey(games.error))} retryLabel={t('common.retry')} onRetry={() => games.refetch()} />
        ) : groups.length === 0 ? (
          <EmptyState sticker="🏆" title={t('games.historyTitle')} body={t('games.historyEmpty')} />
        ) : (
          groups.map((g) => (
            <View key={g.label} style={{ gap: space[2] }}>
              <SectionTitle title={g.label} />
              {g.items.map((s) => {
                const Icon = GAME_ICONS[s.game];
                const a = accents[GAMES[s.game].accent];
                return (
                  <Tap key={s.id} onPress={() => router.push(`/game/${s.id}`)} accessibilityLabel={t(`games.g.${s.game}.name`)} testID={`history-${s.id}`}>
                    <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: a.soft, alignItems: 'center', justifyContent: 'center' }}>
                        <Icon size={22} color={a.ink} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="bodyStrong">{t(`games.g.${s.game}.name`)}</Text>
                        <Text variant="caption" tone="muted">
                          {[formatCalendarDate((s.finished_at ?? s.updated_at).slice(0, 10), i18n.language, 'medium'), s.mood !== 'mix' ? t(`games.mood.${s.mood}`) : null].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                    </Surface>
                  </Tap>
                );
              })}
            </View>
          ))
        )
      ) : doodles.isLoading ? (
        <OrbitLoader />
      ) : doodles.error ? (
        <ErrorState message={t(errorKey(doodles.error))} retryLabel={t('common.retry')} onRetry={() => doodles.refetch()} />
      ) : !doodles.data?.length ? (
        <EmptyState title={t('games.tabDoodles')} body={t('games.doodlesEmpty')} sticker="🌈" />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {doodles.data.map(({ session, move }) => {
            const who = move.player === me?.id ? t('games.you') : nameOf(partner);
            const prompt = cardText(t, session, 'doodle', card(session, 'doodle', move.round));
            return (
              <View key={move.id} style={{ width: tile, gap: 4 }} accessible accessibilityLabel={t('games.doodleBy', { who, prompt })}>
                <DoodleView doodle={move.payload} size={tile} />
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {t('games.doodleBy', { who, prompt: isolate(prompt) })}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
