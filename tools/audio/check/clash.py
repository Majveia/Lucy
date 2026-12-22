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
    if len(sys.argv) > 1:
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt; col = {'organ': '#9b7bff', 'choir': '#d9b8ff', 'cello': '#39b6ff', 'flute': '#66e08a', 'masenqo': '#ff9a3c', 'kora': '#2f6b43', 'bass': '#888', 'NAVE': '#b58cff', 'SEA': '#39b6ff', 'GARDEN': '#66e08a', 'DUNES': '#ff9a3c', 'TUTTI': '#ffd9a0'}; A = L(False); B_ = L(True); fig, ax = plt.subplots(6, 1, figsize=(19, 22), sharex=True, facecolor='#0d0c12')
        for x, (t, D, ls) in zip(ax, [('hub, minor: the four lines and the arpeggio', A, ['bass', 'kora', 'organ', 'choir', 'cello', 'flute', 'masenqo']), ('nave awake', B_, ['bass', 'NAVE']), ('sea awake', B_, ['bass', 'SEA']), ('garden awake', B_, ['bass', 'kora', 'GARDEN']), ('dunes awake', B_, ['bass', 'DUNES']), ('tutti', B_, ['bass', 'TUTTI'])]):
            x.set_facecolor('#14121b'); [x.axvline(b, color='#fff', alpha=.22 if b % 8 == 0 else .06, lw=1) for b in range(0, 65, 4)]
            for n in ls:
                for a, b, p, *v in D[n]: x.barh(p, b * .97, left=a, height=.82, color=col[n], alpha=.35 + .6 * min(1, v[0] if v else .8), label=None)
            x.set_yticks([m(q) for q in ('D2', 'D3', 'A3', 'D4', 'F4', 'A4', 'D5', 'A5', 'D6')]); x.set_yticklabels(['D2', 'D3', 'A3', 'D4', 'F4', 'A4', 'D5', 'A5', 'D6'], color='#ccc', fontsize=8); x.set_title(t + '   [' + ', '.join(ls) + ']', color='#eee', fontsize=10, loc='left'); x.set_xlim(0, 64); x.tick_params(colors='#aaa')
        plt.tight_layout(); plt.savefig(sys.argv[1], dpi=70, facecolor=fig.get_facecolor())
