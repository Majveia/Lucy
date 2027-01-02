import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Pass, PingPong, makeRT } from '../../core/pass';
import { LIB } from '../../core/glsl';
import { GARDEN, TRAIL } from './shared';
import type { Land } from './land';

/** Where the rider has been: grass parts and slowly stands up again, flowers remember. World-tiled, so it never scrolls. */
export class Trail {
  readonly pp: PingPong; private p: Pass; private last = new THREE.Vector3(1e9, 0, 0);
  constructor(private ctx: Ctx, private tex: { value: any }) {
    const n = ctx.quality.level >= 2 ? 512 : 256; this.pp = new PingPong(n, n, { type: THREE.HalfFloatType, wrap: THREE.RepeatWrapping, name: 'garden.trail' }); tex.value = this.pp.read.texture;
    this.p = new Pass(/* glsl */ `uniform sampler2D tP; uniform vec4 uA,uB; uniform float uT; layout(location=0) out vec4 o; const float S=${TRAIL.toFixed(1)};
      void main(){ vec2 w=vUv*S; w+=S*floor((uA.zw-w)/S+0.5); o=texelFetch(tP,ivec2(gl_FragCoord.xy),0); vec2 e=abs(w-uA.xy); if(max(e.x,e.y)>S*0.5) o=vec4(0.0); if(uT<=0.0) return;
        o.xy*=exp(-uT/2.4); o.z*=exp(-uT/6.5); o.w*=exp(-uT/15.0); vec2 ab=uA.zw-uA.xy; float L2=dot(ab,ab); float t=clamp(dot(w-uA.xy,ab)/max(L2,1e-4),0.0,1.0); vec2 q=w-uA.xy-ab*t; float r=length(q)+1e-3; float sp=uB.x; float R=mix(0.95,2.1,smoothstep(2.0,50.0,sp)); float k=exp(-r*r/(R*R))*uB.y; vec2 dir=ab/max(sqrt(L2),1e-3)*step(1e-4,L2);
        vec2 push=q/r*(0.55+0.5*smoothstep(4.0,40.0,sp))+dir*0.75*smoothstep(3.0,30.0,sp); float kk=clamp(k*1.6,0.0,1.0); o.xy=mix(o.xy,push,kk*smoothstep(0.0,0.3,r+0.2)); o.z=max(o.z,exp(-r*r/(R*R*0.42))*uB.y); o.w=max(o.w,smoothstep(7.5,2.5,r)*uB.y); }`, { tP: { value: null }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uT: { value: 0 } }, { name: 'garden.trail' });
  }
  update(dt: number, at: THREE.Vector3, up: number) {
    const u = this.p.u; if (this.last.x > 1e8) this.last.copy(at); const d = this.last.distanceTo(at); if (d > 25) this.last.copy(at); if (dt <= 0 && d < 0.01) return; u.uA.value.set(this.last.x, this.last.z, at.x, at.z); u.uB.value.set(dt > 0 ? Math.min(90, d / dt) : 0, Math.min(1, Math.max(0, (5 - up) / 3.2)), 0, 0); u.uT.value = dt; u.tP.value = this.pp.read.texture; const r = this.ctx.renderer, o = r.getRenderTarget(); this.p.render(r, this.pp.write); r.setRenderTarget(o); this.pp.swap(); this.tex.value = this.pp.read.texture; this.last.copy(at);
  }
  dispose() { this.pp.dispose(); this.p.dispose(); }
}

/** Shared placement: every plant is a pure function of its patch and seed; levels of detail swap plant by plant.
 *  G_ONE: one instance is one plant (aR.xy is its place); otherwise one instance is a patch, its seeds come from a texture. */
export const PLANT_ATTR = /* glsl */ `
#ifdef G_ONE
attribute vec4 aR,aC;
#else
attribute vec4 iP; uniform highp sampler2D tSeed; vec4 aR,aC;
void g_seed(){ int k=int(position.z+0.5), v=int(fract(iP.w*8.0)*32.0)*2; aR=texelFetch(tSeed,ivec2(k,v),0); aC=texelFetch(tSeed,ivec2(k,v+1),0); }
#endif
`;
export const PLANT_BODY = GARDEN + /* glsl */ `
uniform vec4 uLod,uEye;
const vec4 G_NONE=vec4(2.0,2.0,2.0,1.0);
bool g_place(out vec2 p, out float d, out float keep){
  #ifdef G_ONE
  p=aR.xy;
  #else
  float q=floor(iP.w*8.0); vec2 l=aR.xy; if(mod(q,2.0)>0.5) l.x=1.0-l.x; if(mod(floor(q*0.5),2.0)>0.5) l.y=1.0-l.y; if(q>3.5) l=l.yx; p=iP.xy+l*iP.z;
  #endif
  d=length(vec2(distance(p,uCam.xz),uEye.x)); float a=mix(uLod.x,uLod.y,aR.z), b=mix(uLod.z,uLod.w,aR.z); keep=smoothstep(a,a+0.18*(uLod.y-uLod.x)+0.01,d)*(1.0-smoothstep(b-0.18*(uLod.w-uLod.z),b,d)); return keep>0.0; }
bool g_seen(vec3 g, float r){ vec4 c=projectionMatrix*(viewMatrix*vec4(g,1.0)); float mx=projectionMatrix[0][0]*r, my=projectionMatrix[1][1]*r; return c.w>-r&&abs(c.x)<c.w+mx&&abs(c.y)<c.w+my; }
float gPress=0.0; /* how flat the board has pressed it */
/* total lean of a stem: habit, wind, the wake and the song. returns direction and angle */
vec3 g_lean(vec3 g, vec2 habit, float flex, out float gust){ vec3 w=g_wind(g.xz); vec4 tr=g_trail(g.xz); vec4 so=g_song(g); gust=w.z; gPress=clamp(tr.z*1.15+0.35*length(tr.xy),0.0,1.0); float sh=(1.0-uHush)*(0.25+w.z)*0.055; vec2 l=habit+w.xy*0.55*flex+tr.xy*1.25+so.xy*1.1+vec2(sin(uTime*(5.0+3.0*aR.w)+aR.w*40.0),cos(uTime*(4.4+3.0*aR.z)+aR.z*40.0))*sh*flex; l+=vec2(sin(uBeat.w*3.14159),0.0)*0.05*uGoldF.w; if(uKey.x>0.5) l+=g.xz/(length(g.xz)+1.0)*(0.30*smoothstep(0.0,60.0,uKey.z-length(g.xz)*0.9)+1.05*kE); /* the light combs everything away from the tree */ float m=length(l)+1e-4; return vec3(l/m,min(m+tr.z*1.0,1.45)); }
vec3 g_stem(vec3 ln, float H, float t, out vec3 tan_){ float a=ln.z*0.38, b=ln.z*1.12; vec3 P1=H*0.55*vec3(ln.x*sin(a),cos(a),ln.y*sin(a)), P2=H*vec3(ln.x*sin(b),cos(b),ln.y*sin(b)); tan_=normalize(2.0*(1.0-t)*P1+2.0*t*(P2-P1)+vec3(0.0,1e-4,0.0)); return 2.0*(1.0-t)*t*P1+t*t*P2; }
/* stems between the lens and the rider bow below the line to his board */
float g_veil(vec3 g, float H){ vec3 r=uPlayer-uCam; float L=length(r.xz); if(L>17.0||L<0.5) return H; vec2 f=r.xz/L, q=g.xz-uCam.xz; float s=dot(q,f)/L; if(s>1.07||s*L<-0.8) return H; float lat=abs(q.x*f.y-q.y*f.x), wd=mix(0.42,1.25,clamp(s,0.0,1.0)); float k=smoothstep(wd+0.85,wd,lat)*smoothstep(1.07,0.98,s)*smoothstep(17.0,12.0,L); return mix(H,clamp(uCam.y+r.y*clamp(s,0.0,1.0)-0.12-g.y,0.04,H),k); }
float g_height(vec2 p, vec4 s, vec3 v){ float h=s.w*smoothstep(0.15,2.9,g_root(p))*(0.46+0.78*v.y); float dh=distance(p,G_HEART);
  /* around the hollow it grows in tussocks, knee high to shoulder high, and leaves the rim in tongues */
  if(dh<118.0){ vec4 n=textureLod(tNoise2,p*0.031+0.17,0.0), m=textureLod(tNoise2,p*0.115+0.4,0.0); float c=clamp(0.10+1.95*smoothstep(0.43,0.64,n.r*0.45+m.r*0.55)+0.40*(m.b-0.5),0.07,1.95)*smoothstep(0.0,3.2,dh-27.4-16.0*max(n.g-0.34,0.0)); h*=mix(1.0,c,smoothstep(118.0,62.0,dh)); } return h; }
`;

export const PLANT = PLANT_ATTR + PLANT_BODY;

/** where each kind of plant grows: shared by the shaders and, read back once, by the CPU culling */
export const DRIFT = /* glsl */ `
float g_drift0(vec2 p){ float n=textureLod(tNoise2,p*0.0061+0.17,0.0).r+0.30*(textureLod(tNoise2,p*0.031+0.6,0.0).r-0.5); return smoothstep(0.515,0.62,n); }
float g_drift1(vec2 p){ float n=textureLod(tNoise2,p*0.0083+0.71,0.0).r+0.35*(textureLod(tNoise2,p*0.037+0.2,0.0).r-0.5); return smoothstep(0.555,0.66,n); }
float g_drift2(vec2 p){ float r=g_root(p); float n=textureLod(tNoise2,p*0.019+0.31,0.0).r; return smoothstep(8.5,2.5,r)*smoothstep(0.36,0.56,n)+smoothstep(0.60,0.68,n)*smoothstep(6.0,16.0,g_site(p).z)*0.8; }
`;
/** what may grow where, in cells of 4 m: the most each drift reaches inside the cell, and the slow species drift itself */
export class Presence {
  private n = 1024; private half = 2048; private d = new Uint8Array(1024 * 1024 * 4);
  bake(ctx: Ctx, G: Record<string, { value: any }>) { const n = this.n, r = ctx.renderer; const p = new Pass(LIB + GARDEN + DRIFT + `layout(location=0) out vec4 o; void main(){ vec2 c=(floor(gl_FragCoord.xy))*4.0-2048.0; vec4 m=vec4(0.0); for(int j=0;j<5;j++)for(int i=0;i<5;i++){ vec2 q=c+vec2(i,j); m=max(m,vec4(g_drift0(q),g_drift1(q),g_drift2(q),g_vary(q).x)*step(0.3,g_site(q).w)); } o=m; }`, { ...ctx.U, ...G }, { name: 'garden.presence' }); const t = makeRT(n, n, { type: THREE.UnsignedByteType, filter: THREE.NearestFilter, name: 'garden.presence' }); const o = r.getRenderTarget(); p.render(r, t); r.readRenderTargetPixels(t, 0, 0, n, n, this.d); r.setRenderTarget(o); t.dispose(); p.dispose(); }
  at(k: number, x: number, z: number) { const i = Math.floor((x + this.half) / 4), j = Math.floor((z + this.half) / 4); return i < 0 || j < 0 || i >= this.n || j >= this.n ? 0 : this.d[(j * this.n + i) * 4 + k] / 255; }
}

export interface Lod { size: number; in0: number; in1: number; out0: number; out1: number; up?: number }
const hash = (i: number, j: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const rings = (L: Lod) => { const o: [number, number][] = [], R = Math.ceil(L.out1 / L.size) + 1; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * L.size < L.out1) o.push([i, j]); return o.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]); };
/** true when a hill stands between the eye and everything that grows on this patch */
function behind(land: Land, c: THREE.Vector3, x: number, top: number, z: number, m: number) { for (let k = 1; k < 10; k++) { const t = k * 0.1; if (land.h(c.x + (x - c.x) * t, c.z + (z - c.z) * t) > c.y + (top - c.y) * t + m) return true; } return false; }

/** Patches of blades in rings around the camera, culled on the CPU, drawn front to back. The blades of a patch are sorted by
 *  the number that decides at which distance they come and go, so a patch only draws the stretch that can be there. */
const WIN: [number, number][] = [[0, 1], [0, 0.5], [0.3, 1], [0.6, 1]];
export class Field {
  readonly group = new THREE.Group(); private off: [number, number][]; private box = new THREE.Box3(); private W: { g: THREE.InstancedBufferGeometry; a: THREE.InstancedBufferAttribute; m: THREE.Mesh; n: number }[] = [];
  /** n blades of `per` indices each; blade k comes and goes with luck (k + .5) / n */
  constructor(geo: THREE.InstancedBufferGeometry, mat: THREE.Material, readonly L: Lod, name: string, n: number, per: number) {
    this.off = rings(L); WIN.forEach(([a, b], w) => { const g = w ? new THREE.InstancedBufferGeometry() : geo; if (w) { for (const k of Object.keys(geo.attributes)) if (k !== 'iP') g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); } const i0 = Math.max(0, Math.floor(a * n - 0.5)), i1 = Math.min(n, Math.ceil(b * n + 0.5)); g.setDrawRange(i0 * per, (i1 - i0) * per); const at = new THREE.InstancedBufferAttribute(new Float32Array(this.off.length * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', at); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.name = name; this.group.add(m); this.W.push({ g, a: at, m, n: 0 }); });
  }
  update(cam: THREE.Vector3, eye: number, frus: THREE.Frustum, land: Land) {
    const { size: s, in0, in1, out0, out1, up = 1.8 } = this.L, W = this.W, B = this.box; for (const w of W) w.n = 0;
    if (eye < out1) { const ci = Math.floor(cam.x / s), cj = Math.floor(cam.z / s); for (const o of this.off) { const i = ci + o[0], j = cj + o[1], x = i * s, z = j * s; const dn = Math.hypot(Math.max(x - cam.x, 0, cam.x - x - s), Math.max(z - cam.z, 0, cam.z - z - s), eye); if (dn > out1) continue; const df = Math.hypot(Math.max(Math.abs(x - cam.x), Math.abs(x + s - cam.x)), Math.max(Math.abs(z - cam.z), Math.abs(z + s - cam.z)), eye); if (df < in0) continue;
        if (s > 40) { land.range(x, z, s, B); B.max.y += up; } else { const m = 0.4 * s + 0.4, y = land.h(x + s / 2, z + s / 2); B.min.set(x - 0.8, y - m, z - 0.8); B.max.set(x + s + 0.8, y + m + up, z + s + 0.8); } if (!frus.intersectsBox(B)) continue; if (dn > 60 && behind(land, cam, x + s / 2, B.max.y, z + s / 2, 1 + s * 0.04)) continue;
        const z0 = Math.min(1, Math.max(0, (dn - out0) / (out1 - out0))), z1 = Math.min(1, Math.max(0, (df - in0) / (in1 - in0))); let w = 0; for (let k = 1; k < WIN.length; k++) if (WIN[k][0] <= z0 && WIN[k][1] >= z1 && WIN[k][1] - WIN[k][0] < WIN[w][1] - WIN[w][0]) w = k; const T = W[w], A = T.a.array as Float32Array, q = T.n++ * 4; A[q] = x; A[q + 1] = z; A[q + 2] = s; A[q + 3] = hash(i, j) / 4294967296; } }
    for (const w of W) { w.g.instanceCount = w.n; w.m.visible = w.n > 0; if (w.n) { w.a.clearUpdateRanges(); w.a.addUpdateRange(0, w.n * 4); w.a.needsUpdate = true; } }
  }
}

/** Plants one by one: the CPU knows which seeds of a patch took root, and sends only those that can be seen at this grain. */
export class Plants {
  readonly mesh: THREE.Mesh; private off: [number, number][]; private R: THREE.InstancedBufferAttribute; private C: THREE.InstancedBufferAttribute; private box = new THREE.Box3(); private known = new Map<number, Float32Array>(); private cap: number;
  /** takes(x, z, w, c): could a seed with this luck grow here? the shader has the last word */
  constructor(readonly geo: THREE.InstancedBufferGeometry, mat: THREE.Material, readonly L: Lod, name: string, private seeds: { r: number[]; c: number[] }[], private takes: (x: number, z: number, w: number, c: number) => boolean) {
    this.off = rings(L); const cap = this.cap = Math.min(24000, Math.max(256, Math.ceil(seeds.length / (L.size * L.size) * Math.PI * L.out1 * L.out1 * 0.4))); this.R = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.C = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); for (const a of [this.R, this.C]) a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aR', this.R); geo.setAttribute('aC', this.C); geo.instanceCount = 0; this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.name = name;
  }
  private list(i: number, j: number, land: Land) {
    const key = (i + 32768) * 65536 + j + 32768; let P = this.known.get(key); if (P) return P; if (this.known.size > 6000) this.known.clear(); const s = this.L.size, x0 = i * s, z0 = j * s, q = hash(i, j) >>> 29, o: number[] = [];
    for (const e of this.seeds) { let u = e.r[0], v = e.r[1]; if (q & 1) u = 1 - u; if (q & 2) v = 1 - v; if (q > 3) { const t = u; u = v; v = t; } const x = x0 + u * s, z = z0 + v * s; if (this.takes(x, z, e.r[3], e.c[3])) o.push(x, z, e.r[2], e.r[3], e.c[0], e.c[1], e.c[2], e.c[3], land.h(x, z)); } P = new Float32Array(o); this.known.set(key, P); return P;
  }
  update(cam: THREE.Vector3, eye: number, frus: THREE.Frustum, land: Land) {
    const { size: s, in0, in1, out0, out1, up = 2.2 } = this.L, B = this.box, R = this.R.array as Float32Array, C = this.C.array as Float32Array, F = frus.planes, cx = cam.x, cz = cam.z, e2 = eye * eye; let n = 0;
    if (eye < out1) { const ci = Math.floor(cx / s), cj = Math.floor(cz / s); for (const o of this.off) { const i = ci + o[0], j = cj + o[1], x = i * s, z = j * s; const dn = Math.hypot(Math.max(x - cx, 0, cx - x - s), Math.max(z - cz, 0, cz - z - s), eye); if (dn > out1) continue; if (Math.hypot(Math.max(Math.abs(x - cx), Math.abs(x + s - cx)), Math.max(Math.abs(z - cz), Math.abs(z + s - cz)), eye) < in0) continue;
        const m = 0.4 * s + 0.4, y = land.h(x + s / 2, z + s / 2); B.min.set(x - 0.8, y - m, z - 0.8); B.max.set(x + s + 0.8, y + m + up, z + s + 0.8); if (!frus.intersectsBox(B)) continue; const P = this.list(i, j, land); if (!P.length || (dn > 60 && behind(land, cam, x + s / 2, B.max.y, z + s / 2, 1 + s * 0.04))) continue;
        for (let k = 0; k < P.length; k += 9) { const px = P[k], pz = P[k + 1], rz = P[k + 2], dx = px - cx, dz = pz - cz, d = Math.sqrt(dx * dx + dz * dz + e2); if (d <= in0 + (in1 - in0) * rz || d >= out0 + (out1 - out0) * rz) continue; const py = P[k + 8] + 0.7; let in_ = true; for (let f = 0; f < 4; f++) { const q = F[f]; if (q.normal.x * px + q.normal.y * py + q.normal.z * pz + q.constant < -1.1) { in_ = false; break; } } if (!in_ || n >= this.cap) continue; const q = n++ * 4; R[q] = px; R[q + 1] = pz; R[q + 2] = rz; R[q + 3] = P[k + 3]; C[q] = P[k + 4]; C[q + 1] = P[k + 5]; C[q + 2] = P[k + 6]; C[q + 3] = P[k + 7]; } } }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) for (const a of [this.R, this.C]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
}
