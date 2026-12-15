/**
 * Turns taps and drags (2D plan or 3D view) into document ops, depending on
 * the active tool. While a gesture is in progress the ops are only a preview
 * (shown to both partners); they are committed as one undoable batch on release.
 */
import { useMemo, useRef } from 'react';
import { catalogItem } from '../catalog/furniture';
import { deriveLevels, roomAt, type LevelInfo } from '../model/derive';
import { add, dist, labelPoint, nearestWall, nodeKey, projectOnSegment, snapPoint, sub, wallLength } from '../model/geometry';
import { applyOps } from '../model/ops';
import type { HouseDoc, HouseOp, RoomKind, Vec2 } from '../model/types';
import type { PlanDraft, PlanHit } from '../plan/PlanView';
import type { PickHit } from '../scene/CameraRig';
import {
  areaOps,
  defaultWallStyle,
  dragItemTarget,
  itemOps,
  moveNodeOps,
  moveWallOps,
  newId,
  openingOps,
  roomRectOps,
  slideOpeningOps,
  stairOps,
  wallChainOps,
} from './actions';
import { useEditor } from './store';

export const ROOM_FLOOR: Record<RoomKind, string> = {
  living: 'oak-natural',
  kitchen: 'terrazzo',
  dining: 'oak-herringbone',
  bedroom: 'oak-light',
  bathroom: 'cement-hex',
  office: 'walnut',
  hall: 'travertine',
  kids: 'oak-light',
  laundry: 'porcelain-grey',
  garage: 'concrete-polished',
  other: 'oak-natural',
};

type Drag =
  | { k: 'item'; id: string; grab: Vec2 }
  | { k: 'opening'; id: string }
  | { k: 'wall'; id: string; start: Vec2 }
  | { k: 'node'; node: Vec2 }
  | { k: 'stair'; id: string; grab: Vec2 }
  | { k: 'area'; id: string; start: Vec2; poly: Vec2[] }
  | { k: 'rect'; a: Vec2 }
  | { k: 'line'; a: Vec2 };

type Hit = { kind: string; id: string; node?: Vec2 } | null;

type Deps = {
  doc: HouseDoc;
  apply: (ops: HouseOp[], label?: string) => void;
  roomName: (kind: RoomKind) => string;
  units: (m: number) => string;
  /** Called with the live pointer position while drawing/dragging (for the partner's view). */
  onPointer?: (p: Vec2 | null) => void;
  onHint?: (key: string) => void;
  /** What my partner is dragging or drawing right now. */
  partnerPreview?: HouseOp[] | null;
};

const grid = (v: number, g: number) => (g > 0 ? Math.round(v / g) * g : v);
const grid2 = (p: Vec2, g: number): Vec2 => [grid(p[0], g), grid(p[1], g)];
const firstCreated = (ops: HouseOp[]) => ops.find((o) => o.k === 'create')?.id ?? null;

export function useEditorController({ doc, apply, roomName, units, onPointer, onHint, partnerPreview }: Deps) {
  const st = useEditor();
  const drag = useRef<Drag | null>(null);
  const draft = useRef<PlanDraft>(null);
  const deps = useRef({ doc, apply, roomName, units, onPointer, onHint });
  deps.current = { doc, apply, roomName, units, onPointer, onHint };

  const levels = useMemo(() => deriveLevels(doc).sort((a, b) => a.level.index - b.level.index), [doc]);
  const info: LevelInfo | undefined = levels.find((l) => l.id === st.level) ?? levels[0];

  const api = useMemo(() => {
    const s = () => useEditor.getState();
    const current = () => {
      const d = deps.current.doc;
      const ls = deriveLevels(d).sort((a, b) => a.level.index - b.level.index);
      return { d, info: ls.find((l) => l.id === s().level) ?? ls[0] };
    };
    const g = () => (s().options.snap ? 0.05 : 0);
    const snap = (inf: LevelInfo, p: Vec2, anchor?: Vec2 | null, walls = inf.walls) =>
      s().options.snap ? snapPoint(p, walls, { grid: 0.05, radius: 0.22, anchor, angleStepDeg: 45 }).p : p;
    const setPreview = (ops: HouseOp[]) => s().setPreview(ops);
    const commit = (ops: HouseOp[], label: string, selectId?: string | null) => {
      if (ops.length) deps.current.apply(ops, label);
      if (selectId !== undefined) s().select(selectId);
    };
    const rectLabel = (a: Vec2, b: Vec2) => `${deps.current.units(Math.abs(b[0] - a[0]))} × ${deps.current.units(Math.abs(b[1] - a[1]))}`;

    /** Live ops for the wall chain being drawn (+ the rubber band to the pointer). */
    const chainPreview = (inf: LevelInfo, chain: Vec2[], pointer?: Vec2 | null) => {
      const pts = pointer ? [...chain, pointer] : chain;
      return pts.length > 1 ? wallChainOps(inf, pts, defaultWallStyle(inf.level)).ops : [];
    };

    const finishChain = (closed: boolean) => {
      const { info: inf } = current();
      const chain = s().chain;
      if (inf && chain.length > 1) {
        const { ops } = wallChainOps(inf, chain, defaultWallStyle(inf.level), closed);
        commit(ops, 'walls');
      }
      s().setChain([]);
      setPreview([]);
      draft.current = null;
    };

    const tap = (p: Vec2, hit: Hit) => {
      const { d, info: inf } = current();
      const tool = s().tool;
      if (!inf) return;
      switch (tool.k) {
        case 'select':
          s().select(hit ? hit.id : null);
          return;
        case 'wall': {
          const chain = s().chain;
          const q = snap(inf, p, chain[chain.length - 1]);
          if (chain.length >= 3 && dist(q, chain[0]) < 0.2) {
            s().setChain([...chain, chain[0]]);
            finishChain(false);
          } else if (chain.length > 1 && dist(q, chain[chain.length - 1]) < 0.08) {
            finishChain(false);
          } else {
            const next = [...chain, q];
            s().setChain(next);
            setPreview(chainPreview(inf, next));
            if (next.length === 1) deps.current.onHint?.('house.hint.wallNext');
          }
          return;
        }
        case 'room': {
          const room = roomAt(inf, p);
          if (!room) return deps.current.onHint?.('house.hint.roomDrag');
          const name = deps.current.roomName(tool.kind);
          if (room.tagId) commit([{ k: 'update', id: room.tagId, patch: { kind: tool.kind, name, floor: { mat: ROOM_FLOOR[tool.kind] } }, base: 0 }], 'room', room.tagId);
          else {
            const ops: HouseOp[] = [
              { k: 'create', id: newId(), base: 0, data: { type: 'room', level: inf.id, at: labelPoint(room.poly), name, kind: tool.kind, floor: { mat: ROOM_FLOOR[tool.kind] }, ceiling: true } },
            ];
            commit(ops, 'room', firstCreated(ops));
          }
          return;
        }
        case 'opening': {
          const w = hit?.kind === 'wall' ? inf.walls.find(([id]) => id === hit.id) : null;
          const near = w ? { id: w[0], wall: w[1], offset: projectOnSegment(p, w[1].a, w[1].b).t * wallLength(w[1]) } : nearestWall(p, inf.walls, 0.6);
          if (!near) return deps.current.onHint?.('house.hint.openingTap');
          const res = openingOps(d, near.id, tool.kind, near.offset);
          if (!res) return deps.current.onHint?.('house.hint.noRoom');
          commit(res.ops, 'opening', res.id);
          return;
        }
        case 'stair': {
          const ops = stairOps(inf.id, tool.kind, grid2(p, g() * 2));
          commit(ops, 'stairs', firstCreated(ops));
          s().setTool({ k: 'select' });
          s().select(firstCreated(ops));
          return;
        }
        case 'area':
          deps.current.onHint?.('house.hint.areaDrag');
          return;
      }
    };

    const dragStart = (p: Vec2, hit: Hit, in3d: boolean): boolean => {
      const { d, info: inf } = current();
      const tool = s().tool;
      if (!inf || s().compare) return false;
      if (tool.k === 'select') {
        if (!hit) return false;
        const e = d[hit.id];
        if (hit.kind === 'node' && hit.node && !in3d) drag.current = { k: 'node', node: hit.node };
        else if (e?.type === 'item' && !e.locked) drag.current = { k: 'item', id: hit.id, grab: sub([e.pos[0], e.pos[2]], p) };
        else if (e?.type === 'opening') drag.current = { k: 'opening', id: hit.id };
        else if (e?.type === 'wall' && !in3d) drag.current = { k: 'wall', id: hit.id, start: p };
        else if (e?.type === 'stair') drag.current = { k: 'stair', id: hit.id, grab: sub(e.pos, p) };
        else if (e?.type === 'area' && !in3d) drag.current = { k: 'area', id: hit.id, start: p, poly: e.poly };
        else return false;
        if (hit.kind !== 'node') s().select(hit.id);
        return true;
      }
      if (tool.k === 'wall') {
        drag.current = { k: 'line', a: snap(inf, p, s().chain[s().chain.length - 1]) };
        return true;
      }
      if (tool.k === 'room' || tool.k === 'area') {
        drag.current = { k: 'rect', a: snap(inf, p) };
        return true;
      }
      return false;
    };

    const dragMove = (p: Vec2) => {
      const dr = drag.current;
      const { d, info: inf } = current();
      if (!dr || !inf) return;
      const tool = s().tool;
      deps.current.onPointer?.(p);
      switch (dr.k) {
        case 'item': {
          const it = d[dr.id];
          if (it?.type !== 'item') return;
          const t = dragItemTarget(inf, it, add(p, dr.grab), g());
          setPreview([{ k: 'update', id: dr.id, patch: { pos: t.pos, rot: t.rot }, base: 0 }]);
          return;
        }
        case 'opening': {
          const o = d[dr.id];
          const w = o?.type === 'opening' ? d[o.wall] : null;
          if (w?.type !== 'wall') return;
          const ops = slideOpeningOps(d, dr.id, projectOnSegment(p, w.a, w.b).t * wallLength(w));
          if (ops.length) setPreview(ops);
          return;
        }
        case 'wall':
          setPreview(moveWallOps(inf, dr.id, grid2(sub(p, dr.start), g())));
          return;
        case 'node': {
          const key = nodeKey(dr.node);
          const others = inf.walls.filter(([, w]) => nodeKey(w.a) !== key && nodeKey(w.b) !== key);
          setPreview(moveNodeOps(inf, dr.node, snap(inf, p, null, others)));
          return;
        }
        case 'stair':
          setPreview([{ k: 'update', id: dr.id, patch: { pos: grid2(add(p, dr.grab), g()) }, base: 0 }]);
          return;
        case 'area': {
          const delta = grid2(sub(p, dr.start), g());
          setPreview([{ k: 'update', id: dr.id, patch: { poly: dr.poly.map((q) => add(q, delta)) }, base: 0 }]);
          return;
        }
        case 'rect': {
          const b = snap(inf, p);
          draft.current = { kind: 'rect', a: dr.a, b, label: rectLabel(dr.a, b) };
          if (tool.k === 'room') setPreview(roomRectOps(inf, dr.a, b, defaultWallStyle(inf.level), tool.kind, deps.current.roomName(tool.kind), { mat: ROOM_FLOOR[tool.kind] }));
          else if (tool.k === 'area') setPreview(areaOps(inf.id, tool.kind, dr.a, b));
          return;
        }
        case 'line': {
          const b = snap(inf, p, dr.a);
          draft.current = { kind: 'line', a: dr.a, b, label: deps.current.units(dist(dr.a, b)) };
          setPreview(chainPreview(inf, [...s().chain, dr.a], b));
          return;
        }
      }
    };

    const dragEnd = () => {
      const dr = drag.current;
      drag.current = null;
      draft.current = null;
      deps.current.onPointer?.(null);
      if (!dr) return;
      const ops = s().preview;
      const tool = s().tool;
      if (dr.k === 'line') {
        // A drawn segment completes (and ends) the current chain.
        commit(ops, 'walls');
        s().setChain([]);
      } else if (dr.k === 'rect') {
        const created = firstCreated(ops.filter((o) => o.k === 'create' && (o.data.type === 'room' || o.data.type === 'area')));
        commit(ops, tool.k === 'room' ? 'room' : 'area', created);
      } else {
        commit(ops, dr.k === 'item' ? 'move' : dr.k);
      }
      setPreview([]);
    };

    const fromPick = (hit: PickHit | null): Hit => (hit && hit.kind !== 'ground' ? { kind: hit.kind, id: hit.id } : null);

    return {
      finishChain,
      cancel: () => {
        drag.current = null;
        draft.current = null;
        s().setChain([]);
        setPreview([]);
      },
      plan: {
        onTap: (p: Vec2, hit: PlanHit | null) => tap(p, hit),
        onDragStart: (p: Vec2, hit: PlanHit | null) => dragStart(p, hit, false),
        onDragMove: (p: Vec2) => dragMove(p),
        onDragEnd: () => dragEnd(),
        onCursor: (p: Vec2 | null) => {
          deps.current.onPointer?.(p);
          const { info: inf } = current();
          const chain = s().chain;
          if (inf && p && s().tool.k === 'wall' && chain.length) {
            const q = snap(inf, p, chain[chain.length - 1]);
            draft.current = { kind: 'line', a: chain[chain.length - 1], b: q, label: deps.current.units(dist(chain[chain.length - 1], q)) };
            setPreview(chainPreview(inf, chain, q));
          }
        },
      },
      viewport: {
        onTap: (hit: PickHit | null, ground: Vec2 | null) => {
          const h = fromPick(hit);
          if (h && hit?.level && hit.level !== s().level && s().tool.k === 'select') {
            s().setLevel(hit.level);
          }
          const p = s().tool.k === 'opening' && hit ? ([hit.point[0], hit.point[2]] as Vec2) : ground ?? (hit ? ([hit.point[0], hit.point[2]] as Vec2) : null);
          if (p) tap(p, h);
          else if (s().tool.k === 'select') s().select(null);
        },
        onDragStart: (hit: PickHit | null, ground: Vec2 | null) => {
          if (s().options.exploded || !ground) return false;
          const h = fromPick(hit);
          if (h && hit?.level && hit.level !== s().level) return false;
          return dragStart(ground, h, true);
        },
        onDrag: (ground: Vec2) => dragMove(ground),
        onDragEnd: () => dragEnd(),
      },
      /** Adds a catalog item near `at` (room centre, camera target...) and selects it. */
      place: (cat: string, at: Vec2) => {
        const { info: inf } = current();
        if (!inf) return null;
        if (!catalogItem(cat)) return null;
        const res = itemOps(inf, cat, grid2(at, 0.05));
        if (!res) return null;
        commit(res.ops, 'add', res.id);
        s().setTool({ k: 'select' });
        s().select(res.id);
        return res.id;
      },
    };
  }, []);

  const view = useMemo(() => {
    let v = doc;
    if (partnerPreview?.length) v = applyOps(v, partnerPreview);
    if (st.preview.length) v = applyOps(v, st.preview);
    return v;
  }, [doc, st.preview, partnerPreview]);
  return { ...api, levels, info, view, draft: draft.current };
}
