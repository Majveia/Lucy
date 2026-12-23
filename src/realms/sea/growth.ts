import * as THREE from 'three';
import { TAU } from '../../core/math';

/** What the sea grows on old stone and bone. Vertices carry V = (x, y, kind, seed): kind -2 barnacle (x = occlusion), kind -1 weed (x = metres below its root, y = phase). */
export interface Soup { P: number[]; N: number[]; V: number[]; I: number[] }
const x = new THREE.Vector3(), z = new THREE.Vector3(), d = new THREE.Vector3(), A = new THREE.Vector3(0, 1, 0), B = new THREE.Vector3(1, 0, 0);
export function barnacle(S: Soup, p: THREE.Vector3, n: THREE.Vector3, r: number, h: number, seed: number, R: () => number) {
  x.crossVectors(n, Math.abs(n.y) < .9 ? A : B).normalize(); z.crossVectors(n, x); const o = S.P.length / 3, K = 6, ph = R() * TAU; const add = (q: THREE.Vector3, nx: number, ny: number, nz: number, ao: number) => { const l = Math.hypot(nx, ny, nz) || 1; S.P.push(q.x, q.y, q.z); S.N.push(nx / l, ny / l, nz / l); S.V.push(ao, 0, -2, seed); }; const q = new THREE.Vector3();
  for (let i = 0; i < K; i++) { const a = ph + (i / K) * TAU, w = r * (.85 + .3 * R()); d.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)); q.copy(p).addScaledVector(d, w).addScaledVector(n, -r * .3); add(q, d.x + n.x * .4, d.y + n.y * .4, d.z + n.z * .4, .4); }
  for (let i = 0; i < K; i++) { const a = ph + (i / K) * TAU; d.copy(x).multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a)); q.copy(p).addScaledVector(d, r * .5).addScaledVector(n, h * (.85 + .3 * R())); add(q, d.x * .7 + n.x, d.y * .7 + n.y, d.z * .7 + n.z, 1); }
  q.copy(p).addScaledVector(n, h * .5); add(q, n.x, n.y, n.z, .08); const fl = (() => { const a = o * 3, b = (o + 1) * 3, c = (o + K) * 3, P = S.P; x.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]); z.set(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]); return x.cross(z).dot(d.set(S.N[a], S.N[a + 1], S.N[a + 2])) < 0; })();
  for (let i = 0; i < K; i++) { const j = (i + 1) % K; for (const t of [[o + i, o + j, o + K + i], [o + j, o + K + j, o + K + i], [o + K + i, o + K + j, o + 2 * K]]) fl ? S.I.push(t[0], t[2], t[1]) : S.I.push(t[0], t[1], t[2]); }
}
/** a ribbon that hangs and sways; `sideways` is its flat direction */
export function weed(S: Soup, p: THREE.Vector3, len: number, w: number, seed: number, R: () => number) {
  const o = S.P.length / 3, K = 6, a = R() * TAU, cx = Math.cos(a), cz = Math.sin(a), ph = R() * TAU, bend = (R() - .5) * .25; for (let i = 0; i <= K; i++) { const v = i / K, y = -len * v, ww = w * (.35 + 1.1 * Math.sin(Math.PI * Math.min(1, v * .85 + .12))) * (1 - v * .6), ox = bend * len * v * v * cz, oz = -bend * len * v * v * cx; for (const s of [-1, 1]) { S.P.push(p.x + ox + cx * ww * s, p.y + y, p.z + oz + cz * ww * s); S.N.push(-cz, .1, cx); S.V.push(len * v, ph, -1, seed); } } for (let i = 0; i < K; i++) { const q = o + i * 2; S.I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
}
/** colonies along a swept limb: `at(u, angle)` gives a point and its normal; y0..y1 is the zone the water reaches */
export function overgrow(S: Soup, at: (u: number, a: number, p: THREE.Vector3, n: THREE.Vector3) => number, R: () => number, o: { clusters: number; per: number; u0: number; u1: number; size: number; weeds: number; w0: number; w1: number; long: number }) {
  const p = new THREE.Vector3(), n = new THREE.Vector3(); for (let c = 0; c < o.clusters; c++) { const u = o.u0 + (o.u1 - o.u0) * R() ** 1.9, a = R() * TAU; for (let i = 0; i < o.per; i++) { const r = at(Math.min(.995, Math.max(.002, u + (R() - .5) * .045)), a + (R() + R() - 1) * .75, p, n), k = o.size * (.35 + 1.15 * R() ** 2.4); if (r > 0) barnacle(S, p, n, k, k * (.7 + .7 * R()), c, R); } }
  for (let i = 0; i < o.weeds; i++) { const u = o.w0 + (o.w1 - o.w0) * R(), a = R() * TAU; at(u, a, p, n); if (n.y > .45) continue; p.addScaledVector(n, -.15); for (let j = 0; j < 2; j++) { p.x += (R() - .5) * .9; p.z += (R() - .5) * .9; weed(S, p, o.long * (.25 + .9 * R() ** 1.8), .10 + .22 * R(), i, R); } }
}
