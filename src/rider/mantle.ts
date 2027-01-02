import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, noise1, smooth } from '../core/math';
import type { GridCloth } from './cloth';
import { BONE, type Rig } from './rig';

/**
 * THE DRAWING OF THE MANTLE: ONE STROKE OF A BRUSH. One S runs from his hood over the left shoulder through the cloth into the wake, the same in every state: it sets out over the shoulder, rises into a first bow, falls through a long diagonal,
 * turns over there and shows its night, and lifts its thin end again. What a state may choose is only where the stroke goes, how long it is and how wide it swings (`stroke`). So it is always the same garment.
 * All along his way: to the right, up, backwards, in metres from the joint of his left shoulder; `rest` in the frame of his chest: to his left, up, to his front.
 * Nothing of it ever goes to the right of his spine below the waist: arm, hip, leg and board on that side are always free.
 */
export const ROWS = 8;
/** the S itself, at the shoulder and at the eight rows: its heading against the line it streams on (1 = `swing`), its breadth (1 = `wide`), how far it has turned over (half turns) */
const HEAD = [0.50, 0.46, -0.26, -0.92, -0.98, -0.40, 0.34, 0.84, 1.10], BROAD = [0.50, 0.76, 0.98, 1, 1, 0.90, 0.68, 0.38, 0.045], OVER = [0, 0, 0.01, 0.13, 0.44, 0.76, 0.94, 1, 1.02], /** how round its section is: where it turns over it is a trough, so the stroke never thins to a line there */ ROUND = [0.1, 0.10, 0.10, 0.12, 0.24, 0.30, 0.18, 0.08, 0.04];
interface Stroke { /** where it streams */ to: [number, number, number]; /** length of the line itself, m */ long: number; wide: number; /** degrees */ swing: number; /** the plane of the S turned about its line, degrees: + shows more of it from above */ roll?: number; /** how much its thin end lifts (1 = all of it) */ end?: number; /** middle of its first breadth */ from?: [number, number, number]; over?: number; belly?: number }
export function stroke(o: Stroke): number[] {
  const E = new THREE.Vector3(...o.to).normalize(), H = new THREE.Vector3(0, 1, 0); H.addScaledVector(E, -H.dot(E)).normalize(); H.applyAxisAngle(E, ((o.roll ?? 0) * Math.PI) / 180); const F = H.clone().cross(E);
  const c = new THREE.Vector3(...(o.from ?? [-0.05, -0.13, 0.17])), T = new THREE.Vector3(), D = new THREE.Vector3(), M = new THREE.Vector3(), out: number[] = [], head = HEAD.map((h, r) => (r > 5 ? h * (o.end ?? 1) : h)), ds = o.long / ROWS, f = (o.swing * Math.PI) / 180;
  for (let r = 1; r <= ROWS; r++) { const m = (head[r - 1] + head[r]) * 0.5 * f; c.addScaledVector(E, Math.cos(m) * ds).addScaledVector(H, Math.sin(m) * ds); const h = head[r] * f, w = BROAD[r] * o.wide, t = OVER[r] * Math.PI * (o.over ?? 1), ct = Math.cos(t), st = Math.sin(t);
    T.copy(E).multiplyScalar(Math.sin(h)).addScaledVector(H, -Math.cos(h)); /* across the stroke, from its upper edge to its lower one */ D.copy(T).multiplyScalar(ct).addScaledVector(F, -st); M.copy(F).multiplyScalar(ct).addScaledVector(T, st); const b = ROUND[r] * (o.belly ?? 1) * w;
    for (const k of [-0.5, 0, 0.5]) out.push(c.x + D.x * w * k + (k ? 0 : M.x * b), c.y + D.y * w * k + (k ? 0 : M.y * b), c.z + D.z * w * k + (k ? 0 : M.z * b)); }
  return out;
}
/** the same S standing: out over the shoulder and the elbow, in behind the knee to the middle of his calf, and its thin end rests on the deck behind him. Eight rows; in each front edge, middle, back edge: to his left, up, to his front */
const HANG = [0.07, -0.21, 0.24, 0.25, -0.24, 0, -0.15, -0.30, -0.18, /**/ 0.18, -0.42, 0.28, 0.39, -0.46, -0.04, -0.16, -0.53, -0.25, /**/ 0.25, -0.64, 0.25, 0.44, -0.69, -0.10, -0.17, -0.77, -0.31, /**/ 0.22, -0.85, 0.18, 0.38, -0.91, -0.17, -0.19, -0.99, -0.38, /**/ 0.13, -1.05, 0.08, 0.27, -1.11, -0.25, -0.21, -1.18, -0.45, /**/ 0.10, -1.22, -0.05, 0.20, -1.27, -0.33, -0.18, -1.32, -0.51, /**/ 0.20, -1.35, -0.17, 0.25, -1.38, -0.39, -0.04, -1.40, -0.55, /**/ 0.44, -1.42, -0.30, 0.42, -1.43, -0.42, 0.28, -1.43, -0.54];
export const NET: Record<string, number[]> = {
  rest: HANG,
  cruise: stroke({ to: [-0.60, -0.34, 0.70], long: 2.75, wide: 0.72, swing: 48, roll: 8 }),
  rush: stroke({ to: [-0.37, -0.09, 0.92], long: 3.3, wide: 0.78, swing: 42, roll: 8 }),
  right: stroke({ to: [-0.91, 0.37, 0.21], long: 2.9, wide: 0.74, swing: 50, roll: -10, end: 0.30 }),
  left: stroke({ to: [-0.48, -0.02, 0.88], long: 2.8, wide: 0.72, swing: 46, roll: 8 }),
  air: stroke({ to: [-0.40, 0.15, 0.90], long: 3.5, wide: 0.80, swing: 54 }),
  dive: stroke({ to: [-0.30, 0.02, 0.95], long: 3.4, wide: 0.74, swing: 42 }),
};
/** how fast each row answers, turns per second: the shoulder at once, the hem last and past its goal. This is its weight */
const TEMPER = [2.6, 2.1, 1.75, 1.5, 1.3, 1.14, 1.0, 0.88], DAMP = 0.56, N = ROWS * 9;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), level = Q(), tilt = Q(), rq = Q(), a = V(), b = V();

export class Mantle {
  /** 0 standing .. 1 riding, 0..1 off the ground */ go = 0; kAir = 0; /** middle of what lies on the ground when he stands, from the origin of the cloth */ readonly pool = new THREE.Vector3(-0.9, 0, -0.3);
  private x = new Float64Array(N); private v = new Float64Array(N); private t = new Float64Array(N); private kDive = 0; /** 0..1 at full speed */ kRush = 0; private lag = Q(); private wave = 0; private loose = 0; private P = new Float32Array(N); private free = [0, 0, 0]; private line = new Float64Array((ROWS + 3) * 3);
  constructor(private ctx: Ctx, private cloth: GridCloth) {}

  /** `q` how he is turned, `s` air speed. The sewn rows of the cloth must be in place */
  update(dt: number, snap: boolean, q: THREE.Quaternion, s: number, rig: Rig, floor: { on: boolean; x: number; y: number; z: number; h: number }) {
    const { x, v, t, P, cloth: C } = this, pl = this.ctx.player, time = this.ctx.time, e = (tau: number) => (snap ? 1 : damp(dt, tau));
    const go = (this.go += (smooth(1.5, 17, Math.max(pl.speed, 0.6 * s)) - this.go) * e(0.10)); this.kRush += (Math.max(clamp(pl.surge) * smooth(26, 52, s), 0.85 * smooth(52, 110, s)) - this.kRush) * e(0.16); this.kAir += ((pl.mode === 'air' ? smooth(0.05, 0.30, pl.airTime) * smooth(0.20, 1.1, pl.height) : 0) - this.kAir) * e(0.09); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3);
    /* standing it hangs round his chest, whichever way that faces */
    a.set(0, 0, 1).applyQuaternion(rig.R[BONE.CHEST]); const cy = Math.atan2(a.x, a.z), sn = Math.sin(cy), cs = Math.cos(cy), R = NET.rest; for (let i = 0; i < N; i += 3) { const l = R[i], f = R[i + 2]; t[i] = l * cs + f * sn; t[i + 1] = R[i + 1]; t[i + 2] = -l * sn + f * cs; }
    const mix = (F: number[], k: number) => { if (k > 0.0005) for (let i = 0; i < N; i++) t[i] += (F[i] - t[i]) * k; }; mix(NET.cruise, go); mix(NET.rush, this.kRush);
    const c = clamp(pl.carve * 0.55 + pl.bank * 0.62, -1, 1) * go, vy = pl.mode === 'dive' ? 0 : b.copy(pl.vel).applyQuaternion(rq.copy(q).invert()).y; mix(NET.right, smooth(0.10, 0.80, c) * (1 - 0.35 * this.kRush)); mix(NET.left, smooth(0.10, 0.80, -c) * (1 - 0.35 * this.kRush)); mix(NET.air, this.kAir * (0.35 + 0.65 * go) * (1 - 0.55 * Math.abs(c))); mix(NET.dive, this.kDive);
    /* falling throws it up, climbing presses it down: row by row, as an arc */
    const fall = clamp(-vy * 0.055, -0.30, 0.75) * (0.35 + 0.65 * Math.max(this.kAir, go * 0.6)); for (let r = 0; r < ROWS; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = (r + 1) / ROWS; t[i + 1] += fall * (0.18 + 0.62 * m) * m * (k === 2 ? 0.75 : 1); t[i + 2] += -Math.max(0, fall) * 0.20 * m; }
    /* it breathes: slow at rest, longer strokes on the way */
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = ((r + 1) / ROWS) ** 2, g = 0.022 + 0.085 * go; t[i] += g * m * noise1(time * (0.16 + 0.42 * go) - r * 0.22, 60 + k); t[i + 1] += g * 0.9 * go * m * noise1(time * 0.55 - r * 0.25, 64 + k); t[i + 2] += g * m * noise1(time * (0.14 + 0.36 * go) - r * 0.2, 68 + k); }
    for (let i = 0; i < N; i++) { if (snap) { x[i] = t[i]; v[i] = 0; continue; } const o = TEMPER[(i / 9) | 0] * Math.PI * 2 * (1 + 0.35 * this.kAir), n = Math.max(1, Math.ceil(dt * o * 1.6)), h = dt / n; for (let j = 0; j < n; j++) { v[i] += (o * o * (t[i] - x[i]) - 2 * DAMP * o * v[i]) * h; x[i] += v[i] * h; } }
    /* only the shoulders lean with him. Further down the cloth knows where the ground is, and it follows him late, swinging round in an arc */
    level.copy(q); if (!pl.trick) level.premultiply(tilt.setFromAxisAngle(pl.fwd, -rig.bank * 0.92)); if (snap) this.lag.copy(level); else this.lag.slerp(level, damp(dt, 0.16));
    const S = a.copy(rig.X[BONE.ARM]).applyQuaternion(q); for (let r = 0; r < ROWS; r++) { rq.copy(q).slerp(this.lag, r === 0 ? 0.55 : r === 1 ? 0.82 : 1); for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3; b.set(x[i], x[i + 1], x[i + 2]).applyQuaternion(rq).add(S); /* the wave that travels down the stroke: nothing at the shoulder, most at the thin end */ { const m = (r + 1) / ROWS, A = (0.012 + 0.105 * go + 0.035 * this.kRush) * m * m; b.y += A * Math.sin(this.wave - m * 5.4); b.x += 0.45 * A * Math.cos(this.wave * 0.83 - m * 4.7 + 1); } if (floor.on) { const y = (floor.h - floor.x * b.x - floor.z * b.z) / Math.max(floor.y, 0.3) + 0.10 - 0.06 * (1 - go); if (b.y < y) b.y += (y - b.y) * 0.85; } P[i] = b.x; P[i + 1] = b.y; P[i + 2] = b.z; } } this.pool.set(P[N - 6], 0, P[N - 4]);
    this.loose += ((pl.trick ? 1 : 0) - this.loose) * e(pl.trick ? 0.05 : 0.25); C.hold[0] = 230 - 120 * this.loose; C.hold[1] = 95 - 60 * this.loose; this.wave += dt * Math.PI * 2 * (0.55 + 0.75 * go + 0.55 * this.kRush); this.lay(go);
  }
  /** the drawing as a surface: a parabola through the three edges of each row, smooth curves down through the rows, on from the sewn part without a break */
  private lay(go: number) {
    const { P, cloth: C, free } = this, { nx, ny, K, pin, goal, wide } = C, r0 = (K - 1) * nx * 3, r1 = (K - 2) * nx * 3, nf = ny - K; goal.set(pin); free.fill(0); const flap = 0.006 + 0.050 * go + 0.030 * this.kRush, A = [0, 0, 0, 0];
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1), f = (1 - u) * (1 - 2 * u), m = 4 * u * (1 - u), z = u * (2 * u - 1), i3 = i * 3; let px = pin[r0 + i3], py = pin[r0 + i3 + 1], pz = pin[r0 + i3 + 2]; const L = this.line;
      /* the points this thread passes through: two in the sewn part, the eight rows, one beyond the end. Once per thread, not once per knot */
      for (let r = 0; r < ROWS; r++) for (let e = 0; e < 3; e++) L[(r + 2) * 3 + e] = P[r * 9 + e] * f + P[r * 9 + 3 + e] * m + P[r * 9 + 6 + e] * z;
      for (let e = 0; e < 3; e++) { const p0 = pin[r0 + i3 + e]; L[e] = (p0 * 2 - L[6 + e]) * 0.4 + (p0 + (pin[r1 + i3 + e] - p0) * 2.2) * 0.6; L[3 + e] = p0; L[(ROWS + 2) * 3 + e] = 2 * L[(ROWS + 1) * 3 + e] - L[ROWS * 3 + e]; }
      for (let j = 0; j < nf; j++) {
        const y = ((j + 1) / nf) * ROWS, g = Math.min(ROWS - 1, Math.floor(y)), h = y - g, h2 = h * h, h3 = h2 * h, k = ((K + j) * nx + i) * 3; A[0] = -0.5 * h + h2 - 0.5 * h3; A[1] = 1 - 2.5 * h2 + 1.5 * h3; A[2] = 0.5 * h + 2 * h2 - 1.5 * h3; A[3] = -0.5 * h2 + 0.5 * h3;
        const o = g * 3; for (let e = 0; e < 3; e++) goal[k + e] = A[0] * L[o + e] + A[1] * L[o + 3 + e] + A[2] * L[o + 6 + e] + A[3] * L[o + 9 + e];
        const X = goal[k], Yy = goal[k + 1], Z = goal[k + 2]; if (i === 0 || i === nx >> 1 || i === nx - 1) free[i === 0 ? 0 : i === nx - 1 ? 2 : 1] += Math.hypot(X - px, Yy - py, Z - pz); px = X; py = Yy; pz = Z;
      }
    }
    /* one slow wave runs down it and flips the hem; the quick flutter lives in the last third only */
    for (let j = Math.floor(K + nf * 0.12); j < ny; j++) { const vv = (j - K + 1) / nf, k1 = smooth(0.34, 1, vv) * flap, o = j * nx * 3, l = o + (nx - 1) * 3, u0 = o - nx * 3; b.set(goal[l] - goal[o], goal[l + 1] - goal[o + 1], goal[l + 2] - goal[o + 2]); a.set(goal[o] - goal[u0], goal[o + 1] - goal[u0 + 1], goal[o + 2] - goal[u0 + 2]).cross(b).normalize(); for (let i = 0; i < nx; i++) { const u = i / (nx - 1), e1 = ((1 - u) * (1 - u) * (1 - this.kAir) + u * u * this.kAir) * smooth(0.14, 0.50, vv) * (1 - 0.7 * smooth(0.66, 1, vv)) * go * 0.014, d = k1 * (Math.sin(vv * 6.2 - this.wave + u * 1.4) + 0.42 * smooth(0.6, 1, vv) * Math.sin(vv * 13 - this.wave * 1.9 - u * 3.7)) + /* the free upper edge flutters */ e1 * (Math.sin(vv * 10 - this.wave * 1.35 + 0.7) + 0.45 * Math.sin(vv * 19 - this.wave * 2.05 + u * 4)); goal[o + i * 3] += a.x * d; goal[o + i * 3 + 1] += a.y * d; goal[o + i * 3 + 2] += a.z * d; } }
    for (let j = 0; j < ny; j++) { const o = j * nx * 3; let W = 0; for (let i = 1; i < nx; i++) { const k = o + i * 3; W += Math.hypot(goal[k] - goal[k - 3], goal[k + 1] - goal[k - 2], goal[k + 2] - goal[k - 1]); } wide[j] = W; } C.cut(free);
  }
}
