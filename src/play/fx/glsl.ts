import * as THREE from 'three';

/**
 * The vocabulary shared by everything that is made of thread and cut light: hairlines that never fall under a pixel
 * (missing width is paid in brightness), pixel-sized stars, the rose, and the string on which the sparks hang.
 */
/** how fast the skin of the song travels in each realm */
const SONG: Record<string, number> = { deep: 124, dunes: 92, sea: 78, between: 340 };
export function shareSong(U: any, id?: string) { U.uSongV ??= { value: 46 }; if (id) U.uSongV.value = SONG[id] ?? 46; }

export const T_GLSL = /* glsl */ `
#ifndef LUCY_T
#define LUCY_T
uniform float uSongV;  /* m/s: the skin of the song, always a little ahead of the wave the world shows */
#define T_SONG uSongV
const vec3 T_GOLD=vec3(1.0,0.60,0.22), T_COOL=vec3(0.74,0.87,1.0);
/* pixels per metre at view depth w */
float t_ppm(float w){ return uRes.y/(2.0*uCamNF.z*max(w,0.02)); }
/* d = distance from the middle in pixels, w = true width in pixels */
float t_hair(float d, float w){ float s=max(w*0.5,0.64); return exp(-d*d/(s*s))*min(1.0,w*0.88); }
/* half width of the geometry that carries such a line */
float t_half(float w){ return max(w*0.5,0.64)*2.3; }
/* pushes a line vertex sideways on the screen; a, b = clip positions of this point and of a neighbour along the line, d in pixels */
vec4 t_push(vec4 a, vec4 b, float d){ vec2 e=(b.xy/max(b.w,1e-3)-a.xy/max(a.w,1e-3))*uRes; float l=length(e); vec2 n=l>1e-4?vec2(-e.y,e.x)/l:vec2(0.0,1.0); a.xy+=n*d*2.0/uRes*a.w; return a; }
/* a star the eye believes: a core of one pixel, four hairline spikes and four short ones. p in pixels, L = length of the spikes */
float t_star(vec2 p, float L){ vec2 q=abs(p); float s=exp(-dot(p,p)*1.9); float a=exp(-q.x*q.x*2.6)*exp(-q.y/(L*0.30+0.2))+exp(-q.y*q.y*2.6)*exp(-q.x/(L*0.30+0.2)); vec2 r=abs(vec2(p.x+p.y,p.x-p.y))*0.7071; float b=exp(-r.x*r.x*3.0)*exp(-r.y/(L*0.12+0.1))+exp(-r.y*r.y*3.0)*exp(-r.x/(L*0.12+0.1)); return s+(a*0.42+b*0.16)*smoothstep(1.0,6.0,L); }
/* the rose: rings, eight petals and their echoes. returns a line pattern; g = pixels per unit of p */
float t_line(float d, float g, float w){ return exp(-l_sq(d*g/w)); }
/* seconds since the song's skin passed p, and how strong it still is there */
float t_song(vec3 p, out vec3 dir, out float since){ float g=0.0; dir=vec3(0.0); since=9.0; for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; if(uPulse[i].w<0.0||a<0.0||a>5.0) continue; vec3 r=p-uPulse[i].xyz; float l=length(r), x=a-l/T_SONG; if(x<0.0) continue; float k=exp(-x*3.2)*exp(-l*0.012); g+=k; dir+=r/max(l,1.0)*k; since=min(since,x); } return g; }
#endif
`;

/** how bright the picture is right beside a place on the screen: gold light always stands a little above it */
export const BESIDE = /* glsl */ `uniform sampler2D tPrev; float t_lum(vec4 q, float px){ vec2 u=q.xy/max(q.w,1e-3)*0.5+0.5, d=vec2(0.0,px)/uRes; float a=l_luma(textureLod(tPrev,clamp(u+d,0.0,1.0),0.0).rgb), b=l_luma(textureLod(tPrev,clamp(u-d,0.0,1.0),0.0).rgb); return min(a,b); }
float beside(vec4 q, float px){ return clamp(t_lum(q,px)*1.9,1.0,5.0); }
/* a line of light by night, of gold leaf by day: x is its strength, bs what beside() says. rgb is premultiplied, a covers */
vec4 leaf(vec3 c, float x, float bs){ float day=smoothstep(1.15,2.3,bs); vec3 n=c*x; float cn=min(1.0,l_max3(n)*0.75)*0.92, cd=min(1.0,x*0.85); vec3 g=c/max(l_max3(c),1e-3); g*=g*0.35+0.65; return vec4(mix(n,g*(bs*0.62)*cd,day),mix(cn,cd,day)); }`;

/** The string: gems, thread and stars all ask this function where they are, so that they move as one body. */
export const STRING_GLSL = /* glsl */ `
uniform vec4 uPl[6];            /* the last plucks: metres along the path, time, strength, path */
uniform highp sampler2D tS;     /* per stone: (time taken | -1 | -100 long ago, chain, direction, strength), (where it was, seen from the rider) */
uniform vec3 uUp,uFw,uHalo;     /* the rider's frame */
vec4 t_state(float i){ int k=int(i+0.5); return texelFetch(tS,ivec2(k&255,(k>>8)*2),0); }
vec3 t_from(float i){ int k=int(i+0.5); return texelFetch(tS,ivec2(k&255,(k>>8)*2+1),0).xyz; }
/* p on the rest curve (its weight is already in it), T its tangent, s metres along it, x 0..1 between two knots of the web */
vec3 t_string(vec3 p, vec3 T, float s, float path, float x, out float glow){
  float sag=4.0*x*(1.0-x); vec3 o=vec3(0.0); glow=0.0; float wl=length(uWind.xyz); vec3 wd=uWind.xyz/(1.0+wl*0.35);
  vec2 n=textureLod(tNoise2,vec2(s*0.0021-uTime*0.011,path*0.37+uTime*0.007),0.0).rg-0.5;
  o+=wd*(0.05+0.42*n.x)*(0.25+0.75*sag); o.y+=(0.42*n.y+0.05*sin(uTime*1.1+s*0.17))*(0.3+0.7*sag);
  vec3 to=uPlayer+vec3(0.0,0.9,0.0)-p; float d=length(to); o+=to/max(d,0.3)*(0.38*smoothstep(16.0,4.0,d)*smoothstep(0.1,2.6,d));
  vec3 side=cross(T,vec3(0.02,1.0,0.03)); side/=max(length(side),1e-3);
  for(int i=0;i<6;i++){ vec4 q=uPl[i]; float a=uTime-q.y; if(q.z<=0.0||a<0.0||a>3.2||abs(q.w-path)>0.5) continue; float x=abs(s-q.x)-64.0*a, e=exp(-x*x*0.020)*exp(-a*1.45), near=exp(-abs(s-q.x)*0.15)*exp(-a*3.4); vec3 dir=mix(vec3(0.0,1.0,0.0),side,0.40+0.35*sin(q.y*7.0)); o+=dir*q.z*(e*sin(x*1.10)+near*sin(a*50.0))*(0.30+0.70*sag); glow+=q.z*(e*1.7+near*1.2); }
  vec3 sd; float since; float g=t_song(p,sd,since); o+=sd*0.26*sin(since*23.0)*(0.35+0.65*sag); glow+=g*1.5; return p+o; }
/* where a stone is. On a chain or on silk it hangs below its knot and swings; elsewhere it lies on the string. axis = its long axis */
uniform float uHang;
vec3 t_stone(vec3 p, vec4 tan, vec4 dat, float size, out vec3 axis, out float glow){ vec3 k=t_string(p,tan.xyz,dat.x,dat.y,tan.w,glow); axis=tan.xyz; if(uHang>0.0){ float a=uTime*1.25+dat.w*43.0; axis=normalize(vec3(0.08*sin(a)+0.14*glow*sin(uTime*9.0+dat.w*9.0),1.0,0.08*cos(a*0.83))); k-=axis*(0.10+uHang*size); } else k.y+=0.06*sin(uTime*1.1+dat.w*50.0); return k; }
/* a breath of light that wanders along the string in the direction of travel: clear in front, a long tail behind */
float t_guide(float s, float path){ const float G=130.0; float q=fract((uTime*34.0-s)/G+path*0.37)*G; return exp(-q/8.0)*smoothstep(0.0,1.5,q); }
/* a gathered stone hesitates, snaps to the rider, swirls once around him and pours into the halo */
vec3 t_orbit(vec3 rel, float a, float chain){ float u=clamp(a/0.68,0.0,1.0); vec3 r=normalize(cross(uFw,uUp)); float hx=dot(rel,r), hf=dot(rel,uFw); float a0=atan(hx,hf+1e-3), w=hx>=0.0?1.0:-1.0; float ang=a0+w*u*u*(3.0-2.0*u)*6.9;
  float R=mix(1.35+0.022*min(chain,40.0),0.24,smoothstep(0.30,0.98,u)); vec3 orb=uPlayer+(uFw*cos(ang)+r*sin(ang))*R+uUp*mix(0.55,1.62,smoothstep(0.05,0.9,u)); orb=mix(orb,uHalo,smoothstep(0.72,1.0,u)); float k=smoothstep(0.06,0.34,u); return mix(uPlayer+rel*(1.0+0.10*sin(min(u/0.10,1.0)*3.1416)),orb,k); }
/* the longer the chain, the hotter the light */
vec3 t_heat(float chain, vec3 base){ float k=clamp(chain/36.0,0.0,1.0); /* from gold to white gold, never blue */ return mix(base/max(l_max3(base),1e-3),l_kelvin(mix(2700.0,5200.0,k*k)),0.25+0.45*k); }
`;

/** The realm's prefiltered light (a cube with mips), read inside hand written materials. */
export const ENV_GLSL = /* glsl */ `
uniform samplerCube tEnv; uniform vec2 uEnv; /* intensity, last mip */
vec3 t_env(vec3 d, float rough){ return min(textureLod(tEnv,d,uEnv.y*rough*(2.0-rough)).rgb*uEnv.x,vec3(400.0)); }
/* the lamps on a jeweller's bench: three thin rings of light, so that a facet has something to show in a black world */
vec3 t_lamps(vec3 d){ float a=dot(d,vec3(0.307,0.921,0.239)), b=dot(d,vec3(-0.795,0.348,0.497)), c=dot(d,vec3(0.549,0.100,-0.830)); return vec3(1.0,0.92,0.80)*exp(-l_sq((a-0.60)*24.0))*3.0+vec3(0.55,0.76,1.0)*exp(-l_sq((b-0.34)*30.0))*2.4+vec3(1.0,0.66,0.34)*exp(-l_sq((c-0.80)*34.0))*2.8; }
`;
/** uniforms for ENV_GLSL; follows re-baked environments without being told */
export function envUniforms(scene: () => THREE.Scene | null | undefined) {
  const k = new THREE.Vector2();
  return {
    tEnv: { get value() { const e = scene()?.environment as any; return e?.isCubeTexture ? e : null; }, set value(_v) {} },
    uEnv: { get value() { const s = scene(), e = s?.environment as any; return e?.isCubeTexture ? k.set(s!.environmentIntensity ?? 1, Math.max(0, (e.mipmaps?.length ?? 1) - 1)) : k.set(0, 0); }, set value(_v) {} },
  };
}
/** the opaque world behind the glass: linear view distance and the last finished frame */
export const depthUniform = (ctx: any) => ({ get value() { return ctx.pipeline?.lin?.texture ?? null; }, set value(_v: any) {} });
export const frameUniform = (ctx: any) => ({ get value() { return ctx.pipeline?.taa?.read?.texture ?? null; }, set value(_v: any) {} });
