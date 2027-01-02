import * as THREE from 'three';
import type { CineState } from '../core/types';
import type { Her } from '../realms/night/figure';
import type { EyeState, NightState } from '../realms/night/state';
import { clamp, smooth } from '../core/math';
import { camera, track } from './timeline';

/**
 * Her eye. One lens, a hand's breadth away, that hardly moves for half a minute, because it does not have to: first the
 * iris fills the circle of the film (realms/night/ring.ts), then the pupil opens until the pupil is the circle. What
 * her voice speaks of happens inside it: one star over somebody small at a lake; more and more stars, the further it
 * opens; a light that moves; a drop that stands on her lid and swells until it is the circle itself, the whole world
 * upside down in it, and falls; the rings where it fell; the sky that turns; the dark in the middle.
 */
export const TAKE = { /** from the vault of the galaxy to her iris: a match cut */ from: 20.45, /** from her pupil to the black sun over the lake: a match cut */ out: 47.6, /** the light has come to her: her face, her hand */ back: 54.46, /** from the side, close by, to the front again: the galaxy is in it */ front: 27.62 } as const;
const D2R = Math.PI / 180, V = THREE.Vector3; /** the plane of the eye the lens measures in (mm) */ const Z0 = 8.3;
/** the drop: it leaves her lid, it is gone (s) */ const FALL = 38.06, GONE = 38.44;
const E = {
  /** x, y, z of the lens in the frame of the eye (mm); what it looks at (mm); height of the picture there (mm): 18.9 puts the iris into the circle, 17.2 a pupil of 4.6 */
  lens: camera(([[0, -11, 3, 74, 0, 0, 19.3], [27, -8.5, 1.8, 72, 0, 0, 18.9], [28.0, -7.5, 1.5, 72, 0, 0, 18.6], [33.2, -5.5, 1, 71, 0, 0, 17.9], [36.2, -4, 0.5, 70, 0, 0, 17.3], [43.4, -3.5, 0, 70, 0, 0, 17.2], [47.6, -2, 0, 70, 0, 0, 17.2]] as number[][]).map(([at, x, y, z, a, b, h]) => ({ at, pos: [x, y, z] as [number, number, number], target: [a, b, h] as [number, number, number], fov: 1 }))),
  /** before that: from the circle of her iris the lens goes round to her temple and close, where the wet dome of the eye can be seen from the side */
  round: camera(([[0, -11, 3, 74, 0, 0, 19.3], [20.4, -11, 3, 74, 0, 0, 19.3], [21.2, -13, 3.2, 73.5, 0, 0, 18.8], [23.7, -52, 7.2, 50, -1.2, 0.25, 12.0], [27.7, -56, 7.8, 45, -1.4, 0.2, 10.9]] as number[][]).map(([at, x, y, z, a, b, h]) => ({ at, pos: [x, y, z] as [number, number, number], target: [a, b, h] as [number, number, number], fov: 1 }))),
  /** where the image of the star stands on the eye (mm): over her head, as it stood over the lake; it goes, it comes back; at the end it is the middle */ sx: track([20, 0], [29.6, 0], [32.0, -2.0, 'io'], [33.0, -1.9], [36.0, 0], [44, 0], [44.05, 0, 'line']), sy: track([20.5, 1.45], [22.8, 0, 'io'], [27.2, 0], [28.4, 1.45, 'io'], [29.6, 1.45], [32.0, 2.1, 'io'], [33.0, 2.1], [36.0, 1.45], [44, 1.45], [44.05, 0.02, 'line']), si: track([20.4, 1.3], [22.8, 1.9], [26.5, 1.9], [26.86, 6.6, 'out'], [27.7, 2.0, 'out'], [28.4, 1.4], [30.2, 1.5], [33.0, 1.3], [36.4, 0.8], [44.0, 0.55], [44.1, 2.4, 'line'], [45.2, 1.2, 'out'], [46.7, 0.9], [47.4, 1.7]),
  /** 1 = there is nothing in the eye but that star: no shore, no lake, nobody */ lone: track([21.0, 0], [23.0, 1, 'io'], [27.15, 1], [27.8, 0, 'io']),
  pupil: track([20.4, 2.3], [22.4, 1.45, 'io'], [24.0, 1.26, 'io'], [26.62, 1.32], [26.98, 0.98, 'out'], [27.2, 1.0], [28.05, 2.80, 'io'], [28.7, 3.05, 'out'], [30.0, 2.95], [33.9, 4.5, 'io'], [36.2, 4.6, 'io'], [43.4, 4.6], [43.9, 4.75], [44.5, 3.9, 'out'], [46.0, 4.15], [47.4, 4.6, 'io']),
  sky: track([20.4, 0.55], [23.0, 0.015, 'io'], [27.15, 0.015], [28.1, 0.95, 'io'], [33.4, 1.0], [43.9, 0.95], [44.05, 1.5, 'line'], [45.2, 1.15, 'out'], [46.7, 0.9], [47.5, 0.40, 'io']), points: track([20.4, 0.5], [22.8, 0, 'io'], [27.2, 0], [28.2, 1.15, 'io'], [34.4, 1.0], [46.8, 1.3], [47.6, 2.2]),
  k0: track([20.4, 0.16], [23.4, 0.27], [26.5, 0.25], [26.86, 0.80, 'out'], [27.6, 0.17, 'out'], [28.4, 0.10], [33.6, 0.10], [35.5, 0.07], [44, 0.07], [47, 0.0]), k1: track([20.4, 0.22], [23.4, 0.12], [27.1, 0.12], [28.4, 0.25, 'io'], [33.5, 0.22], [36.4, 0.17], [38.4, 0.20], [43.9, 0.20], [44.1, 0.46, 'line'], [45.4, 0.27, 'out'], [46.7, 0.22], [47.6, 0.055, 'io']),
  /** wide open, so that the whole iris is free. The lid comes down and goes up before "only the light", and the star flares under it; and once more between "it means" and "light" */ blink: track([20.4, -0.09], [25.45, -0.085], [25.58, -0.03], [25.96, 0.93, 'io'], [26.10, 0.95], [26.56, -0.10, 'out'], [30.5, -0.09], [36.6, -0.09], [43.30, -0.07], [43.44, -0.02], [43.80, 1, 'io'], [44.02, 1], [44.36, -0.11, 'out'], [47.0, -0.10]), low: track([20.4, -0.35], [25.55, -0.35], [25.96, 0.7, 'io'], [26.10, 0.7], [26.5, -0.35, 'out'], [43.4, -0.35], [43.8, 1, 'io'], [44.02, 1], [44.34, -0.35, 'out']),
  /** the drop: radius (4.67 mm = the circle); -1 = it sits on the lid, 0 = a ball, 1 = it hangs */ tr: track([32.7, 0], [33.2, 0.35, 'out'], [34.0, 0.86, 'io'], [34.6, 0.95], [37.3, 4.60, 'io'], [38.0, 4.70]), ts: track([34.6, -1], [36.0, -0.2, 'io'], [36.8, 0], [FALL, 0], [GONE, 0.5, 'line']),
  hole: track([46.5, 0], [47.45, 1, 'io']), ring: track([46.8, 0], [47.55, 1.35, 'out']), fire: track([44.1, 0], [46.6, 0.10, 'in'], [47.6, 0.95, 'out']), wind: track([44.05, 0], [47.6, 1.7, 'io']),
};
/** the eye is never quite still: it drifts, and every half second it jumps back */
function restless(t: number, k: number, o: { x: number; y: number }) { const h = (n: number) => { const q = Math.sin(n * 127.1 + 311.7) * 43758.5453; return q - Math.floor(q); }; const step = 0.47, i = Math.floor(t / step), at = (n: number) => (n + 0.15 + 0.6 * h(n)) * step; const j = t < at(i) ? i - 1 : i, go = clamp((t - at(j)) / 0.026); const P = (n: number, s: number) => (h(n + s) - 0.5) * (h(n + s + 40) > 0.72 ? 1.5 : 0.62), dr = (t - at(j)) * 0.22; for (const [a, s] of [['x', 3], ['y', 9]] as const) o[a] += k * (P(j - 1, s) + (P(j, s) - P(j - 1, s)) * go + (h(j + s * 5) - 0.5) * dr); }

export class Take {
  private calm = false; private B: CineState = cine(); private e = new V(); private ro = new V(); private ray = new V(); private from = new V();
  /** the lens of the eye: a place in the frame of the eye, what it looks at, how high the picture is there */
  private eyeLens(t: number, c: CineState, her: Her, calm: boolean) {
    /* whoever asked for less motion stays in front of it */ (t < TAKE.front && !calm ? E.round : E.lens)(t, this.B); const p = this.B.pos, a = this.B.target, n = her.near; if (!calm) { p.x += 0.8 * Math.sin(t * 0.53 + 1) + 0.3 * Math.sin(t * 1.31); p.y += 0.6 * Math.sin(t * 0.61) + 0.25 * Math.sin(t * 1.47 + 2); a.x += 0.030 * Math.sin(t * 0.91); a.y += 0.030 * Math.sin(t * 1.15); }
    const H = a.z * (1 + (calm ? 0 : 0.006 * Math.sin(t * 1.15 + 1))); n.at(p.x, p.y, p.z, c.pos); n.at(a.x, a.y, Z0, c.target); const d = c.pos.distanceTo(c.target); c.fov = 2 * Math.atan(H * 0.0005 / d) / D2R; const f = _f.subVectors(c.target, c.pos).normalize(), r = _r.crossVectors(f, _y).normalize(), u = _u.crossVectors(r, f), up = n.at(0, 1, 0, _b).sub(n.at(0, 0, 0, _a)).normalize(); c.roll = -Math.atan2(up.dot(r), up.dot(u)); c.focus = d;
  }
  /** her body, turned to the side so that the eye (and later her profile) is ours */
  pose(t: number, s: NightState) { s.turned = 70; s.look = 64; s.head = 0.10; s.hand = 0; s.hold = 0; s.offer = 0; s.reach = 0; s.palm = 56; s.wet = 1; s.shine = 0.75; s.bow = 0; void t; }
  /** all of it: lens, lids, pupil, drop */
  apply(t: number, s: NightState, c: CineState, her: Her, calm: boolean) {
    this.calm = calm; const n = her.near, y = s.eye; her.pose(s); n.at(0, 0, 9, this.e); this.eyeLens(t, c, her, calm); this.eye(t, y, n, c); y.on = 1; y.alone = true; y.out = 0;
    // focus: a lens this close has a depth of millimetres
    const d = c.pos.distanceTo(this.e); /* it follows the drop as it grows */ const near = y.tear.r > 0 ? smooth(1.0, 3.6, y.tear.r) * (0.0035 + 0.0012 * y.tear.r) : 0; s.lens.focus = d - 0.0012 - near; s.lens.amount = 2.0 - 0.9 * smooth(0, 0.006, near); s.lens.range = 0.05; /* a wide range: the blur has no taps closer than 0.15 of its radius, and a star a little out of focus becomes an asterisk */ c.dof = 0;
  }
  private eye(t: number, y: EyeState, n: Her['near'], c: CineState) {
    const ro = n.local(c.pos, this.ro); y.gaze.x = 0; y.gaze.y = 0; restless(t, 0.35, y.gaze);
    y.pupil = E.pupil(t) + 0.035 * Math.sin(t * 3.1) + 0.028 * Math.sin(t * 5.3 + 1); y.blink = E.blink(t) + 0.010 * Math.sin(t * 1.15); y.low = E.low(t) + 0.03 * Math.sin(t * 1.15 + 0.6); y.sky = E.sky(t); y.points = E.points(t); y.open = 3.2; y.herAz = 0; y.her = 3.5; y.lone = E.lone(t); y.hole = E.hole(t); y.ring = E.ring(t); y.fire = E.fire(t); y.wind = E.wind(t);
    // the lens stands a little to the side: what it sees of the wet skin in the middle of the circle is not the middle of the skin. There, and not beside it, lie the far shore, she, the star and the pole
    const o = 2.66 / Math.max(ro.z - Z0, 5), cx = ro.x * o, cy = ro.y * o; y.tilt = 0; y.yaw = 0; const mid = n.image(y, ro, cx, cy); y.tilt = -mid.alt * D2R; y.yaw = -mid.az * D2R;
    const st = n.image(y, ro, E.sx(t) + cx, E.sy(t) + cy, this.ray, this.from); this.star.az = st.az; this.star.alt = st.alt; this.star.i = E.si(t); y.finger.i = 0;
    y.key0.x = this.ray.x; y.key0.y = this.ray.y; y.key0.z = this.ray.z; y.key0.i = E.k0(t); y.key1.x = -0.46; y.key1.y = 0.50; y.key1.z = 0.735; y.key1.i = E.k1(t);
    // the pole of the sky stands behind the pupil
    const po = n.image(y, ro, cx, cy); this.pole.az = po.az; this.pole.alt = po.alt;
    // the drop: its foot stays on the lid where the circle touches it, and it grows until its middle is the middle
    const r = E.tr(t), T = y.tear, go = Math.max(0, t - FALL), big = smooth(0.9, 4.6, r); T.r = t < GONE ? r : 0; T.s = E.ts(t); T.x = 0.04 * Math.sin(t * 2.1) * (1 - big); T.y = -5.86 + r * (0.42 + 0.834 * big) - 110 * go * go + 0.02 * Math.sin(t * 6.3) * big; T.z = 9.30 + 0.66 * r; T.i = smooth(32.8, 34.2, t) * 1.05; /* the lens goes through it: what hung head down in it turns and stands, in less than a second */ T.way = this.calm ? 1 : smooth(36.62, 37.50, t);
    y.shiver = t > FALL + 0.2 && t < 41.2 ? t - FALL - 0.2 : -1; y.run.t = t - GONE + 0.09; y.run.i = t > GONE - 0.09 ? 1 - smooth(43.6, 46.4, t) : 0;
  }
  /** where the one star stands, and the point the sky turns about, in the night she looks at */
  readonly star = { az: 0, alt: 0, i: 0 }; readonly pole = { az: 0, alt: 0 };
}
function cine(): CineState { return { pos: new V(), target: new V(), fov: 50, roll: 0, dof: 0, focus: 1 }; }
const _a = new V(), _b = new V(), _f = new V(), _r = new V(), _u = new V(), _y = new V(0, 1, 0);
