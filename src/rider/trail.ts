import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, rng } from '../core/math';
import { BACK_GLSL } from './back';
import type { RiderUniforms } from './glsl';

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
          vec3 c=uGoldE*vec3(1.0,1.20,1.50)*(al*E*(0.34+0.30*uRide.x+0.45*uRide.y+0.12*uBeat.x+0.8*uRide.w)*mix(1.0,0.24,no)*0.44+(0.10+al)*ring*0.8*mix(1.0,0.4,no)); gl_FragColor=vec4(c,sh*(0.16+0.34*no)); }` });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 5.6), mat); this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'riderContact';
  }
  land(k: number) { this.flash = Math.max(this.flash, 0.0001); this.u.uCt.value.z = clamp(k); this.u.uCt.value.w = 0; }
  update(dt: number, body: THREE.Vector3, quat: THREE.Quaternion) {
    const g = this.ctx.player.ground, h = g ? body.y - g.y : 1e6, c = this.u.uCt.value; if (this.flash > 0) { this.flash += dt; c.w = this.flash * 1.6; c.z *= Math.exp(-dt * 5.5); if (this.flash > 0.8) { this.flash = 0; c.z = 0; } }
    if (!g || h > 4.5 || h < -0.5) { this.mesh.visible = false; return; } this.mesh.visible = true; this.n.lerp(g.n, dt > 0 ? 0.35 : 0).normalize(); this.z.set(0, 0, 1).applyQuaternion(quat); this.z.addScaledVector(this.n, -this.z.dot(this.n)); if (this.z.lengthSq() < 1e-4) this.z.set(1, 0, 0).addScaledVector(this.n, -this.n.x); this.z.normalize(); this.x.crossVectors(this.n, this.z).normalize(); this.m.makeBasis(this.x, this.n, this.z).setPosition(body.x, g.y, body.z); this.mesh.matrix.copy(this.m); this.mesh.matrixWorldNeedsUpdate = true; this.u.uInvC.value.copy(this.m).invert(); c.x = clamp((h - 0.1) / 1.6, 0, 2.5); c.y = 1 - clamp((h - 1.2) / 3.2);
  }
}
