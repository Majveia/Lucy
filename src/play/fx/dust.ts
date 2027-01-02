import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { ENV_GLSL, envUniforms, STRING_GLSL, T_GLSL } from './glsl';
import { STRAND_GLSL, type Hung } from './strand';

/** A string that is no line at all: gold dust streaming low from stone to stone, with clumps and gaps, thick here, nearly nothing there. */
export interface Flow { speed: number; width: number; flat: number; grain: number; step: number; tone: [number, number, number] }
export const FLOW: Record<string, Flow> = { dunes: { speed: 9, width: 0.85, flat: 0.30, grain: 0.0075, step: 2.5, tone: [1, 0.62, 0.24] }, deep: { speed: 26, width: 5.5, flat: 0.55, grain: 0.060, step: 9, tone: [1, 0.72, 0.42] } };
const MAXP = 8;

export function dustStream(ctx: Ctx, f: Flow, hung: { H: Hung; n: number; base: number; closed: boolean }[], ys: ((v: THREE.Vector3) => void) | null, uniforms: Record<string, { value: any }>, scene: () => THREE.Scene | null) {
  const dn = ctx.quality.density, list = hung.slice(0, MAXP), px: number[] = [], pa: THREE.Vector4[] = [], pb: THREE.Vector4[] = [], v = new THREE.Vector3(); let total = 0;
  for (const { H, n, base, closed } of list) { const M = Math.max(2, Math.ceil(H.len / f.step) + 1), ds = H.len / (M - 1); pa.push(new THREE.Vector4(px.length / 4, M, ds, H.len)); pb.push(new THREE.Vector4(base, n, H.span, closed ? 1 : 0)); for (let i = 0; i < M; i++) { H.at(i * ds, v); ys?.(v); px.push(v.x, v.y, v.z, 0); } total += H.len; }
  while (pa.length < MAXP) { pa.push(new THREE.Vector4(0, 2, 1, 1)); pb.push(new THREE.Vector4(0, 1, 1, 0)); }
  const W = 512, rows = Math.max(1, Math.ceil(px.length / 4 / W)), data = new Float32Array(W * rows * 4); data.set(px); const tex = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const U = { ...uniforms, ...envUniforms(scene), tCv: { value: tex }, uPa: { value: pa }, uPb: { value: pb }, uStrm: { value: new THREE.Vector4(f.speed, f.width, f.flat, f.grain) }, uTone: { value: new THREE.Vector3(...f.tone) } };
  const LIB = /* glsl */ `${T_GLSL}${STRING_GLSL}${ENV_GLSL}${STRAND_GLSL}
    uniform highp sampler2D tCv; uniform vec4 uPa[${MAXP}],uPb[${MAXP}],uStrm,uSpot; uniform vec3 uTone;
    vec3 d_px(float i){ int k=int(i+0.5); return texelFetch(tCv,ivec2(k&511,k>>9),0).xyz; }
    vec3 d_at(int k, float s){ vec4 P=uPa[k]; float x=clamp(s/P.z,0.0,P.y-1.001), i=floor(x); return mix(d_px(P.x+i),d_px(P.x+i+1.0),x-i); }
    /* when the piece of string at s was ridden through, and how far the chain had come */
    vec2 d_taken(int k, float s){ vec4 B=uPb[k]; float x=B.w>0.5?s/B.z:s/B.z-0.5, i=floor(x), ia=B.w>0.5?mod(i,B.y):clamp(i,0.0,B.y-1.0), ib=B.w>0.5?mod(i+1.0,B.y):clamp(i+1.0,0.0,B.y-1.0); vec4 a=t_state(B.x+ia), b=t_state(B.x+ib); if(a.x==-1.0||b.x==-1.0) return vec2(1e9,0.0); return vec2(min(a.x,b.x)<=-50.0?-100.0:mix(a.x,b.x,x-i),max(a.y,b.y)); }
    /* gold in the air: the sky, the sun through it, its own light */
    vec3 d_lit(vec3 V, float al){ vec3 amb=t_env(vec3(0.0,1.0,0.0),0.9); float fw=max(dot(-V,uSunDir),0.0); return uTone*(amb*0.7+uSunCol*(0.10+0.9*pow(fw,8.0))*mix(0.5,1.0,uReach.y))*(0.45+0.55*al); }
    /* clumps and gaps, wandering slower than the grains */
    float d_clump(float s, float path){ float a=l_n2(vec2(s*0.0052-uTime*uStrm.x*0.0016,path*0.37+0.1),0.0).r, b=l_n2(vec2(s*0.021-uTime*uStrm.x*0.009,path*0.21+0.6),0.0).r; return smoothstep(0.34,0.66,a*0.62+b*0.42); }`;
  // ---- the grains: a dense lot around the rider, a thin one along everything
  const strip = [-1, 1].flatMap(y => [0, y, 0, 1, y, 0]), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(strip, 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const near = Math.round(8500 * dn), far = Math.round(Math.min(7000, total * 3) * dn), A = new Float32Array((near + far) * 4), B = new Float32Array((near + far) * 4); let s = 99; const R = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff), cum = list.map(l => l.H.len);
  for (let i = 0; i < near + far; i++) { let k = -1, u = R(); if (i >= near) { let q = R() * total; for (k = 0; k < cum.length - 1 && q > cum[k]; k++) q -= cum[k]; u = R() * list[k].H.len; } A.set([k, u, R(), R()], i * 4); B.set([R(), R(), R(), R()], i * 4); }
  g.setAttribute('iG', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iR', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = near + far;
  const grains = fxMaterial(ctx.U, { name: 'sparkDust', uniforms: U, vertex: /* glsl */ `${LIB}
    attribute vec4 iG,iR; varying vec3 vC,vD;
    void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec3(0.0); bool by=iG.x<-0.5; float path=by?uSpot.x:iG.x; if(by&&uSpot.z<0.01) return; int k=int(path+0.5); vec4 P=uPa[k]; float v=uStrm.x*(0.55+0.9*iG.z), W=by?uSpot.w:P.w, s, win=1.0;
      if(by){ float s0=uSpot.y-W*0.5; s=s0+mod(iG.y*W+uTime*v-s0,W); if(s<0.0||s>P.w) return; float e=abs(s-uSpot.y)/(W*0.5); win=smoothstep(1.0,0.55,e)*uSpot.z; } else s=mod(iG.y+uTime*v,P.w);
      vec3 c=d_at(k,s); float d0=distance(uCam,c); if(d0>uReach.x) return; vec2 tk=d_taken(k,s); float age=uTime-tk.x; if(tk.x<=-50.0||age>3.5) return; vec3 T=normalize(d_at(k,s+uPa[k].z)-d_at(k,s-uPa[k].z)+1e-4), X=normalize(cross(T,vec3(0.02,1.0,0.01))), Y=cross(X,T);
      float n=l_n2(vec2(s*0.009-uTime*0.02,path*0.41+0.3),0.0).g, clump=d_clump(s,path), wide=uStrm.y*(0.28+1.6*n)*(0.6+0.8*clump), r=sqrt(-2.0*log(max(iR.x,1e-3)))*0.62, th=iR.y*L_TAU+s*(0.35/uStrm.y)*0.25*(iR.z<0.5?-1.0:1.0); vec3 o=(X*cos(th)+Y*sin(th)*uStrm.z)*r*wide; o+=l_curl((c+o)*(0.22/uStrm.y)+vec3(0.0,uTime*0.10,0.0)).xyz*0.30*wide;
      float al=s_awake(c,s,path), g=t_guide(s,path); vec3 p=c+o, me=uPlayer+vec3(0.0,0.9,0.0), to=me-p; float dm=length(to); /* it leans into the rider's wake */ p+=to/max(dm,0.4)*0.55*smoothstep(9.0,2.0,dm); vec3 sd; float since; float song=t_song(p,sd,since); p+=sd*0.5*sin(since*14.0); float hot=0.0; if(age>=0.0){ hot=0.5*exp(-age*2.8); p+=(normalize(o+vec3(0.0,0.6,0.0))*0.8+uPlayerVel*0.06)*(1.0-exp(-age*2.2)); }
      vec3 V=normalize(uCam-p); float d=distance(uCam,p), sz=uStrm.w*(0.45+1.5*iR.w*iR.w*iR.w)*(by?1.0:1.7)*(1.0+d*uStrm.y*0.0009), fl=pow(0.5+0.5*sin(uTime*(2.5+6.0*iR.z)+iR.w*91.0),26.0); vec3 dir=normalize(T*uStrm.x+l_curl(p*0.3).xyz*uStrm.x*0.35); vec4 a=uViewProjJ*vec4(p,1.0), b=uViewProjJ*vec4(p-dir*(uStrm.x*0.007+sz),1.0); if(a.w<0.6||b.w<0.6) return;
      float px=min(sz*t_ppm(a.w),1.7*uRes.y/540.0), hw=t_half(px), kk=win*(age>=0.0?hot*1.6:(0.25+0.75*clump))*smoothstep(uReach.x,uReach.x*0.3,d)*smoothstep(2.0,7.0,d); if(kk<0.01) return; vec3 gold=mix(uTone,vec3(1.0,0.86,0.62),0.6*fl); vC=(d_lit(V,al)*(0.8+9.0*fl)+gold*(0.10+0.9*al+1.4*g*(0.3+al)+song*1.5+6.0*hot)*(0.35+5.0*fl))*kk; vD=vec3(position.y*hw,px,position.x); gl_Position=position.x<0.5?t_push(a,b,position.y*hw):t_push(b,a,-position.y*hw); }`, fragment: `${T_GLSL} varying vec3 vC,vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y)*smoothstep(0.0,0.22,vD.z)*l_sq(1.0-vD.z*0.85)*1.5,0.0); }` });
  // ---- the veil: what the finest of it looks like, torn by the wind
  const P: number[] = [], ix: number[] = []; list.forEach((l, k) => { const m = Math.max(4, Math.ceil(l.H.len / (f.step * 1.3))); for (let i = 0; i <= m; i++) { const w = P.length / 3; P.push((l.H.len * i) / m, -1, k, (l.H.len * i) / m, 1, k); if (i) ix.push(w - 2, w - 1, w, w, w - 1, w + 1); } }); const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); vg.setIndex(ix);
  const veil = fxMaterial(ctx.U, { name: 'sparkVeil', blend: 'premul', uniforms: U, vertex: /* glsl */ `${LIB}
    varying vec4 vV; varying vec4 vC;
    void main(){ int k=int(position.z+0.5); float s=position.x, path=position.z; vec3 p=d_at(k,s), t=d_at(k,s+uPa[k].z*0.5)-d_at(k,s-uPa[k].z*0.5), T=normalize(t+1e-4); vec2 tk=d_taken(k,s); float age=uTime-tk.x, al=s_awake(p,s,path), n=l_n2(vec2(s*0.009-uTime*0.02,path*0.41+0.3),0.0).g; p+=l_curl(p*(0.07/uStrm.y)+vec3(0.0,uTime*0.05,0.0)).xyz*0.45*uStrm.y;
      float d=distance(uCam,p), wide=uStrm.y*(0.7+2.6*n); vec4 a=uViewProjJ*vec4(p,1.0), b=uViewProjJ*vec4(p+T*0.5,1.0); float hp=wide*t_ppm(a.w), hw=max(hp,1.6)*smoothstep(0.3,1.5,a.w); float kk=min(1.0,hp/1.6)*smoothstep(uReach.x,uReach.x*0.3,d)*smoothstep(3.0*uStrm.y,14.0*uStrm.y,d)*smoothstep(0.992,0.90,abs(dot(T,(uCam-p)/max(d,1e-3))))*smoothstep(0.0,uPa[k].z*2.0,s)*smoothstep(uPa[k].w,uPa[k].w-uPa[k].z*2.0,s)*mix(0.30,1.15,d_clump(s,path)); if(tk.x<=-50.0) kk=0.0; else if(age>=0.0) kk*=exp(-age*1.6);
      vC=vec4(d_lit(normalize(uCam-p),al)*1.15*(1.0+min(d*uStrm.y*0.0006,2.0))+uTone*(0.06+0.45*al+0.7*t_guide(s,path)*(0.4+al)+(age>=0.0?2.0*exp(-age*4.0):0.0)),kk); vV=vec4(position.y,s,path,hw); gl_Position=t_push(a,b,position.y*hw*step(0.004,kk)); }`, fragment: /* glsl */ `uniform vec4 uStrm; varying vec4 vV; varying vec4 vC;
    void main(){ float x=vV.x, s=vV.y, e=max(1.0-x*x,0.0); if(vC.a<=0.0) discard; e*=e; float m=1.0/uStrm.y, sl=length(vec2(dFdx(s),dFdy(s))), lod=log2(max(1.0,sl*0.0075*m*1024.0)); float v=uTime*uStrm.x*m; float a=l_n2(vec2(s*0.0075*m-v*0.0075,x*0.085+vV.z*0.37),lod).g, b=l_n2(vec2(s*0.024*m-v*0.030,x*0.17+0.5),lod+1.7).r; float den=pow(a,2.2)*smoothstep(0.30,0.72,b)*e; float al=min(den*0.85,0.6)*vC.a; gl_FragColor=vec4(vC.rgb*al,al*0.55); }` });
  return { grains: { geometry: g as THREE.BufferGeometry, material: grains }, veil: { geometry: vg, material: veil }, dispose: () => tex.dispose() };
}
