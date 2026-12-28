import type { Detail } from './files';

/** How much each device is asked to draw. The runner moves between them by itself. */
export type Tier = 0 | 1 | 2 | 3;
export type Quality = { tier: Tier; detail: Detail; dpr: number; msaa: number; shadow: number; shadowFar: number; grass: number; leaves: number; rays: boolean; shade: boolean };

const TIERS: Record<Tier, Quality> = {
  0: { tier: 0, detail: 'lo', dpr: 1, msaa: 2, shadow: 1024, shadowFar: 34, grass: 14000, leaves: 0.6, rays: false, shade: false },
  1: { tier: 1, detail: 'lo', dpr: 1.35, msaa: 4, shadow: 1024, shadowFar: 44, grass: 30000, leaves: 0.8, rays: false, shade: false },
  2: { tier: 2, detail: 'hi', dpr: 1.35, msaa: 4, shadow: 2048, shadowFar: 60, grass: 70000, leaves: 1, rays: true, shade: true },
  3: { tier: 3, detail: 'hi', dpr: 1.75, msaa: 4, shadow: 3072, shadowFar: 80, grass: 130000, leaves: 1, rays: true, shade: true },
};

export const qualityFor = (tier: Tier): Quality => ({ ...TIERS[tier] });

/** A first guess, corrected later by the real frame rate. */
export function guessTier(gpu: string, touch: boolean, memory = 8): Tier {
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return 0;
  if (touch) return memory <= 3 || /mali-(t|g3|g5[127])|adreno.*(3|4|50|51|61)\d\b|powervr/i.test(gpu) ? 0 : 1;
  if (/rtx|radeon rx|geforce gtx 1[06]|apple m\d|arc a/i.test(gpu)) return 3;
  return /intel|mesa|vega|uhd|iris/i.test(gpu) ? 1 : 2;
}
