import { BARM, RIB, SECT, SQ, ZN } from './time';
const f = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
/** half width between the piers, the wall behind them, the springing, the crown, the height the rider falls along */
export const W = 22, WALL = 27, SPRING = 40, APEX = 76, AXIS = 13, CHAPEL = 0.82, REACH = 420;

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
uniform vec4 uHeart;    // the light at the heart of the passage, the only key there is: xyz where it hangs, w its power
uniform vec4 uHeartC;   // its colour, w how large it is (m)
uniform vec4 uHeartB;   // x how far it reaches (m2), y what the dust takes, z how fast its rose turns, w kick
uniform vec4 uRide;     // x where she is (z), y how many bays ahead of her are awake, z light of the thread, w light of the people
uniform vec4 uHim;      // the second light, small and golden: his halo. xyz where it hangs, w its power
uniform vec4 uWk;       // whom it wakes: x how far ahead of him the waking has come (m), y over how many metres, z how far behind him they still look after him, w unused
uniform vec4 uFire;     // the fire of the people: x how many ribs ahead of him it starts on this beat, y how warm the stone gets from it, z all of it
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
/* the crest of the wave wanders: no seam down the middle */
float eCrest(float z){ return 7.5*sin(z*0.050+1.0)+4.2*sin(z*0.127+2.2); }
vec3 eEye(vec3 p){ return vec3((uCam.xy-vec2(0.0,13.0))/eSq(p.z)+vec2(0.0,13.0),uCam.z); }
/* the light falls off gently: a chamber beside it is flooded, the one around her is only grazed */
float eFall(float r2){ return uHeartB.x/(r2+uHeartB.x); }
/* it burns behind the tracery of a rose: what leaves it are beams, and they turn like a watch. q from the heart to the place; far from it the edges soften */
float eBeam(vec3 q){ float a=atan(q.y,q.x)/L_TAU, w=length(q.xy)/(abs(q.z)+18.0); float n=textureLod(tNoise2,vec2(a*3.0+uHeartB.z,0.37+uHeartB.z*0.21),1.5).x*0.55+textureLod(tNoise2,vec2(a*8.0-uHeartB.z*1.7,0.71),1.0).x*0.45; float ro=0.5+0.5*cos((a+uHeartB.z*0.35)*L_TAU*12.0); float m=smoothstep(0.30,0.70,n*0.86+ro*0.20); return mix(1.0,0.16+1.30*m,smoothstep(0.02,0.14,w)); }
/* the heart passes a rib and wakes who stands there; as it moves on they keep a quarter of it */
float eWake(float z){ float a=uRide.y-(uRide.x-z)/ERIB; if(a<=-0.6) return 0.0; return smoothstep(-0.6,0.25,a)*(0.22+0.95*exp(-max(a-0.2,0.0)*0.95))*(1.0-smoothstep(0.6,3.2,(z-uRide.x)/ERIB)); }
float eLive(float z){ float u=(EZN-z)/ERIB, i=floor(u), f=u-i; return mix(eWake(EZN-i*ERIB),eWake(EZN-(i+1.0)*ERIB),smoothstep(0.0,1.0,f)); }
/* one rib on every beat: the fire starts at its foot and runs up to the crown, flame after flame, then they burn on. q 0 at the foot, 1 at the crown, me: everybody's own moment. x burns, y has just been lit. When he sings it flares far ahead */
vec2 eFire(float z, float q, float me){ float u=(EZN-z)/ERIB, f=fract(u+0.12)-0.12, a=(uRide.x-z)/ERIB, x=uFire.x-a+0.45*f-0.80*q-0.10*me; return vec2(smoothstep(0.0,0.10,x),x>0.0?exp(-x*3.4):0.0)*uFire.z; }
/* what has a glow of its own keeps a quarter */
float eLit(float z){ return uNave.x*(0.10+0.42*eLive(z))*mix(1.0,0.10,eIn(z)); }
/* inside of a rib, for light that wants to get through: negative where it passes */
float eOpen(vec2 q, vec4 w){ float x=abs(q.x), d=0.0; if(w.x>0.003) d+=w.x*(q.y<ESPR?x-18.9:length(vec2(x+18.45,q.y-ESPR))-38.2); if(w.y>0.003){ float sx=q.x>0.0?31.0:26.5; d+=w.y*(length(vec2(x/sx,(q.y-24.0)/(q.x>0.0?37.0:33.0)))-1.0)*28.0; } if(w.z>0.003) d+=w.z*(length(vec2(x/18.2,max(q.y-22.0,0.0)/54.0))-1.0)*17.0; if(w.w>0.003) d+=w.w*(length(q-vec2(0.0,28.0))-30.6); return d; }
/* does the heart see this place? Three ribs ahead of it can stand in the way; near a rib the edge is sharp, further back it softens. own: how far a rib must not shade itself */
float eShadow(vec3 p, float own){ float dz=p.z-uHeart.z; if(dz<2.0) return 1.0; float b=eBar(p.z), wv=eWoven(b); vec4 lw=eLead(b); float i0=floor((EZN-p.z)/ERIB+own)+1.0, sh=1.0; for(int k=0;k<3;k++){ float id=i0+float(k), zr=EZN-id*ERIB; float t=(p.z-zr)/dz; if(t>=0.96) break; float pen=0.6+uHeartC.w*(0.55+1.6*smoothstep(0.12,0.6,t))*t; float d=eOpen(mix(p.xy,uHeart.xy,t),lw+wv*eOne(id)); float o=smoothstep(pen,-pen,d); /* in the sea the rib is a thin bow: the light passes outside of it too, and the wall behind it has no seam */ o=max(o,lw.y*smoothstep(2.0,10.0,d)*0.92); sh*=o; } return mix(sh,1.0,eIn(p.z)); }
/* light that has come through water, a leaf, a pane: strongest when we look towards the heart */
float eThrough(vec3 p){ vec3 d=uHeart.xyz-p; float r2=dot(d,d); vec3 rd=normalize(p-eEye(p)); float c=max(dot(rd,d*inversesqrt(r2+1e-3)),0.0); return uHeart.w*eFall(r2)*(0.30+2.2*c*c*c*c*c*c)*mix(1.0,0.25,eIn(p.z)); }
/* the cathedral wakes round him: 1 where they have seen him, 0 in the dark further on. off: everybody has a moment of his own (m). When he sings it runs on */
float eAwake(vec3 p, float off){ float d=uRide.x-p.z+off; float a=smoothstep(uWk.x+uWk.y*0.5,uWk.x-uWk.y*0.5,d)*smoothstep(-uWk.z*1.5,-uWk.z,d); return max(a,min(l_pulse(p,90.0,9.0)*1.3,1.0)*smoothstep(330.0,60.0,d)); }
/* what he gives: near and warm, gone after two bays */
vec3 eHim(vec3 p, out vec3 l){ vec3 d=uHim.xyz-p; float r2=dot(d,d); l=d*inversesqrt(r2+1e-3); float I=uHim.w*1900.0/(r2+2900.0); /* the near ones are not dazzled, the far ones still get their share */ return vec3(1.0,0.60,0.255)*I/(1.0+0.28*I); }
/* at the end of what is drawn there is nothing but dark */
float eDeep(float z){ return smoothstep(EREACH*0.96,EREACH*0.66,uCam.z-z); }
/* which beat bay, and the window in it: soft lancet on the wall, for reflections and bounce */
float eWin(float z, float y, float s){ float zc=abs(fract((EZN-z)/ERIB)-0.5); return smoothstep(0.30+s,0.30-s,zc)*smoothstep(14.0-24.0*s,20.0+24.0*s,y)*smoothstep(66.0+30.0*s,54.0-30.0*s,y+zc*44.0); }
`;
/** what polished stone sees, and how it is lit (needs the BRDF: G-buffer fragments only) */
export const EYE_LIT = /* glsl */ `
vec3 eE1=vec3(0.0), eD1=vec3(0.0); vec4 eE2=vec4(0.0); /* light of the people (strength and where from), light of the thread (where from, strength) */
/* what shines through or from within answers to who is near: 1 beside one of them, almost nothing where nobody is */
float eNear(){ return 0.07+clamp(l_max3(eE1)*0.62+eE2.w*0.55,0.0,1.5); }
float eRake=1.0; /* how open this surface is to the light at the far end: walls and vaults stand behind the ribs */
vec3 eAmbR=vec3(0.0); /* what a wet floor sees of the walls */
float eHimK=0.30; /* how much stone, water and leaf take of his light; people take it themselves */
float eGlow=0.06; /* how close the people with their flames stand to this stone */
float eSh0=1.0; /* the shadow of the ribs, once per pixel */ float eSelf=0.0; /* ribs: 0.10, so that they do not shade themselves */
vec3 eEnv(vec3 p, vec3 r, float rough, float I){ vec3 d=normalize(uHeart.xyz-p); float s=max(dot(r,d),0.0), e=mix(700.0,9.0,sqrt(clamp(rough,0.0,1.0))); vec3 c=uHeartC.rgb*I*(pow(s,e)*mix(7.0,0.9,sqrt(rough))+pow(s,6.0)*0.14); vec3 sg=eSong(eBar(p.z+r.z*60.0),floor((EZN-p.z)/ERIB)); c+=sg*I*(0.10*pow(s,2.0)+0.018)+eAmbR*I;
  for(int i=0;i<3;i++){ vec3 q=uPaneP[i].xyz; float a=uPaneP[i].w; if(a<=0.001) continue; float tp=(q.z-p.z)/(r.z<0.0?min(r.z,-1e-3):max(r.z,1e-3)); if(tp<=0.0) continue; vec2 dd=abs((p+r*tp).xy-q.xy)-vec2(9.0,20.0); float k=length(max(dd,0.0)); c+=GOLD*a*0.30*exp(-k*k/(24.0+rough*900.0)); }
  return c; }
/* radiance of a surface: the heart, what the air of the chamber gives back of it, and next to nothing else. alb: base colour, metal 0/1, ao: baked openness. amb = indirect share for the engine's occlusion */
vec3 eShade(vec3 p, vec3 n, vec3 v, vec3 alb, float rough, float metal, float ao, out float amb){
  float b=eBar(p.z), nv=max(dot(n,v),1e-3); vec3 f0=mix(vec3(0.045),alb,metal), dif=alb*(1.0-metal); vec3 sg=eSong(b,floor((EZN-p.z)/ERIB));
  vec3 d=uHeart.xyz-p; float r2=dot(d,d); vec3 l=d*inversesqrt(r2+1e-3); float I=uHeart.w*eFall(r2)*uNave.x*mix(1.0,0.45,eIn(p.z)); eSh0=eShadow(p,eSelf); float sh=eSh0*eBeam(-d); float nl=dot(n,l);
  vec3 key=l_brdf(n,v,l,alb,max(rough,0.15),metal)*uHeartC.rgb*I*7.5*sh*mix(0.45,1.0,ao); key/=1.0+l_max3(key)*0.10;
  /* the air: it takes on the colour of the song and lays it on whatever is turned towards the light */
  vec3 air=dif*mix(sg*1.6,uHeartC.rgb,0.22)*I*(0.16+0.84*max(nl*0.5+0.5,0.0))*(0.22+0.78*sh)*0.55*ao; vec3 env=l_envBRDF(f0,rough,nv)*eEnv(p,reflect(-v,n),rough,I)*ao*(0.25+0.75*sh); vec3 c=key+air+env;
  { float back=pow(max(dot(-v,l),0.0),6.0), rimE=pow(1.0-nv,3.5); c+=(dif*1.6+vec3(0.030)*smoothstep(0.25,0.7,rough))*uHeartC.rgb*I*rimE*back*4.2*sh; }
  /* the people keep a little light of their own, the thread too */
  { float dl2=length(eD1); vec3 q=eD1/max(dl2,1e-3); float wrap=mix(0.42,max(dot(n,q)*0.90+0.10,0.0),dl2); vec3 t=eE2.xyz; vec3 k=dif*eE1*wrap*0.30+vec3(1.0,0.60,0.24)*eE2.w*0.13*(dif*max(dot(n,t)*0.86+0.14,0.0)+f0*0.3*pow(max(dot(n,normalize(t+v)),0.0),24.0)); c+=k*ao*uNave.x; if(eGlow>0.001){ float fi=eFire(p.z,clamp(p.y/72.0,0.0,1.0),0.5).x; c+=vec3(1.0,0.50,0.185)*fi*eGlow*uFire.y*ao*(dif*(0.55+0.45*n.z)+f0*0.10*(1.0-rough)); } }
  for(int i=0;i<3;i++){ float a=uPaneP[i].w; if(a<=0.001) continue; vec3 q=uPaneP[i].xyz-p; float q2=dot(q,q); vec3 m=q/sqrt(q2+1e-3); float back=smoothstep(-2.0,10.0,p.z-uPaneP[i].z); c+=l_brdf(n,v,m,alb,max(rough,0.22),metal)*GOLD*a*back*ao*330.0/(q2+420.0)*uNave.x; }
  /* the rider's own small light, sheen included */
  vec3 rg=l_riderGlow(p,n); c+=rg*(dif+f0*0.35)/L_PI*0.6; if(eHimK>0.0){ vec3 hl, hc=eHim(p,hl); c+=hc*eAwake(p,0.0)*eHimK*ao*(dif*max(dot(n,hl),0.0)+f0*0.30*pow(max(dot(n,normalize(hl+v)),0.0),mix(60.0,8.0,rough))*(1.2-rough)*6.0); } c+=(dif*0.6+f0*0.5)*sg*l_pulse(p,90.0,2.2)*1.4;
  amb=clamp(l_luma(air+env)/max(l_luma(c),1e-4),0.0,1.0); return max(c,0.0)*eDeep(p.z); }
/* the light ahead is as wide as the nave: it reaches round every shoulder; the lit floor gives some of it back; and it burns along the edge of whatever stands before it. x of k: wide, y: bounce, z: edge. ind: the indirect share */
vec3 eWide(vec3 p, vec3 n, vec3 v, vec3 dif, float ao, vec3 k, out float ind){ vec3 d=uHeart.xyz-p; float r2=dot(d,d), I=uHeart.w*eFall(r2)*uNave.x*mix(1.0,0.45,eIn(p.z))*eDeep(p.z); vec3 h=d*inversesqrt(r2+1e-3), sg=eSong(eBar(p.z),floor((EZN-p.z)/ERIB)); float sh=mix(0.30,1.0,eSh0); float w=clamp((dot(n,h)+0.50)/1.50,0.0,1.0); vec3 q=normalize(vec3(0.0,3.0,p.z-26.0)-p); float b=max(dot(n,q)*0.72+0.28,0.0), nv=max(dot(n,v),0.0);
  vec3 f=dif*I*ao*(uHeartC.rgb*b*0.42+sg*b*0.26)*k.y; ind=l_luma(f)*0.6; return f+dif*I*ao*uHeartC.rgb*w*w*sh*2.6*k.x+uHeartC.rgb*I*sh*pow(1.0-nv,2.6)*smoothstep(-0.25,0.65,dot(-v,h))*(0.10+0.55*l_luma(dif))*(0.4+0.6*ao)*1.7*k.z; }
`;

/** the skeleton everything hangs on: one cross-section per song, blended by weights w = (nave, sea, garden, dunes) */
export const ARCH_GLSL = /* glsl */ `
const float S0=0.474; const float AX=18.4545, AR=40.4545;
float aHead(float x){ x=clamp(x,0.0,1.0)*22.0+AX; return sqrt(max(AR*AR-x*x,0.0))/36.0; } /* pointed head: 1 at the crown, 0 at the springing */
vec2 cNave(float s){ if(s<S0) return vec2(EW,ESPR*s/S0); float a=(s-S0)/(1.0-S0)*1.09783; return vec2(-AX+AR*cos(a),ESPR+AR*sin(a)); }
vec2 cBez(vec2 a, vec2 b, vec2 c, vec2 d, float t){ float u=1.0-t; return u*u*u*a+3.0*u*u*t*b+3.0*u*t*t*c+t*t*t*d; }
/* sd: which side. A cathedral is even, a sea, a wood and a canyon are not */
vec2 cSea(float s, float sd){ return sd>0.0?cBez(vec2(15.0,-7.0),vec2(53.0,9.0),vec2(47.0,101.0),vec2(-14.0,63.0),s):cBez(vec2(15.0,-7.0),vec2(46.0,6.0),vec2(33.0,86.0),vec2(7.0,54.0),s); }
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
