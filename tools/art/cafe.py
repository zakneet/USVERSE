"""The blue café: white walls and blue doors above the clouds, as in Sidi Bou Saïd."""
import math

from kit import *  # noqa: F401,F403
from parts import *  # noqa: F401,F403

# Lime wash lies in soft lumps like snow; blue paint hides the wood, so it sits on a plain pale layer.
LIME, PAINT = 'snow', 'skin'
WHITE = rgb(250, 246, 237)
BLUE = rgb(24, 98, 196)
SKY = rgb(72, 150, 222)
OCHRE = rgb(222, 184, 124)
NAIL = rgb(26, 28, 34)
BRASS = rgb(226, 176, 92)
FLOOR = 0.16
# Kept in step with CAFE_DECK in src/features/world/island/map.ts.
X0, X1, Z0, Z1 = -4.9, 3.9, -1.3, 4.3


def block(m, x0, x1, z0, z1, h, holes=((), (), (), ())):
    """Four plastered walls with a flat roof and its rim. Holes: front, right, back, left."""
    cx, cz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
    for yaw, half, reach, hs in ((0, w / 2, d / 2, holes[0]), (90, d / 2, w / 2, holes[1]), (180, w / 2, d / 2, holes[2]), (-90, d / 2, w / 2, holes[3])):
        with m.at((cx, 0, cz), yaw=yaw):
            m.wall(-half, half, -0.3, h, reach - 0.17, 0.34, LIME, hs, 0.34, tint=WHITE, rough=1.1)
    m.slab((cx, h - 0.06, cz), (w - 0.3, 0.12, d - 0.3), LIME, (4, 1, 4), tint=WHITE * 0.96)
    for s in (-1, 1):
        m.box((cx, h + 0.13, cz + s * (d / 2 - 0.09)), (w + 0.05, 0.30, 0.22), LIME, 0.05, WHITE, rough=1.1)
        m.box((cx + s * (w / 2 - 0.09), h + 0.13, cz), (0.22, 0.30, d - 0.32), LIME, 0.05, WHITE, rough=1.1)
        for t in (-1, 1):
            for i in range(3):
                m.box((cx + s * (w / 2 - 0.1), h + 0.33 + i * 0.09, cz + t * (d / 2 - 0.1)), (0.26 - i * 0.075, 0.1, 0.26 - i * 0.075), LIME, 0.02, WHITE)


def surround(m, x, y, w, h, z, side=0.17, dark=True):
    """Ochre stone up the sides, a black and white arch on top."""
    r = w / 2
    for s in (-1, 1):
        for i in range(5):
            hh = (h - r) / 5
            m.box((x + s * (r + side / 2), y + hh * (i + 0.5), z), (side, hh - 0.012, 0.11), 'plaster', 0.012, OCHRE * (0.86 + m.rng.random() * 0.2))
        m.box((x + s * (r + side / 2), y + h - r, z + 0.012), (side + 0.07, 0.07, 0.15), 'plaster', 0.014, OCHRE)
    n = 15
    for i in range(n):
        a0, a1 = math.pi * i / n + 0.008, math.pi * (i + 1) / n - 0.008
        pts = [(math.cos(a) * q, math.sin(a) * q) for a, q in ((a0, r), (a0, r + side), ((a0 + a1) / 2, (r + side) * 1.004), (a1, r + side), (a1, r))]
        m.plate([(x + p[0], y + h - r + p[1]) for p in pts], 0.11, LIME, (0, 0, z), 0.01, tint=rgb(52, 54, 62) if i % 2 and dark else WHITE * 0.98)


def nail(m, x, y, z, r=0.0125):
    m.lathe((x, y, z), [(r, 0), (r * 0.8, r * 0.5), (0, r * 0.78)], 'metal', 4 if LO else 6, axis='z', tint=NAIL, metal=0.5, rough=1.1)


def blue_door(m, x, y, w, h, z):
    """Two leaves under an arch, with patterns of black nails."""
    r = w / 2
    n = 6 if LO else 12
    for s in (-1, 1):
        arc = [(math.sin(t) * (r - 0.008), h - r + math.cos(t) * (r - 0.008)) for t in np.linspace(0.02, math.pi / 2, n)]
        leaf = [(0.006, 0.0), (r - 0.008, 0.0)] + arc[::-1]
        leaf = [(p[0], p[1]) for p in leaf]
        pts = [(x + s * p[0], y + p[1]) for p in leaf]
        m.plate(pts if s > 0 else pts[::-1], 0.07, PAINT, (0, 0, z), 0.006, tint=BLUE, rough=0.75, vary=0.05)
        k = 2 if LO else 1
        f = z + 0.036
        # Along the border.
        rows = [(0.055, 0.045 + i * 0.085) for i in range(0, int((h - 0.16) / 0.085), k)]
        rows += [(r - 0.06, 0.045 + i * 0.085) for i in range(0, int((h - r - 0.05) / 0.085) + 1, k)]
        rows += [(math.sin(t) * (r - 0.065), h - r + math.cos(t) * (r - 0.065)) for t in np.linspace(0.12, 1.5, 11)[::k]]
        rows += [(q, yy) for yy in (0.045, 0.86, 0.95) for q in np.linspace(0.13, r - 0.13, 5)[::k]]
        # A diamond below, a star with its crescent above.
        rows += [(r / 2 + a * 0.19 * (1 - t), 0.45 + b * 0.27 * t) for a in (-1, 1) for b in (-1, 1) for t in np.linspace(0, 1, 6)[::k]]
        rows += [(r / 2 + math.cos(t) * 0.05, 0.45 + math.sin(t) * 0.05) for t in np.linspace(0, TAU, 9)[:-1][::k]]
        rows += [(r / 2 + math.cos(t) * 0.17, 1.36 + math.sin(t) * 0.17) for t in np.linspace(0.75, 5.55, 14)[::k]]
        rows += [(r / 2 + 0.035 + math.cos(t) * 0.125, 1.36 + math.sin(t) * 0.125) for t in np.linspace(1.0, 5.3, 10)[::k]]
        rows += [(r / 2 + 0.06 + math.cos(t) * q, 1.36 + math.sin(t) * q) for j, t in enumerate(np.linspace(0, TAU, 11)[:-1]) for q in ((0.055,) if j % 2 else (0.025,))]
        for a, b in rows:
            nail(m, x + s * a, y + b, f)
        # A ring and its plate.
        ax, ay = x + s * 0.13, y + 1.08
        m.lathe((ax, ay, f), [(0.045, 0), (0.045, 0.006), (0.02, 0.012), (0.012, 0.03), (0, 0.032)], 'metal', less(16), axis='z', tint=NAIL, metal=0.6)
        t = np.linspace(0, TAU, 21)
        m.tube(np.stack([ax + np.sin(t) * 0.05, ay - 0.05 + np.cos(t) * 0.05, t * 0 + f + 0.03], 1), 0.007, 'metal', 6, tint=NAIL, metal=0.7)
    m.box((x, y + h * 0.42, z + 0.04), (0.035, h * 0.84, 0.03), PAINT, 0.006, BLUE * 0.92, rough=0.75)


def lattice(m, x, y, w, h, z, deep=0.42):
    """The bulging window: a box of blue lattice one can look out of unseen."""
    front = z + deep
    m.quad([(x - w / 2, y, z + 0.01), (x + w / 2, y, z + 0.01), (x + w / 2, y + h, z + 0.01), (x - w / 2, y + h, z + 0.01)], 'marble', tint=rgb(92, 84, 78), rough=0.35, glow=0.5, vary=0)
    for yy, t, o in ((y - 0.05, 0.1, 0.05), (y + h * 0.36, 0.05, 0.0), (y + h + 0.03, 0.09, 0.07)):
        m.box((x, yy, z + (deep + o) / 2), (w + 2 * o, t, deep + o), PAINT, 0.012, BLUE, rough=0.75)
    m.plate([(-w / 2 + 0.05, 0), (w / 2 - 0.05, 0), (w * 0.2, 0.16), (0.1, 0.34), (-0.1, 0.34), (-w * 0.2, 0.16)][::1], 0.05, PAINT, (x, y - 0.40, z + 0.05), 0.01, tint=BLUE, rough=0.75, roll=180)
    for s in (-1, 1):
        m.box((x + s * (w / 2 - 0.03), y + h / 2, front - 0.03), (0.06, h, 0.06), PAINT, 0.008, BLUE, rough=0.75)
    # Crossed bars in front and on the sides.
    nx, ny, bar = (5, 6, 0.016) if LO else (9, 11, 0.013)
    for lo, hi in ((0.0, 0.34), (0.38, 1.0)):
        y0, y1 = y + h * lo, y + h * hi
        for i in range(1, nx):
            m.box((x - w / 2 + w * i / nx, (y0 + y1) / 2, front - 0.03), (bar, y1 - y0, bar), PAINT, 0.003, SKY, rough=0.8)
        for i in range(1, 4):
            for s in (-1, 1):
                m.box((x + s * (w / 2 - 0.03), (y0 + y1) / 2, z + deep * i / 4), (bar, y1 - y0, bar), PAINT, 0.003, SKY, rough=0.8)
    for j in range(1, ny):
        yy = y + h * j / ny
        m.box((x, yy, front - 0.022), (w - 0.1, bar, bar), PAINT, 0.003, SKY, rough=0.8)
        for s in (-1, 1):
            m.box((x + s * (w / 2 - 0.022), yy, z + deep / 2), (bar, bar, deep - 0.08), PAINT, 0.003, SKY, rough=0.8)
    # A little crest.
    k = 5
    for i in range(k):
        m.plate([(-0.07, 0), (0.07, 0), (0.05, 0.07), (0, 0.12), (-0.05, 0.07)], 0.02, PAINT, (x - w / 2 + w * (i + 0.5) / k, y + h + 0.075, front + 0.03), 0.004, tint=BLUE, rough=0.75)


def small_window(m, x, y, w, h, z):
    """An arched opening with a blue iron grille."""
    with m.at((x, y, z)):
        m.quad([(-w / 2, 0, -0.14), (w / 2, 0, -0.14), (w / 2, h, -0.14), (-w / 2, h, -0.14)], 'marble', tint=rgb(92, 84, 78), rough=0.35, glow=0.5, vary=0)
        for i in range(1, 4):
            q = -w / 2 + w * i / 4
            m.cyl((q, 0, -0.03), (q, h - (0.02 if i == 2 else w * 0.13), -0.03), 0.01, mat=PAINT, sides=6, tint=BLUE)
        for j in range(1, 4):
            m.cyl((-w / 2, h * 0.24 * j, -0.03), (w / 2, h * 0.24 * j, -0.03), 0.01, mat=PAINT, sides=6, tint=BLUE)
        m.box((0, -0.03, 0.05), (w + 0.2, 0.07, 0.24), 'plaster', 0.012, OCHRE)


def blue_chair(m):
    """Painted wood and woven straw."""
    for x in (-0.19, 0.19):
        m.cyl((x, 0, 0.18), (x, 0.44, 0.18), 0.018, 0.02, PAINT, 8, tint=BLUE, rough=0.8)
        m.cyl((x, 0, -0.2), (x * 0.96, 0.95, -0.26), 0.018, 0.017, PAINT, 8, tint=BLUE, rough=0.8)
        m.lathe((x * 0.96, 0.95, -0.26), [(0.016, 0), (0.024, 0.02), (0.018, 0.045), (0, 0.055)], PAINT, less(10), tint=BLUE)
        for y in (0.15, 0.28):
            m.cyl((x, y, 0.18), (x, y, -0.21), 0.011, mat=PAINT, sides=6, tint=BLUE)
    for y, z in ((0.2, 0.18), (0.2, -0.21)):
        m.cyl((-0.19, y, z), (0.19, y, z), 0.011, mat=PAINT, sides=6, tint=BLUE)
    m.sheet(lambda u, v: ((u - 0.5) * 0.42, 0.455 - 0.02 * np.sin(u * math.pi) * np.sin(v * math.pi), (v - 0.5) * 0.4 - 0.01), 5, 5, 'straw', thick=0.03, tint=rgb(236, 206, 150))
    for s in (-1, 1):
        m.cyl((-0.2, 0.445, s * 0.19 - 0.01), (0.2, 0.445, s * 0.19 - 0.01), 0.019, mat=PAINT, sides=8, tint=BLUE)
        m.cyl((s * 0.2, 0.445, -0.2), (s * 0.2, 0.445, 0.18), 0.019, mat=PAINT, sides=8, tint=BLUE)
    for y in (0.62, 0.74, 0.86):
        z = -0.2 - (y / 0.95) * 0.06
        m.sheet(lambda u, v, y=y, z=z: ((u - 0.5) * 0.36, y + (v - 0.5) * 0.065, z - 0.02 * np.sin(u * math.pi)), 6, 1, PAINT, thick=0.014, tint=SKY if y == 0.74 else BLUE)


def round_table(m, r, h, tint=BLUE):
    m.lathe((0, h - 0.045, 0), [(0, 0), (r * 0.9, 0), (r * 0.98, 0.01), (r, 0.024), (r * 0.985, 0.04), (r * 0.97, 0.045), (0, 0.045)], PAINT, 48, tint=tint, rough=0.7, vary=0.04)
    for q, c in ((0.945, WHITE), (0.885, rgb(240, 196, 84))):
        m.lathe((0, h, 0), [(r * q, 0), (r * q, 0.0009), (r * (q - 0.018), 0.0009), (r * (q - 0.018), 0)], LIME, less(56), tint=c, vary=0)
    m.lathe((0, 0, 0), [(0, 0.0), (0.05, 0.10), (0.075, 0.2), (0.045, 0.32), (0.04, 0.44), (0.07, h - 0.12), (0.16, h - 0.05), (0, h - 0.045)], PAINT, less(14), tint=tint, rough=0.8)
    for i in range(4):
        a = i / 4 * TAU + math.pi / 4
        d = np.array([math.cos(a), 0, math.sin(a)])
        m.tube(curve([d * 0.03 + [0, 0.24, 0], d * 0.16 + [0, 0.17, 0], d * 0.27 + [0, 0.05, 0], d * 0.34 + [0, 0.015, 0]], 10), 0.022, PAINT, 7, tint=tint, rough=0.8)


def tea(m, r=0.15, glasses=((-0.05, 0.05), (0.06, 0.045))):
    """A brass tray, a small blue teapot and mint tea with pine nuts."""
    m.lathe((0, 0, 0), [(0, 0.004), (r * 0.88, 0.004), (r, 0.018), (r * 1.02, 0.018), (r * 0.9, 0.0), (0, 0.0)][::-1], 'metal', 32, tint=BRASS, metal=0.95, rough=0.7)
    with m.at((0.0, 0.006, -0.045), yaw=28):
        m.lathe((0, 0, 0), [(0, 0), (0.038, 0), (0.054, 0.022), (0.052, 0.05), (0.03, 0.078), (0.033, 0.082), (0.02, 0.098), (0.006, 0.104), (0.011, 0.114), (0, 0.122)], 'marble', less(20), tint=BLUE, rough=0.6)
        m.tube(curve([(0.045, 0.03, 0), (0.08, 0.045, 0), (0.088, 0.075, 0)], 8), 0.0075, 'marble', 7, tint=BLUE, rough=0.6)
        m.tube(curve([(-0.046, 0.062, 0), (-0.09, 0.07, 0), (-0.088, 0.03, 0), (-0.05, 0.02, 0)], 12), 0.0055, 'marble', 6, tint=BLUE, rough=0.6)
    for x, z in glasses:
        m.lathe((x, 0.006, z), [(0, 0.001), (0.017, 0.001), (0.0195, 0.02), (0.0185, 0.03), (0.023, 0.058), (0.0215, 0.058), (0.02, 0.046), (0, 0.046)], 'marble', less(16), tint=rgb(196, 122, 40), rough=0.3)
        for i in range(4):
            a = i * 2.2
            m.stone((x + math.cos(a) * 0.009, 0.0535, z + math.sin(a) * 0.009), (0.006, 0.004, 0.009), 'skin', 1, 0.0, flat=False, tint=rgb(250, 226, 178), yaw=a * 57)


def birdcage(m):
    """Blue and white wire, hanging from its ring."""
    n = 10 if LO else 18
    for y, r in ((0.0, 0.17), (0.02, 0.18), (0.2, 0.16), (0.36, 0.16)):
        t = np.linspace(0, TAU, n * 2 + 1)
        m.tube(np.stack([np.sin(t) * r, t * 0 + y, np.cos(t) * r], 1), 0.0055, 'metal', 5, tint=BLUE, metal=0.2)
    m.lathe((0, -0.02, 0), [(0, 0), (0.16, 0), (0.178, 0.02), (0, 0.02)], PAINT, less(24), tint=WHITE)
    for i in range(n):
        a = i / n * TAU
        d = np.array([math.sin(a), 0, math.cos(a)])
        m.tube(np.array([d * 0.17, d * 0.16 + [0, 0.2, 0], d * 0.16 + [0, 0.36, 0], d * 0.135 + [0, 0.45, 0], d * 0.075 + [0, 0.52, 0], [0, 0.55, 0]]), 0.0028, 'metal', 4, tint=WHITE, metal=0.2)
    m.lathe((0, 0.545, 0), [(0, 0), (0.02, 0.0), (0.026, 0.02), (0.012, 0.04), (0.012, 0.055), (0, 0.06)], PAINT, less(12), tint=BLUE)
    m.cyl((-0.13, 0.17, 0), (0.13, 0.17, 0), 0.006, mat='timber', sides=6, tint=OAK)


def carpet(m, x0, z0, nx, nz, s, y):
    """Glazed tiles: four corners of a star on each."""
    a, b, c = rgb(34, 96, 176), rgb(244, 240, 230), rgb(240, 190, 84)
    for i in range(nx):
        for j in range(nz):
            p = [(x0 + (i + u) * s, y, z0 + (j + v) * s) for u, v in ((0, 0), (0, 1), (1, 1), (1, 0))]
            q = (x0 + (i + 0.5) * s, y, z0 + (j + 0.5) * s)
            edge = i in (0, nx - 1) or j in (0, nz - 1)
            for k in range(4):
                t = c if edge and (i + j) % 2 and k % 2 else (a if (k + i + j) % 2 else b)
                m.put(np.array([p[k], p[(k + 1) % 4], q], np.float32), np.array([[0, 1, 2]]), 'tiles', t, uv=np.array([[v[0], v[2]] for v in (p[k], p[(k + 1) % 4], q)], np.float32), n=np.tile(np.array([0, 1, 0], np.float32), (3, 1)), rough=0.75, vary=0.05)


def cafe(m):
    Y = FLOOR
    # ── the terrace
    m.slab(((X0 + X1) / 2, Y - 0.32, (Z0 + Z1) / 2), (X1 - X0, 0.64, Z1 - Z0), LIME, (16, 1, 11), tint=WHITE * 0.92)
    s = 0.4
    nx, nz = round((X1 - X0 - 0.5) / s), round((Z1 - Z0 - 0.3) / s)
    for i in range(nx):
        for j in range(nz):
            c = rgb(214, 132, 96) if (i + j) % 2 else rgb(226, 152, 112)
            m.quad([(X0 + 0.25 + (i + u) * s, Y + 0.003, Z0 + 0.05 + (j + v) * s) for u, v in ((0, 0), (0, 1), (1, 1), (1, 0))], 'tiles', tint=c * (0.92 + m.rng.random() * 0.14), rough=1.0)
    carpet(m, -1.2, 0.75, 13, 10, 0.25, Y + 0.007)

    # ── the house: a long room, a taller one with its dome
    H = 3.1
    dx, dw, dh = -1.45, 1.36, 2.4
    block(m, -3.0, 3.0, -3.95, Z0, H, holes=(((dx, Y, dw, dh, True), (1.35, 1.62, 1.0, 1.12, False)), (), ((-1.6, 1.3, 0.6, 0.95, True),), ((0.2, 1.35, 0.6, 0.95, True),)))
    blue_door(m, dx, Y, dw, dh, Z0 - 0.2)
    surround(m, dx, Y, dw, dh, Z0 + 0.035)
    m.box((dx, Y + 0.03, Z0 + 0.2), (dw + 0.5, 0.1, 0.42), 'plaster', 0.02, OCHRE)
    lattice(m, 1.35, 1.62, 1.12, 1.16, Z0 - 0.02)
    with m.at((0, 0, (Z0 - 3.95) / 2), yaw=180):
        small_window(m, -1.6, 1.3, 0.6, 0.95, (Z0 + 3.95) / 2)
    with m.at((0, 0, (Z0 - 3.95) / 2), yaw=-90):
        small_window(m, 0.2, 1.35, 0.6, 0.95, 3.0)
    tx, tz, th = 3.45, -3.2, 4.35
    block(m, tx - 1.15, tx + 1.15, tz - 1.15, tz + 1.15, th, holes=(((0.35, 3.05, 0.5, 0.8, True),), ((0, 1.5, 0.55, 0.9, True),), ((0, 2.8, 0.5, 0.8, True),), ()))
    with m.at((tx, 0, tz)):
        small_window(m, 0.35, 3.05, 0.5, 0.8, 1.15)
        with m.at(yaw=90):
            small_window(m, 0, 1.5, 0.55, 0.9, 1.15)
        with m.at(yaw=180):
            small_window(m, 0, 2.8, 0.5, 0.8, 1.15)
        m.lathe((0, th, 0), [(0.92, 0), (0.92, 0.16), (0.86, 0.2)] + [(math.cos(t) * 0.86, 0.2 + math.sin(t) * 0.84) for t in np.linspace(0.08, math.pi / 2 - 0.05, 12)] + [(0, 1.045)], LIME, less(36), tint=WHITE, rough=1.1)
        m.lathe((0, th + 1.03, 0), [(0, 0), (0.05, 0), (0.035, 0.04), (0.07, 0.1), (0.035, 0.16), (0.045, 0.2), (0.02, 0.26), (0, 0.36)], 'metal', less(12), tint=BRASS, metal=0.9)
    # Steps up to the roof, a flower pot on some.
    n = 12
    for i in range(n):
        h = (H + 0.02) * (i + 1) / n
        m.slab((1.95 - i * 0.3, h / 2 - 0.15, -4.33), (0.31, h + 0.3, 0.76), LIME, (1, 4, 2), tint=WHITE)
        m.box((1.95 - i * 0.3, h + 0.012, -4.34), (0.33, 0.035, 0.8), 'tiles', 0.004, SKY if i % 2 else BLUE, rough=0.9)
        if i % 3 == 1:
            pot(m, 1.95 - i * 0.3, -4.56, 0.11, 0.2, h + 0.03, ('rose', 'poppy', 'lavender', 'daisy')[i // 3 % 4], 0.42, tint=SKY if i % 2 else rgb(214, 128, 92), count=8)

    # ── the way in: a white arch with bougainvillea
    gx, gw = -4.0, 1.56
    with m.at((0, 0, Z0 + 0.35)):
        m.wall(-5.35, -2.95, -0.3, 2.85, 0, 0.34, LIME, ((gx, Y - 0.02, gw, 2.3, True),), 0.3, tint=WHITE, rough=1.1)
        for side in (1, -1):
            with m.at(yaw=0 if side > 0 else 180):
                surround(m, gx * side, Y, gw, 2.3, 0.17, 0.13)
        for i in range(4):
            m.box((-4.15, 2.88 + i * 0.13, 0), (2.4 - i * 0.55, 0.14, 0.38 - i * 0.03), LIME, 0.03, WHITE)
    m.box((gx, Y - 0.04, Z0 + 0.1), (gw + 0.1, 0.1, 0.9), 'plaster', 0.02, OCHRE)
    m.box((gx, Y - 0.14, Z0 - 0.45), (gw + 0.3, 0.12, 0.45), 'plaster', 0.03, OCHRE * 0.94)

    # ── the low wall over the clouds: pillars, blue balusters
    def rail(a, b, k):
        a, b = np.array(a, float), np.array(b, float)
        L = np.linalg.norm(b - a)
        yaw = math.degrees(math.atan2(-(b - a)[1], (b - a)[0]))
        for i in range(k + 1):
            p = a + (b - a) * i / k
            m.box((p[0], Y + 0.5, p[1]), (0.3, 1.0, 0.3), LIME, 0.03, WHITE, rough=1.1)
            m.box((p[0], Y + 1.02, p[1]), (0.36, 0.07, 0.36), LIME, 0.02, WHITE)
            if i % 2 == 0:
                pot(m, p[0], p[1], 0.13, 0.2, Y + 1.05, ('rose', 'poppy', 'lavender')[(i // 2 + k) % 3], 0.42, tint=rgb(214, 128, 92) if i % 4 else SKY, count=9)
        for i in range(k):
            p, q = a + (b - a) * i / k, a + (b - a) * (i + 1) / k
            c, w = (p + q) / 2, L / k - 0.3
            with m.at((c[0], Y, c[1]), yaw=yaw):
                m.box((0, 0.18, 0), (w, 0.36, 0.2), LIME, 0.02, WHITE, rough=1.1)
                m.box((0, 0.86, 0), (w, 0.06, 0.12), PAINT, 0.012, BLUE, rough=0.75)
                m.box((0, 0.4, 0), (w, 0.045, 0.08), PAINT, 0.008, BLUE, rough=0.75)
                c2 = max(3, round(w / 0.15))
                for j in range(c2):
                    m.lathe((-w / 2 + w * (j + 0.5) / c2, 0.42, 0), [(0.014, 0), (0.024, 0.05), (0.013, 0.12), (0.03, 0.21), (0.013, 0.3), (0.024, 0.37), (0.014, 0.41)], PAINT, 5 if LO else 7, tint=SKY, rough=0.8)

    rail((X0 + 0.15, Z1 - 0.15), (X1 - 0.15, Z1 - 0.15), 6)
    rail((X0 + 0.15, 0.7), (X0 + 0.15, Z1 - 0.15), 3)
    rail((X1 - 0.15, 1.1), (X1 - 0.15, Z1 - 0.15), 2)

    # ── a masonry bench with mats and cushions
    bx, bw = 1.55, 2.7
    m.box((bx, Y + 0.18, Z0 + 0.36), (bw, 0.36, 0.72), LIME, 0.04, WHITE, rough=1.1)
    m.sheet(lambda u, v: (bx + (u - 0.5) * (bw - 0.06), Y + 0.385 + 0.004 * np.sin(u * 60), Z0 + 0.03 + v * 0.7), 16, 3, 'straw', thick=0.03, tint=rgb(232, 206, 152))
    for i, c in enumerate((BLUE, rgb(196, 62, 58), SKY, rgb(236, 226, 206))):
        with m.at((bx - bw / 2 + 0.36 + i * 0.66, Y + 0.57, Z0 + 0.17), pitch=-18, yaw=(i % 2 - 0.5) * 10):
            m.sheet(lambda u, v: ((u - 0.5) * 0.44, (v - 0.5) * 0.36, 0.07 * (np.sin(u * math.pi) * np.sin(v * math.pi)) ** 0.45), 8, 8, 'denim', tint=c, rough=1.0, vary=0.02)
            m.sheet(lambda u, v: ((0.5 - u) * 0.44, (v - 0.5) * 0.36, -0.05 * (np.sin(u * math.pi) * np.sin(v * math.pi)) ** 0.45), 6, 6, 'denim', tint=c, rough=1.0, vary=0.02)

    # ── the card table with its two chairs, a small one for tea
    with m.at((0.4, Y, 2.0)):
        round_table(m, 0.62, 0.72)
        # Far left for one player, near right for the other: never under the cards.
        with m.at((-0.31, 0.7235, 0.37)):
            tea(m)
        for s in (-1, 1):
            with m.at((s * 1.0, 0, 0), yaw=-90 * s):
                blue_chair(m)
    with m.at((-3.1, Y, 2.95)):
        round_table(m, 0.4, 0.68, SKY)
        with m.at((0.02, 0.6815, 0.02), yaw=40):
            tea(m, 0.17)
        for s in (-1, 1):
            with m.at((s * 0.78, 0, 0), yaw=-90 * s):
                blue_chair(m)

    # ── birdcage, lanterns, lights, plants
    with m.at((-2.5, 2.5, Z0 + 0.42)):
        m.tube(curve([(0, 0.27, -0.42), (0, 0.3, -0.2), (0, 0.24, 0.0), (0, 0.12, 0.0)], 12), 0.011, 'metal', 6, tint=NAIL, metal=0.7)
        with m.at((0, -0.5, 0)):
            birdcage(m)
    lamp(m, -0.4, 2.15, Z0)
    lamp(m, -5.1, 2.0, Z0 + 0.52)
    posts = [np.array([X0 + 0.15, Y + 1.0, Z1 - 0.15]), np.array([X1 - 0.15, Y + 1.0, Z1 - 0.15])]
    tops = []
    for p in posts:
        m.cyl(p, p + [0, 1.85, 0], 0.03, 0.026, PAINT, 9, tint=BLUE)
        m.lathe(p + [0, 1.85, 0], [(0.03, 0), (0.045, 0.02), (0.045, 0.05), (0, 0.09)], PAINT, less(10), tint=WHITE)
        tops.append(p + [0, 1.8, 0])
    for a, b in ((tops[0], (-2.9, 3.0, Z0)), (tops[1], (2.9, 3.0, Z0)), (tops[0], (1.35, 3.0, Z0)), (tops[1], (-1.45, 3.0, Z0)), (tops[0], tops[1])):
        bulbs(m, a, b, 0.42, 0.4)
    # Bougainvillea over the corner of the house and the arch; jasmine by the door.
    ivy(m, 1.95, 3.0, 0.5, 3.1, Z0 + 0.03, 34, ('bougainvillea',), 0.8, 0.0, grow=lambda u, v: 0.35 + 0.65 * (v * 0.6 + u * 0.4))
    ivy(m, -5.3, -4.9, 0.1, 2.6, Z0 + 0.53, 14, ('bougainvillea',), 0.75, 0.0, grow=lambda u, v: 0.95)
    for i in range(30):
        u = m.rng.random()
        m.card('bougainvillea', (-5.3 + u * 2.3, 2.85 + math.sin(u * math.pi) * 0.36 + (m.rng.random() - 0.5) * 0.2, Z0 + 0.35 + (m.rng.random() - 0.5) * 0.5), ((m.rng.random() - 0.5) * 1.0, -0.8, (m.rng.random() - 0.5)), ((m.rng.random() - 0.5) * 0.6, 0.5, 1 if m.rng.random() > 0.4 else -1), 0.6 + m.rng.random() * 0.3, sway=0.2, season=0.0, shade=0.85 + 0.15 * m.rng.random(), bend=0.5)
    with m.at((0, 0, -2.6), yaw=180):
        ivy(m, -4.55, -3.4, 0.1, 3.6, 1.76, 22, ('bougainvillea',), 0.85, 0.0, grow=lambda u, v: 0.4 + 0.6 * (1 - v))
    ivy(m, -0.72, -0.5, 0.2, 1.7, Z0 + 0.02, 7, ('daisy', 'ivy'), 0.5, 0.2, grow=lambda u, v: 0.9)
    pot(m, -2.5, Z0 + 0.42, 0.26, 0.42, Y, 'bush', 0.8, tint=SKY, count=16)
    pot(m, 3.35, 0.35, 0.3, 0.46, Y, 'olive', 0.95, tint=rgb(214, 128, 92), count=18)
    pot(m, 3.3, 3.45, 0.24, 0.36, Y, 'rose', 0.6, tint=BLUE, count=14)
    # Its name on a glazed plate by the arch.
    m.box((-5.12, 1.55, Z0 + 0.53), (0.34, 0.24, 0.02), 'tiles', 0.004, BLUE, rough=0.8)
    letters(m, 'CAFÉ', 0.095, 0.004, (-5.12, 1.55, Z0 + 0.545), WHITE, 'tiles', bevel=0.0005)
    # The terrace is swept in winter: a trace of glow tells the snow to stay away.
    r0, t0 = m.stack[-1]
    for q in m.parts:
        x, y, z = (((q['v'] - t0) @ r0) / (r0[:, 0] ** 2).sum()).T
        q['glow'][(x > X0 + 0.24) & (x < X1 - 0.24) & (z > Z0 - 0.05) & (z < Z1 - 0.24) & (y < Y + 1.03) & (q['glow'] == 0)] = 2 / 255
    return m
