import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Download, Eye, HeartCrack, KeyRound, ShieldCheck, UserX } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';
import { Button, Field, ListRow, Screen, Sheet, Surface, SwitchRow, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { space } from '@/design/tokens';
import { purgeAllMyMedia, wipeDeviceVault } from '@/features/places/media';
import { useSession } from '@/features/session/store';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Danger = 'close' | 'delete' | null;

export default function PrivacySettings() {
  const { t } = useTranslation();
  const { colors, accent } = useTheme();
  const me = useSession((s) => s.profile);
  const couple = useSession((s) => s.couple);
  const patchProfile = useSession((s) => s.patchProfile);
  const reload = useSession((s) => s.reload);
  const signOut = useSession((s) => s.signOut);
  const [exporting, setExporting] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [danger, setDanger] = useState<Danger>(null);
  const [typed, setTyped] = useState('');
  const [dangerBusy, setDangerBusy] = useState(false);

  async function exportData() {
    setExporting(true);
    try {
      const { data, error } = await supabase.rpc('export_my_data');
      if (error) throw error;
      const json = JSON.stringify(data, null, 2);
      const name = `usverse-export-${new Date().toISOString().slice(0, 10)}.json`;
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      } else {
        const file = new File(Paths.cache, name);
        if (file.exists) file.delete();
        file.create();
        await file.write(json);
        await Sharing.shareAsync(file.uri, { mimeType: 'application/json', dialogTitle: t('settings.exportTitle'), UTI: 'public.json' });
      }
      toast({ title: t('settings.exportReady') });
    } catch (e) {
      toast({ title: t(errorKey(e)), tone: 'danger' });
    } finally {
      setExporting(false);
    }
  }

  async function changePassword() {
    if (pw.length < 8 || pw !== pw2) return;
    setPwBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setPwBusy(false);
    if (error) toast({ title: t(errorKey(error)), tone: 'danger' });
    else {
      toast({ title: t('settings.passwordChanged') });
      setPw('');
      setPw2('');
      setPwOpen(false);
    }
  }

  const word = danger === 'close' ? t('settings.closeWord') : t('settings.deleteWord');
  const matches = typed.trim().toLocaleUpperCase() === word.toLocaleUpperCase();

  async function runDanger() {
    if (!danger || !matches) return;
    setDangerBusy(true);
    try {
      // Our own uploads go first: once the space is gone we lose the right to them.
      await purgeAllMyMedia();
      await wipeDeviceVault();
      if (danger === 'close') {
        const { error } = await supabase.rpc('close_couple_space', { p_confirm: 'CLOSE' });
        if (error) throw error;
        setDanger(null);
        await reload();
      } else {
        const { error } = await supabase.rpc('delete_my_account', { p_confirm: 'DELETE' });
        if (error) throw error;
        setDanger(null);
        await signOut();
      }
    } catch (e) {
      toast({ title: t(errorKey(e)), tone: 'danger' });
    } finally {
      setDangerBusy(false);
      setTyped('');
    }
  }

  return (
    <Screen back eyebrow={t('settings.title')} title={t('settings.privacy')}>
      <Surface tone="paper" style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
          <ShieldCheck size={20} color={accent.ink} />
          <Text variant="subhead">{t('settings.promiseTitle')}</Text>
        </View>
        {(['promise1', 'promise2', 'promise3', 'promise4'] as const).map((k) => (
          <Text key={k} variant="caption" style={{ lineHeight: 20 }}>
            {'•  '}
            {t(`settings.${k}`)}
          </Text>
        ))}
      </Surface>

      {me ? (
        <Surface>
          <SwitchRow
            icon={Eye}
            title={t('settings.previews')}
            subtitle={t('settings.previewsHint')}
            value={me.notification_previews}
            onChange={(v) => void patchProfile({ notification_previews: v }).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }))}
          />
        </Surface>
      ) : null}

      <Surface padded={false}>
        <ListRow icon={Download} title={t('settings.export')} subtitle={exporting ? t('common.working') : t('settings.exportHint')} onPress={exporting ? undefined : exportData} />
        <ListRow icon={KeyRound} title={t('settings.changePassword')} onPress={() => setPwOpen(true)} />
      </Surface>

      <Text variant="overline" tone="muted">
        {t('settings.dangerZone')}
      </Text>
      <Surface padded={false}>
        {couple ? <ListRow icon={HeartCrack} danger title={t('settings.closeSpace')} subtitle={t('settings.closeSpaceHint')} onPress={() => setDanger('close')} /> : null}
        <ListRow icon={UserX} danger title={t('settings.deleteAccount')} subtitle={t('settings.deleteAccountHint')} onPress={() => setDanger('delete')} />
      </Surface>

      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} title={t('settings.changePassword')}>
        <Field label={t('auth.newPassword')} value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" hint={t('auth.passwordHint')} />
        <Field
          label={t('auth.confirmPassword')}
          value={pw2}
          onChangeText={setPw2}
          secureTextEntry
          autoComplete="new-password"
          error={pw2 && pw !== pw2 ? t('auth.passwordMismatch') : null}
        />
        <Button label={t('common.save')} disabled={pw.length < 8 || pw !== pw2} loading={pwBusy} onPress={changePassword} />
      </Sheet>

      <Sheet open={danger !== null} onClose={() => (dangerBusy ? undefined : setDanger(null))} title={danger === 'close' ? t('settings.closeSpace') : t('settings.deleteAccount')}>
        <Text>{danger === 'close' ? t('settings.closeSpaceBody') : t('settings.deleteAccountBody')}</Text>
        <Text variant="caption" tone="muted">
          {t('settings.localWipe')}
        </Text>
        <Field label={t('settings.typeToConfirm', { word })} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
        <Button
          label={danger === 'close' ? t('settings.closeSpaceConfirm') : t('settings.deleteAccountConfirm')}
          variant="danger"
          disabled={!matches}
          loading={dangerBusy}
          onPress={runDanger}
        />
        <Text variant="caption" tone="muted" style={{ color: colors.textSubtle }}>
          {t('settings.irreversible')}
        </Text>
      </Sheet>
    </Screen>
  );
}
