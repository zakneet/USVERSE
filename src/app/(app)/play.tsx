import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronRight, History, Lock, Play as PlayIcon, Sparkles, SquarePen } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Avatar, Button, Chip, ErrorState, OrbitLoader, Screen, Pill, SectionTitle, Sheet, Surface, Tap, Text, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, gradients, radius, space } from '@/design/tokens';
import { GAME_IDS, GAMES, MOOD_GAMES, MOODS, type GameId, type GameSession, type Mood } from '@/features/games/model';
import { useGameCards } from '@/features/games/cards';
import { STORY_GAMES } from '@/features/games/story';
import { GAME_STICKER } from '@/features/games/ui/icons';
import { nameOf } from '@/features/games/ui/kit';
import { isMyTurn } from '@/features/games/turn';
import { useGameList, useStartGame, useTurns } from '@/features/games/useGame';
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
  'remember-when': [5, 8, 12],
  'finish-sentence': [4, 6, 8],
};
/** Banks of the couple's own cards that each game draws from (as in the server's game_banks). */
const OWN_BANKS_OF: Partial<Record<GameId, string[]>> = {
  'mind-reader': ['mind'],
  'who-knows': ['who'],
  'this-or-that': ['tot'],
  'would-you-rather': ['wyr'],
  'truth-or-dare': ['truth', 'dare'],
  'doodle-duel': ['doodle'],
  'emoji-detective': ['emoji'],
  'couple-trivia': ['trivia'],
  'future-predictions': ['future'],
  'secret-mission': ['mission'],
};
const roundChoices = (g: GameId) => {
  const def = GAMES[g];
  if (def.style === 'team' || g === 'secret-mission') return null;
  return ROUND_CHOICES[g] ?? [5, def.rounds, 12].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
};

export default function PlayScreen() {
  const { t, i18n } = useTranslation();
  const { colors, dark, rtl } = useTheme();
  const { width } = useWindowDimensions();
  const partner = useSession((s) => s.partner);
  const list = useGameList();
  const start = useStartGame();
  const [pick, setPick] = useState<GameId | null>(null);
  const [rounds, setRounds] = useState(0);
  const [mood, setMood] = useState<Mood>('mix');
  const me = useSession((s) => s.profile);
  const cards = useGameCards();
  const spicyOk = !!me?.games_spicy && !!partner?.games_spicy;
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
  const allActive = (list.data ?? []).filter((s) => s.status === 'active').slice(0, 12);
  const turns = useTurns(allActive);
  // Games waiting for me come first.
  const active = [...allActive].sort((a, b) => Number(isMyTurn(turns.get(b.id))) - Number(isMyTurn(turns.get(a.id))));
  const played = (list.data ?? []).filter((s) => s.status === 'finished').slice(0, 10);
  const name = nameOf(partner);

  const open = (g: GameId) => {
    setPick(g);
    setRounds(GAMES[g].rounds);
    setMood('mix');
  };
  const ownCount = (g: GameId) => (cards.data ?? []).filter((c) => (OWN_BANKS_OF[g] ?? []).includes(c.bank)).length;
  const begin = async () => {
    if (!pick) return;
    const id = await start.mutateAsync({ game: pick, rounds: roundChoices(pick) ? rounds : GAMES[pick].rounds, mood: MOOD_GAMES.includes(pick) ? mood : 'mix' });
    setPick(null);
    router.push(`/game/${id}`);
  };
  const ago = (iso: string) => relativeDays(-Math.round((Date.now() - Date.parse(iso)) / 86400000), i18n.language);

  const sessionRow = (s: GameSession) => {
    const a = accents[GAMES[s.game].accent];
    const theirs = s.created_by === partner?.id;
    const waiting = turns.get(s.id);
    return (
      <Tap key={s.id} onPress={() => router.push(`/game/${s.id}`)} accessibilityLabel={t(`games.g.${s.game}.name`)} testID={`session-${s.game}`}>
        <Surface style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: dark ? a.ink : a.soft, alignItems: 'center', justifyContent: 'center' }}>
            <Sticker emoji={GAME_STICKER[s.game]} size={40} />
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
          {waiting ? (
            <Pill
              label={isMyTurn(waiting) ? t('games.yourTurn') : t('games.theirTurn', { name })}
              color={isMyTurn(waiting) ? '#FFFFFF' : undefined}
              bg={isMyTurn(waiting) ? gradients.love[1] : undefined}
            />
          ) : null}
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
      sticker="🎲"
      refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={colors.textMuted} />}
    >
      <Text variant="quote" tone="muted">
        {t('games.subtitle')}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button label={t('games.ourCards')} icon={SquarePen} variant="soft" size="sm" onPress={() => router.push('/games/cards')} testID="open-our-cards" />
        <Button label={t('games.history')} icon={History} variant="soft" size="sm" onPress={() => router.push('/games/history')} testID="open-history" />
      </View>

      {list.isLoading ? (
        <OrbitLoader />
      ) : list.error ? (
        <ErrorState message={t(errorKey(list.error))} retryLabel={t('common.retry')} onRetry={() => list.refetch()} />
      ) : active.length ? (
        <View style={{ gap: space[2] }}>
          <SectionTitle title={t('games.inProgress')} />
          {active.map(sessionRow)}
        </View>
      ) : null}

      <View style={{ gap: space[3] }}>
        <SectionTitle title={t('island.title')} />
        <Tap onPress={() => router.push('/island?play=1')} accessibilityLabel={t('island.games')} accessibilityHint={t('island.enterHint')} pressScale={0.98} testID="open-island-games">
          <LinearGradient
            colors={gradients.love}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: radius.xl, padding: space[4], gap: space[3], flexDirection: 'row', alignItems: 'center' }}
          >
            <Sticker emoji="🏝️" size={64} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" color="#FFFFFF">
                {[t('island.stars.name'), t('island.hunt.name')].join(' · ')}
              </Text>
              <Text variant="caption" color="#FFFFFF">
                {t('island.enterHint')}
              </Text>
            </View>
            <ChevronRight size={20} color="#FFFFFF" style={rtl ? { transform: [{ scaleX: -1 }] } : undefined} />
          </LinearGradient>
        </Tap>
      </View>

      <View style={{ gap: space[3] }}>
        <SectionTitle title={t('games.fromStory')} />
        <Text variant="caption" tone="muted">
          {t('games.fromStoryHint')}
        </Text>
        {STORY_GAMES.map((g, i) => {
          const a = accents[GAMES[g].accent];
          return (
            <Animated.View key={g} entering={FadeInDown.delay(i * 40)}>
              <Tap onPress={() => open(g)} accessibilityLabel={t(`games.g.${g}.name`)} accessibilityHint={t(`games.g.${g}.tagline`)} testID={`game-${g}`} pressScale={0.98}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space[3],
                    padding: space[4],
                    borderRadius: radius.xl,
                    backgroundColor: dark ? a.ink : a.soft,
                    borderWidth: 1,
                    borderColor: dark ? a.base : a.mid,
                  }}
                >
                  <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: dark ? a.base : '#ffffffaa', alignItems: 'center', justifyContent: 'center' }}>
                    <Sticker emoji={GAME_STICKER[g]} size={54} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong" color={dark ? '#fff' : a.ink}>
                      {t(`games.g.${g}.name`)}
                    </Text>
                    <Text variant="caption" color={dark ? a.soft : a.ink} style={{ opacity: 0.85 }}>
                      {t(`games.g.${g}.tagline`)}
                    </Text>
                  </View>
                  <ChevronRight size={20} color={dark ? a.soft : a.ink} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined} />
                </View>
              </Tap>
            </Animated.View>
          );
        })}
      </View>

      <View style={{ gap: space[3] }}>
        <SectionTitle title={t('games.all')} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
          {GAME_IDS.filter((g) => !(STORY_GAMES as readonly string[]).includes(g)).map((g, i) => {
            const def = GAMES[g];
            const a = accents[def.accent];
            return (
              <Animated.View key={g} entering={FadeInDown.delay(i * 25)} style={{ width: cardW }}>
                <Tap onPress={() => open(g)} accessibilityLabel={t(`games.g.${g}.name`)} accessibilityHint={t(`games.g.${g}.tagline`)} testID={`game-${g}`} pressScale={0.97}>
                  <Surface style={{ gap: space[2], minHeight: 168 }}>
                    <View style={{ width: 60, height: 60, borderRadius: radius.lg, backgroundColor: dark ? a.ink : a.soft, alignItems: 'center', justifyContent: 'center' }}>
                      <Sticker emoji={GAME_STICKER[g]} size={52} />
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
            {MOOD_GAMES.includes(pick) ? (
              <View style={{ gap: space[2] }}>
                <Text variant="label" tone="muted">
                  {t('games.mood.label')}
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
                  {MOODS.filter((m) => m !== 'spicy' || spicyOk).map((m) => (
                    <Chip key={m} label={t(`games.mood.${m}`)} selected={mood === m} onPress={() => setMood(m)} />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                  {spicyOk ? <Sparkles size={14} color={colors.textMuted} /> : <Lock size={14} color={colors.textMuted} />}
                  <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                    {spicyOk ? t('games.mood.spicyOn') : t('games.mood.spicyLocked')}
                  </Text>
                </View>
              </View>
            ) : null}
            {ownCount(pick) ? (
              <Text variant="caption" tone="muted">
                {t('games.own.inDeck', { count: ownCount(pick) })}
              </Text>
            ) : null}
            {OWN_BANKS_OF[pick] ? (
              <Text variant="caption" tone="subtle">
                {t('games.fresh')}
              </Text>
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
