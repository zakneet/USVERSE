// Creates two paired, onboarded accounts on the LOCAL Supabase stack for manual/e2e runs.
// Usage: node tests/e2e/seed.mjs  → prints JSON { a: {email,password}, b: {...}, coupleId }
import { createClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const out = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = JSON.parse(out.slice(out.indexOf('{')));
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function user(name, accent, avatar, locale) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 6)}@usverse.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { display_name: name } });
  if (error) throw error;
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const s = await client.auth.signInWithPassword({ email, password });
  if (s.error) throw s.error;
  const p = await client.from('profiles').update({ onboarded: true, accent, avatar, locale, timezone: 'Europe/Paris' }).eq('id', data.user.id);
  if (p.error) throw p.error;
  return { id: data.user.id, email, password, client };
}

const a = await user('Lina', 'lavender', { hair: 'long', hairColor: '#5A3825', skin: '#F5CBB0', eyes: 'happy', accessory: 'flower', blush: true }, process.env.LOCALE ?? 'en');
const b = await user('Sam', 'peach', { hair: 'short', hairColor: '#2B1D1A', skin: '#C68863', eyes: 'round', accessory: 'glasses', blush: false }, process.env.LOCALE ?? 'en');
const inv = await a.client.rpc('create_invitation');
if (inv.error) throw inv.error;
const claim = await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
if (claim.error) throw claim.error;
const confirm = await a.client.rpc('confirm_pairing', { p_invitation: inv.data.id, p_approve: true });
if (confirm.error) throw confirm.error;
await a.client.from('couples').update({ started_on: '2023-06-14', name: 'Lina & Sam' }).eq('id', confirm.data);
console.log(JSON.stringify({ a: { email: a.email, password: a.password, id: a.id }, b: { email: b.email, password: b.password, id: b.id }, coupleId: confirm.data }));
