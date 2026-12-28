"""
Leaves, blossoms and wild flowers modelled one by one and photographed onto one sheet of 4 x 4 cards.

    blender -b --factory-startup -P tools/art/foliage.py -- <out folder> <pixels>
"""
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from blend import *  # noqa: E402,F403

rng = np.random.default_rng(8)
PARTS4, PARTS3 = [], []
CELL = [0.0, 0.0]


def tones(n, *colors, vary=0.13):
    pal = np.stack([srgb(*c) for c in colors])
    c = pal[rng.integers(0, len(pal), n)]
    return (c * (1 + rng.normal(size=(n, 1)) * vary) * (1 + rng.normal(size=(n, 3)) * vary * 0.3)).clip(0.003, 1).astype(F)


def put(part):
    v, f, c = part
    v = v.copy()
    v[:, 0] += CELL[0]
    v[:, 1] += CELL[1]
    (PARTS4 if f.shape[1] == 4 else PARTS3).append((v, f, c))


def stem(points, r0, r1, color):
    p = np.asarray(points, F)
    t = np.linspace(0, 1, 24)
    k = np.linspace(0, 1, len(p))
    q = np.stack([np.interp(t, k, p[:, i]) for i in range(3)], 1).astype(F)
    for _ in range(2):
        q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    put(tube(q, np.linspace(r0, r1, 24), srgb(*color), 8))
    return q


def facing(n, yaw, tilt=0.45, up=0.25):
    """Leaves seen from above, each turned a little."""
    return rotations(yaw, rng.normal(size=n) * tilt - up, rng.normal(size=n) * tilt)


def branch(kind, size, colors, twigs, per, bark, spread=0.95, curl=0.35, reach=0.36, tip=None):
    main = stem([(0, -0.49, 0), (0.02, -0.2, 0.02), (-0.02, 0.08, 0.03), (0.01, 0.34, 0.0)], 0.012, 0.004, bark)
    for i in range(twigs):
        s = 0.12 + 0.86 * i / max(twigs - 1, 1)
        a = main[int(s * 23)]
        side = 1 if i % 2 else -1
        ang = math.pi / 2 - side * (spread * (1.15 - 0.6 * s) + rng.normal() * 0.1)
        L = reach * (1.0 - 0.55 * abs(s - 0.35)) * (0.85 + rng.random() * 0.3)
        b = a + np.array([math.cos(ang) * L, math.sin(ang) * L, rng.normal() * 0.05])
        mid = (a + b) / 2 + np.array([-math.sin(ang), math.cos(ang), 0]) * side * -0.03
        tw = stem([a, mid, b], 0.005, 0.002, bark)
        n = per
        t = np.linspace(0.18, 1.0, n)
        pos = tw[(t * 23).astype(int)] + rng.normal(size=(n, 3)) * 0.006
        pos[:, 2] += 0.01 + rng.random(n) * 0.05
        yaw = ang + np.where(np.arange(n) % 2 == 0, 1, -1) * (0.75 + rng.random(n) * 0.35) * (1.15 - t)
        k = size * (0.75 + rng.random(n) * 0.5) * (1.1 - 0.3 * t)
        c = tones(n, *colors)
        put(leaves(rng, kind, pos.astype(F), facing(n, yaw), k.astype(F), c, curl, 0.4, 0.24, 18, None if tip is None else tones(n, *tip)))
    n = 5
    end = main[-1]
    yaw = math.pi / 2 + np.linspace(-0.9, 0.9, n)
    put(leaves(rng, kind, (end + np.zeros((n, 3))).astype(F), facing(n, yaw, 0.3), (size * (0.8 + rng.random(n) * 0.4)).astype(F), tones(n, *colors), curl, 0.4, 0.24, 18))


def flower(center, r, petals, colors, heart, tilt=(0.0, 0.0), kind='round', cup=0.25, ring=1, stamens=0):
    """One flower, facing the camera, leaning by `tilt`."""
    lean = rotations(np.zeros(1), np.full(1, tilt[0]), np.full(1, tilt[1]))[0]
    for q in range(ring):
        n = petals
        yaw = np.arange(n) / n * 2 * np.pi + q * np.pi / n + rng.random() * 6
        base = rotations(yaw, np.full(n, -cup - 0.25 * q) + rng.normal(size=n) * 0.07, rng.normal(size=n) * 0.1)
        rot = np.einsum('ij,njk->nik', lean, base).astype(F)
        c = tones(n, *colors, vary=0.06)
        inner = c * np.array([0.92, 0.70, 0.76], F)
        pos = np.repeat(np.asarray(center, F)[None], n, 0) + rot[:, :, 0] * r * 0.08
        put(leaves(rng, kind, pos, rot, np.full(n, r * (1 - 0.25 * q), F), inner, 0.25, 0.7, 0.05, 14, c))
    m = 14 if stamens else 26
    d = rng.random(m) ** 0.5 * r * (0.13 if stamens else 0.22)
    a = rng.random(m) * 6.28
    p = np.stack([np.cos(a) * d, np.sin(a) * d, np.full(m, r * 0.10)], 1) @ lean.T + center
    put(pebbles(rng, p.astype(F), np.full(m, r * 0.055, F), tones(m, *heart), 1, 0.9, 0.1))
    if stamens:
        a = rng.random(stamens) * 6.28
        L = r * (0.22 + rng.random(stamens) * 0.22)
        p = np.stack([np.cos(a) * L, np.sin(a) * L, np.full(stamens, r * 0.22)], 1) @ lean.T + center
        put(pebbles(rng, p.astype(F), np.full(stamens, r * 0.03, F), tones(stamens, (226, 170, 60), (240, 200, 90)), 1, 1, 0.1))


def blossom(n, r, colors, heart, bark, leaf, spread=0.33):
    main = stem([(0, -0.49, -0.05), (0.03, -0.15, -0.04), (-0.02, 0.2, -0.05)], 0.013, 0.005, bark)
    pts = []
    for i in range(7):
        a = main[4 + i * 2]
        ang = math.pi / 2 + (1 if i % 2 else -1) * (0.5 + rng.random() * 0.7)
        L = 0.16 + rng.random() * 0.2
        q = stem([a, a + np.array([math.cos(ang) * L * 0.5, math.sin(ang) * L * 0.55, 0]), a + np.array([math.cos(ang) * L, math.sin(ang) * L, 0.01])], 0.005, 0.002, bark)
        pts += [q[10], q[16], q[-1]]
    k = 16
    yaw = rng.random(k) * 6.28
    at = np.array([pts[j % len(pts)] for j in range(k)]) + rng.normal(size=(k, 3)) * 0.02
    put(leaves(rng, 'beech', at.astype(F), facing(k, yaw), (0.10 + rng.random(k) * 0.06).astype(F), tones(k, *leaf), 0.3, 0.3, 0.2, 16))
    done = []
    tries = 0
    while len(done) < n and tries < 4000:
        tries += 1
        b = pts[rng.integers(0, len(pts))]
        c = b + np.array([rng.normal() * 0.09, rng.normal() * 0.09, 0])
        if math.hypot(c[0], (c[1] - 0.04) * 0.85) > 0.41 or any(math.hypot(c[0] - d[0], c[1] - d[1]) < r * 0.72 for d in done):
            continue
        done.append(c)
    for c in sorted(done, key=lambda c: -math.hypot(c[0], c[1])):
        s = r * (0.8 + rng.random() * 0.4)
        flower(np.array([c[0], c[1], 0.05 + rng.random() * 0.10]), s, 5, colors, heart, (rng.normal() * 0.42, rng.normal() * 0.42), stamens=9)


def plant(kind):
    """Wild flowers seen from the side, rooted at the bottom."""
    if kind == 'daisy':
        n = 34
        root = np.column_stack([rng.normal(size=n) * 0.06, np.full(n, -0.5), rng.normal(size=n) * 0.03]).astype(F)
        c = tones(n, (70, 104, 40), (88, 122, 50))
        put(leaves(rng, 'long', root, rotations(math.pi / 2 + rng.normal(size=n) * 0.75, rng.normal(size=n) * 0.4, rng.normal(size=n) * 0.6), (0.22 + rng.random(n) * 0.2).astype(F), c, 0.8, 0.3, 0.2, 14))
        for i in range(9):
            x = (i - 4) * 0.085 + rng.normal() * 0.02
            y = 0.30 - abs(i - 4) * 0.045 + rng.normal() * 0.09
            stem([(rng.normal() * 0.03, -0.5, 0), (x * 0.55, -0.1, 0.03), (x, y, 0.03)], 0.006, 0.0045, (92, 126, 54))
            flower(np.array([x, y, 0.05]), 0.088 * (0.85 + rng.random() * 0.3), 17, ((250, 248, 242), (255, 252, 246)), ((240, 186, 40), (226, 160, 30)), (rng.normal() * 0.35, -0.55 + rng.normal() * 0.25), 'long', 0.08, 2)
    elif kind == 'poppy':
        n = 30
        root = np.column_stack([rng.normal(size=n) * 0.06, np.full(n, -0.5), rng.normal(size=n) * 0.03]).astype(F)
        put(leaves(rng, 'long', root, rotations(math.pi / 2 + rng.normal(size=n) * 0.7, rng.normal(size=n) * 0.4, rng.normal(size=n) * 0.6), (0.24 + rng.random(n) * 0.2).astype(F), tones(n, (86, 116, 62), (104, 132, 74)), 0.7, 0.3, 0.2, 14))
        for i in range(6):
            x = (i - 2.5) * 0.13 + rng.normal() * 0.02
            y = 0.28 - abs(i - 2.5) * 0.05 + rng.normal() * 0.08
            stem([(rng.normal() * 0.03, -0.5, 0), (x * 0.5, -0.1, 0.03), (x, y, 0.03)], 0.0055, 0.0045, (106, 130, 70))
            flower(np.array([x, y, 0.05]), 0.125 * (0.85 + rng.random() * 0.3), 5, ((214, 46, 30), (228, 66, 38), (196, 34, 28)), ((40, 30, 34), (62, 52, 44)), (rng.normal() * 0.3, -0.7 + rng.normal() * 0.3), 'round', 0.55)
    elif kind == 'lavender':
        n = 60
        root = np.column_stack([rng.normal(size=n) * 0.08, np.full(n, -0.5), rng.normal(size=n) * 0.04]).astype(F)
        put(leaves(rng, 'long', root, rotations(math.pi / 2 + rng.normal(size=n) * 0.55, rng.normal(size=n) * 0.3, rng.normal(size=n) * 0.6), (0.2 + rng.random(n) * 0.18).astype(F), tones(n, (120, 138, 104), (142, 158, 122)), 0.3, 0.3, 0.12, 10))
        for i in range(17):
            f = (i - 8) / 8
            x = f * 0.36 + rng.normal() * 0.015
            y = 0.40 - f * f * 0.13 + rng.normal() * 0.05
            q = stem([(f * 0.05, -0.5, 0), (x * 0.45, -0.05, 0.02 + rng.random() * 0.04), (x, y, 0.03 + rng.random() * 0.05)], 0.0045, 0.003, (128, 146, 104))
            m = 46
            t = np.sort(rng.random(m))
            at = q[np.clip((14 + t * 9.5).astype(int), 0, 23)] + np.column_stack([rng.normal(size=m) * 0.011, rng.normal(size=m) * 0.012, rng.random(m) * 0.02])
            put(pebbles(rng, at.astype(F), (0.012 + rng.random(m) * 0.007).astype(F), tones(m, (128, 98, 186), (152, 118, 206), (108, 82, 168), (176, 148, 220)), 1, 0.9, 0.2))
    elif kind == 'tuft':
        n = 150
        root = np.column_stack([rng.normal(size=n) * 0.10, np.full(n, -0.5), rng.normal(size=n) * 0.05]).astype(F)
        yaw = np.pi / 2 + rng.normal(size=n) * 0.42
        c = tones(n, (70, 98, 36), (84, 112, 42), (60, 88, 34))
        put(ribbons(root, yaw.astype(F), (rng.normal(size=n) * 0.12).astype(F), (rng.normal(size=n) * 0.3).astype(F), (0.4 + rng.random(n) * 0.5).astype(F), (0.011 + rng.random(n) * 0.008).astype(F), (rng.normal(size=n) * 0.8).astype(F), c * 0.75, tones(n, (140, 162, 72), (160, 170, 84), (184, 172, 104)), 9, 0.3, 2.0))


def cypress():
    """Dense scale-like sprays."""
    main = stem([(0, -0.49, 0), (0, 0.0, 0.01), (0, 0.4, 0)], 0.012, 0.004, (92, 70, 50))
    for i in range(34):
        s = 0.02 + 0.95 * i / 33
        a = main[int(s * 23)]
        side = 1 if i % 2 else -1
        ang = math.pi / 2 - side * (0.62 - 0.25 * s + rng.normal() * 0.08)
        L = 0.34 * (1 - 0.6 * s) + 0.08
        q = stem([a, a + np.array([math.cos(ang) * L * 0.5, math.sin(ang) * L * 0.5, 0.02]), a + np.array([math.cos(ang - side * -0.15) * L, math.sin(ang) * L * 1.05, 0.03 * rng.normal()])], 0.004, 0.0015, (74, 92, 44))
        m = 70
        t = np.sort(rng.random(m)) ** 0.8
        at = q[(t * 23).astype(int)] + rng.normal(size=(m, 3)) * 0.006
        yaw = ang + rng.normal(size=m) * 0.75
        put(leaves(rng, 'long', at.astype(F), facing(m, yaw, 0.5, 0.2), (0.036 + rng.random(m) * 0.03).astype(F), tones(m, (58, 84, 44), (72, 98, 50), (48, 72, 40), (92, 112, 58)), 0.2, 0.5, 0.1, 6))


def hanging(kind, colors, blooms=None):
    """A strand that falls from the top."""
    for s in range(5):
        x0 = (s - 2) * 0.17 + rng.normal() * 0.03
        L = 0.95 - abs(s - 2) * 0.13 - rng.random() * 0.12
        q = stem([(x0, 0.5, 0), (x0 + rng.normal() * 0.05, 0.5 - L * 0.5, 0.02), (x0 + rng.normal() * 0.06, 0.5 - L, 0)], 0.005, 0.002, (96, 82, 54))
        n = 26
        t = np.linspace(0.02, 1, n)
        pos = q[(t * 23).astype(int)] + rng.normal(size=(n, 3)) * 0.012
        pos[:, 2] += rng.random(n) * 0.06
        yaw = -math.pi / 2 + np.where(np.arange(n) % 2 == 0, 1, -1) * (0.5 + rng.random(n) * 0.7)
        k = (0.15 if kind == 'ivy' else 0.12) * (0.7 + rng.random(n) * 0.6) * (1.15 - 0.6 * t)
        put(leaves(rng, kind, pos.astype(F), facing(n, yaw, 0.3, -0.1), k.astype(F), tones(n, *colors), 0.4, 0.3, 0.3, 18))
        if blooms:
            for _ in range(11):
                c = q[rng.integers(1, 23)] + np.array([rng.normal() * 0.05, rng.normal() * 0.02, 0.07 + rng.random() * 0.04])
                flower(c, 0.062 * (0.8 + rng.random() * 0.5), 3, blooms, ((250, 236, 190), (255, 246, 214)), (rng.normal() * 0.6, rng.normal() * 0.6), 'beech', 0.5)


def fern():
    for f in range(7):
        a = math.pi / 2 + (f - 3) * 0.36
        L = 0.9 - abs(f - 3) * 0.07
        q = stem([(0, -0.5, 0.02 * f), (math.cos(a) * L * 0.45, -0.5 + math.sin(a) * L * 0.6, 0.05 + 0.01 * f), (math.cos(a) * L * 0.95, -0.5 + math.sin(a) * L * 0.86, 0.0)], 0.005, 0.0015, (104, 120, 54))
        n = 44
        t = np.repeat(np.linspace(0.12, 1, n // 2), 2)
        k = (t * 23).astype(int)
        d = np.gradient(q, axis=0)[k]
        yaw = np.arctan2(d[:, 1], d[:, 0]) + np.where(np.arange(n) % 2 == 0, 1, -1) * 1.15
        size = 0.20 * np.sin(np.pi * np.clip(t * 0.9 + 0.12, 0, 1)) + 0.015
        put(leaves(rng, 'long', q[k].astype(F), facing(n, yaw, 0.14, 0.05), size.astype(F), tones(n, (76, 112, 42), (92, 130, 50), (66, 98, 40)), 0.5, 0.2, 0.25, 12))


GREEN = ((70, 108, 38), (86, 124, 44), (60, 96, 36), (104, 138, 54))
CELLS = [
    lambda: branch('beech', 0.135, GREEN, 9, 8, (98, 76, 56)),
    lambda: branch('beech', 0.115, GREEN, 11, 9, (98, 76, 56), 1.15, 0.5, 0.34),
    lambda: branch('oak', 0.19, ((74, 104, 38), (92, 120, 46), (62, 90, 36)), 8, 6, (92, 74, 58)),
    lambda: hanging('ivy', ((48, 82, 36), (62, 98, 42), (40, 70, 34), (88, 118, 58))),
    lambda: blossom(27, 0.105, ((252, 214, 224), (250, 196, 212), (255, 232, 236)), ((190, 70, 96), (214, 104, 120)), (84, 58, 48), ((120, 128, 60), (146, 110, 66))),
    lambda: blossom(33, 0.090, ((250, 190, 208), (246, 172, 196), (255, 222, 230)), ((184, 60, 90), (208, 96, 116)), (84, 58, 48), ((126, 122, 60), (150, 104, 66))),
    lambda: hanging('beech', ((72, 108, 42), (88, 124, 50)), ((212, 44, 128), (226, 70, 150), (196, 34, 112))),
    cypress,
    lambda: plant('lavender'),
    lambda: plant('daisy'),
    lambda: plant('poppy'),
    fern,
    lambda: plant('tuft'),
    lambda: branch('round', 0.115, ((56, 88, 40), (70, 104, 46), (46, 76, 36)), 12, 8, (90, 72, 52), 1.2, 0.3, 0.36),
    lambda: blossom(15, 0.135, ((226, 60, 76), (238, 96, 104), (210, 42, 62)), ((240, 190, 90), (226, 160, 60)), (80, 88, 46), ((58, 92, 42), (72, 106, 48))),
    lambda: branch('long', 0.15, ((116, 132, 88), (138, 152, 108), (98, 114, 76)), 12, 9, (122, 108, 90), 0.9, 0.2, 0.36),
]

if __name__ == '__main__':
    a = args()
    out, res = Path(a[0]), int(a[1])
    out.mkdir(parents=True, exist_ok=True)
    reset()
    mat, show = map_material(0.12)
    for i, make in enumerate(CELLS):
        # Cell 0 sits top left; each card leaves a margin so that neighbours never bleed in.
        CELL[0], CELL[1] = (i % 4 + 0.5) * 1.06 - 2.12, 2.12 - (i // 4 + 0.5) * 1.06
        make()
    for parts, name in ((PARTS4, 'quads'), (PARTS3, 'tris')):
        v, f, c = join(parts)
        mesh(name, v, f, c, 0.6, mat=mat)
        print(name, len(f), flush=True)
    camera(4.24)
    maps = {}
    for mode, spp in (('albedo', 48), ('normal', 32), ('ao', 48)):
        show(mode)
        maps[mode] = shot(out / '_leaf.exr', res, spp, True)
    (out / '_leaf.exr').unlink()
    al = maps['albedo'][..., 3:4]
    un = lambda x: x[..., :3] / np.maximum(x[..., 3:4], 1e-3)
    ao = np.clip(un(maps['ao'])[..., :1], 0, 1)
    png(out / 'foliage_a.png', np.concatenate([to_srgb(un(maps['albedo']) * (0.45 + 0.55 * ao)), al], -1))
    n = un(maps['normal'])
    n = np.where(n[..., 2:3] < 0, -n, n)  # leaves have two sides
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    png(out / 'foliage_n.png', np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, ao[..., 0]], -1))
    print('FOLIAGE done', flush=True)
