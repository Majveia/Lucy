import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { loadBytes } from '../../core/bytes';
import { gbufferMaterial } from '../../core/scene-kit';
import { VISAGE_GLSL } from './visage';
import { APEX, CHAPEL, EYE_GLSL, EYE_LIT, REACH, SPRING, W, WALL } from './glsl';
import { PANES, RIBS, clamp, type W4 } from './time';

/**
 * The cathedral is made of people, and they look at him. Twelve poses, cut by tools/eye/people.mjs in four sizes each, stand on one another's shoulders up every rib and carry the windows.
 * Every body has two states, asleep (bowed over the work) and awake (one hand has let go and is held out); the shader walks from one to the other, turns shoulders and head after whoever the `look` of the set names,
 * and lays a carved face (visage.ts) over the head. A `Choir` is a set of such figures with a place each; it draws the near ones finely and the far ones as little more than a notch in the stone.
 */
/** the slabs are drawn this much smaller than they were cut */
export const DOOR = 0.53;
export type V3 = [number, number, number];
export const CARRY = 0, LINK = 1, MOTHER = 2, KNEEL = 3, LIFT = 4, CLIMB = 5, WALK = 6, REACHES = 7, EMBRACE = 8, ATLAS = 9, LEAN = 10, SIT = 11;
/** how high above his own feet the next one finds a hold; whose face he wears (0 a woman, 1 a man who has worked, 2 a young one); how the head hangs while he sleeps (turned, bowed, tilted) */
const HOLD = [1.42, 1.42, 1.42, 1.05, 2.62, 1.44, 1.42, 1.98, 1.42, 1.77, 1.36, 0.58], WHO = [1, 0, 0, 1, 1, 2, 0, 0, 1, 1, 2, 0], BOW: V3[] = [[0.30, 0.66, 0.10], [-0.25, 0.46, -0.10], [-0.45, 0.52, -0.08], [0.25, 0.80, -0.05], [0.05, -0.62, 0], [-0.10, -0.45, 0], [-0.15, 0.12, 0], [0.08, -0.62, 0], [0, 0.34, 0.07], [0.12, 0.72, 0.04], [-0.20, 0.55, 0.10], [0.30, 0.55, 0.08]];
/** neighbours stand this far apart, the next row this much higher (in units of a life-size body) */
export const PITCH = 0.62, STEP = 1.42;
const FLOATS = 12, LODS = 4;
interface Cut { P: THREE.BufferAttribute; Q: THREE.BufferAttribute; P2: THREE.BufferAttribute; Q2: THREE.BufferAttribute; I: THREE.BufferAttribute; tris: number }
export interface Kit { n: number; geo: Cut[][]; at: { neck: THREE.Vector3; head: THREE.Vector3; pel: THREE.Vector3; size: number }[]; face: THREE.Texture[] }
let kit: Promise<Kit> | null = null;
export const loadKit = (base: string) => (kit ??= loadBytes(base + 'eye/people.bin').then(b => {
  const h = new DataView(b), n = h.getUint32(4, true), nv = h.getUint32(8, true); let o = 16; const dir: number[][] = []; for (let i = 0; i < n * LODS; i++, o += 20) dir.push([0, 1, 2, 3, 4].map(k => h.getUint32(o + k * 4, true))); const at: Kit['at'] = []; for (let i = 0; i < n; i++, o += 44) { const f = (k: number) => h.getFloat32(o + k * 4, true), v = (k: number) => new THREE.Vector3(f(k), f(k + 1), f(k + 2)); at.push({ neck: v(0), head: v(3), size: f(6), pel: v(7) }); }
  const a = o, q = a + nv * 8, x = q + nv * 4, P = (v: number, c: number) => new THREE.BufferAttribute(new Int16Array(b, a + v * 8, c * 4), 4), Q = (v: number, c: number) => new THREE.BufferAttribute(new Int8Array(b, q + v * 4, c * 4), 4, true);
  const geo = at.map((_, p) => [0, 1, 2, 3].map(l => { const [v0, vc, i0, ic, v1] = dir[p * LODS + l], p0 = P(v0, vc), q0 = Q(v0, vc); return { P: p0, Q: q0, P2: v1 === v0 ? p0 : P(v1, vc), Q2: v1 === v0 ? q0 : Q(v1, vc), I: new THREE.BufferAttribute(new Uint16Array(b, x + i0 * 2, ic), 1), tris: ic / 3 }; })); return { n, geo, at, face: [] as THREE.Texture[] };
}));

/** the figures of one set. Fill it with `put`, then `seal`; `pick` chooses who is drawn and how finely */
export class Cast {
  d = new Float32Array(FLOATS * 256); pose = new Uint8Array(256); n = 0;
  put(pose: number, p: V3, up: V3, face: V3, s: number, mat: number, out: V3, seed: number, flag = 0) {
    if ((this.n + 1) * FLOATS > this.d.length) { const d = new Float32Array(this.d.length * 2); d.set(this.d); this.d = d; const q = new Uint8Array(this.pose.length * 2); q.set(this.pose); this.pose = q; }
    const [X, Z] = basis(up, face); this.d.set([p[0], p[1], p[2], s, QU.x, QU.y, QU.z, QU.w, mat, seed, Math.atan2(out[0] * X[0] + out[1] * X[1] + out[2] * X[2], out[0] * Z[0] + out[1] * Z[1] + out[2] * Z[2]), flag], this.n * FLOATS); this.pose[this.n++] = pose;
  }
}
const M = new THREE.Matrix4(), QU = new THREE.Quaternion(), QY = new THREE.Quaternion();
/** the turn that stands a body up along `up`, looking towards `face`; returns its left and its front */
function basis(up: V3, face: V3): [number[], number[]] { let l = Math.hypot(up[0], up[1], up[2]) || 1; const y0 = up[0] / l, y1 = up[1] / l, y2 = up[2] / l, f = face[0] * y0 + face[1] * y1 + face[2] * y2; let z0 = face[0] - y0 * f, z1 = face[1] - y1 * f, z2 = face[2] - y2 * f; l = Math.hypot(z0, z1, z2); if (l < 1e-4) { z0 = 1; z1 = 0; z2 = 0; } else { z0 /= l; z1 /= l; z2 /= l; } const x0 = y1 * z2 - y2 * z1, x1 = y2 * z0 - y0 * z2, x2 = y0 * z1 - y1 * z0; M.set(x0, y0, z0, 0, x1, y1, z1, 0, x2, y2, z2, 0, 0, 0, 0, 1); QU.setFromRotationMatrix(M); return [[x0, x1, x2], [z0, z1, z2]]; }
/** pixels tall at which the next finer cut is taken */
const CUT = [190, 66, 22];
/** triangles one set may spend; whoever stands further back is cut more coarsely */
const SPEND = 1.25e6;
export interface Look { name: string; uniforms: Record<string, { value: any }>; head: string; place: string; shade: string; vary?: string; /** sets rd (from the neck to what they look at, in their own frame), aw (0 asleep, 1 awake) and reach (how many of them hold out a hand) */ look?: string }
export class Choir {
  readonly group = new THREE.Group(); private b: { g: THREE.InstancedBufferGeometry; m: THREE.Mesh; at: THREE.InstancedBufferAttribute[]; n: number; max: number }[] = []; tris = 0; count = 0;
  constructor(ctx: Ctx, kit: Kit, look: Look, max: [number, number, number, number], poses?: Set<number>) {
    for (let p = 0; p < kit.n; p++) { if (poses && !poses.has(p)) { for (let l = 0; l < LODS; l++) this.b.push(null!); continue; } const mat = gbufferMaterial(ctx.U, { name: look.name, uniforms: { ...look.uniforms, uNeck: { value: kit.at[p].neck }, uHeadC: { value: kit.at[p].head }, uPel: { value: kit.at[p].pel }, uFace: { value: new THREE.Vector3(kit.at[p].size, WHO[p], 0) }, uBow: { value: new THREE.Vector3(...BOW[p]) }, tF0: { value: kit.face[0] }, tF1: { value: kit.face[1] } }, vertex: BODY_V(look), fragment: `${look.head}\n${VARY}${look.vary ?? ''}\n${VISAGE_GLSL}${look.shade}` });
      for (let l = 0; l < LODS; l++) { const G = kit.geo[p][l], g = new THREE.InstancedBufferGeometry(); g.setAttribute('aP', G.P); g.setAttribute('aQ', G.Q); g.setAttribute('aP2', G.P2); g.setAttribute('aQ2', G.Q2); g.setIndex(G.I); const at = ['aO', 'aR', 'aM'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max[l] * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = look.name; m.visible = false; /* the near ones first, the walls after all of them: what they hide is never shaded */ m.renderOrder = l - LODS; this.group.add(m); this.b.push({ g, m, at, n: 0, max: max[l] }); } }
  }
  /** a set that never changes: everybody drawn as finely as `lod` says on a large screen, one cut coarser on a small one */
  fix(c: Cast, lod: number[]) { this.set = [c, lod]; this.f = -1; this.fit(0); }
  private set: [Cast, number[]] | null = null; private f = -1;
  /** h: height of the picture in pixels */
  fit(h: number) { const f = h > 1300 ? 0 : 1; if (!this.set || f === this.f) return; this.f = f; const [c, lods] = this.set, lod = (i: number) => lods[i] + f; this.begin(); this.slot = new Array(c.n).fill(null); for (let i = 0; i < c.n; i++) { let l = Math.min(3, lod(i)), b = this.b[c.pose[i] * LODS + l]; while (b && b.n >= b.max && l < 3) b = this.b[c.pose[i] * LODS + ++l]; if (!b || b.n >= b.max) continue; const k = b.n++ * 4; this.slot[i] = { o: b.at[0].array as Float32Array, r: b.at[1].array as Float32Array, m: b.at[2].array as Float32Array, k }; for (let j = 0; j < 3; j++) for (let q = 0; q < 4; q++) (b.at[j].array as Float32Array)[k + q] = c.d[i * FLOATS + j * 4 + q]; } this.end(); }
  private slot: ({ o: Float32Array; r: Float32Array; m: Float32Array; k: number } | null)[] = [];
  /** put figure i of a fixed set somewhere else: feet, up, the way it looks, size (0: gone). Call `flush` when all have moved */
  move(i: number, p: V3, up: V3, face: V3, s: number, yaw = 0, light = 1) { const q = this.slot[i]; if (!q) return; const k = q.k; q.o[k] = p[0]; q.o[k + 1] = p[1]; q.o[k + 2] = p[2]; q.o[k + 3] = s; q.m[k + 3] = light; if (s <= 0) return; basis(up, face); if (yaw) QU.multiply(QY.set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2))); q.r[k] = QU.x; q.r[k + 1] = QU.y; q.r[k + 2] = QU.z; q.r[k + 3] = QU.w; }
  flush() { for (const b of this.b) if (b && b.n) for (const a of b.at) a.needsUpdate = true; }
  begin() { for (const b of this.b) if (b) b.n = 0; this.tris = this.count = 0; }
  /** offer figures i0..i1 of a cast, seen from (x, y, z); px = pixels per metre at one metre; behind = how far behind the camera still counts */
  offer(c: Cast, i0: number, i1: number, x: number, y: number, z: number, px: number, far = 1e9, thin = 1) {
    const d = c.d; for (let i = i0; i < i1; i++) { const o = i * FLOATS, s = d[o + 3], dz = z - d[o + 2]; if (dz < -s * 1.2 || dz > far) continue; const dx = d[o] - x, dy = d[o + 1] + s * 0.8 - y; if (Math.abs(dx) > 2.4 * dz + s * 3 + 6 || Math.abs(dy) > 1.6 * dz + s * 3 + 6) continue; const h = 1.75 * s * px / Math.sqrt(dx * dx + dy * dy + dz * dz + 0.01); if (h < 2.2 * thin) continue; let l = h > CUT[0] ? 0 : h > CUT[1] ? 1 : h > CUT[2] ? 2 : 3; if (this.tris > SPEND) l = Math.min(3, l + 1); let b = this.b[c.pose[i] * LODS + l]; while (b && b.n >= b.max && l < 3) b = this.b[c.pose[i] * LODS + ++l]; if (!b || b.n >= b.max) continue; const k = b.n++ * 4; this.tris += b.g.index!.count / 3; for (let j = 0; j < 3; j++) { const a = b.at[j].array as Float32Array; a[k] = d[o + j * 4]; a[k + 1] = d[o + j * 4 + 1]; a[k + 2] = d[o + j * 4 + 2]; a[k + 3] = d[o + j * 4 + 3]; } }
  }
  end() { for (const b of this.b) { if (!b) continue; b.g.instanceCount = b.n; b.m.visible = b.n > 0; if (b.n) { for (const a of b.at) { a.clearUpdateRanges(); a.addUpdateRange(0, b.n * 4); a.needsUpdate = true; } this.count += b.n; } } }
}
const VARY = 'varying vec3 vW,vN,vL,vK; varying vec4 vB,vH; varying float vRe; flat varying vec4 vHx; flat varying vec3 vHy; ';
/** aO: where the feet stand, size. aR: how it is turned. aM: x which stone, y a number of its own, z where the stone behind it is not (angle in its own frame), w free */
const BODY_V = (k: Look) => /* glsl */ `${k.head}
attribute vec4 aP,aQ,aP2,aQ2,aO,aR,aM; uniform vec3 uNeck,uHeadC,uPel,uFace,uBow; ${VARY}${k.vary ?? ''}
vec3 qr(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ float mt=floor(aP.w/8192.0), r0=aP.w-mt*8192.0, hd=floor(r0/128.0), tw=(r0-hd*128.0)/127.0; hd/=63.0; float s=aO.w, me=fract(aM.y*7.31);
  /* what do they look at, and have they seen it */ vec3 rd=vec3(0.0,0.0,4.0); float aw=0.0, reach=0.0; ${k.look ?? ''}
  /* one hand lets go */ float hand=smoothstep(0.15,0.90,aw)*step(me,reach); vec3 l0=aP.xyz/11000.0, l=mix(l0,aP2.xyz/11000.0,hand), n=mix(aQ.xyz,aQ2.xyz,hand);
  /* first the shoulders, then the head; whoever has him behind the back turns as far as a neck allows */ float yt=atan(rd.x,rd.z), pt=atan(rd.y,length(rd.xz)+1e-3), ty=clamp(yt,-1.9,1.9)*0.36*aw; vec3 an=vec3(mix(uBow.x*(me>0.5?1.0:-0.6),clamp(yt-ty,-1.20,1.20),aw),mix(-uBow.y*(0.75+0.5*fract(aM.y*3.7)),clamp(pt,-0.90,0.85),aw),mix(uBow.z,0.30*(fract(aM.y*11.3)-0.5),aw)), c=cos(an), z=sin(an);
  mat3 H=mat3(c.x*c.z-z.x*z.y*z.z,c.y*z.z,-z.x*c.z-c.x*z.y*z.z, -c.x*z.z-z.x*z.y*c.z,c.y*c.z,z.x*z.z-c.x*z.y*c.z, z.x*c.y,z.y,c.x*c.y); vec3 q=l-uNeck; l=uNeck+mix(q,H*q,hd); n=mix(n,H*n,hd);
  float tc=cos(ty), ts=sin(ty); mat3 S=mat3(tc,0.0,-ts,0.0,1.0,0.0,ts,0.0,tc); vec3 o=vec3(uPel.x,0.0,uPel.z); q=l-o; l=o+mix(q,S*q,tw); n=normalize(mix(n,S*n,tw));
  /* they breathe, and lift a little with the beat */ float br=sin(uTime*0.8+aM.y*40.0); l.x+=0.010*br*l.y*l.y*0.35; l.y*=1.0+0.004*br;
  vL=l0; vRe=hand*smoothstep(0.10,0.42,length(aP2.xyz-aP.xyz)/11000.0); vH=vec4((l0-uHeadC)/(0.224*uFace.x)+vec3(0.0,0.5,0.0),hd); vHx=vec4(qr(aR,S*H[0]),aw); vHy=qr(aR,S*H[1]); vK=vec3(mt>0.5&&mt<1.5?1.0:0.0,mt>1.5&&mt<2.5?1.0:0.0,mt>2.5?1.0:0.0); float dep=dot(l.xz,vec2(sin(aM.z),cos(aM.z))); vB=vec4(aM.x,aQ.w*mix(0.30,1.0,smoothstep(-0.17,0.10,dep)),aM.y,s);
  vec3 w=qr(aR,l)*s, m=qr(aR,n), p=aO.xyz+w; vN=m; vW=p; ${k.place} }`;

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
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** the doors, as panes.ts hangs them: x from the axis, size, half width and springing before scaling */
const DOORS = PANES.map(p => ({ z: p.z, side: p.side, x: 26.6, k: DOOR, hw: 11.6, sp: 32, cant: 0.2 }));
/** how much of the old rib is left as a core behind them */
export const CORE = 0.66;

export class Nave {
  readonly choir: Choir; private cast = new Cast(); private at: number[] = [0]; private z0 = 1e9; private px = 0;
  constructor(ctx: Ctx, E: Record<string, { value: any }>, kit: Kit, private tier: number, private limbs: { z: number; d: number[] }[]) {
    let sd = 991; const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647); const C = this.cast;
    for (let i = 0; i < RIBS.length; i++) { this.rib(i, r); this.bay(i, r); if (RIBS[i + 1]) { this.wave(i, r); this.trees(i, r); this.door(i, r); } this.at.push(C.n); }
    this.choir = new Choir(ctx, kit, NAVE_LOOK(E), tier === 0 ? [8, 40, 200, 500] : [48, 220, 900, 1500]);
  }
  private song(w: W4) { let k = 0; for (let j = 1; j < 4; j++) if (w[j] > w[k]) k = j; return k; }
  /** one file of people, one on the shoulders of the other: large beside small, no two alike in a row, and after four to six of them nobody, so that the stone can be seen. seat: where the feet are at q, where the stone is not, how large people are there */
  private file(r: () => number, at: (q: number) => V3, seat: (q: number, a: V3, T: V3) => { p: V3; O: V3; s: number } | null, mat: number, q0: number, q1: number, flag = 0, lean = 0) {
    const C = this.cast, pool = [CARRY, CARRY, ATLAS, ATLAS, LINK, LINK, LINK, MOTHER, MOTHER, CLIMB, LEAN, LEAN, SIT, REACHES]; let q = q0 + 0.03 * r(), run = 3 + Math.floor(r() * 3), last = -1, guard = 0, fresh = false;
    while (q < q1 && guard++ < 40) { const a = at(q), b = at(Math.min(q + 0.004, 1)), d = sub(b, a), arc = Math.hypot(...d) / (Math.min(q + 0.004, 1) - q || 1e-3), T = unit(d), e = seat(q, a, T); if (!e || e.s < 0.5) { q += 0.02; continue; } const s = e.s * (0.80 + 0.45 * r()); let pose = last; if (fresh) pose = CLIMB; else if (run <= 0) pose = [REACHES, LEAN, LIFT, REACHES][Math.floor(r() * 4)]; else while (pose === last) pose = pool[Math.floor(r() * pool.length)]; const hold = HOLD[pose] * s / arc; if (q + hold * 1.1 > q1 && q1 > 0.9) pose = REACHES;
      const inn = unit([-a[0], 13 - a[1], 0]), O = e.O; let F: V3 = [O[0] * 0.5 + inn[0] * 0.38, O[1] * 0.5 + inn[1] * 0.38, O[2] * 0.5 + 0.55]; const tw = (r() - 0.5) * 0.72, X = cross(T, F); F = [F[0] + X[0] * tw, F[1] + X[1] * tw, F[2] + X[2] * tw]; const U = unit([T[0] + O[0] * 0.05 + lean * 0, T[1] + O[1] * 0.05, T[2] + O[2] * 0.05 - lean]), k = pose === SIT ? -0.39 * s : 0;
      C.put(pose, [e.p[0] + T[0] * k + O[0] * 0.10 * s, e.p[1] + T[1] * k + O[1] * 0.10 * s, e.p[2] + T[2] * k + O[2] * 0.10 * s], U, F, s, mat, O, r(), flag); fresh = false; q += hold; last = pose; if (run-- <= 0 || pose === LEAN) { if (run < 0) { q += (0.5 + 0.8 * r()) * s * 1.42 / arc; run = 3 + Math.floor(r() * 3); } else q += 0.10 * s / arc; fresh = true; } }
  }
  /** files of people up the great arch, and one up each of the ribs beside it; between them the stone stays bare */
  private rib(i: number, r: () => number) {
    const R = RIBS[i], P = RIBS[Math.max(0, i - 1)], C = this.cast, w = R.w, mat = this.song(w);
    for (const sd of [1, -1]) { const kx = 1 + CHAPEL * (sd > 0 ? R.kr : R.kl); for (const kk of [0, 0.5, -0.5]) { const reach = kk === 0 ? 0 : kk * (kk > 0 ? R.len : P.len); if (kk !== 0 && this.tier === 0) continue; const at = (q: number): V3 => { const p = ribPath(q, w, sd, R.seed, reach, kx, R.z); return [p[0], p[1], p[2] + R.z]; };
      /* fi: where on the rib, as an angle from him who comes towards the axis */ for (const fi of kk === 0 ? [-0.95, 0.32, 1.52] : [0.55]) this.file(r, at, (q, a, T) => { const Z = unit([-T[0] * T[2], -T[1] * T[2], 1 - T[2] * T[2]]); let N = cross(T, Z); N = [-N[0] * sd, -N[1] * sd, -N[2] * sd]; const th = ribThick(kk === 0 ? q : mx(0.52, 0.98, q), w, R.major); if (kk !== 0) { const f = (w[0] * 0.36 + (1 - w[0]) * 0.25) * mx(1.35, 0.8, q); th[0] *= f; th[1] *= f; }
          const cu = Math.sin(fi) * th[0], su = Math.cos(fi) * th[1], O = unit([N[0] * cu + Z[0] * su, N[1] * cu + Z[1] * su, N[2] * cu + Z[2] * su]), rad = (th[0] + th[1]) * 0.5 * CORE; return { p: [a[0] + (N[0] * cu + Z[0] * su) * CORE, a[1] + (N[1] * cu + Z[1] * su) * CORE, a[2] + (N[2] * cu + Z[2] * su) * CORE], O, s: rad * (kk === 0 ? 2.55 : 3.7) }; }, mat, kk === 0 ? 0.0 : 0.05, 0.985);
      if (kk === 0) { /* on the floor the old ones kneel and carry the first row */ const a = at(0.004), th = ribThick(0.004, w, R.major), s = (th[0] + th[1]) * 0.5 * CORE * 2.9; for (const fi of [-0.35, 0.95, 2.0]) { const O = unit([-Math.sin(fi) * sd, 0, Math.cos(fi)]); C.put([KNEEL, MOTHER, SIT, LINK, KNEEL, LEAN, SIT, MOTHER][Math.floor(r() * 8)], [a[0] + O[0] * th[0] * 1.2, a[1] - 0.1, a[2] + O[2] * th[1] * 1.2], [0, 1, 0], [O[0] * 0.5 - sd * 0.3, 0, 0.5 + 0.4 * O[2]], s * (0.85 + 0.35 * r()), mat, O, r()); } } } }
  }
  /** what stands between the ribs: the great ones in front of the windows. The glass behind them stays empty */
  private bay(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1], C = this.cast; if (!Q) return; const L = R.len; for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0; const v = Math.min(R.s[0], Q.s[0]); if (v < 0.6 || L < 30) continue;
      if (!door) { const n = 3; for (let k = 0; k < n; k++) { const s = 7.0 + 2.9 * r(); C.put([MOTHER, ATLAS, LINK, CARRY, SIT, KNEEL, LINK][(k * 2 + i * 3 + (sd > 0 ? 1 : 0)) % 7], [sd * (20.4 + 0.9 * r()), 0, R.z - L * (k + 0.36 + 0.28 * r()) / n], [0, 1, 0], [-sd * (0.55 + 0.3 * r()), 0, 0.62], s, 0, [-sd * 0.8, 0, 0.6], r()); } } }
  }
  /** the wave: they stand in the water in long files, climb with it towards the light and pass one another up to the crest */
  private wave(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1], C = this.cast; if (Math.min(R.s[1], Q.s[1]) < 0.5 || R.len < 30 || this.tier === 0) return;
    for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0; const at = (s: number, wz: number): V3 => { const m = 1.05 + 0.05 * Math.sin(wz * 0.045 + sd * 0.9) + 0.035 * Math.sin(wz * 0.021 + 1.3 - sd * 2), c = cSea(s, sd > 0), e = crest(wz) * s * s * s, u = Math.sin(wz * 0.16 + s * 9) * 0.55 * s; return [sd * (c[0] * m + 0.9 * u) + e, c[1] * m * (1 + 0.05 * Math.sin(wz * 0.031 + sd * 1.4)) + 0.25 * u + 0.3 * e, wz - 9 * s * s]; };
      const files = 4; for (let f = 0; f < files; f++) { let s = 0.06 + 0.06 * r(), z = R.z - R.len * (f + 0.5) / files + 12 + 5 * r(), row = 0, run = 2 + Math.floor(r() * 3), last = -1; while (s < 0.97 && row++ < 18) { const S = mx(7.2, 3.4, st(0.1, 1, s)) * (0.78 + 0.45 * r()), a = at(s, z), b = at(Math.min(s + 0.01, 1), z), T = unit(sub(b, a)), arc = Math.hypot(...sub(b, a)) / 0.01; const gap = run-- <= 0, ds = STEP * S * (gap ? 1.7 : 0.86) / arc, dz = STEP * S * 0.55; if (gap) run = 2 + Math.floor(r() * 4); const U = unit([T[0] * 0.8, T[1] * 0.8, T[2] * 0.8 - 0.50]); const inn = unit(cross([0, 0, sd], T)); const In: V3 = inn[0] * -a[0] + inn[1] * (13 - a[1]) < 0 ? [-inn[0], -inn[1], -inn[2]] : inn;
          const veil = Math.sin(z * 0.071 + sd * 2 + s * 3) + 0.8 * Math.sin(z * 0.033 + s * 7 + 1.7 * sd) + 0.5 * r(); if (veil > -0.55 && !(door && s < 0.62) && !(s < 0.60 && DOORS.some(q => q.side === sd && Math.abs(q.z - z) < 17))) { let pose = last; while (pose === last) pose = gap || s > 0.88 ? [REACHES, LIFT, LEAN][Math.floor(r() * 3)] : [REACHES, CLIMB, CARRY, LINK, MOTHER, LEAN, ATLAS][Math.floor(r() * 7)]; last = pose; const tw = (r() - 0.5) * 0.7; C.put(pose, [a[0] + In[0] * 0.05 * S, a[1] + In[1] * 0.05 * S, a[2]], U, [In[0] * 0.62 + tw * In[1], In[1] * 0.62 - tw * In[0], 0.60], S, 1, In, r(), 1); }
          s += ds; z -= dz; } } }
  }
  /** the trees: whoever could not find a rib climbs here */
  private trees(i: number, r: () => number) {
    const za = RIBS[i].z, zb = RIBS[i + 1].z; for (const L of this.limbs) { const d = L.d; if (d[2] > za || d[2] <= zb) continue; const r0 = d[3], r1 = d[7]; if (r0 < 0.75) continue; const at = (v: number): V3 => { const b = 4 * v * (1 - v); return [d[0] + (d[4] - d[0]) * v + d[10] * b, d[1] + (d[5] - d[1]) * v, d[2] + (d[6] - d[2]) * v + d[11] * b]; };
      for (const k of r0 > 1.3 ? [0, 1] : [0]) this.file(r, at, (v, a, T) => { const X = unit(cross(T, [0.13, 0, 1])), Y = cross(X, T), toAxis = Math.atan2(-a[0] * Y[0] + Y[2] * 9, -a[0] * X[0] + X[2] * 9), u = toAxis + (k ? 1.0 : -0.55); const O: V3 = [X[0] * Math.cos(u) + Y[0] * Math.sin(u), X[1] * Math.cos(u) + Y[1] * Math.sin(u), X[2] * Math.cos(u) + Y[2] * Math.sin(u)], R = mx(r0, r1, Math.pow(v, 0.8)); return { p: [a[0] + O[0] * R * 0.84, a[1] + O[1] * R * 0.84, a[2] + O[2] * R * 0.84], O, s: clamp(R * 2.5, 1.9, 5.5) }; }, 2, d[9] ? 0.05 : 0.02, 0.96); }
  }
  /** round a door: two carry the arch, the others lean out of it one behind the other */
  private door(i: number, r: () => number) {
    const C = this.cast; for (const p of DOORS) { if (p.z > RIBS[i].z || p.z <= RIBS[i + 1].z) continue; const mat = this.song(RIBS[i].s), c = Math.cos(-p.side * p.cant), q = Math.sin(-p.side * p.cant); const wo = (x: number, y: number, z: number): V3 => [p.side * p.x + (x * c + z * q) * p.k, y * p.k, p.z + (-x * q + z * c) * p.k], di = (x: number, y: number, z: number): V3 => [x * c + z * q, y, -x * q + z * c];
      const R0 = p.hw * 1.9, C0 = p.hw * 0.9, a1 = Math.acos(C0 / R0); for (const s of [1, -1]) { C.put(s * p.side > 0 ? ATLAS : MOTHER, wo(s * (p.hw + 5.2), -1.5, 5.6), [0, 1, 0], di(-s * 0.18, 0, 1), 21.5 * p.k, mat, di(0, 0, 1), r()); let y = 31.5; void y; const m = 6; for (let k = 0; k < m; k++) { const a = a1 * (k + 0.35) / m, rr = R0 + 4.6, x = -(C0 - rr * Math.cos(a)) , yy = p.sp + rr * Math.sin(a); C.put([CLIMB, CARRY, LEAN, MOTHER, ATLAS, REACHES][(k + (s > 0 ? 2 : 0)) % 6], wo(s * x, yy, 5.0), [di(-s * Math.sin(a), 0, 0)[0], Math.cos(a), di(-s * Math.sin(a), 0, 0)[2]], di(-s * 0.35, 0, 1), 4.1 * p.k * (1.1 + 0.35 * r()), mat, di(0, 0, 1), r()); } } }
  }
  update(x: number, y: number, z: number, px: number, on: boolean) {
    this.choir.group.visible = on; if (!on) { this.z0 = 1e9; return; } if (Math.abs(z - this.z0) < 5 && px === this.px) return; this.z0 = z; this.px = px; let i = 0; while (i < RIBS.length - 1 && RIBS[i + 1].z > z + 14) i++; let j = i; while (j < RIBS.length && RIBS[j].z > z - REACH) j++; this.choir.begin(); this.choir.offer(this.cast, this.at[Math.max(0, i - 1)], this.at[j], x, y, z, px, REACH); this.choir.end();
  }
}
/** his light on them: faces and hands first, cloth after; and a hair of the far light along the edge of whoever is near. fc: what `pFace` gave */
export const HIS_GLSL = /* glsl */ `
vec3 pHis(vec3 n, vec3 v, vec3 alb, float ao, float skin, vec4 fc, float aw){ vec3 l, c=eHim(vW,l)*aw; float nl=dot(n,l); vec3 wr=mix(vec3(0.02),vec3(0.16,0.075,0.04),skin), k=max((vec3(nl)+wr)/(1.0+wr),0.0); k*=mix(k,vec3(1.0),0.30); float h=max(dot(n,normalize(l+v)),0.0);
  /* like a candle among many: it reaches the faces and the hands that are held out; what hangs below stays in the shade of the others */ float up=smoothstep(-3.4,0.1,vH.y); float m=max(mix(up*up*up*0.42,2.15,vH.w*vH.w),vRe*0.60)*mix(0.34,1.0,skin); float o=mix(0.12,1.0,ao*ao); return c*m*(alb*k*o*1.75+skin*o*(0.050*pow(h,9.0)+0.16*pow(h,46.0))*(1.0+2.0*fc.y)*max(nl+0.2,0.0)+fc.w*0.085*pow(h,200.0)); }
void pPaint(inout vec3 alb, vec4 fc){ alb*=1.0-0.84*fc.x; alb=mix(alb,alb*vec3(1.10,0.60,0.58),fc.y*0.8); alb=mix(alb,vec3(0.082,0.062,0.050),fc.z*0.9); alb=mix(alb,vec3(0.016,0.010,0.006),fc.w); }
`;
const NAVE_LOOK = (E: Record<string, { value: any }>): Look => ({ name: 'eyePeople', uniforms: E, head: EYE_GLSL, vary: 'varying float vB2;', look: /* glsl */ `aw=eAwake(aO.xyz,30.0*(fract(aM.y*17.3)-0.5)); reach=0.58; rd=qr(vec4(-aR.xyz,aR.w),uPlayer+vec3(0.0,1.5,0.0)-aO.xyz-qr(aR,uNeck)*s);`, place: /* glsl */ `float g=smoothstep(EREACH,EREACH*0.62,uCam.z-aO.z); p=mix(aO.xyz,p,g); vW=p; vB2=aM.w; gl_Position=uViewProjJ*vec4(eNarrow(p),1.0);`, shade: /* glsl */ `${EYE_LIT}${HIS_GLSL}
void main(){ vec3 v=normalize(eEye(vW)-vW), n=normalize(vN); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); vec3 ng=n; eHimK=0.0; float dist=distance(eEye(vW),vW), s=vB.w, aw=vHx.w; float k=vB.x, cl=vK.x, hr=vK.y, au=vK.z, ao=vB.y, skin=(1.0-cl)*(1.0-hr)*(1.0-au); vec4 tx=textureLod(tNoise3,vW*0.11+vB.z,0.0); float gr=textureLod(tNoise3,vL*1.9+vB.z*3.0,0.0).x;
  vec4 fc=pFace(n,ao,vH,vHx.xyz,vHy,skin,dist*uCamNF.z*2.0/uRes.y/(s*uFace.x*0.224),aw);
  vec3 sk, cloth; float rs, rc; if(k<0.5){ sk=vec3(0.190,0.100,0.060); cloth=vec3(0.24,0.195,0.215); rs=0.38; rc=0.60; } else if(k<1.5){ sk=vec3(0.165,0.098,0.066); cloth=vec3(0.15,0.25,0.31); rs=0.26; rc=0.38; } else if(k<2.5){ sk=vec3(0.180,0.098,0.055); cloth=vec3(0.135,0.145,0.070); rs=0.50; rc=0.82; } else { sk=vec3(0.200,0.100,0.050); cloth=vec3(0.32,0.185,0.080); rs=0.52; rc=0.80; }
  sk*=0.62+0.80*fract(vB.z*13.0); cloth*=0.55+0.85*fract(vB.z*29.0); vec3 alb=mix(sk,cloth,cl); alb=mix(alb,vec3(0.018,0.014,0.016),hr*0.88); pPaint(alb,fc); float rough=mix(rs,rc,cl)+0.10*(gr-0.5); rough=mix(rough,0.6,hr); alb*=mix(0.62+0.76*gr,1.0,skin*0.7); /* wear: gold rubbed off, dust in the folds */ float g2=au*smoothstep(0.18,0.42,tx.y+0.3); alb=mix(alb,vec3(1.0,0.60,0.21),g2); rough=mix(rough,0.26,g2); float metal=step(0.5,g2);
  /* whoever has not seen him yet stands in the dark; the very great ones at the doors are shapes, not portraits */ float big=smoothstep(9.5,11.5,s), dim=mix(0.30,0.80,aw)*mix(1.0,0.42,big)*mix(1.0,0.60,cl)*(1.0-0.55*vRe); float amb=0.5, ind; vec3 c; if(dist<150.0) c=eShade(vW,n,v,alb,clamp(rough,0.12,1.0),metal,ao,amb)*(k<0.5?0.62:0.85)*dim; else { eSh0=eShadow(vW,0.10); vec3 d=uHeart.xyz-vW; float r2=dot(d,d); vec3 h=d*inversesqrt(r2+1e-3); float I=uHeart.w*eFall(r2)*uNave.x*mix(1.0,0.45,eIn(vW.z))*eDeep(vW.z); c=alb*I*ao*(mix(eSong(eBar(vW.z),floor((EZN-vW.z)/ERIB))*1.2,uHeartC.rgb,0.35)*(0.30+0.35*eSh0)+uHeartC.rgb*max(dot(n,h),0.0)*eSh0*1.9)*(k<0.5?0.62:0.85)*0.7; } float la=l_luma(c)*amb; c+=eWide(vW,n,v,alb*(1.0-metal*0.6),ao,(k<0.5?vec3(1.45,0.80,1.55):k>1.5&&k<2.5?vec3(1.55,1.05,1.7):vec3(1.0))*vec3(dim,dim,mix(1.0,0.60,cl)*(1.0-0.5*vRe)),ind); la+=ind*dim;
  if(vB2>0.5){ /* those in the wave are water: ink where a body is thick, aquamarine where it thins, foam on the hands that reach out of it */ float nv=max(dot(ng,v),0.0), th=mix(0.8,15.0,pow(nv,1.3))*(0.65+0.7*gr)*mix(0.62,1.0,1.0-cl); vec3 deep=exp(-vec3(0.50,0.128,0.040)*th)*exp(-0.075*th); float foam=smoothstep(1.62,2.05,vL.y+0.25*(gr-0.5))*0.8+hr*0.25; c=c*0.42+deep*vec3(0.80,1.0,1.06)*0.95*uNave.x*eThrough(vW)*(0.35+0.65*eShadow(vW,0.0))*1.35*(0.35+0.65*ao)*eDeep(vW.z); c+=vec3(0.16,0.62,0.86)*pow(1.0-nv,2.2)*(0.35+0.65*ao)*0.62*uNave.x*eThrough(vW)*eDeep(vW.z); c+=vec3(0.50,0.76,0.88)*foam*0.30*uNave.x*eThrough(vW)*eDeep(vW.z); }
  c+=pHis(n,v,alb,ao,skin,fc,aw)*uNave.x*mix(1.0,mix(0.16,0.60,vH.w),big);
  /* the far light as a thread along the edge: heads and arms come off the dark */ { vec3 d=uHeart.xyz-vW; float r2=dot(d,d); vec3 h=d*inversesqrt(r2+1e-3); float nv=max(dot(ng,v),0.0), fn=fwidth(nv), e=(1.0-smoothstep(0.6,2.1,nv/max(fn,0.012)))*(1.0-smoothstep(0.16,0.42,fn)); /* not on fingers: they would be nothing but edge */ c+=uHeartC.rgb*uHeart.w*eFall(r2)*uNave.x*e*smoothstep(-0.55,0.25,dot(-v,h)+0.6*dot(ng,h))*smoothstep(110.0,40.0,dist)*(0.065+0.22*big)*mix(1.0,0.45,eIn(vW.z)); }
  /* the sleepers further on: no more than a shape before the far light */ c*=mix(mix(1.0,0.50,smoothstep(45.0,90.0,dist)*smoothstep(260.0,190.0,dist)),1.0,aw); amb=clamp(la/max(l_luma(c),1e-4),0.0,1.0); lucyOut(c,amb,n,alb,rough,metal); }` });
