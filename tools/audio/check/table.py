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
P('\nvoice over everything else, 1-4 kHz, while she speaks (dB)'); N = [[float(s.split()[0]), s.split()[1]] for s in meta(D, 'film')['meta']['names'] if '_' in s]
for a, b, r in voices(D, 'film'): id_ = [n for t, n in N if t <= a + .3][-1]; w = [x for x in (voices(OLD, 'film') if OLD else []) if abs(x[0] - a) < .9]; P(f'  {id_:10s}{a:6.1f} s' + ' ' * 16 + (f'{w[0][2]:+.1f}' if w else '').rjust(12) + f'{r:+.1f}'.rjust(12))
for n in ('coda', 'wake_nave', 'wake_garden', 'wake_deep', 'talk_deep', 'talk_nave', 'talk_sea', 'talk_garden', 'talk_dunes'):
    if has(n + '.voice'): L = voices(D, n); P(f'  {n:12s} ' + ' '.join(f'{r:+.1f}' for _, _, r in L) + f'    lowest {min(r for _, _, r in L):+.1f}')
P('\ncue to sound in the film (ms; one picture at 60 Hz is 16.7)'); mu = read(D, 'film.music'); W = []
for s in meta(D, 'film')['meta']['names']:
    t, n = s.split(' ', 1)
    if n in ('intro.stars', 'intro.ripple', 'intro.drop', 'intro.tear'): e = onset(mu, float(t)); W.append(abs(e)); P(f'  {n:14s}{e:+6.1f}')
P('\nTHE AWAKENINGS        I LUFS   dBTP   stillest 1 s   the event (1 s)   lift LU   song after it   cue to sound ms')
for n in ('dunes', 'nave', 'garden', 'sea', 'deep'):
    if not has('wake_' + n): continue
    x = read(D, 'wake_' + n + ('.music' if n == 'deep' and has('wake_deep.music') else '')); dr = {'dunes': 7.56, 'nave': 6.4, 'garden': .42 * 18, 'sea': 5.32, 'deep': 3.85}[n]; dr = meta(D, 'wake_' + n)['meta'].get('hit', dr); t, S = run(x, 1.); pre = S[(t > 10.2) & (t < 9 + dr - .5)]; ev = S[(t > 9 + dr + .3) & (t < 9 + dr + 2)].max(); u = read(D, 'wake_' + n + '.music') if has(f'wake_{n}.music') else x; e = onset(u, 9 + dr); W.append(abs(e)); P(f'  {n:16s}{lufs(x):9.1f}{truepeak(x):8.1f}{pre.min():12.1f}{ev:17.1f}{ev - pre.min():13.1f}{lufs(x[int((9 + dr + 2.2) * SR):int((9 + dr + 22) * SR)]):13.1f}{e:16.1f}')
P('\nIN PLAY (asleep, near the heart, awake; the Deep with every union of awakened songs)   target -16 +- 1.5')
pl = [f'{r}_{k}' for r in ('nave', 'sea', 'garden', 'dunes') for k in ('asleep', 'half', 'awake')] + [f'hub_{k:04b}' for k in range(16)]; I = {n: (lufs(read(D, n)), truepeak(read(D, n))) for n in pl if has(n)}; P('  ' + '\n  '.join('   '.join(f'{n:13s}{I[n][0]:6.1f} LUFS {I[n][1]:5.1f} dBTP' for n in list(I)[i:i + 3]) for i in range(0, len(I), 3)))
if I: v = [a for a, _ in I.values()]; P(f'  from {min(v):.1f} to {max(v):.1f} LUFS, highest true peak {max(b for _, b in I.values()):.1f} dBTP')
P('\nHARMONY, all sixteen unions'); c = subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clash.py')], capture_output=True, text=True).stdout.split('\n'); mode = ''; cnt = {}
for l in c:
    if 'MINOR' in l or 'MAJOR' in l: mode = l.split()[0].lower()
    q = re.search(r'^\s+((?:nave|sea|garden|dunes)[\w+]*)\s+([\d.]+) ([\d.]+)\s+hard (\d+)', l)
    if q: cnt.setdefault(mode, []).append((int(q[4]), q[1]))
for k, v in cnt.items(): P(f'  {k}: {len(v)} unions and the empty one, {sum(a == 0 for a, _ in v)} without any semitone held for half a beat; worst {max(v)[0]} in 64 beats ({max(v)[1]})')
[P('  ' + l.strip()) for l in c if l.strip().startswith('major organ') or 'tune against' in l]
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
man = json.load(open(R + '/src/audio/manifest.json')); cut = []; meant = {'r_turn', 'r_breath', 'r_gasp', 'sfx/inhale', 'sfx/riser'}; cnt = 0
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
for i, n in enumerate(N): x = read(D, 'wake_' + n)[int(5 * SR):int(33 * SR)]; h = meta(D, 'wake_' + n)['meta'].get('hit', 0); panel(im, x, (50, 28 + i * 236, 1210, 192), t0=5, title=WORD[n], marks=[(9, 'the world draws breath', 'cue'), (9 + h, 'the event', 'cue'), (9 + h + 4 * 60 / 112, 'the song', 'cue')])
im.save(OUT + '/awakenings.png')
