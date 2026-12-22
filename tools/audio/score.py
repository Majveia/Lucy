"""
LUCY: the score. One tempo, one sixteen-bar cycle, one theme cut into four quarters.

  112 bpm, 4/4 (the dunes feel it in 12/8).  Bars 1-8 fall (memory), bars 9-16 climb by step (looking up):
     minor   Dm9  | Bbmaj7#11 | Gm9 | Asus(b9) | Fmaj7/6 | Gm9 | Asus | Bbmaj7#11 ->
     major   D6/9 | Bm11      | Gmaj9 | A9sus  | D/F#    | Gmaj9 | A9sus | Bm11  ->
  Everything melodic uses the five notes of Tizita, D E F A Bb. Awakening moves two of them by a semitone (F#, B)
  and the whole world turns major without a single line being rewritten.

  THEME: four breaths, each looks higher (A, Bb, D, F). Every song keeps one of them:
     nave bars 1-4, sea 5-8, garden 9-12, dunes 13-16. Only when all four are awake is the sentence complete.
Times are in beats, pitches are written in the minor form.
"""
from dsp import m, major
BPM = 112.; BEAT = 60 / BPM; CYCLE = 64
ROOTS = ['D', 'Bb', 'G', 'A', 'F', 'G', 'A', 'Bb']     # two bars each
T1 = [(0, 3, 'D4'), (3, 3, 'F4'), (6, 4, 'A4'), (10, 2, 'F4'), (12, 3.6, 'E4')]
T2 = [(16, 3, 'D4'), (19, 3, 'F4'), (22, 4, 'Bb4'), (26, 2, 'A4'), (28, 3.6, 'E4')]
T3 = [(32, 3, 'F4'), (35, 3, 'A4'), (38, 4, 'D5'), (42, 2, 'Bb4'), (44, 3.6, 'A4')]
T4 = [(48, 3, 'A4'), (51, 3, 'D5'), (54, 3, 'E5'), (57, 3, 'F5'), (60, 2, 'E5'), (62, 1.9, 'D5')]
THEME = T1 + T2 + T3 + T4
def tr(line, semis): return [(a, b, m(p) + semis, *v) for a, b, p, *v in line]
def vel(line, v): return [(a, b, p, v) for a, b, p, *_ in line]
def mode(line, maj): return [(a, b, major(p) if maj else m(p), *v) for a, b, p, *v in line]
def sec(line, pre): return [(a * BEAT + pre, b * BEAT, p, *v) for a, b, p, *v in line]
def hold(names, beats=8, v=1., gap=.35): return [(i * beats, beats - gap, n, v) for i, n in enumerate(names) if n]
def both(minor, maj_): return lambda mj: maj_ if mj else minor

# --- the four lines of the hub, true counterpoint over the cycle ----------------------------------------------
ORGAN = both([hold(['D3', 'Bb2', 'G2', 'A2', 'F2', 'G2', 'A2', 'Bb2']), hold(['A3', 'F3', 'D3', 'E3', 'A3', 'D3', 'E3', 'F3']), hold(['D4', 'D4', 'F4', 'D4', 'D4', 'F4', 'D4', 'D4']), hold([None, None, 'A4', 'E4', 'A4', 'Bb3', 'A4', 'F4'], v=.8)],
             [hold(['D3', 'Bb2', 'G2', 'A2', 'F2', 'G2', 'A2', 'Bb2']), hold(['A3', 'F3', 'D3', 'E3', 'A3', 'D3', 'E3', 'F3']), hold(['E4', 'D4', 'Bb3', 'D4', 'D4', 'Bb3', 'Bb3', 'D4']), hold([None, None, 'F4', 'E4', 'E4', 'F4', 'E4', 'F4'], v=.8)])
CHOIR = {'S': vel(T1, 1.) + [(16, 7.6, 'A4', .5), (24, 1.8, 'Bb4', .5), (26, 5.6, 'A4', .5), (32, 7.6, 'A4', .5), (40, 3.8, 'Bb4', .55), (44, 3.6, 'A4', .55), (48, 7.6, 'E4', .6), (56, 7.6, 'F4', .7)],
         'A': [(0, 7.6, 'D4', .6), (8, 7.6, 'D4', .6), (16, 7.6, 'F4', .5), (24, 7.6, 'D4', .5), (32, 7.6, 'D4', .5), (40, 7.6, 'F4', .5), (48, 7.6, 'D4', .6), (56, 7.6, 'D4', .6)],
         'T': hold(['A3', 'F3', 'D3', 'E3', 'A3', 'D3', 'E3', 'F3'], v=.6), 'B': hold(['D3', 'Bb2', 'G2', 'A2', 'F2', 'G2', 'A2', 'Bb2'], v=.7)}
CELLO = [(0, 6, 'A3', .7), (6, 4, 'F3', .75), (10, 5.7, 'D3', .7), *vel(tr(T2, -12), 1.), (32, 6, 'A3', .7), (38, 6, 'F3', .65), (44, 3.7, 'D3', .6), (48, 6, 'E3', .7), (54, 2, 'D3', .75), (56, 7.6, 'Bb2', .85)]
FLUTE = [(13, .5, 'A5', .6), (13.5, .5, 'Bb5', .6), (14, 1, 'A5', .7), (15, .5, 'D5', .6), (15.5, 1.3, 'E5', .6), (29, .5, 'D5', .6), (29.5, .5, 'E5', .65), (30, 1.4, 'A5', .7), *vel(tr(T3, 12), 1.)]
def orn(line, q=.11, step=2):   # masenqo: a quick upper neighbour before the long notes, a quarter tone shy
    o = []
    for a, b, p, *v in line:
        if b >= 1.5: o += [(a, q, m(p) - .1, *v), (a + q, q, m(p) + step - .5, *v), (a + 2 * q, b - 2 * q, p, *v)]
        else: o.append((a, b, p, *v))
    return o
TR = 1 / 3
MASENQO = [(44, 2 * TR, 'D4', .5), (44 + 2 * TR, TR, 'E4', .5), (45, 2 * TR, 'F4', .6), (45 + 2 * TR, TR, 'E4', .6), (46, 1.6, 'A4', .75), *orn(vel(T4, 1.))]
# --- what each world sings once it is awake (its own quarter, unfolded over the cycle) ----------------------------
NAVE = {'S': vel(T1, 1.) + [(22, 4, 'Bb4', .55), (26, 5.6, 'A4', .55), (32, 3, 'E4', .9), (35, 3, 'A4', .95), (38, 4, 'Bb4', 1.), (42, 2, 'A4', .95), (44, 3.6, 'F4', .9), (48, 3, 'A4', 1.), (51, 3, 'Bb4', 1.05), (54, 4, 'D5', 1.1), (58, 2, 'Bb4', 1.), (60, 3.6, 'A4', .95)],
        'A': [(0, 7.6, 'E4', .7), (8, 7.6, 'D4', .7), (22, 9.6, 'D4', .5), (32, 7.6, 'D4', .7), (40, 7.6, 'D4', .75), (48, 7.6, 'E4', .8), (56, 7.6, 'F4', .8)],
        'T': hold(['A3', 'F3', None, 'E3', 'A3', 'Bb3', 'Bb3', 'D4'], v=.75), 'B': hold(['D3', 'Bb2', 'G2', 'A2', 'F2', 'G2', 'A2', 'Bb2'], v=.8)}
SEA = [(0, 6, 'A3', .7), (6, 2, 'Bb3', .75), (8, 6, 'F4', .9), (14, 1.8, 'E4', .8), *vel(T2, 1.), (32, 3, 'F4', .95), (35, 3, 'E4', .85), (38, 6, 'D4', .85), (44, 2, 'Bb3', .8), (46, 1.7, 'A3', .75), (48, 3, 'E4', .85), (51, 3, 'F4', .95), (54, 4, 'A4', 1.05), (58, 3, 'Bb4', 1.1), (61, 2.8, 'A4', 1.)]
GARDEN = [(0, 1.5, 'A5'), (1.5, .5, 'F5'), (2, 1, 'E5'), (3, .9, 'D5'), (4, 1.5, 'E5'), (5.5, .5, 'F5'), (6, 1.8, 'A5'), (8, 1.5, 'Bb5'), (9.5, .5, 'A5'), (10, 1, 'F5'), (11, 1, 'E5'), (12, 2.6, 'F5'), (29.5, .5, 'E5', .7), (30, .5, 'F5', .8), (30.5, 1.3, 'A5', .9), *vel(tr(T3, 12), 1.05)[:-1], (44, 2.6, 'A5', .95), (48, 1, 'A5'), (49, 1, 'Bb5'), (50, 1.9, 'D6'), (52, 1, 'Bb5'), (53, 1, 'A5'), (54, 1.8, 'E5'), (56, 1.5, 'F5'), (57.5, .5, 'E5'), (58, 1.8, 'D5'), (60, 1, 'E5'), (61, 1, 'F5'), (62, 1.7, 'A5')]
DUNES = [(0, 1, 'A4', .9), (1, 2 * TR, 'D5'), (1 + 2 * TR, TR, 'E5'), (2, 1.8, 'D5'), (4, 2 * TR, 'Bb4', .9), (4 + 2 * TR, TR, 'A4', .9), (5, 2 * TR, 'F4', .9), (5 + 2 * TR, TR, 'E4', .8), (6, 1.7, 'F4', .9), (16, 1, 'D5'), (17, 2 * TR, 'E5'), (17 + 2 * TR, TR, 'F5'), (18, 1, 'E5'), (19, .9, 'D5'), (20, 2 * TR, 'Bb4', .9), (20 + 2 * TR, TR, 'A4', .9), (21, 2 * TR, 'Bb4', .9), (21 + 2 * TR, TR, 'D5'), (22, 1.7, 'A4', .9),
         (32, 2 * TR, 'F4', .8), (32 + 2 * TR, TR, 'A4', .8), (33, 2.6, 'D5', .95), (36, 2 * TR, 'A4', .85), (36 + 2 * TR, TR, 'Bb4', .85), (37, 2.7, 'D5', .95), (40, 2 * TR, 'Bb4', .9), (40 + 2 * TR, TR, 'D5', .9), (41, 2.6, 'E5', 1.), (44, 2 * TR, 'D5', .9), (44 + 2 * TR, TR, 'Bb4', .9), (45, 2.6, 'A4', .95), *vel(T4, 1.1)]
# --- all of it: the sentence complete, for the Eye and the dawn -------------------------------------------------
TUTTI = {'S': [vel(THEME, 1.), vel(THEME, .8)], 'A': [(0, 7.6, 'E4', .75), (8, 7.6, 'D4', .75), (16, 7.6, 'Bb3', .75), (24, 7.6, 'D4', .75), (32, 7.6, 'D4', .8), (40, 7.6, 'F4', .8), (48, 7.6, 'E4', .85), (56, 7.6, 'F4', .9)],
         'T': [vel(tr(THEME, -12), .8), hold(['A3', 'F3', 'D3', 'E3', 'A3', 'Bb3', 'A3', 'D4'], v=.75)], 'B': hold(['D3', 'Bb2', 'G2', 'A2', 'F2', 'G2', 'A2', 'Bb2'], v=.95)}
