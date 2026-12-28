import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group, MeshLambertMaterial } from 'three';
import { HAIR_COLORS, normalizeAvatar, SKINS, type AvatarSpec } from '@/design/components/avatar-spec';
import { accents, type AccentName } from '@/design/tokens';
import { mix } from '../sky';
import type { Actor, IslandWorld } from '../world';
import { bake, type Assets } from './assets';

const LIMBS = ['body', 'arm_l', 'arm_r', 'leg_l', 'leg_r'] as const;
type Joint = (typeof LIMBS)[number] | 'head';
export const PERSON_HEIGHT = 1.3;

/** Someone on the island, dressed from their avatar and their accent colour. */
export function Person({
  assets,
  spec,
  accent,
  seed,
  actor,
  world,
  other,
  material,
  shadows,
}: {
  assets: Assets;
  spec: Partial<AvatarSpec> | null | undefined;
  accent: AccentName | null | undefined;
  seed: number;
  actor: Actor;
  world: IslandWorld;
  other: Actor;
  material: MeshLambertMaterial;
  shadows: boolean;
}) {
  const root = useRef<Group>(null);
  const joints = useRef(new Map<Joint, Group>());
  const phase = useRef(0);
  const seatY = useRef(0);

  const built = useMemo(() => {
    const a = normalizeAvatar(spec, seed);
    const c = accents[accent ?? 'lavender'] ?? accents.lavender;
    const paint = { skin: SKINS[a.skin], hair: HAIR_COLORS[a.hairColor], outfit: c.base, outfitDark: mix(c.base, '#2A1B38', 0.55) };
    const parts = assets.parts.character;
    const get = (...names: string[]) => parts.filter((p) => names.includes(p.name));
    // Under a beanie, tall hair would poke through.
    const hair = a.accessory === 'beanie' && (a.hair === 'bun' || a.hair === 'curly' || a.hair === 'short') ? 'buzz' : a.hair;
    const head = get('head', `hair_${hair}`, `eyes_${a.eyes}`, `acc_${a.accessory}`, ...(a.blush ? ['blush'] : []));
    return [...LIMBS.map((n) => ({ name: n as Joint, pivot: get(n)[0].pivot, geometry: bake(get(n), paint)! })), { name: 'head' as Joint, pivot: get('head')[0].pivot, geometry: bake(head, paint)! }];
  }, [assets, spec, accent, seed]);
  useEffect(() => () => built.forEach((b) => b.geometry.dispose()), [built]);

  useFrame(({ clock }, delta) => {
    const g = root.current;
    const j = joints.current;
    if (!g || j.size < 6) return;
    const dt = Math.min(delta, 0.1);
    const t = clock.elapsedTime + seed;
    const walk = Math.min(1, actor.speed / 2.2);
    phase.current += actor.speed * dt * 3.1;
    const step = Math.sin(phase.current);
    const breath = Math.sin(t * 1.9) * 0.5 + 0.5;

    // Resting and walking.
    let legL = step * 0.85 * walk;
    let legR = -legL;
    let armLx = -step * 0.7 * walk;
    let armRx = step * 0.7 * walk;
    let armLz = 0.08 + breath * 0.05;
    let armRz = -armLz;
    let headX = 0;
    let headY = Math.sin(t * 0.5) * 0.14 * (1 - walk);
    let headZ = 0;
    let bodyY = 0;
    let lean = 0.07 * walk;
    let turn = 0;
    let lift = Math.abs(step) * 0.045 * walk;
    let sit = 0;

    const at = actor.actTime;
    const hugging = world.hugging > 0;
    if (actor.act === 'sit' && actor.seat) {
      const seat = world.seats.find((s) => s.id === actor.seat);
      sit = (seat?.h ?? 0.33) - 0.24;
      const idle = Math.sin(t * 1.6) * 0.12;
      legL = -1.35 + idle;
      legR = -1.35 - idle;
      armLx = armRx = -0.55;
    } else if (actor.act === 'wave') {
      armRz = -2.45 + Math.sin(at * 11) * 0.38;
      headZ = 0.1;
    } else if (actor.act === 'kiss') {
      const p = Math.min(1, at / 0.7);
      armRx = at < 0.7 ? -2.35 * p : -1.5;
      armRz = at < 0.7 ? 0.45 * p : -0.35;
      headX = at < 0.7 ? 0 : -0.12;
    } else if (actor.act === 'hug') {
      const wide = hugging ? -0.28 : 0.55;
      armLx = armRx = hugging ? -1.42 : -1.3 + Math.sin(at * 3) * 0.08;
      armLz = wide;
      armRz = -wide;
      headZ = hugging ? 0.24 + Math.sin(t * 2) * 0.03 : 0;
      lift = hugging ? 0 : Math.abs(Math.sin(at * 3)) * 0.02;
    } else if (actor.act === 'dance') {
      const b = at * 7.2;
      const bar = Math.floor(at / 1.75) % 2;
      lift = Math.abs(Math.sin(b)) * 0.11;
      headZ = Math.sin(b) * 0.16;
      bodyY = Math.sin(b) * 0.28;
      legL = Math.max(0, Math.sin(b)) * -0.55;
      legR = Math.max(0, -Math.sin(b)) * -0.55;
      armLz = bar ? 2.3 + Math.sin(b) * 0.35 : 1.1 + Math.sin(b) * 0.7;
      armRz = bar ? -2.3 + Math.sin(b) * 0.35 : -1.1 + Math.sin(b) * 0.7;
      turn = bar ? 0 : Math.sin(at * 1.8) * 0.4;
    }

    if (world.holding && !hugging) {
      // Reach for the other's hand, on the side where they are.
      const dx = other.x - actor.x;
      const dz = other.z - actor.z;
      const left = dx * Math.cos(actor.yaw) - dz * Math.sin(actor.yaw) > 0;
      if (left) {
        armLz = 0.95;
        armLx = 0;
      } else {
        armRz = -0.95;
        armRx = 0;
      }
    } else if (actor.hand && actor.act === 'none') {
      armLx = -1.15;
      armLz = 0.25;
    }

    const k = 1 - Math.exp(-dt * 16);
    const pose = (name: Joint, x: number, y: number, z: number) => {
      const r = j.get(name)!.rotation;
      r.x += (x - r.x) * k;
      r.y += (y - r.y) * k;
      r.z += (z - r.z) * k;
    };
    pose('leg_l', legL, 0, 0);
    pose('leg_r', legR, 0, 0);
    pose('arm_l', armLx, 0, armLz);
    pose('arm_r', armRx, 0, armRz);
    pose('body', lean, bodyY, 0);
    pose('head', headX, headY, headZ);
    j.get('body')!.scale.y = 1 + breath * 0.012;
    seatY.current += (sit - seatY.current) * k;
    g.position.set(actor.x, actor.y + lift + seatY.current, actor.z);
    g.rotation.y = actor.yaw + turn;
  });

  return (
    <group ref={root}>
      {built.map((b) => (
        <group
          key={b.name}
          position={b.pivot}
          ref={(g) => {
            if (g) joints.current.set(b.name, g);
            else joints.current.delete(b.name);
          }}
        >
          <mesh geometry={b.geometry} material={material} castShadow={shadows} />
        </group>
      ))}
    </group>
  );
}
