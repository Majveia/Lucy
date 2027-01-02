import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { rng } from '../../core/math';
import { TREE_Y } from './treeform';
import { GARDEN, Shared } from './shared';

/** Hanging roots. They leave the wood in threes and fives from one knot, as thick as a hut, and end in the air no thicker than an arm;
 *  a few have reached the ground and carry their limb like pillars. Moss sits on their knots, sprays of leaves grow out of it. */
export function hangingRoots(ctx: Ctx, G: Shared, vi: Float32Array, n: number, Tmax: number): { mesh: THREE.Mesh; geo: THREE.InstancedBufferGeometry; near: number; far: number } {
  const P: number[] = [], K: number[] = [], I: number[] = []; const SEG = 26, SIDE = 5, rn = rng(9);
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < SIDE; k++) { const a = (k / SIDE) * Math.PI * 2; P.push(Math.cos(a), Math.pow(i / SEG, 1.15), Math.sin(a)); K.push(0, 0, 0, 0); }
  for (let i = 0; i < SEG; i++) for (let k = 0; k < SIDE; k++) { const a = i * SIDE + k, b = i * SIDE + ((k + 1) % SIDE); I.push(a, a + SIDE, b, b, a + SIDE, b + SIDE); }
  const LEAF0 = P.length / 3, NL = 84; for (let i = 0; i < NL; i++) { const b = P.length / 3, u = rn(), tip = i % 6 === 0 ? 1 : 0, an = rn() * 6.283, sz = 0.7 + 0.8 * rn(); [[0, 0], [-0.36, 0.5], [0.36, 0.5], [0, 1]].forEach(q => { P.push(u, tip, rn() * 0 + (i * 0.618) % 1); K.push(1, q[0] * sz, q[1] * sz, an); }); I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  for (let q = 0; q < 7; q++) { const an = q * 0.8976 + rn() * 0.5, b = P.length / 3, out = 0.7 + 0.7 * rn(); for (let i = 0; i <= 4; i++) for (const s of [-1, 1]) { P.push(Math.cos(an), i / 4, Math.sin(an)); K.push(2, s, out, an); } for (let i = 0; i < 4; i++) { const a = b + i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
  const near = I.length; for (let i = 0; i < SEG; i += 2) for (let k = 0; k < SIDE; k++) { const a = i * SIDE + k, b = i * SIDE + ((k + 1) % SIDE), c = 2 * SIDE; I.push(a, a + c, b, b, a + c, b + c); } for (let i = 0; i < NL; i += 2) { const b = LEAF0 + i * 4; I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(K), 4)); g.setIndex(I);
  const a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const o = i * 6, r = vi[o + 4], stands = r >= 1.0; a.set([vi[o], vi[o + 1] + TREE_Y, vi[o + 2], vi[o + 3]], i * 4); b.set([r * 2.3, vi[o + 5] / Tmax, stands ? 1 : 0, (i * 0.7548777) % 1], i * 4); }
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n;
  const m = gbufferMaterial(ctx.U, { name: 'garden.vine', side: THREE.DoubleSide, uniforms: { ...G.u }, vertex: GARDEN + /* glsl */ `attribute vec4 iA,iB,aK; varying vec3 vW,vN; varying vec4 vL; varying float vM;
    float v_k(){ return max(2.0,floor(iA.w/15.0)); }
    float v_knot(float t){ float u=fract(t*v_k()+iB.w); return exp(-l_sq((u-0.5)/0.085)); }
    float v_r(float t){ float kn=v_knot(t)*(1.0-0.65*t); float h=mix(1.0,0.15,pow(t,0.62))+1.1*exp(-t*iA.w/3.2)+0.42*kn; float s=0.58+0.34*l_sq(1.0-t)+0.9*exp(-t*iA.w/3.4)+1.05*exp(-(1.0-t)*iA.w/3.6)+0.22*kn; return iB.x*mix(h,s,iB.z); }
    vec3 v_c(float t){ vec3 w=g_wind(iA.xz); float a=iA.w*(0.016+0.026*w.z)*(1.0-iB.z); vec2 s=w.xy*a*0.6+vec2(sin(uTime*0.5+iB.w*30.0),cos(uTime*0.42+iB.w*17.0))*a*0.3*(1.0-uHush); vec2 b=(textureLod(tNoise2,vec2(t*iA.w*0.0062,iB.w*7.0),0.0).rg-0.5)*min(iA.w*0.16,15.0)*smoothstep(0.0,0.35,t)*mix(1.0,1.0-t,iB.z); return iA.xyz+vec3(s.x*t*t+b.x,-iA.w*t,s.y*t*t+b.y); }
    void main(){ float dv=distance(iA.xyz-vec3(0.0,iA.w*0.5,0.0),uCam), t=position.y; vec3 p; vM=0.0; float lf=0.0;
      if(aK.x<0.5){ vec3 c=v_c(t); float tw=t*iA.w*0.05+iB.w*6.0, cw=cos(tw), sw=sin(tw); vec2 q=mat2(cw,-sw,sw,cw)*position.xz; p=c+vec3(q.x,0.0,q.y)*max(v_r(t),dv*0.00055); vN=vec3(q.x,0.12,q.y); vM=v_knot(t); }
      else if(aK.x<1.5){ float k=v_k(), n=floor(position.x*k); t=clamp((n+0.5-iB.w+0.16*(position.z-0.5))/k,0.02,0.97); if(position.y>0.5&&iB.z<0.5) t=0.985-0.05*position.z; vec3 c=v_c(t); vec3 o=vec3(cos(aK.w),0.0,sin(aK.w)), s=vec3(-o.z,0.0,o.x); float z=clamp(iB.x*1.15,0.8,3.0)*(1.0-0.35*t)*(dv>520.0?1.45:1.0); p=c+o*v_r(t)*0.7+(s*aK.y+(o*0.62+vec3(0.0,mix(0.30,-1.0,smoothstep(0.1,0.9,position.z)),0.0))*aK.z)*z; vN=normalize(o+vec3(0.0,0.5,0.0)); lf=1.0; }
      else { if(iB.z<0.5||dv>520.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } float fh=min(9.0,iA.w*0.06), tt=1.0-fh/iA.w; vec3 c=v_c(tt), od=vec3(position.x,0.0,position.z), e=c+od*fh*0.9*aK.z*pow(t,1.4); e.y=mix(c.y,g_hn(e.xz).x-0.3,1.0-pow(1.0-t,1.5)); vec3 td=normalize(od*0.7*t+vec3(0.0,-1.0+0.55*t,0.0)), sd=normalize(cross(td,normalize(uCam-e))+vec3(1e-4,0.0,0.0)); p=e+sd*aK.y*max(iB.x*0.34*(1.0-0.6*t)+0.03,dv*0.0005); vN=normalize(cross(sd,td)+sd*aK.y*0.9); }
      vW=p; vL=vec4(lf,g_crown(p,14.0),l_hash12(iA.xz+t*3.0+aK.w),smoothstep(0.0,0.1,uGoldF.z*1.1-iB.y*0.7)*step(0.001,uGoldF.z)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`, fragment: GARDEN + /* glsl */ `varying vec3 vW,vN; varying vec4 vL; varying float vM;
    void main(){ if(g_between(vW)>l_ign(gl_FragCoord.xy)) discard; g_key(vW); vec3 V=normalize(uCam-vW),N=normalize(vN); if(vL.x>0.5&&dot(N,V)<0.0) N=-N; float lf=step(0.5,vL.x); vec4 z=texture(tNoise2,vec2(atan(N.x,N.z)*0.35,vW.y*0.021)), y=texture(tNoise2,vec2(atan(N.x,N.z)*1.1,vW.y*0.09)); float mo=smoothstep(0.30,0.62,vM*0.75+z.g*0.45+0.18*N.y); vec3 bk=mix(vec3(0.020,0.014,0.010),vec3(0.085,0.062,0.042),y.r), ms=mix(vec3(0.010,0.032,0.010),vec3(0.060,0.090,0.018),y.b); vec3 a=mix(mix(bk,ms,mo),mix(vec3(0.020,0.060,0.022),vec3(0.07,0.10,0.02),vL.z),lf);
      float c=max(dot(-V,kL),0.0), nv=max(dot(N,V),0.0), rim=pow(1.0-nv,3.0)*smoothstep(0.2,1.0,c); vec3 amb=g_amb(N)*a*(0.42+0.25*y.g); vec3 col=amb+kC*vL.y*(a/L_PI*max(dot(N,kL),0.0)+vec3(1.0,0.66,0.26)*(1.0-lf)*rim*(0.10+0.22*mo)+lf*vec3(0.55,0.52,0.09)*(0.03+0.50*pow(c,7.0)));
      col+=vec3(1.0,0.55,0.16)*vL.w*uKey.y*(lf*0.10*pow(vL.z,6.0)+(1.0-lf)*0.010*rim+0.020*mo*pow(y.r,3.0)); lucyOut(col,l_luma(amb)/max(l_luma(col),1e-4),N,a,0.85,0.0); }` });
  const v = new THREE.Mesh(g, m); v.frustumCulled = false; v.name = 'vines'; return { mesh: v, geo: g, near, far: I.length - near };
}
