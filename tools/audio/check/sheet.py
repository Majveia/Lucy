"""Sheets drawn with PIL: loudness, spectrogram, voice and cues over time. Nobody here can hear; this is how the sound is looked at."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from dsp import SR, kweight, lufs, truepeak, bp, hp
from PIL import Image, ImageDraw, ImageFont
F = lambda s: ImageFont.load_default(s)
MAG = np.array([[0, 0, 4], [18, 13, 49], [51, 16, 104], [90, 22, 126], [129, 37, 129], [170, 51, 125], [211, 67, 110], [240, 96, 93], [252, 142, 100], [254, 188, 131], [254, 228, 176], [252, 253, 230]], float)
def read(d, n): return np.fromfile(f'{d}/{n}.f32', np.float32).reshape(-1, 2).astype(float)
def meta(d, n): return json.load(open(f'{d}/{n}.json'))
def run(x, win, hop=.05):
    """sliding loudness (LUFS, ungated), centred"""
    y = (kweight(x) ** 2).sum(1); c = np.r_[0, np.cumsum(y)]; h = int(hop * SR); w = int(win * SR); i = np.arange(0, len(y), h); a = np.clip(i - w // 2, 0, len(y)); b = np.clip(i + w // 2, 0, len(y)); return i / SR, -.691 + 10 * np.log10((c[b] - c[a]) / np.maximum(b - a, 1) + 1e-12)
def spec(x, W, H, lo=28, hi=16000, n=4096, rng=84, top=None):
    m = x.mean(1); hop = len(m) / W; w = np.hanning(n); P = np.pad(m, n // 2); f = np.fft.rfftfreq(n, 1 / SR); e = np.geomspace(lo, hi, H + 1); X = np.empty((H, W)); A = np.searchsorted(f, e[:-1]); Z = np.maximum(np.searchsorted(f, e[1:]), A + 1)
    for k in range(W): s = np.abs(np.fft.rfft(P[int(k * hop):int(k * hop) + n] * w)) / n * 4; X[:, k] = np.maximum.reduceat(np.r_[s, 0], A)
    low = e[:-1] < 400
    for j in np.where(low)[0]: pass
    D = 20 * np.log10(X + 1e-9) + 3 * np.log2(np.maximum(e[:-1], 30) / 1000)[:, None]; top = D.max() if top is None else top; v = np.clip((D - top + rng) / rng, 0, 1)[::-1]; q = v * (len(MAG) - 1); i = np.minimum(q.astype(int), len(MAG) - 2); r = (q - i)[..., None]; return Image.fromarray((MAG[i] * (1 - r) + MAG[i + 1] * r).astype(np.uint8)), top
def panel(im, x, box, t0=0, title='', marks=(), voice=None, top=None, lo=-60, labels=True, sh=.60):
    """one strip: spectrogram above, loudness below; marks = [(t, name, kind)]"""
    d = ImageDraw.Draw(im); X0, Y0, W, H = box; h1 = int(H * sh); h2 = H - h1 - 4; T = len(x) / SR; sx = lambda t: X0 + (t - t0) / T * W; s, top = spec(x, W, h1, top=top); im.paste(s, (X0, Y0))
    for f in (50, 100, 200, 440, 1000, 2000, 4000, 8000): y = Y0 + h1 - h1 * np.log(f / 28) / np.log(16000 / 28); d.line([(X0 - 4, y), (X0, y)], fill='#889'); d.text((X0 - 6, y), f'{f}' if f < 1000 else f'{f // 1000}k', fill='#99a', font=F(10), anchor='rm')
    y0 = Y0 + h1 + 4; sy = lambda L: y0 + h2 * (0 - np.clip(L, lo, 0)) / (0 - lo)
    for L in range(0, lo - 1, -10): d.line([(X0, sy(L)), (X0 + W, sy(L))], fill='#23232e'); d.text((X0 - 6, sy(L)), str(L), fill='#99a', font=F(10), anchor='rm')
    for k in range(int(np.ceil(t0)), int(t0 + T) + 1):
        if k % (5 if T > 30 else 1) == 0: d.line([(sx(k), y0 + h2), (sx(k), y0 + h2 + 4)], fill='#889'); d.text((sx(k), y0 + h2 + 5), str(k), fill='#99a', font=F(10), anchor='mt')
    if voice is not None:
        t, v = run(voice, .2); on = v > -46; a = None
        for i in range(len(on) + 1):
            if i < len(on) and on[i]: a = i if a is None else a
            elif a is not None: d.rectangle([sx(t[a] + t0), y0, sx(t[i - 1] + t0), y0 + h2], fill='#1d2b2b'); a = None
    t, L = run(x, .4); d.line([(sx(a + t0), sy(b)) for a, b in zip(t, L)], fill='#7fffd4', width=1); t, L = run(x, 3.); d.line([(sx(a + t0), sy(b)) for a, b in zip(t, L)], fill='#ffb347', width=2)
    if voice is not None: t, v = run(voice, .4); p = [(sx(a + t0), sy(b)) for a, b in zip(t, v)]; [d.line(p[i:i + 2], fill='#8fb7ff', width=1) for i in range(len(p) - 1) if v[i] > lo + 1]
    last = [-99.] * 4
    for t, n, k in sorted(marks):
        q = sx(t); c = {'cue': '#ffffff', 'say': '#8fb7ff', 'play': '#777788'}.get(k, '#fff'); d.line([(q, Y0), (q, y0 + h2)], fill=c, width=1)
        if labels: r = next((i for i in range(4) if q - last[i] > 5.6 * len(n) + 8), 3); last[r] = q + 0; d.text((q + 3, Y0 + 2 + 12 * r), n, fill=c, font=F(10), stroke_width=1, stroke_fill='#000')
    if title: d.text((X0, Y0 - 5), title, fill='#eee', font=F(13), anchor='lb')
    return top
def marks(m):
    o = []
    for s in m['meta'].get('names', []): t, n = s.split(' ', 1); o.append((float(t), n.replace('intro.', ''), 'say' if '_' in n else 'cue' if '.' in n else 'play'))
    return o
def phrases(voice, gap=.3, thr=-44):
    """[(start, end)] of spoken lines"""
    t, v = run(voice, .1, .02); on = v > thr; o = []
    for a, q in zip(t, on):
        if q: 
            if o and a - o[-1][1] < gap: o[-1][1] = a
            else: o.append([a, a])
    return [p for p in o if p[1] - p[0] > .15]
def ratio(voice, music, a, b, lo=1000, hi=4000):
    """voice over music, dB, in the band that carries the consonants, over the moments in which she speaks"""
    V = (bp(voice[int(a * SR):int(b * SR)], lo, hi, 4) ** 2).sum(1); M = (bp(music[int(a * SR):int(b * SR)], lo, hi, 4) ** 2).sum(1); n = 2400; k = len(V) // n; v = V[:k * n].reshape(k, n).mean(1); q = M[:k * n].reshape(k, n).mean(1); on = v > v.max() * 10 ** -2.5; return 10 * np.log10(v[on].mean() / (q[on].mean() + 1e-12) + 1e-12)
def film(d, n, voice, music, M=None):
    x = read(d, n); v = read(d, voice); u = read(d, music); T = (M or {}).get('end', 67.3); x = x[:int(T * SR)]; t, S = run(x, 3.); k = (t > 1.5) & (t < T - 1.5); S = S[k]; t = t[k]; q = S[S > -69]; r = dict(I=lufs(x), TP=truepeak(x), quiet=(S.min(), t[S.argmin()]), loud=(S.max(), t[S.argmax()]), LU=S.max() - S.min(), lines=[])
    for a, b in phrases(v[:int(T * SR)]): r['lines'].append((a, b, ratio(v, u, a, b)))
    return r
if __name__ == '__main__':
    a = sys.argv[1:]; out = a.pop(); W = 1180; n = len(a); im = Image.new('RGB', (1280, 40 + n * 420), '#0b0b12')
    for i, p in enumerate(a):
        d, s = os.path.split(p); x = read(d, s); v = read(d, s + '.voice') if os.path.exists(f'{d}/{s}.voice.f32') else None; panel(im, x, (60, 30 + i * 420, W, 370), title=f'{d.split("/")[-1]} {s}   I {lufs(x):.1f} LUFS  TP {truepeak(x):.1f} dBTP', marks=marks(meta(d, s)), voice=v)
    im.save(out)
