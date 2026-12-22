#!/usr/bin/env python3
"""measure.py <dir> <scene> ... [--png out.png] : loudness, true peak, crest, tilt, stereo, clicks of rendered scenes; one sheet of spectrograms."""
import sys, os, json, numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from dsp import SR, lufs, truepeak
from scipy.signal import butter, sosfilt, sosfiltfilt, get_window
def read(d, n): return np.fromfile(f'{d}/{n}.f32', np.float32).reshape(-1, 2).astype(float)
def bands(x):
    """third-octave-ish levels in dB relative to 100 Hz..: returns centre freqs, levels"""
    n = 16384; w = np.hanning(n); m = x.mean(1); P = np.zeros(n // 2 + 1); c = 0
    for i in range(0, len(m) - n, n // 2): P += np.abs(np.fft.rfft(m[i:i + n] * w)) ** 2; c += 1
    f = np.fft.rfftfreq(n, 1 / SR); C = 31.25 * 2 ** (np.arange(0, 28) / 3); L = np.array([10 * np.log10(P[(f >= a * 2 ** (-1 / 6)) & (f < a * 2 ** (1 / 6))].mean() / max(c, 1) + 1e-20) for a in C]); return C, L
def tilt(x):
    C, L = bands(x); k = (C > 60) & (C < 9000); s, b = np.polyfit(np.log2(C[k]), L[k], 1); ref = L[k].mean() - 4.5 * (np.log2(C) - np.log2(C[k]).mean()); return s, C, L - ref
def clicks(x, thr=9.):
    """a click is a sudden burst above 9 kHz, one sample wide, that nothing around it explains"""
    m = x[:, 0] + x[:, 1]; d = np.abs(np.diff(m, 3)); n = 480; k = len(d) // n; q = d[:k * n].reshape(k, n); pk = q.max(1); med = np.median(q, 1) + 1e-6; e = np.convolve(np.sqrt((q ** 2).mean(1)), np.ones(5) / 5, 'same') + 1e-6; r = pk / np.maximum(e, 2e-5); i = np.where((r > thr) & (pk > .02))[0]; return [(round(j * n / SR, 2), round(float(r[j]), 1)) for j in i]
def report(d, n, x):
    st = lufs(x, gate=False); w = np.array([np.mean(st[i:i + 30]) for i in range(0, max(1, len(st) - 30), 10)]); I = lufs(x); tp = truepeak(x); rms = 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12); s, C, D = tilt(x)
    lo = sosfiltfilt(butter(4, 150, 'low', fs=SR, output='sos'), x, axis=0); cc = lambda y: float((y[:, 0] * y[:, 1]).sum() / np.sqrt((y[:, 0] ** 2).sum() * (y[:, 1] ** 2).sum() + 1e-20)); mono = np.stack([x.mean(1)] * 2, 1); ml = lufs(mono) - I
    g = lambda a, b: D[(C >= a) & (C < b)].mean(); ck = clicks(x)
    print(f'{n:14s} I {I:6.1f}  S {np.percentile(w,10):6.1f}..{w.max():5.1f}  TP {tp:5.1f}  crest {tp-rms:4.1f}  tilt {s:5.1f} dB/oct  dev sub {g(28,60):+5.1f} bass {g(60,150):+5.1f} lm {g(150,500):+5.1f} mid {g(500,2000):+5.1f} pres {g(2000,6000):+5.1f} air {g(6000,14000):+5.1f}  corr {cc(x):4.2f}/{cc(lo):4.2f} mono {ml:+4.1f}  clicks {len(ck)} {ck[:4]}'); return st
def spec(ax, x, t0=0):
    import matplotlib.pyplot as plt; n = 4096; h = max(256, len(x) // 1400); m = x.mean(1); w = np.hanning(n); X = np.array([np.abs(np.fft.rfft(m[i:i + n] * w)) for i in range(0, len(m) - n, h)]).T; f = np.fft.rfftfreq(n, 1 / SR); e = np.geomspace(28, 16000, 260); Y = np.array([X[max(1, int(a / (SR / n))):max(2, int(np.ceil(b / (SR / n))) + 1)].max(0) for a, b in zip(e[:-1], e[1:])]); Z = 20 * np.log10(Y + 1e-9); ax.imshow(Z, origin='lower', aspect='auto', cmap='magma', vmin=Z.max() - 78, vmax=Z.max() - 2, extent=[t0, t0 + len(x) / SR, 0, len(e) - 1]); T = [30, 60, 120, 250, 500, 1000, 2000, 4000, 8000]; ax.set_yticks([np.interp(np.log(q), np.log(e), np.arange(len(e))) for q in T]); ax.set_yticklabels(T, fontsize=6); ax.tick_params(axis='x', labelsize=6)
if __name__ == '__main__':
    a = sys.argv[1:]; png = a[a.index('--png') + 1] if '--png' in a else None; a = [q for q in a if q not in ('--png', png)]; d = a[0]; N = a[1:] or sorted(f[:-4] for f in os.listdir(d) if f.endswith('.f32')); S = {n: report(d, n, read(d, n)) for n in N}
    if png:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; k = len(N); c = 1 if k < 4 else 2; r = (k + c - 1) // c; fig, A = plt.subplots(r, c, figsize=(16, 2.9 * r + .4), squeeze=False)
        for ax, n in zip(A.T.ravel(), N): x = read(d, n); spec(ax, x); ax.set_title(n, fontsize=8, loc='left', pad=2); b = ax.twinx(); st = S[n]; b.plot(np.arange(len(st)) * .1 + .2, np.maximum(st, -60), color='#7fffd4', lw=.8); b.set_ylim(-60, 0); b.tick_params(labelsize=6)
        plt.tight_layout(); plt.savefig(png, dpi=88)
