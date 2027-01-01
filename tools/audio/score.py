"""
LUCY: the score, round 3. THE UNIVERSE HUMS A MELODY WHOSE LAST NOTE IS MISSING.

  THE THEME, eight notes, four bars, short-LONG | short-short-long | short-LONG | LONG:

        D A - - | F G D - - | F A - - - | B - - -
        1 2       3 4 5       6 7         8

  1-2 the look: from the ground (D) to the star (A).  3-5 what is it? and down to the ground again.  6-7 she climbs back and rests on the star.
  8 is missing. The A that is held under the whole work since round 2 IS the seventh note, waiting for it.
  Two modes of the same five places:  asleep D F G A C (bati, no semitone anywhere), awake D E F# A (tizita), and the fifth place, B, does not exist
  in this universe before `eye.drop`: nobody plays it, no chord contains it. The chord on G therefore stands everywhere without its third; the eighth note is that third.

  112 bpm for all. nave: chords of four bars.  sea: 6/8, bars of three beats, cycle of 48.  garden: 4/4 with a cell of three that keeps turning.
  dunes: 12/8 over one drone, with an E flat against the D.  Times in beats, pitches as they sound asleep (F becomes F# when a world wakes).
"""
from dsp import m, major
BPM = 112.; BEAT = 60 / BPM; CYCLE = 64
THEME = [(0, 1, 'D4'), (1, 3, 'A4'), (4, 1, 'F4'), (5, .5, 'G4'), (5.5, 2.5, 'D4'), (8, 1, 'F4'), (9, 3, 'A4'), (12, 4, 'B4')]
FRAG = {'nave': (1, 3), 'sea': (3, 5), 'garden': (4, 6), 'dunes': (5, 7)}          # which notes each world remembers
def th(a=1, b=8, t0=0., k=1., semis=0, v=1., gap=.06):
    """notes a..b of the theme from beat t0, k times as slow, moved by semis"""
    o0 = THEME[a - 1][0]; return [(t0 + (s - o0) * k, d * k - (gap if i in (2, 4, 5, 7, 8) else 0), m(p) + semis, v[i - a] if isinstance(v, (list, tuple)) else v) for i, (s, d, p) in enumerate(THEME, 1) if a <= i <= b]
def tr(line, semis): return [(a, b, m(p) + semis, *v) for a, b, p, *v in line]
def vel(line, v): return [(a, b, p, v) for a, b, p, *_ in line]
def up3(p): p = m(p); return p + 1 if round(p) % 12 == 5 else p                     # asleep -> awake: only the third moves
def mode(line, maj): return [(a, b, up3(p) if maj else m(p), *v) for a, b, p, *v in line]
def sec(line, pre): return [(a * BEAT + pre, b * BEAT, p, *v) for a, b, p, *v in line]
def hold(names, beats=16, v=1., gap=.6): return [(i * beats, beats - gap, n, v) for i, n in enumerate(names) if n]

# ---- THE DEEP: four doors, one phrase at half speed (32 beats). After the seventh note eight beats of nothing: exactly the eighth
DOOR = {'nave': th(1, 3, 0, 2, 0, [.85, 1., .42]), 'sea': th(3, 5, 8, 2, 0, [.75, 1.45, .85]), 'garden': th(4, 6, 10, 2, 0, [1.05, .8, .95]), 'dunes': th(5, 7, 11, 2, 0, [.28, .6, 1.])}

# ---- THE NAVE: four chords of four bars. The highest voice says D, A, F so slowly that nobody notices; over the fourth chord the top stays open
ORGAN = {0: [hold(['D3', 'F2', 'A2', 'G2']), hold(['A3', 'C3', 'D3', 'D3']), hold(['D4', 'F3', 'A3', 'G3'], v=.9), hold([None, 'C4', 'D4', 'D4'], v=.8)],
         1: [hold(['D3', 'F2', 'A2', 'G2']), hold(['A3', 'D3', 'E3', 'D3']), hold(['D4', 'A3', 'A3', 'A3'], v=.9), hold(['E4', 'D4', 'D4', 'F4'], v=.8)]}
CHOIR = {'S': [(0, 15.2, 'D4', .75), (16, 15.2, 'A4', 1.), (32, 14.6, 'F4', .85)], 'A': [(0, 15.2, 'A3', .6), (16, 15.2, 'F4', .6), (32, 14.6, 'D4', .6), (48, 14., 'D4', .5)],
         'T': hold(['F3', 'C4', 'A3', 'G3'], v=.6), 'B': hold(['D3', 'F3', 'A2', 'G2'], v=.7)}
#      awake: sopranos and men throw the look to each other, and every time it is caught a little higher
N3 = lambda t, s=0, v=1., last=3.4: [(t, 1, m('D4') + s, .85 * v), (t + 1, 2.94, m('A4') + s, v), (t + 4, last, m('F4') + s, .9 * v)]
NAVE = {'S': N3(0) + N3(16) + N3(32, 0, 1.05) + [(40, 1, 'D4', .9), (41, 6.6, 'A4', 1.05)] + [(48, 1, 'D4', 1.), (49, 2.94, 'A4', 1.05), (52, 3.9, 'F4', 1.), (56, 1, 'A4', 1.05), (57, 6.4, 'D5', 1.1)],
        'A': hold(['A3', 'D4', 'D4', 'D4'], v=.5), 'T': N3(8, -12, .95) + N3(24, -12, .95) + [(32, 15.2, 'A3', .6)] + N3(56, -12, 1., 3.2), 'B': hold(['D3', 'F3', 'A2', 'G2'], v=.75)}

# ---- THE SEA: 6/8 (a bar is three beats), sixteen bars. F goes up to G and sinks to D: no instrument holds the G, it is only the crest of the wave
def wave(t, s=0, v=1., a=3., b=.9, c=5.): return [(t, a, m('F4') + s, .85 * v), (t + a, b, m('G4') + s, v), (t + a + b, c, m('D4') + s, .9 * v)]
SWELL = [(i * 12 + j * 3, 2.9, n, [.9, .6, .8, .5][j]) for i, c in enumerate((('D2', 'A2', 'D3'), ('F2', 'C3', 'A3'), ('C3', 'G3', 'D3'), ('G2', 'D3', 'G3'))) for n in c for j in range(4)]
SWELL1 = [(i * 12 + j * 3, 2.9, n, [.9, .6, .8, .5][j]) for i, c in enumerate((('D2', 'A2', 'F3'), ('F2', 'D3', 'A3'), ('A2', 'E3', 'D3'), ('G2', 'D3', 'A3'))) for n in c for j in range(4)]
SEA0 = wave(3) + wave(15, -12, .8) + wave(27, 0, .95)
SEA = wave(0, 0, 1., 3, .45, 5.4) + wave(12, 0, 1.05, 4.5, .45, 5.5) + [(24, 1.5, 'D4', .9)] + wave(25.5, 0, 1.1, 4.5, .45, 4.9) + [(36, 3, 'A4', 1.1), (39, 2.5, 'F4', 1.), (41.5, .45, 'G4', 1.), (41.95, 5.2, 'D4', .95)]
SEA2 = tr(wave(6, 0, .8, 3, .45, 5.2) + wave(18, 0, .85, 3, .45, 5.2) + wave(30, 0, .9, 3, .45, 5.2), -12) + [(0, 5.5, 'A2', .5), (42, 5.5, 'G2', .6)]

# ---- THE GARDEN: G D F is a leaf that keeps turning; the flute lets go of it and it turns on in the strings (KORA cells in score.ts)
def turn(t, n, last, hi=12, v=.9, q=.25): cell = ['G4', 'D4', 'F4']; return [(t + i * q, q * .98, m(cell[i % 3]) + hi, v * (.72 + .28 * (i % 3 == 0))) for i in range(n)] + [(t + n * q, last, m(cell[n % 3]) + hi, v)]
GARDEN0 = turn(1, 5, 3.6) + turn(9, 8, 3.2) + turn(17, 4, 4.6, v=.85) + [(25, .5, 'A5', .7), (25.5, .25, 'G5', .7), (25.75, .25, 'D5', .7), (26, 3.5, 'F5', .8)]
GARDEN = turn(0, 2, 1.4) + [(2, 1.9, 'A5', 1.)] + turn(4, 5, 2.5) + turn(8, 8, 1.9) + [(12, 1, 'D5', .9), (13, 2.6, 'A5', 1.)] + turn(16, 2, 1.4) + [(18, 1.9, 'A5', 1.)] + turn(20, 5, 2.5) + [(24, 1.5, 'E5', .9), (25.5, .5, 'F5', .9), (26, 2, 'A5', 1.), (28, 3.4, 'D5', .9)] \
    + turn(32, 11, 1.) + [(36, 1, 'D5', .9), (37, 2.8, 'A5', 1.05)] + turn(40, 8, 1.8) + [(44, 1, 'F5', .95), (45, 2.8, 'A5', 1.05)] + [(48, 1, 'D5', 1.), (49, 1.5, 'A5', 1.1), (50.5, .5, 'A5', 1.), (51, 1, 'D6', 1.1), (52, 3.6, 'A5', 1.05)] + turn(56, 8, 1.) + [(59, 1, 'F5', .9), (60, 3.3, 'A5', .95)]

# ---- THE DUST: twelve-eight, one drone, the fiddle bends D F A, and an E flat leans on the D
TR = 1 / 3
def bend(t, s=0, v=1., last=3.2): return [(t, 1, m('D4') + s, .9 * v), (t + 1, TR, m('Eb4') + s, .8 * v), (t + 1 + TR, 2 * TR, m('D4') + s, .85 * v), (t + 2, 2 * TR, m('D4') + s, .8 * v), (t + 2 + 2 * TR, TR, m('Eb4') + s, .8 * v), (t + 3, 1, m('F4') + s, .95 * v), (t + 4, last, m('A4') + s, v)]
DUNES0 = bend(0) + [(10, 2 * TR, 'A4', .7), (10 + 2 * TR, TR, 'F4', .7), (11, TR, 'Eb4', .7), (11 + TR, 3.6, 'D4', .8)] + bend(16, 0, 1.05, 4.6) + [(25, 2 * TR, 'F4', .7), (25 + 2 * TR, TR, 'Eb4', .7), (26, 4.2, 'D4', .75)]
DUNES = bend(0, 12, .95) + [(8, 2 * TR, 'A5', .9), (8 + 2 * TR, TR, 'F5', .9), (9, TR, 'Eb5', .85), (9 + TR, 1.6, 'D5', .9), (11, TR, 'Eb5', .85), (11 + TR, 2 * TR, 'D5', .85), (12, 3.2, 'A4', .9)] + bend(16, 12, 1.) + [(24, 1, 'A5', 1.), (25, 1, 'F5', .95), (26, TR, 'Eb5', .9), (26 + TR, 4.2, 'D5', .95)] \
    + [(32 + i * 2 + j, q, p, .9 + .03 * i) for i, (x, y) in enumerate((('D5', 'F5'), ('F5', 'A5'), ('D5', 'F5'), ('F5', 'A5'))) for j, q, p in ((0, 2 * TR, x), (2 * TR, TR, 'Eb5'), (1, .95, y))] + [(40, 3.4, 'D6', 1.1), (44, 1, 'A5', 1.), (45, TR, 'F5', .95), (45 + TR, TR, 'Eb5', .9), (45 + 2 * TR, 1.9, 'D5', .95)] + bend(48, 12, 1.1, 4.2) + [(57, TR, 'F5', .9), (57 + TR, TR, 'Eb5', .9), (57 + 2 * TR, 5.4, 'D5', .95)]
def orn(line, q=.10, step=1):   # the fiddle: a quick upper neighbour before the long notes, a quarter tone shy
    o = []
    for a, b, p, *v in line:
        if b >= 2.5: o += [(a, q, m(p) - .1, *v), (a + q, q, m(p) + step - .3, *v), (a + 2 * q, b - 2 * q, p, *v)]
        else: o.append((a, b, p, *v))
    return o

# ---- THE EYE, `eye.drop`: everybody, the whole theme, in the major form, and the eighth note. Four times sixteen beats; D | B minor | D over A | G with its third
ALL = th(1, 8)
OUT = [1.7, 1.5, 1.05, 1.05, 1.05, 1.1, 1.15, 1.3]                # the first two notes must get through the impact, and nobody may miss the last
def four(names, v, t0=0): return [(t0 + i * 4, 3.9, n, v) for i, n in enumerate(names) if n]
TUTTI = {'S': [tr(th(1, 8, 0, v=OUT), 12) + vel(ALL and th(1, 8, 16), .55) + vel(tr(th(1, 8, 32), 0), .6) + tr(th(1, 8, 48, v=1.), 12), th(1, 8, 0, v=OUT) + th(1, 8, 48, v=.95)],
         'A': [four(['F4', 'D4', 'D4', 'D4'], .8) + four(['F4', 'D4', 'E4', 'D4'], .4, 16) + four(['F4', 'D4', 'D4', 'D4'], .45, 32) + four(['F4', 'D4', 'D4', 'D4'], .8, 48)],
         'T': [tr(th(1, 8, 0, v=OUT), -12) + vel(tr(th(1, 7, 40), -12), .5) + tr(th(1, 8, 48, v=.95), -12), four(['A3', 'B3', 'A3', 'B3'], .8) + four(['A3', 'B3', 'A3', 'B3'], .4, 16) + four(['A3', None, None, None], .4, 32) + four(['A3', 'B3', 'A3', 'B3'], .8, 48)],
         'B': four(['D3', 'B2', 'A2', 'G2'], 1.) + four(['D3', 'B2', 'A2', 'G2'], .5, 16) + four(['D3', 'B2', 'A2', 'G2'], .5, 32) + four(['D3', 'B2', 'A2', 'G2'], 1., 48)}
TUTTI_BOW = tr(th(1, 8, 0, v=OUT), 0) + vel(th(1, 8, 16), .8) + vel(tr(th(1, 8, 32), -12), .7) + th(1, 8, 48, v=1.)
TUTTI_TOP = tr(th(1, 8, 0, v=OUT), 24) + vel(tr(th(1, 8, 16), 12), .8) + vel(tr(th(1, 8, 36)[:7], 12), .6) + tr(th(1, 8, 48, v=.9), 24)
