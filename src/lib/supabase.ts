import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as aesjs from 'aes-js';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** False when the app was built without backend configuration. */
export const supabaseConfigured = Boolean(url && anonKey);

/**
 * Whether the server sends sign-up and password codes by email. It does once an
 * email service is set up (see the deploy workflow); until then accounts are
 * confirmed at sign-up and the app offers no email step.
 */
export async function emailCodesOn(): Promise<boolean> {
  if (!url || !anonKey) return false;
  const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anonKey } });
  if (!res.ok) return false;
  const settings = (await res.json()) as { mailer_autoconfirm?: boolean };
  return settings.mailer_autoconfirm === false;
}

/**
 * Session storage for native: the session JSON is AES-256-CTR encrypted in
 * AsyncStorage and the key lives in the OS keychain / keystore (SecureStore
 * has a 2 KB value limit, sessions are larger).
 */
class EncryptedSessionStore {
  private async encrypt(key: string, value: string) {
    const encryptionKey = getRandomBytes(256 / 8);
    const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
    const encrypted = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
    await SecureStore.setItemAsync(key, aesjs.utils.hex.fromBytes(encryptionKey));
    return aesjs.utils.hex.fromBytes(encrypted);
  }

  private async decrypt(key: string, value: string) {
    const hexKey = await SecureStore.getItemAsync(key);
    if (!hexKey) return null;
    const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hexKey), new aesjs.Counter(1));
    return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(value)));
  }

  async getItem(key: string) {
    const encrypted = await AsyncStorage.getItem(key);
    return encrypted ? this.decrypt(key, encrypted) : null;
  }

  async setItem(key: string, value: string) {
    await AsyncStorage.setItem(key, await this.encrypt(key, value));
  }

  async removeItem(key: string) {
    await AsyncStorage.removeItem(key);
    await SecureStore.deleteItemAsync(key);
  }
}

export const supabase = createClient(url ?? 'http://127.0.0.1:54321', anonKey ?? 'not-configured', {
  auth: { storage: Platform.OS === 'web' ? undefined : new EncryptedSessionStore(), autoRefreshToken: true, persistSession: true, detectSessionInUrl: Platform.OS === 'web' },
  realtime: { params: { eventsPerSecond: 20 } },
});

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
