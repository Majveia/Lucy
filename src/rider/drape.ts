import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, smooth } from '../core/math';

/**
 * The composition of the mantle. It is one garment with two wings, sewn to each other from the yoke to the middle of the back, and every thread of a wing hangs from its own stitch on his shoulders.
 * A drawing says where the two border threads of a wing run, the one along the slit and the outer one, as directions (outward, up, back) at the yoke, a third, two thirds down and at the hem; all threads between
 * them follow. Threads keep their length, so whatever is drawn is cloth: where the borders run apart it opens, where they run together it falls into folds.
 * `l` length m, `c` how far the outer border rolls over at the hem (radians: there the lining shows), `b` billow m, `w` height of the wave m.
 */
interface Drawing { i: number[]; o: number[]; l: number; c: number; b: number; w: number }
export const FORM: Record<string, Drawing> = {
  /* a vestment: straight down to the calves */
  rest: { i: [0.00, -1, 0.26, 0.00, -1, 0.10, 0.02, -1, 0.04, 0.05, -1, 0.02], o: [1.00, -0.80, -0.30, 0.52, -1, -0.24, 0.22, -1, -0.08, 0.12, -1, 0.0], l: 1.26, c: 0.7, b: 0.03, w: 0.012 },
  /* two broad tails, down his back and out behind him to both sides */
  cruise: { i: [0.03, -0.86, 0.52, 0.16, -0.60, 0.78, 0.27, -0.40, 0.87, 0.22, -0.30, 0.92], o: [0.44, -0.74, 0.46, 0.48, -0.50, 0.72, 0.38, -0.35, 0.85, 0.20, -0.26, 0.94], l: 2.10, c: 2.2, b: 0.10, w: 0.06 },
  /* the same two, side by side, flat in the wind: an arrow with him at its point */
  rush: { i: [0.00, -0.52, 0.85, 0.12, -0.28, 0.95, 0.19, -0.17, 0.97, 0.15, -0.11, 0.98], o: [0.32, -0.40, 0.86, 0.36, -0.22, 0.91, 0.28, -0.15, 0.95, 0.12, -0.10, 0.98], l: 2.75, c: 1.4, b: 0.10, w: 0.10 },
  /* wings */
  air: { i: [0.08, -0.80, 0.60, 0.20, -0.55, 0.80, 0.30, -0.30, 0.90, 0.34, -0.12, 0.93], o: [0.86, 0.34, 0.40, 0.76, 0.30, 0.58, 0.60, 0.12, 0.79, 0.44, -0.10, 0.90], l: 1.95, c: 0.3, b: 0.12, w: 0.06 },
  dive: { i: [0.05, -0.30, 0.95, 0.18, -0.14, 0.97, 0.24, -0.05, 0.97, 0.22, 0.0, 0.97], o: [0.80, 0.05, 0.60, 0.72, 0.02, 0.70, 0.56, -0.04, 0.83, 0.40, -0.05, 0.91], l: 2.3, c: 0.3, b: 0.15, w: 0.15 },
  /* a turn throws both to the outside, edge to edge as if there were no slit, over and down again: one crescent with him in its hollow. First the wing on the outside of the turn, then the inner one */
  out: { i: [0.58, 0.10, 0.66, 0.55, -0.02, 0.80, 0.02, -0.42, 0.90, -0.38, -0.60, 0.60], o: [0.70, 0.66, 0.34, 0.75, 0.25, 0.62, 0.10, -0.52, 0.84, -0.50, -0.85, 0.25], l: 2.40, c: 1.6, b: 0.04, w: 0.04 },
  in: { i: [-0.58, 0.10, 0.66, -0.55, -0.02, 0.80, -0.02, -0.42, 0.90, 0.38, -0.60, 0.60], o: [-0.35, -0.55, 0.75, -0.25, -0.38, 0.89, 0.05, -0.28, 0.96, 0.25, -0.35, 0.90], l: 2.40, c: 0.2, b: 0.04, w: 0.04 },
};
/** each wing: 24 numbers of direction, then length, roll, billow, wave */
const NF = 28; /** share of the length over which the two are one */ export const SPLIT = 0.30;
/** the yoke answers first, the hem last: springs in Hz by station, and they are allowed to swing past */
const TEMPER = [2.3, 1.7, 1.2, 0.9], ZETA = [0.85, 0.72, 0.62, 0.58];
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), inv = Q(), level = Q(), tilt = Q(), qr = Q(), a = V(), Y = new THREE.Vector3(0, 1, 0);

export class Drape {
  /** where every particle of the cloth is meant to be, in the cloth frame */ readonly aim: Float32Array; /** pull towards it, 1/s^2 */ k = 0;
  /** metres from the yoke to the longest point of the hem */ len = 1.24; /** 0 standing .. 1 riding */ go = 0; /** 0..1 off the ground */ kAir = 0; kRush = 0; /** the ground in the cloth frame: a point, up, how far above it the hem stays; on = 0 nothing there */ readonly ground = { p: V(), n: V().set(0, 1, 0), lift: 0.08, on: 0 };
  private x = [new Float64Array(NF), new Float64Array(NF)]; private v = [new Float64Array(NF), new Float64Array(NF)]; private t = [new Float64Array(NF), new Float64Array(NF)]; private f: Record<string, Float64Array> = {}; private kDive = 0; private hold = 1; private wave = 0; private lag = Q(); private w4: Float32Array; private row: Float32Array;
  constructor(private ctx: Ctx, readonly m: number, readonly ny: number) {
    this.aim = new Float32Array(2 * m * ny * 3); for (const k in FORM) this.f[k] = new Float64Array(NF); this.redraw(); this.row = new Float32Array(2 * m * 3);
    /* weights of the four stations for every row: a curve through them without corners */ this.w4 = new Float32Array(ny * 4); for (let j = 0; j < ny; j++) { const u = (j / (ny - 1)) * 3, k = Math.min(2, Math.floor(u)), t = u - k, h = [((-t + 2) * t - 1) * t * 0.5, ((3 * t - 5) * t * t + 2) * 0.5, ((-3 * t + 4) * t + 1) * t * 0.5, ((t - 1) * t * t) * 0.5]; for (let e = 0; e < 4; e++) this.w4[j * 4 + Math.min(3, Math.max(0, k - 1 + e))] += h[e]; }
  }
  /** reads FORM again (benches change it) */
  redraw() { for (const k in FORM) { const F = FORM[k], o = this.f[k]; for (let i = 0; i < 12; i++) { o[i] = F.i[i]; o[12 + i] = F.o[i]; } o[24] = F.l; o[25] = F.c; o[26] = F.b; o[27] = F.w; } }

  /** `s` air speed, `q` his orientation, `pin` the stitches in the cloth frame, from his left shoulder over the back to the right; the two of the spine are one place */
  update(dt: number, snap: boolean, s: number, q: THREE.Quaternion, pin: Float32Array) {
    const pl = this.ctx.player, { f, m, ny, aim, w4, row } = this, t = this.ctx.time, nx = 2 * m; const e = (tau: number) => (snap ? 1 : damp(dt, tau));
    const go = (this.go = smooth(1.5, 17, Math.max(pl.speed, 0.55 * s))), rush = clamp(Math.max(pl.surge * smooth(28, 55, s), smooth(58, 130, s) * 0.8)); this.kRush += (rush - this.kRush) * e(0.18);
    this.kAir += ((pl.mode === 'air' ? smooth(0.02, 0.26, pl.airTime) : 0) - this.kAir) * e(0.10); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3); this.hold += ((pl.trick ? 0.35 : 1) - this.hold) * e(pl.trick ? 0.05 : 0.25);
    /* falling lifts it, climbing presses it down like a beat of wings */
    a.copy(pl.vel).applyQuaternion(inv.copy(q).invert()); const vy = clamp(-a.y * 0.05, -0.42, 0.55) * (0.15 + 0.85 * this.kAir), c = clamp(pl.carve * 0.6 + pl.bank * 0.5, -1, 1), ca = smooth(0.10, 0.85, Math.abs(c)) * go;
    for (let w = 0; w < 2; w++) {
      const T = this.t[w], X = this.x[w], U = this.v[w], mix = (F: Float64Array, k: number) => { if (k > 0.0005) for (let i = 0; i < NF; i++) T[i] += (F[i] - T[i]) * k; };
      T.set(f.rest); mix(f.cruise, go); mix(f.rush, this.kRush); /* a right turn throws it to the left */ mix(w === (c > 0 ? 0 : 1) ? f.out : f.in, ca * (1 - 0.45 * this.kRush)); mix(f.air, this.kAir * (0.30 + 0.70 * go) * (1 - 0.40 * this.kRush)); mix(f.dive, this.kDive * (0.45 + 0.55 * go));
      const lift = go * (1 - 0.6 * this.kDive); for (let k = 0; k < 4; k++) { const g = [0.25, 0.65, 0.85, 0.60][k] * vy * lift, o = 0.05 * k * go, z = w ? 0 : 1.7; T[k * 3 + 1] += g * 0.8 + o * 0.35 * Math.sin(t * 0.83 + k * 0.9 + z); T[12 + k * 3 + 1] += g * (1 - 0.35 * this.kAir) + o * 0.5 * Math.sin(t * 0.71 + k + z * 1.6); T[k * 3] += o * 0.30 * Math.sin(t * 0.57 + k * 0.7 + z); T[12 + k * 3] += o * 0.35 * Math.sin(t * 0.63 + k * 0.8 + z * 0.8); }
      for (let i = 0; i < NF; i++) { if (snap) { X[i] = T[i]; U[i] = 0; continue; } const st = i < 24 ? Math.floor((i % 12) / 3) : 2, om = (i === 24 ? 0.75 : TEMPER[st]) * Math.PI * 2, z = i >= 24 ? 1.1 : ZETA[st], n = Math.max(1, Math.ceil(dt * om * 2)), h = dt / n; for (let j = 0; j < n; j++) { U[i] += (om * om * (T[i] - X[i]) - 2 * z * om * U[i]) * h; X[i] += U[i] * h; } }
    }
    const [XL, XR] = this.x, L = (this.len = Math.max(0.9, 0.5 * (XL[24] + XR[24]))), step = L / (ny - 1); this.k = 130 * this.hold; this.wave += dt * Math.PI * 2 * (0.24 + 0.50 * go + 0.45 * this.kRush);
    /* only the shoulders lean with him: further down the cloth knows where the ground is and follows him late, swinging round in an arc. At rest it belongs to his back, riding to his way */
    level.copy(q); if (!pl.trick) level.premultiply(tilt.setFromAxisAngle(pl.fwd, -pl.bank * 0.85)); if (snap) this.lag.copy(level); else this.lag.slerp(level, damp(dt, 0.18)); const l = pin.length - 3; a.set(pin[l] - pin[0], pin[l + 1] - pin[1], pin[l + 2] - pin[2]).applyQuaternion(inv); const yaw = Math.atan2(-a.z, a.x) * (1 - 0.6 * go);
    for (let i = 0; i < nx * 3; i++) aim[i] = row[i] = pin[i]; const G = this.ground, gl = G.on * 1, pn = G.p.dot(G.n) + G.lift;
    for (let j = 1; j < ny; j++) {
      const v = j / (ny - 1), W0 = w4[j * 4], W1 = w4[j * 4 + 1], W2 = w4[j * 4 + 2], W3 = w4[j * 4 + 3], O = j * nx * 3; qr.copy(q).slerp(this.lag, Math.pow(v, 0.55)).multiply(tilt.setFromAxisAngle(Y, yaw)); const { x: qx, y: qy, z: qz, w: qw } = qr, m00 = 1 - 2 * (qy * qy + qz * qz), m01 = 2 * (qx * qy - qw * qz), m02 = 2 * (qx * qz + qw * qy), m10 = 2 * (qx * qy + qw * qz), m11 = 1 - 2 * (qx * qx + qz * qz), m12 = 2 * (qy * qz - qw * qx), m20 = 2 * (qx * qz - qw * qy), m21 = 2 * (qy * qz + qw * qx), m22 = 1 - 2 * (qx * qx + qy * qy);
      for (let w = 0; w < 2; w++) {
        const X = this.x[w], sg = w ? 1 : -1, at = (k: number) => X[k] * W0 + X[k + 3] * W1 + X[k + 6] * W2 + X[k + 9] * W3; let ix = at(0) * sg, iy = at(1), iz = at(2), ox = at(12) * sg, oy = at(13), oz = at(14); { const x = ix, y = iy, z = iz; ix = m00 * x + m01 * y + m02 * z; iy = m10 * x + m11 * y + m12 * z; iz = m20 * x + m21 * y + m22 * z; } { const x = ox, y = oy, z = oz; ox = m00 * x + m01 * y + m02 * z; oy = m10 * x + m11 * y + m12 * z; oz = m20 * x + m21 * y + m22 * z; }
        /* the threads run on by one step */ let tx = 0, ty = 0, tz = 0; for (let c0 = 0; c0 < m; c0++) { const e0 = c0 / (m - 1), i = (w ? m + c0 : m - 1 - c0) * 3; let x = ix + (ox - ix) * e0, y = iy + (oy - iy) * e0, z = iz + (oz - iz) * e0; const n = step / Math.sqrt(x * x + y * y + z * z + 1e-9); x *= n; y *= n; z *= n; row[i] += x; row[i + 1] += y; row[i + 2] += z; tx += x; ty += y; tz += z; }
        /* across, out of the face, then the roll of the outer border, the billow and the wave */ const p = (w ? m : m - 1) * 3, r = (w ? nx - 1 : 0) * 3; let ax = row[r] - row[p], ay = row[r + 1] - row[p + 1], az = row[r + 2] - row[p + 2]; const wd = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-6; ax /= wd; ay /= wd; az /= wd; let Nx = (ty * az - tz * ay) * sg, Ny = (tz * ax - tx * az) * sg, Nz = (tx * ay - ty * ax) * sg; const nn = 1 / Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz + 1e-12); Nx *= nn; Ny *= nn; Nz *= nn;
        const roll = X[25] * smooth(0.10, 0.85, v), bl = X[26] * Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.06)), wa = X[27] * Math.pow(v, 1.25), ph = (Math.PI * 2 * v * L) / 1.9 - this.wave + (w ? 0 : 0.9 * (1 - ca)), sw = wa * 0.55 * Math.sin(ph * 0.71 + 1.3); let cx = 0, cy = 0; for (let c0 = 0; c0 < m; c0++) { const e0 = c0 / (m - 1); if (c0) { const u = clamp((e0 - 0.42) / 0.58), th = roll * u * u * (3 - 2 * u); cx += Math.cos(th) / (m - 1); cy += Math.sin(th) / (m - 1); } const i = (w ? m + c0 : m - 1 - c0) * 3, k = O + i, sX = (cx - e0) * wd + sw, sN = cy * wd + bl * 4 * e0 * (1 - e0) + wa * Math.sin(ph + e0 * 1.1); let x = row[i] + ax * sX + Nx * sN, y = row[i + 1] + ay * sX + Ny * sN, z = row[i + 2] + az * sX + Nz * sN;
          if (gl > 0) { const h = pn - (x * G.n.x + y * G.n.y + z * G.n.z); if (h > 0) { x += G.n.x * h * gl; y += G.n.y * h * gl; z += G.n.z * h * gl; } } aim[k] = x; aim[k + 1] = y; aim[k + 2] = z; }
      }
      /* sewn: down to the split the two inner borders are one */ if (v <= SPLIT) { const A = O + (m - 1) * 3; for (let k = 0; k < 3; k++) aim[A + k] = aim[A + 3 + k] = 0.5 * (aim[A + k] + aim[A + 3 + k]); }
    }
  }
}
