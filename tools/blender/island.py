"""
Models of the 3D island (src/features/island): the two characters and the
scenery, built from code and exported as GLB into assets/models/island.

  blender -b --factory-startup -P tools/blender/island.py -- assets/models/island [name ...]
  add --preview <folder> to also render a picture of each model.

Conventions read by src/features/island/scene/models.ts:
- metres, floor at z = 0, the front faces -Y (+z once exported);
- a material's colour is baked into the model by the app, except the slots it
  repaints for each person (skin, hair, outfit, outfitDark) and the ones that
  shine at night (glow, flame);
- every object of the character keeps its origin at its joint. The names
  hair_<style>, eyes_<kind> and acc_<name> follow avatar-spec.ts.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
PREVIEW = None
if '--preview' in ARGS:
    i = ARGS.index('--preview')
    PREVIEW = os.path.abspath(ARGS[i + 1])
    del ARGS[i : i + 2]
OUT = os.path.abspath(ARGS[0] if ARGS else 'assets/models/island')
ONLY = set(ARGS[1:])

COLORS = {
    'skin': '#F5CBB0', 'hair': '#5A3825', 'outfit': '#7B61D9', 'outfitDark': '#4B3A8C', 'shoe': '#FFF6EC', 'eye': '#2B1A22', 'shine': '#FFFFFF',
    'mouth': '#A8485A', 'blush': '#F39AA8', 'gold': '#F2C14E', 'rose': '#E5718F', 'petal': '#F6B5C7', 'petal2': '#FFD98A', 'petal3': '#FFFFFF',
    'wall': '#FFF3E4', 'roof': '#B4386A', 'roofDark': '#962B57', 'wood': '#9A6B4B', 'woodDark': '#6F4A35', 'woodLight': '#C99A6E', 'door': '#7A6283',
    'stone': '#C9BFC9', 'stoneDark': '#A79BAA', 'leaf': '#7CC79A', 'leafDark': '#55A67B', 'pine': '#4E9C86', 'pineDark': '#3B8271', 'blossom': '#F7B9CC', 'blossomDark': '#EE95B0',
    'glow': '#FFD98A', 'flame': '#FF9F50', 'flameCore': '#FFE9A8', 'metal': '#5E4669', 'cream': '#FFF6EC', 'lavender': '#B9A7F5', 'mint': '#A8E6CE', 'peach': '#FFC6B0',
    'cloud': '#FFFFFF', 'cap': '#E5718F', 'soil': '#7B5647', 'lens': '#3B2C46',
}


# ───────────────────────────────── helpers
def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def material(slot):
    m = bpy.data.materials.get(slot)
    if m:
        return m
    m = bpy.data.materials.new(slot)
    if m.node_tree is None:
        m.use_nodes = True
    h = COLORS[slot].lstrip('#')
    rgb = [lin(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)]
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = 0.75
    m.diffuse_color = (*rgb, 1)
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def from_bm(slot, bm, angle=50):
    me = bpy.data.meshes.new(slot)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material(slot))
    return smooth(link(bpy.data.objects.new(slot, me)), angle)


def smooth(ob, angle=50):
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.set_sharp_from_angle(angle=math.radians(angle))
    return ob


def bake(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    new = link(bpy.data.objects.new(ob.name, me))
    new.matrix_world = ob.matrix_world
    bpy.data.objects.remove(ob)
    return new


def modify(ob, kind, **kw):
    md = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(md, k, v)
    return bake(ob)


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    ob.data.transform(Matrix.LocRotScale(Vector(loc), Euler(rot).to_quaternion(), Vector(scale)))
    if scale[0] * scale[1] * scale[2] < 0:
        ob.data.flip_normals()
    return ob


def ball(slot, r=1.0, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0), detail=3, rough=0.0, seed=0):
    """A sphere, or with `rough` a soft lump (leaves, stones, clouds)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=r)
    if rough:
        rnd = random.Random(seed)
        ph = [rnd.uniform(0, 6.3) for _ in range(6)]
        for v in bm.verts:
            n = v.co.normalized()
            k = math.sin(n.x * 4 + ph[0]) * math.sin(n.y * 4 + ph[1]) + 0.6 * math.sin(n.z * 6 + ph[2]) * math.sin(n.x * 7 + ph[3])
            v.co *= 1 + rough * k
    return place(from_bm(slot, bm, 80), loc, rot, scale)


def box(slot, size, loc=(0, 0, 0), rot=(0, 0, 0), r=0.04, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(r, min(size) / 2 - 0.001), offset_type='OFFSET', segments=seg, profile=0.5, affect='EDGES')
    return place(from_bm(slot, bm, 45), loc, rot)


def lathe(slot, profile, steps=24, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), angle=45):
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        rings.append([bm.verts.new((r * math.cos(a / steps * math.tau), r * math.sin(a / steps * math.tau), z)) for a in range(steps)])
    for a, b in zip(rings, rings[1:]):
        for k in range(steps):
            bm.faces.new((a[k], a[(k + 1) % steps], b[(k + 1) % steps], b[k]))
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return place(from_bm(slot, bm, angle), loc, rot, scale)


def tube(slot, points, radii, seg=10):
    pts = [Vector(p) for p in points]
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    bm = bmesh.new()
    rings, side = [], None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = side if side is not None else (Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))).cross(t)
        side = (ref - t * ref.dot(t)).normalized()
        up = t.cross(side)
        rings.append([bm.verts.new(p + (side * math.cos(a / seg * math.tau) + up * math.sin(a / seg * math.tau)) * radii[i]) for a in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return from_bm(slot, bm, 60)


def prism(slot, outline, depth, r=0.02, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), puff=0.0):
    """An outline in the x/z plane given a rounded thickness along y (hearts, stars, gables)."""
    bm = bmesh.new()
    front = [bm.verts.new((x, -depth / 2, z)) for x, z in outline]
    back = [bm.verts.new((x, depth / 2, z)) for x, z in outline]
    n = len(outline)
    f = [bm.faces.new(front), bm.faces.new(list(reversed(back)))]
    for k in range(n):
        bm.faces.new((front[(k + 1) % n], front[k], back[k], back[(k + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    if puff:
        for face, s in ((f[0], -1), (f[1], 1)):
            c = face.calc_center_median()
            res = bmesh.ops.poke(bm, faces=[face])
            for v in res['verts']:
                v.co = c + Vector((0, s * puff, 0))
    elif r:
        edges = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-6]
        bmesh.ops.bevel(bm, geom=edges, offset=r, segments=2, profile=0.5, affect='EDGES')
    return place(from_bm(slot, bm, 35), loc, rot, scale)


def heart_outline(s=1.0, n=28):
    out = []
    for i in range(n):
        a = i / n * math.tau
        out.append((s * 16 * math.sin(a) ** 3 / 34, s * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)) / 34))
    return out


def star_outline(s=1.0, inner=0.52):
    return [(s * (1 if i % 2 == 0 else inner) * math.sin(i / 10 * math.tau), s * (1 if i % 2 == 0 else inner) * math.cos(i / 10 * math.tau)) for i in range(10)]


def join(name, obs, pivot=(0, 0, 0)):
    """Merges objects into one whose origin is `pivot`."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    ob.data.transform(Matrix.Translation(-Vector(pivot)))
    ob.location = pivot
    return ob


# ───────────────────────────────── the character
HEAD = Vector((0, 0, 0.93))
HR = Vector((0.315, 0.285, 0.29))
NECK = (0, 0, 0.68)


def on_face(x, z, out=0.0):
    """The point of the face at x (sideways) and z (height from the head's centre)."""
    y = -HR.y * math.sqrt(max(0.0, 1 - (x / HR.x) ** 2 - (z / HR.z) ** 2))
    return Vector((x, y - out, z)) + HEAD


def hair_shell(length, volume=1.075, wave=0.0, locks=9, lock=0.012, thick=0.035, flare=0.0, part=0.0):
    """
    Hair as a sheet falling from the crown: length(phi) is how far it falls (in
    metres along the head) at each angle, 0 being the face and pi the back.
    """
    nphi, nt = 72, 18
    verts, faces = [], []
    for j in range(nt + 1):
        for i in range(nphi):
            phi = i / nphi * math.tau
            ang = min(phi, math.tau - phi)
            s = length(ang, phi) * j / nt
            r = 0.30
            th = s / r
            lim = math.radians(97)
            drop = 0.0
            if th > lim:
                drop = (th - lim) * r
                th = lim
            k = volume * (1 + lock * math.sin(phi * locks) * min(1, s / 0.2) + wave * math.sin(s * 26 + 1.3 * math.sin(phi * 3)) * min(1, s / 0.3))
            w = k * (1 + flare * drop)
            verts.append((HR.x * w * math.sin(th) * math.sin(phi), -HR.y * w * math.sin(th) * math.cos(phi) + part * 0, HR.z * k * math.cos(th) - drop + HEAD.z))
    for j in range(nt):
        for i in range(nphi):
            a, b = j * nphi + i, j * nphi + (i + 1) % nphi
            faces.append((a, a + nphi, b + nphi, b))
    me = bpy.data.meshes.new('hair')
    me.from_pydata(verts, [], faces)
    me.materials.append(material('hair'))
    ob = link(bpy.data.objects.new('hair', me))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    ob = modify(ob, 'SOLIDIFY', thickness=thick, offset=1.0)
    ob = modify(ob, 'DECIMATE', ratio=0.6)
    return smooth(ob, 70)


def ramp(x, a, b):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def fringe(front, side, back, bangs=0.02, count=5, from_=0.75, to=1.5):
    """Short over the face, longer at the sides, then the back."""

    def f(ang, phi):
        base = front + bangs * abs(math.sin(phi * count))
        v = base + (side - base) * ramp(ang, from_, to)
        return v + (back - side) * ramp(ang, 1.5, 2.3)

    return f


def character():
    obs = []
    hip, sh = 0.33, 0.6
    # legs, their joint at the hip
    for n, s in (('leg_r', -1), ('leg_l', 1)):
        x = s * 0.085
        parts = [
            tube('outfitDark', [(x, 0, hip), (x, 0, 0.2), (x, 0, 0.09)], [0.078, 0.072, 0.066], 14),
            ball('shoe', 1, (x, -0.025, 0.052), (0.075, 0.108, 0.056)),
        ]
        obs.append(join(n, parts, (x, 0, hip)))
    # arms, their joint at the shoulder, hanging a little away from the body
    for n, s in (('arm_r', -1), ('arm_l', 1)):
        a = Vector((s * 0.145, 0, sh))
        b = Vector((s * 0.215, -0.01, sh - 0.2))
        parts = [tube('outfit', [a, a.lerp(b, 0.5), a.lerp(b, 0.8)], [0.062, 0.058, 0.06], 12), ball('outfit', 0.062, a), ball('skin', 0.052, b)]
        obs.append(join(n, parts, a))
    # a soft pear-shaped jumper with a small heart
    body = lathe('outfit', [(0, 0.285), (0.12, 0.285), (0.178, 0.31), (0.19, 0.36), (0.178, 0.46), (0.15, 0.56), (0.115, 0.63), (0.07, 0.665), (0, 0.67)], 28, scale=(1, 0.86, 1), angle=70)
    collar = lathe('cream', [(0.075, 0.635), (0.105, 0.64), (0.1, 0.668), (0.07, 0.672)], 24, scale=(1, 0.9, 1), angle=70)
    heart = prism('cream', heart_outline(0.075), 0.02, 0.005, (0, -0.158, 0.47), (math.radians(-6), 0, 0))
    obs.append(join('body', [body, collar, heart], (0, 0, hip)))
    # head
    head = [ball('skin', 1, HEAD, HR, detail=4)]
    for s in (-1, 1):
        head.append(ball('skin', 0.055, HEAD + Vector((s * 0.305, 0.01, -0.04)), (0.6, 1, 1.1)))
    mouth = tube('mouth', [on_face(x, -0.128 + 9.0 * x * x, 0.002) for x in (-0.042, -0.028, -0.014, 0, 0.014, 0.028, 0.042)], 0.0075, 8)
    head.append(mouth)
    head.append(ball('skin', 0.018, on_face(0, -0.055, 0.004)))
    obs.append(join('head', head, NECK))
    cheeks = [ball('blush', 1, on_face(s * 0.185, -0.085, -0.004), (0.045, 0.012, 0.03), (0, 0, s * 0.62)) for s in (-1, 1)]
    obs.append(join('blush', cheeks, NECK))

    # eyes
    def round_eye(s):
        c = on_face(s * 0.115, 0.0, -0.004)
        turn = (0, 0, s * 0.36)
        return [
            ball('eye', 1, c, (0.036, 0.016, 0.05), turn),
            ball('shine', 0.0125, on_face(s * 0.115 - 0.012, 0.022, 0.0125)),
            ball('shine', 0.007, on_face(s * 0.115 + 0.012, -0.018, 0.0115)),
        ]

    def arc_eye(s, up):
        pts = []
        for k in range(9):
            x = -0.045 + k * 0.01125
            z = (1 - (x / 0.045) ** 2) * 0.032 * up
            pts.append(on_face(s * 0.115 + x, z - 0.008 * up, 0.003))
        return [tube('eye', pts, 0.0105, 8)]

    obs.append(join('eyes_round', round_eye(-1) + round_eye(1), NECK))
    obs.append(join('eyes_happy', arc_eye(-1, 1) + arc_eye(1, 1), NECK))
    obs.append(join('eyes_sleepy', arc_eye(-1, -1) + arc_eye(1, -1), NECK))
    obs.append(join('eyes_wink', round_eye(-1) + arc_eye(1, 1), NECK))

    # hair
    obs.append(join('hair_buzz', [hair_shell(fringe(0.25, 0.4, 0.5, 0.0), volume=1.02, lock=0.0, thick=0.02)], NECK))
    short = hair_shell(fringe(0.24, 0.42, 0.56, 0.035, 3.5), volume=1.05, lock=0.02, thick=0.045)
    tuft = [ball('hair', 1, HEAD + Vector((0.05 + 0.03 * k, -0.1 + 0.05 * k, 0.315 - 0.012 * k)), (0.08, 0.13, 0.05), (0.5, 0.2, -0.5)) for k in range(3)]
    obs.append(join('hair_short', [short, *tuft], NECK))
    obs.append(join('hair_bob', [hair_shell(fringe(0.27, 0.68, 0.7, 0.012, 6), volume=1.07, lock=0.012, thick=0.045, flare=0.4)], NECK))
    obs.append(join('hair_long', [hair_shell(fringe(0.25, 0.86, 1.0, 0.03, 2.5), volume=1.06, lock=0.015, thick=0.045, flare=0.25)], NECK))
    obs.append(join('hair_wavy', [hair_shell(fringe(0.25, 0.8, 0.92, 0.035, 2.5), volume=1.08, wave=0.045, lock=0.02, locks=7, thick=0.05, flare=0.5)], NECK))
    bun = [hair_shell(fringe(0.25, 0.44, 0.56, 0.03, 2.5), volume=1.04, lock=0.012, locks=16, thick=0.035), ball('hair', 0.135, HEAD + Vector((0, 0.05, 0.4)), (1, 1, 0.88), rough=0.03)]
    bun.append(lathe('rose', [(0.085, -0.02), (0.11, 0), (0.085, 0.02)], 20, HEAD + Vector((0, 0.045, 0.305)), angle=80))
    obs.append(join('hair_bun', bun, NECK))
    rnd = random.Random(4)
    curls = [hair_shell(fringe(0.22, 0.45, 0.6, 0.0), volume=1.05, lock=0.0, thick=0.04)]
    for k in range(74):
        z = 1 - 2 * (k + 0.5) / 110
        a = k * 2.39996
        d = Vector((math.sin(a) * math.sqrt(1 - z * z), -math.cos(a) * math.sqrt(1 - z * z), z))
        if d.y < -0.35 and d.z < 0.62:
            continue
        if d.y < 0.1 and d.z < 0.05:
            continue
        curls.append(ball('hair', rnd.uniform(0.07, 0.092), HEAD + Vector((d.x * HR.x, d.y * HR.y, d.z * HR.z)) * 1.0 + d * 0.055, detail=2))
    obs.append(join('hair_curly', curls, NECK))

    # accessories
    frames = []
    for s in (-1, 1):
        c = on_face(s * 0.118, -0.002, 0.03)
        ring = [c + Vector((math.cos(a / 20 * math.tau) * 0.075, 0, math.sin(a / 20 * math.tau) * 0.07)) for a in range(21)]
        frames.append(tube('lens', ring, 0.0085, 8))
        frames.append(tube('lens', [c + Vector((s * 0.075, 0, 0.01)), HEAD + Vector((s * 0.31, -0.02, 0.01))], 0.0075, 8))
    frames.append(tube('lens', [on_face(-0.045, 0.012, 0.03), on_face(0, 0.024, 0.028), on_face(0.045, 0.012, 0.03)], 0.0075, 8))
    obs.append(join('acc_glasses', frames, NECK))

    fc = HEAD + Vector((0.235, -0.165, 0.2))
    petals = [ball('petal3', 1, (0.05 * math.cos(a / 5 * math.tau), 0, 0.05 * math.sin(a / 5 * math.tau)), (0.042, 0.02, 0.042), detail=2) for a in range(5)] + [ball('gold', 0.03, (0, -0.014, 0), detail=2)]
    obs.append(join('acc_flower', [place(p, fc, (-0.35, 0.2, 0.95)) for p in petals], NECK))

    cap = [
        lathe('outfit', [(0.355, 0.1), (0.35, 0.18), (0.31, 0.29), (0.21, 0.375), (0.1, 0.405), (0, 0.41)], 32, HEAD, scale=(1, 0.93, 1), angle=80),
        lathe('cream', [(0.33, 0.055), (0.375, 0.06), (0.385, 0.1), (0.375, 0.145), (0.335, 0.15)], 32, HEAD, scale=(1, 0.93, 1), angle=80),
        ball('cream', 0.075, HEAD + Vector((0, 0, 0.44)), rough=0.05, detail=3),
    ]
    obs.append(join('acc_beanie', cap, NECK))
    obs.append(join('acc_earring', [ball('gold', 0.022, HEAD + Vector((s * 0.335, -0.01, -0.105))) for s in (-1, 1)], NECK))
    bc = Vector((-0.2, -0.13, 0.3))
    bow = [ball('rose', 1, (s * 0.075, 0, 0.0), (0.075, 0.035, 0.058), (0, s * 0.3, 0)) for s in (-1, 1)] + [ball('roof', 0.032)]
    obs.append(join('acc_bow', [place(b, HEAD + bc, (-0.4, -0.45, -0.3)) for b in bow], NECK))
    dots = [ball('mouth', 0.0075, on_face(s * 0.185 + dx, -0.07 + dz, 0.003), detail=1) for s in (-1, 1) for dx, dz in ((-0.03, 0.0), (0.0, 0.016), (0.03, -0.004))]
    obs.append(join('acc_freckles', dots, NECK))
    return obs


# ───────────────────────────────── scenery
def cottage():
    obs = [box('stone', (3.3, 2.7, 0.24), (0, 0, 0.08), r=0.08), box('wall', (2.9, 2.3, 1.7), (0, 0, 1.0), r=0.12, seg=3)]
    gable = [(-1.45, 0), (1.45, 0), (0, 1.32)]
    obs.append(prism('wall', gable, 2.24, 0.04, (0, 0, 1.78)))
    slope = math.atan2(1.32, 1.45)
    for s in (-1, 1):
        for k in range(5):
            t = (k + 0.5) / 5 * 1.02
            x, z = s * 1.62 * (1 - t) + s * 0.03, 1.72 + t * 1.5
            obs.append(box('roof' if k % 2 else 'roofDark', (0.52, 2.86, 0.13), (x, 0, z + (0.03 if k % 2 else 0)), (0, s * slope, 0), r=0.06))
    obs.append(tube('roofDark', [(0, -1.46, 3.24), (0, 1.46, 3.24)], 0.1, 12))
    # door
    arch = [(-0.36, 0), (0.36, 0)] + [(0.36 * math.cos(a / 10 * math.pi), 0.86 + 0.36 * math.sin(a / 10 * math.pi)) for a in range(11)]
    big = [(x * 1.22, z * 1.07) for x, z in arch]
    obs += [prism('woodLight', big, 0.16, 0.03, (0, -1.16, 0.2)), prism('door', arch, 0.2, 0.03, (0, -1.18, 0.2)), prism('glow', heart_outline(0.24), 0.05, 0.01, (0, -1.29, 1.05)), ball('gold', 0.045, (0.24, -1.31, 0.72))]
    obs += [box('stone', (0.95, 0.42, 0.16), (0, -1.5, 0.08), r=0.06), prism('rose', heart_outline(0.42), 0.14, 0.03, (0, -1.14, 2.35))]

    def window(loc, rot):
        w = [box('woodLight', (0.66, 0.1, 0.72), (0, 0, 0), r=0.04), box('glow', (0.5, 0.06, 0.56), (0, -0.04, 0), r=0.02), box('woodLight', (0.05, 0.05, 0.58), (0, -0.07, 0), r=0.01), box('woodLight', (0.52, 0.05, 0.05), (0, -0.07, 0), r=0.01)]
        w.append(box('wood', (0.74, 0.2, 0.15), (0, -0.12, -0.45), r=0.04))
        for k in range(5):
            w.append(ball(('petal', 'petal2', 'petal3')[k % 3], 0.075, (-0.27 + k * 0.135, -0.13, -0.33 + 0.02 * (k % 2)), detail=2, rough=0.08))
        return [place(o, loc, rot) for o in w]

    obs += window((-0.95, -1.16, 1.15), (0, 0, 0)) + window((0.95, -1.16, 1.15), (0, 0, 0))
    obs += window((1.46, 0.1, 1.15), (0, 0, math.pi / 2)) + window((-1.46, 0.1, 1.15), (0, 0, -math.pi / 2))
    obs += [box('stoneDark', (0.42, 0.42, 1.0), (0.78, 0.5, 2.95), r=0.06), box('stone', (0.54, 0.54, 0.16), (0.78, 0.5, 3.45), r=0.05)]
    return [join('cottage', obs)]


def crown(slots, seed, n, spread, r, z, squash=0.85):
    rnd = random.Random(seed)
    out = [ball(slots[0], r * 1.25, (0, 0, z), (1, 1, squash), rough=0.05, seed=seed)]
    for k in range(n):
        a = k / n * math.tau + rnd.uniform(-0.2, 0.2)
        rr = r * rnd.uniform(0.72, 1.0)
        out.append(ball(slots[k % len(slots)], rr, (math.cos(a) * spread, math.sin(a) * spread, z + rnd.uniform(-0.28, 0.3) * r), (1, 1, squash), detail=3, rough=0.06, seed=seed + k + 1))
    out.append(ball(slots[0], r * 0.85, (0.1 * r, 0, z + r * 0.95), (1, 1, squash), rough=0.05, seed=seed + 40))
    return out


def tree():
    return [join('tree', [tube('wood', [(0, 0, -0.1), (0.02, 0, 0.5), (0.05, 0.02, 1.2)], [0.19, 0.13, 0.1], 12), *crown(('leaf', 'leafDark'), 3, 5, 0.55, 0.55, 1.75)])]


def love_tree():
    """The couple's own tree: a big blossom tree with a heart carved in the trunk."""
    trunk = tube('wood', [(0, 0, -0.15), (0.03, 0, 0.45), (-0.05, 0, 1.2), (0.05, 0, 2.0)], [0.42, 0.28, 0.23, 0.18], 14)
    obs = [trunk]
    for a, l in ((0.3, 1.0), (2.4, 1.05), (4.4, 0.9)):
        d = Vector((math.cos(a), math.sin(a), 0))
        obs.append(tube('wood', [Vector((0, 0, 1.45)), d * l * 0.55 + Vector((0, 0, 1.95)), d * l + Vector((0, 0, 2.5))], [0.15, 0.11, 0.07], 10))
    obs += crown(('blossom', 'blossomDark', 'blossom'), 9, 7, 1.2, 0.86, 2.95, 0.8)
    obs.append(prism('rose', heart_outline(0.26), 0.06, 0.015, (0, -0.265, 0.95)))
    return [join('love-tree', obs)]


def pine():
    obs = [tube('woodDark', [(0, 0, -0.1), (0, 0, 0.6)], [0.13, 0.1], 10)]
    for k, (r, z, h) in enumerate(((0.72, 0.42, 0.85), (0.58, 0.92, 0.78), (0.42, 1.4, 0.75))):
        obs.append(lathe('pine' if k % 2 else 'pineDark', [(0, z), (r * 0.7, z - 0.02), (r, z + 0.05), (r * 0.9, z + 0.14), (r * 0.4, z + h * 0.66), (0.03, z + h), (0, z + h)], 16, angle=70))
    return [join('pine', obs)]


def bush():
    return [join('bush', [ball('leafDark', 0.36, (0, 0, 0.2), (1, 1, 0.85), rough=0.07, seed=2), ball('leaf', 0.28, (0.27, -0.06, 0.16), (1, 1, 0.85), rough=0.07, seed=3), ball('leaf', 0.25, (-0.27, 0.04, 0.14), (1, 1, 0.9), rough=0.07, seed=5)] + [ball('petal', 0.045, p, detail=2) for p in ((0.1, -0.31, 0.32), (-0.2, -0.2, 0.32), (0.34, -0.26, 0.28), (0.0, 0.1, 0.51))])]


def rock():
    return [join('rock', [ball('stone', 0.34, (0, 0, 0.12), (1.15, 0.9, 0.72), rough=0.13, seed=7), ball('stoneDark', 0.19, (0.36, -0.12, 0.05), (1.1, 1, 0.75), rough=0.13, seed=9)])]


def flower():
    """One flower; the app plants many of them and tints the petals."""
    obs = [tube('leafDark', [(0, 0, 0), (0.01, 0, 0.12), (0, 0, 0.24)], 0.012, 6)]
    for a in range(5):
        t = a / 5 * math.tau
        obs.append(ball('petal3', 1, (0.055 * math.cos(t), 0.055 * math.sin(t), 0.25), (0.046, 0.046, 0.02), detail=1))
    obs.append(ball('gold', 0.032, (0, 0, 0.262), detail=1))
    obs.append(ball('leaf', 1, (0.045, 0, 0.07), (0.05, 0.02, 0.012), (0, -0.5, 0), detail=1))
    return [join('flower', obs)]


def mushroom():
    obs = [lathe('cream', [(0, 0), (0.06, 0), (0.045, 0.1), (0.05, 0.17), (0, 0.17)], 14), lathe('cap', [(0, 0.15), (0.14, 0.14), (0.155, 0.17), (0.12, 0.25), (0.05, 0.295), (0, 0.3)], 18, angle=80)]
    obs += [ball('petal3', 0.022, (0.1 * math.cos(a), 0.1 * math.sin(a), 0.25), (1, 1, 0.6), detail=1) for a in (0.4, 2.2, 4.3)]
    return [join('mushroom', obs)]


def campfire():
    obs = [ball('stone' if k % 2 else 'stoneDark', 0.15, (0.5 * math.cos(k / 9 * math.tau), 0.5 * math.sin(k / 9 * math.tau), 0.06), (1, 1, 0.8), rough=0.12, seed=k, detail=2) for k in range(9)]
    for a in (0.2, 1.25, 2.3):
        d = Vector((math.cos(a), math.sin(a), 0)) * 0.36
        obs.append(tube('woodDark', [d + Vector((0, 0, 0.08)), -d + Vector((0, 0, 0.2))], 0.065, 10))
    fire = [lathe('flame', [(0, 0), (0.17, 0.06), (0.2, 0.18), (0.12, 0.42), (0.04, 0.62), (0, 0.7)], 14, (0, 0, 0.16), angle=80), lathe('flameCore', [(0, 0), (0.2, 0.05), (0.215, 0.12), (0.1, 0.2), (0, 0.24)], 12, (0, 0, 0.12), angle=80)]
    fire += [lathe('flame', [(0, 0), (0.09, 0.04), (0.1, 0.12), (0.03, 0.34), (0, 0.38)], 10, (x, y, 0.18), angle=80) for x, y in ((0.17, -0.05), (-0.14, 0.1), (-0.05, -0.17))]
    return [join('campfire', obs), join('flames', fire, (0, 0, 0.14))]


def log_seat():
    obs = [tube('wood', [(-0.75, 0, 0.17), (0.75, 0, 0.17)], 0.19, 16), tube('woodLight', [(-0.762, 0, 0.17), (0.762, 0, 0.17)], 0.155, 16)]
    return [join('log', obs)]


def lantern():
    obs = [tube('metal', [(0, 0, 0), (0, 0, 1.7), (0.05, 0, 1.92), (0.2, 0, 2.02), (0.36, 0, 1.96)], [0.045, 0.035, 0.032, 0.03, 0.026], 10), lathe('metal', [(0, 0), (0.15, 0), (0.12, 0.06), (0.05, 0.12), (0, 0.12)], 16)]
    obs += [lathe('metal', [(0, 1.93), (0.05, 1.92), (0.14, 1.84), (0, 1.84)], 16, (0.36, 0, 0)), lathe('metal', [(0, 1.54), (0.1, 1.54), (0.1, 1.58), (0, 1.58)], 16, (0.36, 0, 0))]
    obs.append(lathe('glow', [(0, 1.57), (0.08, 1.58), (0.118, 1.69), (0.1, 1.82), (0, 1.85)], 16, (0.36, 0, 0), angle=80))
    return [join('lantern', obs)]


def mailbox():
    obs = [box('wood', (0.12, 0.12, 0.8), (0, 0, 0.4), r=0.03)]
    arch = [(-0.2, 0), (0.2, 0)] + [(0.2 * math.cos(a / 10 * math.pi), 0.16 + 0.2 * math.sin(a / 10 * math.pi)) for a in range(11)]
    obs += [prism('rose', arch, 0.56, 0.03, (0, 0, 0.78)), prism('cream', [(x * 0.82, z * 0.86 + 0.02) for x, z in arch], 0.6, 0.02, (0, 0, 0.78)), prism('rose', heart_outline(0.17), 0.05, 0.01, (0, -0.31, 0.95))]
    obs += [box('gold', (0.03, 0.05, 0.3), (0.225, 0.08, 1.05), r=0.01), box('gold', (0.03, 0.14, 0.1), (0.225, 0.03, 1.17), r=0.01)]
    return [join('mailbox', obs)]


def easel():
    """A framed picture on a stand. The app lays the photo at z = 1.02, 0.74 m wide and high, leaning like the frame."""
    lean = math.radians(-8)
    frame = [box('woodLight', (0.98, 0.07, 0.13), (0, 0, s * 0.425), r=0.03) for s in (-1, 1)] + [box('woodLight', (0.13, 0.07, 0.98), (s * 0.425, 0, 0), r=0.03) for s in (-1, 1)]
    frame += [box('cream', (0.84, 0.03, 0.84), (0, 0.01, 0), r=0.005), prism('rose', heart_outline(0.2), 0.07, 0.015, (0, -0.02, 0.52))]
    obs = [place(o, (0, 0, 1.02), (lean, 0, 0)) for o in frame]
    obs += [tube('wood', [(s * 0.42, -0.02, 0), (s * 0.3, 0.2, 1.5)], 0.035, 8) for s in (-1, 1)] + [tube('wood', [(0, 0.75, 0), (0, 0.2, 1.42)], 0.035, 8), box('wood', (0.95, 0.14, 0.05), (0, -0.05, 0.5), r=0.015)]
    return [join('easel', obs)]


def swing():
    obs = []
    for s in (-1, 1):
        obs += [tube('wood', [(s * 1.12, -0.5, 0), (s * 0.95, 0, 2.15)], 0.06, 10), tube('wood', [(s * 1.12, 0.5, 0), (s * 0.95, 0, 2.15)], 0.06, 10)]
    obs.append(tube('wood', [(-1.15, 0, 2.1), (1.15, 0, 2.1)], 0.07, 12))
    obs += [ball(('blossom', 'leaf', 'petal3')[k % 3], 0.085, (-1.05 + k * 0.175, -0.03 + 0.05 * (k % 2), 2.16), rough=0.08, detail=2, seed=k) for k in range(13)]
    seat = [box('woodLight', (1.35, 0.42, 0.07), (0, 0, 0.48), r=0.03), box('woodLight', (1.35, 0.06, 0.36), (0, 0.22, 0.72), (math.radians(-10), 0, 0), r=0.03)]
    seat += [tube('cream', [(s * 0.62, y, 0.5), (s * 0.62, 0, 2.1)], 0.016, 6) for s in (-1, 1) for y in (-0.16, 0.18)]
    return [join('swing-frame', obs), join('swing-seat', seat, (0, 0, 2.1))]


def gift():
    base = [box('lavender', (0.5, 0.5, 0.36), (0, 0, 0.18), r=0.04), box('rose', (0.12, 0.515, 0.365), (0, 0, 0.181), r=0.02), box('rose', (0.515, 0.12, 0.365), (0, 0, 0.181), r=0.02)]
    lid = [box('lavender', (0.56, 0.56, 0.13), (0, 0, 0.4), r=0.04), box('rose', (0.13, 0.575, 0.135), (0, 0, 0.4), r=0.02), box('rose', (0.575, 0.13, 0.135), (0, 0, 0.4), r=0.02)]
    lid += [ball('rose', 1, (s * 0.12, 0, 0.55), (0.13, 0.06, 0.09), (0, -s * 0.5, 0)) for s in (-1, 1)] + [ball('roof', 0.05, (0, 0, 0.5))]
    return [join('gift', base), join('gift-lid', lid, (0, 0.27, 0.36))]


def star():
    ob = prism('gold', star_outline(0.42, 0.56), 0.16, 0.0, puff=0.1)
    ob = modify(ob, 'BEVEL', width=0.05, segments=3, limit_method='ANGLE', angle_limit=math.radians(25))
    return [join('star', [smooth(ob, 60)])]


def big_heart():
    # A ball pushed up on both sides of its middle: round from every angle.
    ob = ball('rose', 0.42, detail=4)
    for v in ob.data.vertices:
        x, y, z = v.co
        v.co = (x * 1.08, y * 0.62, z * 0.98 + abs(x) * 0.78 - 0.08)
    return [join('heart', [smooth(ob, 70)])]


def cloud():
    return [join('cloud', [ball('cloud', r, (x, y, z), (1, 1, 0.8), rough=0.03, seed=k, detail=3) for k, (x, y, z, r) in enumerate(((0, 0, 0, 0.8), (0.85, 0.1, -0.12, 0.6), (-0.85, 0, -0.14, 0.62), (0.35, -0.2, 0.32, 0.55), (-0.38, 0.15, 0.26, 0.5), (1.4, 0, -0.26, 0.38), (-1.42, 0.05, -0.27, 0.4)))])]


def balloon():
    """A hot-air balloon drifting around the island."""
    bm_parts = []
    prof = [(0.32, 0.0), (0.5, 0.25), (0.95, 0.9), (1.2, 1.55), (1.22, 2.05), (1.0, 2.6), (0.6, 2.95), (0.0, 3.08)]
    for g in range(12):
        slot = ('petal', 'cream', 'lavender', 'peach')[g % 4]
        bm = bmesh.new()
        n = 5
        grid = []
        for r, z in prof:
            row = []
            for i in range(n):
                f = i / (n - 1)
                a = (g + f) / 12 * math.tau
                rr = r * (1 + 0.05 * math.sin(f * math.pi))
                row.append(bm.verts.new((rr * math.cos(a), rr * math.sin(a), z + 1.3)))
            grid.append(row)
        for a, b in zip(grid, grid[1:]):
            for i in range(n - 1):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-4)
        bm_parts.append(from_bm(slot, bm, 80))
    bm_parts += [box('woodLight', (0.62, 0.62, 0.5), (0, 0, 0.25), r=0.08), lathe('wood', [(0.3, 0.46), (0.38, 0.48), (0.38, 0.54), (0.3, 0.56)], 20)]
    bm_parts += [tube('wood', [(x * 0.27, y * 0.27, 0.5), (x * 0.24, y * 0.24, 1.35)], 0.014, 6) for x in (-1, 1) for y in (-1, 1)]
    bm_parts.append(prism('rose', heart_outline(0.8), 0.1, 0.03, (0, -1.2, 3.1)))
    return [join('balloon', bm_parts)]


MODELS = {
    'character': character, 'cottage': cottage, 'tree': tree, 'love-tree': love_tree, 'pine': pine, 'bush': bush, 'rock': rock, 'flower': flower, 'mushroom': mushroom,
    'campfire': campfire, 'log': log_seat, 'lantern': lantern, 'mailbox': mailbox, 'easel': easel, 'swing': swing, 'gift': gift, 'star': star, 'heart': big_heart, 'cloud': cloud, 'balloon': balloon,
}


# ───────────────────────────────── output
def export(name, obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_texcoords=False, export_normals=True, export_tangents=False,
        export_materials='EXPORT', export_attributes=False, export_cameras=False, export_lights=False, export_animations=False, export_skins=False,
        export_morph=False, export_extras=False, export_yup=True,
    )
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs)
    print(f'MODEL {name} tris={tris} bytes={os.path.getsize(path)}')


def shoot(name, obs, show=None, tag='', turn=0.5):
    """A quick studio picture, to check a model by eye."""
    sc = bpy.context.scene
    for o in obs:
        o.hide_render = bool(show) and o.name not in show
    vis = [o for o in obs if not o.hide_render]
    pts = [o.matrix_world @ Vector(c) for o in vis for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    mid, r = (lo + hi) / 2, (hi - lo).length / 2
    cam = bpy.data.objects.get('cam')
    if not cam:
        cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam')))
        cam.data.lens = 60
        for rot, e in (((0.75, 0.15, -0.6), 3.2), ((0.9, 0, 1.2), 1.0)):
            l = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')))
            l.rotation_euler, l.data.energy, l.data.angle = rot, e, 0.2
        w = bpy.data.worlds.new('w')
        sc.world = w
        if w.node_tree is None:
            w.use_nodes = True
        for n in w.node_tree.nodes:
            if n.type == 'BACKGROUND':
                n.inputs[0].default_value = (0.75, 0.68, 0.9, 1)
                n.inputs[1].default_value = 0.7
        sc.camera = cam
        sc.view_settings.view_transform = 'Standard'
        sc.render.resolution_x = sc.render.resolution_y = 360
    d = Vector((math.sin(turn), -math.cos(turn), 0.38)).normalized()
    cam.location = mid + d * r * 3.9
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(PREVIEW, f'{name}{tag}.png')
    bpy.ops.render.render(write_still=True)


os.makedirs(OUT, exist_ok=True)
for name, build in MODELS.items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    obs = build()
    bpy.context.view_layer.update()
    export(name, obs)
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        if name == 'character':
            base = {'leg_l', 'leg_r', 'arm_l', 'arm_r', 'body', 'head', 'blush'}
            for hair, eyes, acc in (('short', 'round', 'glasses'), ('long', 'happy', 'flower'), ('bob', 'round', 'bow'), ('curly', 'happy', 'freckles'), ('bun', 'sleepy', 'earring'), ('wavy', 'wink', None), ('buzz', 'round', None), ('long', 'round', 'beanie')):
                shoot(name, obs, base | {f'hair_{hair}', f'eyes_{eyes}'} | ({f'acc_{acc}'} if acc else set()), f'-{hair}-{acc}', 0.45)
        else:
            shoot(name, obs)
