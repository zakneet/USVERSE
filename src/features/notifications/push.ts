import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';

/**
 * Push notifications for this device. On the web (the installed home-screen
 * app) they use Web Push and the service worker in public/sw.js; in a native
 * build they use Expo's push service. Either way the server only ever sends
 * what supabase/functions/_shared/push-messages.ts allows.
 */

export type PushEvent = 'nudge' | 'letter' | 'game' | 'turn' | 'parallel' | 'match' | 'date' | 'dream' | 'comment' | 'place' | 'song' | 'love';
export type DeviceState = 'on' | 'off' | 'blocked' | 'unsupported' | 'install-first' | 'native-unavailable';

const web = Platform.OS === 'web';
const base = (Constants.expoConfig?.experiments?.baseUrl ?? '').replace(/\/$/, '');
const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;

function webSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/** iPhone and iPad only allow web push for apps added to the Home Screen. */
function needsInstall() {
  if (typeof navigator === 'undefined') return false;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

async function webRegistration() {
  return navigator.serviceWorker.getRegistration(`${base}/`);
}

function keyBytes(b64url: string) {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4);
  const raw = atob(b64);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function deviceState(): Promise<DeviceState> {
  if (web) {
    if (needsInstall()) return 'install-first';
    if (!webSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    const sub = await (await webRegistration())?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  }
  if (!projectId) return 'native-unavailable';
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return perm.canAskAgain ? 'off' : 'blocked';
  return (await nativeToken()) ? 'on' : 'off';
}

async function nativeToken() {
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  } catch {
    return null;
  }
}

/** Asks for permission, subscribes this device and registers it for this account. */
export async function turnOn(): Promise<DeviceState | 'not-ready'> {
  if (web) {
    if (needsInstall()) return 'install-first';
    if (!webSupported()) return 'unsupported';
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
    const { data, error } = await supabase.functions.invoke<{ publicKey: string | null }>('notify', { body: { action: 'config' } });
    if (error || !data?.publicKey) return 'not-ready';
    await navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` });
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const key = keyBytes(data.publicKey);
    // A subscription made with another server key cannot be reused.
    const current = sub?.options.applicationServerKey;
    if (sub && current && new Uint8Array(current).join() !== key.join()) {
      await sub.unsubscribe();
      sub = null;
    }
    try {
      sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch {
      // Private windows and some browsers have no push service.
      return 'unsupported';
    }
    const json = sub.toJSON();
    const { error: saveError } = await supabase.rpc('save_push_device', { p_token: json.endpoint, p_platform: 'web', p_p256dh: json.keys?.p256dh, p_auth: json.keys?.auth });
    if (saveError) throw saveError;
    return 'on';
  }
  if (!projectId) return 'native-unavailable';
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (current.canAskAgain && (await Notifications.requestPermissionsAsync()).granted);
  if (!granted) return 'blocked';
  const token = await nativeToken();
  if (!token) return 'not-ready';
  const { error } = await supabase.rpc('save_push_device', { p_token: token, p_platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  if (error) throw error;
  return 'on';
}

/** Stops pushes to this device for this account (also used at sign-out). */
export async function turnOff(): Promise<void> {
  if (web) {
    if (!webSupported()) return;
    const sub = await (await webRegistration())?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.rpc('forget_push_device', { p_token: sub.endpoint });
    await sub.unsubscribe();
    return;
  }
  if (!projectId || !(await Notifications.getPermissionsAsync()).granted) return;
  const token = await nativeToken();
  if (token) await supabase.rpc('forget_push_device', { p_token: token });
}

export async function sendTest(): Promise<number> {
  const { data, error } = await supabase.functions.invoke<{ sent: number }>('notify', { body: { action: 'test' } });
  if (error) throw error;
  return data?.sent ?? 0;
}

/**
 * Tells the partner's devices that something happened. Fire and forget: the
 * server checks the event and sends at most one push for it.
 */
export function announce(kind: PushEvent, id: string | number | null | undefined) {
  if (id === null || id === undefined || id === '') return;
  void supabase.functions.invoke('notify', { body: { kind, id: String(id) } }).catch(() => undefined);
}
