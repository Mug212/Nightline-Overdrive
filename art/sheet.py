"""
Packs the raw layers of trees.py into two small pictures for the game.
trees.webp: colour, darkened inside the crown, with the outline in alpha.
shape.webp: which way each spot faces (red across, green up) and how open to the sky it is (blue).
Usage: python sheet.py <raw folder> <asset folder>
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

RAW, OUT = sys.argv[1], sys.argv[2]
W, H = 2048, 1024
# name: left, top, width, height. src/render/foliage.ts has the same numbers.
PLACE = {
    'deodar': (0, 0, 256, 512), 'spruce': (256, 0, 256, 512), 'kail': (512, 0, 256, 512), 'poplar': (768, 0, 256, 512),
    'eucalyptus': (1024, 0, 256, 512), 'snag': (1280, 0, 256, 512), 'bamboo': (1536, 0, 256, 384), 'reeds': (1536, 388, 256, 124),
    'bush': (1792, 0, 256, 150), 'oleander': (1792, 154, 256, 156), 'grass': (1792, 314, 256, 128),
    'neem': (0, 512, 512, 512), 'chinar': (512, 512, 512, 512), 'willow': (1024, 512, 512, 432),
}


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c < 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def bleed(img, a):
    """Spreads colour outward under the transparent part, or every leaf gets a dark rim when it is drawn small."""
    acc, w = img * a[..., None], a.copy()
    out, have = np.where(a[..., None] > 0.02, acc / np.maximum(w, 1e-4)[..., None], 0), a > 0.02
    for k in range(9):
        s = 2 ** min(k, 5)
        for ax in (0, 1):
            acc = acc + np.roll(acc, s, ax) + np.roll(acc, -s, ax)
            w = w + np.roll(w, s, ax) + np.roll(w, -s, ax)
        new = ~have & (w > 1e-4)
        out[new] = (acc / np.maximum(w, 1e-9)[..., None])[new]
        have |= new
        m = w.max()
        acc, w = acc / m, w / m
    return out


col, alp, shp = np.zeros((H, W, 3)), np.zeros((H, W)), np.full((H, W, 3), 0.5)
for name, (x, y, w, h) in PLACE.items():
    try:
        d = np.load(f'{RAW}/{name}.npz')
    except FileNotFoundError:
        print('missing', name)
        continue
    a = d['alpha'].astype(float)
    k = np.maximum(a, 0.02)[..., None]
    c, n, o = d['colour'].astype(float) / k, d['facing'].astype(float) / k, d['open'].astype(float) / k[..., 0]
    if c.shape[:2] != (h, w):  # The reeds are the only ones that are squeezed.
        fit = lambda m: np.stack([np.asarray(Image.fromarray(m[..., i].astype(np.float32)).resize((w, h), Image.LANCZOS)) for i in range(m.shape[-1])], -1)
        c, n, o, a = fit(c), fit(n), fit(o[..., None])[..., 0], fit(a[..., None])[..., 0]
    a = np.clip(a, 0, 1)
    c = bleed(np.clip(c, 0, 1) * (0.42 + 0.58 * np.clip(o, 0, 1) ** 0.8)[..., None], a)
    # Blender looks along +Y: across is X, up is Z.
    s = bleed(np.stack([np.clip(n[..., 0], -1, 1) * 0.5 + 0.5, np.clip(n[..., 2], -1, 1) * 0.5 + 0.5, np.clip(o, 0, 1)], -1), a)
    col[y:y + h, x:x + w], alp[y:y + h, x:x + w], shp[y:y + h, x:x + w] = srgb(c), a, s
img = Image.fromarray((np.dstack([col, alp]) * 255 + 0.5).astype(np.uint8), 'RGBA')
img.save(f'{OUT}/trees.webp', quality=78, alpha_quality=70, method=6, exact=True)
Image.fromarray((shp * 255 + 0.5).astype(np.uint8)).resize((W // 2, H // 2), Image.LANCZOS).save(f'{OUT}/shape.webp', quality=72, method=6)
show = Image.new('RGBA', (W, H), (150, 175, 205, 255))
show.alpha_composite(img)
show.convert('RGB').save(f'{RAW}/look.png')
