/// <reference types="node" />
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

type LocalEnv = { API_URL: string; ANON_KEY: string; SERVICE_ROLE_KEY: string };

let cached: LocalEnv | null = null;
/** Reads the keys of the *local* Supabase stack started with `supabase start`. */
export function localEnv(): LocalEnv {
  if (cached) return cached;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    cached = {
      API_URL: process.env.SUPABASE_URL,
      ANON_KEY: process.env.SUPABASE_ANON_KEY,
      SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };
    return cached;
  }
  const out = execSync('npx supabase status -o json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  cached = JSON.parse(out.slice(out.indexOf('{'))) as LocalEnv;
  return cached;
}

export function admin() {
  const env = localEnv();
  return createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}

export type TestUser = { id: string; email: string; client: SupabaseClient };

export async function newUser(name: string): Promise<TestUser> {
  const env = localEnv();
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@usverse.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error) throw error;
  const client = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  await client.realtime.setAuth(signIn.data.session!.access_token);
  return { id: data.user!.id, email, client };
}

/** Full two-step pairing between two fresh accounts. */
export async function pairedCouple() {
  const a = await newUser('Lina');
  const b = await newUser('Sam');
  const inv = await a.client.rpc('create_invitation');
  if (inv.error) throw inv.error;
  const claim = await b.client.rpc('claim_invitation', { p_code: inv.data.code, p_consent: true });
  if (claim.error) throw claim.error;
  const confirm = await a.client.rpc('confirm_pairing', { p_invitation: inv.data.id, p_approve: true });
  if (confirm.error) throw confirm.error;
  return { a, b, coupleId: confirm.data as string };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(check: () => boolean, timeout = 8000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeout) throw new Error('waitFor timed out');
    await sleep(50);
  }
}
