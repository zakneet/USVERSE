/**
 * The last picture of our first page, kept on this device only: it stands there
 * at once the next time, until the living one has arrived.
 */
const BOX = 'usverse-front';
export type Shape = 'tall' | 'wide';
const at = (shape: Shape) => `${location.origin}/__front/${shape}`;
const possible = () => typeof caches !== 'undefined' && typeof location !== 'undefined';

/** `key` says whose picture it is, and of which day: any other is not shown. */
export async function lastPicture(key: string, shape: Shape): Promise<string | null> {
  if (!possible()) return null;
  try {
    const r = await (await caches.open(BOX)).match(at(shape));
    return r && r.headers.get('x-key') === key ? URL.createObjectURL(await r.blob()) : null;
  } catch {
    return null;
  }
}

export async function keepPicture(key: string, shape: Shape, canvas: HTMLCanvasElement) {
  if (!possible()) return;
  const k = Math.min(1, 720 / Math.min(canvas.width, canvas.height));
  const small = document.createElement('canvas');
  small.width = Math.round(canvas.width * k);
  small.height = Math.round(canvas.height * k);
  small.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
  const blob = await new Promise<Blob | null>((done) => small.toBlob(done, 'image/webp', 0.78));
  if (!blob) return;
  try {
    await (await caches.open(BOX)).put(at(shape), new Response(blob, { headers: { 'content-type': blob.type, 'x-key': key } }));
  } catch {
    // No room: the usual picture, next time.
  }
}

/** Leaving the account, or our space: nothing of us stays on this device. */
export const forgetPictures = () => (possible() ? caches.delete(BOX).then(undefined, () => false) : Promise.resolve(false));
