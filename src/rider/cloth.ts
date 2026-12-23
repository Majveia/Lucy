import * as THREE from 'three';

/** Moving capsules the cloth slides over, in the cloth frame (origin = rider, axes = world). */
export class Capsules {
  readonly a: Float32Array; readonly b: Float32Array; readonly pa: Float32Array; readonly pb: Float32Array; readonly r: Float32Array; private first = true;
  constructor(readonly n: number) { this.a = new Float32Array(n * 3); this.b = new Float32Array(n * 3); this.pa = new Float32Array(n * 3); this.pb = new Float32Array(n * 3); this.r = new Float32Array(n); }
  begin() { this.pa.set(this.a); this.pb.set(this.b); }
  set(i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) { const k = i * 3; this.a[k] = a.x; this.a[k + 1] = a.y; this.a[k + 2] = a.z; this.b[k] = b.x; this.b[k + 1] = b.y; this.b[k + 2] = b.z; this.r[i] = r; }
  end(snap: boolean) { if (snap || this.first) { this.begin(); this.first = false; } }
}
/** Air and forces of one frame, shared by all cloth. */
export interface Air { gx: number; gy: number; gz: number; /** unit direction the air moves, relative to the rider */ wx: number; wy: number; wz: number; /** acceleration a surface square to the wind gets, m/s^2 */ push: number; /** flutter phase and strength */ ph: number; fl: number; drag: number; caps: Capsules; sub: number }
/** The line a cape is meant to fall in, row by row in the cloth frame: centre, half width, billow. The cloth is drawn to it softly: wind, blows and turns may disturb the shape, but it never loses it. */
export interface Guide { c: Float32Array; w: Float32Array; n: Float32Array; /** how the lower edge curls over, and how much of it falls to the right and to the left edge */ r: Float32Array; right: number; left: number; /** pull, 1/s^2 */ k: number }

/** Position based cloth on a grid. Row 0 is sewn on, tethers keep it from ever stretching away, whatever the speed. */
export class GridCloth {
  readonly n: number; readonly p: Float32Array; /** what is drawn: the cloth without its shiver */ readonly show: Float32Array; private calm: Float32Array; private q: Float32Array; private v: Float32Array; private a: Float32Array; readonly nr: Float32Array; readonly pin: Float32Array; private pin0: Float32Array;
  private lh: Float32Array; private lv: Float32Array; private lmax: Float32Array; private cand: Int16Array; private frame = 0; private bend: number; private shear: number; private nw: Float32Array;
  /** metres from the shoulders to the hem; may change while he rides */
  len = 1;
  constructor(readonly nx: number, readonly ny: number, width: (v: number) => number, private o: { light: number; bend: number; shear: number; skin: number; flutter: number; phase: number }) {
    const n = (this.n = nx * ny); this.p = new Float32Array(n * 3); this.show = new Float32Array(n * 3); this.calm = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.a = new Float32Array(n * 3); this.nr = new Float32Array(n * 3); this.pin = new Float32Array(nx * 3); this.pin0 = new Float32Array(nx * 3); this.lh = new Float32Array(ny); this.lv = new Float32Array(nx); this.lmax = new Float32Array(n); this.cand = new Int16Array(n * 3).fill(-1); this.bend = o.bend; this.shear = o.shear; this.nw = new Float32Array(n * 3);
    for (let j = 0; j < ny; j++) this.lh[j] = width(j / (ny - 1)) / (nx - 1); for (let i = 0; i < nx; i++) this.lv[i] = 1 / (ny - 1); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.lmax[j * nx + i] = this.lv[i] * j * 1.02;
  }
  /** lays the cloth out from its pins along a direction */
  reset(dx: number, dy: number, dz: number, sx: number, sy: number, sz: number) { const { nx, ny, p, pin } = this; this.pin0.set(pin); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = this.lv[i] * j * this.len, w = (i - (nx - 1) / 2) * (this.lh[j] - this.lh[0]) * 0.8; p[k] = pin[i * 3] + dx * l + sx * w; p[k + 1] = pin[i * 3 + 1] + dy * l + sy * w; p[k + 2] = pin[i * 3 + 2] + dz * l + sz * w; } this.v.fill(0); this.q.set(p); this.normals(); }
  private normals() { const { nx, ny, p, nr } = this; for (let j = 0; j < ny; j++) { const u = (j > 0 ? j - 1 : j) * nx, d = (j < ny - 1 ? j + 1 : j) * nx; for (let i = 0; i < nx; i++) { const l = (j * nx + (i > 0 ? i - 1 : i)) * 3, r = (j * nx + (i < nx - 1 ? i + 1 : i)) * 3, a = (u + i) * 3, b = (d + i) * 3; const ux = p[r] - p[l], uy = p[r + 1] - p[l + 1], uz = p[r + 2] - p[l + 2], vx = p[b] - p[a], vy = p[b + 1] - p[a + 1], vz = p[b + 2] - p[a + 2]; const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const s = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9), k = (j * nx + i) * 3; nr[k] = x * s; nr[k + 1] = y * s; nr[k + 2] = z * s; } } }

  /** where the guide wants particle i of row j */
  private aim(G: Guide, i: number, j: number, o: Float32Array) { const { nx, ny, pin } = this, v = j / (ny - 1), e = (2 * i) / (nx - 1) - 1, m = (nx >> 1) * 3, r = j * 3, a = i * 3; let t = v / 0.24; t = t > 1 ? 1 : t; t = t * t * (3 - 2 * t); const b = 1 - e * e, u = e * e * (e > 0 ? G.right : G.left); for (let k = 0; k < 3; k++) { const own = pin[a + k] + G.c[r + k], line = pin[m + k] + G.c[r + k] + G.w[r + k] * e + G.n[r + k] * b + G.r[r + k] * u; o[k] = own + (line - own) * t; } }
  /** lays the cloth into its guide */
  settle(G: Guide) { const { nx, ny, p } = this, o = new Float32Array(3); this.pin0.set(this.pin); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { this.aim(G, i, j, o); p.set(o, (j * nx + i) * 3); } this.v.fill(0); this.q.set(p); this.normals(); }
  private tmp = new Float32Array(3);
  /** Two short low passes in a row take away what is faster than about eight a second. The sewn edge is not delayed, further down it costs a twentieth of a second, which cloth has anyway. */
  render(dt: number, snap: boolean) { const { nx, n, p, show, calm, ny } = this; if (snap) { calm.set(p); show.set(p); return; } for (let j = 0, k = 0; j < ny; j++) { const v = j / (ny - 1), t = 0.036 * Math.min(1, v * 3.2), a = t > 1e-4 ? 1 - Math.exp(-dt / t) : 1; for (const e = (j + 1) * nx * 3; k < e; k++) { calm[k] += (p[k] - calm[k]) * a; show[k] += (calm[k] - show[k]) * a; } } void n; }

  step(dt: number, E: Air, G: Guide | null = null) {
    const { nx, ny, n, p, q, v, a, nr, pin, pin0, lmax, cand, lh, lv } = this; const C = E.caps, skin = this.o.skin; this.normals(); /* the wind feels the sail, not every wrinkle in it: a crease that catches wind makes itself bigger */ if (nx > 2) { const w = this.nw, R = nx * 3; for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let e = 0; e < 3; e++, k++) w[k] = nr[k] * 0.32 + 0.17 * (nr[i > 0 ? k - 3 : k] + nr[i < nx - 1 ? k + 3 : k] + nr[j > 0 ? k - R : k] + nr[j < ny - 1 ? k + R : k]); nr.set(w); } const { wx, wy, wz } = E, push = E.push * this.o.light, fl = E.fl * this.o.flutter, T = this.tmp, ln = this.len;
    /* air: pressure on the face of the cloth, a little skin friction, and the travelling wave every flag has */
    for (let j = 1; j < ny; j++) { const s = j / (ny - 1); for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, x = nr[k], y = nr[k + 1], z = nr[k + 2]; const c = x * wx + y * wy + z * wz, ac = c < 0 ? -c : c; const u = i / (nx - 1); const along = push * (0.42 + 0.30 * ac) * (0.55 + 0.45 * s), lift = push * 0.55 * c * ac; const w1 = Math.sin(s * 3.3 * ln - E.ph + u * 2.6 + this.o.phase), w2 = Math.sin(s * 5.1 * ln - E.ph * 1.37 - u * 5.3 + this.o.phase * 2.1); const f = lift + fl * s * (0.78 * w1 + 0.24 * w2); a[k] = E.gx + wx * along + x * f; a[k + 1] = E.gy + wy * along + y * f; a[k + 2] = E.gz + wz * along + z * f; if (G) { this.aim(G, i, j, T); const g = G.k * (0.45 + 0.55 * s); let dx = T[0] - p[k], dy = T[1] - p[k + 1], dz = T[2] - p[k + 2]; const l = Math.sqrt(dx * dx + dy * dy + dz * dz), m = l > 0.6 ? (0.6 / l) * g : g; a[k] += dx * m; a[k + 1] += dy * m; a[k + 2] += dz * m; } } }
    /* which limbs are near: half of the cloth each frame */
    this.frame ^= 1; const reach = 0.13; for (let i = nx + ((this.frame + nx) & 1); i < n; i += 2) { const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2]; let c = 0; for (let m = 0; m < C.n && c < 3; m++) { const o = m * 3, ax = C.a[o], ay = C.a[o + 1], az = C.a[o + 2], bx = C.b[o] - ax, by = C.b[o + 1] - ay, bz = C.b[o + 2] - az, px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, R = C.r[m] + reach; if (dx * dx + dy * dy + dz * dz < R * R) cand[k + c++] = m; } while (c < 3) cand[k + c++] = -1; }
    const S = E.sub, h = dt / S, ih = 1 / h, kd = Math.exp(-E.drag * h), vm = 16, ks = 1, sh = this.shear, be = this.bend;
    for (let s = 1; s <= S; s++) {
      const w = s / S; for (let i = 0; i < nx * 3; i++) p[i] = pin0[i] + (pin[i] - pin0[i]) * w;
      for (let k = nx * 3; k < n * 3; k += 3) { let x = (v[k] + a[k] * h) * kd, y = (v[k + 1] + a[k + 1] * h) * kd, z = (v[k + 2] + a[k + 2] * h) * kd; const l = x * x + y * y + z * z; if (l > vm * vm) { const m = vm / Math.sqrt(l); x *= m; y *= m; z *= m; } q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; p[k] += x * h; p[k + 1] += y * h; p[k + 2] += z * h; }
      for (let j = 1; j < ny; j++) { const row = j * nx, L = lh[j], L1 = (lh[j] + lh[j - 1]) * 0.5; const wa = j === 1 ? 0 : 0.42 * ks, wb = j === 1 ? 1 : 0.58 * ks;
        for (let i = 0; i < nx; i++) { const b = (row + i) * 3, t = b - nx * 3; const lj = lv[i] * ln; link(p, t, b, lj, wa, wb); if (i > 0) { const Ls = Math.sqrt(L1 * L1 + lj * lj); pull(p, t - 3, b, Ls, j === 1 ? 0 : 0.5 * sh, (j === 1 ? 1 : 0.5) * sh); pull(p, t, b - 3, Ls, j === 1 ? 0 : 0.5 * sh, (j === 1 ? 1 : 0.5) * sh); } }
        if (s & 1) for (let i = 1; i < nx; i++) pull(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5); else for (let i = nx - 1; i > 0; i--) pull(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5);
        if (be > 0) { if (j > 1) for (let i = 0; i < nx; i++) prop(p, (row + i - 2 * nx) * 3, (row + i) * 3, 2 * lv[i] * ln, j === 2 ? 0 : 0.5 * be, (j === 2 ? 1 : 0.5) * be); }
      }
      for (let i = nx; i < n; i++) { const k = i * 3, o = (i % nx) * 3, L = lmax[i] * ln; const dx = p[k] - p[o], dy = p[k + 1] - p[o + 1], dz = p[k + 2] - p[o + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > L * L) { const m = L / Math.sqrt(d2); p[k] = p[o] + dx * m; p[k + 1] = p[o + 1] + dy * m; p[k + 2] = p[o + 2] + dz * m; }
        for (let c = 0; c < 3; c++) { const m = cand[k + c]; if (m < 0) break; const e = m * 3; const ax = C.pa[e] + (C.a[e] - C.pa[e]) * w, ay = C.pa[e + 1] + (C.a[e + 1] - C.pa[e + 1]) * w, az = C.pa[e + 2] + (C.a[e + 2] - C.pa[e + 2]) * w, bx = C.pb[e] + (C.b[e] - C.pb[e]) * w - ax, by = C.pb[e + 1] + (C.b[e + 1] - C.pb[e + 1]) * w - ay, bz = C.pb[e + 2] + (C.b[e + 2] - C.pb[e + 2]) * w - az; const px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const nxx = px - bx * t, nyy = py - by * t, nzz = pz - bz * t, dd = nxx * nxx + nyy * nyy + nzz * nzz, R = C.r[m] + skin; if (dd < R * R && dd > 1e-10) { const d = Math.sqrt(dd), g = (R - d) / d; p[k] += nxx * g; p[k + 1] += nyy * g; p[k + 2] += nzz * g; q[k] += (p[k] - q[k]) * 0.18; q[k + 1] += (p[k + 1] - q[k + 1]) * 0.18; q[k + 2] += (p[k + 2] - q[k + 2]) * 0.18; } } }
      for (let k = nx * 3; k < n * 3; k++) v[k] = (p[k] - q[k]) * ih;
    }
    /* neighbours share their velocity a little: heavy cloth does not tremble */
    if (nx > 2) for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = i > 0 ? k - 3 : k, r = i < nx - 1 ? k + 3 : k, u = k - nx * 3, d = j < ny - 1 ? k + nx * 3 : k; for (let e = 0; e < 3; e++) v[k + e] += ((v[l + e] + v[r + e] + v[u + e] + v[d + e]) * 0.25 - v[k + e]) * 0.34; }
    pin0.set(pin); if (!(p[n * 3 - 1] < 1e4 && p[n * 3 - 1] > -1e4)) this.reset(0, -1, 0, 0, 0, 0);
  }
}
function link(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 < 1e-12) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }
/** only pulls: cloth that is held narrower than it was cut does not buckle here, it falls into folds in the shader */
function pull(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 <= L * L) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }
/** only pushes: keeps the fall round */
function prop(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 >= L * L || d2 < 1e-12) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }

/** Grid positions of one or more cloths in a float texture: columns side by side, current rows then previous rows. */
export class ClothTexture {
  readonly tex: THREE.DataTexture; private d: Float32Array; private w: number; private h: number; readonly origin0 = new THREE.Vector3();
  constructor(readonly cloths: GridCloth[]) { this.h = Math.max(...cloths.map(c => c.ny)); this.w = cloths.reduce((s, c) => s + c.nx, 0); this.d = new Float32Array(this.w * this.h * 2 * 4); this.tex = new THREE.DataTexture(this.d, this.w, this.h * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; }
  hold() { this.d.copyWithin(this.w * this.h * 4, 0, this.w * this.h * 4); this.tex.needsUpdate = true; }
  write(snap: boolean) { this.hold(); let c0 = 0; for (const c of this.cloths) { for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++) { const s = (j * c.nx + i) * 3, o = (j * this.w + c0 + i) * 4; this.d[o] = c.show[s]; this.d[o + 1] = c.show[s + 1]; this.d[o + 2] = c.show[s + 2]; } c0 += c.nx; } if (snap) this.hold(); this.tex.needsUpdate = true; }
}

export const windPush = (s: number) => (46 * s) / (s + 34);
