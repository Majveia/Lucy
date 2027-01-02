/**
 * The World Tree's bones. One source of truth for the offline baker (tools/garden/bake-tree.mjs)
 * and for the game's collisions: ten strands that each begin as a root, climb the trunk and leave
 * it as a limb, fused by a smooth union, a wall of wood standing on every root, a gate through the foot, and the thinner roots that dive into the soil and out again. Tree space: metres, origin on the ground under the trunk.
 * No imports on purpose, so that node can load this file directly.
 */
export type V3 = [number, number, number];
export interface Strand { id: number; kind: 'main' | 'ramp' | 'side' | 'core' | 'stub' | 'limb' | 'wall'; p: V3[]; r: number[]; s: number[]; up: V3[]; channel: number[]; ridge: number; /** swept as a tube by the baker, too thin for its voxels */ fine?: boolean; /** where the sap comes from: strand and metres along it, or a fixed start running backwards */ from?: { id: number; s: number } | 'pool'; /** a wall: how high its edge stands at every point of its foot */ top?: number[] }

export const TREE_Y = 40;               // world height of the ground under the trunk
export const HEART_ANG = 1.5660;        // azimuth (x=cos,z=sin) of the heart, seen from the trunk; the sun stands exactly opposite, the gate lies on this line and so does the headland of the arrival
export const HEART_DIST = 165;
/** nothing of the tree reaches further than this from its middle, or higher */
export const TREE_OUT = 352, TREE_TOP = 580;
export const HEART = { x: Math.cos(HEART_ANG) * HEART_DIST, z: Math.sin(HEART_ANG) * HEART_DIST, r: 27, pool: 12.6 };
/** the wound: a limb that broke off ages ago, now a rose of year rings */
export const ROSE = { y: 97, ang: HEART_ANG, r: 9.4, out: 51.5, tilt: 0.10, k: 1.75 /* it was drawn for a smaller tree: everything on it is this much larger */ };
/** the gate: a pointed arch through the foot of the trunk, on the line from the sun to the heart. half width, where the arch springs, how far its two centres lie apart; it widens towards both mouths */
export const GATE = { w: 12.5, y: 27, c: 32, len: 78 };
/** metres inside (negative) or outside its outline; s along the axis, l across, y above the ground under the trunk */
export const gate = (s: number, l: number, y: number) => { const f = Math.min(1.6, (s / 62) * (s / 62)), W = GATE.w + 3.4 * f, Y = GATE.y + 2.5 * f; l = Math.abs(l); return y < Y ? l - W : Math.hypot(l + GATE.c, y - Y) - (W + GATE.c); };

/** the shadow on the meadow (tools/garden/bake-shade.mjs): the tree laid down along the line from the sun to the heart, a little shorter than the sun would have it, so that trunk, limbs and the edge of the crown all lie between the tree and the headland.
 *  cot: metres of shadow for a metre of height; w across, s0..s1 along the line */
export const SHADE = { cot: 2.25, open: 480 /* metres in which it doubles its width */, w: 920, s0: -160, s1: 1400, nx: 640, ny: 1088 };

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function rnd(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Ground around the tree, relative to nothing: world height. Pure sines so GLSL and TS agree to the millimetre. */
export function mound(x: number, z: number) {
  const r = Math.hypot(x, z);
  return 12 + 28 * Math.exp(-(r * r) / (262 * 262)) + (1.5 * Math.sin(x * 0.031 + 1.3) * Math.cos(z * 0.027 - 0.4) + 0.8 * Math.sin(x * 0.053 - z * 0.041)) * sst(80, 150, r);
}
export const MOUND_GLSL = /* glsl */ `
float g_mound(vec2 p){ float r=length(p); return 12.0+28.0*exp(-(r*r)/(262.0*262.0))+(1.5*sin(p.x*0.031+1.3)*cos(p.y*0.027-0.4)+0.8*sin(p.x*0.053-p.y*0.041))*smoothstep(80.0,150.0,r); }
`;
/** the pool's shore, seen from its middle: worn by water, no circle */
export const poolR = (a: number) => HEART.pool * (1 + 0.055 * Math.sin(a * 2 + 1.1) + 0.036 * Math.sin(a * 5 + 0.4) + 0.020 * Math.sin(a * 11 + 2.0));
export const POOL_GLSL = /* glsl */ `float g_poolR(float a){ return ${HEART.pool.toFixed(2)}*(1.0+0.055*sin(a*2.0+1.1)+0.036*sin(a*5.0+0.4)+0.020*sin(a*11.0+2.0)); }
`;
/** The stump of an older tree: rings of wood around still water. Height above world zero, or -1e3 outside. */
export function stump(x: number, z: number) {
  const dx = x - HEART.x, dz = z - HEART.z, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
  const R = HEART.r * (1 + 0.035 * Math.sin(a * 3 + 0.7) + 0.02 * Math.sin(a * 7 + 2.1));
  if (r > R + 4) return -1e3; const base = STUMP_Y; const q = r / R;
  let y = base + 0.35 + 1.75 * Math.pow(clamp((q - 0.4) / 0.6), 1.6);           // shallow bowl rising to the rim
  const pool = sst(1.08, 0.9, r / poolR(a)); y -= pool * 2.6;                  // the basin
  y -= sst(0.965, 1.13, q) * 7;                                                  // broken bark edge falling to the meadow
  return y;
}
export const STUMP_Y = 31.2; export const POOL_Y = STUMP_Y + 0.12;

/* what chance gives each strand: how its root wanders, its phase, how its limb turns */
const FATE = [[0.86, 2.694003, 0.704084, 0.590059], [0.30, 1.449439, 0.244054, 0.288328], [-0.62, 2.898851, 0.711183, 0.81962], [0.57, 2.746256, 0.377439, 0.232092], [-0.34, 5.119123, 0.795835, 0.354141], [0.294176, 3.480453, 0.54134, 0.674994], [0.70, 4.822614, 0.632427, 0.405406], [-0.263332, 2.70354, 0.691750, 0.804026], [0.36, 1.428407, 0.251879, 0.28835], [-0.90, 4.10, 0.46, 0.62]];
const trunkR = (y: number) => 30 + 21 * Math.exp(-y / 34) - 4.5 * sst(100, 180, y);   // ring the strands stand on
const strandR = (y: number) => 13.2 + 5.2 * Math.exp(-y / 30) - 3.4 * sst(105, 185, y);
const twist = (y: number) => -1.05 * sst(18, 205, y) - 0.16 * Math.sin(y * 0.016);
const FORK = 166;   // here the trunk opens into its limbs

function resample(p: V3[], r: number[], ch: number[], step: number) {
  // centripetal-ish Catmull-Rom, evenly spaced
  const P: V3[] = [], Rr: number[] = [], C: number[] = []; const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; const L = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]); const n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k++) { const t = k / n; P.push([cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)]); Rr.push(mix(r[i], r[i + 1], t)); C.push(mix(ch[i], ch[i + 1], t)); } }
  P.push(p[p.length - 1]); Rr.push(r[r.length - 1]); C.push(ch[ch.length - 1]); return { P, Rr, C };
}
function strand(id: number, kind: Strand['kind'], p: V3[], r: number[], ch: number[] | null, ridge: number, step = 2.4, upOf?: (q: V3, i: number) => V3): Strand {
  const { P, Rr, C } = resample(p, r, ch ?? p.map(() => 0), step); const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]));
  const up = P.map((q, i) => upOf ? upOf(q, i) : [0, 1, 0] as V3); return { id, kind, p: P, r: Rr, s, up, channel: C, ridge };
}

function build(): Strand[] {
  const out: Strand[] = []; let id = 0;
  // --- ten strands: root -> trunk -> limb. two gaps: towards the heart and towards the sun -------
  const deg = Math.PI / 180, H0 = HEART_ANG; const angs = [28, 60, 91, 123, 154, 206, 237, 268, 300, 332].map(a => a * deg + H0);
  const len = [292, 300, 262, 285, 240, 236, 290, 268, 306, 288]; const arch = [0, 1, 0, 0, 0, 0, 0, 0, 1, 0];
  const reach = [262, 312, 238, 330, 282, 246, 318, 268, 300, 276], limbY = [402, 352, 438, 340, 396, 446, 356, 422, 366, 384];
  const wallH = [74, 60, 92, 70, 58, 62, 78, 88, 56, 80], wallL = [47, 25, 54, 44, 40, 42, 46, 52, 26, 45];
  const Q = rnd(4711); const gnd = (x: number, z: number) => Math.max(mound(x, z), stump(x, z)) - TREE_Y;
  /** a root on its own: it tapers, wanders, dives into the soil and comes up again */
  const root = (kind: 'side', x: number, y: number, z: number, an: number, L: number, r0: number, r1: number, from: Strand['from'], wander = 0.34, first = 0.3) => { const n = Math.max(5, Math.round(L / 3.6)), sp: V3[] = [], sr: number[] = []; const ph = Q() * 6.28, wave = 0.42 + 0.22 * Q(); let a = an, t = 0; for (let k = 0; k <= n; k++) { const v = k / n, rad = mix(r0, r1, Math.pow(v, 0.62)); const g = gnd(x, z); const swim = Math.sin(ph + t * wave / Math.max(0.55, Math.sqrt(rad))); const lift = rad * (first * (1 - v) + 0.10) + (0.20 + 0.75 * rad) * swim * sst(0.05, 0.25, v) - 1.5 * rad * sst(0.86, 1, v); sp.push([x, k === 0 ? y : mix(y, g + lift, sst(0, 0.18, v)), z]); sr.push(rad * (0.94 + 0.16 * Math.sin(t * 0.9 + ph * 2))); a += (Q() - 0.5) * wander * 2; const st = L / n; x += Math.cos(a) * st; z += Math.sin(a) * st; t += st; } const o = strand(id++, kind, sp, sr, null, 0.4, 1.9); o.fine = true; o.from = from; out.push(o); return o; };
  /** and a root that is seen forks, and its branches fork again: three times on its way, each branch leaves it a little thinner */
  const fork = (o: Strand, n: number, deep = 0) => { const all = o.s[o.s.length - 1]; for (let q = 0; q < n; q++) { const k = Math.min(o.p.length - 3, Math.floor(o.p.length * (0.22 + (0.60 / n) * (q + 0.75 * Q())))); const a = o.p[k], b = o.p[k + 2]; const an = Math.atan2(b[2] - a[2], b[0] - a[0]) + ((q + deep) % 2 ? 1 : -1) * (0.55 + 0.45 * Q()), r = o.r[k] * 0.74; if (r < 0.16) continue; const c = root('side', a[0], a[1] - o.r[k] * 0.2, a[2], an, clamp((all - o.s[k]) * (0.55 + 0.35 * Q()), 6, 40), r, 0.12, { id: o.id, s: o.s[k] }, 0.40, 0.5); if (!deep && c.r[0] > 0.55) fork(c, 1, 1); } };
  const seen = (x: number, z: number) => Math.cos(Math.atan2(z, x) - H0) > 0.2;
  angs.forEach((a0, i) => {
    const p: V3[] = [], r: number[] = []; const L = len[i], [wob, ph, f2, f3] = FATE[i]; const uOf = (rho: number) => clamp((L - rho) / (L - 60));
    const at = (rho: number): [number, number] => { const u = uOf(rho); const a = a0 + (Math.sin(u * 5.2 + ph) * 0.045 + wob * 0.23 * (1 - u)) * sst(1, 0.72, u); return [Math.cos(a) * rho, Math.sin(a) * rho]; };
    // near the trunk as thick as a house, out on the meadow no thicker than a person is tall; the two that arch stay strong enough to be ridden
    const thick = (rho: number) => Math.max(0.6 + 9.4 * Math.exp(-Math.max(0, rho - 62) / 46), arch[i] ? 4.0 * Math.exp(-(((rho - 150) / 72) ** 4)) : 0); const outer = arch[i] ? 232 : Math.min(L, 176); const n = arch[i] ? 15 : 11;
    for (let k = 0; k < n; k++) { const rho = mix(outer, 60, Math.pow(k / (n - 1), 0.92)); const [x, z] = at(rho), rad = thick(rho); let lift = mix(-0.35, 0.30, sst(outer, 70, rho)) * rad; if (arch[i]) lift += 25 * Math.exp(-(((rho - 150) / 41) ** 2)); p.push([x, mound(x, z) - TREE_Y + lift, z]); r.push(rad); }
    for (const y of [16, 28, 43, 60, 79, 99, 119, 139, 156]) { const a = a0 + twist(y) + 0.04 * Math.sin(y * 0.07 + ph) * sst(40, 90, y); const q = trunkR(y); p.push([Math.cos(a) * q, y, Math.sin(a) * q]); r.push(strandR(y) * (0.93 + 0.14 * f3)); }
    const al = a0 + twist(172) + (f2 - 0.5) * 0.35, D = reach[i], Y = limbY[i], bow = (f3 - 0.5) * 0.5; for (let k = 1; k <= 10; k++) { const u = k / 10; const rho = 29 + D * (0.34 * u + 0.66 * u * u * (1.35 - 0.35 * u)); const y = FORK + (Y - FORK) * (1 - Math.pow(1 - u, 1.75)) + 8 * Math.sin(u * 7 + ph) * sst(0, 0.3, u); const a = al + bow * u * u + 0.06 * Math.sin(u * 9 + ph); p.push([Math.cos(a) * rho, y, Math.sin(a) * rho]); r.push(mix(10.4, 1.9, Math.pow(u, 0.70))); }
    const m = strand(id++, 'main', p, r, null, 1, 3.0); out.push(m);
    // the wall that stands on it: a curtain of wood, as high as a cathedral where it leaves the trunk
    { const wp: V3[] = [], wr: number[] = [], top: number[] = []; const Lw = Math.min(outer - 6, 56 + wallL[i] * 3.5), N = Math.round((Lw - 44) / 3); for (let k = 0; k <= N; k++) { const rho = mix(44, Lw, k / N), [x, z] = at(rho), g = mound(x, z) - TREE_Y; const h = wallH[i] * Math.exp(-(rho - 56) / wallL[i]) * (1 + 0.045 * Math.sin(rho * 0.21 + ph * 3)); wp.push([x, g - 2, z]); wr.push(mix(2.6, 4.6, sst(6, 80, h))); top.push(g + h); } const s = [0]; for (let k = 1; k < wp.length; k++) s.push(s[k - 1] + Math.hypot(wp[k][0] - wp[k - 1][0], top[k] - top[k - 1], wp[k][2] - wp[k - 1][2])); out.push({ id: id++, kind: 'wall', p: wp, r: wr, s, up: wp.map(() => [0, 1, 0] as V3), channel: wp.map(() => 0), ridge: 1, top, from: { id: m.id, s: m.s[Math.max(0, m.p.findIndex(q => q[1] > 14))] } }); }
    // one great fork in every limb
    { const k = Math.floor(m.p.length - 1 - (0.62 - 0.1 * f2) * (m.p.length - 1 - m.p.findIndex(q => q[1] > FORK))), b = m.p[k], b1 = m.p[k + 2], side = i % 2 ? 1 : -1; let a = Math.atan2(b1[2] - b[2], b1[0] - b[0]) + side * 0.62, x = b[0], z = b[2]; const q: V3[] = [[x, b[1] - 0.6, z]], rr = [m.r[k] * 0.82], F = D * 0.52, up = 62 + 34 * f3; for (let j = 1; j <= 6; j++) { const u = j / 6; a += -side * 0.13 + 0.17 * Math.sin(j * 2.1 + ph); x += Math.cos(a) * F / 6; z += Math.sin(a) * F / 6; q.push([x, b[1] + up * (1 - Math.pow(1 - u, 1.6)) + 3 * Math.sin(j * 1.9 + ph), z]); rr.push(mix(m.r[k] * 0.74, 1.2, Math.pow(u, 0.8))); } const f = strand(id++, 'limb', q, rr, null, 1, 3.0); f.from = { id: m.id, s: m.s[k] }; out.push(f); }
    // its thin end runs on through the meadow, half of it under the soil
    if (L > outer + 12) { const [x, z] = at(outer), [x1, z1] = at(outer + 6); const o = root('side', x, m.p[0][1], z, Math.atan2(z1 - z, x1 - x), Math.min(L - outer, 90), thick(outer) * 0.96, 0.30, { id: m.id, s: 0 }, 0.16, 0.1); if (seen(x, z)) fork(o, 3); }
    // and it forks: younger roots leave it on both sides
    const ns = 4; for (let q = 0; q < ns; q++) { const rho = 92 + 74 * (q + 0.7 * Q()) / ns; let k0 = 0, bd = 1e9; m.p.forEach((o, k) => { if (o[1] > 8) return; const e = Math.abs(Math.hypot(o[0], o[2]) - rho); if (e < bd) { bd = e; k0 = k; } }); const o = m.p[k0], o1 = m.p[k0 + 2], rr = Math.min(2.4, m.r[k0] * 0.50); if (arch[i] && rho > 108) continue; const back = Math.atan2(o[2] - o1[2], o[0] - o1[0]) + (q % 2 ? 1 : -1) * (0.45 + 0.45 * Q()); const c = root('side', o[0], o[1] - m.r[k0] * 0.25, o[2], back, 30 + 40 * Q(), rr, 0.22, { id: m.id, s: m.s[k0] }); if (seen(o[0], o[2])) fork(c, 3); }
  });
  // --- the hollow: roots reach for the pool on both sides of the way, some climb the rim of the old stump and drink ----------
  [[-25, 127, 3.4, 0], [-17.5, 151, 3.0, 1], [-11, 131, 3.2, 0], [10.5, 151.5, 2.8, 1], [15, 128, 3.3, 0], [20.5, 152, 2.9, 1], [26, 134, 3.2, 0]].forEach(([a, end, r0, drink], q) => {
    const sp: V3[] = [], sr: number[] = []; const n = 17, ph = Q() * 6.28; for (let k = 0; k <= n; k++) { const v = k / n, rho = mix(56, end, v); const an = H0 + a * deg * (drink ? mix(1, 0.62, sst(0.35, 1, v)) : 1) + (0.045 * Math.sin(v * 5.5 + ph) + 0.022 * Math.sin(v * 11 + q)) * sst(0, 0.35, v) * (drink ? 1 - 0.8 * sst(0.75, 1, v) : 1); const x = Math.cos(an) * rho, z = Math.sin(an) * rho; const rad = mix(r0, 0.45, Math.pow(v, 0.52)) * (1 + 0.10 * Math.sin(v * 23 + ph)); const g = gnd(x, z); let y = g + rad * mix(0.75, 0.42, v) + (0.12 + 0.34 * rad) * Math.sin(ph + v * (9 + 2 * (q % 3))) * sst(0.10, 0.3, v); if (drink) y = mix(y, g + rad * 0.55, sst(0.62, 0.78, v)); if (!drink && v > 0.9) y = g - rad * 1.4; if (k === 0) y = g + 4.6; else if (k === 1) y = Math.max(y, g + 2.2); if (drink && k === n) y = POOL_Y - TREE_Y - 0.75; sp.push([x, y, z]); sr.push(rad); }
    const o = strand(id++, 'side', sp, sr, null, 0.4, 1.2); o.fine = true; o.from = 'pool'; out.push(o); fork(o, 3); });
  // --- the ramp: one strand that wraps the others, hollowed like a half-pipe. it comes in between two walls, goes once around behind the trunk and passes over the rose ----------------------
  {
    const elbow: number[][] = []; const p: V3[] = [], r: number[] = [], c: number[] = []; const a0 = H0 - 44 * deg; const n = 13; for (let k = 0; k < n; k++) { const u = k / (n - 1); const rho = mix(338, 84, Math.pow(u, 0.95)); const a = a0 - 0.13 * Math.sin(u * 4.6 + 0.6) * sst(0.75, 0.2, u) - 0.05 * (1 - u); const x = Math.cos(a) * rho, z = Math.sin(a) * rho; const rad = mix(3.3, 7.6, sst(0.58, 1, u)); p.push([x, mound(x, z) - TREE_Y + mix(-3.7, 5.6, sst(0.52, 1, u)), z]); r.push(rad); c.push(sst(0.0, 0.12, u)); }
    const turns = 408 * deg, y0 = 15, y1 = 172, m = 34; for (let k = 1; k <= m; k++) { const u = k / m; const a = a0 - 0.12 - turns * u; const y = mix(y0, y1, u * 0.93 + 0.07 * u * u); /* it loses strength as it climbs, and lies closer to the trunk the thinner it gets */ const rc = mix(7.6, 5.0, Math.pow(u, 0.85)) * (1 + 0.07 * Math.sin(u * 47 + 1) + 0.04 * Math.sin(u * 103)); const grown = 0.62 * Math.exp(-((u / 0.09) ** 2)) + 0.80 * Math.exp(-(((1 - u) / 0.12) ** 2)); const q = trunkR(y) + strandR(y) + rc * (mix(0.60, 0.40, u) - grown); p.push([Math.cos(a) * q, y, Math.sin(a) * q]); r.push(rc); c.push(1); }
    const aE = a0 - 0.12 - turns, tx = Math.sin(aE), tz = -Math.cos(aE); const e = p[p.length - 1]; /* it leaves the trunk as a limb like any other: elbows, a knee, and two forks */ let hx = Math.atan2(tz, tx), X = e[0], Y = y1, Z = e[2]; const turn = [0.16, 0.50, 0.24, -0.22, 0.30, -0.40, -0.30, 0.30, 0.22, -0.2], rise = [9, 21, 27, 13, 12, 22, 20, 11, 11, 10]; for (let k = 0; k < 10; k++) { const u = (k + 1) / 10; hx += turn[k]; X += Math.cos(hx) * 27; Z += Math.sin(hx) * 27; Y += rise[k]; p.push([X, Y, Z]); r.push(mix(5.4, 1.7, Math.pow(u, 0.8)) * (k === 1 || k === 5 ? 1.14 : 1)); c.push(sst(0.34, 0.14, u)); elbow.push([X, Y, Z, hx, r[r.length - 1]]); }
    out.push(strand(id++, 'ramp', p, r, c, 1.15, 2.3, (q) => { const h = Math.hypot(q[0], q[2]); const k = sst(100, 70, h) * sst(9, 26, q[1]) * 0.62; const v: V3 = [-q[0] / (h + 1e-6) * k, 1, -q[2] / (h + 1e-6) * k]; const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }));
    for (const [k, side, L, up] of [[2, 0.95, 108, 62], [6, -0.85, 86, 50]]) { const [x0, y0, z0, h, r0] = elbow[k]; let a = h + side, x = x0, z = z0; const q: V3[] = [[x0, y0 - 0.4, z0]], rr = [r0 * 0.80]; for (let i = 1; i <= 6; i++) { const u = i / 6; a += -side * 0.16 + 0.22 * Math.sin(i * 2.3 + k); x += Math.cos(a) * L / 6; z += Math.sin(a) * L / 6; q.push([x, y0 + up * (1 - Math.pow(1 - u, 1.5)) + 2.5 * Math.sin(i * 1.9), z]); rr.push(mix(r0 * 0.72, 1.1, u)); } out.push(strand(id++, 'limb', q, rr, null, 1)); }
  }
  // --- heartwood, four leaders into the dome, and the broken limb ----------------------------------
  out.push(strand(id++, 'core', [[0, -8, 0], [0, 30, 0], [2, 90, -1], [0, 150, 2], [-1, 186, 0]], [41, 36, 31, 26, 17], null, 0.6, 5));
  [[0.6, 470, 48], [2.2, 486, 66], [3.9, 458, 88], [5.4, 474, 72]].forEach(([a, y, d], i) => { const p: V3[] = [[Math.cos(a) * 9, 152, Math.sin(a) * 9]]; const r = [11.5]; for (let k = 1; k <= 8; k++) { const u = k / 8; p.push([Math.cos(a + u * 0.5) * (9 + d * u * u) + 6 * Math.sin(u * 6 + i), mix(152, y, u), Math.sin(a + u * 0.5) * (9 + d * u * u) + 6 * Math.cos(u * 5 + i * 2)]); r.push(mix(10.5, 1.9, Math.pow(u, 0.72))); } out.push(strand(id++, 'limb', p, r, null, 0.9, 3.0)); });
  { const c = Math.cos(ROSE.ang), s = Math.sin(ROSE.ang), K = ROSE.k; out.push(strand(id++, 'stub', [[c * 18, ROSE.y - 6 * K, s * 18], [c * 36, ROSE.y - 2 * K, s * 36], [c * (ROSE.out + 5 * K), ROSE.y + 0.8 * K, s * (ROSE.out + 5 * K)]], [9 * K, 9.6 * K, 10.4 * K], null, 0.6, 2)); }
  return out;
}

let S: Strand[] | null = null; let RAMP = -1; const CELL = 12; const grid = new Map<number, number[]>(); let segs: Float64Array; let segI: Int32Array; let segW: Uint8Array;
const key = (x: number, y: number, z: number) => (((x + 64) & 255) << 16) | (((y + 16) & 255) << 8) | ((z + 64) & 255);
export function strands() { if (S) return S; S = build(); RAMP = S.findIndex(s => s.kind === 'ramp'); index(); const more = creepers(S.length); S.push(...more); grid.clear(); index(); return S; }
/** roots that have grown over the rim of the medallion and hold the old wood like fingers: each is laid down on the wood that is there */
function creepers(id: number): Strand[] {
  const out: Strand[] = [], c = Math.cos(ROSE.ang), s = Math.sin(ROSE.ang), ct = Math.cos(ROSE.tilt), Z: V3 = [c * ct, Math.sin(ROSE.tilt), s * ct], X: V3 = [s, 0, -c], Y: V3 = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]], K = ROSE.k; const at = (x: number, y: number, h: number): V3 => [c * ROSE.out + X[0] * x + Y[0] * y + Z[0] * h, ROSE.y + X[1] * x + Y[1] * y + Z[1] * h, s * ROSE.out + X[2] * x + Y[2] * y + Z[2] * h];
  for (const [a0, swing, end, r0] of [[2.55, 0.55, 5.4, 1.05], [2.02, -0.42, 6.3, 0.70], [-0.95, 0.60, 5.0, 1.15], [-1.42, -0.38, 6.2, 0.78], [-2.35, 0.45, 5.9, 0.90], [0.28, -0.40, 6.4, 0.62]]) {
    const n = 16, q: { x: number; y: number; h: number; r: number }[] = []; for (let k = 0; k <= n; k++) { const v = k / n, lat = K * mix(17, end, Math.pow(v, 0.85)), a = a0 + swing * Math.sin(v * 2.4) + 0.09 * Math.sin(v * 8 + a0 * 3), x = Math.cos(a) * lat, y = Math.sin(a) * lat; let h = 7 * K, hit = false; for (let i = 0; i < 90; i++) { const p = at(x, y, h), d = sdTree(p[0], p[1], p[2]); if (d < 0.05) { hit = true; break; } h -= Math.min(Math.max(0.04, d * 0.9), 3); if (h < -11 * K) break; } if (!hit) { if (q.length) break; continue; } q.push({ x, y, h, r: K * 0.9 * mix(r0, 0.16, Math.pow(v, 0.75)) }); }
    if (q.length < 6) continue; for (let it = 0; it < 2; it++) for (let k = 1; k < q.length - 1; k++) q[k].h = Math.max(q[k].h, (q[k - 1].h + 2 * q[k].h + q[k + 1].h) / 4); const m = q.length - 1; const sp = q.map((e, k) => at(e.x, e.y, e.h + e.r * (k === 0 ? -0.9 : k === m ? -0.8 : 0.30))); const o = strand(id++, 'side', sp, q.map(e => e.r), null, 0.3, 0.8); o.fine = true; o.from = 'pool'; out.push(o); }
  // the coil holds the trunk the way a strangler fig does: fingers leave it above and below, run down over the bark and go into it, thickest where it begins and ends
  const rp = S![RAMP]; let i0 = rp.p.findIndex(q => Math.hypot(q[0], q[2]) < 80 && q[1] > 13), i1 = rp.p.findIndex((q, i) => i > i0 && q[1] > 171); if (i1 < 0) i1 = rp.p.length - 1; const R0 = rnd(97); for (let f = 0; f < 26; f++) {
    const w = f < 6 ? R0() * 0.05 : f < 13 ? 1 - R0() * 0.07 : 0.06 + 0.86 * ((f - 13) / 13) + 0.03 * R0(), i = Math.round(mix(i0, i1, clamp(w))), b = rp.p[i], rc = rp.r[i], down = f % 3 !== 1 ? -1 : 1, end = f < 13; const an = Math.atan2(b[2], b[0]), L = (end ? 22 : 14) + 16 * R0(), lean = (R0() - 0.5) * 0.9 - 0.25, ph = R0() * 6.28, r0 = (end ? 1.7 : 1.1) * (0.75 + 0.5 * R0()); const n = 15, q: number[][] = [];
    for (let k = 0; k <= n; k++) { const v = k / n, y = b[1] + down * (rc * 0.15 + L * v), a = an + lean * v * L / 60 + 0.05 * Math.sin(v * 5 + ph) * v; if (y < 3) break; let R = trunkR(y) + strandR(y) + rc * 2.2 + 3, hit = false; for (let m = 0; m < 46; m++) { const d = sdTree(Math.cos(a) * R, y, Math.sin(a) * R); if (d < 0.08) { hit = true; break; } R -= Math.min(Math.max(0.06, d * 0.85), 4); if (R < 24) break; } if (!hit) break; q.push([a, y, R, mix(r0, 0.13, Math.pow(v, 0.7))]); }
    if (q.length < 6) continue; for (let it = 0; it < 3; it++) for (let k = 1; k < q.length - 1; k++) q[k][2] = Math.max(q[k][2], (q[k - 1][2] + 2 * q[k][2] + q[k + 1][2]) / 4); const m = q.length - 1; const o = strand(id++, 'side', q.map(([a, y, R, r], k) => { const e = R + r * (k === 0 ? -0.8 : k === m ? -0.9 : 0.25); return [Math.cos(a) * e, y, Math.sin(a) * e] as V3; }), q.map(e => e[3]), null, 0.3, 0.8); o.fine = true; o.from = 'pool'; out.push(o); }
  return out;
}
function index() {
  // every segment registers in all cells it can influence (radius + blend margin)
  const a: number[] = [], b: number[] = [], w: number[] = []; let n = 0; for (const st of S!) for (let i = 0; i < st.p.length - 1; i++) { const p = st.p[i], q = st.p[i + 1], T = st.top; a.push(p[0], p[1], p[2], q[0], q[1], q[2], st.r[i], st.r[i + 1]); b.push(st.id, i); w.push(T ? 1 : 0); const m = Math.max(st.r[i], st.r[i + 1]) + 6; const lo = [0, 1, 2].map(k => Math.floor((Math.min(p[k], q[k]) - m) / CELL)), hi = [0, 1, 2].map(k => Math.floor(((T && k === 1 ? Math.max(T[i], T[i + 1]) : Math.max(p[k], q[k])) + m) / CELL)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(n); } n++; }
  segs = new Float64Array(a); segI = new Int32Array(b); segW = new Uint8Array(w);
}
export interface Hit { d: number; id: number; id2: number; seg: number; t: number }
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const vn = (x: number, y: number, s: number) => { const h = (i: number, j: number) => { let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }; const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return mix(mix(h(i, j), h(i + 1, j), f), mix(h(i, j + 1), h(i + 1, j + 1), f), g); };
const best = new Float64Array(1024), bseg = new Int32Array(1024), bt = new Float64Array(1024); let thickOnly = false;
/** the baker fills its voxels without the thin roots and sweeps those as tubes */
export function onlyThick(on: boolean) { thickOnly = on; }
/** Signed distance to the wood. Returns 1e3 when nothing is within ~5 m. `h` receives who is closest. */
export function sdTree(x: number, y: number, z: number, h?: Hit): number {
  const L = strands(); const l = grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL))); if (!l) { if (h) h.d = 1e3; return 1e3; }
  const n = L.length; for (let i = 0; i < n; i++) best[i] = 1e3;
  for (const i of l) { const o = i * 8; if (segW[i]) { // a wall: how far beside its foot, how far below its edge
      const id = segI[i * 2], k = segI[i * 2 + 1], T = L[id].top!, X = segs[o], Z = segs[o + 2], bx = segs[o + 3] - X, bz = segs[o + 5] - Z, l2 = bx * bx + bz * bz; let t = ((x - X) * bx + (z - Z) * bz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const g = segs[o + 1] + (segs[o + 4] - segs[o + 1]) * t, top = T[k] + (T[k + 1] - T[k]) * t, sl = (T[k + 1] - T[k]) / Math.sqrt(l2), up = clamp((y - g) / (top - g)), hw = (segs[o + 6] + (segs[o + 7] - segs[o + 6]) * t) * (1 - 0.60 * up) + 2.6 * Math.exp(-Math.max(y - g - 2, 0) / 3.4); const dx = Math.hypot(x - X - bx * t, z - Z - bz * t) - hw + 0.9, dy = (y - top) / Math.sqrt(1 + sl * sl) + 0.9; const d = Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - 0.9; if (d < best[id]) { best[id] = d; bseg[id] = k; bt[id] = t; } continue; }
    const ax = segs[o], ay = segs[o + 1], az = segs[o + 2], bx = segs[o + 3] - ax, by = segs[o + 4] - ay, bz = segs[o + 5] - az; const px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - bx * t, ey = py - by * t, ez = pz - bz * t; const d = Math.sqrt(ex * ex + ey * ey + ez * ez) - (segs[o + 6] + (segs[o + 7] - segs[o + 6]) * t); const id = segI[i * 2]; if (d < best[id]) { best[id] = d; bseg[id] = segI[i * 2 + 1]; bt[id] = t; } }
  let d = 1e3, w = 1e3, id = -1, id2 = -1, w2 = 1e3;
  for (let i = 0; i < n; i++) { let b = best[i]; if (b > 900) continue; const st = L[i]; if (thickOnly && st.fine) continue;
    // bark ridges run along each strand; amplitude in metres
    if (b < 4 && st.top) { const c = coord(st, bseg[i], bt[i], x, y, z), e = c.u * 50.27; /* its fibres follow its edge, down from the trunk and out into the meadow */ b -= (vn(e * 0.21 + 1.4 * vn(c.v * 0.05, e * 0.04, i), c.v * 0.030, i + 5) - 0.5) * 1.9 + (vn(e * 0.055, c.v * 0.012, i + 9) - 0.5) * 2.6; }
    else if (b < 4 && st.ridge > 0) { const c = coord(st, bseg[i], bt[i], x, y, z); const rr = st.r[bseg[i]]; const m = Math.max(3, Math.round(rr < 6 ? rr * 1.7 : 10.2 + (rr - 6) * 0.8)); const v = c.v + 7 * vn(c.v * 0.06, i * 3.1, 5); const u = c.u * m; const k = vn2(u, v * (rr < 8 ? 0.055 : 0.036), m, i + 11); let am = 0.62 * st.ridge * Math.min(1.9, rr / 4); if (c.top > 0.35 && st.channel[bseg[i]] > 0) am *= 1 - 0.85 * st.channel[bseg[i]]; b -= (k - 0.5) * 2 * am;
      // the half-pipe: a second, wider tube is taken out of the top
      const ch = st.channel[bseg[i]]; if (ch > 0.01) { const e = c.lat, f = c.ht; const rc = rr * 0.98; const cut = rc - Math.hypot(e, f - rr * 1.16); b = -smin(-b, -(mix(-9, cut, ch)), 0.8); } }
    if (b < w) { w2 = w; id2 = id; w = b; id = i; } else if (b < w2) { w2 = b; id2 = i; } d = d > 900 ? b : smin(d, b, st.kind === 'stub' ? 3.2 * ROSE.k : st.fine ? 0.9 : st.top ? 5.5 : b < 5 && st.r[bseg[i]] > 8 ? 3.6 : 2.6); }
  // where limbs cross the half-pipe, riders and rain have worn a tunnel through them
  if (y > 17 && RAMP >= 0 && best[RAMP] < 14) { const st = L[RAMP], i = bseg[RAMP]; if (st.channel[i] > 0.5) { const c = coord(st, i, bt[RAMP], x, y, z), rr = st.r[i]; const open = rr * 0.90 - Math.hypot(c.lat, c.ht - rr * 1.09); if (open > -2) d = -smin(-d, -open, 0.7); } }
  // the gate: two strands never closed over it. bark has grown around the opening in rolls, the way it closes around a wound
  if (y < 86) { const c = Math.cos(HEART_ANG), s = Math.sin(HEART_ANG), al = x * c + z * s, la = z * c - x * s; if (Math.abs(la) < 46 && Math.abs(al) < 96) { const e = gate(al, la, y), dt = d; if (e < 24 && dt < 9 && dt > -12) { const wv = 0.35 * Math.sin(y * 0.19 + al * 0.05) + 0.3 * Math.sin(y * 0.43 + la); d = smin(d, Math.hypot(e - 2.5 - 0.4 * wv, dt + 0.2) - 3.0, 2.0); d = smin(d, Math.hypot(e - 8.4 - wv, dt + 0.3) - 2.3 - 0.4 * wv, 2.0); d = smin(d, Math.hypot(e - 13.4 - 1.3 * wv, dt + 0.5) - 1.8 - 0.4 * wv, 2.2); }
      if (e < 8) d = -smin(-d, e + 1.1 * (vn(y * 0.24 + la * 0.17, al * 0.045, 71) - 0.5) + 0.5 * (vn(y * 0.7 + la * 0.5, al * 0.10, 73) - 0.5), 1.8); } }
  // the wound is sawn flat by time: a plane through the stub, with new bark that has swollen all around it
  { const K = ROSE.k, c = Math.cos(ROSE.ang), s = Math.sin(ROSE.ang); const nx = c * Math.cos(ROSE.tilt), ny = Math.sin(ROSE.tilt), nz = s * Math.cos(ROSE.tilt); const qx = (x - c * ROSE.out) / K, qy = (y - ROSE.y) / K, qz = (z - s * ROSE.out) / K; const pl = qx * nx + qy * ny + qz * nz; const lat = Math.sqrt(Math.max(qx * qx + qy * qy + qz * qz - pl * pl, 0)); if (lat > 5 && lat < 19 && pl > -9 && pl < 6) { const a = Math.atan2(qy, qx * -s + qz * c); const w = 1.55 + 0.42 * Math.sin(a * 3 + 0.8) + 0.26 * Math.sin(a * 7 + 2.1) + 0.16 * Math.sin(a * 13); d = smin(d, (Math.hypot((lat - 10.9) * 0.62, pl + 0.75) - w) * K, 3.4 * K); }
    if (lat < 16 && pl > -8) { const dish = pl + 0.95 * sst(9.0, 7.4, lat) - 3.4 * sst(7.9, 10.4, lat); d = -smin(-d, (-dish - (lat > 13 ? (lat - 13) * 3 : 0)) * K, 0.7 * K); } }
  if (h) { h.d = d; h.id = id; h.id2 = id2; h.seg = id >= 0 ? bseg[id] : 0; h.t = id >= 0 ? bt[id] : 0; } return d;
}
/** value noise that wraps around the strand (m cells per turn) */
const vn2 = (u: number, v: number, m: number, s: number) => { const h = (i: number, j: number) => { i = ((i % m) + m) % m; let n = Math.imul(i + 1, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }; const i = Math.floor(u), j = Math.floor(v); let f = u - i, g = v - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); return mix(mix(h(i, j), h(i + 1, j), f), mix(h(i, j + 1), h(i + 1, j + 1), f), g); };
const C = { u: 0, v: 0, lat: 0, ht: 0, top: 0 };
/** strand coordinates: u = turn 0..1 around it (0.5 = its upper side / outer side), v = metres along it */
export function coord(st: Strand, i: number, t: number, x: number, y: number, z: number) {
  if (st.top) { /* metres below the edge, counted as turns of a trunk eight metres thick: one side positive, the other negative */ const a = st.p[i], b = st.p[i + 1], bx = b[0] - a[0], bz = b[2] - a[2], l = Math.hypot(bx, bz) || 1, sl = (st.top[i + 1] - st.top[i]) / l; C.lat = ((x - a[0]) * bz - (z - a[2]) * bx) / l; const e = Math.max(0, (st.top[i] + (st.top[i + 1] - st.top[i]) * t - y) / Math.sqrt(1 + sl * sl)); C.ht = e; C.u = (C.lat < 0 ? -1 : 1) * e / 50.27; C.v = st.s[i] + (st.s[i + 1] - st.s[i]) * t; C.top = 0; return C; }
  const a = st.p[i], b = st.p[i + 1], ua = st.up[i]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
  // reference up: world up for roots and limbs, away from the axis while climbing the trunk
  let ux = ua[0], uy = ua[1], uz = ua[2]; const k = st.kind === 'ramp' ? 0 : sst(0.55, 0.85, Math.abs(ty)); if (k > 0) { const h = Math.hypot(a[0], a[2]) + 1e-6; ux = mix(ux, a[0] / h, k); uy = mix(uy, 0, k); uz = mix(uz, a[2] / h, k); }
  const du = ux * tx + uy * ty + uz * tz; ux -= du * tx; uy -= du * ty; uz -= du * tz; const lu = Math.hypot(ux, uy, uz) || 1; ux /= lu; uy /= lu; uz /= lu; const sx = uy * tz - uz * ty, sy = uz * tx - ux * tz, sz = ux * ty - uy * tx;
  const px = x - (a[0] + (b[0] - a[0]) * t), py = y - (a[1] + (b[1] - a[1]) * t), pz = z - (a[2] + (b[2] - a[2]) * t); C.lat = px * sx + py * sy + pz * sz; C.ht = px * ux + py * uy + pz * uz; C.u = 0.5 + Math.atan2(C.lat, C.ht) / 6.283185307; C.v = st.s[i] + (st.s[i + 1] - st.s[i]) * t; C.top = C.ht / (Math.hypot(C.lat, C.ht) + 1e-6); return C;
}
/** outward normal by central differences */
export function gradTree(x: number, y: number, z: number, out: V3, e = 0.25): V3 { const a = sdTree(x + e, y, z) - sdTree(x - e, y, z), b = sdTree(x, y + e, z) - sdTree(x, y - e, z), c = sdTree(x, y, z + e) - sdTree(x, y, z - e); const l = Math.hypot(a, b, c) || 1; out[0] = a / l; out[1] = b / l; out[2] = c / l; return out; }
