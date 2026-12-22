"""LUCY audio: the orchestra. Every sound is built here from physics-shaped partials and noise; nothing is sampled."""
from dsp import *

# ------------------------------------------------------------------ resonance tables
CELLO = body([(97, 14, 1.1), (178, 22, 1.5), (226, 26, 1.0), (305, 24, .8), (412, 24, .7)], [(40, -26), (65, -12), (90, -3), (110, 0), (180, 3), (240, 1), (430, 1), (650, -3), (1000, -8), (1400, -10), (2100, -5), (2600, -7), (3400, -15), (5000, -24), (8000, -38), (16000, -60)], 11)
MASENQO = body([(290, 9, 1.0), (430, 11, 1.8), (880, 13, 1.4), (1350, 14, 1.2)], [(100, -34), (220, -12), (330, 0), (460, 4), (700, -5), (900, 1), (1300, 3), (1900, -1), (2600, -5), (3600, -10), (5000, -18), (8000, -30), (15000, -54)], 23, q=15, step=1.09)
CALABASH = body([(118, 8, 1.6), (196, 10, 1.4), (282, 11, 1.1), (410, 12, 1.0)], [(50, -14), (90, -4), (130, 1), (280, 2), (600, 0), (1200, -1), (2500, -2), (4500, -6), (8000, -14), (16000, -30)], 31, q=13, rip=.6)
LYRE = body([(170, 9, 1.2), (330, 12, 1.4), (560, 12, 1.0)], [(70, -14), (140, -3), (320, 2), (700, 0), (1500, 1), (2800, 1), (5000, -5), (9000, -14), (16000, -30)], 37, q=16, rip=.6)
V = {  # vowels per section: oo, oh, ah
 'S': [vowel((450, 860, 2750, 3650, 4550)), vowel((540, 930, 2820, 3750, 4650)), vowel((830, 1260, 2900, 3850, 4750), fg=520)],
 'A': [vowel((390, 780, 2650, 3450, 4350)), vowel((490, 860, 2720, 3520, 4400)), vowel((740, 1150, 2780, 3620, 4500), fg=500)],
 'T': [vowel((345, 700, 2400, 2820, 3250)), vowel((440, 800, 2480, 2880, 3320)), vowel((660, 1080, 2580, 2960, 3420), fg=470)],
 'B': [vowel((310, 640, 2280, 2680, 3120)), vowel((410, 760, 2320, 2720, 3220)), vowel((610, 1010, 2420, 2820, 3320), fg=440)]}
V = {k: [t / np.sqrt((t[20:240] ** 2).mean()) for t in v] for k, v in V.items()}
SHIFT = lambda t, k: np.interp(FREQ / k, FREQ, t)
SPREAD = {'S': -.42, 'A': .30, 'T': -.18, 'B': .46}

def choir(parts, T, vow, each=6, seed=1, breath=.05, att=.16, port=.11, dyn=None, vib=26, width=1.):
    """parts: {'S': notes...}; vow: [(t, 0 oo..1 oh..2 ah)]; every singer is a separate throat"""
    n = int(T * SR); out = np.zeros((n, 2)); K = int(T * CR) + 2; t = np.arange(K) / CR; vt, vv = zip(*vow); vw = np.interp(t, vt, vv); mix = np.stack([np.clip(1 - vw, 0, 1), np.clip(1 - np.abs(vw - 1), 0, 1), np.clip(vw - 1, 0, 1)], 1); g = G(seed); dy = np.ones(K) if dyn is None else np.interp(t, *zip(*dyn))
    for sec, notes in parts.items():
        if not notes: continue
        lay = notes if isinstance(notes[0], list) else [notes]
        for li, nt in enumerate(lay):
            cnt = max(2, round(each / len(lay))); env_n = None
            for i in range(cnt):
                sd = seed * 1000 + ord(sec) * 37 + li * 211 + i * 17; k = 1 + .045 * g.normal(); envs = np.stack([SHIFT(x, k) for x in V[sec]])
                f0, a = line(nt, T, sd, port=port * g.uniform(.8, 1.3), vib=g.uniform(4.7, 6.1), vc=vib * g.uniform(.45, 1.25), vdel=g.uniform(.25, .6), vgrow=.7, att=att * g.uniform(.8, 1.5), rel=.22, dip=.18, swell=.24, drift=5, scoop=g.uniform(15, 55), human=.022, cents=g.normal(0, 6.5))
                a = a * dy; x = voice(f0, a, envs, mix, fc=2600 + 6500 * np.clip(a, 0, 1.2), p=.8, src=np.ones(150), flut=.12, seed=sd)[:n]
                p = np.clip((SPREAD[sec] + g.normal(0, .33)) * width, -.95, .95); add(out, pan(x, p), g.uniform(0, .013)); env_n = a if env_n is None else env_n + a
            hiss = sum(shaped(n, SHIFT(V[sec][q], 1.) * (FREQ / (FREQ + 900)), seed + q + 5 * li + ord(sec)) * up(env_n * mix[:, q], n) for q in range(3)); out += pan(hiss * breath * .35, SPREAD[sec] * .5)
    return out / (each ** .5) * .05

def rank(x, notes, T, ratio, amps, gain, seed, at=.05, cents=0., chiff=.5, wide=.8):
    g = G(seed); amps = db(np.array(amps, float)); N = len(amps)
    for (s, d, p, *v) in notes:
        f = hz(m(p)) * ratio * 2 ** ((cents + g.normal(0, 1.3)) / 1200)
        if f > 9000: continue
        vel = v[0] if v else 1.; low = np.clip(250 / f, .5, 2.2); L = d + .5 * low; K = int(L * CR) + 2; t = np.arange(K) / CR; a = ss(0, at * low * .4, t) * (1 - ss(d - .02, d + .07 * low + .03, t)); f0 = f * 2 ** ((9 * np.exp(-t / .03) * g.choice([-1, 1]) + 1.2 * slow(K, .5, int(g.integers(1e9)))) / 1200)
        tone = voice(f0, a, np.ones((1, NF)), src=amps, fc=14000, p=1.5, tau=at * low / np.arange(1, N + 1) ** .6, flut=.015, seed=int(g.integers(1e9)), N=N); n = len(tone)
        tab = np.exp(-(np.log(np.maximum(FREQ, 1) / (f * 3.1)) / .42) ** 2); ch = shaped(n, tab, int(g.integers(1e9))); ch /= ch.std() + 1e-9; e = np.arange(n) / SR; ch *= (np.exp(-e / (.028 * low)) * (1 - np.exp(-e / .004)) * .09 * chiff + .004 * up(a, n))
        side = (1 if round(m(p)) % 2 else -1) * wide * g.uniform(.35, .95); add(x, pan(tone + ch, side), s - at * low * .5, gain * vel * (f / 300) ** -.08)
PRINC = [0, -4, -10, -15, -19, -25, -29, -34, -38, -42, -46, -50]; GEDACKT = [0, -32, -13, -42, -25, -50, -36, -56, -44]; FLUTE8 = [0, -17, -31, -43, -52]; CELES = [0, -2, -5, -8, -11, -14, -17, -20, -23, -27, -31, -35, -39]; REED = [0, 1, 2, 1, -1, -3, -5, -7, -9, -11, -13, -15, -17, -19, -22, -25, -28, -31, -34, -37]
def organ(notes, T, reg='soft', seed=3, pedal=None):
    x = np.zeros((int(T * SR), 2))
    if reg == 'soft': R = [(1, GEDACKT, .8, .06, 0, .8), (1, CELES, .20, .11, -3, .1), (1, CELES, .20, .11, 5, .1), (2, FLUTE8, .16, .05, 1, .8)]
    elif reg == 'full': R = [(1, PRINC, .7, .035, 0, .8), (2, PRINC, .40, .025, 1, .8), (3, PRINC, .15, .02, 0, .5), (4, PRINC, .20, .018, -1, .5), (6, PRINC, .07, .015, 1, .3), (8, PRINC, .06, .012, 0, .3), (1, REED, .10, .04, 2, .2)]
    else: R = [(1, PRINC, .7, .020, 0, 1.2), (2, PRINC, .35, .016, 1, 1.2), (4, FLUTE8, .15, .012, -1, 1.)]
    for i, (r, a, g, at, c, ch) in enumerate(R): rank(x, notes, T, r, a, g, seed + i, at, c, ch)
    if pedal: rank(x, pedal, T, 1, GEDACKT, 1.0, seed + 20, .09, 0, .5, .15); rank(x, pedal, T, 2, PRINC if reg == 'full' else FLUTE8, .35, seed + 21, .06, 0, .5, .3)
    if pedal and reg == 'full': rank(x, pedal, T, 1, REED, .30, seed + 22, .05, 0, .2, .2)
    return x * .12

def bow(notes, T, seed=5, kind='cello', takes=2, noise_g=1., **k):
    n = int(T * SR); out = np.zeros((n, 2)); tab, br, nz = (CELLO, (1300, 3800), .030) if kind == 'cello' else (MASENQO, (1500, 4200), .055)
    P = dict(port=.10, vib=5.3, vc=20, att=.11, rel=.16, dip=.32, swell=.28, scoop=30) if kind == 'cello' else dict(port=.055, vib=6.2, vc=30, vdel=.16, vgrow=.3, att=.05, rel=.09, dip=.42, swell=.22, scoop=70, drift=5)
    P.update(k)
    for q in range(takes):
        f0, a = line(notes, T, seed + 100 * q, cents=[-2.5, 3][q % 2], **P); x = voice(f0, a, tab, fc=br[0] + br[1] * np.clip(a, 0, 1.1) ** 1.4, p=1.25, tau=.03, flut=.07, seed=seed + q)[:n]
        da = np.maximum(np.gradient(a) * CR, 0); e = up(a * (.55 + .45 * np.abs(np.sin(np.cumsum(np.pi * f0) / CR))) + np.minimum(da * .05, .9), n); hiss = shaped(n, tab * (FREQ / (FREQ + 500)) ** .7, seed + 31 * q) * e * nz * noise_g
        add(out, pan(x + hiss, [-.28, .30][q % 2] if takes > 1 else 0), q * .011)
    return out * .22 / takes ** .5

def flute(notes, T, seed=7, **k):
    P = dict(port=.045, vib=5.0, vc=13, vdel=.3, vgrow=.5, att=.055, rel=.10, dip=.35, swell=.25, scoop=60, drift=5); P.update(k)
    n = int(T * SR); f0, a = line(notes, T, seed, **P); tr = 1 + .13 * np.sin(np.cumsum(TAU * 5.05 * (1 + .04 * slow(len(a), .7, seed))) / CR) * ss(.2, .8, a); A = a * tr
    tone = voice(f0, A, np.ones((1, NF)), src=db(np.array([0, -13, -19, -31, -36, -46, -52.])), fc=1500 + 4200 * np.clip(A, 0, 1.1), p=1.4, tau=[.012, .02, .02, .02, .02, .02, .02], flut=.05, seed=seed, N=7)[:n]
    ph = np.cumsum(TAU * up(f0, n)) / SR; br = np.zeros(n); g = G(seed)
    for h, w in ((1, .16), (2, .10), (3, .05)): z = lp(np.stack([g.standard_normal(n), g.standard_normal(n)], 1), 90, 1); z /= z.std(); br += w * (z[:, 0] * np.cos(h * ph) + z[:, 1] * np.sin(h * ph))
    da = np.maximum(np.gradient(a) * CR, 0); e = up(np.convolve(A + np.minimum(da * .06, 1.2), np.ones(24) / 24, 'same'), n); hiss = shaped(n, curve([(200, -40), (700, -14), (1800, -4), (3500, 0), (6500, -5), (12000, -20)]), seed + 3); hiss /= hiss.std()
    x = (tone + br * up(A, n) * .55 + hiss * e * .030) * .3
    return x

def pluck(p, dur=2.6, tab=CALABASH, beta=.21, soft=3200., c0=2.2, c1=2.6e-3, c2=.6e-6, B_=4e-5, seed=1, thump=.10, buzz=0.):
    f = hz(p); g = G(seed); N = int(min(110, 17000 / f)); n = np.arange(1, N + 1); fr = f * n * np.sqrt(1 + B_ * n * n); a = np.sin(np.pi * n * beta) / n ** (1.05 - buzz) / (1 + (fr / soft) ** 2) ** .6 * np.interp(fr, FREQ, tab); de = c0 * (f / 220) ** .35 + c1 * fr + c2 * fr * fr
    k = 2 ** (.7 / 1200); x = modal(fr, a * .62, de * 1.5, dur) + modal(fr * k, a * .48, de * .62, dur, g.uniform(-.25, .25, N))
    bm = np.array([118, 196, 282, 410, 620, 905.]); x += modal(bm * g.uniform(.99, 1.01, 6), thump * np.array([1, .9, .7, .5, .35, .25]) * g.uniform(.7, 1.2, 6), np.array([24, 28, 34, 40, 55, 70.]), dur)
    nz = shaped(int(.02 * SR), curve([(300, -20), (1500, -4), (4000, 0), (9000, -10), (16000, -26)]), seed) ; nz *= np.exp(-np.arange(len(nz)) / (.0028 * SR)); x[:len(nz)] += nz / np.abs(nz).max() * thump * .8
    return fade(x, .0004, .25)
def kora(p, seed=1): return pluck(p, 2.4, CALABASH, .21, 3000, seed=seed)
def krar(p, seed=1): return pluck(p, 2.0, LYRE, .13, 6200, 2.6, 2.2e-3, .55e-6, 9e-5, seed, .07, .12)
def piano(p, seed=1, dur=5.):
    f = hz(p); g = G(seed); N = int(min(60, 9000 / f)); n = np.arange(1, N + 1); fr = f * n * np.sqrt(1 + 3.2e-4 * n * n); a = np.exp(-fr / 1050.) * (1 / n ** .35) * (1 - .75 * np.exp(-f * n / 90.)) * np.abs(np.sin(np.pi * n / 7.6)) ** .6; de = .42 + (f / 440) * .5 + 1.5e-3 * fr
    x = sum(modal(fr * 2 ** (c / 1200), a * w, de * q, dur, g.uniform(-.3, .3, N)) for c, w, q in ((-.7, .4, 2.6), (.2, .34, .75), (.9, .26, .6))); x += modal([92, 148, 236, 371], np.array([.05, .05, .035, .02]), [30, 36, 44, 60], dur); return fade(x, .003, .8)
def glass(p, seed=1, dur=6.5, at=.42):
    f = hz(p); K = int(dur * CR) + 2; t = np.arange(K) / CR; a = ss(0, at, t) * (1 - ss(dur - 2.6, dur - .05, t)) * (1 + .10 * slow(K, 3.5, seed) + .06 * np.sin(TAU * 4.3 * t)); f0 = f * 2 ** (1.4 * slow(K, .4, seed + 1) / 1200); n = (K - 1) * B
    x = voice(f0, a, np.ones((1, NF)), src=db(np.array([0, -27, -38, -50.])), fc=9000, seed=seed, N=4) + .4 * voice(f0 * 2 ** (1.6 / 1200), a, np.ones((1, NF)), src=db(np.array([0, -30, -44, -60.])), fc=9000, seed=seed + 2, N=4)
    fr = shaped(n, np.exp(-(np.log(np.maximum(FREQ, 1) / (f * 1.01)) / .05) ** 2) + .015 * np.exp(-(np.log(np.maximum(FREQ, 1) / 5200) / .5) ** 2), seed + 4); return fade((x + fr / fr.std() * up(a, n) * .035) * .5, .01, .05)
def bell(p, seed=1, dur=7., third=1.25, bright=1.):
    f = hz(p); g = G(seed); R = np.array([.5, 1, third, 1.5, 2, 2.52, 2.66, 3.01, 4.03, 5.12, 6.3, 7.6, 9.0]); a = np.array([.55, .7, .55, .3, 1., .35, .3, .45, .4, .3, .22, .15, .1]) * np.exp(-np.arange(13) * .12 * (1 - bright)); d = 6.9 / np.array([dur * 1.4, dur, dur * .8, dur * .55, dur * .55, dur * .35, dur * .33, dur * .3, dur * .22, dur * .15, dur * .11, dur * .08, dur * .06])
    b = 1 + g.uniform(.0004, .0014, 13); x = modal(f * R, a * .6, d, dur) + modal(f * R * b, a * .5, d * 1.05, dur, g.uniform(-1, 1, 13)); n = int(.012 * SR); x[:n] += shaped(n, curve([(500, -20), (2500, 0), (7000, -6), (15000, -24)]), seed) * np.exp(-np.arange(n) / 90.) * .05; return fade(x, .0006, 1.2)
def mallet(p, seed=1, dur=1.3):
    f = hz(p); g = G(seed); x = modal([f, f * 3.98, f * 9.9, f * 2.76], [1, .22, .06, .05], [5.2, 17, 45, 30], dur, g.uniform(-.2, .2, 4)); n = int(.006 * SR); x[:n] += shaped(n, curve([(400, -8), (1800, 0), (5000, -10), (12000, -30)]), seed) * np.exp(-np.arange(n) / 60.) * .07; return fade(x, .0006, .2)

# ------------------------------------------------------------------ skins, hands, metal
MEM = np.array([1, 1.593, 2.135, 2.295, 2.653, 2.917, 3.155, 3.5, 3.598, 3.652, 4.06, 4.154, 4.61, 5.13, 5.6, 6.2])
def skin(f, dur, center=1., t60=.8, bend=.22, bt=.035, slap=.2, sf=1800, sd=.006, seed=1, hard=1.):
    g = G(seed); ax = np.array([1, 0, 0, 1, 0, 0, 0, .3, 1, 0, 0, 0, .2, 0, 0, .3]); a = (ax * center + (1 - center) * .8 + .10) / MEM ** (1.35 - .4 * hard); a[0] *= .35 + .65 * center; de = 6.9 / t60 * MEM ** 1.25 * np.r_[1, np.full(15, 1.6)]
    K = int(dur * CR) + 2; t = np.arange(K) / CR; gl = 1 + bend * np.exp(-t / bt); x = modal(f * MEM * g.uniform(.985, 1.015, 16), a * g.uniform(.8, 1.2, 16), de, dur, g.uniform(-.5, .5, 16), gl); n = len(x); e = np.arange(n) / SR
    s = shaped(n, curve([(80, -20), (sf * .5, -3), (sf, 0), (sf * 2.4, -9), (sf * 6, -30)]), seed); x += s / s.std() * slap * np.exp(-e / sd) * (1 - np.exp(-e / .0004)); return fade(x, .0005, .06)
def kick(big=False, seed=1):
    dur = .85 if big else .55; n = int(dur * SR); t = np.arange(n) / SR; fe, a1, a2 = (38.5, 120, 1300) if big else (47., 105, 1000); f = fe + a1 * np.exp(-t / (.034 if big else .027)) + a2 * np.exp(-t / .0032); x = np.sin(TAU * np.cumsum(f) / SR); a = np.where(t < .055, 1, np.exp(-(t - .055) / (.19 if big else .105))); x = sat(x * a, 2.4 if big else 1.7)
    c = shaped(n, curve([(800, -18), (3000, 0), (7000, -4), (14000, -20)]), seed); x += c / c.std() * np.exp(-t / .0016) * (.16 if big else .10); th = bp(noise(n, seed + 1), 160, 420); x += th / th.std() * np.exp(-t / .016) * .06; return fade(norm(lp(x, 13000), -1.5), .0003, .08)
def clap(seed=1, hands=9, spread=.013, dur=.42):
    g = G(seed); n = int(dur * SR); out = np.zeros((n, 2))
    for i in range(hands):
        f = g.uniform(850, 1900); L = int(.09 * SR); e = np.arange(L) / SR; x = noise(L, seed * 50 + i); x = bp(x, f * .72, f * 1.5, 1) + .5 * bp(x, f * 2.2, f * 3.8, 1) + .16 * hp(x, 5500, 1); x *= np.exp(-e / g.uniform(.006, .013)) * (1 - np.exp(-e / .0003)); t0 = abs(g.normal(0, spread)); add(out, pan(x, g.uniform(-.75, .75)), t0, g.uniform(.6, 1)); add(out, pan(lp(x, 5000), g.uniform(-.9, .9)), t0 + g.uniform(.012, .034), .25)
    return fade(norm(out, -3), .0003, .1)
def shake(seed=1, dur=.16, at=.012, dc=.035, f=6800, grains=260):
    g = G(seed); n = int(dur * SR); x = np.zeros(n); t = np.abs(g.gamma(2., dc / 2., grains)) + g.uniform(0, at, grains)
    for q in t:
        i = int(q * SR)
        if i < n: x[i] += g.normal() * np.exp(-q / dc * .4)
    x = bp(x, f * .55, f * 1.75, 1) + .25 * bp(x, 2300, 4200, 1); return fade(norm(x, -4), .0008, .03)
def hat(open_=False, seed=1):
    d = .30 if open_ else .07; n = int((d * 1.5) * SR); t = np.arange(n) / SR; fr = np.array([2050, 3090, 3680, 5230, 5420, 8110]) * 1.55; x = sum(np.sign(np.sin(TAU * f * t + i)) for i, f in enumerate(fr)) * .25 + noise(n, seed) * .9; return fade(norm(bp(x, 7600, 15500, 2) * np.exp(-t / (d * .30)), -4), .0004, .02)
def wood(f=820, seed=1): return fade(norm(modal([f, f * 1.52, f * 2.51, f * 4.1], [1, .5, .3, .12], [52, 70, 95, 130], .22, [0, .5, 1, 0]), -4), .0004, .05)
def drop_(f=700, seed=1, dur=.5, rise=1.9):
    n = int(dur * SR); t = np.arange(n) / SR; ph = TAU * np.cumsum(f * (1 + (rise - 1) * ss(0, .055, t))) / SR; x = np.sin(ph) * np.exp(-t / .045) * (1 - np.exp(-t / .002)); s = bp(noise(n, seed), 2500, 9000) * np.exp(-t / .008) * .08; return fade(norm(x + s, -4), .0008, .05)

# ------------------------------------------------------------------ sea and sky
def whale(pts, seed=1, rough=.35, fmt=(420, 900, 1900), sub=.0, air=.02, bright=1700):
    """pts: (time s, midi, amp) contour; glides are eased"""
    T = pts[-1][0]; K = int(T * CR) + 2; t = np.arange(K) / CR; tt, pp, aa = [np.array(q, float) for q in zip(*[(a, m(b), c) for a, b, c in pts])]; pit = np.zeros(K); amp = np.zeros(K)
    for i in range(len(tt) - 1): q = (t >= tt[i]) & (t <= tt[i + 1] + 1e-6); u = (t[q] - tt[i]) / (tt[i + 1] - tt[i]); w = u * u * (3 - 2 * u); pit[q] = pp[i] + (pp[i + 1] - pp[i]) * w; amp[q] = aa[i] + (aa[i + 1] - aa[i]) * w
    pit[t > T] = pp[-1]; pit += .10 * slow(K, 2.2, seed) + .12 * np.sin(TAU * 4.1 * t) * ss(.4, 1.4, t); f0 = 440 * 2 ** ((pit - 69) / 12); am = 1 - rough * (.5 + .5 * np.sin(np.cumsum(TAU * (19 + 7 * slow(K, 1.4, seed + 1))) / CR)) * ss(330, 130, f0)
    f = FREQ; tab = sum(w / np.sqrt(1 + ((f - c) / b) ** 2) for c, b, w in zip(fmt, (160, 260, 420), (1, .6, .25))) + .12; x = voice(f0, amp * am, tab, src=1 / np.arange(1, 41) ** 1.15, fc=bright, p=2.2, tau=.02, flut=.2, seed=seed, N=40); n = len(x)
    if sub: x += sub * voice(f0 / 2, amp * am, tab, src=1 / np.arange(1, 41) ** 1.3, fc=bright * .7, p=2.2, seed=seed + 3, N=40)
    h = shaped(n, tab * (f / (f + 700)), seed + 5); x += h / h.std() * up(amp, n) * air; return fade(norm(x, -4), .02, .1)
def loop_tone(parts, L, seed=1, width=.7):
    """seamless drone: partials (Hz, amp, wobble) quantised to the loop length"""
    n = int(round(L * SR)); g = G(seed); X = np.zeros((n // 2 + 1, 2), complex)
    for f, a, w in parts:
        for j in range(5):
            k = int(round((f * 2 ** (g.normal(0, w) / 1200)) * L)) + [0, 1, -1, 2, -2][j]; q = a * [1, .5, .5, .22, .22][j] * np.exp(1j * g.uniform(0, TAU)); th = g.uniform(-width, width); X[k, 0] += q * np.cos((th + 1) * np.pi / 4); X[k, 1] += q * np.sin((th + 1) * np.pi / 4)
    return np.fft.irfft(X * n / 2, n, axis=0)
def frozen(x, L, seed=1, win=.35):
    """turn any sound into an endless, seamless cloud with the same colour (random-phase resynthesis)"""
    n = int(round(L * SR)); w = int(win * SR); H = np.hanning(w)[:, None]; x = st(x); P = 0
    for i in range(0, max(1, len(x) - w), w // 2): P = P + np.abs(np.fft.rfft(x[i:i + w] * H[:len(x[i:i + w])], w, axis=0)) ** 2
    M = np.sqrt(P); f = np.fft.rfftfreq(n, 1 / SR); fw = np.fft.rfftfreq(w, 1 / SR); g = G(seed); out = []
    for c in range(2): out.append(np.fft.irfft(np.interp(f, fw, M[:, c]) * np.exp(1j * g.uniform(0, TAU, len(f))), n))
    y = np.stack(out, 1); mid = y.mean(1, keepdims=True); y = mid * .85 + (y - mid) * .8; return y / np.abs(y).max()
def sweep_noise(T, f, a, res=1.2, mode='bp', seed=1): n = int(T * SR); t = np.arange(n) / SR; return svf(noise(n, seed), np.interp(t, *zip(*f)), res, mode) * np.interp(t, *zip(*a))
