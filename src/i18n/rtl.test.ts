/// <reference types="node" />
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Arabic gets a real right-to-left layout. These checks keep left/right-only
// styles and unmirrored arrows out of the UI code, so a screen that looks right
// in English cannot silently break in Arabic. A line that really means a
// physical side (an illustration, a 3D overlay) says so with `rtl: physical`.

const root = join(__dirname, '..');
const files = (function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));
})(root);
const allowed = (text: string, index: number) => {
  const lineStart = text.lastIndexOf('\n', index) + 1;
  const prevStart = text.lastIndexOf('\n', lineStart - 2) + 1;
  return text.slice(prevStart, text.indexOf('\n', index)).includes('rtl: physical');
};

describe('right-to-left layout', () => {
  it('uses start/end instead of left/right for margins, paddings, borders and text', () => {
    const physical = /\b(margin|padding|border)(Left|Right)\w*|\bborder(Top|Bottom)(Left|Right)Radius|textAlign: '(left|right)'/g;
    const found: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(physical)) if (!allowed(text, m.index!)) found.push(`${relative(root, file)}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });

  it('pins things to one side with start/end, unless both sides are set', () => {
    const found: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      // Innermost object literals that position something.
      for (const m of text.matchAll(/\{[^{}]*\}/g)) {
        const obj = m[0];
        if (!/\b(position|top|bottom)\b/.test(obj)) continue;
        const left = /(^|[\s{,])left:/.test(obj);
        const right = /(^|[\s{,])right:/.test(obj);
        if (left !== right && !allowed(text, m.index! + obj.search(/(left|right):/))) found.push(`${relative(root, file)}: ${obj.replace(/\s+/g, ' ').slice(0, 90)}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('mirrors icons that point somewhere', () => {
    const directional = /<(?:IconButton|Button|ListRow|Chip)\b[^>]*\bicon=\{(ChevronLeft|ChevronRight|ArrowLeft|ArrowRight|Send)\}[^>]*>/g;
    const found: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(directional)) if (!/\bmirror=/.test(m[0]) && !allowed(text, m.index!)) found.push(`${relative(root, file)}: ${m[1]}`);
    }
    expect(found).toEqual([]);
  });
});

describe('translated labels', () => {
  it('never hardcodes a label, hint, title or placeholder', () => {
    const literal = /\b(accessibilityLabel|accessibilityHint|label|placeholder|title)="[^"]*\p{L}[^"]*"/gu;
    const found: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(literal)) found.push(`${relative(root, file)}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });
});
