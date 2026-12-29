import { Image } from 'expo-image';
import { Check, Images, Lock, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut } from 'react-native-reanimated';
import { Avatar, Button, Sticker, Surface, Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { useMediaUri } from '@/features/places/media';
import { formatCalendarDate, formatMonth, isolate } from '@/i18n/format';
import { isRTL } from '@/i18n';
import { memoryState, phaseOf, revealed } from '../logic';
import { GAMES, type GameMove } from '../model';
import { rememberQuestions, rememberScores, sentenceRounds, sentenceScores, type RememberQuestion, type StoryOption } from '../story';
import type { GameApi } from '../useGame';
import { Split, useBoardWidth } from './frame';
import { nameOf, NextButton, Scores, TurnBanner, WaitingCard } from './kit';
import { useEndWhen } from './team';
import { Option } from './together';

/** Question and answer texts in the reader's language: months like "June 2024", days in full. */
function useStoryText() {
  const { t, i18n } = useTranslation();
  const option = (o: StoryOption) => (o.t === 'month' ? formatMonth(o.v, i18n.language) : isolate(o.v));
  const question = (q: RememberQuestion) =>
    t(`games.remember.q.${q.kind}`, { title: q.params.title ? isolate(q.params.title) : '', date: q.params.date ? formatCalendarDate(q.params.date, i18n.language) : '' });
  const day = (iso: string) => new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long' }).format(new Date(iso));
  // A sentence keeps its own direction, quote marks and ellipsis included, whatever the app's language.
  const ui = isRTL(i18n.language) ? 'rtl' : 'ltr';
  const quote = (body: string, open = false) => {
    const d = textDir(body);
    if (d === ui) return inDir(d, t(open ? 'games.sentence.quote' : 'games.sentence.whole', { text: body }));
    const [o, c] = d === 'rtl' ? ['«', '»'] : ['“', '”'];
    return inDir(d, `${o}${body}${open ? '…' : ''}${c}`);
  };
  const ending = (body: string) => inDir(textDir(body), t('games.sentence.ending', { text: body }));
  return { option, question, day, quote, ending };
}

const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHAR = /[A-Za-z\u00C0-\u024F\u0370-\u052F]/;
/** The direction of a text, from its first letter that has one. */
function textDir(text: string): 'rtl' | 'ltr' {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LTR_CHAR.test(ch)) return 'ltr';
  }
  return 'ltr';
}
const inDir = (d: 'rtl' | 'ltr', text: string) => `${d === 'rtl' ? '\u2067' : '\u2066'}${text}\u2069`;

/** The card a story round is about, with its sticker on top. */
function StoryCard({ game, eyebrow, emoji, text }: { game: keyof typeof GAMES; eyebrow: string; emoji: string; text: string }) {
  const { dark } = useTheme();
  const a = accents[GAMES[game].accent];
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} key={text}>
      <View style={{ borderRadius: radius.xl, padding: space[5], gap: space[3], backgroundColor: dark ? a.ink : a.soft, borderWidth: 1, borderColor: a.mid, alignItems: 'center' }}>
        <Sticker emoji={emoji} size={64} />
        <Text variant="overline" color={dark ? a.soft : a.ink} align="center">
          {eyebrow}
        </Text>
        <Text variant="headline" color={dark ? '#fff' : a.ink} align="center">
          {text}
        </Text>
      </View>
    </Animated.View>
  );
}

function Missing({ code }: { code: string }) {
  const { t } = useTranslation();
  return (
    <Surface tone="sunken" lift="flat">
      <Text tone="muted" align="center">
        {t(`errors.${code}`)}
      </Text>
    </Surface>
  );
}

// ───────────────────────────────── remember when…

export function RememberGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const questions = useMemo(() => rememberQuestions(s.story ?? {}, s.seed, s.rounds), [s.story, s.seed, s.rounds]);
  const q = questions[s.round];
  const text = useStoryText();
  const phase = phaseOf(s, api.answered, api.me.id);
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPick(null), [s.round]);
  if (!q) return <Missing code="not_enough_story" />;
  const moves = api.moves as GameMove<{ choice: number }>[];
  const p = phase === 'reveal' ? revealed<{ choice: number }>(moves, s.round, 'answer', api.me.id) : null;
  const score = rememberScores(moves, questions, api.me.id);
  const name = nameOf(api.partner);
  const badge = (who: 'me' | 'them') => {
    const prof = who === 'me' ? api.me : api.partner;
    return <Avatar key={who} spec={prof?.avatar} accent={prof?.accent} size={24} />;
  };
  const verdict = p ? (p.mine.choice === q.answer ? (p.theirs.choice === q.answer ? 'both' : 'youOnly') : p.theirs.choice === q.answer ? 'theyOnly' : 'neither') : null;
  return (
    <Split
      top={<StoryCard game={s.game} eyebrow={t('games.remember.eyebrow')} emoji={q.emoji} text={text.question(q)} />}
      bottom={
        p ? (
          <>
            <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.remember.scoreLabel')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {q.options.map((o, k) => (
        <Option
          key={`${s.round}-${k}`}
          game={s.game}
          label={text.option(o)}
          testID={`option-${k}`}
          selected={phase === 'answer' ? pick === k : false}
          onPress={phase === 'answer' ? () => setPick(k) : undefined}
          marks={
            p ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {p.mine.choice === k ? badge('me') : null}
                {p.theirs.choice === k ? badge('them') : null}
                {k === q.answer ? <Check size={20} color={colors.success} accessibilityLabel={t('games.trivia.right')} /> : null}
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
      ) : p ? (
        <Animated.View entering={FadeIn}>
          <Text variant="subhead" align="center" accessibilityLiveRegion="polite">
            {t(`games.remember.${verdict}`, { name })}
          </Text>
        </Animated.View>
      ) : null}
    </Split>
  );
}

export function RememberSummary({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const text = useStoryText();
  const questions = useMemo(() => rememberQuestions(s.story ?? {}, s.seed, s.rounds), [s.story, s.seed, s.rounds]);
  const moves = api.moves as GameMove<{ choice: number }>[];
  const score = rememberScores(moves, questions, api.me.id);
  const mark = (ok: boolean) => (ok ? <Check size={16} color={colors.success} /> : <X size={16} color={colors.textSubtle} />);
  return (
    <View style={{ gap: space[3] }}>
      <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.remember.scoreLabel')} />
      {Array.from({ length: s.round + 1 }, (_, r) => {
        const q = questions[r];
        const p = q ? revealed<{ choice: number }>(moves, r, 'answer', api.me.id) : null;
        if (!q || !p) return null;
        return (
          <Surface key={r} lift="flat" tone="alt" style={{ gap: 6 }}>
            <Text variant="caption" tone="muted">
              {text.question(q)}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Sticker emoji={q.emoji} size={26} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {text.option(q.options[q.answer])}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: space[4] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="caption" tone="subtle">
                  {t('games.you')}
                </Text>
                {mark(p.mine.choice === q.answer)}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="caption" tone="subtle">
                  {nameOf(api.partner)}
                </Text>
                {mark(p.theirs.choice === q.answer)}
              </View>
            </View>
          </Surface>
        );
      })}
    </View>
  );
}

// ───────────────────────────────── our photos, memory match

function PhotoFace({ path }: { path: string }) {
  const { colors } = useTheme();
  const { uri } = useMediaUri(path);
  return uri ? (
    <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} accessibilityIgnoresInvertColors />
  ) : (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceSunken }]} />
  );
}

export function PhotoMatchGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const photos = s.story?.photos ?? [];
  const flips = (api.moves as GameMove<{ card: number }>[]).filter((m) => m.slot === 'flip');
  const st = useMemo(() => memoryState(s.seed, flips, order, photos.length, 'photos'), [s.seed, flips, order, photos.length]);
  const w = useBoardWidth();
  const gap = space[2];
  const tile = Math.floor((w - gap * 3) / 4);
  const myTurn = st.turn === api.me.id;
  const [pending, setPending] = useState<number | null>(null);
  useEndWhen(api, photos.length > 0 && st.done);
  useEffect(() => setPending(null), [flips.length]);
  if (photos.length < 2) return <Missing code="not_enough_photos" />;
  return (
    <Split
      board={w}
      top={
        st.done ? (
          <Text variant="headline" align="center">
            {t('games.photos.allFound')}
          </Text>
        ) : (
          <TurnBanner api={api} player={st.turn} />
        )
      }
      bottom={<Scores api={api} mine={st.pairs[api.me.id] ?? 0} theirs={st.pairs[api.partner?.id ?? ''] ?? 0} label={t('games.memory.pairs')} />}
    >
      <View style={{ width: w, flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {st.faces.map((f, i) => {
          const up = st.open.includes(i) || !!st.matched[i] || pending === i;
          const owner = st.matched[i];
          const who = owner ? (owner === api.me.id ? api.me : api.partner) : null;
          const ownerAccent = who ? accents[who.accent ?? 'lavender'] : null;
          return (
            <Tap
              key={i}
              haptic="select"
              disabled={!myTurn || up || st.done || pending !== null}
              dimWhenDisabled={false}
              onPress={() => {
                setPending(i);
                void api.play('flip', { card: i });
              }}
              accessibilityLabel={up ? t('games.photos.photo', { n: f + 1 }) : t('games.memory.card', { n: i + 1 })}
              testID={`photo-${i}`}
              style={{ width: tile, height: tile, borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: ownerAccent?.base ?? (up ? colors.border : accents.peach.mid) }}
            >
              {/* The photo is loaded under its cover, so it shows at once when turned. */}
              <PhotoFace path={photos[f].path} />
              {!up ? (
                <Animated.View
                  entering={FadeIn.duration(160)}
                  exiting={FadeOut.duration(160)}
                  style={[StyleSheet.absoluteFill, { backgroundColor: accents.peach.base, alignItems: 'center', justifyContent: 'center' }]}
                >
                  <Images size={tile * 0.32} color="#fff" />
                </Animated.View>
              ) : null}
              {who ? (
                <View style={{ position: 'absolute', bottom: 3, end: 3 }}>
                  <Avatar spec={who.avatar} accent={who.accent} size={Math.max(18, Math.round(tile * 0.24))} />
                </View>
              ) : null}
            </Tap>
          );
        })}
      </View>
    </Split>
  );
}

// ───────────────────────────────── finish my sentence

export function SentenceGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const text = useStoryText();
  const rounds = useMemo(() => sentenceRounds(s.story ?? {}, s.seed, order, s.rounds), [s.story, s.seed, order, s.rounds]);
  const r = rounds[s.round];
  const [pick, setPick] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPick(null), [s.round]);
  if (!r) return <Missing code="not_enough_letters" />;
  const moves = api.moves as GameMove<{ choice: number }>[];
  const guess = moves.find((m) => m.round === s.round && m.slot === 'guess' && m.player === r.guesser);
  const iGuess = r.guesser === api.me.id;
  const name = nameOf(api.partner);
  const score = sentenceScores(moves, rounds, api.me.id);
  const guesser = iGuess ? api.me : api.partner;
  const right = guess ? guess.payload.choice === r.answer : false;
  return (
    <Split
      top={
        <>
          <TurnBanner api={api} player={r.guesser} />
          <StoryCard game={s.game} eyebrow={iGuess ? t('games.sentence.fromThem', { name }) : t('games.sentence.fromYou')} emoji="💌" text={text.quote(r.start, true)} />
          <Text variant="caption" tone="muted" align="center">
            {iGuess ? t('games.sentence.pickEnding', { name }) : t('games.sentence.theyPick', { name })}
          </Text>
        </>
      }
      bottom={
        guess ? (
          <>
            <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.sentence.scoreLabel')} />
            <NextButton api={api} />
          </>
        ) : null
      }
    >
      {r.options.map((o, k) => (
        <Option
          key={`${s.round}-${k}`}
          game={s.game}
          label={text.ending(o)}
          testID={`option-${k}`}
          selected={!guess && iGuess ? pick === k : false}
          onPress={!guess && iGuess ? () => setPick(k) : undefined}
          marks={
            guess || !iGuess ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                {guess && guess.payload.choice === k ? <Avatar spec={guesser?.avatar} accent={guesser?.accent} size={24} /> : null}
                {k === r.answer ? <Check size={20} color={colors.success} accessibilityLabel={t('games.sentence.theEnding')} /> : null}
              </View>
            ) : null
          }
        />
      ))}
      {!guess ? (
        iGuess ? (
          <Button
            label={t('games.lockIn')}
            icon={Lock}
            full
            disabled={pick === null}
            loading={busy}
            testID="game-submit"
            onPress={async () => {
              setBusy(true);
              await api.play('guess', { choice: pick });
              setBusy(false);
            }}
          />
        ) : (
          <WaitingCard api={api} body={null} />
        )
      ) : (
        <Animated.View entering={FadeInDown.springify().damping(16)}>
          <Surface tone="accent" style={{ gap: space[2] }}>
            <Text variant="subhead" align="center" accessibilityLiveRegion="polite">
              {right ? (iGuess ? t('games.sentence.youKnew') : t('games.sentence.theyKnew', { name })) : t('games.sentence.notQuite')}
            </Text>
            <Text variant="quote" align="center">
              {text.quote(`${r.start} ${r.options[r.answer]}`)}
            </Text>
            <Text variant="caption" tone="muted" align="center">
              {r.author === api.me.id ? t('games.sentence.youWrote', { date: text.day(r.at) }) : t('games.sentence.theyWrote', { name, date: text.day(r.at) })}
            </Text>
          </Surface>
        </Animated.View>
      )}
    </Split>
  );
}

export function SentenceSummary({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const text = useStoryText();
  const rounds = useMemo(() => sentenceRounds(s.story ?? {}, s.seed, order, s.rounds), [s.story, s.seed, order, s.rounds]);
  const moves = api.moves as GameMove<{ choice: number }>[];
  const score = sentenceScores(moves, rounds, api.me.id);
  const name = nameOf(api.partner);
  return (
    <View style={{ gap: space[3] }}>
      <Scores api={api} mine={score.mine} theirs={score.theirs} label={t('games.sentence.scoreLabel')} />
      {Array.from({ length: s.round + 1 }, (_, i) => {
        const r = rounds[i];
        const g = r ? moves.find((m) => m.round === i && m.slot === 'guess' && m.player === r.guesser) : null;
        if (!r || !g) return null;
        return (
          <Surface key={i} lift="flat" tone="alt" style={{ gap: 6 }}>
            <Text variant="quote">{text.quote(`${r.start} ${r.options[r.answer]}`)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {r.author === api.me.id ? t('games.sentence.youWrote', { date: text.day(r.at) }) : t('games.sentence.theyWrote', { name, date: text.day(r.at) })}
              </Text>
              {g.payload.choice === r.answer ? <Check size={16} color={colors.success} accessibilityLabel={t('games.trivia.right')} /> : <X size={16} color={colors.textSubtle} />}
            </View>
          </Surface>
        );
      })}
    </View>
  );
}
