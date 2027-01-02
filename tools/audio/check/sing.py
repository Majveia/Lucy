#!/usr/bin/env python3
"""The eighth note as he sings it: pitch, loudness and the words, for every way through the ending.
   node tools/audio/check/render.mjs coda sing_twice sing_nobody [--only music]; python3 tools/audio/check/sing.py [out.png]"""
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from dsp import lufs, kweight, SR
D = os.environ.get('LUCY_AUDIO_OUT', '/tmp/lucy-audio'); OUT = sys.argv[1] if len(sys.argv) > 1 else 'shots/audio/sing.png'
F = lambda s: ImageFont.load_default(s)
def read(n): return np.fromfile(f'{D}/{n}.f32', np.float32).reshape(-1, 2).astype(float), [(float(x.split(' ', 1)[0]), x.split(' ', 1)[1]) for x in json.load(open(f'{D}/{n}.json'))['meta']['names']]
def short(x, h=.02, w=.10):
    y = kweight(x); c = np.cumsum(np.r_[0, (y * y).sum(1)]); i = np.arange(0, len(x), int(h * SR)); a = np.clip(i - int(w * SR / 2), 0, len(x)); b = np.clip(i + int(w * SR / 2), 0, len(x)); return i / SR, -.691 + 10 * np.log10((c[b] - c[a]) / np.maximum(b - a, 1) + 1e-10)
def tone(x, f, t0, t1, n=2400):
    """level of one pitch (with its octave partials left out), dB, every 25 ms"""
    a, b = int(t0 * SR), int(t1 * SR); m = x[a:b].mean(1); k = np.arange(len(m)) / SR; z = m * np.exp(-2j * np.pi * f * k); w = np.hanning(n); w /= w.sum(); e = np.abs(np.convolve(z, w, 'same')) * 2; s = slice(0, None, 1200); return t0 + k[s], 20 * np.log10(e[s] + 1e-7)
def panel(d, im, y0, name, title, t0, t1, W=1240, H=250):
    x, ev = read(name); t1 = min(t1, len(x) / SR - .1); X = lambda t: 20 + (t - t0) / (t1 - t0) * (W - 40); hs = H - 90; m = x[int(t0 * SR):int(t1 * SR)].mean(1); n = 8192; fr = np.fft.rfftfreq(n, 1 / SR); cols = W - 40; L = np.zeros((hs, cols)); wn = np.hanning(n); mid = np.linspace(84, 57, hs); ff = 440 * 2 ** ((mid - 69) / 12)
    for c in range(cols):
        i = int((c + .5) / cols * len(m)) - n // 2; s = np.zeros(n); a, b = max(0, i), min(len(m), i + n)
        if b > a: s[a - i:b - i] = m[a:b]
        S = np.abs(np.fft.rfft(s * wn)) / n * 4; L[:, c] = np.interp(ff, fr, S)
    v = np.clip((20 * np.log10(L + 1e-7) + 78) / 46, 0, 1); rgb = np.stack([v ** .8 * 255, v ** 1.3 * 200, v ** 2.2 * 130], 2).astype(np.uint8); im.paste(Image.fromarray(rgb), (20, y0 + 18)); d.text((20, y0), title, fill='#e8d9b8', font=F(13))
    for p, c, q in ((69, '#7f9', 'A'), (71, '#fa4', 'B')): y = y0 + 18 + (84 - p) / 27 * hs; d.line([(20, y), (26, y)], fill=c, width=2); d.text((6, y), q, fill=c, font=F(12), anchor='lm')
    t, l = short(x); q = (t >= t0) & (t < t1); pts = [(X(a), y0 + 18 + hs + 6 + np.clip((-18 - b) / 42, 0, 1) * 56) for a, b in zip(t[q], l[q])]; d.line(pts, fill='#9cf', width=1)
    for a, s in ev:
        if not t0 <= a <= t1: continue
        col = {'end.sing': '#fa4', 'end.you': '#f55', 'end_3': '#fff', 'end.dawn': '#88f'}.get(s, '#665'); d.line([(X(a), y0 + 18), (X(a), y0 + H - 8)], fill=col, width=1 if col == '#665' else 2); d.text((X(a) + 3, y0 + H - 22 - (12 if s == 'end_3' else 0)), {'end_3': '"It was you"', 'end.you': 'strings', 'end.sing': ''}.get(s, s), fill=col, font=F(11))
    return x, ev
S = [('coda', 'he sings at once and holds it', 15.6, 36), ('sing_twice', 'he lets go twice, then holds it', 21.5, 45), ('sing_nobody', 'nobody is there: she hums it herself after thirty seconds', 21.5, 66), ('sing_taps', 'somebody only ever taps', 21.5, 42)]; S = [s for s in S if os.path.exists(f'{D}/{s[0]}.f32')]
im = Image.new('RGB', (1240, 260 * len(S)), '#0c0a08'); d = ImageDraw.Draw(im)
for i, (n, t, a, b) in enumerate(S):
    x, ev = panel(d, im, 260 * i, n, t, a, b); sing = [a for a, s in ev if s == 'end.sing']; you = [a for a, s in ev if s == 'end.you']; w = [a for a, s in ev if s == 'end_3']; print(f'{n}: waits at {sing[0]:.2f}, cues {[round(q, 2) for q in sing[1:]]}, strings {you}, words {w}')
    if not you: continue
    ta, la = tone(x, 440., sing[0] - 1.5, you[0] + 6); tb, lb = tone(x, 493.88, sing[0] - 1.5, you[0] + 6); at = lambda tt, ll, a, b: float(np.median(ll[(tt >= a) & (tt < b)])); ons = sing[1::2] if n != 'sing_nobody' else sing[1:2]
    for o in ons[:3]:
        off = min([q for q in sing + you if q > o]); 
        if off - o < .5: continue
        pk = lb[(tb > o) & (tb < off + .1)].max(); rise = tb[(tb > o) & (lb > pk - 6)][0] - o; fall = tb[(tb > off) & (lb < pk - 20)]; print(f'   his note at {o:.2f} for {off - o:.2f} s: half as loud as it gets after {rise:.2f} s, {at(tb, lb, o + .45, off) - at(ta, la, o + .45, off):.0f} dB over the A; after he lets go 20 dB down in {(fall[0] - off if len(fall) else 9):.2f} s')
    print(f'   while it waits: the A {at(ta, la, sing[0] + .2, sing[0] + 1):.0f} dB, the B {at(tb, lb, sing[0] + .2, sing[0] + 1):.0f} dB; last before he sings {at(ta, la, sing[1] - .5, sing[1]):.0f} dB'); ts, l = short(x, .02, .4); g = lambda a, b: l[(ts >= a) & (ts < b)]; print(f'   loudness: waiting {g(sing[0] + .5, sing[1]).mean():.1f}, his note {g(you[0] - 1.2, you[0]).mean():.1f}, strings until she speaks {g(you[0] + .2, w[0]).mean():.1f}, her words {g(w[0] + .1, w[0] + 1.).max():.1f}, two seconds later {g(w[0] + 2.4, w[0] + 4).max():.1f} LUFS')
im.save(OUT); print(OUT)
