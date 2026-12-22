import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial, sunShadowUniforms } from '../../core/scene-kit';
import { rng } from '../../core/math';
import { LIT, Shared } from './shared';
import { DRIFT, Field, PLANT, type Lod, type Presence } from './field';
import { LIB } from '../../core/glsl';
import { Pass, makeRT } from '../../core/pass';
import { seeds } from './grass';

/** Three flowers of this world.
 *  Kelch: a cup of eight ivory petals with a throat of gold, the size of two hands.
 *  Vesper: umbels of violet five-pointed stars, the one cold colour in the meadow.
 *  Campana: arched stems with a row of bells, glowing from within like lamps; they grow in the shade of the roots. */
interface Species { name: string; id: number; petals: number; L: number; W: number; cup: number; tip: number; shut: [number, number]; open: [number, number]; r0: number; heads: () => number[][]; stamens: number; size: number; per: number; stem: number }
const ring = (n: number, r: number, y: number, s: number, ph = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283 + ph) * r, y, Math.sin((i / n) * 6.283 + ph) * r, s]);
const KINDS: Species[] = [
  { name: 'kelch', id: 0, petals: 8, L: 0.105, W: 0.040, cup: 0.32, tip: 0.55, shut: [0.42, -0.42], open: [0.55, 1.42], r0: 0.010, heads: () => [[0, 0, 0, 1]], stamens: 14, size: 1, per: 1.5, stem: 1.18 },
  { name: 'vesper', id: 1, petals: 5, L: 0.034, W: 0.0125, cup: 0.18, tip: 1.25, shut: [0.15, -0.15], open: [1.15, 1.75], r0: 0.003, heads: () => [[0, 0.075, 0, 1.05], ...ring(6, 0.045, 0.066, 1, 0.3), ...ring(9, 0.085, 0.045, 0.92, 0)], stamens: 5, size: 1, per: 0.9, stem: 1.10 },
  { name: 'campana', id: 2, petals: 6, L: 0.060, W: 0.030, cup: 0.10, tip: 0.6, shut: [1.05, -0.25], open: [1.15, 0.75], r0: 0.004, heads: () => [0, 1, 2, 3, 4].map(i => [i * 0.052 - 0.05, -0.055 - 0.018 * i * i * 0.4, (i % 2 ? 1 : -1) * 0.012, 1.1 - i * 0.12]), stamens: 3, size: 1, per: 1.3, stem: 0.92 }];

export class Flowers {
  readonly group = new THREE.Group(); readonly fields: Field[] = [];
  private seed0: { r: number[]; c: number[] }[] = [];
  constructor(private ctx: Ctx, private G: Shared, sun: any, private eye: { value: THREE.Vector4 }, pres: Presence) {
    const D = Math.min(1.2, ctx.quality.density), U = ctx.U; const uni = { ...G.u, ...sunShadowUniforms(sun), uEye: eye };
    for (const K of KINDS) {
      const LOD: (Lod & { n: number; nu: number; nv: number; st: number; hs: number })[] = [{ size: 3, in0: -2, in1: -1, out0: 4, out1: 6, n: K.per, nu: K.id === 0 ? 6 : 4, nv: K.id === 0 ? 9 : 5, st: 1, hs: 1 }, { size: 5, in0: 4, in1: 6, out0: 10, out1: 17, n: K.per, nu: 2, nv: K.id === 0 ? 4 : 2, st: K.id === 0 ? 1 : 0, hs: 1 }, { size: 14, in0: 10, in1: 17, out0: 46, out1: 80, n: K.per * 0.55, nu: K.id === 0 ? 2 : 1, nv: K.id === 0 ? 2 : 1, st: 0, hs: 0.5 }, { size: 40, in0: 46, in1: 80, out0: 170, out1: 280, n: K.per * 0.16, nu: 1, nv: 1, st: 0, hs: 0.01 }];
      LOD.forEach((l, li) => {
        const n = Math.max(2, Math.round(l.n * D * l.size * l.size)), rn = rng(300 + K.id * 10 + li), S = seeds(n, l.size, 0.12, rn, 0.7); if (K.id === 0 && li === 0) this.seed0 = S; const P: number[] = [], A: number[] = [], B: number[] = [], R: number[] = [], C: number[] = [], I: number[] = []; const put = (s: any, p: number[], a: number[], b: number[]) => { P.push(...p); A.push(...a); B.push(...b); R.push(...s.r); C.push(...s.c); return P.length / 3 - 1; };
        for (const s of S) {
          const sg = li < 2 ? 7 : 1; let a = 0; for (let i = 0; i <= sg; i++) { const x = put(s, [-1, i / sg, 0], [0, 0, 0, 1], [0, 0, 0, 0]); put(s, [1, i / sg, 0], [0, 0, 0, 1], [0, 0, 0, 0]); if (i) I.push(a, a + 1, x, x, a + 1, x + 1); a = x; }
          if (li < 3) for (let k = 0; k < (li > 1 ? 2 : 4); k++) { const an = rn() * 6.283, at = 0.12 + 0.13 * k, ls = 0.8 + rn() * 0.7; const nv = li ? 2 : 6; let q = 0; for (let i = 0; i <= nv; i++) { const x = put(s, [-1, i / nv, 3], [at, 0, 0, ls], [an, rn(), 0, 0]); put(s, [1, i / nv, 3], [at, 0, 0, ls], [an, 0, 0, 0]); if (i) I.push(q, q + 1, x, x, q + 1, x + 1); q = x; } }
          let H = K.heads(); if (l.hs < 1) { const m = Math.max(1, Math.round(H.length * l.hs)), st = H.length / m; H = Array.from({ length: m }, (_, i) => H[Math.floor(i * st)]).map(h => [h[0], h[1], h[2], h[3] * (l.hs < 0.1 ? (K.id === 1 ? 2.6 : 1.5) : K.id === 1 ? 1.45 : 1.15)]); }
          for (const h of H) {
            const j = 0.85 + rn() * 0.3; const hh = [h[0] * j, h[1] * j, h[2] * j, h[3]]; if (li < 2 && K.id > 0) { const x = put(s, [-1, 0, 5], hh, [0, 0, 0, 0]); put(s, [1, 0, 5], hh, [0, 0, 0, 0]); put(s, [-1, 1, 5], hh, [0, 0, 0, 0]); put(s, [1, 1, 5], hh, [0, 0, 0, 0]); I.push(x, x + 1, x + 2, x + 2, x + 1, x + 3); }
            const np = li === 3 ? 4 : K.petals; for (let p = 0; p < np; p++) { const an = (p / np) * 6.283 + rn() * 0.12, pr = rn(), lay = K.petals > 6 ? p % 2 : 0; const base = P.length / 3; for (let v = 0; v <= l.nv; v++) for (let u = 0; u <= l.nu; u++) put(s, [(u / l.nu) * 2 - 1, v / l.nv, 1], hh, [an, pr, lay, li === 3 ? 1.5 : 1]); for (let v = 0; v < l.nv; v++) for (let u = 0; u < l.nu; u++) { const q = base + v * (l.nu + 1) + u; I.push(q, q + 1, q + l.nu + 1, q + l.nu + 1, q + 1, q + l.nu + 2); } }
            if (l.st) for (let k = 0; k < K.stamens; k++) { const an = k * 2.4, pr = rn(); const x = put(s, [-1, 0, 2], hh, [an, pr, k / K.stamens, 0]); put(s, [1, 0, 2], hh, [an, pr, k / K.stamens, 0]); put(s, [-1, 0.8, 2], hh, [an, pr, k / K.stamens, 0]); put(s, [1, 0.8, 2], hh, [an, pr, k / K.stamens, 0]); put(s, [-2.6, 0.92, 2], hh, [an, pr, k / K.stamens, 1]); put(s, [2.6, 0.92, 2], hh, [an, pr, k / K.stamens, 1]); put(s, [0, 1.12, 2], hh, [an, pr, k / K.stamens, 1]); put(s, [0, 0.74, 2], hh, [an, pr, k / K.stamens, 1]); I.push(x, x + 1, x + 2, x + 2, x + 1, x + 3, x + 7, x + 5, x + 4, x + 4, x + 5, x + 6); }
          }
        }
        const g = new THREE.InstancedBufferGeometry(); const f = (a: number[]) => new Float32Array(a); g.setAttribute('position', new THREE.BufferAttribute(f(P), 3)); g.setAttribute('aA', new THREE.BufferAttribute(f(A), 4)); g.setAttribute('aB', new THREE.BufferAttribute(f(B), 4)); g.setAttribute('aR', new THREE.BufferAttribute(f(R), 4)); g.setAttribute('aC', new THREE.BufferAttribute(f(C), 4)); g.setIndex(I);
        const m = gbufferMaterial(U, { name: `garden.${K.name}${li}`, side: THREE.DoubleSide, defines: { KIND: K.id, G_LOD: li }, uniforms: { ...uni, uLod: { value: new THREE.Vector4(l.in0, l.in1, l.out0, l.out1) }, uPet: { value: new THREE.Vector4(K.L, K.W, K.cup, K.tip) }, uArc: { value: new THREE.Vector4(...K.shut, ...K.open) }, uFl: { value: new THREE.Vector4(K.r0, K.stem, 0, 0) } }, vertex: PLANT + DRIFT + /* glsl */ `attribute vec4 aA,aB; uniform vec4 uPet,uArc,uFl; varying vec3 vW,vN; varying vec4 vA,vB,vC; varying vec3 vL; varying float vD;
          void main(){ vec2 p; float d,keep; if(!g_place(p,d,keep)){ gl_Position=G_NONE; return; } 
            #if KIND==0
            float dr=g_drift0(p);
            #elif KIND==1
            float dr=g_drift1(p);
            #else
            float dr=g_drift2(p);
            #endif
             if(aR.w>dr*0.98){ gl_Position=G_NONE; return; } vec4 h=g_hn(p); vec3 g=vec3(p.x,h.x,p.y); if(!g_seen(g+vec3(0.0,0.8,0.0),1.6)){ gl_Position=G_NONE; return; } vec4 s=g_site(p); vec3 v=g_vary(p); float sw=s.w*smoothstep(0.0,0.6,g_root(p)); if(sw<0.35){ gl_Position=G_NONE; return; } float H=(max(g_height(p,s,v),0.34)*uFl.y+0.13)*(0.86+0.26*aR.z)*mix(0.3,1.0,keep);
            float an=aC.x*6.2832+aR.w*3.0; vec2 f=vec2(cos(an),sin(an)); float gust; vec3 ln=g_lean(g,f*(KIND==2?0.62:0.16+0.12*aR.z),KIND==2?0.45:0.62,gust); vec4 tr=g_trail(p); vec4 so=g_song(g); vec2 bl=g_bloom(p); float open=clamp(max(max(tr.w*1.25,so.w*1.2),max(bl.x,uBloomF.z))+(KIND==0?0.60:0.55)*(0.60+0.6*aR.z),0.0,1.0); open=open*open*(3.0-2.0*open); float px=d*uEye.y; float kind=position.z; vec3 T; vec3 q; vec3 N; float t=position.y; float fat=1.0; float S=aA.w; vec4 col=vec4(0.0);
            if(kind<0.5){ q=g_stem(ln,H,t,T); vec3 V=normalize(uCam-g-q); vec3 sd=normalize(cross(T,V)+vec3(1e-4,0.0,0.0)); q+=sd*position.x*max(0.0034*(1.25-0.6*t),px*0.36); N=normalize(cross(sd,T)+sd*position.x*0.8); col=vec4(0.0,t,0.0,0.0); }
            else if(kind>2.5&&kind<3.5){ vec3 b=g_stem(ln,H,aA.x,T); vec3 o=vec3(cos(aB.x+an),0.0,sin(aB.x+an)); vec3 sd=vec3(-o.z,0.0,o.x); float Lf=0.23*S*sw; float ca=1.05-1.5*t; q=b+o*Lf*t*0.86+vec3(0.0,Lf*(t*0.75-0.85*t*t),0.0); float w=0.020*S*sin(3.14159*clamp(pow(t,0.75)*0.94+0.04,0.0,1.0)); q+=sd*position.x*w+vec3(0.0,0.35*w*abs(position.x),0.0); N=normalize(vec3(0.0,1.0,0.0)-o*0.6*(0.75-1.7*t)-sd*position.x*0.35); col=vec4(0.3,aA.x+0.2*t,position.x,t); }
            else { vec3 tip=g_stem(ln,H,1.0,T); vec3 ax=T; 
              #if KIND==0
              ax=normalize(T*0.75+normalize(vec3(uSunDir.x,0.65,uSunDir.z))*0.55);
              #elif KIND==1
              ax=normalize(T+vec3(0.0,0.6,0.0));
              #endif
              vec3 X=normalize(cross(ax,vec3(sin(an),0.02,cos(an)))+vec3(1e-4,0.0,0.0)), Z=cross(X,ax); float sc=(0.85+0.4*aR.w)*mix(0.5,1.0,keep); vec3 hd; vec3 ha=ax;
              #if KIND==2
              vec3 along=vec3(ln.x,0.0,ln.y); hd=tip+(along*aA.x*1.0+vec3(-along.z,0.0,along.x)*aA.z+vec3(0.0,aA.y+0.055,0.0))*sc; ha=normalize(vec3(ln.x*0.25+0.10*sin(uTime*1.3+aR.w*20.0+aA.x*9.0)*(1.0-uHush),-1.0,ln.y*0.25)); X=normalize(cross(ha,vec3(0.3,0.0,1.0))); Z=cross(X,ha);
              #else
              hd=tip+(X*aA.x+ax*aA.y+Z*aA.z)*sc; ha=normalize(ax+(X*aA.x+Z*aA.z)*6.0);  X=normalize(cross(ha,vec3(sin(an),0.02,cos(an)))+vec3(1e-4,0.0,0.0)); Z=cross(X,ha);
              #endif
              if(kind>4.5){ vec3 b0=tip; 
                #if KIND==2
                b0=tip+vec3(ln.x,0.0,ln.y)*aA.x*sc*0.9+vec3(0.0,-abs(aA.x)*0.25,0.0)*sc;
                #endif
                q=mix(b0,hd,t); vec3 dd=normalize(hd-b0+vec3(0.0,1e-4,0.0)); vec3 V=normalize(uCam-g-q); vec3 sd=normalize(cross(dd,V)+vec3(1e-4,0.0,0.0)); q+=sd*position.x*max(0.0011,px*0.30); N=normalize(cross(sd,dd)); col=vec4(0.0,1.0,0.0,0.0); }
              else if(kind<1.5){ float pa=aB.x; vec3 ra=X*cos(pa)+Z*sin(pa), ta=-X*sin(pa)+Z*cos(pa); float lay=aB.z; float o2=clamp(open*1.12-0.12*aB.y,0.0,1.0); float A0=mix(uArc.x,uArc.z,o2)-lay*0.20, A1=mix(uArc.y,uArc.w,o2)-lay*0.34+0.10*(aB.y-0.5); float k=A1-A0; if(abs(k)<0.02) k=0.02; float Lp=uPet.x*S*sc*(0.92+0.16*aB.y)*aB.w, vv=t; float A=A0+k*vv; float R=(cos(A0)-cos(A))/k*Lp+uFl.x*S*sc, Y=(sin(A)-sin(A0))/k*Lp; float w=pow(max(vv,0.0),0.62)*pow(max(1.0-vv,0.0),uPet.w*0.55)*1.55; w=mix(w,0.30,smoothstep(0.12,0.0,vv)); float W=uPet.y*S*sc*w*aB.w; W=max(W,px*0.35); float u=position.x; vec3 nn=normalize(ha*sin(A)-ra*cos(A)); float cu=uPet.z*W*u*u*(1.0-0.55*o2); float ruf=0.0;
                #if G_LOD==0
                ruf=0.10*W*sin(vv*9.0+aB.y*30.0+u*2.0)*u*u*vv;
                #endif
                q=hd+ra*R+ha*Y+ta*u*W+nn*(cu+ruf); N=normalize(nn-ta*u*uPet.z*1.6); col=vec4(1.0,vv,u,o2); }
              else { float sa=aB.x; vec3 ra=X*cos(sa)+Z*sin(sa); float sp=mix(0.10,0.55,sqrt(aB.z))*mix(0.5,1.0,open); vec3 dd=normalize(ha+ra*sp); float Ls=uPet.x*S*sc*(KIND==0?0.42:0.75)*(0.8+0.4*aB.y); q=hd+dd*Ls*t+ra*uFl.x*S*0.5; vec3 V=normalize(uCam-g-q); vec3 sd=normalize(cross(dd,V)+vec3(1e-4,0.0,0.0)); q+=sd*position.x*max(0.00085*S*sc*(KIND==0?1.6:0.6),px*0.22); N=normalize(cross(sd,dd)+dd*0.3); col=vec4(2.0,t,aB.w,open); } }
            vW=g+q; vN=N; vA=col; vB=vec4(aR.w,aR.z,g_sunVis(vW,H,s.x),d); vC=vec4(bl.y+so.z*0.5,open,gust,t); vD=1.0; 
            #if G_LOD>=2
            vD=clamp(uPet.x*aA.w*0.9/(px*1.1),0.0,1.0); vD*=vD;
            #endif
             vL=g_lamp(vW,vec3(0.0,1.0,0.0),H,s.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: LIT + /* glsl */ `varying vec3 vW,vN; varying vec4 vA,vB,vC; varying vec3 vL; varying float vD;
          void main(){ vec3 V=normalize(uCam-vW),N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 L=uSunDir; float mu=max(dot(-V,L),0.0), nl=dot(N,L); float vis=vB.z; if(vB.w<110.0) vis*=l_sunShadow(vW); float kind=vA.x; vec3 alb=vec3(0.040,0.080,0.024), tr=vec3(0.45,0.55,0.09), em=vec3(0.0); float ao=0.3+0.7*vC.w, rough=0.7;
            if(kind>0.5&&kind<1.5){ float v=vA.y,u=vA.z; float fw=fwidth(u*7.0)+0.02; float ven=0.0; 
                #if G_LOD==0
                vec2 wv=texture(tNoise2,vec2(u*0.11+vB.x*3.0,v*0.16+vB.y)).rg-0.5; float fan=(u+wv.x*0.10)*(3.2+3.4*v*v); float ln=abs(fract(fan+0.5)-0.5); ven=(1.0-smoothstep(0.015,0.060+fw*0.6,ln))*smoothstep(0.02,0.25,v)*smoothstep(1.02,0.80,v)*0.9; float sid=abs(fract(v*9.0-abs(fract(fan+0.5)-0.5)*3.4+wv.y*0.9)-0.5); ven=max(ven,(1.0-smoothstep(0.015,0.05+fwidth(v*9.0),sid))*0.34*smoothstep(0.15,0.4,v)*smoothstep(1.0,0.8,v)); 
                #endif
              #if KIND==0
              alb=mix(vec3(0.60,0.40,0.09),mix(vec3(0.66,0.60,0.48),vec3(0.70,0.56,0.40),vB.x),smoothstep(0.10,0.55,v)); alb=mix(alb,vec3(0.62,0.33,0.24),smoothstep(0.72,1.0,v)*0.45*vB.y); alb=mix(alb,vec3(0.72,0.40,0.06),ven*0.65); tr=mix(vec3(1.0,0.46,0.05),vec3(1.0,0.76,0.44),smoothstep(0.05,0.7,v))*(1.0-0.45*ven);
              #elif KIND==1
              alb=mix(vec3(0.62,0.46,0.16),mix(vec3(0.17,0.085,0.42),vec3(0.27,0.12,0.50),vB.x),smoothstep(0.04,0.26,v)); alb=mix(alb,vec3(0.07,0.03,0.22),ven*0.5); tr=mix(vec3(0.9,0.6,0.2),vec3(0.46,0.24,0.95),smoothstep(0.04,0.3,v))*(1.0-0.3*ven);
              #else
              alb=mix(vec3(0.46,0.22,0.06),vec3(0.40,0.17,0.12),smoothstep(0.0,0.7,v)); alb=mix(alb,vec3(0.22,0.06,0.07),ven*0.6); tr=mix(vec3(1.0,0.50,0.12),vec3(1.0,0.66,0.40),v)*(1.0-0.4*ven); em=vec3(1.0,0.46,0.12)*(0.16+0.60*uNight)*pow(max(1.0-v,0.0),1.5)*(0.8+0.4*sin(uTime*0.8+vB.x*40.0));
              #endif
              float ov=smoothstep(0.45,1.0,abs(u))*(1.0-0.75*v); tr*=1.0-0.45*ov; tr*=mix(0.62,1.0,smoothstep(0.0,0.10,abs(u)+0.4*v)); ao=mix(0.30,1.0,smoothstep(0.0,0.6,v+0.35*vA.w)); rough=0.5; em+=tr*uNight*(0.13+0.22*uGoldF.w*uBeat.x*step(0.5,vB.y))*mix(0.35,1.0,1.0-v)*uLamp.w; }
            else if(kind>1.5){ alb=mix(vec3(0.42,0.36,0.14),vec3(0.80,0.46,0.06),vA.z); tr=vec3(1.0,0.62,0.14); ao=0.65; em=vec3(1.0,0.55,0.12)*vA.z*(0.05+0.7*uNight*vA.w); } else if(kind>0.2){ float x=abs(vA.z); alb=mix(vec3(0.022,0.062,0.026),vec3(0.055,0.100,0.026),vA.w)*(1.0+0.6*(1.0-smoothstep(0.04,0.14,x))); tr*=0.8+0.2*cos(vA.w*50.0-x*18.0); ao=0.12+0.5*vA.y; }
            float reach=kind>0.5?1.0:exp(-(1.0-vC.w)*2.6); vec3 H=normalize(L+V); vec3 sun=uSunCol*vis*reach*(alb/L_PI*max(nl,0.0)+tr*(0.05+0.075*max(-nl,0.0)+0.055*mu*mu+0.26*pow(mu,8.0))*(kind>0.5?1.0:0.6)+vec3(0.035)*pow(max(dot(N,H),0.0),28.0)); vec3 amb=g_amb(normalize(N*0.6+vec3(0.0,0.7,0.0)))*(alb+tr*0.05)*ao*mix(1.0,0.45,uNight); vec3 c=sun+amb+vL*(alb*0.5+tr*0.08)*ao+em+l_riderGlow(vW,N)*(alb+tr*0.1)*0.8; c+=mix(vec3(1.0,0.60,0.22),tr,0.5)*vC.x*1.2*(kind>0.5?1.0:0.35); 
            #if G_LOD>=2
            float duk=mix(0.05,1.0,vD); c*=duk; alb*=duk; amb*=duk;
            #endif
            lucyOut(c,l_luma(amb)/max(l_luma(c),1e-4)*0.7,N,alb,rough,0.0); }` });
        const F = new Field(g, m, { ...l, up: 2.2 }, K.name + li, K.id, pres); this.fields.push(F); this.group.add(F.mesh); });
    }
  }
  /** finds the finest Kelch near a place and returns where its head is right now */
  hero(x: number, z: number): { head: THREE.Vector3; root: THREE.Vector3 } | null {
    const S = this.seed0, n = S.length, W = 16, size = 3, H = W * W; const a = new Float32Array(n * 2 * 4); S.forEach((s, i) => { a.set(s.r, i * 4); a.set(s.c, (n + i) * 4); }); const t = new THREE.DataTexture(a, n, 2, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; const ip = new Float32Array(H * 4); const ci = Math.floor(x / size) - W / 2, cj = Math.floor(z / size) - W / 2; for (let k = 0; k < H; k++) { const i = ci + (k % W), j = cj + Math.floor(k / W); let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); ip.set([i * size, j * size, size, ((h ^ (h >>> 16)) >>> 0) / 4294967296], k * 4); } const ti = new THREE.DataTexture(ip, H, 1, THREE.RGBAFormat, THREE.FloatType); ti.needsUpdate = true;
    const p = new Pass(LIB + 'uniform mat4 projectionMatrix,viewMatrix;\n' + PLANT.replace('attribute vec4 aR,aC,iP;', 'vec4 aR,aC,iP;') + DRIFT + /* glsl */ `uniform highp sampler2D tS,tI; layout(location=0) out vec4 o; void main(){ ivec2 c=ivec2(gl_FragCoord.xy); int k=c.y/2; aR=texelFetch(tS,ivec2(c.x,0),0); aC=texelFetch(tS,ivec2(c.x,1),0); iP=texelFetch(tI,ivec2(k,0),0); vec2 p; float d,kp; g_place(p,d,kp); float dr=g_drift0(p); vec4 s=g_site(p); vec3 v=g_vary(p); float sw=s.w*smoothstep(0.0,0.6,g_root(p)); float ok=step(aR.w,dr*0.98)*step(0.35,sw); vec4 h=g_hn(p); vec3 g=vec3(p.x,h.x,p.y); float H=(max(g_height(p,s,v),0.34)*1.18+0.13)*(0.86+0.26*aR.z); float an=aC.x*6.2832+aR.w*3.0; float gust; vec3 ln=g_lean(g,vec2(cos(an),sin(an))*(0.16+0.12*aR.z),0.62,gust); vec3 T; vec3 q=g_stem(ln,H,1.0,T); o=c.y%2==0?vec4(g+q,ok*(H+0.2*aR.w)*smoothstep(1.2,0.2,s.x)*(0.35+0.65*smoothstep(0.50,0.36,v.x))):vec4(g,H); }`, { ...this.ctx.U, ...this.G.u, uLod: { value: new THREE.Vector4(-2, -1, 1e4, 2e4) }, uEye: this.eye, tS: { value: t }, tI: { value: ti } }, { name: 'garden.hero' });
    const rt = makeRT(n, H * 2, { type: THREE.FloatType, filter: THREE.NearestFilter, name: 'garden.hero' }), r = this.ctx.renderer, o = r.getRenderTarget(); p.render(r, rt); const b = new Float32Array(n * H * 2 * 4); r.readRenderTargetPixels(rt, 0, 0, n, H * 2, b); r.setRenderTarget(o); rt.dispose(); p.dispose(); t.dispose(); ti.dispose(); let best = 0.3, bi = -1; for (let k = 0; k < H; k++) for (let i = 0; i < n; i++) { const q = (k * 2 * n + i) * 4; const d = Math.hypot(b[q] - x, b[q + 2] - z); const w = b[q + 3] - d * 0.012; if (b[q + 3] > 0 && w > best) { best = w; bi = q; } } if (bi < 0) return null; const g = bi + n * 4; return { head: new THREE.Vector3(b[bi], b[bi + 1], b[bi + 2]), root: new THREE.Vector3(b[g], b[g + 1], b[g + 2]) };
  }
}
