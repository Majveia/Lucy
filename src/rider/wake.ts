import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, rng, smooth } from '../core/math';
import { BACK_GLSL } from './back';
import type { RiderUniforms } from './glsl';
import type { GridCloth } from './cloth';
import type { Earth } from './trail';

/**
 * What is left of him: the stroke goes on in light. The stars of the lining come off at the thin end of the mantle and drift away behind it, first in one line, then wider, and are gone after four times his height;
 * under them one ribbon of white gold, as wide as the board where it leaves its tail. It is light that LIES there: on the ground he really rode over, in its colour and relief, soft, broken, drifting a little to both sides;
 * half of it is gone after one length of his body, all of it after four, and none of it ever comes near the lens. Where he leaps nothing is laid down. No threads, no glitter, no rod in the air.
 * Both follow the way that hem and tail really took (`past`). `wake` (rider.wake) scales them. One mesh, two draw calls.
 */
const N = 34, STEP = 0.30, /** places that lie on the cloth, before its end */ H = 7, W = N + H, LONG = 8.4, STARS = 260;
const A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(), P = new THREE.Vector3(), X = new THREE.Vector3();
export class Wake {
  readonly mesh: THREE.Mesh; /** hem, tail of the board: x y z and metres from the start */ private past = [new Float32Array(W * 4), new Float32Array(W * 4)]; /** the board's own right hand at each place, and how much light was laid down there */ private side = new Float32Array(W * 4); private way = 0;
  private pos: THREE.BufferAttribute; private dat: THREE.BufferAttribute; private rgt: THREE.BufferAttribute; private has = false; private on = 0; private run = 0; private dice: Float32Array; private ix0: number;
  constructor(private ctx: Ctx, R: RiderUniforms, G: { tLinC: any; tNVC: any; tAlbC: any }) {
    const r = rng(41), S = (this.ix0 = W * 3), n = S + STARS * 4; this.dice = Float32Array.from({ length: STARS * 5 }, () => r()); const ix: number[] = []; for (let i = 0; i < W - 1; i++) for (let k = 0; k < 2; k++) { const a = i * 3 + k; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); } for (let i = 0; i < STARS; i++) { const a = S + i * 4; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute; this.dat = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute; this.rgt = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute; g.setAttribute('aS', this.rgt); g.setAttribute('position', this.pos); g.setAttribute('aD', this.dat); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    /* aD: of the ribbon: across -1..1, share of its length, strength, -1; of a star: corner x, corner y, strength, 10 + warmth 0 2 4 + size .0 .1 .2. Group 0 is the ribbon, 1 the stars */
    /* two small shaders, not one with a fork in it: a star must not pay for the ground the ribbon reads */
    const own = { ...R, tLinC: G.tLinC, tNVC: G.tNVC, tAlbC: G.tAlbC } as any, seen = 'varying vec4 vD; varying vec3 vW; varying float vZ;', stars = fxMaterial(ctx.U, { name: 'riderStars', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...R } as any,
      vertex: /* glsl */ `attribute vec4 aD; varying vec4 vD; void main(){ vec3 p=position, f=p-uCam; float d=max(length(f),0.05), px=2.0*uCamNF.z*d/uRes.y; vD=aD; vD.z*=smoothstep(0.9,2.2,d); if(vD.z<0.012){ /* what gives no light is not drawn */ gl_Position=vec4(2.0,2.0,2.0,1.0); return; }
        /* three sizes: dust, stars, and a few that lead; never under a pixel, never over a fingertip */ float k=fract(aD.w)*10.0, w=max(0.0044,px*0.74)*(k<1.0?1.0:k<2.0?1.55:2.5); f/=d; vec3 r=normalize(cross(f,vec3(0.0,1.0,0.0))+vec3(1e-4,0.0,0.0)), u=cross(r,f); gl_Position=projectionMatrix*viewMatrix*vec4(p+(r*aD.x+u*aD.y)*w*2.0,1.0); }`,
      fragment: /* glsl */ `${BACK_GLSL} varying vec4 vD; void main(){ float r=dot(vD.xy,vD.xy)*4.0, i=(exp(-r*3.4)+0.05*exp(-r*0.9))*vD.z*smoothstep(4.0,2.4,r); if(i<0.003) discard; gl_FragColor=vec4(mix(vec3(0.86,0.90,1.0),vec3(1.0,0.78,0.48),floor(vD.w-10.0)*0.25)*i*mix(1.3,3.2,r_noon()),min(1.0,i)*0.30); }` });
    const ribbon = fxMaterial(ctx.U, { name: 'riderRibbon', blend: 'premul', side: THREE.DoubleSide, uniforms: own,
      vertex: /* glsl */ `attribute vec4 aD; attribute vec3 aS; ${seen} void main(){ float d=max(distance(position,uCam),0.05); vD=aD; /* out before it comes near the lens */ vD.z*=smoothstep(2.4,5.2,d); vW=position+aS*aD.x*0.30*mix(1.0,0.45,aD.y); vec4 v=viewMatrix*vec4(vW,1.0); vZ=-v.z; gl_Position=projectionMatrix*v; }`,
      fragment: /* glsl */ `${BACK_GLSL} uniform highp sampler2D tLinC, tNVC; uniform sampler2D tAlbC; uniform vec4 uRide; ${seen} void main(){ float no=r_noon();
        float f=saturate(vD.y), q=f*${LONG.toFixed(1)}, x=vD.x; float s=vD.z*exp(-q*0.34)*(1.0-f)*smoothstep(0.0,0.16,q); if(s<0.004) discard;
        /* what lies under it: the light takes its colour and its relief, and where nothing lies there is next to none */ ivec2 px=ivec2(gl_FragCoord.xy); float gap=texelFetch(tLinC,px,0).r-vZ, lies=1.0-smoothstep(0.35,2.2,gap); vec3 al=texelFetch(tAlbC,px,0).rgb; al*=al; vec3 N=l_octDec(texelFetch(tNVC,px,0).xy), T=normalize(uCam-vW); float turn=0.35+0.65*saturate(dot(N,normalize(vec3(-T.x,0.55,-T.z))));
        /* broken: first a sheet, then patches, then crumbs, each fixed to its place */ vec4 a=l_n2(vW.xz*0.37,0.0), b=l_n2(vW.xz*1.9+0.3,0.0); float n=0.55*a.g+0.45*b.r, th=mix(0.20,0.74,pow(f,0.55)), br=smoothstep(th-0.10,th+0.20,n+0.12*(1.0-abs(x))); float soft=exp(-3.4*x*x)*(1.0-l_sq(x*x));
        vec3 c=mix(vec3(1.0,0.60,0.25),vec3(1.0,0.84,0.56),exp(-q*0.9)); vec3 L=c*s*soft*mix(0.25,1.0,br)*(1.0+1.2*uRide.w)*mix(0.85,1.5,no)*(lies*(al*1.9+0.055)*turn+0.035); gl_FragColor=vec4(L,0.0); }` });
    g.addGroup(0, (W - 1) * 12, 0); g.addGroup((W - 1) * 12, STARS * 6, 1);
    this.mesh = new THREE.Mesh(g, [ribbon, stars]); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'riderWake'; this.mesh.visible = false;
  }
  private lit = 0;
  clear() { this.has = false; }
  /** he has moved on: place H is the source itself, place H + 1 was laid down when it was STEP metres away */
  private lay(k: number, p: THREE.Vector3) {
    const d = this.past[k], r = H * 4; if (!this.has) for (let j = H; j < W; j++) p.toArray(d, j * 4); const gap = Math.hypot(p.x - d[r + 4], p.y - d[r + 5], p.z - d[r + 6]), n = Math.min(N - 2, Math.floor(gap / STEP));
    if (n > 0) { d.copyWithin(r + (1 + n) * 4, r + 4, (W - n) * 4); if (k) this.side.copyWithin((H + 1 + n) * 4, (H + 1) * 4, (W - n) * 4); const o = r + (1 + n) * 4, ox = d[o], oy = d[o + 1], oz = d[o + 2]; for (let j = 0; j < n; j++) { const f = ((n - j) * STEP) / gap, e = r + (1 + j) * 4; d[e] = ox + (p.x - ox) * f; d[e + 1] = oy + (p.y - oy) * f; d[e + 2] = oz + (p.z - oz) * f; if (k) { X.toArray(this.side, (H + 1 + j) * 4); this.side[(H + 1 + j) * 4 + 3] = this.lit; } } } p.toArray(d, r); if (k) { X.toArray(this.side, H * 4); this.side[H * 4 + 3] = this.lit; }
  }
  private measure(d: Float32Array, from: number) { let s = 0; for (let j = from; j < W; j++) { const a = j * 4; if (j > from) s += Math.hypot(d[a] - d[a - 4], d[a + 1] - d[a - 3], d[a + 2] - d[a - 2]); d[a + 3] = s; } return s; }
  /** `o` = origin of the cloth in the world, `board` = where the blade is, `up` his own, `g` the ground under `body` */
  update(dt: number, cloth: GridCloth, o: THREE.Vector3, board: THREE.Matrix4, up: THREE.Vector3, g: Earth, body: THREE.Vector3, wake: number, speed: number) {
    if (dt <= 0 && this.has) return; const { nx, ny } = cloth, src = cloth.d, [hem, tail] = this.past, t = this.ctx.time, mid = nx >> 1; this.on += (wake * smooth(7, 20, speed) - this.on) * (this.has ? 1 - Math.exp(-dt / 0.25) : 1); this.run += dt * (2.6 + 0.085 * speed);
    for (let j = 0; j <= H; j++) { const q = ((ny - 1 - (H - j)) * nx + mid) * 4; P.set(src[q] + o.x, src[q + 1] + o.y, src[q + 2] + o.z); if (j < H) P.toArray(hem, j * 4); } this.lay(0, P);
    /* the ribbon lies on the ground below the tail, flat, whatever he leans; in empty space it hangs at the blade, a breath of it */
    const U = g.on ? g.n : up; X.set(1, 0, 0).transformDirection(board); X.addScaledVector(U, -X.dot(U)); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize(); P.set(0, -0.05, 0.97).applyMatrix4(board); let high = 0; if (g.on) { high = (P.x - body.x) * U.x + (P.y - g.y) * U.y + (P.z - body.z) * U.z; P.addScaledVector(U, -high + (g.kind === 'grass' ? 0.13 : 0.03)); } this.lit = g.on ? 1 - smooth(0.35, 1.1, high) : 0.55;
    if (this.has) this.way += Math.hypot(P.x - tail[H * 4], P.y - tail[H * 4 + 1], P.z - tail[H * 4 + 2]); this.lay(1, P); this.has = true;
    const S = this.measure(hem, 0), S1 = this.measure(tail, H), pos = this.pos.array as Float32Array, D = this.dat.array as Float32Array, R = this.rgt.array as Float32Array, on = clamp(this.on), h0 = hem[H * 4 + 3], s = this.side; /* never longer than what he has really ridden */ const ridden = smooth(0.3, 2.5, S1);
    for (let j = 0; j < W; j++) { const i = Math.max(H, j), e = i * 4, q = tail[e + 3], f = clamp(q / LONG), at = this.way - q, drift = Math.min(0.30, 0.045 * q) * (Math.sin(at * 0.83) + 0.5 * Math.sin(at * 1.9 + 1)), end = q >= S1 - 1e-3 && j > H ? 0 : 1; for (let k = 0; k < 3; k++) { const v = j * 3 + k; for (let c = 0; c < 3; c++) { pos[v * 3 + c] = tail[e + c] + s[e + c] * drift; R[v * 3 + c] = s[e + c]; } D[v * 4] = k - 1; D[v * 4 + 1] = f; D[v * 4 + 2] = j < H ? 0 : on * ridden * s[e + 3] * end; D[v * 4 + 3] = -1; } }
    /* the stars: each has its own place in the stream, its own size and its own way out of the line */
    for (let i = 0; i < STARS; i++) { const a = this.dice[i * 5], b = this.dice[i * 5 + 1], c = this.dice[i * 5 + 2], g = this.dice[i * 5 + 3], h = this.dice[i * 5 + 4]; let f = a + (this.run * (0.75 + 0.5 * b)) / LONG; f -= Math.floor(f); const q = f * f * 0.30 * LONG + f * 0.70 * LONG, s = q + h0 * 0.10;
      if (s < h0) { /* still on the lining: somewhere across it, never in a row */ const y = ny - 1 - H + H * (s / h0), y0 = Math.min(ny - 2, Math.floor(y)), ky = y - y0, x = (0.10 + 0.80 * g) * (nx - 1), x0 = Math.min(nx - 2, Math.floor(x)), kx = x - x0, m = (y0 * nx + x0) * 4, n = m + nx * 4, at = (e: number) => (src[m + e] * (1 - kx) + src[m + 4 + e] * kx) * (1 - ky) + (src[n + e] * (1 - kx) + src[n + 4 + e] * kx) * ky; P.set(at(0) + o.x, at(1) + o.y, at(2) + o.z); }
      else { let j = H - 1; while (j < W - 2 && hem[j * 4 + 7] < s) j++; const e = j * 4, l = hem[e + 7] - hem[e + 3], k = l > 1e-5 ? clamp((s - hem[e + 3]) / l) : 0; P.set(hem[e] + (hem[e + 4] - hem[e]) * k, hem[e + 1] + (hem[e + 5] - hem[e + 1]) * k, hem[e + 2] + (hem[e + 6] - hem[e + 2]) * k); T.set(hem[e + 4] - hem[e], hem[e + 5] - hem[e + 1], hem[e + 6] - hem[e + 2]); if (T.lengthSq() < 1e-8) T.set(0, 0, 1); T.normalize(); A.set(-T.z, 0, T.x); if (A.lengthSq() < 1e-3) A.set(1, 0, 0); A.normalize(); B.crossVectors(T, A);
        const out = s - h0, wave = Math.min(0.42, 0.10 * out), an = c * 6.2832 + out * 0.35, rad = (0.02 + 0.20 * Math.min(1, out) + 0.10 * out) * Math.sqrt(g); P.addScaledVector(A, Math.cos(an) * rad + wave * 0.5 * Math.cos(out * 0.95 - t * 2.3)).addScaledVector(B, Math.sin(an) * rad * 0.8 - wave * Math.sin(out * 1.15 - t * 2.9 + 0.4)); }
      const z = h < 0.62 ? 0 : h < 0.92 ? 1 : 2, tw = 0.82 + 0.18 * Math.sin(t * (2 + 5 * c) + g * 40), I = on * [0.62, 1.10, 1.95][z] * tw * smooth(0, 0.12, f) * Math.pow(1 - f, 1.9) * (s < S - 0.05 ? 1 : 0); for (let y = 0; y < 4; y++) { const v = this.ix0 + i * 4 + y; P.toArray(pos, v * 3); D[v * 4] = y & 1 ? 1 : -1; D[v * 4 + 1] = y & 2 ? 1 : -1; D[v * 4 + 2] = I; D[v * 4 + 3] = 10 + (c > 0.60 ? 4 : c > 0.35 ? 2 : 0) + 0.05 + 0.1 * z; } }
    this.pos.needsUpdate = this.dat.needsUpdate = this.rgt.needsUpdate = true; this.mesh.visible = this.on > 0.01;
  }
}
