#!/usr/bin/env python3
"""clash.py [score.png] : do the songs agree? Every written and every played layer against every other, place by place, asleep and awake; the Deep with all sixteen unions.
A semitone (or minor ninth) held for half a beat or longer is a clash. And: does anybody play a B before the eighth note has been heard?"""
import sys, os, re, itertools, numpy as np
R = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(R, '..')); import score as S; from dsp import m
ts = open(os.path.join(R, '../../../src/audio/score.ts')).read(); CH = {k: [int(x) for x in v.split(',')] for k, v in re.findall(r'(\w+) = c\(([\d, ]+)\)', ts)}
PL = {k: (int(sp), [q.strip() for q in lo.split(',')], [q.strip() for q in hi.split(',')]) for k, sp, lo, hi in re.findall(r'(\w+): \{ span: (\d+), lo: \[(.*?)\], hi: \[(.*?)\] \}', ts)}
KORA = eval(re.search(r'KORA: \[number, number, number\]\[\]\[\] = (\[.*?\]\]\]);', ts, re.S).group(1)); KEB = eval(re.search(r'KEBERO: \[number, string, number\]\[\]\[\] = (\[.*?\]\]\]);', ts, re.S).group(1)); FRM = eval(re.search(r'FRAME: \[number, string, number\]\[\] = (\[.*?\]\]);', ts).group(1)); HAT = eval(re.search(r'HATS: \[number, number\]\[\] = (\[.*?\]\]);', ts).group(1)); KB = eval(re.search(r'KICKB: \[number, number\]\[\] = (\[.*?\]\]);', ts).group(1))
def drums(w, mj, n=48):
    """(beat, lane 0 low .. 2 high, strength): what hands and feet do in each world"""
    o = []
    for b in range(0, n, 4):
        if w == 'nave' and mj: o += [(b + i, 0, 1.) for i in range(4)] + [(b + 1, 1, .8), (b + 3, 1, .8)] + [(b + s / 4, 2, v) for s, v in HAT]
        if w == 'garden' and mj: o += [(b + s / 4, 0, v * .5) for s, v in KB] + [(b + s / 4, 2, .5) for s in (0, 3, 6, 10, 13)]
        if w == 'dunes': o += [(b + k / 3, {'dum': 0, 'tek': 2}[d], v) for k, d, v in FRM] + ([(b + k / 3, {'lo': 0, 'mid': 1, 'slap': 2}[d], v) for k, d, v in KEB[2 if b // 4 % 4 == 3 else b // 4 % 2]] if mj else [])
    return o
RIFF = eval(re.search(r'RIFF: \[number, number, number\]\[\] = (\[.*?\]\]);', ts).group(1)); ROLL = eval(re.search(r'ROLL: \[number, number, number\]\[\]\[\] = (\[.*?\]\]\]);', ts).group(1))
NN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']; nm = lambda p: NN[int(round(p)) % 12] + str(int(round(p)) // 12 - 1); up3 = lambda p, mj: S.up3(p) if mj else p
def chord(w, b, mj): sp, lo, hi = PL[w]; l = hi if mj else lo; return CH[l[int(b % (sp * len(l)) // sp)]]
def lad(w, b, i, mj): l = chord(w, b, mj)[1:]; return l[i % len(l)] + 12 * (i // len(l))
def bass(w, mj, n=96): return [(b, 3.8, chord(w, b, mj)[0] + 12, .8) for b in range(0, n, 4)]
def flat(d, mj): return S.mode([n for p in (d.values() if isinstance(d, dict) else [d]) for q in ([p] if isinstance(p[0], tuple) else p) for n in q], mj)
def rep(l, cyc, n=96): return [(a + k * cyc, b, p, *v) for k in range(n // cyc + 1) for a, b, p, *v in l if a + k * cyc < n]
def kora(w, mj, n=96):
    if w != 'garden': return [(b * 8 + k / 4, .5, lad(w, b * 8 + k / 4, i, mj), v) for b in range(n // 8) for k, i, v in KORA[b // 2 % 3]]
    return [(k / 4, .24 if k % 3 == 0 and mj else .45, (67, 62, 66 if mj else 65)[k % 3], .5) for k in range(n * 4)] + [(b, .9, lad(w, b, (0, 1)[b // 2 % 2], mj), .8) for b in range(0, n, 2)]
def roll(mj, n=96): return [(b * 3 + k / 2, .5, lad('sea', b * 3, i, mj) + (12 if mj else 0), v) for b in range(n // 3) for k, i, v in ROLL[b % 2]]
def lesson(w, mj, n=96, whole=False):
    o = []
    for d in range(n * 2):
        if w in S.FRAG: a, b = S.FRAG[w]; f = S.THEME[a - 1:b]; p = m(f[d % 3][2]) + [0, 0, 12, 0, 12, 12][d // 3 % 6]
        else:
            if d % 8 == 7 and not whole: continue
            p = m(S.THEME[d % 8][2]) + (12 if d // 8 % 2 else 0)
        o.append((d * .5, .45, up3(p, mj), .9))
    return o
ONE = [(0, 96, 57, .5), (0, 96, 69, .9), (0, 96, 81, .3)]
def layers(w, mj):
    if w == 'nave': d = {'organ': rep(flat(S.ORGAN[mj], mj), 64), **({'NAVE': rep(flat(S.NAVE, 1), 64), 'riff': [(b * 8 + k / 4, .4, lad(w, b * 8, i, 1), v) for b in range(12) for k, i, v in RIFF]} if mj else {'choir': rep(flat(S.CHOIR, 0), 64)})}
    elif w == 'sea': d = {'strings': rep(flat(S.SWELL1 if mj else S.SWELL, mj), 48), 'roll': roll(mj), **({'SEA': rep(flat(S.SEA, 1), 48), 'men': rep(flat(S.SEA2, 1), 48)} if mj else {'whales': rep(flat(S.SEA0, 0), 48)})}
    elif w == 'garden': d = {'kora': kora(w, mj), **({'GARDEN': rep(flat(S.GARDEN, 1), 64)} if mj else {'flute': rep(flat(S.GARDEN0, 0), 32)})}
    else: d = {'fiddle': rep(flat(S.orn(S.DUNES if mj else S.DUNES0), mj), 64 if mj else 32), 'krar': [(b, .5, lad(w, b, 3 + b % 4, mj), .5) for b in range(96)]}
    return {**d, 'bass': bass(w, mj), 'one': ONE, 'tune': lesson(w, mj)}
def deep(on): return {**{'h_' + w: rep(S.DOOR[w], 32) for w in on}, **({'kora': kora('deep', 0)} if 'garden' in on else {}), 'bass': bass('deep', 0), 'one': ONE, 'tune': lesson('deep', 0)}
def eye(): return {'TUTTI': flat(S.TUTTI, 1), 'strings': flat(S.TUTTI_BOW, 1), 'top': flat(S.TUTTI_TOP, 1), 'kora': kora('full', 1, 64), 'bass': bass('full', 1, 64)}
def grid(notes, q=12, n=96):
    g = [set() for _ in range(n * q)]
    for a, b, p, *v in notes:
        for i in range(int(round(a * q)), min(n * q, int(round((a + b) * q)))): g[i].add(round(p))
    return g
def pair(A, B, q=12):
    run = {}; hard = []
    for i, (a, b) in enumerate(zip(A, B)):
        now = {(x, y) for x in a for y in b if abs(x - y) in (1, 13)}
        for k in list(run):
            if k not in now:
                n = run.pop(k)
                if n >= q * .5 - 1e-9: hard.append((round((i - n) / q, 2), round(n / q, 2), *k))
        for k in now: run[k] = run.get(k, 0) + 1
    return hard + [(round(len(A) / q - n / q, 2), round(n / q, 2), *k) for k, n in run.items() if n >= q * .5]
def clashes(d): G = {k: grid(v) for k, v in d.items()}; o = {(a, b): pair(G[a], G[b]) for a, b in itertools.combinations(d, 2)}; o.update({(k, k): pair(g, g) for k, g in G.items()}); return {k: v for k, v in o.items() if v}
def bs(d): return sum(1 for v in d.values() for _, _, p, *_ in v if round(p) % 12 == 11)
if __name__ == '__main__':
    tot = b = 0; W = ('nave', 'sea', 'garden', 'dunes')
    for mj in (0, 1):
        for w in W:
            d = layers(w, mj); c = clashes(d); n = sum(map(len, c.values())); tot += n; b += bs(d); print(f'{w:7s}{"awake " if mj else "asleep"} {len(d)} layers, semitones held for half a beat or longer: {n}' + ''.join(f'   {x}/{y} ' + ' '.join(f'{t:g}:{l:g}b {nm(p)}/{nm(r)}' for t, l, p, r in v[:4]) for (x, y), v in c.items()))
    U = []
    for k in range(16): on = [w for i, w in enumerate(W) if k >> i & 1]; d = deep(on); c = clashes(d); U.append((sum(map(len, c.values())), '+'.join(on) or 'nobody')); b += bs(d); [print('   ', U[-1][1], k2, v[:3]) for k2, v in c.items()]
    print(f'the Deep, all sixteen unions: {sum(n == 0 for n, _ in U)} without a held semitone, worst {max(U)[0]} ({max(U)[1]})'); d = eye(); c = clashes(d); print(f'eye.drop, everybody: semitones held for half a beat or longer: {sum(map(len, c.values()))}' + ''.join(f'   {x}/{y} ' + ' '.join(f'{t:g}:{l:g}b {nm(p)}/{nm(r)}' for t, l, p, r in v[:4]) for (x, y), v in c.items())); print(f'the note B: written {b} times before `eye.drop` in all places, {bs(d)} times in it')
    if len(sys.argv) > 1:
        from sheet import Image, ImageDraw, F
        COL = {'nave': '#b58cff', 'sea': '#39b6ff', 'garden': '#66e08a', 'dunes': '#ff9a3c'}; rows = [(w, mj, layers(w, mj)) for w in W for mj in (0, 1)]; H = 150; im = Image.new('RGB', (1280, 34 + len(rows) * (H + 30)), '#0b0b12'); d = ImageDraw.Draw(im); lo, hi = 20, 92; n = 48; SP = {'nave': 16, 'sea': 3, 'garden': 4, 'dunes': 4}; SAY = {('nave', 0): 'four-bar chords of organ and choir, no beat at all', ('nave', 1): 'the look, thrown from sopranos to men, over a kick', ('sea', 0): 'six-eight; whales slide F G D over a swell', ('sea', 1): 'six-eight, never a kick; cello, whales and rolling glass', ('garden', 0): 'kora: G D F in sixteenths against four, always turning', ('garden', 1): 'the leaf turns on in flute and strings', ('dunes', 0): 'twelve-eight, one drone, an E flat against the D', ('dunes', 1): 'twelve-eight, hands on skin, F sharp and E flat'}
        for r, (w, mj, L) in enumerate(rows):
            y0 = 30 + r * (H + 30); X = lambda b: 40 + b / n * 1225; Y = lambda p: y0 + H * (1 - (p - lo) / (hi - lo)); d.rectangle([40, y0, 1265, y0 + H], fill='#13121b'); [d.line([(X(b), y0), (X(b), y0 + H)], fill='#3a3a4a' if b % (SP[w] * (1 if w == 'nave' else 4)) == 0 else '#20202c') for b in range(0, n + 1, SP[w])]; [d.text((36, Y(m(q))), q, fill='#99a', font=F(9), anchor='rm') for q in ('D2', 'D3', 'A3', 'D4', 'A4', 'D5', 'A5')]
            for t, ln, v in drums(w, mj): c = tuple(int(200 * (.35 + .65 * v)) for _ in range(3)); d.rectangle([X(t), y0 + H - 5 - ln * 6, X(t) + 4, y0 + H - 2 - ln * 6], fill=c)
            if not drums(w, mj): d.text((44, y0 + H - 3), 'no drum' + (', ever' if w == 'sea' else ''), fill='#777788', font=F(10), anchor='lb')
            for k, v in sorted(L.items(), key=lambda q: q[0] != 'one'):
                if k == 'tune': continue
                lead = k in ('NAVE', 'choir', 'SEA', 'whales', 'GARDEN', 'flute', 'fiddle') or (k == 'kora' and w == 'garden'); base = COL[w] if lead else '#ffffff' if k == 'one' else '#6d6d80'
                for a, b, p, *q in v:
                    if a >= n: continue
                    g = (.45 + .55 * min(1, q[0] if q else .8)) * (1 if lead else .30 if k == 'one' else .75); c = tuple(int(int(base[i:i + 2], 16) * g) for i in (1, 3, 5)); h = .30 if k == 'one' else .5; d.rectangle([X(a), Y(p + h), max(X(a) + 1.5, X(min(n, a + b * .97))), Y(p - h)], fill=c)
            d.text((40, y0 - 3), f'{w}, {"awake" if mj else "asleep"}:  {SAY[(w, mj)]}', fill='#eee', font=F(12), anchor='lb')
        im.save(sys.argv[1])
