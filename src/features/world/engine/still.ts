import {
  BackSide,
  Box3,
  DepthTexture,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  LessEqualCompare,
  LinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  type Object3D,
  OrthographicCamera,
  Scene,
  UnsignedIntType,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { shared } from './gl';

const UP = new Vector3(0, 1, 0);
/** How far the light may turn before the shadows are drawn again: about one degree. */
const TURN = Math.cos(0.018);

/**
 * The shadows of everything that stays where it is, drawn once and kept until
 * the sun moves. Only those who walk about cast theirs again in every picture.
 */
export class Still {
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera();
  private readonly target: WebGLRenderTarget;
  private readonly solid = new MeshDepthMaterial({ side: BackSide, colorWrite: false });
  private readonly both = new MeshDepthMaterial({ side: DoubleSide, colorWrite: false });
  private readonly boxes: Box3[] = [];
  private readonly drawn = new Vector3();
  private dirty = true;
  private readonly at = new Matrix4();

  constructor(
    private readonly gl: WebGLRenderer,
    private readonly size: number,
  ) {
    const depth = new DepthTexture(size, size, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(size, size, { depthTexture: depth, generateMipmaps: false });
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** Takes over the shadows of all that stands in a branch of the scene, except what moves. */
  adopt(root: Object3D, moves: Object3D[] = []) {
    root.updateMatrixWorld(true);
    const take = (o: Object3D) => {
      if (moves.includes(o)) return;
      if (o instanceof Mesh && o.castShadow) {
        o.castShadow = false;
        const wears = o.material as Material;
        const shade = (o.customDepthMaterial as Material | undefined) ?? ((wears.shadowSide ?? wears.side) === FrontSide ? this.solid : this.both);
        const twin = o instanceof InstancedMesh ? new InstancedMesh(o.geometry, shade, o.count) : new Mesh(o.geometry, shade);
        if (twin instanceof InstancedMesh) twin.instanceMatrix = (o as InstancedMesh).instanceMatrix;
        twin.matrixAutoUpdate = false;
        twin.frustumCulled = false;
        twin.matrixWorld.copy(o.matrixWorld);
        this.scene.add(twin);
        if (o instanceof InstancedMesh) {
          o.computeBoundingBox();
          this.boxes.push(o.boundingBox!.clone().applyMatrix4(o.matrixWorld));
        } else {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          this.boxes.push(o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld));
        }
      }
      o.children.forEach(take);
    };
    take(root);
    this.dirty = true;
  }

  /** Something about the shapes has changed, like leaves that have fallen. */
  stale() {
    this.dirty = true;
  }

  /** Hands the shadows to the materials, drawn anew if the light comes from elsewhere. */
  show(sun: Vector3) {
    if (this.dirty || this.drawn.dot(sun) < TURN) this.draw(sun);
    shared.uStill.value = this.target.depthTexture;
    shared.uStillAt.value.copy(this.at);
    shared.uStillOn.value.set(1, this.size);
  }

  private draw(sun: Vector3) {
    this.dirty = false;
    this.drawn.copy(sun);
    const c = this.camera;
    c.position.set(0, 0, 0);
    c.up.copy(Math.abs(sun.y) > 0.99 ? new Vector3(0, 0, 1) : UP);
    c.lookAt(-sun.x, -sun.y, -sun.z);
    c.updateMatrixWorld();
    // As tight as possible around everything, seen from the light.
    const all = new Box3();
    const view = new Matrix4().copy(c.matrixWorld).invert();
    for (const b of this.boxes) all.union(b.clone().applyMatrix4(view));
    if (all.isEmpty()) return;
    const [w, h] = [all.max.x - all.min.x, all.max.y - all.min.y];
    c.left = all.min.x - w * 0.01;
    c.right = all.max.x + w * 0.01;
    c.bottom = all.min.y - h * 0.01;
    c.top = all.max.y + h * 0.01;
    c.near = -all.max.z - 1;
    // Rocks that hang below lie in the shadow too.
    c.far = -all.min.z + 30;
    c.updateProjectionMatrix();
    const { gl } = this;
    const [was, auto] = [gl.getRenderTarget(), gl.autoClear];
    gl.autoClear = true;
    gl.setRenderTarget(this.target);
    gl.render(this.scene, c);
    gl.setRenderTarget(was);
    gl.autoClear = auto;
    this.at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }

  dispose() {
    shared.uStillOn.value.x = 0;
    shared.uStill.value = null;
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.solid.dispose();
    this.both.dispose();
  }
}
