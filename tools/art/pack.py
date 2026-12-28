"""
Turns the drawn materials into the small pictures the game loads: two sizes, two pictures per material.

    python tools/art/pack.py <drawn folder> <assets folder> [tex] [leaf] [sky]
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = Path(__file__).parent
F = np.float32


def lin(a):
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def gam(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def read(p):
    return np.asarray(Image.open(p), F) / 255


def write(p, a, q):
    p.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(np.round(a * 255), 0, 255).astype(np.uint8)).save(p, quality=q, method=6)
    return p.stat().st_size


def half(a):
    h, w = a.shape[:2]
    return a.reshape(h // 2, 2, w // 2, 2, -1).mean((1, 3))


# Cloth and skin repeat every few centimetres: any large stain would show as a grid.
SMALL = ('denim', 'knit', 'felt', 'leather', 'skin', 'wicker')


def even(c, name):
    k = c.shape[0] / (9 if name in ('knit', 'wicker') else 34)
    far = nd.gaussian_filter(c, (k, k, 0), mode='wrap')
    return c / np.maximum(far, 1e-3) * c.mean((0, 1))


def layer(job):
    name, src, out = job
    a, n, h = (read(src / 'tex' / f'{name}_{k}.png')[..., :3] for k in 'anh')
    c = lin(a) * (0.35 + 0.65 * h[..., :1] ** 1.2)
    if name in SMALL:
        c = even(c, name)
    total = 0
    for size, folder, qa, qn in ((1024, 'hi', 80, 84), (512, 'lo', 80, 84)):
        while c.shape[0] > size:
            c, n = half(c), half(n)
        total += write(out / 'tex' / folder / f'{name}_a.webp', gam(c), qa)
        total += write(out / 'tex' / folder / f'{name}_n.webp', n, qn)
    return f'{name} {total // 1024} KB'


def leaf(src, out):
    a, n = read(src / 'leaf' / 'foliage_a.png'), read(src / 'leaf' / 'foliage_n.png')[..., :3]
    s = a.shape[0]
    al = a[..., 3]
    # Nothing may cross into the next card.
    t = (np.arange(s) + 0.5) / s * 4
    d = np.minimum(t % 1, 1 - t % 1)
    m = np.clip((d - 0.012) / 0.02, 0, 1)
    al = al * m[None] * m[:, None]
    solid = al > 0.55
    i = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    c = lin(a[..., :3])[i[0], i[1]]
    n = n[i[0], i[1]]
    far = nd.gaussian_filter(c, (6, 6, 0))
    w = np.clip(nd.distance_transform_edt(~solid) / 24, 0, 1)[..., None]
    c = c * (1 - w) + far * w
    rgba = np.concatenate([c, al[..., None]], -1)
    for size, folder in ((2048, 'hi'), (1024, 'lo')):
        while rgba.shape[0] > size:
            rgba, n = half(rgba), half(n)
        p = out / 'tex' / folder / 'foliage_a.webp'
        im = np.concatenate([gam(rgba[..., :3]), rgba[..., 3:]], -1)
        Image.fromarray(np.clip(np.round(im * 255), 0, 255).astype(np.uint8), 'RGBA').save(p, quality=84, alpha_quality=88, method=6, exact=True)
        print('foliage', folder, p.stat().st_size // 1024, 'KB', write(out / 'tex' / folder / 'foliage_n.webp', n, 80) // 1024, 'KB')


def sky(src, out):
    for p in sorted((src / 'sky').glob('*.png')):
        im = Image.open(p).convert('RGB')
        for w, folder, q in ((3072, 'hi', 95), (1536, 'lo', 92)):
            o = out / 'sky' / folder / f'{p.stem}.webp'
            o.parent.mkdir(parents=True, exist_ok=True)
            im.resize((w, w // 2), Image.LANCZOS).save(o, quality=q, method=6)
            print('sky', p.stem, folder, o.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    # `tex=denim,knit` packs only those.
    args = [a.partition('=') for a in sys.argv[3:]]
    what = [a[0] for a in args] or ['tex', 'leaf', 'sky']
    only = next((a[2].split(',') for a in args if a[0] == 'tex' and a[2]), None)
    if 'tex' in what:
        names = [x['name'] for x in json.loads((HERE.parents[1] / 'src/features/world/engine/layers.json').read_text())['layers']]
        names = [n for n in names if not only or n in only]
        with ProcessPoolExecutor(8) as pool:
            print(', '.join(pool.map(layer, [(n, src, out) for n in names])))
    if 'leaf' in what:
        leaf(src, out)
    if 'sky' in what:
        sky(src, out)
