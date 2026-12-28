"""
Photorealistic tileable materials computed from height fields (numpy + scipy).

    python tools/art/textures.py <out folder> [name ...]

Each material gives <name>_a.png (albedo), <name>_n.png (normal x, normal y, roughness)
and <name>_h.png (occlusion, height, 0). Row 0 of an image is v = 0. Everything repeats.
"""
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.spatial import cKDTree

N = 2048      # working size
OUT = 1024    # saved size
F = np.float32


# ─────────────────────────────── noise that repeats
def grid():
    c = (np.arange(N, dtype=F) + 0.5) / N
    return np.meshgrid(c, c)  # u along columns, v along rows


def perlin(u, v, fx, fy, seed):
    rng = np.random.default_rng(seed)
    a = rng.random((fy, fx), dtype=F) * 2 * np.pi
    gx, gy = np.cos(a), np.sin(a)
    x, y = u * fx, v * fy
    x0, y0 = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    dx, dy = (x - x0).astype(F), (y - y0).astype(F)
    sx, sy = dx * dx * dx * (dx * (dx * 6 - 15) + 10), dy * dy * dy * (dy * (dy * 6 - 15) + 10)
    x0 %= fx
    y0 %= fy
    x1, y1 = (x0 + 1) % fx, (y0 + 1) % fy
    n00 = gx[y0, x0] * dx + gy[y0, x0] * dy
    n10 = gx[y0, x1] * (dx - 1) + gy[y0, x1] * dy
    n01 = gx[y1, x0] * dx + gy[y1, x0] * (dy - 1)
    n11 = gx[y1, x1] * (dx - 1) + gy[y1, x1] * (dy - 1)
    a0 = n00 + sx * (n10 - n00)
    a1 = n01 + sx * (n11 - n01)
    return (a0 + sy * (a1 - a0)) * 1.5


def fbm(u, v, fx, fy, octaves, seed, gain=0.5, ridged=False):
    out = np.zeros_like(u, dtype=F)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        if fx * 2**o > N // 2 or fy * 2**o > N // 2:
            break
        n = perlin(u, v, fx * 2**o, fy * 2**o, seed + o * 17)
        out += amp * ((1 - np.abs(n) * 2) if ridged else n)
        total += amp
        amp *= gain
    return out / total


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def col(*rgb):
    """An sRGB colour as linear light."""
    c = np.array(rgb, dtype=F) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def cmix(a, b, t):
    t = t[..., None]
    return a * (1 - t) + b * t


def cells(u, v, grid_, metric=(1.0, 1.0), k=0, round_=0.0):
    """Voronoi on a torus, from a jittered grid: id of the cell, distance to its border, offset from its centre."""
    pts, nx, ny = grid_
    px, py = (pts[:, 0].reshape(ny, nx) * nx).astype(F), (pts[:, 1].reshape(ny, nx) * ny).astype(F)
    mx, my = metric[0] / nx, metric[1] / ny
    x, y = np.mod(u, 1) * nx, np.mod(v, 1) * ny
    cx, cy = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)

    def at(gx, gy):
        ix, iy = np.mod(gx, nx), np.mod(gy, ny)
        return (px[iy, ix] + (gx - ix) - x) * mx, (py[iy, ix] + (gy - iy) - y) * my, iy * nx + ix

    best, bx, by, bi = np.full(x.shape, 1e9, F), None, None, None
    for oy in (-1, 0, 1):
        for ox in (-1, 0, 1):
            dx, dy, i = at(cx + ox, cy + oy)
            d = dx * dx + dy * dy
            if bx is None:
                bx, by, bi, best = dx.copy(), dy.copy(), i.copy(), d
                continue
            m = d < best
            best = np.where(m, d, best)
            bx, by, bi = np.where(m, dx, bx), np.where(m, dy, by), np.where(m, i, bi)
    hx, hy = np.round((x * mx + bx) / mx - px.reshape(-1)[bi]).astype(np.int32), np.round((y * my + by) / my - py.reshape(-1)[bi]).astype(np.int32)
    gx, gy = np.mod(bi, nx) + hx, bi // nx + hy
    edge = np.full(x.shape, 1e9, F)
    acc = np.zeros(x.shape, F)
    for oy in (-1, 0, 1):
        for ox in (-2, -1, 0, 1, 2) if oy else (-1, 1):
            dx, dy, _ = at(gx + ox, gy + oy)
            ex, ey = dx - bx, dy - by
            ln = np.maximum(np.sqrt(ex * ex + ey * ey), 1e-9)
            d = ((dx + bx) * 0.5 * ex + (dy + by) * 0.5 * ey) / ln
            edge = np.minimum(edge, d)
            if round_:
                acc += np.exp(-d / round_)
    if round_:
        edge = -round_ * np.log(np.maximum(acc, 1e-12))
    return bi, edge.astype(F), (-bx).astype(F), (-by).astype(F)


def scattered(u, v, points):
    """The nearest of a few loose points: id, offset."""
    tree = cKDTree(points, boxsize=1.0)
    _, i = tree.query(np.stack([u.ravel(), v.ravel()], 1), k=1)
    i = i.reshape(u.shape)
    wrap = lambda d: d - np.round(d)
    return i, wrap(u - points[i, 0]).astype(F), wrap(v - points[i, 1]).astype(F)


def facets(u, v, nx, ny, seed, lift=1.0, tilt=1.0, metric=(1.0, 1.0)):
    """Broken faces: every cell is a plane with its own height and slant (roughly -1..1)."""
    rng = np.random.default_rng(seed)
    i, _, ox, oy = cells(u, v, jittered(nx, ny, 0.95, seed, True), metric)
    r = (rng.random((nx * ny, 3)) * 2 - 1).astype(F)
    return r[i, 0] * lift + (r[i, 1] * ox * nx / metric[0] + r[i, 2] * oy * ny / metric[1]) * tilt, i


def speckle(seed, sigma=0.8):
    n = nd.gaussian_filter(np.random.default_rng(seed).standard_normal((N, N)).astype(F), sigma, mode='wrap')
    return n / n.std() * 0.33


def jittered(nx, ny, jitter, seed, stagger=False):
    rng = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(nx), np.arange(ny))
    sx = gx + 0.5 + (0.5 * (gy % 2) if stagger else 0) + (rng.random(gx.shape) - 0.5) * jitter
    sy = gy + 0.5 + (rng.random(gx.shape) - 0.5) * jitter
    return np.stack([(sx / nx).ravel(), (sy / ny).ravel()], 1), nx, ny


def blur(h, r):
    return nd.gaussian_filter(h, r, mode='wrap')


def occlusion(h, metres, strength=1.0):
    """Hollows get less light, at several scales. h in metres."""
    px = metres / N
    ao = np.ones_like(h)
    for r in (3, 8, 20, 48):
        d = (blur(h, r) - h) / (r * px)
        ao *= 1 - np.clip(d * 0.75 * strength, 0, 0.6)
    return np.clip(ao, 0, 1)


def save(folder, name, metres, albedo, h, rough, ao=None, ao_strength=1.0):
    """h in metres; albedo linear."""
    h = h.astype(F)
    px = metres / N
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px)
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px)
    nz = 1 / np.sqrt(gx * gx + gy * gy + 1)
    nx, ny = -gx * nz, -gy * nz
    ao = occlusion(h, metres, ao_strength) if ao is None else ao
    lo, hi = np.percentile(h, 0.3), np.percentile(h, 99.7)
    hh = np.clip((h - lo) / max(hi - lo, 1e-6), 0, 1)
    k = N // OUT
    down = lambda x: x.reshape(OUT, k, OUT, k, *x.shape[2:]).mean((1, 3))
    a = np.clip(down(np.broadcast_to(albedo, (N, N, 3)).astype(F)), 0, 1)
    srgb = np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)
    rough = np.broadcast_to(np.asarray(rough, dtype=F), h.shape)
    to8 = lambda x: np.clip(np.round(x * 255), 0, 255).astype(np.uint8)
    Image.fromarray(to8(srgb)).save(folder / f'{name}_a.png')
    Image.fromarray(to8(np.stack([down(nx) * 0.5 + 0.5, down(ny) * 0.5 + 0.5, down(rough)], -1))).save(folder / f'{name}_n.png')
    Image.fromarray(to8(np.stack([down(ao), down(hh), np.zeros((OUT, OUT), F)], -1))).save(folder / f'{name}_h.png')
    print(f'{name}: height {(hi - lo) * 1000:.0f} mm, albedo {srgb.mean((0, 1)).round(2)}', flush=True)


# ─────────────────────────────── stone
def rock(folder):
    """A cliff: beds of broken blocks, faces on faces."""
    T = 4.0
    u, v = grid()
    w1, w2 = fbm(u, v, 4, 4, 6, 11), fbm(u, v, 4, 4, 6, 12)
    uw, vw = u + w1 * 0.035, v + w2 * 0.022 + 0.018 * np.sin(2 * np.pi * u)
    f1, i1 = facets(uw, vw, 4, 9, 13, 1.0, 0.9, (1, 2.0))
    f2, i2 = facets(uw + w2 * 0.02, vw, 9, 19, 14, 0.8, 1.1, (1, 1.8))
    f3, _ = facets(uw + w1 * 0.02, vw + w2 * 0.015, 26, 40, 15, 0.7, 1.2, (1, 1.4))
    f4, _ = facets(uw, vw, 74, 96, 16, 0.6, 1.2, (1, 1.3))
    rid = fbm(uw, vw, 9, 14, 6, 21, 0.55, True)
    fine = fbm(u, v, 60, 70, 5, 31, 0.7)
    gr = speckle(32)
    beds = perlin(np.zeros_like(u), vw, 1, 14, 33) + 0.6 * perlin(np.zeros_like(u), vw, 1, 37, 34)
    h = 0.085 * f1 + 0.040 * f2 + 0.013 * f3 + 0.0042 * f4 + 0.03 * rid + 0.035 * beds + 0.05 * w1
    h = blur(h, 1.6) * 0.75 + h * 0.25 + 0.004 * fine + 0.0012 * gr
    cav = np.clip((blur(h, 18) - h) / 0.03, -1, 1)
    cav2 = np.clip((blur(h, 5) - h) / 0.006, -1, 1)
    rng = np.random.default_rng(35)
    tone = rng.random(9 * 19).astype(F)[i2]
    c = cmix(col(146, 128, 110), col(176, 152, 124), smooth(-0.5, 0.5, beds + w2))
    c = cmix(c, col(122, 114, 110), smooth(0.55, 0.95, tone) * 0.7)
    c = cmix(c, col(190, 150, 108), smooth(0.1, 0.5, fbm(u, v, 5, 3, 6, 36)) * 0.45)
    c = c * (0.86 + 0.28 * tone)[..., None]
    c = cmix(c, col(206, 188, 162), np.clip(-cav2, 0, 1) * 0.5)
    c = cmix(c, col(58, 47, 42), np.clip(cav, 0, 1) * 0.62)
    c = cmix(c, col(48, 38, 34), np.clip(cav2, 0, 1) * 0.6)
    streak = smooth(0.05, 0.4, perlin(u + w1 * 0.01, v, 40, 2, 37) + w2 * 0.6)
    c = cmix(c, col(88, 78, 72), streak * 0.35)
    li = smooth(0.14, 0.3, fbm(u, v, 9, 9, 7, 77, 0.6)) * smooth(-0.2, 0.3, fbm(u, v, 50, 50, 4, 78, 0.65))
    c = cmix(c, cmix(col(182, 176, 140), col(142, 148, 104), smooth(-0.2, 0.2, w1)), li * 0.6)
    c = c * (1 + fine * 0.32 + gr * 0.22)[..., None]
    save(folder, 'rock', T, c, h, 0.88 + fine * 0.1 - np.clip(-cav2, 0, 1) * 0.08, ao_strength=0.8)


def stones(folder, name, T, pts, metric, gap, dome, seed, palette, mortar, face, rough, moss=0.0, split=0.0):
    u, v = grid()
    w1, w2 = fbm(u, v, 9, 9, 6, seed + 1, 0.58), fbm(u, v, 9, 9, 6, seed + 2, 0.58)
    n = len(pts[0])
    rng = np.random.default_rng(seed)
    cid, e, ox, oy = cells(u + w1 * 0.011, v + w2 * 0.011, pts, metric, 6, 0.0075)
    e = e * T  # metres
    fine = fbm(u, v, 56, 56, 6, seed + 3, 0.7)
    gr, gr2 = speckle(seed + 21), speckle(seed + 22, 2.2)
    mid = fbm(u, v, 14, 14, 6, seed + 4, 0.55)
    rid = fbm(u, v, 18, 18, 5, seed + 5, 0.55, True)
    f2 = facets(u + w1 * 0.02, v + w2 * 0.02, 22, 30, seed + 11, 0.8, 1.2)[0]
    f3 = facets(u + w2 * 0.015, v + w1 * 0.015, 58, 70, seed + 12, 0.7, 1.2)[0]
    inside = smooth(gap * 0.35, gap * 1.6, e + fine * 0.005)
    prof = 1 - np.exp(-np.maximum(e - gap * 0.4, 0) / dome)
    tilt = (rng.random((n, 2)) - 0.5).astype(F) * 0.18
    lift = rng.random(n).astype(F)
    rock_ = mid * 0.5 + rid * 0.3 + split * (f2 * 0.42 + f3 * 0.16)
    rock_ = blur(rock_, 1.4) * 0.6 + rock_ * 0.4
    h = inside * (prof * dome * 0.95 + lift[cid] * 0.012 + (tilt[cid, 0] * ox + tilt[cid, 1] * oy) * T * 0.5 + face * rock_ + 0.0018 * fine + 0.0004 * gr)
    m = fbm(u, v, 60, 60, 5, seed + 6, 0.7)
    h = h + (1 - inside) * (0.0032 * m + 0.0006 * gr + 0.002)
    cav = np.clip((blur(h, 6) - h) / 0.0022, -1, 1) * inside
    pal = np.stack([col(*c) for c in palette])
    pick = rng.integers(0, len(pal), n)
    shade = (0.76 + rng.random(n) * 0.42).astype(F)
    c = pal[pick[cid]] * shade[cid][..., None]
    c = c * (1 + mid * 0.3 + fine * 0.34 + gr * 0.26 + gr2 * 0.12)[..., None]
    c = c * (1 + np.stack([w1 * 0.16, w1 * 0.03, -w1 * 0.16], -1))
    worn = np.clip(-cav, 0, 1)
    c = cmix(c, np.clip(c * 1.5 + 0.03, 0, 1), worn * 0.45)
    c = cmix(c, c * 0.38, np.clip(cav, 0, 1) * 0.75)
    c = cmix(c, col(70, 57, 45), (1 - smooth(gap * 0.8, gap * 4.4, e + fine * 0.008)) * 0.55)
    mo = col(*mortar) * (1 + m * 0.6 + gr * 0.4)[..., None]
    c = cmix(mo, c, inside)
    if moss:
        g = smooth(0.0, 0.3, fbm(u, v, 6, 6, 5, seed + 8) + 0.12) * (1 - smooth(gap * 0.7, gap * 3.4, e + fine * 0.012))
        tuft = fbm(u, v, 90, 90, 4, seed + 9, 0.7) + gr2 * 0.6
        c = cmix(c, cmix(col(50, 64, 26), col(108, 122, 50), smooth(-0.4, 0.5, tuft)), g * moss)
        h = h + g * moss * (0.006 + 0.004 * tuft)
    save(folder, name, T, c, h, rough + (1 - inside) * 0.1 + fine * 0.14 - worn * 0.1 + gr * 0.05)


def stonewall(folder):
    pts = jittered(5, 9, 0.82, 41, True)
    stones(folder, 'stonewall', 2.4, pts, (1.0, 1.55), 0.011, 0.022, 41, [(158, 144, 126), (180, 158, 128), (136, 128, 120), (170, 140, 108), (124, 118, 116), (188, 172, 146)], (170, 156, 136), 0.017, 0.84, split=1.0)


def cobble(folder):
    pts = jittered(11, 13, 0.55, 51, True)
    stones(folder, 'cobble', 2.0, pts, (1.0, 1.12), 0.010, 0.030, 51, [(150, 142, 134), (168, 156, 140), (132, 126, 124), (178, 162, 142), (142, 134, 122)], (92, 76, 58), 0.007, 0.66, moss=0.9, split=0.35)


def brick(folder):
    T = 1.0
    u, v = grid()
    rows, cols = 12, 4
    wx, wy = fbm(u, v, 12, 12, 5, 61), fbm(u, v, 12, 12, 5, 62)
    fine = fbm(u, v, 64, 64, 5, 63, 0.62)
    y = v * rows + wy * 0.05
    r = np.floor(y)
    x = u * cols + 0.5 * np.mod(r, 2) + wx * 0.02
    b = np.floor(x)
    fy, fx = y - r, x - b
    bw, bh = T / cols, T / rows
    ex = np.minimum(fx, 1 - fx) * bw
    ey = np.minimum(fy, 1 - fy) * bh
    # Rounded, chipped corners.
    rr = 0.010
    qx, qy = np.maximum(rr + 0.0045 - ex, 0), np.maximum(rr + 0.0045 - ey, 0)
    e = rr - np.hypot(qx, qy) + np.minimum(np.maximum(ex, ey), 0) * 0
    e = np.where((qx == 0) & (qy == 0), np.minimum(ex, ey) - 0.0045, np.where((qx > 0) & (qy > 0), e, np.minimum(ex, ey) - 0.0045))
    chip = smooth(0.1, 0.42, fbm(u, v, 22, 22, 4, 64)) * 0.008
    inside = smooth(0, 0.004, e - chip * (e < 0.012) + fine * 0.002)
    rng = np.random.default_rng(65)
    k = (np.mod(r, rows) * cols + np.mod(b, cols)).astype(int)
    shade, hue, lift = rng.random(rows * cols), rng.random(rows * cols), rng.random(rows * cols)
    pal = np.stack([col(176, 92, 62), col(196, 112, 74), col(150, 74, 52), col(206, 132, 92), col(128, 70, 56)])
    c = pal[(hue[k] * 4.99).astype(int)] * (0.8 + 0.4 * shade[k]).astype(F)[..., None]
    pores = smooth(0.25, 0.5, fbm(u, v, 110, 110, 3, 66, 0.7))
    c = c * (1 + fine * 0.6 - pores * 0.4)[..., None]
    c = cmix(c, col(214, 178, 146), smooth(0.2, 0.5, fbm(u, v, 5, 5, 5, 67)) * 0.28)
    c = cmix(c, col(52, 40, 36), smooth(0.25, 0.6, fbm(u, v, 4, 4, 6, 68)) * 0.45)
    m = fbm(u, v, 80, 80, 4, 69, 0.7)
    c = cmix(col(186, 172, 152) * (1 + m * 0.5)[..., None], c, inside)
    h = inside * (0.0085 + lift[k].astype(F) * 0.0035 + 0.0016 * fine + 0.001 * wx * 4 - pores * 0.0012) + (1 - inside) * 0.0022 * (1 + m)
    save(folder, 'brick', T, c, h, 0.88 + fine * 0.08)


# ─────────────────────────────── wood
def wood_grain(x, y, u, v, px, pz, ring, seed):
    """Growth rings cut by a board: x, y in metres across and along; pith at (px, pz)."""
    wob = fbm(u, v, 2, 1, 4, seed) * 0.055 + fbm(u, v, 9, 2, 4, seed + 1) * 0.008
    dep = pz * (1 + 0.9 * fbm(u, v, 1, 2, 3, seed + 2))
    r = np.sqrt((x - px + wob) ** 2 + dep**2)
    t = r / ring + fbm(u, v, 6, 2, 3, seed + 3) * 0.5
    s = t - np.floor(t)
    late = smooth(0.35, 0.9, s) * (1 - smooth(0.93, 1.0, s))
    return late, r


def planks(folder, name='planks', T=2.0, boards=10, gap=0.0045, weather=0.5, seed=71, nails=True, joints=True):
    u, v = grid()
    x = u * boards
    b = np.floor(x).astype(int)
    fx = x - b
    rng = np.random.default_rng(seed)
    bw = T / boards
    joint = rng.random(boards)  # where each board ends
    c = np.zeros((N, N, 3), F)
    h = np.zeros((N, N), F)
    fibre = perlin(u, v, 820, 9, seed + 5) * 0.6 + perlin(u, v, 410, 5, seed + 6) * 0.6
    pore = smooth(0.42, 0.6, perlin(u, v, 512, 26, seed + 7))
    rough = np.zeros((N, N), F)
    pal = [(col(176, 128, 82), col(112, 70, 40)), (col(190, 142, 96), col(126, 82, 50)), (col(160, 112, 72), col(96, 60, 36)), (col(198, 156, 110), col(140, 96, 60))]
    for i in range(boards):
        m = b == i
        if not m.any():
            continue
        cols_ = slice(int(i * N / boards), int(np.ceil((i + 1) * N / boards)) + 1)
        uu, vv = u[:, cols_], v[:, cols_]
        half = (np.mod(vv - joint[i], 1) > 0.5).astype(int) * joints
        k = i * 2 + half
        lateA, rA = wood_grain((uu * boards - i - 0.5) * bw, vv * T, uu, vv, (rng.random() - 0.5) * 0.16, 0.012 + rng.random() * 0.07, 0.0052 + rng.random() * 0.004, seed + 100 * i)
        lateB, rB = wood_grain((uu * boards - i - 0.5) * bw, vv * T, uu, vv, (rng.random() - 0.5) * 0.2, 0.02 + rng.random() * 0.09, 0.005 + rng.random() * 0.004, seed + 100 * i + 50)
        late = np.where(half == 0, lateA, lateB)
        # A knot or two.
        for _ in range(rng.integers(0, 3)):
            kx, ky, kr = (rng.random() - 0.5) * bw * 0.6, rng.random() * T, 0.008 + rng.random() * 0.012
            dx = (uu * boards - i - 0.5) * bw - kx
            dy = vv * T - ky
            dy -= np.round(dy / T) * T
            d = np.sqrt(dx**2 + (dy * 0.62) ** 2)
            kn = np.exp(-((d / (kr * 2.4)) ** 2))
            rings = 0.5 + 0.5 * np.sin(d / 0.0016)
            late = mix(late, rings, np.clip(kn * 1.4, 0, 1))
            late = np.where(d < kr * 0.55, 0.95, late)
        p = pal[rng.integers(0, len(pal))]
        q = pal[rng.integers(0, len(pal))]
        light = np.where(half[..., None] == 0, p[0], q[0])
        dark = np.where(half[..., None] == 0, p[1], q[1])
        tone = np.where(half == 0, 0.82 + rng.random() * 0.34, 0.82 + rng.random() * 0.34)
        cc = cmix(light, dark, np.clip(late * 0.85 + 0.0, 0, 1)) * tone[..., None]
        ey = np.abs(np.mod(vv - joint[i] + 0.25, 0.5) - 0.25) * T
        ex = np.minimum(uu * boards - i, i + 1 - uu * boards) * bw
        e = np.minimum(ex, ey) if joints else ex
        lift = np.where(half == 0, rng.random(), rng.random()) * 0.0035
        cup = ((uu * boards - i - 0.5) ** 2) * 0.006
        hh = (smooth(0.0, gap * 1.5, e - gap * 0.35) * 0.012) + lift + cup + late * 0.0009 * (0.6 + weather)
        cc = cmix(cc, col(38, 26, 18), (1 - smooth(gap * 0.2, gap * 2.6, e)) * 0.9)
        # Edges rubbed pale.
        cc = cmix(cc, np.clip(cc * 1.5 + 0.02, 0, 1), smooth(gap * 1.6, gap * 2.6, e) * (1 - smooth(gap * 2.6, gap * 5, e)) * 0.45)
        rr = 0.62 + late * 0.1
        if nails:
            for sy in (0.03, -0.03):
                for sx in (0.24, -0.24):
                    dx = (uu * boards - i - 0.5 - sx) * bw
                    dy = vv * T - (joint[i] * T + sy)
                    for off in (0, 0.5):
                        dd = dy - off * T
                        dd -= np.round(dd / T) * T
                        d = np.hypot(dx, dd)
                        head = 1 - smooth(0.0042, 0.0052, d)
                        stain = np.exp(-((d / 0.014) ** 2)) * 0.6
                        cc = cmix(cc, col(44, 30, 24), stain * (1 - head))
                        cc = cmix(cc, col(86, 74, 66), head)
                        hh = mix(hh, hh + 0.0006, head) - stain * 0.0004
                        rr = mix(rr, 0.45, head)
        mm = m[:, cols_]
        c[:, cols_][mm] = cc[mm]
        h[:, cols_][mm] = hh[mm]
        rough[:, cols_][mm] = rr[mm]
    c = c * (1 + fibre * 0.32 - pore * 0.35)[..., None]
    h = h + fibre * 0.00035 - pore * 0.0006
    if weather:
        g = smooth(-0.25, 0.5, fbm(u, v, 4, 4, 6, seed + 9)) * weather
        grey = c.mean(-1, keepdims=True) * col(236, 226, 212) * 1.5
        c = cmix(c, grey, g * 0.55)
        c = cmix(c, col(60, 48, 36), smooth(0.15, 0.5, fbm(u, v, 3, 5, 6, seed + 10)) * 0.35 * weather)
    save(folder, name, T, c, h, rough + fibre * 0.1 + weather * 0.12)


def timber(folder):
    """Solid wood without joints, for beams, furniture and tools."""
    planks(folder, 'timber', 1.0, 3, 0.0002, 0.15, 91, False, False)


def bark(folder):
    T = 1.0
    u, v = grid()
    w1, w2 = fbm(u, v, 5, 3, 5, 101), fbm(u, v, 5, 3, 5, 102)
    uw, vw = u + w1 * 0.05, v + w2 * 0.06
    cid, e, ox, oy = cells(uw, vw, jittered(11, 5, 0.9, 103, True), (1.0, 0.42), 5, 0.004)
    e2 = cells(uw + w2 * 0.03, vw, jittered(24, 20, 0.95, 104), (1.0, 0.75))[1]
    plate = smooth(0.0, 0.026, e)
    fib = fbm(u + w1 * 0.03, v, 60, 9, 5, 105, 0.6)
    fine = fbm(u, v, 70, 50, 5, 106, 0.65)
    crack = 1 - smooth(0, 0.006, e2)
    h = 0.030 * plate**0.8 + 0.006 * w1 + 0.0055 * fib * (0.4 + plate) + 0.002 * fine - 0.006 * crack * plate
    cav = np.clip((blur(h, 12) - h) / 0.006, -1, 1)
    c = cmix(col(116, 90, 70), col(154, 130, 108), smooth(-0.4, 0.4, fib + w2))
    c = cmix(c, col(186, 166, 142), np.clip(-cav, 0, 1) * 0.55)
    c = cmix(c, col(46, 32, 24), np.clip(cav, 0, 1) * 0.85)
    c = cmix(c, col(98, 62, 44), (1 - plate) * 0.6)
    li = smooth(0.12, 0.35, fbm(u, v, 6, 5, 6, 107)) * plate
    c = cmix(c, col(128, 138, 92), li * 0.45) * (1 + fine * 0.5)[..., None]
    save(folder, 'bark', T, c, h, 0.9 + fine * 0.06)


# ─────────────────────────────── walls, earth and cloth
def plaster(folder):
    T = 2.4
    u, v = grid()
    w = fbm(u, v, 4, 4, 6, 111)
    trowel = np.zeros((N, N), F)
    rng = np.random.default_rng(112)
    for i in range(5):
        a = rng.integers(2, 6)
        b = rng.integers(10, 26)
        s = perlin(u + w * 0.05, v + w * 0.05, int(a), int(b), 113 + i) if i % 2 else perlin(u + w * 0.05, v + w * 0.05, int(b), int(a), 113 + i)
        trowel += s * smooth(-0.1, 0.3, fbm(u, v, 3, 3, 2, 120 + i))
    fine = fbm(u, v, 90, 90, 5, 114, 0.66)
    pits = smooth(0.36, 0.55, fbm(u, v, 70, 70, 3, 115, 0.6))
    e = cells(u + w * 0.05, v + fbm(u, v, 4, 4, 6, 116) * 0.05, jittered(3, 3, 0.9, 117))[1]
    hair = (1 - smooth(0, 0.0011, e)) * smooth(0.0, 0.25, fbm(u, v, 3, 3, 3, 118))
    h = 0.006 * w + 0.0022 * trowel + 0.0006 * fine - 0.0016 * pits - 0.002 * hair
    c = cmix(col(238, 226, 206), col(222, 202, 174), smooth(-0.35, 0.45, w))
    c = cmix(c, col(196, 172, 142), smooth(0.1, 0.5, fbm(u, v, 3, 2, 6, 119)) * 0.4)
    c = c * (1 + trowel * 0.05 + fine * 0.07 - pits * 0.18 - hair * 0.35)[..., None]
    save(folder, 'plaster', T, c, h, 0.9 + trowel * 0.03, ao_strength=1.4)


def sand(folder):
    T = 2.0
    u, v = grid()
    w = fbm(u, v, 3, 3, 4, 131)
    rip = np.sin(2 * np.pi * (v * 17 + w * 2.6 + 0.8 * np.sin(2 * np.pi * u) * 0.4))
    grain = perlin(u, v, 900, 900, 132) * 0.6 + perlin(u, v, 600, 600, 133) * 0.6
    rng = np.random.default_rng(134)
    h = 0.0045 * (0.5 + 0.5 * rip) ** 1.4 * smooth(-0.4, 0.3, w) + 0.012 * w + 0.0005 * grain
    c = cmix(col(222, 194, 150), col(198, 164, 118), smooth(-0.4, 0.4, w + rip * 0.12)) * (1 + grain * 0.28)[..., None]
    # Small pebbles and bits of shell.
    pts = rng.random((230, 2))
    cid, ox, oy = scattered(u, v, pts)
    d = np.hypot(ox, oy) * T
    r = (0.004 + rng.random(230) ** 3 * 0.016).astype(F)[cid]
    dome = np.sqrt(np.clip(1 - (d / r) ** 2, 0, 1))
    pal = np.stack([col(168, 150, 132), col(236, 224, 206), col(120, 110, 104), col(204, 172, 140)])
    c = np.where((d < r)[..., None], pal[rng.integers(0, 4, 230)[cid]] * (0.85 + 0.3 * dome)[..., None], c)
    h = h + dome * r * 0.55
    c = cmix(c, col(120, 94, 64), np.where(d >= r, np.exp(-(((d - r) / 0.004) ** 2)), 0) * 0.35)
    save(folder, 'sand', T, c, h, 0.9 - (d < r) * 0.35)


def snow(folder):
    T = 2.0
    u, v = grid()
    w = fbm(u, v, 3, 3, 6, 141, 0.45)
    grain = perlin(u, v, 700, 700, 142)
    clump = fbm(u, v, 24, 24, 5, 143, 0.55)
    h = 0.03 * w + 0.004 * clump + 0.0006 * grain
    c = cmix(col(236, 242, 252), col(250, 251, 255), smooth(-0.3, 0.3, w + clump * 0.5)) * (1 + grain * 0.05)[..., None]
    save(folder, 'snow', T, c, h, 0.62 + clump * 0.2 + grain * 0.12)


def denim(folder):
    """A twill weave, neutral so that any colour can dye it."""
    T = 0.10
    u, v = grid()
    n = 64
    wob = fbm(u, v, 5, 5, 4, 151)
    x, y = u * n + wob * 0.25, v * n + wob * 0.2
    i, j = np.floor(x), np.floor(y)
    fx, fy = x - i - 0.5, y - j - 0.5
    over = np.mod(i + j, 4) < 2  # warp on top
    rng = np.random.default_rng(152)
    tw, tf = (rng.random(n) * 0.35 + 0.8).astype(F), (rng.random(n) * 0.35 + 0.8).astype(F)
    warp = np.sqrt(np.clip(1 - (fx * 1.9) ** 2, 0, 1))
    weft = np.sqrt(np.clip(1 - (fy * 1.9) ** 2, 0, 1))
    ply = 0.12 * np.sin((fx * 2 + y * 1.0) * 6.28)
    top = np.where(over, warp * (1 - 0.25 * (2 * fy) ** 2) + ply * warp, 0.72 * weft * (1 - 0.3 * (2 * fx) ** 2))
    fuzz = fbm(u, v, 220, 220, 3, 153, 0.7)
    h = 0.00042 * top + 0.00006 * fuzz + 0.0004 * wob
    s = np.where(over, tw[np.mod(i, n).astype(int)] * 0.92, tf[np.mod(j, n).astype(int)] * 1.12)
    fade = smooth(-0.2, 0.5, fbm(u, v, 2, 2, 5, 154))
    c = np.ones((N, N, 3), F) * (0.62 * s * (0.55 + 0.5 * top) * (1 + fuzz * 0.25) * (0.9 + 0.3 * fade))[..., None]
    save(folder, 'denim', T, c, h, 0.92 + fuzz * 0.05, ao_strength=0.7)


def leather(folder):
    T = 0.4
    u, v = grid()
    w1, w2 = fbm(u, v, 7, 7, 4, 161), fbm(u, v, 7, 7, 4, 162)
    e1 = cells(u + w1 * 0.02, v + w2 * 0.02, jittered(46, 46, 0.95, 163), (1, 1), 4, 0.0012)[1]
    e2 = cells(u, v, jittered(110, 110, 0.95, 164), (1, 1), 4)[1]
    crease = fbm(u + w2 * 0.05, v, 5, 5, 6, 165, 0.6, True)
    lines = smooth(0.62, 0.95, crease)
    h = 0.0010 * smooth(0, 0.006, e1) + 0.0004 * smooth(0, 0.003, e2) - 0.0011 * lines + 0.0015 * w1
    fine = fbm(u, v, 120, 120, 3, 166, 0.6)
    c = np.ones((N, N, 3), F) * (0.60 * (0.72 + 0.35 * smooth(0, 0.006, e1)) * (1 + w2 * 0.35 + fine * 0.12) * (1 - lines * 0.35))[..., None]
    save(folder, 'leather', T, c, h, 0.52 + (1 - smooth(0, 0.005, e1)) * 0.22 + w1 * 0.12)


def felt(folder):
    """Pressed wool: thousands of fibres."""
    T = 0.24
    rng = np.random.default_rng(171)
    S = N
    im = Image.new('F', (S * 1, S * 1), 0)
    acc = np.zeros((S, S), F)
    for layer in range(6):
        im = Image.new('L', (S, S), 0)
        d = ImageDraw.Draw(im)
        for _ in range(5200):
            x, y = rng.random(2) * S
            a = rng.random() * 6.283
            bend = (rng.random() - 0.5) * 0.09
            pts = []
            for s in range(9):
                pts.append((x, y))
                x += np.cos(a) * 14
                y += np.sin(a) * 14
                a += bend
            tone = int(120 + rng.random() * 135)
            for ox in (-S, 0, S):
                for oy in (-S, 0, S):
                    q = [(p[0] + ox, p[1] + oy) for p in pts]
                    xs, ys = [p[0] for p in q], [p[1] for p in q]
                    if max(xs) < 0 or min(xs) > S or max(ys) < 0 or min(ys) > S:
                        continue
                    d.line(q, fill=tone, width=3 if rng.random() < 0.7 else 5)
        f = np.asarray(im, dtype=F) / 255
        f = blur(f, 0.8)
        acc = np.maximum(acc * 0.86, f * (0.55 + layer * 0.09))
    u, v = grid()
    w = fbm(u, v, 5, 5, 5, 172)
    h = 0.0011 * acc + 0.0016 * w
    c = np.ones((N, N, 3), F) * (0.62 * (0.62 + 0.45 * acc) * (1 + w * 0.22))[..., None]
    save(folder, 'felt', T, c, h, 0.95, ao_strength=0.6)


def skin(folder):
    """Soft skin with faint pores, neutral: tinted per person."""
    T = 0.3
    u, v = grid()
    w = fbm(u, v, 5, 5, 5, 181)
    e = cells(u + w * 0.01, v, jittered(120, 120, 0.95, 182), (1, 1), 3)[1]
    pore = smooth(0.3, 0.5, perlin(u, v, 180, 180, 183))
    h = 0.00012 * smooth(0, 0.003, e) - 0.00012 * pore + 0.0006 * w
    c = np.ones((N, N, 3), F) * (0.86 * (1 + w * 0.07 - pore * 0.04))[..., None]
    c = c * (1 + np.stack([w * 0.05, -w * 0.02, -w * 0.03], -1))
    save(folder, 'skin', T, c, h, 0.5 + w * 0.1 + pore * 0.08, ao_strength=0.5)


def metal(folder):
    T = 0.8
    rng = np.random.default_rng(191)
    im = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(im)
    for _ in range(1500):
        x, y = rng.random(2) * N
        a = rng.normal(0, 0.5) if rng.random() < 0.6 else rng.random() * 6.28
        L = 20 + rng.random() ** 3 * 600
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                d.line([(x + ox, y + oy), (x + ox + np.cos(a) * L, y + oy + np.sin(a) * L)], fill=int(60 + rng.random() * 190), width=1)
    scr = blur(np.asarray(im, dtype=F) / 255, 0.7)
    u, v = grid()
    w = fbm(u, v, 4, 4, 6, 192)
    brush = perlin(u, v, 6, 700, 193) * 0.5 + perlin(u, v, 11, 1000, 194) * 0.5
    dent = fbm(u, v, 7, 7, 3, 195)
    tarn = smooth(0.0, 0.4, fbm(u, v, 5, 5, 6, 196))
    h = 0.0012 * dent - 0.00012 * scr + 0.00003 * brush
    c = np.ones((N, N, 3), F) * (0.80 * (1 - tarn * 0.32 + scr * 0.12 + w * 0.06))[..., None]
    save(folder, 'metal', T, c, h, np.clip(0.30 + tarn * 0.3 + scr * 0.12 + brush * 0.06 + w * 0.08, 0.08, 1), ao_strength=0.4)


def tiles(folder):
    """Hand-made glazed tiles, neutral white."""
    T = 1.0
    n = 8
    u, v = grid()
    wx, wy = fbm(u, v, 10, 10, 4, 201), fbm(u, v, 10, 10, 4, 202)
    x, y = u * n + wx * 0.03, v * n + wy * 0.03
    i, j = np.floor(x), np.floor(y)
    fx, fy = x - i - 0.5, y - j - 0.5
    e = (0.5 - np.maximum(np.abs(fx), np.abs(fy))) * T / n
    inside = smooth(0.0016, 0.0042, e)
    rng = np.random.default_rng(203)
    k = (np.mod(i, n) * n + np.mod(j, n)).astype(int)
    tilt = (rng.random((n * n, 2)) - 0.5) * 0.05
    shade, lift = rng.random(n * n).astype(F), rng.random(n * n).astype(F)
    wave = fbm(u, v, 18, 18, 3, 204)
    h = inside * (0.004 + lift[k] * 0.0012 + (tilt[k, 0] * fx + tilt[k, 1] * fy) * T / n + wave * 0.0009 - 0.0014 * np.exp(-e / 0.004)) + (1 - inside) * 0.0006 * perlin(u, v, 300, 300, 205)
    cloud = fbm(u, v, 14, 14, 5, 206)
    c = np.ones((N, N, 3), F) * ((0.74 + 0.2 * shade[k]) * (1 + cloud * 0.16))[..., None]
    c = cmix(c, col(210, 196, 172), np.exp(-e / 0.005) * 0.35)
    c = cmix(col(170, 156, 138) * (1 + perlin(u, v, 300, 300, 205) * 0.3)[..., None], c, inside)
    save(folder, 'tiles', T, c, h, mix(np.full((N, N), 0.92, F), 0.16 + cloud * 0.1, inside))


def marble(folder):
    T = 2.0
    u, v = grid()
    w1, w2 = fbm(u, v, 2, 2, 6, 211), fbm(u, v, 2, 2, 6, 212)
    r1 = np.abs(perlin(u + w1 * 0.22, v + w2 * 0.22, 3, 2, 213))
    r2 = np.abs(perlin(u + w2 * 0.16, v + w1 * 0.16, 7, 5, 214))
    v1, v2 = np.exp(-r1 / 0.03), np.exp(-r2 / 0.018)
    c = cmix(col(240, 236, 230), col(216, 210, 204), smooth(-0.2, 0.4, w1 + w2))
    c = cmix(c, col(128, 122, 122), v1 * 0.6 * smooth(-0.3, 0.3, w2))
    c = cmix(c, col(176, 152, 118), v2 * 0.35 * smooth(-0.1, 0.3, w1))
    speck = perlin(u, v, 500, 500, 215)
    save(folder, 'marble', T, c * (1 + speck * 0.05)[..., None], w1 * 0.0002, 0.2 + speck * 0.04 + v1 * 0.08, ao=np.ones((N, N), F))


ALL = [rock, stonewall, cobble, brick, planks, timber, bark, plaster, sand, snow, denim, leather, felt, skin, metal, tiles, marble]


def run(job):
    fn, folder = job
    globals()[fn](Path(folder))


if __name__ == '__main__':
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    names = sys.argv[2:] or [f.__name__ for f in ALL]
    if len(names) == 1:
        run((names[0], str(out)))
    else:
        with Pool(min(9, len(names))) as pool:
            pool.map(run, [(n, str(out)) for n in names], chunksize=1)
