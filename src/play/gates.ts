import * as THREE from 'three';
import type { Ctx, Gate, Realm, RealmId } from '../core/types';
import { clamp, damp, rng, smooth, TAU } from '../core/math';
import { surface } from '../core/gbuffer';
import { fxMaterial, gbufferMaterial } from '../core/scene-kit';
import { depthUniform, shareSong, T_GLSL } from './fx/glsl';
import { glowOf, vignette, floodOf } from './fx/vignettes';

export const GATE_COLOR: Record<RealmId, THREE.ColorRepresentation> = { deep: 0x8fa8ff, nave: 0xb070ff, sea: 0x39b6ff, garden: 0x7dff9a, dunes: 0xffa23c, eye: 0xffe3b0, night: 0x9fc0ff, between: 0xffffff, test: 0xffffff };

/** the movement: [rests at this many radii, seconds before arrival, tilt axis, tilt, quarter turns it still has to make] */
const WHEELS: [number, number, number, number, number][] = [[4.2, 0.95, 0.4, 0.10, 0.5], [8.8, 2.05, 1.9, 0.52, 1.25], [7.2, 1.65, 3.7, -0.74, -1.75], [5.6, 1.28, 5.2, 0.92, 1.0], [10.5, 2.5, 0.9, -1.15, -0.75]];
const NR = WHEELS.length;
/** metres a door is hung in front of the place its realm gives it: the drop of ocean in the Deep would drown its own */
const LIFT: Record<string, number> = { 'deep>sea': 25 };

// ------------------------------------------------------------------ geometry: five wheels, turned and bevelled
interface Buf { p: number[]; n: number[]; u: number[]; r: number[] }
/** profile points [radius, z] (closed), every face flat: watchmaker's bevels. mat 0 obsidian, 1 gold, 2 stone */
function lathe(b: Buf, wheel: number, mat: number, prof: [number, number][], N: number, teeth = 0, depth = 0) {
  const m = prof.length; let v = 0; const L: number[] = [0]; for (let i = 0; i < m; i++) { const a = prof[i], c = prof[(i + 1) % m]; v += Math.hypot(c[0] - a[0], c[1] - a[1]); L.push(v); }
  const R = (r: number, k: number, top: boolean) => r - (teeth && top ? depth * (((k * teeth * 4) / N) % 4 < 2 ? 0 : 1) : 0); const rm = Math.max(...prof.map(p => p[0]));
  for (let i = 0; i < m; i++) { const a = prof[i], c = prof[(i + 1) % m]; const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1, nr = dz / l, nz = -dx / l;
    for (let k = 0; k < N; k++) { const t0 = (k / N) * TAU, t1 = ((k + 1) / N) * TAU; const V = (p: [number, number], t: number, vv: number) => { const r = R(p[0], k, p[0] > rm - 1e-4); b.p.push(Math.cos(t) * r, Math.sin(t) * r, p[1]); b.n.push(Math.cos(t) * nr, Math.sin(t) * nr, nz); b.u.push(t / TAU, vv); b.r.push(wheel, mat); };
      V(a, t0, L[i]); V(a, t1, L[i]); V(c, t1, L[i + 1]); V(a, t0, L[i]); V(c, t1, L[i + 1]); V(c, t0, L[i + 1]);
      if (teeth && a[0] > rm - 1e-4 && c[0] > rm - 1e-4) { const r0 = R(rm, k, true), r1 = R(rm, (k + 1) % N, true); if (Math.abs(r0 - r1) > 1e-5) { const s = r0 > r1 ? 1 : -1; const nx = -Math.sin(t1) * s, ny = Math.cos(t1) * s; const Q = (r: number, z: number) => { b.p.push(Math.cos(t1) * r, Math.sin(t1) * r, z); b.n.push(nx, ny, 0); b.u.push(t1 / TAU, 0); b.r.push(wheel, mat); }; Q(r0, a[1]); Q(r1, a[1]); Q(r1, c[1]); Q(r0, a[1]); Q(r1, c[1]); Q(r0, c[1]); } } } }
}
const band = (r0: number, r1: number, h: number, c: number): [number, number][] => [[r0, -h + c], [r0 + c, -h], [r1 - c, -h], [r1, -h + c], [r1, h - c], [r1 - c, h], [r0 + c, h], [r0, h - c]];
/** a cut stone standing on the ring at angle t */
function stone(b: Buf, wheel: number, t: number, r: number, z: number, s: number, l: number, mat = 2) {
  const C = Math.cos(t), S = Math.sin(t), P = (x: number, y: number, w: number) => new THREE.Vector3(C * (r + y) - S * x, S * (r + y) + C * x, z + w); const rim = Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * TAU + TAU / 16; return [Math.sin(a) * s, Math.cos(a) * l]; }); const up = Math.sign(z) || 1; const tab = rim.map(([x, y]) => P(x * 0.55, y * 0.55, up * s * 0.62)), gir = rim.map(([x, y]) => P(x, y, 0)); const n = new THREE.Vector3(), e = new THREE.Vector3(), cc = P(0, 0, up * s * 0.62);
  const tri = (a: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => { n.subVectors(c, a).cross(e.subVectors(d, a)).normalize(); if (n.z * up < 0) { n.negate(); [c, d] = [d, c]; } for (const v of [a, c, d]) { b.p.push(v.x, v.y, v.z); b.n.push(n.x, n.y, n.z); b.u.push(t / TAU, 0); b.r.push(wheel, mat); } };
  for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; tri(cc, tab[i], tab[j]); tri(tab[i], gir[i], gir[j]); tri(tab[i], gir[j], tab[j]); }
}
/** the lid of a sleeping door: a shallow dome on either side of the glass. mat 3 */
function lid(b: Buf, N: number, M: number) {
  const z = (r: number) => 0.022 + 0.115 * Math.sqrt(Math.max(0, 1 - (r / 0.976) ** 2)); for (const s of [1, -1]) for (let i = 0; i < M; i++) for (let k = 0; k < N; k++) { const r0 = 0.976 * Math.sin((i / M) * Math.PI / 2), r1 = 0.976 * Math.sin(((i + 1) / M) * Math.PI / 2), t0 = (k / N) * TAU, t1 = ((k + 1) / N) * TAU; const V = (r: number, t: number) => { b.p.push(Math.cos(t) * r, Math.sin(t) * r, z(r) * s); b.n.push(0, 0, s); b.u.push(t / TAU, r); b.r.push(0, 3); }; const q: [number, number][] = [[r0, t0], [r1, t0], [r1, t1], [r0, t0], [r1, t1], [r0, t1]]; if (s < 0) { [q[1], q[2]] = [q[2], q[1]]; [q[4], q[5]] = [q[5], q[4]]; } for (const [r, t] of q) V(r, t); }
}
function movement(hi: boolean) {
  const b: Buf = { p: [], n: [], u: [], r: [] }, N = hi ? 192 : 72;
  lathe(b, 0, 1, hi ? [[0.982, -0.030], [1.000, -0.044], [1.020, -0.044], [1.028, -0.030], [1.028, 0.030], [1.020, 0.044], [1.000, 0.044], [0.982, 0.030]] : [[0.982, -0.036], [1.028, -0.036], [1.028, 0.036], [0.982, 0.036]], N); // the bezel that holds the skin
  lathe(b, 1, 0, hi ? band(1.040, 1.108, 0.030, 0.007) : [[1.040, -0.030], [1.108, -0.030], [1.108, 0.030], [1.040, 0.030]], N); lathe(b, 1, 1, [[1.108, -0.010], [1.1135, 0], [1.108, 0.010]], N);
  lathe(b, 2, 1, hi ? band(1.120, 1.152, 0.013, 0.004) : [[1.120, -0.013], [1.150, -0.013], [1.150, 0.013], [1.120, 0.013]], hi ? 576 : N, hi ? 144 : 0, 0.0105); // the escapement
  lathe(b, 3, 0, hi ? band(1.162, 1.246, 0.036, 0.009) : [[1.162, -0.036], [1.246, -0.036], [1.246, 0.036], [1.162, 0.036]], N); lathe(b, 3, 1, [[1.246, -0.014], [1.255, -0.006], [1.255, 0.006], [1.246, 0.014]], N);
  lathe(b, 4, 1, hi ? Array.from({ length: 7 }, (_, i) => { const a = (-i / 7) * TAU; return [1.296 + Math.cos(a) * 0.0075, Math.sin(a) * 0.0075] as [number, number]; }).reverse() : [[1.2885, -0.0075], [1.3035, -0.0075], [1.3035, 0.0075], [1.2885, 0.0075]], N);
  if (hi) { for (const z of [0.036, -0.036]) for (let i = 0; i < 8; i++) { stone(b, 3, (i / 8) * TAU + TAU / 4, 1.204, z, 0.0155, 0.026); for (const s of [-1, 1]) stone(b, 3, (i / 8) * TAU + TAU / 4 + s * 0.052, 1.204, z, 0.0050, 0.012, 1); } for (let i = 0; i < 4; i++) for (const z of [0.0075, -0.0075]) stone(b, 4, (i / 4) * TAU + TAU / 4, 1.296, z, 0.0125, 0.030, 1); for (const z of [0.030, -0.030]) for (let i = 0; i < 24; i++) stone(b, 1, (i / 24) * TAU, 1.1005, z, 0.0026, 0.0026, 1); }
  lid(b, hi ? 96 : 40, hi ? 12 : 5);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.u, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(b.r, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.36); return g;
}

// ------------------------------------------------------------------ materials
const RING_V = /* glsl */ `attribute vec2 aW; uniform mat3 uM[${NR}]; uniform mat3 uMp[${NR}]; uniform mat4 uObj; uniform vec3 uState; varying vec2 vWh; varying vec3 vQ; varying vec3 vPrev;`;
const ORNAMENT = /* glsl */ `
uniform vec3 uGlow; uniform vec4 uAt; uniform vec3 uNz; uniform float uLock[${NR}]; uniform vec3 uState; /* open, awake, seed */
varying vec2 vWh; varying vec3 vQ; varying vec3 vPrev;
/* engraving: distance in units of the radius, w = half a pixel in the same units; far away a line keeps its light, not its shape */
float cutln(float d, float r, float w){ return smoothstep(r+w,r-w,abs(d))*min(1.0,(r*2.0)/(w*2.0)+0.0); }
vec2 engrave(vec3 q, float wheel, float w){ float r=length(q.xy), a=atan(q.y,q.x)/L_TAU; float g=0.0, d=0.0;
  if(wheel<1.5){ float c=1.074; g=max(cutln(r-1.0500,0.0011,w),cutln(r-1.0975,0.0011,w)); float n=48.0; for(int k=0;k<2;k++){ float u=(fract(a*n+float(k)*0.5)-0.5)/n*L_TAU*c; g=max(g,cutln(length(vec2(u,r-c))-0.0165,0.0010,w)); } float u=(fract(a*n)-0.5)/n*L_TAU*c; g=max(g,cutln(length(vec2(u,r-c)),0.0024,w)); d=g; }
  else if(wheel<3.5){ float c=1.204; g=max(cutln(r-1.1765,0.0013,w),cutln(r-1.2315,0.0013,w)); float n=8.0; float u=(fract(a*n)-0.5)/n*L_TAU*c; float x=abs(u); for(int k=0;k<5;k++){ float f=float(k); g=max(g,cutln(length(vec2(x-0.445+0.066*f,r-c+0.040-0.004*f))-0.052,0.00095,w)*step(0.075+0.02*f,0.47-x+0.075)); } { vec2 e=vec2(u,r-c); float l=length(e), b=atan(e.y,e.x); g=max(g,cutln(l-0.0245,0.0010,w)); g=max(g,cutln(l-0.0060,0.0010,w)); g=max(g,cutln(l-0.0060-0.0150*abs(cos(b*4.0)),0.00085,w)*step(0.0062,l)*step(l,0.0215)); g=max(g,cutln(abs(e.x)-0.0400,0.0009,w)*step(abs(e.y),0.0100)); g=max(g,cutln(length(vec2(abs(e.x)-0.0560,e.y)),0.0026,w)); } float n2=96.0, v=(fract(a*n2)-0.5)/n2*L_TAU*1.2365; g=max(g,cutln(length(vec2(v,r-1.2368)),0.0016,w)); g=max(g,cutln(v,0.0007,w)*step(abs(r-1.1715),0.0030)); d=g; }
  return vec2(g,d); }
/* A door that sleeps has its eye shut: the seam of the lid is an arc of a wide circle, lashes hang from it, moons go round it */
const vec2 LC=vec2(0.0,1.0845); const float LR=1.3545;
float lidY(float x){ return LC.y-sqrt(max(LR*LR-x*x,0.0)); }
/* > 0 where the lid has opened; o 0..1 */
float lidOpen(vec2 p, float o){ if(o<=0.0) return -1.0; float y0=mix(lidY(p.x),0.0,smoothstep(0.0,0.75,o)), h=1.45*pow(o,1.35)*(1.0-l_sq(p.x/mix(0.77,2.3,o))); return h-abs(p.y-y0); }
/* relief */
float lidH(vec2 p){ float r=length(p), ax=abs(p.x), s=length(p-LC)-LR, t=smoothstep(0.77,0.50,ax), f=length(p+vec2(0.0,1.025))-1.325; float ball=max(1.0-dot(p*vec2(0.86,1.1)-vec2(0.0,-0.02),p*vec2(0.86,1.1)-vec2(0.0,-0.02))/0.27,0.0); float h=0.092*ball*ball*(3.0-2.0*ball)*0.6; h-=0.024*exp(-l_sq(s/0.018))*t; h+=0.026*exp(-l_sq((s-0.052)/0.036))*t; h-=0.022*exp(-l_sq((f-0.014)/0.026))*smoothstep(0.74,0.40,ax); h-=0.010*(exp(-l_sq((r-0.812)/0.008))+exp(-l_sq((r-0.944)/0.008))); h+=0.010*smoothstep(0.944,0.960,r); return h; }
/* gold let into it: x all lines, y the seam alone */
vec2 lidGold(vec2 p, float w){ float r=length(p), ax=abs(p.x), a=atan(p.y,p.x)/L_TAU; vec2 q=p-LC; float s=length(q)-LR, th=atan(q.x,-q.y), g=0.0; float seam=cutln(s,0.0115*smoothstep(0.775,0.50,ax)+1e-4,w)*step(ax,0.77);
  { float len=0.215-0.095*l_sq(th/0.578), k=clamp(s/len,0.0,1.0), t=th*(1.0-0.55*s)/0.0889, id=clamp(floor(t+0.5),-6.0,6.0), u=(t-id)*0.0889*LR; g=max(g,cutln(u,0.0125*(1.0-k*k)+0.0010,w)*step(0.016,s)*step(s,len)); }
  { float f=length(p+vec2(0.0,1.025))-1.325, t=smoothstep(0.75,0.45,ax); g=max(g,cutln(f,0.0075*t+1e-4,w)*step(ax,0.75)); g=max(g,cutln(f-0.034,0.0024*t+1e-4,w)*step(ax,0.66)); float n=0.055, t2=atan(p.x,p.y+1.025)/n, u=(t2-floor(t2+0.5))*n*1.35, l=0.10-0.06*l_sq(p.x/0.7); g=max(g,cutln(u,0.0050*(1.0-(f-0.055)/l)+0.0006,w)*step(0.055,f)*step(f,0.055+l)*step(r,0.775)); }
  g=max(g,cutln(r-0.812,0.0022,w)); g=max(g,cutln(r-0.944,0.0022,w)); { float n=24.0, id=floor(a*n), u=(fract(a*n)-0.5)/n*L_TAU*0.878, y=r-0.878, ph=cos((id+0.5)/n*L_TAU); float m=smoothstep(0.0335+w,0.0335-w,length(vec2(u,y))), c=smoothstep(0.0335-w,0.0335+w,length(vec2(u-ph*0.052,y))); g=max(g,m*mix(c,1.0,smoothstep(0.93,1.0,abs(ph)))); g=max(g,cutln(length(vec2(u,y))-0.0335,0.0010,w)); }
  return vec2(max(g,seam),seam); }
`;
function ringMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  const m = new THREE.MeshPhysicalMaterial({ name: 'gateRings', color: 0xffffff, roughness: 0.2, metalness: 0 });
  surface(m, ctx.U, {
    key: 'gateRings', uniforms: U, vertexPars: RING_V, vertexNormal: 'int gk=int(aW.x+0.5); objectNormal=uM[gk]*normal;', vertexTransform: 'transformed=uM[gk]*position; if(aW.y>2.5) transformed=uState.x>0.999?vec3(0.0):position; vWh=aW; vQ=position; vPrev=(uObj*vec4(aW.y>2.5?position:uMp[gk]*position,1.0)).xyz;',
    fragmentPars: `${T_GLSL}uniform vec3 uSx,uSy;\n${ORNAMENT}\nvec2 gEn,gLd; float gGold, gWear, gLip;`,
    albedo: /* glsl */ `{ float w=t_ppm(length(vWPos-uCam)); w=0.55/max(w*uAt.w,1e-3); gEn=vWh.y<0.5&&abs(vQ.z)>0.0285?engrave(vQ,vWh.x,w):vec2(0.0); gGold=vWh.y>0.5&&vWh.y<1.5?1.0:gEn.x; vec2 u=vec2(atan(vQ.y,vQ.x)*1.3+vWh.x,length(vQ.xy)*3.0+vQ.z*2.0); gWear=textureLod(tNoise2,u*0.8,clamp(log2(w*900.0),0.0,8.0)).r; float mic=textureLod(tNoise2,u*4.1,clamp(log2(w*4600.0),0.0,8.0)).g; vec3 obs=mix(vec3(0.0065,0.0060,0.0085),vec3(0.030,0.026,0.030),smoothstep(0.50,0.80,gWear))*(0.7+0.6*mic); vec3 gld=vec3(1.0,0.655,0.275)*mix(0.98,0.60,smoothstep(0.42,0.78,gWear)); diffuseColor.rgb=mix(obs,gld,gGold); if(vWh.y>1.5) diffuseColor.rgb=vec3(0.02);
      if(vWh.y>2.5){ vec2 p=vQ.xy; float e=lidOpen(p,uState.x); if(e>0.0) discard; gLip=exp(max(e,-1.0)*30.0)*smoothstep(0.0,0.04,uState.x); gEn=lidGold(p,w); gGold=gEn.x; float d=max(w*1.2,0.003), h0=lidH(p); gLd=vec2(lidH(p+vec2(d,0.0))-h0,lidH(p+vec2(0.0,d))-h0)/d; float dip=clamp((lidH(p*1.03)+lidH(p*0.97)-2.0*h0)*60.0,0.0,1.0); float lo=clamp(log2(w*700.0),0.0,8.0), m1=textureLod(tNoise2,p*0.21+uState.z,lo).r, m2=textureLod(tNoise2,p*1.3+uState.z*3.0,min(lo+2.6,8.0)).g; gWear=m1; vec3 br=vec3(0.215,0.128,0.066)*(0.80+0.30*m1+0.22*m2); br=mix(br,vec3(0.040,0.034,0.030),dip*0.85); diffuseColor.rgb=mix(br,vec3(1.0,0.72,0.32),gGold); } }`,
    normal: 'if(vWh.y>2.5){ float s=vQ.z>0.0?1.0:-1.0; vec2 p=vQ.xy; float k=max(1.0-dot(p,p)/0.9526,0.04); vec2 g=-p*0.1207/sqrt(k)+gLd; vec3 n=normalize(vec3(-g,s)); normal=l_toView(uSx*n.x+uSy*n.y+uNz*n.z); }',
    roughMetal: 'metalnessFactor=step(0.5,gGold); roughnessFactor=mix(0.055+0.30*smoothstep(0.44,0.85,gWear),0.17+0.24*smoothstep(0.35,0.8,gWear),gGold); if(vWh.y>1.5) roughnessFactor=0.05; if(vWh.y>2.5){ metalnessFactor=1.0; roughnessFactor=mix(0.34+0.22*gWear,0.19,gGold); }',
    emissive: /* glsl */ `{ vec3 N=normalize(vWNrm), V=normalize(uCam-vWPos), C=uAt.xyz; float Rr=uAt.w; vec3 q=vWPos-C; float hz=dot(q,uNz); vec3 rad=q-uNz*hz; float rl=length(rad); vec3 inw=-rad/max(rl,1e-3);
      float op=uState.x; vec3 G=uGlow*op; /* the window is a lamp: its light grazes the inner bevels, and the glass-black faces mirror it */
      vec3 L=normalize(inw*0.8+uNz*sign(dot(V,uNz))*0.42); float form=max(dot(N,L),0.0)*Rr/max(rl,Rr*0.9); vec3 A=mix(vec3(0.03),vec3(1.0,0.655,0.275),gGold); totalEmissiveRadiance+=A*G*form*(0.26+0.22*gGold)*(0.55+0.9*gWear);
      vec3 rf=reflect(-V,N); float dn=dot(rf,uNz); float t=-hz/(abs(dn)<1e-3?1e-3:dn); if(t>0.0){ float rr=length(rad+rf*t-uNz*0.0)/Rr; float hit=smoothstep(1.02,0.80,rr); float F=mix(0.04+0.96*pow(1.0-max(dot(N,V),0.0),5.0),0.9,gGold); totalEmissiveRadiance+=mix(vec3(1.0),vec3(1.0,0.655,0.275),gGold)*G*hit*F*1.7; }
      /* light in the engraving: runs round once when the wheel locks, wakes under the song */ if(vWh.y>2.5){ float br=0.5+0.5*sin(uTime*0.55+uState.z*9.0); br*=br; vec3 sd; float sn; float sg=t_song(vWPos,sd,sn); vec3 hot=vec3(1.0,0.56,0.20); totalEmissiveRadiance=hot*(gEn.y*(0.10+0.55*br+3.5*sg)+(gEn.x-gEn.y)*(0.012+0.05*br+0.9*sg))+mix(hot,uGlow,0.35)*gLip*4.5; } else { int k=int(vWh.x+0.5); float lk=uTime-uLock[k]; float an=atan(vQ.y,vQ.x)/L_TAU; float run=0.0, fl=0.0; if(lk>=0.0&&lk<4.0){ float h=abs(fract(an-0.25+0.5)-0.5)*2.0; float x=h-lk*1.9; run=exp(-max(-x,0.0)*7.0)*smoothstep(0.03,0.0,x)*exp(-lk*1.3); fl=exp(-lk*7.0); }
      vec3 sd; float sn; float sg=t_song(vWPos,sd,sn); vec3 hot=mix(vec3(1.0,0.60,0.22),uGlow/max(l_max3(uGlow),1e-3),0.30); float ln=vWh.y<0.5?gEn.x:0.05; if(vWh.y>1.5){ vec3 rr=reflect(-V,N); float t0=dot(rr,normalize(vec3(0.31,0.92,0.24))), t1=dot(rr,normalize(vec3(-0.80,0.35,0.50))); float fc=0.16+1.5*pow(max(dot(refract(-V,N,0.45),-inw),0.0),3.0)+1.1*smoothstep(0.86,0.97,t0)+0.9*smoothstep(0.80,0.95,t1); ln=fc*0.55; } float breathe=0.5+0.5*sin(uTime*0.7+vWh.x*1.7+an*L_TAU*2.0);
      totalEmissiveRadiance+=hot*ln*op*(0.10+0.34*uState.y*(0.6+0.4*breathe)+5.0*run+2.6*fl+2.4*sg)*(vWh.y>1.5?1.6:1.0); totalEmissiveRadiance+=hot*gGold*step(0.5,vWh.y)*(run*0.9+fl*0.35); } }`,
  });
  const before = m.onBeforeCompile; m.onBeforeCompile = function (s: any, r: any) { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n{ vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(vPrev,1.0); gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }`); };
  const depth = new THREE.MeshDepthMaterial(); depth.onBeforeCompile = (s: any) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec2 aW; uniform mat3 uM[${NR}]; uniform vec3 uState;\nvoid main() {`).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed=aW.y>2.5?(uState.x>0.4?vec3(0.0):position):uM[int(aW.x+0.5)]*position;'); }; depth.customProgramCacheKey = () => 'gateRingsDepth';
  return { m, depth };
}

/** waves on the skin: where the song crosses it, and where the rider comes near. xy = slope, z = height */
const SKIN = /* glsl */ `
vec3 skin(vec3 w, vec3 C, vec3 nz, float R){ vec3 s=vec3(0.0); for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; if(uPulse[i].w<0.0||a<0.0||a>6.0) continue; float h=dot(uPulse[i].xyz-C,nz); vec3 e=w-uPulse[i].xyz-(-h)*nz; e=w-(uPulse[i].xyz-nz*h); float r=length(e), l=length(vec2(r,h)); float x=a-l/T_SONG; if(x<0.0) continue; float k=exp(-x*2.1)*sin(x*17.0)*0.9; s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k; s.z+=exp(-x*5.0)*(1.0+0.5*sin(x*17.0)); }
  { vec3 e=w-uPlayer-vec3(0.0,0.9,0.0); float h=dot(e,nz); e-=nz*h; float r=length(e)/R, k=exp(-abs(h)/(R*0.9+3.0))*exp(-r*2.6); s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k*sin(r*26.0-uTime*9.0)*0.55; s.z+=k*0.10; } return s; }
`;
const WIN_V = `varying vec3 vW; varying vec2 vP; void main(){ vP=position.xy; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
function windowMaterial(ctx: Ctx, to: RealmId, U: Record<string, { value: any }>) {
  return gbufferMaterial(ctx.U, { name: 'gateWindow.' + to, side: THREE.DoubleSide, uniforms: U, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL}
    uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; uniform float uGo; varying vec3 vW; varying vec2 vP; ${SKIN} ${vignette(to)}
    void main(){ vec2 p=vP; float R=uAt.w; vec3 C=uAt.xyz, e=vW-uCam; float dist=length(e); vec3 rd=e/dist; if(uGo!=0.0){ /* crossed: the picture stays where the door was, the pane flies on in front of the rider */ float t=dot(C-uCam,uNz)/dot(rd,uNz); vec3 q=t>0.0?uCam+rd*t:uCam; p=vec2(dot(q-C,uSx),dot(q-C,uSy))/R; if(t>0.0){ if(length(p)>1.0) discard; } else p*=0.9/max(length(p),0.9); } float r=length(p); if(r>1.0) discard; float side=dot(rd,uNz)<0.0?1.0:-1.0; vec3 X=uSx*side, Z=uNz*side; vec3 d=vec3(dot(rd,X),dot(rd,uSy),dot(rd,Z)); vec2 o=vec2(p.x*side,p.y);
      /* from afar the lens gathers the view, within a few radii it is true parallax */
      vec3 cc=C-uCam; float D=length(cc)/R; cc/=max(length(cc),1e-3); vec3 c=vec3(dot(cc,X),dot(cc,uSy),dot(cc,Z)); float far=smoothstep(3.0,14.0,D); float W=sqrt(1.0+l_sq(0.30*D)*smoothstep(1.5,5.0,D)); vec3 k=normalize(mix(c,vec3(0.0,0.0,-1.0),0.85*far)); d=normalize(k+(d-c)*W); d.z=min(d.z,-0.02);
      vec3 s=skin(vW,C,uNz,R); vec2 sl=vec2(s.x*side,s.y); float rim=smoothstep(0.62,1.0,r); vec2 lens=-o*pow(rim,3.0)*0.13; d=normalize(d+vec3(sl*0.085-lens,0.0)); float px=1.0/(t_ppm(dist)*R)*max(W/max(D,1.0),0.25)*1.0; px=max(px,2.0*uCamNF.z/uRes.y*W); vec3 oo=vec3(o+sl*0.012,0.0);
      float open=uState.x, wake=smoothstep(0.0,0.05,open); vec3 col=vec3(0.002,0.0018,0.0025); if(wake>0.0) col=mix(col,min(max(vignette(oo,d,px),0.0),vec3(60.0))*uState.y,wake); float ca=abs(dot(rd,uNz)), F=0.04+0.96*pow(1.0-ca,5.0);
      /* the skin itself: a breath of thin film at the edge, light in the waves */
      vec3 film=l_thinFilm(ca,260.0+190.0*l_n2(p*0.23+uTime*0.006,0.0).r+240.0*rim+40.0*s.z,1.34); col+=film*(0.0025+0.050*pow(rim,4.0)+0.10*F*rim)*(0.35+0.65*open)*(0.25+l_max3(uGlow)*0.5); col+=(mix(vec3(1.0),uGlow,0.4)*0.6+film*0.5)*(s.z*0.10+l_sq(max(s.x*0.5+s.y,0.0))*0.55)*(0.35+0.65*open); col*=1.0-0.55*smoothstep(0.93,1.0,r);
      lucyOut(col,0.0,uNz*side,vec3(0.0),1.0,0.0);
      /* what is seen moves as if it stood far behind the door */ vec3 far3=vW+rd*R*9.0/max(W,1.0); vec4 a=uPrevViewProj*vec4(vW,1.0), b=uPrevViewProj*vec4(far3,1.0); if(b.w>0.0&&a.w>0.0) gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }` });
}
/** a hairline of light round the bezel: what is left of a door a mile away */
function hairMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateHair', uniforms: U, vertex: `${T_GLSL} uniform vec3 uGlow,uState; uniform vec4 uAt; uniform float uLock[${NR}]; attribute float aS; varying vec3 vC; varying vec2 vD;
    void main(){ float a=position.x, o=1.018; vec4 w=modelMatrix*vec4(cos(a)*o,sin(a)*o,0.0,1.0), w2=modelMatrix*vec4(cos(a+0.02)*o,sin(a+0.02)*o,0.0,1.0); vec4 q=uViewProjJ*w, r=uViewProjJ*w2; float d=distance(uCam,w.xyz)/uAt.w; float px=0.0042*uAt.w*t_ppm(q.w), hw=t_half(px)*smoothstep(0.1,0.6,q.w); vD=vec2(aS*hw,px); float u=a/L_TAU; float draw=smoothstep(uState.x+0.02,uState.x-0.02,abs(fract(u-0.25+0.5)-0.5)*2.0); float lk=uTime-uLock[0]; float fl=lk>=0.0?exp(-lk*2.2):0.0; float b=0.62+0.30*sin(a+0.8+uTime*0.10)+0.12*sin(a*3.0-uTime*0.21); vec3 sd; float sn; float sg=t_song(w.xyz,sd,sn); vC=mix(vec3(1.0,0.66,0.32),uGlow/max(l_max3(uGlow),1e-3),0.22)*(b*mix(2.1,3.0,smoothstep(6.0,40.0,d))+4.0*fl+3.0*sg)*draw*smoothstep(400.0,120.0,d); q.z+=0.0; gl_Position=t_push(q,r,aS*hw); }`, fragment: `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }` });
}
/** only the skin, for doors whose realm draws the rest */
function skinMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateSkin', uniforms: U, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    void main(){ float r=length(vP); if(r>1.0) discard; vec3 e=vW-uCam; float dist=length(e); float ca=abs(dot(e/dist,uNz)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float near=smoothstep(14.0,2.0,dist/uAt.w); vec3 film=l_thinFilm(ca,250.0+230.0*l_n2(vP*0.21+uTime*0.008,0.0).r+60.0*s.z,1.34); float rim=smoothstep(0.80,0.99,r)*smoothstep(1.0,0.985,r); float li=l_sq(max(s.x*0.45+s.y,0.0))*0.9+s.z*0.10; vec3 c=film*(0.010+0.05*rim+0.05*pow(1.0-ca,3.0))*near+(film+uGlow*0.5)*li*0.55; gl_FragColor=vec4(c*uState.x,0.0); }` });
}

/** The last door stands inside the hole, where there is nothing but black: a pupil. Only the rider can stand before it, the plane of the disc must not cut it. */
function pupilMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gatePupil', depthTest: false, uniforms: { ...U, tLinC: depthUniform(ctx) }, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform sampler2D tLinC; uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    float rl(float x, float px, float w){ float s=max(px*0.8,w); return exp(-l_sq(x/s))*min(1.0,w/(px*0.8)+0.22); }
    void main(){ float r=length(vP); if(r>1.0) discard; float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; if(z<60.0){ vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; if(distance(w,uPlayer+vec3(0.0,0.9,0.0))<2.4) discard; }
      vec3 e=vW-uCam; float dist=length(e), near=smoothstep(10.0,4.0,dist/uAt.w), px=1.0/(t_ppm(dist)*uAt.w*max(abs(dot(e/dist,uNz)),0.2)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float q=r+0.010*dot(s.xy,vP/max(r,1e-3)), a=atan(vP.y,vP.x)/L_TAU;
      float lod=max(0.0,log2(max(1.0,1024.0*5.0*px/(L_TAU*max(q,0.05))))-0.7); float f1=l_n2(vec2(a*5.0+0.03*sin(q*9.0),q*0.22+uTime*0.004),lod).g, f2=l_n2(vec2(a*9.0+0.31,q*0.13-uTime*0.003),lod+0.85).g; float body=smoothstep(0.30,0.44,q)*smoothstep(0.97,0.70,q); float iris=(pow(f1,3.0)*1.5+pow(f2,4.0)*1.2)*body*(0.35+0.65*smoothstep(0.75,0.40,q)); float beat=1.0+0.35*uBeat.x;
      float lines=rl(q-0.985,px,0.0022)*3.4+rl(q-0.955,px,0.0010)*1.3+rl(q-0.70+0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.70-0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.335,px,0.0016)*2.4*beat; vec3 g=mix(vec3(1.0,0.50,0.14),vec3(1.0,0.80,0.52),smoothstep(0.75,0.35,q)); gl_FragColor=vec4(g*(lines+iris*1.7*beat+s.z*0.5*body)*near*uState.x,0.0); }` });
}

// ------------------------------------------------------------------ the doors
interface Item { g: Gate; at: THREE.Vector3; root: THREE.Object3D; ring: THREE.Mesh | null; win: THREE.Mesh | null; hair: THREE.Mesh | null; side: number; open: number; was: boolean; tilt: number[]; tv: number[]; spin: number[]; sv: number[]; lock: boolean[]; M: THREE.Matrix3[]; Mp: THREE.Matrix3[]; U: Record<string, { value: any }>; axis: THREE.Vector3[]; seed: number; hi: boolean; ph: number }
const d = new THREE.Vector3(), z1 = new THREE.Vector3(0, 0, 1), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m4 = new THREE.Matrix4();

/** Doors. The realm says where; this hangs the clockwork in the air, opens the view and carries the rider through. */
export class Gates {
  private items: Item[] = []; private realm: Realm | null = null; private armed = 0; private near: string | null = null; private geo: THREE.BufferGeometry[] = []; private mats: THREE.Material[] = [];
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.armed = 1.5; if (!r.gates.length) return; const { ctx } = this; const needRing = r.gates.some(g => g.style !== 'bare'), lv = ctx.quality.level; const hi = needRing ? movement(lv >= 1) : null, lo = needRing ? movement(false) : null; const disc = new THREE.CircleGeometry(1, 96); this.geo.push(disc); if (hi && lo) this.geo.push(hi, lo);
    const hair = new THREE.BufferGeometry(); if (needRing) { const p: number[] = [], s: number[] = [], ix: number[] = [], n = 160; for (let i = 0; i <= n; i++) { for (const k of [-1, 1]) { p.push((i / n) * TAU, 0, 0); s.push(k); } if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } hair.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); hair.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1)); hair.setIndex(ix); this.geo.push(hair); }
    r.gates.forEach((g, gi) => {
      const at = g.position.clone().addScaledVector(d.copy(g.normal).normalize(), LIFT[r.id + '>' + g.to] ?? 0);
      const root = new THREE.Object3D(); root.position.copy(at); root.scale.setScalar(g.radius); d.copy(g.normal).normalize(); m4.lookAt(d, _o, Math.abs(d.y) > 0.98 ? _x : _y); root.quaternion.setFromRotationMatrix(m4); root.updateMatrixWorld(true); root.matrixAutoUpdate = false; const R = rng(gi * 77 + 5); const open = g.open ? g.open() : true; const bare = g.style === 'bare';
      const M = WHEELS.map(() => new THREE.Matrix3()), Mp = WHEELS.map(() => new THREE.Matrix3()), sx = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 0).normalize(), sy = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 1).normalize();
      const U = { uM: { value: M }, uMp: { value: Mp }, uObj: { value: root.matrixWorld }, uGlow: { value: glowOf(g.to) }, uAt: { value: new THREE.Vector4(at.x, at.y, at.z, g.radius) }, uNz: { value: d.clone() }, uSx: { value: sx }, uSy: { value: sy }, uLock: { value: WHEELS.map(() => -100) }, uState: { value: new THREE.Vector3(open ? 1 : 0, 0, R()) }, uGo: { value: 0 } };
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, order: number, name: string) => { const o = new THREE.Mesh(geo, m); o.matrixAutoUpdate = false; o.matrix.copy(root.matrixWorld); o.matrixWorld.copy(root.matrixWorld); o.name = name; o.renderOrder = order; to.add(o); this.mats.push(m); return o; };
      let ring: THREE.Mesh | null = null, win: THREE.Mesh, hl: THREE.Mesh | null = null; if (bare) win = add(disc, g.to === 'eye' ? pupilMaterial(ctx, U) : skinMaterial(ctx, U), r.fx, 6, 'gateSkin'); else { const rm = ringMaterial(ctx, U); ring = add(lo!, rm.m, r.scene, 2, 'gateRings'); ring.customDepthMaterial = rm.depth; ring.castShadow = ring.receiveShadow = true; ring.frustumCulled = false; this.mats.push(rm.depth); win = add(disc, windowMaterial(ctx, g.to, U), r.scene, 4, 'gateWindow'); hl = add(hair, hairMaterial(ctx, U), r.fx, 7, 'gateHair'); hl.frustumCulled = false; }
      const it: Item = { g, at, root, ring, win, hair: hl, side: 0, open: open ? 1 : 0, was: open, tilt: WHEELS.map(w => w[3] * (0.8 + 0.4 * R())), tv: WHEELS.map(() => 0), spin: WHEELS.map(w => w[4] * (TAU / 4) + (R() - 0.5) * 0.6), sv: WHEELS.map(() => 0), lock: WHEELS.map(() => false), M, Mp, U, axis: WHEELS.map((w, i) => { const a = w[2] + gi * 1.3 + i * 0.4; return new THREE.Vector3(Math.cos(a), Math.sin(a), 0); }), seed: R() * 10, hi: false, ph: R() * 10 }; this.items.push(it); this.turn(it, 0, 1e9, 0); this.turn(it, 0, 1e9, 0);
    }); this.hi = hi; this.lo = lo;
  }
  private hi: THREE.BufferGeometry | null = null; private lo: THREE.BufferGeometry | null = null;
  detach() { this.back(); for (const i of this.items) for (const o of [i.ring, i.win, i.hair]) o?.parent?.remove(o); for (const g of this.geo) g.dispose(); for (const m of this.mats) m.dispose(); this.geo.length = this.mats.length = this.items.length = 0; this.hi = this.lo = null; this.realm = null; this.near = null; }

  /** the movement: each wheel swings home when its moment comes, passes the mark a little, and rests */
  private turn(it: Item, dt: number, dist: number, speed: number) {
    const R = it.g.radius, now = this.ctx.U.uTime.value, lk = it.U.uLock.value as number[]; it.ph += dt;
    for (let k = 0; k < NR; k++) { const W = WHEELS[k], reach = Math.max(W[0] * R, speed * W[1]); const want = it.open > 0.35 && dist < reach * (it.lock[k] ? 1.5 : 1); const settled = Math.abs(it.tilt[k]) < 0.02 && Math.abs(it.spin[k]) < 0.02 && Math.abs(it.sv[k]) < 0.4;
      const sleepT = W[3] + 0.10 * Math.sin(it.ph * 0.13 + k * 1.7 + it.seed), w = want ? 6.2 + k * 0.5 : 1.1, z = want ? 0.62 : 1; const n = Math.max(1, Math.ceil(dt * 90)), h = dt / n;
      if (!want) { it.spin[k] += dt * (0.05 + 0.03 * k) * (k & 1 ? -1 : 1); if (it.spin[k] > Math.PI) it.spin[k] -= TAU; if (it.spin[k] < -Math.PI) it.spin[k] += TAU; it.sv[k] *= Math.exp(-dt * 2); it.lock[k] = false; }
      for (let i = 0; i < n; i++) { it.tv[k] += ((want ? 0 : sleepT) - it.tilt[k]) * w * w * h - 2 * z * w * it.tv[k] * h; it.tilt[k] += it.tv[k] * h; if (want) { const ws = w * 0.92; it.sv[k] += -it.spin[k] * ws * ws * h - 2 * 0.66 * ws * it.sv[k] * h; it.spin[k] += it.sv[k] * h; } }
      if (want && settled && !it.lock[k]) { it.lock[k] = true; lk[k] = now; if (dist < 60 * R && dt > 0) this.landed(it, k, dist); }
      it.Mp[k].copy(it.M[k]); /* a wheel runs in teeth, not on ice */ let s = it.spin[k]; if (want && !it.lock[k]) { const st = TAU / 48, f = s / st, i = Math.floor(f), u = f - i; s = (i + smooth(0.30, 0.70, u)) * st; } q0.setFromAxisAngle(it.axis[k], it.tilt[k]); q1.setFromAxisAngle(z1, s); m4.makeRotationFromQuaternion(q0.multiply(q1)); it.M[k].setFromMatrix4(m4); }
  }
  private landed(it: Item, k: number, dist: number) { const { ctx } = this, last = k === 0, v = clamp(1.2 - dist / (it.g.radius * 14)); if (v <= 0) return; ctx.audio.play(last ? 'bell' : 'impact', { gain: last ? 0.40 * v : 0.10 * v, rate: last ? 0.75 : 1.5 + 0.16 * k, pos: it.at }); ctx.rig.kick(last ? 0.085 * v : 0.03 * v); if (last) ctx.input.rumble(0.25 * v, 0.2 * v, 90); }

  update(dt: number) {
    if (!this.realm) return; this.armed -= dt; const { ctx } = this, p = ctx.player, cam = ctx.camera.position; let near: string | null = null;
    for (const it of this.items) {
      const g = it.g, at = it.at, R = g.radius, open = g.open ? g.open() : true; if (open !== it.was) { it.was = open; if (open && dt > 0) { const D = cam.distanceTo(at); if (D < R * 60) { ctx.audio.play('choirSwell', { gain: 0.5, pos: at }); ctx.rig.kick(0.12 * clamp(1.4 - D / (R * 30))); } } }
      it.open = clamp(it.open + (dt * (open ? 1 : -1)) / 2.4); const st = it.U.uState.value as THREE.Vector3; st.x = it.open * it.open * (3 - 2 * it.open); d.copy(p.pos).sub(at); const s = d.dot(g.normal), lateral = Math.sqrt(Math.max(d.lengthSq() - s * s, 0)), dist = d.length();
      if (it.ring) { const D = cam.distanceTo(at) / R; this.turn(it, dt, dist, p.speed); st.y += ((it.open > 0.35 ? smooth(16, 5, dist / R) * 0.7 + 0.3 : 0) - st.y) * (dt > 0 ? damp(dt, 0.35) : 0); const hi = D < 22; if (hi !== it.hi) { it.hi = hi; it.ring.geometry = hi ? this.hi! : this.lo!; } const vis = D < 260; it.ring.visible = it.win!.visible = it.hair!.visible = vis; it.ring.castShadow = D < 30; }
      else it.win!.visible = st.x > 0.004 && cam.distanceTo(at) < R * (g.to === 'eye' ? 10 : 40);
      if (!open) { it.side = 0; continue; }
      if (dist < R * 9) { near = g.to; if (this.near !== g.to) { ctx.events.emit('gateNear', { to: g.to }); ctx.preload(g.to).catch(() => {}); } }
      // a gentle pull into the centre of the door
      if (dist < R * 3.2 && lateral > 0.5 && p.speed > 4) { const pull = (1 - dist / (R * 3.2)) * 26 * dt; d.addScaledVector(g.normal, -s).normalize(); p.vel.addScaledVector(d, -pull); }
      const crossed = it.side !== 0 && Math.sign(s) !== it.side && lateral < R * 1.02; it.side = Math.sign(s); if (crossed && this.armed <= 0) { this.armed = 4; this.back(); if (it.ring && !ctx.pipeline.transition.uTrans.value.y) this.through = { it, dir: it.side, hid: null, t: 0 }; ctx.travel(g.to, { color: floodOf(g.to) }).catch(e => console.error(e)); }
    }
    this.near = near; const q = this.through; if (q) { q.t += dt; if (q.t > 0.8 && !ctx.pipeline.transition.uTrans.value.y) this.back(); else this.pass(q); }
  }
  private through: Through | null = null;
  /** no journey began, or this world is left: whatever the passage hid is shown again and the pane hangs in its door */
  private back() { const q = this.through; this.through = null; if (!q) return; if (q.hid) for (const [o, v] of q.hid) o.visible = v; const w = q.it.win!; q.it.U.uGo.value = 0; w.matrix.copy(q.it.root.matrixWorld); w.matrixWorld.copy(w.matrix); w.frustumCulled = true; if (q.it.ring) q.it.ring.visible = true; }
  /** after the crossing the other world stays in front of the eye until the light has covered everything */
  private pass(t: Through) {
    const { it, dir } = t, { ctx } = this, w = it.win!, U = it.U, n = U.uNz.value as THREE.Vector3, cam = ctx.camera.position, along = d.copy(cam).sub(it.at).dot(n) * dir, ahead = d.copy(ctx.player.pos).sub(it.at).dot(n) * dir + 5, D = Math.max(ahead - along, 2.5), k = D * 2.8; U.uGo.value = dir;
    m4.makeBasis(d.copy(U.uSx.value).multiplyScalar(k), t0.copy(U.uSy.value).multiplyScalar(k), t1.copy(n).multiplyScalar(k)).setPosition(t2.copy(cam).addScaledVector(n, dir * D)); w.matrix.copy(m4); w.matrixWorld.copy(m4); w.frustumCulled = false; w.visible = true;
    if (along > -0.4 || it.g.radius > 12) { const r = this.realm!, keep = new Set<THREE.Object3D>([ctx.rider.object, ctx.rider.fx, w]); if (it.ring) keep.add(it.ring); if (!t.hid) { t.hid = []; for (const o of [...r.scene.children, ...r.fx.children]) { if (keep.has(o) || MINE.test(o.name)) continue; let lamp = false; o.traverse(c => { if ((c as any).isLight) lamp = true; }); if (!lamp) t.hid.push([o, o.visible]); } } for (const h of t.hid) h[0].visible = false; if (it.ring && along > 1) it.ring.visible = false; }
  }
}
type Through = { it: Item; dir: number; hid: [THREE.Object3D, boolean][] | null; t: number };
/** lights that belong to the rider's passage and not to the world he leaves */
const MINE = /^(spark|fx)/, t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
const _o = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);
