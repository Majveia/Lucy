import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { clamp, damp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { Title } from './title';
import { Take, TAKE } from './take';
import { frame, inSky, RING, span } from '../realms/night/ring';
import { EYE } from '../realms/deep/layout';

/** Every moment of the opening, in seconds after the first touch. The voice and the score are cut to these. */
export const T = { dark: 1.2, out: 4.35, lake: 6.2, stood: 7.4, up: 13.4, ignite: 14.1, lit: 19.2, hand: 20.2, name: 21.4, only: 26.7, eye: 29.2, moving: 29.4, drift: 31.0, back: 32.6, ball: 35.7, drop: 38.35, bones: 38.9, means: 42.9, light: 44.1, open: 46.7, still: 47.6, asked: 49.8, leave: 50.2, held: 52.6, come: 53.1, close: 54.48, show: 54.6, fist: 56.2, night: 56.88, DROP: 57.2, word: 57.2, palm: 59.2, give: 60.3, tear: 62.7, sun: 62.95, him: 63.7, ridge: 63.8, burst: 64.9, cross: 65.35, end: 67.3 } as const;
/** the light leaves her hand; it is him. The words and the music know nothing of it */ const C = { leaves: 64.02, him: 64.26 } as const;
/** whoever asked for less motion is not thrown through the ring: it opens round them */ const CALM = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const D2R = Math.PI / 180, C0 = 40, /** the colour of the light between two worlds */ LIGHT: [number, number, number] = [0.020, 0.0075, 0.0012]; /** the word: distance, height, width in metres */ const WORD = { z: -62, y: 11.9, w: 23.9 };

/**
 * ONE CIRCLE THAT NEVER MOVES (realms/night/ring.ts). The ring at the gate opens to it and goes out; its star stays and is
 * the first star over the lake. The galaxy ignites as a vault round it, and the lake completes it, and she stands in it.
 * Cut: it is her iris, and then her pupil, and then the drop that stands on her lid, and then her pupil again, and the
 * sky turns in it until it stops. Cut: it is the black sun on the horizon, and she is small in front of it. The light
 * comes to her; her hand goes in front of it, and the circle is the corona in the mist. Her hand closes: the circle
 * burns behind her name. It opens, and the black sun fills with light; he comes out of it; its heart burns out, and it
 * is the shadow of the hole in the middle of the Deep. The first look never ended.
 *
 * Every lens here is composed for a wide picture and AIMS AT THE MIDDLE OF THE CIRCLE; `frame` puts it there.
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
  /** the shore: from the first glint to the whole sky. She stands to the left of the star; then we are behind her, and the middle of the circle comes down to the horizon, where the vault begins */
  private shore = camera([{ at: 0, pos: [1.22, 0.66, 6.55], target: [1.22, 1.40, 0], fov: 62 }, { at: T.lake, pos: [1.22, 0.66, 6.55], target: [1.22, 1.40, 0], fov: 62 }, { at: 9.8, pos: [1.18, 0.66, 6.42], target: [1.18, 1.385, 0], fov: 62 }, { at: T.up + 1.1, pos: [0.10, 0.64, 6.9], target: [0.10, 0.86, 0], fov: 67 },
    { at: 16.6, pos: [0, 0.62, 6.15], target: [0, 0.62, 0], fov: 72 }, { at: 21, pos: [0, 0.62, 5.7], target: [0, 0.62, 0], fov: 72 }]);
  /** the black sun: she is small in front of it; then we come up behind her shoulder */
  private black = camera([{ at: TAKE.out, pos: [0, 0.60, 5.3], target: [0, 0.60, 0], fov: 66 }, { at: T.leave, pos: [0, 0.60, 4.9], target: [0, 0.60, 0], fov: 66 }, { at: T.held, pos: [0.26, 0.64, 3.9], target: [0.26, 0.64, 0], fov: 66 }, { at: TAKE.back, pos: [0.62, 0.72, 2.45], target: [0.62, 0.72, 0], fov: 66 }]);
  /** beside her: her face, the light, her hand */
  private beside = camera([{ at: T.close, pos: [0.010, 0.965, 0.640], target: [0.2140, 1.0073, 0.0560], fov: 32 }, { at: T.night, pos: [0.022, 0.967, 0.595], target: [0.2194, 1.0079, 0.0299], fov: 31.5 }]);
  /** an upright picture is too narrow for her face and the circle: there the lens opens a little more and the light stands nearer to her */
  private veil(t: number, o: CineState) { this.beside(t, o); const k = smooth(0.95, 0.60, this.stage.ctx.camera.aspect || 1.78); if (k <= 0) return; o.fov = 2 * Math.atan(Math.tan(o.fov * D2R / 2) * (1 + 0.25 * k)) / D2R; const f = _e.subVectors(o.target, o.pos), d = f.length(); f.divideScalar(d).addScaledVector(_f.crossVectors(f, _y).normalize(), -0.034 * k).normalize(); o.target.copy(o.pos).addScaledVector(f, d); }
  /** behind her: her back, her head, her hand beside them. The night changes in front of her, this picture does not */
  private hero = camera([{ at: T.night, pos: [0, 0.935, 0.985], target: [0, 0.935, 0], fov: 58 }, { at: T.give, pos: [0, 0.940, 0.90], target: [0, 0.940, 0], fov: 58 }]);
  /** off her shoulder; height and pitch from here on belong to the visitor */
  private flight = camera([
    { at: T.give, pos: [0, 0.940, 0.90], target: [0, 0.94, -62], fov: 58 }, { at: T.give + 0.55, pos: [-0.12, 1.38, 0.3], target: [0, 2.0, -62], fov: 59 }, { at: T.give + 1.1, pos: [-0.2, 2.5, -5.8], target: [-0.2, 5.4, -62], fov: 61 }, { at: T.give + 1.75, pos: [-0.35, 5.2, -19.5], target: [-0.5, 9.0, -64], fov: 62 }, { at: T.tear, pos: [-0.6, 8.2, -37], target: [-0.7, 10.2, -78], fov: 61 }, { at: T.tear + 0.34, pos: [-0.85, 9.2, -57], target: [-0.5, 7.8, -100], fov: 57 }, { at: T.tear + 0.60, pos: [-0.30, 4.2, -83.5], target: [0, 2.8, -120], fov: 48 }, { at: T.tear + 0.80, pos: [-0.05, 0.36, -95.3], target: [0.10, 3.10, -124.1], fov: 43 }, { at: T.ridge, pos: [-0.04, 0.27, -96.2], target: [0.06, 4.05, -125], fov: 43 }, { at: C.leaves, pos: [-0.04, 0.25, -96.75], target: [0.02, 4.05, -126], fov: 43 }, { at: C.him, pos: [-0.16, 0.34, -97.5], target: [-0.05, 3.6, -127], fov: 44 }, { at: 64.52, pos: [-0.62, 0.62, -100.2], target: [-0.20, 2.4, -130], fov: 48 }, { at: T.burst, pos: [-0.22, 1.00, -107.5], target: [0, 2.0, -138], fov: 49 }, { at: T.cross, pos: [0, 1.5, -128], target: [0, 1.95, -158], fov: 46 },
  ]);
  /** the light on its way back: low over the water, under the word, and up through the gap in it */
  private gift = path([[0, 0, 0, 0], [0.34, 0.44, 0.50, -4.6], [0.80, 0.26, 0.32, -15], [1.32, -0.10, 0.42, -30], [1.84, -0.60, 3.4, -46], [2.40, -0.70, 11.9, -62], [2.72, -0.6, 11.4, -84], [3.10, 0, 8.5, -118], [3.45, 0, 6.8, -170]]);
  /** the visitor: from behind the lens, where the spark went, round into the middle and away into the sun */
  private line = path([[0, 1.9, 1.5, -95.0], [0.14, 1.75, 1.05, -101.2], [0.30, 1.15, 0.80, -106.6], [0.50, 0.42, 0.95, -111.8], [0.66, 0.10, 1.25, -115.4], [1.10, 0, 1.6, -135.5], [1.6, 0, 1.9, -160]]);

  // ------------------------------------------------------------------ the night
  private k = {
    adapt: track([T.out + 0.6, 0], [T.lake + 0.7, 1.75, 'io'], [T.stood + 2.6, 1.6, 'io'], [T.up - 1.6, 1.4, 'io'], [T.ignite + 2, 1, 'io']), ign: track([T.ignite, 0], [T.lit, 1, 'line']), head: track([T.up - 0.35, 0.05], [T.up + 2.6, 1, 'soft'], [T.light, 0.9], [T.still + 1, 0.42, 'io'], [T.come - 0.9, 0.42], [T.come + 0.5, 0.18, 'io'], [T.show + 0.8, 0.2], [T.DROP - 0.3, 0.72, 'soft']),
    hand: track([T.hand - 0.7, 0], [T.only - 0.9, 1, 'soft'],  [T.night - 0.01, 1], [T.night, 0.92, 'hold']), look: track([T.up, 0], [T.hand - 0.2, 0], [T.hand, 26, 'hold'], [T.name + 2.5, 62, 'soft'], [T.eye - 0.02, 64], [T.eye, 12, 'hold'], [T.back, 12, 'hold'], [T.ball, 15], [T.drop, 4, 'hold'], [T.night, 13, 'hold'], [T.give, 20]),
    ring: track([T.open, 0], [T.open + 0.25, 2.2, 'out'], [T.still - 0.02, 2.6], [T.still + 1.4, 1.25, 'out'], [T.leave, 1.1], [T.held, 0.55, 'io'], [T.fist, 0.45], [T.night - 0.02, 0.05, 'io'], [T.DROP - 0.03, 0.05], [T.DROP + 0.05, 5.2, 'out'], [T.DROP + 1.1, 2.7, 'out'], [T.give, 2.3], [T.tear, 1.8], [T.tear + 0.3, 0, 'io']), fire: track([T.DROP - 0.02, 0], [T.DROP + 0.10, 1.5, 'out'], [T.DROP + 1.4, 0.85, 'out'], [T.give, 0.8], [T.tear, 0.6], [T.tear + 0.3, 0, 'io']),
    band: track([T.light, 1], [T.light + 0.8, 1.5, 'io'], [T.still, 1.0, 'io'], [T.leave, 0.95], [T.held, 0.34, 'io'], [T.fist, 0.28], [T.night - 0.02, 0.03, 'io'], [T.DROP - 0.03, 0.03], [T.DROP + 0.5, 0.26, 'out']), points: track([T.light, 1], [T.still + 0.4, 0.9], [T.leave, 0.9], [T.held, 0.42, 'io'], [T.night - 0.02, 0.06, 'io'], [T.DROP - 0.03, 0.06], [T.DROP + 0.4, 0.30, 'out']), turn: track([T.light - 0.25, 0], [T.light + 1.1, 1.25, 'in'], [T.still, Math.PI * 2, 'out']), trail: track([T.light, 0.0], [T.light + 1.3, 1.7, 'io'], [T.open, 1.55], [T.still, 0, 'in']),
  };
  private v = new THREE.Vector3(); private dir = new THREE.Vector3();
  /** the star stands in that direction */
  private set1(s: NightState, i: number) { const d = this.dir; s.wander.az = Math.atan2(d.x, -d.z) / D2R; s.wander.alt = Math.asin(clamp(d.y, -1, 1)) / D2R; s.wander.i = i; }
  /** the lens and the eye from the lake to the hand */ private readonly take = new Take(); private side: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 32, roll: 0, dof: 0, focus: 1 };
  private night(t: number, dt: number) {
    const { stage, k } = this, { ctx } = stage, r = ctx.realm as Night; const s: NightState = (r.film ??= r.fresh()), c = stage.cam, her = r.her; let dof = 0, centre = true, ex = 1, held = false;
    const take = t >= TAKE.from && t < TAKE.out, black = t >= TAKE.out && t < TAKE.back, near1 = t >= TAKE.back && t < T.night, name = t >= T.night && t < T.tear + 0.05, dawn = t >= T.tear + 0.05, hero = name || dawn; const breath = Math.sin((t - 6.15) * 1.85), /** how much of the shore is still with us */ shore = t < TAKE.from ? 1 : 0;
    s.clock = C0 + t; s.adapt = k.adapt(t); s.ignite = k.ign(t); s.head = k.head(t); s.hand = k.hand(t); s.look = k.look(t); s.dawn = 0; s.gate = 0; s.meteor = -1; s.fall = -1; s.mist = 1 + 1.6 * (1 - s.ignite); s.drops.length = 0; s.breeze = 1.2 + 1.2 * shore; s.points = k.points(t); s.band = k.band(t); s.fine = t < TAKE.from ? 2 : t < T.night ? 1 : 0; s.streak = (0.030 + 0.030 * smooth(T.ignite, T.lit - 2, t)) * shore; s.visitor = dawn ? 0.08 : 1; s.lamp.i = 0; s.halo.i = 0; s.core = 0; s.beam.i = 0; s.gem.i = 0; s.bead3.r = 0; s.ballGain = 1; s.glint = 0; s.hole.az = 0; s.hole.alt = 0; s.veil = null; s.shaft.i = 0; s.cover = 0; s.fist = 0; s.at.set(0, 0, 0); s.shine = 0.6; s.fill = 0.45 + 0.55 * (1 - shore); s.point = 0; s.tip = null; s.elbow.set(0.34, -1, 0.04); s.gaze.x = 0; s.gaze.y = 0; s.open.az = 0; s.open.alt = 0; s.open.r = 200; s.open.dark = 0.1; s.puffs.length = 0; s.mud = false; s.sill = t < 15; s.wet = 0; s.eye.on = 0; s.eye.alone = false; s.lens.amount = 0; s.corona.i = 0; s.vault.k = 0;
    for (const p of PUFFS) if (t >= p[0] && t < p[0] + 2.2 && (t < T.night) === (p[0] < T.night)) s.puffs.push([C0 + p[0], p[1]]);
    { /* she stands at the edge of the water; at the end of that sentence she goes down and touches it. Then she looks up, and gets up. What made her look up, the end of the whole story will tell (epilogue.ts) */ const on = t < TAKE.from ? 1 : 0; s.squat = on * smooth(9.7, 11.5, t) * (1 - smooth(T.up + 0.5, T.up + 2.7, t)); s.dip = on * smooth(10.5, 11.6, t) * (1 - smooth(T.up + 0.1, T.up + 1.5, t)); s.loose = on * (1 - smooth(T.up + 1.5, T.up + 3.2, t)); s.bow = on * (0.42 + 0.58 * smooth(9.7, 11.4, t)) * (1 - smooth(T.up - 0.35, T.up + 2.2, t)); s.tip = null; s.tipK = 1; }
    /* in profile while she is down at the water, then she turns to the sky */ s.turned = t < TAKE.from ? 62 * (1 - smooth(T.up + 0.5, T.up + 3.0, t)) : 0; s.palm = hero ? 20 : 4; s.reach = 0; s.offer = hero ? 1 : 0; s.hold = hero ? 1 : 0; if (hero) s.head = 0.72; if (dawn) { s.hand = 0.92; s.look = 6; s.turned = 20; /* a little to the side, or her legs are two sticks with a slit between them */ }
    // sky: the arch sinks and closes around the point she is looking at while everything turns
    const turn = clamp((t - T.light) / (T.still - T.light)), close = smooth(0.15, 0.92, turn); s.turn.a = k.turn(t); s.turn.trail = k.trail(t); s.turn.m = smooth(T.light - 0.05, T.light + 0.5, t) * (1 - smooth(T.still - 0.16, T.still, t)); const near = smooth(T.come - 1, T.night, t); s.arch.tilt = 0; s.arch.r = (t < TAKE.out ? 31.2 : 27.6) + 16 * near; s.arch.k = (t < TAKE.out ? 0.86 : 0.46) + 0.2 * near; s.arch.l0 = 24.15 + (264 - 24.15) * (s.turn.a / (Math.PI * 2)); s.hole.on = smooth(T.open, T.open + 0.3, t); s.hole.ring = k.ring(t); s.hole.fire = k.fire(t); s.hole.mist = (1 + 0.9 * smooth(T.DROP, T.DROP + 0.4, t)) * (1 - 0.8 * smooth(T.leave, T.held, t) * (1 - smooth(T.night, T.DROP, t))) * (dawn ? 0 : 1); s.glass = t < T.drop ? 0.2 : 0.5 + 0.06 * smooth(T.light - 1, T.still, t);
    s.bead.i = smooth(TOUCH - 0.03, TOUCH + 0.03, t) * (1 - smooth(T.palm + 0.12, T.palm + 0.34, t)) * (1 + 1.3 * Math.exp(-Math.max(t - TOUCH, 0) * 5)); { const u = clamp((t - TOUCH - 0.10) / (T.palm + 0.06 - TOUCH - 0.10)); s.bead.a = RIM + Math.PI * 2 * u * u * (3 - 2 * u); }
    const w = s.wander; w.i = smooth(T.out + 0.7, T.out + 1.5, t) * (1.6 + 0.7 * breath) * (1 - 0.35 * smooth(T.ignite, T.lit, t)); 
    if (t < TAKE.from) { this.shore(t, c); dof = 0.035; c.focus = 6.4; centre = false; w.az = 0; w.alt = STAR; s.vault.r = inSky(c.fov); s.vault.k = 0.8 * smooth(T.up, T.ignite + 1, t); s.band *= 1.2; }
    else if (take) { // her eye, and in it the night
      const T0 = this.take; T0.pose(t, s); centre = false; held = true; ex = 1.5; T0.apply(t, s, c, her, CALM); s.fill = 0.5; s.mist = 1; const st = T0.star; s.eye.star.az = st.az; s.eye.star.alt = st.alt; s.eye.star.i = st.i * (1 + 0.10 * breath);
      // the only sky is the one in her eye: the vault stands round the middle of it and closes when everything turns
      s.hole.on = 0; s.hole.az = T0.pole.az; s.hole.alt = T0.pole.alt; s.hole.ring = 0; s.hole.fire = 0; s.points = 1; s.band = 1.15; const wide = 2 * Math.asin(Math.min(0.985, s.eye.pupil * 1.09 / 7.2)) / D2R; /* how much of the night the pupil holds, degrees from its middle */ s.arch.tilt = -T0.pole.alt + 42 * (1 - smooth(27.1, 28.5, t)) * smooth(24, 25, t); s.arch.r = 0.74 * wide; s.arch.k = 0.50 + 0.0048 * wide; w.i = 0; }
    else if (black) { // the circle stands over the lake, and she is a witness. Then the star is there again, in the middle of it
      this.black(t, c); s.hand = 1; s.reach = 1; s.palm = 8; s.hole.mist = 10; centre = false; w.i = 0; dof = 0; }
    else if (near1) { // the light has come out to her. The whole hand goes in front of it: it comes through between her fingers, and she closes them
      const L = this.palm; this.take.pose(t, s); centre = false; held = true; s.wet = 0.25; s.elbow.set(1, -0.3, -0.6); this.near(t, s); this.veil(Math.max(t, T.close), c); hand(c, t, CALM ? 0.07 : 0.6); s.fill = 1; s.band = 0; s.hole.on = 0;
      const out = 1 - smooth(T.fist + 0.16, T.night, t), fl = 1 + 0.03 * Math.sin(t * 5.3) + 0.02 * Math.sin(t * 8.7), on = smooth(TAKE.back + 0.04, 55.1, t); this.dir.subVectors(L, c.pos).normalize(); this.set1(s, (6.5 + 3.0 * s.cover) * out * fl * on); s.shine = 0.7; s.points = 0.25 * (1 - s.cover); s.adapt = 1 - 0.55 * s.cover; s.open.dark = 0.05; s.open.r = 1; s.open.az = w.az; s.open.alt = w.alt;
      s.shaft.i = (0.70 + 0.95 * s.cover) * out * fl * on; s.shaft.r = 0.010; s.shaft.z = 3; s.gem.p.copy(L); s.gem.i = (0.075 + 0.020 * s.cover) * out * fl * on; s.beam.p.copy(L); s.beam.i = smooth(54.6, 55.0, t); s.streak = 0.05 * on; dof = 0.010; c.focus = 0.72; s.corona.r = inSky(c.fov); s.corona.i = smooth(54.7, 55.6, t); s.fill = 1.42; }
    else if (t < T.give) this.hero(t, c); else this.flight(CALM ? Math.min(t, T.burst) : t, c); if (!held) c.roll = 0;
    if (t >= TAKE.out && !near1) { /* the hole stands where the lens looks, as large as the circle */ const f = _a.subVectors(c.target, c.pos).normalize(); s.hole.r = inSky(c.fov) * (1 + 0.008 * Math.sin(t * 1.15)); if (t >= T.give) { s.hole.az = Math.atan2(f.x, -f.z) / D2R; s.hole.alt = Math.asin(f.y) / D2R; } }
    if (t < T.ignite) { const q = (t - 5.0) % 5.46; if (t > 5) { s.halo.x = 0; s.halo.z = 0.1; s.halo.r = 0.25 + 0.95 * q; s.halo.i = 0.55 * smooth(0, 0.5, q) * (1 - smooth(2.4, 5.0, q)); } }
    if (t < TAKE.from || black) for (let i = 0, b0 = Math.floor((C0 + t) / 5.46) * 5.46; i < 3; i++) s.drops.push([0, 0.12, b0 - i * 5.46, 0.10 + 0.16 * (1 - smooth(T.up, T.ignite + 1, t))]); // with every breath a small ring
    if (t < TAKE.from) { const a = s.turned * D2R, hx = Math.sin(a) * 0.43, hz = -Math.cos(a) * 0.43; for (const [q, x, v] of [[11.32, 0.09, 0.9], [11.47, -0.09, 0.8], [12.35, 0.08, 0.35], [13.0, -0.08, 0.3], [T.up + 0.35, 0.08, 0.8], [T.up + 0.55, -0.08, 0.7], [T.up + 0.95, 0.05, 0.4], [T.up + 1.3, -0.04, 0.3]] as const) if (t > q) s.drops.push([hx + Math.cos(a) * x, hz + Math.sin(a) * x, C0 + q, v]); }
    if (hero) w.i = 0;
    if (name) { /* THE ONE TOUCH. All through the film her hand has fallen short of the circle; on her name its fingertips lie on the rim. From there a light runs once round it and comes back into her hand */
      const f = _a.subVectors(c.target, c.pos).normalize(), R = inSky(c.fov) * D2R, d = _g.set(0, 0, 0).addScaledVector(f, Math.cos(R)).addScaledVector(_x, Math.sin(R) * Math.sin(RIM)).addScaledVector(_y, Math.sin(R) * Math.cos(RIM)); s.tip = this.rim.copy(c.pos).addScaledVector(d, (c.pos.z + 0.19) / -d.z); s.tipK = smooth(T.DROP + 0.22, TOUCH, t) * (1 - 0.92 * smooth(TOUCH + 0.34, TOUCH + 1.0, t)); s.along.set(0.42, 0.84, -0.34).normalize(); s.pad.set(-0.10, 0.22, -0.97).normalize(); s.elbow.set(0.75, -1, 0.10);
      const u = t - TOUCH; if (u > 0) s.hole.ring += 1.5 * Math.exp(-u * 3.2); }
    // the light in her hand
    let at: ((age: number) => THREE.Vector3 | null) | null = null, gain = 1; 
    if (t >= T.night && t < T.DROP + 0.7) { // behind her: a closed hand with a coal in it. It opens, and the ring stands there
      const held = 1 - smooth(T.DROP - 0.10, T.DROP + 0.34, t), go = smooth(T.DROP - 0.06, T.DROP + 0.03, t) * (1 - smooth(T.DROP + 0.05, T.DROP + 0.60, t)); s.fist = held; her.pose(s); const H = this.palm; her.joint('M1R', H).lerp(her.joint('R2R', _a), 0.5); H.z -= 0.012 + 0.03 * (1 - held); const fl = 1 + 0.07 * Math.sin(t * 9.1) + 0.05 * Math.sin(t * 14.3); s.gem.p.copy(H); s.gem.i = 0.190 * held * fl * (t < T.DROP ? 1 : 1 - smooth(T.DROP, T.DROP + 0.2, t)) + 0.075 * go; s.beam.p.copy(H); s.beam.i = 1.15 * held * fl * (t < T.DROP ? 1 : 0) + 0.5 * go; at = () => H; gain = 0.5 * go;
    } else if (t >= T.palm && t < T.tear + 0.30) { // it gathers in the open hand and leaps
      her.pose(s); const H = this.palm; her.joint('M1R', H).add(_a.set(0, 0.016, -0.034)); const q = t - T.give; at = age => { const u = q - age; if (u < 0) return age < 0.02 ? this.p1.copy(H) : null; this.gift(u, this.p1); return u < 0.34 ? this.p1.lerpVectors(H, _g.set(0.44, 0.50, -4.6), smooth(0, 0.34, u) * 0.4 + 0.6 * u / 0.34) : this.p1; }; const L = at(0)!; gain = 0.85 * smooth(T.palm, T.give, t) * (1 - smooth(T.tear + 0.05, T.tear + 0.30, t)); s.beam.p.copy(L); s.beam.i = 0.40 * smooth(T.palm + 0.2, T.give, t) * (1 - smooth(1.3, 1.9, q)); s.gem.p.copy(L); s.gem.i = 0.010 * smooth(T.palm, T.give, t) * (1 - smooth(0.05, 0.4, q)); for (let i = 0; i < 9; i++) { const u = 0.30 + i * 0.13; if (u > q) break; this.gift(u, _g); if (_g.y < 1.3) s.drops.push([_g.x, _g.z, C0 + T.give + u, 0.9]); }
    } if (!dawn || t < T.sun + 0.2) r.trailOf(at, gain, t < T.DROP + 0.7 && t >= T.night ? 0.006 : t >= T.palm && t < T.give + 0.4 ? 0.010 + 0.075 * smooth(T.give, T.give + 0.4, t) : 0.085);
    if (dawn) { // the ridge, the sun behind it, her hand on its rim; out of its middle he comes
      const X = 0.33; s.at.set(X, (r.ground(_a.set(X, 0, RIDGE_Z))?.y ?? 0.5) - 0.012, RIDGE_Z); const f = _a.subVectors(c.target, c.pos).normalize(), q = t - T.tear - 0.05; s.lamp.az = Math.atan2(f.x, -f.z) / D2R; s.lamp.alt = Math.asin(f.y) / D2R; s.lamp.i = 2.0 * smooth(0, 0.15, q); ex = 0.46; { /* light runs into the black sun from its rim; at the end its heart burns out again */ const go = clamp((t - T.burst + 0.08) / (T.cross - T.burst + 0.08)); s.core = 0.965 * Math.max(1 - smooth(0.02, 0.42, q), smooth(0.0, 0.95, go)); s.lamp.r = inSky(c.fov) * D2R; s.hole.on = Math.max(1 - smooth(0, 0.3, q), smooth(0, 0.3, go)); } s.gem.p.set(-0.4, 1.9, RIDGE_Z - 6.5); s.gem.i = 5.0 * smooth(0.3, 1.0, q); s.fill = 1; s.points = 0; s.band = 0; s.breeze = 0.7; centre = false; ctx.rider.wake = 0; /* she stands in the water: it answers her */ for (let i = 0; i < 5; i++) s.drops.push([X + (i & 1 ? 0.05 : -0.05), RIDGE_Z + 0.02, C0 + T.sun - 0.9 + i * 0.52, 1.3]);
      // the light is in her hand once more; it leaves it, and it is him
      if (t > T.sun + 0.2) { her.pose(s); const H = this.palm; her.joint('M1R', H).add(_a.set(0.004, 0.018, 0.045)); const go = (age: number) => { const u = clamp((t - age - C.leaves) / (C.him - C.leaves)), e = u * u * (0.4 + 0.6 * u); return this.p1.set(c.pos.x + 0.36, c.pos.y + 0.20, c.pos.z + 0.10).lerp(H, 1 - e); }; const u = t - C.leaves; r.trailOf(age => age * 0.35 > Math.max(u, 0) + 0.02 ? null : go(age * 0.35), (0.42 * smooth(T.sun + 0.35, T.him, t) + 0.5 * smooth(0, 0.1, u)) * (1 - smooth(C.him - 0.02, C.him + 0.03, t)), 0.012 + 0.012 * smooth(0, 0.2, u)); } }
    if (centre) { const f = _a.subVectors(c.target, c.pos).normalize(); w.az = Math.atan2(f.x, -f.z) / D2R; w.alt = Math.asin(f.y) / D2R; }
    if (!held) breathe(c, t, t < TAKE.from ? 0.6 : hero && t < T.give ? 0.03 : dawn && t > T.ridge ? 0.12 : 0.2); c.dof = dof;
    this.circle(t, s); frame(c, ctx.camera.aspect || 1.78);
    stage.look({ exposure: ex, letterbox: 0.1, black: Math.max(this.gate ? 1 : 0, this.dipK()), bloom: t > T.DROP ? 1.15 : t >= T.night ? 2.1 : 1 + 0.25 * smooth(T.open, T.still, t) + (near1 ? 0.25 : 0), saturation: 1 + 0.10 * smooth(T.sun, T.him, t) - 0.22 * (near1 ? 1 : 0) });
     this.ride(t, dt); const ti = this.title; ti.attach(r.fx); if (ti.ready) { ti.place({ pos: _a.set(0, WORD.y, WORD.z + 1), target: _b.set(0, WORD.y, WORD.z) }, 1, WORD.w); ti.set({ on: t < T.word ? 0 : 1, heat: track([T.word, 1.9], [T.word + 0.9, 0.42, 'out'], [T.give, 0.12, 'io'], [T.tear - 0.12, 0.2], [T.tear + 0.02, 1.6], [T.tear + 1.0, 0.8, 'out'])(t), broken: t >= T.tear ? t - T.tear : -1, clock: t, fade: smooth(T.word - 0.001, T.word + 0.10, t) * (1 - smooth(T.tear + 0.30, T.tear + 0.68, t)), key: _k.set(0, 0, -1), hit: _h }); }
  }
  /** nobody has touched anything yet */ private get gate() { return !this.began && !this.playing && this.t <= 0; }
  /** what the picture does with the circle: how black it is outside, the ring of the gate that opens to it, its star */
  private circle(t: number, s: NightState) {
    const o = s.ring, go = (this.jumpTo >= 0 ? 1 - smooth(0.2, 0.7, this.dip) : 1); o.all = 1 - smooth(T.out + 0.45, T.out + 1.5, t); o.r = CALM ? 1 : GATE + (1 - GATE) * (1 - (1 - clamp(t / 2.4)) ** 3); o.i = 0.85 * smooth(0, 0.35, t) * (1 - smooth(2.5, 4.3, t)) * go; o.star = (0.75 + 0.25 * Math.cos((t - 1) * 1.848)) * smooth(0.02, 0.35, t) * (1 - smooth(T.out + 0.5, T.out + 1.4, t)) * go; if (t >= TAKE.out && t < TAKE.back) o.star = 1.25 * smooth(T.come - 0.2, T.come + 1.0, t); /* the star is there again */
    const q = (a: number, b: number, d: number) => { o.from = a; o.to = b; o.dark = d; };
    if (t < T.up + 1.4) { /* out of the ring comes a whole night: what was black outside it opens to the edges of the picture */ const e = smooth(T.out + 0.4, T.lake + 0.9, t), g = smooth(T.up - 0.4, T.up + 3.0, t); q((0.25 + 1.35 * e) + 0.20 * g, (0.5 + 3.0 * e) + 0.05 * g, 1 - 0.55 * e); } else if (t < TAKE.from) { const g = smooth(T.up - 0.4, T.up + 3.0, t); q(1.60 + 0.20 * g, 3.5 + 0.05 * g, 0.45 + 0.55 * g); }
    else if (t < TAKE.out) q(1.06, 2.5, 0.96); else if (t < TAKE.back) q(1.6, 3.2, 1); else if (t < T.night) q(1.30, 3.3, 0.95); else if (t < T.tear) q(1.35, 3.2, 1); else q(1.5, 3.4, 1);
  }
  private rim = new THREE.Vector3(); private palm = new THREE.Vector3(); private p1 = new THREE.Vector3(); private gap = new THREE.Vector3(); 
  /** her hand comes up and lays the gap between her first two fingers over the light */
  private near(t: number, s: NightState) { const a = this.side, d = this.v; this.veil(Math.max(t, T.close), a); d.subVectors(a.target, a.pos).normalize(); s.hand = smooth(TAKE.back + 0.05, T.close + 0.45, t); s.cover = smooth(T.close + 0.10, T.close + 1.05, t); s.fist = smooth(T.fist, T.night - 0.02, t); s.veil = this.gap.copy(a.pos).addScaledVector(d, 0.600); s.veil.y += 0.030 * s.fist; s.palm = 56; this.palm.copy(a.pos).addScaledVector(d, 0.70); }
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
    const { stage } = this, r = stage.ctx.realm; if (!r) return; this.star.set(this.gate ? 1 : 1 - smooth(0.02, 0.40, t)); /* from the first touch the star is in the picture itself */
    if (r.id === 'night' && (t < T.cross || stage.has('deep'))) { stage.lens(0); this.night(Math.min(t, T.cross), dt); } else if (this.free || r.id === 'night' || this.there()) this.beyond(t, dt); else { stage.burst(1, false, LIGHT); stage.ctx.player.frozen = true; }
    const last = this.last; this.last = t; for (const c of [TAKE.from, TAKE.front, TAKE.out, TAKE.back, T.night]) if ((last < c) !== (t < c)) stage.cut();
  }
  /** the engine keeps the last picture on the screen while a world warms up; nobody may start flying behind it */
  private there() { const { stage } = this; return stage.ctx.realm?.id === 'deep' && !stage.engine?.hold; }
  /** the light opens again, and he is already flying: from here on the hands on the controls are the visitor's */
  private free = false; get steering() { return this.t >= T.cross; }
  private beyond(t: number, dt: number) {
    const { stage } = this, { ctx } = stage, r = ctx.realm!, p = ctx.player, q = Math.max(0, t - T.cross), S = r.spawn, v = Math.max(S.speed, 24); if (r.id === 'night') (r as Night).film = null;
    if (!this.free) { this.free = true; ctx.rider.wake = 1; this.title.set({ on: 0, heat: 0, broken: -1, clock: 0 }); stage.free(); p.frozen = false; ctx.input.enabled = true; p.teleport(S.position, S.yaw, v, S.pitch); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
    if (ctx.shot && dt === 0 && q > 0) { const f = _a.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); p.teleport(_b.copy(S.position).addScaledVector(f, v * q), S.yaw, v, S.pitch); ctx.rider.teleport(); ctx.rig.snap(); }
    if ('ignite' in r) try { (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); } catch { /* read only */ } this.meet = 1 - smooth(0.35, 1.85, q); if (r.id === 'deep' && this.meet > 0) ctx.rig.override = this.welcome; else if (ctx.rig.override === this.welcome) ctx.rig.override = null; stage.burst(0, true); stage.look({ letterbox: 0.1 * (1 - smooth(0.2, 1.7, q)), exposure: 1 + 1.5 * (1 - smooth(0.0, 1.3, q)) }); /* the ring he flew through is the ring he comes out in front of */
  }
  /** the Deep opens with the shadow of its hole (0.404 = the tangent of its radius, seen from the spawn) in the same circle; then the lens goes over to the visitor */
  private meet = 0; private welcome = (s: CineState) => { const e = this.meet, t0 = Math.tan(s.fov * D2R / 2), t = t0 + (0.404 / span(this.stage.ctx.camera.aspect || 1.78) - t0) * e, f = _a.subVectors(s.target, s.pos), d = f.length(); if (e <= 0 || d < 1e-3) return; f.divideScalar(d); const to = _b.subVectors(EYE, s.pos).normalize(); to.applyAxisAngle(_d.crossVectors(to, _y).normalize(), -Math.atan((1 - 2 * RING.y) * t)); f.lerp(to, e).normalize(); s.fov = 2 * Math.atan(t) / D2R; s.target.copy(s.pos).addScaledVector(f, d); };
  /** after a jump: put the rider down without a streak */
  settle(t: number) { this.shown = false; this.free = false; this.apply(t, 0); if (t >= C.him && t < T.cross) { const p = this.stage.ctx.player; p.prevPos.copy(p.pos); this.stage.ctx.rider.teleport(); } }
  finish() {
    const { stage } = this, { ctx } = stage, r = ctx.realm!; if (!this.free) this.beyond(T.end, 0); if (ctx.rig.override === this.welcome) ctx.rig.override = null; this.title.dispose(); stage.burst(0, true); stage.look({}); let q = T.end - T.cross; if ('ignite' in r) stage.tails.push(dt => { q += dt; if (ctx.realm !== r) return false; (r as any).ignite = 0.12 + 0.88 * smooth(0.0, 3.0, q); return q < 3.1; });
  }
}
/** her fingertips lie on the rim: when, and where on it (rad from the top) */ const TOUCH = 58.0, RIM = 1.16; const RIDGE_Z = -100; /** altitude of the first star (degrees): over her head when we stand behind her */ const STAR = 6.5; /** the ring of the gate (index.html, ui/hints.ts) as a share of the circle */ const GATE = 0.243;
/** when she breathes out, and how much */
const PUFFS: [number, number][] = [[21.2, 0.8], [55.0, 1]];
/** a lens in a hand that breathes with her */
function hand(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * k; c.pos.x += 0.0030 * k * (Math.sin(t * 0.91) + 0.5 * Math.sin(t * 2.03 + 1)); c.pos.y += 0.0036 * k * (Math.sin(t * 1.15 + 0.4) + 0.4 * Math.sin(t * 2.7)); c.target.x += d * 0.0050 * (Math.sin(t * 0.77 + 2) + 0.45 * Math.sin(t * 1.93)); c.target.y += d * 0.0056 * (Math.sin(t * 1.15) + 0.35 * Math.sin(t * 2.41 + 2)); c.roll = k * 0.0060 * (Math.sin(t * 0.63 + 1) + 0.5 * Math.sin(t * 1.49)); }
/** a smooth way through [seconds, x, y, z], for anything that flies */
function path(k: [number, number, number, number][]) { const f = camera(k.map(q => ({ at: q[0], pos: [q[1], q[2], q[3]] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 1 }))); const st: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 1, roll: 0 }; return (t: number, o: THREE.Vector3) => { f(t, st); return o.copy(st.pos); }; }
/** hand-held by someone who is holding their breath */
export function breathe(c: CineState, t: number, k: number) { const d = c.pos.distanceTo(c.target) * 0.0016 * k; c.target.x += d * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 1.71 + 1)); c.target.y += d * (Math.sin(t * 0.61 + 2) + 0.5 * Math.sin(t * 1.37)); c.pos.y += 0.006 * k * Math.sin(t * 0.7); }
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3(), _g = new THREE.Vector3(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _x = new THREE.Vector3(1, 0, 0), _gaze = new THREE.Vector3(0.0168 + 0.017, 0.9668, -0.0590 - 0.0985), _brow = new THREE.Vector3(0.0168, 1.0668, -0.0590), _temple = new THREE.Vector3(0.0168 + 0.0985, 0.9668, -0.0590 + 0.017), _h = new THREE.Vector2(-0.142, 0), _h3 = new THREE.Vector3(), /** her right eye and the tip of her middle finger, in the pose she was carved in */ _eye = new THREE.Vector3(0.0168, 0.9668, -0.0590); void damp;
