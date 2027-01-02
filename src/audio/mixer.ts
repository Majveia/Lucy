import type { RealmId } from '../core/types';

export const dB = (x: number) => Math.pow(10, x / 20);
/** set a parameter only when it really moved: keeps the automation timelines short */
export function glide(p: AudioParam, v: number, now: number, tau = 0.06) { const q = p as any; const l = q.__v; if (l !== undefined && Math.abs(v - l) <= Math.max(1e-4, Math.abs(l) * 0.012)) return; q.__v = v; p.setTargetAtTime(v, now, Math.max(tau, 0.001)); }

/** 2 ms look-ahead limiter that measures inter-sample peaks (4x polyphase), ceiling -1.3 dB, so that nothing leaves above -1 dBTP */
const LIMITER = `const T=12,PH=[[],[],[]];for(let p=1;p<4;p++)for(let i=0;i<T;i++){const x=i-(T/2-1)-p/4;const s=Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x);PH[p-1].push(s*(0.5+0.5*Math.cos(Math.PI*x/(T/2+0.25))))}
class L extends AudioWorkletProcessor{constructor(){super();const N=this.N=Math.round(sampleRate*0.002);this.D=N+T;this.d=[new Float32Array(this.D),new Float32Array(this.D)];this.w=0;this.h=[new Float32Array(T*2),new Float32Array(T*2)];this.hp=0;this.q=new Float32Array(N+1);this.qi=new Float64Array(N+1);this.a=0;this.b=0;this.n=0;this.box=new Float32Array(N).fill(1);this.bs=N;this.bi=0;this.e=1;this.rel=1-Math.exp(-1/(sampleRate*0.11));this.c=Math.pow(10,-1.3/20);this.live=0}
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

/**
 * The rooms, computed sample by sample. No convolver: that hands its long tail to a background thread, and on a machine that is too busy the
 * work piles up without limit (gigabytes, measured). No loops of native nodes either: browsers run those in random order, so the loudness
 * differed from start to start. Eight delays feed one another through an orthonormal matrix; every loop loses exactly what the room's two
 * decay times ask for; four allpasses per ear build the field; four delays drift a little so nothing rings; the early echoes go straight out.
 */
const HALL = `class H extends AudioWorkletProcessor{
constructor(o){super();const{room:R,size:S,level}=o.processorOptions,sr=sampleRate,ring=(t,x)=>Object.assign({b:new Float32Array(Math.ceil(t*sr)+4),n:Math.ceil(t*sr)+4,w:0},x);
this.on=true;this.port.onmessage=()=>{this.on=false};this.level=level;
this.pre=[0,1].map(c=>ring(R.pre+c*.0013,{d:Math.max(1,Math.round((R.pre+c*.0013)*sr))}));
this.ap=[0,1].map(c=>[[.0047+c*.0006,.68],[.0089+c*.0011,.66],[.0213+c*.0032,.6],[Math.min(.17,.012+R.build*.42)*(1+c*.13),.58]].map(([t,g])=>ring(t,{d:Math.round(t*sr),g})));
this.ln=[31.1,36.7,41.9,47.3,53.9,61.1,68.3,77.7].map((ms,i)=>{const t=ms/1000*S;return ring(t+.004,{d:t*sr,gl:10**(-3*t/R.lo),gh:10**(-3*t/R.hi),lp:0,m:i%2===(i>>2)?(.00016+.00007*i*S)*sr:0,ph:i*.7,dp:2*Math.PI*(.11+i*.053)/sr})});
const k=f=>1-Math.exp(-2*Math.PI*f/sr);this.ax=k(R.x);this.ac=k(R.cut);this.ah=k(40);this.ae=k(4200);
this.er=R.er.map(([t,l,r])=>({d:Math.round(t*sr),l:l*.8,r:r*.8}));this.mono=ring(.85,{});this.z=new Float64Array(6);this.y=new Float64Array(8);this.f=new Float64Array(2);this.e=0}
process(I,O){if(!this.on)return false;const o=O[0],L=o[0],Q=o[1]||o[0],a=I[0][0],b=I[0][1]||a,{y,z,f,ln,mono:M,ax,ac,ah,level}=this;
for(let k=0;k<L.length;k++){const x0=a?a[k]:0,x1=b?b[k]:0;
for(let c=0;c<2;c++){const r=this.pre[c];r.b[r.w]=c?x1:x0;let j=r.w-r.d;if(j<0)j+=r.n;let v=r.b[j];if(++r.w===r.n)r.w=0;for(const q of this.ap[c]){let i=q.w-q.d;if(i<0)i+=q.n;const d=q.b[i],u=v+q.g*d;q.b[q.w]=u;if(++q.w===q.n)q.w=0;v=d-q.g*u}f[c]=v+1e-18}
let s=0;for(let i=0;i<8;i++){const r=ln[i];let d=r.d;if(r.m){r.ph+=r.dp;d+=Math.sin(r.ph)*r.m}let p=r.w-d;if(p<0)p+=r.n;const i0=p|0,i1=i0+1===r.n?0:i0+1;let v=r.b[i0];v+=(r.b[i1]-v)*(p-i0);r.lp+=(v-r.lp)*ax;v=r.lp*r.gl+(v-r.lp)*r.gh;y[i]=v;s+=v}
s*=.25;let l=0,q=0;for(let i=0;i<8;i++){const r=ln[i],v=y[i],t=(i>>1)&1?-v:v,x=(i&4?-v:v)*.32;r.b[r.w]=v-s+f[i&1];if(++r.w===r.n)r.w=0;if(i&1){q+=t;l+=x}else{l+=t;q+=x}}
z[0]+=(l-z[0])*ac;z[1]+=(z[0]-z[1])*ac;z[2]+=(z[1]-z[2])*ah;z[3]+=(q-z[3])*ac;z[4]+=(z[3]-z[4])*ac;z[5]+=(z[4]-z[5])*ah;l=(z[1]-z[2])*level;q=(z[4]-z[5])*level;
this.e+=((x0+x1)*.5-this.e)*this.ae;M.b[M.w]=this.e;for(const t of this.er){let j=M.w-t.d;if(j<0)j+=M.n;const v=M.b[j];l+=v*t.l;q+=v*t.r}if(++M.w===M.n)M.w=0;L[k]=l;Q[k]=q}return true}}
registerProcessor('lucy-hall',H)`;
const loaded = new WeakSet<BaseAudioContext>();
export class Hall {
  readonly input: GainNode; readonly output: GainNode; private all: AudioNode[] = []; private port: MessagePort | null = null;
  static async load(ac: BaseAudioContext) { if (loaded.has(ac)) return true; if (!(ac as any).audioWorklet || typeof AudioWorkletNode === 'undefined') return false; const url = URL.createObjectURL(new Blob([HALL], { type: 'application/javascript' })); try { await (ac as any).audioWorklet.addModule(url); loaded.add(ac); return true; } catch { return false; } finally { URL.revokeObjectURL(url); } }
  constructor(ac: BaseAudioContext, id: string) {
    const R = ROOMS[id] ?? ROOMS.deep, size = SIZE[id] ?? 1; const keep = <T extends AudioNode>(n: T) => { this.all.push(n); return n; }; this.input = keep(ac.createGain()); this.input.channelCount = 2; this.input.channelCountMode = 'explicit'; this.output = keep(ac.createGain());
    if (loaded.has(ac)) { const n = keep(new AudioWorkletNode(ac, 'lucy-hall', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { room: R, size, level: LEVEL[id] ?? LEVEL.deep } })); this.port = n.port; this.input.connect(n).connect(this.output); return; }
    // no worklet here: eight plain loops side by side, each on its own, so their order cannot matter
    const split = keep(ac.createChannelSplitter(2)), mix = keep(ac.createChannelMerger(2)), pre = keep(ac.createDelay(0.2)); pre.delayTime.value = R.pre; this.input.connect(pre).connect(split); this.output.gain.value = 0.085; mix.connect(this.output);
    [31.1, 36.7, 41.9, 47.3, 53.9, 61.1, 68.3, 77.7].forEach((ms, i) => { const t = (ms / 1000) * size, d = keep(ac.createDelay(0.4)), lp = keep(ac.createBiquadFilter()), fb = keep(ac.createGain()); d.delayTime.value = t; lp.type = 'lowpass'; lp.Q.value = 0.3; lp.frequency.value = R.cut * 0.7; fb.gain.value = Math.pow(10, (-6 * t) / (R.lo + R.hi)); split.connect(d, i & 1); d.connect(lp).connect(fb).connect(d); lp.connect(mix, 0, i & 1); });
  }
  free() { this.port?.postMessage(0); for (const n of this.all) { try { n.disconnect(); } catch { /* already gone */ } } this.all = []; this.port = null; }
}
/** how large the loops are, and the level that gives every room the same loudness: energy 1 for a click of 1 (tools/audio/rooms.mjs) */
const SIZE: Record<string, number> = { nave: 1.35, sea: 1.3, garden: 0.55, dunes: 1.2, deep: 1.6, eye: 1.4, night: 1 };
export const LEVEL: Record<string, number> = { nave: 0.497, sea: 0.821, garden: 0.571, dunes: 0.863, deep: 0.524, eye: 0.46, night: 1.094 };

/**
 *  tonal layers -> pump (kick breath) -> tone (air high-pass, dive low-pass) -> music -> duck -> carve -> gate -> glue -> limiter -> master
 *  drums, bass ----------------------------^          reverb, echo -> wetPump -> over --^                  ^       ^
 *  sfx, ambience (each with its own duck) ----------------------------------------------------------------'       |
 *  voice (never gated: she speaks into the silence) --------------------------------------------------------------'
 *  film (phrases of the opening, the awakenings): duck -> carve -> gate -> door -> limiter. Past the glue: its dynamic range is the point.
 *  door: while the menu is open everything but the voice is heard through a closed door.
 */
export class Mixer {
  readonly pump: GainNode; readonly tone: GainNode; readonly over: GainNode; readonly music: GainNode; readonly duck: GainNode; readonly sfx: GainNode; readonly amb: GainNode; readonly voice: GainNode; readonly send: GainNode; readonly echo: GainNode; readonly pre: GainNode; readonly gate: GainNode; readonly master: GainNode; readonly air: BiquadFilterNode; readonly dive: BiquadFilterNode; readonly wetPump: GainNode; /** the room and the echoes: in the silent bar of the Deep they lean back too */ readonly hush: GainNode; readonly sfxDuck: GainNode; readonly ambDuck: GainNode; readonly carve: BiquadFilterNode; readonly analyser: AnalyserNode; readonly film: GainNode; readonly filmGate: GainNode; readonly ear: AnalyserNode; /** every place as loud as the others: -16 LUFS in play */ readonly house: GainNode; private readonly sheen: BiquadFilterNode; private readonly foot: BiquadFilterNode; private doors: BiquadFilterNode[] = []; private doorG: GainNode[] = []; private lean_: [GainNode, BiquadFilterNode][] = []; readonly noise: AudioBuffer;
  private room: { id: string; hall: Hall; g: GainNode; exact: boolean } | null = null; private again = false;
  constructor(readonly ac: BaseAudioContext, readonly level: number, beat: number) {
    const G = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
    this.pump = G(); this.wetPump = G(); this.hush = G(); this.tone = G(); this.over = G(); this.music = G(); this.duck = G(); this.sfx = G(); this.amb = G(); this.voice = G(); this.send = G(); this.echo = G(); this.pre = G(); this.gate = G(); this.master = G(1); this.sfxDuck = G(); this.ambDuck = G();
    this.air = ac.createBiquadFilter(); this.air.type = 'highpass'; this.air.frequency.value = 18; this.air.Q.value = 0.6; this.dive = ac.createBiquadFilter(); this.dive.type = 'lowpass'; this.dive.frequency.value = 20000; this.dive.Q.value = 0.5;
    /* the stems are warm; together they were dull (-8 dB per octave): a little light from above, a little less weight below */ this.sheen = ac.createBiquadFilter(); this.sheen.type = 'highshelf'; this.sheen.frequency.value = 2400; this.sheen.gain.value = 6; this.foot = ac.createBiquadFilter(); this.foot.type = 'lowshelf'; this.foot.frequency.value = 115; this.foot.gain.value = -1.5;
    this.pump.connect(this.tone); this.tone.connect(this.air).connect(this.dive).connect(this.music); this.hush.connect(this.wetPump); this.wetPump.connect(this.over); this.over.connect(this.music); this.carve = ac.createBiquadFilter(); this.carve.type = 'peaking'; this.carve.frequency.value = 2300; this.carve.Q.value = 0.6; this.carve.gain.value = 0; this.music.connect(this.sheen).connect(this.foot).connect(this.duck).connect(this.carve).connect(this.gate); this.sfx.connect(this.sfxDuck).connect(this.gate); this.amb.connect(this.ambDuck).connect(this.gate); this.voice.connect(this.pre);
    // the door, the film, and an ear that hears the music as it was before it leaned back
    const door = (from: AudioNode, to: AudioNode) => { const f = ac.createBiquadFilter(), g = G(); f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.4; from.connect(f).connect(g).connect(to); this.doors.push(f); this.doorG.push(g); }; this.house = G(); this.gate.connect(this.house); door(this.house, this.pre); this.film = G(); this.filmGate = G(); const fd = G(), fc = ac.createBiquadFilter(); fc.type = 'peaking'; fc.frequency.value = 2000; fc.Q.value = 0.45; fc.gain.value = 0; this.film.connect(fd).connect(fc).connect(this.filmGate); this.carve.frequency.value = 2000; this.carve.Q.value = 0.45; this.lean_ = [[this.duck, this.carve], [fd, fc]];
    this.ear = ac.createAnalyser(); this.ear.fftSize = 2048; this.ear.smoothingTimeConstant = 0; for (const n of [this.foot, this.sfx, this.amb]) n.connect(this.ear); { const g = G(1.48); this.film.connect(g).connect(this.ear); }
    // dotted-eighth ping-pong, darker with every repeat
    const dl = ac.createDelay(2), dr = ac.createDelay(2), fb = G(0.44), lp = ac.createBiquadFilter(), hp = ac.createBiquadFilter(), mg = ac.createChannelMerger(2); dl.delayTime.value = beat * 0.75; dr.delayTime.value = beat * 0.75; lp.type = 'lowpass'; lp.frequency.value = 2900; lp.Q.value = 0.4; hp.type = 'highpass'; hp.frequency.value = 280; hp.Q.value = 0.4;
    this.echo.connect(hp).connect(dl); dl.connect(lp).connect(dr); dr.connect(fb).connect(dl); dl.connect(mg, 0, 0); dr.connect(mg, 0, 1); const eg = G(0.8); mg.connect(eg); eg.connect(this.hush); const es = G(0.35); eg.connect(es).connect(this.send);
    const glue = ac.createDynamicsCompressor(); glue.threshold.value = -17; glue.knee.value = 14; glue.ratio.value = 2; glue.attack.value = 0.018; glue.release.value = 0.24; const trim = G(dB(-3.4)); this.pre.connect(glue).connect(trim);
    this.analyser = ac.createAnalyser(); this.analyser.fftSize = 2048; this.analyser.smoothingTimeConstant = 0; this.tail = G(); trim.connect(this.tail); door(this.filmGate, this.tail); this.tail.connect(this.analyser); this.master.connect(ac.destination); this.fallback();
    const sr = ac.sampleRate, N = Math.floor(sr * 3.7); this.noise = ac.createBuffer(2, N, sr); for (let c = 0; c < 2; c++) { const d = this.noise.getChannelData(c); let s = 12345 + c * 777; for (let i = 0; i < N; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; d[i] = s / 2147483648; } const w = Math.floor(sr * 0.05); for (let i = 0; i < w; i++) { const k = i / w; d[i] = d[i] * Math.sqrt(k) + d[N - w + i] * Math.sqrt(1 - k); } }
  }
  /** everything but the voice leans back by `d` dB in the band that carries her consonants: half of it the whole sound, half of it only that band */
  lean(d: number, now: number, tau: number) { const w = Math.min(7, d * 0.5), c = Math.min(15, (d - w) * 1.15); for (const [g, f] of this.lean_) { glide(g.gain, dB(-w), now, tau); f.gain.setTargetAtTime(-c, now, tau); } glide(this.sfxDuck.gain, dB(-d * 0.7), now, tau); glide(this.ambDuck.gain, dB(-d * 0.6), now, tau); }
  /** the menu is open: the music goes on in the next room */
  door(shut: boolean, now: number) { for (const f of this.doors) { f.frequency.cancelScheduledValues(now); f.frequency.setTargetAtTime(shut ? 420 : 20000, now, shut ? 0.09 : 0.16); } for (const g of this.doorG) { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(shut ? 0.36 : 1, now, 0.12); } }
  /** seamless part of the noise buffer */
  get noiseLoop() { return this.noise.duration - 0.05; }
  private tail: AudioNode; private lim: AudioNode[] = [];
  private fallback() { const c = this.ac.createDynamicsCompressor(); c.threshold.value = -4; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.001; c.release.value = 0.09; const g = this.ac.createGain(); g.gain.value = 0.66; this.tail.connect(c).connect(g).connect(this.master); this.lim = [c, g]; }
  async limiter() {
    void Hall.load(this.ac).then(ok => { const id = this.room?.id; if (ok && id && !this.room!.exact) { this.again = true; this.space(id, this.ac.currentTime, 0.4); } });
    const ac = this.ac as any; if (!ac.audioWorklet || typeof AudioWorkletNode === 'undefined') return false; const url = URL.createObjectURL(new Blob([LIMITER], { type: 'application/javascript' }));
    try { await ac.audioWorklet.addModule(url); const n = new AudioWorkletNode(ac, 'lucy-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }); this.tail.disconnect(this.lim[0]); this.lim[1].disconnect(); this.tail.connect(n).connect(this.master); this.lim = [n]; return true; } catch { return false; } finally { URL.revokeObjectURL(url); }
  }
  /** housekeeping on the audio clock, so that a sleeping tab or an offline render cannot cut a tail */
  private trash: { at: number; f: () => void }[] = [];
  later(at: number, f: () => void) { this.trash.push({ at, f }); }
  sweep(now: number) { if (this.trash.length && this.trash.some(t => t.at <= now)) { const due = this.trash.filter(t => t.at <= now); this.trash = this.trash.filter(t => t.at > now); for (const t of due) { try { t.f(); } catch { /* already gone */ } } } }
  /** walk into another space; the old one rings out behind you */
  space(id: RealmId | string, now: number, fadeS = 1.6) {
    if (this.room?.id === id && !this.again) return; this.again = false; const hall = new Hall(this.ac, id), g = this.ac.createGain(); g.gain.value = 0; this.send.connect(hall.input); hall.output.connect(g).connect(this.hush); g.gain.setValueAtTime(this.room ? 0 : 1, now); g.gain.linearRampToValueAtTime(1, now + fadeS);
    const old = this.room; if (old) { try { this.send.disconnect(old.hall.input); } catch { /* already gone */ } old.g.gain.setTargetAtTime(0, now + fadeS * 0.5, fadeS); this.later(now + fadeS * 5 + 1, () => { old.hall.free(); old.g.disconnect(); }); } this.room = { id, hall, g, exact: loaded.has(this.ac) };
  }
  /** silence that is really silent: forget every tail */
  flush(now: number) { const r = this.room; if (!r) return; try { this.send.disconnect(r.hall.input); } catch { /* fine */ } r.g.gain.cancelScheduledValues(now); r.g.gain.setTargetAtTime(0, now, 0.012); const dead = r; this.later(now + 0.4, () => { dead.hall.free(); dead.g.disconnect(); }); const id = r.id; this.room = null; this.space(id, now, 0.01); }
}
