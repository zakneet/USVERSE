import { Check, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Surface, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { isolate } from '@/i18n/format';
import { choiceScores, judgedPoints, latest, revealed, sameAnswer, syncCount, triviaScores, twoTruthsPoints, type ChoiceAnswer, type Doodle } from '../logic';
import { card, cardText, turnOf, type GameMove } from '../model';
import type { GameApi } from '../useGame';
import { DoodleView } from './doodle';
import { nameOf, Scores } from './kit';
import { RememberSummary, SentenceSummary } from './story';

/** Every round of a finished game, kept for both of you to look back on. */
export function Summary({ api }: { api: GameApi }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const s = api.session!;
  const order = api.order!;
  const me = api.me.id;
  const partner = api.partner?.id ?? '';
  const name = nameOf(api.partner);
  const moves = api.moves as GameMove[];
  const played = Array.from({ length: s.round + 1 }, (_, r) => r);

  const row = (key: number, title: string, mine: string, theirs: string, ok?: boolean) => (
    <Surface key={key} lift="flat" tone="alt" style={{ gap: 6 }}>
      <Text variant="caption" tone="muted">
        {title}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="subtle">
            {t('games.you')}
          </Text>
          <Text variant="bodyStrong">{mine ? isolate(mine) : '—'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="subtle">
            {name}
          </Text>
          <Text variant="bodyStrong">{theirs ? isolate(theirs) : '—'}</Text>
        </View>
        {ok !== undefined ? ok ? <Check size={18} color={colors.success} /> : <X size={18} color={colors.textSubtle} /> : null}
      </View>
    </Surface>
  );

  switch (s.game) {
    case 'this-or-that':
    case 'would-you-rather': {
      const bank = s.game === 'this-or-that' ? 'tot' : 'wyr';
      const sc = choiceScores(moves as GameMove<ChoiceAnswer>[], s.rounds, me);
      return (
        <View style={{ gap: space[3] }}>
          <Scores api={api} mine={sc.mine} theirs={sc.theirs} label={t('games.choice.scoreLabel')} />
          <Text variant="caption" tone="muted" align="center">
            {t('games.choice.sameCount', { count: sc.same })}
          </Text>
          {played.map((r) => {
            const p = revealed<ChoiceAnswer>(moves as GameMove<ChoiceAnswer>[], r, 'answer', me);
            if (!p) return null;
            const c = card(s, bank, r);
            const o = [cardText(t, s, bank, c, 'a'), cardText(t, s, bank, c, 'b')];
            return row(r, `${o[0]} · ${o[1]}`, o[p.mine.mine], o[p.theirs.mine], p.mine.mine === p.theirs.mine);
          })}
        </View>
      );
    }
    case 'mind-reader':
    case 'future-predictions': {
      const bank = s.game === 'mind-reader' ? 'mind' : 'future';
      return (
        <View style={{ gap: space[3] }}>
          {s.game === 'mind-reader' ? <Scores api={api} mine={syncCount(moves as GameMove<{ text: string }>[], s.rounds, me)} label={t('games.words.syncLabel')} /> : null}
          {played.map((r) => {
            const p = revealed<{ text: string }>(moves as GameMove<{ text: string }>[], r, 'answer', me);
            return p ? row(r, cardText(t, s, bank, card(s, bank, r)), p.mine.text, p.theirs.text, s.game === 'mind-reader' ? sameAnswer(p.mine.text, p.theirs.text) : undefined) : null;
          })}
        </View>
      );
    }
    case 'couple-trivia': {
      const sc = triviaScores(moves as GameMove<{ choice: number }>[], s.rounds, me);
      return (
        <View style={{ gap: space[3] }}>
          <Scores api={api} mine={sc.mine} theirs={sc.theirs} label={t('games.trivia.scoreLabel')} />
          {played.map((r) => {
            const p = revealed<{ choice: number }>(moves as GameMove<{ choice: number }>[], r, 'answer', me);
            if (!p) return null;
            const q = card(s, 'trivia', r);
            return row(r, cardText(t, s, 'trivia', q, 'q'), cardText(t, s, 'trivia', q, `a${p.mine.choice}`), cardText(t, s, 'trivia', q, `a${p.theirs.choice}`));
          })}
        </View>
      );
    }
    case 'who-knows': {
      const pts = judgedPoints(moves as GameMove<{ ok?: boolean }>[], order, s.rounds, (r) => turnOf(order, r + 1));
      return (
        <View style={{ gap: space[3] }}>
          <Scores api={api} mine={pts[me] ?? 0} theirs={pts[partner] ?? 0} label={t('games.who.scoreLabel')} />
          {played.map((r) => {
            const p = revealed<{ text: string }>(moves as GameMove<{ text: string }>[], r, 'answer', me);
            const j = latest<{ ok: boolean }>(moves as GameMove<{ ok: boolean }>[], r, 'judge');
            return p ? row(r, cardText(t, s, 'who', card(s, 'who', r)), p.mine.text, p.theirs.text, j?.payload.ok) : null;
          })}
        </View>
      );
    }
    case 'two-truths': {
      const pts = twoTruthsPoints(moves as GameMove<{ index: number }>[], order, s.rounds);
      return <Scores api={api} mine={pts[me] ?? 0} theirs={pts[partner] ?? 0} />;
    }
    case 'emoji-detective': {
      const pts = judgedPoints(moves as GameMove<{ ok?: boolean }>[], order, s.rounds, (r) => turnOf(order, r + 1));
      return (
        <View style={{ gap: space[3] }}>
          <Scores api={api} mine={(pts[me] ?? 0) + (pts[partner] ?? 0)} label={t('games.emoji.teamScore')} />
          {played.map((r) => {
            const clue = latest<{ emojis: string }>(moves as GameMove<{ emojis: string }>[], r, 'clue');
            const guess = latest<{ text: string }>(moves as GameMove<{ text: string }>[], r, 'guess');
            const j = latest<{ ok: boolean }>(moves as GameMove<{ ok: boolean }>[], r, 'judge');
            if (!clue) return null;
            return (
              <Surface key={r} lift="flat" tone="alt" style={{ gap: 4 }}>
                <Text variant="caption" tone="muted">
                  {cardText(t, s, 'emoji', card(s, 'emoji', r))}
                </Text>
                <Text variant="subhead">{clue.payload.emojis}</Text>
                {guess ? <Text tone={j?.payload.ok ? 'love' : 'muted'}>“{isolate(guess.payload.text)}”</Text> : null}
              </Surface>
            );
          })}
        </View>
      );
    }
    case 'doodle-duel': {
      const size = 130;
      return (
        <View style={{ gap: space[3] }}>
          {played.map((r) => {
            const p = revealed<Doodle>(moves as GameMove<Doodle>[], r, 'drawing', me);
            if (!p) return null;
            return (
              <Surface key={r} lift="flat" tone="alt" style={{ gap: space[2] }}>
                <Text variant="caption" tone="muted">
                  {cardText(t, s, 'doodle', card(s, 'doodle', r))}
                </Text>
                <View style={{ flexDirection: 'row', gap: space[3], justifyContent: 'center' }}>
                  <DoodleView doodle={p.mine} size={size} />
                  <DoodleView doodle={p.theirs} size={size} />
                </View>
              </Surface>
            );
          })}
        </View>
      );
    }
    case 'truth-or-dare': {
      return (
        <View style={{ gap: space[2] }}>
          {played.map((r) => {
            const who = turnOf(order, r);
            const choice = latest<{ kind: 'truth' | 'dare' }>(moves as GameMove<{ kind: 'truth' | 'dare' }>[], r, 'choice', who);
            const done = latest<{ passed?: boolean }>(moves as GameMove<{ passed?: boolean }>[], r, 'done', who);
            if (!choice) return null;
            const k = choice.payload.kind;
            return (
              <Surface key={r} lift="flat" tone="alt" style={{ gap: 4 }}>
                <Text variant="caption" tone="muted">
                  {(who === me ? t('games.you') : name) + ' · ' + t(`games.tod.${k}`)}
                </Text>
                <Text variant="bodyStrong">{cardText(t, s, k, card(s, k, r))}</Text>
                {done?.payload.passed ? (
                  <Text variant="caption" tone="subtle">
                    {t('games.tod.passedShort')}
                  </Text>
                ) : null}
              </Surface>
            );
          })}
        </View>
      );
    }
    case 'remember-when':
      return <RememberSummary api={api} />;
    case 'finish-sentence':
      return <SentenceSummary api={api} />;
    default:
      return null;
  }
}
