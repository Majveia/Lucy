import * as THREE from 'three';
import { CELL, COURT, M, N } from './data';
import { CL1, CL2, stoneT } from './court';
const sm = (a: number, b: number, v: number) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
/** CPU twin of the sand surface. No allocation: results are left in the fields. */
export class Ground {
  h = 0; gx = 0; gz = 0; r = 0; k = 0; rx = 0; rz = 0; kx = 0; kz = 0; chA = new THREE.Vector4(6, 0.2, 0.1, 0.2); chB = new THREE.Vector4(8, 0.2, 0.1, 0.2); ch = new THREE.Vector4(0, 0, 0, 0); ring = new THREE.Vector4(0, 0, 0, 0);
  private fx = 0; private fy = 0; private fz = 0; constructor(public d: Float32Array) {}
  spline(x: number, z: number) {
    const u = x / CELL, v = z / CELL, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, d = this.d; const a = 1 - s, s2 = s * s, b = 1 - t, t2 = t * t;
    const w0 = a * a * a / 6, w1 = (3 * s2 * s - 6 * s2 + 4) / 6, w2 = (-3 * s2 * s + 3 * s2 + 3 * s + 1) / 6, w3 = s2 * s / 6, e0 = -0.5 * a * a, e1 = 1.5 * s2 - 2 * s, e2 = -1.5 * s2 + s + 0.5, e3 = 0.5 * s2;
    let R = 0, K = 0, Rx = 0, Kx = 0, Rz = 0, Kz = 0; const i0 = ((i - 1) & M) * 2, i1 = (i & M) * 2, i2 = ((i + 1) & M) * 2, i3 = ((i + 2) & M) * 2;
    for (let q = 0; q < 4; q++) { const o = ((j + q - 1) & M) * N * 2, A = o + i0, B = o + i1, C = o + i2, D = o + i3; const wz = q === 0 ? b * b * b / 6 : q === 1 ? (3 * t2 * t - 6 * t2 + 4) / 6 : q === 2 ? (-3 * t2 * t + 3 * t2 + 3 * t + 1) / 6 : t2 * t / 6, dz = q === 0 ? -0.5 * b * b : q === 1 ? 1.5 * t2 - 2 * t : q === 2 ? -1.5 * t2 + t + 0.5 : 0.5 * t2;
      const r = d[A] * w0 + d[B] * w1 + d[C] * w2 + d[D] * w3, k = d[A + 1] * w0 + d[B + 1] * w1 + d[C + 1] * w2 + d[D + 1] * w3; R += r * wz; K += k * wz; Rz += r * dz; Kz += k * dz; Rx += (d[A] * e0 + d[B] * e1 + d[C] * e2 + d[D] * e3) * wz; Kx += (d[A + 1] * e0 + d[B + 1] * e1 + d[C + 1] * e2 + d[D + 1] * e3) * wz; }
    this.r = R; this.k = K; this.rx = Rx / CELL; this.rz = Rz / CELL; this.kx = Kx / CELL; this.kz = Kz / CELL;
  }
  private mode(qx: number, qz: number, m: THREE.Vector4) { const r = Math.hypot(qx, qz) + 1e-4, ex = qx / r, ez = qz / r, th = Math.atan2(qx, -qz), u = m.y * r - m.x * 1.5708, ct = Math.cos(m.x * th), st = Math.sin(m.x * th), v = m.z * r, cu = Math.cos(u), D = -m.y * Math.sin(u) * ct - m.w * m.z * Math.sin(v), T = -cu * m.x * st / r; this.fx = cu * ct + m.w * Math.cos(v); this.fy = ex * D - ez * T; this.fz = ez * D + ex * T; }
  /** the stone wheel, and the sand that lies in it and on it: twin of courtS in glsl.ts */
  courtS(qx: number, qz: number) { const r = Math.hypot(qx, qz); if (r > 98) return 0; const K = 0.5235987756, a = Math.atan2(qx, qz) / K, i = Math.floor(a), ex = Math.sin((a - i - 0.5) * K) * r, m = Math.floor(a + 0.5), b = (a - m) * K, md = (v: number) => ((v % 12) + 12) % 12; const t0 = sm(-0.5, 0.5, ex), L1 = CL1[md(i)] * (1 - t0) + CL1[md(i + 1)] * t0, lc = Math.hypot(Math.sin(b) * r, Math.cos(b) * r - 43), t1 = sm(9.6, 8.6, lc), L2 = 0.30 * (1 - t1) + (CL2[md(m)] - 0.045 * ((qx - 43 * Math.sin(m * K)) * 0.574 + (qz - 43 * Math.cos(m * K)) * 0.819)) * t1;
    let c = -0.1 + (L1 + 0.1) * sm(11.8, 13, r); c += (L2 - c) * sm(31.8, 33, r); c *= 1 - sm(54, 56.6, r); const s = qx * 0.574 + qz * 0.819, l = -qx * 0.819 + qz * 0.574, x = s - 21 - 5 * Math.sin(l * 0.085 + 0.7) - 2.2 * Math.sin(l * 0.21 + 2), u = 0.60 * x - 0.5, v = 2.15 + 0.030 * x; let k = Math.max(0.9 - Math.abs(u - v), 0); const dr = (Math.min(u, v) - k * k / 3.6) * (1 - sm(58, 97, r)); k = Math.max(0.35 - Math.abs(c - dr), 0); return Math.max(c, dr) + k * k / 1.4; }
  courtH(x: number, z: number) { const qx = x - COURT.x, qz = z - COURT.y, r2 = qx * qx + qz * qz; if (r2 > 9604) return 0; const S = this.courtS(qx, qz); return r2 < 3364 ? Math.max(S, stoneT(qx, qz)) : S; }
  /** full surface: h, gx, gz */
  at(x: number, z: number) {
    this.spline(x, z); const sg = this.k < 0 ? -1 : 1; let h = this.r - Math.abs(this.k), gx = this.rx - sg * this.kx, gz = this.rz - sg * this.kz; const s2 = this.rx * this.rx + this.rz * this.rz; let t = Math.min(1, Math.max(0, (s2 - 0.05) / 0.12)); const m = 1 - t * t * (3 - 2 * t);
    if (m > 0) { const w1 = x * 0.031 - z * 0.047, w2 = -x * 0.057 - z * 0.021, w3 = x * 0.013 + z * 0.019, ph = x * 0.34 + z * 0.52 + 2.4 * Math.sin(w1) + 1.7 * Math.sin(w2 + 1) + 2 * Math.sin(w3), c1 = 2.4 * Math.cos(w1), c2 = 1.7 * Math.cos(w2 + 1), c3 = 2 * Math.cos(w3), am = 0.13 * m * (0.55 + 0.45 * Math.sin(w3 * 1.7 + w1 * 0.6)), dd = am * (Math.cos(ph) + 0.5 * Math.cos(2 * ph + 0.9)); h += am * (Math.sin(ph) + 0.25 * Math.sin(2 * ph + 0.9)); gx += dd * (0.34 + c1 * 0.031 - c2 * 0.057 + c3 * 0.013); gz += dd * (0.52 - c1 * 0.047 - c2 * 0.021 + c3 * 0.019); }
    const qx = x - COURT.x, qz = z - COURT.y, r = Math.hypot(qx, qz); if (r < 98) h += this.courtH(x, z);
    const c = this.ch; if (c.y > 0.0005 && r < Math.min(140, c.z) && r > 58) { const am = c.y * (1 - sm(c.z - 46, c.z, r)) * (1 - sm(0.34, 0.70, s2)) * sm(58, 68, r) * (1 - sm(82, 140, r)); if (am > 0) { this.mode(qx, qz, this.chA); let f = this.fx, fx = this.fy, fz = this.fz; if (c.x > 0) { this.mode(qx, qz, this.chB); f += (this.fx - f) * c.x; fx += (this.fy - fx) * c.x; fz += (this.fz - fz) * c.x; } const e = Math.exp(-f * f * 26); h += am * (e - 0.34); gx += am * e * -52 * f * fx; gz += am * e * -52 * f * fz; } }
    const w = this.ring, X = r - w.x; if (w.z > 0 && X < 20 && X > -56) { const a = X / 5.5, b = (X + 16) / 6.5, d = (X + 33) / 7.5, m = w.z * sm(62, 92, r), A = Math.exp(-a * a) * m, B = Math.exp(-b * b) * 0.46 * m, C = Math.exp(-d * d) * 0.20 * m, k = -2 * (A * a / 5.5 + B * b / 6.5 + C * d / 7.5) / Math.max(r, 1); h += A + B + C; gx += k * qx; gz += k * qz; }
    this.h = h; this.gx = gx; this.gz = gz; return h;
  }
}
