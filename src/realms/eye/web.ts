import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { EYE_GLSL } from './glsl';
import { NAVE_END, RIBS, SQ, ZN, Z_IRIS, type Rib, type W4 } from './time';

/**
 * The web. Everyone who has been in here all along: people woven of light who stand on the ribs, and the strands that hang between them.
 * The thread the rider follows is one of these strands. They are the light of the passage: a chamber wakes three bays ahead of her, on the beat, and dies behind her.
 */
type P2 = [number, number];
const S0 = 0.474, AX = 18.4545, AR = 40.4545;
const bez = (a: P2, b: P2, c: P2, d: P2, t: number): P2 => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0] * a[0] + k[1] * b[0] + k[2] * c[0] + k[3] * d[0], k[0] * a[1] + k[1] * b[1] + k[2] * c[1] + k[3] * d[1]]; };
/** the cross-section of ARCH_GLSL once more, for whoever has to stand on it */
export function section(s: number, w: W4, sd: number): P2 {
  const n: P2 = s < S0 ? [22, (40 * s) / S0] : (() => { const a = ((s - S0) / (1 - S0)) * 1.09783; return [-AX + AR * Math.cos(a), 40 + AR * Math.sin(a)] as P2; })();
  const r = sd > 0; const sea = r ? bez([15, -7], [53, 9], [43, 104], [-4, 66], s) : bez([15, -7], [46, 6], [33, 86], [7, 54], s); const wood = r ? bez([25, -3], [14, 30], [24, 72], [-4, 80], s) : bez([23, -3], [19, 24], [16, 66], [4, 80], s);
  const a = -1.15 + (1.5708 + 1.15) * s, R = 33 + (r ? 2.4 : -2.4) * Math.cos(a); const ring: P2 = [R * Math.cos(a), 28 + R * Math.sin(a)];
  return [w[0] * n[0] + w[1] * sea[0] + w[2] * wood[0] + w[3] * ring[0], w[0] * n[1] + w[1] * sea[1] + w[2] * wood[1] + w[3] * ring[1]];
}
/** a place to stand on the inner face of a rib */
function ledge(R: Rib, sd: number, s: number): P2 {
  const a = section(s - 0.004, R.w, sd), b = section(s + 0.004, R.w, sd), c = section(s, R.w, sd); let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const th = (R.w[0] * 3.0 + R.w[1] * (0.12 + 3.88 * (1 - Math.pow(s, 1.35))) + R.w[2] * 2.5 + R.w[3] * 2.0) * (1 + 0.3 * R.major) + 0.7; return [c[0] + nx * th, c[1] + ny * th];
}
export const TALL = 7.2; // how tall they are
const COL: [number, number, number][] = [[0.36, 0.075, 1.0], [0.018, 0.25, 1.0], [0.446, 0.7316, 0.1502], [1.0, 0.34, 0.045]];
export interface Soul { x: number; y: number; z: number; on: number; sd: number }
/** for every rib: one at eye level, one high up on the other side */
export const SOULS: [Soul, Soul][] = RIBS.map((R, i) => { const sa = i % 2 ? 1 : -1; const mk = (sd: number, s: number, I: number): Soul => { const [x, y] = ledge(R, sd, s); const chapel = sd > 0 ? R.kr : R.kl; return { x: sd * x, y, z: R.z + 1.2, on: chapel ? 0 : I, sd }; }; return [mk(sa, 0.172, 1), mk(-sa, 0.452, 0.85)]; });
/** what the stone needs to know about them: rows 0, 1 = heart (xyz) and strength; row 2 = colour; row 3 = where the rib stands */
export function webTexture() {
  const n = RIBS.length, d = new Float32Array(n * 4 * 4); RIBS.forEach((R, i) => { for (let j = 0; j < 2; j++) { const s = SOULS[i][j]; d.set([s.x - s.sd * 0.9, s.y + TALL * 0.62, s.z + 1.6, s.on], (j * n + i) * 4); } const c = [0, 0, 0]; for (let k = 0; k < 4; k++) for (let q = 0; q < 3; q++) c[q] += R.s[k] * COL[k][q]; d.set([c[0], c[1], c[2], 1], (2 * n + i) * 4); d.set([R.z, R.len, 0, 0], (3 * n + i) * 4); });
  const t = new THREE.DataTexture(d, n, 4, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
const PN = 1024, PLEN = ZN - NAVE_END + 80;
/** the rider's thread as a light: where it runs at every depth */
export function pathTexture(paths: { points: THREE.Vector3[] }[]) {
  const d = new Float32Array(PN * 4); for (const p of paths) { const c = new THREE.CatmullRomCurve3(p.points, false, 'centripetal'); let k0 = -1, x0 = 0, y0 = 0; const M = 3000; for (let i = 0; i <= M; i++) { const q = c.getPoint(i / M), k = Math.round(((ZN - q.z) / PLEN) * PN - 0.5); if (k !== k0 && k >= 0 && k < PN) { d.set([q.x, q.y, 1, 0], k * 4); if (k0 >= 0) for (let m = k0 + 1; m < k; m++) { const f = (m - k0) / (k - k0); d.set([x0 + (q.x - x0) * f, y0 + (q.y - y0) * f, 1, 0], m * 4); } k0 = k; x0 = q.x; y0 = q.y; } } }
  /* between two songs the thread is gone: its light fades there instead of jumping */ for (let i = 1; i < PN; i++) if (!d[i * 4 + 2] && d[(i - 1) * 4 + 2]) { d[i * 4] = d[(i - 1) * 4]; d[i * 4 + 1] = d[(i - 1) * 4 + 1]; d[i * 4 + 2] = Math.max(0, d[(i - 1) * 4 + 2] - 0.12); } for (let i = PN - 2; i >= 0; i--) if (d[i * 4 + 2] < d[(i + 1) * 4 + 2] - 0.12) { if (!d[i * 4 + 2]) { d[i * 4] = d[(i + 1) * 4]; d[i * 4 + 1] = d[(i + 1) * 4 + 1]; } d[i * 4 + 2] = d[(i + 1) * 4 + 2] - 0.12; }
  const h = new Uint16Array(PN * 4); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(d[i]); const t = new THREE.DataTexture(h, PN, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const f = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

/** light of the web on stone, gathered per vertex: strength and colour, and where most of it comes from */
export const WEB_GLSL = /* glsl */ `
uniform highp sampler2D tWeb; uniform highp sampler2D tPath;
void eSouls(vec3 p, int i0, out vec3 E, out vec3 D){ E=vec3(0.0); D=vec3(0.0); float sum=0.0; int n=${RIBS.length}; float za=texelFetch(tWeb,ivec2(clamp(i0,0,n-1),3),0).x, zb=texelFetch(tWeb,ivec2(clamp(i0+1,0,n-1),3),0).x;
  for(int k=-1;k<3;k++){ int i=i0+k; if(i<0||i>=n) continue; vec3 cs=texelFetch(tWeb,ivec2(i,2),0).rgb; for(int j=0;j<2;j++){ vec4 L=texelFetch(tWeb,ivec2(i,j),0); float a=L.w*eWake(L.z); if(a<=0.001) continue; vec3 d=L.xyz-p; float r2=dot(d,d);
      /* the piers stand between one chamber and the next */ float sh=1.0; if(k==-1||k==2){ float zr=k<0?za:zb; float t=clamp((zr-p.z)/(abs(L.z-p.z)<0.5?0.5:L.z-p.z),0.0,1.0); sh=1.0-smoothstep(17.5,22.5,abs(mix(p.x,L.x,t))); }
      float I=a*sh*150.0/(r2+9.0)*smoothstep(5600.0,900.0,r2); E+=(cs*1.35+vec3(1.0,0.70,0.40)*0.24)*I; float q=I*sqrt(I+1e-4); D+=d*inversesqrt(r2+1e-3)*q; sum+=q; } }
  D/=max(sum,1e-3); E*=uRide.w; }
/* the thread is a line of light: it falls off with the distance, not with its square */
vec4 eStrand(vec3 p){ vec4 q=textureLod(tPath,vec2((EZN-p.z)/${f(PLEN)},0.5),0.0); vec2 d=q.xy-p.xy; float r=length(d), dz=(uRide.x-p.z)/ERIB; float w=smoothstep(uRide.y+0.4,uRide.y-1.0,dz)*(1.0-smoothstep(0.4,2.6,-dz)); return vec4(d/max(r,1e-3),0.0,q.z*w*uRide.z*5.2/(r+0.9)); }
`;

/**
 * One of them, woven of the same thread: a robe of falling strands that close up towards its edge as they turn away, a shawl, a head full of light.
 * p in units of 1.7 = one tall, feet at 0. pose 0: holds the strand up with both arms, 1: one hand open towards you, 2: carries a child. x thread, y glow, z heat of the head
 */
export const SOUL_GLSL = /* glsl */ `
/* what the light behind them needs: how much of them covers it, and the burning edge on the side it stands on (sL2: where that is on the screen) */
float sCov=0.0, sRim=0.0; vec2 sL2=vec2(0.0,1.0);
void sEdge(float cov, float e, vec2 n){ sCov=max(sCov,cov); sRim=max(sRim,cov*e*(0.22+0.95*l_sq(clamp(dot(n,sL2)*0.5+0.5,0.0,1.0)))); }
float sSeg(vec2 p, vec2 a, vec2 b, out float t){ vec2 d=b-a; t=clamp(dot(p-a,d)/dot(d,d),0.0,1.0); return length(p-a-d*t); }
float sFil(float d, float px){ float w=max(0.0042,px*0.55); return exp(-d*d/(w*w))*min(1.0,0.0042/w+0.10); }
float sWide(float y){ float w=mix(0.31,0.130,smoothstep(0.0,0.90,y)); w=mix(w,0.172,smoothstep(0.92,1.20,y)); return y>1.20?max(w*sqrt(max(1.0-l_sq((y-1.20)/0.205),0.0)),0.043*step(y,1.47)):w; }
vec3 sBody(vec2 p, float px, float seed, float turn){ float sw=sin(uTime*0.7+seed*40.0); p.x-=0.055*sw*l_sq(max(1.0-p.y/1.25,0.0))+0.012*sw; float w=sWide(max(p.y,0.0)); vec3 o=vec3(0.0); float x=p.x/max(w,1e-3), ax=abs(x);
  if(p.y>-0.42&&p.y<1.47&&ax<1.15){ float a=asin(clamp(x,-1.0,1.0)), c=sqrt(max(1.0-min(x*x,1.0),0.0)); float up=smoothstep(0.88,0.95,p.y); /* strands of the robe fall and run out below it; the shawl is thrown across */
    float u=mix(a*4.0/1.5708+turn*2.0+0.34*sin(p.y*4.0+seed*17.0)*(1.2-p.y),a*2.0/1.5708*(1.0+0.2*turn)+(p.y-0.92)*10.0*(turn>=0.0?1.0:-1.0),up); float du=mix(4.0,2.0,up)/(1.5708*max(w,0.02)*max(c,0.12)); float gx=up>0.5?length(vec2(du,10.0)):du; float tr=abs(fract(u)-0.5)*2.0; float fine=clamp(0.42/(gx*max(px,1e-5))-0.5,0.0,1.0); float fold=mix(0.52,0.16+0.84*pow(1.0-tr,1.5),fine); float thr=sFil(tr*0.5/gx,px)*fine;
    float fall=p.y<0.0?exp(p.y*9.0)*0.8*step(0.35,l_hash11(floor(u)+seed*91.0))*exp(p.y*16.0*l_hash11(floor(u)*3.0+seed*57.0)):1.0; float edge=smoothstep(1.0+px*2.0/max(w,0.01),1.0-px*2.0/max(w,0.01),ax); float body=pow(c,0.80)*edge*fall; float hgt=mix(0.13,1.0,smoothstep(-0.05,1.32,p.y)); if(p.y<0.0) fold=pow(1.0-tr,4.0); sEdge(edge*clamp(fall*1.6,0.0,1.0),pow(min(ax,1.0),5.0),vec2(sign(x),0.25));
    o.y+=body*fold*hgt*0.62*(0.80+0.20*sin(a*1.5+turn*2.0)); o.x+=thr*body*hgt*0.42; for(int i=0;i<3;i++) o.x+=0.30*sFil(p.y-0.905-float(i)*0.022+0.022*c,px)*edge; }
  vec2 h=p-vec2(0.020*turn,1.580); float r=length(h/vec2(0.084,0.118)); { float in_=smoothstep(1.0+px*9.0,1.0-px*9.0,r); float c=sqrt(max(1.0-r*r,0.0)); o.y+=in_*(0.35+0.85*c); o.z+=exp(-r*r*0.42)*0.34; sEdge(in_,pow(min(r,1.0),4.0),h/max(length(h),1e-3)); vec2 k=p-vec2(-0.022*turn,1.668); float rk=length(k/vec2(0.118,0.082)), on=step(0.4,fract(seed*7.3)); float ink=smoothstep(1.0+px*9.0,1.0-px*9.0,rk)*on; sEdge(ink,pow(min(rk,1.0),4.0),k/max(length(k),1e-3)); float cw=sqrt(max(1.0-rk*rk,0.0)); o.y=mix(o.y,(0.25+0.65*cw)*(0.35+0.65*smoothstep(0.1,0.4,abs(fract(k.y*15.0+k.x*5.0*turn+0.2)-0.5))),ink); }
  return o; }
vec3 sArm(vec2 p, vec2 a, vec2 b, vec2 c, float px){ float t1,t2; float d1=sSeg(p,a,b,t1), d2=sSeg(p,b,c,t2); float w=d1<d2?mix(0.040,0.027,t1):mix(0.027,0.015,t2); float d=min(d1,d2); /* a sleeve that hangs a little */ float hand=length((p-c-normalize(c-b)*0.032)/vec2(0.92,1.2))-0.024; float in1=smoothstep(px,-px,d-w), in2=smoothstep(px,-px,hand); vec2 ax=d1<d2?normalize(b-a):normalize(c-b), nn=vec2(-ax.y,ax.x); nn*=dot(nn,d1<d2?p-a:p-b)<0.0?-1.0:1.0; sEdge(max(in1,in2),l_sq(clamp(d/w,0.0,1.0)),nn); return vec3(0.0,max(in1*(0.34+0.60*sqrt(max(1.0-l_sq(min(d/w,1.0)),0.0))),in2*0.95),0.0); }
vec3 eSoul(vec2 p, float px, float seed, float pose, float turn){ vec3 o; if(pose>3.5&&pose<4.5) p.x-=0.13*(turn>=0.0?1.0:-1.0)*(p.y-0.85); if(pose>4.5) p.y*=1.10; o=sBody(p,px,seed,turn); float s=turn>=0.0?1.0:-1.0, br=0.012*sin(uTime*0.9+seed*30.0);
  if(pose<0.5){ o+=sArm(p,vec2(0.145,1.30),vec2(0.265,1.56),vec2(0.150,1.95+br),px)+sArm(p,vec2(-0.145,1.30),vec2(-0.255,1.57),vec2(-0.170,1.95+br),px); }
  else if(pose<1.5){ o+=sArm(p,vec2(0.145*s,1.29),vec2(0.330*s,1.13+br),vec2(0.560*s,1.27+br*2.0),px)+sArm(p,vec2(-0.145*s,1.29),vec2(-0.225*s,1.03),vec2(-0.020*s,1.13),px); }
  else if(pose<2.5){ vec2 q=p-vec2(0.155*s,1.115); float r=length(q/vec2(0.058,0.066)); o+=sArm(p,vec2(0.145*s,1.28),vec2(0.275*s,1.02),vec2(0.060*s,0.965),px)+sArm(p,vec2(-0.145*s,1.28),vec2(-0.215*s,1.02),vec2(0.165*s,1.035),px); o.y=max(o.y,smoothstep(1.1,0.9,r)*(0.45+0.75*sqrt(max(1.0-min(r*r,1.0),0.0)))); o.z+=exp(-r*r*0.6)*0.30; sEdge(smoothstep(1.1,0.9,r),l_sq(clamp(r,0.0,1.0)),q/max(length(q),1e-3)); }
  else if(pose<3.5){ o+=sArm(p,vec2(0.145,1.30),vec2(0.330,1.11),vec2(0.520,0.95+br),px)+sArm(p,vec2(-0.145,1.30),vec2(-0.330,1.12),vec2(-0.535,1.00-br),px); }
  else if(pose<4.5){ o+=sArm(p,vec2(0.145*s,1.30),vec2(0.250*s,1.62),vec2(0.420*s,1.97+br),px)+sArm(p,vec2(-0.145*s,1.29),vec2(-0.290*s,1.07),vec2(-0.050*s,1.17),px); }
  else { o+=sArm(p,vec2(0.145,1.29),vec2(0.215,1.05),vec2(0.022,1.24+br),px)+sArm(p,vec2(-0.145,1.29),vec2(-0.215,1.05),vec2(-0.022,1.24+br),px); }
  return o; }
`;

/** the strands and the people on them, as far as one can see */
export class Web {
  readonly group = new THREE.Group();
  constructor(ctx: Ctx, E: Record<string, { value: any }>, fine: boolean) {
    const n = RIBS.length; let sd = 5; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); type V3 = [number, number, number];
    const hook = (i: number, side: number, high: boolean): V3 => { const R = RIBS[i], k = side > 0 ? R.kr : R.kl, [x, y] = ledge(R, side, high ? 0.452 : 0.172); return [side * (x + (k ? 9 : 0)), y + TALL * 1.17, R.z + 1.2]; };
    // strands: along both sides at two heights, across the nave from one to the next, and here and there from low to high
    const A: number[] = [], B: number[] = [], C: number[] = [], people: number[] = [], seeds: number[] = []; const string = (a: V3, b: V3, sag: number, kind: number, ppl: number) => { A.push(...a, sag); B.push(...b, r()); const c = SEGCOL(0.5 * (a[2] + b[2])); C.push(...c, kind); for (let k = 0; k < ppl; k++) { const u = (k + 0.25 + 0.5 * r()) / ppl; const y = a[1] + (b[1] - a[1]) * u - sag * 4 * u * (1 - u); people.push(a[0] + (b[0] - a[0]) * u, y, a[2] + (b[2] - a[2]) * u, [1.15, 1.7, 1.75, 2.6][Math.floor(r() * 4)] * (0.92 + 0.16 * r())); seeds.push(r(), Math.floor(r() * 6), (r() < 0.5 ? -1 : 1) * (0.25 + 0.75 * r()), 0.55); } };
    const SEGCOL = (z: number): V3 => { let i = 0; while (i < n - 1 && RIBS[i + 1].z > z) i++; if (z < NAVE_END - 20) i = n - 1 - (Math.abs(Math.round(z * 0.37)) % 4); const c: V3 = [0, 0, 0]; for (let k = 0; k < 4; k++) for (let q = 0; q < 3; q++) c[q] += RIBS[i].s[k] * COL[k][q]; return c; };
    for (let i = 0; i < n - 1; i++) { const sa = i % 2 ? 1 : -1; for (const s of [-1, 1]) { string(hook(i, s, false), hook(i + 1, s, false), 4 + 3 * r(), 0, 2); string(hook(i, s, true), hook(i + 1, s, true), 5 + 4 * r(), 1, 2); } string(hook(i, sa, false), hook(i + 1, -sa, false), 13 + 4 * r(), 2, 3); string(hook(i, -sa, true), hook(i + 1, sa, true), 9 + 5 * r(), 3, 3); if (i % 3 === 1) string(hook(i, sa, false), hook(i, -sa, true), 7, 4, 2); }
    SOULS.forEach((q, i) => q.forEach((s, j) => { if (!s.on) return; people.push(s.x, s.y, s.z, TALL); seeds.push(r(), (i * 5 + j * 2 + 1) % 6, -s.sd * (0.3 + 0.6 * r()), 1); }));
    /* beyond the last arch the strands run on through the dark into the eye, and people on them */
    { const M = fine ? 96 : 54, z0 = NAVE_END - 30, z1 = Z_IRIS + 26; let prev: V3[] = []; for (let k = 0; k < M; k++) { const u = k / (M - 1), a = k * 2.39996, rad = (15 + 40 * Math.pow(r(), 0.7) * (1 - 0.55 * u * u)) / SQ[2]; const p: V3 = [Math.cos(a) * rad, 13 + Math.sin(a) * rad * 0.82, z0 + (z1 - z0) * u]; people.push(p[0], p[1], p[2], [2.9, 4.6, 7.0][Math.floor(r() * 3)]); seeds.push(r(), Math.floor(r() * 6), (r() < 0.5 ? -1 : 1) * (0.25 + 0.75 * r()), 0.9); if (prev.length > 4) string(prev[prev.length - 5], p, 5 + 6 * r(), 2, 0); prev.push(p); } }
    const SEG = fine ? 14 : 8; const g = new THREE.InstancedBufferGeometry(); const sp: number[] = [], sx: number[] = []; for (let k = 0; k <= SEG; k++) for (const y of [-1, 1]) sp.push(k / SEG, y, 0); for (let k = 0; k < SEG; k++) { const a = k * 2; sx.push(a, a + 2, a + 3, a, a + 3, a + 1); } g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); g.setIndex(sx); for (const [k, d] of [['aA', A], ['aB', B], ['aC', C]] as [string, number[]][]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(d), 4)); g.instanceCount = A.length / 4;
    const lines = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'strands', uniforms: E, vertex: /* glsl */ `${EYE_GLSL} attribute vec4 aA,aB,aC; varying vec3 vC; varying vec2 vQ;
      vec3 at(float u){ vec3 p=mix(aA.xyz,aB.xyz,u); p.y-=(aA.w*(1.0+0.05*sin(uTime*0.6+aB.w*30.0)))*4.0*u*(1.0-u); p.x+=0.25*sin(uTime*0.45+aB.w*50.0+u*3.0)*u*(1.0-u)*4.0; return p; }
      void main(){ vC=vec3(0.0); vQ=vec2(0.0,1.0); gl_Position=vec4(2.0,2.0,2.0,1.0); if(uNave.x<=0.001||aB.z>uCam.z+4.0||aA.z<uCam.z-900.0) return; float u=position.x; vec3 p=at(u); vec4 A=uViewProjJ*vec4(eNarrow(p),1.0), B=uViewProjJ*vec4(eNarrow(at(u+0.03)),1.0); if(A.w<0.3||B.w<0.3) return; vec2 h=uRes*0.5, a=A.xy/A.w*h, b=B.xy/B.w*h; vec2 t=normalize(b-a+1e-5), n=vec2(-t.y,t.x); float px=0.030*h.y/(A.w*uCamNF.z), e=clamp(px,0.55,2.2*uRes.y/1080.0); gl_Position=vec4((a+n*position.y*(e+0.9))/h*A.w,A.z,A.w); vQ=vec2(position.y*(e+0.9),e);
        /* a waiting strand is an ember; the light runs along it when she comes */ float x=uRide.y-(uRide.x-p.z)/ERIB; float wake=eWake(p.z), front=exp(-l_sq(x*3.2)); vec3 col=mix(aC.rgb*1.3,vec3(1.0,0.60,0.24),0.80); float hold=0.22+0.78*l_sq(abs(2.0*u-1.0)); { vec3 hd=uHeart.xyz-p; float hI=uHeart.w*eFall(dot(hd,hd)); col=mix(col,uHeartC.rgb,0.5)*(0.25+0.75*hI); } vC=col*(0.020+0.14*wake*hold+0.55*front)*max(min(1.0,px/e),0.20)*uNave.x*smoothstep(2.0,12.0,A.w)*(0.16+0.84*smoothstep(330.0,95.0,A.w))*mix(1.0,0.35,eIn(p.z)); }`, fragment: `varying vec3 vC; varying vec2 vQ; void main(){ gl_FragColor=vec4(vC*clamp(vQ.y+0.5-abs(vQ.x),0.0,1.0),0.0); }` })); lines.frustumCulled = false; lines.renderOrder = 5; lines.name = 'strands'; this.group.add(lines);
    const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(people), 4)); q.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 4)); const pc: number[] = []; for (let i = 0; i < people.length; i += 4) pc.push(...SEGCOL(people[i + 2])); q.setAttribute('aL', new THREE.InstancedBufferAttribute(new Float32Array(pc), 3)); q.instanceCount = people.length / 4;
    const souls = new THREE.Mesh(q, fxMaterial(ctx.U, { name: 'souls', uniforms: E, vertex: /* glsl */ `${EYE_GLSL} attribute vec4 aP,aS; attribute vec3 aL; varying vec4 vQ,vS; varying vec4 vC; varying vec4 vH;
      void main(){ vC=vec4(0.0); vH=vec4(0.0); vQ=vec4(0.0); vS=aS; gl_Position=vec4(2.0,2.0,2.0,1.0); if(uNave.x<=0.001||aP.z>uCam.z+3.0||aP.z<uCam.z-1000.0) return; vec3 c=eNarrow(aP.xyz+vec3(0.0,aP.w*0.5,0.0)); vec4 q=uViewProjJ*vec4(c,1.0); if(q.w<0.6) return; float ppm=uRes.y*0.5/(q.w*uCamNF.z); float k=aP.w/1.7; /* metres per unit */ float m=1.3*uRes.y/1080.0+0.8; float R=max(1.35*k,m*3.2/ppm); vec4 v=uViewMat*vec4(c,1.0); v.xy+=position.xy*vec2(R*0.8,R); v.z+=0.25; gl_Position=uProjJ(v); float wake=eWake(aP.z); float lean=smoothstep(60.0,8.0,distance(c,uPlayer)); vQ=vec4(position.xy*vec2(R*0.8,R)/k+vec2(0.0,0.85),1.0/(ppm*k),m); vC=vec4(aL,(0.05*aS.w+wake*(0.24+0.30*lean))*uNave.x*mix(1.0,0.45,eIn(aP.z))*smoothstep(1.0,7.0,q.w)); vec3 hd=uHeart.xyz-aP.xyz; float hl=length(hd); vec2 l2=(mat3(uViewMat)*hd).xy; vH=vec4(l2/max(length(l2),1e-3),uHeart.w*eFall(hl*hl)*uNave.x*smoothstep(1.0,5.0,q.w)*(0.35+0.65*eShadow(aP.xyz+vec3(0.0,1.0,0.0),0.0)),smoothstep(-0.25,0.35,-hd.z/hl)); }`.replace('uProjJ(v)', 'uViewProjJ*(uInvView*v)'), fragment: /* glsl */ `${SOUL_GLSL} uniform vec4 uHeartC; varying vec4 vQ,vS,vC,vH; void main(){ vec2 p=vQ.xy; float px=vQ.z; vec3 o=vec3(0.0); sL2=vH.xy; if(px<0.16) o=eSoul(p,px,vS.x,vS.y,vS.z); /* from far away: a light, nothing else */ float far=smoothstep(0.045,0.16,px); float e=px*vQ.w*0.75; float r2=dot(p-vec2(0.0,1.15),p-vec2(0.0,1.15)); o=mix(o,vec3(0.0),far); vec3 warm=vec3(1.0,0.78,0.48); vec3 c=mix(vC.rgb*1.2,warm,0.80)*o.x*2.2+mix(vC.rgb*1.7,mix(warm,vec3(1.0,0.88,0.68),0.6),smoothstep(0.05,0.75,o.y))*o.y*2.6+vec3(1.0,0.80,0.52)*o.z*1.5; c+=far*mix(vC.rgb,warm,0.6)*exp(-r2/(e*e))*1.5*min(1.0,0.30/(e+0.02)); /* what they shine */ float edge=smoothstep(1.0,0.55,length((p-vec2(0.0,0.85))/vec2(1.08,1.35))); c+=mix(vC.rgb*1.5,warm,0.25)*(0.050*exp(-r2*1.7)+0.018*exp(-r2*0.7))*edge*2.4; float cov=clamp(sCov,0.0,1.0)*(1.0-far); vec3 key=uHeartC.rgb*vH.z; vec3 lit=key*(sRim*(1.0-far)*3.4*vH.w+cov*(1.0-vH.w)*(0.10+0.55*o.y))+vC.rgb*key*cov*0.10*(0.4+o.y); gl_FragColor=vec4((c*vC.a+lit)*edge,cov*0.94*edge*step(1e-4,vH.z+vC.a)); }` , blend: 'premul' })); souls.frustumCulled = false; souls.renderOrder = 7; souls.name = 'souls'; this.group.add(souls);
  }
}
