import * as THREE from 'three';
import { loadBytes } from '../../core/bytes';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { AXIS, EYE_GLSL } from './glsl';
import { grid } from './arch';
import { FACE_GLSL } from './face';
import { T, clamp, lerp, smooth, smoother, zAt } from './time';

/**
 * Who has been in here all along: two great faces, a child, an open hand, and every one of them is made of the same small flames that the people carry.
 * Each head is baked once from its distance field (radius and normal around a vertical axis, eyes closed and eyes open). Points lie evenly on it, each with a number of its own, and only those burn whose number is smaller than the light that falls there:
 * a drawing in ten thousand lights. Behind them stands a black body, so that no star shines through. `uPh`: they come together out of the stars (x), and when he passes they are stars again (y).
 */
export const MAP = /* glsl */ `
const float Z0=-0.06; float gA(float u){ float s=u*2.0-1.0; return 3.14159265*(0.42*s+0.58*s*s*s*s*s); }
float gY(float v){ float s=v*2.0-1.0, a=abs(s); return s<0.0?0.40-1.75*(0.36*a+0.64*a*a*a):0.40+0.76*(0.829*a+0.171*a*a*a); }
vec2 gOct(vec3 n){ n/=(abs(n.x)+abs(n.y)+abs(n.z)); vec2 e=n.z>=0.0?n.xy:(1.0-abs(n.yx))*vec2(n.x>=0.0?1.0:-1.0,n.y>=0.0?1.0:-1.0); return e; }
vec3 gDec(vec2 e){ vec3 n=vec3(e,1.0-abs(e.x)-abs(e.y)); float t=max(-n.z,0.0); n.x+=n.x>=0.0?-t:t; n.y+=n.y>=0.0?-t:t; return normalize(n); }
`;
const BAKE = /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform float uWho;
uint gh(ivec3 p){ uvec3 v=uvec3(p+ivec3(32768))*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; return v.x; }
float gn(vec3 x){ vec3 i=floor(x), f=x-i; f=f*f*(3.0-2.0*f); ivec3 c=ivec3(i); float r=0.0; for(int k=0;k<8;k++){ ivec3 o=ivec3(k&1,(k>>1)&1,(k>>2)&1); vec3 w=mix(1.0-f,f,vec3(o)); r+=float(gh(c+o))*(1.0/4294967296.0)*w.x*w.y*w.z; } return r; }
${FACE_GLSL}${MAP}
float wearN; vec4 noiseAt(vec3 p){ if(uWho<0.5) return vec4(0.0); return vec4(gn(p*34.0),gn(p*vec3(60.0,22.0,60.0)),gn(p*15.0)*0.7+gn(p*33.0)*0.3,0.0); }
float mapS(vec3 p){ if(uWho>8.5) return fHand(p); float a=fHead(p,false); wearN=fWear(p,noiseAt(p)); return min(a,wearN); }
vec4 shoot(vec3 ro, vec3 rd, float far, out vec3 n, out float ao){ float t=0.0, d=1.0; for(int i=0;i<110;i++){ d=mapS(ro+rd*t); if(d<0.0006||t>far) break; t+=d*0.66; } vec3 p=ro+rd*t; float w=wearN; n=vec3(0.0); for(int i=0;i<4;i++){ vec3 e=vec3(i==0||i==3?1.0:-1.0,i==1||i==3?1.0:-1.0,i==2||i==3?1.0:-1.0); n+=e*mapS(p+e*0.0014); } n=normalize(n+1e-9); ao=1.0; for(int i=1;i<5;i++){ float h=0.014*float(i*i); ao-=max(h-mapS(p+n*h),0.0)/(0.02+h)*0.30; } return vec4(p,t>far||d>0.02?-1.0:w<fHead(p,false)+0.002&&uWho<8.5?1.0:0.0); }
void main(){ gWho=uWho>8.5?0.0:uWho; gOpen=0.0; vec3 n; float ao;
  float th=gA(vUv.x), y=gY(vUv.y); vec3 dir=vec3(sin(th),0.0,cos(th)); vec3 ro=vec3(0.0,y,Z0)+dir*1.75; vec4 a=shoot(ro,-dir,1.72,n,ao); float r=dot(a.xyz-vec3(0.0,y,Z0),dir); vec2 on=gOct(n); float r1=r; vec2 o2=on;
  if(y>0.20&&y<0.74&&abs(th)<1.25){ gOpen=1.0; vec3 m; float ab; vec4 b=shoot(ro,-dir,1.72,m,ab); r1=dot(b.xyz-vec3(0.0,y,Z0),dir); o2=gOct(m); }
  o0=vec4(a.w<0.0?0.0:r,a.w<0.0?0.0:r1,ao,max(a.w,0.0)); o1=vec4(on,o2); }
`;

interface Giant { del: THREE.Vector3; q?: THREE.Quaternion; mesh: THREE.Group; fire: THREE.Points; u: THREE.Vector4; look: THREE.Vector4; ph: THREE.Vector4; who: number; t: number; yaw: number; pitch: number; roll: number }
/** th -> u and y -> v: the way back from a place on the head to the sheet */
const uOf = (th: number) => { let s = th / Math.PI; const x = s; for (let i = 0; i < 12; i++) { const q = s * s, q2 = q * q; s -= (0.42 * s + 0.58 * q2 * s - x) / (0.42 + 2.9 * q2); } return s * 0.5 + 0.5; };
const vOf = (y: number) => { const q = y - 0.40; if (q < 0) { let a = 0.5; const x = -q / 1.75; for (let i = 0; i < 12; i++) a -= (0.36 * a + 0.64 * a * a * a - x) / (0.36 + 1.92 * a * a); return 0.5 - 0.5 * a; } let a = 0.5; const x = q / 0.76; for (let i = 0; i < 12; i++) a -= (0.829 * a + 0.171 * a * a * a - x) / (0.829 + 0.513 * a * a); return 0.5 + 0.5 * a; };
export class Giants {
  readonly group = new THREE.Group(); readonly fire = new THREE.Group(); private all: Giant[] = []; private rts: THREE.WebGLRenderTarget[] = [];
  static async make(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const g = new Giants(); const w = tier ? 640 : 288, h = tier ? 960 : 432; const pass = new Pass(BAKE, { uWho: { value: 0 } }, { name: 'eyeFaces' }); await pass.compile(ctx.renderer).catch(() => {});
    for (const who of [0, 1, 2]) { const rt = makeRT(w, h, { count: 2, mips: true, name: 'eyeFace' + who }); for (const t of rt.textures) { t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; } const old = ctx.renderer.getRenderTarget(); pass.set('uWho', who); pass.render(ctx.renderer, rt); ctx.renderer.setRenderTarget(old); g.rts.push(rt); await ctx.breathe(); } pass.dispose();
    g.hand = await Giants.cut(); g.build(ctx, E, tier); return g;
  }
  private hand: THREE.BufferGeometry | null = null; private palm: Giant | null = null; private seen = false;
  /** the open hand: a mesh cut by tools/eye/sculpt.mjs --hand */
  private static async cut() {
    const b = await loadBytes((import.meta as any).env.BASE_URL + 'eye/hand.bin').catch(() => null); if (!b || new DataView(b).getUint32(0, true) !== 0x48455945) return null; const h = new Uint32Array(b, 0, 3), box = new Float32Array(b, 12, 6), v = new Int16Array(b, 36, h[1] * 6), ix = new Uint16Array(b.slice(36 + h[1] * 12, 36 + h[1] * 12 + h[2] * 2)); const P = new Float32Array(h[1] * 3), N = new Float32Array(h[1] * 3);
    for (let i = 0; i < h[1]; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = box[k] + (v[i * 6 + k] / 32767) * box[3 + k]; for (let k = 0; k < 3; k++) N[i * 3 + k] = v[i * 6 + 3 + k] / 32767; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  }
  /** points on a head: half of them everywhere, half where the face is */
  private static cloud(n: number, seed: number) {
    let sd = 77 + seed * 991; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const P = new Float32Array((n + 2) * 3), N = new Float32Array((n + 2) * 4); for (let i = 0; i < n; i++) { const a = (0.5 + i * 0.7548776662) % 1, b = (0.5 + i * 0.5698402910) % 1, f = i % 5 < 3; const th = f ? (a * 2 - 1) * 1.05 : (a * 2 - 1) * 2.1, y = f ? 0.02 + 0.84 * b : -0.62 + 1.75 * b; P.set([uOf(th + 0.004 * (r() - 0.5)), vOf(y + 0.004 * (r() - 0.5)), 0], i * 3); N.set([0, 0, 0, r()], i * 4); } /* the last two: what shines in their eyes */ P.set([1, 0, 1, -1, 0, 1], n * 3); N.set([0, 0, 0, 0.3, 0, 0, 0, 0.6], n * 4);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 4)); return g;
  }
  private static shell(h: THREE.BufferGeometry, n: number) {
    let sd = 4711; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const p = h.attributes.position.array as Float32Array, m = h.attributes.aN.array as Float32Array, ix = h.index!.array as Uint16Array, T = ix.length / 3, cdf = new Float32Array(T); let sum = 0; for (let t = 0; t < T; t++) { const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3; const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; sum += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); cdf[t] = sum; }
    const P = new Float32Array(n * 3), N = new Float32Array(n * 4); let t = 0; for (let i = 0; i < n; i++) { const w = (i + r()) / n * sum; while (t < T - 1 && cdf[t] < w) t++; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3, k = 1 - u - v; for (let j = 0; j < 3; j++) { P[i * 3 + j] = p[a + j] * k + p[b + j] * u + p[c + j] * v; N[i * 4 + j] = m[a + j] * k + m[b + j] * u + m[c + j] * v; } N[i * 4 + 3] = r(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 4)); return g;
  }
  private build(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const geo = grid(tier ? 110 : 64, tier ? 170 : 96), dots = [0, 1, 2].map(i => Giants.cloud(tier ? 46000 : 13000, i)), palm = this.hand ? Giants.shell(this.hand, tier ? 34000 : 10000) : null;
    const COMMON = /* glsl */ `${EYE_GLSL}${FACE_GLSL}${MAP} uniform sampler2D tG0,tG1; uniform vec4 uGi; /* x eyes, y awake, z who, w metres per unit */ uniform vec3 uGd; /* moved since the last picture */ uniform vec4 uFlame; /* the heart, small now: where it hovers, how bright */ uniform vec4 uGl; /* where they look (sideways, up) */ uniform vec4 uPh; /* x come together, y gone again */ uniform mat4 uMod;
      /* the light comes from the axis, from the side: half of every face stays night */
      vec3 gLamp(){ vec3 q=uFlame.xyz; if(uGi.z<8.5) q=vec3(q.x,uMod[3].y+0.66*uGi.w,uMod[3].z+(uGi.z<0.5?0.66:uGi.z<1.5?0.36:0.60)*uGi.w); return q; }
      /* how much light this place of the head gets from the lamp, with what is dark by itself: the gap between the lids, the line of the mouth, the brows. cl: cloth and hair */
      float gTone(vec3 p, vec3 nl, vec3 lo, float ao, inout float cl){ float T=max(dot(nl,lo)*1.06-0.06,0.0); T=T*sqrt(T)*0.96*mix(0.16,1.0,ao*ao);
      #ifndef HAND
        float x=abs(p.x), front=smoothstep(0.10,0.22,p.z), who=uGi.z; if(who<0.5){ /* the veil and its hem */ float oy=clamp((p.y+0.34)/1.115,0.0,1.0), o=0.306*pow(max(sin(3.14159*pow(oy,0.80)),0.0),0.62)-0.012, op=max(x-o-0.010*sin(p.y*9.0+2.0*step(0.0,p.x)),p.y-0.775+0.16*x*x/0.09); cl=mix(cl,smoothstep(-0.004,0.004,op),step(-0.20,p.y)*step(-0.02,p.z)); float hem=step(-0.02,p.z)*step(-0.24,p.y); T*=mix(mix(1.0,smoothstep(0.0,-0.070,op)*0.85+0.15,hem),0.42+1.25*hem*exp(-fSq((op-0.018)/0.016))+0.55*hem*exp(-fSq((op-0.082)/0.008)),cl); }
        else T*=mix(1.0,p.y<-0.2?0.26:who<1.5?0.34:0.16,cl);
        float sk=1.0-cl, mw=fP(0.101,0.114,0.088), my=fP(0.184,0.180,0.200), u=x/mw, k=max(1.0-u*u,0.0), ym=my+fP(0.021,0.020,0.024)*u*u-0.0045*fBump(x,0.022), LL=fP(1.06,0.80,0.84), yt=ym+0.040*LL*pow(k+1e-4,0.62), yb=ym-0.054*LL*pow(k+1e-4,0.60); T*=1.0-0.92*exp(-fSq((p.y-ym)/0.0085))*smoothstep(1.12,0.80,u)*front*sk; T*=1.0-0.30*smoothstep(yb-0.004,yb+0.004,p.y)*smoothstep(yt+0.004,yt-0.004,p.y)*step(u,1.0)*front*sk;
        vec3 Ey=fEye(); float bx=clamp((x-0.045)/0.185,0.0,1.0), by=Ey.y+fP(0.118,0.106,0.128)+0.030*sin(bx*2.5)-0.024*bx*bx, bw=fP(0.0135,0.0185,0.0110)*(1.0-0.60*bx)*smoothstep(-0.02,0.10,bx); T*=1.0-0.88*smoothstep(bw*1.6,bw*0.5,abs(p.y-by))*step(0.035,x)*smoothstep(0.250,0.215,x)*front*sk;
        vec3 e=vec3(x-Ey.x,p.y-Ey.y,p.z-Ey.z); float rr=length(e), aa=atan(e.x,max(e.z,1e-4)), bb=asin(clamp(e.y/max(rr,1e-4),-1.0,1.0)); vec2 L=fLids(aa-0.03); float at=step(rr,0.165)*step(0.0,e.z)*step(abs(aa-0.03),0.78); T*=1.0-0.97*at*smoothstep(-0.03,0.02,bb-L.x)*smoothstep(-0.03,0.03,L.y-bb); T*=1.0-0.9*at*exp(-fSq((bb-L.y-0.012)/0.050)); T*=smoothstep(-0.52,-0.10,p.y);
      #else
        T*=smoothstep(-1.15,-0.60,p.z); cl=0.0;
      #endif
        return T; }`;
    const make = (k: number, who: number): Giant => {
      const u = new THREE.Vector4(0, 0, who, 24), look = new THREE.Vector4(), ph = new THREE.Vector4(), del = new THREE.Vector3(), hand = who === 9, mesh = new THREE.Group(), defines: Record<string, any> = hand ? { HAND: 1 } : {}; const un = { ...E, tG0: { value: this.rts[k]?.textures[0] ?? null }, tG1: { value: this.rts[k]?.textures[1] ?? null }, uGi: { value: u }, uGl: { value: look }, uGd: { value: del }, uPh: { value: ph }, uMod: { value: mesh.matrixWorld } };
      /* the body behind the lights: black, with no more on it than the glow of those that burn there */
      const m = gbufferMaterial(ctx.U, { name: 'eyeGiant', side: THREE.DoubleSide, defines, uniforms: un, vertex: /* glsl */ `${COMMON} varying vec3 vW,vP,vG;
        #ifdef HAND
        attribute vec3 aN; void main(){ vec3 p=position-aN*0.010; vP=p; vG=aN;
        #else
        void main(){ vec2 uv=position.xy; vec4 a=textureLod(tG0,uv,0.0); float r=max(mix(a.x,a.y,uGi.x)-0.014,0.0), th=gA(uv.x), y=gY(uv.y); vec3 p=vec3(sin(th)*r,y,Z0+cos(th)*r); vP=p; vG=vec3(uv,r);
        #endif
        vW=(uMod*vec4(p,1.0)).xyz; gl_Position=uViewProjJ*vec4(vW,1.0); }`, fragment: /* glsl */ `${COMMON} varying vec3 vW,vP,vG;
        void main(){ float on=smoothstep(0.35,0.95,uPh.x)*(1.0-smoothstep(0.0,0.45,uPh.y)); vec4 bn=l_blue(gl_FragCoord.xy,uFrame); if(on<bn.z*0.98+0.01) discard; gWho=uGi.z>8.5?0.0:uGi.z; gOpen=uGi.x; float cl=0.0, ao=1.0; vec3 nl;
        #ifdef HAND
        nl=normalize(vG); if(vP.z<-1.1||dot(mat3(uMod)*nl,uCam-vW)<0.0) discard;
        #else
        if(vG.z<0.012||vP.y<-0.60+0.12*bn.y) discard; vec4 a=texture(tG0,vG.xy), q=texture(tG1,vG.xy); nl=normalize(mix(gDec(q.xy),gDec(q.zw),uGi.x)); ao=a.z; cl=smoothstep(0.4,0.6,a.w);
        #endif
        mat3 M=mat3(uMod); vec3 l=normalize(gLamp()-vW), lo=normalize(l*M); float T=gTone(vP,nl,lo,ao,cl); vec3 c=vec3(1.0,0.43,0.15)*T*T*0.040*on*min(uFlame.w,1.0); lucyOut(c,0.0,normalize(M*nl),vec3(0.0),1.0,0.0); vec4 pa=uPrevViewProj*vec4(vW,1.0), pb=uPrevViewProj*vec4(vW-uGd,1.0); gNrmVel.zw=clamp((pb.xy/pb.w-pa.xy/pa.w)*0.5,-1.0,1.0); }` });
      const o = new THREE.Mesh(hand ? this.hand! : geo, m); o.frustumCulled = false; o.name = 'giant' + who; mesh.add(o); this.group.add(mesh);
      const pm = fxMaterial(ctx.U, { name: 'eyeGiantFire', defines, uniforms: un, vertex: /* glsl */ `${COMMON} attribute vec4 aN; varying vec3 vC;
        #ifndef HAND
        float gU(float th, float s){ float x=th/3.14159265; for(int i=0;i<2;i++){ float q=s*s, q2=q*q; s-=(0.42*s+0.58*q2*s-x)/(0.42+2.9*q2); } return clamp(s,-1.0,1.0); }
        float gV(float y, float s){ float q=y-0.40; if(q<0.0){ float a=max(-s,0.0), x=-q/1.75; for(int i=0;i<2;i++) a-=(0.36*a+0.64*a*a*a-x)/(0.36+1.92*a*a); return -clamp(a,0.0,1.0); } float a=max(s,0.0), x=q/0.76; for(int i=0;i<2;i++) a-=(0.829*a+0.171*a*a*a-x)/(0.829+0.513*a*a); return clamp(a,0.0,1.0); }
        /* nose, brow and lips throw their shadow */ float walk(vec3 p, vec3 n, vec3 l, vec2 uv){ float sh=1.0; vec2 s=uv*2.0-1.0; for(int i=0;i<6;i++){ float k=(float(i)+0.6)/6.0, t=0.012+0.44*k*k; vec3 q=p+n*0.022+l*t; float r=length(vec2(q.x,q.z-Z0)); s.x=gU(atan(q.x,q.z-Z0),s.x); s.y=gV(q.y,s.y); vec4 a=textureLod(tG0,s*0.5+0.5,0.0); float R=mix(a.x,a.y,uGi.x), w=0.020+0.085*t; sh=min(sh,smoothstep(-w,w*0.8,r-R)); } return sh; }
        #endif
        void main(){ vC=vec3(0.0); gl_Position=vec4(2.0,2.0,2.0,1.0); gl_PointSize=1.0; if(uPh.x<=0.001||uPh.y>=0.999) return; gWho=uGi.z>8.5?0.0:uGi.z; gOpen=uGi.x; float xi=aN.w; vec3 rn=l_hash33(vec3(position.xy*vec2(7919.0,6133.0),xi*4001.0+uGi.z)); float A=smoothstep(rn.x*0.50,rn.x*0.50+0.50,uPh.x), S=smoothstep(rn.y*0.40,rn.y*0.40+0.60,uPh.y), held=A*A*(1.0-S); bool star=fract(xi*91.7)<0.13; if(held<0.02&&!star) return;
          vec3 p, nl; float ao=1.0, cl=0.0, eye=0.0, T;
        #ifdef HAND
          p=position; nl=normalize(aN.xyz);
        #else
          vec2 uv=position.xy; if(position.z>0.5){ vec3 Ey=fEye(); eye=1.0; float aa=uGl.x*0.9, bb=uGl.y-0.10; nl=vec3(sin(aa)*cos(bb),sin(bb),cos(aa)*cos(bb)); p=vec3(position.x*Ey.x,Ey.y,Ey.z)+nl*0.150; }
          else { vec4 a=textureLod(tG0,uv,0.0), q=textureLod(tG1,uv,0.0); float r=mix(a.x,a.y,uGi.x), th=gA(uv.x), y=gY(uv.y); if(r<0.03) return; p=vec3(sin(th)*r,y,Z0+cos(th)*r); nl=normalize(mix(gDec(q.xy),gDec(q.zw),uGi.x)); ao=a.z; cl=smoothstep(0.4,0.6,a.w); }
        #endif
          mat3 M=mat3(uMod); vec3 W=(uMod*vec4(p,1.0)).xyz, n=normalize(M*nl), v=normalize(uCam-W), lo=normalize(normalize(gLamp()-W)*M);
          if(eye>0.5) T=1.0; else { float nv=dot(n,v);
        #ifdef HAND
            nv=abs(nv);
        #endif
            T=gTone(p,nl,lo,ao,cl)*smoothstep(-0.05,0.12,nv);
        #ifndef HAND
            if(xi<T&&held>0.02) T*=walk(p,nl,lo,uv); /* and the far contour, hardly more than guessed */ T=max(T,0.085*smoothstep(0.42,0.05,nv)*step(0.0,nv)*smoothstep(-0.35,0.0,p.y)*(0.4+0.6*ao));
        #endif
          }
          /* his brow and nose are nearest to the lamp: fewer and quieter there, or they run together into white */ float on=xi<T*(uGi.z>0.5&&uGi.z<1.5&&eye<0.5?mix(1.0,0.74,smoothstep(0.35,0.85,T)):1.0)?1.0:0.0, face=held*on; if(face<0.01&&!star) return;
          vec3 dir=normalize(rn*2.0-1.0+1e-3); { float q=1.0-A, a=q*q*1.3; vec3 o=dir*vec3(1.0,0.8,1.0)*(16.0+95.0*rn.z)*q*q; o.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*o.xz; W+=o+(n*0.7+dir*0.9+vec3(0.0,0.28,0.0))*(9.0+80.0*rn.z*rn.z)*S*S; }
          vec4 q=uViewProjJ*vec4(W,1.0); if(q.w<1.0) return; float ppm=uRes.y*0.5/(q.w*uCamNF.z), ps=uRes.y/540.0, spark=step(0.965,rn.y), px=uGi.w*0.0027*(0.75+0.7*rn.z)*(1.0+0.9*spark)*(1.0+1.3*eye)*ppm, e=clamp(px,0.56+0.08*ps,1.9*ps), k=min(px/e,1.0);
          vec3 warm=mix(vec3(1.0,0.37,0.10),vec3(1.0,0.79,0.49),smoothstep(0.10,0.90,T))*(0.46+0.92*T)*(uGi.z>0.5&&uGi.z<1.5?mix(1.0,0.40,smoothstep(0.20,0.75,T)):1.0)*(0.45+0.95*rn.x)*(1.0+2.4*spark)*mix(1.0,0.62,cl)*(0.93+0.07*sin(uT*(3.0+4.0*rn.z)+xi*60.0)); if(eye>0.5) warm=vec3(1.0,0.80,0.52)*3.2*smoothstep(0.12,0.30,uGi.x); vec3 far=mix(vec3(1.0,0.62,0.30),vec3(0.86,0.90,1.0),step(0.72,rn.x))*(0.35+2.6*rn.z*rn.z*rn.z);
          vC=(warm*face*min(uFlame.w,1.0)+far*(star?1.0-held:0.0)*smoothstep(0.0,0.22,uPh.x)*(1.0-smoothstep(0.55,1.0,uPh.y)))*k*k*1.25*smoothstep(1.5,7.0,q.w); gl_Position=q; gl_Position.xyz+=vec3(0.0); gl_PointSize=e*5.2; }`, fragment: /* glsl */ `varying vec3 vC; void main(){ vec2 q=(gl_PointCoord-0.5)*5.2; float r2=dot(q,q); gl_FragColor=vec4(vC*(exp(-r2*0.95)+0.055*exp(-r2*0.28)),0.0); }` });
      const fire = new THREE.Points(hand ? palm! : dots[who], pm); fire.frustumCulled = false; fire.renderOrder = 7; fire.name = 'giantFire' + who; fire.visible = false; this.fire.add(fire); return { mesh, fire, u, look, ph, del, who, t: 0, yaw: 0, pitch: 0, roll: 0 };
    };
    /* where they are: x, height of the chin, metres ahead of her at second t, how tall a head is, how they are turned */
    const put = (g: Giant, t: number, x: number, y: number, ahead: number, s: number, yaw: number, pitch = 0, roll = 0) => { g.t = t; g.yaw = yaw; g.pitch = pitch; g.roll = roll; g.u.w = s; g.mesh.position.set(x, y, zAt(t) - ahead); g.mesh.scale.setScalar(s); g.mesh.rotation.set(-pitch, yaw, roll, 'YXZ'); this.all.push(g); };
    put(make(0, 0), 113, -23.4, 4.5, 25, 25, 0.62, 0.03, -0.05); put(make(1, 1), 114.6, 32.0, 1.6, 26, 33, -0.62, 0.0, 0.05); put(make(2, 2), 118.6, -11.5, 0.5, 24, 17.5, 0.50, 0.26, -0.10);
    if (this.hand) { /* a palm held out to her from below, and very close a hand that shelters her as one shelters a flame */ const a = make(3, 9), b = make(3, 9), c = make(3, 9); put(a, 111.4, 0, -30, 0, 22, Math.PI); this.palm = a; const turn = (g: Giant, y: THREE.Vector3, z: THREE.Vector3) => { const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z).normalize(), y, z); g.q = new THREE.Quaternion().setFromRotationMatrix(m); }; b.mesh.visible = false; b.u.w = 13.5; { const z = new THREE.Vector3(-0.36, 0.90, -0.10).normalize(), y = new THREE.Vector3(-0.86, -0.30, 0.42); y.addScaledVector(z, -y.dot(z)).normalize(); turn(b, y, z); } put(c, 117.2, -13.4, 8.2, 16.5, 13.5, 0); { const z = new THREE.Vector3(0.34, 0.91, -0.08).normalize(), y = new THREE.Vector3(0.88, -0.28, 0.40); y.addScaledVector(z, -y.dot(z)).normalize(); turn(c, y, z); } }
  }
  private tidy(g: Giant) { g.mesh.updateMatrixWorld(); g.fire.visible = g.mesh.visible && g.ph.x > 0.001 && g.ph.y < 0.999; }
  /** they were always there; one sees them when she comes near. Then they open their eyes */
  update(t: number, player: THREE.Vector3, dt: number, G: THREE.Vector4[]) {
    const on = t > T.calm - 0.6 && t < T.notice + 1; this.group.visible = this.fire.visible = on; G.forEach((q, i) => { const a = this.all[i]; if (a && on) q.set(a.mesh.position.x, a.mesh.position.y + (a.who === 9 ? 0.1 : 0.42) * a.u.w, a.mesh.position.z, a.u.w * (a.who === 9 ? 0.45 : 0.80)); else q.set(0, -1e5, 0, 1); }); if (!on) return; for (const g of this.all) { const d = player.z - g.mesh.position.z; if (g === this.palm) { /* it rises under her, carries her a little way, lets her go */ const up = smoother(107.9, 109.6, t) * (1 - smoother(110.8, 112.3, t)), away = smoother(110.7, 112.6, t), px = g.mesh.position.x, py = g.mesh.position.y, pz = g.mesh.position.z; const x = player.x * 0.82 + 0.9, y = lerp(player.y - 30, player.y - 4.4 + 0.35 * Math.sin(t * 1.7), up), z = player.z - 1.4 + 16 * away; const lag = dt > 0 && this.seen ? 1 - Math.exp(-dt / 0.35) : 1; const nx = px + (x - px) * lag, ny = this.seen && dt > 0 ? py + (y - py) * (1 - Math.exp(-dt / 0.12)) : y; g.mesh.position.set(nx, ny, z); if (dt > 0 && this.seen) g.del.set(nx - px, ny - py, z - pz); else g.del.set(0, 0, 0); this.seen = true; g.mesh.rotation.set(0.10 + 0.05 * Math.sin(t * 0.9) - 0.30 * away, Math.PI - 0.05, 0.05 * Math.sin(t * 0.7) + (player.x - nx) * 0.02, 'YXZ'); g.u.y = smooth(107.8, 109.0, t) * (1 - smooth(111.7, 112.5, t)); g.mesh.visible = up > 0.002; g.ph.set(smooth(107.6, 109.5, t), smooth(110.7, 112.6, t), 0, 0); this.tidy(g); continue; } g.mesh.visible = d > (g.who === 9 ? -22 : -40) && d < 190; const near = g.who === 9 ? smoother(44, 27, d) : g.who === 2 ? smoother(84, 48, d) : smoother(105, 58, d); g.u.y = near * smooth(T.calm - 0.6, T.calm + 1.6, t); /* they gather while he comes, and as he passes they are stars again */ g.ph.set(g.u.y, g.who === 9 ? smooth(10, -14, d) : smooth(20, -20, d), 0, 0); g.u.x = g.who === 2 ? 0.80 * smoother(74, 50, d) : g.who === 9 ? 0 : smoother(g.who ? 96 : 60, g.who ? 62 : 27, d) * 0.40; /* their gaze goes with her */ const p = g.mesh.position, s = g.u.w; const dx = player.x - p.x, dy = player.y + 1 - (p.y + 0.48 * s), dz = Math.max(d, 2); const yaw = Math.atan2(dx, dz) - g.yaw, pit = Math.atan2(dy, Math.hypot(dx, dz)) - g.pitch; { /* the lids first, then the eyes, as if from very far away */ const k = dt > 0 ? 1 - Math.exp(-dt / 0.75) : 1, tx = clamp(yaw, -0.36, 0.36) * smooth(0.25, 0.75, g.u.x / 0.6), ty = clamp(pit, -0.16, 0.20); g.look.x += (tx - g.look.x) * k; g.look.y += (ty - g.look.y) * k; } const sw = Math.sin(t * 0.5 + g.who); if (g.q) { g.mesh.quaternion.copy(g.q); g.mesh.rotateX(0.05 * Math.sin(t * 0.6 + g.t)); } else g.mesh.rotation.set(-g.pitch - 0.012 * sw, g.yaw + (g.who === 9 ? 0 : 0.16 * smooth(60, 10, d) * Math.sign(yaw || 1)) + 0.012 * Math.sin(t * 0.37 + g.who * 2), g.roll, 'YXZ'); this.tidy(g); }
  }
}
void AXIS;
