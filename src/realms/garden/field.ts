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
        o.xy*=exp(-uT/2.4); o.z*=exp(-uT/4.5); o.w*=exp(-uT/15.0); vec2 ab=uA.zw-uA.xy; float L2=dot(ab,ab); float t=clamp(dot(w-uA.xy,ab)/max(L2,1e-4),0.0,1.0); vec2 q=w-uA.xy-ab*t; float r=length(q)+1e-3; float sp=uB.x; float R=mix(0.75,1.9,smoothstep(2.0,50.0,sp)); float k=exp(-r*r/(R*R))*uB.y; vec2 dir=ab/max(sqrt(L2),1e-3)*step(1e-4,L2);
        vec2 push=q/r*(0.55+0.5*smoothstep(4.0,40.0,sp))+dir*0.75*smoothstep(3.0,30.0,sp); float kk=clamp(k*1.6,0.0,1.0); o.xy=mix(o.xy,push,kk*smoothstep(0.0,0.3,r+0.2)); o.z=max(o.z,exp(-r*r/(R*R*0.30))*uB.y); o.w=max(o.w,smoothstep(7.5,2.5,r)*uB.y); }`, { tP: { value: null }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() }, uT: { value: 0 } }, { name: 'garden.trail' });
  }
  update(dt: number, at: THREE.Vector3, up: number) {
    const u = this.p.u; if (this.last.x > 1e8) this.last.copy(at); const d = this.last.distanceTo(at); if (d > 25) this.last.copy(at); if (dt <= 0 && d < 0.01) return; u.uA.value.set(this.last.x, this.last.z, at.x, at.z); u.uB.value.set(dt > 0 ? Math.min(90, d / dt) : 0, Math.min(1, Math.max(0, (5 - up) / 3.2)), 0, 0); u.uT.value = dt; u.tP.value = this.pp.read.texture; const r = this.ctx.renderer, o = r.getRenderTarget(); this.p.render(r, this.pp.write); r.setRenderTarget(o); this.pp.swap(); this.tex.value = this.pp.read.texture; this.last.copy(at);
  }
  dispose() { this.pp.dispose(); this.p.dispose(); }
}

/** Shared placement: every plant is a pure function of its patch and seed; levels of detail swap plant by plant. */
export const PLANT = GARDEN + /* glsl */ `
attribute vec4 aR,aC,iP; uniform vec4 uLod,uEye;
const vec4 G_NONE=vec4(2.0,2.0,2.0,1.0);
bool g_place(out vec2 p, out float d, out float keep){ float q=floor(iP.w*8.0); vec2 l=aR.xy; if(mod(q,2.0)>0.5) l.x=1.0-l.x; if(mod(floor(q*0.5),2.0)>0.5) l.y=1.0-l.y; if(q>3.5) l=l.yx; p=iP.xy+l*iP.z; d=length(vec2(distance(p,uCam.xz),uEye.x)); float a=mix(uLod.x,uLod.y,aR.z), b=mix(uLod.z,uLod.w,aR.z); keep=smoothstep(a,a+0.18*(uLod.y-uLod.x)+0.01,d)*(1.0-smoothstep(b-0.18*(uLod.w-uLod.z),b,d)); return keep>0.0; }
bool g_seen(vec3 g, float r){ vec4 c=projectionMatrix*(viewMatrix*vec4(g,1.0)); float mx=projectionMatrix[0][0]*r, my=projectionMatrix[1][1]*r; return c.w>-r&&abs(c.x)<c.w+mx&&abs(c.y)<c.w+my; }
/* total lean of a stem: habit, wind, the wake and the song. returns direction and angle */
vec3 g_lean(vec3 g, vec2 habit, float flex, out float gust){ vec3 w=g_wind(g.xz); vec4 tr=g_trail(g.xz); vec4 so=g_song(g); gust=w.z; float sh=(1.0-uHush)*(0.25+w.z)*0.055; vec2 l=habit+w.xy*0.55*flex+tr.xy*1.25+so.xy*1.1+vec2(sin(uTime*(5.0+3.0*aR.w)+aR.w*40.0),cos(uTime*(4.4+3.0*aR.z)+aR.z*40.0))*sh*flex; l+=vec2(sin(uBeat.w*3.14159),0.0)*0.05*uGoldF.w; float m=length(l)+1e-4; return vec3(l/m,min(m+tr.z*1.0,1.45)); }
vec3 g_stem(vec3 ln, float H, float t, out vec3 tan_){ float a=ln.z*0.38, b=ln.z*1.12; vec3 P1=H*0.55*vec3(ln.x*sin(a),cos(a),ln.y*sin(a)), P2=H*vec3(ln.x*sin(b),cos(b),ln.y*sin(b)); tan_=normalize(2.0*(1.0-t)*P1+2.0*t*(P2-P1)+vec3(0.0,1e-4,0.0)); return 2.0*(1.0-t)*t*P1+t*t*P2; }
float g_height(vec2 p, vec4 s, vec3 v){ return s.w*smoothstep(0.10,2.6,g_root(p))*(0.46+0.78*v.y); }
`;

/** where each kind of plant grows: shared by the shaders and, read back once, by the CPU culling */
export const DRIFT = /* glsl */ `
float g_drift0(vec2 p){ float n=textureLod(tNoise2,p*0.0061+0.17,0.0).r+0.30*(textureLod(tNoise2,p*0.031+0.6,0.0).r-0.5); return smoothstep(0.515,0.62,n); }
float g_drift1(vec2 p){ float n=textureLod(tNoise2,p*0.0083+0.71,0.0).r+0.35*(textureLod(tNoise2,p*0.037+0.2,0.0).r-0.5); return smoothstep(0.555,0.66,n); }
float g_drift2(vec2 p){ float r=g_root(p); float n=textureLod(tNoise2,p*0.019+0.31,0.0).r; return smoothstep(8.5,2.5,r)*smoothstep(0.36,0.56,n)+smoothstep(0.60,0.68,n)*smoothstep(6.0,16.0,g_site(p).z)*0.8; }
`;
export class Presence {
  private n = 512; private half = 2048; private d = new Uint8Array(512 * 512 * 4);
  bake(ctx: Ctx, G: Record<string, { value: any }>) { const n = this.n, r = ctx.renderer; const p = new Pass(LIB + GARDEN + DRIFT + `layout(location=0) out vec4 o; void main(){ vec2 c=(floor(gl_FragCoord.xy))*8.0-2048.0; vec4 m=vec4(0.0); for(int j=0;j<5;j++)for(int i=0;i<5;i++){ vec2 q=c+vec2(i,j)*2.0; m=max(m,vec4(g_drift0(q),g_drift1(q),g_drift2(q),smoothstep(0.42,0.60,g_vary(q).x+0.125))*step(0.3,g_site(q).w)); } o=m; }`, { ...ctx.U, ...G }, { name: 'garden.presence' }); const t = makeRT(n, n, { type: THREE.UnsignedByteType, filter: THREE.NearestFilter, name: 'garden.presence' }); const o = r.getRenderTarget(); p.render(r, t); r.readRenderTargetPixels(t, 0, 0, n, n, this.d); r.setRenderTarget(o); t.dispose(); p.dispose(); }
  any(k: number, x: number, z: number, s: number) { const n = this.n, i0 = Math.max(0, Math.floor((x + this.half) / 8)), i1 = Math.min(n - 1, Math.floor((x + s - 0.01 + this.half) / 8)), j0 = Math.max(0, Math.floor((z + this.half) / 8)), j1 = Math.min(n - 1, Math.floor((z + s - 0.01 + this.half) / 8)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.d[(j * n + i) * 4 + k] > 5) return true; return false; }
}

export interface Lod { size: number; in0: number; in1: number; out0: number; out1: number; up?: number }
/** Instanced patches in rings around the camera, culled on the CPU, drawn front to back. */
export class Field {
  readonly mesh: THREE.Mesh; private inst: THREE.InstancedBufferAttribute; private off: [number, number][] = []; private box = new THREE.Box3(); private max: number;
  constructor(readonly geo: THREE.InstancedBufferGeometry, mat: THREE.Material, readonly L: Lod, name: string, private kind = -1, private pres: Presence | null = null) {
    const R = Math.ceil(L.out1 / L.size) + 1; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (Math.hypot(i, j) * L.size < L.out1 + L.size) this.off.push([i, j]); this.off.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]); this.max = this.off.length; this.inst = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.inst.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iP', this.inst); geo.instanceCount = 0; this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.name = name;
  }
  update(cam: THREE.Vector3, eye: number, frus: THREE.Frustum, land: Land) {
    const { size: s, in0, out1, up = 1.8 } = this.L; let n = 0; const A = this.inst.array as Float32Array; if (eye < out1) { const ci = Math.floor(cam.x / s), cj = Math.floor(cam.z / s); for (const [a, b] of this.off) { const i = ci + a, j = cj + b, x = i * s, z = j * s; const dx = Math.max(x - cam.x, 0, cam.x - x - s), dz = Math.max(z - cam.z, 0, cam.z - z - s); if (Math.hypot(dx, dz, eye) > out1) continue; const fx = Math.max(Math.abs(x - cam.x), Math.abs(x + s - cam.x)), fz = Math.max(Math.abs(z - cam.z), Math.abs(z + s - cam.z)); if (Math.hypot(fx, fz, eye) < in0) continue; if (this.pres && !this.pres.any(this.kind, x, z, s)) continue; if (s > 40) { land.range(x, z, s, this.box); this.box.max.y += up; } else { const m = 0.4 * s + 0.4, y = land.h(x + s / 2, z + s / 2); this.box.min.set(x - 0.8, y - m, z - 0.8); this.box.max.set(x + s + 0.8, y + m + up, z + s + 0.8); } if (!frus.intersectsBox(this.box)) continue; let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); A[n * 4] = x; A[n * 4 + 1] = z; A[n * 4 + 2] = s; A[n * 4 + 3] = ((h ^ (h >>> 16)) >>> 0) / 4294967296; n++; } }
    this.geo.instanceCount = n; this.mesh.visible = n > 0; if (n) { this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, n * 4); this.inst.needsUpdate = true; }
  }
}
