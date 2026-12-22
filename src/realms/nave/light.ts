import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { BAY, HW, ZW, ZX0, ZX1, ZC, ZE, AX, CLR, AWN, ROSE, LAN, SUN_A_ELEV, sunA, sunB, TILES, LAYERS } from './gen/plan';
import { ROSER } from './gen/modules';
import { FLOOR_X, FLOOR_Z0, FLOOR_LZ } from './gen/build';
import { loadBytes } from '../../core/bytes';

export const g1 = (x: number) => { const s = x.toFixed(5); return s; };
const v3 = (a: readonly number[]) => `vec3(${a.map(g1).join(',')})`;

/**
 * One light model for stone, floor, glass, air, cloth, dust and rider.
 * Sets: 0 windows (cold), 1 candles, 2 columns, 3 ribs, 4 rose. All of them path traced (tools/nave), mixed here per pixel.
 * The two suns stay analytic: their colour is looked up in the windows they pass through, so every pane throws its own picture.
 */
export const NAVE_LIB = /* glsl */ `
#ifndef NAVE_LIB
#define NAVE_LIB
const vec3 N_SA=${v3(sunA)}; const vec3 N_SB=${v3(sunB)};
const float N_BAY=${g1(BAY)}, N_ZW=${g1(ZW)}, N_ZX0=${g1(ZX0)}, N_ZX1=${g1(ZX1)}, N_ZC=${g1(ZC)}, N_ZE=${g1(ZE)}, N_ZG=${g1(ROSE.z)}, N_RY=${g1(ROSE.y)}, N_RR=${g1(ROSE.r)}, N_XG=${g1(HW + CLR.glass)}, N_XA=${g1(AX + AWN.glass)}, N_TA=${g1(Math.tan(SUN_A_ELEV))};
uniform highp sampler2DArray tGlass; uniform sampler2D tRose; uniform vec4 uRoseRot;
uniform vec3 uSunA, uSunB, uGlow, uRoseGlow, uColC, uRibC;
uniform vec4 uKa; /* day, candle front z, column front z, column level */
uniform vec4 uKb; /* ribs, projector, petals, club */
uniform vec4 uClock; /* beat phase, bar phase, kick, beats */
vec2 n_rot2(vec2 q,float a){ float c=cos(a),s=sin(a); return vec2(c*q.x-s*q.y,s*q.x+c*q.y); }
vec2 n_spin(vec2 q){ float r=length(q)*N_RR; float a=r<${g1(ROSER[0])}?0.0:(r<${g1(ROSER[1])}?uRoseRot.x:(r<${g1(ROSER[2])}?uRoseRot.y:(r<${g1(ROSER[3])}?uRoseRot.z:uRoseRot.w))); return n_rot2(q,-a); }
vec3 n_rose(vec2 q,float lod){ q=n_spin(q); vec3 c=textureLod(tRose,vec2(q.x,-q.y)*0.5+0.5,lod).rgb; return c*c; }
vec3 n_tile(vec3 t,float lod){ vec3 c=textureLod(tGlass,vec3(t.x,1.0-t.y,t.z),lod).rgb; return c*c; }
/* which window is at (y,z) of a long wall: tile uv and layer. kind 0 clerestory, 1 aisle */
bool n_win(float y,float z,float s,float kind,out vec3 t){ float f,k; t=vec3(0.0); if(z>N_ZX0&&z<N_ZW){ f=(N_ZW-z)/N_BAY; k=floor(f); } else if(z<N_ZX1&&z>N_ZC){ f=(N_ZX1-z)/N_BAY; k=floor(f)+13.0; } else return false;
  float a=kind<0.5?${g1(CLR.a)}:${g1(AWN.a)}, y0=kind<0.5?${g1(CLR.sill)}:${g1(AWN.sill)}, h=kind<0.5?${g1(CLR.spring + CLR.rise - CLR.sill)}:${g1(AWN.spring + AWN.rise - AWN.sill)}; float ks=kind<0.5?k:k+3.0, sd=kind<0.5?s:-s;
  t=vec3(0.5-s*(fract(f)-0.5)*N_BAY/(2.0*a),(y-y0)/h,mod(ks*5.0+(sd>0.0?0.0:7.0),${g1(TILES)})); return true; }
/* the five lancets below a rose: x across, y up, in the plane of the end wall */
bool n_lan(vec2 q,out vec3 t){ float i=floor(q.x/${g1(LAN.step)}+0.5); float u=(q.x-i*${g1(LAN.step)})/${g1(LAN.a)}; float v=(q.y-${g1(LAN.sill)})/${g1(LAN.spring + LAN.rise - LAN.sill)}; float j=i+2.0; t=vec3((u*0.5+0.5)*0.5+(mod(j,2.0)>0.5?0.5:0.0),v,${g1(TILES)}+floor(j*0.5+0.01)); return abs(i)<2.5&&abs(u)<1.0&&v>0.0&&v<1.0; }
/* golden star behind the rose. Its light carries the picture of the glass down the whole nave */
vec3 n_sunA(vec3 p,float extra){ float dz=p.z-N_ZG; if(dz<0.0) return vec3(0.0); vec2 q=vec2(p.x,p.y+dz*N_TA); vec2 r=(q-vec2(0.0,N_RY))/N_RR; float b=dz*0.0008+extra; if(dot(r,r)<1.12) return n_rose(r,log2(max(1.0,b/0.0117)))*uSunA; vec3 t; if(q.y<26.0&&n_lan(q,t)) return n_tile(t,log2(max(1.0,b/0.013)))*uSunA; return vec3(0.0); }
/* cold star over the right shoulder */
vec3 n_sunB(vec3 p,float extra){ bool ai=p.x>13.4; float k=((ai?N_XA:N_XG)-p.x)/N_SB.x; if(k<=0.0||p.x<-14.2) return vec3(0.0); vec3 q=p+N_SB*k, t; if(!n_win(q.y,q.z,1.0,ai?1.0:0.0,t)||t.y<0.0||t.y>1.0||abs(t.x-0.5)>0.5) return vec3(0.0); return n_tile(t,log2(max(1.0,(k*0.0016+extra)/0.0145)))*uSunB; }
/* ---- club ---- */
float n_cand(float z){ return smoothstep(-5.0,5.0,z-uKa.y); }
/* four figures, eight bars each: a run from the altar, two runs that meet, piers that answer each other, one long breath */
float n_fig(float x,float z,float m){ float ph=uClock.x, bar=0.5+0.5*cos(6.2832*(uClock.y-x*0.5)); if(m<0.5){ float w=x-ph*1.3; return 0.07+0.11*bar+0.40*uClock.z*exp(-x*1.2)+0.95*(exp(-w*w*46.0)+0.8*exp(-(w+1.3)*(w+1.3)*46.0)); } if(m<1.5){ float y=1.0-abs(x-0.5)*2.0, w=y-ph*1.25; return 0.07+0.09*bar+0.34*uClock.z*(1.0-y)+1.0*(exp(-w*w*30.0)+0.8*exp(-(w+1.25)*(w+1.25)*30.0)); }
  if(m<2.5){ float c=cos(3.14159*((N_ZW-z)/N_BAY+floor(uClock.w+1e-3))); return 0.06+0.08*bar+1.05*exp(-ph*2.4)*smoothstep(-0.35,0.65,c); } float s=0.5+0.5*cos(6.2832*(uClock.w*0.125-x)); return 0.09+0.80*s*s+0.22*uClock.z*exp(-x*2.0); }
float n_col(float z){ float x=clamp((z-N_ZE)/224.0,0.0,1.0); float on=1.0-smoothstep(-10.0,2.0,z-uKa.z); if(on*uKa.w<0.002) return 0.0; float P=uClock.w/32.0, m=mod(floor(P),4.0), f=smoothstep(0.96,1.0,fract(P)); float a=n_fig(x,z,m); if(f>0.0) a=mix(a,n_fig(x,z,mod(m+1.0,4.0)),f); return on*uKa.w*a; }
float n_rib(float y,float z){ float x=clamp((z-N_ZE)/224.0,0.0,1.0), h=clamp((y-41.0)/20.0,0.0,1.0); float ph=uClock.x; float w=h-fract(ph-x*0.5)*1.5+0.1; return uKb.x*(0.12+0.30*uClock.z*(1.0-h)+1.0*exp(-w*w*26.0)); }
/* the rose as projector: hard petals of light from a point far behind it */
const vec3 N_PJ=vec3(0.0,58.0,-286.0);
vec3 n_beams(vec3 p,float soft){ vec3 d=p-N_PJ; float k=(N_ZG-N_PJ.z)/max(d.z,1.0); vec2 q=(d.xy*k+vec2(0.0,N_PJ.y-N_RY-3.0))/N_RR; if(d.z<78.0) return vec3(0.0); float t=uClock.w*0.125; q+=0.05*vec2(sin(t*0.7),cos(t*0.53)); float r=length(q); if(r>1.0) return vec3(0.0); float a=atan(q.y,q.x)/6.28318; float dir=r<0.18?1.0:(r<0.42?-0.7:0.45); float n=r<0.18?6.0:(r<0.42?12.0:24.0); float f=abs(fract(a*n+dir*t*0.5)-0.5)*2.0; float e=0.03+soft; float open=0.22+0.12*sin(uClock.w*0.3927+r*7.0); float m=smoothstep(open+e,open-e,f); float g=abs(fract(r*7.0-t*0.5)-0.5)*2.0; m*=smoothstep(0.12,0.12+e*2.0,g); vec3 c=r<0.18?vec3(1.25,0.72,0.26):(r<0.42?vec3(1.15,0.09,0.13):(r<0.70?vec3(0.10,0.20,1.25):vec3(0.04,0.30,0.78))); return c*m*uKb.y*(0.55+0.75*uClock.z); }
/* metal has to see something: rows of flames near the ground, dark piers between them. Mean about 1 */
float n_studio(vec3 R,float ro,float ph){ float az=atan(R.x,R.z); float st=0.5+0.5*cos(az*13.0+2.0*sin(az*3.0+ph)); st=0.30+1.9*st*st*st; return mix(st*(0.45+1.7*exp(-R.y*R.y*7.0)),1.0,smoothstep(0.22,0.70,ro)*0.85+0.10); }
/* gold stays gold even in the cold light of the clerestory */
vec3 n_gild(vec3 E,float me){ return mix(E,l_luma(E)*vec3(1.42,0.96,0.52),0.72*me); }
/* what a polished surface sees: the windows themselves, at their true place */
vec3 n_refl(vec3 p,vec3 R,float rough){ float al=max(rough*rough,0.004), s=R.x>=0.0?1.0:-1.0, ax=abs(p.x); float tz=R.z<-1e-3?(N_ZG-p.z)/R.z:1e6; bool in_=ax<13.3; float tx=abs(R.x)>1e-3?((in_?N_XG:N_XA)*s-p.x)/R.x:1e6; vec3 c=vec3(0.0),t; if(!in_&&p.x*s<0.0) return c;
  if(tz<tx){ vec2 q=(p+R*tz).xy; float b=tz*al*1.3; vec2 r=(q-vec2(0.0,N_RY))/N_RR; float w=1.0+b/N_RR; if(dot(r,r)<w*w&&in_) c=n_rose(r,log2(max(1.0,b/0.0117)))*uRoseGlow; return c; }
  vec3 q=p+R*tx; float kind=in_?0.0:1.0; if(in_&&q.y<21.0){ tx=(N_XA*s-p.x)/R.x; q=p+R*tx; kind=1.0; } if(q.y>54.0||q.y<4.0||(kind<0.5&&q.y<33.0)) return c; if(!n_win(q.y,q.z,s,kind,t)) return c; float b=tx*al*1.3; vec2 e=vec2(b/(kind<0.5?7.4:5.1),b/(kind<0.5?16.4:11.4))+0.004; float m=smoothstep(-e.x,e.x,t.x)*smoothstep(-e.x,e.x,1.0-t.x)*smoothstep(-e.y,e.y,t.y)*smoothstep(-e.y,e.y,1.0-t.y); if(m<0.003) return c; return n_tile(vec3(clamp(t.xy,0.0,1.0),t.z),log2(max(1.0,b/0.0145)))*uGlow*m; }
#endif
`;

/** baked light. Needs NAVE_LIB */
export const LM_LIB = /* glsl */ `
uniform highp sampler2DArray tLm, tLd; uniform float uLmK[5]; uniform vec2 uLmSize;
vec3 n_dec(vec3 c){ return c*c*c; }
/* irradiance E, luminance weighted direction D, visibility of the two suns */
void n_lm(vec2 px,vec3 w,out vec3 E,out vec3 D,out vec2 mk){ vec2 uv=px/uLmSize; E=vec3(0.0); D=vec3(0.0); vec4 a=textureLod(tLm,vec3(uv,0.0),0.0); mk.x=a.a; vec3 c=n_dec(a.rgb)*uLmK[0]*uKa.x; vec3 d=textureLod(tLd,vec3(uv,0.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c);
  float k=n_cand(w.z); a=textureLod(tLm,vec3(uv,1.0),0.0); mk.y=a.a; if(k>0.001){ float fl=1.0+0.05*sin(uTime*7.3+w.z*0.7)*sin(uTime*3.1+w.x*0.4); c=n_dec(a.rgb)*uLmK[1]*k*fl; d=textureLod(tLd,vec3(uv,1.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=n_col(w.z); if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,2.0),0.0).rgb)*uLmK[2]*k*uColC; d=textureLod(tLd,vec3(uv,2.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=n_rib(47.0,w.z); if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,3.0),0.0).rgb)*uLmK[3]*k*uRibC; d=textureLod(tLd,vec3(uv,3.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); }
  k=uKa.x+uKb.y*(0.5+0.8*uClock.z); if(k>0.001){ c=n_dec(textureLod(tLm,vec3(uv,4.0),0.0).rgb)*uLmK[4]*k; d=textureLod(tLd,vec3(uv,4.0),0.0).rgb*2.0-1.0; E+=c; D+=d*l_luma(c); } }
`;

/** air: two suns through painted glass, candle warmth, light pipes, projector. Also used for the shafts seen in the floor */
export const AIR_LIB = /* glsl */ `
#ifdef AIR_CHEAP
#define AIR_BL 0.55
#else
#define AIR_BL 0.03
#endif
vec4 n_air(vec3 ro,vec3 rd,float m,float jit,out float dist){ vec3 L=vec3(0.0); float T=1.0; float ct=dot(rd,N_SA), cb=dot(rd,N_SB); float pA=l_hg(ct,0.74)*0.9+0.008, pB=l_hg(cb,0.35); vec3 pr=normalize(N_PJ-ro); float pP=l_hg(dot(rd,pr),0.45); float wd=0.0,ws=0.0,dv=uKa.x; vec3 rl=uRiderLight.rgb*0.066;
  for(int i=0;i<AIR_N;i++){ float x=(float(i)+jit)/float(AIR_N); float t=m*x*(0.35+0.65*x); float dt=m*(0.35+1.3*x)/float(AIR_N); vec3 p=ro+rd*t; float ax=abs(p.x); if(p.y<0.0||p.y>66.0||ax>36.0) continue; float d=mix(0.0030*(0.26+0.92*smoothstep(-55.0,-195.0,p.z)),0.0034,uKb.w)*(1.0+0.8*exp(-p.y*0.22)), sh=0.0034;
#ifndef AIR_CHEAP
    float nz=0.45+1.1*l_n3(p*vec3(0.021,0.028,0.021)+vec3(0.0,-uTime*0.0035,uTime*0.002)).r; d*=nz; sh*=nz;
#endif
    vec3 s=vec3(0.0); if(dv>0.002){ if(ax<11.0) { vec3 a=n_sunA(p,AIR_BL); a=mix(a,l_luma(a)*vec3(1.7,1.0,0.42),0.62); s+=a*pA*0.085*smoothstep(11.0,10.3,ax); } if(p.y<53.0) s+=n_sunB(p,AIR_BL)*(pB*1.7*sh/d); }
    float zi=(N_ZW-p.z)/N_BAY; vec2 q=vec2(ax-11.4,(zi-floor(zi+0.5))*N_BAY); float r2=dot(q,q); float cg=n_cand(p.z); if(cg>0.01) s+=vec3(1.0,0.42,0.11)*cg*0.055*exp(-p.y*0.5)/(1.0+r2*0.35);
    if(uKa.w>0.002&&ax<25.0&&p.y<42.0){ float c=n_col(p.z); s+=uColC*c*0.10/(r2+0.10); }
    if(uKb.y>0.002&&ax<13.0) s+=n_beams(p,0.0)*pP*13.0;
    vec3 rp=p-uPlayer-vec3(0.0,1.0,0.0); s+=rl/(1.0+dot(rp,rp)*1.4);
    float e=d*dt; vec3 g=s*e*T; L+=g; float lw=l_luma(g); wd+=lw*t; ws+=lw; T*=exp(-e); }
  dist=ws>1e-6?wd/ws:m*0.5; return vec4(L,T); }
`;
export const VOLUME = `
#define AIR_N 34
${AIR_LIB}
void volume(vec3 ro,vec3 rd,float tMax,vec4 blue,vec2 uv,out vec3 L,out float T,out float dist){ if(ro.y>75.0){ L=vec3(0.0); T=1.0; dist=30.0; return; } vec4 a=n_air(ro,rd,min(tMax,250.0),blue.x,dist); L=a.rgb; T=a.a; }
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
  { gain: 17, pow: 0.88, sat: 0.26, tint: [0.62, 0.90, 1.30] }, { gain: 6.5, pow: 0.74, sat: 0.9, tint: [1.5, 0.95, 0.5] }, { gain: 9, pow: 0.94, sat: 1, tint: [1, 1, 1] }, { gain: 13, pow: 0.9, sat: 1, tint: [1, 1, 1] }, { gain: 14, pow: 0.86, sat: 0.32, tint: [1.40, 0.98, 0.58] },
];
/** Decodes everything the light needs. Missing files fall back to neutral light so the building always stands. */
export async function loadLight(ctx: Ctx, atlas: { w: number; h: number; key: number }): Promise<Tex> {
  const r = ctx.renderer, base = ctx.base + 'nave/'; let man: any = null; try { const q = await fetch(base + 'light.json'); if (q.ok) man = await q.json(); } catch { /* neutral light */ } const ok = !!man && man.h === atlas.h && man.key === atlas.key;
  if (man && !ok) console.info(`[nave] baked light is for another atlas (${man.key} vs ${atlas.key})`);
  const copy = new Pass('uniform sampler2D a, b; uniform vec4 k; layout(location=0) out vec4 o; void main(){ o=vec4(texture(a,vUv).rgb, k.x<0.0 ? k.y : dot(texture(b,vUv).rgb,k.xyz)); }', { a: { value: null }, b: { value: null }, k: { value: new THREE.Vector4() } }, { name: 'nave-pack' });
  const flat = new Pass('uniform vec4 c; layout(location=0) out vec4 o; void main(){ o=c; }', { c: { value: new THREE.Vector4() } }, { name: 'nave-flat' });
  const dev = new Pass('uniform sampler2D a,b; uniform vec4 k; uniform vec2 g; uniform vec3 t; layout(location=0) out vec4 o; void main(){ vec3 e=texture(a,vUv).rgb; e*=e*e; float l=dot(e,vec3(0.2126,0.7152,0.0722)), q=pow(max(l,1e-7),g.x-1.0); e=mix(l*t,e,g.y)*q*0.5; o=vec4(pow(clamp(e,0.0,1.0),vec3(1.0/3.0)), k.x<0.0?k.y:dot(texture(b,vUv).rgb,k.xyz)); }', { a: { value: null }, b: { value: null }, k: { value: new THREE.Vector4() }, g: { value: new THREE.Vector2() }, t: { value: new THREE.Vector3() } }, { name: 'nave-develop' });
  const names = [0, 1, 2, 3, 4]; const L = 11; const jobs = [bitmap(base + 'rose.webp'), bitmap(base + 'rose-lead.webp'), ...Array.from({ length: LAYERS }, (_, i) => bitmap(`${base}glass${i}.webp`)), ...(ok ? names.flatMap(i => [bitmap(`${base}lm${i}.webp`), bitmap(`${base}ld${i}.webp`)]) : []), ok ? bitmap(base + 'mask.webp') : Promise.resolve(null)]; void L;
  const T = await Promise.all(jobs); const [roseT, roseL] = T; const gl = T.slice(2, 2 + LAYERS), lmT = ok ? T.slice(2 + LAYERS, -1) : [], mask = T[T.length - 1]; await ctx.breathe();
  // rose
  const roseRT = makeRT(roseT ? (roseT.image as any).width : 4, roseT ? (roseT.image as any).height : 4, { type: THREE.UnsignedByteType, mips: true, name: 'nave-rose' }); roseRT.texture.anisotropy = 4;
  if (roseT) { copy.set('a', roseT); copy.set('b', roseL ?? roseT); (copy.u.k.value as THREE.Vector4).set(roseL ? 1 : -1, roseL ? 0 : 1, 0, 0); copy.render(r, roseRT); } else { (flat.u.c.value as THREE.Vector4).set(0.8, 0.5, 0.25, 1); flat.render(r, roseRT); } drop(roseT); drop(roseL); await ctx.breathe();
  // windows: each file holds colour on the left half and lead on the right half
  const gw = gl[0] ? (gl[0].image as any).width / 2 : 4, gh = gl[0] ? (gl[0].image as any).height : 4; const glass = arr(gw, gh, LAYERS, true); r.initRenderTarget(glass); glass.texture.generateMipmaps = false; const split = new Pass('uniform sampler2D a; layout(location=0) out vec4 o; void main(){ vec2 e=vec2(0.25/float(textureSize(a,0).x),0.0); o=vec4(texture(a,vec2(clamp(vUv.x*0.5,e.x,0.5-e.x*2.0),vUv.y)).rgb, texture(a,vec2(clamp(0.5+vUv.x*0.5,0.5+e.x*2.0,1.0-e.x),vUv.y)).g); }', { a: { value: null } }, { name: 'nave-split' });
  for (let i = 0; i < LAYERS; i++) { if (i === LAYERS - 1) glass.texture.generateMipmaps = true; const g = gl[i]; if (g) { split.set('a', g); split.render(r, glass, i); } else { const h = i / LAYERS; (flat.u.c.value as THREE.Vector4).set(0.35 + 0.4 * Math.abs(Math.sin(h * 9)), 0.2, 0.5 + 0.4 * Math.sin(h * 5), 1); flat.render(r, glass, i); } drop(g); await ctx.breathe(); }
  // light
  const w = ok ? atlas.w : 4, h = ok ? atlas.h : 4; const lm = arr(w, h, 5, false), ld = arr(ok ? man.dw : 4, ok ? man.dh : 4, 5, false); const k: number[] = ok ? [...man.k] : [4, 3, 5, 5, 4];
  for (let i = 0; i < 5; i++) { if (ok && lmT[i * 2] && lmT[i * 2 + 1]) { const G = GRADE[i]; dev.set('a', lmT[i * 2]); dev.set('b', mask ?? lmT[i * 2]); const dk = dev.u.k.value as THREE.Vector4; if (mask && i < 2) dk.set(i === 0 ? 1 : 0, i === 0 ? 0 : 1, 0, 0); else dk.set(-1, 1, 0, 0); (dev.u.g.value as THREE.Vector2).set(G.pow, G.sat); (dev.u.t.value as THREE.Vector3).set(...G.tint); dev.render(r, lm, i); k[i] = 2 * G.gain * Math.pow(man.k[i], G.pow); const kk = copy.u.k.value as THREE.Vector4; copy.set('b', lmT[i * 2]); copy.set('a', lmT[i * 2 + 1]); kk.set(-1, 1, 0, 0); copy.render(r, ld, i); drop(lmT[i * 2]); drop(lmT[i * 2 + 1]); } else { (flat.u.c.value as THREE.Vector4).set(0.6, 0.6, 0.6, 1); flat.render(r, lm, i); (flat.u.c.value as THREE.Vector4).set(0.5, 0.65, 0.5, 1); flat.render(r, ld, i); } await ctx.breathe(); }
  drop(mask); r.setRenderTarget(null); [copy, flat, split, dev].forEach(p => p.dispose()); return { rose: roseRT.texture, glass, lm, ld, k, w, h, ok, roseRT } as Tex & { roseRT: THREE.WebGLRenderTarget };
}
/** the same light on a grid of points in the air, for the rider: 6 x 6 x 56 probes, five sets, colour and mean direction each */
export class Probes {
  private d: Uint16Array | null = null; private h = new Float32Array(30); private static Y = [1.3, 4, 10, 20, 32, 46]; /** developed irradiance and its direction (length = how directional) */ readonly E = new THREE.Vector3(); readonly D = new THREE.Vector3();
  async load(ctx: Ctx, ok: boolean) { if (!ok) return; try { const b = await loadBytes(ctx.base + 'nave/probes.bin'); if (b.byteLength === 6 * 6 * 56 * 60) this.d = new Uint16Array(b); } catch { /* the simple lights carry on alone */ } }
  /** w = weight of each set at this place, tint = colour of the club sets */
  at(p: THREE.Vector3, w: ArrayLike<number>, colC: THREE.Vector3, ribC: THREE.Vector3): boolean {
    const d = this.d, E = this.E.set(0, 0, 0), D = this.D.set(0, 0, 0); if (!d) return false; const Y = Probes.Y; const fx = Math.min(4.999, Math.max(0, (p.x + 20) / 8)), fz = Math.min(54.999, Math.max(0, ((12 - p.z) / 215) * 55)); let yi = 0; while (yi < 4 && p.y > Y[yi + 1]) yi++; const ty = Math.min(1, Math.max(0, (p.y - Y[yi]) / (Y[yi + 1] - Y[yi]))); const xi = Math.floor(fx), zi = Math.floor(fz), tx = fx - xi, tz = fz - zi; const h = this.h.fill(0); let sum = 0;
    for (let c = 0; c < 8; c++) { const i = c & 1, j = (c >> 1) & 1, k = c >> 2; const q = ((xi + i) + 6 * ((yi + j) + 6 * (zi + k))) * 30; if (d[q] & 0x8000) continue; const f = (i ? tx : 1 - tx) * (j ? ty : 1 - ty) * (k ? tz : 1 - tz) + 1e-4; sum += f; for (let n = 0; n < 30; n++) h[n] += f * THREE.DataUtils.fromHalfFloat(d[q + n]); } if (sum < 1e-6) return false;
    let tot = 0; for (let s = 0; s < 5; s++) { if (w[s] < 1e-3) continue; const G = GRADE[s], o = s * 6; const r = h[o] / sum, g = h[o + 1] / sum, b = h[o + 2] / sum, l = 0.2126 * r + 0.7152 * g + 0.0722 * b; if (l < 1e-7) continue; const m = w[s] * G.gain * Math.pow(l, G.pow - 1), a = l * (1 - G.sat); const c = s === 2 ? colC : s === 3 ? ribC : null; const R = m * (a * G.tint[0] + r * G.sat) * (c ? c.x : 1), Gn = m * (a * G.tint[1] + g * G.sat) * (c ? c.y : 1), B = m * (a * G.tint[2] + b * G.sat) * (c ? c.z : 1); const L = 0.2126 * R + 0.7152 * Gn + 0.0722 * B; E.x += R; E.y += Gn; E.z += B; D.x += (h[o + 3] / sum) * L; D.y += (h[o + 4] / sum) * L; D.z += (h[o + 5] / sum) * L; tot += L; }
    if (tot > 1e-6) D.multiplyScalar(1 / tot); return true;
  }
}
export const FLOOR_LM = { x: FLOOR_X, z0: FLOOR_Z0, lz: FLOOR_LZ };

/** uniforms shared by reference between every material of the realm */
export function naveUniforms() {
  return {
    tGlass: { value: null as any }, tRose: { value: null as any }, uRoseRot: { value: new THREE.Vector4() }, uSunA: { value: new THREE.Vector3() }, uSunB: { value: new THREE.Vector3() }, uGlow: { value: new THREE.Vector3() }, uRoseGlow: { value: new THREE.Vector3() }, uColC: { value: new THREE.Vector3(1, 0.66, 0.30) }, uRibC: { value: new THREE.Vector3(0.5, 0.26, 1) },
    uKa: { value: new THREE.Vector4(1, -400, -400, 0) }, uKb: { value: new THREE.Vector4() }, uClock: { value: new THREE.Vector4() },
    tLm: { value: null as any }, tLd: { value: null as any }, uLmK: { value: [1, 1, 1, 1, 1] }, uLmSize: { value: new THREE.Vector2(1, 1) }, uLow: { value: 0 },
  };
}
export type NU = ReturnType<typeof naveUniforms>;
