import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { smooth } from '../core/math';
import { loadBytes } from '../core/bytes';
import { fxMaterial } from '../core/scene-kit';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/**
 * THE MANTLE, AND THE TRAIL. One sheet: matte black where it hangs from his shoulders in six deep folds, indigo further down, a window into the night sky on both sides, and from the hem on it lies along the path he has taken
 * (train.ts), splits into three tails and thins into starlight. A raised edge of gold runs round all of it. At rest it is a short, heavy drape.
 */
/** width as it was cut, in metres, s metres from the shoulders: far more than is ever needed, the rest stands in folds */
export const cutWidth = (s: number) => 0.74 + 1.16 * smooth(0, 0.50, s);
/** half as long again as any cape: metres of train behind the hem at full speed */
export const TRAIN = 5.0;

const CUT_GLSL = /* glsl */ `
/* x metres of cloth, y metres of train, z 0 at rest .. 1 riding, w metres over which it is split into tails */
uniform vec4 uCut;
/* how far it has turned from cloth into light, t along the train, n noise, s metres from the shoulders, z metres from the lens: never a curtain before it */
float r_thin(float t, float n, float s, float z){ return max(smoothstep(0.05,0.90,t+0.14*(n-0.5)),smoothstep(2.3,0.8,z)*smoothstep(uCut.x*0.6,uCut.x,s)*step(0.05,uCut.y)); }
float r_cut(float s){ return 0.74+1.16*smoothstep(0.0,0.50,s); }
/* the outline: a straight hem at rest, three pointed tails at speed. u across 0..1, s metres from the shoulders, W width here in metres. returns metres to the nearest edge, negative outside */
float r_outline(float u, float s, float W){ float S=uCut.x+uCut.y, d=min(min(u,1.0-u)*W,S-s); float q=uCut.w>0.05?(s-S+uCut.w)/uCut.w:-1.0; if(q<=0.0) return d; float q3=q*q*q; d=min(d,min(u-0.08*q-0.24*q3,1.0-0.04*q-0.31*q3-u)*W);
  vec2 c=vec2(0.36-0.05*q,0.68+0.04*q), g=vec2(0.21*pow(max(q-0.06,0.0),1.4),0.24*pow(max(q-0.24,0.0),1.35)), e=(abs(vec2(u)-c)-g)*W; if(g.x>0.0) d=min(d,e.x); if(g.y>0.0) d=min(d,e.y); return d; }
`;
const SPLINE = /* glsl */ `
uniform highp sampler2D tCl; uniform ivec2 uClN; uniform mat4 uPrevCloth;
/* cubic b-spline weights with linear end extrapolation: the surface is C2 and still passes through its border */
void r_bs(float x, int n, out int b, out vec4 w, out vec4 d){ float k=clamp(floor(x),0.0,float(n-2)); float t=x-k, t2=t*t, t3=t2*t; vec4 W=vec4(1.0-3.0*t+3.0*t2-t3,4.0-6.0*t2+3.0*t3,1.0+3.0*t+3.0*t2-3.0*t3,t3)/6.0; vec4 D=vec4(-0.5+t-0.5*t2,-2.0*t+1.5*t2,0.5+t-1.5*t2,0.5*t2);
  if(k<0.5){ b=0; w=vec4(W.y+2.0*W.x,W.z-W.x,W.w,0.0); d=vec4(D.y+2.0*D.x,D.z-D.x,D.w,0.0); } else if(k>float(n)-2.5){ b=n-4; w=vec4(0.0,W.x,W.y-W.w,W.z+2.0*W.w); d=vec4(0.0,D.x,D.y-D.w,D.z+2.0*D.w); } else { b=int(k)-1; w=W; d=D; } }
`;
const VERT = /* glsl */ `
${SPLINE}
${CUT_GLSL}
attribute vec2 aUV;
/* uv: across 0..1, row. P place, U across, V along (per row), s metres from the shoulders and its change per row */
void r_cape(int off, vec2 uv, out vec3 P, out vec3 U, out vec3 V, out vec2 s){ int bx,by; vec4 wx,dx,wy,dy; r_bs(uv.x*float(uClN.x-1),uClN.x,bx,wx,dx); r_bs(uv.y,uClN.y,by,wy,dy); vec4 p=vec4(0.0), v=p; U=vec3(0.0);
  for(int j=0;j<4;j++){ vec4 a=vec4(0.0); vec3 b=vec3(0.0); for(int i=0;i<4;i++){ vec4 q=texelFetch(tCl,ivec2(bx+i,by+j+off),0); a+=q*wx[i]; b+=q.xyz*dx[i]; } p+=a*wy[j]; U+=b*wy[j]; v+=a*dy[j]; } P=p.xyz; V=v.xyz; s=vec2(p.w,v.w); }
/* six deep folds that spread from the shoulders, a finer ripple between them; on the train they run on, two into each tail, and grow shallow. Their depth is what the cloth is held narrower than it was cut. F: height -1..1, amplitude, width, metres from the shoulders */
void r_capeAt(int off, vec2 uv, out vec3 P, out vec3 N, out vec4 F){ vec3 U,V; vec2 S; r_cape(off,uv,P,U,V,S); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1); float u=uv.x, s=S.x; float lu=max(length(dU),0.05), lv=max(length(V),0.004), slack=clamp(1.0-lu/r_cut(s),0.0,0.7);
  float A=min(0.008+lu*sqrt(slack)*0.075,0.050)*smoothstep(0.0,0.30,s)*(1.0-0.62*smoothstep(uCut.x-0.3,uCut.x+2.2,s)*step(0.05,uCut.y)); float q=s*0.8+u*2.6+1.0, ph=L_TAU*(6.0*u+0.30*sin(5.3*u+0.7)+0.10*sin(11.9*u+2.1))+1.1*sin(q), am=0.70+0.30*sin(7.7*u+1.3+0.5*s), h0=sin(ph)+0.30*sin(2.0*ph+0.7)+0.10*sin(4.0*ph+2.0), d=cos(ph)+0.60*cos(2.0*ph+0.7)+0.40*cos(4.0*ph+2.0), h=am*h0;
  float hu=A*(am*d*(L_TAU*(6.0+1.59*cos(5.3*u+0.7)+1.19*cos(11.9*u+2.1))+2.86*cos(q))+2.31*cos(7.7*u+1.3+0.5*s)*h0), hv=A*am*d*0.88*cos(q)*S.y;
  vec3 M=N-dU*(hu/(lu*lu))-V*(hv/(lv*lv)); P+=N*A*h; N=M/max(length(M),1e-9); F=vec4(h*0.78,A,lu,s); }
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
  vec3 w=l_curl(rd*1.9+off*0.012); vec4 a=r_sky(rd+off*0.004+w*0.0045,px); vec3 c=a.rgb*a.rgb*2.0; float dim=r_sky((rd+off*0.030).yzx,px*2.0).a; float f=l_fbm3(rd*3.4+off*0.020+w*0.05); c*=(0.50+0.95*smoothstep(0.34,0.66,f))*mix(0.40,1.0,dim); /* indigo, whatever the map says: a warm cloud only where it is brightest */ { float L=dot(c,vec3(0.25,0.45,0.30)); c=mix(c,L*vec3(0.40,0.27,2.35),0.80); } float T=a.a*a.a*mix(0.5,1.0,dim), star=0.0;
  for(int i=0;i<3;i++){ float R=float(i)*15.0+17.0; vec3 s=rd*R+off*(0.60-0.24*float(i))+float(i)*7.31; vec3 k=floor(s), h=l_hash33(k+float(i)*31.0); vec3 e3=s-(k+0.25+0.5*h); float r=length(e3-rd*dot(e3,rd)); /* its depth in the shell does not matter, it is a star */ float z=max(0.026,px*R*0.58); float e=exp(-r*r/(z*z)); float m=pow(h.x*0.999,11.0)*4.6+0.014+0.075*h.y*h.y*h.y; float tw=0.8+0.2*sin(uTime*(1.0+3.0*h.y)+h.z*40.0); vec3 t=mix(vec3(0.62,0.76,1.0),vec3(1.0,0.80,0.54),smoothstep(0.35,0.95,h.y)); float b=(e+0.06*step(0.965,h.x)*exp(-r/(z*2.2)))*m*tw*step(0.42,h.z)*min(1.0,0.0014/(z*z))*4.6*(0.12+0.88*T); c+=t*b; star=max(star,b); }
  return vec4(c,star); }
`;
const FRAG = /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}\n${CUT_GLSL}\n${COSMOS}
varying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold; uniform vec3 uAnchor; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO;
void capeMat(bool outside, float nv, vec3 rd, float px){
  float u=vCuv.x, s=vFold.w, W=vFold.z; vec2 m=vec2((u-0.5)*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, far=r_far(w); float d=r_outline(u,s,W), t=uCut.y>0.05?saturate((s-uCut.x)/uCut.y):0.0, bn=l_blue(gl_FragCoord.xy,uFrame).y;
  if(clamp(0.5+d/w,0.0,1.0)<bn*0.98+0.01) discard;
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float fo=outside?vFold.x:-vFold.x; /* 1 on the crest of a fold as seen from this side, -1 in its valley */
  float crest=smoothstep(-0.80,0.62,fo); gAO=mix(0.10,1.0,crest); gMet=0.0; gSpec=1.0; gEmi=vec3(0.0); gH=0.00016*r_twill(m*520.0,w*520.0)+0.00012*n2.r;
  /* heavy matte wool above, night below: on the outside it rises from the hem, inside it is everywhere */
  float night=outside?smoothstep(0.30,1.45,s+0.35*(n.r-0.5))*mix(0.35,1.0,uCut.z):smoothstep(0.02,0.25,s); gAlb=mix(mix(vec3(0.0095,0.0088,0.0100),vec3(0.0165,0.0150,0.0170),n.r)*(0.8+0.4*n2.r),vec3(0.0100,0.0070,0.0340),night); gRou=mix(0.86,0.42,night); gShe=mix(vec3(0.012,0.012,0.015),vec3(0.018,0.015,0.050),night); gSpec=mix(0.8,1.1,night);
  gWin=night*smoothstep(0.018,0.024,d)*smoothstep(0.04,0.40,nv)*mix(0.40,1.0,crest);
  /* the edge: a raised band of gold, a finger wide, bevelled, engraved. No light of its own: it flashes where it looks into the light and is brown where it does not */
  float hw=max(0.0068,0.55*w), e=d-0.0022-hw, gold=r_ln(e,hw,w)*mix(1.0,0.75,far)*(1.0-smoothstep(0.02,0.30,t)); float bev=sqrt(max(0.0,1.0-l_sq(clamp(e/0.0068,-1.0,1.0)))); float cut=(1.0-smoothstep(0.0006,0.0022,w))*(0.5+0.5*cos((s+0.5*u)*L_TAU/0.011)); gAlb=mix(gAlb,R_GOLD*0.94,gold); gMet=mix(gMet,1.0,gold); gRou=mix(gRou,0.17+0.10*n2.b,gold); gShe*=1.0-gold; gSpec=mix(gSpec,1.0,gold); gWin*=1.0-gold; gAO=mix(gAO,1.0,gold); gH+=gold*(0.0030*bev-0.0006*cut*bev); gEmi+=uGoldE*gold*(0.9*uRide.w+0.05);
  /* it thins into starlight: the sheet goes, the stars stay, then they go too */
  vec4 sky=vec4(0.0); if(gWin>0.003) sky=r_cosmos(rd,uCam-uAnchor,px); float thin=r_thin(t,n.g,s,length(vWPos-uCam)); if(1.0-smoothstep(0.07,0.17,t)*step(0.05,uCut.y)<bn*0.98+0.012||(1.0-thin)*1.4<bn) discard; gWin=mix(gWin,max(gWin,1.0-gold),thin); /* the folds are what is seen first, the night lies in them */ gEmi+=(sky.rgb*uCosmos*(1.0+1.4*uRide.w+0.25*uBeat.x)*mix(0.10,1.12,crest*crest)+vec3(0.75,0.80,1.0)*sky.w*2.2*thin)*gWin; gEmi+=uGoldE*gold*thin*0.30; gAlb*=1.0-0.55*gWin; gShe*=1.0-0.5*gWin; gSpec*=1.0-0.35*gWin; }`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: 'transformed=cP; vCuv=aUV; { vec3 pP,pN; vec4 pF; r_capeAt(textureSize(tCl,0).y/2,aUV,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv,-cV,px); } diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.5); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.020+0.20*g),R_GOLD*0.75,gMet)*gAO*(1.0-gWin); vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,mix(26.0,30.0,gMet)); outgoingLight+=(wr*0.055*(1.0-gMet)+gl*mix(vec3(0.050,0.049,0.054),R_GOLD*1.15,gMet))*gAO*(1.0-0.7*gWin); outgoingLight+=rim.rgb*rim.w*mix(vec3(0.62,0.60,0.62),R_GOLD*0.95,gMet)*(1.0-0.55*gWin)*(1.0-smoothstep(uCut.x,uCut.x+2.0,vFold.w)); }`,
  });
  finish(mat, { key: 'mantle',
    lights: /* glsl */ `material.specularColorBlended*=mix(gSpec,1.0,gMet); material.specularF90=mix(0.42*min(gSpec,1.0),1.0,gMet); /* cloth glows at its edges, it is no window pane */
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=0.42;
      #endif`,
    // the stars inside are at infinity: they follow the camera's rotation, not the cloth
    vel: /* glsl */ `{ vec2 vb=r_vel(vWPos,vPrevW); vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(uCam+(vWPos-uCam)*4000.0,1.0); vec2 vs=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); gNrmVel.zw=mix(vb,vs,step(0.5,gWin)); }` });
  /* its shadow ends where it becomes light */
  const depth = depthTwin(U, uniforms, VERT, '{ vec3 cP,cN,cU,cV; vec4 cF; vec2 cS; r_cape(0,vec2(0.5,aUV.y),cP,cU,cV,cS); float k=uCut.y>0.05?1.0-smoothstep(0.25,0.62,(cS.x-uCut.x)/uCut.y):1.0; r_capeAt(0,vec2(0.5+(aUV.x-0.5)*k,aUV.y),cP,cN,cF); transformed=cP; }', 'mantle', THREE.DoubleSide); return { mat, depth };
}
/** Where the train is on its way to becoming light it is drawn as light: the same surface once more, truly transparent. No grain, no seam: it begins under the last of the cloth. */
export function veilMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>) {
  return fxMaterial(U, { name: 'riderVeil', blend: 'premul', side: THREE.DoubleSide, uniforms: { ...R, ...own } as any,
    vertex: `${VERT}\nvarying vec2 vCuv; varying vec4 vFold; varying vec3 vW, vN; void main(){ vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); vCuv=aUV; vFold=cF; vec4 w=modelMatrix*vec4(cP,1.0); vW=w.xyz; vN=mat3(modelMatrix)*cN; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z-=0.0004*gl_Position.w; }`,
    fragment: `${RIDER_GLSL}\n${CUT_GLSL}\n${COSMOS}\nvarying vec2 vCuv; varying vec4 vFold; varying vec3 vW, vN; uniform vec3 uAnchor;
      void main(){ float u=vCuv.x, s=vFold.w, W=vFold.z; vec2 m=vec2((u-0.5)*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6; vec3 V=normalize(uCam-vW); float px=length(fwidth(V)); if(uCut.y<0.05) discard; float t=saturate((s-uCut.x)/uCut.y); if(t<=0.002) discard; float d=r_outline(u,s,W), cov=clamp(0.5+d/w,0.0,1.0); if(cov<=0.0) discard;
        float n=l_n3(vec3(m*2.3,0.37)).g, thin=r_thin(t,n,s,length(vW-uCam)), nv=abs(dot(normalize(vN),V)), fo=gl_FrontFacing?vFold.x:-vFold.x, crest=smoothstep(-0.80,0.62,fo); /* silk: thin on the crest, denser where it is folded and where it is seen edge on */
        float op=(1.0-thin)*(1.0-0.35*thin); float a=cov*op*smoothstep(0.002,0.05,t)*mix(1.0,mix(1.0,0.72,crest),smoothstep(0.1,0.5,t)); vec4 sky=r_cosmos(-V,uCam-uAnchor,px); vec3 c=sky.rgb*uCosmos*(1.0+1.4*uRide.w+0.25*uBeat.x)*mix(0.10,1.12,crest*crest)*mix(0.55,1.0,smoothstep(0.04,0.40,nv))*r_glow();
        float edge=exp(-l_sq(max(d,0.0)/0.018)); c+=mix(R_GOLD,vec3(0.55,0.62,1.0),smoothstep(0.05,0.35,t))*length(uGoldE)*edge*0.16*(1.0-t)*r_glow(); vec3 st=vec3(0.78,0.84,1.0)*sky.w*(1.4+2.2*thin)*cov*smoothstep(1.0,0.72,t)*smoothstep(0.002,0.10,t)*r_glow(); gl_FragColor=vec4(c*a+st,a); }` });
}
/** `cloth` rows are the simulated ones, `rows` all of them; V and T steps along cloth and train */
export function capeGeometry(U: number, V: number, T: number, cloth: number, rows: number, train = false) {
  const uv: number[] = [], ix: number[] = [], ys = [...Array.from({ length: V + 1 }, (_, j) => (j / V) * (cloth - 1)), ...Array.from({ length: T }, (_, j) => cloth - 1 + ((j + 1) / T) * (rows - cloth))]; for (const y of ys) for (let i = 0; i <= U; i++) uv.push(i / U, y);
  /* the opaque sheet ends early on the train, its shadow a little later */ for (let j = train ? V : 0, end = train ? ys.length - 1 : V + Math.ceil(T * 0.68); j < end; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = uv.length / 2; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 12); return g;
}
