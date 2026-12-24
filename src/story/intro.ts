import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Title } from './title';

/** Every moment of the opening, in seconds after the first touch. The voice and the score are cut to these. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, eye: 29.2, moving: 29.4, drift: 31.0, back: 32.6, touch: 35.0, ball: 35.95, drop: 38.1, bones: 38.9, means: 42.9, light: 44.1, open: 46.7, still: 47.6, asked: 49.8, come: 53.1, show: 54.6, DROP: 57.2, word: 57.2, rider: 60.4, tear: 63.1, lamp: 63.42, burst: 64.1, cross: 64.5, end: 66.4 } as const;
const D2R = Math.PI / 180, C0 = 40, /** the colour of the light between two worlds */ LIGHT: [number, number, number] = [0.62, 0.42, 0.22]; /** the word: distance, height, width in metres */ const WORD = { z: -62, y: 13.5, w: 36.5 };

/**
 * One circle, one centre. The first star stands in the middle of the picture and stays there: the lens turns, the
 * star does not. It is the light between her face and her hand, the glint in her eye; it comes to her finger and
 * opens into a drop, the drop falls at her feet and the rings run outward from her, the sky turns about her and stops
 * as a ring that the lake completes, the ring burns behind her name and closes; and the light he flies into is the
 * star again. Her hand always reaches for it. She breathes, and the water breathes with her.
 *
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
    { at: T.hand, pos: [-0.10, 0.80, 0.90], target: [0.13, 0.985, 0.0], fov: 31, focus: 0.92, dof: 0.22 }, { at: T.only - 1.6, pos: [-0.045, 0.797, 0.70], target: [0.196, 1.018, 0.0], fov: 29.5, focus: 0.74, dof: 0.22 }, { at: T.eye, pos: [-0.018, 0.800, 0.655], target: [0.206, 1.024, 0.0], fov: 28.5, focus: 0.69, dof: 0.22 },
  ]);
  /** the drop, and its twin that comes to meet it */
  private at3 = new THREE.Vector3(-0.9, 0, -1.6);
  /** one move, twenty-two seconds: the reflection, the turning sky, the ring, her shoulder */
  private take = camera([
    { at: T.drop, pos: [0, 0.42, 3.25], target: [0, 0.02, 0.1], fov: 49 }, { at: T.bones + 2.4, pos: [0, 0.44, 3.5], target: [0, 0.05, 0.1], fov: 49 }, { at: T.means, pos: [0, 0.48, 3.95], target: [0, 0.18, 0.05], fov: 51 }, { at: T.light, pos: [0, 0.55, 4.8], target: [0, 0.50, 0], fov: 56 },
    { at: T.light + 1.6, pos: [0, 0.61, 5.7], target: [0, 0.62, 0], fov: 64 }, { at: T.still, pos: [0, 0.65, 6.0], target: [0, 0.66, 0], fov: 67 }, { at: T.still + 1.6, pos: [0, 0.65, 5.92], target: [0, 0.66, 0], fov: 67 }, { at: T.come - 0.4, pos: [0, 0.71, 4.7], target: [0, 0.725, 0], fov: 61 }, { at: T.show + 0.3, pos: [0, 0.81, 2.95], target: [0, 0.83, 0], fov: 55 }, { at: T.DROP - 0.1, pos: [0, 0.935, 0.98], target: [0, 0.950, 0], fov: 50 }, { at: T.rider, pos: [0, 0.940, 0.90], target: [0, 0.957, 0], fov: 50 },
  ]);
  /** off her shoulder; height and pitch from here on belong to the visitor */
  private flight = camera([
    { at: T.rider, pos: [0, 0.940, 0.90], target: [0, 2.12, -62], fov: 50 }, { at: T.rider + 0.55, pos: [-0.10, 1.32, 0.5], target: [0, 3.2, -62], fov: 53 }, { at: T.rider + 1.15, pos: [-0.15, 2.3, -5.2], target: [0, 7.2, -62], fov: 58 }, { at: T.rider + 1.95, pos: [-0.25, 5.6, -15.5], target: [-0.6, 11.2, -64], fov: 60 }, { at: T.tear, pos: [-0.75, 9.9, -36], target: [-0.95, 13.0, -76], fov: 62 }, { at: T.tear + 0.5, pos: [-0.95, 12.4, -59], target: [-1.0, 14.4, -100], fov: 64 }, { at: T.tear + 0.9, pos: [-0.95, 13.9, -76], target: [-0.95, 15.0, -118], fov: 64 }, { at: T.end, pos: [-0.8, 15.4, -152], target: [-0.8, 16.2, -190], fov: 62 },
  ]);
  private line = camera([
    { at: T.rider, pos: [2.9, 0.9, 6.5], target: [0, 0, 0], fov: 1 }, { at: T.rider + 0.34, pos: [2.05, 0.36, -0.8], target: [0, 0, 0], fov: 1 }, { at: T.rider + 0.85, pos: [1.15, 0.34, -11], target: [0, 0, 0], fov: 1 }, { at: T.rider + 1.45, pos: [0.1, 0.62, -24], target: [0, 0, 0], fov: 1 }, { at: T.rider + 2.05, pos: [-0.75, 4.6, -39.5], target: [0, 0, 0], fov: 1 }, { at: T.tear, pos: [-1.06, 13.4, WORD.z], target: [0, 0, 0], fov: 1 }, { at: T.tear + 0.5, pos: [-1.0, 13.6, -75], target: [0, 0, 0], fov: 1 }, { at: T.tear + 0.9, pos: [-0.95, 13.9, -86], target: [0, 0, 0], fov: 1 }, { at: T.end + 0.3, pos: [-0.8, 15.0, -162], target: [0, 0, 0], fov: 1 },
  ]);

  // ------------------------------------------------------------------ the night
  private k = {
    adapt: track([T.out + 0.6, 0], [T.lake + 0.6, 1.05, 'io'], [T.stood + 2.6, 1.15, 'io'], [T.up - 1.6, 1.2, 'io'], [T.ignite + 2, 1, 'io']), ign: track([T.ignite, 0], [T.lit, 1, 'line']), head: track([T.up - 0.35, 0.05], [T.up + 2.6, 1, 'soft'], [T.light, 0.9], [T.still + 1, 0.42, 'io'], [T.come - 0.9, 0.42], [T.come + 0.5, 0.18, 'io'], [T.show + 0.8, 0.2], [T.DROP - 0.3, 0.72, 'soft']),
    hand: track([T.hand - 0.7, 0], [T.only - 0.9, 1, 'soft'], [T.still + 1.2, 1], [T.come - 0.4, 0, 'soft'], [T.DROP - 0.9, 0], [T.DROP + 0.35, 0.92, 'soft']), look: track([T.up, 0], [T.hand - 0.2, 0], [T.hand, 26, 'hold'], [T.name + 2.5, 62, 'soft'], [T.eye - 0.02, 64], [T.eye, 0, 'hold'], [T.come - 0.7, 0], [T.come + 0.75, 78, 'soft'], [T.show + 0.6, 78], [T.DROP - 0.5, 14, 'soft'], [T.rider, 20]),
    r: track([T.open, 0.25], [T.still, 11.6, 'out'], [T.still + 3, 12.2, 'io'], [T.show, 15.6, 'io'], [T.DROP - 0.15, 21.6, 'in'], [T.DROP + 0.12, 23.6, 'out'], [T.DROP + 1.0, 22.6, 'io'], [T.rider, 23.0, 'io'], [T.tear, 41, 'in'], [T.tear + 0.55, 86, 'io'], [T.end, 150, 'io']),
    ring: track([T.open, 0], [T.open + 0.25, 2.2, 'out'], [T.still - 0.02, 2.6], [T.still + 1.4, 1.25, 'out'], [T.show, 1.0], [T.DROP - 0.12, 0.42, 'io'], [T.DROP + 0.05, 5.2, 'out'], [T.DROP + 1.1, 2.7, 'out'], [T.rider, 2.3], [T.tear + 0.5, 1.6]), fire: track([T.DROP - 0.02, 0], [T.DROP + 0.10, 1.5, 'out'], [T.DROP + 1.4, 0.85, 'out'], [T.rider, 0.8], [T.tear + 0.4, 0.4]),
    band: track([T.light, 1], [T.light + 0.8, 1.5, 'io'], [T.still, 1.0, 'io'], [T.show, 0.9], [T.DROP - 0.1, 0.5, 'io'], [T.DROP + 0.5, 0.26, 'out']), points: track([T.light, 1], [T.still + 0.4, 0.9], [T.DROP - 0.1, 0.7, 'io'], [T.DROP + 0.4, 0.30, 'out'], [T.rider + 1, 0.55]), turn: track([T.light - 0.25, 0], [T.light + 1.1, 1.25, 'in'], [T.still, Math.PI * 2, 'out']), trail: track([T.light, 0.0], [T.light + 1.3, 1.7, 'io'], [T.open, 1.55], [T.still, 0, 'in']),
    wAz: track([T.eye, -30], [T.drift, -21, 'in'], [T.back, 2, 'io']), wAlt: track([T.eye, 27], [T.drift, 31, 'in'], [T.back, 40, 'io']),
  };
  private tip = new THREE.Vector3(); private v = new THREE.Vector3();
  private night(t: number, dt: number) {
    const { stage, k } = this, { ctx } = stage, r = ctx.realm as Night; const s: NightState = (r.film ??= r.fresh()), c = stage.cam; s.clock = C0 + t; s.adapt = k.adapt(t); s.ignite = k.ign(t); s.head = k.head(t); s.hand = k.hand(t); s.look = k.look(t); s.dawn = 0; s.gate = 0; s.meteor = (t - 24.4) / 0.7; s.fall = -1; s.mist = 1; s.drops.length = 0; s.breeze = t < T.hand ? 2.4 : 1.2; s.points = k.points(t); s.band = k.band(t);
    const by = t >= T.hand && t < T.eye, eye = t >= T.eye && t < T.back, behind = t >= T.back && t < T.ball, ball = t >= T.ball && t < T.drop; s.turned = by ? 70 : 0; s.palm = by ? 56 : 6; s.head = eye ? 0.30 : by ? 0.30 * s.head : s.head; if (behind || eye) s.look = 12; s.reach = by ? 0 : 1; s.offer = 0; if (eye) s.hand = 0; s.hold = smooth(T.asked + 0.8, T.come + 1.2, t); if (t > T.show) { s.offer = 1; s.reach = 0; s.palm = 20; } s.shine = by ? 1 : 0.6; s.fill = by ? 1.25 : behind ? 1.0 : t < T.hand ? 0.45 : t < T.light ? 0.7 : 1; s.gem.i = 0; s.bead3.r = 0; const her = r.her; let dof = 0;
    // sky: the arch sinks and closes around the point she is looking at while everything turns
    const turn = clamp((t - T.light) / (T.still - T.light)), close = smooth(0.15, 0.92, turn); s.turn.a = k.turn(t); s.turn.trail = k.trail(t); s.turn.m = smooth(T.light - 0.05, T.light + 0.5, t) * (1 - smooth(T.still - 0.16, T.still, t)); const near = smooth(T.come - 1, T.DROP, t); s.arch.tilt = 16 * (1 - close); s.arch.r = 49 - 21.5 * close + 16 * near; s.arch.k = 1 - 0.56 * close + 0.2 * near; s.arch.l0 = 24.15 + (264 - 24.15) * (s.turn.a / (Math.PI * 2)); s.hole.on = smooth(T.open, T.open + 0.3, t); s.hole.r = k.r(t); s.hole.ring = k.ring(t); s.hole.fire = k.fire(t); s.hole.mist = 1 + 0.9 * smooth(T.DROP, T.DROP + 0.4, t); s.glass = t < T.drop ? 0.2 : 0.5 + 0.06 * smooth(T.light - 1, T.still, t);
    s.bead.i = smooth(T.DROP + 0.5, T.DROP + 0.9, t) * (1 - smooth(T.rider - 0.10, T.rider + 0.06, t)); s.bead.a = -2.2 + (Math.PI + 2.2) * Math.pow(clamp((t - T.DROP - 0.5) / (T.rider - T.DROP - 0.5)), 1.6);
    // the first light: in the middle of the picture, wherever the lens turns; it breathes, and so does its image in the water
    const w = s.wander, breath = Math.sin((t - 6.15) * 1.85); w.i = smooth(T.out + 0.7, T.out + 1.5, t) * (1.6 + 0.7 * breath) * (1 - 0.35 * smooth(T.ignite, T.lit, t)); s.streak = 0.030 + 0.030 * smooth(T.ignite, T.lit - 2, t); s.visitor = 1 - 0.85 * smooth(T.tear - 0.2, T.tear + 0.3, t); s.lamp.i = 0; let centre = true;
    if (t < T.hand) this.shore(t, c);
    else if (by) { this.beside(t, c); dof = c.dof!; const g = smooth(T.name - 0.6, T.only + 0.6, t); w.i = 1.0 + 0.9 * g + 0.25 * breath; s.gem.p.copy(c.target); s.gem.i = 0.0040 * g * (1 + 0.10 * breath); }
    else if (eye) { // so close that only the eye is left, and everything is in it
      her.pose(s); her.joint('head', this.v, _eye); const u = (t - T.eye) / (T.back - T.eye), al = (27 - 5 * u) * D2R, d = 0.165 - 0.016 * u; const g = her.joint('head', _a, _gaze).sub(this.v).normalize(), up = her.joint('head', _b, _brow).sub(this.v).normalize(), side = her.joint('head', _d, _temple).sub(this.v).normalize(); c.pos.copy(this.v).addScaledVector(g, Math.cos(al) * d).addScaledVector(side, Math.sin(al) * d).addScaledVector(up, -0.012); c.target.copy(this.v).addScaledVector(g, 0.0093).addScaledVector(side, 0.0022).addScaledVector(up, 0.0006); c.fov = 10.2; { const f = _k.subVectors(c.target, c.pos).normalize(), r0 = _e.crossVectors(f, _y).normalize(), u0 = _f.crossVectors(r0, f); c.roll = -0.9 * Math.atan2(up.dot(r0), up.dot(u0)); } c.focus = d - 0.0095; dof = c.dof = 0.16; s.fill = 1.15; s.shine = 1;
      // where a star must stand so that its image in the wet eye lies in the middle of the picture
      centre = false; mirrored(c.pos, c.target, this.v, g, _k); const drift = 1 - smooth(T.drift - 0.1, T.back - 0.5, t); w.az = Math.atan2(_k.x, -_k.z) / D2R - 13 * drift; w.alt = clamp(Math.asin(_k.y) / D2R + 7 * drift, 3, 80); w.i = 0.30 + 0.40 * smooth(T.drift - 0.2, T.back, t);
    } else if (behind) { // it comes to her hand, or her hand to it
      const u = smooth(T.back, T.ball, t); her.pose(s); her.joint('M3R', this.tip, _tip); const near = smooth(T.back - 0.4, T.touch, t); c.pos.set(0.03 + 0.07 * u, 0.80 - 0.03 * u, 1.02 - 0.16 * u); c.target.copy(this.tip).add(_a.set(-0.055 * (1 - near), 0.205 - 0.171 * near, -0.012)); c.fov = 37 - 3 * u; c.roll = 0; c.focus = c.pos.distanceTo(this.tip); dof = c.dof = 0.30; w.i = 1.9 + 2.0 * smooth(T.touch - 1.2, T.touch + 0.3, t); s.gem.p.copy(c.target); s.gem.i = 0.0017 * near * (1 + 0.12 * breath);
    } else if (ball) { // the light has opened, and the night is in it; its twin rises to meet it
      const u = (t - T.ball) / (T.drop - T.ball), R = 0.0315, y = R + 0.0028 + 0.215 * (1 - u) ** 1.8, meet = smooth(0.42, 1, u), d = 0.485 + 1.15 * (1 - smooth(0, 0.62, u)) ** 2; this.v.set(this.at3.x, y, this.at3.z); s.bead3.p.copy(this.v); s.bead3.r = R; s.bead3.s = 0.09 * Math.sin(u * 13) * (1 - 0.6 * u) + 0.02; c.pos.set(this.at3.x + 0.006, 0.036 + 0.115 * (1 - u) ** 1.4, this.at3.z + d); c.target.set(this.at3.x, y * (1 - meet), this.at3.z); c.fov = 20; c.roll = 0; c.focus = d - 0.022; dof = c.dof = 0.42; w.az = -1.5; w.alt = 20; w.i = 2.0; s.gem.i = 1; s.gem.p.set(0, -50, 0); s.breeze = 0.9; s.glass = 0.02; s.streak = 0; centre = false; this.v.set(0, 0, 0);
    } else if (t < T.rider) this.take(t, c); else this.flight(t, c);
    if (t >= T.drop && t < T.still + 6) { s.drops.push([0, 0.34, C0 + T.drop, 1.1], [0, 0.34, C0 + T.drop + 1.7, 0.5], [0, 0.34, C0 + T.drop + 3.8, 0.7]); const q = t - T.drop; s.halo.x = 0; s.halo.z = 0.34; s.halo.r = 0.03 + 0.40 * q; s.halo.i = 1.3 * smooth(0, 0.15, q) * (1 - smooth(4.2, 7.0, q)); } else s.halo.i = 0; // the rings run outward from her, and the first one carries the light
    if (t < T.hand || (t >= T.drop && t < T.rider)) for (let i = 0, b0 = Math.floor((C0 + t) / 5.46) * 5.46; i < 3; i++) s.drops.push([0, 0.12, b0 - i * 5.46, 0.10]); // and with every breath a small one
    if (t >= T.drop) { w.i = 0; if (t >= T.light - 0.9 && t < T.still) { centre = false; w.az = 0; w.alt = 0.55; w.i = 3.2 * smooth(T.light - 0.9, T.light + 0.4, t) * (1 + 1.2 * smooth(T.open - 0.5, T.open, t)) * (1 - smooth(T.open, T.open + 0.35, t)); } }
    if (t >= T.tear + 0.1) { // the dark has a middle, and he is in front of it
      const P = this.rs; this.line(t, P); const k = smooth(T.tear + 0.1, T.tear + 0.7, t); _b.copy(P.pos).add(_a.set(0, 1.0, 0)); c.target.sub(c.pos).normalize().lerp(_a.subVectors(_b, c.pos).normalize(), k).normalize().multiplyScalar(40).add(c.pos); const f = _a.subVectors(c.target, c.pos).normalize(), q = t - T.lamp; s.lamp.az = Math.atan2(f.x, -f.z) / D2R; s.lamp.alt = Math.asin(f.y) / D2R; s.lamp.i = smooth(0, 0.12, q); s.lamp.r = 0.006 + 0.215 * smooth(0.02, 0.62, q) ** 1.5 + 1.3 * clamp((q - 0.62) / 0.5) ** 2.4; }
    if (centre) { const f = _a.subVectors(c.target, c.pos).normalize(); w.az = Math.atan2(f.x, -f.z) / D2R; w.alt = Math.asin(f.y) / D2R; }
    if (t < T.ball || t >= T.drop) breathe(c, t, t < T.hand ? 0.6 : by || eye || behind ? 0.10 : t < T.rider ? 0.05 : 0.2); c.dof = dof;
    const ex = by ? 1.12 : eye ? 1.7 : behind ? 1.1 : ball ? 1.25 : t >= T.drop && t < T.light ? 1.3 - 0.3 * smooth(T.means, T.light, t) : 1; stage.look({ exposure: ex, letterbox: 0.1, black: Math.max(1 - smooth(T.out + 0.45, T.out + 1.5, t), this.dipK()), bloom: t > T.DROP ? 1.15 : 1, saturation: 1 - 0.24 * smooth(T.rider - 0.4, T.rider, t) });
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
/** the direction in the sky whose image in her cornea lies where the lens looks: ray, sphere, the steeper front of the eye */
function mirrored(pos: THREE.Vector3, target: THREE.Vector3, eye: THREE.Vector3, axis: THREE.Vector3, out: THREE.Vector3) { const d = _e.subVectors(target, pos).normalize(), o = _f.subVectors(pos, eye), R = 0.0100, b = o.dot(d), q = b * b - o.lengthSq() + R * R; const h = -b - Math.sqrt(Math.max(q, 0)); const l = o.addScaledVector(d, h).normalize(); const an = Math.acos(clamp(l.dot(axis), -1, 1)), tg = l.addScaledVector(axis, -l.dot(axis)).normalize(), n = tg.multiplyScalar(Math.sin(an * 1.38)).addScaledVector(axis, Math.cos(an * 1.38)).normalize(); return out.copy(d).addScaledVector(n, -2 * d.dot(n)).normalize(); }
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _gaze = new THREE.Vector3(0.0168 + 0.017, 0.9668, -0.0590 - 0.0985), _brow = new THREE.Vector3(0.0168, 1.0668, -0.0590), _temple = new THREE.Vector3(0.0168 + 0.0985, 0.9668, -0.0590 + 0.017), _h = new THREE.Vector2(-0.142, 0), /** her right eye and the tip of her middle finger, in the pose she was carved in */ _eye = new THREE.Vector3(0.0168, 0.9668, -0.0590), _tip = new THREE.Vector3(0.1967, 0.2885, -0.0725); void damp;
