// What a push says. Strings come from the app's locale files (copied by
// scripts/push-strings.mjs). A push never carries anything a partner wrote; with
// previews off it does not even name them.
import strings from './push-strings.json' with { type: 'json' };

export type PushKind =
  | 'nudge'
  | 'note'
  | 'letter'
  | 'capsule'
  | 'surprise'
  | 'song'
  | 'lovecheck'
  | 'game'
  | 'turn'
  | 'answered'
  | 'revealed'
  | 'match'
  | 'date'
  | 'dream'
  | 'comment'
  | 'place'
  | 'test';
export type PushCategory = 'love' | 'play' | 'plans';
export type PushLang = keyof typeof strings;

export const CATEGORY: Record<Exclude<PushKind, 'test'>, PushCategory> = {
  nudge: 'love',
  note: 'love',
  letter: 'love',
  capsule: 'love',
  surprise: 'love',
  song: 'love',
  lovecheck: 'love',
  game: 'play',
  turn: 'play',
  answered: 'play',
  revealed: 'play',
  match: 'plans',
  date: 'plans',
  dream: 'plans',
  comment: 'plans',
  place: 'plans',
};

/** Where tapping the notification leads, inside the app. */
export function pushUrl(kind: PushKind, ref?: string | null): string {
  switch (kind) {
    case 'note':
    case 'letter':
    case 'capsule':
    case 'surprise':
      return '/letters';
    case 'song':
      return '/songs';
    case 'lovecheck':
      return '/love';
    case 'game':
    case 'turn':
      return ref ? `/game/${ref}` : '/play';
    case 'answered':
    case 'revealed':
      return '/parallel';
    case 'match':
    case 'date':
      return '/dates';
    case 'dream':
      return ref ? `/future/${ref}` : '/future';
    case 'comment':
      return ref ? `/house/${ref}` : '/house';
    case 'place':
      return ref ? `/folder/${ref}` : '/places';
    default:
      return '/';
  }
}

export function langOf(locale: string | null | undefined): PushLang {
  const base = (locale ?? '').slice(0, 2).toLowerCase();
  return base === 'fr' || base === 'ar' ? base : 'en';
}

const isolate = (text: string) => (text ? `\u2068${text}\u2069` : text);
const fill = (template: string, vars: Record<string, string>) => template.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? '');

export function composePush(p: { kind: PushKind; locale: string | null | undefined; previews: boolean; name: string; nudge?: string | null }): { title: string; body: string } {
  const s = strings[langOf(p.locale)];
  if (p.kind === 'test') return { title: s.push.testTitle, body: s.push.testBody };
  if (!p.previews) return { title: 'USVERSE', body: s.push.generic };
  const name = isolate(p.name.trim() || 'USVERSE');
  if (p.kind === 'nudge') {
    const what = s.nudge.kind[p.nudge as keyof typeof s.nudge.kind];
    return { title: 'USVERSE', body: what ? fill(s.nudge.received, { name, what }) : s.push.generic };
  }
  return { title: 'USVERSE', body: fill(s.push[p.kind], { name }) };
}
