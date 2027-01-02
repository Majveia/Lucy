import * as THREE from 'three';
import type { CineState, RealmId } from '../core/types';
import type Night from '../realms/night/index';
import type { NightState } from '../realms/night/state';
import { RING, frame, span } from '../realms/night/ring';
import { clamp, damp, lerp, smooth } from '../core/math';
import { camera, Film, LoneStar, ramp, Stage, track } from './timeline';
import { breathe } from './intro';
import { Hand } from './hand';
import { Title } from './title';

/** `wait`: the seventh note stands, and the clock of the film with it, until the eighth has been sung */
export const E = { silence: 0, lake: 2.6, night: 6.0, saw: 11.8, cross: 11.4, two: 14.6, wait: 21.6, you: 22.4, dink: 28.2, marvel: 32.4, dawn: 31.3, meant: 37.4, title: 42.0, free: 48.8, end: 50.8 } as const;
/** his note, in seconds: from here on it has been heard, and from here on strings and choir carry it */
const HEARD = 1.6, FULL = 2.5, /** nobody touches anything: the ring opens, then she hums it herself */ ASK = 8, ALONE = 30, /** and whatever happens, not longer than this */ LAST = 90;
/** where his star stands for her, degrees; how she stands to it in the picture: in profile */ const AZ = 8, ALT = 14, PROFILE = 64;

/**
 * The same night, from the other side of the light. The player is the star. She has not looked up yet. One small voice
 * sings the seven notes, and everything waits: he has to sing the eighth himself, and as long as his hand stays there
 * his light runs over the water to her, she lifts her head, the first look there ever was, and her hand comes up to him.
 * All of the picture is a function of the time and of `sung`, the seconds of his note she has heard.
 */
export class Epilogue extends Film {
  readonly name = 'epilogue'; readonly duration = E.end; private title: Title; private steer = new THREE.Vector2(); private steerV = new THREE.Vector2(); /** the touch belongs to the star now, not to the skip: from the moment it moves until the three words have died away */ get steering() { return this.t > E.cross && this.t < E.dink - 0.6; } private jump = false; private hand: Hand;
  constructor(stage: Stage, private star: LoneStar) {
    super(stage); const { ctx } = stage, a = ctx.audio; this.hand = new Hand(ctx); this.title = new Title(ctx); void this.title.build(); const say = (at: number, id: string) => this.cue(at, () => stage.say(id)); say(E.night, 'end_1'); say(E.saw, 'end_2'); say(E.you, 'end_3'); say(E.dink, 'end_4'); say(E.marvel, 'end_5'); say(E.meant, 'end_6');
    this.cue(0.02, () => { a.cue('end.silence'); }); this.hold(0.6, () => stage.ctx.realm?.id === 'night' || !stage.has('night')); this.cue(0.5, () => void stage.enter('night')); this.cue(E.lake, () => { a.setRealm('night'); a.cue('end.lake'); }); this.cue(E.cross, () => { a.play('shimmer', { gain: 0.35, rate: 0.7 }); });
    this.cue(E.wait, () => { if (!this.caught) a.cue('end.sing', { on: false, n: 0 }); }); this.hold(E.wait, () => this.caught); this.cue(E.dawn, () => a.cue('end.dawn')); this.cue(E.title, () => a.cue('end.title'));
  }
  realmAt(): RealmId { return 'night'; }
  skip() { const a = this.stage.ctx.audio; this.hush(); this.caught = true; /* the last sound of the work belongs to everybody */ if (this.t < E.title) { a.cue('end.dawn'); a.cue('end.title'); } if (this.t < E.free - 1.5) { this.jump = true; this.t = E.free - 1.5; this.stage.cut(); } else this.t = E.end - 0.02; }

  // ------------------------------------------------------------------ the eighth note
  /** seconds of his note she has heard (the picture), how much of it was left after he let go, the seconds of this breath */ private sung = 0; private floor = 0; private breath = 0; private on = false; /** 0..1 how bright he is for it */ private glow = 0; private caught = false; private got = FULL; private gotB = FULL; /** he sings before it is his turn: nothing sounds, but the star answers */ private spark = 0; private tries = 0; private quiet = 0; private waited = 0; private asked = false; private hums = false; private posed = -1; private drips: [number, number, number, number][] = [];
  /** is it his turn? */ get listening() { return !this.caught && this.playing && this.t >= E.wait - 1e-3 && this.t < E.you; }
  /** for the harness: as if he had been singing for `s` seconds; < 0 = nobody has touched anything */
  pose(s: number) { this.posed = s; }
  private ask(on: boolean) { if (on === this.asked) return; this.asked = on; /* the ring of the gate, round his star this time, and the word it has always had for this */ this.stage.ctx.ui.hint(on ? 'sing' : '', on ? 86400 : 0.01); }
  private hush() { this.ask(false); if (this.on) { this.on = false; this.stage.ctx.audio.cue('end.sing', { on: false, n: this.tries }); } }
  private listen(dt: number) {
    const { ctx } = this.stage, a = ctx.audio, down = this.hand.down; this.waited += dt;
    if (this.hums) { this.breath += dt; this.sung += dt; if (this.breath >= FULL + 0.4) this.take(); return; }
    if (down && !this.on) { this.on = true; this.breath = 0; this.tries++; this.ask(false); a.cue('end.sing', { on: true }); ctx.input.rumble(0.05, 0.25, 120); }
    // every breath she has heard counts: who only ever taps is understood in the end as well
    if (!down && this.on) { if (this.breath >= (this.tries < 10 ? HEARD * Math.pow(0.72, Math.max(0, this.tries - 2)) : 0)) { this.take(); return; } this.on = false; this.quiet = 0; /* her head sinks a little: she has heard something */ this.floor = Math.min(0.95, 0.62 + 0.11 * this.tries); a.cue('end.sing', { on: false, n: this.tries }); }
    if (this.on) { this.breath += dt; this.sung += dt; if (this.breath >= FULL) this.take(); return; }
    this.sung = Math.max(Math.min(this.sung, this.floor), this.sung - dt * (0.25 + 0.38 * this.sung)); this.quiet += dt; if (this.quiet > ASK && this.quiet < ALONE - 3) this.ask(true); else this.ask(false);
    if (this.quiet > ALONE || this.waited > LAST) { this.hums = true; this.breath = 0; a.cue('end.sing', { on: true, hum: true }); }
  }
  /** strings and choir take it out of his hand; the clock goes on */
  private take() { if (this.caught) return; this.ask(false); this.caught = true; this.got = this.sung; this.gotB = this.breath; this.on = false; this.stage.ctx.audio.cue('end.you', { held: !this.hums }); this.stage.ctx.input.rumble(0.25, 0.5, 420); }

  // ------------------------------------------------------------------ the lens
  private wide = camera([
    { at: 0, pos: [0, 0.70, 10.6], target: [0, 0.76, 0], fov: 62 }, { at: E.lake + 1, pos: [0, 0.70, 10.6], target: [0, 0.76, 0], fov: 62 }, { at: E.saw, pos: [0, 0.70, 9.9], target: [0, 1.35, 0], fov: 64 }, { at: E.two, pos: [0, 0.64, 9.5], target: [0, 2.2, 0], fov: 68 },
  ]);
  /** the one shot of the ending: his star is the middle of the circle the film began with, she is down on her heels at the left of it, and the lens comes nearer only while he sings */
  private two(c: CineState, x: number, t: number, asp: number, dir: THREE.Vector3) {
    const fov = 50, tn = Math.tan((fov * D2R) / 2) * RING.d / span(asp), near = smooth(0.5, 3.9, x), up = smooth(1.5, 0.8, asp), D = lerp(2.45, 1.58, near) * (1 - 0.24 * up) * (1 - 0.06 * smooth(E.two, E.wait, t)), side = Math.min(lerp(0.47, 0.44, near) * asp, lerp(0.84, 0.785, near)) * tn * D; const s = Math.sin(AZ * D2R), k = Math.cos(AZ * D2R);
    c.pos.set(-s * D + k * side, lerp(0.40, 0.47, near), k * D + s * side); c.target.copy(c.pos).addScaledVector(dir, 10); c.fov = fov; c.roll = 0; c.dof = 0; c.focus = D; return D;
  }
  private dawnCam = camera([
    { at: E.dink - 0.6, pos: [0, 0.78, 7.4], target: [0, 1.25, 0], fov: 58 }, { at: E.meant, pos: [0, 0.92, 8.4], target: [0, 1.75, 0], fov: 60 }, { at: E.title, pos: [0, 1.25, 9.6], target: [0, 2.45, 0], fov: 60 }, { at: E.end, pos: [0, 1.7, 11.2], target: [0, 2.7, 0], fov: 60 },
  ]);
  private wi = track([E.cross - 0.4, 0.9], [E.cross + 1.5, 2.6], [E.two, 2.4], [E.wait, 2.2], [E.dink - 0.6, 2.2], [E.dink, 5], [E.title, 3.5], [E.free, 5]); private az = track([E.cross - 0.4, -40], [E.two - 0.01, -20, 'in'], [E.two, AZ - 17], [E.wait - 1.2, AZ, 'out'], [E.dink - 0.61, AZ], [E.dink - 0.6, 19.5], [E.meant, 18.5], [E.title + 3, 21.5, 'io'], [E.free, 4, 'io']); private alt = track([E.cross - 0.4, 13], [E.two - 0.01, 25, 'in'], [E.two, ALT + 7], [E.wait - 1.2, ALT, 'io'], [E.dink - 0.61, ALT], [E.dink - 0.6, 27.5], [E.meant, 28], [E.free, 9, 'io']); private dawnK = track([E.dawn, 0], [E.meant, 0.22, 'in'], [E.free, 0.62, 'io'], [E.end, 0.68]);
  apply(t: number, dt: number) {
    const { ctx } = this.stage, r = ctx.realm as Night | null; this.star.set(1 - smooth(E.lake - 0.9, E.lake - 0.1, t)); if (!r || r.id !== 'night') return; const s: NightState = (r.film ??= r.fresh()); const asp = ctx.camera.aspect || 1.78, close = t >= E.two && t < E.dink - 0.6, over = t > E.wait + 1e-3 || this.caught;
    if (dt > 0 && this.listening) this.listen(dt);
    // the player holds the light; while he sings it stands still and comes into the middle
    if (dt > 0) { const i = ctx.input, on = this.steering ? 1 : 0; ctx.input.enabled = on > 0; const held = this.on || over ? 0.25 : 1, wx = on * held * clamp(i.move.x + i.look.x * -24, -1, 1), wy = on * held * clamp(i.move.y + i.look.y * 24, -1, 1); this.steerV.x += (wx * 9 - this.steerV.x) * damp(dt, 0.5); this.steerV.y += (wy * 6 - this.steerV.y) * damp(dt, 0.5); this.steer.addScaledVector(this.steerV, dt * (on ? 1 : 0)); const R = close ? [11, 5, 8] : [16, 9, 12]; this.steer.x = clamp(this.steer.x, -R[0], R[0]); this.steer.y = clamp(this.steer.y, -R[1], R[2]); const home = damp(dt, this.on || over || this.hums ? 0.55 : this.asked ? 1.4 : close ? 5 : 6); this.steer.multiplyScalar(1 - home); }
    // what she has heard
    const x = over ? this.got + Math.max(0, t - E.wait) : this.posed >= 0 && !this.playing ? this.posed : this.sung, sings = this.on || over || this.hums || (this.posed > 0 && !this.playing), br = over ? this.gotB + Math.max(0, t - E.wait) : this.posed >= 0 && !this.playing ? this.posed : this.breath; if (dt > 0) this.glow += ((sings ? (this.hums && !over ? 0.55 : 1) : 0) - this.glow) * damp(dt, sings ? 0.09 : 0.42); else if (!this.playing) this.glow = sings ? 1 - Math.exp(-br / 0.09) : 0;
    if (dt > 0) { const e = this.steering && t < E.wait && this.hand.down ? 1 : 0; this.spark += (e - this.spark) * damp(dt, e ? 0.07 : 0.45); } const on = close ? this.glow : 0, flash = on * 1.5 * Math.exp(-br * 2.9), look = close ? 0.06 * smooth(0.25, 0.55, x) + 0.94 * smooth(0.55, 1.55, x) : t >= E.dink - 0.6 ? 1 : 0, rise = close ? smooth(1.0, 3.7, x) : 0;
    s.clock = 40 + 6.2 + (t - E.lake) + this.waited; /* while she speaks of the light the others go out, one after the other, down to the horizon; what she saw has lit them again */ s.ignite = t < E.two ? 1 - smooth(E.cross + 0.2, E.two - 0.2, t) : close ? smooth(E.you + 1.5, E.dink - 0.7, t) * 0.92 : 1; s.adapt = smooth(E.lake, E.lake + 4.5, t) * (1 + 0.35 * (1 - s.ignite)); s.fine = close ? 2 : 0; s.breeze = close ? 1.5 : 1; s.dawn = this.dawnK(t); s.glass = 0.2; s.meteor = -1; s.fall = -1; s.mist = 1 + 1.6 * (1 - s.ignite); s.gate = smooth(E.free - 1, E.end, t);
    s.wander.i = t < E.cross - 0.4 ? 0.9 : this.wi(t) * (close ? 0.9 + 0.14 * Math.sin(s.clock * 1.85) * (1 - on) + 0.75 * on + 1.1 * flash : 1) * (1 + 0.65 * this.spark); s.wander.az = this.az(t) + this.steer.x; s.wander.alt = this.alt(t) + this.steer.y;
    // she: on her heels at the edge of the water, both hands in it. Afterwards she stands
    const down = t < E.dink - 0.6 ? 1 : 0; s.mud = !close; s.squat = down * (1 - 0.10 * look); s.dip = down; s.bow = down * (1 - 0.92 * look); s.head = look; s.turned = down ? AZ + PROFILE : 0; s.look = down * 17 * look; s.gaze.x = down * -9 * look; s.gaze.y = down * 5 * look; s.toward = down; s.pale = down * 0.85; s.palm = down ? 8 + 44 * rise : 8; s.hand = down ? rise : track([E.dink - 0.6, 1], [E.meant + 2, 0.12, 'soft'])(t); s.at.set(0, down ? -0.034 : 0, 0);
    // his light: on the water, on her
    const b = smooth(E.you + 2.2, E.dink, t); s.band = close ? lerp(0.5, 0.7, b) : 1; s.points = 1; s.shaft.i = close ? 0.05 + 0.50 * on + 0.42 * flash : 0; s.shaft.r = 0.010; s.shaft.z = 4; s.shaft.az = s.wander.az; s.shaft.alt = s.wander.alt; s.streak = close ? 0.034 + 0.016 * on : 0.028; s.lane.i = 0.95 * on; s.lane.k = on > 0.004 ? 1.04 * smooth(0.10, 0.80, br) : 0;
    const c = this.stage.cam; let D = 0; if (t < E.two) this.wide(t, c); else if (close) { const a = AZ * D2R, e = ALT * D2R; D = this.two(c, x, t, asp, _d.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e))); } else this.dawnCam(t, c); breathe(c, s.clock - 43.6, close ? 0.10 : 0.6); if (close) frame(c, asp);
    if (close) { const a = s.wander.az * D2R, e = s.wander.alt * D2R; _d.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); s.gem.p.copy(c.pos).addScaledVector(_d, D + 0.30); s.gem.i = 0.10 + 1.0 * on * smooth(0.25, 0.95, br) + 0.25 * flash; /* the place under his star: as far out as the lens can still tell water from shore */ s.lane.x = c.pos.x + Math.sin(a) * 7.5; s.lane.z = c.pos.z - Math.cos(a) * 7.5; } else s.gem.i = 0;
    this.water(s, x, close, dt); this.stage.look({ exposure: close ? 1.12 : 1, letterbox: 0.1 * (1 - ramp(E.free, E.end)(t)), black: this.jump ? 0 : 1 - smooth(E.lake - 0.1, E.lake + 1.8, t) });
    const ti = this.title; ti.attach(r.fx); if (ti.ready) { _t.set(0, 118, -420); ti.place({ pos: _p.set(0, 118, -419), target: _t }, 1, 250); ti.set({ on: ramp(E.title, E.title + 3.4, 'out')(t), heat: track([E.title, 1.2], [E.title + 2.5, 0.55, 'out'], [E.end, 0.3])(t), broken: -1, clock: t, fade: 1 - smooth(E.end - 0.2, E.end + 4, t), key: _p.set(0, -0.2, -1).normalize() }); }
    this.stage.lens(ramp(E.free, E.end, 'io')(t)); if (t < E.free) this.freed = false; else if (!this.freed && (dt > 0 || ctx.shot)) this.release(r); const last = this.last; this.last = t; for (const k of [E.two, E.dink - 0.6]) if ((last < k) !== (t < k)) this.stage.cut();
  }
  /** rings on the lake: her hands move a little in it with every breath; then one comes out, and what falls from its fingers */
  private water(s: NightState, x: number, close: boolean, dt: number) {
    s.drops.length = 0; if (!close) return; const a = (AZ + PROFILE) * D2R, sx = Math.sin(a), sz = -Math.cos(a), at = (f: number, r: number): [number, number] => [sx * f - sz * r, sz * f + sx * r], c = s.clock; for (let k = 0; k < 3; k++) { const n = Math.floor((c - 1.1 * k) / 3.4) - k, when = n * 3.4 + 1.1 * k + 0.35 * Math.sin(n * 5.1), p = at(0.43, k % 2 ? 0.07 : -0.09); if (c > when) s.drops.push([p[0], p[1], when, 0.16 + 0.07 * Math.sin(n * 2.3)]); }
    /* and the drops themselves, on their way down */ s.fall = -1; const TH: [number, number, number, number][] = [[1.12, 0.44, 0.06, 0.9], [1.62, 0.47, 0.03, 0.55], [2.05, 0.50, 0.05, 0.42], [2.75, 0.52, 0.02, 0.34], [3.9, 0.53, 0.04, 0.26]]; for (const [q, f, r] of TH) { const u = q - x; if (u > 0 && u < 0.26 && q > 1.3) { const p = at(f, r); s.fall = 4.9 * u * u; s.fallAt.set(p[0], 0, p[1]); } }
    if (dt > 0) { for (const [q, f, r, v] of TH) if (this.heard < q && x >= q) { const p = at(f, r); this.drips.push([p[0], p[1], c, v]); } this.heard = x; if (this.drips.length > 7) this.drips.shift(); s.drops.push(...this.drips.filter(d => c - d[2] < 14)); } else if (!this.playing) for (const [q, f, r, v] of TH) if (x >= q) { const p = at(f, r); s.drops.push([p[0], p[1], c - (x - q), v]); }
  }
  private heard = 0;
  private last = 0; private freed = false;
  /** the light comes down on the water and is the rider again */
  private release(r: Night) { this.freed = true; const { ctx } = this.stage, p = ctx.player; p.frozen = false; p.teleport(r.spawn.position, r.spawn.yaw, 12, 0); ctx.rider.setVisible(true); ctx.rider.teleport(); ctx.rig.snap(); }
  settle() { /* nothing rides here */ }
  finish() { this.hush(); this.hand.dispose(); const { ctx } = this.stage, r = ctx.realm as Night | null; this.star.set(0); if (r?.id === 'night') { if (!this.freed) this.release(r); r.dawn = this.dawnK(E.end); r.film = null; r.awaken = 1; } this.stage.look({}); this.stage.free(); const ti = this.title; let k = 0; const fade = () => { k += 1 / 60; ti.set({ on: 1, heat: 0.3, broken: -1, clock: E.end + k, fade: Math.max(0, 1 - k / 7) }); if (k < 7 && ctx.realm === r) requestAnimationFrame(fade); else ti.dispose(); }; if (ctx.shot) ti.dispose(); else fade(); }
}
const D2R = Math.PI / 180, _t = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3();
