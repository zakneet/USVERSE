import type { Hint, Oval, Reading, Trouble } from './measure';
import type { Reader } from './vision';

/** Can this device read a face from a photo by itself? */
export const canRead = () => typeof WebAssembly === 'object' && typeof DecompressionStream === 'function' && typeof createImageBitmap === 'function';

let ready: Promise<Reader> | null = null;

/** Gets the reader ready while the person is still choosing a photo. */
export function warmUp(): Promise<Reader> {
  ready ??= import('./vision')
    .then((v) => v.open())
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

/** Frees the reader and everything it remembers. */
export function putAway() {
  const r = ready;
  ready = null;
  r?.then(({ face, hair }) => {
    face.close();
    hair.close();
  }).catch(() => undefined);
}

/** Reads a photo on this device. It is neither sent nor stored. */
export async function readPhoto(photo: string | HTMLCanvasElement): Promise<Reading | Trouble> {
  const reader = await warmUp();
  return (await import('./vision')).look(reader, photo);
}

/** Looks at one picture of the camera, once the reader is ready. */
export async function watch(): Promise<(canvas: HTMLCanvasElement, oval: Oval) => Hint> {
  const reader = await warmUp();
  const { glance } = await import('./vision');
  return (canvas, oval) => glance(reader, canvas, oval);
}
