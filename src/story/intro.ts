import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Title } from './title';
import { Take, TAKE } from './take';

/** Every moment of the opening, in seconds after the first touch. The voice and the score are cut to these. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, eye: 29.2, moving: 29.4, drift: 31.0, back: 32.6, ball: 35.7, drop: 38.1, bones: 38.9, means: 42.9, light: 44.1, open: 46.7, still: 47.6, asked: 49.8, leave: 50.2, held: 52.6, come: 53.1, close: 54.48, show: 54.6, fist: 56.2, night: 56.88, DROP: 57.2, word: 57.2, palm: 59.2, give: 60.3, tear: 62.7, sun: 62.95, him: 63.7, ridge: 63.8, burst: 64.9, cross: 65.35, end: 67.3 } as const;
/** the light leaves her hand; it is him. The words and the music know nothing of it */ const C = { leaves: 64.02, him: 64.26 } as const;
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
  /** the shore: from the first glint to the whole sky. It begins beside her, among the reeds, and is behind her when she looks up */
  private shore = camera([{ at: 0, pos: [1.30, 0.66, 6.55], target: [2.50, 1.196, 0], fov: 62 }, { at: T.lake, pos: [1.30, 0.66, 6.55], target: [2.50, 1.196, 0], fov: 62 }, { at: 9.6, pos: [1.26, 0.665, 6.42], target: [2.42, 1.20, 0], fov: 62 }, { at: T.up + 1.0, pos: [0, 0.70, 8.0], target: [0, 1.42, 0], fov: 63 },
    { at: T.lit - 0.6, pos: [0, 0.62, 5.8], target: [0, 2.05, 0], fov: 72 }, { at: 21.6, pos: [0, 0.62, 5.5], target: [0, 2.10, 0], fov: 72 }]);
  /** beside her, when the lens has let go of her eye: her face, the light, her hand */
  private veil = camera([{ at: T.close, pos: [0.010, 0.965, 0.640], target: [0.205, 0.990, 0.05], fov: 32 }, { at: T.night, pos: [0.022, 0.965, 0.585], target: [0.205, 0.990, 0.05], fov: 31.5 }]);
  /** behind her: her back, her head, her hand beside them. The night changes in front of her, this picture does not */
  private hero = camera([{ at: T.night, pos: [0, 0.935, 0.985], target: [0, 0.950, 0], fov: 50 }, { at: T.give, pos: [0, 0.940, 0.90], target: [0, 0.957, 0], fov: 50 }]);
  /** off her shoulder; height and pitch from here on belong to the visitor */
  private flight = camera([
    { at: T.give, pos: [0, 0.940, 0.90], target: [0, 1.99, -62], fov: 50 }, { at: T.give + 0.55, pos: [-0.12, 1.38, 0.3], target: [0, 3.6, -62], fov: 53 }, { at: T.give + 1.1, pos: [-0.2, 2.7, -5.8], target: [-0.2, 8.0, -62], fov: 57 }, { at: T.give + 1.75, pos: [-0.35, 6.3, -19.5], target: [-0.6, 11.6, -64], fov: 60 }, { at: T.tear, pos: [-0.75, 10.4, -37], target: [-0.95, 12.9, -78], fov: 61 }, { at: T.tear + 0.34, pos: [-0.85, 11.6, -57], target: [-0.5, 9.6, -100], fov: 57 }, { at: T.tear + 0.60, pos: [-0.30, 4.2, -83.5], target: [0, 2.8, -120], fov: 48 }, { at: T.tear + 0.80, pos: [-0.05, 0.36, -95.3], target: [0.10, 3.10, -124.1], fov: 43 }, { at: T.ridge, pos: [-0.04, 0.27, -96.2], target: [0.06, 3.30, -125], fov: 43 }, { at: C.leaves, pos: [-0.04, 0.25, -96.75], target: [0.02, 3.30, -126], fov: 43 }, { at: C.him, pos: [-0.16, 0.34, -97.5], target: [-0.05, 3.0, -127], fov: 44 }, { at: 64.52, pos: [-0.62, 0.62, -100.2], target: [-0.20, 2.4, -130], fov: 48 }, { at: T.burst, pos: [-0.22, 1.00, -107.5], target: [0, 2.0, -138], fov: 49 }, { at: T.cross, pos: [0, 1.5, -128], target: [0, 1.95, -158], fov: 46 },
  ]);
  /** the light on its way back: low over the water, under the word, and up through the gap in it */
  private gift = path([[0, 0, 0, 0], [0.34, 0.44, 0.50, -4.6], [0.80, 0.26, 0.32, -15], [1.32, -0.10, 0.42, -30], [1.84, -0.72, 3.8, -46], [2.40, -1.06, 13.5, -62], [2.72, -0.8, 13.0, -84], [3.10, 0, 8.5, -118], [3.45, 0, 6.8, -170]]);
  /** the visitor: from behind the lens, where the spark went, round into the middle and away into the sun */
  private line = path([[0, 1.9, 1.5, -95.0], [0.14, 1.75, 1.05, -101.2], [0.30, 1.15, 0.80, -106.6], [0.50, 0.42, 0.95, -111.8], [0.66, 0.10, 1.25, -115.4], [1.10, 0, 1.6, -135.5], [1.6, 0, 1.9, -160]]);

  // ------------------------------------------------------------------ the night
  private k = {
    adapt: track([T.out + 0.6, 0], [T.lake + 0.7, 1.75, 'io'], [T.stood + 2.6, 1.6, 'io'], [T.up - 1.6, 1.4, 'io'], [T.ignite + 2, 1, 'io']), ign: track([T.ignite, 0], [T.lit, 1, 'line']), head: track([T.up - 0.35, 0.05], [T.up + 2.6, 1, 'soft'], [T.light, 0.9], [T.still + 1, 0.42, 'io'], [T.come - 0.9, 0.42], [T.come + 0.5, 0.18, 'io'], [T.show + 0.8, 0.2], [T.DROP - 0.3, 0.72, 'soft']),
    hand: track([T.hand - 0.7, 0], [T.only - 0.9, 1, 'soft'], [T.back - 0.01, 1], [T.back, 0, 'hold'], [T.back + 0.3, 0], [T.back + 2.1, 0.92, 'soft'], [T.drop - 0.01, 0.92], [T.drop, 1, 'hold'], [T.night - 0.01, 1], [T.night, 0.92, 'hold']), look: track([T.up, 0], [T.hand - 0.2, 0], [T.hand, 26, 'hold'], [T.name + 2.5, 62, 'soft'], [T.eye - 0.02, 64], [T.eye, 12, 'hold'], [T.back, 12, 'hold'], [T.ball, 15], [T.drop, 4, 'hold'], [T.night, 13, 'hold'], [T.give, 20]),
    r: track([T.open, 0.25], [T.still, 8.0, 'out'], [T.leave, 8.5, 'io'], [T.held, 12, 'io'], [T.night - 0.01, 16.0], [T.night, 21.6, 'hold'], [T.DROP - 0.04, 22.0], [T.DROP + 0.12, 23.6, 'out'], [T.DROP + 1.0, 22.6, 'io'], [T.give, 23.0, 'io'], [T.tear, 41, 'in'], [T.tear + 0.35, 100, 'io'], [T.tear + 0.6, 170, 'io']),
    ring: track([T.open, 0], [T.open + 0.25, 2.2, 'out'], [T.still - 0.02, 2.6], [T.still + 1.4, 1.25, 'out'], [T.leave, 1.1], [T.held, 0.55, 'io'], [T.fist, 0.45], [T.night - 0.02, 0.05, 'io'], [T.DROP - 0.03, 0.05], [T.DROP + 0.05, 5.2, 'out'], [T.DROP + 1.1, 2.7, 'out'], [T.give, 2.3], [T.tear, 1.8], [T.tear + 0.3, 0, 'io']), fire: track([T.DROP - 0.02, 0], [T.DROP + 0.10, 1.5, 'out'], [T.DROP + 1.4, 0.85, 'out'], [T.give, 0.8], [T.tear, 0.6], [T.tear + 0.3, 0, 'io']),
    band: track([T.light, 1], [T.light + 0.8, 1.5, 'io'], [T.still, 1.0, 'io'], [T.leave, 0.95], [T.held, 0.34, 'io'], [T.fist, 0.28], [T.night - 0.02, 0.03, 'io'], [T.DROP - 0.03, 0.03], [T.DROP + 0.5, 0.26, 'out']), points: track([T.light, 1], [T.still + 0.4, 0.9], [T.leave, 0.9], [T.held, 0.42, 'io'], [T.night - 0.02, 0.06, 'io'], [T.DROP - 0.03, 0.06], [T.DROP + 0.4, 0.30, 'out'], [T.give + 1, 0.55]), turn: track([T.light - 0.25, 0], [T.light + 1.1, 1.25, 'in'], [T.still, Math.PI * 2, 'out']), trail: track([T.light, 0.0], [T.light + 1.3, 1.7, 'io'], [T.open, 1.55], [T.still, 0, 'in']),
  };
  private v = new THREE.Vector3(); private dir = new THREE.Vector3();
  /** the way a point of the picture lies from the lens; x, y from -1 to 1 */
  private ray(c: CineState, x: number, y: number, o: THREE.Vector3) { const f = _e.subVectors(c.target, c.pos).normalize(), r = _f.crossVectors(f, _y).normalize(), u = _h3.crossVectors(r, f), h = Math.tan(c.fov * D2R / 2), as = Math.min(this.stage.ctx.camera.aspect || 1.78, 1.78); return o.copy(f).addScaledVector(r, x * h * as).addScaledVector(u, y * h).normalize(); }
  /** the star stands in that direction */
  private set1(s: NightState, i: number) { const d = this.dir; s.wander.az = Math.atan2(d.x, -d.z) / D2R; s.wander.alt = Math.asin(clamp(d.y, -1, 1)) / D2R; s.wander.i = i; }
  /** the lens and the eye from the lake to the hand */ private readonly take = new Take(); private side: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 32, roll: 0, dof: 0, focus: 1 };
  private night(t: number, dt: number) {
    const { stage, k } = this, { ctx } = stage, r = ctx.realm as Night; const s: NightState = (r.film ??= r.fresh()), c = stage.cam, her = r.her; let dof = 0, centre = true, ex = 1, held = false;
    const take = t >= TAKE.from && t < T.night, near1 = t >= TAKE.back && t < T.night, name = t >= T.night && t < T.tear, dawn = t >= T.tear + 0.05, hero = name || dawn; const breath = Math.sin((t - 6.15) * 1.85), /** how much of the shore is still with us */ shore = 1 - smooth(TAKE.from + 0.4, 21.8, t);
    s.clock = C0 + t; s.adapt = k.adapt(t); s.ignite = k.ign(t); s.head = k.head(t); s.hand = k.hand(t); s.look = k.look(t); s.dawn = 0; s.gate = 0; s.meteor = -1; s.fall = -1; s.mist = 1 + 1.6 * (1 - s.ignite); s.drops.length = 0; s.breeze = 1.2 + 1.2 * shore; s.points = k.points(t); s.band = k.band(t); s.streak = (0.030 + 0.030 * smooth(T.ignite, T.lit - 2, t)) * shore; s.visitor = dawn ? 0.08 : 1; s.lamp.i = 0; s.halo.i = 0; s.core = 0; s.beam.i = 0; s.gem.i = 0; s.bead3.r = 0; s.ballGain = 1; s.glint = 0; s.hole.az = 0; s.hole.alt = 0; s.veil = null; s.shaft.i = 0; s.cover = 0; s.fist = 0; s.at.set(0, 0, 0); s.shine = 0.6; s.fill = 0.45 + 0.55 * (1 - shore); s.point = 0; s.bow = 0; s.tip = null; s.elbow.set(0.34, -1, 0.04); s.gaze.x = 0; s.gaze.y = 0; s.open.az = 0; s.open.alt = 0; s.open.r = 200; s.open.dark = 0.1; s.puffs.length = 0; s.mud = false; s.wet = 0; s.eye.on = 0; s.eye.alone = false; s.lens.amount = 0;
    for (const p of PUFFS) if (t >= p[0] && t < p[0] + 2.2 && (t < T.night) === (p[0] < T.night)) s.puffs.push([C0 + p[0], p[1]]);
    s.turned = 0; s.palm = hero ? 20 : 4; s.reach = 0; s.offer = hero ? 1 : 0; s.hold = hero ? 1 : 0; if (hero) s.head = 0.72; if (dawn) { s.hand = 0.92; s.look = 6; }
    // sky: the arch sinks and closes around the point she is looking at while everything turns
    const turn = clamp((t - T.light) / (T.still - T.light)), close = smooth(0.15, 0.92, turn); s.turn.a = k.turn(t); s.turn.trail = k.trail(t); s.turn.m = smooth(T.light - 0.05, T.light + 0.5, t) * (1 - smooth(T.still - 0.16, T.still, t)); const near = smooth(T.come - 1, T.night, t); s.arch.tilt = 16 * (1 - close); s.arch.r = 49 - 21.5 * close + 16 * near; s.arch.k = 1 - 0.56 * close + 0.2 * near; s.arch.l0 = 24.15 + (264 - 24.15) * (s.turn.a / (Math.PI * 2)); s.hole.on = smooth(T.open, T.open + 0.3, t); s.hole.r = k.r(t); s.hole.ring = k.ring(t); s.hole.fire = k.fire(t); s.hole.mist = (1 + 0.9 * smooth(T.DROP, T.DROP + 0.4, t)) * (1 - 0.8 * smooth(T.leave, T.held, t) * (1 - smooth(T.night, T.DROP, t))) * (dawn ? 0 : 1); s.glass = t < T.drop ? 0.2 : 0.5 + 0.06 * smooth(T.light - 1, T.still, t);
    s.bead.i = smooth(T.DROP + 0.5, T.DROP + 0.9, t) * (1 - smooth(T.palm + 0.3, T.palm + 0.6, t)); s.bead.a = -2.2 + (Math.PI + 2.2) * Math.pow(clamp((t - T.DROP - 0.5) / (T.palm + 0.5 - T.DROP - 0.5)), 1.6);
    const w = s.wander; w.i = smooth(T.out + 0.7, T.out + 1.5, t) * (1.6 + 0.7 * breath) * (1 - 0.35 * smooth(T.ignite, T.lit, t)); 
    if (t < TAKE.from) { this.shore(t, c); dof = 0.035; c.focus = 6.4; }
    else if (take) { // one take: over her wet shoulder, into her eye, and out again when the light has come
      const T0 = this.take; T0.pose(t, s); centre = false; held = true; const g = ramp(TAKE.back, TAKE.beside)(t), L = this.palm; if (near1) { this.near(t, s); }
      T0.apply(t, s, c, her, o => this.shore(t, o), o => this.veil(Math.max(t, T.close), o), CALM); if (t >= TAKE.back && !CALM) hand(c, t, 0.6 * g); else if (t < TAKE.to && !CALM) breathe(c, t, 0.6 * shore);
      ex = 1 + 0.62 * smooth(20.0, 23.4, t) * (1 - smooth(TAKE.back + 0.1, T.close + 0.5, t)); s.fill = near1 ? 1 : (0.45 + 0.75 * (1 - shore)) * (1 - 0.72 * smooth(22.6, 24.6, t)); s.mist = near1 ? s.mist : 1;
      // the star over the lake stays where it stood when the lens let go of it; the one in her eye is hers
      this.shore(t, this.side); const f = _a.subVectors(this.side.target, this.side.pos).normalize(); w.az = Math.atan2(f.x, -f.z) / D2R; w.alt = Math.asin(f.y) / D2R; const st = T0.star; s.eye.star.az = st.az; s.eye.star.alt = st.alt; s.eye.star.i = st.i * (1 + 0.10 * breath);
      if (t >= 26) { // from here on the only sky is the one in her eye: an arch wide enough to stand round the pupil, that sinks and closes when everything turns
        s.hole.on = 0; s.hole.az = T0.pole.az; s.hole.alt = T0.pole.alt; s.hole.ring = 0; s.hole.fire = 0; s.points = 1; s.band = near1 ? 1 - g : 1.15; s.arch.tilt = 9 + (-T0.pole.alt - 9) * close; s.arch.r = 64 + 4 * close; s.arch.k = 1.05 - 0.25 * close; s.arch.l0 = 24.15 + 240 * (s.turn.a / (Math.PI * 2)); w.i = 0; }
      if (near1) { // the light has come out to her. The whole hand goes in front of it: it comes through between her fingers, and she closes them
        const out = 1 - smooth(T.fist + 0.16, T.night, t), fl = 1 + 0.03 * Math.sin(t * 5.3) + 0.02 * Math.sin(t * 8.7), on = smooth(TAKE.back + 0.1, 54.75, t); this.dir.subVectors(L, c.pos).normalize(); this.set1(s, (6.5 + 3.0 * s.cover) * out * fl * on); s.shine = 0.7; s.band = (1 - on) * s.band; s.points = 0.25 * (1 - s.cover); s.adapt = 1 - 0.55 * s.cover; s.open.dark = 1 - 0.95 * on; s.open.r = 1; s.open.az = w.az; s.open.alt = w.alt;
        s.shaft.i = (0.70 + 0.95 * s.cover) * out * fl * on; s.shaft.r = 0.010; s.shaft.z = 3; s.gem.p.copy(L); s.gem.i = (0.0010 + 0.074 * smooth(0, 1, this.came) + 0.020 * s.cover) * out * fl * smooth(TAKE.back - 0.2, TAKE.back + 0.35, t); s.beam.p.copy(L); s.beam.i = smooth(54.6, 55.0, t); s.streak = 0.05 * on; dof = 0.010 * g; c.focus = 0.72; if (g > 0.4) s.lens.amount = 0; } }
    else if (t < T.give) this.hero(t, c); else this.flight(CALM ? Math.min(t, T.burst) : t, c); if (!held) c.roll = 0;
    if (t < T.ignite) { const q = (t - 5.0) % 5.46; if (t > 5) { s.halo.x = 0; s.halo.z = 0.1; s.halo.r = 0.25 + 0.95 * q; s.halo.i = 0.55 * smooth(0, 0.5, q) * (1 - smooth(2.4, 5.0, q)); } }
    if (t < TAKE.to) for (let i = 0, b0 = Math.floor((C0 + t) / 5.46) * 5.46; i < 3; i++) s.drops.push([0, 0.12, b0 - i * 5.46, 0.10]); // with every breath a small ring
    if (hero) w.i = 0;
    // the light in her hand
    let at: ((age: number) => THREE.Vector3 | null) | null = null, gain = 1; if (near1) { at = age => { const u = this.came - age * 1.1; return u <= 0 ? null : this.p1.lerpVectors(this.gap2, this.palm2, smooth(0, 1, u)); }; gain = 0.55 * smooth(0, 0.12, this.came) * (1 - smooth(54.9, 55.3, t)); }
    else if (t >= T.night && t < T.DROP + 0.7) { // behind her: a closed hand with a coal in it. It opens, and the ring stands there
      const held = 1 - smooth(T.DROP - 0.10, T.DROP + 0.34, t), go = smooth(T.DROP - 0.06, T.DROP + 0.03, t) * (1 - smooth(T.DROP + 0.05, T.DROP + 0.60, t)); s.fist = held; her.pose(s); const H = this.palm; her.joint('M1R', H).lerp(her.joint('R2R', _a), 0.5); H.z -= 0.012 + 0.03 * (1 - held); const fl = 1 + 0.07 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 14.3); s.gem.p.copy(H); s.gem.i = 0.190 * held * fl * (t < T.DROP ? 1 : 1 - smooth(T.DROP, T.DROP + 0.2, t)) + 0.075 * go; s.beam.p.copy(H); s.beam.i = 1.15 * held * fl * (t < T.DROP ? 1 : 0) + 0.5 * go; at = () => H; gain = 0.5 * go;
    } else if (t >= T.palm && t < T.tear + 0.30) { // it gathers in the open hand and leaps
      her.pose(s); const H = this.palm; her.joint('M1R', H).add(_a.set(0, 0.016, -0.034)); const q = t - T.give; at = age => { const u = q - age; if (u < 0) return age < 0.02 ? this.p1.copy(H) : null; this.gift(u, this.p1); return u < 0.34 ? this.p1.lerpVectors(H, _g.set(0.44, 0.50, -4.6), smooth(0, 0.34, u) * 0.4 + 0.6 * u / 0.34) : this.p1; }; const L = at(0)!; gain = 0.85 * smooth(T.palm, T.give, t) * (1 - smooth(T.tear + 0.05, T.tear + 0.30, t)); s.beam.p.copy(L); s.beam.i = 0.40 * smooth(T.palm + 0.2, T.give, t) * (1 - smooth(1.3, 1.9, q)); s.gem.p.copy(L); s.gem.i = 0.010 * smooth(T.palm, T.give, t) * (1 - smooth(0.05, 0.4, q)); for (let i = 0; i < 9; i++) { const u = 0.30 + i * 0.13; if (u > q) break; this.gift(u, _g); if (_g.y < 1.3) s.drops.push([_g.x, _g.z, C0 + T.give + u, 0.9]); }
    } if (!dawn || t < T.sun + 0.2) r.trailOf(at, gain, near1 ? 0.0022 : t < T.DROP + 0.7 && t >= T.night ? 0.006 : t >= T.palm && t < T.give + 0.4 ? 0.010 + 0.075 * smooth(T.give, T.give + 0.4, t) : 0.085);
    if (dawn) { // the ridge, the sun behind it, her hand on its rim; out of its middle he comes
      const X = 0.33; s.at.set(X, (r.ground(_a.set(X, 0, RIDGE_Z))?.y ?? 0.5) - 0.012, RIDGE_Z); const f = _a.subVectors(c.target, c.pos).normalize(), q = t - T.tear - 0.05; s.lamp.az = Math.atan2(f.x, -f.z) / D2R; s.lamp.alt = Math.max(Math.asin(f.y) / D2R, 0.75 + 1.7 * (1 - smooth(0.25, 0.9, q))); s.lamp.i = 2.0 * smooth(0, 0.15, q); ex = 0.46; { const go = clamp((t - T.burst + 0.08) / (T.cross - T.burst + 0.08)); s.core = smooth(0.0, 0.95, go) * 0.965; s.lamp.r = 0.022 + 0.150 * smooth(0.05, 0.9, q) ** 1.2 + 0.060 * smooth(1.4, 2.2, q) + 0.096 * go * go; } s.gem.p.set(-0.4, 1.9, RIDGE_Z - 6.5); s.gem.i = 5.0 * smooth(0.3, 1.0, q); s.fill = 1; s.points = 0; s.band = 0; s.breeze = 0.7; centre = false; ctx.rider.wake = 0;
      // the light is in her hand once more; it leaves it, and it is him
      if (t > T.sun + 0.2) { her.pose(s); const H = this.palm; her.joint('M1R', H).add(_a.set(0.004, 0.018, 0.045)); const go = (age: number) => { const u = clamp((t - age - C.leaves) / (C.him - C.leaves)), e = u * u * (0.4 + 0.6 * u); return this.p1.set(c.pos.x + 0.36, c.pos.y + 0.20, c.pos.z + 0.10).lerp(H, 1 - e); }; const u = t - C.leaves; r.trailOf(age => age * 0.35 > Math.max(u, 0) + 0.02 ? null : go(age * 0.35), (0.42 * smooth(T.sun + 0.35, T.him, t) + 0.5 * smooth(0, 0.1, u)) * (1 - smooth(C.him - 0.02, C.him + 0.03, t)), 0.012 + 0.012 * smooth(0, 0.2, u)); } }
    if (centre) { const f = _a.subVectors(c.target, c.pos).normalize(); w.az = Math.atan2(f.x, -f.z) / D2R; w.alt = Math.asin(f.y) / D2R; }
    if (!held) breathe(c, t, t < TAKE.from ? 0.6 : hero && t < T.give ? 0.03 : dawn && t > T.ridge ? 0.12 : 0.2); c.dof = dof;
    stage.look({ exposure: ex, letterbox: 0.1, black: Math.max(1 - smooth(T.out + 0.45, T.out + 1.5, t), this.dipK()), bloom: t > T.DROP ? 1.15 : t >= T.night ? 2.1 : 1 + 0.25 * smooth(T.open, T.still, t) + 0.25 * smooth(TAKE.back, T.close, t), saturation: 1 + 0.10 * smooth(T.sun, T.him, t) - 0.22 * (near1 ? smooth(TAKE.back, T.close + 0.3, t) : 0) });
     this.ride(t, dt); const ti = this.title; ti.attach(r.fx); if (ti.ready) { ti.place({ pos: _a.set(0, WORD.y, WORD.z + 1), target: _b.set(0, WORD.y, WORD.z) }, 1, WORD.w); ti.set({ on: t < T.word ? 0 : 1, heat: track([T.word, 1.9], [T.word + 0.9, 0.42, 'out'], [T.give, 0.12, 'io'], [T.tear - 0.12, 0.2], [T.tear + 0.02, 1.6], [T.tear + 1.0, 0.8, 'out'])(t), broken: t >= T.tear ? t - T.tear : -1, clock: t, fade: smooth(T.word - 0.001, T.word + 0.10, t) * (1 - smooth(T.tear + 0.30, T.tear + 0.68, t)), key: _k.set(0, 0, -1), hit: _h }); }
  }
  private palm = new THREE.Vector3(); private p1 = new THREE.Vector3(); private gap = new THREE.Vector3(); private gap2 = new THREE.Vector3(); private palm2 = new THREE.Vector3(); /** how far the light has come out of her eye, 0..1 */ private came = 0;
  /** her hand comes up and lays the gap between her first two fingers over the light, that has left her eye and hangs before her */
  private near(t: number, s: NightState) { const a = this.side, d = this.v; this.veil(Math.max(t, T.close), a); this.ray(a, 0.20, 0.10, d); s.hand = smooth(TAKE.back + 0.05, T.close + 0.45, t); s.cover = smooth(T.close + 0.10, T.close + 1.05, t); s.fist = smooth(T.fist, T.night - 0.02, t); s.veil = this.gap.copy(a.pos).addScaledVector(d, 0.600); s.veil.y += 0.030 * s.fist; s.palm = 56; this.palm2.copy(a.pos).addScaledVector(d, 0.70); const her = (this.stage.ctx.realm as Night).her; her.pose(s); her.near.at(0, 0, 13.5, this.gap2); this.came = clamp((t - TAKE.back - 0.10) / 0.95); this.palm.lerpVectors(this.gap2, this.palm2, smooth(0, 1, this.came)); }
  /** the light has a body now: he comes out of the sun, over the water, up the ridge beside her, and past us */
  private shown = false;
  private ride(t: number, dt: number) {
    const { ctx } = this.stage, p = ctx.player; if (t < C.him) { if (this.shown) { this.shown = false; ctx.rider.setVisible(false); } return; } const u = t - C.him; this.line(u, p.pos); this.line(u + 0.02, _b); _d.subVectors(_b, p.pos).multiplyScalar(50); p.vel.copy(_d); const v = p.vel.length(); if (v > 0.5) p.fwd.copy(p.vel).divideScalar(v); p.body.copy(p.pos); if (dt === 0) p.prevPos.copy(p.pos); if (!this.shown) { this.shown = true; p.prevPos.copy(p.pos); ctx.rider.setVisible(true); ctx.rider.teleport(); } ctx.rig.yaw = 0; ctx.rig.pitch = 0;
  }

  private dipK() { return this.dip < 0 ? 0 : this.jumpTo >= 0 ? smooth(0, 0.5, this.dip) : 1 - smooth(0, 0.7, this.dip); }
  update(dt: number) {
    if (this.dip >= 0) { this.dip += dt; if (this.jumpTo >= 0) { if (this.dip > (this.quick ? 1.1 : 0.55)) { const { stage } = this; stage.prepare('deep'); if (stage.settled('deep')) { this.t = this.jumpTo; this.jumpTo = -1; this.dip = this.t >= T.cross - 0.1 ? -1 : 0; this.quick = false; this.star.set(0); stage.cut(); } } } else if (this.dip > 0.8) this.dip = -1; } super.update(this.jumpTo >= 0 && this.dip > 0.5 ? 0 : dt);
  }
  private last = 0;
  apply(t: number, dt: number) {
    const { stage } = this, r = stage.ctx.realm; if (!r) return; const star = !this.began && !this.playing && t <= 0 ? 1 : (1 - smooth(T.out - 0.12, T.out + 0.5, t)) * (this.jumpTo >= 0 ? 1 - smooth(0.3, 0.8, this.dip) : 1); this.star.set(star);
    if (r.id === 'night' && (t < T.cross || stage.has('deep'))) { stage.lens(0); this.night(Math.min(t, T.cross), dt); } else if (this.free || r.id === 'night' || this.there()) this.beyond(t, dt); else { stage.burst(1, false, LIGHT); stage.ctx.player.frozen = true; }
    const last = this.last; this.last = t; for (const c of CALM ? [TAKE.from, TAKE.back, T.night] : [T.night]) if ((last < c) !== (t < c)) stage.cut();
  }
  /** the engine keeps the last picture on the screen while a world warms up; nobody may start flying behind it */
  private there() { const { stage } = this; return stage.ctx.realm?.id === 'deep' && !stage.engine?.hold; }
  /** the light opens again, and he is already flying: from here on the hands on the controls are the visitor's */
  private free = false; get steering() { return this.t >= T.cross; }
  private beyond(t: number, dt: number) {
    const { stage } = this, { ctx } = stage, r = ctx.realm!, p = ctx.player, q = Math.max(0, t - T.cross), S = r.spawn, v = Math.max(S.speed, 24); if (r.id === 'night') (r as Night).film = null;
    if (!this.free) { this.free = true; ctx.rider.wake = 1; this.title.set({ on: 0, heat: 0, broken: -1, clock: 0 }); stage.free(); p.frozen = false; ctx.input.enabled = true; p.teleport(S.position, S.yaw, v, S.pitch); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
    if (ctx.shot && dt === 0 && q > 0) { const f = _a.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); p.teleport(_b.copy(S.position).addScaledVector(f, v * q), S.yaw, v, S.pitch); ctx.rider.teleport(); ctx.rig.snap(); }
    if ('ignite' in r) try { (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); } catch { /* read only */ } stage.burst(0, true); stage.look({ letterbox: 0.1 * (1 - smooth(0.2, 1.7, q)), exposure: 1 + 1.5 * (1 - smooth(0.0, 1.3, q)) }); /* the ring he flew through is the ring he comes out in front of */
  }
  /** after a jump: put the rider down without a streak */
  settle(t: number) { this.shown = false; this.free = false; this.apply(t, 0); if (t >= C.him && t < T.cross) { const p = this.stage.ctx.player; p.prevPos.copy(p.pos); this.stage.ctx.rider.teleport(); } }
  finish() {
    const { stage } = this, { ctx } = stage, r = ctx.realm!; if (!this.free) this.beyond(T.end, 0); this.title.dispose(); stage.burst(0, true); stage.look({}); let q = T.end - T.cross; if ('ignite' in r) stage.tails.push(dt => { q += dt; if (ctx.realm !== r) return false; (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); return q < 3.1; });
  }
}
const RIDGE_Z = -100;
/** when she breathes out, and how much */
const PUFFS: [number, number][] = [[21.2, 0.8], [55.0, 1]];
/** a lens in a hand that breathes with her */
function hand(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * k; c.pos.x += 0.0030 * k * (Math.sin(t * 0.91) + 0.5 * Math.sin(t * 2.03 + 1)); c.pos.y += 0.0036 * k * (Math.sin(t * 1.15 + 0.4) + 0.4 * Math.sin(t * 2.7)); c.target.x += d * 0.0050 * (Math.sin(t * 0.77 + 2) + 0.45 * Math.sin(t * 1.93)); c.target.y += d * 0.0056 * (Math.sin(t * 1.15) + 0.35 * Math.sin(t * 2.41 + 2)); c.roll = k * 0.0060 * (Math.sin(t * 0.63 + 1) + 0.5 * Math.sin(t * 1.49)); }
/** a smooth way through [seconds, x, y, z], for anything that flies */
function path(k: [number, number, number, number][]) { const f = camera(k.map(q => ({ at: q[0], pos: [q[1], q[2], q[3]] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 1 }))); const st: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 1, roll: 0 }; return (t: number, o: THREE.Vector3) => { f(t, st); return o.copy(st.pos); }; }
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _g = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _gaze = new THREE.Vector3(0.0168 + 0.017, 0.9668, -0.0590 - 0.0985), _brow = new THREE.Vector3(0.0168, 1.0668, -0.0590), _temple = new THREE.Vector3(0.0168 + 0.0985, 0.9668, -0.0590 + 0.017), _h = new THREE.Vector2(-0.142, 0), _h3 = new THREE.Vector3(), /** her right eye and the tip of her middle finger, in the pose she was carved in */ _eye = new THREE.Vector3(0.0168, 0.9668, -0.0590); void damp;
