import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { BACK_GLSL, RIM_GLSL } from './back';

/** Uniforms every part of the rider shares: the light that runs through the seams. */
export function riderUniforms() {
  return {
    /** x steady glow, y beat wave, z position of the song's wavefront (m from the heart), w its strength */
    uSeam: { value: new THREE.Vector4(0.4, 0.3, 9, 0) },
    /** emissive gold; the shaders scale it to the brightness of the picture (r_glow) */
    uGoldE: { value: new THREE.Vector3(1, 0.55, 0.18) },
    /** brightness of the cosmos inside the cape */
    uCosmos: { value: 1 },
    /** x speed01, y surge, z |carve|, w flash after a pulse */
    uRide: { value: new THREE.Vector4() },
    /** world to board, and where the two soles stand on it: x, z, heading, height */
    uBlade: { value: new THREE.Matrix4() }, uSole: { value: [new THREE.Vector4(0, -0.3, 2, 0), new THREE.Vector4(0, 0.3, 1.5, 0)] },
  };
}
export type RiderUniforms = ReturnType<typeof riderUniforms>;

export const RIDER_GLSL = /* glsl */ `
#ifndef RIM_N
#define RIM_N 8
#endif
${BACK_GLSL}${RIM_GLSL}
uniform vec4 uSeam; uniform vec3 uGoldE; uniform float uCosmos; uniform vec4 uRide;
const vec3 R_GOLD = vec3(1.00, 0.61, 0.215);
/* 0 by night .. 1 under a strong sun: then gold is metal and carries no light of its own */
float r_day(){ return max(r_noon(),smoothstep(3.0,8.0,dot(uSunCol,vec3(0.3333)))); }
/* what is drawn in light must stay a drawing: brighter at noon, and far away, where a hundred lines share a pixel, only the longest speak */
float r_glow(){ return mix(1.0,1.7,r_noon()); }
float r_far(float w){ return smoothstep(0.0035,0.0125,w); }
/* antialiased line: d distance, hw half width, w pixel footprint (same unit). Energy is kept when thinner than a pixel */
float r_ln(float d, float hw, float w){ float h=max(hw,w*0.5); return (1.0-smoothstep(h-w*0.5,h+w*0.5+1e-7,abs(d)))*min(1.0,hw/h); }
float r_edge(float d, float w){ return clamp(0.5+d/max(w,1e-7),0.0,1.0); }
/* light travelling outwards from the heart */
float r_seam(float fl){ float b=uBeat.w*2.7; float w1=exp(-l_sq((fl-b)/0.14)); float w2=exp(-l_sq((fl-uSeam.z)/0.22)); float n=0.62+0.76*l_n3(vec3(fl*0.9-uTime*0.22,0.31,0.72)).r; return uSeam.x*n+uSeam.y*w1+uSeam.w*w2; }
/* plain weave, p in yarns, w footprint in yarns */
float r_weave(vec2 p, float w){ vec2 f=fract(p)-0.5; bool c=mod(floor(p.x)+floor(p.y),2.0)>0.5; float a=c?f.x:f.y, b=c?f.y:f.x; float h=sqrt(max(0.0,1.0-3.4*a*a))*(0.7+0.3*cos(b*L_PI)); return (h-0.7)*(1.0-smoothstep(0.35,0.9,w)); }
/* 2/2 twill */
float r_twill(vec2 p, float w){ float d=fract((p.x+p.y)*0.5); float r=sqrt(max(0.0,1.0-l_sq(d*2.0-1.0))); float y=0.75+0.25*cos((p.x-p.y)*L_PI); return (r*y-0.6)*(1.0-smoothstep(0.35,0.9,w)); }
/* THE BAND: 2.6 cm of woven gold between two cords, on both faces. p = (along, distance from the edge) in metres, w footprint. Returns coverage, relief (m), 1 polished .. 0 old thread. From afar it is one line that never gets thinner than a pixel and a half */
vec3 r_band(vec2 p, float w){ float hw=max(0.0125,0.80*w), e=p.y-hw-0.0008, all=r_edge(hw-abs(e),w), near=1.0-smoothstep(0.0011,0.0034,w); if(all<=0.0) return vec3(0.0); float r1=r_ln(p.y-0.0032,0.0024,w), r2=r_ln(p.y-0.0232,0.0020,w), t1=(p.y-0.0032)/0.0024, t2=(p.y-0.0232)/0.0020, h=r1*0.0016*sqrt(max(0.0,1.0-t1*t1))+r2*0.0013*sqrt(max(0.0,1.0-t2*t2));
  /* a chain of lozenges in twisted thread */ float y=p.y-0.0132, x=(fract(p.x/0.0210)-0.5)*0.0210, a=abs(x)+abs(y)*1.25, in1=step(0.0066,p.y)*step(p.y,0.0202), lz=max(r_ln((a-0.0094)*0.78,0.0013,w),r_ln(max(a-0.0032,0.0)*0.78,0.0007,w)), th=0.70+0.30*cos((x*sign(y)+y)*L_TAU/0.0011)*(1.0-smoothstep(0.0003,0.0008,w)); h+=in1*(0.0009*lz*th+0.0002);
  return vec3(all,h*near,mix(0.62,max(max(r1,r2),in1*lz*th),near)); }
vec2 r_vel(vec3 c, vec3 p){ vec4 a=uPrevViewProj*vec4(c,1.0), b=uPrevViewProj*vec4(p,1.0); return clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }
`;
/** THE FACE, in the space he was sculpted in: metres that a point of the smooth mask stands out. Brow, nose, closed lids, mouth, chin: an old bronze head of a saint asleep. The same numbers in the mesh (mesh.ts, `face`) and per pixel */
export const FACE_GLSL = /* glsl */ `
float r_face(vec2 p){ float x=abs(p.x), y=p.y, h=0.0; float t=clamp((1.806-y)/0.060,0.0,1.0);
  h+=0.0062*exp(-l_sq((y-1.8085+1.9*x*x)/0.0085))*smoothstep(0.066,0.030,x); /* brow */
  h-=0.0098*exp(-l_sq((x-0.0305)/0.0165)-l_sq((y-1.7880)/0.0125)); /* socket */
  { float q=1.0-l_sq((x-0.0300)/0.0165)-l_sq((y-1.7855)/0.0098); h+=0.0078*sqrt(max(q,0.0)+1e-5)*step(0.0,q); h-=0.0016*exp(-l_sq((y-1.7790+4.5*l_sq(x-0.0300))/0.0011))*smoothstep(0.0175,0.0140,abs(x-0.0300)); } /* closed lid and its line */
  h+=0.0185*t*smoothstep(1.7365,1.7435,y)*exp(-l_sq(x/(0.0058+0.0052*t)))*smoothstep(1.826,1.800,y); h+=0.0058*exp(-l_sq((x-0.0105)/0.0050)-l_sq((y-1.7455)/0.0052)); /* nose */
  h+=0.0045*exp(-l_sq((x-0.0450)/0.0180)-l_sq((y-1.7620)/0.0150)); /* cheek */
  h+=0.0052*exp(-l_sq((y-1.7195+0.9*x*x/0.02)/0.0040)-l_sq(x/0.0190)); h+=0.0064*exp(-l_sq((y-1.7075)/0.0046)-l_sq(x/0.0165)); h-=0.0030*exp(-l_sq((y-1.7137+0.10*x)/0.0012)-l_sq(x/0.0205)); /* mouth */
  h+=0.0060*exp(-l_sq((y-1.6830)/0.0100)-l_sq(x/0.0170)); return h; }
`;
/** view space bump from a height in metres; call at top level only (derivatives) */
export const BUMP_GLSL = /* glsl */ `
vec3 r_bump(vec3 N, vec3 vp, float h, float dir){ vec3 dx=dFdx(-vp), dy=dFdy(-vp); float hx=dFdx(h), hy=dFdy(h); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1)*dir; vec3 g=sign(det)*(hx*r1+hy*r2); float lim=abs(det)*1.4; float gl=length(g); g*=min(1.0,lim/max(gl,1e-12)); return normalize(abs(det)*N-g); }
`;

/** Rider materials: the lamp he carries lights the world; on himself, a hand's breadth away, it would drown everything, so there it is even and low; lets the shader set coat and sheen per pixel, writes true velocity. */
export function finish(mat: THREE.Material, o: { lights?: string; vel?: string; key: string }) {
  const before = mat.onBeforeCompile, k0 = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (s: any, r: any) {
    before.call(mat, s, r);
    const soft = (THREE.ShaderChunk as any).lights_pars_begin.replace('1.0 / max( pow( lightDistance, decayExponent ), 0.01 )', 'mix( 0.5, 1.0, smoothstep( 1.5, 4.0, lightDistance ) ) * ( lightDistance * lightDistance + 0.25 ) / pow2( lightDistance * lightDistance + 1.9 )');
    s.fragmentShader = s.fragmentShader.replace('#include <lights_pars_begin>', soft);
    if (o.lights) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${o.lights}`);
    if (o.vel) s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${o.vel}`);
  };
  mat.customProgramCacheKey = () => k0.call(mat) + o.key; return mat;
}
/** Depth-only twin for the shadow passes: same vertex work, nothing else. `body` must assign `transformed`. */
export function depthTwin(U: SharedUniforms, uniforms: Record<string, { value: any }>, pars: string, body: string, key: string, side: THREE.Side = THREE.FrontSide) {
  const m = new THREE.MeshDepthMaterial(); m.side = side;
  m.onBeforeCompile = (s: any) => { for (const k in U) if (!(k in s.uniforms)) s.uniforms[k] = (U as any)[k]; Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('void main() {', `#include <lucy_lib>\n${pars}\nvoid main() {`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${body}`); };
  m.customProgramCacheKey = () => 'riderDepth' + key; return m;
}
