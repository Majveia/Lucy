"""Packs the baked cloud panorama for the web and draws a quick preview.
   python3 pack.py clouds.f32 out_dir [--preview p.png]"""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
b = np.fromfile(src, dtype=np.float32); hd = np.frombuffer(b[:2].tobytes(), dtype=np.int32); W, H = int(hd[0]), int(hd[1])
P = b[2:].reshape(8, H, W)[:, ::-1]  # top row = high elevation
names = ['moon', 'alpha', 'sky', 'dawn', 'boltA', 'boltB', 'boltC', 'shaft']
for n, p in zip(names, P): print(f'{n:6s} mean {p.mean():.4f} p99 {np.percentile(p,99):.3f} max {p.max():.3f}')
# scale so that 1.0 in the texture means `scale` in radiance per unit light
scale = [1.6, 1.0, 0.75, 0.6, 0, 0, 0, 1.0]
enc = []
for i, p in enumerate(P):
    s = scale[i] or max(np.percentile(p[p > 0], 99.7) if (p > 0).any() else 1, 1e-6); q = np.sqrt(np.clip(p / s, 0, 1)); enc.append((q * 255 + np.random.default_rng(i).random(q.shape)).clip(0, 255).astype(np.uint8))
if out != '-':
    a = Image.fromarray(np.concatenate(enc[:4], 0), 'L'); a.save(out + '/clouds_a.webp', quality=88, method=6)
    lo = [np.asarray(Image.fromarray(e, 'L').resize((W // 2, H // 2), Image.BOX)) for e in enc[4:]]; Image.fromarray(np.concatenate(lo, 0), 'L').save(out + '/clouds_b.webp', quality=86, method=6)
if '--preview' in sys.argv:
    f = [(e / 255.0) ** 2 for e in enc]; moon = np.array([1.0, .93, .8]) * 1.5; el = np.linspace(45, -1.5, H)[:, None]; az = 2 * np.arctan(np.tan(((np.arange(W) + .5) / W - .5) * np.pi) / 2) * 57.3
    d = np.hypot(az[None] * np.cos(el / 57.3), el - 7); base = np.array([.012, .03, .075])[None, None] * np.exp(-np.abs(el) / 26)[..., None] + np.array([.30, .30, .34])[None, None] * (np.exp(-d / 9) * f[7])[..., None] + np.array([.03, .06, .12])[None, None] * (np.exp(-d / 34) * f[7])[..., None]
    disc = (d < 8.2)[..., None] * np.array([1.1, 1.0, .85]) * .9
    c = (base + disc) * (1 - f[1])[..., None] + f[0][..., None] * moon + f[2][..., None] * np.array([.02, .045, .11]) + (f[4] * .25 + f[5] * .1 + f[6] * .3)[..., None] * np.array([1, .62, .4])
    img = np.clip(c / (1 + c * .5), 0, 1) ** (1 / 2.2); Image.fromarray((img * 255).astype(np.uint8)).save(sys.argv[sys.argv.index('--preview') + 1])
