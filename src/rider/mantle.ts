import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, noise1, smooth } from '../core/math';
import type { GridCloth } from './cloth';
import { BONE, type Rig } from './rig';

/**
 * THE DRAWING OF THE MANTLE. One heavy sheet of black, thrown over the left shoulder: narrow where it leaves him, widest past its middle, torn to threads at its end. At speed it is two and a half times as long as he is tall and streams
 * 25 degrees off his way, on the side away from the player's sight; in the air it rises over him and shows its night; standing it falls to the ground and lies there in a pool.
 * For every state there is one drawn shape: six rows from the shoulder to the hem, in each its front edge, its middle and its back edge, three numbers each, in metres from the joint of his left shoulder.
 * `rest` in the frame of his chest: to his left, up, to his front. All others along his way: to the right, up, backwards. Nothing ever goes to the right of his spine below the waist: arm, hip, leg and board on that side are always free.
 */
export const ROWS = 6;
export const NET: Record<string, number[]> = {
  rest: [0.05, -0.28, 0.19, 0.215, -0.28, 0.01, -0.12, -0.31, -0.19, /**/ 0.005, -0.6, 0.31, 0.285, -0.61, -0.01, -0.11, -0.66, -0.31, /**/ -0.005, -0.93, 0.36, 0.35, -0.95, -0.1, -0.1, -1.01, -0.46, /**/ 0.03, -1.25, 0.35, 0.42, -1.28, -0.26, -0.1, -1.33, -0.66, /**/ 0.17, -1.5, 0.2, 0.56, -1.5, -0.52, -0.02, -1.52, -1.02, /**/ 0.38, -1.57, -0.14, 0.8, -1.57, -0.92, 0.12, -1.57, -1.46],
  cruise: [-0.10, -0.22, 0.02, -0.08, -0.26, 0.26, 0.18, -0.30, 0.24, /**/ -0.45, -0.32, 0.40, -0.26, -0.49, 0.67, 0.04, -0.68, 0.70, /**/ -0.98, -0.32, 0.82, -0.60, -0.67, 1.11, -0.20, -1.00, 1.20, /**/ -1.51, -0.23, 1.30, -1.04, -0.71, 1.61, -0.58, -1.14, 1.78, /**/ -1.86, -0.11, 1.85, -1.44, -0.61, 2.15, -1.04, -1.06, 2.36, /**/ -2.00, -0.02, 2.49, -1.75, -0.42, 2.70, -1.50, -0.80, 2.86],
  rush: [-0.18, -0.06, 0.16, -0.07, 0.00, 0.32, 0.22, -0.08, 0.30, /**/ -0.53, -0.06, 0.55, -0.26, -0.14, 0.76, 0.08, -0.34, 0.80, /**/ -1.03, -0.03, 1.05, -0.60, -0.30, 1.29, -0.16, -0.60, 1.38, /**/ -1.50, 0.01, 1.62, -1.00, -0.36, 1.87, -0.52, -0.72, 2.02, /**/ -1.81, 0.11, 2.21, -1.37, -0.29, 2.45, -0.94, -0.68, 2.62, /**/ -1.95, 0.21, 2.80, -1.67, -0.11, 2.96, -1.40, -0.42, 3.08],
  right: [-0.24, 0.18, 0.04, -0.14, 0.10, 0.24, 0.10, -0.10, 0.26, /**/ -0.75, 0.66, 0.26, -0.54, 0.33, 0.49, -0.24, -0.08, 0.58, /**/ -1.41, 1.16, 0.52, -1.12, 0.62, 0.78, -0.80, 0.10, 0.94, /**/ -2.06, 1.43, 0.81, -1.76, 0.80, 1.12, -1.46, 0.22, 1.34, /**/ -2.59, 1.34, 1.16, -2.34, 0.82, 1.47, -2.10, 0.32, 1.72, /**/ -2.92, 1.01, 1.60, -2.77, 0.68, 1.87, -2.62, 0.36, 2.08],
  left: [-0.16, 0.04, 0.14, -0.03, 0.08, 0.30, 0.20, -0.02, 0.28, /**/ -0.49, 0.18, 0.48, -0.24, 0.09, 0.72, 0.08, -0.14, 0.76, /**/ -0.98, 0.33, 0.92, -0.59, 0.07, 1.18, -0.18, -0.26, 1.30, /**/ -1.42, 0.38, 1.42, -0.98, 0.01, 1.72, -0.54, -0.38, 1.90, /**/ -1.69, 0.25, 2.00, -1.30, -0.09, 2.27, -0.92, -0.44, 2.46, /**/ -1.75, 0.08, 2.60, -1.52, -0.17, 2.78, -1.28, -0.42, 2.90],
  air: [-0.16, -0.20, 0.16, -0.08, -0.04, 0.30, 0.10, 0.02, 0.22, /**/ -0.47, -0.17, 0.52, -0.33, 0.11, 0.69, -0.11, 0.36, 0.62, /**/ -0.86, -0.07, 0.97, -0.61, 0.39, 1.10, -0.32, 0.85, 1.07, /**/ -1.21, 0.10, 1.48, -0.89, 0.67, 1.61, -0.55, 1.24, 1.64, /**/ -1.42, 0.28, 2.10, -1.14, 0.82, 2.24, -0.84, 1.36, 2.30, /**/ -1.50, 0.45, 2.82, -1.33, 0.81, 2.94, -1.15, 1.17, 3.00],
  dive: [-0.18, 0.00, 0.20, -0.06, 0.04, 0.34, 0.22, -0.02, 0.34, /**/ -0.49, 0.07, 0.60, -0.24, 0.05, 0.82, 0.08, -0.10, 0.88, /**/ -0.86, 0.13, 1.16, -0.49, 0.01, 1.41, -0.10, -0.20, 1.54, /**/ -1.16, 0.15, 1.80, -0.73, -0.04, 2.09, -0.30, -0.28, 2.28, /**/ -1.33, 0.12, 2.52, -0.94, -0.09, 2.84, -0.56, -0.32, 3.06, /**/ -1.33, 0.02, 3.38, -1.10, -0.13, 3.63, -0.86, -0.28, 3.80],
};
/** how fast each row answers, turns per second: the shoulder at once, the hem last and past its goal. This is its weight */
/** standing: what share of the way to the ground each row hangs; the last two lie on it */
const FALL = [0.19, 0.42, 0.65, 0.87, 1, 1];
const TEMPER = [2.6, 1.9, 1.45, 1.14, 0.92, 0.76], DAMP = 0.56, N = ROWS * 9;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), level = Q(), tilt = Q(), rq = Q(), a = V(), b = V(), Y = new THREE.Vector3(0, 1, 0);

export class Mantle {
  /** 0 standing .. 1 riding, 0..1 off the ground */ go = 0; kAir = 0; /** middle of what lies on the ground when he stands, from the origin of the cloth */ readonly pool = new THREE.Vector3(-0.9, 0, -0.3);
  private x = new Float64Array(N); private v = new Float64Array(N); private t = new Float64Array(N); private w = new Float64Array(N); private kDive = 0; private kRush = 0; private lag = Q(); private yaw = 0; private wave = 0; private loose = 0; private P = new Float32Array(N); private free = [0, 0, 0];
  constructor(private ctx: Ctx, private cloth: GridCloth) {}

  /** `q` how he is turned, `s` air speed. The sewn rows of the cloth must be in place */
  update(dt: number, snap: boolean, q: THREE.Quaternion, s: number, rig: Rig, floor: { on: boolean; x: number; y: number; z: number; h: number }) {
    const { x, v, t, w, P, cloth: C } = this, pl = this.ctx.player, time = this.ctx.time, e = (tau: number) => (snap ? 1 : damp(dt, tau));
    const go = (this.go += (smooth(1.5, 17, Math.max(pl.speed, 0.6 * s)) - this.go) * e(0.10)); this.kRush += (Math.max(clamp(pl.surge) * smooth(26, 52, s), 0.85 * smooth(52, 110, s)) - this.kRush) * e(0.16); this.kAir += ((pl.mode === 'air' ? smooth(0.05, 0.30, pl.airTime) * smooth(0.20, 1.1, pl.height) : 0) - this.kAir) * e(0.09); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3);
    /* standing it hangs round his chest, whichever way that faces */
    a.set(0, 0, 1).applyQuaternion(rig.R[BONE.CHEST]); const cy = Math.atan2(a.x, a.z), sn = Math.sin(cy), cs = Math.cos(cy), R = NET.rest; for (let i = 0; i < N; i += 3) { const l = R[i], f = R[i + 2]; t[i] = l * cs + f * sn; t[i + 1] = R[i + 1]; t[i + 2] = -l * sn + f * cs; }
    const mix = (F: number[], k: number) => { if (k > 0.0005) for (let i = 0; i < N; i++) t[i] += (F[i] - t[i]) * k; }; mix(NET.cruise, go); mix(NET.rush, this.kRush);
    const c = clamp(pl.carve * 0.55 + pl.bank * 0.62, -1, 1) * go, vy = pl.mode === 'dive' ? 0 : b.copy(pl.vel).applyQuaternion(rq.copy(q).invert()).y; mix(NET.right, smooth(0.10, 0.80, c) * (1 - 0.35 * this.kRush)); mix(NET.left, smooth(0.10, 0.80, -c) * (1 - 0.35 * this.kRush)); mix(NET.air, this.kAir * (0.35 + 0.65 * go) * (1 - 0.55 * Math.abs(c))); mix(NET.dive, this.kDive);
    /* falling throws it up, climbing presses it down: row by row, as an arc */
    const fall = clamp(-vy * 0.055, -0.30, 0.75) * (0.35 + 0.65 * Math.max(this.kAir, go * 0.6)); for (let r = 0; r < ROWS; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = (r + 1) / ROWS; t[i + 1] += fall * (0.18 + 0.62 * m) * m * (k === 2 ? 0.75 : 1); t[i + 2] += -Math.max(0, fall) * 0.20 * m; }
    /* it breathes: slow at rest, longer strokes on the way */
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = ((r + 1) / ROWS) ** 2, g = 0.022 + 0.085 * go; t[i] += g * m * noise1(time * (0.16 + 0.42 * go) - r * 0.22, 60 + k); t[i + 1] += g * 0.9 * go * m * noise1(time * 0.55 - r * 0.25, 64 + k); t[i + 2] += g * m * noise1(time * (0.14 + 0.36 * go) - r * 0.2, 68 + k); }
    for (let i = 0; i < N; i++) { if (snap) { x[i] = t[i]; v[i] = 0; continue; } const o = TEMPER[(i / 9) | 0] * Math.PI * 2 * (1 + 0.35 * this.kAir), n = Math.max(1, Math.ceil(dt * o * 1.6)), h = dt / n; for (let j = 0; j < n; j++) { v[i] += (o * o * (t[i] - x[i]) - 2 * DAMP * o * v[i]) * h; x[i] += v[i] * h; } } void w;
    /* only the shoulders lean with him. Further down the cloth knows where the ground is, and it follows him late, swinging round in an arc */
    level.copy(q); if (!pl.trick) level.premultiply(tilt.setFromAxisAngle(pl.fwd, -rig.bank * 0.92)); if (snap) this.lag.copy(level); else this.lag.slerp(level, damp(dt, 0.16)); void this.yaw; void Y;
    const S = a.copy(rig.X[BONE.ARM]).applyQuaternion(q); for (let r = 0; r < ROWS; r++) { rq.copy(q).slerp(this.lag, r === 0 ? 0.55 : r === 1 ? 0.82 : 1); for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3; b.set(x[i], x[i + 1], x[i + 2]).applyQuaternion(rq).add(S); /* standing it falls as far as the ground really is, and lies down on it */ if (floor.on && go < 0.98) { const y = (floor.h - floor.x * b.x - floor.z * b.z) / Math.max(floor.y, 0.3) + 0.012 * r, k = (1 - go) * (1 - go); b.y += (S.y + (Math.max(y, S.y - 2.4) - S.y) * FALL[r] - b.y) * k; } P[i] = b.x; P[i + 1] = b.y; P[i + 2] = b.z; } } this.pool.set((P[39] + P[48]) * 0.5, 0, (P[41] + P[50]) * 0.5);
    this.loose += ((pl.trick ? 1 : 0) - this.loose) * e(pl.trick ? 0.05 : 0.25); C.hold[0] = 230 - 120 * this.loose; C.hold[1] = 95 - 60 * this.loose; this.wave += dt * Math.PI * 2 * (0.55 + 0.75 * go + 0.55 * this.kRush); this.lay(go);
  }
  /** the drawing as a surface: a parabola through the three edges of each row, smooth curves down through the rows, on from the sewn part without a break */
  private lay(go: number) {
    const { P, cloth: C, free } = this, { nx, ny, K, pin, goal, wide } = C, r0 = (K - 1) * nx * 3, r1 = (K - 2) * nx * 3, nf = ny - K; goal.set(pin); free.fill(0); const flap = 0.008 + 0.085 * go + 0.055 * this.kRush + 0.030 * this.kAir, A = [0, 0, 0, 0], B = [0, 0, 0, 0];
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1), f = (1 - u) * (1 - 2 * u), m = 4 * u * (1 - u), z = u * (2 * u - 1), i3 = i * 3; let px = pin[r0 + i3], py = pin[r0 + i3 + 1], pz = pin[r0 + i3 + 2]; const at = (r: number, e: number) => P[r * 9 + e] * f + P[r * 9 + 3 + e] * m + P[r * 9 + 6 + e] * z;
      for (let j = 0; j < nf; j++) {
        const y = ((j + 1) / nf) * ROWS, g = Math.min(ROWS - 1, Math.floor(y)), h = y - g, h2 = h * h, h3 = h2 * h, k = ((K + j) * nx + i) * 3; A[0] = -0.5 * h + h2 - 0.5 * h3; A[1] = 1 - 2.5 * h2 + 1.5 * h3; A[2] = 0.5 * h + 2 * h2 - 1.5 * h3; A[3] = -0.5 * h2 + 0.5 * h3;
        for (let e = 0; e < 3; e++) { const p0 = pin[r0 + i3 + e], q0 = p0 * 2 - at(0, e), back = p0 + (pin[r1 + i3 + e] - p0) * 2.2; const row = (r: number) => (r < -1 ? q0 * 0.4 + back * 0.6 : r < 0 ? p0 : r > ROWS - 1 ? 2 * at(ROWS - 1, e) - at(ROWS - 2, e) : at(r, e)); goal[k + e] = A[0] * row(g - 2) + A[1] * row(g - 1) + A[2] * row(g) + A[3] * row(g + 1); }
        void B; const X = goal[k], Yy = goal[k + 1], Z = goal[k + 2]; if (i === 0 || i === nx >> 1 || i === nx - 1) free[i === 0 ? 0 : i === nx - 1 ? 2 : 1] += Math.hypot(X - px, Yy - py, Z - pz); px = X; py = Yy; pz = Z;
      }
    }
    /* one slow wave runs down it and flips the hem; the quick flutter lives in the last third only */
    for (let j = Math.floor(K + nf * 0.12); j < ny; j++) { const vv = (j - K + 1) / nf, k1 = smooth(0.34, 1, vv) * flap, o = j * nx * 3, l = o + (nx - 1) * 3, u0 = o - nx * 3; b.set(goal[l] - goal[o], goal[l + 1] - goal[o + 1], goal[l + 2] - goal[o + 2]); a.set(goal[o] - goal[u0], goal[o + 1] - goal[u0 + 1], goal[o + 2] - goal[u0 + 2]).cross(b).normalize(); for (let i = 0; i < nx; i++) { const u = i / (nx - 1), e1 = ((1 - u) * (1 - u) * (1 - this.kAir) + u * u * this.kAir) * smooth(0.14, 0.50, vv) * go * (0.105 + 0.045 * this.kRush), d = k1 * (Math.sin(vv * 6.2 - this.wave + u * 1.4) + 0.42 * smooth(0.6, 1, vv) * Math.sin(vv * 13 - this.wave * 1.9 - u * 3.7)) + /* the free upper edge flutters */ e1 * (Math.sin(vv * 14.5 - this.wave * 1.35 + 0.7) + 0.55 * Math.sin(vv * 25 - this.wave * 2.05 + u * 4)); goal[o + i * 3] += a.x * d; goal[o + i * 3 + 1] += a.y * d; goal[o + i * 3 + 2] += a.z * d; } }
    for (let j = 0; j < ny; j++) { const o = j * nx * 3; let W = 0; for (let i = 1; i < nx; i++) { const k = o + i * 3; W += Math.hypot(goal[k] - goal[k - 3], goal[k + 1] - goal[k - 2], goal[k + 2] - goal[k - 1]); } wide[j] = W; } C.cut(free);
  }
}
