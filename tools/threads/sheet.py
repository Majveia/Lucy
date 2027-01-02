# contact sheet of captures: sheet.py out.png columns cell-width file[@x,y,w,h] ...
import sys
from PIL import Image, ImageDraw
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); ims = []
for f in sys.argv[4:]:
    f, _, c = f.partition('@'); a = Image.open(f).convert('RGB')
    if c: x, y, cw, ch = (int(v) for v in c.split(',')); a = a.crop((x, y, x + cw, y + ch))
    ims.append((f, a.resize((w, round(a.size[1] * w / a.size[0])), Image.LANCZOS)))
rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]; hs = [max(a.size[1] for _, a in r) for r in rows]
s = Image.new('RGB', (w * cols, sum(hs))); y = 0
for r, h in zip(rows, hs):
    for i, (f, a) in enumerate(r): ImageDraw.Draw(a).text((5, 4), f.split('/')[-1], fill=(255, 255, 0)); s.paste(a, (i * w, y))
    y += h
s.save(out)
