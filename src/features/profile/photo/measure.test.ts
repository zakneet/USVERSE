import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { defaultAvatar, TRAITS } from '@/design/components/avatar-spec';
import mesh from './face.fixture.json';
import { aim, avatarFrom, bridgeOf, hairOfPhoto, irisIndex, type Picture, type Point, read, type Reading, toneOf, traits, trouble } from './measure';

const [W, H] = [600, 800];
/** The average face of the reader (MediaPipe's canonical mesh, in centimetres), as it would find it in a picture. */
const face = (px = 16, dx = 0, dy = 0, turn = 0): Point[] =>
  mesh.map(([x, y, z]) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return { x: (W / 2 + dx + (x * c + z * s) * px) / W, y: (H / 2 + dy - y * px) / H, z: ((x * s - z * c) * px) / W };
  });
type Paint = (x: number, y: number) => [number, number, number];
const picture = (paint: Paint): Picture => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set([...paint(x, y), 255], (y * W + x) * 4);
  return { data, width: W, height: H };
};
const mask = (on: (x: number, y: number) => boolean) => Uint8Array.from({ length: W * H }, (_, i) => (on(i % W, Math.floor(i / W)) ? 1 : 0));
const skin: Paint = () => [214, 164, 130];

describe('reading a face', () => {
  it('finds nothing special in the average face, and what is special in others', () => {
    const f = traits(face(), W, H);
    for (const t of TRAITS) expect(Math.abs(f[t]), t).toBeLessThan(0.45);
    const wide = face();
    for (const i of [61, 291]) wide[i].x = 0.5 + (wide[i].x - 0.5) * 1.3;
    expect(traits(wide, W, H).mouth).toBeGreaterThan(f.mouth + 0.4);
    // The same mouth, smiling, is not a wide one.
    expect(traits(wide, W, H, 1).mouth).toBeLessThan(traits(wide, W, H).mouth);
  });

  it('says when a photo cannot be used', () => {
    expect(trouble(face(), W, H)).toBeNull();
    expect(trouble(face(4), W, H)).toBe('small');
    expect(trouble(face(16, 0, 0, 0.7), W, H)).toBe('turned');
    expect(
      read(
        picture(() => [9, 7, 6]),
        face(),
        mask(() => false),
        0,
      ),
    ).toBe('dark');
  });

  it('guides the face in front of the camera', () => {
    const pic = picture(skin);
    const oval = { x: W / 2, y: H / 2, rx: 150, ry: 204 };
    expect(aim(pic, face(), oval)).toBe('hold');
    expect(aim(pic, face(7), oval)).toBe('far');
    expect(aim(pic, face(25), oval)).toBe('near');
    expect(aim(pic, face(16, 90), oval)).toBe('aside');
    expect(aim(pic, face(17, 0, 0, 0.62), oval)).toBe('turned');
    expect(
      aim(
        picture(() => [30, 22, 18]),
        face(),
        oval,
      ),
    ).toBe('dark');
  });

  it('tells skins, eyes and glasses apart', () => {
    const tones = ['#FFE4D2', '#F0C3A2', '#D9A27C', '#B98763', '#8F6446', '#5A3E2C'].map((c) => toneOf(c).tone);
    expect([...tones].sort((a, b) => a - b)).toEqual(tones);
    expect(Math.min(...tones)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...tones)).toBeLessThanOrEqual(5);
    expect(irisIndex('#2a1710')).toBe(0);
    expect(irisIndex('#5b87a8')).toBe(4);
    expect(irisIndex('#6e8f5e')).toBe(3);
    const p = face();
    expect(bridgeOf(picture(skin), p)).toBeLessThan(0.02);
    const y0 = p[168].y * H + 6;
    expect(
      bridgeOf(
        picture((x, y) => (Math.abs(y - y0) < 3 ? [30, 25, 30] : skin(x, y))),
        p,
      ),
    ).toBeGreaterThan(0.13);
  });

  it('measures the length of hair', () => {
    const p = face();
    const pic = picture(() => [70, 45, 30]);
    const [top, chin] = [p[10].y * H, p[152].y * H];
    const beside = (x: number) => Math.abs(x - W / 2) > 95 && Math.abs(x - W / 2) < 170;
    expect(
      hairOfPhoto(
        pic,
        p,
        mask(() => false),
      ),
    ).toMatchObject({ length: 'unseen', color: null });
    const cap = (x: number, y: number) => Math.abs(x - W / 2) < 110 && y < top + 20 && y > top - 60;
    expect(hairOfPhoto(pic, p, mask(cap)).length).toBe('short');
    expect(
      hairOfPhoto(
        pic,
        p,
        mask((x, y) => cap(x, y) || (beside(x) && y > top && y < chin + 130)),
      ).length,
    ).toBe('long');
  });
});

describe('from what was read to an avatar', () => {
  const was = { ...defaultAvatar(1), hair: 'wavy' as const, accessory: 'flower' as const };
  const r: Reading = { face: { ...was.face, nose: 0.337 }, skin: '#D9A27C', hair: { length: 'short', curl: 0.2, color: '#5A3825' }, iris: '#5F3E24', beard: 'full', glasses: false };

  it('keeps what the photo does not show', () => {
    const a = avatarFrom({ ...r, hair: { length: 'unseen', curl: 0, color: null }, iris: null }, was, 'boy');
    expect(a).toMatchObject({ hair: 'wavy', hairColor: was.hairColor, iris: was.iris, accessory: 'flower', made: 'photo', dye: null });
  });
  it('takes hair, beard and glasses from it', () => {
    expect(avatarFrom(r, was, 'boy')).toMatchObject({ hair: 'short', beard: 'full', dye: '#5A3825' });
    expect(avatarFrom({ ...r, glasses: true }, was, 'boy').accessory).toBe('glasses');
    expect(avatarFrom({ ...r, hair: { ...r.hair, curl: 0.7 } }, was, 'boy').hair).toBe('curly');
    expect(avatarFrom({ ...r, hair: { ...r.hair, length: 'long', curl: 0.7 } }, was, 'girl').hair).toBe('curls');
    expect(avatarFrom(r, was, 'girl')).toMatchObject({ beard: 'none', hair: 'bun' });
    expect(avatarFrom({ ...r, hair: { ...r.hair, color: '#050103' } }, was, 'boy')).toMatchObject({ dye: null, hairColor: 0 });
    expect(avatarFrom(r, was, 'boy').face.nose).toBe(0.35);
  });
});

describe('the face reader we ship', () => {
  it('knows no address outside the app', () => {
    const code = gunzipSync(readFileSync('assets/face/tool.bin')).toString();
    expect(code).toContain('FaceLandmarker');
    expect(code).not.toMatch(/https?:\/\/|odml|x-goog|sendBeacon/);
  });
});
