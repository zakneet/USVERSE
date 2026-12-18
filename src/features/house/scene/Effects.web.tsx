import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { HalfFloatType, Matrix4, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { usePhoto } from './photo';

/**
 * Ambient occlusion: soft contact shadows where walls meet floors and where
 * furniture stands. It is costly, so it renders once the camera stops; while
 * the camera moves, frames skip it and stay smooth on phones.
 */
export function Effects() {
  const { gl, scene, camera, size } = useThree();
  const fx = useMemo(() => {
    const target = new WebGLRenderTarget(size.width, size.height, { type: HalfFloatType, samples: 4 });
    const composer = new EffectComposer(gl, target);
    composer.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, size.width, size.height);
    ao.blendIntensity = 1;
    ao.updateGtaoMaterial({ radius: 1.1, distanceExponent: 1, thickness: 2.5, scale: 1.6, samples: 16 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    composer.addPass(ao);
    composer.addPass(new OutputPass());
    return { composer, ao, last: new Matrix4() };
    // The composer is rebuilt only for a new renderer, scene or camera; size changes are applied below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);
  useEffect(() => {
    fx.composer.setPixelRatio(gl.getPixelRatio());
    fx.composer.setSize(size.width, size.height);
  }, [fx, gl, size.width, size.height]);
  useEffect(() => () => fx.composer.dispose(), [fx]);

  useFrame((state) => {
    // While a photo develops, the path tracer draws instead.
    if (usePhoto.getState().status === 'rendering') return;
    const moved = !fx.last.equals(state.camera.matrixWorld);
    fx.last.copy(state.camera.matrixWorld);
    fx.ao.enabled = !moved;
    fx.composer.render();
    // One more frame once the camera settles, with the occlusion on.
    if (moved) state.invalidate();
  }, 1);
  return null;
}
