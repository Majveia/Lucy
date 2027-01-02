"""Tileable textures of the sea, all computed here, nothing downloaded.  python3 atlas.py out_dir [preview.png] [hide|water]
hide.webp  (4 planes, stacked): 0 mottling (threshold field with ragged edges)  1 scars (rings, rakes, scratches)  2 relief (wrinkles, pores)  3 colonies (barnacles, height)
water.webp (4 planes): 0 lace of foam (threshold field)  1 bubbles and droplets  2 caustic net (photons through a real wave field)  3 strands (falling water, stretched along v)"""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, map_coordinates
N = 1024; rg = np.random.default_rng(7); yy, xx = np.mgrid[0:N, 0:N]; P = np.stack([xx, yy], -1).reshape(-1, 2) / N
def rank(a): o = np.argsort(a, None); r = np.empty(a.size); r[o] = np.linspace(0, 1, a.size); return r.reshape(a.shape)
def spec(beta, lo=1, hi=512, seed=0, ani=(1, 1), ang=0):
    r = np.random.default_rng(seed); f = np.fft.fftfreq(N) * N; fx, fy = np.meshgrid(f, f); c, s = np.cos(ang), np.sin(ang); u, v = (fx * c + fy * s) * ani[0], (-fx * s + fy * c) * ani[1]; k = np.hypot(u, v); a = np.where((k >= lo) & (k <= hi), np.maximum(k, 1e-6) ** (-beta), 0); z = np.fft.ifft2(a * np.exp(2j * np.pi * r.random((N, N)))).real; return z / z.std()
def vor(n, seed, jit=None, warp=0, wseed=1, sy=1):
    r = np.random.default_rng(seed); p = r.random((n, 2)); q = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); x = P.copy()
    if warp: x[:, 0] += warp * spec(1.9, 2, 40, wseed).ravel(); x[:, 1] += warp * spec(1.9, 2, 40, wseed + 1).ravel()
    x = x % 1; d, i = cKDTree(q * [1, sy]).query(x * [1, sy], k=3); return d.reshape(N, N, 3), (i % n).reshape(N, N, 3)
def wrapdraw(fn, blur=0):
    M = 2; im = Image.new('L', (N * M, N * M), 0); d = ImageDraw.Draw(im); fn(d, M); a = np.asarray(im, np.float32) / 255; a = a.reshape(N, M, N, M).mean((1, 3)); return gaussian_filter(a, blur, mode='wrap') if blur else a
def lines(d, M, pts, w, v, taper=.6):
    n = len(pts) - 1
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            for k in range(n): f = np.sin(np.pi * (k + .5) / n) ** taper; d.line([((x + ox) * N * M, (y + oy) * N * M) for x, y in pts[k:k + 2]], fill=int(v * f * 255), width=max(1, int(round(w * M * (.45 + .55 * f)))))
# ---------------------------------------------------------------- hide
mot = rank(spec(1.55, 2, 512, 3) + .55 * np.abs(spec(1.4, 4, 512, 5)) - .35 * vor(260, 9, warp=.012)[0][..., 0] * 40)
def scars(d, M):
    r = np.random.default_rng(21)
    for _ in range(46): # crescents left by barnacles and bites, never a closed ring
        x, y, R, v = r.random(), r.random(), 2.5 + 8 * r.random() ** 2.0, .20 + .40 * r.random(); a0, sp = r.random() * 6.28, 1.1 + 1.9 * r.random(); e, wb = .55 + .5 * r.random(), .12 + .2 * r.random(); lines(d, M, [(x + R / N * (1 + wb * np.sin(t * 7 + a0)) * np.cos(a0 + sp * t), y + R / N * e * (1 + wb * np.cos(t * 5 + a0)) * np.sin(a0 + sp * t)) for t in np.linspace(0, 1, 22)], .9 + R * .10, v)
    for _ in range(26): # rakes: parallel teeth
        x, y, a, L, sp, cv, v, n = r.random(), r.random(), r.random() * 6.28, 30 + 120 * r.random(), 3 + 4.5 * r.random(), (r.random() - .5) * 1.1, .4 + .5 * r.random(), r.integers(3, 7)
        for k in range(n):
            s0, s1 = r.random() * .18, 1 - r.random() * .25; pts = []
            for t in np.linspace(s0, s1, 22): b = a + cv * (t - .5); u = (t - .5) * L; o = (k - n / 2) * sp * (1 + .10 * np.sin(t * 5 + k)); pts.append((x + (np.cos(b) * u - np.sin(b) * o) / N, y + (np.sin(b) * u + np.cos(b) * o) / N))
            lines(d, M, pts, .7 + .9 * r.random(), v * (.6 + .4 * r.random()))
    for _ in range(120): # single scratches
        x, y, a, v = r.random(), r.random(), r.random() * 6.28, .18 + .45 * r.random(); pts = [(x, y)]
        for _k in range(r.integers(8, 46)): a += (r.random() - .5) * .22; x += np.cos(a) * 4.5 / N; y += np.sin(a) * 4.5 / N; pts.append((x, y))
        lines(d, M, pts, .6 + .7 * r.random() ** 2, v)
sc = wrapdraw(scars); bites = wrapdraw(lambda d, M: [d.ellipse([((x + ox) * N - a) * M, ((y + oy) * N - b) * M, ((x + ox) * N + a) * M, ((y + oy) * N + b) * M], fill=int(v * 255)) for x, y, a, b, v in rg.random((34, 5)) * [1, 1, 7, 9, .5] + [0, 0, 2, 2, .2] for ox in (-1, 0, 1) for oy in (-1, 0, 1)], 1.6); sc = np.clip(np.maximum(sc * (.55 + .45 * rank(spec(1.2, 6, 300, 31))), bites * .55), 0, 1)
wr = spec(1.35, 5, 420, 41, (1, .34), .25) * .6 + spec(1.3, 5, 420, 43, (1, .30), -.55) * .6; d3, _ = vor(5200, 45, warp=.004); pores = 1 - np.clip(d3[..., 0] * 150, 0, 1); rel = wr / 3.2 + .35 * spec(1.5, 3, 512, 47) / 2 - .40 * pores - .5 * sc; rel = np.clip(.5 + rel * .22, 0, 1)
def barn(n, seed, k):
    """height of n barnacles, evenly spread: a ribbed slope, a rim, a dark mouth"""
    r = np.random.default_rng(seed); p = r.random((n, 2)); ring = [(i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)]
    for it in range(4):
        q = np.concatenate([p + o for o in ring]); t = cKDTree(q); d, i = t.query(P)
        if it < 3: of = P - q[i]; c = np.bincount(i % n, minlength=n); p = (p + .9 * np.stack([np.bincount(i % n, of[:, a], n) for a in (0, 1)], 1) / np.maximum(c, 1)[:, None]) % 1
    nn = t.query(p, k=2)[0][:, 1]; of = P - q[i]; i = i % n; h = r.random((n, 4)); R = nn * k * (.62 + .42 * h[:, 0]); a = np.arctan2(of[:, 1], of[:, 0]); e = 1 + .16 * np.cos(2 * a + h[i, 1] * 6.28); x = d / R[i] * e; rib = .5 + .5 * np.cos(a * (7 + np.floor(h[i, 2] * 5)) + h[i, 3] * 6.28); slope = np.clip((1 - x) / .52, 0, 1) ** .75 * (.74 + .26 * rib); mouth = np.clip((x - .20) / .24, 0, 1) ** 1.6; g = (p * N).astype(int) % N; return (np.where(x > .48, slope, np.minimum(slope, mouth)) * (.70 + .30 * h[i, 0])).reshape(N, N), h[i, 3].reshape(N, N), clump[g[:, 1], g[:, 0]][i].reshape(N, N)
clump = rank(spec(1.7, 2, 60, 53)); (b1, r1, c1), (b2, r2, c2) = barn(620, 51, .56), barn(3000, 52, .54); b1 *= r1 < np.clip((c1 - .56) * 3.6, 0, 1); b2 *= (r2 < np.clip((c2 - .50) * 3.2, 0, .92)) * (gaussian_filter((b1 > 0).astype(float), 2.0, mode='wrap') < .12); col = gaussian_filter(np.maximum(b1, b2 * .80), .55, mode='wrap')
# ---------------------------------------------------------------- water
w1, w2, w3 = [vor(n, s, warp=wa, wseed=s + 1)[0] for n, s, wa in ((70, 61, .030), (420, 65, .014), (2600, 69, .006))]; e = lambda w, k: np.exp(-((w[..., 1] - w[..., 0]) * k)); patch = rank(spec(1.8, 1, 64, 71)); lace = np.clip(.95 * e(w1, 42) * (.55 + .45 * patch) + .72 * e(w2, 78) * (.35 + .65 * patch) + .42 * e(w3, 150) * patch + .10 * spec(1.1, 20, 512, 73) / 2, 0, 1.4); lace = rank(lace) ** 1.15
bub = np.zeros((N, N))
for n, s, k, v in ((9000, 81, 1.9, .55), (2400, 82, 1.6, .8), (500, 83, 1.35, 1.0)):
    d, i = vor(n, s); r = np.random.default_rng(s).random(n)[i[..., 0]]; R = .30 / np.sqrt(n) * (.45 + .9 * r); q = d[..., 0] / R; bub = np.maximum(bub, v * np.clip((1 - q) * 6, 0, 1) * (.35 + .65 * np.exp(-((q - .82) / .16) ** 2)) * (r > .35))
H = np.zeros((N, N)); gx = np.zeros((N, N)); gy = np.zeros((N, N)); r = np.random.default_rng(91)
for _ in range(64):
    k = np.exp(r.uniform(np.log(2.2), np.log(17))); a = r.normal(0, 1.0); ix, iy = int(round(k * np.cos(a))), int(round(k * np.sin(a)));
    if ix == 0 and iy == 0: continue
    kk = np.hypot(ix, iy); A = .0058 / kk ** 1.45; ph = 2 * np.pi * (ix * xx / N + iy * yy / N) + r.random() * 6.28; g = -A * 2 * np.pi * np.sin(ph); gx += g * ix; gy += g * iy
ca = np.zeros((N, N)); depth = .62; r = np.random.default_rng(92)
for _ in range(18):
    px, py = r.random((2, 1400000)); c = [py * N, px * N]; sx = map_coordinates(gx, c, order=1, mode='wrap'); sy = map_coordinates(gy, c, order=1, mode='wrap'); X = ((px - sx * depth * .25) % 1 * N).astype(int) % N; Y = ((py - sy * depth * .25) % 1 * N).astype(int) % N; ca += np.bincount(Y * N + X, minlength=N * N).reshape(N, N)
ca /= ca.mean(); ca = gaussian_filter(ca, .8, mode='wrap'); ca = np.clip(ca / np.percentile(ca, 99.7), 0, 1) ** .62
s1, s2, s3 = [vor(n, s, warp=wa, wseed=s + 1, sy=.13)[0] for n, s, wa in ((46, 101, .016), (330, 105, .008), (2100, 109, .004))]; st = .9 * e(s1, 40) + .75 * e(s2, 90) + .45 * e(s3, 190) + .22 * spec(1.3, 2, 400, 111, (1, 6.5)); st = rank(st)
enc = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); out = sys.argv[1]
for name, pl in (('hide', (mot, sc, rel, col)), ('water', (lace, bub, ca, st))):
    if len(sys.argv) > 3 and sys.argv[3] != name: continue
    Image.fromarray(np.concatenate([enc(p) for p in pl], 0), 'L').save(f'{out}/{name}.webp', quality=82, method=6)
if len(sys.argv) > 2: Image.fromarray(np.concatenate([np.concatenate([enc(p) for p in q], 1) for q in ((mot, sc, rel, col), (lace, bub, ca, st))], 0)).resize((1840, 920), Image.LANCZOS).save(sys.argv[2])
