import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import type { Geo } from './gen/mesh';
import { place, type Module } from './gen/build';
import { LM_LIB, NAVE_LIB, type NU } from './light';

/** vertex stage shared by everything built from modules: quarter turn, mirror, shift, lightmap rectangle */
const VERT = /* glsl */ `
attribute vec4 iA, iB; attribute vec2 aD, aL; attribute vec4 aM;
#ifdef PETAL
attribute vec4 aH; uniform vec4 uKb; uniform vec4 uClock;
#endif
#ifdef ROSE
uniform vec4 uRoseRot;
#endif
varying vec3 vW, vN; varying vec2 vD, vL; varying vec4 vM; varying vec2 vS;
void main(){ vec3 p=position, n=normal; float pet=1.0;
#ifdef PETAL
  { /* the webs of the nave stay where the masons put them and turn to glass; only the great flower over the crossing opens */ float cr=step(abs(iA.z+139.5)+abs(iA.x),0.5); float dz=iA.z+208.0+abs(iA.x)*0.6; float o=clamp(uKb.z*1.75-dz*0.0032-aH.w*0.08,0.0,1.0); o=o*o*(3.0-2.0*o); pet=o; float a=cr*((0.60+0.10*sin(aH.z*7.0))*o+0.02*sin(uTime*0.6+aH.z*3.0)*o); vec2 hd=vec2(cos(aH.z),sin(aH.z)); vec3 pv=vec3(aH.x,41.0,aH.y); vec3 q=p-pv; float x=dot(q.xz,hd), c=cos(a), s=sin(a); vec3 lat=q-vec3(hd.x*x,q.y,hd.y*x); float nx=x*c-q.y*s, ny=x*s+q.y*c; p=pv+lat+vec3(hd.x*nx,ny,hd.y*nx); float m=dot(n.xz,hd); vec3 ln=n-vec3(hd.x*m,n.y,hd.y*m); float n1=m*c-n.y*s, n2=m*s+n.y*c; n=ln+vec3(hd.x*n1,n2,hd.y*n1); }
#endif
#ifdef ROSE
  { float r=floor(aM.w*4.0+0.5); float a=r<0.5?0.0:(r<1.5?uRoseRot.x:(r<2.5?uRoseRot.y:(r<3.5?uRoseRot.z:uRoseRot.w))); float c=cos(a),s=sin(a); p.xy=mat2(c,s,-s,c)*p.xy; n.xy=mat2(c,s,-s,c)*n.xy; }
#endif
  p.x*=iB.w; n.x*=iB.w; float q=iA.w; if(q>0.5){ if(q<1.5){ p=vec3(p.z,p.y,-p.x); n=vec3(n.z,n.y,-n.x); } else if(q<2.5){ p.xz=-p.xz; n.xz=-n.xz; } else { p=vec3(-p.z,p.y,p.x); n=vec3(-n.z,n.y,n.x); } }
  vW=p+iA.xyz; vN=n; vD=aD; vL=aL/16.0+iB.xy; vM=vec4(aM.x,aM.yzw); vS=vec2(iB.z,pet); if(abs(aM.x*255.0-6.0)<0.5){ float k=max(0.0,distance(vW,uCam)*0.0007-0.045); vW.xz+=normalize(n.xz+1e-5)*k; vS.y=0.045/(0.045+k); } gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`;

const FRAG = NAVE_LIB + LM_LIB + /* glsl */ `
varying vec3 vW, vN; varying vec2 vD, vL; varying vec4 vM; varying vec2 vS; uniform float uLow; uniform vec2 uFig;
vec3 n_bump(vec3 N,vec3 w,float h,float k){ vec3 dx=dFdx(w), dy=dFdy(w); float hx=dFdx(h), hy=dFdy(h); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1); vec3 g=sign(det)*(hx*r1+hy*r2); return normalize(abs(det)*N-k*g); }
/* coursed masonry: returns joint 0..1, id */
float n_course(vec2 u,vec2 sz,float wob,out vec2 id){ u+=wob; float r=floor(u.y/sz.y); float o=fract(r*0.5)*sz.x+l_hash12(vec2(r,3.0))*0.3*sz.x; vec2 c=vec2(floor((u.x+o)/sz.x),r); id=c; vec2 f=vec2(fract((u.x+o)/sz.x),fract(u.y/sz.y)); vec2 d=min(f,1.0-f)*sz; return min(d.x,d.y); }
/* a blind arcade at the height of a man: p = along the wall, up. Returns the relief in metres (0 = face of the wall); sh = how deep in shadow */
float n_blind(vec2 p,float px,out float sh,out float gd){ const float S=1.8333; float x=(fract(p.x/S)-0.5)*S, ax=abs(x), y=p.y, w=max(0.016,px*0.9); float o=y<2.30?ax-0.68:length(vec2(ax,y-2.30))-0.68; o=max(o,0.62-y); float in_=smoothstep(w,-w,o); float h=-0.16*in_; float fr=o-0.075, f2=o-0.165; h+=0.045*sqrt(max(0.0,1.0-fr*fr/0.0042))+0.028*sqrt(max(0.0,1.0-f2*f2/0.0016)); float cx=S*0.5-ax; if(y>0.60&&y<2.34){ float r=y<0.76||y>2.14?0.145:0.092; h=max(h,(0.05+0.075*sqrt(max(0.0,1.0-cx*cx/(r*r))))*step(cx,r)); }
  float st=y-3.42; h+=0.075*sqrt(max(0.0,1.0-st*st/0.0075)); h+=0.05*(1.0-smoothstep(0.50-w,0.50+w,y)); sh=in_*(0.42+0.58*smoothstep(-0.42,-0.02,o)); sh=max(sh,0.55*smoothstep(0.10+w,0.0,abs(cx-0.15))*step(0.62,y)*step(y,2.3)); sh=max(sh,0.6*smoothstep(0.09+w,0.0,abs(y-3.30))); gd=(1.0-smoothstep(0.010,0.026+px*0.5,abs(o-0.075)))*step(2.1,y)+1.0-smoothstep(0.03,0.05+px*0.5,abs(st)); return h; }
float n_starlet(vec2 p,float r){ p=abs(p); float a=min(p.x*0.35+p.y,p.y*0.35+p.x); vec2 q=abs(n_rot2(p,0.7854)); float b=min(q.x*0.35+q.y,q.y*0.35+q.x)*1.35; return min(a,b)-r; }
void main(){
  int m=int(vM.x*255.0+0.5); bool pipeW=m==1&&vM.w>0.5; if(pipeW) m=0; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=uCam-vW; float dist=length(V); V/=dist; bool low=uLow>0.5; float e=vM.y, cav=vM.z, aux=vM.w; vec2 u=vD; float sd=vS.x*13.7;
#ifdef PARAPET
  if(aux>0.9&&m==2){ vec2 q=vec2(mod(u.x+0.47,0.94)-0.47,u.y-0.56); vec2 a=abs(q); float arm=min(max(a.x-0.075-0.09*smoothstep(0.1,0.34,a.y),a.y-0.36),max(a.y-0.075-0.09*smoothstep(0.1,0.27,a.x),a.x-0.29)); float c2=length(vec2(abs(q.x)-0.47,a.y-0.30))-0.10; if(min(arm,c2)<0.0) discard; e=max(e,smoothstep(0.05,0.0,min(arm,c2))); }
#endif
  float px=dist*0.0012; float det=1.0-smoothstep(18.0,70.0,dist);
  vec4 n1=texture(tNoise2,u*0.073+sd), n2=texture(tNoise2,u*0.37+sd*0.7); vec4 n3=low?vec4(0.5):texture(tNoise2,u*1.7); vec4 n4=(low||dist>14.0)?vec4(0.5):texture(tNoise2,u*7.3);
  vec3 alb=vec3(0.02), emi=vec3(0.0); float ro=0.5, me=0.0, h=0.0; float hand=smoothstep(2.7,1.5,vW.y)*smoothstep(0.5,1.1,vW.y);
  /* no two piers have lived the same life. f0: which bay, f1..f3: how it fared. Soot climbs from the candles on some, some were struck, on some the gold was taken */
  float pz=(N_ZW-vW.z)/N_BAY, pk=floor(pz+0.5); bool pier=abs(abs(vW.x)-13.0)<2.9&&abs(pz-pk)<0.27&&vW.y<40.0&&abs(N.y)<0.9; vec4 fate=vec4(l_hash22(vec2(pk,vW.x>0.0?3.0:8.0)),l_hash22(vec2(pk+17.0,vW.x>0.0?5.0:2.0))); if(mod(pk+(vW.x>0.0?1.0:0.0),2.0)<0.5) fate.xy=fate.xy*0.45; else fate.xy=0.55+fate.xy*0.45;
  float ridge=n1.g*0.65+n2.g*0.35; vec2 id=vec2(0.0); float up=clamp(N.y,0.0,1.0); float dust=clamp(cav*0.9+up*0.75+ (n2.r-0.5)*0.7,0.0,1.0)*smoothstep(0.1,0.7,cav+up);
  if(m==1){ /* obsidian: conchoidal gloss, mahogany flow, kintsugi seams */
    float flow=texture(tNoise2,vec2(u.x*0.21+n1.r*0.5,u.y*0.035)+sd).r; alb=mix(vec3(0.009,0.010,0.013),vec3(0.024,0.0085,0.0060),smoothstep(0.52,0.74,flow)); ro=mix(0.10,0.34,smoothstep(0.35,0.75,n2.r))+0.12*n3.r*n2.r; ro=mix(ro,0.09,hand*0.7);
    float cell=n1.b; h=0.010*cell+0.0022*sin(cell*46.0)*smoothstep(0.3,0.8,n1.r)+0.0006*n3.r; float s=abs(fract(n1.r*2.6+n2.r*0.55+sd)-0.5); float w=fwidth(s)+1e-4; float gate=smoothstep(0.50,0.66,texture(tNoise2,u*0.021+sd*1.3).r); float seam=(1.0-smoothstep(0.004,0.006+w*1.2,s))*gate; float fine=1.0-smoothstep(0.86,0.99,1.0-ridge*0.2);
    if(seam>0.01){ alb=mix(alb,vec3(1.0,0.66,0.24),seam); me=seam; ro=mix(ro,0.27,seam); h+=0.003*seam; } alb+=vec3(0.03,0.026,0.022)*e*n3.r*fine; ro+=0.22*dust; alb+=vec3(0.022,0.020,0.019)*dust; }
  else if(m==2){ /* gold: hammered, leaf worn where hands reach, dark in the folds */
    alb=mix(vec3(1.0,0.70,0.29),vec3(0.98,0.56,0.20),n2.r); me=1.0; ro=0.24+0.26*n2.r*n1.r*1.6; h=0.0016*n3.b+0.0005*n4.b; float worn=smoothstep(0.55,0.72,n2.r*0.55+n3.r*0.35+0.55*hand+0.24*e*n1.r-0.12); worn*=0.35+0.65*hand+0.25*e; vec3 bole=vec3(0.13,0.030,0.014); alb=mix(alb,bole,worn*0.85); me=mix(me,0.0,worn*0.85); ro=mix(ro,0.55,worn); float pat=smoothstep(0.25,0.85,cav*0.9+n2.r*0.5-0.2); alb=mix(alb,vec3(0.10,0.050,0.020),pat*0.75); me=mix(me,0.25,pat*0.7); ro=mix(ro,0.72,pat*0.7); }
  else if(m==0||m==8){ /* basalt and tuff: coursed, chiselled */
    bool tf=m==8, drum=pipeW&&abs(N.y)<0.04; /* shafts are stacked from drums, walls from ashlar */ float j=n_course(u,tf?vec2(1.10,0.46):(drum?vec2(23.0,pier?mix(0.78,1.75,fate.w):1.10):vec2(0.96,0.42)),(n3.r-0.5)*0.014,id);
#ifdef FIG
    if(tf){ j=1.0; id=vec2(3.0); }
#endif
    bool rub=!tf&&!pipeW&&aux>0.2&&aux<0.6; if(rub){ j=1.0; id=floor(vL*uLmSize*0.0+vec2(floor(u.x*0.24),7.0)); }
    float bh=l_hash12(id+sd); float jt=(1.0-smoothstep(0.009,0.017+px*0.8,j))*clamp(0.030/(0.012+px),0.16,1.0); float th=l_hash12(id+7.3)*6.2832; vec2 cu=n_rot2(u,th*0.12+0.55); float ch=low?0.5:texture(tNoise2,vec2(cu.x*5.2,cu.y*0.62)+bh*9.0).r; float ch2=dist<16.0&&!low?texture(tNoise2,vec2(cu.x*15.0,cu.y*1.5)+bh*5.0).r:0.5;
    vec3 a0=tf?vec3(0.130,0.095,0.078):vec3(0.085,0.088,0.098), a1=tf?vec3(0.255,0.192,0.150):vec3(0.205,0.200,0.195); 
#ifdef FIG
    if(tf){ a0=vec3(0.300,0.245,0.185); a1=vec3(0.470,0.395,0.305); } /* pale limestone, carved from one block */
#endif
    alb=mix(a0,a1,clamp(n1.r*0.75+bh*0.55-0.2,0.0,1.0)); alb*=0.72+0.56*n3.r; alb*=0.86+0.28*ch; ro=(tf?0.86:0.64)+0.16*(n3.r-0.5); h=0.004*ch+0.0012*ch2+0.0025*n3.r-0.016*jt+0.010*bh; alb*=1.0-0.74*jt; { /* every stone was dressed by another hand and sits a hair askew */ vec3 tt,tb; l_basis(N,tt,tb); vec2 q=l_hash22(id+19.0+sd)-0.5; N=normalize(N+(tt*q.x+tb*q.y)*0.075*clamp(0.35/(px+0.02),0.0,1.0)); }
    if(((pipeW&&!drum&&abs(vW.x)>18.0)||(tf&&aux>0.7))&&vW.y<4.2&&vW.y>0.0){ float sh,gd; vec2 wp=pipeW?vec2(vW.z,vW.y):vec2(u.x,vW.y); float b=n_blind(wp,px*1.2,sh,gd); h=h*0.6+b; alb*=1.0-0.72*sh; alb=mix(alb,vec3(0.95,0.62,0.24),gd*0.8); me=gd*0.8; ro=mix(ro,0.34,gd); cav=max(cav,sh*0.7); } alb=mix(alb,alb*1.7+0.012,e*smoothstep(0.4,0.65,n3.r)); alb=mix(alb,vec3(0.20,0.175,0.150),dust*0.42);
#ifdef FIG
    if(tf){ alb*=mix(1.0,0.22,smoothstep(0.02,0.75,cav)); alb=mix(alb,vec3(0.62,0.53,0.42),0.55*smoothstep(0.10,0.80,e)); ro=mix(ro,0.50,e); }
#endif
    float pores=smoothstep(0.62,0.8,n4.b); alb*=1.0-0.35*pores*(tf?1.0:0.5); if(rub){ /* stones of this very building, lying where they fell. Dressed faces keep the mason's strokes in rows; torn ones are shells and splinters, paler, with a dark lip; cracks run through both; the dust of the fall is grey and violet */
      float torn=step(0.42,aux), rw=u.y*11.0+0.9*n2.r+0.25*u.x, ri=floor(rw); vec2 su=vec2(u.x*3.4+ri*0.37+0.8*abs(fract(rw)-0.5),ri*0.173+sd); float stroke=low?0.5:texture(tNoise2,su*vec2(1.0,0.0)+vec2(0.0,su.y)).g, row=mix(0.35,1.0,smoothstep(0.50,0.34,abs(fract(rw)-0.5))); vec4 g1=texture(tNoise2,u*0.43+sd*1.3), g2=low?vec4(0.5):texture(tNoise2,u*1.37+sd*2.1); float q_=g1.r*2.7+g2.g*0.55, sh_=fract(q_), lip_=smoothstep(0.10,0.0,min(sh_,1.0-sh_));
      float ck=abs(texture(tNoise2,u*0.19+sd*0.7).b+0.05*(n3.r-0.5)-0.5), crk=(1.0-smoothstep(0.0025,0.007+px*0.35,ck))*det; float tone_=0.62+0.75*bh; alb=mix(vec3(0.060,0.059,0.066),vec3(0.118,0.113,0.120),clamp(n1.r*0.8+n3.r*0.45-0.15,0.0,1.0))*tone_; alb*=mix(mix(0.72,1.12,stroke)*mix(0.62,1.0,row),(0.70+0.55*sh_)*(1.0-0.45*lip_)*mix(1.0,1.25,g2.r),torn);
      alb=mix(alb,alb*1.9+0.022,e*smoothstep(0.30,0.62,n3.r+0.15)); alb=mix(alb,vec3(0.150,0.139,0.163)*(0.75+0.5*n3.g),0.62*smoothstep(0.45,1.05,up+(n2.r-0.5)*0.9+(g1.g-0.5)*0.5)); alb*=1.0-0.72*crk; alb*=1.0-0.90*cav; alb*=mix(0.28,1.0,smoothstep(-0.01,0.20,vW.y+0.06*(n3.r-0.5))); ro=mix(0.74,0.90,torn)+0.10*(n3.r-0.5); h=mix(0.009*stroke+0.005*row,0.050*sh_*(1.0-lip_)+0.016*g2.r,torn)+0.004*n3.r-0.022*crk; cav*=0.8; } float drip=smoothstep(0.55,0.8,texture(tNoise2,vec2(u.x*0.4+sd,u.y*0.03)).r); alb*=1.0-0.35*drip; ro-=0.16*drip; }
  else if(m==7){ /* vault webs: lapis with gold stars */
    vec2 g=vec2(u.x*1.12,u.y*1.12); vec2 c=floor(g); vec2 f=fract(g)-0.5+(l_hash22(c+3.0)-0.5)*0.42; float big=l_hash12(c+9.0); float s=n_starlet(f,0.05+0.10*big*big); float st=1.0-smoothstep(-0.01,0.012+px*1.2,s); st*=step(0.22,l_hash12(c+1.7)); alb=mix(vec3(0.030,0.044,0.110),vec3(0.055,0.090,0.215),n2.r)*(0.7+0.6*n3.r); ro=0.62+0.2*n3.r; float craq=smoothstep(0.86,0.97,n2.g); alb*=1.0-0.5*craq; h=0.003*n3.r-0.003*craq; st*=smoothstep(0.30,0.42,n3.r+0.12); alb=mix(alb,vec3(1.0,0.70,0.30),st); me=st; ro=mix(ro,0.30,st); if(det>0.3&&!low){ /* close by it is a mosaic: small stones, each set by hand and each a little askew */ vec2 tg=u*19.0+(n2.rg-0.5)*2.2; vec2 tc=floor(tg); vec2 tf=fract(tg)-0.5+(l_hash22(tc)-0.5)*0.16; float te=max(abs(tf.x),abs(tf.y)); float k=1.0-smoothstep(9.0,24.0,dist); float gr=smoothstep(0.40,0.45+px*9.0,te)*k; vec2 h2=l_hash22(tc+31.0); vec3 ta=mix(alb*(0.55+1.1*h2.x),vec3(0.10,0.16,0.30),step(0.90,h2.y)*(1.0-st)*0.8); alb=mix(alb,ta,k); float fl=step(0.955,h2.x)*(1.0-st)*k; alb=mix(alb,vec3(1.0,0.68,0.28),fl); me=max(me,fl); ro=mix(ro,0.20+0.25*h2.y,k*0.8); alb=mix(alb,vec3(0.050,0.046,0.042),gr); me*=1.0-gr; ro=mix(ro,0.85,gr); h-=0.004*gr; vec3 tt,tb; l_basis(N,tt,tb); N=normalize(N+(tt*(h2.x-0.5)+tb*(h2.y-0.5))*0.20*k*(1.0-gr)); } alb*=1.0-0.6*cav; if(!gl_FrontFacing){ alb=vec3(0.03,0.028,0.03); me=0.0; ro=0.7; } }
  else if(m==12){ /* fallen sky: lapis and gold leaf on plaster, broken back to the stone where it was struck */
    vec2 g=u*1.05; vec2 c=floor(g); vec2 f=fract(g)-0.5+(l_hash22(c+3.0)-0.5)*0.42; float big=l_hash12(c+9.0); float st=1.0-smoothstep(-0.01,0.012+px*1.2,n_starlet(f,0.09+0.15*big*big)); st*=step(0.25,l_hash12(c+1.7))*smoothstep(0.34,0.50,n3.r*0.7+n2.g*0.4); alb=mix(vec3(0.045,0.080,0.225),vec3(0.095,0.175,0.420),n2.r)*(0.65+0.7*n3.r); float crq=texture(tNoise2,u*0.61+0.3).g; float crack=smoothstep(0.90,0.985,1.0-abs(crq-0.5)*3.4)*(1.0-smoothstep(16.0,34.0,dist)); float loss=smoothstep(0.93,0.99,e*0.62+n2.r*0.52+n1.g*0.34-0.12*n3.g); vec3 pl=mix(vec3(0.27,0.235,0.195),vec3(0.17,0.135,0.11),n3.r); alb=mix(alb,vec3(1.0,0.70,0.30),st); me=st*(1.0-loss); ro=mix(0.62+0.2*n3.r,0.30,st); alb*=1.0-0.75*crack; alb=mix(alb,pl,loss); ro=mix(ro,0.88,loss); h=0.003*n3.r-0.006*crack-0.010*loss; alb=mix(alb,vec3(0.20,0.175,0.150),dust*0.28); }
  else if(m==6){ /* a rod of black glass in the groove */ alb=vec3(0.012); ro=0.10; }
  else if(m==10){ alb=vec3(0.35,0.22,0.07); me=0.8; ro=0.4; }
  else { alb=vec3(0.004); ro=0.6; }
  if(pier&&(m==0||m==1||m==2)){ float an=atan(vW.z-N_ZW+pk*N_BAY,abs(vW.x)-13.0);
    if(m==2){ /* the hoops: whole on one pier, on the next taken off down to the stone, on others only a crescent is left */ float bare=smoothstep(0.44,0.56,fate.x+0.42*(n1.r-0.5)+0.30*sin(an+fate.z*6.2832)+0.10*(n3.r-0.5)); alb=mix(alb,vec3(0.120,0.108,0.100)*(0.5+0.8*n3.r),bare); me*=1.0-bare; ro=mix(ro,0.82,bare); h-=0.012*bare; alb*=0.55+0.45*fate.w; }
    else { alb*=mix(0.62,1.30,fate.z); /* where it was struck the skin has come off in shells, raw and pale, with a dark lip */ float sp=texture(tNoise2,vec2(u.x*0.19,u.y*0.13)+fate.zw*7.0).b*0.8+0.2*n2.b+0.05*(n3.r-0.5), lvl=mix(0.90,0.60,smoothstep(0.50,1.0,fate.y))+0.012*max(vW.y-7.0,0.0); float wr=texture(tNoise2,vec2(u.x*0.62+fate.w*3.0,u.y*0.019+fate.z)).r*0.62+texture(tNoise2,vec2(u.x*1.9+fate.x,u.y*0.06)).g*0.38; alb*=mix(0.50,1.28,smoothstep(0.34,0.66,wr+0.10*(n3.r-0.5))); alb*=1.0-0.62*smoothstep(0.10,0.75,cav); sp=sp*0.25+0.04*fate.y; float sh=smoothstep(lvl,lvl+0.035,sp), lip=smoothstep(lvl-0.05,lvl,sp)*(1.0-sh); alb=mix(alb,(m==1?vec3(0.050,0.047,0.050):vec3(0.215,0.195,0.175))*(0.55+0.8*n3.g),sh*0.85); alb*=1.0-0.6*lip; ro=mix(ro,m==1?0.42:0.88,sh); me*=1.0-sh; h-=0.045*sh+0.02*sh*n3.r; float cr=abs(texture(tNoise2,vec2(u.x*0.11+fate.w,u.y*0.045)).r-0.5); float ck=(1.0-smoothstep(0.0012,0.0045+px*0.05,cr))*step(0.62,fate.x)*det; alb*=1.0-0.85*ck; h-=0.02*ck; }
    float soot=smoothstep(0.0,1.0,(2.0+11.0*fate.y-vW.y)*0.22+1.6*(n1.r-0.5)+0.7*(n2.r-0.5))*smoothstep(0.30,0.60,fate.w)*0.85; alb*=1.0-0.82*soot; ro=mix(ro,0.88,soot*0.7); me*=1.0-0.55*soot; }
#ifdef VAULT
  if(m==2&&aux>0.3&&uKb.x>0.002){ float ln=smoothstep(0.3,0.8,aux); emi+=mix(vec3(1.0,0.62,0.24),vec3(1.0,0.16,0.20),smoothstep(45.0,60.0,vW.y))*n_rib(vW.y,vW.z)*ln*3.4; }
#endif
#ifdef PETAL
  if(vS.y>0.002&&m==7){ /* the painted sky turns to leaded glass from the springing up: one petal of the rose in every web, its leading runs to the crown */
    float w=aux, tr=smoothstep(w*0.75,w*0.75+0.22,vS.y); float ca=clamp(u.x/(4.5*max(w,0.03)),-0.5,0.5); float A=(ca+floor(vS.x*12.0)+0.5)*0.5236, Q=mix(0.21,0.985,w); vec2 q=Q*vec2(sin(A),cos(A)); vec4 g4=textureLod(tRose,vec2(q.x,-q.y)*0.5+0.5,log2(max(1.0,px*1.1/0.0117))); float lead=smoothstep(0.38,0.62,g4.a)*(1.0-smoothstep(0.62,0.80,cav)); vec3 c=pow(max(g4.rgb*g4.rgb,1e-5),vec3(0.80+0.5*n1.r));
    float run=w-fract(uClock.x-(vW.z-N_ZG)*0.0016)*1.5+0.12; run=exp(-run*run*13.0); vec3 rd=-V; vec2 sg=rd.xz/max(rd.y,0.08)*34.0; vec2 sc=floor(sg); vec2 sh=l_hash22(sc); float star=exp(-dot(fract(sg)-0.2-0.6*sh,fract(sg)-0.2-0.6*sh)*190.0)*step(0.70,sh.x)*sh.y; float far_=1.0-0.45*clamp((vW.z-N_ZE)/224.0,0.0,1.0);
    vec3 gl=mix(c,l_luma(c)*vec3(0.35,0.75,2.1),0.62)*(vec3(0.42,0.62,1.15)*(0.26+0.40*n1.g)+vec3(0.5,0.6,1.0)*run*0.16*uKb.y)*far_*lead+vec3(0.75,0.86,1.0)*star*2.2*lead*smoothstep(0.02,0.12,l_luma(c)+0.05); gl+=vec3(1.0,0.72,0.38)*exp(-pow((cav-0.70)*11.0,2.0))*0.10*(0.4+run); alb=mix(alb,vec3(0.012,0.013,0.018),tr); me*=1.0-tr; ro=mix(ro,mix(0.5,0.10,lead),tr); h=mix(h,(1.0-lead)*0.02,tr); emi+=gl*tr+vec3(1.0,0.66,0.30)*tr*(1.0-tr)*4.0*(1.0-step(0.985,vS.y))*1.2; }
#endif
#ifdef CONES
  if(aux>0.9&&m==2){ emi+=uColC*uKb.w*uClock.z*0.25; }
#endif
#ifdef FIG
  if(uFig.x>0.001&&vW.y>1.75&&vW.y<3.81){ /* when the hall wakes the builders leave their places: first they glow, then the stone lets them go, from the feet up */ float g_=pow(1.0-abs(dot(N,V)),2.2); vec3 rb=sd<4.6?vec3(0.34,0.040,0.030):(sd<9.2?vec3(0.045,0.075,0.235):vec3(0.50,0.30,0.075)); float hem=smoothstep(0.06,0.0,abs(fract(vW.y*1.7+0.12*sin(u.x*7.0))-0.5)-0.03); alb=mix(alb,mix(rb*(0.55+0.9*n3.r),vec3(0.95,0.62,0.24),hem*0.7)*(1.0-0.7*smoothstep(0.1,0.8,cav)),uFig.x*0.80*smoothstep(3.55,3.35,vW.y)); me=hem*0.6*uFig.x; emi+=vec3(1.0,0.60,0.26)*uFig.x*g_*0.10; }
#endif
  vec3 Ng=N; if(!low&&det>0.01) N=n_bump(N,vW,h,det); if(dot(N,V)<0.02) N=normalize(N+V*(0.04-dot(N,V)));
  vec3 E,D; float vis; n_lm(vL,vW,E,D,vis); 
#ifdef PETAL
  E*=1.0-0.8*vS.y; vis*=1.0-vS.y;
#endif
  /* the star, seen through the window from here. Where it arrives the stone is alive; everywhere else dust lies on it: thick on what looks up, in streaks on what stands, hardly at all under the vault */
  if(uKey.w>0.5&&abs(vW.x)>14.9&&vW.y<23.0&&vW.z>N_ZX0) vis=n_arcade(vW); vec3 sT=vec3(0.0); if(vis>0.004&&uKey.x>0.001){ sT=n_star(vW,0.02+0.02*uKb.w); if(uKb.w>0.01) sT=mix(sT,sT*1.9+n_wash(vW)*0.16,uKb.w); sT*=vis; if(sT.r+sT.g+sT.b>0.0005&&!low){ float cs=n_cast(vW+Ng*0.02); sT*=cs; vis*=cs; } }
  float eL, lf=n_life(vW,vis,px,eL), dead=(1.0-lf)*(1.0-max(m==7?0.82:0.0,0.80*smoothstep(27.0,45.0,vW.y)));
  if(dead>0.003&&m!=6){ float run=texture(tNoise2,vec2(u.x*0.43+sd,u.y*0.021+sd)).r, lay=smoothstep(0.20,0.75,up+0.35*cav+(n2.r-0.5)*0.5), v=mix(0.085+0.190*smoothstep(0.30,0.72,run*0.75+n1.g*0.25),0.40,lay)*(0.72+0.56*n3.r); v*=(m==0||m==8)?clamp(l_luma(alb)*7.5,0.40,1.25):1.0; v*=1.0-0.55*cav*(1.0-lay); float cv=dead*mix(0.86,0.98,lay); alb=mix(alb,n_ash(v),cv); me*=1.0-cv; ro=mix(ro,0.94,cv); { float gp=1.0+dead*(n_pale()-1.0); gp/=1.0+dead*l_luma(E)*gp*0.42; E*=gp; D*=gp; } }
  float lE=l_luma(E)+1e-6; vec3 dv=D/lE; float conc=length(dv); vec3 dn=dv/max(conc,1e-3); conc=min(conc,0.97); E*=mix(1.0,(max(dot(N,dn),0.0)+0.22)/(max(dot(Ng,dn),0.0)+0.22),conc);
  E=n_gild(E,me); if(m==7) E=mix(E,l_luma(E)*vec3(0.50,0.72,1.75),0.72*uKa.x); /* the painted sky stays blue */
  float nv=max(dot(N,V),0.02); vec3 F0=mix(vec3(0.045),alb,me); vec3 R=reflect(-V,N); vec3 Fe=l_envBRDF(F0,ro,nv); float occ=1.0-0.75*cav; float a=max(ro*ro,0.003);
  vec3 base=E/L_PI*((1.0-conc)*(0.55+0.45*R.y)+conc*pow(max(dot(R,dn),0.0),mix(16.0,2.0,ro))*mix(6.0,1.8,ro));
  if(me>0.3||m==1) base*=mix(1.0,n_studio(R,ro,vW.z*0.11),m==1?0.85:me)*(m==1?0.62:1.0);
  vec3 rf=n_refl(vW+Ng*0.05,R,ro)*occ; vec3 dif=alb*(1.0-me)*E/L_PI; vec3 amb=dif+Fe*(base+rf); vec3 col=amb;
  { vec3 s=sT; { if(s.r+s.g+s.b>0.0005){ vec3 L=normalize(uStar.xyz-vW); float nl=max(dot(N,L),0.0)*smoothstep(-0.02,mix(0.06,0.012,uKb.w),dot(Ng,L)); /* the shaft fills the nave from pier to pier and runs along them: the rim of the window climbs every column as a band of glass */ vec3 a_=alb*(1.0-me)/L_PI*mix(n_rake(nl),1.25*nl/(nl+0.030),uKb.w)*s+l_brdf(N,V,L,alb*me,max(ro,0.20+0.08*uKb.w),me)*s*mix(1.0,mix(0.16,0.8,me),uKb.w); col+=a_/(1.0+l_max3(a_)*mix(0.95,1.0,uKb.w)); /* a soft shoulder: stone never burns, in no colour */ } } }
  { vec3 l=uPlayer+vec3(0.0,1.1,0.0)-vW; float r2=dot(l,l); float w=clamp(1.0-r2/(uRiderLight.w*uRiderLight.w),0.0,1.0); if(w>0.0) col+=l_brdf(N,V,l/sqrt(r2+1e-4),alb,max(ro,0.14),me)*uRiderLight.rgb*(w*w/(r2+0.6))*3.0; }
  if(uKb.w>0.01&&!low&&m!=7) col+=(alb*(1.0-me)*1.9+Fe*0.5)*n_side(vW,N)*uKb.w*occ*lf;
  if(uPool.w>0.01){ /* the lit floor shines up under the fallen slabs: that is what sets them on the ground */ float rub=step(vW.y,4.6)*step(abs(vW.x),10.7); col+=(alb*(1.0-me)/L_PI+Fe*0.10)*n_glow(vW,N)*mix(2.6*occ,1.0-0.35*cav,rub)*(1.0+(1.6-1.2*clamp(N.y,0.0,1.0))*rub); }
  float pl=l_pulse(vW,34.0,1.3); if(pl>0.002) col+=(alb+Fe*0.6)*vec3(1.0,0.62,0.26)*pl*1.4;
  col=mix(col,n_grey(col),dead); col+=emi+n_burn(vW,eL)*step(0.3,abs(dead-0.5)+0.5); lucyOut(col,clamp(l_luma(amb)/max(l_luma(col),1e-5),0.0,1.0),N,alb,ro,me);
}`;

interface Batch { mesh: THREE.Mesh; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; n: number }
interface Item { mod: number; s: number; mn: THREE.Vector3; mx: THREE.Vector3; A: number[]; B: number[] }
const CFG: Record<string, { d0: number; d1: number; mat: string }> = { pier: { d0: 9, d1: 38, mat: 'std' }, cross: { d0: 9, d1: 42, mat: 'std' }, bay: { d0: 13, d1: 52, mat: 'bay' }, aisle: { d0: 10, d1: 36, mat: 'std' }, vault: { d0: 12, d1: 52, mat: 'vault' }, cvault: { d0: 16, d1: 70, mat: 'vault' }, avault: { d0: 14, d1: 40, mat: 'std' }, petal: { d0: 1e9, d1: 1e9, mat: 'petal' }, cpetal: { d0: 1e9, d1: 1e9, mat: 'petal' }, end: { d0: 26, d1: 110, mat: 'std' }, rose: { d0: 42, d1: 150, mat: 'rose' }, sanct: { d0: 14, d1: 60, mat: 'std' }, altar: { d0: 24, d1: 90, mat: 'cones' }, shards: { d0: 26, d1: 60, mat: 'std' }, rod: { d0: 15, d1: 46, mat: 'std' }, tie: { d0: 16, d1: 60, mat: 'std' }, fig0: { d0: 8, d1: 24, mat: 'fig' }, fig1: { d0: 8, d1: 24, mat: 'fig' }, fig2: { d0: 8, d1: 24, mat: 'fig' }, fig3: { d0: 8, d1: 24, mat: 'fig' }, fig4: { d0: 8, d1: 24, mat: 'fig' }, shell: { d0: 1, d1: 2, mat: 'std' } };

/** the whole building: per frame it picks level of detail and instances for the camera and for its mirror image */
export class Stone {
  readonly group = new THREE.Group(); readonly mirrorGroup = new THREE.Group(); private batches: Batch[][][][] = []; private items: Item[] = []; private mats: Record<string, THREE.ShaderMaterial> = {}; private fr = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private box = new THREE.Box3(); private names: string[] = [];
  /** drawn triangles of the last cull: [main, mirror] */ tris = [0, 0];
  constructor(private ctx: Ctx, U: NU) {
    const mk = (name: string, defines: Record<string, any>, side: THREE.Side = THREE.FrontSide) => (this.mats[name] = gbufferMaterial(ctx.U, { name: 'nave-' + name, vertex: VERT, fragment: FRAG, uniforms: U as any, defines, side })); mk('std', {}); mk('bay', { PARAPET: 1 }, THREE.DoubleSide); mk('vault', { VAULT: 1 }); mk('petal', { PETAL: 1 }, THREE.DoubleSide); mk('rose', { ROSE: 1 }); mk('cones', { CONES: 1 }); mk('fig', { FIG: 1 });
    this.group.name = 'stone'; this.mirrorGroup.name = 'stone-mirror'; this.mirrorGroup.visible = false;
  }
  /** the fallen vaults as seen by the star */ wreck: THREE.BufferGeometry | null = null;
  add(m: Module) {
    if (m.name === 'shards') { const g = m.lods[2] ?? m.lods[1] ?? m.lods[0]; /* without the splinters: smaller than a texel, they would fall as squares */ this.wreck = new THREE.BufferGeometry(); this.wreck.setAttribute('position', new THREE.BufferAttribute(g.P.slice(0, g.n * 3), 3)); this.wreck.setIndex(new THREE.BufferAttribute(g.I.slice(0, g.ni), 1)); }
    if (!CFG[m.name]) return; const mi = this.batches.length; this.names.push(m.name); const cfg = CFG[m.name]; const cache = new Map<Geo, THREE.BufferGeometry>(); const both: Batch[][][] = [];
    const base = (g: Geo) => { let b = cache.get(g); if (b) return b; b = new THREE.BufferGeometry(); const n = g.n; b.setAttribute('position', new THREE.BufferAttribute(g.P.slice(0, n * 3), 3)); const N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 4 + k] = Math.round(g.N[i * 3 + k] * 127); b.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); b.setAttribute('aD', new THREE.BufferAttribute(g.D.slice(0, n * 2), 2)); const l = g.finalL(), L = new Uint16Array(n * 2); for (let i = 0; i < n * 2; i++) L[i] = Math.round(l[i] * 16); b.setAttribute('aL', new THREE.BufferAttribute(L, 2)); const A = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { A[i * 4] = g.A[i * 4]; for (let k = 1; k < 4; k++) A[i * 4 + k] = Math.round(Math.min(1, Math.max(0, g.A[i * 4 + k])) * 255); } b.setAttribute('aM', new THREE.BufferAttribute(A, 4, true)); if (m.hinge) b.setAttribute('aH', new THREE.BufferAttribute(new Float32Array(m.hinge), 4)); b.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(g.I.subarray(0, g.ni)) : g.I.slice(0, g.ni), 1)); cache.set(g, b); return b; };
    const signs = [1, -1].filter(s => m.inst.some(i => i.s === s)); for (const pass of [0, 1]) { const perS: Batch[][] = []; for (const s of [1, -1]) { const per: Batch[] = []; if (signs.includes(s as 1)) for (let l = 0; l < 3; l++) { if (l && m.lods[l] === m.lods[l - 1]) { per.push(per[l - 1]); continue; } const src = base(m.lods[l]); const g = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); const cap = m.inst.length; const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); const mesh = new THREE.Mesh(g, this.mats[cfg.mat]); mesh.frustumCulled = false; mesh.scale.x = s; mesh.name = `${m.name}${l}`; mesh.visible = false; (pass ? this.mirrorGroup : this.group).add(mesh); per.push({ mesh, a, b, n: 0 }); } perS.push(per); } both.push(perS); }
    this.batches.push(both); const g2 = m.lods[2]; const mn = new THREE.Vector3(1e9, 1e9, 1e9), mx = mn.clone().negate(); for (let i = 0; i < g2.n; i++) { mn.x = Math.min(mn.x, g2.P[i * 3]); mn.y = Math.min(mn.y, g2.P[i * 3 + 1]); mn.z = Math.min(mn.z, g2.P[i * 3 + 2]); mx.x = Math.max(mx.x, g2.P[i * 3]); mx.y = Math.max(mx.y, g2.P[i * 3 + 1]); mx.z = Math.max(mx.z, g2.P[i * 3 + 2]); }
    for (const i of m.inst) { const p = place(i, mn.x, mn.y, mn.z), q = place(i, mx.x, mx.y, mx.z); const a = new THREE.Vector3(Math.min(p[0], q[0]), p[1], Math.min(p[2], q[2])), b = new THREE.Vector3(Math.max(p[0], q[0]), q[1], Math.max(p[2], q[2])); if (m.anim === 'petal') { a.x -= 14; b.x += 14; a.z -= 8; b.z += 8; b.y += 8; } a.addScalar(-0.4); b.addScalar(0.4); this.items.push({ mod: mi, s: i.s === 1 ? 0 : 1, mn: a, mx: b, A: [i.x, i.y, i.z, i.q], B: [i.lx, i.ly, i.seed, i.s] }); }
  }
  /** pass 0: the eye. pass 1: its mirror image below the floor (one level coarser). all = ignore the view, coarsest level */
  cull(cam: THREE.Camera, pos: THREE.Vector3, pass: 0 | 1, k = 1, all = false) {
    if (!all) this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as any).reversedDepth); for (const m of this.batches) for (const s of m[pass]) for (const b of s) b.n = 0; let tris = 0; const it = this.items;
    for (let j = 0; j < it.length; j++) { const o = it[j]; if (!all) { this.box.min.copy(o.mn); this.box.max.copy(o.mx); if (pass) { const y0 = this.box.min.y; this.box.min.y = -this.box.max.y; this.box.max.y = -y0; } if (!this.fr.intersectsBox(this.box)) continue; } const c = CFG[this.names[o.mod]]; const dx = Math.max(o.mn.x - pos.x, 0, pos.x - o.mx.x), dy = Math.max(o.mn.y - pos.y, 0, pos.y - o.mx.y), dz = Math.max(o.mn.z - pos.z, 0, pos.z - o.mx.z); const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / k; const l = all ? 2 : pass ? (d < c.d0 * 1.6 ? 1 : 2) : d < c.d0 ? 0 : d < c.d1 ? 1 : 2; const b = this.batches[o.mod][pass][o.s][l]; if (!b) continue; const i4 = b.n * 4; for (let q = 0; q < 4; q++) { b.a.array[i4 + q] = o.A[q]; b.b.array[i4 + q] = o.B[q]; } b.n++; tris += b.mesh.geometry.index!.count / 3; }
    for (const m of this.batches) for (const s of m[pass]) for (const b of s) { b.mesh.visible = b.n > 0; (b.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = b.n; if (b.n) { b.a.needsUpdate = true; b.b.needsUpdate = true; } } this.tris[pass] = tris;
  }
}
