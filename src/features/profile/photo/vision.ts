import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import { aim, type Hint, type Oval, type Picture, read, type Reading, type Trouble } from './measure';
import { unpack } from './pack';

/** The face reader itself: a large file, loaded by `reader.web.ts` once somebody chooses a photo. */

/** Longest side of the picture that is looked at. */
const SIDE = 1400;

export type Reader = { face: FaceLandmarker; hair: ImageSegmenter };

type Tool = typeof import('@mediapipe/tasks-vision');
const url = (b: ArrayBuffer, type: string) => URL.createObjectURL(new Blob([b], { type }));

/** Our bundler cannot take the library in, so the browser loads it as the module it is. */
function load(code: ArrayBuffer): Promise<Tool> {
  const at = url(code, 'text/javascript');
  const name = `usverseFace${Date.now()}`;
  const page = window as unknown as Record<string, unknown>;
  const tag = document.createElement('script');
  return new Promise<Tool>((resolve, reject) => {
    page[name] = resolve;
    tag.type = 'module';
    tag.textContent = `import * as tool from '${at}'; window.${name}(tool);`;
    tag.onerror = () => reject(new Error('face tool'));
    setTimeout(() => reject(new Error('face tool')), 20000);
    document.head.append(tag);
  }).finally(() => {
    delete page[name];
    tag.remove();
    URL.revokeObjectURL(at);
  });
}

export async function open(): Promise<Reader> {
  const [{ FaceLandmarker, ImageSegmenter }, loader, engine, face, hair] = await Promise.all([unpack('tool').then(load), unpack('loader'), unpack('engine'), unpack('face'), unpack('hair')]);
  const files = { wasmLoaderPath: url(loader, 'text/javascript'), wasmBinaryPath: url(engine, 'application/wasm') };
  const from = (b: ArrayBuffer) => ({ modelAssetBuffer: new Uint8Array(b), delegate: 'CPU' as const });
  try {
    return {
      face: await FaceLandmarker.createFromOptions(files, { baseOptions: from(face), runningMode: 'IMAGE', numFaces: 3, outputFaceBlendshapes: true }),
      hair: await ImageSegmenter.createFromOptions(files, { baseOptions: from(hair), runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false }),
    };
  } finally {
    Object.values(files).forEach((u) => URL.revokeObjectURL(u));
  }
}

const areaOf = (p: { x: number }[]) => Math.abs(p[454].x - p[234].x);
/** With several people in the picture, the largest face is the one that counts. */
const largest = (faces: { x: number }[][]) => faces.reduce((best, f, i) => (areaOf(f) > areaOf(faces[best]) ? i : best), 0);

/** A quick look at what the camera sees: is the face where it should be? */
export function glance({ face }: Reader, canvas: HTMLCanvasElement, oval: Oval): Hint {
  const found = face.detect(canvas).faceLandmarks;
  if (!found.length) return 'none';
  const { width, height } = canvas;
  const { data } = canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, width, height);
  return aim({ data, width, height }, found[largest(found)], oval);
}

export async function look({ face, hair }: Reader, photo: string | HTMLCanvasElement): Promise<Reading | Trouble> {
  const image = await createImageBitmap(typeof photo === 'string' ? await (await fetch(photo)).blob() : photo, { imageOrientation: 'from-image' });
  const k = Math.min(1, SIDE / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * k);
  canvas.height = Math.round(image.height * k);
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const found = face.detect(canvas);
  if (!found.faceLandmarks.length) return 'none';
  const who = largest(found.faceLandmarks);
  const mood = found.faceBlendshapes[who]?.categories ?? [];
  const of = (name: string) => mood.find((m) => m.categoryName === name)?.score ?? 0;
  const { width, height } = canvas;
  const pic: Picture = { data: c.getImageData(0, 0, width, height).data, width, height };
  const seg = hair.segment(canvas);
  const mask = seg.categoryMask!;
  const small = mask.getAsUint8Array();
  const full = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const row = Math.floor((y / height) * mask.height) * mask.width;
    for (let x = 0; x < width; x++) full[y * width + x] = small[row + Math.floor((x / width) * mask.width)] === 1 ? 1 : 0;
  }
  seg.close();
  return read(pic, found.faceLandmarks[who], full, (of('mouthSmileLeft') + of('mouthSmileRight')) / 2);
}
