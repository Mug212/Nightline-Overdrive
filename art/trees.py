"""
Grows trees branch by branch and takes one picture of each from the side.
Run through art/make.mjs. Writes raw layers to the folder given after "--"; sheet.py packs them.
The game stands these pictures up as flat cards and lights them itself, so no light is baked in,
only the colour, the direction every spot faces, and how deep inside the crown it lies.
"""
import math
import sys

import bpy
import numpy as np

OUT = sys.argv[sys.argv.index('--') + 1]
ONLY = sys.argv[sys.argv.index('--') + 2:]  # names, or everything


class Tree:
    """Triangles with one colour per corner."""

    def __init__(self, seed):
        self.r = np.random.default_rng(seed)
        self.v, self.f, self.c, self.n = [], [], [], 0

    def add(self, verts, faces, cols):
        self.v.append(verts.astype(np.float32))
        self.f.append(faces + self.n)
        self.c.append(cols.astype(np.float32))
        self.n += len(verts)

    def limb(self, a, b, ra, rb, col, seg=6):
        """Tapered pieces of wood. a and b are lists of points."""
        a, b, ra, rb = np.atleast_2d(a), np.atleast_2d(b), np.atleast_1d(ra), np.atleast_1d(rb)
        d = b - a
        d /= np.linalg.norm(d, axis=1, keepdims=True) + 1e-9
        ref = np.where(np.abs(d[:, 2:3]) > 0.9, [[1.0, 0, 0]], [[0, 0, 1.0]])
        p = np.cross(d, ref)
        p /= np.linalg.norm(p, axis=1, keepdims=True) + 1e-9
        q = np.cross(d, p)
        w = np.arange(seg) / seg * 2 * np.pi
        ring = p[:, None] * np.cos(w)[None, :, None] + q[:, None] * np.sin(w)[None, :, None]
        n = len(a)
        b = b + d * rb[:, None] * 0.5
        verts = np.concatenate([a[:, None] + ring * ra[:, None, None], b[:, None] + ring * rb[:, None, None]], 1).reshape(-1, 3)
        i = np.arange(seg)
        j = (i + 1) % seg
        one = np.concatenate([np.stack([i, j, j + seg], 1), np.stack([i, j + seg, i + seg], 1)])
        faces = (one[None] + (np.arange(n) * seg * 2)[:, None, None]).reshape(-1, 3)
        tone = self.r.uniform(0.75, 1.2, (len(verts), 1)) if seg < 6 else self.r.uniform(0.90, 1.08, (len(verts), 1)) * np.tile(self.r.uniform(0.72, 1.18, seg), n * 2)[:, None]
        self.add(verts, faces, np.array(col)[None] * tone)

    def leaves(self, at, along, length, width, col, spread=0.18, side=None, spray=None):
        """Narrow diamonds that point along the given directions."""
        n = len(at)
        d = along / (np.linalg.norm(along, axis=1, keepdims=True) + 1e-9)
        s = self.r.normal(size=(n, 3)) if side is None else side + self.r.normal(size=(n, 3)) * 0.35
        s = np.cross(d, s)
        s /= np.linalg.norm(s, axis=1, keepdims=True) + 1e-9
        L = np.broadcast_to(length, (n,))[:, None] * self.r.uniform(0.7, 1.25, (n, 1))
        W = np.broadcast_to(width, (n,))[:, None] * self.r.uniform(0.7, 1.25, (n, 1))
        verts = np.stack([at, at + d * L * 0.45 + s * W, at + d * L, at + d * L * 0.45 - s * W], 1).reshape(-1, 3)
        faces = (np.array([[0, 1, 2], [0, 2, 3]])[None] + (np.arange(n) * 4)[:, None, None]).reshape(-1, 3)
        base = np.asarray(col, float)
        if base.ndim == 2:
            base = base[self.r.integers(0, len(base), n)]
        else:
            base = np.broadcast_to(base, (n, 3))
        tone = 1 + self.r.normal(size=(n, 1)) * spread
        if spray is not None:
            tone = tone * spray[:, None]
        hue = 1 + self.r.normal(size=(n, 3)) * spread * 0.35
        self.add(verts, faces, np.repeat(np.clip(base * tone * hue, 0.004, 1), 4, 0))

    def mesh(self):
        v, f, c = np.concatenate(self.v), np.concatenate(self.f), np.concatenate(self.c)
        me = bpy.data.meshes.new('tree')
        me.vertices.add(len(v))
        me.vertices.foreach_set('co', v.ravel())
        me.loops.add(len(f) * 3)
        me.loops.foreach_set('vertex_index', f.ravel().astype(np.int32))
        me.polygons.add(len(f))
        me.polygons.foreach_set('loop_start', np.arange(0, len(f) * 3, 3, dtype=np.int32))
        me.update()
        col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', np.concatenate([c, np.ones((len(c), 1), np.float32)], 1).ravel())
        return me


def fan(r, d, angle, n):
    """n directions at about this angle round d."""
    d = d / np.linalg.norm(d)
    ref = np.array([1.0, 0, 0]) if abs(d[2]) > 0.9 else np.array([0, 0, 1.0])
    p = np.cross(d, ref)
    p /= np.linalg.norm(p)
    q = np.cross(d, p)
    w = r.uniform(0, 2 * np.pi, n)
    return math.cos(angle) * d + math.sin(angle) * (np.cos(w)[:, None] * p + np.sin(w)[:, None] * q)


def conifer(t, H, R, bare, whorl, droop, tip, needles, wood, shape=0.85, ragged=0.22, per=6, gap=0.0):
    """Tiers of flat sprays on a straight trunk."""
    r = t.r
    k = np.linspace(0, 1, 26)
    line = np.stack([np.cumsum(r.normal(0, 0.012, 26)) * H * 0.02, np.cumsum(r.normal(0, 0.012, 26)) * H * 0.02, k * H], 1)
    rad = H * 0.0155 * (1 - k) ** 0.8 + 0.012
    t.limb(line[:-1], line[1:], rad[:-1], rad[1:], wood, 9)
    spots, ways, tiers = [], [], []
    z = bare * H
    while z < H * 0.985:
        u = (z / H - bare) / (1 - bare)
        reach = R * ((1 - u) ** shape) * (0.6 + 0.4 * min(1, u * 7)) * r.uniform(0.78, 1.1) + 0.05
        c = np.array([np.interp(z, line[:, 2], line[:, 0]), np.interp(z, line[:, 2], line[:, 1]), z])
        for w in np.arange(per) / per * 2 * np.pi + r.uniform(0, 6.28):
            if r.random() < gap:
                continue
            w += r.normal(0, 0.22)
            L = min(reach * r.normal(1, ragged), reach * 1.25, R * 1.02)
            if L < 0.06:
                continue
            sag, z0 = droop * r.uniform(0.4, 1.9), z + r.normal(0, whorl * H * 0.42)
            c = np.array([np.interp(z0, line[:, 2], line[:, 0]), np.interp(z0, line[:, 2], line[:, 1]), min(z0, H * 0.985)])
            m = max(4, int(L / 0.28))
            s = np.linspace(0, 1, m + 1)
            # Out, sagging under its own weight, and up again at the tip.
            out = np.stack([np.cos(w) * s * L, np.sin(w) * s * L, L * (-sag * s ** 1.5 + tip * s ** 4)], 1)
            pts = c + out
            t.limb(pts[:-1], pts[1:], 0.012 * L * (1 - s[:-1]) + 0.008, 0.012 * L * (1 - s[1:]) + 0.006, wood, 4)
            # Twigs left and right, longest in the middle.
            nt = max(5, int(L * 14))
            a = r.uniform(0.12, 1, nt)
            base = np.stack([np.interp(a, s, pts[:, i]) for i in range(3)], 1)
            sgn = np.where(r.random(nt) < 0.5, -1, 1)
            fwd = np.array([math.cos(w), math.sin(w), 0])
            lat = np.array([-math.sin(w), math.cos(w), 0])
            way = fwd * 0.75 + lat * sgn[:, None] * 0.8 + np.array([0, 0, -droop * 0.35]) + r.normal(0, 0.12, (nt, 3))
            way /= np.linalg.norm(way, axis=1, keepdims=True)
            tl = L * 0.34 * (1.1 - a) * r.uniform(0.6, 1.2, nt) + 0.14 * min(1, L)
            for q in np.linspace(0.05, 1, 9):
                p = base + way * (tl * q)[:, None]
                p[:, 2] -= tl * q * q * 0.5
                spots.append(p)
                ways.append(way)
                tiers.append(np.full(nt, u))
        z += whorl * H * (1.25 - 0.55 * u) * r.uniform(0.75, 1.25)
    p, w, u = np.concatenate(spots), np.concatenate(ways), np.concatenate(tiers)
    # Needles stand out from the twig all round.
    for _ in range(4):
        d = w + r.normal(0, 0.62, w.shape)
        d[:, 2] += 0.12
        t.leaves(p + r.normal(0, 0.02, p.shape), d, 0.21 * (1 - 0.5 * u), 0.019, needles, 0.26)
    # The leading shoot.
    n = 160
    k = r.random(n)
    at = np.stack([np.full(n, line[-1, 0]), np.full(n, line[-1, 1]), H * (0.95 + 0.055 * k)], 1)
    d = r.normal(size=(n, 3)) * [1, 1, 0.4] + [0, 0, 0.9]
    t.leaves(at, d, 0.24 * (1.15 - k), 0.02, needles, 0.24)


def colonise(r, stem, crown, step, kill, reach, rounds=170):
    """Branches that grow toward free light, as real ones do. Returns points and the parent of each."""
    pos, par = [p for p in stem], [-1] + list(range(len(stem) - 1))
    free = crown.copy()
    for _ in range(rounds):
        P = np.array(pos)
        d2 = ((free[:, None] - P[None]) ** 2).sum(2)
        near = d2.argmin(1)
        dist = np.sqrt(d2[np.arange(len(free)), near])
        keep = dist > kill
        use = keep & (dist < reach)
        if not use.any():
            break
        new = 0
        for i in np.unique(near[use]):
            v = free[use & (near == i)] - P[i]
            v = (v / np.linalg.norm(v, axis=1, keepdims=True)).sum(0) + r.normal(0, 0.18, 3) + np.array([0, 0, 0.05])
            n = np.linalg.norm(v)
            if n < 1e-6:
                continue
            q = P[i] + v / n * step
            if ((P - q) ** 2).sum(1).min() < (step * 0.35) ** 2:
                continue
            pos.append(q)
            par.append(int(i))
            new += 1
        free = free[keep]
        if not new or not len(free) or len(pos) > 5200:
            break
    return np.array(pos), np.array(par)


def lobes(r, n, parts):
    """Points inside some overlapping balls: (x, y, z, across, up)."""
    out = []
    for x, y, z, a, h in parts:
        d = r.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        out.append(np.array([x, y, z]) + d * (r.random((n, 1)) ** 0.42) * np.array([a, a, h]))
    return np.concatenate(out)


def broad(t, stem, parts, step, thick, wood, leaf, col, per=90, size=0.11, puff=0.42, droop=0.1, count=260, tipmax=None):
    r = t.r
    pos, par = colonise(r, stem, lobes(r, count, parts), step, step * 1.5, max(step * 9, 3.5 if step > 0.3 else 2))
    kids = np.zeros(len(pos))
    np.add.at(kids, par[1:], 1)
    # Every branch is as thick as all it carries: Leonardo's rule.
    area = np.zeros(len(pos))
    for i in range(len(pos) - 1, -1, -1):
        area[i] += 0.0001
        if par[i] >= 0:
            area[par[i]] += area[i]
    rad = thick * np.sqrt(area / area[0]) + 0.006
    i = np.arange(1, len(pos))
    t.limb(pos[par[i]], pos[i], rad[par[i]] if len(i) else rad, rad[i], wood, 6)
    thin = np.where(area < 0.0001 * (tipmax or 9))[0]
    # Many small leaves, thickest round the twig, and every spray a little lighter or darker than the next.
    per = int(per * 2.1)
    at = np.repeat(pos[thin], per, 0) + np.clip(r.normal(0, puff * 0.42, (len(thin) * per, 3)), -puff * 0.75, puff * 0.75) * [1, 1, 0.72]
    size *= 0.66
    way = r.normal(size=at.shape) + np.array([0, 0, -droop])
    t.leaves(at, way, size * 2.2 if leaf == 'long' else size * 1.5, size * 0.32 if leaf == 'long' else size * 0.55, col, 0.2, side=np.array([0, 0, 1.0]), spray=np.repeat(r.uniform(0.56, 1.44, len(thin)), per))
    return pos, rad


def trunk(r, h, lean=0.03, n=9):
    k = np.linspace(0, 1, n)
    return np.stack([np.cumsum(r.normal(0, lean, n)) * h * 0.2, np.cumsum(r.normal(0, lean, n)) * h * 0.2, k * h], 1) - [[0, 0, 0]]


G = lambda *c: np.array(c, float)
BARK, PALE, DARKBARK = G(0.17, 0.115, 0.075), G(0.5, 0.45, 0.37), G(0.085, 0.062, 0.045)


def deodar(t):
    conifer(t, 21, 4.6, 0.09, 0.024, 0.16, 0.10, G([0.055, 0.105, 0.048], [0.075, 0.13, 0.06], [0.045, 0.09, 0.05]), BARK, 0.8, 0.26, 6)


def spruce(t):
    conifer(t, 22, 3.3, 0.05, 0.021, 0.42, 0.16, G([0.034, 0.075, 0.038], [0.05, 0.098, 0.046]), DARKBARK, 0.92, 0.2, 7)


def kail(t):
    conifer(t, 22, 3.9, 0.38, 0.034, 0.06, 0.2, G([0.07, 0.125, 0.052], [0.09, 0.145, 0.06]), G(0.2, 0.12, 0.075), 0.5, 0.34, 5, 0.18)


def poplar(t):
    r = t.r
    broad(t, trunk(r, 6, 0.01), [(0, 0, 6 + i * 2.5, 1.35 - i * 0.12, 2.1) for i in range(6)], 0.42, 0.2, G(0.17, 0.15, 0.12), 'round', G([0.078, 0.125, 0.036], [0.102, 0.148, 0.044]), 130, 0.11, 0.5)


def eucalyptus(t):
    r = t.r
    broad(t, trunk(r, 9, 0.03), [(0.4, 0, 10.6, 2.0, 1.5), (-1.7, 0.4, 12.6, 1.8, 1.7), (1.7, -0.3, 13.6, 1.8, 1.8), (-0.5, 0.2, 15.2, 2.0, 2.0), (0.8, 0, 17.4, 1.5, 1.6), (-1.1, 0, 17.0, 1.1, 1.1)], 0.42, 0.22, G(0.5, 0.45, 0.38), 'long', G([0.092, 0.125, 0.062], [0.122, 0.148, 0.074]), 46, 0.16, 0.85, 1.1, 120)


def bamboo(t):
    r = t.r
    for i in range(40):
        w, h, out = i * 2.4, r.uniform(8, 13), r.uniform(0.2, 1.4) if i % 3 == 0 else r.uniform(1.2, 4.2)
        k = np.linspace(0, 1, 16)
        base = np.array([math.cos(w), math.sin(w)]) * r.uniform(0, 0.6)
        p = np.stack([base[0] + math.cos(w) * out * k ** 2.6, base[1] + math.sin(w) * out * k ** 2.6, h * (k - 0.13 * (out / 3) * k ** 4)], 1)
        t.limb(p[:-1], p[1:], 0.05 * (1 - k[:-1]) + 0.012, 0.05 * (1 - k[1:]) + 0.012, G([0.26, 0.27, 0.09])[0], 5)
        n = 700
        a = r.uniform(0.3, 1, n) ** 0.8
        at = np.stack([np.interp(a, k, p[:, i]) for i in range(3)], 1) + r.normal(0, 0.26, (n, 3)) * (0.6 + a[:, None])
        t.leaves(at, r.normal(size=(n, 3)) * 0.7 + [math.cos(w) * 0.5, math.sin(w) * 0.5, -0.7], 0.34, 0.028, G([0.2, 0.235, 0.06], [0.27, 0.26, 0.08], [0.15, 0.2, 0.055]), 0.2)


def snag(t):
    r = t.r
    broad(t, trunk(r, 6, 0.05), [(0, 0, 8.5, 2.6, 2.6), (0.7, 0, 11.5, 1.8, 1.9)], 0.42, 0.22, G(0.3, 0.26, 0.21), 'round', G(0.24, 0.2, 0.08), 3, 0.1, 0.3, 0.1, 210)


def neem(t):
    """The wide old tree of Indian roadsides."""
    r = t.r
    broad(t, trunk(r, 3.4, 0.05), [(0, 0, 8.4, 3.4, 2.6), (-3.7, 0.3, 7.0, 2.7, 1.9), (3.8, -0.2, 7.3, 2.6, 2.0), (-1.9, -0.6, 10.2, 2.4, 1.6), (2.2, 0.5, 10.0, 2.5, 1.7), (0.2, 2.6, 7.6, 2.6, 2.0), (0, -2.6, 7.4, 2.6, 2.0)],
          0.5, 0.34, BARK * 0.7, 'long', G([0.058, 0.100, 0.026], [0.082, 0.128, 0.034], [0.045, 0.082, 0.024]), 110, 0.13, 0.78, 0.5, 210)


def chinar(t):
    """The maple-leaved plane of Kashmir."""
    r = t.r
    broad(t, trunk(r, 3.0, 0.03), [(0, 0, 7.4, 3.3, 2.9), (-3.4, 0, 5.8, 2.3, 1.7), (3.5, 0.2, 6.3, 2.2, 1.9), (-2.1, 0.4, 8.7, 2.3, 1.9), (2.3, -0.3, 9.0, 2.0, 1.8), (0.2, 0, 11.0, 1.9, 1.5), (0, 2.4, 7.2, 2.4, 2.2), (0.2, -2.4, 7.0, 2.4, 2.2)],
          0.5, 0.33, G(0.15, 0.125, 0.095), 'round', G([0.075, 0.118, 0.028], [0.105, 0.142, 0.034], [0.058, 0.098, 0.027]), 90, 0.16, 0.74, 0.2, 210)


def apple(t):
    """An orchard tree of the Kashmir valley in September: low, round, and red with fruit."""
    r = t.r
    pos, rad = broad(t, trunk(r, 1.2, 0.05), [(0, 0, 2.9, 1.5, 1.0), (-1.4, 0.1, 2.5, 1.0, 0.8), (1.45, -0.1, 2.6, 1.0, 0.85), (-0.7, 0.2, 3.5, 0.95, 0.7), (0.8, 0, 3.45, 0.95, 0.7), (0, 1.3, 2.6, 1.0, 0.85), (0.1, -1.4, 2.6, 1.05, 0.85)],
                     0.24, 0.085, G(0.13, 0.105, 0.085), 'round', G([0.062, 0.105, 0.026], [0.088, 0.132, 0.034], [0.05, 0.088, 0.024]), 74, 0.105, 0.36, 0.3, 200)
    ends = pos[(rad < 0.03) & (pos[:, 2] > 1.5)]
    # Fruit hangs out at the ends of the branches, in twos and threes.
    n = 460
    at = ends[r.integers(0, len(ends), n)]
    at = np.repeat(at, 2, 0) + r.normal(0, 0.11, (n * 2, 3))
    push = at - np.array([0, 0, 2.7])
    at = at + push / (np.linalg.norm(push, axis=1, keepdims=True) + 0.3) * 0.07
    red = G([0.52, 0.035, 0.028], [0.56, 0.055, 0.032], [0.42, 0.022, 0.024])
    for k, c in enumerate(red):
        one = at[k::3]
        size = r.uniform(0.034, 0.05, len(one))
        for lo, hi, a, b in ((-1, -0.35, 0.45, 0.95), (-0.35, 0.35, 0.95, 1.0), (0.35, 0.95, 1.0, 0.5)):
            t.limb(one + size[:, None] * [0, 0, lo], one + size[:, None] * [0, 0, hi], size * a, size * b, c, 7)


def willow(t):
    r = t.r
    pos, rad = broad(t, trunk(r, 2.8, 0.05), [(0, 0, 7.3, 2.7, 2.0), (-2.7, 0, 6.8, 2.2, 1.5), (2.8, 0.2, 7.0, 2.2, 1.5), (0, 2.2, 6.9, 2.2, 1.5), (0, -2.2, 6.9, 2.2, 1.5)], 0.5, 0.27, BARK, 'long', G([0.14, 0.19, 0.05], [0.17, 0.22, 0.06]), 70, 0.11, 0.6, 0.9, 170)
    ends = pos[(rad < 0.07) & (pos[:, 2] > 4.4)]
    ends = ends[r.integers(0, len(ends), 2600)] + r.normal(0, 0.24, (2600, 3))
    # Long whips that hang almost to the ground.
    n = 34
    for e in ends:
        drop = min(e[2] - r.uniform(0.5, 2.4), r.uniform(2.4, 6.4))
        k = np.sort(r.random(n))
        away = e[:2] / (np.linalg.norm(e[:2]) + 0.5) * 0.7
        at = np.stack([e[0] + away[0] * k ** 0.6 + r.normal(0, 0.04, n), e[1] + away[1] * k ** 0.6 + r.normal(0, 0.04, n), e[2] - drop * k], 1)
        t.leaves(at, np.tile([0, 0, -1.0], (n, 1)) + r.normal(0, 0.3, (n, 3)), 0.27, 0.021, G([0.17, 0.23, 0.055], [0.21, 0.27, 0.07], [0.13, 0.19, 0.05]), 0.18)


def bush(t, col=G([0.1, 0.15, 0.04], [0.14, 0.18, 0.05]), bloom=None):
    r = t.r
    broad(t, trunk(r, 0.25, 0.1, 3), [(0, 0, 0.9, 0.95, 0.75), (-0.85, 0, 0.7, 0.65, 0.55), (0.85, 0.1, 0.75, 0.7, 0.55), (0.1, 0.6, 0.8, 0.7, 0.6)], 0.13, 0.05, BARK, 'round', col, 60, 0.05, 0.26, 0, 150)
    if bloom is not None:
        n = 420
        d = r.normal(size=(n, 3))
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        t.leaves(np.array([0, 0, 0.9]) + d * [1.35, 1.05, 0.78] * r.uniform(0.8, 1, (n, 1)), d, 0.1, 0.045, bloom, 0.1)


def oleander(t):
    """What grows in the middle of Indian motorways."""
    bush(t, G([0.09, 0.14, 0.05], [0.12, 0.17, 0.06]), G([0.72, 0.16, 0.3], [0.8, 0.62, 0.6]))


def blades(t, n, h, wide, lean, col, seed=None):
    r = t.r
    x = np.stack([r.normal(0, 0.36, n), r.normal(0, 0.3, n), np.zeros(n)], 1)
    d = np.stack([r.normal(0, lean, n) + x[:, 0] * 0.5, r.normal(0, lean, n), np.ones(n)], 1)
    H = h * r.uniform(0.45, 1.15, n)
    mid = x + d * (H * 0.55)[:, None]
    t.leaves(x, d, H * 0.7, wide, col, 0.2)
    bent = d + np.stack([d[:, 0] * 1.4, d[:, 1] * 1.4, np.full(n, -0.35)], 1)
    t.leaves(mid, bent, H * 0.55, wide * 0.8, col, 0.2)
    if seed is not None:
        t.leaves(mid + bent * 0.1, bent, H * 0.32, wide * 2.4, seed, 0.15)


def grass(t):
    blades(t, 900, 0.8, 0.011, 0.35, G([0.13, 0.2, 0.045], [0.17, 0.23, 0.055], [0.22, 0.24, 0.09]))


def reeds(t):
    blades(t, 620, 1.25, 0.012, 0.22, G([0.33, 0.27, 0.12], [0.27, 0.25, 0.1], [0.4, 0.33, 0.17]), G([0.5, 0.4, 0.24], [0.42, 0.33, 0.19]))


# name: (maker, seed, metres shown from side to side and from bottom to top, pixels)
CELLS = {
    'deodar': (deodar, 3, (11, 22), (256, 512)), 'spruce': (spruce, 5, (11, 22.4), (256, 512)),
    'kail': (kail, 9, (11, 22.4), (256, 512)), 'poplar': (poplar, 4, (10.5, 21), (256, 512)),
    'eucalyptus': (eucalyptus, 8, (10, 20), (256, 512)), 'bamboo': (bamboo, 2, (8.8, 13.2), (256, 384)),
    'snag': (snag, 6, (7.2, 14.4), (256, 512)), 'neem': (neem, 7, (13.4, 13.4), (512, 512)),
    'chinar': (chinar, 12, (13, 13), (512, 512)), 'willow': (willow, 21, (11.4, 9.6), (512, 432)),
    'apple': (apple, 17, (5.4, 4.556), (512, 432)),
    'bush': (bush, 1, (3.6, 2.1), (256, 150)), 'oleander': (oleander, 13, (3.6, 2.2), (256, 156)),
    'grass': (grass, 5, (2.4, 1.2), (256, 128)), 'reeds': (reeds, 5, (2.6, 1.9), (256, 187)),
}


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 40
    s.cycles.use_denoising = False
    s.cycles.max_bounces = 1
    s.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'
    s.render.film_transparent = True
    s.render.threads_mode = 'FIXED'
    s.render.threads = 3
    s.view_settings.view_transform = 'Raw'
    s.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'
    s.render.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    s.render.image_settings.color_depth = '16'
    vl = s.view_layers[0]
    vl.use_pass_diffuse_color = vl.use_pass_normal = vl.use_pass_ambient_occlusion = True
    w = bpy.data.worlds.new('w')
    s.world = w
    w.light_settings.distance = 2.2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.rotation_euler = (math.pi / 2, 0, 0)
    s.collection.objects.link(cam)
    s.camera = cam
    m = bpy.data.materials.new('leaf')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeAttribute')
    a.attribute_name = 'tint'
    b = nt.nodes.new('ShaderNodeBsdfDiffuse')
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs['Color'], b.inputs['Color'])
    nt.links.new(b.outputs['BSDF'], o.inputs['Surface'])
    return s, cam, m


def keep(name):
    """The layers as plain numbers, for sheet.py: colour, alpha, facing, openness."""
    import OpenImageIO as oiio
    im = oiio.ImageInput.open(f'{OUT}/{name}.exr')
    part, k = {}, 0
    while im.seek_subimage(k, 0):
        spec = im.spec()
        part[spec.channelnames[0].split('.')[1]] = np.asarray(im.read_image(k, 0, 0, spec.nchannels, 'float')).reshape(spec.height, spec.width, -1)
        k += 1
    im.close()
    np.savez_compressed(f'{OUT}/{name}.npz', colour=part['Diffuse Color'].astype(np.float16), alpha=part['Combined'][..., 3].astype(np.float16),
                        facing=part['Normal'].astype(np.float16), open=part['Ambient Occlusion'][..., 0].astype(np.float16))


s, cam, mat = scene()
for name, (make, seed, (w, h), (pw, ph)) in CELLS.items():
    if ONLY and name not in ONLY:
        continue
    t = Tree(seed)
    make(t)
    me = t.mesh()
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    s.collection.objects.link(o)
    cam.location = (0, -60, h / 2)
    cam.data.clip_end = 200
    cam.data.ortho_scale = max(w, h)
    s.world.light_settings.distance = max(0.15, h * 0.13)
    s.render.resolution_x, s.render.resolution_y = pw, ph
    s.render.filepath = f'{OUT}/{name}.exr'
    bpy.ops.render.render(write_still=True)
    keep(name)
    print('MADE', name, len(me.polygons), 'triangles', flush=True)
    bpy.data.objects.remove(o)
    bpy.data.meshes.remove(me)
