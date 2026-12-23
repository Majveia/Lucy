import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Title } from './title';

/** Every moment of the opening, in seconds after the first touch. The voice and the score are cut to these. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, eye: 29.2, moving: 29.4, drift: 31.0, back: 32.6, touch: 35.2, fall: 36.1, ball: 36.35, drop: 38.1, bones: 38.9, means: 42.9, light: 44.1, open: 46.7, still: 47.6, asked: 49.8, come: 53.1, show: 54.6, DROP: 57.2, word: 57.2, rider: 60.4, tear: 63.1, burst: 63.86, cross: 64.45, end: 66.4 } as const;
const D2R = Math.PI / 180, C0 = 40, /** the colour of the light between two worlds */ LIGHT: [number, number, number] = [0.62, 0.42, 0.22]; /** the word: distance, height, width in metres */ const WORD = { z: -62, y: 13.5, w: 36.5 };

/**
 * One sky, one silhouette. The lens never leaves the first watcher: we see what she sees, over her shoulder, in her
 * eye, in the drop that falls from her finger, in the lake at her feet. The sky turns about the point she is looking
 * at (at Hadar the pole lies on the horizon) until it stops, and the dark in its middle is a ring that the lake
 * completes. Only when her voice hands over does the view lift off her shoulder and become flight.
 */
export class Intro extends Film {
  readonly name = 'intro'; readonly duration = T.end; readonly title: Title; private began = false; private dip = -1; private jumpTo = -1; private quick = false;
  constructor(stage: Stage, private star: LoneStar) {
    super(stage); const { ctx } = stage, a = ctx.audio; this.title = new Title(ctx); void this.title.build(); const say = (at: number, id: string) => this.cue(at, () => stage.say(id));
    say(T.dark, 'intro_1'); say(T.stood, 'intro_2'); say(T.up, 'intro_3'); say(T.name, 'intro_4'); say(T.only, 'intro_5'); say(T.moving, 'intro_6'); say(T.bones, 'intro_7'); say(T.means, 'intro_8'); say(T.asked, 'intro_9'); say(T.come, 'intro_10'); say(T.show, 'intro_11');
    this.cue(0.05, () => { a.setRealm('night'); a.cue('intro.dark'); }); this.cue(T.lake, () => a.cue('intro.lake')); this.cue(T.ignite, () => a.cue('intro.stars')); this.cue(T.drift, () => a.cue('intro.moving')); this.cue(T.drop, () => a.cue('intro.ripple')); this.cue(T.light, () => a.cue('intro.plunge')); this.cue(T.still, () => a.cue('intro.eye')); this.cue(T.show, () => a.cue('intro.breath', { seconds: T.DROP - T.show }));
    this.cue(T.DROP - 0.02, () => { a.setRealm('deep'); a.cue('intro.drop'); ctx.rig.kick(0.4); ctx.input.rumble(0.5, 0.9, 500); }); this.cue(T.rider - 0.2, () => a.play('surge', { gain: 0.6 })); this.cue(T.tear, () => { a.cue('intro.tear'); ctx.hitStop(60); ctx.rig.kick(0.6); ctx.input.rumble(0.7, 1, 420); });
    this.cue(T.hand, () => stage.prepare('deep')); this.hold(T.DROP - 0.3, () => stage.settled('deep')); this.cue(T.cross, () => void stage.enter('deep')); this.hold(T.cross + 0.02, () => !stage.has('deep') || this.there());
  }
  /** first touch */
  begin(returning: boolean) { this.began = true; this.playing = true; this.t = 0; if (returning) { this.quick = true; this.jumpTo = T.DROP - 1.6; this.dip = 0; } }
  /** straight to her name; a second time straight to freedom */
  skip() { if (this.jumpTo >= 0 || this.t >= T.burst) return; this.jumpTo = this.t < T.DROP - 0.5 ? T.DROP - 1.0 : T.cross - 0.01; this.dip = 0; this.stage.prepare('deep'); }
  realmAt(t: number): RealmId { return t < T.cross ? 'night' : 'deep'; }

  // ------------------------------------------------------------------ the lens
  /** the shore: from the first glint to the whole sky */
  private shore = camera([
    { at: 0, pos: [0, 0.70, 10.6], target: [0, 1.553, 0], fov: 62 }, { at: T.lake, pos: [0, 0.70, 10.6], target: [0, 1.553, 0], fov: 62 }, { at: T.up, pos: [0, 0.71, 9.75], target: [0, 1.46, 0], fov: 62 }, { at: T.up + 1.0, pos: [0, 0.70, 9.55], target: [0, 1.55, 0], fov: 63 },
    { at: T.lit - 0.6, pos: [0, 0.60, 9.0], target: [0, 3.05, 0], fov: 72 }, { at: T.hand, pos: [0, 0.60, 8.95], target: [0, 3.12, 0], fov: 72 },
  ]);
  /** beside her: a face turned to its own hand, the hand on the heart of the galaxy */
  private beside = camera([
    { at: T.hand, pos: [-0.10, 0.80, 0.90], target: [0.10, 0.965, 0.0], fov: 31, focus: 0.92, dof: 0.26 }, { at: T.only - 1.6, pos: [-0.045, 0.797, 0.70], target: [0.178, 0.996, 0.0], fov: 29.5, focus: 0.74, dof: 0.26 }, { at: T.eye, pos: [-0.018, 0.800, 0.655], target: [0.186, 1.000, 0.0], fov: 28.5, focus: 0.69, dof: 0.26 },
  ]);
  /** the drop, and its twin that comes to meet it */
  private at3 = new THREE.Vector3(-0.9, 0, -1.6);
  /** one move, twenty-two seconds: the reflection, the turning sky, the ring, her shoulder */
  private take = camera([
    { at: T.drop, pos: [-0.34, 0.20, 3.05], target: [0.04, -0.86, 0], fov: 45 }, { at: T.bones + 1.9, pos: [-0.28, 0.23, 3.2], target: [0.04, -0.82, 0], fov: 45 }, { at: T.means, pos: [-0.16, 0.34, 3.95], target: [0.01, -0.30, 0], fov: 48 }, { at: T.light, pos: [-0.04, 0.48, 5.4], target: [0, 0.42, 0], fov: 54 },
    { at: T.light + 1.7, pos: [0, 0.62, 8.0], target: [0, 0.64, 0], fov: 65 }, { at: T.still, pos: [0, 0.66, 9.3], target: [0, 0.67, 0], fov: 68 }, { at: T.still + 1.6, pos: [0, 0.66, 9.2], target: [0, 0.67, 0], fov: 68 }, { at: T.come - 0.4, pos: [0, 0.72, 6.3], target: [0, 0.735, 0], fov: 61 }, { at: T.show + 0.3, pos: [0, 0.82, 3.7], target: [0, 0.84, 0], fov: 55 }, { at: T.DROP - 0.1, pos: [0, 0.935, 0.98], target: [0, 0.950, 0], fov: 50 }, { at: T.rider, pos: [0, 0.940, 0.90], target: [0, 0.957, 0], fov: 50 },
  ]);
  /** off her shoulder; height and pitch from here on belong to the visitor */
  private flight = camera([
    { at: T.rider, pos: [0, 0.940, 0.90], target: [0, 2.12, -62], fov: 50 }, { at: T.rider + 0.55, pos: [-0.10, 1.32, 0.5], target: [0, 3.2, -62], fov: 53 }, { at: T.rider + 1.15, pos: [-0.15, 2.3, -5.2], target: [0, 7.2, -62], fov: 58 }, { at: T.rider + 1.95, pos: [0.0, 5.6, -15.5], target: [0.2, 11.2, -64], fov: 60 }, { at: T.tear, pos: [0.2, 9.4, -30], target: [0.5, 12.9, -70], fov: 62 }, { at: T.tear + 0.55, pos: [0.6, 11.8, -45], target: [0.9, 13.6, -90], fov: 64 }, { at: T.tear + 0.95, pos: [0.9, 13.0, -60], target: [1.0, 14.4, -106], fov: 66 }, { at: T.end, pos: [1.0, 14.4, -86], target: [1.0, 15.4, -130], fov: 62 },
  ]);
  private line = camera([
    { at: T.rider, pos: [2.9, 0.9, 6.5], target: [0, 0, 0], fov: 1 }, { at: T.rider + 0.34, pos: [2.05, 0.36, -0.8], target: [0, 0, 0], fov: 1 }, { at: T.rider + 0.85, pos: [1.15, 0.34, -11], target: [0, 0, 0], fov: 1 }, { at: T.rider + 1.45, pos: [0.7, 0.62, -24], target: [0, 0, 0], fov: 1 }, { at: T.rider + 2.05, pos: [0.9, 4.6, -39.5], target: [0, 0, 0], fov: 1 }, { at: T.tear, pos: [1.35, 13.4, WORD.z], target: [0, 0, 0], fov: 1 }, { at: T.tear + 0.5, pos: [1.2, 13.9, -73], target: [0, 0, 0], fov: 1 }, { at: T.end + 0.3, pos: [1.0, 15.2, -108], target: [0, 0, 0], fov: 1 },
  ]);

  // ------------------------------------------------------------------ the night
  private k = {
    adapt: track([T.out + 0.9, 0], [T.lake + 0.8, 0.60, 'io'], [T.stood + 2.6, 0.85, 'io'], [T.up - 1.6, 1.15, 'io'], [T.ignite + 2, 1, 'io']), ign: track([T.ignite, 0], [T.lit, 1, 'line']), head: track([T.up - 0.35, 0.05], [T.up + 2.6, 1, 'soft'], [T.light, 0.9], [T.still + 1, 0.42, 'io'], [T.come - 0.9, 0.42], [T.come + 0.5, 0.18, 'io'], [T.show + 0.8, 0.2], [T.DROP - 0.3, 0.72, 'soft']),
    hand: track([T.hand - 0.7, 0], [T.only - 0.9, 1, 'soft'], [T.still + 1.2, 1], [T.come - 0.4, 0, 'soft'], [T.DROP - 0.9, 0], [T.DROP + 0.35, 0.92, 'soft']), look: track([T.up, 0], [T.hand - 0.2, 0], [T.hand, 26, 'hold'], [T.name + 2.5, 62, 'soft'], [T.eye - 0.02, 64], [T.eye, 0, 'hold'], [T.come - 0.7, 0], [T.come + 0.75, 78, 'soft'], [T.show + 0.6, 78], [T.DROP - 0.5, 14, 'soft'], [T.rider, 20]),
    r: track([T.open, 0.25], [T.still, 11.6, 'out'], [T.still + 3, 12.2, 'io'], [T.show, 15.6, 'io'], [T.DROP - 0.15, 21.6, 'in'], [T.DROP + 0.12, 23.6, 'out'], [T.DROP + 1.0, 22.6, 'io'], [T.rider, 23.0, 'io'], [T.tear, 41, 'in'], [T.tear + 0.55, 86, 'io'], [T.end, 150, 'io']),
    ring: track([T.open, 0], [T.open + 0.25, 2.2, 'out'], [T.still - 0.02, 2.6], [T.still + 1.4, 1.25, 'out'], [T.show, 1.0], [T.DROP - 0.12, 0.42, 'io'], [T.DROP + 0.05, 5.2, 'out'], [T.DROP + 1.1, 2.7, 'out'], [T.rider, 2.3], [T.tear + 0.5, 1.6]), fire: track([T.DROP - 0.02, 0], [T.DROP + 0.10, 1.5, 'out'], [T.DROP + 1.4, 0.85, 'out'], [T.rider, 0.8], [T.tear + 0.4, 0.4]),
    band: track([T.light, 1], [T.light + 0.8, 1.5, 'io'], [T.still, 1.0, 'io'], [T.show, 0.9], [T.DROP - 0.1, 0.5, 'io'], [T.DROP + 0.5, 0.26, 'out']), points: track([T.light, 1], [T.still + 0.4, 0.9], [T.DROP - 0.1, 0.7, 'io'], [T.DROP + 0.4, 0.30, 'out'], [T.rider + 1, 0.55]), turn: track([T.light - 0.25, 0], [T.light + 1.1, 1.25, 'in'], [T.still, Math.PI * 2, 'out']), trail: track([T.light, 0.0], [T.light + 1.3, 1.7, 'io'], [T.open, 1.55], [T.still, 0, 'in']),
    wAz: track([T.eye, -30], [T.drift, -21, 'in'], [T.back, 2, 'io']), wAlt: track([T.eye, 27], [T.drift, 31, 'in'], [T.back, 40, 'io']),
  };
  private tip = new THREE.Vector3(); private v = new THREE.Vector3();
  private night(t: number, dt: number) {
    const { stage, k } = this, { ctx } = stage, r = ctx.realm as Night; const s: NightState = (r.film ??= r.fresh()), c = stage.cam; s.clock = C0 + t; s.adapt = k.adapt(t); s.ignite = k.ign(t); s.head = k.head(t); s.hand = k.hand(t); s.look = k.look(t); s.dawn = 0; s.gate = 0; s.meteor = (t - 24.4) / 0.7; s.fall = -1; s.mist = 1; s.drops.length = 0; s.breeze = t < T.hand ? 2.4 : 1.2; s.points = k.points(t); s.band = k.band(t);
    const by = t >= T.hand && t < T.eye, eye = t >= T.eye && t < T.back, behind = t >= T.back && t < T.ball, ball = t >= T.ball && t < T.drop; s.turned = by ? 70 : 0; s.palm = by ? 56 : 6; s.head = eye ? 0.30 : by ? 0.30 * s.head : s.head; if (behind || eye) s.look = 12; s.reach = by ? 0 : 1; s.offer = 0; if (eye) s.hand = 0; s.hold = smooth(T.asked + 0.8, T.come + 1.2, t); if (t > T.show) { s.offer = 1; s.reach = 0; s.palm = 20; } s.shine = by ? 1 : 0.6; s.gem.i = 0; s.bead3.r = 0; const her = r.her; let fov = 1, dof = 0;
    // sky: the arch sinks and closes around the point she is looking at while everything turns
    const turn = clamp((t - T.light) / (T.still - T.light)), close = smooth(0.15, 0.92, turn); s.turn.a = k.turn(t); s.turn.trail = k.trail(t); s.turn.m = smooth(T.light - 0.05, T.light + 0.5, t) * (1 - smooth(T.still - 0.16, T.still, t)); const near = smooth(T.come - 1, T.DROP, t); s.arch.tilt = 16 * (1 - close); s.arch.r = 49 - 21.5 * close + 16 * near; s.arch.k = 1 - 0.56 * close + 0.2 * near; s.arch.l0 = 24.15 + (264 - 24.15) * (s.turn.a / (Math.PI * 2)); s.hole.on = smooth(T.open, T.open + 0.3, t); s.hole.r = k.r(t); s.hole.ring = k.ring(t); s.hole.fire = k.fire(t); s.hole.mist = 1 + 0.9 * smooth(T.DROP, T.DROP + 0.4, t); s.glass = t < T.drop ? 0.2 : 0.5 + 0.06 * smooth(T.light - 1, T.still, t);
    s.bead.i = smooth(T.DROP + 0.5, T.DROP + 0.9, t) * (1 - smooth(T.rider - 0.10, T.rider + 0.06, t)); s.bead.a = -2.2 + (Math.PI + 2.2) * Math.pow(clamp((t - T.DROP - 0.5) / (T.rider - T.DROP - 0.5)), 1.6);
    // the first light: alone, just above her; it breathes, and so does its image in the water
    const w = s.wander; w.az = 0; w.alt = 4.6; w.i = (smooth(T.out + 1.0, T.lake + 0.5, t) * (1.6 + 0.8 * Math.sin((t - 6.15) * 1.85)) * (1 - 0.55 * smooth(T.ignite, T.lit, t))) * (t < T.hand ? 1 : 0);
    s.fill = by ? 1.25 : behind ? 1.0 : t < T.hand ? 0.45 : t < T.light ? 0.7 : 1; if (t < T.hand) this.shore(t, c);
    else if (by) { this.beside(t, c); dof = c.dof!; }
    else if (eye) { // so close that only the eye is left, and everything is in it
      her.pose(s); her.joint('head', this.v, _eye); const u = (t - T.eye) / (T.back - T.eye), al = (27 - 5 * u) * D2R, d = 0.165 - 0.016 * u; const g = her.joint('head', _a, _gaze).sub(this.v).normalize(), up = her.joint('head', _b, _brow).sub(this.v).normalize(), side = her.joint('head', _d, _temple).sub(this.v).normalize(); c.pos.copy(this.v).addScaledVector(g, Math.cos(al) * d).addScaledVector(side, Math.sin(al) * d).addScaledVector(up, -0.012); c.target.copy(this.v).addScaledVector(g, 0.0062).addScaledVector(side, 0.0012).addScaledVector(up, 0.0012); c.fov = 10.2; { const f = _k.subVectors(c.target, c.pos).normalize(), r0 = _e.crossVectors(f, _y).normalize(), u0 = _f.crossVectors(r0, f); c.roll = -0.9 * Math.atan2(up.dot(r0), up.dot(u0)); } c.focus = d - 0.0095; dof = c.dof = 0.16; s.fill = 1.15; s.shine = 1; w.az = k.wAz(t); w.alt = k.wAlt(t); w.i = 0.30 + 0.45 * smooth(T.drift - 0.2, T.back, t);
    } else if (behind) { // it comes to her hand
      const u = smooth(T.back, T.fall, t); her.pose(s); her.joint('M3R', this.tip, _tip); c.pos.set(0.03 + 0.07 * u, 0.80 - 0.03 * u, 1.02 - 0.14 * u); c.target.set(0.13 + 0.02 * u, 1.10 + 0.06 * u, -0.18); c.fov = 37; c.roll = 0; c.focus = c.pos.distanceTo(this.tip); dof = c.dof = 0.35; breathe(c, t, 0.14); const q = smooth(T.back - 0.3, T.touch, t), e = 1 - q, fall = Math.max(0, t - T.fall); const place = this.v.copy(this.tip); place.y += 0.030 - 0.5 * 9.8 * fall * fall * 0.8; const d = place.sub(c.pos).normalize(); w.az = Math.atan2(d.x, -d.z) / D2R - 21 * e * e - 6 * Math.sin(q * 3.1) * e; w.alt = Math.asin(d.y) / D2R + 13 * e + 5 * Math.sin(q * 3.1) * e; w.i = 1.5 + 2.0 * smooth(T.touch - 1.0, T.touch + 0.2, t); s.gem.p.copy(this.tip); s.gem.p.y += 0.030 - 0.5 * 9.8 * fall * fall * 0.8; s.gem.p.z -= 0.012; s.gem.i = 0.0016 * smooth(T.touch - 1.6, T.touch, t) * (1 + 0.12 * Math.sin(t * 5.1)); fov = 0;
    } else if (ball) { // the light has become water, and the night is in it
      const u = (t - T.ball) / (T.drop - T.ball), R = 0.0315, y = R + 0.0024 + 0.141 * (1 - u) ** 1.7; this.v.set(this.at3.x, y, this.at3.z); s.bead3.p.copy(this.v); s.bead3.r = R; s.bead3.s = 0.10 * Math.sin(u * 13) * (1 - 0.6 * u) + 0.02; c.pos.set(this.at3.x + 0.012, 0.0275 + 0.0625 * (1 - u) ** 1.3, this.at3.z + 0.405); c.target.set(this.at3.x, 0.0030 + (y + 0.006) * 0.80 * (1 - u) ** 0.8, this.at3.z); c.fov = 20; c.roll = 0; c.focus = 0.382; dof = c.dof = 0.5; w.az = -1.5; w.alt = 20; w.i = 2.4; s.gem.i = 1; s.gem.p.set(0, -50, 0); s.breeze = 0.15; fov = 0;
    } else if (t < T.rider) this.take(t, c); else this.flight(t, c);
    if (t >= T.drop && t < T.still + 6) { // rings, born where her finger's image touches the water
      const x = -0.26, z = 2.60; s.drops.push([x, z, C0 + T.drop, 0.46], [x, z, C0 + T.drop + 1.7, 0.22], [x, z, C0 + T.drop + 3.8, 0.34]); }
    if (t >= T.light - 0.9 && t < T.still) { w.alt = 0.55; w.i = 3.2 * smooth(T.light - 0.9, T.light + 0.4, t) * (1 + 1.2 * smooth(T.open - 0.5, T.open, t)) * (1 - smooth(T.open, T.open + 0.35, t)); }
    if (t >= T.tear + 0.2) { const u = clamp((t - T.tear - 0.2) / (T.cross - T.tear - 0.2)); w.az = 0.6; w.alt = Math.asin(clamp((this.rs.pos.y + 1.2 - c.pos.y) / Math.max(6, c.pos.z - this.rs.pos.z))) / D2R * 0.8 + 1.5; w.i = 0.8 + 5.5 * u ** 1.5; }
    if (fov) breathe(c, t, t < T.hand ? 0.6 : by || eye ? 0.14 : t < T.light ? 0.10 : t < T.rider ? 0.05 : 0.2); c.dof = dof;
    const ex = by ? 1.12 : eye ? 1.7 : behind ? 1.1 : ball ? 1.25 : t >= T.drop && t < T.light ? 1.3 - 0.3 * smooth(T.means, T.light, t) : 1; stage.look({ exposure: ex, letterbox: 0.1, black: Math.max(1 - smooth(T.out + 0.8, T.lake + 0.4, t), this.dipK()), bloom: t > T.DROP ? 1.15 : 1 });
    if (t >= T.burst) stage.burst((t - T.burst) / (T.cross - T.burst), false, LIGHT); else if (this.lit) stage.burst(0, true); this.lit = t >= T.burst; this.ride(t, dt, s); const ti = this.title; ti.attach(r.fx); if (ti.ready) { ti.place({ pos: _a.set(0, WORD.y, WORD.z + 1), target: _b.set(0, WORD.y, WORD.z) }, 1, WORD.w); ti.set({ on: t < T.word ? 0 : 1, heat: track([T.word, 1.9], [T.word + 0.9, 0.42, 'out'], [T.rider, 0.12, 'io'], [T.tear - 0.12, 0.2], [T.tear + 0.02, 1.6], [T.tear + 1.0, 0.8, 'out'])(t), broken: t >= T.tear ? t - T.tear : -1, clock: t, fade: smooth(T.word - 0.001, T.word + 0.10, t) * (1 - smooth(T.cross - 0.15, T.cross, t)), key: _k.set(0, 0, -1), hit: _h }); }
  }
  /** the visitor: past her shoulder, over the water, up and through the name */
  private lit = false; private shown = false; private rs: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 1, roll: 0 };
  private ride(t: number, dt: number, s: NightState) {
    const { ctx } = this.stage, p = ctx.player; if (t < T.rider) { if (this.shown) { this.shown = false; ctx.rider.setVisible(false); } return; } const S = this.rs; this.line(t + 0.02, S); _b.copy(S.pos); this.line(t, S); _d.subVectors(_b, S.pos).multiplyScalar(50); p.pos.copy(S.pos); p.vel.copy(_d); const v = p.vel.length(); if (v > 0.5) p.fwd.copy(p.vel).divideScalar(v); p.body.copy(p.pos); if (dt === 0) p.prevPos.copy(p.pos); if (!this.shown) { this.shown = true; p.prevPos.copy(p.pos); ctx.rider.setVisible(true); ctx.rider.teleport(); } ctx.rig.yaw = 0; ctx.rig.pitch = 0.05;
    // his wake: a ring for every length of water he crossed
    for (let i = 0; i < 9; i++) { const q = T.rider + 0.55 + i * 0.11; if (q > t) break; this.line(q, S); if (S.pos.y < 1.7) s.drops.push([S.pos.x, S.pos.z, C0 + q, 0.9]); }
  }

  private dipK() { return this.dip < 0 ? 0 : this.jumpTo >= 0 ? smooth(0, 0.5, this.dip) : 1 - smooth(0, 0.7, this.dip); }
  update(dt: number) {
    if (this.dip >= 0) { this.dip += dt; if (this.jumpTo >= 0) { if (this.dip > (this.quick ? 1.1 : 0.55)) { const { stage } = this; stage.prepare('deep'); if (stage.settled('deep')) { this.t = this.jumpTo; this.jumpTo = -1; this.dip = this.t >= T.cross - 0.1 ? -1 : 0; this.quick = false; this.star.set(0); stage.cut(); } } } else if (this.dip > 0.8) this.dip = -1; } super.update(this.jumpTo >= 0 && this.dip > 0.5 ? 0 : dt);
  }
  private last = 0;
  apply(t: number, dt: number) {
    const { stage } = this, r = stage.ctx.realm; if (!r) return; const star = !this.began && !this.playing && t <= 0 ? 1 : (1 - smooth(T.out - 0.12, T.out + 0.5, t)) * (this.jumpTo >= 0 ? 1 - smooth(0.3, 0.8, this.dip) : 1); this.star.set(star);
    if (r.id === 'night' && (t < T.cross || stage.has('deep'))) { stage.lens(0); this.night(Math.min(t, T.cross), dt); } else if (this.free || r.id === 'night' || this.there()) this.beyond(t, dt); else { stage.burst(1, false, LIGHT); stage.ctx.player.frozen = true; }
    const last = this.last; this.last = t; for (const c of [T.hand, T.eye, T.back, T.ball, T.drop]) if ((last < c) !== (t < c)) stage.cut();
  }
  /** the engine keeps the last picture on the screen while a world warms up; nobody may start flying behind it */
  private there() { const { stage } = this; return stage.ctx.realm?.id === 'deep' && !stage.engine?.hold; }
  /** the light opens again, and he is already flying: from here on the hands on the controls are the visitor's */
  private free = false; get steering() { return this.t >= T.cross; }
  private beyond(t: number, dt: number) {
    const { stage } = this, { ctx } = stage, r = ctx.realm!, p = ctx.player, q = Math.max(0, t - T.cross), S = r.spawn, v = Math.max(S.speed, 24); if (r.id === 'night') (r as Night).film = null;
    if (!this.free) { this.free = true; this.title.set({ on: 0, heat: 0, broken: -1, clock: 0 }); stage.free(); p.frozen = false; ctx.input.enabled = true; p.teleport(S.position, S.yaw, v, S.pitch); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
    if (ctx.shot && dt === 0 && q > 0) { const f = _a.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); p.teleport(_b.copy(S.position).addScaledVector(f, v * q), S.yaw, v, S.pitch); ctx.rider.teleport(); ctx.rig.snap(); }
    if ('ignite' in r) try { (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); } catch { /* read only */ } const lit = stage.burst(1 - clamp((q - 0.12) / 1.7), true, LIGHT); stage.look({ letterbox: 0.1 * (1 - smooth(0.2, 1.7, q)), black: lit ? 0 : 1 - smooth(0, 1.3, q) });
  }
  /** after a jump: put the rider down without a streak */
  settle(t: number) { this.shown = false; this.free = false; this.apply(t, 0); if (t >= T.rider && t < T.cross) { const p = this.stage.ctx.player; p.prevPos.copy(p.pos); this.stage.ctx.rider.teleport(); } }
  finish() {
    const { stage } = this, { ctx } = stage, r = ctx.realm!; if (!this.free) this.beyond(T.end, 0); this.title.dispose(); stage.burst(0, true); stage.look({}); let q = T.end - T.cross; if ('ignite' in r) stage.tails.push(dt => { q += dt; if (ctx.realm !== r) return false; (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); return q < 3.1; });
  }
}
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _gaze = new THREE.Vector3(0.0168 + 0.017, 0.9668, -0.0590 - 0.0985), _brow = new THREE.Vector3(0.0168, 1.0668, -0.0590), _temple = new THREE.Vector3(0.0168 + 0.0985, 0.9668, -0.0590 + 0.017), _h = new THREE.Vector2(0.19, 0), /** her right eye and the tip of her middle finger, in the pose she was carved in */ _eye = new THREE.Vector3(0.0168, 0.9668, -0.0590), _tip = new THREE.Vector3(0.1967, 0.2885, -0.0725); void damp;
