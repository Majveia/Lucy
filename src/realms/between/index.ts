import * as THREE from 'three';
import { Realm, type CineState, type RealmId, type TransitRealm } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { clamp, damp, lerp, smooth, TAU } from '../../core/math';
import { T_GLSL } from '../../play/fx/glsl';
import { floodOf, glowOf, vignette } from '../../play/fx/vignettes';
import { MOTIF_GLSL, WORLDS } from './motifs';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** radius of the tube, height of the board, how far ahead it straightens, length of the straight part, seconds before it may end */
const TR = 9, HOVER = 0.7, AHEAD = 170, STRAIGHT = 320, LEAST = 3.5;
/** bends: amplitude and length of two waves, sideways and up */
const BX = [54, 150, 12, 64], BY = [34, 131, 8, 57];
interface Frame { c: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }
const frame = (): Frame => ({ c: V(), t: V(), n: V(), b: V() });
const f = (x: number) => x.toFixed(4);

/** the centre line, the same in every shader and in the ride */
const CURVE = /* glsl */ `
uniform vec4 uPh,uStr,uSt;  /* phases; place and slope where the straight part begins; (start of it, bend left, s of the end, opening 0..1) */
uniform vec4 uRide;         /* rider: metres, angle; lens: metres, angle */
void frameAt(float s, out vec3 C, out vec3 T, out vec3 N, out vec3 B){ vec4 a=s/vec4(${f(BX[1])},${f(BX[3])},${f(BY[1])},${f(BY[3])})+uPh; const vec4 A=vec4(${f(BX[0])},${f(BX[2])},${f(BY[0])},${f(BY[2])}), D=vec4(${f(BX[0] / BX[1])},${f(BX[2] / BX[3])},${f(BY[0] / BY[1])},${f(BY[2] / BY[3])}); vec4 p=A*sin(a), q=D*cos(a); vec2 c=vec2(p.x+p.y,p.z+p.w), d=vec2(q.x+q.y,q.z+q.w); if(s>uSt.x){ c=mix(uStr.xy+uStr.zw*(s-uSt.x),c,uSt.y); d=mix(uStr.zw,d,uSt.y); } C=vec3(c,-s); T=normalize(vec3(d,-1.0)); N=normalize(cross(T,vec3(0.0,1.0,0.0))); B=cross(N,T); }
float radiusAt(float s){ return ${f(TR)}*(1.0+1.05*l_sq(smoothstep(uSt.z-80.0,uSt.z,s))*step(0.001,uSt.w)); }
`;
const PAL = 'uniform vec3 uCA[3],uCB[3]; uniform vec2 uFront; float worldAt(float s){ return smoothstep(0.0,1.0,(s-uFront.x)/uFront.y); }';

/** The Between: a tube woven from light. The rider surfs its wall while the next world is made behind it. */
export default class Between extends Realm implements TransitRealm {
  readonly id = 'between' as const; ready = 0; done = false; readonly exitColor = new THREE.Color(1, 0.8, 0.55);
  private u = { uPh: { value: new THREE.Vector4() }, uStr: { value: new THREE.Vector4() }, uSt: { value: new THREE.Vector4(1e6, 1, 1e6, 0) }, uRide: { value: new THREE.Vector4() }, uWk: { value: new THREE.Vector2() }, uCA: { value: [V(), V(), V()] }, uCB: { value: [V(), V(), V()] }, uFront: { value: new THREE.Vector2(1e6, 1) }, uRg: { value: new THREE.Vector4() }, uEndC: { value: V() }, uEnd: { value: new THREE.Vector4(1e6, 1, 0, 0) }, uKeep: { value: 0 } };
  private key = new THREE.DirectionalLight(0xffffff, 1.6); private env: EnvBaker | null = null; private end!: THREE.Mesh; private star!: THREE.Mesh; private ends = new Map<RealmId, THREE.ShaderMaterial>(); private from: RealmId = 'test'; private to: RealmId = 'deep';
  // the ride
  private s = 0; private th = 0; private om = 0; private v = 160; private t = 0; private leap = 0; private leapDir = 1; private cth = 0; private lag = 0; private h = 0; private opened = -1; private song = 0; private fr = frame(); private fl = frame(); private fa = frame(); private last = V(); private lastV = V(); private hit = { y: 0, n: V(), kind: 'light' as const }; private held = false; private g0 = V(); private g1 = V(); private r0 = V(); private u0 = V(); private U0 = V();

  async build() {
    const { ctx } = this, U = ctx.U, lv = ctx.quality.level, dn = ctx.quality.density, u = this.u as any;
    this.look = defaultLook({ exposure: 1, contrast: 1.04, saturation: 1.06, bloom: 0.10, bloomScatter: 0.70, halation: 0.30, vignette: 0.30, aberration: 0.45, motionBlur: 0.22, ao: 0, gi: 0, ssr: 0 });
    this.physics = { ...this.physics, gravity: 0, cruise: 160, surge: 250, hover: HOVER, radius: 1e9 }; this.near = 0.12; this.far = 2500;

    // ---- the wall: a grid that travels with the lens over a wall that stands still
    { const A = lv >= 2 ? 72 : 48, S = lv >= 2 ? 150 : 90, p = new Float32Array((A + 1) * (S + 1) * 3), ix = new Uint16Array(A * S * 6); let k = 0; for (let j = 0; j <= S; j++) for (let i = 0; i <= A; i++) { p[k++] = i / A; p[k++] = Math.pow(j / S, 1.9); p[k++] = 0; } k = 0; for (let j = 0; j < S; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; ix[k++] = a; ix[k++] = a + 1; ix[k++] = b; ix[k++] = b; ix[k++] = a + 1; ix[k++] = b + 1; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1));
      const m = gbufferMaterial(U, { name: 'betweenWall', side: THREE.DoubleSide, uniforms: u, vertex: /* glsl */ `${CURVE} varying vec3 vW,vT,vO; varying vec2 vQ;
        void main(){ float s=uRide.z-16.0+position.y*640.0, a=(position.x-0.5)*L_TAU; vec3 C,T,N,B; frameAt(s,C,T,N,B); vec3 o=N*sin(a)-B*cos(a); vW=C+o*radiusAt(s); vT=T; vO=o; vQ=vec2(position.x,s); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: /* glsl */ `${T_GLSL}${MOTIF_GLSL}${PAL} uniform vec4 uSt,uRide; uniform vec2 uWk; uniform vec3 uEndC; varying vec3 vW,vT,vO; varying vec2 vQ;
        /* threads that run with the ride: some asleep, some bright, light travelling along a few */
        vec3 weave(vec2 q, vec2 X, vec2 Y, float n, float tw, float sd, float w, vec3 a, vec3 b){ float sw=n2(vec2(q.x*2.0+sd,q.y*0.0031))-0.5; float t=n*(q.x+tw*q.y+0.020*sw); vec2 g=n*(vec2(X.x,Y.x)+tw*vec2(X.y,Y.y)); float id=mod(floor(t),n); vec2 h=l_hash22(vec2(id,sd*31.0)); float k=length(g), wu=w*n/CIRC; float ln=mix(hr(fract(t)-0.5-(h.x-0.5)*0.55,g,wu),wu,smoothstep(0.35,0.9,k)); float v=n2(vec2(h.x*3.7+sd,q.y*0.0052+h.y*5.0)); float amp=(0.12+2.8*pow(h.y,7.0))*(0.25+1.6*smoothstep(0.42,0.66,v)); float L=150.0+190.0*h.x, run=fract((uTime*(250.0+90.0*h.y)-q.y)/L+h.x*9.0)*L; amp+=2.6*exp(-run/7.0)*step(0.72,h.y); return mix(a,b,step(0.60,h.x))*ln*amp; }
        void main(){ if(vQ.y>uSt.z) discard; vec3 e=vW-uCam; float dist=length(e); vec3 rd=e/dist, O=normalize(vO), T=normalize(vT), E=cross(T,O); float ro=max(dot(rd,O),0.06); vec2 q=vQ, sl=vec2(dot(rd,E)/CIRC,dot(rd,T))/ro; vec2 X=dFdx(q), Y=dFdy(q);
          /* the weave has depth: what lies behind the wall moves slower than the wall */ vec2 q2=q+sl*min(1.3,dist*0.12), X2=dFdx(q2), Y2=dFdy(q2); vec2 q3=q+sl*min(5.0,dist*0.30);
          float n=n2(vec2(q.x*3.0,q.y/70.0)); float m=clamp((q.y-uFront.x)/uFront.y,0.0,1.0); m=m<=0.0?0.0:m>=1.0?1.0:smoothstep(0.40,0.60,m+(n-0.5)*0.9*(1.0-abs(m*2.0-1.0))); vec3 a=mix(uCA[0],uCB[0],m), c=mix(uCA[1],uCB[1],m), g=mix(uCA[2],uCB[2],m);
          vec3 L=weave(q,X,Y,170.0,0.0016,0.31,0.016,a,mix(a,T_COOL,0.45))*0.75+weave(q2,X2,Y2,110.0,-0.0024,0.77,0.020,c,a)*0.8; vec3 M=vec3(0.0); if(m<0.999) M+=motif(int(uWk.x+0.5),q,X,Y,uCA[0],uCA[1],uCA[2])*(1.0-m); if(m>0.001) M+=motif(int(uWk.y+0.5),q,X,Y,uCB[0],uCB[1],uCB[2])*m; float rest=smoothstep(0.24,0.52,n2(vec2(q.x*2.0+0.41,q.y/240.0))); L=L*(1.0-0.45*rest)+M*(0.12+0.88*rest);
          float cl=n2(vec2(q3.x*2.0,q3.y/85.0)), c2=n2(vec2(q3.x*5.0+0.2,q3.y/31.0)); L+=(g*0.9+c*0.022)*l_sq(cl)*(0.3+1.4*c2);
          /* seam of gold where one world turns into the other */ float se=abs(m-0.5); L+=T_GOLD*(1.5*exp(-se*se*900.0)+0.30*exp(-se*se*60.0))*step(0.001,m)*step(m,0.999);
          /* the board draws its own wave on the wall */ float bk=uRide.x-q.y, da=q.x-0.5-uRide.y/L_TAU; da-=floor(da+0.5); float cc=da*CIRC; vec2 gx=vec2(X.x,Y.x)*CIRC, gs=vec2(X.y,Y.y); if(bk>-6.0&&bk<70.0){ float b=max(bk,0.0); float wk=0.0; for(int i=0;i<3;i++){ float fi=float(i); float w0=0.35+0.42*fi+(0.30-0.07*fi)*pow(b,0.80); wk+=hr(abs(cc)-w0,gx*sign(cc)+gs*(0.30-0.07*fi)*0.8*pow(b+0.4,-0.2),0.030)*(1.0-0.28*fi); } L+=mix(T_GOLD,vec3(1.0),0.25)*wk*2.6*exp(-b/16.0)*smoothstep(-0.2,0.9,bk); }
          L+=(a*0.5+0.5)*l_riderGlow(vW,-O)*0.055*(0.4+n);
          /* the song sweeps down the tube */ for(int i=0;i<4;i++){ float t=uTime-uPulse[i].w; if(uPulse[i].w<0.0||t<0.0||t>2.4) continue; float x=distance(vW,uPulse[i].xyz)-T_SONG*t; L*=1.0+3.0*exp(-x*x*0.006)*exp(-t*1.1); L+=mix(a,vec3(1.0),0.3)*(exp(-x*x*0.5)*1.3+exp(x*0.09)*step(x,0.0)*0.05)*exp(-t*1.6); }
          L*=exp(-dist/175.0)*smoothstep(0.4,2.2,dist);
          /* the light at the end lies on the wall */ float D=uSt.z-q.y; if(uSt.w>0.001){ float k=81.0/(D*D*0.25+81.0); L+=uEndC*uSt.w*(k*0.13*(0.25+0.75*n)+0.012*exp(-D/90.0)); L+=L*uSt.w*exp(-D/60.0)*1.6; }
          lucyOut(L,0.0,-O,vec3(0.0),1.0,0.0); }` });
      const w = new THREE.Mesh(g, m); w.frustumCulled = false; w.name = 'betweenWall'; this.scene.add(w); }

    // ---- strands that hang inside the tube, rings that pass
    const strip = (n: number, count: number, seed: number) => { const p: number[] = [], ix: number[] = []; for (let i = 0; i <= n; i++) { p.push(i / n, -1, 0, i / n, 1, 0); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); const r = new Float32Array(count * 4); let s = seed; for (let i = 0; i < r.length; i++) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; r[i] = s / 0x7fffffff; } g.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4)); const id = new Float32Array(count); for (let i = 0; i < count; i++) id[i] = i; g.setAttribute('iI', new THREE.InstancedBufferAttribute(id, 1)); g.instanceCount = count; return g; };
    const HAIR = `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }`, HEAD = `${T_GLSL}${CURVE}${PAL} attribute vec4 iR; attribute float iI; varying vec3 vC; varying vec2 vD;`, OFF = 'gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec2(0.0);';
    const fx = (g: THREE.BufferGeometry, m: THREE.Material, name: string, order: number) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = name; o.renderOrder = order; this.fx.add(o); return o; };
    fx(strip(18, Math.round(150 * dn), 77), fxMaterial(U, { name: 'betweenStrands', uniforms: u, vertex: /* glsl */ `${HEAD}
      vec3 at(float s, float s0, float tw, float r){ vec3 C,T,N,B; frameAt(s,C,T,N,B); float a=iR.z*L_TAU+(s-s0)*tw; return C+(N*sin(a)-B*cos(a))*r; }
      void main(){ ${OFF} const float W=480.0; float c0=uRide.z-36.0, s0=c0+mod(iR.x*W-c0,W), len=22.0+70.0*iR.y, s=s0+len*position.x; if(s>uSt.z) return; float r=${f(TR)}*mix(0.58,0.95,sqrt(fract(iR.y*7.3+iR.w*3.1))), tw=(iR.w-0.5)*0.030; vec3 p=at(s,s0,tw,r), n=at(s+0.6,s0,tw,r); vec4 q=uViewProjJ*vec4(p,1.0), k=uViewProjJ*vec4(n,1.0); if(q.w<0.8) return; float dist=distance(p,uCam); vec2 sc=q.xy/q.w; float clear0=smoothstep(0.16,0.42,length(sc*vec2(uRes.x/uRes.y,1.0)-vec2(0.0,-0.1))+smoothstep(12.0,40.0,dist)); float b=smoothstep(0.0,0.25,position.x)*smoothstep(1.0,0.35,position.x)*(0.25+2.6*pow(fract(iR.w*17.3),4.0))*exp(-dist/170.0)*smoothstep(3.0,9.0,dist)*clear0; float m=worldAt(s); float px=0.013*t_ppm(q.w), hw=t_half(px); vC=mix(mix(uCA[0],uCB[0],m),mix(uCA[1],uCB[1],m),step(0.6,fract(iR.x*9.1)))*b; vD=vec2(position.y*hw,px); gl_Position=t_push(q,k,position.y*hw); }`, fragment: HAIR }), 'betweenStrands', 4);
    fx(strip(lv >= 2 ? 144 : 96, lv >= 2 ? 26 : 16, 5), fxMaterial(U, { name: 'betweenRings', uniforms: u, vertex: /* glsl */ `${HEAD} uniform vec4 uRg;
      vec3 at(float a, float s, float k){ vec3 C,T,N,B; frameAt(s,C,T,N,B); float m=worldAt(s); float r=radiusAt(s)*(k<0.5?0.965:0.915)*(1.0-mix(uRg.y,uRg.w,m)*(1.0-pow(abs(cos(a*0.5*(m<0.5?uRg.x:uRg.z))),0.7))); return C+(N*sin(a)-B*cos(a))*r; }
      void main(){ ${OFF} const float D=17.0; float j=floor((uRide.z-10.0)/D)+iI; vec3 h=l_hash32(vec2(j,3.0)); float k=mod(j,2.0); if(k>0.5&&h.x>0.45) return; float s=(k>0.5?j-1.0:j)*D+(k>0.5?0.9:0.0)+h.y*4.0*(1.0-k); if(k>0.5){ vec3 h2=l_hash32(vec2(j-1.0,3.0)); s+=h2.y*4.0; } if(s>uSt.z-1.0) return; float a=(position.x-0.5)*L_TAU, a2=a+0.02; vec3 p=at(a,s,k), n=at(a2,s,k); vec4 q=uViewProjJ*vec4(p,1.0), r=uViewProjJ*vec4(n,1.0); if(q.w<0.5) return; float dist=distance(p,uCam), dr=s-uRide.x; float hot=exp(-abs(dr)/10.0); float tr=a*1.0+h.z*9.0+uTime*(h.x-0.5)*1.4; float var=0.30+0.70*pow(0.5+0.5*cos(tr),2.0); if(h.z>0.62) var*=smoothstep(-0.55,-0.35,cos(a*(1.0+floor(h.x*3.0))+h.y*20.0)); float px=(k<0.5?0.045:0.018)*t_ppm(q.w), hw=t_half(px); float m=worldAt(s); vC=mix(vec3(1.0,0.50,0.15),mix(uCA[0],uCB[0],m),0.12)*var*(0.9+4.2*hot)*exp(-dist/160.0)*smoothstep(1.0,5.0,dist); vD=vec2(position.y*hw,px); gl_Position=t_push(q,r,position.y*hw); }`, fragment: HAIR }), 'betweenRings', 5);

    // ---- the end: first a star, then an opening rose with the next world behind it
    this.end = new THREE.Mesh(new THREE.CircleGeometry(1, 72), this.endMaterial('deep')); this.end.frustumCulled = false; this.end.visible = false; this.end.name = 'betweenEnd';
    this.star = fx(new THREE.PlaneGeometry(2, 2), fxMaterial(U, { name: 'betweenStar', depthTest: false, uniforms: u, vertex: `${T_GLSL}${CURVE} uniform vec4 uEnd; varying vec2 vP; varying float vR; void main(){ vec3 C,T,N,B; frameAt(uEnd.x,C,T,N,B); vec4 q=uViewProjJ*vec4(C,1.0); vR=uEnd.y*uEnd.z*t_ppm(max(q.w,1.0)); float s=uRes.y*0.16; vP=position.xy*s; q.xy+=position.xy*s*2.0/uRes*q.w; gl_Position=q.w<1.0?vec4(2.0,2.0,2.0,1.0):q; }`, fragment: `${T_GLSL} uniform vec4 uEnd,uSt; uniform vec3 uEndC; varying vec2 vP; varying float vR; void main(){ float k=smoothstep(90.0,6.0,vR)*uSt.w, r=length(vP), a=atan(vP.y,vP.x), H=uRes.y*0.16; float ra=pow(l_n2(vec2(a*1.3,0.21),0.0).g,5.0)*exp(-r/(H*0.24))*1.2; float ri=exp(-l_sq((r-H*0.42*uSt.w)/0.75))*0.55*(0.5+0.5*cos(a*2.0+1.0)); vec3 c=uEndC*(t_star(vP,H*0.55)*9.0+ra+exp(-r/(H*0.05))*1.2)+T_GOLD*ri; gl_FragColor=vec4(c*k*smoothstep(H,H*0.55,r),0.0); }` }), 'betweenStar', 9); this.star.visible = false;

    // ---- what lights the rider: the inside of the tube, and one lamp from where he is going
    this.env = new EnvBaker(ctx.renderer, U, /* glsl */ `vec3 env(vec3 d){ float z=-d.z, a=atan(d.x,-d.y); vec3 c=vec3(0.010,0.011,0.016); for(int i=0;i<7;i++){ float s=-0.86+0.27*float(i); c+=mix(vec3(1.0,0.60,0.24),vec3(0.70,0.84,1.0),step(0.5,fract(float(i)*0.5)))*exp(-l_sq((z-s)/0.022))*(0.7+0.5*sin(a*2.0+float(i)*1.7))*1.5; } c+=vec3(1.0,0.80,0.58)*exp((z-1.0)*26.0)*9.0; c+=vec3(0.80,0.88,1.0)*pow(max(cos(a*11.0),0.0),24.0)*0.35*(1.0-z*z); return c; }`); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 0.9; this.scene.add(this.key, this.key.target);
    this.views = { play: {}, late: { t: 3 } };
    const q = (ctx.params?.get?.('route') ?? 'nave-sea').split('-') as RealmId[]; this.route(q[0] ?? null, q[1] ?? 'deep', new THREE.Color(1, 0.8, 0.5)); if (ctx.params?.get?.('open')) this.ready = 1;
  }

  /** the window at the end, one material per destination because each world is its own shader */
  private endMaterial(to: RealmId) {
    let m = this.ends.get(to); if (m) return m; m = gbufferMaterial(this.ctx.U, { name: 'betweenEnd_' + to, side: THREE.DoubleSide, uniforms: this.u as any, vertex: /* glsl */ `${CURVE} uniform vec4 uEnd; varying vec3 vW,vE; varying vec2 vP; varying mat3 vB; void main(){ vec3 C,T,N,B; frameAt(uEnd.x,C,T,N,B); { float c=cos(uEnd.w), s=sin(uEnd.w); vec3 n=N*c+B*s; B=B*c-N*s; N=n; } vP=position.xy; vW=C+(N*vP.x+B*vP.y)*uEnd.y; vB=mat3(N,B,-T); vE=(uCam-C)/uEnd.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: /* glsl */ `${T_GLSL}${vignette(to)} uniform vec4 uEnd; uniform vec3 uEndC; varying vec3 vW,vE; varying vec2 vP; varying mat3 vB; uniform float uKeep;
      void main(){ vec3 e=vE*vB; float D=length(e); e*=min(1.0,2.1/max(D,1e-3)); vec3 o=vec3(vP,0.0), d=normalize(o-e); float px=2.0*uCamNF.z/uRes.y*max(D/2.1,1.0)*0.7; float r=length(vP), a=atan(vP.y,vP.x), z=uEnd.z, aa=max(fwidth(r),1e-4); float rim=z*(1.0-0.30*(1.0-z)*(1.0-pow(abs(cos(a*4.0+(1.0-z)*2.0)),0.6)))*1.02; float in0=smoothstep(rim+aa,rim-aa,r); vec3 c=vec3(0.0); if(in0>0.0) c=min(vignette(o,d,px),vec3(60.0))*(1.25+1.4*(1.0-z)); float sh=smoothstep(3.0,0.9,D); c+=uEndC*0.04*exp(-r*r*3.0)*sh; float ln=exp(-l_sq((r-rim)/max(aa*0.9,0.004)))*min(1.0,0.012/aa+0.25); for(int i=1;i<4;i++) ln+=0.35*exp(-l_sq((r-rim*(1.0+0.07*float(i)))/max(aa*0.9,0.002)))*min(1.0,0.006/aa); lucyOut(c*in0+mix(T_GOLD,uEndC,0.3)*ln*2.6*(1.0-in0*0.5)*step(r,1.0),0.0,vec3(0.0,0.0,1.0),vec3(0.0),1.0,0.0); vec4 qa=uPrevViewProj*vec4(vW,1.0), qb=uPrevViewProj*vec4(vW-uPlayerVel*uDt*uKeep,1.0); gNrmVel.zw=clamp((qb.xy/qb.w-qa.xy/qa.w)*0.5,-1.0,1.0); }` }); this.ends.set(to, m); return m;
  }

  route(from: RealmId | null, to: RealmId, _color: THREE.Color) {
    const u = this.u; this.from = from ?? 'test'; this.to = to; const A = WORLDS[this.from] ?? WORLDS.test, B = WORLDS[to] ?? WORLDS.test; for (let i = 0; i < 3; i++) { u.uCA.value[i].set(...A.c[i]); u.uCB.value[i].set(...B.c[i]); } u.uWk.value.set(A.k, B.k); u.uRg.value.set(A.ring[0], A.ring[1], B.ring[0], B.ring[1]);
    const seed = (this.song = (this.song * 7 + 3 + A.k * 5 + B.k * 11) % 97); u.uPh.value.set(seed * 1.37, seed * 2.11 + 1, seed * 0.73 + 2, seed * 3.17); u.uSt.value.set(1e6, 1, 1e6, 0); u.uEnd.value.set(1e6, 1, 0, 0); u.uFront.value.set(250, 230);
    const g = glowOf(to), k = Math.max(g.x, g.y, g.z); u.uEndC.value.copy(g).divideScalar(k); this.exitColor.copy(floodOf(to));
    this.s = 0; this.th = this.cth = 0.5; this.om = 0; this.v = 172; this.t = 0; this.leap = 0; this.h = 0; this.lag = 0; this.opened = -1; this.done = false; this.ready = 0; if (this.end) { this.end.visible = false; this.star.visible = false; if (this.end.parent) this.scene.remove(this.end); }
    // a string that winds once around the wall
    const pts: THREE.Vector3[] = []; for (let i = 0; i <= 9; i++) { const s = 150 + i * 52, a = 0.5 + smooth(0, 9, i) * TAU * 1.05 * (seed & 1 ? 1 : -1); this.at(s, this.fa); pts.push(this.fa.c.clone().addScaledVector(this.fa.n, Math.sin(a) * (TR - 1.75)).addScaledVector(this.fa.b, -Math.cos(a) * (TR - 1.75))); } this.paths = [{ points: pts, count: 40, color: new THREE.Color(...B.c[0]) }];
    this.at(0, this.fr); this.place(); const T = this.fr.t; this.spawn = { position: this.last.clone(), yaw: Math.atan2(-T.x, -T.z), pitch: Math.asin(T.y), speed: this.v };
  }

  /** the centre line and its frame, as in the shaders */
  private at(s: number, o: Frame) {
    const p = this.u.uPh.value, q = this.u.uStr.value, S = this.u.uSt.value; let x = BX[0] * Math.sin(s / BX[1] + p.x) + BX[2] * Math.sin(s / BX[3] + p.y), y = BY[0] * Math.sin(s / BY[1] + p.z) + BY[2] * Math.sin(s / BY[3] + p.w), dx = (BX[0] / BX[1]) * Math.cos(s / BX[1] + p.x) + (BX[2] / BX[3]) * Math.cos(s / BX[3] + p.y), dy = (BY[0] / BY[1]) * Math.cos(s / BY[1] + p.z) + (BY[2] / BY[3]) * Math.cos(s / BY[3] + p.w);
    if (s > S.x) { const k = S.y, d = s - S.x; x = lerp(q.x + q.z * d, x, k); y = lerp(q.y + q.w * d, y, k); dx = lerp(q.z, dx, k); dy = lerp(q.w, dy, k); }
    o.c.set(x, y, -s); o.t.set(dx, dy, -1).normalize(); o.n.crossVectors(o.t, UP).normalize(); o.b.crossVectors(o.n, o.t); return o;
  }
  /** where the rider is: `last` = position, `U0` = away from the wall under him */
  private place() { const F = this.at(this.s, this.fr), u = this.leap, c = Math.cos(Math.PI * u), out = smooth(-130, 0, this.s - this.u.uSt.value.z) * 0.62, r = (TR - HOVER - this.h) * (u > 0 ? c : 1) * (1 - out); const sn = Math.sin(this.th), cs = Math.cos(this.th); this.last.copy(F.c).addScaledVector(F.n, sn * r).addScaledVector(F.b, -cs * r); const turn = u > 0 ? Math.PI * smooth(0.12, 0.88, u) * this.leapDir : 0; const a = this.th + turn; this.U0.set(0, 0, 0).addScaledVector(F.n, -Math.sin(a)).addScaledVector(F.b, Math.cos(a)); }

  enter() {
    const P = this.ctx.player as any, self = this; this.at(this.s, this.fr); this.place(); this.pose(0); P.frozen = true; P.up.copy(this.U0); P.mode = 'ride'; this.lastV.copy(P.vel);
    // the ride happens before the body is posed, so that body, lens and light always belong to the same instant
    P.update = function (dt: number) { const p0 = self.g0.copy(P.pos); if (dt > 0) self.ride(dt); Object.getPrototypeOf(P).update.call(P, dt); P.prevPos.copy(p0); P.lastTurn = 0; }; this.held = true; this.ctx.rig.override = this.lens;
    // the window needs its own program: ask for it now, it is wanted in a few seconds
    const m = this.endMaterial(this.to); this.end.material = m; this.end.visible = true; const r = this.ctx.renderer, cam = this.ctx.camera, tg = r.getRenderTarget(); r.setRenderTarget((this.ctx.pipeline as any).gbuf ?? null); r.compileAsync(this.end, cam, this.scene).catch(() => {}).then(() => { if (this.held) this.scene.add(this.end); }); r.setRenderTarget(tg);
  }
  exit() { const P = this.ctx.player as any; if (this.held) { delete P.update; P.frozen = false; P.up.set(0, 1, 0); this.held = false; } if (this.ctx.rig.override === this.lens) this.ctx.rig.override = null; this.scene.remove(this.end); }

  private pose(dt: number) { const P = this.ctx.player; if (dt > 0) { this.g1.copy(this.last).sub(P.pos).divideScalar(dt); this.g1.clampLength(0, 420); P.accel.copy(this.g1).sub(P.vel).divideScalar(dt).multiplyScalar(0.22).clampLength(0, 60); P.vel.copy(this.g1); } else P.vel.copy(this.fr.t).multiplyScalar(this.v); P.pos.copy(this.last); }
  /** one step of the ride */
  private ride(dt: number) {
    const { ctx } = this, P = ctx.player as any, inp = ctx.input, S = this.u.uSt.value; if (!ctx.rig.override) ctx.rig.override = this.lens; if (this.t === 0 && ctx.pipeline.transition.uTrans.value.y > 0.5) return; /* still covered: the ride begins when the light lifts */ this.t += dt; if (!ctx.rig.override) ctx.rig.override = this.lens;
    // the hand
    const hand = clamp(inp.move.x + clamp((-inp.look.x / Math.max(dt, 1e-3)) * 0.42, -1.3, 1.3), -1.4, 1.4); P.carve += (clamp(hand, -1, 1) - P.carve) * damp(dt, 0.12); const want = inp.surge, was = P.surge; P.surge += (want - P.surge) * damp(dt, want > P.surge ? 0.16 : 0.5); P.thrust = Math.max(0, inp.move.y);
    if (was < 0.35 && P.surge >= 0.35) { ctx.events.emit('surge', { on: true }); ctx.audio.play('surge'); ctx.rig.kick(0.4); inp.rumble(0.35, 0.5, 160); } if (was > 0.3 && P.surge <= 0.3 && want < 0.1) ctx.events.emit('surge', { on: false });
    this.lag -= dt; if (inp.pulse && this.lag <= 0) { this.lag = 0.22; P.pulse(); } if (inp.trick) P.doTrick(inp.trick.type, inp.trick.dir); if (inp.jump && !this.leap && !this.done) { this.leap = 1e-4; this.leapDir = hand >= 0 ? 1 : -1; ctx.events.emit('jump', {}); ctx.audio.play('jump'); }
    // speed, and the place on the wall: the bend throws him outwards, the hand carves against it
    const open = this.opened >= 0; this.v += ((open ? 205 : 160) + 80 * P.surge - this.v) * damp(dt, 0.7); const F = this.at(this.s, this.fr); this.s += (this.v * dt) / Math.hypot(1, F.t.x / F.t.z, F.t.y / F.t.z); const A = this.at(this.s + 9, this.fa); const cx = A.t.dot(F.n) - F.t.dot(F.n), cy = A.t.dot(F.b) - F.t.dot(F.b); const pull = (-cx * Math.cos(this.th) - cy * Math.sin(this.th)) * (this.v / 9) * 1.25; this.om += (hand * 2.35 + pull * (1 - 0.6 * Math.abs(hand)) - this.om) * damp(dt, 0.24); this.th += this.om * dt * (this.leap ? 0.3 : 1);
    if (this.leap) { this.leap += dt / 0.92; if (this.leap >= 1) { this.leap = 0; this.th += Math.PI * this.leapDir; ctx.events.emit('land', { speed: 15, kind: 'light' }); ctx.audio.play('land', { gain: 0.5 }); ctx.rig.kick(0.12); inp.rumble(0.5, 0.3, 120); } }
    // the end: the tube straightens out of sight, a star appears, and the star is a world
    if (!open && this.ready >= 1 && this.t > LEAST) { this.opened = this.t; const a = this.s + AHEAD, o = this.at(a, this.fa); this.u.uStr.value.set(o.c.x, o.c.y, o.t.x / -o.t.z, o.t.y / -o.t.z); S.set(a, 1, a + STRAIGHT, 0.001); ctx.audio.play('shimmer', { gain: 0.7, rate: 0.8 }); }
    if (this.opened >= 0) { const k = this.t - this.opened; S.y = 1 - smooth(0, 0.7, k); S.w = Math.max(0.002, smooth(0.15, 1.0, k)); const cam = this.s - 6; if (S.z - cam < 34 && k > 0.6) this.done = true; }
    this.place(); this.pose(dt); P.mode = this.leap ? 'air' : S.z - this.s < 60 ? 'fly' : 'ride'; P.up.copy(this.U0).normalize(); this.hit.n.copy(P.up); this.hit.y = P.pos.y - (P.up.y > 0.25 ? HOVER / P.up.y : 30); P.ground = P.mode === 'ride' ? this.hit : null; P.height = this.leap ? 4 : HOVER; const T = this.fr.t; ctx.rig.yaw = Math.atan2(-T.x, -T.z); ctx.rig.pitch = Math.asin(clamp(T.y, -1, 1)); P.addFlow(dt * 0.03 * Math.abs(P.carve));
  }

  /** the lens hangs behind him and rolls with the wall */
  private lens = (S: CineState, dt: number) => {
    const P = this.ctx.player, u = this.leap, goal = this.th + (u > 0 ? Math.PI * smooth(0.05, 0.95, u) * this.leapDir : 0); if (this.ctx.rig.cut) this.cth = goal; this.cth += (goal - this.cth) * damp(dt, 0.15); const near = smooth(-150, -10, this.s - this.u.uSt.value.z); const d = 5.5 + 1.5 * P.surge + 0.9 * near, F = this.at(this.s - d, this.fl), lift = u > 0 ? Math.sin(Math.PI * u) : 0, r = (TR - 2.45) * (1 - 0.72 * lift) * (1 - 0.55 * near), sn = Math.sin(this.cth), cs = Math.cos(this.cth); S.pos.copy(F.c).addScaledVector(F.n, sn * r).addScaledVector(F.b, -cs * r); this.u0.set(0, 0, 0).addScaledVector(F.n, -sn).addScaledVector(F.b, cs);
    const A = this.at(this.s + 30, this.fa), q = TR * 0.40 * (1 - 0.8 * lift) * (1 - near); S.target.copy(A.c).addScaledVector(A.n, sn * q).addScaledVector(A.b, -cs * q); this.g1.copy(S.target).sub(S.pos).normalize(); this.r0.crossVectors(this.g1, UP).normalize(); this.g0.crossVectors(this.r0, this.g1); S.roll = Math.atan2(-this.u0.dot(this.r0), this.u0.dot(this.g0)) - P.carve * 0.10; S.fov = 74 + 13 * P.surge + 6 * near; S.dof = 0; S.focus = d;
  };

  update(dt: number) {
    const u = this.u, S = u.uSt.value, d = 5.5 + 1.5 * this.ctx.player.surge; void dt; u.uRide.value.set(this.s, this.th - Math.round(this.th / TAU) * TAU, this.s - d, this.cth); const seen = S.w > 0.0015; this.end.visible = seen; this.star.visible = seen;
    if (seen) { const D = S.z - this.s; u.uEnd.value.set(Math.max(S.z, this.s + 5), TR * 2.02 * (1 + 0.75 * smooth(34, 0, D)), S.w, this.cth); u.uKeep.value = smooth(60, 5, D); }
    const m = smooth(u.uFront.value.x, u.uFront.value.x + u.uFront.value.y, this.s), a = u.uCA.value[0], b = u.uCB.value[0], e = u.uEndC.value, k = S.w; this.key.color.setRGB(lerp(lerp(a.x, b.x, m), e.x, k), lerp(lerp(a.y, b.y, m), e.y, k), lerp(lerp(a.z, b.z, m), e.z, k)); this.key.intensity = 1.5 + 2.4 * k; const T = this.fr.t; this.key.position.copy(this.ctx.player.pos).addScaledVector(T, 20).addScaledVector(this.U0, 9).addScaledVector(this.fr.n, 5); this.key.target.position.copy(this.ctx.player.pos); this.key.target.updateMatrixWorld();
  }
  dispose() { this.env?.dispose(); for (const m of this.ends.values()) m.dispose(); super.dispose(); }
}
