"""Pictures for the tyres and windows of the player's car: colour, relief, and roughness with metal.
Run by make.mjs: python car_tex.py <raw folder>. All of them stay at or below 1024 pixels."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

raw = Path(sys.argv[1])
rng = np.random.default_rng(7)


def noise(w, h, cells, octaves=4):
    """Soft noise that repeats sideways and upward."""
    out, power = np.zeros((h, w)), 0
    for o in range(octaves):
        n = cells * 2 ** o
        small = rng.random((max(2, n * h // w), n))
        big = Image.fromarray(np.pad(small, 2, mode='wrap').astype('f4')).resize((w + 4 * w // n, h + 4 * h // small.shape[0]), Image.BICUBIC)
        a = np.asarray(big)
        y, x = 2 * h // small.shape[0], 2 * w // n
        out += a[y:y + h, x:x + w] / 2 ** o
        power += 1 / 2 ** o
    return out / power


def save(name, *channels):
    a = np.stack([np.clip(c, 0, 1) for c in channels], -1)
    Image.fromarray((a * 255 + 0.5).astype('u1')).save(raw / f'{name}.png')


def relief(height, strength):
    """Normal map, green up. height counts in pixels."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / 2 * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / 2 * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return [n[..., i] * 0.5 + 0.5 for i in range(3)]


# --- Tyre: a quarter of the way round, and from the inner bead over the tread to the outer bead -----
W, H = 1024, 512
v = (np.arange(H) + 0.5) / H
# Shares of the outline, in step with TYRE_V in car.py: sidewall, shoulder, tread, shoulder, sidewall.
S0, S1 = 0.215, 0.785
mask = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(mask)
tread = lambda t: int((S0 + (S1 - S0) * t) * H)
for t, wide in ((0.2, 11), (0.4, 13), (0.6, 13), (0.8, 11)):
    d.rectangle([0, tread(t) - wide // 2, W, tread(t) + wide // 2], fill=255)
pitch = W // 16
for i in range(-1, 18):
    x = i * pitch
    # Broad cuts in the shoulders and a slanted cut in each rib. They point the same way, as on a sports tyre.
    d.line([(x, tread(-0.04)), (x + 22, tread(0.2))], fill=255, width=9)
    d.line([(x + 30, tread(1.04)), (x + 52, tread(0.8))], fill=255, width=9)
    d.line([(x + 8, tread(0.24)), (x + 40, tread(0.36))], fill=190, width=5)
    d.line([(x + 40, tread(0.44)), (x + 12, tread(0.56))], fill=150, width=4)
    d.line([(x + 8, tread(0.64)), (x + 40, tread(0.76))], fill=190, width=5)
grooves = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.1))) / 255.0

words = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(words)
font = lambda size: ImageFont.truetype('C:/Windows/Fonts/ariblk.ttf' if sys.platform == 'win32' else 'DejaVuSans-Bold.ttf', size)
side = (S1 + 1) / 2 * H
d.text((W * 0.33, side + 6), 'NIGHTLINE', fill=255, font=font(44), anchor='mm')
d.text((W * 0.78, side + 6), '275/30 R21', fill=170, font=font(26), anchor='mm')
for y in (S1 * H + 16, H - 9):
    d.line([(0, y), (W, y)], fill=130, width=3)
# The outer wall is read from outside, where the outline runs the other way up.
words = np.asarray(words.filter(ImageFilter.GaussianBlur(0.8))) / 255.0
words = np.maximum(words, words[::-1] * 0.6 * (v[:, None] < 0.5))

grain = noise(W, H, 64, 3) - 0.5
ribs = 0.5 + 0.5 * np.sin(np.arange(W) / W * np.pi * 2 * 128)
wall = ((v < S0 - 0.03) | (v > S1 + 0.03))[:, None]
height = -7.0 * grooves + 2.2 * words + 0.5 * grain + 0.35 * ribs * wall * (words < 0.05)
save('tyre_normal', *relief(height, 0.55))
worn = np.clip(1 - np.abs((v - 0.5) / 0.27), 0, 1)[:, None] ** 0.3
dust = noise(W, H, 6, 5)
tone = 0.030 + 0.030 * worn * (1 - grooves) + 0.030 * words + 0.018 * (dust - 0.5) + 0.010 * grain
tone = np.where(grooves > 0.5, tone * 0.45, tone)
srgb = lambda c: np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
save('tyre_color', srgb(tone * 1.02), srgb(tone), srgb(tone * 0.96))
rough = 0.80 + 0.12 * (dust - 0.5) + 0.10 * worn - 0.22 * words * wall - 0.10 * wall
save('tyre_orm', 1 - 0.5 * grooves, rough, np.zeros_like(rough))

# --- Glass: windscreen in the upper half, rear screen lower left, side windows lower right -----------
N = 1024
yy, xx = np.mgrid[0:N, 0:N] / N
color = np.ones((N, N, 3))
seal = np.zeros((N, N))


def pane(x0, y0, x1, y1, edge, dots):
    """The black border printed on every car window. Toward the glass it breaks up into dots."""
    w, h = int((x1 - x0) * N), int((y1 - y0) * N)
    Y, X = np.mgrid[0:h, 0:w] + 0.5
    away = np.minimum(np.minimum(X, w - X), np.minimum(Y, h - Y))
    s = np.clip(edge - away + 0.5, 0, 1)
    cell = 7.0
    k = np.clip(1 - (away - edge) / dots, 0, 1)
    row = np.floor(Y / cell)
    r = np.hypot((X + (row % 2) * cell / 2) % cell - cell / 2, Y % cell - cell / 2)
    s = np.maximum(s, np.clip(k * cell * 0.62 - r + 0.5, 0, 1) * (k > 0))
    return (slice(int(y0 * N), int(y0 * N) + h), slice(int(x0 * N), int(x0 * N) + w)), s, X / w, Y / h


where, s, X, Y = pane(0, 0, 1, 0.5, 13, 26)
seal[where] = s
# The shade band along the top of the windscreen.
band = np.clip((0.17 - Y) / 0.12, 0, 1)[..., None]
color[where] *= 1 - band * np.array([0.62, 0.50, 0.38])
arc = np.zeros_like(X)
for cx in (0.30, 0.74):
    r = np.hypot((X - cx) * 1.9, (Y - 1.05))
    arc = np.maximum(arc, np.exp(-((r - 0.80) / 0.012) ** 2) + 0.35 * (r < 0.80))
swept = np.zeros((N, N))
swept[where] = arc
where, s, X, Y = pane(0, 0.5, 0.5, 1, 11, 22)
wire = np.zeros_like(X)
for i in range(11):
    wire = np.maximum(wire, np.clip(1.5 - np.abs(Y - (0.13 + i * 0.074)) * N * 0.5, 0, 1) * (X > 0.06) * (X < 0.94))
wire = np.maximum(wire, ((np.abs(X - 0.06) < 0.006) | (np.abs(X - 0.94) < 0.006)) * (Y > 0.12) * (Y < 0.88))
seal[where] = np.maximum(s, wire * 0.75)
for x0, x1 in ((0.5, 0.8), (0.8, 1)):
    where, s, X, Y = pane(x0, 0.5, x1, 1, 6, 9)
    seal[where] = s

film = noise(N, N, 5, 6)
streak = np.asarray(Image.fromarray(noise(N, N, 60, 3).astype('f4')).filter(ImageFilter.BoxBlur(0)).resize((N, N // 24), Image.BOX).resize((N, N), Image.BICUBIC))
color = color * (1 - seal[..., None]) + seal[..., None] * 0.02
save('glass_color', *[color[..., i] for i in range(3)])
rough = 0.03 + 0.10 * np.clip(film - 0.5, 0, 1) * 2 + 0.05 * np.clip(streak - 0.52, 0, 1) * 4 + 0.05 * (swept > 0.9) - 0.02 * (swept > 0.3)
# Red says how much glass is left for the eye to look through.
# In a few steps only, which nobody can see and which pack very small.
step = lambda v, n: np.round(v * n) / n
save('glass_orm', step(1 - seal, 12), step(np.where(seal > 0.3, 0.32, np.clip(rough, 0.03, 0.3)), 60), np.zeros((N, N)))
print('tyre and glass pictures', ', '.join(f'{p.stem} {Image.open(p).size[0]}x{Image.open(p).size[1]}' for p in sorted(raw.glob('tyre_*.png')) + sorted(raw.glob('glass_*.png'))))
