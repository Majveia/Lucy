import type { RealmId } from '../../core/types';
import { MATTER_GLSL } from './matter';

type C3 = [number, number, number];
/** what a world is made of when it is rolled up into a tube */
export interface World {
  /** number of its matter; pieces around, metres along; thickness of a piece; its shape */ k: number; na: number; p: number; th: number; geo: 'slab' | 'leaf';
  /** what stands on its wall: shape, how many per `ep` metres */ ex?: 'rib' | 'rock' | 'flower' | 'slab'; en: number; ep: number;
  /** the light outside it (and its strength), the light at its end, the dust in its air */ sky: C3; sun: number; end: C3; dust: C3;
}
const GOLD: C3 = [1, 0.66, 0.32];
export const WORLDS: Record<RealmId, World> = {
  nave: { k: 1, na: 40, p: 2, th: 0.09, geo: 'slab', ex: 'rib', en: 16, ep: 16, sky: [1, 0.84, 0.64], sun: 1, end: [1, 0.62, 0.42], dust: [1, 0.72, 0.46] },
  sea: { k: 2, na: 36, p: 2.4, th: 0.5, geo: 'slab', ex: 'rock', en: 5, ep: 3, sky: [0.62, 0.82, 1], sun: 0.8, end: [0.80, 0.90, 1], dust: [0.62, 0.86, 1] },
  garden: { k: 3, na: 21, p: 1.25, th: 0, geo: 'leaf', ex: 'flower', en: 3, ep: 3.2, sky: [1, 0.80, 0.42], sun: 1, end: [1, 0.80, 0.42], dust: [1, 0.86, 0.45] },
  dunes: { k: 4, na: 36, p: 2.4, th: 0.35, geo: 'slab', ex: 'slab', en: 12, ep: 42, sky: [1, 0.66, 0.34], sun: 1.25, end: [1, 0.68, 0.36], dust: [1, 0.66, 0.34] },
  deep: { k: 5, na: 36, p: 2.4, th: 0.3, geo: 'slab', ex: 'rock', en: 24, ep: 3, sky: [1, 0.60, 0.26], sun: 0.7, end: [1, 0.66, 0.32], dust: [1, 0.80, 0.56] },
  night: { k: 6, na: 28, p: 2.6, th: 0.06, geo: 'slab', en: 0, ep: 1, sky: [0.72, 0.82, 1], sun: 0.6, end: [1, 0.86, 0.66], dust: [0.86, 0.92, 1] },
  eye: { k: 7, na: 36, p: 2.4, th: 0.2, geo: 'slab', en: 0, ep: 1, sky: GOLD, sun: 0.8, end: [1, 0.86, 0.66], dust: GOLD },
  between: { k: 6, na: 28, p: 2.6, th: 0.06, geo: 'slab', en: 0, ep: 1, sky: GOLD, sun: 0.6, end: GOLD, dust: GOLD },
  test: { k: 6, na: 28, p: 2.6, th: 0.06, geo: 'slab', en: 0, ep: 1, sky: GOLD, sun: 0.6, end: GOLD, dust: GOLD },
};

/** shared by both stages: x = metres around (one turn = CIRC), y = metres along */
export const WALL_GLSL = /* glsl */ `
#define TR 10.0
#define CIRC 62.831853
#define SEC 7.8539816
#define BAY 16.0
float n2(vec2 p){ return textureLod(tNoise2,p,0.0).r; }
/* how far the wall of a world stands in from the tube, in metres. x must close after one turn */
float disp(int k, float x, float y){ float t=x/CIRC;
  if(k==1){ float f=fract(x/SEC)-0.5; return 0.10-1.25*(1.0-4.0*f*f); }
  if(k==2) return (textureLod(tNoise2,vec2(t*2.0+y*0.005,y/58.0+t),1.5).r-0.5)*2.6+0.22*sin(y*0.23+t*L_TAU*3.0+uTime*0.9);
  if(k==4){ float r=textureLod(tNoise2,vec2(t*2.0+y*0.0032,y/92.0+t),1.5).g; return 2.3*pow(max(r,0.0),1.4)-0.75; }
  if(k==5) return 0.55*(textureLod(tNoise2,vec2(t*3.0,y/120.0+t),1.0).r-0.5)-0.25; if(k==6) return 0.10*sin(y*0.13+t*L_TAU*2.0);
  if(k==7) return 0.35*sin(t*L_TAU*12.0+0.05*y);
  return 0.0; }
`;

/** Vertex stage of one coat of the tunnel. Needs CURVE (frameAt, radiusAt, uRide) before it. */
export const COAT_V = /* glsl */ `
uniform vec4 uG;   /* pieces around, metres along, first row, matter */
uniform vec4 uF;   /* where it breaks (m), over how many metres, +1 leaving -1 arriving, what is left of it 0..1 */
uniform vec2 uPt;  /* 0 the wall, 1 what stands on it; thickness */
uniform vec4 uLt;  /* the light at the end: metres, strength, reach, opening 0..1 */
uniform vec4 uCk[3]; /* cracks that run from the board: metres, angle, born, strength */
varying vec4 vQ,vB,vL; varying vec3 vW,vE,vT,vN; varying float vAz; uniform vec2 uSun;
vec3 rotv(vec3 v, vec3 k, float a){ float c=cos(a), s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.0-c); }
float turnTo(float a){ return a-L_TAU*floor(a/L_TAU+0.5); }
float crackAt(float s, float a){ float c=0.0; for(int i=0;i<3;i++){ vec4 q=uCk[i]; float t=uTime-q.z; if(q.w<=0.0||t<0.0||t>4.0) continue; float d=length(vec2(turnTo(a-q.y)*TR,(s-q.x)*0.5)), R=t*48.0; c+=q.w*smoothstep(R,R-10.0,d)*exp(-d*0.040)*smoothstep(4.0,2.2,t); } return c; }
float songAt(vec3 p){ float c=0.0; for(int i=0;i<4;i++){ float t=uTime-uPulse[i].w; if(uPulse[i].w<0.0||t<0.0||t>2.5) continue; float x=(distance(p,uPulse[i].xyz)-uSongV*t)/9.0; c+=exp(-x*x)*exp(-t*1.2); } return c; }
/* 1 under the rider and his lens: there the wall lies smooth and nothing stands in the way */
float clearAt(float s, float a){ return exp(-l_sq(turnTo(a-uRide.y)*TR/2.7))*smoothstep(uRide.z-14.0,uRide.z-3.0,s)*smoothstep(uRide.x+34.0,uRide.x+7.0,s); }
/* how far a piece is from its place: 0 at home, 1 gone */
float away(float s, float a, vec4 h, float late){
  if(uF.z>0.0){ float q=(s-uF.x)/uF.y, x=q-late+(h.x-0.5)*0.9+crackAt(s,a)*1.1*smoothstep(-1.0,-0.1,q), b=clamp(x,0.0,1.0); if(h.y>0.60) b=min(b,0.52+0.20*h.z); return max(b,1.0-clamp(uF.w*1.5-h.w*0.5,0.0,1.0)); }
  float b=clamp(1.0-((s-uF.x)/uF.y-0.30-late*0.3)*1.1+(h.x-0.5)*0.7,0.0,1.0); return max(b,uLt.w*(0.20+0.35*h.x)*smoothstep(uLt.x-26.0,uLt.x+2.0,s)); }
/* where it is then: radius, angle, metres; how it is turned; how large it still is */
void drift(float b, vec4 h, inout float r, inout float a, inout float s, out float w, out float z){ if(uG.w>3.5&&uG.w<5.5&&uPt.x<0.5){ w=0.0; z=1.0; return; } /* sand and gravel crumble where they lie */ float b1=smoothstep(0.0,0.26,b), b2=smoothstep(0.18,1.0,b);
  if(uF.z>0.0){ r-=b1*(0.10+0.45*h.z)+b2*(0.8+5.4*h.w); r=max(r,3.4); s+=b2*(h.x-0.5)*9.0; a+=b2*(h.z-0.5)*0.9; w=b1*0.22*(h.w-0.5)+b2*(1.0+2.8*h.z)*(h.x>0.5?1.0:-1.0)+uTime*(0.25+0.8*h.x)*b2; z=(1.0-0.07*b1)*mix(1.0,0.30+0.60*h.w*h.x+0.25*h.z,b2)*(1.0-smoothstep(0.84,1.0,b));
    float q=turnTo(a-uRide.y), c=2.7/r; a+=(q<0.0?-1.0:1.0)*c*exp(-l_sq(q/c))*smoothstep(TR-0.5,TR-1.8,r)*smoothstep(uRide.z-14.0,uRide.z-3.0,s)*smoothstep(uRide.x+70.0,uRide.x+20.0,s); }
  else { r+=b1*0.25*h.z+b*b*(2.0+10.0*h.w); s+=b*b*(h.x-0.5)*15.0; a+=b*b*(h.z-0.5)*1.3; w=b1*0.16*(h.w-0.5)+b*b*(0.8+2.6*h.z)*(h.x>0.5?1.0:-1.0)+uTime*0.6*b2*(h.x-0.5); z=(1.0-0.06*b1-0.15*b2)*(1.0-smoothstep(0.88,1.0,b)); } }
void lampAt(float s, vec3 T, vec3 O){ float d=uLt.x-s; vL=vec4(normalize(T*max(d,3.0)-O*TR*0.9),uLt.y/(1.0+l_sq(d/uLt.z))); }

void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vQ=vB=vL=vec4(0.0); vW=vE=vT=vN=vec3(0.0); int k=int(uG.w+0.5); float id=float(gl_InstanceID), i=mod(id,uG.x), j=floor(id/uG.x)+uG.z; vec3 P=position, C,T,N,B,E,O; vec4 h=vec4(l_hash33(vec3(i,j,float(k)+uPt.x*9.0)),l_hash13(vec3(j,i,31.0+float(k)))); float s0=(j+0.5)*uG.y, a0=(i+0.5)/uG.x*L_TAU; vAz=cos(a0-uSun.x); if(s0>uLt.x+3.0) return;

  if(uPt.x<0.5&&k!=3){ /* a tile of the wall */ float b=away(s0,a0,h,0.0); if(b>=1.0) return; float a=a0+P.x*L_TAU/uG.x, s=s0+P.y*uG.y, x=a*TR, kc=clearAt(s,a), d=disp(k,x,s)*(1.0-kc); if(k!=1) d-=0.05*kc; frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); vW=C+O*(radiusAt(s)-d+P.z*uPt.y);
    vec2 g=vec2(disp(k,x+0.7,s)-disp(k,x-0.7,s),disp(k,x,s+0.7)-disp(k,x,s-0.7))/1.4*(1.0-kc); vN=normal.z<-0.5?normalize(-O-E*g.x-T*g.y):normal.z>0.5?O:E*normal.x+T*normal.y; vE=E; vT=T; lampAt(s,T,O); float sg=songAt(vW);
    if(b>0.0||sg>0.01){ vec3 C0,T0,N0,B0; frameAt(s0,C0,T0,N0,B0); float r0=radiusAt(s0)-disp(k,a0*TR,s0)*(1.0-clearAt(s0,a0)), r=r0, a1=a0, s1=s0, w,z; vec3 c0=C0+(N0*sin(a0)-B0*cos(a0))*r0; drift(b,h,r,a1,s1,w,z); r+=0.5*sg*(1.0-clearAt(s0,a0)); vec3 q=vW-c0, ax=normalize(h.xyz-0.5+E*0.35+1e-3); if(k==2&&b>0.25){ /* water draws itself together into a drop */ float dr=smoothstep(0.25,0.8,b); q=mix(q,normalize(q+1e-4)*(0.30+0.75*h.y*h.y),dr*0.92); vN=normalize(mix(vN,normalize(q+1e-4),dr)); } vW=C0+T0*(s1-s0)+(N0*sin(a1)-B0*cos(a1))*r+rotv(q,ax,w)*z; vE=rotv(vE,ax,w); vT=rotv(vT,ax,w); vN=rotv(vN,ax,w); lampAt(s1,T0,N0*sin(a1)-B0*cos(a1)); }
    vQ=vec4(x,s,h.z,normal.z<-0.5?0.0:normal.z>0.5?2.0:1.0); vB=vec4(b,sg,h.xy); }

  else if(uPt.x<0.5){ /* a blade of the meadow: it stands in the wall and leans the way the ride goes */ a0+=(fract(j*0.5)+(h.w-0.5)*0.7)/uG.x*L_TAU; float b=away(s0,a0,h,0.0); if(b>=1.0) return; float u=P.y+0.5, v=P.x*2.0, br=step(0.90,h.z), Ln=mix(6.5+5.5*h.x,4.0+2.0*h.x,br), wd=mix(0.20+0.30*h.y*h.y,0.70+0.4*h.y,br), kc=clearAt(s0+Ln*0.6,a0), up=(1.0+1.7*h.w)*(1.0-0.93*kc);
    float sw=(0.12*sin(uTime*1.3+s0*0.11+h.x*6.0)+0.05*sin(uTime*3.1+h.y*40.0))*u*u, r=radiusAt(s0)+0.55-up*sin(u*(1.9+0.7*h.y))*1.05-0.55*kc*u, a=a0+((h.z-0.5)*0.30+sw*0.12)*u*u, s=s0+Ln*u*0.95; float shp=mix((1.0-pow(u,2.4))*smoothstep(-0.10,0.16,u),pow(max(sin(3.1416*clamp(u*0.86+0.14,0.0,1.0)),0.0),0.8),br); float hw=wd*shp*(0.55+0.45*uG.x/21.0);
    frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); float dr=up*1.05*(1.9+0.7*h.y)*cos(u*(1.9+0.7*h.y)); vec3 Tu=normalize(T*Ln-O*(-dr)*-1.0+E*TR*((h.z-0.5)*0.6)*u), Ev=normalize(E+O*(v<0.0?-1.0:1.0)*0.42*(1.0-br*0.4)); vW=C+O*(r+abs(v)*hw*0.42)+E*v*hw; vE=E; vT=Tu; vN=normalize(cross(Ev,Tu)); if(dot(vN,O)>0.0) vN=-vN; lampAt(s,T,O); float sg=songAt(vW);
    if(b>0.0||sg>0.01){ vec3 C0,T0,N0,B0; float s2=s0+Ln*0.5; frameAt(s2,C0,T0,N0,B0); float r0=radiusAt(s0)-up*0.6, rr=r0, a1=a0, s1=s2, w,z; vec3 c0=C0+(N0*sin(a0)-B0*cos(a0))*r0, q=vW-c0, ax=normalize(h.xyz-0.5+T0*0.5+1e-3); drift(b,h,rr,a1,s1,w,z); vW=C0+T0*(s1-s2)+(N0*sin(a1)-B0*cos(a1))*(rr+0.5*sg)+rotv(q,ax,w)*z*mix(1.0,0.42,smoothstep(0.2,0.7,b)); vN=rotv(vN,ax,w); vT=rotv(vT,ax,w); vE=rotv(vE,ax,w); }
    vQ=vec4(v,u,h.z,0.0); vB=vec4(b,sg,br,h.w); }

  else if(k==5){ /* blocks of the ring's ice: many small ones, few as large as a house, all drifting along their band */ float n=mod(id,24.0); j=floor(id/24.0)+uG.z; h=vec4(l_hash33(vec3(n,j,41.0)),l_hash13(vec3(j,n,48.0))); s0=(j+h.x)*3.0; if(s0>uLt.x) return; float sz=0.10+0.50*h.w*h.w+0.9*pow(h.w,12.0); a0=(n+h.y)/24.0*L_TAU; float b=away(s0,a0,h.zxyw,0.0); if(b>=1.0) return; float kc=clearAt(s0,a0), r=radiusAt(s0)-0.05-sz*0.25-2.4*pow(h.z,6.0)*(1.0-kc)+kc*(0.4+sz), a=a0, s=s0, w,z; drift(b,h.wzyx,r,a,s,w,z); vAz=cos(a-uSun.x);
    frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); vec3 ax=normalize(h.xyz-0.5+1e-3); float tn=w+h.y*6.0+uTime*0.5*(h.z-0.5); vec3 lp=P*vec3(1.0+0.5*h.x,1.25,0.72+0.4*h.y)*sz*z; vW=C+O*r+rotv(E*lp.x+T*lp.y+O*lp.z,ax,tn); vN=rotv(E*normal.x+T*normal.y+O*normal.z,ax,tn); vE=E; vT=T; lampAt(s,T,O); vQ=vec4(P.xy*0.5+P.z*vec2(0.31,-0.27)+h.xy*3.0,h.z,3.0); vB=vec4(b,songAt(vW),h.w,sz); }

  else if(k==1){ /* the ribs of the vault: eight arches and eight shafts to a bay */ float n=mod(id,16.0); j=floor(id/16.0)+uG.z; float sb=j*BAY, ring=step(n,7.5), c=(n-8.0*(1.0-ring))*SEC/TR; float am=c+ring*0.5*SEC/TR, sm=sb+(1.0-ring)*0.5*BAY; h=vec4(l_hash33(vec3(n,j,77.0)),l_hash13(vec3(j,n,5.0))); float b=away(sm,am,vec4(h.x,0.0,h.zw),0.42); if(b>=1.0) return; float a=c+ring*P.x*SEC/TR, s=sb+(1.0-ring)*P.x*BAY; if(sb>uLt.x) return; float kc=clearAt(s,a), r=radiusAt(s)-disp(1,a*TR+0.001,s)*(1.0-kc*0.6)+kc*0.55; frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); vec3 X=mix(E,T,ring), Ax=mix(T,E,ring); vW=C+O*(r-P.z)+X*P.y; vN=-O*normal.z+X*normal.y; vE=Ax; vT=X; lampAt(s,T,O); vB=vec4(b,songAt(vW),h.zw); vQ=vec4(P.x*mix(BAY,SEC,ring),P.y,h.x,10.0);
    if(b>0.0){ vec3 C0,T0,N0,B0; frameAt(sm,C0,T0,N0,B0); float w; vec3 c0=C0+(N0*sin(am)-B0*cos(am))*TR, q=vW-c0, ax=normalize(h.xyz-0.5+1e-3); w=b*b*0.9*(h.z-0.5); vW=C0+T0*(sm-sm)+(N0*sin(am)-B0*cos(am))*(TR+b*b*9.0)+rotv(q,ax,w)*(1.0-smoothstep(0.80,1.0,b)); vN=rotv(vN,ax,w); } }

  else if(k==2){ /* drops */ j=floor(id/5.0)+uG.z; h=vec4(l_hash33(vec3(id-5.0*floor(id/5.0),j,3.0)),l_hash13(vec3(j,mod(id,5.0),8.0))); float s=(j+h.x)*3.0, a=h.y*L_TAU+uTime*0.25*(h.z+0.3), q=(s-uF.x)/uF.y; if(s>uLt.x) return; float on=uF.z>0.0?smoothstep(-0.2,0.5,q)*uF.w:smoothstep(-0.1,0.5,q)*mix(1.0,0.30,smoothstep(1.2,2.4,q)); float sz=(0.035+0.34*pow(h.w,7.0)+0.07*h.x)*on; if(sz<0.012) return; float r=radiusAt(s)-0.5-6.0*h.z*h.z, qd=turnTo(a-uRide.y), cc=2.4/r; a+=(qd<0.0?-1.0:1.0)*cc*exp(-l_sq(qd/cc)); frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); float wb=1.0+0.12*sin(uTime*7.0+h.x*30.0); vW=C+O*r+(E*P.x*wb+O*P.y/wb+T*P.z*1.25)*sz; vN=normalize(E*P.x+O*P.y+T*P.z); vE=E; vT=T; lampAt(s,T,O); vQ=vec4(P.xy,h.w,11.0); vB=vec4(0.0,songAt(vW),h.zw); }

  else if(k==3){ /* blossoms */ j=floor(id/3.0)+uG.z; float n=mod(id,3.0); h=vec4(l_hash33(vec3(n,j,13.0)),l_hash13(vec3(j,n,18.0))); s0=(j+h.x)*3.2; a0=h.y*L_TAU; float b=away(s0,a0,vec4(h.xyz,h.w),0.1); if(b>=1.0||s0>uLt.x) return; float kc=clearAt(s0,a0); float r=radiusAt(s0)-0.7-1.5*h.z+kc*1.6, a=a0, s=s0, w,z; drift(b,h,r,a,s,w,z); frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); float sz=(0.40+0.62*h.w*h.w)*z*(1.0-0.7*kc); vec3 F=normalize(-O*0.55-T*0.85+E*(h.x-0.5)), U=normalize(cross(F,E)), X=cross(U,F); float rr=length(P.xy), pl=atan(P.y,P.x); vec3 q=X*P.x+U*P.y+F*(P.z*0.9-0.32*rr*rr+0.10*sin(uTime*1.7+h.x*9.0)*rr); vec3 ax=normalize(h.xyz-0.5+1e-3); vW=C+O*r+rotv(q*sz,ax,w); vN=rotv(normalize(F+(X*P.x+U*P.y)*0.6),ax,w); vE=X; vT=U; lampAt(s,T,O); vQ=vec4(P.xy,h.w,12.0); vB=vec4(b,songAt(vW),h.zy); }

  else if(k==4){ /* the giants' halo, half drowned in the sand */ j=floor(id/12.0)+uG.z; float n=mod(id,12.0); vec3 g=l_hash33(vec3(j,4.0,2.0)); h=vec4(l_hash33(vec3(n,j,23.0)),l_hash13(vec3(j,n,28.0))); s0=(j+0.3+0.4*g.x)*42.0; float aw=0.36; a0=g.y*L_TAU+(n-5.5)*aw; float b=away(s0,a0,vec4(h.x,0.0,h.zw),0.25); if(b>=1.0||s0>uLt.x) return; float kc=clearAt(s0,a0), hi=(1.5+0.9*step(0.5,fract(n*0.5)))*(1.0-0.25*h.z)-0.9*smoothstep(3.5,6.0,abs(n-5.5)); float a=a0+P.x*aw*0.93, s=s0+P.y*2.3, r=radiusAt(s)+0.9-hi*(1.0-P.z)+kc*2.6; frameAt(s,C,T,N,B); O=N*sin(a)-B*cos(a); E=N*cos(a)+B*sin(a); vW=C+O*r; vN=normal.z<-0.5?-O:normal.z>0.5?O:E*normal.x+T*normal.y; vE=E; vT=T; lampAt(s,T,O); vQ=vec4(normal.z<-0.5?vec2(P.x*aw*TR,P.y*2.3):abs(normal.x)>0.5?vec2(P.y*2.3,P.z*hi):vec2(P.x*aw*TR,P.z*hi),h.x,normal.z<-0.5?13.0:14.0); vB=vec4(b,songAt(vW),n,1.0-P.z);
    if(b>0.0){ vec3 C0,T0,N0,B0; frameAt(s0,C0,T0,N0,B0); float r0=radiusAt(s0)-0.3, rr=r0, a1=a0, s1=s0, w,z; vec3 c0=C0+(N0*sin(a0)-B0*cos(a0))*r0, q=vW-c0, ax=normalize(h.xyz-0.5+1e-3); drift(b,vec4(h.xyz,h.w*0.5),rr,a1,s1,w,z); vW=C0+T0*(s1-s0)+(N0*sin(a1)-B0*cos(a1))*rr+rotv(q,ax,w*0.6)*z; vN=rotv(vN,ax,w*0.6); } }
  else return;
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0);
}
`;

/** Fragment stage: what the pieces look like. Everything is lit from the end of the tunnel and by the light outside. */
export const COAT_F = /* glsl */ `
uniform vec4 uG,uF,uLt,uRide; uniform vec2 uPt; uniform sampler2D tWin; uniform vec3 uEndC,uSkC,uSunD; uniform vec2 uSun; /* azimuth of the light outside, strength */
varying vec4 vQ,vB,vL; varying vec3 vW,vE,vT,vN; varying float vAz;
vec3 V,l,E,T,rd; float I,Is,fp,lip;
float lodOf(float tile){ return log2(max(fp*512.0/tile,1.0)); }
vec3 bend(vec3 n, vec2 g){ return normalize(n-E*g.x-T*g.y); }
float lobe(vec3 n, vec3 L, float p){ return pow(max(dot(reflect(-V,n),L),0.0),p); }
float fres(vec3 n){ return 0.03+0.97*pow(1.0-clamp(dot(n,V),0.0,1.0),5.0); }
/* opaque matter under the two lamps and the rider's own */
vec3 lit(vec3 al, vec3 n, float ro, float f0){ float p=2.0/max(ro*ro*ro*ro,0.002), F=f0+(1.0-f0)*pow(1.0-clamp(dot(n,V),0.0,1.0),5.0)*(1.0-ro*0.8), m=(p+2.0)*0.10; return al*(uSkC*0.012+uEndC*I*max(dot(n,l),0.0)*1.15+uSkC*Is*max(dot(n,uSunD),0.0)+l_riderGlow(vW,n)*0.45)+F*(uEndC*I*lobe(n,l,p)*m+uSkC*Is*lobe(n,uSunD,p)*m); }
/* pixel sized stars, one to a cell */
float star(vec2 q, vec2 n, float keep, out vec3 h){ vec2 g=q*n, id=floor(g); h=l_hash32(id+n); if(h.z>keep) return 0.0; vec2 e=(fract(g)-0.5-(h.xy-0.5)*0.6)/n; vec2 X=dFdx(q), Y=dFdy(q); float D=X.x*Y.y-X.y*Y.x; if(abs(D)<1e-9) return 0.0; vec2 p=vec2(e.x*Y.y-e.y*Y.x,X.x*e.y-X.y*e.x)/D; return exp(-min(dot(p,p)*1.2,40.0)); }

/* ---- the Nave: its own windows in leaded panels, a moulded arch of stone round each */
vec3 mNave(vec2 q, vec3 n){ float X=q.x/SEC, Y=q.y/BAY, x=(fract(X)-0.5)*SEC, y=fract(Y)*BAY; vec3 h=l_hash32(vec2(mod(floor(X),8.0)+3.0,floor(Y))); const float W=3.36, S=9.5, Y0=0.7; float ax=abs(x), sx=x<0.0?-1.0:1.0; vec2 c=vec2(ax+W,y-S); float d=y<S?ax-W:length(c)-2.0*W; vec2 dn=y<S?vec2(sx,0.0):normalize(c)*vec2(sx,1.0); if(Y0-y>d){ d=Y0-y; dn=vec2(0.0,-1.0); }
  float sun=0.10+0.90*lip, lt=sun*(0.30+1.25*h.z*h.z); vec3 g=vec3(0.0); if(d<fp){ vec2 uv=vec2(x/(2.0*W)+0.5,(y-Y0)/14.6); if(h.y>0.5) uv.x=1.0-uv.x; float w=floor(h.x*8.0); g=pow(textureLod(tWin,(vec2(mod(w,4.0),floor(w*0.25)+1.0)+vec2(clamp(uv.x,0.006,0.994),-clamp(uv.y,0.004,0.996)))/vec2(4.0,2.0),log2(max(fp*57.0,1.0))).rgb,vec3(2.2)); }
  float bl=n2(q*0.23+h.xy), wob=n2(q*0.9); vec2 hot=vec2(x-(h.x-0.5)*3.0,y-4.0-7.0*h.y); vec3 sm=normalize(n+E*(wob-0.5)*0.16+T*(bl-0.5)*0.16); float sh=fres(sm);
  vec3 o=g*(lt*(1.7+1.6*bl)*(1.0+2.2*exp(-dot(hot,hot)/5.0))*mix(vec3(1.0),uSkC,0.4)+uEndC*I*(0.35+2.2*pow(max(dot(rd,l),0.0),6.0))+vB.y*2.0)+sh*uEndC*I*(lobe(sm,l,22.0)*2.2+lobe(sm,l,220.0)*7.0)*0.5;
  /* saddle bars and leads between the panels */ vec2 pn=vec2(q.x/(CIRC/uG.x),q.y/uG.y), pe=min(fract(pn),1.0-fract(pn))*vec2(CIRC/uG.x,uG.y); float bar=smoothstep(0.045+fp,0.03,min(pe.x,pe.y)); o*=1.0-0.94*bar;
  float inw=smoothstep(-fp*0.6,fp*0.6,d); if(inw>0.0){ float t=clamp(d/0.62,0.0,1.0), st=mt(5,vec2(q.x/CIRC*12.0,q.y/5.236),lodOf(5.236)); vec3 m=bend(n,dn*cos(t*12.566)*0.95*step(d,0.62)); float gd=smoothstep(0.30+fp,0.26,d)*smoothstep(0.15-fp,0.19,d); vec3 al=mix(vec3(0.17,0.145,0.13)*(0.35+0.9*st),vec3(0.95,0.62,0.26),gd); vec3 s=lit(al*(1.0-gd*0.6),m,mix(0.62,0.30,gd),mix(0.04,0.75,gd)); s+=al*vec3(0.20,0.16,0.42)*lt*exp(-max(d,0.0)*1.6)*0.55; s*=0.35+0.65*smoothstep(0.0,0.10,d); o=mix(o,s,inw); }
  return o; }

/* ---- the Mirror Sea: the hollow of a wave, wound round the ride. Dark glass, the thin lip glows, foam only where it tears */
vec3 mSea(vec2 q, vec3 n, float b){ const float t1=CIRC/9.0, t2=CIRC/3.0; vec2 p=vec2(q.x,q.y+q.x*0.4444444)/t1+vec2(uTime*0.11,-uTime*0.05), r=vec2(q.x,q.y-q.x*0.3333333)/t2+vec2(uTime*0.040,uTime*0.018); float L1=lodOf(t1), L2=lodOf(t2), fine=1.0/(1.0+fp*16.0); vec3 a=mt3(0,p,L1+0.6,max(fp/t1,0.0060)), c=mt3(0,r,L2+0.5,max(fp/t2,0.0050)); vec2 g=vec2(a.y+0.4444*a.z,a.z)*0.20*fine/t1+vec2(c.y-0.3333*c.z,c.z)*0.95*(0.35+0.65*fine)/t2; vec3 m=bend(n,g*(1.0-0.6*b));
  float hg=0.35*a.x+0.65*c.x, thin=smoothstep(0.40,0.86,hg), F=fres(m), nv=clamp(dot(m,V),0.0,1.0), z=clamp(fp*3.4,0.0,1.0); /* what is too small to see makes the mirror duller */ float p1=mix(300.0,14.0,z), p2=mix(40.0,8.0,z), k1=mix(9.0,0.7,z);
  float bands=mt(2,vec2(q.y/29.0+q.x/CIRC*2.0,q.x/CIRC*2.0-uTime*0.05),lodOf(29.0)+0.7), patch0=smoothstep(0.42,0.64,n2(vec2(q.x/CIRC*2.0+0.3,q.y/83.0)));
  vec3 deep=vec3(0.0003,0.0022,0.0050)*(0.4+Is*1.5), sss=(vec3(0.004,0.115,0.150)+vec3(0.05,0.26,0.24)*thin*thin)*(uSkC*lip*lip*uSun.y*2.9+uEndC*I*0.55)*(0.22+0.78*thin)*(0.30+0.70*nv)*(0.22+1.35*bands*bands);
  vec3 o=deep+sss+F*(uEndC*I*(lobe(m,l,p2)*1.1+lobe(m,l,p1)*k1)+uSkC*Is*(lobe(m,uSunD,p2)*0.7+lobe(m,uSunD,p1)*k1*0.8));
  float lace=mt(1,r*3.0+vec2(0.0,uTime*0.01),lodOf(t2/3.0)), fo=smoothstep(0.62,0.84,hg+0.20*(bands-0.5)+0.07*lip)*smoothstep(0.30,0.80,lace)*patch0; o=mix(o,vec3(0.74,0.88,0.95)*(uEndC*I*(0.20+0.5*max(dot(m,l),0.0))+uSkC*(Is*0.35+0.10*lip+0.004)),fo*0.7);
  /* small lives light up where the board and the song pass */ float lf=smoothstep(0.55,0.95,mt(3,p*2.0,L1+1.0)); o+=vec3(0.02,0.55,0.75)*lf*(min(l_max3(l_riderGlow(vW,m)),1.0)*0.5+vB.y*1.6); return o; }

/* ---- the Garden: a blade with the light behind it. q = across -1..1, up 0..1 */
vec3 mLeaf(vec2 q, vec3 n, float h, float br, float b){ float av=abs(q.x), u=q.y; float px=max(length(vec2(dFdx(q.x),dFdy(q.x))),1e-4), lod=log2(max(px*200.0,1.0)); float v1=mt(8,vec2(av*0.94+0.02,u*0.92+0.04),lod), v2=mt(6,vec2(q.x*0.22+h*7.0,u*0.35+h*3.0),lod-0.5), vein=mix(v2,v1,br), mid=smoothstep(0.10+px,0.02,av); vec3 m=normalize(n-E*(vein-0.5)*0.22);
  float age=u+0.45*(fract(h*17.0)-0.5); vec3 tint=mix(vec3(0.012,0.040,0.006),vec3(0.125,0.170,0.024),smoothstep(0.05,0.60,age)); tint=mix(tint,vec3(0.66,0.47,0.105),smoothstep(0.42,1.10,age)); tint=mix(tint,vec3(0.72,0.33,0.05),smoothstep(0.90,0.94,fract(h*31.0))*0.8)*(0.45+0.95*vein); float root=smoothstep(-0.05,0.75,u);
  float th=0.12+0.88*pow(max(dot(rd,l),0.0),5.0), edge=smoothstep(0.78-px,1.0,av); vec3 o=tint*root*(uEndC*min(I,2.2+0.25*I)*th*(3.0+5.5*edge)+uSkC*(0.020+(0.30+0.70*pow(max(dot(rd,uSunD),0.0),2.0))*lip*Is*2.9*(1.0+1.2*edge))); o*=1.0-0.5*mid; return (o+lit(tint*0.16*root,m,0.60,0.03)*0.6)*(1.0+2.0*vB.y); }

/* ---- the Dust: ripples that grew by themselves on dunes that lie round the ride */
vec3 mSand(vec2 q, vec3 n, out float loose){ float wv=n2(vec2(q.x/CIRC*3.0,q.y/41.0)), big=n2(vec2(q.x/CIRC*2.0,q.y/190.0)), md=n2(vec2(q.x/CIRC*9.0,q.y/7.0)); /* two winds have blown here: long ripples from one side, short ones from the other; where neither did the sand lies smooth */
  float w2=n2(vec2(q.x/CIRC*2.0+0.4,q.y/67.0)), w3=n2(vec2(q.x/CIRC*5.0,q.y/19.0)), sel=smoothstep(0.43,0.55,w2+0.10*(w3-0.5)); const float t1=23.0, t2=9.5; vec2 wp=vec2(0.30*(wv-0.5)+0.10*(w3-0.5),0.22*(w2-0.5));
  vec2 p=vec2(q.y*0.0390+q.x*1.0/CIRC,-q.y*0.0170+q.x*2.0/CIRC)+wp, r=vec2(q.y*0.0560-q.x*5.0/CIRC,q.y*0.0860+q.x*3.0/CIRC)-wp*1.7; float L=lodOf(mix(t1,t2,sel)); vec3 a1=mt3(4,p,lodOf(t1)+0.4,max(fp/t1,0.0045)), a2=mt3(4,r,lodOf(t2)+0.4,max(fp/t2,0.0045)), a=mix(a1,a2,sel);
  vec2 g1=vec2(a1.y*1.0/CIRC+a1.z*2.0/CIRC,a1.y*0.0390-a1.z*0.0170)*0.165, g2=vec2(-a2.y*5.0/CIRC+a2.z*3.0/CIRC,a2.y*0.0560+a2.z*0.0860)*0.055; vec2 g=mix(g1,g2,sel)*(0.10+1.15*smoothstep(0.34,0.60,wv+0.25*(w3-0.5)))/(1.0+fp*2.0); vec3 m=bend(n,g); float cr=smoothstep(0.50,0.98,a.x)*smoothstep(3.4,1.0,L);
  float gr=mt(5,q/2.6,lodOf(2.6)); vec3 al=mix(vec3(0.47,0.215,0.085),vec3(0.74,0.46,0.235),smoothstep(0.36,0.62,big+0.10*(a.x-0.5)))*(0.90+0.20*gr); loose=0.16*l_hash12(floor(q*18.0))+0.20*gr+0.64*smoothstep(0.24,0.76,md); vec3 o=lit(al,m,0.80,0.02); o+=al*uEndC*I*cr*pow(max(dot(rd,l),0.0),4.0)*1.2; /* sand that creeps with the wind */ float cp=mt(2,vec2(q.x/CIRC*5.0,q.y/27.0-uTime*0.42),lodOf(12.0)+0.8); o+=al*(uEndC*I*0.40+uSkC*Is*0.20)*cp*cp*cp*0.6; vec3 h; float gl=star(q,vec2(9.0,9.0),0.05,h); o+=uEndC*gl*(I*2.0+Is*1.2)*h.x*smoothstep(0.02,0.006,fp); return o; }

/* ---- the Deep: the ring rolled up. Hundreds of grooves of ice gravel, dark and bright, with true gaps between the bands */
float groove(float f, float n, float seed, float w){ float g=f*n, a=l_hash11(mod(floor(g),13.0*n)+seed), b=l_hash11(mod(floor(g)+1.0,13.0*n)+seed), x=fract(g), k=w*n; return mix(mix(a,b,smoothstep(1.0-min(k,1.0)-0.08,1.0,x)),0.42,smoothstep(0.35,1.1,k)); }
vec3 mRing(vec2 q, vec3 n, out float hole){ float t=q.x/CIRC, wv=n2(vec2(t*2.0+0.2,q.y/170.0)); float f=t*13.0+1.9*(wv-0.5)+0.10*sin(q.y*0.043+t*L_TAU*3.0), id=floor(f), x=fract(f)-0.5, w=abs(dFdx(f-id))+abs(dFdy(f-id)); if(w>0.5) w=0.02; vec3 h=l_hash33(vec3(mod(id,13.0),5.0,3.0)); vec3 ic=mt3(7,q/2.9,lodOf(2.9),max(fp/2.9,0.006)); float gr=mt(5,q/1.9,lodOf(1.9)), md=n2(vec2(t*9.0,q.y/8.0)); float wd=0.27+0.22*h.x; hole=wd-abs(x)+0.09*(gr-0.5)+0.10*(ic.x-0.5); float cr=smoothstep(0.02,0.22,md);
  float g1=groove(f,5.0,1.0,w), g2=groove(f,17.0,2.0,w), g3=groove(f,53.0,3.0,w), ln=clamp(g1*0.55+g2*g2*0.55+g3*0.25-0.12,0.0,1.2)*(0.45+0.8*h.y); vec3 m=bend(normalize(n+E*(g2-0.5)*0.5),ic.yz*0.16/(1.0+fp*8.0));
  vec3 cl=mix(vec3(1.0,0.66,0.36),vec3(0.86,0.90,1.0),smoothstep(0.55,0.95,h.z)*0.75); vec3 al=cl*(0.018+0.62*ln*ln)*(0.45+0.95*ic.x*ic.x+0.35*gr); vec3 o=lit(al,m,0.34,0.06)*1.25+al*uEndC*min(I,3.0)*(0.20+1.3*pow(max(dot(rd,l),0.0),6.0)); o+=vec3(1.0,0.60,0.27)*pow(ln,3.0)*(0.05+0.95*lip*lip)*uSun.y*(0.4+0.6*Is)*(0.35+0.9*ic.x)*1.15; o+=cl*(uEndC*min(I,2.0)+uSkC*lip*0.4)*smoothstep(0.80,0.97,ic.x)*0.55*(0.2+ln);
  hole-=(1.0-cr)*0.0; vec3 k,k2; float s1=star(q,vec2(5.0,3.2),0.26,k)*smoothstep(0.10,0.02,fp), s2=star(q+3.7,vec2(1.6,1.1),0.26,k2)*smoothstep(0.30,0.08,fp); o+=mix(vec3(1.0,0.86,0.66),vec3(0.75,0.87,1.0),step(0.5,k.x))*(s1*(0.25+4.0*pow(k.y,6.0))+s2*(0.3+8.0*pow(k2.y,5.0)))*(0.30+0.9*lip+I); return o*(1.0+2.0*vB.y); }
/* a block of it: blue in its body, the fire of the disc on its edges */
vec3 mIce(vec3 n0, float sz, float b){ vec3 f=cross(dFdx(vW),dFdy(vW)); f/=max(length(f),1e-9); if(dot(f,V)<0.0) f=-f; vec3 n=normalize(mix(n0,f,0.62)); float px=length(vec2(length(dFdx(vQ.xy)),length(dFdy(vQ.xy)))), lo=log2(max(px*400.0,1.0)), c=mt(7,vQ.xy,lo), c2=mt(7,vQ.yx+0.3,lo), nv=clamp(dot(n,V),0.0,1.0); vec3 m=normalize(n+E*(c-0.5)*0.45+T*(c2-0.5)*0.45); float thr=pow(max(dot(rd,l),0.0),3.0), rim=pow(1.0-nv,2.4);
  vec3 body=mix(vec3(0.030,0.060,0.115),vec3(0.42,0.56,0.74),c*c*c2*1.8); vec3 o=body*(0.030+0.30*lip*uSun.y)+lit(body*0.55,m,0.20,0.07)+uSkC*rim*(0.12+0.9*lip)*uSun.y*0.50; o+=uEndC*I*(rim*1.9+0.55*pow(c,3.0))*(0.20+0.80*thr); o+=(uEndC*I*0.8+uSkC*lip*0.35)*(pow(max(dot(reflect(-V,m),uSunD),0.0),50.0)*5.0+smoothstep(0.80,0.95,c)*0.35); return o*(1.0+2.5*vB.y); }

/* ---- First Night: the lake that held the sky. The stars lie deep under the glass, a drop falls now and then and its rings run over them */
vec3 mLake(vec2 q, vec3 n){ vec3 h,h2; float rg=0.0; vec2 sl=vec2(0.0); { vec2 c=floor(vec2(q.x/CIRC*4.0,q.y/21.0)); for(int i=0;i<2;i++){ vec2 id=c+vec2(0.0,float(i)-0.0*q.x); vec3 k=l_hash33(vec3(mod(id.x,4.0),id.y,6.0)); vec2 e=q-(id+vec2(0.25+0.5*k.x,0.2+0.5*k.y))*vec2(CIRC/4.0,21.0); float d=length(e), ag=fract(uTime*0.09+k.z)*22.0, x=d-ag, w=exp(-x*x*0.35)*smoothstep(22.0,6.0,ag)*smoothstep(0.0,2.0,ag); sl+=e/max(d,0.1)*w*cos(x*3.4)*0.22; } }
  vec3 a=mt3(0,vec2(q.x/CIRC*4.0+uTime*0.01,q.y/15.7),lodOf(15.7)+1.0,0.008); vec3 m=bend(n,sl/(1.0+fp*8.0)+a.yz*0.0035); vec2 e=vec2(dot(rd,E),dot(rd,T))/max(abs(dot(rd,n)),0.16)+sl*0.35; vec2 u=q+e*3.0, w=q+e*9.0; float t=w.x/CIRC, band=n2(vec2(t*2.0+w.y/260.0,w.y/210.0)), ds=n2(vec2(t*5.0,w.y/47.0)), d2=n2(vec2(t*11.0,w.y/17.0)), milk=smoothstep(0.44,0.74,band+0.16*(ds-0.5));
  float f1=smoothstep(0.55,0.12,fp*1.3), f2=smoothstep(0.42,0.10,fp*2.4), s1=star(u,vec2(1.3,0.9),0.16,h)*f1, s2=star(w,vec2(2.4,1.9),0.16+0.34*milk,h2)*f2; vec3 o=mix(vec3(0.72,0.84,1.0),vec3(1.0,0.76,0.50),step(0.62,h.x))*s1*(0.5+11.0*pow(fract(h.z*41.0),7.0))+vec3(0.88,0.92,1.0)*s2*(0.10+0.9*pow(h2.x,4.0)); o+=mix(vec3(0.24,0.22,0.27),vec3(0.62,0.42,0.25),smoothstep(0.35,0.7,ds))*milk*milk*(0.25+1.2*ds*d2)*0.42;
  return o*(0.5+0.5*clamp(dot(n,V)*3.0,0.0,1.0))+fres(m)*(uEndC*I*(lobe(m,l,24.0)*0.8+lobe(m,l,mix(300.0,30.0,clamp(fp*3.0,0.0,1.0)))*mix(8.0,1.5,clamp(fp*3.0,0.0,1.0)))+uSkC*Is*lobe(m,uSunD,220.0)*6.0)+uSkC*length(sl)*0.05*(0.2+lip)+vB.y*vec3(0.3,0.4,0.5)*0.3; }

/* ---- the Eye: its iris, spun of gold */
vec3 mIris(vec2 q, vec3 n){ float f=mt(6,vec2(q.x/CIRC*14.0,q.y/46.0),lodOf(9.0)), g=mt(6,vec2(q.x/CIRC*29.0+0.3,q.y/71.0+0.2),lodOf(5.0)), w=n2(vec2(q.x/CIRC*3.0,q.y/90.0)); vec3 al=mix(vec3(0.20,0.055,0.012),vec3(1.0,0.66,0.28),f*g*1.6); return lit(al*0.5,normalize(n+E*(f-0.5)*1.2),0.34,0.5)+al*f*f*g*(0.10+0.9*w*w)*0.8*(1.0+2.0*vB.y); }

void main(){ vec3 e=vW-uCam; float dist=length(e); rd=e/dist; V=-rd; l=vL.xyz/max(length(vL.xyz),1e-4); I=vL.w; E=normalize(vE+1e-5); T=normalize(vT+1e-5); vec3 n=normalize(vN+1e-6); if(vQ.w<9.5&&dot(n,V)<0.0) n=-n; vec2 q=vQ.xy; vec2 X=dFdx(q), Y=dFdy(q); float a=length(X), c=length(Y); fp=pow(max(a,c),0.62)*pow(max(min(a,c),1e-5),0.38);
  int k=int(uG.w+0.5); lip=smoothstep(-0.30,0.95,vQ.w<0.5&&k!=3?cos(q.x/TR-uSun.x):vAz); float pool=smoothstep(0.40,0.66,n2(vec2(0.31+uF.z*0.1,vQ.y/97.0))); if(k==3||k==5) pool=0.35+0.65*pool; Is=uSun.y*(0.10+0.90*pool); float loose=1.0; vec3 o;
  if(vQ.w<0.5||(vQ.w>1.5&&vQ.w<2.5)){ if(k==1) o=mNave(q,n); else if(k==2) o=mSea(q,n,vB.x); else if(k==3) o=mLeaf(q,n,vQ.z,vB.z,vB.x); else if(k==4) o=mSand(q,n,loose); else if(k==5) o=mRing(q,n,loose); else if(k==7) o=mIris(q,n); else o=mLake(q,n); }
  else if(vQ.w<1.5){ /* broken edges */ if(k==1) o=lit(vec3(0.05),n,0.35,0.5)+vec3(0.35,0.75,0.70)*uEndC*I*0.07; else if(k==2) o=mSea(q,n,vB.x); else if(k==4) o=mSand(q,n,loose)*0.7; else if(k==5) o=mRing(q,n,loose)*0.6; else o=vec3(0.02)+uEndC*I*0.4*fres(n); }
  else if(vQ.w<3.5) o=mIce(n,vB.w,vB.x);
  else if(vQ.w<10.5){ /* a rib: old stone, a fillet of gold on its spine */ float st=mt(5,q/3.0+vQ.z,lodOf(3.0)), gd=smoothstep(0.055+fp,0.040,abs(q.y)); vec3 al=mix(vec3(0.20,0.17,0.15)*(0.35+0.9*st),vec3(1.0,0.66,0.28),gd); o=lit(al*(1.0-0.55*gd),normalize(n+E*(st-0.5)*0.3),mix(0.60,0.28,gd),mix(0.04,0.7,gd))+al*vec3(0.16,0.13,0.34)*0.05; }
  else if(vQ.w<11.5){ float nv=clamp(dot(n,V),0.0,1.0); o=vec3(0.004,0.02,0.03)+uEndC*I*(pow(1.0-nv,3.0)*1.3+lobe(n,l,60.0)*5.0+smoothstep(0.86,0.97,dot(-n,l))*2.2)+uSkC*Is*(lobe(n,uSunD,90.0)*8.0+pow(1.0-nv,3.0)*0.4); }
  else if(vQ.w<12.5){ /* petals */ float r=length(q), an=atan(q.y,q.x), kd=step(0.55,vB.z); vec3 t=mix(vec3(0.92,0.86,0.72),vec3(0.50,0.20,0.72),kd)*(0.55+0.45*r)*(0.72+0.28*cos(an*48.0)); t=mix(vec3(1.0,0.58,0.08),t,smoothstep(0.17,0.24,r)); float th=0.25+0.75*pow(max(dot(rd,l),0.0),2.0); o=t*(uEndC*I*th*2.0+uSkC*(0.05+0.45*Is)*max(dot(n,uSunD)*0.6+0.4,0.0))*(1.0+2.0*vB.y); }
  else { /* carved stone: rings and rays, gold left in some cuts */ float st=mt(5,q/4.0+vQ.z,lodOf(4.0)); vec2 g=vec2(mt(5,(q+vec2(0.03,0.0))/4.0+vQ.z,lodOf(4.0))-st,mt(5,(q+vec2(0.0,0.03))/4.0+vQ.z,lodOf(4.0))-st)*2.2; float cut=0.0, gd=0.0; if(vQ.w<13.5){ float r=length(q-vec2(0.0,-0.2)), f=fract(r*2.6), wv=fp*2.6; cut=smoothstep(0.10,0.20+wv,f)*smoothstep(0.62+wv,0.50,f)*step(0.24,r)*step(r,1.35); float ed=min(1.62-abs(q.x),1.08-abs(q.y)); cut=max(cut,smoothstep(0.16+fp,0.13,abs(ed-0.02))*0.0); gd=cut*step(0.55,fract(vB.z*0.37+floor(r*2.6)*0.618)); g+=normalize(q+vec2(0.0,0.2)+1e-3)*(smoothstep(0.10,0.15+wv,f)*smoothstep(0.25+wv,0.2,f)-smoothstep(0.47,0.52+wv,f)*smoothstep(0.62+wv,0.57,f))*0.8*step(0.24,r)*step(r,1.35); } vec3 al=mix(vec3(0.42,0.27,0.16)*(0.45+0.8*st)*(1.0-0.5*cut),vec3(1.0,0.66,0.28)*0.5,gd*0.8); o=lit(al,bend(n,g),mix(0.8,0.35,gd),mix(0.03,0.6,gd))*mix(0.35,1.0,smoothstep(0.0,0.55,vB.w)); }
  if(k==4&&vB.x>0.0&&vQ.w<2.5){ float hole=loose-vB.x*1.12+0.06; if(hole<0.0) discard; o+=(uEndC*I+uSkC*Is*0.5)*vec3(1.0,0.62,0.30)*exp(-hole*26.0)*0.55; } /* grain by grain */
  if(k==5&&vQ.w<2.5){ float md=0.5*n2(vec2(q.x/CIRC*9.0,q.y/8.0))+0.5*n2(vec2(q.x/CIRC*31.0,q.y/2.0)); if(loose<0.0||(vB.x>0.0&&smoothstep(0.26,0.74,md)<vB.x*1.1-0.05)) discard; } /* the near wall is the dark frame of the picture */ o*=smoothstep(0.35,1.5,dist)*(0.34+0.66*smoothstep(3.0,26.0,dist)); lucyOut(o,0.0,n,vec3(0.0),1.0,0.0); }
`;
export { MATTER_GLSL };
