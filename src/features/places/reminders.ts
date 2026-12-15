import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';
import { useFolders, useItemCounts, useReminderPrefs } from '@/features/couple/api';
import { useSession } from '@/features/session/store';
import { formatCalendarDate, todayIn } from '@/i18n/format';
import { planReminders } from './rewind';

const isNative = Platform.OS !== 'web';

if (isNative) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export async function notificationsAllowed() {
  if (!isNative) return false;
  const s = await Notifications.getPermissionsAsync();
  return s.granted;
}

export async function askNotifications() {
  if (!isNative) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const res = await Notifications.requestPermissionsAsync();
  return res.granted;
}

/**
 * Keeps this person's memory reminders scheduled on this device. Each partner
 * has their own cadence and time; content respects their preview setting.
 */
export function useMemoryReminderScheduler() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const me = useSession((s) => s.profile);
  const { data: prefs } = useReminderPrefs();
  const { data: folders } = useFolders();
  const { data: counts } = useItemCounts();

  useEffect(() => {
    if (!isNative) return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    });
    return () => sub.remove();
  }, [router]);

  useEffect(() => {
    if (!isNative || !prefs || !folders || !counts || !me) return;
    let cancelled = false;
    (async () => {
      if (!(await notificationsAllowed())) return;
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      await Promise.all(
        scheduled
          .filter((n) => n.content.data?.usverse === 'memory')
          .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
      );
      if (cancelled) return;
      const plan = planReminders(
        prefs,
        folders.map((f) => ({ id: f.id, title: f.title, visited_on: f.visited_on, place_name: f.place_name, count: counts.get(f.id)?.total ?? 0 })),
        new Date(),
        todayIn(me.timezone),
        [...me.id].reduce((a, c) => a + c.charCodeAt(0), 0),
      );
      for (const p of plan) {
        const preview = me.notification_previews;
        const date = formatCalendarDate(p.folder.visited_on, i18n.language, 'medium');
        const title = !preview
          ? t('reminders.privateTitle')
          : p.kind === 'onthisday'
            ? t('reminders.onThisDayTitle', { count: p.years })
            : t('reminders.rewindTitle', { title: p.folder.title });
        const body = !preview
          ? t('reminders.privateBody')
          : t('reminders.rewindBody', { date, place: p.folder.place_name ?? p.folder.title, count: p.folder.count });
        await Notifications.scheduleNotificationAsync({
          content: { title, body, data: { usverse: 'memory', url: `/folder/${p.folder.id}?rewind=1` } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.at },
        });
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [prefs, folders, counts, me, t, i18n.language]);
}
