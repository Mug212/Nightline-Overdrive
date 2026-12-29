"""The player's coupe, modelled from its outline and written as a GLB.
Run by make.mjs: blender -b --python car.py -- <raw folder>. Lengths in metres. x is right, y up, and the
nose points to -z, as in the game. Material names are what the game goes by: see models.ts.

The outline is the one of COUPE in src/render/heroes.ts, so the car still fits its hit box, its cockpit and
its shadow. Half a car is modelled. The whole is cut with tools that reach past the middle, halved, and mirrored."""
import bisect
import math
import sys
from collections import Counter
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

raw = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
L, W, WHEEL_R, BASE, TRACK, Y0 = 4.44, 1.9, 0.34, 2.62, 1.6, 0.15
WX = W / 2
DECK = [(0, .5), (.03, .575), (.1, .66), (.25, .79), (.36, .84), (.7, .95), (.88, .955), (.955, .985), (.985, .995), (1, .94)]
BELT = [(0, .46), (.03, .53), (.09, .64), (.19, .77), (.32, .775), (.5, .79), (.66, .86), (.8, .915), (.93, .9), (1, .84)]
PLAN = [(0, .7), (.015, .83), (.06, .93), (.18, .985), (.36, .955), (.52, .945), (.68, .98), (.8, 1), (.92, .975), (.98, .915), (1, .87)]
ROOF = [(.31, .79), (.35, .87), (.45, 1.09), (.52, 1.2), (.59, 1.235), (.67, 1.215), (.76, 1.12), (.86, .995), (.92, .93)]
ROOF_W, BASE_W, FLARE, CREASE, DOME = .58, .89, .02, .016, .05
AXLES = [.5 - BASE / 2 / L, .5 + BASE / 2 / L]
ARCH = WHEEL_R + .055
Z = lambda t: (t - .5) * L
clamp = lambda v, a=0., b=1.: max(a, min(b, v))
lerp = lambda a, b, t: a + (b - a) * t
smooth = lambda t: (lambda c: c * c * (3 - 2 * c))(clamp(t))

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

# ---- Materials: name -> colour, roughness, metal. The game sets the shine itself, by the name --------
KINDS = {
    'Paint': ((1, 1, 1), .35, .6), 'Trim': ((.0035, .0038, .0045), .85, 0), 'Gloss': ((.0055, .006, .007), .12, .25),
    'Lens': ((.012, .014, .018), .08, .35), 'Head': ((1, 1, 1), .1, .2), 'Tail': ((.34, .01, .01), .12, .1),
    'Left': ((.32, .13, .02), .14, .1), 'Right': ((.32, .13, .02), .14, .1), 'Alloy': ((.42, .44, .47), .27, .95),
    'Caliper': ((.60, .035, .015), .3, .2), 'Glass': ((1, 1, 1), .05, .6), 'Tyre': ((1, 1, 1), .9, 0), 'Rim': ((1, 1, 1), .27, .95),
}
MATS = {}
for name, (c, rough, metal) in KINDS.items():
    m = MATS[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*((1, 1, 1) if name not in ('Glass', 'Tyre') else c), 1)
    p.inputs['Roughness'].default_value, p.inputs['Metallic'].default_value = rough, metal
ORDER = list(MATS)


def curve(k, t):
    """Smooth through all points and never beyond them. The same as curve() in CarBuilder.ts."""
    if t <= k[0][0]:
        return k[0][1]
    if t >= k[-1][0]:
        return k[-1][1]
    i = bisect.bisect_left([p[0] for p in k], t)
    (t0, v0), (t1, v1) = k[i - 1], k[i]
    slope = lambda a, b: (k[b][1] - k[a][1]) / (k[b][0] - k[a][0])
    mid = slope(i - 1, i)
    lim = lambda s: 0 if mid == 0 or s / mid < 0 else math.copysign(min(abs(s), 3 * abs(mid)), mid)
    m0 = lim((slope(i - 2, i - 1) + mid) / 2) if i > 1 else mid
    m1 = lim((mid + slope(i, i + 1)) / 2) if i < len(k) - 1 else mid
    h, u = t1 - t0, (t - t0) / (t1 - t0)
    return v0 * (1 + 2 * u) * (1 - u) ** 2 + m0 * h * u * (1 - u) ** 2 + v1 * u * u * (3 - 2 * u) + m1 * h * u * u * (u - 1)


def half_width(t):
    return curve(PLAN, t) * WX + sum(FLARE * math.exp(-(((t - a) * L) / .42) ** 2) for a in AXLES)


# ---- Meshes as plain lists: points, faces, and a material for each face ------------------------------
class Shape:
    def __init__(self):
        self.p, self.f, self.m, self.uv, self.n = [], [], [], {}, {}

    def grid(self, rows, mat, flip=False, closed=False):
        """rows of points. closed joins the last point of a row to its first."""
        base, n = len(self.p), len(rows[0])
        for r in rows:
            self.p += [tuple(map(float, q)) for q in r]
        for i in range(len(rows) - 1):
            for j in range(n if closed else n - 1):
                a, b = base + i * n + j, base + i * n + (j + 1) % n
                q = (a, b, b + n, a + n)
                self.f.append(q[::-1] if flip else q)
                self.m.append(mat)
        return base

    def fan(self, ring, centre, mat, flip=False):
        base = len(self.p)
        self.p += [tuple(map(float, q)) for q in ring] + [tuple(map(float, centre))]
        n = len(ring)
        for j in range(n):
            q = (base + j, base + (j + 1) % n, base + n)
            self.f.append(q[::-1] if flip else q)
            self.m.append(mat)

    def add(self, o):
        base, faces = len(self.p), len(self.f)
        self.p += o.p
        self.f += [tuple(i + base for i in f) for f in o.f]
        self.m += o.m
        for k, v in o.uv.items():
            self.uv[k + faces] = v
        return self

    def outward(self):
        """Turns a closed shape the right way out: first all faces alike, then the whole."""
        bm = bmesh.new()
        vs = [bm.verts.new(p) for p in self.p]
        fs = {}
        for i, f in enumerate(self.f):
            try:
                fs[i] = bm.faces.new([vs[k] for k in f])
            except ValueError:
                pass  # the same face twice
        bm.verts.index_update()
        bmesh.ops.recalc_face_normals(bm, faces=list(fs.values()))
        for i, b in fs.items():
            f, now = self.f[i], [v.index for v in b.verts]
            k = now.index(f[0])
            if now[(k + 1) % len(now)] != f[1]:
                self.f[i] = f[::-1]
                if i in self.uv:
                    self.uv[i] = self.uv[i][::-1]
        bm.free()
        v = 0
        for f in self.f:
            a = np.array(self.p[f[0]])
            for i in range(1, len(f) - 1):
                v += np.dot(a, np.cross(self.p[f[i]], self.p[f[i + 1]]))
        if v < 0:
            self.f = [f[::-1] for f in self.f]
            self.uv = {k: u[::-1] for k, u in self.uv.items()}
        return self

    def moved(self, fn):
        self.p = [tuple(map(float, fn(q))) for q in self.p]
        return self

    def bvh(self):
        return BVHTree.FromPolygons(self.p, self.f)

    def mesh(self, name):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.p, [], self.f)
        for k in ORDER:
            me.materials.append(MATS[k])
        me.polygons.foreach_set('material_index', [ORDER.index(k) for k in self.m])
        me.update()
        return bpy.data.objects.new(name, me)


# ---- The smooth body: half of it, closed along the middle ---------------------------------------------
SIDE = 24
DOWN = [1, .985, .96, .925, .88, .82, .74, .65, .55, .44, .33, .22, .11, 0]


def bulge(y, z):
    """The lip round a wheel."""
    out = 0
    for a in AXLES:
        r = math.hypot(y - WHEEL_R, z - Z(a))
        out += .013 * math.exp(-((r - ARCH - .012) / .026) ** 2) * smooth((y - .2) / .1)
    return out


def section(t):
    z, hw, ys = Z(t), half_width(t), curve(BELT, t)
    yc = max(curve(DECK, t), ys - .02)
    low = Y0 + .07 * max(0, 1 - min(t, 1 - t) / .05)
    out = [(0, low, z), (hw * .4, low, z), (hw * .78, low, z)]
    for i in range(SIDE):
        q = i / (SIDE - 1)
        y = lerp(low, ys - .035, q)
        h = clamp((y - Y0) / (ys - Y0))
        tuck = .085 * (1 - h / .42) ** 2 if h < .42 else .05 * ((h - .42) / .58) ** 2
        # A second soft line low on the door throws the light back up.
        scoop = -.010 * math.exp(-((h - .36) / .10) ** 2) * smooth((t - .36) / .06) * smooth((.68 - t) / .06)
        out.append((hw * (1 - tuck) + CREASE * math.exp(-((h - .8) / .07) ** 2) + scoop + bulge(y, z), y, z))
    xs = hw * .95 - .045
    out.append((hw * .95 - .012, ys - .012, z))
    for q in DOWN:
        x = xs * q
        y = ys + (yc - ys) * (1 - q ** 2.6)
        # Two folds run along the bonnet, and one over the boot.
        rise = smooth((t - .05) / .08) * smooth((.34 - t) / .05)
        y += .011 * rise * (smooth((x - .30) / .05) - smooth((x - .47 - .5 * t) / .10))
        out.append((x, y, z))
    return out


def soften(rows):
    """Rounds the edges of nose, tail and shoulder a little, which the outline alone leaves sharp."""
    a = np.array(rows)
    n = len(rows)
    for _ in range(3):
        b = a.copy()
        b[1:-1] = a[1:-1] * .5 + (a[:-2] + a[2:]) * .25
        k = np.array([1 if i < 12 or i > n - 13 else 0 for i in range(n)])[:, None, None]
        a = a * (1 - k) + b * k
        b = a.copy()
        j0 = 3 + SIDE - 3
        b[:, j0:j0 + 7] = a[:, j0:j0 + 7] * .5 + (a[:, j0 - 1:j0 + 6] + a[:, j0 + 1:j0 + 8]) * .25
        a = b
    a[:, 0, 0] = a[:, -1, 0] = 0
    return a


def make_body():
    ts = {lerp(i / 118, .5 - .5 * math.cos(math.pi * i / 118), .72) for i in range(119)}
    for a in AXLES:
        ts |= {a + s * k / L for s in (-1, 1) for k in (.34, .38, .395, .41, .43, .46)}
    rows = [section(t) for t in sorted(ts)]
    def cap(row, way):
        # The rounded face of nose and tail. Its upper edge keeps to the line of the deck all the way across.
        deck = [(x, y) for x, y, _ in row[-len(DOWN):]][::-1]
        top = lambda x: float(np.interp(x, [d[0] for d in deck], [d[1] for d in deck]))
        low = deck[-1][1] - .2
        out = []
        for k in (.03, .08, .16, .28, .42, .58, .74, .88, 1):
            up = [(top(x * (1 - k)) - top(x)) * smooth((y - low) / (top(x) - low)) for x, y, _ in row]
            out.append([(x * (1 - k), y + u, z + way * DOME * (1 - (1 - k) ** 2)) for (x, y, z), u in zip(row, up)])
        return out
    rows = cap(rows[0], -1)[::-1] + rows + cap(rows[-1], 1)
    a = soften(rows)
    # The tail: a lip at the top, drawn in where the lamps sit, out again at the bumper.
    for i in range(a.shape[0]):
        for j in range(a.shape[1]):
            x, y, z = a[i, j]
            k = smooth((z - Z(.955)) / .18)
            if k > 0:
                a[i, j, 2] += k * (.030 * math.exp(-((y - .955) / .05) ** 2) - .022 * math.exp(-((y - .74) / .09) ** 2) + .020 * math.exp(-((y - .47) / .09) ** 2) - .05 * smooth((.32 - y) / .16))
            k = smooth((Z(.05) - z) / .16)
            if k > 0:
                a[i, j, 2] += k * (.022 * smooth((.42 - y) / .2) + .018 * math.exp(-((y - .53) / .05) ** 2)) * -1
    s = Shape()
    s.grid(a, 'Paint')
    # Close the cut down the middle, so that this is a solid.
    n = a.shape[1]
    for i in range(a.shape[0] - 1):
        s.f.append((i * n, (i + 1) * n, (i + 1) * n + n - 1, i * n + n - 1))
        s.m.append('Trim')
    return weld(s).outward()


def weld(s, eps=1e-5):
    """Points that fell together become one, and faces without area go."""
    seen, to, pts = {}, [], []
    for p in s.p:
        k = tuple(round(c / eps) for c in p)
        if k not in seen:
            seen[k] = len(pts)
            pts.append(p)
        to.append(seen[k])
    f, m = [], []
    for face, mat in zip(s.f, s.m):
        q = [to[i] for i in face]
        q = [v for i, v in enumerate(q) if v != q[i - 1]]
        if len(set(q)) >= 3:
            f.append(tuple(q))
            m.append(mat)
    s.p, s.f, s.m = pts, f, m
    return s


def make_cabin():
    top = max(y for _, y in ROOF)
    rows = []
    n = 58
    for i in range(n + 1):
        u = i / n
        t = lerp(ROOF[0][0], ROOF[-1][0], lerp(u, .5 - .5 * math.cos(math.pi * u), .4))
        z, belt = Z(t), curve(BELT, t) - .03
        yr = max(curve(ROOF, t), belt + .01)
        wb, wr = half_width(t) * BASE_W, WX * ROOF_W
        wide = lambda y: lerp(wb, wr, clamp((y - belt) / (top - belt)) ** 1.18)
        slope = clamp((top - yr) / (top - belt))
        ye = max(belt, yr - .018 - .085 * math.sin(math.pi * min(slope, .999)))
        row = [(0, belt - .06, z), (wide(belt) * .98, belt - .06, z)]
        row += [(wide(lerp(belt, ye, q)), lerp(belt, ye, q), z) for q in np.linspace(0, 1, 12)]
        xe = wide(ye)
        row += [(xe * q, yr - (yr - ye) * q ** 3, z) for q in (.985, .95, .9, .82, .72, .6, .46, .31, .15, 0)]
        rows.append(row)
    a = np.array(rows)
    for _ in range(2):
        b = a.copy()
        b[:, 11:17] = a[:, 11:17] * .5 + (a[:, 10:16] + a[:, 12:18]) * .25
        a = b
    s = Shape()
    s.grid(a, 'Paint')
    m = a.shape[1]
    for i in range(n):
        s.f.append((i * m, (i + 1) * m, (i + 1) * m + m - 1, i * m + m - 1))
        s.m.append('Trim')
    s.f += [tuple(range(m)), tuple(n * m + j for j in range(m))[::-1]]
    s.m += ['Trim', 'Trim']
    return weld(s).outward()


BODY, CABIN = make_body(), make_cabin()


def mirrored(s):
    o = Shape()
    o.p, o.f, o.m = list(s.p), list(s.f), list(s.m)
    base = len(o.p)
    o.p += [(-x, y, z) for x, y, z in s.p]
    o.f += [tuple(i + base for i in f)[::-1] for f in s.f]
    o.m += s.m
    return o


class Skin:
    """A smooth surface to lay things on, with normals that know nothing of any cut."""

    def __init__(self, s):
        full = mirrored(s)
        # Without the wall down the middle.
        keep = [f for f, m in zip(full.f, full.m) if m == 'Paint']
        self.p = np.array(full.p)
        tris = [(f[0], f[i], f[i + 1]) for f in keep for i in range(1, len(f) - 1)]
        self.t = np.array(tris)
        a, b, c = (self.p[self.t[:, k]] for k in range(3))
        fn = np.cross(b - a, c - a)
        # Both halves meet in the middle, so points there have to share.
        ids, own = np.unique(np.round(self.p, 5), axis=0, return_inverse=True)
        own = own.reshape(-1)
        acc = np.zeros((len(ids), 3))
        for k in range(3):
            np.add.at(acc, own[self.t[:, k]], fn)
        acc /= np.maximum(np.linalg.norm(acc, axis=1, keepdims=True), 1e-12)
        self.n = acc[own]
        self.tree = BVHTree.FromPolygons(self.p.tolist(), self.t.tolist())

    def normal(self, i, q):
        a, b, c = (self.p[k] for k in self.t[i])
        v0, v1, v2 = b - a, c - a, np.array(q) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        v = (d11 * d20 - d01 * d21) / den if den else 0
        w = (d00 * d21 - d01 * d20) / den if den else 0
        n = self.n[self.t[i][0]] * (1 - v - w) + self.n[self.t[i][1]] * v + self.n[self.t[i][2]] * w
        return n / (np.linalg.norm(n) or 1)

    def hit(self, axis, u, v):
        o, d = {'front': ((u, v, -9), (0, 0, 1)), 'rear': ((u, v, 9), (0, 0, -1)), 'side': ((9, v, u), (-1, 0, 0)), 'top': ((u, 9, v), (0, -1, 0))}[axis]
        q, _, i, _ = self.tree.ray_cast(Vector(o), Vector(d))
        return None if q is None else (np.array(q), self.normal(i, q))


SKIN, CAB = Skin(BODY), Skin(CABIN)
AWAY = {'front': np.array([0, 0, -1.]), 'rear': np.array([0, 0, 1.]), 'side': np.array([1., 0, 0]), 'top': np.array([0, 1., 0])}


def slab(axis, q, mat, lo, hi, nu=8, nv=4, rnd=0., on=None, straight=False, floor=None, side=None, uv=None):
    """
    A plate that follows the body. q: four corners seen along the axis, u is z on the side and x elsewhere.
    lo and hi: where its underside and its face lie, measured from the surface. straight measures them along
    the axis and not square to the surface. floor and side name other materials for the underside and the edge.
    """
    on = on or SKIN
    at = lambda a, b: tuple(lerp(lerp(q[0][k], q[1][k], a), lerp(q[3][k], q[2][k], a), b) for k in (0, 1))
    c = at(.5, .5)
    top, low, par = [], [], []
    for j in range(nv + 1):
        rt, rl, rp = [], [], []
        for i in range(nu + 1):
            a, b = i / nu * 2 - 1, j / nv * 2 - 1
            ea, eb = a * math.sqrt(1 - b * b / 2), b * math.sqrt(1 - a * a / 2)
            a, b = lerp(a, ea, rnd), lerp(b, eb, rnd)
            u, v = at((a + 1) / 2, (b + 1) / 2)
            if i in (0, nu) and at(i / nu, .5)[0] == 0:
                u = 0  # rounded corners never open the middle
            for k in range(21):
                h = on.hit(axis, lerp(u, c[0], k / 20), lerp(v, c[1], k / 20))
                if h:
                    break
            assert h, f'nothing under {axis} {q}'
            n = AWAY[axis] if straight else h[1].copy()
            if u == 0 and axis != 'side':
                n[0] = 0  # both halves have to meet in the middle
            rt.append(h[0] + n * hi)
            rl.append(h[0] + n * lo)
            rp.append(((a + 1) / 2, (b + 1) / 2))
        top.append(rt)
        low.append(rl)
        par.append(rp)
    s = Shape()
    n = nu + 1
    s.grid(top, mat)
    if uv:
        x0, y0, x1, y1 = uv
        for j in range(nv):
            for i in range(nu):
                s.uv[j * nu + i] = [(lerp(x0, x1, par[b][a][0]), 1 - lerp(y1, y0, par[b][a][1])) for b, a in ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))]
    base = len(s.p)
    for r in low:
        s.p += [tuple(map(float, p)) for p in r]
    for j in range(nv):
        for i in range(nu):
            a = base + j * n + i
            s.f.append((a, a + n, a + n + 1, a + 1))
            s.m.append(floor or mat)
    rim = [i for i in range(n)] + [j * n + nu for j in range(1, nv + 1)] + [nv * n + i for i in range(nu - 1, -1, -1)] + [j * n for j in range(nv - 1, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        s.f.append((b, a, a + base, b + base))
        s.m.append(side or floor or mat)
    return s.outward()


def lathe(prof, mat, x=0., y=0., z=0., n=28, axis='z', start=0.):
    """prof: radius and place along the axis. mat may name one material per step."""
    rows = []
    for r, d in prof:
        ring = [(math.cos(start + i / n * 2 * math.pi) * r, math.sin(start + i / n * 2 * math.pi) * r) for i in range(n)]
        rows.append([(x + a, y + b, z + d) if axis == 'z' else (x + d, y + a, z + b) for a, b in ring])
    s = Shape()
    for i in range(len(rows) - 1):
        s.grid(rows[i:i + 2], mat if isinstance(mat, str) else mat[i], closed=True)
    return weld(s)


def cube(x, y, z, w, h, l, mat, r=.0, top=1., shift=0.):
    """A box with its long edges broken, so that they catch the light."""
    s = Shape()
    X, Y, V = w / 2, h / 2, l / 2
    r = min(r, X * .49, Y * .49, V * .49)
    def ring(y1, inset, k, dz):
        a, b = (X - inset) * k, (V - inset) * k
        c = r * k
        return [(x + sx * (a - (c if e else 0)), y + y1, z + dz + sz * (b - (0 if e else c))) for sx, sz, order in ((1, -1, (1, 0)), (1, 1, (0, 1)), (-1, 1, (1, 0)), (-1, -1, (0, 1))) for e in order]
    levels = [(-Y, r, 1, 0), (-Y + r, 0, 1, 0), (Y - r, 0, top, shift), (Y, r, top, shift)] if r else [(-Y, 0, 1, 0), (Y, 0, top, shift)]
    rows = [ring(*l) for l in levels]
    s.grid(rows, mat, closed=True)
    n = len(rows[0])
    s.f += [tuple(range(n)), tuple(n * (len(rows) - 1) + i for i in range(n))[::-1]]
    s.m += [mat, mat]
    return weld(s).outward()


# ---- What is cut out of the body ----------------------------------------------------------------------
cuts, cab_cuts, parts, glass = [], [], Shape(), Shape()
cut = lambda *a, **k: cuts.append(slab(*a, **k))


def top_only(s, faces):
    """Drops the underside, which nobody can see."""
    drop = set(range(faces, faces * 2))
    keep = [i for i in range(len(s.f)) if i not in drop]
    s.uv = {keep.index(k): u for k, u in s.uv.items() if k not in drop}
    s.f, s.m = [s.f[i] for i in keep], [s.m[i] for i in keep]
    return s


def put(*a, into=None, **k):
    s = slab(*a, **k)
    (parts if into is None else into).add(top_only(s, k.get('nu', a[5] if len(a) > 5 else 8) * k.get('nv', a[6] if len(a) > 6 else 4)))


def well(t):
    s = Shape()
    n = 72
    ring = lambda x, r: [(x, WHEEL_R + math.sin(i / n * 2 * math.pi) * r, Z(t) + math.cos(i / n * 2 * math.pi) * r) for i in range(n)]
    s.grid([ring(half_width(t) - .42, ARCH), ring(1.2, ARCH)], 'Trim', closed=True)
    s.fan(ring(half_width(t) - .42, ARCH), (half_width(t) - .42, WHEEL_R, Z(t)), 'Trim')
    s.fan(ring(1.2, ARCH), (1.2, WHEEL_R, Z(t)), 'Trim', flip=True)
    return weld(s).outward()


cuts += [well(t) for t in AXLES]
P = lambda *q: [(x * WX, y) for x, y in q]


def gap(axis, a, b, wide=.0065, deep=.016, n=10, on=None, into=None):
    """The dark line between two panels."""
    d = np.array(b, float) - np.array(a, float)
    s = np.array([-d[1], d[0]]) / np.linalg.norm(d) * wide / 2
    a, b = np.array(a, float), np.array(b, float)
    (cuts if into is None else into).append(slab(axis, [tuple(a - s), tuple(b - s), tuple(b + s), tuple(a + s)], 'Trim', -deep, .02, n, 1, on=on))




def shaft(q, z0, z1, mat='Trim'):
    """A straight hole along the car, from z0 to z1."""
    s = Shape()
    s.p = [(x, y, z) for z in (z0, z1) for x, y in q]
    s.f = [(0, 1, 2, 3), (7, 6, 5, 4)] + [(i, i + 4, (i + 1) % 4 + 4, (i + 1) % 4) for i in range(4)]
    s.m = [mat] * 6
    cuts.append(s.outward())


# Nose: lamps deep in the wings, a mouth with blades, a duct at each corner.
cut('front', P((.95, .605), (.50, .522), (.485, .566), (.935, .686)), 'Lens', -.055, .05, 14, 4)
put('front', P((.925, .655), (.515, .548), (.515, .560), (.925, .672)), 'Head', -.045, -.012, 16, 1)
put('front', P((.93, .609), (.915, .605), (.915, .660), (.93, .664)), 'Head', -.045, -.014, 1, 3)
for x in (.84, .735, .635):
    y = lerp(.555, .627, (x - .5) / .45) + .004
    c = lambda r, m, lo, hi, x=x, y=y: put('front', [(x * WX + r, y - r * .8), (x * WX - r, y - r * .8), (x * WX - r, y + r * .8), (x * WX + r, y + r * .8)], m, lo, hi, 8, 8, 1.)
    c(.031, 'Alloy', -.052, -.036)
    c(.025, 'Gloss', -.052, -.034)
    c(.017, 'Head', -.052, -.028)
shaft([(-.05, .232), (.62 * WX, .232), (.70 * WX, .422), (-.05, .422)], -2.8, -2.10)
for i in range(5):
    y = .245 + i * .038
    put('front', [(lerp(.62, .70, i / 4) * WX, y), (0, y), (0, y + .011), (lerp(.62, .70, i / 4) * WX, y + .011)], 'Gloss', -.075, -.014, 12, 1, straight=True)
for i in range(1, 6):
    x = i * .105
    put('front', [(x + .003, .225), (x - .003, .225), (x - .003, .415), (x + .003, .415)], 'Trim', -.08, -.03, 1, 3, straight=True)
cut('front', P((.905, .265), (.735, .245), (.765, .425), (.885, .455)), 'Trim', -.10, .08, 8, 6, .12, straight=True)
put('front', P((.875, .345), (.755, .325), (.757, .338), (.875, .360)), 'Gloss', -.06, -.012, 6, 1, straight=True)
put('front', P((.895, .425), (.775, .398), (.777, .406), (.893, .434)), 'Head', -.03, -.008, 6, 1, straight=True)
# Bonnet: two openings with blades, and the line round the lid.
cut('top', [(.20 * WX, Z(.27)), (.46 * WX, Z(.27)), (.42 * WX, Z(.215)), (.24 * WX, Z(.215))], 'Trim', -.045, .04, 6, 4, .05)
for i in range(4):
    t, k = .2235 + i * .012, i / 3
    a, b = WX * lerp(.24, .205, k), WX * lerp(.415, .452, k)
    s = slab('top', [(a, Z(t + .0062)), (b, Z(t + .0062)), (b, Z(t)), (a, Z(t))], 'Gloss', -.012, -.001, 5, 1)
    parts.add(s)
gap('top', (.745 * WX, Z(.30)), (.695 * WX, Z(.06)), n=26)
gap('top', (-.02, Z(.0605)), (.695 * WX, Z(.0605)), n=16)
# Flank: doors, a slot behind the wheel, handle, skirt.
gap('side', (Z(.375), .28), (Z(.375), .775), n=22)
gap('side', (Z(.66), .28), (Z(.66) + .08, .84), n=22)
gap('side', (Z(.375) - .003, .28), (Z(.66) + .003, .28), n=24)
gap('side', (Z(.918), .635), (Z(.99), .640), n=8)
gap('side', (Z(.085), .555), (Z(.030), .50), n=8)
for i in range(3):
    z = Z(.352) + i * .058
    cut('side', [(z + .026, .44), (z, .44), (z + .044, .64), (z + .070, .64)], 'Trim', -.05, .04, 2, 8, .06)
cut('side', [(Z(.61) + .095, .718), (Z(.61) - .095, .712), (Z(.61) - .095, .752), (Z(.61) + .095, .758)], 'Trim', -.022, .03, 8, 4, .18)
put('side', [(Z(.61) + .088, .7235), (Z(.61) - .075, .7185), (Z(.61) - .075, .7465), (Z(.61) + .088, .7515)], 'Paint', -.018, .004, 8, 3, .12)
put('side', [(Z(.697), .148), (Z(.303), .148), (Z(.303), .195), (Z(.697), .235)], 'Gloss', -.05, .018, 22, 3)
put('side', [(Z(.697), .152), (Z(.303), .152), (Z(.303), .162), (Z(.697), .162)], 'Trim', 0, .040, 22, 1)
put('side', [(Z(.100), .470), (Z(.078), .468), (Z(.078), .486), (Z(.100), .488)], 'Right', -.004, .004, 3, 2, .15)

# Tail: a dark band sunk into the body with one line of light, and everything below it.
cut('rear', [(-.03, .662), (.925 * WX, .662), (.925 * WX, .818), (-.03, .818)], 'Gloss', -.040, .06, 26, 5, .03, straight=True)
put('rear', P((0, .752), (.895, .752), (.895, .775), (0, .775)), 'Tail', -.040, -.006, 26, 1, straight=True)
put('rear', P((.875, .690), (.900, .690), (.900, .755), (.880, .755)), 'Tail', -.040, -.008, 1, 3, straight=True)
put('rear', P((.56, .686), (.878, .686), (.878, .700), (.56, .700)), 'Tail', -.040, -.010, 8, 1, straight=True)
put('rear', P((.58, .712), (.862, .712), (.866, .738), (.58, .738)), 'Right', -.040, -.018, 8, 1, straight=True)
for i in range(14):
    x = .02 + i * .036
    put('rear', [(x, .690), (x + .022, .690), (x + .022, .738), (x, .738)], 'Lens', -.040, -.030, 1, 1, straight=True)
cut('rear', [(-.03, .487), (.345, .487), (.365, .647), (-.03, .647)], 'Gloss', -.030, .06, 6, 4, .06, straight=True)
put('rear', [(.10, .634), (.20, .634), (.20, .642), (.10, .642)], 'Head', -.03, -.004, 3, 1, straight=True)
cut('rear', P((.735, .415), (.875, .425), (.875, .585), (.795, .575)), 'Trim', -.08, .06, 5, 6, .05, straight=True)
for y in (.455, .495, .535):
    put('rear', P((.745, y), (.872, y + .004), (.872, y + .013), (.755, y + .009)), 'Gloss', -.05, -.010, 3, 1, straight=True)
cut('rear', P((.45, .452), (.70, .452), (.70, .472), (.45, .472)), 'Lens', -.012, .04, 6, 1, .05, straight=True)
put('rear', P((.455, .455), (.695, .455), (.695, .469), (.455, .469)), 'Tail', -.012, -.001, 6, 1, straight=True)
shaft([(-.05, .05), (.75 * WX, .05), (.69 * WX, .412), (-.05, .412)], 1.92, 2.8)
for i in range(4):
    parts.add(cube(i * .14, .262, 2.13, .013, .19, .26, 'Gloss', .004, .8, -.02))
parts.add(cube(.0, .20, 2.03, 1.24, .02, .42, 'Trim', .004))
gap('rear', (.70 * WX, .425), (.955 * WX, .40), n=5)
for x in (.46, .6):
    end = 2.22 + .058 + .05 * (1 - (x / WX) ** 2)
    parts.add(lathe([(.046, 1.95 - end), (.046, -.10), (.054, -.075), (.0555, -.006), (.053, 0), (.0475, 0), (.045, -.006), (.043, -.10)], 'Alloy', x, .325, end, 30))
    parts.add(lathe([(.043, -.10), (.0001, -.10)], 'Trim', x, .325, end, 30))
# The edge of the boot lid, and its spoiler lip in black.
gap('top', (.0, Z(.945)), (.76 * WX, Z(.945)), n=16)
put('top', [(0, Z(.997)), (.80 * WX, Z(.995)), (.80 * WX, Z(.978)), (0, Z(.978))], 'Gloss', -.006, .009, 22, 2)


def lip(front, y, h, out, deep, reach, mat):
    """A blade that follows the outline of the nose or tail, with a broken edge."""
    at = lambda k: k if front else 1 - k
    line = [(half_width(at(reach * (1 - i / 14))) + out, Z(at(reach * (1 - i / 14)))) for i in range(15)]
    w0, sgn = half_width(at(0)), -1 if front else 1
    line += [((w0 + out) * (1 - k), sgn * (L / 2 + DOME * (1 - (1 - k) ** 2) + out * k + (.020 if front else -.045) * smooth(k * 4))) for k in np.linspace(.05, 1, 18)]
    rows = []
    for inset, dy in ((1, h / 2), (.03, h / 2), (.008, h * .3), (0, 0), (.008, -h * .3), (.03, -h / 2), (1, -h / 2)):
        rows.append([(x * (1 - inset * .25), y + dy, z - sgn * inset * deep) for x, z in line])
    s = Shape()
    s.grid(rows, mat, flip=front)
    return s


parts.add(lip(True, .135, .024, .034, .30, .12, 'Trim'))
parts.add(lip(False, .205, .05, -.012, .30, .05, 'Trim'))

# ---- Cabin: windows let into it, with a black seal round each ------------------------------------------
cab = dict(on=CAB)
SCREEN = [(-.03, Z(.505)), (.545 * WX, Z(.505)), (.785 * WX, Z(.330)), (-.03, Z(.330))]
cab_cuts.append(slab('top', SCREEN, 'Gloss', -.012, .05, 16, 14, .02, **cab))
half = lambda k: [(0, Z(.4995)), (.53 * WX, Z(.4995)), (.765 * WX, Z(.336)), (0, Z(.336))]
put('top', half(1), 'Glass', -.012, -.0035, 16, 14, .02, uv=(.5, 0, 1, .5), into=glass, **cab)
cab_cuts.append(slab('top', [(-.03, Z(.902)), (.675 * WX, Z(.902)), (.510 * WX, Z(.688)), (-.03, Z(.688))], 'Gloss', -.012, .05, 14, 14, .02, **cab))
put('top', [(0, Z(.895)), (.658 * WX, Z(.895)), (.498 * WX, Z(.694)), (0, Z(.694))], 'Glass', -.012, -.0035, 14, 14, .02, uv=(.25, .5, .5, 1), into=glass, **cab)
for i in range(3):
    t, w = .750 + i * .045, WX * (.545 + i * .03)
    put('top', [(0, Z(t + .011)), (w, Z(t + .011)), (w * .985, Z(t)), (0, Z(t))], 'Gloss', .006, .020, 14, 1, **cab)
cab_cuts.append(slab('side', [(Z(.795), .938), (Z(.393), .823), (Z(.518), 1.128), (Z(.703), 1.108)], 'Gloss', -.012, .05, 26, 10, .02, **cab))
put('side', [(Z(.660), .915), (Z(.418), .845), (Z(.523), 1.112), (Z(.660), 1.100)], 'Glass', -.012, -.0035, 16, 10, .015, uv=(.5, .5, .8, 1), into=glass, **cab)
put('side', [(Z(.777), .950), (Z(.670), .919), (Z(.670), 1.098), (Z(.700), 1.092)], 'Glass', -.012, -.0035, 10, 10, .015, uv=(.8, .5, 1, 1), into=glass, **cab)
# A strip along the foot of the side windows, a line down the roof, wipers, and the fin of the aerial.
put('side', [(Z(.790), .934), (Z(.398), .820), (Z(.400), .828), (Z(.788), .943)], 'Alloy', -.004, .004, 26, 1, **cab)
gap('top', (.505 * WX, Z(.545)), (.495 * WX, Z(.680)), .010, .008, 14, CAB, cab_cuts)
for x0, x1, t0, t1 in ((.04, .54, .344, .358), (-.03, -.03, 0, 0)):
    if t1:
        put('top', [(x0, Z(t0) + .012), (x1, Z(t1) + .008), (x1, Z(t1) - .004), (x0, Z(t0) - .010)], 'Trim', .002, .016, 12, 1, **cab)
fin = Shape()
fin.grid([[(w * k, 1.222 + h, Z(.70) + d) for w, h, d in ((.020, 0, -.075), (.020, 0, .075), (.007, .052, .080), (.004, .054, .055))] for k in (0, 1)], 'Paint')
fin.grid([[(.020, 1.222, Z(.70) - .075), (.004, 1.276, Z(.70) + .055)], [(0, 1.222, Z(.70) - .105), (0, 1.279, Z(.70) + .055)]], 'Paint')
fin.grid([[(.004, 1.276, Z(.70) + .055), (0, 1.279, Z(.70) + .055)], [(.007, 1.274, Z(.70) + .080), (0, 1.276, Z(.70) + .082)]], 'Paint')
fin.grid([[(.007, 1.274, Z(.70) + .080), (0, 1.276, Z(.70) + .082)], [(.020, 1.222, Z(.70) + .075), (0, 1.222, Z(.70) + .080)]], 'Paint')
FIN = fin


def pod():
    """The door mirror. It sits where the cockpit expects it."""
    x, y, z, w, h, l = .982, .920, -.333, .185, .115, .17
    s = Shape()
    n = 28
    def ring(size, dz):
        out = []
        for i in range(n):
            a = i / n * 2 * math.pi
            c, q = math.cos(a), math.sin(a)
            f = 1 / (abs(c) ** 3 + abs(q) ** 3) ** (1 / 3)
            # Lower on the outside, and swept back there.
            px = c * f * w / 2 * size
            out.append((x + px, y + q * f * h / 2 * size * (1 - .10 * (px / w + .5)), z + dz * l + .018 * (px / w + .5) * (dz < .4)))
        return out
    prof = [(.05, -.5), (.32, -.485), (.55, -.44), (.74, -.36), (.88, -.22), (.965, -.03), (1, .2), (1, .42), (.985, .49), (.955, .5)]
    s.grid([ring(*p) for p in prof], 'Paint', closed=True)
    s.fan(ring(.05, -.5), (x, y, z - .5 * l), 'Paint', flip=True)
    s.grid([ring(.955, .5), ring(.90, .47)], 'Trim', closed=True)
    s.fan(ring(.90, .47), (x, y, z + .475 * l), 'Lens')
    s = weld(s).outward()
    lamp = Shape()
    lamp.grid([[(x + w * .5 * k + .0015, y - .006 + dy, z - .02 + (.02 if k < .9 else 0) - (1 - k) * .25) for k in (.55, .8, .97)] for dy in (-.005, .005)], 'Right')
    s.add(cube(.885, .873, -.328, .16, .022, .055, 'Trim', .006))
    s.add(cube(.835, .855, -.328, .05, .05, .075, 'Trim', .01, .8))
    return s


parts.add(pod())
# Calipers stand still while the wheels turn, so they belong to the body.
for t in AXLES:
    c = Shape()
    n = 12
    mid = math.radians(12) if t < .5 else math.radians(12)
    arc = lambda r, x: [(TRACK / 2 + x, WHEEL_R + math.sin(mid + (i / n - .5) * 1.15) * r, Z(t) + math.cos(mid + (i / n - .5) * 1.15) * r) for i in range(n + 1)]
    c.grid([arc(.115, -.02), arc(.112, .040), arc(.120, .052), arc(.178, .052), arc(.186, .040), arc(.186, -.02)], 'Caliper')
    for i in (0, n):
        ends = [arc(r, x)[i] for r, x in ((.115, -.02), (.112, .040), (.120, .052), (.178, .052), (.186, .040), (.186, -.02))]
        c.p += ends
        c.f.append(tuple(range(len(c.p) - 6, len(c.p)))[::1 if i else -1])
        c.m.append('Caliper')
    parts.add(weld(c).outward())


# ---- Cutting ------------------------------------------------------------------------------------------
def carve(half, tools, name):
    """The tools reach past the middle, so the whole body is cut with them, and the left half goes afterwards."""
    solid = mirrored(half)
    keep = [i for i, f in enumerate(solid.f) if not all(abs(solid.p[v][0]) < 1e-4 for v in f)]
    solid.f, solid.m = [solid.f[i] for i in keep], [solid.m[i] for i in keep]
    solid = weld(solid).outward()
    edges = Counter(tuple(sorted((f[i - 1], f[i]))) for f in solid.f for i in range(len(f)))
    print(name, 'open edges', sum(n != 2 for n in edges.values()))
    o = solid.mesh(name)
    bpy.context.collection.objects.link(o)
    for i, c in enumerate(tools):
        k = weld(c).outward().mesh(f'{name} cut {i}')
        bpy.context.collection.objects.link(k)
        m = o.modifiers.new(f'c{i}', 'BOOLEAN')
        m.operation, m.object, m.solver = 'DIFFERENCE', k, 'EXACT'
        m.material_mode = 'INDEX'
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
    bm.to_mesh(me)
    bm.free()
    s = Shape()
    s.p = [tuple(v.co) for v in me.vertices]
    for f in me.polygons:
        s.f.append(tuple(f.vertices))
        s.m.append(ORDER[f.material_index])
    for x in [x for x in bpy.data.objects if x.name.startswith(name)]:
        bpy.data.objects.remove(x, do_unlink=True)
    print(name, 'faces', len(solid.f), '->', len(s.f), 'cuts', len(tools))
    return s


body, cabin = carve(BODY, cuts, 'body'), carve(CABIN, cab_cuts, 'cabin')


# ---- Triangles with a normal at each corner -------------------------------------------------------------
class Tris:
    def __init__(self):
        self.p, self.n, self.m, self.uv = [], [], [], []

    def take(self, s, skin=None, angle=38, floor=None):
        """Faces of the smooth skin keep its normals. All others are smooth up to a certain angle."""
        o = s.mesh('t')
        me = o.data
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.faces.ensure_lookup_table()
        old = bm.faces.layers.int.new('old')
        for i, f in enumerate(bm.faces):
            f[old] = i
        lay = bm.loops.layers.uv.new('u')
        for k, us in s.uv.items():
            for l, u in zip(bm.faces[k].loops, us):
                l[lay].uv = u
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.to_mesh(me)
        bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        me.set_sharp_from_angle(angle=math.radians(angle))
        cn = np.empty(len(me.loops) * 3, 'f4')
        me.corner_normals.foreach_get('vector', cn)
        cn = cn.reshape(-1, 3)
        uv = me.uv_layers[0].data
        for f in me.polygons:
            if f.area < 1e-9:
                continue
            kind = ORDER[f.material_index]
            pts = [tuple(me.vertices[v].co) for v in f.vertices]
            ns = [cn[l] for l in f.loop_indices]
            if skin and kind == 'Paint':
                c = f.center
                q, _, i, dist = skin.tree.find_nearest(c)
                if dist < .0012:
                    ns = []
                    for p in pts:
                        q, _, i, _ = skin.tree.find_nearest(Vector(p))
                        ns.append(skin.normal(i, q))
                    if f.normal.y < -.72 and c.y < .26:
                        kind = 'Trim'
            self.p.append(pts)
            self.n.append([tuple(map(float, n)) for n in ns])
            self.m.append(kind)
            self.uv.append([tuple(uv[l].uv) for l in f.loop_indices])
        bpy.data.meshes.remove(me)
        return self

    def mirror(self):
        turn = {'Right': 'Left'}
        for k in range(len(self.p)):
            self.p.append([(-x, y, z) for x, y, z in self.p[k][::-1]])
            self.n.append([(-x, y, z) for x, y, z in self.n[k][::-1]])
            self.m.append(turn.get(self.m[k], self.m[k]))
            self.uv.append(self.uv[k][::-1])
        return self


shell = Tris().take(body, SKIN).take(cabin, CAB)
# A gap in a panel is dark all the way down. The floor closes the view from below.
parts.add(cube(0, Y0 + .03, 0, W * .8, .04, L * .93, 'Trim'))
shell.take(parts).take(FIN)
panes = Tris().take(glass)
for t in (shell, panes):
    t.mirror()
# The mirror image of a pane shows the other half of its picture.
half_n = len(panes.uv) // 2
for k in range(half_n, len(panes.uv)):
    panes.uv[k] = [(1 - u, v) if v > .5 else ((.5 - u) if u < .5 else u, v) for u, v in panes.uv[k]]


# ---- Wheels: the axle runs along x and the outside faces +x ----------------------------------------------
TW, RR = .27, .79 * WHEEL_R
HW = TW / 2


def tyre():
    r = WHEEL_R
    prof = [(RR - .004, -HW + .012), (RR + .006, -HW + .002), (lerp(RR, r, .45), -HW - .006), (r * .955, -HW + .003), (r * .985, -HW + .014), (r - .0008, -HW + .032), (r, -HW * .5), (r, 0), (r, HW * .5), (r - .0008, HW - .032), (r * .985, HW - .014), (r * .955, HW - .003), (lerp(RR, r, .45), HW + .006), (RR + .006, HW - .002), (RR - .004, HW - .012)]
    # Where each ring lies in the picture. In step with S0 and S1 in car_tex.py.
    vs = [0, .02, .10, .185, .215, .25, .36, .5, .64, .75, .785, .815, .90, .98, 1]
    n = 56
    out = Tris()
    pt = lambda i, k: (prof[k][1], math.cos(i / n * 2 * math.pi) * prof[k][0], math.sin(i / n * 2 * math.pi) * prof[k][0])
    nor = []
    for k in range(len(prof)):
        a, b = prof[max(0, k - 1)], prof[min(len(prof) - 1, k + 1)]
        d = np.array([b[0] - a[0], b[1] - a[1]])
        d /= np.linalg.norm(d)
        nor.append((d[1], -d[0]))
    nn = lambda i, k: (nor[k][1], math.cos(i / n * 2 * math.pi) * nor[k][0], math.sin(i / n * 2 * math.pi) * nor[k][0])
    # Read from the outside, where the angle runs against the clock.
    uv = lambda i, k: (-i / n * 4, vs[k])
    for i in range(n):
        for k in range(len(prof) - 1):
            for tri in (((i, k), (i + 1, k), (i + 1, k + 1)), ((i, k), (i + 1, k + 1), (i, k + 1))):
                out.p.append([pt(*c) for c in tri])
                out.n.append([nn(*c) for c in tri])
                out.uv.append([uv(*c) for c in tri])
                out.m.append('Tyre')
    return out


def ring_plate(prof, mat, n=56):
    return lathe(prof, mat, n=n, axis='x')


def common():
    """What every rim shares: the barrel, the disc behind the spokes, the hub."""
    s = ring_plate([(RR + .004, HW - .008), (RR + .001, HW - .002), (RR - .007, HW - .003), (RR - .012, HW - .012), (RR - .016, HW - .030), (RR - .030, HW * .30), (RR - .030, -HW + .02)], 'Rim')
    s.add(ring_plate([(RR - .030, -HW + .06), (.001, -HW + .06)], 'Trim', 40))
    # The brake disc, with holes, on its dark bell.
    s.add(ring_plate([(.183, -.012), (.185, -.008), (.185, .012), (.182, .016), (.112, .016), (.108, .010)], 'Alloy', 48))
    s.add(ring_plate([(.108, .012), (.100, .034), (.070, .040)], 'Trim', 32))
    for i in range(30):
        a, r = i / 30 * 2 * math.pi, (.130, .148, .166)[i % 3]
        dot = Shape()
        ring = [(.0168, math.cos(a) * r + math.cos(b) * .0042, math.sin(a) * r + math.sin(b) * .0042) for b in np.linspace(0, 2 * math.pi, 6, endpoint=False)]
        dot.p, dot.f, dot.m = ring, [tuple(range(6))], ['Trim']
        s.add(dot)
    return s


def rim(spokes, twin, broad):
    s = common()
    face = lambda r: lerp(HW * .60, HW * .93, clamp((r - .05) / (RR * .93 - .05)) ** 1.5)
    for i in range(spokes):
        for off in ((-1, 1) if twin else (0,)):
            a = i / spokes * 2 * math.pi
            ca, sa = math.cos(a), math.sin(a)
            rows = []
            for k in np.linspace(0, 1, 7):
                r = lerp(.045, RR - .012, k)
                o = off * lerp(.012, .045 if spokes < 7 else .030, k ** .9)
                w = lerp(.017, .0115, k) * broad * (1 + .55 * smooth((k - .85) / .15) + .5 * smooth((.18 - k) / .18))
                x, deep = face(r), lerp(.050, .034, k)
                # Across a spoke: a flat face with a groove, broken edges, and flanks that draw in toward the back.
                prof = [(-w * .72, -deep), (-w, -.009), (-w * .84, 0), (-w * .40, 0), (0, -.0045), (w * .40, 0), (w * .84, 0), (w, -.009), (w * .72, -deep)]
                rows.append([(x + dx, ca * r - sa * (o + t), sa * r + ca * (o + t)) for t, dx in prof])
            q = Shape()
            q.grid(rows, 'Rim', flip=True)
            s.add(q)
    s.add(ring_plate([(.066, .020), (.064, HW * .60), (.060, HW * .66), (.040, HW * .70), (.036, HW * .64)], 'Rim', 32))
    s.add(ring_plate([(.036, HW * .64), (.030, HW * .74), (.027, HW * .76), (.0001, HW * .77)], ['Trim', 'Rim', 'Gloss'], 32))
    for i in range(5):
        a = (i + .5) / 5 * 2 * math.pi
        nut = lathe([(.0072, HW * .60), (.0072, HW * .735), (.0050, HW * .76), (.0001, HW * .76)], 'Alloy', n=6, axis='x')
        s.add(nut.moved(lambda p: (p[0], p[1] + math.cos(a) * .050, p[2] + math.sin(a) * .050)))
    return s


def blurred():
    """At speed the spokes melt into rings. Their brightness follows how much of each ring a spoke fills."""
    s = common()
    s.add(ring_plate([(RR - .012, HW * .92), (.235, HW * .86), (.19, HW * .80), (.14, HW * .72), (.09, HW * .64), (.066, HW * .61)], ['Rim', 'Blur1', 'Blur2', 'Blur3', 'Rim'], 48))
    s.add(ring_plate([(.066, HW * .61), (.060, HW * .66), (.040, HW * .70), (.030, HW * .74), (.0001, HW * .77)], ['Rim', 'Rim', 'Rim', 'Gloss'], 32))
    return s


RIMS = {'twin5': (5, True, 1), 'mesh10': (10, False, .95), 'black7': (7, True, .8), 'gold6': (6, True, 1), 'white3': (3, True, 1.9)}
SHADE = {'Blur1': .34, 'Blur2': .24, 'Blur3': .34}

# ---- Shade: how much sky each corner can see ----------------------------------------------------------------
rng = np.random.default_rng(3)
u1, u2 = rng.random(64), rng.random(64)
RAYS = np.stack([np.sqrt(u1) * np.cos(2 * np.pi * u2), np.sqrt(u1) * np.sin(2 * np.pi * u2), np.sqrt(1 - u1)], -1)


def shade(tris, blockers, ground=True, reach=1.2):
    flat = [p for t in blockers for p in t.p]
    pts = [q for tri in flat for q in tri]
    tree = BVHTree.FromPolygons(pts, [(i, i + 1, i + 2) for i in range(0, len(pts), 3)])
    memo, out = {}, []
    for tri, ns in zip(tris.p, tris.n):
        row = []
        for p, n in zip(tri, ns):
            key = (*np.round(p, 4), *np.round(n, 1))
            if key not in memo:
                n = np.array(n)
                t = np.cross(n, (1, 0, 0) if abs(n[0]) < .8 else (0, 1, 0))
                t /= np.linalg.norm(t)
                b = np.cross(n, t)
                o = Vector(np.array(p) + n * .002)
                seen = 0
                for r in RAYS:
                    d = t * r[0] + b * r[1] + n * r[2]
                    hit = tree.ray_cast(o, Vector(d), reach)[3]
                    if hit is not None:
                        seen += .55 * hit / reach
                    elif ground and d[1] < 0:
                        # The road throws some light back, less right under the car.
                        seen += .45 + .3 * min(1, p[1])
                    else:
                        seen += 1
                memo[key] = seen / len(RAYS)
            row.append(memo[key])
        out.append(row)
    return out


def finish(name, tris, ao, uv=False):
    """Welds equal corners again and hands everything to Blender for the export."""
    me = bpy.data.meshes.new(name)
    index, pts, faces = {}, [], []
    for tri in tris.p:
        f = []
        for p in tri:
            k = tuple(round(c, 5) for c in p)
            if k not in index:
                index[k] = len(pts)
                pts.append(p)
            f.append(index[k])
        faces.append(f)
    # Two faces on the same three points are one too many.
    good, had = [], set()
    for i, f in enumerate(faces):
        k = tuple(sorted(f))
        if len(set(f)) == 3 and k not in had:
            had.add(k)
            good.append(i)
    me.from_pydata(pts, [], [faces[i] for i in good])
    used = [m for m in ORDER if any((tris.m[i] if tris.m[i] in KINDS else 'Rim') == m for i in good)]
    for m in used:
        me.materials.append(MATS[m])
    me.polygons.foreach_set('material_index', [used.index(tris.m[i] if tris.m[i] in KINDS else 'Rim') for i in good])
    me.polygons.foreach_set('use_smooth', [True] * len(good))
    col = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER')
    data = []
    for i in good:
        kind = tris.m[i]
        base = (SHADE[kind],) * 3 if kind in SHADE else (1, 1, 1) if kind == 'Tyre' else KINDS[kind][0]
        for a in ao[i]:
            k = 1 if kind in ('Glass', 'Head') else .16 + .84 * min(1, a * 1.12)
            data += [base[0] * k, base[1] * k, base[2] * k, 1]
    col.data.foreach_set('color', data)
    me.color_attributes.active_color = col
    if uv:
        lay = me.uv_layers.new(name='UVMap')
        lay.data.foreach_set('uv', [c for i in good for q in tris.uv[i] for c in q])
    me.update()
    me.normals_split_custom_set([tris.n[i][k] for i in good for k in range(3)])
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    print(f'{name}: {len(good)} triangles')
    return len(good)


def picture(mat, socket, file, how, srgb):
    nt = MATS[mat].node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(raw / f'{file}.png'))
    tex.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
    p = nt.nodes['Principled BSDF']
    if how == 'normal':
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], p.inputs['Normal'])
    elif how == 'orm':
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], p.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], p.inputs['Metallic'])
    else:
        nt.links.new(tex.outputs['Color'], p.inputs[socket])


picture('Tyre', 'Base Color', 'tyre_color', 'color', True)
picture('Tyre', '', 'tyre_normal', 'normal', False)
picture('Tyre', '', 'tyre_orm', 'orm', False)
picture('Glass', 'Base Color', 'glass_color', 'color', True)
picture('Glass', '', 'glass_orm', 'orm', False)

T = tyre()
placed = []
for side in (-1, 1):
    for t in AXLES:
        w = Tris()
        w.p = [[(side * (TRACK / 2 + p[0]), p[1] + WHEEL_R, side * p[2] + Z(t)) for p in tri] for tri in T.p]
        placed.append(w)
total = finish('shell', shell, shade(shell, [shell, panes, *placed]))
total += finish('glass', panes, [[1] * 3] * len(panes.p), uv=True)
one = finish('tyre', T, [[1] * 3] * len(T.p), uv=True)
sizes = {}
for name, spec in RIMS.items():
    r = Tris().take(rim(*spec), angle=32)
    sizes[name] = finish(f'rim_{name}', r, shade(r, [r, T], False, .3))


ORDER_WAS = list(ORDER)
for k in SHADE:
    ORDER.append(k)
    MATS[k] = MATS['Rim']
b = Tris().take(blurred(), angle=32)
ORDER[:] = ORDER_WAS
finish('rim_blur', b, shade(b, [b, T], False, .3))
# Where the number plate hangs. The game writes on it.
# The floor behind it is curved and comes out furthest in the middle.
back = SKIN.hit('rear', 0, .567)[0][2] - .030
plate = bpy.data.objects.new('plate', None)
plate.location = (0, .567, back + .004)
bpy.context.collection.objects.link(plate)
print(f'whole car: {total + 4 * (one + max(sizes.values()))} triangles')

bpy.ops.export_scene.gltf(filepath=str(raw / 'coupe.glb'), export_format='GLB', export_yup=False, export_image_format='WEBP', export_image_quality=86,
                          export_vertex_color='ACTIVE', export_normals=True, export_tangents=False, export_apply=False, export_animations=False, export_extras=False)
