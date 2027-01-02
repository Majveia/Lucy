import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { loadBytes } from '../../core/bytes';
import { HERO_AT, RAMPS, ROSE, WHEEL, onFloor, rampAt, reachedAt, starFor, turnOf } from './gen/plan';
import { NAVE_LIB, type NU } from './light';

/**
 * The company of the woken Nave: people in white handspun cotton, hooded, their veils trailing. They have been standing there in the dark all along;
 * the window finds them. Nothing on them shines: they take the colour of the light they step into, throw a shadow, and lie mirrored in the floor.
 * Bodies and cloth come simulated out of tools/nave/company.cpp: five dances of eight beats, every vertex in every sixty-fourth of the loop.
 */
const TW = 2048;
interface Pack { V: number; FR: number; rows: number; pieces: number[][]; free: Uint8Array; clips: { K: number; q: [number, number]; mean: Int16Array; co: Float32Array; at: number; n: number }[]; raw: Uint8Array; cloth: number }
function unpack(b: ArrayBuffer): Pack | null {
  const i = new Int32Array(b, 0, 5); if (i[0] !== 0x3243564e) return null; const [, C, V, FR, NP] = i; let o = 20; const pieces: number[][] = []; for (let k = 0; k < NP; k++, o += 20) pieces.push([...new Int32Array(b, o, 5)]); const free = new Uint8Array(b, o, V); o += (V + 3) & ~3; const clips: Pack['clips'] = [];
  for (let c = 0; c < C; c++) { const q = new Float32Array(b, o, 2), h = new Int32Array(b, o + 8, 2); o += 16; const mean = new Int16Array(b, o, V * 3); o += (V * 6 + 3) & ~3; const co = new Float32Array(b, o, h[0] * FR); o += h[0] * FR * 4; clips.push({ K: h[0], q: [q[0], q[1]], mean, co, at: o, n: h[1] }); o += (h[1] + 3) & ~3; }
  return { V, FR, rows: Math.ceil(V / TW), pieces, free, clips, raw: new Uint8Array(b), cloth: pieces.filter(p => p[0] > 1 && p[0] < 5).reduce((a, p) => Math.max(a, p[1] + p[2] * p[3]), 0) };
}

/** one of them. r > 0: belongs to the wheel, r = radius in the window (1 = rim), a = angle (clockwise from the top), half = room between the piers; r = 0: stands free */
interface One { r: number; a: number; half: number; look: number; x: number; y: number; z: number; yaw: number; clip: number; ahead: number; size: number; tone: number; /* what the rider does to it: pushed aside, turned after him */ ox: number; oz: number; ty: number; /* where it is now, and a frame ago */ px: number; pz: number; py: number; qx: number; qz: number; /* sleep: the phase it froze in, where it is in the dance now and was a frame ago, when the edge comes, the baked light around it */ f0: number; ph: number; qh: number; kw: number; wake: number; E: number[]; D: number[]; /* where and how it sleeps: place, height, turn, pose (-1: still in the middle of the dance), and its height now */ sx: number; sz: number; sy: number; syaw: number; pose: number; cy: number; out_: number }
const UP = { set() { /* only the height is wanted */ } };
const one = (x: number, z: number, clip: number, ahead: number, size: number, yaw: number, tone: number, r = 0, a = 0, half = 20, look = 2): One => ({ r, a, half, look, x, y: r ? 0 : Math.max(0, rampAt(x, z, UP) - 0.03), z, yaw, clip, ahead, size, tone, ox: 0, oz: 0, ty: 0, px: x, pz: z, py: Math.PI + yaw, qx: x, qz: z, f0: ahead, ph: ahead, qh: ahead, kw: 0.6, wake: 0, E: [0, 0, 0], D: [0, 1, 0], sx: x, sz: z, sy: 0, syaw: Math.PI + yaw, pose: -1, cy: 0, out_: 1 });
/**
 * The wheel of people is the wheel of the window. Whoever belongs to it stands on a bar of its stone, there where the light lays that bar on the floor, and goes round with it: round the sun,
 * out along the twelve spokes, along the great ring, and outside the light along the rim. The petals between them stay free: they belong to the long shadows.
 * radius in the window (metres), how many, first angle (share of a step), waves of the canon that run round it, dance, look (0 to the pupil, 1 along the way, 2 to the window), half width between the piers
 */
type Ring = [r: number, n: number, off: number, waves: number, clip: number, look: number, half: number];
const RINGS: Ring[] = [[4.3, 24, 0.5, 3, 5, 0, 20], [5.6, 12, 0, 3, 3, 1, 20], [7.1, 12, 0, 3, 1, 1, 20], [8.3, 12, 0, 4, 4, 1, 10.1], [8.25, 12, 0.19, 4, 8, 0, 10.1], [8.25, 12, -0.19, 4, 7, 0, 10.1], [12.7, 52, 0.5, 6, 0, 0, 10.7]];
const wreck = (x: number, z: number) => RAMPS.some(q => Math.abs(x - q.x) < q.w / 2 + 0.9 && z < q.z + 0.9 && z > q.z - q.l - 1.6);
/** composed for the views: x, z, dance, beats ahead, size, turn from the window, tone of the cloth */
const NEAR: [number, number, number, number, number, number, number][] = [[4.75, -77.9, 0, 2, 1.06, 0.25, 0.10], [6.4, -78.2, 7, 6, 1.08, -0.1, 0.30], [8.4, -77.0, 3, 4, 1.04, 0.15, 0.05], /* and those next to whoever stands in the crowd */ [-0.42, -95.0, 0, 6.92, 1.12, 0.06, 0.12], [0.80, -98.6, 0, 5.92, 1.02, -0.20, 0.55], [2.35, -96.0, 0, 1.92, 1.06, -0.25, 0.30], [-3.6, -96.4, 7, 4.92, 1.02, 0.15, 0.70], [4.6, -95.6, 0, 4.92, 1.08, -0.10, 0.22], [-6.0, -98.4, 8, 7.92, 1.0, 0.3, 0.33], [5.9, -97.6, 1, 4.92, 1.0, 0.0, 0.05]];
function company(density: number): One[] {
  const out: One[] = NEAR.map(q => one(...q)); let s = 7; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647); /* children, grown-ups, and some who tower over them */ const tall = () => { const q = r(); return q < 0.16 ? 0.76 + 0.08 * r() : q < 0.74 ? 0.95 + 0.07 * r() : 1.09 + 0.08 * r(); };
  for (const [R, n0, off, waves, clip, look, half] of RINGS) { const n = Math.round(n0 * density); for (let i = 0; i < n; i++) { const j = r() - 0.5, c = r(); if (r() < 0.04) continue; out.push(one(0, 0, c < 0.42 ? Math.floor(r() * 8.99) : clip, ((i / n) * waves * 8 + (r() - 0.5) * 0.9 + 80) % 8, tall(), (r() - 0.5) * 0.5, r(), (R + 0.5 * (r() - 0.5)) / ROSE.r, ((i + off + j * 0.34) / n) * Math.PI * 2, half, look)); } }
  /* those who have not stepped in yet: they stand between the door and the wheel, dark against it */
  const n = Math.round(30 * density); for (let i = 0; i < n; i++) { let best: [number, number] | null = null, bd = -1; for (let k = 0; k < 16; k++) { const x = (r() < 0.5 ? -1 : 1) * (1.8 + 8.6 * r()), z = -64 - 15 * r(); if (wreck(x, z)) continue; let d = 1e9; for (const o of out) if (!o.r) d = Math.min(d, Math.hypot(o.x - x, (o.z - z) * 0.8)); if (d > bd) { bd = d; best = [x, z]; } } if (best) out.push(one(best[0], best[1], [0, 6, 7, 5, 8, 2, 3, 1][Math.floor(r() * 7.99)], r() * 8, tall(), (r() - 0.5) * 0.9, r())); }
  /* and the congregation on both sides of the way in, from the door to the first fallen vault */
  const n2 = Math.round(34 * density); for (let i = 0; i < n2; i++) { let best: [number, number] | null = null, bd = -1; for (let k = 0; k < 16; k++) { const x = (r() < 0.5 ? -1 : 1) * (3.3 + 6.4 * r()), z = -11 - 51 * r(); if (wreck(x, z)) continue; let d = 1e9; for (const o of out) if (!o.r) d = Math.min(d, Math.hypot(o.x - x, (o.z - z) * 0.7)); if (d > bd) { bd = d; best = [x, z]; } } if (best) out.push(one(best[0], best[1], Math.floor(r() * 8.99), r() * 8, tall(), (r() - 0.5) * 0.7, r())); }
  return out;
}
/** how they fell asleep: on their knees, in each other's arms, a child held up to the light, a hand before the eyes, or simply in the middle of a step */
function sleep(out: One[], at: (o: One) => [number, number, number]) {
  let s = 91; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647); const LANE = 2.1;
  for (const o of out) { const [x, z] = at(o); o.sx = Math.abs(x) < LANE ? (x < 0 ? -1 : 1) * (LANE + 0.5 * r() + 0.25 * Math.abs(x)) : x; o.sz = z; if (wreck(o.sx, o.sz)) o.sx = -o.sx; o.syaw = Math.PI + (r() - 0.5) * 0.9 + 0.06 * o.sx; o.sy = o.r ? 0 : Math.max(0, rampAt(o.sx, o.sz, UP) - 0.03); const q = r(); o.pose = q < 0.15 ? 1 : q < 0.23 ? 2 : q < 0.33 ? 3 : q < 0.46 ? 8 : q < 0.56 ? 9 : q < 0.66 ? 0 : q < 0.74 ? 11 : q < 0.88 ? 12 : 10; }
  const near = (o: One, used: Set<One>) => { let b: One | null = null, bd = 6; for (const p of out) { if (p === o || used.has(p)) continue; const d = Math.hypot(p.sx - o.sx, p.sz - o.sz); if (d < bd) { bd = d; b = p; } } return b; }; const used = new Set<One>();
  out.forEach((o, i) => { if (used.has(o) || o.size < 0.9 || i % 5 !== 2) return; const p = near(o, used); if (!p) return; used.add(o); used.add(p); const kind = (i / 5) | 0, a = (r() - 0.5) * 5, dx = Math.sin(a), dz = Math.cos(a), u = o.size * 1.03;
    if (kind % 3 !== 1) { o.pose = 4; p.pose = 5; o.syaw = a; p.sx = o.sx + dx * 0.33 * u; p.sz = o.sz + dz * 0.33 * u; p.syaw = a + Math.PI; p.size = o.size * (0.93 + 0.06 * r()); p.sy = o.sy; }
    else if (kind % 2) { o.pose = 6; p.pose = 7; o.syaw = a; p.size = 0.54; p.sx = o.sx + dx * 0.27 * u; p.sz = o.sz + dz * 0.27 * u; p.syaw = a + Math.PI; p.sy = o.sy + 1.72 * u - 0.66; }
    else { o.pose = 13; p.pose = 12; o.syaw = Math.PI + 0.3 * a; p.size = 0.60; const c = Math.cos(o.syaw), sn = Math.sin(o.syaw); p.sx = o.sx + 0.44 * c * u; p.sz = o.sz - 0.44 * sn * u; p.syaw = o.syaw + 0.15; p.sy = o.sy; } });
}

const VAT = /* glsl */ `
#ifndef VID
#define VID position.x
attribute vec2 aM;
#endif
attribute vec4 iP,iQ; attribute vec2 iS; /* the pose it sleeps in, and how far it has left it */ uniform highp sampler2D tPos,tPos0; uniform sampler2D tNor,tNor0; uniform vec2 uBt; uniform vec3 uVat; /* vertices per row, rows per frame, frames */
ivec2 c_at(float f){ int id=int(VID+0.5), w=int(uVat.x); return ivec2(id%w,(int(iQ.x+0.5)*int(uVat.z)+int(f))*int(uVat.y)+id/w); }
ivec2 c_rest(int id){ int w=int(uVat.x); return ivec2(id%w,int(iS.x+0.5)*int(uVat.y)+id/w); }
vec3 c_turn(vec3 p){ float c=cos(iP.w), s=sin(iP.w); return vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); }
void c_frame(float beat,out float a,out float b,out float t){ float f=fract((beat+iQ.y)*0.125)*uVat.z; a=min(floor(f),uVat.z-1.0); t=f-a; b=a+1.0>uVat.z-0.5?0.0:a+1.0; }
vec3 c_pos(float beat){ float a,b,t; c_frame(beat,a,b,t); vec3 p=vec3(0.0); if(iS.y>0.001) p=mix(texelFetch(tPos,c_at(a),0).xyz,texelFetch(tPos,c_at(b),0).xyz,t); if(iS.y<0.999) p=mix(texelFetch(tPos0,c_rest(int(VID+0.5)),0).xyz,p,iS.y); return iP.xyz+c_turn(p*vec3(1.0,1.05,1.0)*iQ.z); }
`;
/** the rider rushes past */
export const GUST = /* glsl */ `vec3 c_gust(vec3 p,float f){ vec3 d=p-uPlayer-vec3(0.0,0.8,0.0); float r2=dot(d,d), sp=length(uPlayerVel), g=min(sp,34.0)*exp(-r2*0.085)*f; return (uPlayerVel/(sp+1.0)*0.030+d/(sqrt(r2)+0.4)*0.012+vec3(0.0,0.006,0.0))*g*(0.8+0.2*sin(uTime*11.0+p.y*6.0+p.x*3.0)); }
`;
const VERT = VAT + /* glsl */ `
attribute vec4 iV; /* where it stood a frame ago, how far it was in its dance, and whether it is awake */ attribute vec4 iE; attribute vec3 iD; varying vec4 vE; varying vec3 vL;
${GUST}
varying vec3 vW,vN,vO; varying vec4 vU,vI;
void main(){ float a,b,t; c_frame(uBt.x,a,b,t); vW=c_pos(uBt.x); vO=c_pos(uBt.y+iV.z); vE=iE; vL=iD; vec3 gu=c_gust(vW,aM.y); vW+=gu; vO+=gu+vec3(iV.x,0.0,iV.y); vec4 n0=texelFetch(tNor,c_at(a),0), n1=texelFetch(tNor,c_at(b),0), n=mix(n0,n1,t); if(iS.y<0.999) n=mix(texelFetch(tNor0,c_rest(int(VID+0.5)),0),n,iS.y); n=n*2.0-1.0; vN=c_turn(n.xyz); vU=vec4(position.yz,aM); vI=vec4(iQ.w,n.w,(vW.y-iP.y)/iQ.z,iQ.y+iP.x); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`;
export const FRAG = NAVE_LIB + /* glsl */ `
#ifdef HERO
#define HERO_K 0.30
#else
#define HERO_K 0.065
#endif
varying vec3 vW,vN,vO,vL; varying vec4 vU,vI,vE; uniform highp mat4 uPrevVP;
#ifdef HERO
varying vec2 vH;
#endif
/* the woven border of a holiday cloth: lines of gold thread and a row of lozenges. d = metres from the edge, a = metres along it */
float c_hem(float d,float a,float px){ float w=0.0035+px; float l=max(max(1.0-smoothstep(0.004,0.004+w,abs(d-0.016)),1.0-smoothstep(0.003,0.003+w,abs(d-0.028))),max(1.0-smoothstep(0.004,0.004+w,abs(d-0.118)),1.0-smoothstep(0.003,0.003+w,abs(d-0.106)))); vec2 q=vec2(abs(fract(a/0.074)-0.5)*0.074,abs(d-0.067)); float z=q.x*0.9+q.y; l=max(l,1.0-smoothstep(0.0,w,abs(z-0.026)-0.006)); l=max(l,1.0-smoothstep(0.0,w,z-0.009)); return l*step(d,0.14); }
void main(){
  vec3 V=uCam-vW; float dist=length(V); V/=dist; vec3 N=normalize(vN+1e-6); float side=dot(N,V)<0.0?-1.0:1.0; N*=side; float cav=smoothstep(0.04,0.80,-vI.y*side*1.5); int m=int(vU.z+0.5); float fly=vU.w, tone=vI.x, px=dist*0.0012, near=1.0-smoothstep(5.0,13.0,dist);
  bool cloth=m>=2&&m<=4; vec2 uv=vU.xy; vec3 alb; float ro=0.72, me=0.0, thin=0.0, occ=1.0; vec4 n2_=vec4(0.5);
#ifdef HERO
  /* she is made of finer stuff: 6 head, 7 eye, 8 arm and hand, 9 rings, 10 belt, 11 shawl */
  bool skin=m==0||(m>=6&&m<=8); cloth=cloth||m==11; if(m>=6) cav=0.0;
  if(skin){ vec2 h=uv*16.0; float ax=abs(h.x); vec4 t1=texture(tNoise2,uv*1.7+0.2), t2=texture(tNoise2,uv*9.0); alb=mix(vec3(0.190,0.098,0.058),vec3(0.262,0.142,0.086),t1.r)*(0.90+0.2*t2.r); ro=0.44+0.10*t2.g; occ=1.0-0.80*vH.y;
    if(m==8) alb=mix(alb,vec3(0.345,0.190,0.130),vH.x*0.75);
    if(m==6){ alb=mix(alb,vec3(0.300,0.118,0.076),0.38*exp(-pow(length((vec2(ax,h.y)-vec2(4.3,-3.0))/vec2(2.3,1.7)),2.0))); alb=mix(alb,vec3(0.235,0.060,0.052),vH.x*0.88); ro=mix(ro,0.30,vH.x);
      float by=h.y-2.45-0.34*smoothstep(0.8,3.7,ax)+0.95*smoothstep(3.7,5.9,ax), br=smoothstep(0.40,0.10,abs(by)*mix(1.0,1.6,smoothstep(3.0,5.4,ax)))*smoothstep(0.75,1.3,ax)*smoothstep(5.9,4.9,ax); alb*=1.0-0.86*br*(0.72+0.28*t2.b);
      float x=ax-3.12, yu=-1.62+sqrt(max(4.796-(x+0.05)*(x+0.05),0.0))+0.067*x, la=smoothstep(0.22,0.05,abs(h.y-yu-0.05))*smoothstep(1.75,1.45,abs(x)); alb*=1.0-0.92*la; 
      float hr=smoothstep(-0.10,0.10,h.y-5.30+0.050*ax*ax+0.10*sin(ax*9.0)); if(hr>0.0){ float rw=0.5+0.5*cos(h.x*8.4), kn=0.5+0.5*sin(h.y*9.0+step(0.0,sin(h.x*4.2))*3.1); alb=mix(alb,vec3(0.030,0.022,0.019)*(0.30+1.5*rw*kn),hr); ro=mix(ro,0.40,hr); } { /* a chain of gold along the hair */ float ch_=h.y-5.18+0.050*ax*ax, be=0.5+0.5*cos(h.x*14.0), g_=smoothstep(0.17,0.10,abs(ch_)+0.05*be); float dr=length(vec2(ax,(h.y-4.62)*0.85))-0.34; g_=max(g_,smoothstep(0.06,0.0,dr)); alb=mix(alb,vec3(1.0,0.68,0.27),g_); me=g_; ro=mix(ro,0.27,g_); } }
    if(m==7){ float r=length(uv)*2.0; alb=mix(vec3(0.60,0.55,0.50),vec3(0.42,0.27,0.22),smoothstep(0.55,1.0,r)); float ir=smoothstep(0.475,0.445,r); alb=mix(alb,mix(vec3(0.115,0.050,0.018),vec3(0.030,0.012,0.006),smoothstep(0.30,0.46,r))*(0.7+0.6*t2.r),ir); alb*=1.0-0.97*smoothstep(0.205,0.185,r); alb*=mix(1.0,0.45,smoothstep(-0.05,0.42,uv.y)); ro=0.07; occ=0.85; } }
  else if(m==9||m==10){ me=1.0; alb=vec3(1.0,0.68,0.27); ro=0.26; if(m==10){ vec2 g=vec2(uv.x*13.0,uv.y); float z=abs(fract(g.x)-0.5)*2.0, q=abs(g.y-0.5)*2.0, l=step(0.86,q)+step(abs(z+q*0.9-0.75),0.16)+step(z+q,0.28); float th=0.5+0.5*sin(uv.x*1300.0)*sin(uv.y*170.0); me=mix(0.15,0.92,min(l,1.0)); alb=mix(vec3(0.20,0.022,0.018),vec3(1.0,0.66,0.25),min(l,1.0))*(0.70+0.45*th); ro=0.42; } }
  else
#endif
  if(m==0||m==5){ alb=mix(vec3(0.150,0.080,0.050),vec3(0.240,0.135,0.082),fract(tone*7.3)); ro=0.38; if(m==5&&dist<16.0){ float ph=(vU.x-0.25)*6.2832; ph-=floor(ph/6.2832+0.5)*6.2832; float fa=ph-0.45*sin(ph), fs=sin(fa), y=-cos(3.14159*vU.y), as=abs(fs); if(abs(fa)<1.4){ float lid=(1.0-smoothstep(0.012,0.030,abs(y+0.015+0.25*(as-0.37)*(as-0.37))))*smoothstep(0.19,0.24,as)*smoothstep(0.54,0.48,as), br=(1.0-smoothstep(0.012,0.034,abs(y-0.185+0.35*(as-0.34)*(as-0.34))))*smoothstep(0.13,0.2,as)*smoothstep(0.62,0.5,as), lip=smoothstep(0.26,0.20,as)*smoothstep(0.10,0.06,abs(y+0.485)); alb*=1.0-0.75*max(lid,br*0.8); alb=mix(alb,vec3(0.17,0.052,0.046),lip*0.75); alb*=1.0-0.6*lip*(1.0-smoothstep(0.006,0.018,abs(y+0.488))); } } }
  else { /* undyed cotton, now and then a cloth that has seen indigo or madder */
    alb=mix(vec3(0.60,0.565,0.50),vec3(0.46,0.40,0.32),fract(tone*3.7));
#ifdef HERO
    if(m==3||m==11) alb=vec3(0.330,0.034,0.026); if(m==11) m=12;
#endif
 if(tone>0.80) alb=vec3(0.046,0.070,0.190); else if(tone>0.64) alb=vec3(0.300,0.040,0.030); else if(tone>0.52) alb=vec3(0.520,0.270,0.060); else if(tone>0.46) alb=vec3(0.055,0.165,0.095); if(m==1) alb*=0.90; vec2 sz=m==2?vec2(3.4,1.0):(m==3?vec2(0.6,0.7):vec2(1.0,2.6)); vec2 q=uv*sz; vec4 n1=texture(tNoise2,q*0.9+tone*3.1), n2=texture(tNoise2,q*vec2(9.0,2.3)+tone); n2_=n2; alb*=0.74+0.52*n1.r; alb*=1.0-0.30*smoothstep(0.55,0.85,n1.g)*smoothstep(0.55,0.05,vI.z); /* the hem has swept many floors */
    if(near>0.01){ vec2 th=q*vec2(420.0,420.0); vec3 up=normalize(cross(N,vec3(0.31,0.05,0.95))+1e-4), si=cross(up,N); N=normalize(N+(si*(n2.r-0.5)+up*(n2.b-0.5))*0.34*near); alb*=1.0-0.16*near*(0.5+0.5*sin(th.x))*(0.5+0.5*sin(th.y))*smoothstep(0.0022,0.0006,px); }
    float d=9.0,a=0.0; if(m==2){ d=(1.0-uv.y)*1.0; a=uv.x*3.4; } else if(m==3){ d=(1.0-uv.y)*0.72; a=uv.x*0.6; } else if(m==4){ d=(1.0-uv.y)*2.5; a=uv.x*1.1; float e=min(uv.x,1.0-uv.x)*1.05+0.012; if(e<d){ d=e*2.6; a=uv.y*2.5; } }
#ifdef HERO
    if(m==4&&uv.y*2.55<d){ d=uv.y*2.55; a=uv.x*0.66; } if(m==12){ d=min(uv.x,1.0-uv.x)*0.30+0.004; a=uv.y*1.7; } if(m==1){ d=9.0; }
#endif
    float h=(m==1?0.0:c_hem(d,a,px*1.4))*(1.0-smoothstep(12.0,30.0,dist)); h*=0.55+0.45*n2.g; alb=mix(alb,vec3(0.95,0.60,0.20),h); me=h*0.85; ro=mix(ro,0.36,h);
    thin=cloth?mix(0.05,1.0,smoothstep(0.08,0.62,fly))*(1.0-0.7*h)*(1.0-0.25*cav):0.0; }
  alb*=(1.0-0.20*cav)*mix(1.0,occ,0.35);
#ifdef HERO
  /* she stands at the very rim of the wheel: the light that reaches her is taken from a step further in, and warm enough to show what colour a thing is */
  vec3 sT=n_star(vec3(vW.x-1.5,vW.yz),0.30); sT=mix(sT,l_luma(sT)*vec3(1.24,1.0,0.74),0.60)*1.25+uKey.rgb*vec3(0.046,0.040,0.034)*uKb.w; float cs=1.0;
#else
  vec3 sT=n_star(vW,0.006+dist*0.0004); float cs=1.0;
#endif
 if(sT.r+sT.g+sT.b>0.0005||uKa.x>0.02) cs=n_castb(vW,1.5); sT*=cs;
  /* asleep they are statues of ash: no thread, no skin, only the form, paler where dust could settle */
  float eL, lf=n_life(vW,cs,px,eL), dead=1.0-lf;
#ifdef HERO
  sT*=lf;
#endif
  if(dead>0.003){ vec4 a1=texture(tNoise2,vW.xy*0.9+vW.z*0.7+tone), a2=texture(tNoise2,vec2(vW.x+vW.z,vW.y*0.35)*2.3+tone*5.0); float v=(0.215+0.15*smoothstep(-0.1,0.9,N.y*side))*(0.74+0.52*a1.r)*(0.80+0.40*a2.r)*(1.0-0.55*cav); float cr=(1.0-smoothstep(0.004,0.016+px*3.0,abs(a1.b-0.5)))*near; alb=mix(alb,n_ash(v*(1.0-0.5*cr)),dead); me*=lf; ro=mix(ro,0.95,dead); thin*=lf; }
  float nv=max(dot(N,V),0.02); thin*=mix(1.0,0.30,smoothstep(0.25,0.95,nv)); vec3 col=vec3(0.0), amb=vec3(0.0); vec3 L=normalize(uStar.xyz-vW); float nl=dot(N,L);
  { vec3 s=sT; float g=pow(1.0-nv,mix(3.0,1.7,smoothstep(12.0,55.0,dist)));
    float wr_=cloth||m==1?0.16:0.05; vec3 a=alb*(1.0-me)/L_PI*max(nl*(1.0-wr_)+wr_,0.0)*s*0.80; /* cloth scatters: it never goes black between front and back light */
    /* light that comes through: the thread keeps the deep half of the colour, every fold is a second and a third layer */
    a+=alb*mix(vec3(1.0),alb*1.5,0.55)/L_PI*(thin*(0.45+1.1*n2_.r)*(1.0-0.55*cav)+(cloth?mix(0.085,0.70,smoothstep(8.0,40.0,dist)):0.0))*pow(clamp(0.20-nl*0.86,0.0,1.0),mix(1.9,0.8,smoothstep(8.0,24.0,dist)))*s*mix(2.1,1.45,smoothstep(8.0,24.0,dist)); /* near by one sees the body, dark inside the bright cloth */
    a+=l_brdf(N,V,L,mix(vec3(0.04),alb,me),max(ro,0.30),me)*s*(cloth||m==1?0.65:1.5)*smoothstep(-0.10,0.06,nl);
#ifdef HERO
    if(m==8||m==6) a+=vec3(0.95,0.20,0.07)*pow(clamp(0.25-nl,0.0,1.0),1.3)*s*(m==8?0.055+0.16*smoothstep(0.45,0.85,uv.y):0.03); /* blood in the fingers */
#endif
    /* the nap of the cloth and the down on the skin catch it along every edge */
    a+=((alb*0.55+0.05)*g*smoothstep(-0.95,0.10,nl)*s*0.50+(alb*0.6+0.12)*pow(1.0-nv,8.0)*smoothstep(-0.6,0.2,nl)*s*1.3)*(cloth||m==1?1.0:2.6); a*=mix(1.0,1.65,smoothstep(24.0,52.0,dist)); col+=a/(1.0+l_max3(a)*mix(0.62,0.36,smoothstep(24.0,52.0,dist))); }
  { float nr=dot(N,normalize(vec3(0.0,N_RY,N_ZG)-vW)); /* outside the picture they are cut out of the dark: the lit floor under them, and the window along one edge */ amb=alb*(1.0-me)/L_PI*(n_glow(vW,N)*HERO_K*(0.30+0.70*smoothstep(1.3,0.1,vI.z))+uRoseGlow*0.006*max(nr,0.0))*(1.0-0.6*cav)+(alb*0.5+0.08)*vec3(1.0,0.80,0.72)*uRoseGlow*mix(1.0,6.5,smoothstep(16.0,46.0,dist))*(0.10*pow(1.0-nv,mix(5.0,2.0,smoothstep(8.0,45.0,dist)))+0.16*pow(1.0-nv,12.0))*smoothstep(-0.45,0.25,nr); /* and the cold that comes in through the side windows draws the edge of everyone who still stands in the dark */ amb+=uKb.w*(alb*vec3(0.017,0.026,0.082)*(0.55+0.45*N.y)*(1.0-0.5*cav)+(alb*0.5+0.10)*vec3(0.040,0.060,0.185)*pow(1.0-nv,2.6)*smoothstep(-0.5,0.5,N.y*0.5+nr*0.5)); if(n_dusk()>0.002){ /* the light that lies in the hall while it sleeps, as it was baked for this place */ float cn=min(length(vL),0.95); vec3 dn=vL/max(length(vL),1e-3); amb+=alb*(1.0-me)/L_PI*vE.rgb*n_dusk()*mix(1.0,2.6,dead)*((1.0-cn)*(0.55+0.45*N.y)+cn*(max(dot(N,dn),0.0)*1.7+0.28))*(1.0-0.6*cav); }
#ifdef HERO
    { /* the blazing floor in front of her is what one sees her face by */ vec3 B=normalize(vec3(-0.80,-0.10,0.46)), K=uKey.rgb*vec3(0.033,0.029,0.027)*uKb.w*lf; float w_=max(dot(N,B)*0.88+0.12,0.0); amb+=alb*(1.0-me)/L_PI*K*w_*1.25*(1.0-0.5*cav); vec3 Rr=reflect(-V,N); amb+=alb*me*K*(0.07+0.9*pow(max(dot(Rr,B),0.0),5.0)+0.55*pow(max(dot(Rr,normalize(vec3(-0.2,0.85,0.4))),0.0),8.0)); if(skin) amb+=K*0.045*pow(max(dot(Rr,B),0.0),14.0)*occ; }
#endif
    } col+=amb;
  { vec3 l=uPlayer+vec3(0.0,1.1,0.0)-vW; float r2=dot(l,l), k=clamp(1.0-r2/(uRiderLight.w*uRiderLight.w),0.0,1.0); if(k>0.0) col+=alb/L_PI*max(dot(N,l/sqrt(r2+1e-4))*0.7+0.3,0.0)*uRiderLight.rgb*(k*k/(r2+0.6))*2.0; }
  col+=alb*vec3(1.0,0.62,0.26)*l_pulse(vW,34.0,1.3)*0.6;
  col*=mix(1.0,occ,0.55); col=mix(col,n_grey(col),dead)+n_burn(vW,eL);
  lucyOut(col,clamp(l_luma(amb)/max(l_luma(col),1e-5),0.0,1.0),N,alb,ro,me); { vec4 a=uPrevVP*vec4(vW,1.0), b=uPrevVP*vec4(vO,1.0); gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }
}`;

/* the night is cold: every four beats a breath leaves the hood, hangs there and is only seen where the light goes through it */
const BREATH_V = `#define VID uHead\nuniform float uHead;` + NAVE_LIB + VAT + /* glsl */ `varying vec2 vP; varying vec4 vC; void main(){ float k=position.z, b=uBt.x+iQ.y, ph=fract(b*0.25+k*0.5+iQ.w), age=ph*4.0, sec=age*0.508; vec3 fw=c_turn(vec3(0.0,0.0,1.0)); vec3 p=c_pos(uBt.x-age)+fw*(0.06+0.34*(1.0-exp(-sec*2.2)))+vec3(0.03*sin(iQ.w*40.0+sec*2.0),0.05*sec*sec+0.02*sec,0.0); float r=0.035+0.20*(1.0-exp(-sec*1.3)); vec3 V=normalize(uCam-p), S=normalize(uStar.xyz-p); float d=distance(uCam,p); vec3 rt=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x), up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y); float a=smoothstep(0.0,0.18,sec)*exp(-sec*1.5)*(1.0-smoothstep(9.0,15.0,d))*smoothstep(0.7,1.3,d); vC=vec4(n_star(p,0.10)*n_castb(p,1.5)*l_hg(dot(-V,S),0.62)*a+uRoseGlow*a*0.0015,iQ.w+k); vP=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(p+(rt*position.x+up*position.y)*r,1.0); }`;
const BREATH_F = /* glsl */ `varying vec2 vP; varying vec4 vC; void main(){ float l=dot(vP,vP); if(l>1.0) discard; float n=texture(tNoise2,vP*0.16+vC.w*3.1+vec2(0.0,-uTime*0.02)).r, m=texture(tNoise2,vP*0.45+vC.w*1.7).g; float a=pow(1.0-l,1.5)*smoothstep(0.28,0.85,n*0.65+m*0.45); gl_FragColor=vec4(vC.rgb*a*0.55,1.0); }`;

/* under every foot the floor is dark: the place where weight meets stone. Taken from the foot itself, so it thins out and widens when the foot leaves the ground */
const FOOT_V = `#define VID 0.0\nuniform vec4 uFeet;` + VAT + /* glsl */ `varying vec2 vP; varying vec4 vF; ivec2 f_at(float v,float f){ int id=int(v+0.5), w=int(uVat.x); return ivec2(id%w,(int(iQ.x+0.5)*int(uVat.z)+int(f))*int(uVat.y)+id/w); }
vec3 f_pos(float v){ float a,b,t; c_frame(uBt.x,a,b,t); vec3 p=mix(texelFetch(tPos,f_at(v,a),0).xyz,texelFetch(tPos,f_at(v,b),0).xyz,t); if(iS.y<0.999) p=mix(texelFetch(tPos0,c_rest(int(v+0.5)),0).xyz,p,iS.y); return c_turn(p*vec3(1.0,1.05,1.0)*iQ.z); }
void main(){ float o=position.z<0.5?uFeet.x:uFeet.y; vec3 H=(f_pos(o+uFeet.z*8.0)+f_pos(o+uFeet.z*8.0+4.0))*0.5, B=(f_pos(o+uFeet.w*8.0)+f_pos(o+uFeet.w*8.0+4.0))*0.5; vec2 d=B.xz-H.xz; float l=max(length(d),0.02); d/=l; float hh=max(H.y-0.030,0.0), hb=max(B.y-0.022,0.0), r=0.11+0.55*min(hh,hb); vP=vec2(position.x*(l*0.5+r*2.0),position.y*r*2.0); vF=vec4(l*0.5,r,hh,hb); vec2 c=(H.xz+B.xz)*0.5+d*vP.x+vec2(-d.y,d.x)*vP.y; gl_Position=projectionMatrix*viewMatrix*vec4(iP.x+c.x,iP.y+0.012,iP.z+c.y,1.0); }`;
const FOOT_F = /* glsl */ `varying vec2 vP; varying vec4 vF; void main(){ float x=clamp(vP.x,-vF.x,vF.x), h=mix(vF.z,vF.w,x/(2.0*vF.x)+0.5), q=length(vec2(vP.x-x,vP.y)); float a=0.90*exp(-h*13.0)*exp(-pow(q/(0.034+h*0.5),2.0)*0.55)+0.42*exp(-h*3.5)*exp(-pow(q/vF.y,2.0)*1.5); gl_FragColor=vec4(0.0,0.0,0.0,min(a,0.94)); }`;

type Set_ = { s: THREE.InstancedBufferAttribute; g: THREE.InstancedBufferGeometry; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; v: THREE.InstancedBufferAttribute; e: THREE.InstancedBufferAttribute; d: THREE.InstancedBufferAttribute; n: number };
/** how many of those near by breathe visibly and have their feet grounded one by one */
const NEARBY = 110;
export class Company {
  readonly group = new THREE.Group(); readonly mirrorGroup = new THREE.Group(); /** coarse figures for the shadow map */ readonly shadow: THREE.BufferGeometry[] = [];
  readonly uni = { tPos: { value: null as THREE.Texture | null }, tNor: { value: null as THREE.Texture | null }, tPos0: { value: null as THREE.Texture | null }, tNor0: { value: null as THREE.Texture | null }, uBt: { value: new THREE.Vector2() }, uVat: { value: new THREE.Vector3(TW, 1, 64) } };
  static readonly GLSL = VAT;
  private P: Pack | null = null; private work: Generator<void> | null = null; private main: Set_[] = []; private aux: Set_[] = []; private spots: One[] = []; private star: [number, number, number] = starFor(0, WHEEL.z); private fr = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private ball = new THREE.Sphere(); private own: { dispose(): void }[] = []; private beats = 0;
  constructor(private ctx: Ctx, private U: NU) { this.group.name = 'company'; this.mirrorGroup.name = 'company-mirror'; this.group.visible = this.mirrorGroup.visible = false; }
  get ready() { return !!(this.uni.tPos0.value || this.uni.tPos.value); }
  private feet: { g: THREE.InstancedBufferGeometry; m: THREE.Mesh } | null = null; private breath: { g: THREE.InstancedBufferGeometry; s: THREE.InstancedBufferAttribute; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; m: THREE.Mesh } | null = null; private head = { value: 0 };
  async build(scene: THREE.Scene, fx: THREE.Scene) {
    try { this.P = unpack(await loadBytes(this.ctx.base + 'nave/company.bin')); } catch { this.P = null; } const P = this.P; if (!P) return; const lv = this.ctx.quality.level; this.spots = company(lv >= 3 ? 1 : lv >= 1 ? 0.6 : 0.36); { const S0 = starFor(0, WHEEL.z); sleep(this.spots, o => this.place(o, 0, S0)); } this.uni.uVat.value.set(TW, P.rows, P.FR);
    const pos = new Float32Array(P.V * 3), am = new Uint8Array(P.V * 4); for (const [mat, off, nu, nv, closed] of P.pieces) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = off + j * nu + i; pos.set([v, i / (closed ? nu : nu - 1), j / (nv - 1)], v * 3); am[v * 4] = mat; am[v * 4 + 1] = P.free[v]; }
    const idx = (step: number, fingers: boolean) => { const I: number[] = []; for (const [mat, off, nu, nv, closed] of P.pieces) { const cloth = mat > 1 && mat < 5; const tiny = nu === 6; if ((tiny && !fingers) || (step > 4 && mat === 0 && nu === 8 && nv === 9)) continue; const cap = step > 4 ? 4 : 2; let s = cloth ? step : tiny ? 1 : Math.min(step, nu <= 8 ? 2 : cap); while (s > 1 && (nu - (closed ? 0 : 1)) % s) s >>= 1; let t = cloth ? step : tiny ? 1 : Math.min(step, cap); while (t > 1 && (nv - 1) % t) t >>= 1; for (let j = 0; j + t < nv; j += t) for (let i = 0; i < (closed ? nu : nu - 1); i += s) { const a = off + j * nu + i, b = off + j * nu + ((i + s) % nu), c = a + t * nu, d = b + t * nu; I.push(a, b, c, b, d, c); } } return new THREE.BufferAttribute(new Uint16Array(I), 1); };
    const ap = new THREE.BufferAttribute(pos, 3), a2 = new THREE.BufferAttribute(new Float32Array(P.V * 2), 2); for (let v = 0; v < P.V; v++) a2.setXY(v, am[v * 4], am[v * 4 + 1] / 255);
    const set = (I: THREE.BufferAttribute): Set_ => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', ap); g.setAttribute('aM', a2); g.setIndex(I); const n = this.spots.length, p = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), q = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), v = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), e = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), d = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), s = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); for (const a of [p, q, v, e, d, s]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', p); g.setAttribute('iQ', q); g.setAttribute('iV', v); g.setAttribute('iE', e); g.setAttribute('iD', d); g.setAttribute('iS', s); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); this.own.push(g); return { s, g, p, q, v, e, d, n: 0 }; };
    const L0 = idx(1, true), L1 = idx(2, true), L2 = idx(4, false), L3 = idx(8, false); this.main = [set(L0), set(L1), set(L2), set(L3)]; this.aux = [set(L1), set(L2), set(L3)]; for (const a of this.aux) this.shadow.push(a.g);
    const mat = gbufferMaterial(this.ctx.U, { name: 'nave-company', side: THREE.DoubleSide, uniforms: { ...this.U, ...this.uni, uPrevVP: (this.ctx.U as any).uPrevViewProj } as any, vertex: VERT, fragment: FRAG }); this.own.push(mat); const put = (s: Set_, to: THREE.Group) => { const m = new THREE.Mesh(s.g, mat); m.frustumCulled = false; m.name = 'dancers'; to.add(m); }; this.main.forEach(s => put(s, this.group)); this.aux.forEach(s => put(s, this.mirrorGroup)); scene.add(this.group, this.mirrorGroup); this.work = this.decode(); try { this.rest(await loadBytes(this.ctx.base + 'nave/statues.bin')); } catch { /* then they sleep in the middle of the dance */ } if (!this.uni.tPos0.value) { for (const o of this.spots) o.pose = -1; let i = 0; while (!this.work.next().done) if (++i % 6 === 0) await this.ctx.breathe(); this.work = null; }
    { const h = P.pieces.find(p => p[0] === 5)!; this.head.value = h[1] + Math.round((h[3] - 1) * 0.335) * h[2] + Math.round(h[2] / 4); const g = new THREE.InstancedBufferGeometry(), V: number[] = [], I: number[] = []; for (const k of [0, 1]) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) V.push(x, y, k); I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); const p = new THREE.InstancedBufferAttribute(new Float32Array(NEARBY * 4), 4), q = new THREE.InstancedBufferAttribute(new Float32Array(NEARBY * 4), 4); p.setUsage(THREE.DynamicDrawUsage); q.setUsage(THREE.DynamicDrawUsage); const rs = new THREE.InstancedBufferAttribute(new Float32Array(NEARBY * 2), 2); rs.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iS', rs); g.setAttribute('iP', p); g.setAttribute('iQ', q); g.instanceCount = 0; const bm = fxMaterial(this.ctx.U, { name: 'nave-breath', uniforms: { ...this.U, ...this.uni, uHead: this.head } as any, vertex: BREATH_V, fragment: BREATH_F, blend: 'add' }); const m = new THREE.Mesh(g, bm); m.frustumCulled = false; m.visible = false; m.renderOrder = 4; m.name = 'breath'; fx.add(m); this.breath = { g, p, q, s: rs, m }; this.own.push(g, bm);
      const ft = P.pieces.filter(z => z[0] === 0 && z[2] === 8 && z[3] === 9), fg = new THREE.InstancedBufferGeometry(); fg.setAttribute('position', g.attributes.position); fg.setIndex(g.index); fg.setAttribute('iP', p); fg.setAttribute('iQ', q); fg.setAttribute('iS', rs); fg.instanceCount = 0; const fm = fxMaterial(this.ctx.U, { name: 'nave-feet', uniforms: { ...this.uni, uFeet: { value: new THREE.Vector4(ft[0]?.[1] ?? 0, ft[1]?.[1] ?? 0, 1, 6) } } as any, vertex: FOOT_V, fragment: FOOT_F, blend: 'alpha' }); const f = new THREE.Mesh(fg, fm); f.frustumCulled = false; f.visible = false; f.renderOrder = -2; f.name = 'feet'; fx.add(f); this.feet = { g: fg, m: f }; this.own.push(fg, fm); }
  }
  /** the poses of the sleepers: small, and there from the first moment */
  private rest(b: ArrayBuffer) {
    const P = this.P!, [id, N, V] = new Int32Array(b, 0, 3); if (id !== 0x3153564e || V !== P.V) return; const S = new Int16Array(b, 12), H = N * P.rows, pt = new Uint16Array(TW * H * 4), nt = new Uint8Array(TW * H * 4), half = THREE.DataUtils.toHalfFloat, X = new Float32Array(V * 3); let o = 0;
    for (let k = 0; k < N; k++) { for (let a = 0; a < 3; a++) { let l = 0; for (let v = 0; v < V; v++) { l = ((l + S[o++]) << 16) >> 16; X[v * 3 + a] = l / 4000; } } const at = k * P.rows * TW * 4;
      for (const [, off, nu, nv, cl] of P.pieces) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = off + j * nu + i, i0 = (off + j * nu + (cl ? (i + nu - 1) % nu : Math.max(0, i - 1))) * 3, i1 = (off + j * nu + (cl ? (i + 1) % nu : Math.min(nu - 1, i + 1))) * 3, j0 = (off + Math.max(0, j - 1) * nu + i) * 3, j1 = (off + Math.min(nv - 1, j + 1) * nu + i) * 3, c = v * 3; const ax = X[i1] - X[i0], ay = X[i1 + 1] - X[i0 + 1], az = X[i1 + 2] - X[i0 + 2], bx = X[j1] - X[j0], by = X[j1 + 1] - X[j0 + 1], bz = X[j1 + 2] - X[j0 + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = 1 / (Math.hypot(nx, ny, nz) + 1e-9); nx *= l; ny *= l; nz *= l; let h = 0; for (let q = 0; q < 3; q++) h += ((X[i0 + q] + X[i1 + q] + X[j0 + q] + X[j1 + q]) * 0.25 - X[c + q]) * (q ? (q > 1 ? nz : ny) : nx);
        const q = at + v * 4; pt[q] = half(X[c]); pt[q + 1] = half(X[c + 1]); pt[q + 2] = half(X[c + 2]); nt[q] = nx * 127 + 128; nt[q + 1] = ny * 127 + 128; nt[q + 2] = nz * 127 + 128; nt[q + 3] = Math.min(255, Math.max(0, 128 - (h / Math.sqrt(ax * ax + ay * ay + az * az + 1e-9)) * 500)); } }
    const tex = (d: any, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d, TW, H, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; this.own.push(t); return t; }; this.uni.tPos0.value = tex(pt, THREE.HalfFloatType); this.uni.tNor0.value = tex(nt, THREE.UnsignedByteType);
  }
  /** movements back into places, one frame of one dance at a time, so that the evening never stutters */
  private *decode(): Generator<void> {
    const P = this.P!, { V, FR, rows, cloth } = P, H = P.clips.length * FR * rows, pt = new Uint16Array(TW * H * 4), nt = new Uint8Array(TW * H * 4), half = THREE.DataUtils.toHalfFloat; const nb = [0, 1, 2, 3].map(() => new Int32Array(V)); for (const [, off, nu, nv, closed] of P.pieces) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = off + j * nu + i; nb[0][v] = off + j * nu + (closed ? (i + nu - 1) % nu : Math.max(0, i - 1)); nb[1][v] = off + j * nu + (closed ? (i + 1) % nu : Math.min(nu - 1, i + 1)); nb[2][v] = off + Math.max(0, j - 1) * nu + i; nb[3][v] = off + Math.min(nv - 1, j + 1) * nu + i; }
    const Y = new Float32Array(V * 3), X = new Float32Array(V * 3), M = new Float32Array(V * 3); for (let c = 0; c < P.clips.length; c++) {
      const C = P.clips[c], B: Float32Array[] = []; let o = C.at; for (let k = 0; k < C.K; k++) { const b = new Float32Array(V * 3); for (let a = 0; a < 3; a++) { let last = 0; for (let v = 0; v < V; v++) { let z = 0, s = 0, e = 0; do { e = P.raw[o++]; z |= (e & 127) << s; s += 7; } while (e & 128); if (v === cloth) last = 0; last += (z >>> 1) ^ -(z & 1); b[v * 3 + a] = last * C.q[v < cloth ? 0 : 1]; } } B.push(b); if (k % 8 === 7) yield; } for (let i = 0; i < V * 3; i++) M[i] = C.mean[i] / 8192;
      for (let f = 0; f < FR; f++) { X.set(M); for (let k = 0; k < C.K; k++) { const w = C.co[k * FR + f], b = B[k]; if (Math.abs(w) < 0.004) continue; for (let i = 0; i < V * 3; i++) X[i] += w * b[i]; } for (let pass = 0; pass < 2; pass++) { Y.set(X); for (let v = 0; v < cloth; v++) { const i = v * 3, a = nb[0][v] * 3, b = nb[1][v] * 3, e = nb[2][v] * 3, g = nb[3][v] * 3; for (let q = 0; q < 3; q++) X[i + q] = Y[i + q] * 0.44 + 0.14 * (Y[a + q] + Y[b + q] + Y[e + q] + Y[g + q]); } }
        const at = (c * FR + f) * rows * TW * 4;
        for (let v = 0; v < V; v++) { const i0 = nb[0][v] * 3, i1 = nb[1][v] * 3, j0 = nb[2][v] * 3, j1 = nb[3][v] * 3, i = v * 3; const ax = X[i1] - X[i0], ay = X[i1 + 1] - X[i0 + 1], az = X[i1 + 2] - X[i0 + 2], bx = X[j1] - X[j0], by = X[j1 + 1] - X[j0 + 1], bz = X[j1 + 2] - X[j0 + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9); nx *= l; ny *= l; nz *= l; const h = ((X[i0] + X[i1] + X[j0] + X[j1]) * 0.25 - X[i]) * nx + ((X[i0 + 1] + X[i1 + 1] + X[j0 + 1] + X[j1 + 1]) * 0.25 - X[i + 1]) * ny + ((X[i0 + 2] + X[i1 + 2] + X[j0 + 2] + X[j1 + 2]) * 0.25 - X[i + 2]) * nz;
          const q = at + v * 4; pt[q] = half(X[i]); pt[q + 1] = half(X[i + 1]); pt[q + 2] = half(X[i + 2]); nt[q] = nx * 127 + 128; nt[q + 1] = ny * 127 + 128; nt[q + 2] = nz * 127 + 128; nt[q + 3] = Math.min(255, Math.max(0, 128 - (h / Math.sqrt(ax * ax + ay * ay + az * az + 1e-9)) * 500)); } yield; } }
    const tex = (d: any, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d, TW, H, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; this.own.push(t); return t; }; this.uni.tPos.value = tex(pt, THREE.HalfFloatType); this.uni.tNor.value = tex(nt, THREE.UnsignedByteType); this.P = null;
  }
  /** k = awakening. The work of unpacking is spread over the evening; if the light is about to come it is finished at once */
  /** how the hall lights each of them while it sleeps, and when the edge will reach them */
  settle(at: (x: number, y: number, z: number, e: number[]) => void) { const e = [0, 0, 0, 0, 0, 0]; for (const o of this.spots) { const x = o.sx, z = o.sz; at(x, o.sy + 1.2, z, e); o.E = [e[0], e[1], e[2]]; o.D = [e[3], e[4], e[5]]; o.kw = Math.min(0.985, reachedAt(x, o.sy + 0.9, z)); o.f0 = (((o.ahead * 2.37 + o.tone * 31) % 8) + 8) % 8; } }
  private place(o: One, A: number, S: [number, number, number]): [number, number, number] { if (!o.r) return [o.x, o.z, Math.PI + o.yaw]; const a = o.a + A, p = onFloor(o.r, a, S), t = p[0] / o.half, x = p[0] / Math.pow(1 + t * t * t * t, 0.25), z = p[1]; return [x, z, (o.look === 0 ? Math.atan2(-x, WHEEL.z - z) : o.look === 1 ? Math.atan2(Math.cos(a), -2.1 * Math.sin(a)) : Math.PI) + o.yaw]; }
  private base = 0;
  update(k: number, beats: number, cut: boolean, dt: number, star: [number, number, number]) {
    if (this.work) { const all = k > 0.27, t0 = performance.now(); while (this.work) { if (this.work.next().done) this.work = null; else if (!all && performance.now() - t0 > (k > 0.01 ? 5 : 1.6)) break; } }
    const jump = cut || Math.abs(beats - this.beats) > 0.5; this.uni.uBt.value.set(beats, jump ? beats : this.beats); this.beats = beats; this.group.visible = this.ready; if (this.breath && !this.group.visible) this.breath.m.visible = this.feet!.m.visible = false; if (!this.group.visible) return;
    // everyone takes one step on every beat. Whoever the rider passes turns after him and makes room
    /* they fell asleep on the bars of the window; when the edge has passed, each finds the way to the bar that now goes round */ const T = turnOf(beats); if (cut) this.base = 0; else if (k < 0.4) this.base = Math.round(T / (Math.PI / 6)) * (Math.PI / 6); const A = T - this.base, S0 = starFor(0, WHEEL.z), S: [number, number, number] = this.star, P = this.ctx.player, R = P?.pos, vx = P?.vel?.x ?? 0, vz = P?.vel?.z ?? 0, sp = Math.hypot(vx, vz), low = !!R && R.y < 4; S[0] = star[0]; S[1] = star[1]; S[2] = star[2];
    for (const o of this.spots) {
      const wk = k >= o.kw, u = k >= 1 ? 1 : Math.min(1, Math.max(0, (k - o.kw) / Math.min(0.2, 1 - o.kw))), w = u * u * (3 - 2 * u); let x = o.sx, z = o.sz, yaw = o.syaw, y = o.sy; if (w > 0) { const [x1, z1, a1] = this.place(o, A * w, S); let da = a1 - yaw; da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2; x += (x1 - x) * w; z += (z1 - z) * w; yaw += da * w; y += (o.y - y) * Math.min(1, w * 1.6); } o.cy = y; o.out_ = o.pose < 0 ? 1 : k >= 1 ? 1 : Math.min(1, Math.max(0, (k - o.kw) / Math.min(0.07, 1 - o.kw))); o.out_ *= o.out_ * (3 - 2 * o.out_);
      /* the dance: asleep everyone stands still somewhere in it; woken, each finds into the canon within a few bars */ o.qh = o.ph; if (!wk) { o.ph = o.f0 - beats; if (jump) o.qh = o.ph; else o.qh = o.f0 - this.uni.uBt.value.y; } else if (jump && k >= 1) o.ph = o.qh = o.ahead; else { let d = o.ahead - o.ph; d -= Math.round(d / 8) * 8; o.ph += Math.max(-0.5 * dt, Math.min(0.5 * dt, d)); } o.wake = wk ? 1 : 0;
      { /* room around the one who raises her hand, and for whoever looks at her */ const q = x - HERO_AT[0], w_ = z - HERO_AT[1], d = Math.hypot(q, w_); if (d < 2.5) { x = HERO_AT[0] + (q / (d || 1)) * 2.5; z = HERO_AT[1] + (w_ / (d || 1)) * 2.5; } }
      let ty = 0, ox = 0, oz = 0; if (low && wk) { const dx = x - R!.x, dz = z - R!.z, d = Math.hypot(dx, dz); if (d < 9) { const w = 1 - Math.min(1, Math.max(0, (d - 3.5) / 5.5)); let a = Math.atan2(-dx, -dz) - yaw; a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2; ty = a * w * 0.85; if (d < 3.4) { let nx = dx, nz = dz; if (sp > 2) { const q = (dx * vz - dz * vx) / (sp * sp); nx = vz * (q || 0.01); nz = -vx * (q || 0.01); } const l = Math.hypot(nx, nz) || 1, m = (3.4 - d) * 0.62; ox = (nx / l) * m; oz = (nz / l) * m; } } }
      const e = 1 - Math.exp(-dt * 7), e2 = 1 - Math.exp(-dt * (Math.abs(ox) + Math.abs(oz) > 0.01 ? 9 : 1.3)), e3 = 1 - Math.exp(-dt * (ty !== 0 ? 5 : 0.9)); void e; o.ox += (ox - o.ox) * e2; o.oz += (oz - o.oz) * e2; o.ty += (ty - o.ty) * e3; if (cut) o.ox = o.oz = o.ty = 0;
      o.qx = o.px; o.qz = o.pz; o.px = x + o.ox; o.pz = z + o.oz; o.py = yaw + o.ty; if (jump || Math.hypot(o.px - o.qx, o.pz - o.qz) > 1) { o.qx = o.px; o.qz = o.pz; }
    }
  }
  /** where they sleep */
  get homes() { return this.spots.map(o => ({ x: o.sx, y: o.sy, z: o.sz })); }
  /** level of detail for the eye; the mirror and the shadow map take the coarse figures */
  cull(cam: THREE.PerspectiveCamera, k: number) {
    if (!this.group.visible) return; this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as any).reversedDepth); for (const s of [...this.main, ...this.aux]) s.n = 0; const c = cam.position; const add = (s: Set_, o: One) => { const n = s.n++, i = n * 4, p = s.p.array, q = s.q.array, v = s.v.array; s.s.array[n * 2] = Math.max(0, o.pose); s.s.array[n * 2 + 1] = o.out_; p[i] = o.px; p[i + 1] = o.cy; p[i + 2] = o.pz; p[i + 3] = o.py; q[i] = o.clip; q[i + 1] = o.ph; q[i + 2] = o.size; q[i + 3] = o.tone; v[i] = o.qx - o.px; v[i + 1] = o.qz - o.pz; v[i + 2] = o.qh - o.ph; v[i + 3] = o.wake; s.e.array.set(o.E, i); s.d.array.set(o.D, n * 3); };
    for (const o of this.spots) { if (o.r && wreck(o.px, o.pz)) continue; const d = Math.hypot(o.px - c.x, c.y - 1, o.pz - c.z) / k; if (d < 0.75) continue; add(this.aux[d < 14 ? 0 : d < 34 ? 1 : 2], o); this.ball.center.set(o.px, o.cy + 1.1, o.pz); this.ball.radius = 2.1; if (this.fr.intersectsSphere(this.ball)) add(this.main[d < 11 ? 0 : d < 26 ? 1 : d < 52 ? 2 : 3], o); }
    { const b = this.breath!, near = this.main[0], mid = this.main[1]; let n = 0, aw = 0; /* only who is awake has breath, and those come first */ for (const w of [1, 0]) { for (const s of [near, mid, this.main[2]]) for (let i = 0; i < s.n && n < NEARBY; i++) { if (s.v.array[i * 4 + 3] !== w) continue; (b.p.array as Float32Array).set((s.p.array as Float32Array).subarray(i * 4, i * 4 + 4), n * 4); (b.q.array as Float32Array).set((s.q.array as Float32Array).subarray(i * 4, i * 4 + 4), n * 4); (b.s.array as Float32Array).set((s.s.array as Float32Array).subarray(i * 2, i * 2 + 2), n * 2); n++; } if (w) aw = n; } b.g.instanceCount = Math.min(aw, near.n + mid.n); this.feet!.g.instanceCount = n; this.feet!.m.visible = n > 0 && this.group.visible; b.p.needsUpdate = b.q.needsUpdate = b.s.needsUpdate = true; b.m.visible = n > 0 && this.group.visible; }
    for (const s of [...this.main, ...this.aux]) { s.g.instanceCount = s.n; s.p.needsUpdate = s.q.needsUpdate = s.v.needsUpdate = s.e.needsUpdate = s.d.needsUpdate = s.s.needsUpdate = true; }
  }
  mirror(on: boolean) { const v = this.group.visible || this.mirrorGroup.visible; this.mirrorGroup.visible = on && v; this.group.visible = !on && v; }
  dispose() { this.own.forEach(o => o.dispose()); }
}
