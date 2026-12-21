import * as THREE from 'three';
import { COMMON } from './glsl';
import { Pass, makeRT } from './pass';

/**
 * Physically based sky after Hillaire 2020: transmittance LUT, multiple
 * scattering LUT, a per-frame sky-view LUT and a small aerial-perspective froxel
 * volume. Units inside the shaders are kilometres.
 *
 *   const atm = new Atmosphere({ turbidity: 1.2 });
 *   realm.update:  atm.sun.set(...); atm.update(renderer, camera)   // cheap: ~4 tiny passes
 *   materials:     uniforms: { ...atm.uniforms }, and paste Atmosphere.glsl
 *
 * GLSL API (world metres):
 *   vec3 atmSky(vec3 rd)                      sky radiance without the sun disc
 *   vec3 atmSun(vec3 rd)                      limb-darkened sun disc radiance
 *   vec3 atmSunLight(vec3 wpos)               colour of direct sunlight reaching wpos
 *   vec4 atmAerial(vec2 uv, float distMetres) rgb in-scatter, a transmittance up to a distance
 */
export interface AtmosphereParams {
  rayleigh: THREE.Vector3; rayleighH: number; mie: number; mieAbs: number; mieH: number; mieG: number; ozone: THREE.Vector3;
  /** sun illuminance colour (arbitrary radiance units; 20 is a good daylight value) */
  sunColor: THREE.Color; sunSize: number; ground: THREE.Color; planet: number; thickness: number;
  /** multiplies distances for aerial perspective: >1 makes a small world feel vast */
  aerialScale: number; aerialRange: number;
}
const DEF = (): AtmosphereParams => ({ rayleigh: new THREE.Vector3(5.802e-3, 13.558e-3, 33.1e-3), rayleighH: 8, mie: 3.996e-3, mieAbs: 0.44e-3, mieH: 1.2, mieG: 0.8, ozone: new THREE.Vector3(0.65e-3, 1.881e-3, 0.085e-3), sunColor: new THREE.Color(20, 20, 20), sunSize: 0.00935, ground: new THREE.Color(0.1, 0.1, 0.1), planet: 6360, thickness: 100, aerialScale: 1, aerialRange: 24000 });

const CORE = COMMON + /* glsl */ `
uniform vec3 aRay,aOzo,aSunC,aGround,aSun; uniform vec4 aP; /* rayH, mieScat, mieAbs, mieH */ uniform vec4 aQ; /* mieG, planet, thickness, sunSize */ uniform vec4 aR; /* aerialScale, aerialRange(m), camHeight km, _ */
uniform highp sampler2D tTrans, tMulti;
#define RG aQ.y
#define RT (aQ.y+aQ.z)
float atmHit(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; if(h<0.0) return -1.0; h=sqrt(h); float t0=-b-h, t1=-b+h; return t0>=0.0?t0:t1; }
void atmMedia(float h, out vec3 sR, out float sM, out vec3 ext){ float dr=exp(-h/aP.x), dm=exp(-h/aP.w), dz=max(0.0,1.0-abs(h-25.0)/15.0); sR=aRay*dr; sM=aP.y*dm; ext=sR+vec3(sM+aP.z*dm)+aOzo*dz; }
vec2 atmTUV(float r, float mu){ float H=sqrt(max(RT*RT-RG*RG,0.0)), rho=sqrt(max(r*r-RG*RG,0.0)); float d=max(0.0,-r*mu+sqrt(max(r*r*(mu*mu-1.0)+RT*RT,0.0))); float mn=RT-r, mx=rho+H; return vec2((d-mn)/(mx-mn),rho/H); }
vec3 atmT(float r, float mu){ return textureLod(tTrans,atmTUV(clamp(r,RG+0.001,RT),mu),0.0).rgb; }
vec3 atmMS(float r, float mu){ return textureLod(tMulti,vec2(clamp(mu*0.5+0.5,0.0,1.0),clamp((r-RG)/(RT-RG),0.0,1.0))*31.0/32.0+0.5/32.0,0.0).rgb; }
float atmShadow(vec3 p, vec3 l){ float b=dot(p,l), c=dot(p,p)-RG*RG; return (b<0.0&&b*b-c>0.0)?0.0:1.0; }
`;
const TRANS = CORE + /* glsl */ `layout(location=0) out vec4 o;
void main(){ float H=sqrt(RT*RT-RG*RG), rho=H*vUv.y, r=sqrt(rho*rho+RG*RG); float mn=RT-r, mx=rho+H, d=mn+vUv.x*(mx-mn); float mu=d<=0.0?1.0:(H*H-rho*rho-d*d)/(2.0*r*d); mu=clamp(mu,-1.0,1.0);
  vec3 p=vec3(0,r,0), v=vec3(sqrt(max(1.0-mu*mu,0.0)),mu,0); vec3 od=vec3(0.0); const int N=40; float dt=d/float(N); for(int i=0;i<N;i++){ vec3 q=p+v*(float(i)+0.5)*dt; vec3 a,c; float b; atmMedia(length(q)-RG,a,b,c); od+=c*dt; } o=vec4(exp(-od),1.0); }`;
const MULTI = CORE + /* glsl */ `layout(location=0) out vec4 o;
void main(){ vec2 u=clamp((gl_FragCoord.xy-0.5)/31.0,0.0,1.0); float mu=u.x*2.0-1.0, r=RG+max(u.y,0.002)*(RT-RG); vec3 l=vec3(sqrt(max(1.0-mu*mu,0.0)),mu,0.0), p0=vec3(0,r,0); vec3 L2=vec3(0.0), F=vec3(0.0);
  for(int i=0;i<64;i++){ float th=acos(1.0-2.0*(float(i)+0.5)/64.0), ph=float(i)*2.39996323; vec3 d=vec3(sin(th)*cos(ph),cos(th),sin(th)*sin(ph)); float tg=atmHit(p0,d,RG), tm=tg>0.0?tg:atmHit(p0,d,RT); const int N=16; float dt=tm/float(N); vec3 T=vec3(1.0), Li=vec3(0.0), Fi=vec3(0.0);
    for(int k=0;k<N;k++){ vec3 q=p0+d*(float(k)+0.35)*dt; float rr=length(q); vec3 sR,e; float sM; atmMedia(rr-RG,sR,sM,e); vec3 st=exp(-e*dt); vec3 sc=sR+sM; vec3 S=sc*atmT(rr,dot(q,l)/rr)*atmShadow(q,l)/(4.0*L_PI); Li+=T*(S-S*st)/e; Fi+=T*(sc-sc*st)/e; T*=st; }
    if(tg>0.0){ vec3 q=p0+d*tg; vec3 n=normalize(q); Li+=T*atmT(RG+0.001,dot(n,l))*max(dot(n,l),0.0)*aGround/L_PI; } L2+=Li; F+=Fi; }
  L2/=64.0; F/=64.0; o=vec4(L2/(1.0-min(F,0.98)),1.0); }`;
const MARCH = /* glsl */ `
vec4 atmMarch(vec3 p, vec3 d, float tmax, int N, float j){ vec3 L=vec3(0.0),T=vec3(1.0); float c=dot(d,aSun); float pr=3.0/(16.0*L_PI)*(1.0+c*c), g=aQ.x, pm=l_hg(c,g); float t=0.0; for(int i=0;i<40;i++){ if(i>=N) break; float a=float(i+1)/float(N); float tn=tmax*a*a; float dt=tn-t; vec3 q=p+d*(t+dt*j); t=tn; float r=length(q); vec3 sR,e; float sM; atmMedia(r-RG,sR,sM,e); vec3 st=exp(-e*dt); float mu=dot(q,aSun)/r; vec3 S=(sR*pr+sM*pm)*atmT(r,mu)*atmShadow(q,aSun)+atmMS(r,mu)*(sR+sM); L+=T*(S-S*st)/max(e,1e-7); T*=st; } return vec4(L*aSunC,dot(T,vec3(0.3333))); }`;
const SKYVIEW = CORE + MARCH + /* glsl */ `layout(location=0) out vec4 o;
void main(){ float r=RG+aR.z; float hz=acos(-sqrt(max(r*r-RG*RG,0.0))/r); /* zenith angle of the horizon */ float v=vUv.y, th; if(v<0.5){ float c=1.0-2.0*v; th=hz*(1.0-c*c); } else { float c=2.0*v-1.0; th=hz+(L_PI-hz)*c*c; }
  float az=(vUv.x-0.0)*L_PI; /* mirrored azimuth 0..pi relative to the sun */ vec2 s=normalize(aSun.xz+vec2(1e-5,0.0)); vec2 h=vec2(cos(az)*s.x-sin(az)*s.y, cos(az)*s.y+sin(az)*s.x); vec3 d=vec3(sin(th)*h.x,cos(th),sin(th)*h.y); vec3 p=vec3(0,r,0); float tg=atmHit(p,d,RG), tm=tg>0.0?tg:atmHit(p,d,RT); vec4 m=atmMarch(p,d,tm,32,0.4);
  if(tg>0.0){ vec3 q=p+d*tg, n=normalize(q); m.rgb+=aSunC*aGround/L_PI*max(dot(n,aSun),0.0)*atmT(RG+0.001,dot(n,aSun))*m.a; } o=vec4(m.rgb,1.0); }`;
const FROXEL = CORE + MARCH + /* glsl */ `layout(location=0) out vec4 o; uniform float uSlice; uniform mat4 uAInvVP; uniform vec3 uACam;
void main(){ float w=(uSlice+0.5)/32.0; float dist=w*w*aR.y; vec4 q=uAInvVP*vec4(vUv*2.0-1.0,0.5,1.0); vec3 d=normalize(q.xyz/q.w-uACam); vec3 p=vec3(0,RG+max(aR.z,0.0005),0); float km=dist*0.001*aR.x; float tg=atmHit(p,d,RG); if(tg>0.0) km=min(km,max(tg,km*0.5)); o=atmMarch(p,d,km,12,0.5); }`;

export const ATMOSPHERE_GLSL = /* glsl */ `
#ifndef LUCY_ATM
#define LUCY_ATM
uniform vec3 aSun,aSunC; uniform vec4 aQ,aR; uniform highp sampler2D tTrans,tSkyV; uniform highp sampler3D tAerial;
vec3 atmSky(vec3 d){ float r=aQ.y+aR.z; float hz=acos(-sqrt(max(r*r-aQ.y*aQ.y,0.0))/r); float th=acos(clamp(d.y,-1.0,1.0)); float v; if(th<hz) v=0.5*(1.0-sqrt(max(1.0-th/hz,0.0))); else v=0.5+0.5*sqrt(clamp((th-hz)/(3.14159265-hz),0.0,1.0)); vec2 s=normalize(aSun.xz+vec2(1e-5,0.0)); vec2 h=normalize(d.xz+vec2(1e-6,0.0)); float az=acos(clamp(dot(s,h),-1.0,1.0))/3.14159265; return textureLod(tSkyV,vec2(clamp(az,0.004,0.996),clamp(v,0.004,0.996)),0.0).rgb; }
vec3 atmTrans(float hkm, float mu){ float RG=aQ.y, RT=aQ.y+aQ.z, r=RG+max(hkm,0.001); float H=sqrt(RT*RT-RG*RG), rho=sqrt(max(r*r-RG*RG,0.0)); float d=max(0.0,-r*mu+sqrt(max(r*r*(mu*mu-1.0)+RT*RT,0.0))); float mn=RT-r, mx=rho+H; vec3 t=textureLod(tTrans,vec2((d-mn)/(mx-mn),rho/H),0.0).rgb; return t*smoothstep(-0.02-sqrt(max(hkm,0.0))*0.018,0.01-sqrt(max(hkm,0.0))*0.018,mu); }
vec3 atmSunLight(vec3 w){ return aSunC*atmTrans(aR.z+(w.y-aR.w)*0.001,aSun.y); }
vec3 atmSun(vec3 d){ float c=dot(d,aSun), cs=cos(aQ.w*0.5); if(c<cs) return vec3(0.0); float x=clamp((1.0-c)/(1.0-cs),0.0,1.0); float mu=sqrt(1.0-x); vec3 limb=1.0-vec3(0.6,0.68,0.75)*(1.0-mu); return aSunC*atmTrans(aR.z,d.y)*limb*900.0*smoothstep(0.0,0.08,1.0-x); }
vec4 atmAerial(vec2 uv, float dist){ float w=sqrt(clamp(dist/aR.y,0.0,1.0)); vec4 a=textureLod(tAerial,vec3(uv,w),0.0); float k=clamp(w*32.0,0.0,1.0); return vec4(a.rgb*k,mix(1.0,a.a,k)); }
#endif
`;

export class Atmosphere {
  readonly p: AtmosphereParams; readonly sun = new THREE.Vector3(0, 0.3, -1).normalize();
  /** world y that counts as sea level, metres */
  seaLevel = 0;
  readonly uniforms: Record<string, { value: any }>;
  private trans = makeRT(256, 64, { type: THREE.HalfFloatType, name: 'atm.trans' }); private multi = makeRT(32, 32, { name: 'atm.multi' }); private sky = makeRT(200, 160, { name: 'atm.sky' });
  private aerial: THREE.WebGL3DRenderTarget; private pt: Pass; private pm: Pass; private ps: Pass; private pf: Pass; private dirty = true; private key = '';
  static glsl = ATMOSPHERE_GLSL;
  constructor(p: Partial<AtmosphereParams> = {}) {
    this.p = { ...DEF(), ...p };
    this.aerial = new THREE.WebGL3DRenderTarget(32, 32, 32, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as any);
    const u = (v: any) => ({ value: v }); this.uniforms = { aRay: u(this.p.rayleigh), aOzo: u(this.p.ozone), aSunC: u(this.p.sunColor), aGround: u(this.p.ground), aSun: u(this.sun), aP: u(new THREE.Vector4()), aQ: u(new THREE.Vector4()), aR: u(new THREE.Vector4()), tTrans: u(this.trans.texture), tMulti: u(this.multi.texture), tSkyV: u(this.sky.texture), tAerial: u(this.aerial.texture) };
    const base = this.uniforms; this.pt = new Pass(TRANS, { ...base, tTrans: u(null), tMulti: u(null) }, { name: 'atm.trans' }); this.pm = new Pass(MULTI, { ...base, tMulti: u(null) }, { name: 'atm.multi' }); this.ps = new Pass(SKYVIEW, { ...base }, { name: 'atm.sky' }); this.pf = new Pass(FROXEL, { ...base, uSlice: u(0), uAInvVP: u(new THREE.Matrix4()), uACam: u(new THREE.Vector3()) }, { name: 'atm.froxel' });
  }
  /** call after changing media parameters */
  invalidate() { this.dirty = true; }
  private skyKey = '';
  update(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, aerial = true) {
    const p = this.p, U = this.uniforms; U.aP.value.set(p.rayleighH, p.mie, p.mieAbs, p.mieH); U.aQ.value.set(p.mieG, p.planet, p.thickness, p.sunSize); const h = Math.max(0.0005, (cam.position.y - this.seaLevel) * 0.001 * p.aerialScale + 0.0005); U.aR.value.set(p.aerialScale, p.aerialRange, h, this.seaLevel);
    const k = [p.rayleigh.x, p.rayleigh.y, p.rayleigh.z, p.rayleighH, p.mie, p.mieAbs, p.mieH, p.ozone.y, p.planet, p.thickness, p.ground.r, p.ground.g].join(); if (k !== this.key) { this.key = k; this.dirty = true; }
    const old = r.getRenderTarget(); if (this.dirty) { this.pt.render(r, this.trans); this.pm.render(r, this.multi); this.dirty = false; this.skyKey = ''; }
    const sk = this.sun.toArray().map(x => x.toFixed(5)).join() + h.toFixed(4) + p.sunColor.r.toFixed(3) + p.sunColor.b.toFixed(3) + p.mieG; if (sk !== this.skyKey) { this.ps.render(r, this.sky); this.skyKey = sk; }
    if (aerial) { cam.updateMatrixWorld(); const m = this.pf.u.uAInvVP.value as THREE.Matrix4; m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); this.pf.u.uACam.value.copy(cam.position); for (let i = 0; i < 32; i++) { this.pf.u.uSlice.value = i; this.pf.render(r, this.aerial as any, i); } }
    r.setRenderTarget(old);
  }
  /** CPU estimate of sunlight colour at sea level, for DirectionalLights and U.uSunCol */
  sunlight(out: THREE.Color) {
    const p = this.p, mu = this.sun.y, RG = p.planet, RT = RG + p.thickness; const r0 = RG + 0.05; const b = r0 * mu, c = r0 * r0 - RT * RT; const d = -b + Math.sqrt(Math.max(b * b - c, 0)); const N = 24; const od = [0, 0, 0];
    for (let i = 0; i < N; i++) { const t0 = (i / N) ** 2 * d, t1 = ((i + 1) / N) ** 2 * d, t = (t0 + t1) / 2, dt = t1 - t0; const y = r0 + mu * t, x = Math.sqrt(Math.max(1 - mu * mu, 0)) * t; const h = Math.max(Math.hypot(x, y) - RG, 0); const dr = Math.exp(-h / p.rayleighH), dm = Math.exp(-h / p.mieH), dz = Math.max(0, 1 - Math.abs(h - 25) / 15); const m = (p.mie + p.mieAbs) * dm; od[0] += (p.rayleigh.x * dr + m + p.ozone.x * dz) * dt; od[1] += (p.rayleigh.y * dr + m + p.ozone.y * dz) * dt; od[2] += (p.rayleigh.z * dr + m + p.ozone.z * dz) * dt; }
    const vis = THREE.MathUtils.smoothstep(mu, -0.015, 0.02); return out.setRGB(p.sunColor.r * Math.exp(-od[0]) * vis, p.sunColor.g * Math.exp(-od[1]) * vis, p.sunColor.b * Math.exp(-od[2]) * vis);
  }
  dispose() { [this.trans, this.multi, this.sky, this.aerial].forEach((t: any) => t.dispose()); [this.pt, this.pm, this.ps, this.pf].forEach(x => x.dispose()); }
}
