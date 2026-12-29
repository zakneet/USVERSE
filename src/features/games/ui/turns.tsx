import { Check, Feather, Lock, ThumbsDown, ThumbsUp } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Button, Chip, Field, Surface, Tap, Text, Sticker } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { isolate } from '@/i18n/format';
import { judgedPoints, latest, phaseOf, revealed, sameAnswer, storyTurn, twoTruthsPoints } from '../logic';
import { card, cardText, turnOf, type GameMove } from '../model';
import type { GameApi } from '../useGame';
import { Split } from './frame';
import { Answer, AnswerBox, nameOf, NextButton, PromptCard, RevealPair, Scores, TurnBanner, WaitingCard } from './kit';

const REACTIONS = ['❤️', '😂', '🥹', '🔥', '👏'] as const;

function JudgeButtons({ onJudge }: { onJudge: (ok: boolean) => Promise<unknown> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const go = async (ok: boolean) => {
    setBusy(true);
    await onJudge(ok);
    setBusy(false);
  };
  return (
    <View style={{ flexDirection: 'row', gap: space[2] }}>
      <Button label={t('games.judge.no')} icon={ThumbsDown} variant="secondary" style={{ flex: 1 }} disabled={busy} onPress={() => go(false)} testID="judge-no" />
      <Button label={t('games.judge.yes')} icon={ThumbsUp} style={{ flex: 1 }} disabled={busy} onPress={() => go(true)} testID="judge-yes" />
    </View>
  );
}

function Verdict({ ok }: { ok: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Animated.View entering={ZoomIn.springify()}>
      <Text variant="subhead" align="center" color={ok ? colors.love : colors.textMuted}>
        {ok ? t('games.judge.gotIt') : t('games.judge.notThisTime')}
      </Text>
    </Animated.View>
  );
}

// ───────────────────────────────── who knows who

export function WhoKnowsGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const order = api.order!;
  const subject = turnOf(order, s.round);
  const iAmSubject = subject === api.me.id;
  const name = nameOf(api.partner);
  const c = card(s, 'who');
  const phase = phaseOf(s, api.answered, api.me.id);
  const p = phase === 'reveal' ? revealed<{ text: string }>(api.moves as never, s.round, 'answer', api.me.id) : null;
  const judge = latest<{ ok: boolean }>(api.moves as never, s.round, 'judge');
  const pts = judgedPoints(api.moves as never, order, s.round + 1, (r) => turnOf(order, r + 1));
  return (
    <Split
      top={<PromptCard game={s.game} eyebrow={iAmSubject ? t('games.who.aboutYou') : t('games.who.aboutThem', { name })} text={cardText(t, s, 'who', c)} />}
      bottom={
        p && judge ? (
          <>
            <Scores api={api} mine={pts[api.me.id] ?? 0} theirs={pts[api.partner?.id ?? ''] ?? 0} label={t('games.who.scoreLabel')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {phase === 'answer' ? (
        <AnswerBox
          label={iAmSubject ? t('games.who.yourTruth') : t('games.who.yourGuess', { name })}
          placeholder={t('games.words.placeholder')}
          maxLength={60}
          onSubmit={(text) => api.seal('answer', { text })}
        />
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : p ? (
        <>
          <RevealPair api={api} mine={<Answer>{p.mine.text}</Answer>} theirs={<Answer>{p.theirs.text}</Answer>} />
          {judge ? (
            <Verdict ok={judge.payload.ok} />
          ) : iAmSubject ? (
            <View style={{ gap: space[2] }}>
              <Text variant="bodyStrong" align="center">
                {t('games.who.judgeAsk', { name })}
              </Text>
              {sameAnswer(p.mine.text, p.theirs.text) ? (
                <Text variant="caption" tone="muted" align="center">
                  {t('games.who.looksSame')}
                </Text>
              ) : null}
              <JudgeButtons onJudge={(ok) => api.play('judge', { ok })} />
            </View>
          ) : (
            <Text tone="muted" align="center">
              {t('games.who.waitJudge', { name })}
            </Text>
          )}
        </>
      ) : null}
    </Split>
  );
}

// ───────────────────────────────── truth or dare

export function TruthOrDareGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const active = turnOf(order, s.round);
  const mine = active === api.me.id;
  const name = nameOf(api.partner);
  const choice = latest<{ kind: 'truth' | 'dare' }>(api.moves as never, s.round, 'choice', active);
  const done = latest<{ passed?: boolean; text?: string }>(api.moves as never, s.round, 'done', active);
  const reactions = (api.moves as GameMove<{ emoji: string }>[]).filter((m) => m.round === s.round && m.slot === 'react');
  const kind = choice?.payload.kind;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <Split
      top={
        <>
          <TurnBanner api={api} player={active} />
          {kind ? <PromptCard game={s.game} eyebrow={t(`games.tod.${kind}`)} text={cardText(t, s, kind, card(s, kind))} /> : null}
        </>
      }
      bottom={done ? <NextButton api={api} /> : null}
    >
      {!kind ? (
        mine ? (
          <View style={{ flexDirection: 'row', gap: space[3] }}>
            {(['truth', 'dare'] as const).map((k) => (
              <Tap
                key={k}
                onPress={() => act(() => api.play('choice', { kind: k }))}
                disabled={busy}
                accessibilityLabel={t(`games.tod.${k}`)}
                testID={`tod-${k}`}
                style={{ flex: 1, height: 150, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', backgroundColor: k === 'truth' ? accents.sky.soft : accents.berry.soft }}
              >
                <Text variant="headline" color={k === 'truth' ? accents.sky.ink : accents.berry.ink}>
                  {t(`games.tod.${k}`)}
                </Text>
              </Tap>
            ))}
          </View>
        ) : (
          <Surface tone="sunken" lift="flat">
            <Text align="center" tone="muted">
              {t('games.tod.choosing', { name })}
            </Text>
          </Surface>
        )
      ) : (
        <>
          {!done ? (
            mine ? (
              <View style={{ gap: space[3] }}>
                {kind === 'truth' ? <Field label={t('games.tod.answerLabel')} value={text} onChangeText={setText} placeholder={t('games.tod.answerPlaceholder')} maxLength={240} multiline /> : null}
                <Button
                  label={kind === 'truth' ? t('games.tod.answered') : t('games.tod.didIt')}
                  icon={Check}
                  full
                  loading={busy}
                  onPress={() => act(() => api.play('done', text.trim() ? { text: text.trim() } : {}))}
                  testID="tod-done"
                />
                <Button label={t('games.tod.pass')} variant="ghost" full disabled={busy} onPress={() => act(() => api.play('done', { passed: true }))} />
                <Text variant="caption" tone="subtle" align="center">
                  {t('games.tod.passNote')}
                </Text>
              </View>
            ) : (
              <Text tone="muted" align="center">
                {kind === 'truth' ? t('games.tod.answering', { name }) : t('games.tod.daring', { name })}
              </Text>
            )
          ) : (
            <Animated.View entering={FadeInDown} style={{ gap: space[3] }}>
              {done.payload.text ? (
                <Surface>
                  <Text variant="quote">{isolate(done.payload.text)}</Text>
                </Surface>
              ) : null}
              <Text variant="bodyStrong" align="center" color={done.payload.passed ? colors.textMuted : colors.love}>
                {done.payload.passed ? t('games.tod.passed', { name: mine ? t('games.you') : name }) : t('games.tod.doneNote')}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space[2] }}>
                {REACTIONS.map((e) => (
                  <Tap key={e} onPress={() => api.play('react', { emoji: e })} accessibilityLabel={e} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                    <Sticker emoji={e} size={34} />
                  </Tap>
                ))}
              </View>
              {reactions.length ? (
                <Animated.View entering={FadeIn} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
                  {reactions.slice(-12).map((r) => (
                    <Animated.View key={r.id} entering={ZoomIn.springify()}>
                      <Sticker emoji={r.payload.emoji} size={30} />
                    </Animated.View>
                  ))}
                </Animated.View>
              ) : null}
            </Animated.View>
          )}
        </>
      )}
    </Split>
  );
}

// ───────────────────────────────── two truths and a lie

export function TwoTruthsGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const teller = turnOf(order, s.round);
  const iTell = teller === api.me.id;
  const name = nameOf(api.partner);
  const statements = latest<{ items: string[] }>(api.moves as never, s.round, 'statements', teller);
  const phase = phaseOf(s, api.answered, api.me.id, 'lie');
  const p = phase === 'reveal' ? revealed<{ index: number }>(api.moves as never, s.round, 'lie', api.me.id) : null;
  const [items, setItems] = useState(['', '', '']);
  const [lie, setLie] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const pts = twoTruthsPoints(api.moves as never, order, s.round + 1);
  const lieIndex = p ? (iTell ? p.mine.index : p.theirs.index) : null;
  const guessIndex = p ? (iTell ? p.theirs.index : p.mine.index) : null;

  if (!statements) {
    if (!iTell) {
      return (
        <Split top={<TurnBanner api={api} player={teller} />}>
          <WaitingCard api={api} />
        </Split>
      );
    }
    return (
      <Split
        top={<PromptCard game={s.game} eyebrow={t('games.two.yourTurn')} text={t('games.two.write')} />}
        bottom={
          <Button
            label={t('games.lockIn')}
            icon={Lock}
            full
            disabled={lie === null || items.some((x) => !x.trim())}
            loading={busy}
            testID="game-submit"
            onPress={async () => {
              setBusy(true);
              // the lie is sealed first, so it is never visible before the statements
              if (await api.seal('lie', { index: lie })) await api.play('statements', { items: items.map((x) => x.trim()) });
              setBusy(false);
            }}
          />
        }
      >
        {items.map((v, i) => (
          <View key={i} style={{ gap: space[2] }}>
            <Field label={t('games.two.statement', { n: i + 1 })} value={v} maxLength={140} onChangeText={(x) => setItems(items.map((o, j) => (j === i ? x : o)))} testID={`two-${i}`} />
            <Chip label={t('games.two.thisIsTheLie')} selected={lie === i} onPress={() => setLie(i)} />
          </View>
        ))}
      </Split>
    );
  }

  return (
    <Split
      top={
        <>
          <TurnBanner api={api} player={teller} />
          <Text variant="label" tone="muted">
            {iTell ? t('games.two.yours') : t('games.two.spot', { name })}
          </Text>
        </>
      }
      bottom={
        p ? (
          <>
            <Scores api={api} mine={pts[api.me.id] ?? 0} theirs={pts[api.partner?.id ?? ''] ?? 0} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {statements.payload.items.map((it, i) => {
        const chosen = phase === 'answer' && !iTell ? lie === i : false;
        const isLie = lieIndex === i;
        const guessed = guessIndex === i;
        return (
          <Tap
            key={i}
            disabled={iTell || phase !== 'answer'}
            dimWhenDisabled={false}
            onPress={() => setLie(i)}
            accessibilityRole="radio"
            accessibilityState={{ selected: chosen }}
            testID={`statement-${i}`}
            style={{
              padding: space[4],
              borderRadius: radius.lg,
              borderWidth: 1.5,
              borderColor: chosen || isLie ? colors.love : colors.border,
              backgroundColor: isLie ? accents.rose.soft : colors.surface,
              gap: 4,
            }}
          >
            <Text variant="bodyStrong">{isolate(it)}</Text>
            {p && (isLie || guessed) ? (
              <Text variant="caption" tone={isLie ? 'love' : 'muted'}>
                {[isLie ? t('games.two.theLie') : null, guessed ? t('games.two.guessed', { name: iTell ? name : t('games.you') }) : null].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
          </Tap>
        );
      })}
      {phase === 'answer' && !iTell ? (
        <Button
          label={t('games.lockIn')}
          icon={Lock}
          full
          disabled={lie === null}
          loading={busy}
          testID="game-submit"
          onPress={async () => {
            setBusy(true);
            await api.seal('lie', { index: lie });
            setBusy(false);
          }}
        />
      ) : null}
      {!p && (iTell || phase === 'waiting') ? <WaitingCard api={api} /> : null}
      {p ? <Verdict ok={lieIndex === guessIndex} /> : null}
    </Split>
  );
}

// ───────────────────────────────── emoji detective

const EMOJI_PAD = [
  '❤️',
  '😍',
  '😂',
  '😴',
  '🥳',
  '🏖️',
  '🌧️',
  '☀️',
  '🌙',
  '⭐',
  '🍕',
  '🍣',
  '☕',
  '🍷',
  '🎬',
  '🎵',
  '📚',
  '✈️',
  '🚗',
  '🚲',
  '🏠',
  '🌳',
  '🌊',
  '⛰️',
  '🐶',
  '🐱',
  '👶',
  '💍',
  '🎂',
  '🎁',
  '💃',
  '🧘',
  '🛒',
  '🍳',
  '💤',
  '📸',
];
const isEmojiOnly = (s: string) => /^[\p{Extended_Pictographic}\p{Emoji_Component}‍️\s]+$/u.test(s);

export function EmojiDetectiveGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const order = api.order!;
  const giver = turnOf(order, s.round);
  const iGive = giver === api.me.id;
  const name = nameOf(api.partner);
  const c = card(s, 'emoji');
  const secret = cardText(t, s, 'emoji', c);
  const clue = latest<{ emojis: string }>(api.moves as never, s.round, 'clue', giver);
  const guess = latest<{ text: string }>(api.moves as never, s.round, 'guess');
  const judge = latest<{ ok: boolean }>(api.moves as never, s.round, 'judge');
  const [emojis, setEmojis] = useState('');
  const [busy, setBusy] = useState(false);
  const pts = judgedPoints(api.moves as never, order, s.round + 1, (r) => turnOf(order, r + 1));
  const team = (pts[order[0]] ?? 0) + (pts[order[1]] ?? 0);

  return (
    <Split
      top={
        <>
          <TurnBanner api={api} player={giver} />
          {iGive || judge ? <PromptCard game={s.game} eyebrow={iGive ? t('games.emoji.secret') : t('games.emoji.itWas')} text={secret} /> : null}
        </>
      }
      bottom={
        judge ? (
          <>
            <Scores api={api} mine={team} label={t('games.emoji.teamScore')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {!clue ? (
        iGive ? (
          <View style={{ gap: space[3] }}>
            <Surface tone="sunken" lift="flat" style={{ minHeight: 64, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="headline" accessibilityLabel={t('games.emoji.yourClue')}>
                {emojis || ' '}
              </Text>
            </Surface>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: 'center' }}>
              {EMOJI_PAD.map((e) => (
                <Tap
                  key={e}
                  onPress={() => setEmojis((v) => (Array.from(v).length < 12 ? v + e : v))}
                  accessibilityLabel={e}
                  style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text variant="subhead">{e}</Text>
                </Tap>
              ))}
            </View>
            <Field label={t('games.emoji.keyboard')} value={emojis} onChangeText={(v) => (v === '' || isEmojiOnly(v)) && setEmojis(v)} maxLength={40} />
            <View style={{ flexDirection: 'row', gap: space[2] }}>
              <Button label={t('games.emoji.clear')} variant="ghost" onPress={() => setEmojis('')} />
              <Button
                label={t('games.send')}
                style={{ flex: 1 }}
                disabled={!emojis.trim()}
                loading={busy}
                testID="game-submit"
                onPress={async () => {
                  setBusy(true);
                  await api.play('clue', { emojis: emojis.trim() });
                  setBusy(false);
                }}
              />
            </View>
          </View>
        ) : (
          <WaitingCard api={api} />
        )
      ) : (
        <>
          <Surface style={{ alignItems: 'center', gap: space[2] }}>
            <Text variant="label" tone="muted">
              {iGive ? t('games.emoji.yourClue') : t('games.emoji.theirClue', { name })}
            </Text>
            <Text variant="hero">{clue.payload.emojis}</Text>
          </Surface>
          {!guess ? (
            iGive ? (
              <Text tone="muted" align="center">
                {t('games.emoji.guessing', { name })}
              </Text>
            ) : (
              <AnswerBox label={t('games.emoji.guessLabel')} placeholder={t('games.emoji.guessPlaceholder')} sealed={false} onSubmit={(text) => api.play('guess', { text })} />
            )
          ) : (
            <View style={{ gap: space[3] }}>
              <Text variant="subhead" align="center">
                “{isolate(guess.payload.text)}”
              </Text>
              {judge ? (
                <Verdict ok={judge.payload.ok} />
              ) : iGive ? (
                <>
                  {sameAnswer(guess.payload.text, secret) ? (
                    <Text variant="caption" tone="muted" align="center">
                      {t('games.who.looksSame')}
                    </Text>
                  ) : null}
                  <JudgeButtons onJudge={(ok) => api.play('judge', { ok })} />
                </>
              ) : (
                <Text tone="muted" align="center">
                  {t('games.who.waitJudge', { name })}
                </Text>
              )}
            </View>
          )}
        </>
      )}
    </Split>
  );
}

// ───────────────────────────────── story together

export function StoryGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const order = api.order!;
  const lines = (api.moves as GameMove<{ text: string }>[]).filter((m) => m.slot === 'line');
  const turn = storyTurn(lines, order);
  const mine = turn === api.me.id;
  const done = lines.length >= s.rounds || s.status !== 'active';
  const starter = cardText(t, s, 'story', card(s, 'story', 0));
  const [busy, setBusy] = useState(false);
  const color = (player: string) => accents[(player === api.me.id ? api.me.accent : api.partner?.accent) ?? 'lavender'].ink;
  return (
    <Split
      top={
        <Surface tone="paper" style={{ gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Feather size={16} color={accents.lavender.ink} />
            <Text variant="overline" tone="muted">
              {t('games.story.ours')}
            </Text>
          </View>
          <Text variant="quote">
            {starter}{' '}
            {lines.map((l) => (
              <Text key={l.id} variant="quote" color={color(l.player)}>
                {isolate(l.payload.text)}{' '}
              </Text>
            ))}
          </Text>
          <Text variant="caption" tone="subtle">
            {t('games.story.progress', { n: lines.length, total: s.rounds })}
          </Text>
        </Surface>
      }
    >
      {done ? (
        s.status === 'active' ? (
          <Button
            label={t('games.story.finish')}
            full
            size="lg"
            loading={busy}
            onPress={async () => {
              setBusy(true);
              await api.end(true);
              setBusy(false);
            }}
          />
        ) : null
      ) : (
        <>
          <TurnBanner api={api} player={turn} />
          {mine ? (
            <AnswerBox label={t('games.story.nextLine')} placeholder={t('games.story.placeholder')} maxLength={220} multiline sealed={false} onSubmit={(text) => api.play('line', { text })} />
          ) : (
            <WaitingCard api={api} />
          )}
          {lines.length >= 4 ? <Button label={t('games.story.endHere')} variant="ghost" onPress={() => api.end(true)} /> : null}
        </>
      )}
    </Split>
  );
}
