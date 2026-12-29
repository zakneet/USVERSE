"""
The sky race: three little planes, golden rings, stone arches, the start and
what one finds on the way.

    blender -b --factory-startup -P tools/art/race.py -- <map folder> [lo]
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from kit import *  # noqa: E402,F403
from parts import DARKWOOD, OAK, bulbs, disk, drum  # noqa: E402,F401
from cliffs import balloon, blocks, chunk, fbm3, noise3  # noqa: E402
from plants import cypress, unit  # noqa: E402

CREAM, GOLD = rgb(252, 238, 212), rgb(240, 190, 96)
BRASS = rgb(226, 178, 104)
LEATHER = rgb(150, 92, 58)
DARK = rgb(46, 40, 44)
PAINT = dict(mat='skin', rough=0.62, metal=0.0, vary=0)


def surf(m, fn, nu, nv, mat, inside=None, tint=None, flip=False, **k):
    """A smooth skin: normals come from the shape itself, so that pieces meet without a seam."""
    if LO:
        nu, nv = max(3, int(nu * 0.6)), max(3, int(nv * 0.6))
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
    at = lambda a, b: np.stack(np.broadcast_arrays(*fn(a, b)), -1).astype(np.float64)
    e = 1e-4
    p = at(u, v)
    du = at(np.clip(u + e, 0, 1), v) - at(np.clip(u - e, 0, 1), v)
    dv = at(u, np.clip(v + e, 0, 1)) - at(u, np.clip(v - e, 0, 1))
    n = np.cross(du, dv)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-14)
    L = lambda ax: np.concatenate([np.zeros_like(p[:1, :, 0]) if ax == 0 else np.zeros_like(p[:, :1, 0]), np.cumsum(np.linalg.norm(np.diff(p, axis=ax), axis=-1), axis=ax)], axis=ax)
    uv = np.stack([L(0).mean(1)[:, None].repeat(nv + 1, 1), L(1).mean(0)[None].repeat(nu + 1, 0)], -1)
    i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij')
    q = np.stack([i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1], -1).reshape(-1, 4)
    P, N, f = p.reshape(-1, 3), n.reshape(-1, 3), tri(q)
    if inside is not None:
        flip = ((P - np.asarray(inside(P))) * N).sum(1).mean() < 0
    if flip:
        N, f = -N, f[:, ::-1]
    f = clean(P.astype(F), f)
    # Where the skin closes to a point its own normal is unsure: borrow the neighbours'.
    weak = np.linalg.norm(N, axis=1) < 0.5
    if weak.any():
        N[weak] = smooth_normals(P.astype(F), f)[weak]
    if callable(tint):
        tint = tint(P)
    m.put(P, f, mat, tint, uv.reshape(-1, 2), n=N, **k)


# ─────────────────────────────── the plane
#        z      half width, half height, middle
BODY = [(-1.92, 0.030, 0.060, 0.545), (-1.75, 0.075, 0.125, 0.53), (-1.3, 0.175, 0.225, 0.49), (-0.75, 0.315, 0.345, 0.43), (-0.2, 0.415, 0.425, 0.385), (0.3, 0.452, 0.452, 0.37), (0.72, 0.452, 0.452, 0.37), (0.96, 0.444, 0.444, 0.37)]
HOLE = (-0.04, 0.46, 0.30)  # middle, half length, half width


def body_at(z):
    k = np.array(BODY)
    # Smooth through the stations.
    c = curve([(a, b, c) for a, b, c, _ in BODY], 140)
    d = curve([(a, y, 0) for a, _, _, y in BODY], 140)
    o = np.argsort(c[:, 0])
    return np.interp(z, c[o, 0], c[o, 1]), np.interp(z, c[o, 0], c[o, 2]), np.interp(z, d[np.argsort(d[:, 0]), 0], d[np.argsort(d[:, 0]), 1])


def section(z, a, k=1.0):
    """A point on the body: a = 0 on top, growing to the left side (+x)."""
    w, h, y = body_at(z)
    s, c = np.sin(a), np.cos(a)
    e = 2 / 2.35
    return np.sign(s) * np.abs(s) ** e * w * k, y + np.sign(c) * np.abs(c) ** e * h * k, z


def hole_angle(z):
    """Where the body starts next to the open seat."""
    c, L, W = HOLE
    x = W * np.sqrt(np.clip(1 - ((z - c) / L) ** 2, 0, 1))
    w, _, _ = body_at(z)
    s = np.clip(x / np.maximum(w, 1e-3), 0, 0.98) ** (2.35 / 2)
    return np.arcsin(np.clip(s, 0, 1))


def wing(span0, span1, y0, z0, c0, c1, thick0, thick1, up, back, tip=0.22):
    """An airfoil from the body out to a round tip; returns its upper and lower skin and the top as a function."""
    def shape(t):
        s = span0 + (span1 - span0) * t
        r = np.sqrt(np.clip(1 - np.clip((s - (span1 - tip)) / tip, 0, 1) ** 2, 0, 1))
        c = (c0 + (c1 - c0) * t) * (0.18 + 0.82 * r)
        lead = z0 - back * t - (c0 + (c1 - c0) * t) * (1 - (0.18 + 0.82 * r)) * 0.42
        return s, c, lead, (thick0 + (thick1 - thick0) * t) * (0.12 + 0.88 * r), y0 + up * t

    def skin(side):
        def f(u, v):
            s, c, lead, th, y = shape(u)
            x = v ** 1.6
            t = 2.9690 * np.sqrt(np.clip(x, 0, 1)) - 1.2600 * x - 3.5160 * x**2 + 2.8430 * x**3 - 1.0360 * x**4
            camber = 0.035 * c * 4 * x * (1 - x)
            return s, y + camber + side * t * th * 0.5 * (1.0 if side > 0 else 0.62), lead - x * c
        return f
    return skin, shape


def decal(m, on, outline, tint, lift=0.004, rings=4, **k):
    """Paint laid on a surface: outline in its own two axes, on(x, y) gives the point and the way out."""
    o = np.asarray(outline)
    n = len(o)
    c = np.array([0.0, -0.03 * np.ptp(o[:, 1])])
    pts = np.concatenate([c[None]] + [c + (o - c) * r / rings for r in range(1, rings + 1)])
    p, nn = on(pts[:, 0], pts[:, 1])
    f = [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)]
    for r in range(rings - 1):
        a, b = 1 + r * n, 1 + (r + 1) * n
        for i in range(n):
            j = (i + 1) % n
            f += [[a + i, b + i, b + j], [a + i, b + j, a + j]]
    f = np.array(f)
    v = p + nn * lift
    a, b, d = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    if (np.cross(b - a, d - a) * nn[f[:, 0]]).sum() < 0:
        f = f[:, ::-1]
    m.put(v, f, uv=pts, n=nn, tint=tint, **{**PAINT, **k})


def plane(m, main, second=CREAM, mark='heart', small=False):
    deep = main * 0.55
    axis = lambda P: np.stack([P[:, 0] * 0, body_at(P[:, 2])[2], P[:, 2]], 1)
    # The body: cream back, a golden line, colour below. Each side from the seat's rim down to the keel.
    z0, z1 = BODY[0][0], BODY[-1][0]
    a1, a2 = 0.47 * math.pi, 0.495 * math.pi
    zz = lambda u: z0 + (z1 - z0) * (1 - (1 - u) ** 1.25)
    for s in (-1, 1):
        for lo, hi, tint, n in ((None, a1, second, 9), (a1, a2, GOLD, 1), (a2, math.pi, main, 14)):
            def f(u, v, lo=lo, hi=hi, s=s):
                z = zz(u)
                a = hole_angle(z) if lo is None else lo
                return section(z, s * (a + (hi - a) * v))
            surf(m, f, 84, n, inside=axis, tint=tint, **({**PAINT, 'metal': 0.75, 'rough': 0.5} if tint is GOLD else PAINT))
    # Inside of the seat, and its padded rim.
    c, L, W = HOLE
    for s in (-1, 1):
        surf(m, lambda u, v, s=s: section(c - L * 1.02 + 2 * L * 1.02 * u, s * (hole_angle(c - L * 1.02 + 2 * L * 1.02 * u) + (math.pi - hole_angle(c - L * 1.02 + 2 * L * 1.02 * u)) * v), 0.93), 18, 10, 'leather', inside=axis, tint=LEATHER * 0.5, rough=1.0, vary=0)
    for q in m.parts[-2:]:
        q['f'], q['n'] = q['f'][:, ::-1], -q['n']
    t = np.linspace(0, TAU, 41)
    rz = c - L * np.cos(t)
    rim = np.stack([*section(np.clip(rz, c - L, c + L), np.sign(np.sin(t)) * hole_angle(rz))[:2], rz], 1)
    rim[:, 1] += 0.004
    m.tube(rim[:-1], 0.028, 'leather', 9, closed=True, tint=LEATHER, rough=0.8)
    # Bulkheads, seat, dashboard, wheel, mirror.
    for z, sg in ((c - L + 0.02, 1), (c + L - 0.05, -1)):
        b = np.linspace(0, TAU, 33)[:-1]
        o = np.stack(np.broadcast_arrays(*section(np.full(32, z), b, 0.95)), 1)
        v = np.concatenate([[[0, float(body_at(z)[2]), z]], o])
        f = np.array([[0, 1 + i, 1 + (i + 1) % 32] for i in range(32)])
        m.put(v, f if sg < 0 else f[:, ::-1], 'leather', LEATHER * 0.42, n=np.tile(np.array([0, 0, sg], F), (33, 1)), vary=0)
    m.box((0, 0.27, -0.13), (0.42, 0.10, 0.42), 'leather', 0.04, LEATHER * 0.95, rough=0.85)
    m.box((0, 0.55, -0.40), (0.42, 0.52, 0.09), 'leather', 0.04, LEATHER * 0.95, pitch=-12, rough=0.85)
    m.box((0, 0.70, 0.415), (0.52, 0.20, 0.04), 'timber', 0.012, rgb(150, 88, 50), rough=0.5, grain='x')
    for x, r in ((-0.15, 0.05), (0, 0.062), (0.15, 0.05)):
        m.lathe((x, 0.715, 0.39), [(0, 0), (r * 0.86, 0), (r * 0.86, 0.012), (r, 0.014), (r, 0)], 'metal', 20, axis='z', yaw=180, tint=BRASS, metal=0.9, rough=0.8)
        m.lathe((x, 0.715, 0.388), [(0, 0.006), (r * 0.84, 0.006)], 'skin', 20, axis='z', yaw=180, tint=CREAM, glow=0.10, vary=0)
        m.box((x + r * 0.2, 0.715 + r * 0.25, 0.378), (0.006, r * 0.75, 0.003), 'metal', 0.001, rgb(180, 30, 34), roll=-35)
    a = np.linspace(0, TAU, 25)[:-1]
    ring = np.stack([np.sin(a) * 0.105, np.cos(a) * 0.105, a * 0], 1)
    with m.at((0, 0.77, 0.30), pitch=8):
        m.tube(ring, 0.013, 'timber', 8, closed=True, tint=rgb(120, 66, 38), rough=0.45)
        for b in (90, 210, 330):
            m.cyl((0, 0, 0.012), (math.sin(math.radians(b)) * 0.1, math.cos(math.radians(b)) * 0.1, 0), 0.007, mat='metal', sides=6, tint=BRASS, metal=0.9)
        m.cyl((0, 0, 0.0), (0, -0.03, 0.13), 0.016, mat='metal', sides=8, tint=DARK, metal=0.6)
    top = float(section(0.44, 0.0)[1])
    m.cyl((0.0, top - 0.02, 0.47), (0.0, top + 0.075, 0.45), 0.007, mat='metal', sides=6, tint=BRASS, metal=0.9)
    with m.at((0.0, top + 0.115, 0.45), yaw=180):
        m.lathe((0, 0, -0.012), [(0.0, -0.012), (0.052, -0.004), (0.066, 0.016), (0.060, 0.022), (0.056, 0.018)], 'metal', 22, axis='z', tint=BRASS, metal=0.95, rough=0.6)
        m.lathe((0, 0, 0.004), [(0, 0), (0.057, 0)], 'metal', 22, axis='z', tint=rgb(236, 240, 246), metal=1.0, rough=0.12, vary=0)
    # A fairing behind the head, with a cushion.
    def hump(u, v):
        z = -0.46 - 1.0 * u
        k = np.sqrt(np.clip(1 - (1 - np.minimum(u * 9, 1)) ** 2, 0, 1)) * (1 - u) ** 0.8
        b = (v - 0.5) * math.pi
        return np.sin(b) * 0.175 * k, body_at(z)[2] + body_at(z)[1] * 0.93 + np.cos(b) * 0.265 * k, z
    surf(m, hump, 26, 14, tint=second, inside=lambda P: np.stack([P[:, 0] * 0, body_at(P[:, 2])[2], P[:, 2]], 1), **PAINT)
    m.box((0, 0.93, -0.475), (0.21, 0.15, 0.06), 'leather', 0.028, LEATHER, rough=0.8)

    # Nose: cowling, engine, exhausts.
    m.lathe((0, 0.37, 0), [(0.455, 0.90), (0.470, 0.90), (0.484, 0.93), (0.484, 1.08), (0.474, 1.22), (0.447, 1.295), (0.405, 1.325), (0.365, 1.315), (0.335, 1.27), (0.32, 1.02)], 'skin', 44, axis='z', tint=main, rough=0.55, vary=0)
    m.lathe((0, 0.37, 0), [(0.486, 1.065), (0.490, 1.07), (0.490, 1.095), (0.486, 1.10)], 'metal', 44, axis='z', tint=GOLD, metal=0.85, rough=0.5, vary=0)
    m.lathe((0, 0.37, 0), [(0, 1.02), (0.40, 1.02)], 'metal', 30, axis='z', tint=DARK * 0.4, rough=1.4)
    m.lathe((0, 0.37, 0), [(0.16, 1.02), (0.16, 1.13), (0.12, 1.20), (0.05, 1.22)], 'metal', 22, axis='z', tint=rgb(120, 122, 128), metal=0.85, rough=0.9)
    for i in range(7):
        b = i / 7 * TAU
        d = np.array([math.sin(b), math.cos(b), 0])
        o = np.array([0, 0.37, 1.10])
        rr = [(0, 0)]
        for q in range(7):
            rr += [(0.062, 0.022 * q), (0.062, 0.022 * q + 0.008), (0.047, 0.022 * q + 0.011), (0.047, 0.022 * q + 0.020)]
        m.stack.append((m.stack[-1][0] @ rot(0, 0, -math.degrees(b)), m.stack[-1][0] @ (o + d * 0.14).astype(F) + m.stack[-1][1]))
        m.lathe((0, 0, 0), rr[: 13 if LO else None] + [(0, 0.165)], 'metal', 12, tint=rgb(150, 150, 156), metal=0.85, rough=1.0)
        m.stack.pop()
        m.cyl(o + d * 0.12 + [0, 0, 0.055], o + d * 0.30 + [0, 0, 0.045], 0.009, mat='metal', sides=6, tint=rgb(200, 130, 84), metal=0.9)
    for s in (-1, 1):
        for i in range(3):
            y = 0.23 - i * 0.075
            x = float(section(0.86, s * (0.62 + i * 0.075) * math.pi)[0])
            m.tube(curve([(x * 0.96, y, 0.93), (x * 1.08, y - 0.01, 0.86), (x * 1.13, y - 0.03, 0.72)], 8), [0.026, 0.028, 0.028, 0.029, 0.029, 0.030, 0.031, 0.034, 0.034][: len(curve([(0, 0, 0), (1, 0, 0), (2, 0, 0)], 8))], 'metal', 10, tint=rgb(196, 128, 92), metal=0.9, rough=0.9)

    # Wings: colour, cream tips, a golden line; flaps drawn by a dark seam; hearts on top.
    skin, shape = wing(0.30, 2.05, 0.15, 0.84, 1.02, 0.70, 0.155, 0.075, 0.17, 0.06)
    for s in (-1, 1):
        mid = lambda P, s=s: np.stack([P[:, 0], np.interp(np.abs(P[:, 0]), [0.3, 2.05], [0.155, 0.325]) + 0.008, P[:, 2]], 1)
        for side in (1, -1):
            for u0, u1, tint, n in ((0, 0.70, main, 18), (0.70, 0.715, GOLD, 1), (0.715, 1.0, second, 16)):
                fn = skin(side)
                surf(m, lambda u, v, fn=fn, u0=u0, u1=u1, s=s: (lambda q: (q[0] * s, q[1], q[2]))(fn(u0 + (u1 - u0) * u, v)), n, 20, inside=mid, tint=tint, **({**PAINT, 'metal': 0.75} if tint is GOLD else PAINT))
        # Seam of the aileron.
        pts = []
        for u in np.linspace(0.36, 0.86, 16):
            q = skin(1)(np.array(u), np.array(0.80))
            pts.append((float(q[0]) * s, float(q[1]) + 0.001, float(q[2])))
        m.tube(pts, 0.004, 'metal', 5, tint=deep * 0.4, rough=1.2)

        def on(x, y, s=s):
            """Top of the wing around the middle of its coloured part."""
            U, V = 0.40 + x / 1.75, 0.47 - y / 0.92
            g = skin(1)
            V = np.clip(V, 0.01, 1) ** (1 / 1.6)
            P = np.stack(np.broadcast_arrays(*g(U, V)), -1)
            a = np.stack(np.broadcast_arrays(*g(U + 1e-3, V)), -1) - P
            b = np.stack(np.broadcast_arrays(*g(U, V + 1e-3)), -1) - P
            N = np.cross(a, b)
            N /= np.linalg.norm(N, axis=1, keepdims=True)
            N *= np.sign(N[:, 1:2])
            return P * [s, 1, 1], N * [s, 1, 1]
        for o in marks(mark, 0.42):
            decal(m, on, o, second, rings=5)
        # Lamp at the tip.
        q = skin(1)(np.array(0.985), np.array(0.42))
        m.stone((float(q[0]) * s, float(q[1]) - 0.01, float(q[2])), (0.075, 0.05, 0.13), 'marble', 2, 0, flat=False, tint=rgb(255, 196, 120), glow=1.0, rough=0.3, vary=0)
        # Fillet from the wing to the body.
        m.stone((0.36 * s, 0.13, 0.36), (0.30, 0.17, 1.00), 'metal', 3, 0, flat=False, yaw=0, tint=main, rough=0.42, vary=0)
        # Legs and wheels in their boots.
        m.cyl((0.52 * s, 0.10, 0.52), (0.60 * s, -0.24, 0.50), 0.045, 0.036, 'metal', 10, tint=main, rough=0.5)
        surf(m, lambda u, v, s=s: (0.61 * s + np.sin(v * TAU) * 0.075 * np.sqrt(np.clip(np.sin(math.pi * u ** 0.62), 0, 1)), -0.29 + np.cos(v * TAU) * 0.135 * np.sqrt(np.clip(np.sin(math.pi * u ** 0.62), 0, 1)) * (1 - 0.35 * u), 0.72 - 0.66 * u), 18, 18, inside=lambda P, s=s: np.stack([P[:, 0] * 0 + 0.61 * s, P[:, 1] * 0 - 0.29, P[:, 2]], 1), tint=second, **PAINT)
        m.lathe((0.61 * s - 0.035, -0.35, 0.47), [(0, 0), (0.09, 0), (0.115, 0.012), (0.122, 0.035), (0.115, 0.058), (0.09, 0.07), (0, 0.07)], 'leather', 22, axis='x', tint=DARK, rough=1.1)

    # Tail.
    ts, _ = wing(0.03, 0.78, 0.56, -1.36, 0.46, 0.32, 0.06, 0.035, 0.03, 0.10, 0.16)
    for s in (-1, 1):
        for side in (1, -1):
            for u0, u1, tint in ((0, 0.72, main), (0.72, 1, second)):
                fn = ts(side)
                surf(m, lambda u, v, fn=fn, u0=u0, u1=u1, s=s: (lambda q: (q[0] * s, q[1], q[2]))(fn(u0 + (u1 - u0) * u, v)), 10, 12, inside=lambda P: np.stack([P[:, 0], P[:, 1] * 0 + 0.575, P[:, 2]], 1), tint=tint, **PAINT)
    fs, _ = wing(0.0, 0.70, 0, -1.22, 0.62, 0.40, 0.07, 0.04, 0, 0.20, 0.24)
    for side in (1, -1):
        for u0, u1, tint in ((0, 0.62, main), (0.62, 0.64, GOLD), (0.64, 1, second)):
            fn = fs(side)
            surf(m, lambda u, v, fn=fn, u0=u0, u1=u1: (lambda q: (q[1], q[0] + 0.60, q[2]))(fn(u0 + (u1 - u0) * u, v)), 12 if tint is not GOLD else 1, 14, inside=lambda P: P * [0, 1, 1], tint=tint, **PAINT)

        def fin(x, y, side=side):
            z = -1.56 + x * side
            yy = 0.88 + y
            return np.stack([np.full(len(x), side * 0.030), yy, z], 1), np.tile([side * 1.0, 0, 0], (len(x), 1))
        for o in marks(mark, 0.22):
            decal(m, fin, o, second, lift=0.004, rings=2)
    m.stone((0, 0.545, -1.94), (0.06, 0.07, 0.10), 'marble', 2, 0, flat=False, tint=rgb(255, 120, 96), glow=1.0, rough=0.3, vary=0)
    # Rivets along the golden line.
    for s in (-1, 1):
        for z in np.linspace(-1.5, 0.9, 8 if LO else 26):
            x, y, _ = section(np.array(z), s * 0.44 * math.pi)
            m.stone((float(x), float(y), z), (0.012, 0.012, 0.012), 'metal', 1, 0, flat=False, tint=second * 0.8, rough=0.6, vary=0)


def marks(kind, size):
    """A heart, or the paw of a certain cat."""
    if kind == 'heart':
        return [heart(size)]
    a = np.linspace(0, TAU, 22, endpoint=False)
    oval = lambda x, y, w, h: np.stack([x + np.sin(a) * w, y + np.cos(a) * h], 1) * size
    return [oval(0, -0.18, 0.30, 0.24), oval(-0.38, 0.12, 0.10, 0.14), oval(-0.15, 0.32, 0.11, 0.16), oval(0.15, 0.32, 0.11, 0.16), oval(0.38, 0.12, 0.10, 0.14)]


def prop(m):
    """The propeller, turning around z."""
    m.lathe((0, 0, 0), [(0, -0.02), (0.118, -0.02), (0.118, 0.04), (0.105, 0.13), (0.072, 0.215), (0.03, 0.262), (0, 0.27)], 'metal', 26, axis='z', tint=GOLD, metal=0.95, rough=0.5, vary=0)
    for i in range(3):
        with m.at(roll=120 * i):
            for side in (1, -1):
                def f(u, v, side=side):
                    r = 0.06 + 0.72 * u
                    c = 0.155 * np.sin(np.clip(0.16 + u * 0.98, 0, 1) * math.pi) ** 0.55 * (1 - 0.15 * u) + 0.02
                    c = c * np.sqrt(np.clip(1 - np.clip((u - 0.86) / 0.14, 0, 1) ** 2, 0.0025, 1))
                    a = np.radians(52 - 34 * u)
                    x = (v - 0.45) * c
                    t = 0.030 * (1 - 0.6 * u) * np.sqrt(np.clip(1 - (2 * v - 1) ** 2, 0, 1)) * side
                    return x * np.cos(a) - t * np.sin(a), r, x * np.sin(a) + t * np.cos(a) + 0.03
                surf(m, f, 22, 8, 'timber', inside=lambda P: np.stack([P[:, 0] * 0, P[:, 1], P[:, 2] * 0 + 0.03], 1) * 1.0 + 0, tint=lambda P: np.where(P[:, 1:2] > 0.66, GOLD[None], rgb(132, 74, 42)[None]), rough=0.4, vary=0)


# ─────────────────────────────── on the way
def torus(R, r, n=26, a0=0.0, a1=TAU):
    a = np.linspace(a0, a1, n)
    return [(R + r * math.cos(t), r * math.sin(t)) for t in a]


def ring(m):
    """A golden ring that throws one ahead."""
    m.lathe((0, 0, 0), torus(2.45, 0.17), 'metal', 84, axis='z', tint=GOLD, metal=0.95, rough=0.55, vary=0)
    m.lathe((0, 0, 0), torus(2.29, 0.045, 12), 'marble', 84, axis='z', tint=rgb(255, 208, 110), glow=1.0, vary=0)
    for i in range(18):
        b = i / 18 * TAU
        d = np.array([math.sin(b), math.cos(b), 0])
        if i % 6 == 0:
            m.plate(heart(0.62), 0.16, 'marble', d * 2.66, 0.05, roll=0, tint=rgb(230, 52, 84), rough=0.25, glow=0.10, vary=0)
        else:
            m.stone(d * 2.64, (0.17, 0.17, 0.17), 'marble', 2, 0, flat=False, tint=rgb(255, 236, 200), rough=0.2, vary=0.02)


def arch(m):
    """A ring of old rock one flies through, with a garden on its back."""
    S, K = (72, 14) if LO else (200, 44)
    R = 11.6
    a = np.linspace(0, TAU, S + 1)[:-1]
    b = np.linspace(0, TAU, K + 1)[:-1]
    A, B = np.meshgrid(a, b, indexing='ij')
    ca, sa = np.cos(A), np.sin(A)
    lump = noise3(np.stack([sa.ravel() * 2.3, ca.ravel() * 2.3, 0 * A.ravel() + 4], 1)).reshape(A.shape)
    thick = 1.75 + 1.15 * np.clip(-ca, 0, 1) ** 1.5 + 0.55 * np.clip(ca, 0, 1) ** 4 + 0.75 * lump
    wide = thick * (1.18 + 0.2 * np.cos(2 * A + 1))
    rr = R + np.cos(B) * thick + 0.25 * thick
    p = np.stack([sa * rr, ca * rr, np.sin(B) * wide], -1).reshape(-1, 3).astype(F)
    c = np.stack([sa * (R + 0.25 * thick), ca * (R + 0.25 * thick), 0 * A], -1).reshape(-1, 3)
    o = p - c
    o /= np.linalg.norm(o, axis=1, keepdims=True)
    warp = p + np.stack([noise3(p * 0.4 + 1), noise3(p * 0.4 + 7), noise3(p * 0.4 + 17)], 1) * 0.8
    k = blocks(warp * 1.1, 1.0, m.rng, 240 if LO else 700)
    layer = p[:, 1] * 0.75 + 0.8 * noise3(p * 0.16)
    ledge = (layer - np.floor(layer)) ** 0.6
    d = 0.75 * fbm3(p * 0.27, 3) + 0.42 * np.clip(k, -1.3, 1.3) + 0.34 * (0.5 - ledge) + 0.14 * fbm3(p * 1.3, 3)
    # Inside, the way stays free.
    d = np.where(np.cos(B).ravel() < -0.2, np.maximum(d, -0.5) * 0.7, d)
    p = (p + o * d[:, None]).astype(F)
    i, j = np.meshgrid(np.arange(S), np.arange(K), indexing='ij')
    ix = lambda i, j: ((i % S) * K + (j % K)).ravel()
    q = np.stack([ix(i, j), ix(i + 1, j), ix(i + 1, j + 1), ix(i, j + 1)], -1)
    f = tri(q)
    n = smooth_normals(p, f)
    if (n * o).sum() < 0:
        f, n = f[:, ::-1], -n
    tint = rgb(222, 206, 186)[None] * (0.82 + 0.26 * noise3(p * 0.4) + 0.16 * (ledge - 0.5))[:, None]
    up = np.clip((n[:, 1:2] - 0.35) * 2.2, 0, 1)
    tint = tint * (1 - up) + tint * np.array([0.72, 0.88, 0.5]) * up
    m.put(p, f, 'rock', tint.astype(F), vary=0)
    P, N = p.reshape(S, K, 3), n.reshape(S, K, 3)
    rng = m.rng
    for _ in range(260 if LO else 620):
        s, t = int(rng.integers(0, S)), int(rng.integers(0, K))
        q, w = P[s, t], N[s, t]
        u = rng.random()
        if w[1] > 0.45:
            kind = 'tuft' if u < 0.62 else ('daisy', 'lavender', 'poppy', 'fern')[int(u * 100) % 4]
            m.card(kind, q - w * 0.06, unit(w * 0.5 + np.array([0, 1, 0]) + rng.normal(size=3) * 0.25), rng.normal(size=3), 0.55 + rng.random() * 0.5, sway=0.5, season=0.3, tint=(0.8, 0.95, 0.6) if kind == 'tuft' else (1, 1, 1), bend=0.7)
        elif w[1] < 0.35 and abs(w[2]) > 0.25 and u < 0.65:
            h = 1.0 + rng.random() * 1.9
            z = np.array([w[0] * 0.3, 0, w[2]])
            m.card('ivy' if u < 0.46 else 'bougainvillea', q + w * 0.16 - [0, h * 0.9, 0], (0, 1, 0), z, h, sway=0.35, season=0.4 if u < 0.46 else 0, shade=0.85, width=0.8)
    for ang, sc in ((-0.13, 0.62), (0.10, 0.8), (0.27, 0.5), (-0.36, 0.46)):
        s = int(ang / TAU * S) % S
        t = int(np.argmax(P[s, :, 1]))
        with m.at(P[s, t] - [0, 0.15, 0], scale=sc):
            cypress(m)


def gate(m):
    """The start: a chequered cloth between two balloons."""
    X = 13.2
    for s in (-1, 1):
        with m.at((X * s, -3.4, 0), yaw=40 * s, scale=1.5):
            balloon(m)
    top = lambda x: 9.6 - 1.5 * (1 - (x / X) ** 2)
    n, rows, h = 34, 3, 0.62
    ink = rgb(70, 42, 58)
    e = np.linspace(-X + 2.6, X - 2.6, n + 1)
    fold = lambda x: 0.10 * np.sin(x * 2.1) + 0.06 * np.sin(x * 4.7 + 1)
    for i in range(n):
        for r in range(rows):
            q = [(e[i + a], top(e[i + a]) - (r + b) * h, fold(e[i + a]) * (r + b) / rows) for a, b in ((0, 1), (1, 1), (1, 0), (0, 0))]
            t = CREAM if (i + r) % 2 else ink
            m.quad(q, 'denim', tint=t, vary=0.03)
            m.quad([(x, y, z - 0.012) for x, y, z in q[::-1]], 'denim', tint=t, vary=0.03)
    for y in (0, rows * h):
        m.tube([(x, top(x) - y, fold(x) * y / (rows * h)) for x in e], 0.035, 'straw', 7, tint=rgb(236, 206, 150))
    for s in (-1, 1):
        m.tube(curve([(s * (X - 2.6), top(X - 2.6), 0), (s * (X - 1.6), top(X) + 0.1, 0), (s * (X - 0.2), 6.6, 0.4)], 10), 0.03, 'straw', 6, tint=rgb(236, 206, 150))
        m.tube(curve([(s * (X - 2.6), top(X - 2.6) - rows * h, 0), (s * (X - 1.8), 3.2, 0), (s * (X - 0.5), -2.2, 0.3)], 12), 0.025, 'straw', 6, tint=rgb(236, 206, 150))
    m.plate(heart(3.1), 0.22, 'felt', (0, 7.2, 0.0), 0.09, tint=rgb(222, 54, 84), rough=1)
    m.plate(heart(2.45), 0.27, 'felt', (0, 7.2, 0.0), 0.05, tint=rgb(250, 200, 200), rough=1)
    for a0, a1 in ((-X + 2.6, 0), (0, X - 2.6)):
        bulbs(m, (a0, top(a0) - rows * h - 0.05, 0.1), (a1, top(a1) - rows * h - 0.05, 0.1), 0.5, 0.62)


def gift(m):
    """A box with something inside; one never knows what."""
    m.box((0, 0, 0), (1.15, 1.0, 1.15), 'felt', 0.07, rgb(252, 226, 196), rough=0.9)
    m.box((0, 0.46, 0), (1.27, 0.26, 1.27), 'felt', 0.06, rgb(255, 236, 210), rough=0.9)
    red = rgb(222, 40, 74)
    for yaw in (0, 90):
        m.box((0, 0.0, 0), (0.24, 1.025, 1.175), 'denim', 0.02, red, yaw=yaw, rough=0.7)
        m.box((0, 0.46, 0), (0.24, 0.28, 1.295), 'denim', 0.02, red, yaw=yaw, rough=0.7)
    for s in (-1, 1):
        for k, yaw in ((1.0, 0), (0.8, 90)):
            with m.at((0, 0.60, 0), yaw=yaw):
                def bow(u, v, s=s, k=k):
                    a = u * TAU
                    x = 0.62 * k * (1 - np.cos(a)) / 2
                    return s * x, 0.02 + 0.44 * k * np.sin(a) * (1 - np.cos(a)) / 2 + x * 0.42, (v - 0.5) * 0.30 * (0.35 + 0.65 * np.sin(a / 2))
                m.sheet(bow, 18, 3, 'denim', thick=0.016, tint=red, rough=0.7)
    m.stone((0, 0.64, 0), (0.18, 0.15, 0.18), 'denim', 2, 0.05, flat=False, tint=red * 0.9)
    for i in range(4):
        with m.at(yaw=90 * i):
            m.plate(heart(0.34), 0.05, 'marble', (0.33, -0.12, 0.59), 0.015, tint=GOLD, metal=0.7, rough=0.3, glow=0.2)


def puffy(m, size=0.8, tint=rgb(236, 38, 78), glow=0.10, rough=0.22):
    """A heart full of air."""
    o = heart(size, 32 if LO else 64)
    c = np.array([0, 0.03 * size])
    R = 7 if LO else 14
    for s in (1, -1):
        t = np.sin(np.linspace(0, math.pi / 2, R + 1))
        v = np.concatenate([np.column_stack([c + (o - c) * r, np.full(len(o), s * 0.27 * size * math.sqrt(max(0, 1 - r * r)) ** 1.0)]) for r in t])
        n = len(o)
        q = np.array([[r * n + i, (r + 1) * n + i, (r + 1) * n + (i + 1) % n, r * n + (i + 1) % n] for r in range(R) for i in range(n)])
        f = clean(v.astype(F), tri(q if s < 0 else q[:, ::-1]))
        nn = smooth_normals(v.astype(F), f)
        nn[:n] = [0, 0, s]
        if (nn[n * (R // 2):n * (R // 2 + 1), 2] * s).mean() < 0:
            f, nn = f[:, ::-1], -nn
            nn[:n] = [0, 0, s]
        # Both halves meet at the edge.
        nn[R * n:, 2] = 0
        nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
        m.put(v, f, 'marble', tint, uv=v[:, :2] * 0.4, n=nn, rough=rough, glow=glow, vary=0)


# ─────────────────────────────── islands of its own
def mill(m):
    """A windmill on a rock; its sails turn by themselves."""
    chunk(m, 5.2, 2, 11, 1.25)
    y = 0.42
    wall = rgb(250, 236, 212)
    drum(m, 1.75, 1.2, y, y + 5.2, 'plaster', 48, 14, tint=wall)
    drum(m, 1.86, 1.84, y - 0.5, y + 0.55, 'stonewall', 48, 2, tint=rgb(226, 212, 190))
    m.lathe((0, y + 5.2, 0), [(1.52, -0.05), (1.56, 0.03), (1.48, 0.10), (1.3, 0.35), (0.98, 0.9), (0.55, 1.5), (0.1, 1.95), (0, 1.98)], 'straw', 40, tint=rgb(190, 146, 92))
    m.stone((0, y + 7.25, 0), (0.24, 0.3, 0.24), 'metal', 2, 0, flat=False, tint=BRASS, metal=0.9, rough=0.6)
    for yy, a, w, h in ((1.0, 0, 0.95, 1.9), (3.4, 0, 0.6, 0.75), (2.4, 95, 0.55, 0.8), (3.7, -80, 0.5, 0.7), (1.4, 180, 0.6, 0.8)):
        r = 1.75 + (1.2 - 1.75) * ((yy) / 5.2)
        with m.at((math.sin(math.radians(a)) * r, y + yy, math.cos(math.radians(a)) * r), yaw=a):
            door = h > 1.5
            m.box((0, 0, 0.0), (w, h, 0.16), 'timber', 0.02, rgb(96, 60, 40) if door else rgb(255, 214, 140), glow=0 if door else 0.6)
            for s in (-1, 1):
                m.box((s * (w / 2 + 0.05), 0, 0.05), (0.12, h + 0.16, 0.2), 'timber', 0.02, OAK)
            m.box((0, h / 2 + 0.05, 0.05), (w + 0.3, 0.14, 0.24), 'timber', 0.02, OAK)
            if not door:
                m.box((0, 0, 0.09), (0.05, h, 0.05), 'timber', 0.008, OAK)
                m.box((0, 0, 0.09), (w, 0.05, 0.05), 'timber', 0.008, OAK)
                m.box((0, -h / 2 - 0.16, 0.2), (w + 0.2, 0.2, 0.26), 'timber', 0.02, rgb(150, 92, 60))
                for i in range(7):
                    m.card(('bougainvillea', 'rose', 'daisy')[i % 3], (-w / 2 + i * w / 6, -h / 2 - 0.1, 0.22), (0, 1, 0.5), (0, 0.2, 1), 0.42, sway=0.3, season=0)
    m.cyl((0, y + 5.0, 1.0), (0, y + 5.05, 1.95), 0.13, mat='timber', sides=12, tint=DARKWOOD)
    for i in range(26 if LO else 60):
        a, r = i * 2.4, 2.1 + (i * 0.37 % 1) * 2.4
        m.card(('tuft', 'daisy', 'tuft', 'poppy', 'lavender')[i % 5], (math.cos(a) * r, 0.30, math.sin(a) * r), (0.1, 1, 0.1), (math.cos(a), 0.4, math.sin(a)), 0.7, sway=0.5, season=0.3, tint=(0.8, 0.95, 0.6) if i % 5 in (0, 2) else (1, 1, 1))


def sails(m):
    m.lathe((0, 0, 0), [(0, -0.1), (0.16, -0.08), (0.2, 0), (0.16, 0.10), (0, 0.12)], 'metal', 16, axis='z', tint=BRASS, metal=0.9)
    for i in range(4):
        with m.at(roll=90 * i):
            m.box((0, 1.85, 0), (0.11, 3.7, 0.09), 'timber', 0.015, OAK)
            for k in range(9):
                m.box((0.42, 0.75 + k * 0.36, 0.0), (0.78, 0.045, 0.045), 'timber', 0.006, OAK)
            m.box((0.80, 2.2, 0), (0.045, 3.0, 0.045), 'timber', 0.006, OAK)

            def cloth(u, v):
                return 0.05 + 0.74 * u, 0.72 + 2.9 * v, 0.04 + 0.10 * np.sin(u * math.pi) + 0.02 * np.sin(v * 26)
            m.sheet(cloth, 6, 18, 'denim', thick=0.01, tint=CREAM, vary=0.02)
            m.plate(heart(0.55), 0.012, 'felt', (0.42, 2.9, 0.16), 0.003, tint=rgb(222, 70, 92))


def needle(m, seed=21):
    """A tall splinter of rock with a wood on its head."""
    chunk(m, 3.4, 3, seed, 3.3)


def garden(m):
    """A small island with a bench for two under a lantern string."""
    chunk(m, 4.2, 3, 31, 1.1)
    y = 0.36
    for s in (-1, 1):
        m.cyl((1.5 * s, y - 0.3, -0.4), (1.5 * s, y + 2.7, -0.4), 0.07, mat='timber', sides=10, tint=DARKWOOD)
    bulbs(m, (-1.5, y + 2.6, -0.4), (1.5, y + 2.6, -0.4), 0.4, 0.3)
    m.box((0, y + 0.46, 0), (1.5, 0.06, 0.42), 'timber', 0.015, OAK)
    m.box((0, y + 0.85, -0.22), (1.5, 0.34, 0.05), 'timber', 0.015, OAK, pitch=-10)
    for s in (-1, 1):
        m.box((0.6 * s, y + 0.22, 0), (0.07, 0.46, 0.38), 'timber', 0.015, DARKWOOD)
    m.box((-0.36, y + 0.55, 0), (0.42, 0.13, 0.38), 'knit', 0.05, rgb(222, 96, 110), roll=6)
    m.box((0.38, y + 0.55, 0), (0.42, 0.13, 0.38), 'knit', 0.05, rgb(90, 160, 168), roll=-5)
    for i in range(30 if LO else 80):
        a, r = i * 2.4, 1.2 + (i * 0.37 % 1) * 2.4
        m.card(('tuft', 'lavender', 'rose', 'tuft', 'daisy', 'fern')[i % 6], (math.cos(a) * r, 0.26, math.sin(a) * r), (0.1, 1, 0.1), (math.cos(a), 0.4, math.sin(a)), 0.7, sway=0.5, season=0.3, tint=(0.8, 0.95, 0.6) if i % 6 in (0, 3) else (1, 1, 1))


if __name__ == '__main__':
    names = ['planeA', 'planeB', 'planeC', 'prop', 'ring', 'arch', 'gate', 'gift', 'heart', 'mill', 'sails', 'needle', 'garden']
    ms = {n: Model(61 + i) for i, n in enumerate(names)}
    plane(ms['planeA'], rgb(206, 52, 80))
    plane(ms['planeB'], rgb(28, 118, 132))
    plane(ms['planeC'], rgb(238, 160, 44), mark='paw')
    prop(ms['prop'])
    ring(ms['ring'])
    arch(ms['arch'])
    gate(ms['gate'])
    gift(ms['gift'])
    puffy(ms['heart'])
    mill(ms['mill'])
    sails(ms['sails'])
    needle(ms['needle'])
    garden(ms['garden'])
    big = dict(arch=2.0, mill=1.2, needle=1.6, garden=1.2)
    pack(OUT / 'race.bin', build(ms, big, {n: -60 for n in names}))
