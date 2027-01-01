import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { drawing } from './drawings';
import { EYE_GLSL, EYE_LIT } from './glsl';
import { PANES, T, ZN, clamp, smooth } from './time';
import { WEB_GLSL } from './web'; import { DOOR, DOORS, STAIR } from './people';

/** metres per unit of the drawing sheet, height of its lower edge, half width and springing of the slab, distance from the axis, cant towards the rider */
const K = 0.212, Y0 = 2.6, HW = 11.6, SP = 32, PX = 26.6, CANT = 0.2, SW = 24, SH = 48, BAND = 2.6; export const PANE_CENTER_Y = 25;

/**
 * Every drawing as a field: how far to the edge of the nearest groove (negative inside), and when the chisel came by there.
 * A second, mipmapped layer holds the grooves as light, so that the glow of many lines adds up as it should.
 */
async function carve(ctx: Ctx, names: string[], W: number, H: number) {
  const n = names.length, F = new Uint16Array(W * H * n * 2), G = new Uint8Array(W * H * n), M = SW / W, half = THREE.DataUtils.toHalfFloat;
  for (let l = 0; l < n; l++) {
    const d = new Float32Array(W * H).fill(BAND), s = new Float32Array(W * H).fill(2); const S = drawing(names[l]), pen = 5; let total = 0; for (const q of S) { for (let i = 1; i < q.p.length; i++) total += Math.hypot(q.p[i][0] - q.p[i - 1][0], q.p[i][1] - q.p[i - 1][1]); total += pen; } let acc = 0;
    for (const q of S) { const hw = 0.055 + 0.175 * q.w; for (let i = 1; i < q.p.length; i++) {
      const ax = (q.p[i - 1][0] - 50) * K, ay = (187 - q.p[i - 1][1]) * K + Y0, bx = (q.p[i][0] - 50) * K, by = (187 - q.p[i][1]) * K + Y0, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, ll = Math.hypot(q.p[i][0] - q.p[i - 1][0], q.p[i][1] - q.p[i - 1][1]);
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - BAND + SW / 2) / M)), i1 = Math.min(W - 1, Math.ceil((Math.max(ax, bx) + BAND + SW / 2) / M)), j0 = Math.max(0, Math.floor((Math.min(ay, by) - BAND) / M)), j1 = Math.min(H - 1, Math.ceil((Math.max(ay, by) + BAND) / M));
      for (let j = j0; j <= j1; j++) { const y = (j + 0.5) * M - ay; for (let k = i0; k <= i1; k++) { const x = (k + 0.5) * M - SW / 2 - ax; let t = (x * dx + y * dy) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - dx * t, ey = y - dy * t, e = Math.sqrt(ex * ex + ey * ey) - hw, o = j * W + k; if (e < d[o]) { d[o] = e; s[o] = (acc + ll * t) / total; } } }
      acc += ll; } acc += pen; }
    const o0 = l * W * H; for (let o = 0; o < W * H; o++) { F[(o0 + o) * 2] = half(d[o]); F[(o0 + o) * 2 + 1] = half(s[o]); G[o0 + o] = Math.round(255 * clamp(0.5 - d[o] / M)); } if (l % 2) await ctx.breathe();
  }
  const a = new THREE.DataArrayTexture(F, W, H, n); a.format = THREE.RGFormat; a.type = THREE.HalfFloatType; a.minFilter = a.magFilter = THREE.LinearFilter; a.needsUpdate = true; const g = new THREE.DataArrayTexture(G, W, H, n); g.format = THREE.RedFormat; g.type = THREE.UnsignedByteType; g.minFilter = THREE.LinearMipmapLinearFilter; g.magFilter = THREE.LinearFilter; g.generateMipmaps = true; g.unpackAlignment = 1; g.needsUpdate = true; return { a, g };
}

/** what a door stands on when there is only water: four steps, each with a worn edge of gold, and below them stone down to the ground of the sea */
function stairs() {
  const P: number[] = [], N: number[] = [], Q: number[] = [], ix: number[] = []; const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], k: number) => { const o = P.length / 3; for (const p of [a, b, c, d]) { P.push(...p); N.push(...n); Q.push(p[0], p[1], k + 0.5, n[0] ? p[2] : p[0]); } ix.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  const box = (x: number, y0: number, y1: number, z0: number, z1: number, k: number, nose = k) => { quad([-x, y0, z1], [x, y0, z1], [x, y1, z1], [-x, y1, z1], [0, 0, 1], nose); quad([-x, y1, z1], [x, y1, z1], [x, y1, z0], [-x, y1, z0], [0, 1, 0], k); quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], [1, 0, 0], k); quad([-x, y0, z0], [-x, y0, z1], [-x, y1, z1], [-x, y1, z0], [-1, 0, 0], k); };
  for (let i = 0; i < 4; i++) { const x = HW + 9.6 + 2.6 * i, z = 10.0 + 4.2 * i, y = -STAIR * i; box(x, i === 3 ? y - 18 : y - STAIR, y - 0.24, -7, z, 6); box(x + 0.16, y - 0.24, y, -7.1, z + 0.16, 6, 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 4)); g.setIndex(ix); return g;
}
/** the portal around a slab: three stepped orders of stone, swept along a pointed arch */
function portal() {
  const R = HW * 1.9, C = HW * 0.9, a1 = Math.acos(C / R); const out: [number, number, number, number][] = []; const NS = 7, NA = 14; for (let i = 0; i <= NS; i++) out.push([-HW, (SP * i) / NS, -1, 0]); for (let i = 1; i <= NA; i++) { const a = (a1 * i) / NA; out.push([C - R * Math.cos(a), SP + R * Math.sin(a), -Math.cos(a), Math.sin(a)]); } const m = out.length; for (let i = m - 1; i >= 0; i--) { const [x, y, nx, ny] = out[i]; out.push([-x, y, -nx, ny]); }
  /* profile: how far out from the slab's edge, how far towards us */ const pr: [number, number][] = [[-0.02, -0.4], [-0.02, 1.5], [0.42, 1.95], [0.42, 2.5], [0.95, 2.5], [0.95, 3.3], [1.35, 3.6], [2.4, 3.6], [2.4, 4.3], [6.6, 5.2], [7.2, 4.4], [7.2, -6]]; const P: number[] = [], N: number[] = [], Q: number[] = [], ix: number[] = []; let len = 0;
  for (let k = 0; k + 1 < pr.length; k++) { const [o0, z0] = pr[k], [o1, z1] = pr[k + 1]; const l = Math.hypot(o1 - o0, z1 - z0) || 1; const no = -(z1 - z0) / l, nz = (o1 - o0) / l; len = 0; for (let i = 0; i < out.length; i++) { const [x, y, nx, ny] = out[i]; if (i) len += Math.hypot(x - out[i - 1][0], y - out[i - 1][1]); const b = P.length / 3; for (const [o, z] of [[o0, z0], [o1, z1]]) { P.push(x + nx * o, y + ny * o, z); N.push(nx * no, ny * no, nz); Q.push(x, y, k + (o === o1 && z === z1 ? 0.999 : 0), len); } if (i) ix.push(b - 2, b, b + 1, b - 2, b + 1, b - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 4)); g.setIndex(ix); return g;
}

const STONE = /* glsl */ `
uniform highp sampler2DArray tCarve, tGlow; uniform vec4 uW; /* x how much is written, y light, z layer */
vec2 cUv(vec2 q){ return vec2((q.x+${(SW / 2).toFixed(1)})/${SW.toFixed(1)},q.y/${SH.toFixed(1)}); }
vec2 cField(vec2 q){ return textureLod(tCarve,vec3(cUv(q),uW.z),0.0).xy; }
float cGlow(vec2 q, float l){ return textureLod(tGlow,vec3(cUv(q),uW.z),l).x; }
/* which stone: hewn basalt, black ice, oak, sandstone. xyz colour, w roughness */
vec4 cStone(vec4 w){ return w.x*vec4(0.150,0.120,0.158,0.66)+w.y*vec4(0.130,0.165,0.190,0.42)+w.z*vec4(0.150,0.098,0.052,0.72)+w.w*vec4(0.300,0.165,0.080,0.84); }
/* the wall it is cut into: courses of blocks, each with its own tone and its own slight tilt; oak has boards, ice has cracks. x distance to the joint, y tone, zw tilt */
vec4 cBlock(vec2 q, vec4 w){ float ch=mix(4.3,6.1,step(0.5,w.w)); vec2 b; float jt; vec2 id; { float y=q.y/ch+0.02*sin(q.x*0.21); id.y=floor(y); float len=mix(6.4,8.6,l_hash11(id.y+3.0)), x=q.x/len+0.5*mod(id.y,2.0)+0.31*l_hash11(id.y+11.0); id.x=floor(x); jt=min((0.5-abs(fract(x)-0.5))*len,(0.5-abs(fract(y)-0.5))*ch); } vec3 h=l_hash33(vec3(id,uW.z)); jt+=0.10*(textureLod(tNoise2,q*0.16,0.0).x-0.5); return vec4(jt,0.66+0.62*h.x,(h.yz-0.5)*0.10); }
/* how it was worked: broad facets, chisel strokes, grain */
float cHew(vec2 q, vec4 w){ vec2 c=floor(q*0.16+0.37*sin(q.yx*0.31)); float s=mod(c.x+c.y,2.0)*2.0-1.0; vec2 r=vec2(q.x*0.80+q.y*0.60*s,q.y*0.80-q.x*0.60*s); float a=textureLod(tNoise2,r*vec2(0.21,0.028),0.0).x, b=textureLod(tNoise2,q*vec2(0.30,0.016)+0.3,0.0).x, k=textureLod(tNoise2,q*0.035,0.0).x, l=textureLod(tNoise2,q*vec2(0.012,0.17)+0.7,0.0).x; return (w.x+0.25*w.w)*(a*0.30+k*0.30)+w.y*(k*0.55)+w.z*(b*0.42+k*0.2)+w.w*(l*0.34+k*0.2); }
/* translucent stone: how much light it lets through. Clouds and veins, cut anew in every block */
float cVein(vec2 q, vec4 bl){ vec2 o=bl.zw*140.0; vec2 p=q*0.055+o; vec2 k=textureLod(tNoise2,p*0.35,0.0).xy-0.5; float a=textureLod(tNoise2,p*vec2(0.55,1.0)+k*0.55,0.0).x, b=textureLod(tNoise2,p*2.3+k*1.3,0.0).x, c=abs(textureLod(tNoise2,p*0.9+k*1.1+0.37,0.0).x-0.5); return (0.30+1.05*smoothstep(0.25,0.78,a))*(0.74+0.52*b)*(1.0-0.62*exp(-c*46.0)); }
vec3 cThrough(vec4 w){ return w.x*vec3(1.0,0.56,0.50)+w.y*vec3(0.22,0.58,1.0)+w.z*vec3(1.0,0.66,0.17)+w.w*vec3(1.0,0.43,0.13); }
vec3 cFire(float h){ return mix(vec3(1.0,0.40,0.085),vec3(1.0,0.76,0.42),h); }
`;

/** Slabs in the side chapels: everyone who ever looked up, cut a hand deep into the stone, lit from inside the groove while the chisel is still moving */
export class Panes {
  readonly solid = new THREE.Group(); private items: { g: THREE.Group; w: THREE.Vector4; t: number; z: number; c: THREE.Vector3 }[] = [];
  static async make(ctx: Ctx, E: Record<string, { value: any }>, fine: boolean) { const names = [...new Set(PANES.map(p => p.name))]; const { a, g } = await carve(ctx, names, fine ? 288 : 160, fine ? 576 : 320); return new Panes(ctx, { ...E, tCarve: { value: a }, tGlow: { value: g } }, names); }
  private constructor(ctx: Ctx, E: Record<string, { value: any }>, names: string[]) {
    const plane = new THREE.PlaneGeometry(HW * 2 + 0.2, 52).translate(0, 26, 0), arch = portal(), foot = stairs();
    const vert = /* glsl */ `${EYE_GLSL}${WEB_GLSL} varying vec3 vW,vN,vX; varying vec2 vQ; varying vec4 vA; varying vec3 vE1,vD1; varying vec4 vE2; `;
    PANES.forEach((p, i) => {
      const w = new THREE.Vector4(0, 0, names.indexOf(p.name), 0), U = { ...E, uW: { value: w } }; const rib = Math.round((ZN - p.z) / 40); const g = new THREE.Group(); const D = DOORS[i]; g.position.set(p.side * D.x, D.y, p.z); g.rotation.y = -p.side * CANT; g.scale.setScalar(DOOR); void i;
      const slab = gbufferMaterial(ctx.U, { name: 'eyeSlab', uniforms: U, side: THREE.DoubleSide, vertex: vert + /* glsl */ `void main(){ vec4 p=modelMatrix*vec4(position,1.0); vW=p.xyz; vN=normalize(mat3(modelMatrix)*vec3(0.0,0.0,1.0)); vX=normalize(mat3(modelMatrix)*vec3(1.0,0.0,0.0)); vQ=position.xy; vA=vec4(0.0); vE1=vec3(0.0); vD1=vec3(0.0); vE2=vec4(0.0); gl_Position=uViewProjJ*p; }`, fragment: /* glsl */ `${EYE_GLSL}${WEB_GLSL}${EYE_LIT}${STONE} varying vec3 vW,vN,vX; varying vec2 vQ;
        float sL(vec2 q, float h, float foot){ float x=abs(q.x), c=h*0.9; float a=q.y>0.0?length(vec2(x+c,q.y))-(h+c):x-h; return max(a,-q.y-foot); }
        void main(){ vec2 q=vQ; float px=max(length(fwidth(vQ))*0.6,0.002); if(sL(q-vec2(0.0,${SP.toFixed(1)}),${HW.toFixed(1)},${SP.toFixed(1)})>0.05) discard; vec3 v=normalize(uCam-vW), N=normalize(vN), X=normalize(vX), Y=vec3(0.0,1.0,0.0); vec3 vt=vec3(dot(v,X),dot(v,Y),max(dot(v,N),0.12)); vec4 w=eLead(eBar(vW.z)); { float o=eWoven(eBar(vW.z)); w+=o*eOne(uW.z*1.7+2.0); } vec4 st=cStone(w);
          /* the cut: its floor lies half an arm deeper than the face; seen at an angle it slides under the lip */
          const float DEEP=0.46, HWD=0.20; vec2 f=cField(q); /* the line swells and thins like a brush: one to four */ float chip=(textureLod(tNoise2,q*0.42,0.0).x-0.5)*0.12*(1.0-0.75*w.y)+0.115*(0.40-1.15*smoothstep(0.30,0.70,textureLod(tNoise2,vec2(f.y*17.0,uW.z*0.17+0.05),0.0).x)*(0.55+0.45*sin(f.y*61.0+uW.z))); float t=clamp(-(f.x+chip)/HWD,0.0,1.0); vec2 q1=q-vt.xy/vt.z*DEEP*t*(2.0-t)*0.6; f=cField(q1); t=clamp(-(f.x+chip)/HWD,0.0,1.0); q1=q-vt.xy/vt.z*DEEP*t*(2.0-t); vec2 f1=cField(q1); float d0=cField(q).x+chip, d=d0<0.0?max(f1.x+chip,-HWD):d0; t=clamp(-d/HWD,0.0,1.0); if(d0<0.0) f=f1; else f=cField(q); vec2 qg=d0<0.0?q1:q; float e=0.085; vec2 gr=vec2(cField(qg+vec2(e,0.0)).x-cField(qg-vec2(e,0.0)).x,cField(qg+vec2(0.0,e)).x-cField(qg-vec2(0.0,e)).x)/(2.0*e); float gl=length(gr); gr/=max(gl,1e-3);
          vec4 bl=cBlock(q,w); float h0=cHew(q,w), hx=cHew(q+vec2(0.06,0.0),w), hy=cHew(q+vec2(0.0,0.06),w); vec2 rel=vec2(hx-h0,hy-h0)/0.06*0.95/(1.0+px*3.0); float aa=smoothstep(px,-px,d0); /* 1 inside the cut */ float jw=0.055, joint=smoothstep(jw+px,jw-px*0.6,bl.x)*min(1.0,jw/px), worn=smoothstep(0.42,0.05,bl.x);
          vec3 nf=normalize(N-X*(rel.x+bl.z)-Y*(rel.y+bl.w)); float slope=(1.0-t)*2.1*min(gl,1.0); vec3 ng=normalize(N+(X*gr.x+Y*gr.y)*slope); vec3 n=normalize(mix(nf,ng,aa));
          /* written up to here; the chisel itself is white hot */
          float on=smoothstep(uW.x+0.0006,uW.x-0.004,f.y), hot=exp(-max(uW.x-f.y,0.0)*46.0)*step(uW.x,0.9999); float breathe=0.90+0.20*textureLod(tNoise2,vec2(f.y*7.0,uT*0.22),0.0).x+0.14*uNave.w;
          /* inside: embers up the walls, a thin line of gold at the bottom, everything rough */ float gr0=0.62+0.75*textureLod(tNoise2,qg*0.75,0.0).x; vec3 ember=mix(vec3(0.42,0.075,0.010),vec3(0.95,0.36,0.075),smoothstep(0.05,0.55,t)); ember=mix(ember,vec3(1.0,0.72,0.36),smoothstep(0.60,1.0,t)); ember*=(0.10+0.34*t+0.95*t*t*t*t)*gr0; ember+=vec3(1.0,0.88,0.70)*hot*t*4.0; float thru=eThrough(vW); vec3 emi=ember*on*aa*(1.05+2.3*thru);
          /* what falls out of it onto the wall: a short bright lip, then metres of slowly fading light that rakes over every stroke of the chisel */
          float dd=max(d,0.0); float near=0.105/(0.045+dd)+0.030/(0.10+dd*dd*0.30); float wide=cGlow(q,3.2)*0.55+cGlow(q,4.4)*0.90+cGlow(q,5.6)*1.10; vec3 ll=normalize(-(X*gr.x+Y*gr.y)*1.0+N*0.24); float rake=max(dot(nf,ll),0.0)*2.1+0.05; float spill=(near*rake*0.55+wide*(0.30+0.70*rake)*0.14)*(1.0-aa)*on*breathe*(1.0-0.80*joint)*(0.30+0.9*thru);
          /* alabaster: somebody stands behind it with a light. The stone glows as far as it is thin, and it is thinnest where it is cut */
          float seenBy=smoothstep(0.0,0.5,uW.x); vec2 bc=vec2(0.7*sin(uT*0.37),21.0+0.9*sin(uT*0.29)); float bk=exp(-dot((q-bc)*vec2(1.0,0.66),(q-bc)*vec2(1.0,0.66))/150.0)*(0.75+0.5*smoothstep(-9.0,9.0,-q.x*sign(vW.x))); float tv=cVein(q,bl)*bl.y; vec3 thr=cThrough(w); vec3 deepc=thr*thr*vec3(0.9,0.55,0.45); float T0=mix(0.62,tv,0.55)*(bk*(0.10+1.0*thru)+wide*0.10*on)*(1.0-0.88*joint)*(1.0+0.22*worn); emi+=mix(deepc,mix(thr,vec3(1.0,0.80,0.58),0.45),clamp(T0*1.1,0.0,1.0))*T0*0.34*seenBy*(1.0-aa)*breathe*(0.80+0.40*dot(n,v));
          vec3 alb=st.rgb*(0.45+1.55*h0)*bl.y*(1.0-0.86*joint)*mix(1.0,1.18,worn); float rough=st.w; vec3 lipc=vec3(1.0,0.52,0.19); emi+=alb*lipc*spill*2.6; /* ice carries the light inwards */ emi+=w.y*vec3(0.10,0.34,0.72)*(cGlow(q,3.6)*0.08+cGlow(q,5.0)*0.14)*on*(1.0-aa);
          eSouls(vW,${rib - 1},eE1,eD1); eE2=eStrand(vW); float amb; vec3 c=eShade(vW,n,v,alb*mix(1.0,0.35,aa),rough,0.0,mix(1.0-0.7*joint,0.45,aa),amb)*mix(1.0,0.35,aa); float la=l_luma(c)*amb, ind; c+=eWide(vW,normalize(n*0.80+vec3(-sign(vW.x)*0.62,-0.10,-0.42)),v,alb*mix(0.55,1.35,w.y),(1.0-0.6*joint)*mix(1.0,0.30+0.5*(1.0-t),aa),vec3(1.0,1.5,0.6),ind); la+=ind; /* the slab itself stays back, the drawing speaks */ c*=mix(0.62,0.34,w.y); c+=emi*uW.y*breathe*mix(0.40,0.56,w.y); amb=clamp(la/max(l_luma(c),1e-4),0.0,1.0); lucyOut(c,amb,n,alb,rough,0.0); }` });
      const jamb = gbufferMaterial(ctx.U, { name: 'eyeJamb', uniforms: U, side: THREE.DoubleSide, vertex: vert + /* glsl */ `attribute vec4 aQ; void main(){ vec4 p=modelMatrix*vec4(position,1.0); vW=p.xyz; vN=normalize(mat3(modelMatrix)*normal); vX=normalize(mat3(modelMatrix)*vec3(0.0,0.0,1.0)); vQ=vec2(position.z,aQ.w); vA=aQ; eSouls(vW,${rib - 1},vE1,vD1); vE2=eStrand(vW); gl_Position=uViewProjJ*p; }`, fragment: /* glsl */ `${EYE_GLSL}${WEB_GLSL}${EYE_LIT}${STONE} varying vec3 vW,vN,vX; varying vec2 vQ; varying vec4 vA; varying vec3 vE1,vD1; varying vec4 vE2;
        void main(){ eE1=vE1; eD1=vD1; eE2=vE2; vec3 v=normalize(uCam-vW), n=normalize(vN); if(dot(n,v)<0.0) n=-n; float px=max(length(fwidth(vQ))*0.6,0.002); vec4 w=eLead(eBar(vW.z)); { float o=eWoven(eBar(vW.z)); w+=o*eOne(uW.z*1.7+2.0); } vec4 st=cStone(w); float k=floor(vA.z+0.001), u=fract(vA.z+0.001);
          vec2 h=vec2(vQ.y,vQ.x*1.0+k*3.1); float h0=cHew(h,w), h1=cHew(h+vec2(0.07,0.0),w), h2=cHew(h+vec2(0.0,0.07),w); vec3 along=normalize(cross(n,vX)); n=normalize(n-(along*(h1-h0)+vX*(h2-h0))/0.07*0.55/(1.0+px*3.0)); /* courses: the arch is built of blocks */ float jt=abs(fract(vQ.y/3.1)-0.5)*3.1; float joint=smoothstep(0.045+px,0.045-px*0.5,1.55-jt)*min(1.0,0.05/px); vec3 alb=st.rgb*(0.55+1.4*h0)*(1.0-0.75*joint)*0.34; eGlow=0.55; float rough=max(st.w,0.55); /* one fillet of gold, worn */
          if(k>5.5){ /* the steps: wet stone, smooth from feet and water */ n=normalize(vN); if(dot(n,v)<0.0) n=-n; vec4 wn=textureLod(tNoise3,vW*vec3(0.30,0.30,0.30),0.0); n=normalize(n+(wn.xyz-0.5)*0.16); alb=vec3(0.028,0.036,0.050)*(0.5+1.0*wn.x)*(1.0-0.6*joint); rough=0.34+0.3*wn.y; eGlow=n.y>0.5?1.1:0.5; }
          float gold=(k>1.5&&k<2.5?1.0:0.0)*smoothstep(0.15,0.55,textureLod(tNoise3,vW*0.16,0.0).y+0.25); alb=mix(alb,vec3(0.95,0.56,0.20)*(0.4+h0),gold); rough=mix(rough,0.30,gold); float metal=step(0.5,gold);
          /* the light of the grooves on the reveal: strongest at the slab, fading towards us */ vec2 b=vA.xy*vec2(0.93,1.0); b.y=clamp(b.y,0.5,46.0); float spill=(cGlow(b,3.4)*1.4+cGlow(b*vec2(0.86,1.0),4.6)*2.6+cGlow(b*vec2(0.7,1.0),5.6)*3.0)*smoothstep(0.0,0.35,uW.x); vec3 inw=normalize(-vec3(vA.x,0.0,0.0)); float face=k<0.5?1.0/(1.0+max(vQ.x,0.0)*0.55):k<3.5?0.42:k<5.5?0.16:0.0; float amb; vec3 c=eShade(vW,n,v,alb,rough,metal,0.9,amb); float la=l_luma(c); la*=amb; float ind; c+=eWide(vW,n,v,alb*(1.0-0.6*metal),1.0-0.6*joint,vec3(0.5,0.45,1.5),ind); la+=ind; c+=(alb*5.0+0.006)*vec3(1.0,0.52,0.19)*spill*face*uW.y*(0.92+0.14*uNave.w)*(0.12+0.5*eThrough(vW))*0.45; amb=clamp(la/max(l_luma(c),1e-4),0.0,1.0); lucyOut(c,amb,n,alb,rough,metal); }` });
      const a = new THREE.Mesh(plane, slab), b = new THREE.Mesh(arch, jamb); a.frustumCulled = b.frustumCulled = false; a.name = 'slab:' + p.name; b.name = 'portal:' + p.name; g.add(a, b); if (D.sea) { const c = new THREE.Mesh(foot, jamb); c.frustumCulled = false; c.name = 'stairs:' + p.name; g.add(c); } g.updateMatrixWorld(true); this.solid.add(g); this.items.push({ g, w, t: p.t, z: p.z, c: new THREE.Vector3(p.side * D.x, PANE_CENTER_Y, p.z) });
    });
  }
  /** near slabs are being cut; the three that shine most light the stone around them */
  update(time: number, camZ: number, lit: number, P: THREE.Vector4[]) {
    let k = 0; for (const q of P) q.w = 0; for (const i of this.items) { const d = camZ - i.z; const on = lit > 0 && d > -30 && d < 460 && time < T.drop; i.g.visible = on; if (!on) continue; const w = smooth(0, 1, clamp((time - (i.t - 3.9)) / 2.55)); i.w.x = w >= 1 ? 1.01 : w; i.w.y = lit; if (w > 0.01 && k < P.length && d > -14) { P[k].set(i.c.x, i.c.y, i.c.z + 3, w * lit); k++; } }
  }
}
