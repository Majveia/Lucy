import * as THREE from 'three';
import type { CineShot, Ctx, Realm, RealmId, SongId, StoryAPI } from '../core/types';
import { SONGS } from '../core/types';
import { clamp, smooth } from '../core/math';
import { Film, LoneStar, Stage } from './timeline';
import { Intro } from './intro';
import { Epilogue } from './epilogue';
import VO from './vo.json';

const LINES = VO as Record<string, { dur: number; text: string }>;
const KEY = 'lucy.story.1';
interface Save { intro: boolean; ended: boolean; songs: SongId[]; hints: string[] }
const isSong = (id: string): id is SongId => (SONGS as readonly string[]).includes(id);
const CARD: Partial<Record<RealmId, string>> = { deep: 'The Deep', nave: 'The Nave', sea: 'The Mirror Sea', garden: 'The Garden', dunes: 'The Dust', night: 'First Night' };
const COUNT = ['', 'one song', 'two songs', 'three songs', 'four songs'];
/** first lines on arrival, with the rest between them */
const ARRIVAL: Partial<Record<RealmId, string[]>> = { nave: ['nave_1', 'nave_2'], sea: ['sea_1'], garden: ['garden_1'], dunes: ['dunes_1'] };
/** the line that waits half way to the heart */
const MIDWAY: Partial<Record<RealmId, string>> = { sea: 'sea_2', dunes: 'dunes_2' };
const HINT = {
  move: { mouse: 'W A S D to fly, the mouse to steer', touch: 'left thumb to fly, right thumb to look', pad: 'left stick to fly, right stick to look' },
  surge: { mouse: 'hold Shift to surge', touch: 'push the left thumb further to surge', pad: 'hold RT to surge' },
  sing: { mouse: 'click to sing', touch: 'tap to sing', pad: 'X to sing' },
  leap: { mouse: 'Space to leap', touch: 'double tap to leap', pad: 'A to leap' },
  dive: { mouse: 'hold C to dive', touch: 'look down and push forward to dive', pad: 'hold LT to dive' },
} as const;

/**
 * The voice and the memory of LUCY. Realms know nothing about the plot: they offer a heart, shots and gates, the
 * story decides when she speaks, when the world wakes, and what is remembered.
 * A realm may add (all optional): `beats: { id, position, radius }[]` narration spots, `dropAt` 0..1 the strike inside
 * the awakening, `eyeShot()` in the Deep, `done` in the Eye.
 */
class Story implements StoryAPI {
  readonly awakened = new Set<SongId>(); private said = new Set<string>(); private tail: Promise<void> = Promise.resolve(); private voice = 0; private speaking = false;
  private clock = 0; private timers: { at: number; r: () => void }[] = []; private epoch = 0; private visits = new Map<RealmId, number>(); private here = 0; private control = 0;
  /** the reel that is running, or null; worlds may keep still for it */ film: Film | null = null; private stage: Stage; private star = new LoneStar(); private save: Save = { intro: false, ended: false, songs: [], hints: [] };
  private rite: { r: Realm; id: SongId; t: number; dur: number; shot: CineShot | null; drop: number; cues: [number, () => void][]; end: number } | null = null; private scene = false;
  private did = { surge: false, pulse: false, moved: 0 }; private lookT = 0; private heartD0 = 0; private pending: SongId | null = null; private opened = false; private skipT = -9; private holdT = -1; private gone = 0;

  constructor(private ctx: Ctx) {
    this.stage = new Stage(ctx, id => { this.said.add(id); void this.speak(id); });
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s && typeof s === 'object') { this.save = { intro: !!s.intro, ended: !!s.ended, songs: Array.isArray(s.songs) ? s.songs.filter(isSong) : [], hints: Array.isArray(s.hints) ? s.hints.map(String) : [] }; if (!ctx.shot) this.save.songs.forEach(x => this.awakened.add(x)); } } catch { /* private mode: nothing is remembered */ }
    ctx.events.on('surge', e => { if (e.on) this.did.surge = true; }); ctx.events.on('pulse', () => { this.did.pulse = true; });
    if (typeof addEventListener !== 'undefined') { addEventListener('pointerdown', () => this.press(), true); addEventListener('pointerup', () => { this.holdT = -1; }, true); addEventListener('pointercancel', () => { this.holdT = -1; }, true); addEventListener('keydown', e => { if (!e.repeat && !['Tab', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'MetaLeft', 'ControlLeft'].includes(e.code)) this.press(); }, true); addEventListener('keyup', () => { this.holdT = -1; }, true); }
  }
  /** true while a cinematic owns the camera or the input */
  get busy() { return !!this.film || !!this.rite || this.scene; }
  private remember() { if (this.ctx.shot) return; this.save.songs = [...this.awakened]; try { localStorage.setItem(KEY, JSON.stringify(this.save)); } catch { /* fine */ } }

  // ------------------------------------------------------------------ voice
  private wait(s: number) { return new Promise<void>(r => this.timers.push({ at: this.clock + s, r })); }
  /** narration + caption, one line at a time, each line once per session */
  say(id: string, again = false): Promise<void> {
    if (!LINES[id] || (this.said.has(id) && !again)) return Promise.resolve(); this.said.add(id); const v = this.voice; const p = this.tail.then(() => (v === this.voice ? this.speak(id) : undefined)).then(() => (v === this.voice ? this.wait(0.45) : undefined)); this.tail = p.catch(() => {}); return p;
  }
  private async speak(id: string) {
    const l = LINES[id]; if (!l) return; const { audio, ui } = this.ctx; const v = this.voice; this.speaking = true; let a: Promise<any> = Promise.resolve(); try { a = Promise.resolve(audio.say(id)).catch(() => {}); } catch { /* silent */ } try { ui.caption(id); } catch { /* no captions */ }
    await Promise.race([Promise.all([a, this.wait(l.dur)]), this.wait(l.dur + 2.5)]); if (v === this.voice) this.speaking = false;
  }
  private hush() { this.voice++; this.speaking = false; this.tail = Promise.resolve(); try { this.ctx.audio.stopVoice(); this.ctx.ui.clearCaption(); } catch { /* nothing to stop */ } }
  private hint(k: keyof typeof HINT, seconds = 6) { if (this.save.hints.includes(k)) return; this.save.hints.push(k); this.remember(); this.ctx.ui.hint(HINT[k][this.ctx.input.device] ?? HINT[k].mouse, seconds); }

  // ------------------------------------------------------------------ the beginning
  async start() {
    const { ctx, stage } = this; stage.bench(true); const ok = await stage.enter('night');
    if (!ok) { stage.bench(false); await stage.enter('deep'); return; }
    this.play(new Intro(stage, this.star), 0, false); this.star.set(1); ctx.ui.hint('begin', 86400); stage.prepare('deep'); this.inviting = true;
  }
  private inviting = false; private named = false;
  /** any touch: begins, asks to skip, skips */
  private press() {
    const { ctx } = this; if (this.inviting) { this.inviting = false; ctx.audio.unlock().catch(() => {}); ctx.ui.hint('', 0.01); ctx.audio.play('ui'); const f = this.film as Intro; f.begin(this.save.intro); return; }
    if (!this.film || !this.film.playing || ctx.shot) return; /* the touch belongs to the star: he sings, and nothing of that may skip anything */ if ((this.film as any).steering) { this.skipT = -9; this.holdT = -1; return; } this.holdT = 0; const again = this.clock - this.skipT < 3; if (again) this.skip(); else { this.skipT = this.clock; ctx.ui.hint(ctx.input.device === 'touch' ? 'tap again to skip' : 'once more to skip', 2.6); }
  }
  private skip() { const f = this.film as any; this.skipT = -9; this.holdT = -1; if (!f?.skip) return; this.hush(); this.ctx.ui.hint('', 0.01); f.skip(); }
  private play(f: Film, t: number, playing: boolean) { this.film = f; f.t = t; f.playing = playing; this.epoch++; }
  /** scrub a cinematic: the harness calls this and then renders. `play` lets it run on from there */
  async seek(name: 'intro' | 'epilogue', seconds: number, play = false) {
    const make = () => (name === 'intro' ? new Intro(this.stage, this.star) : new Epilogue(this.stage, this.star)); if (!this.film || this.film.name !== name || this.film.over) this.film = make(); const f = this.film; f.t = seconds; f.playing = play; this.stage.bench(true); const want = f.realmAt(seconds); if (!(await this.stage.enter(want))) await this.stage.enter('night'); this.epoch++; f.t = seconds; f.apply(seconds, 0); (f as any).settle?.(seconds); this.stage.cut(); return f.t;
  }

  // ------------------------------------------------------------------ worlds
  onRealmReady(r: Realm) {
    const { ctx } = this; this.epoch++; this.named = false; this.here = 0; this.control = 0; this.lookT = 0; this.gone = 0; if (isSong(r.id) && this.awakened.has(r.id)) { r.awaken = 1; ctx.U.uAwaken.value = 1; try { r.onAwaken(1); } catch (e) { console.error(e); } }
    if (r.heart) this.heartD0 = ctx.player.pos.distanceTo(r.heart.position); if (this.film) return; void this.arrive(r, this.epoch);
  }
  private async arrive(r: Realm, e: number) {
    const { ctx } = this; const n = (this.visits.get(r.id) ?? 0) + 1; this.visits.set(r.id, n); const alive = () => e === this.epoch && !this.film; const awake = isSong(r.id) && this.awakened.has(r.id);
    if (r.id === 'eye') return; if (n === 1 && !awake && !ctx.shot) { const s = r.introShot(); if (s) { const lock = !s.playable; if (lock) ctx.input.enabled = false; void ctx.rig.play(s); void this.wait(Math.max(0, s.duration - (s.blendOut ?? 0))).then(() => { if (lock && !this.busy) ctx.input.enabled = true; }); } }
    if (r.id === 'deep' && this.pending) { const id = this.pending; this.pending = null; if (this.awakened.size >= 4) { await this.open(r, e); return; } await this.wait(1.6); if (!alive()) return; ctx.audio.cue('petal', { id, n: this.awakened.size }); (r as any).petal?.(id); ctx.ui.hint(`${COUNT[this.awakened.size]} awake`, 5); return; }
    await this.wait(0.8); if (!alive()) return; const card = CARD[r.id]; if (card && (n === 1 || r.id !== 'deep')) ctx.ui.chapter(card, isSong(r.id) ? (awake ? 'awake' : 'asleep') : r.id === 'night' ? 'Hadar' : undefined);
    if (awake) return; await this.wait(1.7); for (const id of ARRIVAL[r.id] ?? []) { if (!alive()) return; await this.say(id); await this.wait(0.9); }
    if (r.physics.water !== undefined && alive()) { await this.wait(9); if (alive() && !ctx.player.submerged) this.hint('dive'); }
  }

  /** four songs: the Eye remembers */
  private async open(r: Realm, e: number) {
    if (this.opened) return; this.opened = true; const { ctx } = this; this.scene = true; const at = this.eyeAt(r); const alive = () => e === this.epoch && !this.film; await this.wait(1.0); const shot: CineShot | null = (r as any).eyeShot?.() ?? (at ? this.regard(at, 13) : null); ctx.input.enabled = false; if (shot) void ctx.rig.play(shot); ctx.audio.cue('eye.open'); await this.say('eye_1', true); if (alive()) await this.wait(1.2); if (alive()) await this.say('eye_2', true); this.scene = false; if (!alive()) return; ctx.input.enabled = true; ctx.rig.stop(1.6);
  }
  private eyeAt(r: Realm): THREE.Vector3 | null { const x = r as any; return r.gates.find(g => g.to === 'eye')?.position ?? x.eyePosition ?? r.heart?.position ?? null; }
  /** a slow look at something far away, from wherever the rider is */
  private regard(at: THREE.Vector3, dur: number): CineShot { const p0 = new THREE.Vector3().copy(this.ctx.camera.position), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().subVectors(at, p0).cross(up).normalize(); return { duration: dur, blendIn: 2.4, blendOut: 1.8, letterbox: 1, eval: (t, s) => { s.pos.copy(p0).addScaledVector(side, Math.sin(t * 0.12) * 1.5).addScaledVector(up, 0.8 + t * 0.12); s.target.copy(at); s.fov = 46 - 20 * smooth(0, dur, t); s.roll = 0; } }; }

  // ------------------------------------------------------------------ awakenings
  awakenRealm() {
    const { ctx } = this, r = ctx.realm; if (!r || this.rite || !isSong(r.id) || this.awakened.has(r.id)) return; const id = r.id, dur = Math.max(4, r.awakenDuration), drop = clamp((r as any).dropAt ?? 0.36, 0.05, 0.95) * dur; const shot = r.awakenShot(); const cues: [number, () => void][] = [];
    if (id === 'nave') cues.push([Math.max(0.2, drop - 1.5), () => void this.now('nave_3')], [drop + 6, () => void this.say('nave_4')]); if (id === 'garden') cues.push([dur + 0.8, () => void this.say('garden_2')]); cues.sort((a, b) => a[0] - b[0]);
    this.rite = { r, id, t: 0, dur, shot, drop, cues, end: Math.max(dur, shot ? shot.duration - (shot.blendOut ?? 0) : 0) }; ctx.input.enabled = false; if (shot) void ctx.rig.play(shot); ctx.events.emit('heart', {}); ctx.events.emit('awakenStart', { id }); ctx.audio.play('heart', { pos: r.heart?.position }); ctx.audio.cue('awaken.pre', { id, duration: dur, drop }); ctx.input.rumble(0.2, 0.6, 300);
  }
  /** a line that cannot wait its turn */
  private now(id: string) { this.hush(); this.said.add(id); return this.speak(id); }
  private stepRite(dt: number) {
    const w = this.rite!, { ctx } = this, p = ctx.player; if (ctx.realm !== w.r) { this.rite = null; ctx.input.enabled = true; p.frozen = false; return; } const t0 = w.t; w.t += dt;
    if (w.t < 1.5) p.vel.multiplyScalar(Math.exp(-dt * 2.8)); else if (!p.frozen) { p.frozen = true; p.vel.multiplyScalar(0.02); }
    w.r.awaken = clamp(w.t / w.dur); w.r.onAwaken(w.r.awaken); if (t0 < w.drop && w.t >= w.drop) { ctx.rig.kick(0.5); ctx.audio.cue('awaken.hit', { id: w.id }); ctx.input.rumble(0.8, 0.8, 500); } for (const [at, f] of w.cues) if (at > t0 && at <= w.t) f();
    if (w.t >= w.end) { for (const [at, f] of w.cues) if (at > w.t) void this.wait(at - w.t).then(f); this.rite = null; w.r.awaken = 1; w.r.onAwaken(1); this.awakened.add(w.id); this.pending = w.id; this.remember(); ctx.audio.awaken(w.id); ctx.events.emit('awakenDone', { id: w.id }); p.frozen = false; ctx.input.enabled = true; ctx.rig.stop(1.2); void this.wait(5.5).then(() => { if (ctx.realm === w.r && !this.busy) ctx.ui.hint('a door has opened', 5); }); }
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number) {
    const { ctx } = this; this.clock += dt; if (this.timers.length) { const due = this.timers.filter(x => x.at <= this.clock); if (due.length) { this.timers = this.timers.filter(x => x.at > this.clock); due.forEach(x => x.r()); } }
    if (this.holdT >= 0 && this.film?.playing) { this.holdT += dt; if (this.holdT > 0.9) this.skip(); }
    if (this.stage.tails.length) this.stage.tails = this.stage.tails.filter(f => { try { return f(dt); } catch (e) { console.error(e); return false; } });
    if (this.film) { const f = this.film; f.update(dt); if (f.over) { this.film = null; this.after(f); } return; }
    const r = ctx.realm; if (!r || dt <= 0) return; this.here += dt; if (this.rite) { this.stepRite(dt); return; } if (this.scene) return; const p = ctx.player; this.control += dt;
    if (r.heart && isSong(r.id) && !this.awakened.has(r.id) && !ctx.shot) { const d = p.pos.distanceTo(r.heart.position); if (d < r.heart.radius) { this.awakenRealm(); return; } const mid = MIDWAY[r.id]; if (mid && !this.said.has(mid) && this.here > 14 && !(r as any).beats && d < Math.max(this.heartD0 * 0.55, r.heart.radius * 3)) void this.say(mid); }
    const beats = (r as any).beats as { id: string; position: THREE.Vector3; radius: number }[] | undefined; if (beats && this.here > 6) for (const b of beats) if (!this.said.has(b.id) && p.pos.distanceTo(b.position) < b.radius) void this.say(b.id);
    if (r.id === 'eye') { if ((r as any).done) { this.end(); return; } /* the entrance belongs to the ring; the name comes on the first beat of the nave */ const at = (r as any).time ?? this.here; if (!this.named && at > EYE_NAVE && at < EYE_NAVE + 6 && !ctx.shot) { this.named = true; ctx.ui.chapter('Inside the Eye'); } } if (r.id === 'deep') this.deep(dt, r); this.teach(dt);
  }
  private deep(dt: number, r: Realm) {
    const { ctx } = this, p = ctx.player; if (this.awakened.size >= 4) return; if (!this.said.has('deep_1')) { if (this.here > 1.2) void this.say('deep_1'); return; } const at = this.eyeAt(r); if (!at || this.speaking) return; const to = _v.subVectors(at, ctx.camera.position), d = to.length(); to.divideScalar(Math.max(d, 1)); const facing = ctx.rig.gaze.dot(to); this.lookT = facing > 0.965 ? this.lookT + dt : 0; void p;
    if (!this.said.has('deep_2')) { if ((this.control > 9 && this.lookT > 1.4) || this.control > 60) { this.gone = this.control; void this.say('deep_2'); } } else if (!this.said.has('deep_4')) { const near = d < Math.max(2600, 0); if (near && !this.said.has('deep_3')) { this.gone = this.control; void this.say('deep_3').then(() => this.wait(1.6)).then(() => { if (ctx.realm === r) void this.say('deep_4'); }); } else if (this.control - this.gone > 42) void this.say('deep_4'); } else if (near3(d) && !this.said.has('deep_3')) void this.say('deep_3');
  }
  /** one quiet line of help, only for what has not been discovered */
  private teach(dt: number) { const { ctx } = this, i = ctx.input; if (ctx.shot || !ctx.realm || ctx.realm.id === 'eye' || this.speaking) return; if (i.move.lengthSq() > 0.05) this.did.moved += dt; const c = this.control; if (this.did.moved < 1.5) { if (c > 6 && i.idle > 3) this.hint('move', 8); return; } if (this.did.moved > 8 && !this.did.surge) this.hint('surge'); if (this.did.moved > 24 && this.did.surge && !this.did.pulse) this.hint('sing'); if (this.did.moved > 40 && ctx.player.mode === 'ride' && ctx.player.rideTime > 5) this.hint('leap'); }

  // ------------------------------------------------------------------ the end, and what comes after a film
  private end() { this.hush(); const f = new Epilogue(this.stage, this.star); this.play(f, 0, true); this.star.set(1); }
  private after(f: Film) {
    const { ctx } = this; this.star.set(0); this.stage.free(); this.epoch++; this.here = 0; this.control = 0; ctx.player.frozen = false; ctx.input.enabled = true; const r = ctx.realm; if (r) { this.visits.set(r.id, (this.visits.get(r.id) ?? 0) + 1); if (r.heart) this.heartD0 = ctx.player.pos.distanceTo(r.heart.position); }
    if (f.name === 'intro') { this.save.intro = true; this.remember(); if (this.awakened.size >= 4 && !this.save.ended && r) void this.open(r, this.epoch); } else { this.save.ended = true; SONGS.forEach(s => this.awakened.add(s)); this.remember(); }
  }
}
/** seconds after the fall when the first chamber lights up: eight bars at 112 bpm */ const EYE_NAVE = 17.2;
const near3 = (d: number) => d < 2600; const _v = new THREE.Vector3();
export function createStory(ctx: Ctx): StoryAPI { return new Story(ctx); }
