import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { PANO_GLSL, PANO_HEAD, type Sky } from './sky';

/** Falling and thrown water. A sheet leaves an edge as silk, breaks into strands, and is spray over its lower third. The pattern is tied to the moment the water left the edge, so it falls and stretches as water does. */
export const FALL_FRAG = PANO_HEAD + PANO_GLSL + /* glsl */ `
uniform sampler2D tWater; uniform vec3 uMoonE; uniform vec4 uLvH,uLvP;
varying vec3 vW; varying vec4 vC; /* metres along the edge, seconds since it left, height of the fall, seed */ varying vec4 vK; /* metres fallen, 0..1 along the edge, flow, thinning where falls overlap */
void main(){ float fl=vK.z; if(fl<=0.004) discard; float k=clamp(vK.x/max(vC.z,0.5),0.0,1.0), t=uTime-vC.y, U=vC.x, S=SCALE; vec4 a=texture(tWater,vec2(U/(24.0*S)+vC.w*0.31,t*0.105)), b=texture(tWater,vec2(U/(7.5*S)+vC.w*0.77,t*0.27)); float gate=texture(tNoise2,vec2(U/(88.0*S)+vC.w*1.7,t*0.0065)).r; gate=smoothstep(0.36,0.58,gate); float n=a.a*0.62+b.a*0.38;
  float br=smoothstep(0.05,0.80,k); float th=mix(0.44,0.80,br)+(1.0-min(fl,1.0))*0.30+(1.0-gate)*0.42; float silk=smoothstep(th,th+0.16,n)*(0.30+0.70*smoothstep(0.35,0.80,b.a)); float sp=smoothstep(0.52,0.98,k); vec4 d=texture(tWater,vec2(U/(6.2*S)+vC.w,t*0.85)), d2=texture(tWater,vec2(U/(15.0*S)+vC.w*2.1,t*0.30)); float mist=texture(tNoise2,vec2(U/(46.0*S)+vC.w,vW.y/(60.0*S)+uTime*0.05)).r; float dots=max(d.g,d2.g*0.8)*smoothstep(0.30,0.62,n+0.12*sp);
  float ew=S>0.9?0.40:0.16, ed=smoothstep(0.0,ew,vK.y+ew*0.6*(a.a-0.5))*smoothstep(1.0,1.0-ew,vK.y+ew*0.6*(b.a-0.5)); float al=silk*mix(0.80,0.46,br)*(1.0-0.72*sp)+dots*sp*0.75+smoothstep(0.34,0.80,mist)*sp*0.20*gate; al*=ed*fl*vK.w*smoothstep(-0.8,1.5*S,vW.y)*mix(0.25,1.0,smoothstep(0.0,5.0*S,vK.x)); al=clamp(al,0.0,1.0); if(al<0.004) discard;
  vec3 V=normalize(uCam-vW); float mu=max(dot(-V,uMoonD.xyz),0.0), ph=0.075+0.44*pow(mu,9.0)+0.36*pow(mu,70.0); vec3 L=uMoonE*ph*vec3(0.90,0.97,1.06)+skyEnv(vec3(0.0,1.0,0.0),5.0).rgb*1.4; vec3 hd=uLvH.xyz-vW; L+=vec3(1.0,0.56,0.20)*uLvH.w*0.80/(1.0+dot(hd,hd)/1300.0); float hi=0.40+0.70*smoothstep(0.35,0.85,b.a)+0.5*dots*sp; gl_FragColor=vec4(L*al*hi,al*0.70); }`;

/** Water thrown up where a body breaks the surface: a ragged crown whose fingers rise, thin out and fall back. */
const NC = 6;
export class Crowns {
  readonly mesh: THREE.Mesh; private a = Array.from({ length: NC }, () => new THREE.Vector4(0, 0, 0, -1e4)); private b = Array.from({ length: NC }, () => new THREE.Vector4(1, 1, 1, 1)); private c = Array.from({ length: NC }, () => new THREE.Vector4()); private i = 0; /** xz, birth, height: rings on the water */ readonly rings = Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, -1e4, 0)); private r = 0;
  constructor(private ctx: Ctx, sky: Sky, un: Record<string, { value: any }>) {
    const nu = 120, nv = 15, P: number[] = [], I: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(i / nu, j / nv, 0); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const q = j * (nu + 1) + i; I.push(q, q + 1, q + nu + 1, q + 1, q + nu + 2, q + nu + 1); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.instanceCount = NC;
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.crown', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...sky.pano, ...un, uMoonE: sky.uniforms.uMoonE, uC0: { value: this.a }, uC1: { value: this.b }, uC2: { value: this.c } },
      vertex: /* glsl */ `uniform vec4 uC0[${NC}],uC1[${NC}],uC2[${NC}]; /* centre, birth | radius, up, out, emission time | lean xz, seed, amount */ varying vec3 vW; varying vec4 vQ; varying vec2 vR;
void main(){ vec4 A=uC0[gl_InstanceID], B=uC1[gl_InstanceID], C=uC2[gl_InstanceID]; float tau=uTime-A.w, life=B.y*0.28+B.w+0.6; if(tau<=0.0||tau>life){ gl_Position=vec4(3.0,3.0,0.5,1.0); vW=vec3(0.0); vQ=vec4(0.0); vR=vec2(0.0); return; }
  float ph=position.x*L_TAU, v=position.y, em=min(tau,B.w), age=mix(tau-em,tau,v), e=(tau-age)/B.w; vec2 cp=vec2(cos(ph),sin(ph)); float f1=textureLod(tNoise2,cp*0.055+C.z*3.1+e*0.035,0.0).r, f2=textureLod(tNoise2,cp*0.19+C.z*7.7+e*0.06,0.0).r, f3=textureLod(tNoise2,cp*0.62+C.z,0.0).r; float fin=smoothstep(0.30,0.78,f1*0.55+f2*0.38+f3*0.22);
  float up=B.y*(0.22+0.95*fin*fin+0.18*f3)*(1.0-0.55*e), ou=B.z*(0.45+0.85*f2)*(1.0-0.3*e); vec3 o=vec3(cp.x,0.0,cp.y); vec3 p=A.xyz+o*(B.x*(0.92+0.16*f2)+ou*age)+vec3(C.x,0.0,C.y)*age*(0.4+0.8*f1); float y=up*age-4.9*age*age; p.y=A.y+max(y,-1.4); vW=p; vQ=vec4(position.x*L_TAU*B.x,age,e,C.w*smoothstep(life,life*0.62,tau)); vR=vec2(v,y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: PANO_HEAD + PANO_GLSL + /* glsl */ `uniform sampler2D tWater; uniform vec3 uMoonE; varying vec3 vW; varying vec4 vQ; varying vec2 vR; void main(){ float am=vQ.w; if(am<=0.003) discard; float S=vQ.x, t=vQ.z*2.2; vec4 a=texture(tWater,vec2(S/26.0,t*0.21+vQ.y*0.05)), b=texture(tWater,vec2(S/8.5,t*0.60+vQ.y*0.12)), c=texture(tWater,vec2(S/5.0,t*0.9-vQ.y*0.30)); float n=a.r*0.34+a.a*0.30+b.r*0.36; float thin=clamp(vQ.y/2.6,0.0,1.0); float th=mix(0.36,0.80,pow(thin,0.70))+(1.0-am)*0.3; float al=smoothstep(th,th+0.13,n)*mix(0.74,0.42,thin)+max(b.g,c.g)*smoothstep(0.25,0.9,thin)*0.7*smoothstep(0.35,0.6,n); al*=smoothstep(-1.2,0.6,vR.y)*smoothstep(1.0,0.90,vR.x+0.12*(b.a-0.5))*min(am*1.4,1.0); al=clamp(al,0.0,1.0); if(al<0.004) discard;
  vec3 V=normalize(uCam-vW); float mu=max(dot(-V,uMoonD.xyz),0.0); float rimw=1.0-smoothstep(th+0.03,th+0.24,n), dr=max(b.g,c.g)*smoothstep(0.25,0.9,thin); vec3 L=1.35*uMoonE*(0.060+0.17*pow(mu,6.0)+(0.62*pow(mu,14.0)+0.14*pow(mu,60.0))*(0.06+0.94*max(rimw*0.70,dr)))*vec3(0.90,0.97,1.07)+skyEnv(vec3(0.0,1.0,0.0),5.0).rgb*1.5; gl_FragColor=vec4(L*al*(0.55+0.65*b.a),al*0.80); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.name = 'crowns';
  }
  /** radius of the body, speed up, speed out, seconds of emission, lean, amount */
  burst(x: number, y: number, z: number, r: number, up: number, out: number, em: number, lx = 0, lz = 0, amount = 1, late = 0) { const i = this.i++ % NC, t = this.ctx.U.uTime.value - late; this.a[i].set(x, y, z, t); this.b[i].set(r, up, out, em); this.c[i].set(lx, lz, (this.i * 0.618) % 1, amount); }
  ring(x: number, z: number, h: number, late = 0) { this.rings[this.r++ % 4].set(x, z, this.ctx.U.uTime.value - late, h); }
}
