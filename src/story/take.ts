import * as THREE from 'three';
import type { CineState } from '../core/types';
import type { Her } from '../realms/night/figure';
import type { EyeState, NightState } from '../realms/night/state';
import { clamp, smooth } from '../core/math';
import { camera, ramp, track } from './timeline';

/**
 * The one take. From the first light on the lake the lens is never cut: it stands behind her, glides over her wet
 * shoulder as she turns her face, into her right eye, and stays there for half a minute. Everything her voice speaks of
 * happens on the wet skin of that eye: one star; her finger, that takes it away and gives back more; the night with
 * somebody small in it; a tear that holds it upside down; the ring where it fell; the sky that turns; the dark in the
 * middle that opens. Then the light comes out to her, the lens gives way, and her hand goes in front of it.
 */
export const TAKE = { /** the lens leaves the shore */ from: 18.5, /** it has arrived */ to: 24.9, /** it lets go of the eye */ back: 53.86, /** and stands beside her */ beside: 55.45 } as const;
const D2R = Math.PI / 180, V = THREE.Vector3;
/** her finger over the star: 0 = on it, 1 = just clear of it; `i` = how much of it there is */
const FINGER = { off: track([22.4, 4.2], [24.0, 1.45, 'out'], [24.55, 0, 'io'], [25.25, 0], [25.75, 0.95, 'out'], [26.45, 0, 'io'], [27.22, 0], [28.05, 1.7, 'out'], [29.2, 5, 'in']) };
const E = {
  /** x, y, z of the lens in the frame of the eye (mm); target: the point it looks at (mm) and the height of the picture there (mm) */
  lens: camera(([[0, -19, -7, 82, 0.3, 0.5, 30], [23.6, -19, -7, 82, 0.3, 0.5, 30], [25.0, -15, -6, 78, 0.2, 0.2, 19.0], [27.2, -13, -5.5, 75, 0, 0, 15.6], [30.0, -12, -5, 73, -0.2, -0.05, 14.2], [33.2, -10, -4, 72, -0.1, -0.5, 13.6], [35.8, -6, -2, 70, 0.55, -2.75, 10.2], [37.7, -6, -1.5, 70, 0.6, -2.85, 9.9], [40.4, -9, -3, 70, 0, -0.85, 9.8], [43.2, -9, -4, 71, 0, -0.15, 12.2], [47.6, -8, -3.5, 71, 0, 0, 13.6], [50.5, -7, -3, 71, 0, 0, 13.0], [53.0, -4, -1.8, 70, 0, 0, 12.0], [54.6, -4, -1.8, 70, 0, 0, 12.0]] as number[][]).map(([at, x, y, z, a, b, h]) => ({ at, pos: [x, y, z] as [number, number, number], target: [a, b, h] as [number, number, number], fov: 1 }))),
  /** where the image of the star stands on the eye (mm) */ sx: track([20, 0.30], [29.6, 0.30], [32.4, -1.75, 'io'], [33.2, -1.6], [36.0, -0.9], [44, -0.9], [44.05, 0.10, 'line'], [46.5, 0.10], [53, 0.16]), sy: track([20, 1.30], [29.6, 1.30], [32.4, 1.62, 'io'], [36.0, 1.2], [44, 1.2], [44.05, 0.16, 'line'], [53, 0.12]), si: track([19.5, 0], [20.6, 1.1], [24.4, 1.45], [28.4, 1.15], [30.2, 1.35], [33.0, 1.2], [36.4, 0.7], [44.0, 0.55], [44.1, 2.4, 'line'], [45.2, 1.2, 'out'], [46.7, 0.9], [47.4, 1.7], [53.9, 1.7], [54.4, 0]),
  /** the eye goes after it in two jumps and a glide */ gx: track([20, 0], [30.98, 0], [31.03, -4.6, 'line'], [31.52, -5.6], [31.56, -8.2, 'line'], [32.6, -9.0], [33.86, -9.0], [33.91, -2.2, 'line'], [36.2, -1.6], [37.72, -1.2], [37.76, 0.6, 'line'], [43.4, 0.2], [44.0, 0], [47.9, 0], [47.95, 3.4, 'line'], [50.6, 4.2], [50.65, 5.0, 'line'], [53.12, 5.0]), gy: track([20, 0], [30.98, 0], [31.03, 1.6, 'line'], [31.52, 2.0], [31.56, 3.0, 'line'], [33.86, 3.2], [33.91, -0.6, 'line'], [36.2, -1.6], [37.72, -1.8], [37.76, 0.4, 'line'], [43.35, 0.2], [43.8, -3.0, 'io'], [44.05, -2.0], [44.35, 0, 'out'], [47.9, 0], [47.95, 2.6, 'line'], [53.12, 2.4]),
  /** at "come" she looks at us */ us: ramp(53.12, 53.17, 'line'),
  pupil: track([20, 2.85], [24.5, 2.9], [25.3, 3.15, 'io'], [25.6, 3.15], [26.1, 2.75, 'out'], [26.6, 2.8], [27.25, 3.1, 'io'], [27.55, 3.1], [28.3, 2.05, 'out'], [29.4, 2.35, 'io'], [33.9, 2.35], [34.8, 2.75], [35.2, 2.75], [36.1, 2.3, 'out'], [41.3, 2.25], [41.9, 2.6, 'io'], [43.4, 2.4], [43.9, 2.7], [44.6, 1.65, 'out'], [46.4, 1.85], [47.55, 3.35, 'io'], [49.8, 3.25, 'io'], [53.2, 3.45, 'io'], [53.5, 3.2, 'out'], [54.4, 2.6]),
  sky: track([25.3, 0.012], [25.9, 0.10, 'out'], [27.2, 0.10], [27.24, 0.6, 'line'], [28.8, 1.0, 'out'], [33.4, 1.0], [34.3, 0.55], [35.2, 0.55], [36.4, 0.85], [43.9, 0.95], [44.05, 1.5, 'line'], [45.2, 1.15, 'out'], [46.7, 0.9], [47.7, 0.40, 'io'], [53.8, 0.30], [54.6, 0.1]), points: track([25.3, 0.0], [25.95, 0.85, 'out'], [27.3, 0.85], [28.4, 1.15], [34.4, 0.8], [36.4, 0.9], [46.8, 1.3], [47.8, 2.2], [53.8, 2.2], [54.6, 0.3]), open: track([27.22, 0], [29.5, 3.0, 'in'], [29.55, 3.2, 'line']),
  k0: track([20.4, 0], [21.8, 0.085], [24.3, 0.110], [24.55, 0.012, 'io'], [25.28, 0.012], [25.75, 0.125, 'out'], [26.42, 0.125], [26.6, 0.018, 'io'], [27.24, 0.018], [27.9, 0.11, 'out'], [33.6, 0.10], [33.9, 0.03], [34.8, 0.03], [35.5, 0.09], [44, 0.07], [47, 0.0]), k1: track([25.3, 0], [26.0, 0.018], [27.24, 0.018], [28.6, 0.25, 'out'], [33.5, 0.22], [34.2, 0.12], [35.0, 0.12], [36.4, 0.17], [38.4, 0.20], [43.9, 0.20], [44.1, 0.46, 'line'], [45.4, 0.27, 'out'], [46.7, 0.22], [47.8, 0.055, 'io'], [54.8, 0.035]),
  /** she holds it open; it closes once, between "it means" and "light" */ blink: track([20, 0.05], [24.3, 0.03], [27.25, 0.03], [27.9, -0.055, 'out'], [30.5, 0.0], [35.4, 0.0], [36.6, 0.05], [37.7, 0.07], [38.3, -0.02, 'out'], [43.30, 0.02], [43.44, 0.05], [43.80, 1, 'io'], [44.02, 1], [44.36, -0.03, 'out'], [47.0, -0.05], [53.1, -0.02], [53.3, -0.075, 'out']), low: track([24, 0], [35, 0], [36.4, 0.25], [37.8, 0.30], [38.2, 0, 'out'], [43.4, 0.0], [43.8, 1, 'io'], [44.02, 1], [44.34, 0, 'out']),
  /** the tear: radius, how far it hangs */ tr: track([32.9, 0], [33.3, 0.35, 'out'], [34.6, 1.10, 'io'], [35.9, 1.86, 'io'], [37.6, 2.06, 'io'], [38.2, 1.9]), ts: track([34, 0], [36.2, 0.30], [37.6, 0.75, 'in'], [37.9, 1]),
  hole: track([46.5, 0], [47.45, 1, 'io'], [53.9, 1], [54.5, 0, 'io']), ring: track([46.8, 0], [47.55, 1.35, 'out'], [49.2, 0.92], [52.6, 0.85], [53.15, 0.9], [53.4, 1.35, 'out'], [53.95, 1.2], [54.5, 0, 'io']), fire: track([44.1, 0], [46.6, 0.10, 'in'], [47.6, 0.95, 'out'], [49.4, 0.74], [52.8, 0.70], [53.4, 1.0, 'out'], [54.0, 0.8], [54.6, 0, 'io']), wind: track([44.05, 0], [47.6, 1.7, 'io'], [54.6, 2.5, 'line']),
  body: ramp(19.3, 23.1, 'soft'), look: ramp(18.9, 22.8, 'soft'), alone: [26.0, 53.84] as const,
};
/** the eye is never quite still: it drifts, and every half second it jumps back */
function restless(t: number, k: number, o: { x: number; y: number }) { const h = (n: number) => { const q = Math.sin(n * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); }; const step = 0.47, i = Math.floor(t / step), at = (n: number) => (n + 0.15 + 0.6 * h(n)) * step; const j = t < at(i) ? i - 1 : i, go = clamp((t - at(j)) / 0.026); const P = (n: number, s: number) => (h(n + s) - 0.5) * (h(n + s + 40) > 0.72 ? 1.5 : 0.62), dr = (t - at(j)) * 0.22; for (const [a, s] of [['x', 3], ['y', 9]] as const) o[a] += k * (P(j - 1, s) + (P(j, s) - P(j - 1, s)) * go + (h(j + s * 5) - 0.5) * dr); }

export class Take {
  private A: CineState = cine(); private B: CineState = cine(); private e = new V(); private ro = new V(); private ray = new V(); private from = new V(); private g = new V(); private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion();
  /** the lens of the eye: a place in the frame of the eye, what it looks at, how high the picture is there */
  private eyeLens(t: number, c: CineState, her: Her, calm: boolean) {
    E.lens(t, this.B); const p = this.B.pos, a = this.B.target, n = her.near; if (!calm) { p.x += 0.9 * Math.sin(t * 0.53 + 1) + 0.35 * Math.sin(t * 1.31); p.y += 0.7 * Math.sin(t * 0.61) + 0.3 * Math.sin(t * 1.47 + 2); a.x += 0.055 * Math.sin(t * 0.91) + 0.022 * Math.sin(t * 2.3 + 1); a.y += 0.065 * Math.sin(t * 1.15) + 0.020 * Math.sin(t * 2.9); }
    const H = a.z; n.at(p.x, p.y, p.z, c.pos); n.at(a.x, a.y, 9.6, c.target); const d = c.pos.distanceTo(c.target); c.fov = 2 * Math.atan(H * 0.0005 / d) / D2R; const f = _f.subVectors(c.target, c.pos).normalize(), r = _r.crossVectors(f, _y).normalize(), u = _u.crossVectors(r, f), up = n.at(0, 1, 0, _b).sub(n.at(0, 0, 0, _a)).normalize(); c.roll = -Math.atan2(up.dot(r), up.dot(u)); c.focus = d;
  }
  /** between two lenses, about her eye: the way shrinks evenly, as it does for somebody who falls asleep */
  private between(A: CineState, B: CineState, u: number, c: CineState, early: number) {
    const e = this.e, da = A.pos.distanceTo(e), db = B.pos.distanceTo(e), d = Math.exp(Math.log(da) + (Math.log(db) - Math.log(da)) * u); const a = _a.subVectors(A.pos, e).normalize(), b = _b.subVectors(B.pos, e).normalize(); slerp(a, b, smooth(0.08, 0.96, u), _c); const fa = _d.subVectors(A.target, A.pos).normalize(), fb = _f.subVectors(B.target, B.pos).normalize(); c.pos.copy(e).addScaledVector(_c, d); const aim = _g.copy(A.target).lerp(B.target, early > 0 ? 1 : u); const to = _u.subVectors(aim, c.pos).normalize(); void fb;
    if (early > 0) slerp(fa, to, smooth(0, early, u), _r); else slerp(to, fb, smooth(0.3, 1, u), _r); const D = Math.max(d, 0.05); c.target.copy(c.pos).addScaledVector(_r, D); const ta = Math.log(Math.tan(A.fov * D2R / 2)), tb = Math.log(Math.tan(B.fov * D2R / 2)); c.fov = 2 * Math.atan(Math.exp(ta + (tb - ta) * smooth(early > 0 ? 0.22 : 0, 1, u))) / D2R; c.roll = A.roll + (B.roll - A.roll) * smooth(0.25, 0.95, u); c.focus = d;
  }
  /** is the lens on its way, or there? */
  static on(t: number) { return t >= TAKE.from && t < TAKE.beside; }
  /** her body while she turns to us */
  pose(t: number, s: NightState) { const b = E.body(t), l = E.look(t); s.turned = 70 * b; s.look = 64 * l; s.head = s.head + (0.10 - s.head) * smooth(18.8, 22.4, t); s.hand = 0; s.hold = 0; s.offer = 0; s.reach = 0; s.palm = 4 + 52 * b; s.wet = smooth(18.5, 20.5, t); s.shine = 0.75; s.bow = 0; }
  /** `shore` and `beside`: the lenses at both ends of the take */
  apply(t: number, s: NightState, c: CineState, her: Her, shore: (c: CineState) => void, beside: (c: CineState) => void, calm: boolean) {
    const n = her.near, y = s.eye; her.pose(s); n.at(0, 0, 9, this.e);
    this.eyeLens(t, this.A, her, calm); const u = ramp(TAKE.from, TAKE.to, 'soft')(t);
    if (t < TAKE.to && !calm) { shore(this.B); const B2 = this.C; copy(this.B, B2); this.between(B2, this.A, u, c, 0.42); } else if (t > TAKE.back && !calm) { beside(this.C); this.between(this.A, this.C, ramp(TAKE.back, TAKE.beside, 'io')(t), c, 0); } else copy(this.A, c);
    const inside = t < TAKE.to ? u : 1 - ramp(TAKE.back, TAKE.beside, 'io')(t);
    this.eye(t, y, n, c); y.on = t > 20.3 && t < 55.0 ? 1 : 0; y.alone = t >= E.alone[0] && t < E.alone[1]; y.out = t < 30 ? 1 - smooth(23.2, 25.6, t) : smooth(TAKE.back, 54.6, t) * 0.6;
    // focus: a lens this close has a depth of millimetres
    const d = c.pos.distanceTo(this.e); s.lens.focus = d + 0.0006; const near = smooth(0.35, 0.10, d); s.lens.amount = near > 0.01 ? 1.15 * near : 0; s.lens.range = Math.max(0.011, d * 0.22); c.dof = 0;
    return { inside, d };
  }
  private C: CineState = cine();
  private eye(t: number, y: EyeState, n: Her['near'], c: CineState) {
    const ro = n.local(c.pos, this.ro); y.gaze.x = E.gx(t); y.gaze.y = E.gy(t); const us = E.us(t); if (us > 0) { const ax = Math.atan2(ro.x, ro.z) / D2R, ay = Math.atan2(ro.y, Math.hypot(ro.x, ro.z)) / D2R; y.gaze.x += (ax - y.gaze.x) * us; y.gaze.y += (ay - y.gaze.y) * us; } restless(t, us > 0 ? 0.35 : t > 44 && t < 47.6 ? 0.5 : 1, y.gaze);
    y.pupil = E.pupil(t) + 0.035 * Math.sin(t * 3.1) + 0.028 * Math.sin(t * 5.3 + 1); y.blink = E.blink(t) + 0.010 * Math.sin(t * 1.15); y.low = E.low(t) + 0.03 * Math.sin(t * 1.15 + 0.6); y.sky = E.sky(t); y.points = E.points(t); y.open = E.open(t); y.tilt = 0.30; y.yaw = 0; y.herAz = -0.03; y.her = t < 27.2 ? 0 : 2.7; y.hole = E.hole(t); y.ring = E.ring(t); y.fire = E.fire(t); y.wind = E.wind(t);
    // the star, and the finger on the way to it
    const st = n.image(y, ro, E.sx(t), E.sy(t), this.ray, this.from); this.star.az = st.az; this.star.alt = st.alt; this.star.i = E.si(t); const off = FINGER.off(t), D = 26; const tip = this.g.copy(this.from).addScaledVector(this.ray, D); y.finger.x = tip.x - 1.2 * off + 0.12 * Math.sin(t * 5.1); y.finger.y = tip.y + 5.0 - 11.5 * off + 0.14 * Math.sin(t * 3.7 + 2); y.finger.z = tip.z + 2.0 * off; y.finger.i = off < 4.9 && t < 37 ? 1 : 0;
    y.key0.x = this.ray.x; y.key0.y = this.ray.y; y.key0.z = this.ray.z; y.key0.i = E.k0(t); y.key1.x = -0.46; y.key1.y = 0.50; y.key1.z = 0.735; y.key1.i = E.k1(t);
    // the pole of the sky stands behind the pupil
    const po = n.image(y, ro, 0, 0); this.pole.az = po.az; this.pole.alt = po.alt;
    // the tear
    const r = E.tr(t), T = y.tear, go = Math.max(0, t - 37.64); T.r = t < 38.35 ? r : 0; T.s = E.ts(t); T.x = 0.75 + 0.05 * Math.sin(t * 2.1) + 0.5 * go; T.y = -5.55 + 0.42 * r - 0.10 * T.s - 30 * go * go + 0.03 * Math.sin(t * 6.3) * T.s; T.z = 9.55 + 0.62 * r - 1.5 * go; T.i = smooth(33.0, 36.2, t) * 1.05;
    y.shiver = t > 37.9 && t < 40.9 ? t - 37.9 : -1; y.run.t = t - 38.1; y.run.i = t > 38.1 ? 1 - smooth(43.6, 46.4, t) : 0;
  }
  /** where the one star stands, and the point the sky turns about, in the night she looks at */
  readonly star = { az: 0, alt: 0, i: 0 }; readonly pole = { az: 0, alt: 0 };
}
function cine(): CineState { return { pos: new V(), target: new V(), fov: 50, roll: 0, dof: 0, focus: 1 }; }
function copy(a: CineState, b: CineState) { b.pos.copy(a.pos); b.target.copy(a.target); b.fov = a.fov; b.roll = a.roll; b.focus = a.focus; b.dof = a.dof; }
function slerp(a: THREE.Vector3, b: THREE.Vector3, k: number, o: THREE.Vector3) { const w = Math.acos(clamp(a.dot(b), -1, 1)), s = Math.sin(w); if (s < 1e-4) return o.copy(a).lerp(b, k).normalize(); const x = Math.sin((1 - k) * w) / s, y = Math.sin(k * w) / s, ax = a.x * x + b.x * y, ay = a.y * x + b.y * y, az = a.z * x + b.z * y; return o.set(ax, ay, az).normalize(); }
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _f = new V(), _r = new V(), _u = new V(), _g = new V(), _y = new V(0, 1, 0);
