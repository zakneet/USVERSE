/**
 * Files a couple can take away from a project: a full backup, the furniture
 * list, a surface take-off for materials and a 2D plan drawing (SVG).
 */
import type { TFunction } from 'i18next';
import { catalogItem } from '../catalog/furniture';
import { finishColor } from '../catalog/materials';
import { deriveLevels, type LevelInfo } from '../model/derive';
import { bounds, mainBuilding, openingSpan, pointInPolygon, polygonArea, wallDir, wallLeft, wallLength } from '../model/geometry';
import { HOUSE_SCHEMA_VERSION, type Finish, type HouseDoc, type Vec2 } from '../model/types';
import { boxCorners, itemSize } from '../scene/HouseScene';

type T = TFunction;

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
const m2 = (v: number) => Math.round(v * 100) / 100;
const cm = (v: number) => Math.round(v * 100);

export function backupJson(name: string, doc: HouseDoc) {
  return JSON.stringify({ app: 'usverse-dream-house', schema: HOUSE_SCHEMA_VERSION, name, exportedAt: new Date().toISOString(), doc }, null, 2);
}

/** Parses a backup produced by `backupJson`; returns null when it isn't one. */
export function parseBackup(text: string): { name: string; doc: HouseDoc } | null {
  try {
    const v = JSON.parse(text) as { app?: string; schema?: number; name?: string; doc?: HouseDoc };
    if (v.app !== 'usverse-dream-house' || typeof v.doc !== 'object' || !v.doc || (v.schema ?? 0) > HOUSE_SCHEMA_VERSION) return null;
    return { name: String(v.name ?? ''), doc: v.doc };
  } catch {
    return null;
  }
}

const levelsOf = (doc: HouseDoc) => deriveLevels(doc).sort((a, b) => a.level.index - b.level.index);

const roomOfPoint = (info: LevelInfo, p: Vec2) => info.rooms.find((r) => pointInPolygon(p, r.poly))?.tag?.name ?? '';

export function furnitureCsv(doc: HouseDoc, t: T) {
  const rows: (string | number)[][] = [
    [t('house.export.colItem'), t('house.export.colCategory'), t('house.export.colLevel'), t('house.export.colRoom'), 'W (cm)', 'H (cm)', 'D (cm)', t('house.export.colMaterials')],
  ];
  for (const info of levelsOf(doc)) {
    for (const [, it] of info.items) {
      const c = catalogItem(it.cat);
      const [w, h, d] = itemSize(it);
      const mats = c ? Object.keys(c.slots).map((slot) => t(`house.mat.${(it.mats?.[slot] ?? { mat: c.slots[slot] }).mat}`)) : [];
      rows.push([
        it.name || t(`house.item.${it.cat}`),
        c ? t(`house.cat.${c.cat}`) : '',
        info.level.name,
        roomOfPoint(info, [it.pos[0], it.pos[2]]),
        cm(w),
        cm(h),
        cm(d),
        [...new Set(mats)].join(' / '),
      ]);
    }
  }
  return csv(rows);
}

/** Approximate surface quantities per finish (walls net of openings, floors, outdoor, roofs). */
export function materialsCsv(doc: HouseDoc, t: T) {
  const totals = new Map<string, { surface: string; mat: string; area: number }>();
  const add = (surface: string, f: Finish, area: number) => {
    if (area <= 0) return;
    const key = `${surface}|${f.mat}|${f.tint ?? ''}`;
    const cur = totals.get(key) ?? { surface, mat: t(`house.mat.${f.mat}`) + (f.tint ? ` (${f.tint})` : ''), area: 0 };
    cur.area += area;
    totals.set(key, cur);
  };
  for (const info of levelsOf(doc)) {
    for (const [id, w] of info.walls) {
      const holes = (info.openings.get(id) ?? []).reduce((s, [, o]) => s + o.width * o.height, 0);
      const net = wallLength(w) * w.height - holes;
      add(t('house.export.walls'), w.left, net);
      add(t('house.export.walls'), w.right, net);
    }
    for (const r of info.rooms) if (r.tag) add(t('house.export.floors'), r.tag.floor, r.area);
    for (const [, a] of info.areas) add(t(`house.area.${a.kind}`), a.finish, polygonArea(a.poly));
    for (const [, s] of info.stairs) add(t('house.export.stairs'), s.finish, s.width * s.length);
    for (const [, rf] of info.roofs) {
      const pts = mainBuilding(info.walls.map(([, w]) => w)).flatMap((w) => [w.a, w.b]);
      if (!pts.length) continue;
      const b = bounds(rf.poly ?? pts);
      const plan = (b.w + rf.overhang * 2) * (b.d + rf.overhang * 2);
      add(t('house.export.roof'), rf.finish, rf.kind === 'flat' ? plan : plan / Math.cos((rf.pitch * Math.PI) / 180));
    }
  }
  const rows: (string | number)[][] = [[t('house.export.colSurface'), t('house.export.colMaterial'), 'm²']];
  for (const v of [...totals.values()].sort((a, b) => a.surface.localeCompare(b.surface) || b.area - a.area)) rows.push([v.surface, v.mat, m2(v.area)]);
  return csv(rows);
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const pt = (p: Vec2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;

/** A clean architectural-style plan of one level: rooms, walls, openings, furniture outlines and dimensions. */
export function planSvg(doc: HouseDoc, levelId: string, t: T, fmt: { units: (m: number) => string; area: (m2: number) => string; title: string }) {
  const info = levelsOf(doc).find((l) => l.id === levelId);
  if (!info) return '';
  const pts: Vec2[] = [];
  for (const [, w] of info.walls) pts.push(w.a, w.b);
  for (const [, a] of info.areas) pts.push(...a.poly);
  for (const [, it] of info.items) pts.push([it.pos[0], it.pos[2]]);
  const b = pts.length ? bounds(pts) : { minX: -5, minZ: -5, maxX: 5, maxZ: 5, w: 10, d: 10 };
  const pad = 1.6;
  const vb = [b.minX - pad, b.minZ - pad - 0.8, b.w + pad * 2, b.d + pad * 2 + 0.8];
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}" width="${Math.round(vb[2] * 60)}" height="${Math.round(vb[3] * 60)}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#FBF8F3"/>`);
  out.push(`<text x="${vb[0] + 0.4}" y="${vb[1] + 0.55}" font-size="0.36" fill="#2B2230" font-weight="bold">${esc(fmt.title)} — ${esc(info.level.name)}</text>`);
  for (const [, a] of info.areas) out.push(`<polygon points="${a.poly.map(pt).join(' ')}" fill="${finishColor(a.finish)}" fill-opacity="0.55" stroke="#8C8090" stroke-width="0.015"/>`);
  for (const r of info.rooms) out.push(`<polygon points="${r.poly.map(pt).join(' ')}" fill="${r.tag ? finishColor(r.tag.floor) : '#EEE7DC'}" fill-opacity="0.35"/>`);
  for (const [, it] of info.items) {
    const c = catalogItem(it.cat);
    if (!c) continue;
    const [w, , d] = itemSize(it);
    out.push(`<polygon points="${boxCorners(it.pos[0], it.pos[2], w, d, it.rot).map(pt).join(' ')}" fill="none" stroke="#7A6E80" stroke-width="0.012"/>`);
    if (!c.flat && w * d > 0.6) out.push(`<text x="${it.pos[0]}" y="${it.pos[2] + 0.06}" font-size="0.14" text-anchor="middle" fill="#7A6E80">${esc(it.name || t(`house.item.${it.cat}`))}</text>`);
  }
  for (const [id, w] of info.walls) {
    const f = info.footprints.get(id);
    if (f) out.push(`<polygon points="${[f.La, f.Lb, f.Rb, f.Ra].map(pt).join(' ')}" fill="#2B2230"/>`);
  }
  for (const c of info.caps) out.push(`<polygon points="${c.poly.map(pt).join(' ')}" fill="#2B2230"/>`);
  for (const [wid, w] of info.walls) {
    const dir = wallDir(w);
    const n = wallLeft(w);
    for (const [, o] of info.openings.get(wid) ?? []) {
      const sp = openingSpan(w, o);
      const a: Vec2 = [w.a[0] + dir[0] * sp.start, w.a[1] + dir[1] * sp.start];
      const e: Vec2 = [w.a[0] + dir[0] * sp.end, w.a[1] + dir[1] * sp.end];
      const h = w.thickness / 2 + 0.01;
      out.push(
        `<polygon points="${[
          [a[0] + n[0] * h, a[1] + n[1] * h],
          [e[0] + n[0] * h, e[1] + n[1] * h],
          [e[0] - n[0] * h, e[1] - n[1] * h],
          [a[0] - n[0] * h, a[1] - n[1] * h],
        ]
          .map((q) => pt(q as Vec2))
          .join(' ')}" fill="#FBF8F3"/>`,
      );
      if (o.kind.includes('window')) {
        out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#5A8FC8" stroke-width="0.03"/>`);
      } else if (o.kind !== 'arch' && o.kind !== 'sliding-door') {
        const side = o.flip ? -1 : 1;
        const r = sp.end - sp.start;
        const tip: Vec2 = [a[0] + n[0] * r * side, a[1] + n[1] * r * side];
        out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${tip[0]}" y2="${tip[1]}" stroke="#2B2230" stroke-width="0.02"/>`);
        out.push(`<path d="M${pt(tip)} A${r} ${r} 0 0 ${side > 0 ? 1 : 0} ${pt(e)}" fill="none" stroke="#2B2230" stroke-width="0.012" stroke-dasharray="0.05 0.04"/>`);
      } else {
        out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${e[0]}" y2="${e[1]}" stroke="#2B2230" stroke-width="0.012" stroke-dasharray="0.08 0.05"/>`);
      }
    }
    // Dimension line on the outside (right) of each wall.
    const L = wallLength(w);
    if (L > 0.6) {
      const off = -(w.thickness / 2 + 0.35);
      const p1: Vec2 = [w.a[0] + n[0] * off, w.a[1] + n[1] * off];
      const p2: Vec2 = [w.b[0] + n[0] * off, w.b[1] + n[1] * off];
      const mid: Vec2 = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2];
      let ang = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI;
      if (ang > 90 || ang < -90) ang += 180;
      out.push(`<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" stroke="#9A8E9F" stroke-width="0.01"/>`);
      out.push(
        `<text x="${mid[0]}" y="${mid[1]}" font-size="0.17" text-anchor="middle" fill="#5D5263" transform="rotate(${ang.toFixed(1)} ${mid[0]} ${mid[1]}) translate(0 -0.05)">${esc(fmt.units(L))}</text>`,
      );
    }
  }
  for (const r of info.rooms) {
    if (!r.tag) continue;
    out.push(`<text x="${r.label[0]}" y="${r.label[1]}" font-size="0.26" text-anchor="middle" fill="#2B2230" font-weight="bold">${esc(r.tag.name)}</text>`);
    out.push(`<text x="${r.label[0]}" y="${r.label[1] + 0.3}" font-size="0.19" text-anchor="middle" fill="#5D5263">${esc(fmt.area(r.area))}</text>`);
  }
  out.push(`<text x="${vb[0] + 0.4}" y="${vb[1] + vb[3] - 0.3}" font-size="0.16" fill="#8C8090">${esc(t('house.disclaimerShort'))}</text>`);
  out.push('</svg>');
  return out.join('\n');
}
