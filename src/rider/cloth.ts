import * as THREE from 'three';

/** Moving capsules the cloth slides over, in the cloth frame (origin = rider, axes = world). */
export class Capsules {
  readonly a: Float32Array; readonly b: Float32Array; readonly pa: Float32Array; readonly pb: Float32Array; readonly r: Float32Array; private first = true;
  constructor(readonly n: number) { this.a = new Float32Array(n * 3); this.b = new Float32Array(n * 3); this.pa = new Float32Array(n * 3); this.pb = new Float32Array(n * 3); this.r = new Float32Array(n); }
  begin() { this.pa.set(this.a); this.pb.set(this.b); }
  set(i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) { a.toArray(this.a, i * 3); b.toArray(this.b, i * 3); this.r[i] = r; }
  end(snap: boolean) { if (snap || this.first) { this.begin(); this.first = false; } }
}
/** What acts on the cloth in one frame: the blows he takes (m/s^2), how fast it comes to rest, the ground it may not enter (unit normal, height along it), number of substeps. */
export interface Air { gx: number; gy: number; gz: number; drag: number; caps: Capsules; sub: number; floor: { on: boolean; x: number; y: number; z: number; h: number } }

/**
 * Heavy cloth on a grid. Its first `K` rows are sewn to the garment on his shoulders; every other thread is drawn towards the place the drawing of the mantle has for it (`goal`, mantle.ts), at the top firmly, at the hem loosely.
 * So its shape is always the one that was designed, and what he does passes through it as weight: it lags, swings over, lies on his limbs, never stretches.
 */
export class GridCloth {
  readonly n: number; readonly p: Float32Array; readonly goal: Float32Array; readonly pin: Float32Array; /** current state, then the last one: place and metres from the neckline */ readonly d: Float32Array; readonly tex: THREE.DataTexture;
  /** metres from the neckline to the hem along the front edge, the middle and the back edge */ readonly total = new Float32Array(3); /** width of each row as the drawing has it, m */ readonly wide: Float32Array; /** stiffness of the drawing, 1/s^2: at the shoulders, at the hem */ hold = [230, 95];
  private q: Float32Array; private v: Float32Array; private pin0: Float32Array; private s: Float32Array; private lv: Float32Array; private cand: Int16Array; private off: Float32Array; private frame = 0; private calm: Float32Array;
  constructor(readonly nx: number, readonly ny: number, readonly K: number) {
    const n = (this.n = nx * ny), f = (k: number) => new Float32Array(k); this.p = f(n * 3); this.goal = f(n * 3); this.q = f(n * 3); this.v = f(n * 3); this.calm = f(n * 3); this.pin = f(K * nx * 3); this.pin0 = f(K * nx * 3); this.d = f(n * 8); this.s = f(n); this.lv = f(nx); this.wide = f(ny); this.off = f(n); this.cand = new Int16Array(n * 3).fill(-1);
    this.tex = new THREE.DataTexture(this.d, nx, ny * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; this.tex.name = 'riderMantle';
  }
  /** lengths of the threads as they are cut now: sewn part measured, free part from the drawing */
  cut(free: ArrayLike<number>) {
    const { nx, ny, K, pin, s, lv } = this;
    for (let i = 0; i < nx; i++) {
      s[i] = 0; for (let j = 1; j < K; j++) { const a = (j * nx + i) * 3, b = a - nx * 3; s[j * nx + i] = s[(j - 1) * nx + i] + Math.hypot(pin[a] - pin[b], pin[a + 1] - pin[b + 1], pin[a + 2] - pin[b + 2]); }
      const u = i / (nx - 1), L = free[0] * (1 - u) * (1 - 2 * u) + free[1] * 4 * u * (1 - u) + free[2] * u * (2 * u - 1), top = s[(K - 1) * nx + i]; lv[i] = L / (ny - K); for (let j = K; j < ny; j++) s[j * nx + i] = top + lv[i] * (j - K + 1);
    }
    const last = (ny - 1) * nx, m = nx >> 1; this.total[0] = s[last]; this.total[1] = s[last + m]; this.total[2] = s[last + nx - 1];
  }
  /** lays the cloth into its drawing */
  settle() { this.p.set(this.goal); this.p.set(this.pin); this.pin0.set(this.pin); this.v.fill(0); this.q.set(this.p); this.calm.set(this.p); }
  /** into the texture the card draws from. A short low pass takes what is faster than eight a second out of the free part */
  write(dt: number, snap: boolean) {
    const { n, nx, K, p, calm, d, s } = this; if (!snap) this.keep(); const a = snap ? 1 : 1 - Math.exp(-dt / 0.030);
    for (let i = 0, k = 0, o = 0; i < n; i++, k += 3, o += 4) { const f = i < K * nx ? 1 : a; calm[k] += (p[k] - calm[k]) * f; calm[k + 1] += (p[k + 1] - calm[k + 1]) * f; calm[k + 2] += (p[k + 2] - calm[k + 2]) * f; d[o] = calm[k]; d[o + 1] = calm[k + 1]; d[o + 2] = calm[k + 2]; d[o + 3] = s[i]; }
    if (snap) this.keep(); this.tex.needsUpdate = true;
  }
  /** time stands still: what was, is */
  keep() { this.d.copyWithin(this.n * 4, 0, this.n * 4); this.tex.needsUpdate = true; }

  step(dt: number, E: Air) {
    const { nx, ny, n, K, p, q, v, pin, pin0, goal, off, cand, lv, wide } = this, C = E.caps, first = K * nx, F = E.floor; const S = E.sub, h = dt / S, ih = 1 / h, kd = Math.exp(-E.drag * h), top = this.hold[0], low = this.hold[1];
    /* when he turns round, his shoulders take the cloth with them, the upper part more than the hem */
    { const m = ((K - 1) * nx + (nx >> 1)) * 3, x = pin[m] - pin0[m], y = pin[m + 1] - pin0[m + 1], z = pin[m + 2] - pin0[m + 2]; for (let j = K; j < ny; j++) { const f = 0.94 - 0.34 * ((j - K + 1) / (ny - K)); for (let k = j * nx * 3, e = k + nx * 3; k < e; k += 3) { p[k] += x * f; p[k + 1] += y * f; p[k + 2] += z * f; } } }
    for (let i = first; i < n; i++) { const k = i * 3; off[i] = Math.hypot(goal[k] - p[k], goal[k + 1] - p[k + 1], goal[k + 2] - p[k + 2]); }
    /* which limbs are near, half of the cloth each frame. What has been thrown far off its line slips through them until it is home: otherwise it would hook on an arm */
    this.frame ^= 1; for (let i = first + this.frame; i < n; i += 2) {
      const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2]; let c = 0; if (off[i] < 0.45) for (let m = 0; m < C.n && c < 3; m++) { const R = C.r[m]; if (R < 0.004) continue; const o = m * 3, ax = C.a[o], ay = C.a[o + 1], az = C.a[o + 2], bx = C.b[o] - ax, by = C.b[o + 1] - ay, bz = C.b[o + 2] - az, u = x - ax, w = y - ay, l = z - az; let t = (u * bx + w * by + l * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = u - bx * t, dy = w - by * t, dz = l - bz * t, r = R + 0.12; if (dx * dx + dy * dy + dz * dz < r * r) cand[k + c++] = m; }
      while (c < 3) cand[k + c++] = -1;
    }
    for (let s = 1; s <= S; s++) {
      const w = s / S; for (let i = 0; i < first * 3; i++) p[i] = pin0[i] + (pin[i] - pin0[i]) * w;
      for (let j = K, k = first * 3; j < ny; j++) {
        const g = top + (low - top) * ((j - K + 1) / (ny - K)); for (let e = k + nx * 3; k < e; k += 3) {
          const o = off[k / 3], m = o > 1.1 ? (1.1 / o) * g : g; let x = (v[k] + (E.gx + (goal[k] - p[k]) * m) * h) * kd, y = (v[k + 1] + (E.gy + (goal[k + 1] - p[k + 1]) * m) * h) * kd, z = (v[k + 2] + (E.gz + (goal[k + 2] - p[k + 2]) * m) * h) * kd; const l = x * x + y * y + z * z; if (l > 256) { const f = 16 / Math.sqrt(l); x *= f; y *= f; z *= f; }
          q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; p[k] += x * h; p[k + 1] += y * h; p[k + 2] += z * h; }
      }
      /* wool does not stretch: along the thread, across it, and on the bias */
      for (let j = K; j < ny; j++) { const row = j * nx, L = (wide[j] * 1.12) / (nx - 1), wa = j === K ? 0 : 0.42, wb = j === K ? 1 : 0.58; for (let i = 0; i < nx; i++) { const b = (row + i) * 3, t = b - nx * 3; pull(p, t, b, lv[i] * 1.01, wa, wb); if (i > 0) { const D = Math.sqrt(L * L + lv[i] * lv[i]) * 1.03; pull(p, t - 3, b, D, wa * 0.35, wb * 0.35); pull(p, t, b - 3, D, wa * 0.35, wb * 0.35); } } if (s & 1) for (let i = 1; i < nx; i++) pull(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5); else for (let i = nx - 1; i > 0; i--) pull(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5); }
      for (let i = first; i < n; i++) {
        const k = i * 3; for (let c = 0; c < 3; c++) { const m = cand[k + c]; if (m < 0) break; const e = m * 3, ax = C.pa[e] + (C.a[e] - C.pa[e]) * w, ay = C.pa[e + 1] + (C.a[e + 1] - C.pa[e + 1]) * w, az = C.pa[e + 2] + (C.a[e + 2] - C.pa[e + 2]) * w, bx = C.pb[e] + (C.b[e] - C.pb[e]) * w - ax, by = C.pb[e + 1] + (C.b[e + 1] - C.pb[e + 1]) * w - ay, bz = C.pb[e + 2] + (C.b[e + 2] - C.pb[e + 2]) * w - az, px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const x = px - bx * t, y = py - by * t, z = pz - bz * t, dd = x * x + y * y + z * z, R = C.r[m] + 0.016; if (dd < R * R && dd > 1e-10) { const l = Math.sqrt(dd), g = (R - l) / l; p[k] += x * g; p[k + 1] += y * g; p[k + 2] += z * g; q[k] += (p[k] - q[k]) * 0.18; q[k + 1] += (p[k + 1] - q[k + 1]) * 0.18; q[k + 2] += (p[k + 2] - q[k + 2]) * 0.18; } }
        if (F.on) { const l = F.h - (p[k] * F.x + p[k + 1] * F.y + p[k + 2] * F.z); if (l > 0) { p[k] += F.x * l; p[k + 1] += F.y * l; p[k + 2] += F.z * l; } }
      }
      for (let k = first * 3; k < n * 3; k++) v[k] = (p[k] - q[k]) * ih;
    }
    /* neighbours share their speed a little: heavy cloth does not tremble */
    for (let j = K; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = i > 0 ? k - 3 : k, r = i < nx - 1 ? k + 3 : k, u = k - nx * 3, d = j < ny - 1 ? k + nx * 3 : k; for (let e = 0; e < 3; e++) v[k + e] += ((v[l + e] + v[r + e] + v[u + e] + v[d + e]) * 0.25 - v[k + e]) * 0.34; }
    pin0.set(pin); const z = p[n * 3 - 1]; if (!(z < 1e4 && z > -1e4)) this.settle();
  }
}
/** only pulls: cloth that is held narrower than it was cut falls into folds, and those are drawn in the shader */
function pull(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d2 = x * x + y * y + z * z; if (d2 <= L * L) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }
