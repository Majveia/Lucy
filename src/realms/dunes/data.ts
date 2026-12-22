import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { loadBytes } from '../../core/bytes';

/** One periodic tile of the sand sea: 2048 x 2048 cells of 2.5 m. */
export const N = 2048, CELL = 2.5, TILE = N * CELL, M = N - 1;
export const HEART = new THREE.Vector3(0, -33.2, -355), COURT = new THREE.Vector2(0, -355), COURT_Y = -36;

/** B-spline coefficients (R, K) interleaved; the surface is h = R - |K|: a knife edge wherever K crosses zero. */
export async function loadSand(ctx: Ctx): Promise<Float32Array> {
  const b = new Uint8Array(await loadBytes(ctx.base + 'dunes/sand.bin')), n = N * N, out = new Float32Array(n * 2), row = new Int32Array(N), up = new Int32Array(N);
  for (let c = 0; c < 2; c++) { const lo = c * 2 * n, hi = lo + n, s = c ? 0.0025 : 0.005, o = c ? 0 : -80; up.fill(0);
    for (let j = 0; j < N; j++) { let o1 = 0, o2 = 0; const J = j * N; for (let i = 0; i < N; i++) { const z = b[lo + J + i] | b[hi + J + i] << 8, d = (z >>> 1) ^ -(z & 1); const p = j === 0 ? o1 : i === 0 ? up[0] : o1 + up[i] - o2; let v = p + d; v = c ? (v << 16) >> 16 : v & 0xffff; row[i] = v; o2 = up[i]; o1 = v; out[(J + i) * 2 + c] = v * s + o; } up.set(row); if ((j & 63) === 63) await ctx.breathe(); } }
  return out;
}
export interface Figure { name: string; geo: THREE.BufferGeometry; veins: THREE.BufferGeometry | null; sand: number; grid: { lo: number[]; c: number; n: number[]; d: Uint8Array } | null; top: number }
export interface Place { fig: string; p: [number, number, number]; yaw: number; tilt: number; s: number }
export interface Giants { figures: Map<string, Figure>; places: Place[]; neck: [number, number, number]; bow: number }
const unoct = (x: number, y: number, o: Float32Array, i: number) => { x = x / 127.5 - 1; y = y / 127.5 - 1; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } const l = Math.hypot(x, y, z) || 1; o[i] = x / l; o[i + 1] = y / l; o[i + 2] = z / l; };

export async function loadGiants(ctx: Ctx): Promise<Giants> {
  const f = new Uint8Array(await loadBytes(ctx.base + 'dunes/giants.bin')); const L = f[0] | f[1] << 8 | f[2] << 16 | f[3] << 24; const js = JSON.parse(new TextDecoder().decode(f.subarray(4, 4 + L))); const b = f.subarray(4 + L); const figures = new Map<string, Figure>();
  for (const g of js.figures) { let o = g.off as number; const nv = g.nv as number, nt = g.nt as number, q = g.q as number;
    const planes = (n: number, ch: number) => { const v = new Int32Array(n * ch); for (let c = 0; c < ch; c++) { let p = 0; for (let i = 0; i < n; i++) { const z = b[o + i] | b[o + n + i] << 8; p += (z >>> 1) ^ -(z & 1); v[i * ch + c] = p; } o += n * 2; } return v; };
    const bytes = (n: number, ch: number) => { const v = new Uint8Array(n * ch); for (let c = 0; c < ch; c++) { let p = 0; for (let i = 0; i < n; i++) { p = (p + b[o + i]) & 255; v[i * ch + c] = p; } o += n; } return v; };
    const qp = planes(nv, 3), pos = new Float32Array(nv * 3); let top = -1e9; for (let i = 0; i < nv; i++) { pos[i * 3] = qp[i * 3] * q + g.lo[0]; pos[i * 3 + 1] = qp[i * 3 + 1] * q + g.lo[1]; pos[i * 3 + 2] = qp[i * 3 + 2] * q + g.lo[2]; if (pos[i * 3 + 1] > top) top = pos[i * 3 + 1]; } const bake = bytes(nv, 4); await ctx.breathe();
    // triangles: an edge queue, a vertex queue, one byte each
    const idx = new Uint32Array(nt * 3); let e = o + nt; const ef = new Int32Array(32).fill(-1), vf = new Int32Array(16).fill(-1); let eo = 0, vo = 0, next = 0, w = 0; const vr = () => { let z = 0, s = 0, k = 0; do { k = b[e++]; z |= (k & 127) << s; s += 7; } while (k & 128); const v = next - z; if (z === 0) next++; return v; }; const pe = (x: number, y: number) => { ef[eo * 2] = x; ef[eo * 2 + 1] = y; eo = (eo + 1) & 15; }, pv = (v: number) => { vf[vo] = v; vo = (vo + 1) & 15; };
    for (let t = 0; t < nt; t++) { const k = b[o + t]; if (k < 0xf0) { const s = ((eo - 1 - (k >> 4)) & 15) * 2, x = ef[s], y = ef[s + 1], lo = k & 15; const c = lo === 0 ? next++ : lo === 15 ? vr() : vf[(vo - lo) & 15]; pv(c); pe(c, y); pe(x, c); idx[w++] = x; idx[w++] = y; idx[w++] = c; } else { const x = vr(); pv(x); const y = vr(); pv(y); const c = vr(); pv(c); pe(y, x); pe(c, y); pe(x, c); idx[w++] = x; idx[w++] = y; idx[w++] = c; } }
    o += nt + g.ex; await ctx.breathe();
    const no = new Float32Array(nv * 3); for (let t = 0; t < nt * 3; t += 3) { const A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3; const ax = pos[B] - pos[A], ay = pos[B + 1] - pos[A + 1], az = pos[B + 2] - pos[A + 2], bx = pos[C] - pos[A], by = pos[C + 1] - pos[A + 1], bz = pos[C + 2] - pos[A + 2]; const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; no[A] += nx; no[A + 1] += ny; no[A + 2] += nz; no[B] += nx; no[B + 1] += ny; no[B + 2] += nz; no[C] += nx; no[C + 1] += ny; no[C + 2] += nz; }
    const n8 = new Int8Array(nv * 4); for (let i = 0; i < nv; i++) { const l = 127 / (Math.hypot(no[i * 3], no[i * 3 + 1], no[i * 3 + 2]) || 1); n8[i * 4] = no[i * 3] * l; n8[i * 4 + 1] = no[i * 3 + 1] * l; n8[i * 4 + 2] = no[i * 3 + 2] * l; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n8, 4, true)); geo.setAttribute('aBake', new THREE.BufferAttribute(bake, 4, true)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere(); await ctx.breathe();
    // gold: three vertices per point, a low raised bead
    let veins: THREE.BufferGeometry | null = null; const vn = g.vn as number, vl = g.vl as number; if (vn) { const vp = planes(vn, 3), va = bytes(vn, 3); const P = new Float32Array(vn * 9), Q = new Float32Array(vn * 9), S = new Float32Array(vn * 9), D = new Int8Array(vn * 12), I: number[] = []; const nn = new Float32Array(3); let at = 0, wm = 1; for (let i = 0; i < vn; i++) if (va[i * 3 + 2] > wm) wm = va[i * 3 + 2]; for (let l = 0; l < vl; l++) { const c = b[o + l * 2] | b[o + l * 2 + 1] << 8; let run = 0; const px = (i: number, a: number) => vp[(at + i) * 3 + a] * q + g.lo[a]; for (let i = 0; i < c; i++) { const h = Math.max(0, i - 1), j = Math.min(c - 1, i + 1); const tx = px(j, 0) - px(h, 0), ty = px(j, 1) - px(h, 1), tz = px(j, 2) - px(h, 2); unoct(va[(at + i) * 3], va[(at + i) * 3 + 1], nn, 0); let sx = ty * nn[2] - tz * nn[1], sy = tz * nn[0] - tx * nn[2], sz = tx * nn[1] - ty * nn[0]; const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl; const wd = va[(at + i) * 3 + 2] / 160; if (i) run += Math.hypot(px(i, 0) - px(i - 1, 0), px(i, 1) - px(i - 1, 1), px(i, 2) - px(i - 1, 2));
        for (let k = 0; k < 3; k++) { const a = (at + i) * 9 + k * 3, u = (k - 1) * wd, r = k === 1 ? 0.05 + wd * 0.42 : -0.10; P[a] = px(i, 0) + sx * u + nn[0] * r; P[a + 1] = px(i, 1) + sy * u + nn[1] * r; P[a + 2] = px(i, 2) + sz * u + nn[2] * r; const e2 = (k - 1) * 1.1, ln = Math.hypot(1, e2); Q[a] = (nn[0] + sx * e2) / ln; Q[a + 1] = (nn[1] + sy * e2) / ln; Q[a + 2] = (nn[2] + sz * e2) / ln; S[(at + i) * 9 + k * 3] = run; S[(at + i) * 9 + k * 3 + 1] = k - 1; S[(at + i) * 9 + k * 3 + 2] = va[(at + i) * 3 + 2] / wm; const D0 = (at + i) * 12 + k * 4; D[D0] = sx * 127; D[D0 + 1] = sy * 127; D[D0 + 2] = sz * 127; D[D0 + 3] = Math.min(1, wd / 2) * 127; }
        if (i) { const a = (at + i - 1) * 3, d = (at + i) * 3; for (let k = 0; k < 2; k++) I.push(a + k, a + k + 1, d + k, a + k + 1, d + k + 1, d + k); } } at += c; } o += vl * 2;
      veins = new THREE.BufferGeometry(); veins.setAttribute('position', new THREE.BufferAttribute(P, 3)); veins.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); veins.setAttribute('aV', new THREE.BufferAttribute(S, 3)); veins.setAttribute('aS', new THREE.BufferAttribute(D, 4, true)); veins.setIndex(I); veins.computeBoundingSphere(); }
    const gn = g.grid.n as number[], gc = gn[0] * gn[1] * gn[2]; let d: Uint8Array | null = null; if (gc) { d = new Uint8Array(gc); let p = 0; for (let i = 0; i < gc; i++) { p = (p + b[o + i]) & 255; d[i] = p; } }
    figures.set(g.name, { name: g.name, geo, veins, sand: g.sand, top, grid: d ? { lo: g.grid.lo, c: g.grid.c, n: gn, d } : null }); await ctx.breathe(); }
  return { figures, places: js.places, neck: js.neck, bow: js.bow };
}
