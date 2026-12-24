import * as THREE from 'three';
import type { Ctx, GroundHit } from '../../core/types';
import { fxMaterial, gbufferMaterial, sunShadowUniforms, SUN_SHADOW_GLSL } from '../../core/scene-kit';
import { clamp, rng, smooth, TAU } from '../../core/math';
import { bankData, BANK_N, DEEP_GLSL, LOOK0, PROF_N, matter, RING_GLSL, RIN, RIVER, ringCoord, ROUT, R0, TH0, ringHeight, ringProfile, type H3, type RC } from './layout';

const KEEP = `vec2(${LOOK0.x.toFixed(1)},${(LOOK0.z + 7).toFixed(1)})`;

/**
 * The rings of Abay. From far away they are a sheet of single scattering whose optical depth, dust share and colour
 * come from one radial profile; close by the same profile decides which cells of a hashed grid hold a pebble, a shard
 * or a mountain of ice. Six levels, each four times the size of the last, fade into one another, so there is no
 * distance at which the picture changes its mind.
 */
// cell size m, radius of the disc in cells, high-poly radius in cells, smallest and largest piece as a share of the cell, chance
export const LEVELS = [
  /* drawn as grains, see below */ { c: 0.6, n: 0, hi: 0, a: 0.035, b: 0.17, p: 0, th: 0.9 }, { c: 2.4, n: 15, hi: 5, a: 0.035, b: 0.15, p: 0.70, th: 0.7 }, { c: 9.6, n: 25, hi: 5, a: 0.030, b: 0.15, p: 0.75, th: 0.5 },
  { c: 38.4, n: 28, hi: 4, a: 0.035, b: 0.17, p: 0.62, th: 0.35 }, { c: 153.6, n: 24, hi: 3, a: 0.03, b: 0.13, p: 0.50, th: 0.2 }, { c: 614.4, n: 16, hi: 2, a: 0.022, b: 0.068, p: 0.42, th: 0.1 },
];
// ------------------------------------------------------------------ the integer hash of glsl.ts, on the CPU
const u32 = (x: number) => x >>> 0; const flb = new Float32Array(1), ulb = new Uint32Array(flb.buffer); void flb; void ulb;
const pcg3 = (x: number, y: number, z: number, o: number[]) => { let a = u32(x), b = u32(y), c = u32(z); a = u32(Math.imul(a, 1664525) + 1013904223); b = u32(Math.imul(b, 1664525) + 1013904223); c = u32(Math.imul(c, 1664525) + 1013904223); a = u32(a + Math.imul(b, c)); b = u32(b + Math.imul(c, a)); c = u32(c + Math.imul(a, b)); a = u32(a ^ (a >>> 16)); b = u32(b ^ (b >>> 16)); c = u32(c ^ (c >>> 16)); a = u32(a + Math.imul(b, c)); b = u32(b + Math.imul(c, a)); c = u32(c + Math.imul(a, b)); o[0] = (a & 0xffffff) / 0x1000000; o[1] = (b & 0xffffff) / 0x1000000; o[2] = (c & 0xffffff) / 0x1000000; };

const PIECE_GLSL = /* glsl */ `
uniform sampler2D tProf; uniform vec4 uLv; /* cell, radius in cells, level, chance */ uniform vec4 uLs; /* smallest, largest, scatter */ uniform vec2 uBase;
uvec3 r_pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 r_h(vec3 c){ return vec3(r_pcg(uvec3(ivec3(c)))&0xffffffu)/16777216.0; }
/* where the piece of this cell floats and how big it is (w; 0 = the cell is empty) */
vec4 piece(vec2 id, out vec3 h2, out vec4 pf){ vec3 h=r_h(vec3(id,uLv.z*7.0+3.0)); h2=r_h(vec3(id,uLv.z*7.0+5.0)); vec2 p=(id+0.12+0.76*h.xy)*uLv.x; vec2 rc=ringUV(p); float r=rc.x, x=(r-RIN)/(ROUT-RIN); pf=textureLod(tProf,vec2(x,0.5),clamp(log2(uLv.x*0.25),0.0,6.0));
  float big=step(1.5,uLv.z); vec4 bk=textureLod(tBank,vec2(x,0.5),clamp(log2(uLv.x*0.12),0.0,3.0)); float den=uLv.w*smoothstep(0.05,0.9,pf.r)*mix(1.0-0.6*bk.a,1.0-smoothstep(0.02,0.4,bk.a),big)*(1.0+1.6*bk.z)*ringLeft(gT,rc.y); float s=(x>0.002&&x<0.998&&h.z<den)?uLv.x*mix(uLs.x,uLs.y,h2.x*h2.x*h2.x*h2.x):0.0; s=min(s,max(distance(p,${KEEP})-4.0,0.0)*0.050); return vec4(p.x,0.0,p.y,s); }
mat3 r_rot(vec3 h, float t){ float a=(h.x*2.0-1.0), b=h.y*L_TAU, s=sqrt(max(1.0-a*a,0.0)); vec3 n=vec3(s*cos(b),a,s*sin(b)); float w=h.z*L_TAU+t, c=cos(w), q=sin(w); return mat3(c)+(1.0-c)*outerProduct(n,n)+q*mat3(0.0,n.z,-n.y,-n.z,0.0,n.x,n.y,-n.x,0.0); }
`;
const FIELD_GLSL = /* glsl */ `
uniform sampler2D tFieldA, tFieldB; uniform vec4 uWinA, uWinB; /* centre xz, size */
/* x shadow of the big pieces, y furrow depth, z glow of the furrow, w its age */
vec4 field(vec2 p){ vec2 a=(p-uWinA.xy)/uWinA.z, b=(p-uWinB.xy)/uWinB.z; float ea=max(abs(a.x),abs(a.y)), eb=max(abs(b.x),abs(b.y)); vec4 f=vec4(0.0); if(eb<0.5) f=textureLod(tFieldB,b+0.5,0.0)*(1.0-smoothstep(0.44,0.5,eb)); if(ea<0.5) f=mix(f,textureLod(tFieldA,a+0.5,0.0),1.0-smoothstep(0.42,0.5,ea)); return f; }
`;

/** self gravity gathers the ice into long clumps that lean against the orbit; sheet and grains read the same ones */
const CLUMP_GLSL = /* glsl */ `
#define CL1 vec2(u*40.0+r*0.0050,r/110.0)
#define CL2 vec2(u*200.0+r*0.0260,r/23.0)
float clump(float a, float b){ return smoothstep(0.40,0.66,a*0.62+b*0.38); }
`;
/** what an animal between the disc and the ice takes away: a = nose and half width, b = tail */
const BEAST_GLSL = /* glsl */ `
uniform vec4 uWhA, uWhB;
float beast(vec3 p, vec3 d){ vec3 a=uWhA.xyz, u=uWhB.xyz-a, w=a-p; float uu=dot(u,u), ud=dot(u,d), wu=dot(w,u), wd=dot(w,d); float s=clamp((ud*wd-wu)/max(uu-ud*ud,1.0),0.0,1.0); vec3 c=a+u*s; float t=dot(c-p,d); if(t<0.0) return 1.0; float R=uWhA.w*0.80*(1.0-0.86*l_sq(max(s-0.32,0.0)/0.68))*smoothstep(-0.12,0.16,s); return 0.06+0.94*smoothstep(R*0.72,R*1.10+t*0.030,length(p+d*t-c)); }
`;

/** A piece of broken ice: a sphere cut by random planes and bitten by shells, the way glass and old ice break. No two edges
 *  are parallel, so nothing ever closes into a hexagon. */
function chunk(seed: number, detail: number, cuts: number, bites: number, stretch: [number, number, number]) {
  const R = rng(seed), src = new THREE.IcosahedronGeometry(1, detail).attributes.position, map = new Map<string, number>(), P: number[] = [], N: number[] = [], I: number[] = [];
  const pl = Array.from({ length: cuts + 9 }, () => ({ v: R.dir().clone(), h: 0.40 + 0.40 * R() })), bt = Array.from({ length: bites }, () => { const r = 0.35 + 0.75 * R(); return { c: R.dir().clone().multiplyScalar(0.62 + r * (0.72 + 0.2 * R())), r }; });
  const d = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(); for (let i = 0; i < src.count; i++) { d.fromBufferAttribute(src, i).normalize(); const key = d.x.toFixed(4) + d.y.toFixed(4) + d.z.toFixed(4); let k = map.get(key); if (k === undefined) { let best = 1.3; n.copy(d); for (const w of pl) { const c = d.dot(w.v); if (c > 0.02 && w.h / c < best) { best = w.h / c; n.copy(w.v); } } for (const w of bt) { const b = d.dot(w.c), D = b * b - w.c.lengthSq() + w.r * w.r; if (D <= 0) continue; const t = b - Math.sqrt(D); if (t > 0.12 && t < best) { best = t; n.copy(w.c).addScaledVector(d, -t).normalize(); } } q.copy(d).multiplyScalar(best); k = P.length / 3; P.push(q.x * stretch[0], q.y * stretch[1], q.z * stretch[2]); n.set(n.x / stretch[0], n.y / stretch[1], n.z / stretch[2]).lerp(d, 0.06).normalize(); N.push(n.x, n.y, n.z); map.set(key, k); } I.push(k); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); return g;
}

export const PROPS: [number, number, number][] = [[3018, 0.30, 1], [3440, -0.06, 1.3], [4128, 0.30, 1.2], [4966, -0.35, 2.0], [3300, 3.0, 1.5], [4380, 4.2, 2]];
const TRAIL = 420;

export class Rings {
  readonly prof: Float32Array; readonly U: Record<string, { value: any }>; pieces: { m: THREE.Mesh; l: number }[] = []; sheet!: THREE.Mesh; dust!: THREE.Points; private grain: THREE.Points[] = []; line!: THREE.Mesh; private rtA: THREE.WebGLRenderTarget; private rtB: THREE.WebGLRenderTarget; private fs = new THREE.Scene(); private fcam = new THREE.OrthographicCamera(); private winU = { value: new THREE.Vector4() }; private shadeMeshes: { m: THREE.Mesh; l: number }[] = [];
  private tp = new Float32Array(TRAIL * 2 * 4); private ts = new Float32Array(TRAIL * 2 * 4); private tg!: THREE.BufferGeometry; private pts: { x: number; y: number; z: number; t: number; k: number }[] = []; private last = new THREE.Vector3(1e9, 0, 0); private clock = 0; private live = { x: 0, y: 0, z: 0, t: 0, k: 0 };
  private hits: GroundHit[] = Array.from({ length: 24 }, () => ({ y: 0, n: new THREE.Vector3(0, 1, 0), kind: 'ice' as const })); private hi = 0; private h3: H3 = { h: 0, r: 0, s: 0 };
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>, private sun: any) {
    this.prof = ringProfile(); const half = new Uint16Array(PROF_N * 4); for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(this.prof[i]); const t = new THREE.DataTexture(half, PROF_N, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    const bk = bankData(), hb = new Uint16Array(bk.length); for (let i = 0; i < hb.length; i++) hb[i] = THREE.DataUtils.toHalfFloat(bk[i]); const tb = new THREE.DataTexture(hb, BANK_N, 1, THREE.RGBAFormat, THREE.HalfFloatType); tb.magFilter = THREE.LinearFilter; tb.minFilter = THREE.LinearMipmapLinearFilter; tb.generateMipmaps = true; tb.wrapS = tb.wrapT = THREE.ClampToEdgeWrapping; tb.needsUpdate = true; D.tBank = { value: tb };
    const rt = (n: number) => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }); const q = ctx.quality.level; this.rtA = rt(q >= 2 ? 1024 : 512); this.rtB = rt(q >= 2 ? 1024 : 512);
    this.U = { tProf: { value: t }, tFieldA: { value: this.rtA.texture }, tFieldB: { value: this.rtB.texture }, uWinA: { value: new THREE.Vector4(0, 0, 560, 0) }, uWinB: { value: new THREE.Vector4(0, 0, 5200, 0) }, uWhA: { value: new THREE.Vector4(0, -1e5, 0, 1) }, uWhB: { value: new THREE.Vector4(0, -1e5, 0, 0) }, uProps: { value: PROPS.map(([r, a, s]) => new THREE.Vector4(r, a, s, 0)) } };
  }
  build(scene: THREE.Scene, fx: THREE.Scene) {
    const { ctx, D } = this, UU = ctx.U, q = ctx.quality.level; const all = { ...D, ...this.U, ...sunShadowUniforms(this.sun) };
    // ---------------------------------------------------------------- the sheet: a fan around the lens, drawn from far to near
    { const NR = [120, 150, 180, 200, 230][q], NA = [144, 176, 208, 240, 288][q]; const v = new Float32Array((NR + 1) * (NA + 1) * 3); let k = 0; for (let i = 0; i <= NR; i++) for (let j = 0; j <= NA; j++) { v[k++] = i === NR ? 0 : 0.7 * Math.exp((1 - i / NR) * Math.log(15500 / 0.7)); v[k++] = (j / NA) * TAU; v[k++] = 0; } const ix = new Uint32Array(NR * NA * 6); k = 0; for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) { const a = i * (NA + 1) + j, b = a + NA + 1; ix[k++] = a; ix[k++] = b; ix[k++] = a + 1; ix[k++] = a + 1; ix[k++] = b; ix[k++] = b + 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1));
      const frag = `#define R_ZERO ${R0.toFixed(1)}\n` + DEEP_GLSL + RING_GLSL + FIELD_GLSL + SUN_SHADOW_GLSL + CLUMP_GLSL + BEAST_GLSL + /* glsl */ `
        varying vec3 vP; varying float vSw; uniform sampler2D tProf; uniform vec4 uProps[${PROPS.length}];
        /* rubble too small to stand for itself: one round lump in every cell, never a lattice */ float lumps(vec2 p, float cell){ vec2 q=p/cell, c=floor(q); vec3 h=l_hash32(c+7.0), k=l_hash32(c+91.0); float r=0.07+0.30*k.x*k.x*k.x; vec2 f=q-c-0.5-(h.xy-0.5)*(1.0-2.0*r); return step(h.z,0.42)*(1.0-smoothstep(r*0.45,r,length(f)))*(0.3+1.6*k.y); }
        float glint(vec2 p, vec3 V, float cell){ vec2 q=p/cell, c=floor(q); vec3 h=l_hash32(c); vec2 f=q-c-0.2-0.6*h.xy; float d=dot(f,f); float a=fract(h.z+dot(V,h*2.0-1.0)*5.0+uTime*0.02); return exp(-d*110.0)*smoothstep(0.86,1.0,a)*(0.35+h.y); }
        void main(){
          vec2 p=vP.xz; vec2 dpx=dFdx(p), dpy=dFdy(p); vec2 rc=ringUV(p); float r=rc.x, th=rc.y, run=gT; vec2 dr=vec2(dot(gE,dpx),dot(gE,dpy))/gK, dl=vec2(dot(vec2(-gE.y,gE.x),dpx),dot(vec2(-gE.y,gE.x),dpy)); float x=(r-RIN)/(ROUT-RIN); if(x<=0.0||x>=1.0) discard;
          vec3 V=uCam-vP; float dist=length(V); V/=max(dist,1e-3); float fr=length(dr), fs=max(length(fwidth(p)),1e-4); float S=ringS(); bool far=run>600.0;
          #ifdef STREAM
          if(dist<=700.0||!far) discard;
          #else
          if(far&&dist>700.0) discard;
          #endif
          vec3 hN=ringH(p,1.0-smoothstep(1.5,9.0,fr)); if(abs(vP.y-hN.x)>5.0+0.035*dist+30.0*step(700.0,dist)) discard;
          vec4 pf=textureGrad(tProf,vec2(x,0.5),vec2(dr.x/(ROUT-RIN),0.0),vec2(dr.y/(ROUT-RIN),0.0)); vec4 bk=textureGrad(tBank,vec2(x,0.5),vec2(dr.x/(ROUT-RIN),0.0),vec2(dr.y/(ROUT-RIN),0.0)); float tau=pf.r, dust=pf.g, alb=pf.b, hue=pf.a;
          /* where a whale comes up through the ice it opens a pool with a bright rim */
          float rim=0.0; { vec3 a=vP-uWhA.xyz, b=uWhB.xyz-uWhA.xyz; float t=clamp(dot(a,b)/max(dot(b,b),1.0),0.0,1.0); float d=length(a-b*t), R=uWhA.w*(1.15-0.9*l_sq(t-0.35)); if(d<R*3.0){ float n=l_n2(p*0.033,0.0).r-0.5; d+=n*R*0.7; tau*=smoothstep(R*0.92,R*1.12,d); rim=exp(-l_sq((d-R*1.12)/(R*0.10))); alb=mix(alb,1.0,rim*0.6); tau+=rim*1.2; } }
          /* what the Eye has taken is gone, and it goes in threads */
          float tear=run+(run>0.0?520.0*(sin(r*0.041)+sin(r*0.113+2.0)*0.6+sin(r*0.29)*0.3)*smoothstep(2600.0,4000.0,run):0.0); tau*=ringLeft(run<0.0?run:max(tear,0.0),th); if(S>0.0) tau*=mix(1.0,smoothstep(0.0,0.5,uIgn*1.9-(1.0-clamp(run/4900.0,0.0,1.0))-0.02),min(S*6.0,1.0)); /* nothing flows before the Eye opens; then the river is drawn from its far end */
          /* propellers: small moons that drag an S through the ice */
          for(int i=0;i<${PROPS.length};i++){ vec4 q=uProps[i]; float a=th-q.y; a-=L_TAU*floor(a/L_TAU+0.5); float s=a*q.x/(q.z*300.0), d=(r-q.x)/(q.z*22.0); if(abs(s)>2.6||abs(d)>5.0) continue; float sg=sign(s), e=exp(-abs(s)*1.4)*smoothstep(0.0,0.08,abs(s)); float c=d*sg-0.9-0.45*sqrt(abs(s)); float gap=exp(-c*c*2.2)*e, w=exp(-l_sq(c-1.35)*3.0)*e+0.6*exp(-l_sq(c+1.3)*4.0)*e; tau*=1.0-0.93*gap; tau+=w*0.9*step(0.02,pf.r); }
          /* Grooves. A ring is a record: from afar everything varies with the radius and nothing with the angle. The grooves are
             read at the scale of the pixel that looks at them and handed from octave to octave; only within a few hundred metres
             do the clumps appear, sheared by the orbit, then crust, then grains */
          float u=th/L_TAU; vec2 du=dl/((run>=0.0?R_ZERO:r)*L_TAU); vec4 wa=l_n2(p*0.00083,log2(fs*0.21));
          float gl=log2(max(fr*9.0,0.05)), g0=floor(gl), gf=gl-g0; /* four octaves whose weights slide with the scale: none ever switches on or off */ vec4 q0=l_n2(vec2(u*2.0+g0*0.37,r*exp2(-g0)),0.0), q1=l_n2(vec2(u*2.0+(g0+1.0)*0.37,r*exp2(-g0-1.0)),0.0), q2=l_n2(vec2(u*2.0+(g0+2.0)*0.37,r*exp2(-g0-2.0)),0.0), q3=l_n2(vec2(u*2.0+(g0+3.0)*0.37,r*exp2(-g0-3.0)),0.0);
          vec2 st2=((q0.rg-0.5)*(1.0-gf)+(q1.rg-0.5)+(q2.rg-0.5)+(q3.rg-0.5)*gf)*0.72; float stk=st2.x; float hueN=l_n2(vec2(0.31+u,r/83.0),log2(fr*3.1+1e-3)).b+0.6*l_n2(vec2(0.77+u,r/19.0),log2(fr*13.5+1e-3)).g-0.8; float fm=sqrt(max(min(length(dpx),length(dpy)),1e-5)*fs); float hl=log2(max(fm,0.0008)*9.0), h0=floor(hl), hf=hl-h0; float a0=h0*2.4, a1=a0+2.4; float dstg=(mix(lumps(mat2(cos(a0),sin(a0),-sin(a0),cos(a0))*p,exp2(h0)),lumps(mat2(cos(a1),sin(a1),-sin(a1),cos(a1))*p,exp2(h0+1.0)),hf)-0.035)*mix(0.70,0.45,smoothstep(120.0,900.0,dist)); float grn=stk*0.9+dstg*0.7;
          float f2=(1.0-smoothstep(0.5,1.8,fr))*(1.0-smoothstep(3.0,10.0,fs)), f3=(1.0-smoothstep(0.20,0.65,fr))*(1.0-smoothstep(1.4,4.5,fs));
          vec4 c1=wa, c2=f2>0.0?textureGrad(tNoise2,vec2(u*151.0+r*0.010,r/13.0),vec2(du.x*151.0,dr.x/13.0),vec2(du.y*151.0,dr.y/13.0)):vec4(0.5), c3=f3>0.0?textureGrad(tNoise2,vec2(u*900.0+r*0.036,r/3.7),vec2(du.x*900.0,dr.x/3.7),vec2(du.y*900.0,dr.y/3.7)):vec4(0.5);
          /* nearest third: no lines, clumps; far away: the same grooves at half their contrast */
          float nw=1.0-smoothstep(170.0,820.0,dist), gk=mix(0.10,0.72,smoothstep(110.0,620.0,dist))*mix(1.0,0.45,smoothstep(500.0,1700.0,dist)); vec4 w1=vec4(0.5), w2=vec4(0.5); if(nw>0.0){ w1=textureGrad(tNoise2,CL1,vec2(du.x*40.0+dr.x*0.005,dr.x/110.0),vec2(du.y*40.0+dr.y*0.005,dr.y/110.0)); w2=textureGrad(tNoise2,CL2,vec2(du.x*200.0+dr.x*0.026,dr.x/23.0),vec2(du.y*200.0+dr.y*0.026,dr.y/23.0)); } float clp=clump(w1.r,w2.r);
          /* what the hole pulls on does not stay a groove: long torn threads, more of them the further the river has come */ float pull=0.45+0.75*smoothstep(0.0,2600.0,run); vec4 w3=textureGrad(tNoise2,vec2(u*21.0+r*0.0016,r/57.0),vec2(du.x*21.0+dr.x*0.0016,dr.x/57.0),vec2(du.y*21.0+dr.y*0.0016,dr.y/57.0)), w4=textureGrad(tNoise2,vec2(u*67.0+r*0.0043+0.4,r/19.0),vec2(du.x*67.0+dr.x*0.0043,dr.x/19.0),vec2(du.y*67.0+dr.y*0.0043,dr.y/19.0)); float thr=(w3.r-0.5)*1.3+(w4.r-0.5)*0.9; tau*=clamp(1.0+2.6*thr*pull,0.06,2.4); alb*=clamp(1.0+1.9*thr*pull,0.16,2.2);
          float calm=bk.a, k1=0.0, k2=(c2.r-0.5)*f2*0.5, k3=(c3.r-0.5)*f3*0.5; stk*=gk; st2*=gk; grn=stk*0.9+dstg*0.9; tau*=max(1.0+1.2*(k2+k3)*(1.0-0.6*calm)+1.0*stk,0.05); tau*=mix(1.0,0.06+2.1*clp,nw*(1.0-0.55*calm)); alb*=clamp(1.0+(0.9*k2+1.3*k3)*(1.0-0.5*calm),0.15,1.8)*clamp(1.0+2.0*stk+1.05*dstg+nw*(w2.g-0.5)*1.2,0.10,2.6);
          vec4 fd=field(p); tau*=1.0-0.94*fd.y; if(tau<0.0015) discard;
          vec2 er=gE, es=vec2(-er.y,er.x); vec3 N0=ringN(p,hN), N=N0; float near=1.0-smoothstep(14.0,110.0,dist);
          /* combed powder: grooves that follow the orbit, finer on the calm lanes; ripples, crust and grain up to the lens */
          float gr=sin(r*L_TAU/0.42+1.2*sin(u*L_TAU*900.0+k2*4.0))*(1.0-smoothstep(0.05,0.16,fr))*calm*0.05; float g2=0.0;
          vec3 Ld0=LDIR(vP); vec4 m1=l_n2(p*0.61,log2(fs*156.0)), m2=l_n2(p.yx*2.9+0.17,log2(fs*742.0)); float rid=(0.5-abs(c3.b-0.5)*2.0)*f3, crust=smoothstep(0.30,0.72,m1.b+0.35*(m2.r-0.5));
          N=normalize(N+vec3(er.x,0.0,er.y)*st2.y*0.36+vec3(Ld0.x,0.0,Ld0.z)*dstg*0.20); float nr=k3*0.62+rid*0.24+k2*0.30+gr*0.13+g2*0.075, na=(c3.g-0.5)*0.20*f3+(c2.g-0.5)*0.07*f2; vec2 mic=((m1.rg-0.5)*0.46+(m2.rg-0.5)*0.46)*near*(1.0-0.45*calm); N=normalize(N+vec3(er.x*nr+es.x*na+mic.x,0.0,er.y*nr+es.y*na+mic.y));
          alb*=mix(1.0,(0.86+0.20*crust)*(0.62+0.76*m2.b),near);
          vec3 rd=-V, Ld=LDIR(vP); float side=dot(N0,V)>=0.0?1.0:-1.0; vec3 Nv=N*side; float mv=max(abs(dot(N0,V)),0.02), ms=dot(N,Ld); float m0=max(abs(ms),0.004); float same=smoothstep(-0.015,0.015,ms*side);
          m0=mix(m0,max(m0,0.02),0.8); float refl=m0/(m0+mv)*(1.0-exp(-tau*(1.0/mv+1.0/m0))); float df=m0-mv; float tra=abs(df)<0.004?tau/m0*exp(-tau/m0):m0/df*(exp(-tau/m0)-exp(-tau/mv));
          float c=dot(Ld,rd); float pd=mix(l_hg(c,0.30),l_hg(c,0.78),0.50)*12.566; float pr=0.62+0.55*l_sq(max(-c,0.0))+0.35*max(c,0.0); float ph=mix(pr,pd,clamp(dust*0.92,0.0,1.0));
          float tie=0.0, sh=vSw*(1.0-0.94*fd.x); if(dist<150.0) sh*=l_sunShadow(vP+N*0.15); /* the board floats: a soft contact ties the long shadow to its feet */ { vec2 a=uPlayer.xz, dv=-normalize(Ld.xz); float hv=max(uPlayer.y-vP.y,0.0); vec2 w=p-a; float t=clamp(dot(w,dv),0.0,max(hv,0.7)*length(Ld.xz)/max(Ld.y,0.1)); tie=exp(-dot(w-dv*t,w-dv*t)/(0.14+0.05*hv))*exp(-max(hv-0.7,0.0)*0.45); sh*=1.0-0.90*tie; }
          sh*=beast(vP,Ld); float clr=dClear(vP), day=smoothstep(-1.2,2.0,clr), dawn=dDawn(vP); vec3 sun=uSunCol*dSunT(vP)*sh*uIgn*(1.0+0.9*dawn);
          /* dusty ringlets are gold, clean ones give the amber back as silver */ vec3 tint=mix(vec3(1.0,0.70,0.40),vec3(0.80,0.84,1.02),smoothstep(0.34,0.72,hue+0.55*hueN)); /* in the last light everything is ember */ tint=mix(vec3(1.0,0.74,0.46),tint,smoothstep(0.0,3.5,clr));
          float glade=pow(max(c,0.0),7.0); vec3 L=sun*tint*alb*(ph*(0.040+0.120*glade)*max(mix(tra,refl,same),0.0)*(1.0+0.45*gr)+0.028*alb*max(ms*side,0.0)*(1.0-exp(-tau*2.0)));
          /* the kerb of every ringlet is a wall of ice that stands in the light */ L+=sun*rim*0.10*(0.5+1.6*dstg+k2*2.0); L+=sun*alb*bk.z*smoothstep(0.02,0.4,tau)*(0.10+0.16*glade)*(0.3+1.5*c2.g)*(1.0+1.6*grn);
          /* the cold counterweight, thrown back by the air of the giant */
          float al=1.0-exp(-tau*2.2/max(mv,0.26)); al=mix(al,1.0,near*smoothstep(0.04,0.30,tau)*(1.0-fd.y)); L+=al*(0.35+0.65*alb)*dBlue(vP,normalize(mix(Nv,N,0.6)))*(0.8+0.9*(m2.r-0.5)*near+0.8*grn)*0.85*mix(0.20,1.0,day);
          /* crystals that catch the light for a moment, at every scale the eye can still resolve */
          float gs=clamp(fm*3.4,0.014,6.0); float lv=log2(gs/0.014)*0.5, l0=floor(lv), lf=lv-l0; float gA=glint(p,V,0.021*pow(4.0,l0)), gB=glint(p,V,0.021*pow(4.0,l0+1.0)); float gg=mix(gA,gB,lf)*(1.0-smoothstep(2200.0,6000.0,dist)); L+=sun*gg*al*(0.5+4.2*pow(max(c,0.0),4.0))*(0.95+7.0*dawn);
          /* matter on its way into the disc begins to burn */
          float heat=smoothstep(1700.0,4300.0,run); if(heat>0.0){ float w=0.35+1.5*smoothstep(0.35,0.75,0.5+0.9*stk); L+=mix(vec3(1.0,0.24,0.04),vec3(1.0,0.62,0.28),heat)*heat*heat*w*al*(1.1+0.7*bk.z)*uIgn*1.5; }
          /* the furrow: walls of lit powder, sparks that cool */
          vec3 gold=mix(vec3(1.0,0.62,0.26),vec3(0.55,0.75,1.0),smoothstep(0.0,0.6,fd.w)); L+=gold*fd.z*(0.20+0.95*max(stk+0.25,0.0)+0.60*m2.r*m1.b+9.0*gg)*uIgn;
          L+=al*alb*(l_riderGlow(vP,Nv)*0.55+vec3(0.55,0.72,1.0)*l_pulse(vP,90.0,7.0)*(0.25+1.3*smoothstep(0.4,0.8,c3.r+0.4*k2)));
          L*=1.0-0.65*tie;
          /* the world steps back a little behind the rider */ { vec3 tr=uPlayer+vec3(0.0,1.0,0.0)-uCam; float D=length(tr); if(dist>D+3.0&&D<40.0){ float q=length(cross(tr/D,rd))*D; L*=1.0-0.34*exp(-q*q/6.0); } }
          /* what lies behind the giant's air is dimmed by it */
          if(dist>-dot(uCam,rd)){ vec3 air=dAir(uCam,rd); L*=air; al*=air.g; }
          /* near the lens the sheet stops being a sheet: the rubble carries the picture and the dust between it opens onto the void. Only the calm road stays */
          float res=smoothstep(24.0,420.0,dist); float veil=mix(clamp(0.00+0.24*clp+0.6*stk+0.35*dstg,0.0,0.45),clamp(0.09+0.30*clp+0.5*stk+0.35*dstg,0.02,0.55),calm); veil=max(veil,clamp(fd.z*1.4,0.0,0.9)); veil*=mix(0.45,1.0,smoothstep(10.0,140.0,dist)); float open=mix(veil,1.0,res); L*=open; al*=open;
          al=clamp(al,0.0,1.0); if(al<0.004) discard; gl_FragColor=vec4(max(L,0.0),al); }`;
      const shade = `vec2 lv=uEye.xz-p; float ll=length(lv), te=(uEye.y-h.x)/ll, oc=0.0; vec2 l=lv/ll; float s=28.0; for(int i=0;i<6;i++){ float hs=ringF(p+l*s,0.0).x; oc=max(oc,(hs-h.x-s*te)/(3.0+s*0.035)); s*=2.0; } vSw=1.0-clamp(oc,0.0,1.0);`;
      const m = fxMaterial(UU, { name: 'deep.sheet', blend: 'premul', uniforms: all, vertex: DEEP_GLSL + RING_GLSL + `varying vec3 vP; varying float vSw; void main(){ float d=position.x; vec2 p=uCam.xz+d*vec2(cos(position.y),sin(position.y)); vec3 h=d<760.0?ringH(p,1.0-smoothstep(260.0,760.0,d)):ringF(p,0.0); vP=vec3(p.x,h.x,p.y); ${shade} gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`, fragment: frag }); m.depthWrite = true; this.sheet = new THREE.Mesh(g, m); this.sheet.frustumCulled = false; this.sheet.renderOrder = -50; this.sheet.name = 'sheet'; fx.add(this.sheet);
      // the stream has its own skin: the fan is too coarse for a road that climbs a kilometre
      { const NA2 = 230, NR2 = 90, v2 = new Float32Array((NA2 + 1) * (NR2 + 1) * 3), i2 = new Uint32Array(NA2 * NR2 * 6); let q2 = 0; for (let i = 0; i <= NA2; i++) for (let j = 0; j <= NR2; j++) { v2[q2++] = RIN + 10 + ((ROUT - RIN - 20) * j) / NR2; v2[q2++] = 560 + ((RIVER.end1 + 500 - 560) * (NA2 - i)) / NA2; v2[q2++] = 0; } q2 = 0; for (let i = 0; i < NA2; i++) for (let j = 0; j < NR2; j++) { const a = i * (NR2 + 1) + j, b = a + NR2 + 1; i2[q2++] = a; i2[q2++] = b; i2[q2++] = a + 1; i2[q2++] = a + 1; i2[q2++] = b; i2[q2++] = b + 1; } const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(v2, 3)); g2.setIndex(new THREE.BufferAttribute(i2, 1));
        const m2 = fxMaterial(UU, { name: 'deep.stream', blend: 'premul', defines: { STREAM: '' }, uniforms: all, vertex: DEEP_GLSL + RING_GLSL + `varying vec3 vP; varying float vSw; void main(){ float t=position.y, k=1.0-${(1 - RIVER.squeeze).toFixed(3)}*smoothstep(0.0,${RIVER.lift1.toFixed(1)},t), rb=${RIVER.R.toFixed(1)}+(position.x-${R0.toFixed(1)})*k, an=t/${RIVER.R.toFixed(1)}; vec2 N=vec2(${Math.cos(TH0).toFixed(8)},${Math.sin(TH0).toFixed(8)}), T=vec2(${Math.sin(TH0).toFixed(8)},${(-Math.cos(TH0)).toFixed(8)}); vec2 p=N*(rb*cos(an)+${(R0 - RIVER.R).toFixed(1)})+T*(rb*sin(an)); vec3 h=ringH(p,0.0); vP=vec3(p.x,h.x,p.y); float lift=ringS(); ${shade} vSw=mix(vSw,1.0,lift); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.0); }`, fragment: frag }); m2.depthWrite = true; const o = new THREE.Mesh(g2, m2); o.frustumCulled = false; o.renderOrder = -49; o.name = 'stream'; fx.add(o); } }

    // ---------------------------------------------------------------- pieces
    const dt = [5, 6, 8, 10, 14][q]; const lo = [chunk(11, 1, 7, 2, [1.1, 0.7, 1.35]), chunk(12, 1, 8, 3, [1.25, 0.72, 0.95])], hi = [chunk(21, dt, 9, 5, [1.0, 0.74, 1.35]), chunk(22, dt, 7, 7, [1.45, 0.62, 0.86]), chunk(29, dt, 10, 4, [0.8, 1.15, 0.95]), chunk(35, dt, 6, 8, [1.2, 0.85, 1.05])], mid = [chunk(41, 3, 8, 4, [1.0, 0.72, 1.4]), chunk(42, 3, 7, 5, [1.35, 0.66, 0.9]), chunk(43, 3, 9, 3, [0.85, 1.1, 0.9])];
    const vert = DEEP_GLSL + RING_GLSL + PIECE_GLSL + FIELD_GLSL + /* glsl */ `
      attribute vec2 aO; varying vec3 vW, vN, vL; varying vec4 vI; varying vec3 vB;
      void main(){ vec3 h2; vec4 pf; vec2 id=uBase+aO; vec4 q=piece(id,h2,pf); float s=q.w; if(s<=0.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); vW=vN=vL=vB=vec3(0.0); vI=vec4(0.0); return; }
        vec3 hh=ringH(q.xz,1.0); vec3 h3=r_h(vec3(id,uLv.z*7.0+6.0)); vec3 up=ringN(q.xz,hh); float fl=(h3.y*h3.y*h3.y); vec3 c=vec3(q.x,hh.x,q.z)+up*(s*(h2.y-0.62)*0.9+uLs.z*fl*(h3.z<0.5?-1.0:1.0)*step(uLv.z,2.5));
        /* the wake throws the small ones aside */
        float gl=0.0; if(uLv.z<2.5){ vec4 fd=field(q.xz); float e=1.2; vec2 gd=vec2(field(q.xz+vec2(e,0.0)).y-field(q.xz-vec2(e,0.0)).y,field(q.xz+vec2(0.0,e)).y-field(q.xz-vec2(0.0,e)).y); float k=fd.y; c.xz-=gd*1.5; c.y+=k*(0.4+2.2*h3.x)*(1.0-0.5*k); gl=max(k*0.8,fd.z); }
        float d=distance(c,uCam); s*=1.0-smoothstep(0.66,0.98,d/(uLv.x*uLv.y)); if(uLv.z<2.5) s=min(s,0.042*max(d-0.8,0.0)); 
        vec3 st=mix(vec3(0.72),vec3(1.28),h3.zxy); mat3 R=r_rot(vec3(h2.yz,h3.x),uTime*0.05*(h3.y-0.5)*4.0/(1.0+uLv.z)); vec3 lp=position*st; vec3 w=c+R*(lp*s); vN=R*normalize(normal/st); vL=lp; vW=w; vI=vec4(h2.x,s,pf.a,gl); vB=h3;
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`;
    const frag = DEEP_GLSL + FIELD_GLSL + SUN_SHADOW_GLSL + BEAST_GLSL + /* glsl */ `
      varying vec3 vW, vN, vL; varying vec4 vI; varying vec3 vB; uniform samplerCube tSkyC;
      void main(){ vec3 V=normalize(uCam-vW), Ng=normalize(cross(dFdx(vW),dFdy(vW))), Ld=LDIR(vW); if(dot(Ng,vN)<0.0) Ng=-Ng; vec3 N=normalize(mix(Ng,normalize(vN),0.12)); if(dot(N,V)<0.0) N=normalize(N+V*(-dot(N,V)+0.02)); float dist=distance(uCam,vW), px=dist*0.0011; float s=max(vI.y,0.01); vec3 rd=-V;
        /* broken ice: clean conchoidal faces, crushed white along the edges, dust in the hollows */
        float far=1.0-smoothstep(0.03,0.16,px/s); vec4 n1=l_n3(vL*0.31+vB), n2=l_n3(vL*1.15+vB.zxy); vec4 n3=vec4(0.5); if(s>0.10&&far>0.0) n3=l_n3(vL*s*0.9+vB*3.0); float shell=length(vL-(vB*2.6-1.3)); vec3 rip=normalize(vL-(vB*2.6-1.3)+1e-4)*sin(shell*34.0+n1.r*9.0)*smoothstep(0.52,0.75,n2.g);
        N=normalize(N+((n2.gba-0.5)*0.34+(n3.gba-0.5)*0.55*smoothstep(0.1,1.2,s)+rip*0.07)*far);
        float edge=smoothstep(0.12,0.50,1.0-abs(dot(Ng,normalize(vN+1e-4))))+smoothstep(0.30,0.75,1.0-abs(dot(Ng,normalize(vL+1e-4))))*0.5; float frost=0.18+0.70*smoothstep(0.42,0.86,n2.r*0.34+n3.r*0.34+0.34*edge+0.10*N.y);
        float nv=max(dot(N,V),0.02), nl=dot(N,Ld), c=dot(rd,Ld); vec4 fd=field(vW.xz); float lift=smoothstep(0.0,1.0,(vL.y*0.5+0.5)); float sh=1.0-0.94*fd.x*(1.0-lift*0.6); if(dist<150.0) sh*=l_sunShadow(vW+N*(0.05+0.02*s)); sh*=beast(vW,Ld); float day=smoothstep(-1.2,2.0,dClear(vW)), dawn=dDawn(vW); vec3 sun=uSunCol*dSunT(vW)*sh*uIgn*(1.0+1.6*dawn);
        vec3 tint=mix(vec3(1.0,0.92,0.82),vec3(0.80,0.92,1.06),clamp(vI.z+0.5*(vB.x-0.5),0.0,1.0)); vec3 alb=tint*mix(0.10,0.72,frost)*(0.65+0.45*vB.y); float rough=mix(0.13,0.60,frost);
        /* light that has been inside: a facet shows the disc behind the stone, bent and dimmed, or it shows nothing */
        float thick=(0.12+0.88*nv)*clamp(s*1.9,1.1,8.0); vec3 tr=exp(-thick*vec3(0.50,0.46,0.42)); vec3 T=refract(rd,N,0.763); float an=acos(clamp(dot(T,Ld),-1.0,1.0)); float see=0.75*exp(-l_sq((an-0.15)/0.10))+0.10*exp(-an*2.3); vec3 sss=tr*(see*(1.0-0.75*frost)+(0.012+0.30*pow(1.0-nv,3.0))*exp(-(1.0-c)*1.3)*(0.5+0.8*frost));
        vec3 H=normalize(V+Ld); float a2=l_sq(l_sq(rough)); float nh=max(dot(N,H),0.0); float D=a2/(3.1416*l_sq(nh*nh*(a2-1.0)+1.0)); float F=0.03+0.97*pow(1.0-max(dot(V,H),0.0),5.0); float sp=min(D*F*0.25/max(nv*0.5+0.5*max(nl,0.0),0.08),24.0)*max(nl,0.0);
        vec3 L=sun*(alb*max(nl,0.0)*0.318*1.5+sss+sp);
        vec3 R=reflect(rd,N); float Fr=0.03+0.97*pow(1.0-nv,5.0); L+=textureLod(tSkyC,R,1.0+rough*6.0).rgb*Fr*1.4*uIgn; float dk=dot(R,Ld); L+=uSunCol*dFall(vW)*sh*Fr*0.30*exp(-l_sq((acos(clamp(dk,-1.0,1.0))-0.13)/0.11))*(1.0-rough)*uIgn;
        /* the only other light there is: blue air of the giant, and what the lit road throws up */
        vec3 amb=mix(0.20,1.0,day)*dBlue(vW,N)*(alb*1.3+0.16*vec3(0.25,0.75,1.3)*(0.4+0.6*nv))+alb*sun*vec3(0.95,1.0,1.05)*0.045*(0.5-0.5*N.y)+dBlue(vW,N)*Fr*1.5; L+=l_riderGlow(vW,N)*alb*0.8+vec3(0.5,0.7,1.0)*l_pulse(vW,90.0,7.0)*(0.20+0.9*l_sq(1.0-nv)); L+=mix(vec3(1.0,0.62,0.26),vec3(0.55,0.75,1.0),smoothstep(0.0,0.6,fd.w))*vI.w*tr*0.35*uIgn;
        lucyOut(L+amb,clamp(l_luma(amb)/max(l_luma(L+amb),1e-4),0.0,1.0),N,alb,rough,0.0); }`;
    for (let l = 1; l < LEVELS.length; l++) {
      const L = LEVELS[l], n = Math.round(L.n * (q >= 3 ? 1 : q === 2 ? 0.86 : 0.7)); const near: number[] = [], far: number[] = []; const cells: [number, number, number][] = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.hypot(i, j); if (d <= n) cells.push([d, i, j]); } cells.sort((a, b) => a[0] - b[0]); const nr: number[][] = [[], [], [], []], md: number[][] = [[], [], []]; cells.forEach(([d, i, j], k) => (l && d <= L.hi ? nr[(k * 7 + (k >> 3)) % 4] : d <= (l ? L.hi * 2.4 : 11) ? md[(k * 5 + (k >> 2)) % 3] : far).push(i, j)); void near;
      const uni = { ...all, tSkyC: D.tSkyC, uLv: { value: new THREE.Vector4(L.c, n, l, L.p) }, uLs: { value: new THREE.Vector4(L.a, L.b, L.th, 0) }, uBase: { value: new THREE.Vector2() } }; const mat = gbufferMaterial(UU, { name: 'deep.ice', vertex: vert, fragment: frag, uniforms: uni });
      const add = (g0: THREE.BufferGeometry, o: number[]) => { if (!o.length) return; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', g0.attributes.position); g.setAttribute('normal', g0.attributes.normal); if (g0.index) g.setIndex(g0.index); g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(o), 2)); g.instanceCount = o.length / 2; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = 'ice' + l; m.renderOrder = 5 - l; m.userData.uni = uni; scene.add(m); this.pieces.push({ m, l }); };
      add(l === 0 ? lo[0] : lo[1], far); nr.forEach((o, k) => add(hi[k], o)); md.forEach((o, k) => add(mid[k], o));
      if (l >= 2) { // their long shadows, drawn into the two maps
        const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const o = cells.flatMap(c => [c[1], c[2]]); g.setAttribute('aO', new THREE.InstancedBufferAttribute(new Float32Array(o), 2)); g.instanceCount = cells.length;
        const m = fxMaterial(UU, { name: 'deep.shade', depthTest: false, uniforms: { ...uni, uWin: this.winU }, vertex: DEEP_GLSL + RING_GLSL + PIECE_GLSL + /* glsl */ `attribute vec2 aO; uniform vec4 uWin; varying vec2 vQ; varying float vF; void main(){ vec3 h2; vec4 pf; vec4 q=piece(uBase+aO,h2,pf); if(q.w<uWin.w){ gl_Position=vec4(2.0,2.0,2.0,1.0); vQ=vec2(0.0); vF=0.0; return; } vec3 Lp=LDIR(vec3(q.x,0.0,q.z)); vec2 l=normalize(Lp.xz); float len=q.w*(0.55+h2.y)*0.8*length(Lp.xz)/max(Lp.y,0.05)+q.w; vec2 t=vec2(-l.y,l.x); vec2 p=q.xz+t*position.x*q.w*1.25-l*(position.y*len*1.1-q.w*0.2); vQ=vec2(position.x*1.25,position.y*1.1); vF=q.w; gl_Position=vec4((p-uWin.xy)/uWin.z*2.0,0.0,1.0); }`, fragment: /* glsl */ `varying vec2 vQ; varying float vF; void main(){ float w=0.98-0.42*vQ.y; float s=(1.0-smoothstep(w-0.10-0.45*vQ.y,w+0.06+0.10*vQ.y,abs(vQ.x)))*(1.0-smoothstep(0.62,1.06,vQ.y)); gl_FragColor=vec4(s,0.0,0.0,0.0); }` }); m.blending = THREE.CustomBlending; m.blendEquation = THREE.MaxEquation; m.blendSrc = m.blendDst = THREE.OneFactor; m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor; const me = new THREE.Mesh(g, m); me.frustumCulled = false; me.userData.uni = uni; this.fs.add(me); this.shadeMeshes.push({ m: me, l }); }
    }

    // ---------------------------------------------------------------- grains: ice from a fist to a wheel, one to six pixels tall, never a triangle
    { const SP = [0.26, 0.84, 2.7, 8.8], NR = [[44, 46, 48, 40], [58, 60, 62, 50], [70, 74, 76, 60], [86, 92, 92, 76], [98, 106, 106, 90]][q]; SP.forEach((sp, l) => { const n = NR[l], o: number[] = []; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (i * i + j * j <= n * n) o.push(i, j, 0); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o, 3)); const uni = { ...all, uG: { value: new THREE.Vector4(sp, n, l * 11 + 31, 0) }, uBase: { value: new THREE.Vector2() } };
      const m = fxMaterial(UU, { name: 'deep.grains', blend: 'premul', uniforms: uni, vertex: DEEP_GLSL + RING_GLSL + PIECE_GLSL.replace('uniform vec4 uLv; /* cell, radius in cells, level, chance */ uniform vec4 uLs; /* smallest, largest, scatter */ uniform vec2 uBase;', 'uniform vec4 uLv, uLs; uniform vec2 uBase;') + FIELD_GLSL + CLUMP_GLSL + BEAST_GLSL + /* glsl */ `uniform vec4 uG; varying vec3 vS, vA, vL; varying vec4 vG;
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); gl_PointSize=1.0; vS=vA=vL=vec3(0.0); vG=vec4(0.0); vec2 id=uBase+position.xy; vec3 h=r_h(vec3(id,uG.z)), k=r_h(vec3(id,uG.z+5.0)); vec2 p=(id+h.xy)*uG.x; vec2 rc=ringUV(p); float r=rc.x, run=gT, x=(r-RIN)/(ROUT-RIN); if(x<=0.001||x>=0.999) return; float D0=length(vec3(p.x,uCam.y,p.y)-uCam); if(D0>uG.x*uG.y) return;
          float th=rc.y, u=th/L_TAU; vec4 pf=textureLod(tProf,vec2(x,0.5),clamp(log2(uG.x*1.4),0.0,5.0)), bk=textureLod(tBank,vec2(x,0.5),0.0); float cl=clump(textureLod(tNoise2,CL1,0.0).r,textureLod(tNoise2,CL2,0.0).r); float den=smoothstep(0.02,0.9,pf.r)*(0.10+1.15*cl)*(1.0+1.2*bk.z)*ringLeft(run,th)*mix(1.0,0.80,bk.a); if(h.z>den) return;
          vec3 hh=ringH(p,1.0); vec4 fd=field(p); float s=uG.x*mix(0.060,0.270,k.x*k.x*k.x); vec3 w=vec3(p.x,hh.x,p.y)+ringN(p,hh)*((k.y+k.z-1.0)*uG.x*0.75+fd.y*(0.3+1.5*k.y)*(1.0-0.5*fd.y)); vec3 d=w-uCam; float D=length(d); float px=s*uRes.y*projectionMatrix[1][1]/D; float f=(1.0-smoothstep(0.66,0.97,D/(uG.x*uG.y)))*(1.0-smoothstep(7.0,12.0,px))*smoothstep(0.4,1.6,D); if(f<0.01) return;
          vec3 Ld=LDIR(w); float c=dot(d/D,Ld), dw=dDawn(w), day=smoothstep(-1.2,2.0,dClear(w)); vec3 sun=uSunCol*dSunT(w)*uIgn*(1.0-0.94*fd.x)*beast(w,Ld); float tw=pow(0.5+0.5*sin(uTime*(1.5+5.0*k.z)+k.x*70.0),10.0); vec3 tint=mix(vec3(1.0,0.78,0.52),vec3(0.82,0.90,1.10),smoothstep(0.25,0.8,pf.a+0.5*(k.z-0.5))); tint=mix(vec3(1.0,0.74,0.46),tint,smoothstep(0.0,3.5,dClear(w)));
          vS=sun*tint*(0.65+1.0*k.y)*(1.0+dw*(1.5+9.0*tw)); vG=vec4(min(l_sq(px/1.7),1.0)*f,0.06+0.55*pow(max(c,0.0),5.0)+1.2*tw*0.3,k.z*6.28,px); vA=dBlue(w,vec3(0.0,1.0,0.0))*mix(0.20,1.0,day)*0.9+l_riderGlow(w,vec3(0.0,1.0,0.0))*0.35+vec3(0.5,0.7,1.0)*l_pulse(w,90.0,7.0)*0.5+mix(vec3(1.0,0.62,0.26),vec3(0.55,0.75,1.0),smoothstep(0.0,0.6,fd.w))*fd.z*0.35*uIgn;
          vec3 cr=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), cu=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]), cb=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]); vL=vec3(dot(Ld,cr),dot(Ld,cu),dot(Ld,cb)); gl_PointSize=clamp(px,1.7,12.0)+1.0; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`, fragment: /* glsl */ `varying vec3 vS, vA, vL; varying vec4 vG;
        void main(){ vec2 q=gl_PointCoord*2.0-1.0; q.y=-q.y; float an=atan(q.y,q.x)+vG.z; /* broken outline, four to six corners, no two alike */ float nc=4.0+floor(fract(vG.z*3.7)*3.0), sg=L_TAU/nc; float rim=vG.w<2.6?0.9:0.98*cos(sg*0.5)/cos(mod(an,sg)-sg*0.5)*(0.86+0.14*sin(floor(an/sg)*2.7+vG.z*5.0)); float r=length(q)/max(rim,0.3); if(r>1.0) discard; float a=vG.x*(1.0-smoothstep(1.0-0.9/max(vG.w*0.5,1.0),1.0,r)*0.9); vec3 N=vec3(q/max(rim,0.3),0.0); N.z=sqrt(max(1.0-dot(N.xy,N.xy),0.0)); if(vG.w>3.0) N=normalize(floor(N*2.0+0.5+0.4*sin(vG.z*vec3(3.0,5.0,7.0)))+N*0.25+1e-3); float nl=max(dot(N,vL),0.0); vec3 L=vS*(nl*0.52+vG.y*(0.45+0.55*r*r)*0.36)+vA*(0.35+0.40*N.y); gl_FragColor=vec4(max(L,0.0)*a,a); }` }); m.depthWrite = true; const o3 = new THREE.Points(g, m); o3.frustumCulled = false; o3.renderOrder = -40; o3.name = 'grains'; o3.userData.uni = uni; o3.userData.sp = sp; o3.userData.reach = sp * n; fx.add(o3); this.grain.push(o3); }); }

    // ---------------------------------------------------------------- the furrow
    { this.tg = new THREE.BufferGeometry(); const P = new THREE.BufferAttribute(this.tp, 4), S = new THREE.BufferAttribute(this.ts, 4); P.setUsage(THREE.DynamicDrawUsage); S.setUsage(THREE.DynamicDrawUsage); this.tg.setAttribute('aP', P); this.tg.setAttribute('aS', S); const ix = new Uint16Array((TRAIL - 1) * 6); for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; ix.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], i * 6); } this.tg.setIndex(new THREE.BufferAttribute(ix, 1)); this.tg.setDrawRange(0, 0);
      const mm = fxMaterial(UU, { name: 'deep.furrow', depthTest: false, uniforms: { uWin: this.winU }, vertex: 'attribute vec4 aS, aP; uniform vec4 uWin; varying vec4 vS; void main(){ vS=aS; gl_Position=vec4((aP.xz-uWin.xy)/uWin.z*2.0,0.0,1.0); }', fragment: 'varying vec4 vS; void main(){ float u=abs(vS.x), a=vS.y; float open=exp(-a*2.2)*vS.z; float dep=(1.0-smoothstep(0.10,0.52,u))*open; float wall=(exp(-l_sq((u-0.52)/0.16))+0.35*exp(-l_sq((u-0.80)/0.12))+0.22*exp(-u*u*5.0))*exp(-a*4.5)*vS.z*(1.0-smoothstep(0.86,1.0,u)); gl_FragColor=vec4(0.0,dep,wall,a*step(0.01,wall)); }' }); mm.blending = THREE.CustomBlending; mm.blendEquation = THREE.MaxEquation; mm.blendSrc = mm.blendDst = THREE.OneFactor; mm.blendEquationAlpha = THREE.MaxEquation; mm.blendSrcAlpha = mm.blendDstAlpha = THREE.OneFactor; const o = new THREE.Mesh(this.tg, mm); o.frustumCulled = false; this.fs.add(o); }

    // ---------------------------------------------------------------- glitter that hangs over the ice
    { const N = Math.round(5200 * ctx.quality.density), R = rng(5); const a = new Float32Array(N * 3), b = new Float32Array(N * 3); for (let i = 0; i < N; i++) { a[i * 3] = R(); a[i * 3 + 1] = R(); a[i * 3 + 2] = R(); b[i * 3] = R(); b[i * 3 + 1] = R(); b[i * 3 + 2] = R(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(b, 3));
      const m = fxMaterial(UU, { name: 'deep.glitter', uniforms: all, vertex: DEEP_GLSL + RING_GLSL + /* glsl */ `attribute vec3 aR; uniform sampler2D tProf; varying vec4 vC;
        void main(){ const float B=88.0; vec2 q=(position.xy-uCam.xz/B-floor(position.xy-uCam.xz/B)-0.5)*B; vec2 p=uCam.xz+q; vec3 h=ringH(p,1.0); float r=gU.x; float tau=textureLod(tProf,vec2((r-RIN)/(ROUT-RIN),0.5),2.0).r*ringLeft(gT,gU.y); float y=pow(position.z,3.0)*2.6-0.2; y+=sin(uTime*(0.2+0.3*aR.x)+aR.y*40.0)*0.25; vec3 w=vec3(p.x,h.x+y*(aR.z<0.2?-1.0:1.0),p.y);
          vec3 d=w-uCam; float l=length(d); float px=uRes.y*projectionMatrix[1][1]*0.5; float s=mix(0.004,0.022,aR.x*aR.x)/max(l,0.3)*px; float e=min(s*s,9.0); float c=dot(d/max(l,1e-3),LDIR(w)); float tw=pow(0.5+0.5*sin(uTime*(1.0+5.0*aR.y)+aR.z*90.0),6.0); vec3 L=uSunCol*dSunT(w)*(0.10+2.6*pow(max(c*0.5+0.5,0.0),9.0))*(0.25+4.0*tw)*uIgn+l_riderGlow(w,vec3(0.0,1.0,0.0))*3.0+vec3(0.5,0.7,1.0)*l_pulse(w,90.0,7.0)*3.0; float k=smoothstep(0.02,0.5,tau)*(1.0-smoothstep(26.0,43.0,l))*smoothstep(0.5,1.6,l); vC=vec4(L*e*k*0.55,1.0); gl_PointSize=clamp(s*2.2,3.0,12.0); gl_Position=k*e<0.002?vec4(2.0,2.0,2.0,1.0):projectionMatrix*viewMatrix*vec4(w,1.0); }`, fragment: 'varying vec4 vC; void main(){ vec2 q=gl_PointCoord*2.0-1.0; float d=dot(q,q); gl_FragColor=vec4(vC.rgb*exp(-d*3.6)*(1.0-smoothstep(0.7,1.0,d)),0.0); }' }); this.dust = new THREE.Points(g, m); this.dust.frustumCulled = false; this.dust.renderOrder = 5; fx.add(this.dust); }
  }
  /** optical depth and dust share under a point */
  tau(r: number) { const x = ((r - RIN) / (ROUT - RIN)) * PROF_N - 0.5; if (x < 0 || x >= PROF_N - 1) return 0; const i = Math.floor(x), t = x - i; return this.prof[i * 4] * (1 - t) + this.prof[i * 4 + 4] * t; }
  private rc: RC = { r: 0, th: 0, ex: 0, ez: 0, t: -1, k: 1 };
  height(x: number, z: number) { return ringHeight(x, z, this.h3, ringCoord(x, z, this.rc)).h; }
  /** matter under a point: optical depth of the profile times what the hole has left of it */
  matterAt(x: number, z: number) { const c = ringCoord(x, z, this.rc); return this.tau(c.r) * matter(c); }
  ground(p: THREE.Vector3): GroundHit | null {
    const c = ringCoord(p.x, p.z, this.rc); if (c.r < RIN + 6 || c.r > ROUT - 4) return null; const H = ringHeight(p.x, p.z, this.h3, c); if (p.y < H.h - 8 || p.y > H.h + 400) return null; if (this.tau(c.r) * matter(c) < 0.09) return null;
    const o = this.hits[(this.hi = (this.hi + 1) % this.hits.length)]; o.y = H.h; o.n.set(-(c.ex * H.r - c.ez * H.s), 1, -(c.ez * H.r + c.ex * H.s)).normalize(); return o;
  }
  private pa = [0, 0, 0]; private pb = [0, 0, 0];
  /** the same stones the shader draws, for bumping into */
  stone(l: number, i: number, j: number, o: THREE.Vector4) {
    const L = LEVELS[l], a = this.pa, b = this.pb; pcg3(i, j, l * 7 + 3, a); pcg3(i, j, l * 7 + 5, b); const x = (i + 0.12 + 0.76 * a[0]) * L.c, z = (j + 0.12 + 0.76 * a[1]) * L.c, C = ringCoord(x, z, this.rc), r = C.r, u = (r - RIN) / (ROUT - RIN); if (u < 0.002 || u > 0.998) return 0;
    const w = Math.max(1, Math.round(L.c * 0.25 / ((ROUT - RIN) / PROF_N) * 0.5)); let tau = 0; const c = Math.floor(u * PROF_N); for (let k = -1; k <= 1; k++) tau += this.prof[clamp(c + k * w, 0, PROF_N - 1) * 4] / 3; const bi = clamp(Math.floor(u * BANK_N), 0, BANK_N - 1) * 4, B = bankData(); const den = L.p * smooth(0.05, 0.9, tau) * (1 - smooth(0.02, 0.4, B[bi + 3])) * (1 + 1.6 * B[bi + 2]) * matter(C); if (a[2] >= den) return 0; const s = Math.min(L.c * (L.a + (L.b - L.a) * b[0] ** 4), Math.max(Math.hypot(x - LOOK0.x, z - LOOK0.z - 7) - 4, 0) * 0.05); if (s <= 0) return 0; o.set(x, ringHeight(x, z, this.h3, C).h + s * (b[1] - 0.62) * 0.9, z, s); return s;
  }
  private st = new THREE.Vector4();
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) {
    const R = ringCoord(p.x, p.z, this.rc).r; if (R < RIN - 60 || R > ROUT + 60 || Math.abs(p.y - this.height(p.x, p.z)) > 260) return false; let hit = false; const o = this.st;
    for (let l = 3; l < 6; l++) { const c = LEVELS[l].c; const ci = Math.floor(p.x / c), cj = Math.floor(p.z / c); for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) { if (!this.stone(l, i, j, o)) continue; const dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, d = Math.hypot(dx, dy, dz), m = o.w * 0.92 + r; if (d < m && d > 1e-4) { const k = (m - d) / d; push.x += dx * k; push.y += dy * k; push.z += dz * k; hit = true; } } } return hit;
  }
  /** call after the player moved */
  update(dt: number) {
    const { ctx } = this, cam = ctx.camera.position, pl = ctx.player; this.clock += dt;
    const over = cam.y - this.height(cam.x, cam.z); const place = (o: { m: THREE.Mesh; l: number }) => { const c = LEVELS[o.l].c; (o.m.userData.uni.uBase.value as THREE.Vector2).set(Math.floor(cam.x / c), Math.floor(cam.z / c)); }; for (const o of this.pieces) { place(o); o.m.visible = Math.abs(over) < LEVELS[o.l].c * LEVELS[o.l].n; } this.dust.visible = Math.abs(over) < 50; for (const g of this.grain) { g.userData.uni.uBase.value.set(Math.floor(cam.x / g.userData.sp), Math.floor(cam.z / g.userData.sp)); g.visible = Math.abs(over) < g.userData.reach; }
    // trail
    const h = pl.body.y - this.height(pl.pos.x, pl.pos.z); const inside = Math.abs(h) < 5 && this.matterAt(pl.pos.x, pl.pos.z) > 0.05; const sp = pl.speed; const P = this.pts; const dist = Math.hypot(pl.pos.x - this.last.x, pl.pos.z - this.last.z); if (dist > 400) { this.last.copy(pl.pos); if (P.length) P[P.length - 1].k = 0; }
    if (dt > 0 && dist > Math.max(1.1, sp * 0.028)) { P.push({ x: pl.pos.x, y: this.height(pl.pos.x, pl.pos.z), z: pl.pos.z, t: this.clock, k: inside ? clamp(1.15 - Math.abs(h) * 0.22) * smooth(1.5, 14, sp) : 0 }); this.last.copy(pl.pos); if (P.length > TRAIL) P.shift(); }
    const life = 46; while (P.length && this.clock - P[0].t > life) P.shift();
    /* the board itself is the newest point, so the furrow opens right under it */ const live = this.live; live.x = pl.pos.x; live.y = this.height(pl.pos.x, pl.pos.z); live.z = pl.pos.z; live.t = this.clock; live.k = inside ? clamp(1.15 - Math.abs(h) * 0.22) * smooth(1.5, 14, sp) : 0; const add = P.length && P.length < TRAIL ? 1 : 0, n = P.length + add, at = (i: number) => (i < P.length ? P[i] : live); for (let i = 0; i < n; i++) { const a = at(Math.max(0, i - 1)), b = at(Math.min(n - 1, i + 1)), q = at(i); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const age = (this.clock - q.t) / life; const w = 0.45 + (4.0 + 0.015 * sp) * smooth(0, 0.030, age); const o = i * 8; for (let e = 0; e < 2; e++) { const s = e ? 1 : -1; this.tp[o + e * 4] = q.x - dz * w * s; this.tp[o + e * 4 + 1] = q.y; this.tp[o + e * 4 + 2] = q.z + dx * w * s; this.tp[o + e * 4 + 3] = 0; this.ts[o + e * 4] = s; this.ts[o + e * 4 + 1] = age; this.ts[o + e * 4 + 2] = q.k; } }
    this.tg.setDrawRange(0, Math.max(0, n - 1) * 6); this.tg.attributes.aP.needsUpdate = true; this.tg.attributes.aS.needsUpdate = true;
    // the two maps
    const r = ctx.renderer, ot = r.getRenderTarget(), ac = r.autoClear; const draw = (rt: THREE.WebGLRenderTarget, W: THREE.Vector4, min: number, from: number, to: number) => { const tx = W.z / rt.width; W.x = Math.round(cam.x / tx) * tx; W.y = Math.round(cam.z / tx) * tx; this.winU.value.set(W.x, W.y, W.z, min); for (const s of this.shadeMeshes) { place(s); s.m.visible = s.l >= from && s.l <= to; } r.setRenderTarget(rt); r.setClearColor(0, 0); r.autoClear = true; r.clear(true, false, false); r.render(this.fs, this.fcam); };
    if (Math.abs(over) < 900) draw(this.rtA, this.U.uWinA.value, 0.5, 2, 5); draw(this.rtB, this.U.uWinB.value, 5, 3, 5); r.setRenderTarget(ot); r.autoClear = ac;
  }
  teleport() { this.pts.length = 0; this.last.set(1e9, 0, 0); }
  dispose() { this.rtA.dispose(); this.rtB.dispose(); this.fs.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material)?.dispose?.(); }); }
}
export const inRing = (x: number, z: number) => { const r = Math.hypot(x, z); return r > RIN && r < ROUT; };
