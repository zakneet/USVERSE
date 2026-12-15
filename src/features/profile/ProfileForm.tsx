import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Chip, Field, Surface, Text } from '@/design/components';
import { normalizeAvatar } from '@/design/components/avatar-spec';
import { space, type AccentName } from '@/design/tokens';
import { useSession } from '@/features/session/store';
import { deviceTimeZone, LANG_CODES, LANGUAGES, setLanguage, type Lang } from '@/i18n';
import { errorKey } from '@/lib/errors';
import type { Presentation } from '@/lib/types';
import { AvatarBuilder } from './AvatarBuilder';

/** Shared by onboarding and "Edit profile": two independent identities. */
export function ProfileForm({ submitLabel, onDone }: { submitLabel: string; onDone?: () => void }) {
  const { t, i18n } = useTranslation();
  const profile = useSession((s) => s.profile)!;
  const patchProfile = useSession((s) => s.patchProfile);
  const reload = useSession((s) => s.reload);
  const [name, setName] = useState(profile.display_name);
  const [nickname, setNickname] = useState(profile.nickname ?? '');
  const [pronouns, setPronouns] = useState(profile.pronouns ?? '');
  const [presentation, setPresentation] = useState<Presentation>(profile.presentation);
  const [accent, setAccent] = useState<AccentName>(profile.accent);
  const [avatar, setAvatar] = useState(normalizeAvatar(profile.avatar, profile.id.charCodeAt(0)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await patchProfile({
        display_name: name.trim(),
        nickname: nickname.trim() || null,
        pronouns: pronouns.trim() || null,
        presentation,
        accent,
        avatar,
        locale: i18n.language,
        timezone: profile.timezone === 'UTC' ? deviceTimeZone() : profile.timezone,
        onboarded: true,
      });
      await reload();
      onDone?.();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(false);
    }
  }

  const presentations: { v: Presentation; label: string }[] = [
    { v: 'girl', label: t('profile.presentation.girl') },
    { v: 'boy', label: t('profile.presentation.boy') },
    { v: 'neutral', label: t('profile.presentation.neutral') },
    { v: null, label: t('profile.presentation.none') },
  ];

  return (
    <View style={{ gap: space[5] }}>
      <Surface style={{ gap: space[4] }}>
        <AvatarBuilder spec={avatar} onChange={setAvatar} accent={accent} onAccent={setAccent} />
      </Surface>
      <Surface style={{ gap: space[4] }}>
        <Field label={t('profile.name')} value={name} onChangeText={setName} maxLength={60} testID="profile-name" />
        <Field label={t('profile.nickname')} value={nickname} onChangeText={setNickname} maxLength={40} hint={t('profile.nicknameHint')} />
        <Field label={t('profile.pronouns')} value={pronouns} onChangeText={setPronouns} maxLength={30} placeholder={t('profile.pronounsPlaceholder')} />
        <View style={{ gap: space[2] }}>
          <Text variant="label" tone="muted">
            {t('profile.presentationLabel')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {presentations.map((p) => (
              <Chip key={String(p.v)} label={p.label} selected={presentation === p.v} onPress={() => setPresentation(p.v)} />
            ))}
          </View>
          <Text variant="caption" tone="subtle">
            {t('profile.presentationHint')}
          </Text>
        </View>
        <View style={{ gap: space[2] }}>
          <Text variant="label" tone="muted">
            {t('settings.language')}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
            {LANG_CODES.map((l) => (
              <Chip key={l} label={LANGUAGES[l].name} selected={i18n.language === l} onPress={() => void setLanguage(l as Lang)} />
            ))}
          </View>
        </View>
      </Surface>
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button label={submitLabel} size="lg" onPress={save} loading={busy} disabled={!name.trim()} full testID="profile-save" />
    </View>
  );
}
