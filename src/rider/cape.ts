import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { loadBytes } from '../core/bytes';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';
import { SOFT_GLSL } from './back';

/**
 * THE MANTLE. One stroke of heavy black silk over his left shoulder; inside it is the night sky. Three large folds and four small ones run through its whole length like the hairs of the brush; one woven band of gold, two and a half centimetres wide, follows its whole free edge; only its very end is frayed.
 * Its shape comes from mantle.ts by way of the cloth (cloth.ts), its folds and all of its surface are made here.
 */
const CUT_GLSL = /* glsl */ `
/* metres from the neckline to the hem: at the front edge, the middle, the back edge; w 0 standing .. 1 riding */
uniform vec4 uCut;
float r_total(float u){ return uCut.x*(1.0-u)*(1.0-2.0*u)+uCut.y*4.0*u*(1.0-u)+uCut.z*u*(2.0*u-1.0); }
/* (no longer used for the cut: the cloth itself ends in a point) metres to the nearest edge, across the cloth. u across 0..1, s from the neckline, W its width here. The corners are round */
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
/* THE FOLDS. Three large ones and four small ones, from the shoulder to the thin end without a break. Each has a broad back, one long side and one steep one, and a narrow deep valley; the small ones come and go between the large.
   x height over the valley (1 = the largest), y -1 in the valley .. 1 on the back, z how large this fold is */
vec3 r_folds1(float u, float s){ u+=(0.030*sin(L_TAU*u+s*1.15+0.6)+0.014*sin(s*2.6+u*9.0))*4.0*u*(1.0-u); float a=-0.050, b=0.070, k=0.20; if(u>0.070){ a=0.070; b=0.400; k=1.0; } if(u>0.400){ a=0.400; b=0.480; k=0.20; } if(u>0.480){ a=0.480; b=0.745; k=0.80; } if(u>0.745){ a=0.745; b=0.805; k=0.16; } if(u>0.805){ a=0.805; b=0.960; k=0.52; } if(u>0.960){ a=0.960; b=1.05; k=0.16; }
  float x=pow(clamp((u-a)/(b-a),0.0,1.0),k>0.5?0.80:1.0), c=sin(L_PI*x), q=(sqrt(c*c+0.030)-0.173205)/(1.014889-0.173205); float m=k<0.5?0.55+0.45*sin(s*1.9+k*41.0):0.88+0.12*sin(s*1.3+k*9.0); return vec3(q*k*m,2.0*q-1.0,k); }
/* gathered on his shoulder, and wherever it hangs, it lies in twice as many pipes, half as wide; the wind opens them to the three great folds */
vec3 r_folds(float u, float s){ float go=smoothstep(0.02,0.60,uCut.w)*smoothstep(0.34,1.05,s); vec3 f=r_folds1(u,s); if(go>0.999||uClN.x<14) return f; /* the coarse sheet of a phone cannot carry the narrow ones */ float u2=u*2.0+0.06; if(u2>1.0) u2-=1.0; vec3 g=r_folds1(u2,s*0.6+0.9); return mix(vec3(g.x*0.60,g.y,g.z*0.7),f,go); }
/* as deep as the cloth is held narrower than it was cut. F: -1 valley .. 1 back, depth of this fold in metres, width, metres from the neckline */
void r_capeAt(int off, vec2 uv, out vec3 P, out vec3 N, out vec4 F){ vec3 U,V; vec2 S; r_cape(off,uv,P,U,V,S); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1); float u=uv.x, s=S.x, lu=max(length(dU),0.05), lv=max(length(V),0.004);
  float free=smoothstep(0.20,0.62,s), A=min(lu*0.185,mix(0.165,0.145,uCut.w))*mix(0.62,1.0,smoothstep(0.02,0.38,s))*(1.0-0.88*smoothstep(0.66,0.97,s/max(r_total(u),0.1))); vec3 f=r_folds(u,s); const float E=0.006, G=0.03; float hu=A*(r_folds(u+E,s).x-r_folds(u-E,s).x)/(2.0*E), hv=A*(r_folds(u,s+G).x-f.x)/G*S.y;
  vec3 M=N-dU*(hu/(lu*lu))-V*(hv/(lv*lv)); /* on his body only outwards */ P+=N*A*(f.x-0.42*free); N=M/max(length(M),1e-9); F=vec4(f.y,A*f.z,lu,s); }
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
const FRAG = /* glsl */ `${RIDER_GLSL}
${SOFT_GLSL}\n${BUMP_GLSL}\n${CUT_GLSL}\n${COSMOS}
varying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold; uniform vec3 uAnchor; uniform float uTorn; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO,gCrest,gThin,gRidge;
/* THE END OF IT is frayed like the last hairs of a brush: how much shorter the cloth is at thread u, 0..1 */
float r_tear(float u, float s, float fine){ vec2 x=vec2(u*13.3+0.45*sin(u*9.0+1.0)+0.20,u*37.0+0.35*sin(u*41.0)+0.11), t=abs(fract(x)-0.5)*2.0, h=vec2(l_hash12(vec2(floor(x.x)+9.0,3.0)),l_hash12(vec2(floor(x.y)+9.0,7.0))); return 0.62*h.x*(0.35+0.65*t.x)+0.38*fine*h.y*t.y; }
void capeMat(bool outside, float nv, vec3 rd, float px){
  float u=vCuv.x, s=vFold.w, W=vFold.z; vec2 m=vec2((u-0.5)*W,s); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, side=min(u,1.0-u)*W, bn=l_blue(gl_FragCoord.xy,uFrame).y;
  float T=r_total(u), run=s/max(T,0.1), left=(1.0-uTorn*r_tear(u,s,1.0-smoothstep(0.004,0.014,w))-run)*T, d=min(side,left);
  if(clamp(0.5+d/w,0.0,1.0)<bn*0.98+0.01) discard; /* the long end never stands before the lens */ if(smoothstep(0.5,1.3,length(uCam-vWPos)+2.0*smoothstep(0.55,0.30,run)+2.0*(1.0-uCut.w))<bn) discard;
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float fo=outside?vFold.x:-vFold.x, deep=smoothstep(0.003,0.022,vFold.y); /* 1 on the back of a fold as seen from this side, -1 in its valley */
  gCrest=mix(1.0,smoothstep(-0.96,0.30,fo),deep); gRidge=mix(0.45,mix(0.10,1.0,smoothstep(-0.10,0.80,fo)),deep); /* the light lies on the backs, the flanks stay black */ gAO=mix(0.035,1.0,gCrest*gCrest); gMet=0.0; gSpec=1.0; gEmi=vec3(0.0); gWin=0.0; gThin=exp(-max(d-0.022,0.0)/0.050);
  vec3 B=r_band(vec2(side<left?s:u*W,d),w); B.x*=1.0-0.75*smoothstep(0.955,0.995,run)*step(0.35,n2.g); float cr=l_n2(vec2(u*W*1.35+s*0.10+0.21,s*0.13),3.0).r-0.5, cr2=l_n2(vec2(u*W*2.9-s*0.22+0.63,s*0.21+0.4),2.0).g-0.5; /* small creases beside the folds, drawn long by its own weight */
  if(outside){ /* heavy silk with a dull face: black, but a black that has a back and a valley */
    gH=0.00016*r_twill(m*430.0,w*430.0)+0.00012*n2.r+(0.016*cr+0.004*cr2)*smoothstep(0.10,0.55,s); gAlb=vec3(0.0056,0.0049,0.0048)*(0.85+0.30*n.r)*mix(0.10,1.0,gCrest); gRou=0.60; gShe=vec3(0.0055,0.0048,0.0044)*gCrest; gSpec=0.30;
  } else { /* the night */
    gH=0.00010*n2.r+0.014*cr*smoothstep(0.10,0.55,s); gAlb=vec3(0.0050,0.0048,0.0120)*mix(0.2,1.0,gCrest); gRou=0.50; gShe=vec3(0.008,0.008,0.018)*gCrest; gSpec=0.8; gWin=smoothstep(0.03,0.30,s)*smoothstep(0.0,0.006,d-max(0.027,1.7*w))*(1.0-B.x);
    if(gWin>0.003){ vec4 sky=r_cosmos(rd,uCam-uAnchor,px); float val=1.0-gCrest, L=r_lum(sky.rgb); vec3 ind=mix(sky.rgb,vec3(L)*vec3(0.75,0.72,1.35),0.30)*min(1.0,0.085/max(L,1e-4)); gEmi+=(/* deep: nearly black on the backs, indigo where it opens */ ind*uCosmos*(1.0+1.0*uRide.w+0.20*uBeat.x)*(0.050+0.16*val*val)+vec3(0.90,0.92,1.0)*smoothstep(0.02,0.30,sky.w)*sky.w*1.9)*gWin; } }
  gAlb=mix(gAlb,R_GOLD*mix(0.42,1.0,B.z),B.x); gMet=B.x; gRou=mix(gRou,mix(0.42,0.20,B.z),B.x); gShe*=1.0-B.x; gSpec=mix(gSpec,1.0,B.x); gH=mix(gH,B.y,B.x); gAO=mix(gAO,mix(0.45,1.0,gAO),B.x); gEmi+=uGoldE*vec3(1.0,0.80,0.50)*B.x*mix(0.55,1.0,B.z)*mix(0.5,1.0,gCrest)*(0.9*uRide.w+0.085); }`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec2 vCuv; varying vec3 vPrevW; varying vec4 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec4 cF; r_capeAt(0,aUV,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: 'transformed=cP; vCuv=aUV; { vec3 pP,pN; vec4 pF; r_capeAt(textureSize(tCl,0).y/2,aUV,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv,-cV,px); } diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35*gMet);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); outgoingLight*=mix(1.0,gAO,0.55*(1.0-gMet));
      /* THE FOLDS IN THE LIGHT of the place: a soft warm back on every fold, turned to where the picture is bright; nothing at all in the valleys. In every world the same drapery */
      vec3 kc; float q=r_soft(nV,was,kc), body=gCrest*gCrest*(0.004*q+0.165*q*q*q*gRidge)*(1.0-gMet); outgoingLight+=kc*body*mix(1.0,0.50,gWin);
      /* it is thin at its edge: a low sun behind it comes through, and only there */ float thru=pow(saturate(dot(normalize(vWPos-uCam),uSunDir)),5.0); outgoingLight+=min(uSunCol,vec3(9.0))*vec3(0.034,0.011,0.0030)*thru*gThin*gThin*(1.0-gMet)*mix(0.35,1.0,gCrest);
      vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,30.0); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.030)*gAO,R_GOLD*0.75*gAlb.r,gMet)*(1.0-0.8*gWin)+gl*R_GOLD*1.15*gAlb.r*gMet; outgoingLight+=rim.rgb*rim.w*mix(vec3(0.66,0.61,0.58),R_GOLD*0.95,gMet)*(1.0-0.45*gWin); }`,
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
