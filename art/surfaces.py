"""
Surfaces with relief, for the road and the walls. Each picture holds which way the surface leans in red
(across) and green (along or up), and how bright it is in blue, round one half. The game adds the colour.
asphalt 1.2 m, concrete 3 m, brick 1.8 m each way.
wear is one lane, 3.6 m by 16 m: stains in red, cracks in green, tar in blue.
Usage: python surfaces.py <raw folder> <asset folder> [names]
"""
import sys
import numpy as np
from PIL import Image

from pack import store

RAW, OUT, ONLY = sys.argv[1], sys.argv[2], sys.argv[3:]


def noise(u, v, nu, nv, seed):
    g = np.random.default_rng(seed).random((nv, nu)).astype(np.float32)
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - iu, v - iv
    s, t = fu * fu * fu * (fu * (fu * 6 - 15) + 10), fv * fv * fv * (fv * (fv * 6 - 15) + 10)
    at = lambda i, j: g[(iv + j) % nv, (iu + i) % nu]
    return (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t


def grid(w, h):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    return (x + 0.5) / w, (y + 0.5) / h


def fbm(x, y, nu, nv, seed, octaves=6, gain=0.55):
    out, amp, tot = 0, 1.0, 0
    for k in range(octaves):
        out = out + noise(x * nu, y * nv, nu, nv, seed + k) * amp
        tot, amp, nu, nv = tot + amp, amp * gain, nu * 2, nv * 2
    return out / tot


def blur(m, r):
    fy, fx = np.fft.fftfreq(m.shape[0])[:, None], np.fft.fftfreq(m.shape[1])[None]
    return np.fft.ifft2(np.fft.fft2(m) * np.exp(-2 * (np.pi * r) ** 2 * (fx ** 2 + fy ** 2))).real


def half(m):
    return (m[::2, ::2] + m[1::2, ::2] + m[::2, 1::2] + m[1::2, 1::2]) / 4


def finish(name, h, tone, px, deep, q):
    """h in metres, px metres per pixel, both at twice the final size."""
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px), (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * px)
    n = 1 / np.sqrt(1 + dx * dx + dy * dy)
    nx, ny = half(-dx * n), half(-dy * n)
    # Dark in the gaps, at three sizes.
    hole = 1
    for r in (2, 6, 16):
        hole = hole * np.clip(1 + (h - blur(h, r)) * deep / (r * px), 0.35, 1.12)
    b = half(tone * hole)
    b = b / np.maximum(blur(b, b.shape[0] / 6), 1e-3) * 0.5  # Even, so the repeat does not show.
    im = np.dstack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, np.clip(b, 0, 1)])
    img = Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8))
    img.save(f'{RAW}/{name}.png')
    store(img, OUT, name, q)
    print(name, img.size, 'spread', nx.std().round(3), ny.std().round(3), b.std().round(3))


def stones(N, size, count, lo, hi, seed, sink):
    """Crushed rock: each stone is the space under a few random planes. Returns height and a shade for each."""
    r = np.random.default_rng(seed)
    h, own = np.zeros((N, N), np.float32), np.full((N, N), 0.5, np.float32)
    for rad in np.sort(lo * (hi / lo) ** (r.random(count) ** 1.6)):
        cx, cy, k = r.random() * N, r.random() * N, rad / size * N
        R = int(k * 1.5) + 2
        ix, iy = np.arange(int(cx) - R, int(cx) + R + 1), np.arange(int(cy) - R, int(cy) + R + 1)
        x, y = np.meshgrid((ix - cx) / k, (iy - cy) / k)
        z = np.full(x.shape, r.uniform(0.35, 0.8))
        turn = r.uniform(0, 6.28)
        for i in range(7):
            a = turn + i * 0.898 + r.uniform(-0.3, 0.3)
            z = np.minimum(z, (r.uniform(0.75, 1.1) - x * np.cos(a) - y * np.sin(a)) * r.uniform(0.9, 2.6))
        tx, ty = r.uniform(-0.25, 0.25, 2)
        z = (z + x * tx + y * ty) * rad - r.uniform(0, sink) * rad
        at = np.ix_(iy % N, ix % N)
        up = z > h[at]
        h[at] = np.where(up, z, h[at])
        own[at] = np.where(up, r.random(), own[at])
    return h, own


def asphalt():
    N, size = 512, 1.2
    N2 = N * 2
    x, y = grid(N2, N2)
    # Few enough big stones that the black binder shows between them.
    h, own = stones(N2, size, 23750, 0.0030, 0.0095, 3, 0.35)
    binder = 0.0002 + 0.0030 * fbm(x, y, 30, 30, 11, 6, 0.7)
    out = h > binder
    # Traffic has polished the tops to one level.
    h = np.minimum(np.maximum(h, binder), 0.0042 + 0.0009 * fbm(x, y, 6, 6, 21, 3))
    tone = np.where(out, 0.60 + 0.80 * own ** 1.6, 0.46) * (0.85 + 0.3 * fbm(x, y, 150, 150, 31, 2))
    finish('asphalt', h, tone, size / N2, 1.4, 46)


def concrete():
    N, size = 512, 3.0
    N2 = N * 2
    x, y = grid(N2, N2)
    px = size / N2
    h = 0.010 * fbm(x, y, 3, 3, 5, 3) + 0.0035 * fbm(x, y, 24, 24, 9, 5, 0.6)
    tone = 0.75 + 0.35 * fbm(x, y, 3, 4, 41, 7, 0.62) + 0.25 * (fbm(x, y, 60, 60, 47, 3) - 0.5)
    r = np.random.default_rng(6)
    # Air bubbles against the mould.
    for _ in range(420):
        rad = 0.0028 * (1 + 3 * r.random() ** 6)
        cx, cy, k = r.random() * N2, r.random() * N2, rad / px
        R = int(k) + 2
        ix, iy = np.arange(int(cx) - R, int(cx) + R + 1), np.arange(int(cy) - R, int(cy) + R + 1)
        X, Y = np.meshgrid((ix - cx) / k, (iy - cy) / k)
        cut = np.clip(1 - np.hypot(X, Y), 0, 1) ** 0.5
        at = np.ix_(iy % N2, ix % N2)
        h[at] -= cut * rad * 0.9
        tone[at] *= 1 - 0.55 * cut
    # Hairline cracks: where two lazy fields of noise cross their middle.
    w = fbm(x, y, 4, 4, 71, 6, 0.6)
    crack = np.exp(-(((w - 0.5) / 0.0035) ** 2)) * np.clip(fbm(x, y, 3, 3, 81, 2) * 5 - 2.7, 0, 1)
    h -= crack * 0.004
    tone *= 1 - 0.55 * crack
    finish('concrete', h, tone, px, 0.7, 50)


def brick():
    N, size = 512, 1.8
    N2 = N * 2
    x, y = grid(N2, N2)
    px = size / N2
    # Hand-laid: courses and bricks wander by some millimetres.
    X = (x * size + (fbm(x, y, 5, 24, 3, 3) - 0.5) * 0.010) % size
    Y = (y * size + (fbm(x, y, 6, 6, 7, 4) - 0.5) * 0.012) % size
    row = np.floor(Y / 0.075).astype(int) % 24
    sx = X / 0.225 + 0.5 * (row % 2)
    col = np.floor(sx).astype(int) % 8
    fx, fy = (sx % 1) * 0.225, (Y / 0.075 % 1) * 0.075
    edge = np.minimum(np.minimum(fx, 0.225 - fx), np.minimum(fy, 0.075 - fy)) - 0.005
    r = np.random.default_rng(12)
    own, lean, lift = r.random((24, 8)), r.normal(0, 0.012, (24, 8)), r.uniform(-0.002, 0.002, (24, 8))
    rough = fbm(x, y, 50, 50, 15, 5, 0.6)
    edge = edge + (rough - 0.5) * 0.007
    face = np.clip(edge / 0.004, 0, 1)
    face = face * face * (3 - 2 * face)
    h = face * (0.009 + lift[row, col] + (fx - 0.11) * lean[row, col]) + rough * 0.004 + (1 - face) * fbm(x, y, 90, 90, 25, 3) * 0.002
    pits = np.clip(fbm(x, y, 110, 110, 35, 2) * 6 - 4.0, 0, 1)
    h -= pits * face * 0.002
    burnt = own[row, col]
    tone = face * (0.58 + 0.62 * burnt + (burnt < 0.12) * -0.2) * (0.72 + 0.56 * fbm(x, y, 18, 40, 45, 5, 0.6)) + (1 - face) * 1.12 * (0.8 + 0.4 * fbm(x, y, 40, 40, 55, 3))
    tone *= 0.8 + 0.4 * fbm(x, y, 2, 2, 65, 4)
    finish('brick', h, tone, px, 0.55, 52)


def wear():
    """What years of traffic leave on one lane."""
    W, H = 512, 1024
    x, y = grid(W, H)
    mx, my = x * 3.6, y * 16.0
    lane = np.abs(mx - 1.8)
    track = np.exp(-(((lane - 0.80) / 0.27) ** 2))
    stain = 0.50 + 0.55 * (fbm(x, y, 3, 8, 5, 6, 0.6) - 0.5) + 0.30 * (fbm(x, y, 22, 4, 15, 4) - 0.5)
    stain -= 0.10 * track + 0.13 * np.exp(-((lane / 0.30) ** 2)) * (0.5 + fbm(x, y, 4, 14, 25, 3))
    r = np.random.default_rng(4)
    # Drips of oil down the middle.
    for _ in range(150):
        cx, cy, rad = 1.8 + r.normal(0, 0.2), r.random() * 16, r.uniform(0.008, 0.045)
        dy = (my - cy + 8) % 16 - 8
        stain -= 0.20 * np.exp(-(((mx - cx) ** 2 + (dy * 0.6) ** 2) / rad ** 2)) * r.random()
    crack, tar = np.zeros((H, W)), np.zeros((H, W))

    def walk(cx, cy, way, length, wide, wild, into, strength, fork=0.0, home=0.0):
        """One crack, drawn as short straight steps with sharp little turns."""
        a, done = way, 0
        while done < length:
            step = r.uniform(0.02, 0.07)
            a += r.normal(0, wild) + (way - a) * 0.22 + home
            nx, ny = cx + np.sin(a) * step, cy + np.cos(a) * step
            for t in np.linspace(0, 1, 6):
                qx, qy = (cx + (nx - cx) * t) / 3.6 * W, (cy + (ny - cy) * t) / 16 * H
                k = wide * r.uniform(0.6, 1.4)
                ix, iy = np.arange(int(qx) - 5, int(qx) + 7), np.arange(int(qy) - 3, int(qy) + 4)
                ok = (ix >= 0) & (ix < W)
                X, Y = np.meshgrid((ix[ok] - qx) * 3.6 / W, (iy - qy) * 16 / H)
                at = np.ix_(iy % H, ix[ok])
                into[at] = np.maximum(into[at], strength * np.clip(1.2 - np.hypot(X, Y * 0.55) / k, 0, 1))
            if r.random() < fork:
                walk(nx, ny, a + r.choice([-1, 1]) * r.uniform(0.35, 0.9), length * 0.16, wide * 0.8, wild, into, strength * 0.8, fork * 0.3)
            cx, cy, done = nx, ny, done + step

    # Fatigue cracks run along the wheel tracks and break off sideways.
    for cx, cy, ln in ((0.95, 1.5, 4.2), (2.72, 6.0, 3.4), (0.70, 10.8, 2.4)):
        walk(cx, cy, 0.0, ln, 0.010, 0.55, crack, 0.95, 0.16)
        walk(cx + 0.14, cy + 0.6, 0.05, ln * 0.6, 0.008, 0.6, crack, 0.7, 0.14)
    # Cold cracks go right across. One of them is sealed with tar.
    walk(0.0, 8.7, 1.57, 3.6, 0.010, 0.4, crack, 0.8, 0.05)
    walk(0.0, 14.6, 1.57, 3.6, 0.034, 0.32, tar, 1.0)
    walk(3.45, 2.0, 0.0, 6.0, 0.030, 0.16, tar, 0.9)
    crack *= 0.45 + 0.9 * fbm(x, y, 10, 40, 95, 3)
    im = np.dstack([stain, crack, blur(tar, 0.7)])
    img = Image.fromarray((np.clip(im, 0, 1) * 255 + 0.5).astype(np.uint8))
    img.save(f'{RAW}/wear.png')
    store(img, OUT, 'wear', 45)
    print('wear', img.size)


for f in (asphalt, concrete, brick, wear):
    if not ONLY or f.__name__ in ONLY:
        f()
