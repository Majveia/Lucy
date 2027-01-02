import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { BAY, HW, ZW, ZX0, ZX1, ZC, ZE, AX, CLR, AWN, ROSE, LAN, STAR_A, TILES, LAYERS } from './gen/plan';
import { ROSER } from './gen/modules';
import { FLOOR_X, FLOOR_Z0, FLOOR_LZ } from './gen/build';
import { loadBytes } from '../../core/bytes';

export const g1 = (x: number) => { const s = x.toFixed(5); return s; };

/**
 * One light model for stone, floor, glass, air, cloth, dust and rider, and one light in it: a star behind the rose.
 * Its rays carry the picture of the window through the whole building (n_star): at vespers as one slanting shaft, in the club as the whole
 * rose, twenty-four metres wide, that wanders over floor, piers and dancers, its rings turning with the rings of the window. Whoever stands in it
 * throws a shadow (n_cast, see cast.ts). Everything else is what that light leaves behind, path traced:
 * 0 the other windows (faint, cold), 1 candles, 2 columns, 3 the bounces of the shaft, 4 the great rose as glowing glass.
 */
export const NAVE_LIB = /* glsl */ `
#ifndef NAVE_LIB
#define NAVE_LIB
const float N_BAY=${g1(BAY)}, N_ZW=${g1(ZW)}, N_ZX0=${g1(ZX0)}, N_ZX1=${g1(ZX1)}, N_ZC=${g1(ZC)}, N_ZE=${g1(ZE)}, N_ZG=${g1(ROSE.z)}, N_RY=${g1(ROSE.y)}, N_RR=${g1(ROSE.r)}, N_XG=${g1(HW + CLR.glass)}, N_XA=${g1(AX + AWN.glass)};
uniform highp sampler2DArray tGlass; uniform sampler2D tRose; uniform vec4 uRoseRot;
uniform vec3 uGlow, uRoseGlow, uColC;
uniform vec4 uStar; /* where the star stands, w = how far the iris of the window is open at night */
uniform vec4 uKey; /* colour and strength of its light, w = 1 once it has left its place at vespers */
uniform highp sampler2D tCast; uniform float uCast;
uniform vec4 uPool; /* where the pupil of the rose lies on the floor of the club, w = how bright the picture is */
uniform vec4 uKa; /* day, candle front z, column front z, column level */
uniform vec4 uKb; /* ribs, star over the club, vault of glass, club */
uniform vec4 uClock; /* beat phase, bar phase, kick, beats */
uniform float uRun; /* 1 while the edge is running, 0 once the wheel has come to rest */
uniform vec4 uWave; /* the star that has woken the hall so far; w: 0 asleep, 1 the edge of life is running, 2 all awake */
vec2 n_rot2(vec2 q,float a){ float c=cos(a),s=sin(a); return vec2(c*q.x-s*q.y,s*q.x+c*q.y); }
vec2 n_spin(vec2 q){ float r=length(q)*N_RR; float a=r<${g1(ROSER[0])}?0.0:(r<${g1(ROSER[1])}?uRoseRot.x:(r<${g1(ROSER[2])}?uRoseRot.y:(r<${g1(ROSER[3])}?uRoseRot.z:uRoseRot.w))); return n_rot2(q,-a); }
vec3 n_rose(vec2 q,float lod){ q=n_spin(q); vec3 c=textureLod(tRose,vec2(q.x,-q.y)*0.5+0.5,lod).rgb; c*=c; return mix(c,l_luma(c)*vec3(1.72,1.0,0.44),0.55*smoothstep(3.6,7.0,lod)); }
vec3 n_tile(vec3 t,float lod){ vec3 c=textureLod(tGlass,vec3(t.x,1.0-t.y,t.z),lod).rgb; return c*c; }
/* which window is at (y,z) of a long wall: tile uv and layer. kind 0 clerestory, 1 aisle */
bool n_win(float y,float z,float s,float kind,out vec3 t){ float f,k; t=vec3(0.0); if(z>N_ZX0&&z<N_ZW){ f=(N_ZW-z)/N_BAY; k=floor(f); } else if(z<N_ZX1&&z>N_ZC){ f=(N_ZX1-z)/N_BAY; k=floor(f)+13.0; } else return false;
  float a=kind<0.5?${g1(CLR.a)}:${g1(AWN.a)}, y0=kind<0.5?${g1(CLR.sill)}:${g1(AWN.sill)}, h=kind<0.5?${g1(CLR.spring + CLR.rise - CLR.sill)}:${g1(AWN.spring + AWN.rise - AWN.sill)}; float ks=kind<0.5?k:k+3.0, sd=kind<0.5?s:-s;
  t=vec3(0.5-s*(fract(f)-0.5)*N_BAY/(2.0*a),(y-y0)/h,mod(ks*5.0+(sd>0.0?0.0:7.0),${g1(TILES)})); return true; }
/* the five lancets below a rose: x across, y up, in the plane of the end wall */
bool n_lan(vec2 q,out vec3 t){ float i=floor(q.x/${g1(LAN.step)}+0.5); float u=(q.x-i*${g1(LAN.step)})/${g1(LAN.a)}; float v=(q.y-${g1(LAN.sill)})/${g1(LAN.spring + LAN.rise - LAN.sill)}; float j=i+2.0; t=vec3((u*0.5+0.5)*0.5+(mod(j,2.0)>0.5?0.5:0.0),v,${g1(TILES)}+floor(j*0.5+0.01)); return abs(i)<2.5&&abs(u)<1.0&&v>0.0&&v<1.0; }
/* the picture in the east wall at q (metres in its plane), blurred by b: the rose with its turning rings, the five lancets at its feet */
vec3 n_east(vec2 q,float b){ vec2 r=(q-vec2(0.0,N_RY))/N_RR; float l=dot(r,r); if(l<1.0) return n_rose(r,log2(max(1.0,b/0.0117)))*smoothstep(1.0,0.965,l); vec3 t; if(q.y<26.0&&n_lan(q,t)) return n_tile(t,log2(max(1.0,b/0.013))); return vec3(0.0); }
/* the stone of the window as the masons set it (roseTracery in gen/modules.ts): five rings, twenty-four blades of the iris, twelve spokes, twelve petals, twenty-four roundels, forty-eight pearls.
   All of it stands in the light, so all of it lies on the floor as a dark line. m = metres from the pupil, rings already turned back, w = half the soft edge. 1 = glass, 0 = stone */
float n_bars(vec2 m,float w){ float r=length(m), d=min(min(abs(r-1.5),abs(r-4.3)),min(abs(r-8.3),abs(r-11.97)))-0.17; d=min(d,abs(r-10.35)-0.12); if(r<4.3){ d=min(d,abs(r-0.55)-0.065); if(r>1.5){ float t=(r-1.5)/2.8; d=min(d,abs(fract((atan(m.y,m.x)-0.42*sin(t*1.5708))*3.8197186+0.5)-0.5)*0.2617994*r*0.86-0.065); } } else { float a=atan(m.y,m.x);
  if(r<8.3){ float g=a*1.9098593; d=min(d,abs(fract(g+0.5)-0.5)*0.5235988*r-0.11); float f=(fract(g)-0.5)*0.5235988, u=(r*cos(f)-6.3)/1.88, v=abs(r*sin(f)); d=min(d,(abs(u)<1.0?abs(v-1.18*pow(1.0-u*u,0.675)*(1.0+0.22*u))*0.80:length(vec2((abs(u)-1.0)*1.88,v)))-0.10); }
  else if(r<10.35){ float f=(fract(a*3.8197186)-0.5)*0.2617994; d=min(d,abs(length(vec2(r*cos(f)-9.325,r*sin(f)))-0.86)-0.065); } else { float f=(fract(a*7.6394373)-0.5)*0.1308997; d=min(d,abs(length(vec2(r*cos(f)-11.175,r*sin(f)))-0.62)-0.065); } }
  return smoothstep(-w,w,d); }
/* the beat as a ring of light: it starts at the pupil and is out at the rim before the next one. The bands of the music sit on it from the middle outwards */
float n_ring(float l){ float b=fract(uClock.x), x=(l-0.10-b*1.15)*6.4, m=l*3.0; float au=mix(mix(uSpectrum.x,uSpectrum.y,clamp(m,0.0,1.0)),mix(uSpectrum.z,uSpectrum.w,clamp(m-2.0,0.0,1.0)),clamp(m-1.0,0.0,1.0)); return 0.74+0.46*au+1.15*exp(-x*x)*(1.0-0.55*b)*smoothstep(1.0,0.86,b); }
/* the law of the night: this window is the only light there is. The sun in the middle is held back so that petals and stars can speak; one side of it burns, and that side goes round like the
   hand of a clock (uPool.y, clockwise from the top); and an iris. r = place in the window, -1..1 */
float n_gate(vec2 r){ float l=length(r), h=0.5+0.5*cos(atan(r.x,r.y)-uPool.y); return mix(0.62,0.82+0.55*h*h,smoothstep(0.24,0.42,l))*smoothstep(uStar.w,uStar.w-0.10,l)*mix(smoothstep(1.0,0.915,l),1.0,uRun)*n_ring(l); }
/* in the air the light stands in separate beams, strong to one side: that is what gives it a direction */
float n_beam(vec2 r){ float l=length(r), a=atan(r.x,r.y)+uRoseRot.y*0.5; float s=0.46+0.30*cos(a*5.0+0.9)+0.26*cos(a*3.0-1.1)+0.16*cos(a*8.0+2.2); return mix(0.9,mix(0.04,1.75,smoothstep(0.16,0.86,s))*mix(0.55,1.45,smoothstep(0.5,-0.7,r.x)),smoothstep(0.10,0.42,l)); }
/* the beat leaves the rose and runs down the nave */
float n_pulse(float z){ return mix(1.0,0.60+0.95*exp(-fract(uClock.x-(z-N_ZG)*0.0012)*3.6),uKb.w); }
/* in the evening most of the window is blind with the dust of centuries. Clear are only its sun, five petals and a few of the small roundels: what they let through lies on the floor as islands.
   m = metres from the pupil, rings turned back; the result: metres inside a clear pane */
float n_clean(vec2 m){ float r=length(m); if(r<4.3) return 4.12-r; float a=atan(m.y,m.x); if(r<8.3){ float g=a*1.9098593, i=mod(floor(g)+12.0,12.0), f=(fract(g)-0.5)*0.5235988; vec2 q=vec2((r*cos(f)-6.3)/1.84,r*sin(f)/1.20); return (i==1.0||i==3.0||i==6.0||i==8.0||i==11.0)?(1.0-length(q))*1.2:-9.0; }
  if(r<10.35){ float g=a*3.8197186, i=mod(floor(g)+24.0,24.0), f=(fract(g)-0.5)*0.2617994; return fract(i*0.381966+0.13)>0.64?0.83-length(vec2(r*cos(f)-9.325,r*sin(f))):-9.0; } return -9.0; }
/* light of the star where it arrives: the whole east window, glass, lead and stone, thrown down the nave. Sharp where it leaves the window, softer with every metre (the star is a small disc).
   soft: extra blur in metres at the window. fine: 0 for the air, which cannot hold a line */
vec3 n_star_(vec3 p,float soft,float fine){ float dz=p.z-N_ZG, D=N_ZG-uStar.z; if(dz<0.0||uKey.x<0.001) return vec3(0.0); float k=D/(D+dz); vec2 q=uStar.xy+(p.xy-uStar.xy)*k; if(q.y>50.7||q.y<7.4||abs(q.x)>12.1) return vec3(0.0); float bl=dz*mix(0.00036,0.00042,uKey.w)*k+soft; bool up=q.y>26.0; vec2 m=q-vec2(0.0,N_RY);
  vec3 c; if(up){ vec2 r=m/N_RR; if(dot(r,r)>1.0) return vec3(0.0); c=n_rose(r,log2(max(1.0,bl/0.0117))); float e=smoothstep(0.30,1.0,bl); if(fine>0.5) c*=e<0.999?mix(n_bars(n_spin(r)*N_RR,bl*0.9+0.014),0.76,e):0.76; else c*=mix(0.46,0.80,uKey.w)*smoothstep(1.0,0.965,dot(r,r)); if(uKey.w<0.5) c*=mix(0.035,1.15,smoothstep(-0.05,0.08+bl,n_clean(n_spin(r)*N_RR))); } else c=n_east(q,bl); if(uKey.w<0.5) c=mix(vec3(l_luma(c)),c,0.86);
  if(uKey.w>0.002){ vec3 j=c*(0.42+1.05*l_max3(c)); /* jewels: the deep panes deeper, the bright ones brighter */ j*=0.55+0.26/sqrt(l_luma(j)+0.03); /* ruby and cobalt arrive beside the gold */ { /* one palette: the pinks go to ruby, the violets to cobalt, gold stays gold */ float pk=smoothstep(0.02,0.30,min(j.r,j.b)-j.g), rb=smoothstep(-0.15,0.25,j.r-j.b); j*=mix(vec3(1.0),mix(vec3(0.36,0.95,1.12),vec3(1.10,0.66,0.24),rb),pk*0.86); } j/=1.0+0.34*l_max3(j); j=mix(vec3(l_luma(j)),j,0.92)*1.18*(up?n_gate(m/N_RR):0.85*smoothstep(0.9,1.15,uStar.w)*n_ring(0.9)); c=mix(c,j,uKey.w); if(up&&fine<0.5) c*=n_beam(m/N_RR); } return c*uKey.rgb*k*n_pulse(p.z); }
vec3 n_star(vec3 p,float soft){ return n_star_(p,soft,1.0); }
/* how far a place on the floor lies from the pupil of the wheel, 1 = its rim */
float n_rimr(vec3 p){ float D=N_ZG-uStar.z; return length((uStar.xy+(p.xy-uStar.xy)*D/(D+max(p.z-N_ZG,0.0))-vec2(0.0,N_RY))/N_RR); }
/* who stands between the window and this place: a soft edge that widens with the distance of the body */
float n_castb(vec3 p,float bias){ if(uCast<0.5) return 1.0; float dz=p.z-N_ZG, D=N_ZG-uStar.z; vec2 q=uStar.xy+(p.xy-uStar.xy)*D/(D+dz); vec2 e=1.0/vec2(25.2,44.4), uv=(q-vec2(0.0,29.0))*e+0.5; if(min(uv.x,uv.y)<0.01||max(uv.x,uv.y)>0.99) return 1.0; float lim=dz-bias, near_=900.0; float an=l_hash12(p.xz*37.0+p.y*11.0)*6.2832; vec2 u=vec2(cos(an),sin(an)), v=vec2(-u.y,u.x);
  float a0=textureLod(tCast,uv,0.0).r, a1=textureLod(tCast,uv+u*0.13*e,0.0).r, a2=textureLod(tCast,uv-u*0.13*e,0.0).r, a3=textureLod(tCast,uv+v*0.13*e,0.0).r, a4=textureLod(tCast,uv-v*0.13*e,0.0).r; near_=min(min(min(a0,a1),min(a2,a3)),a4); if(near_>lim) return 1.0; float w=clamp((dz-near_)*0.0075,0.018,0.20); vec2 d1=(u*0.75+v*0.35)*w, d2=(v*0.80-u*0.30)*w; float s=step(lim,a0)+step(lim,textureLod(tCast,uv+d1*e,0.0).r)+step(lim,textureLod(tCast,uv-d1*e,0.0).r)+step(lim,textureLod(tCast,uv+d2*e,0.0).r)+step(lim,textureLod(tCast,uv-d2*e,0.0).r); return s*0.2; }
float n_cast(vec3 p){ return n_castb(p,0.45); }
/* through the arcade into the aisle: the light has to pass between two piers and under their arch, so every pier cuts a dark slab out of it */
float n_arcade(vec3 p){ float s=p.x<0.0?-1.0:1.0, ax=abs(p.x); if(ax<13.0) return 1.0; float t=(ax-13.0)/max(ax-uStar.x*s,1.0); vec3 c=mix(p,uStar.xyz,t); if(c.z<N_ZX1+2.4) return 0.0; float w=0.12+t*0.9; if(c.z<N_ZX0+2.4) return smoothstep(-w,w,N_ZX0-2.4-c.z); float f=abs(fract((N_ZW-c.z)/N_BAY)-0.5)*N_BAY; return smoothstep(w,-w,f-3.75)*smoothstep(0.7,-0.7,c.y-15.2-sqrt(max(0.0,70.0-(f+4.5)*(f+4.5)))); }
/* the same question asked by the air: one look, and the grain of the march does the rest */
float n_cast1(vec3 p){ if(uCast<0.5) return 1.0; float dz=p.z-N_ZG, D=N_ZG-uStar.z; vec2 uv=(uStar.xy+(p.xy-uStar.xy)*D/(D+dz)-vec2(0.0,29.0))/vec2(25.2,44.4)+0.5; if(min(uv.x,uv.y)<0.01||max(uv.x,uv.y)>0.99) return 1.0; return step(dz-0.3,textureLod(tCast,uv,0.0).r); }
/* the picture on the floor is itself a light: it shines back up onto everything that stands around it, and wanders with it */
vec3 n_glow(vec3 p,vec3 N){ if(uPool.w<0.01) return vec3(0.0); vec3 d=vec3(uPool.x+clamp(p.x-uPool.x,-9.0,9.0),0.0,uPool.z+clamp(p.z-uPool.z,-24.0,26.0))-p; float l2=dot(d,d)+0.5; vec3 u=d/sqrt(l2); float a=(max(-u.y,0.0)+0.10)*(max(dot(N,u),0.0)*0.85+0.15)/(1.0+l2*0.0042)*(0.10+0.90*exp(-p.y*0.105))*mix(1.0,0.30,smoothstep(13.5,17.0,abs(p.x))); /* and it has the colour of the glass that lies nearest: ruby by the petals, cobalt along the rim, gold by the sun */ vec3 f=p+d; float D=N_ZG-uStar.z; vec2 r=(uStar.xy+(f.xy-uStar.xy)*D/(D+f.z-N_ZG)-vec2(0.0,N_RY))/N_RR; float l=length(r); r=n_spin(r*min(1.0,0.90/max(l,1e-3))); vec3 c=textureLod(tRose,vec2(r.x,-r.y)*0.5+0.5,7.0).rgb; c*=c; c=mix(vec3(l_luma(c)),c,1.25); c=max(c,0.0)/(l_max3(c)+0.02); /* close to the floor; further up the colours have mixed to what stone gives back */ float far_=length((p.xz-uPool.xz)*vec2(1.0,0.5))*0.05; vec3 g=mix(vec3(1.0,0.60,0.32),vec3(0.30,0.27,0.56),smoothstep(0.45,1.5,far_)); return mix(g,c*mix(1.25,0.85,smoothstep(0.25,0.9,l)),0.80*exp(-p.y*0.20))*a*uPool.w*n_pulse(p.z); }
/* a wall that the light only grazes still shows it: stone is rough, and this is a painting */
float n_rake(float nl){ return nl*1.15/(nl+0.15); }
/* the same light without the iris and out of focus: what the haze and the far wall of the window spread over the stone */
vec3 n_wash(vec3 p){ float dz=p.z-N_ZG, D=N_ZG-uStar.z; if(dz<0.0||uKey.x<0.001) return vec3(0.0); float k=D/(D+dz); vec2 r=(uStar.xy+(p.xy-uStar.xy)*k-vec2(0.0,N_RY))/N_RR; float l=length(r); vec3 c=n_rose(r*0.92,6.2); return c*uKey.rgb*k*n_pulse(p.z)*smoothstep(1.12,0.80,l); }
/* ---- club ---- */
float n_cand(float z){ return 0.0; }
/* pipes of light in the grooves of the piers: they only pass on what the rose sends. Three figures, eight bars each: a run, a run that the piers share, one long breath */
float n_col(float z){ float x=clamp((z-N_ZE)/224.0,0.0,1.0); float on=1.0-smoothstep(-10.0,2.0,z-uKa.z); if(on*uKa.w<0.002) return 0.0; float t=(z-N_ZG)*0.0016, run=exp(-fract(uClock.x-t)*4.0); float m=mod(floor(uClock.w/32.0),3.0); float alt=0.5+0.5*cos(3.14159*((N_ZW-z)/N_BAY+floor(uClock.w-t+1e-3))); float br=0.5+0.5*cos(6.2832*(uClock.w*0.125-x)); float a=m<0.5?run:(m<1.5?run*mix(0.12,1.25,alt):max(run*0.45,br*br*0.8)); return on*uKa.w*(0.05+0.95*a)*(1.0-0.45*x); }
float n_rib(float y,float z){ float x=clamp((z-N_ZE)/224.0,0.0,1.0), h=clamp((y-41.0)/20.0,0.0,1.0); float w=h-fract(uClock.x-(z-N_ZG)*0.0016)*1.5+0.1; return uKb.x*(0.08+0.16*uClock.z*(1.0-h)+1.0*exp(-w*w*26.0))*(1.0-0.5*x); }
/* metal has to see something: rows of flames near the ground, dark piers between them. Mean about 1 */
float n_studio(vec3 R,float ro,float ph){ float az=atan(R.x,R.z); float st=0.5+0.5*cos(az*13.0+2.0*sin(az*3.0+ph)); st=0.30+1.9*st*st*st; return mix(st*(0.45+1.7*exp(-R.y*R.y*7.0)),1.0,smoothstep(0.22,0.70,ro)*0.85+0.10); }
/* gold stays gold even in the cold light of the clerestory */
vec3 n_gild(vec3 E,float me){ return mix(E,l_luma(E)*vec3(1.42,0.96,0.52),0.72*me); }
/* what a polished surface sees: the windows themselves, at their true place */
vec3 n_refl(vec3 p,vec3 R,float rough){ float al=max(rough*rough,0.004), s=R.x>=0.0?1.0:-1.0, ax=abs(p.x); float tz=R.z<-1e-3?(N_ZG-p.z)/R.z:1e6; bool in_=ax<13.3; float tx=abs(R.x)>1e-3?((in_?N_XG:N_XA)*s-p.x)/R.x:1e6; vec3 c=vec3(0.0),t; if(!in_&&p.x*s<0.0) return c;
  if(tz<tx){ vec2 q=(p+R*tz).xy; float b=tz*al*1.3; vec2 r=(q-vec2(0.0,N_RY))/N_RR; float w=1.0+b/N_RR; if(dot(r,r)<w*w&&in_) c=n_rose(r,log2(max(1.0,b/0.0117)))*uRoseGlow; return c; }
  vec3 q=p+R*tx; float kind=in_?0.0:1.0; if(in_&&q.y<21.0){ tx=(N_XA*s-p.x)/R.x; q=p+R*tx; kind=1.0; } if(q.y>54.0||q.y<4.0||(kind<0.5&&q.y<33.0)) return c; if(!n_win(q.y,q.z,s,kind,t)) return c; float b=tx*al*1.3; vec2 e=vec2(b/(kind<0.5?7.4:5.1),b/(kind<0.5?16.4:11.4))+0.004; float m=smoothstep(-e.x,e.x,t.x)*smoothstep(-e.x,e.x,1.0-t.x)*smoothstep(-e.y,e.y,t.y)*smoothstep(-e.y,e.y,1.0-t.y); if(m<0.003) return c; return n_tile(vec3(clamp(t.xy,0.0,1.0),t.z),log2(max(1.0,b/0.0145)))*uGlow*m; }
/* the windows on the other side of the nave lay their colours on the wall, far out of focus: every bay has its own */
vec3 n_side(vec3 p,vec3 N){ float s=p.x>0.0?1.0:-1.0, f=max(-N.x*s,0.0)+0.25*abs(N.z); if(abs(p.x)>15.5||p.y<1.5||p.y>40.0||f<0.03) return vec3(0.0); vec3 t; if(!n_win(clamp(p.y*0.62+28.5,34.0,49.5),p.z-2.5*s,-s,0.0,t)) return vec3(0.0); float m=smoothstep(-0.25,0.42,t.x)*smoothstep(1.25,0.58,t.x); vec3 c=n_tile(vec3(clamp(t.xy,0.06,0.94),t.z),5.6); return c*uGlow*(m*f*smoothstep(1.5,9.0,p.y)*smoothstep(40.0,27.0,p.y)); }
/* ---- ash and life ----
   Centuries of dust lie on everything. Only where the light of the glass falls a thing is what it was: warm stone, a red sleeve, skin. When the hall wakes, the star comes down behind the rose, its picture runs
   from the altar to the door, and the rim of the picture is the edge of life. All distances in metres, measured across the light; > 0 = alive */
float n_cone(vec3 p){ float dz=p.z-N_ZG; if(dz<0.0||uKa.x<0.02) return -9.0; float D=N_ZG-uStar.z; vec2 q=uStar.xy+(p.xy-uStar.xy)*D/(D+dz); if(q.y>26.0) return n_clean(n_spin((q-vec2(0.0,N_RY))/N_RR)*N_RR); vec2 l=abs(q-vec2(0.0,${g1((LAN.sill + LAN.spring + LAN.rise) / 2)}))-vec2(${g1(LAN.step * 2 + LAN.a)},${g1((LAN.spring + LAN.rise - LAN.sill) / 2)}); return -max(l.x,l.y); }
float n_wave(vec3 p){ if(uWave.w<0.5) return -99.0; if(uWave.w>1.5) return 99.0; float D=N_ZG-uWave.z; p.y=min(p.y,3.0)*0.35+max(p.y-3.0,0.0)*0.22; vec2 q=uWave.xy+(p.xy-uWave.xy)*D/(D+max(p.z-N_ZG,0.0)); float x=abs(q.x), a=min(x,11.8), b=x-a; return N_RY+sqrt(N_RR*N_RR-a*a)-q.y-min(b,1.0)*5.4-max(b-1.0,0.0); }
/* how much life there is in p. sh: does the light of the evening get here at all, px: width of a pixel, e: metres to the border */
float n_life(vec3 p,float sh,float px,out float e){ if(uWave.w>1.5){ e=99.0; return 1.0; } vec4 n=l_n3(p*0.83+0.21); float j=(n.g-0.5)*0.16+(n.b-0.5)*0.08+(n.a-0.5)*0.05, w=0.010+px*1.2;
#ifdef HERO
  { vec4 n_=l_n3(p*2.7+0.4); j=j*0.16+(n_.g-0.5)*0.060+(n_.b-0.5)*0.038; w=0.004; }
#endif
  float c=n_cone(p)+j, v=n_wave(p)+j; e=max(c,v);
  float l=max(smoothstep(-w,w,c)*smoothstep(0.30,0.55,sh+j*0.5)*smoothstep(0.02,0.4,uKa.x),smoothstep(-w,w,v)); /* the rider carries a breath of it with him, and his song lets it flash up where it passes */ float r=length((p-uPlayer-vec3(0.0,0.3,0.0))*vec3(1.0,0.75,1.0)); l=max(l,0.90*smoothstep(2.5+j*3.0,0.9+j*3.0,r)); return max(l,min(0.9,l_pulse(p,34.0,1.5))); }
/* where the edge passes, ash burns off: a hot line, and embers in the cracks for a moment behind it */
vec3 n_burn(vec3 p,float e){ if(uWave.w<0.5||uWave.w>1.5||e<-0.5||e>6.0) return vec3(0.0); vec4 m=l_n3(p*2.9+0.5);
#ifdef HERO
  float ln=exp(-e*e*22000.0);
  #define BURN_L 14.0
  m=l_n3(p*5.3+0.5);
#else
  float ln=exp(-e*e*900.0);
  #define BURN_L 1.1
#endif
  float em=smoothstep(0.58,0.80,m.g)*smoothstep(0.45,0.7,m.b)*exp(-abs(e-0.06)*mix(9.0,BURN_L,step(0.0,e))); return vec3(1.0,0.42,0.10)*(ln*2.6*(0.35+1.3*m.b)+em*1.5)+vec3(1.0,0.72,0.36)*ln*ln*3.0; }
/* dust has no hue to speak of, and no colour gets through it */
vec3 n_ash(float v){ return v*vec3(0.985,0.985,1.01); }
vec3 n_grey(vec3 c){ return l_luma(c)*vec3(0.965,0.985,1.05); }
/* the eye gets used to the dark: how much more of the light one sees on it, and what is left of it while the edge is running */
float n_pale(){ return mix(2.6,9.0,uKb.y>0.01&&uWave.w<1.5?1.0:0.0); }
float n_dusk(){ return max(uKa.x,uWave.w>0.5&&uWave.w<1.5?0.55*min(uKb.y,1.0):0.0); }
#endif
`;

/** baked light. Needs NAVE_LIB */
export const LM_LIB = /* glsl */ `
uniform highp sampler2DArray tLm, tLd; uniform float uLmK[5]; uniform vec2 uLmSize;
vec3 n_dec(vec3 c){ return c*c*c; }
/* irradiance E, luminance weighted direction D, vis = how much of the star is seen from here (baked for its place at vespers and for both ends of its swing) */
void n_lm(vec2 px,vec3 w,out vec3 E,out vec3 D,out float vis){ vec2 uv=px/uLmSize; E=vec3(0.0); D=vec3(0.0); vec4 a=textureLod(tLm,vec3(uv,0.0),0.0); vis=a.a; vec3 c=n_dec(a.rgb)*uLmK[0]*(uKa.x*0.55+uKb.w*(0.16+0.40*smoothstep(22.0,54.0,w.y))); vec3 d=textureLod(tLd,vec3(uv,0.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c);
  float k=n_cand(w.z); if(uKey.w>0.001){ a=textureLod(tLm,vec3(uv,1.0),0.0); vis=mix(vis,mix(textureLod(tLm,vec3(uv,2.0),0.0).a,a.a,smoothstep(-14.0,14.0,uStar.x)),uKey.w); } if(k>0.001){ a=textureLod(tLm,vec3(uv,1.0),0.0); float fl=1.0+0.05*sin(uTime*7.3+w.z*0.7)*sin(uTime*3.1+w.x*0.4); c=n_dec(a.rgb)*uLmK[1]*k*fl; d=textureLod(tLd,vec3(uv,1.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=n_col(w.z); if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,2.0),0.0).rgb)*uLmK[2]*k*uColC; d=textureLod(tLd,vec3(uv,2.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=uKa.x*1.3+uKb.y*n_pulse(w.z)*0.14; if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,3.0),0.0).rgb)*uLmK[3]*k; d=textureLod(tLd,vec3(uv,3.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=uKa.x*1.3+uKb.y*n_pulse(w.z)*(0.045+0.62*exp((N_ZG-w.z)*0.017)); if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,4.0),0.0).rgb)*uLmK[4]*k; d=textureLod(tLd,vec3(uv,4.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); } }
`;

/** air: the shaft of the star with the picture of the window in it, candle warmth, violet dusk far away. Also used for the shafts seen in the floor */
export const AIR_LIB = /* glsl */ `
#ifdef AIR_CHEAP
#define AIR_BL 0.55
#else
#define AIR_BL 0.05
#endif
vec4 n_air(vec3 ro,vec3 rd,float m,float jit,out float dist){ vec3 L=vec3(0.0); float T=1.0; vec3 pr=normalize(uStar.xyz-ro); float ct=dot(rd,pr); float pS=mix(l_hg(ct,0.48)*0.95+0.035,l_hg(ct,0.55)*0.80+0.055,uKb.w); float wd=0.0,ws=0.0; vec3 rl=uRiderLight.rgb*0.066; float day=uKa.x; /* the eye reads the window first and the light in front of it second */ if(rd.z<-1e-3){ vec2 eq=ro.xy+rd.xy*((N_ZG-ro.z)/rd.z); pS*=mix(mix(0.13,0.30,uKb.w),1.0,smoothstep(0.75,2.1,length((eq-vec2(0.0,32.0))/vec2(13.0,21.0)))); }
  for(int i=0;i<AIR_N;i++){ float x=(float(i)+jit)/float(AIR_N); float t=m*x*(0.35+0.65*x); float dt=m*(0.35+1.3*x)/float(AIR_N); vec3 p=ro+rd*t; float ax=abs(p.x); if(p.y<0.0||p.y>66.0||ax>36.0) continue; float far_=smoothstep(-40.0,-195.0,p.z); float d=mix(0.0030*(0.36+0.36*far_),0.0040*(0.55+0.45*far_),uKb.w)*(1.0+0.8*exp(-p.y*0.22));
#ifndef AIR_CHEAP
    float hz=l_n3(p*vec3(0.021,0.028,0.021)+vec3(0.0,-uTime*0.0035,uTime*0.002)).r; d*=mix(0.45+1.1*hz,0.25+1.9*hz*hz+0.25*hz,uKb.w);
#endif
    vec3 s=vec3(0.0); float lim=11.9; float ais=0.0; d*=1.0-0.42*uRun; if(uKb.w>0.01&&ax>12.6&&ax<24.8&&p.y<22.5&&p.z>N_ZX0) ais=n_arcade(p)*uKb.w; if(p.z<-126.5&&p.z>-152.5) lim=abs(uStar.x+(sign(p.x)*11.9-uStar.x)*(p.z-uStar.z)/(-152.5-uStar.z)); /* in the crossing the light widens past the last pier */ if(ax<lim||ais>0.003){ vec3 a=n_star_(p,mix(AIR_BL,0.20,uKb.w),0.0); a*=smoothstep(mix(0.004,0.010,uKb.w),mix(0.11,0.16,uKb.w),l_luma(a)/max(uKey.x*n_pulse(p.z),1.0))*mix(1.2,0.43,sqrt(uKb.w)); if(uKb.w>0.01){ /* dust does not weigh colours: ruby and cobalt stand in the air beside the gold */ float la=l_luma(a)/max(uKey.x,1.0); a*=mix(1.0,0.30/sqrt(la+0.004),uKb.w); }
#ifndef AIR_CHEAP
    if(uKb.w>0.01) a*=n_cast1(p);
#endif
    a=mix(a,l_luma(a)*vec3(1.7,1.0,0.42),0.22*day); s+=a*pS*max(smoothstep(lim,lim-1.0,ax),ais); }
    s+=vec3(0.030,0.031,0.040)*day*(0.25+0.75*far_)*(1.0-0.55*smoothstep(20.0,58.0,p.y))+vec3(0.006,0.013,0.046)*uKb.w*smoothstep(16.0,50.0,p.y);
    float zi=(N_ZW-p.z)/N_BAY; vec2 q=vec2(ax-11.4,(zi-floor(zi+0.5))*N_BAY); float r2=dot(q,q); float cg=n_cand(p.z); if(cg>0.01) s+=vec3(1.0,0.42,0.11)*cg*0.055*exp(-p.y*0.5)/(1.0+r2*0.35);
    vec3 rp=p-uPlayer-vec3(0.0,1.0,0.0); s+=rl/(1.0+dot(rp,rp)*1.4);
    float e=d*dt; vec3 g=s*e*T; L+=g; float lw=l_luma(g); wd+=lw*t; ws+=lw; T*=exp(-e); }
  dist=ws>1e-6?wd/ws:m*0.5; return vec4(L,T); }
`;
export const VOLUME = `
#define AIR_N 34
${AIR_LIB}
void volume(vec3 ro,vec3 rd,float tMax,vec4 blue,vec2 uv,out vec3 L,out float T,out float dist){ if(ro.y>75.0){ L=vec3(0.0); T=1.0; dist=30.0; return; } vec4 a=n_air(ro,rd,min(tMax,250.0),blue.x,dist); vec3 b=uPlayer+vec3(0.0,1.15,0.0)-ro; float bl=length(b); float an=length(cross(rd,b/max(bl,0.1)))*bl; L=a.rgb*(1.0-0.34*exp(-an*an*0.55)*step(0.0,dot(rd,b))*step(bl,14.0)*step(bl,tMax)); T=a.a; }
`;

export interface Tex { rose: THREE.Texture; glass: THREE.WebGLArrayRenderTarget; lm: THREE.WebGLArrayRenderTarget; ld: THREE.WebGLArrayRenderTarget; k: number[]; w: number; h: number; ok: boolean }

async function bitmap(url: string): Promise<THREE.Texture | null> { try { const r = await fetch(url); if (!r.ok || !(r.headers.get('content-type') ?? '').includes('image')) return null; const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const t = new THREE.Texture(b as any); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; } catch { return null; } }
const drop = (t: THREE.Texture | null) => { if (!t) return; t.dispose(); (t.image as ImageBitmap)?.close?.(); };
const arr = (w: number, h: number, n: number, mips: boolean) => { const t = new THREE.WebGLArrayRenderTarget(w, h, n, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: mips, depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }); t.texture.colorSpace = THREE.NoColorSpace; return t; };

/**
 * How the baked sets are developed, like film: E' = gain * E^pow, then a little of the colour is given back to the stone.
 * The glass keeps its full colour where it falls as a picture; the light between the pictures stays close to neutral.
 */
const GRADE: { gain: number; pow: number; sat: number; tint: [number, number, number] }[] = [
  { gain: 7.5, pow: 0.86, sat: 0.35, tint: [0.72, 0.74, 1.35] }, { gain: 5.6, pow: 0.74, sat: 0.9, tint: [1.5, 0.95, 0.5] }, { gain: 1.1, pow: 0.94, sat: 1, tint: [1, 1, 1] }, { gain: 13, pow: 0.86, sat: 0.55, tint: [1.35, 0.96, 0.62] }, { gain: 15, pow: 0.86, sat: 0.5, tint: [1.38, 0.98, 0.60] },
];
/** Decodes everything the light needs. Missing files fall back to neutral light so the building always stands. */
export async function loadLight(ctx: Ctx, atlas: { w: number; h: number; key: number }): Promise<Tex> {
  const r = ctx.renderer, base = ctx.base + 'nave/'; let man: any = null; try { const q = await fetch(base + 'light.json'); if (q.ok) man = await q.json(); } catch { /* neutral light */ } const ok = !!man && man.h === atlas.h && man.key === atlas.key;
  if (man && !ok) console.info(`[nave] baked light is for another atlas (${man.key} vs ${atlas.key})`);
  const copy = new Pass('uniform sampler2D a, b; uniform vec4 k; layout(location=0) out vec4 o; void main(){ o=vec4(texture(a,vUv).rgb, k.x<0.0 ? k.y : dot(texture(b,vUv).rgb,k.xyz)); }', { a: { value: null }, b: { value: null }, k: { value: new THREE.Vector4() } }, { name: 'nave-pack' });
  const flat = new Pass('uniform vec4 c; layout(location=0) out vec4 o; void main(){ o=c; }', { c: { value: new THREE.Vector4() } }, { name: 'nave-flat' });
  const dev = new Pass('uniform sampler2D a,b; uniform vec4 k; uniform vec2 g; uniform vec3 t; layout(location=0) out vec4 o; void main(){ vec3 e=texture(a,vUv).rgb; e*=e*e; float l=dot(e,vec3(0.2126,0.7152,0.0722)), q=pow(max(l,1e-7),g.x-1.0); e=mix(l*t,e,g.y)*q*0.5; o=vec4(pow(clamp(e,0.0,1.0),vec3(1.0/3.0)), k.x<0.0?k.y:dot(texture(b,vUv).rgb,k.xyz)); }', { a: { value: null }, b: { value: null }, k: { value: new THREE.Vector4() }, g: { value: new THREE.Vector2() }, t: { value: new THREE.Vector3() } }, { name: 'nave-develop' });
  const names = [0, 1, 2, 3, 4]; const L = 11; const jobs = [bitmap(base + 'rose.webp'), bitmap(base + 'rose-lead.webp'), ...Array.from({ length: LAYERS }, (_, i) => bitmap(`${base}glass${i}.webp`)), ...(ok ? names.flatMap(i => [bitmap(`${base}lm${i}.webp`), bitmap(`${base}ld${i}.webp`)]) : []), ...[0, 1, 2].map(i => ok ? bitmap(`${base}mask${i}.webp`) : Promise.resolve(null))]; void L;
  const T = await Promise.all(jobs); const [roseT, roseL] = T; const gl = T.slice(2, 2 + LAYERS), lmT = ok ? T.slice(2 + LAYERS, -3) : [], masks = T.slice(-3); await ctx.breathe();
  // rose
  const roseRT = makeRT(roseT ? (roseT.image as any).width : 4, roseT ? (roseT.image as any).height : 4, { type: THREE.UnsignedByteType, mips: true, name: 'nave-rose' }); roseRT.texture.anisotropy = 4;
  if (roseT) { copy.set('a', roseT); copy.set('b', roseL ?? roseT); (copy.u.k.value as THREE.Vector4).set(roseL ? 1 : -1, roseL ? 0 : 1, 0, 0); copy.render(r, roseRT); } else { (flat.u.c.value as THREE.Vector4).set(0.8, 0.5, 0.25, 1); flat.render(r, roseRT); } drop(roseT); drop(roseL); await ctx.breathe();
  // windows: each file holds colour on the left half and lead on the right half
  const gw = gl[0] ? (gl[0].image as any).width / 2 : 4, gh = gl[0] ? (gl[0].image as any).height : 4; const glass = arr(gw, gh, LAYERS, true); r.initRenderTarget(glass); glass.texture.generateMipmaps = false; const split = new Pass('uniform sampler2D a; layout(location=0) out vec4 o; void main(){ vec2 e=vec2(0.25/float(textureSize(a,0).x),0.0); o=vec4(texture(a,vec2(clamp(vUv.x*0.5,e.x,0.5-e.x*2.0),vUv.y)).rgb, texture(a,vec2(clamp(0.5+vUv.x*0.5,0.5+e.x*2.0,1.0-e.x),vUv.y)).g); }', { a: { value: null } }, { name: 'nave-split' });
  for (let i = 0; i < LAYERS; i++) { if (i === LAYERS - 1) glass.texture.generateMipmaps = true; const g = gl[i]; if (g) { split.set('a', g); split.render(r, glass, i); } else { const h = i / LAYERS; (flat.u.c.value as THREE.Vector4).set(0.35 + 0.4 * Math.abs(Math.sin(h * 9)), 0.2, 0.5 + 0.4 * Math.sin(h * 5), 1); flat.render(r, glass, i); } drop(g); await ctx.breathe(); }
  // light
  const w = ok ? atlas.w : 4, h = ok ? atlas.h : 4; const lm = arr(w, h, 5, false), ld = arr(ok ? man.dw : 4, ok ? man.dh : 4, 5, false); const k: number[] = ok ? [...man.k] : [4, 3, 5, 5, 4];
  for (let i = 0; i < 5; i++) { if (ok && lmT[i * 2] && lmT[i * 2 + 1]) { const G = GRADE[i]; dev.set('a', lmT[i * 2]); dev.set('b', masks[i] ?? lmT[i * 2]); const dk = dev.u.k.value as THREE.Vector4; if (masks[i]) dk.set(1, 0, 0, 0); else dk.set(-1, 1, 0, 0); (dev.u.g.value as THREE.Vector2).set(G.pow, G.sat); (dev.u.t.value as THREE.Vector3).set(...G.tint); dev.render(r, lm, i); k[i] = 2 * G.gain * Math.pow(man.k[i], G.pow); const kk = copy.u.k.value as THREE.Vector4; copy.set('b', lmT[i * 2]); copy.set('a', lmT[i * 2 + 1]); kk.set(-1, 1, 0, 0); copy.render(r, ld, i); drop(lmT[i * 2]); drop(lmT[i * 2 + 1]); } else { (flat.u.c.value as THREE.Vector4).set(0.6, 0.6, 0.6, 1); flat.render(r, lm, i); (flat.u.c.value as THREE.Vector4).set(0.5, 0.65, 0.5, 1); flat.render(r, ld, i); } await ctx.breathe(); }
  masks.forEach(drop); r.setRenderTarget(null); [copy, flat, split, dev].forEach(p => p.dispose()); return { rose: roseRT.texture, glass, lm, ld, k, w, h, ok, roseRT } as Tex & { roseRT: THREE.WebGLRenderTarget };
}
/** the same light on a grid of points in the air, for the rider: 6 x 6 x 56 probes, five sets, colour and mean direction each */
export class Probes {
  private d: Uint16Array | null = null; private h = new Float32Array(30); private static Y = [1.3, 4, 10, 20, 32, 46]; /** developed irradiance and its direction (length = how directional) */ readonly E = new THREE.Vector3(); readonly D = new THREE.Vector3();
  async load(ctx: Ctx, ok: boolean) { if (!ok) return; try { const b = await loadBytes(ctx.base + 'nave/probes.bin'); if (b.byteLength === 6 * 6 * 56 * 60) this.d = new Uint16Array(b); } catch { /* the simple lights carry on alone */ } }
  /** w = weight of each set at this place, tint = colour of the club sets */
  at(p: THREE.Vector3, w: ArrayLike<number>, colC: THREE.Vector3): boolean {
    const d = this.d, E = this.E.set(0, 0, 0), D = this.D.set(0, 0, 0); if (!d) return false; const Y = Probes.Y; const fx = Math.min(4.999, Math.max(0, (p.x + 20) / 8)), fz = Math.min(54.999, Math.max(0, ((12 - p.z) / 215) * 55)); let yi = 0; while (yi < 4 && p.y > Y[yi + 1]) yi++; const ty = Math.min(1, Math.max(0, (p.y - Y[yi]) / (Y[yi + 1] - Y[yi]))); const xi = Math.floor(fx), zi = Math.floor(fz), tx = fx - xi, tz = fz - zi; const h = this.h.fill(0); let sum = 0;
    for (let c = 0; c < 8; c++) { const i = c & 1, j = (c >> 1) & 1, k = c >> 2; const q = ((xi + i) + 6 * ((yi + j) + 6 * (zi + k))) * 30; if (d[q] & 0x8000) continue; const f = (i ? tx : 1 - tx) * (j ? ty : 1 - ty) * (k ? tz : 1 - tz) + 1e-4; sum += f; for (let n = 0; n < 30; n++) h[n] += f * THREE.DataUtils.fromHalfFloat(d[q + n]); } if (sum < 1e-6) return false;
    let tot = 0; for (let s = 0; s < 5; s++) { if (w[s] < 1e-3) continue; const G = GRADE[s], o = s * 6; const r = h[o] / sum, g = h[o + 1] / sum, b = h[o + 2] / sum, l = 0.2126 * r + 0.7152 * g + 0.0722 * b; if (l < 1e-7) continue; const m = w[s] * G.gain * Math.pow(l, G.pow - 1), a = l * (1 - G.sat); const c = s === 2 ? colC : null; const R = m * (a * G.tint[0] + r * G.sat) * (c ? c.x : 1), Gn = m * (a * G.tint[1] + g * G.sat) * (c ? c.y : 1), B = m * (a * G.tint[2] + b * G.sat) * (c ? c.z : 1); const L = 0.2126 * R + 0.7152 * Gn + 0.0722 * B; E.x += R; E.y += Gn; E.z += B; D.x += (h[o + 3] / sum) * L; D.y += (h[o + 4] / sum) * L; D.z += (h[o + 5] / sum) * L; tot += L; }
    if (tot > 1e-6) D.multiplyScalar(1 / tot); return true;
  }
}
export const FLOOR_LM = { x: FLOOR_X, z0: FLOOR_Z0, lz: FLOOR_LZ };

/** uniforms shared by reference between every material of the realm */
export function naveUniforms() {
  return {
    tGlass: { value: null as any }, tRose: { value: null as any }, uRoseRot: { value: new THREE.Vector4() }, uStar: { value: new THREE.Vector4(...STAR_A, 0) }, uKey: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector3() }, uRoseGlow: { value: new THREE.Vector3() }, uColC: { value: new THREE.Vector3(1, 0.66, 0.30) },
    uKa: { value: new THREE.Vector4(1, -400, -400, 0) }, uKb: { value: new THREE.Vector4() }, uClock: { value: new THREE.Vector4() }, uWave: { value: new THREE.Vector4(0, 200, -800, 0) }, uRun: { value: 0 },
    tCast: { value: null as any }, uCast: { value: 0 }, uPool: { value: new THREE.Vector4() }, uFig: { value: new THREE.Vector2() }, tLm: { value: null as any }, tLd: { value: null as any }, uLmK: { value: [1, 1, 1, 1, 1] }, uLmSize: { value: new THREE.Vector2(1, 1) }, uLow: { value: 0 },
  };
}
export type NU = ReturnType<typeof naveUniforms>;
