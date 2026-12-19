export type LetterKind = 'note' | 'letter' | 'capsule' | 'surprise';

export type Letter = {
  id: string;
  couple_id: string;
  sender_id: string;
  kind: LetterKind;
  title: string | null;
  opens_at: string;
  read_at: string | null;
  created_at: string;
  /** Null while a capsule or surprise is still sealed for the reader. */
  body: string | null;
  voice_path: string | null;
  voice_ms: number | null;
  /** Memory items chosen for a surprise (empty for other letters, and while sealed). */
  photos: string[];
};

/** Letters that stay closed until a chosen day. */
export const isTimed = (kind: LetterKind) => kind === 'capsule' || kind === 'surprise';

/** Capsules open at this hour of the chosen day, in the writer's time zone. */
export const CAPSULE_HOUR = 9;

export const isSealed = (l: Pick<Letter, 'opens_at'>, now = Date.now()) => Date.parse(l.opens_at) > now;

/** Letters waiting for me: from my partner, already open, not read yet. */
export const unread = (letters: Letter[], me: string, now = Date.now()) => letters.filter((l) => l.sender_id !== me && !l.read_at && !isSealed(l, now));

/** The next capsule or surprise my partner sealed for me, if any. */
export function nextCapsule(letters: Letter[], me: string, now = Date.now()): Letter | null {
  const sealed = letters.filter((l) => isTimed(l.kind) && l.sender_id !== me && isSealed(l, now));
  sealed.sort((a, b) => Date.parse(a.opens_at) - Date.parse(b.opens_at));
  return sealed[0] ?? null;
}

/** Whole days until an instant, rounded up (opens "in 1 day" until it has opened). */
export const daysUntil = (iso: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / 86400000));

/** A calendar date `n` days after another (YYYY-MM-DD, no time zone involved). */
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
