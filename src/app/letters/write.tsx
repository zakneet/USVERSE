import { useLocalSearchParams, useRouter } from 'expo-router';
import { Hourglass, Mail, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, Field, haptic, Screen, Segmented, Text, toast } from '@/design/components';
import { DateInput } from '@/design/components/DateInput';
import { space } from '@/design/tokens';
import { deviceTimeZone } from '@/i18n';
import { daysBetween, formatCalendarDate, nextAnniversary, todayIn, zonedInstant } from '@/i18n/format';
import { useSendLetter } from '@/features/letters/api';
import { addDays, CAPSULE_HOUR } from '@/features/letters/model';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

type Kind = 'letter' | 'capsule';
type When = 'week' | 'month' | 'anniversary' | 'year' | 'pick';

/** Write a love letter, or seal a time capsule that opens on a chosen day. */
export default function WriteLetter() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const couple = useSession((s) => s.couple);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const send = useSendLetter();
  const [kind, setKind] = useState<Kind>(params.kind === 'capsule' ? 'capsule' : 'letter');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [when, setWhen] = useState<When>('month');
  const [picked, setPicked] = useState<string | null>(null);

  const tz = deviceTimeZone();
  const today = todayIn(tz);
  const anniversary = useMemo(() => {
    if (!couple?.started_on) return null;
    const next = nextAnniversary(couple.started_on, addDays(today, 1));
    return next.years > 0 ? next.date : null;
  }, [couple?.started_on, today]);

  const options: { value: When; label: string; date: string | null }[] = [
    { value: 'week', label: t('letters.when.week'), date: addDays(today, 7) },
    { value: 'month', label: t('letters.when.month'), date: addDays(today, 30) },
    ...(anniversary ? [{ value: 'anniversary' as const, label: t('letters.when.anniversary'), date: anniversary }] : []),
    { value: 'year', label: t('letters.when.year'), date: addDays(today, 365) },
    { value: 'pick', label: t('letters.when.pick'), date: picked },
  ];
  const openDay = options.find((o) => o.value === when)?.date ?? null;
  const tooSoon = openDay !== null && daysBetween(today, openDay) < 1;
  const tooFar = openDay !== null && daysBetween(today, openDay) > 365 * 30;
  const ready = body.trim().length > 0 && (kind === 'letter' || (openDay !== null && !tooSoon && !tooFar));

  function submit() {
    if (!ready) return;
    const opensAt = kind === 'capsule' && openDay ? zonedInstant(openDay, CAPSULE_HOUR, tz) : null;
    send.mutate(
      { kind, body: body.trim(), title: title.trim() || null, opensAt },
      {
        onSuccess: () => {
          haptic('success');
          toast({ title: kind === 'capsule' && openDay ? t('letters.sealed', { date: formatCalendarDate(openDay, i18n.language) }) : t('letters.sent', { name }), tone: 'love' });
          router.canGoBack() ? router.back() : router.replace('/letters');
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  return (
    <Screen back title={kind === 'capsule' ? t('letters.kind.capsule') : t('letters.write')}>
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'letter', label: t('letters.kind.letter'), icon: Mail },
          { value: 'capsule', label: t('letters.kind.capsule'), icon: Hourglass },
        ]}
      />
      <Text tone="muted">{kind === 'capsule' ? t('letters.capsuleIntro', { name }) : t('letters.letterIntro', { name })}</Text>
      <Field
        label={t('letters.titleLabel')}
        value={title}
        onChangeText={setTitle}
        placeholder={kind === 'capsule' ? t('letters.capsuleTitlePlaceholder') : t('letters.titlePlaceholder', { name })}
        maxLength={80}
        testID="letter-title"
      />
      <Field
        label={t('letters.bodyLabel')}
        value={body}
        onChangeText={setBody}
        placeholder={t('letters.bodyPlaceholder', { name })}
        multiline
        maxLength={8000}
        style={{ minHeight: 220, textAlignVertical: 'top' }}
        testID="letter-body"
      />

      {kind === 'capsule' ? (
        <View style={{ gap: space[3] }}>
          <Text variant="label" tone="muted">
            {t('letters.opensLabel')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {options.map((o) => (
              <Chip key={o.value} label={o.label} selected={when === o.value} onPress={() => setWhen(o.value)} />
            ))}
          </View>
          {when === 'pick' ? <DateInput label={t('letters.opensLabel')} value={picked} onChange={setPicked} /> : null}
          {openDay && !tooSoon && !tooFar ? (
            <Text variant="bodyStrong">{t('letters.opensOnFull', { date: formatCalendarDate(openDay, i18n.language) })}</Text>
          ) : openDay ? (
            <Text variant="caption" tone="danger">
              {t('letters.pickLaterDate')}
            </Text>
          ) : null}
          <Text variant="caption" tone="subtle">
            {t('letters.capsuleHint', { name })}
          </Text>
        </View>
      ) : null}

      <Button
        label={kind === 'capsule' ? t('letters.seal') : t('letters.send')}
        icon={kind === 'capsule' ? Hourglass : Send}
        full
        size="lg"
        disabled={!ready}
        loading={send.isPending}
        onPress={submit}
        testID="letter-send"
      />
    </Screen>
  );
}
