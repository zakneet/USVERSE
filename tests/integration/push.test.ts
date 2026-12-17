// Push notifications through the real `notify` Edge Function. Needs it served
// locally (`npm run functions`); a stand-in push service on this machine
// receives the encrypted pushes, which the test decrypts like a browser would.
import { createServer, type IncomingMessage } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { composePush } from '../../supabase/functions/_shared/push-messages';
import { b64urlDecode, b64urlEncode, publicJwk } from '../../supabase/functions/_shared/webpush';
import { admin, localEnv, newUser, pairedCouple, sleep, type TestUser } from './helpers';

const PORT = 54399;
const HOST = `host.docker.internal:${PORT}`;
type Received = { path: string; headers: IncomingMessage['headers']; body: Uint8Array };
const received: Received[] = [];
const gonePaths = new Set<string>();

const server = createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => {
    received.push({ path: req.url ?? '', headers: req.headers, body: new Uint8Array(Buffer.concat(chunks)) });
    res.statusCode = gonePaths.has(req.url ?? '') ? 410 : 201;
    res.end();
  });
});

async function functionUp() {
  try {
    const res = await fetch(`${localEnv().API_URL}/functions/v1/notify`, { method: 'OPTIONS' });
    return res.ok;
  } catch {
    return false;
  }
}
const up = await functionUp();
if (!up) console.warn('push tests skipped: serve the notify function first (npm run functions)');

/** A browser-side subscription: our own key pair and auth secret. */
async function fakeBrowser() {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const p256dh = b64urlEncode(new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey)));
  const auth = b64urlEncode(crypto.getRandomValues(new Uint8Array(16)));
  return { keys, p256dh, auth, path: `/push/${crypto.randomUUID()}` };
}
type Browser = Awaited<ReturnType<typeof fakeBrowser>>;

async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, new Uint8Array(data)));
}
const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, n: number) => (await hmac(await hmac(salt, ikm), new Uint8Array([...info, 1]))).slice(0, n);

/** RFC 8291 decryption, as the browser does it. */
async function decrypt(b: Browser, body: Uint8Array) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const as = await crypto.subtle.importKey('jwk', publicJwk(asPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: as }, b.keys.privateKey, 256));
  const te = new TextEncoder();
  const ua = b64urlDecode(b.p256dh);
  const ikm = await hkdf(b64urlDecode(b.auth), shared, new Uint8Array([...te.encode('WebPush: info\0'), ...ua, ...asPublic]), 32);
  const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', new Uint8Array(cek), 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(nonce) }, key, new Uint8Array(cipher)));
  expect(plain[plain.length - 1]).toBe(2);
  return JSON.parse(new TextDecoder().decode(plain.slice(0, -1))) as { title: string; body: string; url: string; tag: string };
}

async function register(user: TestUser, b: Browser) {
  // The RPC only takes https endpoints; the stand-in service speaks plain http.
  const { error } = await admin()
    .from('push_tokens')
    .insert({ token: `http://${HOST}${b.path}`, user_id: user.id, platform: 'web', p256dh: b.p256dh, auth: b.auth });
  if (error) throw error;
}

async function notify(user: TestUser, body: Record<string, unknown>) {
  const { data, error } = await user.client.functions.invoke('notify', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    return { status: ctx?.status ?? 0, ...((await ctx?.json().catch(() => ({}))) ?? {}) } as { status: number; error?: string };
  }
  return data as { sent: number; reason?: string; publicKey?: string };
}

async function pushesFor(b: Browser, count: number) {
  for (let i = 0; i < 40 && received.filter((r) => r.path === b.path).length < count; i++) await sleep(100);
  return received.filter((r) => r.path === b.path);
}

describe.skipIf(!up)('push notifications (notify Edge Function)', () => {
  beforeAll(() => new Promise<void>((resolve) => server.listen(PORT, '0.0.0.0', resolve)));
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('sends one encrypted, VAPID-signed push per event, in the partner’s language', async () => {
    const { a, b, coupleId } = await pairedCouple();
    const phone = await fakeBrowser();
    await register(b, phone);
    expect((await b.client.from('profiles').update({ locale: 'fr', notification_previews: true }).eq('id', b.id)).error).toBeNull();
    const { publicKey } = (await notify(a, { action: 'config' })) as { publicKey: string };
    expect(publicKey).toMatch(/^B[A-Za-z0-9_-]{86}$/);

    const nudge = await a.client.from('nudges').insert({ couple_id: coupleId, kind: 'hug' }).select('id').single();
    expect(await notify(a, { kind: 'nudge', id: nudge.data!.id })).toEqual({ sent: 1 });
    const [push] = await pushesFor(phone, 1);
    expect(push.headers['content-encoding']).toBe('aes128gcm');
    expect(push.headers.ttl).toBe('86400');
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(String(push.headers.authorization))!;
    expect(k).toBe(publicKey);
    const [h, c, sig] = jwt.split('.');
    const vapid = await crypto.subtle.importKey('jwk', publicJwk(b64urlDecode(publicKey)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapid, new Uint8Array(b64urlDecode(sig)), new TextEncoder().encode(`${h}.${c}`))).toBe(true);
    expect(JSON.parse(new TextDecoder().decode(b64urlDecode(c))).aud).toBe(`http://${HOST}`);

    const msg = await decrypt(phone, push.body);
    expect(msg).toEqual({ ...composePush({ kind: 'nudge', locale: 'fr', previews: true, name: 'Lina', nudge: 'hug' }), url: '/', tag: 'usverse-nudge' });
    expect(msg.body).toBe('\u2068Lina\u2069 vous envoie un câlin');

    // Asking again never notifies twice; the partner cannot announce my nudge.
    expect(await notify(a, { kind: 'nudge', id: nudge.data!.id })).toEqual({ sent: 0, reason: 'already_sent' });
    expect(await notify(b, { kind: 'nudge', id: nudge.data!.id })).toEqual({ sent: 0, reason: 'unknown_event' });
    expect(await pushesFor(phone, 1)).toHaveLength(1);
  });

  it('keeps names and words off the lock screen and respects muted categories', async () => {
    const { a, b } = await pairedCouple();
    const phone = await fakeBrowser();
    await register(b, phone);

    // Previews are off by default: no name, nothing written.
    const letter = await a.client.rpc('send_letter', { p_kind: 'letter', p_body: 'Our secret words', p_title: 'For you', p_opens_at: null });
    expect(await notify(a, { kind: 'letter', id: letter.data })).toEqual({ sent: 1 });
    const msg = await decrypt(phone, (await pushesFor(phone, 1))[0].body);
    expect(msg).toEqual({ title: 'USVERSE', body: 'Something new is waiting for you in USVERSE', url: '/letters', tag: 'usverse-letter' });

    // Even with previews on, a letter's words never leave the app.
    await b.client.from('profiles').update({ notification_previews: true }).eq('id', b.id);
    const second = await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'Secret note text', p_title: null, p_opens_at: null });
    await notify(a, { kind: 'letter', id: second.data });
    const shown = await decrypt(phone, (await pushesFor(phone, 2))[1].body);
    expect(shown.body).toBe('\u2068Lina\u2069 sent you a note');
    expect(JSON.stringify(shown)).not.toContain('Secret');

    await b.client.from('profiles').update({ push_love: false }).eq('id', b.id);
    const third = await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'Another', p_title: null, p_opens_at: null });
    expect(await notify(a, { kind: 'letter', id: third.data })).toEqual({ sent: 0, reason: 'muted' });

    // Games are another category: still on.
    const game = await a.client.rpc('start_game', { p_game: 'this-or-that', p_rounds: 3 });
    expect(game.error).toBeNull();
    expect(await notify(a, { kind: 'game', id: game.data })).toEqual({ sent: 1 });
    expect((await decrypt(phone, (await pushesFor(phone, 3))[2].body)).url).toBe(`/game/${game.data}`);
  });

  it('only announces real, recent events of the couple, and forgets dead devices', async () => {
    const { a, b } = await pairedCouple();
    const other = await pairedCouple();
    const outsider = await newUser('Outsider');
    const phone = await fakeBrowser();
    const oldPhone = await fakeBrowser();
    await register(b, phone);
    await register(b, oldPhone);
    gonePaths.add(oldPhone.path);
    // A device registered with an address that is not a push service gets nothing.
    await admin().from('push_tokens').insert({ token: 'https://evil.example.com/collect', user_id: b.id, platform: 'web', p256dh: phone.p256dh, auth: phone.auth });

    const letter = await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'hi', p_title: null, p_opens_at: null });
    expect(await notify(other.a, { kind: 'letter', id: letter.data })).toEqual({ sent: 0, reason: 'unknown_event' });
    expect(await notify(outsider, { kind: 'letter', id: letter.data })).toEqual({ sent: 0, reason: 'unknown_event' });
    expect(await notify(a, { kind: 'letter', id: 'not-a-uuid' })).toEqual({ sent: 0, reason: 'unknown_event' });
    expect(await notify(a, { kind: 'nonsense', id: letter.data })).toEqual({ sent: 0, reason: 'unknown_event' });

    // An old event cannot be announced again later.
    const old = await a.client.rpc('send_letter', { p_kind: 'note', p_body: 'old', p_title: null, p_opens_at: null });
    await admin()
      .from('letters')
      .update({ created_at: new Date(Date.now() - 3600_000).toISOString() })
      .eq('id', old.data);
    expect(await notify(a, { kind: 'letter', id: old.data })).toEqual({ sent: 0, reason: 'unknown_event' });

    expect(await notify(a, { kind: 'letter', id: letter.data })).toEqual({ sent: 1 });
    await pushesFor(oldPhone, 1);
    const tokens = (await admin().from('push_tokens').select('token').eq('user_id', b.id)).data!.map((t) => t.token);
    expect(tokens).toContain(`http://${HOST}${phone.path}`);
    expect(tokens).not.toContain(`http://${HOST}${oldPhone.path}`);
    expect(received.some((r) => r.path.includes('collect'))).toBe(false);

    const anon = await fetch(`${localEnv().API_URL}/functions/v1/notify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"config"}' });
    expect(anon.status).toBe(401);
  });

  it('sends a test to my own devices, at most once a minute', async () => {
    const me = await newUser('Lina');
    const phone = await fakeBrowser();
    await register(me, phone);
    expect(await notify(me, { action: 'test' })).toEqual({ sent: 1 });
    expect((await decrypt(phone, (await pushesFor(phone, 1))[0].body)).title).toBe('Notifications are on ✨');
    expect(await notify(me, { action: 'test' })).toMatchObject({ status: 429, error: 'slow_down' });
  });
});

describe('push devices (RPC)', () => {
  it('registers devices for their owner only, and moves a shared device to whoever signed in last', async () => {
    const lina = await newUser('Lina');
    const sam = await newUser('Sam');
    const endpoint = 'https://fcm.googleapis.com/fcm/send/device-1';
    const p256dh = 'B' + 'A'.repeat(86);
    const auth = 'A'.repeat(22);
    expect((await lina.client.rpc('save_push_device', { p_token: endpoint, p_platform: 'web', p_p256dh: p256dh, p_auth: auth })).error).toBeNull();
    expect((await lina.client.from('push_tokens').select('token')).data).toHaveLength(1);
    expect((await sam.client.from('push_tokens').select('token')).data).toEqual([]);
    expect((await sam.client.rpc('save_push_device', { p_token: endpoint, p_platform: 'web', p_p256dh: p256dh, p_auth: auth })).error).toBeNull();
    expect((await lina.client.from('push_tokens').select('token')).data).toEqual([]);
    expect((await sam.client.from('push_tokens').select('token')).data).toHaveLength(1);

    expect((await sam.client.rpc('save_push_device', { p_token: 'http://example.com/x', p_platform: 'web', p_p256dh: p256dh, p_auth: auth })).error?.message).toContain('invalid_device');
    expect((await sam.client.rpc('save_push_device', { p_token: 'not-a-token', p_platform: 'ios' })).error?.message).toContain('invalid_device');
    expect((await sam.client.rpc('save_push_device', { p_token: 'ExponentPushToken[abc-123]', p_platform: 'ios' })).error).toBeNull();
    expect((await sam.client.from('push_tokens').insert({ token: 'x', user_id: sam.id, platform: 'web' })).error).not.toBeNull();

    // Lina cannot remove Sam's device; Sam can.
    await lina.client.rpc('forget_push_device', { p_token: endpoint });
    expect((await sam.client.from('push_tokens').select('token')).data).toHaveLength(2);
    await sam.client.rpc('forget_push_device', { p_token: endpoint });
    expect((await sam.client.from('push_tokens').select('token')).data).toHaveLength(1);

    const data = (await sam.client.rpc('export_my_data')).data as { push_devices: { platform: string }[] };
    expect(data.push_devices.map((d) => d.platform)).toEqual(['ios']);
  });
});
