import { create } from 'zustand';

/** What matters most to this person: smooth movement, a bit of both, or the sharpest picture. */
export type Picture = 'smooth' | 'balanced' | 'full';
export const PICTURES: readonly Picture[] = ['smooth', 'balanced', 'full'];
const KEY = 'usverse.world.picture';

function read(): Picture {
  try {
    const p = localStorage.getItem(KEY) as Picture;
    return PICTURES.includes(p) ? p : 'balanced';
  } catch {
    return 'balanced';
  }
}

/** How sharp the 3D world is drawn. Kept on this device: two phones are never alike. */
export const usePicture = create<{ picture: Picture; set: (p: Picture) => void }>((set) => ({
  picture: typeof localStorage === 'undefined' ? 'balanced' : read(),
  set: (picture) => {
    set({ picture });
    try {
      localStorage.setItem(KEY, picture);
    } catch {
      // Private browsing: it holds for this visit.
    }
  },
}));
