"""
Animals: a cat and a dog, sculpted, with one skeleton for both.

    blender -b --factory-startup -P tools/art/pets.py -- [lo] [names]

Fur is grown by the game: `metal` carries its length, and slot 2 asks for a coat.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from people import cap, ell, grid_faces, oriented, smax, smin, ss, surface  # noqa: E402

COAT, COLLAR, IRIS = 2, 3, 8
NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw', 'eyeL', 'eyeR', 'lidL', 'lidR', 'earL', 'earR']
for s_ in 'LR':
    NAMES += [f'farm{s_}', f'fore{s_}', f'paw{s_}']
for s_ in 'LR':
    NAMES += [f'thigh{s_}', f'shin{s_}', f'hock{s_}', f'foot{s_}']
NAMES += [f'tail{i}' for i in range(1, 6)]
B = {n: i for i, n in enumerate(NAMES)}
PARENT = dict(hips=None, spine='hips', chest='spine', neck='chest', head='neck', jaw='head', eyeL='head', eyeR='head', lidL='head', lidR='head', earL='head', earR='head')
for s_ in 'LR':
    PARENT |= {f'farm{s_}': 'chest', f'fore{s_}': f'farm{s_}', f'paw{s_}': f'fore{s_}', f'thigh{s_}': 'hips', f'shin{s_}': f'thigh{s_}', f'hock{s_}': f'shin{s_}', f'foot{s_}': f'hock{s_}'}
PARENT |= {f'tail{i}': ('hips' if i == 1 else f'tail{i - 1}') for i in range(1, 6)}

CAT = dict(
    hips=(0, 0.265, -0.145), spine=(0, 0.275, -0.01), chest=(0, 0.275, 0.115), neck=(0, 0.305, 0.170), head=(0, 0.360, 0.205), jaw=(0, 0.368, 0.240),
    eye=(0.0455, 0.4075, 0.2830), er=0.0300, ear=(0.062, 0.462, 0.200),
    farm=(0.052, 0.235, 0.130), fore=(0.053, 0.140, 0.112), paw=(0.052, 0.034, 0.142),
    thigh=(0.056, 0.245, -0.145), shin=(0.066, 0.150, -0.085), hock=(0.064, 0.092, -0.185), foot=(0.062, 0.026, -0.150),
    tail=[(0, 0.296, -0.215), (0, 0.318, -0.290), (0, 0.370, -0.345), (0, 0.440, -0.366), (0, 0.508, -0.356), (0, 0.568, -0.322)],
)
DOG = dict(
    hips=(0, 0.300, -0.165), spine=(0, 0.310, -0.01), chest=(0, 0.312, 0.130), neck=(0, 0.350, 0.185), head=(0, 0.425, 0.220), jaw=(0, 0.420, 0.262),
    eye=(0.0500, 0.4830, 0.3060), er=0.0255, ear=(0.072, 0.540, 0.212),
    farm=(0.060, 0.262, 0.150), fore=(0.061, 0.155, 0.130), paw=(0.060, 0.038, 0.160),
    thigh=(0.062, 0.275, -0.165), shin=(0.074, 0.170, -0.100), hock=(0.071, 0.104, -0.212), foot=(0.069, 0.030, -0.176),
    tail=[(0, 0.352, -0.245), (0, 0.398, -0.300), (0, 0.458, -0.322), (0, 0.512, -0.300), (0, 0.545, -0.258), (0, 0.556, -0.208)],
)


def joints(k):
    out = {}
    for n in NAMES:
        side = -1 if n.endswith('R') else 1
        base = n[:-1] if n[-1] in 'LR' else n
        if n.startswith('tail'):
            p = k['tail'][int(n[4]) - 1]
        else:
            p = k['eye'] if base in ('eye', 'lid') else k[base]
        out[n] = np.array([p[0] * side, p[1], p[2]], F)
    return out


def seg(P, a, b):
    d = b - a
    t = np.clip(((P - a) @ d) / max(d @ d, 1e-9), 0, 1)
    return np.linalg.norm(P - a - t[:, None] * d, axis=1)


def auto(k, trunk):
    """Bones pull what lies next to them."""
    j = joints(k)

    def f(v):
        W = np.zeros((len(v), len(NAMES)), F)
        L = v[:, 0] >= 0
        t = k['tail']
        parts = [('hips', j['hips'] + [0, 0, -0.03], j['spine'] * [1, 1, 0.55] + j['hips'] * [0, 0, 0.45], trunk), ('spine', j['spine'] * [1, 1, 0.55] + j['hips'] * [0, 0, 0.45], j['chest'] * [1, 1, 0.6], trunk), ('chest', j['chest'] * [1, 1, 0.6], j['neck'], trunk), ('neck', j['neck'], j['head'], trunk * 0.80)]
        for n, a, b, r in parts:
            W[:, B[n]] = np.exp(-(np.maximum(seg(v, np.asarray(a, F), np.asarray(b, F)) - r, 0) / 0.022) ** 2) * 0.55 + 1e-7
        for s, on in (('L', L), ('R', ~L)):
            for a, b, r in ((f'farm{s}', f'fore{s}', 0.036), (f'fore{s}', f'paw{s}', 0.026), (f'thigh{s}', f'shin{s}', 0.050), (f'shin{s}', f'hock{s}', 0.028), (f'hock{s}', f'foot{s}', 0.021)):
                W[:, B[a]] = np.where(on, np.exp(-(np.maximum(seg(v, j[a], j[b]) - r, 0) / 0.013) ** 2), 0)
            for a, r in ((f'paw{s}', 0.030), (f'foot{s}', 0.030)):
                e = j[a] + [0, -0.012, 0.028]
                W[:, B[a]] = np.where(on, 1.6 * np.exp(-(np.maximum(seg(v, j[a], e.astype(F)) - r, 0) / 0.010) ** 2) * ss(-v[:, 1], -j[a][1] - 0.022, -j[a][1] + 0.004), 0)
        for i in range(5):
            a, b = np.asarray(t[i], F), np.asarray(t[i + 1], F)
            W[:, B[f'tail{i + 1}']] = np.exp(-(np.maximum(seg(v, a, b) - 0.020, 0) / 0.013) ** 2) * ss(-v[:, 2], -k['tail'][0][2] - 0.018, -k['tail'][0][2] + 0.012)
        # The head is one piece, down to the throat.
        h = ss((v - j['neck']) @ np.array([0, 0.62, 0.78], F), 0.030, 0.085)
        W *= (1 - h)[:, None]
        W[:, B['head']] += h
        return W

    return f


class Beast(Model):
    def add(self, v, f, mat, rig, tint=None, slot=0, fur=0.0, n=None, rough=1.0, uv=None, glow=None, shade=None, uvk=1.0, free=False):
        v = np.asarray(v, F)
        W = rig(v) if callable(rig) else np.tile(np.eye(len(NAMES), dtype=F)[B[rig]], (len(v), 1))
        i = np.argsort(-W, 1)[:, :4]
        w = np.take_along_axis(W, i, 1)
        w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
        k0 = len(self.parts)
        n = smooth_normals(v, np.asarray(f)) if n is None else n
        self.put(v, f, mat, tint, uv, rough=rough, n=n, vary=0, metal=0.0, shade=shade, uvk=uvk)
        p = self.parts[k0]
        tag = np.arange(len(v))
        if uv is None:
            key = {}
            for q, a in enumerate(v):
                key.setdefault(tuple(np.round(a, 6)), q)
            tag = np.array([key[tuple(np.round(a, 6))] for a in p['v']])
        p['si'], p['sw'] = i[tag].astype(np.uint8), w[tag]
        p['glow'] = np.full(len(tag), slot / 255 if glow is None else glow, F)
        p['metal'] = np.broadcast_to(np.asarray(fur, F), len(v))[tag].copy()
        p['free'] = np.full(len(tag), float(free), F)
        return self


def M(P):
    return np.stack([np.abs(P[..., 0]), P[..., 1], P[..., 2]], -1)


def chain(P, pts, radii):
    d = None
    for i in range(len(pts) - 1):
        q = cap(P, pts[i], pts[i + 1], radii[i], radii[i + 1])
        d = q if d is None else np.minimum(d, q)
    return d


def cat_shape(P):
    a = M(P)
    k = CAT
    d = cap(a, (0, 0.262, -0.135), (0, 0.268, 0.105), 0.076, 0.078)
    d = smin(d, ell(a, (0, 0.243, -0.015), (0.076, 0.070, 0.125)), 0.03)
    d = smin(d, ell(a, (0, 0.258, 0.125), (0.074, 0.090, 0.076)), 0.03)
    d = smin(d, cap(a, (0, 0.290, 0.145), (0, 0.365, 0.200), 0.064, 0.058), 0.03)
    d = smin(d, ell(a, (0.047, 0.215, -0.138), (0.047, 0.082, 0.072)), 0.022)
    d = smin(d, ell(a, (0.049, 0.222, 0.128), (0.034, 0.068, 0.046)), 0.022)
    leg = cap(a, (0.053, 0.200, 0.126), (0.053, 0.140, 0.114), 0.033, 0.028)
    leg = smin(leg, cap(a, (0.053, 0.140, 0.114), (0.052, 0.034, 0.140), 0.027, 0.023), 0.012)
    leg = smin(leg, ell(a, (0.052, 0.0245, 0.157), (0.030, 0.0245, 0.038)), 0.012)
    d = smin(d, leg, 0.020)
    h = cap(a, (0.054, 0.205, -0.128), (0.066, 0.150, -0.088), 0.046, 0.034)
    h = smin(h, cap(a, (0.066, 0.150, -0.088), (0.064, 0.092, -0.182), 0.032, 0.020), 0.014)
    h = smin(h, cap(a, (0.064, 0.092, -0.182), (0.062, 0.030, -0.158), 0.020, 0.021), 0.010)
    h = smin(h, ell(a, (0.062, 0.0235, -0.133), (0.029, 0.0235, 0.043)), 0.012)
    d = smin(d, h, 0.018)
    d = smin(d, chain(a, [(0, 0.270, -0.190)] + k['tail'], (0.036, 0.026, 0.024, 0.025, 0.026, 0.025, 0.017)), 0.022)
    # The head: round, with full cheeks and a small muzzle.
    d2 = ell(a, (0, 0.404, 0.216), (0.110, 0.094, 0.096))
    d2 = smin(d2, ell(a, (0.052, 0.374, 0.252), (0.052, 0.040, 0.048)), 0.03)
    d2 = smin(d2, cap(a, (0, 0.412, 0.292), (0, 0.386, 0.313), 0.015, 0.011), 0.024)
    d2 = smin(d2, ell(a, (0.0170, 0.3665, 0.3035), (0.0245, 0.0195, 0.0220)), 0.010)
    d2 = smin(d2, ell(a, (0, 0.3490, 0.2930), (0.0205, 0.0125, 0.0190)), 0.005)
    d2 = smax(d2, -ell(a, (0.0470, 0.4080, 0.3180), (0.0350, 0.0320, 0.0240)), 0.012)
    d2 = smin(d2, smax(np.linalg.norm(a - np.asarray(k['eye'], F), axis=-1) - k['er'] * 1.035, a[..., 1] - 0.389, 0.005), 0.016)
    return smin(d, d2, 0.018)


def dog_shape(P):
    a = M(P)
    k = DOG
    d = cap(a, (0, 0.296, -0.150), (0, 0.306, 0.120), 0.088, 0.094)
    d = smin(d, ell(a, (0, 0.276, 0.0), (0.086, 0.078, 0.13)), 0.03)
    d = smin(d, ell(a, (0, 0.292, 0.145), (0.092, 0.108, 0.086)), 0.03)
    d = smin(d, cap(a, (0, 0.330, 0.165), (0, 0.430, 0.215), 0.078, 0.070), 0.035)
    d = smin(d, ell(a, (0.052, 0.245, -0.158), (0.052, 0.088, 0.078)), 0.024)
    d = smin(d, ell(a, (0.056, 0.250, 0.148), (0.038, 0.074, 0.052)), 0.024)
    leg = cap(a, (0.061, 0.225, 0.146), (0.061, 0.155, 0.132), 0.037, 0.032)
    leg = smin(leg, cap(a, (0.061, 0.155, 0.132), (0.060, 0.038, 0.158), 0.031, 0.028), 0.012)
    leg = smin(leg, ell(a, (0.060, 0.0275, 0.176), (0.035, 0.0275, 0.044)), 0.012)
    d = smin(d, leg, 0.020)
    h = cap(a, (0.060, 0.230, -0.148), (0.074, 0.170, -0.104), 0.052, 0.040)
    h = smin(h, cap(a, (0.074, 0.170, -0.104), (0.071, 0.104, -0.208), 0.037, 0.024), 0.014)
    h = smin(h, cap(a, (0.071, 0.104, -0.208), (0.069, 0.034, -0.184), 0.024, 0.025), 0.010)
    h = smin(h, ell(a, (0.069, 0.0265, -0.158), (0.034, 0.0265, 0.048)), 0.012)
    d = smin(d, h, 0.018)
    d = smin(d, chain(a, [(0, 0.318, -0.215)] + k['tail'], (0.042, 0.032, 0.033, 0.036, 0.037, 0.034, 0.020)), 0.022)
    d2 = ell(a, (0, 0.474, 0.222), (0.106, 0.094, 0.100))
    d2 = smin(d2, ell(a, (0.052, 0.440, 0.250), (0.050, 0.044, 0.056)), 0.03)
    q = a * np.array([0.92, 1.12, 1.0], F)
    d2 = smin(d2, cap(q, (0, 0.438 * 1.12, 0.285), (0, 0.430 * 1.12, 0.366), 0.048, 0.037), 0.030)
    d2 = smin(d2, ell(a, (0.0190, 0.4190, 0.3620), (0.0285, 0.0235, 0.0390)), 0.012)
    d2 = smin(d2, ell(a, (0, 0.3935, 0.3420), (0.0285, 0.0135, 0.0470)), 0.005)
    d2 = smin(d2, ell(a, (0, 0.4500, 0.3900), (0.0205, 0.0175, 0.0200)), 0.012)
    d2 = smax(d2, -ell(a, (0.0520, 0.4840, 0.3370), (0.0300, 0.0270, 0.0210)), 0.012)
    d2 = smin(d2, smax(np.linalg.norm(a - np.asarray(k['eye'], F), axis=-1) - k['er'] * 1.035, a[..., 1] - 0.467, 0.005), 0.016)
    return smin(d, d2, 0.022)


def lengths(v, k, base, cheek, tail):
    """How long the fur is: short on face and paws, long on cheeks, chest and tail (1 = 4 cm)."""
    y, z = v[:, 1], v[:, 2]
    e = np.asarray(k['eye'], F)
    x = np.abs(v[:, 0])
    head = ss((v - np.asarray(k['neck'], F)) @ np.array([0, 0.62, 0.78], F), 0.05, 0.10)
    f = np.full(len(v), base, F)
    f += (np.exp(-(((y - k['neck'][1] + 0.045) / 0.05) ** 2 + ((z - k['neck'][2] - 0.02) / 0.05) ** 2)) * 0.22)  # bib
    side = ss(x, e[0] + 0.018, e[0] + 0.055) * (y < e[1])
    f = f * (1 - head) + head * (0.10 + side * cheek + 0.10 * ss(-z, -e[2] + 0.05, -e[2] + 0.12))
    front = np.exp(-(((x / 0.055) ** 2) + ((y - e[1] + 0.030) / 0.050) ** 2)) * ss(z, e[2] - 0.03, e[2] + 0.0)
    f = f * (1 - 0.85 * front)
    legs = 1 - ss(y, 0.05, 0.17)
    f = f * (1 - legs) + 0.10 * legs
    tl = ss(-z, -k['tail'][0][2] + 0.0, -k['tail'][0][2] + 0.04)
    f = f * (1 - tl) + tail * tl
    # None around the eyes, or they would drown.
    d = np.linalg.norm(np.stack([x, y, z], 1) - e, axis=1) / k['er']
    return np.clip(f * ss(d, 1.02, 1.75), 0, 1)


def jaw_part(k, mouth):
    """How far a point is outside the piece that opens: below the lips, and round behind so that it can turn."""
    my, bend, width, r0, slope = mouth
    jy, jz = k['jaw'][1], k['jaw'][2]

    def f(P):
        x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
        d = y - (my + bend * x**2)
        d = smax(d, r0 - np.hypot(y - jy, z - jz), 0.002)
        d = smax(d, -((z - jz) * math.cos(slope) + (y - jy) * math.sin(slope)), 0.002)
        return smax(d, x - width, 0.006)

    return f


def body(m, k, fn, lo, hi, faces, trunk, mouth, fur, ring):
    part = jaw_part(k, mouth)
    rig = auto(k, trunk)
    cy, cz, tilt = ring
    for which in (0, 1):
        shape = (lambda P: smax(fn(P), -part(P), 0.0022)) if not which else (lambda P: smax(fn(P), part(P) + 0.0007, 0.0022))
        if which:
            jy, jz = k['jaw'][1], k['jaw'][2]
            v, f, n = surface(shape, (-0.06, jy - 0.08, jz - 0.01), (0.06, jy + 0.05, jz + 0.16), 0.0017 if LO else 0.0012, 700 if LO else 2000)
        else:
            v, f, n = surface(shape, lo, hi, 0.0036 if LO else 0.0030, faces)
        v[:, 0][np.abs(v[:, 0]) < 0.0004] = 0
        L = lengths(v, k, *fur)
        # The collar presses the fur down.
        high = (v[:, 1] - cy) * math.cos(tilt) - (v[:, 2] - cz) * math.sin(tilt)
        round_ = np.linalg.norm(v - np.array([0, cy, cz], F), axis=1) < 0.135
        L = L * np.where(round_, np.where(high > 0, ss(high, 0.010, 0.060), ss(-high, 0.010, 0.034)), 1)
        # Inside of the mouth: bare, dark and red.
        q = part(v)
        skin = -fn(v)
        inside = ss(-np.abs(q), -0.0028, -0.0012) * ss(skin, 0.0010, 0.0030)
        bare = np.maximum(inside, ss(-np.abs(q), -0.007, -0.002))
        L = L * (1 - bare)
        red = np.array([0.20, 0.030, 0.034]) * (1 - 0.75 * ss(skin, 0.006, 0.026))[:, None]
        tint = np.ones((len(v), 3), F) * (1 - 0.72 * ss(-np.abs(q), -0.0024, -0.0008) * (1 - inside))[:, None]
        own = inside > 0.15
        fc = own[f].all(1)
        r = 'jaw' if which else rig
        m.add(v, f[~fc], 'felt', r, tint, COAT, L, n, 1.0)
        if fc.any():
            m.add(v, f[fc], 'skin', r, red, 0, 0, n, 0.5)


def eyes(m, k, slit):
    e, r = np.asarray(k['eye'], F), k['er']
    for s, n in ((1, 'L'), (-1, 'R')):
        c = e * [s, 1, 1]
        # Turned a little outwards, as the face is round.
        yaw = s * 0.20
        fw = np.array([math.sin(yaw), 0.02, math.cos(yaw)], F)
        fw /= np.linalg.norm(fw)
        ax = np.cross(np.array([0, 1, 0], F), fw)
        ax /= np.linalg.norm(ax)
        up = np.cross(fw, ax)
        nr, na = (16, 28) if LO else (26, 44)
        t, a = np.meshgrid(np.linspace(0, 1.75, nr), np.linspace(0, TAU, na), indexing='ij')
        P = c + r * (np.sin(t)[..., None] * (np.cos(a)[..., None] * ax + np.sin(a)[..., None] * up) + np.cos(t)[..., None] * fw)
        q = np.hypot(np.sin(t) * np.cos(a) / slit, np.sin(t) * np.sin(a)) / 0.62
        rad = np.sin(t) / 0.86
        pup = 1 - ss(q, 0.90, 1.02)
        ring = ss(rad, 0.86, 1.0)
        light = 1.10 - 0.62 * rad + 0.25 * np.sin(a) * -1 * rad
        # How much of the iris' colour shows: the game paints it.
        col = np.repeat((np.clip(light, 0.2, 1.0) * (1 - pup) * (1 - ring) + 0.02)[..., None], 3, -1)
        P = P.reshape(-1, 3).astype(F)
        f = oriented(P, grid_faces(nr, na), c)
        m.add(P, f, 'marble', 'eye' + n, col.reshape(-1, 3), IRIS, 0, (P - c) / r, 0.10, uv=np.zeros((len(P), 2), F))
        # The light in it.
        for dx, dy, sz in ((-0.34, 0.40, 0.17), (0.30, -0.30, 0.075)):
            d = fw + ax * dx + up * dy
            d /= np.linalg.norm(d)
            u = np.cross(up, d)
            u /= np.linalg.norm(u)
            w = np.cross(d, u)
            g = np.linspace(0, TAU, 15)[:-1]
            Q = c + d * r * 1.012 + np.concatenate([[d * 0], r * sz * (np.cos(g)[:, None] * u + np.sin(g)[:, None] * w)])
            Q = Q.astype(F)
            m.add(Q, oriented(Q, np.array([[0, 1 + j, 1 + (j + 1) % 14] for j in range(14)]), c), 'marble', 'eye' + n, (1, 1, 1), 0, 0, np.tile(d, (15, 1)), 1.0, uv=np.zeros((15, 2), F), glow=1.0)
        # The lid waits above the eye, inside the head, and turns down.
        t, a = np.meshgrid(np.linspace(0.0, 1.50, 12 if LO else 18), np.linspace(0, TAU, na), indexing='ij')
        P = c + r * 1.055 * (np.sin(t)[..., None] * (np.cos(a)[..., None] * ax + np.sin(a)[..., None] * -fw) + np.cos(t)[..., None] * up)
        P = P.reshape(-1, 3).astype(F)
        edge = ss(t.reshape(-1), 1.34, 1.46)
        m.add(P, oriented(P, grid_faces(t.shape[0], na), c), 'felt', 'lid' + n, np.ones((len(P), 3), F) * (0.94 - 0.80 * edge)[:, None], COAT, 0, (P - c) / (r * 1.055), 1.0, free=True)


def leaf_ear(m, k, axis, out, h, w, cup, curve_, fur, inner, thick=0.007, tipw=0.0, power=0.8, flop=0.0):
    """An ear: a bent leaf with a soft back and a pink inside."""
    base = np.asarray(k['ear'], F)
    for s, n in ((1, 'L'), (-1, 'R')):
        up = np.asarray(axis, F) / np.linalg.norm(axis)
        o = np.asarray(out, F) - up * (np.asarray(out, F) @ up)
        o /= np.linalg.norm(o)
        side = np.cross(up, o)
        nu, nv = (9, 10) if LO else (15, 16)
        u, t = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv), indexing='ij')
        half = w * (np.maximum(1 - t, 0) ** power * (1 - tipw) + tipw * np.sqrt(np.maximum(1 - t**2.2, 0))) + 0.0008
        P = base + up * (h * t)[..., None] + side * (half * u)[..., None] + o * (cup * (u**2 - 0.45) * (1 - 0.6 * t) * 1.0 + curve_ * t**2)[..., None]
        P = P + np.array([0, -1, 0], F) * (flop * t**2)[..., None]
        P = P.reshape(-1, 3).astype(F) * [s, 1, 1]
        f = grid_faces(nu, nv)
        nn = smooth_normals(P, oriented_open(P, f, o * [s, 1, 1]))
        ff = oriented_open(P, f, o * [s, 1, 1])
        edge = np.clip(1 - np.minimum(1 - np.abs(u), 1 - t) / 0.22, 0, 1).reshape(-1)
        front = P + nn * thick * 0.5 * (1 - edge)[:, None]
        back = P - nn * thick * 0.5 * (1 - edge)[:, None]
        m.add(back, ff[:, ::-1], 'felt', 'ear' + n, None, COAT, fur, -nn, 1.0)
        if inner is None:
            m.add(front, ff, 'felt', 'ear' + n, None, COAT, fur, nn, 1.0)
        else:
            c = np.asarray(inner, F)[None] * (0.42 + 0.62 * np.clip(t.reshape(-1) * 1.5, 0, 1) * (0.72 + 0.28 * np.abs(u.reshape(-1))))[:, None]
            rim = ss(edge, 0.25, 0.75)
            m.add(front, ff, 'skin', 'ear' + n, c, 0, 0.0, nn, 1.0)
            keep = rim > 0
            fr = ff[keep[ff].all(1)]
            m.add(front + nn * 0.0008, fr, 'felt', 'ear' + n, None, COAT, fur * 0.6 * rim, nn, 1.0)


def hang_ear(m, k, out, down, w, fur, thick=0.013):
    """A dog's ear: over the edge of the head, then down along the cheek."""
    base = np.asarray(k['ear'], F)
    for s, n in ((1, 'L'), (-1, 'R')):
        nu, nv = (9, 12) if LO else (15, 20)
        u, t = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv), indexing='ij')
        x = out * np.sin(np.minimum(t / 0.42, 1) * math.pi / 2) - 0.014 * np.maximum(t - 0.45, 0) ** 1.0 / 0.55
        y = 0.012 * np.sin(np.minimum(t / 0.3, 1) * math.pi) - down * np.maximum(t - 0.10, 0) ** 1.15
        half = w * (0.62 + 0.38 * np.sin(np.minimum(t * 1.35, 1) * math.pi / 2)) * np.sqrt(np.maximum(1 - np.maximum(t - 0.55, 0) ** 2 / 0.2026, 0)) + 0.0006
        P = base + np.stack([x - 0.012 * u**2, y, u * half + 0.016 * t], -1)
        P = P.reshape(-1, 3).astype(F) * [s, 1, 1]
        f = oriented_open(P, grid_faces(nu, nv), (s, 0.4, 0))
        nn = smooth_normals(P, f)
        e = np.clip(1 - np.minimum(1 - np.abs(u), 1 - t) / 0.30, 0, 1).reshape(-1)
        q = (thick * 0.5 * np.sqrt(np.maximum(1 - e**2, 0)))[:, None]
        m.add(P + nn * q, f, 'felt', 'ear' + n, None, COAT, fur, nn, 1.0)
        m.add(P - nn * q, f[:, ::-1], 'felt', 'ear' + n, np.full((len(P), 3), 0.82, F), COAT, 0, -nn, 1.0)


def line(m, fn, pts, r):
    """A thin dark line that follows the face."""
    out = []
    for x, y in pts:
        z = np.linspace(0.45, 0.20, 1200)
        P = np.stack([np.full(1200, x), np.full(1200, y), z], 1).astype(F)
        out.append((x, y, float(z[int(np.argmax(fn(P) < 0))]) + 0.0004))
    tube(m, out, r, 'leather', 'head', (0.03, 0.02, 0.02), sides=5)


def oriented_open(v, f, d):
    f = np.asarray(f).copy()
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    if (n @ np.asarray(d, F)).sum() < 0:
        f = f[:, ::-1]
    return f


def tube(m, pts, r, mat, bone, tint, slot=0, sides=6, rough=1.0):
    """A thin bent thing on one bone."""
    t = Model(1)
    t.tube(np.asarray(pts, F), r, mat, sides, tint=tint, vary=0)
    for p in t.parts:
        m.add(p['v'], p['f'], mat, bone, tint, slot, 0, p.get('n'), rough)


def blob(m, c, r, mat, bone, tint, rough=0.5, slot=0, fn=None):
    v, f = ico(3 if not LO else 2)
    if fn:
        v = fn(v)
    p = (v * r + c).astype(F)
    m.add(p, oriented(p, f, np.asarray(c, F)), mat, bone, tint, slot, 0, None, rough)


def collar(m, fn, tilt, y, z, tag):
    a = np.linspace(0, TAU, 40 if not LO else 24, endpoint=False)
    c = np.array([0, y, z], F)
    e1 = np.array([1, 0, 0], F)
    e2 = np.array([0, math.sin(tilt), math.cos(tilt)], F)
    up = np.cross(e2, e1)
    # As wide as the neck is, all the way round.
    d = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2
    q = np.linspace(0.16, 0.03, 400)
    w = np.array([max(q[int(np.argmax(fn((c + g * q[:, None] + up * o).astype(F)) < 0))] for o in (-0.010, 0, 0.010)) for g in d]) + 0.0035
    for _ in range(3):
        w = np.maximum(w, (np.roll(w, 1) + np.roll(w, -1)) / 2)
    path = c + d * w[:, None]
    r = float(w[len(a) // 4])
    rows = []
    for dy, dr in ((-0.0125, 0.001), (-0.0095, 0.0055), (0.0095, 0.0055), (0.0125, 0.001), (0.009, -0.004), (-0.009, -0.004)):
        rows.append(path + up * dy + d * dr)
    P = np.stack(rows, 1)
    q = len(rows)
    i, j = np.meshgrid(np.arange(len(a)), np.arange(q), indexing='ij')
    f = tri(np.stack([i * q + j, ((i + 1) % len(a)) * q + j, ((i + 1) % len(a)) * q + (j + 1) % q, i * q + (j + 1) % q], -1).reshape(-1, 4))
    v = P.reshape(-1, 3).astype(F)
    n = smooth_normals(v, f)
    if ((v - c) * n).sum() < 0:
        f, n = f[:, ::-1], -n
    m.add(v, f, 'leather', 'neck', None, COLLAR, 0, n, 0.8)
    p = c + e2 * (float(w[int(np.argmin(np.abs(a - math.pi / 2)))]) + 0.010) - up * 0.018
    if tag == 'bell':
        blob(m, p, 0.0135, 'metal', 'neck', rgb(240, 186, 74), 0.5)
        blob(m, p + [0, -0.004, 0.0115], np.array([0.0065, 0.0016, 0.003]), 'leather', 'neck', rgb(40, 26, 20), 1.0)
    else:
        o = heart(0.017)
        g = Model(1)
        g.plate(o, 0.004, 'metal', tuple(p), 0.001, tint=rgb(240, 186, 74))
        for q_ in g.parts:
            m.add(q_['v'], q_['f'], 'metal', 'neck', rgb(240, 186, 74), 0, 0, q_.get('n'), 0.5)


def cat(m):
    k = CAT
    body(m, k, cat_shape, (-0.16, -0.01, -0.42), (0.16, 0.62, 0.36), 6200 if LO else 15000, 0.078, (0.3545, 7.0, 0.034, 0.026, 1.05), (0.30, 0.42, 0.46), (0.322, 0.176, -0.72))
    eyes(m, k, 0.62)
    leaf_ear(m, k, (0.32, 1.0, -0.10), (0.30, 0.0, 1.0), 0.104, 0.050, 0.030, -0.006, 0.16, rgb(236, 150, 140))
    line(m, cat_shape, [(0, 0.3790), (0, 0.3690), (0, 0.3570)], 0.0012)
    blob(m, (0, 0.3845, 0.3225), np.array([0.0112, 0.0074, 0.0070]), 'skin', 'head', rgb(206, 84, 88), 0.5, fn=lambda v: v * np.stack([0.62 + 0.38 * np.clip(v[:, 1] + 0.6, 0, 1.3), np.ones(len(v)), np.ones(len(v))], 1))
    for s in (-1, 1):
        for i in range(3):
            a = np.array([s * 0.024, 0.3705 - 0.0055 * i, 0.318 - 0.002 * i], F)
            t = np.linspace(0, 1, 7)[:, None]
            e = np.array([s * 0.088, 0.020 - 0.016 * i, -0.012], F)
            pts = a + e * t + np.array([0, -0.016, -0.018], F) * t**2
            tube(m, pts, np.linspace(0.00085, 0.0002, 7), 'marble', 'head', (0.95, 0.95, 0.95), sides=4)
    collar(m, cat_shape, -0.72, 0.322, 0.176, 'bell')


def dog(m):
    k = DOG
    body(m, k, dog_shape, (-0.18, -0.01, -0.40), (0.18, 0.62, 0.43), 6600 if LO else 16000, 0.092, (0.4060, 6.0, 0.040, 0.036, 1.05), (0.42, 0.30, 0.75), (0.374, 0.190, -0.66))
    line(m, dog_shape, [(0, 0.4440), (0, 0.4290), (0, 0.4100)], 0.0014)
    eyes(m, k, 1.0)
    hang_ear(m, k, 0.037, 0.170, 0.056, 0.24)
    blob(m, (0, 0.4580, 0.4040), np.array([0.0200, 0.0138, 0.0128]), 'skin', 'head', rgb(34, 26, 28), 0.35, fn=lambda v: v * np.stack([0.70 + 0.30 * np.clip(v[:, 1] + 0.5, 0, 1.2), np.ones(len(v)), np.ones(len(v))], 1))
    # A tongue that shows when it pants.
    t, u = np.meshgrid(np.linspace(0, 1, 9), np.linspace(-1, 1, 7), indexing='ij')
    P = np.stack([u * 0.0135 * np.sqrt(np.maximum(1 - (t * 0.96) ** 6, 0.02)), 0.4100 - 0.005 * t**3 - 0.0016 * u**2, 0.300 + 0.086 * t], -1).reshape(-1, 3).astype(F)
    f = oriented_open(P, grid_faces(9, 7), (0, 1, 0))
    n = smooth_normals(P, f)
    m.add(np.concatenate([P, P - [0, 0.003, 0]]), np.concatenate([f, f[:, ::-1] + len(P)]), 'skin', 'jaw', rgb(232, 112, 116), 0, 0, np.concatenate([n, -n]), 0.45)
    collar(m, dog_shape, -0.66, 0.374, 0.190, 'heart')


PETS = dict(cat=(cat, CAT), dog=(dog, DOG))

if __name__ == '__main__':
    want = [a for a in sys.argv[sys.argv.index('--') + 1:] if a != 'lo']
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    ms, rig, marks = {}, {}, {}
    for i, (n, (fn, k)) in enumerate(PETS.items()):
        if want and n not in want:
            continue
        ms[n] = Beast(80 + i)
        fn(ms[n])
        j = joints(k)
        rig[n] = [[b, PARENT[b], [round(float(q), 5) for q in j[b]]] for b in NAMES]
        marks[n] = dict(eye=k['eye'], er=k['er'], neck=k['neck'], ear=k['ear'], tail=k['tail'], paw=k['paw'], foot=k['foot'])
    pack(OUT / 'pets.bin', build(ms, {n: 0.10 for n in ms}, None), dict(rig=rig, marks=marks))
