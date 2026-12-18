/**
 * Material library. Every surface in the house (walls, floors, furniture,
 * roofs, outdoor areas) references one of these ids. Textures are generated
 * procedurally at runtime (see scene/textures.ts), so the library works
 * offline and costs nothing to download.
 */

export type Pattern =
  | 'plain'
  | 'planks'
  | 'herringbone'
  | 'grain'
  | 'marble'
  | 'terrazzo'
  | 'stone'
  | 'concrete'
  | 'tiles'
  | 'subway'
  | 'hex'
  | 'checker'
  | 'zellige'
  | 'brick'
  | 'weave'
  | 'velvet'
  | 'boucle'
  | 'leather'
  | 'stripes'
  | 'damask'
  | 'botanical'
  | 'brushed'
  | 'grass'
  | 'gravel'
  | 'paving'
  | 'water'
  | 'rooftiles'
  | 'seam'
  | 'slate'
  | 'ledgestone'
  | 'fluted';

export type MaterialGroup = 'wood' | 'stone' | 'concrete' | 'ceramic' | 'metal' | 'glass' | 'fabric' | 'leather' | 'paint' | 'wallpaper' | 'brick' | 'outdoor' | 'roof' | 'other';

export type Use = 'floor' | 'wall' | 'furniture' | 'fabric' | 'frame' | 'roof' | 'outdoor' | 'counter';

export type MaterialDef = {
  id: string;
  group: MaterialGroup;
  base: string;
  alt?: string;
  rough: number;
  metal: number;
  pattern: Pattern;
  /** Metres covered by one texture tile. */
  scale: number;
  uses: Use[];
  opacity?: number;
  emissive?: string;
  /** Physically based clearcoat (lacquer, polished stone). */
  coat?: number;
  sheen?: number;
};

const m = (id: string, group: MaterialGroup, base: string, pattern: Pattern, scale: number, rough: number, uses: Use[], extra: Partial<MaterialDef> = {}): MaterialDef => ({
  id,
  group,
  base,
  pattern,
  scale,
  rough,
  metal: 0,
  uses,
  ...extra,
});

export const MATERIALS: MaterialDef[] = [
  // wood
  m('oak-natural', 'wood', '#C49A6C', 'planks', 1.6, 0.55, ['floor', 'furniture', 'frame', 'counter'], { alt: '#A87E52' }),
  m('oak-light', 'wood', '#DDBF98', 'planks', 1.6, 0.6, ['floor', 'furniture', 'frame'], { alt: '#C7A57B' }),
  m('oak-herringbone', 'wood', '#C8A074', 'herringbone', 1.2, 0.5, ['floor'], { alt: '#A97F55' }),
  m('walnut', 'wood', '#6E4A33', 'planks', 1.6, 0.45, ['floor', 'furniture', 'frame', 'counter'], { alt: '#563725', coat: 0.2 }),
  m('oak-fluted', 'wood', '#C49A6C', 'fluted', 0.6, 0.55, ['wall', 'furniture'], { alt: '#9C7449' }),
  m('walnut-fluted', 'wood', '#6E4A33', 'fluted', 0.6, 0.5, ['wall', 'furniture'], { alt: '#4A2F1F' }),
  m('walnut-herringbone', 'wood', '#73503A', 'herringbone', 1.2, 0.45, ['floor'], { alt: '#553726' }),
  m('ash-white', 'wood', '#EADBC6', 'grain', 1.2, 0.6, ['furniture', 'floor', 'frame'], { alt: '#D9C5A8' }),
  m('teak', 'wood', '#A8703F', 'grain', 1.2, 0.5, ['furniture', 'outdoor', 'frame'], { alt: '#8A5730' }),
  m('bamboo', 'wood', '#D7B97E', 'planks', 1.0, 0.55, ['floor', 'furniture'], { alt: '#BE9E62' }),
  m('pine-rustic', 'wood', '#C9A26B', 'planks', 2.0, 0.7, ['floor', 'wall', 'furniture'], { alt: '#A57B47' }),
  m('wood-white', 'wood', '#F4EFE7', 'grain', 1.2, 0.4, ['furniture', 'frame'], { alt: '#E9E2D6', coat: 0.3 }),
  m('wood-black', 'wood', '#2B2526', 'grain', 1.2, 0.45, ['furniture', 'frame'], { alt: '#1E191A' }),
  // stone
  m('marble-carrara', 'stone', '#F1EEEA', 'marble', 1.4, 0.18, ['floor', 'wall', 'counter', 'furniture'], { alt: '#A9A6A6', coat: 0.6 }),
  m('marble-nero', 'stone', '#232023', 'marble', 1.4, 0.18, ['floor', 'wall', 'counter', 'furniture'], { alt: '#D8D2CC', coat: 0.6 }),
  m('marble-rosa', 'stone', '#EBCFC6', 'marble', 1.4, 0.2, ['floor', 'wall', 'counter', 'furniture'], { alt: '#B88C83', coat: 0.5 }),
  m('marble-verde', 'stone', '#3D5A4C', 'marble', 1.4, 0.2, ['floor', 'wall', 'counter', 'furniture'], { alt: '#C8D8CC', coat: 0.5 }),
  m('granite-grey', 'stone', '#8A8784', 'terrazzo', 0.6, 0.3, ['counter', 'floor', 'outdoor'], { alt: '#3E3B3A', coat: 0.4 }),
  m('travertine', 'stone', '#E4D3B9', 'stone', 1.2, 0.65, ['floor', 'wall', 'outdoor'], { alt: '#CDB794' }),
  m('limestone', 'stone', '#E7DFD0', 'stone', 1.2, 0.7, ['floor', 'wall', 'outdoor'], { alt: '#D3C9B5' }),
  m('slate', 'stone', '#4C5157', 'slate', 1.0, 0.75, ['floor', 'wall', 'outdoor', 'roof'], { alt: '#3A3E43' }),
  m('stone-stacked', 'stone', '#DCCFBA', 'ledgestone', 1.2, 0.85, ['wall', 'outdoor'], { alt: '#A6967E' }),
  m('stone-stacked-grey', 'stone', '#9C9993', 'ledgestone', 1.2, 0.85, ['wall', 'outdoor'], { alt: '#5D5A55' }),
  m('terrazzo', 'stone', '#EEE7DE', 'terrazzo', 0.8, 0.3, ['floor', 'counter', 'furniture'], { alt: '#C98C7A', coat: 0.3 }),
  // concrete
  m('concrete-polished', 'concrete', '#B9B6B1', 'concrete', 2.0, 0.35, ['floor', 'wall', 'counter'], { alt: '#A39F99', coat: 0.3 }),
  m('concrete-raw', 'concrete', '#A19D97', 'concrete', 2.0, 0.85, ['floor', 'wall', 'outdoor', 'furniture']),
  m('microcement', 'concrete', '#D8D0C6', 'concrete', 2.0, 0.55, ['floor', 'wall', 'counter'], { alt: '#C8BEB2' }),
  // ceramic
  m('tile-white', 'ceramic', '#F6F4F0', 'tiles', 0.6, 0.2, ['floor', 'wall'], { alt: '#D8D3CC', coat: 0.4 }),
  m('porcelain-grey', 'ceramic', '#B4B1AD', 'tiles', 1.2, 0.3, ['floor', 'wall', 'outdoor'], { alt: '#9C9894' }),
  m('subway-white', 'ceramic', '#F7F5F1', 'subway', 0.6, 0.15, ['wall'], { alt: '#D6D0C8', coat: 0.6 }),
  m('zellige-sage', 'ceramic', '#8FAE9B', 'zellige', 0.5, 0.15, ['wall', 'floor'], { alt: '#6E9580', coat: 0.7 }),
  m('zellige-blush', 'ceramic', '#E9B7AA', 'zellige', 0.5, 0.15, ['wall', 'floor'], { alt: '#D39686', coat: 0.7 }),
  m('zellige-blue', 'ceramic', '#5E86A8', 'zellige', 0.5, 0.15, ['wall', 'floor'], { alt: '#476F92', coat: 0.7 }),
  m('cement-hex', 'ceramic', '#D9D3CB', 'hex', 0.6, 0.6, ['floor'], { alt: '#5E6B73' }),
  m('checker', 'ceramic', '#F3EFE8', 'checker', 0.6, 0.3, ['floor'], { alt: '#2E2A2D', coat: 0.3 }),
  // brick
  m('brick-red', 'brick', '#A65A43', 'brick', 1.0, 0.85, ['wall', 'outdoor'], { alt: '#D8CFC4' }),
  m('brick-white', 'brick', '#EFEAE3', 'brick', 1.0, 0.85, ['wall'], { alt: '#C9C2B8' }),
  // metal
  m('chrome', 'metal', '#E6E8EA', 'plain', 1, 0.08, ['furniture', 'frame'], { metal: 1 }),
  m('steel-brushed', 'metal', '#B8BBBE', 'brushed', 0.5, 0.35, ['furniture', 'frame', 'counter'], { metal: 1 }),
  m('brass', 'metal', '#C9A15B', 'brushed', 0.5, 0.3, ['furniture', 'frame'], { metal: 1 }),
  m('copper', 'metal', '#C07A52', 'brushed', 0.5, 0.3, ['furniture'], { metal: 1 }),
  m('metal-black', 'metal', '#2A2A2D', 'plain', 1, 0.45, ['furniture', 'frame'], { metal: 0.8 }),
  m('aluminium', 'metal', '#C9CCCF', 'plain', 1, 0.4, ['frame', 'furniture'], { metal: 0.9 }),
  // glass
  m('glass-clear', 'glass', '#DCEBF2', 'plain', 1, 0.03, ['frame', 'furniture'], { opacity: 0.22 }),
  m('glass-frosted', 'glass', '#EEF3F5', 'plain', 1, 0.5, ['frame', 'furniture'], { opacity: 0.6 }),
  m('glass-tinted', 'glass', '#6E7C86', 'plain', 1, 0.05, ['frame', 'furniture'], { opacity: 0.45 }),
  // fabric
  m('linen-oat', 'fabric', '#D9CBB4', 'weave', 0.3, 0.9, ['fabric'], { sheen: 0.3 }),
  m('linen-sage', 'fabric', '#A9B9A0', 'weave', 0.3, 0.9, ['fabric'], { sheen: 0.3 }),
  m('cotton-white', 'fabric', '#F4F1EC', 'weave', 0.3, 0.95, ['fabric'], { sheen: 0.2 }),
  m('boucle-cream', 'fabric', '#EEE6D9', 'boucle', 0.25, 0.95, ['fabric'], { sheen: 0.4 }),
  m('boucle-grey', 'fabric', '#B3AFAA', 'boucle', 0.25, 0.95, ['fabric'], { sheen: 0.4 }),
  m('velvet-blush', 'fabric', '#D9A3A0', 'velvet', 0.5, 0.75, ['fabric'], { sheen: 1 }),
  m('velvet-emerald', 'fabric', '#2F6B57', 'velvet', 0.5, 0.75, ['fabric'], { sheen: 1 }),
  m('velvet-navy', 'fabric', '#2C3A5C', 'velvet', 0.5, 0.75, ['fabric'], { sheen: 1 }),
  m('velvet-lavender', 'fabric', '#A895C9', 'velvet', 0.5, 0.75, ['fabric'], { sheen: 1 }),
  m('wool-grey', 'fabric', '#8E8C8A', 'weave', 0.3, 0.95, ['fabric']),
  m('rug-berber', 'fabric', '#EDE4D3', 'damask', 1.2, 0.95, ['fabric'], { alt: '#3B302B' }),
  m('rug-terracotta', 'fabric', '#C0724F', 'stripes', 0.8, 0.95, ['fabric'], { alt: '#E9D6C3' }),
  // fur (pets)
  m('fur-ginger', 'fabric', '#C98647', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-golden', 'fabric', '#D9AC6A', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-cream', 'fabric', '#EEE2CE', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-white', 'fabric', '#F6F3EE', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-grey', 'fabric', '#8F8D92', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-brown', 'fabric', '#70503A', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-black', 'fabric', '#2B2729', 'velvet', 0.2, 0.85, ['fabric'], { sheen: 1 }),
  m('fur-tabby', 'fabric', '#A88664', 'stripes', 0.12, 0.85, ['fabric'], { alt: '#6B5240', sheen: 1 }),
  // leather
  m('leather-cognac', 'leather', '#9A5B34', 'leather', 0.4, 0.5, ['fabric'], { coat: 0.2 }),
  m('leather-black', 'leather', '#262224', 'leather', 0.4, 0.45, ['fabric'], { coat: 0.3 }),
  m('leather-cream', 'leather', '#E6D8C3', 'leather', 0.4, 0.5, ['fabric'], { coat: 0.2 }),
  // paint
  m('paint-warm-white', 'paint', '#F5F0E8', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-cream', 'paint', '#EFE3CF', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-lavender', 'paint', '#D9CCEB', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-peach', 'paint', '#F3C9AE', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-blush', 'paint', '#EFC4C4', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-sage', 'paint', '#BFCDB6', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-sky', 'paint', '#C3D7E6', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-terracotta', 'paint', '#C47C5A', 'plain', 1, 0.9, ['wall', 'furniture']),
  m('paint-plum', 'paint', '#5C3A57', 'plain', 1, 0.85, ['wall', 'furniture']),
  m('paint-charcoal', 'paint', '#3A3A3D', 'plain', 1, 0.85, ['wall', 'furniture']),
  m('lacquer-white', 'paint', '#F7F5F2', 'plain', 1, 0.25, ['furniture'], { coat: 0.8 }),
  m('lacquer-sage', 'paint', '#9DB3A2', 'plain', 1, 0.3, ['furniture'], { coat: 0.8 }),
  m('lacquer-navy', 'paint', '#2D3B55', 'plain', 1, 0.3, ['furniture'], { coat: 0.8 }),
  m('plaster', 'paint', '#EDE7DE', 'concrete', 2.5, 0.95, ['wall']),
  m('render-white', 'paint', '#F5F3EF', 'concrete', 3, 0.92, ['wall', 'outdoor'], { alt: '#E4DFD6' }),
  // wallpaper
  m('wallpaper-stripes', 'wallpaper', '#F3E6DE', 'stripes', 0.5, 0.9, ['wall'], { alt: '#E3C3BA' }),
  m('wallpaper-damask', 'wallpaper', '#E9E1EF', 'damask', 0.6, 0.9, ['wall'], { alt: '#C7B5D6' }),
  m('wallpaper-botanical', 'wallpaper', '#EEF0E6', 'botanical', 0.7, 0.9, ['wall'], { alt: '#7FA184' }),
  // outdoor
  m('grass', 'outdoor', '#7FA66A', 'grass', 2.0, 1, ['outdoor']),
  m('gravel', 'outdoor', '#BDB5A8', 'gravel', 1.0, 1, ['outdoor']),
  m('deck-wood', 'outdoor', '#A77A55', 'planks', 1.4, 0.75, ['outdoor', 'floor'], { alt: '#8A6243' }),
  m('paving', 'outdoor', '#C9C2B7', 'paving', 1.2, 0.85, ['outdoor']),
  m('pool-tile', 'outdoor', '#7FC4D8', 'tiles', 0.4, 0.2, ['outdoor'], { alt: '#5FAFC6', coat: 0.5 }),
  m('water', 'outdoor', '#3FA3C7', 'water', 3.0, 0.05, ['outdoor'], { opacity: 0.72 }),
  m('soil', 'outdoor', '#6A4E3A', 'gravel', 0.8, 1, ['outdoor']),
  // roof
  m('roof-terracotta', 'roof', '#B5634A', 'rooftiles', 0.9, 0.75, ['roof'], { alt: '#94492F' }),
  m('roof-slate', 'roof', '#4E555D', 'rooftiles', 0.9, 0.7, ['roof'], { alt: '#3B4148' }),
  m('roof-metal', 'roof', '#5C6B66', 'seam', 1.0, 0.45, ['roof'], { metal: 0.6, alt: '#4D5A55' }),
  m('roof-green', 'roof', '#6F9460', 'grass', 2.0, 1, ['roof']),
  // other
  m('plastic-white', 'other', '#F2F1EE', 'plain', 1, 0.35, ['furniture']),
  m('ceramic-glaze', 'other', '#F8F6F2', 'plain', 1, 0.12, ['furniture'], { coat: 0.8 }),
  m('terracotta-pot', 'other', '#C07650', 'plain', 1, 0.85, ['furniture']),
  m('leaf', 'other', '#4F7A4A', 'plain', 1, 0.65, ['furniture']),
  m('leaf-light', 'other', '#7FA35F', 'plain', 1, 0.65, ['furniture']),
  m('mattress', 'other', '#F6F3EE', 'weave', 0.4, 0.95, ['fabric']),
  m('screen', 'other', '#141416', 'plain', 1, 0.15, ['furniture'], { coat: 1 }),
  m('lamp-glow', 'other', '#FFF1D6', 'plain', 1, 0.8, ['furniture'], { emissive: '#FFD9A0' }),
  m('pet-eye', 'other', '#1C1816', 'plain', 1, 0.08, ['furniture'], { coat: 1 }),
  m('nose-pink', 'other', '#C98F8C', 'plain', 1, 0.5, ['furniture']),
  m('rubber', 'other', '#1F1F21', 'plain', 1, 0.9, ['furniture']),
  m('paper', 'other', '#F3EBDD', 'plain', 1, 0.9, ['furniture']),
  m('car-paint', 'other', '#B3243B', 'plain', 1, 0.25, ['furniture'], { coat: 1, metal: 0.3 }),
];

export const MATERIAL_BY_ID = new Map(MATERIALS.map((x) => [x.id, x]));

export const FALLBACK_MATERIAL = MATERIAL_BY_ID.get('paint-warm-white')!;

export function materialOf(id: string | null | undefined): MaterialDef {
  return (id && MATERIAL_BY_ID.get(id)) || FALLBACK_MATERIAL;
}

export function materialsFor(use: Use): MaterialDef[] {
  return MATERIALS.filter((x) => x.uses.includes(use));
}

export const MATERIAL_GROUPS: MaterialGroup[] = ['paint', 'wallpaper', 'wood', 'stone', 'ceramic', 'concrete', 'brick', 'fabric', 'leather', 'metal', 'glass', 'outdoor', 'roof', 'other'];

/** sRGB hex → [r, g, b] 0..255 */
export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** The colour a finish shows in 2D plans and swatches. */
export function finishColor(f: { mat: string; tint?: string | null } | null | undefined): string {
  if (!f) return FALLBACK_MATERIAL.base;
  return f.tint || materialOf(f.mat).base;
}
