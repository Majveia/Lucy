import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, rng } from '../core/math';
import { BACK_GLSL } from './back';
import { CUT_GLSL } from './cape';
import type { RiderUniforms } from './glsl';

/** columns of the hem that leave a trail */
export const HEMS = 9;
/**
 * The trail is the hem of the mantle, drawn out. Where the cloth ends its gold threads go on, at the same places, through the air he has crossed:
 * as wide as the hem, tapering to nothing over three board lengths, along the true path of the flight.
 */
export class Trail {
  readonly mesh: THREE.Mesh; private N: number; private d: Float32Array; private tex: THREE.DataTexture; private head = 0; private count = 0; private dist = 0; private last = new THREE.Vector3(); private c = new THREE.Vector3(); private u;
  constructor(ctx: Ctx, R: RiderUniforms) {
    const N = (this.N = ctx.quality.level >= 3 ? 72 : ctx.quality.level >= 1 ? 56 : 40), S = ctx.quality.level >= 2 ? 3 : 2, C = (HEMS - 1) * S; this.d = new Float32Array(N * (HEMS + 1) * 4); this.tex = new THREE.DataTexture(this.d, N, HEMS + 1, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    /** uTr: head, samples, capacity. uWk: length in metres, how much of it is there at this speed, energy */
    this.u = { tTr: { value: this.tex }, uTr: { value: new THREE.Vector4(0, 0, N, 0) }, uWk: { value: new THREE.Vector4(5.8, 0, 0, 0) } };
    const a: number[] = [], ix: number[] = []; for (let i = 0; i < N; i++) for (let c = 0; c <= C; c++) a.push(i, c / C, 0); for (let i = 0; i < N - 1; i++) for (let c = 0; c < C; c++) { const p = i * (C + 1) + c, q = p + C + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); }
    const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderTrail', blend: 'premul', uniforms: { ...R, ...this.u } as any,
      vertex: /* glsl */ `${BACK_GLSL} uniform highp sampler2D tTr; uniform vec4 uTr, uWk; varying vec4 vT; varying vec2 vF;
        /* the ring wraps by hand: % of a negative number is undefined in GLSL */
        int slot(float i){ int k=int(uTr.x+0.5)-int(i+0.5); if(k<0) k+=int(uTr.z+0.5); return k; }
        vec3 pt(int k, float u){ float x=u*${HEMS - 1}.0; int c=int(min(floor(x),${HEMS - 2}.0)); return mix(texelFetch(tTr,ivec2(k,c),0).xyz,texelFetch(tTr,ivec2(k,c+1),0).xyz,x-float(c)); }
        void main(){ vT=vec4(0.0); vF=vec2(0.0); if(uTr.y<2.5||uWk.y<0.004){ gl_Position=vec4(2.0,2.0,2.0,1.0); return; } float i=min(position.x,uTr.y-1.0), u=position.y; int k=slot(i); vec4 q=texelFetch(tTr,ivec2(k,${HEMS}),0), q0=texelFetch(tTr,ivec2(slot(0.0),${HEMS}),0); float beh=max(q0.y-q.y,0.0), l=beh/uWk.x, age=max(uTime-q.x,0.0);
          vec3 P=pt(k,u), C=pt(k,0.5); P=mix(P,C,l>1.0?1.0:0.70*smoothstep(0.05,1.0,l)); float a=min(age,1.6); P+=(l_curl(C*0.055+vec3(u*0.35,-uTime*0.04,0.0))*0.42+l_curl(P*0.21+u)*0.12)*a+vec3(0.0,0.10*a,0.0);
          float cam=distance(P,uCam); vT=vec4(u,l,min(age,9.0),uWk.y*smoothstep(0.7,2.6,cam)*step(position.x,uTr.y-1.5)); vF=vec2(r_noon(),beh); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.0); }`,
      fragment: /* glsl */ `${CUT_GLSL} uniform vec3 uGoldE; uniform vec4 uRide; uniform vec4 uWk; varying vec4 vT; varying vec2 vF;
        void main(){ float u=vT.x, l=vT.y, no=vF.x; if(l>=1.0||vT.w<0.004) discard; float w=max(fwidth(u),1e-6); vec4 hm=r_hem(u,1.0+vF.y*0.16,w);
          /* every thread has its own length; the light runs down it, uneven, never a ruled line; between the threads a breath of silk */
          float reach=0.34+0.66*hm.w, along=smoothstep(1.0,0.10,l/reach), run=l_n2(vec2(vF.y*0.13-uTime*0.35+hm.z*3.0,hm.w),0.0).r, b=0.45+1.1*smoothstep(0.35,0.72,run); float veil=smoothstep(0.42,0.78,l_n2(vec2(u*2.3+3.0,vF.y*0.045-uTime*0.06),0.0).r)*smoothstep(0.0,0.10,u)*smoothstep(1.0,0.90,u);
          float a=(hm.x*along*0.74+veil*0.10*(1.0-l)*(1.0-l))*(1.0-l)*vT.w*(0.78+0.22*uWk.z); if(a<0.002) discard; vec3 col=uGoldE*mix(vec3(1.0,0.86,0.66),vec3(1.0,0.66,0.36),smoothstep(0.0,0.6,l))*b*mix(1.55,0.95,no)*(1.0+0.8*uRide.w+0.3*uBeat.x); gl_FragColor=vec4(col*a,a*mix(0.25,0.95,no)); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'riderTrail';
  }
  /** forget where he was: nothing may hang in the air after an arrival, not even in a picture taken with the clock standing still */
  clear() { this.count = 0; this.u.uTr.value.y = 0; }
  /** wake 0..1, how much of the trail this speed allows, energy */
  shape(wake: number, here: number, energy: number) { this.u.uWk.value.set(0.9 + 4.9 * wake, here, energy, 0); }
  /** `hem` = HEMS world positions from one edge of the hem to the other */
  update(dt: number, time: number, hem: Float32Array) {
    if (dt <= 0) return; const N = this.N, m = (HEMS >> 1) * 3; this.c.set(hem[m], hem[m + 1], hem[m + 2]); const step = this.count ? this.last.distanceTo(this.c) : 0; if (this.count > 1 && step > 60) this.clear();
    if (this.count === 0) { this.last.copy(this.c); this.head = (this.head + 1) % N; this.count = 1; this.put(time, hem, 0); this.head = (this.head + 1) % N; this.count = 2; }
    else if (step > 0.11) { this.dist += step; this.last.copy(this.c); this.head = (this.head + 1) % N; this.count = Math.min(N, this.count + 1); }
    if (this.dist > 5e4) { this.dist -= 5e4; for (let i = 0; i < N; i++) this.d[(HEMS * N + i) * 4 + 1] -= 5e4; }
    this.put(time, hem, this.last.distanceTo(this.c)); this.u.uTr.value.x = this.head; this.u.uTr.value.y = this.count; this.tex.needsUpdate = true;
  }
  private put(time: number, hem: Float32Array, more: number) { const d = this.d, N = this.N; for (let c = 0; c < HEMS; c++) { const o = (c * N + this.head) * 4; d[o] = hem[c * 3]; d[o + 1] = hem[c * 3 + 1]; d[o + 2] = hem[c * 3 + 2]; } const o = (HEMS * N + this.head) * 4; d[o] = time; d[o + 1] = this.dist + more; }
}

/** Fine sparks in a GPU ring buffer: the CPU only writes births. By day the same motes are dust in the sun. */
export class Embers {
  readonly mesh: THREE.Mesh; private n: number; private i = 0; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private r = rng(77); private first = -1; private num = 0;
  constructor(ctx: Ctx, R: RiderUniforms, spark: { value: THREE.Color }) {
    const n = (this.n = Math.round(560 * ctx.quality.density)); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n; this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-100), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderEmbers', blend: 'add', uniforms: { ...R, uSpark: spark } as any,
      vertex: /* glsl */ `${BACK_GLSL} attribute vec4 aA; attribute vec4 aB; varying vec4 vE;
        void main(){ float age=uTime-aA.w, life=0.28+0.95*aB.w*aB.w; if(age<0.0||age>life){ gl_Position=vec4(2.0,2.0,2.0,1.0); vE=vec4(0.0); return; } float k=2.1, x=exp(-k*age); vec3 v=aB.xyz, p=aA.xyz+v*(1.0-x)/k+vec3(0.0,-3.2,0.0)*0.5*age*age; p+=l_curl(aA.xyz*0.13+vec3(0.0,age*0.35,aB.w))*0.9*age*age; vec3 vn=v*x+vec3(0.0,-3.2*age,0.0)-uPlayerVel; float sp=length(vn); vec3 T=vn/max(sp,1e-3); vec3 e=uCam-p; float d=length(e); vec3 s=cross(T,e/max(d,1e-3)); s/=max(length(s),1e-3); float px=2.0*uCamNF.z*d/uRes.y; float w=max(0.0032*(0.5+aB.w),px*0.55); float len=clamp(sp*0.008,0.012,0.26)*(0.4+0.6*(1.0-age/life));
          p+=s*position.x*w-T*position.y*len; float f=1.0-age/life; vE=vec4(position.x,position.y,f*f*min(1.0,0.0040/w+0.25)*smoothstep(0.8,3.2,d),mix(1.0,0.7,r_noon())); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: /* glsl */ `uniform vec3 uSpark; uniform vec3 uGoldE; varying vec4 vE; void main(){ float i=exp(-vE.x*vE.x*3.0)*(1.0-vE.y)*vE.z; if(i<0.002) discard; float gl=length(uGoldE); vec3 c=mix(uGoldE*vec3(1.0,0.80,0.6),vec3(1.0,0.86,0.62)*gl,smoothstep(0.25,0.95,vE.z)); c=mix(c,uSpark*gl,0.25); gl_FragColor=vec4(c*i*2.4*vE.w,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'riderEmbers';
  }
  clear() { (this.a.array as Float32Array).fill(-100); this.a.needsUpdate = true; this.a.clearUpdateRanges(); }
  /** `keep` = share of the rider's velocity the spark inherits */
  emit(count: number, time: number, p: THREE.Vector3, spreadP: number, vel: THREE.Vector3, keep: number, dir: THREE.Vector3, speed: number, cone: number) { const A = this.a.array as Float32Array, B = this.b.array as Float32Array, r = this.r; for (let k = 0; k < count; k++) { const o = this.i * 4; if (this.first < 0) this.first = this.i; this.num++; A[o] = p.x + (r() - 0.5) * spreadP; A[o + 1] = p.y + (r() - 0.5) * spreadP * 0.3; A[o + 2] = p.z + (r() - 0.5) * spreadP; A[o + 3] = time - r() * 0.016; const s = speed * (0.25 + r() * 0.95), q = keep * (0.86 + 0.16 * r()); B[o] = vel.x * q + dir.x * s + (r() - 0.5) * cone; B[o + 1] = vel.y * q + dir.y * s + (r() - 0.3) * cone; B[o + 2] = vel.z * q + dir.z * s + (r() - 0.5) * cone; B[o + 3] = r(); this.i = (this.i + 1) % this.n; } }
  flush() { if (this.num <= 0) return; for (const at of [this.a, this.b]) { at.clearUpdateRanges(); if (this.num < this.n && this.first + this.num <= this.n) at.addUpdateRange(this.first * 4, this.num * 4); at.needsUpdate = true; } this.first = -1; this.num = 0; }
}

/** What ties the board to the ground: its soft shadow by day, and the light of its two channels falling on whatever really lies there, with that surface's own colour and shape. */
export class Contact {
  readonly mesh: THREE.Mesh; private u; private n = new THREE.Vector3(0, 1, 0); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private m = new THREE.Matrix4(); private flash = 0;
  constructor(private ctx: Ctx, R: RiderUniforms, board: { value: THREE.Matrix4 }) {
    const get = (f: () => THREE.Texture | null | undefined) => ({ get value() { return f() ?? null; }, set value(_v: any) {} }), P = () => ctx.pipeline; this.u = { tLinC: get(() => P().lin?.texture), tNVC: get(() => P().gbuf?.textures[1]), tAlbC: get(() => P().gbuf?.textures[2]), uBoardM: board, uInvC: { value: new THREE.Matrix4() }, uCt: { value: new THREE.Vector4() } };
    const mat = fxMaterial(ctx.U, { name: 'riderContact', blend: 'premul', side: THREE.BackSide, depthTest: false, uniforms: { ...R, ...this.u } as any, vertex: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragment: /* glsl */ `${BACK_GLSL} uniform highp sampler2D tLinC, tNVC; uniform sampler2D tAlbC; uniform mat4 uInvC, uBoardM; uniform vec4 uCt; uniform vec3 uGoldE; uniform vec4 uRide;
        void main(){ ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,px,0).r; if(z>1e8) discard; vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; vec3 p=(uInvC*vec4(w,1.0)).xyz; if(abs(p.y)>0.6||abs(p.x)>2.2||abs(p.z)>2.8) discard; float no=r_noon();
          float h=uCt.x, so=0.10+0.42*h; vec2 q=vec2(max(abs(p.x)-0.10,0.0)/so,max(abs(p.z)-0.62,0.0)/(so*1.25)); float side=1.0-smoothstep(0.22,0.55,p.y), sh=exp(-dot(q,q))*uCt.y*(1.0-smoothstep(0.16,0.42,abs(p.y)));
          /* six small lamps under the blade, three on each side */
          vec3 N=l_octDec(texelFetch(tNVC,px,0).xy), al=texelFetch(tAlbC,px,0).rgb; al=max(al*al,vec3(0.02)); vec3 dn=-normalize((uBoardM*vec4(0.0,1.0,0.0,0.0)).xyz); float E=0.0; for(int i=0;i<6;i++){ vec3 o=(uBoardM*vec4(i<3?-0.092:0.092,-0.02,(float(i%3)-1.0)*0.50,1.0)).xyz-w; float r2=dot(o,o)+0.015; vec3 l=o/sqrt(r2); E+=(0.25+0.75*max(dot(N,l),0.0))*max(dot(-l,dn),0.0)/r2; }
          E*=smoothstep(2.2,1.3,abs(p.x))*smoothstep(2.8,1.8,abs(p.z))*side*uCt.y; float r=length(p.xz), ring=exp(-l_sq((r-uCt.w*2.2)/(0.05+0.18*uCt.w)))*uCt.z*side;
          vec3 c=uGoldE*vec3(1.0,1.20,1.50)*(al*E*(0.34+0.30*uRide.x+0.45*uRide.y+0.12*uBeat.x+0.8*uRide.w)*mix(1.0,0.07,no)*0.40+(0.10+al)*ring*0.8*mix(1.0,0.4,no)); gl_FragColor=vec4(c,sh*(0.13+0.25*no)); }` });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 5.6), mat); this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'riderContact';
  }
  land(k: number) { this.flash = Math.max(this.flash, 0.0001); this.u.uCt.value.z = clamp(k); this.u.uCt.value.w = 0; }
  update(dt: number, body: THREE.Vector3, quat: THREE.Quaternion) {
    const g = this.ctx.player.ground, h = g ? body.y - g.y : 1e6, c = this.u.uCt.value; if (this.flash > 0) { this.flash += dt; c.w = this.flash * 1.6; c.z *= Math.exp(-dt * 5.5); if (this.flash > 0.8) { this.flash = 0; c.z = 0; } }
    if (!g || h > 4.5 || h < -0.5) { this.mesh.visible = false; return; } this.mesh.visible = true; this.n.lerp(g.n, dt > 0 ? 0.35 : 0).normalize(); this.z.set(0, 0, 1).applyQuaternion(quat); this.z.addScaledVector(this.n, -this.z.dot(this.n)); if (this.z.lengthSq() < 1e-4) this.z.set(1, 0, 0).addScaledVector(this.n, -this.n.x); this.z.normalize(); this.x.crossVectors(this.n, this.z).normalize(); this.m.makeBasis(this.x, this.n, this.z).setPosition(body.x, g.y, body.z); this.mesh.matrix.copy(this.m); this.mesh.matrixWorldNeedsUpdate = true; this.u.uInvC.value.copy(this.m).invert(); c.x = clamp((h - 0.1) / 1.6, 0, 2.5); c.y = 1 - clamp((h - 1.2) / 3.2);
  }
}
