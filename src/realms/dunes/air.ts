import { LIGHT_GLSL } from './glsl';
import { SKY_BASE } from './sky';
/** The low dust: a thin bright skin on the sand, a soft body above it, shafts wherever a giant stands in the sun. */
export const volumeGlsl = (steps: number) => LIGHT_GLSL + /* glsl */ `
uniform vec4 uCh, uAir; /* density, reach, storm flash, _ */
void volume(vec3 ro, vec3 rd, float tMax, vec4 b, vec2 uv, out vec3 L, out float T, out float dist){
  L=vec3(0.0); T=1.0; dist=tMax; float tm=min(tMax,uAir.y); vec3 sd=vec3(0.0,uGs.y,-uGs.x); float cs=dot(rd,sd); float ph=l_hg(cs,0.80)*0.17+l_hg(cs,0.40)*0.42; vec3 am=(texelFetch(tAmb,ivec2(0,0),0).rgb*0.45+mix(texelFetch(tAmb,ivec2(2,0),0).rgb,texelFetch(tAmb,ivec2(1,0),0).rgb,0.5-0.5*rd.z)*0.55)*0.24*vec3(1.0,0.84,0.72); float phm=l_hg(dot(rd,uMoonD),0.6)*0.9+0.04; float ws=0.0, wd=0.0, t0=0.0;
  for(int i=0;i<${steps};i++){ float a=(float(i)+1.0)/float(${steps}); float t1=tm*a*a*(0.35+0.65*a); float dt=t1-t0; float t=t0+dt*b.x; t0=t1; vec3 p=ro+rd*t; vec4 tt=terTx(p.xz); float h=max(p.y-tt.z,0.0); if(h>210.0) continue; float hv=max(p.y+36.0,0.0); float n=l_n3(vec3(p.xz*0.0062,h*0.013).xzy+vec3(uTime*0.0125,0.0,uTime*0.018)).x; float n2=l_n3(vec3(p.xz*0.0021,h*0.004).xzy+vec3(uTime*0.004,0.1,uTime*0.006)).y; float d=uAir.x*(exp(-h*0.30)*1.5*smoothstep(0.36,0.75,n)+exp(-h*0.055)*(0.30+1.0*smoothstep(0.30,0.72,n))+0.26*exp(-hv*0.0135)*(0.5+n2)); d*=smoothstep(0.0,6.0,t);
    float s=0.0; if(uGs.z>0.5){ s=1.0-smoothstep(-1.0,2.0+tt.y*0.008,tt.w-p.y); if(s>0.01) s*=giantSh1(p); } vec3 S=uSunC*s*ph+am+uMoonC*uNight*phm*0.35; S+=vec3(1.0,0.48,0.14)*uCh.w*exp(-h*0.11)*0.045*smoothstep(uCh.z,uCh.z-70.0,length(p.xz-vec2(0.0,-355.0)))*(0.6+0.6*uBeat.x); float st=exp(-d*dt); float w=T*(1.0-st); L+=S*w; wd+=t*w; ws+=w; T*=st; if(T<0.02) break; }
  if(ws>1e-4) dist=wd/ws; }`;
export const AERIAL = SKY_BASE + /* glsl */ `vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ if(sky) return c; vec4 a=atmAerial(vUv,d); c=c*a.a+a.rgb*uDay.x; float k=1.0-exp(-max(d-900.0,0.0)*0.00021*exp(-max(w.y,0.0)*0.0042)); vec3 h=skyBase(normalize(vec3(rd.x,max(rd.y,0.012),rd.z))); return mix(c,h*0.94,k*0.94); }`;
