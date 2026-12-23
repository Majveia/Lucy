import { BARM, RIB, SECT, SQ, ZN } from './time';
const f = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
/** beams that lean out of the windows into the nave: every beam is a slab, the light in it a length. No noise, no steps */
export const SHAFT_GLSL = /* glsl */ `
vec3 eShafts(vec3 ro, vec3 rd, float D){ if(rd.z>-0.05) return vec3(0.0); vec3 sum=vec3(0.0); float i0=floor((EZN-ro.z)/ERIB)-1.0; for(int s=0;s<2;s++){ float sx=s==0?1.0:-1.0; /* a = z + 0.55*(wall-|x|) : along the nave; b = y + 0.95*(wall-|x|) : height at the window */ float da=rd.z-0.55*sx*rd.x, a0=ro.z+0.55*(EWALL-sx*ro.x); float db=rd.y-0.95*sx*rd.x, b0=ro.y+0.95*(EWALL-sx*ro.x); if(abs(db)<1e-4) db=1e-4; float t0=(20.0-b0)/db, t1=(60.0-b0)/db; float lo=max(min(t0,t1),0.0), hi=min(max(t0,t1),D); float tx=(sx*EWALL-ro.x)/(abs(rd.x)<1e-4?1e-4:rd.x), t2=(-sx*17.0-ro.x)/(abs(rd.x)<1e-4?1e-4:rd.x); lo=max(lo,min(tx,t2)); hi=min(hi,max(tx,t2)); if(hi<=lo) continue; for(int i=0;i<11;i++){ float id=i0+float(i); float zc=EZN-(id+0.5)*ERIB; float u0=(zc+10.5-a0)/da, u1=(zc-10.5-a0)/da; float a=max(lo,min(u0,u1)), b=min(hi,max(u0,u1)); if(b<=a) continue; float m=0.5*(a+b); vec3 p=ro+rd*m; float dw=(EWALL-sx*p.x); vec4 w=eLead(eBar(zc))+eWoven(eBar(zc))*eOne(id); float k=w.x+0.45*w.z+0.25*w.w; if(k<0.02) continue; float edge=min(b-a,14.0); sum+=eCol(w)*k*edge*exp(-dw*0.030-m*uAhead.w*1.15)*eLit(p.z); } } return sum; }
`;
/** half width between the piers, the wall behind them, the springing, the crown, the height the rider falls along */
export const W = 22, WALL = 27, SPRING = 40, APEX = 76, AXIS = 13, CHAPEL = 0.82, REACH = 620;

/** where we are, what colour leads, what the polished stone sees */
export const EYE_GLSL = /* glsl */ `
#define EZN ${f(ZN)}
#define EBAR ${f(BARM)}
#define ERIB ${f(RIB)}
#define EW ${f(W)}
#define EWALL ${f(WALL)}
#define ESPR ${f(SPRING)}
#define EAPX ${f(APEX)}
#define EREACH ${f(REACH)}
uniform vec4 uAhead;    // light at the end: radiance rgb, w haze per metre
uniform vec4 uPaneP[3]; // centre of the nearest light-drawings, w = how much of them is written
uniform vec4 uNave;     // x master light, y front of the arriving light (z), z woven brightness, w kick
uniform float uT;       // seconds since the fall began
uniform vec4 uRide;     // x where she is (z), y how many bays ahead of her are awake, z light of the thread, w light of the people
const vec3 GOLD=vec3(1.0,0.56,0.17), VIOLET=vec3(0.36,0.075,1.0), SAPPHIRE=vec3(0.018,0.25,1.0), EMERALD=vec3(0.16,0.82,0.14), AMBER=vec3(1.0,0.34,0.045);
float eBar(float z){ return (EZN-z)/EBAR; }
vec4 eJoined(float b){ return vec4(1.0,smoothstep(${f(SECT[0])},${f(SECT[1])},b),smoothstep(${f(SECT[2])},${f(SECT[3])},b),smoothstep(${f(SECT[4])},${f(SECT[5])},b)); }
float eWoven(float b){ return smoothstep(${f(SECT[6])},${f(SECT[7])},b); }
vec4 eLead(float b){ vec4 j=eJoined(b); return vec4(1.0-j.y,j.y*(1.0-j.z),j.z*(1.0-j.w),j.w*(1.0-eWoven(b))); }
vec3 eCol(vec4 w){ return w.x*VIOLET+w.y*SAPPHIRE+w.z*mix(EMERALD,GOLD,0.34)+w.w*AMBER; }
vec4 eOne(float id){ float k=mod(floor(id+0.5),4.0); return vec4(k<0.5,k>0.5&&k<1.5,k>1.5&&k<2.5,k>2.5); }
/* the colour of the beat-bay 'id' (0 at the first rib) */
vec3 eSong(float b, float id){ return eCol(eLead(b)+eWoven(b)*eOne(id)); }
/* near the end the nave draws in around the axis and its windows go out: vW stays in the space of the untouched nave, only the picture is squeezed */
float eIn(float z){ return smoothstep(${f(SQ[0])},${f(SQ[1])},EZN-z); }
float eSq(float z){ return mix(1.0,${f(SQ[2])},eIn(z)); }
vec3 eNarrow(vec3 p){ return vec3((p.xy-vec2(0.0,13.0))*eSq(p.z)+vec2(0.0,13.0),p.z); }
vec3 eEye(vec3 p){ return vec3((uCam.xy-vec2(0.0,13.0))/eSq(p.z)+vec2(0.0,13.0),uCam.z); }
/* a rib wakes when she is uRide.y bays before it: always on the beat, with a flare that settles. Behind her it dies */
float eWake(float z){ float a=uRide.y-(uRide.x-z)/ERIB; if(a<=0.0) return 0.0; return smoothstep(0.0,0.30,a)*(1.0+0.75*exp(-a*2.4))*(1.0-smoothstep(0.6,3.2,(z-uRide.x)/ERIB)); }
float eLive(float z){ float u=(EZN-z)/ERIB, i=floor(u), f=u-i; return mix(eWake(EZN-i*ERIB),eWake(EZN-(i+1.0)*ERIB),smoothstep(0.0,1.0,f)); }
/* what is lit at all: the chambers around her. Further on there is only a breath of it */
float eLit(float z){ return uNave.x*(0.010+0.990*eLive(z))*mix(1.0,0.07,eIn(z)); }
/* at the end of what is drawn there is nothing but dark */
float eDeep(float z){ return smoothstep(EREACH*0.84,EREACH*0.42,uCam.z-z); }
/* which beat bay, and the window in it: soft lancet on the wall, for reflections and bounce */
float eWin(float z, float y, float s){ float zc=abs(fract((EZN-z)/ERIB)-0.5); return smoothstep(0.30+s,0.30-s,zc)*smoothstep(14.0-24.0*s,20.0+24.0*s,y)*smoothstep(66.0+30.0*s,54.0-30.0*s,y+zc*44.0); }
`;
/** what polished stone sees, and how it is lit (needs the BRDF: G-buffer fragments only) */
export const EYE_LIT = /* glsl */ `
vec3 eE1=vec3(0.0), eD1=vec3(0.0); vec4 eE2=vec4(0.0); /* light of the people (strength and where from), light of the thread (where from, strength) */
/* what shines through or from within answers to who is near: 1 beside one of them, almost nothing where nobody is */
float eNear(){ return 0.07+clamp(l_max3(eE1)*0.62+eE2.w*0.55,0.0,1.5); }
float eRake=1.0; /* how open this surface is to the light at the far end: walls and vaults stand behind the ribs */
vec3 eEnv(vec3 p, vec3 r, float rough){
  float s=max(-r.z,0.0), e=mix(900.0,14.0,sqrt(clamp(rough,0.0,1.0))); vec3 c=uAhead.rgb*(pow(s,e)*mix(5.0,0.8,sqrt(rough))+pow(s,10.0)*0.03);
  float sx=r.x>=0.0?1.0:-1.0; float t=(sx*EWALL-p.x)/(sx*max(abs(r.x),0.02)); vec3 h=p+r*t; float soft=0.05+rough*0.45; if(h.y>0.0&&h.y<EAPX&&t<900.0){ float id=floor((EZN-h.z)/ERIB); c+=eSong(eBar(h.z),id)*eWin(h.z,h.y,soft)*0.22*exp(-t/130.0); }
  for(int i=0;i<3;i++){ vec3 q=uPaneP[i].xyz; float a=uPaneP[i].w; if(a<=0.001) continue; float tp=(q.z-p.z)/(r.z<0.0?min(r.z,-1e-3):max(r.z,1e-3)); if(tp<=0.0) continue; vec2 d=abs((p+r*tp).xy-q.xy)-vec2(9.0,20.0); float k=length(max(d,0.0)); c+=GOLD*a*0.75*exp(-k*k/(24.0+rough*900.0)); }
  return c*eLit(p.z+r.z*min(t,300.0)); }
/* radiance of a surface. alb: base colour, metal 0/1, ao: baked openness. amb = indirect share for the engine's occlusion */
vec3 eShade(vec3 p, vec3 n, vec3 v, vec3 alb, float rough, float metal, float ao, out float amb){
  float b=eBar(p.z), nv=max(dot(n,v),1e-3); float lit=eLit(p.z); vec3 f0=mix(vec3(0.045),alb,metal), dif=alb*(1.0-metal);
  /* the windows of this bay, left and right, falling off with the distance to the wall */
  float hy=smoothstep(-10.0,34.0,p.y)*smoothstep(100.0,50.0,p.y); float dl=(p.x+EWALL), dr=(EWALL-p.x); float id=floor((EZN-p.z)/ERIB); vec3 sg=eSong(b,id);
  vec3 win=sg*(max(0.12+0.88*-n.x,0.0)/(1.0+dl*dl*0.0007)+max(0.12+0.88*n.x,0.0)/(1.0+dr*dr*0.0007)); win+=sg*0.55*max(-n.y,0.0)*smoothstep(10.0,46.0,p.y); vec3 wd=dif*win*0.13*max(hy,0.35*smoothstep(30.0,60.0,p.y))*ao*lit;
  vec3 ind=l_envBRDF(f0,rough,nv)*eEnv(p,reflect(-v,n),rough)*ao; vec3 c=wd+ind; { float dl2=length(eD1); vec3 l=eD1/max(dl2,1e-3); float wrap=mix(0.42,max(dot(n,l)*0.90+0.10,0.0),dl2); vec3 k=dif*eE1*wrap*0.85+l_brdf(n,v,l,vec3(0.0),max(rough,0.20),metal)*0.0; vec3 h=normalize(l+v); float nh=max(dot(n,h),0.0), a2=max(rough,0.16); a2*=a2; a2*=a2; float D=a2/(L_PI*l_sq(nh*nh*(a2-1.0)+1.0)); vec3 fr=f0+(1.0-f0)*pow(1.0-max(dot(v,h),0.0),5.0); k+=eE1*fr*min(D,9.0)*0.25*max(dot(n,l),0.0)*dl2; vec3 t=eE2.xyz; float nt=max(dot(n,t)*0.86+0.14,0.0); vec3 ht=normalize(t+v); float nh2=max(dot(n,ht),0.0); float a3=max(rough,0.24); a3*=a3; a3*=a3; float D2=a3/(L_PI*l_sq(nh2*nh2*(a3-1.0)+1.0)); vec3 ft=f0+(1.0-f0)*pow(1.0-max(dot(v,ht),0.0),5.0); k+=vec3(1.0,0.60,0.24)*eE2.w*(dif*nt+ft*min(D2,7.0)*0.25*max(dot(n,t),0.0)); c+=k*ao*uNave.x*mix(1.0,0.35,eIn(p.z)); wd+=k*ao*0.35; }
  /* the light ahead rakes along everything */
  vec3 L=normalize(vec3(-p.x*0.0016,(15.0-p.y)*0.0016,-1.0)); { vec3 k=l_brdf(n,v,L,alb,max(rough,0.16),metal)*uAhead.rgb*0.9*eRake*uNave.x*mix(0.16,0.5,eIn(p.z))*mix(0.35,1.0,ao); c+=k/(1.0+l_max3(k)*0.30); }
  for(int i=0;i<3;i++){ float a=uPaneP[i].w; if(a<=0.001) continue; vec3 d=uPaneP[i].xyz-p; float r2=dot(d,d); vec3 l=d/sqrt(r2+1e-3); float back=smoothstep(-2.0,10.0,p.z-uPaneP[i].z); c+=l_brdf(n,v,l,alb,max(rough,0.22),metal)*GOLD*a*back*ao*820.0/(r2+620.0)*lit; }
  /* the rider's own small light, sheen included */
  vec3 g=l_riderGlow(p,n); c+=g*(dif+f0*0.35)/L_PI; c+=(dif*0.6+f0*0.5)*sg*l_pulse(p,90.0,2.2)*2.0;
  amb=clamp(l_luma(ind+wd)/max(l_luma(c),1e-4),0.0,1.0); return max(c,0.0)*eDeep(p.z); }
`;

/** the skeleton everything hangs on: one cross-section per song, blended by weights w = (nave, sea, garden, dunes) */
export const ARCH_GLSL = /* glsl */ `
const float S0=0.474; const float AX=18.4545, AR=40.4545;
float aHead(float x){ x=clamp(x,0.0,1.0)*22.0+AX; return sqrt(max(AR*AR-x*x,0.0))/36.0; } /* pointed head: 1 at the crown, 0 at the springing */
vec2 cNave(float s){ if(s<S0) return vec2(EW,ESPR*s/S0); float a=(s-S0)/(1.0-S0)*1.09783; return vec2(-AX+AR*cos(a),ESPR+AR*sin(a)); }
vec2 cBez(vec2 a, vec2 b, vec2 c, vec2 d, float t){ float u=1.0-t; return u*u*u*a+3.0*u*u*t*b+3.0*u*t*t*c+t*t*t*d; }
/* sd: which side. A cathedral is even, a sea, a wood and a canyon are not */
vec2 cSea(float s, float sd){ return sd>0.0?cBez(vec2(15.0,-7.0),vec2(53.0,9.0),vec2(43.0,104.0),vec2(-4.0,66.0),s):cBez(vec2(15.0,-7.0),vec2(46.0,6.0),vec2(33.0,86.0),vec2(7.0,54.0),s); }
vec2 cWood(float s, float sd){ return sd>0.0?cBez(vec2(25.0,-3.0),vec2(14.0,30.0),vec2(24.0,72.0),vec2(-4.0,80.0),s):cBez(vec2(23.0,-3.0),vec2(19.0,24.0),vec2(16.0,66.0),vec2(4.0,80.0),s); }
vec2 cRing(float s, float sd){ float a=mix(-1.15,1.5708,s); return vec2(0.0,28.0)+(33.0+(sd>0.0?2.4:-2.4)*cos(a))*vec2(cos(a),sin(a)); }
vec2 cAll(float s, vec4 w, float sd){ return w.x*cNave(s)+w.y*cSea(s,sd)+w.z*cWood(s,sd)+w.w*cRing(s,sd); }
float bump(float s, float c, float w){ float x=(s-c)/w; x*=x; return exp(-x*x); }
/* half thickness of a rib: x towards the axis, y along the nave */
vec2 rThick(float s, vec4 w, float major){
  vec2 n=mix(vec2(3.0,2.5),vec2(2.0,1.6),smoothstep(S0-0.02,S0+0.03,s))*(1.0+0.30*major);
  vec2 b=mix(vec2(4.0,2.4),vec2(0.12,0.10),pow(s,1.35))*(1.0+0.35*major);
  vec2 g=vec2(2.5)*(mix(1.0,0.26,smoothstep(0.10,1.0,s))+1.5*exp(-s*20.0))*(1.0+0.30*major);
  vec2 d=vec2(2.0,2.8)*(1.0+0.30*major); return w.x*n+w.y*b+w.z*g+w.w*d; }
/* the profile of a rib around itself, in units of its thickness */
float prof(float s, float u, vec4 w){ float r=0.0;
  if(w.x>0.001){ float n=0.80+0.27*sqrt(abs(cos(u*4.0))+0.0004); n*=1.0+0.42*bump(s,0.004,0.014)+0.15*bump(s,0.165,0.0035)+0.34*bump(s,S0+0.002,0.008)+0.15*bump(s,S0-0.017,0.0022); r+=w.x*n; }
  if(w.y>0.001) r+=w.y*(1.0-0.16*pow(abs(sin(u)),6.0)+0.05*cos(u*6.0));
  if(w.z>0.001) r+=w.z*(0.72+0.34*sqrt(abs(cos(u*2.5+s*7.0))+0.002)+0.05*cos(u*11.0+s*31.0));
  if(w.w>0.001) r+=w.w*(0.86+0.20*pow(abs(cos(u)),3.0)+0.018*sin(s*230.0+cos(u*2.0)*1.3)); return r; }
`;
