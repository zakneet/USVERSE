import { Check, Lock, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Avatar, Button, Tap, Text } from '@/design/components';
import { useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { choiceScores, phaseOf, revealed, sameAnswer, syncCount, triviaOptions, triviaScores, type ChoiceAnswer } from '../logic';
import { card, cardText, GAMES, type GameId } from '../model';
import type { GameApi } from '../useGame';
import { Split } from './frame';
import { Answer, AnswerBox, nameOf, NextButton, PromptCard, RevealPair, Scores, WaitingCard } from './kit';

export function Option({ label, selected, onPress, game, testID, marks }: { label: string; selected?: boolean; onPress?: () => void; game: GameId; testID?: string; marks?: React.ReactNode }) {
  const { colors } = useTheme();
  const lying = useLying();
  const a = accents[GAMES[game].accent];
  return (
    <Tap
      onPress={onPress}
      disabled={!onPress}
      dimWhenDisabled={false}
      haptic="select"
      accessibilityRole="radio"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      testID={testID}
      style={{
        minHeight: lying ? 52 : 64,
        borderRadius: radius.lg,
        paddingHorizontal: space[4],
        paddingVertical: lying ? space[2] : space[3],
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[3],
        backgroundColor: selected ? a.base : colors.surface,
        borderWidth: 1.5,
        borderColor: selected ? a.base : colors.border,
      }}
    >
      <Text variant="bodyStrong" style={{ flex: 1 }} color={selected ? '#fff' : undefined}>
        {label}
      </Text>
      {marks}
    </Tap>
  );
}

// ───────────────────────────────── this or that · would you rather

export function ChoiceGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const bank = s.game === 'this-or-that' ? 'tot' : 'wyr';
  const c = card(s, bank);
  const opts = [cardText(t, s, bank, c, 'a'), cardText(t, s, bank, c, 'b')];
  const phase = phaseOf(s, api.answered, api.me.id);
  const [mine, setMine] = useState<0 | 1 | null>(null);
  const [guess, setGuess] = useState<0 | 1 | null>(null);
  const [busy, setBusy] = useState(false);
  const name = nameOf(api.partner);
  const p = phase === 'reveal' ? revealed<ChoiceAnswer>(api.moves as never, s.round, 'answer', api.me.id) : null;
  const score = choiceScores(api.moves as never, s.round + 1, api.me.id);

  return (
    <Split
      top={
        <PromptCard
          game={s.game}
          mood={s.mood}
          eyebrow={t(`games.g.${s.game}.ask`)}
          text={phase === 'answer' ? (mine === null ? t('games.choice.yours') : t('games.choice.guess', { name })) : undefined}
        />
      }
      bottom={
        p ? (
          <>
            <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.choice.scoreLabel')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {phase === 'answer' ? (
        <>
          {opts.map((o, i) => (
            <Option
              key={i}
              game={s.game}
              label={o}
              testID={`option-${i}`}
              selected={mine === null ? false : guess === i}
              onPress={() => (mine === null ? setMine(i as 0 | 1) : setGuess(i as 0 | 1))}
            />
          ))}
          {mine !== null ? (
            <Animated.View entering={FadeInDown} style={{ gap: space[2] }}>
              <Text variant="caption" tone="muted">
                {t('games.choice.youPicked', { what: opts[mine] })}
              </Text>
              <View style={{ flexDirection: 'row', gap: space[2] }}>
                <Button
                  label={t('common.back')}
                  variant="ghost"
                  onPress={() => {
                    setMine(null);
                    setGuess(null);
                  }}
                />
                <Button
                  label={t('games.lockIn')}
                  icon={Lock}
                  style={{ flex: 1 }}
                  disabled={guess === null}
                  loading={busy}
                  testID="game-submit"
                  onPress={async () => {
                    setBusy(true);
                    await api.seal('answer', { mine, guess });
                    setBusy(false);
                  }}
                />
              </View>
            </Animated.View>
          ) : null}
        </>
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : p ? (
        <>
          <RevealPair
            api={api}
            mine={<Answer>{opts[p.mine.mine]}</Answer>}
            theirs={<Answer>{opts[p.theirs.mine]}</Answer>}
            note={p.mine.mine === p.theirs.mine ? t('games.choice.same') : t('games.choice.differ')}
          />
          <GuessLine ok={p.mine.guess === p.theirs.mine} text={p.mine.guess === p.theirs.mine ? t('games.choice.youKnew', { name }) : t('games.choice.youMissed', { name })} />
          <GuessLine ok={p.theirs.guess === p.mine.mine} text={p.theirs.guess === p.mine.mine ? t('games.choice.theyKnew', { name }) : t('games.choice.theyMissed', { name })} />
        </>
      ) : null}
    </Split>
  );
}

function GuessLine({ ok, text }: { ok: boolean; text: string }) {
  const { colors } = useTheme();
  const Icon = ok ? Check : X;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <Icon size={18} color={ok ? colors.success : colors.textSubtle} />
      <Text tone={ok ? 'default' : 'muted'}>{text}</Text>
    </View>
  );
}

// ───────────────────────────────── mind reader · future predictions

export function WordsGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const mind = s.game === 'mind-reader';
  const bank = mind ? 'mind' : 'future';
  const c = card(s, bank);
  const phase = phaseOf(s, api.answered, api.me.id);
  const p = phase === 'reveal' ? revealed<{ text: string }>(api.moves as never, s.round, 'answer', api.me.id) : null;
  const match = p ? sameAnswer(p.mine.text, p.theirs.text) : false;
  return (
    <Split
      top={<PromptCard game={s.game} mood={s.mood} eyebrow={t(`games.g.${s.game}.ask`)} text={cardText(t, s, bank, c)} />}
      bottom={
        p ? (
          <>
            {mind ? <Scores api={api} mine={syncCount(api.moves as never, s.round + 1, api.me.id)} label={t('games.words.syncLabel')} /> : null}
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {phase === 'answer' ? (
        <AnswerBox
          label={mind ? t('games.words.label') : t('games.future.label')}
          placeholder={mind ? t('games.words.placeholder') : t('games.future.placeholder')}
          maxLength={mind ? 40 : 160}
          multiline={!mind}
          onSubmit={(text) => api.seal('answer', { text })}
        />
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : p ? (
        <RevealPair api={api} mine={<Answer>{p.mine.text}</Answer>} theirs={<Answer>{p.theirs.text}</Answer>} match={mind ? match : undefined} note={mind ? undefined : t('games.future.kept')} />
      ) : null}
    </Split>
  );
}

// ───────────────────────────────── couple trivia

export function TriviaGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const q = card(s, 'trivia');
  const order = triviaOptions(s.seed, q);
  const phase = phaseOf(s, api.answered, api.me.id);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const p = phase === 'reveal' ? revealed<{ choice: number }>(api.moves as never, s.round, 'answer', api.me.id) : null;
  const score = triviaScores(api.moves as never, s.round + 1, api.me.id);
  const badge = (who: 'me' | 'them') => {
    const prof = who === 'me' ? api.me : api.partner;
    return <Avatar key={who} spec={prof?.avatar} accent={prof?.accent} size={24} />;
  };
  return (
    <Split
      top={<PromptCard game={s.game} mood={s.mood} eyebrow={t('games.trivia.eyebrow')} text={cardText(t, s, 'trivia', q, 'q')} />}
      bottom={
        p ? (
          <>
            <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.trivia.scoreLabel')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {order.map((k) => (
        <Option
          key={k}
          game={s.game}
          label={cardText(t, s, 'trivia', q, `a${k}`)}
          testID={`option-${k}`}
          selected={phase === 'answer' ? pick === k : false}
          onPress={phase === 'answer' ? () => setPick(k) : undefined}
          marks={
            p ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {p.mine.choice === k ? badge('me') : null}
                {p.theirs.choice === k ? badge('them') : null}
                {k === 0 ? <Check size={20} color={colors.success} accessibilityLabel={t('games.trivia.right')} /> : null}
              </View>
            ) : null
          }
        />
      ))}
      {phase === 'answer' ? (
        <Button
          label={t('games.lockIn')}
          icon={Lock}
          full
          disabled={pick === null}
          loading={busy}
          testID="game-submit"
          onPress={async () => {
            setBusy(true);
            await api.seal('answer', { choice: pick });
            setBusy(false);
          }}
        />
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : null}
    </Split>
  );
}
