/** Love check-in: the five ways of feeling loved, shown with a sticker each. Nothing is scored. */
export const LOVE_LANGS = ['words', 'time', 'gifts', 'service', 'touch'] as const;
export type LoveLang = (typeof LOVE_LANGS)[number];

export const LOVE_STICKER: Record<LoveLang, string> = { words: '💬', time: '⏳', gifts: '🎁', service: '☕', touch: '🤗' };

/** Ideas offered for each language, as `love.idea.<lang>.<n>` in the locale files. */
export const IDEAS_PER_LANG = 4;

export type LoveCheckin = {
  id: string;
  couple_id: string;
  user_id: string;
  week: string;
  receive: LoveLang[];
  give: LoveLang[];
  note: string | null;
  shared: boolean;
  created_at: string;
  updated_at: string;
};

/** Toggles a language in a choice of at most `max`, keeping the order of taps. */
export function toggleLang(list: LoveLang[], lang: LoveLang, max = 2): LoveLang[] {
  if (list.includes(lang)) return list.filter((l) => l !== lang);
  return list.length >= max ? [...list.slice(1), lang] : [...list, lang];
}

/** This week's check-ins (mine, and my partner's once swapped) and the earlier weeks we both shared. */
export function splitWeeks(rows: LoveCheckin[], me: string, week: string) {
  const mine = rows.find((r) => r.user_id === me && r.week === week) ?? null;
  const theirs = rows.find((r) => r.user_id !== me && r.week === week) ?? null;
  const weeks = [...new Set(rows.filter((r) => r.week < week && r.user_id !== me).map((r) => r.week))].sort().reverse();
  const past = weeks.map((w) => ({ week: w, mine: rows.find((r) => r.user_id === me && r.week === w) ?? null, theirs: rows.find((r) => r.user_id !== me && r.week === w)! }));
  return { mine, theirs, past };
}
