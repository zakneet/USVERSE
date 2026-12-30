import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { fonts } from '@/design/tokens';
import { resolveMedia } from '@/features/places/media';
import { inShadows } from '../engine/gl';
import { models } from '../engine/models';
import { floorHeight, MEMORIES } from '../island/map';
import { place as put } from '../island/scenery';
import type { Island } from '../levels/island';
import type { Place } from '../world';
import { themeOf } from './theme';

const RAD = Math.PI / 180;
/** What hangs in a frame: where it is, where it looks, and its size in metres. */
export type Framed = { at: Vector3; out: Vector3; size: number };

/** Our places as small scenes on the way up to the tree, each with its photo. */
export class Keepsakes {
  readonly frames: Framed[] = [];
  private readonly photos: { mesh: Mesh<PlaneGeometry, MeshStandardMaterial>; map: CanvasTexture }[] = [];
  private gone = false;

  static async load(island: Island, places: Place[]) {
    const k = new Keepsakes();
    if (!places.length) return k;
    const { engine } = island.world;
    const set = await models('memories', engine.quality.detail);
    const marks = set.extra.frames as Record<string, number[]>;
    const px = engine.quality.tier === 0 ? 384 : 640;
    places.slice(0, MEMORIES.length).forEach((p, i) => {
      const spot = MEMORIES[i];
      const theme = themeOf(p.emoji, p.title);
      const y = floorHeight(spot.x, spot.z);
      const root = put(island.scene, set.get(theme), island.land.wear, { x: spot.x, y, z: spot.z, yaw: spot.yaw });
      const [x, h, z, yaw, pitch, w, high] = marks[theme];
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = px;
      draw(canvas, p, null);
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 4;
      const mesh = new Mesh(new PlaneGeometry(w, high), new MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.1, color: '#a39d95', roughness: 0.5 }));
      inShadows(mesh.material);
      mesh.rotation.set(pitch * RAD, yaw * RAD, 0, 'YXZ');
      const out = new Vector3(0, 0, 1).applyEuler(mesh.rotation);
      mesh.position.set(x, h, z).addScaledVector(out, 0.004);
      mesh.receiveShadow = true;
      root.add(mesh);
      root.updateMatrixWorld(true);
      k.photos.push({ mesh, map });
      k.frames.push({ at: mesh.getWorldPosition(new Vector3()), out: out.transformDirection(root.matrixWorld), size: Math.max(w, high) });
      void k.fill(canvas, map, p);
    });
    return k;
  }

  private async fill(canvas: HTMLCanvasElement, map: CanvasTexture, p: Place) {
    try {
      await document.fonts?.load(`40px ${face(p.title)}`);
    } catch {
      // The letters of the phone will do.
    }
    let img: ImageBitmap | null = null;
    try {
      if (p.cover) img = await createImageBitmap(await (await fetch(await resolveMedia(p.cover))).blob());
    } catch {
      // No picture today: its sticker stays in the frame.
    }
    if (this.gone) return;
    draw(canvas, p, img);
    img?.close();
    map.needsUpdate = true;
  }
  /** At night the frames are lit as softly as the lanterns. */
  light(exposure: number) {
    for (const p of this.photos) p.mesh.material.emissiveIntensity = 0.24 / Math.max(0.7, exposure);
  }
  dispose() {
    this.gone = true;
    for (const p of this.photos) p.map.dispose();
  }
}

const face = (s: string) => (/[\u0600-\u06FF]/.test(s) ? fonts.arabicMedium : fonts.display);

/** A photo print: white paper, the whole picture, and the name underneath. */
function draw(c: HTMLCanvasElement, p: Place, img: ImageBitmap | null) {
  const g = c.getContext('2d')!;
  const s = c.width;
  g.fillStyle = '#fbf5ea';
  g.fillRect(0, 0, s, s);
  const [x, y, w, h] = [s * 0.045, s * 0.045, s * 0.91, s * 0.765];
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (img) {
    // Upright photos keep their whole height: behind them, the same picture out of focus.
    const small = document.createElement('canvas');
    small.width = 20;
    small.height = 17;
    const cover = Math.max(20 / img.width, 17 / img.height);
    small.getContext('2d')!.drawImage(img, (20 - img.width * cover) / 2, (17 - img.height * cover) / 2, img.width * cover, img.height * cover);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 1, 1, 18, 15, x, y, w, h);
    g.fillStyle = 'rgba(40,20,30,0.22)';
    g.fillRect(x, y, w, h);
    const full = Math.max(w / img.width, h / img.height);
    const fit = Math.min(w / img.width, h / img.height);
    // Nearly the right shape: fill the frame. Otherwise nothing gets cut.
    const k = full / fit < 1.25 ? full : fit;
    g.drawImage(img, x + (w - img.width * k) / 2, y + (h - img.height * k) * (img.height > img.width ? 0.4 : 0.5), img.width * k, img.height * k);
  } else {
    const sky = g.createLinearGradient(x, y, x + w, y + h);
    sky.addColorStop(0, p.tint);
    sky.addColorStop(1, '#ffd9b0');
    g.fillStyle = sky;
    g.fillRect(x, y, w, h);
    g.font = `${s * 0.36}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(p.emoji, x + w / 2, y + h / 2);
  }
  g.restore();
  g.fillStyle = '#4a2a35';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = s * 0.088;
  const text = p.title.trim();
  const fits = (t: string) => {
    g.font = `${size}px ${face(t)}, serif`;
    return g.measureText(t).width < s * 0.88;
  };
  while (!fits(text) && size > s * 0.05) size *= 0.93;
  let t = text;
  while (!fits(t) && t.length > 4) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  g.fillText(t, s / 2, s * 0.905);
}
