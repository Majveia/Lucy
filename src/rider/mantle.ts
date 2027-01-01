import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, noise1, smooth } from '../core/math';
import type { GridCloth } from './cloth';
import { BONE, type Rig } from './rig';

/**
 * THE DRAWING OF THE MANTLE. One blanket, thrown over the left shoulder. For everything he can do there is one drawn shape: four rows (a quarter, half, three quarters of the way down, the hem), in each its front edge, its
 * middle and its back edge, three numbers each, in metres from the joint of his left shoulder. `rest` in the frame of his chest: to his left, up, to his front. All others along his way: to the right, up, backwards.
 * The back edge carries the broad gold hem the player sees: from the hood over the right shoulder blade, across his back to the left hip and out to the tail of the board. It draws the S in every state.
 * Nothing ever goes to the right of his spine below the waist: arm, hip, leg and board on that side are always free.
 */
export const NET: Record<string, number[]> = {
  rest: [0.07, -0.27, 0.17, 0.215, -0.27, 0.01, -0.12, -0.30, -0.18, /**/ 0.10, -0.56, 0.21, 0.275, -0.57, 0.00, -0.07, -0.62, -0.24, /**/ 0.11, -0.83, 0.23, 0.315, -0.86, -0.02, -0.04, -0.92, -0.29, /**/ 0.12, -1.06, 0.25, 0.35, -1.13, -0.04, -0.02, -1.20, -0.34],
  cruise: [-0.10, -0.24, 0.00, -0.08, -0.27, 0.22, 0.20, -0.30, 0.22, /**/ -0.32, -0.44, 0.14, -0.22, -0.54, 0.42, 0.04, -0.62, 0.44, /**/ -0.66, -0.54, 0.42, -0.52, -0.72, 0.74, -0.26, -0.88, 0.80, /**/ -1.00, -0.50, 0.84, -0.72, -0.80, 1.18, -0.24, -1.06, 1.28],
  rush: [-0.18, -0.06, 0.16, -0.06, 0.00, 0.30, 0.26, -0.06, 0.30, /**/ -0.48, -0.14, 0.54, -0.26, -0.10, 0.70, 0.14, -0.22, 0.76, /**/ -0.78, -0.22, 1.02, -0.50, -0.26, 1.18, -0.08, -0.44, 1.26, /**/ -1.02, -0.34, 1.46, -0.64, -0.46, 1.68, -0.12, -0.72, 1.80],
  right: [-0.24, 0.26, 0.04, -0.13, 0.13, 0.20, 0.11, -0.12, 0.26, /**/ -0.72, 0.74, 0.05, -0.56, 0.40, 0.24, -0.27, 0.00, 0.34, /**/ -1.38, 0.84, 0.07, -1.18, 0.48, 0.26, -0.88, 0.07, 0.34, /**/ -1.96, 0.38, 0.14, -1.90, 0.26, 0.20, -1.76, 0.12, 0.24],
  left: [-0.14, 0.10, 0.12, -0.02, 0.12, 0.28, 0.20, 0.00, 0.26, /**/ -0.42, 0.26, 0.40, -0.22, 0.20, 0.58, 0.12, -0.06, 0.62, /**/ -0.78, 0.28, 0.74, -0.54, 0.14, 0.94, -0.14, -0.16, 1.04, /**/ -1.10, 0.06, 1.06, -0.92, -0.10, 1.24, -0.60, -0.34, 1.36],
  air: [-0.14, -0.22, 0.18, -0.08, -0.10, 0.30, 0.10, -0.06, 0.28, /**/ -0.42, -0.24, 0.48, -0.34, 0.00, 0.68, -0.20, 0.20, 0.62, /**/ -0.86, -0.06, 0.80, -0.72, 0.28, 1.02, -0.52, 0.64, 0.92, /**/ -1.26, 0.42, 1.08, -1.16, 0.66, 1.22, -1.02, 0.92, 1.16],
  dive: [-0.18, 0.02, 0.18, -0.06, 0.04, 0.32, 0.22, -0.02, 0.32, /**/ -0.46, 0.04, 0.56, -0.26, 0.08, 0.72, 0.10, -0.06, 0.76, /**/ -0.70, 0.08, 1.02, -0.48, 0.08, 1.20, -0.10, -0.14, 1.26, /**/ -0.92, 0.04, 1.50, -0.68, 0.02, 1.70, -0.30, -0.22, 1.78],
};
/** how fast each of the four rows answers, turns per second: the shoulders at once, the hem last. This is its weight */
const TEMPER = [2.6, 1.75, 1.25, 0.95], DAMP = 0.62, N = 36;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), level = Q(), tilt = Q(), rq = Q(), a = V(), b = V(), Y = new THREE.Vector3(0, 1, 0);

export class Mantle {
  /** 0 standing .. 1 riding, 0..1 off the ground */ go = 0; kAir = 0;
  private x = new Float64Array(N); private v = new Float64Array(N); private t = new Float64Array(N); private w = new Float64Array(N); private kDive = 0; private kRush = 0; private lag = Q(); private yaw = 0; private wave = 0; private loose = 0; private P = new Float32Array(N); private free = [0, 0, 0];
  constructor(private ctx: Ctx, private cloth: GridCloth) {}

  /** `q` how he is turned, `s` air speed. The sewn rows of the cloth must be in place */
  update(dt: number, snap: boolean, q: THREE.Quaternion, s: number, rig: Rig) {
    const { x, v, t, w, P, cloth: C } = this, pl = this.ctx.player, time = this.ctx.time, e = (tau: number) => (snap ? 1 : damp(dt, tau));
    const go = (this.go += (smooth(1.5, 17, Math.max(pl.speed, 0.6 * s)) - this.go) * e(0.10)); this.kRush += (Math.max(clamp(pl.surge) * smooth(26, 52, s), 0.85 * smooth(52, 110, s)) - this.kRush) * e(0.16); this.kAir += ((pl.mode === 'air' ? smooth(0.05, 0.30, pl.airTime) * smooth(0.20, 1.1, pl.height) : 0) - this.kAir) * e(0.09); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3);
    /* standing it hangs round his chest, whichever way that faces */
    a.set(0, 0, 1).applyQuaternion(rig.R[BONE.CHEST]); const cy = Math.atan2(a.x, a.z), sn = Math.sin(cy), cs = Math.cos(cy), R = NET.rest; for (let i = 0; i < N; i += 3) { const l = R[i], f = R[i + 2]; t[i] = l * cs + f * sn; t[i + 1] = R[i + 1]; t[i + 2] = -l * sn + f * cs; }
    const mix = (F: number[], k: number) => { if (k > 0.0005) for (let i = 0; i < N; i++) t[i] += (F[i] - t[i]) * k; }; mix(NET.cruise, go); mix(NET.rush, this.kRush);
    const c = clamp(pl.carve * 0.55 + pl.bank * 0.62, -1, 1) * go, vy = pl.mode === 'dive' ? 0 : b.copy(pl.vel).applyQuaternion(rq.copy(q).invert()).y; mix(NET.right, smooth(0.10, 0.80, c) * (1 - 0.35 * this.kRush)); mix(NET.left, smooth(0.10, 0.80, -c) * (1 - 0.35 * this.kRush)); mix(NET.air, this.kAir * (0.35 + 0.65 * go) * (1 - 0.55 * Math.abs(c))); mix(NET.dive, this.kDive);
    /* falling throws it up, climbing presses it down: row by row, as an arc */
    const fall = clamp(-vy * 0.055, -0.30, 0.75) * (0.35 + 0.65 * Math.max(this.kAir, go * 0.6)); for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = (r + 1) / 4; t[i + 1] += fall * (0.18 + 0.62 * m) * m * (k === 2 ? 0.75 : 1); t[i + 2] += -Math.max(0, fall) * 0.20 * m; }
    /* it breathes: slow at rest, longer strokes on the way */
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3, m = ((r + 1) / 4) ** 2, g = 0.030 + 0.045 * go; t[i] += g * m * noise1(time * (0.16 + 0.42 * go) - r * 0.22, 60 + k); t[i + 1] += g * 0.9 * go * m * noise1(time * 0.55 - r * 0.25, 64 + k); t[i + 2] += g * m * noise1(time * (0.14 + 0.36 * go) - r * 0.2, 68 + k); }
    for (let i = 0; i < N; i++) { if (snap) { x[i] = t[i]; v[i] = 0; continue; } const o = TEMPER[(i / 9) | 0] * Math.PI * 2 * (1 + 0.35 * this.kAir), n = Math.max(1, Math.ceil(dt * o * 1.6)), h = dt / n; for (let j = 0; j < n; j++) { v[i] += (o * o * (t[i] - x[i]) - 2 * DAMP * o * v[i]) * h; x[i] += v[i] * h; } } void w;
    /* only the shoulders lean with him. Further down the cloth knows where the ground is, and it follows him late, swinging round in an arc */
    level.copy(q); if (!pl.trick) level.premultiply(tilt.setFromAxisAngle(pl.fwd, -rig.bank * 0.92)); if (snap) this.lag.copy(level); else this.lag.slerp(level, damp(dt, 0.16)); void this.yaw; void Y;
    const S = a.copy(rig.X[BONE.ARM]).applyQuaternion(q); for (let r = 0; r < 4; r++) { rq.copy(q).slerp(this.lag, r === 0 ? 0.55 : r === 1 ? 0.85 : 1); for (let k = 0; k < 3; k++) { const i = r * 9 + k * 3; b.set(x[i], x[i + 1], x[i + 2]).applyQuaternion(rq).add(S); P[i] = b.x; P[i + 1] = b.y; P[i + 2] = b.z; } }
    this.loose += ((pl.trick ? 1 : 0) - this.loose) * e(pl.trick ? 0.05 : 0.25); C.hold[0] = 230 - 120 * this.loose; C.hold[1] = 95 - 60 * this.loose; this.wave += dt * Math.PI * 2 * (0.55 + 0.75 * go + 0.55 * this.kRush); this.lay(go);
  }
  /** the drawing as a surface: a parabola through the three edges of each row, smooth curves down through the rows, on from the sewn part without a break */
  private lay(go: number) {
    const { P, cloth: C, free } = this, { nx, ny, K, pin, goal, wide } = C, r0 = (K - 1) * nx * 3, r1 = (K - 2) * nx * 3, nf = ny - K; goal.set(pin); free.fill(0); const flap = (0.010 + 0.040 * go + 0.030 * this.kRush + 0.020 * this.kAir), A = [0, 0, 0, 0], B = [0, 0, 0, 0];
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1), f = (1 - u) * (1 - 2 * u), m = 4 * u * (1 - u), z = u * (2 * u - 1), i3 = i * 3; let px = pin[r0 + i3], py = pin[r0 + i3 + 1], pz = pin[r0 + i3 + 2]; const at = (r: number, e: number) => P[r * 9 + e] * f + P[r * 9 + 3 + e] * m + P[r * 9 + 6 + e] * z;
      for (let j = 0; j < nf; j++) {
        const y = ((j + 1) / nf) * 4, g = Math.min(3, Math.floor(y)), h = y - g, h2 = h * h, h3 = h2 * h, k = ((K + j) * nx + i) * 3; A[0] = -0.5 * h + h2 - 0.5 * h3; A[1] = 1 - 2.5 * h2 + 1.5 * h3; A[2] = 0.5 * h + 2 * h2 - 1.5 * h3; A[3] = -0.5 * h2 + 0.5 * h3;
        for (let e = 0; e < 3; e++) { const p0 = pin[r0 + i3 + e], q0 = p0 * 2 - at(0, e), back = p0 + (pin[r1 + i3 + e] - p0) * 2.2; const row = (r: number) => (r < -1 ? q0 * 0.4 + back * 0.6 : r < 0 ? p0 : r > 3 ? 2 * at(3, e) - at(2, e) : at(r, e)); goal[k + e] = A[0] * row(g - 2) + A[1] * row(g - 1) + A[2] * row(g) + A[3] * row(g + 1); }
        void B; const X = goal[k], Yy = goal[k + 1], Z = goal[k + 2]; if (i === 0 || i === nx >> 1 || i === nx - 1) free[i === 0 ? 0 : i === nx - 1 ? 2 : 1] += Math.hypot(X - px, Yy - py, Z - pz); px = X; py = Yy; pz = Z;
      }
    }
    /* flutter lives in the last third only */
    for (let j = Math.floor(K + nf * 0.62); j < ny; j++) { const vv = (j - K + 1) / nf, k1 = smooth(0.64, 1, vv) * flap, o = j * nx * 3, l = o + (nx - 1) * 3, u0 = o - nx * 3; b.set(goal[l] - goal[o], goal[l + 1] - goal[o + 1], goal[l + 2] - goal[o + 2]); a.set(goal[o] - goal[u0], goal[o + 1] - goal[u0 + 1], goal[o + 2] - goal[u0 + 2]).cross(b).normalize(); for (let i = 0; i < nx; i++) { const u = i / (nx - 1), d = k1 * (Math.sin(vv * 7.5 - this.wave + u * 1.9) + 0.45 * Math.sin(vv * 11 - this.wave * 1.61 - u * 3.7)); goal[o + i * 3] += a.x * d; goal[o + i * 3 + 1] += a.y * d; goal[o + i * 3 + 2] += a.z * d; } }
    for (let j = 0; j < ny; j++) { const o = j * nx * 3; let W = 0; for (let i = 1; i < nx; i++) { const k = o + i * 3; W += Math.hypot(goal[k] - goal[k - 3], goal[k + 1] - goal[k - 2], goal[k + 2] - goal[k - 1]); } wide[j] = W; } C.cut(free);
  }
}
