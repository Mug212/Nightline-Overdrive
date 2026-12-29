"""Puts the pictures of a GLB in again, each as WebP without loss or with a little, whichever is smaller.
Run by make.mjs: python car_pack.py <raw folder> <name>"""
import io
import json
import struct
import sys
from pathlib import Path

from PIL import Image

raw, name = Path(sys.argv[1]), sys.argv[2]
data = (raw / f'{name}.glb').read_bytes()
n = struct.unpack('<I', data[12:16])[0]
doc, body = json.loads(data[20:20 + n]), data[28 + n:]
new = {}
for image in doc['images']:
    picture = Image.open(raw / f"{image['name']}.png").convert('RGB')
    tries = []
    for how in (dict(lossless=True), dict(quality=84)):
        out = io.BytesIO()
        picture.save(out, 'WEBP', method=6, **how)
        tries.append(out.getvalue())
    new[image['bufferView']] = best = min(tries, key=len)
    print(f"{image['name']}: {picture.size[0]} x {picture.size[1]}, {len(best) / 1024:.0f} KB {'without loss' if best is tries[0] else ''}")
out = b''
for i, view in enumerate(doc['bufferViews']):
    at = view.get('byteOffset', 0)
    part = new.get(i, body[at:at + view['byteLength']])
    view['byteOffset'], view['byteLength'] = len(out), len(part)
    out += part + b'\0' * (-len(part) % 4)
doc['buffers'][0]['byteLength'] = len(out)
head = json.dumps(doc, separators=(',', ':')).encode()
head += b' ' * (-len(head) % 4)
(raw / f'{name}.glb').write_bytes(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(out), len(head), 0x4E4F534A) + head + struct.pack('<II', len(out), 0x004E4942) + out)
