"""Packs the clouds of the leviathan's collar: 8 planes stacked, square-root encoded.  python3 collarpack.py collar.f32 out.webp
planes: light from right, left, top, bottom, behind, front (1.0 = 0.55 radiance per unit light), alpha, depth"""
import sys, numpy as np
from PIL import Image
b = np.fromfile(sys.argv[1], dtype=np.float32); W, H = np.frombuffer(b[:2].tobytes(), dtype=np.int32); P = b[2:].reshape(8, H, W)[:, ::-1]
A = P[6]; r = np.random.default_rng(1); out = []
for i, p in enumerate(P):
    if i < 6: p = np.sqrt(np.clip(p / np.maximum(A, 1e-3) / .55, 0, 1)) * (A > .002) + 0  # straight, not premultiplied: the edge keeps its light
    out.append((p * 255 + r.random(p.shape)).clip(0, 255).astype(np.uint8))
for i in range(6): # carry colour outwards so that filtering never pulls black into the rim
    q = out[i].astype(np.float32); m = (A > .02).astype(np.float32); a, w = q * m, m.copy()
    for k in (1, 2, 4, 8, 16):
        a = a + np.roll(a, k, 0) + np.roll(a, -k, 0) + np.roll(a, k, 1) + np.roll(a, -k, 1); w = w + np.roll(w, k, 0) + np.roll(w, -k, 0) + np.roll(w, k, 1) + np.roll(w, -k, 1)
    out[i] = np.where(m > 0, q, a / np.maximum(w, 1e-3)).clip(0, 255).astype(np.uint8)
Image.fromarray(np.concatenate(out, 0), 'L').save(sys.argv[2], quality=84, method=6); print(W, H, 'packed')
