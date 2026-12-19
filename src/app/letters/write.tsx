import { useLocalSearchParams, useRouter } from 'expo-router';
import { Gift, Hourglass, Mail, Mic, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, Field, haptic, Screen, Segmented, Sheet, Text, toast } from '@/design/components';
import { DateInput } from '@/design/components/DateInput';
import { space } from '@/design/tokens';
import { deviceTimeZone } from '@/i18n';
import { daysBetween, formatCalendarDate, nextAnniversary, todayIn, zonedInstant } from '@/i18n/format';
import { useSendLetter } from '@/features/letters/api';
import { addDays, CAPSULE_HOUR } from '@/features/letters/model';
import { PhotoPicker } from '@/features/letters/PhotoPicker';
import { useSession } from '@/features/session/store';
import { VoiceChip, VoiceRecorder } from '@/features/voice/ui';
import type { Recording } from '@/features/voice/upload';
import { errorKey } from '@/lib/errors';

type Kind = 'letter' | 'capsule' | 'surprise';
type When = 'today' | 'week' | 'month' | 'anniversary' | 'year' | 'pick';

const KINDS: Kind[] = ['letter', 'capsule', 'surprise'];

/** Write a love letter, seal a time capsule, or prepare a surprise that opens on its day. Any of them can carry a voice note. */
export default function WriteLetter() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const couple = useSession((s) => s.couple);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const send = useSendLetter();
  const [kind, setKind] = useState<Kind>(KINDS.includes(params.kind as Kind) ? (params.kind as Kind) : 'letter');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [whenChoice, setWhen] = useState<When | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [voice, setVoice] = useState<Recording | null>(null);
  const [recording, setRecording] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);

  const tz = deviceTimeZone();
  const today = todayIn(tz);
  const anniversary = useMemo(() => {
    if (!couple?.started_on) return null;
    const next = nextAnniversary(couple.started_on, kind === 'surprise' ? today : addDays(today, 1));
    return next.years > 0 ? next.date : null;
  }, [couple?.started_on, today, kind]);

  const timed = kind !== 'letter';
  const options: { value: When; label: string; date: string | null }[] = [
    ...(kind === 'surprise' && anniversary ? [{ value: 'anniversary' as const, label: t('letters.when.anniversary'), date: anniversary }] : []),
    ...(kind === 'surprise' ? [{ value: 'today' as const, label: t('letters.when.today'), date: today }] : []),
    { value: 'week', label: t('letters.when.week'), date: addDays(today, 7) },
    { value: 'month', label: t('letters.when.month'), date: addDays(today, 30) },
    ...(kind === 'capsule' && anniversary ? [{ value: 'anniversary' as const, label: t('letters.when.anniversary'), date: anniversary }] : []),
    { value: 'year', label: t('letters.when.year'), date: addDays(today, 365) },
    { value: 'pick', label: t('letters.when.pick'), date: picked },
  ];
  const when = whenChoice && options.some((o) => o.value === whenChoice) ? whenChoice : options[0].value === 'today' ? 'month' : options[0].value;
  const openDay = options.find((o) => o.value === when)?.date ?? null;
  const ahead = openDay !== null ? daysBetween(today, openDay) : 0;
  const tooSoon = openDay !== null && (kind === 'surprise' ? ahead < 0 : ahead < 1);
  const tooFar = openDay !== null && ahead > 365 * (kind === 'surprise' ? 5 : 30);
  const said = body.trim().length > 0 || voice !== null;
  const ready = said && (!timed || (openDay !== null && !tooSoon && !tooFar));

  function submit() {
    if (!ready) return;
    // Capsules and surprises open at 9:00 on their day, in the writer's time zone; a surprise for today opens now.
    const opensAt = timed && openDay ? (kind === 'surprise' && openDay === today ? new Date() : zonedInstant(openDay, CAPSULE_HOUR, tz)) : null;
    send.mutate(
      { kind, body: body.trim(), title: title.trim() || null, opensAt, voice, photos: kind === 'surprise' ? photos : [] },
      {
        onSuccess: () => {
          haptic('success');
          const date = openDay ? formatCalendarDate(openDay, i18n.language) : '';
          toast({ title: kind === 'letter' ? t('letters.sent', { name }) : kind === 'surprise' ? t('letters.surpriseReady', { name, date }) : t('letters.sealed', { date }), tone: 'love' });
          router.canGoBack() ? router.back() : router.replace('/letters');
        },
        onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
      },
    );
  }

  const screenTitle = kind === 'capsule' ? t('letters.kind.capsule') : kind === 'surprise' ? t('letters.kind.surprise') : t('letters.write');
  return (
    <Screen back title={screenTitle} sticker={kind === 'surprise' ? '🎁' : kind === 'capsule' ? '🌙' : '💌'}>
      <Segmented<Kind>
        value={kind}
        onChange={setKind}
        options={[
          { value: 'letter', label: t('letters.kind.letter'), icon: Mail },
          { value: 'capsule', label: t('letters.kind.capsule'), icon: Hourglass },
          { value: 'surprise', label: t('letters.kind.surprise'), icon: Gift },
        ]}
      />
      <Text tone="muted">{t(`letters.intro.${kind}`, { name })}</Text>
      <Field
        label={t('letters.titleLabel')}
        value={title}
        onChangeText={setTitle}
        placeholder={kind === 'capsule' ? t('letters.capsuleTitlePlaceholder') : kind === 'surprise' ? t('letters.surpriseTitlePlaceholder') : t('letters.titlePlaceholder', { name })}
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
        style={{ minHeight: 200, textAlignVertical: 'top' }}
        testID="letter-body"
      />

      {voice ? <VoiceChip rec={voice} onRemove={() => setVoice(null)} /> : <Button label={t('voice.add')} icon={Mic} variant="soft" onPress={() => setRecording(true)} testID="letter-voice" />}

      {kind === 'surprise' ? (
        <View style={{ gap: space[2] }}>
          <Text variant="label" tone="muted">
            {t('letters.photosLabel')}
          </Text>
          <PhotoPicker value={photos} onChange={setPhotos} />
        </View>
      ) : null}

      {timed ? (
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
            <Text variant="bodyStrong">{kind === 'surprise' && openDay === today ? t('letters.opensNow') : t('letters.opensOnFull', { date: formatCalendarDate(openDay, i18n.language) })}</Text>
          ) : openDay ? (
            <Text variant="caption" tone="danger">
              {t('letters.pickLaterDate')}
            </Text>
          ) : null}
          <Text variant="caption" tone="subtle">
            {kind === 'surprise' ? t('letters.surpriseHint', { name }) : t('letters.capsuleHint', { name })}
          </Text>
        </View>
      ) : null}

      <Button
        label={kind === 'capsule' ? t('letters.seal') : kind === 'surprise' ? t('letters.wrapSurprise') : t('letters.send')}
        icon={kind === 'capsule' ? Hourglass : kind === 'surprise' ? Gift : Send}
        full
        size="lg"
        disabled={!ready}
        loading={send.isPending}
        onPress={submit}
        testID="letter-send"
      />

      <Sheet open={recording} onClose={() => setRecording(false)} title={t('voice.title')}>
        <VoiceRecorder
          onDone={(rec) => {
            setVoice(rec);
            setRecording(false);
          }}
        />
      </Sheet>
    </Screen>
  );
}
