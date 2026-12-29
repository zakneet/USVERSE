import { Heart, PartyPopper, Shuffle, Sparkles } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Button, haptic, Surface, Tap, Text, Sticker } from '@/design/components';
import { useLying } from '@/design/page';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { isolate } from '@/i18n/format';
import { BINGO_SIZE, bingoCells, bingoLines, bingoMarks, MEMORY_FACES, memoryState, phaseOf, puzzleBoard, PUZZLE_SIZE, revealed } from '../logic';
import { bankSize, cardText, pool, type GameMove, type GameSession } from '../model';
import type { GameApi } from '../useGame';
import { Split, useBoardWidth } from './frame';
import { Answer, AnswerBox, nameOf, NextButton, PromptCard, RevealPair, Scores, TurnBanner, WaitingCard } from './kit';

/** Team games end for both as soon as either phone sees the win. */
export function useEndWhen(api: GameApi, won: boolean) {
  const sent = useRef(false);
  useEffect(() => {
    if (won && !sent.current && api.session?.status === 'active') {
      sent.current = true;
      haptic('success');
      void api.end(true);
    }
  }, [won, api]);
}

// ───────────────────────────────── memory match

export function MemoryMatchGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const flips = (api.moves as GameMove<{ card: number }>[]).filter((m) => m.slot === 'flip');
  const st = useMemo(() => memoryState(s.seed, flips, order), [s.seed, flips, order]);
  const w = useBoardWidth();
  const gap = space[2];
  const tile = Math.floor((w - gap * 3) / 4);
  const myTurn = st.turn === api.me.id;
  const [pending, setPending] = useState<number | null>(null);
  useEndWhen(api, st.done);
  useEffect(() => setPending(null), [flips.length]);
  return (
    <Split
      board={w}
      top={
        st.done ? (
          <Text variant="headline" align="center">
            {t('games.memory.allFound')}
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
          const ownerAccent = owner ? accents[(owner === api.me.id ? api.me.accent : api.partner?.accent) ?? 'lavender'] : null;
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
              accessibilityLabel={up ? MEMORY_FACES[f] : t('games.memory.card', { n: i + 1 })}
              testID={`memory-${i}`}
              style={{
                width: tile,
                height: tile,
                borderRadius: radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: up ? (ownerAccent?.soft ?? colors.surface) : accents.rose.base,
                borderWidth: 2,
                borderColor: ownerAccent?.base ?? (up ? colors.border : accents.rose.mid),
              }}
            >
              {up ? (
                <Animated.View entering={ZoomIn.springify().damping(14)}>
                  <Sticker emoji={MEMORY_FACES[f]} size={tile * 0.62} />
                </Animated.View>
              ) : (
                <Heart size={tile * 0.3} color="#fff" fill="rgba(255,255,255,0.35)" />
              )}
            </Tap>
          );
        })}
      </View>
    </Split>
  );
}

// ───────────────────────────────── puzzle partners

export function PuzzleGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const presses = (api.moves as GameMove<{ cell: number }>[]).filter((m) => m.slot === 'press');
  const { lit, solved } = useMemo(() => puzzleBoard(s.seed, presses), [s.seed, presses]);
  const w = useBoardWidth(380);
  const gap = space[2];
  const tile = Math.floor((w - gap * (PUZZLE_SIZE - 1)) / PUZZLE_SIZE);
  const mine = presses.filter((p) => p.player === api.me.id).length;
  useEndWhen(api, solved);
  return (
    <Split
      board={w}
      top={
        <Text tone="muted" align="center">
          {solved ? t('games.puzzle.solved', { count: presses.length }) : t('games.puzzle.goal')}
        </Text>
      }
      bottom={<Scores api={api} mine={mine} theirs={presses.length - mine} label={t('games.puzzle.taps')} />}
    >
      <View style={{ width: w, flexDirection: 'row', flexWrap: 'wrap', gap }} accessibilityLabel={t('games.puzzle.board', { lit: lit.filter(Boolean).length, total: lit.length })}>
        {lit.map((on, i) => (
          <Tap
            key={i}
            haptic="select"
            disabled={solved}
            dimWhenDisabled={false}
            onPress={() => void api.play('press', { cell: i })}
            accessibilityLabel={on ? t('games.puzzle.on') : t('games.puzzle.off')}
            testID={`puzzle-${i}`}
            style={{ width: tile, height: tile, borderRadius: tile / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? accents.rose.soft : colors.surfaceSunken }}
          >
            <Heart size={tile * 0.5} color={on ? accents.rose.base : colors.textSubtle} fill={on ? accents.rose.base : 'transparent'} />
          </Tap>
        ))}
      </View>
    </Split>
  );
}

// ───────────────────────────────── love bingo

export function BingoGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const cells = bingoCells(s.seed, bankSize(s, 'bingo'));
  const marks = (api.moves as GameMove<{ cell: number }>[]).filter((m) => m.slot === 'mark');
  const marked = bingoMarks(marks);
  const lines = bingoLines(marked);
  const inLine = new Set(lines.flat());
  const w = useBoardWidth(520);
  const lying = useLying();
  const gap = space[2];
  const tile = Math.floor((w - gap * (BINGO_SIZE - 1)) / BINGO_SIZE);
  const [busy, setBusy] = useState(false);
  const won = lines.length ? (
    <Animated.View entering={ZoomIn.springify()} style={{ alignSelf: 'stretch', gap: space[3] }}>
      <Surface tone="accent" style={{ alignItems: 'center', gap: space[2] }}>
        <PartyPopper size={28} color={accents.berry.base} />
        <Text variant="headline" align="center">
          {t('games.bingo.bingo', { count: lines.length })}
        </Text>
      </Surface>
      {s.status === 'active' ? (
        <Button
          label={t('games.bingo.celebrate')}
          icon={Sparkles}
          full
          loading={busy}
          onPress={async () => {
            setBusy(true);
            await api.end(true);
            setBusy(false);
          }}
        />
      ) : null}
    </Animated.View>
  ) : null;
  return (
    <Split
      board={w}
      top={
        <Text tone="muted" align="center">
          {t('games.bingo.how')}
        </Text>
      }
      bottom={won}
    >
      <View style={{ width: w, flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {cells.map((c, i) => {
          const text = cardText(t, s, 'bingo', c);
          // Small squares: a long word or a long sentence is written smaller rather than cut.
          const size = lying ? Math.min(13, (tile - 14) / (0.6 * Math.max(...text.split(/[\s-]+/).map((x) => x.length))), text.length > 26 ? 11 : 13) : undefined;
          return (
            <Tap
              key={i}
              haptic="select"
              disabled={s.status !== 'active'}
              dimWhenDisabled={false}
              onPress={() => void api.play('mark', { cell: i })}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: marked[i] }}
              testID={`bingo-${i}`}
              style={{
                width: tile,
                minHeight: tile,
                ...(lying ? { height: tile, overflow: 'hidden' } : null),
                borderRadius: radius.md,
                padding: lying ? 6 : space[2],
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: inLine.has(i) ? accents.berry.base : marked[i] ? accents.berry.soft : colors.surface,
                borderWidth: 1,
                borderColor: marked[i] ? accents.berry.mid : colors.border,
              }}
            >
              <Text variant="caption" align="center" color={inLine.has(i) ? '#fff' : undefined} numberOfLines={5} style={size ? { fontSize: size, lineHeight: size * 1.25 } : undefined}>
                {text}
              </Text>
            </Tap>
          );
        })}
      </View>
    </Split>
  );
}

// ───────────────────────────────── secret mission

export function SecretMissionGame({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const s = api.session!;
  const name = nameOf(api.partner);
  const me = api.me.id;
  const partnerId = api.partner?.id ?? '';
  const myMission = (api.moves as GameMove<{ card: number }>[]).find((m) => m.slot === `mission:${me}`);
  const theirMission = (api.moves as GameMove<{ card: number }>[]).find((m) => m.slot === `mission:${partnerId}`);
  const iDrew = api.answeredBy(`mission:${me}`, me, 0);
  const theyDrew = api.answeredBy(`mission:${partnerId}`, partnerId, 0);
  const iDid = api.answeredBy('done', me, 0);
  const theyDid = api.answeredBy('done', partnerId, 0);
  const [offer, setOffer] = useState(() => drawThree(s));
  const [busy, setBusy] = useState(false);

  if (s.status !== 'active') {
    const guesses = revealed<{ text: string }>(api.moves as never, 1, 'guess', me);
    return (
      <Split>
        <RevealPair
          api={api}
          mine={<Answer>{myMission ? cardText(t, s, 'mission', myMission.payload.card) : '—'}</Answer>}
          theirs={<Answer>{theirMission ? cardText(t, s, 'mission', theirMission.payload.card) : '—'}</Answer>}
        />
        {guesses ? (
          <Surface tone="alt" lift="flat" style={{ gap: space[2] }}>
            <Text variant="caption" tone="muted">
              {t('games.mission.yourGuess')}
            </Text>
            <Text variant="bodyStrong">{isolate(guesses.mine.text)}</Text>
            <Text variant="caption" tone="muted">
              {t('games.mission.theirGuess', { name })}
            </Text>
            <Text variant="bodyStrong">{isolate(guesses.theirs.text)}</Text>
          </Surface>
        ) : null}
      </Split>
    );
  }

  if (s.round === 0) {
    if (!iDrew) {
      return (
        <Split
          top={<PromptCard game={s.game} mood={s.mood} eyebrow={t('games.mission.pick')} text={t('games.mission.pickBody', { name })} />}
          bottom={<Button label={t('games.mission.others')} icon={Shuffle} variant="ghost" onPress={() => setOffer(drawThree(s))} />}
        >
          {offer.map((c) => (
            <Tap
              key={c}
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                await api.seal(`mission:${me}`, { card: c });
                setBusy(false);
              }}
              testID={`mission-${c}`}
              style={{ padding: space[4], borderRadius: radius.lg, backgroundColor: accents.sky.soft, borderWidth: 1, borderColor: accents.sky.mid }}
            >
              <Text variant="bodyStrong" color={accents.sky.ink}>
                {cardText(t, s, 'mission', c)}
              </Text>
            </Tap>
          ))}
        </Split>
      );
    }
    return (
      <Split top={<PromptCard game={s.game} mood={s.mood} eyebrow={t('games.mission.yours')} text={myMission ? cardText(t, s, 'mission', myMission.payload.card) : ''} />}>
        <Text variant="caption" tone="muted" align="center">
          {t('games.mission.secretNote', { name })}
        </Text>
        {!iDid ? (
          <Button label={t('games.mission.done')} full size="lg" loading={busy} onPress={() => api.play('done', {})} testID="mission-done" />
        ) : (
          <Animated.View entering={FadeIn}>
            <Text variant="bodyStrong" align="center">
              {t('games.mission.doneNote')}
            </Text>
          </Animated.View>
        )}
        <Surface tone="sunken" lift="flat">
          <Text tone="muted" align="center">
            {!theyDrew ? t('games.mission.theyChoose', { name }) : theyDid ? t('games.mission.theyDid', { name }) : t('games.mission.theyOnIt', { name })}
          </Text>
        </Surface>
        {iDid && theyDid ? <NextButton api={api} /> : null}
      </Split>
    );
  }

  const phase = phaseOf(s, api.answered, me, 'guess');
  return (
    <Split top={<PromptCard game={s.game} mood={s.mood} eyebrow={t('games.mission.guessEyebrow')} text={t('games.mission.guessAsk', { name })} />}>
      {phase === 'answer' ? (
        <AnswerBox label={t('games.mission.guessLabel')} placeholder={t('games.mission.guessPlaceholder')} maxLength={140} onSubmit={(text) => api.seal('guess', { text })} />
      ) : phase === 'waiting' ? (
        <WaitingCard api={api} />
      ) : (
        <Animated.View entering={FadeInDown} style={{ gap: space[3] }}>
          <Text variant="bodyStrong" align="center">
            {t('games.mission.bothGuessed')}
          </Text>
          <Button label={t('games.mission.reveal')} full size="lg" onPress={() => api.end(true)} testID="mission-reveal" />
        </Animated.View>
      )}
    </Split>
  );
}

/** Missions are drawn on the phone itself (not from the shared seed) so the partner cannot work them out. */
function drawThree(s: GameSession): number[] {
  const all = pool(s, 'mission');
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, 3);
}
