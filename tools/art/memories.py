"""Small places for our memories, each with a frame for a photo:
  blender -b --factory-startup -P tools/art/memories.py -- [lo]
All look along +z and fit into a circle of about a metre."""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import numpy as np

from kit import F, LO, OUT, TAU, Model, build, curve, heart, pack, rgb
from parts import DARKWOOD, GOLD, IRON, OAK, STONE, awning, bulbs, chair, disk, drum, gable, gable_roof, lantern, letters, pot, table

CREAM = rgb(250, 238, 216)
RED = rgb(206, 58, 52)
FRAMES = {}


def photo(m, name, x, y, z, w=0.62, h=None, yaw=0, pitch=0, wood=GOLD, deep=0.035, bar=0.045):
    """A wooden frame; the photo itself is laid into it by the game."""
    h = w if h is None else h
    with m.at((x, y, z), yaw=yaw, pitch=pitch):
        m.box((0, 0, -0.012), (w + 0.02, h + 0.02, 0.012), 'timber', 0.002, DARKWOOD)
        for s in (-1, 1):
            m.box((s * (w + bar) / 2, 0, 0), (bar, h + 2 * bar, deep), 'timber', 0.009, wood)
            m.box((0, s * (h + bar) / 2, 0), (w, bar, deep), 'timber', 0.009, wood)
    FRAMES[name] = [round(float(a), 4) for a in (x, y, z, yaw, pitch, w, h)]


def pie(m, x, y, z, r=0.17):
    m.lathe((x, y, z), [(0, 0), (r * 0.9, 0), (r, 0.012), (r * 0.97, 0.028), (r * 0.86, 0.022), (0, 0.018)], 'skin', 24, tint=rgb(226, 164, 92), rough=1.2)
    disk(m, r * 0.86, y + 0.0235, 'skin', (x, z), 20, tint=rgb(216, 84, 44), rough=0.8)
    for i in range(9):
        a, q = i * 2.4, r * 0.75 * math.sqrt((i + 0.5) / 9)
        m.stone((x + math.cos(a) * q, y + 0.027, z + math.sin(a) * q), (0.05, 0.012, 0.045), 'marble', 1, 0.2, flat=False, tint=rgb(252, 240, 212) if i % 3 else rgb(70, 120, 50))


def pizza(m):
    """A little pizzeria: the photo hangs inside, above the counter."""
    m.box((0, -0.16, 0.06), (1.86, 0.42, 1.5), 'cobble', 0.03, rgb(214, 196, 176), uvk=1)
    for a, d, q in ((180, 0.52, 0.8), (90, 0.8, 0.52), (-90, 0.8, 0.52)):
        with m.at(yaw=a):
            m.wall(-q, q, 0.04, 2.0, d, 0.07, 'brick', (), 0.3)
    m.wall(-0.76, 0.76, 0.05, 2.0, -0.47, 0.02, 'plaster', (), 0.4, tint=rgb(252, 232, 200))
    m.wall(-0.8, 0.8, 0.04, 0.82, 0.52, 0.09, 'brick', (), 0.3)
    m.box((0, 0.85, 0.56), (1.8, 0.06, 0.36), 'timber', 0.014, OAK)
    for s in (-1, 1):
        m.box((s * 0.79, 1.42, 0.53), (0.1, 1.12, 0.1), 'timber', 0.012, DARKWOOD)
        with m.at(yaw=90 * s):
            gable(m, 0.52, 2.0, 2.42, 0.835, 0.07, 'plaster', rgb(248, 224, 190), 6)
    m.box((0, 2.0, 0.53), (1.72, 0.12, 0.12), 'timber', 0.012, DARKWOOD)
    gable_roof(m, -0.96, 0.96, 0.56, 2.0, 2.42, 0.2, 'tile', 0.17, 0.2, DARKWOOD, rafters=0.3)
    awning(m, -0.84, 0.84, 1.98, 1.86, 0.6, 1.02, (RED, CREAM), drop=0.1, stripes=10)
    letters(m, 'PIZZA', 0.24, 0.035, (0, 2.12, 0.86), rgb(255, 224, 160), glow=0.5)
    # Oven on one side, bottles and dough on the other.
    m.lathe((0.5, 0.82, -0.12), [(0.3, 0), (0.3, 0.1), (0.26, 0.24), (0.15, 0.36), (0, 0.4)], 'plaster', 20, tint=rgb(240, 214, 180), rough=0.95)
    m.box((0.5, 0.42, -0.12), (0.62, 0.82, 0.62), 'stonewall', 0.02, STONE)
    m.plate([(math.cos(t) * 0.13, max(0, math.sin(t)) * 0.17) for t in np.linspace(0, math.pi, 12)], 0.02, 'metal', (0.5, 0.86, 0.17), 0.004, tint=rgb(255, 120, 40), glow=0.96)
    m.cyl((0.5, 1.15, -0.2), (0.5, 2.62, -0.2), 0.06, mat='metal', sides=12, metal=0.7, tint=rgb(120, 112, 108))
    m.lathe((0.5, 2.66, -0.2), [(0.1, 0), (0.0, 0.08)], 'metal', 12, metal=0.7, tint=rgb(120, 112, 108))
    photo(m, 'pizza', -0.2, 1.42, -0.435, 0.72)
    pie(m, -0.42, 0.885, 0.56)
    pie(m, 0.06, 0.885, 0.58, 0.14)
    for i, (x, c) in enumerate(((0.38, rgb(70, 110, 54)), (0.5, rgb(200, 150, 60)), (0.61, rgb(150, 40, 40)))):
        m.lathe((x, 0.88, 0.55), [(0, 0), (0.034, 0), (0.036, 0.13), (0.013, 0.19), (0.013, 0.24), (0, 0.24)], 'marble', 12, tint=c, rough=0.4)
    bulbs(m, (-0.78, 1.93, 0.62), (0.78, 1.93, 0.62), 0.1, 0.22)
    lantern(m, -0.62, 1.98, 0.2)
    pot(m, -0.84, 0.86, 0.13, 0.2, plant='bush', size=0.42)
    pot(m, 0.86, 0.84, 0.13, 0.2, plant='rose', size=0.42)


def sea(m):
    """A bit of beach: parasol, deck chair, shells, and the photo on driftwood."""
    wet = rgb(255, 236, 200)
    m.lathe((0, -0.12, 0), [(1.06, 0), (0.96, 0.10), (0.7, 0.18), (0.3, 0.215), (0, 0.22)], 'sand', 36, tint=wet)
    p = (-0.42, 0.06, -0.42)
    m.cyl(p, (-0.30, 2.18, -0.36), 0.022, mat='timber', sides=10, tint=CREAM)
    blue = rgb(62, 142, 186)
    with m.at((-0.30, 2.12, -0.36), pitch=6, roll=-7):
        n = 12
        for i in range(n):
            def top(u, v, i=i):
                a = (i + u) / n * TAU
                r = 0.98 * v
                sag = 0.03 * np.sin(math.pi * u) * v
                return np.sin(a) * r, -0.34 * v ** 1.7 - sag, np.cos(a) * r
            m.sheet(top, 3, 5, 'denim', thick=0.008, tint=blue if i % 2 else CREAM, vary=0.02)
            def edge(u, v, i=i):
                a = (i + u) / n * TAU
                return np.sin(a) * 0.98, -0.34 - 0.03 * np.sin(math.pi * u) - v * 0.1 * (0.5 + 0.5 * np.sin(math.pi * u)), np.cos(a) * 0.98
            m.sheet(edge, 4, 1, 'denim', thick=0.006, tint=blue if i % 2 else CREAM, vary=0.02)
        m.stone((0, 0.03, 0), (0.07, 0.1, 0.07), 'timber', 2, 0, flat=False, tint=GOLD)
    # Deck chair.
    with m.at((-0.44, 0.1, 0.12), yaw=28, scale=0.86):
        for s in (-1, 1):
            m.cyl((s * 0.28, 0.0, 0.42), (s * 0.28, 0.86, -0.46), 0.02, mat='timber', sides=8, tint=OAK)
            m.cyl((s * 0.25, 0.0, -0.36), (s * 0.25, 0.46, 0.44), 0.02, mat='timber', sides=8, tint=OAK)
        for y, z in ((0.86, -0.46), (0.46, 0.44)):
            m.cyl((-0.3, y, z), (0.3, y, z), 0.018, mat='timber', sides=8, tint=OAK)
        for i in range(7):
            a, b = -0.24 + i * 0.48 / 7, -0.24 + (i + 1) * 0.48 / 7
            m.sheet(lambda u, v, a=a, b=b: (a + (b - a) * u, 0.46 + 0.4 * v - 0.30 * np.sin(math.pi * v ** 0.8), 0.44 - 0.9 * v), 1, 10, 'denim', thick=0.01, tint=(rgb(232, 110, 92), CREAM)[i % 2], vary=0.02)
    # Driftwood carries the photo.
    grey = rgb(206, 190, 170)
    for s in (-1, 1):
        m.tube(curve([(0.36 + s * 0.40, 0.0, 0.0), (0.36 + s * 0.37, 0.6, -0.03), (0.36 + s * 0.41, 1.1, -0.02), (0.36 + s * 0.36, 1.46, -0.06)], 12), 0.032, 'bark', 9, tint=grey, wob=0.12)
    m.tube(curve([(-0.14, 1.30, -0.05), (0.36, 1.34, -0.07), (0.88, 1.29, -0.04)], 10), 0.026, 'bark', 8, tint=grey, wob=0.12)
    for s in (-1, 1):
        m.cyl((0.36 + s * 0.2, 1.33, -0.06), (0.36 + s * 0.2, 1.17, 0.0), 0.006, mat='straw', sides=6, tint=rgb(230, 206, 160))
    photo(m, 'sea', 0.36, 0.82, 0.02, 0.6, pitch=-3, wood=rgb(240, 232, 214))
    # Shells, a starfish and a small castle.
    for i in range(16):
        a, r = m.rng.random() * TAU, 0.35 + m.rng.random() * 0.55
        x, z = math.cos(a) * r, math.sin(a) * r
        y = 0.1 - 0.12 * max(0, (r - 0.3) / 0.7) ** 1.5
        if i % 3:
            m.lathe((x, y, z), [(0.03, 0), (0.026, 0.014), (0.0, 0.024)], 'marble', 9, tint=(rgb(255, 214, 196), rgb(250, 240, 226), rgb(236, 178, 160))[i % 3], squash=0.8, rough=0.6)
        else:
            m.stone((x, y, z), (0.06, 0.03, 0.05), 'rock', 1, 0.2, tint=rgb(220, 210, 200), uvk=0.3)
    star = [(math.cos(k * TAU / 10 + 0.3) * (0.085 if k % 2 == 0 else 0.036), math.sin(k * TAU / 10 + 0.3) * (0.085 if k % 2 == 0 else 0.036)) for k in range(10)]
    m.plate(star, 0.024, 'felt', (0.14, 0.11, 0.62), 0.009, pitch=-90, tint=rgb(238, 120, 74))
    with m.at((0.62, 0.05, 0.5)):
        for x, z, r, h in ((0, 0, 0.12, 0.2), (0.15, 0.05, 0.07, 0.15), (-0.13, 0.07, 0.07, 0.13), (0.02, 0.15, 0.06, 0.1)):
            m.lathe((x, 0, z), [(r * 1.12, 0), (r, h), (r * 0.82, h), (0, h * 0.99)], 'sand', 16, tint=rgb(240, 212, 168))
            for k in range(6):
                a = k / 6 * TAU
                m.box((x + math.sin(a) * r * 0.86, h + 0.012, z + math.cos(a) * r * 0.86), (0.032, 0.03, 0.026), 'sand', 0.006, rgb(240, 212, 168), yaw=math.degrees(a))
        m.cyl((0, 0.19, 0), (0, 0.38, 0), 0.004, mat='timber', sides=5, tint=OAK)
        m.plate([(0, 0), (0.1, 0.03), (0, 0.07)], 0.006, 'felt', (0.004, 0.3, 0), 0.001, tint=RED)
    m.lathe((0.9, 0.0, 0.1), [(0, 0), (0.07, 0), (0.09, 0.15), (0.096, 0.15), (0.09, 0.14), (0.0, 0.135)], 'marble', 16, tint=rgb(240, 180, 60), rough=0.6)


def wild(m):
    """A tent under the trees, a lantern, and the photo on a trail sign."""
    cloth = rgb(214, 158, 84)
    m.lathe((0, -0.12, 0), [(1.0, 0), (0.92, 0.10), (0.6, 0.145), (0, 0.15)], 'litter', 30)
    with m.at((-0.30, 0.02, -0.16), yaw=24):
        w, h, d = 0.62, 1.12, 0.62
        for s in (-1, 1):
            m.sheet(lambda u, v, s=s: (s * w * (1 - v) + s * 0.05 * np.sin(math.pi * v) * -1, h * v, (u - 0.5) * 2 * d), 6, 6, 'denim', thick=0.012, tint=cloth, vary=0.03)
        for z in (d + 0.03, -d - 0.03):
            m.cyl((-w * 0.05, h * 1.08, z), (w * 1.02, 0, z), 0.016, mat='timber', sides=8, tint=OAK)
            m.cyl((w * 0.05, h * 1.08, z), (-w * 1.02, 0, z), 0.016, mat='timber', sides=8, tint=OAK)
        m.cyl((0, h, -d - 0.08), (0, h, d + 0.08), 0.016, mat='timber', sides=8, tint=OAK)
        m.plate([(-w, 0), (w, 0), (0, h)], 0.01, 'denim', (0, 0, -d + 0.02), 0.002, tint=cloth * 0.86)
        for s in (-1, 1):  # flaps folded back
            m.sheet(lambda u, v, s=s: (s * (w * (1 - v) - 0.20 * u * (1 - v) + 0.0), h * v, d + 0.02 + 0.10 * np.sin(math.pi * u) * (1 - v)), 5, 6, 'denim', thick=0.012, tint=cloth * 1.12, vary=0.03)
        m.box((0, 0.08, 0.02), (0.72, 0.09, 1.0), 'knit', 0.035, rgb(176, 74, 66))
        m.box((0, 0.15, -0.34), (0.46, 0.12, 0.26), 'knit', 0.05, CREAM)
        lantern(m, 0, h - 0.05, 0.34)
    for x, r in ((0.12, 0.05), (0.92, 0.045)):
        m.tube(curve([(x, -0.1, 0.12), (x + 0.01, 0.7, 0.10), (x - 0.01, 1.52, 0.11)], 8), r, 'bark', 10, tint=rgb(176, 146, 122), wob=0.08)
    m.box((0.52, 1.36, 0.12), (1.02, 0.07, 0.09), 'timber', 0.014, DARKWOOD)
    with m.at((0.52, 1.52, 0.11), yaw=90):
        for s in (-1, 1):
            m.box((s * 0.13, 0.045, 0), (0.32, 0.03, 1.12), 'planks', 0.006, rgb(170, 128, 98), roll=-24 * s)
    photo(m, 'wild', 0.52, 0.94, 0.14, 0.62, wood=rgb(186, 140, 100))
    for i in range(7):
        a = i / 7 * TAU
        m.stone((-0.02 + math.cos(a) * 0.17, 0.05, 0.68 + math.sin(a) * 0.17), (0.11, 0.09, 0.1), 'rock', 1, 0.2, tint=rgb(190, 184, 176), uvk=0.4)
    for i in range(4):
        a = i / 4 * TAU + 0.4
        m.cyl((-0.02 + math.cos(a) * 0.13, 0.05, 0.68 + math.sin(a) * 0.13), (-0.02, 0.2, 0.68), 0.022, 0.018, 'bark', 7, tint=rgb(120, 96, 84))
    for i in range(6):
        m.stone((-0.02 + (m.rng.random() - 0.5) * 0.14, 0.06, 0.68 + (m.rng.random() - 0.5) * 0.14), (0.05, 0.04, 0.05), 'rock', 1, 0.3, tint=rgb(255, 110, 40), glow=0.96, uvk=0.3)
    for i in range(20 if not LO else 10):
        a = m.rng.random() * TAU
        r = 0.78 + m.rng.random() * 0.2
        m.card(('fern', 'tuft', 'daisy', 'fern')[i % 4], (math.cos(a) * r, 0, math.sin(a) * r), (math.cos(a) * 0.5, 1, math.sin(a) * 0.5), (math.cos(a), 0.4, math.sin(a)), 0.36 + m.rng.random() * 0.2, sway=0.5, season=0.3)


def cafe(m):
    """A small table for two under a parasol, with the photo on the menu board."""
    m.lathe((0, -0.2, 0), [(1.0, 0), (1.0, 0.20), (0.97, 0.23), (0, 0.23)], 'cobble', 34, tint=rgb(222, 206, 188))
    with m.at((-0.34, 0.03, 0.16), scale=0.92):
        table(m, (rgb(116, 158, 150), CREAM), 0.4)
        for s in (-1, 1):
            m.lathe((s * 0.12, 0.745, 0.16 * s), [(0, 0), (0.055, 0), (0.06, 0.006), (0.0, 0.006)], 'marble', 16, tint=CREAM, rough=0.6)
            m.lathe((s * 0.12, 0.752, 0.16 * s), [(0, 0), (0.022, 0), (0.037, 0.05), (0.034, 0.05), (0.031, 0.042), (0, 0.042)], 'marble', 14, tint=CREAM, rough=0.6)
            disk(m, 0.031, 0.795, 'skin', (s * 0.12, 0.16 * s), 12, tint=rgb(96, 56, 34), rough=0.4)
        for s, yaw in ((-1, 0), (1, 180)):
            with m.at((0, 0, s * 0.62), yaw=yaw, scale=0.95):
                chair(m, rgb(196, 98, 84))
    m.cyl((-0.34, 0.0, -0.42), (-0.34, 2.24, -0.42), 0.022, mat='timber', sides=10, tint=OAK)
    m.lathe((-0.34, 0.0, -0.42), [(0.18, 0), (0.18, 0.06), (0.04, 0.09), (0, 0.09)], 'metal', 16, tint=IRON, metal=0.7)
    with m.at((-0.34, 2.22, -0.42)):
        n = 8
        for i in range(n):
            c = (CREAM, rgb(196, 98, 84))[i % 2]
            m.sheet(lambda u, v, i=i: (np.sin((i + u) / n * TAU) * 0.92 * v, -0.32 * v ** 1.4 - 0.04 * np.sin(math.pi * u) * v, np.cos((i + u) / n * TAU) * 0.92 * v), 4, 5, 'denim', thick=0.008, tint=c, vary=0.02)
            m.sheet(lambda u, v, i=i: (np.sin((i + u) / n * TAU) * 0.92, -0.32 - 0.04 * np.sin(math.pi * u) - v * 0.1 * (0.5 + 0.5 * np.sin(math.pi * u)), np.cos((i + u) / n * TAU) * 0.92), 5, 1, 'denim', thick=0.006, tint=c, vary=0.02)
    # The board stands on two legs.
    for s in (-1, 1):
        m.box((0.5 + s * 0.38, 0.72, -0.02), (0.05, 1.44, 0.05), 'timber', 0.01, DARKWOOD, pitch=-6)
        m.box((0.5 + s * 0.38, 0.55, -0.30), (0.045, 1.16, 0.045), 'timber', 0.01, DARKWOOD, pitch=16)
    m.box((0.5, 0.40, 0.03), (0.72, 0.18, 0.02), 'felt', 0.004, rgb(52, 62, 58), pitch=-6)
    m.plate(heart(0.09), 0.012, 'felt', (0.5, 0.41, 0.048), 0.003, pitch=-6, tint=rgb(250, 240, 230))
    photo(m, 'cafe', 0.5, 0.92, -0.02, 0.66, pitch=-6, wood=DARKWOOD)
    pot(m, 0.84, 0.52, 0.12, 0.2, y=0.03, plant='lavender', size=0.42)
    pot(m, 0.2, -0.62, 0.15, 0.24, y=0.03, plant='olive', size=0.6)


def fair(m):
    """A striped show tent with light bulbs around the photo, and balloons."""
    a, b = rgb(214, 66, 72), CREAM
    m.lathe((0, -0.2, 0), [(0.98, 0), (0.98, 0.22), (0.95, 0.25), (0, 0.25)], 'planks', 34, tint=rgb(214, 170, 130))
    n = 14
    for i in range(n):
        q0 = 0.13 + 0.74 * i / n
        m.sheet(lambda u, v, q=q0: (np.sin((q + 0.74 / n * u) * TAU) * (0.78 + 0.02 * np.sin(u * math.pi)), 0.05 + 1.5 * v, np.cos((q + 0.74 / n * u) * TAU) * (0.78 + 0.02 * np.sin(u * math.pi))), 3, 3, 'denim', thick=0.012, tint=(a, b)[i % 2], vary=0.02)
    k = 18
    for i in range(k):
        f = lambda u, i=i: (i + u) / k * TAU
        m.sheet(lambda u, v, f=f: (np.sin(f(u)) * 0.9 * v, 2.42 - 0.86 * v ** 0.72 - 0.02 * np.sin(math.pi * u) * v, np.cos(f(u)) * 0.9 * v), 2, 7, 'denim', thick=0.01, tint=(a, b)[i % 2], vary=0.02)
        m.sheet(lambda u, v, f=f: (np.sin(f(u)) * 0.9, 1.56 - 0.02 * np.sin(math.pi * u) - v * 0.14 * (0.4 + 0.6 * np.sin(math.pi * u)), np.cos(f(u)) * 0.9), 5, 1, 'denim', thick=0.008, tint=(b, a)[i % 2], vary=0.02)
    m.stone((0, 2.44, 0), (0.1, 0.12, 0.1), 'timber', 2, 0, flat=False, tint=GOLD)
    m.cyl((0, 2.4, 0), (0, 2.74, 0), 0.008, mat='metal', sides=6, tint=GOLD, metal=0.8)
    m.plate([(0, 0), (0.24, 0.06), (0, 0.13)], 0.008, 'felt', (0.008, 2.6, 0), 0.002, tint=GOLD)
    # Back wall, curtain and the photo with its lights.
    for i in range(9):
        x = -0.6 + 1.2 * (i + 0.5) / 9
        m.sheet(lambda u, v, x=x: (x + (u - 0.5) * 0.134, 0.06 + 1.5 * v, -0.30 + 0.04 * np.sin(math.pi * u)), 4, 2, 'felt', thick=0.01, tint=rgb(150, 30, 48), vary=0.02)
    photo(m, 'fair', 0, 0.90, -0.17, 0.72, bar=0.085, deep=0.06)
    for i in range(6 if not LO else 5):
        t = -0.40 + 0.80 * i / (5 if not LO else 4)
        for x, y in ((t, 0.4025), (t, -0.4025), (0.4025, t), (-0.4025, t)):
            m.stone((x, 0.90 + y, -0.125), (0.05, 0.05, 0.05), 'marble', 1, 0, flat=False, tint=rgb(255, 210, 140), glow=1.0, rough=0.6)
    m.box((0, 0.24, 0.02), (0.9, 0.44, 0.34), 'planks', 0.02, rgb(240, 200, 120))
    m.plate(heart(0.13), 0.02, 'timber', (0, 0.25, 0.2), 0.005, tint=a)
    for x, y, z, c in ((0.78, 1.72, 0.5, rgb(236, 84, 100)), (0.94, 1.48, 0.42, rgb(250, 190, 70)), (0.66, 1.42, 0.62, rgb(96, 170, 200)), (-0.86, 1.5, 0.5, rgb(170, 120, 200)), (-0.72, 1.74, 0.56, rgb(120, 190, 130))):
        m.lathe((x, y, z), [(0, 0), (0.02, 0.012), (0.075, 0.07), (0.118, 0.16), (0.115, 0.225), (0.075, 0.285), (0, 0.31)], 'marble', 18, tint=c, rough=0.55)
        g = (0.8, 0.05, 0.5) if x > 0 else (-0.8, 0.05, 0.5)
        m.tube(curve([g, ((x + g[0]) / 2 + 0.03, y * 0.55, z), (x, y, z)], 8), 0.003, 'straw', 4, tint=CREAM)
    for x in (0.8, -0.8):
        m.lathe((x, 0.03, 0.5), [(0, 0), (0.06, 0), (0.05, 0.06), (0, 0.07)], 'metal', 12, tint=GOLD, metal=0.8)


def trip(m):
    """Old suitcases, a signpost, and the photo leaning on top."""
    m.lathe((0, -0.12, 0), [(0.98, 0), (0.92, 0.12), (0, 0.14)], 'path', 30)
    y = 0.02
    for w, h, d, c, yaw in ((1.12, 0.30, 0.62, rgb(150, 92, 62), 4), (0.98, 0.26, 0.54, rgb(84, 122, 118), -7), (0.8, 0.22, 0.46, rgb(204, 160, 96), 6)):
        with m.at((0.1, y + h / 2, -0.08), yaw=yaw):
            m.box((0, 0, 0), (w, h, d), 'skin', 0.035, c, rough=0.95, vary=0.05)
            m.box((0, 0.02, 0), (w + 0.006, 0.014, d + 0.006), 'metal', 0.004, GOLD, metal=0.8)
            for s in (-1, 1):
                m.box((s * w * 0.31, 0, 0), (0.05, h + 0.014, d + 0.014), 'skin', 0.006, c * 0.5, rough=0.9)
                m.box((s * w * 0.31, 0.03, d / 2 + 0.012), (0.066, 0.06, 0.016), 'metal', 0.005, GOLD, metal=0.85, rough=0.8)
            m.tube(curve([(-0.09, 0.02, d / 2), (-0.08, 0.05, d / 2 + 0.05), (0.08, 0.05, d / 2 + 0.05), (0.09, 0.02, d / 2)], 10), 0.013, 'skin', 7, tint=c * 0.45)
            for i in range(3):
                m.box((-w * 0.12 + i * 0.12, -h * 0.18, d / 2 + 0.002), (0.1, 0.07, 0.003), 'felt', 0.001, (rgb(232, 120, 90), rgb(120, 170, 196), rgb(240, 206, 110))[i], roll=(i * 37 % 20) - 10)
        y += h
    photo(m, 'trip', 0.1, y + 0.40, -0.12, 0.66, pitch=-9, wood=rgb(120, 78, 56))
    m.box((0.1, y + 0.3, -0.30), (0.05, 0.62, 0.03), 'timber', 0.006, DARKWOOD, pitch=17)
    with m.at((-0.72, 0, -0.1)):
        m.cyl((0, -0.2, 0), (0, 2.1, 0), 0.04, 0.034, 'timber', 10, tint=DARKWOOD)
        m.stone((0, 2.14, 0), (0.1, 0.1, 0.1), 'metal', 2, 0, flat=False, tint=GOLD, metal=0.8)
        for i, (yy, yaw, c) in enumerate(((1.92, 14, rgb(206, 92, 76)), (1.68, 196, rgb(84, 140, 150)), (1.44, -20, rgb(232, 176, 84)))):
            with m.at((0, yy, 0), yaw=yaw):
                m.plate([(-0.1, -0.075), (0.38, -0.075), (0.48, 0), (0.38, 0.075), (-0.1, 0.075)], 0.03, 'timber', (0, 0, 0.045), 0.006, tint=c)
                m.plate(heart(0.04), 0.006, 'timber', (0.05, 0, 0.063), 0.001, tint=CREAM)
    with m.at((0.70, 0, 0.42)):  # a globe
        m.lathe((0, 0, 0), [(0, 0), (0.12, 0), (0.12, 0.02), (0.03, 0.05), (0.02, 0.12), (0, 0.12)], 'timber', 16, tint=DARKWOOD)
        m.stone((0, 0.27, 0), (0.27, 0.27, 0.27), 'marble', 3, 0, flat=False, tint=rgb(92, 150, 184), rough=0.6)
        for i in range(9):
            a, b = i * 2.4, -0.7 + 1.5 * (i + 0.5) / 9
            n = np.array([math.cos(a) * math.cos(b), math.sin(b), math.sin(a) * math.cos(b)])
            m.stone(np.array([0, 0.27, 0]) + n * 0.124, (0.1, 0.07, 0.09), 'moss', 1, 0.3, tint=rgb(200, 214, 130), uvk=0.4)
        t = np.linspace(-1.35, 1.35, 16)
        m.tube(np.stack([np.cos(t) * -0.155 + 0.0, 0.27 + np.sin(t) * 0.155, t * 0], 1), 0.008, 'metal', 6, tint=GOLD, metal=0.8)
    with m.at((-0.34, 0.02, 0.56), yaw=30):  # a straw hat
        m.lathe((0, 0, 0), [(0, 0.0), (0.24, 0.0), (0.25, 0.012), (0.13, 0.022), (0.12, 0.10), (0.08, 0.125), (0, 0.12)], 'straw', 26, tint=rgb(250, 226, 170))
        m.lathe((0, 0.02, 0), [(0.128, 0), (0.125, 0.035)], 'felt', 26, tint=RED)


def rose(m):
    """An arch of roses; the photo swings in the middle."""
    w = rgb(250, 244, 234)
    m.lathe((0, -0.12, 0), [(1.0, 0), (0.94, 0.11), (0, 0.14)], 'moss', 30)
    for s in (-1, 1):
        for z in (-0.17, 0.17):
            m.box((s * 0.72, 0.86, z), (0.055, 1.78, 0.055), 'timber', 0.01, w)
        for i in range(6):
            m.box((s * 0.72, 0.22 + i * 0.27, 0), (0.026, 0.026, 0.34), 'timber', 0.004, w)
    t = np.linspace(0, math.pi, 22)
    for z in (-0.17, 0.17):
        m.tube(np.stack([np.cos(t) * 0.72, 1.74 + np.sin(t) * 0.56, t * 0 + z], 1), 0.03, 'timber', 8, tint=w)
    for i in range(1, 10):
        a = i / 10 * math.pi
        m.box((math.cos(a) * 0.72, 1.74 + math.sin(a) * 0.56, 0), (0.028, 0.028, 0.36), 'timber', 0.004, w, roll=math.degrees(a))
    for s in (-1, 1):
        m.cyl((s * 0.25, 2.24, 0), (s * 0.25, 1.52, 0.0), 0.007, mat='straw', sides=6, tint=rgb(226, 200, 156))
    photo(m, 'rose', 0, 1.12, 0, 0.74)
    m.plate(heart(0.13), 0.05, 'timber', (0, 2.44, 0.14), 0.014, tint=rgb(222, 70, 92))
    for i in range(60 if not LO else 34):
        k = m.rng.random()
        if k < 0.52:
            s = 1 if m.rng.random() < 0.5 else -1
            p = np.array([s * 0.72, 0.05 + m.rng.random() * 1.7, (m.rng.random() - 0.5) * 0.4])
            out = np.array([s * 0.8, 0.2, p[2] * 3])
        else:
            a = m.rng.random() * math.pi
            p = np.array([math.cos(a) * 0.74, 1.74 + math.sin(a) * 0.58, (m.rng.random() - 0.5) * 0.4])
            out = np.array([math.cos(a), math.sin(a), p[2] * 3])
        d = out + np.array([(m.rng.random() - 0.5), -0.5 + m.rng.random() * 0.4, 0.9 * (1 if m.rng.random() < 0.7 else -1)])
        m.card(('rose', 'ivy', 'rose')[i % 3], p, (m.rng.random() - 0.5, -0.8, m.rng.random() * 0.4), d, 0.34 + m.rng.random() * 0.16, sway=0.25, season=0.2, shade=0.75 + 0.25 * m.rng.random())
    pot(m, -0.42, 0.52, 0.15, 0.22, plant='lavender', size=0.42)
    pot(m, 0.44, 0.50, 0.15, 0.22, plant='daisy', size=0.36)


if __name__ == '__main__':
    makers = dict(pizza=pizza, sea=sea, wild=wild, cafe=cafe, fair=fair, trip=trip, rose=rose)
    ms = {n: Model(141 + i) for i, n in enumerate(makers)}
    for n, f in makers.items():
        f(ms[n])
        print(n, FRAMES[n])
    pack(OUT / 'memories.bin', build(ms, 0.8, -0.02), dict(frames=FRAMES))
