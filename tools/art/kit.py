"""
The modelling kit: every plank, tile and stone is its own bevelled piece.

Models are written in the game's axes (x right, y up, z towards the front), in
metres. Each vertex carries its surface (layers.json), colour, roughness, metal
and light; Blender adds the soft shade of corners and hollows; the result is
packed into a small file the game reads directly.
"""
import json
import math
import struct
import sys
import time
import zlib
from pathlib import Path

import numpy as np

F = np.float32
ROOT = Path(__file__).resolve().parents[2]
LAYERS = [x['name'] for x in json.loads((ROOT / 'src/features/world/engine/layers.json').read_text())['layers']]
LAYER = {n: i for i, n in enumerate(LAYERS)}
# `lo` among the arguments makes the lighter version for phones.
LO = 'lo' in sys.argv
OUT = ROOT / 'assets/world/model' / ('lo' if LO else 'hi')
TAU = 2 * math.pi


def rgb(*c):
    """An sRGB colour, 0..255 or '#rrggbb', as linear light."""
    if isinstance(c[0], str):
        c = [int(c[0][i:i + 2], 16) for i in (1, 3, 5)]
    c = np.array(c, dtype=F) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)


def rot(yaw=0.0, pitch=0.0, roll=0.0):
    """Turns around y (yaw), then x (pitch), then z (roll), in degrees."""
    a, b, c = np.radians([yaw, pitch, roll])
    ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
    rx = np.array([[1, 0, 0], [0, math.cos(b), -math.sin(b)], [0, math.sin(b), math.cos(b)]])
    rz = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return (ry @ rx @ rz).astype(F)


def tri(q):
    q = np.asarray(q, np.int32)
    return q if q.shape[1] == 3 else np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])


def smooth_normals(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    n = np.cross(b - a, c - a)  # area weighted: large faces stay flat, bevels turn round
    out = np.zeros_like(v)
    for k in range(3):
        np.add.at(out, f[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


class Model:
    def __init__(self, seed=1):
        self.parts, self.cards = [], []
        self.rng = np.random.default_rng(seed)
        self.stack = [(np.eye(3, dtype=F), np.zeros(3, F))]

    # ─────────── placing groups
    def at(self, pos=(0, 0, 0), yaw=0, pitch=0, roll=0, scale=1.0):
        """with m.at((x, y, z), yaw=30): everything added inside is moved together."""
        model = self

        class Group:
            def __enter__(self):
                r0, t0 = model.stack[-1]
                r = rot(yaw, pitch, roll) * scale
                model.stack.append((r0 @ r, r0 @ np.asarray(pos, F) + t0))

            def __exit__(self, *_):
                model.stack.pop()

        return Group()

    def put(self, v, f, mat, tint=None, uv=None, rough=1.0, metal=0.0, glow=0.0, n=None, shade=None, vary=0.10, keep_uv=False, uvk=1.0):
        """Adds a piece. Without uv, it is projected from its own box, with a random start so that no two match."""
        r0, t0 = self.stack[-1]
        v = np.asarray(v, F)
        f = tri(f)
        n = smooth_normals(v, f) if n is None else np.asarray(n, F)
        if uv is None:
            v, n, f, uv, idx = project(v, n, f)
            if isinstance(tint, np.ndarray) and tint.ndim == 2:
                tint = tint[idx]
            if isinstance(shade, np.ndarray):
                shade = shade[idx]
            if isinstance(glow, np.ndarray):
                glow = glow[idx]
        uv = np.asarray(uv, F) * uvk
        if not keep_uv:
            uv = uv + self.rng.random(2).astype(F) * 7
        k = len(v)
        t = np.ones((k, 3), F) if tint is None else np.broadcast_to(np.asarray(tint, F), (k, 3)).copy()
        t *= 1 + (self.rng.random() - 0.5) * 2 * vary
        s = np.linalg.norm(r0[:, 0])
        self.parts.append(dict(v=v @ r0.T + t0, f=f, n=n @ (r0 / s).T, uv=uv, layer=np.full(k, LAYER[mat], np.uint8), tint=t, rough=np.full(k, rough, F), metal=np.full(k, metal, F), glow=np.broadcast_to(np.asarray(glow, F), k).copy(), shade=np.ones(k, F) if shade is None else np.broadcast_to(np.asarray(shade, F), k).copy()))
        return self

    # ─────────── pieces
    def box(self, center, size, mat='timber', bevel=0.008, tint=None, yaw=0, pitch=0, roll=0, grain=None, **k):
        """A bevelled box; the grain follows its longest side unless told otherwise."""
        size = np.asarray(size, F)
        h = size / 2
        b = min(bevel, float(h.min()) * 0.9)
        if LO and b < 0.03:
            g = 'xyz'[int(np.argmax(size))] if grain is None else grain
            return self.slab(center, size, mat, grain=g, tint=tint, yaw=yaw, pitch=pitch, roll=roll, **k)
        v, f = [], []
        # 24 corners: each corner of the box cut into three.
        for ax in range(3):
            for sg in (-1, 1):
                o = [(ax + 1) % 3, (ax + 2) % 3]
                for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.zeros(3, F)
                    p[ax], p[o[0]], p[o[1]] = sg * h[ax], a * (h[o[0]] - b), c * (h[o[1]] - b)
                    v.append(p)
        v = np.array(v)
        ix = lambda ax, sg, a, c: (ax * 2 + (sg > 0)) * 4 + {(-1, -1): 0, (1, -1): 1, (1, 1): 2, (-1, 1): 3}[(a, c)]
        quads = []
        for ax in range(3):
            for sg in (-1, 1):
                q = [ix(ax, sg, *p) for p in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                quads.append(q if sg > 0 else q[::-1])
        for ax in range(3):
            a1, a2 = (ax + 1) % 3, (ax + 2) % 3
            for s1 in (-1, 1):
                for s2 in (-1, 1):
                    # Edge along ax, between faces a1 (side s1) and a2 (side s2).
                    p = [ix(a1, s1, s2, -1), ix(a1, s1, s2, 1), ix(a2, s2, 1, s1), ix(a2, s2, -1, s1)]
                    quads.append(p if s1 * s2 > 0 else p[::-1])
        tris = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    t = [ix(0, sx, sy, sz), ix(1, sy, sz, sx), ix(2, sz, sx, sy)]
                    tris.append(t if sx * sy * sz > 0 else t[::-1])
        f = np.concatenate([tri(quads), np.array(tris, np.int32)])
        f = outward(v, f)
        g = int(np.argmax(size)) if grain is None else 'xyz'.index(grain)
        n = smooth_normals(v, f)
        v2, n2, f2, uv, _ = project(v, n, f, g)
        r = rot(yaw, pitch, roll)
        return self.put(v2 @ r.T + np.asarray(center, F), f2, mat, tint, uv, n=n2 @ r.T, **k)

    def slab(self, center, size, mat, cuts=(1, 1, 1), bevel=0.0, grain='y', **k):
        """A box with subdivided faces, so that large walls catch soft shade."""
        size = np.asarray(size, F)
        vs, ns, fs, us = [], [], [], []
        off = 0
        for ax in range(3):
            a1, a2 = (ax + 1) % 3, (ax + 2) % 3
            n1, n2 = max(1, cuts[a1]), max(1, cuts[a2])
            for sg in (-1, 1):
                s, t = np.meshgrid(np.linspace(-0.5, 0.5, n1 + 1), np.linspace(-0.5, 0.5, n2 + 1), indexing='ij')
                p = np.zeros((s.size, 3), F)
                p[:, ax], p[:, a1], p[:, a2] = sg * size[ax] / 2, s.ravel() * size[a1], t.ravel() * size[a2]
                i, j = np.meshgrid(np.arange(n1), np.arange(n2), indexing='ij')
                q = np.stack([i * (n2 + 1) + j, (i + 1) * (n2 + 1) + j, (i + 1) * (n2 + 1) + j + 1, i * (n2 + 1) + j + 1], -1).reshape(-1, 4)
                if sg < 0:
                    q = q[:, ::-1]
                nn = np.zeros_like(p)
                nn[:, ax] = sg
                vs.append(p)
                ns.append(nn)
                fs.append(tri(q) + off)
                us.append(plane_uv(p, ax, 'xyz'.index(grain)))
                off += len(p)
        yaw = k.pop('yaw', 0)
        pitch = k.pop('pitch', 0)
        roll = k.pop('roll', 0)
        r = rot(yaw, pitch, roll)
        return self.put(np.concatenate(vs) @ r.T + np.asarray(center, F), np.concatenate(fs), mat, k.pop('tint', None), np.concatenate(us), n=np.concatenate(ns) @ r.T, **k)

    def wall(self, x0, x1, y0, y1, z, thick, mat, holes=(), cell=0.3, **k):
        """A wall facing +z with openings: (x, y, width, height, arched). Edges of the openings are closed."""
        xs = sorted({x0, x1, *[h[0] - h[2] / 2 for h in holes], *[h[0] + h[2] / 2 for h in holes]})
        ys = sorted({y0, y1, *[h[1] for h in holes], *[h[1] + h[3] for h in holes]})
        fine = lambda a: np.unique(np.concatenate([np.linspace(p, q, max(2, int((q - p) / cell) + 1)) for p, q in zip(a[:-1], a[1:])]).round(4))
        xs, ys = fine(xs), fine(ys)
        X, Y = np.meshgrid(xs, ys, indexing='ij')
        nx, ny = X.shape
        inside = lambda x, y: any(abs(x - h[0]) < h[2] / 2 and h[1] < y < h[1] + h[3] for h in holes)
        keep = [(i, j) for i in range(nx - 1) for j in range(ny - 1) if not inside((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)]
        idx = lambda i, j: i * ny + j
        q = np.array([[idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)] for i, j in keep])
        for side, zz in ((1, z + thick / 2), (-1, z - thick / 2)):
            p = np.stack([X.ravel(), Y.ravel(), np.full(X.size, zz)], 1).astype(F)
            n = np.tile(np.array([0, 0, side], F), (len(p), 1))
            used, inv = np.unique(tri(q if side > 0 else q[:, ::-1]), return_inverse=True)
            self.put(p[used], inv.reshape(-1, 3), mat, uv=p[used][:, :2] * [side, 1], n=n[used], keep_uv=True, vary=0, **k)
        for hx, hy, w, hh, arched in holes:
            for x, s in ((hx - w / 2, 1), (hx + w / 2, -1)):
                self.quad([(x, hy, z + thick / 2 * s), (x, hy, z - thick / 2 * s), (x, hy + hh, z - thick / 2 * s), (x, hy + hh, z + thick / 2 * s)], mat, **k)
            self.quad([(hx - w / 2, hy + hh, z + thick / 2), (hx - w / 2, hy + hh, z - thick / 2), (hx + w / 2, hy + hh, z - thick / 2), (hx + w / 2, hy + hh, z + thick / 2)], mat, **k)
            self.quad([(hx - w / 2, hy, z - thick / 2), (hx - w / 2, hy, z + thick / 2), (hx + w / 2, hy, z + thick / 2), (hx + w / 2, hy, z - thick / 2)], mat, **k)
            if arched:
                # Corners that round the top of the opening off.
                rad = w / 2
                a = np.linspace(0, math.pi / 2, 9)
                for s in (-1, 1):
                    cx, cy = hx, hy + hh - rad
                    arc = np.stack([cx + s * np.cos(a) * rad, cy + np.sin(a) * rad], 1)
                    corner = np.array([hx + s * rad, hy + hh])
                    for side, zz in ((1, z + thick / 2), (-1, z - thick / 2)):
                        p = np.concatenate([corner[None], arc])
                        p = np.column_stack([p, np.full(len(p), zz)]).astype(F)
                        t = np.array([[0, i + 1, i + 2] for i in range(8)])
                        if (s * side) > 0:
                            t = t[:, ::-1]
                        self.put(p, outward_to(p, t, (0, 0, side)), mat, uv=p[:, :2] * [side, 1], n=np.tile(np.array([0, 0, side], F), (len(p), 1)), keep_uv=True, vary=0, **k)
                    v = np.concatenate([np.column_stack([arc, np.full(9, z + thick / 2)]), np.column_stack([arc, np.full(9, z - thick / 2)])]).astype(F)
                    t = tri([[i, i + 1, i + 10, i + 9] for i in range(8)])
                    self.put(v, outward_to(v, t, None, (cx, cy, z)), mat, **k)
        return self

    def quad(self, pts, mat, uv=None, **k):
        p = np.asarray(pts, F)
        n = np.cross(p[1] - p[0], p[2] - p[0])
        n = n / max(np.linalg.norm(n), 1e-9)
        if uv is None:
            u = (p[1] - p[0]) / max(np.linalg.norm(p[1] - p[0]), 1e-9)
            w = np.cross(n, u)
            uv = np.stack([(p - p[0]) @ u, (p - p[0]) @ w], 1)
        return self.put(p, [[0, 1, 2, 3]], mat, uv=uv, n=np.tile(n, (4, 1)), **k)

    def lathe(self, center, profile, mat='timber', sides=24, axis='y', around=1.0, yaw=0, pitch=0, roll=0, squash=1.0, **k):
        """A turned shape from (radius, height) points."""
        p = np.asarray(profile, F)
        m = len(p)
        sides = less(sides)
        a = np.linspace(0, TAU * around, sides + 1)
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        rad = max(float(p[:, 0].max()), 1e-3)
        v = np.stack([np.outer(p[:, 0], np.sin(a)), np.repeat(p[:, 1:2], sides + 1, 1), np.outer(p[:, 0], np.cos(a)) * squash], -1).reshape(-1, 3)
        uv = np.stack([np.tile(a * rad, (m, 1)), np.repeat(length[:, None], sides + 1, 1)], -1).reshape(-1, 2)
        i, j = np.meshgrid(np.arange(m - 1), np.arange(sides), indexing='ij')
        s = sides + 1
        q = np.stack([i * s + j, i * s + j + 1, (i + 1) * s + j + 1, (i + 1) * s + j], -1).reshape(-1, 4)
        f = clean(v, tri(q))
        n = smooth_normals(v, f)
        if around == 1.0:
            # Close the seam.
            for r in range(m):
                t = n[r * s] + n[r * s + sides]
                n[r * s] = n[r * s + sides] = t / max(np.linalg.norm(t), 1e-9)
        for r in (0, m - 1):
            if p[r, 0] < 1e-5:
                t = n[r * s:(r + 1) * s].sum(0)
                n[r * s:(r + 1) * s] = t / max(np.linalg.norm(t), 1e-9)
        r = rot(yaw, pitch, roll)
        if axis == 'x':
            r = r @ rot(0, 0, -90)
        elif axis == 'z':
            r = r @ rot(0, 90, 0)
        return self.put(v @ r.T + np.asarray(center, F), f, mat, uv=uv, n=n @ r.T, **k)

    def cyl(self, a, b, r0, r1=None, mat='timber', sides=14, bevel=0.006, **k):
        """A round bar from a to b."""
        a, b = np.asarray(a, F), np.asarray(b, F)
        r1 = r0 if r1 is None else r1
        d = b - a
        L = float(np.linalg.norm(d))
        bv = min(bevel, r0 * 0.5, max(r1, 1e-4) * 0.5, L * 0.3)
        prof = [(0, 0), (r0 - bv, 0), (r0, bv), (r1, L - bv), (max(r1 - bv, 0), L), (0, L)]
        prof = dup(prof, (1, 4))
        d /= max(L, 1e-9)
        t = np.array([0, 1, 0], F)
        x = np.cross(t, d)
        s, c = np.linalg.norm(x), float(t @ d)
        if s < 1e-6:
            r = np.eye(3, dtype=F) if c > 0 else rot(0, 180, 0)
        else:
            x /= s
            K = np.array([[0, -x[2], x[1]], [x[2], 0, -x[0]], [-x[1], x[0], 0]])
            r = (np.eye(3) + K * s + K @ K * (1 - c)).astype(F)
        r0_, t0 = self.stack[-1]
        self.stack.append((r0_ @ r, r0_ @ a + t0))
        self.lathe((0, 0, 0), prof, mat, sides, **k)
        self.stack.pop()
        return self

    def tube(self, path, radius, mat='bark', sides=10, closed=False, wob=0.0, **k):
        """A pipe, rope or branch along points; radius may change on the way."""
        p = np.asarray(path, F)
        r = np.broadcast_to(np.asarray(radius, F), len(p))
        sides = less(sides)
        if LO and len(p) > 9 and not closed:
            keep = np.unique(np.r_[np.arange(0, len(p), 2), len(p) - 1])
            p, r = p[keep], r[keep]
        m = len(p)
        t = np.gradient(p, axis=0) if not closed else np.roll(p, -1, 0) - np.roll(p, 1, 0)
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        # A frame carried along, so that it never twists.
        a = np.zeros_like(p)
        ref = np.array([0, 1, 0], F) if abs(t[0, 1]) < 0.9 else np.array([1, 0, 0], F)
        a[0] = np.cross(t[0], ref)
        for i in range(1, m):
            a[i] = a[i - 1] - t[i] * (a[i - 1] @ t[i])
        a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
        b = np.cross(t, a)
        th = np.linspace(0, TAU, sides + 1)
        L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
        rr = r[:, None] * (1 + (wob * (np.sin(th * 3 + L[:, None] * 5) * 0.6 + np.sin(th * 5 - L[:, None] * 9) * 0.4) if wob else 0) * np.ones((m, sides + 1)))
        rr[:, -1] = rr[:, 0]
        v = p[:, None] + rr[..., None] * (np.cos(th)[None, :, None] * a[:, None] + np.sin(th)[None, :, None] * b[:, None])
        uv = np.stack([np.tile(th * max(float(r.mean()), 0.004), (m, 1)), np.repeat(L[:, None], sides + 1, 1)], -1)
        i, j = np.meshgrid(np.arange(m - 1), np.arange(sides), indexing='ij')
        s = sides + 1
        q = np.stack([i * s + j, i * s + j + 1, (i + 1) * s + j + 1, (i + 1) * s + j], -1).reshape(-1, 4)
        v, uv = v.reshape(-1, 3), uv.reshape(-1, 2)
        f = tri(q)
        n = smooth_normals(v, f)
        for i in range(m):
            x = n[i * s] + n[i * s + sides]
            n[i * s] = n[i * s + sides] = x / max(np.linalg.norm(x), 1e-9)
        # Point outwards.
        if ((v - np.repeat(p, s, 0)) * n).sum() < 0:
            f, n = f[:, ::-1], -n
        caps = []
        for i, sg in ((0, -1), (m - 1, 1)):
            if r[i] > 0.004 and not closed:
                caps.append((v[i * s:i * s + sides], p[i], t[i] * sg))
        self.put(v, f, mat, uv=uv, n=n, **k)
        for ring, c, nn in caps:
            vv = np.concatenate([ring, c[None]])
            ff = np.array([[i, (i + 1) % sides, sides] for i in range(sides)])
            self.put(vv, outward_to(vv, ff, nn), mat, n=np.tile(nn, (len(vv), 1)), **k)
        return self

    def stone(self, center, size, mat='rock', sub=2, lumps=0.18, seed=None, flat=True, yaw=None, **k):
        """A rounded stone with a few broken faces."""
        rng = self.rng if seed is None else np.random.default_rng(seed)
        v, f = ico(max(1, sub - 1) if LO else sub)
        d = np.ones(len(v), F)
        for _ in range(6):
            a = rng.normal(size=3) * 1.7
            d += np.sin(v @ a + rng.random() * 6.28).astype(F) * lumps * 0.38
        if flat:
            for _ in range(7):
                a = rng.normal(size=3)
                a /= np.linalg.norm(a)
                cut = 0.72 + rng.random() * 0.2
                h = (v * d[:, None]) @ a
                d = np.where(h > cut, d * cut / np.maximum(h, 1e-6), d)
        p = v * d[:, None] * np.asarray(size, F) * 0.5
        r = rot(rng.random() * 360 if yaw is None else yaw, 0, 0)
        return self.put(p @ r.T + np.asarray(center, F), f, mat, **k)

    def plate(self, outline, depth, mat='timber', center=(0, 0, 0), bevel=0.006, yaw=0, pitch=0, roll=0, **k):
        """A flat shape cut out of a board: outline in (x, y), thickness along z."""
        o = np.asarray(outline, F)
        if poly_area(o) < 0:
            o = o[::-1]
        m = len(o)
        e = np.roll(o, -1, 0) - o
        e /= np.maximum(np.linalg.norm(e, axis=1, keepdims=True), 1e-9)
        out = np.stack([e[:, 1], -e[:, 0]], 1)
        nn = out + np.roll(out, 1, 0)
        nn /= np.maximum((nn * out).sum(1, keepdims=True), 0.35)
        inner = o - nn * bevel
        h = depth / 2
        rings = [(inner, h), (o, h - bevel), (o, -h + bevel), (inner, -h)]
        v = np.concatenate([np.column_stack([r, np.full(m, z)]) for r, z in rings]).astype(F)
        f = []
        for a in range(3):
            for i in range(m):
                j = (i + 1) % m
                f.append([a * m + i, (a + 1) * m + i, (a + 1) * m + j, a * m + j])
        f = tri(f)
        t = ears(inner)
        f = np.concatenate([f, t, t[:, ::-1] + 3 * m])
        r = rot(yaw, pitch, roll)
        return self.put(v @ r.T + np.asarray(center, F), f, mat, **k)

    def sheet(self, fn, nu, nv, mat, double=True, thick=0.0, uvs=None, **k):
        """A bent surface: fn(u, v) gives points for u, v in 0..1."""
        u, w = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1), indexing='ij')
        p = np.asarray(fn(u, w), F)
        if p.shape[0] == 3:
            p = np.moveaxis(p, 0, -1)
        lu = np.linalg.norm(np.diff(p, axis=0), axis=-1).mean() * nu
        lv = np.linalg.norm(np.diff(p, axis=1), axis=-1).mean() * nv
        uv = np.stack([u * lu, w * lv], -1).reshape(-1, 2) if uvs is None else uvs(u, w).reshape(-1, 2)
        i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij')
        q = np.stack([i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1], -1).reshape(-1, 4)
        v, f = p.reshape(-1, 3), tri(q)
        n = smooth_normals(v, f)
        tint = k.pop('tint', None)
        if callable(tint):
            tint = tint(u, w).reshape(-1, 3)
        self.put(v + n * thick / 2, f, mat, tint, uv, n=n, **k)
        if double:
            self.put(v - n * thick / 2, f[:, ::-1], mat, tint, uv, n=-n, **k)
        return self

    # ─────────── leaves
    def card(self, kind, pos, along, face, size, sway=1.0, phase=None, season=1.0, shade=1.0, tint=(1, 1, 1), width=1.0, normal=None, bend=0.25):
        """One leafy card: `along` is where the stem points, `face` where the card looks."""
        a = np.asarray(along, F)
        a = a / max(np.linalg.norm(a), 1e-9)
        z = np.asarray(face, F)
        z = z - a * (z @ a)
        z = z / max(np.linalg.norm(z), 1e-9)
        x = np.cross(a, z)
        r0, t0 = self.stack[-1]
        s = np.linalg.norm(r0[:, 0])
        rows = 2 if LO else 3
        v, uv = [], []
        for i in range(rows):
            t = i / (rows - 1)
            for sx in (-0.5, 0.5):
                v.append(np.asarray(pos, F) + a * size * t + x * size * width * sx - z * size * bend * (t - 0.35) ** 2 - z * abs(sx) * size * bend * 0.35)
                uv.append((sx + 0.5, t))
        v = np.array(v, F)
        c = 2 * rows
        n = np.tile(z, (c, 1)) if normal is None else np.asarray(normal(v), F)
        f = np.array([[0, 1, 2], [2, 1, 3], [2, 3, 4], [4, 3, 5]][:c - 2], np.int32)
        ph = self.rng.random() if phase is None else phase
        leaf = np.array([[sway * (0.3 + 0.7 * (i // 2) / (rows - 1)), ph, season, shade] for i in range(c)], F)
        self.cards.append(dict(v=v @ r0.T + t0, f=f, n=n @ (r0 / s).T, uv=np.array(uv, F), kind=kind, leaf=leaf, tint=np.tile(np.asarray(tint, F), (c, 1))))
        return self


def less(sides):
    return max(5, int(round(sides * 0.6))) if LO and sides > 6 else sides


# ─────────────────────────────── geometry helpers
def dup(profile, at):
    """Doubles some points of a profile, so that the edge there stays crisp."""
    out = []
    for i, p in enumerate(profile):
        out.append(p)
        if i in at:
            out.append(p)
    return out


def plane_uv(p, ax, grain):
    a = [i for i in range(3) if i != ax]
    if grain in a:
        across = [i for i in a if i != grain][0]
        return np.stack([p[:, across], p[:, grain]], 1)
    return np.stack([p[:, a[0]], p[:, a[1]]], 1)


def project(v, n, f, grain=1):
    """Lays the drawing on each face from its nearest axis, doubling vertices only where the axis changes."""
    fn = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    ax = np.argmax(np.abs(fn), 1)
    key = f * 3 + ax[:, None]
    used, inv = np.unique(key, return_inverse=True)
    vi, va = used // 3, used % 3
    uv = np.zeros((len(used), 2), F)
    for a in range(3):
        m = va == a
        uv[m] = plane_uv(v[vi[m]], a, grain)
    return v[vi], n[vi], inv.reshape(-1, 3).astype(np.int32), uv, vi


def outward(v, f):
    c = v.mean(0)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    flip = (n * (v[f].mean(1) - c)).sum(1) < 0
    f = f.copy()
    f[flip] = f[flip][:, ::-1]
    return f


def outward_to(v, f, direction=None, toward=None):
    f = tri(f).copy()
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    d = np.asarray(direction, F)[None] if direction is not None else np.asarray(toward, F)[None] - v[f].mean(1)
    flip = (n * d).sum(1) < 0
    f[flip] = f[flip][:, ::-1]
    return f


def clean(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    return f[np.linalg.norm(np.cross(b - a, c - a), axis=1) > 1e-12]


def poly_area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * float((x * np.roll(y, -1) - np.roll(x, -1) * y).sum())


def ears(p):
    """Cuts a simple polygon into triangles."""
    idx = list(range(len(p)))
    out = []
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    guard = 0
    while len(idx) > 3 and guard < 20000:
        guard += 1
        m = len(idx)
        for k in range(m):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % m]
            a, b, c = p[i], p[j], p[l]
            if cross(a, b, c) <= 1e-12:
                continue
            if any(cross(a, b, p[q]) > 0 and cross(b, c, p[q]) > 0 and cross(c, a, p[q]) > 0 for q in idx if q not in (i, j, l)):
                continue
            out.append([i, j, l])
            idx.pop(k)
            break
        else:
            break
    if len(idx) == 3:
        out.append(idx)
    return np.array(out, np.int32)


_ICO = {}


def ico(sub):
    if sub not in _ICO:
        t = (1 + 5**0.5) / 2
        v = np.array([(-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0), (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t), (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1)], float)
        f = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
        v /= np.linalg.norm(v, axis=1, keepdims=True)
        for _ in range(sub):
            e = np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1)
            u, inv = np.unique(e, axis=0, return_inverse=True)
            inv = inv.reshape(-1)
            mid = v[u].mean(1)
            mid /= np.linalg.norm(mid, axis=1, keepdims=True)
            k, m = len(v), len(f)
            a, b, c = inv[:m] + k, inv[m:2 * m] + k, inv[2 * m:] + k
            f = np.concatenate([np.stack([f[:, 0], a, c], 1), np.stack([f[:, 1], b, a], 1), np.stack([f[:, 2], c, b], 1), np.stack([a, b, c], 1)])
            v = np.concatenate([v, mid])
        _ICO[sub] = (v.astype(F), f.astype(np.int32))
    return _ICO[sub]


def circle(r, n, start=0.0, end=TAU, cx=0.0, cy=0.0):
    a = np.linspace(start, end, n, endpoint=abs(end - start) < TAU - 1e-6)
    return np.stack([cx + np.cos(a) * r, cy + np.sin(a) * r], 1)


def heart(size, n=40):
    a = np.linspace(0, TAU, n, endpoint=False)
    x = 16 * np.sin(a) ** 3
    y = 13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a)
    return np.stack([x, y + 2.5], 1) * size / 32


def curve(points, n):
    """A soft line through the points."""
    p = np.asarray(points, F)
    m = len(p) - 1
    out = []
    for i in range(m):
        a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, m)]
        for t in np.linspace(0, 1, max(2, n // m), endpoint=False):
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    out.append(p[-1])
    return np.array(out, F)


# ─────────────────────────────── corner shade, in Blender
def bake_shade(v, f, distance, ground=None, samples=48, cards=None):
    import bpy

    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sys.path.insert(0, str(Path(__file__).parent))
    from blend import gpu

    gpu(sc)
    sc.cycles.samples = samples
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = distance

    def make(name, v, f):
        me = bpy.data.meshes.new(name)
        g = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(F)
        me.vertices.add(len(g))
        me.vertices.foreach_set('co', g.ravel())
        me.loops.add(f.size)
        me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
        me.polygons.add(len(f))
        me.polygons.foreach_set('loop_start', np.arange(0, f.size, 3, dtype=np.int32))
        me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
        me.update(calc_edges=True)
        ob = bpy.data.objects.new(name, me)
        sc.collection.objects.link(ob)
        return ob

    ob = make('m', v, f)
    if isinstance(ground, tuple):
        make('g', *ground)
    elif ground is not None:
        r = float(np.abs(v[:, [0, 2]]).max()) + 4
        make('g', np.array([(-r, ground, -r), (r, ground, -r), (r, ground, r), (-r, ground, r)], F), np.array([[0, 2, 1], [0, 3, 2]]))
    if cards is not None and len(cards[0]):
        make('c', *cards)
    m = bpy.data.materials.new('m')
    m.use_nodes = True
    ob.data.materials.append(m)
    at = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    ob.data.color_attributes.active_color = at
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    sc.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    a = np.empty(len(v) * 4, F)
    ob.data.color_attributes['ao'].data.foreach_get('color', a)
    return a.reshape(-1, 4)[:, 0]


def weld(p):
    """Drops vertices that are the same in every way."""
    key = np.concatenate([(p['v'] * 5000).round(), (p['n'] * 60).round(), (p['uv'] * 2000).round(), p['layer'][:, None], (p['tint'] * 250).round(), (p['glow'][:, None] * 250).round()], 1).astype(np.int32)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return {k: (inv.reshape(-1)[p['f']] if k == 'f' else p[k][first]) for k in p}


def build(models, distance=0.9, ground=0.0, power=1.0):
    """Joins the pieces of each named model, bakes the shade and returns arrays ready to pack."""
    out = {}
    for name, m in models.items():
        t = time.time()
        off = 0
        fs = []
        for p in m.parts:
            fs.append(p['f'] + off)
            off += len(p['v'])
        a = {k: np.concatenate([p[k] if k in p else np.zeros((len(p['v']), 3), F) for p in m.parts]) for k in sorted({k for p in m.parts for k in p} - {'f'})} if m.parts else None
        if a is not None:
            a['f'] = np.concatenate(fs).astype(np.int32)
            a = weld(a)
            g = ground(a['v']) if callable(ground) else ground.get(name, 0.0) if isinstance(ground, dict) else ground
            d = distance.get(name, 0.9) if isinstance(distance, dict) else distance
            # Leaves darken what they cover, but only a little: they let light through.
            ao = bake_shade(a['v'], a['f'], d, g)
            a['shade'] = np.clip(a['shade'] * np.clip(ao, 0, 1) ** power, 0.06, 1)
        cards = None
        if m.cards:
            off = 0
            fs = []
            for p in m.cards:
                fs.append(p['f'] + off)
                off += len(p['v'])
            cards = {k: np.concatenate([p[k] for p in m.cards]) for k in ('v', 'n', 'leaf', 'tint')}
            cards['uv'] = np.concatenate([p['uv'] / 4 * [0.985, 0.985] + 0.0019 + [card_corner(p['kind'])[0], card_corner(p['kind'])[1]] for p in m.cards]).astype(F)
            cards['f'] = np.concatenate(fs).astype(np.int32)
        out[name] = (a, cards)
        print(f"MODEL {name}: {0 if a is None else len(a['v'])} vertices, {0 if a is None else len(a['f'])} faces, {len(m.cards)} cards, {time.time() - t:.1f} s", flush=True)
    return out


CARDS = {k: i for i, k in enumerate(['beech', 'beechFull', 'oak', 'ivy', 'blossom', 'blossomFull', 'bougainvillea', 'cypress', 'lavender', 'daisy', 'poppy', 'fern', 'tuft', 'bush', 'rose', 'olive'])}


def card_corner(kind):
    i = CARDS[kind]
    return (i % 4) / 4, 0.75 - (i // 4) / 4


# ─────────────────────────────── packing
def octa(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    x, y = n[:, 0].copy(), n[:, 1].copy()
    m = n[:, 2] < 0
    x2 = (1 - np.abs(y)) * np.where(x >= 0, 1, -1)
    y2 = (1 - np.abs(x)) * np.where(y >= 0, 1, -1)
    return np.stack([np.where(m, x2, x), np.where(m, y2, y)], 1)


def order(f, count):
    """Renumbers vertices in the order they are first used: smaller files, faster drawing."""
    flat = f.ravel()
    _, first = np.unique(flat, return_index=True)
    seq = flat[np.sort(first)]
    new = np.empty(count, np.int32)
    new[seq] = np.arange(len(seq))
    return new[f], seq


def pack(path, built, extra=None):
    """All models of a set in one compressed file: a short index, then the numbers."""
    index, blob = [], []
    pos = 0

    def add(a):
        nonlocal pos
        b = a.tobytes()
        b += b'\0' * (-len(b) % 4)
        start = pos
        blob.append(b)
        pos += len(b)
        return start

    def planes(a):
        # Differences between neighbours, one column after the other, compress far better.
        d = np.diff(a.astype(np.int64), axis=0, prepend=np.zeros((1, a.shape[1]), np.int64))
        return (d.T & 0xFFFF).astype(np.uint16)

    for name, (solid, cards) in built.items():
        for kind, a in (('solid', solid), ('cards', cards)):
            if a is None:
                continue
            f, seq = order(a['f'], len(a['v']))
            v, n, uv = a['v'][seq], octa(a['n'][seq]), a['uv'][seq]
            lo, hi = v.min(0), v.max(0)
            span = np.maximum(hi - lo, 1e-6)
            q = np.round((v - lo) / span * 65535).astype(np.int64)
            ulo, uhi = uv.min(0), uv.max(0)
            us = np.maximum(uhi - ulo, 1e-6)
            uq = np.round((uv - ulo) / us * 65535).astype(np.int64)
            tint = np.clip(np.round(np.sqrt(np.clip(a['tint'][seq], 0, 1)) * 255), 0, 255).astype(np.uint8)
            e = dict(name=name, kind=kind, n=len(v), t=len(f), lo=lo.round(5).tolist(), span=span.round(6).tolist(), ulo=ulo.round(5).tolist(), uspan=us.round(6).tolist())
            e['pos'] = add(planes(q))
            e['nrm'] = add((np.round(n * 127).astype(np.int8)).T.copy())
            e['uv'] = add(planes(uq))
            e['tint'] = add(tint.T.copy())
            if 'si' in a:
                w = np.round(a['sw'][seq] * 255).astype(np.int64)
                w[:, 0] += 255 - w.sum(1)
                e['skin'] = add(np.concatenate([a['si'][seq].astype(np.uint8), w.astype(np.uint8)], 1).T.copy())
            shapes = sorted(k for k in a if k.startswith('morph_'))
            if shapes:
                e['morphs'] = []
                for k in shapes:
                    d = a[k][seq]
                    r = max(float(np.abs(d).max()), 1e-6)
                    e['morphs'].append([k[6:], round(r, 6), add(np.round(d / r * 127).astype(np.int8).T.copy())])
            if kind == 'solid':
                mat = np.stack([a['layer'][seq], np.clip(np.round(a['rough'][seq] * 128), 0, 255), np.clip(np.round(a['metal'][seq] * 255), 0, 255), np.clip(np.round(a['glow'][seq] * 255), 0, 255), np.clip(np.round(a['shade'][seq] * 255), 0, 255)]).astype(np.uint8)
                e['mat'] = add(mat)
            else:
                e['leaf'] = add(np.clip(np.round(a['leaf'][seq] * 255), 0, 255).astype(np.uint8).T.copy())
            i = f.ravel().astype(np.int64)
            d = np.diff(i, prepend=0)
            z = np.where(d >= 0, d * 2, -d * 2 - 1).astype(np.uint32)
            e['idx'] = add(np.concatenate([(z & 0xFFFF).astype(np.uint16), (z >> 16).astype(np.uint16)]))
            index.append(e)
    head = json.dumps(dict(meshes=index, extra=extra or {}), separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    raw = struct.pack('<I', len(head)) + head + b''.join(blob)
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(zlib.compress(raw, 9))
    print(f'PACKED {path.name}: {len(raw) // 1024} KB -> {path.stat().st_size // 1024} KB', flush=True)
