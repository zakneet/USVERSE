import { useLocalSearchParams, useRouter } from 'expo-router';
import { Undo2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { Avatar, Button, EmptyState, FloatingSticker, OrbitLoader, Screen, Sheet, Surface, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { isolate } from '@/i18n/format';
import { HeartBurst } from '@/features/games/ui/cues';
import { useDeleteLetter, useLetters, useMarkRead } from '@/features/letters/api';
import { daysUntil, isSealed, type Letter } from '@/features/letters/model';
import { SurpriseReveal } from '@/features/letters/Surprise';
import { SealedEnvelope, useLetterDates } from '@/features/letters/ui';
import { useSession } from '@/features/session/store';
import { StoredVoice } from '@/features/voice/ui';
import { errorKey } from '@/lib/errors';

/** One letter, capsule or surprise, on paper. One that has not opened shows only its envelope or wrapped gift. */
export default function ReadLetter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const letters = useLetters();
  const markRead = useMarkRead();
  const remove = useDeleteLetter();
  const dates = useLetterDates();
  const [confirm, setConfirm] = useState(false);
  const [unwrapped, setUnwrapped] = useState(false);
  const [burst, setBurst] = useState(0);
  const letter = letters.data?.find((l) => l.id === id);
  const mine = letter?.sender_id === me?.id;
  const author = mine ? me : partner;
  const partnerName = partner?.nickname || partner?.display_name || '';
  const sealed = letter ? isSealed(letter) : false;
  // A surprise waits to be unwrapped the first time its recipient opens it.
  const wrapped = !!letter && letter.kind === 'surprise' && !mine && !sealed && !letter.read_at && !unwrapped;

  useEffect(() => {
    if (letter && !mine && !sealed && !wrapped && !letter.read_at && !markRead.isPending) markRead.mutate([letter.id]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter?.id, letter?.read_at, sealed, mine, wrapped]);

  if (letters.isPending) {
    return (
      <Screen back>
        <OrbitLoader />
      </Screen>
    );
  }
  if (!letter) {
    return (
      <Screen back>
        <EmptyState sticker="✉️" title={t('letters.goneTitle')} body={t('letters.goneBody')} action={t('letters.title')} onAction={() => router.replace('/letters')} />
      </Screen>
    );
  }

  const kindLabel = t(`letters.kind.${letter.kind}`);
  const surprise = letter.kind === 'surprise';

  if (sealed && !mine) {
    const days = daysUntil(letter.opens_at);
    return (
      <Screen back eyebrow={kindLabel} title={letter.title ? isolate(letter.title) : kindLabel}>
        <Animated.View entering={FadeIn} style={{ alignItems: 'center', gap: space[4], paddingVertical: space[6] }}>
          {surprise ? <FloatingSticker emoji="🎁" size={180} label={t('letters.kind.surprise')} /> : <SealedEnvelope />}
          <Text variant="headline" align="center">
            {days > 0 ? t('letters.countdown', { count: days }) : t('letters.countdownToday')}
          </Text>
          <Text tone="muted" align="center">
            {t(surprise ? 'letters.surpriseSealedNote' : 'letters.sealedNote', { date: dates.day(letter.opens_at), time: dates.time(letter.opens_at), name: partnerName })}
          </Text>
          <Text variant="caption" tone="subtle" align="center">
            {t(surprise ? 'letters.surpriseBy' : 'letters.sealedBy', { name: partnerName, date: dates.day(letter.created_at) })}
          </Text>
        </Animated.View>
      </Screen>
    );
  }

  if (wrapped) {
    return (
      <Screen back eyebrow={kindLabel} title={letter.title ? isolate(letter.title) : kindLabel} overlay={<HeartBurst trigger={burst} />}>
        <Animated.View entering={FadeIn} style={{ alignItems: 'center', gap: space[5], paddingVertical: space[6] }}>
          <FloatingSticker emoji="🎁" size={200} label={t('letters.kind.surprise')} />
          <Text variant="title" align="center">
            {t('letters.surpriseFrom', { name: partnerName })}
          </Text>
          <Button
            label={t('letters.unwrap')}
            size="lg"
            onPress={() => {
              setBurst((b) => b + 1);
              setUnwrapped(true);
            }}
            testID="unwrap"
          />
        </Animated.View>
      </Screen>
    );
  }

  return (
    <Screen back eyebrow={kindLabel} title={letter.title ? isolate(letter.title) : undefined} overlay={<HeartBurst trigger={burst} />}>
      {mine && sealed ? (
        <Surface tone="accent" lift="flat">
          <Text variant="label" align="center">
            {t(surprise ? 'letters.surpriseForThem' : 'letters.sealedForThem', { name: partnerName, date: dates.day(letter.opens_at) })}
          </Text>
        </Surface>
      ) : null}
      {surprise ? <SurpriseReveal letter={letter} /> : null}
      <Paper letter={letter} author={author} />
      {!mine && letter.kind === 'capsule' ? (
        <Text variant="caption" tone="subtle" align="center">
          {t('letters.capsuleWritten', { date: dates.day(letter.created_at), opened: dates.day(letter.opens_at) })}
        </Text>
      ) : null}
      {mine ? <Button label={t('letters.takeBack')} icon={Undo2} variant="ghost" onPress={() => setConfirm(true)} /> : null}

      <Sheet open={confirm} onClose={() => setConfirm(false)} title={t('letters.takeBackTitle')}>
        <Text tone="muted">{t('letters.takeBackBody', { name: partnerName })}</Text>
        <Button
          label={t('letters.takeBack')}
          variant="danger"
          full
          loading={remove.isPending}
          onPress={() =>
            remove.mutate(letter, {
              onSuccess: () => {
                setConfirm(false);
                router.back();
              },
              onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }),
            })
          }
        />
      </Sheet>
    </Screen>
  );
}

function Paper({ letter, author }: { letter: Letter; author: { nickname?: string | null; display_name?: string; avatar?: unknown; accent?: string | null } | null }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const dates = useLetterDates();
  const words = (letter.body ?? '').trim();
  return (
    <Animated.View entering={FadeInDown.springify().damping(16)}>
      <View style={{ backgroundColor: colors.memoryPaper, borderRadius: 22, padding: space[6], gap: space[5], borderWidth: 1, borderColor: colors.border }}>
        <Text variant="caption" color={colors.memoryInk} style={{ opacity: 0.7 }}>
          {dates.day(letter.created_at)}
        </Text>
        {words ? (
          <Text
            variant={letter.kind === 'note' ? 'subhead' : 'body'}
            color={colors.memoryInk}
            style={{ fontSize: letter.kind === 'note' ? 20 : 18, lineHeight: letter.kind === 'note' ? 28 : 30 }}
            selectable
          >
            {isolate(words)}
          </Text>
        ) : null}
        {letter.voice_path && letter.voice_ms ? <StoredVoice path={letter.voice_path} ms={letter.voice_ms} tint={colors.love} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], alignSelf: 'flex-end' }}>
          <Text variant="quote" color={colors.memoryInk}>
            {t('letters.signed', { name: author?.nickname || author?.display_name || '' })}
          </Text>
          <Avatar spec={author?.avatar as never} accent={author?.accent} size={40} />
        </View>
      </View>
    </Animated.View>
  );
}
