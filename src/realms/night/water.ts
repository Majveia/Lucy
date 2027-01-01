import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial, PlanarMirror } from '../../core/scene-kit';
import { NIGHT_GLSL, type NightUniforms } from './sky';

export const MAX_DROPS = 12;
/**
 * Rings on water. For each speed V = r/t the dispersion relation w^2 = g k + (s/rho) k^3 has two waves whose group
 * travels exactly that fast: a long one (gravity) and a short one ahead of it (capillary). Phase, wave number and
 * amplitude of both are tabulated once; the stationary-phase solution of the wave equation is then exact for any time,
 * so rings can be scrubbed backwards and forwards.
 */
export function ringTable(): THREE.DataTexture {
  const N = 1024, V0 = 0.10, V1 = 1.0, d = new Float32Array(N * 2 * 4), g = 9.81, s = 7.28e-5; const w = (k: number) => Math.sqrt(g * k + s * k ** 3), cg = (k: number) => (g + 3 * s * k * k) / (2 * w(k)), w2 = (k: number) => { const h = k * 1e-3; return (cg(k + h) - cg(k - h)) / (2 * h); };
  let km = 100, best = 9; for (let k = 40; k < 600; k += 0.5) { const c = cg(k); if (c < best) { best = c; km = k; } } const a = 0.0068, S = (k: number) => (k * a) ** 2 * Math.exp(-((k * a) ** 2) * 0.55);
  for (let i = 0; i < N; i++) { const V = V0 + ((V1 - V0) * i) / (N - 1), T = Math.max(V, best + 1e-5); let lo = 0.5, hi = km; for (let j = 0; j < 60; j++) { const m = (lo + hi) / 2; if (cg(m) > T) lo = m; else hi = m; } const kg = (lo + hi) / 2; lo = km; hi = 60000; for (let j = 0; j < 60; j++) { const m = (lo + hi) / 2; if (cg(m) < T) lo = m; else hi = m; } const kc = (lo + hi) / 2; /* behind the slowest waves the water comes to rest gently: the tail of an Airy function */ const edge = V >= best ? 1 : Math.exp(-(((best - V) / 0.048) ** 2)); const A = (k: number) => S(k) * Math.sqrt(k / (T * Math.max(Math.abs(w2(k)), 2.2e-4))) * edge; const o = i * 4, p = (N + i) * 4; d[o] = kg * V - w(kg); d[o + 1] = kg; d[o + 2] = kc * V - w(kc); d[o + 3] = kc; d[p] = A(kg) * kg; d[p + 1] = A(kc) * kc; }
  /* slopes in units of the steepest wave there is */ let top = 0; for (let i = 0; i < N; i++) top = Math.max(top, d[(N + i) * 4], d[(N + i) * 4 + 1]); for (let i = 0; i < N; i++) { d[(N + i) * 4] /= top; d[(N + i) * 4 + 1] /= top; }
  const t = new THREE.DataTexture(d, N, 2, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
export const waterUniforms = () => ({ tRings: { value: ringTable() }, uDrops: { value: Array.from({ length: MAX_DROPS }, () => new THREE.Vector4(0, 0, -1e4, 0)) }, uDropN: { value: 0 }, uGlass: { value: 0.2 }, uBreeze: { value: 1 }, /** roughness that draws the first light out into a broken column */ uStreak: { value: 0 }, /** a light that has fallen in runs outward: x, z, radius, strength */ uHalo: { value: new THREE.Vector4(0, 0, 1, 0) } });
export type WaterUniforms = ReturnType<typeof waterUniforms>;

/** slope of the lake at a point; foot = metres of water under one pixel (long, short axis along `vd`); var = variance of the slopes we cannot draw */
export const WAVES_GLSL = /* glsl */ `
#ifndef NIGHT_WAVES
#define NIGHT_WAVES
uniform highp sampler2D tRings; uniform vec4 uDrops[${MAX_DROPS}]; uniform int uDropN; uniform float uGlass,uBreeze,uStreak; uniform vec4 uHalo;
void nWave(vec2 p, vec2 dir, float len, float amp, float ph, vec2 vd, vec2 foot, inout vec2 s, inout float var){ float k=6.2831853/len, w=sqrt(9.81*k); float f=abs(dot(dir,vd))*foot.x+abs(dot(dir,vec2(-vd.y,vd.x)))*foot.y; float keep=exp(-pow(f/len*2.1,2.0)); s+=dir*(amp*keep*cos(dot(dir,p)*k-w*uNight.x+ph)); var+=0.5*amp*amp*(1.0-keep*keep); }
vec2 nRings(vec2 p, vec2 vd, vec2 foot){ vec2 s=vec2(0.0); for(int i=0;i<${MAX_DROPS};i++){ if(i>=uDropN) break; vec4 D=uDrops[i]; float t=uNight.x-D.z; if(t<=0.0||t>26.0) continue; vec2 e=p-D.xy; float r=length(e)+1e-4; float V=r/t; vec2 dir=e/r;
    /* the first instant: the hole and its rim, before there are waves */
    float sp=exp(-t*7.0); if(sp>0.01){ float q=r/(0.010+0.16*t); s+=dir*D.w*sp*0.55*q*(1.0-0.5*q*q)*exp(-q*q*0.9); }
    if(V>1.0||V<0.1001) continue; float x=(V-0.10)/0.90*1023.0; int j=int(x); float f=fract(x); vec4 a=mix(texelFetch(tRings,ivec2(j,0),0),texelFetch(tRings,ivec2(min(j+1,1023),0),0),f); vec2 A=mix(texelFetch(tRings,ivec2(j,1),0).xy,texelFetch(tRings,ivec2(min(j+1,1023),1),0).xy,f);
    float ff=abs(dot(dir,vd))*foot.x+abs(dot(dir,vec2(-vd.y,vd.x)))*foot.y; vec2 keep=exp(-pow(ff*vec2(a.y,a.w)*0.80,vec2(2.0))); vec2 damp=exp(-2.4e-6*vec2(a.y*a.y,a.w*a.w)*t); float g=0.22*D.w/(t+0.55)*(1.0-exp(-t*9.0))*(1.0-smoothstep(9.0,15.0,t)); s+=dir*g*(A.x*keep.x*damp.x*sin(a.x*t)+0.45*A.y*keep.y*damp.y*sin(a.z*t+1.57)); } return s; }
vec2 nSlope(vec2 p, vec2 vd, vec2 foot, out float var){ vec2 s=vec2(0.0); var=0.0; float t=uNight.x;
  /* where the breeze touches: long lanes that wander over the lake */
  vec2 q=p*vec2(0.0043,0.0125)+vec2(t*0.0021,t*0.0011); float cat=textureLod(tNoise2,q,1.0).r*0.6+textureLod(tNoise2,q*3.1+0.37,1.0).r*0.4; float d=length(p-vec2(0.0,2.0)); cat=smoothstep(0.50,0.74,cat)*smoothstep(7.0,55.0,d);
  nWave(p,vec2(0.35,0.94),2.35,0.00125,0.3,vd,foot,s,var); nWave(p,vec2(-0.62,0.78),1.31,0.00095,1.9,vd,foot,s,var); nWave(p,vec2(0.93,0.36),0.73,0.0007,4.1,vd,foot,s,var); nWave(p,vec2(0.10,0.995),5.2,0.0009,2.2,vd,foot,s,var);
  if(cat>0.002){ float c2=cat*0.0085; nWave(p,vec2(0.50,0.866),0.41,c2,0.7,vd,foot,s,var); nWave(p,vec2(-0.17,0.985),0.29,c2,2.6,vd,foot,s,var); nWave(p,vec2(0.80,0.60),0.21,c2*0.8,5.0,vd,foot,s,var); }
  s*=uBreeze; var*=uBreeze*uBreeze; s+=nRings(p,vd,foot); return s; }
/* what a surface facing n returns of the sky: stars keep their flux however the footprint is bent */
vec3 nMirrorSky(vec3 R, vec3 R0, float px, float var, float sg, int layers){ float sh; vec3 gx=dFdx(R), gy=dFdy(R); vec3 Q=nLens(R,px,sh); vec3 dx=dFdx(Q), dy=dFdy(Q); vec3 t1=normalize(cross(Q,vec3(0.0,1.0,1e-3))), t2=cross(t1,Q); vec2 a=vec2(dot(dx,t1),dot(dx,t2)), b=vec2(dot(dy,t1),dot(dy,t2)); float s2=0.41; float m11=s2*(a.x*a.x+b.x*b.x)+4.0*var*sg*sg, m12=s2*(a.x*a.y+b.x*b.y), m22=s2*(a.y*a.y+b.y*b.y)+4.0*var; float fl=px*px*0.10; m11+=fl; m22+=fl; float det=max(m11*m22-m12*m12,1e-18); float i11=m22/det, i12=-m12/det, i22=m11/det; float L1=sqrt(i11), L2=i12/L1, L3=sqrt(max(i22-L2*L2,1e-9)); float ps=min(s2*px*px/sqrt(det),3.0); float rich; float ang=sqrt(sqrt(det)/s2), wide=sqrt(max(dot(gx,gx),dot(gy,gy))*0.5+4.0*var); vec3 g=nGlow(R,max(ang,wide*0.75),rich); if(uTurn.z<0.999&&sh>0.001) g+=nPoints(Q,L1*t1+L2*t2,L3*t2,px,ps,rich,layers,R.y)*sh*(1.0-uTurn.z); if(uTurn.z>0.001) g+=nTrails(R,max(px,wide*0.7))*uTurn.z*sh; return g+nRing(R,max(px,wide))+nLamp(R,max(px,wide)); }
#endif
`;

export class Lake {
  readonly mesh: THREE.Mesh; readonly mirror: PlanarMirror; private key: THREE.Mesh;
  constructor(private ctx: Ctx, sky: NightUniforms, readonly u: WaterUniforms, layers: number, scale: number) {
    const U = ctx.U; this.mirror = new PlanarMirror(ctx, 0, scale); const g = new THREE.CircleGeometry(6000, 96); g.rotateX(-Math.PI / 2);
    const m = gbufferMaterial(U, { name: 'lake', uniforms: { ...sky, ...u, ...this.mirror.uniforms } as any, defines: { N_LAYERS: layers, NIGHT_DERIV: 1 }, vertex: /* glsl */ `#include <lucy_depth>\nvoid main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); }`, fragment: NIGHT_GLSL + WAVES_GLSL + /* glsl */ `
      uniform sampler2D tMirror; uniform mat4 uMirrorM;
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; vec3 rd=l_rayDir(uv,uInvViewProj,uCam); float dn=max(-rd.y,2e-5); float tt=uCam.y/dn; vec3 P=uCam+rd*tt; P.y=0.0; float px=2.0*uCamNF.z/uRes.y; vec2 vd=normalize(rd.xz+1e-6); vec2 foot=vec2(tt*px/max(dn,0.004),tt*px); float var; vec2 s=nSlope(P.xz,vd,foot,var);
        vec3 n=normalize(vec3(-s.x,1.0,-s.y)); vec3 R=reflect(rd,n); R.y=abs(R.y)+1e-5; R=normalize(R); vec3 R0=vec3(rd.x,dn,rd.z); float ci=clamp(dot(-rd,n),0.0,1.0); float F=uGlass+(1.0-uGlass)*pow(1.0-ci,3.6);
        /* reeds, trees, hills and her: a true mirror, bent by the same slopes */
        float reach=clamp(tt*0.35,0.12,40.0); vec4 q=uMirrorM*vec4(P+(R-R0)*reach,1.0); float lod=clamp(log2(1.0+sqrt(var)*2.0*reach/(tt*px)),0.0,4.0); vec2 mu=q.xy/q.w, tx=vec2(0.62)/vec2(textureSize(tMirror,0)); vec4 mr=0.25*(textureLod(tMirror,mu+tx*vec2(1.0,0.4),lod)+textureLod(tMirror,mu+tx*vec2(-0.4,1.0),lod)+textureLod(tMirror,mu+tx*vec2(-1.0,-0.4),lod)+textureLod(tMirror,mu+tx*vec2(0.4,-1.0),lod)); float open=clamp(-mr.r*0.25,0.0,1.0); /* green and blue are already weighted by how much of the pixel is land; red carries the key */ vec3 obj=vec3(open>0.004?mr.g*1.22:max(mr.r,0.0),mr.gb);
        vec3 c=obj; vec3 rs=R; if(open>0.002) c+=open*(nMirrorSky(rs,R0,px,var,dn,N_LAYERS)+nDoorRay(P,rs,px)); if(uStreak>0.0005&&uWan.w>0.001&&uWan.y>0.0){ /* one light over moving water is a column of broken pieces */ vec3 hv=normalize(uWan.xyz-rd); vec2 ds=-hv.xz/hv.y-s; float pr=exp(-dot(ds,ds)/(2.0*uStreak*uStreak)); if(pr>0.003){ float tk=uNight.x; float fa=l_vnoise(vec3(P.x*2.6+0.4*sin(tk*0.7),P.z*9.0-tk*0.12,tk*0.55))*0.55+l_vnoise(vec3(P.x*6.5,P.z*27.0+3.0,tk*1.1))*0.45; fa=smoothstep(0.55,0.72,fa); c+=open*vec3(1.0,0.90,0.72)*uWan.w*pr*fa*0.42*min(1.0,0.028/uStreak)*uNight.y; } } if(uBeam.w>0.0005){ /* the light in her hand on the misted skin of the lake: five shadows, and gold between them */ vec3 bl=uBeam.xyz-P; float bd=length(bl); float V=nShade(P+vec3(0.0,0.004,0.0)); float mk=0.62+0.75*(l_n2(P.xz*0.31+vec2(uNight.x*0.012,0.0),0.0).x-0.5)+0.30*(l_n2(P.xz*1.7-vec2(uNight.x*0.02),0.0).y-0.5); float film=(bl.y/bd)/(bd*bd+0.35); vec3 bh=normalize(bl/bd-rd); float sp=pow(max(dot(n,bh),0.0),900.0)*6.0/(bd*bd+0.2)+pow(max(dot(n,bh),0.0),60.0)*0.16/(bd*bd+0.4); c+=open*vec3(1.0,0.72,0.38)*uBeam.w*V*(film*mk*1.0+sp*F)/max(F,0.20); } if(uShaft.x>0.001){ float ro=acos(clamp(dot(R,uWan.xyz),-1.0,1.0)); c+=open*nHaze(ro)*uShaft.x*0.85; } if(uHalo.w>0.001){ /* the crest of the first ring carries it */ vec2 he=P.xz-uHalo.xy; float hr=length(he), ha=atan(he.y,he.x), cr=0.0, wd=max(0.006+0.010*uHalo.z,foot.x*0.55); for(int j=0;j<6;j++){ /* they start at her ankles, unevenly, and are gone two metres out */ float fj=float(j), ph=clamp((uHalo.z-0.25)/5.2,0.0,1.0), Rj=0.09+0.27*pow(fj+ph*1.6,1.22)+0.055*sin(fj*12.9+1.0); float fade=pow(max(1.0-Rj/2.1,0.0),1.6); wd=max(0.0045+0.0050*Rj,foot.x*0.50); /* no ring is round, and none is whole: the light lies where the slope looks at it */ Rj*=1.0+0.050*sin(ha*2.0+fj*2.1+uNight.x*0.35)+0.034*sin(ha*3.0-fj*1.3-uNight.x*0.5)+0.013*sin(ha*7.0+uNight.x*1.1); float arc=smoothstep(0.34,0.98,0.5+0.5*sin(ha+2.2+fj*2.3+0.7*sin(ha*2.0+fj)))*(0.45+0.55*l_vnoise(vec3(ha*2.3,fj*5.0,uNight.x*0.25))); float q1=(hr-Rj)/wd; cr+=exp(-q1*q1)*arc*fade*(0.55+0.45*sin(fj*4.7+2.0))*0.95; } float gl=0.16+1.15*pow(l_vnoise(vec3(he*5.0,uNight.x*0.7))*0.55+l_vnoise(vec3(he*19.0,uNight.x*1.4))*0.45,1.6); c+=open*(vec3(1.0,0.88,0.66)*cr*gl*uHalo.w)*min(1.0,0.030/wd+0.25)/max(F,0.25); } c*=F; if(uGlint>0.001){ float gl=exp(-pow(dn/(px*0.9),2.0)), gz=rd.x/max(-rd.z,0.05)-0.335; c+=N_IVORY*uGlint*gl*exp(-gz*gz*22.0)*(0.35+0.65*l_vnoise(vec3(gz*26.0,1.0,2.0))); } c+=vec3(0.00028,0.00042,0.00050)*uNight.y+vec3(0.010,0.016,0.022)*uNight.w*uNight.w*(1.0-F); c+=l_riderGlow(P,n)*0.25;
        lucyOut(c,0.0,n,vec3(0.0),0.05,0.0); vec4 a=uPrevViewProj*vec4(P,1.0), b=uPrevViewProj*vec4(rd,0.0); if(a.w>0.0&&b.w>0.0) gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0)*open; }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'lake'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    // where the mirror sees nothing it must say so
    const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.key = new THREE.Mesh(kg, new THREE.ShaderMaterial({ name: 'mirror-key', depthWrite: false, depthTest: true, blending: THREE.NoBlending, vertexShader: '#include <lucy_depth>\nvoid main(){ gl_Position=vec4(position.xy,LUCY_FAR_Z,1.0); }', fragmentShader: '#include <lucy_gbuffer>\nvoid main(){ lucySky(vec3(-4.0,0.0,0.0)); }' })); this.key.frustumCulled = false; this.key.visible = false; this.key.renderOrder = 1e6;
  }
  attach(scene: THREE.Scene, sky: THREE.Object3D, hide: THREE.Object3D[] = []) { scene.add(this.mesh, this.key); this.mirror.hide = [this.mesh, sky, ...hide]; }
  render(scene: THREE.Scene) { if (this.ctx.camera.position.y <= 0.004) return; this.key.visible = true; try { this.mirror.render([scene]); } finally { this.key.visible = false; } }
  dispose() { this.mirror.dispose(); this.u.tRings.value.dispose(); }
}
