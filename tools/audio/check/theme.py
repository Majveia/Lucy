#!/usr/bin/env python3
"""theme.py <dir of renders> : shots/audio/theme.png. The melody, and every place where it or a piece of it sounds. Notes come from tools/audio/score.py and the cue list; the thin white
lines are the pitch that was measured in the finished mix. Needs film.music, coda.music, climax, hub_1111 from render.mjs"""
from sheet import *
import score as S
from dsp import m
from scipy.signal import get_window
D = sys.argv[1]; OUT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../..')) + '/shots/audio/theme.png'
GOLD, MISS, INK, DIM = '#ffd36e', '#ff5c8a', '#eeeeee', '#9999aa'; COL = {'nave': '#b58cff', 'sea': '#39b6ff', 'garden': '#66e08a', 'dunes': '#ff9a3c'}; NAME = ['D', 'A', 'F', 'G', 'D', 'F', 'A', 'B']
W = 1280; rows = []; im = Image.new('RGB', (W, 2000), '#0b0b12'); d = ImageDraw.Draw(im); y = 30
def box(h, t0, t1, lo, hi, title, sub='', lines=(), grid=None, x0=44, x1=1262, labels=('D', 'F', 'A')):
    """a strip with pitch upwards and time to the right"""
    global y; y0 = y + 22; X = lambda t: x0 + (t - t0) / (t1 - t0) * (x1 - x0); Y = lambda p: y0 + h * (1 - (p - lo) / (hi - lo)); d.rectangle([x0, y0, x1, y0 + h], fill='#13121b'); d.text((x0, y0 - 4), title, fill=INK, font=F(13), anchor='lb'); d.text((x1, y0 - 4), sub, fill=DIM, font=F(11), anchor='rb')
    for p in range(int(lo), int(hi) + 1):
        n = {2: 'D', 5: 'F', 9: 'A', 11: 'B'}.get(p % 12)
        if n: d.line([(x0, Y(p)), (x1, Y(p))], fill='#2a2030' if n == 'B' else '#1d1d28'); d.text((x0 - 5, Y(p)), f'{n}{p // 12 - 1}', fill=MISS if n == 'B' else DIM, font=F(9), anchor='rm')
    for t in lines: d.line([(X(t), y0), (X(t), y0 + h)], fill='#33333f')
    y = y0 + h + 8; return X, Y, y0
def note(X, Y, a, b, p, c, txt='', hollow=False, th=.42, fs=10):
    r = [X(a), Y(p + th), max(X(a) + 2, X(a + b) - 1), Y(p - th)]
    if hollow:
        for i in range(int(r[0]), int(r[2]), 8): d.line([(i, r[1]), (min(i + 4, r[2]), r[1])], fill=c, width=2); d.line([(i, r[3]), (min(i + 4, r[2]), r[3])], fill=c, width=2)
        d.line([(r[0], r[1]), (r[0], r[3])], fill=c, width=2); d.line([(r[2], r[1]), (r[2], r[3])], fill=c, width=2)
    else: d.rectangle(r, fill=c)
    if txt: d.text((r[0] + 3, r[1] - 2), txt, fill=c, font=F(fs), anchor='lb')
def pitch(x, t0, t1, lo, hi, hop=.02, n=4096):
    """the strongest melodic line between two pitches, with the harmonics voting; only where somebody really sings"""
    u = x.mean(1); w = get_window('hann', n); f = np.fft.rfftfreq(n * 4, 1 / SR); c = np.arange(lo, hi + .01, .1); fc = 440 * 2 ** ((c - 69) / 12); o = []; M = 0
    for t in np.arange(t0, t1, hop):
        i = int(t * SR) - n // 2
        if i < 0 or i + n > len(u): continue
        s = np.abs(np.fft.rfft(u[i:i + n] * w, n * 4)); v = sum(np.interp(fc * k, f, s) * g for k, g in ((1, 1), (2, .5), (3, .3))); j = int(v.argmax()); o.append((t, c[j], v[j])); M = max(M, v[j])
    return [(t, p) for t, p, v in o if v > M * .10]
def trace(X, Y, P, c='#ffffff'):
    for (a, p), (b, q) in zip(P, P[1:]):
        if b - a < .05 and abs(p - q) < 3.: d.line([(X(a), Y(p)), (X(b), Y(q))], fill=c, width=1)
def loud(X, y0, h, x, t0, lo=-50, hi=-8, c='#ffb347', win=.4): t, L = run(x, win); d.line([(X(a + t0), y0 + h * (1 - (np.clip(b, lo, hi) - lo) / (hi - lo))) for a, b in zip(t, L)], fill=c, width=2)
d.text((44, 20), 'THE UNIVERSE HUMS A MELODY WHOSE LAST NOTE IS MISSING', fill=GOLD, font=F(17), anchor='lb'); d.text((1262, 20), 'filled: written   white line: pitch measured in the finished mix   dashed: what is not there', fill=DIM, font=F(11), anchor='rb')
# 1 the melody
X, Y, y0 = box(120, 0, 16, 60, 73, 'The melody: eight notes, four bars, within a sixth', 'the look (D up to A)   |   what is it? and down again   |   she climbs back and rests on the star   |   and then', range(0, 17, 4))
for i, (a, b, p) in enumerate(S.THEME): note(X, Y, a, b, m(p), MISS if i == 7 else GOLD, f'{i + 1}  {NAME[i]}' + ('   the eighth note: nobody in this universe has it' if i == 7 else ''), i == 7, fs=12)
# 2 the film
if os.path.exists(f'{D}/film.music.f32'):
    x = read(D, 'film.music'); M = meta(D, 'film')['meta']['T']; ig, dr, tear = M['ignite'], M['drift'], M['drop']; X, Y, y0 = box(112, 13.4, 23, 72, 84, 'Film, the stars light: one flute, alone. Seven notes, and the seventh waits', 'seconds of the film', range(14, 24)); [note(X, Y, ig + a, b, m(p), '#8a7340', f'{i + 1}') for i, (a, b, p) in enumerate([(.34, .40, 'D5'), (.74, 1.66, 'A5'), (2.46, .5, 'F5'), (2.96, .28, 'G5'), (3.24, 1.2, 'D5'), (4.6, .5, 'F5'), (5.1, 3.2, 'A5')])]; trace(X, Y, pitch(x, 14.35, 22.2, 72.5, 83)); [d.text((X(t), y0 + 117), f'{t}', fill=DIM, font=F(9), anchor='mt') for t in range(14, 24)]; y += 8
    X, Y, y0 = box(84, 30.6, 39.4, 72, 84, 'Film, inside her eye: the first two notes, as a heart remembers them. The fifth time the A is the tear that falls', '', range(31, 40))
    for i, t in enumerate([.42, 2.12, 3.82, 5.52, 7.02]):
        note(X, Y, dr + t, .24, m('D5'), '#8a7340', '1')
        if i < 4: note(X, Y, dr + t + .28, .62, m('A5'), '#8a7340', '2')
    note(X, Y, tear + .02, .5, m('A5'), '#8fd3ff', '2, the tear'); trace(X, Y, pitch(x, 31.2, 38.9, 72.5, 83))
# 3 the title
    X, Y, y0 = box(170, 57, 63.5, 36, 84, 'Film, the title: the seven notes at once, read from the ground upwards. Above the A nothing', '', [57.18 + k for k in (0, 1.55, 3.1)])
    for i, p in enumerate(['D2', 'A2', 'F3', 'G3', 'D4', 'F4', 'A4']): note(X, Y, 57.18, 5., m(p), GOLD, '', th=.8); d.text((X(57.18) + 6, Y(m(p))), f'{i + 1} {NAME[i]}', fill='#0b0b12', font=F(9), anchor='lm')
    for a, b, p in ((0, 1.5, 'D5'), (1.55, 1.5, 'F5'), (3.1, 2., 'A5')): note(X, Y, 57.18 + a, b, m(p), '#b89a50', th=.8)
    note(X, Y, 57.18, 5., m('B5'), MISS, '', True, .8)
# 4 fragments in the worlds
for w, mj, n, src, say in (('nave', 0, 64, [q for q in S.CHOIR['S']], 'The Nave, notes 1 2 3: a note for every four bars; no beat'), ('sea', 0, 48, S.SEA0, 'The Mirror Sea, notes 3 4 5: whales, six-eight'), ('garden', 0, 32, S.GARDEN0, 'The Garden, notes 4 5 6: a leaf that keeps turning, three against four'), ('dunes', 0, 32, S.DUNES0, 'The Dust, notes 5 6 7: bent on a fiddle, twelve-eight, with an E flat against the D')):
    L = [(a, b, m(p), *v) for a, b, p, *v in src]; lo = min(q[2] for q in L) - 2; hi = max(q[2] for q in L) + 3; X, Y, y0 = box(58, 0, n, lo, hi, say, 'asleep, one turn', range(0, n + 1, {'nave': 16, 'sea': 3, 'garden': 4, 'dunes': 4}[w]))
    for a, b, p, *v in L: note(X, Y, a, b * .97, p, COL[w] if round(p) % 12 != 3 else '#c05a20')
# 5 the Deep
X, Y, y0 = box(150, 0, 32, 60, 73, 'The Deep, all four awake: the seven notes walk round him from door to door. Then silence, exactly as long as the eighth', 'beats; orange: loudness measured in the mix (0.4 s), -10 to -50 LUFS', range(0, 33, 8)); d.rectangle([X(24), y0 + 1, X(32), y0 + 149], fill='#1a0f16')
if os.path.exists(f'{D}/hub_1111.f32'): x = read(D, 'hub_1111'); z = meta(D, 'hub_1111')['meta']['t0'][-1][1]; B = S.BEAT; a = z + 32 * B; t, L = run(x, .4); q = [(X((u - a) / B), y0 + 150 * (1 - (np.clip(v, -50, -10) + 50) / 40)) for u, v in zip(t, L) if a <= u <= a + 32 * B]; d.line(q, fill='#a8742c', width=2)
for w in ('nave', 'sea', 'garden', 'dunes'):
    for i, (a, b, p, v) in enumerate(S.DOOR[w]): n = S.FRAG[w][0] + i; k = .35 + .65 * v; c = tuple(int(int(COL[w][j:j + 2], 16) * k) for j in (1, 3, 5)); o = {'nave': .30, 'sea': .10, 'garden': -.10, 'dunes': -.30}[w]; note(X, Y, a, b, p + o, c, f'{n}' if v >= .85 else '', th=.16, fs=11)
note(X, Y, 24, 8, 71, MISS, '8 ?', True, fs=12); [d.text((X(.3) + 84 * i, y0 + 146), {'nave': 'Nave', 'sea': 'Mirror Sea', 'garden': 'Garden', 'dunes': 'Dust'}[w], fill=COL[w], font=F(12), anchor='lb') for i, w in enumerate(COL)]
# 6 the Eye
X, Y, y0 = box(150, -32, 16, 60, 90, 'Inside the Eye: twice more up to the seventh note, no air, and then everybody, in the major form, and the eighth', 'beats before and after `eye.drop`; orange: loudness', range(-32, 17, 4))
if os.path.exists(f'{D}/climax.f32'): x = read(D, 'climax'); dp = .07 + 46 * 4 * S.BEAT; a = dp - 32 * S.BEAT; t, L = run(x, .2); q = [(X((u - dp) / S.BEAT), y0 + 150 * (1 - (np.clip(v, -50, -6) + 50) / 44)) for u, v in zip(t, L) if a <= u <= dp + 16 * S.BEAT]; d.line(q, fill='#a8742c', width=2)
for a, b, p, *v in S.th(1, 2, -32): note(X, Y, a, b, p, COL['nave'])
for a, b, p, *v in S.th(3, 5, -28): note(X, Y, a, b, p, COL['sea'])
for a, b, p, *v in S.th(6, 7, -24): note(X, Y, a, b, p, COL['dunes'])
for a, b, p, *v in S.th(1, 6, -16) + [(-7, 6.1, 69.)]: note(X, Y, a, b, p, GOLD); note(X, Y, a, b, p + 12, GOLD)
note(X, Y, -20, 4, 71, MISS, '8 ?', True); d.text((X(-.9), y0 + 8), 'no air', fill=MISS, font=F(11), anchor='ra')
for i, (a, b, p, *v) in enumerate(S.mode(S.th(1, 8), 1)):
    for o in (0, 12): note(X, Y, a, b, p + o, MISS if i == 7 else '#fff0c8', f'{i + 1}' if o else '', fs=11)
d.text((X(15.9), Y(m('B4')) + 12), 'THE EIGHTH NOTE', fill=MISS, font=F(12), anchor='rt'); d.text((X(15.9), Y(m('B4')) + 27), '6.4 s after the drop', fill=MISS, font=F(10), anchor='rt')
# 7 small, and last
if os.path.exists(f'{D}/coda.music.f32'):
    x = read(D, 'coda.music'); nm = {s.split(' ', 1)[1]: float(s.split()[0]) for s in meta(D, 'coda')['meta']['names']}; a = nm['end.lake'] + 12.05; X, Y, y0 = box(104, a - .6, a + 15, 60, 73, 'After the silence, at the lake: one voice, quite small. Seven notes, and the eighth is his (end.sing), then strings and choir, then "It was you."', 'seconds of the epilogue', [nm['end.you']])
    for i, (t, b, p) in enumerate([(.10, .62, 'D4'), (.72, 1.95, 'A4'), (2.80, .66, 'F#4'), (3.46, .30, 'G4'), (3.76, 1.55, 'D4'), (5.55, .66, 'F#4'), (6.21, nm['end.you'] - a - 6.21, 'A4')]): note(X, Y, a + t, b, m(p), '#8a7340', f'{i + 1}')
    note(X, Y, nm['end.you'], 5.6, m('B4'), '#8a3050', '8'); trace(X, Y, pitch(x, a, a + 14, 61, 72.5)); d.text((X(nm['end.you'] + .5), y0 + 100), '"It was you."', fill='#8fb7ff', font=F(12), anchor='lb')
    b = nm['end.title'] + 4.5; X, Y, y0 = box(84, b - .6, b + 11, 60, 73, 'The last sound of the work: the seventh note, a breath, the eighth', '', []); note(X, Y, b + .05, 2.25, m('A4'), '#8a7340', '7'); note(X, Y, b + 3.15, 7., m('B4'), '#8a3050', '8'); trace(X, Y, pitch(x, b, b + 10, 61, 72.5))
# 8 the hand
X, Y, y0 = box(92, 0, 24, 60, 88, 'What the hand learns: the lights on the path, one after the other', 'in the Deep the eighth light is only a breath, until the eighth note has been heard', range(0, 25, 8)); sys.argv = ['clash.py']; import clash
for w in ('nave', 'sea', 'garden', 'dunes', 'deep'):
    L = [(a * 2, p) for a, b, p, v in clash.lesson(w, 0, 12)]; c = COL.get(w, '#ffffff'); d.line([(X(a + .5), Y(p)) for a, p in L], fill=c, width=1); [d.ellipse([X(a + .5) - 3, Y(p) - 3, X(a + .5) + 3, Y(p) + 3], fill=c) for a, p in L]
[d.ellipse([X(k + .5) - 4, Y(71) - 4, X(k + .5) + 4, Y(71) + 4], outline=MISS, width=2) for k in (7, 15, 23)]; im.crop((0, 0, W, y + 6)).save(OUT); print(im.crop((0, 0, W, y + 6)).size)
