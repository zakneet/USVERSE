"""
The two of us: bodies, faces, hair and clothes, ready to be moved by bones.

    blender -b --factory-startup -P tools/art/people.py -- [lo] [names]

Rest pose: arms held a little away from the body. Colours that depend on the
person are written as slots (in the `glow` channel) and painted by the game.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403

SKIN, HAIR, MAIN, DARK, LIGHT, LIPS, BROW, IRIS, DOTS, STRIPES, BEARD = range(1, 12)
ARM = math.radians(42)
UPPER, FORE = 0.245, 0.225
EYE = np.array([0.0495, 1.531, 0.087], F)
ER = 0.0385
# The line between the lips: its height in the middle and how much it curves up.
MOUTH, CURVE = 1.4418, 5.5
# Final proportions: large heads, short legs, like good toys.
HEAD, LEG, NECK = 1.30, 0.86, np.array([0, 1.385, -0.010], F)


ss = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))


def warp(v, headed=False):
    """From modelling proportions to the final ones."""
    v = np.array(v, F)
    y = v[..., 1]
    s = 1 + (HEAD - 1) * (1 if headed else ss(y, 1.345, 1.415))
    v = NECK + (v - NECK) * np.asarray(s, F)[..., None]
    y = v[..., 1]
    v[..., 1] = np.where(y < 0.12, y, np.where(y < 0.90, 0.12 + (y - 0.12) * LEG, y - 0.78 * (1 - LEG)))
    return v


def skeleton(k, raw=True):
    """Joint positions; k is +1 for broad shoulders, -1 for a slighter frame."""
    sx = 0.150 + 0.009 * k
    d = lambda s: np.array([s * math.sin(ARM), -math.cos(ARM), 0])
    out = [('hips', None, (0, 0.90, 0)), ('spine', 'hips', (0, 1.0, 0)), ('chest', 'spine', (0, 1.13, 0)), ('neck', 'chest', (0, 1.335, -0.012)), ('head', 'neck', (0, 1.405, -0.008)), ('eyeL', 'head', EYE), ('eyeR', 'head', EYE * [-1, 1, 1])]
    for n, s in (('L', 1), ('R', -1)):
        a = np.array([s * sx, 1.262, -0.008])
        out += [('arm' + n, 'chest', a), ('fore' + n, 'arm' + n, a + d(s) * UPPER), ('hand' + n, 'fore' + n, a + d(s) * (UPPER + FORE))]
    for n, s in (('L', 1), ('R', -1)):
        out += [('leg' + n, 'hips', (s * 0.086, 0.865, 0)), ('shin' + n, 'leg' + n, (s * 0.09, 0.475, 0.004)), ('foot' + n, 'shin' + n, (s * 0.092, 0.095, -0.012)), ('toe' + n, 'foot' + n, (s * 0.096, 0.03, 0.085))]
    out += [('hairB', 'head', (0, 1.46, -0.10)), ('hairL', 'head', (0.105, 1.46, 0.03)), ('hairR', 'head', (-0.105, 1.46, 0.03))]
    out += [(n, 'hips', (0, 0.955, 0)) for n in ('skF', 'skB', 'skL', 'skR')]
    if raw:
        return [(n, p, np.asarray(x, F)) for n, p, x in out]
    top = ('eyeL', 'eyeR', 'hairB', 'hairL', 'hairR')
    return [(n, p, warp(np.asarray(x, F), n in top)) for n, p, x in out]


BONES = [b[0] for b in skeleton(0)]
B = {n: i for i, n in enumerate(BONES)}


def weights(n, pairs):
    """pairs: [(bone, weight array)], turned into four bones a vertex."""
    W = np.zeros((n, len(BONES)), F)
    for b, w in pairs:
        W[:, B[b]] += np.broadcast_to(np.asarray(w, F), n)
    idx = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, idx, 1)
    return idx.astype(np.uint8), w / np.maximum(w.sum(1, keepdims=True), 1e-9)


class Doll(Model):
    """A model whose pieces follow bones. `rig` gives the weights of the points."""

    headed = False

    def add(self, v, f, mat, slot=0, rig=None, tint=None, uv=None, n=None, rough=1.0, mask=0.0, morphs=None, shade=None, metal=None, glow=None, uvk=1.0):
        v = np.asarray(v, F)
        i, w = weights(len(v), rig(v)) if callable(rig) else weights(len(v), rig)
        tag = np.arange(len(v))
        k0 = len(self.parts)
        if uv is None:
            n = smooth_normals(v, np.asarray(f)) if n is None else n
        self.put(v, f, mat, tint, uv, rough=rough, n=n, vary=0, shade=shade, uvk=uvk, metal=0.0)
        p = self.parts[k0]
        if uv is None:
            # Points were doubled where the drawing changes direction: find each one's origin.
            key = {}
            for q, a in enumerate(v):
                key.setdefault(tuple(np.round(a, 6)), q)
            tag = np.array([key[tuple(np.round(a, 6))] for a in p['v']])
        p['si'], p['sw'] = i[tag], w[tag]
        p['glow'] = np.full(len(tag), slot / 255, F) if glow is None else np.full(len(tag), glow, F)
        m = np.broadcast_to(np.asarray(mask, F), len(v))
        p['metal'] = m[tag].copy() if metal is None else np.full(len(tag), metal, F)
        for name, d in (morphs or {}).items():
            p['morph_' + name] = np.asarray(d, F)[tag] * HEAD
        p['v'] = warp(p['v'], self.headed)
        return self


# ─────────────────────────────── soft shapes
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ell(P, c, r):
    q = (P - np.asarray(c, F)) / np.asarray(r, F)
    k0 = np.linalg.norm(q, axis=-1)
    k1 = np.linalg.norm(q / np.asarray(r, F), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def cap(P, a, b, ra, rb=None):
    a, b = np.asarray(a, F), np.asarray(b, F)
    rb = ra if rb is None else rb
    d = b - a
    t = np.clip(((P - a) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def surface(fn, lo, hi, h, faces):
    """Turns a soft shape into a mesh of about `faces` triangles with exact normals."""
    import bpy
    import openvdb as vdb

    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    X = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), -1).astype(F)
    D = np.empty(n, F)
    for i in range(0, n[0], 24):
        D[i:i + 24] = fn(X[i:i + 24])
    g = vdb.FloatGrid(1.0)
    g.copyFromArray(np.clip(D / h, -4, 4))
    pts, tris, quads = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
    f = np.concatenate([tris.astype(np.int32), tri(quads.astype(np.int32))]) if len(quads) else tris.astype(np.int32)
    v = pts.astype(F) * h + lo
    if faces and len(f) > faces:
        me = bpy.data.meshes.new('s')
        me.from_pydata(v.tolist(), [], f.tolist())
        ob = bpy.data.objects.new('s', me)
        bpy.context.scene.collection.objects.link(ob)
        md = ob.modifiers.new('d', 'DECIMATE')
        md.ratio = faces / len(f)
        md.use_symmetry = False
        e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        e.calc_loop_triangles()
        v = np.empty(len(e.vertices) * 3, F)
        e.vertices.foreach_get('co', v)
        v = v.reshape(-1, 3)
        f = np.empty(len(e.loop_triangles) * 3, np.int32)
        e.loop_triangles.foreach_get('vertices', f)
        f = f.reshape(-1, 3)
        bpy.data.objects.remove(ob)
    e = h * 0.75
    nn = np.stack([fn(v + np.eye(3, dtype=F)[k] * e) - fn(v - np.eye(3, dtype=F)[k] * e) for k in range(3)], 1)
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    fc = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    flip = (fc * nn[f].mean(1)).sum(1) < 0
    f[flip] = f[flip][:, ::-1]
    return v, clean(v, f), nn


def loft(rows, sides, closed_top=False):
    """Skin over a list of (center, x axis, z axis, half width, half depth, power, wrinkle fn)."""
    sides = less(sides)
    th = np.linspace(0, TAU, sides + 1)
    c0, s0 = np.sin(th), np.cos(th)
    P, L = [], [0]
    for i, (c, ex, ez, a, b, p, w) in enumerate(rows):
        q = np.abs(c0) ** p + np.abs(s0) ** p
        r = q ** (-1 / p)
        k = 1 if w is None else 1 + w(th)
        P.append(np.asarray(c, F) + np.outer(c0 * r * a * k, ex) + np.outer(s0 * r * b * k, ez))
        if i:
            L.append(L[-1] + float(np.linalg.norm(np.asarray(c) - np.asarray(rows[i - 1][0]))) + abs(a - rows[i - 1][3]) * 0.6)
    P = np.array(P, F)
    m = len(rows)
    per = np.concatenate([np.zeros((m, 1)), np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2), axis=1)], 1)
    mean = per[:, -1].mean()
    uv = np.stack([np.tile(th / TAU * round(mean / 0.05) * 0.05, (m, 1)), np.repeat(np.array(L)[:, None], sides + 1, 1)], -1)
    i, j = np.meshgrid(np.arange(m - 1), np.arange(sides), indexing='ij')
    s = sides + 1
    q = np.stack([i * s + j, i * s + j + 1, (i + 1) * s + j + 1, (i + 1) * s + j], -1).reshape(-1, 4)
    v = P.reshape(-1, 3)
    f = tri(q)
    cc = np.repeat(np.array([r[0] for r in rows], F), s, 0)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * (v[f[:, 0]] - cc[f[:, 0]])).sum() < 0:
        f = f[:, ::-1]
    n = smooth_normals(v, f)
    for k in range(m):
        t = n[k * s] + n[k * s + sides]
        n[k * s] = n[k * s + sides] = t / max(np.linalg.norm(t), 1e-9)
    return v, f, n, uv.reshape(-1, 2).astype(F)


X, Y, Z = np.eye(3, dtype=F)


def ramp(points):
    """Smooth curve through (position, value) pairs."""
    xs, ys = np.array([p[0] for p in points]), np.array([p[1] for p in points])

    def f(x):
        i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
        t = np.clip((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1)
        m = np.gradient(ys, xs)
        h = xs[i + 1] - xs[i]
        return ys[i] * (2 * t**3 - 3 * t**2 + 1) + h * m[i] * (t**3 - 2 * t**2 + t) + ys[i + 1] * (3 * t**2 - 2 * t**3) + h * m[i + 1] * (t**3 - t**2)

    return f


# ─────────────────────────────── weights by region
def rig_trunk(v):
    y, x = v[:, 1], np.abs(v[:, 0])
    hips = 1 - ss(y, 0.93, 1.03)
    chest = ss(y, 1.05, 1.19)
    spine = 1 - hips - chest
    neck = ss(y, 1.325, 1.375)
    arm = ss(x, 0.115, 0.175) * ss(y, 1.17, 1.24) * 0.45 * (1 - neck)
    leg = (1 - ss(y, 0.80, 0.90)) * ss(x, 0.0, 0.045)  # as the trousers below, or the thighs come through
    L = v[:, 0] > 0
    return [('hips', hips * (1 - leg)), ('spine', spine), ('chest', chest * (1 - neck) * (1 - arm)), ('neck', neck), ('armL', arm * L), ('armR', arm * ~L), ('legL', hips * leg * L), ('legR', hips * leg * ~L)]


def rig_arm(s, sk):
    n = 'L' if s > 0 else 'R'
    a = sk['arm' + n]
    d = np.array([s * math.sin(ARM), -math.cos(ARM), 0], F)

    def f(v):
        t = (v - a) @ d
        w = ss(t, -0.045, 0.055)
        e = ss(t, UPPER - 0.035, UPPER + 0.035)
        h = ss(t, UPPER + FORE - 0.02, UPPER + FORE + 0.02)
        return [('chest', 1 - w), ('arm' + n, w * (1 - e)), ('fore' + n, w * e * (1 - h)), ('hand' + n, w * h)]

    return f


def rig_leg(s):
    n = 'L' if s > 0 else 'R'

    def f(v):
        y, z = v[:, 1], v[:, 2]
        hip = ss(y, 0.80, 0.90)
        knee = 1 - ss(y, 0.44, 0.515)
        foot = 1 - ss(y, 0.085, 0.125)
        toe = foot * ss(z, 0.065, 0.10)
        return [('hips', hip), ('leg' + n, (1 - hip) * (1 - knee)), ('shin' + n, knee * (1 - foot)), ('foot' + n, foot * (1 - toe)), ('toe' + n, toe)]

    return f


HEADW = [('head', 1.0)]


def rig_neck(v):
    h = ss(v[:, 1], 1.355, 1.43)
    c = 1 - ss(v[:, 1], 1.31, 1.35)
    return [('head', h * (1 - c)), ('neck', (1 - h) * (1 - c)), ('chest', c)]


def rig_hair(v):
    t = 1 - ss(v[:, 1], 1.30, 1.50)
    side = ss(v[:, 2], -0.05, 0.02)
    L = v[:, 0] > 0
    return [('head', 1 - t), ('hairB', t * (1 - side)), ('hairL', t * side * L), ('hairR', t * side * ~L)]


# ─────────────────────────────── the head
SEX = 0  # -1 softer, +1 squarer
C = np.array([0, 1.575, -0.012], F)
CR = np.array([0.124, 0.140, 0.138], F)


def head_shape(P):
    a = np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1)
    d = ell(a, C, CR)
    d = smin(d, ell(a, (0, 1.484, 0.026), (0.097 + 0.004 * SEX, 0.102, 0.092)), 0.05)
    d = smin(d, ell(a, (0, 1.408, 0.072), (0.030 + 0.006 * SEX, 0.025, 0.029)), 0.05)
    d = smin(d, ell(a, (0.057, 1.474, 0.068), (0.044, 0.038, 0.040)), 0.04)
    d = smax(d, -ell(a, (0.0515, 1.533, 0.128), (0.041, 0.031, 0.030)), 0.020)
    # The lower lids melt into the cheeks.
    d = smin(d, smax(np.linalg.norm(a - EYE, axis=-1) - ER * 1.028, a[..., 1] - 1.5135, 0.006), 0.026)
    d = smin(d, cap(a, (0, 1.545, 0.110), (0, 1.500, 0.129), 0.0080, 0.0100), 0.022)
    d = smin(d, ell(a, (0, 1.4925, 0.1330), (0.0135 + 0.001 * SEX, 0.0115, 0.0135)), 0.010)
    d = smin(d, ell(a, (0.0112, 1.4885, 0.1245), (0.0072, 0.0064, 0.0085)), 0.008)
    d = smax(d, -ell(a, (0.0062, 1.4835, 0.1305), (0.0034, 0.0030, 0.0046)), 0.003)
    # Lips follow a smile.
    q = a.copy()
    q[..., 1] = q[..., 1] - 5.5 * q[..., 0] ** 2
    full = 1 - 0.14 * SEX
    d = smin(d, ell(q, (0, 1.4478, 0.1135), (0.0255, 0.0064 * full, 0.0100)), 0.006)
    d = smin(d, ell(q, (0, 1.4352, 0.1105), (0.0205, 0.0080 * full, 0.0112)), 0.007)
    d = smax(d, -(np.maximum(np.abs(q[..., 1] - 1.4418) - 0.0006, np.maximum(q[..., 0] - 0.030, 0.10 - q[..., 2])) - 0.0011), 0.0022)
    d = smin(d, ell(a, (0.121, 1.522, -0.014), (0.0135, 0.034, 0.023)), 0.012)
    d = smax(d, -ell(a, (0.1335, 1.525, -0.006), (0.0085, 0.021, 0.0125)), 0.007)
    d = smin(d, cap(a, (0, 1.30, -0.014), (0, 1.44, -0.016), 0.050, 0.049), 0.03)
    return d


def face_z(x, y):
    """Where the face is, straight ahead of a point."""
    z = np.linspace(0.16, 0.02, 600)
    P = np.stack([np.full(600, x), np.full(600, y), z], 1).astype(F)
    i = int(np.argmax(head_shape(P) < 0))
    return float(z[i])


def moods(v):
    """How the points of the face move for a smile, a kiss and a laugh."""
    a = np.abs(v[:, 0])
    # Smile: the corners go out and up, the cheeks rise.
    cx = np.exp(-(((a - 0.029) / 0.017) ** 2 + ((v[:, 1] - 1.446) / 0.015) ** 2)) * (v[:, 2] > 0.06)
    ck = np.exp(-(((a - 0.055) / 0.028) ** 2 + ((v[:, 1] - 1.476) / 0.022) ** 2)) * (v[:, 2] > 0.04)
    sg = np.sign(v[:, 0])
    smile = np.stack([sg * (cx * 0.0065 + ck * 0.002), cx * 0.0075 + ck * 0.0055, -cx * 0.004 + ck * 0.003], 1)
    # An "o" for kisses: lips gather and come forward.
    pk = np.exp(-((a / 0.036) ** 4 + ((v[:, 1] - 1.442) / 0.018) ** 4)) * (v[:, 2] > 0.07)
    kiss = np.stack([-v[:, 0] * 0.52 * pk, -(v[:, 1] - 1.442) * -0.12 * pk, 0.0085 * pk * (1 - (a / 0.04) ** 2)], 1)
    ch = np.exp(-((a / 0.05) ** 2 + ((v[:, 1] - 1.40) / 0.032) ** 2)) * (v[:, 2] > 0.0)
    laugh = np.stack([v[:, 0] * 0, -0.012 * ch, -0.002 * ch], 1) + smile * 0.8
    return dict(smile=smile, kiss=kiss, open=laugh)


def head(m, sex=0):
    global SEX
    SEX = sex
    v, f, n = surface(head_shape, (-0.16, 1.27, -0.17), (0.16, 1.74, 0.17), 0.0026, 5200 if LO else 12500)
    a = np.abs(v[:, 0])
    q = v[:, 1] - 5.5 * v[:, 0] ** 2
    lips = np.maximum(np.exp(-(((a / 0.0275) ** 4) + ((q - 1.4475) / 0.0058) ** 4)), np.exp(-(((a / 0.0225) ** 4) + ((q - 1.4350) / 0.0068) ** 4))) * (v[:, 2] > 0.09)
    blush = np.exp(-(((a - 0.066) / 0.026) ** 2 + ((v[:, 1] - 1.480) / 0.021) ** 2)) * (v[:, 2] > 0.03) + 0.35 * np.exp(-((a / 0.013) ** 2 + ((v[:, 1] - 1.49) / 0.012) ** 2)) * (v[:, 2] > 0.1) + 0.4 * (a > 0.121) * (v[:, 1] < 1.56)
    tint = np.ones((len(v), 3), F)
    tint *= 1 - 0.10 * np.exp(-(((a - 0.05) / 0.03) ** 2 + ((v[:, 1] - 1.533) / 0.02) ** 2))[:, None] * [0.6, 1, 0.9]
    tint = tint * (1 - lips[:, None]) + tint * (np.array([0.90, 0.46, 0.47]) if sex < 1 else np.array([0.90, 0.60, 0.58])) * lips[:, None]
    m.add(v, f, 'skin', SKIN, rig_neck, tint, n=n, rough=1.0, mask=np.clip(blush, 0, 1), morphs=moods(v))
    face(m, sex)


def ball(az, el, r, c=EYE, s=1):
    az, el = np.asarray(az, F), np.asarray(el, F)
    p = np.stack([np.sin(az) * np.cos(el), np.sin(el), np.cos(az) * np.cos(el)], -1) * r
    return p * [s, 1, 1] + c * [s, 1, 1]


def grid_faces(a, b):
    i, j = np.meshgrid(np.arange(a - 1), np.arange(b - 1), indexing='ij')
    return tri(np.stack([i * b + j, (i + 1) * b + j, (i + 1) * b + j + 1, i * b + j + 1], -1).reshape(-1, 4))


def oriented(v, f, c):
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    return f if (fn * (v[f].mean(1) - c)).sum() > 0 else f[:, ::-1]


def face(m, sex=0):
    """Eyes, lids, lashes, brows and the open mouth."""
    nu, nv = (13, 6) if LO else (25, 9)
    TH = math.radians(63)
    AU, AL = math.radians(33), math.radians(30)
    u = np.linspace(-1, 1, nu)
    lens = np.sqrt(np.clip(1 - np.abs(u) ** 2.3, 0, 1))
    tilt = u * math.radians(4)
    for s in (-1, 1):
        c = EYE * [s, 1, 1]
        name = 'eyeL' if s > 0 else 'eyeR'
        # Eyeball: rings from the middle of the pupil outwards.
        k = 20 if LO else 32
        rings = np.radians([0, 9, 16.4, 17.4, 21, 26, 31, 34.6, 37.0, 40, 50, 66, 92])
        col = [0.0, 0.0, 0.0, 0.30, 0.62, 0.95, 1.05, 0.55, 0.9, 1.0, 1.0, 0.97, 0.9]
        V, T, S = [], [], []
        for i, a in enumerate(rings):
            for j in range(k + 1):
                t = j / k * TAU
                bulge = 1 + 0.035 * math.exp(-(a / 0.5) ** 2)
                V.append(c + np.array([math.sin(a) * math.sin(t), math.sin(a) * math.cos(t), math.cos(a)]) * ER * bulge)
                iris = 3 <= i <= 7
                streak = 1 + (0.22 * math.sin(j * 2.9 + i) + 0.14 * math.sin(j * 7.3)) * iris
                T.append([col[i] * streak] * 3 if i < 8 else [0.93 * col[i], 0.90 * col[i], 0.88 * col[i]])
                S.append(IRIS if iris else 0)
        V, T, S = np.array(V, F), np.array(T, F), np.array(S)
        f = oriented(V, grid_faces(len(rings), k + 1), c)
        f = clean(V, f)
        for slot in (IRIS, 0):
            on = (S[f] == IRIS).all(1) if slot else ~(S[f] == IRIS).all(1)
            used, inv = np.unique(f[on], return_inverse=True)
            m.add(V[used], inv.reshape(-1, 3), 'marble', slot, [(name, 1.0)], np.clip(T[used], 0, 1), uv=V[used][:, :2] * 0.02, n=(V[used] - c) / np.linalg.norm(V[used] - c, axis=1, keepdims=True), rough=0.16)
        # Two reflections that stay put while the eye turns.
        for (ax, ay, r, g) in ((-0.30, 0.33, 0.0052, 0.30), (0.26, -0.24, 0.0026, 0.12)):
            d = ball(ax * 1.0, ay, 1.0, np.zeros(3), 1).astype(F)
            e1 = np.cross(Y, d) / np.linalg.norm(np.cross(Y, d))
            e2 = np.cross(d, e1)
            t = np.linspace(0, TAU, 11)[:-1]
            p = np.concatenate([[c + d * ER * 1.043], c + d * ER * 1.036 + np.outer(np.cos(t), e1) * r + np.outer(np.sin(t), e2) * r])
            m.add(p, oriented(p, np.array([[0, 1 + i, 1 + (i + 1) % 10] for i in range(10)]), c), 'marble', 0, HEADW, np.full((11, 3), g, F), uv=p[:, :2], n=np.tile(d, (11, 1)), rough=1.0, glow=0.99)

        # Lids: patches of a slightly larger ball, from inside the face to the edge of the eye.
        w = np.linspace(0, 1, nv)

        def lid(up, amount, r=ER * 1.062, joy=0.0):
            edge = tilt * 1.0 + (AU * lens if up else -AL * lens)
            shut = tilt - AL * lens * 0.62
            e = edge * (1 - amount) + shut * amount if up else edge * (1 - amount) + (tilt + AU * lens * 0.42) * amount
            if joy:
                # Laughing eyes: both lids meet in an arch.
                e = e * (1 - joy) + joy * (tilt + math.radians(17) * lens - math.radians(5) + (math.radians(1.5) if up else 0))
            far = math.radians(80) if up else -math.radians(66)
            P = []
            for i in range(nu):
                el = far + (e[i] - far) * w ** 0.8
                rr = np.where(w > 0.999, r * 0.955, r * (1 + 0.012 * np.sin(w * math.pi)) if up else r * (0.955 + 0.022 * w + joy * 0.03 * np.minimum(w * 3, 1)))
                P.append(ball(np.full(nv, u[i] * TH), el, rr[:, None], EYE, s))
            return np.array(P, F).reshape(-1, 3)

        side = 'blinkL' if s > 0 else 'blinkR'
        for up in (True, False):
            base = lid(up, 0.0)
            ff = oriented(base, grid_faces(nu, nv), c)
            nn = smooth_normals(base, ff)
            blink = lid(up, 1.0 if up else 0.12) - base
            half = lid(up, 0.5 if up else 0.06) - base
            glad, glad5 = lid(up, 0.0, joy=1.0) - base, lid(up, 0.0, joy=0.5) - base
            zero = np.zeros_like(base)
            edge_t = np.tile(np.where(w > 0.82, 0.78, 1.0), nu)[:, None] * np.array([1, 0.93, 0.92])
            m.add(base, ff, 'skin', SKIN, HEADW, edge_t.astype(F), uv=base[:, :2], n=nn, rough=0.95, shade=np.full(len(base), 2.6), morphs={side: blink, side + '5': half, 'glad': glad, 'glad5': glad5, 'smile': zero})
            if up:
                # Lashes along the edge.
                def lash(amount, joy=0.0):
                    b = lid(True, amount, joy=joy).reshape(nu, nv, 3)[:, -1]
                    o = (b - c) / np.linalg.norm(b - c, axis=1, keepdims=True)
                    flick = (0.0030 + 0.0045 * np.clip(u, 0, 1)[:, None]) * (1.25 if sex < 0 else 0.45 if sex > 0 else 0.8)
                    return np.stack([b + o * 0.0006, b + o * (0.0025 + flick) + Y * 0.0016 + X * s * np.clip(u, 0, 1)[:, None] * 0.0035, b + o * 0.0022 + Y * 0.0026], 1).reshape(-1, 3).astype(F)
                b0 = lash(0.0)
                fl = grid_faces(nu, 3)
                fl = np.concatenate([fl, fl[:, ::-1]])
                m.add(b0, fl, 'skin', 0, HEADW, rgb(38, 26, 26), uv=b0[:, :2], n=np.tile(Y * 0.6 + Z * 0.8, (len(b0), 1)), rough=0.9, morphs={side: lash(1.0) - b0, side + '5': lash(0.5) - b0, 'glad': lash(0.0, 1.0) - b0, 'glad5': lash(0.0, 0.5) - b0})
        # Brow.
        t = np.linspace(0, 1, 9)
        bx = 0.020 + 0.056 * t
        by = 1.5800 + 0.0105 * np.sin(t * math.pi * 0.86) - 0.004 * t - 0.002 * sex
        path = np.array([[s * x, y, face_z(x, y) + 0.0012] for x, y in zip(bx, by)], F)
        r = (0.0043 + 0.0010 * sex) * np.sin(np.clip(t * 0.86 + 0.14, 0, 1) * math.pi) ** 0.55 + 0.0006
        ang = np.linspace(0, TAU, 9)[:-1]
        P = np.concatenate([p + np.outer(np.cos(ang), Y) * q + np.outer(np.sin(ang), Z) * q * 0.62 for p, q in zip(path, r)]).astype(F)
        i, j = np.meshgrid(np.arange(8), np.arange(8), indexing='ij')
        ff = tri(np.stack([i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + (j + 1) % 8, (i + 1) * 8 + j], -1).reshape(-1, 4))
        ff = oriented(P, ff, P.mean(0))
        k = np.repeat(t, 8)[:, None]
        m.add(P, ff, 'felt', BROW, HEADW, uv=np.stack([np.tile(np.arange(8) * 0.0011, 9), np.repeat(t * 0.06, 8)], 1) + np.repeat(t, 8)[:, None] * [0.012, 0], rough=1.0, morphs=dict(up=np.tile(Y * 0.0085, (len(P), 1)) + 0 * k, sad=(1 - k) * Y * 0.007 - k * Y * 0.004, glad=np.tile(Y * 0.002, (len(P), 1))))
    # The open mouth waits folded behind the lips.
    nx, ny = (9, 5) if LO else (17, 8)
    gx, gy_ = np.linspace(-1, 1, nx), np.linspace(0, 1, ny)
    P0, P1, T = [], [], []
    for a in gx:
        half = math.sqrt(max(1 - a * a, 0)) ** 0.8
        x = a * 0.0265
        top = 1.4445 + 6.5 * x * x
        for b in gy_:
            y = top - b * half * 0.0225
            z = face_z(x, max(y, 1.424)) + 0.0016 - 0.0025 * (abs(a) > 0.99)
            P1.append((x, y, z))
            P0.append((x * 0.9, 1.4418 + 5.5 * x * x, 0.095))
            tooth = b < 0.26 and abs(a) < 0.9
            tongue = b > 0.62 and abs(a) < 0.72
            T.append(rgb(250, 246, 240) if tooth else rgb(206, 92, 92) if tongue else rgb(84, 22, 28))
    P0, P1 = np.array(P0, F), np.array(P1, F)
    f = oriented(P1, grid_faces(nx, ny), np.array([0, 1.44, 0.0]))
    m.add(P0, f, 'marble', 0, HEADW, np.array(T, F), uv=P1[:, :2], n=np.tile(Z, (len(P0), 1)), rough=0.8, morphs=dict(open=P1 - P0))


# ─────────────────────────────── hair
def scalp(az, s, lift=0.0, hug=False):
    """A point of the hair's path: `s` metres from the crown, falling straight below the ears (or hugging the nape)."""
    az, s = np.asarray(az, F), np.asarray(s, F)
    r = 0.139
    el = math.pi / 2 - s / r
    low = -0.95 if hug else -0.18
    e = np.maximum(el, low)
    drop = np.maximum(low - el, 0) * r
    d = np.stack([np.sin(az) * np.cos(e), np.sin(e), np.cos(az) * np.cos(e)], -1)
    p = C + d * (CR + np.asarray(lift, F)[..., None] * 1.0)
    p[..., 1] -= drop
    return p


def lock(m, path, width, thick, slot=HAIR, out=None, rig=rig_hair, k=8, tint=1.0, mat='felt', twist=0.0, whole=False):
    """One strand of hair: flat, thick in the middle, pointed at the end."""
    p = np.asarray(path, F)
    if LO and len(p) > 7 and not whole:
        keep = np.unique(np.r_[np.arange(0, len(p), 2), len(p) - 1])
        if out is not None and np.ndim(out) == 2:
            out = np.asarray(out)[keep]
        p = p[keep]
    n = len(p)
    k = min(k, 4) if whole and LO else 6 if LO else k
    t = np.linspace(0, 1, n)
    d = np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    o = (p - C * [1, 0, 1] - Y * p[:, 1:2]) if out is None else np.broadcast_to(np.asarray(out, F), p.shape)
    if out is None:
        q = (p - C) / CR
        o = np.where(p[:, 1:2] > 1.55, q, o)
    o = o - d * (o * d).sum(1, keepdims=True)
    o /= np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-9)
    w = np.cross(d, o)
    if twist:
        a = twist * t
        o, w = o * np.cos(a)[:, None] + w * np.sin(a)[:, None], w * np.cos(a)[:, None] - o * np.sin(a)[:, None]
    prof = np.minimum(1, (t / 0.14 + 0.35)) * np.minimum(1, ((1 - t) / 0.42)) ** 0.75 + 0.02
    a = np.linspace(0, TAU, k + 1)
    sx, sy = np.cos(a), np.sin(a)
    ridge = 1 + 0.10 * np.cos(a * 3)
    v = p[:, None] + (w[:, None] * (sx * ridge)[None, :, None] * (width * prof)[:, None, None] / 2 + o[:, None] * (sy * ridge)[None, :, None] * (thick * prof)[:, None, None] / 2)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    uv = np.stack([np.tile(a / TAU * width * 2.2, (n, 1)), np.repeat(L[:, None], k + 1, 1)], -1).reshape(-1, 2)
    v = v.reshape(-1, 3).astype(F)
    f = oriented(v, grid_faces(n, k + 1), np.zeros(3)) if False else grid_faces(n, k + 1)
    cc = np.repeat(p, k + 1, 0)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * (v[f[:, 0]] - cc[f[:, 0]])).sum() < 0:
        f = f[:, ::-1]
    f = clean(v, f)
    nn = smooth_normals(v, f)
    # Rounder light over the whole head of hair, so that strands read as hair and not as sausages.
    vol = cc - C * [1, 1, 1]
    vol = vol / np.maximum(np.linalg.norm(vol, axis=1, keepdims=True), 1e-9)
    nn = nn * 0.72 + vol * 0.38
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    tt = np.repeat((0.80 + 0.28 * t) * tint * (0.90 + 0.2 * m.rng.random()), k + 1)
    m.add(v, f, mat, slot, rig, np.stack([tt] * 3, 1), uv=uv, n=nn, rough=1.0)


def cap_shell(m, grow=0.006, low=None, mat='felt', slot=HAIR, tint=0.8, dome=1.0):
    """What covers the skull under the strands; `low` gives the hairline (metres from the crown) by direction."""
    na, ns = (24, 8) if LO else (44, 14)
    az = np.linspace(-math.pi, math.pi, na + 1)
    lim = low(az) if low else hairline(az)
    V = np.array([scalp(np.full(ns, a), np.linspace(0, l, ns), np.linspace(1, 0.15, ns) * grow * dome, True) for a, l in zip(az, lim)], F)
    v = V.reshape(-1, 3)
    f = clean(v, oriented(v, grid_faces(na + 1, ns), C))
    n = (v - C) / CR**2
    n /= np.linalg.norm(n, axis=1, keepdims=True)
    uv = np.stack([np.repeat(az, ns) * 0.12, np.tile(np.linspace(0, 1, ns), na + 1) * 0.25], 1)
    m.add(v, f, mat, slot, HEADW, np.full((len(v), 3), tint, F), uv=uv, n=n, rough=1.0)


def hairline(az):
    a = np.abs(az)
    front = 0.137 + 0.006 * np.cos(az * 4)
    side = 0.196 + 0.040 * np.exp(-((a - 1.30) / 0.16) ** 2)
    back = 0.318 + 0.006 * np.cos(a * 9)
    return front * (1 - ss(a, 0.80, 1.18)) + side * ss(a, 0.80, 1.18) * (1 - ss(a, 1.70, 2.35)) + back * ss(a, 1.70, 2.35)


def spread_az(n, lo=0.0, hi=math.pi):
    return np.linspace(lo, hi, n)


def hair_short(m):
    cap_shell(m)
    r = m.rng
    # Sides and nape, close to the head.
    for layer, (s0, s1, cnt, lift) in enumerate(((0.20, 0.330, 26, 0.004), (0.12, 0.275, 26, 0.008), (0.07, 0.215, 26, 0.013))):
        for i in range(cnt):
            a = -math.pi + TAU * (i + 0.5 * (layer % 2) + r.random() * 0.4) / cnt
            if abs(a) < 0.80:
                continue
            e = min(s1, float(hairline(np.array([a]))[0]) + 0.012) + r.random() * 0.012
            t = np.linspace(0, 1, 9)
            if e > s0 + 0.03:
                lock(m, scalp(a + 0.12 * np.sin(t * 2) * np.sign(a), s0 + (e - s0) * t, lift * (1 - t * 0.75) + 0.002, True), 0.036, 0.011)
    # The top sweeps to one side, with some height at the front.
    for i in range(30 if not LO else 20):
        u, w = r.random(), (i + 0.5) / 30
        a0 = -2.6 + 5.2 * w
        s0 = 0.015 + 0.05 * u
        t = np.linspace(0, 1, 10)
        front = max(0, math.cos(a0))
        a = a0 + (0.75 + 0.25 * u) * t * (1 if a0 > -1.2 else -0.5)
        e = s0 + 0.085 + 0.035 * front
        lock(m, scalp(a, s0 + (e - s0) * t, (0.016 + 0.024 * front) * np.sin(t * math.pi * 0.8) + 0.008), 0.040, 0.016)
    for i in range(12):
        a0 = -0.95 + 1.75 * i / 11
        t = np.linspace(0, 1, 10)
        lock(m, scalp(a0 + 0.52 * t, 0.050 + (0.100 + 0.014 * r.random()) * t, 0.032 * np.sin(t * math.pi * 0.74) + 0.008), 0.037, 0.016)
    for k in (-1, 1):
        for i in range(3):
            t = np.linspace(0, 1, 7)
            lock(m, scalp(k * (1.18 + 0.10 * i) + 0.05 * k * t, 0.150 + (0.085 - 0.008 * i) * t, 0.006 * (1 - t) + 0.002), 0.026, 0.008)


def fringe(m, n=9, end=0.150, sweep=0.35, lift=0.014, a=0.72):
    for i in range(n):
        a0 = -a + 2 * a * i / (n - 1)
        t = np.linspace(0, 1, 11)
        lock(m, scalp(a0 * (0.55 + 0.45 * t) + sweep * t * (1 if a0 > -0.2 else -1) * 0.5, 0.02 + (end - 0.02 + 0.010 * m.rng.random() + 0.016 * abs(a0)) * t, lift * np.sin(np.clip(t * 1.15, 0, 1) * math.pi * 0.72) + 0.007), 0.040, 0.012)


def curtain(m, ends, n, lift, wave=0.0, width=0.046, turns=2.5, start=0.62, layers=2, inward=0.0):
    """Long strands from the crown down, everywhere but in front of the face. `ends` gives the length by direction."""
    n = int(n * 0.72) if LO else n
    for q in range(layers):
        for i in range(n):
            a = -math.pi + TAU * (i + 0.5 * q + m.rng.random() * 0.3) / n
            if abs(a) < start:
                continue
            e = ends(abs(a)) * (1 - 0.10 * q) + m.rng.random() * 0.02
            t = np.linspace(0, 1, 20)
            ph = m.rng.random() * TAU
            w = wave * ss(t, 0.35, 0.8) * np.sin(t * turns * TAU + ph)
            pull = (1 - ss(np.abs(a), 0.6, 1.3)) * 0.20 * np.sign(a) * ss(t, 0.1, 0.5)
            L = lift * (1 + 0.45 * q) * np.sin(np.clip(t * 1.25, 0, 1) * math.pi * 0.62) + 0.005
            p = scalp(a + w * 0.9 + pull, 0.012 + e * t, L + w * 0.05 - inward * ss(t, 0.75, 1.0))
            lock(m, p, width, 0.014 + 0.004 * q)


def parted(m, length, n=11, line=-0.42, width=0.048, wave=0.0, lift=0.018, turns=2.0):
    """Strands that leave a parting line towards both sides and frame the face."""
    for s in (-1, 1):
        for i in range(n):
            q = (i + 0.5) / n
            s0 = 0.008 + 0.116 * q
            t = np.linspace(0, 1, 22)
            goal = s * (1.52 - 0.60 * q + 0.05 * m.rng.random())
            e = length + 0.03 * m.rng.random() - 0.03 * q
            ph = m.rng.random() * TAU
            w = wave * ss(t, 0.35, 0.8) * np.sin(t * turns * TAU + ph)
            go = ss(t, 0.0, 0.40 + 0.06 * q)
            az = line * min(1, 0.4 + q) * (1 - go) + goal * go + w
            up = lift * np.sin(np.clip(t * 1.5 + 0.10, 0, 1) * math.pi * 0.70) + 0.006 + 0.004 * q
            lock(m, scalp(az, s0 + (e - s0) * t ** 1.15, up), width, 0.014)


def hair_bob(m):
    cap_shell(m)
    curtain(m, lambda a: 0.300 + 0.02 * ss(a, 1.5, 3), 30, 0.017, 0.0, 0.050, layers=2, inward=0.020)
    fringe(m)


def hair_long(m):
    cap_shell(m)
    curtain(m, lambda a: 0.47 + 0.09 * ss(a, 1.2, 2.6), 32, 0.016, 0.012, 0.050, 1.4, start=1.0)
    parted(m, 0.46, wave=0.010)


def hair_wavy(m):
    cap_shell(m)
    curtain(m, lambda a: 0.44 + 0.10 * ss(a, 1.2, 2.6), 30, 0.024, 0.075, 0.054, 2.6, start=1.0)
    parted(m, 0.44, wave=0.070, lift=0.026, turns=2.6, width=0.052)


def hair_curly(m):
    cap_shell(m, 0.02)
    n = 112 if LO else 145
    g = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        el = math.asin(1 - (i + 0.5) / n * 1.60)
        a = (i * g + math.pi) % TAU - math.pi
        if abs(a) < 0.95 and el < 0.40:
            continue
        if abs(a) < 2.0 and el < 0.02 or el < -0.05 and abs(a) < 2.3:
            continue
        d = np.array([math.sin(a) * math.cos(el), math.sin(el), math.cos(a) * math.cos(el)], F)
        c = C + d * (CR + 0.012)
        e1 = np.cross(d, Y if abs(d[1]) < 0.9 else X)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(d, e1)
        t = np.linspace(0, 1, 15 if LO else 20)
        turn = ((1.7 if LO else 2.0) + m.rng.random() * (0.4 if LO else 0.8)) * TAU * t + m.rng.random() * 6
        r = (0.021 if LO else 0.019) * np.sin(np.clip(t * 1.1 + 0.12, 0, 1) * math.pi) ** 0.5 + 0.002
        fall = -Y * (0.030 * t * t)[:, None]
        p = c + np.outer(np.cos(turn) * r, e1) + np.outer(np.sin(turn) * r, e2) + np.outer(0.052 * t - 0.006, d) + fall
        lock(m, p, 0.017, 0.015, out=d, rig=HEADW, k=6, whole=True)


def fluff(m, tufts, k=0.016, lo=(-0.21, 1.40, -0.21), hi=(0.21, 1.80, 0.20), faces=(6500, 15000), rig=None):
    """Soft tapering tufts melted into one head of hair: (path, thickness at the root and in the middle, seed)."""
    segs = []
    for path, r0, r1, seed in tufts:
        p = np.asarray(path, F)
        t = np.linspace(0, 1, len(p))
        w = np.interp(t, [0, 0.45, 0.8, 1], [r0, r1, r1 * 0.80, r1 * 0.36])
        segs += [(p[i], p[i + 1], w[i], w[i + 1], seed) for i in range(len(p) - 1)]

    def hair(P):
        d = np.full(P.shape[:-1], 1.0, F)
        # On a grid only the box around each piece is worked out; loose points are sieved by distance.
        grid = P.ndim == 4 and min(P.shape[:3]) > 1
        ax = [P[:, 0, 0, 0], P[0, :, 0, 1], P[0, 0, :, 2]] if grid else None
        for a, b, ra, rb, seed in segs:
            r_ = max(ra, rb) + 0.022
            lo_, hi_ = np.minimum(a, b) - r_, np.maximum(a, b) + r_
            if grid:
                w = tuple(slice(int(np.searchsorted(ax[i], lo_[i])), int(np.searchsorted(ax[i], hi_[i], 'right'))) for i in range(3))
                if any(q.start >= q.stop for q in w):
                    continue
                d[w] = smin(d[w], cap(P[w], a, b, ra, rb), k)
            else:
                near = ((P > lo_) & (P < hi_)).all(-1)
                if near.any():
                    d[near] = smin(d[near], cap(P[near], a, b, ra, rb), k)
        return d

    v, f, nn = surface(hair, lo, hi, 0.0034, faces[0] if LO else faces[1])
    o = (v - C) / CR
    az = np.arctan2(o[:, 0], o[:, 2])
    deep = ss(np.linalg.norm(o, axis=1), 1.02, 1.30)
    # Light rolls over the whole head of hair rather than over every tuft.
    ball_ = o / np.maximum(np.linalg.norm(o, axis=1, keepdims=True), 1e-9)
    nn = nn * 0.62 + ball_ * 0.45
    nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    down = np.arccos(np.clip(ball_[:, 1], -1, 1)) * 0.14
    m.add(v, f, 'felt', HAIR, rig or rig_hair, np.repeat((0.66 + 0.40 * deep)[:, None], 3, 1), uv=np.stack([az * 0.12, down], 1), n=nn, rough=1.0)


def ropes(m, starts, turns, coil, thick, fall, k, lo, hi, faces):
    """Long spirals that hang from the head, thick enough to be read from afar."""
    r = m.rng
    out = []
    for a, s0, s1 in starts:
        n = 30
        t = np.linspace(0, 1, n)
        ph, way = r.random() * TAU, 1 if r.random() > 0.5 else -1
        grow = ss(t, 0.0, 0.25)
        w = turns * TAU * t * way + ph
        p = scalp(a + np.sin(w) * coil / 0.15 * grow, s0 + (s1 - s0) * t, 0.010 + fall * np.sin(np.clip(t * 1.2, 0, 1) * math.pi * 0.7) + np.cos(w) * coil * grow)
        out.append((p, thick * 0.9, thick, 0))
    fluff(m, out, k=k, lo=lo, hi=hi, faces=faces)


def hair_curls(m):
    """Long curls, full at the sides."""
    cap_shell(m, 0.012, tint=0.55)
    r = m.rng
    S = []
    for row, (cnt, s0, s1) in enumerate(((17, 0.10, 0.47), (15, 0.05, 0.40), (11, 0.02, 0.30))):
        for i in range(cnt):
            a = -math.pi + TAU * (i + 0.5 * (row % 2)) / cnt
            if abs(a) < 0.86:
                continue
            S.append((a, s0, s1 + 0.03 * r.random()))
    for k in (-1, 1):
        S += [(k * 0.80, 0.03, 0.36), (k * 0.60, 0.02, 0.22), (k * 0.36, 0.02, 0.150)]
    ropes(m, S, 3.0, 0.0165, 0.0150, 0.026, 0.0045, (-0.24, 1.10, -0.24), (0.24, 1.80, 0.22), (8000, 19000))


def beard(m, chin, cheeks, lip, thick):
    """Follows the jaw, grows out of the skin and moves with the mouth."""
    global SEX
    SEX = 1

    def fn(P):
        d = head_shape(P)
        a = np.abs(P[..., 0])
        y, z = P[..., 1], P[..., 2]
        q = y - CURVE * a * a - MOUTH
        # Where it grows: under a line from the ear to the corner of the mouth, around the lips, down to the throat.
        top = 1.452 + 0.050 * ss(a, 0.045, 0.115) + 0.004 * np.sin(a * 160)
        grow = np.minimum(np.minimum((top - y) / 0.012, (y - 1.372) / 0.014), (z + 0.020) / 0.020)
        if not cheeks:
            # Narrower and round towards the chin.
            grow = np.minimum(grow, (0.036 - 0.016 * ss(1.434 - y, 0, 0.05) - a) / 0.012)
            grow = np.minimum(grow, (y - 1.380 - 14 * a * a) / 0.014)
        mouth = 1 - np.exp(-(((a / 0.0300) ** 4) + ((q + 0.0015) / 0.0125) ** 4))
        grow = np.minimum(grow, 3 * mouth - 1.2)
        if not chin:
            grow = np.full_like(grow, -1)
        if lip:
            # Parted under the nose, thinning out past the corners of the mouth.
            half = 0.0082 * (1 - ss(a, 0.010, 0.047)) + 0.0010 - 0.0008 * np.exp(-((a / 0.0035) ** 2))
            g = (half - np.abs(y - (MOUTH + 0.0196 - 0.27 * a))) / 0.0045
            grow = np.maximum(grow, np.minimum(np.minimum(g, (0.047 - a) / 0.004), (z - 0.05) / 0.02))
        h = np.clip(grow, 0, 1) ** 0.7
        strands = 0.75 + 0.25 * np.abs(np.sin(P[..., 0] * 260 + np.sin(y * 90) * 1.5))
        low = 1 + 0.9 * np.exp(-((a / 0.05) ** 2 + ((y - 1.392) / 0.03) ** 2))
        return d - thick * h * strands * low + 0.0022 * (h <= 0.02)

    v, f, nn = surface(fn, (-0.16, 1.345, -0.05), (0.16, 1.52, 0.17), 0.0024, 14000 if LO else 30000)
    # Only what stands above the skin.
    on = head_shape(v) > 0.0007
    f = f[on[f].all(1)]
    used, inv = np.unique(f, return_inverse=True)
    v, nn, f = v[used], nn[used], inv.reshape(-1, 3)
    crest = np.abs(np.sin(v[:, 0] * 260 + np.sin(v[:, 1] * 90) * 1.5))
    m.add(v, f, 'felt', BEARD, rig_neck, np.repeat((0.62 + 0.30 * crest)[:, None], 3, 1), uv=np.stack([v[:, 0], v[:, 1]], 1), n=nn, rough=1.0, morphs=moods(v))


BEARDS = dict(full=lambda m: beard(m, True, True, True, 0.0075), goatee=lambda m: beard(m, True, False, True, 0.0062), moustache=lambda m: beard(m, False, False, True, 0.0062))


def hair_bun(m):
    cap_shell(m, 0.010)
    knot = C + np.array([0, 0.128, -0.082], F)
    n = 26 if LO else 40
    for i in range(n):
        a = -math.pi + TAU * (i + 0.5) / n
        lim = float(hairline(np.array([a]))[0]) - 0.004
        t = np.linspace(0, 1, 13)
        e = math.pi / 2 - lim / 0.139
        d0 = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
        d1 = (knot - C) / np.linalg.norm(knot - C)
        w = math.acos(np.clip(d0 @ d1, -1, 1))
        S = (np.outer(np.sin((1 - t) * w), d0) + np.outer(np.sin(t * w), d1)) / max(math.sin(w), 1e-3)
        lock(m, C + S * (CR + (0.006 + 0.014 * np.sin(t * math.pi))[:, None]), 0.040, 0.012, rig=HEADW)
    for i in range(16):
        a = i / 16 * TAU
        t = np.linspace(0, 1, 13)
        ax = (knot - C) / np.linalg.norm(knot - C)
        e1 = np.cross(ax, X)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(ax, e1)
        th, ph = a + t * 2.4, (t - 0.5) * 2.5
        p = knot + ax * 0.030 + (np.outer(np.cos(th) * np.cos(ph), e1) + np.outer(np.sin(th) * np.cos(ph), e2) + np.outer(np.sin(ph), ax)) * 0.049
        lock(m, p, 0.030, 0.014, out=None if False else (p - knot - ax * 0.03), rig=HEADW)
    for s in (-1, 1):
        for q in range(2):
            t = np.linspace(0, 1, 12)
            lock(m, scalp(s * (0.86 + 0.12 * q + 0.10 * np.sin(t * 5)), 0.10 + (0.20 + 0.04 * q) * t, 0.012 * np.sin(t * 3) + 0.006), 0.013, 0.006)


def hair_buzz(m):
    cap_shell(m, 0.0035, tint=0.82)


HAIRS = dict(short=hair_short, bob=hair_bob, long=hair_long, curly=hair_curly, bun=hair_bun, wavy=hair_wavy, buzz=hair_buzz)


# ─────────────────────────────── clothes
def ribs(n, a):
    return lambda th: a * np.sin(th * n)


def folds(seed, a, k=5):
    return lambda th: a * (np.sin(th * k + seed * 2.1) * 0.6 + np.sin(th * (k * 2 + 1) + seed * 5.3) * 0.4)


def trunk_rows(k, y0, y1, n, wide, deep, zoff, wr=0.0, power=2.35, hem=0.0):
    rows = []
    for i in range(n):
        y = y0 + (y1 - y0) * i / (n - 1)
        a, b, z = wide(y), deep(y), zoff(y)
        rib = y < y0 + hem
        w = ribs(46, 0.010) if rib else folds(y * 60, wr * (0.4 + 0.6 * math.exp(-((y - 1.0) / 0.07) ** 2)), 4)
        s = 1.02 if rib else 1.0
        rows.append(((0, y, z), X, Z, a * s, b * s, power, w))
    return rows


def body_shape(k):
    """Half width, half depth and offset of the clothed trunk by height; k as in skeleton()."""
    f = max(-k, 0)
    b = max(k, 0)
    wide = ramp([(0.60, 0.164), (0.80, 0.168 + 0.005 * f), (0.88, 0.166 + 0.006 * f), (0.95, 0.153 + 0.002 * f), (1.03, 0.139 - 0.018 * f + 0.006 * b), (1.12, 0.148 - 0.012 * f + 0.010 * b), (1.20, 0.158 - 0.012 * f + 0.013 * b), (1.262, 0.158 - 0.010 * f + 0.012 * b), (1.300, 0.140 - 0.006 * f + 0.010 * b), (1.324, 0.098), (1.342, 0.060)])
    deep = ramp([(0.60, 0.124), (0.80, 0.127 + 0.003 * f), (0.88, 0.126 + 0.005 * f), (0.95, 0.115), (1.03, 0.103 - 0.008 * f), (1.12, 0.111 + 0.004 * f), (1.19, 0.117 + 0.010 * f), (1.265, 0.102), (1.30, 0.085), (1.325, 0.067), (1.342, 0.060)])
    z = ramp([(0.60, -0.004), (0.88, -0.006), (1.03, 0.002), (1.17, 0.006 + 0.008 * f), (1.265, -0.004), (1.342, -0.012)])
    return wide, deep, z


def sleeve(m, s, sk, r, mat, slot, cuff=True, end=UPPER + FORE + 0.004, wr=0.05, start=-0.06, seed=0, cuffslot=None):
    n = 'L' if s > 0 else 'R'
    a = sk['arm' + n]
    d = np.array([s * math.sin(ARM), -math.cos(ARM), 0], F)
    ex = np.array([math.cos(ARM), s * math.sin(ARM), 0], F)
    N = 30
    rows, cu = [], []
    ts = np.concatenate([0.012 - 0.0735 * np.cos(np.linspace(0, math.pi / 2, 9)[:-1]), np.linspace(0.012, end - (0.045 if cuff else 0), N)])
    for t in ts:
        bend = math.exp(-((t - UPPER) / 0.05) ** 2)
        w = folds(t * 95 + seed, wr * (0.25 + 0.75 * bend + 0.5 * math.exp(-((t - 0.02) / 0.05) ** 2)), 3)
        q = r(t) * (1 + 0.022 * math.sin(t * 150 + seed) * (0.3 + bend))
        q *= math.sqrt(max(1 - min((t - 0.012) / 0.074, 0) ** 2, 0.0004))
        rows.append((a + d * t, ex, Z, q, q * 0.98, 2.1, w))
    m.add(*(lambda V: (V[0], V[1]))(V := loft(rows, 26)), mat, slot, rig_arm(s, sk), uv=V[3], n=V[2])
    if cuff:
        for i in range(8):
            t = end - 0.052 + 0.052 * i / 7
            q = (0.0425 if i not in (0, 7) else 0.037) + 0.001 * math.sin(i)
            cu.append((a + d * t, ex, Z, q, q, 2.0, ribs(30, 0.016)))
        V = loft(cu, 44)
        m.add(V[0], V[1], mat, slot if cuffslot is None else cuffslot, rig_arm(s, sk), uv=V[3], n=V[2])


def hand_shape(P):
    # A left hand hanging down, palm towards the leg, thumb forward.
    x, y, z = P[..., 0], P[..., 1], P[..., 2]
    q = np.abs(P - np.array([-0.001, -0.046, 0.0], F)) - np.array([0.0055, 0.034, 0.0245], F)
    d = np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - 0.0095
    d = smin(d, cap(P, (0, 0.03, 0), (0, -0.02, 0), 0.0285, 0.024), 0.02)
    for zz, L, c in ((0.0265, 0.060, 0.010), (0.0092, 0.068, 0.012), (-0.0084, 0.064, 0.014), (-0.0250, 0.050, 0.016)):
        a = np.array([-0.001, -0.080, zz])
        b = a + [-0.006 - c * 0.3, -L * 0.55, zz * 0.10]
        e = b + [-0.010 - c, -L * 0.42, zz * 0.02]
        f = smin(cap(P, a, b, 0.0098, 0.0092), cap(P, b, e, 0.0092, 0.0080), 0.004)
        d = smin(d, f, 0.0055)
    t = smin(cap(P, (-0.004, -0.022, 0.026), (-0.012, -0.056, 0.050), 0.0135, 0.0108), cap(P, (-0.012, -0.056, 0.050), (-0.018, -0.084, 0.052), 0.0105, 0.0092), 0.005)
    return smin(d, t, 0.012)


_HAND = {}


def hands(m, sk):
    if not _HAND:
        _HAND['h'] = surface(hand_shape, (-0.055, -0.165, -0.05), (0.04, 0.045, 0.085), 0.0021, 700 if LO else 1900)
    v0, f0, n0 = _HAND['h']
    for s in (-1, 1):
        n = 'L' if s > 0 else 'R'
        v, nn, f = v0 * [s, 1, 1], n0 * [s, 1, 1], (f0 if s > 0 else f0[:, ::-1])
        r = rot(0, 0, math.degrees(ARM) * s)
        tip = np.exp(-((v0[:, 1] + 0.145) / 0.02) ** 2)[:, None]
        m.add(v * 1.16 @ r.T + sk['hand' + n], f, 'skin', SKIN, [('hand' + n, 1.0)], (1 - tip * [0.02, 0.12, 0.10]).astype(F), n=nn @ r.T, rough=1.0, mask=np.clip(tip[:, 0] * 0.4, 0, 1))


def jeans(m, k, slot=0, tint=rgb(196, 206, 226), end=0.075, cuff=True, mat='denim', loose=1.0):
    f = max(-k, 0)
    r = ramp([(0.0, 0.056), (0.075, 0.060), (0.17, 0.0585), (0.30, 0.066), (0.42, 0.0655), (0.48, 0.067), (0.58, 0.078), (0.72, 0.088 + 0.003 * f), (0.79, 0.090 + 0.003 * f), (0.84, 0.084), (0.93, 0.070)])
    for s in (-1, 1):
        rows = []
        N = 40
        for i in range(N):
            y = end + (0.93 - end) * i / (N - 1)
            cx = s * float(np.interp(y, [0, 0.095, 0.475, 0.79, 0.93], [0.093, 0.092, 0.090, 0.080, 0.054]))
            cz = float(np.interp(y, [0, 0.095, 0.35, 0.475, 0.865], [-0.012, -0.012, -0.010, 0.004, -0.002]))
            knee, ank = math.exp(-((y - 0.47) / 0.055) ** 2), math.exp(-((y - 0.13) / 0.05) ** 2)
            w = folds(y * 80 + s, 0.018 + 0.045 * knee + 0.05 * ank, 3)
            q = r(y) * loose * (1 + 0.020 * math.sin(y * 170 + s) * (knee + ank) + 0.012 * math.sin(y * 60))
            rows.append(((cx, y, cz), X, Z, q, q * (1.06 if y > 0.55 else 1.0), 2.1, w))
        V = loft(rows, 28)
        m.add(V[0], V[1], mat, slot, rig_leg(s), tint, uv=V[3], n=V[2])
        if cuff:
            rows = []
            for y, q in ((0.074, 0.060), (0.068, 0.0690), (0.076, 0.0725), (0.106, 0.0725), (0.116, 0.0700), (0.114, 0.060)):
                rows.append(((s * 0.093, y, -0.016), X, Z, q * loose, q * loose * 1.05, 2.0, folds(s, 0.015, 3)))
            V = loft(rows, 28)
            m.add(V[0], V[1], mat, slot, rig_leg(s), tint * np.array([1.5, 1.45, 1.35]), uv=V[3], n=V[2])


def boot_shape(P):
    d = cap(P, (0, 0.20, -0.014), (0, 0.085, -0.014), 0.0505, 0.0485)
    d = smin(d, ell(P, (0, 0.050, -0.034), (0.043, 0.048, 0.050)), 0.025)
    d = smin(d, ell(P, (0.001, 0.056, 0.030), (0.0435, 0.048, 0.075)), 0.030)
    d = smin(d, ell(P, (0.004, 0.047, 0.094), (0.050, 0.039, 0.060)), 0.028)
    d = smax(d, 0.016 - P[..., 1], 0.006)
    return smax(d, P[..., 1] - 0.185, 0.004)


def sole_outline(n):
    a = np.linspace(0, TAU, n, endpoint=False)
    z = np.cos(a)
    w = np.where(z > 0, 0.052, 0.045) * np.abs(np.sin(a)) ** 0.86 * np.sign(np.sin(a))
    w = w * (1 - 0.10 * np.exp(-((z + 0.15) / 0.35) ** 2))
    return np.stack([w + 0.003 * (z > 0) * z, z * 0.120 + 0.036], 1)


_BOOT = {}


def boots(m, tint=rgb(168, 106, 70), top=1.0, sole=rgb(70, 50, 44), laces=rgb(238, 220, 186), mat='leather'):
    if not _BOOT:
        _BOOT['b'] = surface(boot_shape, (-0.07, 0.0, -0.10), (0.075, 0.20, 0.17), 0.0032, 1100 if LO else 2800)
    v0, f0, n0 = _BOOT['b']
    n = 18 if LO else 32
    o = sole_outline(n)
    for s in (-1, 1):
        off = np.array([s * 0.093, 0, 0], F)
        f = f0 if s > 0 else f0[:, ::-1]
        toe = ss(v0[:, 2], 0.075, 0.12)[:, None]
        f = f[(v0[f][:, :, 1] < top).any(1)]
        m.add(v0 * [s * 1.12, 1.04, 1.12] + off, f, mat, 0, rig_leg(s), tint * (1 - 0.14 * toe), n=n0 * [s, 1, 1], rough=0.95)
        rings = [(0.93, 0.0), (1.0, 0.004), (1.02, 0.014), (1.0, 0.024), (0.94, 0.028)]
        cz = 0.036
        V = np.concatenate([np.stack([o[:, 0] * k, np.full(n, y), (o[:, 1] - cz) * k + cz], 1) for k, y in rings])
        V = np.concatenate([V, [[0.0, 0.0, cz]]]).astype(F)
        q = []
        for a in range(len(rings) - 1):
            for i in range(n):
                j = (i + 1) % n
                q.append([a * n + i, a * n + j, (a + 1) * n + j, (a + 1) * n + i])
        t = tri(q)
        t = np.concatenate([t, np.array([[len(V) - 1, (i + 1) % n, i] for i in range(n)])])
        V = V * [s * 1.12, 1.04, 1.12]
        t = outward_to(V, t, None, V.mean(0))[:, ::-1]
        m.add(V + off, t, 'leather', 0, rig_leg(s), sole, rough=1.3)
        if not LO:
            for i in range(4 if top > 0.5 else 1):
                y, z = 0.092 + i * 0.022, 0.066 - i * 0.012
                for q in (-1, 1):
                    p = np.array([(q * 0.019, y, z - 0.006), (0, y + 0.010, z + 0.0035), (-q * 0.019, y + 0.020, z - 0.012)], F)
                    p = curve(p, 6)
                    a = np.linspace(0, TAU, 6)[:-1]
                    rr = 0.0025
                    vv = np.concatenate([c * [1.12, 1.04, 1.12] + np.outer(np.cos(a), Y) * rr + np.outer(np.sin(a), Z) * rr for c in p])
                    k = len(p)
                    ii, jj = np.meshgrid(np.arange(k - 1), np.arange(5), indexing='ij')
                    ff = tri(np.stack([ii * 5 + jj, ii * 5 + (jj + 1) % 5, (ii + 1) * 5 + (jj + 1) % 5, (ii + 1) * 5 + jj], -1).reshape(-1, 4))
                    m.add(vv + off, oriented(vv, ff, vv.mean(0)), 'straw', 0, rig_leg(s), laces)


def ring(m, y, z, a, b, r, mat, slot, rig=rig_trunk, tint=None, rib=0, tall=1.0, tilt=0.0, sides=44):
    """A rolled band: collars and hems."""
    k = 9
    rows = []
    for i in range(k):
        t = i / (k - 1) * TAU * 0.86 - 0.43 * TAU + math.pi / 2
        q = math.cos(t - math.pi / 2) * r
        h = math.sin(t - math.pi / 2) * r * tall
        rows.append(((0, y + h, z), X, np.array([0, tilt, 1.0]), a + q, b + q, 2.1, ribs(rib, 0.012) if rib else None))
    V = loft(rows, sides)
    m.add(V[0], V[1], mat, slot, rig, tint, uv=V[3], n=V[2])


def sweater(m, k):
    sk = {n: p for n, _, p in skeleton(k)}
    w, d, z = body_shape(k)
    V = loft(trunk_rows(k, 0.835, 1.342, 46, w, d, z, 0.018, hem=0.045), 60)
    m.add(V[0], V[1], 'knit', STRIPES, rig_trunk, uv=V[3], n=V[2])
    # The inside of the hem, and the seams of the sleeves.
    ring(m, 0.840, float(z(0.84)), float(w(0.84)) - 0.008, float(d(0.84)) - 0.008, 0.010, 'knit', DARK, rib=46)
    ring(m, 1.352, -0.012, 0.0565, 0.0545, 0.0125, 'knit', MAIN, rig_neck, rib=30, tall=1.7, tilt=-0.16)
    r = ramp([(-0.08, 0.046), (-0.03, 0.054), (0.03, 0.0565), (0.12, 0.0540), (0.24, 0.0510), (0.33, 0.0500), (0.43, 0.0470), (0.48, 0.044)])
    for s in (-1, 1):
        sleeve(m, s, sk, lambda t: r(t) * (1 + 0.04 * max(k, 0)), 'knit', MAIN)
    hands(m, sk)
    jeans(m, k)
    boots(m, top=0.095)


def hoodie(m, k):
    sk = {n: p for n, _, p in skeleton(k)}
    w, d, z = body_shape(k)
    ww = lambda y: w(y) * 1.05 + 0.006
    dd = lambda y: d(y) * 1.05 + 0.005
    V = loft(trunk_rows(k, 0.815, 1.342, 42, ww, dd, z, 0.030, hem=0.05), 56)
    m.add(V[0], V[1], 'felt', MAIN, rig_trunk, uv=V[3], n=V[2])
    ring(m, 0.82, float(z(0.82)), float(ww(0.82)) - 0.008, float(dd(0.82)) - 0.008, 0.010, 'felt', DARK, rib=40)
    # Pouch, cords and the hood resting on the back.
    u, t = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(0, 1, 9), indexing='ij')
    y = 0.885 + t * 0.125
    half = 0.098 - 0.032 * ss(t, 0.25, 1.0)
    x = u * half
    q = np.sqrt(np.clip(1 - np.abs(x / ww(0.95)) ** 2.35, 0, 1)) ** (2 / 2.35)
    P = np.stack([x, y, np.array([float(z(v)) for v in y.ravel()]).reshape(y.shape) + np.array([float(dd(v)) for v in y.ravel()]).reshape(y.shape) * q + 0.010 * (1 - np.abs(u) ** 8) + 0.002], -1).reshape(-1, 3).astype(F)
    f = oriented(P, grid_faces(15, 9), np.array([0, 0.95, 0]))
    m.add(P, f, 'felt', MAIN, rig_trunk, np.full((len(P), 3), 0.93, F), uv=P[:, :2])
    for s in (-1, 1):
        p = curve([(s * 0.022, 1.325, 0.050), (s * 0.026, 1.27, 0.098), (s * 0.027, 1.20, 0.122), (s * 0.029, 1.155, 0.126)], 12)
        a = np.linspace(0, TAU, 7)[:-1]
        vv = np.concatenate([c + np.outer(np.cos(a), X) * 0.0032 + np.outer(np.sin(a), Z) * 0.0032 for c in p])
        n = len(p)
        ii, jj = np.meshgrid(np.arange(n - 1), np.arange(6), indexing='ij')
        ff = tri(np.stack([ii * 6 + jj, ii * 6 + (jj + 1) % 6, (ii + 1) * 6 + (jj + 1) % 6, (ii + 1) * 6 + jj], -1).reshape(-1, 4))
        m.add(vv, oriented(vv, ff, vv.mean(0)), 'straw', LIGHT, rig_trunk)

    def hood(P):
        d1 = ell(P, (0, 1.330, -0.085), (0.098, 0.060, 0.062))
        d1 = smin(d1, ell(P, (0, 1.285, -0.110), (0.070, 0.070, 0.040)), 0.03)
        a = np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1)
        d1 = smin(d1, cap(a, (0.074, 1.345, -0.050), (0.040, 1.322, 0.052), 0.026, 0.018), 0.03)
        return smax(d1, -ell(P, (0, 1.40, -0.040), (0.066, 0.075, 0.066)), 0.02)

    v, f, n = surface(hood, (-0.13, 1.18, -0.19), (0.13, 1.42, 0.10), 0.0042, 900 if LO else 2400)
    m.add(v, f, 'felt', MAIN, rig_trunk, n=n)
    r = ramp([(-0.08, 0.052), (-0.03, 0.061), (0.03, 0.0640), (0.12, 0.0615), (0.24, 0.0590), (0.33, 0.0580), (0.43, 0.0530), (0.48, 0.046)])
    for s in (-1, 1):
        sleeve(m, s, sk, r, 'felt', MAIN, wr=0.08, seed=2, cuffslot=DARK)
    hands(m, sk)
    jeans(m, k, tint=rgb(120, 126, 142), loose=1.03)
    boots(m, tint=rgb(238, 232, 222), top=0.095, sole=rgb(246, 240, 228), laces=rgb(250, 250, 250), mat='felt')


def dress(m, k):
    sk = {n: p for n, _, p in skeleton(k)}
    w, d, z = body_shape(k)
    # Bodice, then a full skirt with real folds.
    V = loft(trunk_rows(k, 1.00, 1.330, 30, w, d, z, 0.010), 56)
    m.add(V[0], V[1], 'denim', DOTS, rig_trunk, uv=V[3], n=V[2])
    rows = []
    N = 28
    for i in range(N):
        t = i / (N - 1)
        y = 1.012 - t * 0.475
        flare = 0.118 * t ** 0.85 + 0.052 * t * t
        depth = 0.010 + 0.075 * ss(np.array(t), 0.05, 0.9)
        rows.append(((0, y, -0.004), X, Z, float(w(1.0)) + flare, float(d(1.0)) + flare * 1.02, 2.1, lambda th, q=float(depth): q * (np.sin(th * 13) * 0.75 + np.sin(th * 26 + 1) * 0.12)))

    def rig_skirt(v):
        # Four panels of cloth; the game lets them hang, swing and lie on the knees.
        t = ss(1.012 - v[:, 1], 0.0, 0.17)
        r = np.maximum(np.hypot(v[:, 0], v[:, 2]), 1e-6)
        c, q = v[:, 2] / r, v[:, 0] / r
        pos = lambda a: np.maximum(a, 0) ** 2
        return [('hips', 1 - t), ('skF', t * pos(c)), ('skB', t * pos(-c)), ('skL', t * pos(q)), ('skR', t * pos(-q))]

    V = loft(rows, 110)
    m.add(V[0], V[1], 'denim', DOTS, rig_skirt, uv=V[3], n=V[2])
    m.add(V[0] - V[2] * 0.004, V[1][:, ::-1], 'denim', DARK, rig_skirt, uv=V[3], n=-V[2])
    # Lace at the hem, a belt, buttons, a collar.
    e = rows[-1]
    V2 = loft([((0, e[0][1] + 0.004 - 0.016 * j, -0.004), X, Z, e[3] + 0.002 * j, e[4] + 0.002 * j, 2.1, (lambda th, q=0.078, j=j: q * (np.sin(th * 13) * 0.75 + np.sin(th * 26 + 1) * 0.12) + 0.006 * j * np.sin(th * 52))) for j in range(3)], 130)
    m.add(V2[0], V2[1], 'knit', LIGHT, rig_skirt, uv=V2[3], n=V2[2])
    m.add(V2[0] - V2[2] * 0.003, V2[1][:, ::-1], 'knit', LIGHT, rig_skirt, uv=V2[3], n=-V2[2])
    ring(m, 1.012, float(z(1.01)), float(w(1.01)) - 0.004, float(d(1.01)) - 0.004, 0.012, 'leather', 0, tint=rgb(150, 92, 60), tall=1.35)
    for i in range(4):
        y = 1.07 + i * 0.055
        c = np.array([0, y, float(z(y)) + float(d(y)) + 0.001], F)
        a = np.linspace(0, TAU, 11)[:-1]
        P = np.concatenate([[c + Z * 0.004], c + Z * 0.003 + np.outer(np.cos(a), X) * 0.007 + np.outer(np.sin(a), Y) * 0.007, c + np.outer(np.cos(a), X) * 0.0085 + np.outer(np.sin(a), Y) * 0.0085])
        f = [[0, 1 + j, 1 + (j + 1) % 10] for j in range(10)] + [q for j in range(10) for q in ([1 + j, 11 + j, 11 + (j + 1) % 10], [1 + j, 11 + (j + 1) % 10, 1 + (j + 1) % 10])]
        m.add(P, oriented(P, np.array(f), c - Z * 0.01), 'marble', LIGHT, rig_trunk, rough=0.6)
    for s in (-1, 1):
        t, q = np.meshgrid(np.linspace(0, 1, 9), np.linspace(0, 1, 5), indexing='ij')
        a = 0.10 + t * 2.1
        rr = 0.0605 + q * (0.046 * np.sin(np.clip(1 - t * 0.55, 0, 1) * math.pi * 0.5))
        P = np.stack([s * np.sin(a) * rr, 1.343 - q * 0.016 - 0.12 * np.maximum(rr - 0.075, 0) - 0.010 * np.cos(a), -0.012 + np.cos(a) * rr * 0.96 + 0.006 * q], -1).reshape(-1, 3).astype(F)
        f = oriented(P, grid_faces(9, 5), np.array([0, 1.25, 0]))
        m.add(P, f, 'knit', LIGHT, rig_trunk, uv=P[:, [0, 2]])
    r = ramp([(-0.08, 0.050), (-0.03, 0.062), (0.03, 0.0660), (0.09, 0.0630), (0.13, 0.0530), (0.145, 0.047)])
    for s in (-1, 1):
        # Short puffed sleeves over bare arms.
        sleeve(m, s, sk, r, 'denim', DOTS, cuff=False, end=0.145, wr=0.07, seed=4)
        ra = ramp([(0.05, 0.036), (0.12, 0.0365), (0.24, 0.0315), (0.29, 0.0325), (0.40, 0.0265), (0.47, 0.0245), (0.50, 0.0265)])
        n = 'L' if s > 0 else 'R'
        a0, dr = sk['arm' + n], np.array([s * math.sin(ARM), -math.cos(ARM), 0], F)
        ex = np.array([math.cos(ARM), s * math.sin(ARM), 0], F)
        V = loft([(a0 + dr * t, ex, Z, float(ra(t)), float(ra(t)), 2.0, None) for t in np.linspace(0.05, UPPER + FORE + 0.012, 22)], 20)
        m.add(V[0], V[1], 'skin', SKIN, rig_arm(s, sk), n=V[2])
        c = a0 + dr * 0.143
        V = loft([(c + dr * q, ex, Z, 0.046 + e2, 0.046 + e2, 2.0, ribs(22, 0.02)) for q, e2 in ((-0.010, 0.0), (-0.006, 0.004), (0.004, 0.004), (0.008, 0.0))], 40)
        m.add(V[0], V[1], 'knit', LIGHT, rig_arm(s, sk), uv=V[3], n=V[2])
        # A bracelet where the hand begins.
        c = a0 + dr * (UPPER + FORE - 0.004)
        th = np.linspace(0, TAU, 25)
        pipe(m, [c + ex * math.cos(q) * 0.0305 + Z * math.sin(q) * 0.0315 + dr * 0.002 * math.sin(q * 2) for q in th[:-1]], 0.0042, 'metal' if s > 0 else 'leather', tint=rgb(255, 206, 120) if s > 0 else rgb(196, 92, 110), rig=[('hand' + n, 0.5), ('fore' + n, 0.5)], sides=6 if LO else 8, metal=1.0 if s > 0 else 0.0, rough=0.7, closed=True)
    hands(m, sk)
    # Warm tights and boots.
    rl = ramp([(0.0, 0.040), (0.095, 0.0400), (0.20, 0.0460), (0.32, 0.0560), (0.42, 0.0510), (0.48, 0.0530), (0.60, 0.0690), (0.75, 0.0800), (0.90, 0.0820)])
    for s in (-1, 1):
        V = loft([((s * float(np.interp(y, [0, 0.095, 0.475, 0.90], [0.093, 0.092, 0.090, 0.082])), y, float(np.interp(y, [0, 0.095, 0.30, 0.475, 0.865], [-0.012, -0.012, -0.016, 0.004, -0.002]))), X, Z, float(rl(y)), float(rl(y)), 2.0, None) for y in np.linspace(0.08, 0.90, 26)], 22)
        m.add(V[0], V[1], 'knit', 0, rig_leg(s), rgb(250, 232, 214), uv=V[3], n=V[2])
    boots(m, tint=rgb(150, 88, 62))


OUTFITS = dict(sweater=sweater, hoodie=hoodie, dress=dress)


# ─────────────────────────────── accessories
def pipe(m, path, r, mat, slot=0, tint=None, rig=HEADW, sides=8, metal=0.0, rough=1.0, closed=False):
    p = np.asarray(path, F)
    if closed:
        p = np.concatenate([p, p[:1]])
    n = len(p)
    d = np.gradient(p, axis=0)
    if closed:
        d[0] = d[-1] = p[1] - p[-2]
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    ref = np.array([0.13, 0.31, 0.94])
    a = np.cross(d, ref)
    a /= np.linalg.norm(a, axis=1, keepdims=True)
    b = np.cross(d, a)
    t = np.linspace(0, TAU, sides + 1)
    v = (p[:, None] + (np.cos(t)[None, :, None] * a[:, None] + np.sin(t)[None, :, None] * b[:, None]) * np.broadcast_to(np.asarray(r, F), n)[:, None, None]).reshape(-1, 3).astype(F)
    f = grid_faces(n, sides + 1)
    cc = np.repeat(p, sides + 1, 0)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (fn * (v[f[:, 0]] - cc[f[:, 0]])).sum() < 0:
        f = f[:, ::-1]
    nn = (v - cc)
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-9)
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
    uv = np.stack([np.tile(t * 0.01, n), np.repeat(L, sides + 1)], 1)
    m.add(v, f, mat, slot, rig, tint, uv=uv, n=nn, rough=rough, metal=metal, glow=0.0 if not slot else None)


def acc_glasses(m):
    c = rgb(70, 46, 40)
    for s in (-1, 1):
        a = np.linspace(0, TAU, 26, endpoint=False)
        o = np.array([s * 0.0495, 1.531, 0.139], F)
        r = 0.0345
        p = np.stack([o[0] + np.cos(a) * r, o[1] + np.sin(a) * r * 0.94, o[2] - 0.012 * (np.cos(a) * s * 0.5 + 0.5) ** 2], 1)
        pipe(m, p, 0.0026, 'marble', 0, c, closed=True, rough=0.5)
        pipe(m, curve([(s * 0.083, 1.537, 0.127), (s * 0.118, 1.541, 0.085), (s * 0.130, 1.540, 0.0), (s * 0.128, 1.522, -0.045)], 14), 0.0023, 'marble', 0, c, rough=0.5)
    pipe(m, curve([(-0.0165, 1.538, 0.1385), (0, 1.5425, 0.1435), (0.0165, 1.538, 0.1385)], 8), 0.0024, 'marble', 0, c, rough=0.5)


def acc_flower(m):
    d = np.array([0.80, 0.52, 0.42], F)
    d /= np.linalg.norm(d)
    c = C + d * (CR + 0.030)
    e1 = np.cross(Y, d)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    for q, (n, r, w, col, up) in enumerate(((6, 0.042, 0.030, rgb(250, 238, 236), 0.004), (5, 0.030, 0.024, rgb(255, 214, 220), 0.010))):
        for i in range(n):
            a = i / n * TAU + q * 0.5
            o = np.cos(a) * e1 + np.sin(a) * e2
            t = np.cross(d, o)
            u, v = np.meshgrid(np.linspace(0, 1, 7), np.linspace(-1, 1, 5), indexing='ij')
            half = w / 2 * np.sin(np.clip(u * 0.86 + 0.12, 0, 1) * math.pi) ** 0.6
            P = c + u[..., None] * r * o + (v * half)[..., None] * t + ((up + 0.010 * u * u + 0.006 * v * v * u))[..., None] * d
            P = P.reshape(-1, 3).astype(F)
            f = oriented(P, grid_faces(7, 5), c - d)
            m.add(np.concatenate([P, P - d * 0.0008]), np.concatenate([f, f[:, ::-1] + len(P)]), 'felt', 0, HEADW, col, uv=np.tile(np.stack([u, v], -1).reshape(-1, 2) * 0.02, (2, 1)))
    k = 14
    for i in range(k):
        a, r = i * 2.4, 0.0065 * math.sqrt(i / k)
        o = c + (np.cos(a) * e1 + np.sin(a) * e2) * r
        pipe(m, np.array([o + d * 0.006, o + d * 0.014, o + d * 0.0165]), [0.0012, 0.0012, 0.0024], 'felt', 0, rgb(240, 186, 70), sides=5)


def acc_beanie(m):
    low = lambda a: 0.158 + 0.030 * ss(np.abs(a), 0.6, 1.6) + 0.022 * ss(np.abs(a), 1.8, 2.8)
    na, ns = (30, 12) if LO else (60, 20)
    az = np.linspace(-math.pi, math.pi, na + 1)
    V = []
    for a in az:
        s = np.linspace(0, float(low(a)), ns)
        t = s / s[-1]
        V.append(scalp(np.full(ns, a), s, 0.020 + 0.026 * (1 - t) ** 1.5 + 0.0015 * math.sin(a * 24)) + Y[None] * (0.020 * (1 - t) ** 2)[:, None])
    v = np.array(V, F).reshape(-1, 3)
    f = clean(v, oriented(v, grid_faces(na + 1, ns), C))
    uv = np.stack([np.repeat(az * 0.13, ns), np.tile(np.linspace(0, 0.2, ns), na + 1)], 1)
    m.add(v, f, 'knit', DARK, HEADW, uv=uv)
    B0 = []
    for a in az:
        s = float(low(a))
        p = scalp(np.array([a] * 6), s + np.array([-0.036, -0.036, -0.018, 0.0, 0.004, -0.002]), np.array([0.020, 0.030, 0.0315, 0.030, 0.022, 0.012]) + 0.0014 * math.sin(a * 30))
        B0.append(p)
    v = np.array(B0, F).reshape(-1, 3)
    f = clean(v, oriented(v, grid_faces(na + 1, 6), C))
    uv = np.stack([np.repeat(az * 0.13, 6), np.tile(np.linspace(0, 0.06, 6), na + 1)], 1)
    m.add(v, f, 'knit', LIGHT, HEADW, uv=uv)
    top = C + np.array([0, CR[1] + 0.074, -0.004], F)
    for i in range(60 if LO else 130):
        y = 1 - 2 * (i + 0.5) / (60 if LO else 130)
        a, r = i * 2.39996, math.sqrt(1 - y * y)
        d = np.array([math.cos(a) * r, y, math.sin(a) * r], F)
        pipe(m, np.array([top + d * 0.006, top + d * 0.024, top + d * 0.036]), [0.0055, 0.006, 0.0012], 'knit', LIGHT, sides=5)


def acc_earring(m):
    for s in (-1, 1):
        a = np.linspace(0, TAU, 20, endpoint=False)
        pipe(m, np.stack([np.full(20, s * 0.1285), 1.474 + np.cos(a) * 0.0135, -0.010 + np.sin(a) * 0.0135], 1), 0.0019, 'metal', 0, rgb(236, 186, 100), closed=True, metal=0.95, rough=0.7)


def acc_bow(m):
    d = np.array([-0.60, 0.72, 0.35], F)
    d /= np.linalg.norm(d)
    c = C + d * (CR + 0.034)
    d = d * 0.35 + Z * 0.85 + Y * 0.1
    d /= np.linalg.norm(d)
    e1 = np.cross(Y * 0.8 - X * 0.45, d)
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(d, e1)
    for s in (-1, 1):
        u, t = np.meshgrid(np.linspace(0, 1, 13), np.linspace(-1, 1, 7), indexing='ij')
        a = u * TAU
        x = s * (0.004 + 0.031 * (1 - np.cos(a)))
        h = 0.013 * np.sin(a)
        w = (0.010 + 0.024 * np.sin(u * math.pi)) * t
        P = (c + x[..., None] * e1 + w[..., None] * e2 + (h + 0.005)[..., None] * d).reshape(-1, 3).astype(F)
        f = grid_faces(13, 7)
        m.add(np.concatenate([P, P]), np.concatenate([f, f[:, ::-1] + len(P)]), 'denim', MAIN, HEADW, uv=np.tile(np.stack([u * 0.12, t * 0.02], -1).reshape(-1, 2), (2, 1)))
        u, t = np.meshgrid(np.linspace(0, 1, 7), np.linspace(-1, 1, 5), indexing='ij')
        P = (c + (s * (0.005 + 0.030 * u))[..., None] * e1 - (0.056 * u)[..., None] * e2 + ((0.007 + 0.008 * u) * t)[..., None] * e1 + (0.004 - 0.006 * u * u)[..., None] * d).reshape(-1, 3).astype(F)
        f = grid_faces(7, 5)
        m.add(np.concatenate([P, P]), np.concatenate([f, f[:, ::-1] + len(P)]), 'denim', MAIN, HEADW, uv=np.tile(np.stack([u * 0.05, t * 0.01], -1).reshape(-1, 2), (2, 1)))
    v, f = ico(2)
    v = c + d * 0.006 + (v[:, :1] * 0.009) * e1 + (v[:, 1:2] * 0.0115) * e2 + (v[:, 2:] * 0.008) * d
    m.add(v, oriented(v, f, c + d * 0.006), 'denim', DARK, HEADW)


def acc_freckles(m):
    r = np.random.default_rng(4)
    for i in range(26):
        s = -1 if i % 2 else 1
        x, y = s * (0.022 + r.random() * 0.052), 1.480 + r.normal() * 0.0095
        if i < 4:
            x, y = r.normal() * 0.006, 1.500 + r.random() * 0.012
        z = face_z(abs(x), y)
        q = 0.0011 + r.random() * 0.0011
        a = np.linspace(0, TAU, 7)[:-1]
        e = 0.001
        n = np.array([head_shape(np.array([x + e, y, z], F)) - head_shape(np.array([x - e, y, z], F)), head_shape(np.array([x, y + e, z], F)) - head_shape(np.array([x, y - e, z], F)), head_shape(np.array([x, y, z + e], F)) - head_shape(np.array([x, y, z - e], F))])
        n /= np.linalg.norm(n)
        t = np.cross(Y, n)
        t /= np.linalg.norm(t)
        b = np.cross(n, t)
        P = np.array([x, y, z]) + n * 0.0007 + np.concatenate([[n * 0.0], np.outer(np.cos(a), t) * q + np.outer(np.sin(a), b) * q])
        P = P.astype(F)
        m.add(P, oriented(P, np.array([[0, 1 + j, 1 + (j + 1) % 6] for j in range(6)]), np.array([0, 1.5, 0])), 'skin', SKIN, HEADW, np.array([0.62, 0.44, 0.36], F), uv=P[:, :2], n=np.tile(n, (7, 1)))


ACCS = dict(glasses=acc_glasses, flower=acc_flower, beanie=acc_beanie, earring=acc_earring, bow=acc_bow, freckles=acc_freckles)

if __name__ == '__main__':
    want = [a for a in sys.argv[sys.argv.index('--') + 1:] if a != 'lo']
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    jobs = {f'head_{t}': (lambda m, k=k: head(m, k)) for t, k in (('m', 1), ('n', 0), ('f', -1))}
    for n, fn in OUTFITS.items():
        for t, k in (('m', 1), ('n', 0), ('f', -1)):
            jobs[f'{n}_{t}'] = lambda m, fn=fn, k=k: fn(m, k)
    for n, fn in HAIRS.items():
        jobs['hair_' + n] = fn
    for n, fn in ACCS.items():
        jobs['acc_' + n] = fn
    # Last, so that the pieces above keep their own chance.
    jobs['hair_curls'] = hair_curls
    for n, fn in BEARDS.items():
        jobs['beard_' + n] = fn
    ms = {}
    for i, (n, fn) in enumerate(jobs.items()):
        if want and n not in want:
            continue
        ms[n] = Doll(50 + i)
        ms[n].headed = n.startswith(('hair', 'acc'))
        fn(ms[n])
    rig = {t: [[n, p, [round(float(q), 5) for q in x]] for n, p, x in skeleton(k, False)] for t, k in (('m', 1), ('n', 0), ('f', -1))}
    pack(OUT / 'people.bin', build(ms, {**{n: 0.16 for n in ms}, **{n: 0.05 for n in ms if n.startswith(('hair', 'acc', 'head', 'beard'))}}, None), dict(rig=rig, arm=ARM, head=dict(scale=HEAD, neck=[float(q) for q in NECK], drop=0.78 * (1 - LEG), eye=[float(q) for q in EYE], mouth=MOUTH, curve=CURVE)))
