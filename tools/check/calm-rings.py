#!/usr/bin/env python3
"""Endless css animations run on their own while the picture is being computed; with glowing shadows every step is painted anew, and on a busy machine the
frames pile up (10 MB per second, measured 1 January 2027). So endless things move in ticks. python3 tools/check/calm-rings.py <dir with src/ui/ui.css and index.html>"""
import re, sys
d = sys.argv[1]; n = 0
for f in ('src/ui/ui.css', 'index.html'):
    s = open(f'{d}/{f}').read()
    def tick(m):
        global n; a = m[0]; t = float(re.search(r'([\d.]+)s', a)[1]); n += 1
        return 'animation:' + re.sub(r'\b(linear|ease-in-out|ease-out|ease-in|ease|cubic-bezier\([^)]*\))', f'steps({max(8, round(t * 8))})', a[len('animation:'):], count=1)
    s = re.sub(r'animation:(?![^;}]*steps)[^;}]*\binfinite\b[^;}]*', tick, s); open(f'{d}/{f}', 'w').write(s)
print(n, 'endless animations now move in ticks')
