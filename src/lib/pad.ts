import { create } from 'zustand';

export type Hand = 'left' | 'right';
const KEY = 'usverse.world.pad';
type Pad = { hand: Hand; /** Fill the whole phone when it lies down. */ fill: boolean };
const FIRST: Pad = { hand: 'right', fill: true };

function read(): Pad {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Pad>;
    return { hand: p.hand === 'left' ? 'left' : 'right', fill: p.fill !== false };
  } catch {
    return FIRST;
  }
}

/** How this phone is held: which thumb steers. Kept on this device. */
export const usePad = create<Pad & { set: (p: Partial<Pad>) => void }>((set, get) => ({
  ...(typeof localStorage === 'undefined' ? FIRST : read()),
  set: (p) => {
    set(p);
    try {
      localStorage.setItem(KEY, JSON.stringify({ hand: get().hand, fill: get().fill }));
    } catch {
      // Private browsing: it holds for this visit.
    }
  },
}));
