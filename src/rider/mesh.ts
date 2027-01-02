import * as THREE from 'three';
import { inflate, loadBytes } from '../core/bytes';

/** Material ids, in step with `enum Mat` in tools/rider/kit.h */
export const MAT = { SUIT: 0, OBSIDIAN: 1, CERAMIC: 2, MANTLE: 3, TROUSER: 4, LINEN: 5, HAND: 6, MASK: 7, BOOT: 8, GOLD: 9, LINING: 10, SASH: 11 };
export const NB = 57;

/** A point of the garment that cloth is sewn to: bind position, normal and skin weights. */
export interface Pin { p: THREE.Vector3; n: THREE.Vector3; b: number[]; w: number[] }
export interface RiderMesh { geo: THREE.BufferGeometry; bind: THREE.Vector3[]; parent: Int32Array; tris: number; /** `rows` x `n` places on the blanket over his left shoulder, from the neckline outwards, each row from the front of the shoulder over the back to the right shoulder */ pins(n: number, rows: number): Pin[] }

/**
 * Reads public/rider/*.bin, written by tools/rider/sculpt.cpp: raw deflate of
 * header, skeleton, then attribute streams (structure of arrays) and the index.
 */
export async function loadRider(url: string): Promise<RiderMesh> {
  const buf = await inflate(await loadBytes(url), 'deflate-raw');
  const head = new Uint32Array(buf, 0, 4); if (head[0] !== 0x3152444c || head[3] !== NB) throw new Error('rider mesh: unknown format, rebuild with tools/rider/build.sh');
  const n = head[1], nt = head[2]; const box = new Float32Array(buf, 16, 6); const lo = box.subarray(0, 3), ex = box.subarray(3, 6);
  const bones = new Float32Array(buf, 40, NB * 4), bonesI = new Int32Array(buf, 40, NB * 4); const bind: THREE.Vector3[] = [], parent = new Int32Array(NB);
  for (let i = 0; i < NB; i++) { bind.push(new THREE.Vector3(bones[i * 4], bones[i * 4 + 1], bones[i * 4 + 2])); parent[i] = bonesI[i * 4 + 3]; }
  let o = 40 + NB * 16; const take = <T>(C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }, len: number) => { const a = new C(buf, o, len); o += len * C.BYTES_PER_ELEMENT; return a; };
  const qp = take(Uint16Array, n * 4), qn = take(Int16Array, n * 2), fd = take(Int16Array, n * 4), uv = take(Int16Array, n * 2), bi = take(Uint8Array, n * 4), bw = take(Uint8Array, n * 4), mi = take(Uint8Array, n * 4);
  const index = n < 65536 ? take(Uint16Array, nt * 3) : take(Uint32Array, nt * 3);
  const pos = new Float32Array(n * 3), nrm = new Int16Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = lo[k] + (qp[i * 4 + k] / 65535) * ex[k];
    let x = qn[i * 2] / 32767, y = qn[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y); const t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 32767 / (Math.hypot(x, y, z) || 1); nrm[i * 4] = x * l; nrm[i * 4 + 1] = y * l; nrm[i * 4 + 2] = z * l;
  }
  broaden(n, pos, bi, bw, bind); mendFingers(n, pos, bi, bw, mi, bind); thicken(n, pos, bi, bw, bind); clothe(n, pos, nrm, bi, bw, mi, bind); face(n, pos, nrm, mi);
  /* what lies below the living part of the mantle is never seen: those triangles stay at home */
  const under = (i: number) => { const m = mi[i * 4 + 3], s = fd[i * 4 + 1] / 1e5; if ((m !== MAT.MANTLE && m !== MAT.LINING) || s < 0.055) return false; const th = (fd[i * 4 + 2] / 1e5) * 20; return th > 5.24 || th < 1.98 + 0.34 * (1 - Math.min(1, s / 0.36)); };
  let kept = 0; for (let t = 0; t < nt * 3; t += 3) { const a = index[t], b = index[t + 1], c = index[t + 2]; if (under(a) && under(b) && under(c)) continue; index[kept++] = a; index[kept++] = b; index[kept++] = c; }
  /* the bake left his chest open where the old mantle covered it, and the sky shone through at the collar: a plain dark shirt, a finger under the cuirass, closes it */
  const SU = 24, SV = 8, m0 = SU * (SV + 1), grow = <T extends Float32Array | Int16Array | Uint8Array>(a: T, k: number) => { const b = new (a.constructor as any)((n + m0) * k) as T; b.set(a as any); return b; };
  const gPos = grow(pos, 3), gNrm = grow(nrm, 4), gFd = grow(fd, 4), gUv = grow(uv, 2), gBi = grow(bi, 4), gBw = grow(bw, 4), gMi = grow(mi, 4), ix = new (index.constructor as any)(kept + SU * SV * 6) as Uint16Array; ix.set(index.subarray(0, kept) as Uint16Array);
  { const Y = [1.18, 1.225, 1.27, 1.315, 1.36, 1.405, 1.45, 1.49, 1.525], A = [0.108, 0.122, 0.148, 0.160, 0.166, 0.168, 0.168, 0.150, 0.095], F = [0.078, 0.088, 0.116, 0.132, 0.138, 0.138, 0.130, 0.108, 0.070], K = [-0.105, -0.115, -0.118, -0.119, -0.120, -0.124, -0.126, -0.118, -0.095], e = 2 / 2.7, sp = (x: number) => Math.sign(x) * Math.abs(x) ** e; let q = kept;
    for (let j = 0; j <= SV; j++) for (let i = 0; i < SU; i++) { const o = n + j * SU + i, a = (i / SU) * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a), c = (F[j] + K[j]) / 2, d = (F[j] - K[j]) / 2; gPos.set([sp(sx) * A[j], Y[j], c + sp(cz) * d], o * 3); const l = 32767 / Math.hypot(sx, cz); gNrm.set([sx * l, 0, cz * l, 0], o * 4); gFd.set([30000, 30000, 0, 30000], o * 4); const w = Math.round(255 * Math.min(1, Math.max(0, (Y[j] - 1.17) / 0.11))); gBi.set([3, 2, 0, 0], o * 4); gBw.set([w, 255 - w, 0, 0], o * 4); gMi.set([120, 128, 0, MAT.SUIT], o * 4);
      if (j < SV) { const b = n + j * SU + ((i + 1) % SU), u = o + SU, v = b + SU; ix[q++] = o; ix[q++] = b; ix[q++] = u; ix[q++] = b; ix[q++] = v; ix[q++] = u; } } }
  const geo = new THREE.BufferGeometry(); geo.setIndex(new THREE.BufferAttribute(ix, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(gPos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(gNrm, 4, true));
  geo.setAttribute('aFd', new THREE.BufferAttribute(gFd, 4, true)); geo.setAttribute('aUvm', new THREE.BufferAttribute(gUv, 2, true));
  geo.setAttribute('aBi', new THREE.BufferAttribute(gBi, 4)); geo.setAttribute('aBw', new THREE.BufferAttribute(gBw, 4, true)); geo.setAttribute('aMi', new THREE.BufferAttribute(gMi, 4, true));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 3, 2));

  const pins = (count: number, rows: number): Pin[] => {
    /* the pattern is stored with the garment: metres from the neckline, angle round the neck / 20 (0 back, pi/2 his left, pi front) */
    const id: number[] = [], cs: number[] = [], ct: number[] = []; for (let i = 0; i < n; i++) { if (mi[i * 4 + 3] !== MAT.MANTLE) continue; const s = fd[i * 4 + 1] / 1e5; if (s < -0.1) continue; let th = (fd[i * 4 + 2] / 1e5) * 20; if (th > Math.PI) th -= Math.PI * 2; id.push(i); cs.push(s); ct.push(th); }
    const out: Pin[] = [];
    for (let j = 0; j < rows; j++) for (let k = 0; k < count; k++) {
      const [th, s] = sewn(k / (count - 1), j / (rows - 1)), r = (0.53 + 4.5 * s) / (Math.PI * 2), at = [0, 0, 0, 0], d = [9, 9, 9, 9]; for (let c = 0; c < id.length; c++) { const x = (ct[c] - th) * r, y = cs[c] - s, e = x * x + y * y; if (e >= d[3]) continue; let q = 3; while (q > 0 && d[q - 1] > e) { d[q] = d[q - 1]; at[q] = at[q - 1]; q--; } d[q] = e; at[q] = id[c]; }
      const P = new THREE.Vector3(), N = new THREE.Vector3(), W = new Float32Array(NB); let sum = 0; for (let q = 0; q < 4; q++) { const w = 1 / (d[q] + 2e-6), i = at[q]; sum += w; P.x += pos[i * 3] * w; P.y += pos[i * 3 + 1] * w; P.z += pos[i * 3 + 2] * w; N.x += (nrm[i * 4] / 32767) * w; N.y += (nrm[i * 4 + 1] / 32767) * w; N.z += (nrm[i * 4 + 2] / 32767) * w; for (let e = 0; e < 4; e++) W[bi[i * 4 + e]] += (bw[i * 4 + e] / 255) * w; }
      P.divideScalar(sum); N.normalize(); const b = [...W.keys()].filter(e => W[e] > 0).sort((x, y) => W[y] - W[x]).slice(0, 4), t = b.reduce((x, e) => x + W[e], 0) || 1; out.push({ p: P, n: N, b, w: b.map(e => W[e] / t) });
    }
    /* the sheet lies over the folds below it, it does not follow every one of them */
    for (let it = 0; it < 5; it++) { const c = out.map(q => q.p.clone()), m = out.map(q => q.n.clone()); for (let j = 0; j < rows; j++) for (let k = 1; k < count - 1; k++) { const o = j * count + k; for (const [v, w] of [[out[o].p, c], [out[o].n, m]] as const) v.copy(w[o]).multiplyScalar(0.5).addScaledVector(w[o - 1], 0.25).addScaledVector(w[o + 1], 0.25); out[o].n.normalize(); } }
    return out;
  };
  return { geo, bind, parent, tris: ix.length / 3, pins };
}

/** how far the blanket reaches from the neckline, by angle: MLEN in tools/rider/kit.h */
const MLEN = [[0, 0.255], [0.6, 0.335], [1.15, 0.375], [1.7, 0.380], [2.25, 0.350], [2.75, 0.285], [3.2, 0.205], [3.6, 0.130], [4.0, 0.095], [4.55, 0.078], [5.1, 0.085], [5.6, 0.125], [5.95, 0.185]];
const reach = (th: number) => { const T = Math.PI * 2, n = MLEN.length; th = ((th % T) + T) % T; let i = 0; while (i < n - 1 && th >= MLEN[i + 1][0]) i++; const a = MLEN[i][0], b = i + 1 < n ? MLEN[i + 1][0] : T, t = (th - a) / (b - a), v = (k: number) => MLEN[((k % n) + n) % n][1], p0 = v(i - 1), p1 = v(i), p2 = v(i + 1), p3 = v(i + 2); return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); };
/** The part of the mantle that is sewn on: u 0 its front edge .. 1 its back edge, t 0 neckline .. 1 where it leaves him. Its back edge runs along the blanket's own hem, from the right shoulder down to the middle of the back. Angle and metres from the neckline; the fragments of the baked cloth below it are left out in body.ts (r_under) */
export const SEAM = { front: [2.42, 2.02], back: [-1.20, -0.02] };
function sewn(u: number, t: number): [number, number] { const f = SEAM.front[0] + (SEAM.front[1] - SEAM.front[0]) * t, b = SEAM.back[0] + (SEAM.back[1] - SEAM.back[0]) * t, th = f + (b - f) * u, x = Math.max(0, (u - 0.72) / 0.28), top = 0.030 + (reach(SEAM.back[0]) - 0.004 - 0.030) * x * x * (3 - 2 * x), T = SEAM.front[1] + (SEAM.back[1] - SEAM.front[1]) * u, low = reach(T) * (0.90 + 0.09 * x * x * (3 - 2 * x)); const s = top + (low - top) * t; return [th, Math.min(s, reach(th) - 0.003)]; }

/** His shoulders are two fingers wider on each side: both arms, with everything that hangs on them, move out from the collarbone. Before all the rest, for the skeleton moves with them */
const WIDE = 0.024;
function broaden(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, bind: THREE.Vector3[]) { const arm = (b: number) => (b >= 7 && b <= 21 ? 1 : b >= 23 && b <= 37 ? -1 : 0); for (let i = 0; i < n; i++) { let d = 0; for (let k = 0; k < 4; k++) d += (arm(bi[i * 4 + k]) * bw[i * 4 + k]) / 255; pos[i * 3] += d * WIDE; } bind.forEach((b, i) => { b.x += arm(i) * WIDE; }); }
/** From afar he must be a man in heavy clothes, no statuette: sleeves, a trunk without a waist, a sash as thick as a wrist, full hips, boots and wraps that carry him */
function clothe(n: number, pos: Float32Array, nrm: Int16Array, bi: Uint8Array, bw: Uint8Array, mi: Uint8Array, bind: THREE.Vector3[]) {
  const st = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < n; i++) { const m = mi[i * 4 + 3], k = i * 3, x = pos[k], y = pos[k + 1], z = pos[k + 2], X = Math.abs(x); if (m === MAT.MANTLE || m === MAT.LINING || m === MAT.MASK || m === MAT.GOLD || m === MAT.HAND) continue; let up = 0, top = 0; for (let q = 0; q < 4; q++) { const b = bi[i * 4 + q] % 16, w = bw[i * 4 + q] / 255; if (bi[i * 4 + q] >= 7 && bi[i * 4 + q] < 38 && (b === 7 || b === 8)) up += w; if (bi[i * 4 + q] < 7 || bi[i * 4 + q] === 22) top += w; }
    if (up > 0.02) { /* the sleeve: full at the shoulder, fullest above the elbow, gathered there */ const s = x < 0 ? 16 : 0, a = bind[7 + s], b = bind[9 + s], ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, l2 = ux * ux + uy * uy + uz * uz, t = ((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / l2, dx = x - a.x - ux * t, dy = y - a.y - uy * t, dz = z - a.z - uz * t, l = Math.hypot(dx, dy, dz) || 1, o = up * (0.014 + 0.016 * st(0.1, 0.7, t)) * (1 - st(0.86, 1.0, t)) * (1 + 0.22 * Math.sin(Math.atan2(dy, dz) * 4 + t * 9)); pos[k] += (dx / l) * o; pos[k + 1] += (dy / l) * o; pos[k + 2] += (dz / l) * o; }
    if (m === MAT.SASH) { const c = y - 1.058; pos[k] += (x / (Math.hypot(x, z) || 1)) * 0.026; pos[k + 2] += (z / (Math.hypot(x, z) || 1)) * 0.024; pos[k + 1] += c * 0.42; }
    else if (top > 0.5 && y > 1.04 && y < 1.40 && X < 0.22) { /* no waist */ const w = st(1.04, 1.12, y) * st(1.40, 1.24, y); pos[k] += x * 0.26 * w; pos[k + 2] += (z + 0.01) * 0.16 * w; }
    else if (m === MAT.BOOT) { pos[k] += (nrm[i * 4] / 32767) * 0.009; pos[k + 1] += Math.max(0, nrm[i * 4 + 1] / 32767) * 0.007; pos[k + 2] += (nrm[i * 4 + 2] / 32767) * 0.009; }
    else if (m === MAT.LINEN && y < 0.36) { pos[k] += (nrm[i * 4] / 32767) * 0.013; pos[k + 2] += (nrm[i * 4 + 2] / 32767) * 0.013; } }
}
/** The hood comes forward over his face, most above the brow, so that it lies in shadow; the smooth mask gets brow, nose, lids, mouth and chin (FACE_GLSL has the same numbers for the light); the rings on the knees are ground off. */
function face(n: number, pos: Float32Array, nrm: Int16Array, mi: Uint8Array) {
  const st = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, g = (x: number, s: number) => Math.exp(-(x / s) * (x / s));
  for (let i = 0; i < n; i++) { const m = mi[i * 4 + 3], k = i * 3, X = Math.abs(pos[k]), y = pos[k + 1], z = pos[k + 2];
    if ((m === MAT.MANTLE || m === MAT.LINING) && y > 1.60) { const top = st(1.865, 1.955, y); if (top > 0) { const q = (z - 0.005) / 0.125; pos[k + 1] += top * (0.034 * (1 - q * q) - 0.012) * (1 - 0.6 * Math.min(1, (X / 0.075) ** 2)); } const f = st(0.005, 0.105, z); if (f > 0) { pos[k + 2] += f * (0.016 + 0.034 * st(1.66, 1.88, y)); pos[k + 1] -= f * 0.010 * st(1.84, 1.95, y); } }
    else if (m === MAT.MASK) { const t = Math.min(1, Math.max(0, (1.806 - y) / 0.06)); let h = 0.0062 * g(y - 1.8085 + 1.9 * X * X, 0.0085) * st(0.066, 0.030, X) - 0.0098 * g(X - 0.0305, 0.0165) * g(y - 1.788, 0.0125); const q = 1 - ((X - 0.03) / 0.0165) ** 2 - ((y - 1.7855) / 0.0098) ** 2; if (q > 0) h += 0.0078 * Math.sqrt(q);
      h += 0.0185 * t * st(1.7365, 1.7435, y) * g(X, 0.0058 + 0.0052 * t) * st(1.826, 1.80, y) + 0.0058 * g(X - 0.0105, 0.005) * g(y - 1.7455, 0.0052) + 0.0045 * g(X - 0.045, 0.018) * g(y - 1.762, 0.015) + 0.0052 * g(y - 1.7195 + 45 * X * X, 0.004) * g(X, 0.019) + 0.0064 * g(y - 1.7075, 0.0046) * g(X, 0.0165) + 0.006 * g(y - 1.683, 0.01) * g(X, 0.017); pos[k + 2] += h - 0.004; }
    /* bound in cloth he has a chest, not a relief of muscles */
    else if (m === MAT.OBSIDIAN && y > 1.08 && y < 1.52 && X < 0.175) { const w = 0.78 * st(1.08, 1.14, y) * st(1.52, 1.44, y) * st(0.175, 0.145, X), ex = pos[k] / 0.030, ez = (z - 0.01) / 0.017, l = Math.hypot(ex, ez) || 1, x1 = (nrm[i * 4] / 32767) * (1 - w) + (ex / l) * w, y1 = (nrm[i * 4 + 1] / 32767) * (1 - w) + 0.05 * w, z1 = (nrm[i * 4 + 2] / 32767) * (1 - w) + (ez / l) * w, L = 32767 / (Math.hypot(x1, y1, z1) || 1); nrm[i * 4] = x1 * L; nrm[i * 4 + 1] = y1 * L; nrm[i * 4 + 2] = z1 * L; mi[i * 4] += (215 - mi[i * 4]) * w * 0.8; }
    /* his trousers are cloth, not a second skin: wide at the thigh, full above the wraps, drawn in long soft folds */
    else if (m === MAT.TROUSER) { const a = Math.atan2(z + 0.01, X - 0.10), b = 0.024 * st(1.06, 0.96, y) + 0.016 * Math.exp(-(((y - 0.70) / 0.15) ** 2)) + 0.030 * Math.exp(-(((y - 0.385) / 0.06) ** 2)), f = (0.5 + 0.5 * Math.sin(a * 5 + y * 13 + 1.1 * Math.sin(y * 9 + a * 2))) * 0.016 * st(0.97, 0.80, y) * st(0.29, 0.37, y), o = (b + f) * st(0.285, 0.345, y); pos[k] += (nrm[i * 4] / 32767) * o; pos[k + 2] += (nrm[i * 4 + 2] / 32767) * o; pos[k + 1] -= 0.25 * b * st(0.30, 0.36, y) * st(0.50, 0.42, y); }
    else if (m === MAT.CERAMIC && y > 0.44 && y < 0.62 && X < 0.22) { const dx = X - 0.112, dy = y - 0.53, dz = z + 0.015, l = Math.hypot(dx, dy, dz) || 1, s = pos[k] < 0 ? -1 : 1; if (z > 0) { const x1 = nrm[i * 4] / 32767 * 0.25 + 0.75 * s * dx / l, y1 = nrm[i * 4 + 1] / 32767 * 0.25 + 0.75 * dy / l, z1 = nrm[i * 4 + 2] / 32767 * 0.25 + 0.75 * dz / l, L = 32767 / (Math.hypot(x1, y1, z1) || 1); nrm[i * 4] = x1 * L; nrm[i * 4 + 1] = y1 * L; nrm[i * 4 + 2] = z1 * L; } } }
}
/** At a hundred and fifty pixels an arm of true measure is a wire. Forearms and wrists a fifth thicker, fingers a third, each round its own bone; joints keep their place, so nothing in the pose changes. */
function thicken(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, bind: THREE.Vector3[]) {
  /* bone: from where, to where, how much thicker */ const seg = new Map<number, [THREE.Vector3, THREE.Vector3, number]>(); for (const o of [0, 16]) { const b = (i: number) => bind[i + o]; seg.set(9 + o, [b(9), b(11), 0.22]); seg.set(10 + o, [b(9), b(11), 0.22]); seg.set(11 + o, [b(9), b(11), 0.10]); for (const f of [12, 14, 16, 18, 20]) { const a = b(f), c = b(f + 1), e = c.clone().multiplyScalar(2).sub(a); seg.set(f + o, [a, c, 0.24]); seg.set(f + 1 + o, [c, e, 0.33]); } }
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let dx = 0, dy = 0, dz = 0; for (let k = 0; k < 4; k++) { const w = bw[i * 4 + k] / 255, S = w > 0.01 ? seg.get(bi[i * 4 + k]) : undefined; if (!S) continue; const [a, b, g] = S, ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, l2 = ux * ux + uy * uy + uz * uz || 1, t = ((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / l2; /* no step at the elbow, none at the palm */ const j = bi[i * 4 + k] % 16 > 11 || bi[i * 4 + k] === 28, f = g * w * (j ? 1 : Math.min(1, Math.max(0, t * 4)) * (t > 1 ? Math.max(0, 1 - (t - 1) * 5) : 1)); dx += (x - a.x - ux * t) * f; dy += (y - a.y - uy * t) * f; dz += (z - a.z - uz * t) * f; } pos[i * 3] = x + dx; pos[i * 3 + 1] = y + dy; pos[i * 3 + 2] = z + dz; }
}
/** The first export gave every fingertip below one metre to the pelvis (fixed in kit.h, kept here for meshes baked before): hand it to the nearest finger. */
function mendFingers(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, mi: Uint8Array, bind: THREE.Vector3[]) {
  for (let i = 0; i < n; i++) { if (mi[i * 4 + 3] !== MAT.HAND) continue; let lost = 0; for (let k = 0; k < 4; k++) if (bi[i * 4 + k] < 6) lost += bw[i * 4 + k]; if (lost < 3) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], o = x < 0 ? 16 : 0; let best = 1e9, b = 15; for (const j of [13, 15, 17, 19, 21]) { const p = bind[j + o], q = bind[j - 1 + o]; /* distance to the last phalanx, continued beyond its joint */ const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, l = Math.hypot(dx, dy, dz) || 1; const t = Math.min(0.05, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy + (z - p.z) * dz) / l)); const d = Math.hypot(x - p.x - (dx / l) * t, y - p.y - (dy / l) * t, z - p.z - (dz / l) * t); if (d < best) { best = d; b = j + o; } } bi.set([b, 0, 0, 0], i * 4); bw.set([255, 0, 0, 0], i * 4); }
}
