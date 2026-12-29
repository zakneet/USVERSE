"""
The rock that carries the island, with everything that floats around it.

    blender -b --factory-startup -P tools/art/cliffs.py -- <map folder> [lo]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import DARKWOOD, OAK, bulbs, drum, gable, gable_roof  # noqa: E402,F401
from areas import M, gy  # noqa: E402
from plants import cypress, unit  # noqa: E402

EDGE = np.array(M['edge'], F)


def hash3(i, j, k):
    h = (i * 374761393 + j * 668265263 + k * 1440662683).astype(np.int64) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF).astype(F) / 0xFFFFFF


def noise3(p):
    i = np.floor(p).astype(np.int64)
    f = (p - i).astype(F)
    f = f * f * (3 - 2 * f)
    out = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = np.where(a, f[:, 0], 1 - f[:, 0]) * np.where(b, f[:, 1], 1 - f[:, 1]) * np.where(c, f[:, 2], 1 - f[:, 2])
                out = out + w * hash3(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c)
    return out * 2 - 1


def fbm3(p, o=4):
    s, a = 0, 0.5
    for _ in range(o):
        s = s + a * noise3(p)
        p = p * 2.03 + 13.7
        a *= 0.5
    return s


def blocks(p, size, rng, n=900):
    """Large broken blocks: each cell of space is cut by its own slanted plane."""
    lo, hi = p.min(0), p.max(0)
    c = rng.random((n, 3)) * (hi - lo) + lo
    d = rng.normal(size=(n, 3))
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    out = np.empty(len(p), F)
    for s in range(0, len(p), 4000):
        q = p[s:s + 4000]
        dist = ((q[:, None] - c[None]) ** 2 * np.array([1, 1.7, 1])).sum(2)
        k = np.argmin(dist, 1)
        out[s:s + 4000] = ((q - c[k]) * d[k]).sum(1) / size + (hash3(k, k * 3, k * 7) - 0.5) * 1.1
    return out


def cliff(m):
    S, R = (430, 30) if LO else (960, 66)
    a = np.linspace(0, TAU, S + 1)[:-1]
    e = np.interp(a / TAU * 1440, np.arange(1441), np.append(EDGE, EDGE[0]))
    t = np.linspace(0, 1, R + 1) ** 1.25
    prof_t = np.array([0, 0.02, 0.06, 0.14, 0.26, 0.42, 0.6, 0.78, 0.92, 1.0])
    prof_r = np.array([1.0, 1.012, 1.0, 0.965, 0.88, 0.70, 0.47, 0.27, 0.11, 0.0])
    f = np.interp(t, prof_t, prof_r)
    big = noise3(np.stack([np.cos(a) * 1.7, np.sin(a) * 1.7, a * 0 + 3], 1))
    depth = 21 + 4.5 * big
    A, T = np.meshgrid(a, t, indexing='ij')
    E, Df = e[:, None], depth[:, None]
    lobes = noise3(np.stack([np.cos(A).ravel() * 3.1, np.sin(A).ravel() * 3.1, T.ravel() * 1.5 + 9], 1)).reshape(A.shape)
    rad = E * (np.interp(T.ravel(), prof_t, prof_r).reshape(T.shape) * (1 + 0.16 * lobes * np.clip(T * 5, 0, 1)))
    x, z = np.sin(A) * rad, np.cos(A) * rad
    top = gy((np.sin(a) * e * 0.998), (np.cos(a) * e * 0.998))[:, None]
    y = top - T * Df
    # Points hang down where the rock is thick.
    p = np.stack([x, y, z], -1).reshape(-1, 3).astype(F)
    y = y - (np.clip(T - 0.35, 0, 1) * 7 * (0.5 + 0.5 * noise3(p * [0.16, 0.0, 0.16] + 5)).reshape(T.shape))
    p = np.stack([x, y, z], -1).reshape(-1, 3).astype(F)
    out = np.stack([np.sin(A), -0.25 + 0 * A, np.cos(A)], -1).reshape(-1, 3)
    grow = np.clip(T.ravel() * 22, 0, 1)
    warp = p + np.stack([noise3(p * 0.3 + 1), noise3(p * 0.3 + 7), noise3(p * 0.3 + 17)], 1) * 0.9
    b = blocks(warp, 1.0, m.rng, 500 if LO else 1500)
    layer = p[:, 1] * 0.62 + 0.8 * noise3(p * 0.12)
    ledge = (layer - np.floor(layer)) ** 0.6
    d = 1.5 * fbm3(p * 0.17, 3) + 0.55 * np.clip(b, -1.3, 1.3) + 0.55 * (0.5 - ledge) + 0.22 * fbm3(p * 0.9, 3)
    p = p + out * (d * grow)[:, None]
    n = R + 1
    i, j = np.meshgrid(np.arange(S), np.arange(R), indexing='ij')
    i2 = (i + 1) % S
    q = np.stack([i * n + j, i * n + j + 1, i2 * n + j + 1, i2 * n + j], -1).reshape(-1, 4)
    fc = clean(p, tri(q))
    c = rgb(222, 206, 186)
    k = 0.82 + 0.26 * noise3(p * 0.35) + 0.16 * (ledge - 0.5)
    tint = c[None] * k[:, None]
    # Damp and greener near the top.
    g = np.clip(1 - T.ravel() * 9, 0, 1)[:, None]
    tint = tint * (1 - g) + tint * np.array([0.72, 0.86, 0.52]) * g
    m.put(p, fc, 'rock', tint.astype(F), vary=0)
    # Grass, ivy and flowers hang over the rim.
    P = p.reshape(S, n, 3)
    for _ in range(230 if LO else 520):
        k = int(m.rng.integers(0, S))
        o = np.array([math.sin(a[k]), 0, math.cos(a[k])], F)
        near = math.hypot(math.sin(a[k]) * e[k] - 25.8, math.cos(a[k]) * e[k] - 28.2) < 1.6
        if near:
            continue
        u = m.rng.random()
        if u < 0.55:
            s = 0.5 + m.rng.random() * 0.35
            m.card('tuft', P[k, 0] - o * 0.12 + [0, 0.02, 0], o * 1.0 + [0, 0.25, 0] + m.rng.normal(size=3) * 0.2, o * -0.3 + [0, 1, 0], s, sway=0.45, season=0.3, tint=(0.72, 0.9, 0.55), bend=0.9)
        elif u < 0.88:
            s = 1.3 + m.rng.random() * 1.6
            r = 2 if not LO else 1
            q = P[k, r] + o * 0.2
            m.card('ivy', q - [0, s * 0.92, 0] + o * 0.18, unit(np.array([0, 1, 0]) - o * 0.1 + m.rng.normal(size=3) * 0.05), o, s, sway=0.35, season=0.4, shade=0.8, width=0.75, tint=(0.95, 1.05, 0.85))
        else:
            s = 1.0 + m.rng.random() * 0.9
            q = P[k, 1] + o * 0.24
            m.card('bougainvillea', q - [0, s * 0.9, 0] + o * 0.2, unit(np.array([0, 1, 0]) - o * 0.12), o, s, sway=0.3, season=0.0, shade=0.9)
    # Roots.
    for _ in range(26):
        k = int(m.rng.integers(0, S))
        o = np.array([math.sin(a[k]), 0, math.cos(a[k])], F)
        L = 1.4 + m.rng.random() * 2.6
        r = P[k, 1] + o * 0.05 - [0, 0.2, 0]
        w = np.cross(o, [0, 1, 0]) * (m.rng.random() - 0.5)
        m.tube(curve([r - o * 0.4, r + o * 0.25 - [0, 0.3, 0], r + o * (0.15 + 0.2 * m.rng.random()) + w * L * 0.6 - [0, L * 0.55, 0], r + o * 0.3 + w * L - [0, L, 0]], 14), np.linspace(0.06, 0.008, 13), 'bark', 6, tint=rgb(190, 160, 134))


def chunk(m, s=1.0, trees=0, seed=0, tall=1.0):
    """A small island of its own."""
    S, R = (30, 11) if LO else (64, 24)
    a = np.linspace(0, TAU, S + 1)[:-1]
    wob = 1 + 0.2 * noise3(np.stack([np.cos(a) * 1.3 + seed * 7.3, np.sin(a) * 1.3, a * 0 + seed], 1))
    t = np.linspace(0, 1, R + 1)
    A, T = np.meshgrid(a, t, indexing='ij')
    W = wob[:, None]
    f = np.interp(T, [0, 0.05, 0.3, 0.65, 0.9, 1], [1, 1.03, 0.86, 0.45, 0.14, 0.0])
    p = np.stack([np.sin(A) * f * W, -T * 1.55 * tall - 0.02, np.cos(A) * f * W], -1).reshape(-1, 3)
    o = np.stack([np.sin(A), 0 * A - 0.2, np.cos(A)], -1).reshape(-1, 3)
    d = 0.22 * fbm3(p * 1.6 + seed * 3, 3) + 0.10 * np.clip(blocks(p * 3 + 0.3 * seed, 1.0, m.rng, 60), -1, 1)
    p = ((p + o * (d * np.clip(T.ravel() * 9, 0, 1))[:, None]) * s).astype(F)
    n = R + 1
    i, j = np.meshgrid(np.arange(S), np.arange(R), indexing='ij')
    i2 = (i + 1) % S
    q = np.stack([i * n + j, i * n + j + 1, i2 * n + j + 1, i2 * n + j], -1).reshape(-1, 4)
    m.put(p, clean(p, tri(q)), 'rock', rgb(222, 206, 186) * 0.95, vary=0.05)
    # Its meadow.
    P = p.reshape(S, n, 3)
    K = 4
    v, fc = [np.array([0, 0.10 * s, 0])], []
    for r in range(1, K + 1):
        for i in range(S):
            q = P[i, 0] * (r / K)
            v.append(q + [0, 0.10 * s * (1 - (r / K) ** 2), 0])
    for i in range(S):
        fc.append([0, 1 + i, 1 + (i + 1) % S])
        for r in range(1, K):
            b0, b1 = 1 + (r - 1) * S, 1 + r * S
            fc += [[b0 + i, b1 + i, b1 + (i + 1) % S], [b0 + i, b1 + (i + 1) % S, b0 + (i + 1) % S]]
    v = np.array(v, F)
    m.put(v, np.array(fc), 'meadow', rgb(236, 240, 200), uv=v[:, [0, 2]])
    for k in range(int((14 if LO else 34) * max(1, s * 0.55))):
        i = int(m.rng.integers(0, S))
        o2 = np.array([math.sin(a[i]), 0, math.cos(a[i])], F)
        if k % 3 == 0:
            L = (0.5 + m.rng.random() * 0.7) * min(s, 2.2)
            m.card('ivy', P[i, 1] + o2 * 0.1 - [0, L * 0.9, 0], (0, 1, 0), o2, L, sway=0.3, season=0.4, shade=0.85, width=0.8)
        else:
            r = m.rng.random() ** 0.5
            m.card('tuft' if k % 5 else ('daisy', 'lavender', 'poppy')[k % 3], P[i, 0] * r + [0, 0.10 * s * (1 - r * r), 0], o2 * 0.35 + [0, 1, 0], o2 + [0, 0.5, 0], 0.55, sway=0.5, season=0.3, tint=(0.8, 0.95, 0.6) if k % 5 else (1, 1, 1))
    for i in range(trees):
        b = i * 2.4 + seed
        r = 0.45 * s * (0.3 if i == 0 else 1)
        with m.at((math.cos(b) * r, 0.05 * s, math.sin(b) * r), scale=0.5 + 0.2 * m.rng.random()):
            cypress(m)


def far(m):
    """An island on the horizon: a hill, trees and a little house."""
    chunk(m, 14.0, 0, 4)
    m.stone((-3, 0.4, -2), (13, 5.5, 11), 'meadow', 4, 0.10, flat=False, seed=5, tint=rgb(226, 236, 190))
    for i in range(16):
        a, r = i * 2.4, 3 + (i * 37 % 8)
        h = 2.0 if math.hypot(math.cos(a) * r + 3, math.sin(a) * r + 2) < 5 else 0.6
        with m.at((math.cos(a) * r, h, math.sin(a) * r), scale=0.55 + 0.35 * m.rng.random()):
            cypress(m)
    with m.at((-2.4, 2.9, -1.0), yaw=30):
        c = rgb(246, 226, 196)
        for s in range(4):
            with m.at(yaw=90 * s):
                w, d = (1.6, 1.2) if s % 2 == 0 else (1.2, 1.6)
                m.wall(-w, w, -0.6, 1.7, d - 0.1, 0.2, 'plaster', (), 1.0, tint=c)
                if s % 2:
                    gable(m, 1.2, 1.7, 2.7, 1.6, 0.2, 'plaster', c, 4)
        gable_roof(m, -1.9, 1.9, 1.2, 1.7, 2.7, 0.3, 'tile', 0.4, 0.6, rafters=2)


def balloon(m):
    """A hot-air balloon with two seats."""
    n = 20 if LO else 40
    prof = [(0.32, 0), (0.75, 0.55), (1.5, 1.5), (2.2, 2.6), (2.55, 3.8), (2.45, 5.0), (1.9, 6.0), (1.1, 6.6), (0.0, 6.85)]
    p = curve([(r, y, 0) for r, y in prof], 14 if LO else 26)[:, :2]
    p[:, 0] = np.maximum(p[:, 0], 0)
    g = 14
    cols = [rgb(226, 90, 84), rgb(250, 234, 206), rgb(238, 170, 84), rgb(250, 234, 206)]
    k = max(2, n // g)
    for i in range(g):
        a0, a1 = i / g * TAU, (i + 1) / g * TAU

        def f(u, v, a0=a0, a1=a1):
            r = np.interp(v, np.linspace(0, 1, len(p)), p[:, 0])
            y = np.interp(v, np.linspace(0, 1, len(p)), p[:, 1])
            q = r * (1 + 0.045 * np.sin(u * math.pi))
            a = a0 + (a1 - a0) * u
            return np.sin(a) * q, y + 1.9, np.cos(a) * q

        m.sheet(f, k, 12 if LO else 24, 'denim', double=False, tint=cols[i % 4], rough=1.0, vary=0.02, glow=0.16)
    m.lathe((0, 1.9, 0), [(0.33, 0.0), (0.36, 0.02), (0.33, 0.08)], 'leather', 20, tint=rgb(150, 96, 62))
    m.box((0, 0.36, 0), (1.05, 0.72, 0.85), 'wicker', 0.09, rgb(206, 166, 114))
    for y in (0.72, 0.06):
        m.box((0, y, 0), (1.12, 0.08, 0.92), 'leather', 0.035, rgb(140, 88, 58))
    for sx in (-1, 1):
        for sz in (-1, 1):
            m.cyl((sx * 0.5, 0.72, sz * 0.4), (sx * 0.24, 1.95, sz * 0.22), 0.012, mat='straw', sides=6, tint=rgb(226, 200, 150))
    m.lathe((0, 1.45, 0), [(0.02, 0), (0.09, 0.03), (0.1, 0.16), (0.06, 0.2)], 'metal', 12, metal=0.9, tint=rgb(220, 220, 224))
    m.lathe((0, 1.64, 0), [(0, 0), (0.05, 0.08), (0.03, 0.22), (0, 0.38)], 'marble', 9, tint=rgb(255, 150, 50), glow=1.0, vary=0)


if __name__ == '__main__':
    ms = dict(cliff=Model(3), rockA=Model(4), rockB=Model(5), rockC=Model(6), far=Model(7), balloon=Model(8))
    cliff(ms['cliff'])
    chunk(ms['rockA'], 1.6, 0, 1)
    chunk(ms['rockB'], 3.2, 2, 2)
    chunk(ms['rockC'], 0.8, 0, 3)
    far(ms['far'])
    balloon(ms['balloon'])
    pack(OUT / 'cliffs.bin', build(ms, dict(cliff=2.2, far=2.5), dict(cliff=-60, rockA=-60, rockB=-60, rockC=-60, far=-60, balloon=-60)))
