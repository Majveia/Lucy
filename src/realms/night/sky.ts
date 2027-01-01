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
export const nightUniforms = () => ({ tBand: { value: null as THREE.Texture | null }, uNight: { value: new THREE.Vector4(0, 1, 1, 0) }, uWan: { value: new THREE.Vector4(0, 0.6, -0.8, 1) }, uMetA: { value: new THREE.Vector4(-0.3, 0.6, -0.7, 0) }, uMetB: { value: new THREE.Vector4(-0.3, 0.6, -0.7, 0) }, uDoor: { value: new THREE.Vector4(0, -74, 11, 0) },
  /** the arch: tilt of its axis below the horizon (rad), radius (deg), galactic longitude at the crown, thickness */ uArch: { value: new THREE.Vector4(16 * Math.PI / 180, 49, 24.15, 1) },
  /** the dark centre: direction, angular radius (rad) */ uHole: { value: new THREE.Vector4(0, 0, -1, 0.2) }, /** lensing radius / radius, light of the ring, fire, presence */ uHoleB: { value: new THREE.Vector4(1.35, 0, 0, 0) }, /** a bead of light on the ring: angle, strength; mist inside the ring; gain of the stars */ uHoleC: { value: new THREE.Vector4(0, 0, 1, 1) },
  /** the sky turning about that centre: angle, length of the trails (rad), 0 points .. 1 trails, gain of the galaxy */ uTurn: { value: new THREE.Vector4(0, 0, 0, 1) }, /** a light one can touch: place, strength */ uGem: { value: new THREE.Vector4(0, 0, 0, 0) }, /** a light with a rim, at the end of the dark: direction, radius (rad); strength */ uLamp: { value: new THREE.Vector4(0, 0, -1, 0.1) }, uLampI: { value: 0 }, /** how far its heart has gone dark: 1 = only the rim is left */ uLampC: { value: 0 }, /** the light in her hand, and what stands in its way */ uBeam: { value: new THREE.Vector4() }, uCapA: { value: Array.from({ length: 9 }, () => new THREE.Vector4()) }, uCapB: { value: Array.from({ length: 9 }, () => new THREE.Vector4()) }, /** the first light low in thin mist: strength, its radius (rad), beyond which distance nothing blocks it (m) */ uShaft: { value: new THREE.Vector4(0, 0.006, 3, 0) }, /** the sky opens from behind her finger: direction, radius (rad); what is left outside */ uOpen: { value: new THREE.Vector4(0, 0, -1, 9) }, uOpenD: { value: 0.1 }, /** 1 = the stars are finer and less alike */ uFine: { value: 0 }, uHerS: { value: 1 }, uGlint: { value: 0 }, /** a reflector for her close-ups */ uFill: { value: 1 } });
export type NightUniforms = ReturnType<typeof nightUniforms>;

export const NIGHT_GLSL = /* glsl */ `
#ifndef NIGHT_SKY
#define NIGHT_SKY
#ifndef N_LAYERS
#define N_LAYERS 1
#endif
uniform sampler2D tBand; uniform vec4 uNight; /* clock, adapted, ignition, dawn */ uniform vec4 uWan; /* the light that moves: direction, strength */ uniform vec4 uMetA,uMetB; uniform vec4 uDoor; /* x, z, radius, open */ uniform vec4 uArch,uHole,uHoleB,uHoleC,uTurn,uGem,uLamp; uniform float uFill,uLampI,uLampC,uHerS,uGlint; uniform vec4 uBeam,uShaft,uOpen,uCapA[9],uCapB[9]; uniform float uOpenD,uFine;
const vec3 N_GOLD=vec3(1.0,0.70,0.34), N_IVORY=vec3(1.0,0.93,0.81);
vec4 nH4(vec3 p){ vec4 q=fract(vec4(p.xyzx)*vec4(0.1031,0.1030,0.0973,0.1099)); q+=dot(q,q.wzxy+33.33); return fract((q.xxyz+q.yzzw)*q.zywx); }
/* the front that lights the sky from the horizon up: x = lit, y = still ember */
vec2 nIgn(float up, float h){ float a=uNight.z*1.32-asin(clamp(up,0.0,1.0))*0.6366-h*0.13; return vec2(smoothstep(0.0,0.05,a),exp(-max(a,0.0)*max(a,0.0)*90.0)*step(uNight.z,0.999)); }
vec3 nExt(float up){ up=max(up,0.0); float X=1.0/(up+0.15*pow(up*57.3+3.885,-1.253)); return exp(-vec3(0.085,0.125,0.215)*(X-1.0)); }
/* Milky Way: radiance, and how rich in stars it is there. The texture is mirrored beyond its ends, so the arch can turn */
vec3 nTap(float th, float ph, float lod, float k){ float l=uArch.z-ph*sin(uArch.y*0.01745329)*57.29578; vec2 uv=vec2((90.0-l)/132.0,0.5+clamp(th,-26.6,26.6)/54.78); vec3 c=textureLod(tBand,uv,max(lod,k*6.5)).rgb; return c*c*1.55; }
vec3 nBand(vec3 d, float lod, out float rich){ float sT=sin(uArch.x), cT=cos(uArch.x); vec3 ax=vec3(0.0,-sT,-cT), up=vec3(0.0,cT,-sT); float th=(acos(clamp(dot(d,ax),-1.0,1.0))*57.29578-uArch.y)/uArch.w, ph=atan(d.x,dot(d,up)); float ab=abs(th), k=smoothstep(17.0,27.0,ab); vec3 c;
  if(uTurn.y<0.004) c=nTap(th,ph,lod,k); else { c=vec3(0.0); float j=0.5;
#ifdef NIGHT_DERIV
    j=l_blue(gl_FragCoord.xy,uFrame).x;
#endif
    for(int i=0;i<7;i++) c+=nTap(th,ph-uTurn.y*(float(i)+j)/7.0,max(lod,2.0),k); c/=7.0; }
  c*=exp(-max(ab-20.0,0.0)*0.085)*uTurn.w; rich=dot(c,vec3(0.3,0.5,0.2)); return c; }
/* what her finger has uncovered so far: it runs outward from the place of the star, unevenly, as light does through cloud */
float nOpen(vec3 d){ if(uOpen.w>3.1) return 1.0; if(uOpen.w<0.004) return uOpenD; float a=acos(clamp(dot(d,uOpen.xyz),-1.0,1.0)); vec3 e=(d-uOpen.xyz)/clamp(uOpen.w,0.03,0.60); /* the cloud grows with the hole in it, so it is ragged from the first moment */ float n=l_vnoise(e*1.35+3.0)*0.60+l_vnoise(e*3.4+9.0)*0.40; return mix(uOpenD,1.0,1.0-smoothstep(uOpen.w*0.16,uOpen.w*1.05,a*(0.32+1.36*n))); }
float nLod(float ang){ return log2(max(ang*1777.0,1.0)); } /* 4096 px over 132 deg */
/* everything without points */
/* angle from the dark centre, and the angle around it */
vec2 nPolar(vec3 d){ float c=dot(d,uHole.xyz); vec3 t=d-uHole.xyz*c; return vec2(atan(length(t),c),atan(t.x,t.y)); }
vec3 nGlow(vec3 d, float ang, out float rich){ float up=max(d.y,0.0), dw=uNight.w, on=uHoleB.w; vec3 ex=mix(nExt(up),vec3(1.0),0.72*on); float fa=uNight.z*1.62-asin(clamp(up,0.0,1.0))*0.6366; vec2 ig=vec2(smoothstep(0.02,0.58,fa),0.0); vec3 c=nBand(d,nLod(ang),rich); c*=ex*mix(vec3(ig.x*ig.x*ig.x,ig.x*ig.x*ig.x*ig.x,ig.x*ig.x*ig.x*ig.x*ig.x),vec3(1.0),ig.x*ig.x)*ig.x*(1.0-smoothstep(0.10,0.62,dw)); float op=nOpen(d); c*=op;
  float az=d.x/max(length(d.xz),1e-3), cen=d.z<0.0?az:sign(az)*(2.0-abs(az));
  /* airglow: a cool breath that thickens towards the horizon; it is all there is before the stars */
  float ag=1.0/sqrt(1.0-0.972*(1.0-up*up)); vec3 g=vec3(0.50,0.66,0.80)*0.00115*ag*(0.35+0.65*exp(-X_AG*up)); g+=vec3(0.60,0.74,0.84)*0.020*(1.0+1.1*(1.0-uNight.z))*exp(-up*10.0)*(0.46+0.54*exp(-cen*cen*2.2))*(1.0-0.55*on);
  /* zodiacal light: the pupil */
  float zw=0.15+0.16*exp(-up*7.0); float zc=exp(-pow(abs(cen)/(zw*(1.05-0.62*up)),2.0)); g+=vec3(1.0,0.87,0.70)*0.105*zc*exp(-up*mix(9.5,3.4,ig.x))*smoothstep(-0.02,0.07,up)*mix(0.62,1.0,ig.x)*(1.0-smoothstep(0.1,0.5,dw))*(1.0-on);
  /* a ring that was once a star, almost overhead */
  float rn=acos(clamp(dot(d,normalize(vec3(0.21,0.955,-0.20))),-1.0,1.0)); float rr=(rn-0.052)/0.0052; g+=vec3(0.55,0.75,0.80)*0.010*exp(-rr*rr)*(0.55+0.45*sin(atan(d.x-0.21,d.z+0.20)*3.0+1.0))*ig.x*(1.0-dw);
  g*=mix(0.30,1.0,op);
  /* dawn */
  if(dw>0.001){ float e=dw*dw*(3.0-2.0*dw); float low=exp(-up*mix(16.0,6.0,dw)); float side=0.30+0.70*exp(-cen*cen*1.5); vec3 hot=mix(vec3(0.86,0.36,0.16),vec3(1.0,0.60,0.30),dw); g+=vec3(0.050,0.085,0.16)*e*(0.55+0.45*exp(-up*1.6)); g+=hot*e*low*side*0.62; g+=vec3(0.62,0.42,0.42)*e*exp(-up*3.2)*side*0.13; float sn=exp(-pow((up+0.012)*34.0,2.0))*exp(-cen*cen*46.0); g+=vec3(1.0,0.72,0.40)*sn*e*0.9; }
  /* inside the ring there is nothing; only the mist on the lake is nearer than nothing, and it is lit by the ring */
  if(on>0.002){ vec2 q=nPolar(d); float w=max(ang,0.0006); float sh=mix(1.0,smoothstep(-w,w,q.x-uHole.w),on); c*=sh; g*=sh; g+=N_IVORY*on*(0.35+uHoleB.y)*uHoleC.z*(0.0125*exp(-up*17.0)*(0.18+0.82*exp(-cen*cen*22.0))+0.0045*exp(-up*70.0)); }
  return (c+g)*uNight.y; }
/* the ring: one hard line of light that went all the way round, its echo, and what burns outside it when it wakes. w = footprint */
vec3 nRing(vec3 d, float w){ if(uHoleB.w<0.002||d.y<-0.02) return vec3(0.0); vec2 q=nPolar(d); float r=q.x/uHole.w; if(r<0.55||r>6.0) return vec3(0.0); float a=q.y, ln=max(w/uHole.w*0.75,0.0034), I=uHoleB.y, g=uHoleB.z, t=uNight.x; float life=0.84+0.16*sin(a*2.0-t*0.21)*sin(a*3.0+t*0.17+1.0); float e=(r-1.0)/ln; float thin=min(1.0,0.0034/ln*1.6+0.25);
  vec3 c=vec3(1.0,0.95,0.86)*exp(-e*e)*I*life*thin*(1.0+1.6*g); e=(r-1.034)/(ln*0.72); c+=N_IVORY*exp(-e*e)*I*0.20*thin; e=(r-1.061)/(ln*0.6); c+=vec3(1.0,0.82,0.60)*exp(-e*e)*I*0.07*thin; float o=max(r-1.0,0.0), in1=step(1.0,r); c+=vec3(1.0,0.82,0.58)*I*in1*(0.085*exp(-o*40.0)+0.016*exp(-o*6.5)); c+=vec3(1.0,0.86,0.66)*I*(1.0-in1)*0.030*exp(min(r-1.0,0.0)*70.0);
  if(g>0.002){ float lr=log(max(r,1.0)); float u=a/6.2831853; float n1=textureLod(tNoise2,vec2(u*3.0+lr*0.10,lr*0.34-t*0.016),0.0).x, n2=textureLod(tNoise2,vec2(u*11.0-lr*0.22,lr*0.62-t*0.031+0.4),0.0).y, n3=textureLod(tNoise2,vec2(u*29.0,lr*0.9-t*0.05+0.7),0.0).x; float st=pow(clamp(n1*0.55+n2*0.33+n3*0.20,0.0,1.0),2.4)*3.4; vec3 hue=mix(vec3(1.0,0.90,0.72),vec3(1.0,0.50,0.19),smoothstep(0.02,0.55,lr)); c+=hue*g*in1*st*(0.62*exp(-lr*13.0)+0.120*exp(-lr*4.2));
    float w1=fract(lr*8.5-t*0.12); c+=hue*g*in1*0.050*exp(-lr*5.0)*exp(-pow((w1-0.5)*7.0,2.0)); }
  if(uHoleC.y>0.001){ float da=atan(sin(a-uHoleC.x),cos(a-uHoleC.x)); float k=length(vec2(da*r,(r-1.0)))*uHole.w/max(w,0.0009); c+=vec3(1.0,0.95,0.84)*uHoleC.y*(exp(-k*k*0.10)*3.0+0.16/(1.0+k*k*0.05)); float tail=mod(uHoleC.x-a,6.2831853); e=(r-1.0)/ln; c+=vec3(1.0,0.86,0.62)*uHoleC.y*exp(-e*e*0.6)*exp(-tail*2.2)*1.3; }
  return c*uNight.y*uHoleB.w; }
/* the light he flies out of: white-gold in its heart, a hard rim, two thin echoes, and rays that are not fog */
vec3 nLamp(vec3 d, float w){ if(uLampI<0.002) return vec3(0.0); float c=dot(d,uLamp.xyz); if(c<0.0) return vec3(0.0); vec3 t=d-uLamp.xyz*c; float th=atan(length(t),c), s=max(uLamp.w,1e-4), r=th/s, a=atan(t.x,t.y)/6.2831853, ed=max(w/s,0.004), e=max(r-1.0,0.0), clk=uNight.x; float disc=1.0-smoothstep(1.0-ed,1.0+ed,r); vec3 o=mix(mix(vec3(1.0,0.955,0.86)*3.2,vec3(1.0,0.87,0.64)*2.2,smoothstep(0.0,0.70,r)),vec3(1.0,0.64,0.31)*1.05,smoothstep(0.50,1.0,r))*disc; /* a sun is darker towards its edge */ { float mu=sqrt(max(1.0-min(r*r,1.0),0.0)); o=mix(mix(vec3(1.0,0.56,0.22)*0.62,vec3(1.0,0.90,0.70)*2.05,pow(mu,0.72))*disc,o,smoothstep(0.02,0.30,uLampC)); } if(uLampC>0.001) o=o*smoothstep(uLampC-0.16*(1.0-uLampC)-0.01,uLampC+0.05,r)+vec3(1.0,0.72,0.36)*2.2*disc*exp(-abs(r-uLampC)/(0.012+0.05*(1.0-uLampC)))*step(uLampC,r+0.02); float q=(r-1.0)/(ed*1.1); o+=vec3(1.0,0.90,0.70)*exp(-q*q)*mix(0.55,2.6,smoothstep(0.02,0.30,uLampC)); float n=textureLod(tNoise2,vec2(a*3.0,e*0.05-clk*0.03),0.0).x*0.62+textureLod(tNoise2,vec2(a*9.0+0.3,e*0.09-clk*0.05),0.0).y*0.38; float ray=pow(clamp(n*1.35-0.22,0.0,1.0),2.6); o+=mix(vec3(1.0,0.78,0.48),vec3(1.0,0.46,0.18),smoothstep(0.0,2.2,e))*(1.0-disc)*(0.46*exp(-e*6.0)+ray*(0.62*exp(-e*2.4)+0.05*exp(-e*0.8))); return o*uLampI; }
/* light passing close to the centre is turned aside */
vec3 nLens(vec3 d, float w, out float sh){ sh=1.0; if(uHoleB.w<0.002) return d; float c=dot(d,uHole.xyz); vec3 t=d-uHole.xyz*c; float sn=length(t), th=atan(sn,c); sh=mix(1.0,smoothstep(-w,w,th-uHole.w),uHoleB.w); if(th>1.5) return d; float E=uHole.w*uHoleB.x; float b=th-uHoleB.w*E*E/max(th,0.05)*(1.0-smoothstep(0.5,1.45,th)); return normalize(uHole.xyz*cos(b)+t/max(sn,1e-5)*sin(b)); }
vec3 nTint(float h){ vec3 a=vec3(1.12,0.62,0.30), b=vec3(1.04,0.93,0.80), c=vec3(0.86,0.94,1.06), e=vec3(0.62,0.78,1.22); return h<0.16?mix(a,b,h/0.16):h<0.66?mix(b,c,(h-0.16)/0.50):mix(c,e,(h-0.66)/0.34); }
/* a long exposure: every star draws its circle about the pole, and the pole lies on the horizon, as it does at Hadar */
vec3 nTrails(vec3 d, float px){ vec2 q=nPolar(d); float th=q.x, ps=q.y+uTurn.x+3.1415927; vec3 o=vec3(0.0); for(int L=0;L<4;L++){ float dr=L==0?0.0165:L==1?0.0074:L==2?0.0036:0.0019; if(dr<px*1.5) break; float i=floor(th/dr), fl=float(L); vec4 h=nH4(vec3(i+7.0,fl*13.0+2.0,5.0)); float n=floor(2.0+3.0*h.x), sl=6.2831853/n, a=mod(ps/sl+h.y,n), j=floor(a); vec4 s=nH4(vec3(i+3.0,j+fl*31.0,9.0)); float r0=(i+0.22+0.56*s.x)*dr, w=max(px*0.62,0.00042); float e=(th-r0)/w; if(e*e>10.0) continue; float D=min(uTurn.y,sl*0.94), f=fract(a)*sl, A=s.y*(sl-D); float on=smoothstep(A-0.003,A+0.003,f)*(1.0-smoothstep(A+D*0.55,A+D+0.004,f)); float mag=0.030+1.9*pow(s.z,7.0)*(L==0?1.6:1.0); o+=nTint(s.w)*exp(-0.5*e*e)*on*mag*pow(clamp(0.020/(D*max(th,0.1)+0.020),0.0,1.0),0.42); } return o*uNight.y; }
/* ---- points ---- */
float nCube(vec3 d, out vec2 uv){ vec3 a=abs(d); float f; if(a.x>=a.y&&a.x>=a.z){ f=d.x>0.0?0.0:1.0; uv=d.yz/a.x; } else if(a.y>=a.z){ f=d.y>0.0?2.0:3.0; uv=d.xz/a.y; } else { f=d.z>0.0?4.0:5.0; uv=d.xy/a.z; } uv=atan(uv)*1.27323954; return f; }
vec3 nDir(vec2 uv, float f){ uv=tan(uv*0.785398163); vec3 d; if(f<0.5) d=vec3(1.0,uv); else if(f<1.5) d=vec3(-1.0,uv); else if(f<2.5) d=vec3(uv.x,1.0,uv.y); else if(f<3.5) d=vec3(uv.x,-1.0,uv.y); else if(f<4.5) d=vec3(uv,1.0); else d=vec3(uv,-1.0); return normalize(d); }
/* T1,T2: footprint, already divided by sigma. ps: how much the footprint concentrates light */
vec3 nLay(vec3 d, vec2 cu, float fc, vec3 T1, vec3 T2, float N, float sd, float dens, float F, float slope, float halo, float ps, float up){ vec2 g=(cu*0.5+0.5)*N, c=floor(g); vec4 h=nH4(vec3(c+3.0,fc*7.0+sd)); if(h.z>=dens) return vec3(0.0); vec3 s=nDir((c+0.11+0.78*h.xy)/N*2.0-1.0,fc); vec3 e=d-s; float u=dot(e,T1), v=dot(e,T2), q=u*u+v*v; if(q>(halo>0.0?1600.0:20.0)) return vec3(0.0);
  vec2 ig=nIgn(up,h.w); if(ig.x<=0.0) return vec3(0.0); float hz=max(h.z/dens,1e-3), f=F*min(pow(hz,-slope),46.0); f*=mix(1.0,0.16+0.84*smoothstep(0.75,0.0,hz)*smoothstep(0.75,0.0,hz),uFine); float tw=1.0+(0.07+0.42*exp(-up*5.0))*sin(uNight.x*(2.4+5.5*h.w)+h.x*41.0)*(0.6+0.4*sin(uNight.x*(1.1+h.y*3.0))); float sz=1.0+0.055*log2(1.0+f*9.0); float a=exp(-0.5*q/(sz*sz)); if(halo>0.0) a+=halo*(0.011/(1.0+q*0.30)+0.0008/(1.0+q*0.012))*(1.0-smoothstep(500.0,1600.0,q)); vec3 col=nTint(fract(h.w*7.31+h.x)); col=mix(col,vec3(1.35,0.50,0.14),ig.y); return col*(f*a*ps*tw*ig.x*(1.0+3.0*ig.y))*nExt(up); }
/* the light that moves */
vec3 nWander(vec3 d, vec3 T1, vec3 T2, float ps){ if(uWan.w<=0.001) return vec3(0.0); vec3 e=d-uWan.xyz; float u=dot(e,T1), v=dot(e,T2), q=u*u+v*v, I=uWan.w, ra=length(e); float sz=1.0+0.42*I; float core=exp(-0.5*q/(sz*sz)); float gl=0.050/(1.0+q*0.07/sz)+0.0060*exp(-ra*30.0); float flood=max(I-7.0,0.0)/20.0; gl+=(flood*flood*0.9*exp(-ra*(9.0/(0.4+flood*1.6)))+flood*0.10*exp(-ra*30.0))/max(I*2.6,1.0)*3.0; return (vec3(1.0,0.92,0.78)*core*3.4+N_GOLD*gl*2.6)*I*ps*mix(nExt(max(uWan.y,0.05)),vec3(1.0),0.5); }
/* px: angular size of a pixel */
vec3 nPoints(vec3 d, vec3 T1, vec3 T2, float px, float ps, float rich, int n, float up){ if(up<0.002) return vec3(0.0); vec2 cu; float fc=nCube(d,cu); float K=clamp(1.82e-6/(px*px),0.42,4.0)*ps; vec3 c=vec3(0.0); float r=clamp(rich*26.0,0.0,1.0);
  c+=nLay(d,cu,fc,T1,T2,11.0,1.0,0.58,0.62,0.92,1.0,K,up); c+=nLay(d,cu,fc,T1,T2,23.0,2.0,0.70,0.150,0.78,0.5,K,up); if(n>2) c+=nLay(d,cu,fc,T1,T2,47.0,3.0,0.46+0.40*r,0.050,0.68,0.0,K,up); if(n>3) c+=nLay(d,cu,fc,T1,T2,97.0,4.0,0.30+0.52*r,0.0190,0.60,0.0,K,up);
  if(n>4) c+=nLay(d,cu,fc,T1,T2,193.0,5.0,0.14+0.62*r,0.0062,0.52,0.0,K,up)*smoothstep(1.3,2.8,0.00813/px); if(n>5) c+=nLay(d,cu,fc,T1,T2,389.0,6.0,0.06+0.62*r,0.0024,0.45,0.0,K,up)*smoothstep(1.3,2.8,0.00404/px); c*=(1.0-smoothstep(0.08,0.50,uNight.w+0.16*(1.0-up)))*uHoleC.w*nOpen(d);
#ifndef NIGHT_OWN_STAR
  c+=nWander(d,T1,T2,ps);
#endif
  /* a meteor */
  if(uMetA.w>0.001){ vec3 ab=uMetB.xyz-uMetA.xyz; float h=clamp(dot(d-uMetA.xyz,ab)/dot(ab,ab),0.0,1.0); vec3 e=d-(uMetA.xyz+ab*h); float u=dot(e,T1), v=dot(e,T2); c+=vec3(0.92,0.98,1.0)*exp(-0.5*(u*u+v*v)/(0.5+0.9*h))*uMetA.w*h*h*2.6*ps; } return c*uNight.y; }
#ifdef NIGHT_DERIV
vec3 nSky(vec3 d){ vec3 dx0=dFdx(d), dy0=dFdy(d); float px=sqrt(max(length(dx0)*length(dy0),1e-14)); float sh; vec3 L=nLens(d,px,sh); vec3 dx=dFdx(L), dy=dFdy(L); float lx=max(length(dx),1e-7), ly=max(length(dy),1e-7); float rich; vec3 c=nGlow(d,px,rich); if(uTurn.z<0.999&&sh>0.001) c+=nPoints(L,dx/(lx*lx*0.64),dy/(ly*ly*0.64),px,clamp(px*px/(lx*ly),0.4,3.0),rich,N_LAYERS,d.y)*sh*(1.0-uTurn.z); if(uTurn.z>0.001) c+=nTrails(d,px)*uTurn.z*sh*mix(vec3(1.0),nExt(max(d.y,0.0)),0.35)*smoothstep(-0.002,0.004,d.y); return c+nRing(d,px)+nLamp(d,px); }
/* degrees: a small upright shape with one arm raised, its feet on the waterline */
float nHer(vec2 p){ vec2 q=p; float d=9.0, e, h; vec2 a,b; /* her silhouette, limb by limb, each grown into the next */
#define N_C(ax,ay,bx,by,r) a=vec2(ax,ay); b=vec2(bx,by); h=clamp(dot(q-a,b-a)/dot(b-a,b-a),0.0,1.0); e=length(q-a-(b-a)*h)-r; h=max(0.26-abs(d-e),0.0)/0.26; d=min(d,e)-h*h*0.065;
  N_C(-0.05,2.75,0.05,2.85,0.44) N_C(0.0,3.1,0.0,4.3,0.47) N_C(-0.40,4.48,0.40,4.55,0.24) N_C(0.02,4.7,0.08,5.2,0.22) N_C(0.02,5.52,0.10,5.74,0.41) N_C(0.30,5.40,0.38,5.38,0.20)
  N_C(0.22,2.6,0.33,1.4,0.22) N_C(0.33,1.4,0.26,0.12,0.13) N_C(0.26,0.06,0.50,0.03,0.07) N_C(-0.22,2.6,-0.30,1.45,0.22) N_C(-0.30,1.45,-0.44,0.12,0.13) N_C(-0.44,0.06,-0.22,0.03,0.07)
  N_C(-0.60,4.42,-0.84,3.2,0.14) N_C(-0.84,3.2,-0.70,2.0,0.105) N_C(-0.70,1.95,-0.64,1.55,0.075) N_C(0.60,4.55,1.12,5.45,0.14) N_C(1.12,5.45,1.10,6.75,0.105) N_C(1.10,6.8,1.14,7.05,0.13) N_C(1.10,7.0,1.02,7.42,0.045) N_C(1.15,7.0,1.16,7.50,0.045) N_C(1.20,7.0,1.32,7.38,0.045) return d; }
/* all of it in one direction: sky, hills, lake with the sky in it, and her */
vec3 nWorld(vec3 d, float her, int layers){ vec3 dx=dFdx(d), dy=dFdy(d); float lx=max(length(dx),1e-7), ly=max(length(dy),1e-7), ang=sqrt(lx*ly); float dim=1.0, up=d.y; float az=atan(d.x,-d.z), el=asin(clamp(abs(up),0.0,1.0)); if(up<0.0) dim=0.24+0.76*pow(1.0+up,4.5); vec3 e=vec3(d.x,abs(d.y),d.z); vec2 hn=l_n2(vec2(az*0.31,0.37),0.0).xy; float hill=0.012+0.040*max(hn.x-0.35,0.0)+0.008*hn.y; float land=smoothstep(hill-ang*0.7,hill+ang*0.7,el); if(her>0.5){ float s=nHer(vec2(az-(her-1.0),el)*57.29578/uHerS)/57.29578*uHerS; land*=smoothstep(-ang*0.7,ang*0.7,s); } float rich; vec3 c=nGlow(e,ang,rich); if(ang<0.06){ dx.y*=up<0.0?-1.0:1.0; dy.y*=up<0.0?-1.0:1.0; vec3 t1=normalize(cross(e,vec3(0.0,1.0,1e-3))), t2=cross(t1,e); vec2 a=vec2(dot(dx,t1),dot(dx,t2)), b=vec2(dot(dy,t1),dot(dy,t2)); float m11=0.41*(a.x*a.x+b.x*b.x)+1e-9, m12=0.41*(a.x*a.y+b.x*b.y), m22=0.41*(a.y*a.y+b.y*b.y)+1e-9, det=max(m11*m22-m12*m12,1e-20); float i11=m22/det, i12=-m12/det, i22=m11/det, L1=sqrt(i11), L2=i12/L1, L3=sqrt(max(i22-L2*L2,1e-9)); c+=nPoints(e,L1*t1+L2*t2,L3*t2,ang,1.0,rich,layers,e.y)*(up<0.0?0.5:1.0)*mix(1.0,0.11,smoothstep(0.002,0.012,ang)); } c+=nRing(e,ang); return c*land*dim; }
#endif
/* a ring of light standing in the water: hit point relative to its centre */
vec3 nDoor(vec2 e, float px){ float r=length(e)/uDoor.z, a=atan(e.x,e.y); float w=max(px/uDoor.z*0.9,0.0016); float d=(r-1.0-0.004*sin(a*5.0+uNight.x*0.4))/w; float k=0.72+0.28*sin(a*2.0-uNight.x*0.23)*sin(a*3.0+uNight.x*0.31); vec3 c=vec3(1.0,0.93,0.80)*exp(-d*d)*2.6*k; float o=r-1.0; c+=N_GOLD*(exp(-abs(o)*46.0)*0.16+exp(-abs(o)*11.0)*0.030)*k; float in1=1.0-smoothstep(0.96,1.0,r); for(int i=1;i<4;i++){ float ri=1.0-0.085*float(i*i); float q=(r-ri)/(w*0.9); c+=N_GOLD*exp(-q*q)*0.16/float(i)*(0.6+0.4*sin(a*float(3+i)+uNight.x*0.2*float(i))); } c+=in1*N_GOLD*0.010*pow(r,3.0); return c*uDoor.w; }
vec3 nDoorRay(vec3 o, vec3 d, float px){ if(uDoor.w<0.002||abs(d.z)<1e-4) return vec3(0.0); float t=(uDoor.y-o.z)/d.z; if(t<=0.0) return vec3(0.0); vec3 h=o+d*t; return nDoor(vec2(h.x-uDoor.x,h.y),px*t); }
/* ---- a light in a hand ---- */
float nSegSeg(vec3 p, vec3 u, vec3 a, vec3 b){ vec3 v=b-a, w=p-a; float A=dot(u,u), B=dot(u,v), C=max(dot(v,v),1e-9), D=dot(u,w), E=dot(v,w); float s=clamp((B*E-C*D)/max(A*C-B*B,1e-9),0.0,1.0), t=clamp((B*s+E)/C,0.0,1.0); s=clamp((B*t-D)/max(A,1e-9),0.0,1.0); return length(w+u*s-v*t); }
/* how much of it a point can see past her fingers, palm, arm, head and trunk */
float nShade(vec3 p){ vec3 d=uBeam.xyz-p; float V=1.0; for(int i=0;i<9;i++){ float r=uCapA[i].w; if(r>0.0) V=min(V,smoothstep(r*0.74,r*1.18+0.0006,nSegSeg(p,d,uCapA[i].xyz,uCapB[i].xyz))); } return V; }
/* the same, asking only her hand: for her face */
float nVeil(vec3 p){ vec3 d=uBeam.xyz-p; float V=1.0; for(int i=0;i<7;i++){ float r=uCapA[i].w; if(r>0.0) V=min(V,smoothstep(r*0.55,r*1.30+0.0008,nSegSeg(p,d,uCapA[i].xyz,uCapB[i].xyz))); } return V; }
/* what hangs over the water lets the light be seen in the air, and the hand in the light. Samples lie where the light is: equal angles seen from it */
vec3 nAir(vec3 ro, vec3 rd, float D, float j){ vec3 o=uBeam.xyz-ro; float tc=dot(o,rd), Dm=max(length(o-rd*tc),0.006), ta=0.03, tb=min(D,tc+7.0); if(tb<=ta) return vec3(0.0); float a0=atan((ta-tc)/Dm), a1=atan((tb-tc)/Dm); vec3 L=vec3(0.0); for(int i=0;i<14;i++){ float th=mix(a0,a1,(float(i)+j)/14.0); vec3 p=ro+rd*(tc+Dm*tan(th)); if(p.y>0.0){ float den=exp(-p.y*0.9)*(0.50+1.0*l_n2(p.xz*0.35+p.y*0.23+uNight.x*0.01,1.0).x); float cs=dot(normalize(p-uBeam.xyz+1e-6),-rd); L+=vec3(1.0,0.70,0.36)*den*nShade(p)*(0.35+0.65*pow(max(0.5+0.5*cs,0.0),4.0)); } } return L*((a1-a0)/14.0/Dm)*uBeam.w*0.0105; }
/* the first light in thin mist without anything before it: what the lake gives back of it */
vec3 nHaze(float rho){ return mix(vec3(1.0,0.87,0.68),vec3(1.0,0.60,0.33),smoothstep(0.02,0.42,rho))*(0.0215/(rho+0.020)*exp(-rho*8.0)+0.0045*exp(-rho*3.6)); }
/* light arriving on a surface: the sky over the lake is in front of her, so everything is lit from behind */
vec3 nAmb(vec3 n){ float dw=uNight.w, e=dw*dw*(3.0-2.0*dw), ig=mix(0.22,1.0,uNight.z); vec3 c=(0.5+0.5*n.y)*vec3(0.0105,0.0128,0.0160)*ig; c+=pow(max(0.5+0.5*dot(n,vec3(0.0,0.42,-0.907)),0.0),2.0)*vec3(0.0205,0.0205,0.0198)*ig; c+=(0.5-0.5*n.y)*vec3(0.0022,0.0025,0.0028); /* the heart of the galaxy is a lamp */ c+=pow(max(0.5+0.5*dot(n,vec3(0.394,0.438,-0.808)),0.0),4.0)*vec3(0.052,0.045,0.033)*uNight.z*(1.0-uHoleB.w); c+=e*(vec3(0.05,0.075,0.12)*(0.5+0.5*n.y)+vec3(0.62,0.36,0.18)*pow(max(0.5+0.5*dot(n,vec3(0.0,0.12,-0.99)),0.0),3.0)*0.5); if(uHoleB.w>0.002) c+=N_IVORY*uHoleB.w*uHoleB.y*(0.010+0.026*uHoleB.z)*(0.05+pow(max(0.5+0.5*dot(n,vec3(0.0,0.08,-0.996)),0.0),2.0)); return c*uNight.y; }
/* a light small enough to rest on a finger */
vec3 nGem(vec3 p, vec3 n, vec3 v, float thinness){ if(uGem.w<0.001) return vec3(0.0); vec3 l=uGem.xyz-p; float d2=dot(l,l); l*=inversesqrt(d2+1e-8); float wrap=max(dot(n,l)*0.75+0.25,0.0); float through=pow(max(dot(-v,l)*0.5+0.5,0.0),3.0)*thinness; return vec3(1.0,0.72,0.40)*uGem.w*(wrap+through*2.2)/(d2+0.0011); }
#endif
`.replace('X_AG', '3.0');
