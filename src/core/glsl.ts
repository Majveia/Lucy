/**
 * Shared GLSL library. Every shader in LUCY pulls from here so that noise,
 * colour, depth reconstruction and lighting agree everywhere.
 *
 * House rules (they keep ANGLE/D3D11, Metal and Adreno happy):
 *  - inside loops use textureLod(), never texture()
 *  - constant loop bounds, early `break` is fine
 *  - no derivatives inside loops or non-uniform branches
 */

export const COMMON = /* glsl */ `
#ifndef LUCY_COMMON
#define LUCY_COMMON
#define L_PI 3.14159265359
#define L_TAU 6.28318530718
#define L_PHI 1.61803398875
#ifndef saturate
#define saturate(a) clamp(a, 0.0, 1.0)
#endif
float l_sq(float x){ return x*x; }
float l_max3(vec3 v){ return max(v.x, max(v.y, v.z)); }
float l_luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float l_remap(float v, float a, float b, float c, float d){ return c + (v-a)*(d-c)/(b-a); }
float l_remap01(float v, float a, float b){ return clamp((v-a)/(b-a), 0.0, 1.0); }
mat2 l_rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
/* interleaved gradient noise */
float l_ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/* PCG hashes: stable on every GPU, no sin() */
uvec3 l_pcg3(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 l_hash33(vec3 p){ uvec3 u=l_pcg3(uvec3(ivec3(floor(p))+ivec3(32768))); return vec3(u)*(1.0/4294967296.0); }
vec3 l_hash32(vec2 p){ return l_hash33(vec3(p, 17.0)); }
float l_hash12(vec2 p){ return l_hash33(vec3(p, 5.0)).x; }
float l_hash13(vec3 p){ return l_hash33(p).x; }
vec2 l_hash22(vec2 p){ return l_hash33(vec3(p, 9.0)).xy; }
float l_hash11(float p){ return l_hash33(vec3(p, 3.0, 7.0)).x; }
/* value-gradient noises (analytic, prefer texture noise in loops) */
float l_vnoise(vec3 x){ vec3 i=floor(x), f=x-i; f=f*f*(3.0-2.0*f);
  return mix(mix(mix(l_hash13(i),l_hash13(i+vec3(1,0,0)),f.x),mix(l_hash13(i+vec3(0,1,0)),l_hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(l_hash13(i+vec3(0,0,1)),l_hash13(i+vec3(1,0,1)),f.x),mix(l_hash13(i+vec3(0,1,1)),l_hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float l_vnoise2(vec2 x){ vec2 i=floor(x), f=x-i; f=f*f*(3.0-2.0*f);
  return mix(mix(l_hash12(i),l_hash12(i+vec2(1,0)),f.x),mix(l_hash12(i+vec2(0,1)),l_hash12(i+vec2(1,1)),f.x),f.y); }
/* octahedral normals */
vec2 l_octEnc(vec3 n){ n/=(abs(n.x)+abs(n.y)+abs(n.z)); vec2 e=n.z>=0.0?n.xy:(1.0-abs(n.yx))*vec2(n.x>=0.0?1.0:-1.0,n.y>=0.0?1.0:-1.0); return e; }
vec3 l_octDec(vec2 e){ vec3 n=vec3(e,1.0-abs(e.x)-abs(e.y)); float t=max(-n.z,0.0); n.x+=n.x>=0.0?-t:t; n.y+=n.y>=0.0?-t:t; return normalize(n); }
/* orthonormal basis (Duff et al.) */
void l_basis(vec3 n, out vec3 t, out vec3 b){ float s=n.z>=0.0?1.0:-1.0; float a=-1.0/(s+n.z); float c=n.x*n.y*a; t=vec3(1.0+s*n.x*n.x*a,s*c,-s*n.x); b=vec3(c,s+n.y*n.y*a,-n.y); }
/* colour */
vec3 l_hsv(float h, float s, float v){ vec3 k=abs(fract(h+vec3(0.0,2.0/3.0,1.0/3.0))*6.0-3.0)-1.0; return v*mix(vec3(1.0),clamp(k,0.0,1.0),s); }
vec3 l_pal(float t, vec3 a, vec3 b, vec3 c, vec3 d){ return a+b*cos(L_TAU*(c*t+d)); }
/* black-body, linear sRGB, normalised to luma ~1 (Kelvin 1000..40000) */
vec3 l_kelvin(float T){ float t=clamp(T,1000.0,40000.0)/100.0; vec3 c;
  c.r=t<=66.0?1.0:clamp(1.29293618606*pow(t-60.0,-0.1332047592),0.0,1.0);
  c.g=t<=66.0?clamp(0.39008157876*log(t)-0.63184144378,0.0,1.0):clamp(1.12989086089*pow(t-60.0,-0.0755148492),0.0,1.0);
  c.b=t>=66.0?1.0:(t<=19.0?0.0:clamp(0.54320678911*log(t-10.0)-1.19625408914,0.0,1.0));
  c=pow(c,vec3(2.2)); return c/max(l_luma(c),1e-3); }
/* spectral-ish rainbow, t in 0..1 from red to violet */
vec3 l_spectrum(float t){ vec3 c=vec3(0.0); t=clamp(t,0.0,1.0);
  c.r=smoothstep(0.60,0.10,t)+0.45*smoothstep(0.80,1.0,t); c.g=smoothstep(0.05,0.35,t)*smoothstep(0.72,0.45,t); c.b=smoothstep(0.42,0.72,t); return c; }
/* phase functions */
float l_hg(float c, float g){ float g2=g*g; return (1.0-g2)/(4.0*L_PI*pow(max(1.0+g2-2.0*g*c,1e-4),1.5)); }
float l_hgDual(float c, float g0, float g1, float w){ return mix(l_hg(c,g0),l_hg(c,g1),w); }
/* smooth min/max for SDFs */
float l_smin(float a, float b, float k){ float h=max(k-abs(a-b),0.0)/k; return min(a,b)-h*h*k*0.25; }
float l_smax(float a, float b, float k){ return -l_smin(-a,-b,k); }
/* antialiased step on a distance */
float l_aastep(float d, float w){ return clamp(0.5-d/max(w,1e-6),0.0,1.0); }
#endif
`;

/** Requires the shared uniforms (see SharedUniforms); spread `...ctx.U` into your material. */
export const SHARED_UNIFORMS = /* glsl */ `
#ifndef LUCY_SHARED
#define LUCY_SHARED
uniform float uTime;        // seconds since boot
uniform float uDt;          // frame delta
uniform float uFrame;       // frame counter
uniform vec2  uRes;         // internal render resolution in pixels
uniform vec2  uOutRes;      // canvas resolution in pixels
uniform vec3  uCam;         // camera world position
uniform vec4  uCamNF;       // near, far, tan(fov/2), aspect
uniform mat4  uViewProjJ;   // current view-projection, jittered (what rasterised this frame)
uniform mat4  uViewProj;    // current view-projection, unjittered
uniform mat4  uPrevViewProj;// previous view-projection, unjittered
uniform mat4  uInvViewProj; // inverse of the jittered view-projection
uniform mat4  uViewMat;     // world -> view
uniform mat4  uInvView;     // view -> world
uniform mat4  uProjInv;     // inverse of the jittered projection
uniform vec3  uPlayer;      // rider world position
uniform vec3  uPlayerVel;   // rider velocity, m/s
uniform vec4  uPulse[4];    // song pulses: xyz origin, w birth time (uTime units, <0 = idle)
uniform float uFlow;        // 0..1 flow state
uniform float uAwaken;      // 0..1 awakening of the current realm
uniform vec4  uRiderLight;  // rgb radiance of the light the rider carries, w range m
uniform vec4  uWind;        // xyz m/s, w gustiness
uniform vec4  uBeat;        // x kick envelope, y snare/clap env, z bar phase 0..1, w beat phase 0..1
uniform vec4  uSpectrum;    // bass, low-mid, high-mid, treble energies 0..1
uniform vec3  uSunDir;      // towards the sun/moon/key light
uniform vec3  uSunCol;      // key light radiance
uniform sampler2D tBlue;        // 128^2 blue noise, 4 independent channels
uniform sampler2D tNoise2;      // 1024^2 tileable: fbm, ridged, worley, white
uniform highp sampler3D tNoise3;// 96^3 tileable: perlin-worley, worley x1, x2, x4
uniform highp sampler3D tCurl;  // 48^3 tileable curl vectors, *2-1
#endif
`;

/** Depth helpers. Defines come from the engine (REVERSED depth when available). */
export const depthGLSL = (reversed: boolean) => /* glsl */ `
#ifndef LUCY_DEPTH
#define LUCY_DEPTH
#define LUCY_REVERSED ${reversed ? 1 : 0}
#define LUCY_FAR_Z ${reversed ? '0.0' : '1.0'}   /* gl_Position.z/w of the far plane for sky quads */
float l_ndcZ(float d){ return ${reversed ? 'd' : 'd*2.0-1.0'}; }
bool  l_isSky(float d){ return ${reversed ? 'd<=0.0' : 'd>=1.0'}; }
vec3  l_worldFromDepth(vec2 uv, float d, mat4 invVP){ vec4 p=invVP*vec4(uv*2.0-1.0,l_ndcZ(d),1.0); return p.xyz/p.w; }
vec3  l_viewFromDepth(vec2 uv, float d, mat4 invP){ vec4 p=invP*vec4(uv*2.0-1.0,l_ndcZ(d),1.0); return p.xyz/p.w; }
vec3  l_viewFromLin(vec2 uv, float z, mat4 invP){ vec4 p=invP*vec4(uv*2.0-1.0,${reversed ? '0.5' : '0.0'},1.0); vec3 v=p.xyz/p.w; return v*(z/-v.z); }
vec3  l_rayDir(vec2 uv, mat4 invVP, vec3 cam){ vec4 a=invVP*vec4(uv*2.0-1.0,${reversed ? '0.5' : '0.0'},1.0); return normalize(a.xyz/a.w-cam); }
#endif
`;

/** Physically based BRDF bits for hand written materials. */
export const BRDF = /* glsl */ `
#ifndef LUCY_BRDF
#define LUCY_BRDF
float l_D_GGX(float nh, float a){ float a2=a*a; float d=nh*nh*(a2-1.0)+1.0; return a2/(L_PI*d*d+1e-7); }
float l_V_Smith(float nv, float nl, float a){ float a2=a*a; float gv=nl*sqrt(nv*nv*(1.0-a2)+a2); float gl=nv*sqrt(nl*nl*(1.0-a2)+a2); return 0.5/(gv+gl+1e-5); }
vec3  l_F(vec3 f0, float vh){ float f=pow(1.0-vh,5.0); return f0+(1.0-f0)*f; }
float l_F1(float f0, float vh){ return f0+(1.0-f0)*pow(1.0-vh,5.0); }
float l_D_Charlie(float nh, float r){ float i=1.0/max(r,0.01); float s=sqrt(max(1.0-nh*nh,0.0)); return (2.0+i)*pow(s,i)/(2.0*L_PI); }
vec3  l_envBRDF(vec3 f0, float r, float nv){ vec4 c0=vec4(-1.0,-0.0275,-0.572,0.022), c1=vec4(1.0,0.0425,1.04,-0.04); vec4 q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; vec2 ab=vec2(-1.04,1.04)*a+q.zw; return f0*ab.x+ab.y; }
/* direct light: returns (diffuse+specular)*nl */
vec3 l_brdf(vec3 n, vec3 v, vec3 l, vec3 alb, float rough, float metal){ vec3 h=normalize(v+l); float nl=max(dot(n,l),0.0), nv=max(dot(n,v),1e-3), nh=max(dot(n,h),0.0), vh=max(dot(v,h),0.0); float a=max(rough*rough,0.002); vec3 f0=mix(vec3(0.04),alb,metal); vec3 F=l_F(f0,vh); vec3 s=F*l_D_GGX(nh,a)*l_V_Smith(nv,nl,a); return ((1.0-F)*(1.0-metal)*alb/L_PI+s)*nl; }
/* thin film iridescence tint, thickness in nm */
vec3 l_thinFilm(float cosT, float nm, float ior){ float s2=(1.0-cosT*cosT)/(ior*ior); float c=sqrt(max(1.0-s2,0.0)); float opd=2.0*ior*nm*c; vec3 ph=L_TAU*opd/vec3(650.0,532.0,450.0); return 0.5+0.5*cos(ph+L_PI); }
#endif
`;

/** Tileable noise lookups: cheap enough for raymarching. */
export const TEXNOISE = /* glsl */ `
#ifndef LUCY_TEXNOISE
#define LUCY_TEXNOISE
/* p in "noise tiles" (1.0 = one repeat of the texture) */
vec4  l_n3(vec3 p){ return textureLod(tNoise3, p, 0.0); }
vec4  l_n2(vec2 p, float lod){ return textureLod(tNoise2, p, lod); }
vec3  l_curl(vec3 p){ return textureLod(tCurl, p, 0.0).xyz*2.0-1.0; }
float l_fbm3(vec3 p){ return textureLod(tNoise3,p,0.0).r*0.55+textureLod(tNoise3,p*2.13+0.31,0.0).r*0.28+textureLod(tNoise3,p*4.41+0.73,0.0).r*0.17; }
/* temporally animated blue noise for a pixel, 4 channels in 0..1 */
vec4  l_blue(vec2 px, float frame){ vec4 b=texelFetch(tBlue, ivec2(mod(px,128.0)), 0); return fract(b+mod(frame,64.0)*vec4(0.61803398875,0.7548776662,0.5698402910,0.8191725134)); }
#endif
`;

/** Pulse ring helper: every surface can answer the rider's song. */
export const PULSE = /* glsl */ `
#ifndef LUCY_PULSE
#define LUCY_PULSE
/* returns intensity of expanding song rings at world position p. speed m/s, width m */
float l_pulse(vec3 p, float speed, float width){ float s=0.0; for(int i=0;i<4;i++){ float age=uTime-uPulse[i].w; if(uPulse[i].w<0.0||age<0.0||age>6.0) continue; float r=length(p-uPulse[i].xyz); float d=(r-age*speed)/(width*(1.0+age)); s+=exp(-d*d)*exp(-age*0.9)*smoothstep(0.0,0.08,age); } return s; }
/* irradiance of the rider's own light on a surface (hand written materials only; three.js materials get it from a real PointLight) */
vec3 l_riderGlow(vec3 p, vec3 n){ vec3 d=uPlayer+vec3(0.0,1.1,0.0)-p; float r2=dot(d,d); float w=clamp(1.0-r2/(uRiderLight.w*uRiderLight.w),0.0,1.0); return uRiderLight.rgb*(w*w/(r2+0.6))*(0.35+0.65*max(dot(n,d)/sqrt(r2+1e-4),0.0)); }
#endif
`;

export const SDF = /* glsl */ `
#ifndef LUCY_SDF
#define LUCY_SDF
float sdSphere(vec3 p,float r){return length(p)-r;}
float sdBox(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0);}
float sdBox2(vec2 p,vec2 b){vec2 q=abs(p)-b;return length(max(q,0.0))+min(max(q.x,q.y),0.0);}
float sdTorus(vec3 p,vec2 t){vec2 q=vec2(length(p.xz)-t.x,p.y);return length(q)-t.y;}
float sdCapsule(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);return length(pa-ba*h)-r;}
float sdCylinder(vec3 p,float h,float r){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h);return min(max(d.x,d.y),0.0)+length(max(d,0.0));}
float sdRing2(vec2 p,float r,float w){return abs(length(p)-r)-w;}
float sdSegment2(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0);return length(pa-ba*h);}
#endif
`;

/** Everything a hand written surface/FX shader normally wants. */
export const LIB = COMMON + SHARED_UNIFORMS + TEXNOISE + PULSE;
