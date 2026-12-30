import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Sheet, Text, toast } from '@/design/components';
import { normalizeAvatar } from '@/design/components/avatar-spec';
import { radius, space } from '@/design/tokens';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { canRead } from './photo/reader';

const ASKED = 'usverse.avatar.asked';

/**
 * Accounts from before avatars could look like somebody are asked once: a photo,
 * or the avatar they have. Closing it is an answer too: Me keeps the way in.
 */
export function AvatarQuestion({ ready }: { ready: boolean }) {
  const { t } = useTranslation();
  const me = useSession((s) => s.profile)!;
  const patchProfile = useSession((s) => s.patchProfile);
  const [due, setDue] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const unasked = canRead() && normalizeAvatar(me.avatar).made === null;

  useEffect(() => {
    if (!unasked) return setDue(false);
    let gone = false;
    AsyncStorage.getItem(ASKED).then(
      (v) => !gone && setDue(v !== me.id),
      () => !gone && setDue(true),
    );
    return () => {
      gone = true;
    };
  }, [unasked, me.id]);

  useEffect(() => {
    if (!due || !ready || open) return;
    const timer = setTimeout(() => setOpen(true), 900);
    return () => clearTimeout(timer);
  }, [due, ready, open]);

  const close = () => {
    setOpen(false);
    setDue(false);
    void AsyncStorage.setItem(ASKED, me.id).catch(() => undefined);
  };
  async function keep() {
    setBusy(true);
    try {
      await patchProfile({ avatar: { ...normalizeAvatar(me.avatar, me.id.charCodeAt(0)), made: 'kept' } });
      close();
    } catch (e) {
      toast({ title: t(errorKey(e)), tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={close} title={t('avatarMaker.ask.title')}>
      <Image
        source={require('../../../assets/avatar/examples.webp')}
        contentFit="cover"
        style={{ width: '100%', aspectRatio: 2, borderRadius: radius.lg }}
        accessibilityLabel={t('avatarMaker.ask.picture')}
      />
      <Text>{t('avatarMaker.ask.body')}</Text>
      <View style={{ gap: space[2] }}>
        <Button
          full
          size="lg"
          icon={Camera}
          label={t('avatarMaker.ask.photo')}
          onPress={() => {
            close();
            router.push('/avatar');
          }}
          testID="avatar-ask-photo"
        />
        <Button full variant="soft" label={t('avatarMaker.ask.keep')} onPress={keep} loading={busy} testID="avatar-ask-keep" />
      </View>
      <Text variant="caption" tone="muted" align="center">
        {t('avatarMaker.privacy')} {t('avatarMaker.ask.later')}
      </Text>
    </Sheet>
  );
}
