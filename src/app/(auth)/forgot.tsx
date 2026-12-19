import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Field, Screen, Surface, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import { CodeField, codeReady, isolate, ResendButton } from '@/features/session/EmailCode';
import { errorKey } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** A new password with a code sent by email. The answer never says whether an account uses the address. */
export default function Forgot() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const address = email.trim();
  const ready = codeReady(code) && password.length >= 8;

  async function send() {
    const { error: err } = await supabase.auth.resetPasswordForEmail(address);
    if (err) throw err;
  }

  async function ask() {
    if (!EMAIL.test(address) || busy) return;
    setBusy(true);
    setError(null);
    try {
      await send();
      setSent(true);
    } catch (err) {
      setError(t(errorKey(err)));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    // The code signs in for this one change; the app opens once it is saved.
    const { error: err } = await supabase.auth.verifyOtp({ email: address, token: code, type: 'recovery' });
    if (err) {
      setBusy(false);
      setError(t(errorKey(err)));
      return;
    }
    const { error: pwErr } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (pwErr) toast({ title: t('auth.passwordNotSaved'), body: t(errorKey(pwErr)), tone: 'danger' });
    else toast({ title: t('auth.passwordSaved'), tone: 'love' });
  }

  return (
    <Screen back eyebrow={t('brand.name')} title={t('auth.forgotTitle')} sticker="🔑">
      <Text tone="muted">{sent ? t('auth.resetCodeBody', { email: isolate(address) }) : t('auth.forgotBody')}</Text>
      <Surface style={{ gap: space[4] }}>
        {sent ? (
          <>
            <CodeField value={code} onChange={setCode} />
            <Field
              label={t('auth.newPassword')}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoComplete="new-password"
              textContentType="newPassword"
              hint={t('auth.passwordHint')}
              error={password.length > 0 && password.length < 8 ? t('auth.passwordHint') : null}
              onSubmitEditing={save}
              testID="new-password"
            />
          </>
        ) : (
          <Field
            label={t('auth.email')}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            onSubmitEditing={ask}
            testID="email"
          />
        )}
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        {sent ? (
          <>
            <Button label={t('auth.savePassword')} onPress={save} loading={busy} disabled={!ready} full testID="save" />
            <ResendButton send={send} />
          </>
        ) : (
          <Button label={t('auth.sendResetCode')} onPress={ask} loading={busy} disabled={!EMAIL.test(address)} full testID="send" />
        )}
      </Surface>
      {sent ? (
        <View style={{ alignItems: 'center', gap: space[2] }}>
          <Text variant="caption" tone="subtle" align="center">
            {t('auth.spamHint')}
          </Text>
          <Button
            variant="ghost"
            size="sm"
            label={t('auth.otherEmail')}
            onPress={() => {
              setSent(false);
              setCode('');
              setError(null);
            }}
          />
        </View>
      ) : null}
    </Screen>
  );
}
