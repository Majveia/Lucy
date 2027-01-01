#!/usr/bin/env python3
"""
table.py <dir of renders> [<dir of an older version>] : every number of the round in shots/audio/table.txt, the sheets film.png and awakenings.png, and the whole film as film.wav.
Needs: film film.voice film.music, wake_* (and .voice .music where she speaks), coda + .voice .music, places, hubs, solo_* and codec.json from render.mjs
"""
import sys, re, subprocess, contextlib, io
from sheet import *
from dsp import save
import measure
R = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')); OUT = R + '/shots/audio'; D = sys.argv[1]; OLD = sys.argv[2] if len(sys.argv) > 2 else None; o = []; P = lambda s='': (o.append(s), print(s)); has = lambda n: os.path.exists(f'{D}/{n}.f32')
def onset(x, t, hp_=700, a=.04, b=.12):
    """when does the first new energy after t arrive? ms after t"""
    for f, q in ((hp_, 8), (3000, 8), (hp_, 3), (5000, 3), (3000, 1.8), (1700, 1.5), (5000, 1.5)):
        y = (hp(x[int((t - a) * SR):int((t + b) * SR)], f, 2) ** 2).sum(1); e = np.convolve(y, np.ones(48) / 48, 'valid')[::12]; pre = e[:int(a * .8 * SR / 12)].max() + 1e-12; w = e > max(pre * q, e.max() * .02)
        if w.any(): return (np.argmax(w) * 12 + 48) / SR * 1000 - a * 1000
    return np.nan
def width(x, lo=200, hi=12000): y = bp(x, lo, hi); m = (y.sum(1) ** 2).mean() / 2; s = ((y[:, 0] - y[:, 1]) ** 2).mean() / 2; return 10 * np.log10(s / m + 1e-12)
def voices(d, n, M=None):
    v = read(d, n + '.voice'); u = read(d, n + '.music'); return [(a, b, ratio(v, u, a, b)) for a, b in phrases(v) if ((u[int(a * SR):int(b * SR)] ** 2).mean() > 1e-9)]
P('LUCY, score and sound. Everything measured on renders of the live engine (src/audio), driven by the cue list of the real film.\n'); P('THE FILM'.ljust(34) + 'before'.rjust(12) + 'now'.rjust(12)); M = meta(D, 'film')['meta']['T']; F_ = [film(OLD, 'film', 'film.voice', 'film.music', M) if OLD else None, film(D, 'film', 'film.voice', 'film.music', M)]; X = [read(OLD, 'film') if OLD else None, read(D, 'film')]; T1 = int(M['end'] * SR)
def row(n, f): P(n.ljust(34) + ''.join((f(r, x) if r else '').rjust(12) for r, x in zip(F_, X)))
row('integrated, LUFS', lambda r, x: f'{r["I"]:.1f}'); row('true peak, dBTP', lambda r, x: f'{r["TP"]:.1f}'); row('quietest 3 s, LUFS (at)', lambda r, x: f'{r["quiet"][0]:.1f} ({r["quiet"][1]:.0f} s)'); row('loudest 3 s, LUFS (at)', lambda r, x: f'{r["loud"][0]:.1f} ({r["loud"][1]:.0f} s)'); row('range, LU', lambda r, x: f'{r["LU"]:.1f}')
def inner(r, x): t, S = run(x[int(14.5 * SR):int(47 * SR)], 3.); S = S[30:-30]; return f'{S.max() - S.min():.1f}'
row('range from the stars to the fall, LU', inner); row('silence before the fall, dBFS', lambda r, x: f'{20 * np.log10(np.sqrt((x[int((M["still"] + .25) * SR):int((M["asked"] - .1) * SR)] ** 2).mean()) + 1e-9):.0f}')
q = M['DROP']; row('title: sides against middle, dB', lambda r, x: f'{width(x[int((q + .1) * SR):int((q + 3) * SR)]):.1f}'); row('eye: sides against middle, dB', lambda r, x: f'{width(x[int(32 * SR):int(36 * SR)]):.1f}'); row('title: 28-60 Hz, dBFS', lambda r, x: f'{10 * np.log10((bp(x[int((q + .1) * SR):int((q + 3) * SR)], 28, 60, 4) ** 2).sum(1).mean() + 1e-12):.1f}'); row('ride after it (64-67 s), LUFS', lambda r, x: f'{lufs(x[int(64 * SR):int(67.3 * SR)]):.1f}')
def soft(x, a, b, w=3.): t, S = run(x, w); return S[(t >= a) & (t <= b)]
mus = [read(OLD, 'film.music') if OLD and os.path.exists(f'{OLD}/film.music.f32') else None, read(D, 'film.music')]
def rowm(n, f): P(n.ljust(34) + ''.join((f(x) if x is not None else '').rjust(12) for x in mus))
P('the music without her:'); g0 = M['ignite']; rowm('stars, softest 3 s (15-21 s)', lambda x: f'{soft(x, g0 + .9, g0 + 6.9).min():.1f}'); rowm('her eye, 33-38 s, LUFS', lambda x: f'{lufs(x[33 * SR:38 * SR]):.1f}'); rowm('  of it on a phone (over 500 Hz)', lambda x: f'{lufs(hp(x[33 * SR:38 * SR], 500, 4)):.1f}')
rowm('plunge, from .. to (0.4 s)', lambda x: f'{soft(x, M["light"] + .2, M["light"] + .8, .4).mean():.0f} .. {soft(x, M["still"] - .5, M["still"] - .2, .4).max():.1f}'); lowb = lambda x, t: 10 * np.log10((bp(x[int((t - .25) * SR):int((t + .25) * SR)], 38, 125, 4) ** 2).sum(1).mean() + 1e-12); rowm('  40-120 Hz, 45 s .. 47.3 s, dBFS', lambda x: f'{lowb(x, 45.):.0f} .. {lowb(x, 47.3):.0f}')
rowm('before the flight .. launch (0.4 s)', lambda x: f'{soft(x, M["tear"] + .4, M["tear"] + 1.1, .4).min():.0f} .. {soft(x, M["tear"] + 1.3, M["tear"] + 2.6, .4).max():.0f}'); 
def na(x, a, b): u = x[int(a * SR):int(b * SR)].mean(1); n = len(u); q = np.abs(np.fft.rfft(u * np.hanning(n), n * 4)) * 4 / n; f = np.fft.rfftfreq(n * 4, 1 / SR); return 20 * np.log10(q[(f > 439.3) & (f < 440.7)].max() + 1e-9)
rowm('the held A: alone / under her, dBFS', lambda x: f'{na(x, 5.2, 7.2):.0f} / {na(x, 9., 11.2):.0f}'.rjust(12)); rowm('  while the flute plays (15-19 s)', lambda x: f'{na(x, 15, 19):.0f}')
P('\nvoice over everything else, 1-4 kHz, while she speaks (dB)'); N = [[float(s.split()[0]), s.split()[1]] for s in meta(D, 'film')['meta']['names'] if '_' in s]
for a, b, r in voices(D, 'film'): id_ = [n for t, n in N if t <= a + .3][-1]; w = [x for x in (voices(OLD, 'film') if OLD else []) if abs(x[0] - a) < .9]; P(f'  {id_:10s}{a:6.1f} s' + ' ' * 16 + (f'{w[0][2]:+.1f}' if w else '').rjust(12) + f'{r:+.1f}'.rjust(12))
for n in ('coda', 'wake_nave', 'wake_garden', 'wake_deep', 'talk_deep', 'talk_nave', 'talk_sea', 'talk_garden', 'talk_dunes'):
    if has(n + '.voice'): L = voices(D, n); P(f'  {n:12s} ' + ' '.join(f'{r:+.1f}' for _, _, r in L) + f'    lowest {min(r for _, _, r in L):+.1f}')
P('\ncue to sound in the film (ms; one picture at 60 Hz is 16.7)'); mu = read(D, 'film.music'); W = []
for s in meta(D, 'film')['meta']['names']:
    t, n = s.split(' ', 1)
    if n in ('intro.ripple', 'intro.drop', 'intro.tear'): # the stars begin inside her last word, softly, on purpose
        e = onset(mu, float(t)); W.append(abs(e)); P(f'  {n:14s}{e:+6.1f}')
P('\nTHE AWAKENINGS   before the heart   stillest 1 s   the event (1 s)   lift LU   song: bars 1-4   from bar 5   over 4 kHz it gains   dBTP   cue to sound ms'); TK = {'nave': (8, 16), 'sea': (6, 12), 'garden': (4, 16), 'dunes': (3, 16), 'deep': (4, 0)}; BT = 60 / 112
for n in ('dunes', 'nave', 'garden', 'sea', 'deep'):
    if not has('wake_' + n): continue
    x = read(D, 'wake_' + n + '.music'); dr = meta(D, 'wake_' + n)['meta']['hit']; t, S_ = run(x, 1.); pre = S_[(t > 10.2) & (t < 9 + dr - .5)]; ev = S_[(t > 9 + dr + .3) & (t < 9 + dr + 2)].max(); e = onset(x, 9 + dr); W.append(abs(e)); z = 9 + dr + TK[n][0] * BT; q = z + TK[n][1] * BT; seg = lambda a, b: x[int(a * SR):int(b * SR)]; air = lambda y: lufs(hp(y, 4000, 4)); P(f'  {n:10s}{lufs(seg(4, 8.9)):12.1f}{pre.min():17.1f}{ev:16.1f}{ev - pre.min():12.1f}' + (f'{lufs(seg(z + 2.2, q)):15.1f}{lufs(seg(q + .6, q + 12)):14.1f}{air(seg(q + .6, q + 12)) - air(seg(q - 2.2, q - .1)):+17.1f}' if n != 'deep' else ' ' * 15 + f'{lufs(seg(q, q + 12)):14.1f}' + ' ' * 17) + f'{truepeak(x):13.1f}{e:12.1f}')
if has('hub_1111'):
    P('\nTHE SILENT BAR (the Deep, all four songs): the seventh note ends on beat 24 of 32, the phrase begins again on beat 32'); x = read(D, 'hub_1111'); z = meta(D, 'hub_1111')['meta']['t0'][-1][1]; t, S_ = run(x, .2, .01); c0 = z + 24 * BT; c1 = z + 32 * BT; full = np.median(S_[(t > z + 4) & (t < c0)]); hole = S_[(t > c0) & (t < c1)]; back = t[(t > c1 - .3) & (S_ > full - 6)][0]; P(f'  song {full:.1f} LUFS; the eighth would last {c1 - c0:.2f} s; 0.5 s / 1 s / 2 s / 3 s into it: ' + ' / '.join(f'{S_[np.argmin(abs(t - c0 - k))]:.0f}' for k in (.5, 1, 2, 3)) + f' LUFS; the phrase is back {(back - c1) * 1000:+.0f} ms from the beat')
if has('climax'):
    x = read(D, 'climax'); dp = .07 + 184 * BT; t, S_ = run(x, 1.); P(f'\nTHE EYE: the last eight bars before the drop {lufs(x[int((dp - 17) * SR):int((dp - .7) * SR)]):.1f} LUFS, no air for {.94 * BT:.2f} s, the drop {S_[(t > dp + .3) & (t < dp + 8)].max():.1f} (1 s); the eighth note comes {12 * BT:.2f} s after it; the silence {20 * np.log10(np.sqrt((x[int(141.6 * SR):int(143.5 * SR)] ** 2).mean()) + 1e-9):.0f} dBFS')
    def rank_(t0, t1, pcs):
        u = x[int(t0 * SR):int(t1 * SR)].mean(1); f = np.fft.rfftfreq(len(u) * 2, 1 / SR); q = np.abs(np.fft.rfft(u * np.hanning(len(u)), len(u) * 2)); v = {p: q[(f > 440 * 2 ** ((p - 69.25) / 12)) & (f < 440 * 2 ** ((p - 68.75) / 12))].max() for p in range(62, 85)}; a = max(v[p] for p in v if p % 12 in pcs); b = max(v[p] for p in v if p % 12 not in pcs and p % 12 not in [(c + 7) % 12 for c in pcs] + [(c + 4) % 12 for c in pcs]); return 20 * np.log10(a / b)
    if has('whole'): w_ = read(D, 'whole'); P(f'  and afterwards the Deep plays it whole: {lufs(w_):.1f} LUFS, {truepeak(w_):.1f} dBTP, no silent bar any more')
    P('  how far each note of the tune stands above every other pitch between D4 and C6 that is not one of its own partials, while everybody plays (dB): ' + '  '.join(f'{k} {n} {rank_(dp + a * BT + .05, dp + (a + min(b, 2.5)) * BT - .02, [pc]):+.0f}' for k, (n, a, b, pc) in enumerate((('D', 0, 1, 2), ('A', 1, 3, 9), ('F#', 4, 1, 6), ('G', 5, .5, 7), ('D', 5.5, 2.5, 2), ('F#', 8, 1, 6), ('A', 9, 3, 9), ('B', 12, 4, 11)), 1)))
P('\nIN PLAY (asleep, near the heart, awake; the Deep with every union of awakened songs)   target: asleep about -19, near the heart about -20 (quiet before the miracle), awake and in the Deep -16 +- 1.5')
pl = [f'{r}_{k}' for r in ('nave', 'sea', 'garden', 'dunes') for k in ('asleep', 'half', 'awake')] + [f'hub_{k:04b}' for k in range(16)]; I = {n: (lufs(read(D, n)), truepeak(read(D, n))) for n in pl if has(n)}; P('  ' + '\n  '.join('   '.join(f'{n:13s}{I[n][0]:6.1f} LUFS {I[n][1]:5.1f} dBTP' for n in list(I)[i:i + 3]) for i in range(0, len(I), 3)))
if I: v = [a for a, _ in I.values()]; P(f'  from {min(v):.1f} to {max(v):.1f} LUFS, highest true peak {max(b for _, b in I.values()):.1f} dBTP')
def pulse(x):
    """attacks per second, and the strongest period between 0.25 and 3.6 s with how clear it is (0..1), from the rise of energy in 24 bands"""
    from scipy.signal import find_peaks
    u = x.mean(1); n, h = 2048, 480; w = np.hanning(n); k = (len(u) - n) // h; E = np.stack([np.abs(np.fft.rfft(u[i * h:i * h + n] * w)) for i in range(k)]); f = np.fft.rfftfreq(n, 1 / SR); e = np.geomspace(40, 14000, 25); B_ = np.stack([np.log10((E[:, (f >= a) & (f < max(b, a + 24))] ** 2).sum(1) + 1e-5) for a, b in zip(e, e[1:])], 1); fl = np.maximum(np.diff(B_, axis=0), 0).mean(1); fl = np.convolve(fl, np.ones(3) / 3, 'same'); pk, _ = find_peaks(fl, height=fl.mean() + 1.6 * fl.std(), distance=7); z = fl - np.convolve(fl, np.ones(301) / 301, 'same'); ac = np.correlate(z, z, 'full')[len(z) - 1:]; ac /= ac[0]; lag = np.arange(25, 360); j = lag[ac[25:360].argmax()]; return len(pk) / (len(u) / SR), j / 100, ac[j]
if has('nave_asleep') and has('sea_awake'):
    P('\nFIVE WORLDS, not one in five costumes (measured in the mix, 4-34 s)\n  ' + 'written as'.rjust(25) + 'chord lasts'.rjust(37) + 'attacks/s'.rjust(11) + 'strongest period'.rjust(18) + 'clear'.rjust(10) + '   lowest drum')
    for n, k, met, ch, dr_ in (('nave', 'asleep', '4/4, chords of four bars, no beat', 16, 'none'), ('nave', 'awake', '4/4, four on the floor', 16, 'kick'), ('sea', 'asleep', '6/8, a bar is three beats', 12, 'none'), ('sea', 'awake', '6/8, rolling, never a kick', 12, 'none'), ('garden', 'asleep', 'three sixteenths against 4/4', 8, 'none'), ('garden', 'awake', 'three sixteenths against 4/4', 8, 'a soft one, off the beat'), ('dunes', 'asleep', '12/8, one drone', 0, 'frame drum'), ('dunes', 'awake', '12/8, one drone', 0, 'hands on a low skin')):
        a, b, c = pulse(read(D, f'{n}_{k}')[4 * SR:34 * SR]); P(f'  {n:7s}{k:8s}{met:36s}' + (f'{ch * BT:8.1f} s' if ch else '   for ever') + f'{a:11.1f}{b:15.2f} s{c:11.2f}   {dr_}')
P('\nHARMONY: written and played layers against each other (tools/audio/check/clash.py)'); [P('  ' + l) for l in subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clash.py')], capture_output=True, text=True).stdout.strip().split('\n')]
P('\nTHE RIDER (one throat, five worlds; sprite song.mp3)     rises in ms   after 2.5 s dB   tuning, cents (worst of six)')
sg = json.load(open(R + '/src/audio/manifest.json'))['sprites']['song']; xs = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{R}/public/audio/song.mp3', '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], capture_output=True).stdout, np.float32).astype(float); z0 = int(np.abs(xs[:6000]).argmax())
for c in ('nave', 'sea', 'garden', 'dunes', 'deep'):
    up_, lv, ce = [], [], []
    for k, (a, d) in sg.items():
        if not k.startswith(c): continue
        y = xs[z0 + int(a * SR):z0 + int((a + d) * SR)]; f = 440 * 2 ** ((int(k[len(c):]) - 69) / 12); n = 192; e = np.sqrt(np.convolve(y ** 2, np.ones(n) / n, 'same')); pk = e[:int(.16 * SR)].max(); up_.append((np.argmax(e > .9 * pk) - np.argmax(e > .1 * pk)) / 48); lv.append(20 * np.log10(np.sqrt((y[int(2.35 * SR):int(2.55 * SR)] ** 2).mean()) / np.sqrt((y[int(.1 * SR):int(.3 * SR)] ** 2).mean()))); w = y[int(.5 * SR):int(1.9 * SR)]; N = 2 ** 20; S_ = np.abs(np.fft.rfft(w * np.hanning(len(w)), N)); q = np.arange(len(S_)) * SR / N; i = (q > f * .97) & (q < f * 1.03); ce.append(1200 * np.log2((q[i] * S_[i] ** 2).sum() / (S_[i] ** 2).sum() / f))
    P(f'  {c:54s}{np.mean(up_):9.0f}{np.mean(lv):17.1f}{max(ce, key=abs):18.1f}')
P('\nTIME'); sys.argv = ['grid.py', D]; b = io.StringIO()
with contextlib.redirect_stdout(b): exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid.py')).read(), {'__file__': os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid.py'), '__name__': '__main__'})
[P('  ' + l) for l in b.getvalue().strip().split('\n') if l and 'riff' not in l]; g = {k: float(v) for k, v in re.findall(r'solo_(\w+).*?on the beat\s+([+-][\d.]+)', b.getvalue()) if k != 'riff'}; P(f'  the chain itself (glue, limiter look-ahead) takes {g["kick"]:.1f} ms, the same for everything; against it: ' + ', '.join(f'{k} {v - g["kick"]:+.1f} ms' for k, v in g.items() if k != 'kick') + ' (the clap is nine pairs of hands, 13 ms apart, on purpose)' if g else ''); P(f'  worst onset error on the beat {max([abs(v - g["kick"]) for k, v in g.items() if k not in ("kick", "clap")] or [0]):.1f} ms, worst cue to sound {np.nanmax(W):.1f} ms')
if os.path.exists(D + '/codec.json'): C = json.load(open(D + '/codec.json')); z = [v['zero'] * 1000 - 20 for v in C.values()]; P(f'  codec: marker found in all {len(C)} files, {min(z):+.3f} to {max(z):+.3f} ms from where it was written; the player starts from the marker, so what is left is under {max(abs(a) for a in z):.3f} ms')
P('\nLIFE (real audio clock, headless browser)')
if has('door'): x = read(D, 'door'); P(f'  the menu opens: {lufs(x[4 * SR:int(9.9 * SR)]):.1f} LUFS -> {lufs(x[11 * SR:int(17.9 * SR)]):.1f} behind the door -> {lufs(x[19 * SR:27 * SR]):.1f}')
if has('nave_awake.low'): x = read(D, 'nave_awake.low'); P(f'  phone tier in the awake nave: {lufs(x):.1f} LUFS, {truepeak(x):.1f} dBTP (36 voices, no HRTF)')
if os.path.exists(D + '/live.json'): l = json.load(open(D + '/live.json')); P(f'  menu during a sentence: nave_1 ({l["pause"]["its_length"]} s) took {l["pause"]["nave_1_took"]} s with one second of menu; a film phrase goes on {l["phrase"]["slip_ms"]:.0f} ms from where it stopped'); P(f'  hidden tab: {l["first"]["state"]} -> {l["hidden"]["state"]} -> {l["back"]["state"]}, the beat goes on without a jump ({l["back"]["beats"]} beats in {l["back"]["awake_s"] + .29:.2f} s awake = {l["back"]["beats"] * 60 / 112:.2f} s)'); P(f'  audio clock 300 ms behind: level {l["guard"]["strain"]}, {l["guard"]["cap"]} voices instead of 96, HRTF {"on" if l["guard"]["hrtf"] else "off"}'); P(f'  no sound allowed: beat {l["refused"]["beat"]}, spectrum {l["refused"]["spectrum"]}, "Come." still takes {l["refused"]["said"]} s, errors: {len([w for w in l["warnings"] if "refused" not in w])}')
P('\nFAULTS'); tot = 0
for n in ['film', 'coda'] + ['wake_' + k for k in ('dunes', 'nave', 'garden', 'sea', 'deep')]:
    if has(n): x = read(D, n + ('.music' if has(n + '.music') else '')); lim_ = M['tear'] if n == 'film' else 1e9; k = [c for c in measure.clicks(x, 12.) if c[0] < lim_]; names = [float(s.split()[0]) for s in meta(D, n)['meta'].get('names', [])]; k = [c for c in k if not any(-.03 < c[0] - t < .06 for t in names + [9., 9 + meta(D, n)['meta'].get('hit', 1e3)])]; tot += len(k) if n in ('film', 'coda') else 0; P(f'  {n:12s} bursts above 9 kHz that no cue explains: {len(k)} {["%.2f s" % a for a, _ in k[:6]] if n in ("film", "coda") else "(drums from the song on)" if k else ""}')
man = json.load(open(R + '/src/audio/manifest.json')); cut = []; meant = {'r_turn', 'r_breath', 'r_gasp', 'r_gather', 'sfx/inhale', 'sfx/riser'}; cnt = 0
def dec(f): x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f'{R}/public/audio/{f}.mp3', '-f', 'f32le', '-ac', '2', '-ar', '48000', '-'], capture_output=True).stdout, np.float32).reshape(-1, 2); return x, int(np.abs(x[:6000, 0]).argmax())
for f, it in [(s, v) for s, v in man['sprites'].items()] + [(r, {'': v}) for r, v in man['reels'].items()] + [(s, {'': [v['at'] - man.get('head', .14) * 0 - .35, v['dur']]}) for s, v in man['stems'].items()]:
    x, z = dec(f)
    for k, (a, d) in it.items():
        y = x[z + int(a * SR):z + int((a + d) * SR)]; cnt += 1; e = 20 * np.log10(np.sqrt((y[-480:] ** 2).mean()) / (np.abs(y).max() + 1e-9) + 1e-9); n = f + ('/' + k if k else '')
        if e > -46 and n not in meant: cut.append(f'{n} {e:.0f} dB')
P(f'  tails: {cnt} sounds, cut off before they had died away: {len(cut)} {cut[:8]}   (cut on purpose: {", ".join(sorted(meant))})'); sz = sum(os.path.getsize(R + '/public/audio/' + f) for f in os.listdir(R + '/public/audio') if f.endswith('.mp3')); P(f'\nSIZE  public/audio {sz / 1048576:.2f} MB of 12')
open(OUT + '/table.txt', 'w').write('\n'.join(o) + '\n'); x = X[1]; save(OUT + '/film.wav', x[:int(84 * SR)])
H = 392; im = Image.new('RGB', (1280, 30 + H * (2 if OLD else 1)), '#0b0b12'); k = 0
for d, n in ([(OLD, 'before')] if OLD else []) + [(D, 'now')]: x = read(d, 'film'); r = F_[0] if n == 'before' else F_[1]; panel(im, x[:int(70 * SR)], (60, 34 + k * H, 1200, 330), title=f'{n}:  {r["I"]:.1f} LUFS, true peak {r["TP"]:.1f}, quietest to loudest 3 s {r["LU"]:.0f} LU.   orange 3 s, green 0.4 s, blue her voice; lines are cues', marks=marks(meta(d, 'film')), voice=read(d, 'film.voice')); k += 1
im.save(OUT + '/film.png'); N = [n for n in ('dunes', 'nave', 'garden', 'sea', 'deep') if has('wake_' + n)]; im = Image.new('RGB', (1280, 26 + len(N) * 236), '#0b0b12'); WORD = {'dunes': 'The Dust: a ring of light from the queen\'s heart', 'nave': 'The Nave: the rose becomes a sun', 'garden': 'The Garden: the tree becomes a sun', 'sea': 'The Mirror Sea: a leviathan rises', 'deep': 'The Deep: the ring rings'}
for i, n in enumerate(N): x = read(D, 'wake_' + n)[int(3 * SR):int(39 * SR)]; h = meta(D, 'wake_' + n)['meta'].get('hit', 0); panel(im, x, (50, 28 + i * 236, 1210, 192), t0=3, title=WORD[n], marks=[(9, 'the world draws breath', 'cue'), (9 + h, 'the event', 'cue'), (9 + h + TK[n][0] * BT, 'the song: melody and sub' if n != 'deep' else 'the song', 'cue')] + ([(9 + h + sum(TK[n]) * BT, 'bar 5: drums' if n != 'sea' else 'bar 5: the swell', 'cue')] if n != 'deep' else [(9 + h + 28 * BT, 'the eighth note is missing', 'say')]))
im.save(OUT + '/awakenings.png')
