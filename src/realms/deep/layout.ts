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
export const SUN = dirOf(-15.9, 9.4);
/** the great standing wave the rider wakes up on: centre x, z, height, spread across and along the first look */
export const HILL = [R0 * Math.cos(TH0) - 40, R0 * Math.sin(TH0) + 100, 165, 640, 330];

// ------------------------------------------------------------------ the ring as a landscape
/** long swells: amplitude m, arms, radial wave number 1/m, phase */
export const SWELLS: [number, number, number, number][] = [[52, 9, 0.0010, 0], [38, 5, -0.0006, 0], [9, 17, 0.0042, 0.6], [2.6, 31, -0.009, 2.1]];
/** spiral density wave trains: start radius, amplitude, arms, length, first and last wavelength */
export const TRAINS: [number, number, number, number, number, number][] = [[2790, 2.6, 7, 330, 118, 44], [3235, 3.4, 5, 420, 150, 52], [3760, 2.2, 9, 300, 96, 40], [4420, 3.8, 6, 520, 190, 58]];

export interface H3 { h: number; r: number; s: number }
/** height of the ring surface and its slope along the radius and along the arc */
export function ringHeight(x: number, z: number, o: H3): H3 {
  const r = Math.hypot(x, z), a = Math.atan2(z, x) - TH0, q = r - R0; let h = 0, dr = 0, ds = 0;
  for (const [A, m, k, p] of SWELLS) { const f = m * a - k * q + p, c = Math.cos(f), s = Math.sin(f); h += A * c; dr += A * k * s; ds -= A * m * s; }
  for (const [r0, A, m, L, l0, l1] of TRAINS) { const u = r - r0; if (u <= 0 || u >= L) continue; const e0 = smooth(0, 0.12 * L, u), e1 = 1 - smooth(0.3 * L, L, u), c2 = (1 / l1 - 1 / l0) / L; const f = TAU * (u / l0 + 0.5 * c2 * u * u) - m * a; const E = A * e0 * e1, c = Math.cos(f), s = Math.sin(f); h += E * c; dr -= E * s * TAU * (1 / l0 + c2 * u); ds += E * s * m; }
  const hx = (x - HILL[0]) / HILL[3], hz = (z - HILL[1]) / HILL[4], g = HILL[2] * Math.exp(-hx * hx - hz * hz), gx = (-2 * g * hx) / HILL[3], gz = (-2 * g * hz) / HILL[4], er = 1 / Math.max(r, 1);
  o.h = h + g; o.r = dr + (gx * x + gz * z) * er; o.s = ds * er + (-gx * z + gz * x) * er; return o;
}
const f = (x: number) => { const s = String(+x.toFixed(6)); return /[.e]/.test(s) ? s : s + '.0'; };
export const RING_GLSL = /* glsl */ `
/* height of the ring surface: x height, y slope along the radius, z slope along the arc */
vec3 ringH(vec2 p, float fine){ float r=length(p), a=atan(p.y,p.x)-${f(TH0)}, q=r-${f(R0)}; vec3 h=vec3(0.0); float t,c,s;
${SWELLS.map(([A, m, k, p]) => `  t=${f(m)}*a-(${f(k)})*q+${f(p)}; c=cos(t); s=sin(t); h+=${f(A)}*vec3(c,(${f(k)})*s,-${f(m)}*s);`).join('\n')}
  if(fine>0.0){ float u,E;
${TRAINS.map(([r0, A, m, L, l0, l1]) => { const c2 = (1 / l1 - 1 / l0) / L; return `  u=r-${f(r0)}; if(u>0.0&&u<${f(L)}){ E=${f(A)}*fine*smoothstep(0.0,${f(0.12 * L)},u)*(1.0-smoothstep(${f(0.3 * L)},${f(L)},u)); t=${f(TAU)}*(u*${f(1 / l0)}+u*u*${(0.5 * c2).toExponential(5)})-${f(m)}*a; c=cos(t); s=sin(t); h+=E*vec3(c,-s*${f(TAU)}*(${f(1 / l0)}+${c2.toExponential(5)}*u),s*${f(m)}); }`; }).join('\n')}
  }
  h.z/=max(r,1.0); { vec2 q=(p-vec2(${f(HILL[0])},${f(HILL[1])}))/vec2(${f(HILL[3])},${f(HILL[4])}); float d=dot(q,q); if(d<14.0){ float g=${f(HILL[2])}*exp(-d); vec2 gr=-2.0*g*q/vec2(${f(HILL[3])},${f(HILL[4])}); vec2 e=p/max(r,1.0); h+=vec3(g,dot(gr,e),dot(gr,vec2(-e.y,e.x))); } } return h; }
vec3 ringN(vec2 p, vec3 h){ vec2 er=normalize(p); vec2 es=vec2(-er.y,er.x); vec2 g=er*h.y+es*h.z; return normalize(vec3(-g.x,1.0,-g.y)); }
`;

// ------------------------------------------------------------------ the ring as matter: a radial profile
export const PROF_N = 4096;
/** calm lanes of bright powder between the rubble: radius, half width. The first one is the road under the spawn. */
export const LANES: [number, number][] = [[R0, 17], [2760, 9], [2985, 7], [3412, 10], [3655, 13], [3930, 8], [4560, 15], [4890, 9], [5210, 11]];
/** r optical depth, g share of fine dust (forward scattering), b reflectance, a hue (0 warm .. 1 cold) */
export function ringProfile() {
  const N = PROF_N, d = new Float32Array(N * 4); const h = (n: number, s: number) => { const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
  const vn = (x: number, s: number) => { const i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t); return h(i, s) * (1 - u) + h(i + 1, s) * u; };
  const fbm = (x: number, s: number, o: number) => { let a = 0.5, r = 0, n = 0; for (let i = 0; i < o; i++) { r += a * vn(x, s + i); n += a; a *= 0.62; x *= 2.07; } return r / n; };
  const plate = (x: number, a: number, b: number, w: number) => smooth(a - w, a + w, x) * (1 - smooth(b - w, b + w, x));
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N; let tau = 0, dust = 0.35, alb = 0.8, hue = 0.3;
    const f1 = fbm(x * 46, 1, 6), f2 = fbm(x * 210, 9, 5), f3 = fbm(x * 760, 21, 3);
    // C: a veil with sharp plateaus
    const C = plate(x, 0.012, 0.15, 0.004); tau += C * (0.34 + 0.34 * smooth(0.50, 0.62, f1) + 0.22 * f2 + 0.55 * plate(x, 0.052, 0.0585, 0.0008) + 0.8 * plate(x, 0.108, 0.1125, 0.0008));
    // B: the dense road
    const B = plate(x, 0.152, 0.545, 0.0035); tau += B * (0.75 + 1.9 * smooth(0.35, 0.72, f1) + 0.55 * f2);
    // the Silence: a dark gap with two thin wires in it
    const S = plate(x, 0.545, 0.632, 0.002); tau += S * (0.012 + 0.03 * smooth(0.5, 0.8, f2) + 0.95 * plate(x, 0.5735, 0.5765, 0.0004) + 0.35 * plate(x, 0.606, 0.6105, 0.0005));
    // A: calm, cold, with one narrow gap that a small moon keeps open
    const A = plate(x, 0.632, 0.948, 0.0022); tau += A * (0.55 + 0.5 * f1 + 0.28 * f2); tau *= 1 - 0.985 * plate(x, 0.8355, 0.8465, 0.0006);
    // F: a braided thread outside everything
    tau += 0.75 * Math.exp(-(((x - 0.981) / 0.0022) ** 2)) + 0.12 * Math.exp(-(((x - 0.9835) / 0.0075) ** 2));
    dust = clamp(0.16 + 0.75 * smooth(0.42, 0.75, fbm(x * 30 + 3, 33, 5)) + 0.3 * (f3 - 0.5) + 0.35 * S + 0.3 * C + 0.5 * smooth(0.96, 0.97, x));
    alb = clamp(0.42 + 0.5 * f1 + 0.34 * (f2 - 0.5) + 0.2 * (f3 - 0.5) - 0.28 * C, 0.1, 1);
    hue = clamp(0.42 + 0.5 * smooth(0.55, 0.75, x) + 0.35 * (fbm(x * 18, 51, 3) - 0.5));
    const rr = RIN + x * (ROUT - RIN); for (const [l, w] of LANES) { const k = Math.exp(-Math.pow((rr - l) / w, 4)), e = Math.exp(-Math.pow((Math.abs(rr - l) - w * 1.32) / (w * 0.22), 2)); tau = tau + (2.3 - tau) * k; dust = dust + (1 - dust) * k; alb = alb + (0.66 - alb) * k; hue = hue + (0.72 - hue) * k; alb *= 1 - 0.62 * e; tau *= 1 - 0.5 * e; }
    d[i * 4] = tau; d[i * 4 + 1] = dust; d[i * 4 + 2] = alb; d[i * 4 + 3] = hue;
  }
  return d;
}

// ------------------------------------------------------------------ the Eye and the four doors
export const from = (az: number, el: number, dist: number, y0 = 248) => dirOf(az, el).multiplyScalar(dist).add(new THREE.Vector3(R0 * Math.cos(TH0), y0, R0 * Math.sin(TH0)));
export const EYE = from(6.5, 13.2, 5600); export const RS = 185;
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
/* sunlight that reaches p after grazing the giant: gold, ember, then night */
vec3 dSunT(vec3 p){ float s=dot(p,uSunDir); vec3 q=p-uSunDir*s; float a=(length(q)-RP)/50.0; vec3 t=exp(-vec3(0.50,1.45,4.0)*exp(-clamp(a,-7.0,30.0))); return mix(vec3(1.0),t,smoothstep(90.0,-90.0,s)); }
/* what the giant's air leaves of the light of something far behind it */
vec3 dAir(vec3 ro, vec3 rd){ float s=-dot(ro,rd); if(s<=0.0) return vec3(1.0); float b=length(ro+rd*s)-RP; return exp(-vec3(0.62,1.45,3.4)*exp(-clamp(b,-8.0,900.0)/36.0)-vec3(1.4)*exp(-clamp(b,-8.0,900.0)/13.0)); }
/* bending of a direction seen from ro by the Eye's mass, first order */
vec3 dBend(vec3 ro, vec3 rd){ vec3 e=uEye.xyz-ro; float D=length(e); e/=D; float c=dot(rd,e); vec3 q=rd-e*c; float s=length(q); if(s<1e-4) return rd; q/=s; float b=D*s/uEye.w; float a=min((1.0+c)/max(b,2.6)*(1.0+1.47*0.5*(1.0+c)/max(b,2.6)),1.2); float ca=cos(a), sa=sin(a); /* rotate towards the mass */ return normalize(e*(c*ca+s*sa)+q*(s*ca-c*sa)); }
#endif
`;
