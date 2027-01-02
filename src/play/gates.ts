import * as THREE from 'three';
import type { Ctx, Gate, Realm, RealmId } from '../core/types';
import { clamp, damp, lerp, rng, smooth, TAU } from '../core/math';
import { surface } from '../core/gbuffer';
import { fxMaterial, gbufferMaterial } from '../core/scene-kit';
import { matter, MATTER_GLSL } from '../realms/between/matter';
import { sculpt, type Shape } from '../realms/between/sculpt';
import { depthUniform, shareSong, T_GLSL } from './fx/glsl';
import { glowOf, floodOf } from './fx/vignettes';
import { picture, pictureGLSL, pictureUniforms } from './fx/window';

export const GATE_COLOR: Record<RealmId, THREE.ColorRepresentation> = { deep: 0x8fa8ff, nave: 0xb070ff, sea: 0x39b6ff, garden: 0x7dff9a, dunes: 0xffa23c, eye: 0xffe3b0, night: 0x9fc0ff, between: 0xffffff, test: 0xffffff };

/**
 * A door grows out of the holiest thing of its world: the Nave's own rose, the hanging roots of the great tree, ribs and falling water,
 * the giants' halo, ice of the ring. Asleep it is shut: the matter covers the way, a quarter of the light stands behind the seams and
 * breathes once in six seconds. When the rider comes it opens, the innermost first, and each piece finds its place round the way.
 * Behind it lies the other world as it is (fx/window.ts); its light falls on whatever stands before the door.
 * Shapes: realms/between/sculpt.ts. Matter: realms/between/matter.ts.
 */
const SHAPE: Partial<Record<RealmId, Shape>> = { nave: 'rose', sea: 'cage', garden: 'roots', dunes: 'halo', deep: 'geode', test: 'rose' };
/** metres a door is hung in front of the place its realm gives it: the drop of ocean in the Deep would drown its own */
const LIFT: Record<string, number> = { 'deep>sea': 25 };
/** how much a piece hovers in its place when the door is open (radii), and how that runs along it */
const SWAY: Record<Shape, [number, number]> = { rose: [0, 0], cage: [0.002, 1.5], roots: [0.010, 2.6], halo: [0.0015, 0], geode: [0.003, 0] };

// ------------------------------------------------------------------ the matter of the doors
/** uIris: how far it is open 0..1.25, how much of the view is there 0..1, -, seed.  uState: may it open 0..1, its light, seed */
const POSE = /* glsl */ `attribute vec3 aO,aN,aC; attribute vec4 aU; attribute vec2 aP; uniform vec4 uIris; uniform vec2 uSw; varying vec4 vU,vO;
vec3 rotv(vec3 v, vec3 k, float a){ float c=cos(a), s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.0-c); }
vec3 hinge(){ return normalize(vec3(-aC.y,aC.x,0.0)+vec3(0.0,1e-5,0.0)); }
float part(float ph){ float x=clamp(uIris.x*1.5-0.5*ph,0.0,1.4), e=min(x,1.0); return e*e*e*(e*(e*6.0-15.0)+10.0)+max(x-1.0,0.0)*0.5; }
vec3 pose(float k){ vec3 p; if(aC.z>90.0) p=mix(position,aO,k); else if(aP.y>0.5) return aC+rotv(position-aC,-hinge(),aP.y*k); else { vec3 a=position-aC, b=aO-aC; float la=length(a), lb=length(b); vec3 v=mix(a/max(la,1e-4),b/max(lb,1e-4),min(k,1.0)); p=aC+v/max(length(v),1e-3)*mix(la,lb,k); } p.z+=sin(min(k,1.0)*L_PI)*aP.y;
  /* only what hangs free in the open door hovers */ float w=uSw.x*min(length(aO-position)*2.5,1.0)*min(k,1.0); p+=vec3(sin(uTime*0.83+aU.z*43.0+p.y*uSw.y),cos(uTime*0.71+aU.z*31.0),sin(uTime*0.62+aU.z*57.0+p.y*uSw.y))*w; return p; }
`;
const PARS = /* glsl */ `#include <lucy_brdf>
${T_GLSL}${MATTER_GLSL} uniform sampler2D tRose; varying vec4 vU,vO; uniform vec3 uSx,uSy,uNz,uGlow,uState; uniform vec4 uAt,uIris; vec3 gT; float gM,gH,gR,gA,gL;
/* height to normal; the footprint keeps far relief quiet */
vec3 relief(vec3 n, vec3 P, float h, float k){ vec3 dx=dFdx(P), dy=dFdy(P), r1=cross(dy,n), r2=cross(n,dx); float det=dot(dx,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-g*k); }
float lodAt(float tile){ return log2(max(512.0/(tile*t_ppm(length(vWPos-uCam))),1.0)); }
/* the carving of the giants: rings, rays, a band of steps. r in radii of the door as it stood when it was cut. returns depth of the cut */
float cutAt(vec2 p, float w){ float r=length(p), a=atan(p.y,p.x)/L_TAU; float c=0.0; 
#define RING(x,b) smoothstep(b+w,b*0.55,abs(r-(x)))
  c=max(RING(1.036,0.013),RING(1.172,0.013)); c=max(c,RING(0.948,0.013)); c=max(c,RING(0.905,0.009)); c=max(c,RING(0.598,0.012)); c=max(c,RING(0.515,0.013)); c=max(c,RING(0.212,0.012)); c=max(c,RING(0.116,0.012)); c=max(c,smoothstep(0.055+w,0.045,r));
  { float t=abs(fract(a*60.0)-0.5)*2.0, y=(r-1.060)/0.090; if(y>0.0&&y<1.0) c=max(c,smoothstep(w*22.0,-w*22.0,t-y)*0.9); } /* teeth */
  { float t=(fract(a*32.0)-0.5)/32.0*L_TAU*r, y=(r-0.63)/0.25; if(y>0.0&&y<1.0) c=max(c,smoothstep(w,-w,abs(t)-0.034*(1.0-y)*sqrt(y*3.4))); } /* rays */
  { float t=(fract(a*24.0+0.5)-0.5)/24.0*L_TAU*r; vec2 q=vec2(t,r-0.755); c=max(c,0.0); q=vec2(t,r-0.560); c=max(c,smoothstep(0.019+w,0.013,length(q))); } /* beads */
  { float s=fract(a*8.0+(r-0.23)*1.7), y=(r-0.235)/0.245; if(y>0.0&&y<1.0) c=max(c,smoothstep(0.105+w*5.0,0.075,abs(s-0.5)*r*2.0)); } return c; }
`;
const NEARD = /* glsl */ `float wk=uIris.y; vec3 q0=(vWPos-uAt.xyz)/uAt.w; float hz=dot(q0,uNz); vec3 fl=q0-uNz*hz; float rl=length(fl);`;
interface Skin { albedo: string; rough: string; light: string }
const FACE: Record<Shape, Skin> = {
  /* the Nave's own window. gT = what the glass lets through */
  rose: { albedo: /* glsl */ `float id=vU.w; vec3 g=pow(textureLod(tRose,vec2(0.5+0.5*vU.x/1.012,0.5-0.5*vU.y/1.012),log2(max(1024.0/(2.02*uAt.w*t_ppm(length(vWPos-uCam))),1.0))).rgb,vec3(2.2)); float ld=smoothstep(0.35,0.65,id), au=smoothstep(1.5,1.6,id); gT=g*(1.0-ld); gR=mt(5,vU.xy*uAt.w/0.7+vU.z,lodAt(0.7)); gM=ld; gH=(1.0-ld)*(gR-0.5)*0.0035+ld*gR*0.0012; diffuseColor.rgb=mix(g*0.05+0.002,mix(vec3(0.055,0.055,0.062)*(0.5+gR),vec3(1.0,0.66,0.29)*(0.42+0.40*gR),au),ld);`,
    rough: 'metalnessFactor=gM; roughnessFactor=mix(0.09+0.08*gR,0.42,gM);',
    /* shut, the way stands behind every pane; open, each pane is lit from it, the outer ones less */ light: /* glsl */ `float k=min(vO.w,1.0), far=max(rl-0.95,0.0); float cl=0.45+1.1*l_n2(q0.xy*0.35+vec2(uTime*0.013,0.0),1.0).r, through=mix((0.30+1.25*exp(-dot(vU.xy,vU.xy)*3.4))*2.6,5.0/(1.0+2.6*far+3.0*far*far),k)*cl; lamp+=gT*mix(vec3(l_max3(uGlow)),uGlow,0.40)*through*(0.80+0.40*gR);` },
  /* the giants' stone: gold left in some of the cuts, sand in what looks up */
  halo: { albedo: /* glsl */ `vec2 c0=vU.xy; float px=1.0/(t_ppm(length(vWPos-uCam))*uAt.w); float cut=cutAt(c0,px*1.2)*smoothstep(0.026,0.010,px)*smoothstep(0.0,0.4,abs(dot(normalize(vWNrm),uNz))); float st=mt(5,c0*uAt.w/5.0+vU.z*3.0,lodAt(5.0)), s2=mt(5,vec2(vU.x+vU.y,vO.z*1.0)*uAt.w/2.1+vU.z,lodAt(2.1)); gR=st; float gl=step(0.52,fract(vU.z*7.13+floor(length(c0)*9.0)*0.37)); gA=cut*gl; gM=gA*0.9; gH=-cut*0.030-(1.0-st)*0.014-(1.0-s2)*0.005; vec3 sto=mix(vec3(0.115,0.068,0.040),vec3(0.42,0.275,0.165),smoothstep(0.12,0.88,st*0.7+s2*0.3)); float wx=l_n2(vec2(dot(vWPos,uSx)*0.21,vWPos.y*0.013),1.0).r; sto*=0.62+0.62*smoothstep(0.35,0.62,wx); sto*=1.0-0.72*cut; float up=smoothstep(0.35,0.75,normalize(vWNrm).y+0.35*(s2-0.5)); sto=mix(sto,vec3(0.62,0.39,0.21),up*0.80); diffuseColor.rgb=mix(sto,vec3(1.0,0.64,0.25)*0.72,gA*(1.0-up)); gT=vec3(cut*(1.0-gl*0.5));`,
    rough: 'metalnessFactor=gM; roughnessFactor=mix(0.88,0.34,gM);', light: /* glsl */ `float inner=exp(-max(rl-1.0,0.0)*2.6); lamp+=uGlow*gT.x*(mix(0.75*exp(-rl*rl*1.6),0.30*inner,min(vO.w,1.0)));` },
  /* roots: light runs in their grooves like sap; leaves and white stars open on them */
  roots: { albedo: /* glsl */ `float leaf=step(4.5,vU.w); gT=vec3(0.0); gA=leaf; if(leaf<0.5){ float L=lodAt(1.7); vec2 b=vec2(vU.x+vU.z*5.0,vU.y*uAt.w/3.4+vU.z*9.0); float h=mt(6,b,L), h2=mt(6,b*vec2(2.0,2.7)+0.37,L+1.2); gR=h; gH=(h*0.75+h2*0.25)*0.055/uAt.w*3.0; float deep=smoothstep(0.42,0.12,h); vec3 bk=mix(vec3(0.030,0.019,0.013),vec3(0.245,0.165,0.098),smoothstep(0.10,0.95,h*0.75+h2*0.35)); float moss=smoothstep(0.25,0.75,normalize(vWNrm).y+0.5*(h2-0.5))*smoothstep(0.35,0.62,l_n2(vWPos.xz*0.11+vWPos.y*0.07,1.0).r); bk=mix(bk,vec3(0.075,0.105,0.022)*(0.5+h2),moss*0.8); diffuseColor.rgb=bk; float run=fract(vU.y*0.55-uTime*0.11+vU.z*7.0); gT=vec3(deep*deep*(0.25+1.6*exp(-run*7.0))); }
      else { float bl=step(0.945,vU.z), v=vU.x, u=vU.y; float ve=mt(8,vec2(abs(v)*0.9+0.03,u*0.9+0.05),1.5); gR=ve; gH=0.0; vec3 lf=mix(vec3(0.075,0.115,0.020),vec3(0.33,0.30,0.055),fract(vU.z*13.0)); diffuseColor.rgb=mix(lf*(0.6+0.7*ve),vec3(0.90,0.86,0.76),bl); gT=mix(lf*2.0*(0.5+ve),vec3(1.0,0.90,0.70)*0.8,bl); }`,
    rough: 'metalnessFactor=0.0; roughnessFactor=mix(0.86-0.25*gR,0.55,gA);', light: /* glsl */ `if(gA<0.5) lamp+=uGlow*gT.x*(0.30+0.9*exp(-max(rl-0.4,0.0)*1.6)); else { float sb=max(-dot(Nf,uSunDir),0.0); lamp+=gT*uGlow*0.9/(1.0+5.0*l_sq(max(rl-0.9,0.0))); totalEmissiveRadiance+=gT*uSunCol*sb*0.060; }` },
  /* ribs the sea has polished, a ring of water between them */
  cage: { albedo: /* glsl */ `float wat=step(6.5,vU.w); gA=wat; gT=vec3(0.0); if(wat<0.5){ float L=lodAt(2.4), h=mt(6,vec2(vU.x*1.0+vU.z*3.0,vU.y*uAt.w/11.0+vU.z),L+1.0), s=mt(5,vec2(vU.x*2.0,vU.y*uAt.w/3.0)+vU.z,L); gR=s; gH=(h*0.35+s*0.65)*0.0035/uAt.w*3.0; float old=smoothstep(0.0,0.62,h*0.15+s*0.85), wet=smoothstep(-0.45,-1.10,q0y+0.10*s); diffuseColor.rgb=mix(vec3(0.52,0.51,0.48),vec3(0.84,0.83,0.79),old)*mix(1.0,0.40,wet); gT=vec3(0.95,0.88,0.78)*old; }
      else { vec3 h=mt3(0,vec2(vU.x*2.0-uTime*0.16,vU.y*uAt.w/2.6+uTime*0.10),lodAt(2.6),0.008); gH=h.x*0.016/uAt.w*3.0; gR=h.x; diffuseColor.rgb=vec3(0.004,0.012,0.016)+vec3(0.55,0.68,0.72)*smoothstep(0.86,0.98,h.x)*0.35; }`,
    rough: 'metalnessFactor=0.0; roughnessFactor=mix(0.34+0.26*(1.0-gR),0.06,gA);', light: /* glsl */ `if(gA>0.5) lamp+=uGlow*(0.10+0.55*pow(1.0-abs(dot(Nf,V)),2.0)); else lamp+=gT*uGlow*0.16*exp(-max(rl-0.9,0.0)*2.4)*pow(1.0-abs(dot(Nf,V)),1.5);` },
  /* needles of the ring's ice: starlight in their edges, the other world in their hearts */
  geode: { albedo: /* glsl */ `vec2 b=vec2(vU.x*1.1,vU.y*0.9)+vU.z*4.0; float L=log2(max(400.0/(uAt.w*t_ppm(length(vWPos-uCam))),1.0)), c=mt(7,b,L), f=mt(7,b*2.3+0.4,L+1.0); gR=f; gT=vec3(c,vU.x,f); gH=(c*0.7+f*0.3)*0.010; diffuseColor.rgb=mix(vec3(0.045,0.075,0.115),vec3(0.62,0.74,0.86),smoothstep(0.45,1.0,c)*0.75+0.10*f);`,
    rough: 'metalnessFactor=0.0; roughnessFactor=0.07+0.22*gR;', light: /* glsl */ `float nv=abs(dot(Nf,V)), rim=pow(1.0-nv,2.6), k=min(vO.w,1.0), heart=mix(exp(-rl*rl*1.8)*1.3,exp(-max(rl-0.85,0.0)*2.1),k); lamp+=uGlow*heart*(0.10+0.55*gT.x*gT.x+0.9*rim+1.4*smoothstep(0.86,0.98,gT.x)); vec3 R=reflect(-V,Nf); float s1=pow(max(dot(R,normalize(vec3(0.3,0.8,0.5))),0.0),60.0)+pow(max(dot(R,normalize(vec3(-0.7,0.2,0.6))),0.0),90.0); totalEmissiveRadiance+=vec3(0.62,0.80,1.0)*(rim*0.050+s1*1.1+0.020*gT.x*gT.x)+uSunCol*pow(max(dot(-V,uSunDir),0.0),4.0)*rim*0.10;` },
};
function sculptureMaterial(ctx: Ctx, shape: Shape, U: Record<string, { value: any }>) {
  const F = FACE[shape], m = new THREE.MeshPhysicalMaterial({ name: 'gate.' + shape, color: 0xffffff, roughness: 0.5, metalness: 0, side: THREE.DoubleSide }), stuff = matter(ctx, shape === 'rose' ? 'nave' : null), u = { ...U, tMat: stuff.tMat, tRose: stuff.tRose };
  surface(m, ctx.U, {
    key: 'gate4.' + shape, uniforms: u, vertexPars: POSE, vertexNormal: 'float pk=part(aP.x); objectNormal=aP.y>0.5?rotv(normal,-hinge(),aP.y*pk):normalize(mix(normal,aN,min(pk,1.0))+1e-5);', vertexTransform: 'transformed=pose(pk); vU=aU; vO=vec4(position,pk);',
    fragmentPars: PARS, albedo: `gT=vec3(0.0); gM=gH=gA=gL=0.0; gR=0.5; float q0y=dot(vWPos-uAt.xyz,uSy)/uAt.w; { ${F.albedo} }`, roughMetal: F.rough, normal: 'normal=relief(normal,-vViewPosition,gH*uAt.w,1.0);',
    /* the way is a lamp: what stands round it is lit from its nearest place */
    emissive: /* glsl */ `{ ${NEARD} vec3 V=normalize(uCam-vWPos), Nf=l_toWorld(normal); vec3 c1=fl*min(1.0,0.70/max(rl,1e-3)), L1=c1-q0; float l2=dot(L1,L1); L1/=sqrt(l2+1e-4); float lam=max(dot(Nf,L1)*0.88+0.12,0.0)/(1.0+2.4*l2)*(0.30+0.70*min(1.0,abs(hz)*2.0+wk)); vec3 lamp=vec3(0.0), sd; float sn, sg=t_song(vWPos,sd,sn); ${F.light} lamp+=(diffuseColor.rgb+0.015)*uGlow*lam*2.1; totalEmissiveRadiance+=lamp*uState.x*uState.y*(1.0+2.0*sg)+diffuseColor.rgb*vec3(1.0,0.70,0.40)*sg*0.5; }`,
  });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.onBeforeCompile = (s: any) => { Object.assign(s.uniforms, ctx.U, u); s.vertexShader = s.vertexShader.replace('void main() {', `#include <lucy_lib>\n${POSE}\nvoid main() {`).replace('#include <begin_vertex>', 'vec3 transformed=pose(part(aP.x)); vU=vO=vec4(0.0);'); }; depth.customProgramCacheKey = () => 'gate4Depth';
  return { m, depth };
}

/** What the open way throws on the ground, the walls and the rider: read from the finished picture, no lamp needed. The colours are those of the view, as each place sees it */
function spillMaterial(ctx: Ctx, to: RealmId, U: Record<string, { value: any }>, reach: number) {
  const G = (i: number) => ({ get value() { return (ctx.pipeline as any)?.gbuf?.textures?.[i] ?? null; }, set value(_v: any) {} });
  const m = fxMaterial(ctx.U, { name: 'gateSpill', depthTest: false, side: THREE.BackSide, uniforms: { ...U, ...pictureUniforms(picture(ctx, to), 'A'), tLinC: depthUniform(ctx), tNrm: G(1), tAlb: G(2), uReach: { value: reach } }, vertex: 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragment: /* glsl */ `uniform sampler2D tLinC,tNrm,tAlb; uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt,uIris; uniform float uReach; ${pictureGLSL('A')}
    void main(){ ivec2 px=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,px,0).r; vec3 P=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz, d=P-uAt.xyz; float R=uAt.w, l0=length(d); if(l0>uReach) discard; vec4 al=texelFetch(tAlb,px,0); if(al.r+al.g+al.b<=0.0) discard; float h=dot(d,uNz), side=h<0.0?-1.0:1.0; vec3 e=d-uNz*h; float r=length(e); if(abs(h)<0.12*R&&r<1.9*R) discard; /* the door lights itself */
      vec3 c=uAt.xyz+e*min(1.0,0.72*R/max(r,1e-3)), L=c-P; float l2=dot(L,L); L/=sqrt(l2); vec3 N=l_octDec(texelFetch(tNrm,px,0).xy); float E=max(dot(N,L),0.0)*max(dot(-L,uNz*side),0.0)*R*R/(l2+0.40*R*R)*smoothstep(uReach,uReach*0.45,l0);
      /* the way as this place sees it */ vec3 v=vec3(dot(L,uSx*side),dot(L,uSy),min(-dot(L,-uNz*side),-0.15)); vec3 pc=picA(clamp(picUVA(v),0.12,0.88),5.6); float pm=max(l_max3(pc),1e-3); vec3 col=mix(uGlow,pc/pm*l_max3(uGlow)*(0.55+0.45*clamp(pm*2.5,0.0,1.6)),0.6*uPicA.z);
      gl_FragColor=vec4(al.rgb*al.rgb*col*E*uState.x*uState.y*uIris.y*8.5,0.0); }` }); return m;
}

/** What streams through the open way (sparks of the other world, turning as they come), and what falls from the door itself: sand, drops, dust of glass, frost */
function streamMaterial(ctx: Ctx, shape: Shape, U: Record<string, { value: any }>, ground: number) {
  const g: Record<Shape, [number, number]> = { rose: [0.10, 0.35], cage: [2.4, 1.0], roots: [0.12, 0.45], halo: [1.7, 1.0], geode: [0.02, 0.6] };
  return fxMaterial(ctx.U, { name: 'gateStream', uniforms: { ...U, uFall: { value: new THREE.Vector4(g[shape][0], g[shape][1], ground, shape === 'halo' ? 1 : shape === 'cage' ? 2 : 0) } }, vertex: /* glsl */ `${T_GLSL} uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt,uIris,uFall; varying vec3 vC; varying vec4 vD;
    void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec3(0.0); vD=vec4(0.0); float n=float(gl_InstanceID), R=uAt.w; vec3 h=l_hash33(vec3(n,uState.z*97.0,4.0)), k=l_hash33(vec3(n,uState.z*31.0,9.0)); float own=step(0.58,h.x), life=mix(3.2,own>0.5&&uFall.x>1.0?1.5:5.0,own), t=uTime/life+h.y, c=floor(t), u=fract(t); h=fract(h+c*vec3(0.37,0.61,0.83)); float side=dot(uCam-uAt.xyz,uNz)<0.0?-1.0:1.0; vec3 p,v; float br;
      if(own<0.5){ /* through the way */ float a=h.x*L_TAU+u*(1.2+h.z), r=0.86*sqrt(h.y)*(1.0-0.35*u)+0.55*u*u*h.z, s=u*u*(1.2+2.4*k.x)-0.05; p=vec3(cos(a)*r,sin(a)*r+0.10*u*u*(k.y-0.4),s*side); vec3 q=vec3(cos(a+0.012)*r,sin(a+0.012)*r,(s+0.006+0.022*u)*side); v=q-p; br=uIris.y*smoothstep(0.0,0.12,u)*smoothstep(1.0,0.45,u)*uState.y; }
      else { float a=h.x*L_TAU, r=mix(1.02,1.45,h.y*uIris.y); float y0=sin(a)*r, fall=0.5*uFall.x*u*u*life*life/max(R,1.0)*4.0+uFall.x*0.06*u; p=vec3(cos(a)*r+0.05*sin(uTime*0.7+h.z*9.0)*(1.0-min(uFall.x,1.0)),y0-fall,(h.z-0.5)*0.4); v=vec3(0.0,-0.010-0.09*min(uFall.x,1.0)*u,0.002); if(p.y<-uFall.z) return; br=uFall.y*smoothstep(0.0,0.10,u)*smoothstep(1.0,0.6,u)*(0.10+0.90*uIris.y)*uState.y; }
      mat3 M=mat3(uSx,uSy,uNz); vec3 w=uAt.xyz+M*p*R, w2=w+M*v*R; vec4 q=uViewProjJ*vec4(w,1.0), e=uViewProjJ*vec4(w2,1.0); if(q.w<0.6||e.w<0.6) return; float sz=(0.0016+0.0060*pow(k.z,7.0))*R*(uFall.w>0.5&&own>0.5?0.55:1.0), px=sz*t_ppm(q.w), hw=t_half(px); float tw=own<0.5||uFall.x<1.0?0.30+0.70*pow(0.5+0.5*sin(uTime*(2.0+4.0*k.x)+k.y*40.0),4.0):0.8; vec3 col=own<0.5?mix(uGlow,vec3(1.0,0.86,0.62)*l_max3(uGlow),0.35*k.x):uFall.w>1.5?vec3(0.60,0.80,0.95)*0.55:uFall.w>0.5?vec3(0.95,0.60,0.30)*0.42:mix(uGlow,vec3(1.0,0.9,0.75),0.5)*0.7;
      vC=col*br*tw*(1.6+3.0*pow(k.z,6.0))*uState.x*smoothstep(0.6,3.0,q.w); vec2 f=(e.xy/e.w-q.xy/q.w)*uRes; float L=length(f); vec2 dir=L>1e-3?f/L:vec2(1.0,0.0); vec4 o=position.x<0.5?q:e; o.xy+=(dir*(position.x*2.0-1.0)+vec2(-dir.y,dir.x)*position.y)*hw*2.0/uRes*o.w; vD=vec4(position.y*hw,px,(position.x-0.5)*(L+2.0*hw),L*0.5); gl_Position=o; }`, fragment: `${T_GLSL} varying vec3 vC; varying vec4 vD; void main(){ gl_FragColor=vec4(vC*t_hair(length(vec2(vD.x,max(abs(vD.z)-vD.w,0.0))),vD.y),0.0); }` });
}

/** waves on the skin: where the song crosses it, and where the rider comes near. xy = slope, z = height */
const SKIN = /* glsl */ `
vec3 skin(vec3 w, vec3 C, vec3 nz, float R){ vec3 s=vec3(0.0); for(int i=0;i<4;i++){ float a=uTime-uPulse[i].w; if(uPulse[i].w<0.0||a<0.0||a>6.0) continue; float h=dot(uPulse[i].xyz-C,nz); vec3 e=w-uPulse[i].xyz-(-h)*nz; e=w-(uPulse[i].xyz-nz*h); float r=length(e), l=length(vec2(r,h)); float x=a-l/T_SONG; if(x<0.0) continue; float k=exp(-x*2.1)*sin(x*17.0)*0.9; s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k; s.z+=exp(-x*5.0)*(1.0+0.5*sin(x*17.0)); }
  { vec3 e=w-uPlayer-vec3(0.0,0.9,0.0); float h=dot(e,nz); e-=nz*h; float r=length(e)/R, k=exp(-abs(h)/(R*0.9+3.0))*exp(-r*2.6); s.xy+=normalize(vec2(dot(e,uSx),dot(e,uSy))+1e-4)*k*sin(r*26.0-uTime*9.0)*0.55; s.z+=k*0.10; } return s; }
`;
const WIN_V = `varying vec3 vW; varying vec2 vP; void main(){ vP=position.xy; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
function windowMaterial(ctx: Ctx, to: RealmId, shape: Shape, U: Record<string, { value: any }>) {
  return gbufferMaterial(ctx.U, { name: 'gateWindow', side: THREE.DoubleSide, defines: shape === 'cage' ? { CURTAIN: 1 } : {}, uniforms: { ...U, ...matter(ctx), ...pictureUniforms(picture(ctx, to), 'A') }, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL}
    uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt,uIris; uniform float uGo; varying vec3 vW; varying vec2 vP; ${SKIN} ${pictureGLSL('A')} ${MATTER_GLSL}
    void main(){ vec2 p=vP; float R=uAt.w; vec3 C=uAt.xyz, e=vW-uCam; float dist=length(e); vec3 rd=e/dist; if(uGo!=0.0){ /* crossed: the picture stays where the door was, the pane flies on in front of the rider */ float t=dot(C-uCam,uNz)/dot(rd,uNz); vec3 q=t>0.0?uCam+rd*t:uCam; p=vec2(dot(q-C,uSx),dot(q-C,uSy))/R; if(t>0.0){ if(length(p)>1.0) discard; } else p*=0.9/max(length(p),0.9); } float r=length(p); if(r>1.0) discard; float side=dot(rd,uNz)<0.0?1.0:-1.0; vec3 X=uSx*side, Z=uNz*side; vec3 d=vec3(dot(rd,X),dot(rd,uSy),dot(rd,Z)); vec2 o=vec2(p.x*side,p.y);
      /* from afar the lens gathers the view, within a few radii it is true parallax */
      vec3 cc=C-uCam; float D=length(cc)/R; cc/=max(length(cc),1e-3); vec3 c=vec3(dot(cc,X),dot(cc,uSy),dot(cc,Z)); float far=smoothstep(2.5,12.0,D); float W=sqrt(1.0+l_sq(0.30*D)*smoothstep(1.5,5.0,D)); vec3 k=normalize(mix(c,vec3(0.0,0.0,-1.0),0.85*far)); d=normalize(k+(d-c)*W); d.z=min(d.z,-0.02);
      /* the light bends at the rim, and bends the more the nearer he comes: the ring draws the picture out like glass */
      vec3 s=skin(vW,C,uNz,R); vec2 sl=vec2(s.x*side,s.y); float rim=smoothstep(0.55,1.0,r), pull=smoothstep(3.2,0.4,D); vec2 lens=-o*pow(rim,3.0)*(0.16+0.55*pull); d=normalize(d+vec3(sl*0.085-lens,0.0)); float px=1.0/(t_ppm(dist)*R)*max(W/max(D,1.0),0.25); px=max(px,2.0*uCamNF.z/uRes.y*W);
      float open=uState.x, wake=uIris.y, K=uPicA.w; float lod=clamp(log2(max(px*430.0,1.0)),0.0,6.0); vec3 col=uGlow*uState.y*open*(0.012+0.42*exp(-r*r*4.6))*(0.35+1.1*l_n2(p*0.31+vec2(uTime*0.006,uTime*-0.011),1.0).r); if(wake>0.0){ vec2 sh=(l_n2(d.xy*0.9+uTime*0.010,0.0).rg-0.5)*0.004; vec3 at=vec3(o*K,0.0)+vec3(sl*0.02,0.0); vec3 dd=normalize(d+vec3(sh,0.0)); vec3 w0=lookA(at,dd,lod); /* a breath of dispersion where it is bent most */ vec3 w1=lookA(at,normalize(dd+vec3(-lens*0.10,0.0)),lod+0.5); w0.r=mix(w0.r,w1.r,rim); w0+=uGlow*0.10*(1.0-uPicA.z); col=mix(col,min(w0,vec3(40.0))*mix(1.0,1.35,pull)*uState.y,wake); }
#ifdef CURTAIN
      { /* water falls before the way; when the ribs open it parts in the middle */ float sx=p.x*1.1, a1=mt(2,vec2(sx*0.62+0.2,p.y*0.23+uTime*0.23),log2(max(px*200.0,1.0))), a2=mt(2,vec2(sx*0.27+0.6,p.y*0.11+uTime*0.17),1.0), edge=wake*1.18-0.10+0.16*(a2-0.5), cv=smoothstep(edge-0.05,edge+0.12,abs(p.x)+0.05*sin(p.y*9.0+uTime*2.0)); float st=a1*a1*0.7+a2*a2*0.5; vec3 wa=vec3(0.0010,0.0040,0.0065)+uGlow*uState.y*(0.05+0.55*st*st)*(0.35+0.65*exp(-r*r*1.4))*mix(1.0,0.45,wake)+vec3(0.55,0.78,0.92)*pow(st,3.0)*0.055*(0.3+open); col=mix(col,wa,cv*mix(1.0,0.86,wake)); }
#endif
      float ca=abs(dot(rd,uNz)), F=0.04+0.96*pow(1.0-ca,5.0);
      vec3 film=l_thinFilm(ca,260.0+190.0*l_n2(p*0.23+uTime*0.006,0.0).r+240.0*rim+40.0*s.z,1.34); col+=film*(0.0015+0.030*pow(rim,5.0)+0.08*F*rim)*(0.04+0.96*wake)*(0.25+l_max3(uGlow)*0.5); col+=(mix(vec3(1.0),uGlow,0.4)*0.6+film*0.5)*(s.z*0.10+l_sq(max(s.x*0.5+s.y,0.0))*0.55)*(0.35+0.65*open); col*=1.0-0.75*smoothstep(0.90,1.0,r);
      lucyOut(col,0.0,uNz*side,vec3(0.0),1.0,0.0);
      /* what is seen moves as if it stood far behind the door */ vec3 far3=vW+rd*R*9.0/max(W,1.0); vec4 a=uPrevViewProj*vec4(vW,1.0), b=uPrevViewProj*vec4(far3,1.0); if(b.w>0.0&&a.w>0.0) gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }` });
}
/** a hairline of light round the bezel: what is left of a door a mile away */
function hairMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateHair', uniforms: U, vertex: `${T_GLSL} uniform vec3 uGlow,uState; uniform vec4 uAt,uIris; uniform float uLock; attribute float aS; varying vec3 vC; varying vec2 vD;
    void main(){ float a=position.x, o=1.018; vec4 w=modelMatrix*vec4(cos(a)*o,sin(a)*o,0.0,1.0), w2=modelMatrix*vec4(cos(a+0.02)*o,sin(a+0.02)*o,0.0,1.0); vec4 q=uViewProjJ*w, r=uViewProjJ*w2; float d=distance(uCam,w.xyz)/uAt.w; float px=0.0042*uAt.w*t_ppm(q.w), hw=t_half(px)*smoothstep(0.1,0.6,q.w); vD=vec2(aS*hw,px); float u=a/L_TAU; float draw=smoothstep(uState.x+0.02,uState.x-0.02,abs(fract(u-0.25+0.5)-0.5)*2.0); float lk=uTime-uLock; float fl=lk>=0.0?exp(-lk*2.2):0.0; float b=0.62+0.30*sin(a+0.8+uTime*0.10)+0.12*sin(a*3.0-uTime*0.21); vec3 sd; float sn; float sg=t_song(w.xyz,sd,sn); vC=mix(vec3(1.0,0.66,0.32),uGlow/max(l_max3(uGlow),1e-3),0.22)*(b*mix(0.35,2.6,smoothstep(8.0,40.0,d))+4.0*fl+3.0*sg)*draw*smoothstep(400.0,120.0,d)*mix(0.25,1.0,max(uIris.y,smoothstep(14.0,40.0,d))); q.z+=0.0; gl_Position=t_push(q,r,aS*hw); }`, fragment: `${T_GLSL} varying vec3 vC; varying vec2 vD; void main(){ gl_FragColor=vec4(vC*t_hair(vD.x,vD.y),0.0); }` });
}
/** only the skin, for doors whose realm draws the rest */
function skinMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gateSkin', uniforms: U, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    void main(){ float r=length(vP); if(r>1.0) discard; vec3 e=vW-uCam; float dist=length(e); float ca=abs(dot(e/dist,uNz)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float near=smoothstep(14.0,2.0,dist/uAt.w); vec3 film=l_thinFilm(ca,250.0+230.0*l_n2(vP*0.21+uTime*0.008,0.0).r+60.0*s.z,1.34); float rim=smoothstep(0.80,0.99,r)*smoothstep(1.0,0.985,r); float li=l_sq(max(s.x*0.45+s.y,0.0))*0.9+s.z*0.10; vec3 c=film*(0.010+0.05*rim+0.05*pow(1.0-ca,3.0))*near+(film+uGlow*0.5)*li*0.55; gl_FragColor=vec4(c*uState.x,0.0); }` });
}

/** The last door stands inside the hole, where there is nothing but black: a pupil. Only the rider can stand before it, the plane of the disc must not cut it. */
function pupilMaterial(ctx: Ctx, U: Record<string, { value: any }>) {
  return fxMaterial(ctx.U, { name: 'gatePupil', depthTest: false, uniforms: { ...U, tLinC: depthUniform(ctx) }, vertex: WIN_V, fragment: /* glsl */ `${T_GLSL} uniform sampler2D tLinC; uniform vec3 uGlow,uNz,uSx,uSy,uState; uniform vec4 uAt; varying vec3 vW; varying vec2 vP; ${SKIN}
    float rl(float x, float px, float w){ float s=max(px*0.8,w); return exp(-l_sq(x/s))*min(1.0,w/(px*0.8)+0.22); }
    void main(){ float r=length(vP); if(r>1.0) discard; float z=texelFetch(tLinC,ivec2(gl_FragCoord.xy),0).r; if(z<60.0){ vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz; if(distance(w,uPlayer+vec3(0.0,0.9,0.0))<2.4) discard; }
      vec3 e=vW-uCam; float dist=length(e), near=smoothstep(10.0,4.0,dist/uAt.w), px=1.0/(t_ppm(dist)*uAt.w*max(abs(dot(e/dist,uNz)),0.2)); vec3 s=skin(vW,uAt.xyz,uNz,uAt.w); float q=r+0.010*dot(s.xy,vP/max(r,1e-3)), a=atan(vP.y,vP.x)/L_TAU;
      float lod=max(0.0,log2(max(1.0,1024.0*5.0*px/(L_TAU*max(q,0.05))))-0.7); float f1=l_n2(vec2(a*5.0+0.03*sin(q*9.0),q*0.22+uTime*0.004),lod).g, f2=l_n2(vec2(a*9.0+0.31,q*0.13-uTime*0.003),lod+0.85).g; float body=smoothstep(0.30,0.44,q)*smoothstep(0.97,0.70,q); float iris=(pow(f1,3.0)*1.5+pow(f2,4.0)*1.2)*body*(0.35+0.65*smoothstep(0.75,0.40,q)); float beat=1.0+0.35*uBeat.x;
      float lines=rl(q-0.985,px,0.0022)*3.4+rl(q-0.955,px,0.0010)*1.3+rl(q-0.70+0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.70-0.012*cos(a*L_TAU*24.0),px,0.0009)*0.9+rl(q-0.335,px,0.0016)*2.4*beat; vec3 g=mix(vec3(1.0,0.50,0.14),vec3(1.0,0.80,0.52),smoothstep(0.75,0.35,q)); gl_FragColor=vec4(g*(lines+iris*1.7*beat+s.z*0.5*body)*near*uState.x,0.0); }` });
}

// ------------------------------------------------------------------ the doors
interface Item {
  g: Gate; at: THREE.Vector3; root: THREE.Object3D; ring: THREE.Mesh | null; win: THREE.Mesh | null; hair: THREE.Mesh | null; spill: THREE.Mesh | null; stream: THREE.Mesh | null; side: number; U: Record<string, { value: any }>; seed: number; hi: THREE.BufferGeometry | null; lo: THREE.BufferGeometry | null;
  /** may it open (0..1), and did it a moment ago */ open: number; was: boolean; /** how far it is open, how fast that changes, whether it is awake */ o: number; ov: number; lock: boolean; /** its light */ lit: number;
}
const d = new THREE.Vector3(), m4 = new THREE.Matrix4();

/** Doors. The realm says where; this builds them out of the matter of the place, opens them before the rider and carries him through. */
export class Gates {
  private items: Item[] = []; private realm: Realm | null = null; private armed = 0; private near: string | null = null; private geo: THREE.BufferGeometry[] = []; private mats: THREE.Material[] = [];
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.armed = 1.5; if (!r.gates.length) return; const { ctx } = this, needRing = r.gates.some(g => g.style !== 'bare'), lv = ctx.quality.level, shape = SHAPE[r.id] ?? 'geode'; const disc = new THREE.CircleGeometry(1, 96), ball = new THREE.IcosahedronGeometry(1.1, 2); this.geo.push(disc, ball); const shapes = new Map<string, [THREE.BufferGeometry, THREE.BufferGeometry]>();
    const hair = new THREE.BufferGeometry(), motes = new THREE.InstancedBufferGeometry(); if (needRing) { const p: number[] = [], s: number[] = [], ix: number[] = [], n = 160; for (let i = 0; i <= n; i++) { for (const k of [-1, 1]) { p.push((i / n) * TAU, 0, 0); s.push(k); } if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); } hair.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); hair.setAttribute('aS', new THREE.Float32BufferAttribute(s, 1)); hair.setIndex(ix); motes.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); motes.setIndex([0, 1, 2, 2, 1, 3]); motes.instanceCount = Math.round(420 * ctx.quality.density); this.geo.push(hair, motes); }
    r.gates.forEach((g, gi) => {
      const at = g.position.clone().addScaledVector(d.copy(g.normal).normalize(), LIFT[r.id + '>' + g.to] ?? 0);
      const root = new THREE.Object3D(); root.position.copy(at); root.scale.setScalar(g.radius); d.copy(g.normal).normalize(); m4.lookAt(d, _o, Math.abs(d.y) > 0.98 ? _x : _y); root.quaternion.setFromRotationMatrix(m4); root.updateMatrixWorld(true); root.matrixAutoUpdate = false; const R = rng(gi * 77 + 5); const open = g.open ? g.open() : true; const bare = g.style === 'bare';
      const sx = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 0).normalize(), sy = new THREE.Vector3().setFromMatrixColumn(root.matrixWorld, 1).normalize();
      const U = { uGlow: { value: glowOf(g.to) }, uAt: { value: new THREE.Vector4(at.x, at.y, at.z, g.radius) }, uNz: { value: d.clone() }, uSx: { value: sx }, uSy: { value: sy }, uLock: { value: -100 }, uState: { value: new THREE.Vector3(open ? 1 : 0, bare ? 1 : 0.25, R()) }, uGo: { value: 0 }, uSw: { value: new THREE.Vector2(...SWAY[shape]) }, uIris: { value: new THREE.Vector4(0, 0, 0, R() * 10) } };
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, order: number, name: string) => { const o = new THREE.Mesh(geo, m); o.matrixAutoUpdate = false; o.matrix.copy(root.matrixWorld); o.matrixWorld.copy(root.matrixWorld); o.name = name; o.renderOrder = order; to.add(o); this.mats.push(m); return o; };
      let ring: THREE.Mesh | null = null, win: THREE.Mesh, hl: THREE.Mesh | null = null, spill: THREE.Mesh | null = null, stream: THREE.Mesh | null = null, hi: THREE.BufferGeometry | null = null, lo: THREE.BufferGeometry | null = null;
      if (bare) win = add(disc, g.to === 'eye' ? pupilMaterial(ctx, U) : skinMaterial(ctx, U), r.fx, 6, 'gateSkin');
      else {
        const G0 = r.ground(at), h = G0 ? clamp((at.y - G0.y) / g.radius, 0.6, 9) : 9, key = h.toFixed(1); let G = shapes.get(key); if (!G) { G = [sculpt(shape, lv >= 1 ? 1 : 0, h), sculpt(shape, 0, h)]; shapes.set(key, G); this.geo.push(...G); } [hi, lo] = G;
        const pm = sculptureMaterial(ctx, shape, U); ring = add(lo, pm.m, r.scene, 2, 'gateShape'); ring.customDepthMaterial = pm.depth; ring.castShadow = ring.receiveShadow = true; ring.frustumCulled = false; this.mats.push(pm.depth); win = add(disc, windowMaterial(ctx, g.to, shape, U), r.scene, 4, 'gateWindow'); hl = add(hair, hairMaterial(ctx, U), r.fx, 7, 'gateHair'); hl.frustumCulled = false; stream = add(motes, streamMaterial(ctx, shape, U, h), r.fx, 8, 'gateStream'); stream.frustumCulled = false;
        if (r.id !== 'deep') { const reach = g.radius * 1.3 + 9; spill = add(ball, spillMaterial(ctx, g.to, U, reach), r.fx, 1, 'gateSpill'); spill.matrix.makeScale(reach, reach, reach).setPosition(at); spill.matrixWorld.copy(spill.matrix); }
      }
      this.items.push({ g, at, root, ring, win, hair: hl, spill, stream, side: 0, open: open ? 1 : 0, was: open, o: 0, ov: 0, lock: false, lit: 0.25, U, seed: R() * 10, hi, lo });
    });
  }
  detach() { this.back(); for (const i of this.items) for (const o of [i.ring, i.win, i.hair, i.spill, i.stream]) o?.parent?.remove(o); for (const g of this.geo) g.dispose(); for (const m of this.mats) m.dispose(); this.geo.length = this.mats.length = this.items.length = 0; this.realm = null; this.near = null; }

  /** shut in its sleep but for one slow breath; open when he comes, with weight; and one breath wider while he goes through */
  private turn(it: Item, dt: number, dist: number, speed: number) {
    const R = it.g.radius, reach = Math.max(6.5 * R, speed * 2.6 + 2 * R), may = it.open > 0.35, awake = may && dist < reach * (it.lock ? 1.4 : 1), breath = 0.5 - 0.5 * Math.cos((this.ctx.U.uTime.value + it.seed) * (TAU / 6)), want = awake ? 1 + 0.22 * smooth(1.7 * R, 0.2 * R, dist) : may ? 0.018 + 0.040 * breath : 0, w = awake ? 2.15 : 1.5, z = awake ? 0.80 : 1; const n = Math.max(1, Math.ceil(dt * 60)), h = dt / n; for (let i = 0; i < n; i++) { it.ov += ((want - it.o) * w * w - 2 * z * w * it.ov) * h; it.o += it.ov * h; }
    const I = it.U.uIris.value as THREE.Vector4, wake = smooth(0.16, 0.72, it.o); I.x = clamp(it.o, 0, 1.3); I.y = wake; it.lit = lerp(0.12 + 0.13 * breath, 1, wake); if (awake && !it.lock) { it.lock = true; if (dt > 0) this.landed(it, false, dist); it.U.uLock.value = -100; } else if (awake && it.o > 0.94 && it.U.uLock.value < 0) { it.U.uLock.value = this.ctx.U.uTime.value; if (dt > 0) this.landed(it, true, dist); } else if (!awake && dist > reach * 1.4) it.lock = false;
  }
  private landed(it: Item, last: boolean, dist: number) { const { ctx } = this, v = clamp(1.2 - dist / (it.g.radius * 14)); if (v <= 0) return; ctx.audio.play(last ? 'bell' : 'impact', { gain: last ? 0.40 * v : 0.12 * v, rate: last ? 0.75 : 1.4, pos: it.at }); ctx.rig.kick(last ? 0.07 * v : 0.03 * v); if (last) ctx.input.rumble(0.25 * v, 0.2 * v, 90); }

  update(dt: number) {
    if (!this.realm) return; this.armed -= dt; const { ctx } = this, p = ctx.player, cam = ctx.camera.position; let near: string | null = null;
    for (const it of this.items) {
      const g = it.g, at = it.at, R = g.radius, open = g.open ? g.open() : true; if (open !== it.was) { it.was = open; if (open && dt > 0) { const D = cam.distanceTo(at); if (D < R * 60) { ctx.audio.play('choirSwell', { gain: 0.5, pos: at }); ctx.rig.kick(0.12 * clamp(1.4 - D / (R * 30))); } } }
      it.open = clamp(it.open + (dt * (open ? 1 : -1)) / 2.4); const st = it.U.uState.value as THREE.Vector3; st.x = it.open * it.open * (3 - 2 * it.open); d.copy(p.pos).sub(at); const s = d.dot(g.normal), lateral = Math.sqrt(Math.max(d.lengthSq() - s * s, 0)), dist = d.length();
      if (it.ring) { const D = cam.distanceTo(at) / R, wk = (it.U.uIris.value as THREE.Vector4).y; this.turn(it, dt, dist, p.speed); st.y += (it.lit - st.y) * (dt > 0 ? damp(dt, 0.20) : 0); const G = D < 11 ? it.hi! : it.lo!; if (it.ring.geometry !== G) it.ring.geometry = G; const vis = D < 260; it.ring.visible = it.win!.visible = it.hair!.visible = vis; it.ring.castShadow = D < 30; it.stream!.visible = D < 26 && st.x > 0.02; if (it.spill) it.spill.visible = D < 24 && wk > 0.01 && st.x > 0.02; }
      else it.win!.visible = st.x > 0.004 && cam.distanceTo(at) < R * (g.to === 'eye' ? 10 : 40);
      if (!open) { it.side = 0; continue; }
      if (dist < R * 9) { near = g.to; if (this.near !== g.to) { ctx.events.emit('gateNear', { to: g.to }); ctx.preload(g.to).catch(() => {}); } }
      // a gentle pull into the centre of the door
      if (dist < R * 3.2 && lateral > 0.5 && p.speed > 4) { const pull = (1 - dist / (R * 3.2)) * 26 * dt; d.addScaledVector(g.normal, -s).normalize(); p.vel.addScaledVector(d, -pull); }
      const crossed = it.side !== 0 && Math.sign(s) !== it.side && lateral < R * 1.02; it.side = Math.sign(s); if (crossed && this.armed <= 0) { this.armed = 4; this.back(); if (it.ring && !ctx.pipeline.transition.uTrans.value.y) this.through = { it, dir: it.side, hid: null, t: 0 }; ctx.travel(g.to, { color: floodOf(g.to) }).catch(e => console.error(e)); }
    }
    this.near = near; const q = this.through; if (q) { q.t += dt; if (q.t > 0.8 && !ctx.pipeline.transition.uTrans.value.y) this.back(); else this.pass(q); }
  }
  private through: Through | null = null;
  /** no journey began, or this world is left: whatever the passage hid is shown again and the pane hangs in its door */
  private back() { const q = this.through; this.through = null; if (!q) return; if (q.hid) for (const [o, v] of q.hid) o.visible = v; const w = q.it.win!; q.it.U.uGo.value = 0; w.matrix.copy(q.it.root.matrixWorld); w.matrixWorld.copy(w.matrix); w.frustumCulled = true; if (q.it.ring) q.it.ring.visible = true; }
  /** after the crossing the other world stays in front of the eye until the light has covered everything */
  private pass(t: Through) {
    const { it, dir } = t, { ctx } = this, w = it.win!, U = it.U, n = U.uNz.value as THREE.Vector3, cam = ctx.camera.position, along = d.copy(cam).sub(it.at).dot(n) * dir, ahead = d.copy(ctx.player.pos).sub(it.at).dot(n) * dir + 5, D = Math.max(ahead - along, 2.5), k = D * 2.8; U.uGo.value = dir;
    m4.makeBasis(d.copy(U.uSx.value).multiplyScalar(k), t0.copy(U.uSy.value).multiplyScalar(k), t1.copy(n).multiplyScalar(k)).setPosition(t2.copy(cam).addScaledVector(n, dir * D)); w.matrix.copy(m4); w.matrixWorld.copy(m4); w.frustumCulled = false; w.visible = true;
    if (along > -0.4 || it.g.radius > 12) { const r = this.realm!, keep = new Set<THREE.Object3D>([ctx.rider.object, ctx.rider.fx, w]); if (it.ring) keep.add(it.ring); if (!t.hid) { t.hid = []; for (const o of [...r.scene.children, ...r.fx.children]) { if (keep.has(o) || MINE.test(o.name)) continue; let lamp = false; o.traverse(c => { if ((c as any).isLight) lamp = true; }); if (!lamp) t.hid.push([o, o.visible]); } } for (const h of t.hid) h[0].visible = false; if (it.ring && along > 1) it.ring.visible = false; }
  }
}
type Through = { it: Item; dir: number; hid: [THREE.Object3D, boolean][] | null; t: number };
/** lights that belong to the rider's passage and not to the world he leaves */
const MINE = /^(spark|fx)/, t0 = new THREE.Vector3(), t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
const _o = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0);
