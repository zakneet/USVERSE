import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, useExclusiveGestures, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';
import { fonts } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import i18n from '@/i18n';
import { catalogItem, partsFor, type Part } from '../catalog/furniture';
import { finishColor } from '../catalog/materials';
import { deriveLevels, metaOf, type LevelInfo } from '../model/derive';
import { add, bounds, dist, openingSpan, pointInPolygon, projectOnSegment, scale, wallDir, wallLeft, wallLength } from '../model/geometry';
import type { HouseDoc, Item, Opening, Stair, Vec2, Wall } from '../model/types';
import { boxCorners, itemSize } from '../scene/HouseScene';

/** SVG text has no theme inheritance: name the app's font, or the web falls back to a serif. */
const svgFont = (bold: boolean) => (i18n.language === 'ar' ? (bold ? fonts.arabicBold : fonts.arabic) : bold ? fonts.bodyBold : fonts.body);

export type PlanHit =
  | { kind: 'item'; id: string }
  | { kind: 'opening'; id: string }
  | { kind: 'wall'; id: string }
  | { kind: 'node'; id: string; node: Vec2 }
  | { kind: 'room'; id: string }
  | { kind: 'area'; id: string }
  | { kind: 'stair'; id: string };

export type PlanDraft = { kind: 'line' | 'rect'; a: Vec2; b: Vec2; label?: string } | null;

export type PlanCamera = { cx: number; cz: number; s: number };

export type PlanHandlers = {
  onTap: (p: Vec2, hit: PlanHit | null) => void;
  /** Return true to handle the drag (move / draw) instead of panning. */
  onDragStart: (p: Vec2, hit: PlanHit | null) => boolean;
  onDragMove: (p: Vec2) => void;
  onDragEnd: (p: Vec2) => void;
  onCursor?: (p: Vec2 | null) => void;
};

type Props = {
  doc: HouseDoc;
  levelId: string | null;
  selection: string | null;
  partner: { selection: string | null; cursor: Vec2 | null; color: string; initial: string } | null;
  showDims: boolean;
  draft: PlanDraft;
  chain: Vec2[];
  snapMark: Vec2 | null;
  handlers: PlanHandlers;
  units: (m: number) => string;
  area: (m2: number) => string;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function hitTest(doc: HouseDoc, info: LevelInfo, p: Vec2, pxPerM: number, selection: string | null): PlanHit | null {
  const tol = 10 / pxPerM;
  const sel = selection ? doc[selection] : null;
  if (sel?.type === 'wall') for (const node of [sel.a, sel.b]) if (dist(node, p) < tol * 1.6) return { kind: 'node', id: selection!, node };
  const items = [...info.items].sort((a, b) => itemArea(a[1]) - itemArea(b[1]));
  for (const [id, it] of items) {
    const c = catalogItem(it.cat);
    if (c?.flat) continue;
    const [w, , d] = itemSize(it);
    if (pointInPolygon(p, boxCorners(it.pos[0], it.pos[2], Math.max(w, tol), Math.max(d, tol), it.rot))) return { kind: 'item', id };
  }
  for (const [wid, w] of info.walls) {
    for (const [oid, o] of info.openings.get(wid) ?? []) {
      const pr = projectOnSegment(p, w.a, w.b);
      const span = openingSpan(w, o);
      const along = pr.t * wallLength(w);
      if (pr.dist < w.thickness / 2 + tol && along > span.start - tol && along < span.end + tol) return { kind: 'opening', id: oid };
    }
  }
  for (const [id, w] of info.walls) {
    const pr = projectOnSegment(p, w.a, w.b);
    if (pr.dist < w.thickness / 2 + tol * 0.6) return { kind: 'wall', id };
  }
  for (const [id, st] of info.stairs) {
    if (pointInPolygon(p, boxCorners(st.pos[0], st.pos[1], st.width, st.length, st.rot))) return { kind: 'stair', id };
  }
  for (const [id, it] of items) {
    if (!catalogItem(it.cat)?.flat) continue;
    const [w, , d] = itemSize(it);
    if (pointInPolygon(p, boxCorners(it.pos[0], it.pos[2], w, d, it.rot))) return { kind: 'item', id };
  }
  for (const r of info.rooms) if (pointInPolygon(p, r.poly)) return { kind: 'room', id: r.tagId ?? `room:${r.key}` };
  for (const [id, a] of info.areas) if (pointInPolygon(p, a.poly)) return { kind: 'area', id };
  return null;
}

const itemArea = (it: Item) => {
  const s = itemSize(it);
  return s[0] * s[2];
};

export function PlanView({ doc, levelId, selection, partner, showDims, draft, chain, snapMark, handlers, units, area }: Props) {
  const { colors, accent, dark } = useTheme();
  const levels = useMemo(() => deriveLevels(doc), [doc]);
  const idx = Math.max(
    0,
    levels.findIndex((l) => l.id === levelId),
  );
  const info = levels[idx];
  const below = idx > 0 ? levels[idx - 1] : null;
  const [, meta] = metaOf(doc);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [cam, setCam] = useState<PlanCamera>({ cx: 0, cz: 0, s: 30 });
  const camRef = useRef(cam);
  camRef.current = cam;
  const fitted = useRef(false);

  // Frame the house the first time we have a size.
  useEffect(() => {
    if (fitted.current || size.w < 10) return;
    fitted.current = true;
    const pts = info?.walls.flatMap(([, w]) => [w.a, w.b]) ?? [];
    if (pts.length) {
      const b = bounds(pts);
      const pad = Math.max(b.w, b.d) * 0.25 + 1;
      setCam({ cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, s: clamp(Math.min(size.w / (b.w + pad * 2), size.h / (b.d + pad * 2)), 8, 160) });
      return;
    }
    const [pw, pd] = meta.plot;
    setCam({ cx: 0, cz: 0, s: clamp(Math.min(size.w / (pw * 0.75), size.h / (pd * 0.75)), 8, 160) });
  }, [size, meta.plot, info]);

  const toWorld = (x: number, y: number): Vec2 => {
    const c = camRef.current;
    return [c.cx + (x - size.w / 2) / c.s, c.cz + (y - size.h / 2) / c.s];
  };
  const h = useRef(handlers);
  h.current = handlers;
  const ctx = useRef({ doc, info, selection });
  ctx.current = { doc, info, selection };
  const dragging = useRef(false);
  const down = useRef<Vec2 | null>(null);

  const hit = (p: Vec2) => (ctx.current.info ? hitTest(ctx.current.doc, ctx.current.info, p, camRef.current.s, ctx.current.selection) : null);
  const panBy = (dx: number, dy: number) => setCam((c) => ({ ...c, cx: c.cx - dx / c.s, cz: c.cz - dy / c.s }));
  const zoomAt = (factor: number, fx: number, fy: number) =>
    setCam((c) => {
      const s = clamp(c.s * factor, 4, 400);
      const wx = c.cx + (fx - size.w / 2) / c.s;
      const wz = c.cz + (fy - size.h / 2) / c.s;
      return { s, cx: wx - (fx - size.w / 2) / s, cz: wz - (fy - size.h / 2) / s };
    });

  const tap = useTapGesture({
    runOnJS: true,
    maxDistance: 10,
    onActivate: (e) => {
      const p = toWorld(e.x, e.y);
      h.current.onTap(p, hit(p));
    },
  });
  const drag = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    minDistance: 4,
    onBegin: (e) => {
      down.current = toWorld(e.x, e.y);
    },
    onActivate: () => {
      const p = down.current;
      dragging.current = !!p && h.current.onDragStart(p, hit(p));
    },
    onUpdate: (e) => {
      if (dragging.current) h.current.onDragMove(toWorld(e.x, e.y));
      else panBy(e.changeX, e.changeY);
    },
    onFinalize: (e) => {
      if (dragging.current) h.current.onDragEnd(toWorld(e.x, e.y));
      dragging.current = false;
    },
  });
  const pan2 = usePanGesture({ runOnJS: true, minPointers: 2, onUpdate: (e) => panBy(e.changeX, e.changeY) });
  const pinch = usePinchGesture({ runOnJS: true, onUpdate: (e) => zoomAt(e.scaleChange, e.focalX, e.focalY) });
  const gesture = useSimultaneousGestures(pan2, pinch, useExclusiveGestures(drag, tap));

  const surface = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = surface.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
    };
    const move = (ev: MouseEvent) => {
      const r = el.getBoundingClientRect();
      h.current.onCursor?.(toWorld(ev.clientX - r.left, ev.clientY - r.top));
    };
    const leave = () => h.current.onCursor?.(null);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('mousemove', move);
    el.addEventListener('mouseleave', leave);
    return () => {
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('mousemove', move);
      el.removeEventListener('mouseleave', leave);
    };
  });

  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });
  const vb = `${cam.cx - size.w / 2 / cam.s} ${cam.cz - size.h / 2 / cam.s} ${size.w / cam.s} ${size.h / cam.s}`;
  const px = 1 / cam.s; // one screen pixel in metres
  const ink = colors.studioInk;
  const paper = colors.studioBg;

  return (
    <View style={styles.fill} onLayout={onLayout}>
      <GestureDetector gesture={gesture}>
        <View ref={surface} style={styles.fill} collapsable={false}>
          <Svg width={size.w} height={size.h} viewBox={vb}>
            <Rect x={-500} y={-500} width={1000} height={1000} fill={paper} />
            <Grid plot={meta.plot} px={px} line={colors.studioLine} lawn={dark ? '#1F2A1C' : '#E8F0DE'} />
            {below ? <Ghost info={below} px={px} color={colors.studioLine} /> : null}
            {info ? (
              <>
                {info.areas.map(([id, a]) => (
                  <Polygon key={id} points={pts(a.poly)} fill={a.kind === 'pool' ? '#7FC4D8' : finishColor(a.finish)} fillOpacity={0.75} stroke={ink} strokeOpacity={0.35} strokeWidth={px} />
                ))}
                {info.rooms.map((r) => (
                  <Polygon key={r.key} points={pts(r.poly)} fill={finishColor(r.tag?.floor ?? { mat: 'oak-natural' })} fillOpacity={0.42} />
                ))}
                {info.items
                  .filter(([, it]) => catalogItem(it.cat)?.flat)
                  .map(([id, it]) => (
                    <ItemSymbol key={id} item={it} px={px} ink={ink} />
                  ))}
                {info.stairs.map(([id, st]) => (
                  <StairSymbol key={id} stair={st} px={px} ink={ink} />
                ))}
                {info.items
                  .filter(([, it]) => !catalogItem(it.cat)?.flat)
                  .sort((a, b) => mountOrder(a[1]) - mountOrder(b[1]))
                  .map(([id, it]) => (
                    <ItemSymbol key={id} item={it} px={px} ink={ink} />
                  ))}
                <Walls info={info} ink={ink} paper={paper} px={px} />
                {info.rooms.map((r) => {
                  // Labels appear only once the room is wide enough on screen to hold them.
                  const name = r.tag?.name ?? '';
                  const xs = r.poly.map((p) => p[0]);
                  const onScreen = (Math.max(...xs) - Math.min(...xs)) / px;
                  const showName = !!name && onScreen >= name.length * 7.5 + 10;
                  const showArea = r.area > 1.2 && onScreen >= 56;
                  if (!showName && !showArea) return null;
                  return (
                    <G key={`l${r.key}`}>
                      {showName ? (
                        <SvgText fontFamily={svgFont(true)} x={r.label[0]} y={r.label[1]} fontSize={13 * px} fill={ink} textAnchor="middle">
                          {name}
                        </SvgText>
                      ) : null}
                      {showArea ? (
                        <SvgText fontFamily={svgFont(false)} x={r.label[0]} y={r.label[1] + (showName ? 15 * px : 4 * px)} fontSize={11 * px} fill={ink} fillOpacity={0.65} textAnchor="middle">
                          {area(r.area)}
                        </SvgText>
                      ) : null}
                    </G>
                  );
                })}
                {showDims ? <Dimensions info={info} px={px} ink={ink} units={units} /> : null}
                <Highlight doc={doc} info={info} id={selection} color={accent.base} px={px} handles />
                {partner ? <Highlight doc={doc} info={info} id={partner.selection} color={partner.color} px={px} /> : null}
              </>
            ) : null}
            {chain.length ? <Path d={`M ${chain.map((p) => `${p[0]} ${p[1]}`).join(' L ')}`} stroke={accent.base} strokeWidth={6 * px} strokeOpacity={0.6} fill="none" /> : null}
            {chain.map((p, i) => (
              <Circle key={i} cx={p[0]} cy={p[1]} r={5 * px} fill={accent.base} />
            ))}
            {draft ? <Draft draft={draft} px={px} color={accent.base} ink={ink} units={units} /> : null}
            {snapMark ? <Circle cx={snapMark[0]} cy={snapMark[1]} r={7 * px} stroke={accent.base} strokeWidth={2 * px} fill="none" /> : null}
            {partner?.cursor ? (
              <G>
                <Circle cx={partner.cursor[0]} cy={partner.cursor[1]} r={11 * px} fill={partner.color} stroke="#fff" strokeWidth={2 * px} />
                <SvgText fontFamily={svgFont(true)} x={partner.cursor[0]} y={partner.cursor[1] + 4 * px} fontSize={11 * px} fill="#fff" textAnchor="middle">
                  {partner.initial}
                </SvgText>
              </G>
            ) : null}
          </Svg>
        </View>
      </GestureDetector>
    </View>
  );
}

const mountOrder = (it: Item) => {
  const c = catalogItem(it.cat);
  return c?.mount === 'ceiling' ? 3 : c?.mount === 'wall' ? 2 : 1;
};

const pts = (poly: readonly Vec2[]) => poly.map((p) => `${p[0]},${p[1]}`).join(' ');

const Grid = memo(function Grid({ plot, px, line, lawn }: { plot: Vec2; px: number; line: string; lawn: string }) {
  const [w, d] = plot;
  const lines = [];
  const step = px > 0.08 ? 5 : 1;
  for (let x = Math.ceil(-w / 2); x <= w / 2; x += step) lines.push(<Line key={`x${x}`} x1={x} y1={-d / 2} x2={x} y2={d / 2} stroke={line} strokeWidth={(x % 5 === 0 ? 1.2 : 0.6) * px} />);
  for (let z = Math.ceil(-d / 2); z <= d / 2; z += step) lines.push(<Line key={`z${z}`} x1={-w / 2} y1={z} x2={w / 2} y2={z} stroke={line} strokeWidth={(z % 5 === 0 ? 1.2 : 0.6) * px} />);
  return (
    <G>
      <Rect x={-w / 2} y={-d / 2} width={w} height={d} fill={lawn} />
      {lines}
      <Rect x={-w / 2} y={-d / 2} width={w} height={d} fill="none" stroke={line} strokeWidth={2 * px} strokeDasharray={`${8 * px} ${5 * px}`} />
    </G>
  );
});

/** The floor below, faintly, so upper walls line up with the ones underneath. */
const Ghost = memo(function Ghost({ info, px, color }: { info: LevelInfo; px: number; color: string }) {
  return (
    <G opacity={0.6}>
      {info.walls.map(([id]) => {
        const fp = info.footprints.get(id);
        return fp ? <Polygon key={id} points={pts([fp.La, fp.Lb, fp.Rb, fp.Ra])} fill={color} stroke={color} strokeWidth={px} /> : null;
      })}
    </G>
  );
});

const Walls = memo(function Walls({ info, ink, paper, px }: { info: LevelInfo; ink: string; paper: string; px: number }) {
  return (
    <G>
      {info.walls.map(([id]) => {
        const fp = info.footprints.get(id);
        return fp ? <Polygon key={id} points={pts([fp.La, fp.Lb, fp.Rb, fp.Ra])} fill={ink} stroke={ink} strokeWidth={0.5 * px} /> : null;
      })}
      {info.caps.map((c, i) => (
        <Polygon key={`c${i}`} points={pts(c.poly)} fill={ink} />
      ))}
      {info.walls.flatMap(([wid, w]) => (info.openings.get(wid) ?? []).map(([oid, o]) => <OpeningSymbol key={oid} wall={w} o={o} ink={ink} paper={paper} px={px} />))}
    </G>
  );
});

function OpeningSymbol({ wall, o, ink, paper, px }: { wall: Wall; o: Opening; ink: string; paper: string; px: number }) {
  const d = wallDir(wall);
  const l = wallLeft(wall);
  const span = openingSpan(wall, o);
  const t = wall.thickness / 2 + 0.01;
  const p0 = add(wall.a, scale(d, span.start));
  const p1 = add(wall.a, scale(d, span.end));
  const gap = [add(p0, scale(l, t)), add(p1, scale(l, t)), add(p1, scale(l, -t)), add(p0, scale(l, -t))];
  const sw = 1.4 * px;
  const w = span.end - span.start;
  const side = o.flip ? -1 : 1;
  const swing = (hinge: Vec2, leaf: number, dirSign: number) => {
    // Unflipped doors open towards the wall's left side (same as the 3D leaf).
    const n = scale(l, side);
    const tip = add(hinge, scale(n, leaf));
    const end = add(hinge, scale(d, dirSign * leaf));
    const sweep = dirSign > 0 === side > 0 ? 1 : 0;
    return (
      <G>
        <Line x1={hinge[0]} y1={hinge[1]} x2={tip[0]} y2={tip[1]} stroke={ink} strokeWidth={sw * 1.4} />
        <Path d={`M ${tip[0]} ${tip[1]} A ${leaf} ${leaf} 0 0 ${sweep} ${end[0]} ${end[1]}`} stroke={ink} strokeWidth={sw * 0.7} strokeDasharray={`${4 * px} ${3 * px}`} fill="none" />
      </G>
    );
  };
  let symbol = null;
  if (o.kind === 'door') symbol = swing(p0, w, 1);
  else if (o.kind === 'double-door' || o.kind === 'french-door')
    symbol = (
      <G>
        {swing(p0, w / 2, 1)}
        {swing(p1, w / 2, -1)}
      </G>
    );
  else if (o.kind === 'sliding-door') {
    const a = add(p0, scale(l, 0.03));
    const b = add(add(p0, scale(d, w * 0.55)), scale(l, 0.03));
    const c = add(add(p0, scale(d, w * 0.45)), scale(l, -0.03));
    const e = add(p1, scale(l, -0.03));
    symbol = (
      <G>
        <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={ink} strokeWidth={sw * 1.6} />
        <Line x1={c[0]} y1={c[1]} x2={e[0]} y2={e[1]} stroke={ink} strokeWidth={sw * 1.6} />
      </G>
    );
  } else if (o.kind !== 'arch') {
    const a0 = add(p0, scale(l, 0.035));
    const a1 = add(p1, scale(l, 0.035));
    const b0 = add(p0, scale(l, -0.035));
    const b1 = add(p1, scale(l, -0.035));
    symbol = (
      <G>
        <Line x1={a0[0]} y1={a0[1]} x2={a1[0]} y2={a1[1]} stroke={ink} strokeWidth={sw} />
        <Line x1={b0[0]} y1={b0[1]} x2={b1[0]} y2={b1[1]} stroke={ink} strokeWidth={sw} />
        <Line x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} stroke="#7FB6D4" strokeWidth={sw * 1.5} />
      </G>
    );
  }
  return (
    <G>
      <Polygon points={pts(gap)} fill={paper} />
      {symbol}
    </G>
  );
}

// ───────────────────────────────── furniture top views
type TopShape = { kind: 'rect' | 'ellipse'; x: number; z: number; w: number; d: number; rot: number; top: number; slot: string; ring?: boolean };

const topCache = new Map<string, TopShape[]>();
function topShapes(cat: string, size: [number, number, number]): TopShape[] {
  const key = `${cat}|${size.join(',')}`;
  const hit = topCache.get(key);
  if (hit) return hit;
  const out: TopShape[] = [];
  for (const p of partsFor(cat, size)) {
    const r = p.r ?? [0, 0, 0];
    const tiltX = Math.abs(Math.abs(r[0]) - Math.PI / 2) < 0.2;
    const tiltZ = Math.abs(Math.abs(r[2]) - Math.PI / 2) < 0.2;
    const top = p.p[1] + p.d[1] / 2;
    const base: Omit<TopShape, 'kind' | 'w' | 'd'> = { x: p.p[0], z: p.p[2], rot: r[1], top, slot: p.slot };
    out.push(shapeOf(p, tiltX, tiltZ, base));
  }
  out.sort((a, b) => a.top - b.top);
  if (topCache.size > 500) topCache.clear();
  topCache.set(key, out);
  return out;
}

function shapeOf(p: Part, tiltX: boolean, tiltZ: boolean, base: Omit<TopShape, 'kind' | 'w' | 'd'>): TopShape {
  const [w, h, d] = p.d;
  if (p.s === 'box' || p.s === 'rbox') return { ...base, kind: 'rect', w, d: tiltX ? h : d };
  if (p.s === 'torus') return tiltX ? { ...base, kind: 'ellipse', w, d, ring: true } : { ...base, kind: 'rect', w, d: h };
  if (tiltX) return { ...base, kind: 'rect', w, d: h };
  if (tiltZ) return { ...base, kind: 'rect', w: h, d };
  return { ...base, kind: 'ellipse', w, d };
}

const ItemSymbol = memo(function ItemSymbol({ item, px, ink }: { item: Item; px: number; ink: string }) {
  const c = catalogItem(item.cat);
  const size = itemSize(item);
  const shapes = topShapes(item.cat, size);
  const color = (slot: string) => finishColor(item.mats?.[slot] ?? { mat: c?.slots[slot] ?? 'paint-warm-white' });
  const deg = (-item.rot * 180) / Math.PI;
  const wall = c?.mount === 'ceiling';
  return (
    <G transform={`translate(${item.pos[0]} ${item.pos[2]}) rotate(${deg})`} opacity={wall ? 0.55 : 1}>
      {shapes.map((s, i) =>
        s.kind === 'rect' ? (
          <Rect
            key={i}
            x={-s.w / 2}
            y={-s.d / 2}
            width={s.w}
            height={s.d}
            rx={Math.min(s.w, s.d) * 0.12}
            fill={color(s.slot)}
            stroke={ink}
            strokeOpacity={0.35}
            strokeWidth={0.8 * px}
            transform={`translate(${s.x} ${s.z}) rotate(${(-s.rot * 180) / Math.PI})`}
          />
        ) : (
          <Ellipse
            key={i}
            cx={s.x}
            cy={s.z}
            rx={s.w / 2}
            ry={s.d / 2}
            fill={s.ring ? 'none' : color(s.slot)}
            stroke={s.ring ? color(s.slot) : ink}
            strokeOpacity={s.ring ? 1 : 0.35}
            strokeWidth={(s.ring ? 3 : 0.8) * px}
          />
        ),
      )}
    </G>
  );
});

const StairSymbol = memo(function StairSymbol({ stair, px, ink }: { stair: Stair; px: number; ink: string }) {
  const deg = (-stair.rot * 180) / Math.PI;
  const n = 14;
  const lines = [];
  if (stair.kind === 'spiral') {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 1.75;
      lines.push(<Line key={i} x1={0} y1={0} x2={Math.cos(a) * stair.width} y2={-Math.sin(a) * stair.width} stroke={ink} strokeWidth={px} />);
    }
    return (
      <G transform={`translate(${stair.pos[0]} ${stair.pos[1]}) rotate(${deg})`}>
        <Circle r={stair.width} fill="#E9DCC8" stroke={ink} strokeWidth={1.4 * px} />
        {lines}
        <Circle r={0.08} fill={ink} />
      </G>
    );
  }
  for (let i = 1; i < n; i++) {
    const z = -stair.length / 2 + (stair.length / n) * i;
    lines.push(<Line key={i} x1={-stair.width / 2} y1={z} x2={stair.width / 2} y2={z} stroke={ink} strokeWidth={px} />);
  }
  return (
    <G transform={`translate(${stair.pos[0]} ${stair.pos[1]}) rotate(${deg})`}>
      <Rect x={-stair.width / 2} y={-stair.length / 2} width={stair.width} height={stair.length} fill="#E9DCC8" stroke={ink} strokeWidth={1.4 * px} />
      {lines}
      <Path
        d={`M 0 ${stair.length / 2 - 0.2} L 0 ${-stair.length / 2 + 0.3} M -0.15 ${-stair.length / 2 + 0.5} L 0 ${-stair.length / 2 + 0.3} L 0.15 ${-stair.length / 2 + 0.5}`}
        stroke={ink}
        strokeWidth={1.6 * px}
        fill="none"
      />
    </G>
  );
});

// ───────────────────────────────── dimensions, highlights, drafts
function Dimensions({ info, px, ink, units }: { info: LevelInfo; px: number; ink: string; units: (m: number) => string }) {
  return (
    <G>
      {info.walls.map(([id, w]) => {
        const L = wallLength(w);
        if (L < 0.6) return null;
        const d = wallDir(w);
        const l = wallLeft(w);
        const off = w.thickness / 2 + 16 * px;
        const a = add(w.a, scale(l, off));
        const b = add(w.b, scale(l, off));
        const m = add(add(w.a, scale(d, L / 2)), scale(l, off + 9 * px));
        let ang = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
        if (ang > 90 || ang < -90) ang += 180;
        return (
          <G key={id}>
            <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={ink} strokeOpacity={0.5} strokeWidth={0.8 * px} />
            <SvgText fontFamily={svgFont(false)} x={m[0]} y={m[1]} fontSize={10 * px} fill={ink} fillOpacity={0.8} textAnchor="middle" transform={`rotate(${ang} ${m[0]} ${m[1]})`}>
              {units(L)}
            </SvgText>
          </G>
        );
      })}
    </G>
  );
}

function Highlight({ doc, info, id, color, px, handles }: { doc: HouseDoc; info: LevelInfo; id: string | null; color: string; px: number; handles?: boolean }) {
  if (!id) return null;
  const e = doc[id];
  if (id.startsWith('room:') || e?.type === 'room') {
    const r = info.rooms.find((x) => (x.tagId ?? `room:${x.key}`) === id);
    return r ? <Polygon points={pts(r.poly)} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={3 * px} /> : null;
  }
  if (!e) return null;
  if (e.type === 'item') {
    const [w, , d] = itemSize(e);
    return (
      <Polygon
        points={pts(boxCorners(e.pos[0], e.pos[2], w + 0.06, d + 0.06, e.rot))}
        fill="none"
        stroke={color}
        strokeWidth={2.5 * px}
        strokeDasharray={handles ? undefined : `${6 * px} ${4 * px}`}
      />
    );
  }
  if (e.type === 'wall') {
    const fp = info.footprints.get(id);
    return (
      <G>
        {fp ? <Polygon points={pts([fp.La, fp.Lb, fp.Rb, fp.Ra])} fill={color} fillOpacity={0.55} stroke={color} strokeWidth={2 * px} /> : null}
        {handles ? [e.a, e.b].map((p, i) => <Circle key={i} cx={p[0]} cy={p[1]} r={9 * px} fill="#fff" stroke={color} strokeWidth={3 * px} />) : null}
      </G>
    );
  }
  if (e.type === 'opening') {
    const w = doc[e.wall];
    if (!w || w.type !== 'wall') return null;
    const span = openingSpan(w, e);
    const d = wallDir(w);
    const l = wallLeft(w);
    const t = w.thickness / 2 + 0.06;
    const p0 = add(w.a, scale(d, span.start));
    const p1 = add(w.a, scale(d, span.end));
    return <Polygon points={pts([add(p0, scale(l, t)), add(p1, scale(l, t)), add(p1, scale(l, -t)), add(p0, scale(l, -t))])} fill={color} fillOpacity={0.25} stroke={color} strokeWidth={2.5 * px} />;
  }
  if (e.type === 'area') return <Polygon points={pts(e.poly)} fill="none" stroke={color} strokeWidth={3 * px} />;
  if (e.type === 'stair') return <Polygon points={pts(boxCorners(e.pos[0], e.pos[1], e.width + 0.1, e.length + 0.1, e.rot))} fill="none" stroke={color} strokeWidth={2.5 * px} />;
  return null;
}

function Draft({ draft, px, color, ink, units }: { draft: NonNullable<PlanDraft>; px: number; color: string; ink: string; units: (m: number) => string }) {
  const { a, b } = draft;
  if (draft.kind === 'line') {
    const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return (
      <G>
        <Line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={color} strokeWidth={0.2} strokeOpacity={0.55} strokeLinecap="round" />
        <Circle cx={a[0]} cy={a[1]} r={5 * px} fill={color} />
        <Circle cx={b[0]} cy={b[1]} r={5 * px} fill={color} />
        <SvgText fontFamily={svgFont(true)} x={m[0]} y={m[1] - 14 * px} fontSize={12 * px} fill={ink} textAnchor="middle">
          {units(dist(a, b))}
        </SvgText>
      </G>
    );
  }
  const x = Math.min(a[0], b[0]);
  const z = Math.min(a[1], b[1]);
  const w = Math.abs(a[0] - b[0]);
  const d = Math.abs(a[1] - b[1]);
  return (
    <G>
      <Rect x={x} y={z} width={w} height={d} fill={color} fillOpacity={0.15} stroke={color} strokeWidth={3 * px} strokeDasharray={`${8 * px} ${5 * px}`} />
      <SvgText fontFamily={svgFont(true)} x={x + w / 2} y={z - 8 * px} fontSize={12 * px} fill={ink} textAnchor="middle">
        {units(w)}
      </SvgText>
      <SvgText fontFamily={svgFont(true)} x={x + w + 8 * px} y={z + d / 2} fontSize={12 * px} fill={ink}>
        {units(d)}
      </SvgText>
      {draft.label ? (
        <SvgText fontFamily={svgFont(false)} x={x + w / 2} y={z + d / 2} fontSize={12 * px} fill={ink} textAnchor="middle">
          {draft.label}
        </SvgText>
      ) : null}
    </G>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1, overflow: 'hidden' } });
