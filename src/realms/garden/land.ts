import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { COMMON } from '../../core/glsl';
import { Pass, makeRT } from '../../core/pass';
import { gbufferMaterial, sunShadowUniforms } from '../../core/scene-kit';
import { MOUND_GLSL, HEART, POOL_Y, TREE_Y, mound } from './treeform';
import { FAR, GARDEN, LIT, NEAR, Shared, LAMP_Y } from './shared';

/** The brook: from the old stump's spring down to the lowlands. x, z, water level, half width */
export const BROOK: [number, number, number, number][] = [
  [42, 128, 27.4, 1.2], [58, 158, 21.5, 1.6], [22, 200, 17.2, 2.0], [-46, 236, 14.2, 2.4], [-70, 292, 12.2, 2.8], [-8, 338, 10.6, 3.2], [58, 384, 9.2, 3.4], [44, 440, 8.0, 3.8], [-36, 474, 7.0, 4.2], [-104, 520, 6.1, 5.0],
  [-92, 580, 5.2, 6.4], [-20, 618, 4.5, 5.2], [18, 668, 3.9, 5.0], [-48, 716, 3.3, 5.4], [-150, 744, 2.7, 6.0], [-236, 806, 2.1, 6.4], [-270, 900, 1.4, 6.8], [-362, 980, 0.7, 7.4], [-430, 1110, 0.0, 8.0], [-560, 1230, -0.8, 8.6], [-640, 1420, -1.8, 9.0], [-860, 1620, -3.0, 10.0], [-1300, 1900, -5.0, 11.0]];
export const SPAWN = { x: 6, z: 852 };

const HEIGHT = COMMON + MOUND_GLSL + /* glsl */ `
uniform vec4 uBr[${BROOK.length}];
vec2 gg(vec2 i){ vec2 h=l_hash22(i)*2.0-1.0; return h/(length(h)+1e-3)*1.1; }
float gn(vec2 p){ vec2 i=floor(p), f=p-i; vec2 u=f*f*f*(f*(f*6.0-15.0)+10.0); return mix(mix(dot(gg(i),f),dot(gg(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(gg(i+vec2(0,1)),f-vec2(0,1)),dot(gg(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y); }
float amba(vec2 p, vec2 c, float r, float h, float seed){ float d=length(p-c); float a=atan(p.y-c.y,p.x-c.x); d+=r*(0.16*sin(a*3.0+seed)+0.10*sin(a*7.0+seed*2.3)+0.35*gn(p*0.0021+seed)); float q=1.0-d/r; float s=0.0; s+=smoothstep(-0.55,0.10,q)*0.34; s+=smoothstep(0.10,0.17,q)*0.26; s+=smoothstep(0.17,0.42,q)*0.06; s+=smoothstep(0.42,0.50,q)*0.27; s+=smoothstep(0.5,1.0,q)*0.07; return s*h; }
float height(vec2 p, bool fine){
  float r=length(p); vec2 w=vec2(gn(p*0.0021+3.1),gn(p*0.0021+17.7));
  float roll=20.0*gn(p*0.00155+5.3)+9.0*gn(p*0.0039+2.2)+8.5;
  /* surf: warped, lopsided crests lying across the way to the tree */
  float ph=(dot(p,vec2(0.27,0.963))+w.x*120.0)*0.0455+w.y*1.7; float env=clamp(0.62+0.75*gn(p*0.0046+9.0),0.12,1.25); float surf=6.4*sin(ph+0.45*sin(ph))*env;
  float small=0.75*gn(p*0.031+1.7)+0.28*gn(p*0.083+4.0);
  float h=roll+(fine?surf+small:surf*smoothstep(5000.0,2500.0,r));
  /* the hill you arrive on, falling away towards the tree */
  vec2 s=p-vec2(${SPAWN.x.toFixed(1)},${(SPAWN.z + 26).toFixed(1)}); float hill=exp(-(s.x*s.x/(210.0*210.0)+s.y*s.y/(s.y<0.0?118.0*118.0:230.0*230.0))); h=mix(h,41.0+0.12*small,hill*smoothstep(0.0,0.75,hill));
  /* far country: the rim rises, open towards the sun; flat-topped ambas stand in the haze */
  float az=dot(p/max(r,1.0),vec2(-0.2334,-0.9724)); float rim=smoothstep(1500.0,6500.0,r); h+=rim*(110.0*gn(p*0.0006+1.0)+85.0+38.0*gn(p*0.0019))*mix(1.0,0.16,smoothstep(0.93,0.995,az));
  if(r>1300.0){ h+=amba(p,vec2(-2350.0,-1850.0),760.0,430.0,1.0)+amba(p,vec2(-1500.0,-3300.0),620.0,300.0,2.7)+amba(p,vec2(1750.0,-2700.0),820.0,520.0,4.1)+amba(p,vec2(3300.0,-1500.0),900.0,460.0,5.9)+amba(p,vec2(-3700.0,-400.0),900.0,390.0,7.7)+amba(p,vec2(2700.0,1700.0),760.0,350.0,8.4)+amba(p,vec2(-2500.0,2500.0),700.0,330.0,9.9)+amba(p,vec2(600.0,-4700.0),700.0,240.0,11.0); }
  /* the tree's own ground */
  h=mix(g_mound(p),h,smoothstep(262.0,430.0,r));
  h=mix(h,min(h,26.5),smoothstep(26.0,23.0,distance(p,vec2(${HEART.x.toFixed(2)},${HEART.z.toFixed(2)}))));
  /* the brook cuts its valley */
  float bd=1e5, lv=0.0, hw=2.0; for(int i=0;i<${BROOK.length - 1};i++){ vec2 a=uBr[i].xy,b=uBr[i+1].xy; vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); float d=length(pa-ba*t); if(d<bd){ bd=d; lv=mix(uBr[i].z,uBr[i+1].z,t); hw=mix(uBr[i].w,uBr[i+1].w,t); } }
  bd+=(gn(p*0.05)*1.6+gn(p*0.021+4.0)*2.0)*smoothstep(0.5,4.0,bd); float bank=lv+0.35+(bd-hw)*0.045+pow(max(bd-hw,0.0)*0.055,2.0)*1.4; float bed=lv-1.1*(1.0-l_sq(clamp(bd/hw,0.0,1.0))); float val=bd<hw?bed:bank; float k=smoothstep(hw+2.0,hw+75.0,bd); if(r>150.0||bd<hw+14.0) h=min(h,mix(val,h,k)); if(bd<hw+3.0) h=mix(val,h,smoothstep(hw,hw+3.0,bd));
  return h; }
`;

const LEVELS = 8, LEAF = 64, GRID = 32; const RANGE = [120, 250, 520, 1080, 2250, 4700, 9800, 1e9];

/** Rolling country: baked height maps shared by pixels and physics, drawn with a morphing quadtree. */
export class Land {
  readonly mesh: THREE.Mesh; private hN!: Float32Array; private hF!: Float32Array; private nN = 2048; private nF = 768; private sh: THREE.WebGLRenderTarget; private site: Pass; private rts: THREE.WebGLRenderTarget[] = []; private inst: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry; private mm = new Float32Array(0); private mmN = 0; readonly sunAt = new THREE.Vector3(9, 9, 9);
  private frus = new THREE.Frustum(); private box = new THREE.Box3(); private pm = new THREE.Matrix4(); count = 0;
  constructor(private ctx: Ctx, private G: Shared, sun: any) {
    this.nN = ctx.quality.level >= 2 ? 2048 : 1024; const g = this.geo = new THREE.InstancedBufferGeometry(); const P: number[] = [], I: number[] = []; for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) P.push(i / GRID, 0, j / GRID); for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * (GRID + 1) + i; I.push(a, a + GRID + 1, a + 1, a + 1, a + GRID + 1, a + GRID + 2); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(4 * 400), 4); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', this.inst); g.instanceCount = 0;
    const m = gbufferMaterial(ctx.U, { name: 'garden.land', uniforms: { ...G.u, ...sunShadowUniforms(sun) }, vertex: GARDEN + /* glsl */ `
      attribute vec4 iN; varying vec3 vW; varying vec3 vN;
      void main(){ vec2 g=position.xz; float R=iN.w; vec2 p=iN.xy+g*iN.z; float d=distance(p,uCam.xz); float k=clamp((d/R-0.68)/0.26,0.0,1.0); vec2 f=fract(g*${(GRID / 2).toFixed(1)})*${(2 / GRID).toFixed(6)}; p-=f*iN.z*k; vec4 h=g_hn(p); vW=vec3(p.x,h.x,p.y); vN=h.yzw; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: LIT + /* glsl */ `
      varying vec3 vW; varying vec3 vN;
      void main(){ vec2 p=vW.xz; vec4 h=g_hn(p); vec3 n=normalize(h.yzw); vec3 V=normalize(uCam-vW); float d=distance(uCam,vW); vec4 s=g_site(p); vec3 v=g_vary(p); vec3 w=g_wind(p); float root=g_root(p); vec4 det=texture(tNoise2,p*0.31), det2=texture(tNoise2,p*0.047);
        float up=mix(0.0,0.75,smoothstep(30.0,200.0,d)); float vis=smoothstep(s.x-0.25,s.x+1.1,up)*g_crown(vW+vec3(0.0,0.6,0.0),6.0); vec3 lamp=g_lamp(vW,n,up+0.3,s.y);
        /* far: a field. near: what lies between the stems */
        vec3 alb; float af; vec3 far=g_canopy(vW,n,V,v,vis,w.z,lamp,alb,af); float slope=1.0-n.y; float rock=smoothstep(0.30,0.55,slope+(det2.g-0.5)*0.25);
        vec3 soil=mix(vec3(0.020,0.016,0.010),vec3(0.052,0.046,0.020),det.r*det.r); soil=mix(soil,vec3(0.018,0.040,0.012),smoothstep(0.45,0.7,det2.r)); vec3 bump=normalize(n+vec3(det.r-0.5,0.0,det.g-0.5)*0.9);
        float wet=smoothstep(2.6,0.2,abs(s.w)<0.02?0.0:3.0)*0.0; float cover=s.w; float k=mix(smoothstep(14.0,170.0,d),0.0,1.0-smoothstep(0.02,0.35,cover)); float sh=d<150.0?l_sunShadow(vW):1.0; float nl=max(dot(bump,uSunDir),0.0); float inGrass=mix(1.0,0.16,cover);
        vec3 amb=g_amb(bump)*soil*mix(0.9,0.30,cover)*smoothstep(-0.6,2.6,root); vec3 near=amb+(uSunCol*nl*vis*sh*inGrass+lamp*mix(1.0,0.45,cover)*0.32+l_riderGlow(vW,bump))*soil/L_PI*2.2; near+=soil*0.0;
        /* cliffs of the ambas: banded basalt that drinks the last light */
        if(rock>0.01){ float band=texture(tNoise2,vec2(vW.y*0.021,(p.x+p.y)*0.0012)).r, fl=texture(tNoise2,vec2((p.x-p.y)*0.012,vW.y*0.0021)).g; vec3 ra=mix(vec3(0.050,0.040,0.036),vec3(0.135,0.088,0.060),band)*(0.55+0.7*fl); float nr=max(dot(n,uSunDir),0.0); vec3 rc=ra*(uSunCol*nr*vis*0.4+g_amb(n)*0.8+lamp*0.3); far=mix(far,rc,rock); near=mix(near,rc,rock); alb=mix(alb,ra,rock); }
        vec3 c=mix(near,far,k); float a=mix(l_luma(amb)/max(l_luma(near),1e-4),af,k); vec2 bl=g_bloom(p); float spec=l_hash12(floor(p*1.4)); c+=(vec3(1.0,0.58,0.20)*bl.y*(0.25+0.9*spec*spec)+vec3(1.0,0.55,0.62)*bl.x*uNight*0.020*smoothstep(0.55,0.75,v.y))*k*cover; vec4 so=g_song(vW); c+=vec3(1.0,0.66,0.28)*so.z*0.10*mix(0.4,1.0,k);
        lucyOut(c,clamp(a,0.0,1.0)*mix(1.0,0.5,k),mix(bump,n,k),mix(soil,alb,k),0.92,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.name = 'land';
    this.sh = makeRT(1024, 1024, { type: THREE.HalfFloatType, name: 'garden.site' }); this.rts.push(this.sh);
    this.site = new Pass(COMMON + /* glsl */ `uniform highp sampler2D tH; uniform vec3 uSun; layout(location=0) out vec4 o; uniform vec4 uBr[${BROOK.length}];
      float h(vec2 p){ vec4 t=textureLod(tH,p/${(NEAR * 2).toFixed(1)}+0.5,0.0); return t.x+t.y; }
      void main(){ vec2 p=(vUv-0.5)*${(NEAR * 2).toFixed(1)}; float h0=h(p); vec2 s=normalize(uSun.xz); float te=uSun.y/max(length(uSun.xz),1e-4); float c=-20.0; float j=l_ign(gl_FragCoord.xy); for(int i=0;i<44;i++){ float t=(float(i)+0.5+0.5*j)/44.0; t=6.0+t*t*1500.0; vec2 q=p+s*t; if(max(abs(q.x),abs(q.y))>${(NEAR - 8).toFixed(1)}) break; c=max(c,h(q)-t*te-h0); }
        float D=length(p), L=-20.0; vec2 dl=-p/max(D,1.0); for(int i=0;i<30;i++){ float t=(float(i)+0.5+0.5*j)/30.0; t=t*t*min(D*0.8,900.0)+4.0; float f=t/max(D,5.0); if(f>0.9) break; L=max(L,(h(p+dl*t)-${LAMP_Y.toFixed(1)}*f)/(1.0-f)-h0); }
        float m=0.0; for(int i=0;i<16;i++){ float a=float(i)*2.39996, r=18.0+float(i)*9.0; m+=h(p+vec2(cos(a),sin(a))*r); } m=m/16.0-h0;
        float bd=1e5,hw=2.0; for(int i=0;i<${BROOK.length - 1};i++){ vec2 a=uBr[i].xy,b=uBr[i+1].xy; vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); float d=length(pa-ba*t)-mix(uBr[i].w,uBr[i+1].w,t); bd=min(bd,d); } float g=smoothstep(0.6,3.4,bd); g*=smoothstep(${(HEART.r + 1).toFixed(1)},${(HEART.r + 6).toFixed(1)},distance(p,vec2(${HEART.x.toFixed(2)},${HEART.z.toFixed(2)}))); vec2 e=vec2(4.0,0.0); float sl=length(vec2(h(p+e.xy)-h(p-e.xy),h(p+e.yx)-h(p-e.yx)))/8.0; g*=smoothstep(0.85,0.55,sl);
        o=vec4(clamp(c,-20.0,300.0),clamp(L,-20.0,300.0),m,g); }`, { tH: { value: null }, uSun: { value: new THREE.Vector3() }, uBr: { value: BROOK.map(b => new THREE.Vector4(...b)) } }, { name: 'garden.site' });
  }
  async bake() {
    const r = this.ctx.renderer, uBr = { value: BROOK.map(b => new THREE.Vector4(...b)) }; const one = async (n: number, half: number, fine: boolean) => {
      const raw = makeRT(n, n, { type: THREE.FloatType, filter: THREE.NearestFilter, name: 'garden.h' }); const p = new Pass(HEIGHT + `layout(location=0) out vec4 o; void main(){ o=vec4(height((vUv-0.5)*${(half * 2).toFixed(1)},${fine}),0.0,0.0,1.0); }`, { uBr }, { name: 'garden.height' }); p.render(r, raw); p.dispose(); await this.ctx.breathe();
      const H = new Float32Array(n * n), rows = 128, tmp = new Float32Array(n * rows * 4); for (let y = 0; y < n; y += rows) { r.readRenderTargetPixels(raw, 0, y, n, rows, tmp); for (let i = 0, k = y * n; i < n * rows; i++) H[k + i] = tmp[i * 4]; if (y % 512 === 0) await this.ctx.breathe(); }
      const rt = makeRT(n, n, { type: THREE.HalfFloatType, name: 'garden.hn' }); const q = new Pass(/* glsl */ `uniform highp sampler2D tR; layout(location=0) out vec4 o; void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tR,0)-1; float h=texelFetch(tR,p,0).r; float a=floor(h*0.25+0.5)*4.0; float e=${((half * 2) / n).toFixed(4)}; float x=texelFetch(tR,clamp(p+ivec2(1,0),ivec2(0),m),0).r-texelFetch(tR,clamp(p-ivec2(1,0),ivec2(0),m),0).r, z=texelFetch(tR,clamp(p+ivec2(0,1),ivec2(0),m),0).r-texelFetch(tR,clamp(p-ivec2(0,1),ivec2(0),m),0).r; vec3 n=normalize(vec3(-x,2.0*e,-z)); o=vec4(a,h-a,n.x,n.z); }`, { tR: { value: raw.texture } }, { name: 'garden.normal' }); q.render(r, rt); q.dispose(); raw.dispose(); this.rts.push(rt); return [H, rt.texture] as const; };
    const [hN, tN] = await one(this.nN, NEAR, true), [hF, tF] = await one(this.nF, FAR, false); this.hN = hN; this.hF = hF; this.G.u.tGH.value = tN; this.G.u.tGF.value = tF; this.G.u.tGS.value = this.sh.texture; r.setRenderTarget(null);
    // coarse min/max for culling
    const c = 64, M = this.mmN = Math.round((FAR * 2) / c / 1); this.mm = new Float32Array(M * M * 2); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let lo = 1e9, hi = -1e9; const x0 = -FAR + i * c, z0 = -FAR + j * c; const st = Math.max(Math.abs(x0), Math.abs(z0)) < NEAR ? 4 : 2; for (let b = 0; b <= st; b++) for (let a = 0; a <= st; a++) { const h = this.h(x0 + (a / st) * c, z0 + (b / st) * c); lo = Math.min(lo, h); hi = Math.max(hi, h); } this.mm[(j * M + i) * 2] = lo - 2; this.mm[(j * M + i) * 2 + 1] = hi + 3; }
  }
  /** shadow heights for the current sun; cheap enough to follow a sinking sun */
  relight(sun: THREE.Vector3) { if (this.sunAt.distanceTo(sun) < 0.004) return false; this.sunAt.copy(sun); const s = this.site; s.u.tH.value = this.G.u.tGH.value; s.u.uSun.value.copy(sun); const r = this.ctx.renderer, o = r.getRenderTarget(); s.render(r, this.sh); r.setRenderTarget(o); return true; }
  /** bilinear height, same texels as the GPU */
  h(x: number, z: number) { const near = Math.max(Math.abs(x), Math.abs(z)) < NEAR - 8; const n = near ? this.nN : this.nF, H = near ? this.hN : this.hF, half = near ? NEAR : FAR; const u = Math.min(n - 1.001, Math.max(0, ((x + half) / (2 * half)) * n - 0.5)), v = Math.min(n - 1.001, Math.max(0, ((z + half) / (2 * half)) * n - 0.5)); const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i; return (H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + n] * (1 - f) + H[k + n + 1] * f) * g; }
  normal(x: number, z: number, out: THREE.Vector3) { const e = 1.6; return out.set(this.h(x - e, z) - this.h(x + e, z), 2 * e, this.h(x, z - e) - this.h(x, z + e)).normalize(); }
  range(x0: number, z0: number, s: number, o: THREE.Box3) { const M = this.mmN, c = 64; const i0 = Math.max(0, Math.floor((x0 + FAR) / c)), i1 = Math.min(M - 1, Math.floor((x0 + s - 0.01 + FAR) / c)), j0 = Math.max(0, Math.floor((z0 + FAR) / c)), j1 = Math.min(M - 1, Math.floor((z0 + s - 0.01 + FAR) / c)); const st = Math.max(1, (i1 - i0 + 1) >> 3); let lo = 1e9, hi = -1e9; for (let j = j0; j <= j1; j += st) for (let i = i0; i <= i1; i += st) { const k = (j * M + i) * 2; if (this.mm[k] < lo) lo = this.mm[k]; if (this.mm[k + 1] > hi) hi = this.mm[k + 1]; } if (st > 1) { lo -= 60; hi += 60; } o.min.set(x0, lo, z0); o.max.set(x0 + s, hi, z0 + s); return o; }
  update(cam: THREE.PerspectiveCamera) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frus.setFromProjectionMatrix(this.pm, cam.coordinateSystem, (cam as any).reversedDepth); this.count = 0; const cx = cam.position.x, cz = cam.position.z; const root = LEAF << (LEVELS - 1); for (let j = -Math.ceil(FAR / root); j < FAR / root; j++) for (let i = -Math.ceil(FAR / root); i < FAR / root; i++) this.visit(i * root, j * root, root, LEVELS - 1, cx, cz); this.geo.instanceCount = this.count; this.inst.needsUpdate = true;
  }
  private visit(x: number, z: number, s: number, l: number, cx: number, cz: number) {
    if (x >= FAR || z >= FAR || x + s <= -FAR || z + s <= -FAR) return; if (!this.frus.intersectsBox(this.range(x, z, s, this.box))) return; const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s); const d = Math.hypot(dx, dz); if (l > 0 && d < RANGE[l - 1]) { const h = s / 2; this.visit(x, z, h, l - 1, cx, cz); this.visit(x + h, z, h, l - 1, cx, cz); this.visit(x, z + h, h, l - 1, cx, cz); this.visit(x + h, z + h, h, l - 1, cx, cz); return; } if (this.count >= 400) return; this.inst.setXYZW(this.count++, x, z, s, RANGE[l]);
  }
  dispose() { this.rts.forEach(t => t.dispose()); this.site.dispose(); }
}
void POOL_Y; void TREE_Y; void mound;
