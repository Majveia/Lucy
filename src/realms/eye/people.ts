import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { loadBytes } from '../../core/bytes';
import { gbufferMaterial } from '../../core/scene-kit';
import { APEX, CHAPEL, EYE_GLSL, EYE_LIT, REACH, SPRING, W, WALL } from './glsl';
import { PANES, RIBS, type W4 } from './time';

/**
 * The cathedral is made of people. Nine poses, cut by tools/eye/people.mjs in four sizes each, stand on one another's shoulders along every rib, carry the windows and link hands across the vault.
 * They all look towards the light; whoever is near turns the head after her. A `Choir` is a set of such figures with a place each; it draws the near ones finely and the far ones as little more than a notch in the stone.
 */
/** the slabs are drawn this much smaller than they were cut */
export const DOOR = 0.70;
export type V3 = [number, number, number];
export const CARRY = 0, LINK = 1, MOTHER = 2, KNEEL = 3, LIFT = 4, CLIMB = 5, WALK = 6, REACHES = 7, EMBRACE = 8;
/** neighbours stand this far apart, the next row this much higher (in units of a life-size body) */
export const PITCH = 0.62, STEP = 1.42;
const FLOATS = 12, LODS = 4;
export interface Kit { n: number; geo: { P: THREE.BufferAttribute; Q: THREE.BufferAttribute; I: THREE.BufferAttribute; tris: number }[][]; neck: THREE.Vector3[] }
let kit: Promise<Kit> | null = null;
export const loadKit = (base: string) => (kit ??= loadBytes(base + 'eye/people.bin').then(b => {
  const h = new DataView(b), n = h.getUint32(4, true), nv = h.getUint32(8, true); let o = 16; const dir: number[][] = []; for (let i = 0; i < n * LODS; i++, o += 16) dir.push([0, 1, 2, 3].map(k => h.getUint32(o + k * 4, true))); const neck: THREE.Vector3[] = []; for (let i = 0; i < n; i++, o += 36) neck.push(new THREE.Vector3(h.getFloat32(o, true), h.getFloat32(o + 4, true), h.getFloat32(o + 8, true)));
  const a = o, q = a + nv * 8, x = q + nv * 4; const geo = neck.map((_, p) => [0, 1, 2, 3].map(l => { const [v0, vc, i0, ic] = dir[p * LODS + l]; return { P: new THREE.BufferAttribute(new Int16Array(b, a + v0 * 8, vc * 4), 4), Q: new THREE.BufferAttribute(new Int8Array(b, q + v0 * 4, vc * 4), 4, true), I: new THREE.BufferAttribute(new Uint16Array(b, x + i0 * 2, ic), 1), tris: ic / 3 }; })); return { n, geo, neck };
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
const CUT = [150, 58, 19];
/** triangles one set may spend; whoever stands further back is cut more coarsely */
const SPEND = 1.25e6;
export interface Look { name: string; uniforms: Record<string, { value: any }>; head: string; place: string; shade: string; vary?: string; turn?: boolean }
export class Choir {
  readonly group = new THREE.Group(); private b: { g: THREE.InstancedBufferGeometry; m: THREE.Mesh; at: THREE.InstancedBufferAttribute[]; n: number; max: number }[] = []; tris = 0; count = 0;
  constructor(ctx: Ctx, kit: Kit, look: Look, max: [number, number, number, number], poses?: Set<number>) {
    for (let p = 0; p < kit.n; p++) { if (poses && !poses.has(p)) { for (let l = 0; l < LODS; l++) this.b.push(null!); continue; } const mat = gbufferMaterial(ctx.U, { name: look.name, uniforms: { ...look.uniforms, uNeck: { value: kit.neck[p] } }, vertex: BODY_V(look), fragment: `${look.head}\nvarying vec3 vW,vN,vL,vK; varying vec4 vB; ${look.vary ?? ''}\n${look.shade}` });
      for (let l = 0; l < LODS; l++) { const G = kit.geo[p][l], g = new THREE.InstancedBufferGeometry(); g.setAttribute('aP', G.P); g.setAttribute('aQ', G.Q); g.setIndex(G.I); const at = ['aO', 'aR', 'aM'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max[l] * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = look.name; m.visible = false; /* the near ones first, the walls after all of them: what they hide is never shaded */ m.renderOrder = l - LODS; this.group.add(m); this.b.push({ g, m, at, n: 0, max: max[l] }); } }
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
/** aO: where the feet stand, size. aR: how it is turned. aM: x which stone, y a number of its own, z where the stone behind it is not (angle in its own frame), w free */
const BODY_V = (k: Look) => /* glsl */ `${k.head}
attribute vec4 aP,aQ,aO,aR,aM; uniform vec3 uNeck; varying vec3 vW,vN,vL,vK; varying vec4 vB; ${k.vary ?? ''}
vec3 qr(vec4 q, vec3 v){ return v+2.0*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ float mt=floor(aP.w/8192.0), hd=(aP.w-mt*8192.0)/8190.0; vec3 l=aP.xyz/11000.0, n=aQ.xyz; float s=aO.w;
  /* whoever is near turns the head after her; the rest of the body goes on carrying */
  ${k.turn === false ? '' : `vec3 rd=qr(vec4(-aR.xyz,aR.w),uPlayer+vec3(0.0,1.2,0.0)-aO.xyz); float near=smoothstep(10.0*s+34.0,3.0*s+9.0,length(rd)); float yaw=atan(rd.x,rd.z); yaw=clamp(yaw,-1.10,1.10)*smoothstep(3.05,2.3,abs(yaw))*near*(0.55+0.45*fract(aM.y*7.0))*hd; { float c=cos(yaw), z=sin(yaw); vec3 q=l-uNeck; l=uNeck+vec3(c*q.x+z*q.z,q.y,-z*q.x+c*q.z); n=vec3(c*n.x+z*n.z,n.y,-z*n.x+c*n.z); }`}
  /* they breathe, and lift a little with the beat */ float br=sin(uTime*0.8+aM.y*40.0); l.x+=0.010*br*l.y*l.y*0.35; l.y*=1.0+0.004*br;
  vL=l; vK=vec3(mt>0.5&&mt<1.5?1.0:0.0,mt>1.5&&mt<2.5?1.0:0.0,mt>2.5?1.0:0.0); float dep=dot(l.xz,vec2(sin(aM.z),cos(aM.z))); vB=vec4(aM.x,aQ.w*mix(0.30,1.0,smoothstep(-0.17,0.10,dep)),aM.y,s);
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
  /** a tower of people round the great arch, and files of them along the lesser ribs */
  private rib(i: number, r: () => number) {
    const R = RIBS[i], P = RIBS[Math.max(0, i - 1)], C = this.cast, w = R.w, mat = this.song(w);
    for (const sd of [1, -1]) { const kx = 1 + CHAPEL * (sd > 0 ? R.kr : R.kl); for (const kk of [0, 0.5, -0.5, 0.25, -0.25]) { const reach = kk === 0 ? 0 : kk * (kk > 0 ? R.len : P.len); if (kk !== 0 && this.tier === 0) continue; const at = (q: number): V3 => { const p = ribPath(q, w, sd, R.seed, reach, kx, R.z); return [p[0], p[1], p[2] + R.z]; };
      const n = kk === 0 ? 5 : 2; let q = kk === 0 ? 0.004 : 0.03, row = 0; while (q < 0.985 && row < 44) { const a = at(q), b = at(q + 0.004), T = unit(sub(b, a)), arc = Math.hypot(...sub(b, a)) / 0.004; let Z = unit([-T[0] * T[2], -T[1] * T[2], 1 - T[2] * T[2]]); let N = cross(T, Z); N = [N[0] * sd, N[1] * sd, N[2] * sd]; const s0 = kk === 0 ? q : mx(0.52, 0.98, q), th = ribThick(s0, w, R.major); if (kk !== 0) { const f = (w[0] * (Math.abs(kk) > 0.4 ? 0.36 : 0.22) + (1 - w[0]) * 0.25) * mx(1.35, 0.8, q); th[0] *= f; th[1] *= f; }
        const rad = (th[0] + th[1]) * 0.5 * CORE, s = 2 * Math.PI * rad / (n * PITCH - 2 * Math.PI * 0.07); if (s < 0.55) { q += 0.02; row++; if (s < 0.4) break; continue; } const dq = STEP * s / arc; const top = q + dq * 1.45 >= 0.985, c1 = at(Math.min(q + dq, 0.999)), U = unit(sub(c1, a)); if (top && kk === 0 && w[0] > 0.5) { /* the last ones stretch towards those who come from the other side */ }
        for (let k = 0; k < n; k++) { const u = (k + 0.5 * (row & 1) + 0.13 * i) / n * Math.PI * 2, cu = Math.cos(u), su = Math.sin(u) * sd; const O = unit([N[0] * cu * th[0] + Z[0] * su * th[1], N[1] * cu * th[0] + Z[1] * su * th[1], N[2] * cu * th[0] + Z[2] * su * th[1]]); /* towards the axis, towards the camera: those are seen */ const inn = unit([-a[0], 13 - a[1], 0]), si = O[0] * inn[0] + O[1] * inn[1]; if (O[2] < -0.34 && si < 0.5) continue; if (O[2] < -0.72) continue;
          const pr = 0.10 * s, p: V3 = [a[0] + N[0] * cu * th[0] * CORE + Z[0] * su * th[1] * CORE + O[0] * pr, a[1] + N[1] * cu * th[0] * CORE + Z[1] * su * th[1] * CORE + O[1] * pr, a[2] + N[2] * cu * th[0] * CORE + Z[2] * su * th[1] * CORE + O[2] * pr]; const x = r(); let pose = x < 0.50 ? CARRY : x < 0.62 ? LINK : x < 0.72 ? MOTHER : x < 0.92 ? CLIMB : REACHES; if (top) pose = x < 0.75 ? REACHES : LIFT; if (kk !== 0) pose = x < 0.42 ? CARRY : x < 0.62 ? CLIMB : x < 0.80 ? REACHES : LINK;
          const tw = (r() - 0.5) * 0.7; const F: V3 = [O[0] * 0.55 + tw * N[0], O[1] * 0.55 + tw * N[1], -1 + O[2] * 0.35]; C.put(pose, p, U, F, s * (0.96 + 0.08 * r()), mat, O, r()); }
        /* on the floor the old ones kneel and carry the first row */ if (row === 0 && kk === 0) for (let k = 0; k < 7; k++) { const u = (k + 0.25) / 7 * Math.PI * 2, O = unit([Math.cos(u) * sd, 0, Math.sin(u)]); if (O[2] < -0.3) continue; const sk = s * 1.22, e = 1.16; C.put(KNEEL, [a[0] + O[0] * th[0] * e, a[1] - 0.1, a[2] + O[2] * th[1] * e], [0, 1, 0], [O[0] * 0.5, 0, -1 + 0.4 * O[2]], sk, mat, O, r()); }
        q += dq; row++; } } }
  }
  /** what stands between the ribs: the great ones who carry the windows, the leading, the rose */
  private bay(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1], C = this.cast; if (!Q) return; const L = R.len; for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0; const v = Math.min(R.s[0], Q.s[0]); if (v < 0.6 || L < 30) continue; const zc = R.z - L / 2;
      if (!door) { const n = 4, s = 8.3; for (let k = 0; k < n; k++) C.put([LINK, CARRY, MOTHER, LINK][(k + i) % 4], [sd * 20.7, 0, R.z - L * (k + 0.5) / n], [0, 1, 0], [-sd * 0.28, 0, -1], s, 0, [-sd * 0.8, 0, 0.6], r());
        for (const dz of [-6.7, 0, 6.7]) { const s1 = 2.5, top = dz ? 7 : 8; for (let k = 0; k < top; k++) C.put(k === top - 1 ? LIFT : [CARRY, CLIMB, CARRY, LINK][(k + i + (dz ? 1 : 0)) % 4], [sd * (WALL - 0.55), 13.3 + k * STEP * s1, zc + dz], [0, 1, 0], [-sd * 0.2, 0, -1], s1, 0, [-sd, 0, 0], r()); }
        const m = 20; for (let k = 0; k < m; k++) { const a = (k + 0.5) / m * Math.PI * 2, c = Math.cos(a), z = Math.sin(a); C.put(LINK, [sd * (WALL - 0.5), 52.6 + c * 7.6, zc + z * 7.6], [0, -c, -z], [-sd, 0, 0], 2.0, 0, [-sd, 0, 0], r()); } } }
  }
  /** the wave: they stand in the water in long files, climb with it towards the light and pass one another up to the crest */
  private wave(i: number, r: () => number) {
    const R = RIBS[i], Q = RIBS[i + 1], C = this.cast; if (Math.min(R.s[1], Q.s[1]) < 0.5 || R.len < 30 || this.tier === 0) return;
    for (const sd of [1, -1]) { const door = (sd > 0 ? R.cr : R.cl) > 0; const at = (s: number, wz: number): V3 => { const m = 1.05 + 0.05 * Math.sin(wz * 0.045 + sd * 0.9) + 0.035 * Math.sin(wz * 0.021 + 1.3 - sd * 2), c = cSea(s, sd > 0), e = crest(wz) * s * s * s, u = Math.sin(wz * 0.16 + s * 9) * 0.55 * s; return [sd * (c[0] * m + 0.9 * u) + e, c[1] * m * (1 + 0.05 * Math.sin(wz * 0.031 + sd * 1.4)) + 0.25 * u + 0.3 * e, wz - 9 * s * s]; };
      const files = 7; for (let f = 0; f < files; f++) { let s = 0.05 + 0.05 * r(), z = R.z - R.len * (f + 0.5) / files + 14 + 3 * r(), row = 0; while (s < 0.985 && row < 26) { const S = mx(6.0, 2.7, st(0.1, 1, s)), a = at(s, z), b = at(Math.min(s + 0.01, 1), z), T = unit(sub(b, a)), arc = Math.hypot(...sub(b, a)) / 0.01; const ds = STEP * S * 0.80 / arc, dz = STEP * S * 0.60; const U = unit([T[0] * 0.8, T[1] * 0.8, T[2] * 0.8 - 0.60]); const inn = unit(cross([0, 0, sd], T)); const In: V3 = inn[0] * -a[0] + inn[1] * (13 - a[1]) < 0 ? [-inn[0], -inn[1], -inn[2]] : inn;
          const veil = Math.sin(z * 0.071 + sd * 2 + s * 3) + 0.8 * Math.sin(z * 0.033 + s * 7 + 1.7 * sd) + 0.5 * r(); if (veil > -0.95 && !(door && s < 0.62) && !(s < 0.60 && DOORS.some(q => q.side === sd && Math.abs(q.z - z) < 17))) { const last = s + ds * 1.5 > 0.985, x = r(); const pose = last ? (x < 0.6 ? REACHES : LIFT) : x < 0.30 ? REACHES : x < 0.55 ? CLIMB : x < 0.78 ? CARRY : x < 0.92 ? LINK : MOTHER; const back = r() < 0.55 ? -0.7 : 0.55; C.put(pose, [a[0] + In[0] * 0.05 * S, a[1] + In[1] * 0.05 * S, a[2]], U, [In[0] * back, In[1] * back, -0.75], S * (0.95 + 0.1 * r()), 1, In, r(), 1); }
          s += ds; z -= dz; row++; } } }
  }
  /** the trees: whoever could not find a rib climbs here */
  private trees(i: number, r: () => number) {
    const C = this.cast, za = RIBS[i].z, zb = RIBS[i + 1].z; for (const L of this.limbs) { const d = L.d; if (d[2] > za || d[2] <= zb) continue; const r0 = d[3], r1 = d[7]; if (r0 < 0.55) continue; const len = Math.hypot(d[4] - d[0], d[5] - d[1], d[6] - d[2]); const at = (v: number): V3 => { const b = 4 * v * (1 - v); return [d[0] + (d[4] - d[0]) * v + d[10] * b, d[1] + (d[5] - d[1]) * v, d[2] + (d[6] - d[2]) * v + d[11] * b]; }; let v = d[9] ? 0.06 : 0.02, row = 0; const n = 3;
      while (v < 0.97 && row < 16) { const R = mx(r0, r1, Math.pow(v, 0.8)), s = Math.max(2 * Math.PI * R * 0.92 / (n * PITCH - 0.44), 1.1); const a = at(v), dv = STEP * s / len, b = at(Math.min(v + dv, 1)), U = unit(sub(b, a)); const X = unit(cross(U, [0.13, 0, 1])), Y = cross(X, U), last = v + dv * 1.4 > 0.97; for (let k = 0; k < n; k++) { const u = (k + 0.5 * (row & 1)) / n * Math.PI * 2 + d[8] * 6, O: V3 = [X[0] * Math.cos(u) + Y[0] * Math.sin(u), X[1] * Math.cos(u) + Y[1] * Math.sin(u), X[2] * Math.cos(u) + Y[2] * Math.sin(u)]; if (O[2] < -0.45) continue; const x = r(), rr = R * 0.80 + 0.07 * s; C.put(last ? REACHES : x < 0.40 ? CARRY : x < 0.62 ? CLIMB : x < 0.80 ? MOTHER : LINK, [a[0] + O[0] * rr, a[1] + O[1] * rr, a[2] + O[2] * rr], U, [O[0] * 0.5 + (r() - 0.5) * 0.6, O[1] * 0.5, -1 + 0.3 * O[2]], s * (0.95 + 0.1 * r()), 2, O, r()); } v += dv; row++; } }
  }
  /** round a door: two carry the arch, the others lean out of it one behind the other */
  private door(i: number, r: () => number) {
    const C = this.cast; for (const p of DOORS) { if (p.z > RIBS[i].z || p.z <= RIBS[i + 1].z) continue; const mat = this.song(RIBS[i].s), c = Math.cos(-p.side * p.cant), q = Math.sin(-p.side * p.cant); const wo = (x: number, y: number, z: number): V3 => [p.side * p.x + (x * c + z * q) * p.k, y * p.k, p.z + (-x * q + z * c) * p.k], di = (x: number, y: number, z: number): V3 => [x * c + z * q, y, -x * q + z * c];
      const R0 = p.hw * 1.9, C0 = p.hw * 0.9, a1 = Math.acos(C0 / R0); for (const s of [1, -1]) { C.put(s * p.side > 0 ? CARRY : MOTHER, wo(s * (p.hw + 4.9), 0, 5.4), [0, 1, 0], di(-s * 0.55, 0, 0.35), 21.5 * p.k, mat, di(0, 0, 1), r()); let y = 31.5; void y; const m = 6; for (let k = 0; k < m; k++) { const a = a1 * (k + 0.35) / m, rr = R0 + 4.6, x = -(C0 - rr * Math.cos(a)) , yy = p.sp + rr * Math.sin(a); C.put([LINK, CARRY, CLIMB, MOTHER, LINK, REACHES][(k + (s > 0 ? 2 : 0)) % 6], wo(s * x, yy, 5.0), [di(-s * Math.sin(a), 0, 0)[0], Math.cos(a), di(-s * Math.sin(a), 0, 0)[2]], di(-s * 0.5, 0, 0.6), 4.1 * p.k * 1.12, mat, di(0, 0, 1), r()); } } }
  }
  update(x: number, y: number, z: number, px: number, on: boolean) {
    this.choir.group.visible = on; if (!on) { this.z0 = 1e9; return; } if (Math.abs(z - this.z0) < 5 && px === this.px) return; this.z0 = z; this.px = px; let i = 0; while (i < RIBS.length - 1 && RIBS[i + 1].z > z + 14) i++; let j = i; while (j < RIBS.length && RIBS[j].z > z - REACH) j++; this.choir.begin(); this.choir.offer(this.cast, this.at[Math.max(0, i - 1)], this.at[j], x, y, z, px, REACH); this.choir.end();
  }
}
const NAVE_LOOK = (E: Record<string, { value: any }>): Look => ({ name: 'eyePeople', uniforms: E, head: EYE_GLSL, vary: 'varying float vB2;', place: /* glsl */ `float g=smoothstep(EREACH,EREACH*0.62,uCam.z-aO.z); p=mix(aO.xyz,p,g); vW=p; vB2=aM.w; gl_Position=uViewProjJ*vec4(eNarrow(p),1.0);`, shade: /* glsl */ `${EYE_LIT}
void main(){ vec3 v=normalize(eEye(vW)-vW), n=normalize(vN); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); float dist=distance(eEye(vW),vW); float k=vB.x, cl=vK.x, hr=vK.y, au=vK.z, ao=vB.y; vec4 tx=textureLod(tNoise3,vW*0.11+vB.z,0.0); float gr=textureLod(tNoise3,vL*1.9+vB.z*3.0,0.0).x;
  vec3 skin, cloth; float rs, rc; if(k<0.5){ skin=vec3(0.270,0.170,0.125); cloth=vec3(0.38,0.315,0.330); rs=0.36; rc=0.55; } else if(k<1.5){ skin=vec3(0.085,0.135,0.160); cloth=vec3(0.26,0.38,0.44); rs=0.22; rc=0.34; } else if(k<2.5){ skin=vec3(0.190,0.128,0.074); cloth=vec3(0.215,0.225,0.105); rs=0.70; rc=0.82; } else { skin=vec3(0.27,0.135,0.052); cloth=vec3(0.46,0.27,0.115); rs=0.72; rc=0.80; }
  skin*=0.70+0.75*fract(vB.z*13.0); cloth*=0.72+0.6*fract(vB.z*29.0); vec3 alb=mix(skin,cloth,cl); alb=mix(alb,vec3(0.018,0.014,0.016),hr*0.85); float rough=mix(rs,rc,cl)+0.10*(gr-0.5); rough=mix(rough,0.6,hr); alb*=0.62+0.76*gr; /* wear: gold rubbed off, dust in the folds */ float g2=au*smoothstep(0.18,0.42,tx.y+0.3); alb=mix(alb,vec3(1.0,0.60,0.21),g2); rough=mix(rough,0.26,g2); float metal=step(0.5,g2);
  float amb=0.5, ind; vec3 c; if(dist<150.0) c=eShade(vW,n,v,alb,clamp(rough,0.12,1.0),metal,ao,amb)*(k<0.5?0.62:0.85); else { eSh0=eShadow(vW,0.10); vec3 d=uHeart.xyz-vW; float r2=dot(d,d); vec3 h=d*inversesqrt(r2+1e-3); float I=uHeart.w*eFall(r2)*uNave.x*mix(1.0,0.45,eIn(vW.z))*eDeep(vW.z); c=alb*I*ao*(mix(eSong(eBar(vW.z),floor((EZN-vW.z)/ERIB))*1.2,uHeartC.rgb,0.35)*(0.30+0.35*eSh0)+uHeartC.rgb*max(dot(n,h),0.0)*eSh0*1.9)*(k<0.5?0.62:0.85); } float la=l_luma(c)*amb; c+=eWide(vW,n,v,alb*(1.0-metal*0.6),ao,k<0.5?vec3(1.45,0.80,1.55):k>1.5&&k<2.5?vec3(1.55,1.05,1.7):vec3(1.0),ind); la+=ind;
  if(vB2>0.5){ /* those in the wave are water: ink where a body is thick, aquamarine where it thins, foam on the hands that reach out of it */ float nv=max(dot(n,v),0.0), th=mix(0.8,15.0,pow(nv,1.3))*(0.65+0.7*gr)*mix(0.62,1.0,1.0-cl); vec3 deep=exp(-vec3(0.50,0.128,0.040)*th)*exp(-0.075*th); float foam=smoothstep(1.62,2.05,vL.y+0.25*(gr-0.5))*0.8+hr*0.25; c=c*0.42+deep*vec3(0.80,1.0,1.06)*0.95*uNave.x*eThrough(vW)*(0.35+0.65*eShadow(vW,0.0))*1.35*(0.35+0.65*ao)*eDeep(vW.z); c+=vec3(0.16,0.62,0.86)*pow(1.0-nv,2.2)*(0.35+0.65*ao)*0.62*uNave.x*eThrough(vW)*eDeep(vW.z); c+=vec3(0.50,0.76,0.88)*foam*0.30*uNave.x*eThrough(vW)*eDeep(vW.z); }
  amb=clamp(la/max(l_luma(c),1e-4),0.0,1.0); lucyOut(c,amb,n,alb,rough,metal); }` });
