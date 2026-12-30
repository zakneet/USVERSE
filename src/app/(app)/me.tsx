import { router } from 'expo-router';
import { BellRing, Camera, Images, Languages, LogOut, Moon, NotebookPen, PencilLine, ShieldCheck, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Avatar, Button, Chip, Field, ListRow, Screen, Segmented, Sheet, Surface, Text, toast } from '@/design/components';
import { useTheme, type SchemePref } from '@/design/theme';
import { space } from '@/design/tokens';
import { levelFor } from '@/features/universe/progress';
import { useSession } from '@/features/session/store';
import { formatCalendarDate } from '@/i18n/format';
import { LANG_CODES, LANGUAGES, setLanguage, type Lang } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export default function Me() {
  const { t, i18n } = useTranslation();
  const { pref, setPref, accent } = useTheme();
  const me = useSession((s) => s.profile)!;
  const partner = useSession((s) => s.partner);
  const couple = useSession((s) => s.couple);
  const world = useSession((s) => s.world);
  const setCouple = useSession((s) => s.setCouple);
  const patchProfile = useSession((s) => s.patchProfile);
  const signOut = useSession((s) => s.signOut);
  const [coupleOpen, setCoupleOpen] = useState(false);
  const [coupleName, setCoupleName] = useState(couple?.name ?? '');
  const [langOpen, setLangOpen] = useState(false);

  async function saveCoupleName() {
    if (!couple) return;
    const { data, error } = await supabase
      .from('couples')
      .update({ name: coupleName.trim() || null })
      .eq('id', couple.id)
      .select()
      .single();
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      setCouple(data);
      setCoupleOpen(false);
    }
  }

  async function chooseLanguage(lang: Lang) {
    await setLanguage(lang);
    setLangOpen(false);
    void patchProfile({ locale: lang }).catch(() => undefined);
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: space[2], paddingTop: space[4] }}>
        <Avatar spec={me.avatar} accent={me.accent} size={112} label={me.display_name} />
        <Text variant="title" align="center">
          {me.display_name}
        </Text>
        {me.nickname || me.pronouns ? (
          <Text tone="muted" align="center">
            {[me.nickname, me.pronouns].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2] }}>
          <Button label={t('avatarMaker.change')} icon={Camera} size="sm" onPress={() => router.push('/avatar')} testID="me-avatar" />
          <Button label={t('settings.editProfile')} icon={PencilLine} variant="soft" size="sm" onPress={() => router.push('/settings/profile')} />
        </View>
      </View>

      {couple ? (
        <Surface tone="paper" style={{ gap: space[3] }}>
          <Text variant="overline" tone="muted">
            {t('settings.ourSpace')}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            {partner ? <Avatar spec={partner.avatar} accent={partner.accent} size={56} seed={3} label={partner.display_name} /> : null}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="subhead">{couple.name || t('settings.unnamedSpace')}</Text>
              <Text variant="caption" tone="muted">
                {partner ? t('settings.withPartner', { name: partner.nickname || partner.display_name }) : ''}
                {couple.started_on ? ` · ${t('settings.since', { date: formatCalendarDate(couple.started_on, i18n.language) })}` : ''}
              </Text>
            </View>
            <Button label={t('common.rename')} variant="ghost" size="sm" onPress={() => setCoupleOpen(true)} />
          </View>
          {world ? (
            <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
              <Chip icon={Sparkles} label={t('universe.sparks', { count: world.sparks })} />
              <Chip label={t('universe.level', { n: levelFor(world.sparks) })} />
            </View>
          ) : null}
        </Surface>
      ) : null}

      <Surface padded={false} style={{ paddingHorizontal: space[4], paddingVertical: space[2] }}>
        <ListRow icon={NotebookPen} title={t('notes.title')} subtitle={t('notes.subtitle')} onPress={() => router.push('/settings/notes')} />
        <ListRow icon={BellRing} title={t('notifications.title')} subtitle={t('notifications.subtitle')} onPress={() => router.push('/settings/notifications')} />
        <ListRow icon={Images} title={t('reminders.title')} subtitle={t('reminders.subtitle')} onPress={() => router.push('/settings/reminders')} />
        <ListRow icon={ShieldCheck} title={t('settings.privacy')} subtitle={t('settings.privacySubtitle')} onPress={() => router.push('/settings/privacy')} />
        <ListRow icon={Languages} title={t('settings.language')} subtitle={LANGUAGES[(i18n.language as Lang) ?? 'en']?.name} onPress={() => setLangOpen(true)} />
      </Surface>

      <Surface style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Moon size={18} color={accent.ink} />
          <Text variant="bodyStrong">{t('settings.appearance')}</Text>
        </View>
        <Segmented<SchemePref>
          value={pref}
          onChange={setPref}
          options={[
            { value: 'system', label: t('settings.themeSystem') },
            { value: 'light', label: t('settings.themeLight') },
            { value: 'dark', label: t('settings.themeDark') },
          ]}
        />
      </Surface>

      <Button label={t('settings.signOut')} icon={LogOut} variant="ghost" onPress={signOut} />

      <Sheet open={coupleOpen} onClose={() => setCoupleOpen(false)} title={t('settings.nameSpace')}>
        <Field label={t('settings.spaceName')} value={coupleName} onChangeText={setCoupleName} maxLength={60} placeholder={t('settings.spaceNamePlaceholder')} />
        <Button label={t('common.save')} onPress={saveCoupleName} />
      </Sheet>

      <Sheet open={langOpen} onClose={() => setLangOpen(false)} title={t('settings.language')}>
        {LANG_CODES.map((code) => (
          <ListRow key={code} title={LANGUAGES[code].name} subtitle={code === i18n.language ? t('common.current') : undefined} onPress={() => chooseLanguage(code)} />
        ))}
      </Sheet>
    </Screen>
  );
}
