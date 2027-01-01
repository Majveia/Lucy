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
/* harag: a three strand interlace between cords. p=(along, distance from the hem) in metres. returns coverage, relief */
vec2 r_harag(vec2 p, float w, float k){
  p/=k; w/=k; float c=max(r_ln(p.y-0.0062,0.0012,w),max(r_ln(p.y-0.0350,0.0012,w),0.8*r_ln(p.y-0.0392,0.0005,w))); vec2 r=vec2(c,c*0.9);
  float y=p.y-0.0206, P=0.036, A=0.0086, best=0.0; vec2 s=vec2(0.0);
  for(int i=0;i<3;i++){ float ph=L_TAU*p.x/P+float(i)*L_TAU/3.0; float dy=A*L_TAU/P*cos(ph); float d=(y-A*sin(ph))/sqrt(1.0+dy*dy); float z=0.55+0.45*sin(2.0*ph+0.6); float g=r_ln(d,0.0030,w)*z; if(g>best){ best=g; s=vec2(r_ln(d,0.0020,w),(0.4+0.6*z)*sqrt(max(0.0,1.0-l_sq(d/0.0021)))); } }
  float q=abs(fract(p.x/P*3.0+0.25)-0.5)*P/3.0; float dot1=r_ln(length(vec2(q,abs(y)-0.0118)),0.0011,w); s=max(s,vec2(dot1,dot1*0.8)); return max(r,s); }
/* THE BORDER of the mantle, 7 cm: two bevelled rails of gold, between them a chain of lozenges woven in gold thread, as on a festive shawl. p = (along, distance from the edge) in metres, w footprint.
   returns coverage, relief (m), and 1 where it is polished metal .. 0 where it is old thread. From far away it is one band */
vec3 r_border(vec2 p, float w){
  float e=p.y, far=smoothstep(0.0045,0.0130,w); if(e>0.076||e<0.0) return vec3(0.0); float t1=(e-0.0085)/0.0062, t2=(e-0.0615)/0.0046, r1=r_ln(e-0.0085,0.0062,w), r2=r_ln(e-0.0615,0.0046,w), r3=0.9*r_ln(e-0.0705,0.0008,w); float rail=max(max(r1,r2),r3), h=r1*0.0030*sqrt(max(0.0,1.0-t1*t1))+r2*0.0024*sqrt(max(0.0,1.0-t2*t2));
  const float Q=0.046; float x=(fract(p.x/Q)-0.5)*Q, y=e-0.0358, a=abs(x)+abs(y)*1.15, b=(Q*0.5-abs(x))+abs(y)*1.15, in1=smoothstep(0.0150,0.0165,e)*smoothstep(0.0565,0.0550,e); float loz=max(r_ln((a-0.0205)*0.72,0.0021,w),r_ln((a-0.0125)*0.72,0.0011,w)); loz=max(loz,r_ln(max(a-0.0050,0.0)*0.72,0.0006,w)); loz=max(loz,r_ln((abs(y)-0.0165),0.0009,w)*0.9);
  loz=max(loz,r_ln(max(b-0.0060,0.0)*0.72,0.0006,w)); float th=(0.72+0.28*cos((x+y)*L_TAU/0.0013))*(1.0-smoothstep(0.0003,0.0009,w))+smoothstep(0.0003,0.0009,w)*0.86; float field=in1*mix(loz*th,0.50,far); h+=field*0.0007; return vec3(max(rail,field),h,mix(rail,0.75*rail+0.10,far)); }
vec2 r_vel(vec3 c, vec3 p){ vec4 a=uPrevViewProj*vec4(c,1.0), b=uPrevViewProj*vec4(p,1.0); return clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }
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
