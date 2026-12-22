import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, rng } from '../core/math';
import type { RiderUniforms } from './glsl';

/** Ribbons of light torn from the tail: two silk strands that face the camera and a veil between them. */
export class Trail {
  readonly mesh: THREE.Mesh; private N: number; private d: Float32Array; private tex: THREE.DataTexture; private head = 0; private count = 0; private acc = 0; private dist = 0; private last = new THREE.Vector3(); private u;
  constructor(ctx: Ctx, R: RiderUniforms, spark: { value: THREE.Color }) {
    const N = (this.N = ctx.quality.level >= 3 ? 176 : ctx.quality.level >= 1 ? 128 : 80); this.d = new Float32Array(N * 3 * 4); this.tex = new THREE.DataTexture(this.d, N, 3, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.u = { tTr: { value: this.tex }, uTr: { value: new THREE.Vector4(0, 0, N, 3.0) }, uSpark: spark };
    const a: number[] = [], ix: number[] = []; for (let k = 0; k < 3; k++) { const C = k === 2 ? 1 : 2, o = a.length / 3; for (let i = 0; i < N; i++) for (let c = 0; c <= C; c++) a.push(i, (c / C) * 2 - 1, k); for (let i = 0; i < N - 1; i++) for (let c = 0; c < C; c++) { const p = o + i * (C + 1) + c, q = p + C + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); } }
    const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderTrail', blend: 'add', uniforms: { ...R, ...this.u } as any,
      vertex: /* glsl */ `uniform highp sampler2D tTr; uniform vec4 uTr; varying vec4 vT; varying vec2 vS; varying float vFade;
        ivec2 at(float i, int r){ int n=int(uTr.z); int k=int(uTr.x)-int(i); return ivec2(((k%n)+n)%n,r); }
        void smp(float i, out vec3 L, out vec3 R, out vec3 U, out float t, out float en, out float ds){ i=clamp(i,0.0,max(uTr.y-1.0,0.0)); vec4 a=texelFetch(tTr,at(i,0),0), b=texelFetch(tTr,at(i,1),0), c=texelFetch(tTr,at(i,2),0); L=a.xyz; t=a.w; R=b.xyz; en=b.w; U=c.xyz; ds=c.w; }
        vec3 smoke(vec3 p, float a){ float k=pow(a,1.35); return (l_curl(p*0.021+vec3(0.0,-uTime*0.012,0.0))*1.25+l_curl(p*0.083)*0.42)*k*0.62+vec3(0.0,0.16*a,0.0); }
        void main(){ float i=position.x; vec3 L,R,U,L1,R1,U1,L2,R2,U2; float t,en,ds,q; smp(i,L,R,U,t,en,ds); smp(i-1.0,L1,R1,U1,q,q,q); smp(i+1.0,L2,R2,U2,q,q,q); float age=max(uTime-t,0.0), life=age/uTr.w; int k=int(position.z+0.5);
          vec3 A=k==0?L:R, A1=k==0?L1:R1, A2=k==0?L2:R2; vec3 P; float W=1.0;
          if(k<2){ P=A+smoke(A+float(k)*17.0,age); vec3 T=A1-A2; T/=max(length(T),1e-4); vec3 v=uCam-P; vec3 s=cross(T,v); s/=max(length(s),1e-4); W=0.026+(0.055+0.34*en)*pow(age,0.62); P+=s*W*position.y; }
          else { float f=position.y*0.5+0.5; P=mix(L,R,f)+smoke(mix(L,R,f)+9.0,age)*0.8; vec3 sp=R-L; P+=sp*(f-0.5)*(0.25+1.7*en)*age; }
          float cam=distance(P,uCam); vFade=smoothstep(1.3,5.2,cam)*step(i,uTr.y-1.5); vT=vec4(age,life,en,ds); vS=vec2(position.y,float(k)); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.0); }`,
      fragment: /* glsl */ `uniform vec3 uSpark; uniform vec3 uGoldE; uniform vec4 uRide; varying vec4 vT; varying vec2 vS; varying float vFade;
        void main(){ float a=vT.x, l=vT.y, en=vT.z, m=vT.w, s=vS.x; if(l>=1.0||vFade<=0.0) discard; float I=0.0; float n=l_n2(vec2(m*0.013,s*0.11+a*0.05),0.0).r;
          if(vS.y<1.5){ float sp=smoothstep(0.02,0.55,a); for(int k=0;k<4;k++){ float f=float(k); float c=sp*(0.62*sin(m*(0.16+0.07*f)+f*2.1+vS.y*3.0+a*(0.8+0.5*f))+0.30*(l_n2(vec2(m*0.021+f*0.37,a*0.10+f*0.21),0.0).r-0.5)*2.0); float w=mix(0.30,0.055+0.05*f,sp)*(1.0+0.7*a); I+=exp(-l_sq((s-c)/w))*(0.62-0.11*f); } I+=0.16*exp(-s*s*2.6); I*=1.0-smoothstep(0.72,1.0,abs(s)); }
          else { float r=l_n2(vec2(m*0.018,s*0.22+0.4),0.0).g; I=0.085*smoothstep(0.25,0.75,n)*(0.4+0.9*r)*(1.0-s*s)*(0.4+1.6*en); }
          float env=(exp(-a*8.0)*1.25+exp(-a*1.55)*0.62)*(1.0-smoothstep(0.55,1.0,l)); vec3 g=uGoldE*0.95; float gl=length(uGoldE); vec3 c=mix(g,uSpark*gl*0.85,smoothstep(0.10,1.25,a)); c=mix(c,vec3(1.0,0.86,0.66)*gl*1.1,exp(-a*13.0)*0.55); float pw=(0.12+0.88*smoothstep(0.03,0.6,uRide.x))*(0.65+0.75*en+0.35*uBeat.x*exp(-a*3.0)); gl_FragColor=vec4(c*I*env*pw*vFade,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'riderTrail';
  }
  clear() { this.count = 0; this.acc = 1; }
  update(dt: number, time: number, L: THREE.Vector3, R: THREE.Vector3, up: THREE.Vector3, energy: number) {
    if (dt <= 0) return; const N = this.N; this.acc += dt; const step = this.last.distanceTo(L); if (this.count > 1 && step > 60) this.clear();
    if (this.count === 0 || this.acc > 1 / 52) { if (this.count > 0) this.dist += this.last.distanceTo(L); this.head = (this.head + 1) % N; this.count = Math.min(N, this.count + 1); this.acc = 0; this.last.copy(L); if (this.count === 1) { this.put(time, L, R, up, energy); this.head = (this.head + 1) % N; this.count = 2; } }
    this.put(time, L, R, up, energy); this.u.uTr.value.x = this.head; this.u.uTr.value.y = this.count; this.tex.needsUpdate = true;
  }
  private put(time: number, L: THREE.Vector3, R: THREE.Vector3, up: THREE.Vector3, e: number) { const d = this.d, N = this.N; let o = this.head * 4; d[o] = L.x; d[o + 1] = L.y; d[o + 2] = L.z; d[o + 3] = time; o += N * 4; d[o] = R.x; d[o + 1] = R.y; d[o + 2] = R.z; d[o + 3] = e; o += N * 4; d[o] = up.x; d[o + 1] = up.y; d[o + 2] = up.z; d[o + 3] = this.dist + this.last.distanceTo(L); }
}

/** Fine sparks in a GPU ring buffer: the CPU only writes births. */
export class Embers {
  readonly mesh: THREE.Mesh; private n: number; private i = 0; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private r = rng(77); private first = -1; private num = 0;
  constructor(ctx: Ctx, R: RiderUniforms, spark: { value: THREE.Color }) {
    const n = (this.n = Math.round(560 * ctx.quality.density)); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n; this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-100), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderEmbers', blend: 'add', uniforms: { ...R, uSpark: spark } as any,
      vertex: /* glsl */ `attribute vec4 aA; attribute vec4 aB; varying vec3 vE;
        void main(){ float age=uTime-aA.w, life=0.28+0.95*aB.w*aB.w; if(age<0.0||age>life){ gl_Position=vec4(2.0,2.0,2.0,1.0); vE=vec3(0.0); return; } float k=2.1, x=exp(-k*age); vec3 v=aB.xyz, p=aA.xyz+v*(1.0-x)/k+vec3(0.0,-3.2,0.0)*0.5*age*age; p+=l_curl(aA.xyz*0.13+vec3(0.0,age*0.35,aB.w))*0.9*age*age; vec3 vn=v*x+vec3(0.0,-3.2*age,0.0)-uPlayerVel; float sp=length(vn); vec3 T=vn/max(sp,1e-3); vec3 e=uCam-p; float d=length(e); vec3 s=cross(T,e/max(d,1e-3)); s/=max(length(s),1e-3); float px=2.0*uCamNF.z*d/uRes.y; float w=max(0.0032*(0.5+aB.w),px*0.55); float len=clamp(sp*0.011,0.012,0.42)*(0.4+0.6*(1.0-age/life));
          p+=s*position.x*w-T*position.y*len; float f=1.0-age/life; vE=vec3(position.x,position.y,f*f*min(1.0,0.0040/w+0.25)*smoothstep(0.5,2.5,d)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: /* glsl */ `uniform vec3 uSpark; uniform vec3 uGoldE; varying vec3 vE; void main(){ float i=exp(-vE.x*vE.x*3.0)*(1.0-vE.y)*vE.z; if(i<0.002) discard; float gl=length(uGoldE); vec3 c=mix(uGoldE*vec3(1.0,0.75,0.5),vec3(1.0,0.86,0.62)*gl,smoothstep(0.25,0.95,vE.z)); c=mix(c,uSpark*gl,0.25); gl_FragColor=vec4(c*i*2.6,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'riderEmbers';
  }
  clear() { (this.a.array as Float32Array).fill(-100); this.a.needsUpdate = true; this.a.clearUpdateRanges(); }
  /** `keep` = share of the rider's velocity the spark inherits */
  emit(count: number, time: number, p: THREE.Vector3, spreadP: number, vel: THREE.Vector3, keep: number, dir: THREE.Vector3, speed: number, cone: number) { const A = this.a.array as Float32Array, B = this.b.array as Float32Array, r = this.r; for (let k = 0; k < count; k++) { const o = this.i * 4; if (this.first < 0) this.first = this.i; this.num++; A[o] = p.x + (r() - 0.5) * spreadP; A[o + 1] = p.y + (r() - 0.5) * spreadP * 0.3; A[o + 2] = p.z + (r() - 0.5) * spreadP; A[o + 3] = time - r() * 0.016; const s = speed * (0.25 + r() * 0.95), q = keep * (0.86 + 0.16 * r()); B[o] = vel.x * q + dir.x * s + (r() - 0.5) * cone; B[o + 1] = vel.y * q + dir.y * s + (r() - 0.3) * cone; B[o + 2] = vel.z * q + dir.z * s + (r() - 0.5) * cone; B[o + 3] = r(); this.i = (this.i + 1) % this.n; } }
  flush() { if (this.num <= 0) return; for (const at of [this.a, this.b]) { at.clearUpdateRanges(); if (this.num < this.n && this.first + this.num <= this.n) at.addUpdateRange(this.first * 4, this.num * 4); at.needsUpdate = true; } this.first = -1; this.num = 0; }
}

/** Shadow and glow under the board, projected onto whatever is really there. */
export class Contact {
  readonly mesh: THREE.Mesh; private u; private n = new THREE.Vector3(0, 1, 0); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private m = new THREE.Matrix4(); private flash = 0;
  constructor(private ctx: Ctx, R: RiderUniforms) {
    const lin = { get value() { return ctx.pipeline.lin?.texture ?? null; }, set value(_v) {} }; this.u = { tLinC: lin, uInvC: { value: new THREE.Matrix4() }, uCt: { value: new THREE.Vector4() } };
    const mat = fxMaterial(ctx.U, { name: 'riderContact', blend: 'premul', side: THREE.BackSide, depthTest: false, uniforms: { ...R, ...this.u } as any, vertex: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragment: /* glsl */ `uniform highp sampler2D tLinC; uniform mat4 uInvC; uniform vec4 uCt; uniform vec3 uGoldE; uniform vec4 uRide; uniform float uDay;
        void main(){ vec2 uv=gl_FragCoord.xy/uRes; float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; vec3 w=(uInvView*vec4(l_viewFromLin(uv,z,uProjInv),1.0)).xyz; vec3 p=(uInvC*vec4(w,1.0)).xyz; if(abs(p.y)>0.5||abs(p.x)>1.5||abs(p.z)>1.9) discard; float h=uCt.x; float so=0.10+0.42*h; vec2 q=vec2(max(abs(p.x)-0.10,0.0)/so,max(abs(p.z)-0.62,0.0)/(so*1.25)); float sh=exp(-dot(q,q))*uCt.y; float side=1.0-smoothstep(0.16,0.42,abs(p.y));
          vec2 g=vec2(p.x/(0.16+0.55*h),p.z/(0.70+0.40*h)); float gl=exp(-dot(g,g)); float ch=exp(-l_sq((abs(p.x)-0.092)/(0.05+0.20*h)))*exp(-l_sq(p.z/(0.62+0.2*h))); float r=length(p.xz); float ring=exp(-l_sq((r-uCt.w*2.2)/(0.05+0.18*uCt.w)))*uCt.z; vec3 c=uGoldE*((gl*0.10+ch*0.10)*(0.35+0.65*uRide.x+0.8*uRide.y+0.4*uBeat.x)*(1.0-0.55*uDay)+ring*0.55)*uCt.y*side; gl_FragColor=vec4(c,sh*0.55*side*(0.25+0.75*uDay)); }` });
    mat.blendSrcAlpha = THREE.ZeroFactor; this.mesh = new THREE.Mesh(new THREE.BoxGeometry(3, 1, 3.8), mat); this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'riderContact';
  }
  land(k: number) { this.flash = Math.max(this.flash, 0.0001); this.u.uCt.value.z = clamp(k); this.u.uCt.value.w = 0; }
  update(dt: number, body: THREE.Vector3, quat: THREE.Quaternion) {
    const g = this.ctx.player.ground, h = g ? body.y - g.y : 1e6, c = this.u.uCt.value; if (this.flash > 0) { this.flash += dt; c.w = this.flash * 1.6; c.z *= Math.exp(-dt * 5.5); if (this.flash > 0.8) { this.flash = 0; c.z = 0; } }
    if (!g || h > 4.5 || h < -0.5) { this.mesh.visible = false; return; } this.mesh.visible = true; this.n.lerp(g.n, dt > 0 ? 0.35 : 0).normalize(); this.z.set(0, 0, 1).applyQuaternion(quat); this.z.addScaledVector(this.n, -this.z.dot(this.n)); if (this.z.lengthSq() < 1e-4) this.z.set(1, 0, 0).addScaledVector(this.n, -this.n.x); this.z.normalize(); this.x.crossVectors(this.n, this.z).normalize(); this.m.makeBasis(this.x, this.n, this.z).setPosition(body.x, g.y, body.z); this.mesh.matrix.copy(this.m); this.mesh.matrixWorldNeedsUpdate = true; this.u.uInvC.value.copy(this.m).invert(); c.x = clamp((h - 0.1) / 1.6, 0, 2.5); c.y = 1 - clamp((h - 1.2) / 3.2);
  }
}
