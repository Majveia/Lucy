import * as THREE from 'three';
import type { AudioAPI, Ctx, RealmId, SfxName, SongId } from '../core/types';
import { clamp } from '../core/math';
import LINES from '../story/vo.json';
import { Bank, MAN } from './bank';
import { Body, Places } from './body';
import { Conductor } from './conductor';
import { dB, Mixer } from './mixer';
import { BEAT, songOf } from './score';
import { Player2, type Shot } from './voices';

/** the few narration takes that needed care; everything else is mastered to -21.5 LUFS already (see tools/audio/voice.py) */
const TAKE: Record<string, string> = MAN.takes;
const TRIM: Record<string, number> = { nave_4: -3.2, end_3: -1.6, nave_3: 0.5, intro_1: 1.4, intro_10: 1.0 };
/** level, reverb, echo of the plain one-shots */
const PLAIN: Partial<Record<SfxName, [string, number, number, number]>> = { surge: ['surge', 0.42, 0.18, 0], surgeEnd: ['surgeEnd', 0.24, 0.15, 0], jump: ['jump', 0.30, 0.18, 0], roll: ['roll', 0.30, 0.15, 0], gate: ['gate', 0.62, 0.35, 0], awaken: ['awaken', 0.8, 0.3, 0], title: ['title', 0.8, 0.35, 0], plunge: ['plunge', 0.62, 0.3, 0], ripple: ['ripple', 0.36, 0.6, 0.2], whoosh: ['whoosh', 0.34, 0.2, 0], impact: ['impact', 0.7, 0.35, 0], shimmer: ['shimmer', 0.34, 0.7, 0.2], ui: ['ui', 0.24, 0.15, 0], photo: ['photo', 0.36, 0.2, 0], thunder: ['thunder', 0.62, 0.6, 0], bell: ['bell', 0.44, 0.6, 0], choirSwell: ['choirSwell', 0.34, 0.8, 0], riser: ['riser', 0.34, 0.3, 0], subdrop: ['subdrop', 0.55, 0.1, 0], heart: ['heart', 0.75, 0.35, 0] };
const FAR: Partial<Record<SfxName, number>> = { thunder: 400, whale: 80, heart: 40, gate: 60, awaken: 400, impact: 30, ripple: 14, bell: 90 };

/** while a world wakes there is one event; what a realm adds on its own stays silent */
const ONE = new Set<SfxName>(['impact', 'subdrop', 'choirSwell', 'riser', 'bell', 'thunder', 'awaken', 'title']);

interface Line { f?: string; at?: number; t0?: number; cut?: boolean; id: string; left: number; done: boolean; end: () => void; stop: (() => void) | null; go?: () => void; src?: AudioBufferSourceNode }

/** her level between 1 and 4 kHz as the ear would read it, and how far above everything else she stands there */
const HER = -41, ROOM = 13;
/** the takes are equally loud, but some are whispered: dB of each line's softest phrase in that band against the mean (tools/audio/check/lines.py; four of them corrected by what table.py measured in place). The music knows whom it accompanies */
const BAND: Record<string, number> = { intro_1: 0.5, intro_2: -5.7, intro_3: -3.6, intro_4: -0.1, intro_5: -9.1, intro_6: -7.2, intro_7: -5.7, intro_8: -8.9, intro_9: -0.4, intro_10: 10.6, intro_11: 7.9, deep_1: -0.8, deep_2: -4.4, deep_3: -6.9, deep_4: -4.5, nave_1: -0.9, nave_2: -1.3, nave_3: 6, nave_4: -4.9, sea_1: -9.1, sea_2: -8.5, garden_1: -8.5, garden_2: -6.5, dunes_1: -6, dunes_2: -9, eye_1: -2.9, eye_2: 10.1, end_1: 0, end_2: -3.5, end_3: 4.2, end_4: 0, end_5: -9, end_6: -0.9 };

export class Audio implements AudioAPI {
  readonly beat: THREE.Vector4; readonly spectrum = new THREE.Vector4(0.18, 0.16, 0.12, 0.08); ac: BaseAudioContext | null = null; m: Mixer | null = null; readonly bank: Bank; readonly c: Conductor; p: Player2 | null = null; private body: Body | null = null; private places: Places | null = null; private voice: AudioNode | null = null; private near: BiquadFilterNode | null = null; private her = 0;
  private line: Line | null = null; private master = 1; private music = 1; private realm: RealmId = 'night'; private bins: Float32Array<ArrayBuffer> | null = null; private last = 0; private late: { n: SfxName; o: any; t: number }[] = []; private guard = new Map<string, number>(); private wall = 0; private told = new Set<string>(); private f = new THREE.Vector3(); private u = new THREE.Vector3(); private hidden = false; private warmed = false;
  constructor(readonly ctx: Ctx) {
    this.bank = new Bank(ctx.base ?? './'); this.c = new Conductor(ctx, this.bank); this.beat = this.c.beat; const on = ctx.events.on.bind(ctx.events);
    on('surge', e => { if (!e.on) this.play('surgeEnd'); }); on('photo', () => this.play('photo')); on('gateNear', e => { this.c.near_(e.to as RealmId); });
    on('trickLanded', () => this.c.flourish()); this.c.onBeat = (n, t) => { if (this.places && !this.c.scene && !this.c.quiet) this.places.beat(n, t, songOf(this.realm) ? !this.c.isMajor : false); };
    if (typeof document !== 'undefined' && !ctx.shot) { document.addEventListener('visibilitychange', () => this.tab()); addEventListener('pagehide', () => this.tab(true)); for (const e of ['pointerdown', 'touchend', 'keydown'] as const) addEventListener(e, () => { if (this.ac && this.state !== 'running' && !document.hidden) void (this.ac as AudioContext).resume?.().catch(() => {}); }, { passive: true, capture: true }); setInterval(() => { if (this.ac && performance.now() - this.last > 110 && this.state === 'running') this.safe('late', () => this.c.update(0)); }, 60); }
    if (!ctx.shot) setTimeout(() => { for (const f of ['one', 'amb_night', 'vo/intro_1', 'sfx', 'r_stars', 'vo/intro_2', 'vo/intro_3', 'drums', 'keys', 'drone', 'r_moving', 'r_tear', 'r_drop', 'r_burst']) void this.bank.prefetch(f); }, 900);
  }
  /** every file this part ships, as the page asks for it (tools/audio/check/app.mjs) */
  static files() { return [...Object.keys(MAN.stems), ...Object.keys(MAN.loops), ...Object.keys(MAN.sprites), ...Object.keys(MAN.reels), ...Object.values(MAN.takes)].map(f => 'audio/' + f).concat(Object.keys(LINES).map(l => 'vo/' + l)); }
  private safe(tag: string, f: () => void) { try { f(); } catch (e) { if (!this.told.has(tag)) { this.told.add(tag); console.warn('[audio]', tag, e); } } }
  private get state(): string { return (this.ac as any)?.state ?? 'none'; }
  get unlocked() { return !!this.ac && (this.state === 'running' || this.warmed); }

  // ------------------------------------------------------------------ life
  async unlock() {
    if (this.ac) { if (this.state !== 'running') await (this.ac as AudioContext).resume?.().catch(() => {}); return; }
    try {
      const AC: typeof AudioContext | undefined = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext; if (!AC) return; try { const s = (navigator as any).audioSession; if (s) s.type = 'playback'; } catch { /* older systems */ }
      const hint = this.ctx.quality?.level >= 2 ? 'interactive' : 'balanced'; let ac: AudioContext; try { ac = new AC({ sampleRate: 48000, latencyHint: hint }); } catch { ac = new AC(); }
      const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, ac.sampleRate); s.connect(ac.destination); s.start(0); const go = ac.resume().catch(() => {}); this.open(ac); await Promise.race([go, new Promise(r => setTimeout(r, 700))]);
    } catch (e) { console.warn('[audio] no sound here', e); }
  }
  /** build the graph on any context: a live one, or an offline one for tools/audio/check */
  async open(ac: BaseAudioContext) {
    if (this.ac) return; const m = new Mixer(ac, this.ctx.quality?.level ?? 3, BEAT); this.ac = ac; this.m = m; m.master.gain.value = this.master; m.music.gain.value = this.music; this.c.attach(ac, m); this.p = this.c.p; this.body = new Body(m, this.ctx); this.places = new Places(m, this.p!, this.bank, this.ctx); this.bins = new Float32Array(m.analyser.frequencyBinCount);
    // the voice: rumble out, a little air, a gentle hand on the level, a breath of the room
    const hp = ac.createBiquadFilter(), sh = ac.createBiquadFilter(), cp = ac.createDynamicsCompressor(), g = ac.createGain(), w = ac.createGain(); hp.type = 'highpass'; hp.frequency.value = 82; sh.type = 'highshelf'; sh.frequency.value = 5200; sh.gain.value = 1.6; cp.threshold.value = -25; cp.knee.value = 12; cp.ratio.value = 2.4; cp.attack.value = 0.006; cp.release.value = 0.16; g.gain.value = dB(1.5); w.gain.value = 0.10; this.near = ac.createBiquadFilter(); this.near.type = 'peaking'; this.near.frequency.value = 2700; this.near.Q.value = 0.6; hp.connect(this.near).connect(sh).connect(cp).connect(g).connect(m.voice); g.connect(w).connect(m.send); this.voice = hp;
    this.lines(); await m.limiter();
  }
  private tab(gone = false) { this.safe('tab', () => { const ac = this.ac as AudioContext | null, m = this.m; if (!ac || !m || !ac.suspend) return; const now = ac.currentTime; if (document.hidden || gone) { this.hidden = true; m.master.gain.cancelScheduledValues(now); m.master.gain.setTargetAtTime(0, now, 0.05); setTimeout(() => { if (document.hidden) ac.suspend().catch(() => {}); }, 280); } else if (this.hidden) { this.hidden = false; this.g.wall = 0; ac.resume().catch(() => {}); m.master.gain.cancelScheduledValues(ac.currentTime); m.master.gain.setTargetAtTime(this.master, ac.currentTime + 0.05, 0.25); } }); }
  setMaster(v: number) { this.master = clamp(v); if (this.m && !this.hidden) this.m.master.gain.setTargetAtTime(this.master, this.ac!.currentTime, 0.05); }
  setMusic(v: number) { this.music = clamp(v); if (this.m) this.m.music.gain.setTargetAtTime(this.music, this.ac!.currentTime, 0.05); }

  // ------------------------------------------------------------------ the world tells us
  setRealm(id: RealmId, crossfade?: number) { this.safe('realm', () => { this.realm = id; this.c.setRealm(id, crossfade); this.lines(); }); }
  awaken(id: SongId) { this.safe('awaken', () => this.c.awaken(id)); }
  cue(name: string, o?: any) { this.safe('cue ' + name, () => { this.c.cue(name, o); if (name === 'pause') this.hush(!!o?.on); }); }
  /** decode the words of a place before they are needed */
  private lines() { if (!this.ac) return; const pre: Record<string, string> = { night: this.c.awakened.size >= 4 ? 'end_' : 'intro_', deep: 'deep_', nave: 'nave_', sea: 'sea_', garden: 'garden_', dunes: 'dunes_', eye: 'end_' }; const k = pre[this.realm]; if (!k) return; const all = Object.keys(LINES).filter(i => i.startsWith(k)); if (this.realm === 'deep') all.push('eye_1', 'eye_2'); (async () => { for (const id of all) await this.bank.load(this.ac!, TAKE[id] ?? 'vo/' + id); })().catch(() => {}); }

  // ------------------------------------------------------------------ narration
  say(id: string): Promise<void> {
    return new Promise<void>(res => { this.stopVoice(); const l: Line = { id, left: (LINES as any)[id]?.dur ?? 1.5, done: false, stop: null, end: () => { if (l.done) return; l.done = true; if (this.line === l) { this.line = null; this.duck(false); } res(); } }; this.line = l; if (!this.ac || !this.voice) return; const ac = this.ac, f = TAKE[id] ?? 'vo/' + id; const go = l.go = () => { const r = this.bank.ready.get(f); if (l.done || !r) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = r.buf; g.gain.value = dB(TRIM[id] ?? 0); s.connect(g).connect(this.voice!); const t = ac.currentTime + 0.05, from = (r.zero ? r.zero + 0.12 : 0) + (l.at ?? 0); if (l.at) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(dB(TRIM[id] ?? 0), t + 0.05); } s.start(t, from); l.t0 = t - (l.at ?? 0); const q = BAND[id] ?? 0, lift = clamp(-q * 0.4, -2, 3.5); this.near?.gain.setValueAtTime(lift, t); this.her = clamp(q + lift, -8, 2); this.duck(true); l.left = 1e9; l.cut = false; l.src = s; s.onended = () => { g.disconnect(); if (!l.cut && l.src === s) l.end(); }; l.stop = () => { g.gain.setTargetAtTime(0, ac.currentTime, 0.03); try { s.stop(ac.currentTime + 0.2); } catch { /* over */ } }; }; if (this.bank.ready.has(f)) go(); else this.bank.load(ac, f).then(() => this.safe('voice', go)).catch(() => {}); });
  }
  stopVoice() { const l = this.line; if (!l) return; this.safe('hush', () => l.stop?.()); l.end(); }
  /** the menu opens in the middle of a word: she waits, and goes on from there */
  private hush(on: boolean) { const l = this.line, ac = this.ac; if (!ac) return; if (on) { if (!l || l.t0 === undefined || l.cut) return; l.at = Math.max(0, ac.currentTime - l.t0 - 0.06); l.cut = true; l.stop?.(); this.duck(false); /* nobody speaks now: nothing has to lean back */ } else if (l?.cut && l.go) l.go(); }
  /**
   * The music leans back while she speaks: just as far as it must, and it returns like a tide. An ear on everything else (before it leaned) tells
   * how much of it lies between 1 and 4 kHz, where her consonants are; she stands ROOM dB above it, whatever is playing, and nobody has to know
   * which songs are awake.
   */
  private duck(on: boolean) { this.speaks = on; if (on) this.back = 0; }
  private speaks = false; private back = 9; private d = 0; private loud = -60; private pow = 1e-6; private earB: Float32Array<ArrayBuffer> | null = null;
  private ear(now: number, dt: number) {
    const m = this.m!, e = m.ear, b = (this.earB ??= new Float32Array(e.frequencyBinCount)); e.getFloatFrequencyData(b); const h = this.ac!.sampleRate / e.fftSize; let s = 0; for (let i = Math.round(1000 / h), n = Math.round(4000 / h); i <= n; i++) s += Math.pow(10, b[i] / 10); /* energy, not decibels: a plucked string counts for what it covers */ this.pow += (s - this.pow) * (1 - Math.exp(-dt / (s > this.pow ? 0.10 : 0.45))); this.loud = 10 * Math.log10(this.pow + 1e-12); this.back = this.speaks ? 0 : this.back + dt; if (!this.speaks && this.c.vacuum) { this.d = 0; m.lean(0, now, 0.03); return; } /* nothing may still be leaning when the world is struck */
    const need = clamp(this.loud - HER - this.her + ROOM, 0, 20), goal = this.speaks ? Math.max(need, 1.5) : this.back < 0.4 ? this.d : 0; if (Math.abs(goal - this.d) < 0.05 && goal !== 0) return; this.d += (goal - this.d) * (1 - Math.exp(-dt / (goal > this.d ? 0.05 : this.speaks ? 1.2 : 0.55))); m.lean(this.d < 0.05 ? 0 : this.d, now, this.speaks ? 0.05 : 0.14);
  }

  // ------------------------------------------------------------------ one-shots
  play(name: SfxName, o: { pos?: THREE.Vector3; gain?: number; rate?: number; note?: number } = {}) {
    this.safe('play ' + name, () => {
      const c = this.c, s = c.scene; if (s === 'intro.stars' && name === 'shimmer' && (o.rate ?? 1) < 0.9) c.cue('intro.moving'); else if (s === 'intro.eye' && name === 'shimmer') { c.cue('intro.light'); return; } else if (name === 'ripple' && (s === 'intro.moving' || s === 'intro.stars')) { c.cue('intro.ripple'); return; } else if (name === 'plunge' && s.startsWith('intro')) { c.cue('intro.plunge'); return; } else if (name === 'awaken') { if (!c.claimed('awaken')) c.cue('awaken.hit'); return; } else if (name === 'title' && s === 'end.dawn') { c.cue('end.title'); return; } else if (name === 'impact' && s === 'intro.drop' && !c.claimed('impact')) { c.cue('intro.tear'); return; }
      if (s.startsWith('awaken') && c.event() && ONE.has(name)) return; const { ac, m, p } = this; if (!ac || !m || !p) return; if (!this.bank.ready.has('sfx')) { if (name !== 'spark' && name !== 'pulse') this.late.push({ n: name, o: { ...o }, t: this.wall }); return; } if (c.claimed(name) || c.muted) return; const now = ac.currentTime, g = o.gain ?? 1, pos = o.pos ? o.pos.clone() : null;
      switch (name) {
        case 'pulse': c.sing(pos, g, o.rate ?? 1); return; case 'spark': c.spark(o.note ?? 1, pos); return;
        case 'land': { const k = this.ctx.player?.ground?.kind ?? 'water', soft = 0.25 + 0.75 * g; p.shot('sfx', 'land_' + k, now, m.sfx, { gain: 0.62 * soft, rate: 0.94 + 0.12 * Math.random(), send: 0.25 }); if (g > 0.6) p.shot('drums', 'dum0', now, m.sfx, { gain: 0.35 * g, send: 0.3 }); return; }
        case 'shimmer': if (!s && o.gain === undefined && o.rate === undefined) { c.cadence(); return; } break; case 'whale': p.shot('sfx', 'whale' + Math.floor(Math.random() * 5), now, m.over, { gain: 0.7 * g, pos, far: 80, rate: o.rate ?? 1, send: 0.9 }); return;
        case 'gateLoop': return;
        case 'photo': case 'surgeEnd': { if ((this.guard.get(name) ?? -9) > now - 0.25) return; this.guard.set(name, now); break; }
        case 'riser': if (s.startsWith('intro')) { const q = this.bank.clip('sfx', 'riser'); if (q) p.clip({ buf: q.buf, at: q.at + q.dur - 2.6, dur: 2.6 }, now, m.over, { gain: 0.34 * g, attack: 0.3, send: 0.3 }); return; } break; }
      const d = PLAIN[name]; if (!d) return; const cam = this.ctx.camera?.position, far = pos && cam && pos.distanceTo(cam) > 12; const x: Shot = { gain: d[1] * g, rate: o.rate ?? 1, send: d[2], echo: d[3], pos: far ? pos : null, far: FAR[name] ?? 24 }; p.shot('sfx', d[0], now, name === 'title' || name === 'choirSwell' || name === 'shimmer' || name === 'bell' || name === 'riser' || name === 'subdrop' ? m.over : m.sfx, x);
    });
  }

  // ------------------------------------------------------------------ one frame
  update(dt: number) {
    this.wall += dt; this.last = typeof performance !== 'undefined' ? performance.now() : 0; const l = this.line; if (l && (l.left -= dt) <= 0) l.end();
    this.c.talk = this.speaks; this.safe('conductor', () => this.c.update(dt)); const { ac, m } = this; if (!ac || !m) { this.idle(dt); return; }
    this.safe('frame', () => {
      const now = ac.currentTime; this.ear(now, dt); this.watch(now, dt); if ((ac as any).outputLatency !== undefined) this.c.setLag((ac as any).outputLatency || (ac as any).baseLatency); this.c.afterglow(); if (this.late.length && this.bank.ready.has('sfx')) { const q = this.late.splice(0); for (const e of q) if (this.wall - e.t < 0.9) this.play(e.n, e.o); }
      const cam = this.ctx.camera; if (cam) { cam.getWorldDirection(this.f); this.u.set(0, 1, 0).applyQuaternion(cam.quaternion); const L = ac.listener, p = cam.position; if (L.positionX) { const S = (a: AudioParam, v: number) => a.setTargetAtTime(v, now, 0.02); S(L.positionX, p.x); S(L.positionY, p.y); S(L.positionZ, p.z); S(L.forwardX, this.f.x); S(L.forwardY, this.f.y); S(L.forwardZ, this.f.z); S(L.upX, this.u.x); S(L.upY, this.u.y); S(L.upZ, this.u.z); } else { (L as any).setPosition(p.x, p.y, p.z); (L as any).setOrientation(this.f.x, this.f.y, this.f.z, this.u.x, this.u.y, this.u.z); } }
      const film = this.c.scene.startsWith('intro') || this.c.scene.startsWith('end') || this.c.scene === 'eye.silence' || this.c.muted; this.body!.update(now, dt, this.c.pos(now), this.c.isMajor, film); this.places!.update(now, dt, film || this.realm === 'night');
    });
    if (this.state === 'running') this.hear(dt); else this.idle(dt);
  }
  /** the audio clock against the wall clock: when it falls behind, the machine is drowning. Fewer voices and simpler places until it has kept up for twenty seconds */
  private g = { wall: 0, ac: 0, t: 0, k: 0, calm: 0 };
  private watch(now: number, dt: number) { const g = this.g; if (this.state !== 'running' || typeof performance === 'undefined') { g.wall = 0; return; } const w = performance.now() / 1000; if (!g.wall || this.hidden) { g.wall = w; g.ac = now; g.calm = 0; return; } const dw = w - g.wall; if (dw < 1) return; const lost = dw - (now - g.ac); g.wall = w; g.ac = now; void dt; if (dw > 3) return; if (lost > 0.06) { g.calm = 0; if (g.k < 2) { g.k++; this.p?.strain(g.k); this.c.strain = g.k; } } else if (g.k && (g.calm += dw) > 20) { g.calm = 0; g.k--; this.p?.strain(g.k); this.c.strain = g.k; } }
  /** four bands of what is really sounding, 0..1, quick to rise and slow to fall */
  private hear(dt: number) {
    const A = this.m!.analyser, b = this.bins!; A.getFloatFrequencyData(b); const hzb = this.ac!.sampleRate / A.fftSize; const band = (lo: number, hi: number, ref: number) => { let s = 0; const i0 = Math.max(1, Math.round(lo / hzb)), i1 = Math.round(hi / hzb); for (let i = i0; i <= i1; i++) s += Math.pow(10, b[i] / 10); const d = 10 * Math.log10(s + 1e-12); return clamp((d - ref) / 34); };
    const v = [band(30, 140, -46), band(140, 600, -48), band(600, 3000, -54), band(3000, 12000, -62)]; const s = this.spectrum as any; ['x', 'y', 'z', 'w'].forEach((k, i) => { const t = v[i], c = s[k]; s[k] = c + (t - c) * (1 - Math.exp(-dt / (t > c ? 0.03 : 0.17))); });
  }
  /** before the first touch the light already breathes in time */
  private idle(dt: number) { const s = this.spectrum, b = this.beat, t = this.wall, k = 1 - Math.exp(-dt / 0.12), S = (o: number, f: number) => 0.5 + 0.5 * Math.sin(t * f + o); s.x += (0.16 + 0.42 * b.x - s.x) * k; s.y += (0.14 + 0.13 * S(0, 0.7) + 0.12 * b.x - s.y) * k; s.z += (0.10 + 0.12 * S(2, 0.9) + 0.14 * b.y - s.z) * k; s.w += (0.06 + 0.10 * S(4, 1.3) + 0.16 * b.y - s.w) * k; }
}
export function createAudio(ctx: Ctx): AudioAPI { return new Audio(ctx); }
