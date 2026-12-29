import { GLYPHS, type Puzzle, TINTS } from './rules';

/** What can be said through the speaking tube: pictures need no translation. */
export const SIGNS = {
  up: '⬆️',
  down: '⬇️',
  left: '⬅️',
  right: '➡️',
  heart: '❤️',
  star: '⭐',
  clover: '🍀',
  drop: '💧',
  ring: '🟣',
  gem: '🔶',
  sun: '☀️',
  moon: '🌙',
  key: '🔑',
  crown: '👑',
  anchor: '⚓',
  cat: '🐱',
  fish: '🐟',
  bell: '🔔',
  tree: '🌲',
  umbrella: '☂️',
  mushroom: '🍄',
  boat: '⛵',
  n0: '0️⃣',
  n1: '1️⃣',
  n2: '2️⃣',
  n3: '3️⃣',
  n4: '4️⃣',
  n5: '5️⃣',
  n6: '6️⃣',
  n7: '7️⃣',
  n8: '8️⃣',
  n9: '9️⃣',
  yes: '👍',
  no: '❌',
  what: '❓',
  wait: '⏳',
  stop: '✋',
  lol: '😂',
  love: '🥰',
} as const;
export type Sign = keyof typeof SIGNS;
export const isSign = (s: unknown): s is Sign => typeof s === 'string' && Object.hasOwn(SIGNS, s);

const WAY: Sign[] = ['up', 'down', 'left', 'right'];
const digits = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `n${a + i}` as Sign);
export const TALK: Sign[] = ['yes', 'no', 'what', 'wait', 'lol', 'love'];
/** Which signs stand on the three valves. */
export const VALVE = [0, 1, 3] as const;
/** The words one needs in front of half a lock: only what can be seen from there. */
export function wordsFor(p: Puzzle, clue: boolean): Sign[] {
  const some = (a: readonly number[], of: readonly string[]) => [...new Set(a)].sort((x, y) => x - y).map((i) => of[i] as Sign);
  switch (p.kind) {
    case 'maze':
      return [...WAY, 'stop', ...digits(2, 5)];
    case 'valves':
      return [...some(VALVE, TINTS), ...WAY, 'stop'];
    case 'safe':
      return [...(clue ? TINTS : some(p.order, TINTS)), ...digits(0, 9)];
    case 'runes':
      return some(clue ? p.seq.map((i) => p.board[i]) : p.board, GLYPHS);
    case 'clock':
      return clue
        ? [
            ...some(
              p.faces.map((f) => f.mark),
              GLYPHS,
            ),
            ...digits(0, 9),
          ]
        : [GLYPHS[p.mark], ...digits(0, 9)];
    case 'stars':
      return [...WAY, ...digits(1, p.n)];
    case 'bells':
      return some(
        Array.from({ length: p.n }, (_, i) => i),
        TINTS,
      );
  }
}
/** The sign on a part of a machine, for those who cannot see it. */
export function signOf(p: Puzzle, part: string): Sign | null {
  const i = parseInt(part, 10);
  if (p.kind === 'runes') return GLYPHS[p.board[i]];
  if (p.kind === 'bells') return TINTS[i] ?? null;
  if (p.kind === 'valves') return TINTS[VALVE[i]];
  return null;
}
