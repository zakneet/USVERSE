"""White die-cut border and a soft shadow for the Blender stickers, then saved at app size.
python3 tools/stickers_post.py <render_dir> [out_dir=assets/stickers]"""
import json
import os
import sys

from PIL import Image, ImageChops, ImageFilter

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else 'assets/stickers'
SIZE = 160
os.makedirs(out, exist_ok=True)

for f in sorted(os.listdir(src)):
    if not f.endswith('.png') or f.startswith('_'):
        continue
    im = Image.open(os.path.join(src, f)).convert('RGBA')
    W = im.width
    pad = W // 10
    canvas = Image.new('RGBA', (W + pad * 2, W + pad * 2), (0, 0, 0, 0))
    canvas.paste(im, (pad, pad), im)
    alpha = canvas.getchannel('A').point(lambda a: 255 if a > 40 else 0)
    border = alpha.filter(ImageFilter.MaxFilter(15)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(1.5)).point(lambda a: 255 if a > 110 else 0)
    border = border.filter(ImageFilter.GaussianBlur(1.2))
    shadow_a = border.filter(ImageFilter.GaussianBlur(10)).point(lambda a: int(a * 0.28))
    shadow = Image.new('RGBA', canvas.size, (90, 50, 80, 0))
    shadow.putalpha(ImageChops.offset(shadow_a, 0, 8))
    white = Image.new('RGBA', canvas.size, (255, 255, 255, 0))
    white.putalpha(border)
    result = Image.alpha_composite(Image.alpha_composite(shadow, white), canvas)
    bbox = result.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox()
    if bbox:
        cx, cy = (bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2
        half = max(bbox[2] - bbox[0], bbox[3] - bbox[1]) / 2 + 4
        result = result.crop((int(cx - half), int(cy - half), int(cx + half), int(cy + half)))
    result = result.resize((SIZE, SIZE), Image.LANCZOS)
    result.save(os.path.join(out, f), optimize=True)

# contact sheet for checking, kept next to the renders
files = sorted(x for x in os.listdir(out) if x.endswith('.png'))
cols = 8
sheet = Image.new('RGBA', (cols * SIZE, ((len(files) + cols - 1) // cols) * SIZE), (255, 246, 236, 255))
for i, f in enumerate(files):
    im = Image.open(os.path.join(out, f))
    sheet.alpha_composite(im, ((i % cols) * SIZE, (i // cols) * SIZE))
sheet.save(os.path.join(src, '_sheet.png'))
print(len(files), 'stickers')
