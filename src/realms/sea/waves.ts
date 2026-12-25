import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { LIB } from '../../core/glsl';
import { Pass, PingPong, makeRT } from '../../core/pass';
import { rng, TAU } from '../../core/math';
import { FX, FZ, LAYOUT_GLSL, layoutUniforms, ring, rise, seaAmp, seaCanyon, seaChop, seaRings, seaRise } from './layout';

/**
 * The spectrum of the sea, once, for both worlds.
 *   24 explicit long swells (8-14 s) that never tile, evaluated per vertex and on the CPU;
 *   4 FFT cascades (JONSWAP with directional spreading, capillary tail) for everything below 44 m.
 * The CPU adds the strongest bins of the first cascade from the very same h0, so `ground()` rides the drawn surface.
 */
export const NSW = 24, SW_Q = 1.15; const G = 9.81, CAP = 7.4e-5, PERIOD = 256, W0 = TAU / PERIOD;
export const CAS = [{ L: 389, rot: 0 }, { L: 83, rot: 0.62 }, { L: 18.7, rot: -0.87 }, { L: 4.3, rot: 1.31 }]; const BAND = [TAU / 46, TAU / 7.6, TAU / 1.7, TAU / 0.36, 1e9]; const LAM = [1.0, 0.95, 0.7, 0.35];
const quant = (w: number) => Math.round(w / W0) * W0; const omega = (k: number) => quant(Math.sqrt(G * k + CAP * k * k * k));

export const WAVE_GLSL = LAYOUT_GLSL + /* glsl */ `
#define NSW ${NSW}
uniform vec4 uSwA[NSW]; /* kx kz amplitude phase */ uniform vec4 uSwB[NSW]; /* dir.xz k omega */
struct Sea{ vec3 d; vec3 n; vec3 v; float var; vec2 amp; float wall; float J; vec3 rg; };
/* rest position -> displacement, normal, velocity of everything above 44 m; 'cell' = local mesh spacing, unresolved slope goes to var */
Sea seaBase(vec2 p, float cell){ Sea S; S.amp=seaAmp(p); vec3 d=vec3(0.0), v=vec3(0.0); vec4 j=vec4(0.0); float jx=0.0, var=0.0;
  for(int i=0;i<NSW;i++){ vec4 A=uSwA[i], B=uSwB[i]; float th=dot(A.xy,p)+A.w, s=sin(th), c=cos(th); float f=1.0-smoothstep(0.9,2.1,B.z*cell); float a=A.z*S.amp.x; var+=0.5*a*a*B.z*B.z*(1.0-f*f); a*=f; float q=a*${SW_Q.toFixed(2)};
    d+=vec3(-B.x*q*s,a*c,-B.y*q*s); v+=B.w*vec3(B.x*q*c,a*s,B.y*q*c); j.xy-=A.xy*a*s; float kc=q*c*B.z; j.z-=B.x*B.x*kc; j.w-=B.y*B.y*kc; jx-=B.x*B.y*kc; }
  S.J=(1.0+j.z)*(1.0+j.w)-jx*jx; S.wall=0.0; vec3 tx=vec3(1.0+j.z,j.x,jx), tz=vec3(jx,j.y,1.0+j.w); float al=dot(p,uAx.xy);
  if(al>1030.0&&al<1610.0){ vec4 k=seaCanyon(p,uTime); vec4 kx=seaCanyon(p+vec2(0.8,0.0),uTime)-seaCanyon(p-vec2(0.8,0.0),uTime), kz=seaCanyon(p+vec2(0.0,0.8),uTime)-seaCanyon(p-vec2(0.0,0.8),uTime); d+=k.xyz; tx+=kx.xyz/1.6; tz+=kz.xyz/1.6; S.wall=k.w; }
  if(uRise.x>0.001||uRise.z>0.001||uRing.x>0.001){ d.y+=seaRise(p); tx.y+=(seaRise(p+vec2(1.0,0.0))-seaRise(p-vec2(1.0,0.0)))*0.5; tz.y+=(seaRise(p+vec2(0.0,1.0))-seaRise(p-vec2(0.0,1.0)))*0.5; }
  S.rg=seaRings(p); d.y+=S.rg.x*smoothstep(26.0,9.0,cell); /* n knows nothing of the rings: in a mirror their slope is needed per pixel (seaRings().yz) */ S.d=d; S.v=v; S.var=var; S.n=normalize(cross(tz,tx)); return S; }
`;

const EVOLVE = LIB + /* glsl */ `
uniform sampler2D tH0; uniform float uT; uniform vec4 uLs; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec2 cm(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); } vec2 pk(vec2 a, vec2 b){ return vec2(a.x-b.y,a.y+b.x); }
void main(){ ivec2 q=ivec2(gl_FragCoord.xy), t=q/N, m=q-t*N; int c=t.x+2*t.y; vec2 n=vec2(m)-step(float(N/2),vec2(m))*float(N); vec2 k=L_TAU/uLs[c]*n; float kl=length(k); o0=o1=vec4(0.0); if(kl<1e-6) return; vec4 h0=texelFetch(tH0,q,0);
  float w=sqrt(9.81*kl+7.4e-5*kl*kl*kl); w=floor(w/${W0}+0.5)*${W0}; float ph=w*uT; vec2 e=vec2(cos(ph),-sin(ph)); vec2 h=cm(h0.xy,e)+cm(h0.zw,vec2(e.x,-e.y)), ih=vec2(-h.y,h.x); vec2 u=k/kl;
  o0=vec4(pk(ih*u.x,ih*u.y),pk(h,-h*k.x*u.y)); o1=vec4(pk(ih*k.x,ih*k.y),pk(-h*k.x*u.x,-h*k.y*u.y)); }`;
/* Stockham autosort, radix 4 with a radix 2 option, all four cascades side by side in one atlas */
const FFT = LIB + /* glsl */ `
uniform sampler2D tA,tB; uniform ivec3 uP; /* Ns, radix, horizontal */ layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
vec2 cm(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); } vec4 c4(vec4 a, vec2 b){ return vec4(cm(a.xy,b),cm(a.zw,b)); }
void main(){ ivec2 q=ivec2(gl_FragCoord.xy), t=q/N*N; bool hz=uP.z==1; int o=hz?q.x-t.x:q.y-t.y, R=uP.y, NR=uP.x*R, bl=o/NR, w=o-bl*NR, i=bl*uP.x+w%uP.x; float al=L_TAU*float(w)/float(NR); vec2 c1=vec2(cos(al),sin(al)); ivec2 st=hz?ivec2(N/R,0):ivec2(0,N/R), b=hz?ivec2(t.x+i,q.y):ivec2(q.x,t.y+i);
  o0=texelFetch(tA,b,0)+c4(texelFetch(tA,b+st,0),c1); o1=texelFetch(tB,b,0)+c4(texelFetch(tB,b+st,0),c1);
  if(R==4){ vec2 c2=cm(c1,c1), c3=cm(c2,c1); o0+=c4(texelFetch(tA,b+st*2,0),c2)+c4(texelFetch(tA,b+st*3,0),c3); o1+=c4(texelFetch(tB,b+st*2,0),c2)+c4(texelFetch(tB,b+st*3,0),c3); } }`;
const GATHER = /* glsl */ `
uniform sampler2D tA,tB; uniform ivec2 uOff; uniform float uLam; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
void main(){ ivec2 q=ivec2(gl_FragCoord.xy)+uOff; vec4 a=texelFetch(tA,q,0), b=texelFetch(tB,q,0); vec3 J=vec3(1.0+uLam*b.z,1.0+uLam*b.w,uLam*a.w); vec2 s=b.xy/max(J.xy,vec2(0.35)); o0=vec4(a.x*uLam,a.z,a.y*uLam,J.x*J.y-J.z*J.z); o1=vec4(s,s*s); }`;

export class Waves {
  readonly N: number; readonly uniforms: Record<string, { value: any }>; readonly disp: THREE.WebGLRenderTarget[] = [];
  private A = Array.from({ length: NSW }, () => new THREE.Vector4()); private B = Array.from({ length: NSW }, () => new THREE.Vector4());
  private phi0 = new Float64Array(NSW); private cpu!: Float64Array; private nCpu = 0; private tCpu = -1; private h0: THREE.DataTexture; private pp: PingPong; private ev: Pass; private ff: Pass; private ga: Pass; private tGpu = -1; private can = { x: 0, y: 0, z: 0 };
  readonly rots = CAS.map(c => { const s = Math.sin(c.rot), k = Math.cos(c.rot); return new THREE.Vector4(k / c.L, s / c.L, k, s); });
  constructor(private ctx: Ctx) {
    const lv = ctx.quality.level, N = this.N = lv >= 2 ? 256 : 128; const R = rng(4217); const toMe = Math.atan2(-FZ, -FX); // the swell comes from the moon
    const sets: [number, number, number, number, number, number][] = [[10, 9.2, 13.6, 0.0, 0.20, 0.66], [7, 7.2, 9.4, 0.95, 0.30, 0.30], [7, 4.9, 6.6, -0.35, 0.75, 0.17]]; let i = 0;
    for (const [n, t0, t1, dir, spread, std] of sets) for (let j = 0; j < n; j++, i++) { const T = t0 + (t1 - t0) * ((j + 0.15 + 0.7 * R()) / n), w = quant(TAU / T), k = (w * w) / G, th = toMe + dir + R.gauss() * spread * 0.55, a = std * Math.sqrt(2 / n) * (0.7 + 0.6 * R()); this.A[i].set(Math.cos(th) * k, Math.sin(th) * k, a, 0); this.B[i].set(Math.cos(th), Math.sin(th), k, w); this.phi0[i] = R() * TAU; }
    // JONSWAP h0 for the cascades
    const S = N * 2, data = new Float32Array(S * S * 4), U10 = 6, F = 6e4, wp = 22 * Math.cbrt((G * G) / (U10 * F)), al = 0.076 * Math.pow((U10 * U10) / (F * G), 0.22), wind = toMe + 0.42, gain = [0.62, 0.66, 0.6, 0.55]; const top: { m: number; kx: number; kz: number; re: number; im: number }[] = [];
    for (let c = 0; c < 4; c++) { const L = CAS[c].L, dk = TAU / L, ox = (c & 1) * N, oy = (c >> 1) * N; const hr = new Float32Array(N * N), hi = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const g1 = R.gauss(), g2 = R.gauss(); const nx = x < N / 2 ? x : x - N, ny = y < N / 2 ? y : y - N; if (Math.abs(nx) >= N / 2 - 1 || Math.abs(ny) >= N / 2 - 1) continue; const kx = nx * dk, kz = ny * dk, k = Math.hypot(kx, kz); if (k < BAND[c] || k >= BAND[c + 1]) continue; const w = Math.sqrt(G * k + CAP * k * k * k); const sg = w < wp ? 0.07 : 0.09, r = Math.exp(-((w - wp) ** 2) / (2 * sg * sg * wp * wp)); const E = al * G * G * Math.pow(w, -5) * Math.exp(-1.25 * Math.pow(wp / w, 4)) * Math.pow(3.3, r);
        const s = Math.max(1.1, Math.min(16, 11 * Math.pow(w / wp, -2.2))); const th = Math.atan2(kz, kx) - (wind - CAS[c].rot); const D = (Math.sqrt(s + 0.25) / (2 * Math.sqrt(Math.PI))) * Math.pow(Math.max(0, Math.cos(th / 2) ** 2), s); const dens = E * ((G + 3 * CAP * k * k) / (2 * w)) / k * D; const h = Math.sqrt(dens * dk * dk * 0.5) * Math.SQRT1_2 * gain[c]; hr[y * N + x] = g1 * h; hi[y * N + x] = g2 * h; if (c === 0) top.push({ m: h * Math.hypot(g1, g2), kx, kz, re: g1 * h, im: g2 * h }); }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const a = y * N + x, b = ((N - y) % N) * N + ((N - x) % N), q = ((oy + y) * S + ox + x) * 4; data[q] = hr[a]; data[q + 1] = hi[a]; data[q + 2] = hr[b]; data[q + 3] = -hi[b]; } }
    top.sort((a, b) => b.m - a.m); const K = Math.min(56, top.length); this.nCpu = NSW + K; this.cpu = new Float64Array(this.nCpu * 8); // kx kz amp phase dirx dirz k omega
    for (let j = 0; j < NSW; j++) this.cpu.set([this.A[j].x, this.A[j].y, this.A[j].z, 0, this.B[j].x, this.B[j].y, this.B[j].z, this.B[j].w], j * 8);
    for (let j = 0; j < K; j++) { const t = top[j], k = Math.hypot(t.kx, t.kz); this.cpu.set([t.kx, t.kz, 2 * Math.hypot(t.re, t.im), 0, t.kx / k, t.kz / k, k, omega(k)], (NSW + j) * 8); this.phiK.push(Math.atan2(t.im, t.re)); }
    const type = ctx.renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType;
    const h = this.h0 = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.FloatType); h.minFilter = h.magFilter = THREE.NearestFilter; h.needsUpdate = true;
    this.pp = new PingPong(S, S, { type, filter: THREE.NearestFilter, count: 2 }); const u = (v: any = null) => ({ value: v }), def = { defines: { N } };
    this.ev = new Pass(EVOLVE, { tH0: u(h), uT: u(0), uLs: u(new THREE.Vector4(CAS[0].L, CAS[1].L, CAS[2].L, CAS[3].L)) }, { name: 'sea.evolve', ...def }); this.ff = new Pass(FFT, { tA: u(), tB: u(), uP: u([1, 4, 1]) }, { name: 'sea.fft', ...def }); this.ga = new Pass(GATHER, { tA: u(), tB: u(), uOff: u([0, 0]), uLam: u(1) }, { name: 'sea.gather', ...def });
    const an = [1, 2, 4, 4, 8][lv]; for (let c = 0; c < 4; c++) { const rt = makeRT(N, N, { count: 2, mips: true, wrap: THREE.RepeatWrapping, name: 'sea.cascade' + c }); rt.textures.forEach(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = an; }); this.disp.push(rt); }
    this.uniforms = { ...layoutUniforms, uSwA: u(this.A), uSwB: u(this.B), uCas: u(this.rots) }; for (let c = 0; c < 4; c++) { this.uniforms['tD' + c] = u(this.disp[c].textures[0]); this.uniforms['tS' + c] = u(this.disp[c].textures[1]); }
  }
  private phiK: number[] = [];
  /** clock of the sea: always the engine's uTime, so CPU and GPU agree to the frame */
  private sync() { const t = this.ctx.U.uTime.value; if (t === this.tCpu) return; this.tCpu = t; const tt = t % PERIOD, C = this.cpu; for (let j = 0; j < NSW; j++) { const p = (this.phi0[j] - this.B[j].w * tt) % TAU; this.A[j].w = p; C[j * 8 + 3] = p; } for (let j = NSW; j < this.nCpu; j++) C[j * 8 + 3] = (this.phiK[j - NSW] - C[j * 8 + 7] * tt) % TAU; }
  /** runs the FFT once per rendered moment */
  render() {
    this.sync(); const t = this.ctx.U.uTime.value; if (t === this.tGpu) return; this.tGpu = t; const r = this.ctx.renderer, pp = this.pp, N = this.N; this.ev.set('uT', t % PERIOD).render(r, pp.write); pp.swap();
    for (const hz of [1, 0]) { let ns = 1; while (ns < N) { const R = ns * 4 <= N ? 4 : 2; this.ff.set('tA', pp.read.textures[0]).set('tB', pp.read.textures[1]); const p = this.ff.u.uP.value; p[0] = ns; p[1] = R; p[2] = hz; this.ff.render(r, pp.write); pp.swap(); ns *= R; } }
    for (let c = 0; c < 4; c++) { this.ga.set('tA', pp.read.textures[0]).set('tB', pp.read.textures[1]).set('uLam', LAM[c]); const o = this.ga.u.uOff.value; o[0] = (c & 1) * N; o[1] = (c >> 1) * N; this.ga.render(r, this.disp[c]); }
  }
  /** keeps the maps at most `lag` seconds old when frames are simulated but not drawn */
  keepFresh(lag = 0.3) { if (this.tGpu < 0 || Math.abs(this.ctx.U.uTime.value - this.tGpu) > lag) { const r = this.ctx.renderer, o = r.getRenderTarget(); this.render(); r.setRenderTarget(o); } }
  readonly s = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, rx: 0, rz: 0 };
  private eval(px: number, pz: number, full: boolean) {
    const C = this.cpu, amp = seaAmp(px, pz), chop = seaChop(px, pz); let dx = 0, dy = 0, dz = 0, sx = 0, sz = 0, jx = 0, jz = 0, jc = 0;
    for (let j = 0, o = 0; j < this.nCpu; j++, o += 8) { const sw = j < NSW, th = C[o] * px + C[o + 1] * pz + C[o + 3], s = Math.sin(th), c = Math.cos(th), a = C[o + 2] * (sw ? amp : chop), q = a * (sw ? SW_Q : LAM[0]); dx -= C[o + 4] * q * s; dz -= C[o + 5] * q * s; dy += a * c; if (full) { sx -= C[o] * a * s; sz -= C[o + 1] * a * s; const kc = q * c * C[o + 6]; jx -= C[o + 4] * C[o + 4] * kc; jz -= C[o + 5] * C[o + 5] * kc; jc -= C[o + 4] * C[o + 5] * kc; } }
    const k = this.can, t = this.ctx.U.uTime.value; seaCanyon(px, pz, t, k); const o = this.s; o.x = dx + k.x; const rg = seaRings(px, pz, t); o.y = dy + k.y + seaRise(px, pz, t) + rg.y; o.z = dz + k.z; if (!full) return;
    let ax = 1 + jx, ay = sx + rg.x, az = jc, bx = jc, by = sz + rg.z, bz = 1 + jz; if (k.y > 0) { const e = 0.8; seaCanyon(px + e, pz, t, k); let x = k.x, y = k.y, z = k.z; seaCanyon(px - e, pz, t, k); ax += (x - k.x) / 1.6; ay += (y - k.y) / 1.6; az += (z - k.z) / 1.6; seaCanyon(px, pz + e, t, k); x = k.x; y = k.y; z = k.z; seaCanyon(px, pz - e, t, k); bx += (x - k.x) / 1.6; by += (y - k.y) / 1.6; bz += (z - k.z) / 1.6; }
    if (rise.x || rise.z || ring.x) { ay += (seaRise(px + 1, pz, t) - seaRise(px - 1, pz, t)) * 0.5; by += (seaRise(px, pz + 1, t) - seaRise(px, pz - 1, t)) * 0.5; } const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = Math.hypot(nx, ny, nz) || 1; o.nx = nx / l; o.ny = ny / l; o.nz = nz / l;
  }
  /** surface under a world position: height, normal and the rest position that carries it */
  sample(x: number, z: number) { this.sync(); const s = this.s; let px = x, pz = z; for (let i = 0; i < 4; i++) { this.eval(px, pz, false); px = x - s.x; pz = z - s.z; } this.eval(px, pz, true); s.rx = px; s.rz = pz; return s; }
  /** height only, cheap */
  height(x: number, z: number) { this.sync(); const s = this.s; let px = x, pz = z; for (let i = 0; i < 2; i++) { this.eval(px, pz, false); px = x - s.x; pz = z - s.z; } this.eval(px, pz, false); return s.y; }
  dispose() { this.h0.dispose(); this.pp.dispose(); this.disp.forEach(d => d.dispose()); this.ev.dispose(); this.ff.dispose(); this.ga.dispose(); }
}
