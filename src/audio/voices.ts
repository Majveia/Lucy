import * as THREE from 'three';
import type { Bank, Clip } from './bank';
import { MAN } from './bank';
import { glide, type Mixer } from './mixer';
import { CYCLE, hz } from './score';

export interface Shot { gain?: number; rate?: number; pan?: number; lp?: number; pos?: THREE.Vector3 | null; send?: number; echo?: number; dur?: number; attack?: number; far?: number; to?: AudioNode; release?: number; /** a standing wave: [Hz, seconds], the sound swings between two places and comes to rest */ stand?: [number, number]; /** never refused, however busy the players are */ must?: boolean }
const KEYS: Record<string, { sprite: string; pre: string; at: number[] }> = {}; const keys = (sprite: string, pre: string, as = pre) => { KEYS[as] = { sprite, pre, at: Object.keys(MAN.sprites[sprite] ?? {}).filter(k => k.startsWith(pre)).map(k => +k.slice(pre.length)).sort((a, b) => a - b) }; }; for (const n of ['kora', 'krar', 'piano', 'glass', 'mallet', 'bell', 'stab']) keys('keys', n); /* the rider's throat, one colour per world */ for (const n of ['nave', 'sea', 'garden', 'dunes', 'deep']) keys('song', n, 'v_' + n);

/** plays clips: one-shots, tuned notes, positional things. Every source cleans up after itself */
export class Player2 {
  live = 0; hrtf: boolean; cap: number;
  constructor(readonly m: Mixer, readonly bank: Bank, readonly level: number) { this.hrtf = level >= 2; this.cap = level >= 3 ? 96 : level === 2 ? 64 : 36; }
  /** the machine cannot keep up: fewer voices, simpler places; 0 = all is well */
  strain(k: number) { const full = this.level >= 3 ? 96 : this.level === 2 ? 64 : 36; this.cap = Math.round(full * [1, 0.55, 0.3][k]); this.hrtf = this.level >= 2 && k === 0; }
  panner(p: THREE.Vector3, far = 14) { const n = this.m.ac.createPanner(); n.panningModel = this.hrtf ? 'HRTF' : 'equalpower'; n.distanceModel = 'inverse'; n.refDistance = far; n.rolloffFactor = 0.85; n.maxDistance = 20000; Player2.place(n, p); return n; }
  static place(n: PannerNode, p: THREE.Vector3, now?: number) { if (n.positionX) { if (now === undefined) { n.positionX.value = p.x; n.positionY.value = p.y; n.positionZ.value = p.z; } else { n.positionX.setTargetAtTime(p.x, now, 0.05); n.positionY.setTargetAtTime(p.y, now, 0.05); n.positionZ.setTargetAtTime(p.z, now, 0.05); } } else (n as any).setPosition(p.x, p.y, p.z); }
  clip(c: Clip | null, t: number, out: AudioNode, o: Shot = {}): { stop: (at: number, tau?: number) => void; end: number } | null {
    if (!c || (o.gain ?? 1) < 0.0015 || (this.live > this.cap && !o.must)) return null; const { ac } = this.m, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = c.buf; const rate = o.rate ?? 1; s.playbackRate.value = rate; t = Math.max(t, ac.currentTime); const dur = Math.min(o.dur ?? 99, c.dur / rate), v = o.gain ?? 1;
    if (o.attack) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + o.attack); } else g.gain.setValueAtTime(v, t); if (o.dur && o.dur < c.dur / rate) g.gain.setTargetAtTime(0, t + dur, o.release ?? 0.05);
    let n: AudioNode = g; s.connect(g); const extra: AudioNode[] = [g]; if (o.lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = 0.3; n.connect(f); n = f; extra.push(f); }
    const osc: OscillatorNode[] = []; if (o.stand) { const [hz_, sec] = o.stand, w = ac.createOscillator(), d = ac.createGain(), a = ac.createGain(); w.frequency.value = hz_; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(0.34, t + 0.32); d.gain.setValueAtTime(0.34, t + sec * 0.84); d.gain.linearRampToValueAtTime(0, t + sec * 1.08); a.gain.value = 1; w.connect(d).connect(a.gain); n.connect(a); n = a; extra.push(d, a); if (this.level >= 2 && !o.pos && ac.createStereoPanner) { const p = ac.createStereoPanner(), q = ac.createGain(); q.gain.value = 1.9; d.connect(q).connect(p.pan); n.connect(p); n = p; extra.push(p, q); } w.start(t); w.stop(t + sec * 1.1); osc.push(w); }
    if (o.pos) { const p = this.panner(o.pos, o.far); n.connect(p); n = p; extra.push(p); } else if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); n.connect(p); n = p; extra.push(p); }
    n.connect(o.to ?? out); const tap = (to: AudioNode, a?: number) => { if (!a) return; const e = ac.createGain(); e.gain.value = a; n.connect(e).connect(to); extra.push(e); }; tap(this.m.send, o.send); tap(this.m.echo, o.echo);
    s.start(t, c.at, c.dur); const end = t + dur + (o.dur ? (o.release ?? 0.05) * 6 : 0); s.stop(end + 0.02); this.live++; s.onended = () => { this.live--; s.disconnect(); for (const e of extra) e.disconnect(); };
    return { end, stop: (at, tau = 0.03) => { try { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0, at, tau); s.stop(at + tau * 8); } catch { /* already over */ } } };
  }
  /** a note that stands as long as it is asked for: it begins softly, turns in a loop nobody hears, and closes like a mouth. `hum`: with the lips shut */
  hold(name: string, t: number, out: AudioNode, o: { gain: number; send?: number; hum?: boolean }): { stop: (at: number, tau?: number) => void } | null {
    const c = this.bank.reel(name), h = MAN.holds?.[name]; if (!c || !h) return null; const { ac } = this.m, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), open = o.hum ? 820 : 11000; s.buffer = c.buf; s.loop = true; s.loopStart = c.at + h[0]; s.loopEnd = c.at + h[1]; f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = open; g.gain.value = o.gain; t = Math.max(t, ac.currentTime); s.connect(f).connect(g).connect(out); let e: GainNode | null = null; if (o.send) { e = ac.createGain(); e.gain.value = o.send; g.connect(e).connect(this.m.send); }
    s.start(t, c.at); this.live++; s.onended = () => { this.live--; for (const n of [s, f, g, e]) n?.disconnect(); }; let over = false; return { stop: (at, tau = 0.13) => { if (over) return; over = true; at = Math.max(at, ac.currentTime); try { g.gain.cancelScheduledValues(at); g.gain.setTargetAtTime(0, at, tau); f.frequency.setTargetAtTime(520, at, tau * 1.3); s.playbackRate.setTargetAtTime(0.986, at + 0.02, 0.16); s.stop(at + tau * 9); } catch { /* already over */ } } };
  }
  shot(sprite: string, name: string, t: number, out: AudioNode, o?: Shot) { return this.clip(this.bank.clip(sprite, name), t, out, o); }
  /** a tuned note from the nearest sample, `alt` prefers the neighbour so that repeated notes differ */
  note(inst: string, midi: number, t: number, out: AudioNode, o: Shot = {}, alt = 0) {
    const k = KEYS[inst]; if (!k?.at.length) return null; let b = 0; for (let i = 1; i < k.at.length; i++) if (Math.abs(k.at[i] - midi) < Math.abs(k.at[b] - midi)) b = i; if (alt) { const j = b + (midi >= k.at[b] ? 1 : -1); if (k.at[j] !== undefined && Math.abs(k.at[j] - midi) <= 3) b = j; }
    if (this.level <= 1 && !o.dur && !o.must) o = { ...o, dur: 1.5, release: 0.22 }; // phones: short tails, the room keeps the rest
    return this.clip(this.bank.clip(k.sprite, k.pre + k.at[b]), t, out, { ...o, rate: (o.rate ?? 1) * Math.pow(2, (midi - k.at[b]) / 12) });
  }
}

/** One long phrase that returns every cycle: started ahead of time, never looped, tails overlap, two modes cross at a beat */
export class Stem {
  target = 0; private on: { h: { stop: (at: number, tau?: number) => void; end: number }; cyc: number; maj: boolean }[] = []; private idle = 0;
  constructor(readonly name: string, private p: Player2, readonly out: AudioNode, private files: [string | null, string | null]) {}
  file(major: boolean) { return this.files[major ? 1 : 0] ?? this.files[major ? 0 : 1]!; }
  /** pos(t) in beats, at(b) context time of an absolute beat */
  run(now: number, pos: number, at: (b: number) => number, major: boolean, snap: number | null = null, rest = -1e9) {
    this.on = this.on.filter(o => o.h.end > now); if (this.target < 0.003) { this.idle += 1; if (this.idle > 150) this.stop(now, 0.25); return; } this.idle = 0;
    const f = this.file(major), I = MAN.stems[f], r = this.p.bank.ready.get(f); if (!I || !r) return; const look = 0.55;
    const CY = I.cyc ?? CYCLE; for (const cyc of [Math.floor(pos / CY), Math.floor(pos / CY) + 1]) {
      const b0 = cyc * CY + I.b0, t0 = at(b0) - (I.at - (MAN.head - MAN.mark)), t1 = at(cyc * CY + I.b1); if (now + look < t0 || now > t1 - 0.4 || cyc * CY + I.b1 <= rest + 0.5) continue; const cur = this.on.find(o => o.cyc === cyc); if (cur && cur.maj === major) continue; if (cur && this.files[0] === null) continue;
      const late = now > t0 - 0.02, hard = late && snap !== null && !cur, t = hard ? Math.max(now, at(snap!)) : late ? at(Math.ceil(pos + 0.35)) : t0; const off = Math.max(0, t - t0); const c: Clip = { buf: r.buf, at: r.zero + (MAN.head - MAN.mark) + off, dur: I.dur - off }; const h = this.p.clip(c, t, this.out, { gain: 1, attack: hard ? 0.004 : late ? 0.09 : 0 }); if (!h) return; if (cur) { cur.h.stop(t, 0.05); cur.cyc = -1e9; } this.on.push({ h, cyc, maj: major });
    }
  }
  stop(now: number, tau = 0.04) { for (const o of this.on) o.h.stop(now, tau); this.on = []; }
}

/** seamless loops: drones, clouds, beds */
export class Loop {
  readonly g: GainNode; private s: AudioBufferSourceNode | null = null; target = 0; private quiet = 0;
  /** where in the loop to begin, seconds; otherwise anywhere */ seek: (() => number) | null = null;
  constructor(readonly file: string, private m: Mixer, private bank: Bank, readonly out: AudioNode, private rate = 1, send = 0) { this.g = m.ac.createGain(); this.g.gain.value = 0; this.g.connect(out); if (send) { const e = m.ac.createGain(); e.gain.value = send; this.g.connect(e).connect(m.send); } }
  run(now: number, tau = 0.8) {
    if (this.target > 0.002 && !this.s) { const r = this.bank.ready.get(this.file), L = MAN.loops[this.file]; if (!r || !L) { this.bank.load(this.m.ac, this.file); return; } const s = this.m.ac.createBufferSource(); s.buffer = r.buf; s.loop = true; s.loopStart = r.zero + L.at; s.loopEnd = r.zero + L.at + L.dur; s.playbackRate.value = this.rate; s.connect(this.g); const q = this.seek?.(); s.start(now, r.zero + L.at + (q === undefined ? Math.random() * 0.9 * L.dur : ((q % L.dur) + L.dur) % L.dur)); this.s = s; }
    glide(this.g.gain, this.s ? this.target : 0, now, tau); if (this.target <= 0.002 && this.s) { if (++this.quiet > 400) { try { this.s.stop(); } catch { /* fine */ } this.s.disconnect(); this.s = null; } } else this.quiet = 0;
  }
}

/** the sub: one steady voice, a warm harmonic layer that opens with flow, an octave below when there is room */
export class Bass {
  private o: OscillatorNode[] = []; private env: GainNode; private low: GainNode; readonly lp: BiquadFilterNode; readonly out: GainNode;
  constructor(m: Mixer, to: AudioNode) {
    const { ac } = m; const mk = (type: OscillatorType, g: number) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = 55; const a = ac.createGain(); a.gain.value = g; o.connect(a); o.start(); this.o.push(o); return a; };
    this.env = ac.createGain(); this.env.gain.value = 0; this.lp = ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 220; this.lp.Q.value = 0.9; const sh = ac.createWaveShaper(); const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(1.6 * x) / Math.tanh(1.6); } sh.curve = c;
    this.out = ac.createGain(); this.out.gain.value = 0; mk('sine', 0.8).connect(this.env); this.low = mk('sine', 0); this.low.connect(this.env); mk('sawtooth', 0.30).connect(this.lp); this.lp.connect(this.env); this.env.connect(sh).connect(this.out).connect(to);
  }
  note(t: number, midi: number, dur: number, vel: number) { const f = hz(midi); this.low.gain.setTargetAtTime(midi >= 36 ? 0.6 : 0, t, 0.01); this.o[0].frequency.setTargetAtTime(f, t, 0.009); this.o[1].frequency.setTargetAtTime(f / 2, t, 0.009); this.o[2].frequency.setTargetAtTime(f, t, 0.009); this.env.gain.setTargetAtTime(vel, t, 0.007); this.env.gain.setTargetAtTime(vel * 0.72, t + 0.09, 0.12); this.env.gain.setTargetAtTime(0, t + dur, 0.035); }
  hush(now: number) { this.env.gain.cancelScheduledValues(now); this.env.gain.setTargetAtTime(0, now, 0.02); }
}

/** the stair that never ends: seven saws an octave apart, rising for ever */
export class Shepard {
  private o: { s: OscillatorNode; g: GainNode; p: number }[] = []; readonly out: GainNode; private lp: BiquadFilterNode; private live = false; target = 0; rate = 0.05; bright = 900;
  constructor(private m: Mixer, to: AudioNode) { this.out = m.ac.createGain(); this.out.gain.value = 0; this.lp = m.ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 900; this.lp.Q.value = 0.7; this.lp.connect(this.out).connect(to); const e = m.ac.createGain(); e.gain.value = 0.5; this.out.connect(e).connect(m.send); }
  run(now: number, dt: number) {
    if (this.target > 0.002 && !this.live) { this.live = true; for (let i = 0; i < 7; i++) for (const d of [-5, 5]) { const s = this.m.ac.createOscillator(), g = this.m.ac.createGain(); s.type = i < 2 ? 'triangle' : 'sawtooth'; s.detune.value = d; g.gain.value = 0; s.connect(g).connect(this.lp); s.start(); this.o.push({ s, g, p: i / 7 }); } }
    if (!this.live) return; glide(this.out.gain, this.target, now, 0.09); glide(this.lp.frequency, this.bright, now, 0.1);
    for (const o of this.o) { o.p += (this.rate * dt) / 7; const wrap = o.p >= 1; if (wrap) o.p -= 1; const f = 36.7 * Math.pow(2, o.p * 7), a = Math.pow(Math.sin(Math.PI * o.p), 2) * 0.22 * Math.pow(f / 200, -0.35); if (wrap) o.s.frequency.setValueAtTime(f, now); else o.s.frequency.setTargetAtTime(f, now, 0.02); o.g.gain.setTargetAtTime(a, now, 0.03); }
    if (this.target <= 0.002 && this.out.gain.value < 0.0005) { for (const o of this.o) { try { o.s.stop(); } catch { /* fine */ } o.s.disconnect(); o.g.disconnect(); } this.o = []; this.live = false; }
  }
}
