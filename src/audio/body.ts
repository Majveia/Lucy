import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, lerp, smooth } from '../core/math';
import { MAN, type Bank } from './bank';
import { glide, type Mixer } from './mixer';
import { Player2 } from './voices';
import { hz, ladder } from './score';

/** what the board says to each ground: band, width, level, hiss from, hiss level, flutter, flutter rate */
const GROUND: Record<string, [number, number, number, number, number, number, number]> = { water: [820, 0.7, 0.9, 3000, 0.34, 0.28, 5], sand: [1500, 0.55, 0.55, 4200, 0.6, 0.4, 9], stone: [230, 1.5, 1.5, 2400, 0.14, 0.18, 14], grass: [2300, 0.6, 0.5, 5200, 0.42, 0.65, 11], ice: [3300, 6, 0.8, 6500, 0.28, 0.2, 7], light: [1174.7, 16, 1.1, 7000, 0.06, 0.35, 3] };

/** wind, board and the hum of the light under your feet: one noise, a handful of filters, all in key */
export class Body {
  private out: GainNode; private roar: GainNode; private band: BiquadFilterNode; private bandG: GainNode; private whis: { f: BiquadFilterNode; g: GainNode }[] = []; private bf: BiquadFilterNode; private bg: GainNode; private hf: BiquadFilterNode; private hg: GainNode; private hum: OscillatorNode[] = []; private humG: GainNode; private humF: BiquadFilterNode; private ph = 0; private grip = 0; private thrust = 0; private wind = 0; private kind = 'water';
  constructor(private m: Mixer, private ctx: Ctx) {
    const { ac } = m; const G = (v = 0) => { const g = ac.createGain(); g.gain.value = v; return g; }, B = (t: BiquadFilterType, f: number, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; return b; }; const n = ac.createBufferSource(); n.buffer = m.noise; n.loop = true; n.loopEnd = m.noiseLoop; n.start();
    this.out = G(1); this.out.connect(m.sfx); const wet = G(0.12); this.out.connect(wet).connect(m.send); this.roar = G(); n.connect(B('lowpass', 210, 0.4)).connect(this.roar).connect(this.out); this.band = B('bandpass', 500, 0.75); this.bandG = G(); n.connect(this.band).connect(this.bandG).connect(this.out);
    for (const f of [293.66, 440, 587.33, 880]) { const b = B('bandpass', f, 34), g = G(); n.connect(b).connect(g).connect(this.out); this.whis.push({ f: b, g }); } this.bf = B('bandpass', 800, 0.7); this.bg = G(); n.connect(this.bf).connect(this.bg).connect(this.out); this.hf = B('highpass', 3000, 0.5); this.hg = G(); n.connect(this.hf).connect(B('lowpass', 11000, 0.3)).connect(this.hg).connect(this.out);
    this.humF = B('lowpass', 300, 1.2); this.humG = G(); for (const [t, d, v] of [['triangle', 0, 0.6], ['sawtooth', 6, 0.16], ['sawtooth', -6, 0.16], ['sine', 1200, 0.18]] as [OscillatorType, number, number][]) { const o = ac.createOscillator(); o.type = t; o.detune.value = d; o.frequency.value = 73.4; const g = G(v); o.connect(g).connect(this.humF); o.start(); this.hum.push(o); } this.humF.connect(this.humG).connect(m.pump);
  }
  update(now: number, dt: number, beat: number, major: boolean, quiet: boolean) {
    const p = this.ctx.player, r = this.ctx.realm; if (!p || !r) return; const k = (t: number) => 1 - Math.exp(-dt / t); const s = clamp(p.speed01, 0, 2.2), riding = p.mode === 'ride' && !!p.ground, space = r.physics.gravity === 0 || r.id === 'deep' || r.id === 'eye' || r.id === 'between'; if (riding) this.kind = p.ground!.kind;
    this.wind += ((quiet ? 0 : s) - this.wind) * k(0.25); this.grip += ((riding && !quiet ? clamp(p.speed / Math.max(8, r.physics.cruise)) * (0.6 + 0.9 * clamp(Math.abs(p.carve ?? 0))) : 0) - this.grip) * k(riding ? 0.07 : 0.035); this.thrust += ((quiet ? 0 : clamp(p.surge)) - this.thrust) * k(0.18); this.ph += dt; const gust = 0.5 + 0.5 * Math.sin(this.ph * 0.83 + 1.7 * Math.sin(this.ph * 0.31)), w = this.wind, w2 = Math.min(1, w * w * 0.5), sub = p.submerged ? 1 : 0, air = p.mode === 'air' ? 1 : 0, thin = space ? 0.34 : 1;
    glide(this.roar.gain, (0.10 * w2 + 0.05 * this.thrust) * thin * (1 - sub) + sub * 0.10 * Math.min(1, w + 0.2), now, 0.08); glide(this.band.frequency, 260 + 620 * w + 260 * gust + 500 * air + 700 * this.thrust, now, 0.12); glide(this.bandG.gain, (0.055 * w2 * (0.65 + 0.35 * gust) + 0.03 * air) * thin * (1 - 0.8 * sub), now, 0.1);
    for (let i = 0; i < 4; i++) glide(this.whis[i].g.gain, 0.5 * w2 * smooth(0.25 * i, 0.5 + 0.35 * i, w) * (0.5 + 0.5 * Math.sin(this.ph * (0.41 + 0.17 * i) + i * 2)) * (space ? 1 : 0.7) * (1 - sub), now, 0.15);
    const q = GROUND[this.kind] ?? GROUND.water, fl = 1 + q[5] * Math.sin(this.ph * q[6] * 6.28 * (0.5 + 0.5 * s)) * Math.sin(this.ph * 7.3 + 1), g = this.grip; glide(this.bf.frequency, q[0] * (0.75 + 0.35 * s + 0.35 * clamp(Math.abs(p.carve ?? 0))), now, 0.05); glide(this.bf.Q, q[1], now, 0.1); glide(this.bg.gain, 0.085 * q[2] * g * fl, now, 0.03); glide(this.hf.frequency, q[3], now, 0.1); glide(this.hg.gain, 0.06 * q[4] * g * fl * (0.5 + 0.5 * s), now, 0.03);
    const f = hz(ladder(beat, 1, major)) * (1 + 0.5 * smooth(0.55, 1, this.thrust)); for (const o of this.hum) glide(o.frequency, f, now, 0.09); glide(this.humF.frequency, 170 + 420 * s + 1500 * this.thrust, now, 0.08); glide(this.humG.gain, quiet ? 0 : 0.012 + 0.034 * Math.min(1.4, s) * (space ? 1.25 : 0.8) + 0.07 * this.thrust, now, quiet ? 0.02 : 0.1);
  }
}

const TUNE: Record<string, number> = { nave: 1, sea: 0.75, garden: 1.5, dunes: 1, deep: 1, eye: 0.5, night: 1 };
interface Spot { to: string; pos: THREE.Vector3; s: AudioBufferSourceNode; g: GainNode; lp: BiquadFilterNode; pan: PannerNode; vis: number; seen: number }
/** things that have a place: doors that sing, a heart that beats. Doppler, distance, and stone in between */
export class Places {
  private spots: Spot[] = []; private realm: any = null; private tick = 0; private v = new THREE.Vector3(); private q = new THREE.Vector3(); heartVis = 1;
  constructor(private m: Mixer, private p: Player2, private bank: Bank, private ctx: Ctx) {}
  private clear(now: number) { for (const s of this.spots) { s.g.gain.setTargetAtTime(0, now, 0.15); try { s.s.stop(now + 1.2); } catch { /* fine */ } this.m.later(now + 1.5, () => { s.g.disconnect(); s.lp.disconnect(); s.pan.disconnect(); }); } this.spots = []; }
  /** can the ear see it? five looks along the way */
  private sight(to: THREE.Vector3) { const r = this.ctx.realm, a = this.ctx.camera.position, d = a.distanceTo(to), n = 5; if (!r || d < 4) return 1; const L = Math.min(d, 260); let hit = 0; for (let i = 1; i <= n; i++) { this.v.lerpVectors(a, to, (L / d) * (i / (n + 1))); const g = r.ground(this.v); if (g && this.v.y < g.y - 0.3) hit++; else if (r.collide(this.v, 0.4, this.q)) hit++; } return 1 - Math.min(1, hit / 2); }
  update(now: number, dt: number, quiet: boolean) {
    const { ctx } = this, r = ctx.realm, pl = ctx.player; if (!r || !pl) return; if (this.realm !== r) { this.clear(now); this.realm = r; this.tick = 0.3; } this.tick -= dt; const look = this.tick <= 0; if (look) { this.tick = 0.22; if (r.heart) this.heartVis = this.sight(r.heart.position); }
    const G = this.bank.ready.get('gateloop'), L = MAN.loops.gateloop; if (!G) { if (look && r.gates.length) this.bank.load(this.m.ac, 'gateloop'); return; }
    if (look) for (const g of r.gates) { const d = g.position.distanceTo(pl.pos), reach = Math.max(260, g.radius * 14), open = g.open ? g.open() : true, has = this.spots.find(s => s.to === g.to); if (!has && open && d < reach && this.spots.length < (this.m.level >= 2 ? 4 : 2)) { const { ac } = this.m, s = ac.createBufferSource(), v = ac.createGain(), lp = ac.createBiquadFilter(); s.buffer = G.buf; s.loop = true; s.loopStart = G.zero + L.at; s.loopEnd = s.loopStart + L.dur; v.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 9000; const pan = this.p.panner(g.position, Math.max(6, g.radius * 0.9)); s.connect(lp).connect(v).connect(pan).connect(this.m.sfx); const e = ac.createGain(); e.gain.value = 0.4; pan.connect(e).connect(this.m.send); s.start(now, s.loopStart + Math.random() * L.dur * 0.8); this.spots.push({ to: g.to, pos: g.position, s, g: v, lp, pan, vis: 1, seen: 1 }); } else if (has && d > reach * 1.3) { this.spots.splice(this.spots.indexOf(has), 1); has.g.gain.setTargetAtTime(0, now, 0.3); has.s.stop(now + 2); } }
    for (const s of this.spots) { const g = r.gates.find(x => x.to === s.to), open = g ? (g.open ? g.open() : true) : false; if (look) s.seen = this.sight(s.pos); s.vis += (s.seen - s.vis) * Math.min(1, dt * 5); this.v.subVectors(s.pos, pl.pos); const d = Math.max(1, this.v.length()), near = 1 - smooth(0, (g?.radius ?? 10) * 6, d); const c = clamp(pl.vel.dot(this.v) / d / 343, -0.7, 0.7) * 0.55; glide(s.s.playbackRate, (TUNE[s.to] ?? 1) * (1 + c), now, 0.05); glide(s.g.gain, open && !quiet ? (0.34 + 0.4 * near) * (0.45 + 0.55 * s.vis) : 0, now, 0.15); glide(s.lp.frequency, lerp(700, 1600 + 9000 * near, s.vis), now, 0.1); Player2.place(s.pan, s.pos, now); }
  }
  /** lub-dub, on the grid, from where it lives */
  beat(n: number, t: number, asleep: boolean) { const r = this.ctx.realm, pl = this.ctx.player; if (!r?.heart || !pl || !asleep) return; /* the heart keeps the time of its world: a slow one in stone, threes in the water */ const per = r.id === 'nave' ? 8 : r.id === 'sea' ? 6 : 4; const d = r.heart.position.distanceTo(pl.pos), R = r.heart.radius, near = 1 - smooth(R * 1.2, R * 14, d); if (near < 0.02) return; if (n % (near < 0.55 ? per : per / 2)) return; this.p.shot('sfx', 'heart', t, this.m.sfx, { gain: 0.25 + 0.75 * near, pos: r.heart.position, far: R * 2.2, lp: lerp(260, 900 + 5000 * near, this.heartVis), send: 0.35 * near }); }
}
