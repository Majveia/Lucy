#!/usr/bin/env python3
"""clash.py [roll.png] : do the songs agree? Written notes of every layer against every other, all sixteen unions of awakened songs, both modes.
hard = two layers a semitone (or minor ninth) apart for half a beat or longer; soft = major seventh / tritone. Then a roughness model on the same notes."""
import sys, os, re, itertools, numpy as np
R = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(R, '..')); import score as S; from dsp import m, major
ts = open(os.path.join(R, '../../../src/audio/score.ts')).read(); LAD = eval(re.search(r'LAD: number\[\]\[\] = (\[\[.*?\]\]);', ts).group(1)); SUB = eval(re.search(r'SUB = (\[.*?\]);', ts).group(1)); KORA = eval(re.search(r'KORA: \[number, number, number\]\[\]\[\] = (\[.*?\]\]\]);', ts, re.S).group(1))
pit = lambda p, mj: (major(p) if mj else m(p))
def kora(mj): return [(b * 8 + k / 4, .5, pit(LAD[b][i % 9] + 12 * (i // 9), mj), v) for b in range(8) for k, i, v in KORA[b // 2 % 3]]
def bass(mj): return [(b * 8, 7.6, pit(SUB[b] + 12, mj), .8) for b in range(8)]
def flat(parts): return [n for p in parts for n in p]
def L(mj):
    md = lambda x: S.mode(x, mj); v = lambda d: md([n for p in d.values() for q in ([p] if isinstance(p[0], tuple) else p) for n in q])
    return {'organ': md(flat(S.ORGAN(mj))), 'choir': v(S.CHOIR), 'cello': md(S.CELLO), 'flute': md(S.FLUTE), 'masenqo': md(S.MASENQO), 'NAVE': v(S.NAVE), 'SEA': md(S.SEA), 'GARDEN': md(S.GARDEN), 'DUNES': md(S.DUNES), 'TUTTI': v(S.TUTTI), 'kora': kora(mj), 'bass': bass(mj)}
def grid(notes, q=8):
    g = [[] for _ in range(64 * q)]
    for a, b, p, *v in notes:
        for i in range(int(round(a * q)), int(round((a + b) * q))): g[i % (64 * q)].append((round(p), v[0] if v else .8))
    return g
def pair(A, B, q=8):
    run = {}; hard = []; soft = 0
    for i, (a, b) in enumerate(zip(A, B)):
        now = set()
        for (p, u), (r, w) in itertools.product(a, b):
            d = abs(p - r)
            if d in (1, 13): now.add((p, r))
            elif d in (6, 11): soft += 1 / q
        for k in list(run):
            if k not in now:
                n = run.pop(k)
                if n >= q * .5: hard.append((round((i - n) / q, 2), n / q, *k))
        for k in now: run[k] = run.get(k, 0) + 1
    for k, n in run.items():
        if n >= q * .5: hard.append((round(64 - n / q, 2), n / q, *k))
    return hard, soft
NN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']; nm = lambda p: NN[p % 12] + str(p // 12 - 1)
def rough(notes):   # Sethares roughness of six harmonics each
    f = np.concatenate([440 * 2 ** ((p - 69) / 12) * np.arange(1, 7) for p, _ in notes]); a = np.concatenate([v * .75 ** np.arange(6) for _, v in notes]); F = np.minimum.outer(f, f); s = .24 / (.021 * F + 19); d = np.abs(np.subtract.outer(f, f)); A = np.minimum.outer(a, a); return float((A * (np.exp(-3.5 * s * d) - np.exp(-5.75 * s * d))).sum() / 2) / len(notes)
HUB = {'nave': ['organ', 'choir'], 'sea': ['cello'], 'garden': ['flute', 'kora'], 'dunes': ['masenqo']}
if __name__ == '__main__':
    for mj in (False, True):
        G = {k: grid(v) for k, v in L(mj).items()}; print('\n', 'MAJOR' if mj else 'MINOR', ': pairs with hard clashes (beat, length, notes) ; soft beats')
        P = [('organ', 'choir')] + [(a, b) for a, b in itertools.combinations(['organ', 'choir', 'cello', 'flute', 'masenqo', 'kora', 'bass'], 2) if (a, b) != ('organ', 'choir')] + ([('NAVE', 'organ'), ('NAVE', 'bass'), ('SEA', 'choir'), ('SEA', 'cello'), ('SEA', 'bass'), ('SEA', 'kora'), ('GARDEN', 'choir'), ('GARDEN', 'kora'), ('GARDEN', 'bass'), ('DUNES', 'choir'), ('DUNES', 'bass'), ('TUTTI', 'organ'), ('TUTTI', 'cello'), ('TUTTI', 'kora'), ('TUTTI', 'bass'), ('TUTTI', 'flute'), ('TUTTI', 'masenqo')] if mj else [])
        for a, b in P:
            h, s = pair(G[a], G[b])
            if h or s > 12: print(f'  {a:8s}{b:8s} hard {len(h)}  soft {s:4.1f}  ', ' '.join(f'{t:g}:{n:g}b {nm(p)}/{nm(r)}' for t, n, p, r in h[:7]))
        print('  roughness per union (mean, worst 5 %), relative to the organ alone'); base = np.mean([rough(x) for x in G['organ'][::4] if x])
        for k in range(1, 16):
            on = [s for i, s in enumerate(HUB) if k >> i & 1]; ls = [l for s in on for l in HUB[s]] + ['bass']; r = np.array([rough(sum((G[l][i] for l in ls), [])) for i in range(0, 512, 4)]); n = sum(len(pair(G[a], G[b])[0]) for a, b in itertools.combinations(ls, 2)); print(f'   {"+".join(on):26s} {r.mean()/base:4.2f} {np.percentile(r,95)/base:4.2f}  hard {n}')
    one = [(0, 64, 57, .5), (0, 64, 69, .9), (0, 64, 81, .3)]; print('\n the one note under everything: beats in which a layer leans on it by a semitone')
    for mj in (False, True):
        G = {k: grid(v) for k, v in L(mj).items()}; print('  ', 'major' if mj else 'minor', ' '.join(f"{k} {sum(any(abs(p - q) == 1 for p, _ in c for q in (57, 69, 81)) for c in g) / 8:.1f}" for k, g in G.items()))
    MEL = eval(re.search(r'MELODY = (\[.*?\]);', ts).group(1)); AV = eval(re.search(r'AVOID: number\[\]\[\] = (\[.*?\]\]);', ts).group(1)); SC = [2, 4, 5, 9, 10]
    def degree(n, beat, mj, base=62):
        p = base + 12 * (n // 5) + SC[n % 5] - 2; c = AV[int(beat % 64 // 8)]
        if not mj and p % 12 in c: p += -1 if p % 12 in (10, 5) else -2
        return pit(p, mj)
    tune = lambda mj, step=.5: [(i * step, step * .9, degree(d, i * step, mj), .9) for i, d in enumerate(MEL * 4)][:int(64 / step)]
    for mj in (False, True):
        G = {k: grid(v) for k, v in L(mj).items()}; t = grid(tune(mj)); print('   the collected tune against', 'major' if mj else 'minor', ' '.join(f"{k} {len(pair(t, g)[0])}" for k, g in G.items()))
    if len(sys.argv) > 1:
        from sheet import Image, ImageDraw, F; col = {'organ': '#9b7bff', 'choir': '#d9b8ff', 'cello': '#39b6ff', 'flute': '#66e08a', 'masenqo': '#ff9a3c', 'kora': '#2f6b43', 'bass': '#777788', 'NAVE': '#b58cff', 'SEA': '#39b6ff', 'GARDEN': '#66e08a', 'DUNES': '#ff9a3c', 'TUTTI': '#ffd9a0', 'one': '#ffffff', 'tune': '#ff5c8a'}; A = L(False); B_ = L(True); A['one'] = B_['one'] = one; A['tune'] = tune(False); B_['tune'] = tune(True); im = Image.new('RGB', (1280, 30 + 6 * 205), '#0b0b12'); d = ImageDraw.Draw(im); lo, hi = 27, 92
        for r, (t, D, ls) in enumerate([('hub, minor: the lines of four worlds, the arpeggio, the one note', A, ['bass', 'kora', 'organ', 'choir', 'cello', 'flute', 'masenqo', 'one']), ('nave awake', B_, ['bass', 'NAVE', 'one']), ('sea awake', B_, ['bass', 'SEA', 'one']), ('garden awake', B_, ['bass', 'kora', 'GARDEN', 'one']), ('dunes awake', B_, ['bass', 'DUNES', 'one']), ('the tune of the collected lights (one every half beat), over everything', B_, ['bass', 'TUTTI', 'tune', 'one'])]):
            y0 = 26 + r * 205; H = 176; X = lambda b: 40 + b / 64 * 1225; Y = lambda p: y0 + H * (1 - (p - lo) / (hi - lo)); d.rectangle([40, y0, 1265, y0 + H], fill='#13121b'); [d.line([(X(b), y0), (X(b), y0 + H)], fill='#3a3a4a' if b % 8 == 0 else '#1d1c28') for b in range(0, 65, 4)]; [d.text((36, Y(m(q))), q, fill='#99a', font=F(9), anchor='rm') for q in ('D2', 'D3', 'A3', 'D4', 'A4', 'D5', 'A5', 'D6')]
            for n in ls:
                for a, b, p, *v in D[n]: k = .35 + .65 * min(1, v[0] if v else .8); c = tuple(int(int(col[n][i:i + 2], 16) * k) for i in (1, 3, 5)); d.rectangle([X(a), Y(p + .45), X(a + b * .97), Y(p - .45)], fill=c)
            d.text((40, y0 - 3), t + '   [' + ', '.join(ls) + ']', fill='#eee', font=F(11), anchor='lb')
        im.save(sys.argv[1])
