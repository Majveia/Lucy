"""LUCY audio: core DSP (numpy + numba, 48 kHz). See render.py for how it is used."""
import os, subprocess
import numpy as np, numba as nb
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve

SR = 48000; B = 64; CR = SR / B; TAU = 2 * np.pi; DF = 5.0; NF = int(24000 / DF) + 3
FREQ = np.arange(NF) * DF
PC = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

def m(x):
    """note name or number -> midi. 'Bb4' is b flat, 'B4' is b natural"""
    if not isinstance(x, str): return float(x)
    s = PC[x[0]]; i = 1
    while x[i] in '#b': s += 1 if x[i] == '#' else -1; i += 1
    return float(12 * (int(x[i:]) + 1) + s)
def hz(x): return 440.0 * 2 ** ((m(x) - 69) / 12)
def db(x): return 10 ** (x / 20)
def major(p):
    """Tizita minor -> Tizita major: F -> F#, Bb -> B"""
    p = m(p); k = round(p) % 12; return p + 1 if k in (5, 10) else p

# ------------------------------------------------------------------ kernels
@nb.njit(fastmath=True, cache=True)
def _add(f0, amp, fc, mix, envs, src, tau, lfr, lfd, ph0, p, out):
    K = f0.shape[0] - 1; N = src.shape[0]; E = envs.shape[0]
    prev = np.zeros(N); c = np.empty(B); s = np.empty(B); zr = np.empty(B); zi = np.empty(B)
    ph = 0.0; cs = np.cos(ph0); sn = np.sin(ph0); live = 0
    for k in range(K):
        a0 = f0[k]; a1 = f0[k + 1]
        for i in range(B):
            ph += TAU * (a0 + (a1 - a0) * i / B) / SR
            c[i] = np.cos(ph); s[i] = np.sin(ph); zr[i] = c[i]; zi[i] = s[i]
        if ph > 1e4: ph -= TAU * np.floor(ph / TAU)
        t = (k + 1) * B / SR; A = amp[k + 1]; nm = min(N, int(20500.0 / a1) + 1); top = max(nm, live)
        if A <= 1e-7 and live == 0: continue
        live = 0
        for n in range(min(top, N)):
            g = 0.0; f = (n + 1) * a1
            if n < nm and f < 20500.0 and A > 1e-7:
                x = f / DF; j = int(x); fr = x - j; e = 0.0
                for q in range(E):
                    w = mix[k + 1, q]
                    if w > 1e-5: e += w * (envs[q, j] * (1 - fr) + envs[q, j + 1] * fr)
                r = f / fc[k + 1]; g = src[n] * e * A * (1.0 + r * r) ** (-0.5 * p)
                if tau[n] > 0: g *= 1.0 - np.exp(-t / tau[n])
                g *= 1.0 + lfd * np.sin(TAU * lfr[n] * t + ph0[n] * 3.0)
                if f > 16500.0: g *= (20500.0 - f) / 4000.0
            q0 = prev[n]
            if q0 != 0.0 or g != 0.0:
                d = (g - q0) / B; cn = cs[n]; sm = sn[n]; o = k * B
                for i in range(B): out[o + i] += (q0 + d * i) * (zi[i] * cn + zr[i] * sm)
                live = n + 1
            prev[n] = g
            for i in range(B):
                u = zr[i] * c[i] - zi[i] * s[i]; zi[i] = zr[i] * s[i] + zi[i] * c[i]; zr[i] = u
    return out

@nb.njit(fastmath=True, cache=True)
def _modal(fr, am, dec, ph, gl, n, out):
    for q in range(fr.shape[0]):
        if fr[q] > 21000 or am[q] == 0.0: continue
        xr = am[q] * np.sin(ph[q]); xi = am[q] * np.cos(ph[q]); r = np.exp(-dec[q] / SR)
        for k in range((n + B - 1) // B):
            w = TAU * fr[q] * gl[min(k, gl.shape[0] - 1)] / SR; cr = r * np.cos(w); ci = r * np.sin(w)
            for i in range(k * B, min(n, k * B + B)):
                out[i] += xr; u = xr * cr + xi * ci; xi = xi * cr - xr * ci; xr = u
            if xr * xr + xi * xi < 1e-16: break
    return out

@nb.njit(fastmath=True, cache=True)
def _svf(x, fc, res, mode, out):
    """zero-delay state variable filter, per-sample cutoff. mode 0 lp, 1 bp, 2 hp"""
    a = 0.0; b = 0.0; k = 1.0 / res
    for i in range(x.shape[0]):
        g = np.tan(np.pi * min(fc[i], 22000.0) / SR); h = 1.0 / (1.0 + g * (g + k))
        v1 = h * (a + g * (x[i] - b)); v2 = b + g * v1; a = 2 * v1 - a; b = 2 * v2 - b
        out[i] = v2 if mode == 0 else (v1 * k if mode == 1 else x[i] - k * v1 - v2)
    return out

@nb.njit(fastmath=True, cache=True)
def _env(x, at, rl):
    y = np.empty_like(x); s = 0.0; ca = np.exp(-1 / (at * SR)); cr = np.exp(-1 / (rl * SR))
    for i in range(x.shape[0]):
        v = abs(x[i]); c = ca if v > s else cr; s = c * s + (1 - c) * v; y[i] = s
    return y

# ------------------------------------------------------------------ helpers
def G(seed): return np.random.default_rng(seed)
def lp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), output='sos'), x, axis=0)
def hp(x, f, o=2): return sosfilt(butter(o, f / (SR / 2), 'highpass', output='sos'), x, axis=0)
def bp(x, a, b, o=2): return hp(lp(x, b, o), a, o)
def svf(x, fc, res=.8, mode=0):
    fc = np.broadcast_to(np.asarray(fc, float), x.shape).copy(); return _svf(x.astype(float), fc, res, {'lp': 0, 'bp': 1, 'hp': 2}[mode] if isinstance(mode, str) else mode, np.empty(len(x)))
def noise(n, seed): return G(seed).standard_normal(n)
def curve(pts, tab=FREQ):
    """(Hz, dB) points -> linear magnitude table, interpolated on a log axis"""
    f, d = zip(*pts); return db(np.interp(np.log(np.maximum(tab, 1)), np.log(f), d))
def shaped(n, table, seed, circ=False):
    """noise with the given magnitude table; circular (seamless loop) when circ"""
    N = n if circ else int(2 ** np.ceil(np.log2(n + 2048))); X = np.fft.rfft(noise(N, seed)); f = np.fft.rfftfreq(N, 1 / SR)
    return np.fft.irfft(X * np.interp(f, FREQ, table), N)[:n]
def slow(n, rate, seed):
    """control-rate smooth noise, unit rms"""
    y = sosfiltfilt(butter(2, min(rate / (CR / 2), .9), output='sos'), G(seed).standard_normal(n + 400))[200:200 + n]; return y / (y.std() + 1e-9)
def up(c, n): return np.interp(np.arange(n) / B, np.arange(len(c)), c)
def ss(a, b, x): u = np.clip((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u)
def pan(x, p): a = (np.clip(p, -1, 1) + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1)
def add(buf, x, t, g=1.0):
    i = int(round(t * SR)); 
    if i < 0: x = x[-i:]; i = 0
    j = min(len(buf), i + len(x)); 
    if j > i: buf[i:j] += x[:j - i] * g
def fade(x, a=.002, b=.02):
    x = x.copy(); na, nb_ = max(1, int(a * SR)), max(1, int(b * SR)); w = np.sin(np.linspace(0, np.pi / 2, na)) ** 2; v = np.cos(np.linspace(0, np.pi / 2, nb_)) ** 2
    if x.ndim == 2: w = w[:, None]; v = v[:, None]
    x[:na] *= w; x[-nb_:] *= v; return x
def norm(x, peak=-3.0): return x * (db(peak) / (np.abs(x).max() + 1e-12))
def st(x): return x if x.ndim == 2 else np.stack([x, x], 1) * .7071
def sat(x, d=1.5): return np.tanh(x * d) / np.tanh(d)
def body(modes, macro, seed, q=28, lo=140, hi=9000, step=1.055, rip=.75):
    """instrument body: named low modes + a statistical forest of modes above, under a macro curve"""
    g = G(seed); f = np.maximum(FREQ, 1); H = np.zeros(NF, complex)
    for F, Q, a in modes: H += a * f * f / (F * F - f * f + 1j * f * F / Q)
    F = lo
    while F < hi: 
        Fk = F * (1 + .02 * g.normal()); a = g.choice([-1, 1]) * np.exp(.45 * g.normal()) * .22; H += a * f * f / (Fk * Fk - f * f + 1j * f * Fk / (q * np.exp(.3 * g.normal()))); F *= step
    r = np.abs(H); k = np.ones(61) / 61; ref = np.convolve(np.pad(r, 30, 'edge'), k, 'valid') + 1e-6
    return (r / ref) ** rip * curve(macro)
def vowel(F, BW=(85, 105, 150, 210, 280), fg=420.):
    f = FREQ; H = np.ones(NF)
    for a, b in zip(F, BW): H = H * np.abs(1 / (1 - (f / a) ** 2 + 1j * f * b / a ** 2))
    H *= (1 + (f / 3000.) ** 2) ** 1.6 / (1 + (f / 9000.) ** 2) ** 2.2      # higher formants we do not model
    return H * (f / (f + 60)) / (1 + (f / fg) ** 2)

def voice(f0, amp, envs, mix=None, src=None, fc=9000., p=1.0, tau=0., flut=.05, seed=0, N=None):
    """one additive voice: harmonic source x (possibly morphing) resonance tables"""
    g = G(seed + 77); K = len(f0); envs = np.atleast_2d(np.asarray(envs)); live = f0[amp > 1e-6]; lo = live.min() if len(live) else 200.
    N = N or int(min(170, 19000 / lo)); n = np.arange(1, N + 1)
    src = 1. / n if src is None else np.pad(np.asarray(src, float)[:N], (0, max(0, N - len(src))))
    mix = np.ones((K, len(envs))) if mix is None else mix; fc = np.broadcast_to(np.asarray(fc, float), K).copy(); tau = np.broadcast_to(np.asarray(tau, float), N).copy()
    return _add(f0.astype(float), amp.astype(float), fc, mix.astype(float), envs, src.astype(float), tau, g.uniform(.4, 3.2, N), flut, g.uniform(0, TAU, N), p, np.zeros((K - 1) * B))
def modal(fr, am, dec, dur, ph=None, gl=None):
    fr = np.asarray(fr, float); n = int(dur * SR); ph = np.zeros(len(fr)) if ph is None else np.asarray(ph, float)
    return _modal(fr, np.asarray(am, float), np.broadcast_to(np.asarray(dec, float), fr.shape).copy(), ph, np.ones(1) if gl is None else np.asarray(gl, float), n, np.zeros(n))

def line(notes, T, seed=0, port=.07, vib=5.4, vc=18, vdel=.28, vgrow=.5, att=.08, rel=.14, dip=.3, swell=.2, drift=3.5, scoop=35, human=.01, cents=0., lead=0.35):
    """phrase -> control-rate f0 and amplitude. notes: (start s, dur s, midi, velocity)"""
    g = G(seed); K = int(T * CR) + 2; t = np.arange(K) / CR; N = sorted([(float(a[0]), float(a[1]), m(a[2]), float(a[3]) if len(a) > 3 else 1.) for a in notes]); S = [a[0] + g.normal(0, human) for a in N]
    pit = np.full(K, N[0][2]); amp = np.zeros(K); vel = np.full(K, float(N[0][3])); vd = np.zeros(K); dips = np.ones(K); i = 0; sc = np.zeros(K)
    while i < len(N):
        j = i
        while j + 1 < len(N) and N[j + 1][0] - (N[j][0] + N[j][1]) < .025: j += 1
        s, e = S[i] - lead * att, N[j][0] + N[j][1]; x = ss(s, s + att, t) * (1 - ss(e - rel * .35, e + rel * .65, t)); u = np.clip((t - s) / max(e - s, .05), 0, 1); amp += x * (1 - swell + swell * np.sin(np.pi * u ** .85))
        k0 = max(0, int((s - .03) * CR)); pit[k0:] = N[i][2]; sc[k0:] = -scoop * np.exp(-np.maximum(t[k0:] - s, 0) / .045)
        for k in range(i, j + 1):
            a = S[k]; vel += (N[k][3] - (N[k - 1][3] if k else N[0][3])) * ss(a - .03, a + .05, t)
            if k > i: d = port * (1 + .06 * abs(N[k][2] - N[k - 1][2])); w = ss(a - d * .55, a + d * .45, t); pit = pit * (1 - w) + N[k][2] * w; dips *= 1 - dip * np.exp(-((t - a) / .035) ** 2)
            v = vc * ss(a + vdel * (.5 if k > i else 1), a + vdel + vgrow, t); en = S[k + 1] if k < j else e + rel; q = (t >= a - .02) & (t < en); vd[q] = v[q]
        i = j + 1
    sm = np.ones(31) / 31; vd = np.convolve(np.pad(vd, 15, 'edge'), sm, 'valid'); ph = g.uniform(0, TAU) + np.cumsum(TAU * vib * (1 + .05 * slow(K, .8, seed + 5))) / CR
    c = vd * np.sin(ph) + drift * slow(K, .7, seed + 9) + sc + cents
    return 440 * 2 ** ((pit + c / 100 - 69) / 12), np.maximum(amp * dips * vel, 0) * (1 + .03 * slow(K, 5, seed + 3))

# ------------------------------------------------------------------ meters and files
_K1 = np.array([[1.53512485958697, -2.69169618940638, 1.19839281085285, 1., -1.69065929318241, .73248077421585], [1., -2., 1., 1., -1.99004745483398, .99007225036621]])
def kweight(x): return sosfilt(_K1, st(x) if x.ndim == 1 else x, axis=0)
def lufs(x, gate=True):
    y = kweight(x); w, h = int(.4 * SR), int(.1 * SR)
    if len(y) < w: y = np.pad(y, ((0, w - len(y)), (0, 0)))
    c = np.cumsum(np.vstack([np.zeros((1, y.shape[1])), y * y]), 0); P = ((c[w::h] - c[:-w:h][:len(c[w::h])]) / w).sum(1); L = -.691 + 10 * np.log10(P + 1e-12)
    if not gate: return L
    a = P[L > -70]; 
    if not len(a): return -99.
    r = -.691 + 10 * np.log10(a.mean()) - 10; b = P[(L > -70) & (L > r)]; return float(-.691 + 10 * np.log10(b.mean()))
def truepeak(x):
    from scipy.signal import resample_poly
    return float(20 * np.log10(np.abs(resample_poly(x, 4, 1, axis=0)).max() + 1e-12))
def save(path, x):
    import soundfile as sf; os.makedirs(os.path.dirname(path), exist_ok=True); sf.write(path, x, SR, subtype='PCM_24')
MARK, HEAD = .020, .140     # marker position and start of content, seconds
def encode(path, x, kbps):
    """mp3 with a one-sample marker so that the player can measure the codec delay itself"""
    ch = 1 if x.ndim == 1 else 2; h = np.zeros((int(HEAD * SR), ch)); h[int(MARK * SR)] = .9; y = np.vstack([h, x.reshape(-1, ch), np.zeros((2400, ch))]); assert np.abs(x).max() <= 1.0, (path, np.abs(x).max())
    os.makedirs(os.path.dirname(path), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', *(['-joint_stereo', '1'] if ch == 2 else []), '-compression_level', '0', path], input=y.astype(np.float32).tobytes(), check=True)
    return os.path.getsize(path)
