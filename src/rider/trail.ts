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
    const n = (this.n = Math.round(900 * ctx.quality.density)); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = n; this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-100), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderEmbers', blend: 'add', uniforms: { ...R, uSpark: spark } as any,
      vertex: /* glsl */ `${BACK_GLSL} attribute vec4 aA; attribute vec4 aB; varying vec4 vE;
        void main(){ bool star=aB.w>1.5; float rn=star?aB.w-2.0:aB.w; float age=uTime-aA.w, life=star?0.7+1.7*rn:0.28+0.95*rn*rn; if(age<0.0||age>life){ gl_Position=vec4(2.0,2.0,2.0,1.0); vE=vec4(0.0); return; } float k=2.1, x=exp(-k*age); vec3 v=aB.xyz, p=aA.xyz+v*(1.0-x)/k+vec3(0.0,-3.2,0.0)*0.5*age*age; if(star) p=aA.xyz+v*(1.0-x)/k; p+=l_curl(aA.xyz*0.13+vec3(0.0,age*0.35,rn))*(star?0.10*age:0.9*age*age); vec3 vn=v*x+vec3(0.0,-3.2*age,0.0)-uPlayerVel; float sp=length(vn); vec3 T=vn/max(sp,1e-3); vec3 e=uCam-p; float d=length(e); vec3 s=cross(T,e/max(d,1e-3)); s/=max(length(s),1e-3); float px=2.0*uCamNF.z*d/uRes.y; float w=max(0.0032*(0.5+aB.w),px*0.55); float len=clamp(sp*0.008,0.012,0.26)*(0.4+0.6*(1.0-age/life));
          float f=1.0-age/life; if(star){ float m=pow(rn,5.0); w=max(0.0040+0.0080*m,px*(0.80+0.9*m)); vec3 rr=normalize(cross(uCam-p,vec3(0.0,1.0,0.0))+vec3(1e-4)), uu=normalize(cross(rr,uCam-p)); p+=(rr*position.x+uu*(position.y*2.0-1.0))*w*1.7; float tw=0.55+0.45*sin(uTime*(5.0+9.0*rn)+rn*77.0); vE=vec4(position.x*1.7,-1.0-(position.y*2.0-1.0)*0.85,(0.25+1.9*m)*f*tw*smoothstep(0.0,0.10,age)*min(1.0,l_sq(0.0085/w)+0.12)*smoothstep(0.5,2.0,d),mix(1.0,1.8,r_noon())); }
          else { p+=s*position.x*w-T*position.y*len; vE=vec4(position.x,position.y,f*f*min(1.0,0.0040/w+0.25)*smoothstep(0.8,3.2,d),mix(1.0,0.7,r_noon())); } gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragment: /* glsl */ `uniform vec3 uSpark; uniform vec3 uGoldE; varying vec4 vE; void main(){ float gl=length(uGoldE); if(vE.y<-0.001){ vec2 q=vec2(vE.x,(vE.y+1.0)*2.0); float r=dot(q,q), i=(exp(-r*2.6)+0.10*exp(-r*0.7))*vE.z; if(i<0.002) discard; gl_FragColor=vec4(mix(vec3(0.62,0.72,1.0),vec3(1.0,0.86,0.62),step(1.15,vE.z)*0.7)*gl*i*4.2*vE.w,0.0); return; } float i=exp(-vE.x*vE.x*3.0)*(1.0-vE.y)*vE.z; if(i<0.002) discard; vec3 c=mix(uGoldE*vec3(1.0,0.80,0.6),vec3(1.0,0.86,0.62)*gl,smoothstep(0.25,0.95,vE.z)); c=mix(c,uSpark*gl,0.25); gl_FragColor=vec4(c*i*2.4*vE.w,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'riderEmbers';
  }
  clear() { (this.a.array as Float32Array).fill(-100); this.a.needsUpdate = true; this.a.clearUpdateRanges(); }
  /** `keep` = share of the rider's velocity the spark inherits */
  emit(count: number, time: number, p: THREE.Vector3, spreadP: number, vel: THREE.Vector3, keep: number, dir: THREE.Vector3, speed: number, cone: number, star = false) { const A = this.a.array as Float32Array, B = this.b.array as Float32Array, r = this.r; for (let k = 0; k < count; k++) { const o = this.i * 4; if (this.first < 0) this.first = this.i; this.num++; A[o] = p.x + (r() - 0.5) * spreadP; A[o + 1] = p.y + (r() - 0.5) * spreadP * 0.3; A[o + 2] = p.z + (r() - 0.5) * spreadP; A[o + 3] = time - r() * 0.016; const s = speed * (0.25 + r() * 0.95), q = keep * (0.86 + 0.16 * r()); B[o] = vel.x * q + dir.x * s + (r() - 0.5) * cone; B[o + 1] = vel.y * q + dir.y * s + (r() - 0.3) * cone; B[o + 2] = vel.z * q + dir.z * s + (r() - 0.5) * cone; B[o + 3] = r() * 0.999 + (star ? 2 : 0); this.i = (this.i + 1) % this.n; } }
  flush() { if (this.num <= 0) return; for (const at of [this.a, this.b]) { at.clearUpdateRanges(); if (this.num < this.n && this.first + this.num <= this.n) at.addUpdateRange(this.first * 4, this.num * 4); at.needsUpdate = true; } this.first = -1; this.num = 0; }
}

/** the ground under him as he sees it: on or not, height, normal, matter, how high above it he flies */
export interface Earth { on: boolean; y: number; n: THREE.Vector3; kind: string; h: number }
/** What ties the board to the ground: its soft shadow by day, and the light of its two channels falling on whatever really lies there, with that surface's own colour and shape. */
export class Contact {
  readonly mesh: THREE.Mesh; private u; private n = new THREE.Vector3(0, 1, 0); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private m = new THREE.Matrix4(); private flash = 0;
  constructor(private ctx: Ctx, R: RiderUniforms, board: { value: THREE.Matrix4 }) {
    const get = (f: () => THREE.Texture | null | undefined) => ({ get value() { return f() ?? null; }, set value(_v: any) {} }), P = () => ctx.pipeline; this.u = { tLinC: get(() => P().lin?.texture), tNVC: get(() => P().gbuf?.textures[1]), tAlbC: get(() => P().gbuf?.textures[2]), uBoardM: board, uInvC: { value: new THREE.Matrix4() }, uCt: { value: new THREE.Vector4() }, /** his way behind the board: slip, curvature (1/m), load of the rail -1 left .. 1 right, matter: 0 sand 1 water 2 grass 3 stone */ uCv: { value: new THREE.Vector4() }, uC: { value: this.m }, /** speed, metres travelled, strength of the fan, bank */ uFan: { value: new THREE.Vector4() } };
    const mat = fxMaterial(ctx.U, { name: 'riderContact', blend: 'premul', side: THREE.BackSide, depthTest: false, uniforms: { ...R, ...this.u } as any, vertex: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragment: /* glsl */ `${BACK_GLSL} uniform highp sampler2D tLinC, tNVC; uniform sampler2D tAlbC; uniform mat4 uInvC, uBoardM; uniform vec4 uCt, uCv, uFan; uniform vec3 uGoldE; uniform vec4 uRide;
        void main(){ ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,px,0).r; if(z>1e8) discard; vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; vec3 p=(uInvC*vec4(w,1.0)).xyz; if(abs(p.y)>0.6||abs(p.x)>2.2||abs(p.z)>2.8) discard; float no=r_noon();
          /* the shadow of the board: a hard core where its rail almost touches, soft where the other rail stands high, a wide breath around both */
          float h=uCt.x*1.6+0.10, side=1.0-smoothstep(0.22,0.55,p.y), sg=uCv.z<0.0?-1.0:1.0, bk=min(abs(uFan.w),1.25), hb=0.215*sqrt(max(0.0,1.0-l_sq(p.z/0.98)))*cos(bk), x=p.x*sg, H=max(0.015,h-0.05-clamp(x,-hb,hb)*tan(bk)*0.85), so=0.014+0.42*H;
          float core=(1.0-smoothstep(-0.5*so,so,abs(x)-hb))*(1.0-smoothstep(0.98-so,0.98+so,abs(p.z)))/(1.0+l_sq(H/0.42)); float w0=0.16+0.42*h; vec2 q=vec2(max(abs(p.x)-0.10,0.0)/w0,max(abs(p.z)-0.66,0.0)/(w0*1.2)); float up=1.0-smoothstep(0.16,0.42,abs(p.y)); float sh=1.0-(1.0-core*mix(0.62,0.80,no))*(1.0-exp(-dot(q,q))*(0.20+0.18*no)/(1.0+l_sq(h/0.9))); sh*=uCt.y*up;
          /* the groove his rail leaves: it follows the way he really took. Its far lip catches the light, the near one is dark */
          float zb=p.z+0.30, load=abs(uCv.z), xg=uCv.x*p.z+0.5*uCv.y*p.z*p.z+sg*0.165*smoothstep(0.08,0.45,load)*cos(bk), gw=0.030+0.022*load, gd=(p.x-xg)/gw, gs=(uCv.w<0.5?1.0:uCv.w<1.5?0.0:uCv.w<2.5?0.55:0.40)*smoothstep(0.0,0.35,zb)*smoothstep(2.78,1.5,p.z)*(1.0-smoothstep(0.10,0.45,uCt.x))*(0.45+0.55*load)*up*uCt.y;
          float slope=2.0*gd*exp(-gd*gd)-0.85*(abs(gd)-1.9)*exp(-l_sq((abs(gd)-1.9)/0.8))*sign(gd); vec3 Lc=mat3(uInvC)*uSunDir; float sun=smoothstep(0.02,0.4,dot(uSunCol,vec3(0.3333))), rel=-slope*Lc.x/max(Lc.y,0.22)*sun; vec2 suv=gl_FragCoord.xy/uRes; vec3 lit=r_back(suv,1.0); float dark=gs*(0.52*exp(-gd*gd*1.3)+0.30*clamp(-rel,0.0,1.6)), lip=gs*clamp(rel,0.0,1.5)*0.42; sh=1.0-(1.0-sh)*(1.0-min(dark,0.8));
          /* six small lamps under the blade, three on each side */
          vec3 N=l_octDec(texelFetch(tNVC,px,0).xy), al=texelFetch(tAlbC,px,0).rgb; al=max(al*al,vec3(0.02)); vec3 dn=-normalize((uBoardM*vec4(0.0,1.0,0.0,0.0)).xyz); float E=0.0; for(int i=0;i<6;i++){ vec3 o=(uBoardM*vec4(i<3?-0.092:0.092,-0.055,(float(i%3)-1.0)*0.50,1.0)).xyz-w; float r2=dot(o,o)+0.015; vec3 l=o/sqrt(r2); E+=(0.25+0.75*max(dot(N,l),0.0))*max(dot(-l,dn),0.0)/r2; }
          E*=smoothstep(2.2,1.3,abs(p.x))*smoothstep(2.8,1.8,abs(p.z))*side*uCt.y*mix(1.0,exp(-uCt.x*2.6),no); float r=length(p.xz), ring=exp(-l_sq((r-uCt.w*2.2)/(0.05+0.18*uCt.w)))*uCt.z*side;
          vec3 c=uGoldE*vec3(1.0,1.20,1.50)*(al*E*(0.34+0.30*uRide.x+0.45*uRide.y+0.12*uBeat.x+0.8*uRide.w)*mix(1.0,0.16,no)*0.44+(0.10+al)*ring*0.8*mix(1.0,0.4,no))+lit*lip; gl_FragColor=vec4(c,clamp(sh,0.0,0.9)); }` });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 5.6), mat); this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'riderContact'; this.fan = this.makeFan(ctx, R);
  }
  /**
   * Matter answers at the loaded rail: a sheet thrown outwards that hangs in the air while he is already further on, torn into fingers by its own speed. Three leaves of it, steeper and flatter.
   * Its colour is that of the ground as it is lit right there, brighter where the light of the place shines through it; water throws foam.
   */
  readonly fan: THREE.Mesh;
  private makeFan(ctx: Ctx, R: RiderUniforms) {
    const A = 30, B = 9, pos: number[] = [], ix: number[] = []; for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) pos.push(i / A, j / B, 0); for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j; ix.push(a, a + 1, a + B + 1, a + 1, a + B + 2, a + B + 1); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.instanceCount = 4; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const m = fxMaterial(ctx.U, { name: 'riderFan', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...R, ...this.u } as any,
      vertex: /* glsl */ `${BACK_GLSL} uniform mat4 uC; uniform vec4 uCv, uFan; varying vec4 vF; varying vec3 vG, vL;
        void main(){ float a=position.x, b=position.y, id=float(gl_InstanceID), sg=uCv.z<0.0?-1.0:1.0, v=max(uFan.x,7.0), s=a*a*(1.6+0.115*v), z=-0.34+0.06*id+s, tau=s/v, push=(5.0+0.19*v)*(0.30+0.70*uFan.z)*(1.0-0.13*id), lift=0.42+0.17*id; float q=uFan.y-s; float n=l_n2(vec2(q*0.23+id*0.31,0.17+id*0.23),0.0).r;
          float o=b*push*tau*(0.75+0.5*n), y=b*push*lift*tau*(0.6+0.8*n)-5.6*tau*tau*(0.4+0.6*b); vec3 p=vec3(uCv.x*z+0.5*uCv.y*z*z*step(0.0,z)+sg*(0.165*cos(min(abs(uFan.w),1.25))+o),max(y,0.0)+0.012,z);
          vec3 w=(uC*vec4(p,1.0)).xyz; vF=vec4(s,b,q,id); vec4 c0=uPrevViewProj*(uC*vec4(sg*0.35,0.0,0.4,1.0)); vec2 uv=clamp(c0.xy/max(c0.w,0.1)*0.5+0.5-vec2(0.0,0.10),vec2(0.05),vec2(0.95)); /* a little below: there is ground, never sky */ vG=r_back(uv,1.6); vec4 K=texelFetch(tKey,ivec2(0),0); vL=texelFetch(tKey,ivec2(1,0),0).rgb*min(1.30*pow(K.z+1.0e-5,0.31),1.30); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`,
      fragment: /* glsl */ `uniform vec4 uCv, uFan; varying vec4 vF; varying vec3 vG, vL;
        void main(){ float s=vF.x, b=vF.y, q=vF.z, id=vF.w, tau=s/max(uFan.x,7.0); vec4 n=l_n2(vec2(q*0.62+id*0.37,b*0.13-tau*0.6+id*0.21),0.0), f=l_n2(vec2(q*2.9+id*0.11,b*0.95+0.4*id),0.0);
          float finger=smoothstep(0.30,0.74,n.r+0.25*(f.r-0.5)+0.16*(1.0-b)), d=finger*pow(max(1.0-b,0.0),0.75)*smoothstep(0.0,0.18,s)*exp(-tau*7.5)*smoothstep(1.0,0.80,s/(1.6+0.115*max(uFan.x,7.0))); d*=0.55+0.9*f.g; float a=clamp(d*uFan.z*(uCv.w<1.5?0.95:0.50),0.0,0.92); if(a<0.004) discard;
          float lum=dot(vG,vec3(0.3,0.5,0.2)); vec3 c=uCv.w>0.5&&uCv.w<1.5?vL*0.55+vG*0.6:vG*(1.05+0.55*b)+vG/max(lum,0.02)*dot(vL,vec3(0.3333))*0.20; gl_FragColor=vec4(c*a,a); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'riderFan'; return mesh;
  }
  private yaw = 0; private run = 0; private load = 0; private curve = 0; private v = new THREE.Vector3();
  land(k: number) { this.flash = Math.max(this.flash, 0.0001); this.u.uCt.value.z = clamp(k); this.u.uCt.value.w = 0; }
  update(dt: number, body: THREE.Vector3, quat: THREE.Quaternion, g: Earth) {
    const h = g.on ? body.y - g.y : 1e6, c = this.u.uCt.value; if (this.flash > 0) { this.flash += dt; c.w = this.flash * 1.6; c.z *= Math.exp(-dt * 5.5); if (this.flash > 0.8) { this.flash = 0; c.z = 0; } }
    if (!g.on || h > 4.5 || h < -0.5) { this.mesh.visible = this.fan.visible = false; this.load = 0; return; } this.mesh.visible = true; this.n.lerp(g.n, dt > 0 ? 0.35 : 0).normalize(); this.z.set(0, 0, 1).applyQuaternion(quat); this.z.addScaledVector(this.n, -this.z.dot(this.n)); if (this.z.lengthSq() < 1e-4) this.z.set(1, 0, 0).addScaledVector(this.n, -this.n.x); this.z.normalize(); this.x.crossVectors(this.n, this.z).normalize(); this.m.makeBasis(this.x, this.n, this.z).setPosition(body.x, g.y, body.z); this.mesh.matrix.copy(this.m); this.mesh.matrixWorldNeedsUpdate = true; this.u.uInvC.value.copy(this.m).invert(); c.x = clamp((h - 0.1) / 1.6, 0, 2.5); c.y = 1 - clamp((h - 1.2) / 3.2);
    /* how he passes over it */
    const pl = this.ctx.player, V = this.v.copy(pl.vel), w = this.u.uCv.value, F = this.u.uFan.value, fx = V.dot(this.x), fz = V.dot(this.z), yaw = Math.atan2(V.x, -V.z); if (dt > 0) { let d = yaw - this.yaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; this.yaw = yaw; const k = Math.min(1, dt * 9); this.curve += (clamp(pl.speed > 4 ? d / dt / pl.speed : 0, -0.14, 0.14) - this.curve) * k; this.run = (this.run + pl.speed * dt) % 997; this.load += (clamp(pl.bank * 0.9 + pl.carve * 0.35, -1, 1) - this.load) * Math.min(1, dt * 12); }
    w.x = pl.speed > 3 && fz < -1 ? clamp(fx / fz, -0.5, 0.5) : 0; w.y = this.curve; w.z = this.load; w.w = g.kind === 'water' ? 1 : g.kind === 'grass' ? 2 : g.kind === 'stone' ? 3 : 0; const touch = pl.mode === 'ride' ? 1 - clamp((h - 0.30) / 0.35) : 0; F.x = pl.speed; F.y = this.run; F.z = touch * clamp((pl.speed - 5) / 14) * clamp(0.16 + 1.05 * Math.max(0, Math.abs(this.load) - 0.18) + 0.45 * clamp(pl.surge)) * (w.w === 3 ? 0 : w.w === 1 ? 0.6 : 1); F.w = pl.bank; this.fan.visible = F.z > 0.02;
  }
}
