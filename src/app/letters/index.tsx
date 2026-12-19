import { useRouter } from 'expo-router';
import { Gift, Hourglass, Lock, type LucideIcon, Mic, PenLine, Send } from 'lucide-react-native';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, EmptyState, ErrorState, IconButton, OrbitLoader, Screen, Sheet, Tap, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { accents, radius, space } from '@/design/tokens';
import { useDeleteLetter, useLetters, useMarkRead, useSendLetter } from '@/features/letters/api';
import { unread } from '@/features/letters/model';
import { dayOf, LetterBubble, useLetterDates } from '@/features/letters/ui';
import { useSession } from '@/features/session/store';
import { VoiceRecorder } from '@/features/voice/ui';
import { errorKey } from '@/lib/errors';

/** Notes, love letters and time capsules between the two partners. */
export default function Letters() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const name = partner?.nickname || partner?.display_name || '';
  const letters = useLetters();
  const send = useSendLetter();
  const markRead = useMarkRead();
  const remove = useDeleteLetter();
  const dates = useLetterDates();
  const scroll = useRef<ScrollViewInstance>(null);
  const [text, setText] = useState('');
  const [takeBack, setTakeBack] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const list = useMemo(() => letters.data ?? [], [letters.data]);

  // Notes are read as soon as they are on screen; letters and capsules when opened.
  const unreadNotes = useMemo(() => (me ? unread(list, me.id).filter((l) => l.kind === 'note') : []), [list, me]);
  useEffect(() => {
    if (unreadNotes.length && !markRead.isPending) markRead.mutate(unreadNotes.map((l) => l.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadNotes.map((l) => l.id).join()]);

  function sendNote() {
    const body = text.trim();
    if (!body) return;
    send.mutate({ kind: 'note', body }, { onSuccess: () => setText(''), onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }) });
  }

  return (
    <Screen back sticker="💌" title={t('letters.title')} eyebrow={t('letters.eyebrow')} scroll={false} contentStyle={{ paddingBottom: insets.bottom + space[3], gap: space[3] }}>
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <ComposeTile label={t('letters.write')} icon={PenLine} tint={accents.rose} onPress={() => router.push({ pathname: '/letters/write', params: { kind: 'letter' } })} testID="write-letter" />
        <ComposeTile
          label={t('letters.kind.capsule')}
          icon={Hourglass}
          tint={accents.lavender}
          onPress={() => router.push({ pathname: '/letters/write', params: { kind: 'capsule' } })}
          testID="write-capsule"
        />
        <ComposeTile
          label={t('letters.kind.surprise')}
          icon={Gift}
          tint={accents.peach}
          onPress={() => router.push({ pathname: '/letters/write', params: { kind: 'surprise' } })}
          testID="write-surprise"
        />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, gap: space[3] }} keyboardVerticalOffset={insets.top + 60}>
        {letters.isPending ? (
          <OrbitLoader />
        ) : letters.isError ? (
          <ErrorState message={t(errorKey(letters.error))} retryLabel={t('common.retry')} onRetry={() => void letters.refetch()} />
        ) : (
          <ScrollView
            ref={scroll}
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: space[3], paddingVertical: space[2] }}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2] }}>
              <Lock size={13} color={colors.textSubtle} />
              <Text variant="caption" tone="subtle" align="center">
                {t('letters.privacy')}
              </Text>
            </View>
            {list.length === 0 ? <EmptyState sticker="💌" title={t('letters.emptyTitle')} body={t('letters.emptyBody', { name })} /> : null}
            {list.map((l, i) => {
              const newDay = i === 0 || dayOf(list[i - 1].created_at) !== dayOf(l.created_at);
              const mine = l.sender_id === me?.id;
              return (
                <Fragment key={l.id}>
                  {newDay ? (
                    <Text variant="overline" tone="subtle" align="center" style={{ marginTop: space[2] }}>
                      {dates.day(l.created_at)}
                    </Text>
                  ) : null}
                  <LetterBubble letter={l} mine={mine} onOpen={() => router.push(`/letters/${l.id}`)} onLongPress={mine ? () => setTakeBack(l.id) : undefined} />
                </Fragment>
              );
            })}
          </ScrollView>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[2] }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('letters.notePlaceholder', { name })}
            placeholderTextColor={colors.textSubtle}
            accessibilityLabel={t('letters.noteLabel', { name })}
            multiline
            maxLength={1000}
            testID="note-input"
            style={{
              flex: 1,
              minHeight: 48,
              maxHeight: 140,
              borderRadius: radius.lg,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
              color: colors.text,
              paddingHorizontal: space[4],
              paddingVertical: space[3],
              fontSize: 16,
              textAlign: 'auto',
            }}
          />
          {text.trim() ? null : <IconButton icon={Mic} label={t('voice.add')} onPress={() => setRecording(true)} testID="note-voice" />}
          <IconButton icon={Send} label={t('letters.send')} tone="primary" mirror={i18n.dir() === 'rtl'} disabled={!text.trim() || send.isPending} onPress={sendNote} testID="note-send" />
        </View>
      </KeyboardAvoidingView>

      <Sheet open={recording} onClose={() => !send.isPending && setRecording(false)} title={t('voice.title')}>
        <VoiceRecorder
          doneLabel={t('letters.send')}
          onDone={(voice) => send.mutate({ kind: 'note', body: '', voice }, { onSuccess: () => setRecording(false), onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }) })}
        />
      </Sheet>

      <Sheet open={takeBack !== null} onClose={() => setTakeBack(null)} title={t('letters.takeBackTitle')}>
        <Text tone="muted">{t('letters.takeBackBody', { name })}</Text>
        <Button
          label={t('letters.takeBack')}
          variant="danger"
          full
          loading={remove.isPending}
          onPress={() =>
            takeBack &&
            remove.mutate(
              { id: takeBack, voice_path: list.find((l) => l.id === takeBack)?.voice_path ?? null },
              { onSuccess: () => setTakeBack(null), onError: (e) => toast({ title: t(errorKey(e)), tone: 'danger' }) },
            )
          }
          testID="confirm-take-back"
        />
      </Sheet>
    </Screen>
  );
}

/** One of the three ways to write: a small tile with its own colour, so all three fit on a phone in every language. */
function ComposeTile({ label, icon: Icon, tint, onPress, testID }: { label: string; icon: LucideIcon; tint: (typeof accents)[keyof typeof accents]; onPress: () => void; testID: string }) {
  const { dark } = useTheme();
  return (
    <Tap onPress={onPress} pressScale={0.96} accessibilityRole="button" accessibilityLabel={label} style={{ flex: 1 }} testID={testID}>
      <View style={{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: space[3], paddingHorizontal: space[2], borderRadius: radius.lg, backgroundColor: dark ? tint.ink : tint.soft }}>
        <Icon size={20} color={dark ? '#FFFFFF' : tint.ink} />
        <Text variant="label" align="center" color={dark ? '#FFFFFF' : tint.ink} numberOfLines={2}>
          {label}
        </Text>
      </View>
    </Tap>
  );
}
