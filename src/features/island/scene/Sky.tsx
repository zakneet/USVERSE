import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, BufferAttribute, BufferGeometry, Color, type DirectionalLight, type Group, MeshBasicMaterial, MeshLambertMaterial, type Object3D, ShaderMaterial, SphereGeometry } from 'three';
import { random } from '../model';
import type { Light } from '../sky';
import type { IslandWorld } from '../world';
import type { Assets } from './assets';

/** Sky dome, sun or moon, stars, drifting clouds and a balloon, and the light that goes with them. */
export function Sky({ light, assets, world, shadows, still }: { light: Light; assets: Assets; world: IslandWorld; shadows: number; still: boolean }) {
  const dome = useMemo(
    () => ({
      geometry: new SphereGeometry(180, 24, 16),
      material: new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new Color() }, bottom: { value: new Color() } },
        vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader:
          'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.25, 0.55, h)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
      }),
    }),
    [],
  );
  const stars = useMemo(() => {
    const rnd = random(11);
    const p = new Float32Array(420 * 3);
    for (let i = 0; i < 420; i++) {
      const a = rnd() * Math.PI * 2;
      const y = -0.15 + rnd() * 1.1;
      const r = Math.sqrt(Math.max(0, 1 - Math.min(1, y) ** 2));
      p.set([Math.sin(a) * r * 160, Math.min(1, y) * 160, Math.cos(a) * r * 160], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(p, 3));
    return g;
  }, []);
  const cloudMat = useMemo(() => new MeshLambertMaterial({ transparent: true, opacity: 0.92 }), []);
  const balloonMat = useMemo(() => new MeshLambertMaterial({ vertexColors: true }), []);
  const orb = useMemo(() => new MeshBasicMaterial({ fog: false, toneMapped: false }), []);
  useEffect(
    () => () => {
      dome.geometry.dispose();
      dome.material.dispose();
      stars.dispose();
      cloudMat.dispose();
      balloonMat.dispose();
      orb.dispose();
    },
    [dome, stars, cloudMat, balloonMat, orb],
  );
  dome.material.uniforms.top.value.set(light.top);
  dome.material.uniforms.bottom.value.set(light.bottom);
  cloudMat.color.set(light.night > 0.5 ? '#8E84C8' : '#FFFFFF');
  orb.color.set(light.night > 0.5 ? '#FFF6DD' : '#FFF3C4');

  const clouds = useMemo(() => {
    const rnd = random(5);
    // A ring just below the edge, and a few high above.
    return Array.from({ length: 15 }, (_, i) => ({
      a: (i / 15) * Math.PI * 2 + rnd() * 0.5,
      d: i % 3 === 2 ? 34 + rnd() * 14 : 21 + rnd() * 12,
      y: i % 3 === 2 ? 11 + rnd() * 7 : -4 - rnd() * 6,
      s: 1.4 + rnd() * 2.2,
      v: 0.006 + rnd() * 0.008,
    }));
  }, []);
  const cloudGroup = useRef<Group>(null);
  const balloon = useRef<Group>(null);
  const sun = useRef<DirectionalLight>(null);
  const target = useRef<Object3D>(null);
  const cloudGeometry = assets.baked('cloud').solid!;
  const balloonGeometry = assets.baked('balloon').solid!;

  const dir = useMemo(() => {
    const e = light.elevation;
    return { x: 0.62 * Math.cos(e), y: Math.sin(e), z: 0.78 * Math.cos(e) };
  }, [light.elevation]);
  // The moon and sun are drawn where the camera sees them, behind the island.
  const shown = { x: 58, y: 34 + light.elevation * 34, z: -118 };

  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    cloudGroup.current?.children.forEach((c, i) => {
      const k = clouds[i];
      const a = k.a + t * k.v;
      c.position.set(Math.sin(a) * k.d, k.y + Math.sin(t * 0.3 + i) * 0.3, Math.cos(a) * k.d);
    });
    if (balloon.current) {
      const a = 2.6 + t * 0.016;
      balloon.current.position.set(Math.sin(a) * 27, 7 + Math.sin(t * 0.35) * 0.9, Math.cos(a) * 27);
      balloon.current.rotation.y = t * 0.06;
    }
    // The shadow map stays centred on me, so it keeps its detail.
    if (sun.current && target.current) {
      const x = Math.round(world.me.x);
      const z = Math.round(world.me.z);
      sun.current.position.set(x + dir.x * 30, dir.y * 30, z + dir.z * 30);
      target.current.position.set(x, 0, z);
      if (sun.current.target !== target.current) sun.current.target = target.current;
    }
  });

  return (
    <>
      <mesh geometry={dome.geometry} material={dome.material} renderOrder={-10} />
      {light.night > 0.2 ? (
        <points geometry={stars}>
          <pointsMaterial size={1.7} sizeAttenuation={false} color="#FFFFFF" transparent opacity={light.night} depthWrite={false} fog={false} />
        </points>
      ) : null}
      <mesh position={[shown.x, shown.y, shown.z]} material={orb}>
        <sphereGeometry args={[light.night > 0.5 ? 7 : 9, 24, 16]} />
      </mesh>
      <group ref={cloudGroup}>
        {clouds.map((c, i) => (
          <mesh key={i} geometry={cloudGeometry} material={cloudMat} scale={c.s} rotation={[0, c.a, 0]} />
        ))}
      </group>
      <group ref={balloon}>
        <mesh geometry={balloonGeometry} material={balloonMat} scale={1.15} />
      </group>
      <hemisphereLight args={[light.ambient, light.ambientGround, light.ambientPower]} />
      <directionalLight
        ref={sun}
        key={shadows}
        color={light.sun}
        intensity={light.sunPower}
        castShadow={shadows > 0}
        shadow-mapSize={[shadows || 512, shadows || 512]}
        shadow-camera-left={-15}
        shadow-camera-right={15}
        shadow-camera-top={15}
        shadow-camera-bottom={-15}
        shadow-camera-near={1}
        shadow-camera-far={70}
        shadow-bias={-0.0006}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
      <object3D ref={target} />
    </>
  );
}

/** Frames per second below which the picture gets simpler, checked every few seconds. */
export function Pace({ onSlow }: { onSlow: () => void }) {
  const seen = useRef({ time: 0, frames: 0, warm: 0 });
  const gl = useThree((s) => s.gl);
  useFrame((_, delta) => {
    const s = seen.current;
    // Loading, compiling shaders and coming back to the tab do not count.
    if (delta > 0.4) return;
    s.warm += delta;
    if (s.warm < 3) return;
    s.time += delta;
    s.frames++;
    if (s.time < 4) return;
    if (s.frames / s.time < 30 && gl) onSlow();
    s.time = 0;
    s.frames = 0;
  });
  return null;
}
