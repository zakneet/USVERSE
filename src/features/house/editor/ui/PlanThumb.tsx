import { memo, useMemo } from 'react';
import Svg, { G, Polygon, Rect } from 'react-native-svg';
import { finishColor } from '../../catalog/materials';
import { deriveLevels, metaOf } from '../../model/derive';
import { bounds } from '../../model/geometry';
import type { HouseDoc, Vec2 } from '../../model/types';

const pts = (poly: readonly Vec2[]) => poly.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ');

/** Tiny top view of the ground floor for project cards. */
export const PlanThumb = memo(function PlanThumb({ doc, width, height, ink, paper }: { doc: HouseDoc; width: number; height: number; ink: string; paper: string }) {
  const data = useMemo(() => {
    const levels = deriveLevels(doc).sort((a, b) => a.level.index - b.level.index);
    const ground = levels[0];
    const [, meta] = metaOf(doc);
    // Frame the house itself (with a little garden around it); far-off beds and paths may crop.
    const walls: Vec2[] = [];
    const areas: Vec2[] = [];
    if (ground) {
      for (const [, w] of ground.walls) walls.push(w.a, w.b);
      for (const [, a] of ground.areas) areas.push(...a.poly);
    }
    const all = walls.length ? walls : areas;
    const b = all.length ? bounds(all) : { minX: -meta.plot[0] / 4, minZ: -meta.plot[1] / 4, maxX: meta.plot[0] / 4, maxZ: meta.plot[1] / 4, w: meta.plot[0] / 2, d: meta.plot[1] / 2 };
    const pad = Math.max(b.w, b.d) * (walls.length ? 0.3 : 0.12) + 0.5;
    return { ground, vb: `${b.minX - pad} ${b.minZ - pad} ${b.w + pad * 2} ${b.d + pad * 2}` };
  }, [doc]);
  const g = data.ground;
  return (
    <Svg width={width} height={height} viewBox={data.vb} preserveAspectRatio="xMidYMid meet">
      <Rect x="-500" y="-500" width="1000" height="1000" fill={paper} />
      {g ? (
        <G>
          {g.areas.map(([id, a]) => (
            <Polygon key={id} points={pts(a.poly)} fill={finishColor(a.finish)} opacity={0.85} />
          ))}
          {g.rooms.map((r) => (
            <Polygon key={r.key} points={pts(r.poly)} fill={r.tag ? finishColor(r.tag.floor) : '#EDE6DA'} opacity={0.9} />
          ))}
          {g.walls.map(([id]) => {
            const f = g.footprints.get(id);
            return f ? <Polygon key={id} points={pts([f.La, f.Lb, f.Rb, f.Ra])} fill={ink} /> : null;
          })}
          {g.caps.map((c, i) => (
            <Polygon key={`c${i}`} points={pts(c.poly)} fill={ink} />
          ))}
        </G>
      ) : null}
    </Svg>
  );
});
