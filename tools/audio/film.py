#!/usr/bin/env python3
"""
LUCY audio, second round: everything grows out of ONE NOTE, the A above the D of this universe.
  python tools/audio/film.py [one|reels|hits|song|name ...]      writes public/audio/*.mp3 and src/audio/manifest.json
The reels are the phrases of the opening, one per cue, in free time. The hits are the five awakenings. `song` is the rider's own voice.
"""
import sys
from render import *
from dsp import _env
PI = np.pi; D = lambda s: int(s * SR); ON = lambda n: np.zeros((int(n * SR), 2))

# ------------------------------------------------------------------ space
def room(x, lo=6.5, hi=2.6, xo=1400, pre=.03, build=.05, cut=9000, seed=1, T=None, low=110):
    """exponentially decaying noise with two decay times; energy 1, both ears different"""
    T = T or lo * .9; n = D(T); t = np.arange(n) / SR; g = G(seed); o = []
    for c in range(2): w = g.standard_normal(n); a = lp(w, xo, 1); ir = (a * 10 ** (-3 * t / lo) + (w - a) * 10 ** (-3 * t / hi)) * (1 - np.exp(-t / build)); ir = hp(lp(ir, cut, 1), low, 1); o.append(np.r_[np.zeros(D(pre)), ir / np.sqrt((ir ** 2).sum())])
    x = st(x); return np.stack([fftconvolve(x[:, c] * .86 + x[:, 1 - c] * .5, o[c]) for c in range(2)], 1)
def wet(x, w, n=None, dry=1., **k): y = room(x, **k) * w; y[:len(x)] += st(x) * dry; return y[:n] if n else y
def peak(x, p=-1.5): return x * (db(p) / (np.abs(x).max() + 1e-12))
def lim(x, c=-1.5, drive=0.):
    """look-ahead peak control for a master: 3 ms in, 90 ms out"""
    x = x * db(drive); p = np.abs(x).max(1); w = D(.003); q = np.lib.stride_tricks.sliding_window_view(np.pad(p, (0, w)), w + 1).max(1)[:len(p)]; e = _env(q, .0006, .09); g = np.minimum(1, db(c - .3) / (e + 1e-9)); g = np.convolve(g, np.ones(w) / w, 'same'); return np.clip(x * g[:, None], -db(c), db(c))
def reel(name, x, level=None, kbps=112, top=-1.5, fo=.4):
    """one file per phrase; `level` LUFS of its loudest 400 ms, or only the peak"""
    x = fade(x, .0015, fo); x = hp(x, 24, 2)
    if level is not None: x = x * db(level - lufs(x, gate=False).max())
    if np.abs(x).max() > db(top): x = lim(x, top)
    sz = encode(OUT + name + '.mp3', x, kbps); save(WAV + name + '.wav', x); man.setdefault('reels', {})[name] = [round(HEAD - MARK, 4), round(len(x) / SR, 3)]; L = lufs(x, gate=False); print(f'{name:11s} {sz / 1024:5.0f} kB  {len(x) / SR:5.2f} s  loudest {L.max():6.1f} at {L.argmax() * .1:4.1f} s  tp {truepeak(x):5.1f}  end {20 * np.log10(np.abs(x[-4800:]).max() + 1e-9):6.1f}', flush=True); put()

# ------------------------------------------------------------------ the one note
BREATH = 3.4                # the star on the screen and the first watcher breathe in 3.4 s; six breaths make one loop
def one():
    """two strings on A, a few hundredths of a hertz apart; the breath of a bow; a hint of glass. Every cycle closes on the loop."""
    L = 6 * BREATH; n = D(L); t = np.arange(n) / n; g = G(4); x = ON(L); C = lambda f: round(f * L); br = .5 + .5 * np.sin(TAU * 6 * t)                                     # 0..1, one breath
    def string(c, tab, amp, p, seed, dr):
        h = G(seed); ph = TAU * (c * t) + dr * (np.sin(TAU * (2 * t + h.random())) * .9 + np.sin(TAU * (5 * t + h.random())) * .35 + np.sin(TAU * (17 * t + h.random())) * .05); hand = 1 + .035 * np.sin(TAU * (h.integers(60, 90) * t + h.random()) + 2 * np.sin(TAU * (h.integers(5, 9) * t))) + .03 * np.sin(TAU * (h.integers(95, 140) * t + h.random())); y = np.zeros(n)
        for k, a in enumerate(tab):
            m_ = 1 + .16 * np.sin(TAU * (h.integers(1, 4) * t + h.random())) + .10 * np.sin(TAU * (h.integers(5, 11) * t + h.random())); y += db(a) * m_ * np.sin((k + 1) * ph + h.uniform(0, TAU))
        add(x, pan(y * amp * (.80 + .20 * br) * hand, p), 0)
    FL = [0, -13, -17, -27, -30, -37, -41, -47, -50, -55]; string(C(440) - 2, FL, 1., -.34, 11, 1.5); string(C(440) + 3, FL, .58, .38, 12, 1.9); string(C(220) - 1, [0, -9, -18, -22, -31, -36], .26, .16, 13, .9); string(C(220) + 1, [0, -11, -18, -25, -33], .17, -.22, 14, 1.2)
    for f, a, p, k in ((880, -25, .55, 1), (1320, -29, -.6, 2), (1760, -35, .3, 3), (2640, -42, -.3, 1)):       # glass: a wet finger comes and goes
        for s in (-1, 1): add(x, pan(np.sin(TAU * (C(f) + s * k) * t + g.uniform(0, TAU)) * db(a) * (.5 + .5 * np.sin(TAU * (k * t + g.random()))) ** 1.5, p), 0)
    for f, a, w in ((440, -31, .020), (880, -38, .020), (1320, -43, .02)):                     # bow hair: noise that leans on the pitch
        z = np.stack([shaped(n, np.exp(-(np.log(np.maximum(FREQ, 1) / f) / w) ** 2), 40 + q + int(f), True) for q in range(2)], 1); x += z / z.std() * db(a) * (.35 + .65 * br[:, None])
    air = np.stack([shaped(n, curve([(200, -40), (700, -12), (1600, 0), (3200, -5), (7000, -16), (13000, -36)]), 50 + q, True) for q in range(2)], 1); x += air / air.std() * db(-50) * (br[:, None] ** 2.2)
    loop('one', x, 96, -24)

# ------------------------------------------------------------------ small things
def tick(f, seed, dur=1.1):
    """a star: a grain of glass"""
    g = G(seed); k = int(min(dur, .25 + 700 / f) * SR); return fade(modal([f, f * 2.002, f * 3.01, f * 5.4], np.array([1, .22, .10, .04]) * g.uniform(.6, 1.2, 4), np.array([7, 12, 20, 45]) * (f / 1800) ** .5, k / SR, g.uniform(-.3, .3, 4)), .0016, .06)
def sky(x, rate, notes, seed, amp=.05, T=None, lo=0., hi=1., bias=1.3):
    """scatter: `rate` [(t, per second)], the pitch set from low to high, louder ones rarer"""
    g = G(seed); t = 0.; tt, rr = zip(*rate); end = T or tt[-1]; i = 0
    while True:
        r = max(np.interp(t, tt, rr), .05); t += g.exponential(1 / r)
        if t > end: return x
        u = lo + (hi - lo) * g.random() ** (1 / bias); f = hz(notes[int(min(u, .999) * len(notes))]); i += 1; add(x, pan(tick(f, seed * 1000 + i), g.uniform(-.95, .95)), t, amp * np.exp(.75 * g.normal()) * (1200 / f) ** .5)
def solo(notes, T, seed, dyn, vc=9, breath=2.6, port=.22, glass_=.10, **k):
    """the light that moves: one string, flautando, and glass an octave above"""
    f0, a = line(notes, T, seed, port=port, vib=4.9, vc=vc, vdel=.5, vgrow=.9, att=.34, rel=.5, dip=.06, swell=.3, scoop=6, drift=3); K = len(a); q = np.interp(np.arange(K) / CR, *zip(*dyn)); a = a * q; n = (K - 1) * B
    s = voice(f0, a, CELLO ** .5, src=db(np.array([0, -12, -15, -23, -27, -33, -38, -43, -48.])), fc=3200, p=1., tau=.05, flut=.06, seed=seed, N=9); r = voice(f0 * 2 ** (3.5 / 1200), a * .5, CELLO ** .5, src=db(np.array([0, -13, -17, -25, -30, -36.])), fc=3200, seed=seed + 1, N=6); w = voice(f0 * 2, a * glass_, np.ones((1, NF)), src=db(np.array([0, -28, -40.])), fc=9000, seed=seed + 2, N=3)
    ph = np.cumsum(TAU * up(f0, n)) / SR; g = G(seed); z = lp(np.stack([g.standard_normal(n), g.standard_normal(n)], 1), 70, 1); z /= z.std(); hair = (z[:, 0] * np.cos(ph) + z[:, 1] * np.sin(ph)) * .035 * breath; h = shaped(n, curve([(250, -40), (900, -10), (2200, 0), (4200, -6), (9000, -24)]), seed + 5); return s + r + w + hair * up(a, n) + h / h.std() * up(a, n) * .006 * breath
def breath_(T, peak_, seed, out=True, lo=480, hi=2100):
    """air through a throat, close to the ear"""
    n = D(T); t = np.arange(n) / SR; e = np.sin(PI * np.clip(t / T, 0, 1) ** (np.log(.5) / np.log(peak_ / T))) ** 1.7; V_ = vowel((lo, 1150, hi, 3300, 4300), BW=(260, 300, 420, 520, 700), fg=900) * FREQ / (FREQ + 700); x = np.stack([shaped(n, V_, seed + q) for q in range(2)], 1); m = x.mean(1, keepdims=True); x = m * .8 + (x - m) * .5; return x / x.std() * e[:, None]
def heart_(seed=1):
    """one beat of a heart heard from inside: two closings, felt at 45 Hz, heard at 110"""
    n = D(1.0); t = np.arange(n) / SR
    def thud(f, t0, a, d): u = np.maximum(t - t0, 0); w = (t >= t0) * (1 - np.exp(-u / .010)) * np.exp(-u / d); p = TAU * np.cumsum(f * (1 + .55 * np.exp(-u / .022))) / SR; return a * w * (np.sin(p) + .42 * np.sin(2 * p + .4) + .20 * np.sin(3 * p))
    x = thud(46, 0, 1., .075) + thud(53, .29, .62, .055); z = lp(hp(noise(n, seed), 90), 260); return sat(x + z / z.std() * .05 * np.abs(x), 1.2)
def drop1(f, seed, a=.030, dec=.055):
    """a tear meets water: a sine that climbs into its note and is gone"""
    n = D(.5); t = np.arange(n) / SR; p = TAU * np.cumsum(f * (.62 + .38 * ss(0, a, t))) / SR; x = np.sin(p) * np.exp(-t / dec) * (1 - np.exp(-t / .0012)); c = shaped(D(.006), curve([(600, -14), (2500, 0), (6000, -8), (14000, -30)]), seed); x[:len(c)] += c / np.abs(c).max() * np.exp(-np.arange(len(c)) / 50.) * .10; return x
def strum(notes, t0, dt, inst, seed, v=1., spread=.8, acc=1.):
    """one sweep over all strings; acc > 1 gathers speed"""
    N = len(notes); return [(t0 + dt * (i / max(N - 1, 1)) ** (1 / acc), pan(norm(inst(p, seed + i), -4), spread * (2 * i / max(N - 1, 1) - 1)), v * (.72 + .28 * i / N)) for i, p in enumerate(notes)]
def lay(x, items, g=1.):
    for t, y, v in items: add(x, y, t, v * g)
def glide_(f, a, T, seed, tab=None, N=9, fc=3200):
    K = int(T * CR) + 2; t = np.arange(K) / CR; return voice(np.interp(t, *zip(*[(p, np.log(q)) for p, q in f])).astype(float) if 0 else np.exp(np.interp(t, *zip(*[(p, np.log(q)) for p, q in f]))), np.interp(t, *zip(*a)), CELLO ** .5 if tab is None else tab, src=db(np.array([0, -11, -15, -22, -26, -32, -37, -42, -47.][:N])), fc=fc, flut=.08, seed=seed, N=N)
def sub(T, f1=92, f2=36.71, fall=.13, hold=2.6, dec=1.2, drive=1.7, h2=.22):
    n = D(T); t = np.arange(n) / SR; p = TAU * np.cumsum(f2 + (f1 - f2) * np.exp(-t / fall)) / SR; e = (1 - np.exp(-t / .004)) * np.where(t < hold, 1 - .18 * t / hold, .82 * np.exp(-(np.maximum(t - hold, 0) / dec) ** 1.3)); return pan(sat((np.sin(p) + h2 * np.sin(2 * p) + .07 * np.sin(3 * p)) * e, drive), 0) * 1.414
def splash(T, seed, lo=2200, hi=13000, dec=1.1, at=.002):
    """cymbal-sized air: dense noise with a slow bright tail, both ears apart"""
    n = D(T); t = np.arange(n) / SR; e = ((1 - np.exp(-t / at)) * (np.exp(-t / .09) + .34 * np.exp(-t / dec)))[:, None]; return np.stack([noiseband(n, lo, hi, seed + q) for q in range(2)], 1) * e

# ------------------------------------------------------------------ the opening, cue by cue
STAR = ['A5', 'D6', 'A6', 'G6', 'F6', 'D7', 'A7', 'G7', 'D8', 'A8']
def ride(x, pts, amount=1., win=.4):
    """a hand on the fader: the loudness follows (s, LUFS); `amount` < 1 leaves the breathing of the players in"""
    y = (kweight(x) ** 2).sum(1); c = np.r_[0, np.cumsum(y)]; h = 480; w = int(win * SR); i = np.arange(0, len(y), h); a = np.clip(i - w // 2, 0, len(y)); b = np.clip(i + w // 2, 0, len(y)); L = -.691 + 10 * np.log10((c[b] - c[a]) / np.maximum(b - a, 1) + 1e-9); t = i / SR; want = np.interp(t, *zip(*pts)); d = want - np.maximum(L, want - 30); live = L > L.max() - 18; mid = float(np.median(d[live])); g = mid + (d - mid) * amount; g = np.convolve(np.pad(g, 10, 'edge'), np.ones(21) / 21, 'valid'); return x * db(np.interp(np.arange(len(x)), i, g))[:, None]
def lufs3(x, a, b): y = (kweight(x[D(a):D(b)]) ** 2).sum(1); return float(-.691 + 10 * np.log10(y.mean() + 1e-12))
def washint(notes, T, seed, air=1., **k):
    """an end-blown flute, close to the ear: the breath is there before the tone, and every note is bent into its place"""
    P = dict(port=.06, vib=4.6, vc=15, vdel=.5, vgrow=.9, att=.07, rel=.2, dip=.20, swell=.10, scoop=60, drift=5, human=0); P.update(k); n = D(T); f0, a = line(notes, T, seed, **P); K = len(a); A = a * (1 + .10 * np.sin(np.cumsum(TAU * 4.6 * (1 + .04 * slow(K, .7, seed))) / CR) * ss(.3, .9, a)); g = G(seed)
    x = voice(f0, A, np.ones((1, NF)), src=db(np.array([0, -8.5, -13, -21, -26, -33, -40, -46.])), fc=2400 + 5200 * np.clip(A, 0, 1.1), p=1.3, tau=[.008, .02, .02, .02, .02, .02, .02, .02], flut=.06, seed=seed, N=8)[:n]; ph = np.cumsum(TAU * up(f0, n)) / SR; br = np.zeros(n)
    for h, w in ((1, .15), (2, .12), (3, .07), (4, .03)): z = lp(np.stack([g.standard_normal(n), g.standard_normal(n)], 1), 85, 1); z /= z.std(); br += w * (z[:, 0] * np.cos(h * ph) + z[:, 1] * np.sin(h * ph))
    da = np.maximum(np.gradient(a) * CR, 0); e = up(np.convolve(A * .8 + np.minimum(da * .07, 1.3), np.ones(30) / 30, 'same'), n); hiss = shaped(n, curve([(250, -40), (700, -12), (1700, -3), (3300, 0), (6000, -6), (11000, -20), (16000, -34)]), seed + 3); hiss /= hiss.std(); return x + br * up(A, n) * .6 * air + hiss * e * .055 * air
def r_stars():
    """she looks up, and somebody far away or very near plays seven notes on a flute, alone. Nothing else sounds, not even the note that is always there. The seventh arrives when the sky is full (5.1 s) and waits. Nobody is told that one is missing"""
    T = 10.2; x = washint([(.34, .40, 'D5', .80), (.74, 1.66, 'A5', 1.), (2.46, .50, 'F5', .84), (2.96, .28, 'G5', .84), (3.24, 1.20, 'D5', .88), (4.60, .50, 'F5', .90), (5.10, 4.1, 'A5', 1.)], T, 501, vc=17)
    k = np.arange(len(x)) / SR; x *= np.interp(k, [0, 5.1, 6.0, 7.3, 9.2, T], [1, 1, .97, .80, .16, 0]); y = pan(x, -.06); b = breath_(.42, .30, 515, lo=520, hi=2300); add(y, b, .0, .020); b = breath_(.16, .11, 516, lo=560, hi=2500); add(y, b, 4.44, .020)
    y = wet(y, .13, D(T), lo=1.1, hi=.8, pre=.006, build=.006, cut=11000, seed=513, low=200) + np.pad(room(y, lo=4.6, hi=2.4, pre=.09, build=.12, seed=514, low=240), ((0, 0), (0, 0)))[:D(T)] * .17      # the far shore answers
    y = ride(y, [(0, -30), (.3, -19), (.9, -16.8), (2.2, -17.4), (3.2, -17.6), (4.5, -18), (5.2, -16.8), (6.4, -17.6), (7.3, -19.2), (8.3, -25), (9.4, -38), (T, -60)], .72); reel('r_stars', y, None, 128, fo=.5); print('   loudness', [round(v, 1) for v in lufs(y, gate=False)[2::4]])
def r_moving():
    """inside her eye: the first two notes, as a heart would remember them. Four times; the fifth time only the first one, and the tear that falls is the second"""
    T = 9.0; x = ON(T); pairs = [.42, 2.12, 3.82, 5.52]; g = G(521)
    for i, t0 in enumerate(pairs + [7.02]):
        p = -.55 + 1.1 * i / 4; two = i < 4; nt = [(.05, .24, 'D5', .62)] + ([(.33, .62, 'A5', .95)] if two else []); f = washint(nt, 2.2, 523 + i, air=2.2, att=.045, rel=.34, scoop=18, vc=5)[:D(2.2)]; f = lp(f, 3600, 1); two and add(x, pan(f, p), t0 - .05, .30)
        if not two: f = f[:D(.34)] * np.interp(np.arange(D(.34)) / SR, [0, .2, .33], [1, 1, 0]); add(x, pan(f, p), t0 - .05, .30); add(x, pan(heart_(7)[:D(.27)] * np.linspace(1, 0, D(.27)) ** .5, 0), t0 - .012, .30); continue
        for q, dt, v in [('D4', 0, .34), ('A4', .28, .42)]: w = norm(piano(q, 531 + i, 2.6), -4); add(x, pan(lp(w, 1500, 1), p * .7), t0 + dt, v * .55); add(x, pan(norm(mallet(m(q) + 12, 535 + i, 1.1), -6), p), t0 + dt, v * .30)
        add(x, pan(heart_(3 + i), 0), t0 - .012, .30)
    y = wet(x, .30, D(T), lo=2.2, hi=1.3, pre=.012, build=.02, seed=525, low=160); y = ride(y, [(0, -30), (T, -28)], .55, 1.2); y = y * db(-27.2 - lufs3(y, 2., 7.2)); reel('r_moving', y, None, 96); print('   loudness', [round(v, 1) for v in lufs(y, gate=False)[2::4]])
def r_tear():
    """one drop, one note: the A her heart was still missing; the silence around it turns out to be enormous"""
    T = 6.6; x = ON(T); add(x, pan(drop1(880, 531), 0), 0, .62); add(x, pan(drop1(1318.5, 533, .018, .028), .22), .128, .085); add(x, pan(drop1(1760, 535, .012, .018), -.25), .196, .035); d = ON(T); d += x
    for p, t0, a, g_ in (('A5', .02, .03, .20), ('A4', .05, .25, .20), ('E6', .10, .2, .055)): add(d, st(norm(glass(p, 537 + int(a * 99), 4.6, a), -6)), t0, g_)
    n = D(4); t = np.arange(n) / SR; add(d, pan((np.sin(TAU * 55 * t) + .5 * np.sin(TAU * 110 * t)) * (t / .5) * np.exp(1 - t / .5) * .5, 0), .03, .22); reel('r_tear', wet(d, .62, D(T), lo=5.6, hi=2.8, pre=.05, build=.10, seed=539), -23, 96)
def r_turn():
    """the sky turns once about its centre, and the ground under it climbs from 40 to 120 Hz. Thirteen decibels in three seconds and a half, every string drawn into the A; whoever cuts it, cuts it on the unison, at its loudest"""
    T = 4.3; E_ = 3.45; x = ON(T); g = G(541); src = ['D3', 'F3', 'G3', 'D4', 'F4', 'G4', 'C5', 'D5', 'F5', 'G5', 'C6', 'D6', 'F6', 'G6']; to = ['A3', 'A3', 'A3', 'A4', 'A4', 'A4', 'A4', 'A4', 'A5', 'A5', 'A5', 'A5', 'A6', 'A6']; t = np.linspace(0, 1, 24)
    for i, (a, b) in enumerate(zip(src, to)):
        e = ss(0, 1, t ** 1.25); f = [(q * E_, hz(a) * (hz(b) / hz(a)) ** w * 2 ** (g.normal(0, 5) / 1200)) for q, w in zip(t, e)] + [(T, hz(b))]; y = glide_(f, [(0, 0), (.25 + .05 * i, .10), (1.6, .30), (E_ - .1, 1), (T, 1.1)], T, 543 + i, fc=1500 + 180 * i); k = np.arange(len(y)) / SR; w = np.cumsum(.16 + 1.25 * ss(.3, E_, k)) / SR; add(x, pan(y, .92 * np.sin(TAU * w + i * TAU / 14) * (1 - .5 * ss(E_ - .5, E_, k))), 0, (440 / hz(b)) ** .35)
    x = x / np.abs(x).max() * .6; n = len(x); k = np.arange(n) / SR; z = np.stack([svf(noise(n, 561 + q), 400 * 2 ** (3.2 * np.clip(k / E_, 0, 1) ** 1.4), 2.2, 1) for q in range(2)], 1); x += z / z.std() * .018 * (np.clip(k / E_, 0, 1.1) ** 2.4)[:, None]; s = ON(T); sky(s, [(0, 3), (1.5, 14), (E_, 46), (T, 46)], STAR, 563, .03, T=T - .1); x += s * np.clip(k / E_, 0, 1)[:, None] ** 1.2; x = wet(x, .30, n, lo=3.0, hi=1.8, pre=.02, build=.05, seed=565); x = ride(x, [(0, -27.5), (.5, -27), (E_, -15.5), (T, -14)], .9)
    f = 40 * 3 ** np.clip(k / E_, 0, 1.02) ** 1.15; ph = TAU * np.cumsum(f) / SR; am = 1 + .22 * np.sin(TAU * np.cumsum(2.2 + 6.5 * np.clip(k / E_, 0, 1) ** 1.6) / SR); low = sat((np.sin(ph) + .55 * np.sin(2 * ph + .5) + .30 * np.sin(3 * ph + 1.) + .16 * np.sin(4 * ph)) * am * .6, 1.6); low = np.stack([low, low], 1); low += np.stack([lp(hp(noise(n, 567 + q), 45), 210) for q in range(2)], 1) * .5 * np.clip(k / E_, 0, 1)[:, None] ** 2; low = ride(low, [(0, -40), (.4, -31), (E_, -14.6), (T, -13)], 1.); x = x + low; reel('r_turn', ride(x, [(0, -27), (.45, -26), (1.7, -20.5), (E_, -10.6), (T, -9.6)], .95), None, 112, fo=.05)
def r_breath():
    """she draws breath and the light goes with it; the hand closes over it (from 1.6 s), the sound is shut in; then nothing for a third of a second"""
    T = 2.6; shut, dark = 1.62, 2.28; c = choir({'S': [[(0, 3.2, 'A4', 1.)], [(0, 3.2, 'E5', .7)]], 'A': [(0, 3.2, 'A4', .8)], 'T': [[(0, 3.2, 'D4', .7)], [(0, 3.2, 'A3', .8)]], 'B': [(0, 3.2, 'D3', .9)]}, 3.4, ((0, 2), (1.2, .8), (3, 0)), 7, 571, breath=.14, att=.02, dyn=((0, 1), (.5, .62), (1.4, .22), (3, .02)))[::-1][-D(2.9):]; b = st(norm(bell('A3', 573, 5.), -4))[:D(2.9)][::-1]; x = c / np.abs(c).max() * .8 + b * .28; x = wet(x, .3, len(x), lo=2., hi=1.2, build=.02, seed=575); k = np.arange(len(x)) / SR; z = np.stack([svf(noise(len(x), 577 + q), 420 * 2 ** (3. * np.clip(k / 2.0, 0, 1)), 1.3, 1) for q in range(2)], 1); x += z / z.std() * .05 * (np.clip(k / 2.2, 0, 1) ** 2.)[:, None]
    x = x[:D(T)]; k = np.arange(len(x)) / SR; fc = 18000 * (130 / 18000) ** ss(shut, dark, k); x = np.stack([svf(svf(x[:, q], fc, .75, 0), fc, .75, 0) for q in range(2)], 1); x *= (np.interp(k, [0, .5, shut, 1.95, dark, dark + .03, T], [0, .10, .8, 1, .5, 0, 0]))[:, None]; reel('r_breath', x, -19, 96, fo=.01)
def r_drop():
    """her hand opens and a ring stands there: the seven notes at once, read upwards, D A F G D F A, from 37 Hz to the A, and above the A nothing. On top the last three of them rise once more, D, F, and the A when the light leaves her hand (3.1 s). The top stays open"""
    T = 9.; x = ON(T); g1, g2 = 1.55, 3.10; x += sub(T, 104, 36.71, .12, 3.0, 1.0) * .62; x[:D(5.5)] += boom(5.5, 601, 118, 36.7, 1.1) * .42
    o = organ([(0, 4.9, p, w) for p, w in (('D3', 1.), ('A3', .9), ('F3', .5), ('G3', .42), ('D4', 1.), ('F4', .8), ('A4', 1.), ('D5', .8), ('A5', .9))], T, 'full', 603, pedal=[(0, 5.0, 'D2', 1.), (0, 5.0, 'A2', .5)]); add(x, o / np.abs(o).max() * .34, 0)
    c = choir({'S': [[(0, 5.0, 'A4', 1.)], [(0, 1.5, 'D5', .8), (g1, 1.5, 'F5', .8), (g2, 2.0, 'A5', .95)], [(0, 5.0, 'A5', .45)]], 'A': [[(0, 5.0, 'F4', .9)], [(0, 5.0, 'D4', .9)], [(0, 5.0, 'A4', .8)]], 'T': [[(0, 5.0, 'A3', 1.)], [(0, 5.0, 'G3', .6)], [(0, 5.0, 'F3', .7)]], 'B': [[(0, 5.0, 'D3', 1.)], [(0, 5.0, 'A2', .9)]]}, 8., ((0, 2), (1.5, 1.8), (g2, 2), (5, .8)), 12, 605, breath=.05, att=.05, vib=28, dyn=((0, 1), (.9, .8), (g2, .95), (4.4, .6), (5.4, .1), (8, 0)), width=1.4); add(x, c / np.abs(c).max() * .62, 0)
    mo = [(0, 1.55, 'D4', 1.), (g1, 1.55, 'F4', 1.), (g2, 2.2, 'A4', 1.1)]; w = bow(mo, 9, 607, 'cello', 2, att=.05, port=.12, vc=24, rel=.8) + bow(tr_(mo, -12), 9, 609, 'cello', 2, att=.05, port=.12, vc=20, rel=.8) + bow(tr_(mo, 12), 9, 611, 'cello', 2, att=.07, port=.12, vc=24, rel=.8) * .5; w = np.stack([w[:, 0], np.r_[np.zeros(D(.011)), w[:-D(.011), 1]]], 1); add(x, w / np.abs(w).max() * .44, 0)
    for p, t0, v, q in (('A3', 0, .50, -.1), ('A2', .004, .36, .15), ('A4', .008, .20, .3), ('D3', 0, .2, -.3), ('F3', g1, .20, -.35), ('A3', g2, .34, .2)): add(x, pan(norm(bell(p, 613 + int(v * 99), 7.5), -4), q), t0, v)
    for p, t0, v, q in (('D5', 0, .2, -.6), ('F5', g1, .2, .5), ('A5', g2, .30, 0), ('A5', .1, .22, .7), ('D6', .2, .10, -.7)): add(x, pan(norm(glass(p, 617 + int(v * 99), 5.4, .05), -5), q), t0, v)
    add(x, splash(4.5, 619, dec=1.6), 0, .045); s = ON(T); sky(s, [(0, 60), (1, 26), (3, 12), (5, 2), (6, .4)], STAR, 621, .05, T=6); x += s
    lay(x, strum(['A3', 'D4', 'F4', 'G4', 'A4', 'D5', 'F5', 'A5', 'D6', 'A6'], g2 + .02, 1.3, lambda p, s: kora(p, s) if m(p) < 84 else mallet(p, s), 623, .24, .8, 1.5)); y = wet(x, .46, D(T), lo=5.2, hi=2.8, pre=.03, build=.06, seed=625, low=70); mid = y.mean(1, keepdims=True); sd = y - mid; sd = hp(sd, 130, 2); y = mid + sd * 1.45; y = lim(peak(y, 0), -1.5, 7.5); y *= db(np.interp(np.arange(len(y)) / SR, [0, .9, 1.5, 1.7, 2.9, g2 + .1, 4.0, 4.9, 5.5, 6.0, 6.6, 7.4, T], [0, 0, -1.5, -1, -3, -1.0, -3, -7, -13, -20, -30, -44, -60]))[:, None]; reel('r_drop', y, None, 128)
def tr_(line_, k): return [(a, b, m(p) + k, v) for a, b, p, v in line_]
GO = 1.33     # s after `intro.tear`: the light leaves her hand, and it is him
def r_burst():
    """through the ring. The air goes out of the world, he hangs there for a second, and then the ground lets go of him (1.33 s)"""
    T = 8.; x = ON(T); pre = ON(GO); n = len(pre); k = np.arange(n) / SR; add(pre, splash(1.2, 629, 1400, 9000, .22), 0, .10); c = choir({'S': [[(0, 2., 'A4', 1.)], [(0, 2., 'D5', .8)]], 'A': [(0, 2., 'F4', .9)], 'T': [(0, 2., 'D4', .9)], 'B': [(0, 2., 'A3', .9)]}, 2., ((0, 2), (1.3, 0)), 8, 645, breath=.3, att=.02, dyn=((0, 1), (.5, .42), (1.33, .10), (2, 0)))[:n][::-1]; pre += c / np.abs(c).max() * .5; z = np.stack([svf(noise(n, 647 + q), 300 * 2 ** (4. * np.clip(k / 1.25, 0, 1) ** 1.3), 1.5, 1) for q in range(2)], 1); pre += z / z.std() * .10 * (np.clip(k / 1.2, 0, 1) ** 1.6)[:, None]; pre = ride(pre, [(0, -19), (.35, -21), (.9, -20.5), (1.2, -18.5), (GO, -19)], .9) * np.interp(k, [0, GO - .07, GO - .012], [1, 1, 0])[:, None]; add(x, pre, 0)
    y = ON(T - GO); y += boom(6., 631, 150, 36.7, 1.3)[:len(y)].repeat(1, 0) * .55 if len(y) <= D(6.) else np.pad(boom(6., 631, 150, 36.7, 1.3), ((0, len(y) - D(6.)), (0, 0))) * .55; y += sub(T - GO, 130, 36.71, .16, .9, .7, 1.6) * .40; add(y, splash(5., 633, 1800, 14000, 1.3), 0, .13); c = choir({'S': [[(0, 2.4, 'A4', 1.)], [(0, 2.4, 'D5', .9)], [(0, 2.4, 'A5', .6)]], 'A': [(0, 2.4, 'F4', 1.)], 'T': [(0, 2.4, 'A3', 1.)], 'B': [(0, 2.4, 'D3', 1.)]}, 5., ((0, 2), (2.4, 1)), 9, 635, att=.03, dyn=((0, 1), (.9, .6), (2.4, .18), (5, 0)), width=1.3); add(y, c / np.abs(c).max() * .46, 0)
    lay(y, strum(['D3', 'A3', 'D4', 'F4', 'G4', 'A4', 'D5', 'F5', 'G5', 'A5'], 0, .20, kora, 637, .36)); s = ON(T - GO); sky(s, [(0, 120), (.5, 60), (2, 10), (4, 1)], STAR, 639, .06, T=4); y += s; w = whoosh(1.9, [(0, 900), (.35, 4200), (1.9, 420)], .10, 649, 1.); add(y, w, 0, .22); y = lim(peak(wet(y, .34, len(y), lo=4.0, hi=2.2, build=.03, seed=641), 0), -1.5, 4.5); y *= db(np.interp(np.arange(len(y)) / SR, [0, .5, 1.2, 2.4, 4.5, T - GO], [0, 0, -2, -7, -16, -34]))[:, None]; add(x, y, GO); reel('r_burst', x, None, 112)
def hum(notes, T, seed, vow, dyn=None, air=1., sec='S', **k):
    """one throat, nobody else: it does not perform, it remembers"""
    n = D(T); K = int(T * CR) + 2; t = np.arange(K) / CR; vw = np.interp(t, *zip(*vow)); mix = np.stack([np.clip(1 - vw, 0, 1), np.clip(1 - np.abs(vw - 1), 0, 1), np.clip(vw - 1, 0, 1)], 1); P = dict(port=.12, vib=5.1, vc=17, vdel=.55, vgrow=.9, att=.13, rel=.34, dip=.10, swell=.16, drift=6, scoop=38, human=0); P.update(k); f0, a = line(notes, T, seed, **P); a = a * (1 if dyn is None else np.interp(t, *zip(*dyn)))
    x = voice(f0, a, np.stack(V[sec]), mix, fc=2000 + 5200 * np.clip(a, 0, 1.1), p=.8, src=np.ones(150), flut=.10, seed=seed)[:n]; h = sum(shaped(n, V[sec][q] * (FREQ / (FREQ + 900)), seed + 7 + q) * up(a * mix[:, q], n) for q in range(3)); x = x / np.abs(x).max(); h = h / (np.abs(h).max() + 1e-9); return x + h * .07 * air
def r_small():
    """after the silence, at the lake: one voice, quite small, has the melody again. Seven notes, and the seventh stays. The eighth is his (r_him)"""
    T = 11.; x = hum([(.10, .62, 'D4', .78), (.72, 1.95, 'A4', 1.), (2.80, .66, 'F#4', .85), (3.46, .30, 'G4', .85), (3.76, 1.55, 'D4', .85), (5.55, .66, 'F#4', .9), (6.21, 3.9, 'A4', 1.)], T, 671, ((0, 0), (.9, 1.2), (2.8, .5), (3.8, .9), (5.6, .5), (6.4, 1.4), (9, .4)), ((0, 1), (6.3, 1), (7.4, .9), (9.3, .42), (10.3, .05), (T, 0)), 1.3); y = pan(x, .04); add(y, breath_(.5, .36, 673, lo=560, hi=2300), 5.0, .02); y = wet(y, .26, D(T), lo=3.4, hi=1.9, pre=.02, build=.03, seed=675, low=160); reel('r_small', y, -24, 96, fo=.6)
def r_him():
    """HIS note: the eighth, in the throat that sang the other seven. Close and dry. A soft beginning, then it stands as long as a hand asks for it: from 1.8 s on every cycle closes on a loop of 7.2 s (man.holds), so nobody hears where it turns"""
    on, L = 1.8, 7.2; f = round(hz('B4') * L) / L; T = on + L + .5; K = int(round(T * CR)) + 2; t = np.arange(K) / CR; u = (t - on) / L; g = G(677); C = lambda n: np.sin(TAU * (n * u + g.random()))                   # n whole turns per loop
    grow = ss(.45, 1.15, t); vib = (13 + 4 * C(2) + 2.5 * C(5)) * grow * np.sin(TAU * 35 * u + .5 * C(3) + .35 * C(4) + 1.); drift = 3.4 * C(1) + 2.4 * C(3) + 1.5 * C(7) + .9 * C(13) + .8 * C(61) + .7 * C(83); c = vib + drift - 62 * np.exp(-t / .085) * (1 - ss(.5, .9, t)); f0 = f * 2 ** (c / 1200)
    k0, k1 = int(round(on * CR)), int(round((on + L) * CR)); f0 *= round(f0[k0:k1].mean() * L) / (f0[k0:k1].mean() * L)
    a = ss(0, .26, t) * (.70 + .30 * ss(.15, 1.1, t)) * (1 + .045 * C(2) + .030 * C(5) + .022 * C(11) + .012 * C(47) + .010 * C(71)); vw = .35 + 1.05 * ss(.05, .95, t) + (.13 * C(1) + .07 * C(4)) * grow; mix = np.stack([np.clip(1 - vw, 0, 1), np.clip(1 - np.abs(vw - 1), 0, 1), np.clip(vw - 1, 0, 1)], 1); n = D(T)
    x = voice(f0, a, np.stack(V['S']), mix, fc=1900 + 4700 * np.clip(a, 0, 1.1) * (1 + .06 * C(3)), p=.8, src=np.ones(150), flut=0, seed=677)[:n]; nl = D(L); ix = (np.arange(n) - D(on)) % nl; h = sum(shaped(nl, V['S'][q] * (FREQ / (FREQ + 900)), 687 + q, True)[ix] * up(a * mix[:, q], n) for q in range(3)); x = x / np.abs(x).max() + h / (np.abs(h).max() + 1e-9) * .10
    x *= (1 - ss(T - .12, T - .01, np.arange(n) / SR)); y = wet(pan(x, .03), .085, n, lo=.42, hi=.30, pre=.004, build=.003, seed=691, low=220); reel('r_him', y, -22, 112, fo=.01); man.setdefault('holds', {})['r_him'] = [on, round(on + L, 4)]; put()
def r_you():
    """strings and choir take the eighth note out of his hand, and it gets the chord it was missing from: G, with its third. It is warm for the first time. They leave room for three words 0.8 s in, and only then do they open"""
    T = 9.5; k = np.arange(D(T)) / SR; top = bow([(.02, 6.9, 'B4', 1.)], T, 679, 'cello', 2, att=.34, vc=15, rel=2., swell=.12); y = top / np.abs(top).max() * .30; w = sum(bow([(.10 + .07 * i, 6.5, p, v)], T, 681 + i, 'cello', 2, att=.7, vc=12, rel=2., swell=.1) for i, (p, v) in enumerate((('G2', .9), ('D3', .8), ('G3', .55), ('B3', .8), ('D4', .6)))); add(y, hp(w, 90) / np.abs(w).max() * np.interp(k, [0, .5, 1.9, 3.4, 5.6, 8.4, T], [.25, .45, .50, 1, .75, .1, 0])[:, None], 0, .34)
    c = choir({'S': [[(.05, 6.6, 'B4', 1.)], [(.05, 6.6, 'B4', .9)]], 'A': [[(.5, 6., 'D4', .6)], [(.5, 6., 'G4', .55)]], 'T': [(.6, 6., 'B3', .6)], 'B': [(.6, 6., 'G2', .7)]}, T, ((0, .2), (1.6, .7), (3.4, 1.7), (6., 1.), (9, .2)), 8, 683, att=.45, vib=20, dyn=((0, .55), (.5, .75), (1.9, .60), (3.3, 1.), (5.4, .8), (7.6, .12), (T, 0)), width=1.2); add(y, c / np.abs(c).max(), 0, .44); add(y, pan(norm(glass('B5', 687, 5.6, .9), -6), -.3), 1.95, .045); y *= np.interp(k, [0, .05, .45, .85, 1.85, 3.2, T], [0, .5, .9, .74, .74, 1, 1])[:, None]; reel('r_you', wet(y, .36, D(T), lo=4.6, hi=2.4, pre=.03, build=.08, seed=689, low=90), -25, 96, fo=1.)
def r_last():
    """the last sound of the work: the seventh note, a breath, the eighth"""
    T = 13.; t8 = 3.15; x = solo([(.05, 2.25, 'A4', .82), (t8, 7.0, 'B4', 1.)], T, 651, ((0, .6), (.8, 1), (2.3, .7), (t8 - .1, .8), (t8 + .8, 1), (7.5, .7), (10.6, .10), (T, 0)), vc=11, port=.3, glass_=.16)[:D(T)]; y = pan(x, -.1); y = y / np.abs(y).max() * .5; add(y, breath_(.62, .44, 655, lo=540, hi=2200), t8 - .68, .030)
    for p, a, v, q in (('B4', .9, .16, .3), ('F#5', 1.6, .05, -.5), ('B5', 2.0, .05, .5)): add(y, pan(norm(glass(p, 653 + int(a * 9), 6.5, a), -6), q), t8 + .1, v)
    add(y, pan(norm(bell('B3', 657, 7., bright=.4), -8), .1), t8 + .05, .09); reel('r_last', wet(y, .42, D(T), lo=5., hi=2.8, pre=.05, build=.12, seed=659), -23, 96, fo=1.2)
def r_gasp():
    """the world draws breath, 1.2 s, and holds it"""
    T = 1.2; c = choir({'S': [(0, 2, 'E5', .8)], 'A': [(0, 2, 'A4', 1.)], 'T': [(0, 2, 'D4', .9)], 'B': [(0, 2, 'A3', .9)]}, 2., ((0, 2), (.8, .4), (2, 0)), 7, 661, breath=.3, att=.01, dyn=((0, 1), (.3, .5), (1.2, .03), (2, 0)))[:D(T)][::-1]; k = np.arange(len(c)) / SR / T; z = np.stack([svf(noise(len(c), 663 + q), 500 * 2 ** (3.1 * k), 1.1, 1) for q in range(2)], 1); reel('r_gasp', c / np.abs(c).max() * .7 + z / z.std() * .12 * (k ** 2)[:, None], -18, 96, fo=.012)
def r_gather():
    """`eye.build`, eight bars that end in the drop: twice seven notes, first handed round, then everybody in three octaves, each time up to the A, and there is no eighth. The A swells until there is no air left"""
    Bt = S.BEAT; T = 32 * Bt - .50; x = ON(T + 2); sec_ = lambda L, t0=0.: [(a * Bt + t0, b * Bt, p, *v) for a, b, p, *v in L]; k = np.arange(len(x)) / SR; gr = lambda *q: np.interp(k, [a * Bt for a, _ in q], [b for _, b in q])[:, None]
    A_, B_ = S.th(1, 2, 0), S.th(3, 5, 4); C_, D_ = S.th(5, 6, 5.5), S.th(6, 7, 8); w = bow(sec_(S.tr(A_, -12) + S.tr(B_, 0)), T + 2, 901, 'cello', 2, port=.16, vc=20); add(x, w / np.abs(w).max(), 0, .34); w = flute(sec_(S.tr(B_, 12) + S.tr(S.th(6, 6, 8), 12)), T + 2, 903); add(x, pan(w / np.abs(w).max(), .45), 0, .26); w = bow(sec_(S.orn(D_ and S.th(6, 7, 8))), T + 2, 905, 'masenqo', 1); add(x, w / np.abs(w).max(), 0, .32)
    c = choir({'S': [sec_(S.th(1, 2, 0, v=.8) + S.th(1, 6, 16) + [(25, 6.4, 'A4', 1.1)]), sec_(S.tr(S.th(1, 6, 16), 12) + [(25, 6.4, 'A5', 1.)])], 'A': [sec_([(0, 7.8, 'A3', .5), (8, 7.6, 'D4', .6), (16, 7.8, 'D4', .8), (24, 7.4, 'D4', .9)])], 'T': [sec_(S.tr(S.th(1, 6, 16), -12) + [(25, 6.4, 'A3', 1.)]), sec_([(0, 7.8, 'F3', .5), (8, 7.6, 'A3', .6), (16, 7.8, 'A3', .8), (24, 7.4, 'G3', .9)])], 'B': sec_([(0, 7.8, 'D3', .6), (8, 7.6, 'G2', .7), (16, 7.8, 'F2', .9), (24, 7.4, 'G2', 1.)])}, T + 2, ((0, 0), (8, .7), (16, 1.8), (17.5, 2)), 9, 907, att=.07, vib=30, dyn=((0, .35), (8.3, .55), (8.7, .9), (13.4, 1.), (17.2, 1.35), (19, 0)), width=1.3); add(x, c / np.abs(c).max(), 0, .62)
    w = sum(bow(sec_(S.tr(S.th(1, 6, 16), s) + [(25, 6.6, m('A4') + s, 1.1)]), T + 2, 909 + i, 'cello', 2, port=.10, vc=26) * v for i, (s, v) in enumerate(((0, 1.), (-12, .9), (12, .6)))); add(x, w / np.abs(w).max() * gr((0, 0), (15.9, 0), (16, .8), (25, .9), (31, 1.2)), 0, .46); w = flute(sec_(S.tr(S.th(1, 6, 16), 24) + [(25, 6.5, 'A6', 1.)]), T + 2, 915); add(x, pan(w / np.abs(w).max(), -.35), 0, .16)
    f = 73.42 * 2 ** (np.clip((k / Bt - 25) / 6.5, 0, 1) ** 1.5 * (7 / 12)); ph = TAU * np.cumsum(f) / SR; l = sat(np.sin(ph) + .5 * np.sin(2 * ph) + .3 * np.sin(3 * ph), 1.5); add(x, pan(l, 0) * gr((0, 0), (24, 0), (26, .25), (31.4, 1)), 0, .30); z = np.stack([svf(noise(len(x), 917 + q), 300 * 2 ** (4.6 * np.clip(k / T, 0, 1) ** 2), 1.3, 1) for q in range(2)], 1); add(x, z / z.std() * gr((0, 0), (16, .1), (25, .35), (31.3, 1)) ** 1.5, 0, .085)
    y = wet(x, .30, D(T), lo=4.2, hi=2.4, pre=.02, build=.04, seed=919, low=90); y = ride(y, [(0, -25), (4, -21.5), (8.2, -19), (9., -16.5), (13.2, -15), (15.5, -13), (T, -11)], .75); y = lim(y, -1.5, 0.); y *= np.interp(np.arange(len(y)) / SR, [0, T - .05, T - .006], [1, 1, 0])[:, None]; reel('r_gather', y, None, 112, fo=.004)
REELS = [r_stars, r_moving, r_tear, r_turn, r_breath, r_drop, r_burst, r_small, r_him, r_you, r_last, r_gasp, r_gather]

# ------------------------------------------------------------------ five awakenings, one event each
RING = np.array([1, 2.828, 5.423, 8.77, 12.87, 17.7, 23.3])          # a free ring, struck
MAJ = ['D4', 'E4', 'F#4', 'A4', 'D5', 'E5', 'F#5', 'A5', 'D6', 'E6', 'F#6', 'A6', 'D7', 'F#7', 'A7', 'D8']          # no B: the eighth note does not exist before the Eye
def ring(f, T, seed, bright=1., beat=.9, n=7):
    g = G(seed); k = np.arange(n); fr = np.r_[f * RING[:n], f * RING[:n] + beat * (1 + .35 * k)]; a = np.r_[np.ones(n), np.ones(n) * .7] * np.tile(.9 ** k * np.r_[.8, 1., .75, .55, .4, .28, .2][:n] * bright ** k, 2); return modal(fr, a * np.where(fr < 15000, 1, 0), np.tile(6.9 / (T * np.array([1.5, 1.25, .9, .62, .42, .3, .2])[:n]), 2), T, g.uniform(-1, 1, 2 * n))
def maj_choir(T, v, seed, att=.05, each=10, notes=None, hold=3.2, width=1.3):
    nt = notes or {'S': [['F#5', .8], ['A4', 1.], ['D5', .9]], 'A': [['F#4', .9], ['A4', .8]], 'T': [['A3', 1.], ['D4', .9]], 'B': [['D3', 1.], ['A2', .9]]}; c = choir({k: [[(0, hold, p, w)] for p, w in q] for k, q in nt.items()}, T, v, each, seed, att=att, vib=28, dyn=((0, 1), (.8, .7), (hold, .45), (hold + 1.2, .05), (T, 0)), width=width); return c / np.abs(c).max()
def hit(name, x, lo, hi, w, seed, drive=3.5, width=1.25, tail=(0, 0, -2.5, -5, -10, -18), **k):
    T = len(x) / SR; y = wet(x, w, len(x), lo=lo, hi=hi, seed=seed, low=80, **k); md = y.mean(1, keepdims=True); y = md + hp(y - md, 130, 2) * width; y = lim(peak(y, 0), -1.5, drive + 1.); y *= db(np.interp(np.arange(len(y)) / SR, [0, .7, 1.6, 2.2, 4, T], tail))[:, None]; reel(name, y, None, 112, fo=1.2)
def hit_dunes():
    """a ring of light runs out of the queen's heart: skin and bronze, and the sand that it lifts passes on both sides"""
    T = 7.5; x = ON(T); x += sub(T, 120, 36.71, .10, 1.0, .9) * .5
    for i, (f, v, p) in enumerate(((41, 1., 0), (55, .8, -.35), (73.4, .65, .4), (110, .35, -.1))): add(x, pan(norm(skin(f, 3., .95, 1.5, .34, .04, .2, 1300, .012, 701 + i), -3), p), .004 * i, v * .5)
    add(x, pan(norm(ring(hz('D3'), 6.5, 705, .95, 1.1), -4), -.25), 0, .42); add(x, pan(norm(ring(hz('A3'), 6., 707, .9, 1.4), -4), .3), .003, .30); n = D(3.4); k = np.arange(n) / SR; fc = 380 * 2 ** (4.3 * np.clip(k / 1.5, 0, 1) ** .8 - 1.4 * ss(1.5, 3.4, k)); e = np.interp(k, [0, .08, 1.05, 1.6, 3.4], [0, .35, 1, .5, 0]) ** 1.5
    for q, s in ((-1, 0), (1, 1)): y = svf(noise(n, 711 + s), fc * (1 + .05 * q), 1.5, 1); add(x, pan(y / y.std() * e, q * np.interp(k, [0, .25, 1.2, 3.4], [0, .15, .95, 1.])), 0, .085)
    gr = np.stack([noiseband(D(4), 4200, 12000, 713 + q) for q in range(2)], 1); k2 = np.arange(D(4)) / SR; add(x, gr * (np.exp(-k2 / 1.3) * ss(0, .5, k2) * (.45 + .55 * np.maximum(0, np.sin(TAU * k2 / (S.BEAT / 3))) ** 2))[:, None], .8, .030); w = bow([(0, 4.5, 'D3', .9)], 6.5, 715, 'masenqo', 2, att=.04, rel=1.2) + bow([(0, 4.5, 'A3', .8)], 6.5, 717, 'masenqo', 2, att=.05, rel=1.2) + bow([(0, 4.5, 'F#4', .7)], 6.5, 719, 'masenqo', 2, att=.06, rel=1.2); add(x, w / np.abs(w).max() * .28 * np.interp(np.arange(len(w)) / SR, [0, 1, 5, 6.5], [1, .7, .2, 0])[:, None], 0); hit('hit_dunes', x, 4.2, 1.8, .36, 721, build=.05)
def hit_nave():
    """the rose becomes a sun: every pipe at once, and the panes light up one after the other from the middle outwards"""
    T = 8.; x = ON(T); x += sub(T, 100, 36.71, .12, 1.6, 1.1) * .5; x[:D(5)] += boom(5., 731, 120, 36.7, 1.)[:D(5)] * .34; o = organ([(0, 4.4, p, 1.) for p in ('D3', 'A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6')], T, 'full', 733, pedal=[(0, 4.5, 'D2', 1.), (0, 4.5, 'A2', .6)]); add(x, o / np.abs(o).max() * .52, 0); add(x, maj_choir(7., ((0, 2), (3, 1.7), (7, .6)), 735), 0, .46); g = G(737)
    for i, p in enumerate(MAJ): add(x, pan(norm(bell(p, 739 + i, 2.6, bright=.6), -5), (1 if i % 2 else -1) * min(.95, .12 + .06 * i)), .02 + .9 * (i / 15) ** 1.25, .19 * (1 - .035 * i)); add(x, pan(norm(glass(p, 741 + i, 3.4, .03), -5), (-1 if i % 2 else 1) * min(.95, .1 + .06 * i)), .05 + .9 * (i / 15) ** 1.25, .07)
    add(x, splash(5, 743, 2600, 14000, 1.7), 0, .05); hit('hit_nave', x, 7.2, 3.2, .46, 745, build=.05)
def hit_garden():
    """the tree becomes a sun: wood gives way far below, every string of the crown is swept at once, and light falls as leaves"""
    T = 8.; x = ON(T); x += sub(T, 84, 36.71, .16, 1.2, 1.2, 1.4) * .46; g = G(751)
    for i, (f, t0, v) in enumerate(((164, 0, .5), (118, .012, .6), (233, .03, .32), (92, .055, .5), (311, .07, .18))): add(x, pan(norm(modal([f, f * 1.63, f * 2.41, f * 3.9, f * 5.2], [1, .7, .5, .35, .2], [16, 26, 40, 60, 90], .6, g.uniform(-1, 1, 5)), -4), g.uniform(-.4, .4)), t0, v * .42)
    lay(x, strum(['D2', 'A2', 'D3', 'F#3', 'A3', 'D4', 'E4', 'F#4', 'A4', 'D5', 'E5', 'F#5', 'A5', 'D6', 'E6', 'F#6'], 0, .34, kora, 753, .36, .85, .8)); lay(x, strum(['A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5'], .02, .26, krar, 757, .2, .6, .8))
    w = sum(bow([(.05, 4.6, p, v)], 7.5, 761 + i, 'cello', 2, att=.16, vc=20, rel=1.6, swell=.1) for i, (p, v) in enumerate((('D2', .8), ('A2', .8), ('F#3', .9), ('D4', .9), ('A4', 1.), ('E5', .7), ('F#5', .7)))); add(x, w / np.abs(w).max() * .46 * np.interp(np.arange(len(w)) / SR, [0, .2, 1.1, 4.8, 7.5], [.5, .9, 1, .3, 0])[:, None], 0); add(x, maj_choir(7., ((0, 1.2), (1.2, 2), (7, .5)), 765, .09, 8), .01, .34); s = ON(T); sky(s, [(0, 20), (.5, 60), (1.6, 34), (4, 9), (6, 1)], MAJ[3:], 767, .075, T=6.2, bias=1.); x += s
    for i in range(14): t0 = .5 + 2.6 * g.random(); k = D(.05); e = np.arange(k) / SR; f = g.choice([2350, 2794, 3136, 3520]); add(x, pan(np.sin(TAU * np.cumsum(f * (1 + .2 * np.sin(PI * e / .05))) / SR) * np.sin(PI * e / .05) ** 1.5, g.uniform(-.95, .95)), t0, .035)
    lf = np.stack([noiseband(D(5), 3000, 9500, 769 + q) for q in range(2)], 1); k = np.arange(D(5)) / SR; add(x, lf * (ss(0, .25, k) * np.exp(-k / 1.2) * (.6 + .4 * np.sin(TAU * 2.1 * k)))[:, None], .1, .035); hit('hit_garden', x, 3.4, 1.9, .32, 771, build=.03)
def hit_sea():
    """a leviathan rises: the water is struck from below, a body goes up through four octaves, and the sea falls back"""
    T = 8.5; x = ON(T); x += sub(T, 70, 36.71, .30, 1.4, 1.3, 1.5) * .5; x[:D(3)] += boom(3., 781, 92, 32, .8)[:D(3)] * .5; w = whale([(0, 'D1', .2), (.25, 'D2', 1), (1.3, 'A2', 1), (2.5, 'D3', 1), (3.6, 'A3', .9), (4.6, 'A3', .55), (6.2, 'D3', 0)], 783, .5, (300, 700, 1500), sub=.5, bright=1900); add(x, pan(w, np.interp(np.arange(len(w)) / SR, [0, 3, 6], [-.25, .1, .35])), 0, .62)
    w = whale([(0, 'A2', 0), (.6, 'A3', .7), (2.6, 'D4', 1), (3.9, 'F#4', .8), (5.4, 'E4', 0)], 785, .25, (520, 1150, 2300), bright=2400); add(x, pan(w, .5), .7, .26); n = D(6.5); k = np.arange(n) / SR; fc = np.interp(k, [0, .9, 1.9, 4.5, 6.5], [170, 900, 4200, 1300, 500]); e = np.interp(k, [0, .1, 1.2, 1.9, 3.2, 6.5], [.5, .6, .55, 1., .42, 0]); z = np.stack([svf(noise(n, 787 + q), fc * [1, 1.13][q], .8, 1) for q in range(2)], 1); add(x, z / z.std() * (e ** 1.6)[:, None], 0, .12); s = np.stack([noiseband(D(4.5), 3600, 13000, 789 + q) for q in range(2)], 1); k = np.arange(D(4.5)) / SR; add(x, s * (ss(0, .5, k) * np.exp(-k / 1.1))[:, None], 1.35, .05); add(x, bubbles(D(6), 791, 130, 5.), .8, .55)
    add(x, maj_choir(8., ((0, .3), (2, 1.5), (4.5, 1.), (8, .2)), 793, .5, 9, {'S': [['A4', .8], ['D5', .6]], 'A': [['F#4', .7], ['A4', .7]], 'T': [['A3', .9], ['D4', .8]], 'B': [['D3', 1.], ['A2', 1.]]}, 4.6), .15, .40); w = bow([(.1, 5.2, 'D2', 1.)], 8, 795, 'cello', 2, att=.25, rel=1.6) + bow([(.1, 5.2, 'A2', .9)], 8, 797, 'cello', 2, att=.3, rel=1.6) + bow([(1.5, 3.9, 'D4', .7)], 8, 799, 'cello', 2, att=.5, rel=1.4); add(x, w / np.abs(w).max() * .30, 0); hit('hit_sea', x, 5., 2., .40, 801, build=.12, tail=(0, -2, 0, -1, -7, -16))
def hit_deep():
    """the ring rings: one strike on something the size of a world. It takes eight seconds to hear how large it is"""
    T = 9.; x = ON(T); x += sub(T, 88, 36.71, .18, 2.2, 1.6, 1.4) * .5; add(x, pan(norm(ring(73.42, 8.6, 811, 1.02, .42), -3), -.3), 0, .62); add(x, pan(norm(ring(110., 8., 813, .98, .55), -3), .35), .006, .44); add(x, pan(norm(ring(220., 7., 815, .9, .8), -4), 0), .010, .28); add(x, pan(norm(bell('A3', 817, 8.), -4), .1), .002, .34); add(x, pan(norm(ring(440., 5.5, 831, .92, 1.1), -4), -.15), .004, .34); add(x, pan(norm(bell('A4', 833, 6.), -4), -.4), .006, .30); add(x, pan(norm(bell('D5', 835, 5.), -4), .5), .012, .22); k = np.arange(D(8)) / SR
    for i, (p, v, q) in enumerate((('A4', .30, 0), ('A5', .17, .5), ('E6', .09, -.6), ('D5', .12, -.4), ('D6', .06, .6))): add(x, pan(norm(glass(p, 819 + i, 7., .9), -5), q), .25, v)
    add(x, maj_choir(8.5, ((0, 0), (2.5, 1.7), (6, .8), (8.5, 0)), 823, 1.1, 8, {'S': [['A4', 1.], ['D5', .6]], 'A': [['D4', .7], ['A4', .8]], 'T': [['A3', .9], ['D4', .8]], 'B': [['D3', 1.], ['A2', .9]]}, 5.4), .3, .34); add(x, splash(6, 825, 3200, 14000, 2.4, .003), 0, .085); hit('hit_deep', x, 9., 4.4, .50, 827, build=.2, tail=(0, 0, -1.5, -3, -7, -14))
HITS = [hit_dunes, hit_nave, hit_garden, hit_sea, hit_deep]

# ------------------------------------------------------------------ the rider's voice
VW = {'ah': (760, 1180, 2850, 3650, 4600), 'oh': (520, 900, 2780, 3600, 4500), 'oo': (400, 820, 2700, 3500, 4450), 'eh': (560, 1750, 2650, 3600, 4550), 'ae': (700, 1560, 2500, 3400, 4300)}
def sing_(p, a, b, seed, T=2.9, att=.030, scoop=0., vibr=10., br=.10, dec=.95, fc=5200, gr=0.):
    """one throat: a soft, quick beginning, the vowel opens from a to b, and it fades while it stands"""
    K = int(T * CR) + 2; t = np.arange(K) / CR; g = G(seed); e = ss(0, att, t) * (.30 * np.exp(-t / .11) + .70 * np.exp(-np.maximum(t - .1, 0) / dec)) * (1 - ss(T - .5, T - .02, t)); f0 = hz(p) * 2 ** ((scoop * np.exp(-t / .045) + gr * ss(0, .03, t) * (1 - ss(.05, .10, t)) * 1. + vibr / 100 * np.sin(TAU * 5.3 * t + g.uniform(0, 6)) * ss(.22, .9, t) + .02 * slow(K, .8, seed)) / 12); E2 = [vowel(VW[q], fg=650) for q in (a, b)]; E2 = np.stack([q / np.sqrt((q[30:600] ** 2).mean()) for q in E2]); w = ss(0, .35, t); n = (K - 1) * B
    x = sum(voice(f0 * 2 ** (c / 1200), e * v, E2, np.stack([1 - w, w], 1), fc=fc, p=1.1, src=1 / np.arange(1, 61) ** .55, flut=.07, seed=seed + i, N=60) for i, (c, v) in enumerate(((0, .62), (-5, .34), (6, .34)))); h = shaped(n, E2[1] * FREQ / (FREQ + 900), seed + 9); return x / np.abs(x).max() + h / h.std() * up(e, n) * br * .16
def song():
    """five colours of the same throat; the worlds answer in kind"""
    d = {}; P = (62, 66, 70, 74, 78, 82); mixd = lambda *q: sum(np.pad(x[:D(2.9)], (0, max(0, D(2.9) - len(x)))) * v for x, v in q); nz = lambda x: x / (np.abs(x).max() + 1e-9)
    for i, p in enumerate(P):
        K = int(2.9 * CR) + 2; t = np.arange(K) / CR; e = ss(0, .03, t) * np.exp(-t / 1.2) * (1 - ss(2.3, 2.88, t)); pure = lambda r, a, c=0: voice(np.full(K, hz(p) * r * 2 ** (c / 1200)), e, np.ones((1, NF)), src=db(np.array(a, float)), fc=12000, seed=900 + i, N=len(a))
        d[f'nave{p}'] = mixd((nz(sing_(p, 'oh', 'ah', 901 + i, fc=6200, dec=1.5)), .80), (pure(1, PRINC[:8]), .20), (pure(3, [0, -12, -20]), .05), (nz(bell(p, 903 + i, 4., bright=.3)[:D(2.9)]), .13))
        d[f'sea{p}'] = mixd((nz(sing_(p, 'oo', 'oh', 911 + i, att=.045, scoop=-1.6, vibr=16, fc=2800, dec=1.75)), .86), (pure(2, [0, -26]), .10), (pure(3, [0, -30], 4), .035), (nz(glass(p + 12, 913 + i, 2.9, .05)), .10))
        d[f'garden{p}'] = mixd((nz(sing_(p, 'eh', 'ah', 921 + i, att=.026, vibr=11, br=.2, fc=5600, dec=1.3)), .72), (nz(kora(p, 923 + i)), .34), (pure(1, [0, -14, -20, -34]), .22))
        d[f'dunes{p}'] = mixd((nz(sing_(p, 'ae', 'eh', 931 + i, att=.024, vibr=22, gr=1.5, br=.14, fc=7000, dec=1.35)), .74), (nz(bow([(0.0, 2.1, p, .8)], 2.9, 933 + i, 'masenqo', 1, att=.03, rel=.6).mean(1)) * np.exp(-np.arange(D(2.9)) / SR / .7)[:len(bow([(0.0, 2.1, p, .8)], 2.9, 933 + i, 'masenqo', 1, att=.03, rel=.6))], .30), (nz(krar(p, 935 + i)), .16))
        d[f'deep{p}'] = mixd((nz(sing_(p, 'oo', 'oh', 941 + i, att=.034, vibr=8, fc=3600, dec=1.8)), .74), (nz(sing_(p - 12, 'oh', 'oh', 943 + i, att=.05, vibr=5, fc=1800, dec=1.3)), .30), (nz(piano(p, 945 + i, 2.9)), .20), (pure(3, [0, -30], 3), .045), (pure(2, [0, -30], -2), .09))
    sprite('song', {k: norm(fade(x, .002, .12), -4) for k, x in d.items()}, 80, True)

if __name__ == '__main__':
    a = sys.argv[1:] or ['one', 'reels', 'hits', 'song']; t0 = time.time(); os.makedirs(OUT, exist_ok=True)
    if 'one' in a: one()
    for f in REELS:
        if 'reels' in a or f.__name__ in a: f()
    for f in HITS:
        if 'hits' in a or f.__name__ in a: f()
    if 'song' in a: song()
    print(f'total {sum(os.path.getsize(OUT + f) for f in os.listdir(OUT) if f.endswith(".mp3")) / 1048576:.2f} MB, {time.time() - t0:.0f} s')
