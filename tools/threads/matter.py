#!/usr/bin/env python3
"""Bakes the matter of doors and tunnel into public/threads/doors/ (own work only; needs numpy, scipy, Pillow).
matter.webp : 3 x 3 grey tiles of 512 px, each periodic, each with a wrapped border of 32 px (cell = 576 px), so that mips stay clean
  0 water (choppy sea, height)   1 foam lace   2 falling water   3 net of light   4 sand ripples (height)   5 stone (height)
  6 bark (height, fibres along y)   7 ice (facets and cracks)   8 leaf (veins; x = across from the midrib, y = along)
windows.webp: eight windows of the Nave (4 x 2, 384 x 816 each). The foam, the falls and the net come from the sea's own water.webp.
   python3 tools/threads/matter.py"""
import numpy as np, os
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'); OUT = os.path.join(R, 'public/threads/doors'); N = 512; rng = np.random.default_rng(7)
fy, fx = np.meshgrid(np.fft.fftfreq(N) * N, np.fft.fftfreq(N) * N, indexing='ij'); K = np.hypot(fx, fy); K[0, 0] = 1
Y, X = np.meshgrid(np.arange(N), np.arange(N), indexing='ij')
def norm(a, lo=0.5, hi=99.5): p, q = np.percentile(a, [lo, hi]); return np.clip((a - p) / (q - p), 0, 1)
def spec(beta, lo=1, hi=256, ax=1.0, ay=1.0):
    k = np.hypot(fx * ax, fy * ay); k[0, 0] = 1; w = np.fft.fft2(rng.standard_normal((N, N))); a = np.where((k >= lo) & (k <= hi), k ** (-beta / 2), 0); a[0, 0] = 0; h = np.fft.ifft2(w * a).real; return h / h.std()
def wrap(a, x, y, o=1): return map_coordinates(a, [y % N, x % N], order=o, mode='grid-wrap')
# 0 water: a sea of many small waves from one side, sharpened by its own motion
ang = np.arctan2(fy, fx); D = np.abs(np.cos(ang - 0.35)) ** 3 * 0.93 + 0.07; A = np.where((K > 2) & (K < 190), K ** -1.95 * np.exp(-(5.5 / K) ** 2) * np.sqrt(D), 0); W = np.fft.fft2(rng.standard_normal((N, N))) * A; h = np.fft.ifft2(W).real; s = h.std(); h /= s
dx = np.fft.ifft2(W * 1j * fx / K).real / s; dy = np.fft.ifft2(W * 1j * fy / K).real / s; lam = 4.4; x, y = X.astype(float), Y.astype(float)
for _ in range(12): x, y = X + lam * wrap(dx, x, y), Y + lam * wrap(dy, x, y)
water = norm(wrap(h, x, y), 0.1, 99.9)
sea = np.asarray(Image.open(os.path.join(R, 'public/sea/water.webp')).convert('L').resize((N, N * 4), Image.LANCZOS)) / 255.0; foam, _, net, fall = (sea[i * N:(i + 1) * N] for i in range(4))
# 4 sand: grains hop with the wind and roll downhill; the ripples grow by themselves
h = rng.random((N, N)) * 0.4
for i in range(420):
    q = 0.25 + 0.05 * rng.random((N, N)); L = np.clip(5.0 + 2.2 * h, 1, 30); to = X + L + 0.6 * rng.standard_normal((N, N)); t0 = np.floor(to).astype(int); f = to - t0; h -= q
    np.add.at(h, (Y, t0 % N), q * (1 - f)); np.add.at(h, (Y, (t0 + 1) % N), q * f)
    h += 0.42 * ((np.roll(h, 1, 0) + np.roll(h, -1, 0) + np.roll(h, 1, 1) + np.roll(h, -1, 1)) / 6 + (np.roll(np.roll(h, 1, 0), 1, 1) + np.roll(np.roll(h, 1, 0), -1, 1) + np.roll(np.roll(h, -1, 0), 1, 1) + np.roll(np.roll(h, -1, 0), -1, 1)) / 12 - h)
sand = norm(h - gaussian_filter(h, 40, mode='wrap'))
# 5 stone: beds, pits, chisel marks and a few cracks
def cells(n, jitter=None): p = rng.random((n, 2)) * N if jitter is None else jitter; t = cKDTree(p, boxsize=N); d, i = t.query(np.stack([(X + 0.01) % N, (Y + 0.01) % N], -1).reshape(-1, 2), k=2); return d[:, 0].reshape(N, N), d[:, 1].reshape(N, N), i[:, 0].reshape(N, N), p
base = spec(2.4, 2, 256); wx, wy = spec(2.6, 2, 24) * 9, spec(2.6, 2, 24) * 9
d0, d1, _, _ = cells(26); crack = np.exp(-(wrap(d1 - d0, X + wx, Y + wy) / 1.6) ** 2) * (spec(2.5, 2, 12) > 0.25); d0, _, _, _ = cells(2600); pit = np.clip(1 - d0 / 3.4, 0, 1) * (spec(2.2, 3, 40) > 0.5); chis = np.sin((X * 0.45 + Y + wx * 1.2) * 2 * np.pi * 26 / N) * np.clip(spec(2.6, 2, 14), 0, 1.2)
stone = norm(base * 0.55 + chis * 0.10 + spec(2.0, 2, 256, 0.35, 2.2) * 0.22 - pit * 0.9 - gaussian_filter(crack, 0.8, mode='wrap') * 1.9)
# 6 bark: long plaited fibres that part and meet
f = spec(2.3, 2, 200, 1.0, 9.0); g = spec(2.5, 2, 60, 1.0, 5.0); r1 = 1 - np.abs(wrap(f, X + g * 6, Y)); bark = norm(np.clip(r1, -1, 1) * 0.8 + 0.35 * spec(2.0, 8, 256, 1, 7) + 0.25 * g)
# 7 ice: planes that meet at edges, seams of frost, a few bubbles
d0, d1, idx, p = cells(70); nx, ny = rng.standard_normal((2, 70)) * 0.022; ddx = (X - p[idx, 0] + N / 2) % N - N / 2; ddy = (Y - p[idx, 1] + N / 2) % N - N / 2; pl = ddx * nx[idx] + ddy * ny[idx] + rng.random(70)[idx] * 0.4
e0, e1, _, _ = cells(420); seam = np.exp(-(d1 - d0) / 1.5) + 0.35 * np.exp(-(e1 - e0) / 1.0) * (spec(2.4, 2, 20) > 0.1); b0, _, _, _ = cells(900); bub = np.exp(-((b0 - 2.2) / 0.8) ** 2) * (spec(2.4, 2, 10) > 0.9)
ice = np.clip(0.42 + pl * 0.28 + spec(2.6, 2, 128) * 0.035 + seam * 0.42 + bub * 0.25, 0, 1)
# 8 leaf: one side of a blade, side veins that bend to the tip, a fine net between them
u, v = Y / N, X / N; w2 = spec(2.6, 2, 20) * 0.010; sv = (u * 16 - v ** 0.8 * 3.0 + w2 * 16); k1 = np.abs(sv - np.round(sv)) / 16; e0, e1, idx, _ = cells(2300); mesh = np.exp(-(e1 - e0) / 1.1)
leaf = np.clip(np.exp(-(k1 / 0.0036) ** 2) * (1 - v ** 3) + mesh * 0.34 + rng.random(2300)[idx] * 0.30 * (1 - mesh), 0, 1)
T = [water, foam, fall, net, sand, stone, bark, ice, leaf]; C = N + 64; atlas = np.zeros((C * 3, C * 3))
for i, t in enumerate(T): atlas[(i // 3) * C:(i // 3 + 1) * C, (i % 3) * C:(i % 3 + 1) * C] = np.pad(np.asarray(t, float), 32, mode='wrap' if i < 8 else 'edge')
im = Image.fromarray((atlas * 255 + rng.random(atlas.shape)).clip(0, 255).astype(np.uint8)); im.convert('RGB').save(os.path.join(OUT, 'matter.webp'), quality=86, method=6)
W8 = Image.new('RGB', (1536, 1632))
for i, k in enumerate([0, 1, 4, 5, 2, 3, 6, 8]): g = Image.open(os.path.join(R, f'public/nave/glass{k}.webp')).convert('RGB').crop((0, 0, 512, 1088)).resize((384, 816), Image.LANCZOS); W8.paste(g, ((i % 4) * 384, (i // 4) * 816))
W8.save(os.path.join(OUT, 'windows.webp'), quality=84, method=6)
for f in ('matter.webp', 'windows.webp'): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'kB')
