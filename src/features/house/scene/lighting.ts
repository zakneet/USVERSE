import type { LightingPreset } from '../model/types';

export type LightingSpec = {
  /** Sun elevation and azimuth in degrees (azimuth 0 = from +z, clockwise). */
  sunElevation: number;
  sunAzimuth: number;
  sunColor: string;
  sunIntensity: number;
  sky: string;
  ground: string;
  hemiIntensity: number;
  ambient: number;
  /** Background gradient (top → horizon). */
  bgTop: string;
  bgHorizon: string;
  fog: string;
  /** Emissive strength for lamps, candles, fires. */
  glow: number;
  /** Interior warm fill (point lights at lamps). */
  lamps: number;
  exposure: number;
  /** Physically based sky and its reflections; null keeps the gradient dome (dusk and night). */
  atmosphere: { turbidity: number; rayleigh: number; mie: number; mieG: number; clouds: number; brightness: number } | null;
};

export const LIGHTING: Record<LightingPreset, LightingSpec> = {
  morning: {
    sunElevation: 22,
    sunAzimuth: 110,
    sunColor: '#FFE9D2',
    sunIntensity: 2.4,
    sky: '#CFE3F4',
    ground: '#C9BFAE',
    hemiIntensity: 0.9,
    ambient: 0.25,
    bgTop: '#BFD9F0',
    bgHorizon: '#FBE9DC',
    fog: '#F3E7DE',
    glow: 0.15,
    lamps: 0,
    exposure: 1.0,
    atmosphere: { turbidity: 3.5, rayleigh: 1.4, mie: 0.005, mieG: 0.8, clouds: 0.32, brightness: 0.9 },
  },
  afternoon: {
    sunElevation: 55,
    sunAzimuth: 200,
    sunColor: '#FFFFFF',
    sunIntensity: 3.0,
    sky: '#D6E8F7',
    ground: '#BDB5A6',
    hemiIntensity: 1.0,
    ambient: 0.3,
    bgTop: '#A9CDED',
    bgHorizon: '#EAF3FA',
    fog: '#E6EFF6',
    glow: 0.1,
    lamps: 0,
    exposure: 1.0,
    atmosphere: { turbidity: 2.6, rayleigh: 1, mie: 0.004, mieG: 0.8, clouds: 0.38, brightness: 0.85 },
  },
  golden: {
    sunElevation: 12,
    sunAzimuth: 255,
    sunColor: '#FFC98A',
    sunIntensity: 2.6,
    sky: '#F6D7B8',
    ground: '#B99A80',
    hemiIntensity: 0.75,
    ambient: 0.22,
    bgTop: '#F2C7A5',
    bgHorizon: '#FCE3C4',
    fog: '#F6DCC0',
    glow: 0.35,
    lamps: 0.3,
    exposure: 1.05,
    atmosphere: { turbidity: 5, rayleigh: 2, mie: 0.006, mieG: 0.86, clouds: 0.28, brightness: 0.95 },
  },
  sunset: {
    sunElevation: 4,
    sunAzimuth: 268,
    sunColor: '#FF9A6B',
    sunIntensity: 1.8,
    sky: '#E9A9B5',
    ground: '#8F7A82',
    hemiIntensity: 0.6,
    ambient: 0.2,
    bgTop: '#9C86C4',
    bgHorizon: '#F7B08F',
    fog: '#E8B4A5',
    glow: 0.7,
    lamps: 0.6,
    exposure: 1.1,
    atmosphere: { turbidity: 7, rayleigh: 3, mie: 0.008, mieG: 0.9, clouds: 0.34, brightness: 1.1 },
  },
  evening: {
    sunElevation: -4,
    sunAzimuth: 280,
    sunColor: '#8C9BE0',
    sunIntensity: 0.45,
    sky: '#4D4F86',
    ground: '#2E2838',
    hemiIntensity: 0.45,
    ambient: 0.14,
    bgTop: '#2C2E5E',
    bgHorizon: '#7A5C8C',
    fog: '#4A4268',
    glow: 1.3,
    lamps: 1.0,
    exposure: 1.15,
    atmosphere: null,
  },
  night: {
    sunElevation: 35,
    sunAzimuth: 140,
    sunColor: '#9DB4FF',
    sunIntensity: 0.35,
    sky: '#1E2547',
    ground: '#14121C',
    hemiIntensity: 0.3,
    ambient: 0.1,
    bgTop: '#0D1028',
    bgHorizon: '#2A2446',
    fog: '#1C1A30',
    glow: 1.8,
    lamps: 1.4,
    exposure: 1.2,
    atmosphere: null,
  },
};

export const LIGHTING_PRESETS = Object.keys(LIGHTING) as LightingPreset[];

/** Unit vector pointing from the scene towards the sun. */
export function sunDirection(spec: LightingSpec): [number, number, number] {
  const el = (Math.max(spec.sunElevation, 3) * Math.PI) / 180;
  const az = (spec.sunAzimuth * Math.PI) / 180;
  return [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
}
