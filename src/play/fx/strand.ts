import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { BESIDE, depthUniform, ENV_GLSL, envUniforms, frameUniform, STRING_GLSL, T_GLSL } from './glsl';

/**
 * One light goes from stone to stone, asleep until somebody comes near. Every world carries it in its own matter:
 * a spun filament (the Eye), a chain of relics (the Nave), spider silk with dew (the Garden), a stream of gold dust
 * (the Dust and the Deep, see dust.ts), broken light on the waves (the Sea). Never a drawn line of constant width.
 */
export type Matter = 'filament' | 'chain' | 'silk' | 'dust' | 'water';
const h01 = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const Y = new THREE.Vector3(0, 1, 0), t0 = new THREE.Vector3(), t1 = new THREE.Vector3();

/** the rest curve of a path with the weight of the strand in it */
export interface Hung { len: number; span: number; stone(k: number): number; knots: number[]; at(s: number, out: THREE.Vector3, ply?: number): THREE.Vector3; place(s: number): number }
export function hang(points: THREE.Vector3[], n: number, closed: boolean, seed: number, weight = 1): Hung {
  const cv = new THREE.CatmullRomCurve3(points, closed, 'centripetal'); cv.arcLengthDivisions = Math.max(200, n * 5); const len = cv.getLength(), span = len / n, stone = (k: number) => (closed ? k : k + 0.5) * span;
  // knots: the stones that hold the strand. Far apart, every one of them does; close together, only every few, never at a regular distance
  const step = Math.min(6, Math.max(1, Math.round(15 / span))), knots: number[] = [0]; for (let k = 0; ;) { k += Math.max(1, step + (step > 1 ? Math.round((h01(k + seed * 31) - 0.5) * step * 0.9) : 0)); if (k >= n - (closed ? 1 : 2)) break; knots.push(k); } if (closed) knots.push(n); else if (n > 1) knots.push(n - 1);
  const drop: number[] = []; for (let j = 0; j + 1 < knots.length; j++) { const L = (knots[j + 1] - knots[j]) * span; drop.push(weight * Math.min(1.7, Math.max(0.10, L * 0.10 * (0.72 + 0.62 * h01(j * 3 + seed))))); }
  const m = drop.length, lift = knots.map((_, j) => { const a = drop[j - 1] ?? (closed ? drop[m - 1] : drop[0] ?? 0), b = drop[j] ?? (closed ? drop[0] : drop[m - 1] ?? 0); return 0.40 * (a + b) * 0.5; });
  const find = (s: number) => { let j = 0; while (j + 1 < m && s > stone(knots[j + 1])) j++; return j; }; const frac = (s: number, j: number) => { const a = stone(knots[j]), b = stone(knots[j + 1] ?? knots[j]); return b > a ? Math.min(1, Math.max(0, (s - a) / (b - a))) : 0; };
  return { len, span, stone, knots, place: s => (m ? frac(s, find(s)) : 0), at(s, out, ply = 0) {
    const u = closed ? (((s / len) % 1) + 1) % 1 : Math.min(1, Math.max(0, s / len)); cv.getPointAt(u, out); if (!m || !weight) return out; cv.getTangentAt(u, t0); const j = find(s), x = frac(s, j), bow = 4 * x * (1 - x);
    t1.copy(Y).addScaledVector(t0, -t0.y); out.addScaledVector(t1, lift[j] + (lift[j + 1] - lift[j]) * x - drop[j] * bow * (ply ? 0.15 + 0.35 * ply * h01(j * 5 + ply) : 1)); t1.crossVectors(t0, Y); out.addScaledVector(t1, 0.08 * Math.sin(s * 0.23 + seed) + (ply ? (ply === 1 ? 1 : -1) * bow * 0.22 * drop[j] : 0)); return out; } };
}

/** growing buffers of one or many strands */
export class Skein {
  p: number[] = []; t: number[] = []; s: number[] = []; i: number[] = []; k: number[] = []; ix: number[] = [];
  /** one piece through `pts`; per point metres along, place between the knots, place between the two stones A and B */
  piece(pts: THREE.Vector3[], path: number, m: [number, number, number][], A: number, B: number, span: number, ply: number) {
    pts.forEach((v, j) => { const a = pts[Math.max(0, j - 1)], b = pts[Math.min(pts.length - 1, j + 1)]; t0.copy(b).sub(a).normalize(); const w = this.p.length / 3; for (const side of [-1, 1]) { this.p.push(v.x, v.y, v.z); this.t.push(t0.x, t0.y, t0.z); this.s.push(m[j][0], path, m[j][1], m[j][2]); this.i.push(A, B, side, span); this.k.push(ply); } if (j) this.ix.push(w - 2, w - 1, w, w, w - 1, w + 1); });
  }
  geometry() { const g = new THREE.BufferGeometry(), F = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n); g.setIndex(this.ix); g.setAttribute('position', F(this.p, 3)); g.setAttribute('aT', F(this.t, 3)); g.setAttribute('aS', F(this.s, 4)); g.setAttribute('aI', F(this.i, 4)); g.setAttribute('aK', F(this.k, 1)); return g; }
}
/** what a knot is tied to: a place in the world, or (fade) somewhere above, out of sight */
export interface Tie { to: THREE.Vector3; fade: boolean }
/** the strand of one path, from stone to stone. `base` = index of its first stone, `plies` = how many lie side by side, `ties` = what holds a knot */
export function spin(o: Skein, H: Hung, n: number, path: number, base: number, closed: boolean, lv: number, plies: number, ties?: (knot: THREE.Vector3, j: number) => Tie[]) {
  const { span } = H, N = Math.max(lv >= 2 ? 6 : 4, Math.min(lv >= 2 ? 18 : 8, Math.round(span / (lv >= 2 ? 0.7 : 1.4))));
  for (let g = closed ? 0 : -1; g < n; g++) { // open ends carry half a piece that thins out
    const A = g < 0 ? -1 : base + g, B = closed ? base + ((g + 1) % n) : g + 1 >= n ? -1 : base + g + 1, f0 = g < 0 ? 0.5 : 0, f1 = !closed && g === n - 1 ? 0.5 : 1, s = (c: number) => (closed ? g + c : g + 0.5 + c) * span;
    for (let q = 0; q < plies; q++) { const m = Math.max(3, Math.round((q ? N * 0.6 : N) * (f1 - f0))), f = Array.from({ length: m + 1 }, (_, i) => f0 + ((f1 - f0) * i) / m); o.piece(f.map(c => H.at(s(c), new THREE.Vector3(), q)), path, f.map(c => [s(c), H.place(s(c)), c]), A, B, span, q); }
  }
  if (ties && lv >= 1) H.knots.forEach((k, j) => { if (closed && k === n) return; const s = H.stone(k), q = H.at(s, new THREE.Vector3()); for (const t of ties(q, j)) { const L = q.distanceTo(t.to), m = t.fade ? 6 : 4; o.piece(Array.from({ length: m + 1 }, (_, i) => { const x = i / m, v = q.clone().lerp(t.to, x); v.y -= t.fade ? 0 : 0.06 * L * Math.sin(x * Math.PI); return v; }), path, Array.from({ length: m + 1 }, (_, i) => [s, 0, (L * i) / m]), base + (k % n), base + (k % n), L, t.fade ? 11 : 10); } });
}

const COMMON = /* glsl */ `
const vec3 S_GOLD=vec3(1.0,0.56,0.19), S_METAL=vec3(1.0,0.70,0.34);
/* pixel exact cover of a line w wide at distance d from its middle */
float s_cover(float d, float w){ d=abs(d); return clamp(min(d+0.5,w*0.5)-max(d-0.5,-w*0.5),0.0,1.0); }
`;
/** what every matter shares: how thick it is and how much it is awake */
export const STRAND_GLSL = /* glsl */ `${COMMON}
uniform vec4 uRun;    /* the string that is being ridden: path, metres along it, strength, direction */
uniform vec3 uReach;  /* metres until it is gone, share of the sun that needs no witness, light on the ground */
/* width in pixels: four by the hand, one at the horizon */
float s_width(float d){ return (0.45+3.8/(1.0+d/10.0))*uRes.y/540.0; }
/* 0 asleep, 1 awake: near the rider, and on the way ahead of him while he rides it */
float s_awake(vec3 p, float s, float path){ float a=smoothstep(38.0,7.0,distance(p,uPlayer+vec3(0.0,0.9,0.0))); if(abs(path-uRun.x)<0.5){ float h=(s-uRun.y)*uRun.w; a=max(a,uRun.z*smoothstep(-8.0,3.0,h)*exp(-max(h,0.0)*0.015)); } return a; }
`;

const VERT = /* glsl */ `${T_GLSL}${STRING_GLSL}${ENV_GLSL}${BESIDE}${STRAND_GLSL}
attribute vec3 aT; attribute vec4 aS,aI; attribute float aK; varying vec4 vD,vE,vF; varying vec3 vL,vG; varying float vN;
void main(){ float glow, tie=step(9.5,aK), up1=step(10.5,aK), hh=tie*clamp(aS.w/aI.w,0.0,1.0); vec3 p=t_string(position,aT,aS.x,aS.y,aS.z,glow); p=mix(p,position,hh); vec4 a=aI.x<0.0?vec4(-1.0):t_state(aI.x), b=aI.y<0.0?vec4(-1.0):t_state(aI.y); bool A=a.x!=-1.0, B=b.x!=-1.0; float f=aS.w, tp=1e9;
  if(A&&B){ if(a.x<=-50.0||b.x<=-50.0) tp=-100.0; else tp=abs(a.x-b.x)<3.0?mix(a.x,b.x,f):max(a.x,b.x)+min(f,1.0-f)*0.3; }
  else if(A||B){ float t0=A?a.x:b.x, g=A?f:1.0-f; if(g<0.55) tp=t0<=-50.0?-100.0:t0+g*aI.w/max(A?a.w:b.w,14.0)*(1.0+g*2.5); }
  float age=uTime-tp, al=s_awake(p,aS.x,aS.y), g=t_guide(aS.x,aS.y), n=l_n2(vec2(aS.x*0.013+aS.y*0.31+aK*0.27,uTime*0.006),0.0).r, gone=0.0; vec3 core=mix(S_GOLD,vec3(1.0,0.74,0.42),0.35*al); float inner=(0.035+0.70*al+g*(0.20+1.1*al))*(0.45+1.1*n)*(1.0+0.25*uBeat.x)+glow*1.5;
  /* behind the rider: it rings, the ember runs, and what no stone holds any more sinks and comes apart */
  if(age>=0.0){ float hh=exp(-age*1.9), wh=exp(-age*15.0); core=mix(vec3(1.0,0.30,0.06),t_heat(max(a.y,b.y),T_GOLD),clamp(hh*1.6,0.0,1.0)); inner=wh*7.0+hh*2.2+0.7*exp(-age*0.8)+glow*0.6*hh; gone=clamp((age-0.8)/4.5,0.0,1.0); vec3 fall=l_curl(p*0.05+vec3(0.0,uTime*0.05,0.0)).xyz; p+=(fall*1.1-vec3(0.0,0.55,0.0))*gone; }
  vec3 V=uCam-p, T=normalize(aT); float d=length(V); V/=max(d,1e-3); vec4 q=uViewProjJ*vec4(p,1.0), r=uViewProjJ*vec4(p+T*0.4,1.0); float ppm=t_ppm(q.w), px1=uRes.y/540.0;
  float reach=tie>0.5?min(uReach.x,95.0):aK>0.5?min(uReach.x,110.0):uReach.x, k=(1.0-up1*hh*hh)*smoothstep(reach,reach*0.25,d)*smoothstep(0.5,2.6,d)*(aI.x<0.0?smoothstep(0.5,1.0,f):1.0)*(aI.y<0.0?smoothstep(0.5,0.0,f):1.0)*(age>=0.0?step(gone,0.999):1.0); if(k<0.003) k=0.0;
  float w=s_width(d)*(0.62+0.80*n)*(1.0+0.30*al+0.35*g+0.5*min(glow,1.5)), room=0.0;
  #ifdef SILK
    w=(0.20+0.85/(1.0+d/9.0))*px1*(0.6+0.8*n); room=0.05*ppm; inner*=0.5;
  #endif
  #ifdef CHAIN
    w*=0.62; room=0.05*ppm; inner*=0.30; core=S_GOLD;
  #endif
  #ifndef CHAIN
    if(tie>0.5){ w=min(w*0.4,1.15*px1); k*=0.70; inner*=0.35; }
  #endif
  /* lit like the thing it is: the sky all round it, the sun on every bow that turns the right way */
  vec3 Nv=normalize(V-T*dot(V,T)+vec3(1e-4)), up=normalize(vec3(1e-3,1.0,1e-3)-T*T.y); vec3 amb=t_env(Nv,0.85)*0.45+t_env(up,0.85)*0.55; float tl=dot(T,uSunDir), tv=dot(T,V), sl=sqrt(max(1.0-tl*tl,0.0)), sv=sqrt(max(1.0-tv*tv,0.0)), c=clamp(sl*sv-tl*tv,0.0,1.0); float lum=t_lum(q,w+7.0), sh=mix(smoothstep(0.03,0.40,lum),1.0,uReach.y), seen=0.40+0.60*al;
  vL=S_METAL*(amb*0.75+min(uSunCol,vec3(12.0))*sh*0.045*sl)*seen; vG=core; vN=n; float hw=(max(w*0.5,room)+1.2)*smoothstep(0.12,0.6,q.w)*step(0.003,k);
  vD=vec4(aI.z*hw,ppm,tie>0.5?aS.w:aS.x,al); vE=vec4(w,k,sh*pow(c,42.0)*0.42*seen,inner); vF=tie>0.5?vec4(aS.w,aS.w,aK,gone):vec4(aI.x<0.0?99.0:f*aI.w,aI.y<0.0?99.0:(1.0-f)*aI.w,aK,gone); gl_Position=t_push(q,r,aI.z*hw); }`;

const FRAG = /* glsl */ `${T_GLSL}${COMMON}${ENV_GLSL} varying vec4 vD,vE,vF; varying vec3 vL,vG; varying float vN;
float h1(float x){ return fract(l_hash11(x)); }
void main(){ float x=vD.x, ppm=vD.y, w=vE.x, sl=max(length(vec2(dFdx(vD.z),dFdy(vD.z))),1e-5), k=vE.y, al=vD.w; if(k<=0.0) discard; float ds=min(vF.x,vF.y), wet=exp(-ds*0.95), I=vE.w+(0.05+0.45*al)*wet;
#ifdef CHAIN
  I=vE.w+(0.04+0.20*al)*wet;
#endif
  vec3 c; float cov;
  if(vF.w>0.0) k*=smoothstep(vF.w*1.15-0.15,vF.w*1.15,l_n2(vec2(vD.z*0.045,0.37),0.0).g*0.75+0.35*l_n2(vec2(vD.z*0.21,0.71),0.0).w);
#if defined(CHAIN)
  /* links the size of a finger, every second one seen from its edge; far away only their glints are left */
  const float P=0.125; float u=vD.z/P, id=floor(u), e=(u-id-0.5)*P, y=x/ppm, mpp=max(sl,1.0/ppm), near=smoothstep(0.030,0.014,mpp); float far=s_cover(x,w)*(0.35+0.9*pow(h1(floor(vD.z*1.7)),3.0)); cov=far; vec3 metal=vL*(0.75+0.5*vN)+S_METAL*uSunCol*vE.z; c=(metal+vG*I)*far;
  if(near>0.0){ vec3 cc=vec3(0.0); float aa=0.0; for(int i=0;i<2;i++){ float s=i==0?0.0:(e<0.0?-1.0:1.0), j=id+s, ex=e-s*P, r=h1(j*0.73), fc=mod(j,2.0)<0.5?0.72+0.28*r:0.16+0.22*r; float ya=y/fc, L=max(abs(ex)-0.044,0.0), l=length(vec2(L,ya)), dd=abs(l-0.030)*mix(fc,1.0,clamp(L/0.02,0.0,1.0))-0.0072; float a=clamp(0.5-dd/mpp,0.0,1.0); float ny=clamp(y/(0.030*fc),-1.0,1.0), gl=pow(0.5+0.5*sin(j*2.4+uTime*0.6+r*20.0),18.0); vec3 q=metal*(0.40+0.55*max(ny,0.0)+2.2*gl)+vG*I*(0.35+1.1*r)+vG*gl*(0.08+0.45*al); cc+=q*a*(1.0-aa); aa=aa+a*(1.0-aa); } c=mix(c,cc,near); cov=mix(cov,aa,near); }
#elif defined(SILK)
  /* silk is seen where the light runs along it; between these places there is only the dew */
  float run=smoothstep(0.46,0.72,vN)*0.55+vE.z*2.2, a=s_cover(x,w); vec3 S=vec3(1.0,0.86,0.62); c=(S*l_luma(vL)*(0.35+2.0*run)+S_METAL*uSunCol*vE.z+vG*I*0.55)*a; cov=a*(0.20+0.7*run+0.3*al);
  float y=x/ppm, mpp=max(sl,1.0/ppm); for(int i=0;i<2;i++){ float P=i==0?0.115:0.47, u=vD.z/P+float(i)*0.37+vF.z*3.7, id=floor(u), h=h1(id*0.61+float(i)*17.0+vF.z*5.0), h2=fract(h*57.3), R=(i==0?0.004+0.010*h2*h2:0.014+0.024*h2*h2)*step(0.42,h), e=(u-id-0.5-0.5*(h2-0.5))*P; if(R<=0.0) continue; float yy=y+R*0.7, l=length(vec2(e,yy)), aa=clamp(0.5+(R-l)/mpp,0.0,1.0)*min(1.0,R/mpp*1.6); if(aa<=0.0) continue; vec2 n=vec2(e,yy)/max(R,1e-4); float rr=min(dot(n,n),1.0), tw=pow(0.5+0.5*sin(uTime*(0.4+h)+id*1.7),22.0);
    /* a drop holds the whole sky upside down */ vec3 sky=t_env(normalize(vec3(n.x*0.6,-n.y*1.3+0.12,0.35)),0.25), dr=sky*(0.35+0.75*(1.0-rr))+S*(uSunCol*0.10+0.10)*exp(-l_sq(length(n-vec2(0.25,-0.45))*3.2))*(1.0+5.0*tw)+vG*(I*0.9+0.03)*(0.4+rr)+S*tw*(0.80+1.6*al); c=mix(c,dr,aa); cov=mix(cov,1.0,aa); }
#else
  /* two plies of gold spun round each other, a crossing every 17 cm; the light inside shows between them */
  float ph=vD.z*18.48, tw=smoothstep(3.5,9.0,0.17/sl)*smoothstep(1.3,2.4,w), A=w*0.21*sin(ph)*tw, wp=w*mix(1.0,0.68,tw), a=s_cover(x-A,wp), b=s_cover(x+A,wp), fr=0.5+0.5*cos(ph)*tw, big=smoothstep(1.6,3.4,wp); vec2 e=clamp(vec2(x-A,x+A)/(wp*0.5),-1.0,1.0), rd=mix(vec2(1.0),0.30+0.85*sqrt(max(1.0-e*e,0.0)),big);
  float gl=0.35+1.3*pow(0.5+0.5*sin(ph*2.0+1.1),4.0)*tw+0.55*(1.0-tw); vec3 sun=S_METAL*uSunCol*vE.z*gl; vec3 ca=(vL*(0.42+0.80*fr)+sun*(0.25+fr))*rd.x+vG*I*(0.55+0.60*fr)*mix(1.0,rd.x,0.5), cb=(vL*(1.22-0.80*fr)+sun*(1.25-fr))*rd.y+vG*I*(1.15-0.60*fr)*mix(1.0,rd.y,0.5); c=fr>0.5?ca*a+cb*b*(1.0-a):cb*b+ca*a*(1.0-b); cov=1.0-(1.0-a)*(1.0-b); c+=vG*I*0.9*s_cover(x,w*0.30)*tw*abs(cos(ph));
#endif
  gl_FragColor=vec4(c*k,cov*k); }`;

export function strandMaterial(ctx: Ctx, matter: Matter, uniforms: Record<string, { value: any }>, scene: () => THREE.Scene | null) {
  return fxMaterial(ctx.U, { name: 'sparkThread', blend: 'premul', defines: matter === 'chain' ? { CHAIN: '' } : matter === 'silk' ? { SILK: '' } : {}, uniforms: { ...uniforms, ...envUniforms(scene), tPrev: frameUniform(ctx) }, vertex: VERT, fragment: FRAG });
}

/**
 * What lies beneath the string: one box per piece, drawn over the finished surfaces with their real normal, colour and light.
 * A floor is lit and gleams where it is polished; water breaks the light of a string that nobody sees; over sand streams the
 * gold dust itself, in sun and shadow like the sand it covers.
 */
export function strandLight(ctx: Ctx, matter: Matter, uniforms: Record<string, { value: any }>, stones: THREE.Vector3[], tan: number[], dat: number[], next: number[], col: number[], big = 9) {
  const water = matter === 'water', sand = matter === 'dust', bx = new THREE.BoxGeometry(2, 2, 2), g = new THREE.InstancedBufferGeometry(); g.setIndex(bx.index); g.setAttribute('position', bx.attributes.position); const n = next.length, A = new Float32Array(n * 6), B = new Float32Array(n * 6), S = new Float32Array(n * 8), X = new Float32Array(n * 2 * 2), CL = new Float32Array(n * 2 * 4), TA = new Float32Array(n * 8), TB = new Float32Array(n * 8); let c = 0;
  for (let i = 0; i < n; i++) { const j = next[i]; if (j < 0) continue; stones[i].toArray(A, c * 3); stones[j].toArray(B, c * 3); for (let k = 0; k < 4; k++) { TA[c * 4 + k] = tan[i * 4 + k]; TB[c * 4 + k] = tan[j * 4 + k]; } S[c * 4] = dat[i * 4]; S[c * 4 + 1] = dat[j * 4] > dat[i * 4] ? dat[j * 4] : dat[i * 4] + stones[i].distanceTo(stones[j]); S[c * 4 + 2] = dat[i * 4 + 1]; X[c * 2] = i; X[c * 2 + 1] = j; c++; }
  if (!water && !sand) for (let i = 0; i < n; i++) { if (col[i * 4 + 3] < big) continue; stones[i].toArray(A, c * 3); stones[i].toArray(B, c * 3); for (let k = 0; k < 4; k++) { TA[c * 4 + k] = TB[c * 4 + k] = tan[i * 4 + k]; } S[c * 4] = S[c * 4 + 1] = dat[i * 4]; S[c * 4 + 2] = dat[i * 4 + 1]; X[c * 2] = X[c * 2 + 1] = i; const m = Math.max(col[i * 4], col[i * 4 + 1], col[i * 4 + 2], 1e-3); CL.set([col[i * 4] / m, col[i * 4 + 1] / m, col[i * 4 + 2] / m, col[i * 4 + 3]], c * 4); c++; }
  const I = (a: Float32Array, m: number) => new THREE.InstancedBufferAttribute(a, m); g.setAttribute('iA', I(A, 3)); g.setAttribute('iB', I(B, 3)); g.setAttribute('iTA', I(TA, 4)); g.setAttribute('iTB', I(TB, 4)); g.setAttribute('iS', I(S, 4)); g.setAttribute('iX', I(X, 2)); g.setAttribute('iCl', I(CL, 4)); g.instanceCount = c;
  const buf = (k: number) => ({ get value() { return ctx.pipeline?.gbuf?.textures?.[k] ?? null; }, set value(_v: any) {} });
  return { geometry: g, material: fxMaterial(ctx.U, { name: 'sparkLight', depthTest: false, blend: sand ? 'premul' : 'add', side: THREE.BackSide, defines: water ? { WATER: '' } : sand ? { SAND: '' } : {}, uniforms: { ...uniforms, tLinC: depthUniform(ctx), tNV: buf(1), tAlb: buf(2), tLit: buf(0) }, vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}${STRAND_GLSL}
    attribute vec3 iA,iB; attribute vec4 iTA,iTB,iS,iCl; attribute vec2 iX; flat varying vec3 vA,vB,vS; flat varying vec4 vI,vT,vCl;
    #ifdef WATER
      #define ASLEEP 0.42
    #else
      #define ASLEEP 0.17
    #endif
    #if defined(WATER) || defined(SAND)
      #define FAR 260.0
      const float R=5.0;
    #else
      #define FAR 75.0
      const float R=4.2;
    #endif
    float lamp(vec4 st, vec3 p, float s, float glow){ float al=s_awake(p,s,iS.z), I=ASLEEP+0.95*al+t_guide(s,iS.z)*(0.55+0.8*al)+glow; if(st.x>=0.0){ float a=uTime-st.x; I=3.2*exp(-a*3.2)+0.5*exp(-a*0.9); } return st.x<=-50.0?0.0:I; }
    float here(vec4 st){ return st.x<=-50.0?0.0:st.x<0.0?1.0:exp(-1.3*(uTime-st.x)); }
    void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vA=vB=vS=vec3(0.0); vI=vT=vec4(0.0); vCl=iCl; float far=distance((iA+iB)*0.5,uCam); if(far>FAR) return; float ga,gb; vec3 a=t_string(iA,iTA.xyz,iS.x,iS.z,iTA.w,ga), b=t_string(iB,iTB.xyz,iS.y,iS.z,iTB.w,gb); vec4 sa=t_state(iX.x), sb=t_state(iX.y); float Ia=lamp(sa,a,iS.x,ga), Ib=lamp(sb,b,iS.y,gb); vec2 pr=vec2(here(sa),here(sb)); if(max(max(Ia,Ib),max(pr.x,pr.y))<0.02) return;
      if(iCl.w>0.0){ a.y-=0.1+uHang*iCl.w; b=a; } vA=a; vB=b; vS=vec3(iS.xyz); vT=vec4(normalize(iTA.xz+1e-4),normalize(iTB.xz+1e-4)); vI=vec4(Ia,Ib,pr)*smoothstep(FAR,FAR*0.5,far); vec3 T=b-a; float L=length(T); T/=max(L,1e-3); vec3 X=normalize(cross(abs(T.y)>0.95?vec3(1.0,0.0,0.0):vec3(0.0,1.0,0.0),T)), Y=cross(T,X); vec3 w=(a+b)*0.5+T*position.z*(L*0.5+R*0.55)+(X*position.x+Y*position.y)*R; gl_Position=uViewProjJ*vec4(w,1.0); }`, fragment: /* glsl */ `
    uniform sampler2D tLinC,tNV,tAlb,tLit; uniform vec3 uReach; flat varying vec3 vA,vB,vS; flat varying vec4 vI,vT,vCl;
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,px,0).r; if(z>400.0) discard; vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; vec3 ab=vB-vA, aw=w-vA; float L2=max(dot(ab,ab),1e-4), L=sqrt(L2); vec3 G=vec3(1.0,0.56,0.19), V=normalize(uCam-w), N=l_octDec(texelFetch(tNV,px,0).xy);
      #ifdef WATER
        /* a cord of light a hand above the waves; what one sees is only what the facets of the water throw back of it */
        const float R=5.0; vec2 h=ab.xz; float H2=max(dot(h,h),1e-4), da=dot(aw.xz,vT.xy), db=dot(w.xz-vB.xz,vT.zw), t=da/max(da-db,1e-3), H=sqrt(H2), lx=abs(aw.x*h.y-aw.z*h.x)/H, end=step(0.0,da)*step(db,-1e-4); if(lx>R||end<=0.0||abs(aw.y+0.6)>4.5) discard; { vec3 e=w-uPlayer; if(N.y<0.35||(length(e.xz)<1.7&&e.y>-0.5)) discard; } lx=abs(lx+dot(N.xz,vec2(h.y,-h.x)/H)*sign(aw.x*h.y-aw.z*h.x)*3.0); float s=mix(vS.x,vS.y,t), I=mix(vI.x,vI.y,clamp(t,0.0,1.0)), mpp=z*2.0*uCamNF.z/uRes.y, oc=log2(max(mpp*42.0,1.0)), o0=floor(oc); vec2 wp=w.xz*0.16+uTime*vec2(0.013,-0.009); float cut=smoothstep(0.47,0.60,mix(l_n2(wp*exp2(-o0),0.0).r,l_n2(wp*exp2(-o0-1.0),0.0).r,oc-o0)), rough=clamp(texelFetch(tAlb,px,0).a/0.498,0.04,1.0); vec4 n0=l_n2(vec2(s*0.011-uTime*0.013,vS.z*0.37),0.0), n1=l_n2(vec2(s*0.043+uTime*0.02,lx*0.05+vS.z*0.21),0.0); float gap=smoothstep(0.36,0.60,n0.r*0.6+n1.r*0.5), wide=0.30+0.9*n0.g;
        vec3 r=reflect(-V,N), l0=vec3(-aw.x,0.32,-aw.z), l1=vec3(h.x,0.0,h.y); float rd=dot(r,l1), u=clamp((dot(r,l0)*rd-dot(l0,l1))/max(H2-rd*rd,1e-3),-0.1,1.1); vec3 q=l0+l1*u; float al=max(dot(q,r),0.0), D=length(q-r*al), sg=0.10+0.12*wide+rough*al*0.55; float F=0.10+0.90*pow(1.0-max(dot(N,V),0.0),5.0), hit=exp(-l_sq(D/sg))*step(1e-3,al)*0.30/sg; float slope=clamp(dot(N.xz,normalize(V.xz+1e-4))*4.0+0.5,0.0,1.0), body=exp(-l_sq(lx/(0.35+wide)))*slope*slope; vec3 c=mix(G,vec3(1.0,0.80,0.52),clamp(hit*F,0.0,1.0))*(hit*F*3.6*exp(-l_sq(lx/2.4))*(0.15+0.95*cut)+body*0.16*cut)*gap*min(I,1.6)*uReach.z*end; gl_FragColor=vec4(c,0.0);
      #elif defined(SAND)
        const float R=5.0; vec2 h=ab.xz; float H2=max(dot(h,h),1e-4), da=dot(aw.xz,vT.xy), db=dot(w.xz-vB.xz,vT.zw), t=da/max(da-db,1e-3), lx=(aw.x*h.y-aw.z*h.x)/sqrt(H2), end=step(0.0,da)*step(db,-1e-4), up=vA.y+ab.y*clamp(t,0.0,1.0)-w.y; if(abs(lx)>R||end<=0.0||up>3.8||up<-1.5||N.y<0.25) discard; vec3 e=w-uPlayer; if(length(e.xz)<1.2&&e.y>-0.45) discard; float s=mix(vS.x,vS.y,t), I=mix(vI.x,vI.y,clamp(t,0.0,1.0)), mpp=z*2.0*uCamNF.z/uRes.y/max(abs(dot(N,V)),0.12);
        /* streamers: long, bent, frayed; thick here and nearly nothing there */ vec4 n0=l_n2(vec2(s*0.0125-uTime*0.018,vS.z*0.37),0.0), n1=l_n2(vec2(s*0.0052-uTime*0.012,vS.z*0.21+0.4),0.0); float wid=0.45+1.7*n0.g, y=(lx-(n0.r-0.5)*2.6)/wid, clump=0.22+0.78*smoothstep(0.30,0.58,n1.r*0.62+n0.b*0.35), here=mix(vI.z,vI.w,clamp(t,0.0,1.0)), lod=log2(max(1.0,mpp*0.13*1024.0));
        float f1=l_n2(vec2(s*0.022-uTime*0.17,lx*0.13+vS.z*0.3+0.02*sin(s*0.31)),lod).g, f2=l_n2(vec2(s*0.061-uTime*0.45,lx*0.37),lod+1.2).r, dens=pow(f1,1.35)*(0.25+0.75*smoothstep(0.28,0.60,f2))*exp(-y*y*1.2)*clump*smoothstep(3.8,1.3,up)*here;
        vec3 al=texelFetch(tAlb,px,0).rgb; al*=al; vec3 lit=texelFetch(tLit,px,0).rgb, E=min(lit/max(al,vec3(0.07)),vec3(30.0)), Au=vec3(1.0,0.66,0.25); float cov=smoothstep(0.03,0.42,dens)*0.86*end;
        /* every grain a small mirror */ float cell=0.035*exp2(ceil(max(log2(mpp*2.2/0.035),0.0))); vec2 gc=w.xz/cell; vec3 r=l_hash32(floor(gc)+vS.z*17.0); vec2 go=(fract(gc)-0.5-(r.xy-0.5)*0.5)*cell; float dot0=exp(-dot(go,go)/l_sq(max(mpp*0.62,0.0035))); vec3 H=normalize(V+uSunDir), m=normalize(N+(r-0.5)*vec3(1.3,0.5,1.3)); float gl=dot0*pow(max(dot(m,H),0.0),60.0)*step(0.42,r.x*r.y+0.35*dens)*smoothstep(0.15,1.2,l_luma(E)/3.14), tw=pow(0.5+0.5*sin(uTime*(1.5+3.0*r.x)+r.y*40.0),12.0);
        vec3 c=E*Au*cov+Au*gl*uSunCol*(0.25+0.75*cov)*2.6*exp(-y*y*0.7)*clump*here*end+vec3(1.0,0.56,0.19)*I*uReach.z*(dens*(0.35+4.0*tw*dot0*step(0.35,r.z))+0.030*exp(-y*y)*clump*here)*end; gl_FragColor=vec4(c,cov);
      #else
      const float R=4.2; if(z>120.0) discard; float t=dot(aw,ab)/L2, tc=clamp(t,0.0,1.0); vec3 l=vA+ab*tc-w; float d2=dot(l,l); if(d2>R*R) discard;
      vec4 al=texelFetch(tAlb,px,0); vec3 alb=al.rgb*al.rgb; bool met=al.a>0.5; float rough=clamp((met?al.a-0.502:al.a)/0.498,0.06,1.0); float d=sqrt(d2), h=max(length(aw-ab*t),0.22), win=l_sq(1.0-d2/(R*R)); if(vCl.w>0.0){ /* the spill of a single stone: its own colour, and a long gleam where the floor is wet */ float nl=clamp(dot(N,l)/max(d,1e-3)*0.85+0.15,0.0,1.0); vec3 c1=met?vec3(0.0):alb*0.318*nl*9.0/(d2+0.35); if(rough<0.5){ vec3 r=reflect(-V,N); float al1=max(dot(l,r),0.0), D1=length(l-r*al1), sg=0.10+rough*al1*0.8; c1+=(0.04+0.96*pow(1.0-max(dot(N,V),0.0),5.0))*exp(-l_sq(D1/sg))*2.2*0.2/sg; } gl_FragColor=vec4(mix(vec3(1.0,0.56,0.19),vCl.rgb,0.80)*c1*vCl.w*win*(0.30+0.85*vI.x)*vI.z*uReach.z,0.0); return; } float E=(atan((1.0-t)*L/h)+atan(t*L/h))/h*win, I=mix(vI.x,vI.y,tc); float ndl=clamp(dot(N,l)/max(d,1e-3)*0.8+0.2,0.0,1.0); vec3 c=met?vec3(0.0):alb*0.318*E*ndl;
      if(rough<0.55){ vec3 r=reflect(-V,N), l0=vA-w; float rd=dot(r,ab), u=clamp((dot(r,l0)*rd-dot(l0,ab))/max(L2-rd*rd,1e-3),0.0,1.0); vec3 q=l0+ab*u; float dq=max(length(q),0.15); vec3 H=normalize(q/dq+V); float a2=max(rough*rough,0.012); a2*=a2; float nh=max(dot(N,H),0.0), D=a2/max(3.1416*l_sq(nh*nh*(a2-1.0)+1.0),1e-5); float fr=pow(1.0-max(dot(V,H),0.0),5.0); vec3 F=mix(met?alb:vec3(0.04),vec3(1.0),fr); c+=F*min(D,60.0)*0.05*max(dot(N,q),0.0)/dq/(0.3+dq)*win; }
      gl_FragColor=vec4(G*c*I*uReach.z,0.0);
      #endif
    }` }) };
}
