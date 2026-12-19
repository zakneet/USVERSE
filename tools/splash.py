"""iPhone launch screens for the installed web app (apple-touch-startup-image).
python3 tools/splash.py  → public/splash/*.png, listed in scripts/web-postbuild.mjs"""
import math
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ICON = Image.open('public/icon-512.png').convert('RGBA')
FONT = 'node_modules/@expo-google-fonts/fraunces/600SemiBold/Fraunces_600SemiBold.ttf'
# (width, height) in device pixels: iPhone SE, 11/XR, X/11 Pro, 12/13/14, 13 mini, 14 Pro/15/16, Pro Max/Plus
SIZES = [(750, 1334), (828, 1792), (1125, 2436), (1170, 2532), (1080, 2340), (1179, 2556), (1284, 2778), (1290, 2796), (1206, 2622), (1320, 2868)]
TOP, MID, BOTTOM = (236, 228, 255), (252, 231, 240), (255, 222, 206)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def make(w, h):
    bg = Image.new('RGB', (1, 256))
    for y in range(256):
        t = y / 255
        bg.putpixel((0, y), lerp(TOP, MID, t * 2) if t < 0.5 else lerp(MID, BOTTOM, (t - 0.5) * 2))
    im = bg.resize((w, h)).convert('RGBA')
    glow = Image.new('L', (w, h), 0)
    r = int(w * 0.42)
    ImageDraw.Draw(glow).ellipse((w // 2 - r, int(h * 0.42) - r, w // 2 + r, int(h * 0.42) + r), fill=120)
    im.alpha_composite(Image.merge('RGBA', [Image.new('L', (w, h), 255)] * 3 + [glow.filter(ImageFilter.GaussianBlur(w // 8))]))
    s = int(w * 0.36)
    icon = ICON.resize((s, s), Image.LANCZOS)
    mask = Image.new('L', (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.23), fill=255)
    shadow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    x, y = (w - s) // 2, int(h * 0.42) - s // 2
    ImageDraw.Draw(shadow).rounded_rectangle((x, y + s // 14, x + s, y + s + s // 14), radius=int(s * 0.23), fill=(120, 50, 90, 70))
    im.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(s // 10)))
    im.paste(icon, (x, y), mask)
    d = ImageDraw.Draw(im)
    title = ImageFont.truetype(FONT, int(w * 0.085))
    ty = y + s + int(w * 0.09)
    d.text((w // 2, ty), 'USVERSE', font=title, fill=(69, 48, 79), anchor='mt')
    return im.convert('RGB')


for w, h in SIZES:
    make(w, h).save(f'public/splash/{w}x{h}.png', optimize=True)
    print(w, h)
