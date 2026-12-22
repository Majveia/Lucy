import type { RealmId } from '../core/types';

export const dB = (x: number) => Math.pow(10, x / 20);
/** set a parameter only when it really moved: keeps the automation timelines short */
export function glide(p: AudioParam, v: number, now: number, tau = 0.06) { const q = p as any; const l = q.__v; if (l !== undefined && Math.abs(v - l) <= Math.max(1e-4, Math.abs(l) * 0.012)) return; q.__v = v; p.setTargetAtTime(v, now, Math.max(tau, 0.001)); }

/** 2 ms look-ahead limiter that measures inter-sample peaks (4x polyphase), ceiling -1 dBTP */
const LIMITER = `const T=12,PH=[[],[],[]];for(let p=1;p<4;p++)for(let i=0;i<T;i++){const x=i-(T/2-1)-p/4;const s=Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x);PH[p-1].push(s*(0.5+0.5*Math.cos(Math.PI*x/(T/2+0.25))))}
class L extends AudioWorkletProcessor{constructor(){super();const N=this.N=Math.round(sampleRate*0.002);this.D=N+T;this.d=[new Float32Array(this.D),new Float32Array(this.D)];this.w=0;this.h=[new Float32Array(T*2),new Float32Array(T*2)];this.hp=0;this.q=new Float32Array(N+1);this.qi=new Float64Array(N+1);this.a=0;this.b=0;this.n=0;this.box=new Float32Array(N).fill(1);this.bs=N;this.bi=0;this.e=1;this.rel=1-Math.exp(-1/(sampleRate*0.11));this.c=Math.pow(10,-1.15/20);this.live=0}
process(I,O){const o=O[0],i=I[0],n=o[0].length,N=this.N,C=this.c;if(!i||!i.length){if(this.live<=0){return true}}else this.live=this.D+N;for(let k=0;k<n;k++){let p=0;for(let ch=0;ch<2;ch++){const x=i&&i.length?(i[ch]||i[0])[k]:0;const h=this.h[ch];h[this.hp]=x;h[this.hp+T]=x;const z=Math.abs(x);if(z>p)p=z;if(z>0.25){for(let f=0;f<3;f++){const c=PH[f];let s=0;const st=this.hp+T;for(let t=0;t<T;t++)s+=c[t]*h[st-t];s=Math.abs(s);if(s>p)p=s}}const d=this.d[ch];const y=d[this.w];d[this.w]=x;(o[ch]||o[0])[k]=y}
this.hp=(this.hp+1)%T;this.w=(this.w+1)%this.D;const g=p>C?C/p:1;const Q=this.q.length;while(this.b!==this.a&&this.q[(this.b-1+Q)%Q]>=g)this.b=(this.b-1+Q)%Q;this.q[this.b]=g;this.qi[this.b]=this.n;this.b=(this.b+1)%Q;while(this.qi[this.a]<=this.n-N)this.a=(this.a+1)%Q;const m=this.q[this.a];this.n++;this.e=m<this.e?m:Math.min(m,this.e+(1-this.e)*this.rel);this.bs+=this.e-this.box[this.bi];this.box[this.bi]=this.e;this.bi=(this.bi+1)%N;if(this.bi===0){let s=0;for(let t=0;t<N;t++)s+=this.box[t];this.bs=s}const G=this.bs/N;for(let ch=0;ch<o.length;ch++)o[ch][k]*=G}
this.live-=n;return true}}registerProcessor('lucy-limiter',L)`;

interface Room { lo: number; hi: number; x: number; pre: number; build: number; cut: number; er: [number, number, number][] }
/** designed rooms: low/high decay (s), crossover, pre-delay, how slowly the field builds, air cutoff, early echoes [s, left, right] */
const ROOMS: Record<string, Room> = {
  nave: { lo: 7.2, hi: 3.1, x: 1500, pre: 0.026, build: 0.055, cut: 9500, er: [[0.017, 0.3, 0.1], [0.029, 0.08, 0.3], [0.051, 0.22, 0.12], [0.078, 0.1, 0.2], [0.113, 0.12, 0.1]] },
  sea: { lo: 4.6, hi: 1.7, x: 900, pre: 0.045, build: 0.16, cut: 6000, er: [[0.31, 0.16, 0.05], [0.47, 0.04, 0.13], [0.73, 0.06, 0.05]] },
  garden: { lo: 1.5, hi: 1.05, x: 1800, pre: 0.008, build: 0.012, cut: 11000, er: [[0.013, 0.34, 0.05], [0.021, 0.06, 0.32], [0.034, 0.22, 0.1], [0.047, 0.09, 0.2], [0.069, 0.14, 0.05], [0.092, 0.04, 0.12]] },
  dunes: { lo: 3.1, hi: 1.25, x: 1100, pre: 0.02, build: 0.05, cut: 7000, er: [[0.19, 0.34, 0.08], [0.33, 0.07, 0.28], [0.52, 0.18, 0.06], [0.79, 0.04, 0.13]] },
  deep: { lo: 9.0, hi: 4.2, x: 1300, pre: 0.06, build: 0.32, cut: 8000, er: [] },
  eye: { lo: 7.6, hi: 4.0, x: 1500, pre: 0.03, build: 0.11, cut: 10500, er: [[0.037, 0.18, 0.05], [0.061, 0.05, 0.18]] },
  night: { lo: 2.4, hi: 0.9, x: 800, pre: 0.09, build: 0.1, cut: 5200, er: [[0.42, 0.1, 0.05], [0.66, 0.02, 0.07]] },
};
export function makeRoom(ac: BaseAudioContext, id: string, cap = 9): AudioBuffer {
  const R = ROOMS[id] ?? ROOMS.deep, sr = ac.sampleRate, k = Math.min(1, cap / R.lo), T = Math.min(cap, R.lo), n = Math.ceil((T + R.pre) * sr), b = ac.createBuffer(2, n, sr); let s = 0x2f6e2b1 + id.length * 7919; const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s | 0) / 2147483648; };
  let sum = 0; const p0 = Math.floor(R.pre * sr), ax = 1 - Math.exp((-2 * Math.PI * R.x) / sr);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let l1 = 0, l2 = 0, l3 = 0; const rl = Math.exp(-6.91 / (R.lo * k * sr)), rh = Math.exp(-6.91 / (R.hi * k * sr)); let gl = 1, gh = 1, bu = 0; const kb = 1 - Math.exp(-1 / (R.build * sr)); let ac1 = 0;
    for (let i = p0; i < n; i++) { if (((i - p0) & 255) === 0) { const f = R.cut * (0.35 + 0.65 * Math.exp((-(i - p0) / sr) * 1.1)); ac1 = 1 - Math.exp((-2 * Math.PI * f) / sr); } const x = rnd() + rnd(); l1 += (x - l1) * ax; const h = x - l1; l2 += (h - l2) * ac1; l3 += (l1 - l3) * 0.0052; bu += (1 - bu) * kb; gl *= rl; gh *= rh; d[i] = ((l1 - l3) * gl * 1.25 + l2 * gh * 0.62) * bu; }
    const fo = Math.floor(sr * 0.25); for (let i = 0; i < fo; i++) d[n - 1 - i] *= i / fo; for (let i = 0; i < n; i++) sum += d[i] * d[i];
  }
  const g = 1 / Math.sqrt(sum / 2); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] *= g; for (const [t, L, Rr] of R.er) { const a = (c ? Rr : L) * 0.8, i0 = Math.floor(t * sr); let y = 0; for (let j = 0; j < 90 && i0 + j < n; j++) { y += ((j === 0 ? 1 : 0) - y) * 0.42; d[i0 + j] += y * a; } } }
  return b;
}

/**
 *  tonal layers -> pump (kick breath) -> tone (air high-pass, dive low-pass) -> music -> duck -> carve -> gate -> glue -> limiter -> master
 *  drums, bass ----------------------------^          reverb, echo -> wetPump -> over --^                  ^       ^
 *  sfx, ambience (each with its own duck) ----------------------------------------------------------------'       |
 *  voice (never gated: she speaks into the silence) --------------------------------------------------------------'
 */
export class Mixer {
  readonly pump: GainNode; readonly tone: GainNode; readonly over: GainNode; readonly music: GainNode; readonly duck: GainNode; readonly sfx: GainNode; readonly amb: GainNode; readonly voice: GainNode; readonly send: GainNode; readonly echo: GainNode; readonly pre: GainNode; readonly gate: GainNode; readonly master: GainNode; readonly air: BiquadFilterNode; readonly dive: BiquadFilterNode; readonly wetPump: GainNode; readonly sfxDuck: GainNode; readonly ambDuck: GainNode; readonly carve: BiquadFilterNode; readonly analyser: AnalyserNode; readonly noise: AudioBuffer;
  private room: { id: string; conv: ConvolverNode; g: GainNode } | null = null; private irs = new Map<string, AudioBuffer>(); cap: number;
  constructor(readonly ac: BaseAudioContext, readonly level: number, beat: number) {
    const G = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; }; this.cap = level <= 0 ? 2.6 : level === 1 ? 4.5 : 9;
    this.pump = G(); this.wetPump = G(); this.tone = G(); this.over = G(); this.music = G(); this.duck = G(); this.sfx = G(); this.amb = G(); this.voice = G(); this.send = G(); this.echo = G(); this.pre = G(); this.gate = G(); this.master = G(0.9); this.sfxDuck = G(); this.ambDuck = G();
    this.air = ac.createBiquadFilter(); this.air.type = 'highpass'; this.air.frequency.value = 18; this.air.Q.value = 0.6; this.dive = ac.createBiquadFilter(); this.dive.type = 'lowpass'; this.dive.frequency.value = 20000; this.dive.Q.value = 0.5;
    this.pump.connect(this.tone); this.tone.connect(this.air).connect(this.dive).connect(this.music); this.wetPump.connect(this.over); this.over.connect(this.music); this.carve = ac.createBiquadFilter(); this.carve.type = 'peaking'; this.carve.frequency.value = 2300; this.carve.Q.value = 0.6; this.carve.gain.value = 0; this.music.connect(this.duck).connect(this.carve).connect(this.gate); this.sfx.connect(this.sfxDuck).connect(this.gate); this.amb.connect(this.ambDuck).connect(this.gate); this.gate.connect(this.pre); this.voice.connect(this.pre);
    // dotted-eighth ping-pong, darker with every repeat
    const dl = ac.createDelay(2), dr = ac.createDelay(2), fb = G(0.44), lp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(), mg = ac.createChannelMerger(2); dl.delayTime.value = beat * 0.75; dr.delayTime.value = beat * 0.75; lp.type = 'lowpass'; lp.frequency.value = 2900; lp.Q.value = 0.4; hp.type = 'highpass'; hp.frequency.value = 280; hp.Q.value = 0.4;
    this.echo.connect(hp).connect(dl); dl.connect(lp).connect(dr); dr.connect(fb).connect(dl); dl.connect(mg, 0, 0); dr.connect(mg, 0, 1); const eg = G(0.8); mg.connect(eg); eg.connect(this.wetPump); const es = G(0.35); eg.connect(es).connect(this.send);
    const glue = ac.createDynamicsCompressor(); glue.threshold.value = -17; glue.knee.value = 14; glue.ratio.value = 2; glue.attack.value = 0.018; glue.release.value = 0.24; const trim = G(dB(-3.4)); this.pre.connect(glue).connect(trim);
    this.analyser = ac.createAnalyser(); this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0; trim.connect(this.analyser); this.tail = trim; this.master.connect(ac.destination); this.fallback();
    const sr = ac.sampleRate, N = Math.floor(sr * 3.7); this.noise = ac.createBuffer(2, N, sr); for (let c = 0; c < 2; c++) { const d = this.noise.getChannelData(c); let s = 12345 + c * 777; for (let i = 0; i < N; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = s / 2147483648; } const w = Math.floor(sr * 0.05); for (let i = 0; i < w; i++) { const k = i / w; d[i] = d[i] * Math.sqrt(k) + d[N - w + i] * Math.sqrt(1 - k); } }
  }
  /** seamless part of the noise buffer */
  get noiseLoop() { return this.noise.duration - 0.05; }
  private tail: AudioNode; private lim: AudioNode[] = [];
  private fallback() { const c = this.ac.createDynamicsCompressor(); c.threshold.value = -4; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.001; c.release.value = 0.09; const g = this.ac.createGain(); g.gain.value = 0.72; this.tail.connect(c).connect(g).connect(this.master); this.lim = [c, g]; }
  async limiter() {
    const ac = this.ac as any; if (!ac.audioWorklet || typeof AudioWorkletNode === 'undefined') return false; const url = URL.createObjectURL(new Blob([LIMITER], { type: 'application/javascript' }));
    try { await ac.audioWorklet.addModule(url); const n = new AudioWorkletNode(ac, 'lucy-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); this.tail.disconnect(this.lim[0]); this.lim[1].disconnect(); this.tail.connect(n).connect(this.master); this.lim = [n]; return true; } catch { return false; } finally { URL.revokeObjectURL(url); }
  }
  /** housekeeping on the audio clock, so that a sleeping tab or an offline render cannot cut a tail */
  private trash: { at: number; f: () => void }[] = [];
  later(at: number, f: () => void) { this.trash.push({ at, f }); }
  sweep(now: number) { if (this.trash.length && this.trash.some(t => t.at <= now)) { const due = this.trash.filter(t => t.at <= now); this.trash = this.trash.filter(t => t.at > now); for (const t of due) { try { t.f(); } catch { /* already gone */ } } } }
  /** walk into another space; the old one rings out behind you */
  space(id: RealmId | string, now: number, fadeS = 1.6) {
    if (this.room?.id === id) return; let ir = this.irs.get(id); if (!ir) { ir = makeRoom(this.ac, id, this.cap); this.irs.set(id, ir); if (this.irs.size > 2) for (const k of this.irs.keys()) if (k !== id && k !== this.room?.id) { this.irs.delete(k); break; } }
    const conv = this.ac.createConvolver(); conv.normalize = false; conv.buffer = ir; const g = this.ac.createGain(); g.gain.value = 0; this.send.connect(conv).connect(g).connect(this.wetPump); g.gain.setValueAtTime(this.room ? 0 : 1, now); g.gain.linearRampToValueAtTime(1, now + fadeS);
    const old = this.room; if (old) { try { this.send.disconnect(old.conv); } catch { /* already gone */ } old.g.gain.setTargetAtTime(0, now + fadeS * 0.5, fadeS); this.later(now + fadeS * 5 + 1, () => { old.conv.disconnect(); old.g.disconnect(); }); } this.room = { id, conv, g };
  }
  /** silence that is really silent: forget every tail */
  flush(now: number) { const r = this.room; if (!r) return; try { this.send.disconnect(r.conv); } catch { /* fine */ } r.g.gain.cancelScheduledValues(now); r.g.gain.setTargetAtTime(0, now, 0.012); const dead = r; this.later(now + 0.4, () => { dead.conv.disconnect(); dead.g.disconnect(); }); const id = r.id; this.room = null; this.space(id, now, 0.01); }
}
