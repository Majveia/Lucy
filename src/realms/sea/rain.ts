import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { rng } from '../../core/math';
import { PANO_GLSL, PANO_HEAD, type Sky } from './sky';
import { LV_GLSL } from './leviathan';

/**
 * Her runoff: the rain that falls from the raised arm. One line on the water (`uRnA`, `uRnB`) describes where it lands and is shared
 * by the curtain, the boiling sea (ocean.ts), the mist (under.ts) and the drops around the rider, so all four always agree.
 */
export const RAIN_GLSL = /* glsl */ `
uniform vec4 uRnA,uRnB,uRnC; /* foot of the curtain: start xz, direction xz | length, bow, half width, amount | seconds since it began, height above the start, height above the end, mist */
/* across, along 0..1 */
vec2 rainQ(vec2 p){ vec2 d=p-uRnA.xy; float q=dot(d,uRnA.zw)/max(uRnB.x,1.0); return vec2(dot(d,vec2(-uRnA.w,uRnA.z))-uRnB.y*4.0*q*(1.0-q),q); }
float rainK(vec2 p){ if(uRnB.w<=0.003) return 0.0; vec2 k=rainQ(p); return uRnB.w*smoothstep(uRnB.z*1.45,uRnB.z*0.45,abs(k.x))*smoothstep(-0.05,0.03,k.y)*smoothstep(1.07,0.95,k.y); }
/* a ring around the moon, seen only in falling water: red inside, blue outside, all of it pale */
vec3 moonbow(float mu){ float a=degrees(acos(clamp(mu,-1.0,1.0))); vec3 x=vec3(a)-vec3(21.4,22.5,23.7); vec3 b=mix(exp(-x*x/vec3(0.9)),exp(-x*x/vec3(5.5)),step(vec3(0.0),x)); float w=dot(b,vec3(0.333)); return mix(vec3(w),b,0.42)*vec3(1.03,1.0,1.02); }
float rainPhase(float mu){ mu=max(mu,0.0); return 0.022+0.105*pow(mu,5.0)+0.17*pow(mu,24.0)+0.16*pow(mu,120.0); }
`;
export const rainUniforms = () => ({ uRnA: { value: new THREE.Vector4(0, 0, 1, 0) }, uRnB: { value: new THREE.Vector4(1, 0, 18, 0) }, uRnC: { value: new THREE.Vector4(0, 1, 1, 0) } });

export class Rain {
  readonly sheets: THREE.Mesh; readonly drops: THREE.Mesh;
  constructor(ctx: Ctx, sky: Sky, un: Record<string, { value: any }>, readonly u: ReturnType<typeof rainUniforms>) {
    const nu = 72, nv = 26, L = ctx.quality.level >= 2 ? 5 : 3, P: number[] = [], Q: number[] = [], I: number[] = [], R = rng(17); for (let l = 0; l < L; l++) { const o = P.length / 3, of = (l / (L - 1)) * 2 - 1, sd = R(); for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { P.push(i / nu, j / nv, 0); Q.push(of, sd); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aL', new THREE.Float32BufferAttribute(Q, 2)); g.setIndex(I);
    const U = { ...sky.pano, ...un, ...u, uMoonE: sky.uniforms.uMoonE };
    this.sheets = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.rain', blend: 'premul', side: THREE.DoubleSide, uniforms: U, vertex: LV_GLSL + RAIN_GLSL + /* glsl */ `attribute vec2 aL; varying vec3 vW; varying vec4 vS; varying vec3 vK; /* metres along the edge, metres fallen, moment it left, seed | 0..1 along, 0..1 fallen, alive */
vec3 hem(float u){ float c=(u<0.36?59.0:mix(59.0,9.0,(u-0.36)/0.64))*0.47; vec3 n=vec3(0.0,1.0,0.0); return lvSkin(vec3(46.0+248.85*u,-9.0+(-1.6*u+1.5*u*u)*4.74,322.0+(0.6*u+7.4*u*u-1.5*exp(-l_sq((u-0.36)/0.17)))*7.9+c*0.92),0,1.0,n); }
void main(){ float u=mix(0.03,0.985,position.x), v=position.y; vec3 T=hem(u), T2=hem(min(u+0.02,0.999)), T1=hem(max(u-0.02,0.0)); vec2 e=normalize(T2.xz-T1.xz+1e-4), r=vec2(-e.y,e.x); float H=max(T.y,0.0), h=v*H, tau=h/23.0+1.5*(1.0-exp(-h/20.0)), t=uTime-tau;
  /* the arm sways, and what it lets go keeps the place it was let go from: slow waves run down the cloth */
  float k=smoothstep(0.0,0.55,v), s1=sin(t*0.62+u*5.5+aL.y*2.0), s2=sin(t*0.27-u*3.1+1.3), gu=textureLod(tNoise2,vec2(u*0.55+aL.y*0.3,t*0.020),0.0).r-0.5; vec2 off=r*(aL.x*(7.0+10.0*v)+(s1*4.6+s2*5.4)*k+gu*26.0*v)+e*((s2*3.0+gu*16.0)*k); vec3 p=vec3(T.x+off.x,T.y-h,T.z+off.y); p.xz+=vec2(-0.9,0.6)*tau*0.8;
  vW=p; vS=vec4(u*249.0,h,t,aL.y); vK=vec3(u,v,smoothstep(0.0,1.6,uRnC.x-tau-u*1.6)*step(1.0,H)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: PANO_HEAD + PANO_GLSL + RAIN_GLSL + /* glsl */ `uniform sampler2D tWater; uniform vec3 uMoonE; varying vec3 vW,vK; varying vec4 vS;
void main(){ float am=uRnB.w*vK.z; if(am<=0.004) discard; float S=vS.x, Y=vS.z*23.0, v=vK.y; vec3 D=vW-uCam; float d=length(D); D/=d; float sd=vS.w;
  /* folds, strands, threads: three scales of the same falling cloth; it frays into rain on its way */
  float f1=texture(tNoise2,vec2(S/118.0+sd*3.1,Y/620.0)).r, f2=texture(tNoise2,vec2(S/37.0+sd*7.7,Y/250.0)).r; vec4 a=texture(tNoise2,vec2(S/13.0+sd*5.0,Y/210.0)), b=texture(tWater,vec2(S/27.0+sd,Y/170.0)), c=texture(tNoise2,vec2(S/4.6+sd*9.0,Y/88.0)); float fold=smoothstep(0.30,0.74,f1*0.60+f2*0.48);
  float th=mix(0.50,0.40,v)-0.13*fold, st=smoothstep(th,th+0.22,a.r*0.52+c.r*0.30+b.a*0.22), fi=smoothstep(0.42,0.80,c.g*0.6+a.g*0.45); float od=(0.02+0.10*v)*(0.25+fold)+st*(0.06+0.62*fold*fold)*mix(1.10,0.55,v)+fi*fold*0.12; od*=smoothstep(0.0,0.05,vK.x)*smoothstep(1.0,0.93,vK.x)*mix(1.0,1.55,smoothstep(0.80,1.0,v)); od*=smoothstep(3.0,24.0,d);
  float al=(1.0-exp(-od*am*0.80))*smoothstep(-0.5,2.5,vW.y); if(al<0.004) discard; float mu=dot(D,uMoonD.xyz); vec3 L=uMoonE*(rainPhase(mu)*vec3(0.95,0.985,1.03)+moonbow(mu)*0.085*(0.45+0.85*fold))+skyEnv(vec3(0.0,1.0,0.0),5.0).rgb*0.85; L*=0.62+1.05*st*fold; gl_FragColor=vec4(L*al,al*0.62); }` })); this.sheets.frustumCulled = false; this.sheets.renderOrder = 2; this.sheets.name = 'rain';
    // drops around the lens: only where it rains, only when he is in it
    const n = Math.round(1500 * Math.min(1.4, ctx.quality.density ?? 1)), q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); q.setIndex([0, 1, 2, 0, 2, 3]); q.instanceCount = n;
    this.drops = new THREE.Mesh(q, fxMaterial(ctx.U, { name: 'sea.drops', blend: 'premul', side: THREE.DoubleSide, uniforms: U, vertex: PANO_HEAD + PANO_GLSL + RAIN_GLSL + /* glsl */ `uniform vec3 uMoonE; varying vec2 vQ; varying vec4 vC; void main(){ float id=float(gl_InstanceID); vec3 h=l_hash33(vec3(id,5.0,2.0)), g=l_hash33(vec3(id,11.0,7.0)); vec3 B=vec3(44.0,26.0,44.0), c=uCam-vec3(uViewMat[0].z,0.0,uViewMat[2].z)*15.0+vec3(0.0,5.0,0.0); float sp=15.0+6.0*g.x; vec3 vel=vec3(-1.1+0.8*sin(uTime*0.5+h.y*3.0),-sp,0.9); vec3 p=h*B+vel*uTime; p=c+mod(p-c,B)-B*0.5; float K=rainK(p.xz); vC=vec4(0.0); vQ=position.xy; if(K*uRnC.x<=0.02||g.z>K*1.15||p.y<-0.6){ gl_Position=vec4(3.0,3.0,0.5,1.0); return; }
  vec3 rel=vel-uPlayerVel*0.55, q=p-rel*mix(0.022,0.048,g.y); vec4 a=viewMatrix*vec4(p,1.0), b=viewMatrix*vec4(q,1.0); float D=max(-a.z,0.4); vec2 s=a.xy/max(-a.z,0.3)-b.xy/max(-b.z,0.3); vec2 dn=normalize(s+1e-5); float w0=0.0055+0.006*g.x, w=max(w0,1.15*uCamNF.z*2.0/uRes.y*D); vec4 m=mix(a,b,position.y); m.xy+=vec2(-dn.y,dn.x)*w*position.x; vec3 V=normalize(p-uCam); float mu=dot(V,uMoonD.xyz); vC=vec4(uMoonE*(rainPhase(mu)*1.5+0.05+moonbow(mu)*0.16)+l_riderGlow(p,vec3(0.0,1.0,0.0))*0.25+skyEnv(vec3(0.0,1.0,0.0),6.0).rgb,min(w0/w,1.0)*smoothstep(23.0,12.0,D)*smoothstep(0.9,2.4,D)*0.95); gl_Position=projectionMatrix*m; }`,
      fragment: /* glsl */ `varying vec2 vQ; varying vec4 vC; void main(){ float a=vC.w*(1.0-vQ.x*vQ.x)*smoothstep(0.0,0.35,vQ.y)*smoothstep(1.0,0.55,vQ.y); if(a<0.004) discard; gl_FragColor=vec4(vC.rgb*a*1.5,a*0.6); }` })); this.drops.frustumCulled = false; this.drops.renderOrder = 6; this.drops.name = 'drops';
  }
  /** distance of a point from the foot of the curtain, metres (negative: he is in it) */
  outside(x: number, z: number) { const a = this.u.uRnA.value, b = this.u.uRnB.value, dx = x - a.x, dz = z - a.y, q = (dx * a.z + dz * a.w) / Math.max(b.x, 1), o = Math.abs(-dx * a.w + dz * a.z - b.y * 4 * q * (1 - q)), over = Math.max(0, -q, q - 1) * b.x; return Math.hypot(Math.max(0, o - b.z * 1.4), over); }
}
