import { keeper } from './keeper';

/** Frees the island before another 3D screen opens: a phone has no room for both. */
export const releaseWorld = () => keeper.end();
