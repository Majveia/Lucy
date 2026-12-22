import * as THREE from 'three';

/**
 * The sky of the first night. One function of direction for everything: the dome, the lake, the puddles. Stars are
 * points with a flux: whoever looks at them passes the footprint of its pixel in the sky (two vectors), so a star
 * is equally crisp overhead, in still water, and drawn out into a thread where the water moves.
 *
 * The Milky Way stands as an arch over the lake: a ring of radius 49 deg about an axis 16 deg below the horizon.
 * With its reflection it closes into an almond. An eye.
 */
export const BAND = { l0: -42, l1: 90, B: 27.39 };
export const nightUniforms = () => ({ tBand: { value: null as THREE.Texture | null }, uNight: { value: new THREE.Vector4(0, 1, 1, 0) }, uWan: { value: new THREE.Vector4(0, 0.6, -0.8, 1) }, uMetA: { value: new THREE.Vector4(-0.3, 0.6, -0.7, 0) }, uMetB: { value: new THREE.Vector4(-0.3, 0.6, -0.7, 0) }, uDoor: { value: new THREE.Vector4(0, -74, 11, 0) } });
export type NightUniforms = ReturnType<typeof nightUniforms>;

export const NIGHT_GLSL = /* glsl */ `
#ifndef NIGHT_SKY
#define NIGHT_SKY
#ifndef N_LAYERS
#define N_LAYERS 1
#endif
uniform sampler2D tBand; uniform vec4 uNight; /* clock, adapted, ignition, dawn */ uniform vec4 uWan; /* the light that moves: direction, strength */ uniform vec4 uMetA,uMetB; uniform vec4 uDoor; /* x, z, radius, open */
const vec3 N_AX=vec3(0.0,-0.27563736,-0.96126170), N_UP=vec3(0.0,0.96126170,-0.27563736); const vec3 N_GOLD=vec3(1.0,0.70,0.34);
vec4 nH4(vec3 p){ vec4 q=fract(vec4(p.xyzx)*vec4(0.1031,0.1030,0.0973,0.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
/* the front that lights the sky from the horizon up: x = lit, y = still ember */
vec2 nIgn(float up, float h){ float a=uNight.z*1.32-asin(clamp(up,0.0,1.0))*0.6366-h*0.13; return vec2(smoothstep(0.0,0.05,a),exp(-max(a,0.0)*max(a,0.0)*90.0)*step(uNight.z,0.999)); }
vec3 nExt(float up){ up=max(up,0.0); float X=1.0/(up+0.15*pow(up*57.3+3.885,-1.253)); return exp(-vec3(0.085,0.125,0.215)*(X-1.0)); }
/* Milky Way: radiance, and how rich in stars it is there */
vec3 nBand(vec3 d, float lod, out float rich){ float th=acos(clamp(dot(d,N_AX),-1.0,1.0))*57.29578-49.0, ph=atan(d.x,dot(d,N_UP)); float l=24.15-ph*43.24; float ab=abs(th); vec2 uv=vec2((90.0-l)/132.0,0.5+clamp(th,-26.6,26.6)/54.78); float k=smoothstep(17.0,27.0,ab); vec3 c=textureLod(tBand,uv,max(lod,k*6.5)).rgb; c=c*c*1.55; c*=exp(-max(ab-20.0,0.0)*0.085)*smoothstep(-52.0,-34.0,l)*(1.0-smoothstep(78.0,89.0,l)); rich=dot(c,vec3(0.3,0.5,0.2)); return c; }
float nLod(float ang){ return log2(max(ang*1777.0,1.0)); } /* 4096 px over 132 deg */
/* everything without points */
vec3 nGlow(vec3 d, float ang, out float rich){ float up=max(d.y,0.0), dw=uNight.w; vec3 ex=nExt(up); float fa=uNight.z*1.62-asin(clamp(up,0.0,1.0))*0.6366; vec2 ig=vec2(smoothstep(0.02,0.58,fa),0.0); vec3 c=nBand(d,nLod(ang),rich); c*=ex*mix(vec3(ig.x*ig.x*ig.x,ig.x*ig.x*ig.x*ig.x,ig.x*ig.x*ig.x*ig.x*ig.x),vec3(1.0),ig.x*ig.x)*ig.x*(1.0-smoothstep(0.10,0.62,dw));
  float az=d.x/max(length(d.xz),1e-3), cen=d.z<0.0?az:sign(az)*(2.0-abs(az));
  /* airglow: a cool breath that thickens towards the horizon; it is all there is before the stars */
  float ag=1.0/sqrt(1.0-0.972*(1.0-up*up)); vec3 g=vec3(0.50,0.66,0.80)*0.00115*ag*(0.35+0.65*exp(-X_AG*up)); g+=vec3(0.60,0.74,0.84)*0.020*exp(-up*10.0)*(0.40+0.60*exp(-cen*cen*2.2));
  /* zodiacal light: the pupil */
  float zw=0.15+0.16*exp(-up*7.0); float zc=exp(-pow(abs(cen)/(zw*(1.05-0.62*up)),2.0)); g+=vec3(1.0,0.87,0.70)*0.105*zc*exp(-up*3.4)*smoothstep(-0.02,0.07,up)*mix(0.62,1.0,ig.x)*(1.0-smoothstep(0.1,0.5,dw));
  /* a ring that was once a star, almost overhead */
  float rn=acos(clamp(dot(d,normalize(vec3(0.21,0.955,-0.20))),-1.0,1.0)); float rr=(rn-0.052)/0.0052; g+=vec3(0.55,0.75,0.80)*0.010*exp(-rr*rr)*(0.55+0.45*sin(atan(d.x-0.21,d.z+0.20)*3.0+1.0))*ig.x*(1.0-dw);
  /* dawn */
  if(dw>0.001){ float e=dw*dw*(3.0-2.0*dw); float low=exp(-up*mix(16.0,6.0,dw)); float side=0.30+0.70*exp(-cen*cen*1.5); vec3 hot=mix(vec3(0.86,0.36,0.16),vec3(1.0,0.60,0.30),dw); g+=vec3(0.050,0.085,0.16)*e*(0.55+0.45*exp(-up*1.6)); g+=hot*e*low*side*0.62; g+=vec3(0.62,0.42,0.42)*e*exp(-up*3.2)*side*0.13; float sn=exp(-pow((up+0.012)*34.0,2.0))*exp(-cen*cen*46.0); g+=vec3(1.0,0.72,0.40)*sn*e*0.9; }
  return (c+g)*uNight.y; }
/* ---- points ---- */
float nCube(vec3 d, out vec2 uv){ vec3 a=abs(d); float f; if(a.x>=a.y&&a.x>=a.z){ f=d.x>0.0?0.0:1.0; uv=d.yz/a.x; } else if(a.y>=a.z){ f=d.y>0.0?2.0:3.0; uv=d.xz/a.y; } else { f=d.z>0.0?4.0:5.0; uv=d.xy/a.z; } uv=atan(uv)*1.27323954; return f; }
vec3 nDir(vec2 uv, float f){ uv=tan(uv*0.785398163); vec3 d; if(f<0.5) d=vec3(1.0,uv); else if(f<1.5) d=vec3(-1.0,uv); else if(f<2.5) d=vec3(uv.x,1.0,uv.y); else if(f<3.5) d=vec3(uv.x,-1.0,uv.y); else if(f<4.5) d=vec3(uv,1.0); else d=vec3(uv,-1.0); return normalize(d); }
vec3 nTint(float h){ vec3 a=vec3(1.12,0.62,0.30), b=vec3(1.04,0.93,0.80), c=vec3(0.86,0.94,1.06), e=vec3(0.62,0.78,1.22); return h<0.16?mix(a,b,h/0.16):h<0.66?mix(b,c,(h-0.16)/0.50):mix(c,e,(h-0.66)/0.34); }
/* T1,T2: footprint, already divided by sigma. ps: how much the footprint concentrates light */
vec3 nLay(vec3 d, vec2 cu, float fc, vec3 T1, vec3 T2, float N, float sd, float dens, float F, float slope, float halo, float ps){ vec2 g=(cu*0.5+0.5)*N, c=floor(g); vec4 h=nH4(vec3(c+3.0,fc*7.0+sd)); if(h.z>=dens) return vec3(0.0); vec3 s=nDir((c+0.11+0.78*h.xy)/N*2.0-1.0,fc); vec3 e=d-s; float u=dot(e,T1), v=dot(e,T2), q=u*u+v*v; if(q>(halo>0.0?1600.0:20.0)||s.y<0.004) return vec3(0.0);
  vec2 ig=nIgn(s.y,h.w); if(ig.x<=0.0) return vec3(0.0); float f=F*min(pow(max(h.z/dens,1e-3),-slope),46.0); float tw=1.0+(0.07+0.42*exp(-s.y*5.0))*sin(uNight.x*(2.4+5.5*h.w)+h.x*41.0)*(0.6+0.4*sin(uNight.x*(1.1+h.y*3.0))); float a=exp(-0.5*q); if(halo>0.0) a+=halo*(0.020/(1.0+q*0.22)+0.0022/(1.0+q*0.012))*(1.0-smoothstep(500.0,1600.0,q)); vec3 col=nTint(fract(h.w*7.31+h.x)); col=mix(col,vec3(1.35,0.50,0.14),ig.y); return col*(f*a*ps*tw*ig.x*(1.0+3.0*ig.y))*nExt(s.y); }
/* px: angular size of a pixel */
vec3 nPoints(vec3 d, vec3 T1, vec3 T2, float px, float ps, float rich, int n){ if(d.y<-0.01) return vec3(0.0); vec2 cu; float fc=nCube(d,cu); float K=clamp(1.82e-6/(px*px),0.42,4.0)*ps; vec3 c=vec3(0.0); float r=clamp(rich*26.0,0.0,1.0);
  c+=nLay(d,cu,fc,T1,T2,11.0,1.0,0.62,0.55,0.86,1.0,K); c+=nLay(d,cu,fc,T1,T2,23.0,2.0,0.74,0.17,0.72,0.5,K); if(n>2) c+=nLay(d,cu,fc,T1,T2,47.0,3.0,0.52+0.40*r,0.066,0.62,0.0,K); if(n>3) c+=nLay(d,cu,fc,T1,T2,97.0,4.0,0.38+0.56*r,0.026,0.55,0.0,K);
  if(n>4) c+=nLay(d,cu,fc,T1,T2,193.0,5.0,0.20+0.72*r,0.0105,0.50,0.0,K)*smoothstep(1.3,2.8,0.00813/px); if(n>5) c+=nLay(d,cu,fc,T1,T2,389.0,6.0,0.10+0.80*r,0.0046,0.45,0.0,K)*smoothstep(1.3,2.8,0.00404/px); c*=(1.0-smoothstep(0.08,0.50,uNight.w+0.16*(1.0-d.y)));
  /* the light that moves */
  if(uWan.w>0.001){ vec3 e=d-uWan.xyz; float u=dot(e,T1), v=dot(e,T2), q=u*u+v*v, I=uWan.w, ra=length(e); float sz=1.0+0.42*I; float core=exp(-0.5*q/(sz*sz)); float gl=0.030/(1.0+q*0.10/sz)+0.0035*exp(-ra*26.0); float look=smoothstep(2.2,4.6,I); float rg=(ra-0.0235)/max(px*0.8,0.00042); gl+=look*0.018*exp(-rg*rg)+look*0.006*exp(-pow((ra-0.0235)/0.006,2.0)); c+=(vec3(1.0,0.92,0.78)*core*3.4+N_GOLD*gl*2.6)*I*ps*mix(nExt(max(uWan.y,0.05)),vec3(1.0),0.5); }
  /* a meteor */
  if(uMetA.w>0.001){ vec3 ab=uMetB.xyz-uMetA.xyz; float h=clamp(dot(d-uMetA.xyz,ab)/dot(ab,ab),0.0,1.0); vec3 e=d-(uMetA.xyz+ab*h); float u=dot(e,T1), v=dot(e,T2); c+=vec3(0.92,0.98,1.0)*exp(-0.5*(u*u+v*v)/(0.5+0.9*h))*uMetA.w*h*h*2.6*ps; } return c*uNight.y; }
#ifdef NIGHT_DERIV
vec3 nSky(vec3 d){ vec3 dx=dFdx(d), dy=dFdy(d); float lx=max(length(dx),1e-7), ly=max(length(dy),1e-7), px=sqrt(lx*ly); float rich; vec3 c=nGlow(d,px,rich); return c+nPoints(d,dx/(lx*lx*0.64),dy/(ly*ly*0.64),px,1.0,rich,N_LAYERS); }
#endif
/* a ring of light standing in the water: hit point relative to its centre */
vec3 nDoor(vec2 e, float px){ float r=length(e)/uDoor.z, a=atan(e.x,e.y); float w=max(px/uDoor.z*0.9,0.0016); float d=(r-1.0-0.004*sin(a*5.0+uNight.x*0.4))/w; float k=0.72+0.28*sin(a*2.0-uNight.x*0.23)*sin(a*3.0+uNight.x*0.31); vec3 c=vec3(1.0,0.93,0.80)*exp(-d*d)*2.6*k; float o=r-1.0; c+=N_GOLD*(exp(-abs(o)*46.0)*0.16+exp(-abs(o)*11.0)*0.030)*k; float in1=1.0-smoothstep(0.96,1.0,r); for(int i=1;i<4;i++){ float ri=1.0-0.085*float(i*i); float q=(r-ri)/(w*0.9); c+=N_GOLD*exp(-q*q)*0.16/float(i)*(0.6+0.4*sin(a*float(3+i)+uNight.x*0.2*float(i))); } c+=in1*N_GOLD*0.010*pow(r,3.0); return c*uDoor.w; }
vec3 nDoorRay(vec3 o, vec3 d, float px){ if(uDoor.w<0.002||abs(d.z)<1e-4) return vec3(0.0); float t=(uDoor.y-o.z)/d.z; if(t<=0.0) return vec3(0.0); vec3 h=o+d*t; return nDoor(vec2(h.x-uDoor.x,h.y),px*t); }
/* light arriving on a surface: the sky over the lake is in front of her, so everything is lit from behind */
vec3 nAmb(vec3 n){ float dw=uNight.w, e=dw*dw*(3.0-2.0*dw), ig=mix(0.22,1.0,uNight.z); vec3 c=(0.5+0.5*n.y)*vec3(0.0105,0.0128,0.0160)*ig; c+=pow(max(0.5+0.5*dot(n,vec3(0.0,0.42,-0.907)),0.0),2.0)*vec3(0.0205,0.0205,0.0198)*ig; c+=(0.5-0.5*n.y)*vec3(0.0022,0.0025,0.0028); c+=e*(vec3(0.05,0.075,0.12)*(0.5+0.5*n.y)+vec3(0.62,0.36,0.18)*pow(max(0.5+0.5*dot(n,vec3(0.0,0.12,-0.99)),0.0),3.0)*0.5); return c*uNight.y; }
#endif
`.replace('X_AG', '3.0');
