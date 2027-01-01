#!/usr/bin/env python3
"""Contact sheet: sheet.py out.png cols cellW a.png b.png ... ; 'file@x,y,w,h' crops first (pixels of the file)."""
import sys
from PIL import Image
out, cols, cw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); cells = []
for a in sys.argv[4:]:
    f, _, c = a.partition('@'); im = Image.open(f).convert('RGB')
    if c: x, y, w, h = map(int, c.split(',')); im = im.crop((x, y, x + w, y + h))
    cells.append(im.resize((cw, round(im.height * cw / im.width)), Image.LANCZOS if im.width > cw else Image.BICUBIC))
ch = max(c.height for c in cells); rows = -(-len(cells) // cols); s = Image.new('RGB', (cw * cols, ch * rows))
for i, c in enumerate(cells): s.paste(c, (i % cols * cw, i // cols * ch))
s.save(out); print(out, s.size)
