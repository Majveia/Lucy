import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { loadBytes } from '../core/bytes';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/**
 * THE MANTLE. One heavy blanket of matte black wool, thrown over his left shoulder; inside it is the night sky. It stands in five deep folds, and a border of gold a hand's breadth wide runs round all of it.
 * Its shape comes from mantle.ts by way of the cloth (cloth.ts), its folds and all of its surface are made here.
 */
const CUT_GLSL = /* glsl */ `
/* metres from the neckline to the hem: at the front edge, the middle, the back edge; w 0 standing .. 1 riding */
uniform vec4 uCut;
float r_total(float u){ return uCut.x*(1.0-u)*(1.0-2.0*u)+uCut.y*4.0*u*(1.0-u)+uCut.z*u*(2.0*u-1.0); }
/* metres to the nearest edge, across the cloth. u across 0..1, s from the neckline, W its width here. The corners are round */
float r_hem(float u, float s, float W){ float T=r_total(u), k=(r_total(u+0.02)-r_total(u-0.02))/(0.04*max(W,0.05)), y=(T-s)/sqrt(1.0+k*k), x=min(u,1.0-u)*W; const float R=0.085; return x<R&&y<R?R-length(vec2(R-x,R-y)):min(x,y); }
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
/* uv: across 0..1, row. P place, U across, V along (per row), s metres from the neckline and its change per row */
void r_cape(int off, vec2 uv, out vec3 P, out vec3 U, out vec3 V, out vec2 s){ int bx,by; vec4 wx,dx,wy,dy; r_bs(uv.x*float(uClN.x-1),uClN.x,bx,wx,dx); r_bs(uv.y,uClN.y,by,wy,dy); vec4 p=vec4(0.0), v=p; U=vec3(0.0);
  for(int j=0;j<4;j++){ vec4 a=vec4(0.0); vec3 b=vec3(0.0); for(int i=0;i<4;i++){ vec4 q=texelFetch(tCl,ivec2(bx+i,by+j+off),0); a+=q*wx[i]; b+=q.xyz*dx[i]; } p+=a*wy[j]; U+=b*wy[j]; v+=a*dy[j]; } P=p.xyz; V=v.xyz; s=vec2(p.w,v.w); }
/* one fold of heavy wool per turn: a broad round back, a narrow deep valley. height -1..1, slope */
vec2 r_pipe(float ph){ float c=cos(ph*0.5), s=sin(ph*0.5), e=0.020, q=sqrt(c*c+e), b=sqrt(e), a=sqrt(1.0+e); return vec2(2.0*(q-b)/(a-b)-1.0, -c*s/(q*(a-b))); }
/* five of them, from the shoulders to the hem, each edge of the cloth on the back of one. As deep as the cloth is held narrower than it was cut (1.25 m). F: height -1..1, amplitude, width, metres from the neckline */
void r_capeAt(int off, vec2 uv, out vec3 P, out vec3 N, out vec4 F){ vec3 U,V; vec2 S; r_cape(off,uv,P,U,V,S); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1); float u=uv.x, s=S.x, lu=max(length(dU),0.05), lv=max(length(V),0.004), ratio=1.25/lu;
  float A=min(lu*0.2*0.50*sqrt(max(ratio-1.16,0.012)),0.060)*smoothstep(0.05,0.62,s), q=s*1.7+u*3.0, e=4.0*u*(1.0-u), ph=L_TAU*5.0*u+e*(1.45*sin(4.1*u+0.8)+0.70*sin(q)), am=0.72+0.28*sin(7.3*u+1.1+0.7*s); vec2 f=r_pipe(ph); float h=am*f.x;
  float pu=L_TAU*5.0+4.0*(1.0-2.0*u)*(1.45*sin(4.1*u+0.8)+0.70*sin(q))+e*(5.95*cos(4.1*u+0.8)+2.10*cos(q)), hu=A*(am*f.y*pu+2.04*cos(7.3*u+1.1+0.7*s)*f.x), hv=A*am*f.y*e*1.19*cos(q)*S.y;
  vec3 M=N-dU*(hu/(lu*lu))-V*(hv/(lv*lv)); P+=N*A*(h*0.92-0.10); N=M/max(length(M),1e-9); F=vec4(h,A,lu,s); }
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
  float u=vCuv.x, s=vFold.w, W=vFold.z; vec2 m=vec2((u-0.5)*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, d=r_hem(u,s,W), bn=l_blue(gl_FragCoord.xy,uFrame).y; if(clamp(0.5+d/w,0.0,1.0)<bn*0.98+0.01) discard;
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float fo=outside?vFold.x:-vFold.x, deep=smoothstep(0.004,0.040,vFold.y); /* 1 on the back of a fold as seen from this side, -1 in its valley */
  float crest=mix(1.0,smoothstep(-0.92,0.35,fo),deep); gAO=mix(0.07,1.0,crest); gMet=0.0; gSpec=1.0; gEmi=vec3(0.0); gWin=0.0; float al=fract(u)<0.5?s:-s; vec2 b=vec2(0.0);
  if(outside){ /* felted wool: the darkest of his three blacks, a breath of nap along the folds */
    gH=0.00020*r_twill(m*430.0,w*430.0)+0.00018*n2.r; gAlb=mix(vec3(0.0105,0.0100,0.0112),vec3(0.0190,0.0178,0.0196),n.r)*(0.75+0.5*n2.r)*mix(0.55,1.0,crest); gRou=0.90; gShe=vec3(0.020,0.020,0.025)*crest; gSpec=0.55;
    /* the hand's breadth of gold: its rails stand proud and flash, what is woven between them is old and dull */
    float k=min(1.0,W/0.30); vec3 B=r_border(vec2(d<(r_total(u)-s)*0.98?s:u*W,d)/k,w/k); gAlb=mix(gAlb,R_GOLD*mix(0.34,0.96,B.z)*mix(0.45,1.0,crest),B.x); gMet=mix(gMet,1.0,B.x); gRou=mix(gRou,mix(0.46,0.19,B.z),B.x); gShe*=1.0-B.x; gSpec=mix(gSpec,1.0,B.x); gH=mix(gH,B.y,B.x); gAO=mix(gAO,mix(0.35,1.0,gAO),B.x); gEmi+=uGoldE*B.x*mix(0.35,1.0,B.z)*crest*(0.9*uRide.w+0.050)*mix(1.0,0.25,r_day());
  } else { /* the night. It begins behind the hem, a thin bright rail of gold */
    float night=smoothstep(0.03,0.30,s); gAlb=vec3(0.0100,0.0070,0.0340); gRou=0.44; gShe=vec3(0.018,0.015,0.050); gH=0.00012*n2.r; gWin=night*smoothstep(0.018,0.024,d);
    float hw=max(0.0070,0.60*w), e=d-0.0022-hw, gold=r_ln(e,hw,w), t=clamp(e/0.0070,-1.0,1.0), bev=sqrt(max(0.0,1.0-t*t)); gold=max(gold,0.8*r_ln(d-0.0265,0.0010,w)); gAlb=mix(gAlb,R_GOLD*0.94,gold); gMet=gold; gRou=mix(gRou,0.18,gold); gShe*=1.0-gold; gWin*=1.0-gold; gAO=mix(gAO,1.0,gold); gH+=gold*0.0030*bev; gEmi+=uGoldE*gold*(0.9*uRide.w+0.06);
    if(gWin>0.003){ vec4 sky=r_cosmos(rd,uCam-uAnchor,px); gEmi+=(/* a window into the night: the folds only dim it */ sky.rgb*uCosmos*(1.0+1.4*uRide.w+0.25*uBeat.x)*mix(0.30,0.80,crest)+vec3(0.80,0.85,1.0)*sky.w*1.1)*gWin; } gAlb*=1.0-0.75*gWin; gShe*=1.0-0.85*gWin; gSpec*=1.0-0.85*gWin; } }`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: 'transformed=cP; vCuv=aUV; { vec3 pP,pN; vec4 pF; r_capeAt(textureSize(tCl,0).y/2,aUV,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv,-cV,px); } diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35*gMet);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.5); outgoingLight*=mix(1.0,gAO,0.6*(1.0-gMet)); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.014+0.12*g),R_GOLD*0.70*gAlb.r,gMet)*gAO*(1.0-gWin); vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,mix(26.0,30.0,gMet)); outgoingLight+=(wr*0.045*(1.0-gMet)+gl*mix(vec3(0.032,0.031,0.034),R_GOLD*1.10*gAlb.r,gMet))*gAO*(1.0-0.7*gWin); outgoingLight+=rim.rgb*rim.w*mix(vec3(0.62,0.60,0.62),R_GOLD*0.95,gMet)*(1.0-0.55*gWin); }`,
  });
  finish(mat, { key: 'mantle',
    lights: /* glsl */ `material.specularColorBlended*=mix(gSpec,1.0,gMet); material.specularF90=mix(0.42*min(gSpec,1.0),1.0,gMet); /* cloth glows at its edges, it is no window pane */
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=0.42;
      #endif`,
    // the stars inside are at infinity: they follow the camera's rotation, not the cloth
    vel: /* glsl */ `{ vec2 vb=r_vel(vWPos,vPrevW); vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(uCam+(vWPos-uCam)*4000.0,1.0); vec2 vs=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); gNrmVel.zw=mix(vb,vs,step(0.5,gWin)); }` });
  const depth = depthTwin(U, uniforms, VERT, '{ vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); transformed=cP; }', 'mantle', THREE.DoubleSide); return { mat, depth };
}
/** `cx` x `cy` = the simulated grid, `U` x `V` = steps drawn across and along */
export function capeGeometry(U: number, V: number, cy: number) {
  const uv: number[] = [], ix: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) uv.push(i / U, (j / V) * (cy - 1));
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + 1, c = a + U + 1, d = c + 1; if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = uv.length / 2; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 6); return g;
}
