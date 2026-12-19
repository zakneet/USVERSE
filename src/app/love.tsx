import { Lock, Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Avatar, Button, ErrorState, Field, haptic, OrbitLoader, Screen, SectionTitle, Sticker, Surface, SwitchRow, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { formatCalendarDate, isolate } from '@/i18n/format';
import { useLoveWeek, useSaveLove } from '@/features/love/api';
import { IDEAS_PER_LANG, LOVE_LANGS, LOVE_STICKER, splitWeeks, toggleLang, type LoveCheckin, type LoveLang } from '@/features/love/model';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

const TINT: Record<LoveLang, (typeof accents)[keyof typeof accents]> = { words: accents.lavender, time: accents.sky, gifts: accents.peach, service: accents.mint, touch: accents.rose };

/** Once a week: how do you feel loved right now? Swapped with your partner only when you both choose to share. */
export default function LoveCheckinScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const week = useLoveWeek();
  const save = useSaveLove();
  const [editing, setEditing] = useState(false);
  const [receive, setReceive] = useState<LoveLang[]>([]);
  const [give, setGive] = useState<LoveLang[]>([]);
  const [note, setNote] = useState('');
  const [share, setShare] = useState(true);

  if (week.isPending || !me) {
    return (
      <Screen back sticker="🤗" title={t('love.title')}>
        <OrbitLoader />
      </Screen>
    );
  }
  if (week.isError) {
    return (
      <Screen back sticker="🤗" title={t('love.title')}>
        <ErrorState message={t(errorKey(week.error))} retryLabel={t('common.retry')} onRetry={() => void week.refetch()} />
      </Screen>
    );
  }

  const { mine, theirs, past } = splitWeeks(week.data.rows, me.id, week.data.week);
  const showForm = editing || !mine;

  function startEdit(from: LoveCheckin | null) {
    setReceive(from?.receive ?? []);
    setGive(from?.give ?? []);
    setNote(from?.note ?? '');
    setShare(from ? from.shared : true);
    setEditing(true);
  }

  function submit() {
    if (!receive.length) return;
    save.mutate(
      { receive, give, note: note.trim(), share },
      {
        onSuccess: (r) => {
          haptic('success');
          setEditing(false);
          toast({ title: r.swapped ? t('love.swapped', { name }) : share ? t('love.savedShared', { name }) : t('love.savedPrivate'), tone: 'love' });
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  return (
    <Screen back sticker="🤗" eyebrow={t('love.eyebrow', { date: formatCalendarDate(week.data.week, i18n.language, 'medium') })} title={t('love.title')}>
      <Text tone="muted">{t('love.intro')}</Text>

      {showForm ? (
        <Surface style={{ gap: space[5] }}>
          <View style={{ gap: space[3] }}>
            <Text variant="headline">{t('love.receiveQ')}</Text>
            <Text variant="caption" tone="subtle">
              {t('love.pickUpTo')}
            </Text>
            <LangGrid value={receive} onToggle={(l) => setReceive(toggleLang(receive, l))} testID="love-receive" />
          </View>
          <View style={{ gap: space[3] }}>
            <Text variant="headline">{t('love.giveQ', { name })}</Text>
            <Text variant="caption" tone="subtle">
              {t('love.optional')}
            </Text>
            <LangGrid value={give} onToggle={(l) => setGive(toggleLang(give, l))} testID="love-give" />
          </View>
          <Field label={t('love.noteLabel')} value={note} onChangeText={setNote} placeholder={t('love.notePlaceholder')} multiline maxLength={280} testID="love-note" />
          <SwitchRow title={t('love.shareTitle', { name })} subtitle={t('love.shareBody', { name })} value={share} onChange={setShare} />
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            {mine ? <Button label={t('common.cancel')} variant="secondary" style={{ flex: 1 }} onPress={() => setEditing(false)} /> : null}
            <Button label={t('love.save')} style={{ flex: 1 }} disabled={!receive.length} loading={save.isPending} onPress={submit} testID="love-save" />
          </View>
        </Surface>
      ) : (
        <Animated.View entering={FadeInDown.springify().damping(16)}>
          <CheckinCard heading={t('love.youFeel')} avatar={me} row={mine!} footer={mine!.shared ? t('love.sharedNote') : t('love.privateNote')} onEdit={() => startEdit(mine)} />
        </Animated.View>
      )}

      {theirs ? (
        <Animated.View entering={FadeInDown.delay(120).springify().damping(16)} style={{ gap: space[3] }}>
          <CheckinCard heading={t('love.feelsLoved', { name })} avatar={partner} row={theirs} />
          <SectionTitle title={t('love.ideasTitle', { name })} />
          {theirs.receive.map((l) => (
            <Surface key={l} tone="alt" lift="flat" style={{ gap: space[2] }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Sticker emoji={LOVE_STICKER[l]} size={28} />
                <Text variant="bodyStrong">{t(`love.lang.${l}`)}</Text>
              </View>
              {Array.from({ length: IDEAS_PER_LANG }, (_, i) => (
                <Text key={i} tone="muted">
                  {`• ${t(`love.idea.${l}.${i}`)}`}
                </Text>
              ))}
            </Surface>
          ))}
        </Animated.View>
      ) : mine && !showForm ? (
        <Surface tone="accent" lift="flat" style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <Lock size={18} color={colors.textMuted} />
          <Text style={{ flex: 1 }}>
            {!mine.shared ? (week.data.partnerReady ? t('love.partnerReadyShare', { name }) : t('love.keptPrivate')) : week.data.partnerReady ? t('love.almost') : t('love.waitingShare', { name })}
          </Text>
        </Surface>
      ) : week.data.partnerReady ? (
        <Surface tone="accent" lift="flat">
          <Text align="center">{t('love.partnerReady', { name })}</Text>
        </Surface>
      ) : null}

      {past.length ? (
        <View style={{ gap: space[3] }}>
          <SectionTitle title={t('love.pastTitle')} />
          {past.slice(0, 8).map((p) => (
            <Surface key={p.week} lift="flat" style={{ gap: space[2] }}>
              <Text variant="label" tone="muted">
                {t('love.weekOf', { date: formatCalendarDate(p.week, i18n.language, 'medium') })}
              </Text>
              {p.mine ? <PastLine who={t('love.you')} langs={p.mine.receive} /> : null}
              <PastLine who={name} langs={p.theirs.receive} />
            </Surface>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

function LangGrid({ value, onToggle, testID }: { value: LoveLang[]; onToggle: (l: LoveLang) => void; testID: string }) {
  const { t } = useTranslation();
  const { colors, dark } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }} testID={testID}>
      {LOVE_LANGS.map((l) => {
        const on = value.includes(l);
        return (
          <Tap
            key={l}
            onPress={() => onToggle(l)}
            haptic="select"
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${t(`love.lang.${l}`)}. ${t(`love.langHint.${l}`)}`}
            style={{
              width: '48%',
              flexGrow: 1,
              minHeight: 96,
              padding: space[3],
              gap: 4,
              borderRadius: radius.lg,
              backgroundColor: on ? (dark ? `${TINT[l].base}38` : TINT[l].soft) : colors.surfaceAlt,
              borderWidth: 2,
              borderColor: on ? TINT[l].base : 'transparent',
            }}
            testID={`${testID}-${l}`}
          >
            <Sticker emoji={LOVE_STICKER[l]} size={34} />
            <Text variant="bodyStrong" color={on && !dark ? TINT[l].ink : undefined}>
              {t(`love.lang.${l}`)}
            </Text>
            <Text variant="caption" tone="subtle">
              {t(`love.langHint.${l}`)}
            </Text>
          </Tap>
        );
      })}
    </View>
  );
}

function CheckinCard({
  heading,
  avatar,
  row,
  footer,
  onEdit,
}: {
  heading: string;
  avatar: { avatar?: unknown; accent?: string | null; display_name?: string } | null;
  row: LoveCheckin;
  footer?: string;
  onEdit?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Surface style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Avatar spec={avatar?.avatar as never} accent={avatar?.accent as never} size={44} />
        <Text variant="headline" style={{ flex: 1 }}>
          {heading}
        </Text>
        {onEdit ? (
          <Tap onPress={onEdit} accessibilityRole="button" accessibilityLabel={t('love.edit')} hitSlop={10} testID="love-edit">
            <Pencil size={18} color={colors.textMuted} />
          </Tap>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {row.receive.map((l) => (
          <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: space[3], borderRadius: radius.pill, backgroundColor: TINT[l].soft }}>
            <Sticker emoji={LOVE_STICKER[l]} size={22} />
            <Text variant="label" color={TINT[l].ink}>
              {t(`love.lang.${l}`)}
            </Text>
          </View>
        ))}
      </View>
      {row.give.length ? <Text tone="muted">{t('love.wantsToGive', { list: row.give.map((l) => t(`love.lang.${l}`)).join(' · ') })}</Text> : null}
      {row.note ? (
        <Text variant="quote" style={{ fontSize: 17 }}>
          {isolate(row.note)}
        </Text>
      ) : null}
      {footer ? (
        <Text variant="caption" tone="subtle">
          {footer}
        </Text>
      ) : null}
    </Surface>
  );
}

function PastLine({ who, langs }: { who: string; langs: LoveLang[] }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
      <Text variant="bodyStrong">{isolate(who)}</Text>
      {langs.map((l) => (
        <View key={l} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Sticker emoji={LOVE_STICKER[l]} size={20} />
          <Text variant="caption" tone="muted">
            {t(`love.lang.${l}`)}
          </Text>
        </View>
      ))}
    </View>
  );
}
