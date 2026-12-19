// Sends a push to the partner when something happens in the shared space.
// The app calls it right after an action ({ kind, id }); this function checks
// that the event exists, belongs to the caller's couple, was made by the
// caller a moment ago, and has not been announced yet. Also answers
// { action: 'config' } with the public VAPID key and { action: 'test' }.
import { CATEGORY, composePush, pushUrl, type PushKind } from '../_shared/push-messages.ts';
import { isPushEndpoint, sendWebPush, type VapidKeys } from '../_shared/webpush.ts';

// No libraries: the database and auth are reached with plain fetch, so the
// function boots without downloading anything.
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const firstKey = (json?: string) => {
  try {
    return String(Object.values(JSON.parse(json ?? '{}'))[0] ?? '');
  } catch {
    return '';
  }
};
const SECRET_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || firstKey(Deno.env.get('SUPABASE_SECRET_KEYS'));
const PUBLIC_KEY = Deno.env.get('SUPABASE_ANON_KEY') || firstKey(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
const VAPID: VapidKeys = {
  publicKey: Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  privateKey: Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
  subject: Deno.env.get('VAPID_SUBJECT') || 'mailto:push@usverse.invalid',
};
const RECENT_MS = 10 * 60 * 1000;
// Only for local tests with a stand-in push service; never set in production.
const EXTRA_PUSH_HOSTS = (Deno.env.get('PUSH_TEST_HOSTS') ?? '').split(',').filter(Boolean);

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Event = { kind: PushKind; ref: string; recipient: string; link?: string | null; nudge?: string | null };
type Row = Record<string, unknown>;

const recent = (at: unknown) => typeof at === 'string' && Date.now() - new Date(at).getTime() < RECENT_MS;
const service = (): Record<string, string> => (SECRET_KEY.startsWith('sb_') ? { apikey: SECRET_KEY } : { apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` });

function rest(table: string, filters: Record<string, string | number>) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  for (const [k, v] of Object.entries(filters)) url.searchParams.set(k, typeof v === 'number' ? `eq.${v}` : k === 'select' ? v : `eq.${v}`);
  return url;
}

/** Rows matching every filter (as the service role), or none on any error. */
async function rows(table: string, select: string, match: Record<string, string | number>): Promise<Row[]> {
  const res = await fetch(rest(table, { select, ...match }), { headers: service() });
  if (!res.ok) {
    await res.body?.cancel();
    return [];
  }
  return (await res.json()) as Row[];
}
const one = async (table: string, select: string, match: Record<string, string | number>) => (await rows(table, select, match))[0] ?? null;

/** Inserts a row; false when it already exists. */
async function insert(table: string, row: Row): Promise<boolean> {
  const res = await fetch(rest(table, {}), { method: 'POST', headers: { ...service(), 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  await res.body?.cancel();
  return res.ok;
}

async function forget(token: string) {
  const res = await fetch(rest('push_tokens', { token }), { method: 'DELETE', headers: service() });
  await res.body?.cancel();
}

/** The signed-in caller, checked with Supabase Auth. */
async function caller(authorization: string | null): Promise<string | null> {
  if (!authorization?.startsWith('Bearer ')) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: PUBLIC_KEY, Authorization: authorization } });
  if (!res.ok) {
    await res.body?.cancel();
    return null;
  }
  const user = (await res.json()) as { id?: string };
  return user.id ?? null;
}

/** The event the caller asks to announce, or null when it does not check out. */
async function resolve(me: string, kind: string, id: string): Promise<Event | null> {
  const mine = await one('couple_members', 'couple_id', { user_id: me });
  const members = mine ? await rows('couple_members', 'couple_id, user_id', { couple_id: mine.couple_id as string }) : [];
  const couple = members?.[0]?.couple_id as string | undefined;
  const partner = members?.find((m) => m.user_id !== me)?.user_id as string | undefined;
  if (!couple || !partner || !id || id.length > 80) return null;
  const base = { recipient: partner, ref: id };

  switch (kind) {
    case 'nudge': {
      const r = await one('nudges', 'kind, created_at', { id, couple_id: couple, sender_id: me });
      return r && recent(r.created_at) ? { ...base, kind: 'nudge', nudge: r.kind as string } : null;
    }
    case 'letter': {
      const r = await one('letters', 'kind, created_at', { id, couple_id: couple, sender_id: me });
      if (!r || !recent(r.created_at)) return null;
      return { ...base, kind: r.kind === 'surprise' ? 'surprise' : r.kind === 'capsule' ? 'capsule' : r.kind === 'letter' ? 'letter' : 'note' };
    }
    case 'song': {
      const r = await one('songs', 'created_at', { id, couple_id: couple, added_by: me });
      return r && recent(r.created_at) ? { ...base, kind: 'song' } : null;
    }
    case 'love': {
      // Sent by the partner whose share completed the swap: both check-ins of that week are shared.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null;
      const week = await rows('love_checkins', 'user_id, shared, updated_at', { couple_id: couple, week: id });
      const mine = week.find((c) => c.user_id === me);
      const ok = mine && mine.shared === true && recent(mine.updated_at) && week.some((c) => c.user_id === partner && c.shared === true);
      return ok ? { ...base, kind: 'lovecheck', ref: `${couple}:${id}` } : null;
    }
    case 'game': {
      const r = await one('game_sessions', 'created_at', { id, couple_id: couple, created_by: me });
      return r && recent(r.created_at) ? { ...base, kind: 'game', link: id } : null;
    }
    case 'turn': {
      // A move in a game the two of them are playing: the partner hears once per round.
      const g = await one('game_sessions', 'status', { id, couple_id: couple });
      if (!g || g.status !== 'active') return null;
      const moves = await rows('game_moves', 'round, created_at', { session_id: id, player: me });
      const last = moves.filter((m) => recent(m.created_at)).sort((a, b) => Number(b.round) - Number(a.round))[0];
      return last ? { ...base, kind: 'turn', ref: `${id}:${Number(last.round)}`, link: id } : null;
    }
    case 'parallel': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) return null;
      const mine = await one('parallel_entries', 'updated_at', { couple_id: couple, day: id, user_id: me });
      if (!mine || !recent(mine.updated_at)) return null;
      const theirs = await one('parallel_entries', 'id', { couple_id: couple, day: id, user_id: partner });
      return theirs ? { ...base, kind: 'revealed', ref: `${couple}:${id}` } : { ...base, kind: 'answered', ref: `${couple}:${id}` };
    }
    case 'match': {
      const idea = Number(id);
      if (!Number.isInteger(idea) || idea < 0) return null;
      const data = await rows('date_likes', 'user_id, created_at', { couple_id: couple, idea });
      const mine = data?.find((l) => l.user_id === me);
      return mine && recent(mine.created_at) && data?.some((l) => l.user_id === partner) ? { ...base, kind: 'match', ref: `${couple}:${idea}` } : null;
    }
    case 'date': {
      const r = await one('planned_dates', 'created_at', { id, couple_id: couple, created_by: me });
      return r && recent(r.created_at) ? { ...base, kind: 'date' } : null;
    }
    case 'dream': {
      const r = await one('future_items', 'created_at', { id, couple_id: couple, created_by: me });
      return r && recent(r.created_at) ? { ...base, kind: 'dream', link: id } : null;
    }
    case 'comment': {
      const r = await one('house_comments', 'project_id, created_at', { id, couple_id: couple, author_id: me });
      return r && recent(r.created_at) ? { ...base, kind: 'comment', link: r.project_id as string } : null;
    }
    case 'place': {
      const r = await one('memory_folders', 'created_at, is_private', { id, couple_id: couple, created_by: me });
      return r && !r.is_private && recent(r.created_at) ? { ...base, kind: 'place', link: id } : null;
    }
    default:
      return null;
  }
}

type Device = { token: string; platform: string; p256dh: string | null; auth: string | null };

/** Sends to every device of one person; forgets devices the push services no longer know. */
async function deliver(devices: Device[], payload: { title: string; body: string; url: string; tag: string }) {
  let sent = 0;
  const gone: string[] = [];
  const expo = devices.filter((d) => d.platform !== 'web');
  await Promise.all(
    devices
      .filter((d) => d.platform === 'web' && d.p256dh && d.auth && VAPID.privateKey && isPushEndpoint(d.token, EXTRA_PUSH_HOSTS))
      .map(async (d) => {
        const r = await sendWebPush({ endpoint: d.token, p256dh: d.p256dh!, auth: d.auth! }, payload, VAPID).catch(() => 'failed' as const);
        if (r === 'sent') sent++;
        if (r === 'gone') gone.push(d.token);
      }),
  );
  if (expo.length) {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(expo.map((d) => ({ to: d.token, title: payload.title, body: payload.body, data: { url: payload.url }, sound: 'default' }))),
    }).catch(() => null);
    const tickets = ((await res?.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null)?.data ?? [];
    tickets.forEach((t, i) => {
      if (t.status === 'ok') sent++;
      else if (t.details?.error === 'DeviceNotRegistered') gone.push(expo[i].token);
    });
  }
  await Promise.all(gone.map(forget));
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'not_allowed' }, 405);
  const me = await caller(req.headers.get('Authorization'));
  if (!me) return json({ error: 'not_allowed' }, 401);
  const body = (await req.json().catch(() => ({}))) as { action?: string; kind?: string; id?: unknown };
  if (body.action === 'config') return json({ publicKey: VAPID.publicKey && VAPID.privateKey ? VAPID.publicKey : null });

  const devicesOf = async (uid: string) => (await rows('push_tokens', 'token, platform, p256dh, auth', { user_id: uid })) as Device[];

  if (body.action === 'test') {
    // At most one test a minute.
    if (!(await insert('push_events', { kind: 'test', ref: String(Math.floor(Date.now() / 60000)), recipient: me }))) return json({ error: 'slow_down' }, 429);
    const profile = await one('profiles', 'locale', { id: me });
    const msg = composePush({ kind: 'test', locale: profile?.locale as string, previews: true, name: '' });
    return json({ sent: await deliver(await devicesOf(me), { ...msg, url: '/settings/notifications', tag: 'usverse-test' }) });
  }

  const event = await resolve(me, String(body.kind ?? ''), String(body.id ?? ''));
  if (!event) return json({ sent: 0, reason: 'unknown_event' });
  if (!(await insert('push_events', { kind: event.kind, ref: event.ref, recipient: event.recipient }))) return json({ sent: 0, reason: 'already_sent' });

  const [to, from] = await Promise.all([
    one('profiles', 'locale, notification_previews, push_love, push_play, push_plans', { id: event.recipient }),
    one('profiles', 'display_name, nickname', { id: me }),
  ]);
  if (!to || to[`push_${CATEGORY[event.kind as Exclude<PushKind, 'test'>]}`] === false) return json({ sent: 0, reason: 'muted' });
  const msg = composePush({ kind: event.kind, locale: to.locale as string, previews: to.notification_previews === true, name: String(from?.nickname || from?.display_name || ''), nudge: event.nudge });
  const sent = await deliver(await devicesOf(event.recipient), { ...msg, url: pushUrl(event.kind, event.link), tag: `usverse-${event.kind}` });
  return json({ sent });
});
