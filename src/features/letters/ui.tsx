import { Gift, Hourglass, Mail } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Tap, Text } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { deviceTimeZone } from '@/i18n';
import { formatCalendarDate, formatTime, isolate, todayIn } from '@/i18n/format';
import { StoredVoice } from '@/features/voice/ui';
import { daysUntil, isSealed, type Letter } from './model';

/** Calendar day of an instant, in this device's time zone. */
export const dayOf = (iso: string) => todayIn(deviceTimeZone(), new Date(iso));

export function useLetterDates() {
  const { i18n } = useTranslation();
  return { day: (iso: string, style: 'long' | 'medium' | 'short' = 'long') => formatCalendarDate(dayOf(iso), i18n.language, style), time: (iso: string) => formatTime(new Date(iso), i18n.language) };
}

/** One entry of the conversation: a note bubble, or an envelope for letters and capsules. */
export function LetterBubble({ letter, mine, onOpen, onLongPress }: { letter: Letter; mine: boolean; onOpen: () => void; onLongPress?: () => void }) {
  const { t } = useTranslation();
  const { colors, accent, dark } = useTheme();
  const dates = useLetterDates();
  const sealed = isSealed(letter);
  const isNew = !mine && !letter.read_at && !sealed;
  const align = mine ? 'flex-end' : 'flex-start';

  if (letter.kind === 'note') {
    return (
      <Tap onLongPress={onLongPress} haptic="none" pressScale={0.98} accessibilityRole="text" style={{ alignSelf: align, maxWidth: '82%', gap: 2 }}>
        <View
          style={{
            // My bubbles: soft accent by day, deep accent with white text at night.
            backgroundColor: mine ? (dark ? accent.ink : accent.soft) : colors.surface,
            borderRadius: radius.lg,
            borderEndEndRadius: mine ? 6 : radius.lg,
            borderEndStartRadius: mine ? radius.lg : 6,
            paddingHorizontal: space[4],
            paddingVertical: space[3],
            borderWidth: mine ? 0 : 1,
            borderColor: colors.border,
            gap: space[2],
          }}
        >
          {letter.voice_path && letter.voice_ms ? <StoredVoice path={letter.voice_path} ms={letter.voice_ms} compact onColor={mine && dark} /> : null}
          {letter.body ? <Text color={mine && dark ? '#FFFFFF' : undefined}>{isolate(letter.body)}</Text> : null}
        </View>
        <Text variant="caption" tone="subtle" align={mine ? 'end' : 'start'}>
          {dates.time(letter.created_at)}
        </Text>
      </Tap>
    );
  }

  const capsule = letter.kind === 'capsule';
  const surprise = letter.kind === 'surprise';
  const Icon = surprise ? Gift : capsule ? (sealed ? Hourglass : Gift) : Mail;
  const tint = surprise ? accents.peach : capsule ? accents.lavender : accents.rose;
  const days = daysUntil(letter.opens_at);
  const fallbackTitle = surprise ? (mine ? 'letters.kind.surprise' : 'letters.surpriseForYou') : capsule ? 'letters.kind.capsule' : 'letters.aLetter';
  const subtitle = sealed
    ? `${t('letters.opensOn', { date: dates.day(letter.opens_at, 'medium') })} · ${days > 0 ? t('letters.inDays', { count: days }) : t('letters.today')}`
    : isNew
      ? t(surprise ? 'letters.tapToUnwrap' : 'letters.tapToRead')
      : capsule || surprise
        ? t('letters.capsuleOpened', { date: dates.day(letter.opens_at, 'medium') })
        : dates.time(letter.created_at);
  return (
    <Tap
      onPress={onOpen}
      onLongPress={onLongPress}
      accessibilityLabel={`${letter.title ?? t(fallbackTitle)}. ${subtitle}`}
      style={{
        alignSelf: align,
        width: '82%',
        maxWidth: 360,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space[3],
        padding: space[4],
        borderRadius: radius.lg,
        backgroundColor: colors.memoryPaper,
        borderWidth: isNew ? 2 : 1,
        borderColor: isNew ? colors.love : colors.border,
      }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tint.soft }}>
        <Icon size={22} color={tint.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" color={colors.memoryInk} numberOfLines={2}>
          {letter.title ? isolate(letter.title) : t(fallbackTitle)}
        </Text>
        <Text variant="caption" tone={isNew ? 'love' : 'muted'}>
          {subtitle}
        </Text>
      </View>
    </Tap>
  );
}

/** A closed envelope with a wax heart, for capsules that are not open yet. */
export function SealedEnvelope({ size = 220 }: { size?: number }) {
  const h = size * 0.66;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg width={size} height={h} viewBox="0 0 220 145">
        <Path d="M8 14 Q8 6 16 6 L204 6 Q212 6 212 14 L212 131 Q212 139 204 139 L16 139 Q8 139 8 131 Z" fill="#F3DDC6" />
        <Path d="M8 139 L96 70 Q110 60 124 70 L212 139 Z" fill="#FBEBDA" />
        <Path d="M8 10 L110 84 L212 10" fill="#EBCDB0" />
        <Path d="M110 72 c-6-8-18-6-18 3.5 0 8 18 18 18 18 s18-10 18-18 c0-9.5-12-11.5-18-3.5z" fill="#B4386A" />
      </Svg>
    </View>
  );
}
