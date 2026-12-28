"""Shared Blender helpers: fast meshes from numpy, and flat renders of colour, normal, roughness, height and occlusion."""
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np

F = np.float32


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    gpu(sc)
    sc.view_settings.view_transform = 'Raw'
    sc.render.use_persistent_data = True  # keeps the geometry on the card from one map to the next
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.image_settings.color_depth = '32'
    return sc


def gpu(sc):
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            found = [d for d in prefs.devices if d.type == kind]
            if found:
                for d in prefs.devices:
                    d.use = d.type == kind
                sc.cycles.device = 'GPU'
                return
        except TypeError:
            continue
    print('no GPU: rendering on the processor')


def srgb(*rgb):
    c = np.array(rgb, dtype=F) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def to_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def mesh(name, verts, faces, tint=None, rough=0.8, smooth=True, mat=None, uv=None):
    """verts (n,3); faces (m,3) or (m,4); tint per vertex (n,3) or one colour."""
    me = bpy.data.meshes.new(name)
    verts, faces = np.asarray(verts, F), np.asarray(faces, np.int32)
    k = faces.shape[1]
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(faces), smooth))
    me.update(calc_edges=True)
    n = len(verts)
    t = np.ones((n, 4), F)
    t[:, :3] = 0.8 if tint is None else tint
    me.attributes.new('tint', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', t.ravel())
    me.attributes.new('rough', 'FLOAT', 'POINT').data.foreach_set('value', np.broadcast_to(np.asarray(rough, F), n).astype(F).copy())
    if uv is not None:
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, F)[faces.ravel()].ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def map_material(ao=0.1):
    """One material that shows, as plain light, whichever map `mode` asks for."""
    m = bpy.data.materials.new('maps')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    new = lambda t, **k: _set(nt.nodes.new(t), k)
    out = new('ShaderNodeOutputMaterial')
    em = new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    tint = new('ShaderNodeAttribute', attribute_name='tint')
    rough = new('ShaderNodeAttribute', attribute_name='rough')
    geo = new('ShaderNodeNewGeometry')
    occ = new('ShaderNodeAmbientOcclusion', samples=16)
    occ.inputs['Distance'].default_value = ao
    m['links'] = 0

    def show(mode):
        for link in list(em.inputs[0].links):
            nt.links.remove(link)
        nt.links.new({'albedo': tint.outputs['Color'], 'rough': rough.outputs['Fac'], 'normal': geo.outputs['Normal'], 'height': geo.outputs['Position'], 'ao': occ.outputs['Color']}[mode], em.inputs[0])

    return m, show


def _set(node, props):
    for k, v in props.items():
        setattr(node, k, v)
    return node


def camera(size, height=5.0, x=0.0, y=0.0):
    """Looks straight down on a square of `size` metres centred on (x, y)."""
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = size
    cam.clip_end = 50
    ob = bpy.data.objects.new('cam', cam)
    ob.location = (x, y, height)
    bpy.context.collection.objects.link(ob)
    bpy.context.scene.camera = ob
    return ob


def shot(path, res, spp, transparent=False):
    sc = bpy.context.scene
    sc.render.resolution_x = sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.cycles.samples = spp
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.cycles.max_bounces = 1
    sc.cycles.transparent_max_bounces = 32
    sc.cycles.filter_width = 1.2
    sc.render.film_transparent = transparent
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(str(path))
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty(res * res * 4, F)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    return a.reshape(res, res, 4)  # row 0 is the bottom


def png(path, a):
    """Saves a (h, w, 3 or 4) array of 0..1 values; row 0 first in the file."""
    h, w = a.shape[:2]
    im = bpy.data.images.new('out', w, h, alpha=a.shape[2] == 4, float_buffer=False)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    full = np.ones((h, w, 4), F)
    full[..., :a.shape[2]] = a
    im.pixels.foreach_set(np.clip(full[::-1], 0, 1).ravel())
    im.filepath_raw = str(path)
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


def bake_tile(folder, name, size, show, res=1024, spp=64, ao_power=1.0, normal_strength=1.0):
    folder = Path(folder)
    tmp = folder / f'_{name}.exr'
    out = {}
    for mode in ('albedo', 'normal', 'rough', 'height', 'ao'):
        show(mode)
        start = time.time()
        out[mode] = shot(tmp, res, 96 if mode == 'ao' else spp)[..., :3]
        print(f'  {name} {mode}: {time.time() - start:.1f} s', flush=True)
    tmp.unlink(missing_ok=True)
    n = out['normal']
    n[..., :2] *= normal_strength
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    z = out['height'][..., 2]
    lo, hi = np.percentile(z, 0.5), np.percentile(z, 99.7)
    png(folder / f'{name}_a.png', to_srgb(out['albedo']))
    png(folder / f'{name}_n.png', np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, out['rough'][..., 0]], -1))
    png(folder / f'{name}_h.png', np.stack([np.clip(out['ao'][..., 0], 0, 1) ** ao_power, np.clip((z - lo) / (hi - lo), 0, 1), np.zeros_like(z)], -1))
    print(f'TILE {name}: height {(hi - lo) * 1000:.0f} mm, albedo {to_srgb(out["albedo"]).mean((0, 1)).round(2)}', flush=True)


# ─────────────────────────────── shapes in bulk
def wrapped(size, reach, *arrays):
    """Repeats what crosses the border of the tile on the other side. The first array holds positions (n, 2+)."""
    p = arrays[0]
    parts = [[a] for a in arrays]
    h = size / 2
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            if not ox and not oy:
                continue
            q = p.copy()
            q[:, 0] += ox * size
            q[:, 1] += oy * size
            keep = (np.abs(q[:, 0]) < h + reach) & (np.abs(q[:, 1]) < h + reach)
            parts[0].append(q[keep])
            for i, a in enumerate(arrays[1:], 1):
                parts[i].append(a[keep])
    return [np.concatenate(x) for x in parts]


def ribbons(root, yaw, lean, curl, length, width, twist, base, tip, seg=6, fold=0.35, taper=1.6, mid=None):
    """Blades, straws and needles: strips of three points across, bent along their length."""
    n = len(root)
    s = np.linspace(0, 1, seg + 1, dtype=F)
    ang = lean[:, None] + curl[:, None] * s[None]
    ds = length[:, None] / seg
    out = np.concatenate([np.zeros((n, 1), F), np.cumsum(np.cos(ang[:, :-1]) * ds, 1)], 1)
    up = np.concatenate([np.zeros((n, 1), F), np.cumsum(np.sin(ang[:, :-1]) * ds, 1)], 1)
    dx, dy = np.cos(yaw)[:, None], np.sin(yaw)[:, None]
    c = np.stack([root[:, 0:1] + dx * out, root[:, 1:2] + dy * out, root[:, 2:3] + up], -1)
    tw = twist[:, None] * s[None]
    side = np.stack([-dy * np.cos(tw), dx * np.cos(tw), np.sin(tw)], -1)
    nrm = np.stack([-np.sin(ang) * dx, -np.sin(ang) * dy, np.cos(ang)], -1)
    w = width[:, None] * np.maximum(1 - s[None] ** taper, 0.02) * np.minimum(1, 0.55 + s[None] * 3)
    p = np.stack([c - side * w[..., None] * 0.5 + nrm * w[..., None] * fold * 0.5, c, c + side * w[..., None] * 0.5 + nrm * w[..., None] * fold * 0.5], 2)
    t = s[None, :, None]
    col = base[:, None, :] * (1 - t) + tip[:, None, :] * t
    if mid is not None:
        col = np.where(t < 0.5, base[:, None] * (1 - 2 * t) + mid[:, None] * 2 * t, mid[:, None] * (2 - 2 * t) + tip[:, None] * (2 * t - 1))
    col = np.repeat(col[:, :, None, :], 3, 2)
    col[:, :, 1] *= 0.86
    k = np.arange(seg)
    quad = np.concatenate([np.stack([k * 3 + a, k * 3 + a + 1, k * 3 + a + 4, k * 3 + a + 3], 1) for a in (0, 1)])
    faces = (quad[None] + (np.arange(n) * (seg + 1) * 3)[:, None, None]).reshape(-1, 4)
    return p.reshape(-1, 3), faces, col.reshape(-1, 3)


def ico(sub):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=sub, radius=1)
    ob = bpy.context.object
    v = np.empty(len(ob.data.vertices) * 3, F)
    ob.data.vertices.foreach_get('co', v)
    f = np.empty(len(ob.data.polygons) * 3, np.int32)
    ob.data.loops.foreach_get('vertex_index', f)
    bpy.data.objects.remove(ob, do_unlink=True)
    return v.reshape(-1, 3), f.reshape(-1, 3)


def rotations(yaw, pitch, roll):
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    return np.stack([np.stack([cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr], -1), np.stack([sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr], -1), np.stack([-sp, cp * sr, cp * cr], -1)], 1).astype(F)


def pebbles(rng, pos, size, color, sub=2, flat=0.6, lumps=0.22):
    """Rounded stones, each one different."""
    v, f = ico(sub)
    n = len(pos)
    d = np.ones((n, len(v)), F)
    for _ in range(5):
        a = rng.normal(size=(n, 3)).astype(F) * 1.6
        ph = rng.random((n, 1)).astype(F) * 6.28
        d += np.sin(a @ v.T + ph) * lumps * 0.4
    sc = np.stack([np.ones(n), 0.65 + rng.random(n) * 0.35, flat * (0.7 + rng.random(n) * 0.5)], 1).astype(F)
    p = v[None] * d[..., None] * sc[:, None] * size[:, None, None]
    r = rotations(rng.random(n) * 6.28, (rng.random(n) - 0.5) * 0.5, (rng.random(n) - 0.5) * 0.5)
    p = np.einsum('nij,nkj->nki', r, p) + pos[:, None]
    shade = 1 + (d - 1) * 0.9
    c = color[:, None] * shade[..., None]
    faces = (f[None] + (np.arange(n) * len(v))[:, None, None]).reshape(-1, 3)
    return p.reshape(-1, 3), faces, c.reshape(-1, 3)


def leaf_outline(kind, n=20):
    """Half widths along a leaf of length 1."""
    s = np.linspace(0, 1, n + 1, dtype=F)
    if kind == 'oak':
        w = 0.30 * np.sin(np.pi * s**0.85) ** 0.8 * (0.72 + 0.28 * np.cos(s * 6.28 * 4.2 + 2.4))
    elif kind == 'beech':
        w = 0.29 * np.sin(np.pi * s**0.8) ** 0.85 * (1 + 0.03 * np.cos(s * 6.28 * 9))
    elif kind == 'long':
        w = 0.15 * np.sin(np.pi * s**0.75) ** 0.9
    elif kind == 'ivy':
        w = np.interp(s, [0, 0.06, 0.2, 0.34, 0.5, 0.66, 1], [0.05, 0.3, 0.42, 0.27, 0.32, 0.18, 0.0]).astype(F)
    else:  # round
        w = 0.36 * np.sin(np.pi * s**0.9) ** 0.7
    w[0] = max(w[0], 0.012)
    w[-1] = 0.004
    return s, w


def leaves(rng, kind, pos, rot, size, color, curl=0.35, cup=0.35, veins=0.16, seg=20, tip=None, stem=0.0):
    """Leaves with a midrib, side veins and a curl. rot (n,3,3) turns x = along the leaf, z = up."""
    s, w = leaf_outline(kind, seg)
    n = len(pos)
    across = np.linspace(-1, 1, 9, dtype=F)
    S, A = np.meshgrid(s, across, indexing='ij')
    x = S
    y = A * w[:, None]
    k1 = (curl * (0.4 + rng.random(n) * 1.2)).astype(F)[:, None, None]
    k2 = (cup * (rng.random(n) * 1.6 - 0.3)).astype(F)[:, None, None]
    wav = (rng.random(n) * 6.28).astype(F)[:, None, None]
    z = -k1 * (S[None] - 0.25) ** 2 * 0.8 + k2 * np.abs(y[None]) ** 1.3 * 1.4 + 0.018 * np.sin(S[None] * 14 + wav) * np.abs(A[None])
    rib = np.exp(-((y / 0.012) ** 2))
    vein = np.exp(-((np.mod((S - np.abs(y) * 0.9) * 9, 1) - 0.5) ** 2) / 0.012) * (np.abs(A) < 0.94)
    z = z - 0.012 * rib[None] - 0.004 * vein[None]
    p = np.stack([np.broadcast_to(x, z.shape), np.broadcast_to(y, z.shape), z], -1).reshape(n, -1, 3) * size[:, None, None]
    p = np.einsum('nij,nkj->nki', rot, p) + pos[:, None]
    light = (1 + veins * (vein * 0.7 + rib * 1.6) + 0.10 * np.cos(A * 3)).reshape(-1)
    c = color[:, None] * light[None, :, None]
    if tip is not None:
        t = (np.clip(np.abs(A) * 0.6 + S * 0.5 - 0.3, 0, 1) ** 1.5).reshape(-1)
        c = c * (1 - t[None, :, None]) + tip[:, None] * light[None, :, None] * t[None, :, None]
    c = c * (1 + rng.normal(size=c.shape[:2])[..., None].astype(F) * 0.05)
    a, b = len(s), len(across)
    i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij')
    q = np.stack([i * b + j, (i + 1) * b + j, (i + 1) * b + j + 1, i * b + j + 1], -1).reshape(-1, 4)
    faces = (q[None] + (np.arange(n) * a * b)[:, None, None]).reshape(-1, 4)
    return p.reshape(-1, 3), faces, c.reshape(-1, 3)


def tube(path, radius, color, sides=8, ply=0, twist=0.0, closed=False):
    """A tube along points (m,3), with twisted strands when `ply` is given."""
    path = np.asarray(path, F)
    m = len(path)
    t = np.gradient(path, axis=0) if not closed else (np.roll(path, -1, 0) - np.roll(path, 1, 0))
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
    ref = np.array([0, 0, 1], F)
    a = np.cross(t, ref)
    bad = np.linalg.norm(a, axis=1) < 1e-3
    a[bad] = np.cross(t[bad], [1, 0, 0])
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(t, a)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]).astype(F)
    th = np.arange(sides, dtype=F) / sides * 2 * np.pi
    r = np.broadcast_to(np.asarray(radius, F), m)[:, None] * np.ones((1, sides), F)
    shade = np.ones((m, sides), F)
    if ply:
        wave = np.abs(np.cos((th[None] * 1.0 + twist * L[:, None]) * ply / 2))
        r = r * (0.80 + 0.24 * wave)
        shade = 0.62 + 0.42 * wave
    p = path[:, None] + r[..., None] * (np.cos(th)[None, :, None] * a[:, None] + np.sin(th)[None, :, None] * b[:, None])
    i, j = np.meshgrid(np.arange(m - 1), np.arange(sides), indexing='ij')
    f = np.stack([i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j], -1).reshape(-1, 4)
    c = np.asarray(color, F).reshape(-1, 3)
    c = np.broadcast_to(c if len(c) == m else c[:1], (m, 3))
    return p.reshape(-1, 3), f, (c[:, None] * shade[..., None]).reshape(-1, 3)


def join(parts):
    """Merges (verts, faces, colours) triples of the same face size."""
    off, V, Q, C = 0, [], [], []
    for v, f, c in parts:
        V.append(v)
        Q.append(f + off)
        C.append(c)
        off += len(v)
    return np.concatenate(V), np.concatenate(Q), np.concatenate(C)


# ─────────────────────────────── repeating noise
def perlin(u, v, fx, fy, seed):
    rng = np.random.default_rng(seed)
    a = rng.random((fy, fx)).astype(F) * 2 * np.pi
    gx, gy = np.cos(a), np.sin(a)
    x, y = u * fx, v * fy
    x0, y0 = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    dx, dy = x - x0, y - y0
    sx, sy = dx**3 * (dx * (dx * 6 - 15) + 10), dy**3 * (dy * (dy * 6 - 15) + 10)
    x0, y0 = x0 % fx, y0 % fy
    x1, y1 = (x0 + 1) % fx, (y0 + 1) % fy
    a0 = (gx[y0, x0] * dx + gy[y0, x0] * dy) * (1 - sx) + (gx[y0, x1] * (dx - 1) + gy[y0, x1] * dy) * sx
    a1 = (gx[y1, x0] * dx + gy[y1, x0] * (dy - 1)) * (1 - sx) + (gx[y1, x1] * (dx - 1) + gy[y1, x1] * (dy - 1)) * sx
    return (a0 * (1 - sy) + a1 * sy) * 1.5


def fbm(u, v, fx, fy, octaves, seed, gain=0.5):
    out, amp, tot = 0, 1.0, 0.0
    for o in range(octaves):
        out = out + amp * perlin(u, v, fx * 2**o, fy * 2**o, seed + o * 17)
        tot += amp
        amp *= gain
    return out / tot


def ground(size, n, height, color, rough, mat, name='ground'):
    """A displaced sheet a little larger than the tile. height(u,v) in metres, color(u,v,h)."""
    m = int(n * 0.06)
    c = np.arange(-m, n + m + 1, dtype=F) / n
    u, v = np.meshgrid(c, c)
    h = height(np.mod(u, 1), np.mod(v, 1))
    p = np.stack([(u - 0.5) * size, (v - 0.5) * size, h], -1).reshape(-1, 3)
    k = len(c)
    i, j = np.meshgrid(np.arange(k - 1), np.arange(k - 1), indexing='ij')
    f = np.stack([i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j], -1).reshape(-1, 4)
    return mesh(name, p, f, color(np.mod(u, 1), np.mod(v, 1), h).reshape(-1, 3), rough, mat=mat)
