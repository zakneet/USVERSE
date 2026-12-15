import type { CameraRig } from './CameraRig';

/** Renders the current view and returns a PNG data URL. */
export async function takeSnapshot(rig: CameraRig): Promise<string | null> {
  const gl = rig.gl;
  if (!gl || !rig.scene || !rig.camera) return null;
  gl.render(rig.scene, rig.camera);
  return gl.domElement.toDataURL('image/png');
}
