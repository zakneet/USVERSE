import { create } from 'zustand';

/**
 * A realistic photo of the current view, developed by the path tracer inside
 * the 3D canvas (web). The screen around the canvas shows progress and the result.
 */
export type PhotoState = {
  status: 'idle' | 'rendering' | 'done' | 'failed';
  progress: number;
  url: string | null;
  start: () => void;
  setProgress: (p: number) => void;
  finish: (url: string) => void;
  fail: () => void;
  close: () => void;
};

export const usePhoto = create<PhotoState>((set) => ({
  status: 'idle',
  progress: 0,
  url: null,
  start: () => set({ status: 'rendering', progress: 0, url: null }),
  setProgress: (progress) => set({ progress }),
  finish: (url) => set({ status: 'done', progress: 1, url }),
  fail: () => set({ status: 'failed', url: null }),
  close: () => set({ status: 'idle', progress: 0, url: null }),
}));

/** Samples per pixel to aim for, and the most time to spend (phones stop earlier with fewer samples). */
export const PHOTO_SAMPLES = 256;
export const PHOTO_SECONDS = 50;
/** Most pixels traced; a denser screen gets a slightly softer photo with less grain. */
export const PHOTO_PIXELS = 1_200_000;
