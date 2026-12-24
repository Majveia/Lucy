import * as THREE from 'three';
import { clamp, smooth, TAU } from '../../core/math';

/**
 * Where everything in the Deep stands. Abay, the ringed giant, sits at the world origin; its rings lie around the
 * plane y = 0. Every number that both the CPU (riding, collisions, cameras) and the GPU (pixels) need lives here and
 * is pasted into GLSL as a literal, so that the board touches exactly the surface you see.
 */
export const RP = 2200;            // radius of Abay at the cloud tops
export const HAT = 150;            // depth of the visible atmosphere above it
export const RIN = 2540, ROUT = 5400;
export const R0 = 3200, TH0 = Math.PI / 6;
/** azimuth 0 = -Z (the way the rider looks at the spawn), + = right; degrees */
export const dirOf = (az: number, el: number, o = new THREE.Vector3()) => { const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180; return o.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
/** the place where the rider wakes up, and everything seen from there: azimuth, elevation, distance */
export const LOOK0 = new THREE.Vector3(R0 * Math.cos(TH0), 248, R0 * Math.sin(TH0));
export const from = (az: number, el: number, dist: number) => dirOf(az, el).multiplyScalar(dist).add(LOOK0);
export const EYE = from(-11, 13.5, 7600); export const RS = 250;
/** disc frame of the Eye: columns side, axis, front. It leans towards the rider's first look and rolls a little */
export const EYE_AXES = (() => { const to = LOOK0.clone().sub(EYE).normalize(), side = new THREE.Vector3(0, 1, 0).cross(to).normalize(), top = new THREE.Vector3().crossVectors(to, side); const inc = (12.5 * Math.PI) / 180, roll = (-9 * Math.PI) / 180; const y = top.clone().multiplyScalar(Math.cos(inc)).addScaledVector(to, Math.sin(inc)).applyAxisAngle(to, roll).normalize(); const x = side.addScaledVector(y, -side.dot(y)).normalize(); return { x, y, z: new THREE.Vector3().crossVectors(x, y) }; })();
/** The stream: ringlets between two radii that the Eye has torn loose. Along the orbit (angle falls) they leave the
 *  plane between a0 and a1, from a1 on they lie in the plane of the accretion disc, at a2 they have become part of it. */
export const TORN = { r0: 3742, r1: 4520, a0: -0.18, a1: -1.12, a2: -1.64 };
/** The giant's shadow. The disc is wide, so the edge of the dark could lie anywhere inside a broad twilight; it lies where a
 *  point on the far side of the disc sets behind the limb. That point is chosen so that the rider, who wakes up in the
 *  dark, crosses the edge a few seconds after his first look, just when the Eye has cleared the limb. */
export const DAWN = LOOK0.clone().add(new THREE.Vector3(0, 96, -122));
export const LAMP = (() => { const p = new THREE.Vector3(), d = new THREE.Vector3(); const miss = (k: number) => { p.copy(EYE).addScaledVector(EYE_AXES.x, -k * RS); d.copy(p).sub(DAWN).normalize(); const s = -DAWN.dot(d); return p.copy(DAWN).addScaledVector(d, s).length() - RP; }; let a = -4, b = 12; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (miss(m) > 0) a = m; else b = m; } return EYE.clone().addScaledVector(EYE_AXES.x, -a * RS); })();
/** width of the edge in metres of clearance above the cloud tops */
export const EDGE = 13;
/** the great standing wave the rider wakes up on: centre x, z, height, spread across and along the first look */
export const HILL = [R0 * Math.cos(TH0) - 40, R0 * Math.sin(TH0) + 100, 165, 640, 330];
/** its lip: centre x, z, height, spread across and along, turn */
export const LIP = [R0 * Math.cos(TH0) + 2, R0 * Math.sin(TH0) + 0.6, 26, 330, 31, 0.20];

// ------------------------------------------------------------------ the ring as a landscape
/** long swells: amplitude m, arms, radial wave number 1/m, phase */
export const SWELLS: [number, number, number, number][] = [[52, 9, 0.0010, 0], [38, 5, -0.0006, 0], [9, 17, 0.0042, 0.6], [2.6, 31, -0.009, 2.1]];
/** spiral density wave trains: start radius, amplitude, arms, length, first and last wavelength */
export const TRAINS: [number, number, number, number, number, number][] = [[2790, 2.6, 7, 330, 118, 44], [3235, 3.4, 5, 420, 150, 52], [3760, 2.2, 9, 300, 96, 40], [4420, 3.8, 6, 520, 190, 58]];

export interface H3 { h: number; r: number; s: number }
/** height of the ring surface and its slope along the radius and along the arc */
export function ringHeight(x: number, z: number, o: H3): H3 {
  flat(x, z, o); const r = Math.hypot(x, z), er = 1 / Math.max(r, 1), u = (r - RIN) / (ROUT - RIN); if (u > 0 && u < 1) { const i = Math.min(BANK_N - 1, Math.floor(u * BANK_N)) * 4; o.h += BANK[i]; o.r += BANK[i + 1]; }
  if (r > TORN.r0 && r < TORN.r1) { const th = Math.atan2(z, x), t = clamp((TORN.a0 - th) / (TORN.a0 - TORN.a1)); if (t > 0 && th > -2) { const S = t * t * (3 - 2 * t), dS = (-6 * t * (1 - t)) / (TORN.a0 - TORN.a1), n = EYE_AXES.y, hp = EYE.y - (n.x * (x - EYE.x) + n.z * (z - EYE.z)) / n.y; const gr = (-(n.x * x + n.z * z) * er) / n.y, gs = (-(-n.x * z + n.z * x) * er) / n.y; const d = hp - o.h; o.h += d * S; o.r += (gr - o.r) * S; o.s = o.s + (gs - o.s) * S + d * dS * er; } }
  return o;
}
/** share of matter left on the torn ringlets */
export const tornLeft = (r: number, th: number) => (r <= TORN.r0 || r >= TORN.r1 || th > -1.2 ? 1 : Math.max(1 - smooth(-1.2, TORN.a2, th), smooth(-2.3, -2.9, th)));
function flat(x: number, z: number, o: H3): H3 {
  const r = Math.hypot(x, z), a = Math.atan2(z, x) - TH0, q = r - R0; let h = 0, dr = 0, ds = 0;
  for (const [A, m, k, p] of SWELLS) { const f = m * a - k * q + p, c = Math.cos(f), s = Math.sin(f); h += A * c; dr += A * k * s; ds -= A * m * s; }
  for (const [r0, A, m, L, l0, l1] of TRAINS) { const u = r - r0; if (u <= 0 || u >= L) continue; const e0 = smooth(0, 0.12 * L, u), e1 = 1 - smooth(0.3 * L, L, u), c2 = (1 / l1 - 1 / l0) / L; const f = TAU * (u / l0 + 0.5 * c2 * u * u) - m * a; const E = A * e0 * e1, c = Math.cos(f), s = Math.sin(f); h += E * c; dr -= E * s * TAU * (1 / l0 + c2 * u); ds += E * s * m; }
  const hx = (x - HILL[0]) / HILL[3], hz = (z - HILL[1]) / HILL[4], g = HILL[2] * Math.exp(-hx * hx - hz * hz), gx = (-2 * g * hx) / HILL[3], gz = (-2 * g * hz) / HILL[4], er = 1 / Math.max(r, 1);
  const lc = Math.cos(LIP[5]), ls = Math.sin(LIP[5]), px = x - LIP[0], pz = z - LIP[1], la = (px * lc + pz * ls) / LIP[3], lb = (-px * ls + pz * lc) / LIP[4], lg = LIP[2] * Math.exp(-la * la - lb * lb), lx = -2 * lg * ((la * lc) / LIP[3] - (lb * ls) / LIP[4]), lz = -2 * lg * ((la * ls) / LIP[3] + (lb * lc) / LIP[4]); const Gx = gx + lx, Gz = gz + lz;
  o.h = h + g + lg; o.r = dr + (Gx * x + Gz * z) * er; o.s = ds * er + (-Gx * z + Gz * x) * er; return o;
}
const f = (x: number) => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
export const RING_GLSL = /* glsl */ `
uniform sampler2D tBank; /* per ringlet: height of its bank, slope of its bank, kerb, corridor */
/* height of the ring surface: x height, y slope along the radius, z slope along the arc */
vec3 ringF(vec2 p, float fine){ float r=length(p), a=atan(p.y,p.x)-${f(TH0)}, q=r-${f(R0)}; vec3 h=vec3(0.0); float t,c,s;
${SWELLS.map(([A, m, k, p]) => `  t=${f(m)}*a-(${f(k)})*q+${f(p)}; c=cos(t); s=sin(t); h+=${f(A)}*vec3(c,(${f(k)})*s,-${f(m)}*s);`).join('\n')}
  if(fine>0.0){ float u,E;
${TRAINS.map(([r0, A, m, L, l0, l1]) => { const c2 = (1 / l1 - 1 / l0) / L; return `  u=r-${f(r0)}; if(u>0.0&&u<${f(L)}){ E=${f(A)}*fine*smoothstep(0.0,${f(0.12 * L)},u)*(1.0-smoothstep(${f(0.3 * L)},${f(L)},u)); t=${f(TAU)}*(u*${f(1 / l0)}+u*u*${(0.5 * c2).toExponential(5)})-${f(m)}*a; c=cos(t); s=sin(t); h+=E*vec3(c,-s*${f(TAU)}*(${f(1 / l0)}+${c2.toExponential(5)}*u),s*${f(m)}); }`; }).join('\n')}
  }
  h.z/=max(r,1.0); { vec2 q=(p-vec2(${f(HILL[0])},${f(HILL[1])}))/vec2(${f(HILL[3])},${f(HILL[4])}); float d=dot(q,q); if(d<14.0){ float g=${f(HILL[2])}*exp(-d); vec2 gr=-2.0*g*q/vec2(${f(HILL[3])},${f(HILL[4])}); vec2 e=p/max(r,1.0); h+=vec3(g,dot(gr,e),dot(gr,vec2(-e.y,e.x))); } vec2 w=p-vec2(${f(LIP[0])},${f(LIP[1])}); const vec2 cs=vec2(${f(Math.cos(LIP[5]))},${f(Math.sin(LIP[5]))}); vec2 l=vec2(dot(w,cs)/${f(LIP[3])},dot(w,vec2(-cs.y,cs.x))/${f(LIP[4])}); float k=dot(l,l); if(k<14.0){ float g=${f(LIP[2])}*exp(-k); vec2 gr=-2.0*g*(cs*l.x/${f(LIP[3])}+vec2(-cs.y,cs.x)*l.y/${f(LIP[4])}); vec2 e=p/max(r,1.0); h+=vec3(g,dot(gr,e),dot(gr,vec2(-e.y,e.x))); } } return h; }
float ringS(float r, float th){ if(r<${f(TORN.r0)}||r>${f(TORN.r1)}||th<-2.0) return 0.0; float t=clamp((${f(TORN.a0)}-th)*${f(1 / (TORN.a0 - TORN.a1))},0.0,1.0); return t*t*(3.0-2.0*t); }
float ringLeft(float r, float th){ if(r<=${f(TORN.r0)}||r>=${f(TORN.r1)}||th>-1.2) return 1.0; return max(smoothstep(${f(TORN.a2)},-1.2,th),1.0-smoothstep(-2.9,-2.3,th)); }
vec3 ringH(vec2 p, float fine){ vec3 h=ringF(p,fine); float r=length(p); if(fine>0.0){ vec4 b=textureLod(tBank,vec2((r-RIN)/(ROUT-RIN),0.5),0.0); h.x+=b.x*fine; h.y+=b.y*fine; } float th=atan(p.y,p.x), S=ringS(r,th); if(S>0.0){ const vec3 n=vec3(${f(EYE_AXES.y.x)},${f(EYE_AXES.y.y)},${f(EYE_AXES.y.z)}), E=vec3(${f(EYE.x)},${f(EYE.y)},${f(EYE.z)}); float t=clamp((${f(TORN.a0)}-th)*${f(1 / (TORN.a0 - TORN.a1))},0.0,1.0), dS=-6.0*t*(1.0-t)*${f(1 / (TORN.a0 - TORN.a1))}; float hp=E.y-(n.x*(p.x-E.x)+n.z*(p.y-E.z))/n.y; vec2 e=p/r; float gr=-dot(n.xz,e)/n.y, gs=-dot(n.xz,vec2(-e.y,e.x))/n.y, d=hp-h.x; h=vec3(h.x+d*S,mix(h.y,gr,S),mix(h.z,gs,S)+d*dS/r); } return h; }
vec3 ringN(vec2 p, vec3 h){ vec2 er=normalize(p); vec2 es=vec2(-er.y,er.x); vec2 g=er*h.y+es*h.z; return normalize(vec3(-g.x,1.0,-g.y)); }
`;

// ------------------------------------------------------------------ the ring as matter: a radial profile
export const PROF_N = 4096, BANK_N = 2048;
/** Separate ringlets with true gaps between them: inner and outer radius, optical depth, dust, reflectance, hue (0 warm .. 1 cold), bank (slope). The road is the one under the spawn. */
export const RINGLETS: [number, number, number, number, number, number, number][] = [
  [2562, 2580, 0.9, 0.7, 0.6, 0.5, 0.03], [2600, 2690, 0.030, 0.9, 0.7, 0.7, 0], [2712, 2726, 1.3, 0.5, 0.8, 0.45, 0], [2768, 2880, 0.80, 0.7, 0.6, 0.62, 0.05], [2896, 2912, 1.6, 0.5, 0.9, 0.4, 0], [2938, 2968, 1.3, 0.5, 0.85, 0.7, 0.03], [2974, 3030, 0.024, 0.95, 0.8, 0.8, 0], [3040, 3066, 1.6, 0.5, 0.95, 0.42, 0.03],
  [3096, 3290, 2.2, 0.5, 0.82, 0.6, 0.070], [3303, 3307, 0.9, 0.9, 0.9, 0.7, 0], [3322, 3356, 2.0, 0.45, 0.95, 0.4, 0.05], [3362, 3410, 0.028, 0.95, 0.8, 0.8, 0], [3420, 3434, 1.6, 0.5, 0.95, 0.75, 0], [3466, 3606, 1.6, 0.5, 0.78, 0.5, 0.06], [3624, 3628, 0.9, 0.9, 0.9, 0.6, 0], [3650, 3674, 1.7, 0.5, 0.95, 0.7, 0.02],
  [3746, 3764, 1.6, 0.5, 0.95, 0.45, 0.02], [3786, 3888, 2.0, 0.5, 0.78, 0.68, 0.02], [3908, 3922, 1.5, 0.5, 0.95, 0.4, 0.02], [3930, 3990, 0.028, 0.95, 0.8, 0.8, 0], [4004, 4212, 1.9, 0.5, 0.78, 0.55, 0.02], [4236, 4248, 1.6, 0.6, 1, 0.45, 0], [4284, 4316, 1.7, 0.5, 0.95, 0.75, 0], [4322, 4378, 0.024, 0.95, 0.8, 0.8, 0], [4392, 4440, 1.6, 0.5, 0.85, 0.42, 0.02], [4460, 4512, 1.7, 0.5, 0.9, 0.72, 0.02],
  [4562, 4573, 1.2, 0.7, 1, 0.5, 0], [4612, 4820, 0.85, 0.75, 0.7, 0.75, 0.04], [4850, 4866, 1.8, 0.5, 0.95, 0.5, 0], [4900, 4928, 1.5, 0.5, 0.9, 0.8, 0], [4980, 5062, 1.5, 0.5, 0.8, 0.65, -0.04], [5070, 5174, 0.022, 0.95, 0.8, 0.9, 0], [5182, 5197, 1.4, 0.6, 1, 0.6, 0], [5322, 5328, 0.9, 0.9, 1, 0.9, 0], [5340, 5349, 1.0, 0.9, 1, 0.9, 0]];
/** calm lanes of bright powder between the rubble: radius, half width. The first one runs under the spawn. */
export const LANES: [number, number][] = [[R0, 19], [2824, 9], [3532, 11], [3836, 10], [4100, 15], [4716, 14], [5020, 9]];
const fr = f; const N_ = PROF_N;
/** rgba of the first: optical depth, share of fine dust (forward scattering), reflectance, hue; of the second: bank height, bank slope, kerb, corridor */
export function ringProfile() {
  const N = N_, d = new Float32Array(N * 4); const h = (n: number, s: number) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
  const vn = (x: number, s: number) => { const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t); return h(i, s) * (1 - u) + h(i + 1, s) * u; };
  const fbm = (x: number, s: number, o: number) => { let a = 0.5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * vn(x, s + i); n += a; a *= 0.62; x *= 2.07; } return r / n; };
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N, rr = RIN + x * (ROUT - RIN); let tau = 0, dust = 0.5, alb = 0.8, hue = 0.6; const f1 = fbm(x * 60, 1, 6), f2 = fbm(x * 240, 9, 5), f3 = fbm(x * 800, 21, 3);
    for (const [a, b, T, du, al, hu] of RINGLETS) { if (rr < a - 3 || rr > b + 3) continue; const w = Math.min(1.6, (b - a) * 0.3), m = smooth(a - w, a + w, rr) * (1 - smooth(b - w, b + w, rr)); if (m <= 0) continue; const e = Math.min(rr - a, b - rr), kerb = b - a > 20 && T > 0.3 ? Math.exp(-Math.max(e, 0) / 5) : 0; /* finer grooves: some are nearly empty */ const g = b - a > 20 ? 0.30 + 1.1 * smooth(0.30, 0.62, f1) * (0.55 + 0.9 * f2) : 1; const slit = b - a > 60 ? 1 - 0.95 * smooth(0.70, 0.76, f2 + 0.18 * (f3 - 0.5)) : 1; tau = m * T * (g * slit + 1.2 * kerb); dust = clamp(du + 0.55 * (f2 - 0.5) + 0.6 * smooth(0.55, 0.8, f1) - 0.3 * kerb); alb = clamp(al * (0.55 + 0.5 * f1 + 0.35 * (f2 - 0.5) + 0.35 * (f3 - 0.5)) + 0.35 * kerb, 0.08, 1); hue = clamp(hu + 0.35 * (f1 - 0.5) - 0.2 * kerb); }
    if (tau > 0.02) for (const [l, w] of LANES) { const k = Math.exp(-Math.pow((rr - l) / w, 4)), e = Math.exp(-Math.pow((Math.abs(rr - l) - w * 1.25) / (w * 0.18), 2)); tau += (2.3 - tau) * k; dust += (0.94 - dust) * k; alb += (0.72 - alb) * k; alb *= 1 - 0.55 * e; }
    d[i * 4] = tau; d[i * 4 + 1] = dust; d[i * 4 + 2] = alb; d[i * 4 + 3] = hue;
  }
  return d;
}
const BANK = (() => { const d = new Float32Array(BANK_N * 4); for (let i = 0; i < BANK_N; i++) { const rr = RIN + ((i + 0.5) / BANK_N) * (ROUT - RIN); let best = 1e9; for (const [a, b, , , , , k] of RINGLETS) { const out = Math.max(a - rr, rr - b, 0); if (out < best) { best = out; const w = b - a; d[i * 4] = (rr - (a + b) / 2) * k; d[i * 4 + 1] = k; d[i * 4 + 2] = out > 0 || w < 20 || RINGLETS.find(q => q[0] === a)![2] < 0.3 ? 0 : Math.exp(-Math.min(rr - a, b - rr) / 9); } } let c = 0; for (const [l, w] of LANES) c = Math.max(c, Math.exp(-Math.pow((rr - l) / (w * 1.15), 6))); d[i * 4 + 3] = c; } return d; })();
export const bankData = () => BANK; void fr;

// ------------------------------------------------------------------ the four doors
export const NAVE = from(35, 7.5, 2350);
export const SEA = from(98, 13, 1900);
export const GARDEN = from(-158, 27, 1750);
export const DUNES = from(158, -4, 3000);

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
#define EYE_D2 ${f(7600 * 7600)}
/* The disc of the Eye is the only light there is. Direction to it, its falloff, and what is left of it past the giant's air: gold, ember, night */
#define LDIR(p) normalize(uEye.xyz-(p))
float dFall(vec3 p){ vec3 v=uEye.xyz-p; return min(EYE_D2/dot(v,v),3.4); }
const vec3 LAMP=vec3(${f(LAMP.x)},${f(LAMP.y)},${f(LAMP.z)});
/* clearance of the light's path above the giant, in units of the edge: below 0 night, above 2 day. Large where the giant is not in the way */
float dClear(vec3 p){ vec3 v=normalize(LAMP-p); float s=dot(p,v); if(s>0.0) return 60.0; return (length(p-v*s)-RP)*${f(1 / EDGE)}; }
vec3 dSunT(vec3 p){ vec3 v=uEye.xyz-p; float a=dClear(p); return exp(-vec3(0.42,1.35,3.9)*exp(-clamp(a*1.6,-5.0,30.0)))*min(EYE_D2/dot(v,v),3.4); }
/* the line itself: 1 where the first light touches */
float dDawn(vec3 p){ float a=dClear(p); return exp(-l_sq((a-1.1)/1.5)); }
/* the same light for the air, whose twilight is wide */
vec3 dSunA(vec3 p){ vec3 v=uEye.xyz-p; float D2=dot(v,v); v/=sqrt(D2); float s=dot(p,v); vec3 q=p-v*s; float a=(length(q)-RP)/50.0; vec3 t=exp(-vec3(0.50,1.45,4.0)*exp(-clamp(a,-7.0,30.0))); return mix(t,vec3(1.0),smoothstep(-90.0,90.0,s))*min(EYE_D2/D2,3.4); }
/* the cold counterweight: blue that the giant's own air throws back at everything around it */
vec3 dBlue(vec3 p, vec3 n){ float r=length(p); return vec3(0.0130,0.0370,0.0940)*(0.30+0.70*max(dot(n,-p/r)*0.5+0.5,0.0))*min(l_sq(3200.0/r),2.0)*uIgn; }
/* what the giant's air leaves of the light of something far behind it */
vec3 dAir(vec3 ro, vec3 rd){ float s=-dot(ro,rd); if(s<=0.0) return vec3(1.0); float b=length(ro+rd*s)-RP; return exp(-vec3(0.62,1.45,3.4)*exp(-clamp(b,-8.0,900.0)/36.0)-vec3(1.4)*exp(-clamp(b,-8.0,900.0)/13.0)); }
/* bending of a direction seen from ro by the Eye's mass, first order */
vec3 dBend(vec3 ro, vec3 rd){ vec3 e=uEye.xyz-ro; float D=length(e); e/=D; float c=dot(rd,e); vec3 q=rd-e*c; float s=length(q); if(s<1e-4) return rd; q/=s; float b=D*s/uEye.w; float a=min((1.0+c)/max(b,2.6)*(1.0+1.47*0.5*(1.0+c)/max(b,2.6)),1.2); float ca=cos(a), sa=sin(a); /* rotate towards the mass */ return normalize(e*(c*ca+s*sa)+q*(s*ca-c*sa)); }
#endif
`;
