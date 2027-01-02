#!/usr/bin/env python3
"""Split + master Lucy's narration.

Reads the raw takes in assets-src/vo, cuts them into individual lines on real
silences (not on the TTS word stamps, which run a little late), levels every
line to a common loudness while keeping whispers quieter than speech, and
writes public/vo/<id>.mp3 plus src/story/vo.json (durations + word timings
for the captions).
"""
import json, os, subprocess, sys
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, iirpeak, lfilter
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SR = 44100

# id: (take, start, end, text, gain offset dB)
W = lambda s: s
LINES = {
 'intro_1':  ('intro', 0.24, 3.64,  'Before there were words… there was the dark.', -1.5),
 'intro_2':  ('intro', 5.08, 8.88,  'Three million years ago, I stood at the edge of the water.', 0),
 'intro_3':  ('intro', 10.08, 11.0, 'And I looked up.', 0),
 'intro_4':  ('intro', 12.56, 15.8, 'I had no name for it. I had no name for anything.', 0),
 'intro_5':  ('intro', 16.64, 17.71,'Only the light.', 0),
 'intro_6':  ('intro', 18.56, 20.56,'And the light… was moving.', 0),
 'intro_7':  ('intro', 21.92, 24.8, 'You found my bones. You called me Lucy.', 0),
 'intro_8':  ('intro', 25.6, 27.24, 'It means… light.', 0),
 'intro_9':  ('intro', 28.56, 30.44,'But you never asked me what I saw.', 0),
 'intro_10': ('intro', 31.6, 32.16, 'Come.', -3),
 'intro_11': ('intro', 32.8, 33.68, 'I’ll show you.', -3),
 'deep_1':   ('realms_a', 0.16, 4.72,  'Go gently. Or go fast. The dark won’t mind.', 0),
 'deep_2':   ('realms_a', 6.053, 8.96, 'At the center of everything, there is an Eye.', 0),
 'deep_3':   ('realms_a', 9.968, 13.733,'Do not be afraid of it. It is only… asleep.', 0),
 'deep_4':   ('realms_a', 15.04, 17.92,'Four songs will wake it. Go and find them.', 0),
 'nave_1':   ('realms_a', 19.072, 24.24,'Long after me… your people stacked stone, upon stone, upon stone.', 0),
 'nave_2':   ('realms_a', 25.28, 27.6, 'Just to hold the light a little longer.', 0),
 'nave_3':   ('realms_a', 28.32, 28.96,'Listen.', -3),
 'nave_4':   ('realms_a', 30.048, 32.08,'Even stone… wants to dance.', 0),
 'sea_1':    ('realms_a', 33.173, 37.528,'We came up out of this water, you and I. It still knows us.', 0),
 'sea_2':    ('realms_a', 38.28, 44.4, 'They were singing in the dark before I was born. They never once asked… who was listening.', 0),
 'garden_1': ('realms_b', 0.08, 5.84, 'I slept beneath grass like this. Three million years. It was never dark.', 0),
 'garden_2': ('realms_b', 7.12, 10.96,'Nothing is lost. It only blooms… somewhere else.', 0),
 'dunes_1':  ('realms_b', 11.76, 18.72,'This is the dust that kept me. Every grain of it was a mountain once. And every mountain… a star.', 0),
 'dunes_2':  ('realms_b', 19.493, 24.64,'They carved giants, so they would not feel so small. You were never small.', 0),
 'eye_1':    ('realms_b', 25.28, 28.56,'All four. Oh… it remembers you.', 0),
 'eye_2':    ('realms_b', 29.333, 30.48,'Don’t look away.', -3),
 'end_1':    ('epilogue', 0.16, 3.84, 'That night… by the water… I looked up.', 0),
 'end_2':    ('epilogue', 4.56, 6.88, 'And I saw a light. Moving.', 0),
 'end_3':    ('epilogue', 7.92, 8.96, 'It was you.', -3),
 'end_4':    ('epilogue', 10.24, 12.88,'Where I was found, they call me Dinkinesh.', 0),
 'end_5':    ('epilogue', 13.328, 15.52,'It means… you are marvelous.', 0),
 'end_6':    ('epilogue', 16.36, 19.04,'I always thought… it was meant for you.', -1),
}
WORDS = json.load(open(os.path.join(ROOT, 'assets-src/vo/words.json')))

def load(take):
    raw = subprocess.run(['ffmpeg','-v','error','-i',f'{ROOT}/assets-src/vo/{take}.mp3','-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

def env_db(x, win=0.01):
    n = int(win*SR); p = np.convolve(x*x, np.ones(n)/n, 'same')
    return 10*np.log10(p+1e-12)

def shelf(x, f, g_db, kind):
    # simple shelf from one-pole split
    sos = butter(1, f/(SR/2), 'lowpass' if kind=='low' else 'highpass', output='sos')
    return x + (10**(g_db/20)-1)*sosfiltfilt(sos, x)

def bell(x, f, q, g_db):
    b, a = iirpeak(f/(SR/2), q)
    return x + (10**(g_db/20)-1)*lfilter(b, a, x)

def compress(x, thr=-24, ratio=2.4, att=0.006, rel=0.16):
    e = env_db(x, 0.008); g = np.minimum(0, (thr-e)*(1-1/ratio))
    out = np.empty_like(g); s = 0.0; ca=np.exp(-1/(att*SR)); cr=np.exp(-1/(rel*SR))
    for i, t in enumerate(g):
        c = ca if t < s else cr
        s = c*s + (1-c)*t; out[i] = s
    return x*10**(out/20)

def gated_rms_db(x):
    e = env_db(x, 0.05); m = e > (e.max()-28)
    return 10*np.log10((x[m]**2).mean()+1e-12)

def cut(x, s, e, prev_e, next_s):
    d = env_db(x); quiet = d < -58
    a = int(max(prev_e, s-0.45)*SR); i = int(s*SR)+int(0.03*SR); i=min(i,len(x)-1)
    while i > a and not quiet[i]: i -= 1
    b = int(min(next_s, e+0.9)*SR) if next_s else len(x)
    b = min(b, len(x)); j = max(int(e*SR)-int(0.12*SR), i+1); j=min(j,len(x)-1)
    run = 0; k = j
    while k < b:
        run = run+1 if quiet[k] else 0
        if run > 0.12*SR: k -= int(run); break
        k += 1
    return max(0, i-int(0.02*SR)), min(len(x), k+int(0.06*SR))

def main():
    os.makedirs(f'{ROOT}/public/vo', exist_ok=True)
    takes = {t: load(t) for t in {l[0] for l in LINES.values()}}
    ids = list(LINES); man = {}
    for n, id in enumerate(ids):
        take, s, e, text, off = LINES[id]; x = takes[take]
        pe = LINES[ids[n-1]][2] if n and LINES[ids[n-1]][0]==take else 0
        ns = LINES[ids[n+1]][1] if n+1 < len(ids) and LINES[ids[n+1]][0]==take else None
        i, j = cut(x, s, e, pe, ns); y = x[i:j].copy()
        y = sosfiltfilt(butter(2, 65/(SR/2), 'highpass', output='sos'), y)
        y = shelf(y, 190, 2.2, 'low'); y = bell(y, 380, 1.0, -2.0)
        y = bell(y, 4200, 0.9, 2.2);   y = shelf(y, 9500, 3.0, 'high')
        y = compress(y); y *= 10**((-20+off-gated_rms_db(y))/20)
        pk = np.abs(y).max(); lim = 10**(-1.2/20)
        if pk > lim: y = np.tanh(y/pk*1.1)/np.tanh(1.1)*lim
        fi, fo = int(.012*SR), int(.09*SR)
        y[:fi] *= np.linspace(0,1,fi)**2; y[-fo:] *= np.linspace(1,0,fo)**2
        subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','112k',f'{ROOT}/public/vo/{id}.mp3'],input=y.astype(np.float32).tobytes(),check=True)
        t0 = i/SR
        ws = [dict(w=('Dinkinesh.' if w[0].startswith('/') else w[0]).replace("'",'’').replace('...','…'), s=round(max(0,w[1]-t0),3), e=round(w[2]-t0,3))
              for w in WORDS[take] if not w[0].startswith('[') and not w[0].endswith(']') and w[1] >= s-0.02 and w[2] <= e+0.02]
        man[id] = dict(dur=round(len(y)/SR,3), text=text, words=ws)
        joined = ' '.join(w['w'] for w in ws)
        flag = '' if joined.replace(' ','')==text.replace(' ','') else f'  <-- MISMATCH: {joined}'
        print(f'{id:9s} {len(y)/SR:5.2f}s rms {gated_rms_db(y):6.1f} peak {20*np.log10(np.abs(y).max()):5.1f}{flag}')
    json.dump(man, open(f'{ROOT}/src/story/vo.json','w'), ensure_ascii=False, indent=1)
main()
