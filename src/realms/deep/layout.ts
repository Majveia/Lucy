import * as THREE from 'three';
import { clamp, smooth, TAU } from '../../core/math';

/**
 * Where everything in the Deep stands. Abay, the ringed giant, sits at the world origin; its rings lie around the
 * plane y = 0. Every number that both the CPU (riding, collisions, cameras) and the GPU (pixels) need lives here and
 * is pasted into GLSL as a literal, so that the board touches exactly the surface you see.
 */
export const RP = 2200;            // radius of Abay at the cloud tops
export const HAT = 48;             // depth of the visible atmosphere above it
export const RIN = 2540, ROUT = 5400;
export const R0 = 3200, TH0 = Math.PI / 6;
/** azimuth 0 = -Z (the way the rider looks at the spawn), + = right; degrees */
export const dirOf = (az: number, el: number, o = new THREE.Vector3()) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return o.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
/** the place where the rider wakes up, and everything seen from there: azimuth, elevation, distance */
export const LOOK0 = new THREE.Vector3(R0 * Math.cos(TH0), 248, R0 * Math.sin(TH0));
export const from = (az: number, el: number, dist: number) => dirOf(az, el).multiplyScalar(dist).add(LOOK0);
/** degrees: where the first look goes. The orbit leaves the rider nine degrees to the right of it and bends back into it */
export const GAZE = 21; const gz = (GAZE * Math.PI) / 180, GX = Math.sin(gz), GZ = -Math.cos(gz);
/** One place with one god in it: the hole stands at the end of the road, twelve kilometres away and larger than the giant */
export const EYE_D = 12000; export const EYE = from(GAZE + 0.5, 5.2, EYE_D); export const RS = 1765;
/** disc frame of the Eye: columns side, axis, front. The rider's first look is four and a half degrees above its plane */
export const EYE_AXES = (() => { const to = LOOK0.clone().sub(EYE).normalize(), side = new THREE.Vector3(0, 1, 0).cross(to).normalize(), top = new THREE.Vector3().crossVectors(to, side); const inc = (4.6 * Math.PI) / 180, roll = (-2.4 * Math.PI) / 180; const y = top.clone().multiplyScalar(Math.cos(inc)).addScaledVector(to, Math.sin(inc)).applyAxisAngle(to, roll).normalize(); const x = side.addScaledVector(y, -side.dot(y)).normalize(); return { x, y, z: new THREE.Vector3().crossVectors(x, y) }; })();
/** The river. Where the rider wakes up the hole wins: on the radius TH0 every ringlet leaves its orbit and runs on along a
 *  much wider arc (R), converging (squeeze), lifting off the plane (lift0..lift1, metres of travel) into the plane of the
 *  disc, until it has become part of it (end0..end1). Behind the giant the ring fills up again. */
export const RIVER = { R: 11400, lift0: 700, lift1: 3380, end0: 3500, end1: 4900, squeeze: 0.6 };
const NX = Math.cos(TH0), NZ = Math.sin(TH0), TX = Math.sin(TH0), TZ = -Math.cos(TH0);
/** ring coordinates of a point: radius in the profile, angle the pattern sees, unit vector across the ringlets, metres of travel on the river (-1 on the ring), squeeze */
export interface RC { r: number; th: number; ex: number; ez: number; t: number; k: number }
export function ringCoord(x: number, z: number, o: RC = { r: 0, th: 0, ex: 0, ez: 0, t: -1, k: 1 }): RC {
  const a = x * TX + z * TZ, b = x * NX + z * NZ; if (a <= 0 || b <= 0) { const r = Math.max(Math.hypot(x, z), 1e-3); o.r = r; o.th = Math.atan2(z, x); o.ex = x / r; o.ez = z / r; o.t = -1; o.k = 1; return o; }
  const qb = b - (R0 - RIVER.R), rb = Math.hypot(a, qb); o.t = Math.atan2(a, qb) * RIVER.R; o.k = 1 - (1 - RIVER.squeeze) * smooth(0, RIVER.lift1, o.t); o.r = R0 + (rb - RIVER.R) / o.k; o.th = TH0 - o.t / R0; o.ex = (TX * a + NX * qb) / rb; o.ez = (TZ * a + NZ * qb) / rb; return o;
}
/** the other way round: a place on the river */
export const onRiver = (r: number, t: number) => { const k = 1 - (1 - RIVER.squeeze) * smooth(0, RIVER.lift1, t), rb = RIVER.R + (r - R0) * k, a = t / RIVER.R, c = Math.cos(a) * rb + R0 - RIVER.R, s = Math.sin(a) * rb; return { x: NX * c + TX * s, z: NZ * c + TZ * s, yaw: a - TH0 }; };
/** share of matter left */
export const matter = (c: RC) => (c.t >= 0 ? 1 - smooth(RIVER.end0, RIVER.end1, c.t) : c.th > -1 ? 1 : 1 - smooth(-2.55, -2.1, c.th));
/** The giant's shadow. The disc is wide, so the edge of the dark could lie anywhere inside a broad twilight; it lies where a
 *  point on the far side of the disc sets behind the limb. That point is chosen so that the rider, who wakes up in the
 *  dark, crosses the edge a few seconds after his first look, just when the Eye has cleared the limb. */
export const DAWN = LOOK0.clone().add(new THREE.Vector3(GX * 128, 96, GZ * 128));
export const LAMP = (() => { const p = new THREE.Vector3(), d = new THREE.Vector3(); const miss = (k: number) => { p.copy(EYE).addScaledVector(EYE_AXES.x, -k * RS); d.copy(p).sub(DAWN).normalize(); const s = -DAWN.dot(d); return p.copy(DAWN).addScaledVector(d, s).length() - RP; }; let a = -4, b = 12; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (miss(m) > 0) a = m; else b = m; } return EYE.clone().addScaledVector(EYE_AXES.x, -a * RS); })();
/** width of the edge in metres of clearance above the cloud tops */
export const EDGE = 13;
/** the great standing wave the rider wakes up on: centre x, z, height, spread across and along the first look */
export const HILL = [R0 * Math.cos(TH0) - 100 * GX, R0 * Math.sin(TH0) - 100 * GZ, 120, 640, 720];
/** its lip: centre x, z, height, spread across and along, turn */
export const LIP = [R0 * Math.cos(TH0) - GX, R0 * Math.sin(TH0) - GZ, 3, 330, 60, 0.54];

// ------------------------------------------------------------------ the ring as a landscape
/** long swells: amplitude m, arms, radial wave number 1/m, phase */
export const SWELLS: [number, number, number, number][] = [[52, 9, 0.0010, 0], [38, 5, -0.0006, 0], [9, 17, 0.0042, 0.6], [2.6, 31, -0.009, 2.1]];
/** spiral density wave trains: start radius, amplitude, arms, length, first and last wavelength */
export const TRAINS: [number, number, number, number, number, number][] = [[2790, 2.6, 7, 330, 118, 44], [3235, 3.4, 5, 420, 150, 52], [3760, 2.2, 9, 300, 96, 40], [4420, 3.8, 6, 520, 190, 58]];

export interface H3 { h: number; r: number; s: number }
/** height of the ring surface and its slope along the radius and along the arc */
export function ringHeight(x: number, z: number, o: H3, C: RC = ringCoord(x, z)): H3 {
  const { r, ex, ez, t: tr, k } = C, a = C.th - TH0, q = r - R0; let h = 0, dr = 0, ds = 0;
  for (const [A, m, w, p] of SWELLS) { const f = m * a - w * q + p, c = Math.cos(f), s = Math.sin(f); h += A * c; dr += A * w * s; ds -= A * m * s; }
  for (const [r0, A, m, L, l0, l1] of TRAINS) { const u = r - r0; if (u <= 0 || u >= L) continue; const e0 = smooth(0, 0.12 * L, u), e1 = 1 - smooth(0.3 * L, L, u), c2 = (1 / l1 - 1 / l0) / L; const f = TAU * (u / l0 + 0.5 * c2 * u * u) - m * a; const E = A * e0 * e1, c = Math.cos(f), s = Math.sin(f); h += E * c; dr -= E * s * TAU * (1 / l0 + c2 * u); ds += E * s * m; }
  const hx = (x - HILL[0]) / HILL[3], hz = (z - HILL[1]) / HILL[4], g = HILL[2] * Math.exp(-hx * hx - hz * hz), gx = (-2 * g * hx) / HILL[3], gz = (-2 * g * hz) / HILL[4];
  const lc = Math.cos(LIP[5]), ls = Math.sin(LIP[5]), px = x - LIP[0], pz = z - LIP[1], la = (px * lc + pz * ls) / LIP[3], lb = (-px * ls + pz * lc) / LIP[4], lg = LIP[2] * Math.exp(-la * la - lb * lb), lx = -2 * lg * ((la * lc) / LIP[3] - (lb * ls) / LIP[4]), lz = -2 * lg * ((la * ls) / LIP[3] + (lb * lc) / LIP[4]); const Gx = gx + lx, Gz = gz + lz;
  const u = (r - RIN) / (ROUT - RIN); if (u > 0 && u < 1) { const i = Math.min(BANK_N - 1, Math.floor(u * BANK_N)) * 4; h += BANK[i]; dr += BANK[i + 1]; }
  o.h = h + g + lg; o.r = dr / k + Gx * ex + Gz * ez; o.s = ds / Math.max(tr >= 0 ? R0 : r, 1) - Gx * ez + Gz * ex;
  if (tr > RIVER.lift0) { const v = clamp((tr - RIVER.lift0) / (RIVER.lift1 - RIVER.lift0)), S = v * v * (3 - 2 * v), dS = (6 * v * (1 - v)) / (RIVER.lift1 - RIVER.lift0), n = EYE_AXES.y, hp = EYE.y - (n.x * (x - EYE.x) + n.z * (z - EYE.z)) / n.y, d = hp - o.h; o.h += d * S; o.r += (-(n.x * ex + n.z * ez) / n.y - o.r) * S; o.s += (-(-n.x * ez + n.z * ex) / n.y - o.s) * S - d * dS; }
  return o;
}
const f = (x: number) => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
export const RING_GLSL = /* glsl */ `
uniform sampler2D tBank; /* per ringlet: height of its bank, slope of its bank, kerb, corridor */
/* ring coordinates; the globals keep what goes with the last point asked for */
vec2 gE, gU; float gT, gK;
vec2 ringUV(vec2 p){ const vec2 N=vec2(${f(NX)},${f(NZ)}), T=vec2(${f(TX)},${f(TZ)}); float a=dot(p,T), b=dot(p,N); if(a<=0.0||b<=0.0){ float r=max(length(p),1e-3); gE=p/r; gT=-1.0; gK=1.0; gU=vec2(r,atan(p.y,p.x)); return gU; } float qb=b-(${f(R0 - RIVER.R)}), rb=length(vec2(a,qb)); gT=atan(a,qb)*${f(RIVER.R)}; gK=1.0-${f(1 - RIVER.squeeze)}*smoothstep(0.0,${f(RIVER.lift1)},gT); gE=(T*a+N*qb)/rb; gU=vec2(${f(R0)}+(rb-${f(RIVER.R)})/gK,${f(TH0)}-gT*${f(1 / R0)}); return gU; }
/* height of the ring surface: x height, y slope across the ringlets, z slope along them */
vec3 ringF(vec2 p, float fine){ vec2 rc=ringUV(p); float r=rc.x, a=rc.y-${f(TH0)}, q=r-${f(R0)}; vec3 h=vec3(0.0); float t,c,s;
${SWELLS.map(([A, m, k, p]) => `  t=${f(m)}*a-(${f(k)})*q+${f(p)}; c=cos(t); s=sin(t); h+=${f(A)}*vec3(c,(${f(k)})*s,-${f(m)}*s);`).join('\n')}
  if(fine>0.0){ float u,E;
${TRAINS.map(([r0, A, m, L, l0, l1]) => { const c2 = (1 / l1 - 1 / l0) / L; return `  u=r-${f(r0)}; if(u>0.0&&u<${f(L)}){ E=${f(A)}*fine*smoothstep(0.0,${f(0.12 * L)},u)*(1.0-smoothstep(${f(0.3 * L)},${f(L)},u)); t=${f(TAU)}*(u*${f(1 / l0)}+u*u*${(0.5 * c2).toExponential(5)})-${f(m)}*a; c=cos(t); s=sin(t); h+=E*vec3(c,-s*${f(TAU)}*(${f(1 / l0)}+${c2.toExponential(5)}*u),s*${f(m)}); }`; }).join('\n')}
  }
  h.y/=gK; h.z/=gT>=0.0?${f(R0)}:max(r,1.0); { vec2 q=(p-vec2(${f(HILL[0])},${f(HILL[1])}))/vec2(${f(HILL[3])},${f(HILL[4])}); float d=dot(q,q); if(d<14.0){ float g=${f(HILL[2])}*exp(-d); vec2 gr=-2.0*g*q/vec2(${f(HILL[3])},${f(HILL[4])}); vec2 e=gE; h+=vec3(g,dot(gr,e),dot(gr,vec2(-e.y,e.x))); } vec2 w=p-vec2(${f(LIP[0])},${f(LIP[1])}); const vec2 cs=vec2(${f(Math.cos(LIP[5]))},${f(Math.sin(LIP[5]))}); vec2 l=vec2(dot(w,cs)/${f(LIP[3])},dot(w,vec2(-cs.y,cs.x))/${f(LIP[4])}); float k=dot(l,l); if(k<14.0){ float g=${f(LIP[2])}*exp(-k); vec2 gr=-2.0*g*(cs*l.x/${f(LIP[3])}+vec2(-cs.y,cs.x)*l.y/${f(LIP[4])}); vec2 e=gE; h+=vec3(g,dot(gr,e),dot(gr,vec2(-e.y,e.x))); } } return h; }
float ringS(){ return gT<0.0?0.0:smoothstep(${f(RIVER.lift0)},${f(RIVER.lift1)},gT); }
float ringLeft(float t, float th){ if(t>=0.0) return 1.0-smoothstep(${f(RIVER.end0)},${f(RIVER.end1)},t); return th>-1.0?1.0:1.0-smoothstep(-2.55,-2.1,th); }
vec3 ringH(vec2 p, float fine){ vec3 h=ringF(p,fine); if(fine>0.0){ vec4 b=textureLod(tBank,vec2((gU.x-RIN)/(ROUT-RIN),0.5),0.0); h.x+=b.x*fine; h.y+=b.y*fine/gK; } float S=ringS(); if(S>0.0){ const vec3 n=vec3(${f(EYE_AXES.y.x)},${f(EYE_AXES.y.y)},${f(EYE_AXES.y.z)}), E=vec3(${f(EYE.x)},${f(EYE.y)},${f(EYE.z)}); float v=clamp((gT-${f(RIVER.lift0)})*${f(1 / (RIVER.lift1 - RIVER.lift0))},0.0,1.0), dS=6.0*v*(1.0-v)*${f(1 / (RIVER.lift1 - RIVER.lift0))}; float hp=E.y-(n.x*(p.x-E.x)+n.z*(p.y-E.z))/n.y, d=hp-h.x; h=vec3(h.x+d*S,mix(h.y,-dot(n.xz,gE)/n.y,S),mix(h.z,-dot(n.xz,vec2(-gE.y,gE.x))/n.y,S)-d*dS); } return h; }
/* normal at the point ringH was last asked for */
vec3 ringN(vec2 p, vec3 h){ vec2 es=vec2(-gE.y,gE.x); vec2 g=gE*h.y+es*h.z; return normalize(vec3(-g.x,1.0,-g.y)); }
`;

// ------------------------------------------------------------------ the ring as matter: a radial profile
export const PROF_N = 4096, BANK_N = 2048;
/** Separate ringlets with true gaps between them: inner and outer radius, optical depth, dust, reflectance, hue (0 warm .. 1 cold), bank (slope). The road is the one under the spawn. */
export const RINGLETS: [number, number, number, number, number, number, number][] = [
  [2566, 2730, 0.13, 0.85, 0.7, 0.7, 0.02], [2744, 2748, 0.9, 0.8, 0.9, 0.5, 0], [2762, 2784, 1.3, 0.5, 0.8, 0.45, 0], [2806, 3024, 1.5, 0.55, 0.62, 0.66, 0.012], [3040, 3046, 1.0, 0.8, 0.9, 0.6, 0],
  [3060, 3424, 2.3, 0.5, 0.86, 0.5, 0.010], [3438, 3442, 0.9, 0.9, 0.9, 0.7, 0], [3458, 3486, 1.8, 0.45, 0.95, 0.4, 0.05], [3512, 3946, 1.9, 0.5, 0.60, 0.70, 0.03],
  [3978, 3982, 0.8, 0.9, 0.9, 0.7, 0], [4014, 4040, 0.22, 0.9, 0.8, 0.8, 0], [4074, 4079, 1.0, 0.8, 0.9, 0.6, 0], [4108, 4566, 2.0, 0.5, 0.84, 0.46, 0.025], [4592, 4852, 0.60, 0.75, 0.62, 0.75, 0.03],
  [4880, 4884, 1.0, 0.8, 0.9, 0.6, 0], [4908, 5150, 1.6, 0.5, 0.86, 0.62, -0.03], [5182, 5190, 1.2, 0.6, 1, 0.6, 0], [5262, 5268, 0.9, 0.9, 1, 0.9, 0], [5292, 5312, 0.5, 0.9, 1, 0.9, 0], [5336, 5342, 1.0, 0.9, 1, 0.9, 0]];
/** calm lanes of bright powder between the rubble: radius, half width. The first one runs under the spawn. */
export const LANES: [number, number][] = [[R0, 27], [2900, 10], [3372, 7], [3640, 15], [3850, 9], [4290, 20], [4470, 9], [5030, 12]];
const fr = f; const N_ = PROF_N;
/** rgba of the first: optical depth, share of fine dust (forward scattering), reflectance, hue; of the second: bank height, bank slope, kerb, corridor */
export function ringProfile() {
  const N = N_, d = new Float32Array(N * 4); const h = (n: number, s: number) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
  const vn = (x: number, s: number) => { const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t); return h(i, s) * (1 - u) + h(i + 1, s) * u; };
  const fbm = (x: number, s: number, o: number) => { let a = 0.5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * vn(x, s + i); n += a; a *= 0.62; x *= 2.07; } return r / n; };
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, rr = RIN + x * (ROUT - RIN); let tau = 0, dust = 0.5, alb = 0.8, hue = 0.6; const f1 = fbm(x * 60, 1, 6), f2 = fbm(x * 240, 9, 5), f3 = fbm(x * 800, 21, 3);
    for (const [a, b, T, du, al, hu] of RINGLETS) { if (rr < a - 3 || rr > b + 3) continue; const w = Math.min(1.6, (b - a) * 0.3), m = smooth(a - w, a + w, rr) * (1 - smooth(b - w, b + w, rr)); if (m <= 0) continue; const e = Math.min(rr - a, b - rr), kerb = b - a > 20 && T > 0.3 ? Math.exp(-Math.max(e, 0) / 5) : 0; /* finer grooves: some are nearly empty */ const f0 = fbm(x * 15, 5, 3); const g = b - a > 20 ? (0.10 + 1.5 * smooth(0.34, 0.62, f0)) * (0.55 + 0.6 * smooth(0.30, 0.62, f1) + 0.5 * (f2 - 0.5)) : 1; const slit = b - a > 60 ? 1 - 0.86 * smooth(0.735, 0.77, f2 + 0.18 * (f3 - 0.5)) : 1; tau = m * T * (g * slit + 1.2 * kerb); dust = clamp(du + 0.55 * (f2 - 0.5) + 0.6 * smooth(0.55, 0.8, f1) - 0.3 * kerb); alb = clamp(al * (0.34 + 0.75 * smooth(0.32, 0.64, f0) + 0.36 * (f1 - 0.5) + 0.24 * (f2 - 0.5) + 0.2 * (f3 - 0.5)) + 0.35 * kerb, 0.08, 1); hue = clamp(hu + 0.35 * (f1 - 0.5) - 0.2 * kerb); }
    if (tau > 0.02) for (const [l, w] of LANES) { const k = Math.exp(-Math.pow((rr - l) / w, 4)), e = Math.exp(-Math.pow((Math.abs(rr - l) - w * 1.25) / (w * 0.18), 2)); tau += (2.3 - tau) * k; dust += (0.94 - dust) * k; alb += (0.72 - alb) * k; alb *= 1 - 0.55 * e; }
    d[i * 4] = tau; d[i * 4 + 1] = dust; d[i * 4 + 2] = alb; d[i * 4 + 3] = hue;
  }
  return d;
}
const BANK = (() => { const d = new Float32Array(BANK_N * 4); for (let i = 0; i < BANK_N; i++) { const rr = RIN + ((i + 0.5) / BANK_N) * (ROUT - RIN); let best = 1e9; for (const [a, b, , , , , k] of RINGLETS) { const out = Math.max(a - rr, rr - b, 0); if (out < best) { best = out; const w = b - a; d[i * 4] = (rr - (a + b) / 2) * k; d[i * 4 + 1] = k; d[i * 4 + 2] = out > 0 || w < 20 || RINGLETS.find(q => q[0] === a)![2] < 0.3 ? 0 : Math.exp(-Math.min(rr - a, b - rr) / 9); } } let c = 0; for (const [l, w] of LANES) c = Math.max(c, Math.exp(-Math.pow((rr - l) / (w * 1.15), 6))); d[i * 4 + 3] = c; }
  /* no step between two ringlets: a rider who crosses a slit at a hundred and fifty metres a second would be thrown over the moon */ for (let k = 0; k < 2; k++) { const q = Float32Array.from({ length: BANK_N }, (_, i) => d[i * 4]), W = 11; for (let i = 0; i < BANK_N; i++) { let a = 0, n = 0; for (let j = -W; j <= W; j++) { a += q[clamp(i + j, 0, BANK_N - 1)]; n++; } d[i * 4] = a / n; } } const st = (ROUT - RIN) / BANK_N; for (let i = 0; i < BANK_N; i++) d[i * 4 + 1] = (d[clamp(i + 1, 0, BANK_N - 1) * 4] - d[clamp(i - 1, 0, BANK_N - 1) * 4]) / (2 * st); return d; })();
export const bankData = () => BANK; void fr;

// ------------------------------------------------------------------ the four doors
/** they stand where the first look does not go: turn round and they are there */
export const NAVE = from(92, 9, 2350);
export const SEA = from(140, 16, 1900);
export const GARDEN = from(-142, 27, 1750);
export const DUNES = from(178, -4, 3000);

/** constants + helpers every shader of this realm shares */
export const DEEP_GLSL = /* glsl */ `
#ifndef DEEP_COMMON
#define DEEP_COMMON
#define RP ${f(RP)}
#define HAT ${f(HAT)}
#define RIN ${f(RIN)}
#define ROUT ${f(ROUT)}
uniform vec4 uEye;    /* centre, Schwarzschild radius in metres */
uniform mat3 uEyeM;   /* disc frame -> world; y is the axis */
uniform vec4 uEyeS;   /* ignite, wake, breath, gate */
uniform vec4 uPetal;  /* nave, sea, garden, dunes 0..1 */
uniform vec3 uEyeCol; /* irradiance the disc sends out, at 1 km */
uniform float uIgn;   /* ignite 0..1: life of the whole hub */
#define EYE_D2 ${f(EYE_D * EYE_D)}
/* The disc of the Eye is the only light there is. Direction to it, its falloff, and what is left of it past the giant's air: gold, ember, night */
#define LDIR(p) normalize(uEye.xyz-(p))
/* who flies high is lit by the crown, the arch of light over the hole: its shadow comes down steeper than the one of a stone */
#define LCROWN(p) normalize(uEye.xyz+uEyeM[1]*uEye.w*2.75-(p))
float dFall(vec3 p){ vec3 v=uEye.xyz-p; return min(EYE_D2/dot(v,v),3.4); }
const vec3 LAMP=vec3(${f(LAMP.x)},${f(LAMP.y)},${f(LAMP.z)});
/* clearance of the light's path above the giant, in units of the edge: below 0 night, above 2 day. Large where the giant is not in the way */
float dClear(vec3 p){ vec3 v=normalize(LAMP-p); float s=dot(p,v); if(s>0.0) return 60.0; return (length(p-v*s)-RP)*${f(1 / EDGE)}; }
vec3 dSunT(vec3 p){ vec3 v=uEye.xyz-p; float a=dClear(p); return exp(-vec3(0.42,1.35,3.9)*exp(-clamp(a*1.6,-5.0,30.0)))*min(EYE_D2/dot(v,v),3.4); }
/* the line itself: 1 where the first light touches */
float dDawn(vec3 p){ float a=dClear(p); return exp(-l_sq((a-1.1)/1.5)); }
/* the same light for the air, whose twilight is wide */
vec3 dSunA(vec3 p){ vec3 v=uEye.xyz-p; float D2=dot(v,v); v/=sqrt(D2); float s=dot(p,v); vec3 q=p-v*s; float a=(length(q)-RP)/14.0; vec3 t=exp(-vec3(0.50,1.45,4.0)*exp(-clamp(a,-7.0,30.0))); return mix(t,vec3(1.0),smoothstep(-60.0,60.0,s))*min(EYE_D2/D2,3.4); }
/* The giant is always seen against the light: the lamp that draws it is turned behind it, as seen from the lens, until only a crescent on the side of the hole is left. Whoever flies between the two sees it in full light. */
vec3 dLimb(){ vec3 l=normalize(uEye.xyz), c=normalize(uCam+1e-3); float k=dot(l,c); vec3 e=l-c*k; e/=max(length(e),1e-3); float a=acos(clamp(k,-1.0,1.0)); float w=acos(clamp(RP/max(length(uCam),RP*1.02),0.0,1.0))+1.40; /* the limb the lens sees, and ten degrees of day behind it */ a=mix(a,max(a,w),smoothstep(0.75,1.25,a)); return c*cos(a)+e*sin(a); }
/* the doors as well: whoever looks at one sees it against the light, black with one edge of gold on the side of the hole */
float gRim=0.70; /* how far round the light comes */
vec3 dRim(vec3 p){ vec3 l=LDIR(p), v=normalize(p-uCam+1e-3); float k=dot(l,v); vec3 e=l-v*k+vec3(0.0,0.06,0.0); e=normalize(e-v*dot(e,v)); float a=min(acos(clamp(k,-1.0,1.0)),gRim); return v*cos(a)+e*sin(a); }
/* and they sleep until somebody turns towards them: nave, sea, garden, dunes 0..1 */
uniform vec4 uTurn;
vec3 dSunG(vec3 p, vec3 v){ float s=dot(p,v); vec3 q=p-v*s; float a=(length(q)-RP)/14.0; vec3 t=exp(-vec3(0.50,1.45,4.0)*exp(-clamp(a,-7.0,30.0))); return mix(t,vec3(1.0),smoothstep(-60.0,60.0,s)); }
/* what the giant throws back at everything around it: soot and a little umber. The only cold light is hers */
vec3 dBlue(vec3 p, vec3 n){ float r=length(p); return vec3(0.0300,0.0235,0.0205)*(0.30+0.70*max(dot(n,-p/r)*0.5+0.5,0.0))*min(l_sq(3200.0/r),2.0)*uIgn; }
/* THE ONLY COLD LIGHT: the whale, a tube of night sky from her nose to her tail. What she sends to a face at p (n = 0: to air) */
uniform vec4 uWhA, uWhB, uWhC[4], uWhL; /* nose and half width; tail; tips of the flippers and of the flukes; her light, how much of her is here */
vec3 dCold(vec3 p, vec3 n){ if(uWhL.w<=0.0) return vec3(0.0); vec3 a=uWhA.xyz-p, u=uWhB.xyz-uWhA.xyz; float L2=max(dot(u,u),1.0), L=sqrt(L2), s=clamp(-dot(a,u)/L2,0.06,0.72); a+=u*s; float d=max(length(a),1.0), e=dot(n,n)<0.1?0.6:clamp((dot(n,a)/d+0.22)/1.22,0.0,1.0); return uWhL.rgb*(uWhA.w*L/(d*(L+1.6*d)))*e; }
/* what the giant's air leaves of the light of something far behind it */
vec3 dAir(vec3 ro, vec3 rd){ float s=-dot(ro,rd); if(s<=0.0) return vec3(1.0); float b=length(ro+rd*s)-RP; return exp(-vec3(0.62,1.45,3.4)*exp(-clamp(b,-8.0,900.0)/8.5)-vec3(1.4)*exp(-clamp(b,-8.0,900.0)/3.6)); }
/* bending of a direction seen from ro by the Eye's mass, first order */
vec3 dBend(vec3 ro, vec3 rd){ vec3 e=uEye.xyz-ro; float D=length(e); e/=D; float c=dot(rd,e); vec3 q=rd-e*c; float s=length(q); if(s<1e-4) return rd; q/=s; float b=D*s/uEye.w; float a=min((1.0+c)/max(b,2.6)*(1.0+1.47*0.5*(1.0+c)/max(b,2.6)),1.2); float ca=cos(a), sa=sin(a); /* rotate towards the mass */ return normalize(e*(c*ca+s*sa)+q*(s*ca-c*sa)); }
#endif
`;
