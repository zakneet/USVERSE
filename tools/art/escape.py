"""
The old tower: two rooms with one wall between them, the great door, and
everything that hides a secret. Machines and clues are built in their own frame:
the wall is at z = 0, one looks at them from +z.

    blender -b --factory-startup -P tools/art/escape.py -- [lo]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403

X0, X1, Z0, Z1, H = 0.2, 6.6, -2.6, 2.6, 3.9
DW, DH = 1.3, 3.1  # half the width of the great door, and its height
BRASS = rgb(232, 178, 92)
COPPER = rgb(214, 122, 82)
STEEL = rgb(176, 184, 194)
WALNUT = rgb(120, 80, 56)
MAHOG = rgb(150, 76, 50)
DARK = rgb(84, 56, 42)
NIGHT = rgb(40, 58, 108)
DEEP = rgb(22, 30, 58)
PARCH = rgb(246, 226, 186)
CREAM = rgb(255, 246, 226)
WHITE = rgb(255, 253, 248)
VELVET = rgb(150, 30, 44)
BRASSY = dict(metal=0.92, rough=0.75)


# ─────────────────────────────── small things used everywhere
def rivets(m, pts, z, r=0.012, tint=BRASS, mat='metal', **k):
    for x, y in pts:
        m.lathe((x, y, z), [(r, 0), (r * 0.85, r * 0.55), (0, r * 0.8)], mat, 8, axis='z', tint=tint, **(k or BRASSY))


def frame(m, x, y, w, h, z, b, d, mat='timber', tint=WALNUT, bevel=0.01, **k):
    """Four mitred-looking boards around an opening of w by h."""
    for s in (-1, 1):
        m.box((x, y + s * (h + b) / 2, z), (w + 2 * b, b, d), mat, bevel, tint, grain='x', **k)
        m.box((x + s * (w + b) / 2, y, z), (b, h - 0.002, d), mat, bevel, tint, **k)


def ring(m, c, r0, r1, d, mat='metal', tint=BRASS, sides=40, axis='z', **k):
    """A flat ring with rounded edges."""
    e = min(d, r1 - r0) * 0.28
    m.lathe(c, [(r0, 0), (r1 - e, 0), (r1, e), (r1, d - e), (r1 - e, d), (r0 + e, d), (r0, d - e), (r0, 0)], mat, less(sides), axis=axis, tint=tint, **(k or BRASSY))


def leg(m, x, z, h, r=0.042, tint=MAHOG):
    p = [(0, 0), (r * 0.7, 0), (r * 0.95, 0.03), (r * 0.6, 0.075), (r * 0.55, 0.10), (r * 1.0, h * 0.34), (r * 1.12, h * 0.52), (r * 0.62, h * 0.66), (r * 0.7, h * 0.69), (r * 1.15, h * 0.71), (r * 1.15, h), (0, h)]
    m.lathe((x, 0, z), p, 'timber', less(16), tint=tint)


def board(m, w, h, y, d=0.05, tint=WALNUT, edge=0.07, inner=None, z=0.0):
    """A panelled board on the wall with a moulded edge."""
    m.box((0, y, z + d / 2), (w, h, d), 'timber', 0.01, tint, grain='x')
    frame(m, 0, y, w - 2 * edge, h - 2 * edge, z + d + 0.012, edge, 0.032, tint=tint * 1.15)
    if inner is not None:
        m.box((0, y, z + d + 0.004), (w - 2 * edge, h - 2 * edge, 0.012), 'plaster', 0.002, inner, rough=0.9, vary=0.02)


def candle(m, x, y, z, h=0.12, r=0.022, lit=True):
    m.lathe((x, y, z), [(0, 0), (r * 2.1, 0), (r * 2.2, 0.008), (r * 1.2, 0.012)], 'metal', less(14), tint=BRASS, **BRASSY)
    m.lathe((x, y + 0.01, z), [(0, 0), (r, 0), (r, h * 0.94), (r * 0.7, h), (0, h * 0.96)], 'marble', less(12), tint=PARCH, rough=1.1)
    if lit:
        m.lathe((x, y + h + 0.012, z), [(0, 0), (0.009, 0.012), (0.006, 0.03), (0, 0.048)], 'marble', 8, tint=rgb(255, 150, 60), glow=1.0, vary=0)


def books(m, x0, x1, y, z, h=0.26, d=0.2, lean=True):
    x = x0
    pal = [rgb(130, 38, 40), rgb(48, 74, 58), rgb(58, 70, 112), rgb(150, 104, 58), rgb(92, 50, 74), rgb(190, 160, 112), rgb(40, 44, 58)]
    while x < x1 - 0.02:
        w = 0.026 + m.rng.random() * 0.032
        hh = h * (0.72 + 0.28 * m.rng.random())
        if x + w > x1:
            break
        c = pal[m.rng.integers(0, len(pal))] * (0.8 + 0.4 * m.rng.random())
        tilt = -9 if lean and m.rng.random() < 0.06 else 0
        m.box((x + w / 2, y + hh / 2, z), (w - 0.002, hh, d), 'leather', 0.004, c, rough=0.9, roll=tilt)
        if m.rng.random() < 0.6:
            for q in (0.16, 0.8):
                m.box((x + w / 2, y + hh * q, z + d / 2), (w - 0.001, 0.008, 0.004), 'metal', 0.001, BRASS, **BRASSY)
        x += w + (0.03 if tilt else 0)


def gear(m, r, teeth, d=0.05, tint=BRASS, spokes=5, z=0.0, **k):
    """Turns around z."""
    k = k or BRASSY
    ring(m, (0, 0, z), r * 0.76, r * 0.93, d, tint=tint, sides=teeth * 3, **k)
    t = TAU / teeth
    for i in range(teeth):
        a = i * t
        with m.at((math.sin(a) * r * 0.97, math.cos(a) * r * 0.97, z + d / 2), roll=-math.degrees(a)):
            w = r * 0.93 * t * 0.5
            m.plate([(-w * 0.62, -r * 0.06), (w * 0.62, -r * 0.06), (w * 0.36, r * 0.085), (-w * 0.36, r * 0.085)], d * 0.92, 'metal', bevel=min(0.004, w * 0.2), tint=tint, **k)
    for i in range(spokes):
        a = i * TAU / spokes
        with m.at((math.sin(a) * r * 0.45, math.cos(a) * r * 0.45, z + d / 2), roll=-math.degrees(a)):
            m.box((0, 0, 0), (r * 0.12, r * 0.68, d * 0.6), 'metal', 0.006, tint, **k)
    m.lathe((0, 0, z), [(0, 0), (r * 0.24, 0), (r * 0.24, d * 1.1), (r * 0.12, d * 1.25), (r * 0.12, d * 1.6), (0, d * 1.6)], 'metal', less(24), axis='z', tint=tint, **k)


# ─────────────────────────────── the two rooms
def shell(s):
    warm = s < 0

    def make(m):
        mid, span = s * (X0 + X1) / 2, X1 - X0
        r = m.rng.random
        # ─ floor
        if warm:
            n = 28
            d = (Z1 - Z0) / n
            for i in range(n):
                x = X0
                while x < X1 - 0.02:
                    q = 0.9 + r() * 1.3
                    if X1 - x - q < 0.5:
                        q = X1 - x
                    m.box((s * (x + q / 2), -0.02, Z0 + d * (i + 0.5)), (q - 0.005, 0.04, d - 0.005), 'timber', 0.003, rgb(212, 172, 124) * (0.62 + 0.46 * r()), grain='x', rough=0.66, vary=0.03)
                    x += q
        else:
            nx, nz = 10, 8
            a, b = span / nx, (Z1 - Z0) / nz
            for i in range(nx):
                for j in range(nz):
                    c = rgb(214, 208, 204) if (i + j) % 2 else rgb(58, 76, 118)
                    m.box((X0 + a * (i + 0.5), -0.02, Z0 + b * (j + 0.5)), (a - 0.006, 0.04, b - 0.006), 'marble', 0.004, c * (0.85 + 0.22 * r()), rough=0.75, vary=0.02)
            for i in range(1, nx):
                for j in range(1, nz):
                    m.box((X0 + a * i, 0.0, Z0 + b * j), (0.075, 0.006, 0.075), 'metal', 0.002, BRASS, yaw=45, **BRASSY)
        m.box((mid, -0.09, 0), (span + 0.5, 0.1, Z1 - Z0 + 0.3), 'path', 0.0, rgb(80, 64, 56))
        m.box((mid, -0.07, Z1 + 0.07), (span + 0.7, 0.16, 0.14), 'plaster', 0.02, STONE * 0.8)
        # ─ a round rug
        c0, c1, c2 = (rgb(128, 26, 34), rgb(214, 158, 86), rgb(74, 20, 34)) if warm else (rgb(34, 50, 104), rgb(214, 176, 106), rgb(18, 26, 62))
        q = (mid, 0.0, 0.55)
        for r1, r0, c in ((1.42, 1.30, c1), (1.30, 1.22, c2), (1.22, 0.86, c0), (0.86, 0.80, c1), (0.80, 0.0, c2)):
            m.lathe(q, [(r1, 0.0), (r1, 0.012), (r0, 0.012)], 'felt', less(72), tint=c, vary=0.02, uvk=1.6)
        for j, (n, out, inn, c) in enumerate(((8, 0.60, 0.17, c0), (4, 0.70, 0.15, c1))):
            for i in range(n):
                with m.at((q[0], 0.0122 + j * 0.0012, q[2]), yaw=i * 360 / n + (0 if n == 4 else 22.5)):
                    t = math.pi / n
                    for sg, k in ((-1, 0.72), (1, 1.0)):
                        m.quad([(0, 0, 0), (0, 0, out), (math.sin(t) * inn * sg, 0, math.cos(t) * inn), (0, 0, 0)][::sg], 'felt', tint=c * k, vary=0, uvk=1.6)
        for i in range(16):
            a = i * TAU / 16
            with m.at((q[0] + math.sin(a) * 1.04, 0.0125, q[2] + math.cos(a) * 1.04), yaw=math.degrees(a)):
                m.plate([(0, 0.12), (0.055, 0), (0, -0.12), (-0.055, 0)], 0.003, 'felt', bevel=0.001, pitch=-90, tint=c1)
        # ─ the wall at the back
        wall = rgb(226, 160, 104) if warm else rgb(74, 98, 160)
        x0 = DW
        w = X1 + 0.3 - x0
        m.slab((s * (x0 + w / 2), H / 2, Z0 - 0.15), (w, H, 0.3), 'plaster', (16, 12, 1), tint=wall, vary=0)
        for _ in range(9 if warm else 5):
            x, y = x0 + 0.4 + r() * (w - 0.9), 1.3 + r() * 2.0
            for k in range(m.rng.integers(3, 7)):
                m.box((s * (x + (k // 2) * 0.22 + 0.11 * (k % 2)), y + (k % 2) * 0.075, Z0), (0.205, 0.064, 0.016), 'brick', 0.006, (rgb(214, 140, 104) if warm else rgb(120, 134, 176)) * (0.8 + 0.3 * r()))
        wood = rgb(158, 108, 76) if warm else rgb(84, 82, 116)
        # Panels below, posts and beams above.
        a, b = x0 + 0.24, X1
        n = int((b - a) / 0.17)
        for i in range(n):
            m.box((s * (a + (b - a) * (i + 0.5) / n), 0.55, Z0 + 0.012), ((b - a) / n - 0.004, 0.96, 0.024), 'timber', 0.006, wood, vary=0.14)
        m.box((s * (a + b) / 2, 0.05, Z0 + 0.025), (b - a, 0.12, 0.05), 'timber', 0.01, wood * 0.8, grain='x')
        m.box((s * (a + b) / 2, 1.06, Z0 + 0.034), (b - a, 0.07, 0.068), 'timber', 0.012, wood * 0.9, grain='x')
        dark = DARK if warm else rgb(56, 50, 72)
        for x in (3.33, 4.87, 6.52):
            m.box((s * x, H / 2, Z0 + 0.05), (0.13, H, 0.10), 'timber', 0.014, dark)
        m.box((s * (x0 + X1) / 2, H - 0.12, Z0 + 0.10), (X1 - x0 + 0.1, 0.25, 0.26), 'timber', 0.02, dark, grain='x')
        for i in range(7):
            m.box((s * (1.75 + i * 0.79), H - 0.36, Z0 + 0.36), (0.13, 0.17, 0.78), 'timber', 0.014, dark, grain='z')
        # A round window in the middle, light behind it.
        with m.at((s * 4.1, 3.05, Z0)):
            ring(m, (0, 0, -0.02), 0.34, 0.47, 0.10, 'plaster', STONE, rough=0.95, metal=0)
            ring(m, (0, 0, 0.02), 0.30, 0.355, 0.05, 'timber', dark, rough=0.9, metal=0)
            m.lathe((0, 0, 0.012), [(0.32, 0), (0, 0)], 'marble', less(36), axis='z', tint=rgb(150, 82, 36) if warm else rgb(84, 100, 150), glow=1.0, vary=0)
            for q in (0, 45, 90, 135):
                m.box((0, 0, 0.035), (0.026, 0.62, 0.026), 'timber', 0.004, dark, roll=q)
        # ─ shelves with what has gathered on them over the years
        for c in (2.57, 5.66) if not warm else (2.57,):
            m.box((s * c, 2.72, Z0 + 0.15), (1.34, 0.036, 0.28), 'timber', 0.006, wood * 1.2, grain='x')
            for q in (-0.52, 0.52):
                m.plate([(0, 0), (0.2, 0), (0.03, -0.2), (0, -0.2)], 0.03, 'timber', (s * c + q, 2.70, Z0 + 0.03), 0.004, yaw=-90, tint=dark)
            y, z = 2.738, Z0 + 0.15
            if warm:
                x = -0.60
                for k in (0, 3, 1, 2, 0, 1, 3, 2):
                    if k == 0:  # a small clock
                        m.lathe((s * c + x + 0.08, y + 0.095, z - 0.03), [(0, 0), (0.075, 0), (0.09, 0.012), (0.09, 0.07), (0.075, 0.08), (0, 0.08)], 'timber', less(24), axis='z', tint=MAHOG)
                        m.lathe((s * c + x + 0.08, y + 0.095, z + 0.051), [(0.07, 0), (0, 0.001)], 'plaster', less(24), axis='z', tint=CREAM)
                        for aa, ll in ((r() * 360, 0.055), (r() * 360, 0.038)):
                            with m.at((s * c + x + 0.08, y + 0.095, z + 0.056), roll=aa):
                                m.box((0, ll / 2, 0), (0.008, ll, 0.003), 'metal', 0.001, IRON)
                        m.box((s * c + x + 0.08, y + 0.006, z), (0.15, 0.014, 0.10), 'timber', 0.004, MAHOG)
                        x += 0.20
                    elif k == 1:  # jars
                        for j in range(2):
                            h = 0.12 + r() * 0.06
                            m.lathe((s * c + x + 0.045, y, z + (j - 0.5) * 0.02), [(0, 0), (0.04, 0), (0.042, 0.01), (0.042, h * 0.8), (0.026, h * 0.92), (0.026, h)], 'marble', less(16), tint=(rgb(96, 140, 128), rgb(190, 120, 50), rgb(120, 60, 60))[m.rng.integers(0, 3)], rough=0.35)
                            m.lathe((s * c + x + 0.045, y + h, z + (j - 0.5) * 0.02), [(0.028, -0.006), (0.028, 0.012), (0, 0.016)], 'metal', less(14), tint=BRASS, **BRASSY)
                            x += 0.095
                    elif k == 2:  # a wheel leaning on the wall
                        with m.at((s * c + x + 0.09, y + 0.088, z - 0.05), pitch=-14):
                            gear(m, 0.088, 14, 0.018, (COPPER, STEEL, BRASS)[m.rng.integers(0, 3)], 4)
                        x += 0.19
                    else:
                        candle(m, s * c + x + 0.05, y, z + 0.02, 0.10 + r() * 0.06)
                        x += 0.11
            else:
                books(m, c - 0.62, c - 0.12, y, z)
                candle(m, c - 0.03, y, z + 0.03, 0.13)
                books(m, c + 0.06, c + 0.40, y, z)
                with m.at((c + 0.52, y, z)):
                    m.lathe((0, 0, 0), [(0, 0), (0.05, 0), (0.05, 0.01), (0.012, 0.03), (0.012, 0.05), (0, 0.05)], 'metal', less(16), tint=BRASS, **BRASSY)
                    m.stone((0, 0.115, 0), (0.13, 0.13, 0.13), 'skin', 3, 0, flat=False, tint=rgb(70, 124, 168), rough=0.6)
        if not warm:
            # Gold stars on the blue plaster.
            for i in range(70):
                x, y = DW + 0.5 + r() * (X1 - DW - 0.6), 1.25 + r() * 2.3
                if abs(x - 4.1) < 0.55 and y > 2.5 or 2.6 < y < 3.1 and (abs(x - 2.57) < 0.7 or abs(x - 5.66) < 0.7) or min(abs(x - q) for q in (3.33, 4.87, 6.52)) < 0.12:
                    continue
                k = 0.012 + 0.022 * r() ** 2
                pts = [(math.sin(j * TAU / 10) * k * (1 if j % 2 == 0 else 0.42), math.cos(j * TAU / 10) * k * (1 if j % 2 == 0 else 0.42)) for j in range(10)]
                m.plate(pts, 0.006, 'metal', (x, y, Z0 + 0.003), 0.001, tint=rgb(255, 214, 120), metal=0.7, rough=0.7, glow=0.0)
        # Lanterns on the posts.
        for x in (3.33, 4.87):
            lamp(m, s * x, 2.36, Z0 + 0.10, 0.85, 0.20)
        # ─ the side wall, seen from inside: x runs along it, z into the room
        with m.at((s * X1, 0, 0), yaw=-90 * s):
            m.slab((-0.1 * s, H / 2, -0.15), (Z1 - Z0 + 0.5, H, 0.3), 'plaster', (12, 12, 1), tint=wall, vary=0)
            n = 28
            for i in range(n):
                m.box((Z0 + (Z1 - Z0) * (i + 0.5) / n, 0.55, 0.012), ((Z1 - Z0) / n - 0.004, 0.96, 0.024), 'timber', 0.006, wood, vary=0.14)
            m.box((0, 0.05, 0.025), (Z1 - Z0, 0.12, 0.05), 'timber', 0.01, wood * 0.8, grain='x')
            m.box((0, 1.06, 0.034), (Z1 - Z0, 0.07, 0.068), 'timber', 0.012, wood * 0.9, grain='x')
            m.box((0, H - 0.12, 0.08), (Z1 - Z0, 0.25, 0.22), 'timber', 0.02, dark, grain='x')
            for x in (-0.62, 0.62):
                m.box((x, H / 2 + 0.5, 0.05), (0.12, H - 1.0, 0.10), 'timber', 0.014, dark)
            m.quad([(-0.40, 1.30, 0.012), (0.40, 1.30, 0.012), (0.40, 3.0, 0.012), (-0.40, 3.0, 0.012)], 'marble', tint=rgb(140, 74, 30) if warm else rgb(70, 88, 140), glow=1.0, vary=0)
            frame(m, 0, 2.15, 0.78, 1.70, 0.03, 0.08, 0.08, tint=dark)
            for y in (1.72, 2.15, 2.58):
                m.box((0, y, 0.03), (0.78, 0.03, 0.04), 'timber', 0.005, dark, grain='x')
            m.box((0, 2.15, 0.03), (0.035, 1.7, 0.045), 'timber', 0.005, dark)
            m.box((0, 1.20, 0.13), (1.08, 0.07, 0.30), 'plaster', 0.014, STONE)
            for x in (-0.3, 0.05, 0.34):
                pot(m, x, 0.14, 0.07, 0.11, 1.235, ('fern', 'lavender', 'bush')[int(x * 9) % 3], 0.30, count=7)
    return make


def middle(m):
    """The wall between the rooms: high at the back, low towards us, with a barred window and a way through."""
    st = rgb(206, 184, 160)
    T = 0.4
    # Seen from the side: u runs from the front to the back.
    with m.at((0, 0, 0), yaw=90):
        # Steps, each with its flat stone on top.
        step = [(-0.95, -0.66, 1.08), (-0.66, -0.36, 1.46), (-0.36, -0.05, 1.92), (-0.05, 0.30, 2.34), (0.30, 0.64, 2.52), (0.64, 0.95, 2.70), (0.95, 1.30, 3.08), (1.30, 1.62, 3.46), (1.62, 2.60, H)]
        for x0, x1, y in step:
            w, c = x1 - x0, (x0 + x1) / 2
            if -0.06 < x0 < 0.94:
                m.slab((c, 0.475, 0), (w, 0.95, T), 'stonewall', (2, 4, 2), tint=st)
                m.slab((c, (2.02 + y) / 2, 0), (w, y - 2.02, T), 'stonewall', (2, 2, 2), tint=st)
            else:
                m.slab((c, y / 2, 0), (w, y, T), 'stonewall', (2, 8, 2), tint=st)
            if y < H:
                m.box((c - 0.015, y + 0.035, 0), (w + 0.07, 0.08, T + 0.09), 'plaster', 0.018, STONE * (0.86 + 0.18 * m.rng.random()), rough=0.95)
        # Low end by the gate.
        m.box((-2.33, 0.56, 0), (0.54, 1.12, T), 'stonewall', 0.014, st)
        m.box((-2.33, 1.15, 0), (0.62, 0.09, T + 0.08), 'plaster', 0.02, STONE)
        for u in (-1.0, -2.06):
            for i in range(4):
                m.box((u, 0.14 + i * 0.28, 0), (0.12, 0.268, T + 0.05), 'plaster', 0.016, STONE * (0.85 + 0.2 * m.rng.random()), rough=0.95)
        # The window with its bars.
        for i in range(4):
            for u in (-0.09, 0.99):
                m.box((u, 1.09 + i * 0.27, 0), (0.13, 0.258, T + 0.06), 'plaster', 0.016, STONE * (0.85 + 0.2 * m.rng.random()), rough=0.95)
        m.box((0.45, 0.93, 0), (1.32, 0.09, T + 0.16), 'plaster', 0.018, STONE, rough=0.95)
        m.box((0.45, 2.10, 0), (1.30, 0.17, T + 0.06), 'timber', 0.018, DARK, grain='x')
        for i in range(5):
            x = -0.05 + 1.0 * (i + 0.5) / 5
            m.cyl((x, 0.95, 0), (x, 2.03, 0), 0.014, 0.014, 'metal', 8, 0.001, tint=IRON, metal=0.8, rough=1.2)
        for y in (1.28, 1.70):
            m.box((0.45, y, 0), (1.0, 0.035, 0.012), 'metal', 0.003, IRON, metal=0.8, rough=1.2)
        # A speaking tube on either side of the wall.
        for q in (-1, 1):
            p = curve([(1.22, 0.95, q * 0.24), (1.22, 1.45, q * 0.25), (1.24, 1.62, q * 0.30), (1.24, 1.66, q * 0.42)], 18)
            m.tube(p, 0.026, 'metal', 10, tint=BRASS, **BRASSY)
            with m.at((1.24, 1.665, q * 0.42), yaw=0 if q > 0 else 180, pitch=-12):
                m.lathe((0, 0, 0), [(0.026, -0.01), (0.036, 0.03), (0.075, 0.075), (0.115, 0.10), (0.118, 0.106), (0.108, 0.103), (0.07, 0.078), (0.02, 0.04), (0, 0.04)], 'metal', less(24), axis='z', tint=BRASS, **BRASSY)
            for y in (1.05, 1.38):
                m.box((1.22, y, q * 0.215), (0.09, 0.03, 0.05), 'metal', 0.004, IRON, metal=0.8, rough=1.2)
    # The frame of the great door.
    m.wall(-DW, DW, 0, H, Z0 - 0.15, 0.3, 'stonewall', [(0, 0, 2 * DW, DH, True)], 0.26, tint=st)
    arch(m, 0, DH - DW, 2 * DW, Z0 + 0.0, 0.40, 17, 0.25)
    for s in (-1, 1):
        for i in range(5):
            m.box((s * (DW + 0.12), 0.18 + i * 0.36, Z0 + 0.0), (0.25 + 0.05 * (i % 2), 0.352, 0.40), 'plaster', 0.018, STONE * (0.85 + 0.2 * m.rng.random()), rough=0.95)
    m.box((0, 0.02, Z0 - 0.15), (2 * DW, 0.06, 0.5), 'plaster', 0.016, STONE)


def gate(m):
    """Shuts the way through while two play."""
    with m.at((0, 0, 1.53), yaw=90):
        for y in (0.14, 0.62, 1.04):
            m.box((0, y, 0), (0.98, 0.045, 0.03), 'metal', 0.006, IRON, metal=0.8, rough=1.2)
        for i in range(8):
            x = -0.42 + i * 0.12
            m.cyl((x, 0.03, 0), (x, 1.10, 0), 0.012, 0.012, 'metal', 8, 0.001, tint=IRON, metal=0.8, rough=1.2)
            m.lathe((x, 1.09, 0), [(0.012, 0), (0.026, 0.02), (0.012, 0.05), (0, 0.10)], 'metal', 8, tint=BRASS, **BRASSY)
        m.plate([(x, y) for x, y in heart(0.26)], 0.02, 'metal', (0, 0.80, 0.02), 0.005, tint=BRASS, **BRASSY)


def leaf(m):
    """One half of the great door: hinge at x = 0, the other half would follow at x = DW."""
    n = 6
    top = lambda x: DH - DW + math.sqrt(max(DW * DW - (DW - x) ** 2, 0))
    for i in range(n):
        a, b = DW * i / n + 0.003, DW * (i + 1) / n - 0.003
        q = [(a, 0.01), (b, 0.01)] + [(b + (a - b) * t, top(b + (a - b) * t) - 0.008) for t in np.linspace(0, 1, 7)]
        m.plate(q, 0.10, 'timber', (0, 0, 0), 0.010, tint=rgb(140, 84, 54), rough=0.8, vary=0.16)
    for y, l in ((0.32, 1.18), (0.82, 1.18), (2.44, 0.96)):
        for z in (-1, 1):
            m.plate([(0.0, -0.05), (l - 0.10, -0.05), (l - 0.02, -0.085), (l + 0.05, 0), (l - 0.02, 0.085), (l - 0.10, 0.05), (0.0, 0.05)], 0.016, 'metal', ((DW - l) * 0 + (0.30 if y > 2 else 0.02), y, z * 0.058), 0.004, tint=IRON, metal=0.85, rough=1.15)
            rivets(m, [(0.10 + (0.30 if y > 2 else 0) + i * 0.19, y) for i in range(5 if y > 2 else 6)], z * 0.066, 0.018 * z, tint=IRON * 1.6, metal=0.85, rough=0.9)
    for y in (0.32, 0.82):
        m.cyl((0.0, y - 0.09, 0.05), (0.0, y + 0.09, 0.05), 0.035, 0.035, 'metal', 12, 0.006, tint=IRON, metal=0.85, rough=1.1)
    # Half a heart, on both faces; the other half is on the other side of the wall.
    a = np.linspace(0, math.pi, 34)
    hx = 16 * np.sin(a) ** 3 / 32 * 1.52
    hy = (13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a) + 2.5) / 32 * 1.52
    pts = [(DW - 0.004 - x, 1.62 + y) for x, y in zip(hx, hy)]
    for z in (-1, 1):
        m.plate(pts, 0.03, 'metal', (0, 0, z * 0.062), 0.010, tint=rgb(196, 62, 66), metal=0.55, rough=0.8)
        rim = np.stack([[p[0], p[1], z * 0.078] for p in pts[1:-1]])
        m.tube(rim, 0.021, 'metal', 8, tint=BRASS, **BRASSY)
    m.box((DW - 0.02, DH / 2, 0.0), (0.05, DH - 0.03, 0.125), 'metal', 0.006, IRON, metal=0.85, rough=1.15)


def socket(m):
    """Holds a stone that lights up; faces +z, about a hand's width."""
    m.lathe((0, 0, 0), [(0, 0), (0.060, 0), (0.066, 0.008), (0.062, 0.022), (0.050, 0.026), (0.046, 0.014), (0, 0.012)], 'metal', less(28), axis='z', tint=BRASS, **BRASSY)


def faceted(m, v, f, mat, tint, **k):
    """A convex stone with flat faces."""
    v = np.asarray(v, F)
    f = outward(v, tri(f) if len(f[0]) == 4 else np.asarray(f, np.int32))
    f = clean(v, f)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n = np.repeat(n / np.linalg.norm(n, axis=1, keepdims=True), 3, 0)
    p = v[f.ravel()]
    m.put(p, np.arange(len(p)).reshape(-1, 3), mat, tint, p[:, :2], n=n, **k)


def gem(m):
    """A cut stone, one unit across its half; coloured in the game."""
    k = 8
    at = lambda r, z, h: [(math.sin((i + h) * TAU / k) * r, math.cos((i + h) * TAU / k) * r, z) for i in range(k)]
    v = at(0.98, 0.0, 0) + at(1.0, 0.16, 0) + at(0.80, 0.46, 0.5) + at(0.50, 0.62, 0) + [(0, 0, 0.62), (0, 0, 0)]
    f = []
    for i in range(k):
        j = (i + 1) % k
        f += [[i, j, k + j], [i, k + j, k + i], [k + i, k + j, 2 * k + i], [2 * k + i, k + j, 3 * k + j], [2 * k + i, 3 * k + j, 3 * k + i], [k + j, 2 * k + j, 3 * k + j], [3 * k + i, 3 * k + j, 4 * k], [i, j, 4 * k + 1]]
    faceted(m, v, f, 'marble', WHITE, rough=0.22, vary=0)


def unit(v):
    v = np.asarray(v, F)
    return v / max(np.linalg.norm(v), 1e-9)


def orb(m):
    m.stone((0, 0, 0), (2, 2, 2), 'marble', 3, 0, flat=False, tint=WHITE, rough=0.4, vary=0, yaw=0)


def lever(m):
    m.box((0, 0, 0.02), (0.22, 0.56, 0.04), 'metal', 0.01, IRON, metal=0.8, rough=1.1)
    rivets(m, [(x, y) for x in (-0.08, 0.08) for y in (-0.24, 0.24)], 0.04, 0.014)
    for s in (-1, 1):
        m.plate([(0.0, -0.10), (0.10, -0.06), (0.13, 0), (0.10, 0.06), (0.0, 0.10)], 0.018, 'metal', (s * 0.034, 0, 0.04), 0.004, yaw=-90, tint=BRASS, **BRASSY)
    m.cyl((-0.055, 0, 0.13), (0.055, 0, 0.13), 0.022, 0.022, 'metal', 14, 0.004, tint=BRASS, **BRASSY)


def lever_arm(m):
    """Turns around x; points up at rest."""
    m.cyl((0, -0.03, 0), (0, 0.36, 0), 0.017, 0.013, 'metal', 12, 0.004, tint=STEEL, metal=0.9, rough=0.7)
    m.lathe((0, 0.34, 0), [(0.016, 0), (0.030, 0.012), (0.036, 0.05), (0.036, 0.12), (0.028, 0.15), (0, 0.16)], 'marble', less(18), tint=rgb(206, 38, 40), rough=0.5)


def balcony(m):
    """Behind the great door: air, light, and each other."""
    c = (0, Z0 - 0.3)
    R = 3.5
    a = np.linspace(math.pi / 2, math.pi * 1.5, 34)
    rows = 9
    for i in range(rows):
        r0, r1 = R * i / rows, R * (i + 1) / rows
        k = max(3, int(math.pi * (r0 + r1) / 2 / 0.42))
        for j in range(k):
            t0, t1 = math.pi * (0.5 + j / k), math.pi * (0.5 + (j + 1) / k)
            g = 0.006 / max(r1, 0.2)
            pts = [(math.sin(t) * r, -math.cos(t) * r) for r, t in ((r0 + 0.004, t0 + g), (r1 - 0.004, t0 + g), (r1 - 0.004, (t0 + t1) / 2), (r1 - 0.004, t1 - g), (r0 + 0.004, t1 - g))]
            m.plate(pts, 0.06, 'plaster', (c[0], -0.03, c[1]), 0.006, pitch=-90, tint=rgb(222, 192, 156) * (0.78 + 0.34 * m.rng.random()), rough=0.8)
    m.box((0, -0.03, Z0 - 0.22), (2 * R, 0.06, 0.2), 'plaster', 0.008, STONE)
    n = 25
    for i in range(n):
        t = math.pi * (0.5 + (i + 0.5) / n)
        x, z = math.sin(t) * (R - 0.12), c[1] + math.cos(t) * (R - 0.12)
        if i % 6 == 0:
            with m.at((x, 0, z), yaw=math.degrees(t)):
                m.box((0, 0.48, 0), (0.26, 0.96, 0.26), 'plaster', 0.018, STONE)
                m.box((0, 1.0, 0), (0.34, 0.09, 0.34), 'plaster', 0.02, STONE)
                m.stone((0, 1.18, 0), (0.25, 0.25, 0.25), 'plaster', 3, 0.0, flat=False, tint=STONE)
            continue
        m.lathe((x, 0.08, z), [(0, 0), (0.07, 0), (0.07, 0.04), (0.035, 0.07), (0.062, 0.22), (0.066, 0.30), (0.034, 0.52), (0.034, 0.60), (0.062, 0.68), (0.062, 0.74), (0, 0.74)], 'plaster', less(14), tint=STONE, rough=0.95)
    for y, w in ((0.05, 0.24), (0.87, 0.24)):
        p = np.stack([np.sin(a) * (R - 0.12), np.full(len(a), y), c[1] + np.cos(a) * (R - 0.12)], 1)
        q = np.stack([np.sin(a), a * 0, np.cos(a)], 1)
        v = np.concatenate([p + q * o + [0, h, 0] for o, h in ((-w / 2, -0.045), (w / 2, -0.045), (w / 2, 0.045), (-w / 2, 0.045))])
        L = len(a)
        for k in range(4):
            face = tri([[k * L + i, ((k + 1) % 4) * L + i, ((k + 1) % 4) * L + i + 1, k * L + i + 1] for i in range(L - 1)])
            used, inv = np.unique(face, return_inverse=True)
            vv, ff = v[used], inv.reshape(-1, 3)
            m.put(vv, away(vv, ff, (0, y, c[1])) if k == 1 else outward_to(vv, ff, ((0, -1, 0), None, (0, 1, 0), None)[k], (0, y, c[1])), 'plaster', STONE, rough=0.9)
    for s in (-1, 1):
        pot(m, s * 2.75, Z0 - 0.75, 0.24, 0.38, 0, 'bougainvillea', 0.8, count=18)
        pot(m, s * 2.35, Z0 - 1.9, 0.18, 0.28, 0, 'rose', 0.6, count=14)
        pot(m, s * 1.05, Z0 - 3.25, 0.15, 0.24, 0, 'lavender', 0.5, count=12)


def away(v, f, c):
    f = outward_to(v, f, None, c)
    return f[:, ::-1]


# ─────────────────────────────── the marble under dark glass
MZ = 0.90  # the field, on the table and on the wall


def maze_table(m):
    with m.at((0, 0, 0.64)):
        for x in (-1, 1):
            for z in (-1, 1):
                leg(m, x * 0.47, z * 0.47, 0.84)
        for s in (-1, 1):
            m.box((0, 0.775, s * 0.47), (0.88, 0.13, 0.03), 'timber', 0.006, MAHOG, grain='x')
            m.box((s * 0.47, 0.775, 0), (0.03, 0.13, 0.88), 'timber', 0.006, MAHOG, grain='z')
        for s in (-1, 1):
            m.box((0, 0.875, s * 0.525), (1.20, 0.07, 0.15), 'timber', 0.014, MAHOG * 1.1, grain='x')
            m.box((s * 0.525, 0.875, 0), (0.15, 0.07, 0.90), 'timber', 0.014, MAHOG * 1.1, grain='z')
            m.box((0, 0.905, s * 0.453), (0.92, 0.014, 0.014), 'metal', 0.003, BRASS, **BRASSY)
            m.box((s * 0.453, 0.905, 0), (0.014, 0.014, 0.90), 'metal', 0.003, BRASS, **BRASSY)
        m.box((0, 0.875, 0), (0.90, 0.05, 0.90), 'marble', 0.0, rgb(34, 42, 74), rough=0.35, vary=0)
        for x in (-1, 1):
            for z in (-1, 1):
                m.lathe((x * 0.525, 0.908, z * 0.525), [(0.055, 0), (0.055, 0.006), (0.03, 0.012), (0, 0.022)], 'metal', less(20), tint=BRASS, **BRASSY)


def arrow(m):
    """A brass key with an arrow that points up (+y); faces +z."""
    m.lathe((0, 0, 0), [(0, 0), (0.060, 0), (0.063, 0.006), (0.060, 0.022), (0.052, 0.028), (0, 0.028)], 'metal', less(28), axis='z', tint=BRASS, **BRASSY)
    m.plate([(0, 0.040), (0.036, 0.0), (0.014, 0.0), (0.014, -0.034), (-0.014, -0.034), (-0.014, 0.0), (-0.036, 0.0)], 0.012, 'marble', (0, 0, 0.032), 0.002, tint=rgb(70, 26, 30), rough=0.5)


def maze_frame(m):
    board(m, 1.24, 1.24, 1.55, 0.05, WALNUT, 0.15, DEEP)
    ring_ = 0.52
    for s in (-1, 1):
        m.box((0, 1.55 + s * 0.462, 0.068), (0.94, 0.014, 0.02), 'metal', 0.003, BRASS, **BRASSY)
        m.box((s * 0.462, 1.55, 0.068), (0.014, 0.91, 0.02), 'metal', 0.003, BRASS, **BRASSY)
        for t in (-1, 1):
            rivets(m, [(s * (ring_ + 0.02), 1.55 + t * (ring_ + 0.02))], 0.078, 0.034)
    m.box((0, 2.23, 0.05), (0.34, 0.10, 0.03), 'metal', 0.008, BRASS, **BRASSY)


def bar(m):
    """One metre of wall for the little labyrinth, along x."""
    m.box((0, 0, 0.013), (1.0, 0.020, 0.030), 'metal', 0.005, COPPER, metal=0.9, rough=0.7)


# ─────────────────────────────── the boiler and its dials
VX = (-0.47, 0.0, 0.47)
VY = 1.22


def dial_face(m, x, y, z, r, a0, a1, n, tint=CREAM):
    ring(m, (x, y, z - 0.02), r, r + 0.030, 0.05)
    m.lathe((x, y, z), [(r + 0.004, 0), (r * 0.93, 0.0001), (r * 0.6, 0.0002), (0.075, 0.0003), (0.052, 0.0004), (0, 0.0005)], 'plaster', less(40), axis='z', tint=tint, rough=0.8, vary=0.02)
    for i in range(n):
        a = math.radians(a0 + (a1 - a0) * i / (n - 1))
        big = i % 5 == 0 if n > 9 else i % 4 == 0
        l = 0.030 if big else 0.018
        with m.at((x + math.sin(a) * (r - 0.012 - l / 2), y + math.cos(a) * (r - 0.012 - l / 2), z + 0.002), roll=-math.degrees(a)):
            m.box((0, 0, 0), (0.007 if big else 0.004, l, 0.003), 'plaster', 0.0005, rgb(60, 40, 34))


def boiler(m):
    m.box((0, 1.05, 0.03), (1.46, 1.70, 0.06), 'metal', 0.012, rgb(120, 78, 62), metal=0.7, rough=1.1)
    rivets(m, [(x, y) for y in (0.26, 1.84) for x in np.linspace(-0.66, 0.66, 9)] + [(x, y) for x in (-0.68, 0.68) for y in np.linspace(0.44, 1.66, 7)], 0.06, 0.014, tint=COPPER)
    # The copper drum on top.
    prof = [(0, -0.72), (0.12, -0.715), (0.20, -0.68), (0.235, -0.62), (0.24, -0.56), (0.24, 0.56), (0.235, 0.62), (0.20, 0.68), (0.12, 0.715), (0, 0.72)]
    m.lathe((0, 2.02, 0.27), prof, 'metal', less(36), axis='x', tint=COPPER, metal=0.95, rough=0.65)
    for x in (-0.52, -0.02, 0.48):
        m.lathe((x, 2.02, 0.27), [(0.240, 0), (0.252, 0.004), (0.252, 0.044), (0.240, 0.048)], 'metal', less(36), axis='x', tint=BRASS, **BRASSY)
    for i in range(10):
        a = math.radians(-60 + i * 20)
        for x in (-0.60, 0.60):
            m.stone((x, 2.02 + math.cos(a) * 0.238, 0.27 + math.sin(a) * 0.238), (0.022, 0.022, 0.022), 'metal', 1, 0, flat=False, tint=BRASS, **BRASSY)
    m.cyl((0.30, 2.24, 0.27), (0.30, 2.42, 0.27), 0.028, 0.028, 'metal', 14, tint=BRASS, **BRASSY)
    m.lathe((0.30, 2.42, 0.27), [(0.028, 0), (0.05, 0.02), (0.05, 0.05), (0.02, 0.07), (0.02, 0.10), (0, 0.10)], 'metal', less(18), tint=BRASS, **BRASSY)
    # Pipes down to the valves and on to the header.
    for i, x in enumerate(VX):
        m.cyl((x, VY + 0.20, 0.14), (x, 1.86, 0.20), 0.040, 0.040, 'metal', 16, tint=COPPER, metal=0.95, rough=0.65)
        m.cyl((x, 0.52, 0.14), (x, VY - 0.20, 0.14), 0.040, 0.040, 'metal', 16, tint=COPPER, metal=0.95, rough=0.65)
        for y in (0.60, VY - 0.24, VY + 0.24, 1.66):
            m.lathe((x, y - 0.03, 0.14 + (0.035 if y > 1.6 else 0)), [(0.040, 0), (0.060, 0.004), (0.060, 0.056), (0.040, 0.06)], 'metal', 6 if y > 1 else 12, tint=BRASS, **BRASSY)
        dial_face(m, x, VY, 0.10, 0.205, -135, 135, 9)
        m.lathe((x, VY, 0.10), [(0.05, 0), (0.05, 0.04), (0.022, 0.05), (0.022, 0.13)], 'metal', less(18), axis='z', tint=BRASS, **BRASSY)
    m.cyl((-0.66, 0.50, 0.14), (0.66, 0.50, 0.14), 0.055, 0.055, 'metal', 16, tint=COPPER, metal=0.95, rough=0.65)
    for s in (-1, 1):
        m.tube(curve([(s * 0.66, 0.50, 0.14), (s * 0.72, 0.48, 0.14), (s * 0.73, 0.36, 0.13), (s * 0.73, 0.0, 0.13)], 14), 0.050, 'metal', 12, tint=COPPER, metal=0.95, rough=0.65)
    # A small fire below.
    m.box((0, 0.20, 0.20), (0.62, 0.38, 0.36), 'metal', 0.02, IRON, metal=0.7, rough=1.2)
    ring(m, (0, 0.21, 0.375), 0.095, 0.135, 0.03, tint=IRON * 1.5, metal=0.8, rough=1.0)
    m.lathe((0, 0.21, 0.384), [(0.10, 0), (0, 0.002)], 'marble', less(24), axis='z', tint=rgb(196, 74, 18), glow=1.0, vary=0)
    for q in (-0.05, 0, 0.05):
        m.box((q, 0.21, 0.395), (0.012, 0.19, 0.012), 'metal', 0.002, IRON, metal=0.8, rough=1.1)


def wheel(m):
    """A valve; painted in the game. Turns around z."""
    a = np.linspace(0, TAU, 45)[:-1]
    m.tube(np.stack([np.cos(a) * 0.150, np.sin(a) * 0.150, a * 0], 1), 0.021, 'marble', 12, closed=True, tint=WHITE, rough=0.55, vary=0)
    for i in range(5):
        t = i * TAU / 5
        m.cyl((math.sin(t) * 0.04, math.cos(t) * 0.04, 0.004), (math.sin(t) * 0.142, math.cos(t) * 0.142, 0), 0.016, 0.013, 'marble', 10, tint=WHITE, rough=0.55, vary=0)
    m.lathe((0, 0, -0.025), [(0, 0), (0.05, 0), (0.062, 0.01), (0.062, 0.035), (0.052, 0.045), (0, 0.047)], 'marble', less(26), axis='z', tint=WHITE, rough=0.55, vary=0)


def pointer(m):
    """Shows how far a valve is open: sits on the wheel's rim, points up."""
    m.plate([(0, 0.200), (0.020, 0.168), (0.012, 0.140), (-0.012, 0.140), (-0.020, 0.168)], 0.05, 'metal', (0, 0, 0), 0.004, tint=BRASS * 1.1, **BRASSY)


def gauges(m):
    board(m, 1.52, 0.80, 1.60, 0.05, WALNUT, 0.06, rgb(92, 60, 44))
    for x in VX:
        dial_face(m, x, 1.60, 0.095, 0.196, -120, 120, 21)
        m.cyl((x, 1.98, 0.07), (x, 2.62, 0.05), 0.022, 0.022, 'metal', 10, tint=COPPER, metal=0.95, rough=0.65)
        m.lathe((x, 1.94, 0.07), [(0.022, 0), (0.038, 0.01), (0.038, 0.05), (0.022, 0.06)], 'metal', 6, tint=BRASS, **BRASSY)
    m.cyl((-0.62, 2.62, 0.06), (0.62, 2.62, 0.06), 0.030, 0.030, 'metal', 12, tint=COPPER, metal=0.95, rough=0.65)


def needle(m):
    """Points up; turns around z."""
    m.plate([(0, 0.158), (0.009, 0.02), (0.012, -0.045), (-0.012, -0.045), (-0.009, 0.02)], 0.008, 'marble', (0, 0, 0.004), 0.001, tint=rgb(188, 28, 26), rough=0.6)
    m.lathe((0, 0, 0), [(0, 0), (0.022, 0), (0.022, 0.010), (0.014, 0.018), (0, 0.020)], 'metal', less(16), axis='z', tint=BRASS, **BRASSY)


# ─────────────────────────────── the safe and its numbers
def safe_box(m):
    m.box((0, 0.05, 0.36), (1.06, 0.10, 0.66), 'timber', 0.012, DARK, grain='x')
    m.box((0, 0.27, 0.36), (1.00, 0.36, 0.62), 'timber', 0.010, WALNUT, grain='x')
    m.box((0, 0.47, 0.36), (1.10, 0.05, 0.70), 'timber', 0.014, WALNUT * 1.2, grain='x')
    for x in (-0.25, 0.25):
        frame(m, x, 0.27, 0.36, 0.22, 0.675, 0.035, 0.02, tint=WALNUT * 1.2, bevel=0.005)
        m.lathe((x, 0.27, 0.67), [(0.010, 0), (0.010, 0.02), (0.024, 0.032), (0.020, 0.046), (0, 0.05)], 'metal', less(16), axis='z', tint=BRASS, **BRASSY)
    # The iron box, open to the front.
    y0, h, w, d, t = 0.495, 0.98, 0.98, 0.58, 0.075
    c = rgb(70, 104, 104)
    k = dict(metal=0.35, rough=0.95)
    for s in (-1, 1):
        m.box((s * (w - t) / 2, y0 + h / 2, 0.06 + d / 2), (t, h, d), 'marble', 0.014, c, **k)
        m.box((0, y0 + h / 2 + s * (h - t) / 2, 0.06 + d / 2), (w - 2 * t + 0.01, t, d), 'marble', 0.014, c, grain='x', **k)
    m.box((0, y0 + h / 2, 0.08), (w - 0.05, h - 0.05, 0.03), 'felt', 0.004, VELVET)
    for s in (-1, 1):
        m.box((s * (w / 2 - t - 0.004), y0 + h / 2, 0.33), (0.008, h - 2 * t, 0.48), 'felt', 0.001, VELVET)
    m.box((0, y0 + t + 0.005, 0.33), (w - 2 * t, 0.010, 0.48), 'felt', 0.002, VELVET)
    m.box((0, y0 + h * 0.52, 0.30), (w - 2 * t, 0.018, 0.40), 'timber', 0.003, WALNUT)
    # What was locked away: letters, and a heart of gold.
    for i in range(5):
        m.box((-0.18 + 0.012 * i, y0 + t + 0.02 + i * 0.012, 0.32), (0.22, 0.010, 0.15), 'plaster', 0.002, PARCH * (0.85 + 0.05 * i), yaw=i * 9 - 16)
    m.plate([(x, y) for x, y in heart(0.20)], 0.05, 'metal', (0.18, y0 + t + 0.13, 0.32), 0.014, tint=BRASS * 1.1, metal=0.95, rough=0.5)
    # A row for the coloured stones above.
    m.box((0, y0 + h + 0.115, 0.42), (0.92, 0.19, 0.07), 'timber', 0.012, WALNUT * 1.1, grain='x')
    frame(m, 0, y0 + h + 0.115, 0.84, 0.13, 0.46, 0.022, 0.02, 'metal', BRASS, 0.004, **BRASSY)


SAFE = dict(hinge=(-0.44, 0.985, 0.655), dial=(0.44, 0.10), handle=(0.44, -0.235), row=(1.59, 0.462))


def safe_door(m):
    """Hinge at x = 0; the door reaches to the right."""
    c = rgb(78, 116, 114)
    k = dict(metal=0.35, rough=0.85)
    m.box((0.44, 0, 0), (0.90, 0.90, 0.09), 'marble', 0.018, c, **k)
    frame(m, 0.44, 0, 0.76, 0.76, 0.05, 0.028, 0.018, 'metal', BRASS, 0.004, **BRASSY)
    for y in (-0.30, 0.30):
        m.cyl((0.0, y - 0.07, 0.03), (0.0, y + 0.07, 0.03), 0.030, 0.030, 'metal', 14, 0.006, tint=STEEL, metal=0.9, rough=0.8)
    m.lathe((0.44, 0.10, 0.044), [(0.225, 0), (0.230, 0.006), (0.225, 0.014), (0.205, 0.0142), (0.19, 0.0144), (0, 0.0145)], 'metal', less(44), axis='z', tint=STEEL * 0.8, metal=0.8, rough=0.9)
    m.plate([(0, -0.018), (0.024, 0.026), (-0.024, 0.026)], 0.016, 'marble', (0.44, 0.10 + 0.215, 0.064), 0.003, tint=rgb(216, 40, 36), rough=0.5)
    rivets(m, [(x, y) for x in (0.05, 0.83) for y in (-0.39, 0.39)], 0.046, 0.016)


def safe_dial(m):
    """Ten numbers; number n is on top after n steps of 36 degrees to the left. Turns around z."""
    m.lathe((0, 0, 0), [(0, 0), (0.190, 0), (0.196, 0.008), (0.190, 0.024), (0.100, 0.030), (0.090, 0.030)], 'marble', less(50), axis='z', tint=rgb(28, 30, 38), rough=0.6, vary=0)
    for i in range(10):
        a = math.radians(i * 36)
        with m.at((math.sin(a) * 0.148, math.cos(a) * 0.148, 0.027), roll=-math.degrees(a)):
            numeral(m, i, 0.070, 0.006, (0, 0, 0), CREAM, 'plaster', bevel=0.0, vary=0)
        for j in range(1, 4):
            b = a + math.radians(j * 9)
            with m.at((math.sin(b) * 0.176, math.cos(b) * 0.176, 0.025), roll=-math.degrees(b)):
                m.box((0, 0, 0), (0.003, 0.014, 0.003), 'plaster', 0.0005, CREAM * 0.7)
    m.lathe((0, 0, 0.028), [(0, 0), (0.088, 0), (0.092, 0.008), (0.084, 0.040), (0.074, 0.048), (0, 0.050)], 'metal', less(30), axis='z', tint=BRASS, **BRASSY)
    for i in range(18):
        a = i * TAU / 18
        m.cyl((math.sin(a) * 0.088, math.cos(a) * 0.088, 0.036), (math.sin(a) * 0.080, math.cos(a) * 0.080, 0.070), 0.006, 0.005, 'metal', 6, 0.001, tint=BRASS, **BRASSY)


def safe_handle(m):
    for i in range(3):
        a = i * TAU / 3
        m.cyl((0, 0, 0.045), (math.sin(a) * 0.105, math.cos(a) * 0.105, 0.045), 0.011, 0.011, 'metal', 10, tint=STEEL, metal=0.9, rough=0.6)
        m.stone((math.sin(a) * 0.108, math.cos(a) * 0.108, 0.045), (0.036, 0.036, 0.036), 'marble', 2, 0, flat=False, tint=rgb(40, 24, 26), rough=0.4)
    m.lathe((0, 0, 0), [(0, 0), (0.05, 0), (0.05, 0.012), (0.024, 0.02), (0.024, 0.058), (0.014, 0.066), (0, 0.067)], 'metal', less(20), axis='z', tint=BRASS, **BRASSY)


def bookcase(m, full=True):
    w, h, d = 1.46, 2.36, 0.34
    for s in (-1, 1):
        m.box((s * (w / 2 - 0.02), h / 2, d / 2), (0.04, h, d), 'timber', 0.006, WALNUT)
        m.box((s * (w / 2 - 0.03), h / 2, d + 0.005), (0.06, h, 0.02), 'timber', 0.006, WALNUT * 1.2)
    m.box((0, h / 2, 0.012), (w - 0.04, h, 0.02), 'timber', 0.0, WALNUT * 0.6)
    m.box((0, h + 0.03, d / 2 + 0.01), (w + 0.10, 0.07, d + 0.06), 'timber', 0.018, WALNUT * 1.1, grain='x')
    m.box((0, 0.06, d / 2 + 0.005), (w, 0.12, d), 'timber', 0.008, WALNUT * 1.1, grain='x')
    ys = [0.12, 0.52, 0.94, 1.40, 1.86] if full else [0.12, 0.50, 0.92, 1.90]
    for y in ys:
        m.box((0, y, d / 2), (w - 0.08, 0.028, d - 0.02), 'timber', 0.005, WALNUT * 1.15, grain='x')
    for i, y in enumerate(ys):
        if not full and i == 2:
            continue
        gap = (ys[i + 1] if i + 1 < len(ys) else h) - y - 0.05
        x = -w / 2 + 0.06
        while x < w / 2 - 0.2:
            l = min(0.25 + m.rng.random() * 0.4, w / 2 - 0.06 - x)
            books(m, x, x + l, y + 0.014, d / 2 + 0.03, min(gap, 0.36))
            x += l + 0.02
            if m.rng.random() < 0.5 and x < w / 2 - 0.28:
                candle(m, x + 0.05, y + 0.014, d / 2 + 0.06, min(0.12, gap - 0.12))
                x += 0.12


def library(m):
    """Books above and below; between them the coloured plates with the numbers."""
    bookcase(m, False)
    m.box((0, 1.40, 0.10), (1.36, 0.94, 0.02), 'felt', 0.003, rgb(44, 40, 52))
    m.box((0, 1.405, 0.15), (1.36, 0.02, 0.10), 'metal', 0.004, BRASS, **BRASSY)


def shield(m):
    """A plate for one colour, painted in the game; the shape goes above, the number below."""
    pts = [(-0.165, 0.20), (0.165, 0.20), (0.175, 0.17), (0.175, -0.06), (0.13, -0.155), (0.0, -0.215), (-0.13, -0.155), (-0.175, -0.06), (-0.175, 0.17)]
    m.plate(pts, 0.026, 'marble', (0, 0, 0.013), 0.008, tint=WHITE, rough=0.6, vary=0)


def numeral(m, n, size, d, at, tint, mat, **k):
    """A number; the one gets a flag and a foot, so that nobody takes it for a line."""
    if n != 1:
        return letters(m, str(n), size, d, at, tint, mat, **k)
    k.pop('bevel', None)
    s = size * 0.72
    for q, w in (([(-0.27, 0.27), (-0.02, 0.5), (0.09, 0.5), (0.09, 0.30), (-0.07, 0.30), (-0.17, 0.20)], 0), ([(-0.07, 0.31), (0.09, 0.31), (0.09, -0.37), (-0.07, -0.37)], 0), ([(-0.26, -0.36), (0.28, -0.36), (0.28, -0.5), (-0.26, -0.5)], 0)):
        m.plate([(x * s, y * s) for x, y in q[::-1]], d, mat, at, 0.0, tint=tint, **k)


def digit(n):
    def make(m):
        numeral(m, n, 0.27, 0.016, (0, 0, 0.008), CREAM, 'marble', bevel=0.003, rough=0.7, vary=0)
    return make


# ─────────────────────────────── the stones and the magic lantern
def tablet(m):
    st = rgb(190, 180, 172)
    m.box((0, 0.07, 0.42), (0.92, 0.14, 0.72), 'plaster', 0.03, st)
    m.box((0, 0.18, 0.42), (0.78, 0.10, 0.60), 'plaster', 0.03, st * 0.95)
    for s in (-1, 1):
        m.lathe((s * 0.24, 0.23, 0.40), [(0, 0), (0.125, 0), (0.125, 0.04), (0.095, 0.07), (0.088, 0.55), (0.12, 0.60), (0.125, 0.66), (0, 0.66)], 'plaster', less(24), tint=st, rough=0.95)
    m.box((0, 0.55, 0.32), (0.44, 0.62, 0.16), 'stonewall', 0.02, st)
    with m.at((0, 1.20, 0.44), pitch=-28):
        m.box((0, 0, -0.07), (1.08, 1.08, 0.14), 'plaster', 0.03, st)
        frame(m, 0, 0, 0.90, 0.90, 0.012, 0.075, 0.05, 'plaster', st * 1.08, 0.014)
        for s in (-1, 1):
            for t in (-1, 1):
                rivets(m, [(s * 0.485, t * 0.485)], 0.036, 0.034)


TILT = dict(tablet=(1.20, 0.44, 28), desk=(1.22, 0.46, 30))


def stone_btn(m):
    m.box((0, 0, 0.02), (0.272, 0.272, 0.07), 'rock', 0.024, rgb(170, 164, 166), rough=0.9)
    ring(m, (0, 0, 0.050), 0.103, 0.114, 0.008, tint=BRASS)


def lantern_screen(m):
    # The canvas between its rollers.
    m.sheet(lambda u, v: ((u - 0.5) * 1.22, 1.24 + v * 0.98, 0.075 + 0.012 * np.sin(v * math.pi)), 8, 8, 'denim', thick=0.006, tint=rgb(250, 240, 220), rough=1.1, vary=0.01)
    for y in (1.23, 2.23):
        m.cyl((-0.68, y, 0.07), (0.68, y, 0.07), 0.030, 0.030, 'timber', 14, tint=MAHOG)
        for s in (-1, 1):
            m.stone((s * 0.70, y, 0.07), (0.085, 0.085, 0.085), 'metal', 2, 0, flat=False, tint=BRASS, **BRASSY)
    for s in (-1, 1):
        m.tube(np.array([(s * 0.5, 2.25, 0.06), (0, 2.52, 0.02)]), 0.006, 'straw', 6, tint=rgb(200, 160, 100))
    m.box((0, 1.08, 0.09), (1.10, 0.10, 0.10), 'timber', 0.012, MAHOG, grain='x')
    # The lantern on its little table, off to the side.
    with m.at((-0.62, 0, 1.02), yaw=148):
        for i in range(3):
            a = i * TAU / 3
            m.cyl((math.sin(a) * 0.22, 0, math.cos(a) * 0.22), (math.sin(a) * 0.05, 0.72, math.cos(a) * 0.05), 0.014, 0.012, 'timber', 9, tint=MAHOG)
        m.lathe((0, 0.71, 0), [(0, 0), (0.17, 0), (0.175, 0.012), (0.17, 0.025), (0, 0.025)], 'timber', less(28), tint=MAHOG)
        m.box((0, 0.86, 0), (0.17, 0.22, 0.26), 'metal', 0.014, rgb(170, 60, 44), metal=0.4, rough=0.8)
        for y in (0.76, 0.96):
            m.box((0, y, 0), (0.185, 0.018, 0.275), 'metal', 0.004, BRASS, **BRASSY)
        m.lathe((0, 0.86, 0.13), [(0.055, 0), (0.055, 0.05), (0.042, 0.055), (0.042, 0.11), (0.05, 0.115), (0.05, 0.13), (0.036, 0.13)], 'metal', less(22), axis='z', tint=BRASS, **BRASSY)
        m.lathe((0, 0.86, 0.245), [(0.038, 0), (0, 0.004)], 'marble', less(20), axis='z', tint=rgb(255, 214, 140), glow=1.0, vary=0)
        m.lathe((0, 0.965, 0), [(0.05, 0), (0.045, 0.10), (0.06, 0.12), (0.06, 0.14), (0, 0.17)], 'metal', less(18), tint=rgb(170, 60, 44), metal=0.4, rough=0.8)


# ─────────────────────────────── the clocks
CLOCK = dict(dial=(0.0, 1.80, 0.262), badge=(0.0, 2.50, 0.27), hatch=(0.0, 2.235, 0.262), keys=(1.385, 0.262), chain=(0.55, 1.18, 0.20), swing=(0.0, 1.20, 0.10))


def clock_dial(m, x, y, z, r, minutes=True):
    ring(m, (x, y, z - 0.012), r, r + 0.03 + r * 0.03, 0.04, sides=52)
    m.lathe((x, y, z), [(r + 0.004, 0), (r * 0.9, 0.0002), (r * 0.5, 0.0004), (0, 0.0005)], 'plaster', less(48), axis='z', tint=CREAM, rough=0.7, vary=0.01)
    for i in range(60 if minutes and not LO else 12):
        k = 60 if minutes and not LO else 12
        five = i % (k // 12) == 0
        q = i // (k // 12)
        a = i * TAU / k
        l = (r * 0.20 if q % 3 == 0 else r * 0.13) if five else r * 0.045
        with m.at((x + math.sin(a) * (r * 0.94 - l / 2), y + math.cos(a) * (r * 0.94 - l / 2), z + 0.002), roll=-math.degrees(a)):
            m.box((0, 0, 0), (r * (0.055 if q % 3 == 0 else 0.032) if five else r * 0.012, l, 0.003), 'plaster', 0.0004, rgb(44, 30, 30))


def clock_case(m):
    t = MAHOG
    # Foot, waist, hood.
    m.box((0, 0.05, 0.21), (0.92, 0.10, 0.44), 'timber', 0.016, t * 0.8, grain='x')
    m.box((0, 0.28, 0.20), (0.84, 0.38, 0.40), 'timber', 0.012, t)
    frame(m, 0, 0.28, 0.56, 0.18, 0.402, 0.05, 0.02, tint=t * 1.2, bevel=0.006)
    m.box((0, 0.49, 0.20), (0.90, 0.05, 0.43), 'timber', 0.014, t * 1.1, grain='x')
    m.box((0, 0.90, 0.04), (0.70, 0.80, 0.03), 'timber', 0.004, t * 0.5)
    for s in (-1, 1):
        m.box((s * 0.33, 0.90, 0.18), (0.06, 0.80, 0.30), 'timber', 0.008, t)
        m.box((s * 0.25, 0.90, 0.322), (0.10, 0.78, 0.03), 'timber', 0.008, t * 1.12)
        m.lathe((s * 0.385, 0.52, 0.31), [(0, 0), (0.034, 0), (0.034, 0.03), (0.022, 0.05), (0.022, 0.70), (0.034, 0.72), (0.034, 0.76), (0, 0.76)], 'timber', less(14), tint=t * 1.2)
    for y in (0.54, 1.26):
        m.box((0, y, 0.322), (0.46, 0.08, 0.03), 'timber', 0.008, t * 1.12, grain='x')
    m.box((0, 1.31, 0.20), (0.92, 0.05, 0.46), 'timber', 0.014, t * 1.1, grain='x')
    m.box((0, 1.84, 0.12), (0.90, 1.02, 0.24), 'timber', 0.012, t)
    for s in (-1, 1):
        m.lathe((s * 0.42, 1.34, 0.27), [(0, 0), (0.036, 0), (0.036, 0.04), (0.024, 0.06), (0.022, 0.88), (0.036, 0.91), (0.036, 0.95), (0, 0.95)], 'timber', less(14), tint=t * 1.25)
        m.lathe((s * 0.42, 2.44, 0.22), [(0, 0), (0.03, 0), (0.05, 0.04), (0.03, 0.09), (0.012, 0.11), (0, 0.16)], 'metal', less(16), tint=BRASS, **BRASSY)
    m.box((0, 2.375, 0.15), (1.0, 0.07, 0.36), 'timber', 0.018, t * 1.1, grain='x')
    a = np.linspace(0, math.pi, 17)
    m.plate([(math.cos(q) * 0.27, 2.41 + math.sin(q) * 0.27) for q in a], 0.20, 'timber', (0, 0, 0.15), 0.014, tint=t)
    ring(m, (0, 2.50, 0.248), 0.115, 0.140, 0.026)
    m.lathe((0, 2.50, 0.252), [(0.118, 0), (0, 0.001)], 'plaster', less(30), axis='z', tint=rgb(48, 38, 60))
    clock_dial(m, 0, 1.80, 0.25, 0.30)
    # The cuckoo's hatch, and the keys for the hands below.
    m.box((0, 2.235, 0.238), (0.20, 0.17, 0.02), 'timber', 0.006, rgb(40, 24, 20))
    frame(m, 0, 2.235, 0.17, 0.14, 0.25, 0.022, 0.02, tint=t * 1.3, bevel=0.004)
    m.box((0, 1.385, 0.246), (0.80, 0.115, 0.016), 'metal', 0.006, rgb(96, 74, 52), metal=0.7, rough=0.9)
    for x, l, w in ((-0.21, 0.052, 0.018), (0.21, 0.084, 0.011)):
        m.plate([(0, l / 2), (w, -l * 0.18), (w * 0.4, -l / 2), (-w * 0.4, -l / 2), (-w, -l * 0.18)], 0.008, 'marble', (x, 1.385, 0.258), 0.0015, tint=rgb(250, 226, 170), rough=0.5)


def hatch(m):
    """Half of the little shutter: hinge at x = 0, 8.5 cm to the right."""
    m.box((0.0425, 0, 0.004), (0.083, 0.138, 0.010), 'timber', 0.003, MAHOG * 1.3)
    m.lathe((0.072, 0, 0.009), [(0.006, 0), (0.006, 0.006), (0, 0.008)], 'metal', 8, axis='z', tint=BRASS, **BRASSY)


def cuckoo(m):
    """Looks along +z; the beam it stands on reaches back."""
    m.box((0, -0.052, -0.10), (0.03, 0.014, 0.26), 'timber', 0.003, WALNUT)
    b = rgb(86, 150, 176)
    m.stone((0, 0, 0), (0.070, 0.072, 0.105), 'skin', 3, 0, flat=False, tint=b, yaw=0, rough=0.8)
    m.stone((0, -0.014, 0.016), (0.056, 0.056, 0.086), 'skin', 3, 0, flat=False, tint=rgb(255, 226, 170), yaw=0, rough=0.8)
    m.stone((0, 0.040, 0.040), (0.056, 0.054, 0.056), 'skin', 3, 0, flat=False, tint=b, yaw=0, rough=0.8)
    m.lathe((0, 0.038, 0.062), [(0.013, 0), (0.008, 0.014), (0, 0.032)], 'skin', 10, axis='z', tint=rgb(244, 160, 40), rough=0.5)
    for s in (-1, 1):
        m.stone((s * 0.017, 0.050, 0.062), (0.011, 0.011, 0.008), 'marble', 2, 0, flat=False, tint=rgb(20, 16, 20), rough=0.2, yaw=0)
        m.plate([(0, 0), (0.05, 0.012), (0.075, -0.004), (0.045, -0.026), (0.01, -0.02)], 0.008, 'skin', (s * 0.036, 0.006, 0.02), 0.002, yaw=90, tint=b * 0.7)
    m.plate([(-0.02, 0), (0.02, 0), (0.028, -0.06), (-0.028, -0.06)], 0.006, 'skin', (0, 0.004, -0.045), 0.002, pitch=78, tint=b * 0.7)


def pendulum(m):
    m.cyl((0, -0.50, 0), (0, 0, 0), 0.006, 0.006, 'metal', 8, 0.001, tint=BRASS, **BRASSY)
    m.lathe((0, -0.52, -0.012), [(0, 0), (0.070, 0), (0.085, 0.012), (0.070, 0.024), (0, 0.028)], 'metal', less(32), axis='z', tint=BRASS * 1.1, metal=0.95, rough=0.5)


def chain(m):
    """Hangs from the origin; pull it to try the time."""
    n = 11
    for i in range(n):
        a = np.linspace(0, TAU, 13)[:-1]
        r = 0.013
        p = np.stack([np.cos(a) * r, -0.02 - i * 0.031 + np.sin(a) * r * 1.6, a * 0], 1)
        if i % 2:
            p = p[:, [2, 1, 0]]
        m.tube(p, 0.0036, 'metal', 6, closed=True, tint=BRASS, **BRASSY)
    m.lathe((0, -0.02 - n * 0.031 - 0.15, 0), [(0, 0), (0.030, 0.02), (0.044, 0.06), (0.036, 0.11), (0.016, 0.15), (0, 0.155)], 'timber', less(20), tint=rgb(140, 92, 58))
    for j in range(6):
        for i in range(9):
            a = (i + 0.5 * (j % 2)) * TAU / 9
            y = -0.02 - n * 0.031 - 0.135 + j * 0.021
            r = 0.043 * math.sin(math.pi * min(0.93, 0.22 + j * 0.13)) ** 0.7
            m.stone((math.sin(a) * r, y, math.cos(a) * r), (0.024, 0.016, 0.016), 'timber', 1, 0, flat=False, tint=rgb(120, 76, 46), yaw=math.degrees(a))


def hand_long(m):
    """One unit from the middle to the tip; points up."""
    m.plate([(0, 1.0), (0.035, 0.80), (0.022, 0.0), (0.035, -0.18), (-0.035, -0.18), (-0.022, 0.0), (-0.035, 0.80)], 0.030, 'marble', (0, 0, 0.015), 0.006, tint=rgb(30, 22, 28), rough=0.5, vary=0)
    m.lathe((0, 0, 0), [(0, 0), (0.07, 0), (0.07, 0.03), (0.04, 0.06), (0, 0.065)], 'metal', less(18), axis='z', tint=BRASS, **BRASSY)


def hand_short(m):
    m.plate([(0, 1.0), (0.10, 0.74), (0.035, 0.62), (0.035, 0.0), (0.05, -0.2), (-0.05, -0.2), (-0.035, 0.0), (-0.035, 0.62), (-0.10, 0.74)], 0.04, 'marble', (0, 0, 0.02), 0.008, tint=rgb(30, 22, 28), rough=0.5, vary=0)


def clocks_board(m):
    board(m, 1.56, 1.34, 1.60, 0.05, WALNUT, 0.06, rgb(58, 48, 62))
    m.plate([(math.cos(q) * 0.40, math.sin(q) * 0.16) for q in np.linspace(0, math.pi, 15)], 0.05, 'timber', (0, 2.27, 0.03), 0.01, tint=WALNUT * 1.15)


def clock_small(m):
    m.lathe((0, 0, 0), [(0, 0), (0.185, 0), (0.200, 0.014), (0.200, 0.05), (0.18, 0.06)], 'timber', less(36), axis='z', tint=MAHOG)
    clock_dial(m, 0, 0, 0.056, 0.165, False)


def badge(m):
    """A dark medallion for a sign."""
    m.lathe((0, 0, 0), [(0, 0), (0.074, 0), (0.078, 0.006), (0.074, 0.014), (0, 0.014)], 'plaster', less(26), axis='z', tint=rgb(48, 38, 60), rough=0.8)
    ring(m, (0, 0, 0.002), 0.070, 0.082, 0.018)


# ─────────────────────────────── the stars
def star_desk(m):
    m.box((0, 0.05, 0.44), (0.80, 0.10, 0.64), 'timber', 0.02, DARK, grain='x')
    m.lathe((0, 0.10, 0.44), [(0, 0), (0.24, 0), (0.24, 0.03), (0.12, 0.10), (0.085, 0.20), (0.10, 0.50), (0.075, 0.66), (0.14, 0.78), (0.20, 0.82), (0, 0.82)], 'timber', less(28), tint=WALNUT)
    for y in (0.30, 0.62):
        m.lathe((0, 0.10 + y, 0.44), [(0.090, 0), (0.112, 0.008), (0.112, 0.024), (0.090, 0.032)], 'metal', less(28), tint=BRASS, **BRASSY)
    with m.at((0, 1.22, 0.46), pitch=-30):
        m.box((0, 0, -0.045), (1.16, 1.16, 0.09), 'timber', 0.018, WALNUT)
        frame(m, 0, 0, 0.98, 0.98, 0.010, 0.07, 0.04, 'metal', BRASS, 0.008, **BRASSY)
        m.box((0, 0, 0.002), (0.98, 0.98, 0.01), 'felt', 0.001, DEEP * 1.7, rough=1.0, vary=0)
        for s in (-1, 1):
            for t in (-1, 1):
                m.stone((s * 0.53, t * 0.53, 0.03), (0.07, 0.07, 0.07), 'metal', 2, 0, flat=False, tint=BRASS, **BRASSY)


def star_seat(m):
    ring(m, (0, 0, 0), 0.052, 0.066, 0.016, sides=24)


def star_chart(m):
    y, r = 1.60, 0.64
    ring(m, (0, y, 0), r, r + 0.10, 0.10, 'timber', WALNUT, 60, rough=0.9, metal=0)
    ring(m, (0, y, 0.03), r - 0.035, r + 0.012, 0.055, sides=60)
    m.lathe((0, y, 0.03), [(r, 0), (r * 0.9, 0.0003), (r * 0.5, 0.0006), (0, 0.001)], 'marble', less(52), axis='z', tint=DEEP * 0.8, rough=0.7, vary=0)
    for q in (0.30, 0.50):
        ring(m, (0, y, 0.030), q * 1.12, q * 1.12 + 0.004, 0.003, sides=52)
    for i in range(24):
        a = i * TAU / 24
        with m.at((math.sin(a) * (r + 0.055), y + math.cos(a) * (r + 0.055), 0.10), roll=-math.degrees(a)):
            m.box((0, 0, 0), (0.010, 0.05 if i % 2 == 0 else 0.026, 0.006), 'metal', 0.002, BRASS, **BRASSY)
    # A telescope that looks at it.
    with m.at((0.74, 0, 0.62), yaw=-30):
        for i in range(3):
            a = i * TAU / 3 + 0.5
            m.cyl((math.sin(a) * 0.20, 0, math.cos(a) * 0.20), (math.sin(a) * 0.03, 0.86, math.cos(a) * 0.03), 0.014, 0.012, 'timber', 9, tint=MAHOG)
        m.lathe((0, 0.85, 0), [(0, 0), (0.04, 0), (0.04, 0.05), (0, 0.06)], 'metal', 14, tint=BRASS, **BRASSY)
        with m.at((0, 0.96, 0), pitch=-24):
            m.lathe((0, 0, -0.30), [(0, 0), (0.024, 0), (0.024, 0.06), (0.032, 0.065), (0.032, 0.24), (0.044, 0.245), (0.044, 0.50), (0.056, 0.505), (0.056, 0.56), (0.046, 0.56), (0.046, 0.52), (0, 0.52)], 'metal', less(20), axis='z', tint=BRASS, **BRASSY)


# ─────────────────────────────── the bells and the music box
def bell_rack(m):
    t = MAHOG
    for s in (-1, 1):
        m.box((s * 0.72, 0.05, 0.36), (0.12, 0.10, 0.56), 'timber', 0.02, t * 0.9, grain='z')
        m.box((s * 0.72, 0.98, 0.36), (0.09, 1.82, 0.09), 'timber', 0.014, t)
        m.lathe((s * 0.72, 1.90, 0.36), [(0, 0), (0.05, 0), (0.058, 0.03), (0.03, 0.07), (0.05, 0.12), (0.03, 0.17), (0, 0.19)], 'timber', less(16), tint=t * 1.2)
        m.plate([(0, 0), (0.22, 0), (0.20, -0.05), (0.06, -0.20), (0, -0.22)], 0.05, 'timber', (s * 0.675, 1.78, 0.36), 0.008, yaw=0 if s < 0 else 180, tint=t * 1.1)
    m.box((0, 1.82, 0.36), (1.62, 0.10, 0.11), 'timber', 0.018, t * 1.1, grain='x')
    m.box((0, 0.92, 0.36), (1.40, 0.05, 0.20), 'timber', 0.012, t * 1.1, grain='x')
    m.box((0, 0.30, 0.36), (1.40, 0.08, 0.06), 'timber', 0.012, t, grain='x')
    for i in range(9):
        x = -0.6 + i * 0.15
        m.lathe((x, 0.34, 0.36), [(0, 0), (0.016, 0), (0.024, 0.12), (0.012, 0.22), (0.026, 0.40), (0.016, 0.55), (0, 0.555)], 'timber', less(10), tint=t * 1.15)
    # The mallet.
    m.cyl((0.16, 0.962, 0.42), (0.52, 0.962, 0.38), 0.009, 0.009, 'timber', 9, tint=OAK)
    m.stone((0.14, 0.968, 0.422), (0.055, 0.055, 0.055), 'felt', 2, 0, flat=False, tint=rgb(220, 60, 60))


def bell(m):
    """Hangs from the origin; painted in the game. Swings around x."""
    m.lathe((0, -0.300, 0), [(0.090, 0.010), (0.112, 0.0), (0.120, 0.006), (0.110, 0.034), (0.088, 0.09), (0.076, 0.15), (0.066, 0.20), (0.040, 0.232), (0, 0.240)], 'marble', less(36), tint=WHITE, rough=0.35, vary=0)
    m.lathe((0, -0.300, 0), [(0.066, 0.18), (0.084, 0.08), (0.092, 0.012)][::-1], 'marble', less(30), tint=WHITE * 0.35, rough=0.6, vary=0)


def bell_top(m):
    """Its clapper and the leather it hangs from: never painted."""
    m.cyl((0, -0.27, 0), (0, -0.10, 0), 0.006, 0.006, 'metal', 7, 0.001, tint=IRON, metal=0.8)
    m.stone((0, -0.295, 0), (0.042, 0.050, 0.042), 'metal', 2, 0, flat=False, tint=BRASS, **BRASSY)
    m.cyl((0, -0.068, 0), (0, 0.02, 0), 0.012, 0.012, 'leather', 8, tint=rgb(90, 54, 38))
    m.lathe((0, -0.075, 0), [(0.022, 0), (0.026, 0.008), (0.014, 0.022), (0, 0.026)], 'metal', less(14), tint=BRASS, **BRASSY)


BOX = dict(lamps=(0.815, 0.852), dancers=(0.0, 0.965, 0.62), crank=(0.375, 0.86, 0.64))


def music_box(m):
    with m.at((0, 0, 0.62)):
        m.lathe((0, 0, 0), [(0, 0), (0.26, 0), (0.27, 0.02), (0.12, 0.06), (0.055, 0.12), (0.075, 0.34), (0.05, 0.52), (0.10, 0.64), (0, 0.645)], 'timber', less(26), tint=MAHOG)
        m.lathe((0, 0.64, 0), [(0, 0), (0.46, 0), (0.475, 0.015), (0.475, 0.030), (0.46, 0.042), (0, 0.042)], 'timber', less(48), tint=MAHOG * 1.15)
        ring(m, (0, 0.684, 0), 0.40, 0.415, 0.004, axis='y', sides=48)
        # The box, its lid open with a mirror.
        c = rgb(92, 28, 46)
        m.box((0, 0.815, 0), (0.68, 0.24, 0.42), 'timber', 0.016, c, grain='x', rough=0.7)
        for y in (0.705, 0.925):
            m.box((0, y, 0), (0.71, 0.026, 0.45), 'metal', 0.006, BRASS, **BRASSY)
        for s in (-1, 1):
            for t in (-1, 1):
                m.lathe((s * 0.31, 0.682, t * 0.18), [(0, 0), (0.026, 0), (0.032, 0.012), (0.02, 0.024)], 'metal', less(14), tint=BRASS, **BRASSY)
        m.box((0, 0.942, 0), (0.62, 0.014, 0.36), 'felt', 0.002, rgb(60, 18, 36))
        with m.at((0, 0.935, -0.215), pitch=-18):
            m.box((0, 0.20, -0.012), (0.68, 0.40, 0.03), 'timber', 0.012, c, grain='x', rough=0.7)
            frame(m, 0, 0.20, 0.54, 0.27, 0.008, 0.03, 0.014, 'metal', BRASS, 0.004, **BRASSY)
            m.box((0, 0.20, 0.004), (0.54, 0.27, 0.006), 'metal', 0.001, rgb(210, 216, 226), metal=1.0, rough=0.16, vary=0)
        m.lathe((0, 0.948, 0), [(0.13, 0), (0.13, 0.010), (0.12, 0.016), (0, 0.016)], 'metal', less(36), tint=BRASS, **BRASSY)
        m.lathe((0.342, 0.86, 0.02), [(0.03, 0), (0.03, 0.008), (0.012, 0.012), (0.012, 0.03)], 'metal', less(14), axis='x', tint=BRASS, **BRASSY)


def dancers(m):
    """Two who never let go of each other. They stand on y = 0."""
    skin, hair = rgb(246, 200, 166), rgb(70, 42, 34)
    # She: a long red dress.
    m.lathe((0.026, 0, 0), [(0.052, 0), (0.054, 0.006), (0.036, 0.05), (0.018, 0.098), (0.020, 0.112), (0.021, 0.128), (0.009, 0.140), (0.007, 0.150)], 'skin', less(26), tint=rgb(206, 44, 62), rough=0.6)
    m.stone((0.022, 0.167, 0), (0.034, 0.038, 0.034), 'skin', 3, 0, flat=False, tint=skin, yaw=0)
    m.stone((0.030, 0.172, 0), (0.038, 0.040, 0.040), 'skin', 3, 0, flat=False, tint=hair, yaw=0)
    m.stone((0.046, 0.180, 0), (0.020, 0.020, 0.020), 'skin', 2, 0, flat=False, tint=hair, yaw=0)
    # He: a dark suit.
    for z in (-0.011, 0.011):
        m.cyl((-0.028, 0, z), (-0.026, 0.084, z * 0.8), 0.009, 0.011, 'skin', 10, 0.002, tint=rgb(34, 42, 72))
    m.lathe((-0.026, 0.078, 0), [(0.018, 0), (0.021, 0.006), (0.022, 0.03), (0.027, 0.066), (0.014, 0.080), (0.008, 0.090)], 'skin', less(20), tint=rgb(34, 42, 72), rough=0.7)
    m.stone((-0.022, 0.186, 0), (0.035, 0.040, 0.035), 'skin', 3, 0, flat=False, tint=skin, yaw=0)
    m.stone((-0.028, 0.194, 0), (0.038, 0.036, 0.038), 'skin', 3, 0, flat=False, tint=rgb(44, 30, 28), yaw=0)
    for p, c in ((((-0.036, 0.142, 0.024), (-0.010, 0.128, 0.040), (0.030, 0.112, 0.020)), rgb(34, 42, 72)), (((0.026, 0.132, -0.018), (0.012, 0.146, -0.040), (-0.018, 0.158, -0.026)), skin)):
        m.tube(curve(p, 8), 0.0062, 'skin', 7, tint=c)
    m.tube(curve([(-0.034, 0.142, -0.026), (-0.022, 0.150, -0.056), (0.0, 0.166, -0.076)], 8), 0.0062, 'skin', 7, tint=rgb(34, 42, 72))
    m.tube(curve([(0.026, 0.132, -0.020), (0.020, 0.146, -0.052), (0.0, 0.166, -0.076)], 8), 0.0055, 'skin', 7, tint=skin)


def crank(m):
    """Turns around x."""
    m.cyl((0, 0, 0), (0.03, 0, 0), 0.008, 0.008, 'metal', 9, 0.001, tint=BRASS, **BRASSY)
    m.cyl((0.03, 0, 0), (0.03, 0.075, 0), 0.007, 0.007, 'metal', 9, 0.001, tint=BRASS, **BRASSY)
    m.lathe((0.03, 0.075, 0), [(0, -0.006), (0.010, -0.006), (0.016, 0.012), (0.016, 0.046), (0.010, 0.060), (0, 0.062)], 'marble', less(14), axis='x', tint=CREAM, rough=0.5)


# ─────────────────────────────── signs
def mark_heart(m):
    m.plate([(x, y) for x, y in heart(1.0)], 0.10, 'marble', (0, 0, 0.05), 0.03, tint=CREAM, rough=0.6, vary=0)


def poly(m, pts, **k):
    m.plate(pts, 0.10, 'marble', (0, 0, 0.05), 0.022, tint=CREAM, rough=0.6, vary=0, **k)


def star_pts(n, a, b, turn=0.0):
    return [(math.sin(i * math.pi / n + turn) * (a if i % 2 == 0 else b), math.cos(i * math.pi / n + turn) * (a if i % 2 == 0 else b)) for i in range(2 * n)]


def mark_star(m):
    poly(m, star_pts(5, 0.54, 0.25))


def mark_clover(m):
    for i in range(4):
        a = math.radians(45 + i * 90)
        with m.at((math.sin(a) * 0.045, math.cos(a) * 0.045 + 0.04, 0), roll=-math.degrees(a)):
            m.plate([(x, y + 0.225) for x, y in heart(0.48, 26)], 0.10, 'marble', (0, 0, 0.05), 0.022, tint=CREAM, rough=0.6, vary=0)
    m.tube(curve([(0, 0, 0.05), (0.03, -0.25, 0.05), (0.11, -0.47, 0.05)], 10), 0.036, 'marble', 8, tint=CREAM, rough=0.6, vary=0)


def mark_drop(m):
    poly(m, [(0, 0.54)] + [(math.cos(q) * 0.32, -0.17 + math.sin(q) * 0.32) for q in np.linspace(math.pi * 0.86, math.pi * 2.14, 30)])


def mark_ring(m):
    m.lathe((0, 0, 0), [(0.24, 0), (0.45, 0), (0.47, 0.03), (0.47, 0.07), (0.45, 0.10), (0.26, 0.10), (0.24, 0.08), (0.24, 0)], 'marble', less(40), axis='z', tint=CREAM, rough=0.6, vary=0)


def mark_gem(m):
    poly(m, [(0, 0.52), (0.36, 0.0), (0, -0.52), (-0.36, 0.0)])


GOLDEN = dict(tint=rgb(255, 216, 140), metal=0.55, rough=0.6, vary=0)


def cut(m, pts, z=0.0, d=0.12, b=0.022, **k):
    m.plate(pts, d, 'metal', (0, 0, z + d / 2), b, **{**GOLDEN, **k})


def pipe(m, pts, r, n=16, closed=False):
    p = np.array([(x, y, 0.06) for x, y in pts], F)
    m.tube(p if closed or len(pts) < 3 or n == 0 else curve(p, n), r, 'metal', 8, closed=closed, **GOLDEN)


def dot(m, x, y, r, z=0.10, tint=rgb(60, 34, 40)):
    m.lathe((x, y, z), [(r, 0), (r * 0.8, 0.025), (0, 0.03)], 'marble', less(14), axis='z', tint=tint, rough=0.5, vary=0)


def round_(cx, cy, r, a0=0.0, a1=360.0, n=26, ry=None):
    a = np.radians(np.linspace(a0, a1, n, endpoint=abs(a1 - a0) < 359))
    return [(cx + math.cos(q) * r, cy + math.sin(q) * (ry or r)) for q in a]


def g_sun(m):
    cut(m, star_pts(10, 0.50, 0.29), 0, 0.08)
    m.lathe((0, 0, 0.06), [(0.255, 0), (0.25, 0.04), (0.18, 0.08), (0, 0.10)], 'metal', less(34), axis='z', **GOLDEN)


def g_moon(m):
    out = round_(0, 0, 0.47, 52, 308, 30)
    q = round_(0.235, 0, 0.375, 278, 82, 22)
    cut(m, out + q)


def g_key(m):
    pipe(m, round_(0, 0.27, 0.165, n=26), 0.050, closed=True)
    pipe(m, [(0, 0.10), (0, -0.48)], 0.048)
    for y, l in ((-0.42, 0.20), (-0.25, 0.15)):
        m.box((l / 2 + 0.02, y, 0.06), (l, 0.082, 0.09), 'metal', 0.015, **GOLDEN)


def g_crown(m):
    cut(m, [(-0.44, -0.34), (0.44, -0.34), (0.48, 0.26), (0.22, -0.02), (0, 0.38), (-0.22, -0.02), (-0.48, 0.26)])
    m.box((0, -0.32, 0.07), (0.94, 0.13, 0.15), 'metal', 0.03, **GOLDEN)
    for x, y in ((-0.48, 0.30), (0, 0.42), (0.48, 0.30)):
        m.stone((x, y, 0.06), (0.13, 0.13, 0.13), 'metal', 2, 0, flat=False, **GOLDEN)
    for x in (-0.24, 0, 0.24):
        dot(m, x, -0.32, 0.036, 0.14, rgb(190, 30, 50))


def g_anchor(m):
    pipe(m, round_(0, 0.38, 0.085, n=18), 0.038, closed=True)
    pipe(m, [(0, 0.30), (0, -0.44)], 0.048)
    pipe(m, [(-0.21, 0.18), (0.21, 0.18)], 0.042)
    pipe(m, round_(0, -0.06, 0.38, 188, 352, 13), 0.048, 18)
    for s in (-1, 1):
        cut(m, [(s * 0.46, 0.06), (s * 0.24, -0.06), (s * 0.45, -0.20)], 0.0, 0.12)


def g_cat(m):
    face = round_(0, -0.08, 0.40, -210, 30, 28, 0.34)
    cut(m, [(-0.36, 0.44), (-0.40, 0.02)] + face[1:-1] + [(0.40, 0.02), (0.36, 0.44), (0.15, 0.24), (-0.15, 0.24)])
    for s in (-1, 1):
        dot(m, s * 0.155, -0.02, 0.055, 0.115)
        for y, t in ((-0.17, 6), (-0.24, -8)):
            m.box((s * 0.33, y, 0.128), (0.22, 0.018, 0.016), 'marble', 0.003, rgb(60, 34, 40), roll=s * t)
    cut(m, [(0, -0.19), (0.05, -0.12), (-0.05, -0.12)], 0.10, 0.04, 0.006, tint=rgb(190, 60, 70), metal=0)


def g_fish(m):
    t = np.linspace(0, math.pi, 15)
    up = [(0.46 - 0.68 * (1 - math.cos(q)) / 2, 0.26 * math.sin(q) ** 0.8) for q in t]
    dn = [(x, -y) for x, y in up[::-1]]
    cut(m, up[:-1] + [(-0.20, 0.035), (-0.48, 0.27), (-0.40, 0.0), (-0.48, -0.27), (-0.20, -0.035)] + dn[1:-1])
    dot(m, 0.27, 0.06, 0.045, 0.115)
    pipe(m, [(0.12, 0.17), (0.07, 0.0), (0.12, -0.17)], 0.016, 8)


def g_bell(m):
    q = [(0.0, 0.40), (0.10, 0.37), (0.20, 0.27), (0.245, 0.10), (0.27, -0.10), (0.33, -0.22), (0.43, -0.30), (0.43, -0.36)]
    cut(m, [(-x, y) for x, y in q[::-1][:-1]] + q)
    m.stone((0, -0.41, 0.06), (0.17, 0.17, 0.15), 'metal', 2, 0, flat=False, **GOLDEN)
    m.stone((0, 0.44, 0.06), (0.12, 0.12, 0.12), 'metal', 2, 0, flat=False, **GOLDEN)


def g_tree(m):
    cut(m, [(0, 0.52), (0.20, 0.24), (0.11, 0.24), (0.30, -0.02), (0.18, -0.02), (0.40, -0.31), (0.07, -0.31), (0.07, -0.50), (-0.07, -0.50), (-0.07, -0.31), (-0.40, -0.31), (-0.18, -0.02), (-0.30, -0.02), (-0.11, 0.24), (-0.20, 0.24)])


def g_umbrella(m):
    top = round_(0, 0.0, 0.48, 0, 180, 25, 0.42)
    low = []
    for i in range(4):
        low += round_(-0.36 + i * 0.24, 0.0, 0.12, 180, 0, 7)[1 if i else 0:]
    cut(m, top + low[1:-1])
    pipe(m, [(0, 0.05), (0, -0.36)], 0.036)
    pipe(m, [(0, -0.36), (0.02, -0.46), (0.10, -0.49), (0.17, -0.43), (0.17, -0.36)], 0.036, 12)
    pipe(m, [(0, 0.40), (0, 0.50)], 0.030)


def g_mushroom(m):
    cut(m, [(-0.15, 0.02), (-0.17, -0.42), (-0.10, -0.47), (0.10, -0.47), (0.17, -0.42), (0.15, 0.02)], 0, 0.09)
    cut(m, round_(0, -0.02, 0.48, 0, 180, 25, 0.46) + [(-0.40, -0.10), (0.40, -0.10)])
    for x, y, r in ((-0.22, 0.12, 0.062), (0.05, 0.25, 0.075), (0.25, 0.08, 0.055)):
        dot(m, x, y, r, 0.115, rgb(200, 50, 50))


def g_boat(m):
    cut(m, [(-0.48, -0.16), (0.48, -0.16), (0.32, -0.42), (-0.30, -0.42)])
    pipe(m, [(0, -0.16), (0, 0.50)], 0.030)
    cut(m, [(0.05, 0.46), (0.40, -0.09), (0.05, -0.09)], 0, 0.09)
    cut(m, [(-0.05, 0.34), (-0.05, -0.09), (-0.32, -0.09)], 0, 0.09)


GLYPHS = [g_sun, g_moon, g_key, g_crown, g_anchor, g_cat, g_fish, g_bell, g_tree, g_umbrella, g_mushroom, g_boat]
MARKS = [mark_heart, mark_star, mark_clover, mark_drop, mark_ring, mark_gem]


# ─────────────────────────────── what stands where no secret is
def d_bench(m):
    """The clockmaker's bench."""
    for x in (-0.62, 0.62):
        for z in (0.12, 0.56):
            m.box((x, 0.40, z), (0.09, 0.80, 0.09), 'timber', 0.01, OAK * 0.8)
    m.box((0, 0.24, 0.34), (1.24, 0.05, 0.44), 'timber', 0.01, OAK * 0.7, grain='x')
    m.box((0, 0.84, 0.36), (1.46, 0.08, 0.64), 'timber', 0.014, OAK * 0.9, grain='x')
    m.box((0, 1.52, 0.03), (1.40, 0.90, 0.04), 'timber', 0.008, OAK * 0.75, grain='x')
    r = m.rng.random
    for i, (x, y) in enumerate(((-0.55, 1.72), (-0.40, 1.70), (-0.27, 1.74), (-0.13, 1.71))):
        m.cyl((x, y - 0.22, 0.075), (x, y - 0.06, 0.075), 0.008, 0.010, 'metal', 8, tint=STEEL, metal=0.9, rough=0.7)
        m.lathe((x, y - 0.06, 0.075), [(0, 0), (0.016, 0), (0.020, 0.03), (0.016, 0.10), (0, 0.11)], 'timber', less(12), tint=(rgb(176, 46, 40), rgb(56, 90, 130), rgb(190, 140, 50), rgb(70, 110, 70))[i])
    for x, y, q, t in ((0.18, 1.66, 0.17, BRASS), (0.46, 1.50, 0.13, COPPER), (0.52, 1.78, 0.10, STEEL), (-0.45, 1.27, 0.12, BRASS)):
        with m.at((x, y, 0.055)):
            gear(m, q, int(q * 110), 0.022, t, 4)
    for x, z, q, t in ((0.30, 0.46, 0.07, BRASS), (0.44, 0.38, 0.05, COPPER), (-0.05, 0.52, 0.045, STEEL)):
        with m.at((x, 0.883, z), pitch=-90):
            gear(m, q, 12, 0.014, t, 3)
    # An opened clock being mended.
    with m.at((-0.32, 0.88, 0.32), yaw=16):
        m.box((0, 0.02, 0), (0.34, 0.04, 0.18), 'timber', 0.01, MAHOG)
        m.lathe((0, 0.18, -0.03), [(0, 0), (0.13, 0), (0.15, 0.02), (0.15, 0.08), (0.13, 0.09)], 'timber', less(30), axis='z', tint=MAHOG)
        with m.at((0.02, 0.19, 0.05)):
            gear(m, 0.08, 16, 0.014, BRASS, 4)
        with m.at((-0.055, 0.125, 0.052)):
            gear(m, 0.045, 11, 0.014, COPPER, 3)
    candle(m, 0.60, 0.88, 0.20, 0.15, 0.028)
    m.box((0.10, 0.886, 0.30), (0.26, 0.006, 0.19), 'plaster', 0.001, PARCH, yaw=-12)
    for i in range(4):
        m.lathe((-0.42 + i * 0.11, 0.265, 0.36), [(0, 0), (0.042, 0), (0.044, 0.01), (0.044, 0.10 + r() * 0.05), (0.026, 0.17)], 'marble', less(16), tint=(rgb(96, 140, 128), rgb(190, 120, 50), rgb(120, 60, 60), rgb(200, 180, 130))[i], rough=0.35)
    m.box((0.36, 0.36, 0.34), (0.38, 0.19, 0.30), 'timber', 0.01, MAHOG * 0.9, grain='x')


def d_globe(m):
    """A globe one could travel around."""
    with m.at((0, 0, 0.55)):
        for i in range(3):
            a = i * TAU / 3 + math.pi
            m.tube(curve([(math.sin(a) * 0.30, 0.02, math.cos(a) * 0.30), (math.sin(a) * 0.20, 0.10, math.cos(a) * 0.20), (math.sin(a) * 0.05, 0.22, math.cos(a) * 0.05), (0, 0.42, 0)], 14), 0.028, 'timber', 10, tint=MAHOG)
        m.lathe((0, 0.30, 0), [(0, 0), (0.05, 0), (0.06, 0.05), (0.03, 0.12), (0.03, 0.26), (0, 0.26)], 'timber', less(18), tint=MAHOG)
        a = np.linspace(-math.pi * 0.5, math.pi * 0.5, 30)
        m.tube(np.stack([np.cos(a) * 0.42, 0.98 + np.sin(a) * 0.42, a * 0], 1), 0.013, 'metal', 8, tint=BRASS, **BRASSY)
        ring(m, (0, 0.97, 0), 0.41, 0.47, 0.022, 'timber', MAHOG * 1.1, 48, axis='y', rough=0.9, metal=0)
        for i in range(4):
            t = math.radians(45 + i * 90)
            m.cyl((math.sin(t) * 0.44, 0.97, math.cos(t) * 0.44), (math.sin(t) * 0.09, 0.44, math.cos(t) * 0.09), 0.012, 0.012, 'timber', 8, tint=MAHOG)
        v, f = ico(3 if LO else 5)
        n = v.copy()
        land = np.zeros(len(v), F)
        rng = np.random.default_rng(12)
        for _ in range(26):
            d = rng.normal(size=3) * rng.choice([1.6, 2.6, 4.2])
            land += np.sin(v @ d + rng.random() * 6.28) / (0.6 + np.linalg.norm(d) * 0.5)
        k = np.clip((land - 0.35) * 5, 0, 1)[:, None]
        ice = np.clip((np.abs(v[:, 1]) - 0.88) * 14, 0, 1)[:, None]
        t = rgb(66, 128, 170) * (1 - k) + (rgb(206, 178, 110) * (0.8 + 0.3 * np.clip(land[:, None], 0, 1))) * k
        t = t * (1 - ice) + rgb(246, 246, 246) * ice
        r = rot(0, 0, -23)
        m.put((v * (0.375 + 0.004 * k)) @ r.T + [0, 0.98, 0], f, 'skin', t, n=n @ r.T, rough=0.55, vary=0)


def d_armchair(m):
    """A place to think, with tea."""
    with m.at((-0.14, 0, 0.52), yaw=10):
        c = rgb(150, 74, 48)
        for x in (-0.33, 0.33):
            for z in (-0.28, 0.30):
                leg(m, x, z, 0.16, 0.034, DARK)
        k = dict(rough=0.7)
        m.box((0, 0.26, 0.0), (0.80, 0.22, 0.76), 'leather', 0.05, c, **k)
        m.box((0, 0.42, 0.04), (0.54, 0.16, 0.62), 'leather', 0.065, c * 1.12, **k)
        m.box((0, 0.76, -0.30), (0.74, 0.86, 0.20), 'leather', 0.085, c, pitch=-10, **k)
        for s in (-1, 1):
            m.box((s * 0.37, 0.48, 0.02), (0.17, 0.42, 0.74), 'leather', 0.07, c, **k)
            m.box((s * 0.33, 0.90, -0.24), (0.13, 0.46, 0.26), 'leather', 0.055, c, pitch=-10, **k)
        for i in range(3):
            for j in range(3):
                m.stone(((i - 1) * 0.18 + (j % 2) * 0.09 - 0.045, 0.66 + j * 0.17, -0.185 - j * 0.032), (0.026, 0.026, 0.02), 'leather', 1, 0, flat=False, tint=c * 0.6)
        m.box((0.05, 0.60, -0.10), (0.34, 0.30, 0.12), 'knit', 0.055, rgb(196, 52, 60), pitch=-22, yaw=8)
    with m.at((0.56, 0, 0.56)):
        m.lathe((0, 0, 0), [(0, 0), (0.13, 0), (0.135, 0.015), (0.03, 0.05), (0.022, 0.30), (0.03, 0.52), (0, 0.52)], 'timber', less(18), tint=MAHOG)
        m.lathe((0, 0.51, 0), [(0, 0), (0.20, 0), (0.207, 0.012), (0.20, 0.024), (0, 0.024)], 'timber', less(30), tint=MAHOG * 1.1)
        for x, z in ((-0.07, 0.04), (0.08, -0.03)):
            m.lathe((x, 0.536, z), [(0, 0), (0.05, 0.002), (0.056, 0.008), (0.03, 0.008)], 'marble', less(20), tint=WHITE, rough=0.4)
            m.lathe((x, 0.542, z), [(0, 0), (0.022, 0), (0.034, 0.03), (0.036, 0.046), (0.032, 0.046), (0.028, 0.036), (0, 0.034)], 'marble', less(20), tint=rgb(120, 160, 190), rough=0.4)


def d_chest(m):
    """An old sea chest with a trunk of rolled maps beside it."""
    with m.at((-0.12, 0, 0.36), yaw=4):
        t = rgb(150, 98, 62)
        w, d = 0.96, 0.54
        for i in range(3):
            y = 0.07 + 0.135 * (i + 0.5)
            m.box((0, y, d / 2), (w, 0.13, 0.03), 'timber', 0.006, t, grain='x', vary=0.14)
            for s in (-1, 1):
                m.box((s * w / 2, y, 0), (0.03, 0.13, d), 'timber', 0.006, t, grain='z', vary=0.14)
        m.box((0, 0.27, -d / 2), (w, 0.40, 0.03), 'timber', 0.006, t)
        m.sheet(lambda u, v: ((u - 0.5) * (w + 0.03), 0.48 + np.sin(v * math.pi) * 0.20, np.cos(v * math.pi) * (d / 2 + 0.02)), 8, 14, 'timber', double=True, thick=0.03, tint=t * 1.05)
        for x in (-0.36, 0.0, 0.36):
            m.sheet(lambda u, v, x=x: (x + (u - 0.5) * 0.07, 0.48 + np.sin(v * math.pi) * 0.222, np.cos(v * math.pi) * (d / 2 + 0.04)), 1, 14, 'metal', double=True, thick=0.008, tint=IRON * 1.3, metal=0.85, rough=1.1)
            m.box((x, 0.26, d / 2 + 0.018), (0.07, 0.42, 0.010), 'metal', 0.002, IRON * 1.3, metal=0.85, rough=1.1)
        m.box((0, 0.44, d / 2 + 0.035), (0.13, 0.15, 0.03), 'metal', 0.01, BRASS, **BRASSY)
        for s in (-1, 1):
            p = round_(0, 0, 0.055, 180, 360, 9)
            m.tube(np.array([(s * (w / 2 + 0.03), 0.30 + y, x) for x, y in p]), 0.009, 'metal', 7, tint=IRON * 1.3, metal=0.85, rough=1.1)
    with m.at((0.60, 0, 0.36)):
        m.lathe((0, 0, 0), [(0, 0), (0.12, 0), (0.14, 0.28), (0.145, 0.30), (0.13, 0.30), (0.115, 0.03), (0, 0.03)], 'wicker', less(24), tint=rgb(206, 164, 108))
        for i in range(6):
            a = i * 1.05
            x, z = math.sin(a) * 0.055, math.cos(a) * 0.055
            m.cyl((x * 0.7, 0.03, z * 0.7), (x * 1.9, 0.62 + 0.07 * (i % 3), z * 1.6), 0.022, 0.022, 'plaster', 10, 0.002, tint=PARCH * (0.8 + 0.05 * i))


def d_telescope(m):
    with m.at((0, 0, 0.60), yaw=28):
        for i in range(3):
            a = i * TAU / 3
            m.cyl((math.sin(a) * 0.36, 0, math.cos(a) * 0.36), (math.sin(a) * 0.05, 1.10, math.cos(a) * 0.05), 0.024, 0.020, 'timber', 10, tint=MAHOG)
            m.lathe((math.sin(a) * 0.36, 0, math.cos(a) * 0.36), [(0, 0), (0.03, 0), (0.03, 0.05), (0.024, 0.06)], 'metal', less(12), tint=BRASS, **BRASSY)
        ring(m, (0, 0.52, 0), 0.17, 0.20, 0.02, axis='y')
        m.lathe((0, 1.08, 0), [(0, 0), (0.06, 0), (0.07, 0.03), (0.05, 0.10), (0, 0.12)], 'metal', less(20), tint=BRASS, **BRASSY)
        with m.at((0, 1.28, 0), pitch=-34):
            m.lathe((0, 0, -0.62), [(0, 0), (0.035, 0), (0.035, 0.08), (0.05, 0.09), (0.05, 0.42), (0.072, 0.43), (0.072, 0.98), (0.092, 0.99), (0.092, 1.10), (0.078, 1.10), (0.078, 1.02), (0, 1.02)], 'metal', less(28), axis='z', tint=BRASS, metal=0.95, rough=0.55)
            for z in (-0.20, 0.10, 0.34):
                m.lathe((0, 0, z), [(0.072, 0), (0.084, 0.006), (0.084, 0.034), (0.072, 0.04)], 'metal', less(28), axis='z', tint=COPPER, metal=0.95, rough=0.6)
            m.lathe((0, 0.10, -0.32), [(0, 0), (0.012, 0), (0.012, 0.22), (0.018, 0.22), (0.018, 0.27), (0, 0.27)], 'metal', less(12), axis='z', tint=BRASS, **BRASSY)


def gear_of(r, teeth, tint, spokes=6, **k):
    return lambda m: gear(m, r, teeth, 0.06, tint, spokes, **k)


def hoop(m):
    """A thin brass ring, one unit in radius; faces +z."""
    a = np.linspace(0, TAU, 81)[:-1]
    m.tube(np.stack([np.cos(a), np.sin(a), a * 0], 1), 0.012, 'metal', 6, closed=True, tint=BRASS, **BRASSY)


MODELS = dict(
    room_a=shell(-1), room_b=shell(1), middle=middle, gate=gate, leaf=leaf, balcony=balcony, socket=socket, gem=gem, orb=orb, lever=lever, lever_arm=lever_arm,
    maze_table=maze_table, maze_frame=maze_frame, arrow=arrow, bar=bar, boiler=boiler, wheel=wheel, pointer=pointer, gauges=gauges, needle=needle,
    safe=safe_box, safe_door=safe_door, safe_dial=safe_dial, safe_handle=safe_handle, library=library, shield=shield, tablet=tablet, stone=stone_btn, lantern=lantern_screen,
    clock=clock_case, hatch=hatch, cuckoo=cuckoo, pendulum=pendulum, chain=chain, hand_long=hand_long, hand_short=hand_short, clocks=clocks_board, clock_small=clock_small, badge=badge,
    star_desk=star_desk, star_seat=star_seat, star_chart=star_chart, bells=bell_rack, bell=bell, bell_top=bell_top, music=music_box, dancers=dancers, crank=crank,
    d_bench=d_bench, d_globe=d_globe, d_armchair=d_armchair, d_chest=d_chest, d_telescope=d_telescope, d_shelf=bookcase,
    gear_l=gear_of(0.50, 26, BRASS), gear_m=gear_of(0.32, 17, COPPER, 5), gear_s=gear_of(0.19, 10, STEEL, 4), hoop=hoop,
    **{f'digit_{i}': digit(i) for i in range(10)}, **{f'mark_{i}': f for i, f in enumerate(MARKS)}, **{f'glyph_{i}': f for i, f in enumerate(GLYPHS)},
)

if __name__ == '__main__':
    only = [a[5:].split(',') for a in sys.argv if a.startswith('only=')]
    names = only[0] if only else list(MODELS)
    ms = {}
    for i, n in enumerate(MODELS):
        if n in names:
            ms[n] = Model(61 + i)
            MODELS[n](ms[n])
    big = {'room_a', 'room_b', 'middle', 'balcony'}
    flat = {n for n in ms if n[:5] in ('digit', 'mark_', 'glyph') or n in ('gem', 'orb', 'hoop', 'bar', 'needle', 'pointer', 'shield', 'wheel', 'bell')}
    stand = {'maze_table', 'boiler', 'safe', 'tablet', 'lantern', 'clock', 'star_desk', 'star_chart', 'bells', 'music', 'library'}
    pack(
        OUT / ('escape.bin' if not only else 'escape_part.bin'),
        build(ms, {n: 0.7 if n in big else 0.03 if n in flat else 0.45 if n in stand or n[:2] == 'd_' else 0.12 for n in ms}, {n: 0.0 if n in stand or n[:2] == 'd_' else None for n in ms}),
        dict(SAFE=SAFE, CLOCK=CLOCK, BOX=BOX, TILT=TILT, VX=VX, VY=VY, MZ=MZ, room=(X0, X1, Z0, Z1, H), door=(DW, DH)),
    )
