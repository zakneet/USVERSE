import { describe, expect, it } from 'vitest';
import { CATEGORY, composePush, langOf, pushUrl } from '../../../supabase/functions/_shared/push-messages';
import strings from '../../../supabase/functions/_shared/push-strings.json';
import { b64urlDecode, b64urlEncode, encryptPayload, isPushEndpoint, publicJwk, vapidAuthorization } from '../../../supabase/functions/_shared/webpush';
import { pushStrings } from '../../../scripts/push-strings.mjs';

async function ecdhPair(privateD: string, publicRaw: string): Promise<CryptoKeyPair> {
  const jwk = publicJwk(b64urlDecode(publicRaw));
  const privateKey = await crypto.subtle.importKey('jwk', { ...jwk, d: privateD }, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  return { privateKey, publicKey };
}

describe('web push encryption', () => {
  it('matches the RFC 8291 test vector', async () => {
    const as = await ecdhPair('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const body = await encryptPayload(
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      new TextEncoder().encode('When I grow up, I want to be a watermelon'),
      b64urlDecode('DGv6ra1nlYgDCS1FRnbzlw'),
      as,
    );
    expect(b64urlEncode(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('signs a VAPID token the push service can verify', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const publicKey = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)));
    const now = Date.UTC(2026, 11, 17, 12);
    const header = await vapidAuthorization('https://fcm.googleapis.com/fcm/send/abc', { publicKey, privateKey: jwk.d!, subject: 'https://example.github.io/USVERSE' }, now);
    const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(k).toBe(publicKey);
    const [h, c, sig] = token.split('.');
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c)))).toEqual({ aud: 'https://fcm.googleapis.com', exp: now / 1000 + 12 * 3600, sub: 'https://example.github.io/USVERSE' });
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, new Uint8Array(b64urlDecode(sig)), new TextEncoder().encode(`${h}.${c}`));
    expect(ok).toBe(true);
  });
});

describe('push endpoints', () => {
  it('only accepts the push services browsers use', () => {
    expect(isPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPushEndpoint('https://web.push.apple.com/QGx')).toBe(true);
    expect(isPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
    expect(isPushEndpoint('https://db5p.notify.windows.com/w/?token=x')).toBe(true);
    expect(isPushEndpoint('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isPushEndpoint('https://evil.example.com/fcm.googleapis.com')).toBe(false);
    expect(isPushEndpoint('https://fcm.googleapis.com.evil.example/x')).toBe(false);
    expect(isPushEndpoint('http://169.254.169.254/latest')).toBe(false);
    expect(isPushEndpoint('not a url')).toBe(false);
    expect(isPushEndpoint('http://host.docker.internal:54399/push', ['host.docker.internal:54399'])).toBe(true);
  });
});

describe('push messages', () => {
  it('stay in step with the app’s locale files', () => {
    expect(strings).toEqual(pushStrings());
  });

  it('never name anyone or anything when previews are off', () => {
    for (const kind of Object.keys(CATEGORY) as (keyof typeof CATEGORY)[]) {
      for (const locale of ['en', 'fr-FR', 'ar']) {
        const msg = composePush({ kind, locale, previews: false, name: 'Sam', nudge: 'hug' });
        expect(msg.title).toBe('USVERSE');
        expect(msg.body).not.toContain('Sam');
        expect(msg.body).toBe(strings[langOf(locale)].push.generic);
      }
    }
  });

  it('names the partner, in the recipient’s language, when previews are on', () => {
    expect(composePush({ kind: 'nudge', locale: 'en', previews: true, name: 'Sam', nudge: 'hug' }).body).toBe('\u2068Sam\u2069 sent you a hug');
    expect(composePush({ kind: 'letter', locale: 'fr', previews: true, name: 'Sam' }).body).toBe('\u2068Sam\u2069 t’a envoyé une lettre 💌');
    expect(composePush({ kind: 'comment', locale: 'ar', previews: true, name: 'سام' }).body).toBe('تعليق جديد من \u2068سام\u2069 على بيت أحلامكما 🏡');
    expect(composePush({ kind: 'test', locale: 'xx', previews: false, name: '' }).title).toBe('Notifications are on ✨');
    expect(langOf(null)).toBe('en');
    expect(pushUrl('comment', 'p1')).toBe('/house/p1');
    expect(pushUrl('revealed')).toBe('/parallel');
  });
});
