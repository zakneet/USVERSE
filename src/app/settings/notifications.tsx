import { Image } from 'expo-image';
import { BellOff, BellRing, Dices, Eye, Heart, RotateCcw, Send, Sparkles } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, View } from 'react-native';
import { Button, OrbitLoader, Screen, Surface, SwitchRow, Text, toast } from '@/design/components';
import { useTheme } from '@/design/theme';
import { radius, space } from '@/design/tokens';
import { deviceState, sendTest, turnOff, turnOn, type DeviceState } from '@/features/notifications/push';
import { useSession } from '@/features/session/store';
import { isolate } from '@/i18n/format';
import { errorKey } from '@/lib/errors';
import type { Profile } from '@/lib/types';

const icon = require('../../../assets/images/icon.png');

const NOTE: Partial<Record<DeviceState | 'not-ready', string>> = {
  blocked: 'notifications.blocked',
  unsupported: 'notifications.unsupported',
  'install-first': 'notifications.installFirst',
  'native-unavailable': 'notifications.nativeUnavailable',
  'not-ready': 'notifications.notReady',
};

/** Each partner decides what reaches their own lock screen, device by device. */
export default function NotificationSettings() {
  const { t } = useTranslation();
  const { colors, accent, rtl } = useTheme();
  const me = useSession((s) => s.profile);
  const partner = useSession((s) => s.partner);
  const patchProfile = useSession((s) => s.patchProfile);
  const [state, setState] = useState<DeviceState | 'not-ready' | null>(null);
  const [busy, setBusy] = useState(false);
  const name = partner?.nickname || partner?.display_name || '';

  const refresh = useCallback(() => {
    void deviceState()
      .then(setState)
      .catch(() => setState('unsupported'));
  }, []);
  useEffect(() => {
    refresh();
    // Coming back from the phone's settings may have changed the permission.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  if (!me || state === null) {
    return (
      <Screen back eyebrow={t('settings.title')} title={t('notifications.title')}>
        <OrbitLoader />
      </Screen>
    );
  }

  const set = (patch: Partial<Profile>) => void patchProfile(patch).catch((e) => toast({ title: t(errorKey(e)), tone: 'danger' }));
  const fail = (e: unknown) => toast({ title: t(errorKey(e)), tone: 'danger' });

  async function enable() {
    setBusy(true);
    try {
      const next = await turnOn();
      setState(next);
      if (next === 'on') toast({ title: t('notifications.enabled'), tone: 'love' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function disable() {
    setBusy(true);
    try {
      await turnOff();
      setState('off');
      toast({ title: t('notifications.disabled') });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    setBusy(true);
    try {
      const sent = await sendTest();
      toast({ title: sent ? t('notifications.testSent') : t('notifications.testNone'), tone: sent ? 'love' : 'warning' });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const note = NOTE[state];
  const example = me.notification_previews ? t('nudges.received', { name: isolate(name || t('house.partner')), what: t('nudges.kind.hug') }) : t('push.generic');

  return (
    <Screen back eyebrow={t('settings.title')} title={t('notifications.title')}>
      <Text tone="muted">{t('notifications.intro', { name: isolate(name || t('house.partner')) })}</Text>

      <Surface style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: state === 'on' ? accent.soft : colors.surfaceSunken }}>
            {state === 'on' ? <BellRing size={20} color={accent.ink} /> : <BellOff size={20} color={colors.textMuted} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label" tone="muted">
              {t('notifications.device')}
            </Text>
            <Text variant="bodyStrong" testID="push-state">
              {state === 'on' ? t('notifications.on') : t('notifications.off')}
            </Text>
          </View>
        </View>
        {note ? (
          <Text variant="caption" tone="muted" testID="push-note">
            {t(note)}
          </Text>
        ) : null}
        {state === 'on' ? (
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            <Button label={t('notifications.test')} icon={Send} mirror={rtl} variant="soft" size="sm" loading={busy} onPress={test} testID="push-test" />
            <Button label={t('notifications.turnOff')} variant="ghost" size="sm" disabled={busy} onPress={disable} testID="push-off" />
          </View>
        ) : state === 'off' || state === 'not-ready' ? (
          <Button label={t('notifications.turnOn')} icon={BellRing} loading={busy} onPress={enable} testID="push-on" />
        ) : state === 'blocked' ? (
          <Button label={t('notifications.recheck')} icon={RotateCcw} variant="ghost" size="sm" onPress={refresh} testID="push-recheck" />
        ) : null}
      </Surface>

      <Text variant="overline" tone="muted">
        {t('notifications.what')}
      </Text>
      <Surface padded={false} style={{ paddingHorizontal: space[4], paddingVertical: space[2] }}>
        <SwitchRow icon={Heart} title={t('notifications.love')} subtitle={t('notifications.loveHint')} value={me.push_love} onChange={(v) => set({ push_love: v })} />
        <SwitchRow icon={Dices} title={t('notifications.play')} subtitle={t('notifications.playHint')} value={me.push_play} onChange={(v) => set({ push_play: v })} />
        <SwitchRow icon={Sparkles} title={t('notifications.plans')} subtitle={t('notifications.plansHint')} value={me.push_plans} onChange={(v) => set({ push_plans: v })} />
      </Surface>

      <Surface padded={false} style={{ paddingHorizontal: space[4], paddingVertical: space[2] }}>
        <SwitchRow icon={Eye} title={t('settings.previews')} subtitle={t('settings.previewsHint')} value={me.notification_previews} onChange={(v) => set({ notification_previews: v })} />
      </Surface>

      <Text variant="overline" tone="muted">
        {t('notifications.preview')}
      </Text>
      <View
        accessible
        accessibilityLabel={`USVERSE. ${example}`}
        testID="push-preview"
        style={{ flexDirection: 'row', gap: space[3], alignItems: 'center', padding: space[3], borderRadius: radius.lg, backgroundColor: colors.surfaceSunken }}
      >
        <Image source={icon} style={{ width: 38, height: 38, borderRadius: 9 }} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">USVERSE</Text>
          <Text variant="caption">{example}</Text>
        </View>
      </View>
    </Screen>
  );
}
