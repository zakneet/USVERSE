import { daysBetween, todayIn, type CalendarDate } from '@/i18n/format';

/**
 * Our Story: the couple's timeline and milestones, derived from what they
 * already share. Nothing here is stored; RLS decides what each person sees.
 */
export type StorySource = {
  startedOn: string | null;
  pairedAt: string;
  events: { id: string; title: string; starts_on: string }[];
  folders: { id: string; title: string; place_name: string | null; visited_on: string; emoji: string | null }[];
  letters: { id: string; sender_id: string; kind: 'note' | 'letter' | 'capsule' | 'surprise'; title: string | null; opens_at: string; created_at: string }[];
  parallel: { day: string; user_id: string }[];
  dates: { id: string; title: string; status: string; done_at: string | null }[];
  likes: { idea: number; user_id: string; created_at: string }[];
  dreams: { id: string; title: string; status: string; done_at: string | null; created_at: string }[];
  games: { id: string; game: string; status: string; finished_at: string | null }[];
  houses: { id: string; name: string; created_at: string }[];
  songs: { id: string; title: string; artist: string | null; created_at: string }[];
};

export type Moment =
  | { kind: 'began' | 'joined'; day: CalendarDate; at: string; id: string }
  | { kind: 'event' | 'place' | 'date' | 'dream' | 'house' | 'song'; day: CalendarDate; at: string; id: string; title: string; detail?: string | null; emoji?: string | null }
  | { kind: 'letter' | 'capsuleSealed' | 'capsuleOpened' | 'surpriseOpened'; day: CalendarDate; at: string; id: string; title: string | null; from: string }
  | { kind: 'parallel'; day: CalendarDate; at: string; id: string }
  | { kind: 'games'; day: CalendarDate; at: string; id: string; games: string[] };

const dayIn = (iso: string, tz: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : todayIn(tz, new Date(iso)));

/** Days both partners answered, with the moment the second answer made it whole. */
export function revealedDays(parallel: StorySource['parallel']) {
  const who = new Map<string, Set<string>>();
  for (const p of parallel) who.set(p.day, (who.get(p.day) ?? new Set()).add(p.user_id));
  return [...who].filter(([, s]) => s.size >= 2).map(([d]) => d);
}

/** Ideas both hearted, with when the second heart arrived. */
export function matchTimes(likes: StorySource['likes']) {
  const by = new Map<number, string[]>();
  for (const l of likes) by.set(l.idea, [...(by.get(l.idea) ?? []), l.created_at]);
  return [...by.values()].filter((t) => t.length >= 2).map((t) => t.sort()[1]);
}

/** Every moment up to now, newest first. */
export function timeline(src: StorySource, tz: string, now = new Date()): Moment[] {
  const today = todayIn(tz, now);
  const nowIso = now.toISOString();
  const out: Moment[] = [];
  if (src.startedOn) out.push({ kind: 'began', day: src.startedOn, at: src.startedOn, id: 'began' });
  out.push({ kind: 'joined', day: dayIn(src.pairedAt, tz), at: src.pairedAt, id: 'joined' });
  for (const e of src.events) out.push({ kind: 'event', day: e.starts_on, at: e.starts_on, id: e.id, title: e.title });
  for (const f of src.folders) out.push({ kind: 'place', day: f.visited_on, at: f.visited_on, id: f.id, title: f.title, detail: f.place_name, emoji: f.emoji });
  for (const l of src.letters) {
    if (l.kind === 'letter') out.push({ kind: 'letter', day: dayIn(l.created_at, tz), at: l.created_at, id: l.id, title: l.title, from: l.sender_id });
    if (l.kind === 'capsule') {
      out.push({ kind: 'capsuleSealed', day: dayIn(l.created_at, tz), at: l.created_at, id: `${l.id}-sealed`, title: null, from: l.sender_id });
      if (l.opens_at <= nowIso) out.push({ kind: 'capsuleOpened', day: dayIn(l.opens_at, tz), at: l.opens_at, id: l.id, title: l.title, from: l.sender_id });
    }
    // A surprise joins the story on the day it opens, never before.
    if (l.kind === 'surprise' && l.opens_at <= nowIso) out.push({ kind: 'surpriseOpened', day: dayIn(l.opens_at, tz), at: l.opens_at, id: l.id, title: l.title, from: l.sender_id });
  }
  for (const s of src.songs) out.push({ kind: 'song', day: dayIn(s.created_at, tz), at: s.created_at, id: s.id, title: s.title, detail: s.artist });
  for (const d of revealedDays(src.parallel)) out.push({ kind: 'parallel', day: d, at: d, id: `parallel-${d}` });
  for (const d of src.dates) if (d.status === 'done' && d.done_at) out.push({ kind: 'date', day: dayIn(d.done_at, tz), at: d.done_at, id: d.id, title: d.title });
  for (const d of src.dreams) if (d.status === 'done' && d.done_at) out.push({ kind: 'dream', day: dayIn(d.done_at, tz), at: d.done_at, id: d.id, title: d.title });
  for (const h of src.houses) out.push({ kind: 'house', day: dayIn(h.created_at, tz), at: h.created_at, id: h.id, title: h.name });
  const played = new Map<string, { at: string; games: string[] }>();
  for (const g of src.games) {
    if (g.status !== 'finished' || !g.finished_at) continue;
    const day = dayIn(g.finished_at, tz);
    const cur = played.get(day) ?? { at: g.finished_at, games: [] };
    if (!cur.games.includes(g.game)) cur.games.push(g.game);
    if (g.finished_at > cur.at) cur.at = g.finished_at;
    played.set(day, cur);
  }
  for (const [day, p] of played) out.push({ kind: 'games', day, at: p.at, id: `games-${day}`, games: p.games });
  return out.filter((m) => m.day <= today).sort((a, b) => (a.day === b.day ? (a.at < b.at ? 1 : -1) : a.day < b.day ? 1 : -1));
}

/** Moments grouped by month ("YYYY-MM"), newest month first. */
export function byMonth(moments: Moment[]) {
  const out: { month: string; moments: Moment[] }[] = [];
  for (const m of moments) {
    const month = m.day.slice(0, 7);
    if (out.at(-1)?.month === month) out.at(-1)!.moments.push(m);
    else out.push({ month, moments: [m] });
  }
  return out;
}

export type MilestoneId =
  | 'days100'
  | 'year1'
  | 'days1000'
  | 'firstPlace'
  | 'places10'
  | 'firstLetter'
  | 'firstCapsule'
  | 'words25'
  | 'firstParallel'
  | 'parallel10'
  | 'firstMatch'
  | 'firstDate'
  | 'dates5'
  | 'firstDream'
  | 'dreamLived'
  | 'firstGame'
  | 'games25'
  | 'allGames'
  | 'firstHouse';

export type Milestone = { id: MilestoneId; emoji: string; reached: CalendarDate | null; n: number; of: number };

const addDays = (d: CalendarDate, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Milestones: reached the day the nth thing happened. No streaks, nothing to lose. */
export function milestones(src: StorySource, tz: string, totalGames: number, now = new Date()): Milestone[] {
  const today = todayIn(tz, now);
  const nowIso = now.toISOString();
  const count = (id: MilestoneId, emoji: string, times: string[], of: number): Milestone => {
    const sorted = times.map((t) => dayIn(t, tz)).sort();
    return { id, emoji, n: Math.min(sorted.length, of), of, reached: sorted.length >= of ? sorted[of - 1] : null };
  };
  const together = (id: MilestoneId, emoji: string, days: number): Milestone => {
    if (!src.startedOn) return { id, emoji, n: 0, of: days, reached: null };
    const on = addDays(src.startedOn, days);
    const n = Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${src.startedOn}T12:00:00Z`)) / 86400000));
    return { id, emoji, n: Math.min(n, days), of: days, reached: on <= today ? on : null };
  };
  const letters = src.letters.filter((l) => l.kind === 'letter').map((l) => l.created_at);
  const capsules = src.letters.filter((l) => l.kind === 'capsule').map((l) => l.created_at);
  const parallel = revealedDays(src.parallel);
  const lived = src.dates.filter((d) => d.status === 'done' && d.done_at).map((d) => d.done_at!);
  const dreamsLived = src.dreams.filter((d) => d.status === 'done' && d.done_at).map((d) => d.done_at!);
  const finished = src.games.filter((g) => g.status === 'finished' && g.finished_at);
  const firstOfEach = new Map<string, string>();
  for (const g of [...finished].sort((a, b) => (a.finished_at! < b.finished_at! ? -1 : 1))) if (!firstOfEach.has(g.game)) firstOfEach.set(g.game, g.finished_at!);
  return [
    together('days100', '💯', 100),
    together('year1', '🎂', 365),
    together('days1000', '🌌', 1000),
    count(
      'firstPlace',
      '📍',
      src.folders.map((f) => f.visited_on),
      1,
    ),
    count(
      'places10',
      '🗺️',
      src.folders.map((f) => f.visited_on),
      10,
    ),
    count('firstLetter', '💌', letters, 1),
    count('firstCapsule', '⏳', capsules, 1),
    count(
      'words25',
      '✉️',
      src.letters.filter((l) => l.created_at <= nowIso).map((l) => l.created_at),
      25,
    ),
    count('firstParallel', '🌗', parallel, 1),
    count('parallel10', '🌕', parallel, 10),
    count('firstMatch', '💞', matchTimes(src.likes), 1),
    count('firstDate', '🥂', lived, 1),
    count('dates5', '🎟️', lived, 5),
    count(
      'firstDream',
      '🌠',
      src.dreams.map((d) => d.created_at),
      1,
    ),
    count('dreamLived', '✨', dreamsLived, 1),
    count(
      'firstGame',
      '🎲',
      finished.map((g) => g.finished_at!),
      1,
    ),
    count(
      'games25',
      '🏆',
      finished.map((g) => g.finished_at!),
      25,
    ),
    count('allGames', '👑', [...firstOfEach.values()], totalGames),
    count(
      'firstHouse',
      '🏡',
      src.houses.map((h) => h.created_at),
      1,
    ),
  ];
}

/** The numbers a surprise shows when it opens. Zero counts are left out, except the days together. */
export function ourNumbers(src: StorySource, today: CalendarDate) {
  const since = src.startedOn ?? dayIn(src.pairedAt, 'UTC');
  const all: { key: 'days' | 'places' | 'letters' | 'parallel' | 'dates' | 'games' | 'dreams' | 'songs'; value: number }[] = [
    { key: 'days', value: Math.max(0, daysBetween(since, today)) },
    { key: 'places', value: src.folders.length },
    { key: 'letters', value: src.letters.filter((l) => l.opens_at <= `${today}T23:59:59Z`).length },
    { key: 'parallel', value: revealedDays(src.parallel).length },
    { key: 'dates', value: src.dates.filter((d) => d.status === 'done').length },
    { key: 'games', value: src.games.filter((g) => g.status === 'finished').length },
    { key: 'dreams', value: src.dreams.filter((d) => d.status === 'done').length },
    { key: 'songs', value: src.songs.length },
  ];
  return all.filter((n) => n.key === 'days' || n.value > 0);
}
