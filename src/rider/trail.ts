import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { fxMaterial } from '../core/scene-kit';
import { clamp, rng } from '../core/math';
import { BACK_GLSL } from './back';
import type { RiderUniforms } from './glsl';

/**
 * The wake: on black, silk threads of light torn from the two tips of the tail; by day only air that is still turning, with dust in it.
 * It opens within two metres, thins out towards the lens instead of running through it, and ends in sparks.
 */
export class Trail {
  readonly mesh: THREE.Mesh; private N: number; private d: Float32Array; private tex: THREE.DataTexture; private head = 0; private count = 0; private acc = 0; private dist = 0; private last = new THREE.Vector3(); private u;
  constructor(ctx: Ctx, R: RiderUniforms, spark: { value: THREE.Color }) {
    const N = (this.N = ctx.quality.level >= 3 ? 176 : ctx.quality.level >= 1 ? 128 : 80); this.d = new Float32Array(N * 3 * 4); this.tex = new THREE.DataTexture(this.d, N, 3, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    /** uTr: head, samples, capacity, seconds it lives. uWk: length 0..1, seconds of the stub that always stays, distance of the rider from the lens */
    this.u = { tTr: { value: this.tex }, uTr: { value: new THREE.Vector4(0, 0, N, 3.0) }, uWk: { value: new THREE.Vector4(1, 0.05, 6, 0) }, uSpark: spark };
    const a: number[] = [], ix: number[] = []; for (let k = 0; k < 3; k++) { const C = k === 2 ? 1 : 2, o = a.length / 3; for (let i = 0; i < N; i++) for (let c = 0; c <= C; c++) a.push(i, (c / C) * 2 - 1, k); for (let i = 0; i < N - 1; i++) for (let c = 0; c < C; c++) { const p = o + i * (C + 1) + c, q = p + C + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); } }
    const g = new THREE.BufferGeometry(); g.setIndex(ix); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderTrail', blend: 'premul', uniforms: { ...R, ...this.u } as any,
      vertex: /* glsl */ `${BACK_GLSL} uniform highp sampler2D tTr; uniform vec4 uTr, uWk; varying vec4 vT; varying vec4 vS; varying vec4 vB; varying vec2 vG;
        /* the ring wraps by hand: % of a negative number is undefined in GLSL and once drew two bars across the meadow */ ivec2 at(float i, int r){ int k=int(uTr.x+0.5)-int(i+0.5); if(k<0) k+=int(uTr.z+0.5); return ivec2(k,r); }
        void smp(float i, out vec3 L, out vec3 R, out vec3 U, out float t, out float en, out float ds){ i=clamp(i,0.0,max(uTr.y-1.0,0.0)); vec4 a=texelFetch(tTr,at(i,0),0), b=texelFetch(tTr,at(i,1),0), c=texelFetch(tTr,at(i,2),0); L=a.xyz; t=a.w; R=b.xyz; en=b.w; U=c.xyz; ds=c.w; }
        vec3 smoke(vec3 p, float a){ float k=pow(a,1.35); return (l_curl(p*0.021+vec3(0.0,-uTime*0.012,0.0))*1.25+l_curl(p*0.083)*0.42)*k*0.62+vec3(0.0,0.16*a,0.0); }
        void main(){ if(uTr.y<2.5){ gl_Position=vec4(2.0,2.0,2.0,1.0); vT=vec4(0.0); vS=vec4(0.0); vB=vec4(0.0); vG=vec2(0.0); return; } float i=min(position.x,uTr.y-1.0);
          vec3 L,R,U,L1,R1,U1,L2,R2,U2; float t,en,ds,q,d0; smp(0.0,L1,R1,U1,q,q,d0); smp(i,L,R,U,t,en,ds); smp(i-1.0,L1,R1,U1,q,q,q); smp(i+1.0,L2,R2,U2,q,q,q);
          float age=max(uTime-t,0.0), T=max(uTr.w*0.5*uWk.x,uWk.y), life=age/T; float op=1.0-exp(-max(d0-ds,0.0)/1.05); int k=int(position.z+0.5); vec3 P, sp=R-L;
          float cam=distance(k==0?L:R,uCam), near=smoothstep(0.56,0.92,cam/max(uWk.z,1.0)), fade=near*(1.0-smoothstep(0.30,1.0,life))*step(position.x,uTr.y-1.5); float px=2.0*uCamNF.z*cam/uRes.y, thin=1.0;
          if(k<2){ float fk=float(k), bh=max(d0-ds,0.0); vec3 A1=mix(L1,R1,0.5), A2=mix(L2,R2,0.5); vec3 T3=A1-A2; T3/=max(length(T3),1e-4);
            /* what the tips of a wing leave behind: two vortices, turning against each other, that part in a V and curl up */
            vec3 X=sp/max(length(sp),1e-4), A=k==0?L:R; float sg=k==0?-1.0:1.0, th=sg*(bh*4.4-uTime*6.5)+fk*1.9; P=A+X*(sg*(0.46*(1.0-exp(-bh/2.2))*(1.0+0.6*en)+0.22*age))+(X*cos(th)+U*sin(th))*op*(0.030+0.035*bh/(1.0+bh)); P+=smoke(P+fk*17.0,age); vec3 v=uCam-P; vec3 s=cross(T3,v); s/=max(length(s),1e-4); float W=0.004+op*op*(0.170+0.06*en)+0.20*op*pow(age,0.7), W1=max(W,px*1.6); thin=px/W1; fade*=mix(1.0,0.55,op); P+=s*W1*position.y*step(0.004,fade); }
          else { float f=fade>0.004?position.y*0.5+0.5:0.5; P=mix(L,R,f)+smoke(mix(L,R,f)+9.0,age)*0.8+sp*(f-0.5)*(0.25+1.7*en)*age; }
          vT=vec4(age,op,en,t); vG=vec2(d0-ds,px); vS=vec4(position.y,float(k),fade,thin); vB=vec4(r_back(vec2(0.5,0.42),4.5),r_noon()); gl_Position=projectionMatrix*viewMatrix*vec4(P,1.0); }`,
      fragment: /* glsl */ `uniform vec3 uSpark; uniform vec3 uGoldE; uniform vec4 uRide; varying vec4 vT; varying vec4 vS; varying vec4 vB; varying vec2 vG;
        void main(){ float a=vT.x, op=vT.y, en=vT.z, tb=vT.w, s=vS.x; if(vS.z<0.004) discard; float I=0.0, D=0.0, e2=1.0-s*s;
          if(vS.y<1.5){ /* one fine thread leaves the tip, splits into three, each with its own path and its own breaks, and two that are hardly there */ for(int k=0;k<5;k++){ float f=float(k); float fl=l_n2(vec2(tb*0.55+f*0.37,0.21+f*0.17+vS.y*0.4),0.0).r, br=l_n2(vec2(vG.x*0.33-uTime*0.35+f*0.29,0.13+f*0.071+vS.y*0.5),0.0).r; float c=0.78*sin(f*2.09+0.5+vG.x*(0.9+0.45*f)-uTime*(2.3+0.9*f)+vS.y*3.0)+0.16*(fl*2.0-1.0); float w0=0.030+0.014*f, w=max(w0,vS.w*1.2); I+=exp(-l_sq((s-c)/w))*mix(1.0,smoothstep(0.38,0.60,br)*1.4,op)*w0/w*(k<3?1.0:0.45); } /* threads one can see are crisp; from afar they melt into a soft band whose edge is never drawn */ I*=e2*1.3*(1.0+2.8*smoothstep(0.0065,0.0150,vG.y))*mix(1.0,0.62,op); float n=l_n2(vec2(tb*0.9+vS.y*0.3,s*0.22+0.5),0.0).r, n2=l_n2(vec2(tb*2.7,s*0.6+vS.y*0.5),0.0).g; D=smoothstep(0.30,0.78,n*0.7+n2*0.4)*op*e2*e2; }
          else { float n=l_n2(vec2(tb*0.8,s*0.22+0.4),0.0).g; I=0.11*smoothstep(0.35,0.80,n)*e2*op; D=0.55*smoothstep(0.32,0.80,n)*e2*op; }
          I=1.0-exp(-1.1*I);
          float pw=smoothstep(0.02,0.5,uRide.x)*(0.66+0.20*uBeat.x*exp(-a*3.0)), env=mix(1.0,0.50,op)*exp(-a*3.4)*vS.z; float gl=length(uGoldE); vec3 c=mix(mix(vec3(1.0,0.86,0.66)*gl*0.85,uGoldE,smoothstep(0.0,0.35,op)),uSpark*gl*0.8,smoothstep(0.25,1.2,op*0.55+a));
          float al=saturate(D*vS.z*pw*exp(-a*2.2)*0.42)*vB.w; vec3 dust=vB.rgb*1.22+uSunCol*0.012; gl_FragColor=vec4(c*I*env*pw*0.52*(1.0-0.94*vB.w)+dust*al,al); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'riderTrail';
  }
  /** forget where he was: nothing may hang in the air after an arrival, not even in a picture taken with the clock standing still */
  clear() { this.count = 0; this.acc = 1; this.u.uTr.value.y = 0; }
  /** wake 0..1, speed, distance to the lens */
  shape(wake: number, speed: number, lens: number) { const w = this.u.uWk.value; w.x = wake; w.y = 0.9 / Math.max(speed, 1.5); w.z = lens; }
  update(dt: number, time: number, L: THREE.Vector3, R: THREE.Vector3, up: THREE.Vector3, energy: number) {
    if (dt <= 0) return; const N = this.N; this.acc += dt; const step = this.last.distanceTo(L); if (this.count > 1 && step > 60) this.clear();
    if (this.count === 0 || this.acc > 1 / 52) { if (this.count > 0) this.dist += this.last.distanceTo(L); this.head = (this.head + 1) % N; this.count = Math.min(N, this.count + 1); this.acc = 0; this.last.copy(L); if (this.count === 1) { this.put(time, L, R, up, energy); this.head = (this.head + 1) % N; this.count = 2; } }
    this.put(time, L, R, up, energy); this.u.uTr.value.x = this.head; this.u.uTr.value.y = this.count; this.tex.needsUpdate = true;
  }
  private put(time: number, L: THREE.Vector3, R: THREE.Vector3, up: THREE.Vector3, e: number) { const d = this.d, N = this.N; let o = this.head * 4; d[o] = L.x; d[o + 1] = L.y; d[o + 2] = L.z; d[o + 3] = time; o += N * 4; d[o] = R.x; d[o + 1] = R.y; d[o + 2] = R.z; d[o + 3] = e; o += N * 4; d[o] = up.x; d[o + 1] = up.y; d[o + 2] = up.z; d[o + 3] = this.dist + this.last.distanceTo(L); }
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
