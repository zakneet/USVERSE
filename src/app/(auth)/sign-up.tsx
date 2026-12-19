import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Field, Screen, Surface, Text } from '@/design/components';
import { ConfirmEmail } from '@/features/session/EmailCode';
import { space } from '@/design/tokens';
import { deviceTimeZone } from '@/i18n';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function SignUp() {
  const { t, i18n } = useTranslation();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  const valid = name.trim().length > 0 && EMAIL.test(email.trim()) && password.length >= 8;

  async function submit() {
    if (!valid) return;
    setBusy(true);
    setError(null);
    // Language and time zone travel with the sign-up, so the profile starts right even before the email is confirmed.
    const { data, error: err } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim(), locale: i18n.language, timezone: deviceTimeZone() } } });
    setBusy(false);
    if (err) setError(t(errorKey(err)));
    else if (!data.session) setCheckEmail(true);
  }

  if (checkEmail) {
    return (
      <Screen back eyebrow={t('brand.name')} title={t('auth.checkEmailTitle')} sticker="✉️">
        <ConfirmEmail email={email.trim()} onBack={() => setCheckEmail(false)} />
      </Screen>
    );
  }

  return (
    <Screen back eyebrow={t('brand.name')} title={t('auth.signUpTitle')} sticker="💌">
      <Text tone="muted">{t('auth.signUpBody')}</Text>
      <Surface style={{ gap: space[4] }}>
        <Field label={t('auth.name')} value={name} onChangeText={setName} autoComplete="name" textContentType="givenName" maxLength={60} testID="name" />
        <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" testID="email" />
        <Field
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          hint={t('auth.passwordHint')}
          error={password.length > 0 && password.length < 8 ? t('auth.passwordHint') : null}
          testID="password"
          onSubmitEditing={submit}
        />
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button label={t('auth.createAccount')} onPress={submit} loading={busy} disabled={!valid} full testID="submit" />
      </Surface>
      <View style={{ alignItems: 'center' }}>
        <Text variant="caption" tone="subtle" align="center">
          {t('auth.privacyPromise')}
        </Text>
      </View>
    </Screen>
  );
}
