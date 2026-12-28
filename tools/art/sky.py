"""
Skies: real volumetric clouds above and a sea of clouds below, as panoramas.

    blender -b --factory-startup -P tools/art/sky.py -- <out folder> <width> <samples> [name ...]
"""
import math
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from blend import *  # noqa: E402,F403

# One unit is 100 m. Turn 0 puts the sun at +x; the panorama's middle looks along +x.
SKIES = {
    'golden': dict(elev=8, sky_elev=7, sun=6.4, strength=0.105, cover=0.50, aerosol=1.3, tint=(1.0, 0.56, 0.26), sea=0.615, deep=(0.27, 0.125, 0.10)),
    'day': dict(elev=46, sky_elev=46, sun=5.2, strength=0.075, cover=0.475, aerosol=0.5, tint=(1.0, 0.95, 0.88), sea=0.62, deep=(0.09, 0.20, 0.38)),
    'dusk': dict(elev=3.0, sky_elev=0.6, sun=3.4, strength=0.34, cover=0.52, aerosol=1.6, tint=(1.0, 0.34, 0.24), sea=0.63, deep=(0.13, 0.05, 0.11)),
    'night': dict(elev=38, sky_elev=0, sun=0.16, strength=1.0, cover=0.47, aerosol=0.5, tint=(0.62, 0.76, 1.0), sea=0.63, deep=(0.005, 0.009, 0.026)),
    'grey': dict(elev=40, sky_elev=30, sun=0.9, strength=0.085, cover=0.72, aerosol=2.5, tint=(0.94, 0.96, 1.0), sea=0.70, deep=(0.34, 0.37, 0.42)),
}


def cloud_material(name, lo, hi, scale, cover, dens, detail, seed, soft_top, topk, flat_base):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = lambda t, **k: _apply(nt.nodes.new(t), k)
    L = nt.links.new

    def math_(op, a, b=0.0, clamp=False):
        n = N('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                L(x, n.inputs[i])
        return n.outputs[0]

    def noise(vec, s, det, rough, w):
        n = N('ShaderNodeTexNoise', noise_dimensions='4D')
        n.inputs['Scale'].default_value = s
        n.inputs['Detail'].default_value = det
        n.inputs['Roughness'].default_value = rough
        n.inputs['W'].default_value = w
        L(vec, n.inputs['Vector'])
        return n.outputs[0]

    pos = N('ShaderNodeNewGeometry').outputs['Position']
    sep = N('ShaderNodeSeparateXYZ')
    L(pos, sep.inputs[0])
    flat = N('ShaderNodeVectorMath', operation='MULTIPLY')
    L(pos, flat.inputs[0])
    flat.inputs[1].default_value = (1, 1, 1.25)
    h = math_('DIVIDE', math_('SUBTRACT', sep.outputs[2], lo), hi - lo, True)
    big = noise(flat.outputs[0], scale, 1.5, 0.45, seed)
    mid = noise(flat.outputs[0], scale * 3.7, 3, 0.5, seed + 3)
    fine = noise(flat.outputs[0], scale * 13, detail, 0.58, seed + 7)
    shape = math_('ADD', math_('MULTIPLY', big, 0.60), math_('ADD', math_('MULTIPLY', mid, 0.27), math_('MULTIPLY', fine, 0.13)))
    # Flat bases, billowing tops.
    top = math_('MULTIPLY', math_('POWER', h, soft_top), topk)
    base = math_('MULTIPLY', math_('SUBTRACT', 1.0, math_('MULTIPLY', h, 9.0, True)), flat_base)
    x = math_('SUBTRACT', math_('SUBTRACT', shape, 1.02 - cover), math_('ADD', top, base))
    d = math_('MULTIPLY', math_('MULTIPLY', x, 14.0, True), dens)
    v = N('ShaderNodeVolumeScatter')
    v.inputs['Color'].default_value = (0.995, 0.995, 0.995, 1)
    v.inputs['Anisotropy'].default_value = 0.55
    L(d, v.inputs['Density'])
    out = N('ShaderNodeOutputMaterial')
    L(v.outputs[0], out.inputs['Volume'])
    return m


def _apply(node, props):
    for k, v in props.items():
        setattr(node, k, v)
    return node


def slab(name, half, lo, hi, mat):
    v = [(x, y, z) for z in (lo, hi) for x, y in ((-half, -half), (half, -half), (half, half), (-half, half))]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], f)
    ob = bpy.data.objects.new(name, me)
    me.materials.append(mat)
    bpy.context.collection.objects.link(ob)
    return ob


def build(name, k):
    sc = reset()
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes['Background'] if 'Background' in nt.nodes else nt.nodes.new('ShaderNodeBackground')
    if not any(n.type == 'OUTPUT_WORLD' for n in nt.nodes):
        o = nt.nodes.new('ShaderNodeOutputWorld')
        nt.links.new(bg.outputs[0], o.inputs[0])
    if name == 'night':
        # Deep blue, a little lighter towards the horizon; stars are drawn by the game.
        tc = nt.nodes.new('ShaderNodeTexCoord')
        sp = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Generated'], sp.inputs[0])
        r = nt.nodes.new('ShaderNodeValToRGB')
        r.color_ramp.elements[0].position, r.color_ramp.elements[0].color = 0.0, (0.018, 0.034, 0.078, 1)
        r.color_ramp.elements[1].position, r.color_ramp.elements[1].color = 0.75, (0.0022, 0.0052, 0.018, 1)
        nt.links.new(sp.outputs[2], r.inputs[0])
        nt.links.new(r.outputs[0], bg.inputs[0])
        bg.inputs[1].default_value = 1.0
    else:
        sky = nt.nodes.new('ShaderNodeTexSky')
        for t in ('MULTIPLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
            try:
                sky.sky_type = t
                break
            except TypeError:
                continue
        sky.sun_disc = False
        sky.sun_elevation = math.radians(k['sky_elev'])
        sky.sun_rotation = math.radians(90)
        for a, v in (('altitude', 1500), ('air_density', 1.0), ('aerosol_density', k['aerosol']), ('dust_density', k['aerosol']), ('ozone_density', 1.6)):
            if hasattr(sky, a):
                setattr(sky, a, v)
        nt.links.new(sky.outputs[0], bg.inputs[0])
        bg.inputs[1].default_value = k['strength']
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.angle = math.radians(1.0)
    e = k['elev']
    sun.energy = k['sun']
    sun.color = k['tint']
    so = bpy.data.objects.new('sun', sun)
    so.rotation_euler = (0, math.radians(90 - e), 0)
    bpy.context.collection.objects.link(so)
    sea = cloud_material('sea', -17.0, -3.6, 0.050, k['sea'], 1.5, 5, 4.0, 1.0, 0.36, 0.0)
    slab('sea', 700, -17.0, -3.6, sea)
    # Far below: haze, so that the gaps between clouds glow instead of being black.
    deep = bpy.data.materials.new('deep')
    deep.use_nodes = True
    deep.node_tree.nodes.clear()
    em, mo = deep.node_tree.nodes.new('ShaderNodeEmission'), deep.node_tree.nodes.new('ShaderNodeOutputMaterial')
    em.inputs[0].default_value = (*k['deep'], 1)
    deep.node_tree.links.new(em.outputs[0], mo.inputs[0])
    slab('deep', 1500, -40, -39, deep)
    up = cloud_material('cumulus', 10.0, 34.0, 0.030, k['cover'], 0.7, 6, 23.0, 1.1, 0.24, 0.35)
    slab('cumulus', 330, 10.0, 34.0, up)
    cam = bpy.data.cameras.new('pan')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    cam.clip_end = 5000
    co = bpy.data.objects.new('pan', cam)
    co.rotation_euler = (math.pi / 2, 0, -math.pi / 2)  # looks along +x
    bpy.context.collection.objects.link(co)
    sc.camera = co
    return sc


def render(sc, path, width, spp):
    c = sc.cycles
    sc.render.resolution_x, sc.render.resolution_y = width, width // 2
    sc.render.resolution_percentage = 100
    c.samples = spp
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.02
    c.use_denoising = True
    try:
        c.denoiser = 'OPTIX'
    except TypeError:
        c.denoiser = 'OPENIMAGEDENOISE'
    c.max_bounces = 14
    c.volume_bounces = 14
    c.sample_clamp_indirect = 8
    if hasattr(c, 'volume_biased'):
        c.volume_biased = True
    c.volume_step_rate = 1.0
    c.volume_max_steps = 256
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def grade(name, c):
    """The painter's touch: warm light around the low sun, a haze on the horizon."""
    h, w = c.shape[:2]
    el = (0.5 - (np.arange(h, dtype=F) + 0.5) / h) * np.pi
    az = ((np.arange(w, dtype=F) + 0.5) / w - 0.5) * 2 * np.pi
    az, el = np.meshgrid(az, el)
    s = math.radians(SKIES[name]['elev'])
    ang = np.arccos(np.clip(np.cos(el) * np.cos(az) * math.cos(s) + np.sin(el) * math.sin(s), -1, 1))
    side = 0.5 + 0.5 * np.cos(az)
    haze = np.exp(-np.abs(el) / math.radians(7))
    if name == 'golden':
        warm = np.exp(-((ang / 0.85) ** 1.3))[..., None]
        c = c * (1 + warm * (np.array([1.55, 0.95, 0.42], F) - 1)) * np.array([1.06, 0.98, 0.94], F)
        c = c * (1 - 0.55 * haze[..., None]) + haze[..., None] * (0.30 + 0.70 * side[..., None]) * np.array([1.15, 0.62, 0.30], F) * 0.62
        c += np.exp(-ang / 0.16)[..., None] * np.array([1.5, 0.86, 0.38], F) * 0.9
    elif name == 'dusk':
        warm = np.exp(-((ang / 0.8) ** 1.2))[..., None]
        c = c * (1 + warm * (np.array([1.35, 0.78, 0.70], F) - 1))
        c = c * (1 - 0.5 * haze[..., None]) + haze[..., None] * (0.25 + 0.75 * side[..., None]) * np.array([1.0, 0.36, 0.24], F) * 0.55
        c += np.exp(-ang / 0.14)[..., None] * np.array([1.3, 0.5, 0.22], F) * 0.6
    elif name == 'grey':
        mean = c[np.abs(el) > 0.2].mean(0)
        c = c * (1 - haze[..., None]) + haze[..., None] * mean * 1.12
    elif name == 'day':
        c += np.exp(-ang / 0.14)[..., None] * np.array([1.0, 0.95, 0.85], F) * 0.5
    return c


def encode(c):
    """Radiance to a picture: c / (1 + c), then the usual gamma. The game turns it back."""
    c = np.clip(c, 0, 24)
    return to_srgb(c / (1 + c))


if __name__ == '__main__':
    a = args()
    out = Path(a[0])
    out.mkdir(parents=True, exist_ok=True)
    width, spp = int(a[1]), int(a[2])
    for name in a[3:] or SKIES:
        t = time.time()
        render(build(name, SKIES[name]), out / f'_{name}.exr', width, spp)
        im = bpy.data.images.load(str(out / f'_{name}.exr'))
        im.colorspace_settings.name = 'Non-Color'
        w, h = im.size
        px = np.empty(w * h * 4, F)
        im.pixels.foreach_get(px)
        bpy.data.images.remove(im)
        (out / f'_{name}.exr').unlink()
        c = grade(name, px.reshape(h, w, 4)[::-1, :, :3])
        png(out / f'{name}.png', encode(c))
        # What the ground receives, for the game's lights.
        el = (0.5 - (np.arange(h, dtype=F) + 0.5) / h) * np.pi
        up = (c * (np.cos(el) * np.maximum(np.sin(el), 0))[:, None, None]).sum((0, 1)) * (np.pi / h) * (2 * np.pi / w)
        band = c[int(h * 0.47):int(h * 0.5)].mean((0, 1))
        print(f'SKY {name}: {time.time() - t:.0f} s, skylight {up.round(3)}, horizon {band.round(3)}', flush=True)
