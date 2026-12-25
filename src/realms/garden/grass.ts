import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial, sunShadowUniforms } from '../../core/scene-kit';
import { rng } from '../../core/math';
import { LIT, Shared } from './shared';
import { Field, PLANT, Plants, type Lod, type Presence } from './field';

/** clumps: neighbours share direction, stature and tint. Returns seeds for n plants in a unit patch */
export function seeds(n: number, size: number, perM2: number, rn: () => number, pull = 0.45) {
  const nc = Math.max(1, Math.round(size * size * perM2)), C: number[][] = []; for (let i = 0; i < nc; i++) C.push([rn(), rn(), rn(), rn(), rn()]); const g = Math.ceil(Math.sqrt(n)), o: { r: number[]; c: number[] }[] = [];
  for (let k = 0; k < n; k++) { let x = ((k % g) + rn()) / g, y = (Math.floor(k / g) + rn()) / Math.ceil(n / g); let b = 0, bd = 9; for (let i = 0; i < nc; i++) { let dx = Math.abs(C[i][0] - x), dy = Math.abs(C[i][1] - y); const d = dx * dx + dy * dy; if (d < bd) { bd = d; b = i; } } const c = C[b]; const f = pull * rn(); x += (c[0] - x) * f; y += (c[1] - y) * f; o.push({ r: [x, y, rn(), rn()], c: [c[2], c[3], Math.min(1, (Math.sqrt(bd) * size) / 0.7), c[4]] }); }
  return o;
}

const SHADE = /* glsl */ `
/* a blade in a dense stand, lit from behind by a sun that only reaches the upper layers */
vec3 g_blade(vec3 V, vec3 N, vec3 T, float t, float x, float hR, float seed, float dry, float gust, float vis, vec3 lamp, float d, out vec3 alb, out float ambF){
  vec3 L=kL; float mu=max(dot(-V,L),0.0); float deep=(1.0-t)*hR; float reach=exp(-deep*deep*6.5-deep*0.7); float ao=mix(0.05,1.0,smoothstep(0.0,0.95,1.0-deep*0.92)); ao*=ao;
  alb=mix(G_LEAF,G_TIP,smoothstep(0.25,1.0,t)*(0.35+0.65*seed)); alb=mix(alb,vec3(0.150,0.100,0.036),dry*(0.25+0.7*t)*smoothstep(0.35,0.9,seed+dry*0.3)); vec3 tr=mix(G_TRANS,G_GOLD,clamp(smoothstep(0.52,1.0,t)*(0.42+0.5*seed)+dry*0.55*smoothstep(0.3,0.9,t),0.0,1.0)); 
  float near=smoothstep(26.0,5.0,d); float rib=(1.0-smoothstep(0.06,0.24,abs(x)))*near; float str=(0.5+0.5*cos(x*31.0))*near; alb*=1.0-0.22*str+0.35*rib; tr*=1.0-0.34*str-0.5*rib;
  float nl=dot(N,L); vec3 sun=kC*vis*reach; vec3 H=normalize(L+V); float th=dot(T,H); float sheen=pow(max(1.0-th*th,0.0),48.0)*smoothstep(-0.25,0.35,nl);
  if(uKey.x>0.5){ /* one colour of light, one of dark */ tr=mix(tr,vec3(0.95,0.56,0.15),0.70); alb=mix(alb,vec3(0.085,0.056,0.020),0.60); }
  vec3 c=sun*(alb/L_PI*max(nl,0.0)+tr*(0.010+0.050*max(-nl,0.0)+0.040*mu*mu+0.42*pow(mu,12.0))+vec3(0.030)*sheen);
  vec3 amb=g_amb(normalize(N*0.35+vec3(0.0,1.0,0.0)))*(alb*0.95+tr*0.02)*ao; vec3 lp=lamp*(alb*1.1+tr*0.13)*mix(0.10,1.0,reach*0.6+ao*0.4); vec3 o=c+amb+lp; ambF=l_luma(amb)/max(l_luma(o),1e-4); return o; }
`;

const GLOW = /* glsl */ `
/* the bloom front and the song as they pass over a plant: gathered per plant, painted along the blade */
vec4 g_glow(vec3 g, float seed){ vec2 bl=g_bloom(g.xz); vec4 so=g_song(g); float s=0.35+0.65*seed; vec3 o=vec3(1.0,0.56,0.18)*(bl.y*0.7+so.z*0.55)*s; if(bl.x>0.0){ vec2 m=g_mandala(g.xz); o+=bl.x*(vec3(1.0,0.60,0.24)*uGoldF.w*0.028*(0.4+1.6*uBeat.x*step(0.7,seed))+g_petalcol(m.y)*m.x*uNight*0.05*(1.0-uKey.x)*step(0.62,seed)); } float open=1.0; if(uKey.x>0.5){ vec4 l=g_lotus(g.xz,g_foot(g,uEye.y)); open=l.w; o+=g_lotusCol(l)*(0.30+0.95*seed)+vec3(1.0,0.60,0.22)*g_spill(g.xz)*(0.5+0.8*seed); } return vec4(o,open); }
`;

export class Grass {
  readonly group = new THREE.Group(); readonly fields: (Field | Plants)[] = []; readonly eye = { value: new THREE.Vector4(2, 0, 0, 0) }; private tex: THREE.Texture[] = [];
  constructor(ctx: Ctx, G: Shared, sun: any, pres: Presence) {
    const D = ctx.quality.density, U = ctx.U; const uni = { ...G.u, ...sunShadowUniforms(sun), uEye: this.eye };
    const L: (Lod & { n: number; seg: number; w: number; cl: number })[] = [
      { size: 2, in0: -2, in1: -1, out0: 9, out1: 15, n: 84, seg: 5, w: 0.0072, cl: 3.2 },
      { size: 4, in0: 9, in1: 15, out0: 34, out1: 56, n: 25, seg: 3, w: 0.0120, cl: 2.2 },
      { size: 12, in0: 34, in1: 56, out0: 120, out1: 190, n: 3.6, seg: 2, w: 0.026, cl: 0.7 },
      { size: 32, in0: 120, in1: 190, out0: 330, out1: 520, n: 0.42, seg: 1, w: 0.075, cl: 0.1 }];
    const VAR = 32; L.forEach((l, li) => {
      const n = Math.min(2048, Math.round(l.n * D * l.size * l.size)), vn = l.seg * 2 + 1, per = (l.seg * 2 - 1) * 3; const T = new Float32Array(n * VAR * 2 * 4); for (let v = 0; v < VAR; v++) { const S = seeds(n, l.size, l.cl, rng(77 + li * 40 + v), li < 2 ? 0.5 : 0.2).sort((a, b) => a.r[2] - b.r[2]); S.forEach((s, k) => { s.r[2] = (k + 0.5) / n; T.set(s.r, (v * 2 * n + k) * 4); T.set(s.c, ((v * 2 + 1) * n + k) * 4); }); } const tx = new THREE.DataTexture(T, n, VAR * 2, THREE.RGBAFormat, THREE.FloatType); tx.needsUpdate = true; this.tex.push(tx);
      const P = new Float32Array(n * vn * 3), I = new Uint32Array(n * per); let q = 0; for (let k = 0; k < n; k++) { const b = k * vn; for (let v = 0; v < vn; v++) { const tip = v === vn - 1; P.set([tip ? 0 : v & 1 ? 1 : -1, (v >> 1) / l.seg, k], (b + v) * 3); } for (let r = 0; r < l.seg; r++) { const a = b + r * 2; if (r === l.seg - 1) { I[q++] = a; I[q++] = a + 1; I[q++] = a + 2; } else { I[q++] = a; I[q++] = a + 1; I[q++] = a + 2; I[q++] = a + 2; I[q++] = a + 1; I[q++] = a + 3; } } }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const m = gbufferMaterial(U, { name: 'garden.grass', side: THREE.DoubleSide, uniforms: { ...uni, tSeed: { value: tx }, uLod: { value: new THREE.Vector4(l.in0, l.in1, l.out0, l.out1) }, uWd: { value: new THREE.Vector2(l.w, li < 2 ? 0.7 : 0) } }, vertex: PLANT + GLOW + /* glsl */ `uniform vec2 uWd; varying vec3 vW,vN,vT,vG; varying vec4 vA,vB; varying vec3 vL;
        void main(){ g_seed(); vec2 p; float d,keep; if(!g_place(p,d,keep)){ gl_Position=G_NONE; return; } vec4 h=g_hn(p); vec3 g=vec3(p.x,h.x,p.y); if(!g_seen(g+vec3(0.0,0.5,0.0),1.6)){ gl_Position=G_NONE; return; } vec4 s=g_site(p); vec3 v=g_vary(p); float dry=clamp(smoothstep(0.50,0.78,v.x)*0.85+(aC.w-0.5)*0.35,0.0,1.0); float stand=g_height(p,s,v)*(0.80+0.40*aC.y); float H=g_veil(g,stand*(0.58+0.58*aR.w)*keep); if(H<0.05){ gl_Position=G_NONE; return; }
          float an=aC.x*6.2832+(aR.w-0.5)*2.6; vec2 f=vec2(cos(an),sin(an)); float gust; g_key(g+vec3(0.0,0.6,0.0)); vec3 ln=g_lean(g,f*(0.20+0.42*aC.w+0.22*aR.z),0.75+0.5*aR.z,gust); vec3 T; float t=position.y; vec3 q=g_stem(ln,H,t,T); vec3 sd=vec3(-f.y,0.0,f.x); sd=normalize(sd-T*dot(sd,T)); vec3 V=normalize(uCam-g-q); vec3 sv=normalize(cross(T,V)+vec3(1e-4,0.0,0.0)); if(dot(sv,sd)<0.0) sv=-sv; vec3 N0=cross(sd,T); float edge=1.0-abs(dot(N0,V)); sd=normalize(mix(sd,sv,edge*edge*0.75)); N0=normalize(cross(sd,T));
          float w=uWd.x*(0.65+0.75*aR.w)*(1.0+uWd.y*step(0.72,aC.w)); float px=d*uEye.y; w=max(w*(0.55+0.9*t)*(1.0-t*t*t),px*0.42*(1.0-t*0.6))*step(t,0.999); q+=sd*position.x*w; vW=g+q; vN=N0+sd*position.x*0.55; vT=T; 
          vA=vec4(t,position.x,clamp(H/max(stand,0.05),0.0,1.2),aR.w); /* pressed blades show their pale side: that is the wake one sees */ dry=clamp(dry+0.60*gPress,0.0,1.0); vB=vec4(dry,gust,g_sunVis(g+vec3(0.0,H,0.0),H,g_clear(s)),d); vL=uKey.x<0.5?g_lamp(vW,vec3(0.0,1.0,0.0),H,s.y):kC; if(uKey.x>0.5) vB.z*=mix(1.0,g_streak(p),0.86); vec4 gw=g_glow(g,aR.w); vG=gw.rgb; vB.z*=gw.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: LIT + SHADE + /* glsl */ `varying vec3 vW,vN,vT,vG; varying vec4 vA,vB; varying vec3 vL;
        void main(){ vec3 V=normalize(uCam-vW), N=normalize(vN); vec3 lamp=vL; g_keyV(vW,lamp); if(!gl_FrontFacing) N=-N; float dep=clamp(1.0-vA.x*vA.z,0.0,1.0); vec3 alb; float a; float vis=vB.z; if(vB.w<110.0) vis*=g_shade(vW); vec3 c=g_blade(V,N,normalize(vT),1.0-dep,vA.y,1.0,vA.w,vB.x,vB.y,vis,lamp,vB.w,alb,a); vec3 rg=vec3(0.0); if(vB.w<44.0) rg=(l_riderGlow(vW,N)+g_board(vW,N))*(mix(alb,vec3(0.105,0.088,0.034),0.58)*0.72+vec3(0.022,0.017,0.004)); if(vB.w<60.0) c*=g_tread(vW); c+=rg+vG*(1.0-dep)*(1.0-dep); lucyOut(c,clamp(a,0.0,1.0)*0.8,normalize(N+vec3(0.0,0.9,0.0)),alb,0.75,0.0); }` });
      const F = new Field(g, m, l, 'grass' + li, n, per); this.fields.push(F); this.group.add(F.group); });
    // --- the grasses that flower: tall culms with feathered heads that hold the light -----------------
    const H: (Lod & { n: number; sp: number; seg: number })[] = [{ size: 4, in0: -2, in1: -1, out0: 5, out1: 8, n: 2.6, sp: 54, seg: 6 }, { size: 8, in0: 5, in1: 8, out0: 16, out1: 26, n: 2.6, sp: 20, seg: 3 }, { size: 16, in0: 16, in1: 26, out0: 70, out1: 120, n: 0.9, sp: 7, seg: 2 }, { size: 48, in0: 70, in1: 120, out0: 200, out1: 300, n: 0.16, sp: 1, seg: 1 }];
    const takes = (x: number, z: number, w: number, c: number) => { const k = Math.min(1, Math.max(0, (pres.at(3, x, z) + 0.012 + 0.25 * (c - 0.5) - 0.42) / 0.18)); return w <= k * k * (3 - 2 * k); };
    H.forEach((l, li) => {
      const n = Math.max(1, Math.round(l.n * Math.min(1.2, D) * l.size * l.size)), rn = rng(177 + li), S = seeds(n, l.size, 0.35, rn, 0.6); const P: number[] = [], K: number[] = [], I: number[] = []; const put = (p: number[], k: number[]) => { P.push(...p); K.push(...k); return P.length / 3 - 1; };
      { let a = 0; for (let i = 0; i <= l.seg; i++) { const x = put([-1, i / l.seg, 0], [0, 0, 0, 0]); put([1, i / l.seg, 0], [0, 0, 0, 0]); if (i) I.push(a, a + 1, x, x, a + 1, x + 1); a = x; } for (let i = 0; i < l.sp; i++) { const u = l.sp > 1 ? i / (l.sp - 1) : 0.5, an = i * 2.4 + rn(), big = (l.sp > 50 ? 0.62 : l.sp > 15 ? 1.15 : l.sp > 2 ? 2.4 : 7) * (0.7 + 0.6 * rn()) * (0.55 + 0.9 * Math.sin(Math.PI * Math.min(0.96, u * 0.86 + 0.14))); const t = 0.74 + 0.27 * u; const k = [an, big, rn(), u]; if (li === 0) { const b = put([0, t, 1], k); for (const [x, y] of [[-0.62, 1.28], [0.62, 1.28], [-1, 1.5], [1, 1.5], [-0.72, 1.76], [0.72, 1.76]]) put([x, t, y], k); put([0, t, 2], k); const e = put([-0.10, t, 1.98], k); put([0.10, t, 1.98], k); put([0, t, 3], k); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4, b + 4, b + 5, b + 6, b + 5, b + 7, b + 6, e, e + 1, e + 2); } else { const b = put([0, t, 1], k); put([-1, t, 1.5], k); put([1, t, 1.5], k); put([0, t, 2], k); I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); } } }
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('aK', new THREE.BufferAttribute(new Float32Array(K), 4)); g.setIndex(I);
      const m = gbufferMaterial(U, { name: 'garden.seed', side: THREE.DoubleSide, defines: { G_ONE: 1 }, uniforms: { ...uni, uLod: { value: new THREE.Vector4(l.in0, l.in1, l.out0, l.out1) } }, vertex: PLANT + GLOW + /* glsl */ `attribute vec4 aK; varying vec3 vW,vN,vG; varying vec4 vA,vB; varying vec3 vL;
        void main(){ vec2 p; float d,keep; if(!g_place(p,d,keep)){ gl_Position=G_NONE; return; } vec4 h=g_hn(p); vec3 g=vec3(p.x,h.x,p.y); vec4 s=g_site(p); vec3 v=g_vary(p); float on=smoothstep(0.42,0.60,v.x+0.25*(aC.w-0.5)); if(aR.w>on){ gl_Position=G_NONE; return; } keep*=smoothstep(0.45,0.95,d); float H=(g_height(p,s,v)*1.12+0.22*s.w)*(0.85+0.4*aR.z)*keep; H=g_veil(g,H*1.16)/1.16; if(H<0.25*keep+0.05){ gl_Position=G_NONE; return; }
          float an=aC.x*6.2832+aR.w*2.0; vec2 f=vec2(cos(an),sin(an)); float gust; vec3 ln=g_lean(g,f*(0.14+0.2*aR.z),1.0,gust); vec3 T; float t=position.y; vec3 q=g_stem(ln,H,min(t,1.0),T); if(t>1.0) q+=T*(t-1.0)*H; vec3 V=normalize(uCam-g-q); float px=d*uEye.y; vec3 sd=normalize(cross(T,V)+vec3(1e-4,0.0,0.0)); float kind=position.z; float tr=0.0; float ka=aK.x+an*3.0, kz=fract(aK.z+aR.w*7.3+aC.y);
          if(kind<0.5){ q+=sd*position.x*max(0.0021*(1.0-0.5*t),px*0.36); vN=normalize(cross(sd,T)+sd*position.x*0.8); } else { vec3 o=normalize(cross(T,vec3(cos(ka),0.2,sin(ka)))+T*0.55); float S=0.021*aK.y*max(1.0,px*28.0/aK.y); vec3 ax=normalize(o*(0.55+0.4*sin(aK.w*3.1))+T*0.9-vec3(0.0,0.35*aK.w,0.0)); vec3 si=normalize(cross(ax,V)+vec3(1e-4,0.0,0.0)); q+=o*0.010*aK.y*(1.0-aK.w*0.6); float al=kind-1.0; q+=ax*S*(al<=1.0?al*1.1:1.1+(al-1.0)*1.9)+si*position.x*S*0.24; vN=normalize(cross(si,ax)+si*position.x*0.6); tr=1.0; }
          vW=g+q; vA=vec4(t,position.x,tr,kz); g_key(vW); vB=vec4(aR.w,gust,g_sunVis(vW,H,g_clear(s)),d); vL=uKey.x<0.5?g_lamp(vW,vec3(0.0,1.0,0.0),H,s.y):kC; vec4 gw=g_glow(g,aR.w); vG=gw.rgb; vB.z*=gw.w; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: LIT + SHADE + /* glsl */ `varying vec3 vW,vN,vG; varying vec4 vA,vB; varying vec3 vL;
        void main(){ vec3 V=normalize(uCam-vW),N=normalize(vN); vec3 lamp=vL; g_keyV(vW,lamp); if(!gl_FrontFacing) N=-N; float mu=max(dot(-V,kL),0.0); float hd=vA.z; vec3 alb=mix(vec3(0.075,0.085,0.030),mix(vec3(0.20,0.135,0.070),vec3(0.17,0.085,0.075),vB.x),hd); vec3 tr=mix(vec3(0.5,0.5,0.12),mix(vec3(1.0,0.70,0.34),vec3(1.0,0.50,0.32),vB.x*0.8),hd); float vis=vB.z; if(vB.w<110.0) vis*=g_shade(vW); float dep=1.0-vA.x; float reach=exp(-dep*dep*7.0); vec3 sun=kC*vis*reach*(alb/L_PI*max(dot(N,kL),0.0)+tr*(0.05+0.10*mu*mu+0.75*pow(mu,10.0))*mix(0.35,1.0,hd)); vec3 amb=g_amb(vec3(0.0,1.0,0.0))*alb*(0.15+0.8*vA.x); vec3 c=sun+amb+lamp*(alb*0.6+tr*0.09)+(vB.w<44.0?l_riderGlow(vW,N)*alb:vec3(0.0))+vG*vA.x*vA.x*(0.4+0.8*hd); lucyOut(c,l_luma(amb)/max(l_luma(c),1e-4)*0.8,N,alb,0.8,0.0); }` });
      const F = new Plants(g, m, { ...l, up: 2.4 }, 'seed' + li, S, takes); this.fields.push(F); this.group.add(F.mesh); });
  }
  dispose() { this.tex.forEach(t => t.dispose()); }
}
