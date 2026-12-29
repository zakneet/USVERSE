// Copies the strings a push notification needs from the app's locale files into
// the Edge Function, which cannot read src/. `npm test` fails when they drift.
// Usage: node scripts/push-strings.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function pushStrings() {
  const out = {};
  for (const lang of ['en', 'fr', 'ar']) {
    const all = JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), 'utf8'));
    out[lang] = { push: all.push, nudge: { received: all.nudges.received, kind: all.nudges.kind } };
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('../supabase/functions/_shared/push-strings.json', import.meta.url), JSON.stringify(pushStrings(), null, 2) + '\n');
  console.log('supabase/functions/_shared/push-strings.json updated');
}
