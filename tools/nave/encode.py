#!/usr/bin/env python3
"""Turns the solver's PPMs into what ships: public/nave/lm*.webp, ld*.webp, mask.webp, light.json, probes.bin"""
import json, os, sys, numpy as np
from PIL import Image
from scipy import ndimage as ndi
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); O = R + '/public/nave/'; D = sys.argv[1] if len(sys.argv) > 1 else os.environ.get('NAVE_TMP', '/tmp/nave-gen'); Q = int(sys.argv[2]) if len(sys.argv) > 2 else 84; tot = 0
def rd(n): return np.asarray(Image.open(f'{D}/{n}.ppm'))
used = np.zeros(rd('lm0').shape[:2], bool)
for i in range(5): used |= rd(f'lm{i}').max(-1) > 1
_, ix = ndi.distance_transform_edt(~used, return_indices=True); u2 = used[:used.shape[0] // 2 * 2].reshape(used.shape[0] // 2, 2, -1, 2).any((1, 3)); _, ix2 = ndi.distance_transform_edt(~u2, return_indices=True)
for i in range(5):
    a = rd(f'lm{i}')[ix[0], ix[1]]; Image.fromarray(a).save(f'{O}lm{i}.webp', quality=Q, method=6); d = rd(f'ld{i}')[ix2[0], ix2[1]]; Image.fromarray(d).save(f'{O}ld{i}.webp', quality=Q - 8, method=6)
m = rd('mask')[ix[0], ix[1]]
for i in range(3): Image.fromarray(m[..., i]).save(f'{O}mask{i}.webp', quality=80, method=6)  # one grey picture each: chroma would be blurred
if os.path.exists(O + 'mask.webp'): os.remove(O + 'mask.webp')
json.dump({**json.load(open(D + '/light.json')), 'key': json.load(open(D + '/scene.json'))['key']}, open(O + 'light.json', 'w'))
p = np.fromfile(D + '/probes.f32', '<f4').reshape(-1, 6); p.astype('<f2').tofile(O + 'probes.bin')
for f in sorted(os.listdir(O)): s = os.path.getsize(O + f); tot += s; print(f'{f:16s} {s / 1024:8.0f} kB')
print(f'total {tot / 1048576:.2f} MB, atlas use {used.mean() * 100:.0f}%')
