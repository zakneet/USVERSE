import { GLView } from 'expo-gl';
import type { CameraRig } from './CameraRig';

/** Renders the current view and returns a local PNG file URI. */
export async function takeSnapshot(rig: CameraRig): Promise<string | null> {
  const gl = rig.gl;
  if (!gl || !rig.scene || !rig.camera) return null;
  gl.render(rig.scene, rig.camera);
  const ctx = gl.getContext() as unknown as Parameters<typeof GLView.takeSnapshotAsync>[0];
  const snap = await GLView.takeSnapshotAsync(ctx, { format: 'png' });
  return typeof snap.uri === 'string' ? snap.uri : null;
}
