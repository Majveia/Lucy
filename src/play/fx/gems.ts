import * as THREE from 'three';
import type { Ctx, RealmId } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { ENV_GLSL, envUniforms, STRING_GLSL, T_GLSL } from './glsl';
import { STRAND_GLSL } from './strand';

type Plane = [number, number, number, number];
const N = (x: number, y: number, z: number, d: number): Plane => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l, d]; };
/** A cutter's wheel: every plane is one facet, what remains is the stone. */
function cut(planes: Plane[]) {
  const pos: number[] = [], nrm: number[] = [], edge: number[] = [], kept: Plane[] = [];
  for (let i = 0; i < planes.length; i++) {
    const [x, y, z, d] = planes[i], n = new THREE.Vector3(x, y, z), u = new THREE.Vector3(Math.abs(y) < 0.9 ? 0 : 1, Math.abs(y) < 0.9 ? 1 : 0, 0).cross(n).normalize(), v = n.clone().cross(u); const o = n.clone().multiplyScalar(d);
    let poly = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => o.clone().addScaledVector(u, a).addScaledVector(v, b));
    for (let j = 0; j < planes.length && poly.length; j++) { if (j === i) continue; const q = planes[j], D = (p: THREE.Vector3) => p.x * q[0] + p.y * q[1] + p.z * q[2] - q[3]; const out: THREE.Vector3[] = []; for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], da = D(a), db = D(b); if (da <= 1e-7) out.push(a); if ((da < -1e-7 && db > 1e-7) || (da > 1e-7 && db < -1e-7)) out.push(a.clone().lerp(b, da / (da - db))); } poly = out; }
    if (poly.length < 3) continue; kept.push(planes[i]); const c = poly.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(poly.length);
    for (let k = 0; k < poly.length; k++) { const a = poly[k], b = poly[(k + 1) % poly.length], ab = b.clone().sub(a), l = ab.length(); if (l < 1e-6) continue; const h = c.clone().sub(a).cross(ab).length() / l; for (const [p, e] of [[c, h], [a, 0], [b, 0]] as [THREE.Vector3, number][]) { pos.push(p.x, p.y, p.z); nrm.push(x, y, z); edge.push(e, 0); } }
  }
  return { pos, nrm, edge, planes: kept };
}
const ring = (n: number, tilt: number, d: number, off = 0): Plane[] => Array.from({ length: n }, (_, i) => { const a = ((i + off) / n) * Math.PI * 2; return N(Math.cos(a), Math.sin(a), tilt, d); });

export type GemKind = 'star' | 'shard' | 'relic' | 'drop' | 'seed' | 'flake';
export const KIND: Record<RealmId, GemKind> = { deep: 'star', night: 'star', nave: 'relic', sea: 'drop', garden: 'drop', dunes: 'flake', eye: 'star', between: 'star', test: 'star' };

/** The stones, long axis (z) along the thread. One size: about 0.6 m tip to tip. */
export function gemGeometry(kind: GemKind) {
  let P: Plane[]; const wing: { pos: number[]; nrm: number[]; edge: number[] } = { pos: [], nrm: [], edge: [] };
  if (kind === 'shard') { const o = [0.13, 0.19, 0.12, 0.21, 0.15, 0.17].map((r, i) => { const a = (i + 0.27 * Math.sin(i * 5.1)) / 6 * Math.PI * 2; return N(0.10 * Math.sin(i * 3.3), Math.sin(a), Math.cos(a) * 0.62, r); }); P = [N(1, 0.05, 0.02, 0.052), N(-1, 0.03, -0.05, 0.050), ...o, ...o.map((p, i) => N(i & 1 ? 0.95 : -0.95, p[1], p[2], p[3] * 0.72 + 0.012)), N(0.7, 0.5, -0.6, 0.145)]; }
  else if (kind === 'relic') /* a crystal from a chandelier: short crown, long point */ P = [...ring(6, 0, 0.122), ...ring(6, 1.05, 0.176, 0.5), N(0, 0, 1, 0.215), ...ring(6, -0.34, 0.150), ...ring(6, -0.30, 0.158, 0.5)];
  else if (kind === 'drop') P = [...ring(7, 0.42, 0.137), ...ring(7, 0.42, 0.140, 0.5), ...ring(7, 1.75, 0.176, 0.5), N(0, 0, 1, 0.200), ...ring(7, -0.30, 0.144, 0.5).slice(0, 7), N(0.05, 0.02, -1, 0.42)];
  else if (kind === 'seed') { P = [...ring(6, 0.55, 0.120), ...ring(6, -0.62, 0.122, 0.5), ...ring(6, 0, 0.128), N(0, 0, 1, 0.20)];
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const q = (k: number, w: number) => { const t = k / 9, x = 0.07 + t * 0.62, W = 0.02 + 0.17 * Math.sin(Math.PI * Math.min(1, 0.10 + t * 0.92)) * (1 - 0.25 * t); return [s * x, 0.10 * t * t + 0.02 * Math.sin(t * 9), -0.05 - 0.24 * t * t + (w ? W : -W * 0.42), t, w]; }; const a = q(i, 0), b = q(i + 1, 0), c = q(i + 1, 1), d = q(i, 1); for (const p of [a, b, c, a, c, d]) { wing.pos.push(p[0], p[1], p[2]); wing.nrm.push(0, 1, 0); wing.edge.push(p[4], 1 + p[3]); } } }
  else if (kind === 'flake') { /* a coin of amber: a wide table on both sides, two rows of facets round the rim */ const rim = (n: number, x: number, d: number, off: number) => Array.from({ length: n }, (_, k) => { const a = ((k + off) / n) * Math.PI * 2; return N(x, Math.sin(a), Math.cos(a), d); }); P = [N(1, 0, 0, 0.074), N(-1, 0, 0, 0.074), ...rim(8, 1.15, 0.172, 0), ...rim(8, -1.15, 0.172, 0), ...rim(8, 0, 0.205, 0.5)]; }
  else P = [...ring(8, 0.44, 0.150), ...ring(8, -0.44, 0.150), ...ring(8, 0, 0.150, 0.5).filter((_, i) => i % 2 === 0)];
  const c = cut(P); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...c.pos, ...wing.pos], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([...c.nrm, ...wing.nrm], 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute([...c.edge, ...wing.edge], 2)); return { geometry: g, planes: c.planes };
}

export function gemMaterial(ctx: Ctx, kind: GemKind, planes: Plane[], uniforms: Record<string, { value: any }>, scene: () => THREE.Scene | null) {
  const lv = ctx.quality.level;
  return gbufferMaterial(ctx.U, { name: 'gem', side: kind === 'seed' ? THREE.DoubleSide : THREE.FrontSide, uniforms: { ...uniforms, ...envUniforms(scene), uP: { value: planes.map(p => new THREE.Vector4(...p)) } }, defines: { NP: planes.length, BOUNCES: lv >= 3 ? 5 : lv >= 1 ? 4 : 3, WAVES: lv >= 2 ? 3 : 1, [`G_${kind.toUpperCase()}`]: '' },
    vertex: /* glsl */ `${T_GLSL}${STRING_GLSL}${STRAND_GLSL}
      attribute vec3 iPos; attribute vec4 iCol,iTan,iDat; attribute vec2 aE;
      varying vec3 vL,vV,vN,vC,vX,vY,vZ,vW,vPr; varying vec2 vEd; varying vec4 vS;
      void main(){ vec4 st=t_state(iDat.z); float age=uTime-st.x; gl_Position=vec4(2.0,2.0,2.0,1.0); vL=vV=vN=vC=vX=vY=vZ=vW=vPr=vec3(0.0); vEd=vec2(1.0,0.0); vS=vec4(0.0);
        if(st.x<=-50.0||(st.x>=0.0&&age>0.70)) return; float d0=distance(uCam,iPos), px=t_ppm(d0); if(st.x<0.0&&0.75*iCol.w*px<2.0) return;
        float glow, size=1.22*iCol.w; vec3 p,T=iTan.xyz,q; if(st.x>=0.0){ vec3 rel=t_from(iDat.z); p=t_orbit(rel,age,st.y); q=t_orbit(rel,max(age-uDt,0.0),st.y)-uPlayerVel*uDt; glow=1.3*exp(-age*9.0)+0.2; vec3 m=p-q+uPlayerVel*uDt*-0.8; T=normalize(mix(T,m/max(length(m),1e-4),smoothstep(0.05,0.3,age))+1e-4); size=mix(size,0.24,smoothstep(0.04,0.46,age)); }
        else { p=t_stone(iPos,iTan,iDat,iCol.w,T,glow); q=p; }
        float g=t_guide(iDat.x,iDat.y); float near=st.x>=0.0?1.0:s_awake(p,iDat.x,iDat.y); vec3 X=normalize(cross(abs(T.y)>0.95?vec3(1.0,0.0,0.0):vec3(0.0,1.0,0.0),T)), Y=cross(T,X); float a=uTime*(0.35+0.25*iDat.w)+iDat.w*39.0+age*step(0.0,st.x)*9.0; vec3 A=X*cos(a)+Y*sin(a), B=cross(T,A);
        #ifdef G_SEED
          A=normalize(X+Y*0.35*sin(uTime*1.7+iDat.w*30.0)); B=cross(T,A);
        #endif
        #ifdef G_FLAKE
          { float w=uTime*(1.1+iDat.w)+iDat.w*50.0; vec3 a1=normalize(A+T*0.55*sin(w*0.83)); T=normalize(T-a1*dot(T,a1)); A=a1; B=cross(T,A); }
        #endif
        vec3 lp=position;
        #ifdef G_SEED
          if(aE.y>0.5){ float t=aE.y-1.0; lp.y+=t*t*0.20*sin(uTime*(5.0+2.0*iDat.w)+iDat.w*20.0-t*1.6); }
        #endif
        vec3 w=p+(A*lp.x+B*lp.y+T*lp.z)*size; vec3 e=w-uCam; vW=w; vPr=q+(w-p); vL=lp; vV=vec3(dot(e,A),dot(e,B),dot(e,T)); vN=normal; vX=A; vY=B; vZ=T; vC=iCol.rgb; vEd=aE; vS=vec4(glow+g*1.4,iDat.w,1.0/max(px,1e-3),near); gl_Position=uViewProjJ*vec4(w,1.0); }`,
    fragment: /* glsl */ `${T_GLSL}${ENV_GLSL}
      uniform vec4 uP[NP]; varying vec3 vL,vV,vN,vC,vX,vY,vZ,vW,vPr; varying vec2 vEd; varying vec4 vS;
      vec3 wd(vec3 d){ return vX*d.x+vY*d.y+vZ*d.z; }
      vec3 light(vec3 l){ vec3 d=normalize(wd(l)); vec3 c=t_env(d,0.06); c+=uSunCol*0.32*pow(max(dot(d,uSunDir),0.0),900.0)*24.0; return c+t_lamps(d)*(0.16+0.42*vS.w+0.9*vS.x); }
      void main(){ vec3 V=normalize(vV), n=normalize(vN); vec3 C=vC, col; float edge=smoothstep(0.004+vS.z*0.9,0.0,vEd.x); const vec3 Au=vec3(1.0,0.62,0.24); /* asleep there is only an ember in it */ vec3 lamp=C*(0.9+5.8*vS.w+4.5*min(vS.x,1.6));
        #ifdef G_RELIC
          lamp+=C*2.4; /* a relic keeps its own light */
        #endif
        #ifdef G_DROP
          lamp*=0.30; /* clear water: it needs little */
        #endif
        #ifdef G_SEED
        if(vEd.y>0.5){ float t=vEd.y-1.0, y=vEd.x; if(dot(V,n)>0.0) n=-n; float a=y*9.0+t*t*7.0, v=abs(fract(a)-0.5)/max(fwidth(a),1e-3); float vein=exp(-v*v*0.8)*0.8+exp(-l_sq(y/max(fwidth(y),1e-3)*0.7))*1.6; float back=pow(max(dot(wd(V),uSunDir),0.0),3.0); vec3 mem=mix(C,vec3(1.0,0.86,0.55),0.5); col=mem*(t_env(wd(n),0.7)*0.30+uSunCol*(0.05+0.30*back)+0.05+0.20*vS.x)+mem*vein*(0.35+0.5*vS.x)*(1.0-0.5*t)+t_lamps(reflect(wd(V),wd(n)))*0.10; if(t>0.97-0.06*sin(y*21.0)) discard; lucyOut(col,0.0,wd(n),vec3(0.0),1.0,0.0); return; }
        #endif
        float c=clamp(-dot(V,n),0.0,1.0); float F=0.17+0.83*pow(1.0-c,5.0); col=F*light(reflect(V,n))*mix(Au*1.25,vec3(1.0),0.25+0.5*F);
        #if defined(G_RELIC)
          if(vL.z>0.135){ /* the gold cap it hangs from */ float gr=smoothstep(0.35,0.5,abs(fract(vL.z*38.0)-0.5)); col=Au*light(reflect(V,n))*(0.85-0.35*gr)+Au*edge*0.5; lucyOut(col,0.0,wd(n),vec3(0.0),1.0,0.0); return; }
          vec3 ab=(vec3(1.0)-mix(C/max(l_max3(C),1e-3),Au,0.35))*4.2+0.2;
        #elif defined(G_SHARD)
          vec3 ab=(vec3(1.0)-mix(C/max(l_max3(C),1e-3),Au,0.25))*6.0+0.3;
        #elif defined(G_DROP)
          vec3 ab=(vec3(1.0)-Au)*1.7+0.12;
        #else
          vec3 ab=(vec3(1.0)-Au)*2.0+0.1;
        #endif
        float rf=max(0.0075,vS.z*0.55); vec3 sum=vec3(0.0);
        for(int w=0;w<WAVES;w++){ vec3 m=WAVES==1?vec3(1.0):vec3(w==0,w==1,w==2); float ior=WAVES==1?2.1:2.0+0.11*float(w); vec3 p=vL, d=refract(V,n,1.0/ior), A=vec3(1.0); float T=1.0;
          for(int b=0;b<BOUNCES;b++){ float t=9.0; vec3 k=vec3(0.0,0.0,1.0); for(int i=0;i<NP;i++){ float q=dot(d,uP[i].xyz); if(q>1e-4){ float x=(uP[i].w-dot(p,uP[i].xyz))/q; if(x<t){ t=x; k=uP[i].xyz; } } } t=max(t,0.0);
            float dl=dot(d.xy,d.xy)+1e-5, s=clamp(-dot(p.xy,d.xy)/dl,0.0,t); float fd=length(p.xy+d.xy*s); A*=exp(-ab*t); float fz=smoothstep(0.36,0.05,abs(p.z+d.z*s)); sum+=m*T*A*lamp*(exp(-l_sq(fd/rf))+0.055*exp(-fd*16.0))*fz;
            p+=d*t; vec3 o=refract(d,-k,ior); float R=1.0; if(dot(o,o)>0.01){ float oc=clamp(dot(o,k),0.0,1.0); R=0.17+0.83*pow(1.0-oc,5.0); sum+=m*T*A*(1.0-R)*light(o); } T*=R; if(T<0.03) break; d=reflect(d,k); }
          sum+=m*T*A*C*0.16; }
        col+=(1.0-F)*sum; col+=Au*edge*(0.16+0.42*vS.w+0.8*vS.x+0.5*F); lucyOut(col,0.0,wd(n),vec3(0.0),1.0,0.0);
        vec4 pa=uPrevViewProj*vec4(vW,1.0), pb=uPrevViewProj*vec4(vPr,1.0); gNrmVel.zw=clamp((pb.xy/pb.w-pa.xy/pa.w)*0.5,-1.0,1.0); }` });
}
