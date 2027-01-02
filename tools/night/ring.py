#!/usr/bin/env python3
"""The proof: draw the one circle of the film (docs/notes/night.md, 1) as a thin ring over every picture of a contact sheet.
   ring.py sheet.png out.png --size 1280x720 --cols 3 [--wide out.png width]   (the sheet as tools/night/film.mjs writes it: gaps of 4 px)"""
import sys
from PIL import Image, ImageDraw
a = sys.argv; im = Image.open(a[1]).convert('RGB'); W, H = (int(v) for v in a[a.index('--size') + 1].split('x')); cols = int(a[a.index('--cols') + 1]) if '--cols' in a else 3
d = ImageDraw.Draw(im); rows = (im.height + 4) // (H + 4); r = min(0.583 * H, 0.8 * W) / 2
for i in range(rows):
    for j in range(cols):
        x, y = j * (W + 4) + 0.5 * W, i * (H + 4) + 0.486 * H
        if x < im.width: d.ellipse((x - r, y - r, x + r, y + r), outline=(0, 255, 200), width=max(1, H // 540)); d.line((x - 4, y, x + 4, y), fill=(0, 255, 200)); d.line((x, y - 4, x, y + 4), fill=(0, 255, 200))
im.save(a[2])
if '--wide' in a: k = a.index('--wide'); w = int(a[k + 2]); im.resize((w, im.height * w // im.width), Image.LANCZOS).save(a[k + 1])
