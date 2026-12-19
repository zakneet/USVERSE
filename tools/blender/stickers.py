# Cute clay stickers for USVERSE, built from code and rendered with Cycles.
#   blender -b --factory-startup -P tools/blender/stickers.py -- <out_dir> [name ...]
# Then `python3 tools/stickers_post.py <out_dir>` adds the white sticker border and writes assets/stickers.
import math
import sys

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/stickers'
ONLY = set(argv[1:])

C = {
    'rose': '#EE7E9C', 'roseL': '#F8B9CB', 'berry': '#C2416F', 'red': '#F05A6E', 'peach': '#FFA587', 'peachL': '#FFD2BF',
    'honey': '#FFC94D', 'honeyL': '#FFE29A', 'orange': '#FF9548', 'lav': '#B9A7F5', 'lavD': '#8B71E0', 'lavL': '#DDD3FF',
    'mint': '#8FDDBB', 'green': '#6CC48A', 'greenD': '#3E9C64', 'sky': '#9EC3FF', 'skyD': '#5B8DEF', 'cream': '#FFF4E4',
    'white': '#FFFFFF', 'cloud': '#F4F1FA', 'grey': '#A79DB3', 'storm': '#8C82A0', 'ink': '#2A1E2E', 'brown': '#A8735A',
    'brownD': '#7A4E3B', 'gold': '#F2B33D', 'tan': '#E9C39B', 'blush': '#FF8FA8', 'glass': '#E9F3FF', 'plum': '#5E4669',
}


def hex_rgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1.0,)


_mats = {}


def mat(name, rough=0.5, coat=0.15, emit=0.0):
    key = (name, rough, coat, emit)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(f'{name}-{rough}-{coat}')
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    col = hex_rgb(C.get(name, name))
    p.inputs['Base Color'].default_value = col
    p.inputs['Roughness'].default_value = rough
    p.inputs['Subsurface Weight'].default_value = 0.12
    p.inputs['Subsurface Radius'].default_value = (0.3, 0.15, 0.1)
    p.inputs['Subsurface Scale'].default_value = 0.05
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = 0.25
    p.inputs['Sheen Weight'].default_value = 0.25
    if emit:
        p.inputs['Emission Color'].default_value = col
        p.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def finish(o, color, rough=0.5, coat=0.15, emit=0.0):
    o.data.materials.clear()
    o.data.materials.append(mat(color, rough, coat, emit))
    if o.type == 'MESH':
        for poly in o.data.polygons:
            poly.use_smooth = True
    return o


def sphere(loc, scale, color, rough=0.5, coat=0.15, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale if isinstance(scale, (tuple, list)) else (scale,) * 3
    return finish(o, color, rough, coat)


def cyl(loc, r, depth, color, rot=(0, 0, 0), bevel=0.04, verts=48):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, 5, 'ANGLE'
    return finish(o, color)


def cone(loc, r1, r2, depth, color, rot=(0, 0, 0), bevel=0.03):
    bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    if bevel:
        m = o.modifiers.new('b', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, 4, 'ANGLE'
    return finish(o, color)


def box(loc, size, color, bevel=0.12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(scale=True)
    m = o.modifiers.new('b', 'BEVEL')
    m.width, m.segments = bevel, 6
    return finish(o, color)


def torus(loc, R, r, color, rot=(math.pi / 2, 0, 0), rough=0.5, coat=0.15):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=64, minor_segments=24, location=loc, rotation=rot)
    return finish(bpy.context.object, color, rough, coat)


def tube(points, r, color, rough=0.5, coat=0.15, smooth=True):
    """A soft rope through 3D points (mouths, stems, strings, rays)."""
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = r
    cu.bevel_resolution = 6
    cu.use_fill_caps = True
    cu.resolution_u = 24
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for bp, p in zip(sp.bezier_points, points):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO' if smooth else 'VECTOR'
    o = bpy.data.objects.new('tube', cu)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(mat(color, rough, coat))
    return o


def puffy(pts, color, depth=0.12, bev=0.14, loc=(0, 0, 0), sharp=(), rot=0.0, scale=1.0, rough=0.5, coat=0.15):
    """A pillowy shape from a 2D outline (x right, y up), facing the camera."""
    cu = bpy.data.curves.new('puffy', 'CURVE')
    cu.dimensions = '2D'
    cu.fill_mode = 'BOTH'
    cu.extrude = depth
    cu.bevel_depth = bev
    cu.bevel_resolution = 8
    cu.resolution_u = 32
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(pts) - 1)
    sp.use_cyclic_u = True
    for i, (bp, p) in enumerate(zip(sp.bezier_points, pts)):
        bp.co = (p[0], p[1], 0)
        bp.handle_left_type = bp.handle_right_type = 'VECTOR' if i in sharp else 'AUTO'
    o = bpy.data.objects.new('puffy', cu)
    bpy.context.collection.objects.link(o)
    o.rotation_euler = (math.pi / 2, rot, 0)
    o.location = loc
    o.scale = (scale, scale, scale)
    o.data.materials.append(mat(color, rough, coat))
    return o


def front_of(depth, bev, y=0.0):
    return y - depth - bev


HEART = [(0, -0.82), (0.62, -0.12), (0.78, 0.38), (0.42, 0.74), (0, 0.46), (-0.42, 0.74), (-0.78, 0.38), (-0.62, -0.12)]


def star_pts(n=5, r1=0.95, r2=0.5, phase=math.pi / 2):
    out = []
    for i in range(n * 2):
        a = phase + i * math.pi / n
        r = r1 if i % 2 == 0 else r2
        out.append((math.cos(a) * r, math.sin(a) * r))
    return out


def circle_pts(r=1.0, n=8, sx=1.0, sy=1.0):
    return [(math.cos(i * 2 * math.pi / n) * r * sx, math.sin(i * 2 * math.pi / n) * r * sy) for i in range(n)]


def face(cx, cz, fy, s=1.0, kind='happy', blush=True, eye='ink'):
    """Kawaii face on a surface whose front is at y = fy."""
    ex, ez = 0.24 * s, cz + 0.06 * s
    if kind in ('happy', 'big', 'teary'):
        big = 1.35 if kind in ('big', 'teary') else 1.0
        for sx in (-1, 1):
            sphere((cx + sx * ex, fy + 0.02, ez), (0.065 * s * big, 0.035, 0.085 * s * big), eye, 0.15, 1.0)
            sphere((cx + sx * ex - 0.02 * s, fy - 0.02, ez + 0.035 * s * big), 0.026 * s * big, 'white', 0.2, 1.0)
            if kind == 'teary':
                sphere((cx + sx * ex + 0.03 * s, fy - 0.015, ez - 0.04 * s), 0.016 * s, 'white', 0.2, 1.0)
    else:  # closed: happy arcs (^^) or sleepy (down arcs)
        up = 1 if kind in ('closed', 'laugh', 'kiss') else -1
        for sx in (-1, 1):
            x = cx + sx * ex
            tube([(x - 0.08 * s, fy, ez - 0.02 * s * up), (x, fy - 0.01, ez + 0.05 * s * up), (x + 0.08 * s, fy, ez - 0.02 * s * up)], 0.022 * s, eye)
    mz = cz - 0.12 * s
    if kind == 'laugh':
        puffy([(-0.13, 0.02), (0.13, 0.02), (0.0, -0.13)], 'berry', 0.005, 0.02, loc=(cx, fy + 0.01, mz), scale=s, sharp=(0, 1))
    elif kind == 'kiss':
        for dz in (0.03, -0.03):
            tube([(cx - 0.02 * s, fy, mz + dz * s + 0.025 * s), (cx + 0.035 * s, fy - 0.01, mz + dz * s), (cx - 0.02 * s, fy, mz + dz * s - 0.025 * s)], 0.02 * s, 'berry')
    elif kind == 'teary':
        tube([(cx - 0.06 * s, fy, mz - 0.01 * s), (cx, fy - 0.01, mz + 0.03 * s), (cx + 0.06 * s, fy, mz - 0.01 * s)], 0.018 * s, eye)
    else:
        tube([(cx - 0.07 * s, fy, mz + 0.02 * s), (cx, fy - 0.01, mz - 0.035 * s), (cx + 0.07 * s, fy, mz + 0.02 * s)], 0.02 * s, eye)
    if blush:
        for sx in (-1, 1):
            sphere((cx + sx * 0.4 * s, fy + 0.015, cz - 0.07 * s), (0.08 * s, 0.02, 0.05 * s), 'blush', 0.6, 0.0)


def shine(x, z, fy, s=1.0):
    sphere((x, fy - 0.01, z), (0.09 * s, 0.02, 0.05 * s), 'white', 0.2, 1.0, rot=(0, 0.6, 0))


def heart(loc=(0, 0, 0), color='rose', s=1.0, faced=False, rot=0.0):
    puffy(HEART, color, 0.1 * s, 0.16 * s, loc=loc, scale=s, sharp=(0, 4), rot=rot)
    fy = loc[1] - (0.1 + 0.16) * s
    if faced:
        face(loc[0], loc[2] + 0.12 * s, fy, 0.75 * s)
    else:
        shine(loc[0] - 0.42 * s, loc[2] + 0.4 * s, fy + 0.04 * s, s)


def ball_face(color, r=0.78, kind='happy', z=0.0):
    sphere((0, 0, z), (r, r * 0.8, r), color)
    face(0, z, -r * 0.8 + 0.03, r * 1.15, kind)


def cloud(loc=(0, 0, 0), s=1.0, color='cloud', faced=True, kind='happy'):
    x, y, z = loc
    for dx, dz, r in ((-0.48, -0.08, 0.36), (0.5, -0.1, 0.34), (-0.15, 0.18, 0.46), (0.22, 0.12, 0.42), (0.0, -0.18, 0.4)):
        sphere((x + dx * s, y, z + dz * s), (r * s, r * s * 0.7, r * s), color, 0.55, 0.05)
    if faced:
        face(x, z, y - 0.32 * s, 0.75 * s, kind)


def drop(loc, s, color):
    puffy([(0, 0.5), (0.3, -0.05), (0, -0.4), (-0.3, -0.05)], color, 0.05 * s, 0.1 * s, loc=loc, scale=s, sharp=(0,))


def sparkle(loc, s, color='honey'):
    puffy(star_pts(4, 0.9, 0.22), color, 0.03, 0.1, loc=loc, scale=s, sharp=(0, 2, 4, 6), coat=0.6)


# ───────────────────────────────── stickers

def s_heart():
    heart(color='red', s=1.05)


def s_hearts2():
    heart((-0.32, 0.05, 0.22), 'rose', 0.62, rot=0.25)
    heart((0.34, -0.1, -0.22), 'berry', 0.55, rot=-0.2)


def s_heartface():
    heart(color='rose', s=1.05, faced=True)


def s_letter():
    box((0, 0, -0.05), (1.7, 0.3, 1.15), 'cream', 0.14)
    tube([(-0.78, -0.17, 0.45), (0, -0.2, -0.12), (0.78, -0.17, 0.45)], 0.035, 'peachL', smooth=False)
    heart((0, -0.25, -0.08), 'rose', 0.3)


def s_hug():
    ball_face('honey', 0.75, 'closed', 0.05)
    for sx in (-1, 1):
        sphere((sx * 0.45, -0.62, -0.35), (0.2, 0.14, 0.17), 'honeyL')


def s_kiss():
    ball_face('peach', 0.75, 'kiss', 0.0)
    heart((0.62, -0.7, 0.42), 'red', 0.28, rot=-0.3)


def s_thought():
    cloud((0.08, 0, 0.18), 0.95, faced=False)
    for x, z, r in ((-0.55, -0.62, 0.12), (-0.78, -0.82, 0.07)):
        sphere((x, 0, z), r, 'cloud', 0.55, 0.05)
    for dx in (-0.25, 0.08, 0.41):
        sphere((dx, -0.33, 0.18), 0.06, 'lav', 0.3, 0.6)


def s_star():
    puffy(star_pts(5, 0.98, 0.55), 'honey', 0.1, 0.17, sharp=(), coat=0.3)
    face(0, -0.02, -0.29, 0.7)


def s_miss():
    ball_face('honey', 0.78, 'teary')
    for sx in (-1, 1):
        tube([(sx * 0.35, -0.6, 0.38), (sx * 0.2, -0.64, 0.45)], 0.025, 'brownD')


def s_tulip():
    tube([(0, 0, -0.95), (0.03, 0, -0.4), (0, 0, 0.05)], 0.05, 'greenD')
    sphere((0.25, 0.02, -0.5), (0.26, 0.07, 0.11), 'green', rot=(0, -0.6, 0))
    sphere((-0.22, 0.02, -0.65), (0.22, 0.07, 0.1), 'green', rot=(0, 0.6, 0))
    for dx, rz, col in ((-0.24, 0.25, 'rose'), (0.24, -0.25, 'rose'), (0, 0, 'roseL')):
        sphere((dx, -0.05 if dx == 0 else 0.03, 0.32), (0.26, 0.2, 0.42), col, rot=(0, rz, 0))
    face(0, 0.28, -0.25, 0.55, blush=False)


def s_laugh():
    ball_face('honey', 0.75, 'laugh')
    for sx in (-1, 1):
        drop((sx * 0.72, -0.5, 0.0), 0.32, 'sky')


def s_sun():
    for i in range(10):
        a = i * math.pi / 5
        cone((math.cos(a) * 0.78, 0.05, math.sin(a) * 0.78), 0.13, 0.04, 0.3, 'orange', rot=(0, math.pi / 2 - a, 0))
    ball_face('honey', 0.6)


def s_suncloud():
    for i in range(8):
        a = i * math.pi / 4
        cone((0.25 + math.cos(a) * 0.62, 0.15, 0.3 + math.sin(a) * 0.62), 0.1, 0.03, 0.24, 'orange', rot=(0, math.pi / 2 - a, 0))
    sphere((0.25, 0.1, 0.3), (0.47, 0.35, 0.47), 'honey')
    cloud((-0.2, -0.25, -0.3), 0.72)


def s_cloud():
    cloud((0, 0, 0.05), 1.05)


def s_rain():
    cloud((0, 0, 0.25), 0.9, kind='teary')
    for dx in (-0.4, 0.0, 0.4):
        drop((dx, -0.3, -0.62 - abs(dx) * 0.2), 0.3, 'sky')


def s_storm():
    cloud((0, 0, 0.25), 0.9, color='storm', kind='sleep')
    puffy([(0.05, 0.45), (-0.25, -0.05), (-0.02, -0.05), (-0.12, -0.5), (0.25, 0.05), (0.02, 0.05)], 'honey', 0.04, 0.06, loc=(0.05, -0.35, -0.55), sharp=range(6), coat=0.5)


def s_sparkles():
    sparkle((-0.2, 0, 0.1), 0.85)
    sparkle((0.58, -0.1, 0.55), 0.38, 'roseL')
    sparkle((0.55, -0.1, -0.5), 0.3, 'lav')


def s_glasses():
    for sx, tilt in ((-1, 0.22), (1, -0.22)):
        x = sx * 0.3
        cone((x - sx * 0.02, 0, 0.32), 0.1, 0.3, 0.7, 'honey', rot=(0, tilt, 0))
        cyl((x - sx * 0.1, -0.02, 0.66), 0.3, 0.05, 'cream', rot=(0, tilt, 0), bevel=0.02)
        tube([(x + sx * 0.06, 0, -0.02), (x + sx * 0.12, 0, -0.55)], 0.055, 'lavL', 0.3, 0.6)
        cyl((x + sx * 0.13, 0, -0.62), 0.22, 0.08, 'lavL', bevel=0.03)
    face(0, 0.2, -0.3, 0.35, blush=False)
    for dx, dz in ((0, 0.85), (-0.15, 0.95), (0.16, 0.98)):
        sphere((dx, -0.1, dz), 0.045, 'honey', 0.2, 1.0)


def s_shooting():
    for i, col in enumerate(('roseL', 'lavL', 'skyD')):
        tube([(-0.85 + i * 0.05, 0.05, -0.6 + i * 0.22), (-0.1, 0.05, -0.1 + i * 0.12)], 0.06 - i * 0.012, col if i < 2 else 'lav')
    puffy(star_pts(5, 0.6, 0.33), 'honey', 0.08, 0.12, loc=(0.3, -0.05, 0.25), coat=0.3)
    face(0.3, 0.22, -0.27, 0.45, blush=False)


def s_pin():
    cone((0, 0.05, -0.45), 0.25, 0.0, 0.7, 'berry', rot=(math.pi, 0, 0), bevel=0)
    sphere((0, 0, 0.2), 0.55, 'rose')
    sphere((0, -0.38, 0.2), (0.2, 0.08, 0.2), 'cream', 0.3, 0.6)
    shine(-0.25, 0.48, -0.42)


def s_moon():
    pts = [(math.cos(a) * 0.95, math.sin(a) * 0.95) for a in [math.radians(d) for d in range(60, 301, 40)]]
    inner = [(0.25 + math.cos(a) * 0.68, math.sin(a) * 0.72) for a in [math.radians(d) for d in range(250, 109, -35)]]
    puffy(pts + inner, 'honeyL', 0.1, 0.14, rot=0.35, coat=0.3)
    face(-0.38, -0.05, -0.27, 0.55, 'sleep')
    sparkle((0.55, 0, 0.55), 0.22, 'lav')


def s_strawberry():
    puffy([(0, -0.85), (0.6, -0.15), (0.62, 0.35), (0, 0.48), (-0.62, 0.35), (-0.6, -0.15)], 'red', 0.16, 0.2, sharp=(), loc=(0, 0, -0.08))
    for x, z in ((-0.3, 0.05), (0.3, 0.05), (0, -0.42), (-0.4, -0.25), (0.4, -0.25), (0.15, 0.25), (-0.15, 0.25)):
        sphere((x, -0.37, z - 0.08), (0.03, 0.02, 0.045), 'honeyL', 0.3, 0.5)
    for i in range(5):
        a = math.pi / 2 + (i - 2) * 0.55
        sphere((math.cos(a) * 0.25, -0.05, 0.42 + math.sin(a) * 0.12), (0.22, 0.08, 0.09), 'green', rot=(0, -a + math.pi / 2, 0))
    face(0, -0.15, -0.38, 0.55)


def s_sunflower():
    for i in range(14):
        a = i * 2 * math.pi / 14
        sphere((math.cos(a) * 0.6, 0.05, math.sin(a) * 0.6), (0.28, 0.08, 0.13), 'honey', rot=(0, -a, 0))
    sphere((0, -0.05, 0), (0.45, 0.2, 0.45), 'brown')
    face(0, 0, -0.24, 0.6, blush=True, eye='ink')


def s_cat():
    for sx in (-1, 1):
        cone((sx * 0.45, 0.05, 0.62), 0.24, 0.05, 0.42, 'cream', rot=(0, sx * 0.4, 0))
        cone((sx * 0.46, -0.12, 0.6), 0.12, 0.03, 0.26, 'roseL', rot=(0, sx * 0.4, 0))
    sphere((0, 0, -0.05), (0.8, 0.6, 0.66), 'cream')
    face(0, -0.05, -0.58, 0.85)
    sphere((0, -0.6, -0.1), (0.05, 0.03, 0.035), 'rose', 0.3, 0.6)
    for sx in (-1, 1):
        for dz in (-0.12, -0.2):
            tube([(sx * 0.48, -0.5, dz), (sx * 0.75, -0.42, dz + (dz + 0.16) * 0.8)], 0.012, 'grey')


def s_dog():
    sphere((0, 0, 0), (0.75, 0.6, 0.66), 'tan')
    for sx in (-1, 1):
        sphere((sx * 0.68, 0.0, 0.0), (0.2, 0.14, 0.42), 'brown', rot=(0, sx * 0.3, 0))
    sphere((0, -0.5, -0.2), (0.3, 0.15, 0.2), 'cream')
    sphere((0, -0.64, -0.12), (0.08, 0.05, 0.06), 'ink', 0.2, 1.0)
    face(0, 0.05, -0.56, 0.75)


def s_coffee():
    cyl((0, 0, -0.1), 0.6, 0.9, 'cream', bevel=0.12)
    torus((0.65, 0, -0.08), 0.24, 0.07, 'cream', rot=(math.pi / 2, 0, 0))
    cyl((0, 0, 0.33), 0.5, 0.04, 'brown', bevel=0.01)
    heart((0, 0.0, 0.37), 'cream', 0.18, rot=0)
    bpy.context.object.rotation_euler = (0, 0, 0)
    cyl((0, 0, -0.62), 0.85, 0.08, 'roseL', bevel=0.04)
    face(0, -0.15, -0.62, 0.6)
    for dx in (-0.15, 0.15):
        tube([(dx, 0, 0.5), (dx + 0.08, 0, 0.7), (dx - 0.05, 0, 0.88)], 0.03, 'white')


def s_balloon():
    sphere((0, 0, 0.25), (0.6, 0.55, 0.7), 'rose', 0.35, 0.6)
    cone((0, 0, -0.5), 0.1, 0.03, 0.12, 'rose', rot=(math.pi, 0, 0))
    tube([(0, 0, -0.55), (0.12, 0, -0.75), (-0.08, 0, -0.95)], 0.015, 'grey')
    shine(-0.25, 0.6, -0.5, 1.3)
    face(0, 0.2, -0.53, 0.65)


def s_butterfly():
    for sx in (-1, 1):
        sphere((sx * 0.45, 0.05, 0.25), (0.42, 0.08, 0.45), 'lav', rot=(0, sx * 0.4, 0))
        sphere((sx * 0.35, 0.03, -0.35), (0.28, 0.08, 0.3), 'roseL', rot=(0, -sx * 0.3, 0))
        sphere((sx * 0.5, -0.05, 0.3), 0.08, 'white', 0.3, 0.6)
        tube([(sx * 0.03, 0, 0.55), (sx * 0.12, 0, 0.8), (sx * 0.22, 0, 0.88)], 0.015, 'plum')
    sphere((0, -0.05, 0), (0.12, 0.12, 0.6), 'plum')
    face(0, 0.38, -0.12, 0.25, blush=False, eye='white')


def s_fire():
    puffy([(0, 0.95), (0.55, 0.1), (0.48, -0.5), (0, -0.75), (-0.48, -0.5), (-0.55, 0.1), (-0.2, 0.35)], 'orange', 0.1, 0.16, sharp=(0,), coat=0.3)
    puffy([(0, 0.4), (0.3, -0.15), (0, -0.45), (-0.3, -0.15)], 'honey', 0.02, 0.08, loc=(0, -0.28, -0.25), sharp=(0,))
    face(0, -0.25, -0.38, 0.5, blush=False)


def s_gift():
    box((0, 0, -0.25), (1.3, 1.0, 0.95), 'lav', 0.1)
    box((0, 0, 0.3), (1.45, 1.1, 0.3), 'lavL', 0.08)
    box((0, 0, -0.1), (0.22, 1.15, 1.3), 'rose', 0.05)
    for sx in (-1, 1):
        torus((sx * 0.22, 0, 0.62), 0.2, 0.07, 'rose', rot=(math.pi / 2, sx * 0.5, 0))
    face(0.35, -0.28, -0.52, 0.45)


def s_house():
    box((0, 0, -0.35), (1.3, 0.9, 1.0), 'cream', 0.1)
    puffy([(-0.95, 0), (0.95, 0), (0, 0.75)], 'rose', 0.42, 0.08, loc=(0, 0, 0.12), sharp=(0, 1, 2))
    box((0.25, -0.45, -0.55), (0.32, 0.06, 0.55), 'brown', 0.06)
    box((-0.32, -0.45, -0.28), (0.3, 0.05, 0.3), 'sky', 0.05)
    heart((0, -0.45, 0.4), 'white', 0.14)


def s_dice():
    box((0, 0, 0), (1.3, 1.3, 1.3), 'white', 0.28, rot=(0, 0, 0.0))
    o = bpy.context.object
    o.rotation_euler = (0.32, 0.18, 0.55)
    bpy.context.view_layer.update()
    pips = [(-0.33, -0.66, 0.33), (0.33, -0.66, -0.33), (0, -0.66, 0), (-0.33, -0.66, -0.33), (0.33, -0.66, 0.33), (-0.2, 0.2, 0.66), (0.2, -0.2, 0.66)]
    for i, local in enumerate(pips):
        p = o.matrix_world @ Vector(local)
        d = sphere(p, 0.12, 'rose' if i < 5 else 'lavD', 0.3, 0.6)
        d.rotation_euler = o.rotation_euler
        d.scale = (0.12, 0.05, 0.12) if i < 5 else (0.12, 0.12, 0.05)


def s_cake():
    cyl((0, 0, -0.45), 0.8, 0.45, 'peachL', bevel=0.1)
    cyl((0, 0, -0.05), 0.6, 0.4, 'cream', bevel=0.1)
    for i in range(10):
        a = i * 2 * math.pi / 10
        sphere((math.cos(a) * 0.62, math.sin(a) * 0.62, 0.12), 0.1, 'rose')
    cyl((0, 0, 0.35), 0.06, 0.35, 'sky', bevel=0.02)
    puffy([(0, 0.2), (0.08, 0), (0, -0.1), (-0.08, 0)], 'honey', 0.02, 0.05, loc=(0, 0, 0.66), sharp=(0,), coat=0.3)
    sphere((0.15, -0.68, -0.55), 0.01, 'white')
    face(0, -0.45, -0.82, 0.55)


def s_plane():
    sphere((0, 0, 0), (0.95, 0.3, 0.3), 'white', rot=(0, -0.35, 0))
    puffy([(-0.1, 0), (0.25, 0), (0.0, -0.75), (-0.25, -0.75)], 'sky', 0.02, 0.06, loc=(-0.02, -0.02, 0.05), rot=-0.35)
    puffy([(-0.6, 0), (-0.4, 0), (-0.55, 0.45), (-0.7, 0.45)], 'skyD', 0.02, 0.05, loc=(0, 0, 0.05), rot=-0.35)
    for i in range(3):
        sphere((0.25 - i * 0.22, -0.28, 0.05 + i * 0.08), 0.055, 'skyD', 0.2, 0.8)
    for i in range(3):
        sphere((-0.75 - i * 0.18, 0.1, -0.45 - i * 0.12), 0.08 - i * 0.015, 'cloud')


def s_sprout():
    tube([(0, 0, -0.75), (0, 0, -0.1)], 0.06, 'greenD')
    for sx in (-1, 1):
        puffy([(0, 0), (0.35, 0.25), (0.75, 0.25), (0.5, -0.12)], 'green', 0.03, 0.08, loc=(0, 0, -0.1), rot=0 if sx > 0 else math.pi, scale=0.95)
    cyl((0, 0, -0.75), 0.42, 0.3, 'brown', bevel=0.08)
    face(0, -0.78, -0.45, 0.5)


def s_ring():
    torus((0, 0, -0.2), 0.55, 0.11, 'gold', rough=0.2, coat=0.8)
    puffy([(0, -0.35), (0.35, 0.05), (0.2, 0.25), (-0.2, 0.25), (-0.35, 0.05)], 'lavL', 0.06, 0.08, loc=(0, -0.05, 0.48), sharp=range(5), rough=0.1, coat=1.0)
    sparkle((0.5, -0.1, 0.75), 0.18, 'white')


def s_trophy():
    cone((0, 0, 0.3), 0.6, 0.28, 0.7, 'gold', rot=(math.pi, 0, 0), bevel=0.06)
    for sx in (-1, 1):
        torus((sx * 0.6, 0, 0.35), 0.2, 0.06, 'gold', rot=(math.pi / 2, 0, 0), rough=0.25, coat=0.8)
    tube([(0, 0, -0.05), (0, 0, -0.45)], 0.09, 'gold')
    box((0, 0, -0.65), (0.8, 0.5, 0.3), 'brown', 0.08)
    puffy(star_pts(5, 0.2, 0.1), 'cream', 0.02, 0.04, loc=(0, -0.42, 0.32))
    face(0, 0.22, -0.4, 0.4, blush=False)


def s_crown():
    puffy([(-0.8, -0.35), (0.8, -0.35), (0.85, 0.45), (0.42, 0.05), (0, 0.6), (-0.42, 0.05), (-0.85, 0.45)], 'gold', 0.12, 0.1, sharp=range(7), coat=0.6)
    for x, z in ((-0.85, 0.5), (0, 0.66), (0.85, 0.5)):
        sphere((x, 0, z), 0.12, 'rose', 0.2, 0.9)
    for x in (-0.4, 0.0, 0.4):
        sphere((x, -0.22, -0.18), 0.09, 'lav' if x else 'sky', 0.2, 0.9)


def s_link():
    torus((-0.3, 0, 0.0), 0.38, 0.12, 'lav', rot=(math.pi / 2, 0, 0.4))
    torus((0.3, 0, 0.0), 0.38, 0.12, 'rose', rot=(0.5, 0.3, 0))
    heart((0, -0.4, 0.55), 'red', 0.2)


def s_calendar():
    box((0, 0, -0.1), (1.4, 0.25, 1.35), 'white', 0.12)
    box((0, -0.03, 0.42), (1.42, 0.27, 0.35), 'rose', 0.1)
    for sx in (-0.35, 0.35):
        cyl((sx, -0.05, 0.62), 0.07, 0.3, 'plum', bevel=0.02)
    heart((0, -0.18, -0.25), 'rose', 0.38)


def s_moonhalf():
    sphere((0, 0, 0), (0.85, 0.5, 0.85), 'honeyL')
    puffy([(0, -0.85), (0.45, -0.6), (0.6, 0), (0.45, 0.6), (0, 0.85)], 'lavD', 0.05, 0.06, loc=(0.02, -0.44, 0), sharp=(0, 4))
    face(-0.35, 0.0, -0.48, 0.5, 'sleep')


def s_fullmoon():
    sphere((0, 0, 0), (0.85, 0.6, 0.85), 'honeyL')
    for x, z, r in ((0.35, 0.35, 0.12), (0.45, -0.35, 0.09), (-0.5, 0.45, 0.07)):
        sphere((x, -0.55, z), (r, 0.04, r), 'honey', 0.6, 0.0)
    face(0, -0.05, -0.6, 0.75, 'sleep')


def s_beach():
    sphere((0, 0.1, -0.9), (1.0, 0.6, 0.35), 'honeyL')
    tube([(0.15, 0, -0.6), (0.05, 0, 0.0), (-0.15, 0, 0.45)], 0.08, 'brown')
    for i in range(5):
        a = math.pi * (0.1 + i * 0.2)
        sphere((-0.15 + math.cos(a) * 0.35, 0, 0.5 + math.sin(a) * 0.12), (0.38, 0.06, 0.1), 'green', rot=(0, -a + math.pi / 2 if i < 2 else -a - math.pi / 2, 0))
    sphere((0.55, -0.1, -0.55), 0.18, 'rose', 0.3, 0.6)
    sphere((-0.6, -0.3, 0.6), 0.18, 'honey')


def s_sunset():
    sphere((0, 0.15, -0.05), (0.62, 0.4, 0.62), 'orange')
    box((0, -0.15, -0.5), (1.8, 0.4, 0.75), 'sky', 0.1)
    for z in (-0.35, -0.6):
        tube([(-0.6, -0.36, z), (-0.3, -0.37, z + 0.05), (0, -0.36, z), (0.3, -0.37, z + 0.05), (0.6, -0.36, z)], 0.025, 'white')
    face(0, 0.25, -0.24, 0.6, 'closed')


def s_mountain():
    cone((-0.35, 0.1, -0.2), 0.7, 0.05, 1.1, 'lav', bevel=0.08)
    cone((0.35, -0.1, -0.35), 0.6, 0.05, 0.85, 'lavD', bevel=0.08)
    cone((-0.35, -0.05, 0.25), 0.22, 0.03, 0.2, 'white', bevel=0.04)
    cone((0.35, -0.25, -0.05), 0.18, 0.03, 0.16, 'white', bevel=0.04)
    face(0.35, -0.5, -0.55, 0.45)


def s_teddy():
    for sx in (-1, 1):
        sphere((sx * 0.5, 0.05, 0.55), 0.22, 'brown')
        sphere((sx * 0.5, -0.1, 0.55), (0.12, 0.05, 0.12), 'tan')
    sphere((0, 0, 0.0), (0.72, 0.55, 0.65), 'brown')
    sphere((0, -0.5, -0.15), (0.28, 0.12, 0.2), 'tan')
    sphere((0, -0.62, -0.08), (0.07, 0.04, 0.05), 'ink', 0.2, 1.0)
    face(0, 0.08, -0.5, 0.7)


def s_bow():
    for sx in (-1, 1):
        puffy([(0, 0), (0.75, 0.42), (0.85, -0.38)], 'rose', 0.08, 0.14, sharp=(0,), loc=(0, 0, 0.1), rot=0 if sx > 0 else math.pi)
        tube([(sx * 0.08, -0.05, -0.05), (sx * 0.3, -0.05, -0.55), (sx * 0.45, -0.05, -0.75)], 0.07, 'berry')
    sphere((0, -0.15, 0.1), (0.2, 0.18, 0.22), 'berry')


def s_rainbow():
    for i, col in enumerate(('rose', 'peach', 'honey', 'mint', 'sky', 'lav')):
        r = 0.85 - i * 0.12
        pts = [(math.cos(a) * r, 0, math.sin(a) * r - 0.2) for a in [math.pi * k / 10 for k in range(11)]]
        tube(pts, 0.065, col)
    cloud((-0.75, -0.25, -0.3), 0.4, faced=False)
    cloud((0.75, -0.25, -0.3), 0.4, faced=False)


def s_candle():
    cyl((0, 0, -0.3), 0.38, 1.0, 'cream', bevel=0.1)
    tube([(0, 0, 0.2), (0, 0, 0.33)], 0.02, 'ink')
    puffy([(0, 0.35), (0.16, 0.0), (0, -0.15), (-0.16, 0)], 'honey', 0.03, 0.07, loc=(0, 0, 0.5), sharp=(0,), coat=0.3)
    face(0, -0.35, -0.4, 0.5)


def s_leaf():
    puffy([(0, -0.95), (0.55, -0.3), (0.5, 0.45), (0, 0.95), (-0.5, 0.45), (-0.55, -0.3)], 'green', 0.04, 0.1, sharp=(0, 3), rot=-0.5)
    tube([(0.45, -0.07, -0.8), (-0.35, -0.08, 0.6)], 0.025, 'greenD')


def s_pasta():
    cyl((0, 0, -0.45), 0.85, 0.25, 'white', bevel=0.12)
    for i in range(7):
        a = i * 0.9
        torus((math.cos(a) * 0.25, -0.1, -0.05 + (i % 3) * 0.08), 0.32, 0.05, 'honeyL', rot=(math.pi / 2 + 0.3 * math.sin(a), 0.4 * math.cos(a), 0))
    for x, z in ((-0.2, 0.2), (0.25, 0.12), (0, 0.32)):
        sphere((x, -0.3, z), 0.13, 'red')
    sphere((0.1, -0.35, 0.42), (0.15, 0.04, 0.08), 'green')


def s_masks():
    puffy(circle_pts(0.5, 8, 1, 1.15), 'lavL', 0.06, 0.1, loc=(-0.32, 0.05, 0.12), rot=0.25)
    face(-0.32, 0.12, -0.12, 0.55, 'closed', blush=True)
    puffy(circle_pts(0.5, 8, 1, 1.15), 'roseL', 0.06, 0.1, loc=(0.35, -0.25, -0.15), rot=-0.25)
    face(0.35, -0.15, -0.43, 0.55, 'sleep', blush=True)


def s_compass():
    cyl((0, 0, 0), 0.85, 0.25, 'gold', rot=(math.pi / 2, 0, 0), bevel=0.08)
    cyl((0, -0.05, 0), 0.7, 0.2, 'cream', rot=(math.pi / 2, 0, 0), bevel=0.04)
    puffy([(0, 0.6), (0.14, 0), (0, -0.6), (-0.14, 0)], 'red', 0.02, 0.04, loc=(0, -0.2, 0), rot=-0.6, sharp=(0, 2))
    sphere((0, -0.24, 0), 0.07, 'gold', 0.2, 0.9)


def s_hundred():
    for i, x in enumerate((-0.62, 0.0, 0.58)):
        if i == 0:
            tube([(x - 0.1, -0.05, 0.3), (x + 0.05, -0.05, 0.45), (x + 0.05, -0.05, -0.4)], 0.09, 'red', smooth=False)
        else:
            torus((x, -0.05, 0.02), 0.25, 0.09, 'red', rot=(math.pi / 2, 0, 0))
            bpy.context.object.scale = (0.85, 1, 1.5)
    for z in (-0.55, -0.72):
        tube([(-0.7, -0.05, z), (0, -0.05, z - 0.04), (0.75, -0.05, z)], 0.05, 'red')


def s_galaxy():
    sphere((0, 0, 0), (0.6, 0.45, 0.6), 'lavD', 0.3, 0.6)
    torus((0, 0, 0), 0.85, 0.07, 'roseL', rot=(1.3, 0.3, 0.35))
    for x, z, s in ((-0.75, 0.65, 0.2), (0.7, -0.7, 0.16), (0.75, 0.55, 0.12)):
        sparkle((x, -0.2, z), s, 'honey')
    face(0, 0.0, -0.45, 0.6, blush=True, eye='ink')


def s_map():
    pts = [(-0.85, -0.6), (-0.3, -0.75), (0.3, -0.6), (0.85, -0.75), (0.85, 0.6), (0.3, 0.75), (-0.3, 0.6), (-0.85, 0.75)]
    puffy(pts, 'cream', 0.03, 0.06, sharp=range(8))
    tube([(-0.6, -0.12, -0.35), (-0.2, -0.12, 0.0), (0.1, -0.12, -0.25), (0.45, -0.12, 0.2)], 0.025, 'rose')
    heart((0.5, -0.15, 0.35), 'red', 0.2)
    sphere((-0.3, -0.1, 0.35), (0.22, 0.03, 0.15), 'mint', 0.6, 0.0)


def s_envelope():
    box((0, 0, 0), (1.6, 0.25, 1.05), 'sky', 0.12)
    tube([(-0.72, -0.14, 0.42), (0, -0.16, -0.12), (0.72, -0.14, 0.42)], 0.035, 'white', smooth=False)


def s_ticket():
    box((0, 0, 0), (1.6, 0.25, 0.85), 'honeyL', 0.12, rot=(0, 0.2, 0))
    for sx in (-1, 1):
        sphere((sx * 0.78, -0.1, sx * 0.16), 0.13, 'white')
    heart((0, -0.18, 0.0), 'rose', 0.3)


def s_dizzy():
    puffy(star_pts(5, 0.55, 0.3), 'honey', 0.06, 0.1, loc=(0.25, -0.05, 0.2), coat=0.3)
    pts = [(math.cos(a) * (0.35 + a * 0.08) - 0.25, 0, math.sin(a) * (0.35 + a * 0.08) * 0.6 - 0.15) for a in [k * 0.4 for k in range(16)]]
    tube(pts, 0.05, 'lav')


def s_tree():
    tube([(0, 0, -0.85), (0, 0, -0.2)], 0.12, 'brown')
    cloud((0, 0, 0.25), 0.85, color='green', kind='happy')


def s_city():
    for x, h, col in ((-0.5, 1.0, 'lav'), (0.0, 1.4, 'sky'), (0.5, 0.85, 'roseL')):
        box((x, 0, -0.85 + h / 2), (0.45, 0.4, h), col, 0.08)
        for k in range(int(h / 0.3)):
            box((x, -0.21, -0.65 + k * 0.28), (0.2, 0.02, 0.1), 'honeyL', 0.02)


def s_wheel():
    torus((0, 0, 0.15), 0.72, 0.06, 'rose')
    for i in range(8):
        a = i * math.pi / 4
        tube([(0, 0, 0.15), (math.cos(a) * 0.7, 0, 0.15 + math.sin(a) * 0.7)], 0.025, 'roseL')
        cyl((math.cos(a) * 0.72, -0.08, 0.15 + math.sin(a) * 0.72), 0.12, 0.12, ['sky', 'honey', 'mint', 'lav'][i % 4], rot=(math.pi / 2, 0, 0))
    for sx in (-1, 1):
        tube([(0, 0.05, 0.15), (sx * 0.45, 0.05, -0.85)], 0.05, 'plum')


def s_notes():
    for x, z, col in ((-0.35, -0.3, 'lavD'), (0.45, -0.1, 'rose')):
        sphere((x, 0, z), (0.24, 0.18, 0.18), col, rot=(0, 0.4, 0))
        tube([(x + 0.2, 0, z + 0.05), (x + 0.2, 0, z + 0.85)], 0.04, col)
    tube([(-0.15, 0, 0.55), (0.65, 0, 0.75)], 0.07, 'plum')


def s_canoe():
    sphere((0, 0, -0.35), (0.95, 0.35, 0.22), 'peach')
    tube([(-0.2, -0.05, -0.2), (0.45, -0.05, 0.75)], 0.04, 'brown')
    sphere((0.53, -0.05, 0.85), (0.08, 0.05, 0.16), 'brown', rot=(0, 0.6, 0))
    for x in (-0.6, 0.0, 0.6):
        tube([(x - 0.25, -0.3, -0.62), (x, -0.32, -0.58), (x + 0.25, -0.3, -0.62)], 0.03, 'sky')


def s_shell():
    for i in range(7):
        a = math.pi * (0.15 + i * 0.7 / 6)
        sphere((math.cos(a) * 0.35, 0.0, math.sin(a) * 0.35 - 0.35), (0.13, 0.15, 0.6), 'peachL', rot=(0, -a + math.pi / 2, 0))
    sphere((0, -0.05, -0.55), (0.3, 0.15, 0.15), 'peach')
    face(0, -0.0, -0.25, 0.45)


def s_cherry():
    for dx in (-0.4, 0.38):
        sphere((dx, 0, -0.35), 0.38, 'red', 0.3, 0.6)
        tube([(dx, 0, 0.0), (dx * 0.4 + 0.05, 0, 0.5), (0.1, 0, 0.75)], 0.03, 'greenD')
    sphere((0.3, 0, 0.75), (0.25, 0.06, 0.1), 'green', rot=(0, -0.3, 0))
    face(-0.4, -0.4, -0.38, 0.45)


STICKERS = {
    'heart': (s_heart, '❤️ ❤ ♥️ 🫶'),
    'hearts': (s_hearts2, '💞 💕'),
    'heartface': (s_heartface, '💖 🥰'),
    'letter': (s_letter, '💌'),
    'hug': (s_hug, '🤗'),
    'kiss': (s_kiss, '💋 😘'),
    'thought': (s_thought, '💭'),
    'star': (s_star, '🌟 ⭐'),
    'miss': (s_miss, '🥺 🥹'),
    'tulip': (s_tulip, '🌷 🌸'),
    'laugh': (s_laugh, '😂'),
    'sun': (s_sun, '☀️ ☀'),
    'suncloud': (s_suncloud, '🌤️ 🌤'),
    'cloud': (s_cloud, '☁️ ☁'),
    'rain': (s_rain, '🌧️ 🌧'),
    'storm': (s_storm, '⛈️ ⛈'),
    'sparkles': (s_sparkles, '✨'),
    'glasses': (s_glasses, '🥂 🍷'),
    'shooting': (s_shooting, '🌠'),
    'pin': (s_pin, '📍'),
    'moon': (s_moon, '🌙'),
    'strawberry': (s_strawberry, '🍓'),
    'sunflower': (s_sunflower, '🌻'),
    'cat': (s_cat, '🐱'),
    'dog': (s_dog, '🐶'),
    'coffee': (s_coffee, '☕'),
    'balloon': (s_balloon, '🎈'),
    'butterfly': (s_butterfly, '🦋'),
    'fire': (s_fire, '🔥'),
    'gift': (s_gift, '🎁'),
    'house': (s_house, '🏡 🏠'),
    'dice': (s_dice, '🎲'),
    'cake': (s_cake, '🎂 🧁 🍰'),
    'plane': (s_plane, '✈️ ✈'),
    'sprout': (s_sprout, '🌱'),
    'ring': (s_ring, '💍'),
    'trophy': (s_trophy, '🏆'),
    'crown': (s_crown, '👑'),
    'link': (s_link, '🔗'),
    'calendar': (s_calendar, '📅'),
    'moonhalf': (s_moonhalf, '🌗'),
    'fullmoon': (s_fullmoon, '🌕'),
    'beach': (s_beach, '🏖️ 🏖'),
    'sunset': (s_sunset, '🌅'),
    'mountain': (s_mountain, '🏔️ 🏔 ⛰️ ⛰'),
    'teddy': (s_teddy, '🧸'),
    'bow': (s_bow, '🎀'),
    'rainbow': (s_rainbow, '🌈'),
    'candle': (s_candle, '🕯️ 🕯'),
    'leaf': (s_leaf, '🌿'),
    'pasta': (s_pasta, '🍝'),
    'masks': (s_masks, '🎭'),
    'compass': (s_compass, '🧭'),
    'hundred': (s_hundred, '💯'),
    'galaxy': (s_galaxy, '🌌'),
    'map': (s_map, '🗺️ 🗺'),
    'envelope': (s_envelope, '✉️ ✉'),
    'ticket': (s_ticket, '🎟️ 🎟'),
    'dizzy': (s_dizzy, '💫'),
    'tree': (s_tree, '🌲 🌳'),
    'city': (s_city, '🏙️ 🏙'),
    'wheel': (s_wheel, '🎡'),
    'notes': (s_notes, '🎶 🎵'),
    'canoe': (s_canoe, '🛶'),
    'shell': (s_shell, '🐚'),
    'cherry': (s_cherry, '🍒'),
}


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    # No denoiser in Ubuntu's Blender: enough samples, then halved in post.
    sc.cycles.samples = 128
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.02
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = 384
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = hex_rgb('#FFF1F5')
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.55
    sc.world = w
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.35
    cam.location = (0, -10, 0)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, loc, energy, size, col in (('key', (-3, -5, 4), 900, 4, '#FFF6EE'), ('fill', (4, -4, 0), 300, 5, '#F2EEFF'), ('rim', (1, 4, 4), 500, 3, '#FFFFFF')):
        L = bpy.data.lights.new(name, 'AREA')
        L.energy, L.size = energy, size
        L.color = hex_rgb(col)[:3]
        o = bpy.data.objects.new(name, L)
        o.location = loc
        d = Vector((0, 0, 0)) - Vector(loc)
        o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.collection.objects.link(o)
    return {cam.name} | {'key', 'fill', 'rim'}


def clear(keep):
    for o in list(bpy.data.objects):
        if o.name not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for cu in list(bpy.data.curves):
        if cu.users == 0:
            bpy.data.curves.remove(cu)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)


def main():
    import json
    import os
    os.makedirs(OUT, exist_ok=True)
    keep = setup()
    manifest = {}
    for name, (fn, emojis) in STICKERS.items():
        manifest[name] = emojis.split()
        if ONLY and name not in ONLY:
            continue
        clear(keep)
        fn()
        bpy.context.scene.render.filepath = os.path.join(OUT, f'{name}.png')
        bpy.ops.render.render(write_still=True)
        print('rendered', name, flush=True)
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=1)


main()
