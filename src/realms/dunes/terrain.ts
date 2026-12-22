import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { Pass, makeRT } from '../../core/pass';
import { N, TILE } from './data';
import { FORM_GLSL, LIGHT_GLSL, SAND_GLSL } from './glsl';
import type { Ground } from './ground';

const G = 32, LEAF = 4, TOP = 10; // node sizes 4 m .. 4096 m

export const SAND_SURFACE = /* glsl */ `
uniform sampler2D tSlope; uniform highp sampler2D tTrail, tTrail2; uniform vec4 uTr, uTr2; /* centre xz, size, 1/size */ uniform vec4 uMisc; /* stillness, still x, still z, gust */ uniform sampler2D tRiver; uniform float uFoot;
varying vec3 vW; varying vec4 vG; varying vec4 vS;
float ampl(float w){ return smoothstep(1.9,0.45,w); }
float glint(vec2 p, float fw, vec3 h, float dens){ float l=max(log2(max(fw,1e-5)*1.5/0.0035),0.0), l0=floor(l), f=l-l0, s=0.0; for(int i=0;i<2;i++){ float c=0.0035*exp2(l0+float(i)); vec2 q=p/c, id=floor(q); vec3 r=l_hash33(vec3(id,l0+float(i)+3.0)); if(r.z>dens) continue; vec2 o=fract(q)-0.5-(r.xy-0.5)*0.4; vec3 r2=l_hash33(vec3(id.yx,l0+float(i)+31.0)); vec2 sl=(r2.xy-0.5)*1.9; vec3 m=normalize(vec3(sl.x,1.0,sl.y)); float a=dot(m,h); s+=smoothstep(0.9965,0.9995,a)*smoothstep(0.48,0.18,length(o))*(i==0?1.0-f:f); } return s; }
/* 8 fixed directions, blended: tongues of sliding sand follow the fall line without twisting */
float tongues(vec2 p, vec2 dn, float t, vec2 sc){ float a=atan(dn.y,dn.x)/6.2831853*12.0, i=floor(a), f=smoothstep(0.25,0.75,a-i), s=0.0; for(int k=0;k<2;k++){ float b=(i+float(k))*0.5235987756; vec2 d=vec2(cos(b),sin(b)); vec2 q=vec2(dot(p,vec2(-d.y,d.x))*sc.x,dot(p,d)*sc.y-t); s+=l_n2(q*0.061+float(k)*0.37,0.0).x*(k==0?1.0-f:f); } return s; }
void main(){
  vec3 V=uCam-vW; float dist=length(V); V/=dist; vec2 p=vW.xz, dx=dFdx(p), dy=dFdy(p); float fmin=min(length(dx),length(dy)), fmax=max(length(dx),length(dy)); float px=dist*uCamNF.z*2.0/uRes.y; float fK=fwidth(vS.x)+1e-5;
  float side=clamp(vS.x/fK*1.6,-1.0,1.0); vec2 g=vG.xy-side*vG.zw; float far=smoothstep(2.2,7.0,vS.w); vec4 st=texture(tSlope,p/5120.0+0.5/2048.0); g=mix(g,st.xy,far); vec2 g0=g; float s2=dot(g,g), steep=smoothstep(0.19,0.30,s2);
  vec4 rnd=l_blue(gl_FragCoord.xy,uFrame); vec2 wd=vec2(-0.574,-0.819); float gust=uMisc.w;
  vec4 n0=l_n2(p*0.0061,0.0), n1=l_n2(p*0.047+0.3,0.0), n2=dist<260.0?l_n2(p*0.61,max(log2(fmax*620.0),0.0)):vec4(0.5);
  /* ripples: wave trains bent by height, so they swing with the slope; two trains braid into forks */
  float hb=vS.z, var=0.0002, trough=0.0; float rm=(1.0-smoothstep(0.10,0.24,s2))*(0.35+0.65*smoothstep(0.30,0.62,n0.x)); vec2 lx=normalize(vec2(uMoonD.x*uNight,mix(-1.0,uMoonD.z,uNight))+1e-5);
  { const float k=4.55; vec2 kd=wd*k; vec2 kg=kd+g*k*0.85; float ph=dot(p,kd)+hb*k*0.85+n1.x*7.0+n0.y*16.0; float w=abs(dot(kg,dx))+abs(dot(kg,dy)); float a=ampl(w), am=0.105*rm*smoothstep(0.28,0.72,n0.w*0.55+n1.y*0.5); float c=cos(ph)+0.55*cos(2.0*ph+0.9); g+=normalize(kg)*c*am*a; float dl=dot(normalize(kg),lx); var+=am*am*0.65*dl*dl*(1.0-a*a); trough+=a*(0.5-0.5*sin(ph))*0.5; }
  if(dist<90.0){ const float k=39.0; vec2 kd=normalize(vec2(-0.66,-0.75))*k; vec2 kg=kd+g0*k*0.95; float ph=dot(p,kd)+hb*k*0.95+n1.x*34.0+n1.y*9.0+n2.x*2.4; float ph2=ph*1.13+n0.x*60.0; float mx=smoothstep(0.42,0.58,n1.z); float w=(abs(dot(kg,dx))+abs(dot(kg,dy)))*1.1; float a=ampl(w), am=0.21*rm*(0.45+0.75*n1.w); float c=mix(cos(ph)+0.6*cos(2.0*ph+0.8),cos(ph2)+0.6*cos(2.0*ph2+0.8),mx); g+=normalize(kg)*c*am*a; float dl=dot(normalize(kg),lx); var+=am*am*0.68*dl*dl*(1.0-a*a); trough+=a*(0.5-0.5*mix(sin(ph),sin(ph2),mx)); } else var+=0.012*rm;
  /* loose sand on slip faces: tongues, small slides that follow a pulse */
  float slide=0.0; if(steep>0.01&&dist<900.0){ vec2 dn=-g0/sqrt(s2+1e-6); float t1=tongues(p,dn,0.0,vec2(5.2,0.55)); float e=0.35; float t2=tongues(p+vec2(-dn.y,dn.x)*e,dn,0.0,vec2(5.2,0.55)); g+=vec2(-dn.y,dn.x)*(t2-t1)/e*-0.55*steep*smoothstep(900.0,200.0,dist);
    for(int i=0;i<4;i++){ float age=uTime-uPulse[i].w; if(uPulse[i].w<0.0||age<0.0||age>9.0) continue; float r=length(vW-uPulse[i].xyz), la=age-r/70.0; if(la>0.0&&la<5.0&&r<320.0){ float q=tongues(p,dn,la*1.6,vec2(3.4,0.8)); slide+=smoothstep(0.50,0.66,q)*smoothstep(0.0,0.4,la)*smoothstep(5.0,1.5,la)*steep; } } g+=(n2.xy-0.5)*slide*0.9; }
  /* the rider's furrow */
  float dug=0.0, fresh=0.0; { vec2 q=(p-uTr.xy)*uTr.w; if(max(abs(q.x),abs(q.y))<0.47){ vec2 uv=p*uTr.w; float e=uTr.w*0.16; vec4 t0=textureLod(tTrail,uv,0.0); float hx=textureLod(tTrail,uv+vec2(e,0.0),0.0).x, hz=textureLod(tTrail,uv+vec2(0.0,e),0.0).x; float k=smoothstep(0.47,0.42,max(abs(q.x),abs(q.y))); g+=vec2(hx-t0.x,hz-t0.x)/0.16*k; dug=max(0.0,-t0.x)*k; fresh=t0.y*k; } else { vec2 q2=(p-uTr2.xy)*uTr2.w; if(max(abs(q2.x),abs(q2.y))<0.47){ vec4 t0=textureLod(tTrail2,p*uTr2.w,0.0); dug=max(0.0,-t0.x); fresh=t0.y; g+=vec2(-t0.w,t0.z)*0.6; } } }
  /* a rider who keeps still is answered with rings */
  if(uMisc.x>0.01){ vec2 q=p-uMisc.yz; float r=length(q)+1e-3; float c=cos(r*5.2-uTime*0.7); g+=q/r*c*0.24*uMisc.x*smoothstep(0.6,1.6,r)*exp(-r*0.16); }
  /* two sets of footprints leave the mother: a grown one, a child's */
  if(uFoot>0.5){ vec2 o=p-vec2(-226.0,-176.0); if(o.x>-2.0&&o.x<150.0&&abs(o.y-o.x*0.42)<3.0){ vec2 d1=normalize(vec2(1.0,0.42)); float al=dot(o,d1), ac=dot(o,vec2(-d1.y,d1.x)); for(int k=0;k<2;k++){ float st=k==0?0.74:0.42, L=k==0?0.135:0.085, of=k==0?-0.25:0.42; float c=floor(al/st), u=al-(c+0.5)*st, sd=mod(c,2.0)*2.0-1.0; vec2 e=vec2(u,ac-of-sd*(k==0?0.10:0.06)); float heel=length((e+vec2(L*0.62,0.0))/vec2(L*0.55,L*0.38)), ball=length((e-vec2(L*0.42,0.0))/vec2(L*0.72,L*0.50)); float dd=min(heel,ball); if(dd<1.4){ float w=smoothstep(1.35,0.85,dd)*smoothstep(0.35,0.95,dd); g+=(ball<heel?normalize(e-vec2(L*0.42,0.0)+1e-5):normalize(e+vec2(L*0.62,0.0)+1e-5)).xy*w*0.55; dug+=0.08*smoothstep(1.0,0.6,dd); } } } }
  /* the plate sings */
  vec4 ch=vec4(0.0); if(uCh.y>0.0005){ ch=chladni(p,mix(dot(vG.xy,vG.xy),dot(st.xy,st.xy),far)); g+=ch.yz*(1.0-smoothstep(300.0,900.0,dist)*0.6); }
  /* the rose court: old stone under blown sand */
  vec2 cq=p-vec2(0.0,-355.0); float cr=length(cq), stone=0.0, seam=0.0; if(cr<64.0){ float d=courtD(cq), e=max(0.02,px*0.7); float dxx=courtD(cq+vec2(e,0.0))-d, dzz=courtD(cq+vec2(0.0,e))-d; float edge=smoothstep(0.42,0.0,abs(d)); float bury=smoothstep(0.42,0.70,n0.x*0.5+n1.x*0.35+l_n2(p*0.013+0.7,0.0).x*0.4+cr*0.0012); stone=smoothstep(0.12,-0.06,d)*(1.0-bury*0.92); g=mix(g,vec2(0.0),stone); g+=vec2(dxx,dzz)/e*-0.62*edge*(1.0-0.6*bury); seam=smoothstep(max(0.10,px),0.02,abs(d+0.42))*stone; }
  vec3 n=normalize(vec3(-g.x,1.0,-g.y));
  /* what the sand is made of: pale quartz, rust, dark heavy grains that gather in troughs and along old bedding */
  float bed=l_n2(vec2(vW.y*0.021+n0.z*0.15,0.37),0.0).x; vec3 alb=mix(vec3(0.60,0.385,0.225),vec3(0.52,0.285,0.150),smoothstep(0.35,0.75,n0.y*0.7+bed*0.45)); alb=mix(alb,vec3(0.68,0.475,0.31),smoothstep(0.52,0.8,n0.x)*0.6*(1.0-steep)); alb*=1.0-0.20*smoothstep(0.55,0.95,trough)*rm; alb*=0.94+0.12*n2.y; alb=mix(alb,alb*vec3(0.80,0.74,0.70),clamp(dug*3.0,0.0,0.55)); alb*=1.0+0.10*slide;
  float hv=l_hash12(floor(p/max(0.0022,exp2(floor(log2(max(px,1e-4)*1.2)))))); alb*=0.90+0.20*hv; float rough=mix(0.62,0.50,smoothstep(0.45,0.7,n0.x)), metal=0.0;
  if(stone>0.0){ vec3 sa=mix(vec3(0.24,0.17,0.125),vec3(0.34,0.24,0.17),n1.y); alb=mix(alb,sa,stone); rough=mix(rough,0.62,stone); alb=mix(alb,vec3(0.72,0.47,0.20),seam); metal=seam>0.5?1.0:0.0; rough=mix(rough,0.42,seam); }
  /* sun */
  vec3 col=vec3(0.0), amb; float lit=0.0; vec3 L=vec3(0.0,uGs.y,-uGs.x); if(uGs.z>0.5&&dot(uSunC,vec3(1.0))>1e-3){ vec4 tt=terTx(p); lit=terSh(vec4(tt.x,tt.yzw),-0.0); if(lit>0.003) lit*=giantSh(vW+vec3(0.0,0.15,0.0),rnd.x,0.8); if(lit>0.003){ float a=dot(n,L); float vr=var+0.0009; float d=0.5*(a+sqrt(a*a+0.6366*vr)); d*=smoothstep(-0.16,0.06,dot(normalize(vec3(-g0.x,1.0,-g0.y)),L)); vec3 H=normalize(V+L); float nv=max(dot(n,V),0.02), nh=max(dot(n,H),0.0), vh=max(dot(V,H),0.0); float al=rough*rough; float F=0.045+0.955*pow(1.0-vh,5.0); float sp=l_D_GGX(nh,al)*F*0.25/max(mix(nv,1.0,al*0.5)*mix(max(a,0.05),1.0,al*0.5),0.08); float bs=pow(max(dot(-V,L),0.0),3.0); /* grains pass light forward and glow at the edge */
      vec3 dif=alb*(0.3183*(1.0+0.55*bs)); dif*=1.0+0.35*pow(1.0-nv,3.0); col+=uSunC*lit*d*(dif+vec3(min(sp,3.0))*vec3(1.0,0.9,0.78)*0.55); float gl=stone>0.5?0.0:glint(p,max(px,fmin),H,0.30)*(1.0-smoothstep(60.0,240.0,dist)); col+=uSunC*lit*gl*(0.9+2.2*bs)*smoothstep(0.0,0.10,a+0.04); } }
  /* sky, bounce, and the ringed world by night */
  amb=skyAmb(n)*alb*0.80*(1.0-0.5*clamp(dug*2.5,0.0,0.8)); if(uNight>0.001){ vec3 m=l_brdf(n,V,uMoonD,alb,rough,metal)*uMoonC; float gl=glint(p,max(px,fmin),normalize(V+uMoonD),0.22)*(1.0-smoothstep(40.0,160.0,dist)); col+=m+uMoonC*gl*0.8*max(dot(n,uMoonD),0.0); }
  col+=l_riderGlow(vW,n)*alb; { float gl=glint(p,max(px,fmin),normalize(V+normalize(uPlayer+vec3(0.0,1.0,0.0)-vW)),0.3); col+=l_riderGlow(vW,vec3(0.0,1.0,0.0))*gl*0.7; }
  float pu=l_pulse(vW,70.0,2.2); col+=vec3(1.0,0.62,0.24)*alb*pu*0.8;
  /* streamers: threads of dust that snake along the ground with the wind */
  if(dist<1400.0){ float al=dot(p,wd), ac=dot(p,vec2(-wd.y,wd.x)); ac+=2.6*sin(al*0.047+uTime*0.31)+1.1*sin(al*0.131-uTime*0.53+n0.x*6.0); float t=uTime*13.0; float s=l_n2(vec2((al-t)*0.0052,ac*0.060),max(log2(fmax*30.0),0.0)).x*0.62+l_n2(vec2((al-t*1.35)*0.013,ac*0.16+0.4),max(log2(fmax*90.0),0.0)).x*0.38; float v=smoothstep(0.55-0.10*gust,0.86,s)*(1.0-uNight)*(1.0-steep)*smoothstep(1400.0,500.0,dist)*(0.35+0.65*smoothstep(0.35,0.7,n0.w)); float nv=max(dot(n,V),0.05); v*=min(1.0,0.16/nv)*0.75; vec3 dc=uSunC*lit*0.055*(1.0+5.0*pow(max(dot(-V,L),0.0),6.0))*vec3(1.0,0.78,0.55)+skyAmb(vec3(0.0,1.0,0.0))*0.30; col=mix(col,dc,v*0.8); amb*=1.0-v*0.8; }
  /* the awakened desert: nodal lines and rivers of light */
  if(uCh.w>0.001){ vec3 gold=vec3(1.0,0.56,0.17); float dq=length(p-vec2(0.0,-355.0)); float ln=ch.w*ch.w; col+=gold*ln*uCh.w*(0.10+0.42*pow(n2.x,2.0)+1.4*step(0.86,hv)*smoothstep(120.0,20.0,dist))*exp(-dq*0.0022); vec2 ru=p/1400.0+0.5; if(ru.x>0.0&&ru.y>0.0&&ru.x<1.0&&ru.y<1.0){ vec4 rv=texture(tRiver,ru); float w=smoothstep(0.58,0.985,rv.x); if(w>0.0){ float fl=rv.y*1400.0; float a=l_n2(vec2(fl*0.010-uTime*0.055,rv.x*3.1),0.0).x*0.6+l_n2(vec2(fl*0.031-uTime*0.11,rv.x*7.0+0.3),0.0).x*0.4; float core=smoothstep(0.90,0.99,rv.x); col+=(gold*w*w*(0.04+0.55*pow(smoothstep(0.34,0.78,a),2.0))+vec3(1.0,0.70,0.34)*core*(0.25+1.3*smoothstep(0.42,0.75,a)))*uCh.w*0.62*smoothstep(uCh.z,uCh.z-60.0,dq); } } col+=gold*seam*uCh.w*1.6; col+=gold*fresh*uCh.w*0.5; }
  float la=dot(amb,vec3(0.2126,0.7152,0.0722)), lt=la+dot(col,vec3(0.2126,0.7152,0.0722)); lucyOut(col+amb,la/max(lt,1e-5),n,alb,rough,metal);
}
`;
export const SAND_VERTEX = /* glsl */ `
attribute vec4 iNode; varying vec3 vW; varying vec4 vG; varying vec4 vS; uniform vec4 uLod; uniform highp sampler2D tTrail; uniform vec4 uTr;
void main(){ vec2 g=position.xz*32.0; float c=iNode.z/32.0; vec2 w=iNode.xy+g*c; float d=length(vec3(w-uCam.xz,uLod.z)), r=iNode.z*uLod.x, m=clamp((d-r*uLod.y)/(r*(1.0-uLod.y)*0.92),0.0,1.0); w-=fract(g*0.5)*2.0*c*m; float ce=c*(1.0+m);
  vec2 rk,gR,gK; sandRK(w,rk,gR,gK); float q=dot(gK,gK); if(q>0.010&&ce<14.0){ vec2 s=-rk.y/q*gK; if(max(abs(s.x),abs(s.y))<ce*0.56){ vec2 rk2,gR2,gK2; sandRK(w+s,rk2,gR2,gK2); if(dot(gK2,gK2)>0.010&&abs(rk2.y)<0.04+0.03*ce){ w+=s; rk=vec2(rk2.x+0.0*rk2.y,0.0); gR=gR2; gK=gK2; } } }
  float h=rk.x-abs(rk.y); vS=vec4(rk.y,m,h,ce); vec3 u=und(w,gR); h+=u.x; vG=vec4(gR+u.yz,gK); h+=courtH(w)+chladni(w,dot(gR,gR)).x; vec2 tq=(w-uTr.xy)*uTr.w; if(max(abs(tq.x),abs(tq.y))<0.45) h+=textureLod(tTrail,w*uTr.w,0.0).x;
  vW=vec3(w.x,h,w.y); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }
`;

/** The sand sea: a quadtree of 32 x 32 patches around the camera, morphing between levels, vertices pulled onto the crest lines. */
export class Terrain {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; tex: THREE.DataTexture; slope: THREE.WebGLRenderTarget; shadow: THREE.WebGLRenderTarget; private sa: THREE.WebGLRenderTarget; private sb: THREE.WebGLRenderTarget; private p0: Pass; private p1: Pass; private p2: Pass; private ps: Pass;
  private nodes = new Float32Array(4 * 1400); private at: THREE.InstancedBufferAttribute; private n = 0; private lo: Float32Array; private hi: Float32Array; private fr = new THREE.Frustum(); private pm = new THREE.Matrix4(); private box = new THREE.Box3(); private lod = new THREE.Vector4(4.5, 0.82, 0, 0); private cx = 0; private cz = 0; private ch = 0; private geo: THREE.InstancedBufferGeometry; count = 0;
  constructor(private ctx: Ctx, private g: Ground, uniforms: Record<string, { value: any }>) {
    const r = ctx.renderer; this.tex = new THREE.DataTexture(g.d, N, N, THREE.RGFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.needsUpdate = true; const q = ctx.quality.level; const sN = q >= 2 ? 2048 : 1024;
    this.slope = makeRT(sN, sN, { wrap: THREE.RepeatWrapping, mips: true, name: 'dunes.slope' }); this.slope.texture.anisotropy = q >= 2 ? 8 : 4; const tSand = { value: this.tex };
    this.ps = new Pass(SAND_GLSL + 'layout(location=0) out vec4 o; uniform float uN; void main(){ vec2 p=(gl_FragCoord.xy-0.5)*(5120.0/uN); vec2 rk,a,b; sandRK(p,rk,a,b); vec2 g=a-sign(rk.y)*b; if(abs(rk.y)<0.02) g=a; o=vec4(g,abs(rk.y),1.0); }', { tSand, uN: { value: sN } }, { name: 'dunes.slope' }); this.ps.render(r, this.slope);
    const S = 1024; this.shadow = makeRT(S, S, { wrap: THREE.RepeatWrapping, name: 'dunes.tsh' }); const f = { type: THREE.FloatType, filter: THREE.NearestFilter, wrap: THREE.RepeatWrapping }; this.sa = makeRT(S, S, f); this.sb = makeRT(S, S, f);
    // terrain shadow volume for a sun in -Z: S(z) = max over k of h(z - k) - k tan(e), doubled nine times
    const H = 'float hh(ivec2 i){ float R=0.0,K=0.0; for(int b=-1;b<=1;b++) for(int a=-1;a<=1;a++){ float w=(a==0?4.0:1.0)*(b==0?4.0:1.0)/36.0; vec2 s=texelFetch(tSand,(i*2+ivec2(a,b))&2047,0).rg; R+=s.x*w; K+=s.y*w; } return R-abs(K); }';
    this.p0 = new Pass(`uniform highp sampler2D tSand; uniform float uT; layout(location=0) out vec4 o; ${H} void main(){ ivec2 i=ivec2(gl_FragCoord.xy); o=vec4(hh(i-ivec2(0,1))-5.0*uT,5.0,hh(i),0.0); }`, { tSand, uT: { value: 0.1 } }, { name: 'dunes.sh0' });
    this.p1 = new Pass(`uniform highp sampler2D tA; uniform float uT; uniform int uK; layout(location=0) out vec4 o; void main(){ ivec2 i=ivec2(gl_FragCoord.xy); vec4 a=texelFetch(tA,i,0), b=texelFetch(tA,(i-ivec2(0,uK))&1023,0); float s=b.x-float(uK)*5.0*uT; o=s>a.x?vec4(s,b.y+float(uK)*5.0,a.z,0.0):a; }`, { tA: { value: null }, uT: { value: 0.1 }, uK: { value: 1 } }, { name: 'dunes.sh1' });
    this.p2 = new Pass('uniform highp sampler2D tA; layout(location=0) out vec4 o; void main(){ vec4 a=texelFetch(tA,ivec2(gl_FragCoord.xy),0); o=vec4(clamp(a.x-a.z,-60.0,200.0),a.y,a.z,a.x); }', { tA: { value: null } }, { name: 'dunes.sh2' });
    const plane = new THREE.PlaneGeometry(1, 1, G, G); plane.rotateX(-Math.PI / 2); plane.translate(0.5, 0, 0.5); const geo = this.geo = new THREE.InstancedBufferGeometry(); geo.index = plane.index; geo.setAttribute('position', plane.attributes.position); this.at = new THREE.InstancedBufferAttribute(this.nodes, 4); this.at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iNode', this.at);
    const rho = [2.6, 3.2, 4, 4.8, 6][q] ?? 4.5; this.lod.x = rho; this.lod.y = Math.min(0.94, 0.5 + 1.42 / rho); uniforms.tSlope = { value: this.slope.texture }; uniforms.uLod = { value: this.lod }; uniforms.tSand = tSand;
    this.mat = gbufferMaterial(ctx.U, { name: 'dunes.sand', vertex: SAND_GLSL + FORM_GLSL + SAND_VERTEX, fragment: FORM_GLSL + LIGHT_GLSL + SAND_SURFACE, uniforms }); this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    // height bounds of 80 m blocks
    this.lo = new Float32Array(64 * 64).fill(1e9); this.hi = new Float32Array(64 * 64).fill(-1e9); for (let j = 0; j < N; j += 2) for (let i = 0; i < N; i += 2) { const o = (j * N + i) * 2, h = g.d[o] - Math.abs(g.d[o + 1]), b = (j >> 5) * 64 + (i >> 5); if (h < this.lo[b]) this.lo[b] = h; if (h > this.hi[b]) this.hi[b] = h; }
  }
  setSun(tan: number) { const r = this.ctx.renderer; this.p0.set('uT', tan).render(r, this.sa); let a = this.sa, b = this.sb; for (let k = 1; k <= 256; k *= 2) { this.p1.set('uT', tan).set('uK', k).set('tA', a.texture).render(r, b); const t = a; a = b; b = t; } this.p2.set('tA', a.texture).render(r, this.shadow); }
  private bounds(x: number, z: number, s: number) { let lo = 1e9, hi = -1e9; if (s > 640) { lo = -48; hi = 172; } else { const a = Math.floor(x / 80), b = Math.floor((x + s) / 80), c = Math.floor(z / 80), d = Math.floor((z + s) / 80); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const o = (j & 63) * 64 + (i & 63); if (this.lo[o] < lo) lo = this.lo[o]; if (this.hi[o] > hi) hi = this.hi[o]; } } this.box.min.set(x - 1, lo - 4, z - 1); this.box.max.set(x + s + 1, hi + 5, z + s + 1); }
  private visit(x: number, z: number, s: number) {
    this.bounds(x, z, s); if (!this.fr.intersectsBox(this.box)) return; const dx = Math.max(x - this.cx, 0, this.cx - x - s), dz = Math.max(z - this.cz, 0, this.cz - z - s), d = Math.sqrt(dx * dx + dz * dz + this.ch * this.ch);
    if (s <= LEAF || d > s * 0.5 * this.lod.x) { if (this.n < 1399) { const o = this.n++ * 4; this.nodes[o] = x; this.nodes[o + 1] = z; this.nodes[o + 2] = s; this.nodes[o + 3] = 0; } return; }
    const h = s / 2, a = this.cx > x + h ? 1 : 0, b = this.cz > z + h ? 1 : 0; for (let k = 0; k < 4; k++) { const i = k === 0 || k === 2 ? a : 1 - a, j = k < 2 ? b : 1 - b; const ii = k === 1 ? 1 - a : k === 2 ? a : i; this.visit(x + ii * h, z + j * h, h); }
  }
  update(cam: THREE.PerspectiveCamera) {
    cam.updateMatrixWorld(); this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.pm, cam.coordinateSystem, (cam as any).reversedDepth); this.cx = cam.position.x; this.cz = cam.position.z; this.ch = Math.max(0, cam.position.y - this.g.at(this.cx, this.cz)); this.lod.z = this.ch; this.n = 0; const S = LEAF * 2 ** TOP; const ox = Math.floor(this.cx / S), oz = Math.floor(this.cz / S); const o = [0, -1, 1, -2, 2]; for (const j of o) for (const i of o) this.visit((ox + i) * S, (oz + j) * S, S);
    this.at.clearUpdateRanges(); this.at.addUpdateRange(0, this.n * 4); this.at.needsUpdate = true; this.geo.instanceCount = this.n; this.count = this.n;
  }
  dispose() { for (const t of [this.slope, this.shadow, this.sa, this.sb]) t.dispose(); for (const p of [this.p0, this.p1, this.p2, this.ps]) p.dispose(); this.tex.dispose(); }
}
export { TILE };
