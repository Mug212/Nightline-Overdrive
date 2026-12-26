"""
Four surfaces that repeat without a seam: a slate cliff, a dry stone wall, grass seen from above, and
gravelly earth. Grey values sit round one half, because the game tints them.
Usage: python tiles.py <raw folder> <asset folder>
"""
import sys
import numpy as np
from PIL import Image, ImageDraw

RAW, OUT = sys.argv[1], sys.argv[2]
N = 512
y, x = np.mgrid[0:N, 0:N].astype(np.float32) / N


def noise(u, v, nu, nv, seed):
    g = np.random.default_rng(seed).random((nv, nu)).astype(np.float32)
    iu, iv = np.floor(u).astype(int), np.floor(v).astype(int)
    fu, fv = u - iu, v - iv
    s, t = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    at = lambda i, j: g[(iv + j) % nv, (iu + i) % nu]
    return (at(0, 0) * (1 - s) + at(1, 0) * s) * (1 - t) + (at(0, 1) * (1 - s) + at(1, 1) * s) * t


def fbm(nu, nv, seed, octaves=6, u=None, v=None):
    u, v = x if u is None else u, y if v is None else v
    out, amp, tot = 0, 1.0, 0
    for k in range(octaves):
        out = out + noise(u * nu, v * nv, nu, nv, seed + k) * amp
        tot += amp
        amp *= 0.55
        nu, nv = nu * 2, nv * 2
    return out / tot


def blur(m, r):
    f = np.fft.fftfreq(N) * N
    k = np.exp(-2 * (np.pi * r / N) ** 2 * (f[:, None] ** 2 + f[None] ** 2))
    return np.fft.ifft2(np.fft.fft2(m) * k).real


def lit(h, deep, gain):
    """Light from above, and dark where it is deep between things."""
    dy, dx = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * deep, (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * deep
    n = 1 / np.sqrt(1 + dx * dx + dy * dy)
    light = np.clip((0.55 * dy + 0.25 * dx + 0.8) * n, 0, 2)
    hole = np.clip(1 + (h - blur(h, 5)) * gain + (h - blur(h, 18)) * gain * 0.6, 0.12, 1.5)
    return light * hole


def save(name, c, q):
    c = np.clip(c, 0, 1)
    im = Image.fromarray((np.where(c < 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8))
    im.save(f'{OUT}/{name}.webp', quality=q, method=6)
    return im


mixc = lambda a, b, t: np.array(a) * (1 - t[..., None]) + np.array(b) * t[..., None]

# Slate: thin beds that dip to the right, broken by joints, with rusty and mossy stains.
wu, wv = x + (fbm(4, 4, 1, 4) - 0.5) * 0.10, y + (fbm(3, 3, 9, 4) - 0.5) * 0.16
bed = wv * 1.0 + wu * 1.0
# Broken blocks: the same nearest-stone trick as the wall below, but long and lying along the beds.
r = np.random.default_rng(3)
pts = r.random((170, 2))
qu, qv = x + (fbm(9, 9, 30, 4) - 0.5) * 0.12, y + (fbm(9, 9, 35, 4) - 0.5) * 0.12
def away(a, b):
    dx, dy = (qu - a + 0.5) % 1 - 0.5, (qv - b + 0.5) % 1 - 0.5
    return np.hypot((dx - dy) * 0.42, (dx + dy) * 1.25)
dd = np.stack([away(a, b) for a, b in pts])
o = np.argsort(dd, 0)[:2]
f1, f2 = np.take_along_axis(dd, o, 0)
step = r.random(len(pts))[o[0]]
crack = np.clip((f2 - f1) * 30, 0, 1)
beds = sum((np.modf(bed * n + noise(wu * 6, wv * 6, 6, 6, 40 + n) * 1.6)[0]) * a for n, a in ((9, 0.10), (23, 0.07)))
crag = 1 - np.abs(fbm(3, 3, 60, 7) * 2 - 1) * 1.6
h = crag * 0.9 + step * 0.42 + crack ** 0.5 * 0.13 + beds + fbm(20, 20, 66, 4) * 0.34
tone = mixc((0.26, 0.245, 0.225), (0.42, 0.385, 0.33), fbm(4, 6, 80))
tone = mixc(tone, (0.40, 0.25, 0.13), np.clip(fbm(6, 3, 86) * 3.4 - 1.95, 0, 0.75))
tone = mixc(tone, (0.17, 0.2, 0.1), np.clip(fbm(5, 5, 93) * 3.6 - 2.25, 0, 0.7))
rock = tone * (0.8 + 0.4 * step)[..., None] * lit(h, 6, 0.85)[..., None]

# Dry stone: every stone is the ground nearest to its own middle, wider than high.
r = np.random.default_rng(5)
rows, pts = 9, []
for j in range(rows):
    n = 7
    for i in range(n):
        pts.append(((i + 0.5 * (j % 2) + r.uniform(-0.3, 0.3)) / n, (j + 0.5 + r.uniform(-0.22, 0.22)) / rows))
pts = np.array(pts)
qx, qy = x + (fbm(12, 12, 200, 4) - 0.5) * 0.045, y + (fbm(12, 12, 210, 4) - 0.5) * 0.045
dd = np.stack([np.hypot((qx - a + 0.5) % 1 - 0.5, ((qy - b + 0.5) % 1 - 0.5) * 1.35) for a, b in pts])
o = np.argsort(dd, 0)[:2]
f1, f2 = np.take_along_axis(dd, o, 0)
gap = np.clip((f2 - f1) * 40, 0, 1)
own = r.random((len(pts), 3))[o[0]]
h = np.sqrt(gap) * (0.8 + 0.4 * own[..., 0]) + fbm(16, 16, 220, 5) * 0.42
tone = mixc((0.27, 0.255, 0.235), (0.47, 0.44, 0.39), own[..., 1])
tone = mixc(tone, (0.36, 0.27, 0.19), (own[..., 2] > 0.74) * 0.7)
tone = mixc(tone, (0.2, 0.24, 0.11), np.clip(fbm(5, 5, 230) * 4 - 2.5, 0, 0.65))
wall = tone * (lit(h, 6, 0.8) * (0.12 + 0.88 * gap ** 0.6))[..., None]

# Grass from above: many thousand short strokes, the last ones brightest.
r = np.random.default_rng(8)
im = Image.new('RGB', (N * 2, N * 2), (34, 40, 20))
d = ImageDraw.Draw(im)
clump = fbm(7, 7, 300, 4)
cnt = 30000
for i in range(cnt):
    px, py = r.random(2) * N * 2
    c = clump[int(py / 2) % N, int(px / 2) % N]
    a, L = r.uniform(0, 6.283), r.uniform(8, 26) * (0.6 + c)
    k = (0.34 + 0.66 * i / cnt) * (0.62 + 0.75 * c) * r.uniform(0.8, 1.2)
    dry = r.random() < 0.10 + 0.25 * (c < 0.42)
    col = np.array((172, 158, 96) if dry else (118, 142, 62)) * k
    dx, dy = np.cos(a) * L, np.sin(a) * L
    for ox in (-N * 2, 0, N * 2):
        for oy in (-N * 2, 0, N * 2):
            if -40 < px + ox < N * 2 + 40 and -40 < py + oy < N * 2 + 40:
                d.line((px + ox, py + oy, px + ox + dx, py + oy + dy), fill=tuple(int(min(255, q)) for q in col), width=int(r.integers(2, 4)))
turf = (np.asarray(im.resize((N, N), Image.BOX)).astype(np.float32) / 255) ** 2.2

# Earth with pebbles pressed into it.
r = np.random.default_rng(14)
h = fbm(6, 6, 400) * 0.9 + fbm(40, 40, 410, 3) * 0.25
tint = np.zeros((N, N))
for _ in range(1500):
    a, b, s = r.random(), r.random(), r.uniform(0.003, 0.012) * r.uniform(0.6, 1.6)
    dx, dy = (x - a + 0.5) % 1 - 0.5, (y - b + 0.5) % 1 - 0.5
    up = np.sqrt(np.clip(1 - (dx / s) ** 2 - (dy / s / r.uniform(0.6, 1)) ** 2, 0, 1))
    h = np.maximum(h, up * s * 26 + 0.36 * (up > 0))
    tint = np.where(up > 0, r.uniform(0.2, 1), tint)
soil = mixc((0.30, 0.225, 0.155), (0.44, 0.36, 0.265), fbm(5, 5, 420))
soil = mixc(soil, (0.48, 0.45, 0.41), tint * 0.8) * lit(h, 5, 0.9)[..., None]

show = Image.new('RGB', (1024, 1024))
for i, (name, c, q) in enumerate((('rock', rock, 74), ('wall', wall, 74), ('turf', turf, 66), ('soil', soil, 66))):
    c = c * (0.24 / np.maximum(blur(c.mean(-1), 60), 0.02))[..., None] ** 0.8  # Even, so the repeat does not show.
    im = save(name, c, q)
    show.paste(im, (i % 2 * 512, i // 2 * 512))
show.save(f'{RAW}/tiles.png')
