import { CanvasTexture, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene, SRGBColorSpace } from 'three';
import { EASEL, floorHeight } from '../island/map';

/** The sheet on the easel, in metres. */
export const SHEET_W = 1.31;
export const SHEET_H = 0.992;
const KEY = 'usverse.world.painting';

/** What stands on the easel: the last picture we painted, or the one we are painting. */
export class Easel {
  readonly mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private texture: CanvasTexture | null = null;

  constructor(private readonly scene: Scene) {
    this.mesh = new Mesh(new PlaneGeometry(SHEET_W, SHEET_H), new MeshStandardMaterial({ color: '#8d8a86', roughness: 0.9 }));
    const y = floorHeight(EASEL.x, EASEL.z);
    const z = 0.045 + 0.0055;
    this.mesh.rotation.set((-8.5 * Math.PI) / 180, EASEL.yaw, 0, 'YXZ');
    this.mesh.position.set(EASEL.x + Math.sin(EASEL.yaw) * z, y + 1.33, EASEL.z + Math.cos(EASEL.yaw) * z);
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.last();
  }
  show(canvas: HTMLCanvasElement) {
    this.texture?.dispose();
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh.material.map = this.texture;
    this.mesh.material.needsUpdate = true;
    this.mesh.visible = true;
  }
  fresh() {
    if (this.texture) this.texture.needsUpdate = true;
  }
  /** Our picture stays on the easel for the next visit, on this phone. */
  keep(canvas: HTMLCanvasElement) {
    try {
      const small = document.createElement('canvas');
      small.width = 660;
      small.height = 500;
      small.getContext('2d')!.drawImage(canvas, 0, 0, 660, 500);
      localStorage.setItem(KEY, small.toDataURL('image/webp', 0.82));
    } catch {
      // No room left: it stays until we leave.
    }
  }
  last() {
    let kept: string | null = null;
    try {
      kept = localStorage.getItem(KEY);
    } catch {
      // Private browsing.
    }
    if (!kept?.startsWith('data:image/')) return;
    const img = new Image();
    img.onload = () => {
      if (this.texture) return;
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      this.show(c);
    };
    img.src = kept;
  }
  dispose() {
    this.texture?.dispose();
    this.scene.remove(this.mesh);
  }
}
