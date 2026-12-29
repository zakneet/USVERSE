import { LinearGradient } from 'expo-linear-gradient';
import { Check, Lock } from 'lucide-react-native';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Chip, Sticker, Surface, SwitchRow, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { LEVELS, levelOf, THEMES, type Level, type Mood } from '../model';
import { nameOf } from './kit';

export const LEVEL_STICKER: Record<Level, string> = { easy: '🌷', medium: '💋', hard: '🔥' };
const COLORS: Record<Level, readonly [string, string]> = { easy: ['#5CC3A0', '#3E9C8F'], medium: ['#F48FA8', '#D9577F'], hard: ['#E8553F', '#8E1F4F'] };

/** Whether hard cards may be played: a yes from both, each in their own profile. */
export function useBothYes() {
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  return !!me?.games_spicy && !!partner?.games_spicy;
}

/** My own yes, and whether the other said yes too. Either can take it back at any time. */
export function YesToHard() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const patchProfile = useSession((s) => s.patchProfile);
  const name = nameOf(partner);
  if (!me) return null;
  return (
    <View style={{ gap: space[2] }}>
      <SwitchRow title={t('games.spicy.mine')} value={me.games_spicy} onChange={(v) => void patchProfile({ games_spicy: v }).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }))} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        {partner?.games_spicy ? <Check size={16} color={colors.success} /> : <Lock size={14} color={colors.textMuted} />}
        <Text variant="caption" tone={partner?.games_spicy ? 'success' : 'muted'} style={{ flex: 1 }}>
          {partner?.games_spicy ? t('games.spicy.partnerYes', { name }) : t('games.spicy.partnerNo', { name })}
        </Text>
      </View>
    </View>
  );
}

/** Easy, medium or hard, and what an easy game is about. */
export function LevelPicker({ mood, onMood }: { mood: Mood; onMood: (m: Mood) => void }) {
  const { t } = useTranslation();
  const both = useBothYes();
  const reload = useSession((s) => s.reload);
  const level = levelOf(mood);
  useEffect(() => {
    // The other may have said yes since the app was opened.
    if (level === 'hard' && !both) void reload();
  }, [level, both, reload]);
  return (
    <View style={{ gap: space[3] }}>
      <Text variant="label" tone="muted">
        {t('games.level.label')}
      </Text>
      <View style={{ flexDirection: 'row', gap: space[2] }} accessibilityRole="radiogroup">
        {LEVELS.map((l) => {
          const on = level === l;
          return (
            <Tap
              key={l}
              haptic="select"
              onPress={() => onMood(l)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${t(`games.level.${l}`)}. ${t(`games.level.${l}Text`)}`}
              testID={`level-${l}`}
              style={{ flex: 1, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', gap: 4, paddingVertical: space[3], paddingHorizontal: space[1], opacity: on ? 1 : 0.62 }}
            >
              <LinearGradient colors={COLORS[l]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Sticker emoji={LEVEL_STICKER[l]} size={46} />
              <Text variant="bodyStrong" color="#FFFFFF">
                {t(`games.level.${l}`)}
              </Text>
              {l === 'hard' && !both ? (
                <View style={{ position: 'absolute', top: 8, end: 8 }}>
                  <Lock size={14} color="#FFFFFF" />
                </View>
              ) : null}
              <View style={{ height: 3, width: 26, borderRadius: 2, backgroundColor: on ? '#FFFFFF' : 'transparent' }} />
            </Tap>
          );
        })}
      </View>
      <Text variant="caption" tone="muted">
        {t(`games.level.${level}Text`)}
      </Text>
      {level === 'easy' ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {THEMES.map((m) => (
            <Chip key={m} label={t(`games.mood.${m}`)} selected={mood === m} onPress={() => onMood(m)} />
          ))}
        </View>
      ) : level === 'hard' ? (
        <Animated.View entering={FadeInDown.duration(180)}>
          <Surface tone="sunken" lift="flat">
            <YesToHard />
          </Surface>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The level a game is played at, beside its round. */
export function LevelPill({ mood }: { mood: Mood }) {
  const { t } = useTranslation();
  const l = levelOf(mood);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingStart: 4,
        paddingEnd: 10,
        height: 26,
        borderRadius: 13,
        backgroundColor: { easy: accents.mint, medium: accents.rose, hard: accents.berry }[l].soft,
      }}
    >
      <Sticker emoji={LEVEL_STICKER[l]} size={20} />
      <Text variant="caption" color={{ easy: accents.mint, medium: accents.rose, hard: accents.berry }[l].ink}>
        {t(`games.level.${l}`)}
      </Text>
    </View>
  );
}
