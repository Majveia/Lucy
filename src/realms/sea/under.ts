import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { SUN_SHADOW_GLSL, sunShadowUniforms } from '../../core/scene-kit';
import type { AerialSpec, VolumeSpec } from '../../core/post-types';
import { PANO_GLSL, type Sky } from './sky';
import { LAYOUT_GLSL } from './layout';

/** Air and water as media: horizon haze, sea smoke, the wall of the storm, moon shafts; below the skin blue-black water with god rays. The line between the two is decided per pixel. */
export const WATER_GLSL = /* glsl */ `
uniform vec4 uWl; /* water height at the camera, slope xz, camera depth */ uniform vec4 uSea; /* haze, storm, mist, glow of the deep */ uniform vec3 uMoonE,uBolt;
bool inWater(vec3 ro, vec3 rd){ vec3 f=-vec3(uViewMat[0].z,uViewMat[1].z,uViewMat[2].z); vec3 q=rd*(uCamNF.x/max(dot(rd,f),0.05)); return ro.y+q.y<uWl.x+dot(uWl.yz,q.xz); }
float lineDist(vec3 ro, vec3 rd){ vec3 f=-vec3(uViewMat[0].z,uViewMat[1].z,uViewMat[2].z); vec3 q=rd*(uCamNF.x/max(dot(rd,f),0.05)); return ro.y+q.y-uWl.x-dot(uWl.yz,q.xz); }
#define SIG vec3(0.074,0.027,0.019)
vec3 deepCol(vec3 rd, float y){ float up=rd.y*0.5+0.5; vec3 c=mix(vec3(0.00008,0.0007,0.0024),vec3(0.0012,0.0105,0.0235),up*up*up)*exp(min(y,0.0)*0.016); vec3 M=normalize(vec3(uMoonD.x,1.15,uMoonD.z)); c+=vec3(0.006,0.034,0.052)*pow(max(dot(rd,M),0.0),7.0)*exp(min(y,0.0)*0.02); return c*(0.35+0.65*uMoonE.g*0.7); }
`;
export function makeAerial(sky: Sky, w: Record<string, { value: any }>): AerialSpec {
  return { glsl: LAYOUT_GLSL + PANO_GLSL + WATER_GLSL + /* glsl */ `
vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){
  float ld=uWl.w<4.0?lineDist(ro,rd):(ro.y<uWl.x?-1.0:1.0); if(ld<0.0){ if(sky) d=4000.0; vec3 T=exp(-SIG*min(d,900.0)); c=c*T+deepCol(rd,ro.y)*(1.0-T); if(ld>-0.0035) c*=0.35+0.65*smoothstep(0.0,-0.0035,ld); return c; }
  if(!sky){ float h=max(w.y,0.0); float t=1.0-exp(-pow(d/uSea.x,1.35)*exp(-h*0.0016)); vec3 f=normalize(vec3(rd.x,0.030,rd.z)); vec4 e=skyEnv(f,3.0); float g=exp(-max(length(normalize(rd.xz)-normalize(uMoonD.xz))-0.05,0.0)*5.0); c=mix(c,e.rgb*(0.80+0.25*g),t); }
  if(ld<0.004) c=mix(c*1.25+vec3(0.01,0.02,0.025),c,smoothstep(0.0,0.004,ld)); return c; }`, uniforms: { ...sky.uniforms, ...w } };
}
export function makeVolume(ctx: Ctx, sky: Sky, sun: any, w: Record<string, { value: any }>): VolumeSpec {
  const N = [12, 14, 18, 24, 36][ctx.quality.level];
  return { scale: 0.5, temporal: 0.93, glsl: SUN_SHADOW_GLSL + LAYOUT_GLSL + PANO_GLSL + WATER_GLSL + /* glsl */ `
float shaft(vec3 p){ vec3 M=normalize(vec3(uMoonD.x*0.75,1.0,uMoonD.z*0.75)); vec2 q=p.xz-M.xz/M.y*p.y; float a=l_n2(q*0.0085+vec2(uTime*0.0021,0.0),1.0).g, b=l_n2(q*0.023-vec2(0.0,uTime*0.0033),1.0).g; return smoothstep(0.55,1.35,a+b*0.75); }
void volume(vec3 ro, vec3 rd, float tMax, vec4 b, vec2 uv, out vec3 L, out float T, out float dist){ L=vec3(0.0); T=1.0; dist=60.0; bool wet=uWl.w<4.0?inWater(ro,rd):ro.y<uWl.x;
  if(wet){ float m=min(tMax,150.0), t=0.0; float ph=0.25+2.4*pow(max(dot(rd,normalize(vec3(uMoonD.x,1.15,uMoonD.z)))*0.5+0.5,0.0),5.0); vec3 acc=vec3(0.0); for(int i=0;i<${N};i++){ float a=(float(i)+b.x)/float(${N}); t=m*a*a; float dt=m*2.0*a/float(${N}); vec3 p=ro+rd*t; float s=shaft(p)*exp(min(p.y,0.0)*0.030); acc+=exp(-SIG*(t-min(p.y,0.0)*0.6))*s*dt; } L=acc*vec3(0.12,0.42,0.56)*0.0058*ph*uMoonE; dist=m*0.4; return; }
  float mu=dot(rd,uMoonD.xyz); float ph=(l_hg(mu,0.72)*0.75+l_hg(mu,0.2)*0.4); vec3 amb=skyEnv(vec3(0.0,1.0,0.0),5.0).rgb*1.2, mc=uMoonE*0.95*mix(vec3(0.62,0.86,1.22),vec3(1.0),smoothstep(0.80,0.99,mu));
  /* sea smoke near the camera */
  float m=min(tMax,420.0), md=0.0; if(uSea.z>0.0){ float pr=0.0; for(int i=0;i<${N};i++){ float a=(float(i)+b.x)/float(${N}), t=m*a*a, dt=m*2.0*a/float(${N}); vec3 p=ro+rd*t; float h=max(p.y+1.5,0.0); if(h>46.0) continue; vec4 n=l_n3(vec3(p.x,p.y*2.2,p.z)*0.0052+vec3(uTime*0.0024,uTime*0.0011,0.0)); vec4 n2=l_n3(vec3(p.x,p.y*1.8,p.z)*0.021+vec3(uTime*0.007,0.0,0.0)); float de=uSea.z*exp(-h*0.16)*smoothstep(0.40,0.95,n.r+0.35*n2.g); if(de<1e-5) continue; float st=exp(-de*dt); L+=T*(1.0-st)*(mc*ph*l_sunShadow(p)*1.6+amb); T*=st; md+=t*(1.0-st); pr+=1.0-st; } if(pr>0.0) dist=md/pr; }
  /* the wall of the storm: a ring of cloud 430..700 m from the heart */
  float near=uSea.y*smoothstep(1900.0,1000.0,distance(ro.xz,uHeartP.xy)); if(near>0.0){ vec2 o=ro.xz-uHeartP.xy, r=rd.xz; float A=dot(r,r), B=dot(o,r); vec2 R=vec2(430.0,760.0); float C1=dot(o,o)-R.y*R.y, h1=B*B-A*C1; if(h1>0.0&&A>1e-6){ h1=sqrt(h1); float t0=max((-B-h1)/A,0.0), t1=min((-B+h1)/A,tMax); if(rd.y>0.002) t1=min(t1,(260.0-ro.y)/rd.y); if(t1>t0){ float dt=(t1-t0)/float(${N}); for(int i=0;i<${N};i++){ float t=t0+(float(i)+b.y)*dt; vec3 p=ro+rd*t; vec2 q=p.xz-uHeartP.xy; float rr=length(q); if(rr<R.x) continue; float an=atan(q.y,q.x)+uTime*0.010+420.0/rr*0.35; vec3 s=vec3(an*2.2,p.y*0.0045-uTime*0.006,rr*0.0040); vec4 n=l_n3(s), n2=l_n3(s*vec3(3.0,3.1,3.3)+0.37); float pf=smoothstep(430.0,520.0,rr)*smoothstep(760.0,600.0,rr); float gap=1.0-0.93*exp(-l_sq(dot(q,uAx.zw)/150.0)); float de=near*0.0105*gap*pf*smoothstep(0.50,0.92,n.r+0.34*n2.g-0.14+0.12*pf)*smoothstep(260.0,60.0,p.y+n.g*60.0); if(de<1e-5) continue; float st=exp(-de*dt); float l2=0.35+0.65*exp(-3.0*n2.r*n.r); L+=T*(1.0-st)*(mc*ph*l2*l2*1.15+amb*1.1+vec3(1.0,0.66,0.46)*uBolt.x*0.10*n.g); T*=st; if(T<0.02) break; } } } }
}`, uniforms: { ...sky.uniforms, ...sunShadowUniforms(sun), ...w } };
}
export const mediaUniforms = () => ({ uWl: { value: new THREE.Vector4(0, 0, 0, 9) }, uSea: { value: new THREE.Vector4(9000, 1, 0.004, 0) } });
