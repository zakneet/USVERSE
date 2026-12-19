import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emailTemplates, localConfig } from '../../../scripts/email-templates.mjs';

const file = (name: string) => readFileSync(new URL(`../../../supabase/${name}`, import.meta.url), 'utf8');

describe('auth emails', () => {
  const templates = emailTemplates() as Record<string, { subject: string; html: string }>;

  it('match the locale files (run `node scripts/email-templates.mjs` after changing email.*)', () => {
    for (const [name, t] of Object.entries(templates)) {
      expect(file(`templates/${name}.html`)).toBe(t.html);
      expect(file(`templates/${name}.subject`)).toBe(t.subject + '\n');
    }
    expect(file('config.jsonc')).toBe(localConfig());
  });

  it('carry a code to type and no link, in each language', () => {
    for (const t of Object.values(templates)) {
      expect(t.subject.match(/\{\{ \.Token \}\}/g)).toHaveLength(3);
      expect(t.html.match(/\{\{ \.Token \}\}/g)).toHaveLength(3);
      expect(t.html).not.toMatch(/href=|ConfirmationURL/);
      expect(t.html).toContain('dir="rtl"');
    }
  });
});
