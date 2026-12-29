"""
Packs the cloud renders for the game. Square roots, because eyes and bytes both want more steps in the dark.
sun: light from the right, from ahead, from above. lee: from the left, from behind, and how solid the cloud is.
closed: a sky with no gaps, seen from below.
The left edge is straight behind, the middle straight ahead, the top 60 degrees up.
Usage: python sky.py <raw folder> <asset folder>
"""
import sys
import numpy as np
from PIL import Image

from pack import store

RAW, OUT = sys.argv[1], sys.argv[2]


def save(name, m, size, q):
    m = np.sqrt(np.clip(m, 0, 1))
    im = Image.fromarray((m * 255 + 0.5).astype(np.uint8))
    if im.size != size:
        im = im.resize(size, Image.LANCZOS)
    store(im, OUT, name, q)
    im.save(f'{RAW}/{name}.png')


a, b = (np.load(f'{RAW}/fair_{k}.npy').astype(np.float32) for k in 'ab')
size = (2048, 512)
save('sun', a[..., :3] / 1.15, size, 52)
save('lee', np.dstack([b[..., 0] / 1.15, b[..., 1] / 1.15, a[..., 3]]), size, 52)
c = np.load(f'{RAW}/closed.npy').astype(np.float32)
grey = c[..., :3].mean(-1)
# The same mean at every height: how the sky darkens upward is the game's affair.
grey = grey / np.maximum(grey.mean(1, keepdims=True), 1e-3) * 0.4
save('closed', np.repeat(grey[..., None], 3, 2), (1024, 256), 50)
print('closed cover', c[..., 3].mean(), 'fair cover', a[..., 3].mean())
