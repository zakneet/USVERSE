import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Button, Field, Surface, Text, toast } from '@/design/components';
import { space } from '@/design/tokens';
import { errorKey } from '@/lib/errors';
import { emailCodesOn, supabase } from '@/lib/supabase';

/** True once the server sends codes by email (checked once per launch). */
export function useEmailCodes() {
  return useQuery({ queryKey: ['auth', 'email-codes'], queryFn: emailCodesOn, staleTime: Infinity, retry: 1 }).data === true;
}

const COOLDOWN = 60;
export const digits = (v: string) => v.replace(/\D/g, '').slice(0, 10);
export const codeReady = (v: string) => v.length >= 6;
/** Keeps an email address in one piece inside right-to-left text. */
export const isolate = (v: string) => `\u2068${v}\u2069`;

/** The code from the email: big, centred, and filled in by the keyboard on iPhone when Mail shows it. */
export function CodeField({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit?: () => void }) {
  const { t } = useTranslation();
  return (
    <Field
      label={t('auth.code')}
      value={value}
      onChangeText={(v) => onChange(digits(v))}
      keyboardType="number-pad"
      inputMode="numeric"
      textContentType="oneTimeCode"
      autoComplete="one-time-code"
      maxLength={10}
      onSubmitEditing={onSubmit}
      testID="code"
      style={{ fontSize: 28, letterSpacing: 8, textAlign: 'center', minHeight: 64, writingDirection: 'ltr' }}
    />
  );
}

/** Sends another code, at most once a minute: the first one was just sent. */
export function ResendButton({ send }: { send: () => Promise<unknown> }) {
  const { t } = useTranslation();
  const [left, setLeft] = useState(COOLDOWN);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return (
    <Button
      variant="ghost"
      size="sm"
      label={left > 0 ? t('auth.resendIn', { seconds: left }) : t('auth.resend')}
      disabled={left > 0}
      loading={busy}
      testID="resend"
      onPress={async () => {
        setBusy(true);
        try {
          await send();
          toast({ title: t('auth.codeSent') });
          setLeft(COOLDOWN);
        } catch (err) {
          toast({ title: t(errorKey(err)), tone: 'danger' });
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}

/** Confirms a new account's email with the code sent to it; signing in follows by itself. */
export function ConfirmEmail({ email, onBack }: { email: string; onBack: () => void }) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!codeReady(code) || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.verifyOtp({ email, token: code, type: 'signup' });
    setBusy(false);
    if (err) setError(t(errorKey(err)));
  }

  async function resend() {
    const { error: err } = await supabase.auth.resend({ type: 'signup', email });
    if (err) throw err;
  }

  return (
    <>
      <Text tone="muted">{t('auth.checkEmailBody', { email: isolate(email) })}</Text>
      <Surface style={{ gap: space[4] }}>
        <CodeField value={code} onChange={setCode} onSubmit={confirm} />
        {error ? (
          <Text tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <Button label={t('auth.confirmEmail')} onPress={confirm} loading={busy} disabled={!codeReady(code)} full testID="confirm" />
        <ResendButton send={resend} />
      </Surface>
      <View style={{ alignItems: 'center', gap: space[2] }}>
        <Text variant="caption" tone="subtle" align="center">
          {t('auth.spamHint')}
        </Text>
        <Button variant="ghost" size="sm" label={t('auth.otherEmail')} onPress={onBack} />
      </View>
    </>
  );
}
