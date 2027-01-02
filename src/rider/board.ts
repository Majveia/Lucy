import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface, markMoving } from '../core/gbuffer';
import { RIDER_GLSL, finish, type RiderUniforms } from './glsl';
import { clamp, rng } from '../core/math';

/**
 * THE FIRST TOOL. He rides a hand axe of volcanic glass: a pointed teardrop 2.2 m long, knapped all round, polished only where he stands, its cracks mended with gold.
 * The stone is one function, used twice: the mesh is built from it, and the shader asks it again at every pixel, so a ridge stays sharp at any distance.
 *   height = lens(distance to the edge) + the lowest of many shallow shells. Where two shells meet there is a ridge: that is how flaked stone looks, because that is how it is made.
 */
const ZN = -1.13, ZT = 1.06, LEN = ZT - ZN, WID = 0.285, RIM_Y = -0.016, DECK = 0.012;
/** half width of the plan: a teardrop, widest under the rear foot */
export function half(z: number) { const u = clamp((z - ZN) / LEN); return WID * 2.4355 * Math.pow(u, 0.85) * Math.sqrt(1 - u); }
/** the same for shaders that must know where the board is */
export const HULL_GLSL = /* glsl */ `float b_half(float z){ float u=clamp((z+${(-ZN).toFixed(3)})/${LEN.toFixed(3)},1e-4,1.0); return ${(WID * 2.4355).toFixed(5)}*pow(u,0.85)*sqrt(max(1.0-u,0.0)); }\n`;
const rocker = (z: number) => (z < -0.35 ? 0.085 * Math.pow((-z - 0.35) / 0.85, 2.2) : 0) + (z > 0.45 ? 0.026 * Math.pow((z - 0.45) / 0.55, 2) : 0);

/** one blow: where the stone was struck (x, z), which way the flake ran (cos, sin), middle of the shell along that way, its half length, half width, depth, lift */
interface Scar { x: number; z: number; c: number; s: number; a: number; l: number; w: number; D: number; o: number; side: number }
const NS_MAX = 17;
function knap(seed: number, under: boolean): Scar[] {
  const r = rng(seed), out: Scar[] = []; const U = under ? [[0.05, 0.15, 0.29, 0.41, 0.56, 0.71, 0.87], [0.09, 0.22, 0.34, 0.50, 0.64, 0.80, 0.94]] : [[0.045, 0.145, 0.27, 0.40, 0.545, 0.69, 0.84], [0.085, 0.20, 0.335, 0.47, 0.615, 0.765, 0.915]];
  U.forEach((us, k) => { const sg = k ? 1 : -1; us.forEach((u0, i) => { const u = u0 + (r() - 0.5) * 0.034, z = ZN + LEN * u, h = half(z), dh = (half(z + 0.01) - half(z - 0.01)) / 0.02, n = Math.hypot(1, dh); let dx = -sg / n, dz = dh / n; const turn = (r() - 0.5) * 0.62 + (i < 2 ? sg * 0.25 : 0), ct = Math.cos(turn), st = Math.sin(turn); [dx, dz] = [dx * ct - dz * st, dx * st + dz * ct]; const gap = ((us[i + 1] ?? 1.02) - (us[i - 1] ?? -0.04)) * 0.5 * LEN; const big = r() < 0.45, reach = h * (big ? 1.22 + 0.45 * r() : 0.72 + 0.30 * r()) + 0.035; const D = (big ? 0.0125 : 0.0085) + 0.0040 * r(); out.push({ x: sg * h, z, c: dx, s: dz, a: reach * 0.44, l: reach * 0.60, w: gap * (big ? 0.66 : 0.50) * (0.9 + 0.3 * r()), D, o: (r() - 0.5) * 0.0055, side: k }); }); });
  /* three blows from the tail, one of them long */ for (const [x, a, L, w] of [[-0.085, -1.35, 0.30, 0.10], [0.02, -1.62, 0.46, 0.115], [0.115, -1.88, 0.27, 0.085]]) { let z = ZT; while (z > 0.5 && half(z) < Math.abs(x)) z -= 0.004; out.push({ x, z, c: Math.cos(a + (r() - 0.5) * 0.2), s: Math.sin(a), a: L * 0.42, l: L * 0.60, w, D: 0.0105 + 0.003 * r(), o: (r() - 0.5) * 0.003, side: 2 }); } return out.slice(0, NS_MAX);
}
const SCARS = [knap(1974, false), knap(324, true)];
const relief = (S: Scar[], x: number, z: number) => { let m = 1e3; for (const f of S) { const qx = x - f.x, qz = z - f.z, a = (qx * f.c + qz * f.s - f.a) / f.l, b = (-qx * f.s + qz * f.c) / f.w; m = Math.min(m, f.D * (a * a + b * b - 1) + f.o); } return m; };
/** distance to the plan's edge, near enough */
const inward = (x: number, z: number) => { const d = clamp((half(z + 0.008) - half(z - 0.008)) / 0.016, -3, 3); return (half(z) - Math.abs(x)) / Math.sqrt(1 + d * d); };
/** ground flat under his soles: two round pads (x, z, radius), nothing else */
const PADS = [[0.02, -0.33, 0.215], [0.04, 0.31, 0.195]];
const sinuous = (x: number, z: number) => 0.0040 * Math.sin(z * 11.0 + (x < 0 ? 0 : 2.1)) + 0.0022 * Math.sin(z * 27.0 + (x < 0 ? 1 : 4));
const top = (x: number, z: number) => { const d = Math.max(0, inward(x, z)), y = RIM_Y + 0.046 * (1 - Math.exp(-d / 0.078)) + Math.min(0.004, relief(SCARS[0], x, z)) * clamp(d / 0.03), o = Math.max(0, Math.min(...PADS.map(p => Math.hypot(x - p[0], z - p[1]) - p[2]))); return Math.min(y, DECK + 0.9 * o * o + 0.11 * o) + rocker(z); };
const under = (x: number, z: number) => { const d = Math.max(0, inward(x, z)); return RIM_Y - 0.0042 - 0.050 * (1 - Math.exp(-d / 0.088)) - Math.min(0.004, relief(SCARS[1], x, z)) * clamp(d / 0.03) + rocker(z); };
/** every blow took a bite out of the edge as well */
const bite = (z: number, k: number) => { let m = 0; for (const S of SCARS) for (const f of S) if (f.side === k) { const t = (z - f.z) / (f.w * 0.80); m = Math.max(m, (0.0045 + f.D * 0.42) * Math.max(0, 1 - t * t)); } return m; };

export function boardGeometry(level: number) {
  const NS = level >= 2 ? 72 : 48, NT = level >= 2 ? 20 : 14, pos: number[] = [], ix: number[] = [], info: number[] = []; const wide = (z: number, k: number) => Math.max(0, half(z) - bite(z, k) * clamp(half(z) / 0.06));
  /* the outline as one closed line: from the nose down the right side to the tail and back up the left */
  const line: number[][] = [], M = 130; for (let i = 0; i <= M; i++) { const z = ZN + LEN * (0.5 - 0.5 * Math.cos((Math.PI * i) / M)); line.push([wide(z, 1), z, 0]); } for (let i = M - 1; i >= 0; i--) { const z = ZN + LEN * (0.5 - 0.5 * Math.cos((Math.PI * i) / M)); line.push([-wide(z, 0), z, 0]); } for (let i = 1; i < line.length; i++) line[i][2] = line[i - 1][2] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  const near = (x: number, z: number) => { let m = 1e9, s = 0; const R = x >= 0, i0 = R ? 0 : M, i1 = R ? M : line.length - 1; for (let i = i0; i < i1; i++) { const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz + 1e-12)), u = x - a[0] - dx * k, w = z - a[1] - dz * k, q = u * u + w * w; if (q < m) { m = q; s = a[2] + (b[2] - a[2]) * k; } } return [Math.sqrt(m), s]; };
  const sOf = (i: number) => ZN + LEN * (0.5 - 0.5 * Math.cos((Math.PI * i) / NS)), tOf = (j: number) => { const u = (j / NT) * 2 - 1; return Math.sign(u) * (1 - Math.pow(1 - Math.abs(u), 1.45)); };
  for (const up of [true, false]) { const b = pos.length / 3; for (let i = 0; i <= NS; i++) for (let j = 0; j <= NT; j++) { const z = sOf(i), t = tOf(j), x = t * wide(z, t < 0 ? 0 : 1), y = (up ? top : under)(x, z) + sinuous(x, z) * (1 - clamp(Math.max(0, inward(x, z)) / 0.05)); const n = near(x, z); pos.push(x, y, z); info.push(n[0], up ? 0 : 1, n[1]); } for (let i = 0; i < NS; i++) for (let j = 0; j < NT; j++) { const a = b + i * (NT + 1) + j, c = a + 1, d = a + NT + 1, e = d + 1; if (up) ix.push(a, d, c, c, d, e); else ix.push(a, c, d, c, e, d); } }
  /* the edge itself: four millimetres, rounded, its own surface so that it stays sharp */
  const rim: [number, number][] = []; for (let i = 0; i <= NS; i++) rim.push([sOf(i), 1]); for (let i = NS - 1; i >= 0; i--) rim.push([sOf(i), 0]); const b = pos.length / 3, P = rim.map(([z, k]) => { const x = (k ? 1 : -1) * wide(z, k), s = sinuous(x, z); return [x, top(x, z) + s, under(x, z) + s, z]; });
  P.forEach((p, i) => { const q0 = P[Math.max(0, i - 1)], q1 = P[Math.min(P.length - 1, i + 1)]; let dx = q1[0] - q0[0], dz = q1[3] - q0[3]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const H = Math.max(0.003, p[1] - p[2]), s = near(p[0], p[3])[1]; for (const [o, f] of [[0, 0], [0.30, 0.30], [0.30, 0.70], [0, 1]]) { pos.push(p[0] + dz * o * H, p[1] - H * f, p[3] - dx * o * H); info.push(f * H, 2 + H, s); } });
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 3; k++) { const a = b + i * 4 + k, c = a + 1, d = a + 4, e = d + 1; ix.push(a, c, d, c, e, d); }
  const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aEd', new THREE.Float32BufferAttribute(info, 3)); g.computeVertexNormals(); return g;
}

const f4 = (...a: number[]) => `vec4(${a.map(v => v.toFixed(5)).join(',')})`;
const ALL = SCARS.flatMap(S => Array.from({ length: NS_MAX }, (_, i) => S[i] ?? { x: 9, z: 9, c: 1, s: 0, a: 0, l: 0.1, w: 0.1, D: 0.01, o: 0, side: 3 }));
const AXE_GLSL = /* glsl */ `
const vec4 AX0[${ALL.length}]=vec4[${ALL.length}](${ALL.map(f => f4(f.x, f.z, f.c, f.s)).join(',')});
const vec4 AX1[${ALL.length}]=vec4[${ALL.length}](${ALL.map(f => f4(f.a, 1 / f.l, 1 / f.w, f.D)).join(',')});
const vec2 AX2[${ALL.length}]=vec2[${ALL.length}](${ALL.map(f => `vec2(${(f.o - f.D).toFixed(5)},${f.side.toFixed(1)})`).join(',')});
${HULL_GLSL}
/* which flake lies at m, and how far it is to its ridge */
vec2 axAt(vec2 m, int base){ float r1=1e3, r2=1e3; int i1=base; for(int k=0;k<${NS_MAX};k++){ int i=base+k; vec4 A=AX0[i], B=AX1[i]; vec2 p=m-A.xy; float r=B.w*(l_sq((dot(p,A.zw)-B.x)*B.y)+l_sq(dot(p,vec2(-A.w,A.z))*B.z))+AX2[i].x; if(r<r1){ r2=r1; r1=r; i1=i; } else if(r<r2) r2=r; } return vec2(float(i1),(r2-r1)*6.0); }
vec2 axSlope(int i, vec2 m){ vec4 A=AX0[i], B=AX1[i]; vec2 q=m-A.xy, t=vec2(-A.w,A.z); return 2.0*B.w*((dot(q,A.zw)-B.x)*B.y*B.y*A.zw+dot(q,t)*B.z*B.z*t); }
`;

export function boardMaterial(U: SharedUniforms, R: RiderUniforms, motion: { value: THREE.Matrix4 }) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'board', color: 0xffffff, roughness: 0.15, metalness: 0 });
  surface(mat, U, {
    key: 'riderAxe', uniforms: { ...R }, vertexPars: 'attribute vec3 aEd; varying vec3 vB; varying vec3 vEd;', vertexTransform: 'vB=position; vEd=aEd;',
    fragmentPars: /* glsl */ `${RIDER_GLSL}\n${AXE_GLSL}
      uniform mat4 uBlade; uniform vec4 uSole[2]; varying vec3 vB; varying vec3 vEd; vec3 gAlb,gEmi,gN; float gRou,gMet,gOcc,gThin,gTone,gF0,gF9,gPol,gId,gRip;
      /* nothing stands without a shadow: darkest under heel and ball, soft around the sole, wider and fainter when the heel is up */
      float sole(vec4 s){ vec2 p=vB.xz-s.xy, d=vec2(sin(s.z),cos(s.z)); vec2 q=vec2(p.x*d.y-p.y*d.x,dot(p,d)); float up=1.0/(1.0+9.0*s.w), r=length(max(abs(q*vec2(1.0+0.35*smoothstep(0.02,-0.12,q.y),1.0))-vec2(0.020,0.100),0.0))-0.024, so=0.040+0.55*s.w; float a=0.86*exp(-l_sq(max(r,0.0)/so)), h=exp(-(l_sq(q.x/0.055)+l_sq((q.y+0.105)/0.060))), b=exp(-(l_sq(q.x/0.064)+l_sq((q.y-0.060)/0.062))); return 1.0-up*(1.0-(1.0-a)*(1.0-0.85*max(h*(1.0-smoothstep(0.0,0.03,s.w)),b))); }
      void gold(float c, float glow, float worn){ gAlb=mix(gAlb,vec3(1.0,0.50,0.115)*mix(0.92,0.30,worn),c); gRou=mix(gRou,mix(0.24,0.52,worn),c); gMet=mix(gMet,1.0,c); gEmi+=uGoldE*vec3(1.0,0.82,0.55)*c*glow*(1.0-0.6*worn)*mix(1.0,0.52,r_day()); gThin*=1.0-c; }
      void axe(){
        vec2 m=vB.xz; float w=max(max(length(dFdx(m)),length(dFdy(m))),1e-5), e=vEd.x, we=max(fwidth(e),1e-6), far=r_far(w); bool deck=vEd.y<0.5, rim=vEd.y>1.5; int base=deck?0:${NS_MAX};
        gAlb=vec3(0.0050,0.0046,0.0058); gMet=0.0; gRou=0.13; gEmi=vec3(0.0); gOcc=1.0; gThin=0.0; gTone=1.0; gF0=0.070; gF9=0.3; gPol=0.0; gId=-1.0; gRip=0.0; float fl=abs(m.y)*0.9, glow=r_seam(1.1+fl); vec4 n=l_n2(m*vec2(1.9,0.63)+0.17,0.0), n2=l_n2(m*7.0+0.4,0.0);
        /* the edge of the plan and the way to it */
        float hz=b_half(m.y), dh=clamp((b_half(m.y+0.008)-b_half(m.y-0.008))/0.016,-3.0,3.0), q=1.0/sqrt(1.0+dh*dh), d=max((hz-abs(m.x))*q,0.0), sx=m.x<0.0?-1.0:1.0; vec2 in2=vec2(-sx,dh)*q, al2=vec2(-in2.y,in2.x);
        /* which blow made this spot, and which is the next one */
        float r1=1e3, r2=1e3, r3=1e3; int i1=base, i2=base; for(int k=0;k<${NS_MAX};k++){ int i=base+k; vec4 A=AX0[i], B=AX1[i]; vec2 p=m-A.xy; float r=B.w*(l_sq((dot(p,A.zw)-B.x)*B.y)+l_sq(dot(p,vec2(-A.w,A.z))*B.z))+AX2[i].x; if(r<r1){ r3=r2; r2=r1; i2=i1; r1=r; i1=i; } else if(r<r2){ r3=r2; r2=r; i2=i; } else if(r<r3) r3=r; }
        vec2 g1=axSlope(i1,m), g2=axSlope(i2,m); float gd=max(length(g1-g2),0.02), rd=(r2-r1)/gd; /* metres to the ridge */
        vec3 h1=l_hash32(vec2(float(i1),3.0)), hp=l_hash32(vec2(float(min(i1,i2)),float(max(i1,i2))+41.0));
        /* shells ring out from the blow, as in all glass */
        vec2 pv=m-AX0[i1].xy; float pr=length(pv), lam=0.017+0.050*pr, ph=pr/lam*L_TAU+2.2*n2.r+h1.x*6.0; float rip=0.095*(0.4+1.0*n.g)*smoothstep(0.03,0.10,pr)*(1.0-smoothstep(0.28,0.85,w/lam*2.6))*(0.35+0.65*smoothstep(0.0,0.03,rd)); vec2 gr=g1+pv/max(pr,1e-3)*cos(ph)*rip; /* the finest splinters run across them, at the ridge */ float fine=(l_n2(vec2(atan(pv.y,pv.x)*5.0+h1.y*9.0,pr*0.8),0.0).g-0.5)*smoothstep(0.03,0.0,rd)*(1.0-smoothstep(0.0015,0.006,w)); gr+=vec2(-pv.y,pv.x)/max(pr,1e-3)*fine*0.20;
        /* every blow left its plane a little different: another piece of sky in each */ vec2 tilt=(h1.yz-0.5)*vec2(0.54,0.46);
        /* ridge: two planes meet over two millimetres, or a pixel */ float rw=max(0.0016,w*0.8), rb=0.5*(1.0-smoothstep(0.0,rw,rd)); vec3 h2=l_hash32(vec2(float(i2),3.0)); vec2 tilt2=(h2.yz-0.5)*vec2(0.54,0.46); gr=mix(gr+tilt,g2+tilt2,rb);
        float K=deck?0.046:0.050, c0=deck?0.078:0.088, ly=K*(1.0-exp(-d/c0))+min(r1,0.004)*clamp(d/0.03,0.0,1.0); vec2 gl=in2*K/c0*exp(-d/c0)+gr;
        /* a second row of small blows sharpened the edge */
        { float ac=vEd.z/0.058, best=1e3, rb2=1e3; vec2 gs=vec2(0.0); float hs=0.0; for(int j=-1;j<=1;j++){ float kc=floor(ac)+float(j); vec2 hh=l_hash22(vec2(kc,deck?7.0:8.0)); float cc=kc+0.5+0.62*(hh.x-0.5), ww=0.62+0.34*hh.y, rc=0.020+0.036*hh.x*hh.y+0.010*hh.y; float x=(ac-cc)/ww, y=(e-rc*0.25)/rc, v=x*x+y*y-1.0; if(v<best){ rb2=best; best=v; gs=0.0040*2.0*(al2*x/ww/0.058+in2*y/rc)+(l_hash22(vec2(kc,deck?17.0:18.0))-0.5)*0.34; hs=hh.y; } } float on=smoothstep(0.02,-0.10,best)*(rim?0.0:1.0)*mix(1.0,0.55,far); gl=mix(gl,in2*K/c0*0.75+gs,on); rd=mix(rd,1.0,step(0.5,on)); }
        float pol=0.0; if(deck){ vec2 p1=m-vec2(${PADS[0][0].toFixed(3)},${PADS[0][1].toFixed(3)}), p2=m-vec2(${PADS[1][0].toFixed(3)},${PADS[1][1].toFixed(3)}); float o1=length(p1)-${PADS[0][2].toFixed(3)}, o2=length(p2)-${PADS[1][2].toFixed(3)}, o=max(min(o1,o2),0.0), cut=${(DECK - RIM_Y).toFixed(4)}+0.9*o*o+0.11*o; pol=smoothstep(-0.0008,0.0008,ly-cut); vec2 pd=o1<o2?p1:p2, gp=pd/max(length(pd),1e-3)*(1.8*o+0.11*step(1e-4,o)); /* polished by a thousand landings: fine scratches along his way, dull where the soles turned */ float scr=smoothstep(0.52,0.74,l_n2(vec2(m.x*9.0,m.y*0.33+0.2),0.0).a*l_n2(vec2(m.x*2.3+m.y*0.2,m.y*0.21),0.0).r*1.35); gl=mix(gl,gp+(n2.rg-0.5)*0.012,pol); gRou=mix(0.11+0.07*n2.b,0.17+0.20*scr+0.10*n.r,pol); gAlb+=0.010*scr*pol; gPol=pol; gId=float(i1); gRip=cos(ph)*(1.0-smoothstep(0.28,0.85,w/lam*2.6)); gF0=mix(0.115,0.080,pol); gF9=mix(0.022+0.13*h1.x*h1.x*h1.x,0.024,pol); }
        else { gRou=0.12+0.08*n2.b; gF0=0.12; gF9=0.45; }
        float roc=m.y<-0.35?-0.220*pow((-m.y-0.35)/0.85,1.2):m.y>0.45?0.0945*(m.y-0.45)/0.55:0.0; gl.y+=roc*(deck?1.0:-1.0); gl*=1.0/(1.0+0.55*dot(gl,gl)); gN=normalize(deck?vec3(-gl.x,1.0,-gl.y):vec3(-gl.x,-1.0,-gl.y));
        gTone=mix(0.18+2.0*h1.x*h1.x*h1.x,0.75,pol); /* iron in the melt: a few flakes are smoky brown */ gAlb=mix(gAlb,vec3(0.018,0.0085,0.0045),smoothstep(0.50,0.74,n.r)*0.30);
        /* where the glass is thinner than a finger the light comes through */
        gThin=rim?1.0:exp(-max(e-0.008,0.0)/(0.009+0.012*h1.y))*(0.40+1.0*n2.g);
        /* mended: gold ran into some of the cracks, thick and thin, and stood in drops where three of them meet. The long ridge of the nose is one of them */
        bool across=abs(AX2[i1].y-AX2[i2].y)>0.5; float med=across&&AX2[i1].y<1.5&&AX2[i2].y<1.5?smoothstep(-0.20,-0.34,m.y)*(hp.y<0.72?1.0:0.0):0.0, run=max(hp.x<(deck?0.40:0.34)?1.0:0.0,med); float pool=smoothstep(0.0060,0.0,(r3-r1)/gd), hw=(0.0016+0.0024*n2.g+0.0030*pool)*mix(1.0,1.35,far); float c=r_ln(rd,hw,w)*run*smoothstep(0.016,0.022,e); if(!rim) { float worn=smoothstep(0.45,0.75,n2.a)*0.55; gold(c,(deck?0.10:0.16)+(deck?0.85:0.30)*glow,worn); float t=clamp(rd/max(hw,1e-4),0.0,1.0); gN=normalize(gN+c*t*0.55*vec3(normalize(g1-g2+1e-5).x,0.0,normalize(g1-g2+1e-5).y)*(1.0-far)); }
        /* the rail: one line of gold along the whole edge, beaten on, no two hands of it alike */
        { /* never thinner than a pixel and a half: from afar it is this line that draws the blade */ float hw2=max(0.0046+0.0012*(n2.r-0.5),0.80*we), g=rim?1.0:r_ln(e-max(0.0042,0.72*we),hw2,we); if(rim){ gN=vec3(0.0); gRou=0.20; } gold(g*(deck||rim?1.0:0.55),(0.16+0.55*glow+0.7*uRide.z*smoothstep(-0.3,0.9,m.y)+0.5*uRide.y*smoothstep(0.0,0.9,m.y))*/* wider from afar, not brighter */min(1.0,0.0062/hw2),smoothstep(0.55,0.80,n2.b)*0.35); }
        if(deck){ gOcc=sole(uSole[0])*sole(uSole[1]); gAlb*=mix(0.25,1.0,gOcc); gEmi*=gOcc; }
      }`,
    albedo: 'axe(); diffuseColor.rgb=gAlb;', roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'if(dot(gN,gN)>0.25){ vec3 nv=normalize((viewMatrix*vec4(gN*mat3(uBlade),0.0)).xyz); /* a plane that looks away from the eye mirrors nothing */ float nd=dot(nv,normalize(vViewPosition)); normal=normalize(nv+normalize(vViewPosition)*max(0.04-nd,0.0)); }', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gOcc; radiance*=gOcc*gTone;',
    output: /* glsl */ `{ outgoingLight*=mix(0.18,1.0,gOcc); vec3 pw=(uMotion*vec4(vWPos,1.0)).xyz, nV=normalize(normal), vV=normalize(vViewPosition); float zz; vec2 was=r_was(pw,zz); float fr=pow(1.0-saturate(dot(nV,vV)),3.0);
      /* a dark mirror in pieces: another part of the picture in every plane, and the light itself in those that are turned to it */ outgoingLight+=r_around(nV,was,1.6)*(gF0*mix(0.95,0.5,gPol)+gF9*0.6*fr)*gOcc*gTone*(1.0-gMet); if(vEd.y<1.5) outgoingLight+=r_glint(nV,was,5.0)*mix(vec3(0.085,0.072,0.062),vec3(0.012),gPol)*gTone*gOcc*(1.0-gMet);
      vec3 wr; vec4 rim=r_rim(pw,nV,0.0,wr); outgoingLight+=rim.rgb*rim.w*mix(vec3(0.16)*vec3(1.0,0.83,0.64),gAlb*0.55,gMet);
      /* smoky amber: what shines behind and under the thin edge, as far as the glass lets it */ { vec3 bh=r_back(clamp(was-vec2(0.0,0.05),0.03,0.97),2.0); float l=r_lum(bh); vec3 am=vec3(1.0,0.33,0.050)*(0.30*l+0.85*min(l,0.9))+uGoldE*vec3(1.0,0.50,0.14)*0.05*r_glow()*(1.0-r_day()); outgoingLight+=am*gThin*(vEd.y<0.5?0.62:0.70)*mix(0.35,1.0,gOcc)*(1.0-gMet); }
      /* ONE light wanders over the stone. Taken as a whole it is a shallow dome; where that dome mirrors the light of the place, the flake that lies there flashes, and when he turns it jumps to the next */
      if(vEd.y<0.5){ vec4 K=texelFetch(tKey,ivec2(0),0); vec3 kc=mix(texelFetch(tKey,ivec2(1,0),0).rgb,vec3(1.04,0.99,0.93),0.28); vec2 go=(uAhead2-was)/vec2(uRes.y/uRes.x,1.0), ld=K.xy*1.1+go/max(length(go),1e-3)*0.30; float day=r_day(); vec3 Vw=normalize(uCam-vWPos), Lw=normalize(mix(normalize(mat3(uInvView)*vec3(ld,-0.75)),uSunDir,day)), H=mat3(uBlade)*normalize(Lw+Vw+vec3(0.0,1e-3,0.0)); vec2 at=H.xz/max(H.y,0.10)/vec2(1.5,0.42); at.y=clamp(at.y,-0.82,0.90); at.x=clamp(at.x,-0.70*b_half(at.y),0.70*b_half(at.y)); vec2 F=axAt(at,0); float w=max(length(dFdx(vB.xz)),length(dFdy(vB.xz))), R=max(0.052,2.3*w), q=length((vB.xz-at)*vec2(1.0,0.62))/R, same=1.0-smoothstep(0.25,0.75,abs(F.x-gId)); float sp=exp(-q*q)*(0.15+0.85*same)+0.075*exp(-q*q*0.16)*same; outgoingLight+=kc*min(1.30*pow(K.z+1.0e-5,0.31),1.30)*sp*(0.45+0.55*smoothstep(0.0,0.02,F.y))*(0.80+0.35*gRip)*mix(1.05,1.7,day)*gOcc*(1.0-gMet); }
      if(gMet>0.5){ outgoingLight+=r_glint(nV,was,8.0)*gAlb*0.85*gOcc; /* gold that burns white is no gold */ float L=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b))*uRim.z; outgoingLight*=1.0/(1.0+max(L-0.70,0.0)*0.95); outgoingLight=mix(outgoingLight,outgoingLight.r*vec3(1.0,0.60,0.20),0.45*smoothstep(0.35,1.0,L)); } }`,
  });
  /* glass against a low sun would turn into one white mirror; this one keeps its night, and only single planes flash */
  finish(mat, { key: 'axe', lights: 'material.specularColorBlended=mix(vec3(gF0),material.specularColorBlended,gMet); material.specularF90=mix(gF9,1.0,gMet);' }); markMoving(mat, motion, U); return mat;
}
