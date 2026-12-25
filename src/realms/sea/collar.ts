import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { Pass, makeRT } from '../../core/pass';
import { rng, TAU } from '../../core/math';
import { PANO_GLSL, PANO_HEAD, REPACK, type Sky } from './sky';
import type { Leviathan } from './leviathan';

/**
 * The weather she wears: a collar of torn cloud around the standing body and a banner of it streaming away downwind.
 * Every card carries light baked from six sides (tools/sea/clouds.cpp collar), so the moon, the lightning inside and the
 * heart relight it live from wherever the rider looks. Sorted back to front, softened against the body.
 */
const RING = 19, HIGH = 6, TAIL = 9, NC = RING + HIGH + TAIL;
export class Collar {
  mesh!: THREE.Mesh; private C = new Float32Array(NC * 4); private B = new Float32Array(NC * 4); private c = new Float32Array(NC * 5); private h: number[] = []; private ord = new Int32Array(NC); private aC!: THREE.InstancedBufferAttribute; private aB!: THREE.InstancedBufferAttribute; private rts: THREE.WebGLRenderTarget[] = []; private v = new THREE.Vector3(); private w = new THREE.Vector3();
  /** lightning inside the cloud: xyz, strength */ readonly bolt = new THREE.Vector4(0, 100, 0, 0); private next = 3; private born = -9; private R = rng(77); /** 0..1 how much of it has gathered */ amount = 0;
  constructor(private ctx: Ctx, private sky: Sky, private lev: Leviathan) { const R = rng(5); for (let i = 0; i < NC * 5; i++) this.h.push(R()); }
  async load() {
    const { ctx, sky, lev } = this, r = ctx.renderer, t = await new THREE.TextureLoader().loadAsync(ctx.base + 'sea/collar.webp'); t.format = THREE.RedFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace; const im = t.image as any, w = im.width, h = im.height / 8, old = r.getRenderTarget();
    const tex = [4, 0].map(o => { const rt = makeRT(w, h, { type: THREE.UnsignedByteType, mips: true, name: 'sea.collar' + o }), p = new Pass(REPACK.replace('(uK-1-k)', `(uK-1-k+${o})`), { tI: { value: t }, uSz: { value: [w, h] }, uK: { value: 4 }, uD: { value: 1 } }, { name: 'sea.repack2' }); rt.texture.anisotropy = 2; p.render(r, rt); p.dispose(); this.rts.push(rt); return { value: rt.texture }; }); r.setRenderTarget(old); t.dispose();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.aC = new THREE.InstancedBufferAttribute(this.C, 4); this.aB = new THREE.InstancedBufferAttribute(this.B, 4); this.aC.setUsage(THREE.DynamicDrawUsage); this.aB.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aC', this.aC); g.setAttribute('aB', this.aB); g.instanceCount = NC; const pl = ctx.pipeline as any;
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.collar', blend: 'premul', uniforms: { ...sky.pano, uMoonE: sky.uniforms.uMoonE, uLvH: lev.uniforms.uLvH, tCa: tex[0], tCb: tex[1], uBt: { value: this.bolt }, uTa: { value: this.ta }, uTb: { value: this.tb }, tLin: { get value() { return pl.lin?.texture ?? null; }, set value(_v) {} } as any },
      vertex: /* glsl */ `attribute vec4 aC,aB; /* centre, half width | sprite, flip, strength, seed */ varying vec2 vQ; varying vec4 vB; varying vec3 vW,vR,vU; varying float vZ,vS; void main(){ vec3 R=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]), F=normalize(vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2])+vec3(0.0,1e-4,0.0)); R=normalize(vec3(R.x,0.0,R.z)+1e-5); vec3 U=normalize(cross(F,R)); vQ=position.xy; vB=aB; vR=R; vU=U; vS=aC.w; vec3 p=aC.xyz+R*position.x*aC.w+U*position.y*aC.w*0.625; vW=p; vec4 c=projectionMatrix*viewMatrix*vec4(p,1.0); vZ=c.w; gl_Position=aB.z<0.004?vec4(3.0,3.0,0.5,1.0):c; }`,
      fragment: PANO_HEAD + PANO_GLSL + /* glsl */ `uniform sampler2D tCa,tCb,tLin; uniform vec3 uMoonE; uniform vec4 uLvH,uBt,uTa,uTb; varying vec2 vQ; varying vec4 vB; varying vec3 vW,vR,vU; varying float vZ,vS;
/* light from direction l on six baked sides */
float six(vec4 A, vec4 B, vec3 l, vec3 F){ vec3 q=vec3(dot(l,vR)*vB.y,dot(l,vU),dot(l,F)), w=q*q; return (q.x>0.0?A.x:A.y)*w.x+(q.y>0.0?A.z:A.w)*w.y+(q.z>0.0?B.x:B.y)*w.z; }
void main(){ vec2 q=vQ; vec4 nz=texture(tNoise2,q*0.16+vB.w*7.3+vec2(uTime*0.0035,-uTime*0.0021)), n2=texture(tNoise2,q*0.55+vB.w*3.1-vec2(uTime*0.006,uTime*0.004)); q+=(nz.rg-0.5)*0.17+(n2.rg-0.5)*0.055; vec2 e=smoothstep(vec2(1.0),vec2(0.80),abs(q)+(nz.gr-0.5)*0.22); if(e.x*e.y<=0.0) discard; q.x*=vB.y; float id=floor(vB.x+0.5); vec2 uv=(vec2(mod(id,2.0),floor(id*0.5))+0.5+q*0.488)*0.5; float lod=max(log2(vZ*2.0*uCamNF.z/uRes.y*250.0/vS)-0.3,0.0);
  vec4 A=textureLod(tCa,uv,lod), B=textureLod(tCb,uv,lod); float al=B.z*e.x*e.y; if(al<0.004) discard; A*=A; B.xy*=B.xy; float z=texelFetch(tLin,ivec2(gl_FragCoord.xy*vec2(textureSize(tLin,0))/uRes),0).r; al*=clamp((z-vZ-(B.w-0.5)*vS*0.8)/14.0+0.35,0.0,1.0)*vB.z; if(al<0.003) discard;
  vec3 D=normalize(vW-uCam), F=normalize(cross(vU,vR)); F*=sign(dot(F,D)); vec3 M=uMoonD.xyz; float mu=max(dot(D,M),0.0);
  /* the body stands between this cloud and the moon */ vec3 u=uTb.xyz-uTa.xyz, w=vW-uTa.xyz; float b=dot(M,u), cc=dot(u,u), d=dot(M,w), ee=dot(u,w), den=max(cc-b*b,1e-2), s=clamp((ee-b*d)/den,0.0,1.0); vec3 qq=uTa.xyz+u*s; float t=dot(qq-vW,M), sh=t<=0.0?1.0:0.10+0.90*smoothstep(uTa.w*0.72,uTa.w*1.5,length(vW+M*t-qq));
  float li=six(A,B,M,F); vec3 c=uMoonE*li*0.55*(0.45+0.85*li)*(1.0+1.1*pow(mu,10.0))*sh; c+=vec3(0.010,0.019,0.042)*(0.35+A.z)+skyEnv(vec3(0.0,1.0,0.0),5.0).rgb*(0.25+0.9*A.z);
  vec3 h=uLvH.xyz-vW; float l2=dot(h,h); c+=vec3(1.0,0.52,0.20)*uLvH.w*six(A,B,h/sqrt(l2+1.0),F)*1.1/(1.0+l2/900.0); h=uBt.xyz-vW; l2=dot(h,h); c+=vec3(0.72,0.80,1.0)*uBt.w*(six(A,B,h/sqrt(l2+1.0),F)+0.10*B.z)*1.6/(1.0+l2/1100.0);
  gl_FragColor=vec4(c*al,al); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'collar';
  }
  private ta = new THREE.Vector4(); private tb = new THREE.Vector4();
  /** k 0..1: how far it has gathered */
  update(dt: number, k: number) {
    const { ctx, lev, C, B, c, h, v, w, ord } = this, T = ctx.U.uTime.value; this.amount = k; this.mesh.visible = k > 0.004; if (!this.mesh.visible) return; const cam = ctx.camera.position; lev.axis(4, v); this.ta.set(v.x, v.y, v.z, 52); lev.axis(250, w); this.tb.set(w.x, w.y, w.z, 0);
    for (let i = 0; i < NC; i++) { const a = h[i * 5], b = h[i * 5 + 1], d = h[i * 5 + 2], e = h[i * 5 + 3], f = h[i * 5 + 4], ring = i < RING, high = !ring && i < RING + HIGH; let y: number, r: number, an: number, s: number, al = 1, sp = i % 3; const late = Math.min(1, Math.max(0, k * 1.7 - 0.7 * a)), grow = late * late * (3 - 2 * late);
      if (ring) { an = (i + 0.7 * a) / RING * TAU + T * (0.010 + 0.008 * b); y = 66 + 12 * (d - .5) * 2 + 6 * Math.sin(an + 1.2) + 3 * Math.sin(T * 0.11 + a * 9); r = 66 + 28 * e + 26 * (1 - grow); s = 34 + 30 * f; al = 0.62 + 0.36 * b; { const o = Math.cos(an) * this.right.x + Math.sin(an) * this.right.z, q = Math.max(0, o); al *= 1 - 0.92 * Math.min(1, q * 1.25) ** 1.5; s *= 1 + 0.25 * q; } }
      else if (high) { an = (i - RING + a) / HIGH * TAU - T * 0.014; y = 196 + 30 * d; r = 50 + 22 * e; s = 34 + 22 * f; al = 0.40; if (i & 1) sp = 3; }
      else { const q = (i - RING - HIGH + a) / TAIL; an = 0; r = 74 + 360 * q; y = 68 + 24 * (d - .5) + 40 * q; s = 40 + 44 * f; al = 0.90 * (1 - 0.70 * q); if ((i & 3) === 3) sp = 3; }
      lev.axis(y, v); if (ring || high) { v.x += Math.cos(an) * r; v.z += Math.sin(an) * r; } else { /* downwind, away from the moon's side */ v.x += -this.right.x * r + this.fwd.x * 90 * (d - 0.2); v.z += -this.right.z * r + this.fwd.z * 90 * (d - 0.2); } c[i * 5] = v.x; c[i * 5 + 1] = v.y; c[i * 5 + 2] = v.z; c[i * 5 + 3] = s * (0.55 + 0.45 * grow); c[i * 5 + 4] = al * grow; ord[i] = i; void sp; }
    // back to front
    for (let i = 1; i < NC; i++) { const q = ord[i], dq = this.dist(q, cam); let j = i - 1; while (j >= 0 && this.dist(ord[j], cam) < dq) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = q; }
    for (let i = 0; i < NC; i++) { const q = ord[i], o = q * 5, wisp = q >= RING && ((q - RING < HIGH && (q & 1)) || (q >= RING + HIGH && (q & 3) === 3)); C[i * 4] = c[o]; C[i * 4 + 1] = c[o + 1]; C[i * 4 + 2] = c[o + 2]; C[i * 4 + 3] = c[o + 3]; B[i * 4] = wisp ? 3 : q % 3; B[i * 4 + 1] = h[o + 1] < .5 ? -1 : 1; B[i * 4 + 2] = c[o + 4]; B[i * 4 + 3] = h[o]; } this.aC.needsUpdate = this.aB.needsUpdate = true;
    // lightning: two or three strokes, then a rest
    const q = T - this.born; if (dt > 0 && T > this.next) { this.born = T; this.next = T + 3.2 + this.R() * 6; const an = this.R() * TAU; lev.axis(56 + 36 * this.R(), v); this.bolt.x = v.x + Math.cos(an) * 74; this.bolt.y = v.y; this.bolt.z = v.z + Math.sin(an) * 74; } this.bolt.w = q >= 0 && q < 1.6 ? k * 1.5 * Math.exp(-q * 3.4) * (0.45 + 0.55 * Math.sin(q * 41) * Math.sin(q * 23 + 1)) * Math.min(1, q * 30) : 0; if (this.bolt.w < 0) this.bolt.w = 0;
  }
  readonly right = new THREE.Vector3(1, 0, 0); readonly fwd = new THREE.Vector3(0, 0, -1);
  private dist(i: number, p: THREE.Vector3) { const o = i * 5, c = this.c, x = c[o] - p.x, y = c[o + 1] - p.y, z = c[o + 2] - p.z; return x * x + y * y + z * z; }
  dispose() { this.rts.forEach(r => r.dispose()); void this.sky; }
}
