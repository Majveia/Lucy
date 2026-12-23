import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { Pass, makeRT } from '../core/pass';

/**
 * What stands behind him. The last picture, small and blurred, without anything that is as near as he is:
 * the light that reaches his edges comes from there, in every world, whether it is a sun, a rose window or a ring of fire.
 * `rgb` is premultiplied with `a`, the share of real background, so that the mip chain closes the hole he leaves.
 */
export class Backlight {
  private rt = makeRT(96, 54, { mips: true, name: 'riderBack' }); private pass: Pass; private seen = -1; private p = new THREE.Vector3();
  readonly u;
  constructor(private ctx: Ctx) {
    const lin = { get value() { return ctx.pipeline.lin?.texture ?? null; }, set value(_v: any) {} };
    /** uRim: strength, width in pixels, exposure of the realm, share of the surroundings the environment map does not already give */
    this.u = { tBack: { value: this.rt.texture }, tLinP: lin, uRim: { value: new THREE.Vector4(0, 2.3, 1, 1) }, /** where he is heading, on the screen */ uAhead2: { value: new THREE.Vector2(0.5, 0.6) } };
    this.pass = new Pass(/* glsl */ `uniform sampler2D tPic; uniform highp sampler2D tLinB; uniform vec4 uB; layout(location=0) out vec4 o;
      void main(){ vec4 s=vec4(0.0); for(int i=0;i<9;i++){ vec2 q=vUv+(vec2(float(i%3),float(i/3))-1.0)*uB.zw*0.333; float w=smoothstep(uB.x+0.9,uB.x+2.6,textureLod(tLinB,q,0.0).r); vec3 c=clamp(textureLod(tPic,q,0.0).rgb,0.0,6.0e4); float l=max(c.r,max(c.g,c.b)); /* a sun is bright, not infinite */ c*=min(1.0,uB.y/max(l,1e-4)); if(!(l<1e5)) c=vec3(0.0); s+=vec4(c*w,w); } o=s/9.0; }`,
      { tPic: { value: null }, tLinB: lin, uB: { value: new THREE.Vector4(6, 14, 1 / 96, 1 / 54) } }, { name: 'riderBack' });
  }
  warm() { return this.pass.compile(this.ctx.renderer); }
  /** call before the frame is drawn; `body` is where he stood in the last picture */
  update(body: THREE.Vector3, ahead: THREE.Vector3, cut: boolean) {
    const { ctx } = this, P = ctx.pipeline, r = ctx.renderer, U = ctx.U, look = ctx.realm?.look; if (P.frame === this.seen || !P.taa || !P.lin) return; const first = this.seen < 0; this.seen = P.frame;
    const e = U.uViewProj.value.elements, b = this.p.copy(body), z = Math.max(0.3, e[3] * b.x + e[7] * b.y + e[11] * b.z + e[15]); this.pass.u.uB.value.x = z; this.pass.set('tPic', P.taa.read.texture);
    { const x = b.x + ahead.x * 500, y = b.y + ahead.y * 500, k = b.z + ahead.z * 500, w = e[3] * x + e[7] * y + e[11] * k + e[15]; if (w > 1) this.u.uAhead2.value.set((e[0] * x + e[4] * y + e[8] * k + e[12]) / w, (e[1] * x + e[5] * y + e[9] * k + e[13]) / w).multiplyScalar(0.5).addScalar(0.5); else this.u.uAhead2.value.set(0.5, 1.4); }
    const t = r.getRenderTarget(); this.pass.render(r, this.rt); r.setRenderTarget(t);
    /* the lit edge is about 3 cm wide and never less than a pixel and a half: thin limbs must survive at a hundred pixels, a portrait must not get an outline */
    const m = (2 * U.uCamNF.value.z * z) / Math.max(1, P.h), w = Math.min(Math.max((2.35 * P.h) / 540, 0.011 / m), 0.036 / m), q = this.u.uRim.value; q.y = Math.min(16, Math.max(1.5, w)); q.x = cut || first ? 0 : 1; q.z = look?.exposure ?? 1; q.w = ctx.realm?.scene.environment ? 0.3 : 1;
  }
}

export const BACK_GLSL = /* glsl */ `
uniform sampler2D tBack; uniform highp sampler2D tLinP; uniform vec4 uRim; uniform vec2 uAhead2;
vec3 r_back(vec2 uv, float lod){ vec4 c=textureLod(tBack,uv,lod)+0.06*textureLod(tBack,uv,lod+2.0)+0.004*textureLod(tBack,uv,7.0); return c.rgb/max(c.a,1e-3); }
/* 0 on black, 1 at noon: measured on the picture, not guessed from the sun */
float r_noon(){ vec4 c=textureLod(tBack,vec2(0.5),7.0); return smoothstep(0.07,0.42,l_luma(c.rgb/max(c.a,1e-3))*uRim.z); }
vec2 r_was(vec3 prevW, out float z){ vec4 q=uPrevViewProj*vec4(prevW,1.0); z=q.w; return q.xy/max(q.w,1e-3)*0.5+0.5; }
/* the surroundings in a dark mirror, for worlds without an environment map: only directions that are on the screen */
vec3 r_around(vec3 nV, vec2 uv, float lod){ float g=1.0-clamp(nV.z,0.0,1.0); vec2 o=nV.xy/max(length(nV.xy),1e-3)*vec2(uRes.y/uRes.x,1.0)*mix(0.42,0.05,g); return r_back(clamp(uv+o,0.02,0.98),lod)*smoothstep(0.12,0.75,g)*uRim.w; }
`;
export const RIM_GLSL = /* glsl */ `
/* the brightest place near him in the picture: how bright it is */
float r_key(vec2 uv){ float m=0.0; for(int i=0;i<6;i++){ float a=float(i)*1.04719755+0.5236; m=max(m,l_luma(r_back(uv+vec2(cos(a)*uRes.y/uRes.x,sin(a))*0.20,3.4))); } return max(m,l_luma(r_back(uv,3.4)))*uRim.z; }
/* backlight: xyz radiance, w how much of an edge this is. The width is counted in pixels against the silhouette, so an arm seven pixels wide gets it as well as a shoulder.
   Colour and strength are those of the picture on the side where the surface ends, measured against the brightest place around him: edges that look into the light burn, edges that look into the dark keep a trace.
   g: how far the surface turns away here (0 facing the lens .. 1 grazing) */
vec4 r_rim(vec3 prevW, float g){
  float z; vec2 uv=r_was(prevW,z); if(uRim.x<=0.0) return vec4(0.0); vec2 P=uv*uRes, d=vec2(0.0); float s=0.0, ro=l_blue(gl_FragCoord.xy,uFrame).x;
  for(int i=0;i<RIM_N;i++){ float a=(float(i)+ro)*(L_TAU/float(RIM_N)); vec2 k=vec2(cos(a),sin(a)); float e=texelFetch(tLinP,clamp(ivec2(P+k*uRim.y),ivec2(0),ivec2(uRes)-1),0).r-z; float h=0.30*smoothstep(0.08,0.30,e)+0.70*smoothstep(0.7,2.6,e); s+=h; d+=k*h; }
  s/=float(RIM_N); if(s<=0.01) return vec4(0.0); vec2 n=d/max(length(d),1e-3), as=vec2(uRes.y/uRes.x,1.0);
  vec3 nb=r_back(uv+n*as*0.022,0.8), E=0.40*nb+0.75*r_back(uv+n*as*0.12,2.6)+0.65*r_back(uv+n*as*0.24,3.8); float L=l_luma(E)*uRim.z, K=r_key(uv); E=mix(E,l_luma(E)*vec3(1.05,0.985,0.90),0.38);
  float to=saturate(L/(1.55*K+2.0e-3)); float w=0.13+0.87*to*to*(3.0-2.0*to); float top=clamp(0.86*pow(K+1.0e-5,0.38),0.0,1.25)+0.015; vec3 hue=E/max(l_luma(E),1e-4); hue=mix(vec3(1.0,0.93,0.82),hue,smoothstep(0.0005,0.01,L));
  /* the light comes from where he is going, so it lies on upper edges and shoulders; and where he already stands dark against something bright there is nothing to rescue */
  vec2 to2=(uAhead2-uv)/as; w*=0.30+0.70*smoothstep(-0.55,0.65,dot(n,to2/max(length(to2),1e-3))); w*=1.0-0.90*smoothstep(0.07,0.30,l_luma(nb)*uRim.z);
  return vec4(hue*top*w,smoothstep(0.02,0.42,s)*mix(0.45,1.0,g)); }
`;
