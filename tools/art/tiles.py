"""
Tileable materials baked from real geometry: grass, a pebbled path, autumn leaves, moss, knitted yarn, wicker, straw.

    blender -b --factory-startup -P tools/art/tiles.py -- <out folder> [name ...]
"""
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from blend import *  # noqa: E402,F403


def pick(rng, n, *colors, vary=0.14):
    pal = np.stack([srgb(*c) for c in colors])
    c = pal[rng.integers(0, len(pal), n)]
    return (c * (1 + rng.normal(size=(n, 1)) * vary) * (1 + rng.normal(size=(n, 3)) * vary * 0.35)).clip(0.003, 1).astype(F)


def mixc(a, b, t):
    return a + (b - a) * t[..., None]


def soil(dark, light, seed, amp):
    def height(u, v):
        return amp * fbm(u, v, 3, 3, 6, seed) + amp * 0.12 * fbm(u, v, 60, 60, 4, seed + 5, 0.7)

    def color(u, v, h):
        t = np.clip(0.5 + fbm(u, v, 6, 6, 6, seed + 9, 0.62) * 1.3, 0, 1)
        return mixc(srgb(*dark), srgb(*light), t)

    return height, color


def meadow(folder):
    T = 2.0
    rng = np.random.default_rng(1)
    mat, show = map_material(0.10)
    hf, cf = soil((40, 40, 20), (74, 72, 36), 11, 0.022)
    ground(T, 500, hf, cf, 0.95, mat)
    at = lambda p: hf(np.mod(p[:, 0] / T + 0.5, 1).astype(F), np.mod(p[:, 1] / T + 0.5, 1).astype(F))
    n = 42000
    p = (rng.random((n, 2)) - 0.5).astype(F) * T
    u, v = p[:, 0] / T + 0.5, p[:, 1] / T + 0.5
    flow = fbm(u, v, 4, 4, 3, 21) * 5
    clump = fbm(u, v, 9, 9, 4, 22)
    lush = fbm(u, v, 3, 3, 4, 23)
    root = np.column_stack([p, at(p) - 0.004]).astype(F)
    base = mixc(pick(rng, n, (44, 62, 22), (54, 74, 26), (38, 58, 24)), pick(rng, n, (70, 78, 34)), np.clip(0.25 - lush, 0, 1).astype(F))
    tip = mixc(pick(rng, n, (98, 138, 46), (118, 152, 56), (84, 126, 42), (130, 158, 64)), pick(rng, n, (150, 160, 74), (164, 164, 82)), np.clip(0.12 - lush * 0.9, 0, 0.6).astype(F))
    dry = rng.random(n) < 0.035
    base[dry], tip[dry] = pick(rng, dry.sum(), (150, 128, 78)), pick(rng, dry.sum(), (206, 186, 130), (190, 164, 108))
    root, yaw, lean, curl, L, W, tw, base, tip = wrapped(T, 0.14, root, (flow + rng.normal(size=n) * 0.9).astype(F), (0.55 + rng.random(n) * 0.8).astype(F), (-1.2 + rng.random(n) * 0.9).astype(F), (0.05 + rng.random(n) * 0.06 + np.clip(clump, 0, 1) * 0.04).astype(F), (0.0028 + rng.random(n) * 0.0026).astype(F), (rng.normal(size=n) * 0.7).astype(F), base, tip)
    v_, f_, c_ = ribbons(root, yaw, lean, curl, L, W, tw, base, tip)
    mesh('blades', v_, f_, c_, 0.62, mat=mat)
    # Clover, in patches.
    m = 900
    q = (rng.random((m * 4, 2)) - 0.5).astype(F) * T
    keep = fbm(q[:, 0] / T + 0.5, q[:, 1] / T + 0.5, 5, 5, 3, 31) > 0.16
    q = q[keep][:m]
    m = len(q)
    q3 = np.column_stack([q, at(q) + 0.028 + rng.random(m) * 0.02]).astype(F)
    parts = []
    size = (0.009 + rng.random(m) * 0.007).astype(F)
    yaw = (rng.random(m) * 6.28).astype(F)
    colr = pick(rng, m, (66, 104, 40), (78, 116, 46), (60, 94, 40))
    q3, size, yaw, colr = wrapped(T, 0.05, q3, size, yaw, colr)
    for k in range(3):
        parts.append(leaves(rng, 'round', q3, rotations(yaw + k * 2.094, np.full(len(yaw), -0.12, F), rng.normal(size=len(yaw)) * 0.15), size, colr, 0.2, 0.5, 0.3, 10))
    v_, f_, c_ = join(parts)
    mesh('clover', v_, f_, c_, 0.55, mat=mat)
    camera(T)
    bake_tile(folder, 'meadow', T, show, ao_power=0.9)


def path(folder):
    T = 2.0
    rng = np.random.default_rng(2)
    mat, show = map_material(0.05)

    def hf(u, v):
        return 0.022 * fbm(u, v, 3, 3, 6, 41) + 0.0032 * fbm(u, v, 40, 40, 5, 42, 0.7)

    def cf(u, v, h):
        t = np.clip(0.5 + fbm(u, v, 5, 5, 7, 43, 0.62) * 1.2, 0, 1)
        g = np.clip(0.5 + fbm(u, v, 120, 120, 3, 44, 0.7), 0, 1)
        return mixc(srgb(128, 98, 68), srgb(188, 154, 112), t) * (0.8 + 0.4 * g)[..., None]

    ground(T, 900, hf, cf, 0.95, mat)
    at = lambda p: hf(np.mod(p[:, 0] / T + 0.5, 1).astype(F), np.mod(p[:, 1] / T + 0.5, 1).astype(F))
    tones = ((176, 160, 140), (150, 136, 122), (198, 178, 150), (128, 116, 108), (168, 138, 108), (208, 196, 178))
    for n, lo, hi, sub, sink in ((420, 0.008, 0.026, 3, 0.30), (3600, 0.0028, 0.0075, 2, 0.15), (16000, 0.0011, 0.0026, 1, 0.0)):
        p = (rng.random((n, 2)) - 0.5).astype(F) * T
        s = (lo + (hi - lo) * rng.random(n) ** 2.6).astype(F)
        q = np.column_stack([p, at(p) + s * (0.32 - sink)]).astype(F)
        c = pick(rng, n, *tones)
        q, s, c = wrapped(T, 0.04, q, s, c)
        v_, f_, c_ = pebbles(rng, q, s, c, sub)
        mesh(f'pebbles{sub}', v_, f_, c_, 0.72, mat=mat)
    n = 700
    p = (rng.random((n, 2)) - 0.5).astype(F) * T
    a = np.column_stack([p, at(p) + 0.003]).astype(F)
    c = pick(rng, n, (196, 172, 118), (164, 134, 86))
    a, yaw, L, c = wrapped(T, 0.05, a, (rng.random(n) * 6.28).astype(F), (0.012 + rng.random(n) * 0.035).astype(F), c)
    k = len(a)
    v_, f_, c_ = ribbons(a, yaw, np.full(k, 0.05, F), (rng.normal(size=k) * 0.12).astype(F), L, np.full(k, 0.0018, F), np.zeros(k, F), c, c)
    mesh('straw', v_, f_, c_, 0.8, mat=mat)
    camera(T)
    bake_tile(folder, 'path', T, show)


def litter(folder):
    """An autumn floor of fallen leaves."""
    T = 2.0
    rng = np.random.default_rng(3)
    mat, show = map_material(0.09)
    hf, cf = soil((44, 32, 22), (88, 66, 44), 51, 0.03)
    ground(T, 500, hf, cf, 0.95, mat)
    at = lambda p: hf(np.mod(p[:, 0] / T + 0.5, 1).astype(F), np.mod(p[:, 1] / T + 0.5, 1).astype(F))
    for kind, n, pal in (('beech', 1500, ((178, 98, 34), (206, 138, 48), (150, 82, 36), (196, 116, 42))), ('oak', 900, ((156, 92, 48), (184, 118, 62), (128, 74, 40))), ('round', 420, ((224, 176, 58), (232, 152, 52), (208, 92, 44)))):
        p = (rng.random((n, 2)) - 0.5).astype(F) * T
        q = np.column_stack([p, at(p) + 0.006 + rng.random(n) * 0.034]).astype(F)
        s = (0.06 + rng.random(n) * 0.055).astype(F)
        c = pick(rng, n, *pal, vary=0.2)
        tip = c * np.array([0.72, 0.5, 0.5], F)
        q, s, c, tip = wrapped(T, 0.14, q, s, c, tip)
        k = len(q)
        r = rotations(rng.random(k) * 6.28, rng.normal(size=k) * 0.22, rng.normal(size=k) * 0.3)
        v_, f_, c_ = leaves(rng, kind, q, r, s, c, 0.6, 0.8, 0.22, 18, tip)
        mesh(kind, v_, f_, c_, 0.6, mat=mat)
    n = 160
    p = (rng.random((n, 2)) - 0.5).astype(F) * T
    a = np.column_stack([p, at(p) + 0.03]).astype(F)
    c = pick(rng, n, (92, 70, 52), (70, 54, 42))
    a, yaw, L, c = wrapped(T, 0.2, a, (rng.random(n) * 6.28).astype(F), (0.06 + rng.random(n) * 0.14).astype(F), c)
    k = len(a)
    v_, f_, c_ = ribbons(a, yaw, np.zeros(k, F), (rng.normal(size=k) * 0.3).astype(F), L, np.full(k, 0.005, F), np.zeros(k, F), c, c, taper=6)
    mesh('twigs', v_, f_, c_, 0.8, mat=mat)
    camera(T)
    bake_tile(folder, 'litter', T, show)


def moss(folder):
    T = 0.7
    rng = np.random.default_rng(4)
    mat, show = map_material(0.02)

    def hf(u, v):
        a = fbm(u, v, 6, 6, 3, 61)
        return 0.020 * a + 0.010 * np.abs(perlin(u, v, 17, 17, 62)) ** 0.7

    ground(T, 500, hf, lambda u, v, h: mixc(srgb(34, 42, 16), srgb(58, 66, 26), np.clip(0.5 + h * 30, 0, 1)), 0.95, mat)
    at = lambda p: hf(np.mod(p[:, 0] / T + 0.5, 1).astype(F), np.mod(p[:, 1] / T + 0.5, 1).astype(F))
    n = 26000
    p = (rng.random((n, 2)) - 0.5).astype(F) * T
    u, v = p[:, 0] / T + 0.5, p[:, 1] / T + 0.5
    warm = np.clip(0.5 + fbm(u, v, 4, 4, 4, 63) * 1.3, 0, 1).astype(F)
    z = at(p) - 0.001
    base = mixc(pick(rng, n, (48, 60, 20)), pick(rng, n, (70, 76, 26)), warm)
    tip = mixc(pick(rng, n, (104, 128, 44), (92, 118, 42)), pick(rng, n, (168, 172, 66), (186, 182, 82)), warm)
    parts = []
    for k in range(7):
        a = np.column_stack([p + rng.normal(size=(n, 2)) * 0.0004, z]).astype(F)
        q, yaw, lean, curl, L, W, tw, b, t = wrapped(T, 0.02, a, (rng.random(n) * 0.5 + k * 0.9).astype(F), (0.5 + rng.random(n) * 0.7).astype(F), (-0.9 + rng.random(n) * 0.6).astype(F), (0.0032 + rng.random(n) * 0.003).astype(F), (0.0009 + rng.random(n) * 0.0006).astype(F), np.zeros(n, F), base, tip)
        parts.append(ribbons(q, yaw, lean, curl, L, W, tw, b, t, 3))
    v_, f_, c_ = join(parts)
    mesh('sprigs', v_, f_, c_, 0.75, mat=mat)
    camera(T)
    bake_tile(folder, 'moss', T, show)


def knit(folder):
    """Stocking stitch from real yarn: loops through loops, three plies, loose fibres. Neutral, to be dyed."""
    nx, ny = 12, 16
    T = 0.12
    w, hgt = T / nx, T / ny
    rng = np.random.default_rng(5)
    mat, show = map_material(0.006)
    R = w * 0.235
    parts, spine = [], []
    per = 48
    for r in range(-2, ny + 2):
        t = np.arange(-per, (nx + 1) * per + 1) / per * 2 * np.pi
        jit = np.sin(t / nx * (1 + r % 3) + r * 2.1) * 0.02
        x = w * (t / (2 * np.pi)) + w * 0.235 * np.sin(2 * t) + jit * w
        y = hgt * (r + 0.5) - np.cos(t) * hgt * 0.98
        z = -np.cos(2 * t) * R * 0.92 + np.cos(t) * R * 0.1
        # The two legs of each stitch lie on top, the bends behind.
        path = np.stack([x - T / 2, y - T / 2, z], -1).astype(F)
        rm = np.mod(r, ny)
        tone = 0.74 + 0.10 * np.sin(rm * 12.9) * 0.4 + 0.04 * np.sin(t * 3.7 / nx * 2 + rm)
        parts.append(tube(path, R * (1 + 0.05 * np.sin(t * 5 / nx + rm * 3)), np.repeat(tone[:, None], 3, 1), 26, 4, 2 * np.pi / (w * 1.25)))
        spine.append(path)
    v_, f_, c_ = join(parts)
    mesh('yarn', v_, f_, c_, 0.92, mat=mat)
    sp = np.concatenate(spine)
    n = 52000
    a = sp[rng.integers(0, len(sp), n)]
    th = rng.random(n) * 6.28
    a = a + np.stack([np.cos(th) * R * 0.9, rng.normal(size=n) * R * 0.5, np.sin(th) * R * 0.9], -1)
    k = len(a)
    c = np.repeat((0.72 + rng.random((k, 1)) * 0.22), 3, 1).astype(F)
    v_, f_, c_ = ribbons(a.astype(F), (rng.random(k) * 6.28).astype(F), (rng.random(k) * 1.0 - 0.2).astype(F), (rng.normal(size=k) * 2.4).astype(F), (0.0012 + rng.random(k) ** 2 * 0.0034).astype(F), np.full(k, 0.000055, F), np.zeros(k, F), c, c, 6, 0, 9)
    mesh('fuzz', v_, f_, c_, 0.95, mat=mat)
    camera(T, 1.0)
    bake_tile(folder, 'knit', T, show, spp=128, normal_strength=0.9)


def wicker(folder):
    T = 0.4
    n = 16
    rng = np.random.default_rng(6)
    mat, show = map_material(0.03)
    parts = []
    s = np.linspace(-0.6, 0.6, 400)
    step = T / n
    for i in range(-1, n + 1):
        x = (i + 0.5) * step - T / 2
        c = srgb(150, 112, 68) * (0.8 + 0.3 * abs(math.sin(np.mod(i, n) * 7.3)))
        parts.append(tube(np.stack([np.full(400, x), s * T, np.zeros(400)], -1), 0.0042, c, 10))
    rows = 34
    dy = T / rows
    for j in range(-2, rows + 2):
        y = (j + 0.5) * dy - T / 2
        k = np.mod(j, rows)
        sign = 1 if k % 2 else -1
        z = sign * 0.0068 * np.cos((s * T + T / 2) / step * np.pi)
        yy = y + 0.0009 * np.sin(s * 6.283 * 3 + k)
        c = pick(np.random.default_rng(100 + int(k)), 1, (206, 164, 104), (186, 142, 84), (220, 182, 124))[0]
        grain = 1 + 0.12 * np.sin(s * 6.283 * 5 + k * 3)
        parts.append(tube(np.stack([s * T, np.broadcast_to(yy, s.shape), z], -1), 0.0058, c[None] * grain[:, None], 12))
    v_, f_, c_ = join(parts)
    mesh('wicker', v_, f_, c_, 0.6, mat=mat)
    camera(T, 1.0)
    bake_tile(folder, 'wicker', T, show)


def straw(folder):
    """Thatch and hay: straws lying along v."""
    T = 1.0
    rng = np.random.default_rng(7)
    mat, show = map_material(0.05)
    ground(T, 60, lambda u, v: np.full(u.shape, -0.02, F), lambda u, v, h: np.broadcast_to(srgb(70, 50, 28), (*u.shape, 3)), 0.95, mat)
    n = 9000
    p = (rng.random((n, 2)) - 0.5).astype(F) * T
    a = np.column_stack([p, rng.random(n) * 0.022 - 0.015]).astype(F)
    c = pick(rng, n, (214, 182, 116), (196, 160, 92), (228, 200, 140), (170, 134, 78))
    q, yaw, L, c, W = wrapped(T, 0.45, a, (np.pi / 2 + rng.normal(size=n) * 0.13).astype(F), (0.16 + rng.random(n) * 0.24).astype(F), c, (0.0035 + rng.random(n) * 0.0028).astype(F))
    k = len(q)
    v_, f_, c_ = ribbons(q, yaw, (rng.normal(size=k) * 0.03).astype(F), (rng.normal(size=k) * 0.05).astype(F), L, W, np.zeros(k, F), c * 0.92, c, 4, -0.7, 12)
    mesh('straws', v_, f_, c_, 0.7, mat=mat)
    camera(T)
    bake_tile(folder, 'straw', T, show)


if __name__ == '__main__':
    a = args()
    out = Path(a[0])
    out.mkdir(parents=True, exist_ok=True)
    for name in a[1:] or ['meadow', 'path', 'litter', 'moss', 'knit', 'wicker', 'straw']:
        reset()
        globals()[name](out)
