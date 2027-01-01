import * as THREE from 'three';
import { loadBytes } from '../../core/bytes';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { gbufferMaterial } from '../../core/scene-kit';
import { AXIS, EYE_GLSL } from './glsl';
import { grid } from './arch';
import { FACE_GLSL } from './face';
import { T, clamp, lerp, smooth, smoother, zAt } from './time';

/**
 * Who has been in here all along. Three faces and an open hand, twenty metres high, woven of the same thread as everything else.
 * Each head is baked once from its distance field: radius and normal around a vertical axis, eyes closed and eyes open. Its meridians are the threads.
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

interface Giant { del: THREE.Vector3; q?: THREE.Quaternion; mesh: THREE.Group; u: THREE.Vector4; look: THREE.Vector4; who: number; t: number; yaw: number; pitch: number; roll: number }
export class Giants {
  readonly group = new THREE.Group(); private all: Giant[] = []; private rts: THREE.WebGLRenderTarget[] = [];
  static async make(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const g = new Giants(); const w = tier ? 640 : 288, h = tier ? 960 : 432; const pass = new Pass(BAKE, { uWho: { value: 0 } }, { name: 'eyeFaces' }); await pass.compile(ctx.renderer).catch(() => {});
    for (const who of [0, 1, 2]) { const rt = makeRT(w, h, { count: 2, mips: true, name: 'eyeFace' + who }); for (const t of rt.textures) { t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; } const old = ctx.renderer.getRenderTarget(); pass.set('uWho', who); pass.render(ctx.renderer, rt); ctx.renderer.setRenderTarget(old); g.rts.push(rt); await ctx.breathe(); } pass.dispose();
    g.hand = await Giants.cut(); g.build(ctx, E, tier); return g;
  }
  private hand: THREE.BufferGeometry | null = null; private palm: Giant | null = null; private seen = false; readonly veils: { g: Giant; U: Record<string, { value: any }> }[] = [];
  /** the open hand: a mesh cut by tools/eye/sculpt.mjs --hand */
  private static async cut() {
    const b = await loadBytes((import.meta as any).env.BASE_URL + 'eye/hand.bin').catch(() => null); if (!b || new DataView(b).getUint32(0, true) !== 0x48455945) return null; const h = new Uint32Array(b, 0, 3), box = new Float32Array(b, 12, 6), v = new Int16Array(b, 36, h[1] * 6), ix = new Uint16Array(b.slice(36 + h[1] * 12, 36 + h[1] * 12 + h[2] * 2)); const P = new Float32Array(h[1] * 3), N = new Float32Array(h[1] * 3);
    for (let i = 0; i < h[1]; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = box[k] + (v[i * 6 + k] / 32767) * box[3 + k]; for (let k = 0; k < 3; k++) N[i * 3 + k] = v[i * 6 + 3 + k] / 32767; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  }
  private build(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const geo = grid(tier ? 150 : 72, tier ? 230 : 110); const COMMON = /* glsl */ `${EYE_GLSL}${FACE_GLSL}${MAP} uniform sampler2D tG0,tG1; uniform vec4 uGi; /* x eyes, y awake, z who, w metres per unit */ uniform vec3 uGd; /* moved since the last picture */ uniform vec4 uFlame; /* the heart, small now: where it hovers, how bright */ uniform vec4 uGl; /* where they look (sideways, up), z breath, w which sheet */ `;
    const make = (k: number, who: number): Giant => {
      const u = new THREE.Vector4(0, 0, who, 24), look = new THREE.Vector4(), del = new THREE.Vector3(); const hand = who === 9; const mk = () => { const l = look; const m = gbufferMaterial(ctx.U, { name: 'eyeGiant', side: THREE.DoubleSide, defines: hand ? { HAND: 1 } : {}, uniforms: { ...E, tG0: { value: this.rts[k]?.textures[0] ?? null }, tG1: { value: this.rts[k]?.textures[1] ?? null }, uGi: { value: u }, uGl: { value: l }, uGd: { value: del } }, vertex: /* glsl */ `${COMMON} varying vec3 vW,vP; varying vec4 vG;
        #ifdef HAND
        attribute vec3 aN; void main(){ vec3 p=position; vP=p; vG=vec4(aN,0.0); vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; gl_Position=uViewProjJ*w; }
        #else
        void main(){ vec2 uv=position.xy; vec4 a=textureLod(tG0,uv,0.0); float r=mix(a.x,a.y,uGi.x), th=gA(uv.x), y=gY(uv.y); vec3 p=vec3(sin(th)*r,y,Z0+cos(th)*r); vP=p; vG=vec4(uv,1.0,0.0); vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; gl_Position=uViewProjJ*w; }
        #endif`, fragment: /* glsl */ `${COMMON} varying vec3 vW,vP; varying vec4 vG;
        /* hairlines of gold: as many as the eye can hold, finer ones appear in between as she comes closer */
        float threads(float x, float w, float fw){ float pit=max(15.0,uRes.y/44.0), lv=log2(max(1.0/max(fw*pit,1e-6),1.0)), l0=floor(lv), f=smoothstep(0.30,1.0,fract(lv)); float s=0.0; for(int i=0;i<2;i++){ float n=exp2(l0+float(i)); float d=abs(fract(x*n)-0.5), e=fw*n*0.80; float k=i==0?1.0:f; float ww=w*(i==0?1.0:0.80); float cov=smoothstep(ww+e,max(ww-e,-0.02),d); s=max(s,k*mix(cov,ww*1.7,smoothstep(0.22,0.50,e))); } return s; }
        /* light goes into skin and comes out redder, most of all where the shadow begins */
        vec3 flesh(float nl, float sh){ const vec3 w=vec3(0.30,0.17,0.11); vec3 d=max((nl+w)/(1.0+w),0.0); return d*vec3(pow(sh,0.76),sh,sh*(0.65+0.35*sh)); }
        float ggx(vec3 n, vec3 v, vec3 l, float r){ vec3 h=normalize(l+v); float nh=max(dot(n,h),0.0), nl=max(dot(n,l),0.0), nv=max(dot(n,v),0.02), a=r*r, a2=a*a; float D=a2/(L_PI*l_sq(nh*nh*(a2-1.0)+1.0)), k=a*0.5; float G=1.0/((nl*(1.0-k)+k)*(nv*(1.0-k)+k)*4.0); float F=0.028+0.972*pow(1.0-max(dot(v,h),0.0),5.0); return D*G*F*nl; }
        #ifndef HAND
        /* the way back from a place in space to the sheet: two steps of Newton from the last guess */
        float gU(float th, float s){ float x=th/3.14159265; for(int i=0;i<2;i++){ float q=s*s, q2=q*q; s-=(0.42*s+0.58*q2*s-x)/(0.42+2.9*q2); } return clamp(s,-1.0,1.0); }
        float gV(float y, float s){ float q=y-0.40; if(q<0.0){ float a=max(-s,0.0), x=-q/1.75; for(int i=0;i<2;i++) a-=(0.36*a+0.64*a*a*a-x)/(0.36+1.92*a*a); return -clamp(a,0.0,1.0); } float a=max(s,0.0), x=q/0.76; for(int i=0;i<2;i++) a-=(0.829*a+0.171*a*a*a-x)/(0.829+0.513*a*a); return clamp(a,0.0,1.0); }
        /* does her light reach this pore? A walk over the relief towards her: nose, brow, lips and cloth throw real shadows */
        float walk(vec3 p, vec3 n, vec3 l, vec2 uv, float j, float soft){ float sh=1.0; vec2 s=uv*2.0-1.0; for(int i=0;i<9;i++){ float k=(float(i)+j)/9.0, t=0.010+0.46*k*k; vec3 q=p+n*mix(0.0115,0.028,soft)+l*t; float r=length(vec2(q.x,q.z-Z0)); s.x=gU(atan(q.x,q.z-Z0),s.x); s.y=gV(q.y,s.y); vec4 a=textureLod(tG0,s*0.5+0.5,0.0); float R=mix(a.x,a.y,uGi.x); float w=0.012+0.085*t+0.016*soft; sh=min(sh,smoothstep(-w,w*0.8,r-R)); } return sh; }
        #endif
        void main(){ gWho=uGi.z>8.5?0.0:uGi.z; gOpen=uGi.x; vec3 p=vP; float who=uGi.z; mat3 M=mat3(modelMatrix); vec3 v=normalize(uCam-vW); float dst=distance(vW,uCam), pxm=dst*uCamNF.z*2.0/uRes.y/uGi.w; /* one pixel in units of a head */
        #ifdef HAND
          float e=max(pxm*0.7,0.0012); vec3 nl=vec3(0.0); for(int i=0;i<4;i++){ vec3 o=vec3(i==0||i==3?1.0:-1.0,i==1||i==3?1.0:-1.0,i==2||i==3?1.0:-1.0); nl+=o*fHand(p+o*e); } nl=normalize(nl+gDec(vG.xy)*1e-4); fHand(p); float nail=gNail, cloth=gCuff; vec4 a=vec4(0.0,0.0,vG.z,0.0); float end=smoothstep(-1.20,-0.70,p.z);
        #else
          vec2 uv=vG.xy; vec4 a=texture(tG0,uv), q=texture(tG1,uv); float r=mix(a.x,a.y,uGi.x); if(r<0.012) discard; vec3 nl=normalize(mix(gDec(q.xy),gDec(q.zw),uGi.x)); float cloth=smoothstep(0.4,0.6,a.w), end=smoothstep(-1.30,-0.62,p.y);
        #endif
          vec4 bn=l_blue(gl_FragCoord.xy,uFrame); if(end*1.05<bn.y*0.6||uGi.y<bn.z*0.9) discard; float ao=clamp(a.z,0.0,1.0); vec3 ng=normalize(M*nl);
          /* pores and the finest creases: only near enough to be seen */
          float near=1.0-smoothstep(0.0012,0.0045,pxm); vec3 mi=textureLod(tNoise3,p*vec3(9.0,7.0,9.0),0.0).xyz-0.5, m2=textureLod(tNoise3,p*3.1+0.3,0.0).xyz-0.5; vec3 n=normalize(ng+(mi*0.20*near+m2*0.05)*(1.0-cloth)); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); if(dot(ng,v)<0.0) ng=-ng;
          /* the heart is the lamp. There is no other: what it does not reach stays dark */
          vec3 d=uFlame.xyz-vW; float r2=dot(d,d); vec3 l=d*inversesqrt(r2+1e-3); float flick=0.965+0.07*textureLod(tNoise2,vec2(uT*0.31,0.4),0.0).x; float I=1050.0/(r2+230.0)*flick*uFlame.w; const vec3 LC=vec3(1.0,0.745,0.470); vec3 lo=normalize(l*M);
        #ifdef HAND
          float sh=1.0; for(int i=0;i<4;i++){ float t=0.018+0.034*(float(i)+bn.x)*(1.0+0.5*float(i)); sh=min(sh,smoothstep(-0.10*t,0.16*t,fHand(p+nl*0.004+lo*t))); }
        #else
          float sh=walk(p,nl,lo,uv,bn.x,max(cloth,0.62));
        #endif
          
        #ifndef HAND
          { vec3 gn=normalize(cross(dFdx(vW),dFdy(vW))+1e-9); float st=abs(dot(gn,normalize(M*vec3(p.x,0.0,p.z-Z0)))); ao*=mix(1.0,smoothstep(0.10,0.42,st),smoothstep(0.10,-0.02,p.y)); }
        #endif
          float nlg=dot(n,l); vec3 c, alb, sheen=vec3(0.0); float rough=0.5;
          /* ---- skin */
          vec3 sk=who<0.5?vec3(0.255,0.130,0.076):who<1.5?vec3(0.195,0.103,0.064):who<2.5?vec3(0.310,0.168,0.100):vec3(0.250,0.128,0.074); sk*=0.86+0.55*(textureLod(tNoise3,p*1.7+0.6,0.0).x-0.35)+mi.x*0.22*near; float oil=0.55, lines=0.0;
        #ifndef HAND
          float x=abs(p.x), front=smoothstep(0.12,0.24,p.z); { /* lips, brows, the shade of a life around the eyes */ float mw=fP(0.101,0.114,0.088), my=fP(0.184,0.180,0.200), u=x/mw, k=max(1.0-u*u,0.0), ym=my+fP(0.021,0.020,0.024)*u*u-0.0045*fBump(x,0.022), LL=fP(1.06,0.80,0.84); float yt=ym+0.040*LL*pow(k+1e-4,0.62)+0.0065*fBump(x-0.023,0.016)*LL, yb=ym-0.054*LL*pow(k+1e-4,0.60); float e=0.0035+pxm; float lip=smoothstep(yb-e,yb+e,p.y)*smoothstep(yt+e,yt-e,p.y)*step(u,1.0)*front*(1.0-cloth); sk=mix(sk,sk*vec3(0.92,0.62,0.66)+vec3(0.018,0.0,0.003),lip*0.85); sk*=1.0-0.55*exp(-l_sq((p.y-ym)/(0.0035+pxm)))*smoothstep(1.08,0.85,u)*front; oil=mix(oil,0.9,lip); n=normalize(n+M*vec3(0.0,0.0,0.0)); 
            vec3 E=fEye(); vec2 br=vec2(x,p.y); float bx=clamp((x-0.045)/0.185,0.0,1.0), by=E.y+fP(0.118,0.106,0.128)+0.030*sin(bx*2.5)-0.024*bx*bx; float bw=fP(0.0125,0.0175,0.0100)*(1.0-0.62*bx)*smoothstep(-0.02,0.10,bx); float st=textureLod(tNoise2,vec2(p.x*13.0+p.y*7.0*sign(p.x),p.y*4.0-p.x*2.0),0.0).x; float hs=0.5+0.5*sin((p.x*sign(p.x)*1.0-(p.y-by)*(2.6-4.0*bx))*420.0+st*9.0); float brow=smoothstep(bw*1.5,bw*0.35,abs(p.y-by)+0.012*(st-0.5))*mix(0.80,0.45+0.55*hs,near)*step(0.035,x)*smoothstep(0.250,0.215,x)*front*(1.0-cloth); sk=mix(sk,who>0.5&&who<1.5?vec3(0.125,0.112,0.100):vec3(0.012,0.008,0.006),brow*0.90); oil*=1.0-0.8*brow; sk*=1.0-0.26*exp(-l_sq(length((br-E.xy-vec2(0.0,-0.010))/vec2(0.125,0.080))))*front;
            /* gold runs over the skin where the form turns, never near the eyes and the mouth */ float ph=atan(p.x,p.z-Z0)*20.0/6.2831853+0.55*nl.x+0.30*nl.y; float fw=clamp(length(vec2(dFdx(ph),dFdy(ph))),1e-5,1.0); float de=length((br-E.xy)/vec2(0.170,0.125)), dm=length((br-vec2(0.0,my))/vec2(0.185,0.115)); lines=threads(ph,0.016,fw)*smoothstep(1.0,1.9,min(de,dm))*(1.0-cloth)*smoothstep(0.02,0.16,p.y); }
          /* the veil overhangs: contact shade on the skin beside it; under the chin there is night */ if(who<0.5){ float oy=clamp((p.y+0.34)/1.115,0.0,1.0), o=0.306*pow(sin(3.14159*pow(oy,0.80)),0.62)-0.012; float op=max(x-o-0.010*sin(p.y*9.0+2.0*step(0.0,p.x)),p.y-0.775+0.16*x*x/0.09); cloth=mix(cloth,smoothstep(-pxm,pxm,op),step(-0.20,p.y)*step(-0.02,p.z)); ao*=mix(1.0,mix(0.06,1.0,smoothstep(0.0,-0.055,op))*mix(1.0,smoothstep(-0.02,-0.150,op),smoothstep(0.22,0.05,p.y)),1.0-cloth); } ao*=mix(1.0,smoothstep(-0.24,0.05,p.y),(1.0-cloth)*(who<0.5?1.0:0.85));
        #else
          { /* nails: smooth, pale at the root, a rim of light at the edge */ sk=mix(sk,vec3(0.46,0.270,0.190),nail*0.75); oil=mix(oil,2.4,nail); sk=mix(sk,sk*vec3(1.25,1.02,0.96),smoothstep(-0.01,0.05,p.y)*0.6); /* the palm is paler */ }
        #endif
          vec3 dif=flesh(nlg,sh); c=sk*dif*LC*I*1.55*mix(ao*0.6,1.0,ao); float spA=ggx(n,v,l,0.46), spB=ggx(n,v,l,0.24); c+=LC*I*sh*ao*(spA*0.95+spB*0.30*oil)*(uGi.z>8.5?0.75:1.35); rough=0.48;
          /* where there is little flesh between her and us it glows red */
        #ifdef HAND
          float thin=smoothstep(0.20,0.46,p.z)*(1.0-nail*0.5)+0.5*smoothstep(0.20,0.27,abs(p.x)); c+=vec3(1.0,0.150,0.040)*I*sk.r*0.72*thin*max(0.15-dot(ng,l),0.0)*(0.35+0.65*pow(1.0-abs(dot(ng,v)),1.5));
        #endif
          c=mix(c,c*0.90+vec3(1.0,0.60,0.24)*(0.012+0.50*max(dif.g,0.0)*I),lines*0.24);
          /* ---- cloth and hair */
          if(cloth>0.001){ vec3 cb; float w1=0.0, hair=0.0; float wv=near*0.5;
        #ifdef HAND
            cb=vec3(0.50,0.440,0.370); float cz=(-0.262-0.10*p.y-p.z)/0.060; float ca=atan(p.x,-p.y)*11.0/3.14159265;
        #else
            float cz=9.0, ca=0.0; if(who<0.5){ /* white cotton, a woven border of gold along the hem: it frames her */ cb=vec3(0.560,0.490,0.410); float oy=clamp((p.y+0.34)/1.115,0.0,1.0), o=0.306*pow(sin(3.14159*pow(oy,0.80)),0.62)-0.012; float op=max(x-o-0.010*sin(p.y*9.0+2.0*step(0.0,p.x)),p.y-0.775+0.16*x*x/0.09); cz=p.y>-0.27&&p.z>-0.02?(fMax(x-o-0.010*sin(p.y*9.0+2.0*step(0.0,p.x)),p.y-0.775+0.16*x*x/0.09,0.16)-0.014)/0.088:9.0; ca=atan(p.x,p.y-0.32)*21.0/3.14159265; }
            else if(p.y<(who<1.5?-0.24:-0.15)){ cb=who<1.5?vec3(0.150,0.125,0.165):vec3(0.44,0.30,0.150); } else { hair=1.0; cb=who<1.5?mix(vec3(0.22,0.205,0.19),vec3(0.42,0.395,0.36),smoothstep(0.40,0.10,p.y)):vec3(0.034,0.023,0.017); }
        #endif
            /* long soft slubs of handspun thread; hair in tight curls */ float slub=textureLod(tNoise2,vec2(atan(p.x,p.z+0.1)*1.1,p.y*0.16),0.0).x-0.5; cb*=1.0+0.24*slub*(1.0-hair); vec3 cu=textureLod(tNoise3,p*5.2,clamp(log2(pxm*420.0),0.0,4.0)).xyz-0.5; cb*=1.0+hair*1.4*cu.x; vec3 nc=normalize(ng+M*(cu*hair*0.75+m2*0.10)/uGi.w); float nk=dot(nc,l); float wrap=max((nk+0.22)/1.22,0.0); vec3 k=cb*wrap*sh*LC*I*1.45*mix(0.30,1.0,ao); k+=cb*pow(1.0-max(dot(nc,v),0.0),4.0)*max(nk+0.4,0.0)*sh*LC*I*0.6; /* light comes through a single layer of cotton */ k+=cb*vec3(1.0,0.60,0.34)*max(-nk,0.0)*I*0.16*(1.0-hair); k+=hair*LC*I*sh*ggx(nc,v,l,0.38)*1.2;
            /* the border: two lines and a row of lozenges, as on her loom */ if(cz>-0.1&&cz<1.15){ float pw=clamp(pxm/0.088*1.2,0.02,0.5); k*=mix(1.0,0.10,smoothstep(0.0,0.05,cz)*smoothstep(1.05,1.0,cz)); float ln=max(smoothstep(0.050+pw,0.050-pw,abs(cz-0.09)),max(smoothstep(0.050+pw,0.050-pw,abs(cz-0.93)),0.7*smoothstep(0.022+pw,0.022-pw,abs(cz-0.80)))); float lz=abs(fract(ca)-0.5)*0.86+abs(cz-0.45); float dia=smoothstep(0.31+pw,0.31-pw,lz)-0.85*smoothstep(0.17+pw,0.17-pw,lz)+smoothstep(0.08+pw,0.08-pw,lz); float g=clamp(max(ln,dia),0.0,1.0)*smoothstep(1.15,1.0,cz); vec3 gc=vec3(1.0,0.56,0.17); k=mix(k,gc*(wrap*sh*LC*I*1.15*ao+vec3(0.006))+LC*gc*ggx(nc,v,l,0.30)*sh*I*9.0,g*0.92); }
            /* threads of gold in the darker cloth */ float ph=atan(p.x,p.z-Z0)*30.0/6.2831853; float fw=clamp(length(vec2(dFdx(ph),dFdy(ph))),1e-5,1.0); k+=vec3(1.0,0.58,0.20)*threads(ph,0.040,fw)*(0.010+0.30*wrap*sh*I)*(1.0-hair)*0.30; c=mix(c,k,cloth); rough=mix(rough,0.85,cloth); sk=mix(sk,cb,cloth); }
          alb=sk;
          /* the rest of the world: a breath of cold from the stars, and the far light on the edge of them */
          float nv=max(dot(n,v),0.0); c+=alb*vec3(0.36,0.30,0.95)*0.0085*(0.4+0.6*max(n.y*0.5+0.5,0.0))*ao; c+=vec3(1.0,0.72,0.42)*pow(1.0-nv,5.0)*max(dot(-v,normalize(vec3(0.0,0.10,-1.0))),0.0)*0.10*ao*ao*ao*(0.4+alb.g*2.0);
        #ifndef HAND
          { /* carved by light: ridges that follow the form, as if the head were laid up in thin courses. Broad where the light falls, a hair where it leaves; between them nothing. The veil and the coat are people and stay dark underneath */
            float sd1=who<0.5?1.0:-1.0; vec3 A=normalize(vec3(-0.16*sd1,0.66,0.58)); float q=dot(p,A)*(who<0.5?66.0:who<1.5?47.0:60.0)+0.22*sin(p.x*7.0+p.y*3.0)+0.35*mi.x*near; /* hair is laid in courses twice as broad */ q*=cloth>0.5&&who>0.5?0.5:1.0; float fw=max(length(vec2(dFdx(q),dFdy(q))),1e-4); float robe=cloth*(who<0.5?1.0:smoothstep(-0.20,-0.27,p.y)), hr2=cloth*(1.0-robe);
            float L=l_luma(c), tn=clamp(1.55*L/(L+0.17),0.0,1.0); float wd=mix(0.07,0.76,tn); float f=fract(q)-0.5, d2=abs(f)*2.0; float cov=smoothstep(wd+fw*1.3,wd-fw*1.3,d2); cov=mix(cov,wd,smoothstep(0.28,0.55,fw)); vec3 At=normalize(M*(A-nl*dot(A,nl))); float k=1.0+0.75*clamp(f*2.0/max(wd,0.1),-1.0,1.0)*dot(At,l); vec3 ink=mix(vec3(1.0,0.50,0.18),vec3(1.0,0.86,0.66),tn); ink=mix(ink,vec3(0.90,0.80,0.66),hr2*0.6); vec3 cr=ink*(0.10+1.02*tn*tn)*k*cov+c*0.07;
            /* round the eyes, the nose and the mouth one sees the skin itself: there the courses are only a breath on it */ vec3 fe=fEye(); float zo=min(length(vec2(abs(p.x)-fe.x,p.y-fe.y-0.02)/vec2(0.165,0.135)),min(length(vec2(p.x,p.y-0.190)/vec2(0.180,0.115)),length(vec2(p.x,p.y-0.360)/vec2(0.110,0.150)))); float con=mix(0.95,0.40,(1.0-smoothstep(0.75,1.80,zo))*(1.0-cloth)); con=mix(con,0.55,hr2); /* not flesh but something that has been looked at for a very long time: bronze, warm where the light falls, out of the dark */ float Ls=l_luma(c); Ls=Ls*Ls/(Ls+0.055)*mix(2.3,1.5,hr2); vec3 sm=mix(vec3(1.0,0.47,0.18),vec3(1.0,0.80,0.56),clamp(Ls*1.5,0.0,1.0))*Ls; sm=mix(sm,c*1.5,0.22); { float mo=hr2*smoothstep(0.140,0.165,p.y)*smoothstep(0.290,0.250,p.y)*smoothstep(0.17,0.10,abs(p.x)); float hk=mix(1.0,0.62,hr2)*mix(1.0,0.30,mo); sm*=hk; cr*=hk; } vec3 fa=mix(sm,cr,con)*1.22; fa/=1.0+0.50*l_max3(fa); /* whoever is close to the lamp does not burn out */ c=mix(fa,c*0.16,robe); }
          { /* eyes */ vec3 E=fEye(), e=vec3(abs(p.x)-E.x,p.y-E.y,p.z-E.z); float rr=length(e), aa=atan(e.x,max(e.z,1e-4)), bb=asin(clamp(e.y/max(rr,1e-4),-1.0,1.0)); vec2 L=fLids(aa-0.03); float in_=smoothstep(-0.004,0.022,bb-L.x)*smoothstep(-0.004,0.030,L.y-bb)*smoothstep(0.03,0.20,gOpen)*step(rr,0.16)*step(0.0,e.z)*step(abs(aa-0.03),0.76); float sx=p.x>0.0?1.0:-1.0; vec2 g=vec2(aa*sx-uGl.x,bb-uGl.y+0.02); float ir=length(g*vec2(1.0,1.06)), ia=atan(g.y,g.x); float px=max(fwidth(ir),1e-4); float iris=smoothstep(0.465+px,0.465-px,ir), pup=smoothstep(0.205+px*2.0,0.185-px,ir); float fib=0.55+0.45*sin(ia*46.0+sin(ia*7.0)*2.0); float shade=smoothstep(-0.02,0.34,L.y-bb)*0.86+0.14; float Ie=I*(0.12+0.88*max(nlg,0.0))*mix(0.16,1.0,sh);
            vec3 ec=vec3(0.36,0.300,0.250)*Ie*(1.0-0.50*smoothstep(0.30,0.75,abs(aa))); ec=mix(ec,ec*vec3(1.0,0.62,0.52),0.45*smoothstep(0.42,0.72,abs(aa-0.03))); vec3 ic=mix(vec3(0.040,0.016,0.007),vec3(0.30,0.130,0.042),fib*smoothstep(0.18,0.40,ir)*(0.35+0.65*smoothstep(0.35,-0.45,g.y)))*Ie*1.15*smoothstep(0.480,0.385,ir); ec=mix(ec,ic,iris); ec=mix(ec,vec3(0.003),pup); ec*=shade; /* she is in there: a small flame, and what it lights below the lid */ vec2 gl2=g-vec2(0.045*sign(uPlayer.x-vW.x),0.085); ec+=LC*(exp(-dot(gl2,gl2)*900.0)*7.5+exp(-dot(gl2,gl2)*90.0)*0.22)*smoothstep(0.3,0.8,gOpen)*min(I,1.4)*mix(0.35,1.0,sh); c=mix(c,ec,in_); /* lashes, the wet line of the lid */ c*=1.0-0.86*exp(-l_sq((bb-L.y+0.006)/(0.024+px*0.5)))*smoothstep(0.02,0.10,gOpen+0.10)*step(rr,0.15)*step(0.0,e.z)*step(abs(aa),0.72); c+=LC*0.42*exp(-l_sq((bb-L.x-0.010)/0.013))*Ie*step(rr,0.15)*step(0.0,e.z)*step(abs(aa),0.60)*smoothstep(0.1,0.4,gOpen); rough=mix(rough,0.12,in_);
            /* one tear, on the cheek that turns to her */ if(who<0.5){ float ty=clamp((E.y-0.062-p.y)/0.235,0.0,1.0); float tx=E.x+0.004+0.020*sin(ty*2.6)+0.006*sin(ty*9.0); float side=smoothstep(0.05,0.12,p.x*1.0); float dx=(p.x-tx), run=smoothstep(0.0055,0.0015,abs(dx))*step(0.001,ty)*step(ty,0.80)*side*front, drop=smoothstep(1.0,0.72,length(vec2(dx/0.0098,(p.y-(E.y-0.062-0.80*0.235))/0.0155)))*side*front; vec3 nt=normalize(n+M*vec3(dx*190.0*run+dx*110.0*drop,(p.y-(E.y-0.250))*70.0*drop,0.0)/uGi.w); c+=LC*I*sh*(run*(ggx(nt,v,l,0.20)*1.6+0.030)+drop*(ggx(nt,v,l,0.13)*2.4+0.075))*smoothstep(0.35,0.55,gOpen); } }
        #endif
          c*=uGi.y*smoothstep(0.0,0.45,end)*mix(0.14,1.0,smoothstep(3.0,24.0,dst)); lucyOut(c,0.12,n,alb,rough,0.0); vec4 pa=uPrevViewProj*vec4(vW,1.0), pb=uPrevViewProj*vec4(vW-uGd,1.0); gNrmVel.zw=clamp((pb.xy/pb.w-pa.xy/pa.w)*0.5,-1.0,1.0); }` }); const o = new THREE.Mesh(hand ? this.hand! : geo, m); o.frustumCulled = false; o.name = 'giant' + who; return o; };
      const mesh = new THREE.Group(); mesh.add(mk()); this.group.add(mesh); const g: Giant = { mesh, u, look, del, who, t: 0, yaw: 0, pitch: 0, roll: 0 }; if (!hand) this.veils.push({ g, U: { ...E, tG0: { value: this.rts[k].textures[0] }, tG1: { value: this.rts[k].textures[1] }, uGi: { value: u }, uMod: { value: mesh.matrixWorld } } }); return g;
    };
    /* where they are: x, height of the chin, metres ahead of her at second t, how tall a head is, how they are turned */
    const put = (g: Giant, t: number, x: number, y: number, ahead: number, s: number, yaw: number, pitch = 0, roll = 0) => { g.t = t; g.yaw = yaw; g.pitch = pitch; g.roll = roll; g.u.w = s; g.mesh.position.set(x, y, zAt(t) - ahead); g.mesh.scale.setScalar(s); g.mesh.rotation.set(-pitch, yaw, roll, 'YXZ'); this.all.push(g); };
put(make(0, 0), 113, -23.4, 4.5, 25, 25, 0.62, 0.03, -0.05); put(make(1, 1), 114.6, 32.0, 1.6, 26, 33, -0.62, 0.0, 0.05); put(make(2, 2), 118.6, -11.5, 0.5, 24, 17.5, 0.50, 0.26, -0.10);
    if (this.hand) { /* a palm held out to her from below, and very close a hand that shelters her as one shelters a flame */ const a = make(3, 9), b = make(3, 9), c = make(3, 9); put(a, 111.4, 0, -30, 0, 22, Math.PI); this.palm = a; const turn = (g: Giant, y: THREE.Vector3, z: THREE.Vector3) => { const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z).normalize(), y, z); g.q = new THREE.Quaternion().setFromRotationMatrix(m); }; b.mesh.visible = false; b.u.w = 13.5; { const z = new THREE.Vector3(-0.36, 0.90, -0.10).normalize(), y = new THREE.Vector3(-0.86, -0.30, 0.42); y.addScaledVector(z, -y.dot(z)).normalize(); turn(b, y, z); } put(c, 117.2, -13.4, 8.2, 16.5, 13.5, 0); { const z = new THREE.Vector3(0.34, 0.91, -0.08).normalize(), y = new THREE.Vector3(0.88, -0.28, 0.40); y.addScaledVector(z, -y.dot(z)).normalize(); turn(c, y, z); } }
  }
  /** they were always there; one sees them when she comes near. Then they open their eyes */
  update(t: number, player: THREE.Vector3, dt: number, G: THREE.Vector4[]) {
    const on = t > T.calm - 0.6 && t < T.notice + 1; this.group.visible = on; G.forEach((q, i) => { const a = this.all[i]; if (a && on) q.set(a.mesh.position.x, a.mesh.position.y + (a.who === 9 ? 0.1 : 0.42) * a.u.w, a.mesh.position.z, a.u.w * (a.who === 9 ? 0.45 : 0.80)); else q.set(0, -1e5, 0, 1); }); if (!on) return; for (const g of this.all) { const d = player.z - g.mesh.position.z; if (g === this.palm) { /* it rises under her, carries her a little way, lets her go */ const up = smoother(107.9, 109.6, t) * (1 - smoother(110.8, 112.3, t)), away = smoother(110.7, 112.6, t), px = g.mesh.position.x, py = g.mesh.position.y, pz = g.mesh.position.z; const x = player.x * 0.82 + 0.9, y = lerp(player.y - 30, player.y - 4.4 + 0.35 * Math.sin(t * 1.7), up), z = player.z - 1.4 + 16 * away; const lag = dt > 0 && this.seen ? 1 - Math.exp(-dt / 0.35) : 1; const nx = px + (x - px) * lag, ny = this.seen && dt > 0 ? py + (y - py) * (1 - Math.exp(-dt / 0.12)) : y; g.mesh.position.set(nx, ny, z); if (dt > 0 && this.seen) g.del.set(nx - px, ny - py, z - pz); else g.del.set(0, 0, 0); this.seen = true; g.mesh.rotation.set(0.10 + 0.05 * Math.sin(t * 0.9) - 0.30 * away, Math.PI - 0.05, 0.05 * Math.sin(t * 0.7) + (player.x - nx) * 0.02, 'YXZ'); g.u.y = smooth(107.8, 109.0, t) * (1 - smooth(111.7, 112.5, t)); g.mesh.visible = up > 0.002; continue; } g.mesh.visible = d > (g.who === 9 ? -22 : -40) && d < 190; const near = g.who === 9 ? smoother(44, 27, d) : g.who === 2 ? smoother(84, 48, d) : smoother(105, 58, d); g.u.y = near * smooth(T.calm - 0.6, T.calm + 1.6, t); g.u.x = g.who === 2 ? 0.80 * smoother(74, 50, d) : g.who === 9 ? 0 : smoother(g.who ? 96 : 60, g.who ? 62 : 27, d) * (g.who ? 0.62 : 0.64); /* their gaze goes with her */ const p = g.mesh.position, s = g.u.w; const dx = player.x - p.x, dy = player.y + 1 - (p.y + 0.48 * s), dz = Math.max(d, 2); const yaw = Math.atan2(dx, dz) - g.yaw, pit = Math.atan2(dy, Math.hypot(dx, dz)) - g.pitch; { /* the lids first, then the eyes, as if from very far away */ const k = dt > 0 ? 1 - Math.exp(-dt / 0.75) : 1, tx = clamp(yaw, -0.36, 0.36) * smooth(0.25, 0.75, g.u.x / 0.6), ty = clamp(pit, -0.16, 0.20); g.look.x += (tx - g.look.x) * k; g.look.y += (ty - g.look.y) * k; } const sw = Math.sin(t * 0.5 + g.who); if (g.q) { g.mesh.quaternion.copy(g.q); g.mesh.rotateX(0.05 * Math.sin(t * 0.6 + g.t)); } else g.mesh.rotation.set(-g.pitch - 0.012 * sw, g.yaw + (g.who === 9 ? 0 : 0.10 * smooth(60, 10, d) * Math.sign(yaw || 1)) + 0.012 * Math.sin(t * 0.37 + g.who * 2), g.roll, 'YXZ'); }
  }
}
void AXIS;
