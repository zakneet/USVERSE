import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, SRGBColorSpace, Texture, type WebGLRenderer } from 'three';
import { fileUrl, type Detail } from './files';
import { picture } from './surfaces';

/** The sheet of leaves, blossoms and wild flowers (tools/art/foliage.py): 4 x 4 cards, stems down. */
export const CARDS = {
  beech: 0,
  beechFull: 1,
  oak: 2,
  ivy: 3,
  blossom: 4,
  blossomFull: 5,
  bougainvillea: 6,
  cypress: 7,
  lavender: 8,
  daisy: 9,
  poppy: 10,
  fern: 11,
  tuft: 12,
  bush: 13,
  rose: 14,
  olive: 15,
} as const;
export type Card = keyof typeof CARDS;

/** Corner and size of a card on the sheet; v grows upwards along the stem. */
export function cardAt(c: Card) {
  const i = CARDS[c];
  // The sheet is drawn with its first row at the top of the picture's stems-down layout.
  return { u: (i % 4) / 4, v: 0.75 - Math.floor(i / 4) / 4, s: 0.25 };
}

export type LeafSheet = { map: Texture; relief: Texture };

export async function leafSheet(gl: WebGLRenderer, detail: Detail): Promise<LeafSheet> {
  const load = async (k: 'a' | 'n') => {
    const t = new Texture((await picture(fileUrl('tex', `foliage_${k}`, detail))) as HTMLImageElement);
    t.flipY = false;
    t.colorSpace = k === 'a' ? SRGBColorSpace : NoColorSpace;
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    gl.initTexture(t);
    return t;
  };
  const [map, relief] = await Promise.all([load('a'), load('n')]);
  return { map, relief };
}
