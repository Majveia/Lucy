/**
 * Geometry kernel of THE NAVE.
 *
 * Everything is a swept, revolved or parametric patch, so every surface already owns a rectangular
 * parameterisation: that rectangle is its lightmap chart. Charts are identical for every level of
 * detail, which is why one bake serves all of them.
 *
 * Vertex data: position, normal, detail uv (metres), lightmap uv (texels inside the module),
 *              material, edge (convexity, 0..1), cavity (0..1), aux (free channel: light pipes, wear, ...)
 */
export type V3 = [number, number, number];
export interface Chart { id: number; w: number; h: number; x: number; y: number }

export class Charts {
  list: Chart[] = []; private by = new Map<string, Chart>(); w = 0; h = 0;
  get(name: string, w: number, h: number) { let c = this.by.get(name); if (!c) { c = { id: this.list.length, w: Math.max(4, 2 * Math.round(w / 2)), h: Math.max(4, 2 * Math.round(h / 2)), x: 0, y: 0 }; this.by.set(name, c); this.list.push(c); } return c; }
  find(name: string) { return this.by.get(name)!; }
  /** shelf packing into a strip of the given width */
  pack(width: number) {
    const o = [...this.list].sort((a, b) => b.h - a.h || b.w - a.w); let x = 0, y = 0, sh = 0; const W = Math.max(width, ...o.map(c => c.w));
    for (const c of o) { if (x + c.w > W) { x = 0; y += sh; sh = 0; } c.x = x; c.y = y; x += c.w; sh = Math.max(sh, c.h); }
    this.w = W; this.h = y + sh; return this;
  }
}

export class Geo {
  n = 0; ni = 0; private cap = 4096; private icap = 8192;
  P = new Float32Array(this.cap * 3); N = new Float32Array(this.cap * 3); D = new Float32Array(this.cap * 2); L = new Float32Array(this.cap * 2); C = new Uint16Array(this.cap); A = new Float32Array(this.cap * 4); I = new Uint32Array(this.icap);
  /** 0 near, 1 mid, 2 far */
  constructor(public charts: Charts, public lod = 0) {}
  private grow() { const c = this.cap * 2; const g = <T extends Float32Array | Uint16Array>(a: T, k: number): T => { const b = new (a.constructor as any)(c * k); b.set(a); return b; }; this.P = g(this.P, 3); this.N = g(this.N, 3); this.D = g(this.D, 2); this.L = g(this.L, 2); this.C = g(this.C, 1); this.A = g(this.A, 4); this.cap = c; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, chart: number, lu: number, lv: number, mat: number, e = 0, c = 0, a = 0) {
    if (this.n >= this.cap) this.grow(); const i = this.n++, i3 = i * 3, i2 = i * 2, i4 = i * 4; const P = this.P, N = this.N; P[i3] = x; P[i3 + 1] = y; P[i3 + 2] = z; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); N[i3] = nx * l; N[i3 + 1] = ny * l; N[i3 + 2] = nz * l; this.D[i2] = u; this.D[i2 + 1] = v; this.L[i2] = lu; this.L[i2 + 1] = lv; this.C[i] = chart; const A = this.A; A[i4] = mat; A[i4 + 1] = e; A[i4 + 2] = c; A[i4 + 3] = a; return i;
  }
  /** winding follows the vertex normals */
  t(a: number, b: number, c: number) {
    if (this.ni + 3 > this.icap) { this.icap *= 2; const k = new Uint32Array(this.icap); k.set(this.I); this.I = k; } const P = this.P, N = this.N; const a3 = a * 3, b3 = b * 3, c3 = c * 3; const ux = P[b3] - P[a3], uy = P[b3 + 1] - P[a3 + 1], uz = P[b3 + 2] - P[a3 + 2], wx = P[c3] - P[a3], wy = P[c3 + 1] - P[a3 + 1], wz = P[c3 + 2] - P[a3 + 2]; const gx = uy * wz - uz * wy, gy = uz * wx - ux * wz, gz = ux * wy - uy * wx; if (gx * gx + gy * gy + gz * gz < 1e-14) return;
    const d = gx * (N[a3] + N[b3] + N[c3]) + gy * (N[a3 + 1] + N[b3 + 1] + N[c3 + 1]) + gz * (N[a3 + 2] + N[b3 + 2] + N[c3 + 2]); this.I[this.ni++] = a; if (d >= 0) { this.I[this.ni++] = b; this.I[this.ni++] = c; } else { this.I[this.ni++] = c; this.I[this.ni++] = b; }
  }
  q(a: number, b: number, c: number, d: number) { this.t(a, b, c); this.t(a, c, d); }
  /** lightmap coordinates in module texels (call after charts.pack) */
  finalL() { const o = new Float32Array(this.n * 2); for (let i = 0; i < this.n; i++) { const c = this.charts.list[this.C[i]]; o[i * 2] = c.x + 1.5 + Math.min(1, Math.max(0, this.L[i * 2])) * (c.w - 3); o[i * 2 + 1] = c.y + 1.5 + Math.min(1, Math.max(0, this.L[i * 2 + 1])) * (c.h - 3); } return o; }
}

/* ------------------------------------------------------------------ noise */
const hsh = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise3(x: number, y: number, z: number) { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz); const l = (a: number, b: number, t: number) => a + (b - a) * t; return l(l(l(hsh(xi, yi, zi), hsh(xi + 1, yi, zi), fx), l(hsh(xi, yi + 1, zi), hsh(xi + 1, yi + 1, zi), fx), fy), l(l(hsh(xi, yi, zi + 1), hsh(xi + 1, yi, zi + 1), fx), l(hsh(xi, yi + 1, zi + 1), hsh(xi + 1, yi + 1, zi + 1), fx), fy), fz) * 2 - 1; }

/* --------------------------------------------------------------- profiles */
export type Pt = [number, number];
/** Outline pen: straight runs and arcs. Outward side is to the right of the direction of travel. */
export class Pen {
  p: Pt[] = [];
  constructor(x: number, y: number) { this.p.push([x, y]); }
  to(x: number, y: number) { this.p.push([x, y]); return this; }
  by(dx: number, dy: number) { const l = this.p[this.p.length - 1]; return this.to(l[0] + dx, l[1] + dy); }
  /** quadratic curve through a control point */
  qu(cx: number, cy: number, x: number, y: number) { const a = this.p[this.p.length - 1]; for (let i = 1; i <= 8; i++) { const t = i / 8, s = 1 - t; this.p.push([s * s * a[0] + 2 * s * t * cx + t * t * x, s * s * a[1] + 2 * s * t * cy + t * t * y]); } return this; }
  /** arc around (cx,cy) from angle a0 to a1 (radians) */
  arc(cx: number, cy: number, r: number, a0: number, a1: number, ry = r) { const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 0.13)); for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * ry; const l = this.p[this.p.length - 1]; if (Math.hypot(l[0] - x, l[1] - y) > 1e-4) this.p.push([x, y]); } return this; }
}
/** rounds every hard convex or concave corner with a small arc */
export function bevel(p: Pt[], r: number, closed = false): Pt[] {
  const o: Pt[] = [], n = p.length; for (let i = 0; i < n; i++) { if (!closed && (i === 0 || i === n - 1)) { o.push(p[i]); continue; } const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n]; let ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1]; const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy); if (lu < 1e-6 || lv < 1e-6) continue; ux /= lu; uy /= lu; vx /= lv; vy /= lv; const dot = ux * vx + uy * vy; if (dot > 0.9) { o.push(b); continue; } const d = Math.min(r, lu * 0.45, lv * 0.45); const P0: Pt = [b[0] - ux * d, b[1] - uy * d], P1: Pt = [b[0] + vx * d, b[1] + vy * d]; for (let k = 0; k <= 4; k++) { const t = k / 4, s = 1 - t; o.push([s * s * P0[0] + 2 * s * t * b[0] + t * t * P1[0], s * s * P0[1] + 2 * s * t * b[1] + t * t * P1[1]]); } } return o;
}
export interface Prof { n: number; x: number[]; y: number[]; nx: number[]; ny: number[]; s: number[]; l: number[]; e: number[]; c: number[]; brk: boolean[]; closed: boolean; len: number; ll: number }
/** tolerance (m) per level of detail */
export const TOL = [0.0035, 0.016, 0.06];
/**
 * Turns a dense outline into a renderable profile: simplified to a tolerance, but shaded with the normals,
 * edge and cavity values of the dense original. Curved parts receive more lightmap texels than flat ones.
 */
export function profile(raw: Pt[], o: { closed?: boolean; lod?: number; tol?: number; turn?: number; hard?: number } = {}): Prof {
  const closed = !!o.closed, tol = o.tol ?? TOL[o.lod ?? 0], turn = o.turn ?? 0.16, hard = o.hard ?? 0.55; const src: Pt[] = []; for (const q of raw) { const l = src[src.length - 1]; if (!l || Math.hypot(l[0] - q[0], l[1] - q[1]) > 1e-5) src.push(q); } if (closed && Math.hypot(src[0][0] - src[src.length - 1][0], src[0][1] - src[src.length - 1][1]) < 1e-5) src.pop();
  const n = src.length, segs = closed ? n : n - 1; const dx: number[] = [], dy: number[] = [], ln: number[] = [], S = [0]; for (let i = 0; i < segs; i++) { const a = src[i], b = src[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); dx.push((b[0] - a[0]) / l); dy.push((b[1] - a[1]) / l); ln.push(l); S.push(S[i] + l); } const len = S[segs];
  const at = (s: number): Pt => { if (closed) s = ((s % len) + len) % len; else { if (s <= 0) return [src[0][0] + dx[0] * s, src[0][1] + dy[0] * s]; if (s >= len) { const k = segs - 1; return [src[n - 1][0] + dx[k] * (s - len), src[n - 1][1] + dy[k] * (s - len)]; } } let a = 0, b = segs; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; } const t = s - S[a]; return [src[a][0] + dx[a] * t, src[a][1] + dy[a] * t]; };
  // per dense vertex: incoming/outgoing normals, turning angle, edge, cavity
  const ang: number[] = [], hrd: boolean[] = [], ni: Pt[] = [], no: Pt[] = [], E: number[] = [], Cv: number[] = []; for (let i = 0; i < n; i++) { const pi = closed ? (i + segs - 1) % segs : Math.max(0, i - 1), qi = closed ? i % segs : Math.min(segs - 1, i); const cr = dx[pi] * dy[qi] - dy[pi] * dx[qi], dt = dx[pi] * dx[qi] + dy[pi] * dy[qi]; const a = Math.atan2(cr, dt); ang.push(a); const h = Math.abs(a) > hard; hrd.push(h); const n0: Pt = [dy[pi], -dx[pi]], n1: Pt = [dy[qi], -dx[qi]]; if (h) { ni.push(n0); no.push(n1); } else { const x = n0[0] + n1[0], y = n0[1] + n1[1], l = Math.hypot(x, y) || 1; ni.push([x / l, y / l]); no.push([x / l, y / l]); }
    const p = src[i], nn = [ni[i][0] + no[i][0], ni[i][1] + no[i][1]]; const nl = Math.hypot(nn[0], nn[1]) || 1; const chord = (w: number) => { const a0 = at(S[Math.min(i, segs)] - w), a1 = at(S[Math.min(i, segs)] + w); return (((a0[0] + a1[0]) / 2 - p[0]) * nn[0] + ((a0[1] + a1[1]) / 2 - p[1]) * nn[1]) / nl / w; }; const f = -chord(0.035), g = chord(0.2); E.push(Math.min(1, Math.max(0, f * 2.4))); Cv.push(Math.min(1, Math.max(0, g * 1.5))); }
  // choose a start for closed outlines at the sharpest feature
  let st = 0; if (closed) { let b = -1; for (let i = 0; i < n; i++) if (Math.abs(ang[i]) > b) { b = Math.abs(ang[i]); st = i; } } const idx = (k: number) => (closed ? (st + k) % n : k); const m = closed ? n + 1 : n;
  const keep = new Uint8Array(m); keep[0] = keep[m - 1] = 1; const cuts = [0]; for (let k = 1; k < m - 1; k++) if (hrd[idx(k)]) { keep[k] = 1; cuts.push(k); } cuts.push(m - 1); const stack: [number, number][] = []; for (let c = 0; c + 1 < cuts.length; c++) stack.push([cuts[c], cuts[c + 1]]);
  while (stack.length) { const [a, b] = stack.pop()!; if (b - a < 2) continue; const A = src[idx(a)], B = src[idx(b)]; const ex = B[0] - A[0], ey = B[1] - A[1], el = Math.hypot(ex, ey); let bd = -1, bi = -1; for (let k = a + 1; k < b; k++) { const p = src[idx(k)]; const d = el < 1e-6 ? Math.hypot(p[0] - A[0], p[1] - A[1]) : Math.abs((p[0] - A[0]) * ey - (p[1] - A[1]) * ex) / el; if (d > bd) { bd = d; bi = k; } } if (bd > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); } }
  const P: Prof = { n: 0, x: [], y: [], nx: [], ny: [], s: [], l: [], e: [], c: [], brk: [], closed, len, ll: 0 }; let ll = 0, last = -1; const push = (i: number, nn: Pt, s: number, brk: boolean) => { P.x.push(src[i][0]); P.y.push(src[i][1]); P.nx.push(nn[0]); P.ny.push(nn[1]); P.s.push(s); P.l.push(ll); P.e.push(E[i]); P.c.push(Cv[i]); P.brk.push(brk); P.n++; };
  let acc = 0, s0 = 0; for (let k = 0; k < m; k++) { const i = idx(k); if (k > 0) { const j = idx(k - 1); const l = ln[closed ? j % segs : k - 1]; ll += l; s0 += l; acc = Math.abs(ang[i]); if (k < m - 1) ll += acc * turn; } if (!keep[k]) continue; if (hrd[i] && k > 0 && k < m - 1) { push(i, ni[i], s0, false); push(i, no[i], s0, true); } else push(i, k === 0 ? no[i] : k === m - 1 ? ni[i] : ni[i], s0, false); last = k; } void last; P.ll = ll; for (let i = 0; i < P.n; i++) P.l[i] /= ll || 1; return P;
}

/* ----------------------------------------------------------------- sweeps */
export interface Frame { o: V3; x: V3; y: V3; /** metres along the path */ s: number; /** offset along the profile normal and its slope d(offset)/ds */ d?: number; dd?: number; /** tangent */ t?: V3; k?: number }
export interface SweepOpts { mat: number; chart?: string; lw?: number; lh?: number; /** window of the chart covered by this sweep */ l0?: number; l1?: number; aux?: number | ((s: number, i: number) => number); wob?: number; chip?: number; uvs?: number; seed?: number; cut?: [number, number] }
/** default lightmap density, texels per metre */
export const LM = { along: 1.6, across: 5.0 };

function jitter(g: Geo, x: number, y: number, z: number, e: number, wob: number, chip: number, seed: number) { if (g.lod > 0) return 0; let d = 0; if (wob) d += wob * (0.7 * noise3(x * 1.9 + seed, y * 1.9, z * 1.9) + 0.3 * noise3(x * 7.1 + seed, y * 7.1, z * 7.1)); if (chip && e > 0.25) { const c = noise3(x * 3.3 + seed * 1.7, y * 3.3 + 11, z * 3.3); const f = noise3(x * 13.1 + 5, y * 13.1, z * 13.1 + seed); const k = Math.max(0, c * 0.75 + f * 0.45 - 0.42); d -= chip * Math.min(1, k * 3.2) * (e - 0.2); } return d; }

/** Sweeps a profile along frames. Profile x/y map to the frame's x/y axes. */
export function sweep(g: Geo, p: Prof, f: Frame[], o: SweepOpts) {
  const total = f[f.length - 1].s - f[0].s || 1; const ch = g.charts.get(o.chart ?? 'c' + g.charts.list.length, o.lw ?? Math.max(6, Math.ceil(p.ll * LM.across) + 3), o.lh ?? Math.max(4, Math.ceil(total * LM.along) + 3)); const l0 = o.l0 ?? 0, l1 = o.l1 ?? 1; const base = g.n; const wob = o.wob ?? 0, chip = o.chip ?? 0, seed = o.seed ?? 0;
  for (let j = 0; j < f.length; j++) { const F = f[j], d = F.d ?? 0, k = F.k ?? 1; const T: V3 = F.t ?? [F.x[1] * F.y[2] - F.x[2] * F.y[1], F.x[2] * F.y[0] - F.x[0] * F.y[2], F.x[0] * F.y[1] - F.x[1] * F.y[0]]; const lv = l0 + (l1 - l0) * ((F.s - f[0].s) / total);
    for (let i = 0; i < p.n; i++) { const px = p.x[i] * k + p.nx[i] * d, py = p.y[i] * k + p.ny[i] * d; let nx = F.x[0] * p.nx[i] + F.y[0] * p.ny[i], ny = F.x[1] * p.nx[i] + F.y[1] * p.ny[i], nz = F.x[2] * p.nx[i] + F.y[2] * p.ny[i]; let X = F.o[0] + F.x[0] * px + F.y[0] * py, Y = F.o[1] + F.x[1] * px + F.y[1] * py, Z = F.o[2] + F.x[2] * px + F.y[2] * py; if (F.dd) { nx -= T[0] * F.dd; ny -= T[1] * F.dd; nz -= T[2] * F.dd; } if (wob || chip) { const q = jitter(g, X, Y, Z, p.e[i], wob, chip, seed); X += nx * q; Y += ny * q; Z += nz * q; } g.v(X, Y, Z, nx, ny, nz, p.s[i] * (o.uvs ?? 1), F.s * (o.uvs ?? 1), ch.id, p.l[i], lv, o.mat, p.e[i], p.c[i], typeof o.aux === 'function' ? o.aux(F.s, i) : o.aux ?? 0); } }
  for (let j = 0; j + 1 < f.length; j++) for (let i = 0; i + 1 < p.n; i++) { if (p.brk[i + 1]) continue; const a = base + j * p.n + i; g.q(a, a + 1, a + 1 + p.n, a + p.n); }
  return ch;
}
/** tensor product of a plan outline and a vertical profile (x = offset along the outline normal, y = height) */
export function loft(g: Geo, p: Prof, v: Prof, o: SweepOpts & { cx?: number; cz?: number; k?: number }) {
  const ch = g.charts.get(o.chart ?? 'c' + g.charts.list.length, o.lw ?? Math.max(6, Math.ceil(p.ll * LM.across) + 3), o.lh ?? Math.max(4, Math.ceil(v.ll * LM.across) + 3)); const base = g.n, k = o.k ?? 1, l0 = o.l0 ?? 0, l1 = o.l1 ?? 1;
  for (let j = 0; j < v.n; j++) for (let i = 0; i < p.n; i++) { const d = v.x[j]; const X = (o.cx ?? 0) + p.x[i] * k + p.nx[i] * d, Z = (o.cz ?? 0) + p.y[i] * k + p.ny[i] * d; let Y = v.y[j]; let nx = p.nx[i] * v.nx[j], ny = v.ny[j], nz = p.ny[i] * v.nx[j]; const e = Math.max(p.e[i] * 0.6, v.e[j]); let q = 0; if (o.wob || o.chip) q = jitter(g, X, Y, Z, e, o.wob ?? 0, o.chip ?? 0, o.seed ?? 0); g.v(X + nx * q, Y + ny * q, Z + nz * q, nx, ny, nz, p.s[i], v.s[j] + v.y[0], ch.id, p.l[i], l0 + (l1 - l0) * v.l[j], o.mat, e, Math.max(p.c[i], v.c[j]), typeof o.aux === 'function' ? o.aux(v.y[j], i) : o.aux ?? 0); }
  for (let j = 0; j + 1 < v.n; j++) { if (v.brk[j + 1]) continue; for (let i = 0; i + 1 < p.n; i++) { if (p.brk[i + 1]) continue; const a = base + j * p.n + i; g.q(a, a + 1, a + 1 + p.n, a + p.n); } } return ch;
}
/** vertical frames at the given heights; profile x,y -> world x,z */
export function vframes(ys: number[], o: { x?: number; z?: number; d?: (y: number) => number } = {}): Frame[] { return ys.map(y => { const e = 0.004; const d = o.d ? o.d(y) : 0; const dd = o.d ? (o.d(y + e) - o.d(y - e)) / (2 * e) : 0; return { o: [o.x ?? 0, y, o.z ?? 0], x: [1, 0, 0], y: [0, 0, 1], t: [0, 1, 0], s: y, d, dd } as Frame; }); }
/** evenly spaced values, `per` metres apart */
export function span(a: number, b: number, per: number): number[] { const n = Math.max(1, Math.round(Math.abs(b - a) / per)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); }

export interface ArchPlane { /** springing centre */ o: V3; /** horizontal in-plane axis */ w: V3; /** depth axis (profile y) */ d: V3; up?: V3 }
/**
 * Pointed (two-centred) arch moulding with vertical legs. Profile x = distance outward from the opening,
 * profile y = depth. Every profile point runs on its own concentric arc, so the apex mitres perfectly.
 */
export function archSweep(g: Geo, p: Prof, pl: ArchPlane, a: number, rise: number, leg: number, seg: number, o: SweepOpts & { half?: 0 | 1 | 2; legSeg?: number }) {
  const R = (rise * rise + a * a) / (2 * a), up = pl.up ?? [0, 1, 0]; const thA = Math.acos((R - a) / R); const arcL = R * thA, total = (leg + arcL) * 2; const ch = g.charts.get(o.chart ?? 'c' + g.charts.list.length, o.lw ?? Math.max(6, Math.ceil(p.ll * LM.across) + 3), o.lh ?? Math.max(6, Math.ceil(total * LM.along) + 3));
  const rows: { side: number; leg: number; t: number; s: number }[][] = [[], []]; const lg = leg > 0 ? span(0, leg, o.legSeg ?? (g.lod ? 100 : 100)) : [0]; const wob = o.wob ?? 0, chip = o.chip ?? 0, seed = o.seed ?? 0;
  for (const y of lg) if (leg > 0 && y < leg) rows[0].push({ side: -1, leg: leg - y, t: 0, s: y }); for (let i = 0; i <= seg; i++) rows[0].push({ side: -1, leg: 0, t: i / seg, s: leg + (arcL * i) / seg }); for (const r of rows[0]) rows[1].push({ ...r, side: 1, s: total - r.s });
  for (let h = 0; h < 2; h++) { if (o.half !== undefined && o.half !== 2 && o.half !== h) continue; const base = g.n; const RR = rows[h];
    for (const r of RR) for (let i = 0; i < p.n; i++) { const rad = R + p.x[i]; const thM = Math.acos(Math.min(1, (R - a) / rad)); const th = r.t * thM; const cx = R - a; const W = r.side * (Math.cos(th) * rad - cx), H = r.leg > 0 ? -r.leg : Math.sin(th) * rad; const c = r.leg > 0 ? 1 : Math.cos(th), s = r.leg > 0 ? 0 : Math.sin(th); const nw = r.side * c * p.nx[i], nh = s * p.nx[i], nd = p.ny[i]; let X = pl.o[0] + pl.w[0] * W + up[0] * H + pl.d[0] * p.y[i], Y = pl.o[1] + pl.w[1] * W + up[1] * H + pl.d[1] * p.y[i], Z = pl.o[2] + pl.w[2] * W + up[2] * H + pl.d[2] * p.y[i]; const nx = pl.w[0] * nw + up[0] * nh + pl.d[0] * nd, ny = pl.w[1] * nw + up[1] * nh + pl.d[1] * nd, nz = pl.w[2] * nw + up[2] * nh + pl.d[2] * nd; if (wob || chip) { const q = jitter(g, X, Y, Z, p.e[i], wob, chip, seed); X += nx * q; Y += ny * q; Z += nz * q; } g.v(X, Y, Z, nx, ny, nz, p.s[i], r.s, ch.id, p.l[i], r.s / total, o.mat, p.e[i], p.c[i], typeof o.aux === 'function' ? o.aux(r.s, i) : o.aux ?? 0); }
    for (let j = 0; j + 1 < RR.length; j++) for (let i = 0; i + 1 < p.n; i++) { if (p.brk[i + 1]) continue; const q = base + j * p.n + i; g.q(q, q + 1, q + 1 + p.n, q + p.n); } }
  return ch;
}

/** Parametric patch. f(u,v) returns a point; normals by finite differences, `flip` turns them around. */
export function patch(g: Geo, nu: number, nv: number, f: (u: number, v: number) => V3, o: { mat: number; chart?: string; lw: number; lh: number; flip?: boolean; uv?: (p: V3, u: number, v: number) => Pt; aux?: number | ((u: number, v: number) => number); edge?: (u: number, v: number) => number; cav?: (u: number, v: number) => number; us?: number[]; vs?: number[]; nrm?: V3; wob?: number; chip?: number }) {
  const ch = g.charts.get(o.chart ?? 'c' + g.charts.list.length, o.lw, o.lh); const base = g.n; const U = o.us ?? Array.from({ length: nu + 1 }, (_, i) => i / nu), W = o.vs ?? Array.from({ length: nv + 1 }, (_, i) => i / nv); const e = 1e-3, sg = o.flip ? -1 : 1;
  for (const v of W) for (const u of U) { let p = f(u, v); let N: V3; if (o.nrm) N = o.nrm; else { const u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e); let a = f(u0, v), b = f(u1, v); const c = f(u, v0), d = f(u, v1); let ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2]; if (Math.hypot(ax, ay, az) < 1e-9) { const vv = v < 0.5 ? Math.min(1, v + 0.02) : Math.max(0, v - 0.02); a = f(u0, vv); b = f(u1, vv); ax = b[0] - a[0]; ay = b[1] - a[1]; az = b[2] - a[2]; } const bx = d[0] - c[0], by = d[1] - c[1], bz = d[2] - c[2]; N = [(ay * bz - az * by) * sg, (az * bx - ax * bz) * sg, (ax * by - ay * bx) * sg]; const l = Math.hypot(...N) || 1; N = [N[0] / l, N[1] / l, N[2] / l]; } const ed = o.edge ? o.edge(u, v) : 0; if (o.wob || o.chip) { const q = jitter(g, p[0], p[1], p[2], ed, o.wob ?? 0, o.chip ?? 0, 3); p = [p[0] + N[0] * q, p[1] + N[1] * q, p[2] + N[2] * q]; } const t = o.uv ? o.uv(p, u, v) : ([p[2] + p[0] * 0.37, p[1]] as Pt); g.v(p[0], p[1], p[2], N[0], N[1], N[2], t[0], t[1], ch.id, u, v, o.mat, ed, o.cav ? o.cav(u, v) : 0, typeof o.aux === 'function' ? o.aux(u, v) : o.aux ?? 0); }
  const w = U.length; for (let j = 0; j + 1 < W.length; j++) for (let i = 0; i + 1 < w; i++) { const a = base + j * w + i; g.q(a, a + 1, a + 1 + w, a + w); } return ch;
}
/** solid of revolution around an axis; profile x = radius, y = height */
export function lathe(g: Geo, p: Prof, n: number, o: { o?: V3; ax?: V3; bx?: V3; by?: V3; mat: number; chart?: string; lw?: number; lh?: number; sx?: number; sz?: number; borrow?: { chart: number; u: number; v: number }; aux?: number; arc?: [number, number]; ribs?: (a: number, y: number) => number }) {
  const O = o.o ?? [0, 0, 0], Y = o.ax ?? [0, 1, 0], X = o.bx ?? [1, 0, 0], Z = o.by ?? [0, 0, 1]; let R = 0; for (const x of p.x) R = Math.max(R, Math.abs(x)); const A0 = o.arc?.[0] ?? 0, A1 = o.arc?.[1] ?? Math.PI * 2; const ch = o.borrow ? null : g.charts.get(o.chart ?? 'c' + g.charts.list.length, o.lw ?? Math.max(6, Math.ceil(R * (A1 - A0) * 4) + 3), o.lh ?? Math.max(4, Math.ceil(p.ll * LM.across) + 3)); const base = g.n, sx = o.sx ?? 1, sz = o.sz ?? 1;
  for (let j = 0; j <= n; j++) { const a = A0 + ((A1 - A0) * j) / n, c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < p.n; i++) { let r = p.x[i]; if (o.ribs) r *= o.ribs(a, p.y[i]); const x = c * r * sx, z = s * r * sz, y = p.y[i]; const nx = (c * p.nx[i]) / sx, nz = (s * p.nx[i]) / sz, ny = p.ny[i]; g.v(O[0] + X[0] * x + Y[0] * y + Z[0] * z, O[1] + X[1] * x + Y[1] * y + Z[1] * z, O[2] + X[2] * x + Y[2] * y + Z[2] * z, X[0] * nx + Y[0] * ny + Z[0] * nz, X[1] * nx + Y[1] * ny + Z[1] * nz, X[2] * nx + Y[2] * ny + Z[2] * nz, a * R, p.s[i], ch ? ch.id : o.borrow!.chart, ch ? j / n : o.borrow!.u, ch ? p.l[i] : o.borrow!.v, o.mat, p.e[i], p.c[i], o.aux ?? 0); } }
  for (let j = 0; j < n; j++) for (let i = 0; i + 1 < p.n; i++) { if (p.brk[i + 1]) continue; const a = base + j * p.n + i; g.q(a, a + 1, a + 1 + p.n, a + p.n); }
}
/** frames along a curve lying in a plane with normal `d`; frame x points to the curve's outer side */
export function curveFrames(pts: V3[], d: V3, closed = false): Frame[] {
  const n = pts.length; const f: Frame[] = []; let s = 0; const m = closed ? n + 1 : n; for (let k = 0; k < m; k++) { const i = k % n; const a = pts[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]; let t: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = [t[0] / l, t[1] / l, t[2] / l]; const x: V3 = [t[1] * d[2] - t[2] * d[1], t[2] * d[0] - t[0] * d[2], t[0] * d[1] - t[1] * d[0]]; if (k) { const q = pts[(k - 1) % n], r = pts[i]; s += Math.hypot(r[0] - q[0], r[1] - q[1], r[2] - q[2]); }
    // mitre: widen the section where the curve bends sharply
    let kk = 1; if (closed || (k > 0 && k < n - 1)) { const q = pts[closed ? (i + n - 1) % n : i - 1], r = pts[i], w = pts[(i + 1) % n]; const u: V3 = [r[0] - q[0], r[1] - q[1], r[2] - q[2]], v: V3 = [w[0] - r[0], w[1] - r[1], w[2] - r[2]]; const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) || 1) * (Math.hypot(...v) || 1)); kk = 1 / Math.sqrt(Math.max(0.3, (1 + c) / 2)); } f.push({ o: pts[i], x: [x[0] * kk, x[1] * kk, x[2] * kk], y: d, t, s }); } return f;
}
/** box with bevelled edges, borrowing or owning a chart */
export function box(g: Geo, c: V3, h: V3, o: { mat: number; chart: string; bev?: number; lw?: number; lh?: number; ax?: V3; az?: V3; aux?: number }) {
  const X = o.ax ?? [1, 0, 0], Z = o.az ?? [0, 0, 1], Y: V3 = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]]; const r = Math.min(o.bev ?? 0.02, ...h.map(q => q * 0.45)); const pr = profile(bevel([[-h[0], -h[2]], [h[0], -h[2]], [h[0], h[2]], [-h[0], h[2]]], r, true), { closed: true, lod: g.lod }); const at = (x: number, y: number, z: number): V3 => [c[0] + X[0] * x + Y[0] * y + Z[0] * z, c[1] + X[1] * x + Y[1] * y + Z[1] * z, c[2] + X[2] * x + Y[2] * y + Z[2] * z];
  const F = (y: number, d: number): Frame => ({ o: at(0, y, 0), x: X, y: Z, s: y, d, t: Y }); const fr = g.lod < 2 ? [F(-h[1], -r), F(-h[1] + r, 0), F(h[1] - r, 0), F(h[1], -r)] : [F(-h[1], 0), F(h[1], 0)]; sweep(g, pr, fr, { mat: o.mat, chart: o.chart, lw: o.lw, lh: o.lh, aux: o.aux, l0: 0.12, l1: 0.88 }); const ch = g.charts.find(o.chart);
  for (const s of [-1, 1]) { const b = g.n; const k = g.lod < 2 ? r : 0; for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = at(sx * (h[0] - k), s * h[1], sz * (h[2] - k)); g.v(p[0], p[1], p[2], Y[0] * s, Y[1] * s, Y[2] * s, sx * h[0], sz * h[2], ch.id, (sx + 1) / 2, s > 0 ? 0.94 + 0.06 * ((sz + 1) / 2) : 0.06 * ((sz + 1) / 2), o.mat, 0.4, 0, o.aux ?? 0); } g.q(b, b + 1, b + 2, b + 3); }
}
