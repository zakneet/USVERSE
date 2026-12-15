import * as Linking from 'expo-linking';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Field, Screen, Surface, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export default function SignIn() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!email.trim() || !password) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(t(errorKey(err)));
  }

  async function forgot() {
    if (!email.trim()) {
      setError(t('auth.enterEmailFirst'));
      return;
    }
    const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: Linking.createURL('/settings/privacy'),
    });
    if (err) setError(t(errorKey(err)));
    else toast({ title: t('auth.resetSent'), body: email.trim() });
  }

  return (
    <Screen back eyebrow={t('brand.name')} title={t('auth.signInTitle')}>
      <Surface style={{ gap: space[4] }}>
        <Field
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          testID="email"
        />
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
        <Button label={t('auth.signIn')} onPress={submit} loading={busy} disabled={!email || !password} full testID="submit" />
        <Button label={t('auth.forgot')} variant="ghost" size="sm" onPress={forgot} />
      </Surface>
    </Screen>
  );
}
