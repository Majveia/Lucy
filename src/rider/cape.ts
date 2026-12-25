import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { smooth } from '../core/math';
import { loadBytes } from '../core/bytes';
import { fxMaterial } from '../core/scene-kit';
import { SPLIT } from './drape';
import { cutWidth } from './cloth';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/**
 * THE MANTLE. One garment in every world and at every speed: a cope of heavy black wool, half a circle of cloth, hung from both shoulders on a yoke, slit from the middle of the back into two wings, a raised band of gold
 * round every border; its lining is the night sky. The cloth (cloth.ts) knows where it hangs, the folds are laid here: as deep as the cloth is held narrower than it was cut, pipes with steep sides, wide on their crests.
 * Riding, the last third of both wings turns from wool into night and thins until its stars are all that is left; the gold runs on to the points.
 */

/* ---------------------------------------------------------------- the cut and the folds, twice: here for the benches, below for the graphics card */
/** share of the length at which thread e (0 at the spine .. 1 at the outer border) ends: each wing runs out into a point near its outer border, from there the hem swings up to the slit in a hollow curve, like the trailing edge of a swallow */
export const hemAt = (e: number) => { const a = Math.max(0.86 - e, 0) / 0.86, b = Math.max(e - 0.86, 0) / 0.14; return 1 - 0.23 * (Math.pow(a + 0.03, 0.8) - 0.0605) - 0.05 * b * b; };
/** height and sideways shift of the folds in metres. e as above, s metres and v share of the length, wd width the wing is held at, id 0 left 1 right, go 0 standing .. 1 riding, ph phase of the ripple */
export function foldAt(e: number, s: number, v: number, wd: number, id: number, go: number, ph: number): [number, number] {
  const n = 4.7 - 0.9 * smooth(0.05, 0.9, v), x = e + (0.050 * Math.sin(2.3 * s + 3 * id + e * 4) + 0.030 * Math.sin(4.7 * s + 1 + e * 9 + id * 2)) * smooth(0, 0.25, e), p = n * x, f = Math.floor(p), h = (f * 0.618 + id * 0.37 + 0.21) % 1, k = 0.58 + 0.42 * h, la = wd / n, r = cutWidth(v) / Math.max(wd, 0.05);
  const A = Math.min(0.25 * la * Math.sqrt(Math.max(r * r - 1, 0)), 0.46 * la, 0.060) * smooth(0.02, 0.45, s) * (1 - 0.25 * go), H = A * (0.35 - 1 + (1 - Math.cos(2 * Math.PI * p)) * k) - 0.009 * smooth(0.01, 0.07, s) * (1 - smooth(0.12, 0.6, s)) * Math.cos(2 * Math.PI * 10 * e) + 0.016 * go * v * Math.sin(s * 9.5 - ph + 4 * e + 2 * id);
  return [H, 0.070 * la * Math.min(1, A / (0.3 * la)) * Math.sin(4 * Math.PI * p)];
}

const CUT_GLSL = /* glsl */ `
/* x metres from the yoke to the points, y how far the last third has turned into night and stars, z 0 standing .. 1 riding, w phase of the ripple */
uniform vec4 uCut; const float R_SPLIT=${SPLIT.toFixed(2)};
float r_hem(float e){ float a=max(0.86-e,0.0)/0.86, b=max(e-0.86,0.0)/0.14; return 1.0-0.23*(pow(a+0.03,0.8)-0.0605)-0.05*b*b; }
float r_hemS(float e){ float a=max(0.86-e,0.0)/0.86, b=max(e-0.86,0.0)/0.14; return a>0.0?0.2140*pow(a+0.03,-0.2):-0.714*b; }
/* how much of the sheet is gone: v share of the length, n noise, z metres to the lens (never a curtain before it) */
float r_thin(float v, float n, float z){ return max(uCut.y*0.62*smoothstep(0.68,1.04,v+0.12*(n-0.5)),smoothstep(2.2,0.9,z)*smoothstep(0.35,0.6,v)*uCut.z); }
`;
const SPLINE = /* glsl */ `
uniform highp sampler2D tCl; uniform ivec3 uClN; uniform mat4 uPrevCloth;
/* cubic b-spline weights with linear end extrapolation: the surface is C2 and still passes through its border */
void r_bs(float x, int n, out int b, out vec4 w, out vec4 d){ float k=clamp(floor(x),0.0,float(n-2)); float t=x-k, t2=t*t, t3=t2*t; vec4 W=vec4(1.0-3.0*t+3.0*t2-t3,4.0-6.0*t2+3.0*t3,1.0+3.0*t+3.0*t2-3.0*t3,t3)/6.0; vec4 D=vec4(-0.5+t-0.5*t2,-2.0*t+1.5*t2,0.5+t-1.5*t2,0.5*t2);
  if(k<0.5){ b=0; w=vec4(W.y+2.0*W.x,W.z-W.x,W.w,0.0); d=vec4(D.y+2.0*D.x,D.z-D.x,D.w,0.0); } else if(k>float(n)-2.5){ b=n-4; w=vec4(0.0,W.x,W.y-W.w,W.z+2.0*W.w); d=vec4(0.0,D.x,D.y-D.w,D.z+2.0*D.w); } else { b=int(k)-1; w=W; d=D; } }
`;
const VERT = /* glsl */ `
${SPLINE}
${CUT_GLSL}
attribute vec3 aW;
/* a place of a wing: w.x 0 left 1 right, w.y from the spine to the outer border, v share of the length. P place, U one wing's width from left to right, V one length downwards */
void r_wing(int off, vec3 w, float v, out vec3 P, out vec3 U, out vec3 V){ int m=uClN.x, bx,by; vec4 wx,dx,wy,dy; bool R=w.x>0.5; float m1=float(m-1), y=v*float(uClN.y-1); r_bs((R?w.y:1.0-w.y)*m1,m,bx,wx,dx); r_bs(y,uClN.y,by,wy,dy); if(R) bx+=m; P=U=V=vec3(0.0);
  for(int j=0;j<4;j++){ vec3 a=vec3(0.0), b=a; for(int i=0;i<4;i++){ vec3 q=texelFetch(tCl,ivec2(bx+i,by+j+off),0).xyz; a+=q*wx[i]; b+=q*dx[i]; } P+=a*wy[j]; U+=b*wy[j]; V+=a*dy[j]; }
  /* where the two are sewn together the cloth runs through */ float s=(1.0-smoothstep(0.0,0.14,w.y))*(1.0-smoothstep(float(uClN.z)-2.0,float(uClN.z),y)); if(s>0.0){ int r=int(y); vec3 a=texelFetch(tCl,ivec2(m-2,r+off),0).xyz, b=texelFetch(tCl,ivec2(m+1,r+off),0).xyz; U=mix(U,(b-a)*0.5,s); } U*=m1; V*=float(uClN.y-1); }
float r_cutW(float v){ return 0.42+1.50*v; }
/* x height, y sideways shift, z how deep these folds are 0..1, w crest 1 .. valley 0 */
vec4 r_folds(float e, float v, float wd, float id){ float s=v*uCut.x, n=4.7-0.9*smoothstep(0.05,0.9,v), x=e+(0.050*sin(2.3*s+3.0*id+e*4.0)+0.030*sin(4.7*s+1.0+e*9.0+id*2.0))*smoothstep(0.0,0.25,e), p=n*x, k=0.58+0.42*fract(floor(p)*0.618+id*0.37+0.21), la=wd/n, r=r_cutW(v)/max(wd,0.05);
  float A=min(min(0.25*la*sqrt(max(r*r-1.0,0.0)),0.46*la),0.060)*smoothstep(0.02,0.45,s)*(1.0-0.25*uCut.z), c=(1.0-cos(L_TAU*p))*k; float H=A*(c-0.65)-0.009*smoothstep(0.01,0.07,s)*(1.0-smoothstep(0.12,0.6,s))*cos(L_TAU*10.0*e)+0.016*uCut.z*v*sin(s*9.5-uCut.w+4.0*e+2.0*id);
  return vec4(H,0.070*la*min(1.0,A/(0.3*la))*sin(2.0*L_TAU*p),saturate(A/(0.30*la)),c*0.5/k); }
/* N out of the wool side; F: crest, depth of the folds, width of the cloth here along its own surface (m), - */
void r_capeAt(int off, vec3 w, float v, out vec3 P, out vec3 N, out vec4 F){ vec3 U,V; r_wing(off,w,v,P,U,V); N=cross(V,U); N/=max(length(N),1e-9); float wd=max(length(U),0.05), sg=w.x>0.5?1.0:-1.0; vec3 X=U*(sg/wd); const float de=0.006, dv=0.010; vec4 f0=r_folds(w.y,v,wd,w.x), fe=r_folds(w.y+de,v,wd,w.x), fv=r_folds(w.y,v+dv,wd,w.x);
  vec3 E=X*(wd+(fe.y-f0.y)/de)+N*((fe.x-f0.x)/de), S=V+N*((fv.x-f0.x)/dv)+X*((fv.y-f0.y)/dv); P+=N*f0.x+X*f0.y; N=cross(S,E)*sg; N/=max(length(N),1e-9); F=vec4(f0.w,f0.z,min(r_cutW(v),wd*(1.0+0.6*f0.z)),0.0); }
`;
/** The sky inside: a cloud of lit gas and dust, marched once by tools/rider/cosmos.cpp into an octahedral map (light in sqrt / 2, alpha: what is left of the stars behind it). Loaded once. */
export async function loadCosmos(url: string): Promise<THREE.Texture> {
  const bmp = await createImageBitmap(new Blob([await loadBytes(url)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const t = new THREE.Texture(bmp as any); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.name = 'riderCosmos'; t.onUpdate = () => { bmp.close(); t.onUpdate = null; }; /* on the card now: give its memory back */ t.needsUpdate = true; return t;
}
/** It is seen along the view ray, so it never sticks to the cloth. The map is the far sky, structure finer than its texels comes from noise, a second look at its dust hangs nearer, three shells of stars drift each by their own amount when the camera moves. */
const COSMOS = /* glsl */ `
uniform sampler2D tCosmos;
vec4 r_sky(vec3 d, float px){ /* turned so that the richest part lies where he usually rides */ d=vec3(-0.7071*d.x+0.7071*d.z,d.y,-0.7071*d.x-0.7071*d.z); d/=abs(d.x)+abs(d.y)+abs(d.z); vec2 o=d.z>=0.0?d.xy:(1.0-abs(d.yx))*vec2(d.x>=0.0?1.0:-1.0,d.y>=0.0?1.0:-1.0); float R=float(textureSize(tCosmos,0).x); return textureLod(tCosmos,(o*0.5+0.5)*(1.0-24.0/R)+12.0/R,clamp(log2(max(px*R*0.29,1e-4)),0.0,3.0)); }
vec4 r_cosmos(vec3 rd, vec3 off, float px){
  vec3 w=l_curl(rd*1.9+off*0.012); vec4 a=r_sky(rd+off*0.004+w*0.0045,px); vec3 c=a.rgb*a.rgb*2.0; float dim=r_sky((rd+off*0.030).yzx,px*2.0).a; float f=l_fbm3(rd*3.4+off*0.020+w*0.05); c*=(0.50+0.95*smoothstep(0.34,0.66,f))*mix(0.40,1.0,dim); /* indigo, whatever the map says: a warm cloud only where it is brightest */ { float L=dot(c,vec3(0.25,0.45,0.30)); c=mix(c,L*vec3(0.36,0.25,2.05),0.84); } float T=a.a*a.a*mix(0.5,1.0,dim), star=0.0;
  for(int i=0;i<3;i++){ float R=float(i)*15.0+17.0; vec3 s=rd*R+off*(0.60-0.24*float(i))+float(i)*7.31; vec3 k=floor(s), h=l_hash33(k+float(i)*31.0); vec3 e3=s-(k+0.25+0.5*h); float r=length(e3-rd*dot(e3,rd)); /* its depth in the shell does not matter, it is a star */ float z=max(0.026,px*R*0.58); float e=exp(-r*r/(z*z)); float m=pow(h.x*0.999,11.0)*4.6+0.014+0.075*h.y*h.y*h.y; float tw=0.8+0.2*sin(uTime*(1.0+3.0*h.y)+h.z*40.0); vec3 t=mix(vec3(0.62,0.76,1.0),vec3(1.0,0.80,0.54),smoothstep(0.35,0.95,h.y)); float b=(e+0.06*step(0.965,h.x)*exp(-r/(z*2.2)))*m*tw*step(0.42,h.z)*min(1.0,0.0014/(z*z))*4.6*(0.12+0.88*T); c+=t*b; star=max(star,b); }
  return vec4(c,star); }
`;
/* distances to the borders in metres along the cloth, the band of gold, shared by the sheet and its veil */
const HEM_GLSL = /* glsl */ `
varying vec4 vC; varying vec4 vFold;
/* x nearest border (slit, outer edge, hem, yoke), y pixel in metres */
vec2 r_border(){ float e=vC.y, v=vC.z, s=vC.w, W=vFold.z, L=uCut.x; vec2 m=vec2(e*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6; float up=max(R_SPLIT-v,0.0)*L, d=min(length(vec2(e*W,up)),(1.0-e)*W); float h=r_hemS(e)*L/W; d=min(d,max(r_hem(e)-v,0.0)*L/sqrt(1.0+h*h)); return vec2(min(d,s+0.002),w); }
/* a band two fingers wide, a finger from the border: coverage, position across it -1..1 */
vec2 r_band(vec2 d){ float hw=max(0.0098,0.62*d.y), e=d.x-0.0030-hw; return vec2(r_ln(e,hw,d.y),clamp(e/hw,-1.0,1.0)); }
`;
const FRAG = /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}\n${CUT_GLSL}\n${COSMOS}\n${HEM_GLSL}
varying vec3 vPrevW; uniform vec3 uAnchor; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO,gThru,gNight;
void capeMat(bool outside, float nv, vec3 rd, float px){
  float e=vC.y, v=vC.z, s=vC.w; vec2 m=vec2(e*vFold.z+vC.x*3.7,s), B=r_border(); float w=B.y, bn=l_blue(gl_FragCoord.xy,uFrame).y;
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float thin=r_thin(v,n.g,length(vWPos-uCam)); /* where it thins the veil takes over, drawn as light */ if(v>0.70&&bn<smoothstep(0.05,0.45,uCut.y)||thin>0.02&&v<=0.70&&(1.0-thin)<bn) discard;
  float fo=outside?vFold.x:1.0-vFold.x; /* 1 on the crest of a fold as seen from this side, 0 in its valley */
  float crest=smoothstep(0.02,0.80,fo); gAO=mix(1.0,mix(0.16,1.0,crest),vFold.y); gMet=0.0; gSpec=1.0; gEmi=vec3(0.0); float tw=r_twill(m*430.0,w*430.0); gH=0.00020*tw+0.00016*n2.r;
  /* wool outside: matte, a breath of blue in it, a nap that catches light only where it is seen edge on. Night inside, and from the hem upwards where he rides */
  float night=outside?smoothstep(0.54,0.76,v+0.07*(n.r-0.5))*uCut.y:smoothstep(0.012,0.05,s); gAlb=mix(vec3(0.0210,0.0206,0.0260),vec3(0.0370,0.0358,0.0440),n.r)*(0.72+0.42*n2.r)*(1.0+0.25*tw); gRou=0.90; gShe=vec3(0.062,0.062,0.080)*(0.7+0.6*n2.g);
  /* the lining is satin: it has folds of its own, and the sky lies in them */ gNight=night; gAlb=mix(gAlb,vec3(0.0115,0.0080,0.0380),night); gRou=mix(gRou,0.60,night); gShe=mix(gShe,vec3(0.022,0.018,0.075),night); gSpec=mix(0.35,0.80,night);
  vec2 bd=r_band(B); float gold=bd.x, bev=sqrt(max(0.0,1.0-l_sq(bd.y))); gold*=1.0-0.35*thin*uCut.y; gWin=night*smoothstep(0.024,0.030,B.x)*smoothstep(0.02,0.35,nv)*mix(0.55,1.0,crest); float cut=(1.0-smoothstep(0.0006,0.0022,w))*(0.5+0.5*cos((s+0.5*e)*L_TAU/0.011)); float fr=smoothstep(-1.0,-0.1,bd.y)*0.55+0.45;
  gAlb=mix(gAlb,vec3(0.96,0.50,0.135)*fr,gold); gMet=gold; gRou=mix(gRou,0.20+0.10*n2.b,gold); gShe*=1.0-gold; gSpec=mix(gSpec,1.0,gold); gWin*=1.0-gold; gAO=mix(gAO,max(gAO,0.65),gold); gH+=gold*(0.0034*bev-0.0006*cut*bev); gEmi+=uGoldE*gold*(0.9*uRide.w+0.05+0.10*thin);
  vec4 sky=vec4(0.0); if(gWin>0.003) sky=r_cosmos(rd,uCam-uAnchor,px); gEmi+=(sky.rgb*uCosmos*(1.0+1.4*uRide.w+0.25*uBeat.x)*mix(0.16,1.05,crest))*gWin; gAlb*=1.0-0.45*gWin; gShe*=1.0-0.4*gWin;
  /* light that comes through one layer of cloth: only where something strong stands behind it, dark where it is folded */ gThru=(1.0-gold)*nv*nv*mix(0.25,1.0,crest)*mix(1.0,0.5,vFold.y); }`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec4 vC; varying vec4 vFold; varying vec3 vPrevW;`,
    vertexNormal: 'vec3 cP,cN; vec4 cF; float cV=aW.z*r_hem(aW.y); r_capeAt(0,aW,cV,cP,cN,cF); objectNormal=cN; vFold=cF; vC=vec4(aW.xy,cV,cV*uCut.x);',
    vertexTransform: 'transformed=cP; { vec3 pP,pN; vec4 pF; r_capeAt(uClN.y,aW,cV,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv,-cV,px); } diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.5); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.016,0.016,0.020)+0.16*g,R_GOLD*0.75,gMet)*gAO*(1.0-gWin); vec3 wr; r_near=0.0; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,mix(20.0,30.0,gMet)); outgoingLight+=(wr*0.050*(1.0-gMet)+gl*mix(mix(vec3(0.030,0.030,0.036),vec3(0.014,0.012,0.045),gNight)*gSpec,R_GOLD*0.80,gMet))*gAO*(1.0-0.6*gWin); outgoingLight+=rim.rgb*rim.w*mix(vec3(0.36,0.35,0.38),R_GOLD*0.60,gMet)*(1.0-0.55*gWin)*(1.0-uCut.y*smoothstep(0.52,0.62,vC.z));
      /* the side he turns to the player lies in shadow most of the time: the sky behind the player fills it, cool and from one side, so that the folds have a body */ { vec3 sk=r_back(vec2(0.5,0.72),5.0); float f=0.22+0.78*l_sq(saturate(dot(nV,normalize(vec3(-0.62,0.50,0.60)))*0.62+0.38)); outgoingLight+=gAlb*(1.0-gMet)*mix(sk,vec3(0.66,0.82,1.36)*dot(sk,vec3(0.3333)),0.65)*f*gAO*2.3*(1.0-gWin); }
      { vec3 b=r_back(was,3.2); float l=max(b.r,max(b.g,b.b)); outgoingLight+=b*vec3(0.105,0.055,0.050)*smoothstep(0.35,1.6,l*uRim.z)*gThru; } }`,
  });
  finish(mat, { key: 'mantle',
    lights: /* glsl */ `material.specularColorBlended*=mix(gSpec*mix(vec3(1.0),vec3(0.50,0.45,1.25),gNight),vec3(1.0),gMet); material.specularF90=mix(0.30*min(gSpec,1.0),1.0,gMet); /* cloth glows at its edges, it is no window pane */
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=0.42;
      #endif`,
    // the stars inside are at infinity: they follow the camera's rotation, not the cloth
    vel: /* glsl */ `{ vec2 vb=r_vel(vWPos,vPrevW); vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(uCam+(vWPos-uCam)*4000.0,1.0); vec2 vs=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); gNrmVel.zw=mix(vb,vs,step(0.75,gWin)); }` });
  /* its shadow grows narrow where it becomes light */
  const depth = depthTwin(U, uniforms, VERT, '{ vec3 cP,cN; vec4 cF; float v=aW.z*r_hem(aW.y), k=1.0-0.75*uCut.y*smoothstep(0.66,1.0,v); r_capeAt(0,vec3(aW.x,mix(0.55,aW.y,k),aW.z),v,cP,cN,cF); transformed=cP; }', 'mantle', THREE.DoubleSide); return { mat, depth };
}
/** The last third of the wings on their way to becoming light: the same surface once more, truly transparent. No grain, no seam: it begins where the sheet has already turned into night. */
export function veilMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>) {
  return fxMaterial(U, { name: 'riderVeil', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...R, ...own } as any,
    vertex: `${VERT}\nvarying vec4 vC; varying vec4 vFold; varying vec3 vW, vN; void main(){ vec3 cP,cN; vec4 cF; float v=aW.z*r_hem(aW.y); r_capeAt(0,aW,v,cP,cN,cF); vC=vec4(aW.xy,v,v*uCut.x); vFold=cF; vec4 w=modelMatrix*vec4(cP,1.0); vW=w.xyz; vN=mat3(modelMatrix)*cN; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z-=0.0004*gl_Position.w; }`,
    fragment: `${RIDER_GLSL}\n${CUT_GLSL}\n${COSMOS}\n${HEM_GLSL}\nvarying vec3 vW, vN; uniform vec3 uAnchor;
      void main(){ float e=vC.y, v=vC.z; vec2 m=vec2(e*vFold.z+vC.x*3.7,vC.w), B=r_border(); vec3 V=normalize(uCam-vW); float px=length(fwidth(V)); if(v<0.66||uCut.y<0.02) discard;
        float n=l_n3(vec3(m*2.3,0.37)).g, thin=r_thin(v,n,length(vW-uCam)), nv=abs(dot(normalize(vN),V)), fo=gl_FrontFacing?vFold.x:1.0-vFold.x, crest=smoothstep(0.02,0.80,fo);
        /* silk: thin on the crest, denser where it is folded and where it is seen edge on */ float a=smoothstep(0.66,0.70,v)*smoothstep(0.02,0.45,uCut.y)*(1.0-0.94*thin)*mix(1.0,mix(1.15,0.85,crest),thin); a=min(a,1.0); vec4 sky=r_cosmos(-V,uCam-uAnchor,px); vec3 c=sky.rgb*uCosmos*(1.0+1.4*uRide.w+0.25*uBeat.x)*mix(0.16,1.05,crest)*r_glow();
        vec2 bd=r_band(B); float gold=bd.x, far=smoothstep(0.66,0.70,v)*smoothstep(0.02,0.45,uCut.y); vec3 gc=R_GOLD*length(uGoldE)*(0.10+0.20*(bd.y*0.5+0.5))*r_glow(); float ga=gold*far*(1.0-0.35*thin); vec3 st=vec3(0.80,0.86,1.0)*sky.w*(0.5+3.0*thin)*(1.0-gold)*far*r_glow()*smoothstep(1.05,0.9,v); gl_FragColor=vec4((c*a+st)*(1.0-ga)+gc*ga,mix(a,1.0,ga)); }` });
}
/** two wings of `U` x `V` cells; `from` = share of the length where it begins (the veil needs only the last third) */
export function capeGeometry(U: number, V: number, from = 0) {
  const at: number[] = [], ix: number[] = []; for (let w = 0; w < 2; w++) { const o = at.length / 3; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) at.push(w, i / U, from + ((1 - from) * j) / V); for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = o + j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; /* the wool side is the front of both */ const t = (i + j) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b]; if (!w) for (let k = 0; k < 6; k += 3) { const s = t[k]; t[k] = t[k + 1]; t[k + 1] = s; } ix.push(...t); } }
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = at.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(at, 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12); return g;
}
