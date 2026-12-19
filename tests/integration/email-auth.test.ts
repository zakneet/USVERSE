import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { localEnv, sleep } from './helpers';

// The local stack confirms emails (supabase/config.jsonc) and delivers them to Mailpit.
const MAILPIT = 'http://127.0.0.1:54324';

type Mail = { Subject: string; HTML: string };
async function mailTo(email: string, seen = 0): Promise<Mail> {
  for (let i = 0; i < 40; i++) {
    const found = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages: { ID: string }[] };
    if (found.messages.length > seen) return (await (await fetch(`${MAILPIT}/api/v1/message/${found.messages[0].ID}`)).json()) as Mail;
    await sleep(250);
  }
  throw new Error(`no email for ${email}`);
}
const codeOf = (mail: Mail) => mail.Subject.match(/\d{6,10}/)![0];

function client() {
  const env = localEnv();
  return createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
}

describe('email confirmation and password reset', () => {
  it('confirms a new account with the code from its email, in the person’s language', async () => {
    const sb = client();
    const email = `fr-${randomUUID().slice(0, 8)}@usverse.test`;
    const up = await sb.auth.signUp({ email, password: 'password-123', options: { data: { display_name: 'Inès', locale: 'fr', timezone: 'Africa/Tunis' } } });
    expect(up.error).toBeNull();
    expect(up.data.session).toBeNull();

    const mail = await mailTo(email);
    expect(mail.Subject).toMatch(/^\d{6} est ton code USVERSE$/);
    expect(mail.HTML).toContain('Bienvenue dans USVERSE');
    expect(mail.HTML).not.toContain('href=');

    expect((await sb.auth.signInWithPassword({ email, password: 'password-123' })).error?.code).toBe('email_not_confirmed');
    expect((await sb.auth.verifyOtp({ email, token: '000000', type: 'signup' })).error?.code).toBe('otp_expired');
    const ok = await sb.auth.verifyOtp({ email, token: codeOf(mail), type: 'signup' });
    expect(ok.data.session).not.toBeNull();
    expect((await sb.from('profiles').select('display_name, locale, timezone').single()).data).toEqual({ display_name: 'Inès', locale: 'fr', timezone: 'Africa/Tunis' });
  });

  it('falls back to English and UTC when sign-up carries an unknown language or time zone', async () => {
    const sb = client();
    const email = `xx-${randomUUID().slice(0, 8)}@usverse.test`;
    await sb.auth.signUp({ email, password: 'password-123', options: { data: { display_name: 'Kim', locale: 'xx', timezone: 'Mars/Olympus' } } });
    const mail = await mailTo(email);
    expect(mail.Subject).toMatch(/^\d{6} is your USVERSE code$/);
    await sb.auth.verifyOtp({ email, token: codeOf(mail), type: 'signup' });
    expect((await sb.from('profiles').select('locale, timezone').single()).data).toEqual({ locale: 'en', timezone: 'UTC' });
  });

  it('resets a password with a code, without telling strangers which emails have accounts', async () => {
    const sb = client();
    const email = `ar-${randomUUID().slice(0, 8)}@usverse.test`;
    await sb.auth.signUp({ email, password: 'password-123', options: { data: { display_name: 'Nour', locale: 'ar' } } });
    await sb.auth.verifyOtp({ email, token: codeOf(await mailTo(email)), type: 'signup' });
    await sb.auth.signOut();

    await sleep(1100); // one email per second per address
    expect((await sb.auth.resetPasswordForEmail(email)).error).toBeNull();
    expect((await sb.auth.resetPasswordForEmail(`nobody-${randomUUID().slice(0, 8)}@usverse.test`)).error).toBeNull();
    const mail = await mailTo(email, 1);
    expect(mail.Subject).toContain('رمزك لكلمة مرور جديدة');
    expect(mail.HTML).toContain('dir="rtl"');

    const v = await sb.auth.verifyOtp({ email, token: codeOf(mail), type: 'recovery' });
    expect(v.data.session).not.toBeNull();
    expect((await sb.auth.updateUser({ password: 'password-123' })).error?.code).toBe('same_password');
    expect((await sb.auth.updateUser({ password: 'password-456' })).error).toBeNull();
    await sb.auth.signOut();
    expect((await sb.auth.signInWithPassword({ email, password: 'password-123' })).error?.code).toBe('invalid_credentials');
    expect((await sb.auth.signInWithPassword({ email, password: 'password-456' })).data.session).not.toBeNull();
  });
});
