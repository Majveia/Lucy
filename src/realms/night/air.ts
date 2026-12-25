import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { clamp, smooth } from '../../core/math';
import { NIGHT_GLSL, type NightUniforms } from './sky';

/**
 * Light in thin mist behind a real hand. The light is far, so what a grain of mist before the hand sees of it is read
 * off the picture itself: on the way from the light to this pixel, how much of the line is free? That is the share of
 * the air in front of the hand that is lit. A finger as long as r therefore leaves a shadow that is r/rho deep: it dies
 * out by itself, and hair, nails and the gaps between the fingers are all in it. `tHand` is the linear depth.
 */
export const SHAFTS = (n: number) => /* glsl */ `uniform sampler2D tHand;
vec3 nShafts(vec3 rd, float D){ vec4 h=uViewProj*vec4(uCam+uWan.xyz*200.0,1.0); if(h.w<=0.0) return vec3(0.0); float as=uRes.x/uRes.y, tn=2.0*uCamNF.z; vec2 L=h.xy/h.w*0.5+0.5, uv=gl_FragCoord.xy/uRes, e=(uv-L)*vec2(as,1.0)*tn; float rho=length(e); vec2 dr=e/max(rho,1e-5); vec4 bn=l_blue(gl_FragCoord.xy,uFrame); float S=0.0;
  for(int i=0;i<${n};i++){ float u=(float(i)+bn.x)/${n}.0; vec2 pe=(fract(bn.yz+float(i)*vec2(0.7548777,0.5698403))-0.5)*2.0*uShaft.y*(1.0-u*0.85); vec2 q=mix(L,uv,u)+pe/(vec2(as,1.0)*tn); S+=smoothstep(uShaft.z*0.7,uShaft.z,textureLod(tHand,q,0.0).r); } S/=${n}.0;
  float t=uNight.x; /* the mist is not even: thick and thin places drift through the light, and each of them is a shaft of its own */ float st=l_vnoise(vec3(dr*3.1,t*0.09+rho*1.6))*0.46+l_vnoise(vec3(dr*7.7+3.0,t*0.15-rho*2.6))*0.36+l_vnoise(vec3(dr*17.0+9.0,t*0.22+rho*4.0))*0.18; st=0.42+1.16*smoothstep(0.20,0.82,st); float mi=l_n2(e*vec2(1.6,2.7)+vec2(t*0.010,-t*0.006),0.0).x*0.6+l_n2(e*vec2(4.1,6.0)+vec2(-t*0.016,0.31),0.0).x*0.4; mi=0.62+0.80*smoothstep(0.25,0.80,mi);
  float back=smoothstep(uShaft.z*0.7,uShaft.z,D); float front=S*mix(1.0,st,smoothstep(0.015,0.10,rho)); /* between the lens and her hand there is an arm's length of air, behind it a lake full */ return nHaze(rho)*uShaft.x*mi*(front*mix(0.30,1.0,back)+back*0.55*mix(1.0,st,0.35)); }
`;

const SLOTS = 3;
/** Breath in cold air: a small cloud that leaves her lips, slows, opens, thins, and is gone. It shows only where light comes through it. */
export function makeBreath(ctx: Ctx, sky: NightUniforms) {
  const A = Array.from({ length: SLOTS }, () => new THREE.Vector4()), B = Array.from({ length: SLOTS }, () => new THREE.Vector4()), C = Array.from({ length: SLOTS }, () => new THREE.Vector4());
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iK', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: SLOTS }, (_, i) => i)), 1)); g.instanceCount = SLOTS;
  const m = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'breath', blend: 'premul', uniforms: { ...sky, uPuA: { value: A }, uPuB: { value: B }, uPuC: { value: C } } as any, defines: { N_LAYERS: 1 }, vertex: /* glsl */ `uniform vec4 uPuA[${SLOTS}],uPuB[${SLOTS}],uPuC[${SLOTS}]; attribute float iK; varying vec3 vP; varying vec4 vA,vB,vC; void main(){ int k=int(iK+0.5); vA=uPuA[k]; vB=uPuB[k]; vC=uPuC[k]; vec3 f=normalize(uCam-vA.xyz), x=normalize(cross(vec3(0.0,1.0,0.0),f)), y=cross(f,x); float R=vC.x<0.001?0.0:(vA.w+vB.w)*1.15; vP=vA.xyz+(x*position.x+y*position.y)*R; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`, fragment: NIGHT_GLSL + /* glsl */ `varying vec3 vP; varying vec4 vA,vB,vC;
    /* A: centre, length; B: direction, width; C: strength, age 0..1, seed */
    void main(){ vec3 rd=normalize(vP-uCam); float R=vA.w+vB.w, tc=dot(vA.xyz-uCam,rd), ds=2.2*R/13.0, sum=0.0; float j=l_blue(gl_FragCoord.xy,uFrame).x; vec3 lit=vec3(0.0); for(int i=0;i<13;i++){ vec3 p=uCam+rd*(tc-1.1*R+ds*(float(i)+j)), q=p-vA.xyz; float al=dot(q,vB.xyz); vec3 si=q-vB.xyz*al; al/=vA.w; float wd=vB.w*mix(0.42,1.15,smoothstep(-1.0,0.7,al)); float r=sqrt(al*al+dot(si,si)/(wd*wd)); if(r>1.25) continue; vec3 cu=l_n3(p*2.3+vec3(vC.z,-uNight.x*0.021,1.7)).xyz-0.5; vec3 o=(p-vB.xyz*dot(p,vB.xyz)*0.45)*5.2+cu*0.55+vec3(vC.z,vC.z*1.7-uNight.x*0.045,uNight.x*0.05); vec4 a=l_n3(o), b=l_n3(o*2.9+a.xyz*0.5); float n=abs(a.x*2.0-1.0)*0.55+b.x*0.35+b.y*0.20; float er=0.42+0.34*vC.y; float dn=smoothstep(er,er+0.55,(1.0-smoothstep(0.0,1.10,r))*0.95+(0.62-n)*0.95); dn*=dn*(3.0-2.0*dn); sum+=dn; vec3 l=uGem.xyz-p; float d2=dot(l,l); float cs=dot(l,rd)/sqrt(d2+1e-7); lit+=dn*vec3(1.0,0.84,0.64)*2.6*uGem.w/(d2+0.006)*(0.30+0.70*pow(max(0.5+0.5*cs,0.0),3.0)); }
      sum*=ds; lit*=ds; float rich; /* what stands behind it comes through it, scattered forward */ vec3 S=nGlow(normalize(vec3(rd.x,max(rd.y,0.0)+0.10,rd.z)),0.6,rich)*1.10+nGlow(normalize(vec3(0.394,0.438,-0.808)),0.6,rich)*0.35+nAmb(vec3(0.0,0.6,-0.8))*0.9; { float wa=acos(clamp(dot(rd,uWan.xyz),-1.0,1.0)); S+=vec3(1.0,0.86,0.64)*uWan.w*(0.030*exp(-wa*8.0)+0.0022)*uNight.y; } if(uShaft.x>0.001) S+=nHaze(acos(clamp(dot(rd,uWan.xyz),-1.0,1.0)))*uShaft.x*1.2; float od=sum*vC.x*(0.060/max(vB.w+0.02,0.02)); float al=1.0-exp(-od*2.2); gl_FragColor=vec4((S*al*0.95+lit*vC.x*1.8)*uFill,al*0.40); }` }));
  m.frustumCulled = false; m.name = 'breath'; m.renderOrder = 4; const p = new THREE.Vector3();
  const set = (at: (age: number, o: THREE.Vector3) => void, puffs: [number, number][], clock: number, dir: THREE.Vector3) => { let any = false; for (let i = 0; i < SLOTS; i++) { const q = puffs[puffs.length - 1 - i], a = q ? clock - q[0] : -1; if (!q || a <= 0 || a > 3.1) { C[i].set(0, 0, 0, 0); A[i].w = 0; B[i].w = 0; continue; } any = true; const len = 0.022 + 0.092 * (1 - Math.exp(-a * 1.35)), w = 0.012 + 0.036 * (1 - Math.exp(-a * 0.85)) + 0.007 * a; at(a, p); /* it leaves the way it was blown, then the air has it */ p.addScaledVector(dir, len * (0.62 + 0.40 * smooth(0.7, 2.0, a)) + 0.012 * a).add(_w.set(0.012 * a, 0.006 * a * a, 0.004 * a)); A[i].set(p.x, p.y, p.z, len); B[i].set(dir.x, dir.y, dir.z, w); C[i].set(q[1] * smooth(0, 0.3, a) * (1 - smooth(0.9, 3.1, a)), clamp(a / 4.2), (q[0] * 7.31) % 17, 0); } m.visible = any; };
  return { mesh: m, set };
}
const _w = new THREE.Vector3();
