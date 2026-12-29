"""What stands in front of our swing, on the first screen of the app: big numbers with
light bulbs that count our days, the mailbox, and the paper lanterns of the tree.
  blender -b --factory-startup -P tools/art/front.py -- <folder of map.json> [lo]
Bulbs are a model of their own, so that they can be switched on one after the other."""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import bpy
import numpy as np

from kit import F, LO, OUT, Model, build, pack, rgb
from areas import mailbox

HERE = Path(__file__).resolve().parents[2]
BULBS = json.loads((Path(__file__).parent / 'bulbs.json').read_text())
FONT = bpy.data.fonts.load(str(HERE / 'node_modules/@expo-google-fonts/fraunces/900Black/Fraunces_900Black.ttf'))
H = 1.55  # metres
CREAM, BLUE, WARM, BRASS = rgb(250, 243, 230), rgb(14, 66, 150), rgb(255, 214, 140), rgb(226, 176, 96)
LANTERNS = {'red': rgb(222, 62, 74), 'blue': rgb(52, 120, 206), 'cream': rgb(255, 232, 190), 'yellow': rgb(250, 190, 70)}


def outline(ch, fill, extrude, bevel):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.font, cu.size = ch, FONT, 1.0
    cu.extrude, cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = extrude, bevel, 0 if LO else 1, 4 if LO else 6
    cu.fill_mode = fill
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', f)
    bpy.data.objects.remove(ob)
    return v.reshape(-1, 3), f.reshape(-1, 3)


def number(m, ch):
    base, _ = outline(ch, 'BOTH', 0.0, 0.0)
    lo, hi = base.min(0), base.max(0)
    s = H / (hi[1] - lo[1])
    mid = np.array([(lo[0] + hi[0]) / 2, lo[1], 0], F)
    # The face, set back in the shell.
    v, f = outline(ch, 'BOTH', 0.004, 0.0)
    v = (v - mid) * s + np.array([0, 0.09, -0.035], F)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    m.put(v[f.ravel()], np.arange(len(f) * 3).reshape(-1, 3), 'marble', BLUE, n=np.repeat(fn, 3, 0), rough=0.6, vary=0.0, glow=0.03, uvk=0.05)
    # The rim: softly rounded, seen from inside too.
    v, f = outline(ch, 'NONE', 0.075, 0.016)
    v = (v - mid) * s + np.array([0, 0.09, 0], F)
    _, one, back = np.unique(np.round(v / 0.0004).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    v, f = v[one], back.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.zeros_like(v)
    for c in range(3):
        np.add.at(n, f[:, c], fn)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    m.put(v, f, 'marble', CREAM, n=n, rough=0.45, vary=0.0, uvk=0.05)
    m.put(v, f[:, ::-1], 'marble', CREAM, n=-n, rough=0.45, vary=0.0, uvk=0.05)
    w = BULBS[ch]['w'] * H
    m.box((0, 0.045, 0), (w + 0.10, 0.09, 0.34), 'timber', 0.012, rgb(116, 76, 48))
    for x in (-w * 0.28, w * 0.28):
        m.cyl((x, 0.07, -0.42), (x, H * 0.72, -0.07), 0.018, mat='metal', sides=6 if LO else 8, tint=rgb(70, 60, 62), metal=0.7)


def bulb(m, lit):
    """Around its own socket: the base touches the face of the number."""
    if not lit:
        m.cyl((0, 0, -0.035), (0, 0, 0.012), 0.040, mat='metal', sides=8 if LO else 12, tint=BRASS, metal=0.9)
    r = 0.061 if lit else 0.058
    m.stone((0, 0, 0.055), (r, r, r * 1.06), 'skin', 1 if LO else 2, 0.0, flat=False, tint=WARM if lit else rgb(226, 214, 190), glow=1.0 if lit else 0.0, rough=0.2)


def lantern(m, tint):
    """A folded paper lantern, hanging from the top of its string at the origin."""
    drop, r = 0.55, 0.20
    m.tube([(0, 0, 0), (0, -drop * 0.5, 0), (0, -drop, 0)], 0.006, 'straw', 5, tint=rgb(190, 170, 130))
    folds = 7 if LO else 11
    out = [(0.05, 0.0)]
    for i in range(folds * 2 + 1):
        a = i / (folds * 2) * math.pi
        out.append((0.05 + (r - 0.05) * math.sin(a) * (0.955 if i % 2 else 1.0) ** 1, (1 - math.cos(a)) * r * 0.92))
    out.append((0.05, 2 * r * 0.92))
    m.lathe((0, -drop - 2 * r * 0.92, 0), [(a, b) for a, b in out], 'plaster', 14 if LO else 22, tint=tint, rough=0.8, glow=0.62, vary=0.02)
    for y in (-drop, -drop - 2 * r * 0.92):
        m.cyl((0, y - 0.012, 0), (0, y + 0.012, 0), 0.056, mat='timber', sides=10, tint=rgb(92, 60, 40))
    m.tube([(0, -drop - 2 * r * 0.92, 0), (0, -drop - 2 * r * 0.92 - 0.1, 0)], 0.011, 'knit', 5, tint=rgb(222, 62, 74))


if __name__ == '__main__':
    ms = {}
    for d in BULBS:
        ms[f'n{d}'] = Model(500 + int(d))
        number(ms[f'n{d}'], d)
    for name, lit in (('bulb', False), ('light', True)):
        ms[name] = Model(520)
        bulb(ms[name], lit)
    ms['mailbox'] = Model(77)
    # Evening light turns a soft pink red: this one leans to blue, so that it stays pink all day.
    mailbox(ms['mailbox'], rgb(240, 96, 172))
    for k, tint in LANTERNS.items():
        ms[k] = Model(530)
        lantern(ms[k], tint)
    flat = [k for k in ms if k != 'mailbox']
    pack(
        OUT / 'front.bin',
        build(ms, {'mailbox': 0.6, **dict.fromkeys(flat, 0.03)}, {'mailbox': -0.02, **dict.fromkeys(flat, -9.0)}),
        dict(width={d: round(v['w'] * H, 3) for d, v in BULBS.items()}, bulbs={d: [[round(x * H, 3), round((y + 0.5) * H + 0.09, 3)] for x, y in v['pts']] for d, v in BULBS.items()}),
    )
