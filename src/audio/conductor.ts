import * as THREE from 'three';
import { leadAt, T as EYE, wovenAt } from '../realms/eye/time';
import { SONGS, type Ctx, type RealmId, type SongId } from '../core/types';
import { clamp, lerp, smooth } from '../core/math';
import { MAN, type Bank, type Clip } from './bank';
import { dB, glide, type Mixer } from './mixer';
import { Bass, Loop, Player2, Shepard, Stem, type Shot } from './voices';
import { BASS, BEAT, CYCLE, degree, FRAME, HATS, KEBERO, KICK4, KICKB, KICKS, KORA, ladder, maj, PULSE_TIMBRE, RIFF, SONG_AT, MELODY, SUB, songOf, SPARK_TIMBRE, THEME, themeAt, THROAT } from './score';

type G5 = SongId | 'core' | 'beat';
/** every musical layer: group, reverb send, optional filter. Stems and sequenced instruments look the same from here */
const LAYERS: Record<string, { g: G5; send: number; f?: boolean; echo?: number }> = {
  organ: { g: 'nave', send: 0.55, f: true }, choir: { g: 'nave', send: 0.75, f: true }, nave: { g: 'nave', send: 0.6, f: true }, tutti: { g: 'core', send: 0.6, f: true }, riff: { g: 'nave', send: 0.42, f: true }, dub: { g: 'nave', send: 0.4, f: true, echo: 0.55 }, bells: { g: 'nave', send: 0.6 },
  cello: { g: 'sea', send: 0.5, f: true }, sea: { g: 'sea', send: 0.5, f: true }, whales: { g: 'sea', send: 0.95 }, glass: { g: 'sea', send: 0.6, echo: 0.2 },
  kora: { g: 'garden', send: 0.24, f: true, echo: 0.16 }, krar: { g: 'garden', send: 0.24, echo: 0.1 }, flute: { g: 'garden', send: 0.42 }, garden: { g: 'garden', send: 0.36 }, mallet: { g: 'garden', send: 0.4, echo: 0.35 },
  masenqo: { g: 'dunes', send: 0.4 }, dunes: { g: 'dunes', send: 0.3 }, keb: { g: 'dunes', send: 0.16, f: true }, frame: { g: 'dunes', send: 0.3 }, hey: { g: 'dunes', send: 0.5, echo: 0.2 },
  piano: { g: 'core', send: 0.7, echo: 0.12 }, line: { g: 'core', send: 0.5, echo: 0.3 }, held: { g: 'core', send: 0.6 },
  kick: { g: 'beat', send: 0.02, f: true }, clap: { g: 'beat', send: 0.22 }, hat: { g: 'beat', send: 0.05 }, shake: { g: 'beat', send: 0.08 }, perc: { g: 'beat', send: 0.4, echo: 0.25 },
};
interface Layer { g: GainNode; f: BiquadFilterNode | null }
interface Group { in: GainNode; dry: GainNode; pan: PannerNode | null; pos: GainNode | null; send: GainNode }
type Beat = { t: number; k: 0 | 1; v: number };
const STEMS_FOR: Record<string, string[]> = { nave: ['organ_min', 'choir_min', 'nave', 'organ_maj'], sea: ['cello_min', 'sea', 'cello_maj', 'choir_maj'], garden: ['flute_min', 'garden', 'choir_maj', 'flute_maj'], dunes: ['masenqo_min', 'dunes', 'choir_maj', 'masenqo_maj'], eye: ['hit_deep', 'organ_min', 'choir_min', 'cello_min', 'flute_min', 'masenqo_min', 'tutti', 'cello_maj', 'flute_maj'], night: ['choir_min', 'organ_min'], deep: [] };
const FINALE = ['tutti', 'organ_maj', 'cello_maj', 'flute_maj'];
/** how long the world is without any air before the strike */ const VACUUM = 0.32;
const OPENING = ['r_stars', 'r_moving', 'r_tear', 'r_turn', 'r_breath', 'r_drop', 'r_burst'];
/** one breath of the star, of hers, and of the note */ const BREATH = 3.4;
const HOUSE: Record<string, [number, number, number]> = { nave: [2.3, -1.0, -2.1], sea: [0.3, -1.3, -2.7], garden: [5.9, 2.7, -0.8], dunes: [4.3, 2.3, -1.7] }; const HUB_P: Record<SongId, number> = { nave: 0.0141, sea: 0.0146, garden: 0.0060, dunes: 0.0058 };
const HUB: Record<SongId, string[]> = { nave: ['organ', 'choir'], sea: ['cello'], garden: ['flute'], dunes: ['masenqo'] };

export class Conductor {
  // ---- transport: identical with or without sound, so that light never waits for a gesture
  ac: BaseAudioContext | null = null; m: Mixer | null = null; p: Player2 | null = null; private vt = 0; private t0 = 0; private last = -1; private lag = 0;
  realm: RealmId = 'night'; private major = false; awakened = new Set<SongId>(); scene = ''; private sceneT = 0; private sceneO: any = {};
  private L: Record<string, Layer> = {}; private groups: Partial<Record<G5, Group>> = {}; private stems: Stem[] = []; private loops: Record<string, Loop> = {}; bass: Bass | null = null; shep: Shepard | null = null; over: GainNode | null = null;
  T: Record<string, number> = {}; F: Record<string, number> = {}; private queue: Beat[] = []; private kx = 0; private ky = 0; private beatNo = -1; readonly beat = new THREE.Vector4(); private bassPat = 'pedal'; private bassLv = 0; private kickPat: [number, number][] = KICKS;
  private flow = 0; private speed = 0; private air = 0; private near = 0; private prog = 0; private boost = 0; private I = 0; private sparks = 0; private sparkTotal = 1; private spawnD = 1; private slots = new Map<number, number>(); private travel: { from: any; to: any; at: number; out: number } | null = null; private seed = 7; private lastPulse = -9; private pulseN = 0; private aw = 0; private snap: { b: number; t: number } | null = null; private H = 0.17; private bloom = 1; private petal: SongId | null = null; private torn = 0; private claims = new Map<string, number>(); private hold = 0; muted = false; onBeat: ((n: number, t: number) => void) | null = null; /** measuring only */ solo: Set<string> | null = null;
  /** phrases that are sounding, asked for before they had arrived, or waiting behind the door */ private R = new Map<string, { h: { stop: (at: number, tau?: number) => void; end: number }; t0: number; gain: number; dur: number }>(); private pend: { name: string; t: number; gain: number; o: { ends?: number; attack?: number } }[] = []; private held: { name: string; at: number; gain: number }[] = []; paused = false; /** nothing is played before this beat */ private rest = -1e9; /** the air is gone: do not glide */ private gone = false; private shutNow = false; private film0 = 0; private glow = 0;
  constructor(private ctx: Ctx, readonly bank: Bank) { for (const k in LAYERS) { this.T[k] = 0; this.F[k] = 20000; } ctx.events.on('spark', () => this.sparks++); }

  now() { return this.ac ? this.ac.currentTime : this.vt; }
  pos(t = this.now()) { return (t - this.t0) / BEAT; }
  at = (b: number) => this.t0 + b * BEAT;
  /** put beat `b` of the cycle at time t: cinematics land on the one */
  phase(b: number, t: number, rest = -1e9) { this.rest = rest; this.snap = { b, t }; this.t0 = t - b * BEAT; this.last = Math.ceil(b * 12 - 1e-6) - 1; this.queue = this.queue.filter(q => q.t < t); for (const s of this.stems) s.stop(t, 0.03); this.bass?.hush(t); this.beatNo = Math.floor(b) - 1; }
  private rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 0) / 4294967296; }
  private j(ms = 4) { return ((this.rnd() + this.rnd() - 1) * ms) / 1000; }

  /** 0 = all is well; 1, 2 = the machine falls behind and the ornaments stay out */ strain = 0;
  /** the third of a second without air */
  get vacuum() { return this.gone; }
  /** the great event of an awakening, or the breath before it, is still in the air */
  event() { return this.scene === 'awaken.pre' || (this.scene === 'awaken.hit' && this.sceneT < 9); }
  /** the graph: built once, on the first gesture */
  attach(ac: BaseAudioContext, m: Mixer) {
    const pos = this.pos(this.vt); this.ac = ac; this.m = m; this.p = new Player2(m, this.bank, m.level); this.t0 = ac.currentTime + 0.05 - pos * BEAT; this.last = Math.floor(pos * 12); this.queue = []; const G = (v = 1) => { const g = ac.createGain(); g.gain.value = v; return g; };
    for (const n of ['nave', 'sea', 'garden', 'dunes', 'core', 'beat'] as G5[]) { const g: Group = { in: G(), dry: G(), pan: null, pos: null, send: G() }; g.in.connect(g.dry).connect(n === 'beat' ? m.tone : m.pump); g.send.connect(m.send); this.groups[n] = g; }
    for (const [k, d] of Object.entries(LAYERS)) { const g = G(0), gr = this.groups[d.g]!; let n: AudioNode = g, f: BiquadFilterNode | null = null; if (d.f) { f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000; f.Q.value = 0.35; g.connect(f); n = f; } n.connect(gr.in); const s = G(d.send); n.connect(s).connect(gr.send); if (d.echo) { const e = G(d.echo); n.connect(e).connect(m.echo); } this.L[k] = { g, f }; }
    const S = (n: string, a: string | null, b: string | null) => this.stems.push(new Stem(n, this.p!, this.L[n].g, [a, b])); S('organ', 'organ_min', 'organ_maj'); S('choir', 'choir_min', 'choir_maj'); S('nave', null, 'nave'); S('tutti', null, 'tutti'); S('cello', 'cello_min', 'cello_maj'); S('sea', null, 'sea'); S('flute', 'flute_min', 'flute_maj'); S('garden', null, 'garden'); S('masenqo', 'masenqo_min', 'masenqo_maj'); S('dunes', null, 'dunes');
    const O = (n: string, to: AudioNode, rate = 1, send = 0) => (this.loops[n] = new Loop(n, m, this.bank, to, rate, send)); O('drone', m.pump, 1, 0.2); /* the one note, and the same bow an octave below and above */ for (const [n, rate, send] of [['one', 1, 0.22], ['one_', 0.5, 0.3], ['one^', 2, 0.5]] as const) { const l = (this.loops[n] = new Loop('one', m, this.bank, m.over, rate, send)); l.seek = () => ((this.now() - this.film0 - 6.15) * 1.85 * BREATH) / 6.2832; } O('cloud1', m.over, 1, 0.35); O('cloud2', m.over, 1, 0.35); for (const r of ['night', 'sea', 'garden', 'dunes', 'nave', 'deep', 'eye']) O('amb_' + r, m.amb); this.over = m.over; this.bass = new Bass(m, m.tone); this.shep = new Shepard(m, m.pump);
    m.space(this.realm, ac.currentTime); for (const f of ['one', 'amb_' + this.realm, 'sfx', 'drums', 'keys', 'drone', 'song', 'cloud1']) this.bank.load(ac, f); this.want();
  }
  /** which long files this place needs now; the rest is forgotten on small machines */
  private want() {
    const need = new Set<string>(STEMS_FOR[this.realm] ?? []); if (this.realm === 'night' && this.awakened.size >= 4) { need.clear(); FINALE.forEach(f => need.add(f)); need.add('hit_deep'); need.add('r_last'); } else if (this.realm === 'night') OPENING.forEach(f => need.add(f)); if (songOf(this.realm) && !this.awakened.has(this.realm as SongId)) { need.add('r_gasp'); need.add('hit_' + this.realm); } if (this.realm === 'deep' && this.awakened.size) { need.add('r_gasp'); need.add('hit_deep'); } const all = this.awakened.size >= 4; if (this.realm === 'deep') for (const s of this.awakened) for (const l of HUB[s]) { need.add(l + (all ? '_maj' : '_min')); } if (!this.ac) { [...need].slice(0, 2).forEach(f => this.bank.prefetch(f)); return; }
    (async () => { for (const f of [...need].sort((a, b) => +(b in MAN.reels) - +(a in MAN.reels))) await this.bank.load(this.ac!, f); })(); if (songOf(this.realm)) for (const f of OPENING) this.bank.drop(f); if ((this.m?.level ?? 3) <= 2) setTimeout(() => { for (const f of [...this.bank.ready.keys()]) if (MAN.stems[f] && !need.has(f)) this.bank.drop(f); }, 9000);
  }
  setRealm(id: RealmId, fade = 1.6) {
    const now = this.now(), was = this.realm, r = this.ctx.realm; this.realm = id; this.sparks = 0; for (const q of this.ctx.story?.awakened ?? []) this.awakened.add(q); this.sparkTotal = Math.max(1, r?.paths?.reduce((a, q) => a + q.count, 0) ?? 1); this.spawnD = r?.heart ? r.spawn.position.distanceTo(r.heart.position) : 1; this.near = 0; this.I = 0; this.aw = r?.id === id ? clamp(r?.awaken ?? 0) : 0; const song = songOf(id); if (song && this.awakened.has(song)) this.aw = 1;
    if (this.scene.startsWith('awaken') || (this.scene.startsWith('eye') && id !== 'eye' && !this.muted) || (this.scene.startsWith('end') && id !== 'night') || (this.scene.startsWith('intro') && id !== 'night' && id !== 'deep') || (this.scene === 'deep.open' && id !== 'deep')) this.go(''); if (id === 'deep' && this.scene === 'intro.drop' && !this.torn && this.sceneT > 0.4) this.cue('intro.tear'); /* he skipped the last seconds of the film: the floor begins all the same */ if (id === 'deep' && this.petal) { this.bloom = 0; this.hold = 9; } else this.petal = null;
    this.setMode(song ? this.aw > 0.5 : id === 'deep' ? this.awakened.size >= 4 : false); this.m?.space(id, now, fade); if (this.ac) this.bank.load(this.ac, 'amb_' + id); this.want(); if (this.travel) this.travel = null; else if (was !== id && !this.scene) this.phase(0, now + 0.12);
  }
  setMode(v: boolean) { this.major = v; }
  get isMajor() { return this.major; }
  go(s: string, o: any = {}) { this.scene = s; this.sceneT = 0; this.sceneO = o ?? {}; }

  // ------------------------------------------------------------------ one frame
  update(dt: number) {
    this.vt += dt; const now = this.now(), pl = this.ctx.player, r = this.ctx.realm; if (!this.paused) this.sceneT += dt; this.gone = false; if (this.pend.length) this.late(now); for (const [k, q] of this.R) if (q.h.end < now) this.R.delete(k); this.H = this.travel ? 0.7 : Math.min(0.9, Math.max(0.17, dt * 1.7, this.H - dt * 0.06)); if (r?.id === this.realm) this.aw = clamp(r.awaken); if (this.hold > 0 && (this.hold -= dt) <= 0) { this.petal = null; } if (!this.petal) this.bloom += (1 - this.bloom) * (1 - Math.exp(-dt / 1.6)); const k = (tau: number) => 1 - Math.exp(-dt / tau);
    this.flow += ((pl?.flow ?? 0) - this.flow) * k(0.35); this.speed += ((pl?.speed01 ?? 0) - this.speed) * k(0.2); const up = pl?.mode === 'air' && pl.airTime > 0.4 ? clamp((pl.airTime - 0.4) / 0.8) * clamp(pl.height / 8) : 0; this.air += (up - this.air) * k(up > this.air ? 0.5 : 0.07); this.boost = Math.max(0, this.boost - dt / 34);
    const d = r?.heart && pl ? pl.pos.distanceTo(r.heart.position) : 1e9; const nr = r?.heart ? 1 - smooth(r.heart.radius * 1.5, Math.max(this.spawnD * 0.95, r.heart.radius * 4), d) : 0; this.near += (nr - this.near) * k(2); this.prog = clamp(this.sparks / this.sparkTotal / 0.6); this.I += (clamp(0.3 * this.flow + 0.5 * this.near + 0.3 * this.prog) - this.I) * k(2.5);
    this.targets(); this.apply(now, dt); this.sequence(now); this.pulseLight(now, dt);
  }

  /** the mix as a function of place, awakening and body. Values are linear gains on stems at -20 LUFS */
  private targets() {
    const T = this.T, F = this.F; for (const k in T) { T[k] = 0; F[k] = 20000; } const L = (n: string, v: number) => { const l = this.loops[n]; if (l) l.target = v; }; for (const k in this.loops) this.loops[k].target = 0; this.bassLv = 0; this.kickPat = KICKS; if (this.shep) this.shep.target = 0;
    const a = !songOf(this.realm) ? 0 : this.scene === 'awaken.hit' ? 1 : this.aw; const f = Math.max(this.flow, this.boost), I = this.I, c = this.pos() / CYCLE, cy = Math.floor(c), bar = Math.floor((c - cy) * 16); const s = 1 - a; const open = smooth(0.05, 0.75, f); if (songOf(this.realm) && !this.scene.startsWith('awaken') && a > 0.5 !== this.major) this.setMode(a > 0.5);
    // long arcs: the lead rests every third time round, and once in four the floor falls away for four bars
    const lead = cy % 3 === 2 && bar < 8 && this.boost < 0.5 ? 0.0 : 1, floor = cy % 4 === 3 && bar < 4 && f < 0.7 ? 0 : 1; L('amb_' + this.realm, this.realm === 'night' ? 0.8 : 0.55);
    switch (this.realm) {
      case 'nave': T.organ = lerp(0.42 + 0.3 * I, 0.40, a); F.organ = lerp(900 + 5000 * I, 3000 + 14000 * open, a); T.choir = s * (0.10 + 0.75 * I); F.choir = 700 + 5200 * I; T.nave = a * 0.95 * lead; F.nave = 3500 + 15000 * open; T.riff = a * (0.30 + 0.36 * open + (lead ? 0 : 0.2)) + s * smooth(0.55, 0.9, I) * 0.22; F.riff = lerp(1400, 2600 + 9000 * open, a); T.dub = a * 0.5 + s * 0.22 * I; F.dub = 900 + 3600 * open; T.bells = a * 0.5 + s * 0.16; T.kick = a * floor + s * (0.42 + 0.35 * I); F.kick = lerp(95 + 420 * I * I, 20000, a); this.kickPat = a > 0.5 ? KICK4 : I > 0.5 ? KICKB : KICKS; T.clap = a * smooth(0.08, 0.3, f) * 0.5; T.hat = a * smooth(0.2, 0.6, f) * 0.20; T.shake = a * smooth(0.45, 0.85, f) * 0.18; this.bassPat = a > 0.5 ? 'nave' : 'pedal'; this.bassLv = a * 0.48 * floor + s * 0.16; L('drone', s * 0.22); break;
      case 'sea': T.cello = s * (0.22 + 0.7 * I) + a * (lead ? 0 : 0.6); F.cello = lerp(1200 + 5000 * I, 9000, a); T.sea = a * 0.9 * lead; F.sea = 4000 + 13000 * open; T.choir = a * 0.34; F.choir = 1200 + 3800 * open; T.glass = 0.34 + 0.12 * a; T.whales = 0.55; T.piano = s * 0.14 + a * 0.22; T.kora = a * smooth(0.35, 0.8, f) * 0.22; F.kora = 2600; T.kick = a * 0.62 * floor + s * I * 0.25; F.kick = lerp(120, 5000, a); T.perc = a * (0.12 + 0.24 * open); T.shake = a * smooth(0.4, 0.8, f) * 0.13; T.clap = a * smooth(0.55, 0.85, f) * 0.2; this.bassPat = 'sea'; this.bassLv = 0.17 + 0.25 * a; L('drone', 0.30 * s + 0.10 * a); break;
      case 'garden': T.kora = lerp(0.20 + 0.40 * I, 0.62, a); F.kora = lerp(2200 + 6000 * I, 6000 + 12000 * open, a); T.krar = a * 0.36 + s * 0.14 * I; T.flute = s * (0.2 + 0.55 * I) + a * (lead ? 0 : 0.5); T.garden = a * 0.62 * lead; T.mallet = a * (0.16 + 0.24 * open) + s * 0.10; T.choir = a * 0.36; F.choir = 1500 + 4200 * open; T.perc = a * 0.32 + s * 0.08 * I; T.kick = a * 0.72 * floor + s * smooth(0.4, 0.9, I) * 0.3; F.kick = lerp(140, 7000, a); this.kickPat = KICKB; T.shake = a * (0.08 + 0.14 * open); T.clap = a * smooth(0.45, 0.8, f) * 0.26; this.bassPat = a > 0.5 ? 'garden' : 'pedal'; this.bassLv = 0.12 * s + 0.36 * a * floor; L('drone', 0.13 * s); break;
      case 'dunes': T.masenqo = s * (0.40 + 0.35 * I) + a * (lead ? 0 : 0.6); T.dunes = a * 0.6 * lead; T.frame = s * (0.26 + 0.4 * I) + a * 0.42; T.keb = a * (0.55 + 0.25 * open) + s * smooth(0.35, 0.85, I) * 0.4; F.keb = lerp(900 + 3000 * I, 20000, a); T.hey = a * smooth(0.3, 0.6, f) * 0.34; T.choir = a * 0.30; F.choir = 1400 + 3600 * open; T.kick = a * 0.88 * floor + s * smooth(0.5, 0.9, I) * 0.3; F.kick = lerp(110, 9000, a); this.kickPat = KICK4; T.shake = 0.10 + 0.12 * a * open; T.clap = a * smooth(0.1, 0.4, f) * 0.46; T.krar = a * 0.2; this.bassPat = a > 0.5 ? 'dunes' : 'pedal'; this.bassLv = s * 0.14 + a * 0.42 * floor; L('drone', 0.28 * s); break;
      case 'deep': { const n = this.awakened.size, W = (q: SongId) => (this.awakened.has(q) ? (q === this.last_ ? this.bloom : 1) : 0), w = n >= 4 ? 1 : 0.86; L('drone', 0.52 - 0.06 * n); T.piano = 0.42 - 0.05 * n; T.glass = 0.12 + 0.14 * W('sea'); T.held = 0.16; T.organ = W('nave') * 0.36 * w; F.organ = 2600 + 9000 * open; T.choir = W('nave') * 0.55 * w; F.choir = 2200 + 9000 * open; T.cello = W('sea') * 0.62 * w; F.cello = 7000; T.whales = W('sea') * 0.4; T.kora = W('garden') * 0.42 * w; F.kora = 3500 + 9000 * open; T.flute = W('garden') * 0.5 * w; T.mallet = W('garden') * 0.10 * open; T.masenqo = W('dunes') * 0.55 * w; T.frame = W('dunes') * 0.34; T.keb = W('dunes') * (0.18 + 0.3 * open); T.shake = W('dunes') * 0.10 * open; T.kick = W('nave') * (0.34 + 0.4 * open) + (n >= 3 ? 0.12 : 0); F.kick = 160 + 6000 * open * (n / 4); this.kickPat = n >= 3 ? KICK4 : KICKS; T.clap = n >= 4 ? 0.3 * open : 0; this.bassPat = n >= 4 ? 'nave' : 'pedal'; this.bassLv = 0.10 + 0.07 * n; break; }
      case 'night': L('amb_night', 0.9); T.held = this.awakened.size >= 4 ? 0 : 0.18; L('drone', 0.05); break;
      case 'eye': this.eye(open); break;
      default: L('drone', 0.4); T.piano = 0.3; }
    // the one note is in every room; nobody is meant to notice it
    const song = songOf(this.realm); T.held = 0; if (this.realm !== 'eye') { L('one', this.realm === 'night' ? 0.14 : song ? lerp(0.26, 0.20, a) : 0.30); L('one_', song ? lerp(0.20, 0.10, a) : this.realm === 'night' ? 0.05 : 0.22); L('one^', song ? 0.05 : 0.07); }
    if (this.scene) this.stage(a, open); if (this.travel) this.tunnel();
    if (this.strain || (this.m?.level ?? 3) <= 1) { for (const n of ['perc', 'krar', 'shake']) T[n] = 0; if (this.strain) T.mallet = T.bells = 0; if (this.strain > 1) T.hat = T.glass = T.dub = T.whales = 0; } // phones and drowning machines: the ornaments stay out
    if (this.air > 0.01 && T.kick > 0) { this.bassLv *= 1 - 0.75 * this.air; T.kick *= 1 - 0.6 * this.air; }
  }
  private eye(open: number) {
    const T = this.T, F = this.F, L = (n: string, v: number) => { const l = this.loops[n]; if (l) l.target = v; }; const t = this.sceneT; L('amb_eye', 0.8);
    if (this.scene === 'eye.build') {   // the last bars of the cycle: the bass climbs F G A Bb, every song says its quarter, everything doubles
      const N = this.sceneO.seconds, k = clamp(t / N), hold = t > N + 0.15; const gap = !hold && N - t < BEAT * 0.94; const v = gap ? 0 : 1; const x = k * k; T.organ = v * (0.3 + 0.4 * k); F.organ = 700 + 9000 * x; T.choir = v * (0.35 + 0.55 * k); F.choir = 900 + 12000 * x; T.cello = v * 0.6; T.flute = v * 0.6; T.masenqo = v * 0.75; T.kora = v * (0.3 + 0.35 * k); F.kora = 1500 + 12000 * x; T.keb = v * 0.75 * smooth(0.15, 0.8, k); F.keb = 700 + 12000 * x; T.clap = v * 0.5 * smooth(0.45, 0.95, k); T.riff = v * 0.4 * smooth(0.5, 1, k); T.kick = v * smooth(0, 0.3, k) * (k > 0.86 ? 0.35 : 0.85); this.kickPat = KICK4; this.bassPat = 'pedal'; this.bassLv = v * 0.32 * (1 - smooth(0.75, 0.95, k)); L('cloud2', v * 0.35 * x); if (this.shep) { this.shep.target = v * 0.42 * smooth(0.02, 0.9, k); this.shep.rate = 0.25 + 1.1 * x; this.shep.bright = 500 + 7500 * x * k; } this.gone = gap; if (gap) L('amb_eye', 0); L('one', v * (0.30 + 0.25 * k)); L('one_', v * (0.20 + 0.25 * k)); L('one^', v * (0.06 + 0.16 * x));
    } else if (this.scene === 'eye.drop') {   // four bars of everything, then the floor opens into the library: the same songs, as light
      const e = 1 - smooth(8.3, 13.5, t), q = 1 - e, g = smooth(27, 43, t); T.tutti = lerp(1.05 * e + 0.20 * q, 0.62, g); F.tutti = lerp(20000 * e * e + 1500, 7000, g); T.organ = 0.6 * e + 0.10 * g; T.riff = 0.62 * e; T.cello = 0.65 * e + 0.17 * q; F.cello = 1800 + 16000 * e; T.flute = 0.25 * e + 0.22 * q; T.kora = 0.55 * e + 0.17 * q + 0.15 * g; F.kora = 2400 + 15000 * e + 5000 * g; T.masenqo = 0.3 * e; T.mallet = 0.2 * e + 0.17 * q; T.glass = 0.32 * q; T.piano = 0.20 * q; T.keb = 0.8 * e; T.frame = 0.05 * q; T.hey = 0.4 * e; T.clap = 0.62 * e; T.hat = 0.22 * e; T.shake = 0.2 * e; T.kick = 1.12 * e; T.bells = 0.6 * e; this.kickPat = KICK4; this.bassPat = 'drop'; this.bassLv = 0.62 * e + 0.05 * q; L('cloud1', 0.10 * q + 0.22 * g); L('cloud2', 0.22 * g * g); L('drone', 0.10 * q); L('one', 0.30 + 0.16 * g); L('one_', 0.22 - 0.1 * g); L('one^', 0.07 + 0.08 * g); T.line = 0.5 * g; if (this.shep && g > 0.02) { this.shep.target = 0.16 * g * g; this.shep.rate = 0.2 + g; this.shep.bright = 600 + 5000 * g * g; }
    } else if (this.scene === 'eye.silence') L('amb_eye', 0);
    else { // the fall, and then the four songs one after another, each where its people stand (the timetable of src/realms/eye/time.ts); at the end all of them are woven
      const fall = smooth(0, 8, t) * (1 - smooth(EYE.gone - 1.2, EYE.gone, t)), rose = smooth(EYE.rose, EYE.nave, t), b = (t - EYE.nave) / (4 * BEAT), on = smooth(-0.15, 0.25, b); L('one', 0.34); L('one_', 0.16 + 0.16 * fall + 0.10 * on); L('one^', 0.06 + 0.10 * rose); L('drone', 0.34 * fall + 0.20 * rose * (1 - on) + 0.16 * on); L('cloud1', 0.12 * fall); T.glass = 0.24 * rose; this.bassPat = 'pedal'; this.bassLv = 0.10 * fall;
      if (b > -0.3) { const [n, s, g, d] = leadAt(Math.max(0, b)), v = wovenAt(b), up = clamp(b / 30), sea = smooth(6, 8, b) * (1 - s), gar = smooth(12, 14, b) * (1 - g); T.organ = on * (0.56 * n + 0.16 * s + 0.12 * g + 0.10 * d + 0.42 * v); F.organ = 1600 + 5200 * n + 6000 * v; T.choir = on * (0.66 * n + 0.14 * s + 0.16 * g + 0.10 * d + 0.50 * v); F.choir = 1800 + 5200 * n + 7000 * v; T.bells = on * (0.34 * n + 0.2 * v); T.kick = on * (0.60 * n + 0.34 * s + 0.44 * g + 0.56 * d + 0.66 * v); F.kick = 300 + 2400 * up + 9000 * v; this.kickPat = b < 2 ? KICKS : n > 0.5 || v > 0.3 ? KICK4 : g > 0.5 ? KICKB : KICKS; T.cello = on * (0.86 * s + 0.22 * sea + 0.42 * v); F.cello = 7500; T.whales = 0.7 * s; T.glass = 0.10 + 0.34 * s + 0.12 * v; T.kora = on * (0.62 * g + 0.16 * gar + 0.42 * v); F.kora = 8500; T.flute = on * (0.78 * g + 0.55 * v); T.mallet = 0.26 * g + 0.14 * v; T.masenqo = on * (0.92 * d + 0.6 * v); T.frame = on * (0.50 * d + 0.24 * v); T.keb = on * (0.52 * d + 0.34 * v); F.keb = 5200; T.shake = 0.14 * d + 0.10 * v; T.hat = 0.08 * v; this.bassPat = n > 0.5 || v > 0.3 ? 'nave' : g > 0.5 ? 'garden' : d > 0.5 ? 'dunes' : 'sea'; this.bassLv = on * (0.22 + 0.12 * up); }
      void open; }
  }
  /** dB that bring every place to the same loudness, measured with tools/audio/check: asleep, near the heart, awake. In the hub the songs add up */
  private house() {
    const sc = this.scene; if (sc.startsWith('intro') || sc.startsWith('end') || this.realm === 'eye' || this.realm === 'night' || this.travel) return 0; const h = HOUSE[this.realm]; if (h) { const a = sc === 'awaken.hit' ? 1 : this.aw, k = smooth(0.1, 0.85, this.I); return lerp(lerp(h[0], h[1], k), h[2], a); }
    if (this.realm !== 'deep') return 0; let p = 0.0051; for (const s of this.awakened) p += HUB_P[s]; return -17.4 + 0.6 * this.awakened.size - 10 * Math.log10(p);
  }
  /** cinematic scenes bend whatever the place is doing */
  private stage(a: number, open: number) {
    const T = this.T, F = this.F, t = this.sceneT, L = (n: string, v: number) => { const l = this.loops[n]; if (l) l.target = v; }; const all = (k: number) => { for (const n in T) T[n] *= k; for (const n in this.loops) this.loops[n].target *= k; this.bassLv *= k; };
    switch (this.scene) {
      // ---- the opening. A phrase carries each cue (see tools/audio/film.py); here is only what lies under it: the note, and the night
      case 'intro.dark': all(0); L('one', 0.26 * smooth(0, 2.2, t)); L('one^', 0.02 * smooth(0, 3, t)); break;
      case 'intro.lake': all(0); L('one', 0.20); L('one_', 0.08 * smooth(0, 4, t)); L('amb_night', 0.26 * smooth(0, 5, t)); break;
      case 'intro.stars': { const up = smooth(0.4, 5.1, t) * (1 - smooth(6, 9.5, t)), eye = smooth(8.6, 11.5, t); all(0); L('amb_night', 0.26 * (1 - eye)); L('one', 0.20 + 0.18 * up - 0.11 * eye); L('one_', 0.08 + 0.20 * up - 0.08 * eye); L('one^', 0.02 + 0.10 * up + 0.015 * eye); break; }
      case 'intro.moving': all(0); L('one', 0.08); L('one^', 0.035); break;
      case 'intro.ripple': all(0); L('one', 0.07); L('one_', 0.07 * smooth(0, 3, t)); L('one^', 0.03); break;
      case 'intro.plunge': { const k = smooth(0.3, 3.4, t); all(0); L('one', 0.07 + 0.26 * k); L('one_', 0.07 + 0.2 * k); L('one^', 0.03 + 0.1 * k); break; }
      case 'intro.eye': all(0); break;
      case 'intro.light': all(0); L('one^', 0.045 * smooth(0, 1.6, t)); L('one', 0.030 * smooth(0.4, 2.4, t)); break;
      case 'intro.breath': { const N = this.sceneO.seconds, v = N - t > 0.30 ? 1 : 0; this.gone = !v; all(0); L('one', v * (0.03 + 0.2 * smooth(0.2, 1.7, t) * (1 - smooth(1.7, 2.3, t)))); L('one^', v * 0.045 * (1 - smooth(1.2, 2.2, t))); break; }
      case 'intro.drop': { // her name stands on one chord; the floor begins when he goes through the ring
        const torn = this.torn > 0, u = torn ? t - this.torn : 0, k = torn ? smooth(0, 1.2, u) : 0, out = 1 - smooth(17, 29, u); const d = { ...T }; all(0); L('one', 0.34); L('one_', 0.26); L('one^', 0.10); L('amb_deep', 0.5 * k); if (!torn) break; L('drone', 0.40 * k); L('cloud1', 0.10 * k * out); for (const n in d) T[n] = d[n] * smooth(14, 29, u); T.choir = 0.46 * k * out; F.choir = 9000; T.organ = 0.22 * k * out; F.organ = 5200; T.kora = 0.30 * k * out; F.kora = 9000; T.shake = 0.16 * k * out; T.hat = 0.13 * smooth(1.5, 4.5, u) * out; T.clap = 0.34 * smooth(1, 4, u) * out; T.kick = 0.70 * out; F.kick = 18000; this.kickPat = KICK4; this.bassLv = Math.max(this.bassLv * (1 - out), 0.32 * k * (0.35 + 0.65 * out)); this.bassPat = out > 0.2 ? 'nave' : 'pedal'; T.piano = 0.4; T.bells = 0.4 * out; T.riff = 0.16 * smooth(3, 8, u) * out; T.perc = 0.16 * out; if (u > 30) this.go(''); break; }
      // ---- an awakening: the world draws breath (1.2 s), holds it, and there is only the note and a heart. Then one event. Then the song, whole
      case 'awaken.pre': { const N = this.sceneO.drop ?? 5, take = smooth(0.05, 1.1, t), x = clamp((t - 1.2) / Math.max(N - 1.2 - VACUUM, 0.5)), late = t > N + 0.25, v = !late && N - t < VACUUM ? 0 : 1; this.gone = !v; const amb = this.loops['amb_' + this.realm]?.target ?? 0; all(v * (1 - take)); for (const n in F) F[n] = Math.min(F[n], 16000 * Math.pow(0.02, take)); const g = x * x * (3 - 2 * x); L('amb_' + this.realm, amb * v * (1 - 0.92 * take)); L('one', v * (0.09 + 0.33 * g * x)); L('one_', v * (0.04 + 0.38 * g * x)); L('one^', v * (0.02 + 0.16 * g * x)); this.bassLv = 0; break; }
      case 'awaken.hit': { const k = smooth(0.5, 1.9, t); for (const n in T) T[n] *= k; this.bassLv *= k; L('one', 0.30); L('one_', 0.22); if (t > 60) this.go(''); break; }
      case 'deep.open': { const S_ = this.sceneO.strike, take = smooth(0.05, 1.1, t), v = S_ - t < VACUUM && t < S_ ? 0 : 1, k = smooth(S_ + 0.5, S_ + 1.9, t); this.gone = !v; const x = smooth(1, S_, t); for (const n in T) T[n] *= t < S_ ? v * (1 - take) : k; for (const n of ['drone', 'cloud1', 'cloud2', 'amb_deep']) { const l = this.loops[n]; if (l) l.target *= t < S_ ? v * (1 - 0.85 * take) : k; } this.bassLv *= t < S_ ? 0 : k; L('one', v * (t < S_ ? 0.12 + 0.24 * x : 0.32)); L('one_', v * (t < S_ ? 0.08 + 0.3 * x : 0.24)); L('one^', v * 0.08); if (t > 50) this.go(''); break; }
      case 'end.silence': { const u = this.glow ? this.now() - this.glow : 0; all(0); L('one', 0.30 * smooth(0, 2.6, u)); L('one^', 0.05 * smooth(1, 4, u)); break; }
      case 'end.lake': all(0); L('amb_night', 0.34 * smooth(0, 4, t)); L('drone', 0.10 * smooth(4, 12, t)); L('one', 0.30 - 0.12 * smooth(0, 6, t)); L('one_', 0.10 * smooth(4, 12, t)); L('one^', 0.04); T.mallet = 0.10 * smooth(7, 10, t); L('cloud1', 0.08 * smooth(8, 18, t)); break;
      case 'end.you': all(0); L('amb_night', 0.30); L('drone', 0.12 + 0.12 * smooth(2, 9, t)); L('one', 0.22 + 0.1 * smooth(0, 4, t)); L('one_', 0.14); L('one^', 0.05); T.piano = 0.66; T.glass = 0.34; L('cloud1', 0.10 + 0.14 * smooth(0, 4, t)); T.cello = 0.34 * smooth(2.5, 8, t); F.cello = 900 + 2600 * smooth(2, 9, t); break;
      case 'end.dawn': { const N = 20 * BEAT, k = smooth(0, N, t), e = this.torn > 0 ? smooth(0.4, 5.2, t - this.torn) : smooth(N + 3, N + 9, t); all(0); const v = 1 - e; T.tutti = (0.34 + 0.62 * k) * v; F.tutti = 1400 + 14000 * k * k * v; T.organ = 0.42 * k * v; F.organ = 1000 + 9000 * k; T.cello = 0.5 * (0.5 + 0.5 * k) * v; T.kora = 0.32 * k * v; F.kora = 2000 + 9000 * k; T.flute = 0.3 * v; T.frame = 0.2 * k * v; T.kick = 0.42 * smooth(0.4, 1, k) * v; F.kick = 700; this.kickPat = KICKS; L('amb_night', (0.30 - 0.15 * k) * (1 - 0.55 * e)); { const u = this.torn > 0 ? t - this.torn : 0, left = 1 - smooth(6.0, 7.5, u); L('one', (0.24 + 0.16 * k) * left); L('one_', (0.14 + 0.16 * k) * (1 - smooth(1, 6, u))); L('one^', 0.06 * left); L('drone', 0.30 * v + 0.16 * e * (1 - smooth(8, 12, u))); if (u > 22) this.go('end.after'); } this.bassPat = 'sea'; this.bassLv = 0.36 * k * v; T.piano = 0.74; break; }
      case 'end.after': all(0); L('amb_night', 0.07 + 0.25 * smooth(0, 9, t)); break; }
    void a; void open;
  }
  private tunnel() {
    const v = this.travel!, t = this.now() - v.at, T = this.T, out = v.out > 0 ? smooth(v.out - 0.1, v.out + 0.5, this.now()) : 0, k = smooth(0, 2.6, t); for (const n in T) T[n] *= 1 - k; for (const n in this.loops) this.loops[n].target *= 1 - k; this.bassLv = 0.20 * k; this.bassPat = 'pedal'; const w = 1 - out;
    for (const [n, v0] of [['one', 0.30], ['one_', 0.22], ['one^', 0.08]] as const) { const l = this.loops[n]; if (l) l.target = v0; } // whatever else goes: the note stays
    for (const n of ['organ', 'choir', 'nave', 'cello', 'sea', 'kora']) this.F[n] = Math.min(this.F[n], 14000 * Math.pow(0.03, smooth(0, 2.2, t))); const c1 = this.loops.cloud1, c2 = this.loops.cloud2; if (c1) c1.target = 0.40 * k * w * (0.8 + 0.2 * Math.sin(t * 0.53)); if (c2) c2.target = 0.24 * smooth(1, 5, t) * w * (0.7 + 0.3 * Math.sin(t * 0.37 + 1)); T.line = 0.62 * smooth(0.2, 1.6, t) * w; T.shake = 0.12 * smooth(1.4, 4, t) * w; T.kick = 0.5 * smooth(0.8, 3, t) * w; this.F.kick = 180 + 500 * smooth(2, 6, t); this.kickPat = KICK4;
  }

  private apply(now: number, dt: number) {
    if (!this.m || !this.ac) return; const m = this.m; m.sweep(now); if (this.solo) { for (const k in this.T) if (!this.solo.has(k)) this.T[k] = 0; for (const k in this.loops) if (!this.solo.has(k)) this.loops[k].target = 0; if (!this.solo.has('bass')) this.bassLv = 0; if (this.shep && !this.solo.has('shep')) this.shep.target = 0; } const hub = this.realm === 'deep' && !this.travel; const slow = this.scene === 'eye.build' || this.gone || this.muted ? 0.014 : this.scene ? 0.12 : 0.28;
    for (const k in this.L) { const l = this.L[k]; glide(l.g.gain, this.T[k], now, k === 'kick' || k === 'clap' ? Math.min(slow, 0.05) : slow); if (l.f) glide(l.f.frequency, Math.max(60, Math.min(20000, this.F[k])), now, 0.12); }
    if (this.gone !== this.shutNow) { this.shutNow = this.gone; if (!this.muted) { m.gate.gain.cancelScheduledValues(now); m.gate.gain.setTargetAtTime(this.gone ? 0 : 1, now, this.gone ? 0.016 : 0.004); } } // not even the room is left
    const pos = this.pos(now), sn = this.snap && now < this.snap.t + 0.12 ? this.snap.b : null; for (const s of this.stems) { s.target = this.T[s.name]; s.run(now, pos, this.at, this.major, sn, this.rest); }
    for (const k in this.loops) this.loops[k].run(now, this.muted || this.gone ? 0.02 : k.startsWith('cloud') || this.scene ? 0.35 : 1.0); this.shep?.run(now, dt); if (this.bass) { glide(this.bass.out.gain, this.bassLv, now, 0.05); glide(this.bass.lp.frequency, 130 + 420 * Math.max(this.flow, this.boost) + (this.scene === 'eye.drop' ? 500 : 0), now, 0.15); }
    for (const s of SONGS) { const g = this.groups[s]!; const gate = hub ? this.ctx.realm?.gates?.find(q => q.to === s) : null; if (gate && !g.pan) { g.pan = this.p!.panner(gate.position, 160); g.pan.rolloffFactor = 0.55; g.pos = this.ac.createGain(); g.pos.gain.value = 0; g.in.connect(g.pan).connect(g.pos).connect(m.pump); } if (gate && g.pan) Player2.place(g.pan, gate.position, now); glide(g.dry.gain, gate ? 0.42 : 1, now, 0.6); if (g.pos) glide(g.pos.gain, gate ? 1.25 : 0, now, 0.6); }
    glide(m.house.gain, dB(this.house()), now, 1.2); const sub = this.ctx.player?.submerged; glide(m.dive.frequency, sub ? 620 : 20000, now, sub ? 0.12 : 0.3); glide(m.air.frequency, 18 + 170 * this.air, now, 0.12);
  }

  // ------------------------------------------------------------------ the players
  private sequence(now: number) {
    const end = Math.floor(this.pos(now + this.H) * 12); if (end - this.last > 60) this.last = Math.floor(this.pos(now) * 12) - 1; while (this.last < end) { this.last++; const n = this.last, t = this.at(n / 12); if (t < now - 0.03) continue; this.step(n, Math.max(t, now)); }
  }
  private hit(sp: string, name: string, layer: string, t: number, gain: number, o: Shot = {}) { const l = this.L[layer]; if (this.p && l && this.T[layer] > 0.004) this.p.shot(sp, name, t, l.g, { ...o, gain }); }
  private n(inst: string, layer: string, midi: number, t: number, gain: number, o: Shot = {}, alt = 0) { const l = this.L[layer]; if (this.p && l && this.T[layer] > 0.004) this.p.note(inst, midi, t, l.g, { ...o, gain }, alt); }
  private kickAt(t: number, v: number, big = false) {
    this.queue.push({ t, k: 0, v: Math.min(1, v * (0.3 + 0.7 * Math.min(1, this.T.kick * 1.2))) }); if (!this.p || this.T.kick < 0.004) return; this.hit('drums', big ? 'kick2' : 'kick', 'kick', t, v * 0.9); const d = Math.min(0.62, this.T.kick * v * 0.62) * (this.F.kick > 900 ? 1 : 0.25); if (d > 0.03) for (const g of [this.m!.pump.gain, this.m!.wetPump.gain, this.bass!.out.gain]) { if (g === this.bass!.out.gain) continue; g.setTargetAtTime(1 - d, t - 0.004, 0.006); g.setTargetAtTime(1, t + 0.055, 0.105); }
  }
  private step(n: number, t: number) {
    if (n < this.rest * 12 - 0.5) return;
    const c = ((n % 768) + 768) % 768, beat = c / 12, bar = Math.floor(c / 48), ib = c % 48, cy = Math.floor(n / 768), M = this.major, T = this.T; const s = ib % 3 === 0 ? ib / 3 : -1, q = ib % 4 === 0 ? ib / 4 : -1; const ts = s >= 0 && s % 2 ? t + 0.020 : t; const sc = this.scene, bld = sc === 'eye.build' ? clamp(this.sceneT / this.sceneO.seconds) : 0;
    // ---- floor
    if (s >= 0) for (const [k, v] of this.kickPat) if (k === s) this.kickAt(ts, v, sc === 'eye.drop' || (sc === 'awaken.hit' && this.sceneT < 9)); if (s === 14 && bar % 8 === 7 && this.kickPat === KICK4 && T.kick > 0.5) this.kickAt(ts, 0.7);
    if (s === 4 || s === 12) { this.queue.push({ t, k: 1, v: 0.35 + 0.65 * Math.min(1, T.clap * 2) }); this.hit('drums', 'clap' + (n % 3), 'clap', t + 0.007 + this.j(3), 0.95); } if (s === 15 && bar % 4 === 3) this.hit('drums', 'clap1', 'clap', ts, 0.4); if (bar % 8 === 7 && s >= 12) this.hit('drums', 'clap' + (s % 3), 'clap', ts, 0.35 + 0.12 * (s - 12));
    if (s >= 0) { const h = HATS[s]; this.hit('drums', s % 4 === 2 && bar % 2 ? 'ohat' : 'hat' + (n & 1), 'hat', ts + this.j(2), h[1] * (0.85 + 0.3 * this.rnd()), { pan: 0.18 }); if (this.realm !== 'dunes') this.hit('drums', 'shake' + (s % 4), 'shake', ts + this.j(3), [0.8, 0.4, 0.62, 0.45][s % 4] * (0.8 + 0.4 * this.rnd()), { pan: -0.32 }); }
    if (q >= 0 && this.realm === 'dunes') this.hit('drums', 'shake' + (q % 4), 'shake', t + this.j(4), [0.8, 0.35, 0.6][q % 3], { pan: 0.35 }); if (s === 0 && bar % 4 === 0) this.hit('drums', 'sand', 'shake', t, 0.9, { pan: -0.2 });
    // ---- bass
    if (this.bass && c % 4 === 0 && this.bassLv > 0.01) for (const [b, len, w, v] of BASS[this.bassPat]) if (Math.abs(beat % 8 - b) < 0.02) { const ix = Math.floor(beat / 8), r = this.bassPat === 'pedal' && sc !== 'eye.build' ? 38 : SUB[ix], m0 = w === 1 ? (r + 7 > 41 ? r - 5 : r + 7) : w === 2 ? (r < 34 ? r + 12 : r) : r; this.bass.note(t + 0.004, M ? maj(m0) : m0, len * BEAT, v); }
    if (this.bass && c % 6 === 0 && c % 12 === 6 && this.bassLv > 0.01) for (const [b, len, w, v] of BASS[this.bassPat]) if (Math.abs(beat % 8 - b) < 0.02 && c % 4 !== 0) { const r = SUB[Math.floor(beat / 8)], m0 = w === 1 ? (r + 7 > 41 ? r - 5 : r + 7) : w === 2 && r < 34 ? r + 12 : r; this.bass.note(t + 0.004, M ? maj(m0) : m0, len * BEAT, v); }
    // ---- strings, wood, glass
    const bar2 = bar % 2, st2 = s + bar2 * 16; if (s >= 0 && T.kora > 0.01) { const pat = KORA[this.realm === 'garden' && this.major ? (cy + (bar >> 2)) % 2 : this.realm === 'garden' && this.I < 0.35 ? 2 : (bar >> 2) % 3]; for (const [k, i, v] of pat) if (k === st2) { const thin = this.realm === 'garden' && !M && this.I < 0.3 && v < 0.55; if (!thin) this.n('kora', 'kora', ladder(beat, i, M), ts + this.j(5), v * (0.85 + 0.25 * this.rnd()), { pan: (i - 4) * 0.13 }, (n / 3) & 1); } }
    if (T.krar > 0.01 && s >= 0 && (s === 3 || s === 6 || s === 11 || s === 14)) this.n('krar', 'krar', ladder(beat, 3 + ((s * 5 + bar) % 4), M), ts + this.j(4), 0.55, { pan: 0.4 });
    if (T.mallet > 0.01 && s >= 0 && s % 2 === 0 && this.rnd() < (this.major ? 0.5 : 0.16)) this.n('mallet', 'mallet', degree(5 + Math.floor(this.rnd() * 9), beat, M, 74), ts + this.j(8), 0.25 + 0.5 * this.rnd(), { pan: this.rnd() * 1.6 - 0.8 });
    if (T.glass > 0.01 && c % 48 === (bar % 2 ? 24 : 0) && (bar % 2 === 0 || this.rnd() < 0.7)) this.n('glass', 'glass', ladder(beat, 4 + [1, 3, 2, 4][(bar >> 1) % 4], M), t, 0.5, { pan: bar % 4 < 2 ? -0.5 : 0.5 });
    if (T.held > 0.01 && c % 96 === 0) this.n('glass', 'held', 69, t, 0.6, { attack: 0.5 });
    if (s >= 0 && T.riff > 0.01) for (const [k, i, v] of RIFF) if (k === st2) { this.n('stab', 'riff', ladder(beat, i, M), ts, v * 0.5, { pan: i & 1 ? 0.42 : -0.42 }); if (v > 0.85) this.n('stab', 'riff', ladder(beat, i, M) - 12, ts, v * 0.34); }
    if (T.dub > 0.01 && s >= 0 && ((bar % 2 === 0 && s === 6) || (bar % 4 === 3 && s === 11) || (bar % 4 === 1 && s === 3))) for (const i of [2, 3, 4, 5]) this.n('stab', 'dub', ladder(beat, i, M), ts + 0.004 * i, 0.42, { lp: 1500, pan: (i - 3.5) * 0.3 });
    if (T.bells > 0.01 && c % 384 === 0) { this.n('bell', 'bells', M ? 50 : 38, t, 0.5); if (M) this.n('bell', 'bells', 57, t + BEAT * 0.75, 0.25, { pan: 0.3 }); }
    if (T.perc > 0.01 && s >= 0) { const w = [0, 3, 6, 10, 13].indexOf(s); if (w >= 0) this.hit('drums', w % 2 ? 'wood' + (bar & 1) : 'drop' + ((bar + w) % 4), 'perc', ts + this.j(5), 0.5 - 0.06 * w, { pan: w % 2 ? 0.5 : -0.45 }); }
    // ---- skins, 12/8 against the grid
    if (q >= 0) { const mic = [0, 0.006, -0.012][q % 3]; if (T.keb > 0.01) { const P = KEBERO[bar % 4 === 3 ? 2 : bar % 2]; for (const [k, d, v] of P) if (k === q) this.hit('drums', d + (n % (d === 'slap' ? 4 : 3)), 'keb', t + mic + this.j(4), v * (0.85 + 0.25 * this.rnd()), { pan: d === 'lo' ? 0 : d === 'mid' ? -0.35 : 0.4 }); } if (T.frame > 0.01) for (const [k, d, v] of FRAME) if (k === q && (this.I > 0.25 || M || k === 0 || k === 3 || this.realm !== 'dunes')) this.hit('drums', d + (n % (d === 'dum' ? 2 : 3)), 'frame', t + mic + this.j(6), v * (0.8 + 0.3 * this.rnd()), { pan: 0.25 }); }
    if (T.hey > 0.01 && s === 0 && (bar % 4 === 2 || bar % 4 === 3)) { this.hit('drums', 'hey0', 'hey', t + BEAT, 0.8, { rate: 1 }); if (bar % 4 === 3) this.hit('drums', 'hey1', 'hey', t + BEAT * 2, 0.7, { rate: 1 }); }
    // ---- rolls of the last bars before the Eye opens: quarters, eighths, triplets, sixteenths, thirty-seconds
    if (bld > 0 && T.keb > 0.01) { const div = bld < 0.35 ? 12 : bld < 0.6 ? 6 : bld < 0.78 ? 4 : bld < 0.9 ? 3 : 2; if (c % div === 0) { this.hit('drums', 'mid' + (n % 3), 'keb', t, 0.3 + 0.6 * bld, { rate: 0.8 + 0.7 * bld, pan: (n & 1 ? 1 : -1) * 0.4 * bld }); if (bld > 0.55) this.hit('drums', 'slap' + (n % 4), 'keb', t, 0.55 * bld, { rate: 0.9 + 0.4 * bld }); } }
    // ---- sparse piano: broken pieces of the sentence, asked and answered, with air between
    if (T.piano > 0.01) { const k = cy * 64 + beat, P = (p: number, g: number, bell = false, oct = false) => { this.n('piano', 'piano', p, t, g); if (oct) this.n('piano', 'piano', p - 24, t, g * 0.75); if (bell) this.n('glass', 'piano', p, t, g * 0.4); };
      const last = sc === 'end.dawn' || sc === 'end.after' ? 64 : 0; if (sc === 'intro.drop') { if (k < 16) for (const [b, , p] of THEME.slice(0, 3)) if (beat === b) { P(p, 0.9, false, true); this.n('stab', 'riff', p, t, 0.6); this.n('stab', 'riff', p - 12, t, 0.5); this.n('bell', 'bells', p - 12, t, 0.35); } }
      else if (sc === 'intro.stars' || last) { for (const [b, p] of [[1, 62], [4, 65], [7, 69]] as const) if (k === last + b) { P(M ? maj(p) : p, b === 7 ? 0.8 : 0.62, true, b === 1 && !!last); if (b === 7) this.n('glass', 'piano', 81, t + 0.03, 0.22, { attack: 0.2 }); } }
      else if (sc === 'end.you') { for (const [b, p] of [[0, 62], [3.5, 65], [6.5, 69]] as const) if (k === b) P(maj(p), 0.66, true, b === 0); }
      else if (c % 12 === 0 && (!sc || sc === 'intro.moving' || sc.startsWith('eye'))) { const ph = cy % 2 ? [[8, 0], [40, 2]] : [[4, 1], [24, 0], [48, 3]]; for (const [b, qd] of ph) for (const [tb, , p] of THEME.slice(qd * 5, qd * 5 + 3)) if (beat === b + (tb % 16)) this.n('piano', 'piano', M ? maj(p) : p, t + this.j(12), 0.38 + 0.2 * this.rnd(), { pan: (qd - 1.5) * 0.25 }); } }
    if (T.whales > 0.01 && c % 192 === 96 && this.rnd() < 0.75) this.whale(t + BEAT * (this.rnd() < 0.5 ? 0 : 2)); if (this.realm === 'sea' && this.major && T.whales > 0.01 && (beat === 8 || beat === 32)) this.whale(t);
    // ---- the rising line of the tunnel, the plunge and the gathering
    if (T.line > 0.01 && s >= 0) { const gat = sc === 'eye.drop'; if (gat) { const g = smooth(27, 43, this.sceneT); if (this.rnd() < 0.35 + 0.65 * g) { const w = Math.round((1 - g) * 9), d = 7 + Math.round((this.rnd() * 2 - 1) * w); const mm = g > 0.93 ? 69 + (this.rnd() < 0.5 ? 0 : 12) : degree(d, beat, M, 57); this.n(['mallet', 'kora', 'glass', 'krar'][n % 4 === 2 && g < 0.6 ? 2 : n % 2 ? 1 : 0], 'line', mm, ts, 0.22 + 0.4 * g, { pan: (this.rnd() * 2 - 1) * (1 - g) }); } } else if (!sc.startsWith('intro.moving') || s % 2 === 0) this.stair(n / 3, beat, ts); }
    if (c % 12 === 0 && T.kick < 0.004) this.queue.push({ t, k: 0, v: beat % 2 === 0 ? 0.3 : 0.16 }); if (c % 12 === 0) this.onBeat?.(Math.floor(n / 12), t);
  }
  /** pentatonic Shepard stair: three octaves share every step, so it climbs without arriving */
  private stair(i: number, beat: number, t: number) { const v = this.travel, sc = this.scene; const f = v ? songOf(v.from) : null, to = v ? songOf(v.to) : null; const k = v ? smooth(0.8, 4.5, this.now() - v.at) : 0; const pick = (q: SongId | null) => (q === 'nave' ? 'stab' : q === 'sea' ? 'mallet' : q === 'garden' ? 'kora' : q === 'dunes' ? 'krar' : 'mallet'); const inst = pick(this.rnd() < k ? to : f); if (((i * 5) % 16) > 12 && !sc) return; const d = i % 5; for (let o = 0; o < 3; o++) { const h = (o + d / 5) / 3, w = Math.sin(Math.PI * h) ** 2; if (w > 0.06) this.n(inst, 'line', degree(d + o * 5, beat, this.major || !!(v && this.awakened.size > 3), 50), t, w * 0.42 * (i % 4 === 0 ? 1 : 0.72), { pan: Math.sin(i * 0.7 + o) * 0.6 }); } }
  private whale(t: number, gain = 0.8) { const r = this.ctx.realm, pl = this.ctx.player; if (!this.p || !pl) return; const a = this.rnd() * 6.28, d = 60 + 120 * this.rnd(); const pos = r ? new THREE.Vector3(pl.pos.x + Math.cos(a) * d, pl.pos.y + 6 * this.rnd(), pl.pos.z + Math.sin(a) * d) : null; const k = Math.floor(this.rnd() * 5); this.hit('sfx', 'whale' + k, 'whales', t, gain, { pos, far: 70, rate: this.rnd() < 0.3 ? 0.5 : 1 }); }

  // ------------------------------------------------------------------ light
  private pulseLight(now: number, dt: number) {
    const lat = this.lag, a = now - lat; let i = 0; while (i < this.queue.length) { const q = this.queue[i]; if (q.t <= a) { if (q.k === 0) this.kx = Math.max(this.kx, q.v); else this.ky = Math.max(this.ky, q.v); this.queue.splice(i, 1); } else i++; }
    const b = this.pos(a); this.beat.set(this.kx, this.ky, (((b / 4) % 1) + 1) % 1, ((b % 1) + 1) % 1); this.kx *= Math.exp(-dt / 0.13); this.ky *= Math.exp(-dt / 0.10); if (this.muted) this.kx = this.ky = 0; const n = Math.floor(b); if (n !== this.beatNo) { this.beatNo = n; if (!this.quiet) this.ctx.events.emit('beat', { bar: Math.floor(n / 4), beat: ((n % 4) + 4) % 4 }); }
  }
  get quiet() { return this.muted || this.scene === 'intro.dark' || this.scene === 'intro.breath' || this.scene === 'end.silence'; }
  setLag(s: number) { this.lag = Math.max(0, Math.min(0.25, s || 0)); }

  // ------------------------------------------------------------------ the rider plays along
  private slot(t: number, div: number, keep = 3) { const g = Math.ceil(this.pos(t + 0.006) * div - 1e-3); for (let i = 0; i < keep; i++) { const u = this.slots.get(g + i) ?? 0; if (u < 1) { this.slots.set(g + i, u + 1); if (this.slots.size > 64) for (const k of this.slots.keys()) { if (k < g - 32) this.slots.delete(k); } return this.at((g + i) / div); } } return -1; }
  sing(pos: THREE.Vector3 | null, gain = 1, rate = 1) {
    if (!this.p || !this.m) return; const now = this.now(), own = Math.abs(rate - 1) < 1e-6; const div = this.realm === 'dunes' ? 6 : 8; const t = this.at(Math.ceil(this.pos(now + 0.004) * div) / div); const b = this.pos(t); const quick = now - this.lastPulse < 0.75; this.pulseN = own && quick ? this.pulseN + 1 : 0; if (own) this.lastPulse = now;
    let mm = themeAt(b, this.major); if (this.pulseN) { const up = [0, 2, 3, 5, 4, 6, 5, 7][this.pulseN % 8]; let l = 0; while (ladder(b, l, this.major) < mm - 0.5 && l < 8) l++; mm = ladder(b, l + (up >> 1), this.major); } if (!own) { let l = 0; while (ladder(b, l, this.major) < 57 + rate * 14 && l < 8) l++; mm = ladder(b, l, this.major); }
    // one throat, one tone. It begins at once and softly, stands in time with the bar for as long as matter stands in the wave (2.5 s), and the room keeps the rest
    while (mm > 82) mm -= 12; while (mm < 60) mm += 12; const far = pos && this.ctx.camera && pos.distanceTo(this.ctx.camera.position) > 18; const v = THROAT[this.realm] ?? 'v_deep', out = this.over!, soft = own ? 1 / (1 + 0.22 * Math.min(4, this.pulseN)) : 0.55; const o: Shot = { gain: 0.42 * gain * soft, send: 0.62, echo: own ? 0.16 : 0.1, pos: far ? pos : null, far: 30, stand: [this.realm === 'dunes' ? 3 / BEAT : 4 / BEAT, 2.5], must: own };
    if (!this.p.note(v, mm, t, out, o, this.pulseN & 1)) for (const [inst, g] of PULSE_TIMBRE[this.realm] ?? PULSE_TIMBRE.deep) if (inst !== 'drop' && inst !== 'tek') this.p.note(inst, mm, t, out, { ...o, gain: g * gain * 0.5 });
    if (own && !this.pulseN) this.p.note('glass', mm + 12 > 86 ? mm : mm + 12, t + BEAT / 2, out, { gain: 0.045 * gain, send: 0.9, attack: 0.5 });
  }
  spark(note: number, pos: THREE.Vector3 | null) {
    if (!this.p) return; const t = this.slot(this.now(), 8); if (t < 0) return; const b = this.pos(t), k = SPARK_TIMBRE[this.realm] ?? 'mallet', d = Math.max(0, note - 1); const put = (m: number, g: number) => { if (k === 'bell2') { this.p!.note('mallet', m, t, this.over!, { gain: g * 0.6, send: 0.5, echo: 0.2 }); this.p!.note('stab', m, t, this.over!, { gain: g * 0.22, send: 0.4 }); } else if (k === 'glassy') this.p!.note('mallet', m, t, this.over!, { gain: g * 0.75, send: 0.6, echo: 0.3 }); else this.p!.note(k, m, t, this.over!, { gain: g * 0.75, send: 0.35, echo: 0.2 }, d & 1); }; void pos;
    // the chain is a tune (score.ts, MELODY), bent to the bar it falls into; a second time round an octave joins above, a third time one below
    const k0 = MELODY[d % MELODY.length], round = Math.floor(d / MELODY.length), line = d % 8 === 7 ? 1.25 : 1; this.tune = k0; put(degree(k0, b, this.major, 62), (0.40 + 0.006 * Math.min(d, 24)) * line); if (round > 0 || d % 8 === 7) put(degree(k0, b, this.major, 62) + 12, 0.15); if (round > 1) put(degree(k0, b, this.major, 62) - 12, 0.16);
  }
  private tune = 0;
  /** a finished path closes like a sentence: a run, and the note it was looking for */
  cadence() {
    if (!this.p) return; const now = this.now(), land = this.at(Math.ceil(this.pos(now + 0.5) * 2) / 2), o = this.over!, k = this.tune, end = k >= 7 ? 10 : 5; // home is the D that lies nearest to where the tune was left
    const way = [end + 2, end + 1, end - 1, end + 1]; way.forEach((n, i) => { const t = land - ((way.length - i) * BEAT) / 4; if (t > now) this.p!.note('kora', degree(n, this.pos(t), this.major, 62), t, o, { gain: 0.34 + 0.03 * i, send: 0.4, echo: 0.15, pan: 0.3 - i * 0.2 }); });
    const b = this.pos(land + 0.01), home = 62 + (end / 5) * 12; for (const [i, g] of [[1, 0.42], [3, 0.36], [4, 0.30]] as const) this.p.note('piano', ladder(b, i, this.major), land + 0.012 * i, o, { gain: g, send: 0.5 }); this.p.note('piano', home, land + 0.05, o, { gain: 0.46, send: 0.6 }); this.p.note('mallet', home, land, o, { gain: 0.34, send: 0.6, echo: 0.3 }); this.p.note('glass', home, land, o, { gain: 0.26, send: 0.7 }); this.p.note('glass', 69, land + BEAT / 2, o, { gain: 0.12, send: 0.8, attack: 0.3 }); this.p.shot('drums', 'dum0', land, o, { gain: 0.5, send: 0.4 }); this.tune = 0;
  }

  /** a trick that lands gets an answer: two notes, the second one higher */
  flourish() { if (!this.p || this.quiet) return; const t = this.at(Math.ceil(this.pos(this.now() + 0.02) * 4) / 4), i = PULSE_TIMBRE[this.realm]?.[0][0] ?? 'mallet', o = this.over!; this.p.note(i, ladder(this.pos(t + 0.01), 5, this.major), t, o, { gain: 0.3, send: 0.5, echo: 0.3 }); this.p.note(i, ladder(this.pos(t + 0.01), 7, this.major), t + BEAT / 2, o, { gain: 0.34, send: 0.6, echo: 0.4 }); }
  /** a door is close: fetch what is behind it */
  near_(id: RealmId) { for (const f of (STEMS_FOR[id] ?? []).slice(0, 3)) void this.bank.prefetch(f); void this.bank.prefetch('hit_' + id); void this.bank.prefetch('r_gasp'); void this.bank.prefetch('cloud1'); void this.bank.prefetch('cloud2'); void this.bank.prefetch('amb_' + id); }

  // ------------------------------------------------------------------ phrases
  /** a phrase of the film or a great event: whole, past the glue, held by nothing but the limiter. `ends`: it must be over at that moment */
  private reel(name: string, t: number, gain: number, o: { ends?: number; attack?: number; skip?: number } = {}): boolean {
    if (!this.p || !this.m || this.solo) return false; const now = this.now(), c: Clip | null = this.bank.reel(name); if (!c) { if (MAN.reels[name]) { this.pend.push({ name, t, gain, o }); void this.bank.load(this.ac!, name); } return false; }
    let skip = o.skip ?? 0; if (o.ends !== undefined) t = o.ends - c.dur; if (t < now - 0.004) { skip += now - t; t = now; } if (skip > c.dur - 0.05) return false; const h = this.p.clip({ buf: c.buf, at: c.at + skip, dur: c.dur - skip }, t, this.m.film, { gain, attack: o.attack ?? (skip > 0.03 ? 0.14 : 0), must: true }); if (!h) return false; this.R.get(name)?.h.stop(now, 0.03); this.R.set(name, { h, t0: t - skip, gain, dur: c.dur }); return true;
  }
  /** the phrase, or what stands in for it while it is still on its way */
  private or(name: string, t: number, gain: number, f: () => void, o?: { ends?: number }) { if (this.reel(name, t, gain, o)) return; this.pend = this.pend.filter(e => e.name !== name); f(); }
  /** a phrase that had not arrived when it was wanted joins in where it would be by now; after six seconds nobody misses it */
  private late(now: number) { const q = this.pend; this.pend = []; for (const e of q) { if (now > e.t + 6) continue; if (this.bank.reel(e.name)) this.reel(e.name, e.t, e.gain, e.o); else this.pend.push(e); } }
  private cut(now: number, tau = 0.05, keep: string[] = []) { for (const [k, q] of this.R) if (!keep.includes(k)) { q.h.stop(now, tau); this.R.delete(k); } this.pend = this.pend.filter(e => keep.includes(e.name)); this.held = []; }
  /** the menu: music behind a door. The groove goes on; a phrase that belongs to a picture waits with the picture */
  pause(on: boolean) {
    if (on === this.paused) return; this.paused = on; const now = this.now(); this.m?.door(on, now); if (on) { for (const [k, q] of this.R) if (now < q.t0 + q.dur - 0.25) { this.held.push({ name: k, at: now - q.t0, gain: q.gain }); q.h.stop(now + 0.01, 0.14); this.R.delete(k); } }
    else { const w = this.held; this.held = []; for (const q of w) this.reel(q.name, now + 0.04 + Math.max(0, -q.at - 0.04), q.gain, { skip: Math.max(0, q.at + 0.04), attack: 0.3 }); }
  }

  // ------------------------------------------------------------------ cues
  claimed(name: string) { return (this.claims.get(name) ?? -1) > this.now(); }
  private open_(now: number) { this.lone = 0; this.glow = 0; if (!this.muted) return; this.muted = false; if (this.m) for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.003); } }
  /** everything stops: sources, tails, light */
  private shut(name: string, now: number, tau: number) { this.go(name); this.muted = true; this.shutNow = false; this.glow = 0; this.cut(now + 0.06, 0.02); if (this.m) { for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(0, now, tau); } this.m.flush(now + 0.12); } this.queue = []; this.bass?.hush(now); for (const s of this.stems) s.stop(now + 0.1); }
  private static ALIAS: Record<string, string> = { 'intro.silence': 'intro.eye', drop: 'intro.drop', 'epilogue.silence': 'end.silence', 'epilogue.lake': 'end.lake', 'epilogue.you': 'end.you', 'epilogue.dawn': 'end.dawn' };
  cue(name: string, o: any = {}) {
    const now = this.now(), p = this.p, ov = this.over!; name = Conductor.ALIAS[name] ?? name; if (name === 'awaken') name = +o?.drop > 0 ? 'awaken.pre' : 'awaken.hit';
    const S = (n: string, t: number, gain: number, x: Shot = {}) => p?.shot('sfx', n, t, ov, { gain, send: 0.25, ...x }); const own = (...n: string[]) => n.forEach(k => this.claims.set(k, now + 0.35)); /** a sound that must END at t: enter late rather than arrive late */ const into = (n: string, t: number, gain: number, x: Shot = {}) => { const c = p?.bank.clip('sfx', n); if (!c) return; const skip = Math.max(0, c.dur - (t - now) + 0.01); if (skip < c.dur - 0.1) p!.clip({ buf: c.buf, at: c.at + skip, dur: c.dur - skip }, t - c.dur + skip, ov, { gain, send: 0.25, attack: skip > 0 ? 0.25 : 0, ...x }); };
    switch (name) {
      case 'pause': this.pause(!!o?.on); break;
      // ---- the opening: every cue is a phrase
      case 'intro.dark': this.open_(now); this.cut(now); this.film0 = now - 0.05; this.setMode(false); this.phase(0, now + 0.1); this.go(name); break;
      case 'intro.lake': this.open_(now); this.go(name); break;
      case 'intro.stars': this.open_(now); this.phase(0, now + 0.05); this.go(name); own('shimmer', 'choirSwell'); this.reel('r_stars', now, 0.84); break;
      case 'intro.moving': this.open_(now); this.phase(0, now + 0.08); this.go(name); this.reel('r_moving', now, 0.46); break;
      case 'intro.ripple': this.open_(now); this.cut(now, 0.05); this.go(name); own('ripple'); this.or('r_tear', now, 0.62, () => S('ripple', now, 0.5, { send: 0.9 })); break;
      case 'intro.plunge': this.open_(now); this.phase(0, now + 0.02); this.go(name); own('plunge', 'riser', 'whoosh'); this.reel('r_turn', now, 0.95); break;
      case 'intro.eye': this.shut(name, now, 0.006); break;
      case 'intro.light': if (this.scene !== 'intro.eye') break; this.open_(now); this.go(name); break;
      case 'intro.breath': { if (this.scene !== 'intro.eye' && this.scene !== 'intro.light') break; const N = +o?.seconds || 2.6; this.open_(now); this.go(name, { seconds: N }); this.reel('r_breath', now, 0.86, { ends: now + N }); break; }
      case 'intro.drop': { this.open_(now); this.cut(now, 0.02); this.setMode(false); this.phase(0, now + 0.012, 1e9); this.go(name); this.torn = 0; own('title', 'subdrop', 'surge'); this.or('r_drop', now, 1.2, () => { S('title', now, 0.95, { send: 0.35 }); S('subdrop', now, 0.55); }); this.queue.push({ t: now + 0.012, k: 0, v: 1 }); this.boost = 0.4; break; }
      case 'intro.tear': if (this.scene === 'intro.drop') this.phase(0, now + 0.012); this.torn = Math.max(0.01, this.sceneT); own('impact', 'whoosh'); this.or('r_burst', now, 0.72, () => { S('impact', now, 0.6); S('surge', now, 0.5); }); this.queue.push({ t: now + 0.012, k: 0, v: 1 }); this.boost = 0.9; break;
      // ---- the awakenings: breath, one event that fits the picture, then the song as a present
      case 'awaken.pre': { const N = clamp(+o?.drop || 5, 1.6, 30), id = songOf(o?.id) ?? songOf(this.realm); this.open_(now); this.cut(now); this.go(name, { drop: N, id }); own('riser', 'bell', 'impact', 'subdrop'); this.bass?.hush(now); this.or('r_gasp', now, 0.55, () => into('inhale', now + 1.2, 0.4)); for (let t = 2.0, i = 0; t < N - 0.6; t += i++ ? 2 * BEAT : 2.2 * BEAT) p?.shot('sfx', 'heart', now + t, ov, { gain: 0.14 + 0.16 * (t / N), send: 0.3 }); into('inhale', now + N - VACUUM, 0.30, { send: 0.3 }); break; }
      case 'awaken.hit': { const id = songOf(o?.id) ?? this.sceneO.id ?? songOf(this.realm); this.open_(now); this.setMode(true); this.boost = 1; this.phase(-4, now + 0.012, 0); this.go(name); own('awaken'); this.or('hit_' + id, now, 1.0, () => { S('awaken', now, 0.95, { send: 0.3 }); S('subdrop', now, 0.5); }); this.queue.push({ t: now + 0.012, k: 0, v: 1 }); break; }
      case 'awaken.after': if (this.scene === 'awaken.hit') this.go(''); break;
      case 'petal': { const q = songOf(o?.id) ?? this.petal; this.petal = null; if (!q || !p) break; const land = this.at(Math.ceil(this.pos(now + 0.08) * 2) / 2), g = this.ctx.realm?.gates?.find(x => x.to === q)?.position ?? null, inst = PULSE_TIMBRE[q][0][0]; THEME.slice(SONG_AT[q] / 16 * 5, SONG_AT[q] / 16 * 5 + 3).forEach(([, , m], i) => { const mm = this.major ? maj(m) : m; p.note(inst, mm, land + i * BEAT, ov, { gain: 0.62, send: 0.8, echo: 0.35, pos: g, far: 260 }); p.note('bell', mm - 12, land + i * BEAT, ov, { gain: 0.26, send: 0.8 }); }); /* the ring answers, far away: one petal more, and it rings a little longer every time */ this.or('hit_deep', land, 0.16 + 0.07 * this.awakened.size, () => S('choirSwell', land + BEAT * 1.4, 0.20, { send: 0.9 })); break; }
      // all four songs: she speaks first ("It remembers you"), and the ring answers. Then the four stand together
      case 'eye.open': { const w = 3.85; this.open_(now); this.petal = null; this.bloom = 1; this.setMode(true); this.boost = 1; this.phase(-4, now + w + 0.012, 0); this.go('deep.open', { strike: w }); this.reel('r_gasp', now, 0.4); into('inhale', now + w - VACUUM, 0.26, { send: 0.3 }); this.or('hit_deep', now + w, 1.05, () => { S('subdrop', now + w, 0.45); S('bell', now + w, 0.4, { send: 0.8 }); }); this.queue.push({ t: now + w, k: 0, v: 1 }); break; }
      case 'eye.enter': this.open_(now); this.setMode(false); this.phase(0, now + 0.05); this.go(name); S('subdrop', now, 0.35); break;
      case 'eye.build': { this.open_(now); const N = clamp(+o?.seconds || +o || 20, 4, 60); this.setMode(false); this.phase((((CYCLE - N / BEAT) % CYCLE) + CYCLE) % CYCLE, now + 0.02); this.go(name, { seconds: N }); into('inhale', now + N, 0.5); into('riser', now + N, 0.36); break; }
      case 'eye.drop': this.open_(now); this.setMode(true); this.boost = 1; this.phase(0, now + 0.012); this.go(name); own('title', 'awaken', 'subdrop', 'impact'); this.reel('hit_deep', now, 0.95); S('title', now, 0.5, { send: 0.3 }); S('subdrop', now, 0.4); S('shimmer', now + 0.1, 0.3, { send: 0.9, echo: 0.4 }); break;
      case 'eye.silence': this.shut(name, now, 0.022); this.lone = now + 3.1; break;
      case 'end.silence': { const l = this.lone; if (this.scene !== 'eye.silence') { this.shut(name, now, 0.05); this.lone = now + 1.5; } else if (l) this.lone = Math.min(l, now + 1.5); else this.lone = 0; this.setMode(true); break; }
      case 'end.lake': if (this.lone) { this.lone = Math.min(this.lone, now + 0.02); this.afterglow(); } this.open_(now); this.setMode(true); this.phase(0, now + 0.3); this.go(name); break;
      case 'end.you': this.open_(now); this.setMode(true); this.phase(0, now + 0.03); this.go(name); break;
      case 'end.dawn': this.open_(now); this.setMode(true); this.phase(44, now + 0.02); this.go(name); this.torn = 0; this.boost = 0; break;
      case 'end.title': { const t = Math.abs(this.at(64) - now) < 0.25 ? Math.max(now, this.at(64)) : now; if (t === now) this.phase(64, now); this.torn = Math.max(0.01, this.sceneT); own('title'); this.or('hit_deep', t, 0.78, () => S('title', t, 0.5, { send: 0.5 })); this.queue.push({ t, k: 0, v: 1 }); /* the last sound: the note that has been there since the star moves up by one step */ this.reel('r_last', t + 5.4, 1.15); break; }
      case 'travel.in': this.open_(now); if (this.scene) this.go(''); this.travel = { from: o?.from ?? this.realm, to: o?.to ?? null, at: now, out: 0 }; if (this.ac) for (const f of ['cloud1', 'cloud2', ...(o?.to ? ['amb_' + o.to, ...(STEMS_FOR[o.to] ?? []).slice(0, 2)] : [])]) this.bank.load(this.ac, f); S('whoosh', now, 0.3, { rate: 0.55, send: 0.6 }); break;
      case 'travel.out': {
        if (!this.travel) this.travel = { from: o?.from, to: o?.to, at: now - 4, out: 0 }; const t = this.at(Math.ceil(this.pos(now + 0.3) * 2) / 2), to = songOf(o?.to), M = (!!to && this.awakened.has(to)) || this.awakened.size >= 4; this.travel.out = t; into('inhale', t, 0.42, { attack: 0.1 }); S('impact', t, 0.4, { send: 0.7 }); S('subdrop', t, 0.26);
        const inst = to ? PULSE_TIMBRE[to][0][0] : 'mallet'; for (const [i, g] of [[0, 0.5], [2, 0.4], [3, 0.4], [5, 0.36], [6, 0.3]] as const) { const mm = ladder(0, i, M); p?.note('piano', mm, t + i * 0.012, ov, { gain: g, send: 0.6 }); p?.note(inst, mm, t, ov, { gain: g * 0.8, send: 0.5 }); } this.major = M; this.phase(0, t); break; }
      default: return false; }
    return true;
  }
  private lone = 0; private last_: SongId | null = null;
  /** after the silence: one touch, and the one note is there again */
  afterglow() {
    if (!this.lone || !this.p || !this.m) return; const now = this.now(); if (now < this.lone - 0.3) return; const t = Math.max(now + 0.03, this.lone); this.lone = 0; this.muted = false; if (this.scene === 'eye.silence') this.go('end.silence'); for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.004); } /* what is left is the note everything came from */ this.glow = t; this.p.note('piano', 69, t, this.over!, { gain: 0.42, send: 0.8 });
  }
  awaken(id: SongId) { if (!this.awakened.has(id) || !this.last_) this.petal = id; this.last_ = id; this.awakened.add(id); this.want(); }
  load(files: string[]) { return Promise.all(files.map(f => this.bank.load(this.ac!, f))); }
}
