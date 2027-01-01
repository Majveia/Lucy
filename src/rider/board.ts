import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface, markMoving } from '../core/gbuffer';
import { RIDER_GLSL, BUMP_GLSL, finish, type RiderUniforms } from './glsl';
import { smooth } from '../core/math';

const L = 0.96, NOTCH = 0.215; const SS = [0, 0.03, 0.10, 0.22, 0.38, 0.55, 0.72, 0.87, 1], WW = [0, 0.040, 0.098, 0.158, 0.201, 0.213, 0.199, 0.171, 0.138];
/** half width of the plan shape */
function half(z: number) { const s = Math.min(1, Math.max(0, (z + L) / (2 * L))); let i = 0; while (i < SS.length - 2 && s > SS[i + 1]) i++; const t = (s - SS[i]) / (SS[i + 1] - SS[i]); const m = (k: number) => k <= 0 ? (WW[1] - WW[0]) / (SS[1] - SS[0]) * 1.5 : k >= SS.length - 1 ? (WW[k] - WW[k - 1]) / (SS[k] - SS[k - 1]) : (WW[k + 1] - WW[k - 1]) / (SS[k + 1] - SS[k - 1]); const h = SS[i + 1] - SS[i], t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * WW[i] + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * WW[i + 1] + (t3 - t2) * h * m(i + 1); }
const rocker = (z: number) => (z < -0.30 ? 0.092 * Math.pow((-z - 0.30) / 0.66, 2.3) : 0) + (z > 0.42 ? 0.034 * Math.pow((z - 0.42) / 0.54, 2) : 0);
const endZ = (t: number) => L - NOTCH * Math.pow(1 - Math.min(1, Math.abs(t)), 1.12);
/** tips of the swallow tail in board space, where the light is torn off */
export const TAIL = [new THREE.Vector3(-half(L) * 0.97, 0.014, L), new THREE.Vector3(half(L) * 0.97, 0.014, L)];

/** the rail in section, from the deck to the sole: how far it stands out and how deep it lies, for a thickness of 1 */
const RAIL = [[0, 0], [0.13, 0.035], [0.23, 0.13], [0.285, 0.30], [0.30, 0.50], [0.27, 0.70], [0.18, 0.88], [0, 1]];
/** A blade 1.92 m long with 55 mm of rail: domed deck, twin channels below, a gold bevel along the deck, swallow tail. */
/** height of the rail along the board: a knife at the nose, full under his feet, still a finger thick at the tail */
const railH = (s: number) => 0.0060 + 0.0490 * smooth(0, 0.17, s) * (1 - 0.45 * smooth(0.74, 1, s));
export function boardGeometry(level: number) {
  const NS = level >= 2 ? 68 : 48, NT = level >= 2 ? 20 : 16; const pos: number[] = [], ix: number[] = [], info: number[] = [];
  const surf = (s: number, t: number, top: boolean) => { const z = -L + (endZ(t) + L) * s, x = t * half(z), r = rocker(z), a = Math.abs(t); const ends = smooth(0, 0.16, s) * (1 - 0.55 * smooth(0.72, 1, s)); if (top) return [x, r + 0.0070 + 0.0050 * (1 - Math.pow(a, 2.4)) * ends, z]; const th = railH(s) + 0.0100 * ends * (1 - Math.pow(a, 2.3)); const ch = 0.0070 * Math.exp(-(((Math.abs(x) - 0.092) / 0.030) ** 2)) * smooth(0.10, 0.30, s) * (1 - smooth(0.80, 0.98, s)); return [x, r + 0.0070 - Math.max(0.0042, th - ch), z]; };
  const outline: number[][] = []; for (let i = 0; i <= 160; i++) { const z = -L + 2 * L * (i / 160); outline.push([half(z), z]); } for (let i = 0; i <= 40; i++) { const t = 1 - i / 40, z = endZ(t); outline.push([t * half(z), z]); }
  const edge = (x: number, z: number) => { const ax = Math.abs(x); let m = 1e9; for (let i = 0; i < outline.length - 1; i++) { const a = outline[i], b = outline[i + 1], dx = b[0] - a[0], dz = b[1] - a[1]; const k = Math.min(1, Math.max(0, ((ax - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz + 1e-12))); const u = ax - a[0] - dx * k, w = z - a[1] - dz * k; m = Math.min(m, u * u + w * w); } return Math.sqrt(m); };
  const sOf = (i: number) => { const u = i / NS; return 0.5 - 0.5 * Math.cos(Math.PI * u) * (1 - 0.0) ; }, tOf = (j: number) => { const u = (j / NT) * 2 - 1; return Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.35)); };
  for (const top of [true, false]) { const b = pos.length / 3; for (let i = 0; i <= NS; i++) for (let j = 0; j <= NT; j++) { const p = surf(sOf(i), tOf(j), top); pos.push(...p); info.push(edge(p[0], p[2]), top ? 0 : 1); } for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) { const a = b + i * (NT + 1) + j, c = a + 1, d = a + NT + 1, e = d + 1; if (top) ix.push(a, d, c, c, d, e); else ix.push(a, c, d, c, e, d); } }
  // rails and tail edge: a thin rounded lip, its own surface so that it stays sharp
  const rim: number[][] = []; for (let i = 0; i <= NS; i++) rim.push([sOf(i), 1]); for (let j = NT - 1; j >= 0; j--) rim.push([1, tOf(j)]); for (let i = NS - 1; i >= 0; i--) rim.push([sOf(i), -1]);
  const K = RAIL.length - 1, b = pos.length / 3; rim.forEach(([s, t], i) => { const A = surf(s, t, true), B = surf(s, t, false); const q0 = surf(...(rim[Math.max(0, i - 1)] as [number, number]), true), q1 = surf(...(rim[Math.min(rim.length - 1, i + 1)] as [number, number]), true); let dx = q1[0] - q0[0], dz = q1[2] - q0[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; for (let k = 0; k <= K; k++) { const f = RAIL[k][1], H = A[1] - B[1], o = RAIL[k][0] * H; pos.push(A[0] + (B[0] - A[0]) * f + dz * o, A[1] - H * f, A[2] - dx * o); info.push(f * H, 2 + H); } });
  for (let i = 0; i < rim.length - 1; i++) for (let k = 0; k < K; k++) { const a = b + i * (K + 1) + k, c = a + 1, d = a + K + 1, e = d + 1; ix.push(a, c, d, c, e, d); }
  const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aEd', new THREE.Float32BufferAttribute(info, 2)); g.computeVertexNormals(); return g;
}

export function boardMaterial(U: SharedUniforms, R: RiderUniforms, motion: { value: THREE.Matrix4 }) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'board', color: 0xffffff, roughness: 0.2, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05 });
  surface(mat, U, {
    key: 'riderBoard', uniforms: { ...R }, vertexPars: 'attribute vec2 aEd; varying vec3 vB; varying vec2 vEd;', vertexTransform: 'vB=position; vEd=aEd;',
    fragmentPars: /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}
      uniform vec4 uSole[2]; varying vec3 vB; varying vec2 vEd; vec3 gAlb,gEmi; float gRou,gMet,gCC,gCCR,gH,gFar,gOcc;
      /* nothing stands without a shadow: dark where the sole touches, soft around it, wider and fainter when the heel is up */
      float sole(vec4 s){ vec2 p=vB.xz-s.xy, d=vec2(sin(s.z),cos(s.z)); vec2 q=vec2(p.x*d.y-p.y*d.x,dot(p,d)); q.x*=1.0+0.35*smoothstep(0.02,-0.12,q.y); float r=length(max(abs(q)-vec2(0.018,0.095),0.0))-0.024; float so=0.034+0.55*s.w; return (1.0-0.90/(1.0+9.0*s.w)*exp(-l_sq(max(r,0.0)/so))); }
      void put(float c, float glow){ glow*=mix(1.0,0.45,gFar); c*=mix(1.0,0.6,gFar); gAlb=mix(gAlb,R_GOLD*0.94,c); gRou=mix(gRou,0.22,c); gMet=mix(gMet,1.0,c); gCC*=1.0-0.6*c; gEmi+=uGoldE*c*glow; }
      void boardMat(){ vec2 m=vB.xz; float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, we=max(fwidth(vEd.x),1e-6); gFar=r_far(w); float e=vEd.x, ax=abs(m.x); float fl=abs(m.y)*1.1; float glow=r_seam(1.35+fl); vec4 n=l_n3(vec3(m*2.1,0.2)), n2=l_n3(vec3(m*11.0,0.6));
        float scr=l_n2(vec2(m.x*9.0,m.y*0.33+0.2),0.0).a*l_n2(vec2(m.x*2.3+m.y*0.2,m.y*0.21),0.0).r; scr=smoothstep(0.50,0.72,scr);
        gAlb=mix(vec3(0.0075,0.0068,0.0095),vec3(0.020,0.013,0.024),smoothstep(0.45,0.8,l_n3(vec3(m.x*1.2,m.y*0.45,n.r*0.4)).r)); gRou=0.17+0.10*n2.r; gMet=0.0; gCC=1.0; gCCR=0.045+0.05*smoothstep(0.5,0.7,n2.g); gEmi=vec3(0.0); gH=0.0; gOcc=1.0;
        if(vEd.y<0.5){
          gRou=mix(gRou,0.40,scr*0.7); gCCR=mix(gCCR,0.28,scr*0.6); gAlb+=0.018*scr;
          /* the worn edge belongs to the deck as well: a rail thinner than a pixel would only sparkle */ put(r_ln(e-0.0010,0.0040,we),0.35+0.9*glow); put(r_ln(e-0.0190,0.0010,we),0.12+0.9*glow); put(r_ln(e-0.0245,0.0004,we)*0.8,0.05);
          vec2 q=m-vec2(0.0,-0.015); float r=length(q), a=atan(q.x,q.y), k=L_TAU/12.0, b=abs(mod(a+k*0.5,k)-k*0.5); vec2 c=vec2(sin(b),cos(b))*r; float R3=max(max(r_ln(r-0.030,0.0008,w),r_ln(r-0.060,0.0008,w)),r_ln(r-0.092,0.0012,w)); R3=max(R3,r_ln(length(c-vec2(0.0,0.0455))-0.0118,0.0007,w)); R3=max(R3,r_ln(length(c-vec2(0.0,0.0765))-0.0098,0.0006,w)); R3=max(R3,r_ln(r-0.010,0.0009,w)); put(R3,0.10+1.2*glow);
          float st=r_ln(m.x,0.0011,w)*step(0.094,r)*step(-0.90,m.y)*step(m.y,0.70); st=max(st,r_ln(ax-0.0062,0.0004,w)*step(0.094,r)*step(-0.80,m.y)*step(m.y,0.64)*0.8); put(st,0.12+1.3*glow);
          /* lancets that open towards the nose, cross at the tail */
          float t1=(m.y+0.88)/0.40; float lx=0.050*sin(clamp(t1,0.0,1.0)*L_PI)*(1.0-0.35*t1); put(r_ln((ax-lx)*0.96,0.0008,w)*step(0.0,t1)*step(t1,1.0),0.08+0.8*glow);
          vec2 x=m-vec2(0.0,0.555); float cr=min(max(abs(x.x)-0.034,abs(x.y)-0.0032-0.10*l_sq(x.x*6.0)*0.4),max(abs(x.y)-0.050,abs(x.x)-0.0032-0.10*l_sq(x.y*5.0)*0.4)); put(r_ln(cr,0.0008,w),0.10+0.9*glow); put(r_ln(length(x)-0.0215,0.0008,w),0.08+0.8*glow);
          /* grip under the feet: pearled lacquer */
          float pad=max(smoothstep(0.155,0.140,abs(m.y+0.335)),smoothstep(0.145,0.130,abs(m.y-0.295)))*smoothstep(0.030,0.034,e)*smoothstep(0.012,0.014,ax); vec2 g=fract(mat2(0.7071,-0.7071,0.7071,0.7071)*m*190.0)-0.5; float pe=smoothstep(0.42,0.20,length(g))*(1.0-smoothstep(0.25,0.7,w*190.0)); gRou=mix(gRou,0.74,pad*0.9); gCC*=1.0-0.85*pad; gAlb=mix(gAlb,vec3(0.017,0.016,0.018),pad); gH+=0.0006*pe*pad; gOcc=sole(uSole[0])*sole(uSole[1]); gAlb*=gOcc; gEmi*=gOcc; gCC*=gOcc;
        } else if(vEd.y<1.5){
          /* the engine: two channels of light and a rose, seen when he turns over */
          float ch=exp(-l_sq((ax-0.092)/0.0075))*smoothstep(-0.74,-0.45,m.y)*smoothstep(0.78,0.50,m.y); float halo=exp(-l_sq((ax-0.092)/0.030))*smoothstep(-0.80,-0.35,m.y)*smoothstep(0.80,0.40,m.y); float run=0.62+0.38*sin(m.y*26.0+uTime*(5.0+9.0*uRide.x)); float pw=0.45+0.55*uRide.x+0.9*uRide.y; gEmi+=(uGoldE*1.5+vec3(0.35,0.30,0.25)*length(uGoldE))*ch*pw*(0.7+0.3*run)+uGoldE*halo*0.16*pw;
          float r=length(m), a=atan(m.x,m.y), k=L_TAU/12.0, b=abs(mod(a+k*0.5,k)-k*0.5); vec2 c=vec2(sin(b),cos(b))*r; float R3=max(max(r_ln(r-0.018,0.0014,w),r_ln(r-0.036,0.0012,w)),r_ln(r-0.0640,0.0016,w)); R3=max(R3,r_ln(length(c-vec2(0.0,0.050))-0.0130,0.0010,w)); put(R3,0.6+1.6*glow); gEmi+=uGoldE*exp(-r*r/0.0016)*0.35*(1.0+uRide.y); put(r_ln(e-0.0130,0.0010,we),0.18+0.9*glow);
        } else { /* rail: polished obsidian between two bevels of gold, the upper one a finger wide and worn bright */
          float H=vEd.y-2.0, wr=max(fwidth(vEd.x),1e-6), up=r_ln(vEd.x-0.0050,0.0062,wr), lo=r_ln(H-vEd.x-0.0022,0.0030,wr)*step(0.02,H), g=max(up,lo*0.8); gRou=0.10+0.10*n2.r; gCCR=0.03; gAlb=mix(vec3(0.0060,0.0055,0.0080),R_GOLD*0.96,g); gMet=g; gRou=mix(gRou,0.13+0.16*n2.b*n2.b,g); gCC=1.0-g; gEmi=uGoldE*g*mix(1.0,0.35,r_day())*(0.10+0.55*glow+0.9*uRide.z*smoothstep(-0.3,0.9,m.y)+0.7*uRide.y*smoothstep(0.0,0.9,m.y)); }
      }`,
    albedo: 'boardMat(); diffuseColor.rgb=gAlb;', roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH,1.0);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gOcc; radiance*=gOcc;',
    output: /* glsl */ `{ outgoingLight*=mix(0.35,1.0,gOcc); vec3 pw=(uMotion*vec4(vWPos,1.0)).xyz; float zz; vec2 was=r_was(pw,zz); vec3 nV=normalize(normal); float fr=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),3.0); outgoingLight+=r_around(nV,was,2.0)*(0.04+0.30*fr)*(vEd.y<0.5?0.15:1.0); vec3 wr; vec4 rim=r_rim(pw,nV,0.0,wr); outgoingLight+=rim.rgb*rim.w*0.6; { float dn=saturate(-(mat3(uInvView)*nV).y+0.15); outgoingLight+=r_back(clamp(was-vec2(0.0,0.09),0.03,0.97),2.2)*vec3(1.10,0.86,0.58)*dn*(vEd.y>1.5?0.85:vEd.y>0.5?0.42:0.0); if(gMet>0.5) outgoingLight+=r_glint(nV,was,16.0)*R_GOLD*(vEd.y>1.5?1.3:0.5); } }`,
  });
  // from straight behind, the deck looks into the light at a flat angle: a real lacquer would turn white there. This one stays obsidian, a dim mirror under bright gold
  finish(mat, { key: 'board', lights: 'float dg=vEd.y<0.5?1.0-gMet:0.0; /* a low sun ahead would turn the whole deck into its mirror */ material.clearcoat=gCC*(1.0-0.88*dg); material.roughness=mix(material.roughness,max(material.roughness,0.42),dg); material.clearcoatRoughness=clamp(gCCR+geometryRoughness,0.045,1.0); float dk=vEd.y<0.5?1.0-gMet:0.0; material.clearcoatF90=mix(1.0,0.16,dk); material.specularColorBlended*=1.0-0.75*dk; material.specularF90*=1.0-0.95*dk;' }); markMoving(mat, motion, U); return mat;
}
