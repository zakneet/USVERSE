"""Building blocks shared by the houses: roofs, windows, doors, lamps, cloth, letters."""
import math

import numpy as np

from kit import F, LO, TAU, circle, curve, less, rgb, rot

TERRACOTTA = [rgb(196, 104, 70), rgb(212, 124, 84), rgb(178, 90, 62), rgb(222, 146, 104), rgb(164, 84, 62)]
SHINGLE = [rgb(150, 118, 96), rgb(172, 138, 112), rgb(134, 106, 90), rgb(186, 156, 130), rgb(122, 100, 90)]
OAK = rgb(214, 176, 140)
DARKWOOD = rgb(140, 104, 80)
IRON = rgb(62, 58, 60)
GOLD = rgb(226, 176, 96)
STONE = rgb(196, 172, 142)


def pick(m, pal):
    return pal[m.rng.integers(0, len(pal))]


def slope(m, x0, x1, eave, ridge, kind, w, l, tint=None, sag=0.05):
    """Covers one side of a roof, piece by piece, from the eave (y, z) up to the ridge (y, z)."""
    e, r = np.asarray(eave, F), np.asarray(ridge, F)
    d = r - e
    L = float(np.linalg.norm(d))
    d /= L
    # Up the slope, across, and away from the roof.
    up = np.array([0, d[0], d[1]], F)
    out = np.array([0, abs(d[1]), -d[0] * np.sign(d[1])], F)
    rows = int(round(L / l))
    cols = int(round((x1 - x0) / w))
    lap = L / rows
    cw = (x1 - x0) / cols
    rng = m.rng
    V, Q, T, N, off = [], [], [], [], 0
    pal = np.stack(TERRACOTTA if kind == 'tile' else SHINGLE)
    if tint is not None:
        pal = pal * tint
    for i in range(rows):
        for j in range(-1 if kind == 'shingle' else 0, cols):
            t = (i + 0.0) * lap
            x = x0 + (j + (0.5 if kind == 'shingle' and i % 2 else 0)) * cw
            a, b = max(x, x0), min(x + cw * (0.955 if kind == 'shingle' else 1), x1)
            if b - a < cw * 0.2:
                continue
            f = (x + cw / 2 - x0) / (x1 - x0)
            dip = -sag * math.sin(math.pi * min(max(f, 0), 1)) * (0.4 + 0.6 * (t / L))
            o = np.array([0, e[0], e[1]], F) + up * (t - 0.02 * rng.random()) + out * dip
            if kind == 'tile':
                k = 3 if LO else 6
                th = np.linspace(0, math.pi, k + 1)
                r0, r1 = cw * 0.52, cw * 0.44
                sk = (rng.random() - 0.5) * 0.02
                rise = 0.012 + rng.random() * 0.006
                tip = lap * 1.18
                ring = lambda rad, s, h: np.stack([x + cw / 2 - np.cos(th) * rad + sk * s / lap, np.zeros(k + 1), np.zeros(k + 1)], 1) + o + np.outer(np.sin(th) * rad * 0.82 + h, out) + up * s
                front, back, inner = ring(r0, 0, 0.022 + rise), ring(r1, tip, 0.004), ring(r0 - 0.014, 0.002, 0.022 + rise)
                v = np.concatenate([front, back, front, inner])
                nt = np.stack([-np.cos(th), np.zeros(k + 1), np.zeros(k + 1)], 1) + np.outer(np.sin(th), out)
                n = np.concatenate([nt, nt, np.tile(-up, (2 * (k + 1), 1))])
                q = [[g, g + k + 1, g + k + 2, g + 1] for g in range(k)] + [[2 * (k + 1) + g, 2 * (k + 1) + g + 1, 3 * (k + 1) + g + 1, 3 * (k + 1) + g] for g in range(k)]
            else:
                th = 0.02 + rng.random() * 0.012
                tw = (rng.random() - 0.5) * 0.02
                s0, s1 = -0.012 * rng.random(), lap * 1.5
                p = lambda xx, s, h: np.array([xx, 0, 0], F) + o + up * s + out * h
                A, B = p(a, s0 + tw, th + 0.024), p(b, s0 - tw, th + 0.024)
                C, D = p(b, s1, 0.004), p(a, s1, 0.004)
                A2, B2, C2, D2 = p(a, s0 + tw, 0.024), p(b, s0 - tw, 0.024), p(b, s1, -0.01), p(a, s1, -0.01)
                v = np.array([A, B, C, D, A2, B2, B, A, A, D, D2, A2, B2, C2, C, B])
                X = np.array([1, 0, 0], F)
                n = np.concatenate([np.tile(out, (4, 1)), np.tile(-up, (4, 1)), np.tile(-X, (4, 1)), np.tile(X, (4, 1))])
                q = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15]]
            V.append(v)
            N.append(n)
            Q.append(np.asarray(q) + off)
            c = pal[rng.integers(0, len(pal))] * (0.86 + rng.random() * 0.28)
            T.append(np.tile(c, (len(v), 1)))
            off += len(v)
    V, N, Q, T = np.concatenate(V), np.concatenate(N), np.concatenate(Q), np.concatenate(T)
    # Every face looks away from the roof.
    from kit import tri
    f = tri(Q)
    fn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])
    flip = (fn * N[f[:, 0]]).sum(1) < 0
    f[flip] = f[flip][:, ::-1]
    along = (V - np.array([0, e[0], e[1]])) @ up
    uv = np.stack([V[:, 0], along], 1)
    m.put(V, f, 'plaster' if kind == 'tile' else 'timber', T, uv, rough=0.92, n=N, vary=0)


def ridge(m, x0, x1, y, z, r=0.13, l=0.4, tint=TERRACOTTA):
    n = int(round((x1 - x0) / l))
    for i in range(n):
        x = x0 + (x1 - x0) * i / n
        m.lathe((x, y, z), [(r * 1.08, 0), (r * 1.1, 0.03), (r, (x1 - x0) / n * 1.1)], 'plaster', 10, axis='x', around=1, tint=pick(m, tint), rough=0.95)


def quoins(m, x, z, y0, y1, sx, sz, h=0.36, tint=STONE):
    """Large dressed stones at a corner; sx, sz point outwards."""
    n = int(round((y1 - y0) / h))
    h = (y1 - y0) / n
    for i in range(n):
        a, b = (0.62, 0.34) if i % 2 else (0.36, 0.58)
        a += m.rng.random() * 0.08
        b += m.rng.random() * 0.08
        m.box((x - sx * (a / 2 - 0.045), y0 + h * (i + 0.5), z - sz * (b / 2 - 0.045)), (a, h - 0.018, b), 'plaster', 0.022, tint * (0.88 + m.rng.random() * 0.2), rough=0.95)


def arch(m, x, y, w, z, depth, n=11, h=0.26, tint=STONE, mat='plaster'):
    """Wedge stones around a round top."""
    r = w / 2
    for i in range(n):
        a0, a1 = math.pi * i / n + 0.012, math.pi * (i + 1) / n - 0.012
        hh = h * (1.18 if i == n // 2 else 1)
        pts = [(math.cos(a) * q, math.sin(a) * q) for a, q in ((a0, r), (a0, r + hh), ((a0 + a1) / 2, (r + hh) * 1.005), (a1, r + hh), (a1, r))]
        m.plate([(x + p[0], y + p[1]) for p in pts], depth, mat, (0, 0, z), 0.014, tint=tint * (0.86 + m.rng.random() * 0.22), rough=0.95)


def window(m, x, y, w, h, z, shutter=None, sill=True, flowers=None, glow=0.55, arched=False, frame=OAK, bars=(1, 2)):
    """Frame, glazing bars, glass that lights up at night, and optional shutters and flower box."""
    f = 0.07
    d = 0.09
    m.box((x - w / 2 + f / 2, y + h / 2, z), (f, h, d), 'timber', 0.008, frame)
    m.box((x + w / 2 - f / 2, y + h / 2, z), (f, h, d), 'timber', 0.008, frame)
    m.box((x, y + f / 2, z), (w - 2 * f, f, d), 'timber', 0.008, frame)
    m.box((x, y + h - f / 2, z), (w - 2 * f, f, d), 'timber', 0.008, frame)
    for i in range(1, bars[0] + 1):
        m.box((x - w / 2 + w * i / (bars[0] + 1), y + h / 2, z), (0.035, h - 2 * f, 0.05), 'timber', 0.005, frame)
    for i in range(1, bars[1] + 1):
        m.box((x, y + h * i / (bars[1] + 1), z), (w - 2 * f, 0.032, 0.05), 'timber', 0.005, frame)
    m.quad([(x - w / 2, y, z - 0.02), (x + w / 2, y, z - 0.02), (x + w / 2, y + h, z - 0.02), (x - w / 2, y + h, z - 0.02)], 'marble', tint=rgb(92, 84, 78), rough=0.35, glow=glow, vary=0)
    if sill:
        m.box((x, y - 0.04, z + 0.12), (w + 0.26, 0.08, 0.36), 'plaster', 0.014, STONE)
    if shutter is not None:
        for s in (-1, 1):
            sw = w / 2 + 0.02
            with m.at((x + s * (w / 2 + 0.02), y, z + 0.13), yaw=-s * 12):
                n = 4
                for i in range(n):
                    m.box((s * sw * (i + 0.5) / n, h / 2, 0), (sw / n - 0.006, h, 0.028), 'timber', 0.005, shutter, rough=0.8, vary=0.07)
                for yy in (h * 0.16, h * 0.84):
                    m.box((s * sw / 2, yy, 0.026), (sw * 0.94, 0.075, 0.024), 'timber', 0.005, shutter, rough=0.8)
                m.box((s * sw / 2, h / 2, 0.024), (0.06, math.hypot(h * 0.62, sw * 0.8), 0.02), 'timber', 0.005, shutter, rough=0.8, roll=s * math.degrees(math.atan2(sw * 0.8, h * 0.62)))
                for yy in (h * 0.16, h * 0.84):
                    m.box((s * 0.09, yy, 0.043), (0.2, 0.03, 0.008), 'metal', 0.002, IRON, metal=0.8, rough=1.4)
    if flowers:
        flowerbox(m, x, y - 0.10, z + 0.33, w + 0.1, flowers)


def flowerbox(m, x, y, z, w, kinds):
    n = 3
    for i in range(n):
        m.box((x, y - 0.12 + i * 0.075, z + 0.115), (w, 0.07, 0.022), 'timber', 0.005, DARKWOOD)
        m.box((x, y - 0.12 + i * 0.075, z - 0.115), (w, 0.07, 0.022), 'timber', 0.005, DARKWOOD)
    for s in (-1, 1):
        m.box((x + s * w / 2, y - 0.045, z), (0.024, 0.235, 0.25), 'timber', 0.005, DARKWOOD, grain='z')
    m.box((x, y + 0.03, z), (w - 0.03, 0.05, 0.2), 'path', 0.01, rgb(120, 96, 78))
    k = int(w / 0.13)
    for i in range(k):
        for s in (-1, 1):
            px = x + (i + 0.5 + (m.rng.random() - 0.5) * 0.5) / k * w - w / 2
            m.card(kinds[m.rng.integers(0, len(kinds))], (px, y + 0.03, z + s * 0.04), ((m.rng.random() - 0.5) * 0.5, 1, s * (0.25 + m.rng.random() * 0.5) + 0.12), ((m.rng.random() - 0.5) * 0.9, 0.3, 1), 0.30 + m.rng.random() * 0.12, sway=0.3, season=0.0, shade=0.9)


def door(m, x, y, w, h, z, tint, arched=True, glow=None):
    n = 6
    r = w / 2
    for i in range(n):
        cx = -w / 2 + w * (i + 0.5) / n
        top = h - (r - math.sqrt(max(r * r - (abs(cx) - 0.0) ** 2, 0)) if arched else 0)
        bw = w / n
        a, b = cx - bw / 2 + 0.004, cx + bw / 2 - 0.004
        ta = h - (r - math.sqrt(max(r * r - min(abs(a), r) ** 2, 0))) if arched else h
        tb = h - (r - math.sqrt(max(r * r - min(abs(b), r) ** 2, 0))) if arched else h
        m.plate([(x + a, y), (x + b, y), (x + b, y + tb), (x + (a + b) / 2, y + max(top, (ta + tb) / 2)), (x + a, y + ta)], 0.06, 'timber', (0, 0, z), 0.007, tint=tint, rough=0.85, vary=0.12)
    for yy in (0.2, 0.68):
        m.box((x - w * 0.08, y + h * yy, z + 0.036), (w * 0.8, 0.055, 0.012), 'metal', 0.004, IRON, metal=0.85, rough=1.4)
        for i in range(5):
            m.lathe((x - w * 0.42 + i * w * 0.17, y + h * yy, z + 0.042), [(0.016, 0), (0.013, 0.008), (0, 0.012)], 'metal', 8, axis='z', tint=IRON, metal=0.85, rough=1.2)
    # A ring to pull.
    a = np.linspace(0, TAU, 25)[:-1]
    m.tube(np.stack([x + w * 0.33 + np.cos(a) * 0.055, y + h * 0.45 + np.sin(a) * 0.055, np.full(24, z + 0.062)], 1), 0.009, 'metal', 8, closed=False, tint=GOLD, metal=0.9, rough=0.9)
    m.lathe((x + w * 0.33, y + h * 0.45 + 0.055, z + 0.03), [(0.03, 0), (0.03, 0.01), (0.012, 0.02), (0.012, 0.04), (0, 0.045)], 'metal', 12, axis='z', tint=GOLD, metal=0.9)


def lamp(m, x, y, z, s=1.0, arm=0.28):
    """An iron wall lantern, reaching out along +z."""
    with m.at((x, y, z), scale=s):
        m.box((0, 0, 0.012), (0.09, 0.24, 0.024), 'metal', 0.006, IRON, metal=0.8, rough=1.3)
        t = np.linspace(0, 1, 14)
        m.tube(np.stack([t * 0, 0.06 + np.sin(t * math.pi) * 0.09, t * arm], 1), 0.011, 'metal', 8, tint=IRON, metal=0.8, rough=1.3)
        lantern(m, 0, 0.04, arm)


def lantern(m, x, y, z):
    """The lantern itself, hanging from (x, y, z)."""
    with m.at((x, y - 0.34, z)):
        m.lathe((0, 0.24, 0), [(0.115, 0), (0.12, 0.012), (0.05, 0.07), (0.03, 0.075), (0.02, 0.10), (0, 0.10)], 'metal', 4, yaw=45, tint=IRON, metal=0.8, rough=1.3)
        m.lathe((0, 0, 0), [(0, 0), (0.085, 0), (0.09, 0.018), (0.075, 0.03)], 'metal', 4, yaw=45, tint=IRON, metal=0.8, rough=1.3)
        for sx in (-1, 1):
            for sz in (-1, 1):
                m.cyl((sx * 0.055, 0.02, sz * 0.055), (sx * 0.075, 0.25, sz * 0.075), 0.006, 0.006, 'metal', 6, 0.001, tint=IRON, metal=0.8, rough=1.3)
        m.lathe((0, 0.03, 0), [(0.068, 0), (0.09, 0.21)], 'marble', 4, yaw=45, tint=rgb(255, 214, 150), rough=1.5, glow=0.55, vary=0)
        m.lathe((0, 0.03, 0), [(0.022, 0), (0.022, 0.09), (0.006, 0.1)], 'marble', 10, tint=rgb(255, 236, 200), glow=1.0, vary=0)


def awning(m, x0, x1, y0, y1, z0, z1, colors, mat='denim', drop=0.2, stripes=12):
    """Striped cloth on two iron arms, with a scalloped edge."""
    for i in range(stripes):
        a, b = x0 + (x1 - x0) * i / stripes, x0 + (x1 - x0) * (i + 1) / stripes
        c = colors[i % len(colors)]

        def top(u, v, a=a, b=b):
            f = (a + (b - a) * u - x0) / (x1 - x0)
            sag = -0.06 * np.sin(math.pi * v) - 0.02 * np.sin(f * math.pi * 6) * np.sin(math.pi * v)
            return a + (b - a) * u, y0 + (y1 - y0) * v + sag, z0 + (z1 - z0) * v

        m.sheet(top, 2, 7, mat, thick=0.008, tint=c, rough=1.0, vary=0.02)

        def flap(u, v, a=a, b=b):
            return a + (b - a) * u, y1 - v * (drop * (0.55 + 0.45 * np.sin(math.pi * u))), z1 + 0.012 * v + 0.012 * np.sin(u * math.pi)

        m.sheet(flap, 6, 2, mat, thick=0.006, tint=c, rough=1.0, vary=0.02)
    m.cyl((x0 - 0.04, y1 + 0.01, z1 - 0.01), (x1 + 0.04, y1 + 0.01, z1 - 0.01), 0.018, mat='metal', tint=IRON, metal=0.8, rough=1.3, sides=8)
    for x in (x0 + 0.02, x1 - 0.02):
        m.cyl((x, y1 - 0.45, z0), (x, y1, z1), 0.013, mat='metal', tint=IRON, metal=0.8, rough=1.3, sides=8)


def bulbs(m, a, b, sag=0.5, every=0.42, tint=rgb(255, 206, 130)):
    """A string of warm lights hanging between two points."""
    a, b = np.asarray(a, F), np.asarray(b, F)
    L = float(np.linalg.norm(b - a))
    n = max(8, int(L / 0.18))
    t = np.linspace(0, 1, n)
    p = a[None] + (b - a)[None] * t[:, None]
    p[:, 1] -= sag * 4 * t * (1 - t)
    m.tube(p, 0.007, 'leather', 5, tint=rgb(46, 40, 40), rough=1.2)
    k = int(L / every)
    for i in range(1, k):
        s = i / k
        q = a + (b - a) * s
        q[1] -= sag * 4 * s * (1 - s)
        m.lathe(q - np.array([0, 0.055, 0], F), [(0.013, 0.0), (0.014, 0.05), (0.008, 0.055)], 'metal', 7, tint=IRON, metal=0.7)
        m.lathe(q - np.array([0, 0.135, 0], F), [(0, 0), (0.018, 0.006), (0.032, 0.03), (0.026, 0.06), (0.012, 0.082)], 'marble', 9, tint=tint, rough=0.6, glow=1.0, vary=0)


def letters(m, text, size, depth, center, tint, mat='timber', yaw=0, bevel=0.012, **k):
    """Raised letters, from Blender's own typeface."""
    import bpy

    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = text
    cu.size = size
    cu.extrude = depth / 2 - bevel
    cu.bevel_depth = bevel
    cu.bevel_resolution = 0 if LO else 1
    cu.resolution_u = 2 if LO else 4
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get('co', v)
    f = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get('vertices', f)
    v, f = v.reshape(-1, 3), f.reshape(-1, 3)
    bpy.data.objects.remove(ob)
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    ln = np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    r = rot(yaw)
    m.put(v[f.ravel()] @ r.T + np.asarray(center, F), np.arange(len(f) * 3).reshape(-1, 3), mat, tint, n=np.repeat(fn / ln, 3, 0) @ r.T, **k)


def ivy(m, x0, x1, y0, y1, z, n, kinds=('ivy',), size=0.8, season=0.6, face=(0, 0, 1), grow=None):
    """A climbing plant on a wall facing +z: denser at the bottom unless `grow` says otherwise."""
    for _ in range(n * 3):
        u, v = m.rng.random(2)
        x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * v
        keep = grow(u, v) if grow else (1 - v) ** 0.7
        if m.rng.random() > keep:
            continue
        s = size * (0.7 + m.rng.random() * 0.6)
        m.card(kinds[m.rng.integers(0, len(kinds))], (x, y + s * 0.45, z + 0.03 + m.rng.random() * 0.09), ((m.rng.random() - 0.5) * 0.9, -1, 0.12), ((m.rng.random() - 0.5) * 0.6, 0.25, 1), s, sway=0.18, season=season, shade=0.75 + 0.25 * m.rng.random(), bend=0.3)
        n -= 1
        if n <= 0:
            break


def pot(m, x, z, r=0.24, h=0.36, y=0.0, plant=None, size=0.6, tint=None, count=10):
    t = pick(m, TERRACOTTA) if tint is None else tint
    m.lathe((x, y, z), [(0, 0), (r * 0.62, 0), (r * 0.66, 0.02), (r * 0.92, h * 0.78), (r * 1.08, h * 0.8), (r * 1.1, h * 0.98), (r * 1.02, h), (r * 0.9, h * 0.97), (r * 0.86, h * 0.86), (0, h * 0.86)], 'plaster', 18, tint=t, rough=0.95)
    if plant:
        for i in range(count):
            a = m.rng.random() * TAU
            up = 0.8 + m.rng.random() * 0.6
            d = np.array([math.cos(a), up, math.sin(a)])
            m.card(plant, (x + math.cos(a) * r * 0.25, y + h * 0.84, z + math.sin(a) * r * 0.25), d, (math.cos(a), 0.5, math.sin(a)), size * (0.75 + m.rng.random() * 0.5), sway=0.4, season=0.2, shade=0.8 + m.rng.random() * 0.2)


def gable(m, D, H, R, z, thick, mat, tint, n=12):
    """The triangle of wall under a roof; the wall runs along x from -D to D at depth z."""
    from kit import clean, tri
    for zz, sg in ((z, 1), (z - thick, -1)):
        p, q = [], []
        for i in range(n + 1):
            x = -D + 2 * D * i / n
            top = H + (R - H) * (1 - abs(x) / D)
            for k in range(5):
                p.append((x, H + (top - H) * k / 4, zz))
        for i in range(n):
            for k in range(4):
                a = i * 5 + k
                q.append([a, a + 5, a + 6, a + 1] if sg > 0 else [a, a + 1, a + 6, a + 5])
        p = np.array(p, F)
        m.put(p, clean(p, tri(q)), mat, tint, uv=p[:, :2] * [sg, 1], n=np.tile(np.array([0, 0, sg], F), (len(p), 1)), keep_uv=True, vary=0)


def gable_roof(m, x0, x1, D, H, R, O, kind='shingle', w=0.2, l=0.3, wood=DARKWOOD, tint=None, rafters=0.62, ends=(True, True), sides=(-1, 1), lift=0.1):
    """Boards, rafters, tiles and trims of a roof whose ridge runs along x."""
    k = (R - H) / D
    ey, ez, ry = H - k * O + lift, D + O, R + lift + 0.02
    a = math.degrees(math.atan2(R - H, D))
    L = math.hypot(D + O, (D + O) * k)
    X, mid = x1 - x0, (x0 + x1) / 2
    for s in sides:
        m.slab((mid, (ey + ry) / 2 - 0.03, s * ez / 2), (X, 0.05, L), 'planks', (max(2, int(X * 2)), 1, 6), grain='z', pitch=s * a, tint=rgb(196, 160, 128))
        n = max(2, int(X / rafters))
        for i in range(n):
            x = x0 + 0.12 + (X - 0.24) * i / (n - 1)
            m.box((x, ey - 0.035 + k * 0.40, s * (ez - 0.40)), (0.09, 0.12, 0.95), 'timber', 0.012, wood, pitch=s * a)
        slope(m, x0, x1, (ey, s * (ez + 0.05)), (ry, 0), kind, w, l, tint)
        m.box((mid, ey - 0.02, s * (ez + 0.005)), (X, 0.12, 0.035), 'timber', 0.008, wood)
        for x, on in zip((x0, x1), ends):
            if on:
                m.box((x, (ey + ry) / 2 - 0.02, s * ez / 2), (0.05, 0.2, L), 'timber', 0.01, wood, pitch=s * a)
    ridge(m, x0, x1, ry + 0.05, 0, 0.13, tint=TERRACOTTA if kind == 'tile' else SHINGLE)


def cone(m, r, y0, y1, w=0.24, l=0.32, tint=None, curl=0.0):
    """A pointed round roof of shingles; `curl` sweeps the eave outwards."""
    from kit import tri
    L = math.hypot(r, y1 - y0)
    rows = int(L / l)
    pal = np.stack(SHINGLE) * (1 if tint is None else tint)
    rad = lambda t: r * (1 - t) + curl * (1 - t) ** 6
    V, N, Q, T, off = [], [], [], [], 0
    for i in range(rows):
        t0, t1 = i / rows, min((i + 1.55) / rows, 1.0)
        n = max(7, int(round(TAU * rad(t0) / w)))
        for j in range(n):
            a = (j + (0.5 if i % 2 else 0)) / n * TAU
            half = math.pi / n * 0.96
            hh = lambda t, h: (rad(t), y0 + (y1 - y0) * t, h)
            up = np.array([(rad(t1) - rad(t0)), (y1 - y0) * (t1 - t0)])
            up /= np.linalg.norm(up)
            o2 = np.array([up[1], -up[0]])
            th = 0.022 + m.rng.random() * 0.016
            jit = (m.rng.random() - 0.5) * 0.04

            def P(aa, t, h):
                q = rad(t) + o2[0] * h - up[0] * 0
                return (math.sin(aa) * q, y0 + (y1 - y0) * t + o2[1] * h, math.cos(aa) * q)

            b0 = t0 + jit / rows
            A, B, C, D = P(a - half, b0, th + 0.02), P(a + half, b0, th + 0.02), P(a + half, t1, 0.0), P(a - half, t1, 0.0)
            A2, B2 = P(a - half, b0, 0.0), P(a + half, b0, 0.0)
            O = np.array([math.sin(a) * o2[0], o2[1], math.cos(a) * o2[0]])
            U = np.array([math.sin(a) * up[0], up[1], math.cos(a) * up[0]])
            X = np.array([math.cos(a), 0, -math.sin(a)])
            V.append(np.array([A, B, C, D, A2, B2, B, A, A2, A, D, B, B2, C], F))
            N.append(np.array([O] * 4 + [-U] * 4 + [-X] * 3 + [X] * 3, F))
            f = np.array([[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7], [8, 9, 10], [11, 12, 13]]) + off
            Q.append(f)
            T.append(np.tile(pal[m.rng.integers(0, len(pal))] * (0.86 + m.rng.random() * 0.28), (14, 1)))
            off += 14
    # What one sees from below.
    m.sheet(lambda u, v: (-np.sin(u * TAU) * (rad(v) - 0.03), y0 + (y1 - y0) * v - 0.03, np.cos(u * TAU) * (rad(v) - 0.03)), less(40), 8, 'planks', double=False, tint=rgb(150, 112, 86))
    V, N, f, T = np.concatenate(V), np.concatenate(N), np.concatenate(Q), np.concatenate(T)
    fn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]])
    flip = (fn * N[f[:, 0]]).sum(1) < 0
    f[flip] = f[flip][:, ::-1]
    ang = np.arctan2(V[:, 0], V[:, 2])
    m.put(V, f, 'timber', T, np.stack([ang * r * 0.5, np.hypot(V[:, 1] - y0, r - np.hypot(V[:, 0], V[:, 2]))], 1), rough=0.92, n=N, vary=0)


def drum(m, r0, r1, y0, y1, mat, cu=64, cv=12, double=False, a0=0.0, a1=1.0, **k):
    """A round wall."""
    f = lambda u, v: (np.sin((a0 + (a1 - a0) * u) * TAU) * (r0 + (r1 - r0) * v), y0 + (y1 - y0) * v, np.cos((a0 + (a1 - a0) * u) * TAU) * (r0 + (r1 - r0) * v))
    m.sheet(f, less(cu), cv if not LO else max(1, cv // 2), mat, double=double, uvs=lambda u, v: np.stack([u * (a1 - a0) * TAU * (r0 + r1) / 2, v * (y1 - y0)], -1), **k)


def disk(m, r, y, mat, c=(0, 0), sides=40, down=False, **k):
    n = less(sides)
    a = np.linspace(0, TAU, n, endpoint=False)
    rings = [0.34, 0.67, 1.0]
    v = [(c[0], y, c[1])] + [(c[0] + math.sin(t) * r * q, y, c[1] + math.cos(t) * r * q) for q in rings for t in a]
    f = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
    for k2 in range(2):
        for i in range(n):
            p, q = 1 + k2 * n, 1 + (k2 + 1) * n
            f += [[p + i, q + i, q + (i + 1) % n], [p + i, q + (i + 1) % n, p + (i + 1) % n]]
    v, f = np.array(v, F), np.array(f, np.int32)
    s = -1 if down else 1
    m.put(v, f[:, ::-1] if down else f, mat, uv=v[:, [0, 2]], n=np.tile(np.array([0, s, 0], F), (len(v), 1)), **k)


def bench(m, w=1.5, tint=OAK):
    for i in range(4):
        m.box((0, 0.45 - 0.006 * i, 0.17 - i * 0.115), (w, 0.035, 0.10), 'timber', 0.01, tint)
    for i in range(3):
        m.box((0, 0.58 + i * 0.13, -0.245 - i * 0.035), (w, 0.10, 0.03), 'timber', 0.01, tint, pitch=-14)
    for s in (-1, 1):
        x = s * (w / 2 - 0.14)
        leg = curve([(x, 0.0, 0.24), (x, 0.24, 0.17), (x, 0.42, 0.19), (x, 0.425, -0.18), (x, 0.62, -0.27), (x, 0.92, -0.36)], 26)
        m.tube(leg, 0.02, 'metal', 8, tint=IRON, metal=0.8, rough=1.3)
        m.tube(curve([(x, 0.0, -0.32), (x, 0.2, -0.2), (x, 0.42, -0.18)], 10), 0.02, 'metal', 8, tint=IRON, metal=0.8, rough=1.3)
        m.tube(curve([(x, 0.66, -0.27), (x, 0.69, -0.05), (x, 0.66, 0.16), (x, 0.56, 0.21), (x, 0.44, 0.17)], 18), 0.016, 'metal', 8, tint=IRON, metal=0.8, rough=1.3)


def lamppost(m, h=2.75, double=False):
    m.lathe((0, 0, 0), [(0, 0), (0.15, 0), (0.155, 0.04), (0.10, 0.10), (0.075, 0.3), (0.085, 0.34), (0.05, 0.40), (0.038, 1.0), (0.032, h - 0.35), (0.055, h - 0.33), (0.055, h - 0.29), (0.03, h - 0.26), (0.02, h - 0.05), (0, h)], 'metal', 12, tint=IRON, metal=0.8, rough=1.25)
    for s in ((-1, 1) if double else (1,)):
        t = np.linspace(0, 1, 16)
        m.tube(np.stack([s * t * 0.42, h - 0.3 + np.sin(t * math.pi * 0.95) * 0.24, t * 0], 1), 0.014, 'metal', 8, tint=IRON, metal=0.8, rough=1.25)
        with m.at((s * 0.42, h - 0.22, 0), scale=1.15):
            lantern(m, 0, 0, 0)


def table(m, cloth=(rgb(206, 62, 52), rgb(248, 240, 226)), r=0.46):
    """A bistro table with a checked cloth, a candle in a bottle and two plates."""
    m.lathe((0, 0, 0), [(0, 0), (0.24, 0), (0.25, 0.02), (0.06, 0.07), (0.035, 0.12), (0.035, 0.68), (0.1, 0.71), (0, 0.71)], 'metal', 14, tint=IRON, metal=0.8, rough=1.2)
    n = 8 if LO else 14

    def top(u, v):
        x, z = (u - 0.5) * 2, (v - 0.5) * 2
        d = np.maximum(np.hypot(x, z) * 1.28, 1e-4)
        q = np.maximum(d - r / 0.78 * 0.78 / r * 0.62, 0) * 0
        rr = np.hypot(x, z) * 0.72
        a = np.arctan2(z, x)
        flat = np.minimum(rr, r)
        drop = np.maximum(rr - r, 0)
        wave = np.sin(a * 8) * 0.03 * np.minimum(drop * 9, 1)
        out = flat + drop * 0.12 + wave
        return np.cos(a) * out, 0.735 - drop * 0.97, np.sin(a) * out

    q = n * 2

    def chk(u, v):
        c = ((np.floor(u * q / 2 + 1e-4) + np.floor(v * q / 2 + 1e-4)) % 2)[..., None]
        return cloth[0] * (1 - c) + cloth[1] * c
    # Checks need their own corners: one small sheet per square.
    k = 9
    for i in range(k):
        for j in range(k):
            c = cloth[(i + j) % 2]
            m.sheet(lambda u, v, i=i, j=j: [a[::1] for a in top((i + v) / k, (j + u) / k)], 2 if LO else 3, 2 if LO else 3, 'denim', double=False, tint=c, rough=1.0, vary=0.0)
    m.lathe((0.02, 0.735, 0.0), [(0, 0), (0.038, 0), (0.04, 0.12), (0.014, 0.17), (0.014, 0.23), (0, 0.23)], 'marble', 12, tint=rgb(52, 92, 58), rough=0.5)
    m.lathe((0.02, 0.965, 0.0), [(0.011, 0), (0.011, 0.09), (0, 0.095)], 'marble', 8, tint=rgb(250, 240, 220))
    m.lathe((0.02, 1.062, 0.0), [(0, 0), (0.012, 0.018), (0.007, 0.036), (0, 0.055)], 'marble', 8, tint=rgb(255, 170, 70), glow=1.0, vary=0)
    for s in (-1, 1):
        m.lathe((0, 0.74, s * 0.27), [(0, 0.004), (0.07, 0.004), (0.12, 0.016), (0.122, 0.02), (0.07, 0.01), (0, 0.01)], 'marble', 20, tint=rgb(250, 246, 238), rough=0.9)


def chair(m, tint=rgb(120, 150, 128)):
    for x in (-0.18, 0.18):
        m.tube(curve([(x * 1.12, 0, 0.2), (x, 0.25, 0.17), (x, 0.45, 0.17)], 8), 0.013, 'metal', 7, tint=tint, metal=0.5, rough=1.1)
        m.tube(curve([(x * 1.12, 0, -0.22), (x, 0.3, -0.17), (x, 0.45, -0.17), (x * 0.95, 0.7, -0.2), (x * 0.75, 0.88, -0.24), (0, 0.93, -0.25)], 20), 0.013, 'metal', 7, tint=tint, metal=0.5, rough=1.1)
    m.lathe((0, 0.44, 0), [(0, 0), (0.2, 0), (0.215, 0.012), (0.2, 0.03), (0, 0.034)], 'timber', 20, tint=OAK)
    for i in range(3):
        m.box((0, 0.6 + i * 0.09, -0.19 - i * 0.016), (0.3 - i * 0.03, 0.05, 0.014), 'timber', 0.005, OAK)


def crate(m, w=0.6, h=0.5, d=0.5, tint=OAK, fill=None):
    for s in (-1, 1):
        for i in range(3):
            y = h * (i + 0.5) / 3
            m.box((0, y, s * d / 2), (w, h / 3 - 0.02, 0.018), 'timber', 0.004, tint)
            m.box((s * w / 2, y, 0), (0.018, h / 3 - 0.02, d), 'timber', 0.004, tint)
        for q in (-1, 1):
            m.box((s * (w / 2 - 0.03), h / 2, q * (d / 2 - 0.03)), (0.05, h, 0.05), 'timber', 0.006, tint * 0.8)
    m.box((0, 0.02, 0), (w - 0.02, 0.02, d - 0.02), 'timber', 0.004, tint * 0.8)
    if fill is not None:
        for i in range(26 if not LO else 14):
            m.stone(((m.rng.random() - 0.5) * (w - 0.14), h * 0.82 + m.rng.random() * 0.06, (m.rng.random() - 0.5) * (d - 0.14)), (0.12, 0.11, 0.12), 'skin', 1, 0.06, flat=False, tint=fill * (0.85 + m.rng.random() * 0.3), rough=1.1)


def picket(m, pts, gy, h=0.62, tint=rgb(250, 240, 224), gap=0.16):
    """A little white fence following the ground."""
    p = np.asarray(pts, F)
    for a, b in zip(p[:-1], p[1:]):
        L = float(np.linalg.norm(b - a))
        n = max(1, int(L / gap))
        yaw = math.degrees(math.atan2(-(b - a)[1], (b - a)[0]))
        for i in range(n + 1):
            q = a + (b - a) * i / n
            y = gy(*q)
            post = i in (0, n)
            hh = h * (1.12 if post else 1)
            w = 0.075 if post else 0.06
            with m.at((q[0], y - 0.05, q[1]), yaw=yaw + (m.rng.random() - 0.5) * 3, roll=(m.rng.random() - 0.5) * 3):
                m.plate([(-w / 2, 0), (w / 2, 0), (w / 2, hh), (0, hh + 0.05), (-w / 2, hh)], 0.06 if post else 0.022, 'timber', (0, 0, 0), 0.004, tint=tint, rough=0.95)
        for t in (0.3, 0.72):
            ya, yb = gy(*a) + h * t - 0.05, gy(*b) + h * t - 0.05
            m.cyl((a[0], ya, a[1]), (b[0], yb, b[1]), 0.02, mat='timber', sides=6, tint=tint * 0.95)
