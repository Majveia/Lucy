#!/usr/bin/env python3
"""Second look at the narration: eye_2 has a plosive hit on its first consonant that hid a very quiet line.
Reads public/vo/eye_2.mp3, tames the hit, lifts the words to the level of the others, writes public/audio/vo_eye_2.mp3 (with the usual marker head)."""
import os, subprocess
import numpy as np
from scipy.signal import butter, sosfiltfilt
from dsp import SR, encode, lufs, truepeak
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
def read(p): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
def env(x, ms): n = max(1, int(ms * SR / 1000)); return np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same') + 1e-12)
x = read(f'{ROOT}/public/vo/eye_2.mp3'); e = env(x, 4); body = np.percentile(e[int(.1 * SR):], 88)
g = np.minimum(1, (body * 1.05 / e) ** .9); n = int(.0035 * SR); g = np.minimum.reduce([np.roll(g, k) for k in range(-n, n + 1, 8)]); g = np.convolve(g, np.hanning(2 * n) / np.hanning(2 * n).sum(), 'same'); y = sosfiltfilt(butter(2, 85, 'high', fs=SR, output='sos'), x * g)
s = env(y, 60); q = np.percentile(s, 80); y *= np.clip((q / np.maximum(s, q * .18)) ** .35, .8, 1.7); L = lambda v: lufs(v[:, None])
for _ in range(4): y *= 10 ** ((-21.5 - L(y)) / 20); y = np.tanh(y / .62) * .62   # soft knee: the crest of a whisper, not of a click
y[:96] *= np.linspace(0, 1, 96); y[-960:] *= np.linspace(1, 0, 960)
print('eye_2: hit tamed by %.1f dB, now %.1f LUFS (was %.1f), peak %.1f dBTP (was %.1f)' % (-20 * np.log10(g.min()), L(y), L(x), truepeak(y[:, None]), truepeak(x[:, None])))
print('bytes', encode(f'{ROOT}/public/audio/vo_eye_2.mp3', y, 96))
