import { type CoatName, COATS, type RGB, type Species } from '@/features/world/people/coat';

/** The animal we raise together. */
export type OurPet = {
  couple_id: string;
  name: string;
  kind: Species;
  coat: CoatName;
  collar: Collar;
  born_at: string;
  love: number;
  fed_at: string | null;
  washed_at: string | null;
  played_at: string | null;
  stroked_at: string | null;
};
export const COLLARS = ['red', 'pink', 'gold', 'green', 'blue', 'violet', 'white', 'black'] as const;
export type Collar = (typeof COLLARS)[number];
/** Collars as painted in 3D (linear light), and on a button. */
export const COLLAR: Record<Collar, { rgb: RGB; hex: string }> = {
  red: { rgb: [0.6, 0.03, 0.09], hex: '#D63A50' },
  pink: { rgb: [0.82, 0.2, 0.38], hex: '#F0809F' },
  gold: { rgb: [0.78, 0.44, 0.05], hex: '#E9AE3A' },
  green: { rgb: [0.06, 0.34, 0.16], hex: '#3E9C66' },
  blue: { rgb: [0.05, 0.2, 0.58], hex: '#3D74C9' },
  violet: { rgb: [0.24, 0.09, 0.5], hex: '#8055BE' },
  white: { rgb: [0.8, 0.76, 0.7], hex: '#F3EDE4' },
  black: { rgb: [0.02, 0.02, 0.024], hex: '#2B2830' },
};
export const NAME_MAX = 24;
export type Care = 'feed' | 'wash' | 'play' | 'stroke';
export const CARES: readonly Care[] = ['feed', 'play', 'stroke', 'wash'];
const LAST = { feed: 'fed_at', wash: 'washed_at', play: 'played_at', stroke: 'stroked_at' } as const;
/** Hours after which it fancies something again. */
const AGAIN: Record<Care, number> = { feed: 7, play: 5, stroke: 3, wash: 60 };

export const readPet = (row: unknown): OurPet | null => {
  const p = row as OurPet | null;
  return p && p.kind in COATS && (COATS[p.kind] as readonly string[]).includes(p.coat) && COLLARS.includes(p.collar) ? p : null;
};
/** 0 when it has just moved in, 1 grown up: half by the days, half by our care. It never shrinks. */
export function grown(p: Pick<OurPet, 'born_at' | 'love'>, now = Date.now()) {
  const days = Math.max(0, (now - Date.parse(p.born_at)) / 86400e3);
  return 0.5 * Math.min(1, days / 14) + 0.5 * Math.min(1, p.love / 40);
}
export const stageOf = (age: number) => (age < 0.34 ? 'baby' : age < 0.8 ? 'young' : 'grown');
/** What it would like most right now; nothing when all is well. A wish, never a complaint. */
export function fancies(p: OurPet, now = Date.now()): Care | null {
  let best: Care | null = null;
  let most = 1;
  for (const c of CARES) {
    const last = p[LAST[c]];
    const wait = (now - Date.parse(last ?? p.born_at)) / 3600e3 / AGAIN[c] + (last || c === 'wash' ? 0 : 1);
    if (wait > most) [most, best] = [wait, c];
  }
  return best;
}
export const cared = (p: OurPet, c: Care, at: string): OurPet => ({ ...p, love: p.love + (Date.parse(p[LAST[c]] ?? '1970-01-01') < Date.parse(at) - 3600e3 ? 1 : 0), [LAST[c]]: at });
