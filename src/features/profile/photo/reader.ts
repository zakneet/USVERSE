import type { Hint, Oval, Reading, Trouble } from './measure';

/** The face reader runs in the web app; elsewhere avatars are made by hand. */
export const canRead = () => false;
export const warmUp = async () => undefined as unknown;
export const putAway = () => {};
export const readPhoto = async (_photo: string | HTMLCanvasElement): Promise<Reading | Trouble> => 'none';
export const watch = async (): Promise<(canvas: HTMLCanvasElement, oval: Oval) => Hint> => () => 'none';
