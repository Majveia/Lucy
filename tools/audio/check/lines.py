#!/usr/bin/env python3
"""lines.py : every narration take in the band that carries its consonants (1-4 kHz): mean, softest phrase, peak, loudness; then the table BAND for src/audio/index.ts."""
import subprocess, re
from sheet import *
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..'); vo = json.load(open(R + '/src/story/vo.json')); trim = {k: float(v) for k, v in re.findall(r'(\w+): (-?[\d.]+)', re.search(r'TRIM: Record<string, number> = \{(.*?)\}', open(R + '/src/audio/index.ts').read()).group(1))}; out = {}
for k in vo:
    f = R + ('/public/audio/vo_eye_2.mp3' if k == 'eye_2' else f'/public/vo/{k}.mp3'); x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], capture_output=True).stdout, np.float32).astype(float); x = x[int(.13 * SR):] if k == 'eye_2' else x; x = x * 10 ** (trim.get(k, 0) / 20); y = bp(x, 1000, 4000, 4); w = 2400; n = len(y) // w; e = (y[:n * w].reshape(n, w) ** 2).mean(1); a = (x[:n * w].reshape(n, w) ** 2).mean(1); on = a > a.max() * 10 ** -2.5; ph = []; i = 0
    while i < n:
        j = i + 1
        if on[i]:
            while j < n and on[j:j + 5].any(): j += 1
            ph.append(10 * np.log10(e[i:j][on[i:j]].mean() + 1e-12))
        i = j
    out[k] = (10 * np.log10(e[on].mean()), min(ph), 20 * np.log10(np.abs(x).max()), lufs(np.stack([x, x], 1) * .7071)); print(f'{k:10s} mean {out[k][0]:6.1f}  softest phrase {out[k][1]:6.1f}  peak {out[k][2]:5.1f}  {out[k][3]:5.1f} LUFS')
m_ = np.mean([v[0] for v in out.values()]); print('{ ' + ', '.join(f'{k}: {max(-9, round(v[1] - m_, 1)):g}' for k, v in out.items()) + ' }')
