// node tools/dunes/check/stand.mjs [xmin xmax zmin zmax step up]      (no browser: reads public/dunes/sand.bin)
// Looks for places from which the walker stands clear at the halo: both feet on a ridge that can be seen, open sky behind his legs,
// no statue near his azimuth, and much visible ground between here and there to carry his shadow.
import fs from 'node:fs'; import zlib from 'node:zlib';
const N = 2048, n = N * N, M = N - 1; let b = fs.readFileSync(new URL('../../../public/dunes/sand.bin', import.meta.url)); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
const d = new Float32Array(n * 2), row = new Int32Array(N), upr = new Int32Array(N);
for (let c = 0; c < 2; c++) { const lo = c * 2 * n, hi = lo + n, s = c ? 0.0025 : 0.005, o = c ? 0 : -80; upr.fill(0); for (let j = 0; j < N; j++) { let o1 = 0, o2 = 0; const J = j * N; for (let i = 0; i < N; i++) { const z = b[lo + J + i] | b[hi + J + i] << 8, e = (z >>> 1) ^ -(z & 1), p = j === 0 ? o1 : i === 0 ? upr[0] : o1 + upr[i] - o2; let v = p + e; v = c ? (v << 16) >> 16 : v & 0xffff; row[i] = v; o2 = upr[i]; o1 = v; d[(J + i) * 2 + c] = v * s + o; } upr.set(row); } }
export const h = (x, z) => { const u = x / 2.5, v = z / 2.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, g = (k, l) => { const o = (((j + l) & M) * N + ((i + k) & M)) * 2; return [d[o], d[o + 1]]; }; const A = g(0, 0), B = g(1, 0), C = g(0, 1), D = g(1, 1), m = q => (A[q] * (1 - s) + B[q] * s) * (1 - t) + (C[q] * (1 - s) + D[q] * s) * t; return m(0) - Math.abs(m(1)); };
const S = 3.3, HEAD = 184.6, tan = Math.tan(0.297), big = [[0, -520, 62], [-172, 150, 60], [-128, -48, 60], [-246, -212, 46], [338, -112, 60], [-342, 0, 60], [62, 262, 12], [-62, 262, 12], [60, 160, 12], [-58, 158, 12], [58, 20, 12], [-50, 22, 12]];
if (process.argv[1]?.endsWith("stand.mjs")) {
const [x0, x1, z0, z1, st, up] = [...process.argv.slice(2).map(Number), ...[-1500, 1500, -200, 1500, 12, 6].slice(process.argv.length - 2)], out = [];
for (let x = x0; x <= x1; x += st) for (let z = z0; z <= z1; z += st) {
  if (Math.hypot(x, z + 60) > 1780) continue; const k0 = Math.min(1, Math.max(0, ((x + 246) * 246 - (z + 212) * 143) / 80965)); if (Math.hypot(x + 246 - 246 * k0, z + 212 + 143 * k0) < 300) continue;
  const y = h(x, z) + up; let base = 0, D = 1990; for (let i = 0; i < 3; i++) { base = h(x - 18, z - D); D = (HEAD * S + base - y) / tan; }
  let free = 1e9; for (const [gx, gz, w] of big) { if (gz > z) continue; free = Math.min(free, Math.abs(Math.atan2(gx - x, z - gz) + 0.009) - Math.atan(w / Math.hypot(gx - x, gz - z))); } if (free * 57.3 < 7) continue;
  const wx = x - 18, wz = z - D, ang = (px, pz, o) => (h(px, pz) + o - y) / Math.hypot(px - x, pz - z); let worst = 1e9, sky = 1e9;
  for (const dx of [-95, -60, 55, 90]) { const px = wx + dx, f = ang(px, wz, 0); let a = -1e9, c = -1e9; for (let k = 0.02; k < 0.965; k += 0.01) a = Math.max(a, ang(x + (px - x) * k, z + (wz - z) * k, 0)); for (let k = 1.06; k < 3.2; k += 0.03) c = Math.max(c, ang(x + (px - x) * k, z + (wz - z) * k, 0)); worst = Math.min(worst, f - a); sky = Math.min(sky, f - c); }
  let m = -1e9, see = 0, q = 0; for (let e = 40; e < 1900; e *= 1.06) { const a = ang(wx, z - e, 0); q++; if (a > m) { m = a; see++; } }
  out.push({ x, z, y: +y.toFixed(1), D: Math.round(D), base: +base.toFixed(1), feet: +(worst * 2000).toFixed(1), sky: +(sky * 2000).toFixed(1), free: +(free * 57.3).toFixed(1), see: +(see / q).toFixed(2), s: Math.min(worst * 2000, 10) * 1.2 + Math.min(sky * 2000, 10) * 0.6 + see / q * 30 }); }
out.sort((a, c) => c.s - a.s); const pick = []; for (const o of out) { if (pick.length > 23) break; if (pick.every(p => Math.hypot(p.x - o.x, p.z - o.z) > 50)) pick.push(o); } console.log(pick.map(o => JSON.stringify(o)).join('\n')); }
