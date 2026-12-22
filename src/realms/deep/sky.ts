import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { LIB } from '../../core/glsl';
import { Pass, makeRT } from '../../core/pass';
import { fxMaterial, skyDome } from '../../core/scene-kit';
import { rng, TAU, lerp } from '../../core/math';
import { DEEP_GLSL, dirOf } from './layout';

/** Direction of a cubemap texel, WebGL face order. */
const FACE = /* glsl */ `
vec3 faceDir(vec2 uv, int f){ vec2 p=uv*2.0-1.0; if(f==0) return normalize(vec3(1.0,-p.y,-p.x)); if(f==1) return normalize(vec3(-1.0,-p.y,p.x)); if(f==2) return normalize(vec3(p.x,1.0,p.y)); if(f==3) return normalize(vec3(p.x,-1.0,-p.y)); if(f==4) return normalize(vec3(p.x,-p.y,1.0)); return normalize(vec3(-p.x,-p.y,-1.0)); }`;

/** Everything that is so far away that it never moves: the galaxy we live in, seen from inside, and faint veils. */
export const FAR_SKY = /* glsl */ `
uniform mat3 uGal; /* columns: core, east, north */
vec3 skyFar(vec3 d){
  vec3 g=vec3(dot(d,uGal[0]),dot(d,uGal[1]),dot(d,uGal[2]));
  vec4 a0=l_n3(d*0.55+0.13), a1=l_n3(d*1.6+0.41), a2=l_n3(d*4.3+0.23), a3=l_n3(d*11.0+0.57), a4=l_n3(d*27.0+0.71);
  float lon=atan(g.y,g.x), lat=asin(clamp(g.z,-1.0,1.0))+(a0.r-0.5)*0.16+(a1.r-0.5)*0.05;
  float core=exp(-lon*lon*1.35), al=abs(lat);
  /* light of a hundred billion stars, clumped */
  float cl=smoothstep(0.28,0.80,a1.r*0.50+a2.r*0.32+a3.r*0.18);
  float disc=exp(-al/mix(0.040,0.085,core))*mix(0.16,1.0,core)*(0.18+1.15*cl);
  float bulge=exp(-(lon*lon*10.0+lat*lat*42.0));
  float L=disc*0.62+bulge*0.85+exp(-al*3.4)*0.018*(0.4+cl);
  /* dust in front of it: a spine of dark cloud with feathers that peel away from the plane */
  float r1=1.0-abs(a1.g*2.0-1.0), r2=1.0-abs(a2.r*2.0-1.0), r3=1.0-abs(a3.r*2.0-1.0), r4=a4.r;
  float fil=r2*0.42+r3*0.34+r4*0.24;
  float spine=exp(-l_sq((lat+0.012-(a2.g-0.5)*0.055)/0.030));
  float feather=smoothstep(0.50,0.86,a1.r*0.38+fil*0.70)*exp(-al/0.16);
  float dust=spine*(0.35+2.6*smoothstep(0.30,0.85,fil+0.12*a1.b))*(0.35+0.9*core)+feather*2.7;
  vec3 ext=exp(-dust*vec3(0.86,1.28,1.95));
  vec3 warm=vec3(1.0,0.74,0.47), cool=vec3(0.50,0.66,1.0);
  vec3 c=mix(cool,warm,clamp(core*0.85+bulge*0.6-cl*0.25,0.0,1.0))*L*ext;
  /* sparse rose of hydrogen along the arms, only where new stars tear the dust open */
  float h2=smoothstep(0.70,0.93,a2.r*0.55+a3.g*0.45)*exp(-al/0.05)*(1.0-core*0.4); c+=vec3(0.75,0.10,0.20)*h2*0.10*ext;
  c*=0.115;
  /* the faintest cold breath elsewhere, never grey */
  c+=vec3(0.10,0.16,0.42)*0.0042*smoothstep(0.42,0.85,a0.r)*smoothstep(0.35,0.8,a1.r);
  return max(c-0.0011,0.0); }`;

/** The sun is nearer than the Eye, so nothing bends it: one additive card with a disc, a corona and restrained spikes. */
export function sunCard(ctx: Ctx, D: Record<string, { value: any }>) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = fxMaterial(ctx.U, { name: 'deep.sun', uniforms: D, vertex: DEEP_GLSL + `varying vec2 vQ; varying vec3 vT; void main(){ vQ=position.xy; vec3 f=uSunDir, r=normalize(cross(f,vec3(0.0,1.0,0.0))), u=cross(r,f); vT=dSunT(uCam)*vec3(1.0,0.92,0.80); vec4 p=projectionMatrix*viewMatrix*vec4(uCam+(f+(r*position.x+u*position.y)*0.16)*1000.0,1.0); p.z=LUCY_FAR_Z*p.w; gl_Position=p; }`, fragment: DEEP_GLSL + `varying vec2 vQ; varying vec3 vT; void main(){ float a=length(vQ)*0.16; float px=1.6/uRes.y; float s=1.0-smoothstep(0.0030-px,0.0030+px,a); float an=atan(vQ.y,vQ.x); float ray=0.6+0.4*l_n2(vec2(an*0.6,0.3),1.0).r; float sp=pow(abs(cos(an*3.0+0.5)),220.0)*exp(-a*30.0)*0.9; float e=1.0-smoothstep(0.6,1.0,length(vQ)); gl_FragColor=vec4(vT*(s*900.0+(0.55*exp(-a*150.0)*6.0+0.10*exp(-a*34.0)*ray+sp)*e)*uIgn,0.0); }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -58; o.name = 'sun'; return o;
}
export class DeepSky {
  readonly cube: THREE.WebGLCubeRenderTarget; readonly U: Record<string, { value: any }>; readonly dome: THREE.Mesh; stars!: THREE.Points; galaxies!: THREE.Mesh; private lum = new Float32Array(0); private lw = 256; private lh = 128;
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>) {
    const q = ctx.quality.level; const n = q >= 3 ? 1024 : q === 2 ? 768 : 512;
    this.cube = new THREE.WebGLCubeRenderTarget(n, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const e = dirOf(6.5, 13.2), r = new THREE.Vector3().crossVectors(e, new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, e); const roll = (36 * Math.PI) / 180; const t = r.clone().multiplyScalar(Math.cos(roll)).addScaledVector(u, Math.sin(roll)); const nn = new THREE.Vector3().crossVectors(e, t).normalize(); const core = e.clone().applyAxisAngle(nn, (9 * Math.PI) / 180); const east = new THREE.Vector3().crossVectors(nn, core).normalize();
    this.U = { tSkyC: { value: this.cube.texture }, uGal: { value: new THREE.Matrix3().set(core.x, east.x, nn.x, core.y, east.y, nn.y, core.z, east.z, nn.z) }, uSkyK: { value: 1 } }; D.tSkyC = this.U.tSkyC; D.uSkyK = this.U.uSkyK;
    this.dome = skyDome(ctx.U, DEEP_GLSL + /* glsl */ `
      uniform samplerCube tSkyC; uniform float uSkyK;
      vec3 sky(vec3 rd, vec2 uv){ vec3 d=dBend(uCam,rd); vec3 c=textureLod(tSkyC,d,0.0).rgb*uSkyK;
return c; }`, { ...D, ...this.U });
  }
  async bake() {
    const { ctx } = this, r = ctx.renderer; const p = new Pass(LIB + FACE + FAR_SKY + 'uniform int uFace; layout(location=0) out vec4 o; void main(){ o=vec4(skyFar(faceDir(vUv,uFace)),1.0); }', { ...ctx.U, uGal: this.U.uGal, uFace: { value: 0 } }, { name: 'deep.sky' });
    for (let i = 0; i < 6; i++) { p.u.uFace.value = i; p.render(r, this.cube as any, i); await ctx.breathe(); } p.dispose();
    // brightness map, so that the resolved stars crowd where the band glows and vanish behind its dust
    const rt = makeRT(this.lw, this.lh, { type: THREE.FloatType, filter: THREE.NearestFilter }); const q = new Pass(LIB + 'uniform samplerCube tSkyC; layout(location=0) out vec4 o; void main(){ float a=(vUv.x*2.0-1.0)*L_PI, y=vUv.y*2.0-1.0, s=sqrt(max(1.0-y*y,0.0)); vec3 c=textureLod(tSkyC,vec3(cos(a)*s,y,sin(a)*s),1.5).rgb; o=vec4(c,1.0); }', { ...ctx.U, tSkyC: this.U.tSkyC }, { name: 'deep.lum' }); q.render(r, rt); const b = new Float32Array(this.lw * this.lh * 4); r.readRenderTargetPixels(rt, 0, 0, this.lw, this.lh, b); this.lum = new Float32Array(this.lw * this.lh); for (let i = 0; i < this.lum.length; i++) this.lum[i] = b[i * 4] * 0.3 + b[i * 4 + 1] * 0.6 + b[i * 4 + 2] * 0.1; rt.dispose(); q.dispose(); r.setRenderTarget(null); await ctx.breathe();
    this.makeStars(); await ctx.breathe();
  }
  private makeStars() {
    const { ctx, D } = this; const N = Math.round(52000 * ctx.quality.density), R = rng(20031); const P = new Float32Array(N * 3), C = new Float32Array(N * 4); const d = new THREE.Vector3(), c = new THREE.Color();
    const clusters = Array.from({ length: 9 }, () => ({ d: R.dir(), s: 0.006 + 0.022 * R() * R(), n: R() })); let i = 0, guard = 0;
    while (i < N && guard++ < N * 60) {
      let boost = 1; if (R() < 0.035) { const k = clusters[Math.floor(R() * 9)]; d.copy(k.d); d.x += R.gauss() * k.s; d.y += R.gauss() * k.s; d.z += R.gauss() * k.s; d.normalize(); boost = 1.7; }
      else { R.dir(d); const u = Math.floor(((Math.atan2(d.z, d.x) / TAU + 0.5) % 1) * this.lw), v = Math.min(this.lh - 1, Math.floor((d.y * 0.5 + 0.5) * this.lh)); const L = this.lum[v * this.lw + u]; if (R() > 0.075 + Math.min(1, L * 13)) continue; }
      d.toArray(P, i * 3); const m = R(); let F = 0.055 * Math.pow(1 - m * 0.99985, -0.78) * boost; F = Math.min(F, 46);
      const k = R(); const T = k < 0.22 ? lerp(2900, 4400, R()) : k < 0.72 ? lerp(5200, 8200, R()) : lerp(9000, 24000, R() * R()); kelvin(T, c); C[i * 4] = c.r; C[i * 4 + 1] = c.g; C[i * 4 + 2] = c.b; C[i * 4 + 3] = F; i++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4));
    const m = fxMaterial(ctx.U, { name: 'deep.stars', uniforms: { ...D, ...this.U }, vertex: DEEP_GLSL + /* glsl */ `
      attribute vec4 aC; varying vec3 vC; varying float vS; uniform float uSkyK;
      void main(){ vec3 d=normalize(position); /* the Eye pushes the image of every star outwards: solve the lens equation */
        vec3 e=uEye.xyz-uCam; float De=length(e); e/=De; float c0=dot(d,e); vec3 q=d-e*c0; float s=max(length(q),1e-5); q/=s; float be=atan(s,c0), k=2.0*uEye.w/De; float th=0.5*(be+sqrt(be*be+4.0*k));
        for(int i=0;i<3;i++){ float h=clamp(th*0.5,1e-3,1.57); float ff=th-0.5*k*cos(h)/sin(h)-be, df=1.0+0.25*k/l_sq(sin(h)); th=clamp(th-ff/df,1e-3,3.14); }
        float mag=clamp(th/max(be,1e-3),1.0,3.0); d=e*cos(th)+q*sin(th);
        float F=aC.w*uSkyK*min(mag,2.2); float px=uRes.y/1080.0; F*=px*px*1.35;
        /* scintillation of nothing: only the brightest breathe */ F*=1.0+0.10*sin(uTime*(0.7+fract(aC.w*91.7))+aC.w*700.0)*step(1.0,aC.w);
        vS=clamp(4.0+3.4*sqrt(max(F-1.0,0.0)),4.0,34.0); if(th*De/uEye.w<2.75) F=0.0; vC=aC.rgb*F*dAir(uCam,d); vec4 p=projectionMatrix*viewMatrix*vec4(uCam+d*1000.0,1.0); p.z=LUCY_FAR_Z*p.w; gl_Position=F<0.004?vec4(2.0,2.0,2.0,1.0):p; gl_PointSize=vS; }`, fragment: /* glsl */ `
      varying vec3 vC; varying float vS;
      void main(){ vec2 q=(gl_PointCoord-0.5)*vS; float r2=dot(q,q); float core=exp(-r2/0.52)*0.60; /* gaussian of 0.51 px: constant energy wherever it lands */
        float big=smoothstep(6.0,26.0,vS); float r=sqrt(r2); float edge=smoothstep(vS*0.5,vS*0.28,r); float halo=big*0.020/(1.0+r2*0.55)*edge; vec2 a=abs(q); float sp=big*big*0.030*(exp(-a.y*2.4)*exp(-a.x*0.20)+exp(-a.x*2.4)*exp(-a.y*0.20))*edge;
        gl_FragColor=vec4(vC*(core+halo+sp),0.0); }` });
    this.stars = new THREE.Points(g, m); this.stars.frustumCulled = false; this.stars.renderOrder = -90;
  }
  dispose() { this.cube.dispose(); }
}
/** black body colour with unit luminance (matches l_kelvin) */
export function kelvin(T: number, o: THREE.Color) { const t = T / 100, cl = (x: number) => Math.min(1, Math.max(0, x)); const r = t <= 66 ? 1 : cl(1.29293618606 * Math.pow(t - 60, -0.1332047592)), g = t <= 66 ? cl(0.39008157876 * Math.log(t) - 0.63184144378) : cl(1.12989086089 * Math.pow(t - 60, -0.0755148492)), b = t >= 66 ? 1 : t <= 19 ? 0 : cl(0.54320678911 * Math.log(t - 10) - 1.19625408914); o.setRGB(r ** 2.2, g ** 2.2, b ** 2.2); const L = o.r * 0.2126 + o.g * 0.7152 + o.b * 0.0722; return o.multiplyScalar(1 / Math.max(L, 1e-3)); }
