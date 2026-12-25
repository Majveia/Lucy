import * as THREE from 'three';
import { CELL, COURT, M, N } from './data';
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
  /** the tracery of the court, and the sand that lies on it */
  courtH(x: number, z: number) { const qx = x - COURT.x, qz = z - COURT.y, r = Math.hypot(qx, qz); if (r > 96) return 0; let T = 0;
    if (r <= 64) { const a = Math.atan2(qx, qz), k = 0.5235987756, b = a - k * Math.floor(a / k + 0.5), cx = Math.sin(b) * r, cy = Math.cos(b) * r; let d = Math.abs(r - 55) - 2.6; d = Math.min(d, Math.max(Math.abs(Math.hypot(cx, cy - 40) - 9.6) - 0.75, 28 - r), Math.abs(r - 27.5) - 1.3); const b2 = a - k * (Math.floor(a / k) + 0.5), ex = Math.sin(b2) * r, ey = Math.cos(b2) * r; d = Math.min(d, Math.max(Math.abs(Math.hypot(ex, ey - 20.5) - 5.2) - 0.55, 13 - r), Math.abs(r - 12.6) - 0.9, Math.hypot(ex, ey - 49) - 1.5, r - 5.4); T = 1.2 * sm(0.8, -0.8, d) + 0.45 * sm(5.6, 5.0, r) + 0.35 * sm(3.7, 3.1, r); }
    const s = qx * 0.574 + qz * 0.819 + 4 * Math.sin(qx * 0.11 - qz * 0.07 + 1.3) + 2.5 * Math.sin(qz * 0.19 - qx * 0.05), A = 1.85 * sm(16, 54, s) * (1 - sm(62, 96, r)), al = qx * 0.981 + qz * 0.193, l = (qz * 0.981 - qx * 0.193 + 1.6 * Math.sin(al * 0.13)) / (4.5 + 0.07 * al), B = 1.55 * Math.exp(-l * l) * sm(3, 11, al) * (1 - sm(58, 96, r)), S = Math.max(A, B) - 0.3, h = Math.max(0.3 - Math.abs(T - S), 0); return Math.max(T, S) + h * h / 1.2; }
  /** full surface: h, gx, gz */
  at(x: number, z: number) {
    this.spline(x, z); const sg = this.k < 0 ? -1 : 1; let h = this.r - Math.abs(this.k), gx = this.rx - sg * this.kx, gz = this.rz - sg * this.kz; const s2 = this.rx * this.rx + this.rz * this.rz; let t = Math.min(1, Math.max(0, (s2 - 0.05) / 0.12)); const m = 1 - t * t * (3 - 2 * t);
    if (m > 0) { const w1 = x * 0.031 - z * 0.047, w2 = -x * 0.057 - z * 0.021, w3 = x * 0.013 + z * 0.019, ph = x * 0.34 + z * 0.52 + 2.4 * Math.sin(w1) + 1.7 * Math.sin(w2 + 1) + 2 * Math.sin(w3), c1 = 2.4 * Math.cos(w1), c2 = 1.7 * Math.cos(w2 + 1), c3 = 2 * Math.cos(w3), am = 0.17 * m * (0.55 + 0.45 * Math.sin(w3 * 1.7 + w1 * 0.6)), dd = am * (Math.cos(ph) + 0.5 * Math.cos(2 * ph + 0.9)); h += am * (Math.sin(ph) + 0.25 * Math.sin(2 * ph + 0.9)); gx += dd * (0.34 + c1 * 0.031 - c2 * 0.057 + c3 * 0.013); gz += dd * (0.52 - c1 * 0.047 - c2 * 0.021 + c3 * 0.019); }
    const qx = x - COURT.x, qz = z - COURT.y, r = Math.hypot(qx, qz); if (r < 96) h += this.courtH(x, z);
    const c = this.ch; if (c.y > 0.0005 && r < Math.min(140, c.z) && r > 58) { const am = c.y * (1 - sm(c.z - 46, c.z, r)) * (1 - sm(0.34, 0.70, s2)) * sm(58, 68, r) * (1 - sm(82, 140, r)); if (am > 0) { this.mode(qx, qz, this.chA); let f = this.fx, fx = this.fy, fz = this.fz; if (c.x > 0) { this.mode(qx, qz, this.chB); f += (this.fx - f) * c.x; fx += (this.fy - fx) * c.x; fz += (this.fz - fz) * c.x; } const e = Math.exp(-f * f * 26); h += am * (e - 0.34); gx += am * e * -52 * f * fx; gz += am * e * -52 * f * fz; } }
    const w = this.ring, X = r - w.x; if (w.z > 0 && X < 20 && X > -56) { const a = X / 5.5, b = (X + 16) / 6.5, d = (X + 33) / 7.5, m = w.z * sm(62, 92, r), A = Math.exp(-a * a) * m, B = Math.exp(-b * b) * 0.46 * m, C = Math.exp(-d * d) * 0.20 * m, k = -2 * (A * a / 5.5 + B * b / 6.5 + C * d / 7.5) / Math.max(r, 1); h += A + B + C; gx += k * qx; gz += k * qz; }
    this.h = h; this.gx = gx; this.gz = gz; return h;
  }
}
