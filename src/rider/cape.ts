import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { loadBytes } from '../core/bytes';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/**
 * THE MANTLE. One heavy blanket of matte black wool, thrown over his left shoulder; inside it is the night sky. Two large folds and four small ones carry it; its cut edges have a woven border of gold, its end is torn to threads.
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
/* THE FOLDS. One sheet, two folds: a large one and one little more than half as high, and three small ones beside them that come and go. A broad round back, a narrow valley; they wander a little on their way down.
   x height over the valley (1 = the large fold), y -1 in the valley .. 1 on the back, z how large this fold is */
vec3 r_folds(float u, float s){ u+=0.034*sin(L_TAU*u+s*0.95+0.6)*4.0*u*(1.0-u)+0.012*sin(s*2.3+u*9.0)*u*(1.0-u)*4.0; float a=-0.06, b=0.10, k=0.24; if(u>0.10){ a=0.10; b=0.50; k=1.0; } if(u>0.50){ a=0.50; b=0.61; k=0.20; } if(u>0.61){ a=0.61; b=0.91; k=0.56; } if(u>0.91){ a=0.91; b=1.06; k=0.22; }
  float c=cos(L_PI*((u-a)/(b-a)-0.5)), q=(sqrt(c*c+0.045)-0.21213)/(1.02225-0.21213); float m=k<0.3?0.50+0.50*sin(s*1.7+k*23.0):0.90+0.10*sin(s*1.1+k*9.0); return vec3(q*k*m,2.0*q-1.0,k); }
/* as deep as the cloth is held narrower than it was cut. F: -1 valley .. 1 back, depth of this fold in metres, width, metres from the neckline */
void r_capeAt(int off, vec2 uv, out vec3 P, out vec3 N, out vec4 F){ vec3 U,V; vec2 S; r_cape(off,uv,P,U,V,S); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1); float u=uv.x, s=S.x, lu=max(length(dU),0.05), lv=max(length(V),0.004);
  float A=min(lu*0.19,mix(0.20,0.150,uCut.w))*smoothstep(0.06,0.80,s); vec3 f=r_folds(u,s); const float E=0.006, G=0.03; float hu=A*(r_folds(u+E,s).x-r_folds(u-E,s).x)/(2.0*E), hv=A*(r_folds(u,s+G).x-f.x)/G*S.y;
  vec3 M=N-dU*(hu/(lu*lu))-V*(hv/(lv*lv)); P+=N*A*(f.x-0.42); N=M/max(length(M),1e-9); F=vec4(f.y,A*f.z,lu,s); }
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
varying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold; uniform vec3 uAnchor; uniform float uTorn; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO;
/* THE END OF IT is torn along its threads, never cut: how much shorter the cloth is at thread u, 0..1. Strips of unequal length, in them shorter ones, in those a fringe. Standing it is only ragged, at speed the last quarter comes apart */
float r_tear(float u, float s, float fine){ u+=0.016*sin(s*2.1+u*5.0)+0.009*sin(s*5.3+u*11.0); vec3 x=vec3(u*4.9+0.50*sin(u*8.0+1.0)+0.20,u*11.7+0.40*sin(u*23.0+2.0)+0.37,u*31.0+0.35*sin(u*57.0)+0.11), t=abs(fract(x)-0.5)*2.0, h=vec3(l_hash12(vec2(floor(x.x)+9.0,3.0)),l_hash12(vec2(floor(x.y)+9.0,5.0)),l_hash12(vec2(floor(x.z)+9.0,7.0))); return 0.26*pow(t.x,1.15)*(0.40+0.80*h.x)+0.26*h.x+0.36*pow(t.y,1.1)*(0.20+0.9*h.y)+0.14*fine*t.z*(0.2+h.z); }
void capeMat(bool outside, float nv, vec3 rd, float px){
  float u=vCuv.x, s=vFold.w, W=vFold.z; vec2 m=vec2((u-0.5)*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, d=r_hem(u,s,W), bn=l_blue(gl_FragCoord.xy,uFrame).y;
  float T=r_total(u), run=s/max(T,0.1), dc=d, torn, left; { float p=(1.0-uTorn*r_tear(u,s,1.0-smoothstep(0.004,0.014,w))-run)*T; torn=p/max(length(vec2(dFdx(p),dFdy(p)))/w,1.0); left=p; d=min(min(u,1.0-u)*W,torn); }
  if(clamp(0.5+d/w,0.0,1.0)<bn*0.98+0.01) discard; /* the long end never stands before the lens */ if(smoothstep(0.6,1.6,length(uCam-vWPos)+2.0*smoothstep(0.55,0.30,run)+2.0*(1.0-uCut.w))<bn) discard;
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float fo=outside?vFold.x:-vFold.x, deep=smoothstep(0.004,0.040,vFold.y); /* 1 on the back of a fold as seen from this side, -1 in its valley */
  float crest=mix(1.0,smoothstep(-0.92,0.35,fo),deep); gAO=mix(mix(0.10,0.26,uCut.w),1.0,crest); gMet=0.0; gSpec=1.0; gEmi=vec3(0.0); gWin=0.0; float al=fract(u)<0.5?s:-s; vec2 b=vec2(0.0);
  if(outside){ /* felted wool: the darkest of his three blacks, a breath of nap along the folds */
    /* its own weight draws long soft creases down from the shoulder, between the folds */ float cr=l_n2(vec2(u*W*1.35+s*0.10+0.21,s*0.13),3.0).r-0.5, cr2=l_n2(vec2(u*W*0.62-s*0.16+0.63,s*0.10+0.4),3.5).g-0.5; gH=0.00020*r_twill(m*430.0,w*430.0)+0.00018*n2.r+(0.030*cr+0.034*cr2)*smoothstep(0.10,0.55,s); gAlb=mix(vec3(0.0040,0.0039,0.0046),vec3(0.0082,0.0077,0.0086),n.r)*(0.75+0.5*n2.r)*mix(0.35,1.0,crest)*(1.0+1.3*cr); gRou=0.88; gShe=vec3(0.0105,0.0105,0.0135)*crest; gSpec=0.55;
    /* the hand's breadth of gold: its rails stand proud and flash, what is woven between them is old and dull */
    float k=min(1.0,W/0.34)*(0.50+0.55*l_n2(vec2(s*0.13,step(0.5,u)*0.4+0.07),0.0).r+0.30*smoothstep(0.80,0.98,run)); vec3 B=r_border(vec2(dc<(T-s)*0.98?s:u*W,dc)/k,w/k); B.x*=1.0-smoothstep(0.62,0.80,run)*mix(0.35,1.0,uCut.w); { float tip=smoothstep(0.84,0.99,run), hw=0.0030+0.0085*tip*smoothstep(0.40,0.62,n2.g); float c=r_ln(torn-hw-0.001,hw,w)*smoothstep(0.50,0.66,run)*(1.0-smoothstep(0.05,0.20,left)); /* two tears that meet inside the cloth are no edge */ B=vec3(max(B.x,c),B.y+0.0016*c,mix(B.z,0.85,c)); } gAlb=mix(gAlb,R_GOLD*mix(0.34,0.96,B.z)*mix(0.45,1.0,crest),B.x); gMet=mix(gMet,1.0,B.x); gRou=mix(gRou,mix(0.46,0.19,B.z),B.x); gShe*=1.0-B.x; gSpec=mix(gSpec,1.0,B.x); gH=mix(gH,B.y,B.x); gAO=mix(gAO,mix(0.35,1.0,gAO),B.x); gEmi+=uGoldE*vec3(1.0,0.80,0.50)*B.x*mix(0.35,1.0,B.z)*mix(0.4,1.0,crest)*(0.9*uRide.w+0.075)*mix(1.0,0.75,r_day());
  } else { /* the night. It begins behind the hem, a thin bright rail of gold */
    float night=smoothstep(0.03,0.30,s); gAlb=vec3(0.0060,0.0050,0.0140); gRou=0.55; gShe=vec3(0.008,0.007,0.020); gH=0.00012*n2.r; gWin=night*smoothstep(0.018,0.024,d);
    float hw=max(0.0070,0.60*w), e=d-0.0022-hw, gold=r_ln(e,hw,w), t=clamp(e/0.0070,-1.0,1.0), bev=sqrt(max(0.0,1.0-t*t)); gold*=1.0-smoothstep(0.05,0.20,left)*step(torn,min(u,1.0-u)*W); gold=max(gold,0.8*r_ln(dc-0.0265,0.0010,w)*(1.0-smoothstep(0.55,0.70,run))); gAlb=mix(gAlb,R_GOLD*0.94,gold); gMet=gold; gRou=mix(gRou,0.18,gold); gShe*=1.0-gold; gWin*=1.0-gold; gAO=mix(gAO,1.0,gold); gH+=gold*0.0030*bev; gEmi+=uGoldE*gold*(0.9*uRide.w+0.06);
    if(gWin>0.003){ vec4 sky=r_cosmos(rd,uCam-uAnchor,px); float val=1.0-crest, L=r_lum(sky.rgb); vec3 ind=mix(sky.rgb,vec3(L)*vec3(0.75,0.72,1.35),0.30)*min(1.0,0.085/max(L,1e-4)); gEmi+=(/* a window into the night: black on the backs of the folds, indigo only where they are deep */ ind*uCosmos*(1.0+1.0*uRide.w+0.20*uBeat.x)*(0.026+0.17*val*val*val*val)+vec3(0.86,0.90,1.0)*smoothstep(0.02,0.30,sky.w)*sky.w*1.5)*gWin; } gAlb*=1.0-0.75*gWin; gShe*=1.0-0.85*gWin; gSpec*=1.0-0.85*gWin; } }`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: 'transformed=cP; vCuv=aUV; { vec3 pP,pN; vec4 pF; r_capeAt(textureSize(tCl,0).y/2,aUV,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv,-cV,px); } diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35*gMet);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.5); outgoingLight*=mix(1.0,gAO,0.6*(1.0-gMet)); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.014+0.12*g)*mix(1.0,0.45,r_day()),R_GOLD*0.70*gAlb.r,gMet)*gAO*(1.0-gWin); vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,mix(26.0,30.0,gMet)); outgoingLight+=(wr*0.060*(1.0-gMet)*gAO*mix(1.0,0.45,r_day())+gl*mix(vec3(0.060,0.056,0.056)*gAO*mix(1.0,0.62,r_day()),R_GOLD*1.10*gAlb.r,gMet))*gAO*(1.0-0.75*gWin); outgoingLight+=rim.rgb*rim.w*mix(vec3(0.62,0.60,0.62),R_GOLD*0.95,gMet)*(1.0-0.55*gWin); }`,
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
