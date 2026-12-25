#!/usr/bin/env python3
"""Which side was new? python3 tools/check/reveal.py <verdict.md> <pair prefix> name:pick name:pick ...  Replaces RESULT_LINE in the verdict."""
import subprocess, sys, os
root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); f, pre = sys.argv[1:3]; won, lost = [], []
for a in sys.argv[3:]:
    n, p = a.rsplit(':', 1); o = subprocess.run(['node', 'tools/ab.mjs', 'reveal', pre + n], capture_output=True, text=True, cwd=root).stdout
    (won if o.split('new:')[1].strip()[0] == p else lost).append(n)
t = len(won) + len(lost); s = open(f).read()
s = s.replace('RESULT_LINE', f"Result of the blind test: the new version was preferred in {len(won)} of {t} pairs" + (f" (the older one: {', '.join(lost)})." if lost else '.')); open(f, 'w').write(s); print(f'{len(won)} of {t}', 'lost:', lost)
