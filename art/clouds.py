"""
Path-traces two skies of real, thick cloud with Cycles and keeps how they answer to light from each side,
so the game can light them with its own sun at any hour.
Run through art/make.mjs. After "--": the raw folder, then fair or closed, then optionally width and samples.
"""
import math
import os
import sys

import bpy
import numpy as np

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, WHAT = os.path.abspath(ARGS[0]), ARGS[1]  # Blender reads a relative path from the root of the drive.
W, SAMPLES = int(ARGS[2]) if len(ARGS) > 2 else 2048, int(ARGS[3]) if len(ARGS) > 3 else 96
TOP = 60  # degrees above the horizon that the picture reaches

bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'
c = s.cycles
pref = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try:
        pref.compute_device_type = kind
        pref.get_devices()
        for d in pref.devices:
            d.use = d.type == kind
        if any(d.use for d in pref.devices):
            c.device = 'GPU'
            break
    except TypeError:
        pass
print('DEVICE', c.device, pref.compute_device_type, flush=True)
c.samples = SAMPLES
c.use_adaptive_sampling = False
c.use_denoising = True
c.denoiser = 'OPENIMAGEDENOISE'
c.volume_bounces = 10
c.max_bounces = 10
c.sample_clamp_indirect = 8
s.render.film_transparent = True
s.view_settings.view_transform = 'Raw'
s.render.resolution_x, s.render.resolution_y = W, W // 4
s.render.image_settings.file_format = 'OPEN_EXR'
s.render.image_settings.color_mode = 'RGBA'
s.render.image_settings.color_depth = '16'

cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
s.collection.objects.link(cam)
s.camera = cam
cam.data.type = 'PANO'
cam.data.panorama_type = 'EQUIRECTANGULAR'
cam.data.latitude_min, cam.data.latitude_max = 0, math.radians(TOP)
cam.data.longitude_min, cam.data.longitude_max = -math.pi, math.pi
cam.rotation_euler = (math.pi / 2, 0, 0)
cam.data.clip_end = 1000

# One unit is a kilometre.
FAIR = WHAT == 'fair'
BASE, TALL = (1.0, 1.25) if FAIR else (0.9, 0.9)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, BASE + TALL / 2), scale=(34, 34, TALL))
box = bpy.context.object
m = bpy.data.materials.new('cloud')
m.use_nodes = True
box.data.materials.append(m)
nt = m.node_tree
nt.nodes.clear()
N, L = nt.nodes.new, nt.links.new


def maths(op, a, b=None, clamp=False):
    n = N('ShaderNodeMath')
    n.operation, n.use_clamp = op, clamp
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            L(v, n.inputs[i])
    return n.outputs[0]


def noise(at, scale, detail, rough, seed):
    n = N('ShaderNodeTexNoise')
    n.noise_dimensions = '4D'
    n.inputs['Scale'].default_value, n.inputs['Detail'].default_value = scale, detail
    n.inputs['Roughness'].default_value, n.inputs['W'].default_value = rough, seed
    L(at, n.inputs['Vector'])
    return n.outputs[0]


at = N('ShaderNodeNewGeometry').outputs['Position']
xyz = N('ShaderNodeSeparateXYZ')
L(at, xyz.inputs[0])
h = maths('DIVIDE', maths('SUBTRACT', xyz.outputs[2], BASE), TALL)
# Where a cloud stands, how high it grows there, and the cauliflower on its surface.
where = noise(at, 0.42 if FAIR else 0.55, 2, 0.5, 3.7 if FAIR else 8.1)
lump = noise(at, 1.9 if FAIR else 1.5, 6, 0.56, 1.3)
fine = noise(at, 9.0, 4, 0.6, 5.0)
if FAIR:
    # Flat underneath, domed on top: the higher, the more it takes to be cloud.
    need = maths('ADD', 0.535, maths('MULTIPLY', maths('POWER', maths('MAXIMUM', h, 0), 1.4), 0.24))
    body = maths('ADD', maths('MULTIPLY', where, 0.62), maths('MULTIPLY', lump, 0.38))
else:
    need = maths('ADD', 0.36, maths('MULTIPLY', maths('ABSOLUTE', maths('SUBTRACT', h, 0.4)), 0.22))
    body = maths('ADD', maths('MULTIPLY', where, 0.45), maths('MULTIPLY', lump, 0.55))
body = maths('ADD', body, maths('MULTIPLY', maths('SUBTRACT', fine, 0.5), 0.10))
edge = maths('MULTIPLY', maths('SUBTRACT', body, need), 26 if FAIR else 9, True)
foot = maths('MULTIPLY', h, 14, True)
rho = maths('MULTIPLY', maths('MULTIPLY', edge, foot), 26 if FAIR else 6)
v = N('ShaderNodeVolumeScatter')
v.inputs['Color'].default_value = (1, 1, 1, 1)
v.inputs['Anisotropy'].default_value = 0.45
L(rho, v.inputs['Density'])
L(v.outputs[0], N('ShaderNodeOutputMaterial').inputs['Volume'])


def lamps(three):
    """Three suns in red, green and blue: three answers from one render. Each is (azimuth, height) in degrees."""
    for o in [o for o in s.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(o)
    for (az, el), col in zip(three, ((1, 0, 0), (0, 1, 0), (0, 0, 1))):
        d = bpy.data.lights.new('sun', 'SUN')
        d.energy, d.color, d.angle = math.pi, col, 0.02
        o = bpy.data.objects.new('sun', d)
        # A sun shines along its own -Z.
        o.rotation_euler = (math.radians(90 - el), 0, math.radians(-az + 180))
        s.collection.objects.link(o)


# Azimuth 0 is straight ahead (+Y), 90 is to the right (+X).
JOBS = {'fair': [('fair_a', ((90, 24), (0, 24), (45, 80))), ('fair_b', ((-90, 24), (180, 24), (45, 80)))], 'closed': [('closed', ((90, 60), (0, 85), (-90, 60)))]}[WHAT]
for name, three in JOBS:
    lamps(three)
    s.render.filepath = f'{OUT}/{name}.exr'
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(f'{OUT}/{name}.exr')
    px = np.empty(len(im.pixels), np.float32)
    im.pixels.foreach_get(px)
    np.save(f'{OUT}/{name}.npy', px.reshape(im.size[1], im.size[0], 4)[::-1].astype(np.float16))
    print('MADE', name, flush=True)
