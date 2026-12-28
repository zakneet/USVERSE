"""
Trees, bushes and flowers.

    blender -b --factory-startup -P tools/art/plants.py -- [lo]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import OAK, bench  # noqa: E402,F401


def unit(v):
    v = np.asarray(v, F)
    return v / max(np.linalg.norm(v), 1e-9)


def limb(m, a, b, r0, r1, sag=0.0, n=9, tint=(1, 1, 1), wob=0.12, twist=0.18, mat='bark'):
    """A branch from a to b that leaves upwards and wavers a little."""
    a, b = np.asarray(a, F), np.asarray(b, F)
    L = float(np.linalg.norm(b - a))
    t = np.linspace(0, 1, n)[:, None]
    p = a * (1 - t) + b * t
    side = unit(np.cross(b - a, m.rng.normal(size=3)))
    p = p + np.array([0, 1, 0]) * (np.sin(t * math.pi) * sag * L) + side * (np.sin(t * math.pi * 2 + m.rng.random() * 6) * twist * L * 0.18 * np.sin(t * math.pi))
    m.tube(p, r0 + (r1 - r0) * np.linspace(0, 1, n) ** 0.8, mat, 9, wob=wob, tint=tint, rough=1.0)
    return p


def crown(m, center, radii, clusters, per, kinds, size, spread, trunk_top, r0, bark, season=1.0, tint=(1, 1, 1), low=-0.35, lump=0.22, sway=1.0, droop=0.0, inner=0.35, vary=0.14):
    """Leaves in clumps on a lumpy ellipsoid, each clump held by its own branch."""
    c, R = np.asarray(center, F), np.asarray(radii, F)
    golden = math.pi * (3 - math.sqrt(5))
    ph = m.rng.random() * 6
    for i in range(clusters):
        y = 1 - (i + 0.5) / clusters * (1 - low)
        rr = math.sqrt(max(1 - y * y, 0))
        a = i * golden + ph
        d = np.array([math.cos(a) * rr, y, math.sin(a) * rr], F)
        q = c + d * R * (0.78 + lump * (m.rng.random() - 0.4))
        s = trunk_top if np.ndim(trunk_top) == 1 else trunk_top[m.rng.integers(0, len(trunk_top))]
        if i % (3 if LO else 2) == 0:
            limb(m, s, q, r0 * (0.6 + 0.4 * m.rng.random()), 0.02, 0.10, 6 if LO else 8, bark)
        for _ in range(per):
            o = unit(m.rng.normal(size=3)) * m.rng.random() ** 0.5
            p = q + o * spread
            out = unit((p - c) / R)
            along = unit(out * 0.8 + m.rng.normal(size=3) * 0.7 + np.array([0, 0.25 - droop, 0]))
            face = unit(out + m.rng.normal(size=3) * 0.55 + np.array([0, 0.5, 0]))
            depth = float(np.linalg.norm((p - c) / R))
            sh = np.clip(0.34 + 0.72 * (depth - inner) / (1 - inner), 0.3, 1.0) * (0.86 + 0.14 * np.clip(out[1] + 0.5, 0, 1))
            sz = size * (0.8 + 0.45 * m.rng.random())
            tt = np.asarray(tint, F) * (1 + (m.rng.random() - 0.5) * 2 * vary)
            m.card(kinds[m.rng.integers(0, len(kinds))], p - along * sz * 0.5, along, face, sz, sway=sway * (0.45 + 0.55 * depth), season=season, shade=float(sh), tint=tt, normal=lambda v: unit_rows((v - c) / R * 0.85 + face * 0.35 + np.array([0, 0.18, 0])))


def unit_rows(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def roots(m, r, n, bark, reach=1.6):
    for i in range(n):
        a = (i + m.rng.random() * 0.6) / n * TAU
        d = np.array([math.cos(a), 0, math.sin(a)], F)
        L = r * reach * (0.8 + m.rng.random() * 0.7)
        m.tube(curve([d * r * 0.35 + [0, r * 1.25, 0], d * r * 0.9 + [0, r * 0.42, 0], d * (r + L * 0.5) + [0, 0.02, 0], d * (r + L) + [0, -0.18, 0]], 12), np.linspace(r * 0.42, 0.03, 13), 'bark', 8, wob=0.12, tint=bark)


def oak(m, seed_kinds=('beech', 'beechFull', 'oak'), k=1.0):
    bark = rgb(206, 184, 164)
    H = 2.5 * k
    p = limb(m, (0, -0.25, 0), (0.18, H, -0.1), 0.34, 0.2, 0, 9, bark, 0.10, 0.5)
    roots(m, 0.32, 6, bark)
    forks = [p[-1], p[-2], p[-3]]
    ends = []
    for i in range(5):
        a = i / 5 * TAU + 0.5
        e = np.array([math.cos(a) * 1.35, H + 1.3 + m.rng.random() * 0.8, math.sin(a) * 1.35], F)
        q = limb(m, forks[i % 3], e, 0.15, 0.07, 0.12, 8, bark)
        ends += [q[-1], q[-3]]
    crown(m, (0.05, H + 2.15, 0), (2.75, 2.15, 2.75), 17 if LO else 30, 11 if LO else 17, seed_kinds, 1.18 if LO else 1.02, 0.75, np.array(ends), 0.05, bark)


def olive(m):
    bark = rgb(200, 190, 178)
    ends = []
    for i in range(3):
        a = i / 3 * TAU + 0.4
        q = limb(m, (math.cos(a) * 0.1, -0.2, math.sin(a) * 0.1), (math.cos(a) * 0.55, 1.35 + 0.2 * i, math.sin(a) * 0.55), 0.17, 0.09, 0.05, 9, bark, 0.2, 0.9)
        ends += [q[-1], q[-2]]
    roots(m, 0.2, 5, bark)
    crown(m, (0, 2.35, 0), (1.55, 1.15, 1.55), 11 if LO else 18, 9 if LO else 14, ('olive',), 0.92 if LO else 0.8, 0.5, np.array(ends), 0.04, bark, season=0.1, tint=(1.05, 1.1, 1.02), droop=0.2)


def cypress(m):
    bark = rgb(170, 146, 128)
    m.cyl((0, -0.2, 0), (0, 1.0, 0), 0.14, 0.12, 'bark', 9, tint=bark)
    n = 110 if LO else 210
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        t = (i + 0.5) / n
        y = 0.25 + 6.6 * t
        w = 0.80 * math.sin(min(1, (1 - t) * 1.25 + 0.05) * math.pi / 2) * (0.35 + 0.65 * min(1, t * 6 + 0.25))
        a = i * golden
        o = np.array([math.cos(a), 0, math.sin(a)], F)
        r = w * (0.55 + 0.3 * m.rng.random())
        s = (1.35 if LO else 1.15) * (0.8 + 0.35 * m.rng.random()) * (1 - 0.35 * t)
        face = unit(o + m.rng.normal(size=3) * 0.18 + [0, 0.25, 0])
        m.card('cypress', o * r * 0.75 + [0, y - s * 0.4, 0], unit(np.array([0, 1, 0]) + o * 0.13 + m.rng.normal(size=3) * 0.05), face, s, sway=0.25 + 0.55 * t, season=0.0, shade=0.55 + 0.45 * m.rng.random(), width=0.85, tint=np.array([0.95, 1.05, 0.9]) * (0.85 + 0.3 * m.rng.random()), normal=lambda v, o=o: unit_rows(np.stack([v[:, 0], np.full(len(v), 0.18), v[:, 2]], 1) + face * 0.12))


def bush(m, kinds=('bush',), n=26, r=0.62, h=0.8, size=0.62, season=0.4, flowers=None):
    n = int(n * 0.65) if LO else n
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        y = 1 - (i + 0.5) / n
        rr = math.sqrt(max(1 - y * y, 0))
        a = i * golden
        d = np.array([math.cos(a) * rr, y, math.sin(a) * rr], F)
        p = d * np.array([r, h, r]) * (0.5 + 0.25 * m.rng.random())
        k = flowers if flowers and m.rng.random() < 0.34 and y > 0.15 else kinds[m.rng.integers(0, len(kinds))]
        s = size * (0.8 + 0.4 * m.rng.random()) * (0.75 if k == flowers else 1)
        along = unit(d + [0, 0.55, 0] + m.rng.normal(size=3) * 0.3)
        m.card(k, p - along * s * 0.35 + [0, 0.02, 0], along, unit(d + [0, 0.4, 0] + m.rng.normal(size=3) * 0.35), s, sway=0.3 * (0.4 + y), season=0.0 if k == flowers else season, shade=0.5 + 0.5 * y, tint=np.array([1, 1, 1]) * (0.85 + 0.3 * m.rng.random()), normal=lambda v: unit_rows(v / np.array([r, h, r]) + [0, 0.35, 0]))


def lovetree(m):
    """The old cherry tree on the hill, with a branch held out for the swing."""
    bark = rgb(150, 118, 108)
    H = 3.0
    p = limb(m, (0, -0.4, 0), (-0.25, H, 0.1), 0.56, 0.36, 0, 12, bark, 0.14, 0.8)
    roots(m, 0.55, 9, bark, 1.9)
    ends = []
    for i in range(6):
        a = i / 6 * TAU + 0.9
        e = np.array([math.cos(a) * 2.4 - 0.2, H + 1.7 + m.rng.random() * 1.2, math.sin(a) * 2.4], F)
        q = limb(m, p[-1 - i % 3], e, 0.25, 0.1, 0.14, 11, bark, 0.12, 0.5)
        ends += [q[-1], q[-3], q[-5]]
    arm = curve([p[-3], (1.2, 3.35, 0.35), (2.7, 3.95, 0.62), (3.9, 3.98, 0.9), (4.9, 4.25, 1.15), (5.7, 4.75, 1.3)], 22)
    m.tube(arm, np.linspace(0.25, 0.05, len(arm)), 'bark', 10, wob=0.12, tint=bark)
    ends.append(arm[-1])
    crown(m, (-0.2, H + 2.9, 0), (4.1, 2.7, 4.1), 26 if LO else 48, 13 if LO else 19, ('blossom', 'blossomFull', 'blossom', 'beech'), 1.35 if LO else 1.18, 0.98, np.array(ends), 0.06, bark, season=0.0, tint=(1.16, 0.84, 0.84), low=-0.28, sway=0.9, droop=0.25)
    crown(m, (5.2, 4.75, 1.2), (1.3, 0.9, 1.2), 5 if LO else 8, 10 if LO else 14, ('blossom', 'blossomFull'), 1.1, 0.6, np.array([arm[-2], arm[-4]]), 0.03, bark, season=0.0, tint=(1.16, 0.84, 0.84), low=-0.5)
    # Two initials' worth of heart, carved in the bark.
    m.plate(heart(0.4), 0.04, 'timber', (-0.12, 1.5, 0.52), 0.012, tint=rgb(244, 214, 176), pitch=-4)


# From the seat up to the branch, once both stand on their own ground.
ROPE = 4.15


def swing(m):
    """Drawn around the seat's middle; the ropes reach up to the branch."""
    m.box((0, 0, 0), (1.18, 0.05, 0.36), 'timber', 0.016, OAK)
    for s in (-1, 1):
        m.box((s * 0.52, -0.035, 0), (0.07, 0.05, 0.42), 'timber', 0.012, OAK * 0.8)
        m.tube(np.array([[s * 0.55, y, 0] for y in np.linspace(0, ROPE, 8)]), 0.018, 'straw', 7, tint=rgb(226, 200, 150))
        m.lathe((s * 0.55, 0.02, 0), [(0.03, 0), (0.036, 0.02), (0.03, 0.05), (0.018, 0.06)], 'straw', 9, tint=rgb(210, 180, 130))
        for i in range(5):
            a = m.rng.random() * TAU
            m.card('ivy', (s * 0.55, 0.9 + i * 0.5, 0), (math.cos(a) * 0.3, 1, math.sin(a) * 0.3), (math.cos(a), 0.2, math.sin(a)), 0.34, sway=0.1, season=0.3, tint=(1.0, 1.05, 0.9))
    m.box((0, 0.04, 0), (1.0, 0.05, 0.3), 'knit', 0.022, rgb(236, 170, 160))


def clump(kinds, n, size, lean=0.35):
    def f(m):
        for i in range(n):
            a = (i + m.rng.random() * 0.4) / n * TAU
            d = np.array([math.cos(a), 0, math.sin(a)], F)
            m.card(kinds[i % len(kinds)], d * size * 0.16, (d[0] * lean, 1, d[2] * lean), (d[0], 0.35, d[2]), size * (0.85 + 0.3 * m.rng.random()), sway=0.55, season=0.15, normal=lambda v: np.tile(unit(np.array([d[0] * 0.5, 1, d[2] * 0.5])), (len(v), 1)).astype(F))
    return f


def boulder(m, big=True):
    s = 1.0 if big else 0.42
    c = rgb(226, 214, 198)
    m.stone((0, 0.42 * s, 0), (1.9 * s, 1.5 * s, 1.6 * s), 'rock', 4 if big else 3, 0.26, tint=c, uvk=0.7 if big else 1.0)
    if big:
        m.stone((1.0, 0.16, 0.45), (0.8, 0.62, 0.7), 'rock', 3, 0.25, tint=c * 0.95, uvk=0.7)
        m.stone((-0.75, 0.1, 0.75), (0.55, 0.42, 0.5), 'rock', 2, 0.25, tint=c * 1.02, uvk=0.7)
    for i in range(7 if big else 3):
        a = m.rng.random() * TAU
        r = (1.0 if big else 0.42) * (0.95 + 0.25 * m.rng.random())
        m.card(('fern', 'tuft', 'daisy')[i % 3], (math.cos(a) * r, -0.02, math.sin(a) * r), (math.cos(a) * 0.5, 1, math.sin(a) * 0.5), (math.cos(a), 0.5, math.sin(a)), 0.5 if big else 0.32, sway=0.35, season=0.2)


PLANTS = dict(
    oak=oak, oakB=lambda m: oak(m, ('beech', 'beechFull'), 0.92), olive=olive, cypress=cypress, bush=bush, bushRose=lambda m: bush(m, flowers='rose'), lovetree=lovetree, swing=swing, boulder=boulder, rock=lambda m: boulder(m, False),
    lavender=clump(('lavender',), 4, 0.5), daisy=clump(('daisy',), 3, 0.30), poppy=clump(('poppy',), 3, 0.36), fern=clump(('fern',), 5, 0.5, 1.1),
)

if __name__ == '__main__':
    ms = {}
    for i, (n, fn) in enumerate(PLANTS.items()):
        ms[n] = Model(7 + i)
        fn(ms[n])
    pack(OUT / 'plants.bin', build(ms, 0.8))
