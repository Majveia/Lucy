import * as THREE from 'three';
import { leadAt, T as EYE, wovenAt } from '../realms/eye/time';
import { SONGS, type Ctx, type RealmId, type SongId } from '../core/types';
import { clamp, lerp, smooth } from '../core/math';
import { MAN, type Bank, type Clip } from './bank';
import { dB, glide, type Mixer } from './mixer';
import { Bass, Loop, Player2, Shepard, Stem, type Shot } from './voices';
import { BASS, BEAT, CYCLE, degree, fragment, FRAME, HATS, KEBERO, KICK4, KICKB, KICKS, KORA, ladder, lesson, maj, place, PULSE_TIMBRE, RIFF, ROLL, root, songOf, SPARK_TIMBRE, THEME, themeAt, THROAT } from './score';

type G5 = SongId | 'core' | 'beat';
/** every musical layer: group, reverb send, optional filter. Stems and sequenced instruments look the same from here */
const LAYERS: Record<string, { g: G5; send: number; f?: boolean; echo?: number }> = {
  organ: { g: 'nave', send: 0.55, f: true }, choir: { g: 'nave', send: 0.75, f: true }, nave: { g: 'nave', send: 0.5, f: true }, tutti: { g: 'core', send: 0.42, f: true }, riff: { g: 'nave', send: 0.42, f: true }, dub: { g: 'nave', send: 0.4, f: true, echo: 0.55 }, bells: { g: 'nave', send: 0.6 },
  cello: { g: 'sea', send: 0.5, f: true }, sea: { g: 'sea', send: 0.5, f: true }, whales: { g: 'sea', send: 0.95 }, glass: { g: 'sea', send: 0.6, echo: 0.2 }, roll: { g: 'sea', send: 0.5, f: true, echo: 0.12 },
  kora: { g: 'garden', send: 0.24, f: true, echo: 0.16 }, krar: { g: 'garden', send: 0.24, echo: 0.1 }, flute: { g: 'garden', send: 0.42 }, garden: { g: 'garden', send: 0.36 }, mallet: { g: 'garden', send: 0.4, echo: 0.35 },
  masenqo: { g: 'dunes', send: 0.4 }, dunes: { g: 'dunes', send: 0.3 }, keb: { g: 'dunes', send: 0.16, f: true }, frame: { g: 'dunes', send: 0.3 }, hey: { g: 'dunes', send: 0.5, echo: 0.2 },
  /* the four doors of the Deep: each sings its own notes of the one phrase, in its own place */ h_nave: { g: 'nave', send: 0.5 }, h_sea: { g: 'sea', send: 0.5 }, h_garden: { g: 'garden', send: 0.45 }, h_dunes: { g: 'dunes', send: 0.42 },
  piano: { g: 'core', send: 0.7, echo: 0.12 }, line: { g: 'core', send: 0.5, echo: 0.3 }, held: { g: 'core', send: 0.6 },
  kick: { g: 'beat', send: 0.02, f: true }, clap: { g: 'beat', send: 0.22 }, hat: { g: 'beat', send: 0.05 }, shake: { g: 'beat', send: 0.08 }, perc: { g: 'beat', send: 0.4, echo: 0.25 },
};
interface Layer { g: GainNode; f: BiquadFilterNode | null }
interface Group { in: GainNode; dry: GainNode; pan: PannerNode | null; pos: GainNode | null; send: GainNode }
type Beat = { t: number; k: 0 | 1; v: number };
const DOORS: Record<SongId, string> = { nave: 'h_nave', sea: 'h_sea', garden: 'h_garden', dunes: 'h_dunes' }, FOUR = Object.values(DOORS);
const STEMS_FOR: Record<string, string[]> = { nave: ['organ_min', 'choir_min', 'nave', 'organ_maj'], sea: ['sea_min', 'sea'], garden: ['garden_min', 'garden'], dunes: ['dunes_min', 'dunes'], eye: ['organ_min', 'choir_min', ...FOUR, 'sea_min', 'garden_min', 'r_gather', 'hit_deep', 'tutti'], night: ['choir_min', 'organ_min'], deep: [] };
const FINALE = ['r_small', 'r_him', 'r_you', 'tutti', 'r_last', 'hit_deep'];
/** the second voice of every root; F sharp, E and A do not take their fifth, it is not in the mode */ const FIFTH: Record<number, number> = { 38: 33, 29: 36, 33: 38, 31: 38, 36: 31, 30: 33, 28: 33, 35: 30 };
/** how long the world is without any air before the strike */ const VACUUM = 0.32;
/** s after `intro.tear`: the light leaves her hand and the ground lets go (tools/audio/film.py, r_burst) */ const GO = 1.33;
const OPENING = ['r_stars', 'r_moving', 'r_tear', 'r_turn', 'r_breath', 'r_drop', 'r_burst'];
/** one breath of the star, of hers, and of the note */ const BREATH = 3.4;
/** the seventh note ends here, and here the phrase begins again: eight beats in which the eighth is missing */ const PHRASE = 32, HOLE = 24;
/** every world draws its breath differently (s), and its song comes in after its own time (beats) */ const TAKE: Record<string, [number, number]> = { nave: [1.9, 8], sea: [2.9, 6], garden: [1.1, 4], dunes: [0.35, 3] };
/** dB: asleep, near the heart, awake. Near the heart about -20 LUFS, awake about -16 */ const HOUSE: Record<string, [number, number, number]> = { nave: [-1.2, -5.2, -2.3], sea: [-3.0, -5.3, -2.8], garden: [2.2, -2.3, -1.6], dunes: [-0.6, -3.3, -1.1] }; /** the Deep with none, one, two, three, four songs */ const HUB_DB = [5.2, 2.6, 0.7, -1.0, -1.5];

export class Conductor {
  // ---- transport: identical with or without sound, so that light never waits for a gesture
  ac: BaseAudioContext | null = null; m: Mixer | null = null; p: Player2 | null = null; private vt = 0; private t0 = 0; private last = -1; private lag = 0;
  realm: RealmId = 'night'; private major = false; awakened = new Set<SongId>(); scene = ''; private sceneT = 0; private sceneO: any = {};
  private L: Record<string, Layer> = {}; private groups: Partial<Record<G5, Group>> = {}; private stems: Stem[] = []; private loops: Record<string, Loop> = {}; bass: Bass | null = null; shep: Shepard | null = null; over: GainNode | null = null;
  T: Record<string, number> = {}; F: Record<string, number> = {}; private queue: Beat[] = []; private kx = 0; private ky = 0; private beatNo = -1; readonly beat = new THREE.Vector4(); private bassPat = 'pedal'; private bassLv = 0; private kickPat: [number, number][] = KICKS;
  private flow = 0; private speed = 0; private air = 0; /** how silent the silent bar of the Deep is, 0..1 */ private hole = 0; private holeAt = -9; private sungAt = -9; private near = 0; private prog = 0; private boost = 0; private I = 0; private sparks = 0; private sparkTotal = 1; private spawnD = 1; private slots = new Map<number, number>(); private travel: { from: any; to: any; at: number; out: number } | null = null; private seed = 7; private lastPulse = -9; private pulseN = 0; private aw = 0; private snap: { b: number; t: number } | null = null; private H = 0.17; private bloom = 1; private petal: SongId | null = null; private torn = 0; private claims = new Map<string, number>(); private hold = 0; muted = false; onBeat: ((n: number, t: number) => void) | null = null; /** measuring only */ solo: Set<string> | null = null;
  /** phrases that are sounding, asked for before they had arrived, or waiting behind the door */ private R = new Map<string, { h: { stop: (at: number, tau?: number) => void; end: number }; t0: number; gain: number; dur: number }>(); private pend: { name: string; t: number; gain: number; o: { ends?: number; attack?: number } }[] = []; private held: { name: string; at: number; gain: number }[] = []; paused = false; /** nothing is played before this beat */ private rest = -1e9; /** the air is gone: do not glide */ private gone = false; private shutNow = false; private film0 = 0; private glow = 0;
  constructor(private ctx: Ctx, readonly bank: Bank) { for (const k in LAYERS) { this.T[k] = 0; this.F[k] = 20000; } ctx.events.on('spark', () => this.sparks++); }

  now() { return this.ac ? this.ac.currentTime : this.vt; }
  pos(t = this.now()) { return (t - this.t0) / BEAT; }
  at = (b: number) => this.t0 + b * BEAT;
  /** the eighth note has been heard */ whole = false; /** she is speaking */ talk = false; /** up to this beat a new song is only melody and sub */ private bare = -1e9;
  /** put beat `b` of the cycle at time t: cinematics land on the one */
  phase(b: number, t: number, rest = -1e9) { this.rest = rest; this.bare = -1e9; this.snap = { b, t }; this.t0 = t - b * BEAT; this.last = Math.ceil(b * 12 - 1e-6) - 1; this.queue = this.queue.filter(q => q.t < t); for (const s of this.stems) s.stop(t, 0.03); this.bass?.hush(t); this.beatNo = Math.floor(b) - 1; }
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
    const S = (n: string, a: string | null, b: string | null) => this.stems.push(new Stem(n, this.p!, this.L[n].g, [a, b])); S('organ', 'organ_min', 'organ_maj'); S('choir', 'choir_min', null); S('nave', null, 'nave'); S('tutti', null, 'tutti'); S('cello', 'sea_min', null); S('sea', null, 'sea'); S('flute', 'garden_min', null); S('garden', null, 'garden'); S('masenqo', 'dunes_min', null); S('dunes', null, 'dunes'); for (const d of FOUR) S(d, d, null);
    const O = (n: string, to: AudioNode, rate = 1, send = 0) => (this.loops[n] = new Loop(n, m, this.bank, to, rate, send)); O('drone', m.pump, 1, 0.2); /* the one note, and the same bow an octave below and above */ for (const [n, rate, send] of [['one', 1, 0.22], ['one_', 0.5, 0.3], ['one^', 2, 0.5]] as const) { const l = (this.loops[n] = new Loop('one', m, this.bank, m.over, rate, send)); l.seek = () => ((this.now() - this.film0 - 6.15) * 1.85 * BREATH) / 6.2832; } O('cloud1', m.over, 1, 0.35); O('cloud2', m.over, 1, 0.35); for (const r of ['night', 'sea', 'garden', 'dunes', 'nave', 'deep', 'eye']) O('amb_' + r, m.amb); this.over = m.over; this.bass = new Bass(m, m.tone); this.shep = new Shepard(m, m.pump);
    m.space(this.realm, ac.currentTime); for (const f of ['one', 'amb_' + this.realm, 'sfx', 'drums', 'keys', 'drone', 'song', 'cloud1']) this.bank.load(ac, f); this.want();
  }
  /** which long files this place needs now; the rest is forgotten on small machines */
  private want() {
    const need = new Set<string>(STEMS_FOR[this.realm] ?? []); if (this.realm === 'night' && this.awakened.size >= 4) { need.clear(); FINALE.forEach(f => need.add(f)); } else if (this.realm === 'night') OPENING.forEach(f => need.add(f)); if (songOf(this.realm) && !this.awakened.has(this.realm as SongId)) { need.add('r_gasp'); need.add('hit_' + this.realm); } if (this.realm === 'deep' && this.awakened.size) { need.add('r_gasp'); need.add('hit_deep'); } if (this.realm === 'deep') { if (this.whole) need.add('tutti'); else for (const s of this.awakened) need.add(DOORS[s]); } if (!this.ac) { [...need].slice(0, 2).forEach(f => this.bank.prefetch(f)); return; }
    (async () => { for (const f of [...need].sort((a, b) => +(b in MAN.reels) - +(a in MAN.reels))) await this.bank.load(this.ac!, f); })(); if (songOf(this.realm)) for (const f of OPENING) this.bank.drop(f); if ((this.m?.level ?? 3) <= 2) setTimeout(() => { for (const f of [...this.bank.ready.keys()]) if (MAN.stems[f] && !need.has(f)) this.bank.drop(f); }, 9000);
  }
  setRealm(id: RealmId, fade = 1.6) {
    const now = this.now(), was = this.realm, r = this.ctx.realm; this.realm = id; this.sparks = 0; for (const q of this.ctx.story?.awakened ?? []) this.awakened.add(q); this.sparkTotal = Math.max(1, r?.paths?.reduce((a, q) => a + q.count, 0) ?? 1); this.spawnD = r?.heart ? r.spawn.position.distanceTo(r.heart.position) : 1; this.near = 0; this.I = 0; this.aw = r?.id === id ? clamp(r?.awaken ?? 0) : 0; const song = songOf(id); if (song && this.awakened.has(song)) this.aw = 1;
    if (id !== 'night' && this.him) { this.him.stop(now, 0.1); this.him = null; } if (this.scene.startsWith('awaken') || (this.scene.startsWith('eye') && id !== 'eye' && !this.muted) || (this.scene.startsWith('end') && id !== 'night') || (this.scene.startsWith('intro') && id !== 'night' && id !== 'deep') || (this.scene === 'deep.open' && id !== 'deep')) this.go(''); if (id === 'deep' && this.scene === 'intro.drop' && !this.torn && this.sceneT > 0.4) this.cue('intro.tear'); /* he skipped the last seconds of the film: the floor begins all the same */ if (id === 'deep' && this.petal) { this.bloom = 0; this.hold = 9; } else this.petal = null;
    this.setMode(song ? this.aw > 0.5 : id === 'deep' ? this.whole : false); place(id === 'deep' && this.whole ? 'full' : id, this.whole); this.m?.space(id, now, fade); if (this.ac) this.bank.load(this.ac, 'amb_' + id); this.want(); if (this.travel) this.travel = null; else if (was !== id && !this.scene) this.phase(0, now + 0.12);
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
      // a church: four chords of four bars and no beat at all. It learns to dance when the rose opens
      case 'nave': T.organ = lerp(0.50 + 0.14 * I, 0.34, a); F.organ = lerp(3000 + 8000 * I, 4000 + 14000 * open, a); T.glass = s * 0.10; T.choir = s * (0.34 + 0.56 * I); F.choir = 3200 + 9000 * I; T.nave = a * 1.0 * lead; F.nave = 5000 + 14000 * open; T.riff = a * (0.24 + 0.34 * open + (lead ? 0 : 0.2)); F.riff = 2600 + 9000 * open; T.dub = a * 0.42; F.dub = 900 + 3600 * open; T.bells = a * 0.5 + s * 0.20; T.kick = a * floor; this.kickPat = KICK4; T.clap = a * smooth(0.08, 0.3, f) * 0.5; T.hat = a * smooth(0.2, 0.6, f) * 0.20; T.shake = a * smooth(0.3, 0.7, f) * 0.14; this.bassPat = a > 0.5 ? 'nave' : 'drone'; this.bassLv = s * (0.10 + 0.07 * I) + a * 0.42 * floor; break;
      // six-eight, and never a kick: water has no heels
      case 'sea': T.cello = s * (0.52 + 0.46 * I); F.cello = 2600 + 7000 * I; T.sea = a * 1.0; F.sea = 6000 + 13000 * open; T.glass = 0.20 + 0.10 * a; T.roll = s * 0.12 * smooth(0.35, 0.9, I) + a * (0.26 + 0.30 * open) * (lead ? 1 : 1.25); F.roll = lerp(2200, 5000 + 9000 * open, a); T.whales = 0.5 * s + 0.34 * a; T.shake = a * smooth(0.3, 0.8, f) * 0.16; this.bassPat = 'sea'; this.bassLv = 0.15 + 0.27 * a; L('drone', 0.16 * s); break;
      // the pulse is a plucked string, and three notes that never fit the bar
      case 'garden': T.kora = lerp(0.34 + 0.30 * I, 0.70, a); F.kora = lerp(3000 + 7000 * I, 7000 + 12000 * open, a); T.krar = a * 0.30 * open; T.flute = s * (0.30 + 0.40 * I); T.garden = a * 0.66 * lead; T.mallet = a * (0.10 + 0.20 * open) + s * 0.05; T.perc = a * (0.20 + 0.16 * open) + s * 0.08 * I; T.kick = a * 0.50 * floor; F.kick = 420 + 1400 * open; this.kickPat = KICKB; T.shake = a * (0.06 + 0.14 * open); T.clap = a * smooth(0.45, 0.8, f) * 0.20; this.bassPat = a > 0.5 ? 'garden' : 'drone'; this.bassLv = 0.09 * s + 0.40 * a * floor; break;
      // hands on skin, twelve-eight, one drone
      case 'dunes': T.masenqo = s * (0.40 + 0.34 * I); T.dunes = a * 0.66 * lead; T.frame = s * (0.34 + 0.36 * I) + a * 0.46; T.keb = a * (0.72 + 0.25 * open) + s * smooth(0.45, 0.9, I) * 0.26; F.keb = lerp(900 + 3000 * I, 20000, a); T.hey = a * smooth(0.3, 0.6, f) * 0.34; T.shake = 0.10 + 0.12 * a * open; T.clap = a * smooth(0.1, 0.4, f) * 0.34; T.krar = a * 0.18 * open; this.bassPat = 'drone'; this.bassLv = s * 0.10 + a * 0.30 * floor; L('drone', 0.24 * s); break;
      // four doors, one phrase. Whoever is awake sings his notes at their place; where the eighth would be everything leans back, a little more with every song, and with four there is nothing at all
      case 'deep': {
        const n = this.awakened.size, W = (q: SongId) => (this.awakened.has(q) ? (q === this.last_ ? this.bloom : 1) : 0), at = (((this.pos() % PHRASE) + PHRASE) % PHRASE), hole = this.whole ? 0 : n / 4 * (at >= HOLE - 0.1 && at < PHRASE - 0.12 ? 1 : 0), k = n >= 4 ? 1 : 1 - hole; L('amb_deep', 0.55 * (1 - 0.8 * hole));
        if (this.whole) T.tutti = 0.62; else for (const q of SONGS) T[DOORS[q]] = (q === 'nave' ? 1.0 : q === 'sea' ? 1.05 : q === 'garden' ? 1.0 : 1.05) * W(q); F.tutti = 9000;
        L('drone', (0.38 - 0.05 * n) * (1 - hole)); T.piano = n ? 0 : 0.5; T.glass = (0.14 + 0.06 * W('sea')) * k; T.whales = (n ? W('sea') * 0.22 : 0.14) * k; T.mallet = n ? 0.06 * W('garden') * open * k : 0.16; T.kora = W('garden') * 0.30 * k; F.kora = 2600 + 9000 * open; T.frame = W('dunes') * 0.30 * k; T.keb = W('dunes') * (0.10 + 0.26 * open) * k; F.keb = 3000 + 9000 * open; T.shake = W('dunes') * 0.09 * open * k; T.bells = n ? W('nave') * 0.22 : 0.16; T.kick = (W('nave') * (0.30 + 0.34 * open) + (n >= 3 ? 0.16 : 0)) * k; F.kick = 160 + 6000 * open * (n / 4); this.kickPat = n >= 3 ? KICK4 : KICKS; T.clap = n >= 4 ? 0.26 * open * k : 0; this.bassPat = n >= 3 ? 'garden' : 'drone'; this.bassLv = (0.10 + 0.06 * n) * k; this.hole = hole; break; }
      case 'night': L('amb_night', 0.9); L('drone', 0.05); break;
      case 'eye': this.eye(open); break;
      default: L('drone', 0.4); T.piano = 0.3; }
    // the seventh note is in every room, and waits; nobody is meant to notice it
    const song = songOf(this.realm), wait = this.realm === 'deep' && !this.whole ? 1 - this.hole : 1; T.held = 0; if (this.realm !== 'eye') { L('one', wait * (this.realm === 'night' ? 0.14 : song ? lerp(0.20, 0.13, a) : 0.22)); L('one_', wait * (song ? lerp(0.13, 0.06, a) : this.realm === 'night' ? 0.05 : 0.15)); L('one^', wait * (song ? 0.035 : 0.045)); } if (this.realm !== 'deep' || this.scene) this.hole = 0;
    if (this.pos() < this.bare && a > 0.5) { const own = songOf(this.realm); for (const n in T) if (n !== own) T[n] = 0; this.bassPat = this.realm === 'sea' ? 'sea' : 'drone'; } if (this.scene) this.stage(a, open); if (this.travel) this.tunnel();
    if (this.strain || (this.m?.level ?? 3) <= 1) { for (const n of ['perc', 'krar', 'shake']) T[n] = 0; if (this.strain) T.mallet = T.bells = 0; if (this.strain > 1) T.hat = T.glass = T.dub = T.whales = 0; } // phones and drowning machines: the ornaments stay out
    if (this.air > 0.01 && T.kick > 0) { this.bassLv *= 1 - 0.75 * this.air; T.kick *= 1 - 0.6 * this.air; }
  }
  private eye(open: number) {
    const T = this.T, F = this.F, L = (n: string, v: number) => { const l = this.loops[n]; if (l) l.target = v; }; const t = this.sceneT; L('amb_eye', 0.8);
    if (this.scene === 'eye.build') {   // the phrase twice more (r_gather carries it), faster, up to the seventh note, and every time there is no eighth
      const N = this.sceneO.seconds, k = clamp(t / N), hold = t > N + 0.15; const gap = !hold && N - t < BEAT * 0.94; const v = gap ? 0 : 1; const x = k * k; T.kora = v * (0.16 + 0.16 * k); F.kora = 1500 + 12000 * x; T.keb = v * 0.55 * smooth(0.15, 0.8, k); F.keb = 700 + 12000 * x; T.clap = v * 0.34 * smooth(0.45, 0.95, k); T.kick = v * 0.62 * smooth(0, 0.3, k) * (k > 0.86 ? 0.25 : 1); this.kickPat = KICK4; this.bassPat = 'drone'; this.bassLv = v * 0.30 * (1 - smooth(0.75, 0.95, k)); L('cloud1', v * 0.20 * smooth(0.55, 0.9, k)); L('cloud2', v * 0.28 * x); if (this.shep) { this.shep.target = v * 0.24 * smooth(0.02, 0.9, k); this.shep.rate = 0.25 + 1.1 * x; this.shep.bright = 500 + 7500 * x * k; } this.gone = gap; if (gap) L('amb_eye', 0); L('one', v * (0.10 + 0.12 * x)); L('one_', v * (0.08 + 0.12 * x)); L('one^', v * (0.03 + 0.10 * x));
    } else if (this.scene === 'eye.drop') {   // the whole melody, everybody, and the eighth note (6.4 s). Then the floor opens into the library: the same song, as light
      const e = 1 - smooth(8.3, 13.5, t), q = 1 - e, g = smooth(27, 43, t); T.tutti = lerp(1.45 * e + 0.50 * q, 0.62, g); F.tutti = lerp(20000 * e * e + 4200, 7000, g); T.riff = 0.14 * e; T.kora = 0.30 * e + 0.17 * q + 0.15 * g; F.kora = 2400 + 15000 * e + 5000 * g; T.mallet = 0.1 * e + 0.12 * q; T.glass = 0.16 * q; T.piano = 0; T.keb = 0.55 * e; T.frame = 0.05 * q; T.hey = 0; /* nobody shouts into the seventh note */ T.clap = 0.5 * e; T.hat = 0.22 * e; T.shake = 0.2 * e; T.kick = 1.05 * e; T.bells = 0.3 * e; this.kickPat = KICK4; this.bassPat = 'drop'; this.bassLv = 0.62 * e + 0.05 * q; L('cloud1', 0.06 * q + 0.22 * g); L('cloud2', 0.22 * g * g); L('drone', 0.06 * q); L('one', 0.10 * q + 0.24 * g); L('one_', 0.06 * q + 0.1 * g); L('one^', 0.03 * q + 0.10 * g); T.line = 0.5 * g; if (this.shep && g > 0.02) { this.shep.target = 0.16 * g * g; this.shep.rate = 0.2 + g; this.shep.bright = 600 + 5000 * g * g; }
    } else if (this.scene === 'eye.silence') L('amb_eye', 0);
    else { // the fall; then the four songs one after another, each where its people stand (the timetable of src/realms/eye/time.ts). Nobody stops singing when the next one begins: the fragments drift together until there are seven notes, and the hole behind them
      const fall = smooth(0, 8, t) * (1 - smooth(EYE.gone - 1.2, EYE.gone, t)), rose = smooth(EYE.rose, EYE.nave, t), b = (t - EYE.nave) / (4 * BEAT), on = smooth(-0.15, 0.25, b); L('one', 0.26); L('one_', 0.12 + 0.14 * fall + 0.06 * on); L('one^', 0.05 + 0.08 * rose); L('drone', 0.34 * fall + 0.20 * rose * (1 - on) + 0.14 * on); L('cloud1', 0.12 * fall); T.glass = 0.24 * rose; this.bassPat = 'pedal'; this.bassLv = 0.10 * fall;
      if (b > -0.3) {
        const [n, s, g, d] = leadAt(Math.max(0, b)), v = wovenAt(b), up = clamp(b / 30), at = (((this.pos() % PHRASE) + PHRASE) % PHRASE), k = at >= HOLE - 0.1 && at < PHRASE - 0.12 ? 1 - 0.75 * smooth(0, 24, b) : 1, past = (q: number) => smooth(q, q + 2, b) * (1 - v) * 0.5;
        T.h_nave = on * (0.95 * n + past(6) + 0.95 * v); T.h_sea = on * (1.0 * s + past(12) + 1.0 * v); T.h_garden = on * (1.0 * g + past(18) + 1.0 * v); T.h_dunes = on * (1.05 * Math.max(d, smooth(17, 19, b) * (1 - v)) + 1.05 * v);
        T.organ = on * k * (0.50 * n + 0.14 * s + 0.10 * g + 0.34 * v); F.organ = 1600 + 5200 * n + 6000 * v; T.choir = on * k * (0.52 * n + 0.12 * s + 0.10 * g + 0.40 * v); F.choir = 1800 + 5200 * n + 7000 * v; T.bells = on * (0.34 * n + 0.2 * v); T.kick = on * k * (0.56 * n + 0.52 * v); F.kick = 300 + 2400 * up + 9000 * v; this.kickPat = b < 2 ? KICKS : KICK4; T.cello = on * 0.62 * s; F.cello = 7500; T.whales = 0.6 * s; T.glass = k * (0.10 + 0.24 * s + 0.10 * v); T.roll = on * k * (0.34 * s + 0.10 * v); F.roll = 6000; T.kora = on * k * (0.56 * g + 0.34 * v); F.kora = 8500; T.flute = on * 0.55 * g; T.mallet = k * (0.16 * g + 0.12 * v); T.masenqo = 0; T.frame = on * k * (0.56 * d + 0.24 * v); T.keb = on * k * (0.62 * d + 0.34 * v); F.keb = 5200; T.shake = k * (0.14 * d + 0.10 * v); T.hat = k * 0.08 * v; this.bassPat = s > 0.5 ? 'pedal' : g > 0.5 || v > 0.3 ? 'garden' : 'drone'; this.bassLv = on * k * (0.20 + 0.12 * up); }
      void open; }
  }
  /** dB that bring every place to the same loudness, measured with tools/audio/check: asleep, near the heart, awake. In the hub the songs add up */
  private house() {
    const sc = this.scene; if (sc.startsWith('intro') || sc.startsWith('end') || this.realm === 'eye' || this.realm === 'night' || this.travel) return 0; const h = HOUSE[this.realm]; if (h) { const a = sc === 'awaken.hit' ? 1 : this.aw, k = smooth(0.1, 0.85, this.I); return lerp(lerp(h[0], h[1], k), h[2], a); }
    return this.realm === 'deep' && !this.whole ? HUB_DB[Math.min(4, this.awakened.size)] : 0;
  }
  /** cinematic scenes bend whatever the place is doing */
  private stage(a: number, open: number) {
    const T = this.T, F = this.F, t = this.sceneT, L = (n: string, v: number) => { const l = this.loops[n]; if (l) l.target = v; }; /** the waiting note stands 8 dB lower while she speaks */ const say = this.talk ? 0.4 : 1; const all = (k: number) => { for (const n in T) T[n] *= k; for (const n in this.loops) this.loops[n].target *= k; this.bassLv *= k; };
    switch (this.scene) {
      // ---- the opening. A phrase carries each cue (see tools/audio/film.py); here is only what lies under it: the note, and the night
      case 'intro.dark': all(0); L('one', 0.24 * smooth(0, 2.2, t) * say); L('one^', 0.02 * smooth(0, 3, t) * say); break;
      case 'intro.lake': all(0); L('one', 0.20 * say); L('one_', 0.08 * smooth(0, 4, t) * say); L('amb_night', 0.26 * smooth(0, 5, t)); break;
      // the melody is alone. Only when its seventh note has nearly died away a string takes it over, and holds it: that is the note that waits under the whole game
      case 'intro.stars': { const eye = smooth(8.6, 11.5, t); all(0); L('amb_night', 0.12 * (1 - eye)); L('one', 0.20 * smooth(6.6, 9.4, t) * say); L('one_', 0.05 * smooth(8, 11, t) * say); break; }
      case 'intro.moving': all(0); L('one', 0.12 * (1 - smooth(0, 1.2, t)) * say); break;
      case 'intro.ripple': all(0); L('one', 0.16 * smooth(0.5, 2.5, t) * say); L('one_', 0.10 * smooth(0, 3, t) * say); L('one^', 0.03 * say); break;
      case 'intro.plunge': { const k = smooth(0.3, 3.4, t); all(0); L('one', (0.10 + 0.22 * k) * say); L('one_', 0.07 + 0.2 * k); L('one^', 0.03 + 0.1 * k); break; }
      case 'intro.eye': all(0); break;
      case 'intro.light': all(0); L('one^', 0.045 * smooth(0, 1.6, t)); L('one', 0.030 * smooth(0.4, 2.4, t)); break;
      case 'intro.breath': { const N = this.sceneO.seconds, v = N - t > 0.30 ? 1 : 0; this.gone = !v; all(0); L('one', v * (0.03 + 0.2 * smooth(0.2, 1.7, t) * (1 - smooth(1.7, 2.3, t)))); L('one^', v * 0.045 * (1 - smooth(1.2, 2.2, t))); break; }
      case 'intro.drop': { // her name stands on the seven notes. Then the air goes out; the floor begins when the light leaves her hand
        const torn = this.torn > 0, u = torn ? t - this.torn - GO : -1, k = u > 0 ? smooth(0, 1.2, u) : 0, out = 1 - smooth(17, 29, u); const d = { ...T }; all(0); const air = torn && u < 0 ? 0.35 : 1; L('one', (torn ? 0.20 : 0.26) * air * say); L('one_', (torn ? 0.12 : 0.20) * air); L('one^', 0.05 * air); L('amb_deep', 0.5 * k); if (u < 0) break; L('drone', 0.34 * k); L('cloud1', 0.06 * k * out); for (const n in d) T[n] = d[n] * smooth(14, 29, u); T.choir = 0.40 * k * out; F.choir = 9000; T.organ = 0.16 * k * out; F.organ = 5200; T.kora = 0.34 * k * out; F.kora = 9000; T.shake = 0.16 * k * out; T.hat = 0.13 * smooth(1.5, 4.5, u) * out; T.clap = 0.34 * smooth(1, 4, u) * out; T.kick = 0.78 * out; F.kick = 18000; this.kickPat = KICK4; this.bassLv = Math.max(this.bassLv * (1 - out), 0.36 * k * (0.35 + 0.65 * out)); this.bassPat = out > 0.2 ? 'nave' : 'drone'; T.piano = 0.4 * (1 - out); T.bells = 0.4 * out; T.riff = 0.16 * smooth(3, 8, u) * out; T.perc = 0.16 * out; if (u > 30) this.go(''); break; }
      // ---- an awakening: the world draws breath (1.2 s), holds it, and there is only the note and a heart. Then one event. Then the song, whole
      case 'awaken.pre': { const N = this.sceneO.drop ?? 5, tk = Math.min(TAKE[this.sceneO.id ?? this.realm]?.[0] ?? 1.2, N * 0.5), take = smooth(0.05, tk - 0.1, t), x = clamp((t - tk) / Math.max(N - tk - VACUUM, 0.5)), late = t > N + 0.25, v = !late && N - t < VACUUM ? 0 : 1; this.gone = !v; const amb = this.loops['amb_' + this.realm]?.target ?? 0; all(v * (1 - take)); for (const n in F) F[n] = Math.min(F[n], 16000 * Math.pow(0.02, take)); const g = x * x * (3 - 2 * x); L('amb_' + this.realm, amb * v * (1 - 0.92 * take)); L('one', v * (0.09 + 0.33 * g * x)); L('one_', v * (0.04 + 0.38 * g * x)); L('one^', v * (0.02 + 0.16 * g * x)); this.bassLv = 0; break; }
      case 'awaken.hit': { const k = smooth(0.3, 1.2, t); for (const n in T) T[n] *= k; this.bassLv *= k; L('one', 0.16); L('one_', 0.10); if (t > 60) this.go(''); break; }
      case 'deep.open': { const S_ = this.sceneO.strike, take = smooth(0.05, 1.1, t), v = S_ - t < VACUUM && t < S_ ? 0 : 1, k = smooth(S_ + 0.5, S_ + 1.9, t); this.gone = !v; const x = smooth(1, S_, t); for (const n in T) T[n] *= t < S_ ? v * (1 - take) : k; for (const n of ['drone', 'cloud1', 'cloud2', 'amb_deep']) { const l = this.loops[n]; if (l) l.target *= t < S_ ? v * (1 - 0.85 * take) : k; } this.bassLv *= t < S_ ? 0 : k; if (t < S_ + 2) { L('one', v * (t < S_ ? 0.12 + 0.24 * x : 0.26) * say); L('one_', v * (t < S_ ? 0.08 + 0.3 * x : 0.18)); L('one^', v * 0.06); } if (t > 50) this.go(''); break; }
      case 'end.silence': { const u = this.glow ? this.now() - this.glow : 0; all(0); L('one', 0.30 * smooth(0, 2.6, u)); L('one^', 0.05 * smooth(1, 4, u)); break; }
      // one voice has the melody, quite small (r_small); the string that held the seventh note for so long makes room for it
      case 'end.lake': { const sings = smooth(11.2, 12.4, t); all(0); L('amb_night', 0.34 * smooth(0, 4, t)); L('drone', 0.07 * smooth(4, 12, t) * (1 - 0.6 * sings)); L('one', (0.26 - 0.10 * smooth(0, 6, t)) * (1 - 0.8 * sings) * say); L('one_', 0.07 * smooth(4, 10, t) * (1 - sings)); L('one^', 0.03 * (1 - sings)); break; }
      // everything waits. The seventh note thins out over the lake; while he sings the eighth there is nothing else at all
      case 'end.sing': { const on = this.sceneO.on, first = !this.sceneO.n; all(0); L('amb_night', 0.34 * (on ? 0.5 : 1)); const a = on ? 0 : (0.045 + 0.17 * Math.exp(-t / 11)) * (first ? smooth(1.2, 4.2, t) : smooth(0.12, 1.0, t)); L('one', a); L('one^', a * 0.14); break; }
      // strings and choir have taken the eighth note out of his hand, and the words go with it (r_you)
      case 'end.you': all(0); L('amb_night', 0.17 + 0.13 * smooth(2, 6, t)); L('drone', 0.10 * smooth(4, 9, t)); L('one', 0.16 * smooth(4, 8, t) * say); L('one_', 0.10 * smooth(4, 8, t)); L('one^', 0.03); T.piano = 0.5; T.glass = 0.14 * smooth(4, 8, t); L('cloud1', 0.10 * smooth(3, 8, t)); break;
      case 'end.dawn': { const N = 20 * BEAT, k = smooth(0, N, t), e = this.torn > 0 ? smooth(0.4, 5.2, t - this.torn) : smooth(N + 3, N + 9, t); all(0); const v = 1 - e; T.tutti = (0.42 + 0.56 * k) * v; F.tutti = 2400 + 15000 * k * k * v; T.kora = 0.30 * k * v; F.kora = 2000 + 9000 * k; T.frame = 0.2 * k * v; T.kick = 0.42 * smooth(0.4, 1, k) * v; F.kick = 700; this.kickPat = KICKS; L('amb_night', (0.30 - 0.15 * k) * (1 - 0.55 * e)); { const u = this.torn > 0 ? t - this.torn : 0, left = 1 - smooth(4.0, 4.8, u); L('one', (0.16 + 0.10 * k) * left * say); L('one_', (0.10 + 0.10 * k) * (1 - smooth(1, 4, u))); L('one^', 0.04 * left); L('drone', 0.26 * v + 0.12 * e * (1 - smooth(2, 4.6, u))); if (u > 22) this.go('end.after'); } this.bassPat = 'four'; this.bassLv = 0.36 * k * v; break; }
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
    const back = this.hole > 0 || now - this.holeAt < 1.5; if (this.hole > 0) this.holeAt = now; for (const k in this.loops) this.loops[k].run(now, this.muted || this.gone ? 0.02 : this.scene === 'end.sing' && !k.startsWith('amb') ? (this.sceneO.on ? 0.07 : 0.25) : back && !k.startsWith('amb') ? (this.hole > 0 ? 0.30 : 0.05) : k.startsWith('cloud') || this.scene ? 0.35 : 1.0); /* even the room leans back while the eighth note is missing */ /* but whoever sings into that silence gets the whole room to himself */ const his = now - this.sungAt < 3.4; glide(m.hush.gain, his ? 1 : 1 - 0.94 * this.hole, now, his ? 0.03 : this.hole > 0 ? 0.5 : 0.03); this.shep?.run(now, dt); if (this.bass) { glide(this.bass.out.gain, this.bassLv, now, 0.05); glide(this.bass.lp.frequency, 130 + 420 * Math.max(this.flow, this.boost) + (this.scene === 'eye.drop' ? 500 : 0), now, 0.15); }
    for (const s of SONGS) { const g = this.groups[s]!; const gate = hub ? this.ctx.realm?.gates?.find(q => q.to === s) : null; if (gate && !g.pan) { g.pan = this.p!.panner(gate.position, 160); g.pan.rolloffFactor = 0.55; g.pos = this.ac.createGain(); g.pos.gain.value = 0; g.in.connect(g.pan).connect(g.pos).connect(m.pump); } if (gate && g.pan) Player2.place(g.pan, gate.position, now); glide(g.dry.gain, gate ? 0.26 : 1, now, 0.6); if (g.pos) glide(g.pos.gain, gate ? 1.5 : 0, now, 0.6); }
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
    if (n < this.rest * 12 - 0.5) return; if (this.realm === 'sea' && !this.travel) { this.tide(n, t); return; }
    /* the eighth note is missing: with four songs nobody plays in its place, and everybody is back on the one */ if (this.realm === 'deep' && !this.whole && !this.travel && this.awakened.size >= 4 && (!this.scene || this.scene === 'deep.open') && (((n % (PHRASE * 12)) + PHRASE * 12) % (PHRASE * 12)) >= HOLE * 12) { if (n % 12 === 0) this.onBeat?.(Math.floor(n / 12), t); return; }
    /* a new song: four bars of melody and sub before anybody touches a drum */ const bare = n < this.bare * 12;
    const c = ((n % 768) + 768) % 768, beat = c / 12, bar = Math.floor(c / 48), ib = c % 48, cy = Math.floor(n / 768), M = this.major, T = this.T; const s = ib % 3 === 0 ? ib / 3 : -1, q = ib % 4 === 0 ? ib / 4 : -1; const ts = s >= 0 && s % 2 ? t + 0.020 : t; const sc = this.scene, bld = sc === 'eye.build' ? clamp(this.sceneT / this.sceneO.seconds) : 0;
    // ---- floor
    if (!bare) {
    if (s >= 0) for (const [k, v] of this.kickPat) if (k === s) this.kickAt(ts, v, sc === 'eye.drop' || (sc === 'awaken.hit' && this.sceneT < 9)); if (s === 14 && bar % 8 === 7 && this.kickPat === KICK4 && T.kick > 0.5) this.kickAt(ts, 0.7);
    if (s === 4 || s === 12) { this.queue.push({ t, k: 1, v: 0.35 + 0.65 * Math.min(1, T.clap * 2) }); this.hit('drums', 'clap' + (n % 3), 'clap', t + 0.007 + this.j(3), 0.95); } if (s === 15 && bar % 4 === 3) this.hit('drums', 'clap1', 'clap', ts, 0.4); if (bar % 8 === 7 && s >= 12) this.hit('drums', 'clap' + (s % 3), 'clap', ts, 0.35 + 0.12 * (s - 12));
    if (s >= 0) { const h = HATS[s]; this.hit('drums', s % 4 === 2 && bar % 2 ? 'ohat' : 'hat' + (n & 1), 'hat', ts + this.j(2), h[1] * (0.85 + 0.3 * this.rnd()), { pan: 0.18 }); if (this.realm !== 'dunes') this.hit('drums', 'shake' + (s % 4), 'shake', ts + this.j(3), [0.8, 0.4, 0.62, 0.45][s % 4] * (0.8 + 0.4 * this.rnd()), { pan: -0.32 }); }
    if (q >= 0 && this.realm === 'dunes') this.hit('drums', 'shake' + (q % 4), 'shake', t + this.j(4), [0.8, 0.35, 0.6][q % 3], { pan: 0.35 }); if (s === 0 && bar % 4 === 0) this.hit('drums', 'sand', 'shake', t, 0.9, { pan: -0.2 });
    }
    // ---- bass
    if (this.bass && (c % 4 === 0 || c % 12 === 6) && this.bassLv > 0.01) for (const [b, len, w, v] of BASS[this.bassPat]) if (Math.abs(beat % 8 - b) < 0.02) { const r = this.bassPat === 'pedal' ? 38 : root(n / 12, M); this.bass.note(t + 0.004, w === 1 ? FIFTH[r] ?? r : w === 2 && r < 34 ? r + 12 : r, len * BEAT, v); }
    if (bare) { if (c % 12 === 0) { this.queue.push({ t, k: 0, v: beat % 4 === 0 ? 0.5 : 0.22 }); this.onBeat?.(Math.floor(n / 12), t); } return; }
    // ---- strings, wood, glass
    const bar2 = bar % 2, st2 = s + bar2 * 16;
    if (s >= 0 && T.kora > 0.01 && this.realm === 'garden') { // G D F, three sixteenths against four: a leaf that never falls the same way twice. The G is stopped at once, so that it never leans on the F sharp
      const k = Math.floor(n / 3), w = ((k % 3) + 3) % 3, on = M ? !(bar % 8 === 7 && s > 7) : this.I > 0.4 ? bar % 2 === 0 || s < 6 : bar % 4 === 0 ? s < 12 : bar % 4 === 2 && s < 5, hi = (Math.floor(k / 12) % 4 === 3 ? 12 : 0);
      if (on) this.n('kora', 'kora', (w === 0 ? 67 : w === 1 ? 62 : M ? 66 : 65) + (w === 0 ? hi : 0), ts + this.j(5), (w === 0 ? 0.62 : 0.34) * (0.85 + 0.25 * this.rnd()), { pan: w === 0 ? 0.25 : w === 1 ? -0.35 : 0.05, ...(w === 0 && M ? { dur: 0.13, release: 0.03 } : {}) }, (k >> 2) & 1);
      if (s === 0 || s === 8 || (s === 11 && bar % 2)) this.n('kora', 'kora', ladder(beat, s === 8 ? 1 : s === 11 ? 2 : 0, M), ts + this.j(5), s ? 0.55 : 0.85, { pan: -0.15 });
    } else if (s >= 0 && T.kora > 0.01) { const pat = KORA[(bar >> 2) % 3]; for (const [k, i, v] of pat) if (k === st2) this.n('kora', 'kora', ladder(beat, i, M), ts + this.j(5), v * (0.85 + 0.25 * this.rnd()), { pan: (i - 4) * 0.13 }, (n / 3) & 1); }
    if (T.krar > 0.01 && s >= 0 && (s === 3 || s === 6 || s === 11 || s === 14)) this.n('krar', 'krar', ladder(beat, 3 + ((s * 5 + bar) % 4), M), ts + this.j(4), 0.55, { pan: 0.4 });
    if (T.mallet > 0.01 && s >= 0 && s % 2 === 0 && this.rnd() < (this.major ? 0.5 : 0.16)) this.n('mallet', 'mallet', degree(5 + Math.floor(this.rnd() * 9), beat, M, 74), ts + this.j(8), 0.25 + 0.5 * this.rnd(), { pan: this.rnd() * 1.6 - 0.8 });
    if (T.glass > 0.01 && this.realm !== 'sea' && c % 48 === (bar % 2 ? 24 : 0) && (bar % 2 === 0 || this.rnd() < 0.7)) this.n('glass', 'glass', ladder(beat, 4 + [1, 3, 2, 4][(bar >> 1) % 4], M), t, 0.5, { pan: bar % 4 < 2 ? -0.5 : 0.5 });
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
    // ---- the Deep while everybody sleeps: only the look, far apart, and now and then somebody who wonders
    if (T.piano > 0.01) { const k = cy * 64 + beat, P = (p: number, g: number, bell = false) => { this.n('piano', 'piano', p, t, g); if (bell) this.n('glass', 'piano', p, t, g * 0.4); };
      if (sc === 'end.you') { for (const [b, p] of [[4.5, 62], [7.5, 66]] as const) if (k === b) P(p, 0.5); }
      else if (c % 6 === 0 && (!sc || sc === 'intro.drop')) { const b = beat % 32, from = cy % 2 && beat >= 32 ? 2 : 0; THEME.slice(from, from ? 5 : 2).forEach(([tb, , p], i) => { if (b === 4 + tb - THEME[from][0]) { P(p, i === (from ? 2 : 1) ? 0.55 : 0.44, !from && i === 1); } }); } }
    if (T.whales > 0.01 && c % 192 === 96 && this.rnd() < 0.75) this.whale(t + BEAT * (this.rnd() < 0.5 ? 0 : 2)); 
    // ---- the rising line of the tunnel, the plunge and the gathering
    if (T.line > 0.01 && s >= 0) { const gat = sc === 'eye.drop'; if (gat) { const g = smooth(27, 43, this.sceneT); if (this.rnd() < 0.35 + 0.65 * g) { const w = Math.round((1 - g) * 9), d = 7 + Math.round((this.rnd() * 2 - 1) * w); const mm = g > 0.93 ? 69 + (this.rnd() < 0.5 ? 0 : 12) : degree(d, beat, M, 57); this.n(['mallet', 'kora', 'glass', 'krar'][n % 4 === 2 && g < 0.6 ? 2 : n % 2 ? 1 : 0], 'line', mm, ts, 0.22 + 0.4 * g, { pan: (this.rnd() * 2 - 1) * (1 - g) }); } } else if (!sc.startsWith('intro.moving') || s % 2 === 0) this.stair(n / 3, beat, ts); }
    if (c % 12 === 0 && T.kick < 0.004) this.queue.push({ t, k: 0, v: beat % 2 === 0 ? 0.3 : 0.16 }); if (c % 12 === 0) this.onBeat?.(Math.floor(n / 12), t);
  }
  /** the sea: bars of three beats, two long waves in each. Nobody strikes anything */
  private tide(n: number, t: number) {
    const m = ((n % 36) + 36) % 36, bar = Math.floor(n / 36), b = n / 12, M = this.major, T = this.T, bare = n < this.bare * 12; const e = m % 6 === 0 ? m / 6 : -1, b6 = ((b % 6) + 6) % 6;
    if (e === 0 || e === 3) { this.queue.push({ t, k: 0, v: (M ? 0.72 : 0.30) * (e ? 0.55 : 1) }); if (M && !bare && e === 3) this.queue.push({ t, k: 1, v: 0.30 }); }
    if (this.bass && this.bassLv > 0.01) for (const [q, len, w, v] of BASS.sea) if (Math.abs(b6 - q) < 0.02) { const r = root(b, M); this.bass.note(t + 0.004, w === 1 ? FIFTH[r] ?? r : r, len * BEAT, v); }
    if (e >= 0 && !bare) {
      if (T.roll > 0.01) for (const [k, i, v] of ROLL[((bar % 2) + 2) % 2]) if (k === e) { this.n('mallet', 'roll', ladder(b, i, M) + (M ? 12 : 0), t + this.j(8), v * (0.8 + 0.3 * this.rnd()), { pan: -0.7 + 0.28 * k }); if (M && k % 3 === 0) this.n('kora', 'roll', ladder(b, i, M), t + this.j(8), v * 0.7, { pan: 0.4 }); }
      if (T.shake > 0.01) this.hit('drums', e === 0 ? 'sand' : 'shake' + (e % 4), 'shake', t + this.j(8), [0.9, 0.2, 0.3, 0.55, 0.2, 0.35][e], { pan: e < 3 ? -0.4 : 0.4 });
    }
    if (T.glass > 0.01 && m === 0 && ((bar % 2) + 2) % 2 === 0) this.n('glass', 'glass', ladder(b, 4 + [1, 2, 1, 3][((bar >> 1) % 4 + 4) % 4], M), t, 0.5, { pan: bar % 4 < 2 ? -0.5 : 0.5 });
    if (T.whales > 0.01 && ((n % 288) + 288) % 288 === 252 && this.rnd() < 0.8) this.whale(t); if (n % 12 === 0) this.onBeat?.(Math.floor(n / 12), t);
  }
  /** pentatonic Shepard stair: three octaves share every step, so it climbs without arriving */
  private stair(i: number, beat: number, t: number) { const v = this.travel, sc = this.scene; const f = v ? songOf(v.from) : null, to = v ? songOf(v.to) : null; const k = v ? smooth(0.8, 4.5, this.now() - v.at) : 0; const pick = (q: SongId | null) => (q === 'nave' ? 'stab' : q === 'sea' ? 'mallet' : q === 'garden' ? 'kora' : q === 'dunes' ? 'krar' : 'mallet'); const inst = pick(this.rnd() < k ? to : f); if (((i * 5) % 16) > 12 && !sc) return; const d = i % 5; for (let o = 0; o < 3; o++) { const h = (o + d / 5) / 3, w = Math.sin(Math.PI * h) ** 2; if (w > 0.06) this.n(inst, 'line', degree(d + o * 5, beat, this.major || !!(v && this.whole), 50), t, w * 0.42 * (i % 4 === 0 ? 1 : 0.72), { pan: Math.sin(i * 0.7 + o) * 0.6 }); } }
  private whale(t: number, gain = 0.8) { const r = this.ctx.realm, pl = this.ctx.player; if (!this.p || !pl) return; const a = this.rnd() * 6.28, d = 60 + 120 * this.rnd(); const pos = r ? new THREE.Vector3(pl.pos.x + Math.cos(a) * d, pl.pos.y + 6 * this.rnd(), pl.pos.z + Math.sin(a) * d) : null; const k = Math.floor(this.rnd() * 4); /* the fifth one ends on an E */ this.hit('sfx', 'whale' + k, 'whales', t, gain, { pos, far: 70, rate: this.rnd() < 0.3 ? 0.5 : 1 }); }

  // ------------------------------------------------------------------ light
  private pulseLight(now: number, dt: number) {
    const lat = this.lag, a = now - lat; let i = 0; while (i < this.queue.length) { const q = this.queue[i]; if (q.t <= a) { if (q.k === 0) this.kx = Math.max(this.kx, q.v); else this.ky = Math.max(this.ky, q.v); this.queue.splice(i, 1); } else i++; }
    const b = this.pos(a), [bl, pl] = this.realm === 'sea' && !this.travel ? [3, 1.5] : [4, 1]; this.beat.set(this.kx, this.ky, (((b / bl) % 1) + 1) % 1, (((b / pl) % 1) + 1) % 1); this.kx *= Math.exp(-dt / 0.13); this.ky *= Math.exp(-dt / 0.10); if (this.muted) this.kx = this.ky = 0; const n = Math.floor(b); if (n !== this.beatNo) { this.beatNo = n; if (!this.quiet) this.ctx.events.emit('beat', { bar: Math.floor(n / 4), beat: ((n % 4) + 4) % 4 }); }
  }
  get quiet() { return this.muted || this.scene === 'intro.dark' || this.scene === 'intro.breath' || this.scene === 'end.silence'; }
  setLag(s: number) { this.lag = Math.max(0, Math.min(0.25, s || 0)); }

  // ------------------------------------------------------------------ the rider plays along
  private slot(t: number, div: number, keep = 3) { const g = Math.ceil(this.pos(t + 0.006) * div - 1e-3); for (let i = 0; i < keep; i++) { const u = this.slots.get(g + i) ?? 0; if (u < 1) { this.slots.set(g + i, u + 1); if (this.slots.size > 64) for (const k of this.slots.keys()) { if (k < g - 32) this.slots.delete(k); } return this.at((g + i) / div); } } return -1; }
  sing(pos: THREE.Vector3 | null, gain = 1, rate = 1) {
    if (!this.p || !this.m) return; const now = this.now(), own = Math.abs(rate - 1) < 1e-6; const div = this.realm === 'dunes' ? 6 : 8; const t = this.at(Math.ceil(this.pos(now + 0.004) * div) / div); const b = this.pos(t); const quick = now - this.lastPulse < 0.75; this.pulseN = own && quick ? this.pulseN + 1 : 0; if (own) { this.lastPulse = now; this.sungAt = now; }
    let mm = themeAt(b, this.major, this.realm); if (this.pulseN) { const up = [0, 2, 3, 5, 4, 6, 5, 7][this.pulseN % 8]; let l = 0; while (ladder(b, l, this.major) < mm - 0.5 && l < 8) l++; mm = ladder(b, l + (up >> 1), this.major); } if (!own) { let l = 0; while (ladder(b, l, this.major) < 57 + rate * 14 && l < 8) l++; mm = ladder(b, l, this.major); }
    // one throat, one tone. It begins at once and softly, stands in time with the bar for as long as matter stands in the wave (2.5 s), and the room keeps the rest
    while (mm > 82) mm -= 12; while (mm < 60) mm += 12; const far = pos && this.ctx.camera && pos.distanceTo(this.ctx.camera.position) > 18; const v = THROAT[this.realm] ?? 'v_deep', out = this.over!, soft = own ? 1 / (1 + 0.22 * Math.min(4, this.pulseN)) : 0.55; const o: Shot = { gain: 0.42 * gain * soft, send: 0.62, echo: own ? 0.16 : 0.1, pos: far ? pos : null, far: 30, stand: [this.realm === 'dunes' ? 3 / BEAT : 4 / BEAT, 2.5], must: own };
    if (!this.p.note(v, mm, t, out, o, this.pulseN & 1)) for (const [inst, g] of PULSE_TIMBRE[this.realm] ?? PULSE_TIMBRE.deep) if (inst !== 'drop' && inst !== 'tek') this.p.note(inst, mm, t, out, { ...o, gain: g * gain * 0.5 });
    if (own && !this.pulseN) this.p.note('glass', mm + 12 > 86 ? mm : mm + 12, t + BEAT / 2, out, { gain: 0.045 * gain, send: 0.9, attack: 0.5 });
  }
  spark(note: number, pos: THREE.Vector3 | null) {
    if (!this.p) return; const t = this.slot(this.now(), 8); if (t < 0) return; const b = this.pos(t), k = SPARK_TIMBRE[this.realm] ?? 'mallet', d = Math.max(0, note - 1); const put = (m: number, g: number) => { if (k === 'bell2') { this.p!.note('mallet', m, t, this.over!, { gain: g * 0.6, send: 0.5, echo: 0.2 }); this.p!.note('stab', m, t, this.over!, { gain: g * 0.22, send: 0.4 }); } else if (k === 'glassy') this.p!.note('mallet', m, t, this.over!, { gain: g * 0.75, send: 0.6, echo: 0.3 }); else this.p!.note(k, m, t, this.over!, { gain: g * 0.75, send: 0.35, echo: 0.2 }, d & 1); }; void pos;
    // the chain is what this world remembers of the melody, again and again, until the hand knows it (score.ts, lesson). In the Deep all seven notes, and for the eighth light there is only a breath
    const q = lesson(d, this.major, this.realm), now = this.now(); this.tune = d + 1; if (!q) { this.p.shot('sfx', 'surgeEnd', Math.max(t, now), this.over!, { gain: 0.07, rate: 1.5, send: 0.6 }); return; }
    put(q.m, (0.40 + 0.006 * Math.min(d, 24)) * (q.alone ? 1.18 : 1)); if (d > 8 || q.alone) put(q.m + 12 > 88 ? q.m - 12 : q.m + 12, 0.13); void b;
  }
  private tune = 0;
  /** a finished path closes with the fragment itself, slowly enough to sing along, and comes to rest on its last note */
  cadence() {
    if (!this.p) return; const now = this.now(), o = this.over!, M = this.major, id = songOf(this.realm), f = id ? fragment(id) : THEME.slice(4, 7), up = (q: number) => (M ? maj(q) : q), t0 = this.at(Math.ceil(this.pos(now + 0.12) * 2) / 2), k = PULSE_TIMBRE[this.realm]?.[0][0] ?? 'piano'; let t = t0;
    f.forEach(([, len, p], i) => { const last = i === f.length - 1, m = up(p), inst = k === 'stab' ? 'mallet' : k === 'glass' ? 'mallet' : k; this.p!.note(inst, m + (inst === 'mallet' ? 12 : 0), t, o, { gain: 0.42, send: 0.5, echo: 0.2, pan: 0.3 - 0.3 * i }); this.p!.note('piano', m, t + 0.006, o, { gain: 0.34 + (last ? 0.12 : 0), send: 0.6 }); if (last) { const b = this.pos(t + 0.01); for (const [n, g] of [[1, 0.36], [3, 0.30]] as const) this.p!.note('piano', ladder(b, n, M), t + 0.014 * n, o, { gain: g, send: 0.5 }); this.p!.note('glass', m + 12 > 86 ? m : m + 12, t, o, { gain: 0.20, send: 0.7 }); this.p!.shot('drums', 'dum0', t, o, { gain: 0.40, send: 0.4 }); } t += Math.min(1, Math.max(0.5, len)) * BEAT; }); this.tune = 0;
  }

  /** a trick that lands gets an answer: two notes, the second one higher */
  flourish() { if (!this.p || this.quiet) return; const t = this.at(Math.ceil(this.pos(this.now() + 0.02) * 4) / 4), i = PULSE_TIMBRE[this.realm]?.[0][0] ?? 'mallet', o = this.over!; /* the look: D, A */ this.p.note(i, 74, t, o, { gain: 0.28, send: 0.5, echo: 0.3 }); this.p.note(i, 81, t + BEAT / 2, o, { gain: 0.34, send: 0.6, echo: 0.4 }); }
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
    if (on === this.paused) return; this.paused = on; const now = this.now(); this.m?.door(on, now); if (on && this.him) { this.him.stop(now, 0.06); this.him = null; } if (on) { for (const [k, q] of this.R) if (now < q.t0 + q.dur - 0.25) { this.held.push({ name: k, at: now - q.t0, gain: q.gain }); q.h.stop(now + 0.01, 0.14); this.R.delete(k); } }
    else { const w = this.held; this.held = []; for (const q of w) this.reel(q.name, now + 0.04 + Math.max(0, -q.at - 0.04), q.gain, { skip: Math.max(0, q.at + 0.04), attack: 0.3 }); }
  }

  // ------------------------------------------------------------------ cues
  claimed(name: string) { return (this.claims.get(name) ?? -1) > this.now(); }
  private open_(now: number) { this.lone = 0; this.glow = 0; if (!this.muted) return; this.muted = false; if (this.m) for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.003); } }
  /** everything stops: sources, tails, light */
  private shut(name: string, now: number, tau: number) { this.go(name); this.muted = true; this.shutNow = false; this.glow = 0; this.cut(now + 0.06, 0.02); if (this.m) { for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(0, now, tau); } this.m.flush(now + 0.12); } this.queue = []; this.bass?.hush(now); for (const s of this.stems) s.stop(now + 0.1); }
  private static ALIAS: Record<string, string> = { 'intro.silence': 'intro.eye', drop: 'intro.drop', 'epilogue.silence': 'end.silence', 'epilogue.lake': 'end.lake', 'epilogue.you': 'end.you', 'epilogue.dawn': 'end.dawn' };
  cue(name: string, o: any = {}) {
    const now = this.now(), p = this.p, ov = this.over!; name = Conductor.ALIAS[name] ?? name; if (this.him && name !== 'pause' && name !== 'end.sing' && name !== 'end.you') { this.him.stop(now, 0.1); this.him = null; } if (name === 'awaken') name = +o?.drop > 0 ? 'awaken.pre' : 'awaken.hit';
    const S = (n: string, t: number, gain: number, x: Shot = {}) => p?.shot('sfx', n, t, ov, { gain, send: 0.25, ...x }); const own = (...n: string[]) => n.forEach(k => this.claims.set(k, now + 0.35)); /** a sound that must END at t: enter late rather than arrive late */ const into = (n: string, t: number, gain: number, x: Shot = {}) => { const c = p?.bank.clip('sfx', n); if (!c) return; const skip = Math.max(0, c.dur - (t - now) + 0.01); if (skip < c.dur - 0.1) p!.clip({ buf: c.buf, at: c.at + skip, dur: c.dur - skip }, t - c.dur + skip, ov, { gain, send: 0.25, attack: skip > 0 ? 0.25 : 0, ...x }); };
    switch (name) {
      case 'pause': this.pause(!!o?.on); break;
      // ---- the opening: every cue is a phrase
      case 'intro.dark': this.open_(now); this.cut(now); this.film0 = now - 0.05; this.setMode(false); this.phase(0, now + 0.1); this.go(name); break;
      case 'intro.lake': this.open_(now); this.go(name); break;
      case 'intro.stars': this.open_(now); this.phase(0, now + 0.05); this.go(name); own('shimmer', 'choirSwell'); this.reel('r_stars', now, 1); break;
      case 'intro.moving': this.open_(now); this.phase(0, now + 0.08); this.go(name); this.reel('r_moving', now, 1); break;
      case 'intro.ripple': this.open_(now); this.cut(now, 0.05); this.go(name); own('ripple'); this.or('r_tear', now, 0.62, () => S('ripple', now, 0.5, { send: 0.9 })); break;
      case 'intro.plunge': this.open_(now); this.phase(0, now + 0.02); this.go(name); own('plunge', 'riser', 'whoosh'); this.reel('r_turn', now, 1); break;
      case 'intro.eye': this.shut(name, now, 0.006); break;
      case 'intro.light': if (this.scene !== 'intro.eye') break; this.open_(now); this.go(name); break;
      case 'intro.breath': { if (this.scene !== 'intro.eye' && this.scene !== 'intro.light') break; const N = +o?.seconds || 2.6; this.open_(now); this.go(name, { seconds: N }); this.reel('r_breath', now, 0.86, { ends: now + N }); break; }
      case 'intro.drop': { this.open_(now); this.cut(now, 0.02); this.setMode(false); this.phase(0, now + 0.012, 1e9); this.go(name); this.torn = 0; own('title', 'subdrop', 'surge'); this.or('r_drop', now, 1.2, () => { S('title', now, 0.95, { send: 0.35 }); S('subdrop', now, 0.55); }); this.queue.push({ t: now + 0.012, k: 0, v: 1 }); this.boost = 0.4; break; }
      case 'intro.tear': { const go = now + GO; if (this.scene === 'intro.drop') this.phase(0, go, 0); this.torn = Math.max(0.01, this.sceneT); own('impact', 'whoosh'); this.or('r_burst', now, 0.94, () => { S('impact', go, 0.6); S('surge', go, 0.5); }); this.queue.push({ t: go, k: 0, v: 1 }); this.boost = 0.9; break; }
      // ---- the awakenings: breath, one event that fits the picture, then the song as a present
      case 'awaken.pre': { const N = clamp(+o?.drop || 5, 1.6, 30), id = songOf(o?.id) ?? songOf(this.realm); this.open_(now); this.cut(now); this.go(name, { drop: N, id }); own('riser', 'bell', 'impact', 'subdrop'); this.bass?.hush(now); this.or('r_gasp', now, 0.55, () => into('inhale', now + 1.2, 0.4)); /* what is left in the breath is different in every world */ const tk = Math.min(TAKE[id ?? '']?.[0] ?? 1.2, N * 0.5), v = (t: number) => 0.14 + 0.16 * (t / N);
        if (id === 'sea') for (const [t, r] of [[tk + 0.1, 0.5]] as const) p?.shot('sfx', 'whale1', now + t, ov, { gain: 0.10, rate: r, send: 0.9 });
        else if (id === 'garden') { for (let t = tk + 0.5, i = 0; t < N - 0.7; t += [1, 0.75, 0.5, 1.5][i++ % 4] * BEAT * (1.5 - 0.5 * (t / N))) p?.note('kora', [67, 62, 65][i % 3], now + t, ov, { gain: v(t) * 0.8, send: 0.6, pan: 0.5 - (i % 3) * 0.5 }); }
        else if (id === 'dunes') { for (let t = tk + 0.9, i = 0; t < N - 0.5; i++, t += (i % 2 ? 0.30 : 1.9 * BEAT * (1 - 0.35 * (t / N)))) p?.shot('drums', i % 2 ? 'dum1' : 'dum0', now + t, ov, { gain: v(t) * (i % 2 ? 0.55 : 0.95), send: 0.5 }); }
        else for (let t = tk + 0.8, i = 0; t < N - 0.6; t += i++ ? 2 * BEAT : 2.2 * BEAT) p?.shot('sfx', 'heart', now + t, ov, { gain: v(t), send: 0.3 }); into('inhale', now + N - VACUUM, 0.30, { send: 0.3 }); break; }
      case 'awaken.hit': { const id = songOf(o?.id) ?? this.sceneO.id ?? songOf(this.realm); this.open_(now); this.setMode(true); this.boost = 1; this.phase(-(TAKE[id]?.[1] ?? 4), now + 0.012, 0); this.bare = id === 'sea' ? 12 : 16; this.go(name); own('awaken'); this.or('hit_' + id, now, 1.0, () => { S('awaken', now, 0.95, { send: 0.3 }); S('subdrop', now, 0.5); }); this.queue.push({ t: now + 0.012, k: 0, v: 1 }); break; }
      case 'awaken.after': if (this.scene === 'awaken.hit') this.go(''); break;
      case 'petal': { const q = songOf(o?.id) ?? this.petal; this.petal = null; if (!q || !p) break; const land = this.at(Math.ceil(this.pos(now + 0.08) * 2) / 2), g = this.ctx.realm?.gates?.find(x => x.to === q)?.position ?? null, inst = PULSE_TIMBRE[q][0][0]; let tt = land; for (const [, len, m] of fragment(q)) { const mm = this.major ? maj(m) : m; p.note(inst, mm, tt, ov, { gain: 0.62, send: 0.8, echo: 0.35, pos: g, far: 260 }); p.note('bell', mm - 12, tt, ov, { gain: 0.22, send: 0.8 }); tt += Math.max(0.5, Math.min(1.5, len)) * BEAT; } /* the ring answers, far away: one petal more, and it rings a little longer every time */ this.or('hit_deep', land, 0.16 + 0.07 * this.awakened.size, () => S('choirSwell', land + BEAT * 1.4, 0.20, { send: 0.9 })); break; }
      // all four songs: she speaks first ("It remembers you"), and the ring answers. Then the four stand together
      case 'eye.open': { const w = 3.85; this.open_(now); this.petal = null; this.bloom = 1; this.setMode(this.whole); this.boost = 1; this.phase(-4, now + w + 0.012, 0); this.go('deep.open', { strike: w }); this.reel('r_gasp', now, 0.4); into('inhale', now + w - VACUUM, 0.26, { send: 0.3 }); this.or('hit_deep', now + w, 1.05, () => { S('subdrop', now + w, 0.45); S('bell', now + w, 0.4, { send: 0.8 }); }); this.queue.push({ t: now + w, k: 0, v: 1 }); break; }
      case 'eye.enter': this.open_(now); this.setMode(false); place('eye', this.whole); this.phase(0, now + 0.05); this.go(name); S('subdrop', now, 0.35); break;
      case 'eye.build': { this.open_(now); const N = clamp(+o?.seconds || +o || 20, 4, 60); this.setMode(false); this.phase((((CYCLE - N / BEAT) % CYCLE) + CYCLE) % CYCLE, now + 0.02); this.go(name, { seconds: N }); this.reel('r_gather', now, 0.60, { ends: now + N - 0.50 }); into('inhale', now + N, 0.34); into('riser', now + N, 0.26); break; }
      case 'eye.drop': this.open_(now); this.cut(now, 0.01); this.whole = true; place('full', true); this.setMode(true); this.boost = 1; this.phase(0, now + 0.012); this.go(name); own('title', 'awaken', 'subdrop', 'impact'); this.reel('hit_deep', now, 0.42); S('title', now, 0.22, { send: 0.3 }); S('subdrop', now, 0.4); S('shimmer', now + 0.1, 0.3, { send: 0.9, echo: 0.4 }); break;
      case 'eye.silence': this.shut(name, now, 0.022); this.lone = now + 3.1; break;
      case 'end.silence': { const l = this.lone; if (this.scene !== 'eye.silence') { this.shut(name, now, 0.05); this.lone = now + 1.5; } else if (l) this.lone = Math.min(l, now + 1.5); else this.lone = 0; this.setMode(true); break; }
      case 'end.lake': if (this.lone) { this.lone = Math.min(this.lone, now + 0.02); this.afterglow(); } this.open_(now); this.whole = true; place('full', true); this.setMode(true); this.phase(0, now + 0.3); this.go(name); this.reel('r_small', now + 12.05, 1); break;
      // the player sings (story/epilogue.ts): { on, hum, n } his hand is there or not; `hum`: nobody was there, she does it herself; n = how often he has tried
      case 'end.sing': { const on = !!o?.on; this.open_(now); this.him?.stop(now, on ? 0.04 : 0.13); this.him = null; if (on && this.p && this.m) { this.R.get('r_small')?.h.stop(now + 0.01, 0.09); this.pend = this.pend.filter(e => e.name !== 'r_small'); this.him = this.p.hold('r_him', now + 0.01, this.m.film, { gain: o?.hum ? 0.60 : 1.12, send: o?.hum ? 0.10 : 0.05, hum: !!o?.hum }); /* the file is still on its way: the throat he has had all along */ if (!this.him) this.p.note('v_deep', 71, now + 0.01, ov, { gain: 0.55, send: 0.3 }); } this.go(name, { on, n: +o?.n || 0 }); break; }
      case 'end.you': this.open_(now); this.whole = true; place('full', true); this.setMode(true); this.phase(0, now + 0.03); this.go(name); this.R.get('r_small')?.h.stop(now + 0.05, 0.16); this.him?.stop(now + 0.35, 0.42); this.him = null; this.reel('r_you', now, 1); break;
      case 'end.dawn': this.open_(now); this.whole = true; place('full', true); this.setMode(true); this.phase(44, now + 0.02); this.go(name); this.torn = 0; this.boost = 0; break;
      case 'end.title': { const t = Math.abs(this.at(64) - now) < 0.25 ? Math.max(now, this.at(64)) : now; if (t === now) this.phase(64, now); this.torn = Math.max(0.01, this.sceneT); own('title'); this.or('hit_deep', t, 0.78, () => S('title', t, 0.5, { send: 0.5 })); this.queue.push({ t, k: 0, v: 1 }); /* the last sound: the seventh note, a breath, the eighth */ this.reel('r_last', t + 4.5, 1.25); break; }
      case 'travel.in': this.open_(now); if (this.scene) this.go(''); this.travel = { from: o?.from ?? this.realm, to: o?.to ?? null, at: now, out: 0 }; if (this.ac) for (const f of ['cloud1', 'cloud2', ...(o?.to ? ['amb_' + o.to, ...(STEMS_FOR[o.to] ?? []).slice(0, 2)] : [])]) this.bank.load(this.ac, f); S('whoosh', now, 0.3, { rate: 0.55, send: 0.6 }); break;
      case 'travel.out': {
        if (!this.travel) this.travel = { from: o?.from, to: o?.to, at: now - 4, out: 0 }; const t = this.at(Math.ceil(this.pos(now + 0.3) * 2) / 2), to = songOf(o?.to), M = to ? this.awakened.has(to) : this.whole; this.travel.out = t; into('inhale', t, 0.42, { attack: 0.1 }); S('impact', t, 0.4, { send: 0.7 }); S('subdrop', t, 0.26);
        const inst = to ? PULSE_TIMBRE[to][0][0] : 'mallet'; for (const [i, g] of [[0, 0.5], [2, 0.4], [3, 0.4], [5, 0.36], [6, 0.3]] as const) { const mm = ladder(0, i, M); p?.note('piano', mm, t + i * 0.012, ov, { gain: g, send: 0.6 }); p?.note(inst, mm, t, ov, { gain: g * 0.8, send: 0.5 }); } this.major = M; this.phase(0, t); break; }
      default: return false; }
    return true;
  }
  /** his own voice, as long as his hand is there */ private him: { stop: (at: number, tau?: number) => void } | null = null;
  private lone = 0; private last_: SongId | null = null;
  /** after the silence: one touch, and the one note is there again */
  afterglow() {
    if (!this.lone || !this.p || !this.m) return; const now = this.now(); if (now < this.lone - 0.3) return; const t = Math.max(now + 0.03, this.lone); this.lone = 0; this.muted = false; if (this.scene === 'eye.silence') this.go('end.silence'); for (const g of [this.m.gate.gain, this.m.filmGate.gain]) { g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.004); } /* what is left is the note everything came from */ this.glow = t; this.p.note('piano', 69, t, this.over!, { gain: 0.24, send: 0.6 });
  }
  awaken(id: SongId) { if (!this.awakened.has(id) || !this.last_) this.petal = id; this.last_ = id; this.awakened.add(id); this.want(); }
  load(files: string[]) { return Promise.all(files.map(f => this.bank.load(this.ac!, f))); }
}
