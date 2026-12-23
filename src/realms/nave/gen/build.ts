/** Assembles the building: modules, instances, lightmap atlas, windows, candles. Used by the game and by the baker. */
import { Charts, Geo } from './mesh';
import * as M from './modules';
import { patch } from './mesh';
import { MAT, CLOTHS, clothPoint, tileOf, XT, TB, pierZ, bayZ, crossZ, BAY, HW, AX, ZW, ZE, ZC, ZX0, ZX1, NB, CB, CLR, AWN, WT, LAN, ROSE, HALOS, DAIS, RAMPS } from './plan';
/** s = mirror (+1/-1 on local x), then rotation by q quarter turns about y, then translation */
export interface Inst { s: 1 | -1; q: 0 | 1 | 2 | 3; x: number; y: number; z: number; lx: number; ly: number; seed: number }
export interface Module { name: string; lods: Geo[]; charts: Charts; inst: Inst[]; hinge?: number[]; anim?: 'petal' | 'rose' }
export interface Pane { /** centre of the lower edge */ p: [number, number, number]; /** unit vector along the width */ u: [number, number, number]; w: number; h: number; tile: number; kind: 0 | 1 | 2 | 3 }
export interface Candle { x: number; y: number; z: number; h: number; r: number; seed: number; k: number }
const CQ = [1, 0, -1, 0], SQ = [0, 1, 0, -1];
export function place(i: Inst, x: number, y: number, z: number): [number, number, number] { x *= i.s; const c = CQ[i.q], s = SQ[i.q]; return [x * c + z * s + i.x, y + i.y, -x * s + z * c + i.z]; }
export const ATLAS = { w: 2048, h: 2048 };
export function assemble(lods = [0, 1, 2]): { mods: Module[]; atlasH: number; /** changes whenever the light has to be baked again */ key: number } { const it = assembleSteps(lods); for (;;) { const r = it.next(); if (r.done) return r.value; } }
/** the same work in slices of a few dozen milliseconds */
export function* assembleSteps(lods = [0, 1, 2]): Generator<void, { mods: Module[]; atlasH: number; /** changes whenever the light has to be baked again */ key: number }> {
  const mods: Module[] = []; let seed = 1; const add = function* (name: string, f: (g: Geo) => void, inst: [1 | -1, 0 | 1 | 2 | 3, number, number, number][], o: { width?: number; anim?: 'petal' | 'rose' } = {}): Generator<void, Module> { const charts = new Charts(); const g: Geo[] = []; for (const l of [0, 1, 2]) { if (!lods.includes(l)) { g.push(null as any); continue; } const q = new Geo(charts, l); f(q); g.push(q); yield; } charts.pack(o.width ?? 128); mods.push({ name, lods: g, charts, anim: o.anim, inst: inst.map(([s, q, x, y, z]) => ({ s, q, x, y, z, lx: 0, ly: 0, seed: (seed = (seed * 16807) % 2147483647) / 2147483647 })) }); return mods[mods.length - 1]; };
  const S: (1 | -1)[] = [1, -1]; const side = (zs: number[]) => zs.flatMap(z => S.map(s => [s, 0, 0, 0, z] as [1 | -1, 0, number, number, number])); const zc = (ZX0 + ZX1) / 2;
  // transept arms: the nave turned by a quarter. local (x,z) -> world: arm bays centred at |x| = 18.5, 29.5
  const arm = (d: number[]) => d.flatMap(a => ([1, -1] as const).flatMap(e => S.map(s => [s, 1, e * a, 0, zc] as [1 | -1, 1, number, number, number])));
  yield* add('pier', g => M.pier(g), [...side(pierZ), ...arm([HW + BAY])]); yield* add('cross', g => M.pier(g, 1.32), side(crossZ)); yield* add('bay', g => M.bay(g), [...side(bayZ), ...arm([HW + BAY * 0.5, HW + BAY * 1.5])], { width: 160 }); yield* add('aisle', g => M.aisle(g), side(bayZ), { width: 160 });
  const vz = [...bayZ, ZC - BAY / 2, ZC - BAY * 1.5]; const VI: [1 | -1, 0 | 1 | 2 | 3, number, number, number][] = [...vz.map(z => [1, 0, 0, 0, z] as [1, 0, number, number, number]), ...[-29.5, -18.5, 18.5, 29.5].map(x => [1, 1, x, 0, zc] as [1, 1, number, number, number])]; yield* add('vault', g => M.vault(g, 'v', M.NAVEV), VI); let hinge: number[] = []; const res = [[5, 12], [3, 8], [2, 5]]; const pet = yield* add('petal', g => { if (g.lod === 0 || !hinge.length) { hinge = []; M.petals(g, 'p', M.NAVEV, hinge, res[0]); } }, VI, { anim: 'petal' }); pet.lods[1] = pet.lods[2] = pet.lods[0] ?? pet.lods[1]; pet.hinge = hinge;
  yield* add('cvault', g => M.vault(g, 'cv', M.CROSSV), [[1, 0, 0, 0, zc]]); let h2: number[] = []; const cp = yield* add('cpetal', g => { if (g.lod === 0 || !h2.length) { h2 = []; M.petals(g, 'q', M.CROSSV, h2, [7, 16]); } }, [[1, 0, 0, 0, zc]], { anim: 'petal' }); cp.lods[1] = cp.lods[2] = cp.lods[0] ?? cp.lods[1]; cp.hinge = h2;
  yield* add('avault', g => { const h: number[] = []; M.petals(g, 'ap', M.AISV, h, [[4, 9], [3, 6], [2, 4]][g.lod]); }, side(bayZ)); yield* add('end', g => M.endWall(g), [[1, 0, 0, 0, ZE], [1, 2, 0, 0, ZW], [1, 1, -(HW + 2 * BAY), 0, zc], [1, 3, HW + 2 * BAY, 0, zc]], { width: 200 }); yield* add('rose', g => M.roseTracery(g), [[1, 0, 0, ROSE.y, ZE - 0.82], [1, 2, 0, ROSE.y, ZW + 0.82], [1, 1, -(HW + 2 * BAY) - 0.82, ROSE.y, zc], [1, 3, HW + 2 * BAY + 0.82, ROSE.y, zc]], { anim: 'rose' });
  yield* add('sanct', g => M.sanctuary(g), side([ZC - BAY])); yield* add('altar', g => M.altar(g), [[1, 0, 0, 0, 0]], { width: 256 }); yield* add('shards', g => M.shards(g), [[1, 0, 0, 0, 0]], { width: 200 }); yield* add('shell', g => M.shell(g), [[1, 0, 0, 0, 0]], { width: 160 }); yield* add('rod', g => M.rod(g), CLOTHS.filter(c => c.w < 12).map(c => [c.x > 0 ? 1 : -1, 0, 0, 0, c.z] as [1 | -1, 0, number, number, number]), { width: 32 }); yield* add('tie', g => M.tie(g), [[1, 0, 0, 0, zc], [-1, 0, 0, 0, zc]], { width: 32 });
  const xw = XT + 1.2, zw = ZW - ZE + 1.4; yield* add('floor', g => patch(g, 1, 1, (u, v) => [(v - 0.5) * 2 * xw, 0, ZW + 0.2 - u * zw], { mat: MAT.floor, chart: 'floor', lw: 1120, lh: 360, nrm: [0, 1, 0], uv: p => [p[0], p[2]] }), [[1, 0, 0, 0, 0]], { width: 1120 });
  yield* add('cloth', g => CLOTHS.forEach((c, i) => patch(g, 16, 12, (u, v) => clothPoint(c, u, v), { mat: MAT.cloth, chart: 'cl' + i, lw: c.w > 12 ? 60 : 34, lh: c.w > 12 ? 72 : 40 })), [[1, 0, 0, 0, 0]]);
  // atlas: shelves of module rectangles
  const all = mods.flatMap(m => m.inst.map(i => ({ m, i, w: m.charts.w, h: m.charts.h }))).sort((a, b) => b.h - a.h || b.w - a.w); let x = 0, y = 0, sh = 0; for (const r of all) { if (x + r.w > ATLAS.w) { x = 0; y += sh; sh = 0; } r.i.lx = x; r.i.ly = y; x += r.w; sh = Math.max(sh, r.h); }
  let key = 7; for (const m of mods) { for (const i of m.inst) key = (Math.imul(key, 31) + i.lx * 4099 + i.ly) | 0; for (const c of m.charts.list) key = (Math.imul(key, 31) + c.x * 4099 + c.y * 257 + c.w * 17 + c.h) | 0; } return { mods, atlasH: y + sh, key: key >>> 0 };
}
export const FLOOR_X = XT + 1.2, FLOOR_Z0 = ZW + 0.2, FLOOR_LZ = ZW - ZE + 1.4;
/** which design hangs where: no two neighbours alike */
const T = tileOf;
export function panes(): Pane[] {
  const o: Pane[] = []; const zc = (ZX0 + ZX1) / 2; for (const s of [1, -1]) { bayZ.forEach((z, k) => { o.push({ p: [s * (HW + CLR.glass), CLR.sill, z], u: [0, 0, s], w: 2 * CLR.a, h: CLR.spring + CLR.rise - CLR.sill, tile: T(k, s), kind: 0 }); o.push({ p: [s * (AX + AWN.glass), AWN.sill, z], u: [0, 0, s], w: 2 * AWN.a, h: AWN.spring + AWN.rise - AWN.sill, tile: T(k + 3, -s), kind: 1 }); }); [18.5, 29.5].forEach((x, k) => { for (const e of [1, -1]) o.push({ p: [e * x, CLR.sill, zc + s * (HW + CLR.glass)], u: [-s, 0, 0], w: 2 * CLR.a, h: CLR.spring + CLR.rise - CLR.sill, tile: T(k * 3 + (e > 0 ? 1 : 2), s), kind: 2 }); }); }
  return o;
}
/** thousands of candles: around the feet of the piers, on the gallery, on the dais, in the halos */
export function candles(): Candle[] {
  const o: Candle[] = []; let a = 7; const r = () => ((a = (a * 48271) % 2147483647) / 2147483647); const put = (x: number, y: number, z: number, h: number, rad: number, k: number) => o.push({ x, y, z, h, r: rad, seed: r(), k }); const zc = (ZX0 + ZX1) / 2;
  const cluster = (cx: number, cz: number, R: number, n: number, dir: number, arc: number, k0 = 0) => { for (let i = 0; i < n; i++) { const t = dir + (r() - 0.5) * arc, d = R + Math.pow(r(), 1.7) * 1.35; const x = cx + Math.cos(t) * d, z = cz + Math.sin(t) * d; put(x, 0, z, 0.12 + 0.5 * Math.pow(r(), 1.6) * (1.4 - (d - R)), 0.028 + 0.03 * r(), k0); } };
  for (const s of [1, -1]) { for (const z of pierZ) { if (z > ZW - 1) continue; cluster(s * HW, z, 1.95, 44, s > 0 ? Math.PI : 0, 2.1); cluster(s * HW, z, 1.95, 14, s > 0 ? 0 : Math.PI, 2.2); } for (const z of crossZ) cluster(s * HW, z, 2.5, 70, s > 0 ? Math.PI : 0, 2.8); for (const z of [...bayZ]) for (let i = 0; i < 9; i++) put(s * (9.86 + 0.12 * r()), 26, z - 4.9 + i * 1.22 + (r() - 0.5) * 0.4, 0.1 + 0.22 * r(), 0.026 + 0.014 * r(), 1); for (let i = 0; i < 5; i++) for (let j = 0; j < 26; j++) { const h = (DAIS.y * (i + 1)) / 5, z = DAIS.z0 - ((DAIS.z0 - DAIS.z1) * (i + 0.5)) / 5 - 0.12 - 0.5 * r(); put(s * (3.4 + 8 * Math.pow(r(), 0.8)), h, z, 0.1 + 0.45 * r() * r(), 0.028 + 0.03 * r(), 2); } }
  HALOS.forEach(H => { for (let i = 0; i < H.n; i++) { const t = (i / H.n) * Math.PI * 2; const y = H.y + Math.sin(t) * H.r; if (y < 0.25) continue; put(Math.cos(t) * H.r, y, H.z, 0.24, 0.034, 3); } });
  // the fallen pieces of sky keep their own watch: a tilted halo above each, and a few on the ground by the broken edge
  for (const R of RAMPS) { for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2, u = 0.52 - 0.52 * Math.sin(t); put(R.x + Math.cos(t) * R.w * 0.62, 4.7 + R.h * u * u * 1.1 + 0.5 * r(), R.z - R.l * u, 0.16 + 0.16 * r(), 0.032, 3); } for (const s of [1, -1]) for (let i = 0; i < 13; i++) { const u = 0.12 + 0.85 * Math.pow(r(), 0.8); put(R.x + s * (R.w / 2 + 0.66 + 0.5 * r() * r()), 0, R.z - R.l * u, 0.10 + 0.42 * r() * r(), 0.028 + 0.03 * r(), 0); } }
  void zc; void NB; void CB; void LAN; void WT; return o;
}
