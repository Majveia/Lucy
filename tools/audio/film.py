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
STAR = ['A5', 'D6', 'E6', 'A6', 'F6', 'D7', 'E7', 'A7', 'D8', 'E8']
def r_stars():
    """the note opens: first one star, then all of them. Voices enter inside the tone; a cello says D, F and arrives on the A that was always there, when the sky is full (5.1 s)"""
    T = 17.2; x = ON(T); lit = 5.1
    c = choir({'S': [[(.5, 8.0, 'A4', .9)], [(3.5, 5.0, 'E5', .55)]], 'A': [[(1.0, 7.4, 'A4', .7)], [(2.2, 6.4, 'D4', .8)], [(lit - .1, 3.6, 'F4', .62)]], 'T': [[(2.3, 6.6, 'A3', .8)], [(2.9, 6.0, 'D4', .5)]], 'B': [[(3.0, 6.2, 'D3', .9)], [(3.9, 5.0, 'A2', .7)]]}, 11.5, ((0, 0), (2.5, .2), (lit - .2, 1.55), (6.6, 1.1), (9.5, 0)), 8, 501, breath=.09, att=.75, dyn=((0, 0), (1.2, .18), (3, .42), (lit, 1), (6.3, .74), (7.6, .25), (9.2, .05), (11, 0)))
    add(x, c / np.abs(c).max() * .62, 0); w = bow([(1.45, 1.95, 'D4', .7), (3.3, 1.9, 'F4', .85), (lit, 3.2, 'A4', 1.)], 11, 503, 'cello', 2, port=.22, att=.28, vc=17, swell=.1, rel=.9); w *= np.interp(np.arange(len(w)) / SR, [0, 1.4, lit, 6.2, 8.2, 10], [0, .45, 1, .8, .18, 0])[:, None]; add(x, w / np.abs(w).max() * .40, 0)
    low = bow([(2.6, 6.0, 'D2', .8)], 11, 505, 'cello', 2, att=1.1, vc=6, rel=1.6, swell=.1) + bow([(2.6, 6.0, 'A2', .6)], 11, 507, 'cello', 2, att=1.3, vc=8, rel=1.6, swell=.1); low *= np.interp(np.arange(len(low)) / SR, [0, 2.6, lit, 6.4, 8.6], [0, .2, 1, .7, 0])[:, None]; add(x, low / np.abs(low).max() * .34, 0)
    n = D(7); t = np.arange(n) / SR; bl = (np.sin(TAU * 36.71 * t) + .5 * np.sin(TAU * 73.42 * t + 1)) * np.exp(-((t - 2.6) / 1.15) ** 2); add(x, pan(bl, 0), lit - 2.6, .20)
    s = ON(T); add(s, pan(tick(hz('A6'), 77, 1.6), -.12), 0, .24); add(s, pan(tick(hz('A5'), 78, 1.6), .45), .62, .17); add(s, pan(tick(hz('E6'), 79, 1.4), -.6), 1.05, .14); sky(s, [(1.2, 2), (2.5, 7), (4, 20), (lit, 46), (6, 30), (7.4, 8), (9.5, 1.2), (10.5, .2)], STAR, 509, .068, T=10.5); x += s
    a = np.stack([noiseband(D(9), 2600, 9500, 511 + q) for q in range(2)], 1) * np.interp(np.arange(D(9)) / SR, [0, 2, lit, 6.3, 8.6], [0, .05, 1, .5, 0])[:, None] ** 1.6; add(x, a, 0, .010); y = wet(x, .55, D(T), lo=6.8, hi=3.0, pre=.045, build=.14, seed=513)
    b = breath_(1.9, .55, 515, lo=430, hi=1700); add(y, b, 10.55, .0052); b = breath_(1.05, .78, 517, lo=620, hi=2500); add(y, b, 14.05, .0048); reel('r_stars', y, -17.5, fo=.3)
def r_moving():
    """one light moves: the last quarter of the sentence, A D E F E, from left to right, and it is left open. Then, once, her heart"""
    T = 9.0; x = solo([(0., 1.25, 'A4', .55), (1.25, 1.35, 'D5', .9), (2.6, 1.15, 'E5', .95), (3.75, 1.2, 'F5', 1.), (4.95, 1.35, 'E5', .7)], T, 521, ((0, .25), (.8, .7), (3.9, 1), (5.2, .5), (6.3, 0), (9, 0)))[:D(T)]; p = np.interp(np.arange(len(x)) / SR, [0, .6, 5.6, 9], [-.62, -.55, .55, .6]); y = pan(x, p); y = y / np.abs(y).max() * .5; y = wet(y, .42, D(T), lo=3.2, hi=1.5, pre=.02, build=.03, seed=523)
    y *= np.interp(np.arange(len(y)) / SR, [0, 5.4, 6.2, 9], [1, 1, .12, 0])[:, None]; add(y, pan(heart_(3), 0), 6.12, .55); reel('r_moving', y, -25, 96)
def r_tear():
    """one drop, one note; the silence around it turns out to be enormous"""
    T = 6.6; x = ON(T); add(x, pan(drop1(880, 531), 0), 0, .62); add(x, pan(drop1(1318.5, 533, .018, .028), .22), .128, .085); add(x, pan(drop1(1760, 535, .012, .018), -.25), .196, .035); d = ON(T); d += x
    for p, t0, a, g_ in (('A5', .02, .03, .20), ('A4', .05, .25, .20), ('E6', .10, .2, .055)): add(d, st(norm(glass(p, 537 + int(a * 99), 4.6, a), -6)), t0, g_)
    n = D(4); t = np.arange(n) / SR; add(d, pan((np.sin(TAU * 55 * t) + .5 * np.sin(TAU * 110 * t)) * (t / .5) * np.exp(1 - t / .5) * .5, 0), .03, .22); reel('r_tear', wet(d, .62, D(T), lo=5.6, hi=2.8, pre=.05, build=.10, seed=539), -23, 96)
def r_turn():
    """the sky turns once about its centre: many strings, all over the place, drawn into the one note. Whoever cuts it, cuts it on the unison"""
    T = 4.5; E_ = 3.45; x = ON(T); g = G(541); src = ['D3', 'F3', 'Bb3', 'D4', 'E4', 'F4', 'Bb4', 'D5', 'E5', 'F5', 'Bb5', 'D6', 'F6', 'E6']; to = ['A3', 'A3', 'A3', 'A4', 'A4', 'A4', 'A4', 'A4', 'A5', 'A5', 'A5', 'A5', 'A6', 'A6']; t = np.linspace(0, 1, 24)
    for i, (a, b) in enumerate(zip(src, to)):
        e = t ** 1.5 * (t * (t * 6 - 15) + 10) * 1. if 0 else ss(0, 1, t ** 1.25); f = [(q * E_, hz(a) * (hz(b) / hz(a)) ** w * 2 ** (g.normal(0, 5) / 1200)) for q, w in zip(t, e)] + [(T, hz(b))]; y = glide_(f, [(0, 0), (.35 + .05 * i, .05), (1.6, .22), (E_ - .1, 1), (T, 1.1)], T, 543 + i, fc=1500 + 180 * i); k = np.arange(len(y)) / SR; w = np.cumsum(.16 + 1.25 * ss(.3, E_, k)) / SR; add(x, pan(y, .92 * np.sin(TAU * w + i * TAU / 14) * (1 - .5 * ss(E_ - .5, E_, k))), 0, (440 / hz(b)) ** .35)
    x = x / np.abs(x).max() * .6; n = len(x); k = np.arange(n) / SR; z = np.stack([svf(noise(n, 561 + q), 400 * 2 ** (3.2 * np.clip(k / E_, 0, 1) ** 1.4), 2.2, 1) for q in range(2)], 1); x += z / z.std() * .018 * (np.clip(k / E_, 0, 1.1) ** 2.4)[:, None]; s = ON(T); sky(s, [(0, 3), (1.5, 14), (E_, 46), (T, 46)], STAR, 563, .03, T=T - .1); x += s * np.clip(k / E_, 0, 1)[:, None] ** 1.2
    n2 = D(T); t2 = np.arange(n2) / SR; x += pan(np.sin(TAU * np.cumsum(36.71 * 2 ** (ss(0, E_, t2) * 7 / 12)) / SR) * np.clip(t2 / E_, 0, 1) ** 2 * .22, 0); y = wet(x, .34, D(T), lo=3.4, hi=2., pre=.02, build=.05, seed=565); reel('r_turn', y * (np.clip(np.arange(D(T)) / SR / E_, 0, 1.05) ** 1.25)[:, None], -18, fo=.05)
def r_breath():
    """she draws breath and the light goes with it; the hand closes over it (from 1.6 s), the sound is shut in; then nothing for a third of a second"""
    T = 2.6; shut, dark = 1.62, 2.28; c = choir({'S': [[(0, 3.2, 'A4', 1.)], [(0, 3.2, 'E5', .7)]], 'A': [(0, 3.2, 'A4', .8)], 'T': [[(0, 3.2, 'D4', .7)], [(0, 3.2, 'A3', .8)]], 'B': [(0, 3.2, 'D3', .9)]}, 3.4, ((0, 2), (1.2, .8), (3, 0)), 7, 571, breath=.14, att=.02, dyn=((0, 1), (.5, .62), (1.4, .22), (3, .02)))[::-1][-D(2.9):]; b = st(norm(bell('A3', 573, 5.), -4))[:D(2.9)][::-1]; x = c / np.abs(c).max() * .8 + b * .28; x = wet(x, .3, len(x), lo=2., hi=1.2, build=.02, seed=575); k = np.arange(len(x)) / SR; z = np.stack([svf(noise(len(x), 577 + q), 420 * 2 ** (3. * np.clip(k / 2.0, 0, 1)), 1.3, 1) for q in range(2)], 1); x += z / z.std() * .05 * (np.clip(k / 2.2, 0, 1) ** 2.)[:, None]
    x = x[:D(T)]; k = np.arange(len(x)) / SR; fc = 18000 * (130 / 18000) ** ss(shut, dark, k); x = np.stack([svf(svf(x[:, q], fc, .75, 0), fc, .75, 0) for q in range(2)], 1); x *= (np.interp(k, [0, .5, shut, 1.95, dark, dark + .03, T], [0, .10, .8, 1, .5, 0, 0]))[:, None]; reel('r_breath', x, -19, 96, fo=.01)
def r_drop():
    """her hand opens and a ring stands there. Nothing but D and A, from 37 to 7000 Hz, and the one note as a bell. Then the name: D, F, and A when the light leaves her hand (3.1 s)"""
    T = 12.; x = ON(T); g1, g2 = 1.55, 3.10; x += sub(T, 104, 36.71, .12, 3.4, 1.7) * .62; x[:D(5.5)] += boom(5.5, 601, 118, 36.7, 1.1) * .42
    o = organ([(0, 5.6, p, 1.) for p in ('D3', 'A3', 'D4', 'A4', 'D5', 'A5')] + [(g1, 4.0, 'F4', .8), (g2, 2.6, 'E5', .8)], T, 'full', 603, pedal=[(0, 5.7, 'D2', 1.), (0, 5.7, 'A2', .5)]); add(x, o / np.abs(o).max() * .36, 0)
    c = choir({'S': [[(0, 5.6, 'A4', 1.)], [(0, 3.1, 'D5', .9), (g2, 2.6, 'E5', 1.)], [(0, 5.6, 'A5', .5)]], 'A': [[(0, 5.6, 'D4', 1.)], [(0, 5.6, 'A4', .8)], [(g1, 4.1, 'F4', .8)]], 'T': [[(0, 5.6, 'A3', 1.)], [(0, 5.6, 'D4', .8)]], 'B': [[(0, 5.6, 'D3', 1.)], [(0, 5.6, 'A2', .9)]]}, 8., ((0, 2), (1.5, 1.8), (g2, 2), (6, .8)), 12, 605, breath=.05, att=.05, vib=30, dyn=((0, 1), (.9, .78), (g2, .9), (5, .75), (6.2, .1), (8, 0)), width=1.35); add(x, c / np.abs(c).max() * .62, 0)
    mo = [(0, 1.55, 'D4', 1.), (g1, 1.55, 'F4', 1.), (g2, 3.0, 'A4', 1.1)]; w = bow(mo, 9, 607, 'cello', 2, att=.05, port=.12, vc=24, rel=.8) + bow(tr_(mo, -12), 9, 609, 'cello', 2, att=.05, port=.12, vc=20, rel=.8) + bow(tr_(mo, 12), 9, 611, 'cello', 2, att=.07, port=.12, vc=24, rel=.8) * .5; w = np.stack([w[:, 0], np.r_[np.zeros(D(.011)), w[:-D(.011), 1]]], 1); add(x, w / np.abs(w).max() * .44, 0)
    for p, t0, v, q in (('A3', 0, .50, -.1), ('A2', .004, .36, .15), ('A4', .008, .20, .3), ('D3', g1 * 0, .2, -.3), ('F3', g1, .22, -.35), ('A3', g2, .34, .2)): add(x, pan(norm(bell(p, 613 + int(v * 99), 7.5), -4), q), t0, v)
    for p, t0, v, q in (('D5', 0, .2, -.6), ('F5', g1, .2, .5), ('A5', g2, .26, 0), ('A5', .1, .22, .7), ('E6', .2, .12, -.7)): add(x, pan(norm(glass(p, 617 + int(v * 99), 5.4, .05), -5), q), t0, v)
    add(x, splash(4.5, 619, dec=1.6), 0, .045); s = ON(T); sky(s, [(0, 60), (1, 26), (3, 12), (6, 4), (8, .4)], STAR, 621, .05, T=8); x += s
    lay(x, strum(['A3', 'D4', 'E4', 'A4', 'D5', 'E5', 'A5', 'D6', 'E6', 'A6'], g2 + .02, 1.5, lambda p, s: kora(p, s) if m(p) < 84 else mallet(p, s), 623, .24, .8, 1.5)); y = wet(x, .5, D(T), lo=7.4, hi=3.4, pre=.03, build=.06, seed=625, low=70); mid = y.mean(1, keepdims=True); sd = y - mid; sd = hp(sd, 130, 2); y = mid + sd * 1.3; y = lim(peak(y, 0), -1.5, 7.5); y *= db(np.interp(np.arange(len(y)) / SR, [0, .9, 1.5, 1.7, 2.9, g2 + .1, 4.2, 5.4, 7.5, 10.5, T], [0, 0, -1.5, -1, -4, -1.5, -3.5, -5.5, -12, -25, -60]))[:, None]; reel('r_drop', y, None, 128)
def tr_(line_, k): return [(a, b, m(p) + k, v) for a, b, p, v in line_]
def r_burst():
    """through the ring: the name breaks, the sun is there, the floor begins"""
    T = 6.; x = ON(T); x += boom(6., 631, 150, 41, 1.3)[:D(T)] * .55; add(x, splash(5., 633, 1800, 14000, 1.3), 0, .11); c = choir({'S': [[(0, 2.4, 'A4', 1.)], [(0, 2.4, 'E5', .9)], [(0, 2.4, 'A5', .5)]], 'A': [(0, 2.4, 'D4', 1.)], 'T': [(0, 2.4, 'A3', 1.)], 'B': [(0, 2.4, 'D3', 1.)]}, 5., ((0, 2), (2.4, 1)), 9, 635, att=.03, dyn=((0, 1), (.7, .5), (2.4, .16), (5, 0)), width=1.3); add(x, c / np.abs(c).max() * .42, 0); lay(x, strum(['D3', 'A3', 'D4', 'E4', 'A4', 'D5', 'E5', 'A5'], 0, .16, kora, 637, .34)); s = ON(T); sky(s, [(0, 120), (.5, 60), (2, 10), (4, 1)], STAR, 639, .06, T=4); x += s; reel('r_burst', lim(peak(wet(x, .34, D(T), lo=4.5, hi=2.4, build=.03, seed=641), 0), -1.5, 3.), None)
def r_last():
    """the last sound of the work: the note that never ended moves up by one step, and stays there until it is night"""
    T = 13.; t0 = 2.2; x = solo([(0, t0, 'A4', .8), (t0, 8.0, 'B4', 1.)], T, 651, ((0, 0), (1.2, .8), (t0, .72), (t0 + .9, 1), (6, .8), (10.4, .12), (T, 0)), vc=12, port=.62, glass_=.16)[:D(T)]; y = pan(x, -.1); y = y / np.abs(y).max() * .5
    for p, a, v, q in (('B4', .9, .16, .3), ('F#5', 1.6, .06, -.5), ('B5', 2.0, .05, .5)): add(y, pan(norm(glass(p, 653 + int(a * 9), 6.5, a), -6), q), t0 + .15, v)
    add(y, pan(norm(bell('B3', 657, 7., bright=.4), -8), .1), t0 + .25, .10); reel('r_last', wet(y, .55, D(T), lo=7., hi=3.4, pre=.05, build=.16, seed=659), -23, 96, fo=1.2)
def r_gasp():
    """the world draws breath, 1.2 s, and holds it"""
    T = 1.2; c = choir({'S': [(0, 2, 'E5', .8)], 'A': [(0, 2, 'A4', 1.)], 'T': [(0, 2, 'D4', .9)], 'B': [(0, 2, 'A3', .9)]}, 2., ((0, 2), (.8, .4), (2, 0)), 7, 661, breath=.3, att=.01, dyn=((0, 1), (.3, .5), (1.2, .03), (2, 0)))[:D(T)][::-1]; k = np.arange(len(c)) / SR / T; z = np.stack([svf(noise(len(c), 663 + q), 500 * 2 ** (3.1 * k), 1.1, 1) for q in range(2)], 1); reel('r_gasp', c / np.abs(c).max() * .7 + z / z.std() * .12 * (k ** 2)[:, None], -18, 96, fo=.012)
REELS = [r_stars, r_moving, r_tear, r_turn, r_breath, r_drop, r_burst, r_last, r_gasp]

# ------------------------------------------------------------------ five awakenings, one event each
RING = np.array([1, 2.828, 5.423, 8.77, 12.87, 17.7, 23.3])          # a free ring, struck
MAJ = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6', 'D7']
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
    lay(x, strum(['D2', 'A2', 'D3', 'F#3', 'A3', 'B3', 'D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6'], 0, .34, kora, 753, .36, .85, .8)); lay(x, strum(['A3', 'D4', 'F#4', 'A4', 'D5', 'F#5', 'A5'], .02, .26, krar, 757, .2, .6, .8))
    w = sum(bow([(.05, 4.6, p, v)], 7.5, 761 + i, 'cello', 2, att=.16, vc=20, rel=1.6, swell=.1) for i, (p, v) in enumerate((('D2', .8), ('A2', .8), ('F#3', .9), ('D4', .9), ('A4', 1.), ('E5', .7), ('F#5', .7)))); add(x, w / np.abs(w).max() * .46 * np.interp(np.arange(len(w)) / SR, [0, .2, 1.1, 4.8, 7.5], [.5, .9, 1, .3, 0])[:, None], 0); add(x, maj_choir(7., ((0, 1.2), (1.2, 2), (7, .5)), 765, .09, 8), .01, .34); s = ON(T); sky(s, [(0, 20), (.5, 60), (1.6, 34), (4, 9), (6, 1)], MAJ[4:] + ['F#7', 'A7'], 767, .075, T=6.2, bias=1.); x += s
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
    for i, (p, v, q) in enumerate((('A4', .30, 0), ('A5', .17, .5), ('E6', .09, -.6), ('D5', .12, -.4), ('F#5', .09, .6))): add(x, pan(norm(glass(p, 819 + i, 7., .9), -5), q), .25, v)
    add(x, maj_choir(8.5, ((0, 0), (2.5, 1.7), (6, .8), (8.5, 0)), 823, 1.1, 8, {'S': [['A4', 1.], ['E5', .6]], 'A': [['F#4', .7], ['A4', .8]], 'T': [['A3', .9], ['D4', .8]], 'B': [['D3', 1.], ['A2', .9]]}, 5.4), .3, .34); add(x, splash(6, 825, 3200, 14000, 2.4, .003), 0, .085); hit('hit_deep', x, 9., 4.4, .50, 827, build=.2, tail=(0, 0, -1.5, -3, -7, -14))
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
