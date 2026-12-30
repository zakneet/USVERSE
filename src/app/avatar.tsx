import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Screen, Text, toast } from '@/design/components';
import { normalizeAvatar } from '@/design/components/avatar-spec';
import { AvatarMaker, type AvatarDraft } from '@/features/profile/AvatarMaker';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';

/** My avatar: from a photo of me, or by hand. */
export default function MyAvatar() {
  const { t } = useTranslation();
  const me = useSession((s) => s.profile)!;
  const patchProfile = useSession((s) => s.patchProfile);
  const [draft, setDraft] = useState<AvatarDraft>(() => ({ avatar: normalizeAvatar(me.avatar, me.id.charCodeAt(0)), accent: me.accent, presentation: me.presentation }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await patchProfile({ ...draft, avatar: { ...draft.avatar, made: draft.avatar.made ?? 'kept' } });
      toast({ title: t('avatarMaker.saved'), tone: 'love' });
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      setError(t(errorKey(e)));
      setBusy(false);
    }
  }

  return (
    <Screen back title={t('avatarMaker.title')} plain>
      <AvatarMaker draft={draft} onChange={(d) => setDraft((was) => ({ ...was, ...d }))} />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button label={t('avatarMaker.save')} size="lg" full onPress={save} loading={busy} testID="avatar-save" />
    </Screen>
  );
}
