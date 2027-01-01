import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { loadBytes } from '../../core/bytes';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { VISAGE_GLSL } from './visage';
import { APEX, CHAPEL, EYE_GLSL, REACH, SPRING, W } from './glsl';
import { PANES, RIBS, clamp, type W4 } from './time';

/**
 * THE PEOPLE ARE THE LIGHT. Everybody who ever looked up stands in here: small, still, upright, the face lifted to the light ahead, one flame held at the height of the heart.
 * Twelve calm poses (tools/eye/people.mjs, four sizes each) stand in rows: up the ribs, along the windows, on the banks of the water, on the branches, along the lip of the wave. The rows draw the building.
 * Far ahead they are dark. On every beat the fire starts at the foot of the next rib and runs up to its crown (`eFire` in glsl.ts); behind him they burn on.
 * A `Choir` is a set of such figures: bodies (near ones finely cut, far ones a notch in the stone, beyond that none), and one flame for each of them in `fire`, which belongs into the fx scene.
 */
/** the slabs are drawn this much smaller than they were cut */
export const DOOR = 0.53;
export type V3 = [number, number, number];
export const MAN = 0, SHE = 1, MOTHER = 2, KNEEL = 3, CHILDUP = 4, HAND = 5, WALK = 6, OLD = 7, PAIR = 8, REST = 9, CHILD = 10, SIT = 11, STEP = 12;
/** whose face they wear (0 a woman, 1 a man who has worked, 2 a young one, 3 a stone to stand on), how tall they are, and where the flame burns (metres at life size, the same table as in people-poses.inc) */
const WHO = [1, 0, 0, 1, 1, 2, 0, 0, 1, 1, 2, 0, 3], SIZE = [1, 0.97, 0.97, 1, 1, 0.97, 0.97, 0.94, 1, 1.02, 0.62, 1, 1];
const FLAME: (V3 | null)[] = [[0, 1.275, 0.315], [0.020, 1.270, 0.345], [0, 1.255, 0.345], [0, 0.735, 0.335], [-0.010, 1.225, 0.350], [-0.010, 1.250, 0.340], [-0.010, 1.235, 0.360], [0, 1.190, 0.415], [0.020, 1.235, 0.345], [-0.010, 1.250, 0.340], [0, 1.235, 0.325], [0, 0.815, 0.335], null];
const FLOATS = 12, LODS = 4;
interface Cut { P: THREE.BufferAttribute; Q: THREE.BufferAttribute; I: THREE.BufferAttribute; tris: number }
export interface Kit { n: number; geo: Cut[][]; at: { neck: THREE.Vector3; head: THREE.Vector3; pel: THREE.Vector3; size: number }[]; face: THREE.Texture[] }
/** what they stand on: a corbel, turned on the lathe, with a thin lip of gold */
function corbel(N: number): Cut {
  const ring: [number, number, number, number, number][] = [[0, 0, 0, 1, 1], [0.34, 0, 0, 1, 1], [0.35, -0.002, 1, 0.15, 3], [0.35, -0.045, 1, 0, 3], [0.29, -0.065, 0.5, -0.86, 1], [0.25, -0.110, 0.86, -0.5, 1], [0.19, -0.230, 0.90, -0.45, 1], [0.05, -0.340, 0.5, -0.86, 1]]; const P: number[] = [], Q: number[] = [], I: number[] = [];
  ring.forEach(([r, y, nr, ny, m]) => { for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(nr, ny) || 1; P.push(Math.round(c * r * 11000), Math.round(y * 11000), Math.round(s * r * 11000), m * 8192); Q.push(Math.round(c * nr / l * 127), Math.round(ny / l * 127), Math.round(s * nr / l * 127), 120); } }); for (let j = 0; j + 1 < ring.length; j++) for (let k = 0; k < N; k++) { const a = j * (N + 1) + k, b = a + N + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  return { P: new THREE.BufferAttribute(new Int16Array(P), 4), Q: new THREE.BufferAttribute(new Int8Array(Q), 4, true), I: new THREE.BufferAttribute(new Uint16Array(I), 1), tris: I.length / 3 };
}
let kit: Promise<Kit> | null = null;
export const loadKit = (base: string) => (kit ??= loadBytes(base + 'eye/people.bin').then(b => {
  const h = new DataView(b), n = h.getUint32(4, true), nv = h.getUint32(8, true); let o = 16; const dir: number[][] = []; for (let i = 0; i < n * LODS; i++, o += 20) dir.push([0, 1, 2, 3, 4].map(k => h.getUint32(o + k * 4, true))); const at: Kit['at'] = []; for (let i = 0; i < n; i++, o += 44) { const f = (k: number) => h.getFloat32(o + k * 4, true), v = (k: number) => new THREE.Vector3(f(k), f(k + 1), f(k + 2)); at.push({ neck: v(0), head: v(3), size: f(6), pel: v(7) }); }
  const a = o, q = a + nv * 8, x = q + nv * 4; const geo = at.map((_, p) => [0, 1, 2, 3].map(l => { const [v0, vc, i0, ic] = dir[p * LODS + l]; return { P: new THREE.BufferAttribute(new Int16Array(b, a + v0 * 8, vc * 4), 4), Q: new THREE.BufferAttribute(new Int8Array(b, q + v0 * 4, vc * 4), 4, true), I: new THREE.BufferAttribute(new Uint16Array(b, x + i0 * 2, ic), 1), tris: ic / 3 }; }));
  geo.push([corbel(20), corbel(12), corbel(7), corbel(5)]); at.push({ neck: new THREE.Vector3(0, 99, 0), head: new THREE.Vector3(0, 99, 0), size: 1, pel: new THREE.Vector3() }); return { n: n + 1, geo, at, face: [] as THREE.Texture[] };
}));

/** the figures of one set. Fill it with `put`; `offer` chooses who is drawn and how finely. mat: which stone (whole number) and when the fire reaches him (fraction, 0 at the foot to 0.95 at the crown) */
export class Cast {
  d = new Float32Array(FLOATS * 256); pose = new Uint8Array(256); n = 0;
  put(pose: number, p: V3, up: V3, face: V3, s: number, mat: number, out: V3, seed: number, flag = 0) {
    if ((this.n + 1) * FLOATS > this.d.length) { const d = new Float32Array(this.d.length * 2); d.set(this.d); this.d = d; const q = new Uint8Array(this.pose.length * 2); q.set(this.pose); this.pose = q; }
    const [X, Z] = basis(up, face); this.d.set([p[0], p[1], p[2], s * SIZE[pose], QU.x, QU.y, QU.z, QU.w, mat, seed, Math.atan2(out[0] * X[0] + out[1] * X[1] + out[2] * X[2], out[0] * Z[0] + out[1] * Z[1] + out[2] * Z[2]), flag], this.n * FLOATS); this.pose[this.n++] = pose;
  }
}
const M = new THREE.Matrix4(), QU = new THREE.Quaternion(), QY = new THREE.Quaternion();
/** the turn that stands a body up along `up`, looking towards `face`; returns its left and its front */
function basis(up: V3, face: V3): [number[], number[]] { let l = Math.hypot(up[0], up[1], up[2]) || 1; const y0 = up[0] / l, y1 = up[1] / l, y2 = up[2] / l, f = face[0] * y0 + face[1] * y1 + face[2] * y2; let z0 = face[0] - y0 * f, z1 = face[1] - y1 * f, z2 = face[2] - y2 * f; l = Math.hypot(z0, z1, z2); if (l < 1e-4) { z0 = 1; z1 = 0; z2 = 0; } else { z0 /= l; z1 /= l; z2 /= l; } const x0 = y1 * z2 - y2 * z1, x1 = y2 * z0 - y0 * z2, x2 = y0 * z1 - y1 * z0; M.set(x0, y0, z0, 0, x1, y1, z1, 0, x2, y2, z2, 0, 0, 0, 0, 1); QU.setFromRotationMatrix(M); return [[x0, x1, x2], [z0, z1, z2]]; }
/** pixels tall at which the next finer cut is taken */
const CUT = [170, 62, 21];
/** triangles one set may spend; whoever stands further back is cut more coarsely */
const SPEND = 8e5;
export interface Look { name: string; uniforms: Record<string, { value: any }>; head: string; place: string; shade: string; vary?: string; /** sets rd (from the neck to what they look at, in their own frame), lit (does the flame burn) and flare (it has just been lit) */ look?: string; /** how large and how bright the flames are, and whether floor and water show them again */ flame?: number; glow?: number; mirror?: boolean }
interface Slot { a: Float32Array[]; k: number; f: number }
export class Choir {
  readonly group = new THREE.Group(); readonly fire = new THREE.Group(); private b: { g: THREE.InstancedBufferGeometry; m: THREE.Mesh; at: THREE.InstancedBufferAttribute[]; n: number; max: number }[] = []; private fl: { g: THREE.InstancedBufferGeometry; at: THREE.InstancedBufferAttribute[]; n: number; max: number }; tris = 0; count = 0;
  constructor(ctx: Ctx, kit: Kit, look: Look, max: [number, number, number, number], poses?: Set<number>, flames = 600) {
    for (let p = 0; p < kit.n; p++) { if (poses && !poses.has(p)) { for (let l = 0; l < LODS; l++) this.b.push(null!); continue; } const mat = gbufferMaterial(ctx.U, { name: look.name, uniforms: { ...look.uniforms, uNeck: { value: kit.at[p].neck }, uHeadC: { value: kit.at[p].head }, uPel: { value: kit.at[p].pel }, uFace: { value: new THREE.Vector3(kit.at[p].size, WHO[p], 0) }, uFlA: { value: new THREE.Vector3(...(FLAME[p] ?? [0, 1.25, 0.33])) }, tF0: { value: kit.face[0] }, tF1: { value: kit.face[1] } }, vertex: BODY_V(look), fragment: `${look.head}\n${VARY}${look.vary ?? ''}\n${VISAGE_GLSL}${look.shade}` });
      for (let l = 0; l < LODS; l++) { const G = kit.geo[p][l], g = new THREE.InstancedBufferGeometry(); g.setAttribute('aP', G.P); g.setAttribute('aQ', G.Q); g.setIndex(G.I); const N = max[l] * (p === STEP ? 3 : 1), at = ['aO', 'aR', 'aM'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = look.name; m.visible = false; /* the near ones first, the walls after all of them: what they hide is never shaded */ m.renderOrder = l - LODS; this.group.add(m); this.b.push({ g, m, at, n: 0, max: N }); } }
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const at = ['aO', 'aR', 'aM', 'aA'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(flames * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; this.fl = { g, at, n: 0, max: flames };
      for (const mir of look.mirror ? [false, true] : [false]) { const m = new THREE.Mesh(g, fxMaterial(ctx.U, { name: look.name + (mir ? 'Mirror' : 'Fire'), uniforms: look.uniforms, defines: mir ? { MIRROR: 1 } : {}, vertex: FLAME_V(look), fragment: FLAME_F })); m.frustumCulled = false; m.name = look.name + (mir ? 'Mirror' : 'Fire'); m.renderOrder = mir ? 4 : 5; this.fire.add(m); } }
  }
  /** a set that never changes: everybody drawn as finely as `lod` says on a large screen, one cut coarser on a small one */
  fix(c: Cast, lod: number[]) { this.set = [c, lod]; this.f = -1; this.fit(0); }
  private set: [Cast, number[]] | null = null; private f = -1; private slot: (Slot | null)[] = [];
  private flame(c: Cast, i: number) { const F = this.fl, an = FLAME[c.pose[i]]; if (!an || F.n >= F.max) return -1; const k = F.n++ * 4; for (let j = 0; j < 3; j++) for (let q = 0; q < 4; q++) (F.at[j].array as Float32Array)[k + q] = c.d[i * FLOATS + j * 4 + q]; const A = F.at[3].array as Float32Array; A[k] = an[0]; A[k + 1] = an[1]; A[k + 2] = an[2]; A[k + 3] = SIZE[c.pose[i]]; return k; }
  /** h: height of the picture in pixels */
  fit(h: number) { const f = h > 1300 ? 0 : 1; if (!this.set || f === this.f) return; this.f = f; const [c, lods] = this.set; this.begin(); this.slot = new Array(c.n).fill(null); for (let i = 0; i < c.n; i++) { const fk = this.flame(c, i); let l = Math.min(3, lods[i] + f), b = this.b[c.pose[i] * LODS + l]; while (b && b.n >= b.max && l < 3) b = this.b[c.pose[i] * LODS + ++l]; if (!b || b.n >= b.max) { this.slot[i] = { a: [], k: 0, f: fk }; continue; } const k = b.n++ * 4; this.slot[i] = { a: b.at.map(q => q.array as Float32Array), k, f: fk }; for (let j = 0; j < 3; j++) for (let q = 0; q < 4; q++) (b.at[j].array as Float32Array)[k + q] = c.d[i * FLOATS + j * 4 + q]; } this.end(); }
  /** put figure i of a fixed set somewhere else: feet, up, the way it looks, size (0: gone). Call `flush` when all have moved */
  move(i: number, p: V3, up: V3, face: V3, s: number, yaw = 0, light = 1) { const q = this.slot[i]; if (!q) return; if (s > 0) { basis(up, face); if (yaw) QU.multiply(QY.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2))); } s *= SIZE[this.set![0].pose[i]]; const w = (a: Float32Array[], k: number) => { a[0][k] = p[0]; a[0][k + 1] = p[1]; a[0][k + 2] = p[2]; a[0][k + 3] = s; a[2][k + 3] = light; if (s > 0) { a[1][k] = QU.x; a[1][k + 1] = QU.y; a[1][k + 2] = QU.z; a[1][k + 3] = QU.w; } }; if (q.a.length) w(q.a, q.k); if (q.f >= 0) w(this.fl.at.map(x => x.array as Float32Array), q.f); }
  flush() { for (const b of this.b) if (b && b.n) for (const a of b.at) a.needsUpdate = true; for (const a of this.fl.at) a.needsUpdate = true; }
  begin() { for (const b of this.b) if (b) b.n = 0; this.fl.n = 0; this.tris = this.count = 0; }
  /** offer figures i0..i1 of a cast, seen from (x, y, z); px = pixels per metre at one metre; far: how far bodies are drawn, flames go on for ever */
  offer(c: Cast, i0: number, i1: number, x: number, y: number, z: number, px: number, far = 1e9, thin = 1) {
    const d = c.d; for (let i = i0; i < i1; i++) { const o = i * FLOATS, s = d[o + 3], dz = z - d[o + 2]; if (dz < -s * 1.2) continue; const dx = d[o] - x, dy = d[o + 1] + s * 0.8 - y; if (Math.abs(dx) > 2.4 * dz + s * 3 + 6 || Math.abs(dy) > 1.6 * dz + s * 3 + 6) continue; this.flame(c, i); if (dz > far) continue; const h = 1.75 * s * px / Math.sqrt(dx * dx + dy * dy + dz * dz + 0.01); if (h < (c.pose[i] === STEP ? 9 : 2.6) * thin) continue; let l = h > CUT[0] ? 0 : h > CUT[1] ? 1 : h > CUT[2] ? 2 : 3; if (this.tris > SPEND) l = Math.min(3, l + 1); let b = this.b[c.pose[i] * LODS + l]; while (b && b.n >= b.max && l < 3) b = this.b[c.pose[i] * LODS + ++l]; if (!b || b.n >= b.max) continue; const k = b.n++ * 4; this.tris += b.g.index!.count / 3; for (let j = 0; j < 3; j++) { const a = b.at[j].array as Float32Array; a[k] = d[o + j * 4]; a[k + 1] = d[o + j * 4 + 1]; a[k + 2] = d[o + j * 4 + 2]; a[k + 3] = d[o + j * 4 + 3]; } }
  }
  end() { for (const b of this.b) { if (!b) continue; b.g.instanceCount = b.n; b.m.visible = b.n > 0; if (b.n) { for (const a of b.at) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * 4); a.needsUpdate = true; } this.count += b.n; } } const F = this.fl; F.g.instanceCount = F.n; if (F.n) for (const a of F.at) { a.clearUpdateRanges(); a.addUpdateRange(0, F.n * 4); a.needsUpdate = true; } }
}
const VARY = 'varying vec3 vW,vN,vL,vK,vD; varying vec4 vB,vH; varying vec2 vFi; flat varying vec4 vHx; flat varying vec3 vHy; ';
/** aO: where the feet stand, size. aR: how it is turned. aM: x which stone and when the fire comes, y a number of its own, z where the stone behind it is not (angle in its own frame), w free */
const BODY_V = (k: Look) => /* glsl */ `${k.head}
attribute vec4 aP,aQ,aO,aR,aM; uniform vec3 uNeck,uHeadC,uPel,uFace,uFlA; ${VARY}${k.vary ?? ''}
vec3 qr(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ float mt=floor(aP.w/8192.0), r0=aP.w-mt*8192.0, hd=floor(r0/128.0), tw=(r0-hd*128.0)/127.0; hd/=63.0; float s=aO.w, me=fract(aM.y*7.31);
  /* what do they look at, and does it burn */ vec3 rd=vec3(0.0,1.0,4.0); float lit=1.0, flare=0.0; ${k.look ?? ''}
  vec3 l0=aP.xyz/11000.0, l=l0, n=aQ.xyz;
  /* the shoulders a little, then the head: everybody lifts the face, nobody quite like the next */ float yt=atan(rd.x,rd.z), pt=atan(rd.y,length(rd.xz)+1e-3), ty=clamp(yt,-1.2,1.2)*0.22; vec3 an=vec3(clamp(yt-ty,-1.05,1.05)*(0.62+0.38*fract(aM.y*5.9))+0.30*(me-0.5),clamp(pt,-0.10,0.40)+0.16*(fract(aM.y*3.7)-0.35),0.22*(fract(aM.y*11.3)-0.5)), c=cos(an), z=sin(an);
  mat3 H=mat3(c.x*c.z-z.x*z.y*z.z,c.y*z.z,-z.x*c.z-c.x*z.y*z.z, -c.x*z.z-z.x*z.y*c.z,c.y*c.z,z.x*z.z-c.x*z.y*c.z, z.x*c.y,z.y,c.x*c.y); vec3 q=l-uNeck; l=uNeck+mix(q,H*q,hd); n=mix(n,H*n,hd);
  float tc=cos(ty), ts=sin(ty); mat3 S=mat3(tc,0.0,-ts,0.0,1.0,0.0,ts,0.0,tc); vec3 o=vec3(uPel.x,0.0,uPel.z); q=l-o; l=o+mix(q,S*q,tw); n=normalize(mix(n,S*n,tw));
  /* they breathe, no more */ l.y*=1.0+0.003*sin(uTime*0.8+aM.y*40.0);
  vL=l0; vFi=vec2(lit,flare); vH=vec4((l0-uHeadC)/(0.224*uFace.x)+vec3(0.0,0.5,0.0),hd); vHx=vec4(qr(aR,S*H[0]),1.0); vHy=qr(aR,S*H[1]); vK=vec3(mt>0.5&&mt<1.5?1.0:0.0,mt>1.5&&mt<2.5?1.0:0.0,mt>2.5?1.0:0.0); float dep=dot(l.xz,vec2(sin(aM.z),cos(aM.z))); vB=vec4(aM.x,aQ.w*mix(0.40,1.0,smoothstep(-0.17,0.10,dep)),aM.y,s);
  vec3 w=qr(aR,l)*s, m=qr(aR,n), p=aO.xyz+w; vD=qr(aR,S*(uFlA+vec3(0.0,0.07,0.0))-l); vN=m; vW=p; ${k.place} }`;
/** One flame for everybody. Near: a small tongue of fire with a breath around it; further off a point that never gets lost between two pixels. MIRROR: the same once more, drawn out on polished stone and water */
const FLAME_V = (k: Look) => /* glsl */ `${k.head}
#define uNeck vec3(0.0,1.45,0.0)
attribute vec4 aO,aR,aM,aA; ${k.vary ?? ''} varying vec4 vQ; varying vec4 vC; vec3 vW,vN,vL,vK,vD; vec4 vB,vH,vHx; vec3 vHy; vec2 vFi;
vec3 qr(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ vQ=vec4(0.0); vC=vec4(0.0); gl_Position=vec4(2.0,2.0,2.0,1.0); float s=aO.w, me=fract(aM.y*7.31); if(s<=0.0) return; vec3 rd=vec3(0.0,1.0,4.0); float lit=1.0, flare=0.0; ${k.look ?? ''} if(lit<=0.004) return;
  float wob=sin(uT*(5.0+3.0*me)+aM.y*90.0); vec3 l=aA.xyz+vec3(0.010*wob,0.0,0.0), w=qr(aR,l)*s, m=vec3(0.0,1.0,0.0), p=aO.xyz+w; vHx=vec4(1.0,0.0,0.0,1.0); vHy=m; vN=m; vD=m; { /* far off nobody hides his light behind his back */ vec3 to=uCam-p; float d=length(to); vec3 b=to/max(d,1e-3)*min(0.55*s,0.011*d); p+=b; w+=b; } vW=p; ${k.place}
  if(gl_Position.w<0.6||gl_Position.x>1.9*gl_Position.w) { gl_Position=vec4(2.0,2.0,2.0,1.0); return; } float weak=1.0;
#ifdef MIRROR
  { vec3 f=vW, e=eEye(f); vec4 lw=eLead(eBar(f.z)); float fy=-0.9*lw.z-1.2*lw.y, up=0.10+2.0*lw.y; if(f.y>fy+26.0||e.y<fy+1.0){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } float a=e.y-fy, t=a/(a+f.y-fy); vec3 F=e+(vec3(f.x,2.0*fy-f.y,f.z)-e)*t; float bank=abs(F.x-(2.4*sin(F.z*0.037+2.0)+0.9*sin(F.z*0.093))); weak=lw.x+lw.y*0.75+lw.z*smoothstep(8.3,6.9,bank)*1.5+0.35*eWoven(eBar(f.z)); weak*=smoothstep(21.0,18.5,abs(F.x))*smoothstep(26.0,8.0,f.y-fy); if(weak<=0.01){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } F.y+=up; gl_Position=uViewProjJ*vec4(eNarrow(F),1.0); if(gl_Position.w<0.6) return; }
#endif
  vec4 q=gl_Position; float ppm=uRes.y*0.5/(q.w*uCamNF.z), ps=uRes.y/540.0; float h=0.235*(s/max(aA.w,0.3)*0.5+0.5*s)*(0.86+0.28*fract(aM.y*5.3))*(1.0+0.45*flare)*${(k.flame ?? 1).toFixed(2)}*ppm; /* height of the flame in pixels */ float dot_=smoothstep(7.5,3.0,h), sg=max(0.27*h,0.66+0.10*ps), k=clamp(0.27*h/sg,0.0,1.0);
  float var=fract(aM.y*23.7); float L=lit*(0.30+1.05*var*var+0.35*step(0.82,var))*(1.0+2.4*flare)*(1.0+0.30*uNave.w)*(0.93+0.07*wob)*${(k.glow ?? 1).toFixed(2)};
#ifdef MIRROR
  float sx=max(0.34*h,0.62), sy=max(h*2.6,2.2*ps); vec2 e=vec2(sx,sy)*2.4; vQ=vec4(position.xy*2.4,1.0,fract(aM.y*17.0)*9.0+uT*0.7); vC=vec4(vec3(1.0,0.50,0.17)*L*weak*0.55*mix(1.0,pow(k,0.8),dot_),2.0); vec2 c0=vec2(0.0);
#else
  vec2 e=vec2(mix(h*2.5,sg*3.6,dot_)); vec2 c0=vec2(0.0,0.42*h); vQ=vec4(position.xy*e/max(h,1e-3)+vec2(0.0,0.42),0.0,sg/max(h,1e-3)); vQ.x+=0.05*wob*max(vQ.y,0.0); vC=vec4(vec3(1.0,0.56,0.21)*L,dot_); vC.rgb*=mix(1.0,pow(k,1.15),dot_);
#endif
  q.xy+=(position.xy*e+c0)/(uRes*0.5)*q.w; gl_Position=q; }`;
const FLAME_F = /* glsl */ `varying vec4 vQ; varying vec4 vC;
void main(){ if(vC.w>1.5){ /* on water: a broken streak */ float br=0.62+0.55*sin(vQ.y*5.0+vQ.w)*sin(vQ.y*11.0-vQ.w*1.7); gl_FragColor=vec4(vC.rgb*exp(-dot(vQ.xy,vQ.xy)*1.25)*max(br,0.0),0.0); return; }
  vec2 q=vQ.xy; float y=q.y, r=length(q-vec2(0.0,0.42)); vec3 c=vec3(0.0); if(vC.w<0.999){ float wd=0.27*sqrt(max(y,0.0)+0.01)*max(1.04-y,0.0)*1.45, body=smoothstep(wd+0.045,wd*0.20,abs(q.x))*smoothstep(-0.03,0.10,y)*smoothstep(1.04,0.72,y); vec3 hot=mix(vec3(1.0,0.43,0.10),vec3(1.0,0.84,0.56),body*smoothstep(1.0,0.20,y)); c=hot*body*9.0+vec3(1.0,0.50,0.17)*(0.62*exp(-r*r*5.5)+0.13*exp(-r*r*0.95)*smoothstep(2.5,1.4,r)); c*=l_luma(vC.rgb)*1.55; }
  float g=r/max(vQ.w,1e-4); vec3 d=(vC.rgb*3.4+vec3(1.0,0.86,0.62)*l_luma(vC.rgb)*3.4*exp(-g*g*1.2))*exp(-g*g*0.62); gl_FragColor=vec4(mix(c,d,vC.w),0.0); }`;

// ---------------------------------------------------------------------------------------------- where they stand in the nave
const S0 = 0.474, AX = 18.4545, AR = 40.4545; type P2 = [number, number];
const bez = (a: P2, b: P2, c: P2, d: P2, t: number): P2 => { const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t; return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]]; };
const cNave = (s: number): P2 => { if (s < S0) return [W, SPRING * s / S0]; const a = (s - S0) / (1 - S0) * 1.09783; return [-AX + AR * Math.cos(a), SPRING + AR * Math.sin(a)]; };
const cSea = (s: number, r: boolean): P2 => r ? bez([15, -7], [53, 9], [47, 101], [-14, 63], s) : bez([15, -7], [46, 6], [33, 86], [7, 54], s);
const cWood = (s: number, r: boolean): P2 => r ? bez([25, -3], [14, 30], [24, 72], [-4, 80], s) : bez([23, -3], [19, 24], [16, 66], [4, 80], s);
const cRing = (s: number, r: boolean): P2 => { const a = -1.15 + (1.5708 + 1.15) * s, R = 33 + (r ? 2.4 : -2.4) * Math.cos(a); return [R * Math.cos(a), 28 + R * Math.sin(a)]; };
const st = (a: number, b: number, x: number) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, mx = (a: number, b: number, t: number) => a + (b - a) * t;
const aHead = (x: number) => { x = Math.min(1, Math.max(0, x)) * 22 + AX; return Math.sqrt(Math.max(AR * AR - x * x, 0)) / 36; };
/** `path` of arch.ts once more: a point of the rib. reach 0: the great arch */
const crest = (z: number) => 7.5 * Math.sin(z * 0.050 + 1.0) + 4.2 * Math.sin(z * 0.127 + 2.2);
export function ribPath(q: number, w: W4, sd: number, k: number, reach: number, kx: number, z = 0): V3 {
  const r = sd > 0; if (reach === 0) { let x = 0, y = 0; const c = [cNave(q), cSea(q, r), cWood(q, r), cRing(q, r)]; for (let i = 0; i < 4; i++) { x += w[i] * c[i][0]; y += w[i] * c[i][1]; } { const e = w[1] * crest(z) * q * q * q; x += sd * e; y += 0.3 * e; } return [sd * x * mx(kx, 1, st(0.62, 1, q) * (w[1] + w[2])), y, -10 * q * q * w[1] + w[2] * 2.6 * Math.sin(q * 6 + k * 6.28) * q]; }
  const s = mx(0.30, 1, q), a = cSea(s, r), b = cWood(s, r), c = cRing(mx(0.12, 1, q), r); const x = w[0] * W * (1 - q) + w[1] * a[0] * 1.04 + w[2] * b[0] * 1.12 + w[3] * c[0] * 1.03, y = w[0] * (SPRING - 0.25 + (APEX - SPRING) * aHead(1 - q)) + w[1] * a[1] * 1.03 + w[2] * b[1] + w[3] * c[1] * 1.03;
  return [sd * x * kx, y, -reach * (w[0] * q + w[1] * q * q + w[2] * (q + 0.10 * Math.sin(q * 7 + k * 9)) + w[3] * Math.sin(q * 1.5708))];
}
/** half thickness of a rib */
export function ribThick(s: number, w: W4, major: number): P2 {
  const m = 1 + 0.3 * major, f = st(S0 - 0.02, S0 + 0.03, s), p = Math.pow(Math.max(s, 0), 1.35), g = 2.5 * (mx(1, 0.26, st(0.1, 1, s)) + 1.5 * Math.exp(-s * 20)); return [(w[0] * mx(3, 2, f) + w[1] * mx(4, 0.12, p) * (1 + 0.05 * major) + w[2] * g + w[3] * 2) * m, (w[0] * mx(2.5, 1.6, f) + w[1] * mx(2.4, 0.1, p) + w[2] * g + w[3] * 2.8) * m];
}
/** how much of the rib of arch.ts stands behind them */
export const CORE = 0.92;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** the doors, as panes.ts hangs them: x from the axis, size, half width and springing before scaling */
export const DOORS = PANES.map(p => { /* in the sea a door stands on a flight of steps that rises out of the water, a little nearer to the axis */ let i = 0; while (i < RIBS.length - 2 && RIBS[i + 1].z > p.z) i++; const sea = RIBS[i].s[1] > 0.5; return { z: p.z, side: p.side, x: sea ? 24.6 : 26.6, y: sea ? 2.5 : 0, sea, k: DOOR, hw: 11.6, sp: 32, cant: 0.2 }; });
/** the same floors as in arch.ts: water of the sea, the channel in the wood with its two banks, sand */
const hSea = (x: number, z: number) => { let a = Math.sin(z * 0.075 + 0.6 * Math.sin(x * 0.09)); const b = Math.sin(z * 0.19 + x * 0.16 + 1.0); a = 1 - Math.abs(a); return -3.0 + 3.6 * a * a * a + 0.8 * (1 - Math.abs(b)) + 4.0 * st(9, 21, Math.abs(x)); };
/** how far from the middle of the channel its banks are, and where that middle is */
export const BANK = 11.0;
export const bankAt = (z: number) => 2.4 * Math.sin(z * 0.037 + 2.0) + 0.9 * Math.sin(z * 0.093);
const hSand = (x0: number, z: number) => { const x = x0 + 7 * Math.sin(z * 0.026) + 3 * Math.sin(z * 0.061), side = st(9, 30, Math.abs(x)); return -1 + side * side * 13 + 2.6 * Math.pow(1 - Math.abs(Math.sin(z * 0.0393 + x * 0.045)), 2) * side; };
/** a walk along both sides of the nave, at the height of his feet: here they stand nearest to him */
export const WALK_X = 17.7, WALK_Y = 6.6;
const hWood = (x: number, z: number) => { const c = bankAt(z), d = Math.abs(x - c), g = (a: number, w: number) => Math.exp(-(a / w) * (a / w)); return -1.15 + g(d - BANK - 0.4 - 0.6 * Math.sin(z * 0.23 + Math.sign(x - c) * 1.3), 2.3) * 1.5 + g(Math.abs(x) - 18.5 - 2.0 * Math.sin(z * 0.05), 2.8) * 1.6 + 1.15 * st(7.2, 9.6, d) + 3.2 * st(17, 27, Math.abs(x)); };
/** the steps before a door in the sea, in units of the door */
export const STAIR = 1.55;
/** how large they are: life size would be 1, but he flies twenty metres from them */
const TALL = 1.72;

export class Nave {
  readonly choir: Choir; private cast = new Cast(); private at: number[] = [0]; private z0 = 1e9; private px = 0; private last = -1;
  constructor(ctx: Ctx, E: Record<string, { value: any }>, kit: Kit, private tier: number, private limbs: { z: number; d: number[] }[]) {
    let sd = 991; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < RIBS.length; i++) { this.rib(i, r); if (RIBS[i + 1]) { this.rows(i, r); this.wave(i, r); this.trees(i, r); this.door(i, r); } this.at.push(this.cast.n); }
    this.choir = new Choir(ctx, kit, NAVE_LOOK(E), tier === 0 ? [4, 24, 90, 260] : [16, 90, 260, 420], undefined, tier === 0 ? 1600 : 5200);
  }
  private song(w: W4) { let k = 0; for (let j = 1; j < 4; j++) if (w[j] > w[k]) k = j; return k; }
  /** somebody: never the same as the one before. q: when the fire comes; step: he needs a stone under his feet */
  private stand(r: () => number, p: V3, F: V3, s: number, mat: number, q: number, O: V3, step = false, set = ALL) { let pose = this.last; for (let k = 0; k < 4 && pose === this.last; k++) pose = set[Math.floor(r() * set.length)]; this.last = pose; const m = mat + 0.95 * clamp(q), a = Math.atan2(F[0], F[2]) + (r() - 0.5) * 0.70, e = r(); this.cast.put(pose, p, [0, 1, 0], [Math.sin(a), 0, Math.cos(a)], s * (0.87 + 0.26 * r()), m, O, e); if (step) this.cast.put(STEP, p, [0, 1, 0], [0, 0, 1], s * 1.05, m, O, e); }
  private one(r: () => number, pose: number, p: V3, F: V3, s: number, mat: number, q: number, O: V3, turn: number) { const a = Math.atan2(F[0], F[2]) + turn; this.last = pose; this.cast.put(pose, p, [0, 1, 0], [Math.sin(a), 0, Math.cos(a)], s * (0.87 + 0.26 * r()), mat + 0.95 * clamp(q), O, r()); }
  /** how people really stand: in twos and threes, close together, one with a hand on the back of the next, a child in front; then a gap, then somebody alone. at: where the ground is at z, deep: how far it reaches sideways, gap: metres between two groups */
  private groups(r: () => number, z0: number, z1: number, sd: number, at: (z: number, x: number) => V3, F: V3, s: number, mat: number, q: number, O: V3, deep: number, gap: [number, number], set = ALL) {
    let z = z0 - 1.5 * r(); while (z > z1) { const n = [1, 2, 3, 2, 3, 1, 4, 2][Math.floor(r() * 8)], hold = n > 1 && r() < 0.6 ? 1 + Math.floor(r() * (n - 1)) : 0, zs = z; let side = (r() - 0.5) * deep;
      for (let j = 0; j < n && z > z1; j++) { const tight = hold > 0 && j === hold; if (j) { z -= s * (tight ? 0.60 : 0.66 + 0.30 * r()); if (!tight) side = clamp((side / deep + 0.5) + (r() - 0.5) * 1.1) * deep - 0.5 * deep; } /* the hand reaches to the left: on one side of the nave that is the one before, on the other the one behind */ const hand = tight && sd > 0 || sd < 0 && hold > 0 && j === hold - 1; let pose = this.last; for (let k = 0; k < 4 && pose === this.last; k++) pose = set[Math.floor(r() * set.length)]; if (hold && (j === hold || j === hold - 1)) pose = hand ? HAND : [SHE, OLD, MAN, REST, MOTHER][Math.floor(r() * 5)]; this.one(r, pose, at(z, side), F, s, mat, q, O, hold && (j === hold || j === hold - 1) ? 0.06 * (r() - 0.5) : (r() - 0.5) * 0.95); }
      if (r() < 0.42) this.one(r, CHILD, at(zs - (zs - z) * r() - 0.35 * s * (r() - 0.5), -sd * (0.5 * deep + 0.28 * s)), F, s * 1.04, mat, q, O, (r() - 0.5) * 1.3); z -= gap[0] + (gap[1] - gap[0]) * r() * r() + s * 0.5; }
  }
  /** the ribs: one above the other up the piers, shoulder to shoulder over the arch. Everybody stands upright on a stone of his own and looks past us into the light */
  private rib(i: number, r: () => number) {
    const R = RIBS[i], P = RIBS[Math.max(0, i - 1)], w = R.w, mat = this.song(w);
    for (const sd of [1, -1]) { const kx = 1 + CHAPEL * (sd > 0 ? R.kr : R.kl) * (1 - w[1]); for (const kk of this.tier === 0 ? [0] : [0, 0.5, -0.5]) { const reach = kk === 0 ? 0 : kk * (kk > 0 ? R.len : P.len); const at = (q: number): V3 => { const p = ribPath(q, w, sd, R.seed, reach, kx, R.z); return [p[0], p[1], p[2] + R.z]; };
      /* fi: where on the rib, as an angle from him who comes towards the axis */ for (const fi of kk === 0 ? [-0.70, 0.50, 1.50] : [0.35]) { const end = kk !== 0 || fi < 0 ? 0.985 : S0 * 0.95; let q = kk !== 0 ? 0.10 : 0.022 + 0.05 * (fi > 1 ? 1 : 0) + (fi > 0 && fi < 1 ? 0.023 : 0), run = 5 + Math.floor(r() * 7); /* a trunk is no ladder: in the wood the lights begin where the branches do */ if (w[2] > 0.5) { if (fi > 1) continue; q = Math.max(q, kk === 0 ? 0.33 + 0.04 * r() : 0.12); }
        for (let g = 0; q < end && g < 80; g++) { const a = at(q), b = at(Math.min(q + 0.004, 1)), d = sub(b, a), arc = Math.hypot(...d) / (Math.min(q + 0.004, 1) - q || 1e-3), T = unit(d), Z = unit([-T[0] * T[2], -T[1] * T[2], 1 - T[2] * T[2]]); let N = cross(T, Z); N = [-N[0] * sd, -N[1] * sd, -N[2] * sd]; const th = ribThick(kk === 0 ? q : mx(0.52, 0.98, q), w, R.major); if (kk !== 0) { const f = (w[0] * 0.36 + (1 - w[0]) * 0.25) * mx(1.35, 0.8, q); th[0] *= f; th[1] *= f; }
          /* over the arch they step forward, or the stone would hide them from below */ const s = TALL * (kk === 0 ? 1 : 0.94), fa = kk !== 0 || fi > 0 ? fi : mx(fi, 0.42, Math.max(st(S0 * 0.9, S0 + 0.16, q), w[3])), cu = Math.sin(fa) * th[0] * CORE, su = Math.cos(fa) * th[1] * CORE, O = unit([N[0] * cu + Z[0] * su, N[1] * cu + Z[1] * su, N[2] * cu + Z[2] * su]); const ds = Math.min(1.75 * s * 1.34 / Math.max(Math.abs(T[1]), 1e-3), 0.62 * s * (kk === 0 ? 1.75 : 2.5) / Math.max(Math.hypot(T[0], T[2]), 1e-3));
          if (run-- > 0) this.stand(r, [a[0] + N[0] * cu + Z[0] * su + O[0] * 0.30 * s, a[1] + N[1] * cu + Z[1] * su, a[2] + N[2] * cu + Z[2] * su + O[2] * 0.30 * s], [-sd * 0.92, 0, 0.30], s, mat, kk === 0 ? q : 0.5 + 0.5 * q, O, true, UP); else run = 6 + Math.floor(r() * 8);
          q += ds * (0.84 + 0.42 * r()) / arc; } } } }
  }
  /** a line of people along the nave: x and y over z, d metres apart, now and then a gap */
  private line(r: () => number, z0: number, z1: number, d: number, at: (z: number) => [number, number] | null, F: V3, s: number, mat: number, q: number, O: V3, set = ALL, gap = 0.10) { for (let z = z0 - d * r(); z > z1; z -= d * (0.80 + 0.40 * r())) { if (r() < gap) { z -= d * 0.8; continue; } const p = at(z); if (p) this.stand(r, [p[0], p[1], z], F, s, mat, q, O, false, set); } }
  /** between the ribs: two ranks on the floor, one along the foot of the windows, black against the glass; on the banks of the water; along the ridge of the sand */
  private rows(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1], L = R.len, s = TALL; for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0, F: V3 = [-sd * 0.90, 0, -0.20], O: V3 = [-sd, 0, 0.3], k = (j: number) => Math.min(R.s[j], Q.s[j]); const thin = this.tier === 0 ? 1.8 : 1;
      if (k(0) > 0.5) { if (!door) { this.line(r, R.z - 3.6, Q.z + 2.6, 2.6 * thin, () => [sd * 15.4, 0], F, s * 1.06, 0, 0.0, O); this.groups(r, R.z - 2.0, Q.z + 1.8, sd, (z, x) => [sd * (WALK_X + 0.15) + x, WALK_Y, z], F, s * 1.34, 0, 0.12, O, 1.1, [1.6 * thin, 8.5 * thin]); this.groups(r, R.z - 4.4, Q.z + 3.4, sd, (z, x) => [sd * 26.1 + x, 13.42, z], F, s, 0, 0.35, O, 0.35, [1.2 * thin, 7.5 * thin], UP); } }
      if (k(1) > 0.5 && !door) this.line(r, R.z - 2, Q.z + 1, 2.9 * thin, z => [sd * 14.6, hSea(sd * 14.6, z) - 0.9], F, s * 1.06, 1, 0.0, O, UP);
      if (k(2) > 0.5) this.groups(r, R.z - 0.5, Q.z, sd, (z, dx) => { const x = bankAt(z) + sd * BANK + dx; return [x, hWood(x, z) - 0.08, z]; }, F, s * 1.10, 2, 0.0, O, 1.6, [1.0 * thin, 5.5 * thin]);
      if (k(3) > 0.5 && !door) this.groups(r, R.z - 2, Q.z + 1, sd, (z, dx) => { const x = sd * (14.5 + 1.8 * Math.sin(z * 0.06 + sd)) + dx; return [x, hSand(x, z) - 0.05, z]; }, F, s * 1.06, 3, 0.0, O, 1.2, [1.6 * thin, 7.0 * thin]);
      /* where the four songs are woven the floor changes under their feet, and still they stand there */ if (!door && Math.max(k(0), k(1), k(2), k(3)) <= 0.5) this.line(r, R.z - 2, Q.z + 1, 2.7 * thin, z => { const v = st(0, 1, (R.z - z) / L), w = [0, 1, 2, 3].map(j => mx(R.s[j], Q.s[j], v)), x = sd * 14.8; return [x, w[1] * (hSea(x, z) - 0.7) + w[2] * hWood(x, z) + w[3] * hSand(x, z) - 0.05]; }, F, s * 1.10, 0, 0.0, O); }
  }
  /** the wave: long files climb it from the foot towards the light, and along its lip they stand side by side as far as one can see */
  private wave(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1]; if (Math.min(R.s[1], Q.s[1]) < 0.5 || R.len < 24) return;
    for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0; const at = (s: number, wz: number): V3 => { const m = 1.05 + 0.05 * Math.sin(wz * 0.045 + sd * 0.9) + 0.035 * Math.sin(wz * 0.021 + 1.3 - sd * 2), c = cSea(s, sd > 0), e = crest(wz) * s * s * s, u = Math.sin(wz * 0.16 + s * 9) * 0.55 * s; return [sd * (c[0] * m + 0.9 * u) + e, c[1] * m * (1 + 0.05 * Math.sin(wz * 0.031 + sd * 1.4)) + 0.25 * u + 0.3 * e, wz - 9 * s * s]; }; const inn = (s: number, z: number): V3 => { const a = at(s, z), T = unit(sub(at(Math.min(s + 0.01, 1), z), a)), n = unit(cross([0, 0, sd], T)); return n[0] * -a[0] + n[1] * (13 - a[1]) < 0 ? [-n[0], -n[1], -n[2]] : n; };
      for (let z = R.z + 9 - 1.5 * r(); z > Q.z + 9; z -= 2.5 * (this.tier ? 1 : 1.8) * (0.85 + 0.3 * r())) { if (r() < 0.08) continue; const a = at(0.90, z), n = inn(0.90, z); this.stand(r, [a[0] + n[0] * 0.5, a[1] + n[1] * 0.5 - 3.0, a[2]], [-sd * 0.9, 0, 0.3], TALL * 1.05, 1, 0.8, n, true, UP); }
      if (this.tier) for (let f = 0; f < 2; f++) { let s = 0.16 + 0.05 * r(), z = R.z - R.len * (f + 0.4) / 2 + 9; for (let g = 0; s < 0.80 && g < 24; g++) { const a = at(s, z), b = at(s + 0.01, z), arc = Math.hypot(...sub(b, a)) / 0.01, n = inn(s, z), dz = 1.5; if (!(door && s < 0.55) && !(s < 0.55 && DOORS.some(q => q.side === sd && Math.abs(q.z - z) < 15)) && r() > 0.10) this.stand(r, [a[0] + n[0] * 0.55, a[1] + n[1] * 0.55, a[2]], [-sd * 0.9, 0, 0.3], TALL, 1, s, n, true, UP); s += 3.9 * (0.9 + 0.2 * r()) / arc; z -= dz; } } }
  }
  /** the trees: on the roots round the foot of every trunk a few stand close together; the trunk itself stays bare; and far up, where the branches begin, small lights */
  private trees(i: number, r: () => number) {
    const za = RIBS[i].z, zb = RIBS[i + 1].z; for (const L of this.limbs) { const d = L.d; if (d[2] > za || d[2] <= zb || d[3] < 0.40) continue; const len = Math.hypot(d[4] - d[0], d[5] - d[1], d[6] - d[2]), sd = Math.sign(d[0]) || 1;
      if (d[9] > 0.5) { if (d[3] < 0.8) continue; const n = 2 + Math.floor(r() * 2); let an = -sd * 1.35 - 0.5 * r(); for (let k = 0; k < n; k++) { const R = d[3] * 1.9 + 0.9 + 0.5 * r(), x = d[0] + Math.sin(an) * R, z = d[2] + Math.cos(an) * R, O: V3 = [Math.sin(an), 0, Math.cos(an)]; this.stand(r, [x, hWood(x, z) + 0.05, z], [-sd * 0.9, 0, -0.1], TALL * 1.06, 2, 0.05, O); an += sd * (0.95 + 0.35 * r()); } continue; }
      const at = (v: number): V3 => { const b = 4 * v * (1 - v); return [d[0] + (d[4] - d[0]) * v + d[10] * b, d[1] + (d[5] - d[1]) * v, d[2] + (d[6] - d[2]) * v + d[11] * b]; }; for (let v = 0.10; v < 0.97; v += 2.7 * (0.8 + 0.6 * r()) / len) { const a = at(v); if (a[1] < 33) continue; const T = unit(sub(at(Math.min(v + 0.01, 1)), a)), steep = Math.abs(T[1]), R = mx(d[3], d[7], Math.pow(v, 0.8)); this.stand(r, [a[0], a[1] + R / Math.sqrt(Math.max(1 - steep * steep, 0.2)) - 0.1, a[2]], [-sd * 0.9, 0, 0.3], TALL * 0.80, 2, clamp(a[1] / 72), [0, 1, 0]); } }
  }
  /** beside a door two of them on either side, and a few in the curve above it: what they hold lights the drawing */
  private door(i: number, r: () => number) {
    for (const p of DOORS) { if (p.z > RIBS[i].z || p.z <= RIBS[i + 1].z) continue; const mat = this.song(RIBS[i].s), c = Math.cos(-p.side * p.cant), q = Math.sin(-p.side * p.cant); const wo = (x: number, y: number, z: number): V3 => [p.side * p.x + (x * c + z * q) * p.k, p.y + y * p.k, p.z + (-x * q + z * c) * p.k]; const R0 = p.hw * 1.9, C0 = p.hw * 0.9, a1 = Math.acos(C0 / R0), F: V3 = [-p.side * 0.60, 0, 0.45]; 
      for (const s of [1, -1]) { /* beside it, and on its steps */ for (const [x, y, z] of p.sea ? [[p.hw + 6.4, 0, 7.6], [p.hw + 2.6 + 2.2 * (s > 0 ? 1 : 0), -STAIR, 12.0], [p.hw + 9.0, -STAIR * 2, 16.4]] : [[p.hw + 4.2, -0.6, 6.5], [p.hw + 8.0, -0.6, 9.5]]) this.stand(r, wo(s * x, y, z), F, TALL * (p.sea ? 1.30 : 1.16), mat, 0.0, [0, 0, 1], false, [SHE, MAN, OLD, MOTHER, REST]); for (let k = 0; k < 5; k++) { const a = a1 * (k + 0.55) / 5.4, rr = R0 + 3.6; this.stand(r, wo(-s * (C0 - rr * Math.cos(a)), p.sp + rr * Math.sin(a) - 2.0, 4.2), F, TALL * 0.86, mat, 0.35 + 0.08 * k, [0, 0, 1], true, UP); } } }
  }
  update(x: number, y: number, z: number, px: number, on: boolean) {
    this.choir.group.visible = on; if (!on) { this.z0 = 1e9; return; } if (Math.abs(z - this.z0) < 5 && px === this.px) return; this.z0 = z; this.px = px; let i = 0; while (i < RIBS.length - 1 && RIBS[i + 1].z > z + 14) i++; let j = i; while (j < RIBS.length && RIBS[j].z > z - REACH * 0.80) j++; this.choir.begin(); this.choir.offer(this.cast, this.at[Math.max(0, i - 1)], this.at[j], x, y, z, px, 235); this.choir.end();
  }
}
/** who stands where there is room, and who stands where there is none */
const ALL = [MAN, SHE, MOTHER, OLD, REST, KNEEL, CHILDUP, SHE, MAN, PAIR, CHILD, SHE, OLD, REST, MOTHER, SIT], UP = [MAN, SHE, MOTHER, OLD, REST, SHE, MAN, CHILDUP, OLD, REST, CHILD, SHE, KNEEL];
export const HIS_GLSL = /* glsl */ `
void pPaint(inout vec3 alb, vec4 fc){ alb*=1.0-0.84*fc.x; alb=mix(alb,alb*vec3(1.10,0.60,0.58),fc.y*0.8); alb=mix(alb,vec3(0.082,0.062,0.050),fc.z*0.9); alb=mix(alb,vec3(0.016,0.010,0.006),fc.w); }
/* what the flame gives to whoever holds it: hands, breast, chin, the lids from below; and a breath of all the others */
vec3 pFlame(vec3 n, vec3 alb, float ao, float skin){ float q2=dot(vD,vD); vec3 l=vD*inversesqrt(q2+1e-4); float nf=max((dot(n,l)+0.14)/1.14,0.0); vec3 F=vec3(1.0,0.53,0.195)*vFi.x*(1.0+1.3*vFi.y)*(1.0+0.22*uNave.w); return alb*F*(nf*mix(0.30,1.0,ao)*(9.0/(1.0+q2*7.5))+0.085*(0.45+0.55*n.y)*ao)+F*vec3(1.0,0.22,0.06)*skin*exp(-q2*70.0)*0.30; }
`;
const NAVE_LOOK = (E: Record<string, { value: any }>): Look => ({ name: 'eyePeople', uniforms: E, head: EYE_GLSL, mirror: true, look: /* glsl */ `rd=qr(vec4(-aR.xyz,aR.w),uHeart.xyz+vec3(0.0,16.0,0.0)-aO.xyz); { vec2 fi=eFire(aO.z,fract(aM.x)*1.0526,me); lit=fi.x; flare=fi.y; }`, place: /* glsl */ `gl_Position=uViewProjJ*vec4(eNarrow(p),1.0);`, shade: /* glsl */ `${HIS_GLSL}
void main(){ vec3 e=eEye(vW), v=normalize(e-vW), n=normalize(vN); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); vec3 ng=n; float dist=distance(e,vW), s=vB.w, k=floor(vB.x+0.001), cl=vK.x, hr=vK.y, au=vK.z, ao=vB.y, skin=(1.0-cl)*(1.0-hr)*(1.0-au), gr=textureLod(tNoise3,vL*1.9+vB.z*3.0,0.0).x;
  vec4 fc=pFace(n,ao,vH,vHx.xyz,vHy,skin,dist*uCamNF.z*2.0/uRes.y/(s*uFace.x*0.224),1.0);
  float a=fract(vB.z*29.0); vec3 sk=vec3(0.190,0.104,0.064)*(0.50+0.95*fract(vB.z*13.0)), cloth=(a<0.55?vec3(0.30,0.245,0.190):a<0.80?vec3(0.155,0.105,0.075):vec3(0.120,0.110,0.145))*(0.60+0.75*fract(vB.z*41.0)); vec3 alb=mix(sk,cloth,cl); alb=mix(alb,vec3(0.020,0.015,0.013),hr*0.9); pPaint(alb,fc); alb*=mix(0.62+0.76*gr,1.0,skin*0.7); alb=mix(alb,vec3(0.85,0.50,0.17),au); if(uFace.y>2.5) alb=mix((k<0.5?vec3(0.085,0.066,0.088):k<1.5?vec3(0.075,0.110,0.140):k<2.5?vec3(0.095,0.072,0.042):vec3(0.25,0.125,0.045))*(0.6+0.8*gr),vec3(0.62,0.36,0.12),au);
  /* dark: no more on them than the air of the chapter */
  vec3 d=uHeart.xyz-vW; float r2=dot(d,d); vec3 h=d*inversesqrt(r2+1e-3), sg=eSong(eBar(vW.z),floor((EZN-vW.z)/ERIB)); float I=uHeart.w*eFall(r2)*uNave.x*mix(1.0,0.45,eIn(vW.z))*eDeep(vW.z), sh=dist<110.0?eShadow(vW,0.10):0.55, nv=max(dot(ng,v),0.0);
  vec3 c=alb*(sg*1.5+uHeartC.rgb*0.35)*I*(0.05+0.20*max(dot(n,h)*0.5+0.5,0.0))*ao;
  /* and a hair of warm light along the side that is turned to the heart */ { float fn=fwidth(nv), e1=(1.0-smoothstep(0.7,2.2,nv/max(fn,0.012)))*(1.0-smoothstep(0.20,0.46,fn)), side=smoothstep(-0.10,0.55,dot(ng,h)+0.30*dot(-v,h)); c+=uHeartC.rgb*I*mix(0.25,1.0,sh)*side*(pow(1.0-nv,3.2)*0.34*(0.3+0.7*ao)+e1*0.30*smoothstep(120.0,40.0,dist)); }
  float amb=0.15; c+=pFlame(n,alb,ao,skin)*min(uNave.x,1.0); lucyOut(max(c,0.0),amb,n,alb,0.82,0.0); }` });
