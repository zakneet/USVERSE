import { LinearGradient } from 'expo-linear-gradient';
import { Lock, Send } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Avatar, Button, Field, OrbitLoader, Sticker, Surface, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import type { Profile } from '@/lib/types';
import { isolate } from '@/i18n/format';
import { GAMES, LEVEL_GAMES, levelOf, type Mood } from '../model';
import type { GameApi } from '../useGame';

export const nameOf = (p: Profile | null | undefined) => p?.nickname || p?.display_name || '';

/** A card at a level looks the part: soft for easy, rosy for medium, glowing in the dark for hard. */
const HEAT = { easy: null, medium: ['#FFE3EA', '#FBC4D3'], hard: ['#4A0F2C', '#A3224A'] } as const;

/** The card a round is about: a question, a pair of choices, a dare… */
export function PromptCard({ eyebrow, text, children, game, mood }: { eyebrow?: string; text?: string; children?: ReactNode; game: keyof typeof GAMES; mood?: Mood }) {
  const { dark } = useTheme();
  const a = accents[GAMES[game].accent];
  const level = mood && LEVEL_GAMES.includes(game) ? levelOf(mood) : 'easy';
  const heat = HEAT[level];
  const ink = level === 'hard' ? '#FFE9EE' : level === 'medium' ? accents.rose.ink : dark ? '#fff' : a.ink;
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} key={text}>
      <View style={{ borderRadius: radius.xl, padding: space[5], gap: space[3], overflow: 'hidden', backgroundColor: dark ? a.ink : a.soft, borderWidth: 1, borderColor: heat ? heat[1] : a.mid }}>
        {heat ? <LinearGradient colors={heat} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
        {heat ? (
          <View style={{ position: 'absolute', end: -10, bottom: -14, opacity: 0.22 }}>
            <Sticker emoji={level === 'hard' ? '🔥' : '💋'} size={104} />
          </View>
        ) : null}
        {eyebrow ? (
          <Text variant="overline" color={level === 'easy' ? (dark ? a.soft : a.ink) : ink}>
            {eyebrow}
          </Text>
        ) : null}
        {text ? (
          <Text variant="headline" color={ink}>
            {text}
          </Text>
        ) : null}
        {children}
      </View>
    </Animated.View>
  );
}

/** Shown after I answered and before my partner did: no pressure, no timer. */
export function WaitingCard({ api, body }: { api: GameApi; body?: string | null }) {
  const { t } = useTranslation();
  const name = nameOf(api.partner);
  return (
    <Animated.View entering={FadeIn}>
      <Surface tone="sunken" lift="flat" style={{ alignItems: 'center', gap: space[3], paddingVertical: space[6] }}>
        <OrbitLoader size={44} />
        <Text variant="subhead" align="center">
          {api.partnerHere ? t('games.thinking', { name }) : t('games.waitingFor', { name })}
        </Text>
        {body !== null ? (
          <Text variant="caption" tone="muted" align="center">
            {body ?? t('games.waitingBody', { name })}
          </Text>
        ) : null}
      </Surface>
    </Animated.View>
  );
}

/** Both answers, revealed side by side at the same moment. */
export function RevealPair({ api, mine, theirs, match, note }: { api: GameApi; mine: ReactNode; theirs: ReactNode; match?: boolean; note?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const side = (who: Profile | null | undefined, body: ReactNode, i: number, label: string) => (
    <Animated.View
      entering={ZoomIn.delay(i * 180)
        .springify()
        .damping(14)}
      style={{ flex: 1 }}
    >
      <Surface style={{ gap: space[2], alignItems: 'center', minHeight: 120 }}>
        <Avatar spec={who?.avatar} accent={who?.accent} size={40} />
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <View style={{ alignItems: 'center' }}>{body}</View>
      </Surface>
    </Animated.View>
  );
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        {side(api.me, mine, 0, t('games.you'))}
        {side(api.partner, theirs, 1, nameOf(api.partner))}
      </View>
      {match !== undefined || note ? (
        <Animated.View entering={FadeInDown.delay(420)}>
          <Text variant="bodyStrong" align="center" color={match ? colors.love : undefined}>
            {note ?? (match ? t('games.inSync') : t('games.different'))}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

export const Answer = ({ children }: { children: ReactNode }) => (
  <Text variant="subhead" align="center">
    {typeof children === 'string' ? isolate(children) : children}
  </Text>
);

/** Moves both of you on; the last round becomes "see the result". */
export function NextButton({ api, disabled }: { api: GameApi; disabled?: boolean }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const s = api.session;
  if (!s || s.status !== 'active') return null;
  const last = s.round + 1 >= s.rounds;
  return (
    <Button
      label={last ? t('games.seeResult') : t('games.next')}
      full
      size="lg"
      loading={busy}
      disabled={disabled}
      testID="game-next"
      onPress={async () => {
        setBusy(true);
        await api.next();
        setBusy(false);
      }}
    />
  );
}

/** A short written answer, locked in once sent. */
export function AnswerBox({
  label,
  placeholder,
  onSubmit,
  maxLength = 80,
  multiline,
  sealed = true,
}: {
  label: string;
  placeholder: string;
  onSubmit: (text: string) => Promise<unknown>;
  maxLength?: number;
  multiline?: boolean;
  sealed?: boolean;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    await onSubmit(v);
    setBusy(false);
    setText('');
  };
  return (
    <View style={{ gap: space[3] }}>
      <Field
        label={label}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        maxLength={maxLength}
        multiline={multiline}
        returnKeyType="send"
        onSubmitEditing={multiline ? undefined : send}
        testID="game-text"
      />
      <Button label={sealed ? t('games.lockIn') : t('games.send')} icon={sealed ? Lock : Send} full disabled={!text.trim()} loading={busy} onPress={send} testID="game-submit" />
    </View>
  );
}

/** Points for each of you (or one shared score for team games). */
export function Scores({ api, mine, theirs, label }: { api: GameApi; mine: number; theirs?: number; label?: string }) {
  const { t } = useTranslation();
  const cell = (p: Profile | null | undefined, n: number, who: string) => (
    <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
      <Avatar spec={p?.avatar} accent={p?.accent} size={34} />
      <Text variant="title">{n}</Text>
      <Text variant="caption" tone="muted">
        {who}
      </Text>
    </View>
  );
  return (
    <Surface tone="alt" lift="flat" style={{ gap: space[2] }}>
      {label ? (
        <Text variant="label" tone="muted" align="center">
          {label}
        </Text>
      ) : null}
      {theirs === undefined ? (
        <Text variant="title" align="center">
          {mine}
        </Text>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          {cell(api.me, mine, t('games.you'))}
          {cell(api.partner, theirs, nameOf(api.partner))}
        </View>
      )}
    </Surface>
  );
}

/** Whose turn it is in turn-based games. */
export function TurnBanner({ api, player }: { api: GameApi; player: string }) {
  const { t } = useTranslation();
  const mine = player === api.me.id;
  const who = mine ? api.me : api.partner;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], alignSelf: 'center' }} accessibilityLiveRegion="polite">
      <Avatar spec={who?.avatar} accent={who?.accent} size={26} />
      <Text variant="bodyStrong">{mine ? t('games.yourTurn') : t('games.theirTurn', { name: nameOf(api.partner) })}</Text>
    </View>
  );
}
