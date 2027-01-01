import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, smooth } from '../core/math';
import { BACK_GLSL } from './back';
import type { RiderUniforms } from './glsl';
import type { GridCloth } from './cloth';

/**
 * What is left of him in the air: three threads, drawn out of the torn hem of the mantle and laid along the way it really took. Four pixels where they leave it, nothing at their end; gold first, then indigo, then night.
 * `wake` (rider.wake) scales them. One strip for all three; the past of the hem lives in a small texture.
 */
const T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
const N = 44, STEP = 0.30, K = 3, /** texels that lie on the cloth, before its end */ H = 9;
export class Threads {
  readonly mesh: THREE.Mesh; private d = new Float32Array((N + 1) * K * 4); /** what is drawn: the same, but it leaves the cloth without a corner */ private out = new Float32Array((N + 1) * K * 4); private tex: THREE.DataTexture; private a = { value: new THREE.Vector4(0, 0, 0, 0) }; private has = false; private on = 0; private p = new THREE.Vector3();
  constructor(private ctx: Ctx, R: RiderUniforms) {
    const t = (this.tex = new THREE.DataTexture(this.out, N + 1, K, THREE.RGBAFormat, THREE.FloatType)); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; const pos: number[] = [], ix: number[] = []; for (let k = 0; k < K; k++) for (let i = 0; i <= N; i++) { pos.push(i, -1, k, i, 1, k); if (i < N) { const b = (k * (N + 1) + i) * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderThreads', blend: 'premul', uniforms: { ...R, tTh: { value: t }, uTh: this.a } as any,
      vertex: /* glsl */ `uniform highp sampler2D tTh; uniform vec4 uTh; varying vec3 vT; void main(){ int i=int(position.x), k=int(position.z), a=max(i-1,0), b=min(i+1,${N}); vec4 P=texelFetch(tTh,ivec2(i,k),0), A=texelFetch(tTh,ivec2(a,k),0), B=texelFetch(tTh,ivec2(b,k),0); vec3 T=B.xyz-A.xyz, e=uCam-P.xyz; float d=max(length(e),1e-3), l=length(T); vec3 s=cross(T,e); s/=max(length(s),1e-6); float f=saturate(P.w/max(uTh.y*(1.0-0.15*position.z),0.1)), px=2.0*uCamNF.z*d/uRes.y, w=px*uRes.y/540.0*mix(2.0,0.20,pow(f,0.7)); w=min(w,0.016); vT=vec3(f,position.y,l>1e-4&&uTh.x>0.0?uTh.x*smoothstep(3.5,8.5,position.x)*smoothstep(0.25,1.6,d)*(1.0-0.32*position.z):0.0); gl_Position=projectionMatrix*viewMatrix*vec4(P.xyz+s*position.y*w,1.0); /* it ends before the picture does */ vec2 n=abs(gl_Position.xy)/max(gl_Position.w,1e-3); vT.z*=smoothstep(0.97,0.66,max(n.x,n.y)); }`,
      fragment: /* glsl */ `${BACK_GLSL} uniform vec3 uGoldE; varying vec3 vT; void main(){ float f=vT.x, c=sqrt(max(0.0,1.0-vT.y*vT.y)), a=vT.z*c*pow(1.0-f,1.25); if(a<0.004) discard; float no=r_noon(), g=length(uGoldE); vec3 gold=vec3(0.92,0.42,0.085)*(0.50+0.28*no)*g, ind=vec3(0.050,0.040,0.24)*(0.60+0.4*no)*g; vec3 col=mix(gold,ind,smoothstep(0.16,0.58,f)); a*=smoothstep(0.0,0.05,f); gl_FragColor=vec4(col*a,a*0.90); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'riderThreads'; this.mesh.visible = false;
  }
  clear() { this.has = false; }
  /** `o` = origin of the cloth in the world */
  update(dt: number, cloth: GridCloth, o: THREE.Vector3, wake: number, speed: number) {
    const { d, p } = this, { nx, ny } = cloth, src = cloth.d, W = N + 1; if (dt <= 0 && this.has) return; const want = wake * smooth(14, 30, speed); this.on += (want - this.on) * (this.has ? 1 - Math.exp(-dt / 0.25) : 1); let S = 0;
    for (let k = 0; k < K; k++) { const i = Math.round((nx - 1) * [0.93, 0.07, 0.50][k]); for (let j = 0; j < H; j++) { const q = ((ny - 1 - (H - j)) * nx + i) * 4, e = (k * W + j) * 4; d[e] = src[q] + o.x; d[e + 1] = src[q + 1] + o.y; d[e + 2] = src[q + 2] + o.z; } const q = ((ny - 1) * nx + i) * 4; p.set(src[q] + o.x, src[q + 1] + o.y, src[q + 2] + o.z); const r = (k * W + H) * 4, W1 = W - H; if (!this.has) for (let j = 0; j < W1; j++) { d[r + j * 4] = p.x; d[r + j * 4 + 1] = p.y; d[r + j * 4 + 2] = p.z; }
      /* texel 1 was laid down when he was STEP metres on; 0 is always the hem itself */ let gap = Math.hypot(p.x - d[r + 4], p.y - d[r + 5], p.z - d[r + 6]); const n = Math.min(W1 - 2, Math.floor(gap / STEP)); if (n > 0) { d.copyWithin(r + (1 + n) * 4, r + 4, r + (W1 - n) * 4); const ox = d[r + (1 + n) * 4], oy = d[r + (1 + n) * 4 + 1], oz = d[r + (1 + n) * 4 + 2]; for (let j = 0; j < n; j++) { const f = ((n - j) * STEP) / gap; d[r + (1 + j) * 4] = ox + (p.x - ox) * f; d[r + (1 + j) * 4 + 1] = oy + (p.y - oy) * f; d[r + (1 + j) * 4 + 2] = oz + (p.z - oz) * f; } } d[r] = p.x; d[r + 1] = p.y; d[r + 2] = p.z;
      let s = 0; const r0 = k * W * 4; d[r0 + 3] = 0; for (let j = 1; j < W; j++) { const a = r0 + j * 4; s += Math.hypot(d[a] - d[a - 4], d[a + 1] - d[a - 3], d[a + 2] - d[a - 2]); d[a + 3] = s; } S = Math.max(S, s); gap = 0; }
    const O = this.out; O.set(d);
    /* they swim: at ninety metres a second his way is a ruler, a thread never is. Long slow waves run down each of them, wider and wider, every one in its own time */
    for (let k = 0; k < K; k++) { const a = (k * W + H) * 4, b = (k * W + H + 14) * 4; T.set(d[b] - d[a], d[b + 1] - d[a + 1], d[b + 2] - d[a + 2]); if (T.lengthSq() < 1e-4) continue; T.normalize(); A.set(-T.z, 0, T.x); if (A.lengthSq() < 1e-3) A.set(1, 0, 0); A.normalize(); B.crossVectors(T, A); const t = this.ctx.time, h0 = d[a + 3], f = k * 2.3 + 0.6; for (let j = H - 2; j < W; j++) { const e = (k * W + j) * 4, q = Math.max(0, d[e + 3] - h0 + 0.5), m = Math.min(0.55, 0.085 * Math.pow(q, 1.35)), x = m * (Math.sin(q * 1.35 + f - t * 2.1) + 0.45 * Math.sin(q * 2.9 + f * 1.7 - t * 3.6)), y = m * 0.75 * (Math.cos(q * 1.1 + f * 1.3 - t * 1.7) + 0.4 * Math.sin(q * 2.5 - f - t * 3.1)); O[e] += A.x * x + B.x * y; O[e + 1] += A.y * x + B.y * y; O[e + 2] += A.z * x + B.z * y; } }
    for (let k = 0; k < K; k++) for (let it = 0; it < 14; it++) { const lo = 2, hi = H + 16; for (let j = lo + (it & 1); j < hi; j += 1) { const e = (k * W + j) * 4, w = 0.5 * Math.min(1, (j - lo + 1) / 4, (hi - j) / 5); for (let c = 0; c < 3; c++) O[e + c] += ((O[e - 4 + c] + O[e + 4 + c]) * 0.5 - O[e + c]) * w; } }
    this.has = true; this.a.value.set(clamp(this.on), Math.min(S, 3.0 + 0.012 * speed), 0, 0); this.mesh.visible = this.on > 0.01; this.tex.needsUpdate = true; void this.ctx;
  }
}
