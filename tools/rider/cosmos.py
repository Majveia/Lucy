#!/usr/bin/env python3
"""cosmos.py in.raw size out.bin sheet.png [key]: grades the sky of tools/rider/cosmos.cpp, writes it as webp (sqrt of light / 2, a = stars behind) and draws views as they appear in the lining."""
import sys, numpy as np
from PIL import Image
raw, R, out, sheet = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]; key = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0
a = np.fromfile(raw, np.float32).reshape(R, R, 4); c = a[..., :3].copy(); T = np.clip(a[..., 3], 0, 1); l = c.max(-1)
def blur(x, r):  # three box filters, along both axes
    w = max(1, int(r * 0.95)); y = x.astype(np.float64)
    for ax in (0, 1):
        for _ in range(3): p = np.concatenate([np.repeat(np.take(y, [0], ax), w + 1, ax), y, np.repeat(np.take(y, [-1], ax), w, ax)], ax).cumsum(ax); n = y.shape[ax]; y = (np.take(p, range(2 * w + 1, 2 * w + 1 + n), ax) - np.take(p, range(0, n), ax)) / (2 * w + 1)
    return y.astype(np.float32)
# every part of the sky gets its own drawing: what is brighter than its neighbourhood is lifted, what is darker sinks, at two sizes
l = c.max(-1, keepdims=True) + 1e-4; c = c * np.clip(l / blur(l, R / 26), 0.12, 6) ** 0.85 * np.clip(l / blur(l, R / 150), 0.3, 3) ** 0.55; l = c.max(-1, keepdims=True); c *= key / np.percentile(l, 99.0); l = c.max(-1, keepdims=True)
# three values: ink, violet, fire. What is dim is indigo, never black: the lining must be known by its colour; what burns is rose and gold
g = 0.86 * l ** 1.9 / (0.19 + l ** 0.9); h = c / (l + 1e-6); m = h.mean(-1, keepdims=True); h = np.maximum(0, m + (h - m) * 1.25); h /= h.max(-1, keepdims=True); k = np.clip(g / 0.16, 0, 1); k = k * k * (3 - 2 * k); ink = np.array([0.20, 0.17, 1.0]); c = g * (ink * (1 - k) + h * k) * np.array([0.70, 0.96, 1.0]) + np.array([0.0058, 0.0034, 0.0240]) * (0.34 + 1.2 * np.clip(blur(l, R / 40), 0, 1)); l = c.max(-1, keepdims=True); c = c / (1 + 0.20 * l)
e = np.sqrt(np.clip(c / 2, 0, 1)); im = np.dstack([e, T ** 0.5]); rng = np.random.default_rng(1); q = np.clip(im * 255 + rng.random(im.shape) - 0.0, 0, 255).astype(np.uint8)
Image.fromarray(q, 'RGBA').save(out, 'WEBP', quality=88, alpha_quality=80, method=6, exact=True); import os; print('bytes', os.path.getsize(out), 'mean', c.mean((0, 1)).round(4), 'p50', np.percentile(c.max(-1), 50).round(4), 'p99', np.percentile(c.max(-1), 99).round(3))
B = 12; d8 = np.asarray(Image.open(out).convert('RGBA')).astype(np.float32) / 255
def look(d):
    d = d / np.abs(d).sum(-1, keepdims=True); x, y, z = d[..., 0], d[..., 1], d[..., 2]; u = np.where(z >= 0, x, (1 - np.abs(y)) * np.where(x >= 0, 1, -1)); v = np.where(z >= 0, y, (1 - np.abs(x)) * np.where(y >= 0, 1, -1)); X = (u * .5 + .5) * (R - 2 * B) + B - .5; Y = (v * .5 + .5) * (R - 2 * B) + B - .5; i, j = np.clip(X.astype(int), 0, R - 2), np.clip(Y.astype(int), 0, R - 2); fx, fy = (X - i)[..., None], (Y - j)[..., None]; s = d8[j, i] * (1 - fx) * (1 - fy) + d8[j, i + 1] * fx * (1 - fy) + d8[j + 1, i] * (1 - fx) * fy + d8[j + 1, i + 1] * fx * fy; return s
W, H, cols, rows = 480, 270, 4, 4; S = Image.new('RGB', (W * cols, H * rows)); st = np.random.default_rng(5)
for k in range(cols * rows):
    yaw = k * 2 * np.pi / 8 + (0 if k < 8 else 0.4); pit = [0.12, -0.12, 0.6, -0.6][(k // 4) % 4] if k >= 8 else 0.0; f = np.array([np.sin(yaw) * np.cos(pit), np.sin(pit), -np.cos(yaw) * np.cos(pit)]); r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f); t = np.tan(np.radians(50) / 2); y, x = np.mgrid[0:H, 0:W]; px = (x + .5 - W / 2) / (H / 2) * t; py = -(y + .5 - H / 2) / (H / 2) * t; d = f + px[..., None] * r + py[..., None] * u; d /= np.linalg.norm(d, axis=-1, keepdims=True); s = look(d); c = s[..., :3] ** 2 * 2; T = s[..., 3] ** 2
    for n, b in ((260, .35), (50, 1.2), (7, 5)):
        for _ in range(n): sx, sy = st.random() * W, st.random() * H; ix, iy = int(sx), int(sy); hue = st.random(); col = np.array([.66, .78, 1.]) * (1 - hue) + np.array([1., .82, .58]) * hue; g = np.exp(-((np.arange(max(0, iy - 3), min(H, iy + 4))[:, None] - sy) ** 2 + (np.arange(max(0, ix - 3), min(W, ix + 4))[None] - sx) ** 2) / .7); c[max(0, iy - 3):iy + 4, max(0, ix - 3):ix + 4] += g[..., None] * col * b * st.random() * T[iy, ix]
    v = 1 - np.exp(-c * 1.9); S.paste(Image.fromarray((np.clip(v, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)), ((k % cols) * W, (k // cols) * H))
S.save(sheet)
