import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Screen, Surface, Text } from '@/design/components';
import { space } from '@/design/tokens';
import { ConfirmEmail, useEmailCodes } from '@/features/session/EmailCode';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const { t } = useTranslation();
  const emailCodes = useEmailCodes();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function submit() {
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    setUnconfirmed(false);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (!err) return;
    if (err.code === 'email_not_confirmed') setUnconfirmed(true);
    else setError(t(errorKey(err)));
  }

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
    setBusy(false);
    if (err) setError(t(errorKey(err)));
    else setConfirming(true);
  }

  if (confirming) {
    return (
      <Screen back eyebrow={t('brand.name')} title={t('auth.checkEmailTitle')} sticker="✉️">
        <ConfirmEmail email={email.trim()} onBack={() => setConfirming(false)} />
      </Screen>
    );
  }

  return (
    <Screen back eyebrow={t('brand.name')} title={t('auth.signInTitle')} sticker="💞">
      <Surface style={{ gap: space[4] }}>
        <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" testID="email" />
        <Field
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
          testID="password"
        />
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        {unconfirmed ? (
          <>
            <Text tone="danger" accessibilityLiveRegion="polite">
              {t('auth.notConfirmed')}
            </Text>
            <Button label={t('auth.sendCode')} variant="love" onPress={sendCode} loading={busy} full testID="send-code" />
          </>
        ) : (
          <Button label={t('auth.signIn')} onPress={submit} loading={busy} disabled={!email || !password} full testID="submit" />
        )}
        {emailCodes ? (
          <Button label={t('auth.forgot')} variant="ghost" size="sm" testID="forgot" onPress={() => router.push({ pathname: '/(auth)/forgot', params: email.trim() ? { email: email.trim() } : {} })} />
        ) : null}
      </Surface>
    </Screen>
  );
}
