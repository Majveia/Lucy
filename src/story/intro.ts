import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Title } from './title';

/** Every moment of the opening, in seconds after the first touch. The voice and the score are cut to these. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, eye: 29.2, moving: 29.4, drift: 31.0, back: 32.6, ball: 35.7, drop: 38.1, bones: 38.9, means: 42.9, light: 44.1, open: 46.7, still: 47.6, asked: 49.8, leave: 50.2, held: 52.6, come: 53.1, close: 54.48, show: 54.6, fist: 56.2, night: 56.88, DROP: 57.2, word: 57.2, palm: 59.2, give: 60.3, tear: 62.7, sun: 62.95, him: 63.7, ridge: 63.8, burst: 64.9, cross: 65.35, end: 67.3 } as const;
/** whoever asked for less motion is not thrown through the ring: it opens round them */ const CALM = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const D2R = Math.PI / 180, C0 = 40, /** the colour of the light between two worlds */ LIGHT: [number, number, number] = [0.020, 0.0075, 0.0012]; /** the word: distance, height, width in metres */ const WORD = { z: -62, y: 13.5, w: 36.5 };

/**
 * One circle, one centre. The first star stands in the middle of the picture and stays there: the lens turns, the
 * star does not. It is the light between her face and her hand, the glint in her eye; it comes to her finger and
 * opens into a drop, the drop falls at her feet and the rings run outward from her, the sky turns about her and stops
 * as a ring that the lake completes, the ring burns behind her name and closes; and the light he flies into is the
 * star again. All the while her hand reaches for it from the same place in the picture. Once it goes into the middle
 * and covers the light: it bleeds between her fingers and five shadows run over the water towards us. When the hand
 * closes, that is the eclipse. When it opens, the light leaps out of it; at dawn it has a body. She breathes, and the
 * water breathes with her.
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
    this.cue(T.DROP - 0.02, () => { a.setRealm('deep'); a.cue('intro.drop'); ctx.rig.kick(0.4); ctx.input.rumble(0.5, 0.9, 500); }); this.cue(T.held - 0.4, () => a.play('shimmer', { gain: 0.10, rate: 0.6 })); this.cue(T.give, () => a.play('surge', { gain: 0.6 })); this.cue(T.him + 0.5, () => a.play('whoosh', { gain: 0.5 })); this.cue(T.tear, () => { a.cue('intro.tear'); ctx.hitStop(60); ctx.rig.kick(0.6); ctx.input.rumble(0.7, 1, 420); });
    this.cue(T.hand, () => stage.prepare('deep')); this.hold(T.leave - 0.1, () => stage.settled('deep')); this.cue(T.cross, () => { stage.burst(1, false, LIGHT); /* the engine keeps the last picture, the ring, until the next world stands */ void stage.enter('deep'); }); this.hold(T.cross + 0.02, () => !stage.has('deep') || this.there());
  }
  /** first touch */
  begin(returning: boolean) { this.began = true; this.playing = true; this.t = 0; if (returning) { this.quick = true; this.jumpTo = T.DROP - 0.7; this.dip = 0; } }
  /** straight to her name; a second time straight to freedom */
  skip() { if (this.jumpTo >= 0 || this.t >= T.burst) return; this.jumpTo = this.t < T.DROP - 0.5 ? T.DROP - 0.55 : T.cross - 0.01; this.dip = 0; this.stage.prepare('deep'); }
  realmAt(t: number): RealmId { return t < T.cross ? 'night' : 'deep'; }

  // ------------------------------------------------------------------ the lens
  /** the shore: from the first glint to the whole sky */
  private shore = camera([
    { at: 0, pos: [0, 0.70, 10.0], target: [0, 1.505, 0], fov: 62 }, { at: T.lake, pos: [0, 0.70, 10.0], target: [0, 1.505, 0], fov: 62 }, { at: T.up, pos: [0, 0.71, 8.3], target: [0, 1.36, 0], fov: 62 }, { at: T.up + 1.0, pos: [0, 0.70, 8.0], target: [0, 1.42, 0], fov: 63 },
    { at: T.lit - 0.6, pos: [0, 0.62, 5.8], target: [0, 2.05, 0], fov: 72 }, { at: T.hand, pos: [0, 0.62, 5.7], target: [0, 2.09, 0], fov: 72 },
  ]);
  /** the picture that returns: her face, a light, her hand. First a star stands between them, then a world, and in the end the hand goes in front of the light */
  private between = camera([{ at: T.back, pos: [-0.030, 0.905, 0.70], target: [0.204, 1.006, 0], fov: 31 }, { at: T.drop, pos: [-0.020, 0.965, 0.675], target: [0.206, 1.004, 0], fov: 30.5 }, { at: T.drop + 0.01, pos: [-0.060, 0.90, 0.78], target: [0.190, 1.012, 0], fov: 31 }, { at: T.close, pos: [-0.060, 0.90, 0.78], target: [0.190, 1.012, 0], fov: 31 }, { at: T.night, pos: [-0.036, 0.905, 0.71], target: [0.190, 1.012, 0], fov: 30 }]);
  /** her face, the light, her hand, the edge of the lake through the middle: and the hand goes in front of the light */
  private veil = camera([{ at: T.close, pos: [-0.030, 1.0, 0.80], target: [0.206, 1.0, 0.05], fov: 31 }, { at: T.night, pos: [-0.012, 1.0, 0.73], target: [0.206, 1.0, 0.05], fov: 30 }]);
  /** behind her: her back, her head, her hand beside them. The night changes in front of her, this picture does not */
  private hero = camera([{ at: T.night, pos: [0, 0.935, 0.985], target: [0, 0.950, 0], fov: 50 }, { at: T.give, pos: [0, 0.940, 0.90], target: [0, 0.957, 0], fov: 50 }]);
  /** beside her: a face turned to its own hand, the hand on the heart of the galaxy */
  private beside = camera([
    { at: T.hand, pos: [-0.10, 0.80, 0.90], target: [0.13, 0.985, 0.0], fov: 31, focus: 0.92, dof: 0.22 }, { at: T.only - 1.6, pos: [-0.045, 0.797, 0.70], target: [0.196, 1.018, 0.0], fov: 29.5, focus: 0.74, dof: 0.22 }, { at: T.eye, pos: [-0.018, 0.800, 0.655], target: [0.206, 1.024, 0.0], fov: 28.5, focus: 0.69, dof: 0.22 },
  ]);
  /** one move, nineteen seconds: the ring of light on the water, the turning sky, the ring that stands, the hand before the light */
  private take = camera([
    { at: T.drop, pos: [0, 0.42, 3.25], target: [0, 0.02, 0.1], fov: 49 }, { at: T.bones + 2.4, pos: [0, 0.44, 3.5], target: [0, 0.05, 0.1], fov: 49 }, { at: T.means, pos: [0, 0.48, 3.95], target: [0, 0.18, 0.05], fov: 51 }, { at: T.light, pos: [0, 0.55, 4.8], target: [0, 0.50, 0], fov: 56 },
    { at: T.light + 1.6, pos: [0, 0.61, 5.7], target: [0, 0.62, 0], fov: 64 }, { at: T.still, pos: [0, 0.65, 6.0], target: [0, 0.66, 0], fov: 67 }, { at: T.still + 1.6, pos: [0, 0.65, 5.92], target: [0, 0.66, 0], fov: 67 }, { at: T.leave + 0.6, pos: [0, 0.62, 5.5], target: [0, 0.66, 0], fov: 64 }, { at: T.held, pos: [0, 0.66, 5.1], target: [0, 0.60, 0], fov: 60 }, { at: T.close, pos: [0, 0.68, 4.75], target: [0, 0.58, 0], fov: 60 },
  ]);
  /** off her shoulder; height and pitch from here on belong to the visitor */
  private flight = camera([
    { at: T.give, pos: [0, 0.940, 0.90], target: [0, 1.99, -62], fov: 50 }, { at: T.give + 0.55, pos: [-0.12, 1.38, 0.3], target: [0, 3.6, -62], fov: 53 }, { at: T.give + 1.1, pos: [-0.2, 2.7, -5.8], target: [-0.2, 8.0, -62], fov: 57 }, { at: T.give + 1.75, pos: [-0.35, 6.3, -19.5], target: [-0.6, 11.6, -64], fov: 60 }, { at: T.tear, pos: [-0.75, 10.4, -37], target: [-0.95, 12.9, -78], fov: 61 }, { at: T.tear + 0.34, pos: [-0.85, 11.6, -57], target: [-0.5, 9.6, -100], fov: 57 }, { at: T.tear + 0.68, pos: [-0.35, 6.0, -79.5], target: [0, 3.4, -120], fov: 50 }, { at: T.ridge, pos: [0, 0.38, -93.8], target: [0, 0.78, -124.1], fov: 45 }, { at: T.burst, pos: [0, 0.38, -94.7], target: [0, 0.78, -124.4], fov: 44 }, { at: T.burst + 0.2, pos: [0, 0.46, -97.6], target: [0, 0.94, -127.6], fov: 45 }, { at: T.cross, pos: [0, 1.5, -128], target: [0, 1.95, -158], fov: 46 },
  ]);
  /** the light on its way back: low over the water, under the word, and up through the gap in it */
  private gift = path([[0, 0, 0, 0], [0.34, 0.44, 0.50, -4.6], [0.80, 0.26, 0.32, -15], [1.32, -0.10, 0.42, -30], [1.84, -0.72, 3.8, -46], [2.40, -1.06, 13.5, -62], [2.72, -0.8, 13.0, -84], [3.10, 0, 8.5, -118], [3.45, 0, 6.8, -170]]);
  /** the light on its way to her: out of the dark centre, across the lake, to her fingers */
  private come = path([[0, 0, 0.95, -150], [0.75, 0.02, 1.15, -34], [1.45, 0.05, 1.62, -8.5], [2.05, 0.09, 1.62, -2.1], [2.8, 0, 0, 0]]);
  /** the visitor: over the lake towards us, up the ridge beside her, past the lens */
  private line = path([[0, 0, 7.5, -210], [0.14, -0.06, 4.4, -150], [0.30, -0.30, 1.55, -118.5], [0.60, -0.52, 0.66, -107.4], [0.90, -0.84, 0.60, -101.6], [1.14, -1.18, 0.66, -97], [1.34, -1.7, 0.80, -92], [1.8, -2.8, 1.5, -78]]);

  // ------------------------------------------------------------------ the night
  private k = {
    adapt: track([T.out + 0.6, 0], [T.lake + 0.7, 1.75, 'io'], [T.stood + 2.6, 1.6, 'io'], [T.up - 1.6, 1.4, 'io'], [T.ignite + 2, 1, 'io']), ign: track([T.ignite, 0], [T.lit, 1, 'line']), head: track([T.up - 0.35, 0.05], [T.up + 2.6, 1, 'soft'], [T.light, 0.9], [T.still + 1, 0.42, 'io'], [T.come - 0.9, 0.42], [T.come + 0.5, 0.18, 'io'], [T.show + 0.8, 0.2], [T.DROP - 0.3, 0.72, 'soft']),
    hand: track([T.hand - 0.7, 0], [T.only - 0.9, 1, 'soft'], [T.back - 0.01, 1], [T.back, 0, 'hold'], [T.back + 0.3, 0], [T.back + 2.1, 0.92, 'soft'], [T.drop - 0.01, 0.92], [T.drop, 1, 'hold'], [T.night - 0.01, 1], [T.night, 0.92, 'hold']), look: track([T.up, 0], [T.hand - 0.2, 0], [T.hand, 26, 'hold'], [T.name + 2.5, 62, 'soft'], [T.eye - 0.02, 64], [T.eye, 12, 'hold'], [T.back, 12, 'hold'], [T.ball, 15], [T.drop, 4, 'hold'], [T.night, 13, 'hold'], [T.give, 20]),
    r: track([T.open, 0.25], [T.still, 11.6, 'out'], [T.leave, 12.2, 'io'], [T.held, 15.4, 'io'], [T.night - 0.01, 16.0], [T.night, 21.6, 'hold'], [T.DROP - 0.04, 22.0], [T.DROP + 0.12, 23.6, 'out'], [T.DROP + 1.0, 22.6, 'io'], [T.give, 23.0, 'io'], [T.tear, 41, 'in'], [T.tear + 0.35, 100, 'io'], [T.tear + 0.6, 170, 'io']),
    ring: track([T.open, 0], [T.open + 0.25, 2.2, 'out'], [T.still - 0.02, 2.6], [T.still + 1.4, 1.25, 'out'], [T.leave, 1.1], [T.held, 0.55, 'io'], [T.fist, 0.45], [T.night - 0.02, 0.05, 'io'], [T.DROP - 0.03, 0.05], [T.DROP + 0.05, 5.2, 'out'], [T.DROP + 1.1, 2.7, 'out'], [T.give, 2.3], [T.tear, 1.8], [T.tear + 0.3, 0, 'io']), fire: track([T.DROP - 0.02, 0], [T.DROP + 0.10, 1.5, 'out'], [T.DROP + 1.4, 0.85, 'out'], [T.give, 0.8], [T.tear, 0.6], [T.tear + 0.3, 0, 'io']),
    band: track([T.light, 1], [T.light + 0.8, 1.5, 'io'], [T.still, 1.0, 'io'], [T.leave, 0.95], [T.held, 0.34, 'io'], [T.fist, 0.28], [T.night - 0.02, 0.03, 'io'], [T.DROP - 0.03, 0.03], [T.DROP + 0.5, 0.26, 'out']), points: track([T.light, 1], [T.still + 0.4, 0.9], [T.leave, 0.9], [T.held, 0.42, 'io'], [T.night - 0.02, 0.06, 'io'], [T.DROP - 0.03, 0.06], [T.DROP + 0.4, 0.30, 'out'], [T.give + 1, 0.55]), turn: track([T.light - 0.25, 0], [T.light + 1.1, 1.25, 'in'], [T.still, Math.PI * 2, 'out']), trail: track([T.light, 0.0], [T.light + 1.3, 1.7, 'io'], [T.open, 1.55], [T.still, 0, 'in']),
    wAz: track([T.eye, -30], [T.drift, -21, 'in'], [T.back, 2, 'io']), wAlt: track([T.eye, 27], [T.drift, 31, 'in'], [T.back, 40, 'io']),
  };
  private v = new THREE.Vector3();
  private night(t: number, dt: number) {
    const { stage, k } = this, { ctx } = stage, r = ctx.realm as Night; const s: NightState = (r.film ??= r.fresh()), c = stage.cam, her = r.her; let dof = 0, centre = true, ex = 1;
    const by = t >= T.hand && t < T.eye, eye = t >= T.eye && t < T.back, behind = t >= T.back && t < T.drop, wide = t >= T.drop && t < T.close, near1 = t >= T.close && t < T.night, name = t >= T.night && t < T.tear, dawn = t >= T.tear + 0.05, hero = name || dawn, beside = by || behind || near1; const breath = Math.sin((t - 6.15) * 1.85);
    s.clock = C0 + t; s.adapt = k.adapt(t); s.ignite = k.ign(t); s.head = k.head(t); s.hand = k.hand(t); s.look = k.look(t); s.dawn = 0; s.gate = 0; s.meteor = (t - 24.4) / 0.7; s.fall = -1; s.mist = 1 + 1.6 * (1 - s.ignite); s.drops.length = 0; s.breeze = t < T.hand ? 2.4 : 1.2; s.points = k.points(t); s.band = k.band(t); s.streak = t >= T.back ? 0 : 0.030 + 0.030 * smooth(T.ignite, T.lit - 2, t); s.visitor = dawn ? 0.10 : 1; s.lamp.i = 0; s.halo.i = 0; s.core = 0; s.beam.i = 0; s.gem.i = 0; s.bead3.r = 0; s.ballGain = 1; s.glint = 0; s.hole.az = 0; s.hole.alt = 0; s.veil = null; s.fan.i = 0; s.cover = 0; s.fist = 0; s.at.set(0, 0, 0); s.shine = by ? 1 : 0.6; s.fill = by ? 1.25 : t < T.hand ? 0.45 : wide && t < T.light ? 0.7 : 1;
    // her: beside her the hand is held before her face; behind her it is always the same hand in the same place; far away it reaches for the sky
    s.turned = beside ? 70 : 0; s.palm = beside ? 56 : hero ? 20 : 4; s.reach = wide ? 1 : 0; s.offer = hero ? 1 : 0; s.hold = hero ? 1 : 0; if (by) s.head = 0.30 * s.head; if (behind || near1) { s.head = behind ? 0.22 : 0.10; s.look = 64; s.hand = 1; s.fill = 1.2; s.shine = 1; } if (eye) { s.head = 0.30; s.hand = 0; } if (hero) s.head = 0.72; if (dawn) { s.hand = 0.92; s.look = 6; }
    // sky: the arch sinks and closes around the point she is looking at while everything turns
    const turn = clamp((t - T.light) / (T.still - T.light)), close = smooth(0.15, 0.92, turn); s.turn.a = k.turn(t); s.turn.trail = k.trail(t); s.turn.m = smooth(T.light - 0.05, T.light + 0.5, t) * (1 - smooth(T.still - 0.16, T.still, t)); const near = smooth(T.come - 1, T.night, t); s.arch.tilt = 16 * (1 - close); s.arch.r = 49 - 21.5 * close + 16 * near; s.arch.k = 1 - 0.56 * close + 0.2 * near; s.arch.l0 = 24.15 + (264 - 24.15) * (s.turn.a / (Math.PI * 2)); s.hole.on = smooth(T.open, T.open + 0.3, t); s.hole.r = k.r(t); s.hole.ring = k.ring(t); s.hole.fire = k.fire(t); s.hole.mist = (1 + 0.9 * smooth(T.DROP, T.DROP + 0.4, t)) * (1 - 0.8 * smooth(T.leave, T.held, t) * (1 - smooth(T.night, T.DROP, t))) * (dawn ? 0 : 1); s.glass = t < T.drop ? 0.2 : 0.5 + 0.06 * smooth(T.light - 1, T.still, t);
    s.bead.i = smooth(T.DROP + 0.5, T.DROP + 0.9, t) * (1 - smooth(T.palm + 0.3, T.palm + 0.6, t)); s.bead.a = -2.2 + (Math.PI + 2.2) * Math.pow(clamp((t - T.DROP - 0.5) / (T.palm + 0.5 - T.DROP - 0.5)), 1.6);
    // the first light: in the middle of the picture, wherever the lens turns; it breathes, and so does its image in the water
    const w = s.wander; w.i = smooth(T.out + 0.7, T.out + 1.5, t) * (1.6 + 0.7 * breath) * (1 - 0.35 * smooth(T.ignite, T.lit, t));
    if (t < T.hand) this.shore(t, c);
    else if (by) { this.beside(t, c); dof = c.dof!; const g = smooth(T.name - 0.6, T.only + 0.6, t); w.i = 1.0 + 0.9 * g + 0.25 * breath; s.gem.p.copy(c.target); s.gem.i = 0.0040 * g * (1 + 0.10 * breath); ex = 1.12; }
    else if (eye) { // so close that only the eye is left, and everything is in it
      her.pose(s); her.joint('head', this.v, _eye); const u = (t - T.eye) / (T.back - T.eye), al = (27 - 5 * u) * D2R, d = 0.165 - 0.016 * u; const g = her.joint('head', _a, _gaze).sub(this.v).normalize(), up = her.joint('head', _b, _brow).sub(this.v).normalize(), side = her.joint('head', _d, _temple).sub(this.v).normalize(); c.pos.copy(this.v).addScaledVector(g, Math.cos(al) * d).addScaledVector(side, Math.sin(al) * d).addScaledVector(up, -0.012); c.target.copy(this.v).addScaledVector(g, 0.0093).addScaledVector(side, 0.0022).addScaledVector(up, 0.0006); c.fov = 10.2; { const f = _k.subVectors(c.target, c.pos).normalize(), r0 = _e.crossVectors(f, _y).normalize(), u0 = _f.crossVectors(r0, f); c.roll = -0.9 * Math.atan2(up.dot(r0), up.dot(u0)); } c.focus = d - 0.0095; dof = c.dof = 0.16; s.fill = 1.15; s.shine = 1; ex = 1.7;
      // where a star must stand so that its image in the wet eye lies in the middle of the picture
      centre = false; mirrored(c.pos, c.target, this.v, g, _k); const drift = 1 - smooth(T.drift - 0.1, T.back - 0.5, t); w.az = Math.atan2(_k.x, -_k.z) / D2R - 13 * drift; w.alt = clamp(Math.asin(_k.y) / D2R + 7 * drift, 3, 80); w.i = 0.30 + 0.40 * smooth(T.drift - 0.2, T.back, t);
    } else if (behind) { // it opens between her face and her hand; the night goes dark around the night that is in it
      this.between(t, c); const q = smooth(T.back + 0.4, T.ball, t), grow = smooth(T.ball - 0.1, T.ball + 1.5, t), dark = smooth(T.ball - 0.7, T.ball + 0.8, t); w.i = (1.9 + 0.25 * breath + 5.0 * q ** 2.2) * (1 - smooth(T.ball, T.ball + 0.25, t)); this.v.copy(c.target); this.v.y -= 4.9 * Math.max(0, t - T.drop + 0.13) ** 2; s.gem.p.copy(this.v); s.gem.i = 0.0042 + 0.004 * q ** 2 + 0.080 * grow; if (t > T.ball - 0.1) { s.bead3.p.copy(this.v); s.bead3.r = 0.003 + 0.108 * grow * (1 + 0.006 * breath); s.bead3.s = 0.035 * Math.sin((t - T.ball) * 7) * (1 - grow) + 0.012 * Math.sin(t * 2.1); } s.adapt = 1 - 0.93 * dark; s.ballGain = 1.35 / s.adapt; s.ballHer = 2.45; s.glint = 0.55 * dark; s.breeze = 0.4; s.fill = 1.2; dof = c.dof = 0.10; c.focus = 0.70; ex = 1.1; }
    else if (near1) this.veil(t, c);
    else if (wide) this.take(t, c); else if (t < T.give) this.hero(t, c); else this.flight(CALM ? Math.min(t, T.burst) : t, c); if (!eye) c.roll = 0;
    if (t < T.ignite) { const q = (t - 5.0) % 5.46; if (t > 5) { s.halo.x = 0; s.halo.z = 0.1; s.halo.r = 0.25 + 0.95 * q; s.halo.i = 0.55 * smooth(0, 0.5, q) * (1 - smooth(2.4, 5.0, q)); } }
    if (wide && t < T.still + 6) { s.drops.push([0, 0.34, C0 + T.drop, 1.1], [0, 0.34, C0 + T.drop + 1.7, 0.5], [0, 0.34, C0 + T.drop + 3.8, 0.7]); const q = t - T.drop; s.halo.x = 0; s.halo.z = 0.34; s.halo.r = 0.03 + 0.40 * q; s.halo.i = 1.3 * smooth(0, 0.15, q) * (1 - smooth(4.2, 7.0, q)); } // the rings run outward from her, and the first one carries the light
    if (t < T.hand || (wide && t < T.leave)) for (let i = 0, b0 = Math.floor((C0 + t) / 5.46) * 5.46; i < 3; i++) s.drops.push([0, 0.12, b0 - i * 5.46, 0.10]); // and with every breath a small one
    if (wide || near1 || name || dawn) { w.i = 0; if (t >= T.light - 0.9 && t < T.still) { centre = false; w.az = 0; w.alt = 0.55; w.i = 3.2 * smooth(T.light - 0.9, T.light + 0.4, t) * (1 + 1.2 * smooth(T.open - 0.5, T.open, t)) * (1 - smooth(T.open, T.open + 0.35, t)); } }
    // the light in her hand
    let at: ((age: number) => THREE.Vector3 | null) | null = null, gain = 1; if (near1) { // the hand goes in front of the light; it shines on her; it bleeds between her fingers; she closes them
      s.cover = smooth(T.close + 0.15, T.close + 1.10, t); s.fist = smooth(T.fist, T.night - 0.02, t); const L = this.palm.copy(c.target), out = 1 - smooth(T.fist + 0.16, T.night, t), fl = 1 + 0.05 * Math.sin(t * 5.3) + 0.03 * Math.sin(t * 8.7), full = 0.45 + 0.55 * s.cover; s.veil = this.gap.copy(c.pos).sub(L).normalize().multiplyScalar(0.040).add(L); s.veil.y += 0.034 * s.fist;
      at = () => L; gain = (0.55 + 0.9 * s.cover) * out * fl; s.beam.p.copy(L); s.beam.i = 1; s.fan.i = (0.5 + 1.1 * s.cover) * (1 - smooth(T.fist + 0.05, T.fist + 0.52, t)) * fl; s.fill = 1.2 - 0.75 * s.cover; s.fan.front = 0.22; s.fan.lake = 1.5; s.fan.spread = 1.5; s.gem.p.copy(L); s.gem.i = (0.185 * full * out * out + 0.050 * s.fist) * fl; s.adapt = 1 - 0.72 * s.cover; s.hole.mist = 0; const f = _a.subVectors(c.target, c.pos).normalize(); s.hole.az = Math.atan2(f.x, -f.z) / D2R; s.hole.alt = 0; s.hole.r = 13.3; s.hole.ring = 0.55 * (1 - 0.92 * smooth(T.close + 0.3, T.close + 1.2, t)); s.band = 0; s.points = 0.25 * (1 - s.cover); s.shine = 0.7; dof = c.dof = 0.06; c.focus = 0.76; }
    else if (wide && t >= T.leave) {
      s.cover = smooth(T.held - 1.2, T.held + 0.1, t); her.pose(s); const H = this.palm; her.joint('I2R', H).add(her.joint('R2R', _a)).multiplyScalar(0.5); H.y += 0.016 + 0.004 * Math.sin(t * 2.7); H.z -= 0.050; const q = t - T.leave; at = age => { const u = q - age; if (u < 0) return null; if (u >= 2.4) return this.p1.copy(H); this.come(u * 1.12, this.p1); const m = smooth(1.2, 2.4, u); return this.p1.lerp(H, m); }; const L = at(0)!; const out = 1; gain = out * (0.75 + 0.10 * Math.sin(t * 5.3) + 0.06 * Math.sin(t * 8.7)); s.beam.p.copy(L); s.beam.i = 1.6 * smooth(T.leave + 0.7, T.held, t) * out * (1 + 0.05 * Math.sin(t * 5.3)); s.gem.p.copy(L); s.gem.i = 0.030 * smooth(T.leave + 1.4, T.held, t) * out;
    } else if (t >= T.night && t < T.DROP + 0.7) { // behind her: a closed hand with a coal in it. It opens, and the ring stands there
      const held = 1 - smooth(T.DROP - 0.10, T.DROP + 0.34, t), go = smooth(T.DROP - 0.06, T.DROP + 0.03, t) * (1 - smooth(T.DROP + 0.05, T.DROP + 0.60, t)); s.fist = held; her.pose(s); const H = this.palm; her.joint('M1R', H).lerp(her.joint('R2R', _a), 0.5); H.z -= 0.012 + 0.03 * (1 - held); const fl = 1 + 0.07 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 14.3); s.gem.p.copy(H); s.gem.i = 0.190 * held * fl * (t < T.DROP ? 1 : 1 - smooth(T.DROP, T.DROP + 0.2, t)) + 0.075 * go; s.beam.p.copy(H); s.beam.i = 1.15 * held * fl * (t < T.DROP ? 1 : 0) + 0.5 * go; at = () => H; gain = 0.5 * go;
    } else if (t >= T.palm && t < T.sun + 0.6) { // it gathers in the open hand and leaps
      her.pose(s); const H = this.palm; her.joint('M1R', H).add(_a.set(0, 0.016, -0.034)); const q = t - T.give; at = age => { const u = q - age; if (u < 0) return age < 0.02 ? this.p1.copy(H) : null; this.gift(u, this.p1); return u < 0.34 ? this.p1.lerpVectors(H, _g.set(0.44, 0.50, -4.6), smooth(0, 0.34, u) * 0.4 + 0.6 * u / 0.34) : this.p1; }; const L = at(0)!; gain = 0.85 * smooth(T.palm, T.give, t) * (1 - smooth(T.sun + 0.2, T.sun + 0.6, t)); s.beam.p.copy(L); s.beam.i = 0.40 * smooth(T.palm + 0.2, T.give, t) * (1 - smooth(1.3, 1.9, q)); s.gem.p.copy(L); s.gem.i = 0.010 * smooth(T.palm, T.give, t) * (1 - smooth(0.05, 0.4, q)); for (let i = 0; i < 9; i++) { const u = 0.30 + i * 0.13; if (u > q) break; this.gift(u, _g); if (_g.y < 1.3) s.drops.push([_g.x, _g.z, C0 + T.give + u, 0.9]); }
    } r.trailOf(at, gain, near1 || t < T.DROP + 0.7 && t >= T.night ? 0.006 : t >= T.palm && t < T.give + 0.4 ? 0.010 + 0.075 * smooth(T.give, T.give + 0.4, t) : wide ? 0.030 + 0.055 * (1 - smooth(T.leave + 1.0, T.held, t)) : 0.085);
    if (dawn) { // the ridge, the sun behind it, her hand on its rim; out of its middle he comes
      const X = 0.70; s.at.set(X, (r.ground(_a.set(X, 0, RIDGE_Z))?.y ?? 0.5) - 0.012, RIDGE_Z); const f = _a.subVectors(c.target, c.pos).normalize(), q = t - T.tear - 0.05; s.lamp.az = Math.atan2(f.x, -f.z) / D2R; s.lamp.alt = Math.max(Math.asin(f.y) / D2R, 0.75 + 1.7 * (1 - smooth(0.25, 0.9, q))); s.lamp.i = 0.9 * smooth(0, 0.15, q); { const go = clamp((t - T.burst + 0.08) / (T.cross - T.burst + 0.08)); s.core = smooth(0.0, 0.95, go) * 0.965; s.lamp.r = 0.022 + 0.191 * smooth(0.05, 1.0, q) ** 1.2 + 0.030 * smooth(1.0, 2.2, q) + 0.085 * go * go; } s.gem.p.set(-0.4, 1.9, RIDGE_Z - 6.5); s.gem.i = 3.2 * smooth(0.3, 1.0, q); s.fill = 1; s.points = 0; s.band = 0; s.breeze = 1.6; centre = false; }
    if (centre) { const f = _a.subVectors(c.target, c.pos).normalize(); w.az = Math.atan2(f.x, -f.z) / D2R; w.alt = Math.asin(f.y) / D2R; }
    breathe(c, t, t < T.hand ? 0.6 : by || eye ? 0.10 : hero && t < T.give ? 0.03 : wide ? 0.05 : dawn && t > T.ridge ? 0.12 : 0.2); c.dof = dof; if (wide && t < T.light) ex = 1.3 - 0.3 * smooth(T.means, T.light, t);
    stage.look({ exposure: ex, letterbox: 0.1, black: Math.max(1 - smooth(T.out + 0.45, T.out + 1.5, t), this.dipK()), bloom: t > T.DROP ? 1.15 : t > T.held - 1 && t < T.DROP ? (t < T.night ? 1.5 : 2.1) : 1, saturation: 1 + 0.10 * smooth(T.sun, T.him, t) + 0.16 * smooth(T.close, T.close + 1, t) * (1 - smooth(T.night - 0.02, T.night, t)) });
     this.ride(t, dt); const ti = this.title; ti.attach(r.fx); if (ti.ready) { ti.place({ pos: _a.set(0, WORD.y, WORD.z + 1), target: _b.set(0, WORD.y, WORD.z) }, 1, WORD.w); ti.set({ on: t < T.word ? 0 : 1, heat: track([T.word, 1.9], [T.word + 0.9, 0.42, 'out'], [T.give, 0.12, 'io'], [T.tear - 0.12, 0.2], [T.tear + 0.02, 1.6], [T.tear + 1.0, 0.8, 'out'])(t), broken: t >= T.tear ? t - T.tear : -1, clock: t, fade: smooth(T.word - 0.001, T.word + 0.10, t) * (1 - smooth(T.tear + 0.9, T.tear + 1.3, t)), key: _k.set(0, 0, -1), hit: _h }); }
  }
  private palm = new THREE.Vector3(); private p1 = new THREE.Vector3(); private gap = new THREE.Vector3();
  /** the light has a body now: he comes out of the sun, over the water, up the ridge beside her, and past us */
  private shown = false;
  private ride(t: number, dt: number) {
    const { ctx } = this.stage, p = ctx.player; if (t < T.him) { if (this.shown) { this.shown = false; ctx.rider.setVisible(false); } return; } const u = t - T.him; this.line(u, p.pos); this.line(u + 0.02, _b); _d.subVectors(_b, p.pos).multiplyScalar(50); p.vel.copy(_d); const v = p.vel.length(); if (v > 0.5) p.fwd.copy(p.vel).divideScalar(v); p.body.copy(p.pos); if (dt === 0) p.prevPos.copy(p.pos); if (!this.shown) { this.shown = true; p.prevPos.copy(p.pos); ctx.rider.setVisible(true); ctx.rider.teleport(); } ctx.rig.yaw = Math.PI; ctx.rig.pitch = 0;
  }

  private dipK() { return this.dip < 0 ? 0 : this.jumpTo >= 0 ? smooth(0, 0.5, this.dip) : 1 - smooth(0, 0.7, this.dip); }
  update(dt: number) {
    if (this.dip >= 0) { this.dip += dt; if (this.jumpTo >= 0) { if (this.dip > (this.quick ? 1.1 : 0.55)) { const { stage } = this; stage.prepare('deep'); if (stage.settled('deep')) { this.t = this.jumpTo; this.jumpTo = -1; this.dip = this.t >= T.cross - 0.1 ? -1 : 0; this.quick = false; this.star.set(0); stage.cut(); } } } else if (this.dip > 0.8) this.dip = -1; } super.update(this.jumpTo >= 0 && this.dip > 0.5 ? 0 : dt);
  }
  private last = 0;
  apply(t: number, dt: number) {
    const { stage } = this, r = stage.ctx.realm; if (!r) return; const star = !this.began && !this.playing && t <= 0 ? 1 : (1 - smooth(T.out - 0.12, T.out + 0.5, t)) * (this.jumpTo >= 0 ? 1 - smooth(0.3, 0.8, this.dip) : 1); this.star.set(star);
    if (r.id === 'night' && (t < T.cross || stage.has('deep'))) { stage.lens(0); this.night(Math.min(t, T.cross), dt); } else if (this.free || r.id === 'night' || this.there()) this.beyond(t, dt); else { stage.burst(1, false, LIGHT); stage.ctx.player.frozen = true; }
    const last = this.last; this.last = t; for (const c of [T.hand, T.eye, T.back, T.drop, T.close, T.night]) if ((last < c) !== (t < c)) stage.cut();
  }
  /** the engine keeps the last picture on the screen while a world warms up; nobody may start flying behind it */
  private there() { const { stage } = this; return stage.ctx.realm?.id === 'deep' && !stage.engine?.hold; }
  /** the light opens again, and he is already flying: from here on the hands on the controls are the visitor's */
  private free = false; get steering() { return this.t >= T.cross; }
  private beyond(t: number, dt: number) {
    const { stage } = this, { ctx } = stage, r = ctx.realm!, p = ctx.player, q = Math.max(0, t - T.cross), S = r.spawn, v = Math.max(S.speed, 24); if (r.id === 'night') (r as Night).film = null;
    if (!this.free) { this.free = true; this.title.set({ on: 0, heat: 0, broken: -1, clock: 0 }); stage.free(); p.frozen = false; ctx.input.enabled = true; p.teleport(S.position, S.yaw, v, S.pitch); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
    if (ctx.shot && dt === 0 && q > 0) { const f = _a.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); p.teleport(_b.copy(S.position).addScaledVector(f, v * q), S.yaw, v, S.pitch); ctx.rider.teleport(); ctx.rig.snap(); }
    if ('ignite' in r) try { (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); } catch { /* read only */ } stage.burst(0, true); stage.look({ letterbox: 0.1 * (1 - smooth(0.2, 1.7, q)), exposure: 1 + 1.5 * (1 - smooth(0.0, 1.3, q)) }); /* the ring he flew through is the ring he comes out in front of */
  }
  /** after a jump: put the rider down without a streak */
  settle(t: number) { this.shown = false; this.free = false; this.apply(t, 0); if (t >= T.him && t < T.cross) { const p = this.stage.ctx.player; p.prevPos.copy(p.pos); this.stage.ctx.rider.teleport(); } }
  finish() {
    const { stage } = this, { ctx } = stage, r = ctx.realm!; if (!this.free) this.beyond(T.end, 0); this.title.dispose(); stage.burst(0, true); stage.look({}); let q = T.end - T.cross; if ('ignite' in r) stage.tails.push(dt => { q += dt; if (ctx.realm !== r) return false; (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); return q < 3.1; });
  }
}
const RIDGE_Z = -100;
/** a smooth way through [seconds, x, y, z], for anything that flies */
function path(k: [number, number, number, number][]) { const f = camera(k.map(q => ({ at: q[0], pos: [q[1], q[2], q[3]] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 1 }))); const st: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 1, roll: 0 }; return (t: number, o: THREE.Vector3) => { f(t, st); return o.copy(st.pos); }; }
/** the direction in the sky whose image in her cornea lies where the lens looks: ray, sphere, the steeper front of the eye */
function mirrored(pos: THREE.Vector3, target: THREE.Vector3, eye: THREE.Vector3, axis: THREE.Vector3, out: THREE.Vector3) { const d = _e.subVectors(target, pos).normalize(), o = _f.subVectors(pos, eye), R = 0.0100, b = o.dot(d), q = b * b - o.lengthSq() + R * R; const h = -b - Math.sqrt(Math.max(q, 0)); const l = o.addScaledVector(d, h).normalize(); const an = Math.acos(clamp(l.dot(axis), -1, 1)), tg = l.addScaledVector(axis, -l.dot(axis)).normalize(), n = tg.multiplyScalar(Math.sin(an * 1.38)).addScaledVector(axis, Math.cos(an * 1.38)).normalize(); return out.copy(d).addScaledVector(n, -2 * d.dot(n)).normalize(); }
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _g = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _gaze = new THREE.Vector3(0.0168 + 0.017, 0.9668, -0.0590 - 0.0985), _brow = new THREE.Vector3(0.0168, 1.0668, -0.0590), _temple = new THREE.Vector3(0.0168 + 0.0985, 0.9668, -0.0590 + 0.017), _h = new THREE.Vector2(-0.142, 0), /** her right eye and the tip of her middle finger, in the pose she was carved in */ _eye = new THREE.Vector3(0.0168, 0.9668, -0.0590); void damp;
