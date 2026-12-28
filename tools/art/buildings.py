"""
The houses of the island.

    blender -b --factory-startup -P tools/art/buildings.py -- [name ...]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import *  # noqa: E402,F403


def pizzeria(m):
    W, D, H, R, O = 4.3, 2.8, 3.05, 5.15, 0.6
    wallc = rgb(238, 214, 182)
    m.slab((0, 0.06, 0), (W * 2 + 0.5, 0.42, D * 2 + 0.5), 'stonewall', (18, 2, 12), tint=wallc * 0.86)
    holes = [(-1.95, 0.27, 1.3, 2.32, True), (1.75, 1.12, 2.7, 1.52, False), (-3.5, 1.25, 0.72, 1.08, False)]
    m.wall(-W, W, 0.2, H, D - 0.18, 0.36, 'stonewall', holes, 0.28, tint=wallc)
    with m.at(yaw=180):
        m.wall(-W, W, 0.2, H, D - 0.18, 0.36, 'stonewall', [(1.6, 1.3, 0.8, 1.0, False)], 0.4, tint=wallc)
        window(m, 1.6, 1.3, 0.8, 1.0, D - 0.12, rgb(104, 128, 92))
    for s in (-1, 1):
        with m.at(yaw=90 * s):
            m.wall(-D, D, 0.2, H, W - 0.18, 0.36, 'stonewall', [(0.2 * s, 1.2, 0.95, 1.2, False)], 0.35, tint=wallc)
            window(m, 0.2 * s, 1.2, 0.95, 1.2, W - 0.12, rgb(104, 128, 92), flowers=('rose', 'bush'))
            gable(m, D, H, R, W, 0.36, 'stonewall', wallc)
            # A round window under the ridge.
            m.lathe((0, H + 0.95, W + 0.02), [(0.30, -0.05), (0.42, -0.05), (0.44, 0.0), (0.42, 0.05), (0.30, 0.05), (0.29, -0.05)], 'plaster', 24, axis='z', tint=STONE)
            m.lathe((0, H + 0.95, W + 0.02), [(0.30, 0), (0, 0)], 'marble', 24, axis='z', tint=rgb(92, 84, 78), rough=0.35, glow=0.5, vary=0)
            m.box((0, H + 0.95, W + 0.04), (0.035, 0.6, 0.04), 'timber', 0.004, OAK)
            m.box((0, H + 0.95, W + 0.04), (0.6, 0.035, 0.04), 'timber', 0.004, OAK)
    for sx in (-1, 1):
        for sz in (-1, 1):
            quoins(m, sx * W, sz * D, 0.27, H + 0.05, sx, sz)

    gable_roof(m, -W - O, W + O, D, H, R, O, 'tile', 0.215, 0.36)
    k = (R - H) / D
    ey, ez = H - k * O + 0.10, D + O

    # Chimney of the wood oven.
    m.slab((3.0, 5.0, -1.15), (0.95, 3.0, 0.8), 'brick', (3, 10, 3), tint=rgb(236, 208, 188))
    m.box((3.0, 6.52, -1.15), (1.18, 0.12, 1.02), 'plaster', 0.02, STONE)
    m.box((3.0, 6.64, -1.15), (1.04, 0.12, 0.88), 'brick', 0.012, rgb(236, 208, 188))
    for x in (2.78, 3.22):
        m.lathe((x, 6.68, -1.15), [(0.15, 0), (0.17, 0.02), (0.14, 0.06), (0.125, 0.4), (0.15, 0.44), (0.15, 0.5), (0.115, 0.5), (0.10, 0.1)], 'plaster', 14, tint=TERRACOTTA[1])

    # Door with its arch, step and lanterns.
    door(m, -1.95, 0.27, 1.26, 2.29, D - 0.2, rgb(150, 74, 58))
    arch(m, -1.95, 0.27 + 2.32 - 0.65, 1.3, D + 0.01, 0.12)
    for s in (-1, 1):
        for i in range(5):
            m.box((-1.95 + s * (0.65 + 0.13 + 0.02 * (i % 2)), 0.27 + 0.167 + i * 0.334, D + 0.005), (0.25 + 0.07 * (i % 2), 0.32, 0.13), 'plaster', 0.016, STONE * (0.86 + m.rng.random() * 0.2))
    m.box((-1.95, 0.16, D + 0.32), (1.9, 0.16, 0.55), 'plaster', 0.03, STONE * 0.92)
    m.box((-1.95, 0.05, D + 0.62), (2.3, 0.14, 0.6), 'plaster', 0.03, STONE * 0.85)
    for s in (-1, 1):
        lamp(m, -1.95 + s * 1.12, 2.22, D)

    # The serving hatch: one sees the oven burning inside.
    x, y, w, h = 1.75, 1.12, 2.7, 1.52
    for a in (-1, 1):
        m.box((x + a * (w / 2 - 0.05), y + h / 2, D - 0.17), (0.12, h, 0.42), 'timber', 0.014, DARKWOOD)
    m.box((x, y + h - 0.02, D - 0.16), (w + 0.35, 0.2, 0.46), 'timber', 0.018, DARKWOOD)
    m.box((x, y - 0.03, D + 0.10), (w + 0.3, 0.085, 0.95), 'timber', 0.016, OAK, rough=0.7)
    for a in (-1, 0, 1):
        m.box((x + a * 1.15, y - 0.22, D + 0.32), (0.08, 0.36, 0.08), 'timber', 0.01, DARKWOOD, pitch=-38)
    m.slab((x, 1.9, 0.62), (4.4, 2.9, 0.1), 'brick', (10, 7, 1), tint=rgb(250, 226, 206), glow=0.10)
    m.slab((x, 0.6, 1.6), (4.4, 0.08, 2.2), 'tiles', (6, 1, 4), tint=rgb(178, 98, 74))
    for a in (-1, 1):
        m.slab((x + a * 2.1, 1.9, 1.6), (0.1, 2.9, 2.0), 'plaster', (1, 7, 4), tint=rgb(240, 214, 178), glow=0.04)
    m.slab((x, 3.0, 1.6), (4.4, 0.08, 2.2), 'planks', (6, 1, 4), tint=rgb(170, 130, 100))
    # Oven mouth.
    m.lathe((x + 0.35, 1.5, 0.67), [(0.50, 0), (0.50, 0.09), (0.36, 0.10), (0.34, 0.0)], 'brick', 22, axis='z', tint=rgb(226, 180, 150))
    m.lathe((x + 0.35, 1.5, 0.70), [(0.36, 0.0), (0, 0)], 'marble', 22, axis='z', tint=rgb(255, 120, 36), rough=1.5, glow=1.0, vary=0)
    # Shelves with bottles, oil and jars.
    for yy in (2.05, 2.42):
        m.box((x - 1.15, yy, 0.82), (1.3, 0.04, 0.26), 'timber', 0.006, OAK)
        for i in range(8):
            c = [rgb(70, 104, 62), rgb(196, 150, 70), rgb(150, 50, 40), rgb(220, 210, 190), rgb(96, 60, 44)][m.rng.integers(0, 5)]
            hh = 0.16 + m.rng.random() * 0.12
            m.lathe((x - 1.7 + i * 0.155, yy + 0.02, 0.82 + (m.rng.random() - 0.5) * 0.08), [(0, 0), (0.042, 0), (0.044, hh * 0.6), (0.016, hh * 0.78), (0.016, hh), (0, hh)], 'marble', 10, tint=c, rough=0.9)
    # Things on the counter.
    for i, c in enumerate(((206, 48, 36), (222, 84, 44), (70, 120, 52))):
        m.lathe((x - 1.05 + i * 0.34, y + 0.015, D + 0.26), [(0, 0), (0.10, 0), (0.14, 0.07), (0.145, 0.085), (0.13, 0.08), (0.09, 0.03), (0, 0.03)], 'marble', 18, tint=rgb(248, 238, 220), rough=1.2)
        for _ in range(9):
            a, r = m.rng.random() * TAU, m.rng.random() * 0.07
            m.stone((x - 1.05 + i * 0.34 + math.cos(a) * r, y + 0.075 + m.rng.random() * 0.03, D + 0.26 + math.sin(a) * r), (0.05, 0.045, 0.05), 'skin', 1, 0.05, flat=False, tint=rgb(*c), rough=1.4)
    awning(m, x - 1.62, x + 1.62, 2.98, 2.44, D + 0.03, D + 1.55, [rgb(214, 62, 50), rgb(250, 240, 222)], stripes=14)
    letters(m, 'PIZZERIA', 0.46, 0.06, (0, 3.42, D + O + 0.12), rgb(250, 234, 200), 'timber', bevel=0.01, glow=0.25)
    m.box((0, 3.44, D + O + 0.06), (2.9, 0.62, 0.06), 'timber', 0.014, rgb(112, 58, 44))
    for a in (-1.2, 1.2):
        m.cyl((a, 3.7, D + O + 0.03), (a, 3.95, D + O - 0.25), 0.012, mat='metal', tint=IRON, metal=0.8, sides=8)
    window(m, -3.5, 1.25, 0.72, 1.08, D - 0.12, rgb(104, 128, 92), flowers=('rose', 'bush'))

    # Beside the door: a barrel, wood for the oven, a slate with the menu.
    with m.at((-W - 0.1, 0, D + 0.75)):
        barrel(m)
        pot(m, 0, 0, 0.2, 0.26, 0.86, 'olive', 0.5)
    with m.at((W + 0.62, 0.0, 0.4)):
        for i in range(5):
            for j in range(7 - i):
                r = 0.075 + m.rng.random() * 0.02
                m.cyl((-0.28, 0.09 + i * 0.145, -0.55 + j * 0.17 + i * 0.085), (0.28, 0.09 + i * 0.145, -0.55 + j * 0.17 + i * 0.085 + (m.rng.random() - 0.5) * 0.03), r, r * 0.95, 'bark', 9, tint=rgb(196, 164, 136))
                for sx in (-1, 1):
                    m.lathe((sx * 0.284, 0.09 + i * 0.145, -0.55 + j * 0.17 + i * 0.085), [(0, 0), (r * 0.9, 0)] if sx > 0 else [(r * 0.9, 0), (0, 0)], 'timber', 9, axis='x', tint=rgb(236, 200, 156))
    with m.at((-3.25, 0.0, D + 1.15), yaw=14, pitch=-10):
        m.box((0, 0.52, 0), (0.62, 0.92, 0.035), 'leather', 0.006, rgb(46, 52, 52), rough=1.5)
        for a in (-1, 1):
            m.box((a * 0.33, 0.5, 0), (0.05, 1.06, 0.05), 'timber', 0.008, OAK)
        for yy in (0.06, 1.0):
            m.box((0, yy, 0), (0.7, 0.05, 0.05), 'timber', 0.008, OAK)
        for i in range(5):
            m.box((-0.05 + (i % 2) * 0.04, 0.78 - i * 0.12, 0.019), (0.38 - 0.08 * (i % 3), 0.018, 0.002), 'plaster', 0.0008, rgb(236, 232, 222))
        letters(m, 'MENU', 0.12, 0.006, (0, 0.89, 0.022), rgb(250, 226, 170), 'plaster', bevel=0.001)
    ivy(m, 3.55, 4.6, 0.2, 2.5, D + 0.05, 26, ('bougainvillea',), 0.85, 0.0, grow=lambda u, v: 0.95)
    with m.at(yaw=90):
        ivy(m, -D - 0.1, -D + 1.2, 0.2, 2.6, W + 0.05, 16, ('bougainvillea',), 0.85, 0.0, grow=lambda u, v: 0.95)
    # It climbs over the eave and spreads on the tiles.
    for _ in range(26):
        u, t = m.rng.random(2)
        z = ez + 0.1 - t * 1.7
        m.card('bougainvillea', (4.9 - u * (1.5 - t * 0.7), ey + 0.12 + (ez - z) * k, z), ((m.rng.random() - 0.5) * 0.8, -k, 1), (0, 1, k * 0.7), 0.75 + m.rng.random() * 0.3, sway=0.15, season=0.0, shade=0.85 + 0.15 * m.rng.random(), bend=0.5)
    return m


def barrel(m, r=0.34, h=0.86):
    prof = [(0, 0.02), (r * 0.82, 0.02), (r * 0.82, 0), (r * 0.86, 0), (r * 0.97, h * 0.28), (r, h * 0.5), (r * 0.97, h * 0.72), (r * 0.86, h), (r * 0.82, h), (r * 0.82, h - 0.03), (0, h - 0.03)]
    n = 14
    for i in range(n):
        m.lathe((0, 0, 0), [(p[0], p[1]) for p in prof[3:8]], 'timber', 3, around=0.985 / n, yaw=i * 360 / n, tint=OAK * (0.8 + m.rng.random() * 0.3))
    m.lathe((0, 0, 0), [(0, h - 0.03), (r * 0.84, h - 0.03)][::-1], 'timber', 18, tint=OAK)
    for y in (0.07, 0.24, 0.62, 0.79):
        q = r * (0.875 + 0.125 * math.sin(y / h * math.pi)) + 0.006
        m.lathe((0, y * h / 0.86 - 0.022, 0), [(q, 0), (q + 0.006, 0.004), (q + 0.006, 0.04), (q, 0.044)], 'metal', 22, tint=IRON * 1.5, metal=0.85, rough=1.3)


def cottage(m):
    """The Dream House seen from outside."""
    W, D, H, R, O = 3.7, 2.6, 2.7, 5.55, 0.55
    wallc, beam = rgb(247, 230, 204), rgb(140, 98, 72)
    sage = rgb(112, 146, 128)
    m.slab((0, 0.14, 0), (2 * W + 0.34, 0.6, 2 * D + 0.34), 'stonewall', (14, 2, 10), tint=rgb(222, 206, 186))
    m.wall(-W, W, 0.42, H, D - 0.12, 0.24, 'plaster', [(0.95, 0.44, 1.06, 2.14, True), (2.65, 1.18, 1.05, 1.12, False)], 0.3, tint=wallc)
    door(m, 0.95, 0.44, 1.02, 2.1, D - 0.14, rgb(196, 92, 84))
    m.lathe((0.95, 1.92, D - 0.09), [(0.15, 0.0), (0, 0.0)], 'marble', 20, axis='z', tint=rgb(92, 84, 78), rough=0.4, glow=0.5, vary=0)
    m.lathe((0.95, 1.92, D - 0.10), [(0.15, 0), (0.15, 0.03), (0.18, 0.03), (0.18, 0)], 'timber', 20, axis='z', tint=beam)
    arch(m, 0.95, 0.44 + 2.14 - 0.53, 1.06, D + 0.01, 0.09, 9, 0.17, beam * 1.2, 'timber')
    for s in (-1, 1):
        m.box((0.95 + s * 0.62, 1.24, D + 0.01), (0.17, 1.62, 0.09), 'timber', 0.014, beam)
    window(m, 2.65, 1.18, 1.05, 1.12, D - 0.1, sage, flowers=('rose', 'bush'))
    lamp(m, 1.85, 2.2, D)
    with m.at(yaw=180):
        m.wall(-W, W, 0.42, H, D - 0.12, 0.24, 'plaster', [(-1.8, 1.2, 1.0, 1.1, False), (1.8, 1.2, 1.0, 1.1, False)], 0.4, tint=wallc)
        for x in (-1.8, 1.8):
            window(m, x, 1.2, 1.0, 1.1, D - 0.1, sage)
        frame(m, W, H, D, beam, (-W, 0, W))
    for s in (-1, 1):
        with m.at(yaw=90 * s):
            m.wall(-D, D, 0.42, H, W - 0.12, 0.24, 'plaster', [(0, 1.2, 1.0, 1.1, False)] if s < 0 else (), 0.35, tint=wallc)
            gable(m, D, H, R, W, 0.24, 'plaster', wallc)
            if s < 0:
                window(m, 0, 1.2, 1.0, 1.1, W - 0.1, sage, flowers=('lavender',))
            window(m, 0, H + 0.55, 0.8, 0.95, W + 0.02, None, sill=False, bars=(1, 1))
            frame(m, D, H, W, beam, (-D, D))
            top = lambda x: H + (R - H) * (1 - abs(x) / D)
            for x in (-1.25, 1.25):
                m.box((x, (H + top(x)) / 2, W + 0.02), (0.14, top(x) - H, 0.07), 'timber', 0.012, beam)
            m.box((0, H + 1.65, W + 0.02), (2.2, 0.13, 0.07), 'timber', 0.012, beam)
    frame(m, W, H, D, beam, (0.05, W), brace=False)
    gable_roof(m, -W - O, W + O, D, H, R, O, 'shingle', 0.21, 0.29, beam)

    # The wing with the big window.
    gx, gw, gz, gr = -1.95, 1.62, 3.85, 4.75
    with m.at((gx, 0, 0)):
        m.slab((0, 0.14, 3.1), (2 * gw + 0.3, 0.6, 1.8), 'stonewall', (7, 2, 4), tint=rgb(222, 206, 186))
        m.wall(-gw, gw, 0.42, H, gz - 0.12, 0.24, 'plaster', [(0, 0.98, 1.75, 1.45, False)], 0.3, tint=wallc)
        window(m, 0, 0.98, 1.75, 1.45, gz - 0.1, sage, flowers=('rose', 'daisy', 'bush'), bars=(2, 2))
        gable(m, gw, H, gr, gz, 0.24, 'plaster', wallc)
        for s in (-1, 1):
            m.slab((s * (gw - 0.12), (H + 0.42) / 2, (D + gz) / 2 - 0.1), (0.24, H - 0.42, gz - D), 'plaster', (1, 7, 4), tint=wallc)
            m.box((s * (gw - 0.05), (H + 0.4) / 2, gz - 0.05), (0.2, H - 0.4, 0.2), 'timber', 0.016, beam)
        m.box((0, H + 0.02, gz + 0.02), (2 * gw + 0.12, 0.18, 0.14), 'timber', 0.016, beam)
        m.box((0, 0.5, gz + 0.02), (2 * gw + 0.12, 0.14, 0.12), 'timber', 0.014, beam)
        for s in (-1, 1):
            m.box((s * 0.78, H + 0.5, gz + 0.02), (0.12, 1.25, 0.07), 'timber', 0.012, beam, roll=s * 38)
        m.box((0, H + 1.0, gz + 0.02), (0.13, 1.9, 0.07), 'timber', 0.012, beam)
        m.plate(heart(0.42), 0.05, 'timber', (0, H + 0.86, gz + 0.08), 0.012, tint=rgb(214, 86, 84))
        with m.at(yaw=-90):
            gable_roof(m, 0.2, gz + O - 0.05, gw, H, gr, 0.42, 'shingle', 0.21, 0.29, beam, ends=(False, True))

    # Porch.
    px0, px1, pz, py = -0.32, W + 0.42, 4.15, 0.3
    n = 15
    for i in range(n):
        m.box((px0 + (px1 - px0) * (i + 0.5) / n, py, (D + pz) / 2), ((px1 - px0) / n - 0.012, 0.05, pz - D), 'timber', 0.006, OAK, grain='z')
    m.slab(((px0 + px1) / 2, 0.12, pz - 0.12), (px1 - px0, 0.34, 0.1), 'timber', (6, 1, 1), tint=beam, grain='x')
    for i, (y, z) in enumerate(((0.19, pz + 0.17), (0.06, pz + 0.48))):
        m.box((0.95, y, z), (1.7 + i * 0.2, 0.13, 0.36), 'plaster', 0.025, STONE * 0.95)
    for x in (px0 + 0.14, px1 - 0.14):
        m.box((x, 1.36, pz - 0.14), (0.15, 2.1, 0.15), 'timber', 0.018, beam)
        m.box((x, 0.42, pz - 0.14), (0.22, 0.2, 0.22), 'timber', 0.018, beam)
        for s in (-1, 1):
            if px0 < x + s * 0.3 < px1:
                m.box((x + s * 0.25, 2.12, pz - 0.14), (0.09, 0.62, 0.09), 'timber', 0.012, beam, roll=-s * 45)
    m.box(((px0 + px1) / 2, 2.42, pz - 0.14), (px1 - px0 + 0.1, 0.16, 0.16), 'timber', 0.018, beam)
    k2 = (2.98 - 2.42) / (pz + 0.25 - D)
    for i in range(8):
        m.box((px0 + 0.1 + (px1 - px0 - 0.2) * i / 7, 2.68, (D + pz) / 2 + 0.1), (0.08, 0.10, pz - D + 0.4), 'timber', 0.012, beam, pitch=math.degrees(math.atan(k2)))
    slope(m, px0 - 0.12, px1 + 0.12, (2.5, pz + 0.3), (3.12, D - 0.1), 'shingle', 0.21, 0.27)
    m.box(((px0 + px1) / 2, 2.5, pz + 0.27), (px1 - px0 + 0.24, 0.1, 0.03), 'timber', 0.008, beam)
    # Railing on the right of the steps, a bench, flower pots.
    for x in np.linspace(2.05, px1 - 0.2, 11):
        m.box((float(x), 0.68, pz - 0.14), (0.05, 0.62, 0.035), 'timber', 0.008, wallc * 0.98)
    m.box(((2.0 + px1) / 2 - 0.05, 1.0, pz - 0.14), (px1 - 2.05, 0.05, 0.1), 'timber', 0.012, beam)
    m.box((1.98, 0.68, pz - 0.14), (0.1, 0.78, 0.1), 'timber', 0.014, beam)
    with m.at((2.75, 0.32, 3.1)):
        bench(m, 1.25, rgb(150, 182, 164))
        m.box((-0.34, 0.6, -0.1), (0.36, 0.36, 0.12), 'knit', 0.05, rgb(222, 120, 110), pitch=-18)
        m.box((0.34, 0.6, -0.1), (0.34, 0.34, 0.12), 'knit', 0.05, rgb(240, 214, 160), pitch=-18)
    pot(m, -0.02, 4.48, 0.2, 0.32, 0.0, 'lavender', 0.55)
    pot(m, 1.98, 4.42, 0.2, 0.32, 0.0, 'daisy', 0.5)
    m.box((0.95, 0.335, 3.0), (0.95, 0.02, 0.55), 'wicker', 0.006, rgb(206, 170, 124))
    # Chimney.
    m.slab((W + 0.32, 1.3, -0.6), (0.9, 2.9, 1.5), 'stonewall', (3, 9, 5), tint=rgb(222, 206, 186))
    m.slab((W + 0.32, 4.6, -0.6), (0.78, 4.0, 0.86), 'stonewall', (3, 12, 3), tint=rgb(222, 206, 186))
    m.box((W + 0.32, 2.82, -0.6), (0.95, 0.12, 1.5), 'plaster', 0.03, STONE)
    m.box((W + 0.32, 6.62, -0.6), (1.0, 0.14, 1.08), 'plaster', 0.025, STONE)
    for z in (-0.78, -0.42):
        m.lathe((W + 0.32, 6.68, z), [(0.13, 0), (0.15, 0.02), (0.12, 0.06), (0.105, 0.38), (0.13, 0.42), (0.13, 0.47), (0.10, 0.47), (0.09, 0.1)], 'plaster', 12, tint=TERRACOTTA[1])
    # A dormer over the porch.
    with m.at((1.95, 0, 0)):
        y = 3.55
        m.wall(-0.62, 0.62, y - 0.5, y + 1.02, 1.88, 0.14, 'plaster', [(0, y + 0.12, 0.72, 0.78, False)], 0.3, tint=wallc)
        window(m, 0, y + 0.12, 0.72, 0.78, 1.9, None, sill=True, bars=(1, 1))
        for s in (-1, 1):
            m.slab((s * 0.57, y + 0.3, 1.2), (0.1, 1.45, 1.3), 'plaster', (1, 3, 3), tint=wallc)
        gable(m, 0.62, y + 1.02, y + 1.55, 1.95, 0.14, 'plaster', wallc, 4)
        with m.at(yaw=-90):
            gable_roof(m, 0.0, 2.2, 0.62, y + 1.02, y + 1.55, 0.2, 'shingle', 0.2, 0.26, beam, ends=(False, True))
    # Climbing roses.
    ivy(m, gx - gw - 0.1, gx - gw + 0.5, 0.2, 2.3, gz + 0.06, 12, ('bougainvillea',), 0.7, 0.0, grow=lambda u, v: 0.95)
    with m.at(yaw=-90):
        ivy(m, 2.6, 3.8, 0.2, 2.4, -gx + gw + 0.02, 16, ('ivy', 'bougainvillea'), 0.7, 0.3, grow=lambda u, v: 0.95)
    for _ in range(12):
        t = m.rng.random()
        m.card('rose', (px1 - 0.14 + (m.rng.random() - 0.5) * 0.2, 0.35 + t * 1.9, pz - 0.05), ((m.rng.random() - 0.5) * 1.2, 1, 0.3), (m.rng.random() - 0.3, 0.3, 1), 0.4, sway=0.15, season=0.0, shade=0.9, tint=(0.8, 0.5, 0.55))


def frame(m, W, H, z, beam, posts, brace=True):
    """Timber frame laid on a plastered wall that faces +z."""
    for x in posts:
        s = -1 if x < 0 else 1
        m.box((x - s * (0.05 if abs(x) > W - 0.1 else 0), (H + 0.4) / 2, z + 0.0), (0.18, H - 0.4, 0.16), 'timber', 0.014, beam)
    a, b = min(posts), max(posts)
    m.box(((a + b) / 2, H - 0.05, z + 0.01), (b - a + 0.16, 0.18, 0.12), 'timber', 0.014, beam)
    m.box(((a + b) / 2, 0.5, z + 0.01), (b - a + 0.16, 0.14, 0.12), 'timber', 0.014, beam)
    if brace:
        for x in posts:
            for s in (-1, 1):
                if a < x + s * 0.4 < b:
                    m.box((x + s * 0.36, H - 0.5, z + 0.01), (0.12, 1.05, 0.07), 'timber', 0.012, beam, roll=-s * 42)


def tower(m):
    """The old tower: two keyholes, one for each of you."""
    r, H = 2.35, 5.3
    c = rgb(214, 202, 190)
    beam = rgb(118, 82, 66)
    drum(m, r + 0.22, r + 0.1, -0.3, 0.7, 'stonewall', 64, 3, tint=c * 0.86)
    disk_ring(m, r + 0.1, r, 0.7, c)
    drum(m, r, r - 0.12, 0.7, H, 'stonewall', 64, 12, tint=c)
    # Door porch.
    for i, (y, z) in enumerate(((0.05, 0.62), (0.18, 0.32))):
        m.box((0, y, r + z), (2.2 - i * 0.3, 0.15, 0.5), 'plaster', 0.03, STONE * (0.9 + 0.06 * i))
    m.slab((0, 1.55, r - 0.1), (1.9, 2.75, 0.55), 'plaster', (5, 8, 2), tint=STONE * 0.8)
    with m.at((0, 0, 0.2)):
        door(m, 0, 0.26, 1.24, 2.3, r + 0.0, rgb(112, 84, 74))
        arch(m, 0, 0.26 + 2.3 - 0.62, 1.24, r + 0.04, 0.2, 11, 0.24)
        for s in (-1, 1):
            for i in range(5):
                m.box((s * (0.62 + 0.12 + 0.02 * (i % 2)), 0.26 + 0.165 + i * 0.334, r + 0.03), (0.22 + 0.07 * (i % 2), 0.32, 0.2), 'plaster', 0.018, STONE * (0.86 + m.rng.random() * 0.2))
        # One lock for two.
        m.plate(heart(0.50), 0.07, 'metal', (0, 1.36, r + 0.075), 0.016, tint=GOLD, metal=0.95, rough=0.8)
        for s in (-1, 1):
            m.lathe((s * 0.095, 1.40, r + 0.112), [(0, 0), (0.028, 0), (0.028, 0.004), (0, 0.004)], 'metal', 14, axis='z', tint=rgb(26, 20, 20), rough=1.5)
            m.box((s * 0.095, 1.355, r + 0.113), (0.022, 0.07, 0.004), 'metal', 0.001, rgb(26, 20, 20), rough=1.5)
        for s in (-1, 1):
            lamp(m, s * 1.18, 2.35, r - 0.2, 1.05, 0.34)
    # Clock.
    with m.at((0, 4.05, r - 0.05)):
        m.lathe((0, 0, 0), [(0.62, 0), (0.70, 0.02), (0.72, 0.10), (0.66, 0.14), (0.60, 0.10)], 'metal', 32, axis='z', tint=GOLD, metal=0.95, rough=0.9)
        m.lathe((0, 0, 0.09), [(0.61, 0), (0, 0)], 'plaster', 32, axis='z', tint=rgb(248, 236, 212), glow=0.35)
        for i in range(12):
            a = i / 12 * TAU
            m.box((math.sin(a) * 0.5, math.cos(a) * 0.5, 0.1), (0.035 if i % 3 else 0.05, 0.12 if i % 3 else 0.17, 0.02), 'metal', 0.004, rgb(60, 44, 40), roll=-math.degrees(a), metal=0.6)
        for a, L, w in ((-0.9, 0.3, 0.05), (1.05, 0.44, 0.035)):
            m.box((math.sin(a) * L * 0.42, math.cos(a) * L * 0.42, 0.125), (w, L, 0.014), 'metal', 0.005, rgb(60, 44, 40), roll=-math.degrees(a), metal=0.6)
        m.lathe((0, 0, 0.12), [(0.045, 0), (0.04, 0.03), (0, 0.035)], 'metal', 14, axis='z', tint=GOLD, metal=0.95)
    for a, y in ((75, 2.4), (-70, 3.4), (140, 3.7), (-140, 1.9), (180, 3.0)):
        with m.at(yaw=a):
            window(m, 0, y, 0.52, 1.0, r - 0.02, None, bars=(1, 2))
            arch(m, 0, y + 0.98, 0.52, r + 0.0, 0.12, 7, 0.16)
    # The gallery.
    R, y0, y1 = 2.85, H - 0.05, H + 2.05
    n = 12
    disk(m, R + 0.1, y0, 'planks', down=True, sides=36, tint=rgb(170, 130, 100))
    for i in range(n):
        a = (i + 0.5) * 360 / n
        w = 2 * R * math.tan(math.pi / n)
        with m.at(yaw=i * 360 / n):
            hole = [(0, y0 + 0.75, 0.8, 0.95, False)] if i % 2 == 0 else []
            m.wall(-w / 2, w / 2, y0, y1, R - 0.08, 0.16, 'plaster', hole, 0.4, tint=rgb(244, 226, 198))
            if hole:
                window(m, 0, y0 + 0.75, 0.8, 0.95, R - 0.04, None, bars=(1, 1), glow=0.8)
            else:
                for s in (-1, 1):
                    m.box((0, (y0 + y1) / 2, R + 0.02), (0.1, 2.15, 0.06), 'timber', 0.012, beam, roll=s * 33)
            for y in (y0 + 0.08, y0 + 0.66, y1 - 0.06):
                m.box((0, y, R + 0.02), (w + 0.06, 0.15, 0.13), 'timber', 0.014, beam)
        with m.at(yaw=a):
            q = R / math.cos(math.pi / n)
            m.box((0, (y0 + y1) / 2, q - 0.03), (0.17, y1 - y0, 0.17), 'timber', 0.016, beam)
            m.box((0, y0 - 0.32, r + 0.22), (0.13, 0.85, 0.13), 'timber', 0.014, beam, pitch=38)
    cone(m, 3.35, y1 - 0.12, y1 + 4.3, 0.25, 0.32, np.array([0.86, 0.72, 0.74], F), 0.45)
    disk(m, 3.4, y1 - 0.1, 'planks', down=True, sides=36, tint=rgb(150, 112, 86))
    m.lathe((0, y1 + 4.12, 0), [(0.13, 0), (0.15, 0.08), (0.06, 0.16), (0.10, 0.26), (0.04, 0.36), (0.015, 0.5), (0.012, 1.0), (0, 1.0)], 'metal', 14, tint=GOLD, metal=0.95, rough=0.9)
    m.plate(heart(0.4), 0.03, 'metal', (0, y1 + 5.2, 0), 0.008, tint=GOLD, metal=0.95, rough=0.9)
    # Ivy climbs on one side.
    for _ in range(64):
        a, v = math.radians(-125 + m.rng.random() * 100), m.rng.random() ** 1.3
        s = 0.65 + m.rng.random() * 0.45
        o = np.array([math.sin(a), 0, math.cos(a)])
        m.card('ivy', o * (r + 0.05 + m.rng.random() * 0.1) + np.array([0, v * 4.7 + s * 0.4, 0]), (o[2] * (m.rng.random() - 0.5), -1, -o[0] * (m.rng.random() - 0.5)), o + np.array([0, 0.25, 0]), s, sway=0.16, season=0.5, shade=0.75 + 0.25 * m.rng.random(), bend=0.25)
    with m.at((1.75, 0, r + 0.35)):
        barrel(m, 0.3, 0.76)
    with m.at((2.5, 0, r - 0.45), yaw=24):
        crate(m, 0.6, 0.45, 0.45)


def disk_ring(m, r0, r1, y, tint):
    a = np.linspace(0, TAU, less(64) + 1)
    n = len(a)
    v = np.concatenate([np.stack([np.sin(a) * q, np.full(n, y), np.cos(a) * q], 1) for q in (r0, r1)])
    f = tri([[i, i + 1, n + i + 1, n + i] for i in range(n - 1)])
    m.put(v, f, 'plaster', tint, uv=v[:, [0, 2]], n=np.tile(np.array([0, 1, 0], F), (len(v), 1)))


MAKERS = dict(pizzeria=pizzeria, cottage=cottage, tower=tower)

if __name__ == '__main__':
    names = [n for n in sys.argv[sys.argv.index('--') + 1:] if n != 'lo'] if '--' in sys.argv else []
    for n in names or MAKERS:
        m = Model(11)
        MAKERS[n](m)
        pack(OUT / f'try_{n}.bin', build({n: m}, 1.1))
