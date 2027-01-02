import * as THREE from 'three';
import { Realm, type CineState, type RealmId, type TransitRealm } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { clamp, damp, lerp, rng, smooth, TAU } from '../../core/math';
import { shareSong, T_GLSL } from '../../play/fx/glsl';
import { floodOf } from '../../play/fx/vignettes';
import { picture, pictureGLSL, type Picture } from '../../play/fx/window';
import { matter, MATTER_GLSL } from './matter';
import { COAT_F, COAT_V, WALL_GLSL, WORLDS, type World } from './motifs';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** radius of the tube, height of the board over its wall, how far ahead it straightens for the exit, how far the exit is then, over how many metres it widens and how steeply (so that the mouth always fills a quarter of the view), seconds before it may open */
const TR = 10, HOVER = 0.62, AHEAD = 90, EXIT = 335, BELL = 200, FLARE = 0.25, LEAST = 3.5;
/** seconds the change takes when the next world is ready at once, and how much of it happens before the exit may open */
const RIDE = 8, RIPE = 0.47;
/** bends: amplitude and length of two waves, sideways and up */
const BX = [14, 112, 2.6, 47], BY = [8, 93, 1.8, 41];
interface Frame { c: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }
const frame = (): Frame => ({ c: V(), t: V(), n: V(), b: V() });
const f = (x: number) => x.toFixed(4);

/** the centre line, the same in every shader and in the ride (`at`, `radius`) */
const CURVE = /* glsl */ `
uniform vec4 uPh,uStr,uSt;  /* phases; place and slope where the straight part begins; (start of it, bend left, s of the exit, opening 0..1) */
uniform vec4 uRide;         /* rider: metres, angle; lens: metres, angle */
void frameAt(float s, out vec3 C, out vec3 T, out vec3 N, out vec3 B){ vec4 a=s/vec4(${f(BX[1])},${f(BX[3])},${f(BY[1])},${f(BY[3])})+uPh; const vec4 A=vec4(${f(BX[0])},${f(BX[2])},${f(BY[0])},${f(BY[2])}), D=vec4(${f(BX[0] / BX[1])},${f(BX[2] / BX[3])},${f(BY[0] / BY[1])},${f(BY[2] / BY[3])}); vec4 p=A*sin(a), q=D*cos(a); vec2 c=vec2(p.x+p.y,p.z+p.w), d=vec2(q.x+q.y,q.z+q.w); if(s>uSt.x){ c=mix(uStr.xy+uStr.zw*(s-uSt.x),c,uSt.y); d=mix(uStr.zw,d,uSt.y); } C=vec3(c,-s); T=normalize(vec3(d,-1.0)); N=normalize(cross(T,vec3(0.0,1.0,0.0))); B=cross(N,T); }
float radiusAt(float s){ float x=s-uSt.z+${f(BELL)}; return ${f(TR)}+${f(FLARE / 2)}*(sqrt(x*x+400.0)+x)*uSt.w; }
`;

// ------------------------------------------------------------------ shapes of the pieces
type P3 = [number, number, number];
function mesh(p: number[], n: number[], ix: number[]) { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(ix); g.instanceCount = 0; return g; }
/** a tile: inner face with nx x ny fields (looks to -z), back, and its four edges */
function slab(nx: number, ny: number) {
  const p: number[] = [], n: number[] = [], ix: number[] = []; const grid = (at: (u: number, v: number) => P3, N: P3, a: number, b: number) => { const o = p.length / 3; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { p.push(...at(i / a - 0.5, j / b - 0.5)); n.push(...N); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const q = o + j * (a + 1) + i, r = q + a + 1; ix.push(q, q + 1, r, r, q + 1, r + 1); } };
  grid((u, v) => [u, v, 0], [0, 0, -1], nx, ny); grid((u, v) => [u, v, 1], [0, 0, 1], nx, ny); for (const s of [-0.5, 0.5]) { grid((u, v) => [s, u, v + 0.5], [s * 2, 0, 0], ny, 1); grid((u, v) => [u, s, v + 0.5], [0, s * 2, 0], nx, 1); } return mesh(p, n, ix);
}
function leaf(ny: number) { const p: number[] = [], n: number[] = [], ix: number[] = []; for (let j = 0; j <= ny; j++) for (let i = 0; i < 3; i++) { p.push(i / 2 - 0.5, j / ny - 0.5, 0); n.push(0, 0, -1); if (j < ny && i < 2) { const q = j * 3 + i; ix.push(q, q + 1, q + 3, q + 3, q + 1, q + 4); } } return mesh(p, n, ix); }
function rock(detail: number, rough: number, ico = false) { const g = ico ? new THREE.IcosahedronGeometry(1, detail) : new THREE.OctahedronGeometry(1, detail), a = g.attributes.position, key = new Map<string, number>(), p: number[] = [], n: number[] = [], ix: number[] = [], R = rng(9); for (let i = 0; i < a.count; i++) { const q = new THREE.Vector3().fromBufferAttribute(a, i), k = q.toArray().map(x => x.toFixed(3)).join(); let j = key.get(k); if (j === undefined) { j = p.length / 3; key.set(k, j); n.push(q.x, q.y, q.z); q.multiplyScalar(rough ? 0.6 * (1 - rough * 0.5 + rough * R()) : 1); p.push(q.x, q.y, q.z); } ix.push(j); } g.dispose(); return mesh(p, n, ix); }
/** a moulded rib: x runs along it, y across, z stands out from the wall */
function rib(nx: number) { const p: number[] = [], n: number[] = [], ix: number[] = [], M = 9; for (let i = 0; i <= nx; i++) for (let k = 0; k < M; k++) { const a = (k / (M - 1)) * Math.PI, r = 1 + 0.20 * Math.cos(a * 4), y = 0.32 * Math.cos(a) * r, z = 0.46 * Math.sin(a) * r - 0.03; p.push(i / nx, y, z); const l = Math.hypot(Math.cos(a) / 0.32, Math.sin(a) / 0.46); n.push(0, Math.cos(a) / 0.32 / l, Math.sin(a) / 0.46 / l); if (i < nx && k < M - 1) { const q = i * M + k; ix.push(q, q + M, q + 1, q + 1, q + M, q + M + 1); } } return mesh(p, n, ix); }
function flower() { const p: number[] = [0, 0, 0.10], n: number[] = [0, 0, 1], ix: number[] = [], A = 32, B = 3; for (let j = 1; j <= B; j++) for (let i = 0; i < A; i++) { const a = (i / A) * TAU, r = (j / B) * (j === 1 ? 0.75 : 0.44 + 0.56 * Math.pow(Math.abs(Math.cos(a * 4)), 0.55)); p.push(Math.cos(a) * r, Math.sin(a) * r, 0.05 * Math.cos(a * 8) * (j / B)); n.push(0, 0, 1); const q = 1 + (j - 1) * A, e = (i + 1) % A; if (j === 1) ix.push(0, q + i, q + e); else ix.push(q - A + i, q + i, q - A + e, q - A + e, q + i, q + e); } return mesh(p, n, ix); }
/** one coat of the tunnel: the wall and what stands on it */
interface Coat { wall: THREE.Mesh; ex: THREE.Mesh; mw: THREE.ShaderMaterial; me: THREE.ShaderMaterial; W: World }

/** The Between: the world he leaves, rolled up round him; it breaks from the far end, and he comes out riding on the next. */
export default class Between extends Realm implements TransitRealm {
  readonly id = 'between' as const; ready = 0; done = false; readonly exitColor = new THREE.Color(1, 0.8, 0.55);
  private u = {
    uPh: { value: new THREE.Vector4() }, uStr: { value: new THREE.Vector4() }, uSt: { value: new THREE.Vector4(1e6, 1, 1e6, 0) }, uRide: { value: new THREE.Vector4() }, uLt: { value: new THREE.Vector4(300, 5, 30, 0) }, uCk: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, -100, 0)) },
    uEndC: { value: V() }, uSunD: { value: V() }, uSun: { value: new THREE.Vector2() }, uDA: { value: V() }, uDB: { value: V() }, uSA: { value: V() }, uSB: { value: V() }, uFr: { value: new THREE.Vector4(1e6, 48, 1, 0) }, uEnd: { value: new THREE.Vector4(300, TR, 0, 0) }, uKeep: { value: 0 },
  };
  private pic: Picture | null = null; private geos!: Record<string, THREE.InstancedBufferGeometry>; private a!: Coat; private b!: Coat; private key = new THREE.DirectionalLight(0xffffff, 1.6); private env: EnvBaker | null = null; private end!: THREE.Mesh; private to: RealmId = 'deep';
  // the ride
  private s = 0; private th = 0; private om = 0; private v = 90; private t = 0; private leap = 0; private leapDir = 1; private cth = 0; private lag = 0; private h = 0; private opened = -1; private song = 0; private p = 0; private cut = 0; private ck = 0; private fr = frame(); private fl = frame(); private fa = frame(); private last = V(); private hit = { y: 0, n: V(), kind: 'light' as const }; private held = false; private g0 = V(); private g1 = V(); private r0 = V(); private u0 = V(); private U0 = V();

  async build() {
    const { ctx } = this, U = ctx.U, lv = ctx.quality.level, dn = ctx.quality.density, u = this.u as any; shareSong(U);
    this.look = defaultLook({ exposure: 1, contrast: 1.05, saturation: 1.04, bloom: 0.12, bloomScatter: 0.70, halation: 0.30, vignette: 0.30, aberration: 0.35, motionBlur: 0.20, ao: 0, gi: 0, ssr: 0 });
    this.physics = { ...this.physics, gravity: 0, cruise: 90, surge: 140, hover: HOVER, radius: 1e9 }; this.near = 0.12; this.far = 2500;

    // ---- two coats of matter, one program
    this.geos = { slab: lv >= 1 ? slab(3, 3) : slab(1, 2), leaf: leaf(lv >= 1 ? 9 : 6), rock: rock(lv >= 1 ? 1 : 0, 0.45, true), rib: rib(lv >= 1 ? 12 : 7), flower: flower(), drop: rock(1, 0, true) };
    const stuff = matter(ctx), coat = (leaving: boolean): Coat => { const mk = (part: number) => gbufferMaterial(U, { name: 'betweenCoat', side: THREE.DoubleSide, uniforms: { ...u, ...stuff, uG: { value: new THREE.Vector4(1, 1, 0, 1) }, uF: { value: new THREE.Vector4(0, 48, leaving ? 1 : -1, 1) }, uPt: { value: new THREE.Vector2(part, 0.1) }, uSkC: leaving ? u.uSA : u.uSB }, vertex: `${T_GLSL}${WALL_GLSL}${CURVE}${COAT_V}`, fragment: `${T_GLSL}${MATTER_GLSL}${WALL_GLSL}${COAT_F}` }); const mw = mk(0), me = mk(1), add = (m: THREE.Material, n: string, o: number) => { const x = new THREE.Mesh(this.geos.slab as THREE.BufferGeometry, m); x.frustumCulled = false; x.name = 'between' + n; x.renderOrder = o; this.scene.add(x); return x; }; return { wall: add(mw, leaving ? 'Old' : 'New', leaving ? 1 : 3), ex: add(me, leaving ? 'OldEx' : 'NewEx', leaving ? 0 : 2), mw, me, W: WORLDS.test }; };
    this.a = coat(true); this.b = coat(false);

    // ---- what hangs in the air: splinters, drops, pollen, sand; and light that falls in through the wall
    const fx = (g: THREE.BufferGeometry, m: THREE.Material, name: string, order: number) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.name = name; o.renderOrder = order; this.fx.add(o); return o; };
    const quad = (count: number) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.instanceCount = count; return g; }, HEAD = `${T_GLSL}${WALL_GLSL}${CURVE} uniform vec4 uFr,uLt; uniform vec3 uDA,uDB,uSA,uSB,uEndC; uniform vec2 uSun;`;
    fx(quad(Math.round(520 * dn)), fxMaterial(U, { name: 'betweenDust', uniforms: u, vertex: /* glsl */ `${HEAD} varying vec3 vC; varying vec4 vD;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec4(0.0); float n=float(gl_InstanceID); const float W=150.0; vec3 h=l_hash33(vec3(n,1.0,2.0)); float c0=uRide.z-2.0, s=c0+mod(h.x*W-c0+uTime*(h.y-0.5)*6.0,W); if(s>uLt.x) return; float r=TR*(0.16+0.80*sqrt(h.y)), a=h.z*L_TAU+uTime*0.15*(h.x-0.5)+s*0.01; vec3 C,T,N,B; frameAt(s,C,T,N,B); vec3 p=C+(N*sin(a)-B*cos(a))*r; float dist=distance(p,uCam); vec4 q=uViewProjJ*vec4(p,1.0), k=uViewProjJ*vec4(p+T*(0.02+0.22*h.y*h.y*step(0.6,h.x)),1.0); if(q.w<1.2||k.w<1.0) return; float m=smoothstep(-0.2,0.8,(s-uFr.x)/uFr.y), sz=0.008+0.040*pow(fract(h.z*37.0),5.0), px=sz*t_ppm(q.w), hw=t_half(px), d=uLt.x-s; float tw=0.35+0.65*pow(0.5+0.5*sin(uTime*(1.5+3.0*h.x)+h.y*40.0),3.0);
      vC=mix(uDA,uDB,m)*tw*(uLt.y/(1.0+l_sq(d/uLt.z))*1.5+0.07)*smoothstep(2.0,7.0,dist)*exp(-dist/80.0); vec4 o=position.x<0.5?q:k; vec2 e=(k.xy/k.w-q.xy/q.w)*uRes; float L=length(e); vec2 dir=L>1e-3?e/L:vec2(1.0,0.0); o.xy+=(dir*(position.x*2.0-1.0)+vec2(-dir.y,dir.x)*position.y)*hw*2.0/uRes*o.w; vD=vec4(position.y*hw,px,(position.x-0.5)*(L+2.0*hw),L*0.5); gl_Position=o; }`, fragment: `${T_GLSL} varying vec3 vC; varying vec4 vD; void main(){ gl_FragColor=vec4(vC*t_hair(length(vec2(vD.x,max(abs(vD.z)-vD.w,0.0))),vD.y)*1.6,0.0); }` }), 'betweenDust', 6);
    fx(quad(lv >= 1 ? 13 : 7), fxMaterial(U, { name: 'betweenBeams', uniforms: u, vertex: /* glsl */ `${HEAD} varying vec4 vC; varying vec3 vD;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vD=vec3(0.0); const float D=17.0; float j=floor(uRide.z/D)+float(gl_InstanceID)+1.0; vec3 h=l_hash33(vec3(j,5.0,2.0)); float s=(j+0.7*h.x)*D; if(s>uLt.x-8.0) return; float m=smoothstep(-0.1,0.9,(s-uFr.x)/uFr.y), pool=smoothstep(0.40,0.66,textureLod(tNoise2,vec2(0.31+mix(0.1,-0.1,m),s/97.0),0.0).r); vec3 C,T,N,B; frameAt(s,C,T,N,B); float a=uSun.x+(h.y-0.5)*1.1, b=a+3.1416+(h.z-0.5)*0.8; vec3 A0=C+(N*sin(a)-B*cos(a))*(TR+0.5), A1=C+(N*sin(b)-B*cos(b))*(TR-0.2)-T*(5.0+6.0*h.z); vec3 ax=A1-A0, p=A0+ax*position.x, sd=normalize(cross(ax,p-uCam)); float w=(0.8+1.9*h.y)*(1.0+0.35*position.x); p+=sd*position.y*w; vD=vec3(position.x,position.y,j); vC=vec4(mix(uSA,uSB,m),pool*uSun.y*smoothstep(16.0,44.0,distance(C,uCam))*exp(-distance(C,uCam)/110.0)); if(m<0.5&&uFr.w>0.5&&uFr.w<1.5) vC.rgb*=h.x<0.5?vec3(0.30,0.40,1.0):h.x<0.8?vec3(1.0,0.28,0.30):vec3(1.0,0.75,0.35); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`, fragment: /* glsl */ `varying vec4 vC; varying vec3 vD; void main(){ float x=abs(vD.y), n=l_n2(vec2(vD.x*0.55+vD.z*0.37,vD.y*0.10+uTime*0.012),0.0).r, st=l_n2(vec2(vD.y*0.45+vD.z*0.21,vD.x*0.03+uTime*0.004),0.0).r; float k=smoothstep(1.0,0.35,x)*(0.35+1.1*st)*(0.55+0.9*n)*(1.0-0.72*vD.x)*smoothstep(0.0,0.05,vD.x); gl_FragColor=vec4(vC.rgb*vC.a*k*0.075,0.0); }` }), 'betweenBeams', 4);

    // ---- the exit: the place where he will arrive, seen through the mouth of the tunnel
    const self = this, pu = { tPicA: { get value() { return self.pic?.t.value ?? null; }, set value(_v) {} }, tPicZA: { get value() { return self.pic?.z.value ?? null; }, set value(_v) {} }, uPicA: { get value() { return self.pic?.w.value ?? null; }, set value(_v) {} } }; this.pic = picture(ctx, 'deep');
    this.end = new THREE.Mesh(new THREE.CircleGeometry(1, 72), gbufferMaterial(U, { name: 'betweenEnd', side: THREE.DoubleSide, uniforms: { ...u, ...pu }, vertex: /* glsl */ `${CURVE} uniform vec4 uEnd; varying vec3 vW; varying vec2 vP; varying float vD; void main(){ vec3 C,T,N,B; frameAt(uEnd.x,C,T,N,B); float c=cos(uEnd.w), s=sin(uEnd.w); vec3 n=N*c+B*s, b=B*c-N*s; vP=position.xy*uEnd.y; vW=C+n*vP.x+b*vP.y; vD=dot(C-uCam,T); vP-=vec2(dot(uCam-C,n),dot(uCam-C,b))*smoothstep(160.0,60.0,vD); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: /* glsl */ `${pictureGLSL('A')} uniform vec4 uEnd,uSt; uniform vec3 uEndC; uniform float uKeep; varying vec3 vW; varying vec2 vP; varying float vD;
      void main(){ float D=max(vD,1.0), k=uEnd.z/D; vec3 d=normalize(vec3(vP*k,-1.0)); float px=2.0*uCamNF.z/uRes.y*D*k; vec3 c=lookA(vec3(0.0),d,clamp(log2(max(px*430.0,1.0))-0.3,0.0,6.0)); c+=uEndC*(1.0-uPicA.z)*0.35*exp(-dot(vP,vP)*k*k*2.0); lucyOut(min(c,vec3(40.0))*mix(1.9,1.15,uSt.w),0.0,vec3(0.0,0.0,1.0),vec3(0.0),1.0,0.0); vec4 a=uPrevViewProj*vec4(vW,1.0), b=uPrevViewProj*vec4(vW-uPlayerVel*uDt*uKeep,1.0); gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }` })); this.end.frustumCulled = false; this.end.name = 'betweenEnd'; this.end.renderOrder = 5; this.scene.add(this.end);
    fx(new THREE.PlaneGeometry(2, 2), fxMaterial(U, { name: 'betweenGlow', uniforms: u, depthTest: false, vertex: `${T_GLSL}${CURVE} uniform vec4 uEnd,uLt; varying vec2 vP; varying float vK; void main(){ vec3 C,T,N,B; frameAt(uEnd.x,C,T,N,B); vec4 q=uViewProjJ*vec4(C,1.0); float R=uEnd.y*t_ppm(max(q.w,1.0)); vP=position.xy; vK=smoothstep(uRes.y*0.20,uRes.y*0.02,R); q.xy+=position.xy*uRes.y*0.62/uRes*q.w; gl_Position=q.w<1.0||vK<=0.0?vec4(2.0,2.0,2.0,1.0):q; }`, fragment: `uniform vec3 uEndC; varying vec2 vP; varying float vK; void main(){ float r=length(vP), a=atan(vP.y,vP.x)/L_TAU; float ra=l_n2(vec2(a*2.0,0.21+uTime*0.003),1.0).g*l_n2(vec2(a*5.0+0.3,0.7-uTime*0.004),1.0).g; gl_FragColor=vec4(uEndC*vK*smoothstep(1.0,0.4,r)*(0.10*exp(-r*r*14.0)+0.42*ra*exp(-r*4.6)),0.0); }` }), 'betweenGlow', 9);

    // ---- what lights the rider: the inside of the tube, and one lamp from where he is going
    this.env = new EnvBaker(ctx.renderer, U, /* glsl */ `vec3 env(vec3 d){ float z=-d.z, a=atan(d.x,-d.y); vec3 c=vec3(0.008,0.009,0.014); for(int i=0;i<4;i++){ float s=-0.7+0.42*float(i); c+=mix(vec3(1.0,0.60,0.24),vec3(0.70,0.84,1.0),step(0.5,fract(float(i)*0.5)))*exp(-l_sq((z-s)/0.05))*(0.6+0.5*sin(a*2.0+float(i)*1.7))*0.9; } c+=vec3(1.0,0.86,0.70)*exp((z-1.0)*22.0)*9.0; c+=vec3(1.0,0.85,0.68)*pow(max(d.x*0.6+d.y*0.8,0.0),10.0)*1.6; return c; }`); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 0.9; this.scene.add(this.key, this.key.target);
    this.views = { play: {}, t15: { t: 1.15 }, t30: { t: 2.3 }, t50: { t: 3.9 }, t70: { t: 5.2 }, t85: { t: 6.1 } };
    const q = (ctx.params?.get?.('route') ?? 'nave-sea').split('-') as RealmId[]; this.route(q[0] ?? null, q[1] ?? 'deep', new THREE.Color(1, 0.8, 0.5)); if (ctx.params?.get?.('open')) this.ready = 1;
  }

  route(from: RealmId | null, to: RealmId, _color: THREE.Color) {
    const u = this.u; this.to = to; const A = WORLDS[from ?? 'test'] ?? WORLDS.test, B = WORLDS[to] ?? WORLDS.test; matter(this.ctx, from, to); this.pic = picture(this.ctx, to); u.uEndC.value.set(...B.end); u.uDA.value.set(...A.dust); u.uDB.value.set(...B.dust); u.uSA.value.set(...A.sky); u.uSB.value.set(...B.sky); u.uFr.value.w = A.k; this.exitColor.copy(floodOf(to));
    for (const [c, W] of [[this.a, A], [this.b, B]] as [Coat, World][]) { c.W = W; c.wall.geometry = this.dress(W.geo); c.mw.uniforms.uG.value.set(W.na, W.p, 0, W.k); c.mw.uniforms.uPt.value.y = W.th; c.ex.visible = !!W.ex; if (W.ex) { c.ex.geometry = this.dress(W.k === 2 ? 'drop' : W.ex); c.me.uniforms.uG.value.set(W.en, W.ep, 0, W.k); c.me.uniforms.uPt.value.y = 1; } }
    const seed = (this.song = (this.song * 7 + 3 + A.k * 5 + B.k * 11) % 97); u.uPh.value.set(seed * 1.37, seed * 2.11 + 1, seed * 0.73 + 2, seed * 3.17); u.uSt.value.set(1e6, 1, 1e6, 0); for (const c of u.uCk.value) c.set(0, 0, -100, 0); u.uSun.value.set(2.3 + (seed % 3) * 0.35, 1);
    this.s = 0; this.th = this.cth = 0.35; this.om = 0; this.v = 104; this.t = 0; this.p = 0; this.cut = 0; this.leap = 0; this.h = 0; this.lag = 0; this.opened = -1; this.done = false; this.ready = 0;
    this.at(0, this.fr); this.place(); const T = this.fr.t; this.spawn = { position: this.last.clone(), yaw: Math.atan2(-T.x, -T.z), pitch: Math.asin(T.y), speed: this.v };
  }
  /** each mesh needs its own count of pieces, the vertices are shared */
  private own = new Map<string, THREE.InstancedBufferGeometry[]>();
  private dress(k: string) { const all = this.own.get(k) ?? []; this.own.set(k, all); const used = new Set([this.a.wall, this.a.ex, this.b.wall, this.b.ex].map(m => m.geometry as any)); let g = all.find(x => !used.has(x)); if (!g) { const o = this.geos[k]; g = new THREE.InstancedBufferGeometry(); g.setIndex(o.index); g.setAttribute('position', o.attributes.position); g.setAttribute('normal', o.attributes.normal); g.instanceCount = 0; all.push(g); } return g; }

  /** the centre line and its frame, as in the shaders */
  private at(s: number, o: Frame) {
    const p = this.u.uPh.value, q = this.u.uStr.value, S = this.u.uSt.value; let x = BX[0] * Math.sin(s / BX[1] + p.x) + BX[2] * Math.sin(s / BX[3] + p.y), y = BY[0] * Math.sin(s / BY[1] + p.z) + BY[2] * Math.sin(s / BY[3] + p.w), dx = (BX[0] / BX[1]) * Math.cos(s / BX[1] + p.x) + (BX[2] / BX[3]) * Math.cos(s / BX[3] + p.y), dy = (BY[0] / BY[1]) * Math.cos(s / BY[1] + p.z) + (BY[2] / BY[3]) * Math.cos(s / BY[3] + p.w);
    if (s > S.x) { const k = S.y, d = s - S.x; x = lerp(q.x + q.z * d, x, k); y = lerp(q.y + q.w * d, y, k); dx = lerp(q.z, dx, k); dy = lerp(q.w, dy, k); }
    o.c.set(x, y, -s); o.t.set(dx, dy, -1).normalize(); o.n.crossVectors(o.t, UP).normalize(); o.b.crossVectors(o.n, o.t); return o;
  }
  private radius(s: number) { const S = this.u.uSt.value, x = s - S.z + BELL; return TR + (FLARE / 2) * (Math.sqrt(x * x + 400) + x) * S.w; }
  /** where the rider is: `last` = position, `U0` = away from the wall under him. Near the exit he leaves the wall and flies through its middle */
  private place() { const F = this.at(this.s, this.fr), u = this.leap, c = Math.cos(Math.PI * u), free = smooth(-BELL + 15, -70, this.s - this.u.uSt.value.z), r = lerp((TR - HOVER - this.h) * (u > 0 ? c : 1), TR * 0.34, free); const sn = Math.sin(this.th), cs = Math.cos(this.th); this.last.copy(F.c).addScaledVector(F.n, sn * r).addScaledVector(F.b, -cs * r); const turn = u > 0 ? Math.PI * smooth(0.12, 0.88, u) * this.leapDir : 0; const a = this.th + turn; this.U0.set(0, 0, 0).addScaledVector(F.n, -Math.sin(a)).addScaledVector(F.b, Math.cos(a)); }

  enter() {
    const P = this.ctx.player as any, self = this; this.at(this.s, this.fr); this.place(); this.pose(0); P.frozen = true; P.up.copy(this.U0); P.mode = 'ride';
    // the ride happens before the body is posed, so that body, lens and light always belong to the same instant
    P.update = function (dt: number) { const p0 = self.g0.copy(P.pos); if (dt > 0) self.ride(dt); Object.getPrototypeOf(P).update.call(P, dt); P.prevPos.copy(p0); P.lastTurn = 0; }; this.held = true; this.ctx.rig.override = this.lens; this.update(0);
  }
  exit() { const P = this.ctx.player as any; if (this.held) { delete P.update; P.frozen = false; P.up.set(0, 1, 0); this.held = false; } if (this.ctx.rig.override === this.lens) this.ctx.rig.override = null; }

  private pose(dt: number) { const P = this.ctx.player; if (dt > 0) { this.g1.copy(this.last).sub(P.pos).divideScalar(dt); this.g1.clampLength(0, 420); P.accel.copy(this.g1).sub(P.vel).divideScalar(dt).multiplyScalar(0.22).clampLength(0, 60); P.vel.copy(this.g1); } else P.vel.copy(this.fr.t).multiplyScalar(this.v); P.pos.copy(this.last); }
  /** the board breaks the wall: a crack runs from it over the pieces ahead */
  private crack(k: number) { const c = this.u.uCk.value[this.ck++ % 3]; c.set(this.s + 9, this.th - Math.round(this.th / TAU) * TAU, this.ctx.U.uTime.value, k); }
  /** one step of the ride */
  private ride(dt: number) {
    const { ctx } = this, P = ctx.player as any, inp = ctx.input, S = this.u.uSt.value; if (!ctx.rig.override) ctx.rig.override = this.lens; if (this.t === 0 && ctx.pipeline.transition.uTrans.value.y > 0.5) return; /* still covered: the ride begins when the light lifts */ this.t += dt;
    // the hand
    const hand = clamp(inp.move.x + clamp((-inp.look.x / Math.max(dt, 1e-3)) * 0.42, -1.3, 1.3), -1.4, 1.4); P.carve += (clamp(hand, -1, 1) - P.carve) * damp(dt, 0.12); const want = inp.surge, was = P.surge; P.surge += (want - P.surge) * damp(dt, want > P.surge ? 0.16 : 0.5); P.thrust = Math.max(0, inp.move.y);
    if (was < 0.35 && P.surge >= 0.35) { ctx.events.emit('surge', { on: true }); ctx.audio.play('surge'); ctx.rig.kick(0.4); inp.rumble(0.35, 0.5, 160); } if (was > 0.3 && P.surge <= 0.3 && want < 0.1) ctx.events.emit('surge', { on: false });
    this.lag -= dt; if (inp.pulse && this.lag <= 0) { this.lag = 0.22; P.pulse(); } if (inp.trick) P.doTrick(inp.trick.type, inp.trick.dir); if (inp.jump && !this.leap && !this.done) { this.leap = 1e-4; this.leapDir = hand >= 0 ? 1 : -1; ctx.events.emit('jump', {}); ctx.audio.play('jump'); }
    // the change: a clock, his carving, and the news that the next world is there. Without the news it waits, almost ripe
    const cv = Math.abs(P.carve); this.p = Math.min(1, this.p + dt * ((this.ready >= 1 ? 1 / RIDE : (1 / RIDE) * (this.p < 0.40 ? 1 : Math.max(0, 0.55 - this.p) * 1.4)) + (this.ready >= 1 || this.p < 0.53 ? 0.10 * cv : 0))); this.cut += dt * (cv + 0.5 * P.surge); if (this.cut > 0.42) { this.cut = 0; this.crack(0.55 + 0.45 * cv); }
    // speed, and the place on the wall: the bend throws him outwards, the hand carves against it
    const open = this.opened >= 0; this.v += ((open ? 96 : 90) + 50 * P.surge - this.v) * damp(dt, 0.7); const F = this.at(this.s, this.fr); this.s += (this.v * dt) / Math.hypot(1, F.t.x / F.t.z, F.t.y / F.t.z); const A = this.at(this.s + 9, this.fa); const cx = A.t.dot(F.n) - F.t.dot(F.n), cy = A.t.dot(F.b) - F.t.dot(F.b); const pull = (-cx * Math.cos(this.th) - cy * Math.sin(this.th)) * (this.v / 9) * 1.25; this.om += (hand * 2.5 + pull * (1 - 0.6 * Math.abs(hand)) - this.om) * damp(dt, 0.24); this.th += this.om * dt * (this.leap ? 0.3 : 1);
    if (this.leap) { this.leap += dt / 0.92; if (this.leap >= 1) { this.leap = 0; this.th += Math.PI * this.leapDir; this.crack(1); ctx.events.emit('land', { speed: 15, kind: 'light' }); ctx.audio.play('land', { gain: 0.5 }); ctx.rig.kick(0.12); inp.rumble(0.5, 0.3, 120); } }
    // the exit: the light at the end stops running away, the tube straightens out of sight and opens like a bell
    if (!open && this.ready >= 1 && this.t > LEAST && this.p > RIPE) { this.opened = this.t; const a = this.s + AHEAD, o = this.at(a, this.fa); this.u.uStr.value.set(o.c.x, o.c.y, o.t.x / -o.t.z, o.t.y / -o.t.z); S.set(a, 1, this.s + EXIT, 0); ctx.audio.play('shimmer', { gain: 0.7, rate: 0.8 }); }
    if (this.opened >= 0) { const k = this.t - this.opened; S.y = 1 - smooth(0, 0.9, k); S.w = smooth(0.0, 1.1, k); if (S.z - (this.s - 6) < 34 && k > 0.6) this.done = true; }
    this.place(); this.pose(dt); P.mode = this.leap ? 'air' : S.z - this.s < BELL - 25 ? 'fly' : 'ride'; P.up.copy(this.U0).normalize(); this.hit.n.copy(P.up); this.hit.y = P.pos.y - (P.up.y > 0.25 ? HOVER / P.up.y : 30); P.ground = P.mode === 'ride' ? this.hit : null; P.height = this.leap ? 4 : HOVER; const T = this.fr.t; ctx.rig.yaw = Math.atan2(-T.x, -T.z); ctx.rig.pitch = Math.asin(clamp(T.y, -1, 1)); P.addFlow(dt * 0.03 * Math.abs(P.carve));
  }

  /** the lens hangs behind him and rolls with the wall */
  private lens = (S: CineState, dt: number) => {
    const P = this.ctx.player, u = this.leap, goal = this.th + (u > 0 ? Math.PI * smooth(0.05, 0.95, u) * this.leapDir : 0); if (this.ctx.rig.cut) this.cth = goal; this.cth += (goal - this.cth) * damp(dt, 0.15); const near = smooth(-BELL + 15, -60, this.s - this.u.uSt.value.z); const d = 5.6 + 1.5 * P.surge + 0.9 * near, F = this.at(this.s - d, this.fl), lift = u > 0 ? Math.sin(Math.PI * u) : 0, r = (TR - 2.75) * (1 - 0.72 * lift) * (1 - 0.86 * near), sn = Math.sin(this.cth), cs = Math.cos(this.cth); S.pos.copy(F.c).addScaledVector(F.n, sn * r).addScaledVector(F.b, -cs * r); this.u0.set(0, 0, 0).addScaledVector(F.n, -sn).addScaledVector(F.b, cs);
    const A = this.at(this.s + 34, this.fa), q = TR * 0.30 * (1 - 0.8 * lift) * (1 - near); S.target.copy(A.c).addScaledVector(A.n, sn * q).addScaledVector(A.b, -cs * q); this.g1.copy(S.target).sub(S.pos).normalize(); this.r0.crossVectors(this.g1, UP).normalize(); this.g0.crossVectors(this.r0, this.g1); S.roll = Math.atan2(-this.u0.dot(this.r0), this.u0.dot(this.g0)) - P.carve * 0.10; S.fov = 74 + 12 * P.surge; S.dof = 0; S.focus = d;
  };

  update(dt: number) {
    const u = this.u, S = u.uSt.value, d = 5.6 + 1.5 * this.ctx.player.surge, lens = this.s - d; void dt; u.uRide.value.set(this.s, this.th - Math.round(this.th / TAU) * TAU, lens, this.cth);
    // the light at the end: he saw it in the door, it draws back before him and pulls the tunnel out of the world he leaves
    const open = this.opened >= 0, away = 26 + (EXIT - 26) * smooth(0, 1.5, this.t), sE = open ? S.z : this.s + away, D = sE - lens; u.uLt.value.set(sE, open ? lerp(7, 9, S.w) : lerp(9, 7, smooth(0, 1.2, this.t)), open ? lerp(44, 52, S.w) : 44, S.w); { /* as much of the horizon as the mouth can hold: from afar the picture is drawn together, near by it is true */ let c = 9; for (let x = 12; x <= D; x += 6) c = Math.min(c, this.radius(lens + x) / x); u.uEnd.value.set(sE + 5 * S.w, open ? lerp(TR * 1.12, 84, S.w) : TR * 1.12, Math.max(1, 0.66 / c), this.cth); } u.uKeep.value = smooth(60, 8, D);
    const F = this.s - 62 + 170 * Math.pow(1 - Math.min(this.p / 0.6, 1), 1.7), W = 48, left = 1 - smooth(0.50, 0.86, this.p); u.uFr.value.x = F; u.uFr.value.y = W;
    const rows = (m: THREE.Mesh, mt: THREE.ShaderMaterial, n: number, step: number, a: number, b: number) => { const j0 = Math.floor(a / step), j1 = Math.ceil(b / step); mt.uniforms.uG.value.z = j0; const c = Math.max(0, (j1 - j0) * n); (m.geometry as THREE.InstancedBufferGeometry).instanceCount = c; m.visible = c > 0; };
    for (const c of [this.a, this.b]) { const W0 = c.W, old = c === this.a, f0 = Math.min(sE + 3, old ? (left > 0 ? Math.max(F + W * 1.6, lens + 120) : 0) : 1e9), a0 = lens - (W0.k === 3 ? 17 : 9), from = old ? a0 : Math.max(a0, F - W * 0.4); c.mw.uniforms.uF.value.set(F, W, old ? 1 : -1, left); c.me.uniforms.uF.value.copy(c.mw.uniforms.uF.value); rows(c.wall, c.mw, W0.na, W0.p, from, old && left <= 0 ? from : f0); if (W0.ex) rows(c.ex, c.me, W0.en, W0.ep, from - 20, old && left <= 0 ? from - 20 : Math.min(f0, lens + 200)); }
    // the light outside turns slowly round the tube, and lights the rider too
    const fr = this.fr, az = u.uSun.value.x, k = S.w, m = smooth(0.2, 0.5, this.p); u.uSun.value.y = lerp(this.a.W.sun, this.b.W.sun, m); u.uSunD.value.set(0, 0, 0).addScaledVector(fr.n, Math.sin(az)).addScaledVector(fr.b, -Math.cos(az)).addScaledVector(fr.t, 0.5).normalize(); const e = u.uEndC.value, a = u.uSA.value, b = u.uSB.value; this.key.color.setRGB(lerp(lerp(a.x, b.x, m), e.x, 0.5 + 0.5 * k), lerp(lerp(a.y, b.y, m), e.y, 0.5 + 0.5 * k), lerp(lerp(a.z, b.z, m), e.z, 0.5 + 0.5 * k)); this.key.intensity = 2.2 + 2.2 * k; this.key.position.copy(this.ctx.player.pos).addScaledVector(fr.t, 20).addScaledVector(u.uSunD.value, 12); this.key.target.position.copy(this.ctx.player.pos); this.key.target.updateMatrixWorld();
  }
  dispose() { this.env?.dispose(); for (const g of [...Object.values(this.geos), ...[...this.own.values()].flat()]) g.dispose(); super.dispose(); }
}
