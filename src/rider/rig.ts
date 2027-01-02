import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, lerp, noise1, smooth, TAU } from '../core/math';
import { NB } from './mesh';

/** bone indices of the left side; right arm = +16, right leg = +6 (see tools/rider/body.h) */
export const BONE = { PELVIS: 0, SPINE1: 1, SPINE2: 2, CHEST: 3, NECK: 4, HEAD: 5, CLAV: 6, ARM: 7, ARMTW: 8, FORE: 9, FORETW: 10, HAND: 11, TH1: 12, IX1: 14, THIGH: 38, THTW: 39, KNEE: 40, SHIN: 41, FOOT: 42, TOE: 43, FLAP_B: 50, FLAP_F: 51, FLAP_L: 52, FLAP_R: 53, HOODTIP: 54, TASS_L: 55 };
const RA = 16, RL = 6, D = Math.PI / 180, ARM_LEN = 0.56;
/** top of the deck above the board origin, and ankle above the sole */
export const DECK = 0.012; const ANKLE = 0.0925;

/* ------------------------------------------------------------------ poses
 * Root frame: -Z travel, +Y up, +X the way the chest faces (regular stance).
 * yaw: 90 = square to the board, 180 = facing down the line. Tilts: f towards the nose, r towards the toes.
 * Arms: h = hand from the shoulder, e = elbow pole, n = back of the hand; (out, up, front) in the chest's frame, arm length = 1. */
type A3 = [number, number, number];
interface Arm { h: A3; e: A3; n: A3; /** finger curl, spread, wrist flex */ c: A3 }
interface Key { p: A3; P: A3; C: A3; H?: A3; L: Arm; R: Arm; cl?: [number, number]; b?: [number, number, number, number]; /** feet: x, height, z, heading, heel lifted, toes bent */ fl?: number[]; fr?: number[]; /** 1 = the rear hand rests on the sash */ sash?: number }
const NP = 55, I = { p: 0, P: 3, C: 6, H: 9, L: 12, R: 24, fl: 36, fr: 42, cl: 48, b: 50, sash: 54 };
function key(k: Key) { const o = new Float64Array(NP); o.set(k.p, I.p); o.set(k.P, I.P); o.set(k.C, I.C); o.set(k.H ?? [0, 0, 0], I.H); for (const [a, i] of [[k.L, I.L], [k.R, I.R]] as [Arm, number][]) { o.set(a.h, i); o.set(a.e, i + 3); o.set(a.n, i + 6); o.set(a.c, i + 9); } o.set([-0.012, 0, -0.345, 122, 0, 0], I.fl); o.set([0.018, 0, 0.315, 84, 0, 0], I.fr); if (k.fl) o.set(k.fl, I.fl); if (k.fr) o.set(k.fr, I.fr); o.set(k.cl ?? [0, 0], I.cl); o.set(k.b ?? [0, 0, 0, 0], I.b); o[I.sash] = k.sash ?? 0; return o; }

/* The player sees him from behind, so he is composed for that picture first: feet across the board, hips turned half way to the nose, chest almost square to it. Then his back is seen, not the profile of a
 * man sitting down; the legs part into a lunge along the board and the arms are drawn in the plane of the picture. Every pose must read as a black cut-out a hundred pixels tall (tools/rider/pose.mjs). */
/** standing: contrapposto. The rear leg carries him (seven tenths), the hip above it stands eight degrees higher, the shoulders answer the other way, the free foot touches with its ball; one hand hangs, the other rests on the sash */
const IDLE = key({ b: [12, 0, 0, 0], p: [0.030, 0.985, 0.165], P: [110, 9, -3], C: [122, -6, 3], L: { h: [0.14, -0.94, 0.08], e: [0.55, 0.0, -1], n: [0.92, 0.10, -0.15], c: [0.30, 0.10, 0.12] }, R: { h: [0.40, -0.70, 0.20], e: [1, 0.05, -0.12], n: [0.55, 0.55, 0.60], c: [0.34, 0.12, 0.30] }, fl: [0.060, 0.030, -0.205, 158, 18, 18], fr: [0.000, 0, 0.275, 92, 0, 0], sash: 1 });
/** cruising: a lunge down the line. Hips over the front third, front knee deep, rear leg long, chest open to the way, leading hand low in front of him, trailing hand wide, low and open */
const RIDE = key({ b: [15, 0, 0, 0], p: [-0.020, 0.836, -0.150], P: [142, 10, 3], C: [168, 24, 4], L: { h: [0.52, -0.62, 0.50], e: [0.45, -0.45, -0.8], n: [0.35, 0.90, 0.10], c: [0.14, 0.30, -0.15] }, R: { h: [0.70, -0.54, -0.24], e: [0.25, -0.30, -0.95], n: [0.40, 0.88, -0.20], c: [0.10, 0.50, -0.25] }, cl: [0, 0], fl: [-0.020, 0, -0.360, 160, 0, 0], fr: [0.020, 0, 0.345, 118, 6, 6] });
/** surging on a surface: a downhill racer. The back flat over the front knee, the leading hand reaches into the wind, the trailing arm is swept back low along his flank like a fin */
const SURGE = key({ b: [12, 0, 0, 0], p: [-0.045, 0.600, -0.165], P: [148, 34, 6], C: [168, 56, 8], L: { h: [0.46, -0.06, 0.78], e: [0.9, -0.3, -0.1], n: [0.50, 0.80, 0.1], c: [0.08, 0.08, 0.0] }, R: { h: [0.80, -0.34, -0.40], e: [0.55, -0.1, -0.7], n: [0.35, 0.85, -0.30], c: [0.10, 0.18, -0.08] }, cl: [0, 4], fl: [-0.020, 0, -0.370, 162, 0, 0], fr: [0.020, 0, 0.375, 124, 14, 14] });
/** airborne: one open diagonal through the picture, from the high trailing hand behind him to the low leading hand before him, seen from the side as well as from behind; legs drawn up unequally */
const AIR = key({ p: [-0.030, 0.720, -0.060], P: [138, 10, 4], C: [160, 16, -4], L: { h: [0.78, -0.26, 0.50], e: [0.2, -0.6, -0.6], n: [0.25, 0.95, 0.05], c: [0.06, 0.45, -0.20] }, R: { h: [0.66, 0.44, -0.56], e: [0.30, -0.75, -0.5], n: [0.25, 0.75, -0.55], c: [0.08, 0.50, -0.15] }, cl: [2, 9], b: [16, 7, 0, 0], fl: [-0.010, 0, -0.345, 138, 0, 0], fr: [0.010, 0, 0.335, 112, 8, 8] });
/** high in the air: ONE LINE, from the rear foot through the long rear leg, the spine and the shoulder into the leading hand. The front knee is drawn up to a right angle, the shoulders are wound thirty degrees against the hips, the rear arm follows loosely, no finger is tense */
const LINE = key({ b: [17, 8, -8, 0], p: [-0.040, 0.600, -0.085], P: [126, 20, 10], C: [157, 36, 8], H: [0, 0, 0], L: { h: [0.16, 0.62, 0.66], e: [0.75, -0.45, -0.3], n: [0.35, 0.90, 0.10], c: [0.15, 0.22, 0.16] }, R: { h: [0.60, -0.62, -0.36], e: [0.45, -0.1, -0.9], n: [0.62, 0.62, -0.30], c: [0.20, 0.26, 0.12] }, cl: [6, 2], fl: [-0.010, 0, -0.345, 140, 0, 0], fr: [0.010, 0, 0.345, 112, 16, 14] });
/** open space, slow: hanging in the dark with open palms */
const HOVER = key({ b: [14, 0, 0, 0], p: [-0.010, 0.945, -0.010], P: [134, 2, -2], C: [156, -3, 1], L: { h: [0.66, -0.66, 0.16], e: [0.3, -0.2, -0.9], n: [0.30, -0.25, -0.88], c: [0.12, 0.35, -0.1] }, R: { h: [0.72, -0.52, 0.02], e: [0.3, -0.3, -0.9], n: [0.36, -0.25, -0.86], c: [0.12, 0.35, -0.1] }, fl: [-0.010, 0, -0.300, 160, 0, 0], fr: [0.010, 0, 0.290, 114, 0, 0] });
/** open space, cruising */
const FLY = key({ b: [15, 0, 0, 0], p: [-0.020, 0.830, -0.130], P: [144, 14, 3], C: [170, 30, 4], L: { h: [0.60, -0.52, 0.50], e: [0.4, -0.4, -0.8], n: [0.25, 0.94, 0.10], c: [0.08, 0.2, -0.05] }, R: { h: [0.84, -0.16, -0.24], e: [0.2, -0.45, -0.85], n: [0.25, 0.94, 0.0], c: [0.10, 0.35, -0.15] }, cl: [0, 3], fl: [-0.020, 0, -0.360, 160, 0, 0], fr: [0.020, 0, 0.350, 118, 8, 8] });
/** open space, full surge: a freediver's blade, one hand leading, one trailing */
const FLYFAST = key({ b: [8, 0, 0, 0], p: [-0.040, 0.660, -0.090], P: [152, 48, 4], C: [174, 74, 4], L: { h: [0.10, 0.20, 0.94], e: [0.8, -0.4, 0.0], n: [0.18, 0.95, 0.0], c: [0.03, 0.02, 0.0] }, R: { h: [0.46, 0.02, -0.84], e: [0.6, 0.2, -0.2], n: [0.55, 0.80, 0.0], c: [0.08, 0.06, -0.05] }, cl: [8, 5], fl: [-0.010, 0, -0.350, 148, 0, 0], fr: [0.010, 0, 0.360, 126, 16, 16] });
/** under water: long and quiet */
const DIVE = key({ b: [10, 0, 0, 0], p: [-0.050, 0.715, 0.000], P: [146, 36, 4], C: [168, 60, 4], L: { h: [0.40, -0.40, -0.74], e: [0.7, 0.1, -0.2], n: [0.75, 0.55, 0.0], c: [0.08, 0.08, 0.0] }, R: { h: [0.40, -0.34, -0.80], e: [0.7, 0.1, -0.2], n: [0.75, 0.55, 0.0], c: [0.08, 0.08, 0.0] }, fl: [-0.010, 0, -0.340, 142, 0, 0], fr: [0.010, 0, 0.340, 118, 10, 10] });
/** braking: weight on the rear leg, the front one pushed long against the way, palms against the wind */
const BRAKE = key({ p: [-0.050, 0.760, 0.215], P: [116, -14, -2], C: [138, -12, 4], L: { h: [0.66, -0.10, 0.62], e: [0.3, -0.9, -0.2], n: [0.0, 0.50, -0.86], c: [0.05, 0.6, -0.4] }, R: { h: [0.88, 0.02, -0.06], e: [0.2, -0.9, -0.3], n: [0.0, 0.70, -0.70], c: [0.05, 0.6, -0.4] }, b: [26, 9, 0, 0], fl: [-0.010, 0, -0.380, 128, 0, 0], fr: [0.010, 0, 0.330, 102, 0, 0] });

const LEAD = [0.40, 0.95, 1.20, 1.40], LAX = [0.03, 0.15, 0.26, 0.34];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const a0 = V(), a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), a6 = V(), a7 = V(), a8 = V(), aF = V(), q0 = Q(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), m4 = new THREE.Matrix4(); const EX = new THREE.Vector3(1, 0, 0), EY = new THREE.Vector3(0, 1, 0), EZ = new THREE.Vector3(0, 0, 1);
/** facing angle, then a lean of the whole segment towards the nose (f) and the toes (r), degrees */
function tilt(yaw: number, f: number, r: number, o: THREE.Quaternion) { const l = Math.hypot(f, r); o.setFromAxisAngle(EY, yaw * D); if (l > 1e-3) { a8.set(-f / l, 0, -r / l); q4.setFromAxisAngle(a8, l * D); o.premultiply(q4); } return o; }
/** orientation with +Y along y and +Z towards zHint; b = the same basis at bind, inverted */
function basis(y: THREE.Vector3, z: THREE.Vector3, o: THREE.Quaternion) { a6.copy(y).normalize(); a7.crossVectors(a6, z); if (a7.lengthSq() < 1e-10) a7.crossVectors(a6, Math.abs(a6.x) < 0.9 ? EX : EZ); a7.normalize(); a8.crossVectors(a7, a6); m4.makeBasis(a7, a6, a8); return o.setFromRotationMatrix(m4); }

export class Rig {
  /** posed joint positions and orientations in the root frame (orientation is identity at bind) */
  readonly X: THREE.Vector3[] = []; readonly R: THREE.Quaternion[] = [];
  readonly data = new Float32Array(NB * 12 * 2); readonly tex: THREE.DataTexture;
  /** the board's own offset under the feet */
  readonly boardP = V(); readonly boardQ = Q();
  /** measured by the cape: how far it has lifted from his back (radians); the mantle opens under it */
  capeLift = 0;
  /** 0..1 strength of a grab, for effects */
  /** degrees the board tips back so that its tail lies in the ground while he stands */ sink = 0; /** degrees it is turned about its length, right rail down */ cant = 0; grab = 0; pulseK = 0; /** how he is turned, and how much of the player's lean he shows (rad); set by the rider before every update */ readonly quat = new THREE.Quaternion(); bank = 0;
  private x = new Float64Array(NP); private v = new Float64Array(NP); private t = new Float64Array(NP); private k = new Float64Array(NP); private fz = new Float64Array(NP);
  private wAir = 0; private wGrab = 0; private wFly = 0; private wDive = 0; private wRide = 0; private wSurge = 0; private wBrake = 0; private wC = 0; private lx = 0; private look = { yaw: 0, pitch: 0, vy: 0, vp: 0 }; private upH = V().set(0, 1, 0); private acc = V(); private acc0 = V(); private pulseT = 9; private snap = true;
  private flap = new Float64Array(8); private flapV = new Float64Array(8); private g = [0, 0]; private gT = [V(), V()];
  private bUA: THREE.Quaternion[] = []; private bFA: THREE.Quaternion[] = []; private bTH: THREE.Quaternion[] = []; private bSH: THREE.Quaternion[] = []; private bHA: THREE.Quaternion[] = []; private len: number[][] = []; private leg: number[][] = []; private dUA: THREE.Vector3[] = []; private dTH: THREE.Vector3[] = []; private hBack: THREE.Vector3[] = []; private hDir: THREE.Vector3[] = []; private hAx: THREE.Vector3[] = []; private footYaw = [0, 0];
  constructor(private ctx: Ctx, readonly bind: THREE.Vector3[], readonly parent: Int32Array) {
    for (let i = 0; i < NB; i++) { this.X.push(bind[i].clone()); this.R.push(Q()); }
    this.tex = new THREE.DataTexture(this.data, NB * 3, 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false;
    for (let s = 0; s < 2; s++) {
      const o = s * RA, l = s * RL, sg = s ? -1 : 1; const S = bind[BONE.ARM + o], E = bind[BONE.FORE + o], W = bind[BONE.HAND + o], H = bind[BONE.THIGH + l], K = bind[BONE.SHIN + l], A = bind[BONE.FOOT + l];
      const u = E.clone().sub(S), f = W.clone().sub(E), th = K.clone().sub(H), sh = A.clone().sub(K); this.len.push([u.length(), f.length()]); this.leg.push([th.length(), sh.length()]); const n = V().crossVectors(u, f).normalize(), nl = V().crossVectors(th, sh).normalize();
      this.bUA.push(basis(u, n, Q()).invert()); this.bFA.push(basis(f, n, Q()).invert()); this.bTH.push(basis(th, nl, Q()).invert()); this.bSH.push(basis(sh, nl, Q()).invert()); this.dUA.push(u.clone().normalize()); this.dTH.push(th.clone().normalize());
      const hd = V().set(0.615 * sg, -0.715, 0.335).normalize(), hb = V().set(0.80 * sg, 0.60, 0.12); hb.addScaledVector(hd, -hb.dot(hd)).normalize(); this.hDir.push(hd); this.hBack.push(hb); this.hAx.push(V().crossVectors(hd, hb).normalize()); this.bHA.push(basis(hd, hb, Q()).invert()); this.footYaw[s] = Math.atan2(0.16 * sg, 1);
    }
    // each part has its own temper: hips answer first, chest follows, hands arrive last
    const fr = (a: number, n: number, f: number, z: number) => { for (let i = a; i < a + n; i++) { this.k[i] = f; this.fz[i] = z; } }; fr(0, NP, 3, 0.8); fr(I.p, 3, 3.6, 0.72); fr(I.P, 3, 3.3, 0.78); fr(I.C, 3, 2.5, 0.66); fr(I.L, 12, 2.05, 0.58); fr(I.R, 12, 1.85, 0.55); fr(I.L + 9, 3, 3, 0.8); fr(I.R + 9, 3, 3, 0.8); fr(I.fl, 12, 7, 1); fr(I.cl, 2, 3, 0.8); fr(I.b, 4, 3.2, 0.7); fr(I.sash, 1, 1.7, 1);
    ctx.events.on('pulse', () => { this.pulseT = 0; });
  }
  teleport() { this.snap = true; this.lx = 0; this.acc.set(0, 0, 0); this.acc0.set(0, 0, 0); this.pulseT = 9; }

  private mix(to: Float64Array, w: number) { if (w <= 0.0005) return; const t = this.t; for (let i = 0; i < NP; i++) t[i] += (to[i] - t[i]) * w; }
  private arm(i: number, w: number, hx: number, hy: number, hz: number, nx?: number, ny?: number, nz?: number, curl?: number) { const t = this.t; t[i] += (hx - t[i]) * w; t[i + 1] += (hy - t[i + 1]) * w; t[i + 2] += (hz - t[i + 2]) * w; if (nx !== undefined) { t[i + 6] += (nx - t[i + 6]) * w; t[i + 7] += (ny! - t[i + 7]) * w; t[i + 8] += (nz! - t[i + 8]) * w; } if (curl !== undefined) t[i + 9] += (curl - t[i + 9]) * w; }

  update(dt: number) {
    if (dt <= 0) { this.data.copyWithin(NB * 12, 0, NB * 12); this.tex.needsUpdate = true; return; }
    const { ctx } = this, pl = ctx.player, t = this.t, time = ctx.time, s = pl.speed01; const snap = this.snap; const f = (tau: number) => (snap ? 1 : damp(dt, tau));
    /* ---- what is he doing ---- */
    const mode = pl.mode; this.wAir += ((mode === 'air' ? smooth(0.03, 0.30, pl.airTime) * smooth(0.15, 1.0, pl.height) : 0) - this.wAir) * f(mode === 'air' ? 0.10 : 0.07); this.wGrab += ((mode === 'air' && !pl.trick ? smooth(0.26, 0.42, pl.airTime) * smooth(1.0, 2.2, pl.height) : 0) - this.wGrab) * f(mode === 'air' ? 0.08 : 0.06); this.wFly += ((mode === 'fly' ? 1 : 0) - this.wFly) * f(0.25); this.wDive += ((mode === 'dive' ? 1 : 0) - this.wDive) * f(0.22);
    this.wRide += (smooth(0.03, 0.55, s) - this.wRide) * f(0.18); this.wSurge += (clamp(pl.surge) * smooth(0.45, 1.5, s) - this.wSurge) * f(0.14); this.wBrake += (clamp(pl.brake) * smooth(0.12, 0.7, s) - this.wBrake) * f(0.12);
    t.set(IDLE); this.mix(RIDE, this.wRide); this.mix(SURGE, this.wSurge);
    if (this.wAir > 0.001) { this.mix(AIR, this.wAir); this.mix(FLYFAST, this.wAir * this.wSurge * 0.6 * (1 - this.wGrab)); this.mix(LINE, this.wGrab * this.wAir); }
    if (this.wFly > 0.001) { this.mix(HOVER, this.wFly); this.mix(FLY, this.wFly * smooth(0.12, 0.85, s)); this.mix(FLYFAST, this.wFly * Math.max(this.wSurge, smooth(1.3, 1.9, s))); }
    if (this.wDive > 0.001) this.mix(DIVE, this.wDive * (0.35 + 0.65 * this.wRide)); this.mix(BRAKE, this.wBrake * 0.92);
    const T0 = pl.trick; /* ---- forces he feels, in his own frame ---- */
    q0.copy(this.quat).invert(); a0.copy(pl.accel); const al = a0.length(); if (al > 70) a0.multiplyScalar(70 / al); a0.applyQuaternion(q0); this.acc0.lerp(a0, f(0.055)); this.acc.lerp(this.acc0, f(0.065)); const ax = this.acc.x, ay = this.acc.y, az = this.acc.z;
    t[I.C + 1] += clamp(-az * 0.55, -13, 13); t[I.P + 1] += clamp(-az * 0.28, -7, 7); t[I.p + 2] += clamp(az * 0.0024, -0.05, 0.06); t[I.p + 1] -= clamp(ay * 0.0022, -0.07, 0.10); t[I.L + 1] -= clamp(ay * 0.010, -0.25, 0.25); t[I.R + 1] -= clamp(ay * 0.012, -0.28, 0.28); t[I.L + 2] += clamp(az * 0.006, -0.2, 0.2); t[I.R + 2] += clamp(az * 0.007, -0.2, 0.2);
    /* ---- balance: his body stands in the forces he feels, not on the board. The rail bites at sixty degrees, he leans thirty-five: the hips drive in, knees and waist give, the shoulders stay nearly level ---- */
    a1.set(0, 1, 0).lerp(pl.up, this.wFly > 0.5 ? 1 : 0.5).applyQuaternion(q0).multiplyScalar(13); a1.x += clamp(ax, -26, 26) * 0.66; const lx = clamp(Math.atan2(a1.x, Math.max(2, a1.y)) / D, -44, 44) * (1 - 0.35 * this.wSurge); this.lx += (lx - this.lx) * f(0.09); const sway = this.lx * smooth(0.02, 0.4, s) * (T0 ? 0 : 1);
    t[I.p] += Math.sin(sway * D) * 0.26; t[I.P + 2] += sway * 0.45; t[I.C + 2] += sway * 0.95; t[I.C + 1] += 0.10 * Math.abs(sway);
    /* ---- carving: the inside hand goes looking for the surface, the outside arm opens against it; how deep he sinks follows from how far he leans, not from the button ---- */
    const cg = clamp(pl.bank / 0.95, -1, 1) * smooth(0.10, 0.6, s); this.wC += (cg - this.wC) * f(0.08); const c = this.wC, cr = Math.max(0, c), cl = Math.max(0, -c), ca = Math.abs(c), low = 1 - 0.5 * this.wSurge;
    t[I.p + 1] -= (0.085 * cr + 0.10 * cl) * low; t[I.P] += (-6 * cr + 4 * cl) * low; t[I.C] += (-10 * cr + 8 * cl) * low; t[I.b] += (-14 * cr + 5 * cl) * low;
    { const kl = (this.wFly > 0.5 ? 0.75 : 1) * low; if (cr > 0.01) { const w = smooth(0.12, 0.80, cr) * kl; this.arm(I.R, w, 0.62, -0.80, 0.10, 0.35, 0.80, -0.45, 0.08); t[I.R + 10] += (0.6 - t[I.R + 10]) * w; this.arm(I.L, w, 0.82, 0.16, 0.24, 0.12, 0.95, -0.15, 0.10); } if (cl > 0.01) { const w = smooth(0.12, 0.80, cl) * kl; this.arm(I.L, w, 0.64, -0.78, 0.10, 0.35, 0.80, -0.45, 0.08); t[I.L + 10] += (0.6 - t[I.L + 10]) * w; this.arm(I.R, w, 0.84, 0.22, 0.02, 0.12, 0.95, -0.15, 0.10); } }
    /* ---- suspension and landings ---- */
    const sq = clamp(-pl.squash.x, -0.35, 0.75), im = smooth(0.0, 0.45, sq); t[I.p + 1] -= sq > 0 ? 0.52 * sq : 0.30 * sq; t[I.C + 1] += 30 * sq; t[I.C + 2] += 14 * Math.max(0, sq); t[I.p] -= 0.09 * Math.max(0, sq); this.arm(I.L, im * 0.7, 0.86, 0.10, 0.30, 0, 0.9, -0.3, 0.05); this.arm(I.R, im * 0.7, 0.86, 0.24, -0.02, 0, 0.9, -0.3, 0.05);
    /* ---- life: breath, weight, the wind on his arms ---- */
    if (this.wRide < 0.98 && mode === 'ride' && !T0) { /* his weight is over the rear foot, whatever the dune does: pelvis and spine go back to the plumb line */ a2.set(0, 1, 0).applyQuaternion(q0); const k = 1 - this.wRide, gx = clamp(a2.x / Math.max(0.5, a2.y), -0.26, 0.26) * k, gz = clamp(a2.z / Math.max(0.5, a2.y), -0.26, 0.26) * k; t[I.p] += gx * 0.80; t[I.p + 2] += gz * 0.88; t[I.p + 1] -= 0.9 * (gx * gx + gz * gz); t[I.P + 1] -= gz / D; t[I.C + 1] -= gz / D; t[I.P + 2] += gx / D; t[I.C + 2] += gx / D; }
    const calm = 1 - this.wRide, br = Math.sin(time * 1.55), bu = smooth(0.4, 2.0, s) * (1 - 0.4 * this.wDive); t[I.p + 1] += 0.0035 * br; t[I.C + 1] -= 0.9 * br * (0.4 + 0.6 * calm); t[I.cl] += 1.6 * br; t[I.cl + 1] += 1.6 * br; const ws = noise1(time * 0.21, 3); t[I.p + 2] += ws * 0.030 * calm + noise1(time * 1.3, 5) * 0.010 * this.wRide; t[I.p] += noise1(time * 0.17, 9) * 0.014 * calm; t[I.P] += ws * 5 * calm; t[I.C] += noise1(time * 0.19, 11) * 6 * calm; t[I.C + 1] += noise1(time * 0.9, 12) * 1.6 * this.wRide; t[I.C + 2] += noise1(time * 0.8, 14) * 2.0 * this.wRide;
    for (let i = 0; i < 2; i++) { const o = i ? I.R : I.L, a = 0.022 + 0.030 * bu; t[o] += noise1(time * (0.6 + 1.7 * bu), 20 + i * 7) * a; t[o + 1] += noise1(time * (0.7 + 2.1 * bu), 21 + i * 7) * a * 1.5 + 0.012 * br; t[o + 2] += noise1(time * (0.5 + 1.5 * bu), 22 + i * 7) * a; }
    /* ---- tricks ---- */
    let g0 = 0, g1 = 0, tw = 0; const T = pl.trick; if (T) { const u = clamp(T.t / T.dur); const inn = smooth(0.03, 0.24, u), out = 1 - smooth(0.70, 0.98, u); tw = inn * out; const ant = Math.sin(clamp(u / 0.14) * Math.PI);
      t[I.p + 1] -= 0.10 * ant; // gather first
      if (T.type === 'roll') { this.lean(tw, 0.505, 112, 20, 36, 128, 34, 46); g1 = tw; this.arm(I.L, tw, 0.55, 0.80, 0.05, 0.1, 0.4, -0.9, 0.05); }
      else if (T.type === 'flip') { this.lean(tw, 0.500, 116, 30, 20, 150, 52, 22); g0 = tw; this.arm(I.R, tw, 0.62, 0.62, -0.46, 0.1, 0.6, -0.7, 0.05); }
      else { this.lean(tw * 0.8, 0.66, 116, 6, 6, 142, 10, 6); const pull = smooth(0.14, 0.4, u) * (1 - smooth(0.62, 0.9, u)); this.arm(I.L, tw, lerp(0.92, 0.42, pull), lerp(0.24, 0.02, pull), lerp(0.1, 0.52, pull), 0, 0.9, -0.2, 0.1); this.arm(I.R, tw, lerp(0.92, 0.46, pull), lerp(0.30, 0.10, pull), lerp(-0.1, 0.46, pull), 0, 0.9, -0.2, 0.1); }
    }
    this.g[0] += (g0 - this.g[0]) * f(0.045); this.g[1] += (g1 - this.g[1]) * f(0.045); this.grab = Math.max(this.g[0], this.g[1]);
    /* ---- the song: the leading arm goes up, the chest opens ---- */
    this.pulseT += dt; const pk = smooth(0, 0.13, this.pulseT) * (1 - smooth(0.42, 1.05, this.pulseT)); this.pulseK = pk; if (pk > 0.001) { const w = pk * (1 - tw); this.arm(I.L, w, 0.26, 0.95, 0.18, 0.15, -0.35, -0.95, 0.0); t[I.L + 10] += (0.55 - t[I.L + 10]) * w; t[I.cl] += 14 * w; t[I.C + 1] -= 9 * w; t[I.C + 2] -= 6 * w; t[I.p + 1] += 0.02 * w; this.arm(I.R, w * 0.55, 0.62, -0.62, -0.12, 0.35, 0.1, -0.9, 0.05); }

    /* ---- springs ---- */
    const x = this.x, v = this.v; if (snap) { x.set(t); v.fill(0); } else { const q = 1 + 1.0 * (T ? 1 : 0) + 0.35 * im; for (let i = 0; i < NP; i++) { const w = this.k[i] * TAU * q, z = this.fz[i], n = Math.max(1, Math.ceil(dt * w * 1.4)), h = dt / n; let xi = x[i], vi = v[i]; const ti = t[i]; for (let j = 0; j < n; j++) { vi += (w * w * (ti - xi) - 2 * z * w * vi) * h; xi += vi * h; } x[i] = xi; v[i] = vi; } }
    /* ---- the head looks where the camera looks ---- */
    a0.copy(ctx.rig.gaze).applyQuaternion(q0); let yw = Math.atan2(a0.x, a0.z) / D - 180; if (yw < -180) yw += 360; const lw = 1 - tw, L = this.look; const yT = clamp(yw, -105, 105) * lw, pT = clamp(Math.asin(clamp(a0.y, -1, 1)) / D * 0.8 + 3 + 14 * pk, -40, 48) * lw; if (snap) { L.yaw = yT; L.pitch = pT; L.vy = L.vp = 0; } else { const w = 2.6 * TAU, n = Math.max(1, Math.ceil(dt * w)), h = dt / n; for (let j = 0; j < n; j++) { L.vy += (w * w * (yT - L.yaw) - 1.75 * w * L.vy) * h; L.yaw += L.vy * h; L.vp += (w * w * (pT - L.pitch) - 1.75 * w * L.vp) * h; L.pitch += L.vp * h; } }
    a1.set(0, 1, 0).applyQuaternion(q0).lerp(EY, clamp(0.45 + tw)); if (a1.lengthSq() < 0.05) a1.copy(EY); this.upH.lerp(a1, f(0.10));
    this.secondary(dt, snap, s, ax, az, bu, time);
    this.solve();
    if (snap) this.data.copyWithin(NB * 12, 0, NB * 12); this.snap = false; this.tex.needsUpdate = true;
  }
  private lean(w: number, h: number, Py: number, Pf: number, Pr: number, Cy: number, Cf: number, Cr: number) { const t = this.t; t[I.p + 1] += (h - t[I.p + 1]) * w; t[I.P] += (Py - t[I.P]) * w; t[I.P + 1] += (Pf - t[I.P + 1]) * w; t[I.P + 2] += (Pr - t[I.P + 2]) * w; t[I.C] += (Cy - t[I.C]) * w; t[I.C + 1] += (Cf - t[I.C + 1]) * w; t[I.C + 2] += (Cr - t[I.C + 2]) * w; }
  /** hems, hood tip and hip plates: small springs that arrive late */
  private secondary(dt: number, snap: boolean, s: number, ax: number, az: number, bu: number, time: number) {
    const fl = this.flap, fv = this.flapV; const n = (k: number, r: number) => noise1(time * r, 40 + k); const T = [clamp(this.capeLift - 0.10, 0.02, 0.85) * 0.92, clamp(0.03 + 0.05 * bu - az * 0.004, -0.02, 0.3), clamp(0.05 + 0.16 * bu + ax * 0.006, 0, 0.5), clamp(0.05 + 0.16 * bu - ax * 0.006, 0, 0.5), clamp(0.10 * bu + az * 0.004, -0.1, 0.3), 0, 0, 0];
    for (let i = 0; i < 5; i++) { const w = (i === 0 ? 4 : 2.7) * TAU; let tg = T[i] + n(i, 5 + i) * 0.045 * bu; if (snap) { fl[i] = tg; fv[i] = 0; continue; } const m = Math.max(1, Math.ceil(dt * w)), h = dt / m; for (let j = 0; j < m; j++) { fv[i] += (w * w * (tg - fl[i]) - 1.1 * w * fv[i]) * h; fl[i] += fv[i] * h; } }
  }
  private child(i: number, p: number) { return this.X[i].copy(this.bind[i]).sub(this.bind[p]).applyQuaternion(this.R[p]).add(this.X[p]); }

  private solve() {
    const { x, X, R, bind } = this, B = BONE; this.boardP.set(0, x[I.b + 3], 0); this.boardQ.setFromAxisAngle(EY, x[I.b] * D).multiply(q0.setFromAxisAngle(EX, (x[I.b + 1] + this.sink) * D)).multiply(q0.setFromAxisAngle(EZ, -(x[I.b + 2] + this.cant) * D));
    /* pelvis, kept within reach of both ankles */
    tilt(x[I.P], x[I.P + 1], x[I.P + 2], R[0]); X[0].set(x[I.p], DECK + Math.max(0.40, x[I.p + 1]), x[I.p + 2]);
    for (let s = 0; s < 2; s++) { const o = s ? I.fr : I.fl, yaw = x[o + 3] * D, r = R[B.FOOT + s * RL].setFromAxisAngle(EY, yaw - this.footYaw[s]).multiply(q1.setFromAxisAngle(EX, x[o + 4] * D)).premultiply(this.boardQ); void r; /* a foot that changes its place is lifted, not dragged */ const step = Math.min(0.045, 0.10 * Math.hypot(this.v[o], this.v[o + 2])); X[B.FOOT + s * RL].set(x[o] - Math.sin(yaw) * 0.062, DECK + ANKLE + x[o + 1] + step, x[o + 2] - Math.cos(yaw) * 0.062).applyQuaternion(this.boardQ).add(this.boardP); }
    for (let it = 0; it < 3; it++) for (let s = 0; s < 2; s++) { const h = B.THIGH + s * RL; this.child(h, 0); a0.copy(X[B.FOOT + s * RL]).sub(X[h]); const d = a0.length(), m = (this.leg[s][0] + this.leg[s][1]) * 0.988; if (d > m) X[0].addScaledVector(a0, (d - m) / d); }
    /* spine */
    tilt(x[I.C], x[I.C + 1], x[I.C + 2], R[B.CHEST]); R[1].slerpQuaternions(R[0], R[3], 0.30); R[2].slerpQuaternions(R[0], R[3], 0.68); this.child(1, 0); this.child(2, 1); this.child(3, 2);
    /* head: gaze, limited to what a neck can do */
    { a1.set(0, 0, 1).applyQuaternion(R[3]); const cy = Math.atan2(a1.x, a1.z) / D, cp = Math.asin(clamp(a1.y, -1, 1)) / D; let dy = 180 + this.look.yaw - cy; dy = ((dy + 540) % 360) - 180; const yaw = (cy + clamp(dy, -72, 72)) * D, pit = clamp(this.look.pitch, cp - 46, cp + 58) * D; a2.set(Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)); a3.crossVectors(this.upH, a2).normalize(); a4.crossVectors(a2, a3); m4.makeBasis(a3, a4, a2); R[5].setFromRotationMatrix(m4); R[4].slerpQuaternions(R[3], R[5], 0.42); this.child(4, 3); this.child(5, 4); }
    /* arms */
    q3.setFromAxisAngle(EY, x[I.C] * D).slerp(R[3], 0.55); const frame = q2.copy(q3);
    for (let s = 0; s < 2; s++) {
      const o = s * RA, sg = s ? -1 : 1, i = s ? I.R : I.L, up = x[i + 1], fw = x[i + 2]; const Cv = B.CLAV + o, S = B.ARM + o, E = B.FORE + o, H = B.HAND + o; const g = this.g[s];
      const raise = (x[I.cl + s] + 24 * smooth(-0.15, 1.0, up)) * D; R[Cv].copy(R[3]).multiply(q0.setFromAxisAngle(EZ, sg * raise)).multiply(q0.setFromAxisAngle(EY, -sg * clamp(fw, -1, 1) * 15 * D)); this.child(Cv, 3); this.child(S, Cv);
      const la = this.len[s][0], lb = this.len[s][1]; a0.set(sg * x[i], up, fw).multiplyScalar(ARM_LEN).applyQuaternion(frame).add(X[S]); // wrist
      if (g > 0.001) { if (s) this.gT[1].set(0.205, DECK + 0.035, 0.03); else this.gT[0].set(0.150, DECK + 0.030, -0.52); a1.copy(this.gT[s]).applyQuaternion(this.boardQ).add(this.boardP); a0.lerp(a1.addScaledVector(EY, 0.10), g); }
      if (s && x[I.sash] > 0.001) a0.lerp(a1.set(-0.258, 1.092, 0.024).sub(bind[0]).applyQuaternion(R[0]).add(X[0]), clamp(x[I.sash]) * (1 - g));
      a1.copy(a0).sub(X[S]); let d = a1.length(); const mx = (la + lb) * 0.992, mn = 0.17; if (d < 1e-4) { a1.set(0, -1, 0); d = mn; } a1.divideScalar(a1.length() || 1); d = clamp(d, mn, mx); a0.copy(X[S]).addScaledVector(a1, d);
      a2.set(sg * x[i + 3], x[i + 4], x[i + 5]).applyQuaternion(frame); a2.addScaledVector(a1, -a2.dot(a1)); if (a2.lengthSq() < 1e-5) a2.set(0, -1, 0).addScaledVector(a1, a1.y); a2.normalize(); const al = (la * la - lb * lb + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, la * la - al * al)); X[E].copy(X[S]).addScaledVector(a1, al).addScaledVector(a2, hh); X[H].copy(a0);
      a3.crossVectors(a2, a1).normalize(); a4.copy(X[E]).sub(X[S]).normalize(); basis(a4, a3, q0).multiply(this.bUA[s]); a5.copy(this.dUA[s]).applyQuaternion(R[Cv]); q1.setFromUnitVectors(a5, a4).multiply(R[Cv]); R[S].slerpQuaternions(q1, q0, 0.25); R[B.ARMTW + o].slerpQuaternions(q1, q0, 0.92); X[B.ARMTW + o].copy(X[S]).lerp(X[E], 0.5);
      a4.copy(X[H]).sub(X[E]).normalize(); basis(a4, a3, R[E]).multiply(this.bFA[s]);
      // hand: fingers follow the forearm with some flex, the back of the hand turns towards its hint, within anatomy
      a5.copy(this.hBack[s]).applyQuaternion(R[E]); a5.addScaledVector(a4, -a5.dot(a4)).normalize(); a2.set(sg * x[i + 6], x[i + 7], x[i + 8]).applyQuaternion(frame); a2.addScaledVector(a4, -a2.dot(a4)); if (a2.lengthSq() < 1e-5) a2.copy(a5); a2.normalize(); let tw = Math.atan2(a3.crossVectors(a5, a2).dot(a4), a5.dot(a2)); tw = clamp(tw, -1.75, 1.75);
      q0.setFromAxisAngle(a4, tw); a2.copy(a5).applyQuaternion(q0); q0.setFromAxisAngle(a4, tw * 0.80); R[B.FORETW + o].copy(q0).multiply(R[E]); X[B.FORETW + o].copy(X[E]).lerp(X[H], 0.5);
      const fx = clamp(x[i + 11], -0.9, 0.9); a5.copy(a4).addScaledVector(a2, -Math.tan(fx)).normalize(); basis(a5, a2, R[H]).multiply(this.bHA[s]);
      /* the palm lies on the sash, the fingers follow its curve */ if (s && x[I.sash] > 0.001) { a5.set(0.44, -0.34, 0.83).applyQuaternion(R[0]).normalize(); a2.set(-0.86, 0.12, 0.48).applyQuaternion(R[0]); basis(a5, a2, q1).multiply(this.bHA[s]); R[H].slerp(q1, clamp(x[I.sash]) * (1 - g)); }
      const cu = lerp(clamp(x[i + 9], 0, 1), 0.75, g), sp = x[i + 10]; /* a hand at rest: the index leads, each finger after it hangs a little deeper */ const ease = (s ? 1 : 0.55) * (1 - g); for (let k = 0; k < 4; k++) { const j = B.IX1 + o + k * 2; this.child(j, H); const cc = lerp(cu * (0.9 + 0.12 * k) + 0.02 * k, cu * LEAD[k] + LAX[k], ease); R[j].copy(R[H]).multiply(q0.setFromAxisAngle(this.hBack[s], -sg * (1.4 - k) * 0.13 * sp)).multiply(q0.setFromAxisAngle(this.hAx[s], -cc * 1.35)); this.child(j + 1, j); R[j + 1].copy(R[j]).multiply(q0.setFromAxisAngle(this.hAx[s], -cc * 1.55)); }
      const t1 = B.TH1 + o; this.child(t1, H); R[t1].copy(R[H]).multiply(q0.setFromAxisAngle(this.hBack[s], sg * (0.35 * cu - 0.30 * sp))).multiply(q0.setFromAxisAngle(this.hAx[s], -0.35 * cu)); this.child(t1 + 1, t1); R[t1 + 1].copy(R[t1]).multiply(q0.setFromAxisAngle(this.hBack[s], -sg * 0.5 * cu));
    }
    /* legs */
    const pf = aF.set(0, 0, 1).applyQuaternion(R[0]);
    for (let s = 0; s < 2; s++) {
      const o = s * RL, H = B.THIGH + o, K = B.SHIN + o, A = B.FOOT + o, la = this.leg[s][0], lb = this.leg[s][1]; this.child(H, 0); a1.copy(X[A]).sub(X[H]); const d = clamp(a1.length(), 0.20, (la + lb) * 0.998); a1.normalize(); const yaw = x[(s ? I.fr : I.fl) + 3] * D; a2.set(Math.sin(yaw), 0.15, Math.cos(yaw)).applyQuaternion(this.boardQ).multiplyScalar(0.72).addScaledVector(pf, 0.28); a2.z += s ? 0.10 : -0.10; a2.addScaledVector(a1, -a2.dot(a1)).normalize();
      const al = (la * la - lb * lb + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, la * la - al * al)); X[K].copy(X[H]).addScaledVector(a1, al).addScaledVector(a2, hh); a3.crossVectors(a2, a1).normalize();
      a4.copy(X[K]).sub(X[H]).normalize(); basis(a4, a3, q0).multiply(this.bTH[s]); a5.copy(this.dTH[s]).applyQuaternion(R[0]); q1.setFromUnitVectors(a5, a4).multiply(R[0]); R[H].slerpQuaternions(q1, q0, 0.30); R[B.THTW + o].copy(q0); X[B.THTW + o].copy(X[H]).lerp(X[K], 0.5);
      a4.copy(X[A]).sub(X[K]).normalize(); basis(a4, a3, R[K]).multiply(this.bSH[s]); X[B.KNEE + o].copy(X[K]); R[B.KNEE + o].slerpQuaternions(q0, R[K], 0.5);
      const j = B.TOE + o; this.child(j, A); R[j].copy(R[A]).multiply(q1.setFromAxisAngle(EX, -x[(s ? I.fr : I.fl) + 5] * D));
      const tb = B.TASS_L + s; this.child(tb, 0); R[tb].slerpQuaternions(R[0], R[H], 0.55);
    }
    /* cloth helpers */
    const fl = this.flap; for (let k = 0; k < 4; k++) this.child(B.FLAP_B + k, 3); R[B.FLAP_B].copy(R[3]).multiply(q0.setFromAxisAngle(EX, fl[0])); R[B.FLAP_F].copy(R[3]).multiply(q0.setFromAxisAngle(EX, -fl[1])); R[B.FLAP_L].copy(R[3]).multiply(q0.setFromAxisAngle(EZ, fl[2])); R[B.FLAP_R].copy(R[3]).multiply(q0.setFromAxisAngle(EZ, -fl[3])); this.child(B.HOODTIP, 5); R[B.HOODTIP].copy(R[5]).multiply(q0.setFromAxisAngle(EX, fl[4]));
    /* skin matrices, rows of 3x4 */
    const M = this.data; M.copyWithin(NB * 12, 0, NB * 12); for (let i = 0; i < NB; i++) { const q = R[i], b = bind[i], p = X[i]; const x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z, xx = q.x * x2, xy = q.x * y2, xz = q.x * z2, yy = q.y * y2, yz = q.y * z2, zz = q.z * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2; const r0 = 1 - yy - zz, r1 = xy - wz, r2 = xz + wy, r3 = xy + wz, r4 = 1 - xx - zz, r5 = yz - wx, r6 = xz - wy, r7 = yz + wx, r8 = 1 - xx - yy; const o = i * 12; M[o] = r0; M[o + 1] = r1; M[o + 2] = r2; M[o + 3] = p.x - (r0 * b.x + r1 * b.y + r2 * b.z); M[o + 4] = r3; M[o + 5] = r4; M[o + 6] = r5; M[o + 7] = p.y - (r3 * b.x + r4 * b.y + r5 * b.z); M[o + 8] = r6; M[o + 9] = r7; M[o + 10] = r8; M[o + 11] = p.z - (r6 * b.x + r7 * b.y + r8 * b.z); }
  }
  /** where the soles stand on the deck, for their shadows: x, z, heading, height, in board space */
  soles(o: THREE.Vector4[]) { q0.copy(this.boardQ).invert(); for (let s = 0; s < 2; s++) { const A = BONE.FOOT + s * RL, T = BONE.TOE + s * RL; a0.copy(this.X[A]).sub(this.boardP).applyQuaternion(q0); a1.copy(this.X[T]).sub(this.boardP).applyQuaternion(q0); const yaw = Math.atan2(a1.x - a0.x, a1.z - a0.z); a2.copy(a0).lerp(a1, 0.40); o[s].set(a2.x, a2.z, yaw, Math.max(0, Math.min(a0.y - ANKLE, a1.y - 0.026) - DECK)); } }
  /** skins a point of the garment (bind space) into the root frame */
  skin(p: THREE.Vector3, b: number[], w: number[], out: THREE.Vector3, dir = false) { const M = this.data; let x = 0, y = 0, z = 0; const k = dir ? 0 : 1; for (let i = 0; i < b.length; i++) { const o = b[i] * 12, q = w[i]; x += q * (M[o] * p.x + M[o + 1] * p.y + M[o + 2] * p.z + k * M[o + 3]); y += q * (M[o + 4] * p.x + M[o + 5] * p.y + M[o + 6] * p.z + k * M[o + 7]); z += q * (M[o + 8] * p.x + M[o + 9] * p.y + M[o + 10] * p.z + k * M[o + 11]); } return out.set(x, y, z); }
}
