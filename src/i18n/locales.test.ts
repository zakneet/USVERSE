import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATEGORIES, editableSlots } from '@/features/house/catalog/furniture';
import { MATERIALS } from '@/features/house/catalog/materials';
import { BANKS, GAME_IDS, GAMES } from '@/features/games/model';
import { IDEAS, VIBES } from '@/features/datelab/model';
import { CATEGORIES as DREAM_CATEGORIES, STATUSES } from '@/features/future/model';
import { MISSIONS } from '@/features/parallel/model';
import { milestones } from '@/features/story/model';
import ar from './locales/ar.json';
import en from './locales/en.json';
import fr from './locales/fr.json';

type Tree = { [k: string]: string | Tree };
const PLURAL = /_(zero|one|two|few|many|other)$/;

function leaves(t: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(t)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else for (const [kk, vv] of leaves(v, key)) out.set(kk, vv);
  }
  return out;
}
const base = (keys: Iterable<string>) => new Set([...keys].map((k) => k.replace(PLURAL, '')));
const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const L = { en: leaves(en as Tree), fr: leaves(fr as Tree), ar: leaves(ar as Tree) };

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.tsx?$/.test(f) && !f.endsWith('.test.ts') ? [p] : [];
  });
}

describe('translations', () => {
  it('every language has the same keys as English', () => {
    const ref = base(L.en.keys());
    for (const lang of ['fr', 'ar'] as const) {
      const keys = base(L[lang].keys());
      expect(
        [...ref].filter((k) => !keys.has(k)),
        `${lang} missing`,
      ).toEqual([]);
      expect(
        [...keys].filter((k) => !ref.has(k)),
        `${lang} extra`,
      ).toEqual([]);
    }
  });

  it('French keeps ! ? : ; and « » on the line of their word', () => {
    expect([...L.fr].filter(([, v]) => /\S [!?;:»]|« /.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('plural keys cover the plural forms of each language', () => {
    for (const [lang, forms] of [
      ['en', ['one', 'other']],
      ['fr', ['one', 'many', 'other']],
      ['ar', ['zero', 'one', 'two', 'few', 'many', 'other']],
    ] as const) {
      const map = L[lang];
      const plurals = new Set([...map.keys()].filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, '')));
      for (const p of plurals) for (const f of forms) expect(map.has(`${p}_${f}`), `${lang} ${p}_${f}`).toBe(true);
    }
  });

  it('translations keep the same placeholders', () => {
    for (const [key, text] of L.en) {
      if (PLURAL.test(key)) continue;
      for (const lang of ['fr', 'ar'] as const) expect(vars(L[lang].get(key) ?? ''), `${lang} ${key}`).toEqual(vars(text));
    }
  });

  it('every key used in the code exists', () => {
    const known = base(L.en.keys());
    const missing: string[] = [];
    for (const file of sourceFiles(join(__dirname, '..'))) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z0-9_.-]+)'/g)) if (!known.has(m[1])) missing.push(`${m[1]} (${file})`);
    }
    expect(missing).toEqual([]);
  });

  it('names every catalog item, category and material', () => {
    const known = base(L.en.keys());
    for (const c of CATALOG) expect(known.has(`house.item.${c.id}`), c.id).toBe(true);
    for (const c of CATEGORIES) expect(known.has(`house.cat.${c}`), c).toBe(true);
    for (const m of MATERIALS) expect(known.has(`house.mat.${m.id}`), m.id).toBe(true);
  });

  it('names every material slot people can restyle', () => {
    const known = base(L.en.keys());
    const missing = CATALOG.flatMap((c) => editableSlots(c).map(([slot]) => slot)).filter((s) => !known.has(`house.slot.${s}`));
    expect([...new Set(missing)]).toEqual([]);
  });

  it('has every game and every card of every game deck', () => {
    const known = base(L.en.keys());
    const need = GAME_IDS.flatMap((g) => [`games.g.${g}.name`, `games.g.${g}.tagline`, `games.g.${g}.how`, `games.style.${GAMES[g].style}`]);
    need.push(...['this-or-that', 'would-you-rather', 'mind-reader', 'future-predictions'].map((g) => `games.g.${g}.ask`));
    for (const [bank, n] of Object.entries(BANKS)) {
      for (let i = 0; i < n; i++) {
        if (bank === 'tot' || bank === 'wyr') need.push(`games.c.${bank}.${i}.a`, `games.c.${bank}.${i}.b`);
        else if (bank === 'trivia') need.push(`games.c.trivia.${i}.q`, ...[0, 1, 2, 3].map((k) => `games.c.trivia.${i}.a${k}`));
        else need.push(`games.c.${bank}.${i}`);
      }
      expect(known.has(`games.c.${bank}.${n}`) || known.has(`games.c.${bank}.${n}.a`) || known.has(`games.c.${bank}.${n}.q`), `${bank} has more cards than BANKS says`).toBe(false);
    }
    expect(need.filter((k) => !known.has(k))).toEqual([]);
  });

  it('names every date idea, vibe, budget, dream category and status', () => {
    const known = base(L.en.keys());
    const need = [
      ...IDEAS.map((_, i) => `dates.idea.${i}`),
      ...VIBES.map((v) => `dates.vibe.${v}`),
      ...[0, 1, 2, 3].flatMap((b) => [`dates.budget.${b}`, `dates.maxBudget.${b}`]),
      ...DREAM_CATEGORIES.map((c) => `future.cat.${c}`),
      ...STATUSES.flatMap((s) => [`future.status.${s}`, `future.empty.${s}.title`, `future.empty.${s}.body`]),
    ];
    expect(need.filter((k) => !known.has(k))).toEqual([]);
    expect(known.has(`dates.idea.${IDEAS.length}`)).toBe(false);
  });

  it('writes one kind of apostrophe', () => {
    for (const l of [L.en, L.fr]) expect([...l].filter(([, v]) => /\p{L}'\p{L}/u.test(v)).map(([k]) => k)).toEqual([]);
  });

  it('names every milestone', () => {
    const known = base(L.en.keys());
    const ids = milestones(
      { startedOn: null, pairedAt: '2026-01-01T00:00:00Z', events: [], folders: [], letters: [], parallel: [], dates: [], likes: [], dreams: [], games: [], houses: [], songs: [] },
      'UTC',
      15,
    ).map((m) => `story.m.${m.id}`);
    expect(ids.filter((k) => !known.has(k))).toEqual([]);
  });

  it('has every Parallel Day mission, and no more', () => {
    const known = base(L.en.keys());
    expect(MISSIONS.map((_, i) => `parallel.m.${i}`).filter((k) => !known.has(k))).toEqual([]);
    expect(known.has(`parallel.m.${MISSIONS.length}`)).toBe(false);
    for (const k of [...known].filter((k) => k.startsWith('home.')) as string[]) expect(k).not.toMatch(/^home\.mission/);
  });
});
