import * as THREE from 'three';
import type { CineState, Realm, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Bridge } from './bridge';
import { BOWL, Title } from './title';

/** Every moment of the opening, in seconds after the first touch. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, moving: 29.4, drift: 31.0, looks: 35.4, water: 37.2, drop: 38.1, bones: 38.9, means: 42.9, light: 44.1, still: 47.6, asked: 49.8, come: 53.1, show: 54.6, DROP: 57.2, word: 57.5, rider: 60.4, tear: 63.1, give: 63.7, end: 65.6 } as const;
const D2R = Math.PI / 180;

export class Intro extends Film {
  readonly name = 'intro'; readonly duration = T.end; private bridge: Bridge; private title: Title; private began = false; private dip = -1; private jumpTo = -1; private quick = false;
  constructor(stage: Stage, private star: LoneStar) {
    super(stage); const { ctx } = stage, a = ctx.audio; this.bridge = new Bridge(ctx); this.title = new Title(ctx); void this.title.build();
    const say = (at: number, id: string) => this.cue(at, () => stage.say(id));
    say(T.dark, 'intro_1'); say(T.stood, 'intro_2'); say(T.up, 'intro_3'); say(T.name, 'intro_4'); say(T.only, 'intro_5'); say(T.moving, 'intro_6'); say(T.bones, 'intro_7'); say(T.means, 'intro_8'); say(T.asked, 'intro_9'); say(T.come, 'intro_10'); say(T.show, 'intro_11');
    this.cue(0.05, () => { a.setRealm('night'); a.cue('intro.dark'); }); this.cue(T.lake, () => a.cue('intro.lake')); this.cue(T.ignite, () => { a.cue('intro.stars'); a.play('shimmer', { gain: 0.6 }); a.play('choirSwell', { gain: 0.5 }); }); this.cue(T.drift, () => a.play('shimmer', { gain: 0.25, rate: 0.7 })); this.cue(T.drop, () => a.play('ripple', { gain: 0.9 })); this.cue(T.light - 2.6, () => a.play('riser', { gain: 0.5 })); this.cue(T.light, () => { a.play('plunge'); a.play('whoosh', { gain: 0.8 }); }); this.cue(T.still, () => a.cue('intro.silence'));
    this.cue(T.DROP - 0.02, () => { a.setRealm('deep'); a.cue('drop'); a.play('subdrop'); a.play('title'); ctx.rig.kick(0.55); }); this.cue(T.rider - 0.4, () => a.play('surge', { gain: 0.8 })); this.cue(T.tear, () => { a.play('impact'); a.play('shimmer', { gain: 1, rate: 1.2 }); ctx.hitStop(70); ctx.rig.kick(0.7); ctx.input.rumble(0.7, 1, 420); }); this.cue(T.give, () => ctx.rider.setVisible(true));
    this.cue(T.light - 6, () => stage.prepare('deep')); this.hold(T.still - 0.12, () => stage.settled('deep')); this.cue(T.still - 0.1, () => void stage.enter('deep')); this.hold(T.still + 0.05, () => !stage.has('deep') || ctx.realm?.id === 'deep');
  }
  /** first touch */
  begin(returning: boolean) { this.began = true; this.playing = true; this.t = 0; if (returning) { this.quick = true; this.jumpTo = T.DROP - 1.6; this.dip = 0; } }
  /** straight to the ignition; a second time straight to freedom */
  skip() { if (this.t < T.DROP - 0.5) { if (this.jumpTo < 0) { this.jumpTo = T.DROP - 1.2; this.dip = 0; } } else { this.t = Math.max(this.t, T.end - 0.02); this.settle(this.t); } }
  realmAt(t: number): RealmId { return t < T.still ? 'night' : 'deep'; }

  // ------------------------------------------------------------------ the lake
  private lakeCam = camera([
    { at: 0, pos: [0, 0.70, 10.6], target: [0, 0.74, 0], fov: 62 },
    { at: T.lake, pos: [0, 0.70, 10.6], target: [0, 0.76, 0], fov: 62 },
    { at: T.up, pos: [0, 0.72, 9.7], target: [0, 0.80, 0], fov: 62 },
    { at: T.up + 1.0, pos: [0, 0.71, 9.55], target: [0, 1.0, 0], fov: 63 },
    { at: T.lit - 0.6, pos: [0, 0.60, 9.0], target: [0, 3.05, 0], fov: 72 },
    { at: T.hand, pos: [0, 0.60, 8.95], target: [0, 3.12, 0], fov: 72 },
  ]);
  private handCam = camera([
    { at: T.hand, pos: [-0.02, 0.74, 1.12], target: [0.10, 1.10, -0.10], fov: 38, focus: 1.15, dof: 0.9 },
    { at: T.only - 0.3, pos: [0.10, 0.76, 0.80], target: [0.17, 1.24, -0.22], fov: 36, focus: 1.0, dof: 0.9 },
    { at: T.moving + 1.2, pos: [0.14, 0.80, 0.70], target: [0.21, 1.42, -0.24], fov: 37, focus: 1.05, dof: 0.75 },
    { at: T.looks - 0.2, pos: [0.16, 0.88, 0.62], target: [0.10, 1.98, 0.12], fov: 42, focus: 6, dof: 0.15 },
    { at: T.water, pos: [0.16, 0.89, 0.60], target: [0.10, 2.0, 0.14], fov: 40, focus: 6, dof: 0.05 },
  ]);
  private diveCam = camera([
    { at: T.water, pos: [0.06, 1.06, -0.40], target: [0.06, 0.0, -0.66], fov: 46 },
    { at: T.drop + 0.5, pos: [0.06, 1.02, -0.41], target: [0.06, 0.0, -0.66], fov: 46 },
    { at: T.means, pos: [0.06, 0.62, -0.51], target: [0.06, 0.0, -0.66], fov: 48, ease: 'io' },
    { at: T.light, pos: [0.06, 0.03, -0.653], target: [0.06, -0.6, -0.80], fov: 62 },
    { at: T.still, pos: [0.06, 0.03, -0.653], target: [0.06, -0.6, -0.80], fov: 40 },
  ]);
  private adapt = track([T.lake, 0], [T.lake + 2.2, 0.16, 'in'], [T.up - 1.5, 0.62, 'io'], [T.lit, 1, 'io']); private ign = track([T.ignite, 0], [T.lit, 1, 'line']); private head = track([T.up - 0.35, 0], [T.up + 2.6, 1, 'soft']); private hand = track([T.hand - 1.2, 0], [T.only - 0.4, 0.9, 'soft'], [T.moving + 1.6, 1, 'io'], [T.looks + 1, 1]);
  private wIn = track([T.lit - 1.2, 0], [T.lit + 0.6, 1], [T.drift, 1], [T.looks, 1.9, 'io'], [T.looks + 0.9, 4.2, 'io'], [T.water, 3.4]); private wAz = track([T.drift, 15.5], [T.drift + 2.2, 11, 'in'], [T.looks, -4, 'out']); private wAlt = track([T.drift, 37.5], [T.drift + 2.4, 45, 'in'], [T.looks, 72, 'out'], [T.water, 73]);
  private water3 = new THREE.Vector3();
  private night(t: number, dt: number) {
    const r = this.stage.ctx.realm as Night; if (!r || r.id !== 'night') return; const s: NightState = (r.film ??= r.fresh()); void dt; s.clock = 40 + t; s.adapt = this.adapt(t); s.ignite = this.ign(t); s.head = this.head(t); s.hand = this.hand(t); s.dawn = 0; s.glass = t >= T.water ? 0.62 : 0.2; s.wander.az = this.wAz(t); s.wander.alt = this.wAlt(t); s.wander.i = this.wIn(t); s.meteor = (t - 24.6) / 0.7; s.mist = 1; s.gate = 0;
    const c = this.stage.cam; if (t < T.hand) this.lakeCam(t, c); else if (t < T.water) this.handCam(t, c); else this.diveCam(t, c); breathe(c, t, t < T.hand ? 0.6 : t < T.water ? 0.14 : 0.03); s.drops.length = 0; if (t >= T.water) { this.water3.set(0.06, 0, -0.66); s.drops.push([this.water3.x, this.water3.z, 40 + T.drop, 1], [this.water3.x, this.water3.z, 40 + T.drop + 1.35, 0.55], [this.water3.x, this.water3.z, 40 + T.drop + 3.1, 0.7]); } s.fall = t >= T.water && t < T.drop ? 1.25 * (1 - ((t - (T.drop - 0.5)) / 0.5) ** 2) * (t > T.drop - 0.5 ? 1 : 0) + (t <= T.drop - 0.5 ? 1.25 : 0) : -1; s.fallAt.copy(this.water3);
    const k = clamp((t - T.water) / 0.01); this.stage.look({ exposure: t >= T.water ? 1.7 : t >= T.hand ? 1.15 : 1, letterbox: 0.1, black: Math.max(1 - smooth(T.lake - 0.2, T.lake + 1.4, t), this.dipK()), bloom: 1 + 0.4 * k });
    const under = smooth(T.light - 0.10, T.light + 0.10, t), v = clamp((t - T.light) / (T.still - T.light)), run = 1 - (1 - v) ** 2.6; this.bridge.attach(r.fx); this.bridge.set([0.36 + 2.1 * (1 - smooth(0.0, 0.86, v)) ** 2.2, 0.0045 + 0.02 * (1 - v), under * (0.5 + 1.6 * smooth(0.25, 1, v)), 1 - v], [run * 2.1, 0.34 * (1 - v) ** 1.6, under * (1 - smooth(0.86, 1, v)), under]);
  }

  // ------------------------------------------------------------------ the void
  private set3: { eye: THREE.Vector3; c0: THREE.Vector3; c1: THREE.Vector3; aim1: THREE.Vector3; path: THREE.CatmullRomCurve3; tear: number; yaw: number; pitch: number; hit: THREE.Vector2; ring: number; width: number; deep: boolean } | null = null; private setFor: Realm | null = null;
  /** lay the scene out around whatever Deep there is: the Eye sits in the bowl of the U */
  private layout(r: Realm) {
    if (this.set3 && this.setFor === r) return this.set3; const x = r as any, deep = r.id === 'deep'; const S = deep ? r.spawn.position.clone() : new THREE.Vector3(0, 400, 0); const eye: THREE.Vector3 = deep ? (r.gates.find(g => g.to === 'eye')?.position ?? x.eyePosition ?? new THREE.Vector3(620, 1400, -5400)).clone() : new THREE.Vector3(0, 400 + 900, -5600); const up = new THREE.Vector3(0, 1, 0);
    const c0 = S.clone().add(new THREE.Vector3(0, 5, 0)); const f = eye.clone().sub(c0).normalize(), right = f.clone().cross(up).normalize(), u = right.clone().cross(f); c0.addScaledVector(f, -26); const width = 58, dist = 74, k = width / 4.918; const bowl = c0.clone().addScaledVector(f, dist); // the bowl lies on the line of sight
    const centre = bowl.clone().addScaledVector(right, -BOWL.x * k).addScaledVector(u, -BOWL.y * k); const c1 = c0.clone(), aim1 = centre.clone(); const go = f.clone(); const pts = [c0.clone().addScaledVector(f, -60).addScaledVector(right, -46).addScaledVector(u, 26), c0.clone().addScaledVector(f, -14).addScaledVector(right, -30).addScaledVector(u, 4), c0.clone().addScaledVector(f, 24).addScaledVector(right, -4).addScaledVector(u, -9), c0.clone().addScaledVector(f, 52).addScaledVector(right, 17).addScaledVector(u, -5), bowl.clone().addScaledVector(right, 2).addScaledVector(u, 1.0), bowl.clone().addScaledVector(go, 60).addScaledVector(right, -5), bowl.clone().addScaledVector(go, 150)]; const path = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); let best = 0, bd = 1e9; for (let i = 0; i <= 400; i++) { const d = path.getPointAt(i / 400, _a).distanceTo(bowl); if (d < bd) { bd = d; best = i / 400; } }
    const fov = 34, rs = x.eyeRadius ?? 185; const ring = Math.tan(Math.asin(clamp((2.598 * rs) / c0.distanceTo(eye)))) / Math.tan((fov / 2) * D2R); this.setFor = r; return (this.set3 = { eye, c0, c1, aim1, path, tear: best, yaw: Math.atan2(-f.x, -f.z), pitch: Math.asin(f.y), hit: new THREE.Vector2(BOWL.x, BOWL.y), ring, width, deep });
  }
  private void(t: number, dt: number) {
    const { ctx } = this.stage, r = ctx.realm!; const L = this.layout(r), c = this.stage.cam, x = r as any; if (r.id === 'night') { const s = ((r as Night).film ??= (r as Night).fresh()); s.clock = 40 + t; s.adapt = 1; s.wander.i = 0; s.meteor = -1; s.fall = -1; s.drops.length = 0; }
    const ig = track([T.DROP, 0], [T.DROP + 0.18, 0.35, 'out'], [T.DROP + 2.6, 1, 'out'])(t); if ('ignite' in x) { try { x.ignite = ig; } catch { /* read only */ } }
    // camera: dead still and centred on the Eye; the ignition pushes it back, then it opens towards the word and follows the rider through
    const w = ramp(T.DROP - 0.1, T.word + 3.2, 'soft')(t), chase = ramp(T.rider + 0.9, T.end, 'io')(t); const f = _a.subVectors(L.eye, L.c0).normalize(); c.pos.copy(L.c0).addScaledVector(f, -9 * ramp(T.DROP, T.DROP + 2.4, 'out')(t) - 1.2 * smooth(T.still, T.DROP, t) + 78 * chase * chase); _b.copy(L.c0).addScaledVector(f, 74); c.target.copy(_b).lerp(L.aim1, w * (1 - 0.7 * chase)); c.fov = 34 + 13 * w + 9 * chase; c.roll = 0.05 * Math.sin(chase * Math.PI); c.dof = 0; breathe(c, t, 0.35 * (t > T.DROP ? 1 : 0.12));
    const custom = L.deep && typeof x.titleShot === 'function' ? this.shotOf(x) : null; if (custom) { const s: CineState = { pos: _c.copy(c.pos), target: _d.copy(c.target), fov: c.fov, roll: c.roll }; try { custom(Math.max(0, t - T.still), s); const g = 1 - chase; c.pos.lerp(s.pos, g * 0); void g; } catch { /* keep ours */ } }
    // the rider, along the rings and through the word
    const u = pathU(t, L.tear); if (t >= T.rider) { const p = ctx.player; const u0 = clamp(u), P = L.path.getPointAt(u0, _c), Q = L.path.getPointAt(Math.min(1, u0 + 0.004), _d); const len = L.path.getLength(), sp = ((pathU(t + 0.02, L.tear) - u) / 0.02) * len; p.pos.copy(P); p.vel.subVectors(Q, P).normalize().multiplyScalar(clamp(sp, 0, 180)); p.fwd.copy(p.vel).normalize(); p.body.copy(P); if (dt === 0) p.prevPos.copy(P); if (!this.shown) { this.shown = true; p.prevPos.copy(P); ctx.rider.setVisible(true); ctx.rider.teleport(); } ctx.rig.yaw = L.yaw; ctx.rig.pitch = L.pitch; } else if (this.shown) { this.shown = false; ctx.rider.setVisible(false); }
    // the word
    const ti = this.title; ti.attach(r.fx); if (ti.ready) { _e.copy(L.c0).addScaledVector(f, -10); const z = _d.copy(L.aim1); ti.place({ pos: z.clone().sub(f), target: z }, 1, L.width); void _e; ti.set({ on: ramp(T.word, T.word + 2.3, 'out')(t), heat: track([T.word, 1.6], [T.word + 1.4, 1, 'out'], [T.rider, 0.28, 'io'], [T.tear - 0.15, 0.34], [T.tear + 0.02, 2.4], [T.tear + 1.4, 0.7, 'out'])(t), broken: t >= T.tear ? t - T.tear : -1, clock: t, fade: 1 - smooth(T.tear + 2.2, T.tear + 6, t), key: _b.set(0, 0, 0).addScaledVector(f, 1), hit: L.hit }); }
    // our own Eye when nobody has built one
    const v = clamp((t - T.still) / 1.6); this.bridge.attach(r.fx); if (L.deep) this.bridge.set([L.ring, 0.004, 1.9 * (1 - smooth(0, 1, v)), 0], [2.1, 0, 0, 1 - smooth(0, 0.5, v)]); else { _b.copy(L.eye); const cam = ctx.camera; const q = _b.project(cam); const k = 34 / c.fov; this.bridge.set([L.ring * k, 0.0035 + 0.004 * ig, 0.9 + 2.6 * ig * (1 + 1.2 * Math.exp(-Math.max(0, t - T.DROP) * 1.4) * (t > T.DROP ? 1 : 0)), 0], [2.1 + Math.max(0, t - T.DROP) * 0.006 + chase * chase * 0.16, 0.0004 + 0.03 * chase * (1 - chase), 0.10 + 0.25 * ig, 1], q.x * cam.aspect * (t > T.DROP ? 1 : 0), q.y * (t > T.DROP ? 1 : 0)); }
    this.stage.look({ exposure: 1, letterbox: 0.1 * (1 - ramp(T.give, T.end)(t)), black: this.dipK(), bloom: 1 });
  }
  private shown = false; private shot: ((t: number, s: CineState) => void) | null | undefined; private shotOf(x: any) { if (this.shot === undefined) { try { const s = x.titleShot(); this.shot = s && typeof s.eval === 'function' ? (t, st) => s.eval(t, st) : null; } catch { this.shot = null; } } return this.shot; }

  private dipK() { return this.dip < 0 ? 0 : this.jumpTo >= 0 ? smooth(0, 0.5, this.dip) : 1 - smooth(0, 0.7, this.dip); }
  update(dt: number) {
    if (this.dip >= 0) { this.dip += dt; if (this.jumpTo >= 0) { if (this.dip > (this.quick ? 1.1 : 0.55)) { const { stage } = this; stage.prepare('deep'); if (stage.settled('deep')) { if (stage.has('deep') && stage.ctx.realm?.id !== 'deep') { void stage.enter('deep'); } else { this.t = this.jumpTo; this.jumpTo = -1; this.dip = 0; this.quick = false; this.star.set(0); stage.cut(); } } } } else if (this.dip > 0.8) this.dip = -1; } super.update(this.jumpTo >= 0 && this.dip > 0.5 ? 0 : dt);
  }
  apply(t: number, dt: number) {
    const { stage } = this; if (!stage.ctx.realm) return; const star = !this.began && this.playing === false && t <= 0 ? 1 : (1 - smooth(T.out - 0.12, T.out + 0.5, t)) * (this.jumpTo >= 0 ? 1 - smooth(0.3, 0.8, this.dip) : 1) * (t <= T.out + 0.5 ? 1 : 0); this.star.set(star);
    if (t < T.still || (stage.has('deep') && stage.ctx.realm.id !== 'deep')) this.night(Math.min(t, T.still), dt); else this.void(t, dt); stage.lens(ramp(T.give, T.end, 'io')(t)); const last = this.last; this.last = t; if (stage.ctx.realm.id === 'night' || t < T.still + 0.2) for (const c of [T.hand, T.water, T.still]) if ((last < c) !== (t < c)) stage.cut();
  }
  private last = 0;
  /** after a jump: put the rider down without a streak */
  settle(t: number) { this.shown = false; this.apply(t, 0); if (t >= T.rider) { const p = this.stage.ctx.player; p.prevPos.copy(p.pos); this.stage.ctx.rider.setVisible(true); this.stage.ctx.rider.teleport(); } }
  finish() {
    const { ctx } = this.stage, r = ctx.realm!; if (r.id === 'night') { (r as Night).film = null; this.bridge.dispose(); this.title.dispose(); this.stage.look({}); this.stage.free(); ctx.player.frozen = false; ctx.player.teleport(r.spawn.position, r.spawn.yaw, r.spawn.speed, r.spawn.pitch); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); return; }
    if ('ignite' in (r as any)) try { (r as any).ignite = 1; } catch { /* fine */ } const L = this.layout(r), p = ctx.player; ctx.rider.setVisible(true); p.vel.copy(L.path.getTangentAt(1, _a)).multiplyScalar(Math.max(38, Math.min(60, p.vel.length()))); this.stage.look({}); this.bridge.dispose(); const ti = this.title; let k = 0; const drift = () => { k += 1 / 60; ti.set({ on: 1, heat: 0.7, broken: T.end - T.tear + k, clock: T.end + k, fade: Math.max(0, 1 - smooth(T.tear + 2.2, T.tear + 6, T.end + k)), hit: L.hit }); if (k < 4 && ctx.realm === r) requestAnimationFrame(drift); else ti.dispose(); }; if (ctx.shot) ti.dispose(); else drift();
  }
}
/** arc-length position of the rider: arrives slowly, tears through at T.tear, runs on */
const pathU = (t: number, tear: number) => { const x = (t - T.rider) / (T.tear - T.rider); return t <= T.rider ? 0 : x < 1 ? tear * (0.55 * x + 0.45 * x * x) : Math.min(1, tear + (tear * 1.45 * (t - T.tear)) / (T.tear - T.rider)); };
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
