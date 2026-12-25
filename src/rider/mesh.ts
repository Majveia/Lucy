import * as THREE from 'three';
import { inflate, loadBytes } from '../core/bytes';

/** Material ids, in step with `enum Mat` in tools/rider/kit.h */
export const MAT = { SUIT: 0, OBSIDIAN: 1, CERAMIC: 2, MANTLE: 3, TROUSER: 4, LINEN: 5, HAND: 6, MASK: 7, BOOT: 8, GOLD: 9, LINING: 10, SASH: 11 };
export const NB = 57;
/** where the mantle is sewn on: how far round the shoulders to each side of the spine (radians), how far above the hem of the shoulder cape (m) */
export const YOKE = { half: 1.62, drop: 0.125 };

/** A point of the garment that cloth is sewn to: bind position, normal and skin weights. */
export interface Pin { p: THREE.Vector3; n: THREE.Vector3; b: number[]; w: number[] }
export interface RiderMesh { geo: THREE.BufferGeometry; bind: THREE.Vector3[]; parent: Int32Array; tris: number; pins(n: number, halfAngle: number, drop: number): Pin[] }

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
  mendFingers(n, pos, bi, bw, mi, bind);
  /* the shoulder cape goes under the mantle, which is sewn on 12 cm above its hem from shoulder to shoulder: what nobody can see is not drawn, and nothing pokes through */
  const under = (i: number) => { const m = mi[i * 4 + 3]; if (m !== MAT.MANTLE && m !== MAT.LINING) return false; const u = uv[i * 2] / 8000, v = uv[i * 2 + 1] / 8000; return u < 2.6 && v < YOKE.drop - 0.022 && Math.abs(around(u)) < YOKE.half - 0.13; }; let kept = 0; for (let t = 0; t < nt; t++) { const a = index[t * 3], b = index[t * 3 + 1], c = index[t * 3 + 2]; if (under(a) && under(b) && under(c)) continue; index[kept * 3] = a; index[kept * 3 + 1] = b; index[kept * 3 + 2] = c; kept++; }
  const geo = new THREE.BufferGeometry(); geo.setIndex(new THREE.BufferAttribute(index.slice(0, kept * 3) as Uint16Array, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true));
  geo.setAttribute('aFd', new THREE.BufferAttribute(fd, 4, true)); geo.setAttribute('aUvm', new THREE.BufferAttribute(uv, 2, true));
  geo.setAttribute('aBi', new THREE.BufferAttribute(bi, 4)); geo.setAttribute('aBw', new THREE.BufferAttribute(bw, 4, true)); geo.setAttribute('aMi', new THREE.BufferAttribute(mi, 4, true));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3); geo.boundingBox = new THREE.Box3(new THREE.Vector3(-2, -1, -2), new THREE.Vector3(2, 3, 2));

  /** points along the shoulder line of the mantle, from the rider's left over the back to the right */
  const pins = (count: number, half: number, drop: number): Pin[] => {
    const cand: { i: number; th: number; v: number }[] = [];
    for (let i = 0; i < n; i++) { if (mi[i * 4 + 3] !== MAT.MANTLE) continue; const u = uv[i * 2] / 8000, v = uv[i * 2 + 1] / 8000; if (u > 2.6 || v < 0.12) continue; const th = around(u); if (Math.abs(th) < half + 0.3) cand.push({ i, th, v: 0.332 + 0.02 * Math.cos(th) - v }); }
    const out: Pin[] = [];
    for (let k = 0; k < count; k++) {
      const th = half - (2 * half * k) / (count - 1); const best = cand.map(c => ({ c, d: ((c.th - th) * 0.13) ** 2 + (c.v - drop) ** 2 })).sort((a, b) => a.d - b.d).slice(0, 4);
      const P = new THREE.Vector3(), N = new THREE.Vector3(), W = new Float32Array(NB); let s = 0;
      for (const { c, d } of best) { const w = 1 / (d + 2e-6); s += w; const j = c.i; P.x += pos[j * 3] * w; P.y += pos[j * 3 + 1] * w; P.z += pos[j * 3 + 2] * w; N.x += (nrm[j * 4] / 32767) * w; N.y += (nrm[j * 4 + 1] / 32767) * w; N.z += (nrm[j * 4 + 2] / 32767) * w; for (let q = 0; q < 4; q++) W[bi[j * 4 + q]] += (bw[j * 4 + q] / 255) * w; }
      P.divideScalar(s || 1); N.normalize(); const id = [...W.keys()].filter(b => W[b] > 0).sort((a, b) => W[b] - W[a]).slice(0, 4); const sum = id.reduce((a, b) => a + W[b], 0) || 1; out.push({ p: P, n: N, b: id, w: id.map(b => W[b] / sum) });
    }
    for (let it = 0; it < 3; it++) { const c = out.map(q => q.p.clone()); for (let k = 1; k < count - 1; k++) out[k].p.copy(c[k]).multiplyScalar(0.5).addScaledVector(c[k - 1], 0.25).addScaledVector(c[k + 1], 0.25); }
    return out;
  };
  return { geo, bind, parent, tris: kept, pins };
}
/** angle round his neck of a point of the shoulder cape, 0 at the spine, from its place along the hem */
function around(u: number) { let t = u / 2.06; for (let k = 0; k < 4; k++) t = u / (0.53 + Math.PI * 2 * 0.74 * (0.332 + 0.02 * Math.cos(Math.PI * 2 * t))); const th = t * Math.PI * 2; return th > Math.PI ? th - Math.PI * 2 : th; }

/** The first export gave every fingertip below one metre to the pelvis (fixed in kit.h, kept here for meshes baked before): hand it to the nearest finger. */
function mendFingers(n: number, pos: Float32Array, bi: Uint8Array, bw: Uint8Array, mi: Uint8Array, bind: THREE.Vector3[]) {
  for (let i = 0; i < n; i++) { if (mi[i * 4 + 3] !== MAT.HAND) continue; let lost = 0; for (let k = 0; k < 4; k++) if (bi[i * 4 + k] < 6) lost += bw[i * 4 + k]; if (lost < 3) continue; const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], o = x < 0 ? 16 : 0; let best = 1e9, b = 15; for (const j of [13, 15, 17, 19, 21]) { const p = bind[j + o], q = bind[j - 1 + o]; /* distance to the last phalanx, continued beyond its joint */ const dx = p.x - q.x, dy = p.y - q.y, dz = p.z - q.z, l = Math.hypot(dx, dy, dz) || 1; const t = Math.min(0.05, Math.max(0, ((x - p.x) * dx + (y - p.y) * dy + (z - p.z) * dz) / l)); const d = Math.hypot(x - p.x - (dx / l) * t, y - p.y - (dy / l) * t, z - p.z - (dz / l) * t); if (d < best) { best = d; b = j + o; } } bi.set([b, 0, 0, 0], i * 4); bw.set([255, 0, 0, 0], i * 4); }
}
