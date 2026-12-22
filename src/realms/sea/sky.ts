import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Atmosphere, ATMOSPHERE_GLSL } from '../../core/atmosphere';
import { LIB } from '../../core/glsl';
import { Pass, makeRT } from '../../core/pass';
import { EnvBaker, skyDome } from '../../core/scene-kit';
import { MOON, FX, FZ, RAD, layoutUniforms } from './layout';

/**
 * The sky over the Mirror Sea.
 *  - night air: Hillaire atmosphere lit by the moon, graded to the blue hour
 *  - the moon: 16 degrees of baked craters and basalt seas, its foot in the water
 *  - cloud cathedrals: path traced offline (tools/sea/clouds.cpp), one channel per light, relit live
 *  - stars, a breath of Milky Way, the rose halo; after the awakening the choir of light and the first dawn
 * `skyFull` is the crisp version (dome, still water), `skyEnv` the composed and mipmapped one (rough water, fog, IBL).
 */
export const PANO_GLSL = /* glsl */ `
uniform sampler2D tEnvS; uniform vec4 uMoonD;
float airmass(float y){ float e=degrees(asin(clamp(y,0.0,1.0))); return 1.0/(max(y,0.0)+0.15*pow(e+3.885,-1.253)); }
vec2 panoU(vec3 d){ float l=max(length(d.xz),1e-4); return vec2(atan(2.0*dot(d.xz,uAx.zw),l+dot(d.xz,uAx.xy)+1e-4)/L_PI+0.5,l); }
vec4 skyEnv(vec3 d, float lod){ return textureLod(tEnvS,vec2(panoU(d).x,sqrt(clamp(d.y,0.0,1.0))),lod); }
`;
export const SKY_GLSL = ATMOSPHERE_GLSL + /* glsl */ `
uniform sampler2D tCloudA,tCloudB,tMoon; uniform vec3 uMoonE,uDawnC,uBolt,uMoonL; uniform vec4 uSkyP; /* stars, aurora, dawn, night air */
vec3 moonDisc(vec3 d, float px, out float cov){ cov=0.0; vec3 M=uMoonD.xyz, r=vec3(uAx.z,0.0,uAx.w), u=cross(r,M); if(dot(d,M)<0.8) return vec3(0.0); vec2 p=vec2(dot(d,r),dot(d,u))/uMoonD.w;
  float low=exp(-max(d.y,0.0)*34.0); p.x+=low*0.05*(textureLod(tNoise2,vec2(d.y*3.1+uTime*0.004,uTime*0.011),0.0).r-0.5); float r2=dot(p,p); float aa=px/uMoonD.w; cov=clamp((1.0-sqrt(r2))/max(aa*1.4,1e-4)+0.5,0.0,1.0); if(cov<=0.0) return vec3(0.0);
  vec4 m=textureLod(tMoon,p*0.5+0.5,max(0.0,log2(aa*512.0))); vec2 g=(m.yz-0.5)*1.7; float z=sqrt(max(1.0-r2,0.0)); vec3 n=normalize(vec3(p+g*(0.35+0.65*z),z+0.02)); float m0=max(dot(n,uMoonL),0.0), mu=max(z,0.06); float ls=2.0*m0/(m0+mu)*smoothstep(-0.02,0.10,dot(vec3(p,z),uMoonL)+0.03);
  vec3 T=exp(-vec3(0.016,0.034,0.072)*min(airmass(d.y+0.012),30.0)); return m.x*m.x*1.5*(ls*vec3(1.0,0.955,0.87)*1.25+vec3(0.010,0.017,0.030))*T; }
vec3 starLayer(vec3 d, float n, float px, float seed){ vec3 a=abs(d); vec2 f; float k; if(a.x>a.y&&a.x>a.z){ f=d.yz/a.x; k=d.x>0.0?0.0:1.0; } else if(a.y>a.z){ f=d.xz/a.y; k=d.y>0.0?2.0:3.0; } else { f=d.xy/a.z; k=d.z>0.0?4.0:5.0; }
  vec2 g=(f*0.5+0.5)*n, c=floor(g); vec3 h=l_hash33(vec3(c,k*7.0+seed)); float m=pow(h.z,26.0); float s=max(px*0.62,3.5e-4), r=length(g-c-0.2-0.6*h.xy)*2.0/n; float tw=0.82+0.18*sin(uTime*(1.4+3.0*h.x)+h.y*40.0); float hue=fract(h.x*7.3+h.y*3.1); return mix(vec3(0.62,0.78,1.0),vec3(1.0,0.86,0.68),hue*hue)*(m*tw*min(1.2e-6/(s*s),4.0)*exp(-r*r/(s*s))); }
vec3 stars(vec3 d, float px){ return starLayer(d,40.0,px,11.0)*5.0+starLayer(d,96.0,px,37.0)*1.7+starLayer(d,210.0,px,71.0)*0.55; }
vec3 milky(vec3 d){ vec3 ax=normalize(vec3(0.62,0.52,0.42)); float b=dot(d,ax); float w=exp(-b*b*30.0); if(w<0.01) return vec3(0.0); vec4 n=l_n3(d*0.9+0.2), m=l_n3(d*2.6+0.7); float dust=smoothstep(0.35,0.8,n.r*0.6+m.r*0.5-exp(-b*b*260.0)*0.22); return mix(vec3(0.16,0.24,0.48),vec3(0.55,0.46,0.42),exp(-b*b*160.0))*w*dust*(0.35+0.65*m.g)*0.055; }
/* three faint wheels of ice light and twelve petals between them */
vec3 halo(vec3 d){ vec3 M=uMoonD.xyz, r=vec3(uAx.z,0.0,uAx.w), u=cross(r,M); float z=dot(d,M); if(z<0.55) return vec3(0.0); vec2 p=vec2(dot(d,r),dot(d,u))/uMoonD.w; float R=length(p); if(R>4.6||R<1.02) return vec3(0.0); float th=atan(p.y,p.x), s=L_TAU/12.0, a=mod(th+0.5*s,s)-0.5*s; vec2 q=R*vec2(cos(a),sin(a)); float h=0.0;
  h+=exp(-l_sq((R-1.62)/0.022))*0.8+exp(-l_sq((R-2.72)/0.030))+exp(-l_sq((R-3.62)/0.05))*0.6; h+=exp(-l_sq((length(q-vec2(2.17,0.0))-0.545)/0.020))*0.75; h+=exp(-l_sq((length(q-vec2(3.17,0.0))-0.45)/0.024))*0.35; float n=l_n3(d*1.7+vec3(0.0,uTime*0.0012,0.0)).r; return mix(vec3(1.0,0.80,0.55),vec3(0.62,0.80,1.0),smoothstep(1.5,3.0,R))*h*(0.004+0.030*n*n)*uSkyP.w*(1.0+2.0*uAwaken); }
/* pillars of light standing in the air like the pipes of an organ */
vec3 aurora(vec3 d){ if(uSkyP.y<=0.001||d.y<0.01) return vec3(0.0); float az=atan(dot(d.xz,uAx.zw),dot(d.xz,uAx.xy)), e=d.y; float w=(l_n2(vec2(az*0.21,uTime*0.0016),0.0).r-0.5)*0.9; float x=az+w*0.35*e; vec3 c=vec3(0.0);
  float f=l_n2(vec2(x*0.9,uTime*0.0021),0.0).g, p1=l_n2(vec2(x*2.9+0.3,0.21+uTime*0.0009),0.0).r, p2=l_n2(vec2(x*9.7,0.63-uTime*0.0013),0.0).r; float base=0.055+0.10*f, H=0.10+0.42*p1*p1; float k=smoothstep(0.40,0.72,p1*0.6+p2*0.5)*(0.35+0.65*smoothstep(0.35,0.7,p2)); float up=(e-base)/H; float v=smoothstep(-0.10,0.10,up)*exp(-max(up,0.0)*1.55);
  c=mix(vec3(0.02,0.62,0.66),vec3(0.10,0.16,0.85),smoothstep(0.1,1.4,up)); c+=vec3(0.7,0.25,0.30)*0.35*smoothstep(1.0,2.6,up); return c*k*v*uSkyP.y*0.34*(0.75+0.5*uBeat.x); }
vec3 dawn(vec3 d){ if(uSkyP.z<=0.001) return vec3(0.0); float c=dot(normalize(d.xz+1e-5),normalize(uAx.xy*0.438+uAx.zw*0.899)); float g=exp(-max(d.y,0.0)*9.0)*pow(max(c*0.5+0.5,0.0),7.0), b=exp(-max(d.y,0.0)*3.2)*pow(max(c*0.5+0.5,0.0),3.0); return (vec3(1.0,0.46,0.24)*g*0.42+vec3(0.34,0.20,0.42)*b*0.10)*uSkyP.z; }
/* sky without disc and stars; k.x = cloud transmittance, k.y = moon visibility of the haze */
vec3 skyAir(vec3 d, float sh){ float y=max(d.y,0.0); vec3 a=atmSky(vec3(d.x,max(d.y,0.004),d.z)); float al=l_luma(a); a=mix(a,al*vec3(0.30,0.78,2.35),0.72)*0.62; float an=max(acos(clamp(dot(d,uMoonD.xyz),-1.0,1.0))-uMoonD.w,0.0);
  vec3 gl=vec3(0.95,0.84,0.66)*0.15*exp(-an*30.0)+vec3(0.62,0.68,0.78)*0.060*exp(-an*8.0)+vec3(0.24,0.36,0.62)*0.022*exp(-an*2.6); return a*uSkyP.w*(0.35+0.65*sh)+gl*uSkyP.w*sh+dawn(d); }
vec4 cloudA(vec2 uv, float lod){ vec4 q=textureLod(tCloudA,uv,lod); q=q*q*vec4(1.6,1.0,0.75,0.6); return q*step(uv.y,1.0); }
vec3 cloudLight(vec4 a, vec3 b){ return a.x*uMoonE+a.z*vec3(0.0085,0.024,0.066)*uSkyP.w+a.w*uDawnC+(b.x*uBolt.x*vec3(1.0,0.62,0.40)+b.y*uBolt.y*vec3(1.0,0.70,0.52)+b.z*uBolt.z*vec3(0.95,0.56,0.46)); }
vec2 cloudUV(vec3 d){ vec2 u=vec2(panoU(d).x,(asin(clamp(d.y,-1.0,1.0))+0.0261799)/0.8115781); vec4 n=l_n3(vec3(d.x,d.y-uTime*0.00035,d.z)*2.1); vec4 m=l_n3(vec3(d.x,d.y-uTime*0.0007,d.z)*9.0); return u+(n.rg-0.5)*vec2(0.0016,0.0040)+(m.rg-0.5)*vec2(0.0006,0.0017); }
vec3 skyFull(vec3 d, float px, float disc){ vec2 uv=cloudUV(d); float lod=max(0.0,log2(px*1290.0)); vec4 a=cloudA(uv,lod); vec4 b=textureLod(tCloudB,uv,max(lod-1.0,0.0)); b*=b; float cov=0.0; vec3 bg=skyAir(d,b.w); vec3 mo=moonDisc(d,px,cov); bg=mix(bg,bg*0.25+mo*disc,cov*min(disc,1.0));
  if(d.y>0.0){ float st=(1.0-cov)*smoothstep(0.015,0.30,d.y)*uSkyP.x*(1.0-smoothstep(0.03,0.16,l_luma(bg))); bg+=(stars(d,px)+milky(d))*st; } bg+=halo(d)*(1.0-cov)+aurora(d); vec3 c=bg*(1.0-a.y)+cloudLight(a,b.xyz); float m=exp(-max(d.y,0.0)*62.0)*0.88; vec3 hz=skyAir(normalize(vec3(d.x,0.018,d.z)),1.0)*0.72; return mix(c,hz+mo*disc*cov*0.55,m); }
`;
const ENVPASS = (g: string) => LIB + g + /* glsl */ `layout(location=0) out vec4 o; void main(){ float az=2.0*atan(tan((vUv.x-0.5)*L_PI*0.9999)*0.5), y=vUv.y*vUv.y, h=sqrt(max(1.0-y*y,0.0)); vec2 k=(uAx.xy*cos(az)+uAx.zw*sin(az))*h; vec3 d=vec3(k.x,y,k.y); vec2 uv=cloudUV(d); vec4 a=cloudA(uv,2.0), b=textureLod(tCloudB,uv,1.0); b*=b; vec3 c=skyAir(d,b.w)+milky(d)*0.5*uSkyP.x+aurora(d); c=c*(1.0-a.y)+cloudLight(a,b.xyz); float m=exp(-y*62.0)*0.88; vec3 hz=skyAir(normalize(vec3(d.x,0.018,d.z)),1.0)*0.72; o=vec4(mix(c,hz,m),mix(1.0-a.y,0.7,m)); }`;
const REPACK = /* glsl */ `uniform sampler2D tI; uniform ivec2 uSz; uniform int uK,uD; layout(location=0) out vec4 o; void main(){ ivec2 q=ivec2(gl_FragCoord.xy)*uD; vec4 r=vec4(0.0); int n=0; for(int j=0;j<2;j++) for(int i=0;i<2;i++){ if(uD==1&&(i+j)>0) continue; ivec2 p=q+ivec2(i,j); for(int k=0;k<4;k++) if(k<uK) r[k]+=texelFetch(tI,ivec2(p.x,p.y+(uK-1-k)*uSz.y),0).r; n++; } o=r/float(n); if(uK<4) o.a=1.0; }`;

export class Sky {
  readonly atm: Atmosphere; readonly moon = new THREE.Vector3(); readonly uniforms: Record<string, { value: any }>; readonly pano: Record<string, { value: any }>; dome!: THREE.Mesh; readonly bolt = new THREE.Vector3(); private env = makeRT(1024, 256, { mips: true, name: 'sea.env' }); private ep!: Pass; private rts: THREE.WebGLRenderTarget[] = []; private ibl!: EnvBaker; private last = '';
  /** elevation of the moon's centre (radians), its phase light and strength */
  el = MOON.el; full = 0; gain = 1; thunder = -1; private boltT = [2.2, 7.5, 12.5];
  constructor(private ctx: Ctx) {
    this.atm = new Atmosphere({ sunColor: new THREE.Color(0.62, 0.62, 0.62), ozone: new THREE.Vector3(1.9e-3, 4.4e-3, 0.2e-3), mie: 3.0e-3, mieG: 0.72 }); this.env.texture.wrapS = THREE.RepeatWrapping; const u = (v: any) => ({ value: v });
    this.pano = { ...layoutUniforms, tEnvS: u(this.env.texture), uMoonD: u(new THREE.Vector4()) }; this.uniforms = { ...this.atm.uniforms, ...this.pano, tCloudA: u(null), tCloudB: u(null), tMoon: u(null), uMoonE: u(new THREE.Color()), uDawnC: u(new THREE.Color()), uBolt: u(this.bolt), uMoonL: u(new THREE.Vector3(0.62, -0.18, 0.76).normalize()), uSkyP: u(new THREE.Vector4(1, 0, 0, 1)) }; this.place();
  }
  private place() { const c = Math.cos(this.el); this.moon.set(FX * c, Math.sin(this.el), FZ * c); this.pano.uMoonD.value.set(this.moon.x, this.moon.y, this.moon.z, Math.sin(MOON.r)); this.atm.sun.copy(this.moon); if (this.atm.sun.y < 0.05) { this.atm.sun.y = 0.05; this.atm.sun.normalize(); } }
  async load() {
    const { ctx } = this, r = ctx.renderer, lv = ctx.quality.level; const L = new THREE.TextureLoader(); const get = (n: string) => L.loadAsync(ctx.base + 'sea/' + n).then(t => { t.format = THREE.RedFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace; return t; });
    const [a, b, m] = await Promise.all([get('clouds_a.webp'), get('clouds_b.webp'), get('moon.webp')]); const p = new Pass(REPACK, { tI: { value: null }, uSz: { value: [1, 1] }, uK: { value: 4 }, uD: { value: 1 } }, { name: 'sea.repack' }); const old = r.getRenderTarget();
    const pack = (t: THREE.Texture, k: number, d: number, wrap: THREE.Wrapping) => { const im = t.image as any, w = im.width, h = im.height / k; const rt = makeRT(w / d, h / d, { type: THREE.UnsignedByteType, mips: true, name: 'sea.pack' }); rt.texture.wrapS = wrap; rt.texture.anisotropy = 4; p.set('tI', t).set('uSz', [w, h]).set('uK', k).set('uD', d).render(r, rt); t.dispose(); this.rts.push(rt); return rt.texture; };
    this.uniforms.tCloudA.value = pack(a, 4, lv >= 2 ? 1 : 2, THREE.RepeatWrapping); this.uniforms.tCloudB.value = pack(b, 4, 1, THREE.RepeatWrapping); this.uniforms.tMoon.value = pack(m, 3, 1, THREE.ClampToEdgeWrapping); p.dispose(); r.setRenderTarget(old); await ctx.breathe();
    const G = PANO_HEAD + PANO_GLSL + SKY_GLSL; this.ep = new Pass(ENVPASS(G), { ...ctx.U, ...this.uniforms }, { name: 'sea.env' }); this.dome = skyDome(ctx.U, G + 'vec3 sky(vec3 rd, vec2 uv){ float px=2.0*uCamNF.z/uRes.y; if(rd.y<-0.004) return skyEnv(vec3(rd.x,0.004,rd.z),2.0).rgb*0.4; return skyFull(rd,px,1.0); }', this.uniforms);
    this.ibl = new EnvBaker(r, ctx.U, PANO_HEAD + PANO_GLSL + 'vec3 env(vec3 d){ float k=d.y<0.0?0.30:1.0; vec3 e=vec3(d.x,abs(d.y),d.z); vec3 c=skyEnv(e,1.5).rgb; float m=smoothstep(uMoonD.w*1.25,uMoonD.w*0.8,length(e-uMoonD.xyz)); return c*k+vec3(1.0,0.9,0.74)*m*k*1.1; }', this.pano);
  }
  /** a: 0..1 awakening */
  update(dt: number, a: number) {
    const ss = THREE.MathUtils.smoothstep, U = this.uniforms, t = this.ctx.U.uTime.value; this.full = ss(a, 0.3, 0.6); this.el = THREE.MathUtils.lerp(MOON.el, 0.6 * RAD, ss(a, 0.10, 0.52)); this.place(); (U.uMoonL.value as THREE.Vector3).set(0.62 * (1 - this.full), -0.18 * (1 - this.full), 0.76 + 0.24 * this.full).normalize();
    const hush = 1 - 0.55 * ss(a, 0, 0.1) * (1 - ss(a, 0.42, 0.56)), dawn = ss(a, 0.78, 1), au = ss(a, 0.6, 0.86); this.gain = hush; U.uMoonE.value.setRGB(1.62, 1.44, 1.16).multiplyScalar(hush * (1 - 0.25 * dawn)); U.uDawnC.value.setRGB(1.5, 0.62, 0.42).multiplyScalar(dawn); U.uSkyP.value.set(0.9 + 0.9 * ss(a, 0.2, 0.5), au, dawn, 0.75 * hush + 0.25);
    const calm = 1 - ss(a, 0.02, 0.12); for (let i = 0; i < 3; i++) { let q = t - this.boltT[i]; if (q > 3.4) { this.boltT[i] = t + 2.5 + ((Math.abs(Math.sin(t * 12.9898 + i * 78.233)) * 43758.5453) % 1) * (i === 1 ? 13 : 8); q = -1; } let v = 0; if (q > 0) { const n = 0.62 + 0.38 * Math.sin(q * 17 + i * 2) * Math.sin(q * 31 + i); v = ss(q, 0, 0.16) * Math.exp(-q * 1.5) * n; if (dt > 0 && q < 0.05 && this.thunder < t && calm > 0.5) this.thunder = t + 4.5; } this.bolt.setComponent(i, v * calm * [0.55, 0.16, 0.6][i]); }
  }
  /** composes the reflection map; call inside a render prepass */
  render() { const r = this.ctx.renderer, k = this.ctx.U.uTime.value.toFixed(3) + this.el.toFixed(5); if (k === this.last) return; this.last = k; this.atm.update(r, this.ctx.camera, false); this.ep.render(r, this.env); }
  bakeEnv() { const r = this.ctx.renderer, old = r.getRenderTarget(); this.last = ''; this.render(); const t = this.ibl.bake(); r.setRenderTarget(old); return t; }
  dispose() { this.atm.dispose(); this.env.dispose(); this.rts.forEach(r => r.dispose()); this.ep?.dispose(); this.ibl?.dispose(); }
}
/** for shaders that do not already contain LAYOUT_GLSL */
export const PANO_HEAD = 'uniform vec4 uAx;\n';
