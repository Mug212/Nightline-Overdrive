"""
The mountains round the valley: a third of the horizon, 15 degrees high, that repeats three times.
Heights come from ridged noise on a polar grid. For every column we walk outward and keep the first
slope each line of sight hits. The sky shader lights it, so the file holds no light:
red: which way the slope faces across, green: how much up, blue: forest, rock, snow, alpha: how near.
Usage: python peaks.py <raw folder> <asset folder>
"""
import sys
import numpy as np
from PIL import Image

RAW, OUT = sys.argv[1], sys.argv[2]
W, H, UP, LOW = 2048, 256, 15.0, -0.6
S = 2  # Looks per pixel, each way.
rng = np.random.default_rng(11)


def noise(u, v, nu, seed):
    """Smooth noise with slopes. u repeats after nu cells."""
    g = np.random.default_rng(seed)
    a = g.uniform(0, 2 * np.pi, (256, nu))
    gx, gy = np.cos(a).astype(np.float32), np.sin(a).astype(np.float32)
    iu, iv = np.floor(u).astype(np.int32), np.floor(v).astype(np.int32)
    fu, fv = (u - iu).astype(np.float32), (v - iv).astype(np.float32)
    s, t = fu * fu * fu * (fu * (fu * 6 - 15) + 10), fv * fv * fv * (fv * (fv * 6 - 15) + 10)

    def dot(du, dv):
        i, j = (iu + du) % nu, (iv + dv) % 256
        return gx[j, i] * (fu - du) + gy[j, i] * (fv - dv)
    return (dot(0, 0) * (1 - s) + dot(1, 0) * s) * (1 - t) + (dot(0, 1) * (1 - s) + dot(1, 1) * s) * t


def ridges(u, v, nu, octaves, seed, sharp=1.0):
    """Sharp crests that grow side ridges, with quiet valley floors."""
    total, amp, weight = 0, 1.0, 1.0
    for k in range(octaves):
        n = (1 - np.abs(noise(u, v, nu, seed + k)) * 1.9).clip(0, 1) ** (1.6 * sharp)
        total = total + n * amp * weight
        weight = (n * 1.55).clip(0, 1)
        amp *= 0.43
        u, v, nu = u * 2, v * 2 + 7.3, nu * 2
    return total / 1.6


def height(th, r):
    """Metres above the road. th from 0 to 1, r in km."""
    v = np.log(r) * 5.2
    wu = noise(th * 7, v * 0.8, 7, 500) * 0.035
    wv = noise(th * 7, v * 0.8, 7, 501) * 0.5
    t = th + wu
    far = np.clip((r - 9) / 9, 0, 1)
    near = np.clip((r - 1.2) / 2.6, 0, 1) * np.clip(1 - (r - 5) / 7, 0, 1)
    big = ridges(t * 6, v * 0.95 + wv, 6, 7, 20)
    mass = 0.62 + 0.9 * np.clip(noise(th * 5, v * 0.25, 5, 90) + 0.35, 0, 1)
    low = ridges(t * 9, v * 1.3 + wv + 3, 9, 6, 60, 0.7)
    return far * big * mass * 4400 * (r / 24) ** 0.35 + near * low * (0.35 + 0.9 * np.clip(noise(th * 4, v * 0.5, 4, 95) + 0.4, 0, 1)) * 560


w, h = W * S, H * S
th = ((np.arange(w) + 0.5) / w).astype(np.float32)
radii = np.exp(np.linspace(np.log(1.2), np.log(34), 620)).astype(np.float32)
rows = np.deg2rad(LOW + (UP - LOW) * (np.arange(h) + 0.5) / h)  # From the bottom.
top = np.full(w, -1.0)
hit = np.full((h, w), -1, np.int32)
for i, r in enumerate(radii):  # Outward: a slope shows where it stands higher than all before it.
    z = height(th, np.full_like(th, r))
    a = np.arctan2(z - 40, r * 1000)
    seen = (rows[:, None] <= a[None]) & (hit < 0)
    hit[seen] = i
ok = hit >= 0
r = radii[np.clip(hit, 0, None)]
T = np.broadcast_to(th, (h, w))
z0 = np.tan(rows)[:, None] * r * 1000 + 40
arc = r * 1000 * np.deg2rad(120)
e = 0.0011
dz_t = (height(T + e, r) - height(T - e, r)) / (2 * e * arc)
dz_r = (height(T, r * 1.004) - height(T, r * 0.996)) / (0.008 * r * 1000)
n = np.stack([-dz_t, np.ones_like(dz_t), dz_r], -1) * [1, 1, 1]  # Toward us is against the way out.
n /= np.linalg.norm(n, axis=-1, keepdims=True)
steep = 1 - n[..., 1]
patch = noise(T * 160, np.log(r) * 120, 160, 700)
snow = np.clip((z0 - 1350 + patch * 700 - steep * 700) / 600, 0, 1) * np.clip(1.5 - steep * 1.7, 0, 1)
rock = np.clip((z0 - 800 + patch * 500 + steep * 500) / 700, 0, 1)
kind = np.where(snow > 0.03, 0.5 + 0.5 * snow, 0.5 * rock)
near = np.clip(1 - np.log(r / 1.2) / np.log(34 / 1.2), 0, 1) * 0.72 + 0.28
img = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1], kind, near], -1)
img = np.where(ok[..., None], img, 0)
a = ok.astype(float)
img = img.reshape(H, S, W, S, 4).sum((1, 3))
a = a.reshape(H, S, W, S).sum((1, 3))
c = img / np.maximum(a, 1)[..., None]
cover = a / (S * S)
# What lies above a crest keeps the colour of the crest, so its edge has no halo.
for y in range(1, H):
    m = a[y] == 0
    c[y][m] = c[y - 1][m]
c[..., 3] *= cover
c = c[::-1]
Image.fromarray((c * 255 + 0.5).clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/peaks.webp', quality=80, alpha_quality=85, method=6, exact=True)

# A quick look, lit from the left.
nx, ny, k, d = c[..., 0] * 2 - 1, c[..., 1], c[..., 2], np.maximum(c[..., 3], 0.28)
nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, 0, 1))
lit = np.clip(nx * -0.55 + ny * 0.55 + nz * 0.55, 0, 1)[..., None]
g = lambda *q: np.array(q)
base = np.where(k[..., None] < 0.5, g(0.05, 0.085, 0.04) * (1 - k[..., None] * 2) + g(0.2, 0.18, 0.16) * k[..., None] * 2, g(0.2, 0.18, 0.16) * (2 - 2 * k[..., None]) + g(0.85, 0.88, 0.93) * (2 * k[..., None] - 1))
col = base * (0.25 + lit)
sky = g(0.42, 0.56, 0.75)
col = col * d[..., None] ** 0.6 + sky * (1 - d[..., None] ** 0.6) * 0.8
cov = np.clip(c[..., 3] / 0.28, 0, 1)[..., None]
Image.fromarray(((col * cov + sky * (1 - cov)).clip(0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f'{RAW}/peaks.png')
