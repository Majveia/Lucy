import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

const SKIN_PARS = /* glsl */ `
uniform highp sampler2D tBones; attribute vec4 aBi; attribute vec4 aBw;
void r_skin(int row, out vec4 a, out vec4 b, out vec4 c){ a=vec4(0.0); b=a; c=a; ivec4 id=ivec4(aBi+0.5); for(int k=0;k<4;k++){ float w=aBw[k]; if(w<0.002) continue; int x=id[k]*3; a+=w*texelFetch(tBones,ivec2(x,row),0); b+=w*texelFetch(tBones,ivec2(x+1,row),0); c+=w*texelFetch(tBones,ivec2(x+2,row),0); } }
`;
const FRAG = /* glsl */ `
${RIDER_GLSL}
${BUMP_GLSL}
uniform mat3 uHeadInv; uniform mat4 uBlade;
varying vec3 vRest; varying vec3 vRestN; varying vec4 vFd; varying vec3 vMi; varying vec2 vUvm; flat varying float vMat; varying vec3 vPrevW;
vec3 gAlb, gEmi, gShe; float gRou, gMet, gCC, gCCR, gSheR, gSpec, gH, gFar;
/* gold leaf poured into a groove; from far away only the long lines of light stay, the ornament rests */
void seam(float c, float glow){ gAlb=mix(gAlb,R_GOLD*0.92,c); gRou=mix(gRou,0.24,c); gMet=mix(gMet,1.0,c); gCC*=1.0-0.7*c; gShe*=1.0-c; gEmi+=uGoldE*vec3(1.0,1.10,1.28)*c*glow; }
void inlay(float c, float glow){ glow*=mix(1.0,0.22,gFar); c*=mix(1.0,0.45,gFar); gAlb=mix(gAlb,R_GOLD*0.92,c); gRou=mix(gRou,0.24,c); gMet=mix(gMet,1.0,c); gCC*=1.0-0.7*c; gShe*=1.0-c; gEmi+=uGoldE*c*glow; }
void riderMat(vec3 V){
  int m=int(vMat+0.5); float cur=(vMi.y-0.5)*2.0, fl=vMi.z*2.0; vec2 uv=vUvm; vec4 wF=max(fwidth(vFd),vec4(1e-6)); float wU=max(length(dFdx(uv)),length(dFdy(uv)))+1e-6; float wP=max(length(dFdx(vRest)),length(dFdy(vRest)))+1e-6;
  gFar=r_far(wP); float s0=vFd.x, s1=vFd.y, s2=vFd.z, e=vFd.w; float glow=r_seam(fl);
  vec4 nA=l_n3(vRest*2.3+0.17), nB=l_n3(vRest*9.0+0.53); vec3 an=abs(vRestN); an/=an.x+an.y+an.z+1e-4;
  gAlb=vec3(0.02); gEmi=vec3(0.0); gShe=vec3(0.0); gRou=0.6; gMet=0.0; gCC=0.0; gCCR=0.08; gSheR=0.5; gSpec=1.0; gH=0.0;
  if(m==1||m==2||m==6){ /* obsidian, dark ceramic, hands */
    float band=l_n3(vRest*vec3(1.1,3.4,1.1)+nA.rrr*0.35).r; float smudge=smoothstep(0.42,0.72,nB.r);
    if(m==2){ gAlb=mix(vec3(0.030,0.028,0.030),vec3(0.052,0.047,0.046),nA.g); gRou=0.36+0.12*smudge; gCC=0.55; gCCR=0.16+0.08*smudge; }
    else { gAlb=mix(vec3(0.0085,0.0075,0.0105),vec3(0.020,0.013,0.022),smoothstep(0.45,0.75,band)); gRou=0.20+0.14*smudge; gCC=1.0; gCCR=0.045+0.07*smudge; }
    float wear=smoothstep(0.16,0.46,cur+0.18*(nB.g-0.5)); gAlb=mix(gAlb,vec3(0.10,0.095,0.092),wear*0.55); gRou=mix(gRou,0.42,wear*0.6); gCC*=1.0-0.6*wear;
    /* kintsugi: one long break, a second that ends on it; the gold swells and thins like poured lacquer */
    float br=smoothstep(0.30,0.52,nA.b+0.25*nB.b-0.06); float hw=0.00075+0.0011*nB.r*nB.r; float k1=r_ln(s1,hw,wF.y)*br, k2=r_ln(s2,hw*0.8,wF.z)*r_edge(s1,wF.y)*smoothstep(0.075,0.02,abs(s1))*br; float ck=max(k1,k2);
    float se=0.0;
    if(m==6){ float tip=e-0.0072-0.0035*(nB.g-0.4); float dip=r_edge(-tip,wF.w); ck*=0.8*(1.0-dip); se=r_ln(s0,0.00055,wF.x)*(1.0-dip)*smoothstep(0.0,0.02,uv.y-0.012); gAlb=mix(gAlb,R_GOLD*0.9,dip); gMet=mix(gMet,1.0,dip); gRou=mix(gRou,0.27+0.1*nB.r,dip); gCC*=1.0-dip; gEmi+=uGoldE*dip*(0.05+0.22*glow); }
    else { se=r_ln(s0,0.0010,wF.x); float trim=r_ln(e-0.0060,0.00055,wF.w); inlay(trim*0.9,0.10+0.25*glow); gH-=0.0004*r_ln(e-0.0060,0.0012,wF.w); }
    inlay(ck,0.10+0.95*glow); gH+=0.00025*ck; seam(se,0.30+1.9*glow);
  }
  else if(m==3||m==10){ /* mantle, lining */
    if(m==3){ float fz=nB.r*0.6+l_n3(vRest*31.0).r*0.4; gAlb=vec3(0.0105,0.0102,0.0118)*(0.7+0.6*fz); gRou=0.92; gShe=vec3(0.078,0.080,0.096)*(0.6+0.8*fz); gSheR=0.42; vec2 q=vec2(uv.x,e)*520.0; gH=0.00022*r_twill(q,wU*520.0)+0.00010*fz; }
    else { gAlb=vec3(0.010,0.009,0.021); gRou=0.44; gShe=vec3(0.05,0.045,0.12); gSheR=0.3; vec2 c=floor(uv*26.0); vec3 h=l_hash32(c); vec2 q=(fract(uv*26.0)-0.25-0.5*h.xy)/26.0; float st=r_ln(length(q),0.0011*step(0.45,h.z),wU); inlay(st*0.85,0.12+0.3*glow); }
    vec2 hg=r_harag(vec2(uv.x,e),max(wU,wF.w),m==3?1.0:0.62); float cv=hg.x*step(0.0015,e); float stitch=0.82+0.18*cos((uv.x*0.7+e)*L_TAU/0.0011)*(1.0-smoothstep(0.0003,0.0008,wU));
    inlay(cv,0.035+0.10*glow); gAlb*=mix(1.0,stitch,cv); gRou=mix(gRou,0.40,cv); gH+=0.0011*hg.y*cv;
    if(m==3){ float r1=r_ln(s0,0.0012,wF.x), r2=r_ln(abs(s0)-0.0052,0.0006,wF.x)*(0.55+0.45*step(0.35,fract(e*150.0))); float in1=step(0.041,e); seam(max(r1,r2*0.6*(1.0-gFar))*in1,(0.12+1.35*glow*r1)*in1); gH-=0.0007*r_ln(s0,0.0026,wF.x)*in1; }
  }
  else if(m==0){ /* knitted under-suit */
    float k=430.0; float h=r_weave(vRest.xy*k,wP*k)*an.z+r_weave(vRest.zy*k,wP*k)*an.x+r_weave(vRest.xz*k,wP*k)*an.y; gH=0.00020*h; gAlb=vec3(0.019,0.018,0.022)*(0.85+0.5*h); gRou=0.62; gShe=vec3(0.045,0.043,0.055); gSheR=0.45;
    float rib=r_ln(abs(s0)-0.0045,0.0007,wF.x)+r_ln(s1,0.0010,wF.y); gH-=0.0004*min(rib,1.0); gAlb*=1.0-0.4*min(rib,1.0); seam(r_ln(s0,0.0011,wF.x),0.22+1.7*glow);
  }
  else if(m==4){ /* trousers */
    vec2 q=vec2(uv.x,uv.y)*560.0; float t=r_twill(q,wU*560.0); float slub=l_n3(vec3(uv.x*7.0,uv.y*1.2,0.3)).r; gH=0.00018*t; gAlb=mix(vec3(0.026,0.025,0.030),vec3(0.040,0.038,0.043),slub)*(0.85+0.4*t); gRou=0.86; gShe=vec3(0.075,0.072,0.085); gSheR=0.5;
    float st=r_ln(abs(s0)-0.0060,0.0005,wF.x)*step(0.3,fract(uv.y*170.0)); gAlb=mix(gAlb,vec3(0.10,0.085,0.06),st*0.8); gH-=0.0008*r_ln(s0,0.0030,wF.x); seam(r_ln(s0,0.0011,wF.x),0.16+1.5*glow);
  }
  else if(m==5||m==11){ /* linen wraps, sash */
    vec2 q=uv*vec2(620.0,620.0); float t=r_weave(q,wU*620.0); float sl=l_n3(vec3(uv.x*4.0,uv.y*38.0,0.2)).r, dirt=smoothstep(0.35,0.75,nA.r*0.7+nB.b*0.45); vec3 li=mix(vec3(0.60,0.545,0.455),vec3(0.47,0.405,0.315),dirt*0.8); gAlb=li*(0.80+0.28*t+0.22*sl); gAlb*=mix(0.62,1.0,smoothstep(-0.25,0.10,cur+0.1)); gRou=0.88; gShe=vec3(0.10,0.095,0.08); gSheR=0.6; gH=0.00026*t+0.0002*sl;
    float y=m==5?e:abs(uv.y); float g=m==5?max(r_ln(y-0.0042,0.00055,wF.w),0.7*r_ln(y-0.0062,0.0003,wF.w)):max(max(r_ln(y-0.0105,0.0008,wU),r_ln(y-0.0065,0.0004,wU)),r_ln(max(abs(fract(uv.x*55.0)-0.5)/55.0+y*0.9-0.0042,-1.0),0.0006,wU)*step(y,0.0052)); inlay(g*(m==5?0.9:1.0),0.03+0.10*glow);
  }
  else if(m==7){ /* mask: black glass, a rose window drowned in it */
    gAlb=vec3(0.004); gRou=0.10; gCC=1.0; gCCR=0.045; vec3 v=uHeadInv*V; vec2 sh=v.xy/max(v.z,0.35); float I=0.0; float w0=wU*1.2;
    for(int i=0;i<2;i++){ vec2 q=uv-sh*(0.014+0.022*float(i)); q.y*=0.84; float r=length(q), a=atan(q.x,q.y); float L=0.0;
      if(i==0){ L+=r_ln(r-0.0150,0.00045,w0)+r_ln(r-0.0300,0.00045,w0)+0.8*r_ln(r-0.0455,0.00045,w0)+0.6*r_ln(r-0.0610,0.0004,w0); }
      else { float k=L_TAU/12.0; float b=abs(mod(a+k*0.5,k)-k*0.5); vec2 c=vec2(sin(b),cos(b))*r; L+=0.8*r_ln(length(c-vec2(0.0,0.0375))-0.0078,0.0004,w0)+0.6*r_ln(length(c-vec2(0.0,0.0530))-0.0062,0.00035,w0)+exp(-r*r/0.00004)*0.8; }
      I+=L*exp(-r*r/0.0028)*(0.55+0.45*sin(r*150.0-uTime*1.7)); }
    gEmi+=uGoldE*I*(0.22+1.1*glow+1.6*uRide.w); gEmi+=uGoldE*exp(-dot(uv,uv)/0.0016)*(0.012+0.05*glow);
  }
  else if(m==8){ /* split-toe boots */
    float k=600.0; float h=r_weave(uv*k,wU*k); gAlb=vec3(0.018,0.017,0.019)*(0.9+0.4*h); gRou=0.66; gShe=vec3(0.03); gH=0.00015*h; float sole=smoothstep(0.0145,0.0135,e); gAlb=mix(gAlb,vec3(0.010),sole); gRou=mix(gRou,0.5,sole); inlay(r_ln(e-0.0165,0.0009,wF.w),0.10+0.9*glow);
  }
  else { gAlb=R_GOLD*0.94; gMet=1.0; gRou=0.22+0.16*nB.r; gEmi=uGoldE*(0.03+0.25*glow)*smoothstep(0.018,0.0,s0); }
}
`;

/** One draw call for the whole figure: eleven materials chosen per vertex, everything else painted from signed distances. */
export function bodyMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'rider', color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.5 } : {}) });
  const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderBody', uniforms,
    vertexPars: `${SKIN_PARS}
      uniform mat4 uPrevModel; attribute vec4 aFd; attribute vec2 aUvm; attribute vec4 aMi;
      varying vec3 vRest; varying vec3 vRestN; varying vec4 vFd; varying vec3 vMi; varying vec2 vUvm; flat varying float vMat; varying vec3 vPrevW;`,
    vertexNormal: /* glsl */ `vec4 bA,bB,bC; r_skin(0,bA,bB,bC); vRestN=normal; objectNormal=normalize(vec3(dot(bA.xyz,normal),dot(bB.xyz,normal),dot(bC.xyz,normal)));`,
    vertexTransform: /* glsl */ `{ vec4 rp=vec4(position,1.0); vec4 pA,pB,pC; r_skin(1,pA,pB,pC); transformed=vec3(dot(bA,rp),dot(bB,rp),dot(bC,rp)); vPrevW=(uPrevModel*vec4(dot(pA,rp),dot(pB,rp),dot(pC,rp),1.0)).xyz; vRest=position; vFd=aFd*0.32767; vUvm=aUvm*4.095875; vMi=aMi.xyz; vMat=floor(aMi.w*255.0+0.5); }`,
    fragmentPars: FRAG,
    albedo: /* glsl */ `riderMat(normalize(uCam-vWPos)); diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;',
    normal: 'normal=r_bump(normal,vViewPosition,gH,1.0);',
    emissive: 'totalEmissiveRadiance=gEmi*r_glow();',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float fr=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),3.5); outgoingLight+=r_around(nV,was,1.5+4.5*gRou)*((0.05+0.95*fr)*(0.75*gCC+0.8*gMet*R_GOLD)+gShe*1.6*fr)*(0.35+0.65*vMi.x); outgoingLight+=gAlb*(1.0-gMet)*r_back(vec2(0.5,0.6),4.5)*0.85*uRim.w*vMi.x; vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.0,wr); outgoingLight+=wr*(gMet>0.5?R_GOLD:vec3(0.20+0.55*gCC+3.0*gShe.g+1.1*gAlb.g))*(0.3+0.7*vMi.x); /* the blade lights the legs from below */ { vec3 bp=(uBlade*vec4(vWPos,1.0)).xyz, bn=mat3(uBlade)*(mat3(uInvView)*nV); float E=exp(-max(bp.y-0.02,0.0)/0.26)*(0.30+0.70*saturate(0.45-0.55*bn.y)); outgoingLight+=uGoldE*vec3(1.0,0.92,0.75)*E*(0.035+gAlb*(1.0-gMet)*1.5+gMet*0.35)*(0.42+0.30*uRide.x+0.40*uRide.y+0.10*uBeat.x+1.2*uRide.w)*mix(1.0,0.55,r_noon())*vMi.x; } outgoingLight=mix(outgoingLight,outgoingLight*0.45+rim.rgb*(gMet>0.5?R_GOLD*1.15:mix(vec3(0.92),vec3(1.06,1.02,0.95),saturate(gAlb.r*2.0))),rim.w); }`,
    indirect: /* glsl */ `{ float ao=vMi.x; float nv=saturate(dot(normal,normalize(vViewPosition))); float so=saturate(pow(nv+ao,exp2(-16.0*gRou-1.0))-1.0+ao); irradiance*=ao; radiance*=so;
      #ifdef USE_CLEARCOAT
        clearcoatRadiance*=saturate(ao*1.35);
      #endif
      }`,
  });
  finish(mat, {
    key: 'body',
    lights: /* glsl */ `material.clearcoat=gCC; material.clearcoatRoughness=clamp(gCCR+geometryRoughness,0.045,1.0);
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=clamp(gSheR,0.07,1.0);
      #endif`,
    vel: 'gNrmVel.zw=r_vel(vWPos,vPrevW);',
  });
  const depth = depthTwin(U, uniforms, SKIN_PARS, 'vec4 bA,bB,bC; r_skin(0,bA,bB,bC); { vec4 rp=vec4(position,1.0); transformed=vec3(dot(bA,rp),dot(bB,rp),dot(bC,rp)); }', 'body');
  return { mat, depth };
}
