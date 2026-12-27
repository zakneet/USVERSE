import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundleNudges } from './nudges';

const n = (id: string, kind: 'hug' | 'kiss' | 'flower', created_at: string) => ({ id, kind, created_at });

describe('nudge envelope', () => {
  it('shows nothing when everything was opened', () => expect(bundleNudges([])).toBeNull());

  it('puts the latest gesture in front and counts the others', () => {
    const b = bundleNudges([n('a', 'hug', '2026-12-20T10:00:00+00:00'), n('c', 'kiss', '2026-12-26T10:00:00+00:00'), n('b', 'hug', '2026-12-22T10:00:00+00:00')]);
    expect(b).toEqual({ id: 'c', kind: 'kiss', at: '2026-12-26T10:00:00+00:00', kinds: ['kiss', 'hug'], more: 2 });
  });
});

describe('Supabase writes', () => {
  // The client only sends a request once it is awaited or given a then(): `void supabase.from(…).update(…)` does nothing.
  it('are never built without being sent', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const unsent = files.flatMap((f) =>
      [...readFileSync(join('src', f), 'utf8').matchAll(/void supabase\s*\.(?:from|rpc)\([^;]*;/g)].filter((m) => !m[0].includes('.then(')).map((m) => `${f}: ${m[0]}`),
    );
    expect(unsent).toEqual([]);
  });
});
