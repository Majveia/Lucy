import * as THREE from 'three';

/** Moving capsules the cloth slides over, in the cloth frame (origin = rider, axes = world). */
export class Capsules {
  readonly a: Float32Array; readonly b: Float32Array; readonly pa: Float32Array; readonly pb: Float32Array; readonly r: Float32Array; private first = true;
  constructor(readonly n: number) { this.a = new Float32Array(n * 3); this.b = new Float32Array(n * 3); this.pa = new Float32Array(n * 3); this.pb = new Float32Array(n * 3); this.r = new Float32Array(n); }
  begin() { this.pa.set(this.a); this.pb.set(this.b); }
  set(i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) { const k = i * 3; this.a[k] = a.x; this.a[k + 1] = a.y; this.a[k + 2] = a.z; this.b[k] = b.x; this.b[k + 1] = b.y; this.b[k + 2] = b.z; this.r[i] = r; }
  end(snap: boolean) { if (snap || this.first) { this.begin(); this.first = false; } }
}
/** Air and forces of one frame. */
export interface Air { gx: number; gy: number; gz: number; /** unit direction the air moves, relative to the rider */ wx: number; wy: number; wz: number; /** acceleration a surface square to the wind gets, m/s^2 */ push: number; /** flutter phase and strength */ ph: number; fl: number; drag: number; caps: Capsules; sub: number }
/** width of one wing as it was cut, by share of its length: a cope, half a circle of cloth between the two of them. Far more than is ever needed when he stands; the rest falls into folds */
export const cutWidth = (v: number) => 0.42 + 1.50 * v;

/**
 * The mantle as matter: two wings of `m` threads each on one yoke, position based. Threads 0 .. m-1 are the left wing from its outer border to the spine, m .. 2m-1 the right one from the spine outwards; down to the row
 * `seam` the two threads of the spine are one. Every particle is drawn softly to its place in the drawing (drape.ts): wind, blows and turns disturb the garment, it never loses its cut.
 * Row 0 is sewn on, tethers keep the rest from ever stretching away, whatever the speed.
 */
export class TwinCloth {
  readonly nx: number; readonly n: number; readonly p: Float32Array; /** what is drawn: the cloth without its shiver */ readonly show: Float32Array; readonly pin: Float32Array; readonly nr: Float32Array;
  /** for the graphics card: xyz in the cloth frame, rows of now first, then those of the frame before */ readonly tex: THREE.DataTexture; readonly d: Float32Array;
  private calm: Float32Array; private q: Float32Array; private v: Float32Array; private a: Float32Array; private pin0: Float32Array; private cut: Float32Array; private cand: Int16Array; private frame = 0; private nw: Float32Array; private off: Float32Array;
  /** metres from the yoke to the hem; may change while he rides */ len = 1.24;
  constructor(readonly m: number, readonly ny: number, readonly seam: number, private o: { bend: number; shear: number; skin: number }) {
    const nx = (this.nx = 2 * m), n = (this.n = nx * ny), f = () => new Float32Array(n * 3); this.p = f(); this.show = f(); this.calm = f(); this.q = f(); this.v = f(); this.a = f(); this.nr = f(); this.nw = f(); this.pin = new Float32Array(nx * 3); this.pin0 = new Float32Array(nx * 3); this.cand = new Int16Array(n * 3).fill(-1); this.off = new Float32Array(n);
    this.cut = new Float32Array(ny); for (let j = 0; j < ny; j++) this.cut[j] = cutWidth(j / (ny - 1)) / (m - 1);
    this.d = new Float32Array(n * 2 * 4); this.tex = new THREE.DataTexture(this.d, nx, ny * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false;
  }
  private normals() { const { nx, ny, m, p, nr, seam } = this; for (let j = 0; j < ny; j++) { const u = (j > 0 ? j - 1 : j) * nx, d = (j < ny - 1 ? j + 1 : j) * nx, open = j > seam; for (let i = 0; i < nx; i++) { let li = i > 0 ? i - 1 : i, ri = i < nx - 1 ? i + 1 : i; if (i === m - 1) ri = open ? i : m + 1; else if (i === m) li = open ? i : m - 2; const l = (j * nx + li) * 3, r = (j * nx + ri) * 3, a = (u + i) * 3, b = (d + i) * 3; const ux = p[r] - p[l], uy = p[r + 1] - p[l + 1], uz = p[r + 2] - p[l + 2], vx = p[b] - p[a], vy = p[b + 1] - p[a + 1], vz = p[b + 2] - p[a + 2]; const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const s = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9), k = (j * nx + i) * 3; nr[k] = x * s; nr[k + 1] = y * s; nr[k + 2] = z * s; } } }
  /** lays the cloth where it is meant to be */
  settle(aim: Float32Array) { this.p.set(aim); this.pin0.set(this.pin); this.v.fill(0); this.q.set(this.p); }
  /** Two short low passes in a row take away what is faster than about eight a second. The sewn edge is not delayed, further down it costs a twentieth of a second, which cloth has anyway. */
  render(dt: number, snap: boolean) { const { nx, n, p, show, calm, ny } = this; if (snap) { calm.set(p); show.set(p); return; } for (let j = 0, k = 0; j < ny; j++) { const v = j / (ny - 1), t = 0.036 * Math.min(1, v * 3.2), a = t > 1e-4 ? 1 - Math.exp(-dt / t) : 1; for (const e = (j + 1) * nx * 3; k < e; k++) { calm[k] += (p[k] - calm[k]) * a; show[k] += (calm[k] - show[k]) * a; } } void n; }
  hold() { const n = this.d.length / 2; this.d.copyWithin(n, 0, n); this.tex.needsUpdate = true; }
  /** what is drawn goes to the card; nothing of it below the ground: `g` a point of it, `n` up, `on` 0..1 */
  write(snap: boolean, g: THREE.Vector3, up: THREE.Vector3, on: number) { this.hold(); const { d, show, n, nx } = this, pn = g.x * up.x + g.y * up.y + g.z * up.z + 0.035; for (let i = 0, k = 0, o = 0; i < n; i++, k += 3, o += 4) { let x = show[k], y = show[k + 1], z = show[k + 2]; if (on > 0.01 && i >= nx * 2) { const h = pn - x * up.x - y * up.y - z * up.z; if (h > -0.05) { const f = on * (h > 0.05 ? h : (h + 0.05) * (h + 0.05) * 5); x += up.x * f; y += up.y * f; z += up.z * f; } } d[o] = x; d[o + 1] = y; d[o + 2] = z; } if (snap) this.hold(); }

  /** `aim` and `pull` (1/s^2): the drawing and how strongly it holds */
  step(dt: number, E: Air, aim: Float32Array, pull0: number) {
    const { nx, ny, n, m, p, q, v, a, nr, pin, pin0, cand, cut, seam, off } = this; const C = E.caps, skin = this.o.skin, ln = this.len, lj = ln / (ny - 1); this.normals(); /* the wind feels the sail, not every wrinkle in it: a crease that catches wind makes itself bigger */ { const w = this.nw, R = nx * 3; for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let e = 0; e < 3; e++, k++) w[k] = nr[k] * 0.32 + 0.17 * (nr[i > 0 ? k - 3 : k] + nr[i < nx - 1 ? k + 3 : k] + nr[j > 0 ? k - R : k] + nr[j < ny - 1 ? k + R : k]); nr.set(w); } const { wx, wy, wz } = E, push = E.push, fl = E.fl;
    /* air: pressure on the face of the cloth, a little skin friction, and the travelling wave every flag has; and the drawing */
    for (let j = 1; j < ny; j++) { const s = j / (ny - 1), g = pull0 * (0.45 + 0.55 * s), s3 = s * 3.3 * ln - E.ph, s5 = s * 5.1 * ln - E.ph * 1.37, side = push * (0.55 + 0.45 * s); for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, x = nr[k], y = nr[k + 1], z = nr[k + 2], c = x * wx + y * wy + z * wz, ac = c < 0 ? -c : c, w = i < m ? 1.1 : 0, u = i / (nx - 1), along = side * (0.42 + 0.30 * ac), f = push * 0.55 * c * ac + fl * s * (0.78 * Math.sin(s3 + u * 2.6 + w) + 0.24 * Math.sin(s5 - u * 5.3 + w * 2)); const dx = aim[k] - p[k], dy = aim[k + 1] - p[k + 1], dz = aim[k + 2] - p[k + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz), h = l > 1.3 ? (1.3 / l) * g : g; off[j * nx + i] = l; a[k] = E.gx + wx * along + x * f + dx * h; a[k + 1] = E.gy + wy * along + y * f + dy * h; a[k + 2] = E.gz + wz * along + z * f + dz * h; } }
    /* which limbs are near: half of the cloth each frame. What has been thrown to the wrong side of him slips through his limbs until it is home */
    this.frame ^= 1; const reach = 0.13; for (let i = nx + ((this.frame + nx) & 1); i < n; i += 2) { const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2]; let c = 0; if (off[i] <= 0.42) for (let e = 0; e < C.n && c < 3; e++) { if (C.r[e] < 0.004) continue; const o = e * 3, ax = C.a[o], ay = C.a[o + 1], az = C.a[o + 2], bx = C.b[o] - ax, by = C.b[o + 1] - ay, bz = C.b[o + 2] - az, px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, R = C.r[e] + reach; if (dx * dx + dy * dy + dz * dz < R * R) cand[k + c++] = e; } while (c < 3) cand[k + c++] = -1; }
    /* when he snaps round, his shoulders take the cloth with them, the upper part more than the hem: it is his, it does not stay behind in the air */
    { const o = m * 3, dx = pin[o] - pin0[o], dy = pin[o + 1] - pin0[o + 1], dz = pin[o + 2] - pin0[o + 2]; for (let j = 1; j < ny; j++) { const f = 0.96 - 0.30 * (j / (ny - 1)); for (let i = 0, k = j * nx * 3; i < nx; i++, k += 3) { p[k] += dx * f; p[k + 1] += dy * f; p[k + 2] += dz * f; } } }
    const S = E.sub, h = dt / S, ih = 1 / h, kd = Math.exp(-E.drag * h), vm = 16, sh = this.o.shear, be = this.o.bend, R3 = nx * 3, n3 = n * 3;
    for (let s = 1; s <= S; s++) {
      const w = s / S; for (let i = 0; i < R3; i++) p[i] = pin0[i] + (pin[i] - pin0[i]) * w;
      for (let k = R3; k < n3; k += 3) { let x = (v[k] + a[k] * h) * kd, y = (v[k + 1] + a[k + 1] * h) * kd, z = (v[k + 2] + a[k + 2] * h) * kd; const l = x * x + y * y + z * z; if (l > vm * vm) { const e = vm / Math.sqrt(l); x *= e; y *= e; z *= e; } q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; p[k] += x * h; p[k + 1] += y * h; p[k + 2] += z * h; }
      for (let j = 1; j < ny; j++) { const row = j * R3, top = row - R3, L = cut[j], L1 = (cut[j] + cut[j - 1]) * 0.5, Ls = Math.sqrt(L1 * L1 + lj * lj), first = j === 1, wa = first ? 0 : 0.42, wb = first ? 1 : 0.58, ha = first ? 0 : 0.5 * sh, hb = first ? sh : 0.5 * sh;
        for (let i = 0; i < nx; i++) { const b = row + i * 3, t = top + i * 3; pull(p, t, b, lj, wa, wb); if (i > 0 && i !== m && (s & 1)) { pull(p, t - 3, b, Ls, ha, hb); pull(p, t, b - 3, Ls, ha, hb); } }
        if (s & 1) { for (let i = 1; i < nx; i++) if (i !== m) pull(p, row + i * 3 - 3, row + i * 3, L, 0.5, 0.5); } else for (let i = nx - 1; i > 0; i--) if (i !== m) pull(p, row + i * 3 - 3, row + i * 3, L, 0.5, 0.5);
        if (be > 0 && j > 1) for (let i = 0; i < nx; i++) prop(p, row + i * 3 - 2 * R3, row + i * 3, 2 * lj, j === 2 ? 0 : 0.5 * be, (j === 2 ? 1 : 0.5) * be);
        if (j <= seam) { const e = row + (m - 1) * 3; for (let c = 0; c < 3; c++) p[e + c] = p[e + 3 + c] = 0.5 * (p[e + c] + p[e + 3 + c]); }
      }
      for (let i = nx; i < n; i++) { const k = i * 3, o = (i % nx) * 3, L = lj * 1.02 * Math.floor(i / nx); const dx = p[k] - p[o], dy = p[k + 1] - p[o + 1], dz = p[k + 2] - p[o + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > L * L) { const e = L / Math.sqrt(d2); p[k] = p[o] + dx * e; p[k + 1] = p[o + 1] + dy * e; p[k + 2] = p[o + 2] + dz * e; }
        for (let c = 0; c < 3; c++) { const g = cand[k + c]; if (g < 0) break; const e = g * 3; const ax = C.pa[e] + (C.a[e] - C.pa[e]) * w, ay = C.pa[e + 1] + (C.a[e + 1] - C.pa[e + 1]) * w, az = C.pa[e + 2] + (C.a[e + 2] - C.pa[e + 2]) * w, bx = C.pb[e] + (C.b[e] - C.pb[e]) * w - ax, by = C.pb[e + 1] + (C.b[e + 1] - C.pb[e + 1]) * w - ay, bz = C.pb[e + 2] + (C.b[e + 2] - C.pb[e + 2]) * w - az; const px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const nxx = px - bx * t, nyy = py - by * t, nzz = pz - bz * t, dd = nxx * nxx + nyy * nyy + nzz * nzz, R = C.r[g] + skin; if (dd < R * R && dd > 1e-10) { const d = Math.sqrt(dd), f = (R - d) / d; p[k] += nxx * f; p[k + 1] += nyy * f; p[k + 2] += nzz * f; q[k] += (p[k] - q[k]) * 0.18; q[k + 1] += (p[k + 1] - q[k + 1]) * 0.18; q[k + 2] += (p[k + 2] - q[k + 2]) * 0.18; } } }
      for (let k = R3; k < n3; k++) v[k] = (p[k] - q[k]) * ih;
    }
    /* neighbours share their velocity a little: heavy cloth does not tremble */
    for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = i > 0 && i !== m ? k - 3 : k, r = i < nx - 1 && i !== m - 1 ? k + 3 : k, u = k - R3, d = j < ny - 1 ? k + R3 : k; for (let e = 0; e < 3; e++) v[k + e] += ((v[l + e] + v[r + e] + v[u + e] + v[d + e]) * 0.25 - v[k + e]) * 0.34; }
    pin0.set(pin); if (!(p[n3 - 1] < 1e4 && p[n3 - 1] > -1e4)) this.settle(aim);
  }
}
/** only pulls: cloth that is held narrower than it was cut does not buckle here, it falls into folds in the shader */
function pull(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 <= L * L) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }
/** only pushes: keeps the fall round */
function prop(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 >= L * L || d2 < 1e-12) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }

export const windPush = (s: number) => (46 * s) / (s + 34);
