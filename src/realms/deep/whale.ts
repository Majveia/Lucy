import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { loadBytes } from '../../core/bytes';
import { clamp, damp, lerp, rng, smooth, TAU } from '../../core/math';
import { DEEP_GLSL, EYE, EYE_AXES, RIN, ROUT, RS, matter, ringCoord, ringHeight } from './layout';

/**
 * She is the only cold light in this universe: a whale cut out of the night, with another night inside. Everything else here is amber
 * and black. Her body is a window (three shells of stars and a nebula that lie far behind the skin and shift against it), her flukes and
 * the tips of her flippers come apart into loose stars, and she lights the road, the stones, the dust and the rider blue (`dCold`).
 * She does not swim a fixed round: a course is written in the frame of the rider (right, up, ahead) and follows him with weight, so that
 * she passes near him wherever he goes. The first course is the blessing.
 */
const LEN = 600;
/** half width, back and belly along the body: enough for bumping into it and for its shadow */
const KEY = [0, 0.05, 0.1, 0.2, 0.29, 0.4, 0.6, 0.8, 0.93, 1], WID = [0.026, 0.051, 0.064, 0.081, 0.096, 0.092, 0.070, 0.043, 0.020, 0.014], BOT = [0.031, 0.055, 0.073, 0.103, 0.105, 0.099, 0.067, 0.043, 0.026, 0.014];
const cr = (K: number[], s: number) => { let i = 0; while (i < KEY.length - 2 && s > KEY[i + 1]) i++; return lerp(K[i], K[i + 1], clamp((s - KEY[i]) / (KEY[i + 1] - KEY[i]))); };

/** seconds, right, up, ahead (metres from the rider), heading (degrees, + = left of his), nose up, roll */
type K7 = [number, number, number, number, number, number, number];
interface Course { K: K7[]; /** how fast the frame follows when he turns, seconds */ turn: number; /** her voice */ call: number }
const COURSES: Record<string, Course> = {
  /* over the lens, a ceiling of stars for eight seconds, then down and across the disc */
blessing: { turn: 5, call: 5.4, K: [[0, -190, 270, -1050, -9, -8, 0], [3, -130, 172, -560, -10, -8, 0], [5, -92, 110, -185, -12, -7.5, -3], [6.5, -74, 87, -62, -15, -7, -4], [8, -48, 70, 118, -12, -6.5, -2], [9, -18, 55, 262, -11, -4, 0], [10, 30, 45, 380, -20, -2, 3], [11, 60, 43, 432, -32, -2, 6], [12, 70, 46, 442, -46, -4, 9], [13, 60, 52, 430, -60, -6, 12], [15, 26, 68, 378, -80, -9, 15], [18, 130, 70, 450, -88, -4, 8], [23, 460, 130, 690, -84, 5, 0], [32, 1500, 420, 1500, -74, 9, -4], [46, 4200, 1300, 3000, -70, 10, -2]] },
  /* eye to eye: out of the disc towards him, past his right shoulder */
  eye: { turn: 7, call: 9, K: [[0, 700, 420, 4200, 168, -6, 0], [9, 330, 150, 1500, 170, -5, 0], [15, 168, 52, 520, 175, -3, 5], [20, 128, 26, 40, 181, 0, 8], [25, 170, 44, -430, 190, 4, 4], [34, 420, 200, -1700, 196, 7, 0]] },
  /* up from behind, and for a while she keeps him company on the left */
  beside: { turn: 3.5, call: 8, K: [[0, -420, 150, -1500, -12, -4, 0], [9, -196, 52, -420, -8, -3, -4], [16, -150, 22, -40, -2, 0, -6], [25, -154, 22, 120, 1, 1, -5], [33, -230, 60, 420, 12, 5, 4], [44, -900, 420, 1700, 24, 9, 6], [56, -2400, 1200, 4200, 30, 9, 0]] },
  /* right across the way, from the night on the left into the night on the right */
  across: { turn: 9, call: 12, K: [[0, -2400, 420, 1500, -96, -5, 0], [10, -900, 170, 860, -94, -5, -4], [17, -130, 76, 560, -90, -2, -6], [24, 560, 90, 560, -84, 3, -3], [32, 1500, 300, 900, -72, 7, 0], [42, 3200, 900, 1900, -60, 8, 0]] },
  /* whoever asked for less motion sees her far off, once across the disc */
  far: { turn: 30, call: 9, K: [[0, 2300, 560, 2500, 88, -3, 0], [12, 700, 430, 1900, 90, -2, -3], [26, -700, 420, 1900, 92, 2, -3], [44, -2900, 760, 2700, 96, 4, 0]] },
};
/** when which course begins; the list goes round */
const PLAN: [number, string][] = [[0, 'blessing'], [82, 'eye'], [150, 'across'], [236, 'beside'], [330, 'blessing'], [412, 'across'], [490, 'eye']], ROUND = 570;
const calmed = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const along = (K: K7[], s: number, o: number[]) => { let i = 0; while (i < K.length - 2 && s > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], p = K[i - 1] ?? a, q = K[i + 2] ?? b, h = b[0] - a[0], u = clamp((s - a[0]) / h), u2 = u * u, u3 = u2 * u; for (let k = 1; k < 7; k++) { const ma = ((b[k] - p[k]) / (b[0] - p[0])) * h, mb = ((q[k] - a[k]) / (q[0] - a[0])) * h; o[k] = (2 * u3 - 3 * u2 + 1) * a[k] + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[k] + (u3 - u2) * mb; } return o; };

/** The humpback the Sea's sculptor made (tools/sea/forge.cpp), a copy of its own: pleats, tubercles, barnacles. aA = occlusion, cavity, material, how much of the vertex is flipper. */
async function humpback(url: string) {
  const b = await loadBytes(url), d = new DataView(b), n = d.getUint32(0, true), m = d.getUint32(4, true), lo = [8, 12, 16].map(o => d.getFloat32(o, true)), hi = [20, 24, 28].map(o => d.getFloat32(o, true)); const P = new Float32Array(n * 3), N = new Float32Array(n * 3), A = new Uint8Array(n * 4), u8 = new Uint8Array(b); let o = 32;
  for (let i = 0; i < n; i++, o += 12) { const q = [0, 1, 2].map(k => (lo[k] + ((hi[k] - lo[k]) * d.getUint16(o + k * 2, true)) / 65535) * 0.01); P[i * 3] = -q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = 0.5 - q[2]; let x = (u8[o + 6] / 255) * 2 - 1, y = (u8[o + 7] / 255) * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = Math.hypot(x, y, z) || 1; N[i * 3] = -x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = -z / l; for (let k = 0; k < 4; k++) A[i * 4 + k] = u8[o + 8 + k]; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.slice(o, o + m * 4)), 1)); return g;
}
/** how far a place of the body has come apart into stars: tips of the flippers, flukes from the root outwards. One function, twice */
const loose = (x: number, z: number, w: number) => { const s = 0.5 - z, a = Math.abs(x); return Math.max(w * smooth(0.70, 1.12, (a - 0.06) / 0.315), (1 - w) * (s > 0.93 ? smooth(0.0, 1.0, (s - 0.962) * 7.5 + (a - 0.05) * 3.6) : 0)); };
const SWIM = /* glsl */ `
uniform mat4 uW, uW0; uniform vec4 uGait, uGait0; /* phase, sideways bend, length, roll of the fins */ uniform vec4 uAns; /* seconds since the answer began, heart, how far the flippers hang, how much of her is here */
float loose(vec3 q, float w){ float s=0.5-q.z, a=abs(q.x); return max(w*smoothstep(0.70,1.12,(a-0.06)/0.315),(1.0-w)*step(0.93,s)*smoothstep(0.0,1.0,(s-0.962)*7.5+(a-0.05)*3.6)); }
vec3 swim(vec3 p, vec4 A, vec4 G, inout vec3 n){ float s=0.5-p.z, w=A.w, sd=p.x<0.0?-1.0:1.0;
  /* flippers: swept back, hanging, lagging behind the beat, curling towards the tip */
  if(w>0.0){ float u=clamp((abs(p.x)-0.06)/0.315,0.0,1.0); vec3 rt=vec3(sd*0.060,-0.049,0.208), q=p-rt, m=n; float a=sd*(0.52+0.10*sin(G.x-0.6)+0.22*u), c=cos(a), z=sin(a); q.xz=vec2(q.x*c+q.z*z,q.z*c-q.x*z); m.xz=vec2(m.x*c+m.z*z,m.z*c-m.x*z); a=sd*(-0.10-0.76*uAns.z+0.20*sin(G.x-1.2-u*1.5)+G.w*sd*0.28)*(0.55+0.55*u); c=cos(a); z=sin(a); q.xy=vec2(q.x*c-q.y*z,q.x*z+q.y*c); m.xy=vec2(m.x*c-m.y*z,m.x*z+m.y*c); p=mix(p,rt+q,w); n=normalize(mix(n,m,w)); }
  /* the beat runs down the whole spine: the head nods against it, the flukes follow through */
  float sb=mix(s,0.292,w), lz=p.z-0.5+sb; float K=0.008+0.080*sb*sb, f=G.x-4.4*sb; float Y=K*sin(f)-0.007*sin(G.x), dY=-(0.160*sb*sin(f)-K*4.4*cos(f))+0.50*cos(f+0.5)*smoothstep(0.93,1.03,s)*(1.0-w);
  float an=atan(dY), c=cos(an), z=sin(an); vec3 r=vec3(p.x,Y+p.y*c+lz*z,p.z-lz-p.y*z+lz*c); n=vec3(n.x,n.y*c+n.z*z,n.z*c-n.y*z); r.x+=G.y*(r.z*r.z-0.05); return r; }
`;
/** slots of her past that the loose stars read: one row each, its four columns and the gait */
const PAST = 40, PAST_DT = 0.2;
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), vr = new THREE.Vector3(), vu = new THREE.Vector3(), vf = new THREE.Vector3(), M = new THREE.Matrix4();

export class Whale {
  readonly len = LEN; readonly pos = new THREE.Vector3(0, -1e5, 0); body!: THREE.Mesh; private dust!: THREE.Points; /** cold light for everything that three.js lights: the rider */ readonly lamp = new THREE.DirectionalLight(0xffffff, 0); /** 0..1, how much of her is here */ here = 0; private s = -1; private name = ''; private called = false; private visit = 0;
  private U = { uW: { value: new THREE.Matrix4() }, uW0: { value: new THREE.Matrix4() }, uGait: { value: new THREE.Vector4(1.1, 0, LEN, 0) }, uGait0: { value: new THREE.Vector4(1.1, 0, LEN, 0) }, uAns: { value: new THREE.Vector4(-1, 0, 1, 0) }, tPast: { value: null as any } };
  private an = { p: new THREE.Vector3(), v: new THREE.Vector3(), yaw: 0, on: false }; private o = [0, 0, 0, 0, 0, 0, 0]; private up = 0; private bend = 0; private yaw0 = 0; private phase = 1.1; private ans = -1; private seen = -1; private past = new Float32Array(PAST * 5 * 4); private tape: { t: number; m: Float32Array }[] = []; private h3 = { h: 0, r: 0, s: 0 };
  /** radiosity of her belly: nothing else in this world has a colour like it */ readonly color = new THREE.Vector3(0.14, 2.45, 8.8);
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>) {}
  async build(scene: THREE.Scene, fx: THREE.Scene) {
    const { ctx, D, U } = this, UU = ctx.U; const G = await humpback(ctx.base + 'deep/whale.bin.gz'); const t = new THREE.DataTexture(this.past, 5, PAST, THREE.RGBAFormat, THREE.FloatType); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; U.tPast.value = t; const uni = { ...D, ...U };
    const m = gbufferMaterial(UU, { name: 'deep.whale', uniforms: uni, side: THREE.DoubleSide, vertex: DEEP_GLSL + SWIM + /* glsl */ `attribute vec4 aA; varying vec3 vW, vN, vQ, vO; varying vec4 vA; varying float vPx;
      void main(){ vec3 n=normal, n0=normal; vec3 p=swim(position,aA,uGait,n), p0=swim(position,aA,uGait0,n0); vW=(uW*vec4(p,1.0)).xyz; vO=(uW0*vec4(p0,1.0)).xyz; vN=mat3(uW)*n; vQ=position; vA=aA; vPx=distance(vW,uCam)*2.0/(uRes.y*projectionMatrix[1][1]); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragment: DEEP_GLSL + SWIM.replace('uniform mat4 uW, uW0; uniform vec4 uGait, uGait0;', 'uniform mat4 uW; uniform vec4 uGait;').split('vec3 swim(')[0] + /* glsl */ `
      varying vec3 vW, vN, vQ, vO; varying vec4 vA; varying float vPx;
      float plim(float s){ return 1.34*smoothstep(0.0,0.17,s)*(1.0-smoothstep(0.34,0.58,s))+0.02; }
      /* one shell of her sky: the star of the cell in which the ray ends. d = direction, c = size of a cell, k = share of cells that have one, r = radius; lengths of her body. x brightness, yz its own numbers */
      vec3 star(vec3 q, vec3 d, float c, float k, float r, float pw, float halo, float seed){ vec3 g=q/c, id=floor(g), h=l_hash33(id+seed); if(h.x>k) return vec3(0.0); vec3 f=g-id-0.5, e=f-(vec3(h.y,h.z,fract(h.x*57.0/k))-0.5)*0.52; e-=d*dot(e,d); float l=length(e)*c, w=max(r,pw*0.62), b=max(max(abs(f.x),abs(f.y)),abs(f.z)); return vec3((exp(-l_sq(l/w))*l_sq(r/w)+halo*exp(-l/(r*3.6)))*smoothstep(0.5,0.36,b),h.y,h.z); }
      void main(){ vec3 V=normalize(uCam-vW), Ng=normalize(vN); if(!gl_FrontFacing) Ng=-Ng; vec3 N=Ng, rd=-V, Ld=LDIR(vW); float len=uGait.z, s=0.5-vQ.z, dist=distance(uCam,vW)/len, px=vPx/len; mat3 B=mat3(uW)/len; float fin=smoothstep(0.35,0.75,vA.w), m=vA.z*3.984, bar=step(2.5,m);
        /* flukes and tips break into drops of light */
        float T=loose(vQ,vA.w), spark=0.0; if(T>0.004){ vec3 g=vQ*mix(118.0,190.0,l_hash13(floor(vQ*37.0))), id=floor(g), h=l_hash33(id+3.0); float r=mix(1.0,0.10+0.16*h.x,smoothstep(0.0,0.62,T))*mix(1.0,0.72+0.5*h.y,smoothstep(0.0,0.3,T)), d=length(g-id-0.5-(h-0.5)*0.55*smoothstep(0.0,0.5,T)); if(d>r||h.z<(T-0.55)*1.9) discard; spark=smoothstep(0.36,0.86,T)*smoothstep(r,r*0.2,d)*(0.25+1.6*h.x*h.x); }
        float det=smoothstep(0.0060,0.0006,px); vec4 k2=l_n3(vQ*17.0), k3=det>0.02?l_n3(vQ*71.0):vec4(0.5);
        /* throat pleats leave the chin together, spread between the flippers and close at the navel */
        float th=atan(abs(vQ.x),-vQ.y), f=th/plim(s)*12.5, fw=fwidth(f), gi=floor(f+0.5), gt=f-gi, gh=l_hash11(gi*7.0+(vQ.x<0.0?3.0:41.0)), gk=l_hash11(gi*13.0+5.0), pk=clamp(m,0.0,1.0)*(1.0-bar)*(1.0-fin)*smoothstep(1.0,0.40,fw);
        float ga=0.02+0.10*gk, gb=0.30+0.26*gh, taper=smoothstep(ga,ga+0.13,s)*(1.0-smoothstep(gb-0.20,gb,s)), gw=max(mix(0.012,0.046,taper*gh),fw*0.55), g=exp(-l_sq(gt/gw))*pk*taper*(0.10+0.90*gh*gh)*min(0.046/gw,1.0);
        N=normalize(N+B*((k2.gba-0.5)*0.10+(k3.gba-0.5)*0.16*det)); float nv=max(dot(N,V),0.0), nv0=max(dot(Ng,V),0.0), up=Ng.y, below=smoothstep(0.35,-0.65,up);
        /* THE OTHER NIGHT: seen through her, not painted on her. It hangs in her own frame, far behind the skin */
        vec3 ld=normalize(transpose(B)*rd), q0=transpose(B)*(vW-uW[3].xyz)/len; float pn=px/max(dist,1e-3);
        vec3 qa=q0+ld*0.95, qb=q0+ld*0.46, qc=q0+ld*0.20; float tt=uTime*0.0035; vec4 na=l_n3(qa*vec3(1.35,1.35,0.85)+vec3(0.31,tt,0.0)), nb=l_n3(qb*vec3(3.4,3.4,2.2)+(na.rgb-0.5)*0.34+vec3(0.0,0.0,tt*3.0)), nc=l_n3(qc*vec3(9.0,9.0,5.4)+(nb.rgb-0.5)*0.40);
        /* one band of it runs the length of her, torn and with a dark rift, brightest in the breast */
        float axis=exp(-dot(qb.xy,qb.xy)*3.6), breast=exp(-l_sq((q0.z-0.17)/0.30)), cl=na.r*0.46+nb.r*0.36+nc.r*0.18, neb=smoothstep(0.47,0.88,cl+0.15*axis*(0.25+0.75*breast)), rift=smoothstep(0.47,0.62,na.g*0.30+nb.r*0.30+nc.r*0.40)*smoothstep(0.17,0.02,abs(qb.y+0.05+0.20*(na.b-0.5))); neb*=1.0-0.86*rift; neb*=0.72+0.56*nc.g;
        vec3 deep=vec3(0.0030,0.0066,0.0480)*(0.34+0.9*na.r), L=deep+mix(vec3(0.0045,0.016,0.170),vec3(0.020,0.095,0.60),smoothstep(0.1,0.75,neb))*neb*(0.16+0.60*neb)*(0.30+0.95*breast*axis); L+=vec3(0.30,0.62,1.20)*l_sq(neb*neb)*neb*(0.15+1.5*smoothstep(0.48,0.70,nc.r))*(0.20+0.80*breast*axis)*0.95;
        L=mix(vec3(l_luma(L)),L,0.70)*mix(0.10,1.0,smoothstep(0.10,0.86,nv0))*0.86;
        vec3 s1=star(q0+ld*2.10,ld,0.056,0.78,0.0010,pn*(dist+2.10),0.0,11.0), s2=star(q0+ld*1.55,ld,0.043,0.60,0.0009,pn*(dist+1.55),0.0,29.0), s3=star(q0+ld*0.98,ld,0.105,0.32,0.0021,pn*(dist+0.98),0.03,53.0), s4=star(q0+ld*0.56,ld,0.215,0.20,0.0036,pn*(dist+0.56),0.030,87.0); float dim=1.0-0.75*rift;
        L+=1.35*dim*(vec3(0.72,0.84,1.12)*(s1.x*(1.1+9.0*l_sq(s1.y*s1.y))+s2.x*(0.9+8.0*l_sq(s2.z*s2.z)))+mix(vec3(0.50,0.72,1.25),vec3(1.0,0.96,0.94),s3.y)*s3.x*(2.6+4.0*s3.z))+mix(vec3(0.46,0.72,1.35),vec3(0.95,0.98,1.05),s4.y)*s4.x*(7.0+5.0*s4.z)*(0.82+0.18*sin(uTime*(0.4+0.5*s4.z)+s4.y*40.0));
        /* she is a body all the same: the window darkens where the skin turns away, and a breath of cold runs along her whole contour */
        L*=mix(0.30,1.0,smoothstep(0.02,0.40,nv0))*(0.74+0.42*below); float rimw=clamp(sqrt(2.2*vPx/(0.080*len)),0.05,0.55), edge=exp(-l_sq(nv0/rimw)); L+=vec3(0.030,0.105,0.42)*(0.34*pow(1.0-nv,3.2)+edge*0.55)*(0.5+0.9*k2.r);
        /* the grooves of the throat: thin lines of light, a slow swell travels through them */
        float sw=0.45+0.55*pow(0.5+0.5*sin(s*21.0-uTime*0.72),3.0); L*=1.0-0.20*pk*taper*smoothstep(0.30,0.05,abs(gt)); L+=vec3(0.17,0.40,0.92)*g*(0.10+0.34*sw)*(0.55+0.45*below)*(0.5+1.0*k2.r);
        /* wet skin: one long soft gleam on the back, and a gold line on the upper contour only, where the disc stands */
        vec3 key=uSunCol*dSunT(vW)*uIgn; float nl=dot(N,Ld), c0=max(dot(rd,Ld),0.0); { vec3 H=normalize(V+Ld); float a2=l_sq(l_sq(0.34+0.2*k2.b)), nh=max(dot(N,H),0.0), DD=a2/(3.1416*l_sq(nh*nh*(a2-1.0)+1.0)), F=0.03+0.97*pow(1.0-max(dot(V,H),0.0),5.0); L+=key*max(nl,0.0)*smoothstep(0.25,0.8,up)*min(DD*F*0.25/max(nv,0.12),2.5)*0.36*(1.0-smoothstep(0.01,0.12,vA.w))*(1.0-T); }
        { float ew=rimw*0.86, e2=exp(-l_sq(nv0/ew)); vec3 ra=normalize(B*vec3(vQ.x,vQ.y+0.012,0.0)+1e-4); e2*=mix(smoothstep(0.62,0.30,dot(ra,V))*smoothstep(0.05,0.45,ra.y),0.0,smoothstep(0.02,0.25,vA.w)); L+=key*vec3(1.0,0.80,0.54)*e2*smoothstep(0.02,0.50,up+0.18*c0)*(0.30+0.95*c0)*(0.55+0.9*k2.g)*(1.0-0.55*fin)*(1.0-T); }
        L+=vec3(0.50,0.78,1.35)*spark*1.9; L*=1.0-0.35*smoothstep(0.0,0.35,T)*(1.0-spark);
        /* the song: a wave of light from the brow to the flukes, brightest in the grooves */
        if(uAns.x>=0.0){ float fs=mix(s,0.29+0.4*max(abs(vQ.x)-0.06,0.0),fin), d=(fs-uAns.x*0.21+0.08)/0.050, w=exp(-d*d*step(0.0,d)*2.0-abs(d)*step(d,0.0)*0.42)*smoothstep(8.5,5.0,uAns.x); L+=vec3(0.34,0.70,1.25)*(0.22+1.3*smoothstep(0.4,0.7,k2.g)+3.0*g)*w*0.9; }
        L+=vec3(0.4,0.65,1.0)*l_pulse(vW,90.0,14.0)*(0.10+0.9*pow(1.0-nv,3.2));
        /* her eye: a small, calm star in a dark socket */ if(s>0.15&&s<0.32&&abs(vQ.x)>0.046&&fin<0.3){ vec2 e=vec2(s-0.234,vQ.y+0.027)*100.0; float ey=length(e*vec2(1.0,1.25)), pe=px*100.0; L*=1.0-0.93*exp(-ey*ey*0.20); float r=max(0.24,pe*1.15), far=l_sq(0.24/r); L+=vec3(0.84,0.94,1.08)*(exp(-l_sq(ey/r))*11.0*mix(far,1.0,0.16)+0.42*exp(-ey*2.6)*mix(far,1.0,0.3))*(0.88+0.12*sin(uTime*0.9)); L+=vec3(0.16,0.42,1.1)*exp(-l_sq((ey-1.75)/0.10))*0.20; }
        L*=mix(0.12,1.0,uIgn); lucyOut(max(L,0.0),0.0,N,vec3(0.01,0.015,0.03),0.45,0.0); vec4 pa=uPrevViewProj*vec4(vW,1.0), pb=uPrevViewProj*vec4(vO,1.0); gNrmVel.zw=clamp((pb.xy/pb.w-pa.xy/pa.w)*0.5,-1.0,1.0); }` });
    this.body = new THREE.Mesh(G, m); this.body.frustumCulled = false; this.body.name = 'whale'; this.body.visible = false; scene.add(this.body); this.lamp.color.setRGB(this.color.x, this.color.y, this.color.z).multiplyScalar(1 / this.color.z); scene.add(this.lamp, this.lamp.target);
    // ---------------------------------------------------------------- what comes loose: stars that stay behind, drift and go out
    { const P = G.attributes.position.array as Float32Array, A = G.attributes.aA.array as Uint8Array, R = rng(53), pick: number[] = [], N = Math.round(4400 * ctx.quality.density); for (let i = 0; i < P.length / 3; i++) if (loose(P[i * 3], P[i * 3 + 2], A[i * 4 + 3] / 255) > (A[i * 4 + 3] > 100 ? 0.35 : 0.08) && (A[i * 4 + 3] < 100 || i % 3 === 0)) pick.push(i); const a = new Float32Array(N * 4), b = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const k = pick[Math.floor(R() * pick.length)] ?? 0; a[i * 4] = P[k * 3]; a[i * 4 + 1] = P[k * 3 + 1]; a[i * 4 + 2] = P[k * 3 + 2]; a[i * 4 + 3] = A[k * 4 + 3] / 255; for (let j = 0; j < 4; j++) b[i * 4 + j] = R(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('aP', new THREE.BufferAttribute(a, 4)); g.setAttribute('aR', new THREE.BufferAttribute(b, 4));
      const q = fxMaterial(UU, { name: 'deep.loose', uniforms: uni, vertex: DEEP_GLSL + SWIM + /* glsl */ `attribute vec4 aP, aR; uniform sampler2D tPast; varying vec4 vC;
        void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); gl_PointSize=1.0; vC=vec4(0.0); float life=mix(1.6,7.4,aR.x*aR.x), ph=uTime/life+aR.y*17.0, f=fract(ph), a=f*life; vec3 h=l_hash33(vec3(aR.x*913.0,aR.z*577.0,floor(ph))); float j=min(a/${PAST_DT.toFixed(2)},${(PAST - 2).toFixed(1)}), w=fract(j); int i=int(j);
          vec3 c0=mix(texelFetch(tPast,ivec2(0,i),0).xyz,texelFetch(tPast,ivec2(0,i+1),0).xyz,w), c1=mix(texelFetch(tPast,ivec2(1,i),0).xyz,texelFetch(tPast,ivec2(1,i+1),0).xyz,w), c2=mix(texelFetch(tPast,ivec2(2,i),0).xyz,texelFetch(tPast,ivec2(2,i+1),0).xyz,w), p0=texelFetch(tPast,ivec2(3,i),0).xyz, p1=texelFetch(tPast,ivec2(3,i+1),0).xyz; vec4 G=mix(texelFetch(tPast,ivec2(4,i),0),texelFetch(tPast,ivec2(4,i+1),0),w);
          vec3 n=vec3(0.0,1.0,0.0), b=swim(aP.xyz,vec4(0.0,0.0,0.0,aP.w),G,n); vec3 v=(p0-p1)/${PAST_DT.toFixed(2)}, p=mix(p0,p1,w)+c0*b.x+c1*b.y+c2*b.z; p+=v*0.62*(1.0-exp(-0.55*a))/0.55; p+=(h-0.5)*(5.0+a*9.0)+vec3(sin(a*0.9+h.x*40.0),sin(a*0.7+h.y*40.0),cos(a*0.8+h.z*40.0))*a*2.6;
          vec3 d=p-uCam; float D=length(d), r=mix(0.20,0.85,l_sq(h.x*h.x)*h.x), px=r*uRes.y*projectionMatrix[1][1]/D; float e=min(l_sq(px/1.5),1.0), tw=0.55+0.45*sin(uTime*(1.1+2.4*h.y)+h.z*50.0), go=smoothstep(0.0,0.06,f)*l_sq(1.0-f)*smoothstep(3.0,16.0,D); vC=vec4(mix(vec3(0.30,0.58,1.20),vec3(0.86,0.94,1.06),h.y*h.y)*(1.2+5.5*h.z*h.z*h.z)*tw*go*e*uAns.w,px); gl_PointSize=clamp(px*2.6,2.6,26.0); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: /* glsl */ `varying vec4 vC; void main(){ float d=length(gl_PointCoord*2.0-1.0); if(d>1.0) discard; float a=exp(-d*d*mix(3.2,15.0,smoothstep(2.0,9.0,vC.w)))+0.10*exp(-d*4.0)*smoothstep(2.0,8.0,vC.w); gl_FragColor=vec4(vC.rgb*a*(1.0-smoothstep(0.8,1.0,d)),0.0); }` });
      this.dust = new THREE.Points(g, q); this.dust.frustumCulled = false; this.dust.renderOrder = 5; this.dust.name = 'loose'; this.dust.visible = false; fx.add(this.dust); }
  }
  /** true until the blessing is over */ first = true; /** whoever asked for less motion sees her from afar */ calm = calmed();
  /** a new visitor: she begins with the blessing */
  reset() { this.visit++; this.an.on = false; this.s = -1; this.name = ''; this.tape.length = 0; this.called = false; this.ans = -1; }
  /** the frame in which she swims: where he is, followed with weight; where he heads, followed slowly */
  private frame(dt: number, turn: number) { const P = this.ctx.player, A = this.an, yaw = this.ctx.rig.yaw, gap = A.p.distanceTo(P.pos); if (!A.on || gap > 700 || (dt === 0 && gap > 30)) { A.p.copy(P.pos); A.v.copy(P.vel); A.yaw = yaw; A.on = true; this.up = 0; this.tape.length = 0; return true; } if (dt > 0) { const w = 1.15, n = Math.max(1, Math.ceil(dt / 0.05)), h = dt / n; for (let i = 0; i < n; i++) { A.v.addScaledVector(v1.copy(P.pos).sub(A.p), w * w * h).addScaledVector(v2.copy(P.vel).sub(A.v), 2 * w * h); A.p.addScaledVector(A.v, h); } const d = yaw - A.yaw; A.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * damp(dt, turn); } return false; }
  /** the body at second s of a course */
  private place(K: K7[], s: number, dt: number) {
    const A = this.an, o = along(K, s, this.o), c = Math.cos(A.yaw), z = Math.sin(A.yaw), R = Math.PI / 180, p = this.pos.set(A.p.x + c * o[1] - z * o[3], A.p.y + o[2], A.p.z - z * o[1] - c * o[3]); const wy = A.yaw + o[4] * R, cp = Math.cos(o[5] * R), sp = Math.sin(o[5] * R); vf.set(-Math.sin(wy) * cp, sp, -Math.cos(wy) * cp);
    /* she never touches the road */ let need = 0; for (const [q, free] of [[0.42, 0.075], [0.14, 0.135], [-0.2, 0.10], [-0.5, 0.09]]) { const x = p.x + vf.x * q * LEN, y = p.y + vf.y * q * LEN, w = p.z + vf.z * q * LEN; /* behind his back the hill may have her tail */ if ((x - A.p.x) * -z + (w - A.p.z) * -c < -90) continue; const C = ringCoord(x, w); if (C.r < RIN || C.r > ROUT || matter(C) < 0.05) continue; const k = ringHeight(x, w, this.h3, C).h + free * LEN - y; need = Math.max(need, 0.5 * (k + Math.sqrt(k * k + 400))); } if (need > 900) need = 0; this.up = dt > 0 ? this.up + (need - this.up) * damp(dt, 0.9) : Math.max(this.up, need); p.y += this.up;
    vr.set(0, 1, 0).cross(vf).normalize(); vu.crossVectors(vf, vr); const a = -o[6] * R, ca = Math.cos(a), sa = Math.sin(a); v1.copy(vr).multiplyScalar(ca).addScaledVector(vu, sa); v2.copy(vu).multiplyScalar(ca).addScaledVector(vr, -sa); this.U.uW.value.makeBasis(v1, v2, vf).scale(v3.set(LEN, LEN, LEN)).setPosition(p); return wy;
  }
  /** her past, by age: the loose stars were born there */
  private record(t: number) { const m = new Float32Array(20), E = this.U.uW.value.elements, G = this.U.uGait.value, T = this.tape; m.set(E.slice(0, 16)); m[16] = G.x; m[17] = G.y; m[18] = G.z; m[19] = G.w; if (T.length && T[0].t >= t) T[0] = { t, m }; else T.unshift({ t, m }); while (T.length > 2 && t - T[T.length - 1].t > PAST * PAST_DT + 1) T.pop(); let k = 0; for (let j = 0; j < PAST; j++) { const q = t - j * PAST_DT; while (k < T.length - 2 && T[k + 1].t > q) k++; const a = T[k], b = T[Math.min(k + 1, T.length - 1)], u = a.t > b.t ? clamp((a.t - q) / (a.t - b.t)) : 0; for (let i = 0; i < 20; i++) this.past[j * 20 + i] = a.m[i] + (b.m[i] - a.m[i]) * u; } (this.U.tPast.value as THREE.DataTexture).needsUpdate = true; }
  update(dt: number, t: number) {
    const { ctx, U } = this, now = ctx.U.uTime.value, P = ctx.U.uPulse.value as THREE.Vector4[]; const T = (t + [0, 150, 236, 82][Math.max(this.visit - 1, 0) % 4]) % ROUND; let n = 0; while (n < PLAN.length - 1 && T >= PLAN[n + 1][0]) n++; const name = this.calm ? 'far' : PLAN[n][1], C = COURSES[name], s = T - PLAN[n][0], end = C.K[C.K.length - 1][0];
    if (this.name !== name || s < this.s - 0.5) { this.name = name; this.an.on = false; this.called = false; } this.s = s; this.first = name === 'blessing' && s < 34; U.uW0.value.copy(U.uW.value); U.uGait0.value.copy(U.uGait.value);
    /* until she is seen she stays straight behind him; from then on she has a way of her own */ const cut = this.frame(dt, s < 3.2 ? 0.3 : C.turn); this.here = s < end ? smooth(0.2, 2.6, s) * (1 - smooth(end - 6, end, s)) : 0; this.body.visible = this.dust.visible = this.here > 0.004; if (!this.body.visible) { this.lamp.intensity = 0; this.pos.y = -1e5; U.uAns.value.w = 0; this.tape.length = 0; (this.D.uWhL.value as THREE.Vector4).set(0, 0, 0, 0); return; }
    const wy = this.place(C.K, s, dt), turn = cut || dt <= 0 ? 0 : Math.atan2(Math.sin(wy - this.yaw0), Math.cos(wy - this.yaw0)) / dt; this.yaw0 = wy; this.bend += (clamp(turn * 1.5, -0.55, 0.55) - this.bend) * damp(dt, 0.8); if (dt > 0) this.phase += (dt * TAU) / 6.1; U.uGait.value.set(this.phase, this.bend, LEN, clamp(turn * 1.2, -0.5, 0.5));
    if (cut || dt === 0) { U.uW0.value.copy(U.uW.value); U.uGait0.value.copy(U.uGait.value); } this.record(t);
    /* her voice, once in every passage; and an answer whenever he sings */ if (!this.called && s > C.call) { this.called = true; if (dt > 0 && s < C.call + 0.5) ctx.audio.play('whale', { pos: this.pos, gain: 0.8, rate: 0.72 }); }
    for (const q of P) if (q.w > 0 && q.w !== this.seen) { const age = now - q.w, d = Math.hypot(q.x - this.pos.x, q.y - this.pos.y, q.z - this.pos.z); if (age > 0 && age < 9 && d < 4200 && age * 700 > d) { this.seen = q.w; this.ans = 0; ctx.audio.play('whale', { pos: this.pos, gain: 0.8, rate: 0.8 }); } } if (this.ans >= 0) { this.ans += dt; if (this.ans > 8.6) this.ans = -1; }
    U.uAns.value.set(this.ans, 0.35 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin((t * TAU) / 5.2), 6), name === 'blessing' ? smooth(11.2, 14.6, s) : 0.75, this.here); /* silence first: her light comes down a breath before she does */ const c = this.color, k = this.here * (name === 'blessing' ? smooth(2.9, 5.6, s) : 1) * this.D.uIgn.value * (1 + 0.5 * (this.ans >= 0 ? smooth(0, 1, this.ans) * (1 - smooth(4, 8, this.ans)) : 0)); (this.D.uWhL.value as THREE.Vector4).set(c.x * k, c.y * k, c.z * k, k > 1e-3 ? this.here : 0);
    /* the same light for the rider, from the nearest part of her */ v1.set(0, 0, 0.5).applyMatrix4(U.uW.value); v2.set(0, 0, -0.55).applyMatrix4(U.uW.value).sub(v1); v3.copy(v1).sub(ctx.player.pos); const L = v2.length(), q = clamp(-v3.dot(v2) / (L * L), 0.06, 0.72); v3.addScaledVector(v2, q); const d = Math.max(v3.length(), 1); this.lamp.position.copy(v3).multiplyScalar(1 / d); this.lamp.intensity = ((c.z * k * LEN * 0.11 * L) / (d * (L + 1.6 * d))) * 1.0;
  }
  /** her axis, nose to tail, and how wide the ice must open for it */
  opens(a: THREE.Vector4, b: THREE.Vector4, c: THREE.Vector4[]) { if (!this.body?.visible) { a.set(0, -1e5, 0, 1); b.set(0, -1e5, 1, 0); for (const q of c) q.set(0, -1e5, 0, 0); return; } const m = this.U.uW.value; v1.set(0, 0, 0.5).applyMatrix4(m); v2.set(0, 0, -0.55).applyMatrix4(m); a.set(v1.x, v1.y, v1.z, LEN * 0.110); b.set(v2.x, v2.y, v2.z, 0); const G = this.U.uGait.value, fl = 0.05 * Math.sin(G.x - 1.6), tl = 0.05 * Math.sin(G.x - 4.4); [[0.30, -0.13 + fl, 0.045], [-0.30, -0.13 + fl, 0.045], [0.165, tl, -0.53], [-0.165, tl, -0.53]].forEach((q, i) => { v3.set(q[0], q[1], q[2]).applyMatrix4(m); c[i].set(v3.x, v3.y, v3.z, 0); }); }
  /** how much of the crown's light she leaves at a point: the same body as in the shader, without its fins */
  shade(p: THREE.Vector3) { if (!this.body?.visible) return 1; const m = this.U.uW.value; v1.set(0, 0, 0.5).applyMatrix4(m); v2.set(0, 0, -0.55).applyMatrix4(m).sub(v1); v3.copy(EYE).addScaledVector(EYE_AXES.y, RS * 2.75).sub(p).normalize(); v4.copy(v1).sub(p); const uu = v2.lengthSq(), ud = v2.dot(v3), wu = v4.dot(v2), wd = v4.dot(v3), s = clamp((ud * wd - wu) / Math.max(uu - ud * ud, 1)); v4.addScaledVector(v2, s); const t = v4.dot(v3); if (t < 0) return 1; const k = v4.addScaledVector(v3, -t).length() - LEN * 0.110 * 0.72 * (1 - 0.88 * (Math.max(s - 0.3, 0) / 0.7) ** 2) * smooth(-0.14, 0.2, s), f = 2.5 + t * 0.011; return smooth(-f, f, k); }
  /** nobody passes through her: they are nudged along the flank */
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { if (!this.body?.visible || p.distanceTo(this.pos) > LEN * 0.6) return false; M.copy(this.U.uW.value).invert(); v1.copy(p).applyMatrix4(M); const s = 0.5 - v1.z; if (s < 0 || s > 1) return false; const R = Math.max(cr(WID, s), cr(BOT, s)) + r / LEN, q = Math.hypot(v1.x, v1.y); if (q >= R) return false; v2.set(v1.x || 1e-3, v1.y, 0).normalize().transformDirection(this.U.uW.value); push.addScaledVector(v2, (R - q) * LEN); return true; }
}
