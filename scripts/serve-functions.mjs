// Serves the Edge Functions locally (needs `npx supabase start` first).
// Creates supabase/functions/.env with throwaway Web Push keys the first time;
// that file is git-ignored and only for this machine.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

const env = new URL('../supabase/functions/.env', import.meta.url);
if (!existsSync(env)) {
  const keys = execFileSync(process.execPath, [new URL('./vapid-keys.mjs', import.meta.url).pathname], { encoding: 'utf8' });
  // host.docker.internal:54399 is the stand-in push service of tests/integration/push.test.ts.
  writeFileSync(env, `${keys}VAPID_SUBJECT=http://localhost:8081\nPUSH_TEST_HOSTS=host.docker.internal:54399\n`);
}
spawn('npx', ['supabase', 'functions', 'serve', '--env-file', env.pathname], { stdio: 'inherit', shell: process.platform === 'win32' }).on('exit', (code) => process.exit(code ?? 0));
