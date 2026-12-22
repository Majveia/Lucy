#!/usr/bin/env python3
"""Paints the stained glass of THE NAVE: eight windows, five lancets, one rose. Everything is drawn here, nothing is loaded.
   nice -n 15 python3 tools/nave/glass.py [--only rose,0,5] [--preview dir]
   out: public/nave/glass{0..10}.webp (left half colour, right half lead distance), rose.webp, rose-lead.webp, and small raw copies for the path tracer in build/nave"""
import os, sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.spatial import cKDTree
from scipy import ndimage as ndi
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); OUT = os.path.join(ROOT, 'public', 'nave'); TMP = os.environ.get('NAVE_TMP', '/tmp/nave-gen'); os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
A = sys.argv[1:]; ONLY = A[A.index('--only') + 1].split(',') if '--only' in A else None; PREV = A[A.index('--preview') + 1] if '--preview' in A else None
SS = 2; W, H = 512, 1088; TAU = math.pi * 2
# linear light colours: glass is a filter, so hues stay pure
C = dict(night=(.006, .012, .085), cobalt=(.010, .085, .80), ultra=(.035, .020, .62), azure=(.03, .28, .92), violet=(.24, .018, .74), plum=(.16, .008, .20), magenta=(.80, .015, .36), ruby=(.80, .008, .028), blood=(.36, .003, .012), verm=(1.0, .10, .012), orange=(1.0, .27, .015), amber=(1.0, .46, .035), gold=(1.0, .66, .13), pale=(1.0, .86, .52), white=(.92, .90, .82), turq=(.0, .46, .50), teal=(.0, .16, .22), emerald=(.004, .34, .085), leaf=(.16, .55, .03), skin=(.26, .085, .028), skin2=(.42, .16, .055), black=(.004, .003, .006))
pal = lambda *n: np.array([C[x] for x in n])

class Pane:
    def __init__(s, w, h, ss, seed):
        s.w, s.h, s.ss = w * ss, h * ss, ss; s.rng = np.random.default_rng(seed); s.lab = np.zeros((s.h, s.w), np.int32); s.col = np.zeros((s.h, s.w, 3), np.float32); s.next = 1; s.paint = Image.new('L', (s.w, s.h), 0); s.pd = ImageDraw.Draw(s.paint); s.lead = Image.new('L', (s.w, s.h), 0); s.ld = ImageDraw.Draw(s.lead); s.yy, s.xx = np.mgrid[0:s.h, 0:s.w].astype(np.float32) / ss; s.heavy = np.zeros((s.h, s.w), bool)
    def mask(s, *polys):
        im = Image.new('1', (s.w, s.h), 0); d = ImageDraw.Draw(im)
        for p in polys: d.polygon([(float(x) * s.ss, float(y) * s.ss) for x, y in p], fill=1)
        return np.asarray(im)
    def fill(s, m, color, cell=26, asp=1.0, ang=0.0, jit=0.9, warp=0.0, var=0.30, heavy=True, field=None):
        """cuts region m into glass. color(x, y, rnd) -> rgb per piece; cell in px; asp stretches pieces along ang"""
        if m is None: m = np.ones((s.h, s.w), bool)
        ys, xs = np.nonzero(m)
        if len(xs) == 0: return
        if heavy: s.heavy[m] = False; s.paint.paste(0, mask=Image.fromarray(m))  # what lies underneath is gone
        X, Y = xs / s.ss, ys / s.ss; ca, sa = math.cos(ang), math.sin(ang); U = X * ca + Y * sa; V = -X * sa + Y * ca
        if warp: V = V + warp * np.sin(U * 0.021 + 1.3) + warp * 0.5 * np.sin(U * 0.047 + 0.4)
        if field is not None: U, V = field(X, Y)
        cu, cv = cell * asp, cell; u0, v0 = U.min(), V.min(); nu, nv = int((U.max() - u0) / cu) + 3, int((V.max() - v0) / cv) + 3; gu, gv = np.meshgrid(np.arange(nu) - 0.5, np.arange(nv) - 0.5); gu = gu + (np.arange(nv)[:, None] % 2) * 0.5; P = np.stack([gu + (s.rng.random(gu.shape) - .5) * jit, gv + (s.rng.random(gu.shape) - .5) * jit], -1).reshape(-1, 2)
        T = cKDTree(P); d, k = T.query(np.stack([(U - u0) / cu, (V - v0) / cv], -1), workers=2); n = len(P); cnt = np.bincount(k, minlength=n); cx = np.bincount(k, X, n) / np.maximum(cnt, 1); cy = np.bincount(k, Y, n) / np.maximum(cnt, 1); rgb = np.asarray(color(cx, cy, s.rng.random(n)), np.float32)
        gain = np.exp((s.rng.random(n) - .5) * 2 * var); a = s.rng.random(n) * TAU; g = (np.cos(a)[k] * (X - cx[k]) + np.sin(a)[k] * (Y - cy[k])) / cell; s.col[ys, xs] = rgb[k] * (gain[k] * np.clip(1 + 0.30 * g, .45, 1.7))[:, None]; s.lab[ys, xs] = s.next + k; s.next += n
        if heavy: e = m ^ ndi.binary_erosion(m, iterations=1); s.heavy |= e
    def line(s, pts, w=1.6, a=235): p = [(x * s.ss, y * s.ss) for x, y in pts]; s.pd.line(p, fill=a, width=max(1, int(round(w * s.ss))), joint='curve')
    def dot(s, x, y, r, a=235): s.pd.ellipse([(x - r) * s.ss, (y - r) * s.ss, (x + r) * s.ss, (y + r) * s.ss], fill=a)
    def came(s, pts, w=3.0): p = [(x * s.ss, y * s.ss) for x, y in pts]; s.ld.line(p, fill=255, width=max(1, int(round(w * s.ss))), joint='curve')
    def finish(s, thin=2.2, thick=4.2):
        L = s.lab; e = np.zeros(L.shape, bool); e[:, 1:] |= L[:, 1:] != L[:, :-1]; e[1:, :] |= L[1:, :] != L[:-1, :]; d = ndi.distance_transform_edt(~e).astype(np.float32) / s.ss - thin / 2; d = np.minimum(d, ndi.distance_transform_edt(~s.heavy).astype(np.float32) / s.ss - thick / 2); ln = np.asarray(s.lead) > 127
        if ln.any(): d = np.minimum(d, ndi.distance_transform_edt(~ln).astype(np.float32) / s.ss - ndi.distance_transform_edt(ln).astype(np.float32) / s.ss)
        pt = np.asarray(s.paint.filter(ImageFilter.GaussianBlur(0.35 * s.ss)), np.float32) / 255; rim = np.clip(d / 7, 0, 1); shade = 0.62 + 0.38 * rim ** 0.7  # grisaille wash gathers along the leads
        n = ndi.gaussian_filter(s.rng.random(L.shape).astype(np.float32), (9 * s.ss, 1.6 * s.ss)); n = (n - n.mean()) / (n.std() + 1e-6); c = s.col * (shade * np.exp(0.10 * n) * (1 - 0.93 * pt))[..., None]; c = c * np.clip(d + 0.75, 0, 1)[..., None]
        f = lambda a: a.reshape(s.h // s.ss, s.ss, s.w // s.ss, s.ss, -1).mean((1, 3)); return f(c), f(d[..., None])[..., 0]
def spl(p, n=12, closed=True):
    p = np.asarray(p, float); N = len(p); o = []; R = range(N) if closed else range(N - 1)
    for i in R:
        g = (lambda j: p[j % N]) if closed else (lambda j: p[min(max(j, 0), N - 1)]); a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for t in np.arange(n) / n: o.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t ** 3))
    if not closed: o.append(p[-1])
    return np.array(o)
def circ(x, y, r, n=64, ry=None, a0=0): a = np.arange(n) / n * TAU + a0; return np.stack([x + np.cos(a) * r, y + np.sin(a) * (ry or r)], -1)
def cap(p, q, r0, r1, n=12): p, q = np.array(p, float), np.array(q, float); a = math.atan2(*(q - p)[::-1]); t = np.linspace(math.pi / 2, 3 * math.pi / 2, n) + a; u = np.linspace(-math.pi / 2, math.pi / 2, n) + a; return np.concatenate([np.stack([p[0] + np.cos(t) * r0, p[1] + np.sin(t) * r0], -1), np.stack([q[0] + np.cos(u) * r1, q[1] + np.sin(u) * r1], -1)])
def pick(P, w=None):
    P = np.asarray(P); w = np.ones(len(P)) if w is None else np.asarray(w, float); cw = np.cumsum(w / w.sum()); return lambda x, y, r: P[np.minimum(np.searchsorted(cw, r), len(P) - 1)]
def ramp(stops, axis='y', jitter=40):
    """palette by height: [(y, (names...)), ...]"""
    ys = np.array([a for a, _ in stops], float); Ps = [np.array([C[n] for n in b]) for _, b in stops]
    def f(x, y, r):
        v = (y if axis == 'y' else x) + (((r * 7919) % 1) - .5) * 2 * jitter; i = np.clip(np.searchsorted(ys, v) - 1, 0, len(ys) - 1); o = np.zeros((len(x), 3))
        for k in range(len(ys)): m = i == k; P = Ps[k]; o[m] = P[(r[m] * len(P)).astype(int) % len(P)]
        return o
    return f

def star(x, y, r, n=8, k=.38, a0=0): a = np.arange(2 * n) / (2 * n) * TAU + a0 - math.pi / 2; q = np.where(np.arange(2 * n) % 2 == 0, r, r * k); return np.stack([x + np.cos(a) * q, y + np.sin(a) * q], -1)
def almond(x, y, w, h, a=0, n=14): t = np.linspace(-1, 1, n); u = np.concatenate([np.stack([t * w, -h * (1 - t * t)], -1), np.stack([t[::-1] * w, h * (1 - t * t)], -1)[1:-1]]); c, s = math.cos(a), math.sin(a); return np.stack([x + u[:, 0] * c - u[:, 1] * s, y + u[:, 0] * s + u[:, 1] * c], -1)
def eye(P, x, y, w, h, a=0, iris='cobalt', white='white', paint=True):
    P.fill(P.mask(almond(x, y, w, h, a)), pick(pal(white, 'pale')), cell=w * .8, var=.08); r = h * .86; P.fill(P.mask(circ(x, y, r)), pick(pal(iris)), cell=r * .75, var=.25); P.fill(P.mask(circ(x, y, r * .45, 32)), pick(pal('black')), cell=99, var=0)
    if paint:
        for k in range(18): t = k / 18 * TAU; P.line([(x + math.cos(t) * r * .55, y + math.sin(t) * r * .55), (x + math.cos(t) * r * .92, y + math.sin(t) * r * .92)], .7, 170)
        b = almond(x, y, w * 1.22, h * 1.38, a); P.line(b[:14], 1.6, 230)
def face(P, x, y, s, tilt=0.0, look=0.0, skin='skin2'):
    """frontal face in the manner of the Gondar painters: heavy brows, almond eyes looking aside. s = head height"""
    c, q = math.cos(tilt), math.sin(tilt); R = lambda u, v: (x + (u * c - v * q) * s, y + (u * q + v * c) * s); P.fill(P.mask([R(u, v) for u, v in spl([(0, -.52), (.30, -.42), (.36, -.08), (.26, .28), (0, .50), (-.26, .28), (-.36, -.08), (-.30, -.42)])]), pick(pal(skin)), cell=s, var=.05)
    P.fill(P.mask([R(u, v) for u, v in spl([(-.40, -.02), (-.44, -.40), (-.20, -.68), (0, -.73), (.20, -.68), (.44, -.40), (.40, -.02), (.33, -.26), (.16, -.40), (0, -.36), (-.16, -.40), (-.33, -.26)])]), pick(pal('black', 'plum')), cell=s * .3, var=.2)
    L = lambda p, w, a=240: P.line([R(u, v) for u, v in p], w, a); k = s / 60
    for m in (-1, 1):
        e = [(m * .15 + dx * .115, -.06 + dy) for dx, dy in [(-1, 0), (-.5, -.05), (0, -.066), (.5, -.05), (1, 0)]]; b = [(u, -.12 - v) for u, v in e]; P.fill(P.mask([R(u, v) for u, v in e + b[::-1][1:-1]]), pick(pal('white')), cell=99, var=0, heavy=False); L(e, 1.5 * k); L(b, 1.0 * k); P.dot(*R(m * .15 + look * .05, -.06), .052 * s, 250); L([(m * .02, -.17), (m * .12, -.215), (m * .28, -.17)], 1.9 * k)
    L([(.015, -.16), (.05, .10), (-.03, .125)], 1.3 * k); L([(-.10, .245), (-.03, .225), (.03, .225), (.10, .245)], 1.5 * k); L([(-.06, .285), (.06, .285)], 1.0 * k, 160)
def halo(P, x, y, r, c1='gold', c2='amber', rays=16, ring='ruby'):
    P.fill(P.mask(circ(x, y, r)), pick(pal(ring)), cell=r * .4, field=lambda X, Y: (np.arctan2(Y - y, X - x) * r * .9, np.hypot(X - x, Y - y) * .0), jit=.2, var=.15); P.fill(P.mask(circ(x, y, r * .84)), pick(pal(c1, c2, c1, 'pale')), cell=r * .36, field=lambda X, Y: (np.arctan2(Y - y, X - x) / TAU * rays * r * .36, np.hypot(X - x, Y - y) * 0), jit=.05, var=.12)
    for i in range(rays * 2): a = i / (rays * 2) * TAU; P.dot(x + math.cos(a) * r * .92, y + math.sin(a) * r * .92, r * .024, 220)
def robe(P, poly, cols, cell=22, ang=math.pi / 2, asp=3.2, trim='gold', bands=()):
    m = P.mask(poly); P.fill(m, pick(pal(*cols)), cell=cell, asp=asp, ang=ang, warp=5, var=.35); ys = [p[1] for p in poly]; y0, y1 = min(ys), max(ys)
    for f in bands: yb = y0 + (y1 - y0) * f; b = m & (np.abs(P.yy - yb - 4 * np.sin(P.xx * .06)) < 7); P.fill(b, pick(pal(trim, 'amber')), cell=11, var=.1, heavy=False); xs = np.nonzero(b.any(0))[0]; [P.dot(xx / P.ss, yb + 4 * math.sin(xx / P.ss * .06), 1.8, 220) for xx in range(xs.min() + 8, xs.max(), 11 * P.ss)] if len(xs) else None
def hand(P, x, y, s, a=0, skin='skin2', flip=1, eyeIn=True):
    c, q = math.cos(a), math.sin(a); R = lambda u, v: (x + (u * flip * c - v * q) * s, y + (u * flip * q + v * c) * s); polys = [[R(u, v) for u, v in spl([(-.20, .42), (-.24, .10), (-.23, -.12), (0, -.17), (.22, -.10), (.23, .12), (.17, .42)])]]
    F = [(-.185, -.10, -.27, -.50, .050), (-.065, -.15, -.095, -.63, .054), (.065, -.15, .085, -.60, .052), (.185, -.08, .245, -.46, .045), (.19, .16, .43, -.10, .056)]
    for u, v, u2, v2, r in F: polys.append(cap(R(u, v), R(u2, v2), r * 1.12 * s, r * .85 * s))
    P.fill(P.mask(*polys), pick(pal(skin, 'skin2', 'skin')), cell=s * .34, var=.16); k = s / 130
    for u, v, u2, v2, r in F:
        for f in (.38, .7): cx, cy = u + (u2 - u) * f, v + (v2 - v) * f; P.line([R(cx - r * .7, cy), R(cx, cy + .012), R(cx + r * .7, cy)], 1.1 * k, 190)
        P.fill(P.mask(almond(*R(u2, v2 - .005), r * .52 * s, r * .8 * s, a + 1.57)), pick(pal('pale')), cell=99, var=0, heavy=False)
    if eyeIn: eye(P, *R(0, .10), .15 * s, .085 * s, a, 'cobalt')
    P.line([R(-.2, .30), R(0, .34), R(.18, .30)], 1.4 * k, 190)
def whale(P, pts, r, cols=('cobalt', 'azure', 'ultra'), belly=('white', 'pale', 'azure')):
    """body along a spline of centres, radius profile, flukes at the end"""
    c = spl(pts, 16, False); d = np.gradient(c, axis=0); d /= np.linalg.norm(d, axis=1)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], -1); t = np.linspace(0, 1, len(c)); rr = r * np.interp(t, [0, .04, .16, .34, .55, .8, 1], [.32, .62, .96, 1.0, .72, .28, .12]); up, lo = c - n * rr[:, None], c + n * (rr * .92)[:, None]; body = np.concatenate([up, lo[::-1]]); mid = c + n * (rr * .28)[:, None]; e, f, g = c[-1], d[-1], n[-1]
    fl = [spl([e - f * r * .1, e + f * r * .35 + g * s * r * .55, e + f * r * .95 + g * s * r * 1.15, e + f * r * .62 + g * s * r * .55, e + f * r * .50]) for s in (-1, 1)]; i = int(len(c) * .27); fin = spl([c[i] + n[i] * rr[i] * .5, c[i] + n[i] * rr[i] * 1.5 + d[i] * r * .55, c[i] + n[i] * rr[i] * 1.95 + d[i] * r * 1.25, c[i] + n[i] * rr[i] * 1.0 + d[i] * r * .75]); P.fill(P.mask(*fl), pick(pal(*cols)), cell=r * .34, var=.3); P.fill(P.mask(body), pick(pal(*cols)), cell=r * .42, asp=1.5, ang=math.atan2(*(c[-1] - c[0])[::-1]), var=.35); k = int(len(c) * .56); P.fill(P.mask(np.concatenate([mid[:k], lo[:k][::-1]])), pick(pal(*belly)), cell=r * .30, asp=3.2, ang=math.atan2(*(c[k] - c[0])[::-1]), var=.18); P.fill(P.mask(fin), pick(pal(*cols)), cell=r * .32, var=.2)
    for j in range(6): q = c + n * (rr * (.36 + .1 * j))[:, None]; P.line(q[2:k - 4 * j if k - 4 * j > 6 else 6], 1.0, 150)
    i = int(len(c) * .13); x, y = c[i] + n[i] * rr[i] * .12; eye(P, x, y, r * .19, r * .10, math.atan2(d[i][1], d[i][0]), 'black', 'gold', False)
    for _ in range(26): j = P.rng.integers(2, k); q = c[j] - n[j] * rr[j] * P.rng.uniform(.1, .85); P.dot(q[0], q[1], P.rng.uniform(.8, 2.0), 150)
def bird(P, x, y, s, a, cols=('white', 'pale'), lift=.5):
    c, q = math.cos(a), math.sin(a); R = lambda u, v: (x + (u * c - v * q) * s, y + (u * q + v * c) * s); w = [spl([R(.18, 0), R(.05, m * .30 - lift * .1), R(-.10, m * .66), R(-.42, m * .98), R(-.28, m * .55), R(-.24, m * .16)]) for m in (-1, 1)]; P.fill(P.mask(*w), pick(pal(*cols)), cell=s * .20, asp=2.2, ang=a + 1.2, var=.2); P.fill(P.mask(spl([R(.52, 0), R(.36, -.09), R(.05, -.12), R(-.28, -.05), R(-.62, -.15), R(-.52, 0), R(-.62, .15), R(-.28, .05), R(.05, .12), R(.36, .09)])), pick(pal(*cols)), cell=s * .3, var=.12)
    for m in (-1, 1):
        for i in range(6): t = i / 6; P.line([R(-.02 - .1 * t, m * (.22 + .52 * t)), R(-.20 - .16 * t, m * (.30 + .62 * t))], max(.7, s * .010), 170)
    P.dot(*R(.38, -.03), max(.9, s * .018), 250)
def sky(P, stops, cell=30, warp=16, asp=1.5): P.fill(None, ramp(stops), cell=cell, asp=asp, warp=warp, heavy=False)
def stars(P, n, y0, y1, r=(4, 9), cols=('pale', 'white', 'gold')):
    for _ in range(n): x, y, q = P.rng.uniform(16, W - 16), P.rng.uniform(y0, y1), P.rng.uniform(*r); P.fill(P.mask(star(x, y, q, 8 if q > 7 else 4, .34)), pick(pal(*cols)), cell=99, var=.1)
def roundel(P, x, y, r, f):
    P.fill(P.mask(circ(x, y, r)), pick(pal('ruby', 'blood', 'magenta')), cell=13, field=lambda X, Y: (np.arctan2(Y - y, X - x) * r, np.hypot(X - x, Y - y) * 0), jit=.1); P.fill(P.mask(circ(x, y, r * .90)), pick(pal('gold', 'amber')), cell=20, field=lambda X, Y: (np.arctan2(Y - y, X - x) * r, 0 * X), jit=.1, var=.1); m = r * .82; f(x, y, m)
    for i in range(48): a = i / 48 * TAU; P.dot(x + math.cos(a) * r * .95, y + math.sin(a) * r * .95, 1.7, 210)
def lobes(P, x, y, m, cols=('cobalt', 'ultra', 'violet'), n=8): P.fill(P.mask(circ(x, y, m)), pick(pal(*cols)), cell=m * .24, field=lambda X, Y: (np.arctan2(Y - y, X - x) / TAU * n * m * .5, np.hypot(X - x, Y - y) * 1.0), jit=.25)
RX, RY, RR = 256, 252, 116; LX = (128, 384)

def w0(P):  # the lake, and the one who looked
    sky(P, [(-99, ('night', 'ultra')), (380, ('ultra', 'cobalt', 'violet')), (560, ('cobalt', 'azure', 'cobalt')), (700, ('azure', 'turq', 'cobalt'))]); stars(P, 22, 390, 690); y0 = 800; P.fill(P.yy > y0, ramp([(-99, ('turq', 'azure')), (870, ('cobalt', 'teal', 'turq')), (960, ('ultra', 'night', 'cobalt'))]), cell=11, asp=5.5, warp=0, var=.4)
    for i, (r, c) in enumerate([(210, 'pale'), (168, 'azure'), (126, 'gold'), (86, 'azure'), (48, 'pale')]): m = P.mask(circ(384, 936, r, 72, r * .30)) & (P.yy > y0); P.fill(m, pick(pal(c, 'turq' if i % 2 else 'cobalt')), cell=22, field=lambda X, Y: (np.arctan2((Y - 936) / .3, X - 384) * 60, 0 * X), jit=.3, var=.2)
    for i in range(7): q = 372 + i * 1.0; P.fill(P.mask([(384 - 7 + i, 395 + i * 62), (384 + 7 - i, 395 + i * 62), (384 + 16 - i, 452 + i * 62), (384 - 16 + i, 452 + i * 62)]) & (P.yy < 930), pick(pal('pale', 'gold')), cell=99, var=.15); void = q
    robe(P, spl([(118, 556), (152, 580), (164, 660), (172, 760), (196, 846), (140, 862), (64, 860), (50, 780), (72, 660), (88, 580)]), ('ruby', 'verm', 'magenta', 'blood'), 24, 1.45, 3.4, 'gold', (.34, .62, .93)); P.fill(P.mask(cap((146, 604), (190, 664), 13, 10), cap((190, 664), (196, 712), 10, 7)), pick(pal('ruby', 'magenta')), cell=22, var=.2); P.fill(P.mask(circ(197, 720, 8, 20)), pick(pal('skin2')), cell=99, var=0); halo(P, 126, 516, 56); face(P, 130, 520, 66, .16, .9)
    for i in range(9): x = 60 + i * 16; P.line([(x, 872 + (i % 3) * 14), (x + 26, 876 + (i % 3) * 14)], 1.5, 150)
    roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('cobalt', 'violet', 'ultra'), 12), eye(P, x, y, m * .86, m * .46, 0, 'amber')))
def w1(P):  # whales
    sky(P, [(-99, ('night', 'ultra')), (380, ('turq', 'azure', 'cobalt')), (640, ('cobalt', 'ultra', 'cobalt')), (860, ('ultra', 'violet', 'night'))], 24, 20, 2.6); 
    for i in range(9): y = 410 + i * 17; P.line([(x, y + 6 * math.sin(x * .05 + i)) for x in range(8, 505, 8)], 1.4, 120)
    whale(P, [(404, 474), (330, 520), (232, 600), (150, 720), (104, 850), (92, 960)], 86, ('cobalt', 'ultra', 'violet', 'azure')); whale(P, [(430, 1040), (400, 960), (392, 880), (410, 800), (446, 740)], 40, ('violet', 'magenta', 'ultra'), ('pale', 'gold'))
    for i in range(34): x, y, r = P.rng.uniform(300, 500), P.rng.uniform(600, 1060), P.rng.uniform(3, 9); P.fill(P.mask(circ(x, y, r, 24)), pick(pal('pale', 'turq', 'white')), cell=99, var=.2); P.line(circ(x, y, r * .6, 10)[2:6], .8, 150)
    roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('ultra', 'cobalt', 'night'), 10), P.fill(P.mask(spl([(x, y + m * .62), (x - m * .12, y + m * .1), (x - m * .62, y - m * .42), (x - m * .2, y - m * .24), (x, y - m * .10), (x + m * .2, y - m * .24), (x + m * .62, y - m * .42), (x + m * .12, y + m * .1)])), pick(pal('pale', 'gold')), cell=26), [P.line([(x + s * m * .1 * i, y - m * .05), (x + s * m * .13 * i, y - m * .24)], 1.2, 160) for s in (-1, 1) for i in range(1, 4)]))
def w2(P):  # birds
    sky(P, [(-99, ('blood', 'plum')), (380, ('amber', 'gold', 'orange')), (560, ('orange', 'verm', 'amber')), (740, ('verm', 'ruby', 'magenta')), (900, ('magenta', 'plum', 'violet')), (1000, ('violet', 'ultra'))], 27, 26, 2.0); P.fill(P.mask(circ(384, 520, 74)), pick(pal('pale', 'white', 'gold')), cell=26, field=lambda X, Y: (np.arctan2(Y - 520, X - 384) * 40, np.hypot(X - 384, Y - 520)), jit=.2, var=.08)
    for i in range(17): t = i / 16; a = t * 7.4 + 2.6; r = 54 + 200 * t; x, y = 256 + math.cos(a) * r * .95, 610 + t * 300 + math.sin(a) * r * .55; s = 34 + 62 * t; x = min(max(x, 40), 472); y = min(y, 1040); bird(P, x, y, s, a + 1.9 - .5 * t, [('white', 'pale'), ('cobalt', 'azure'), ('white', 'turq'), ('ultra', 'violet')][i % 4])
    roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('cobalt', 'azure', 'ultra'), 9), bird(P, x, y + 4, m * .98, -1.57, ('gold', 'pale', 'amber'))))
def w3(P):  # the tree
    sky(P, [(-99, ('night', 'plum')), (380, ('violet', 'ultra', 'plum')), (640, ('magenta', 'violet', 'ruby')), (840, ('amber', 'verm', 'orange')), (930, ('blood', 'plum', 'ultra'))], 30, 18, 1.4); tw = []; lf = []
    def br(x, y, a, l, w, d):
        x2, y2 = x + math.cos(a) * l, y + math.sin(a) * l; b = P.rng.uniform(-.12, .12); mx, my = (x + x2) / 2 - math.sin(a) * l * b, (y + y2) / 2 + math.cos(a) * l * b; tw.append(cap((x, y), (mx, my), w, w * .86)); tw.append(cap((mx, my), (x2, y2), w * .86, w * .7))
        if d == 0 or w < 2: lf.append((x2, y2)); return
        for s in (-1, 1): br(x2, y2, a + s * P.rng.uniform(.28, .62) - .06 * math.cos(a), l * P.rng.uniform(.70, .86), w * .66, d - 1)
        if d < 4: lf.append((x2, y2))
    br(256, 930, -1.57, 128, 25, 6)
    for s in (-1, -.6, -.25, .3, .65, 1): p = spl([(256, 915), (256 + s * 70, 965), (256 + s * 150, 1000 + 20 * abs(s)), (256 + s * 238, 1062)], 8, False); [tw.append(cap(p[i], p[i + 1], 15 * (1 - i / len(p)) + 2, 15 * (1 - (i + 1) / len(p)) + 2, 6)) for i in range(len(p) - 1)]
    for i, (x, y) in enumerate(lf):
        if i % 3 and len(lf) > 60: continue
        for k in range(2): a = P.rng.uniform(0, TAU); r = P.rng.uniform(4, 30); q = (x + math.cos(a) * r, y + math.sin(a) * r); P.fill(P.mask(almond(*q, 21, 11, P.rng.uniform(0, 3.1))), pick(pal('emerald', 'leaf', 'turq', 'gold', 'emerald', 'leaf')), cell=99, var=.3)
    P.fill(P.mask(*tw), pick(pal('gold', 'amber', 'orange', 'skin2')), cell=17, asp=2.4, ang=1.5, var=.3)
    for _ in range(9): x, y = lf[P.rng.integers(len(lf))]; P.fill(P.mask(circ(x, y + 12, 9, 24)), pick(pal('ruby', 'verm')), cell=99, var=.1); P.dot(x - 2, y + 9, 1.6, 0)
    roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('emerald', 'turq', 'leaf'), 12), P.fill(P.mask(star(x, y, m * .74, 12, .62)), pick(pal('gold', 'pale', 'amber')), cell=16), eye(P, x, y, m * .42, m * .24, 0, 'emerald')))
def w4(P):  # hands
    sky(P, [(-99, ('night', 'ultra')), (380, ('ultra', 'cobalt')), (560, ('violet', 'cobalt', 'ultra')), (760, ('magenta', 'violet', 'plum')), (930, ('ruby', 'magenta', 'verm'))], 28, 10, 1.2)
    for i in range(15): a = -1.57 + (i - 7) * .115; P.came([(256 + math.cos(a) * 60, 330 + -math.sin(a) * 60), (256 + math.cos(a) * 900, 330 - math.sin(a) * 900)], 1.6) if False else None
    for i, (x, y, s, a, f, sk) in enumerate([(66, 830, 150, .12, 1, 'skin'), (196, 760, 176, -.06, -1, 'skin2'), (322, 742, 176, .05, 1, 'skin'), (446, 836, 150, -.12, -1, 'skin2'), (128, 610, 118, .10, 1, 'skin2'), (388, 604, 118, -.10, -1, 'skin'), (256, 930, 150, 0, 1, 'skin2')]):
        c, q = math.cos(a), math.sin(a); b = (x - q * s * .36, y + c * s * .36); e = (x - q * s * 2.4, y + c * s * 2.4); P.fill(P.mask(cap(b, e, s * .165, s * .24)), pick(pal(*[('cobalt', 'azure'), ('ruby', 'verm'), ('gold', 'amber'), ('emerald', 'turq'), ('violet', 'magenta'), ('turq', 'azure'), ('ruby', 'magenta')][i])), cell=s * .17, asp=1.0, var=.25); hand(P, x, y, s, a, sk, f)
        for k in range(3): u = .5 + k * .13; P.line([(x - q * s * u - c * s * .19, y + c * s * u - q * s * .19), (x - q * s * u + c * s * .19, y + c * s * u + q * s * .19)], 2.2, 210)
    stars(P, 9, 380, 520, (5, 11)); roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('ultra', 'violet', 'cobalt'), 16), P.fill(P.mask(star(x, y, m * .92, 8, .36)), pick(pal('gold', 'pale')), cell=20), P.fill(P.mask(circ(x, y, m * .26)), pick(pal('white')), cell=99, var=0)))
def w5(P):  # constellations: a dancer drawn in stars
    sky(P, [(-99, ('night',)), (380, ('ultra', 'cobalt', 'night')), (620, ('cobalt', 'ultra', 'violet')), (850, ('violet', 'ultra', 'plum')), (980, ('night', 'ultra'))], 34, 22, 1.2)
    for r, c in ((330, 'azure'), (250, 'violet'), (165, 'cobalt')): P.came(np.concatenate([circ(256, 720, r, 120), circ(256, 720, r, 120)[:1]]), 2.0); m = np.abs(np.hypot(P.xx - 256, P.yy - 720) - r) < 5; P.fill(m, pick(pal(c, 'azure', 'gold')), cell=30, field=lambda X, Y: (np.arctan2(Y - 720, X - 256) * r, 0 * X), jit=.3, var=.3)
    J = dict(h=(268, 470), n=(262, 540), sl=(196, 566), sr=(330, 556), el=(120, 500), er=(410, 610), hl=(74, 420), hr=(452, 520), p=(250, 720), kl=(150, 806), kr=(336, 838), fl=(196, 930), fr=(404, 990), c=(256, 630)); E = ['hn', ('n', 'sl'), ('n', 'sr'), ('sl', 'el'), ('el', 'hl'), ('sr', 'er'), ('er', 'hr'), ('n', 'c'), ('c', 'p'), ('p', 'kl'), ('kl', 'fl'), ('p', 'kr'), ('kr', 'fr'), ('sl', 'c'), ('sr', 'c')]
    for e in E: a, b = (e[0], e[1]); p, q = np.array(J[a], float), np.array(J[b], float); d = q - p; L = np.linalg.norm(d); d /= L; n = np.array([-d[1], d[0]]) * 3.4; p, q = p + d * 10, q - d * 10; P.fill(P.mask([p + n, q + n, q - n, p - n]), pick(pal('gold', 'pale', 'amber')), cell=30, var=.1)
    for k, (x, y) in J.items(): r = 22 if k in ('h', 'p', 'hl', 'hr') else 15; P.fill(P.mask(star(x, y, r, 8, .40)), pick(pal('white', 'pale')), cell=99, var=.05); P.fill(P.mask(circ(x, y, r * .3, 16)), pick(pal('white')), cell=99, var=0, heavy=False)
    stars(P, 40, 390, 1070, (3, 7)); roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('night', 'ultra', 'cobalt'), 9), P.fill(P.mask(circ(x + m * .1, y, m * .62)), pick(pal('pale', 'white', 'gold')), cell=20, var=.12), P.fill(P.mask(circ(x + m * .38, y - m * .06, m * .52)), pick(pal('ultra', 'cobalt')), cell=26), [P.fill(P.mask(star(x + m * dx, y + m * dy, m * .10, 6, .4)), pick(pal('white')), cell=99, var=0) for dx, dy in ((.4, -.1), (.62, .25), (.55, -.45))]))
def wheel(P, x, y, r, inner=True):
    for i, (q0, n, cs) in enumerate([(1.0, 16, ('ruby', 'verm', 'blood')), (.76, 12, ('gold', 'amber')), (.52, 10, ('cobalt', 'ultra', 'azure')), (.28, 8, ('ruby', 'magenta'))]):
        P.fill(P.mask(circ(x, y, r * q0, 96)), pick(pal(*cs)), cell=r * .2, field=lambda X, Y: (np.arctan2(Y - y, X - x) / TAU * n * 2 * r * .2, 0 * X), jit=.05, var=.22)
        if i < 3 and inner:
            for k in range(n): a = (k + .5 * (i % 2)) / n * TAU; rr = r * (q0 - .12); eye(P, x + math.cos(a) * rr, y + math.sin(a) * rr, r * .088, r * .052, a + 1.57, ('cobalt', 'ruby', 'amber')[i], 'white', False)
def w6(P):  # wheels of eyes
    sky(P, [(-99, ('night', 'ultra')), (380, ('cobalt', 'ultra')), (700, ('ultra', 'violet', 'cobalt')), (900, ('violet', 'magenta', 'plum'))], 30, 12, 1.2); cx, cy = 256, 700
    for s in (-1, 1):
        for i in range(11): t = i / 10; a = -1.57 + s * (.10 + 1.15 * t); L = 330 - 90 * t; b = (cx + s * (60 + 50 * t), cy - 60 + 120 * t); e = (b[0] + math.cos(a) * L * .72, b[1] + math.sin(a) * L); P.fill(P.mask(spl([b, ((b[0] + e[0]) / 2 + s * 17, (b[1] + e[1]) / 2 + 9), e, ((b[0] + e[0]) / 2 - s * 14, (b[1] + e[1]) / 2 - 9)])), pick(pal(*(('gold', 'amber', 'pale'), ('ruby', 'verm'), ('white', 'turq'))[i % 3])), cell=30, asp=2, ang=a, var=.2); P.line([b, e], 1.3, 180); [P.line([(b[0] + (e[0] - b[0]) * f, b[1] + (e[1] - b[1]) * f), (b[0] + (e[0] - b[0]) * (f + .06) + s * 11, b[1] + (e[1] - b[1]) * (f + .06) + 6)], .9, 150) for f in np.arange(.2, .9, .09)]
        for i in range(8): t = i / 7; a = 1.57 - s * (.18 + .95 * t); L = 300 - 70 * t; b = (cx + s * (50 + 50 * t), cy + 80 - 60 * t); e = (b[0] + math.cos(a) * L * .7, b[1] + math.sin(a) * L); P.fill(P.mask(spl([b, ((b[0] + e[0]) / 2 + s * 16, (b[1] + e[1]) / 2), e, ((b[0] + e[0]) / 2 - s * 14, (b[1] + e[1]) / 2)])), pick(pal(*(('azure', 'cobalt'), ('gold', 'pale'), ('magenta', 'ruby'))[i % 3])), cell=30, asp=2, ang=a, var=.2); P.line([b, e], 1.3, 180)
    wheel(P, cx, cy, 168); face(P, cx, cy, 78, 0, 0); roundel(P, RX, RY, RR, lambda x, y, m: wheel(P, x, y, m)); eye(P, RX, RY, 30, 17, 0, 'cobalt')
def figure(P, J, s, robeC, skin='skin2', bands=(.5, .8), hal=True):
    """a body from joints (px), draped"""
    L = lambda a, b, r0, r1: cap(J[a], J[b], r0 * s, r1 * s); P.fill(P.mask(L('kl', 'fl', .075, .045), L('kr', 'fr', .075, .045), circ(*J['fl'], .06 * s, 16), circ(*J['fr'], .06 * s, 16)), pick(pal(skin)), cell=s * .3, var=.1); hipL, hipR = np.array(J['p']) + (-.14 * s, 0), np.array(J['p']) + (.14 * s, 0); kl, kr = np.array(J['kl'], float), np.array(J['kr'], float); hem = spl([hipL, kl + (-.20 * s, .02 * s), kl + (-.10 * s, .22 * s), (kl + kr) / 2 + (0, .20 * s), kr + (.12 * s, .22 * s), kr + (.20 * s, .02 * s), hipR]); robe(P, hem, robeC, s * .15, 1.4, 3.0, 'gold', bands); sl, sr = np.array(J['sl'], float), np.array(J['sr'], float); tor = spl([sl + (-.04 * s, -.03 * s), (sl + sr) / 2 + (0, -.05 * s), sr + (.04 * s, -.03 * s), hipR + (0, .05 * s), (hipL + hipR) / 2 + (0, .09 * s), hipL + (0, .05 * s)]); P.fill(P.mask(L('sl', 'el', .062, .05), L('el', 'hl', .05, .035), L('sr', 'er', .062, .05), L('er', 'hr', .05, .035), circ(*J['hl'], .05 * s, 16), circ(*J['hr'], .05 * s, 16)), pick(pal(skin, 'skin')), cell=s * .22, var=.15); P.fill(P.mask(L('n', 'h', .06, .06)), pick(pal(skin)), cell=99, var=0); robe(P, tor, robeC[::-1], s * .13, 1.2, 1.6, 'gold', (.18, .86)); 
    if hal: halo(P, *J['h'], .27 * s)
    face(P, *J['h'], .30 * s, J.get('tilt', 0), J.get('look', 0), skin)
    for a in ('hl', 'hr'): x, y = J[a]; [P.line([(x, y), (x + math.cos(t) * .10 * s, y + math.sin(t) * .10 * s)], s * .016, 0) for t in (0,)]
    for a, b in (('el', 'hl'), ('er', 'hr')):
        for f in (.72, .82): p = np.array(J[a]) * (1 - f) + np.array(J[b]) * f; d = np.array(J[b], float) - J[a]; d /= np.linalg.norm(d); n = np.array([-d[1], d[0]]) * .05 * s; P.line([p - n, p + n], s * .018, 220)
def w7(P):  # the dance
    sky(P, [(-99, ('blood', 'plum')), (380, ('magenta', 'ruby', 'violet')), (640, ('violet', 'cobalt', 'ultra')), (860, ('cobalt', 'azure', 'ultra')), (980, ('ultra', 'night'))], 28, 24, 1.8)
    for i, r in enumerate((300, 262, 224, 186)): m = np.abs(np.hypot(P.xx - 256, (P.yy - 730)) - r) < 11; P.fill(m, pick(pal(*(('amber', 'gold'), ('ruby', 'verm'), ('gold', 'pale'), ('magenta', 'violet'))[i])), cell=26, field=lambda X, Y: (np.arctan2(Y - 730, X - 256) * r, 0 * X), jit=.2, var=.2)
    figure(P, dict(h=(226, 520), n=(238, 572), sl=(192, 598), sr=(290, 592), el=(116, 544), hl=(96, 446), er=(372, 566), hr=(430, 478), p=(262, 738), kl=(178, 838), kr=(366, 814), fl=(150, 976), fr=(330, 930), tilt=-.22, look=1), 210, ('gold', 'amber', 'orange', 'verm'), 'skin2', (.45, .85)); roundel(P, RX, RY, RR, lambda x, y, m: (lobes(P, x, y, m, ('ruby', 'magenta', 'blood'), 8), P.fill(P.mask(circ(x, y, m * .56)), pick(pal('gold', 'pale')), cell=18, field=lambda X, Y: (np.arctan2(Y - y, X - x) * 40, np.hypot(X - x, Y - y)), jit=.1), P.fill(P.mask(circ(x, y, m * .30)), pick(pal('skin2', 'skin')), cell=30, var=.1), [P.line([(x + math.cos(a) * m * .32, y + math.sin(a) * m * .32), (x + math.cos(a + .26) * m * .55, y + math.sin(a + .26) * m * .55)], 1.3, 200) for a in np.arange(24) / 24 * TAU]))
def lancet(P, x0, k):
    """tall single lights under the rose. Pixels are 0.6 as wide as high, so figures are drawn narrow"""
    cx = x0 + 128; m0 = (P.xx >= x0) & (P.xx < x0 + 256); st = [[(-9, ('ultra', 'violet')), (300, ('violet', 'magenta')), (700, ('ruby', 'magenta')), (900, ('blood', 'plum'))], [(-9, ('cobalt', 'azure')), (380, ('ultra', 'cobalt')), (800, ('night', 'ultra'))], [(-9, ('cobalt', 'ultra')), (420, ('violet', 'cobalt')), (760, ('ultra', 'night'))], [(-9, ('amber', 'orange')), (300, ('verm', 'ruby')), (760, ('magenta', 'violet'))], [(-9, ('ultra', 'cobalt')), (400, ('cobalt', 'turq')), (800, ('teal', 'ultra'))]][k]; P.fill(m0, ramp(st), cell=30, asp=1.3, warp=14, heavy=False)
    b = m0 & ((np.abs(P.xx - cx) > 110)); P.fill(b, pick(pal(*(('gold', 'ruby'), ('gold', 'cobalt'), ('ruby', 'gold', 'pale'), ('cobalt', 'gold'), ('gold', 'magenta'))[k])), cell=20, asp=1, var=.15)
    for y in range(12, 1088, 20): [P.dot(cx + s * 118, y, 3.0, 200) for s in (-1, 1)]
    if k in (0, 4): figure(P, dict(h=(cx, 392), n=(cx, 448), sl=(cx - 44, 474), sr=(cx + 44, 474), el=(cx - 84, 410), hl=(cx - 62, 306), er=(cx + 84, 410), hr=(cx + 62, 306), p=(cx, 640), kl=(cx - 38, 800), kr=(cx + 38, 800), fl=(cx - 34, 948), fr=(cx + 34, 948), look=1 if k == 0 else -1), 190, ('gold', 'amber', 'orange') if k == 0 else ('white', 'pale', 'azure'), 'skin2' if k == 0 else 'skin', (.3, .6, .9))
    if k == 1: whale(P, [(cx + 8, 940), (cx - 18, 800), (cx - 12, 640), (cx + 26, 500), (cx + 20, 380), (cx - 10, 290)], 66, ('azure', 'cobalt', 'turq')); stars(P, 0, 0, 1)
    if k == 2:
        robe(P, spl([(cx, 440), (cx + 48, 470), (cx + 66, 640), (cx + 88, 900), (cx + 60, 980), (cx, 992), (cx - 60, 980), (cx - 88, 900), (cx - 66, 640), (cx - 48, 470)]), ('ruby', 'verm', 'blood', 'magenta'), 27, 1.57, 4, 'gold', (.2, .45, .7, .93)); hand(P, cx - 26, 620, 92, .34, 'skin2', 1, False); hand(P, cx + 26, 620, 92, -.34, 'skin2', -1, False); halo(P, cx, 380, 92, rays=24); face(P, cx, 384, 104, 0, 0); eye(P, cx, 200, 62, 38, 0, 'amber')
    if k == 3: [bird(P, cx + (50 if i % 2 else -46) * (1 - i * .05), 930 - i * 104, 92 - i * 5, -1.57 + (.35 if i % 2 else -.35), (('white', 'pale'), ('cobalt', 'azure'), ('gold', 'pale'))[i % 3]) for i in range(8)]
    for y, r in ((1040, 26), (90, 24)): P.fill(P.mask(circ(cx, y, r)), pick(pal('gold', 'pale')), cell=14, var=.1); P.fill(P.mask(circ(cx, y, r * .5)), pick(pal('ruby', 'cobalt')), cell=99, var=.1)

def save(name, c, d, raw):
    c = np.clip(c, 0, 1); a = np.clip(.5 + d / 16, 0, 1); rgb = (np.sqrt(c) * 255 + .5).astype(np.uint8); L = (a * 255 + .5).astype(np.uint8)
    if name == 'rose': Image.fromarray(rgb).save(f'{OUT}/rose.webp', quality=82, method=6); Image.fromarray(L).convert('RGB').save(f'{OUT}/rose-lead.webp', quality=70, method=6)
    else: Image.fromarray(np.concatenate([rgb, np.repeat(L[..., None], 3, -1)], 1)).save(f'{OUT}/{name}.webp', quality=80, method=6)
    h, w = raw; small = np.stack([np.asarray(Image.fromarray(c[..., i].astype(np.float32)).resize((w, h), Image.BOX)) for i in range(3)], -1).astype('<f4'); small.tofile(f'{TMP}/{name}.rgb')
    if PREV: os.makedirs(PREV, exist_ok=True); Image.fromarray((np.clip(c * np.clip(d + .5, 0, 1)[..., None], 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f'{PREV}/{name}.png')
def rose():
    N, S = 2048, 1; P = Pane(N, N, 1, 77); sc = N / 2 / 12.0; X = (P.xx + .5 - N / 2) / sc; Y = -(P.yy + .5 - N / 2) / sc; r = np.hypot(X, Y); th = np.arctan2(Y, X); R = [1.5, 4.3, 8.3, 10.35, 12.0]; T = lambda x, y: (N / 2 + x * sc, N / 2 - y * sc); pol = lambda a, q: T(math.cos(a) * q, math.sin(a) * q)
    F = lambda n, q, tw=0: (lambda px, py: ((np.arctan2(-(py - N / 2), px - N / 2) % TAU) / TAU * n * 100, 0 * px)); mm = lambda a, b: (r >= a) & (r < b)
    P.fill(mm(0, 12.6), pick(pal('ultra', 'cobalt', 'violet', 'ultra')), cell=46, field=lambda px, py: ((np.arctan2(-(py - N / 2), px - N / 2) % TAU) * 9.6 * sc * .5, np.hypot(px - N / 2, py - N / 2)), jit=.7, heavy=False)
    # iris: 24 shutter blades, each cut in three
    t = np.clip((r - R[0]) / (R[1] - R[0]), 0, 1); tw = 0.42 * np.sin(t * math.pi / 2); k = np.floor(((th - tw) % TAU) / TAU * 24).astype(int) % 24; sect = np.minimum((t * 3.4).astype(int), 3); cols = [pal('pale', 'gold'), pal('gold', 'amber'), pal('orange', 'verm'), pal('ruby', 'verm')]
    for i in range(24):
        for j in range(4): m = mm(R[0], R[1]) & (k == i) & (sect == j); c = cols[j][(i + j) % 2]; ys, xs = np.nonzero(m); f = (((th[ys, xs] - tw[ys, xs]) % TAU) / TAU * 24 % 1); P.col[ys, xs] = np.asarray(c) * (P.rng.uniform(.8, 1.25) * (.75 + .5 * f))[:, None]; P.lab[ys, xs] = P.next; P.next += 1
    for i in range(24):
        for q in np.linspace(R[0] + .25, R[1] - .15, 13): tt = (q - R[0]) / (R[1] - R[0]); a = (i + .5) / 24 * TAU + .42 * math.sin(tt * math.pi / 2); P.line([pol(a - .035, q), pol(a, q + .10), pol(a + .035, q)], 1.5, 120)
    # pupil: the star stands here
    P.fill(mm(0, R[0]), pick(pal('ruby', 'blood')), cell=100 * .5, field=F(24, 1), jit=.02, var=.1); P.fill(mm(0, 1.22), pick(pal('gold', 'pale', 'amber')), cell=100 * .5, field=F(12, 1), jit=.02, var=.1); P.fill(mm(0, .56), pick(pal('white')), cell=999, var=0)
    # twelve petals: eyes and what they have seen
    rm = (R[1] + R[2]) / 2; hh = (R[2] - R[1]) / 2 - .12; w = 1.18; q = np.arange(80) / 80 * TAU; lx = hh * np.cos(q); ly = w * np.sin(q) * np.abs(np.sin(q)) ** .35 * (1 + .22 * np.cos(q)); ringF = lambda n: (lambda px, py: ((np.arctan2(-(py - N / 2), px - N / 2) % TAU) / TAU * n * 40, np.hypot(px - N / 2, py - N / 2) * .55)); P.fill(mm(R[1], R[2]), pick(pal('ruby', 'magenta', 'blood', 'violet')), cell=40, field=ringF(48), jit=.5, heavy=False)
    for i in range(12):
        a = (i + .5) / 12 * TAU; c, s = math.cos(a), math.sin(a); G = lambda u, v: T((rm + u) * c - v * s, (rm + u) * s + v * c); m = P.mask([G(u, v) for u, v in zip(lx, ly)]); base = [('cobalt', 'azure', 'ultra'), ('violet', 'ultra', 'cobalt')][i % 2]; P.fill(m, pick(pal(*base)), cell=30, asp=1.5, ang=-a, var=.35); u0 = P.mask([G(u * .86, v * .82) for u, v in zip(lx, ly)]); P.heavy |= u0 ^ ndi.binary_erosion(u0, iterations=1); x, y = G(.25, 0); rad = .78 * sc; P.fill(P.mask(circ(x, y, rad)), pick(pal('gold', 'pale') if i % 2 else pal('white', 'pale')), cell=20, var=.12)
        def loc(px, py): return px, py
        if i % 2 == 0: eye(P, x, y, rad * .80, rad * .46, -a + math.pi / 2, 'cobalt' if i % 4 else 'ruby')
        else:
            j = i // 2
            if j == 0: whale(P, [(x + rad * .5, y - rad * .25), (x + rad * .1, y - rad * .22), (x - rad * .3, y + rad * .05), (x - rad * .55, y + rad * .42)], rad * .26)
            if j == 1: bird(P, x, y, rad * .85, -1.2, ('cobalt', 'azure'))
            if j == 2: hand(P, x, y + rad * .06, rad * 1.25, 0, 'skin', 1)
            if j == 3: P.fill(P.mask(star(x, y, rad * .80, 8, .38)), pick(pal('ruby', 'verm')), cell=20)
            if j == 4: tr = [cap((x, y + rad * .7), (x, y), 7, 5)] + [cap((x, y + rad * .1), (x + math.cos(z) * rad * .5, y - rad * .05 + math.sin(z) * rad * .5), 4, 2) for z in (-2.6, -2.1, -1.57, -1.0, -.5)]; P.fill(P.mask(*[almond(x + math.cos(z) * rad * f, y - rad * .05 + math.sin(z) * rad * f, 11, 6, z) for z in np.linspace(-3.0, -.14, 9) for f in (.42, .66)]), pick(pal('emerald', 'leaf')), cell=99); P.fill(P.mask(*tr), pick(pal('skin2', 'skin')), cell=30)
            if j == 5: figure(P, dict(h=(x, y - rad * .48), n=(x, y - rad * .28), sl=(x - rad * .15, y - rad * .22), sr=(x + rad * .15, y - rad * .22), el=(x - rad * .42, y - rad * .40), hl=(x - rad * .38, y - rad * .74), er=(x + rad * .42, y - rad * .16), hr=(x + rad * .66, y - rad * .38), p=(x + rad * .04, y + rad * .18), kl=(x - rad * .22, y + rad * .44), kr=(x + rad * .32, y + rad * .40), fl=(x - rad * .12, y + rad * .76), fr=(x + rad * .20, y + rad * .72)), rad * .72, ('ruby', 'verm', 'magenta'), 'skin2', (), False)
        for z in (-1, 1): P.fill(P.mask(circ(*G(-1.12 if z < 0 else 1.42, 0), .20 * sc, 24)), pick(pal('verm', 'ruby')), cell=99, var=.1)
    # 24 roundels, 48 beads
    for i in range(24):
        a = (i + .5) / 24 * TAU; x, y = pol(a, (R[2] + R[3]) / 2); P.fill(P.mask(circ(x, y, .84 * sc)), pick(pal(*(('azure', 'cobalt'), ('violet', 'magenta'), ('turq', 'azure'))[i % 3])), cell=28, field=lambda px, py: (np.arctan2(py - y, px - x) * 34, np.hypot(px - x, py - y)), jit=.2, var=.2); P.fill(P.mask(star(x, y, .60 * sc, 8 if i % 2 else 6, .45, a)), pick(pal('gold', 'pale') if i % 2 else pal('ruby', 'verm')), cell=99, var=.12); P.fill(P.mask(circ(x, y, .17 * sc, 20)), pick(pal('white', 'pale')), cell=99, var=0)
    for i in range(48): a = (i + .5) / 48 * TAU; x, y = pol(a, (R[3] + R[4]) / 2); P.fill(P.mask(circ(x, y, .60 * sc)), pick(pal(*(('ruby', 'verm'), ('cobalt', 'azure'), ('amber', 'gold'), ('cobalt', 'ultra'))[i % 4])), cell=99, var=.2); P.fill(P.mask(circ(x, y, .26 * sc, 24)), pick(pal('pale', 'gold') if i % 2 else pal('violet', 'magenta')), cell=99, var=.1)
    P.col[r > 12.05] = 0; c, d = P.finish(2.4, 5.0); save('rose', c, d, (256, 256))
if __name__ == '__main__':
    for i, f in enumerate([w0, w1, w2, w3, w4, w5, w6, w7]):
        if ONLY and str(i) not in ONLY: continue
        P = Pane(W, H, SS, 100 + i); f(P); c, d = P.finish(); save(f'glass{i}', c, d, (136, 64)); print('window', i, flush=True)
    for i in range(3):
        if ONLY and str(8 + i) not in ONLY: continue
        P = Pane(W, H, SS, 200 + i); lancet(P, 0, i * 2); (lancet(P, 256, i * 2 + 1) if i < 2 else None); c, d = P.finish(2.6, 5.0); save(f'glass{8 + i}', c, d, (136, 64)); print('lancets', i, flush=True)
    if not ONLY or 'rose' in ONLY: rose(); print('rose', flush=True)
