"""
Everything that stands on the island, laid out in place and shaded together with
the ground it stands on.

    blender -b --factory-startup -P tools/art/areas.py -- <map folder> [lo] [names]
"""
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403
from buildings import cottage, pizzeria, tower, barrel  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:]
MAP = Path(ARGS[0])
M = json.loads((MAP / 'map.json').read_text())
N, HALF = M['N'], M['half']
HEIGHT = np.fromfile(MAP / 'height.bin', np.float32).reshape(N, N)
deg = math.degrees


def gy(x, z):
    """Height of the ground."""
    fx = np.clip((np.asarray(x) + HALF) / (2 * HALF) * N - 0.5, 0, N - 1.001)
    fz = np.clip((np.asarray(z) + HALF) / (2 * HALF) * N - 0.5, 0, N - 1.001)
    i, j = np.floor(fx).astype(int), np.floor(fz).astype(int)
    a, b = fx - i, fz - j
    h = (HEIGHT[j, i] * (1 - a) + HEIGHT[j, i + 1] * a) * (1 - b) + (HEIGHT[j + 1, i] * (1 - a) + HEIGHT[j + 1, i + 1] * a) * b
    return float(h) if np.ndim(h) == 0 else h


def under(v, margin=2.0, step=0.3):
    """The piece of ground below a model, to darken what touches it."""
    x0, z0 = v[:, 0].min() - margin, v[:, 2].min() - margin
    x1, z1 = v[:, 0].max() + margin, v[:, 2].max() + margin
    xs, zs = np.arange(x0, x1 + step, step), np.arange(z0, z1 + step, step)
    X, Z = np.meshgrid(xs, zs, indexing='ij')
    g = np.stack([X.ravel(), gy(X.ravel(), Z.ravel()), Z.ravel()], 1).astype(F)
    i, j = np.meshgrid(np.arange(len(xs) - 1), np.arange(len(zs) - 1), indexing='ij')
    n = len(zs)
    q = np.stack([i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j], -1).reshape(-1, 4)
    return g, tri(q)


def on(m, p, dy=0.0, yaw=None, **k):
    """with on(m, place): the piece stands there, on the ground."""
    return m.at((p['x'], gy(p['x'], p['z']) + dy, p['z']), yaw=deg(p.get('yaw', 0) if yaw is None else yaw), **k)


def to(p, d, side=0.0):
    a = p['yaw']
    return p['x'] + math.sin(a) * d + math.cos(a) * side, p['z'] + math.cos(a) * d - math.sin(a) * side


def a_house(m):
    H = M['HOUSE']
    with on(m, H):
        cottage(m)
        for i, (x, z) in enumerate(((-3.1, 4.9), (-2.0, 5.1), (-0.9, 4.8))):
            for _ in range(7):
                a = m.rng.random() * TAU
                m.card(('daisy', 'rose', 'lavender')[i], (x + (m.rng.random() - 0.5) * 0.9, -0.02, z + (m.rng.random() - 0.5) * 0.5), (math.cos(a) * 0.3, 1, math.sin(a) * 0.3), (math.cos(a), 0.4, math.sin(a)), 0.5 + m.rng.random() * 0.2, sway=0.4, season=0.1)
    # A white fence on both sides of the way in.
    for side in (-1, 1):
        pts = [to(H, 6.3, side * q) for q in ((1.5, 3.0, 4.4) if side > 0 else (1.3, 2.7, 4.2, 5.4))] + [to(H, 4.9, side * (5.6 if side > 0 else 6.3))]
        picket(m, pts, gy)
    p = M['MAILBOX']
    with on(m, p):
        mailbox(m)
    with on(m, M['PET_HOME']):
        kennel(m)
    G = M['GARDEN']
    with on(m, G):
        garden(m)
    x, z = to(H, 0.8, -4.9)
    with m.at((x, gy(x, z), z), yaw=deg(H['yaw']) + 70):
        bicycle(m)


def mailbox(m):
    m.box((0, 0.52, 0), (0.10, 1.1, 0.10), 'timber', 0.014, DARKWOOD)
    m.box((0, 0.98, 0.0), (0.26, 0.05, 0.44), 'timber', 0.012, DARKWOOD)
    pink = rgb(214, 74, 92)
    r, L = 0.14, 0.46
    n = 8 if LO else 16
    a = np.linspace(0, math.pi, n + 1)
    arc = [(-r, 0)] + [(-math.cos(t) * r, 0.12 + math.sin(t) * r) for t in a] + [(r, 0)]
    m.plate(arc[::-1], L, 'metal', (0, 1.005, 0), 0.012, tint=pink, metal=0.25, rough=1.2)
    m.plate([(p[0] * 0.9, 0.012 + p[1] * 0.93) for p in arc][::-1], 0.02, 'metal', (0, 1.005, L / 2 + 0.006), 0.006, tint=pink * 1.15, metal=0.25, rough=1.2)
    m.plate(heart(0.11), 0.02, 'metal', (0, 1.13, L / 2 + 0.022), 0.005, tint=rgb(252, 236, 214), metal=0.1)
    m.box((r + 0.012, 1.2, -0.04), (0.012, 0.2, 0.03), 'metal', 0.003, GOLD, metal=0.8)
    m.box((r + 0.014, 1.28, 0.01), (0.014, 0.07, 0.11), 'metal', 0.003, GOLD, metal=0.8)
    for i in range(3):
        m.box((-0.03 + i * 0.03, 1.285 + i * 0.01, -0.02 - i * 0.04), (0.16, 0.004, 0.11), 'plaster', 0.001, rgb(252, 244, 232), yaw=20 - i * 25, pitch=8)
    for i in range(9):
        t = i / 9 * TAU
        m.card(('daisy', 'poppy', 'tuft')[i % 3], (math.cos(t) * 0.16, 0, math.sin(t) * 0.16), (math.cos(t) * 0.4, 1, math.sin(t) * 0.4), (math.cos(t), 0.4, math.sin(t)), 0.36 + m.rng.random() * 0.14, sway=0.5, season=0.1)


def kennel(m):
    """The pet's little house."""
    c, w = rgb(246, 226, 198), rgb(150, 104, 80)
    m.box((0, 0.05, 0), (1.3, 0.1, 1.25), 'timber', 0.014, w)
    m.wall(-0.55, 0.55, 0.1, 0.78, 0.5, 0.05, 'planks', [(0, 0.12, 0.5, 0.56, True)], 0.2, tint=c)
    for a, d in ((180, 0.5), (90, 0.55), (-90, 0.55)):
        with m.at(yaw=a):
            q = 0.55 if a == 180 else 0.5
            m.wall(-q, q, 0.1, 0.78, d, 0.05, 'planks', (), 0.3, tint=c)
    for zz in (0.525, -0.475):
        gable(m, 0.55, 0.78, 1.18, zz, 0.05, 'planks', c, 4)
    with m.at(yaw=90):
        gable_roof(m, -0.68, 0.72, 0.55, 0.78, 1.18, 0.16, 'shingle', 0.14, 0.17, w, tint=np.array([1.15, 0.78, 0.74], F), rafters=0.3)
    m.plate(heart(0.2), 0.03, 'timber', (0, 0.92, 0.55), 0.006, tint=rgb(222, 90, 90))
    m.box((0, 0.14, 0.1), (0.8, 0.09, 0.8), 'knit', 0.04, rgb(232, 150, 130))
    for i, (x, c2) in enumerate(((-0.42, rgb(120, 160, 190)), (0.42, rgb(230, 130, 120)))):
        m.lathe((x, 0.0, 0.95), [(0, 0), (0.13, 0), (0.11, 0.07), (0.095, 0.07), (0.085, 0.03), (0, 0.03)], 'marble', 18, tint=c2)
        if i:
            for _ in range(10):
                t, r = m.rng.random() * TAU, m.rng.random() * 0.06
                m.stone((x + math.cos(t) * r, 0.045 + m.rng.random() * 0.01, 0.95 + math.sin(t) * r), (0.03, 0.02, 0.03), 'skin', 1, 0.1, flat=False, tint=rgb(170, 110, 70))
        else:
            disk(m, 0.088, 0.05, 'marble', (x, 0.95), 14, tint=rgb(120, 170, 200), rough=0.15)
    m.stone((0.75, 0.075, 0.55), (0.15, 0.15, 0.15), 'felt', 2, 0.0, flat=False, tint=rgb(200, 220, 90))


def garden(m):
    def bed(x, z, w, d):
        for s in (-1, 1):
            m.box((x, 0.13, z + s * d / 2), (w + 0.1, 0.32, 0.05), 'timber', 0.012, DARKWOOD * 1.15)
            m.box((x + s * w / 2, 0.13, z), (0.05, 0.32, d), 'timber', 0.012, DARKWOOD * 1.15)
        m.slab((x, 0.2, z), (w - 0.04, 0.1, d - 0.04), 'path', (4, 1, 3), tint=rgb(116, 90, 72))

    bed(-1.15, 0, 1.9, 1.0)
    bed(1.15, 0, 1.9, 1.0)
    bed(0, -1.7, 4.2, 0.9)
    for i in range(5):
        x = -1.9 + i * 0.37
        m.cyl((x, 0.2, 0), (x, 1.35, 0), 0.012, mat='timber', sides=6, tint=OAK)
        for k in range(6):
            a = m.rng.random() * TAU
            m.card('bush', (x, 0.22 + k * 0.17, 0), (math.cos(a) * 0.5, 0.8, math.sin(a) * 0.5), (math.cos(a), 0.4, math.sin(a)), 0.34, sway=0.2, season=0.1, shade=0.85)
        for k in range(5):
            a = m.rng.random() * TAU
            m.stone((x + math.cos(a) * 0.12, 0.45 + k * 0.17, math.sin(a) * 0.12), (0.075, 0.07, 0.075), 'skin', 1, 0.04, flat=False, tint=rgb(214, 48, 36) if m.rng.random() > 0.25 else rgb(226, 150, 50), rough=0.75)
    for i in range(8):
        x, z = 0.38 + (i % 4) * 0.5, -0.24 + (i // 4) * 0.48
        for k in range(7):
            a = k / 7 * TAU
            m.card('fern', (x, 0.24, z), (math.cos(a) * 0.9, 0.75, math.sin(a) * 0.9), (-math.cos(a) * 0.4, 1, -math.sin(a) * 0.4), 0.27, sway=0.1, season=0.0, tint=(0.95, 1.15, 0.7), width=1.0)
    for i in range(14):
        x = -1.95 + i * 0.3
        a = m.rng.random() * TAU
        for q in range(2):
            m.card(('lavender', 'rose', 'poppy')[i % 3], (x, 0.22, -1.7 + (q - 0.5) * 0.3), (math.cos(a + q) * 0.25, 1, math.sin(a + q) * 0.25), (math.cos(a + q * 1.5), 0.3, math.sin(a + q * 1.5)), 0.55, sway=0.4, season=0.1)
    with m.at((0.05, 0.02, 0.95), yaw=35):
        t = rgb(110, 150, 150)
        m.lathe((0, 0, 0), [(0, 0), (0.12, 0), (0.125, 0.02), (0.11, 0.24), (0.09, 0.25), (0.085, 0.24), (0, 0.23)], 'metal', 18, tint=t, metal=0.7, rough=1.2)
        m.tube(curve([(0.1, 0.07, 0), (0.24, 0.16, 0), (0.32, 0.30, 0)], 8), [0.022] * 4 + [0.018] * 5, 'metal', 8, tint=t, metal=0.7, rough=1.2)
        m.lathe((0.335, 0.32, 0), [(0.0, 0.0), (0.02, 0.0), (0.045, 0.05), (0, 0.055)], 'metal', 12, roll=-48, tint=t, metal=0.7)
        m.tube(curve([(-0.1, 0.06, 0), (-0.24, 0.15, 0), (-0.14, 0.33, 0), (0.06, 0.27, 0)], 14), 0.011, 'metal', 7, tint=t, metal=0.7)
    with m.at((2.75, 0, -0.5), yaw=-20):
        crate(m, 0.55, 0.34, 0.42, fill=rgb(222, 120, 50))


def bicycle(m):
    """A bicycle leaning against the house, with a basket of flowers."""
    c = rgb(150, 190, 178)
    with m.at((0, 0, 0), roll=0, pitch=-9):
        for z in (-0.52, 0.52):
            a = np.linspace(0, TAU, 33)
            m.tube(np.stack([a * 0, 0.34 + np.cos(a) * 0.33, z + np.sin(a) * 0.33], 1)[:-1], 0.019, 'leather', 7, closed=False, tint=rgb(40, 38, 40), rough=1.4)
            for i in range(9):
                t = i / 9 * TAU
                m.cyl((0, 0.34, z), (0, 0.34 + math.cos(t) * 0.32, z + math.sin(t) * 0.32), 0.003, mat='metal', sides=4, metal=0.9, tint=rgb(210, 210, 214), bevel=0.0005)
            m.cyl((-0.05, 0.34, z), (0.05, 0.34, z), 0.025, mat='metal', sides=8, metal=0.9)
        fr = [((0, 0.34, -0.52), (0, 0.36, -0.06)), ((0, 0.36, -0.06), (0, 0.80, -0.17)), ((0, 0.34, -0.52), (0, 0.72, -0.15)), ((0, 0.36, -0.06), (0, 0.72, 0.32)), ((0, 0.60, -0.12), (0, 0.82, 0.30)), ((0, 0.34, 0.52), (0, 0.98, 0.27))]
        for a, b in fr:
            m.cyl(a, b, 0.016, mat='metal', sides=8, tint=c, metal=0.4, rough=0.9)
        m.box((0, 0.85, -0.19), (0.13, 0.05, 0.25), 'leather', 0.02, rgb(150, 96, 62))
        m.tube(curve([(-0.26, 1.0, 0.12), (-0.2, 1.04, 0.24), (0, 1.0, 0.27), (0.2, 1.04, 0.24), (0.26, 1.0, 0.12)], 16), 0.012, 'metal', 7, metal=0.9, tint=rgb(210, 210, 214))
        m.box((0, 0.86, 0.45), (0.32, 0.22, 0.24), 'wicker', 0.03, rgb(200, 160, 110))
        for i in range(9):
            a = m.rng.random() * TAU
            m.card(('lavender', 'rose', 'daisy')[i % 3], (math.cos(a) * 0.07, 0.95, 0.45 + math.sin(a) * 0.05), (math.cos(a) * 0.45, 1, math.sin(a) * 0.45), (math.cos(a), 0.4, math.sin(a)), 0.33, sway=0.25, season=0)
        for s in (-1, 1):
            m.box((s * 0.09, 0.36 + s * 0.13, -0.06 + s * 0.06), (0.09, 0.02, 0.06), 'metal', 0.004, IRON, metal=0.8)


def a_pizzeria(m):
    P = M['PIZZERIA']
    with on(m, P):
        pizzeria(m)
        for x, z, k in ((-0.75, 3.5, 'olive'), (4.85, 3.35, 'lavender')):
            pot(m, x, z, 0.26, 0.42, 0.0, k, 0.8, count=14)
    for t in M['TABLES']:
        with on(m, t):
            table(m)
            for a in (0, 180):
                with m.at(yaw=a + (m.rng.random() - 0.5) * 16):
                    with m.at((0, 0, -0.78)):
                        chair(m)
    q = [np.array([p['x'], gy(p['x'], p['z']), p['z']]) for p in M['POLES']]
    for p in q:
        m.cyl(p - [0, 0.2, 0], p + [0, 3.3, 0], 0.055, 0.045, 'timber', 10, tint=DARKWOOD)
        m.lathe(p, [(0, 0), (0.3, 0), (0.28, 0.2), (0.24, 0.3), (0.05, 0.31)], 'plaster', 16, tint=TERRACOTTA[1])
        for i in range(8):
            a = i / 8 * TAU
            m.card('rose', p + [math.cos(a) * 0.12, 0.28, math.sin(a) * 0.12], (math.cos(a) * 0.5, 1, math.sin(a) * 0.5), (math.cos(a), 0.4, math.sin(a)), 0.42, sway=0.25, season=0, tint=(0.8, 0.5, 0.55))
    g = gy(P['x'], P['z'])
    eave = [np.array([*to(P, 3.42, s)])[[0, 1]] for s in (-4.6, -1.6, 1.4, 4.6)]
    E3 = [np.array([e[0], g + 2.72, e[1]]) for e in eave]
    top = [p + [0, 3.24, 0] for p in q]
    for a, b in ((E3[0], top[0]), (top[0], top[1]), (top[1], E3[3]), (top[0], E3[2]), (top[1], E3[1])):
        bulbs(m, a, b, 0.42, 0.45)
    x, z = to(P, 1.2, -5.3)
    with m.at((x, gy(x, z), z), yaw=deg(P['yaw']) + 14):
        crate(m, 0.62, 0.42, 0.46, fill=rgb(214, 52, 38))
        with m.at((0.02, 0.42, 0), yaw=12):
            crate(m, 0.55, 0.36, 0.42, fill=rgb(96, 140, 60))


def a_tower(m):
    T = M['TOWER']
    with on(m, T):
        tower(m)


def a_dock(m):
    D, P = M['DOCK'], M['PIER']
    y0 = P['h']
    L = P['to'] - P['from']
    with m.at((D['x'], y0, D['z']), yaw=deg(D['yaw'])):
        n = int(L / 0.24)
        for i in range(n):
            z = P['from'] + (i + 0.5) * L / n
            m.box(((m.rng.random() - 0.5) * 0.03, -0.03, z), (3.0 + m.rng.random() * 0.06, 0.06, L / n - 0.014), 'timber', 0.007, OAK * (0.8 + m.rng.random() * 0.25), yaw=(m.rng.random() - 0.5) * 0.8)
        for x in (-1.2, 0, 1.2):
            m.box((x, -0.14, (P['from'] + P['to']) / 2), (0.16, 0.18, L - 0.1), 'timber', 0.014, DARKWOOD)
        posts = [0.6, 2.4, 4.2, 6.0, 7.8]
        for s in (-1, 1):
            tops = []
            for z in posts:
                m.lathe((s * 1.46, -0.9, z), [(0, 0), (0.075, 0), (0.08, 1.78), (0.06, 1.82), (0, 1.84)], 'timber', 10, tint=DARKWOOD * 1.1)
                m.lathe((s * 1.46, 0.72, z), [(0.083, 0), (0.09, 0.02), (0.083, 0.07)], 'straw', 10, tint=rgb(230, 206, 160))
                tops.append(np.array([s * 1.46, 0.76, z]))
            for a, b in zip(tops[:-1], tops[1:]):
                t = np.linspace(0, 1, 12)
                p = a[None] + (b - a)[None] * t[:, None]
                p[:, 1] -= 0.16 * 4 * t * (1 - t)
                m.tube(p, 0.017, 'straw', 6, tint=rgb(226, 200, 150), rough=1)
        # Struts under the part that hangs over the void.
        for z in (5.2, 7.4):
            for s in (-1, 1):
                m.cyl((s * 1.1, -0.2, z), (s * 0.9, -2.6, z - 3.2), 0.08, 0.07, 'timber', 9, tint=DARKWOOD)
        # Wind sock and start board.
        m.cyl((-1.46, 0.8, 7.8), (-1.46, 4.0, 7.8), 0.03, 0.022, 'metal', 8, tint=rgb(240, 236, 230), metal=0.4)
        for i in range(5):
            r0, r1 = 0.2 - i * 0.018, 0.2 - (i + 1) * 0.018
            a = math.radians(-8 - i * 3)
            q = np.array([-1.46 + 0.05 + i * 0.27, 3.86 - i * 0.035 - i * i * 0.006, 7.8])
            m.lathe(q, [(r0, 0), (r1, 0.275)], 'denim', 14, axis='x', tint=rgb(226, 86, 50) if i % 2 == 0 else rgb(250, 244, 232), roll=-6 - i * 2)
            m.lathe(q, [(r1 - 0.004, 0.275), (r0 - 0.004, 0)], 'denim', 14, axis='x', tint=rgb(180, 70, 46) if i % 2 == 0 else rgb(220, 212, 200), roll=-6 - i * 2)
        with m.at((-2.35, -0.1, -0.7), yaw=20):
            crate(m, 0.7, 0.55, 0.55)
            with m.at((0.05, 0.55, 0), yaw=14):
                crate(m, 0.5, 0.36, 0.4)
        with m.at((2.3, -0.08, -0.4)):
            barrel(m, 0.32, 0.8)
        with m.at((2.2, -0.08, 0.45)):
            for k in range(4):
                a = np.linspace(0, TAU, 25)[:-1]
                r = 0.26 - 0.018 * k
                m.tube(np.stack([np.cos(a) * r, a * 0 + 0.03 + k * 0.045, np.sin(a) * r], 1), 0.026, 'straw', 7, tint=rgb(226, 200, 150))
        # The race sign: two posts and a painted board with wings.
        for s in (-1, 1):
            m.box((s * 1.72, 1.35, -1.25), (0.13, 2.9, 0.13), 'timber', 0.014, DARKWOOD)
        m.box((0, 2.62, -1.25), (3.75, 0.62, 0.07), 'timber', 0.014, rgb(94, 140, 160))
        for z, yaw in ((-1.205, 0), (-1.295, 180)):
            letters(m, 'SKY RACE', 0.4, 0.04, (0, 2.62, z), rgb(252, 240, 214), 'timber', yaw=yaw, bevel=0.006, glow=0.3)
        for s in (-1, 1):
            for i in range(4):
                m.box((s * (2.02 + i * 0.06), 2.86 - i * 0.13, -1.25), (0.62 - i * 0.12, 0.1, 0.03), 'timber', 0.012, rgb(252, 240, 214), roll=s * (22 - i * 5))
    b = M['BENCHES'][3]
    with on(m, b):
        bench(m)


def a_stage(m):
    S = M['STAGE']
    red, blue = rgb(222, 78, 74), rgb(76, 138, 190)
    with on(m, S, 0.0):
        # A round floor of planks inside a stone ring.
        R = 3.25
        n = 26
        for i in range(n):
            x = -R + 2 * R * (i + 0.5) / n
            L = 2 * math.sqrt(max(R * R - x * x, 0.01))
            m.box((x, 0.0, 0), (2 * R / n - 0.012, 0.09, L), 'timber', 0.007, OAK * (0.82 + m.rng.random() * 0.24), grain='z')
        k = 34
        for i in range(k):
            a = i / k * TAU
            m.box((math.sin(a) * (R + 0.17), 0.0, math.cos(a) * (R + 0.17)), (TAU * (R + 0.17) / k - 0.02, 0.18, 0.36), 'plaster', 0.03, STONE * (0.84 + m.rng.random() * 0.22), yaw=deg(a))
        m.lathe((0, 0.046, 0), [(0.62, 0.0), (0.62, 0.004), (0.55, 0.004), (0.55, 0)], 'plaster', 36, tint=rgb(250, 240, 220))
        m.plate(heart(0.72), 0.004, 'plaster', (0, 0.049, 0), 0.0005, pitch=-90, tint=rgb(214, 86, 84))
        # A half ring of posts with bulbs and flags at the back.
        posts = []
        for i in range(7):
            a = math.radians(100 + i * 160 / 6)
            p = np.array([math.sin(a) * (R + 0.75), 0, math.cos(a) * (R + 0.75)])
            posts.append(p)
            m.lathe(p - [0, 0.2, 0], [(0, 0), (0.09, 0), (0.095, 0.3), (0.06, 0.4), (0.055, 3.1), (0.08, 3.14), (0.08, 3.2), (0.03, 3.26), (0.05, 3.33), (0, 3.4)], 'timber', 10, tint=rgb(246, 232, 208))
        for i in range(6):
            a, b = posts[i] + [0, 2.92, 0], posts[i + 1] + [0, 2.92, 0]
            bulbs(m, a, b, 0.3, 0.3)
            a, b = posts[i] + [0, 2.5, 0], posts[i + 1] + [0, 2.5, 0]
            t = np.linspace(0, 1, 9)
            line = a[None] + (b - a)[None] * t[:, None]
            line[:, 1] -= 0.22 * 4 * t * (1 - t)
            m.tube(line, 0.006, 'leather', 4, tint=rgb(240, 230, 214))
            d = (b - a) / np.linalg.norm(b - a)
            for j in range(7):
                q = line[j] * 0.5 + line[j + 1] * 0.5
                c = (red, rgb(250, 238, 214), blue, rgb(240, 186, 88))[(i * 7 + j) % 4]
                f = np.array([q - d * 0.13, q + d * 0.13, q - [0, 0.3, 0]])
                nn = np.cross(d, [0, 1, 0])
                for sg in (1, -1):
                    m.put(f, np.array([[0, 2, 1]]) if sg < 0 else np.array([[0, 1, 2]]), 'denim', c, uv=np.array([[0, 0], [0.26, 0], [0.13, 0.3]]), n=np.tile(nn * -sg, (3, 1)))
        # Two big buttons: one each.
        for s, c in ((-1, red), (1, blue)):
            with m.at((s * 1.25, 0.04, 1.15)):
                m.lathe((0, 0, 0), [(0, 0), (0.27, 0), (0.28, 0.03), (0.2, 0.1), (0.15, 0.2), (0.14, 0.62), (0.2, 0.7), (0.27, 0.74), (0.27, 0.8), (0.21, 0.82), (0, 0.82)], 'timber', 22, tint=rgb(246, 232, 208))
                m.lathe((0, 0.82, 0), [(0.2, 0), (0.2, 0.03), (0.19, 0.045)], 'metal', 22, tint=GOLD, metal=0.9)
        for s in (-1, 1):
            with m.at((s * 2.75, 0.05, 1.9)):
                pot(m, 0, 0, 0.24, 0.36, 0, 'poppy' if s < 0 else 'lavender', 0.6)
    E = M['EASEL']
    with on(m, E):
        easel(m)


def easel(m):
    c = OAK
    for s in (-1, 1):
        m.cyl((s * 0.52, 0, 0.18), (s * 0.12, 2.15, -0.14), 0.026, 0.022, 'timber', 8, tint=c)
    m.cyl((0, 0, -0.72), (0, 2.0, -0.14), 0.026, 0.022, 'timber', 8, tint=c)
    m.box((0, 0.80, 0.10), (1.25, 0.05, 0.13), 'timber', 0.01, c)
    m.box((0, 1.84, -0.045), (0.16, 0.08, 0.08), 'timber', 0.01, c)
    # The frame of the canvas: the painting itself is drawn live by the game.
    with m.at((0, 1.33, 0.045), pitch=-8.5):
        m.box((0, 0, -0.012), (1.32, 1.0, 0.03), 'plaster', 0.006, rgb(250, 246, 236))
    with m.at((0.95, 0, 0.35)):
        m.lathe((0, 0, 0), [(0, 0.5), (0.2, 0.5), (0.21, 0.52), (0.2, 0.55), (0, 0.55)], 'timber', 18, tint=c)
        for i in range(3):
            a = i / 3 * TAU
            m.cyl((math.cos(a) * 0.2, 0, math.sin(a) * 0.2), (math.cos(a) * 0.1, 0.51, math.sin(a) * 0.1), 0.017, mat='timber', sides=7, tint=c)
        for i, col in enumerate(((214, 66, 60), (240, 180, 70), (80, 140, 190), (110, 160, 90))):
            a = i / 4 * TAU
            m.lathe((math.cos(a) * 0.11, 0.55, math.sin(a) * 0.11), [(0, 0), (0.038, 0), (0.038, 0.085), (0.033, 0.085), (0.033, 0.065), (0, 0.065)], 'marble', 12, tint=rgb(236, 232, 224))
            disk(m, 0.034, 0.616, 'marble', (math.cos(a) * 0.11, math.sin(a) * 0.11), 10, tint=rgb(*col), rough=0.3)
        for i in range(4):
            m.cyl((0.0, 0.56, 0.0), (0.05 * math.cos(i * 1.6), 0.86, 0.05 * math.sin(i * 1.6)), 0.006, 0.005, 'timber', 6, tint=c)
            m.lathe((0.05 * math.cos(i * 1.6), 0.86, 0.05 * math.sin(i * 1.6)), [(0.005, 0), (0.012, 0.03), (0, 0.07)], 'straw', 7, tint=rgb(120, 84, 60))
    for i in range(7):
        a, r = m.rng.random() * TAU, 0.3 + m.rng.random() * 0.6
        disk(m, 0.03 + m.rng.random() * 0.05, 0.012, 'marble', (math.cos(a) * r, math.sin(a) * r), 9, tint=rgb(*((214, 66, 60), (240, 180, 70), (80, 140, 190), (110, 160, 90))[i % 4]), rough=0.4)


def a_camp(m):
    C = M['CAMPFIRE']
    with on(m, C):
        for i in range(13):
            a = i / 13 * TAU
            m.stone((math.cos(a) * 0.62, 0.06, math.sin(a) * 0.62), (0.32, 0.26, 0.28), 'rock', 2, 0.22, tint=rgb(196, 188, 180) * (0.8 + m.rng.random() * 0.3), uvk=0.4)
        disk(m, 0.55, 0.03, 'path', sides=20, tint=rgb(66, 58, 56))
        for i in range(6):
            a = i / 6 * TAU + 0.2
            d = np.array([math.cos(a), 0, math.sin(a)])
            m.cyl(d * 0.42 + [0, 0.05, 0], d * -0.03 + [0, 0.42, 0], 0.055, 0.045, 'bark', 9, tint=rgb(120, 96, 84))
        for i in range(16):
            a, r = m.rng.random() * TAU, m.rng.random() * 0.34
            m.stone((math.cos(a) * r, 0.05 + m.rng.random() * 0.05, math.sin(a) * r), (0.1, 0.07, 0.09), 'rock', 1, 0.3, tint=rgb(255, 110, 40), glow=0.96, uvk=0.3)
        # Kettle on a tripod.
        top = np.array([0, 1.45, 0])
        for i in range(3):
            a = i / 3 * TAU + 0.5
            m.cyl((math.cos(a) * 0.78, 0, math.sin(a) * 0.78), top + [-math.cos(a) * 0.05, 0.1, -math.sin(a) * 0.05], 0.02, 0.016, 'bark', 7, tint=rgb(170, 140, 116))
        m.cyl(top, top - [0, 0.42, 0], 0.005, mat='metal', sides=5, metal=0.8, tint=IRON)
        m.lathe(top - [0, 0.72, 0], [(0, 0), (0.1, 0.0), (0.15, 0.05), (0.15, 0.14), (0.09, 0.2), (0.03, 0.22), (0.02, 0.25), (0, 0.255)], 'metal', 18, tint=rgb(80, 74, 76), metal=0.7, rough=1.4)
        m.tube(curve([top - [0.13, 0.55, 0], top - [0.12, 0.36, 0], top - [0, 0.30, 0], top - [-0.12, 0.36, 0], top - [-0.13, 0.55, 0]], 14), 0.006, 'metal', 6, tint=IRON, metal=0.8)
    for l in M['LOGS']:
        with on(m, l):
            r = 0.21
            m.cyl((-0.95, r - 0.02, 0), (0.95, r - 0.02, 0), r, r * 0.95, 'bark', 16, tint=rgb(196, 170, 150), bevel=0.02)
            m.box((0, r * 2 - 0.05, 0), (1.72, 0.05, 0.3), 'timber', 0.018, OAK)
            for s in (-1, 1):
                m.lathe((s * 0.952, r - 0.02, 0), [(r * 0.92, 0), (0, 0)] if s > 0 else [(0, 0), (r * 0.92, 0)], 'timber', 16, axis='x', tint=rgb(236, 204, 160))
                m.stone((s * 0.6, 0.02, 0.2), (0.16, 0.12, 0.16), 'rock', 1, 0.2, tint=rgb(190, 184, 176), uvk=0.4)
        x, z = l['x'], l['z']
    x, z = C['x'] - 2.6, C['z'] + 1.6
    with m.at((x, gy(x, z), z), yaw=30):
        for i in range(4):
            for j in range(5 - i):
                m.cyl((-0.3, 0.09 + i * 0.15, -0.4 + j * 0.19 + i * 0.095), (0.3, 0.09 + i * 0.15, -0.4 + j * 0.19 + i * 0.095), 0.09, 0.085, 'bark', 9, tint=rgb(190, 160, 136))
                for s in (-1, 1):
                    m.lathe((s * 0.303, 0.09 + i * 0.15, -0.4 + j * 0.19 + i * 0.095), [(0.082, 0), (0, 0)] if s > 0 else [(0, 0), (0.082, 0)], 'timber', 9, axis='x', tint=rgb(236, 204, 160))
        m.cyl((0.62, 0, 0), (0.62, 0.42, 0), 0.24, 0.23, 'bark', 14, tint=rgb(196, 170, 150))
        m.lathe((0.62, 0.42, 0), [(0.22, 0.002), (0, 0.002)], 'timber', 14, tint=rgb(236, 204, 160))
        m.cyl((0.62, 0.38, 0), (0.95, 0.95, 0.05), 0.016, mat='timber', sides=7, tint=OAK)
        m.plate([(-0.09, -0.05), (0.03, -0.035), (0.05, 0.035), (-0.09, 0.07)], 0.025, 'metal', (0.63, 0.44, 0), 0.006, metal=0.9, roll=-60)


def a_plaza(m):
    P = M['PLAZA']
    b = M['BENCHES'][1]
    with on(m, b):
        bench(m)
    for a in (0.35, 1.15, 2.05, 4.2, 5.55):
        x, z = P['x'] + math.sin(a) * 5.35, P['z'] + math.cos(a) * 5.35
        with m.at((x, gy(x, z), z), yaw=deg(a)):
            m.lathe((0, 0, 0), [(0, 0), (0.36, 0), (0.37, 0.05), (0.33, 0.1), (0.42, 0.42), (0.46, 0.46), (0.46, 0.52), (0.38, 0.52), (0.36, 0.44), (0, 0.44)], 'plaster', 24, tint=STONE)
            for i in range(16 if LO else 30):
                t, r = m.rng.random() * TAU, m.rng.random() * 0.3
                m.card(('rose', 'lavender', 'daisy', 'bush', 'poppy')[m.rng.integers(0, 5)], (math.cos(t) * r, 0.44, math.sin(t) * r), (math.cos(t) * r * 2.2, 1, math.sin(t) * r * 2.2), (math.cos(t), 0.5, math.sin(t)), 0.34 + m.rng.random() * 0.14, sway=0.35, season=0.1, tint=(0.9, 0.85, 0.85))
    for a in (0.85, 2.6, 3.75, 5.0):
        x, z = P['x'] + math.sin(a) * 5.5, P['z'] + math.cos(a) * 5.5
        with m.at((x, gy(x, z) - 0.02, z), yaw=deg(a) + 90):
            lamppost(m, 2.9, True)
    # A signpost with one arrow for each thing to do.
    x, z = P['x'] - 3.9, P['z'] - 3.6
    with m.at((x, gy(x, z), z)):
        m.lathe((0, -0.1, 0), [(0, 0), (0.075, 0), (0.07, 2.5), (0.09, 2.52), (0.05, 2.62), (0, 2.66)], 'timber', 10, tint=DARKWOOD)
        for i, (t, c) in enumerate((('PIZZERIA', (206, 74, 60)), ('TOWER', (110, 96, 140)), ('SKY RACE', (76, 134, 160)), ('STAGE', (222, 160, 70)))):
            q = [M['PIZZERIA'], M['TOWER'], M['DOCK'], M['STAGE']][i]
            yaw = deg(math.atan2(-(q['z'] - z), q['x'] - x))
            with m.at((0, 2.22 - i * 0.27, 0), yaw=yaw):
                m.plate([(-0.18, -0.1), (0.78, -0.1), (0.92, 0), (0.78, 0.1), (-0.18, 0.1)], 0.035, 'timber', (0, 0, 0.085), 0.006, tint=rgb(*c))
                m.plate([(-0.18, -0.1), (0.78, -0.1), (0.92, 0), (0.78, 0.1), (-0.18, 0.1)], 0.035, 'timber', (0, 0, -0.085), 0.006, tint=rgb(*c))
                letters(m, t, 0.125, 0.008, (0.3, -0.004, 0.106), rgb(252, 242, 222), 'plaster', bevel=0.001)
                letters(m, t, 0.125, 0.008, (0.3, -0.004, -0.106), rgb(252, 242, 222), 'plaster', yaw=180, bevel=0.001)


def a_bridge(m):
    B = M['BRIDGE']
    top = lambda t: 0.06 + 0.5 * math.cos(max(-1, min(1, t)) * math.pi / 2)
    with m.at((B['x'], 0, B['z']), yaw=deg(B['yaw'])):
        n = 17
        for i in range(n):
            t = -1 + 2 * (i + 0.5) / n
            z = t * B['reach']
            slope_ = math.degrees(math.atan2(top(t + 0.02) - top(t - 0.02), 0.04 * B['reach']))
            m.box((0, top(t) - 0.03, z), (B['half'] * 2 + 0.14, 0.055, 2 * B['reach'] / n - 0.012), 'timber', 0.008, OAK * (0.82 + m.rng.random() * 0.25), pitch=-slope_)
        for s in (-1, 1):
            t = np.linspace(-1.02, 1.02, 18)
            m.tube(np.stack([t * 0 + s * (B['half'] - 0.02), [top(q) - 0.13 for q in t], t * B['reach']], 1), 0.075, 'timber', 8, tint=DARKWOOD)
            rail = np.stack([t * 0 + s * (B['half'] + 0.02), [top(q) + 0.62 for q in t], t * B['reach']], 1)
            m.tube(rail, 0.032, 'timber', 8, tint=DARKWOOD)
            for q in np.linspace(-0.95, 0.95, 6):
                m.box((s * (B['half'] + 0.02), top(q) + 0.3, q * B['reach']), (0.07, 0.72, 0.07), 'timber', 0.01, DARKWOOD)
    b = M['BENCHES'][2]
    with on(m, b):
        bench(m, tint=rgb(150, 182, 164))


def a_hill(m):
    with on(m, M['BENCHES'][0]):
        bench(m, tint=rgb(214, 150, 140))


def a_lanterns(m):
    for p in M['LANTERNS']:
        with on(m, p, -0.02):
            lamppost(m)


AREAS = dict(house=a_house, pizzeria=a_pizzeria, tower=a_tower, dock=a_dock, stage=a_stage, camp=a_camp, plaza=a_plaza, bridge=a_bridge, hill=a_hill, lanterns=a_lanterns)

if __name__ == '__main__':
    names = [n for n in ARGS[1:] if n != 'lo']
    ms = {}
    for i, n in enumerate(names or AREAS):
        ms[n] = Model(31 + i)
        AREAS[n](ms[n])
    pack(OUT / ('areas.bin' if not names else 'try.bin'), build(ms, {'camp': 0.6, 'plaza': 0.6, 'lanterns': 0.4}, under))
