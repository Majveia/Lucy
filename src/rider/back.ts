import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { Pass, PingPong, makeRT } from '../core/pass';
import { smooth } from '../core/math';

/** brightness as a painter counts it: violet and blue light are light too */
const LUM = 'float r_lum(vec3 c){ return dot(c,vec3(0.30,0.42,0.28)); }';
const READ = 'vec3 r_back(vec2 uv, float lod){ vec4 c=textureLod(tBack,uv,lod)+0.06*textureLod(tBack,uv,lod+2.0)+0.004*textureLod(tBack,uv,7.0); return c.rgb/max(c.a,1e-3); }';

/**
 * What stands behind him. The last picture, small and blurred, without anything that is as near as he is:
 * the light that reaches his edges comes from there, in every world, whether it is a sun, a rose window or a ring of fire.
 * `tBack`: rgb premultiplied with a, the share of real background, so that the mip chain closes the hole he leaves.
 * `tKey`, two texels: direction of the light on the screen, strength, 0 night .. 1 noon | its colour.
 */
export class Backlight {
  private rt = makeRT(96, 54, { mips: true, name: 'riderBack' }); private key = new PingPong(2, 1, { filter: THREE.NearestFilter }); private pass: Pass; private measure: Pass; private seen = -1; private fresh = true; private p = new THREE.Vector3();
  readonly u;
  constructor(private ctx: Ctx) {
    const lin = { get value() { return ctx.pipeline.lin?.texture ?? null; }, set value(_v: any) {} };
    /** uRim: strength (0 off), width in pixels, exposure of the realm, share of the surroundings the environment map does not already give. uAhead2: where he is heading, on the screen */
    this.u = { tBack: { value: this.rt.texture }, tKey: { value: this.key.read.texture }, tLinP: lin, uRim: { value: new THREE.Vector4(0, 2.3, 1, 1) }, uAhead2: { value: new THREE.Vector2(0.5, 0.6) } };
    this.pass = new Pass(/* glsl */ `uniform sampler2D tPic; uniform highp sampler2D tLinB; uniform vec4 uB; layout(location=0) out vec4 o;
      void main(){ vec4 s=vec4(0.0); for(int i=0;i<9;i++){ vec2 q=vUv+(vec2(float(i%3),float(i/3))-1.0)*uB.zw*0.333; float w=smoothstep(uB.x+0.9,uB.x+2.6,textureLod(tLinB,q,0.0).r); vec3 c=clamp(textureLod(tPic,q,0.0).rgb,0.0,6.0e4); float l=max(c.r,max(c.g,c.b)); /* a sun is bright, not infinite */ c*=min(1.0,uB.y/max(l,1e-4)); if(!(l<1e5)) c=vec3(0.0); s+=vec4(c*w,w); } o=s/9.0; }`,
      { tPic: { value: null }, tLinB: lin, uB: { value: new THREE.Vector4(6, 14, 1 / 96, 1 / 54) } }, { name: 'riderBack' });
    this.measure = new Pass(/* glsl */ `uniform sampler2D tBack, tOld; uniform vec4 uM; uniform float uAs, uEx; layout(location=0) out vec4 o; ${LUM} ${READ}
      void main(){ vec2 d=vec2(0.0); vec3 c=vec3(0.0); float m=0.0, s=1e-6; for(int i=0;i<16;i++){ float a=(float(i)+0.5)*0.39269908, r=i<8?0.13:0.30; vec2 k=vec2(cos(a),sin(a)); if(i>=8) k=vec2(cos(a+0.196),sin(a+0.196)); vec3 e=r_back(uM.xy+k*vec2(uAs,1.0)*r,i<8?2.8:3.8); float L=r_lum(e)*(i<8?1.0:0.8); m=max(m,L); d+=k*L*L; c+=e*L; s+=L*L; } vec3 e0=r_back(uM.xy,3.4); m=max(m,r_lum(e0)); c+=e0*r_lum(e0); s+=l2(r_lum(e0));
        vec4 n=gl_FragCoord.x<1.0?vec4(d/s,m*uEx,smoothstep(0.07,0.42,r_lum(r_back(vec2(0.5),7.0))*uEx)):vec4(c/max(r_lum(c),1e-5),1.0); if(r_lum(c)<1e-5) n=gl_FragCoord.x<1.0?vec4(0.0,0.0,m*uEx,n.a):vec4(1.0,0.93,0.82,1.0); vec4 p=texelFetch(tOld,ivec2(gl_FragCoord.xy),0); o=mix(p,n,uM.z); }`.replace('void main(){ vec2 d', 'float l2(float x){ return x*x; } void main(){ vec2 d'),
      { tBack: this.u.tBack, tOld: { value: null }, uM: { value: new THREE.Vector4(0.5, 0.5, 1, 0) }, uAs: { value: 0.5625 }, uEx: { value: 1 } }, { name: 'riderKey' });
  }
  warm() { return Promise.all([this.pass.compile(this.ctx.renderer), this.measure.compile(this.ctx.renderer)]); }
  /** call before the frame is drawn; `body` is where he stood in the last picture, `ahead` where he is going */
  update(body: THREE.Vector3, ahead: THREE.Vector3, cut: boolean) {
    const { ctx, u } = this, P = ctx.pipeline, r = ctx.renderer, U = ctx.U, q = u.uRim.value; if (cut) { this.fresh = true; q.x = 0; this.seen = P.frame; return; } if (P.frame === this.seen || !P.taa || !P.lin) return; this.seen = P.frame;
    const e = U.uViewProj.value.elements, b = this.p.copy(body), z = Math.max(0.3, e[3] * b.x + e[7] * b.y + e[11] * b.z + e[15]), ex = ctx.realm?.look?.exposure ?? 1; const at = (x: number, y: number, k: number, o: THREE.Vector2 | THREE.Vector4) => { const w = e[3] * x + e[7] * y + e[11] * k + e[15]; if (w < 0.2) { o.x = 0.5; o.y = 1.4; return; } o.x = 0.5 + 0.5 * (e[0] * x + e[4] * y + e[8] * k + e[12]) / w; o.y = 0.5 + 0.5 * (e[1] * x + e[5] * y + e[9] * k + e[13]) / w; };
    at(b.x + ahead.x * 500, b.y + ahead.y * 500, b.z + ahead.z * 500, u.uAhead2.value); const M = this.measure.u; at(b.x, b.y + 1.1, b.z, M.uM.value); M.uM.value.z = this.fresh ? 1 : 0.22; M.uAs.value = P.h / Math.max(1, P.w); M.uEx.value = ex; this.fresh = false;
    this.pass.u.uB.value.x = z; this.pass.set('tPic', P.taa.read.texture); const t = r.getRenderTarget(); this.pass.render(r, this.rt); this.measure.set('tOld', this.key.read.texture).render(r, this.key.write); this.key.swap(); u.tKey.value = this.key.read.texture; r.setRenderTarget(t);
    /* the lit edge is some 3 cm wide from afar and never less than a pixel and a half: thin limbs must survive at a hundred pixels. Near the lens it shrinks to millimetres, a portrait must not get an outline */
    const m = (2 * U.uCamNF.value.z * z) / Math.max(1, P.h), w = Math.min(Math.max((2.5 * P.h) / 540, 0.0065 / m), 0.036 / m); q.set(0.42 + 0.58 * smooth(0.005, 0.013, m), Math.min(16, Math.max(1.5, w)), ex, ctx.realm?.scene.environment ? 0.3 : 1);
  }
}

export const BACK_GLSL = /* glsl */ `
uniform sampler2D tBack; uniform highp sampler2D tKey; uniform highp sampler2D tLinP; uniform vec4 uRim; uniform vec2 uAhead2;
${LUM} ${READ}
/* 0 on black, 1 at noon: measured on the picture, not guessed from the sun */
float r_noon(){ return texelFetch(tKey,ivec2(0),0).w; }
vec2 r_was(vec3 prevW, out float z){ vec4 q=uPrevViewProj*vec4(prevW,1.0); z=q.w; return q.xy/max(q.w,1e-3)*0.5+0.5; }
/* the surroundings in a dark mirror, for worlds without an environment map: only directions that are on the screen */
vec3 r_around(vec3 nV, vec2 uv, float lod){ float g=1.0-clamp(nV.z,0.0,1.0); vec2 o=nV.xy/max(length(nV.xy),1e-3)*vec2(uRes.y/uRes.x,1.0)*mix(0.42,0.05,g); return r_back(clamp(uv+o,0.02,0.98),lod)*smoothstep(0.12,0.75,g)*uRim.w; }
`;
export const RIM_GLSL = /* glsl */ `
/* backlight: xyz radiance, w how much of an edge this is. The width is counted in pixels against the silhouette, so an arm seven pixels wide gets it as well as a shoulder.
   It comes from what is bright around him and from where he is heading, in the colour of that place; edges that look away from it stay dark: an even line all round is a sticker.
   wrap: the same light as it rolls over the lit side of a limb and gives it a body, before the edge */
vec4 r_rim(vec3 prevW, vec3 nV, float soft, out vec3 wrap){
  wrap=vec3(0.0); if(uRim.x<=0.0) return vec4(0.0); float z; vec2 uv=r_was(prevW,z), as=vec2(uRes.y/uRes.x,1.0); vec4 K=texelFetch(tKey,ivec2(0),0); vec3 kc=mix(texelFetch(tKey,ivec2(1,0),0).rgb,vec3(1.04,0.99,0.93),0.28);
  vec2 go=(uAhead2-uv)/as, ld=K.xy*1.3+go/max(length(go),1e-3)*0.42; float ll=length(ld); ld/=max(ll,1e-3); float top=uRim.x*min(1.30*pow(K.z+1.0e-5,0.31),1.30)*mix(1.0,0.45,smoothstep(2.6,7.0,uRim.y*540.0/uRes.y)); float g=1.0-clamp(nV.z,0.0,1.0);
  { float q=saturate(dot(nV.xy,ld)*0.62+0.38*g); wrap=kc*top*q*q*q*0.30; }
  vec2 P=uv*uRes, d=vec2(0.0); float s=0.0, ro=l_blue(gl_FragCoord.xy,uFrame).x;
  for(int i=0;i<RIM_N;i++){ float a=(float(i)+ro)*(L_TAU/float(RIM_N)); vec2 k=vec2(cos(a),sin(a)); float e=texelFetch(tLinP,clamp(ivec2(P+k*uRim.y),ivec2(0),ivec2(uRes)-1),0).r-z; float h=0.46*smoothstep(0.07,0.26,e)+0.54*smoothstep(0.6,2.4,e); s+=h; d+=k*h; }
  s/=float(RIM_N); if(s<=0.01) return vec4(0.0); vec2 n=d/max(length(d),1e-3); vec3 nb=r_back(uv+n*as*0.022,0.8), E=0.45*nb+0.75*r_back(uv+n*as*0.12,2.6)+0.5*r_back(uv+n*as*0.24,3.8); float L=r_lum(E)*uRim.z;
  /* the light stands behind him: both sides of him catch it, the upper edges most */ float bk=max(1.0-smoothstep(0.20,1.0,length(K.xy)),smoothstep(0.35,0.90,dot(normalize(prevW-uCam),uSunDir))*step(0.05,dot(uSunCol,vec3(0.3333)))); float far=smoothstep(0.50,1.0,uRim.x), w=max(0.02+0.98*smoothstep(-0.10,0.80,dot(n,ld)),/* from afar it draws him, near the lens it only touches him: a line all round is a sticker */ mix(0.14,0.42,far)*bk*smoothstep(mix(-0.35,-1.05,far),mix(0.75,0.25,far),n.y))*mix(0.70,1.0,saturate(L/(1.3*K.z+2.0e-3))); /* where he already stands dark against something bright there is nothing to rescue */ w*=1.0-0.72*smoothstep(0.30,1.10,r_lum(nb)*uRim.z);
  vec3 hue=mix(kc,E/max(r_lum(E),1e-4),0.45*smoothstep(0.0005,0.02,L)); return vec4(hue*max(top,0.34*uRim.x)*w*mix(1.10,0.95,far)*mix(vec3(1.0),vec3(1.06,0.88,0.66),0.75*far),smoothstep(0.02,0.34,s)*mix(0.62,1.0,max(g,soft))); }
/* the same light as it flashes on metal and satin where they are turned towards it */
vec3 r_glint(vec3 nV, vec2 uv, float sharp){ if(uRim.x<=0.0) return vec3(0.0); vec4 K=texelFetch(tKey,ivec2(0),0); vec3 kc=mix(texelFetch(tKey,ivec2(1,0),0).rgb,vec3(1.04,0.99,0.93),0.28); vec2 go=(uAhead2-uv)/vec2(uRes.y/uRes.x,1.0), ld=K.xy*1.3+go/max(length(go),1e-3)*0.42; ld/=max(length(ld),1e-3); float q=saturate(dot(nV,vec3(ld*0.80,0.60))); return kc*min(1.30*pow(K.z+1.0e-5,0.31),1.30)*pow(q,sharp)*mix(0.45,1.0,uRim.w)*(1.0-0.45*K.w); }
`;
export const SOFT_GLSL = /* glsl */ `
/* 0..1: how much a surface is turned to the light of the picture, seen from the lens; kc its colour and strength. For large soft forms: folds of cloth */
float r_soft(vec3 nV, vec2 uv, out vec3 kc){ kc=vec3(0.0); if(uRim.x<=0.0) return 0.0; vec4 K=texelFetch(tKey,ivec2(0),0); kc=mix(texelFetch(tKey,ivec2(1,0),0).rgb,vec3(1.06,0.98,0.88),0.25)*min(1.30*pow(K.z+1.0e-5,0.31),1.30); vec2 go=(uAhead2-uv)/vec2(uRes.y/uRes.x,1.0), ld=K.xy*1.3+go/max(length(go),1e-3)*0.30+vec2(0.0,0.35); ld/=max(length(ld),1e-3); return saturate(dot(nV,normalize(vec3(ld*0.88,0.48)))); }
`;
