"""
Sculpted models for the Dream House (furniture, plants, pets), built in
Blender from code and exported as GLB into assets/models.

  blender -b --factory-startup -P tools/blender/models.py -- assets/models [name ...]

Conventions read by src/features/house/scene/models.ts:
- metres, floor at z = 0, centred on x/y, the front faces -Y (the glTF
  exporter turns that into +z, the front of a catalog piece);
- every material is named after a catalog slot (fabric, legs, leaves...): the
  app paints it with the material chosen in the house, and projects UVs itself;
- pets: the objects body, head and tail keep their origin at the joint, so the
  app can turn the head and wag the tail.
"""

import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS else 'assets/models')
ONLY = set(ARGS[1:])
UP = Vector((0, 0, 1))


# ───────────────────────────────── scene helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(slot):
    return bpy.data.materials.get(slot) or bpy.data.materials.new(slot)


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mesh_object(name, slot, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    me.materials.append(material(slot))
    return link(bpy.data.objects.new(name, me))


def bm_object(name, slot, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material(slot))
    return link(bpy.data.objects.new(name, me))


def bake(ob):
    """Applies modifiers (and turns curves and metaballs into meshes); returns the mesh object."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    if ob.type == 'MESH':
        ob.modifiers.clear()
        old = ob.data
        ob.data = me
        bpy.data.meshes.remove(old)
        return ob
    new = link(bpy.data.objects.new(ob.name + '_m', me))
    new.matrix_world = ob.matrix_world
    bpy.data.objects.remove(ob)
    return new


def modify(ob, kind, **kw):
    md = ob.modifiers.new(kind.lower(), kind)
    for k, v in kw.items():
        setattr(md, k, v)
    return md


def smooth(ob, angle=40):
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.use_auto_smooth = True
    ob.data.auto_smooth_angle = math.radians(angle)
    return ob


def decimate(ob, ratio):
    modify(ob, 'DECIMATE', ratio=ratio)
    return bake(ob)


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    ob.data.transform(Matrix.LocRotScale(Vector(loc), Euler(rot).to_quaternion(), Vector(scale)))
    return ob


def tris(obs):
    return sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in obs)


def export(name, obs, pivots=False):
    """Centres the model on x/y with its lowest point on the floor, then writes name.glb."""
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in obs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w))
            hi = Vector(map(max, hi, w))
    shift = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in obs:
        if pivots:
            o.location += shift
        else:
            o.data.transform(Matrix.Translation(shift))
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    path = os.path.join(OUT, name + '.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_tangents=False,
        export_materials='EXPORT',
        export_colors=False,
        export_attributes=False,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_extras=False,
        export_yup=True,
    )
    size = hi - lo
    # glTF is y-up: width, height, depth.
    print(f'MODEL {name} size=[{size.x:.3f}, {size.z:.3f}, {size.y:.3f}] tris={tris(obs)} bytes={os.path.getsize(path)}')


# ───────────────────────────────── shape builders
def soft_box(name, slot, size, loc=(0, 0, 0), rot=(0, 0, 0), radius=0.04, level=2, cuts=(0, 0, 0), puff=0.0, puff_axis=2):
    """A rounded block; puff bulges the middle of two opposite faces like a filled cushion."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    r = min(radius, min(size) / 2 - 0.002)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, offset_type='OFFSET', segments=2, profile=0.5, affect='EDGES')
    for axis, n in enumerate(cuts):
        for k in range(1, n + 1):
            co = [0.0, 0.0, 0.0]
            co[axis] = (-0.5 + k / (n + 1)) * size[axis]
            no = [0.0, 0.0, 0.0]
            no[axis] = 1.0
            bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no)
    ob = bm_object(name, slot, bm)
    if level:
        modify(ob, 'SUBSURF', levels=level, render_levels=level)
        ob = bake(ob)
    if puff:
        half = [s / 2 for s in size]
        others = [a for a in range(3) if a != puff_axis]
        for v in ob.data.vertices:
            f = 1.0
            for a in others:
                n = min(1.0, abs(v.co[a]) / half[a])
                f *= max(0.0, 1.0 - n * n)
            v.co[puff_axis] *= 1.0 + puff * f
    place(ob, loc, rot)
    return smooth(ob)


def curve_tube(name, slot, points, radius, radii=None, res=3, closed=False, poly=False):
    cu = bpy.data.curves.new(name, 'CURVE')
    cu.dimensions = '3D'
    cu.resolution_u = 10
    cu.bevel_mode = 'ROUND'
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    if poly:
        sp = cu.splines.new('POLY')
        sp.points.add(len(points) - 1)
        for i, (p, co) in enumerate(zip(sp.points, points)):
            p.co = (*co, 1.0)
            p.radius = radii[i] if radii else 1.0
    else:
        sp = cu.splines.new('BEZIER')
        sp.bezier_points.add(len(points) - 1)
        for i, (bp, co) in enumerate(zip(sp.bezier_points, points)):
            bp.co = co
            bp.handle_left_type = bp.handle_right_type = 'AUTO'
            bp.radius = radii[i] if radii else 1.0
    sp.use_cyclic_u = closed
    cu.materials.append(material(slot))
    ob = link(bpy.data.objects.new(name, cu))
    return smooth(bake(ob), 60)


def lathe(name, slot, profile, steps=40):
    """Spins an (r, z) profile around the vertical axis (pots, bases, shades)."""
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, z)) for r, z in profile]
    for a, b in zip(vs, vs[1:]):
        bm.edges.new((a, b))
    bmesh.ops.spin(bm, geom=list(bm.verts) + list(bm.edges), cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    return smooth(bm_object(name, slot, bm), 50)


def sweep(name, slot, path, radii, seg=10, caps=True):
    """A tube of varying radius along a polyline (trunks, stems)."""
    verts, faces = [], []
    n = len(path)
    prev = None
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        side = (t.cross(UP) if abs(t.dot(UP)) < 0.99 else t.cross(Vector((1, 0, 0)))).normalized()
        if prev is not None and side.dot(prev) < 0:
            side = -side
        prev = side
        up = side.cross(t).normalized()
        for k in range(seg):
            a = k / seg * math.tau
            verts.append(p + (side * math.cos(a) + up * math.sin(a)) * radii[i])
    for i in range(n - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    if caps:
        verts.append(path[0])
        verts.append(path[-1])
        c0, c1 = len(verts) - 2, len(verts) - 1
        for k in range(seg):
            faces.append((c0, (k + 1) % seg, k))
            faces.append((c1, (n - 1) * seg + k, (n - 1) * seg + (k + 1) % seg))
    ob = mesh_object(name, slot, verts, faces)
    return smooth(ob, 70)


def two_sided(verts, faces, normals_offset=0.0006):
    """Thin sheets (leaves) get a back face so they show from both sides with ordinary materials."""
    n = len(verts)
    out_v = list(verts)
    out_f = list(faces)
    for f in faces:
        out_f.append(tuple(i + n for i in reversed(f)))
    out_v += [Vector(v) for v in verts]
    # Nudge the back copy below the front along each face's normal.
    me = bpy.data.meshes.new('tmp')
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    for v in me.vertices:
        out_v[n + v.index] = Vector(verts[v.index]) - v.normal * normals_offset
    bpy.data.meshes.remove(me)
    return out_v, out_f


def blob(name, slot, elements, resolution):
    """Organic shapes (pets) from metaballs: (type, centre, radius, size xyz, rotation)."""
    mb = bpy.data.metaballs.new(name)
    mb.resolution = resolution
    mb.render_resolution = resolution
    mb.threshold = 0.6
    for e in elements:
        el = mb.elements.new(type=e.get('type', 'BALL'))
        el.co = e['co']
        el.radius = e['r']
        el.stiffness = e.get('stiff', 2.0)
        if 'size' in e:
            el.size_x, el.size_y, el.size_z = e['size']
        if 'rot' in e:
            el.rotation = Euler(e['rot']).to_quaternion()
    mb.materials.append(material(slot))
    ob = link(bpy.data.objects.new(name, mb))
    return smooth(bake(ob), 80)


def drape(name, slot, width, top, drop, depth, thick=0.02, r=0.05, flare=0.02, folds=0.0, seed=1):
    """A sheet laid over a block and hanging down both sides (duvets, throws); folds ripple the hanging edges."""
    rnd = random.Random(seed)
    hw = width / 2
    sec = []
    for k in range(7):
        t = k / 6
        sec.append((-hw - flare * (1 - t), top - drop + (drop - r) * t, 1 - t))
    for k in range(1, 7):
        a = math.pi - k / 6 * math.pi / 2
        sec.append((-hw + r + r * math.cos(a), top - r + r * math.sin(a), 0.0))
    half = max(2, int((hw - r) / 0.035))
    for k in range(1, half + 1):
        sec.append((-hw + r + (hw - r) * k / half, top, 0.0))
    # Mirror the left half (which ends on the centre line) to the right.
    sec += [(-x, z, f) for x, z, f in reversed(sec) if x < -1e-9]
    ny = max(6, int(depth / 0.05))
    phase = [rnd.uniform(0, math.tau) for _ in range(4)]
    verts, faces = [], []
    for j in range(ny + 1):
        y = -depth / 2 + depth * j / ny
        for x, z, f in sec:
            ripple = folds * f * (math.sin(y * 31 + phase[0]) + 0.6 * math.sin(y * 57 + phase[1]))
            swell = folds * 0.4 * (1 - f) * math.sin(y * 9 + phase[2]) * math.sin(x * 7 + phase[3])
            verts.append(Vector((x + math.copysign(ripple, x), y, z + swell)))
    m = len(sec)
    for j in range(ny):
        for i in range(m - 1):
            a = j * m + i
            faces.append((a, a + 1, a + m + 1, a + m))
    ob = mesh_object(name, slot, verts, faces)
    modify(ob, 'SOLIDIFY', thickness=thick, offset=0.0)
    return smooth(bake(ob), 60)


def join(name, obs):
    """Merges objects (keeping their materials) into one object."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


def set_origin(ob, point):
    """Moves an object's origin to a joint without moving its geometry."""
    p = Vector(point)
    ob.data.transform(Matrix.Translation(-p))
    ob.location = p


# ───────────────────────────────── furniture
def sofa_modular():
    W, D = 2.9, 1.05
    obs = [
        soft_box('plinth', 'legs', (W - 0.16, D - 0.18, 0.06), (0, 0.02, 0.03), radius=0.01, level=0),
        soft_box('base', 'fabric', (W, D, 0.2), (0, 0, 0.16), radius=0.05, level=1),
    ]
    for s in (-1, 1):
        obs.append(soft_box(f'arm{s}', 'fabric', (0.26, D, 0.56), (s * (W / 2 - 0.13), 0, 0.34), radius=0.08, level=2, puff=0.08, puff_axis=0))
    inner = W - 0.52
    n = 3
    cw = inner / n
    for i in range(n):
        x = -inner / 2 + cw * (i + 0.5)
        obs.append(soft_box(f'seat{i}', 'fabric', (cw - 0.012, D - 0.3, 0.2), (x, -0.13, 0.36), radius=0.08, level=2, puff=0.16))
        obs.append(soft_box(f'back{i}', 'fabric', (cw - 0.012, 0.27, 0.5), (x, D / 2 - 0.17, 0.55), (math.radians(-11), 0, 0), radius=0.1, level=2, puff=0.14, puff_axis=1))
    for s in (-1, 1):
        obs.append(soft_box(f'pillow{s}', 'pillow', (0.46, 0.14, 0.46), (s * (inner / 2 - 0.3), 0.16, 0.66), (math.radians(-16), s * math.radians(8), s * math.radians(-12)), radius=0.06, level=2, puff=0.35, puff_axis=1))
    export('sofa-modular', [decimate(o, 0.55) if len(o.data.polygons) > 1200 else o for o in obs])


def sofa_curved():
    L = 2.6
    pivot = link(bpy.data.objects.new('pivot', None))
    parts = [
        soft_box('plinth', 'legs', (L - 0.3, 0.62, 0.05), (0, 0.06, 0.025), radius=0.01, level=0, cuts=(24, 0, 0)),
        soft_box('base', 'fabric', (L, 0.9, 0.22), (0, 0.04, 0.16), radius=0.07, level=1, cuts=(30, 0, 0)),
        soft_box('seat', 'fabric', (L - 0.04, 0.66, 0.18), (0, -0.07, 0.355), radius=0.09, level=2, cuts=(30, 0, 0), puff=0.14),
        soft_box('back', 'fabric', (L + 0.06, 0.3, 0.5), (0, 0.36, 0.6), (math.radians(-9), 0, 0), radius=0.13, level=2, cuts=(30, 0, 0), puff=0.12, puff_axis=1),
    ]
    obs = []
    for o in parts:
        # Bend around a vertical axis so the seat curves around whoever sits in front of it.
        modify(o, 'SIMPLE_DEFORM', deform_method='BEND', deform_axis='Z', angle=math.radians(-78), origin=pivot)
        obs.append(bake(o))
    bpy.data.objects.remove(pivot)
    mid = [v.co.y for v in obs[1].data.vertices if abs(v.co.x) < 0.1]
    end = [v.co.y for v in obs[1].data.vertices if abs(v.co.x) > 1.0]
    assert min(end) < min(mid), 'the curve must open towards the front'
    export('sofa-curved', [decimate(o, 0.6) if len(o.data.polygons) > 1500 else o for o in obs])


def lounge_chair():
    obs = []
    for s in (-1, 1):
        x = s * 0.33
        obs.append(curve_tube(f'side{s}', 'legs', [(x, -0.38, 0.0), (x, -0.36, 0.5), (x, -0.3, 0.6), (x, 0.12, 0.6), (x, 0.3, 0.52), (x, 0.36, 0.0)], 0.022, res=2))
        obs.append(curve_tube(f'post{s}', 'legs', [(x, 0.26, 0.34), (x, 0.36, 0.62), (x, 0.44, 0.84)], 0.02, res=2))
    obs.append(curve_tube('rail-front', 'legs', [(-0.33, -0.33, 0.3), (0.33, -0.33, 0.3)], 0.02, res=2, poly=True))
    obs.append(curve_tube('rail-back', 'legs', [(-0.33, 0.3, 0.3), (0.33, 0.3, 0.3)], 0.02, res=2, poly=True))
    obs.append(curve_tube('rail-top', 'legs', [(-0.33, 0.44, 0.83), (0.33, 0.44, 0.83)], 0.02, res=2, poly=True))
    obs.append(soft_box('seat', 'fabric', (0.6, 0.64, 0.15), (0, -0.04, 0.38), (math.radians(-5), 0, 0), radius=0.06, level=2, puff=0.22))
    obs.append(soft_box('back', 'fabric', (0.6, 0.15, 0.5), (0, 0.32, 0.64), (math.radians(-20), 0, 0), radius=0.06, level=2, puff=0.22, puff_axis=1))
    for s in (-1, 1):
        obs.append(soft_box(f'pad{s}', 'fabric', (0.075, 0.46, 0.03), (s * 0.33, -0.08, 0.63), radius=0.012, level=1))
    export('lounge-chair', obs)


def lamp_arc():
    obs = [soft_box('base', 'base', (0.3, 0.3, 0.34), (-0.72, 0, 0.17), radius=0.025, level=1)]
    obs.append(curve_tube('arm', 'arm', [(-0.72, 0, 0.34), (-0.66, 0, 1.55), (-0.25, 0, 2.08), (0.45, 0, 2.02), (0.78, 0, 1.78)], 0.013, res=2))
    shade = lathe('shade', 'shade', [(0.0, 0.2), (0.06, 0.195), (0.13, 0.165), (0.18, 0.11), (0.205, 0.04), (0.21, 0.0), (0.2, 0.0), (0.195, 0.04), (0.17, 0.105), (0.12, 0.155), (0.055, 0.185), (0.0, 0.19)], 48)
    place(shade, (0.8, 0, 1.56))
    obs.append(shade)
    bulb = lathe('bulb', 'bulb', [(0.0, -0.06), (0.04, -0.045), (0.055, 0.0), (0.04, 0.045), (0.0, 0.06)], 24)
    place(bulb, (0.8, 0, 1.64))
    obs.append(bulb)
    export('lamp-arc', obs)


def bend(ob, angle, centre):
    """Curves a part around a vertical axis through centre; a negative angle brings its ends forward."""
    pivot = link(bpy.data.objects.new('pivot', None))
    pivot.location = centre
    modify(ob, 'SIMPLE_DEFORM', deform_method='BEND', deform_axis='Z', angle=math.radians(angle), origin=pivot)
    ob = bake(ob)
    bpy.data.objects.remove(pivot)
    return ob


def bed():
    W, D, H = 1.6, 2.1, 1.05
    B = W - 0.08
    obs = [
        soft_box('plinth', 'frame', (B - 0.3, D - 0.5, 0.1), (0, -0.05, 0.05), radius=0.01, level=0),
        soft_box('base', 'frame', (B, D - 0.1, 0.2), (0, -0.05, 0.2), radius=0.02, level=1),
        soft_box('mattress', 'mattress', (B - 0.06, D - 0.22, 0.22), (0, -0.08, 0.41), radius=0.06, level=2, puff=0.05),
    ]
    duvet = drape('duvet', 'bedding', B - 0.02, 0.545, 0.27, D - 0.66, thick=0.035, r=0.07, flare=0.025, folds=0.012, seed=3)
    place(duvet, (0, -0.08 - 0.22, 0))
    obs.append(duvet)
    obs.append(soft_box('turn', 'bedding', (B + 0.0, 0.26, 0.06), (0, 0.38, 0.56), radius=0.028, level=2, puff=0.25))
    # Channel-tufted headboard on a wooden back.
    n = 7
    cw = (B + 0.04) / n
    for i in range(n):
        x = -(B + 0.04) / 2 + cw * (i + 0.5)
        obs.append(soft_box(f'channel{i}', 'headboard', (cw - 0.008, 0.11, H - 0.13), (x, D / 2 - 0.08, 0.13 + (H - 0.13) / 2), radius=0.05, level=2, puff=0.12, puff_axis=1))
    obs.append(soft_box('back', 'frame', (B + 0.08, 0.04, H - 0.1), (0, D / 2 - 0.02, 0.1 + (H - 0.1) / 2), radius=0.012, level=1))
    for sx in (-1, 1):
        x = sx * B / 4
        obs.append(soft_box(f'euro{sx}', 'pillow', (B / 2 - 0.08, 0.15, 0.5), (x, D / 2 - 0.24, 0.76), (math.radians(-14), 0, 0), radius=0.07, level=2, puff=0.3, puff_axis=1))
        obs.append(soft_box(f'pillow{sx}', 'pillow', (B / 2 - 0.14, 0.4, 0.14), (x, D / 2 - 0.5, 0.63), (math.radians(24), 0, sx * math.radians(-4)), radius=0.06, level=2, puff=0.35))
    obs.append(soft_box('cushion', 'throw', (0.42, 0.13, 0.3), (0, D / 2 - 0.66, 0.69), (math.radians(-18), 0, 0), radius=0.05, level=2, puff=0.4, puff_axis=1))
    throw = drape('throw', 'throw', B + 0.04, 0.6, 0.21, 0.46, thick=0.016, r=0.05, flare=0.02, folds=0.01, seed=7)
    place(throw, (0, -D / 2 + 0.36, 0))
    obs.append(throw)
    # Drapes are already light; decimating a thin sheet lets its two sides cross.
    export('bed', [decimate(o, 0.35) if len(o.data.polygons) > 500 and o.name not in ('duvet', 'throw') else o for o in obs])


def dining_chair():
    obs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            obs.append(sweep(f'leg{sx}{sy}', 'frame', [Vector((sx * 0.2, sy * 0.21, 0)), Vector((sx * 0.18, sy * 0.18, 0.43))], [0.013, 0.019], seg=12))
    obs.append(soft_box('apron', 'frame', (0.42, 0.42, 0.05), (0, 0, 0.42), radius=0.012, level=1))
    obs.append(soft_box('seat', 'seat', (0.46, 0.46, 0.075), (0, -0.01, 0.48), radius=0.03, level=2, puff=0.12))
    for s in (-1, 1):
        obs.append(sweep(f'post{s}', 'frame', [Vector((s * 0.16, 0.19, 0.44)), Vector((s * 0.16, 0.215, 0.6))], [0.012, 0.012], seg=10))
    back = soft_box('back', 'seat', (0.46, 0.06, 0.3), (0, 0.22, 0.68), (math.radians(-10), 0, 0), radius=0.028, level=2, cuts=(8, 0, 0), puff=0.1, puff_axis=1)
    back = bend(back, -70, (0, 0.22, 0))
    ends = [v.co.y for v in back.data.vertices if abs(v.co.x) > 0.18]
    assert min(ends) < 0.2, 'the back must curve around the sitter'
    obs.append(back)
    export('dining-chair', obs)


def bar_stool():
    seat = lathe('seat', 'seat', [(0.0, 0.0), (0.15, 0.0), (0.182, 0.01), (0.197, 0.034), (0.195, 0.058), (0.178, 0.074), (0.11, 0.085), (0.0, 0.088)], 48)
    place(seat, (0, 0, 0.665))
    plate = lathe('plate', 'frame', [(0.0, 0.0), (0.12, 0.0), (0.125, 0.006), (0.12, 0.012), (0.0, 0.012)], 32)
    place(plate, (0, 0, 0.653))
    obs = [seat, plate]
    lo, hi, z_ring = 0.255, 0.11, 0.25
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        d = Vector((math.cos(a), math.sin(a), 0))
        obs.append(sweep(f'leg{k}', 'frame', [d * lo, d * hi + Vector((0, 0, 0.655))], [0.0095, 0.0095], seg=10))
    r_ring = lo + (hi - lo) * z_ring / 0.655
    pts = [(r_ring * math.cos(t * math.tau / 24), r_ring * math.sin(t * math.tau / 24), z_ring) for t in range(24)]
    obs.append(curve_tube('ring', 'frame', pts, 0.008, res=2, closed=True))
    export('bar-stool', obs)


def sun_lounger():
    L, W = 1.95, 0.7
    a = math.radians(42)
    hinge = Vector((0, 0.28, 0.34))
    up = Vector((0, math.cos(a), math.sin(a)))
    obs = []
    for s in (-1, 1):
        obs.append(soft_box(f'rail{s}', 'frame', (0.05, L, 0.08), (s * (W / 2 - 0.025), 0, 0.29), radius=0.008, level=1))
        for y in (-L / 2 + 0.06, L / 2 - 0.06):
            obs.append(soft_box(f'leg{s}{y:.1f}', 'frame', (0.05, 0.06, 0.26), (s * (W / 2 - 0.025), y, 0.13), radius=0.006, level=1))
    obs.append(soft_box('cross', 'frame', (W - 0.05, 0.05, 0.05), (0, -L / 2 + 0.06, 0.2), radius=0.006, level=1))
    y = -L / 2 + 0.08
    while y < hinge.y - 0.04:
        obs.append(soft_box(f'slat{y:.2f}', 'frame', (W - 0.1, 0.07, 0.018), (0, y, 0.33), radius=0.005, level=0))
        y += 0.095
    for k in range(7):
        c = hinge + up * (0.05 + k * 0.095)
        obs.append(soft_box(f'bslat{k}', 'frame', (W - 0.1, 0.07, 0.018), tuple(c), (a, 0, 0), radius=0.005, level=0))
    for s in (-1, 1):
        top = hinge + up * 0.66
        obs.append(soft_box(f'brail{s}', 'frame', (0.04, 0.68, 0.05), tuple(hinge + up * 0.33 + Vector((s * (W / 2 - 0.07), 0, -0.03))), (a, 0, 0), radius=0.006, level=1))
        obs.append(sweep(f'prop{s}', 'frame', [Vector((s * (W / 2 - 0.07), hinge.y + 0.36, 0.32)), Vector((s * (W / 2 - 0.07), top.y - 0.1, top.z - 0.12))], [0.012, 0.012], seg=8))
    flat = hinge.y + L / 2 - 0.08
    obs.append(soft_box('cushion', 'cushion', (W - 0.08, flat, 0.07), (0, -L / 2 + 0.06 + flat / 2, 0.375), radius=0.03, level=2, cuts=(0, 6, 0), puff=0.15))
    obs.append(soft_box('bcushion', 'cushion', (W - 0.08, 0.66, 0.07), tuple(hinge + up * 0.36 + Vector((0, -0.03, 0.04))), (a, 0, 0), radius=0.03, level=2, puff=0.15))
    head = curve_tube('roll', 'cushion', [(-(W - 0.16) / 2, 0, 0), (0, 0, 0.004), ((W - 0.16) / 2, 0, 0)], 0.065, res=4)
    place(head, tuple(hinge + up * 0.52 + Vector((0, -0.08, 0.1))))
    obs.append(head)
    export('sun-lounger', [decimate(o, 0.4) if len(o.data.polygons) > 400 else o for o in obs])


def outdoor_sofa():
    W, D = 2.0, 0.85
    obs = []
    # Teak frame: slatted arms and back on square posts, cushions on a slatted deck.
    for s in (-1, 1):
        x = s * (W / 2 - 0.035)
        for y in (-D / 2 + 0.035, D / 2 - 0.035):
            obs.append(soft_box(f'post{s}{y:.2f}', 'legs', (0.07, 0.07, 0.6), (x, y, 0.3), radius=0.008, level=1))
        for k in range(4):
            obs.append(soft_box(f'arm{s}{k}', 'legs', (0.045, D - 0.12, 0.06), (x, 0, 0.24 + k * 0.1), radius=0.006, level=0))
    for k in range(5):
        obs.append(soft_box(f'back{k}', 'legs', (W - 0.14, 0.045, 0.06), (0, D / 2 - 0.035, 0.24 + k * 0.095), radius=0.006, level=0))
    obs.append(soft_box('apron', 'legs', (W - 0.14, 0.05, 0.09), (0, -D / 2 + 0.035, 0.17), radius=0.008, level=1))
    obs.append(soft_box('deck', 'legs', (W - 0.14, D - 0.12, 0.03), (0, 0, 0.2), radius=0.004, level=0))
    inner = W - 0.16
    for i in range(2):
        x = (i - 0.5) * inner / 2
        obs.append(soft_box(f'seat{i}', 'fabric', (inner / 2 - 0.012, D - 0.2, 0.15), (x, -0.06, 0.29), radius=0.05, level=2, puff=0.12))
        obs.append(soft_box(f'cushion{i}', 'fabric', (inner / 2 - 0.012, 0.17, 0.42), (x, D / 2 - 0.15, 0.55), (math.radians(-12), 0, 0), radius=0.06, level=2, puff=0.15, puff_axis=1))
    export('outdoor-sofa', [decimate(o, 0.4) if len(o.data.polygons) > 500 else o for o in obs])


def parasol():
    R, H = 1.3, 2.5
    obs = [soft_box('base', 'base', (0.5, 0.5, 0.08), (0, 0, 0.04), radius=0.012, level=1)]
    obs.append(sweep('pole', 'pole', [Vector((0, 0, 0.08)), Vector((0, 0, H - 0.02))], [0.025, 0.025], seg=14))
    # Canopy: a shallow cone whose fabric sags between eight ribs, with a short valance.
    profile = [(0.0, H), (0.15, H - 0.06), (0.6, H - 0.22), (1.0, H - 0.36), (R, H - 0.46), (R + 0.005, H - 0.56)]
    canopy = lathe('canopy', 'canopy', profile, 64)
    for v in canopy.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        a = math.atan2(v.co.y, v.co.x)
        v.co.z -= 0.06 * math.sin(4 * a) ** 2 * min(1.0, r / R)
    modify(canopy, 'SOLIDIFY', thickness=0.006, offset=-1.0)
    canopy = smooth(bake(canopy), 50)
    obs.append(canopy)
    for k in range(8):
        a = k * math.pi / 4
        d = Vector((math.cos(a), math.sin(a), 0))
        pts = [d * rr + Vector((0, 0, z - 0.012)) for rr, z in profile[1:5]]
        obs.append(curve_tube(f'rib{k}', 'pole', [tuple(p) for p in pts], 0.008, res=1, poly=True))
        obs.append(sweep(f'strut{k}', 'pole', [Vector((0, 0, H - 0.75)), d * 0.62 + Vector((0, 0, H - 0.25))], [0.007, 0.007], seg=6, caps=False))
    finial = lathe('finial', 'pole', [(0.0, 0.0), (0.035, 0.0), (0.03, 0.04), (0.0, 0.08)], 16)
    place(finial, (0, 0, H - 0.01))
    obs.append(finial)
    export('parasol', obs)


# ───────────────────────────────── plants
def palm():
    rnd = random.Random(7)
    H = 4.3
    path, radii = [], []
    n = 36
    for i in range(n + 1):
        t = i / n
        path.append(Vector((0.42 * math.sin(t * 1.4) * t, 0.12 * math.sin(t * 3.0), H * t)))
        ring = (t * 30) % 1.0
        r = 0.16 * (1 - 0.32 * t) * (1 + 0.07 * (1 - ring) ** 2) * (1 + 0.6 * (1 - t) ** 10)
        radii.append(r)
    trunk = sweep('trunk', 'trunk', path, radii, seg=12)
    top = path[-1]
    crown = lathe('crown', 'trunk', [(0.0, -0.05), (0.15, 0.0), (0.16, 0.12), (0.1, 0.32), (0.0, 0.38)], 14)
    place(crown, top - Vector((0, 0, 0.12)))
    verts, faces = [], []
    fronds = 15
    for k in range(fronds):
        phi = k / fronds * math.tau + rnd.uniform(-0.15, 0.15)
        length = rnd.uniform(1.9, 2.5)
        lift = math.radians(rnd.uniform(35, 65)) if k % 2 else math.radians(rnd.uniform(10, 30))
        drop = math.radians(rnd.uniform(-60, -35))
        d = Vector((math.cos(phi), math.sin(phi), 0))
        steps = 34
        p = top + Vector((0, 0, 0.18))
        pts, tans = [], []
        for i in range(steps + 1):
            s = i / steps
            ang = lift + (drop - lift) * s**1.3
            t = (d * math.cos(ang) + UP * math.sin(ang)).normalized()
            pts.append(p.copy())
            tans.append(t)
            p = p + t * (length / steps)
        side = d.cross(UP).normalized()
        # Rachis: a thin ribbon.
        for i in range(steps):
            w0, w1 = 0.022 * (1 - i / steps) + 0.004, 0.022 * (1 - (i + 1) / steps) + 0.004
            a = len(verts)
            verts += [pts[i] - side * w0, pts[i] + side * w0, pts[i + 1] + side * w1, pts[i + 1] - side * w1]
            faces.append((a, a + 1, a + 2, a + 3))
        # Leaflets on both sides, longest in the middle, drooping in a V.
        for i in range(2, steps + 1):
            s = i / steps
            ll = 0.62 * math.sin(math.pi * (0.08 + 0.92 * s)) ** 0.7 + 0.05
            for sgn in (-1, 1):
                base = pts[i]
                dirn = (tans[i] * 0.55 + side * sgn - UP * 0.45).normalized()
                normal = dirn.cross(tans[i]).normalized()
                if normal.dot(UP) < 0:
                    normal = -normal
                across = normal.cross(dirn).normalized()
                w = 0.026
                mid = base + dirn * ll * 0.5 - UP * ll * 0.06
                tip = base + dirn * ll - UP * ll * 0.2
                a = len(verts)
                verts += [base - across * w * 0.5, base + across * w * 0.5, mid + across * w, mid - across * w, tip]
                faces += [(a, a + 1, a + 2, a + 3), (a + 3, a + 2, a + 4)]
    verts, faces = two_sided(verts, faces)
    leaves = smooth(mesh_object('fronds', 'leaves', verts, faces), 80)
    export('palm', [trunk, crown, leaves])


def monstera_leaf(L, W, rnd):
    """One split leaf in its own frame: x along the midrib, y across, z up."""
    nu, nv = 22, 6
    verts, faces, idx = [], [], {}
    for i in range(nu + 1):
        u = i / nu
        hw = W * (math.sin(math.pi * min(1.0, 0.04 + u * 0.96)) ** 0.8) * (1 + 0.45 * (1 - u) ** 4)
        for j in range(-nv, nv + 1):
            v = j / nv
            x = u * L - 0.12 * L * (1 - abs(v)) ** 2 * (1 - u) ** 6
            z = 0.16 * W * abs(v) ** 1.5 - 0.3 * L * u * u
            idx[(i, j)] = len(verts)
            verts.append(Vector((x, v * hw, z)))
    slits = set(range(4, nu - 3, 3))
    holes = set(range(5, nu - 6, 3))
    for i in range(nu):
        for j in range(-nv, nv):
            jj = j if j >= 0 else -j - 1
            if i in slits and jj >= 3:
                continue
            if i in holes and jj == 1 and rnd.random() < 0.8:
                continue
            faces.append((idx[(i, j)], idx[(i, j + 1)], idx[(i + 1, j + 1)], idx[(i + 1, j)]))
    return verts, faces


def monstera():
    rnd = random.Random(3)
    pot = lathe('pot', 'pot', [(0.0, 0.0), (0.14, 0.0), (0.16, 0.02), (0.19, 0.28), (0.2, 0.3), (0.2, 0.32), (0.18, 0.32), (0.175, 0.29)], 40)
    soil = lathe('soil', 'soil', [(0.0, 0.3), (0.12, 0.297), (0.176, 0.29)], 32)
    obs = [pot, soil]
    lv, lf = [], []
    count = 9
    for k in range(count):
        phi = k / count * math.tau * 1.618 + rnd.uniform(-0.2, 0.2)
        reach = rnd.uniform(0.18, 0.34)
        height = rnd.uniform(0.55, 0.95)
        d = Vector((math.cos(phi), math.sin(phi), 0))
        base = Vector((0, 0, 0.3)) + d * 0.03
        tip = base + d * reach + UP * height
        stem = [base, base + UP * height * 0.5 + d * reach * 0.2, tip - UP * 0.04, tip]
        obs.append(curve_tube(f'stem{k}', 'leaves2', [tuple(p) for p in stem], 0.008, radii=[1.2, 1.0, 0.8, 0.7], res=1))
        L = rnd.uniform(0.3, 0.42)
        verts, faces = monstera_leaf(L, L * 0.48, rnd)
        out = (d + UP * rnd.uniform(-0.1, 0.35)).normalized()
        y = UP.cross(out).normalized()
        z = out.cross(y).normalized()
        m = Matrix((out, y, z)).transposed()
        roll = Matrix.Rotation(rnd.uniform(-0.25, 0.25), 3, out)
        a = len(lv)
        lv += [tip + roll @ (m @ v) for v in verts]
        lf += [tuple(i + a for i in f) for f in faces]
    lv, lf = two_sided(lv, lf)
    obs.append(smooth(mesh_object('leaves', 'leaves', lv, lf), 70))
    export('monstera', obs)


# ───────────────────────────────── pets
def calibrate():
    """Surface radius of a metaball of radius 1 at our threshold, to size parts in metres."""
    ob = blob('cal', 'cal', [{'co': (0, 0, 0), 'r': 1.0}], 0.05)
    k = max(abs(v.co.x) for v in ob.data.vertices)
    bpy.data.objects.remove(ob)
    return k


def ball(co, r, k, size=None, rot=None, kind=None, stiff=2.0):
    """r is the surface radius in metres. Ellipsoid sizes scale it per axis; a capsule's size is the half-length of its core."""
    e = {'co': co, 'r': r / k, 'stiff': stiff}
    if size:
        e['type'] = kind or 'ELLIPSOID'
        e['size'] = size
    if rot:
        e['rot'] = rot
    return e


def pet(name, spec):
    k = calibrate()
    body = blob('body', 'coat', spec['body'](k), spec['res'])
    patches = blob('patch', 'coat2', spec['patches'](k), spec['res'])
    head = blob('head', 'coat', spec['head'](k), spec['res'] * 0.8)
    muzzle = blob('muzzle', 'coat2', spec['muzzle'](k), spec['res'] * 0.7)
    extra = spec['extras']()
    tail = spec['tail']()
    body = join('body', [decimate(body, spec['keep'] * 0.6), decimate(patches, spec['keep'])])
    head = join('head', [decimate(head, spec['keep']), decimate(muzzle, spec['keep'])] + extra)
    set_origin(head, spec['neck'])
    set_origin(tail, spec['tail_base'])
    tail.name = 'tail'
    export(name, [body, head, tail], pivots=True)


def cat():
    def body(k):
        return [
            ball((0, 0.06, 0.1), 0.1, k, (1.05, 1.25, 1.0)),
            ball((0, -0.03, 0.17), 0.075, k, (1.0, 0.9, 1.35), (math.radians(-25), 0, 0)),
            ball((0, -0.06, 0.25), 0.05, k),
            ball((0.035, -0.09, 0.09), 0.025, k, (0.05, 0, 0), (0, math.radians(90), 0), 'CAPSULE'),
            ball((-0.035, -0.09, 0.09), 0.025, k, (0.05, 0, 0), (0, math.radians(90), 0), 'CAPSULE'),
            ball((0.075, 0.0, 0.03), 0.03, k, (1.0, 2.0, 0.8)),
            ball((-0.075, 0.0, 0.03), 0.03, k, (1.0, 2.0, 0.8)),
        ]

    def patches(k):
        return [
            ball((0, -0.075, 0.19), 0.045, k, (1.0, 0.7, 1.5), (math.radians(-25), 0, 0)),
            ball((0.035, -0.105, 0.018), 0.022, k, (1.0, 1.4, 0.8)),
            ball((-0.035, -0.105, 0.018), 0.022, k, (1.0, 1.4, 0.8)),
        ]

    def head(k):
        return [
            ball((0, -0.085, 0.33), 0.062, k, (1.1, 1.0, 0.95)),
            ball((0.03, -0.115, 0.31), 0.03, k),
            ball((-0.03, -0.115, 0.31), 0.03, k),
        ]

    def muzzle(k):
        return [ball((0, -0.14, 0.305), 0.024, k, (1.2, 0.9, 0.85)), ball((0, -0.128, 0.285), 0.018, k)]

    def extras():
        out = []
        for s in (-1, 1):
            ear = lathe(f'ear{s}', 'coat', [(0.0, 0.0), (0.028, 0.0), (0.0, 0.05)], 3)
            place(ear, (s * 0.04, -0.08, 0.37), (math.radians(-8), s * math.radians(22), math.radians(30)))
            out.append(ear)
            eye = lathe(f'eye{s}', 'eye', [(0.0, -0.013), (0.013, 0.0), (0.0, 0.013)], 12)
            place(eye, (s * 0.027, -0.141, 0.34), scale=(1, 0.7, 1))
            out.append(eye)
        nose = lathe('nose', 'nose', [(0.0, -0.006), (0.009, 0.0), (0.0, 0.004)], 3)
        place(nose, (0, -0.164, 0.312), (math.radians(90), 0, math.radians(180)))
        out.append(nose)
        return out

    def tail():
        pts = [(0, 0.17, 0.04), (0.08, 0.16, 0.022), (0.13, 0.06, 0.02), (0.12, -0.05, 0.02), (0.07, -0.11, 0.025)]
        return curve_tube('tail', 'coat', pts, 0.02, radii=[1.0, 0.95, 0.9, 0.85, 0.7], res=3)

    pet('pet-cat', {'res': 0.006, 'keep': 0.3, 'body': body, 'patches': patches, 'head': head, 'muzzle': muzzle, 'extras': extras, 'tail': tail, 'neck': (0, -0.06, 0.28), 'tail_base': (0, 0.17, 0.04)})


def dog():
    def body(k):
        return [
            ball((0, 0.12, 0.17), 0.16, k, (1.0, 1.2, 0.95)),
            ball((0, -0.02, 0.3), 0.13, k, (1.0, 0.95, 1.45), (math.radians(-30), 0, 0)),
            ball((0, -0.08, 0.45), 0.08, k),
            ball((0.06, -0.15, 0.15), 0.04, k, (0.1, 0, 0), (0, math.radians(90), 0), 'CAPSULE'),
            ball((-0.06, -0.15, 0.15), 0.04, k, (0.1, 0, 0), (0, math.radians(90), 0), 'CAPSULE'),
            ball((0.13, 0.04, 0.05), 0.05, k, (1.0, 2.2, 0.8)),
            ball((-0.13, 0.04, 0.05), 0.05, k, (1.0, 2.2, 0.8)),
        ]

    def patches(k):
        return [
            ball((0, -0.11, 0.33), 0.08, k, (1.0, 0.65, 1.55), (math.radians(-30), 0, 0)),
            ball((0.06, -0.18, 0.025), 0.038, k, (1.0, 1.4, 0.75)),
            ball((-0.06, -0.18, 0.025), 0.038, k, (1.0, 1.4, 0.75)),
        ]

    def head(k):
        return [ball((0, -0.12, 0.58), 0.1, k, (1.0, 1.05, 0.95)), ball((0, -0.17, 0.55), 0.07, k)]

    def muzzle(k):
        return [ball((0, -0.25, 0.53), 0.055, k, (0.85, 1.5, 0.75)), ball((0, -0.23, 0.5), 0.045, k, (0.8, 1.2, 0.6))]

    def extras():
        out = []
        for s in (-1, 1):
            ear = soft_box(f'ear{s}', 'coat', (0.035, 0.09, 0.15), (s * 0.095, -0.1, 0.55), (math.radians(-8), s * math.radians(-12), 0), radius=0.017, level=2, puff=0.3, puff_axis=0)
            out.append(ear)
            eye = lathe(f'eye{s}', 'eye', [(0.0, -0.016), (0.016, 0.0), (0.0, 0.016)], 12)
            place(eye, (s * 0.045, -0.205, 0.6))
            out.append(eye)
        nose = soft_box('nose', 'nose', (0.05, 0.035, 0.032), (0, -0.33, 0.55), radius=0.014, level=2)
        out.append(nose)
        return out

    def tail():
        pts = [(0, 0.27, 0.08), (0.09, 0.3, 0.04), (0.2, 0.24, 0.03), (0.26, 0.12, 0.03)]
        return curve_tube('tail', 'coat', pts, 0.03, radii=[1.0, 0.85, 0.7, 0.45], res=3)

    pet('pet-dog', {'res': 0.01, 'keep': 0.3, 'body': body, 'patches': patches, 'head': head, 'muzzle': muzzle, 'extras': extras, 'tail': tail, 'neck': (0, -0.08, 0.47), 'tail_base': (0, 0.27, 0.08)})


MODELS = {
    'sofa-modular': sofa_modular,
    'sofa-curved': sofa_curved,
    'lounge-chair': lounge_chair,
    'lamp-arc': lamp_arc,
    'bed': bed,
    'dining-chair': dining_chair,
    'bar-stool': bar_stool,
    'sun-lounger': sun_lounger,
    'outdoor-sofa': outdoor_sofa,
    'parasol': parasol,
    'palm': palm,
    'monstera': monstera,
    'pet-cat': cat,
    'pet-dog': dog,
}

os.makedirs(OUT, exist_ok=True)
for name, build in MODELS.items():
    if ONLY and name not in ONLY:
        continue
    reset()
    build()
