import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Flag, RotateCcw, Volume2, VolumeX } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar, Button, ErrorState, IconButton, OrbitLoader, Screen, Sheet, Surface, Text } from '@/design/components';
import { useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { GAMES, LEVEL_GAMES, type GameId } from '@/features/games/model';
import { useGameSounds } from '@/features/games/sound';
import { HeartBurst, useGameCues } from '@/features/games/ui/cues';
import { DoodleGame } from '@/features/games/ui/doodle';
import { GameFrame, Split, TurnIcon } from '@/features/games/ui/frame';
import { nameOf } from '@/features/games/ui/kit';
import { LevelPill } from '@/features/games/ui/levels';
import { PhotoMatchGame, RememberGame, SentenceGame } from '@/features/games/ui/story';
import { Summary } from '@/features/games/ui/Summary';
import { BingoGame, MemoryMatchGame, PuzzleGame, SecretMissionGame } from '@/features/games/ui/team';
import { ChoiceGame, TriviaGame, WordsGame } from '@/features/games/ui/together';
import { EmojiDetectiveGame, StoryGame, TruthOrDareGame, TwoTruthsGame, WhoKnowsGame } from '@/features/games/ui/turns';
import { useGame, useStartGame, type GameApi } from '@/features/games/useGame';
import { errorKey } from '@/lib/errors';
import { useAutoFill } from '@/lib/fullscreen';

const BODY: Record<GameId, (p: { api: GameApi }) => ReactNode> = {
  'mind-reader': WordsGame,
  'future-predictions': WordsGame,
  'this-or-that': ChoiceGame,
  'would-you-rather': ChoiceGame,
  'couple-trivia': TriviaGame,
  'who-knows': WhoKnowsGame,
  'truth-or-dare': TruthOrDareGame,
  'two-truths': TwoTruthsGame,
  'emoji-detective': EmojiDetectiveGame,
  'story-together': StoryGame,
  'memory-match': MemoryMatchGame,
  'puzzle-partners': PuzzleGame,
  'love-bingo': BingoGame,
  'secret-mission': SecretMissionGame,
  'doodle-duel': DoodleGame,
  'remember-when': RememberGame,
  'photo-match': PhotoMatchGame,
  'finish-sentence': SentenceGame,
};

/** Games whose board stays the best record once finished. */
const KEEP_BOARD = new Set<GameId>(['story-together', 'memory-match', 'puzzle-partners', 'love-bingo', 'secret-mission', 'photo-match']);

export default function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { colors, rtl } = useTheme();
  const api = useGame(id);
  const start = useStartGame();
  const [ending, setEnding] = useState(false);
  const sounds = useGameSounds();
  const burst = useGameCues(api);
  const lying = useLying();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useAutoFill();
  const s = api.session;

  if (api.query.isLoading || (s && !api.order)) {
    return (
      <Screen back>
        <View style={{ paddingTop: space[10], alignItems: 'center' }}>
          <OrbitLoader />
        </View>
      </Screen>
    );
  }
  if (api.query.error || !s) {
    return (
      <Screen back>
        <ErrorState message={t(errorKey(api.query.error))} retryLabel={t('common.retry')} onRetry={() => api.query.refetch()} />
      </Screen>
    );
  }

  const def = GAMES[s.game];
  const Body = BODY[s.game];
  const eyebrow =
    s.status !== 'active'
      ? s.status === 'finished'
        ? t('games.finished')
        : t('games.stopped')
      : def.style === 'team'
        ? t(`games.style.${def.style}`)
        : s.game === 'story-together'
          ? t('games.style.turns')
          : t('games.round', { n: s.round + 1, total: s.rounds });

  const again = async () => {
    // Same mood again; if one of us has since turned spicy off, start a gentle mix instead.
    const next = await start.mutateAsync({ game: s.game, rounds: s.rounds, mood: s.mood }).catch((e: unknown) => {
      if (errorKey(e) === 'errors.spicy_off') return start.mutateAsync({ game: s.game, rounds: s.rounds, mood: LEVEL_GAMES.includes(s.game) ? 'easy' : 'mix' });
      throw e;
    });
    router.replace(`/game/${next}`);
  };

  const buttons = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
      <View accessibilityLabel={api.partnerHere ? t('games.hereNow', { name: nameOf(api.partner) }) : nameOf(api.partner)}>
        <Avatar spec={api.partner?.avatar} accent={api.partner?.accent} size={34} />
        {api.partnerHere ? (
          <View style={{ position: 'absolute', end: 0, bottom: 0, width: 11, height: 11, borderRadius: 6, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.bg }} />
        ) : null}
      </View>
      <TurnIcon />
      <IconButton icon={sounds.on ? Volume2 : VolumeX} label={sounds.on ? t('games.soundsOn') : t('games.soundsOff')} tone="plain" onPress={() => sounds.set(!sounds.on)} testID="game-sounds" />
      {s.status === 'active' ? <IconButton icon={Flag} label={t('games.end')} tone="plain" onPress={() => setEnding(true)} testID="game-end" /> : null}
    </View>
  );
  const title = t(`games.g.${s.game}.name`);
  const level = LEVEL_GAMES.includes(s.game) && s.mood !== 'mix' ? <LevelPill mood={s.mood} /> : null;
  const before =
    s.status !== 'active' ? (
      <Animated.View entering={FadeInDown}>
        <Surface tone="accent" style={{ alignItems: 'center', gap: space[2] }}>
          <Text variant="headline" align="center">
            {s.status === 'finished' ? t('games.overTitle') : t('games.stoppedTitle')}
          </Text>
          <Text tone="muted" align="center">
            {s.status === 'finished' ? t('games.overBody', { name: nameOf(api.partner) }) : t('games.stoppedBody')}
          </Text>
        </Surface>
      </Animated.View>
    ) : null;
  const after =
    s.status !== 'active' ? (
      <View style={{ gap: space[2] }}>
        <Button label={t('games.playAgain')} icon={RotateCcw} full loading={start.isPending} onPress={again} testID="play-again" />
        <Button label={t('games.backToGames')} variant="ghost" full onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/play'))} />
      </View>
    ) : null;
  const header = (
    <View style={{ gap: space[1] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton icon={ArrowLeft} mirror={rtl} label={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        {buttons}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <Text variant="overline" color={colors.love}>
          {eyebrow}
        </Text>
        {level}
      </View>
      <Text variant={!lying ? 'title' : title.length > 18 ? 'subhead' : 'headline'} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
        {title}
      </Text>
    </View>
  );

  return (
    <Screen overlay={<HeartBurst trigger={burst} />} contentStyle={lying ? { height, paddingTop: insets.top, paddingBottom: insets.bottom, gap: 0 } : undefined}>
      <GameFrame value={lying ? { header, before, after } : null}>
        <View style={lying ? { flex: 1 } : { gap: space[5], paddingBottom: space[10] }}>
          {lying ? null : header}
          {lying ? null : before}
          {s.status === 'active' || KEEP_BOARD.has(s.game) ? (
            <Body api={api} />
          ) : (
            <Split>
              <Summary api={api} />
            </Split>
          )}
          {lying ? null : after}
        </View>
      </GameFrame>

      <Sheet
        open={ending}
        onClose={() => setEnding(false)}
        title={t('games.endTitle')}
        footer={
          <View style={{ gap: space[2] }}>
            <Button
              label={t('games.end')}
              variant="danger"
              full
              onPress={async () => {
                setEnding(false);
                await api.end(false);
              }}
              testID="confirm-end"
            />
            <Button label={t('games.keepPlaying')} variant="ghost" full onPress={() => setEnding(false)} />
          </View>
        }
      >
        <Text tone="muted">{t('games.endBody', { name: nameOf(api.partner) })}</Text>
      </Sheet>
    </Screen>
  );
}
