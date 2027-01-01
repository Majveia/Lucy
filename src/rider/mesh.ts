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
  mendFingers(n, pos, bi, bw, mi, bind); thicken(n, pos, bi, bw, bind);
  /* what lies below the living part of the mantle is never seen: those triangles stay at home */
  const under = (i: number) => { const m = mi[i * 4 + 3], s = fd[i * 4 + 1] / 1e5; if ((m !== MAT.MANTLE && m !== MAT.LINING) || s < 0.055) return false; const th = (fd[i * 4 + 2] / 1e5) * 20; return th > 5.24 || th < 1.98 + 0.34 * (1 - Math.min(1, s / 0.36)); };
  let kept = 0; for (let t = 0; t < nt * 3; t += 3) { const a = index[t], b = index[t + 1], c = index[t + 2]; if (under(a) && under(b) && under(c)) continue; index[kept++] = a; index[kept++] = b; index[kept++] = c; }
  const geo = new THREE.BufferGeometry(); geo.setIndex(new THREE.BufferAttribute(index.slice(0, kept) as Uint16Array, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
  geo.setAttribute('aFd', new THREE.BufferAttribute(fd, 4, true)); geo.setAttribute('aUvm', new THREE.BufferAttribute(uv, 2, true));
  geo.setAttribute('aBi', new THREE.BufferAttribute(bi, 4)); geo.setAttribute('aBw', new THREE.BufferAttribute(bw, 4, true)); geo.setAttribute('aMi', new THREE.BufferAttribute(mi, 4, true));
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
  return { geo, bind, parent, tris: kept / 3, pins };
}

/** how far the blanket reaches from the neckline, by angle: MLEN in tools/rider/kit.h */
const MLEN = [[0, 0.255], [0.6, 0.335], [1.15, 0.375], [1.7, 0.380], [2.25, 0.350], [2.75, 0.285], [3.2, 0.205], [3.6, 0.130], [4.0, 0.095], [4.55, 0.078], [5.1, 0.085], [5.6, 0.125], [5.95, 0.185]];
const reach = (th: number) => { const T = Math.PI * 2, n = MLEN.length; th = ((th % T) + T) % T; let i = 0; while (i < n - 1 && th >= MLEN[i + 1][0]) i++; const a = MLEN[i][0], b = i + 1 < n ? MLEN[i + 1][0] : T, t = (th - a) / (b - a), v = (k: number) => MLEN[((k % n) + n) % n][1], p0 = v(i - 1), p1 = v(i), p2 = v(i + 1), p3 = v(i + 2); return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t); };
/** The part of the mantle that is sewn on: u 0 its front edge .. 1 its back edge, t 0 neckline .. 1 where it leaves him. Its back edge runs along the blanket's own hem, from the right shoulder down to the middle of the back. Angle and metres from the neckline; the fragments of the baked cloth below it are left out in body.ts (r_under) */
export const SEAM = { front: [2.42, 2.02], back: [-1.20, -0.02] };
function sewn(u: number, t: number): [number, number] { const f = SEAM.front[0] + (SEAM.front[1] - SEAM.front[0]) * t, b = SEAM.back[0] + (SEAM.back[1] - SEAM.back[0]) * t, th = f + (b - f) * u, x = Math.max(0, (u - 0.72) / 0.28), top = 0.030 + (reach(SEAM.back[0]) - 0.004 - 0.030) * x * x * (3 - 2 * x), T = SEAM.front[1] + (SEAM.back[1] - SEAM.front[1]) * u, low = reach(T) * (0.90 + 0.09 * x * x * (3 - 2 * x)); const s = top + (low - top) * t; return [th, Math.min(s, reach(th) - 0.003)]; }

/** At a hundred and fifty pixels an arm of true measure is a wire. Forearms and wrists a fifth thicker, fingers a third, each round its own bone; joints keep their place, so nothing in the pose changes. */
function thicken(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, bind: THREE.Vector3[]) {
  /* bone: from where, to where, how much thicker */ const seg = new Map<number, [THREE.Vector3, THREE.Vector3, number]>(); for (const o of [0, 16]) { const b = (i: number) => bind[i + o]; seg.set(9 + o, [b(9), b(11), 0.22]); seg.set(10 + o, [b(9), b(11), 0.22]); seg.set(11 + o, [b(9), b(11), 0.10]); for (const f of [12, 14, 16, 18, 20]) { const a = b(f), c = b(f + 1), e = c.clone().multiplyScalar(2).sub(a); seg.set(f + o, [a, c, 0.24]); seg.set(f + 1 + o, [c, e, 0.33]); } }
  for (let i = 0; i < n; i++) { const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; let dx = 0, dy = 0, dz = 0; for (let k = 0; k < 4; k++) { const w = bw[i * 4 + k] / 255, S = w > 0.01 ? seg.get(bi[i * 4 + k]) : undefined; if (!S) continue; const [a, b, g] = S, ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, l2 = ux * ux + uy * uy + uz * uz || 1, t = ((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / l2; /* no step at the elbow, none at the palm */ const j = bi[i * 4 + k] % 16 > 11 || bi[i * 4 + k] === 28, f = g * w * (j ? 1 : Math.min(1, Math.max(0, t * 4)) * (t > 1 ? Math.max(0, 1 - (t - 1) * 5) : 1)); dx += (x - a.x - ux * t) * f; dy += (y - a.y - uy * t) * f; dz += (z - a.z - uz * t) * f; } pos[i * 3] = x + dx; pos[i * 3 + 1] = y + dy; pos[i * 3 + 2] = z + dz; }
}
/** The first export gave every fingertip below one metre to the pelvis (fixed in kit.h, kept here for meshes baked before): hand it to the nearest finger. */
function mendFingers(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, mi: Uint8Array, bind: THREE.Vector3[]) {
  for (let i = 0; i < n; i++) { if (mi[i * 4 + 3] !== MAT.HAND) continue; let lost = 0; for (let k = 0; k < 4; k++) if (bi[i * 4 + k] < 6) lost += bw[i * 4 + k]; if (lost < 3) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], o = x < 0 ? 16 : 0; let best = 1e9, b = 15; for (const j of [13, 15, 17, 19, 21]) { const p = bind[j + o], q = bind[j - 1 + o]; /* distance to the last phalanx, continued beyond its joint */ const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, l = Math.hypot(dx, dy, dz) || 1; const t = Math.min(0.05, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy + (z - p.z) * dz) / l)); const d = Math.hypot(x - p.x - (dx / l) * t, y - p.y - (dy / l) * t, z - p.z - (dz / l) * t); if (d < best) { best = d; b = j + o; } } bi.set([b, 0, 0, 0], i * 4); bw.set([255, 0, 0, 0], i * 4); }
}
