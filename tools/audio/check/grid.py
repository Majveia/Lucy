#!/usr/bin/env python3
"""grid.py <dir> : where the solo renders hit, in ms from the written grid (scenes solo_*), from the transport's own zero."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..')); from dsp import SR
from measure import read
from scipy.signal import butter, sosfilt
B = 60 / 112; d = sys.argv[1]
def onsets(x, z, step, hp):
    """for every slot of the grid: is there an attack within 45 ms, and when does it reach half of its rise? (energy above hp, 1 ms steps)"""
    m = sosfilt(butter(2, hp, 'high', fs=SR, output='sos'), x.mean(1)); n = 48; e = np.sqrt(np.add.reduceat(m ** 2, np.arange(0, len(m) - n, n)) / n); ref = np.percentile(e, 99.5); out = []
    for k in range(int(np.ceil((1.5 - z) / step)), int((len(x) / SR - .5 - z) / step)):
        t = z + k * step; i = int(round(t * 1000)); w = e[i - 30:i + 60]; pre = e[i - 40:i - 22].max(); j = int(w.argmax())
        if w[j] < .12 * ref or w[j] < 3 * pre: continue
        h = pre + .5 * (w[j] - pre); q = next(q for q in range(j + 1) if w[q] >= h); f = (h - w[q - 1]) / max(w[q] - w[q - 1], 1e-9) if q else 0; out.append((k, (q - 31 + f) + (i - t * 1000)))
    return out
for n, div, hp in (('solo_kick', 4, 1200), ('solo_clap', 4, 900), ('solo_keb', 3, 500), ('solo_kora', 4, 900), ('solo_riff', 4, 900)):
    if not os.path.exists(f'{d}/{n}.f32'): continue
    x = read(d, n); z = json.load(open(f'{d}/{n}.json'))['meta']['t0'][-1][1]; o = onsets(x, z, B / div, hp); k = np.array([a for a, _ in o]); e = np.array([b for _, b in o]); on = e[k % (4 if div == 4 else 3) == 0]; off = e[k % 2 == 1] if div == 4 else e[k % 3 != 0]
    print(f'{n:10s} {len(o):3d} hits   on the beat {np.mean(on) if len(on) else np.nan:+5.1f} ms sd {np.std(on) if len(on) else np.nan:3.1f}   {"swung sixteenths" if div == 4 else "inner triplets"} {np.mean(off) if len(off) else np.nan:+5.1f} ms sd {np.std(off) if len(off) else np.nan:3.1f}')
