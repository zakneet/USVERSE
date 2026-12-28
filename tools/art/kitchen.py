"""
The pizza kitchen: the room, everything one works at, and everything one cooks.

    blender -b --factory-startup -P tools/art/kitchen.py -- [lo]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

CELL, TOP = 0.95, 0.86
W, D = 8 * CELL / 2, 6 * CELL / 2
SAGE = rgb(104, 140, 122)
WHITE = rgb(250, 242, 228)
COPPER = rgb(214, 122, 82)
STEEL = rgb(190, 194, 200)
DOUGH = rgb(240, 208, 158)
CHEESE, RIND = rgb(255, 214, 112), rgb(226, 138, 44)
SAUCE = rgb(196, 40, 24)
RED, GREEN, YELLOW = rgb(206, 38, 30), rgb(70, 142, 54), rgb(240, 178, 40)
BASIL = rgb(62, 138, 46)


# ─────────────────────────────── counters
def counter(m, paint=SAGE, top=True, h=TOP):
    m.box((0, 0.05, 0), (CELL - 0.10, 0.10, CELL - 0.12), 'timber', 0.004, DARKWOOD * 0.7)
    m.box((0, 0.10 + (h - 0.17) / 2, 0), (CELL - 0.006, h - 0.17, CELL - 0.07), 'timber', 0.006, paint, rough=0.8, vary=0.05)
    for q in (0, 90, 180, 270):
        z = (CELL - 0.07) / 2 if q % 180 == 0 else (CELL - 0.006) / 2
        w = CELL - 0.10 if q % 180 == 0 else CELL - 0.18
        with m.at(yaw=q):
            y0, y1 = 0.14, h - 0.11
            for s in (-1, 1):
                m.box((s * (w / 2 - 0.04), (y0 + y1) / 2, z + 0.008), (0.08, y1 - y0, 0.022), 'timber', 0.005, paint * 1.08, rough=0.8, vary=0.05)
            for y in (y0 + 0.04, y1 - 0.04):
                m.box((0, y, z + 0.008), (w - 0.16, 0.08, 0.022), 'timber', 0.005, paint * 1.08, rough=0.8, grain='x', vary=0.05)
            if q % 180 == 0:
                m.lathe((w / 2 - 0.13, y1 - 0.13, z), [(0.008, 0), (0.008, 0.018), (0.019, 0.026), (0.017, 0.040), (0, 0.044)], 'metal', less(12), axis='z', tint=GOLD, metal=0.9)
    if top:
        m.box((0, h - 0.035, 0), (CELL + 0.002, 0.07, CELL), 'marble', 0.012, rgb(226, 217, 204), rough=0.8, vary=0.04)


def tray(m, y=TOP, w=0.80, d=0.78, h=0.15, tint=OAK, liner=None):
    """An open wooden box on the counter."""
    for s in (-1, 1):
        for i in range(2):
            m.box((0, y + h * (i + 0.5) / 2, s * (d / 2 - 0.01)), (w, h / 2 - 0.008, 0.02), 'timber', 0.004, tint)
            m.box((s * (w / 2 - 0.01), y + h * (i + 0.5) / 2, 0), (0.02, h / 2 - 0.008, d - 0.04), 'timber', 0.004, tint)
        for q in (-1, 1):
            m.box((s * (w / 2 - 0.035), y + h / 2 + 0.006, q * (d / 2 - 0.035)), (0.04, h + 0.02, 0.04), 'timber', 0.005, tint * 0.82)
    m.box((0, y + 0.012, 0), (w - 0.03, 0.02, d - 0.03), 'timber', 0.003, tint * 0.75 if liner is None else liner)


def spots(m, n, w, d, gap):
    """Places in a box that do not sit on each other."""
    out = []
    for _ in range(n * 30):
        p = ((m.rng.random() - 0.5) * w, (m.rng.random() - 0.5) * d)
        if all(math.hypot(p[0] - q[0], p[1] - q[1]) > gap for q in out):
            out.append(p)
        if len(out) >= n:
            break
    return out


# ─────────────────────────────── food
def ball(m, p, r, tint, mat='skin', flat=1.0, lumps=0.02, rough=1.0, **k):
    m.stone(p, (r * 2, r * 2 * flat, r * 2), mat, 2 if LO or r < 0.03 else 3, lumps, flat=False, tint=tint, rough=rough, vary=0.04, **k)


CAP = rgb(172, 112, 72)


def mushroom(m, p, s=1.0, yaw=0, pitch=0, roll=0):
    with m.at(p, yaw=yaw, pitch=pitch, roll=roll, scale=s):
        m.lathe((0, 0.045, 0), [(0.012, 0.004), (0.036, -0.004), (0.047, 0.004), (0.046, 0.020), (0.034, 0.038), (0.016, 0.047), (0, 0.049)], 'skin', less(18), tint=CAP, rough=0.8, vary=0.08)
        m.lathe((0, 0, 0), [(0, 0), (0.016, 0.0), (0.015, 0.02), (0.013, 0.05)], 'skin', less(12), tint=rgb(250, 238, 218), vary=0.04)
        m.lathe((0, 0.047, 0), [(0.036, -0.003), (0.013, 0.003)], 'skin', less(18), tint=rgb(150, 104, 78), vary=0.03)


def pepper(m, p, tint, s=1.0, yaw=0, pitch=0, roll=0):
    with m.at(p, yaw=yaw, pitch=pitch, roll=roll, scale=s):
        def body(u, v):
            a = u * TAU
            t = v * math.pi
            r = 0.052 * np.sin(t) ** 0.72 * (1 + 0.10 * np.cos(a * 4) * np.sin(t)) * (1 - 0.14 * v)
            dip = 0.018 * np.exp(-((np.sin(t)) / 0.35) ** 2)
            return np.stack([np.cos(a) * r, 0.060 + 0.062 * np.cos(t) - dip * np.sign(0.5 - v), np.sin(a) * r], -1)
        m.sheet(body, 20 if LO else 36, 10 if LO else 18, 'skin', double=False, tint=tint, rough=0.42, vary=0.03)
        stem = curve([(0, 0.098, 0), (0.002, 0.118, 0), (0.012, 0.136, 0.004)], 6)
        m.tube(stem, np.linspace(0.011, 0.007, len(stem)), 'skin', 7, tint=rgb(92, 130, 58))
        m.lathe((0, 0.098, 0), [(0.026, -0.004), (0.018, 0.006), (0, 0.008)], 'skin', 8, tint=rgb(92, 130, 58))


def shrimp(m, p, s=1.0, yaw=0, pitch=0, roll=0, rough=0.5):
    with m.at(p, yaw=yaw, pitch=pitch, roll=roll, scale=s):
        t = np.linspace(0, 1, 9 if LO else 16)
        a = -0.6 + t * 4.2
        path = np.stack([np.cos(a) * 0.030, 0.012 + t * 0, np.sin(a) * 0.030], 1)
        r = 0.0125 * (np.sin(np.clip(t * 0.9 + 0.12, 0, 1) * math.pi) ** 0.5) + 0.0025
        m.tube(path, r * (1 + 0.10 * np.sin(t * 46)), 'skin', 8, tint=rgb(255, 150, 116), rough=rough, vary=0.03)
        for q in (-0.35, 0.35):
            e = path[-1]
            d = np.array([math.cos(a[-1] + math.pi / 2 + q), 0, math.sin(a[-1] + math.pi / 2 + q)])
            m.tube(np.stack([e, e + d * 0.012, e + d * 0.022 + [0, 0.003, 0]]), np.array([0.004, 0.006, 0.0015]), 'skin', 6, tint=rgb(240, 96, 70), rough=rough)


def leaf(m, p, size, yaw=0, pitch=0, roll=0, tint=BASIL, curl=0.3):
    with m.at(p, yaw=yaw, pitch=pitch, roll=roll, scale=size):
        def f(u, v):
            t = v
            w = 0.36 * np.sin(np.clip(t * 0.94 + 0.03, 0, 1) * math.pi) ** 0.8
            x = (u - 0.5) * 2 * w
            y = curl * (t * t * -0.5 + 0.45 * np.abs(u - 0.5)) + 0.03 * np.sin(t * 24) * np.abs(u - 0.5) * 2
            return np.stack([x, y, t], -1)
        m.sheet(f, 6, 8, 'skin', double=True, tint=tint, rough=0.55, vary=0.06)


def olive(m, p, s=1.0, tint=rgb(70, 58, 62)):
    ball(m, p, 0.017 * s, tint, flat=0.86, lumps=0, rough=0.3)


def ring_slice(m, p, r, tube, tint, yaw=0, pitch=0, rough=0.4, sides=12):
    a = np.linspace(0, TAU, (sides if not LO else 8) + 1)[:-1]
    with m.at(p, yaw=yaw, pitch=pitch):
        m.tube(np.stack([np.cos(a) * r, a * 0, np.sin(a) * r], 1), tube, 'skin', 6 if LO else 8, closed=True, tint=tint, rough=rough, vary=0.04)


# ─────────────────────────────── places to work
def crate_with(fill):
    def make(m):
        counter(m, rgb(150, 112, 84))
        tray(m)
        fill(m)
    return make


def wheel(m, p, r, h, cut=0.0, yaw=0.0, pitch=0.0, roll=0.0, holes=5):
    """A round cheese, or what is left of it: `cut` degrees are missing. More than 300 leaves a wedge."""
    n = max(4, int((360 - cut) / (15 if LO else 9)))
    a = np.radians(np.linspace(cut / 2, 360 - cut / 2, n + 1))
    prof = [(0, 0), (r * 0.94, 0), (r, h * 0.12), (r * 1.01, h * 0.5), (r, h * 0.88), (r * 0.94, h), (0, h)]
    with m.at(p, yaw=yaw, pitch=pitch, roll=roll):
        v, f, c = [], [], []
        for q in a:
            for i, (x, y) in enumerate(prof):
                v.append((math.cos(q) * x, y, math.sin(q) * x))
                c.append(RIND if 0 < i < 6 else CHEESE)
        k = len(prof)
        for j in range(n):
            for i in range(k - 1):
                f.append((j * k + i, j * k + i + 1, (j + 1) * k + i + 1, (j + 1) * k + i))
        m.put(np.array(v), tri(np.array(f)), 'skin', tint=np.array(c), rough=0.55, vary=0.03)
        if cut:
            for q, side in ((a[0], 1), (a[-1], -1)):
                face = np.array([(math.cos(q) * x, y, math.sin(q) * x) for x, y in prof[1:6]] + [(0, h, 0), (0, 0, 0)])
                t = np.array([(6, i, i + 1) for i in range(5)])
                m.put(face, t if side < 0 else t[:, ::-1], 'skin', tint=CHEESE, rough=0.5, vary=0.02)
                out = np.array([math.sin(q), 0, -math.cos(q)]) * side
                for _ in range(holes):
                    x, y, s = r * (0.2 + 0.62 * m.rng.random()), h * (0.2 + 0.6 * m.rng.random()), 0.012 + 0.010 * m.rng.random()
                    o = np.array([math.cos(q) * x, y, math.sin(q) * x]) + out * 0.0015
                    ring = [o + s * (math.cos(t) * np.array([math.cos(q), 0, math.sin(q)]) + math.sin(t) * np.array([0, 1, 0])) for t in np.linspace(0, TAU, 11)[:-1]]
                    ft = np.array([(0, i, i + 1) for i in range(1, 9)])
                    m.put(np.array(ring), ft if side < 0 else ft[:, ::-1], 'skin', tint=rgb(222, 150, 52), rough=0.6, vary=0)


def shreds(m, n, r, y, heap=0.0, seed=0):
    for i, (x, z) in enumerate(around(m, n, r, 0.012, seed)):
        q = m.rng.random() * TAU
        l = 0.022 + 0.014 * m.rng.random()
        h = y + heap * max(0.0, 1 - (math.hypot(x, z) / r) ** 2) * (0.35 + 0.65 * m.rng.random())
        t = np.linspace(-1, 1, 4)
        m.tube(np.stack([x + np.cos(q) * l * t, h + 0.006 * t * t * (1 if i % 2 else -0.4), z + np.sin(q) * l * t], 1), 0.0052, 'skin', 5, tint=(CHEESE, rgb(255, 236, 168))[i % 2], rough=0.5, vary=0.04)


def fill_cheese(m):
    m.box((0, TOP + 0.03, 0), (0.74, 0.03, 0.70), 'straw', 0.01, rgb(236, 206, 150))
    wheel(m, (-0.13, TOP + 0.05, -0.12), 0.205, 0.13, 62, -100)
    wheel(m, (-0.13, TOP + 0.185, -0.12), 0.150, 0.10, 0, 0)
    for x, z, q in ((0.20, -0.17, 200), (0.19, 0.14, 150), (-0.10, 0.27, 262)):
        wheel(m, (x, TOP + 0.05, z), 0.20, 0.12, 308, q)


def fill_mushroom(m):
    for i, (x, z) in enumerate(spots(m, 30, 0.64, 0.62, 0.090)):
        mushroom(m, (x, TOP + 0.07 + 0.03 * (i % 3), z), 1.25 + m.rng.random() * 0.4, m.rng.random() * 360, (m.rng.random() - 0.5) * 80, (m.rng.random() - 0.5) * 50)


def fill_pepper(m):
    for i, (x, z) in enumerate(spots(m, 15, 0.60, 0.58, 0.125)):
        pepper(m, (x, TOP + 0.05 + 0.03 * (i % 2), z), (RED, YELLOW, GREEN, RED)[i % 4], 1.1 + m.rng.random() * 0.2, m.rng.random() * 360, (m.rng.random() - 0.5) * 120, (m.rng.random() - 0.5) * 60)


def fill_basil(m):
    for x in (-0.2, 0.2):
        for z in (-0.18, 0.18):
            pot(m, x, z, 0.115, 0.17, TOP + 0.02)
            for i in range(34 if not LO else 18):
                a, u = m.rng.random() * TAU, m.rng.random() ** 0.6
                leaf(m, (x + math.cos(a) * 0.12 * u, TOP + 0.22 + 0.16 * (1 - u * 0.6) * (0.4 + 0.6 * m.rng.random()), z + math.sin(a) * 0.12 * u), 0.085 + m.rng.random() * 0.04, math.degrees(math.pi / 2 - a), -10 - 40 * (1 - u), 0, BASIL * (0.75 + 0.5 * m.rng.random()))


def bowl(m, p, r, h, tint=rgb(120, 160, 176), fill=None, level=0.75, mat='marble'):
    m.lathe(p, [(0, 0), (r * 0.45, 0), (r * 0.5, 0.01), (r * 0.85, h * 0.55), (r, h), (r * 0.95, h), (r * 0.8, h * 0.55), (r * 0.4, 0.02), (0, 0.02)], mat, less(28), tint=tint, rough=0.6, vary=0.03)
    if fill is not None:
        m.lathe((p[0], p[1] + h * level, p[2]), [(r * 0.90, 0), (r * 0.5, 0.004), (0, 0.006)], 'skin', less(28), tint=fill, rough=0.45, vary=0.03)


def fill_olive(m):
    for x, z, t in ((-0.19, -0.16, rgb(74, 60, 64)), (0.19, 0.16, rgb(74, 60, 64)), (0.19, -0.17, rgb(128, 138, 66)), (-0.19, 0.17, rgb(128, 138, 66))):
        bowl(m, (x, TOP + 0.022, z), 0.165, 0.12, rgb(226, 190, 140), t * 0.5, 0.62)
        for a, b in spots(m, 26 if not LO else 16, 0.26, 0.26, 0.038):
            if math.hypot(a, b) < 0.13:
                olive(m, (x + a, TOP + 0.115 + 0.02 * (1 - math.hypot(a, b) / 0.13), z + b), 1.25, t * (0.85 + 0.3 * m.rng.random()))


def fill_shrimp(m):
    m.box((0, TOP + 0.06, 0), (0.74, 0.08, 0.72), 'snow', 0.03, rgb(226, 240, 250), rough=0.5)
    for x, z in spots(m, 60 if not LO else 34, 0.66, 0.64, 0.055):
        ball(m, (x, TOP + 0.10, z), 0.028, rgb(224, 240, 252), 'marble', 0.8, 0.25, rough=0.25)
    for x, z in spots(m, 17, 0.58, 0.56, 0.115):
        shrimp(m, (x, TOP + 0.118, z), 1.7, m.rng.random() * 360, (m.rng.random() - 0.5) * 30)


def dough_bin(m):
    counter(m, rgb(150, 112, 84))
    tray(m, h=0.17, tint=rgb(214, 160, 106), liner=rgb(252, 240, 218))
    m.box((0, TOP + 0.05, 0), (0.74, 0.05, 0.72), 'snow', 0.02, rgb(255, 250, 240))
    for i in range(6):
        ball(m, (-0.235 + 0.235 * (i % 3) + 0.01 * (i % 2), TOP + 0.135, -0.155 + 0.31 * (i // 3)), 0.112, DOUGH, flat=0.70, rough=0.95)
    for x, z in spots(m, 26, 0.66, 0.64, 0.05):
        m.stone((x, TOP + 0.078, z), (0.03, 0.012, 0.03), 'snow', 1, 0.1, flat=False, tint=rgb(255, 250, 242), rough=1.2)


def stove(m):
    counter(m, rgb(86, 88, 96), top=False)
    m.box((0, TOP - 0.03, 0), (CELL, 0.06, CELL), 'metal', 0.01, rgb(70, 72, 78), metal=0.7, rough=1.2)
    for q in range(3):
        a = np.linspace(0, TAU, 25)[:-1]
        r = 0.10 + q * 0.09
        m.tube(np.stack([np.cos(a) * r, a * 0 + TOP + 0.008, np.sin(a) * r], 1), 0.009, 'metal', 6, closed=True, tint=IRON, metal=0.7, rough=1.4)
    # Little blue flames, and a fat copper pot.
    for i in range(14):
        a = i / 14 * TAU
        m.lathe((math.cos(a) * 0.22, TOP + 0.004, math.sin(a) * 0.22), [(0.012, 0), (0.010, 0.015), (0, 0.040)], 'marble', 6, tint=rgb(90, 150, 255), glow=1.0, vary=0)
    m.lathe((0, TOP + 0.03, 0), [(0, 0), (0.28, 0), (0.305, 0.02), (0.315, 0.12), (0.312, 0.30), (0.330, 0.315), (0.330, 0.325), (0.300, 0.325), (0.296, 0.24)], 'metal', less(40), tint=COPPER, metal=0.95, rough=0.55, vary=0.03)
    m.lathe((0, TOP + 0.245, 0), [(0.300, 0), (0.22, 0.006), (0.14, 0.001), (0.06, 0.006), (0, 0.004)], 'skin', less(40), tint=SAUCE, rough=0.35, vary=0.03)
    for s in (-1, 1):
        m.tube(curve([(s * 0.312, TOP + 0.24, 0.07), (s * 0.375, TOP + 0.26, 0.05), (s * 0.375, TOP + 0.26, -0.05), (s * 0.312, TOP + 0.24, -0.07)], 12), 0.013, 'metal', 8, tint=GOLD, metal=0.9)
    for x, z in spots(m, 9, 0.44, 0.44, 0.10):
        leaf(m, (x, TOP + 0.255, z), 0.055, m.rng.random() * 360, 0, 0, BASIL * 0.9, 0.1)
    m.tube(np.array([(0.10, TOP + 0.24, -0.05), (0.20, TOP + 0.42, -0.14), (0.30, TOP + 0.60, -0.23)]), 0.012, 'timber', 8, tint=OAK)


def cutting(m):
    counter(m)
    m.box((-0.04, TOP + 0.018, 0.0), (0.62, 0.036, 0.44), 'timber', 0.012, rgb(232, 190, 142), grain='x')
    with m.at((0.36, TOP, 0.02), yaw=4):
        knife(m)
    m.box((-0.38, TOP + 0.006, -0.30), (0.16, 0.012, 0.22), 'knit', 0.004, rgb(206, 72, 62), yaw=10)


def knife(m, up=0.0):
    """Lying along z, handle at +z."""
    m.plate([(-0.006, -0.20), (0.030, -0.13), (0.032, 0.02), (-0.006, 0.02)], 0.004, 'metal', (0, up + 0.007, 0), 0.001, pitch=90, tint=STEEL, metal=0.95, rough=0.5)
    m.box((0.010, up + 0.012, 0.085), (0.028, 0.018, 0.13), 'timber', 0.006, DARKWOOD * 0.6, grain='z')


def rubbish(m):
    m.lathe((0, 0, 0), [(0, 0), (0.27, 0), (0.29, 0.02), (0.33, 0.62), (0.345, 0.64), (0.345, 0.67), (0.31, 0.67), (0.30, 0.55), (0, 0.52)], 'metal', less(36), tint=rgb(150, 164, 158), metal=0.8, rough=1.1)
    for y in (0.16, 0.42):
        m.lathe((0, y, 0), [(0.300 + y * 0.06, 0), (0.312 + y * 0.06, 0.012), (0.300 + y * 0.06, 0.024)], 'metal', less(36), tint=rgb(130, 142, 138), metal=0.8, rough=1.1)
    with m.at((0.0, 0.0, -0.40), pitch=-70):
        m.lathe((0, 0.0, -0.52), [(0.345, 0), (0.35, 0.02), (0.2, 0.06), (0.05, 0.075), (0.04, 0.10), (0, 0.105)], 'metal', less(36), tint=rgb(150, 164, 158), metal=0.8, rough=1.1)
    for i in range(6):
        leaf(m, ((m.rng.random() - 0.5) * 0.3, 0.55, (m.rng.random() - 0.5) * 0.3), 0.16, m.rng.random() * 360, 0, 0, GREEN * 0.8)


def spray(m):
    m.lathe((0, 0, 0), [(0, 0), (0.068, 0), (0.074, 0.012), (0.074, 0.29), (0.060, 0.33), (0.026, 0.355), (0.026, 0.385), (0, 0.385)], 'metal', less(24), tint=rgb(214, 38, 32), metal=0.25, rough=0.6, vary=0.03)
    m.lathe((0, 0.13, 0), [(0.0752, 0), (0.0752, 0.10)], 'plaster', less(24), tint=WHITE, rough=0.8)
    m.box((0.0, 0.405, 0.03), (0.022, 0.018, 0.12), 'metal', 0.004, IRON, metal=0.7)
    m.box((0.0, 0.435, 0.035), (0.022, 0.012, 0.12), 'metal', 0.004, IRON, metal=0.7, pitch=-9)
    m.tube(curve([(0, 0.39, -0.02), (0.05, 0.42, -0.07), (0.10, 0.32, -0.06), (0.10, 0.18, 0.0), (0.10, 0.12, 0.06)], 16), 0.011, 'metal', 8, tint=rgb(40, 38, 42), rough=1.2)
    m.lathe((0.10, 0.10, 0.07), [(0.012, 0.03), (0.024, -0.03), (0.018, -0.03)], 'metal', 10, tint=rgb(40, 38, 42), rough=1.2)


def spray_stand(m):
    m.box((0, 0.10, 0), (0.44, 0.20, 0.36), 'timber', 0.012, rgb(206, 60, 48), rough=0.8)
    m.box((0, 0.42, -0.165), (0.44, 0.66, 0.03), 'timber', 0.008, rgb(206, 60, 48), rough=0.8)
    m.box((0, 0.60, -0.147), (0.24, 0.24, 0.006), 'plaster', 0.002, WHITE)
    flame = [(0.0, -0.08), (0.05, -0.05), (0.058, 0.0), (0.03, 0.05), (0.012, 0.03), (0.0, 0.09), (-0.03, 0.04), (-0.05, 0.0), (-0.045, -0.05)]
    m.plate([(x, 0.60 + y) for x, y in flame], 0.006, 'plaster', (0, 0, -0.142), 0.001, tint=rgb(230, 80, 30))


def oven(m):
    """Two places wide, its mouth towards +z."""
    X0 = CELL
    brick = rgb(236, 198, 172)
    m.slab((0, 0.40, 0.02), (X0 * 2 - 0.02, 0.80, CELL - 0.02), 'stonewall', (8, 4, 4), tint=rgb(232, 210, 182))
    # Firewood below.
    m.box((0, 0.34, 0.47), (1.10, 0.46, 0.05), 'plaster', 0.01, rgb(40, 32, 30), rough=1.3)
    for i in range(15):
        a, b = i % 5, i // 5
        r = 0.062 + m.rng.random() * 0.02
        m.cyl((-0.42 + a * 0.21 + 0.10 * (b % 2), 0.20 + b * 0.135, 0.40), (-0.42 + a * 0.21 + 0.10 * (b % 2), 0.20 + b * 0.135, 0.56), r, r * 0.96, 'bark', less(12), 0.006, tint=rgb(200, 160, 120))
        m.lathe((-0.42 + a * 0.21 + 0.10 * (b % 2), 0.20 + b * 0.135, 0.5605), [(r * 0.9, 0), (0, 0.002)], 'timber', less(12), axis='z', tint=rgb(240, 206, 158))
    m.box((0, 0.835, 0.06), (X0 * 2 + 0.04, 0.09, CELL + 0.12), 'plaster', 0.02, STONE)
    m.box((0, 0.884, 0.06), (1.62, 0.012, CELL + 0.06), 'brick', 0.003, brick * 0.8)

    # The dome: bricks showing through old plaster, open in front.
    def dome(u, v):
        a = math.pi * (0.0 + 1.0 * u)
        t = v * math.pi / 2
        r = np.cos(t) ** 0.85
        return np.stack([-np.cos(a) * r * 0.93, 0.885 + 0.92 * np.sin(t) ** 0.9, 0.14 - np.sin(a) * r * 0.62], -1)
    m.sheet(dome, 40 if not LO else 24, 16 if not LO else 10, 'plaster', double=False, tint=rgb(238, 214, 180), rough=1.05, vary=0.06)
    # The front with its wide arch.
    outer, inner = [], []
    n = 26
    for i in range(n + 1):
        a = math.pi * i / n
        up = max(math.sin(a), 0.0)
        outer.append((-math.cos(a) * 0.93, 0.885 + up ** 0.9 * 0.92))
        inner.append((-math.cos(a) * 0.70, 0.885 + up ** 0.85 * 0.56))
    for z, zz in ((0.14, 0.24),):
        for i in range(n):
            a, b, c, d = outer[i], outer[i + 1], inner[i + 1], inner[i]
            m.quad([(d[0], d[1], zz), (c[0], c[1], zz), (b[0], b[1], zz), (a[0], a[1], zz)], 'plaster', tint=rgb(238, 214, 180), vary=0.02)
            m.quad([(a[0], a[1], zz), (b[0], b[1], zz), (b[0], b[1], z), (a[0], a[1], z)], 'plaster', tint=rgb(238, 214, 180), vary=0.02)
    for i in range(19):
        a = math.pi * (i + 0.5) / 19
        x, y = -math.cos(a) * 0.765, 0.885 + math.sin(a) ** 0.85 * 0.625
        m.box((x, y, 0.235), (0.118, 0.13, 0.12), 'brick', 0.010, brick * (0.8 + m.rng.random() * 0.35), roll=math.degrees(a) - 90, uvk=1.0)
    # Inside: soot, embers and burning logs at the back.
    m.sheet(lambda u, v: np.stack([-np.cos(math.pi * u) * 0.70 * np.cos(v * math.pi / 2) ** 0.5, 0.887 + 0.555 * np.sin(math.pi * u) ** 0.85 * (1 - 0.25 * v), 0.22 - 0.62 * v], -1), 24, 8, 'brick', double=True, tint=rgb(120, 74, 54), rough=1.3)
    for i in range(7):
        x = -0.48 + i * 0.16
        with m.at((x, 0.93, -0.26), yaw=m.rng.random() * 70 - 35, pitch=0, roll=90 + m.rng.random() * 16 - 8):
            m.cyl((0, -0.17, 0), (0, 0.17, 0), 0.042, 0.036, 'bark', 9, 0.005, tint=rgb(70, 46, 38))
    for x, z in spots(m, 34 if not LO else 20, 1.12, 0.28, 0.05):
        ball(m, (x, 0.905, -0.24 + z), 0.028, rgb(255, 110 + int(60 * m.rng.random()), 30), 'plaster', 0.7, 0.3, glow=1.0)
    # Chimney up the wall.
    m.slab((0, 2.12, -0.20), (0.56, 0.90, 0.46), 'brick', (3, 5, 3), tint=brick)
    m.box((0, 1.72, -0.18), (0.66, 0.07, 0.54), 'plaster', 0.015, STONE)
    # A pizza peel leans on the side.
    with m.at((X0 - 0.10, 0.0, 0.53), pitch=-6, roll=-3):
        m.cyl((0, 0.02, 0), (0, 1.12, 0), 0.014, 0.014, 'timber', 9, 0.004, tint=OAK)
        m.lathe((0, 1.27, 0), [(0, -0.008), (0.16, -0.008), (0.165, 0), (0.16, 0.008), (0, 0.008)], 'timber', less(26), axis='z', tint=OAK)


def passage(m):
    """The serving hatch, two places wide, seen from the kitchen at -z... facing +z like every station."""
    for x in (-CELL / 2, CELL / 2):
        with m.at((x, 0, 0)):
            counter(m, rgb(178, 74, 58))
    m.box((0, TOP + 0.02, -0.06), (CELL * 2 - 0.02, 0.05, CELL + 0.10), 'timber', 0.012, rgb(222, 178, 128), grain='x')
    for s in (-1, 1):
        m.box((s * (CELL - 0.06), TOP + 0.60, -0.42), (0.10, 1.16, 0.10), 'timber', 0.010, DARKWOOD)
    m.box((0, TOP + 1.20, -0.42), (CELL * 2 + 0.06, 0.12, 0.12), 'timber', 0.012, DARKWOOD, grain='x')
    # Rail with paper orders, bell, and stacked boxes.
    m.cyl((-CELL + 0.1, TOP + 1.03, -0.40), (CELL - 0.1, TOP + 1.03, -0.40), 0.010, 0.010, 'metal', 8, 0.001, tint=STEEL, metal=0.9)
    for i in range(6):
        x = -0.66 + i * 0.26
        m.quad([(x - 0.055, TOP + 0.83, -0.375), (x + 0.055, TOP + 0.83, -0.38), (x + 0.055, TOP + 1.04, -0.392), (x - 0.055, TOP + 1.04, -0.392)], 'plaster', tint=rgb(255, 250, 232), rough=1.1)
        for q in range(3):
            m.box((x, TOP + 0.98 - q * 0.04, -0.376), (0.07, 0.008, 0.002), 'plaster', 0.0005, rgb(120, 90, 90))
    m.lathe((0.72, TOP + 0.045, 0.22), [(0.058, 0), (0.062, 0.006), (0.055, 0.012), (0.052, 0.03), (0.036, 0.055), (0.010, 0.062), (0.008, 0.074), (0, 0.076)], 'metal', less(24), tint=GOLD, metal=0.95, rough=0.6)
    for i in range(5):
        m.box((-0.70, TOP + 0.065 + i * 0.038, 0.05), (0.42, 0.034, 0.42), 'plaster', 0.004, rgb(226, 196, 156) * (0.95 + 0.08 * (i % 2)), yaw=(i * 37) % 9 - 4)
    m.plate([(x * 0.5, z * 0.5) for x, z in heart(0.16)], 0.004, 'plaster', (-0.70, TOP + 0.238, 0.05), 0.001, pitch=-90, tint=rgb(206, 60, 60))


def belt(m):
    counter(m, rgb(96, 104, 116), top=False)
    m.box((0, TOP - 0.05, 0), (CELL, 0.06, CELL - 0.06), 'metal', 0.008, rgb(60, 62, 70), metal=0.6, rough=1.2)
    for s in (-1, 1):
        m.box((0, TOP + 0.005, s * (CELL / 2 - 0.06)), (CELL, 0.06, 0.07), 'metal', 0.010, rgb(236, 178, 60), metal=0.3, rough=0.9, grain='x')
        for i in range(4):
            m.lathe((-CELL / 2 + CELL * (i + 0.5) / 4, TOP + 0.005, s * (CELL / 2 - 0.024)), [(0.014, 0), (0.010, 0.006 * s), (0, 0.008 * s)] if s > 0 else [(0, -0.008), (0.010, -0.006), (0.014, 0)], 'metal', 8, axis='z', tint=STEEL, metal=0.9)


def slat(m):
    m.box((0, 0, 0), (CELL / 6 - 0.016, 0.022, CELL - 0.20), 'leather', 0.006, rgb(66, 62, 70), rough=1.1)


# ─────────────────────────────── the room
def room(m):
    # A floor of cement tiles, two to a place.
    t = CELL / 2
    a, b = rgb(232, 206, 172), rgb(172, 92, 66)
    for i in range(16):
        for j in range(12):
            c = a if (i + j) % 2 else b
            m.box((-W + t * (i + 0.5), -0.03, -D + t * (j + 0.5)), (t - 0.008, 0.06, t - 0.008), 'plaster', 0.004, c * (0.88 + m.rng.random() * 0.2), rough=0.62, vary=0.03)
    m.box((0, -0.05, 0), (W * 2, 0.07, D * 2), 'path', 0.0, rgb(110, 90, 78))
    m.box((0, -0.03, D + 0.09), (W * 2 + 0.5, 0.10, 0.18), 'plaster', 0.02, STONE)

    # The back wall: bricks below, warm plaster above, beams.
    z = -D - 0.10
    H = 2.62
    m.wall(-W - 0.2, W + 0.2, 0, H, z, 0.2, 'plaster', [(0.91, 1.28, 1.30, 0.98, False)], 0.3, tint=rgb(244, 208, 156))
    for i in range(30):
        x, y = m.rng.random() * W * 2 - W, 0.95 + m.rng.random() * 1.5
        if 0.0 < x < 1.8 and y > 1.1:
            continue
        for q in range(m.rng.integers(2, 6)):
            r = q % 2
            m.box((x + (q // 2) * 0.22 + 0.11 * r, y + r * 0.075, z + 0.1), (0.205, 0.064, 0.018), 'brick', 0.006, rgb(226, 160, 130) * (0.85 + 0.3 * m.rng.random()))
    m.box((0, 0.93, z + 0.112), (W * 2, 0.05, 0.03), 'timber', 0.006, DARKWOOD, grain='x')
    m.box((0, H + 0.06, z + 0.02), (W * 2 + 0.5, 0.16, 0.30), 'timber', 0.014, DARKWOOD, grain='x')
    for i in range(5):
        m.box((-W + 0.15 + i * (W * 2 - 0.3) / 4, H / 2, z + 0.12), (0.15, H, 0.10), 'timber', 0.012, DARKWOOD)
    window(m, 0.91, 1.28, 1.30, 0.98, z + 0.03, None, True, None, 0.0, bars=(2, 1))
    m.quad([(0.26, 1.28, z + 0.016), (1.56, 1.28, z + 0.016), (1.56, 2.26, z + 0.016), (0.26, 2.26, z + 0.016)], 'marble', tint=rgb(255, 204, 140), glow=0.9, vary=0)
    for x in (0.46, 0.91, 1.36):
        pot(m, x, z + 0.24, 0.085, 0.13, 1.28, ('bush', 'lavender', 'fern')[int(x * 10) % 3], 0.34, count=6)

    # Shelves: jars, oil, tins; pans and garlic hang below.
    for x0, x1, y in ((-3.5, -1.95, 1.62), (-3.5, -1.95, 2.06), (1.98, 2.74, 1.95)):
        m.box(((x0 + x1) / 2, y, z + 0.22), (x1 - x0, 0.035, 0.24), 'timber', 0.006, rgb(206, 160, 112), grain='x')
        for x in (x0 + 0.12, x1 - 0.12):
            m.box((x, y - 0.08, z + 0.17), (0.03, 0.14, 0.14), 'timber', 0.005, DARKWOOD)
        x = x0 + 0.12
        while x < x1 - 0.1:
            k = m.rng.integers(0, 4)
            r = 0.045 + m.rng.random() * 0.02
            if k == 0:
                h = 0.14 + m.rng.random() * 0.05
                m.lathe((x, y + 0.018, z + 0.22), [(0, 0), (r, 0), (r * 1.05, 0.01), (r * 1.05, h * 0.85), (r * 0.8, h)], 'marble', less(16), tint=(rgb(196, 60, 36), rgb(226, 170, 70), rgb(120, 140, 70), rgb(240, 226, 196))[m.rng.integers(0, 4)], rough=0.4)
                m.lathe((x, y + 0.018 + h, z + 0.22), [(r * 0.85, -0.012), (r * 0.9, 0.018), (0, 0.022)], 'metal', less(16), tint=GOLD, metal=0.8)
            elif k == 1:
                m.lathe((x, y + 0.018, z + 0.22), [(0, 0), (0.034, 0), (0.036, 0.01), (0.036, 0.16), (0.014, 0.21), (0.012, 0.27), (0.016, 0.275), (0, 0.28)], 'marble', less(14), tint=(rgb(120, 130, 50), rgb(70, 90, 50), rgb(90, 34, 40))[m.rng.integers(0, 3)], rough=0.3)
            elif k == 2:
                m.lathe((x, y + 0.018, z + 0.22), [(0, 0), (0.05, 0), (0.05, 0.12), (0, 0.121)], 'metal', less(18), tint=rgb(214, 60, 46), metal=0.3, rough=0.7)
                m.lathe((x, y + 0.05, z + 0.22), [(0.0506, 0), (0.0506, 0.055)], 'plaster', less(18), tint=WHITE)
            else:
                bowl(m, (x, y + 0.018, z + 0.22), 0.07, 0.07, (rgb(106, 150, 170), rgb(230, 190, 120), rgb(200, 100, 80))[m.rng.integers(0, 3)])
            x += r * 2 + 0.035 + m.rng.random() * 0.03
    m.cyl((-1.75, 2.12, z + 0.26), (-0.55, 2.12, z + 0.26), 0.012, 0.012, 'metal', 8, 0.001, tint=IRON, metal=0.8)
    for i, r in enumerate((0.15, 0.12, 0.10, 0.135)):
        x = -1.60 + i * 0.32
        with m.at((x, 2.12, z + 0.28)):
            m.cyl((0, -0.02, 0), (0, -0.24, 0), 0.010, 0.012, 'metal', 8, 0.001, tint=IRON, metal=0.8)
            m.lathe((0, -0.24 - r, 0), [(0, -0.01), (r * 0.9, -0.01), (r, 0.0), (r * 1.06, 0.05), (r * 1.02, 0.05), (r * 0.94, 0.006), (0, 0.004)], 'metal', less(28), axis='z', tint=COPPER if i % 2 == 0 else rgb(80, 82, 90), metal=0.95, rough=0.6)
    for x, y0 in ((-0.42, 1.94), (-1.86, 2.02)):
        for i in range(9):
            ball(m, (x + 0.035 * (-1) ** i, y0 - 0.045 * i, z + 0.20 + 0.02 * (i % 3)), 0.036, rgb(250, 236, 214), flat=0.86)
        m.tube(np.array([(x, y0 + 0.22, z + 0.16), (x, y0 + 0.05, z + 0.19)]), 0.008, 'straw', 6, tint=rgb(220, 190, 130))
    # The board with today's pizza.
    m.box((3.18, 1.72, z + 0.13), (0.72, 0.92, 0.03), 'timber', 0.01, OAK)
    m.box((3.18, 1.72, z + 0.150), (0.62, 0.82, 0.01), 'plaster', 0.002, rgb(40, 48, 46), rough=1.2)
    letters(m, 'PIZZA', 0.13, 0.004, (3.18, 2.0, z + 0.157), rgb(255, 246, 226), 'plaster', bevel=0.0)
    m.lathe((3.18, 1.63, z + 0.157), [(0.20, 0), (0.18, 0.004), (0, 0.004)], 'plaster', less(30), axis='z', tint=rgb(250, 214, 150))
    m.lathe((3.18, 1.63, z + 0.162), [(0.165, 0), (0, 0.002)], 'plaster', less(30), axis='z', tint=rgb(226, 90, 60))
    for i in range(7):
        q = i * 0.9
        m.lathe((3.18 + math.cos(q) * 0.10 * (i > 0), 1.63 + math.sin(q) * 0.10 * (i > 0), z + 0.165), [(0.026, 0), (0, 0.002)], 'plaster', 10, axis='z', tint=(rgb(255, 246, 226), rgb(110, 160, 80))[i % 2])
    for x in (-2.72, 2.36):
        lamp(m, x, 2.44, z + 0.10, 0.85, 0.30)
    bulbs(m, (-W, 2.62, z + 0.35), (-0.2, 2.60, z + 0.35), 0.16, 0.34)
    bulbs(m, (-0.2, 2.60, z + 0.35), (W, 2.62, z + 0.35), 0.16, 0.34)

    # Low side walls; the right one is open at the hatch.
    h = 0.98
    st = rgb(236, 210, 178)
    m.slab((-W - 0.14, h / 2, 0.02), (0.28, h, D * 2 + 0.24), 'stonewall', (2, 4, 18), tint=st)
    m.box((-W - 0.14, h + 0.04, 0.02), (0.36, 0.08, D * 2 + 0.32), 'plaster', 0.018, STONE)
    p0, p1 = -D + 2 * CELL, -D + 4 * CELL
    for z0, z1 in ((-D - 0.1, p0), (p1, D + 0.14)):
        m.slab((W + 0.14, h / 2, (z0 + z1) / 2), (0.28, h, z1 - z0), 'stonewall', (2, 4, 7), tint=st)
        m.box((W + 0.14, h + 0.04, (z0 + z1) / 2), (0.36, 0.08, z1 - z0 + 0.04), 'plaster', 0.018, STONE)
    for zz in (-1.3, 1.5):
        pot(m, -W - 0.14, zz, 0.12, 0.17, h + 0.08, 'rose' if zz < 0 else 'bougainvillea', 0.42, count=9)
    pot(m, W + 0.14, 2.1, 0.12, 0.17, h + 0.08, 'lavender', 0.42, count=9)


def outside(m):
    """The street around the room: enough to stand on, not more."""
    m.quad([(-26, -0.09, 22), (26, -0.09, 22), (26, -0.09, -20), (-26, -0.09, -20)], 'cobble', tint=rgb(226, 204, 176), vary=0)
    for x, z, k, s in ((-W - 0.9, 2.2, 'olive', 0.9), (W + 0.9, -2.5, 'bush', 0.8), (-W - 1.1, -1.2, 'rose', 0.75), (W + 0.7, 3.0, 'bougainvillea', 0.8), (-2.6, D + 1.0, 'lavender', 0.6), (2.6, D + 1.0, 'rose', 0.6)):
        pot(m, x, z, 0.27, 0.42, -0.09, k, s, count=16)
    # The guests' side of the hatch.
    with m.at((W + 1.02, 0, -D + 3 * CELL)):
        m.box((0, -0.05, 0), (1.5, 0.09, CELL * 2 + 0.3), 'plaster', 0.02, STONE)
    for x, z in ((W + 3.1, 1.9), (W + 3.4, -2.2), (-W - 3.0, 2.6), (-W - 3.4, -1.0)):
        with m.at((x, -0.09, z)):
            table(m)
            for a in (40, 220):
                with m.at((math.sin(math.radians(a)) * 0.75, 0, math.cos(math.radians(a)) * 0.75), yaw=a + 180):
                    chair(m)
    for x, z in ((-W - 1.3, D + 0.5), (W + 1.5, D + 0.5)):
        with m.at((x, -0.09, z)):
            lamppost(m)
    # The terrace in front, for screens that stand upright.
    for i, (x, z) in enumerate(((-2.7, D + 2.6), (0.1, D + 2.1), (2.9, D + 2.7), (-1.3, D + 4.6), (1.6, D + 4.7))):
        with m.at((x, -0.09, z), yaw=i * 23):
            table(m)
            for a in (60, 240):
                with m.at((math.sin(math.radians(a)) * 0.75, 0, math.cos(math.radians(a)) * 0.75), yaw=a + 180):
                    chair(m)
    # The roof of the house behind, with the chimney of the oven.
    z = -D - 0.16
    slope(m, -W - 0.45, W + 0.45, (2.70, z + 0.10), (4.75, z - 3.5), 'tile', 0.25, 0.36)
    m.box((0, 2.68, z + 0.06), (W * 2 + 0.9, 0.09, 0.12), 'timber', 0.01, DARKWOOD, grain='x')
    m.slab((1.9, 3.75, z - 1.05), (0.80, 1.9, 0.66), 'brick', (4, 10, 3), tint=rgb(230, 170, 138))
    m.box((1.9, 4.74, z - 1.05), (0.96, 0.12, 0.82), 'plaster', 0.02, STONE)
    for dx in (-0.2, 0.2):
        m.lathe((1.9 + dx, 4.78, z - 1.05), [(0.12, 0), (0.10, 0.26), (0.125, 0.28), (0.09, 0.28), (0.085, 0.02)], 'plaster', less(18), tint=TERRACOTTA[1])


# ─────────────────────────────── the pizza
R = 0.205


def around(m, n, r, gap, seed=0):
    m.rng = np.random.default_rng(100 + seed)
    out = []
    for _ in range(n * 60):
        a, q = m.rng.random() * TAU, math.sqrt(m.rng.random()) * r
        p = (math.cos(a) * q, math.sin(a) * q)
        if all(math.hypot(p[0] - o[0], p[1] - o[1]) > gap for o in out):
            out.append(p)
        if len(out) >= n:
            break
    return out


def base(tint, rim, puff, dark=None):
    def make(m):
        n = 40 if not LO else 28
        def f(u, v):
            a = u * TAU
            r = v * R * (1 + 0.012 * np.sin(a * 5 + 1) + 0.010 * np.sin(a * 11))
            e = np.exp(-((v - 0.90) / 0.085) ** 2)
            y = 0.012 + puff * e * (1 + 0.16 * np.sin(a * 9 + 2) + 0.10 * np.sin(a * 17)) - 0.010 * ss(v, 0.96, 1.0)
            return np.stack([np.cos(a) * r, y, np.sin(a) * r], -1)
        def shade(p):
            q = np.hypot(p[:, 0], p[:, 2]) / R
            a = np.arctan2(p[:, 2], p[:, 0])
            k = np.exp(-((q - 0.90) / 0.09) ** 2)[:, None]
            c = tint * (1 - k) + rim * k
            if dark is not None:
                b = np.clip(np.sin(a * 7 + 1.3) * np.sin(a * 13 + 4) * 1.6 - 0.35, 0, 1)[:, None] * k
                c = c * (1 - b) + dark * b
            return c
        nv = 16 if not LO else 11
        u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, nv) ** 0.8, indexing='ij')
        P = f(u, v).reshape(-1, 3).astype(F)
        i, j = np.meshgrid(np.arange(n), np.arange(nv - 1), indexing='ij')
        fc = tri(np.stack([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j + 1, i * nv + j + 1], -1).reshape(-1, 4))
        fc = clean(P, fc)
        m.put(P, fc, 'skin', tint=shade(P), uv=P[:, [0, 2]], rough=0.95, vary=0)
        m.lathe((0, 0, 0), [(R * 0.97, 0.010), (R * 0.95, 0.0), (0, 0)][::-1], 'skin', n, tint=rim * 0.9, vary=0)
    return make


def ss(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def on_sauce(m):
    n, nv = (44, 7) if not LO else (28, 5)
    u, v = np.meshgrid(np.linspace(0, 1, n + 1), np.linspace(0, 1, nv), indexing='ij')
    a = u * TAU
    r = v * R * (0.80 + 0.018 * np.sin(a * 6) + 0.014 * np.sin(a * 13 + 2))
    y = 0.0175 + 0.0035 * np.sin(v * 9 + a * 2) * (1 - v) * np.clip(v * 4, 0, 1) - 0.004 * ss(v, 0.9, 1)
    P = np.stack([np.cos(a) * r, y, np.sin(a) * r], -1).reshape(-1, 3).astype(F)
    i, j = np.meshgrid(np.arange(n), np.arange(nv - 1), indexing='ij')
    f = clean(P, tri(np.stack([i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j + 1, i * nv + j + 1], -1).reshape(-1, 4)))
    m.put(P, f, 'skin', tint=SAUCE, uv=P[:, [0, 2]], rough=0.32, vary=0.05)


def on_cheese(m):
    shreds(m, 46 if not LO else 30, 0.155, 0.026, 0.012, 1)


def on_melt(m):
    pts = around(m, 13, 0.135, 0.052, 2)
    n = 60 if not LO else 34
    x = np.linspace(-R, R, n)
    X, Z = np.meshgrid(x, x, indexing='ij')
    h = np.zeros_like(X)
    for i, (a, b) in enumerate(pts):
        h += np.exp(-(((X - a) ** 2 + (Z - b) ** 2) / (0.030 + 0.006 * (i % 3)) ** 2))
    y = 0.0150 + 0.0125 * np.minimum(h, 1.0) ** 0.6 + 0.002 * np.sin(X * 90) * np.sin(Z * 80)
    P = np.stack([X, y, Z], -1).reshape(-1, 3).astype(F)
    i, j = np.meshgrid(np.arange(n - 1), np.arange(n - 1), indexing='ij')
    q = np.stack([i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j], -1).reshape(-1, 4)
    hh = h.reshape(-1)
    f = tri(q)
    f = f[(hh[f] > 0.34).all(1)]
    used, inv = np.unique(f, return_inverse=True)
    P, f, hh = P[used], inv.reshape(-1, 3), hh[used]
    edge = np.clip((hh - 0.34) / 0.35, 0, 1)[:, None]
    c = rgb(250, 178, 84) * (1 - edge) + rgb(255, 230, 164) * edge
    toast = np.clip(np.sin(P[:, 0] * 61 + 1) * np.sin(P[:, 2] * 57 + 2) * 2 - 0.9, 0, 1)[:, None]
    c = c * (1 - toast * 0.6) + rgb(206, 120, 50) * toast * 0.6
    m.put(P, f, 'skin', tint=c, uv=P[:, [0, 2]], rough=0.36, vary=0)


def on_mushroom(m):
    for x, z in around(m, 9, 0.135, 0.070, 3):
        slice_mushroom(m, (x, 0.029, z), 0.72, m.rng.random() * 360, (m.rng.random() - 0.5) * 14)


def slice_mushroom(m, p, s, yaw, pitch=0):
    o = [(-0.012, -0.045), (0.012, -0.045), (0.013, -0.008), (0.040, -0.012), (0.046, 0.004), (0.036, 0.026), (0.015, 0.040), (-0.015, 0.040), (-0.036, 0.026), (-0.046, 0.004), (-0.040, -0.012), (-0.013, -0.008)]
    with m.at(p, yaw=yaw, pitch=pitch, scale=s):
        m.plate(o, 0.010, 'skin', (0, 0, 0), 0.0025, pitch=-90, tint=rgb(246, 222, 188), rough=0.8, vary=0.05)
        a = np.linspace(0.05, math.pi - 0.05, 9)
        m.tube(np.stack([np.cos(a) * 0.044, a * 0, 0.004 - np.sin(a) * -0.034], 1), 0.0058, 'skin', 6, tint=CAP, rough=0.8)
        for x in (-0.02, 0.02):
            m.box((x, 0.0056, -0.001), (0.022, 0.001, 0.005), 'skin', 0.0004, rgb(150, 108, 82), yaw=x * 400)


def on_pepper(m):
    for i, (x, z) in enumerate(around(m, 12, 0.14, 0.055, 4)):
        strip(m, (x, 0.030, z), (RED, GREEN, YELLOW)[i % 3], m.rng.random() * 360)


def strip(m, p, tint, yaw, s=1.0):
    t = np.linspace(-1, 1, 8)
    with m.at(p, yaw=yaw, scale=s):
        m.tube(np.stack([t * 0.034, 0.004 - 0.004 * t * t, 0.016 * t * t], 1), 0.0062, 'skin', 6 if LO else 8, tint=tint, rough=0.35, vary=0.04)


def on_olive(m):
    for i, (x, z) in enumerate(around(m, 13, 0.14, 0.050, 5)):
        ring_slice(m, (x, 0.0305, z), 0.0105, 0.0060, rgb(66, 54, 58) if i % 3 else rgb(130, 140, 70), 0, (m.rng.random() - 0.5) * 16)


def on_basil(m):
    for x, z in around(m, 6, 0.115, 0.085, 6):
        leaf(m, (x, 0.032, z), 0.062, m.rng.random() * 360, -4, 0, BASIL * (0.9 + 0.3 * m.rng.random()), 0.35)


def on_shrimp(m):
    for x, z in around(m, 7, 0.125, 0.085, 7):
        shrimp(m, (x, 0.022, z), 0.92, m.rng.random() * 360)


# ─────────────────────────────── in the hand
def one_ball(m):
    ball(m, (0, 0.066, 0), 0.092, DOUGH, flat=0.72, rough=0.95)


def one_cheese(m):
    wheel(m, (-0.02, 0.0, 0.075), 0.225, 0.13, 306, 90, holes=6)


def cut_cheese(m):
    shreds(m, 58 if not LO else 34, 0.115, 0.008, 0.075, 5)


def one_mushroom(m):
    mushroom(m, (-0.045, 0, 0.0), 1.9, 20, 0, 8)
    mushroom(m, (0.055, 0, 0.03), 1.6, 80, 0, -12)
    mushroom(m, (0.02, 0, -0.06), 1.5, 140, 10, 0)


def cut_mushroom(m):
    for i, (x, z) in enumerate(around(m, 11, 0.10, 0.045, 8)):
        slice_mushroom(m, (x, 0.012 + 0.010 * (i % 3), z), 0.95, m.rng.random() * 360, (m.rng.random() - 0.5) * 30)


def one_pepper(m):
    pepper(m, (0, 0.0, 0), RED, 1.5, 20)


def cut_pepper(m):
    for i, (x, z) in enumerate(around(m, 14, 0.10, 0.036, 9)):
        strip(m, (x, 0.012 + 0.010 * (i % 3), z), (RED, GREEN, YELLOW)[i % 3], m.rng.random() * 360, 1.35)


def one_basil(m):
    for i in range(16):
        a = i * 2.4
        u = 0.35 + 0.65 * (i / 16)
        leaf(m, (math.cos(a) * 0.03 * u, 0.07 + 0.05 * (1 - u), math.sin(a) * 0.03 * u), 0.10, math.degrees(math.pi / 2 - a), -34 + 40 * u, 0, BASIL * (0.8 + 0.4 * m.rng.random()))
    m.cyl((0, 0.0, 0), (0, 0.08, 0), 0.012, 0.016, 'skin', 8, 0.002, tint=rgb(110, 160, 80))


def one_olive(m):
    bowl(m, (0, 0, 0), 0.098, 0.068, rgb(226, 190, 140), rgb(40, 34, 36), 0.62)
    for i, (x, z) in enumerate(around(m, 14, 0.068, 0.034, 10)):
        olive(m, (x, 0.060 + 0.012 * (1 - math.hypot(x, z) / 0.07), z), 1.15, rgb(74, 60, 64) if i % 3 else rgb(130, 140, 70))


def one_shrimp(m):
    bowl(m, (0, 0, 0), 0.105, 0.052, rgb(116, 160, 180))
    for i, (x, z) in enumerate(around(m, 6, 0.060, 0.045, 11)):
        shrimp(m, (x, 0.030 + 0.012 * (i % 2), z), 1.15, m.rng.random() * 360, 12)


def one_sauce(m):
    bowl(m, (0, 0, 0), 0.105, 0.070, rgb(236, 226, 206), SAUCE, 0.80)
    m.tube(np.array([(0.02, 0.060, 0.02), (0.07, 0.10, 0.05), (0.13, 0.145, 0.08)]), np.array([0.012, 0.006, 0.007]), 'timber', 7, tint=OAK)


def board_round(m):
    m.lathe((0, -0.020, 0), [(0, 0), (0.232, 0), (0.238, 0.006), (0.238, 0.014), (0.232, 0.020), (0, 0.020)], 'timber', less(40), tint=rgb(226, 182, 132))


def pin(m):
    """A rolling pin along x."""
    m.lathe((0, 0, 0), [(0, -0.15), (0.030, -0.15), (0.033, -0.145), (0.033, 0.145), (0.030, 0.15), (0, 0.15)], 'timber', less(18), axis='x', tint=rgb(236, 196, 146))
    for s in (-1, 1):
        m.cyl((s * 0.15, 0, 0), (s * 0.235, 0, 0), 0.013, 0.015, 'timber', 10, 0.004, tint=rgb(190, 74, 58))


def blade(m):
    """The knife as held in the right hand: edge down, tip forward."""
    with m.at((0, 0, 0), pitch=0):
        m.plate([(0.02, -0.004), (0.17, -0.004), (0.215, 0.020), (0.02, 0.030)], 0.004, 'metal', (0, 0, 0), 0.001, yaw=-90, tint=STEEL, metal=0.95, rough=0.5)
        m.box((0, 0.014, -0.045), (0.018, 0.026, 0.13), 'timber', 0.006, DARKWOOD * 0.6, grain='z')


def box_low(m):
    m.box((0, 0.006, 0), (0.46, 0.012, 0.46), 'plaster', 0.003, rgb(230, 200, 160))
    for q in range(4):
        with m.at(yaw=q * 90):
            m.box((0, 0.025, 0.226), (0.46, 0.05, 0.008), 'plaster', 0.002, rgb(230, 200, 160))


def box_lid(m):
    """Turns around its back edge at z = 0."""
    m.box((0, 0.004, 0.23), (0.468, 0.010, 0.468), 'plaster', 0.003, rgb(236, 208, 170))
    m.plate([(x, y) for x, y in heart(0.17)], 0.004, 'plaster', (0, 0.011, 0.23), 0.001, pitch=-90, tint=rgb(206, 60, 60))
    for s in (-1, 1):
        m.box((s * 0.230, -0.018, 0.23), (0.006, 0.042, 0.46), 'plaster', 0.002, rgb(230, 200, 160))
    m.box((0, -0.018, 0.460), (0.46, 0.042, 0.006), 'plaster', 0.002, rgb(230, 200, 160))


def hat(m):
    """A cook's hat, in the frame of the head bone."""
    R = 0.127
    white = rgb(255, 253, 248)
    with m.at((0, 0.238, -0.020), pitch=-8):
        m.lathe((0, 0, 0), [(R, 0.0), (R + 0.004, 0.006), (R + 0.004, 0.060), (R - 0.004, 0.066)], 'marble', less(44), tint=white, rough=1.3, vary=0.0)

        def puff(u, v):
            a = -u * TAU
            up = np.clip(v / 0.55, 0, 1)
            over = np.clip((v - 0.55) / 0.45, 0, 1) * math.pi / 2
            wide = R - 0.006 + 0.052 * np.sin(up * math.pi / 2) ** 1.3
            r = wide * np.cos(over) ** 0.8
            pleat = np.cos(a * 13) * (0.0075 * np.sin(up * math.pi / 2) * np.cos(over))
            y = 0.060 + 0.105 * up + 0.062 * np.sin(over) + 0.008 * np.sin(a * 2 + 0.6) * np.sin(over)
            return np.stack([np.cos(a) * (r + pleat), y, np.sin(a) * (r + pleat)], -1)
        m.sheet(puff, 96 if not LO else 52, 18 if not LO else 11, 'marble', double=False, tint=white, rough=1.3, vary=0.0)


MODELS = dict(
    hat=hat,
    room=room, outside=outside, counter=counter, board=cutting, dough=dough_bin, sauce=stove, cheese=crate_with(fill_cheese), mushroom=crate_with(fill_mushroom), pepper=crate_with(fill_pepper),
    basil=crate_with(fill_basil), olive=crate_with(fill_olive), shrimp=crate_with(fill_shrimp), oven=oven, pass_=passage, bin=rubbish, stand=spray_stand, belt=belt, slat=slat,
    i_ball=one_ball, i_cheese=one_cheese, i_cheese_cut=cut_cheese, i_mushroom=one_mushroom, i_mushroom_cut=cut_mushroom, i_pepper=one_pepper, i_pepper_cut=cut_pepper, i_basil=one_basil,
    i_olive=one_olive, i_shrimp=one_shrimp, i_sauce=one_sauce, i_spray=spray, i_board=board_round, pin=pin, blade=blade, box=box_low, lid=box_lid,
    p_raw=base(DOUGH, rgb(255, 236, 202), 0.016), p_done=base(rgb(246, 206, 140), rgb(226, 150, 74), 0.027, rgb(120, 62, 34)), p_burnt=base(rgb(70, 48, 40), rgb(46, 34, 32), 0.024, rgb(20, 16, 16)),
    on_sauce=on_sauce, on_cheese=on_cheese, on_melt=on_melt, on_mushroom=on_mushroom, on_pepper=on_pepper, on_olive=on_olive, on_basil=on_basil, on_shrimp=on_shrimp,
)

if __name__ == '__main__':
    ms = {}
    for i, (n, f) in enumerate(MODELS.items()):
        ms[n] = Model(31 + i)
        f(ms[n])
    small = {n: 0.12 for n in ms if n[:2] in ('i_', 'p_', 'on') or n in ('hat', 'pin', 'blade', 'box', 'lid', 'slat')}
    pack(OUT / 'kitchen.bin', build(ms, {**small, 'room': 0.7}, {**{n: None for n in small}, 'room': None, 'outside': -0.09}))
