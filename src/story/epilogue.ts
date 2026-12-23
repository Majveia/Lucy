import * as THREE from 'three';
import type { RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { breathe } from './intro';
import { Title } from './title';

export const E = { silence: 0, lake: 2.6, night: 6.0, saw: 11.8, cross: 11.4, raise: 14.6, hand: 17.6, you: 24.6, hold: 25.8, dink: 30.4, marvel: 34.6, dawn: 33.5, meant: 39.6, title: 44.2, free: 51.0, end: 53.0 } as const;

/** The same night, from the other side of the light. */
export class Epilogue extends Film {
  readonly name = 'epilogue'; readonly duration = E.end; private title: Title; private steer = new THREE.Vector2(); private steerV = new THREE.Vector2(); /** the touch belongs to the star now, not to the skip */ get steering() { return this.t > E.cross && this.t < E.you; } private jump = false;
  constructor(stage: Stage, private star: LoneStar) {
    super(stage); const { ctx } = stage, a = ctx.audio; this.title = new Title(ctx); void this.title.build(); const say = (at: number, id: string) => this.cue(at, () => stage.say(id)); say(E.night, 'end_1'); say(E.saw, 'end_2'); say(E.you, 'end_3'); say(E.dink, 'end_4'); say(E.marvel, 'end_5'); say(E.meant, 'end_6');
    this.cue(0.02, () => { a.cue('end.silence'); }); this.hold(0.6, () => stage.ctx.realm?.id === 'night' || !stage.has('night')); this.cue(0.5, () => void stage.enter('night')); this.cue(E.lake, () => { a.setRealm('night'); a.cue('end.lake'); }); this.cue(E.cross, () => { a.play('shimmer', { gain: 0.35, rate: 0.7 }); }); this.cue(E.you - 0.5, () => a.cue('end.you')); this.cue(E.dawn, () => a.cue('end.dawn')); this.cue(E.title, () => a.cue('end.title'));
  }
  realmAt(): RealmId { return 'night'; }
  skip() { if (this.t < E.free - 1.5) { this.jump = true; this.t = E.free - 1.5; this.stage.cut(); } else this.t = E.end - 0.02; }
  private wide = camera([
    { at: 0, pos: [0, 0.70, 10.6], target: [0, 0.76, 0], fov: 62 }, { at: E.lake + 1, pos: [0, 0.70, 10.6], target: [0, 0.76, 0], fov: 62 }, { at: E.saw, pos: [0, 0.70, 9.9], target: [0, 1.35, 0], fov: 64 }, { at: E.hand, pos: [0, 0.62, 9.3], target: [0, 2.7, 0], fov: 70 },
  ]);
  private near = camera([
    { at: E.hand, pos: [-0.42, 0.70, 1.50], target: [0.06, 1.02, -0.10], fov: 40, focus: 1.6, dof: 0.6 }, { at: E.you - 0.4, pos: [-0.30, 0.74, 1.16], target: [0.10, 1.14, -0.16], fov: 38, focus: 1.3, dof: 0.7 }, { at: E.dink - 0.6, pos: [-0.27, 0.75, 1.08], target: [0.11, 1.17, -0.18], fov: 37, focus: 1.25, dof: 0.7 },
  ]);
  private dawnCam = camera([
    { at: E.dink - 0.6, pos: [0, 0.78, 7.4], target: [0, 1.25, 0], fov: 58 }, { at: E.meant, pos: [0, 0.92, 8.4], target: [0, 1.75, 0], fov: 60 }, { at: E.title, pos: [0, 1.25, 9.6], target: [0, 2.45, 0], fov: 60 }, { at: E.end, pos: [0, 1.7, 11.2], target: [0, 2.7, 0], fov: 60 },
  ]);
  private wi = track([E.cross - 0.4, 0.9], [E.cross + 1.5, 2.6], [E.you - 0.5, 3.2], [E.you + 0.7, 7.5, 'io'], [E.dink, 5], [E.title, 3.5], [E.free, 5]); private az = track([E.cross - 0.4, -40], [E.cross + 4, -20, 'in'], [E.hand, -6, 'line'], [E.you - 0.4, 19.5, 'out'], [E.dink - 0.6, 19.5], [E.meant, 18.5], [E.title + 3, 21.5, 'io'], [E.free, 4, 'io']); private alt = track([E.cross - 0.4, 13], [E.cross + 4, 26, 'in'], [E.hand, 31, 'line'], [E.you - 0.4, 27.5, 'out'], [E.dink - 0.6, 27.5], [E.meant, 28], [E.free, 9, 'io']); private dawnK = track([E.dawn, 0], [E.meant, 0.22, 'in'], [E.free, 0.62, 'io'], [E.end, 0.68]);
  apply(t: number, dt: number) {
    const { ctx } = this.stage, r = ctx.realm as Night | null; this.star.set(1 - smooth(E.lake - 0.9, E.lake - 0.1, t)); if (!r || r.id !== 'night') return; const s: NightState = (r.film ??= r.fresh());
    // the player holds the light
    if (dt > 0) { const i = ctx.input, on = this.steering ? 1 : 0; ctx.input.enabled = on > 0; const wx = on * clamp(i.move.x + i.look.x * -24, -1, 1), wy = on * clamp(i.move.y + i.look.y * 24, -1, 1); this.steerV.x += (wx * 9 - this.steerV.x) * damp(dt, 0.5); this.steerV.y += (wy * 6 - this.steerV.y) * damp(dt, 0.5); this.steer.addScaledVector(this.steerV, dt * (on ? 1 : 0)); this.steer.x = clamp(this.steer.x, -16, 16); this.steer.y = clamp(this.steer.y, -9, 12); const home = damp(dt, t > E.you - 1.6 ? 0.7 : 6); this.steer.multiplyScalar(1 - home); }
    const lk = smooth(8.8, 11, t); s.clock = 40 + 6.2 + (t - E.lake); s.adapt = smooth(E.lake, E.lake + 4.5, t); s.ignite = 1; s.head = lk; s.hand = track([E.raise, 0], [E.you - 0.2, 1, 'soft'], [E.dink - 0.6, 1], [E.meant + 2, 0.12, 'soft'])(t); s.dawn = this.dawnK(t); s.glass = 0.2; s.wander.i = t < E.cross - 0.4 ? 0.9 : this.wi(t); s.wander.az = this.az(t) + this.steer.x; s.wander.alt = this.alt(t) + this.steer.y; s.meteor = -1; s.fall = -1; s.drops.length = 0; s.mist = 1; s.gate = smooth(E.free - 1, E.end, t);
    const c = this.stage.cam; if (t < E.hand) this.wide(t, c); else if (t < E.dink - 0.6) this.near(t, c); else this.dawnCam(t, c); breathe(c, t, t < E.hand || t >= E.dink - 0.6 ? 0.6 : 0.14); this.stage.look({ exposure: t >= E.hand && t < E.dink - 0.6 ? 1.15 : 1, letterbox: 0.1 * (1 - ramp(E.free, E.end)(t)), black: this.jump ? 0 : 1 - smooth(E.lake - 0.1, E.lake + 1.8, t) });
    const ti = this.title; ti.attach(r.fx); if (ti.ready) { _t.set(0, 118, -420); ti.place({ pos: _p.set(0, 118, -419), target: _t }, 1, 250); ti.set({ on: ramp(E.title, E.title + 3.4, 'out')(t), heat: track([E.title, 1.2], [E.title + 2.5, 0.55, 'out'], [E.end, 0.3])(t), broken: -1, clock: t, fade: 1 - smooth(E.end - 0.2, E.end + 4, t), key: _p.set(0, -0.2, -1).normalize() }); }
    this.stage.lens(ramp(E.free, E.end, 'io')(t)); if (t < E.free) this.freed = false; else if (!this.freed && (dt > 0 || ctx.shot)) this.release(r); const last = this.last; this.last = t; for (const k of [E.hand, E.dink - 0.6]) if ((last < k) !== (t < k)) this.stage.cut();
  }
  private last = 0; private freed = false;
  /** the light comes down on the water and is the rider again */
  private release(r: Night) { this.freed = true; const { ctx } = this.stage, p = ctx.player; p.frozen = false; p.teleport(r.spawn.position, r.spawn.yaw, 12, 0); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
  settle() { /* nothing rides here */ }
  finish() { const { ctx } = this.stage, r = ctx.realm as Night | null; this.star.set(0); if (r?.id === 'night') { if (!this.freed) this.release(r); r.dawn = this.dawnK(E.end); r.film = null; r.awaken = 1; } this.stage.look({}); this.stage.free(); const ti = this.title; let k = 0; const fade = () => { k += 1 / 60; ti.set({ on: 1, heat: 0.3, broken: -1, clock: E.end + k, fade: Math.max(0, 1 - k / 7) }); if (k < 7 && ctx.realm === r) requestAnimationFrame(fade); else ti.dispose(); }; if (ctx.shot) ti.dispose(); else fade(); }
}
const _t = new THREE.Vector3(), _p = new THREE.Vector3();
