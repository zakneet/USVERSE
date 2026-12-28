import { BIOME_SKY } from '@/features/universe/progress';
import type { Biome } from '@/lib/types';
import { clamp } from './model';

/** The light of the island follows the real time of day where you are. */
export type Light = { top: string; bottom: string; sun: string; sunPower: number; ambient: string; ambientGround: string; ambientPower: number; night: number; elevation: number };

type Key = { h: number } & Light;
const NIGHT: Omit<Key, 'h'> = { top: '#1A1238', bottom: '#4C3B7E', sun: '#AFC2FF', sunPower: 1.15, ambient: '#8F8AD6', ambientGround: '#4A3A66', ambientPower: 1.75, night: 1, elevation: 0.95 };
const DAY: Omit<Key, 'h'> = { top: '#5FAEFF', bottom: '#C4E5FF', sun: '#FFF1D6', sunPower: 2.35, ambient: '#D6E8FF', ambientGround: '#C9B49A', ambientPower: 1.3, night: 0, elevation: 1.0 };
const KEYS: Key[] = [
  { h: 0, ...NIGHT },
  { h: 5.2, ...NIGHT },
  { h: 6.8, top: '#8E9BEB', bottom: '#FFC9B5', sun: '#FFC49A', sunPower: 1.8, ambient: '#D5CBF5', ambientGround: '#B99A9E', ambientPower: 1.6, night: 0.35, elevation: 0.35 },
  { h: 9, ...DAY },
  { h: 16, ...DAY },
  { h: 18.4, top: '#8C7BE0', bottom: '#FFB59A', sun: '#FFB27D', sunPower: 2.1, ambient: '#E3C8EE', ambientGround: '#B98F8F', ambientPower: 1.6, night: 0.25, elevation: 0.32 },
  { h: 20.6, ...NIGHT },
  { h: 24, ...NIGHT },
];

export function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((s) => Math.round(((pa >> s) & 255) + (((pb >> s) & 255) - ((pa >> s) & 255)) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

export function lightAt(hour: number, biome: Biome): Light {
  // The little planet floats in space: it is always night there.
  const h = biome === 'space-planet' ? 0 : clamp(hour, 0, 24);
  const i = Math.max(
    1,
    KEYS.findIndex((k) => k.h >= h),
  );
  const a = KEYS[i - 1];
  const b = KEYS[i];
  const t = (h - a.h) / (b.h - a.h);
  const n = (k: 'sunPower' | 'ambientPower' | 'night' | 'elevation') => a[k] + (b[k] - a[k]) * t;
  const c = (k: 'top' | 'bottom' | 'sun' | 'ambient' | 'ambientGround') => mix(a[k], b[k], t);
  const night = n('night');
  const own = BIOME_SKY[biome].sky;
  // Each world keeps a hint of its own sky by day.
  const tint = 0.35 * (1 - night);
  return {
    top: mix(c('top'), own[0], tint),
    bottom: mix(c('bottom'), own[1], tint),
    sun: c('sun'),
    sunPower: n('sunPower'),
    ambient: c('ambient'),
    ambientGround: c('ambientGround'),
    ambientPower: n('ambientPower'),
    night,
    elevation: n('elevation'),
  };
}
