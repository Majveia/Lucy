#!/usr/bin/env python3
"""
LUCY audio: renders every shipped sound and writes src/audio/manifest.json.
  needs numpy, scipy, ffmpeg and a C compiler ; python tools/audio/render.py [stems|drums|keys|sfx|pads|amb|all|name ...]
WAV masters go to $LUCY_WAV (default /tmp/lucy-wav), mp3 to public/audio.
"""
import sys, time
from instruments import *
from dsp import _env
import score as S
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); OUT = ROOT + '/public/audio/'; WAV = os.environ.get('LUCY_WAV', '/tmp/lucy-wav') + '/'; MAN = ROOT + '/src/audio/manifest.json'
PRE, TAIL = .35, 2.2; import json
man = json.load(open(MAN)) if os.path.exists(MAN) else dict(sr=SR, mark=MARK, head=HEAD, stems={}, sprites={}, loops={})
def put(): json.dump(man, open(MAN, 'w'), indent=0, separators=(',', ':'), sort_keys=True)

def polish(x, target=-20., ceil=-1.5, hpf=35):
    x = hp(x, hpf); x = x * db(target - lufs(x)); pk = 20 * np.log10(np.abs(x).max())
    if pk > ceil: e = _env(np.abs(st(x)).max(1), .0008, .09); g = np.minimum(1, db(ceil - .6) / (e + 1e-9)); x = x * (g[:, None] if x.ndim == 2 else g); x = np.clip(x, -db(ceil + .8), db(ceil + .8))
    return x
def stem(name, x, kbps, b0=0., b1=64., cyc=64, hpf=35):
    x = fade(polish(x, hpf=hpf), .01, .35); n = OUT + name + '.mp3'; sz = encode(n, x, kbps); save(WAV + name + '.wav', x)
    man['stems'][name] = dict(at=round(HEAD - MARK + PRE, 4), b0=b0, b1=b1, dur=round(len(x) / SR, 3), **({} if cyc == 64 else {'cyc': cyc})); print(f'{name:10s} {sz / 1024:6.0f} kB  {lufs(x):6.1f} LUFS  tp {truepeak(x):5.1f}  end {20 * np.log10(np.abs(x[-9600:-4800]).max() + 1e-9):6.1f} dB', flush=True); put()
def bell_eq(x, f, g, q):
    """one bell, g dB at f"""
    from scipy.signal import lfilter
    A = 10 ** (g / 40); w = TAU * f / SR; al = np.sin(w) / (2 * q); b = [1 + al * A, -2 * np.cos(w), 1 - al * A]; a = [1 + al / A, -2 * np.cos(w), 1 - al / A]; return lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0)
def seat(x, low=150., mud=-3., air=-4., face=0.):
    """a place for everything: pads begin where the sub ends, make room at 300-500 Hz and leave the air to the cymbals and the breath"""
    x = hp(x, low, 2); x = bell_eq(x, 390, mud, .9); x = bell_eq(x, 2100, face, .55) if face else x; return tilt(x, 6000, air)
def sprite(name, items, kbps, mono=False):
    pos = HEAD - MARK; parts = []; it = {}
    for k, x in items.items():
        x = x.mean(1) * 1.414 if (mono and x.ndim == 2) else (x if mono else st(x)); assert np.isfinite(x).all() and np.abs(x).max() <= 1.0, (k, np.abs(x).max()); it[k] = [round(pos, 5), round(len(x) / SR, 4)]; z = np.zeros((int(.07 * SR),) + x.shape[1:]); parts += [x, z]; pos += (len(x) + len(z)) / SR; save(WAV + name + '/' + k + '.wav', x)
    sz = encode(OUT + name + '.mp3', np.concatenate(parts), kbps); man['sprites'][name] = it; print(f'{name:10s} {sz / 1024:6.0f} kB  {pos:.1f} s, {len(items)} items'); put()
def loop(name, x, kbps, level=-26.):
    x = x * min(db(level - lufs(np.concatenate([x, x[:SR]]))), .9 / np.abs(x).max()); w = int(.12 * SR); y = np.concatenate([x[-w:], x, x[:w]]); sz = encode(OUT + name + '.mp3', y, kbps); save(WAV + name + '.wav', np.concatenate([x, x])); man['loops'][name] = dict(at=round(HEAD - MARK + .12, 4), dur=round(len(x) / SR, 6)); print(f'{name:10s} {sz / 1024:6.0f} kB  loop {len(x) / SR:.2f} s  {lufs(x):.1f} LUFS'); put()

T = 64 * S.BEAT + PRE + TAIL
TB = lambda beats: beats * S.BEAT + PRE + TAIL
def sc(line, mj=0, b0=0): return S.sec([(a - b0, b, p, *v) for a, b, p, *v in S.mode(line, mj)], PRE)
def parts(d, mj): return {k: ([sc(q, mj) for q in v] if v and isinstance(v[0], list) else sc(v, mj)) for k, v in d.items()}
def bt(*p): return [(a * S.BEAT + PRE, b) for a, b in p]
def tilt(x, f, g): return x + (db(g) - 1) * hp(x, f, 1)
def mono(x): return x.mean(1) * 1.35 if x.ndim == 2 else x
def nrm(x): return x / np.abs(x).max()
def gain(x, *pts): k = (np.arange(len(x)) / SR - PRE) / S.BEAT; g = np.interp(k, [a for a, _ in pts], [b for _, b in pts]); return x * (g[:, None] if x.ndim == 2 else g)

# ---- the Deep: one phrase, four throats
def d_nave(): a = choir({'S': sc(S.DOOR['nave']), 'A': sc(S.tr(S.DOOR['nave'], -12))}, TB(32), bt((0, .2), (2, 1.3), (6, .9), (9, .2), (32, 0)), 8, 1101, breath=.07, att=.12, port=.14); o = organ(sc(S.DOOR['nave']) + sc(S.tr(S.DOOR['nave'], 12)), TB(32), 'soft', 1103); return seat(mono(nrm(a) * .8 + nrm(o) * .42), 150., -4., 0., 4.)
def d_sea():
    n = [(a * S.BEAT + PRE, b * S.BEAT, p, v) for a, b, p, v in S.DOOR['sea']]; w = mono(bow(sc(S.DOOR['sea']), TB(32), 1105, 'cello', 2, port=.34, vc=20, swell=.2)); t0, t1, t2, t3 = n[0][0], n[1][0], n[2][0], n[2][0] + n[2][1]
    q = whale([(0, 'F4', 0), (t0 - .12, 'F4', .0), (t0 + .25, 'F4', .8), (t1 - .12, 'F4', .8), (t1 + .08, 'G4', 1.25), (t2 - .06, 'G4', 1.2), (t2 + .40, 'D4', .95), (t3 - .5, 'D4', .6), (t3 + .8, 'C4', 0)], 1107, .10, (560, 1180, 2300), air=.03, bright=2600); x = nrm(w) * .7; x[:len(q)] += nrm(q)[:len(x)] * .62; return seat(x, 150., -4., 0., 4.)
def d_garden():
    L = S.DOOR['garden']; f = flute(sc(S.tr(L, 12)), TB(32), 1109, port=.07, vc=16); x = nrm(f) * .62
    for a, b, p, v in L: add(x, norm(kora(p, 1111 + int(a)), -4), a * S.BEAT + PRE, v * .8); add(x, norm(kora(p - 12, 1115 + int(a)), -4), a * S.BEAT + PRE + .012, v * .4)
    return x
def d_dunes(): return mono(bow(sc(S.orn(S.DOOR['dunes'], .12)), TB(32), 1117, 'masenqo', 1, port=.16, vc=34)) + .35 * mono(bow(sc(S.tr(S.DOOR['dunes'], -12)), TB(32), 1119, 'masenqo', 1, port=.16))
# ---- the Nave
def r_organ(mj): return seat(organ([q for v in S.ORGAN[mj] for q in sc(v, mj)], T, 'soft', 3 + mj, pedal=sc([(a, b, m(p), .5) for a, b, p, *_ in S.ORGAN[mj][0]], mj)), 130., -6., -2., 6.)
def r_choir(): return seat(choir(parts(S.CHOIR, 0), T, bt((0, .0), (8, .3), (16, .5), (20, 1.25), (30, .6), (32, .5), (40, .8), (47, .1), (64, .0)), 7, 11, att=.8, port=.3, breath=.10), 140., -6., -3., 5.)
def r_nave(): return seat(choir(parts(S.NAVE, 1), T, bt((0, .8), (1, 1.9), (8, 1.2), (17, 1.9), (30, 1.2), (33, 2), (47, 1.5), (49, 2), (64, 1.8)), 9, 21, breath=.04), 130., -2., -3.)
# ---- the Sea
def tide(x, amt, cyc=3): k = (np.arange(len(x)) / SR - PRE) / S.BEAT; g = 1 - amt + amt * (.5 + .5 * np.cos(TAU * (k / cyc - .22))) ** 1.3; return x * (g[:, None] if x.ndim == 2 else g)
def song_of_whales(L, n, seed, fmt=(520, 1150, 2250), bright=2500, sub=0., rough=.12):
    """the line sung by something very large: every note is reached by sliding"""
    x = np.zeros(n); N = sorted((a, b, m(p), v) for a, b, p, v in L); i = 0
    while i < len(N):
        j = i
        while j + 1 < len(N) and N[j + 1][0] - (N[j][0] + N[j][1]) < .05: j += 1
        t0 = N[i][0]; pts = [(0, N[i][2] - 1.2, 0)]
        for q in range(i, j + 1): a, b, p, v = N[q]; pts += [(a - t0 + min(.30, b * .45) + (.05 if q == i else 0), p, v), (a - t0 + b - min(.20, b * .3), p, v * .92)]
        pts.append((N[j][0] + N[j][1] - t0 + .7, N[j][2] - .6, 0)); w = whale(pts, seed + i, rough, fmt, sub=sub, air=.025, bright=bright); add(x, nrm(w) * max(v for *_, v in N[i:j + 1]), t0 - .10); i = j + 1
    return x
def r_sea0():
    Tt = TB(48); s = seat(bow(sc(S.SWELL), Tt, 41, 'cello', 2, att=.5, rel=.6, vc=8, swell=.5, human=.03), 120., -6., -3., 4.); x = tide(nrm(s), .55) * .36; lo = [q for q in S.SEA0 if m(q[2]) < 60]; hi = [q for q in S.SEA0 if m(q[2]) >= 60]; x += pan(song_of_whales(sc(hi), len(x), 1131), -.25) * .80 + pan(song_of_whales(sc(lo), len(x), 1133, (300, 760, 1700), 1500, .3, .25), .45) * .62; return x + wet_(x, .25)
def wet_(x, w):   # the far shore of the sea answers
    y = np.zeros_like(x); add(y, lp(x[:, ::-1], 1800, 1), .62, w); add(y, lp(x, 1100, 1), 1.31, w * .5); return y
def r_sea(): Tt = TB(48); s = seat(bow(sc(S.SWELL1, 1), Tt, 43, 'cello', 2, att=.34, rel=.5, vc=12, swell=.5, human=.03), 120., -6., -3., 4.); c = bow(sc(S.SEA, 1), Tt, 47, 'cello', 2, port=.26, vc=26, swell=.34); d = bow(sc(S.SEA2, 1), Tt, 49, 'cello', 2, port=.26, vc=22, swell=.34); w = song_of_whales(sc(S.SEA, 1), len(c), 1135, (620, 1250, 2500), 3000, 0, .05); x = tide(nrm(s), .6) * .46 + nrm(c) * .80 + nrm(d) * .40 + pan(w, .12) * .62; return x + wet_(x, .16)
# ---- the Garden, the Dust
def r_garden0(): return flute(sc(S.GARDEN0), TB(32), 51, scoop=35, port=.03, dip=.45)
def r_garden(): return flute(sc(S.GARDEN, 1), T, 55, scoop=35, port=.03, dip=.45)
def r_dunes0(): return mono(bow(sc(S.orn(S.DUNES0)), TB(32), 61, 'masenqo', 1, port=.11, vc=38)) + .30 * mono(bow(sc([(0, 15.6, 'D4', .5), (16, 15.4, 'D4', .5)]), TB(32), 63, 'masenqo', 1, vc=4))
def r_dunes(): return mono(bow(sc(S.orn(S.DUNES, .10), 1), T, 65, 'masenqo', 1, port=.10, vc=38)) + .42 * mono(bow(sc(S.tr(S.DUNES, -12), 1), T, 67, 'masenqo', 1, port=.12, vc=24))
# ---- everybody
def r_tutti():
    """everybody has the tune, in four octaves; the chords under it are thin on purpose: for once nobody may miss a note"""
    vw = bt((0, 2), (13, 2), (16, 1.), (20, .3), (32, .2), (40, .8), (47, 1.2), (49, 2), (64, 2)); P = parts(S.TUTTI, 1); sides = lambda x: ((0, 1), (15.6, 1), (16.4, x), (47.5, x), (48.2, 1), (70, 1))
    tune = choir({'S': P['S'], 'T': P['T'][0]}, T, vw, 12, 31, breath=.035, att=.07, vib=30, width=1.1); rest = choir({'A': P['A'], 'T': P['T'][1], 'B': P['B']}, T, vw, 8, 32, breath=.035, att=.08, vib=26, width=1.4)
    b = bow(sc(S.TUTTI_BOW, 1), T, 33, 'cello', 2, port=.10, vc=24) + bow(sc(S.tr(S.TUTTI_BOW, -12), 1), T, 35, 'cello', 2, port=.10, vc=20) * .7 + gain(bow(sc(S.tr(S.TUTTI_BOW, 12), 1), T, 37, 'cello', 2, port=.10, vc=26) * 1.1, *sides(0)); f = flute(sc(S.TUTTI_TOP, 1), T, 39)
    two = lambda L: sc([(a + k, b_, p, *w) for k in (0, 48) for a, b_, p, *w in L], 1); pipes = gain(organ(two(S.tr(S.th(1, 8), 12)) + two(S.th(1, 8)), T, 'full', 45), *sides(0)); low = gain(organ(two(S.four(['D3', 'B2', 'A2', 'G2'], 1.)) + two(S.four(['A3', 'F4', 'D4', 'D4'], .8)), T, 'full', 47), *sides(0))
    return tilt(hp(nrm(tune) * .95 + nrm(rest) * .30 + nrm(b) * .56 + pan(nrm(f), .3) * .24 + nrm(pipes) * .40 + nrm(low) * .15, 70, 2), 6000, -1.5)
STEMS = {'h_nave': (d_nave, 64, 0, 32, 32), 'h_sea': (d_sea, 64, 0, 32, 32), 'h_garden': (d_garden, 64, 0, 32, 32), 'h_dunes': (d_dunes, 64, 0, 32, 32), 'organ_min': (lambda: r_organ(0), 88), 'organ_maj': (lambda: r_organ(1), 88), 'choir_min': (r_choir, 88), 'nave': (r_nave, 104), 'tutti': (r_tutti, 112),
         'sea_min': (r_sea0, 88, 0, 48, 48), 'sea': (r_sea, 96, 0, 48, 48), 'garden_min': (r_garden0, 64, 0, 32, 32), 'garden': (r_garden, 64), 'dunes_min': (r_dunes0, 64, 0, 32, 32), 'dunes': (r_dunes, 64)}

def hey(p, seed):
    n = int(.62 * SR); out = np.zeros((n, 2)); K = int(.62 * CR) + 2; t = np.arange(K) / CR
    for i in range(9):
        g = G(seed * 40 + i); s = g.uniform(0, .03); a = ss(s, s + .035, t) * np.exp(-np.maximum(t - s - .10, 0) / .11); f0 = hz(p) * [1, 1, .5, 1, .5, 1, 1, .5, 1][i] * 2 ** ((g.normal(0, .16) + 1.4 * np.exp(-t / .05) * -1 - 2.2 * ss(.16, .5, t)) / 12); mix = np.stack([ss(.12, 0, t) if 0 else 1 - ss(.0, .10, t), ss(0, .10, t)], 1); e = [SHIFT(vowel((420, 1900, 2600, 3300, 3900), fg=800), 1 + .05 * g.normal()), SHIFT(vowel((640, 1250, 2500, 3200, 3800), fg=800), 1 + .05 * g.normal())]; e = [q / np.sqrt((q[20:240] ** 2).mean()) for q in e]; add(out, pan(voice(f0, a, e, mix, src=np.ones(120), fc=7500, p=.6, seed=seed * 90 + i)[:n], g.uniform(-.7, .7)), 0)
    return fade(norm(out, -4), .001, .1)
def drums():
    d = {'kick': kick(), 'kick2': kick(True)}
    for i in range(3): d[f'clap{i}'] = clap(3 + i, 9 + 2 * i, .010 + .003 * i)
    for i in range(4): d[f'shake{i}'] = shake(20 + i, .15, .010 + .004 * (i % 2), .026 + .012 * (i % 2), 6400 + 500 * i)
    d['sand'] = shake(31, .5, .10, .13, 5200, 900); d['hat0'] = hat(False, 5); d['hat1'] = hat(False, 6); d['ohat'] = hat(True, 7)
    for i in range(3): d[f'lo{i}'] = norm(skin(55 * 2 ** (i * .15 / 12), 1.25, 1., .95, .28, .034, .16, 1100, .008, 40 + i) * 1.0, -2.5)
    for i in range(3): d[f'mid{i}'] = norm(skin([110, 108, 112][i], .7, [.7, .55, .8][i], .42, .16, .024, .25, 1900, .006, 50 + i), -3.5)
    for i in range(4): d[f'slap{i}'] = norm(skin([246, 262, 231, 252][i], .32, .15, .16, .08, .012, .9, [2300, 2700, 2100, 2500][i], .009, 60 + i, 1.4), -4)
    for i in range(2): d[f'dum{i}'] = norm(skin([82.4, 81.5][i], 1.0, .95, .75, .12, .03, .14, 1500, .006, 70 + i), -3)
    for i in range(3): d[f'tek{i}'] = norm(skin([330, 345, 318][i], .28, .05, .20, .05, .01, .6, [3200, 3600, 2900][i], .005, 75 + i, 1.6), -5)
    d['wood0'] = wood(740, 1); d['wood1'] = wood(990, 2)
    for i, f in enumerate((587, 740, 880, 1175)): d[f'drop{i}'] = drop_(f * .72, 80 + i, .34, 1.8)
    d['hey0'] = hey('D4', 1); d['hey1'] = hey('A4', 2); sprite('drums', d, 128)
def keys():
    d = {}
    for i, p in enumerate((38, 43, 46, 50, 53, 57, 60, 64, 67, 71, 74, 78, 81)): d[f'kora{p}'] = norm(kora(p, 100 + i), -4)
    for i, p in enumerate((50, 55, 60, 65, 69, 74)): d[f'krar{p}'] = norm(krar(p, 120 + i), -4)
    for i, p in enumerate((38, 45, 50, 57, 62, 69, 74, 81)): d[f'piano{p}'] = norm(piano(p, 140 + i, 4.4 if p < 70 else 3.4), -4)
    for i, p in enumerate((57, 62, 69, 74, 81, 86)): d[f'glass{p}'] = norm(glass(p, 160 + i, 5.6), -6)
    for i, p in enumerate((74, 79, 84, 89)): d[f'mallet{p}'] = norm(mallet(p, 180 + i), -4)
    for i, p in enumerate((38, 50, 57, 62)): d[f'bell{p}'] = norm(bell(p, 190 + i, 7. if p > 40 else 8.), -5)
    for i, p in enumerate((50, 55, 60, 65, 69, 74, 79)): x = np.zeros((int(.75 * SR), 2)); rk = organ([(.03, .30, p, 1)], .75, 'riff', 200 + i); d[f'stab{p}'] = fade(norm(rk.mean(1), -4), .001, .1)
    sprite('keys', d, 72, True)

def noiseband(n, a, b, seed): x = bp(noise(n, seed), a, b); return x / x.std()
def E(n, at, dc): t = np.arange(n) / SR; return (1 - np.exp(-t / at)) * np.exp(-t / dc)
def boom(dur=5.5, seed=1, f1=98, f2=34.5, dirt=1.):
    n = int(dur * SR); t = np.arange(n) / SR; f = f2 + (f1 - f2) * np.exp(-t / .16); x = sat(np.sin(TAU * np.cumsum(f) / SR) * E(n, .002, 1.15), 2.2); y = pan(x, 0) * 1.15; g = G(seed)
    for i, (fr, w) in enumerate(((73.4, .5), (110, .3), (146.8, .2))): y += pan(skin(fr, dur, .8, 1.9, .12, .05, .2, 900, .02, seed + i)[:n], [-.3, .3, 0][i]) * w
    c = np.stack([noiseband(n, 90, 5200, seed + 5), noiseband(n, 90, 5200, seed + 6)], 1); t2 = t[:, None]; y += c * (np.exp(-t2 / .035) * .26 + np.exp(-t2 / .55) * .035 * dirt); hiss = np.stack([noiseband(n, 5000, 14000, seed + 7), noiseband(n, 5000, 14000, seed + 8)], 1); y += hiss * np.exp(-t2 / .9) * .012 * dirt
    return fade(sat(y * .62, 1.3), .0004, 1.0)
def swell(names, T=5., vow=((0, 0), (2.2, 2), (5, .2)), seed=9, dyn=((0, 0), (2.4, 1), (3.0, .95), (5, 0))): 
    q = [m(x) for x in names]; q.sort(); sec = ['B', 'T', 'A', 'S']; p = {}
    for i, a in enumerate(q): p.setdefault(sec[min(3, int(i * 4 / len(q)))], []).append([(.05, T - .4, a, 1.)])
    return choir(p, T, vow, 6, seed, dyn=dyn, att=.4)
def bubbles(n, seed, cnt=60, t1=1.6):
    g = G(seed); x = np.zeros((n, 2))
    for i in range(cnt): add(x, pan(drop_(g.uniform(260, 1300), seed * 99 + i, .16, g.uniform(1.2, 2)), g.uniform(-.8, .8)), g.uniform(0, 1) ** 1.6 * t1, g.uniform(.05, .3))
    return x
def whoosh(T, f, peak, seed, w=.8, res=1.1, amp=1.):
    n = int(T * SR); t = np.arange(n) / SR; a = np.where(t < peak, (t / peak) ** 2.2, np.exp(-(t - peak) / (T - peak) * 5)); c = np.interp(t, *zip(*f)); L, R = [svf(noise(n, seed + i), c * k, res, 1) for i, k in ((0, .94), (1, 1.06))]; p = np.interp(t, [0, peak, T], [-w, 0, w]); th = (p + 1) * np.pi / 4; y = np.stack([L * np.cos(th), R * np.sin(th)], 1) * a[:, None]; return fade(y / np.abs(y).max() * amp, .01, .1)
def sfx():
    d = {}; D = lambda s: int(s * SR)
    n = D(1.5); t = np.arange(n) / SR; x = whoosh(1.5, [(0, 300), (.35, 2600), (1.5, 700)], .28, 1) * .55; f = 73.4 * (1 + .5 * ss(0, .4, t)); lowx = sat(np.sin(TAU * np.cumsum(f) / SR) + .4 * np.sin(2 * TAU * np.cumsum(f) / SR), 1.5) * E(n, .03, .33); d['surge'] = norm(fade(x + pan(lowx, 0) * .62, .003, .2), -5)
    d['surgeEnd'] = norm(whoosh(1.1, [(0, 2400), (1.1, 260)], .06, 3), -9); x = pan(np.interp(np.arange(D(.5)) / SR, [0, .5], [1, 1]) * 0, 0)
    n = D(.5); t = np.arange(n) / SR; d['jump'] = norm(whoosh(.5, [(0, 500), (.14, 3400), (.5, 5200)], .09, 5) + pan(np.sin(TAU * np.cumsum(146.8 * (1 + .55 * ss(0, .16, t))) / SR) * E(n, .006, .075), 0) * .55, -7)
    d['roll'] = norm(whoosh(.75, [(0, 420), (.25, 1900), (.5, 1100), (.75, 380)], .26, 7, w=1.2, res=1.6), -7)
    thud = lambda f, dc, s: skin(f, .9, 1., dc, .5, .028, .22, 900, .01, s); n = D(.9); e = np.arange(n) / SR
    for k, f, dc, a, b, nd, ng, s in (('stone', 78, .35, 700, 6500, .045, .20, 11), ('sand', 66, .28, 1800, 9500, .16, .22, 12), ('grass', 70, .26, 1500, 8000, .10, .13, 13), ('ice', 92, .22, 3000, 12000, .06, .16, 14)): z = np.stack([noiseband(n, a, b, s), noiseband(n, a, b, s + 50)], 1) * (np.exp(-e / nd) * (1 - np.exp(-e / .002)))[:, None] * ng; d['land_' + k] = fade(norm(pan(thud(f, dc, s)[:n], 0) + z, -4), .0005, .1)
    n = D(1.5); e = np.arange(n) / SR; z = np.stack([noiseband(n, 500, 7500, 15), noiseband(n, 500, 7500, 16)], 1) * (np.exp(-e / .22) * (1 - np.exp(-e / .006)))[:, None] * .22; d['land_water'] = fade(norm(pan(np.r_[thud(60, .3, 15), np.zeros(n)][:n], 0) * .8 + z + bubbles(n, 17, 34, .8) * .7, -5), .0008, .2); d['land_light'] = norm(st(mallet('D5', 3) + .7 * mallet('A5', 4))[:D(1.2)] + pan(thud(73, .3, 18), 0)[:D(.9)].repeat(1, 0)[:D(1.2)].copy().__class__((D(1.2), 2)) * 0 if 0 else st(mallet('D5', 3) + .7 * mallet('A5', 4)), -7)
    n = D(4.); g1 = whoosh(4., [(0, 180), (1.1, 5200), (2, 2400), (4, 500)], 1.15, 21, .9, 1.4) * .5; c = swell(['D3', 'A3', 'D4', 'E4', 'A4'], 4., ((0, 0), (1.2, 2), (4, .4)), 22, ((0, 0), (1.15, 1), (1.6, .9), (4, 0))); c /= np.abs(c).max(); y = g1 + c * .55; add(y, boom(2.6, 23) * .45, 1.12); d['gate'] = norm(fade(y[:n], .01, .4), -3)
    n = D(3.); y = boom(3., 31, 120, 30) * .55 + np.stack([lp(noiseband(n, 60, 2200, 32), 900), lp(noiseband(n, 60, 2200, 33), 900)], 1) * (E(n, .01, .5) * .35)[:, None] + bubbles(n, 34, 90, 2.2) * .8; d['plunge'] = fade(norm(y, -3), .001, .4)
    y = np.zeros((D(2.8), 2)); add(y, st(drop_(520, 35, .5, 1.7)), 0, .8); add(y, st(norm(glass('D5', 36, 2.7, .05), -6)), .03, .30); add(y, st(norm(glass('A5', 37, 2.4, .12), -6)), .10, .22); d['ripple'] = fade(norm(y, -6), .0008, .4)
    d['whoosh'] = norm(whoosh(1.1, [(0, 350), (.4, 3000), (1.1, 500)], .38, 41), -6); d['impact'] = fade(norm(boom(1.6, 42, 140, 48, .5), -3), .0004, .3)
    y = np.zeros((D(3.2), 2))
    for i, p in enumerate((74, 81, 86, 88, 93)): add(y, pan(norm(mallet(p, 43 + i, 1.4), -6), [-.6, .5, -.2, .7, 0][i]), i * .045, .5)
    add(y, st(norm(glass('D6', 48, 3.0, .2), -8)), .12, .4); d['shimmer'] = fade(norm(y, -6), .001, .5); d['ui'] = norm(st(wood(1480, 51) + .5 * np.pad(mallet('D6', 52, .22), (0, 0))), -10)
    n = D(.6); y = np.zeros((n, 2)); add(y, clap(53, 2, .001, .1) * .5, 0); add(y, clap(54, 2, .001, .1) * .4, .085); add(y, st(mallet('A5', 55, .5)), .09, .5); d['photo'] = norm(y, -7)
    n = D(5.5); y = np.zeros((n, 2)); e = np.arange(n) / SR
    for q in range(2): r = np.cumsum(noise(n, 60 + q)); r = hp(r, 28, 2); r /= r.std(); y[:, q] = lp(r, 420 - 200 * 0, 1) * np.interp(e, [0, .05, .3, .7, 1.1, 2, 5.5], [0, 1, .5, .85, .5, .28, 0]) * (1 + .4 * up(slow(int(n / B) + 2, 5, 62), n))
    d['thunder'] = fade(norm(y, -4), .004, 1.); d['bell'] = norm(pan(bell('D3', 63, 6.), -.12) + .5 * pan(bell('A3', 64, 5.).copy()[:D(5)].tolist() and np.pad(bell('A3', 64, 5.), (0, D(1.))), .3), -5)
    d['choirSwell'] = norm(swell(['D3', 'A3', 'D4', 'E4', 'A4', 'D5'], 5.2), -5)
    Tt = 4.3; n = D(Tt); t = np.arange(n) / SR; k = t / Tt; y = np.stack([svf(noise(n, 71 + q), 220 * 2 ** (5.2 * k ** 1.3), 1.7, 1) for q in range(2)], 1); y = y / y.std() * .16 * (k ** 2.1)[:, None]
    for o in range(5):
        for q in range(2): kk = ((o + k * 1.0) / 5) % 1; f = 73.4 * 2 ** (kk * 5) * [.997, 1.003][q]; ph = np.cumsum(f) / SR; y[:, q] += (2 * (ph % 1) - 1) * np.sin(np.pi * kk) ** 2 * .05 * k ** 1.5
    d['riser'] = norm(fade(hp(y, 120), .05, .006), -5); n = D(3.4); t = np.arange(n) / SR; f = 36.7 + 62 * np.exp(-t / .42); d['subdrop'] = fade(norm(pan(sat(np.sin(TAU * np.cumsum(f) / SR) * E(n, .004, 1.0), 1.9), 0), -3), .001, .5)
    c = swell(['D3', 'A3', 'E4', 'A4', 'D5'], 3.6, ((0, 2), (3.6, 0)), 81, ((0, 1), (.5, .8), (3.6, 0)))[::-1]; n = len(c); t = np.arange(n) / SR; air = np.stack([svf(noise(n, 82 + q), 500 * 2 ** (2.6 * t / t[-1]), 1.2, 1) for q in range(2)], 1); air = air / air.std() * .10 * ((t / t[-1]) ** 3)[:, None]; d['inhale'] = norm(fade(c / np.abs(c).max() * .8 + air, .05, .012), -5)
    y = boom(6.5, 91, 110, 34.5); c = swell(['D3', 'A3', 'D4', 'F#4', 'A4', 'D5'], 6.5, ((0, 2), (3, 1.6), (6.5, .4)), 92, ((0, 1), (.4, 1), (6.5, 0))); y += c / np.abs(c).max() * .42; b = norm(bell('D3', 93, 6.), -6); add(y, pan(b, -.2), 0, .30); add(y, pan(norm(bell('A3', 94, 5.), -6), .25), .004, .20); d['awaken'] = fade(norm(sat(y * .8, 1.2), -1.5), .0004, 1.5)
    y = boom(6.5, 95, 130, 34.5); c = organ([(.05, 4.2, p, 1.) for p in ('D3', 'A3', 'D4', 'A4', 'D5')], 6.5, 'full', 96, pedal=[(.05, 4.2, 'D2', 1.)]); y += c / np.abs(c).max() * .40; add(y, pan(norm(bell('D2', 97, 7.), -6)[:D(6.5)], .1), 0, .25); d['title'] = fade(norm(sat(y * .85, 1.3), -1.5), .0004, 1.5)
    n = D(1.1); t = np.arange(n) / SR; hb = lambda f: np.sin(TAU * np.cumsum(f * (1 + .5 * np.exp(-t / .02))) / SR) * E(n, .008, .07); y = hb(49) + .7 * np.r_[np.zeros(D(.24)), hb(44)][:n]; d['heart'] = fade(norm(pan(y + .10 * lp(noise(n, 98), 300) * np.abs(y), 0), -5), .002, .1)
    W = {'whale0': [(0, 'D3', 0), (.5, 'A3', .8), (1.5, 'D4', 1), (2.6, 'A3', .7), (3.4, 'A3', 0)], 'whale1': [(0, 'A3', 0), (.7, 'A3', .8), (1.9, 'D3', 1), (3.0, 'D3', 0)], 'whale2': [(0, 'D4', 0), (.3, 'A4', .7), (1.0, 'D5', 1), (1.7, 'A4', .8), (2.7, 'E4', 0)], 'whale3': [(0, 'D2', 0), (.6, 'D2', .9), (2.0, 'A2', 1), (3.2, 'D3', 0)], 'whale4': [(0, 'A2', 0), (.35, 'E3', .9), (.7, 'A2', .3), (1.1, 'E3', 1), (2.2, 'D3', 0)]}
    for i, (k, v) in enumerate(W.items()): d[k] = pan(whale(v, 110 + i, .35, (380, 860, 1800) if i != 2 else (700, 1300, 2400), sub=.35 if i in (1, 3) else 0, bright=1500 + 500 * (i == 2)), 0)
    sprite('sfx', d, 96)

def addw(buf, x, t, g=1.):
    n = len(buf); i = int(t * SR) % n; x = st(x); k = np.arange(i, i + len(x)) % n; np.add.at(buf, k, x * g)
def lfo(n, pts, seed=0):   # periodic modulation: sum of whole cycles per loop
    t = np.arange(n) / n; return sum(a * np.sin(TAU * (c * t + p)) for c, a, p in pts)
def pads():
    L = 32 * S.BEAT; h = lambda f, a, w=2.: (f, a, w); d1 = [h(36.7, .9), h(73.4, 1.), h(110, .55), h(146.8, .42), h(164.8, .16), h(220, .20), h(293.7, .13), h(329.6, .07), h(440, .06), h(587, .03), h(660, .018), h(880, .012)]
    x = loop_tone(d1, L, 1); n = len(x); air = np.stack([shaped(n, curve([(60, -8), (200, 0), (900, -14), (4000, -34), (12000, -60)]), 5 + q, True) for q in range(2)], 1); x = x / x.std() + air / air.std() * .16 * (1 + .5 * lfo(n, [(2, .6, 0), (3, .4, .3)]))[:, None]; loop('drone', x, 80, -22)
    c = swell(['D3', 'A3', 'D4', 'E4', 'A4', 'D5', 'E5'], 6., ((0, 1.4), (6, 1.6)), 33, ((0, .4), (1, 1), (6, 1)))[SR:5 * SR]; loop('cloud1', hp(frozen(c, 11.37, 3), 110), 80, -22); o = organ([(.1, 4, p, 1.) for p in ('D3', 'A3', 'E4', 'A4', 'D5')], 4.5, 'full', 35)[SR:4 * SR]; loop('cloud2', hp(frozen(o + .3 * swell(['A4', 'D5', 'E5', 'A5'], 4.5, seed=37)[SR:4 * SR], 7.91, 4), 200), 80, -22)
    x = loop_tone([(146.8, .5, 3), (220, .7, 3), (293.7, .5, 3), (440, .32, 3), (587.3, .16, 4), (880, .08, 5), (1318, .03, 6), (1760, .02, 6)], 6., 7); n = len(x); a = np.stack([shaped(n, curve([(400, -20), (2200, 0), (6000, -6), (14000, -30)]), 8 + q, True) for q in range(2)], 1); loop('gateloop', x / x.std() + a / a.std() * .10 * (1.2 + lfo(n, [(3, .5, 0), (5, .4, .2)]))[:, None], 72, -22)
def amb():
    L = 16.; n = int(L * SR); N2 = lambda c, s: np.stack([shaped(n, curve(c), s + q, True) for q in range(2)], 1); U = lambda x: x / x.std(); g = G(5)
    # night: air, water lapping on a shore, two kinds of insects far apart
    x = U(N2([(40, -6), (150, 0), (500, -10), (2000, -28), (9000, -44)], 1)) * .20 * (1 + .35 * lfo(n, [(1, .6, 0), (3, .4, .4)]))[:, None]
    for i in range(26): t0 = i * L / 26 + g.uniform(-.2, .2); addw(x, pan(lp(drop_(g.uniform(170, 420), 200 + i, .3, g.uniform(1.2, 1.6)), 1500), g.uniform(-.7, .7)), t0, g.uniform(.03, .13)); w = whoosh(1.6, [(0, 260), (.5, 700), (1.6, 240)], .55, 300 + i, g.uniform(-.6, .6)) ; addw(x, w, t0, g.uniform(.02, .07))
    for f, rate, per, pn, a in ((4350, 41, .92, -.65, .020), (4980, 47, 1.31, .7, .013), (3720, 33, 2.05, .25, .010)):
        for j in range(int(round(L / per))):
            k = int(.26 * SR); e = np.arange(k) / SR; c = np.sin(TAU * f * e + .4 * np.sin(TAU * rate * e)) * (.5 - .5 * np.cos(TAU * rate * e)) ** 1.6 * np.sin(np.pi * e / .26) ** .7; addw(x, pan(c, pn), j * L / round(L / per) + g.uniform(0, .05), a * g.uniform(.6, 1))
    loop('amb_night', x, 64, -30)
    w1 = (.5 + .5 * lfo(n, [(2, .75, 0), (3, .25, .3)])) ** 1.6; w2 = (.5 + .5 * lfo(n, [(2, .7, .42), (5, .3, .1)])) ** 1.8; x = U(N2([(35, -4), (90, 0), (400, -6), (1400, -14), (5000, -30), (14000, -48)], 11)) * (.25 + .8 * w1)[:, None] * .3 + U(N2([(300, -24), (1200, -4), (3500, 0), (9000, -7), (16000, -24)], 14)) * np.stack([w1 ** 2.4, w2 ** 2.4], 1) * .075; loop('amb_sea', x, 64, -28)
    gu = (.55 + .45 * lfo(n, [(1, .5, 0), (3, .3, .2), (4, .2, .7)])) ** 1.7; x = U(N2([(200, -22), (900, -10), (2600, -1), (5200, 0), (9000, -5), (15000, -18)], 21)) * (gu * (1 + .35 * up(slow(int(n / B) + 2, 9, 22), n)))[:, None] * .10 + U(N2([(60, -4), (180, 0), (700, -14), (3000, -40)], 24)) * .10
    for i in range(9):
        f = g.choice([2350, 2640, 3140, 3520]); k = int(g.uniform(.07, .16) * SR); e = np.arange(k) / SR; r = int(g.integers(2, 5)); t0 = g.uniform(0, L); pn = g.uniform(-.9, .9)
        for j in range(r): addw(x, pan(np.sin(TAU * np.cumsum(f * (1 + .22 * np.sin(np.pi * e / e[-1]) * (1 if j % 2 else -.6))) / SR) * np.sin(np.pi * e / e[-1]) ** 1.5, pn), t0 + j * .17, .045 * g.uniform(.4, 1))
    loop('amb_garden', x, 64, -30)
    c = 520 * 2 ** (.7 * lfo(n, [(1, .6, .1), (2, .4, .6), (5, .2, .3)])); w = np.stack([svf(np.tile(noise(n, 31 + q), 2), np.tile(c, 2) * [1, 1.09][q], 1.6, 1)[n:] for q in range(2)], 1); wh = svf(np.tile(noise(n, 35), 2), np.tile(c, 2) * 1.62, 14., 1)[n:]; x = U(w) * gu[:, None] * .22 + pan(U(wh), .2) * (gu ** 2.4)[:, None] * .035 + U(N2([(1500, -26), (4500, -2), (8000, 0), (14000, -12)], 36)) * (gu ** 2)[:, None] * .05; loop('amb_dunes', x, 64, -29)
    x = U(N2([(30, -8), (75, 0), (170, -5), (420, -14), (1500, -30), (6000, -48)], 41)) * .2 * (1 + .25 * lfo(n, [(1, .6, 0), (2, .4, .3)]))[:, None]; loop('amb_nave', x, 48, -32)
    x = U(N2([(28, -6), (48, 0), (110, -7), (400, -24), (2000, -44)], 51)) * .3 * (1 + .4 * lfo(n, [(1, .7, 0), (3, .3, .3)]))[:, None] + U(N2([(1500, -40), (6200, 0), (7600, -2), (15000, -30)], 54)) * (.5 + .5 * lfo(n, [(2, .6, .2), (5, .4, .5)]))[:, None] ** 3 * .010; loop('amb_deep', x, 48, -31)
    b = (.5 + .5 * lfo(n, [(4, 1, 0)])) ** 2.; x = U(N2([(80, -10), (260, 0), (900, -3), (2500, -14), (8000, -34)], 61)) * (.12 + b)[:, None] * .16 + U(N2([(30, -4), (55, 0), (140, -12), (500, -34)], 64)) * .2; loop('amb_eye', x, 48, -31)

if __name__ == '__main__':
    a = sys.argv[1:] or ['all']; t0 = time.time(); os.makedirs(OUT, exist_ok=True); al = 'all' in a
    for k, f in (('drums', drums), ('keys', keys), ('sfx', sfx), ('pads', pads), ('amb', amb)):
        if al or k in a: f()
    for k, v in STEMS.items():
        if al or 'stems' in a or k in a: t1 = time.time(); x = v[0](); stem(k, x if x.ndim == 1 or v[1] > 64 else mono(x), v[1], *(v[2:] or (0, 64))); print(f'   {time.time() - t1:.0f} s', flush=True)
    tot = sum(os.path.getsize(OUT + f) for f in os.listdir(OUT) if f.endswith('.mp3')); print(f'total {tot / 1048576:.2f} MB, {time.time() - t0:.0f} s')
