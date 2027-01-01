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
/* gold as metal: a strip that stands proud of what it is sewn to, bevelled to both sides, burnished along its ridge. d distance from its middle, hw half width, w footprint, metres */
void strip(float d, float hw, float w, float lit){ float c=r_ln(d,hw,w), t=clamp(d/hw,-1.0,1.0), b=sqrt(max(0.0,1.0-t*t*t*t)); float old=smoothstep(0.35,0.72,l_n3(vRest*13.0+0.3).r), bev=mix(0.30,1.0,smoothstep(-0.75,0.30,t))*mix(mix(0.22,0.55,old),1.0,smoothstep(0.30,0.85,b)); gAlb=mix(gAlb,mix(R_GOLD,vec3(0.80,0.42,0.12),old*0.5)*0.96*bev,c); gRou=mix(gRou,mix(0.17,0.42,old*(1.0-0.6*b)),c); gMet=mix(gMet,1.0,c); gCC*=1.0-c; gShe*=1.0-c; gH=mix(gH,0.0060*b,c); gEmi+=uGoldE*c*lit*mix(1.0,0.06,r_day()); }
void inlay(float c, float glow){ glow*=mix(1.0,0.22,gFar); c*=mix(1.0,0.45,gFar); gAlb=mix(gAlb,R_GOLD*0.92,c); gRou=mix(gRou,0.24,c); gMet=mix(gMet,1.0,c); gCC*=1.0-0.7*c; gShe*=1.0-c; gEmi+=uGoldE*c*glow; }
void riderMat(vec3 V){
  int m=int(vMat+0.5); float cur=(vMi.y-0.5)*2.0, fl=vMi.z*2.0; vec2 uv=vUvm; vec4 wF=max(fwidth(vFd),vec4(1e-6)); float wU=max(length(dFdx(uv)),length(dFdy(uv)))+1e-6; float wP=max(length(dFdx(vRest)),length(dFdy(vRest)))+1e-6;
  gFar=r_far(wP); float s0=vFd.x, s1=vFd.y, s2=vFd.z, e=vFd.w; float glow=r_seam(fl);
  vec4 nA=l_n3(vRest*2.3+0.17), nB=l_n3(vRest*9.0+0.53); vec3 an=abs(vRestN); an/=an.x+an.y+an.z+1e-4;
  gAlb=vec3(0.02); gEmi=vec3(0.0); gShe=vec3(0.0); gRou=0.6; gMet=0.0; gCC=0.0; gCCR=0.08; gSheR=0.5; gSpec=1.0; gH=0.0;
  /* below the part of the mantle that is alive (SEAM in mesh.ts) the baked cloth is left out */ if((m==3||m==10)&&s1>-0.1){ float th=s2*20.0; if(s1>0.036&&(th>5.16||th<mix(2.40,2.06,clamp(s1/0.36,0.0,1.0)))) discard; }
  if(m==1||m==2||m==6){ /* obsidian, dark ceramic, hands */
    float band=l_n3(vRest*vec3(1.1,3.4,1.1)+nA.rrr*0.35).r; float smudge=smoothstep(0.42,0.72,nB.r);
    if(m==2){ gAlb=mix(vec3(0.030,0.028,0.030),vec3(0.052,0.047,0.046),nA.g); gRou=0.36+0.12*smudge; gCC=0.55; gCCR=0.16+0.08*smudge; }
    else { gAlb=mix(vec3(0.0085,0.0075,0.0105),vec3(0.020,0.013,0.022),smoothstep(0.45,0.75,band)); gRou=0.12+0.10*smudge; gCC=1.0; gCCR=0.03+0.05*smudge; }
    float wear=smoothstep(0.16,0.46,cur+0.18*(nB.g-0.5)); gAlb=mix(gAlb,vec3(0.055,0.052,0.052),wear*0.5); gRou=mix(gRou,0.34,wear*0.6); gCC*=1.0-0.4*wear;
    /* kintsugi: one long break in each plate, poured full of gold, a finger's edge wide */
    float br=smoothstep(0.30,0.52,nA.b+0.25*nB.b-0.06); float hw=0.0011+0.0020*nB.r*nB.r; float ck=r_ln(s1,hw,wF.y)*br;
    float se=0.0;
    if(m==6){ float tip=e-0.0072-0.0035*(nB.g-0.4); float dip=r_edge(-tip,wF.w); ck*=0.8*(1.0-dip); se=r_ln(s0,0.00055,wF.x)*(1.0-dip)*smoothstep(0.0,0.02,uv.y-0.012); gAlb=mix(gAlb,R_GOLD*0.9,dip); gMet=mix(gMet,1.0,dip); gRou=mix(gRou,0.27+0.1*nB.r,dip); gCC*=1.0-dip; gEmi+=uGoldE*dip*(0.05+0.22*glow); }
    gH-=0.0005*ck; gAlb*=1.0-0.5*ck; /* the break in the plate is a scar, not a drawing: gold sits on the edges only */ if(m==6) seam(se,0.20+1.2*glow); else if(vRest.y<0.40||vRest.y>0.80) strip(e-0.0062,0.0046,wF.w,0.03+0.20*glow); else { /* thigh and knee: a bevel of the same stone */ float l=r_ln(e-0.0055,0.0042,wF.w); gH+=0.0022*l; gAlb=mix(gAlb,vec3(0.050,0.046,0.046),l*0.6); gRou=mix(max(gRou,0.34),0.30,l); gCC*=0.35; gCCR=max(gCCR,0.22); }
  }
  else if(m==3||m==10){ /* mantle, lining */
    if(m==3){ float fz=nB.r*0.6+l_n3(vRest*31.0).r*0.4; gAlb=vec3(0.0105,0.0102,0.0118)*(0.7+0.6*fz); gRou=0.92; gShe=vec3(0.078,0.080,0.096)*(0.6+0.8*fz); gSheR=0.42; vec2 q=vec2(uv.x,e)*520.0; gH=0.00022*r_twill(q,wU*520.0)+0.00010*fz; }
    else { gAlb=vec3(0.010,0.009,0.021); gRou=0.44; gShe=vec3(0.05,0.045,0.12); gSheR=0.3; vec2 c=floor(uv*26.0); vec3 h=l_hash32(c); vec2 q=(fract(uv*26.0)-0.25-0.5*h.xy)/26.0; float st=r_ln(length(q),0.0011*step(0.45,h.z),wU); inlay(st*0.85,0.12+0.3*glow); }
    if(m==3&&s1>-0.1){ vec3 B=r_border(vec2(uv.x,e),max(wF.w,1e-5)); gAlb=mix(gAlb,R_GOLD*mix(0.34,0.96,B.z),B.x); gMet=mix(gMet,1.0,B.x); gRou=mix(gRou,mix(0.46,0.19,B.z),B.x); gShe*=1.0-B.x; gH=mix(gH,B.y,B.x); gEmi+=uGoldE*B.x*(0.03+0.10*glow)*mix(1.0,0.10,r_day()); return; }
    vec2 hg=r_harag(vec2(uv.x,e),max(wU,wF.w),m==3?1.0:0.62); float cv=hg.x*step(0.0015,e); float stitch=0.82+0.18*cos((uv.x*0.7+e)*L_TAU/0.0011)*(1.0-smoothstep(0.0003,0.0008,wU));
    inlay(cv,0.035+0.10*glow); gAlb*=mix(1.0,stitch,cv); gRou=mix(gRou,0.40,cv); gH+=0.0011*hg.y*cv;
    if(m==3){ float in1=step(0.041,e); if(in1>0.5) strip(s0,0.0036,wF.x,0.02+0.35*glow); strip(e-0.0066,0.0058,wF.w,0.03+0.15*glow); }
  }
  else if(m==0){ /* knitted under-suit */
    float k=430.0; float h=r_weave(vRest.xy*k,wP*k)*an.z+r_weave(vRest.zy*k,wP*k)*an.x+r_weave(vRest.xz*k,wP*k)*an.y; gH=0.00020*h; gAlb=vec3(0.015,0.0145,0.018)*(0.85+0.5*h); gRou=0.86; gShe=vec3(0.040,0.039,0.049); gSheR=0.5;
    float rib=r_ln(abs(s0)-0.0045,0.0007,wF.x)+r_ln(s1,0.0010,wF.y); gH-=0.0004*min(rib,1.0); gAlb*=1.0-0.4*min(rib,1.0); gH-=0.0006*r_ln(s0,0.0016,wF.x);
  }
  else if(m==4){ /* trousers */
    vec2 q=vec2(uv.x,uv.y)*560.0; float t=r_twill(q,wU*560.0); float slub=l_n3(vec3(uv.x*7.0,uv.y*1.2,0.3)).r; gH=0.00018*t; gH*=0.35; /* satin leather, the second of his blacks: it has a sheen where the wool has none */ gAlb=mix(vec3(0.0150,0.0142,0.0165),vec3(0.0260,0.0240,0.0265),slub)*(0.92+0.16*t); gRou=0.48+0.08*nB.r; gShe=vec3(0.022,0.021,0.026); gSheR=0.5; gSpec=1.15;
    float st=r_ln(abs(s0)-0.0060,0.0005,wF.x)*step(0.3,fract(uv.y*170.0)); gAlb=mix(gAlb,vec3(0.055,0.048,0.038),st*0.7); gH+=0.0011*r_ln(s0,0.0040,wF.x);
  }
  else if(m==5||m==11){ /* linen wraps, sash */
    vec2 q=uv*vec2(620.0,620.0); float t=r_weave(q,wU*620.0); float sl=l_n3(vec3(uv.x*4.0,uv.y*38.0,0.2)).r, dirt=smoothstep(0.35,0.75,nA.r*0.7+nB.b*0.45); /* aged linen: a third of white, darker where hands and sand have been */ vec3 li=mix(vec3(0.315,0.270,0.205),vec3(0.185,0.150,0.105),dirt*0.85); gAlb=li*(0.80+0.28*t+0.22*sl); gAlb*=mix(0.62,1.0,smoothstep(-0.25,0.10,cur+0.1)); gRou=0.88; gShe=vec3(0.10,0.095,0.08); gSheR=0.6; gH=0.00026*t+0.0002*sl;
    float y=m==5?e:abs(uv.y); float g=m==5?max(r_ln(y-0.0042,0.00055,wF.w),0.7*r_ln(y-0.0062,0.0003,wF.w)):max(max(r_ln(y-0.0105,0.0008,wU),r_ln(y-0.0065,0.0004,wU)),r_ln(max(abs(fract(uv.x*55.0)-0.5)/55.0+y*0.9-0.0042,-1.0),0.0006,wU)*step(y,0.0052)); inlay(g*(m==5?0.9:1.0),0.03+0.10*glow);
  }
  else if(m==7){ /* the face: a black mirror, and one slit of gold in it, like light under a door */
    gAlb=vec3(0.0025); gRou=0.045; gCC=1.0; gCCR=0.02; gSpec=1.6; float x=uv.x/0.047, y=uv.y-0.004+0.0050*x*x, hw=0.00125*sqrt(max(0.0,1.0-x*x)), L=abs(x)<1.0?r_ln(y,max(hw,1e-5),wU):0.0;
    gEmi+=uGoldE*L*(1.5+1.6*glow+2.5*uRide.w); gEmi+=uGoldE*exp(-l_sq(y/0.0042)-x*x*1.6)*(0.020+0.05*glow+0.10*uRide.w); gCC*=1.0-L;
  }
  else if(m==8){ /* split-toe boots */
    float k=600.0; float h=r_weave(uv*k,wU*k); gAlb=mix(vec3(0.046,0.038,0.032),vec3(0.085,0.068,0.052),smoothstep(0.40,0.75,nA.g*0.6+nB.b*0.4))*(0.9+0.4*h); gRou=0.62; gShe=vec3(0.035,0.032,0.030); /* scuffed leather: on black glass a black shoe is no shoe */ gH=0.00015*h; float sole=smoothstep(0.0145,0.0135,e); gAlb=mix(gAlb,vec3(0.010),sole); gRou=mix(gRou,0.5,sole); strip(e-0.0165,0.0032,wF.w,0.02+0.15*glow);
  }
  else { gAlb=R_GOLD*0.94*mix(0.35,1.0,smoothstep(-0.35,0.15,cur)); gMet=1.0; gRou=0.20+0.14*nB.r; gEmi=uGoldE*(0.015+0.10*glow)*smoothstep(-0.2,0.3,cur)*mix(1.0,0.05,r_day()); }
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
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float fr=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),3.5); outgoingLight+=r_around(nV,was,1.5+4.5*gRou)*((0.05+0.95*fr)*(0.75*gCC+0.8*gMet*R_GOLD)+gShe*1.6*fr)*(0.35+0.65*vMi.x); outgoingLight+=gAlb*(1.0-gMet)*r_back(vec2(0.5,0.6),4.5)*0.85*uRim.w*vMi.x; vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.0,wr); if(gMet>0.5) outgoingLight+=r_glint(nV,was,14.0)*R_GOLD*(gAlb.r*gAlb.r)*1.7; outgoingLight+=wr*(gMet>0.5?R_GOLD*gAlb.r*0.8:vec3(0.20+0.55*gCC+3.0*gShe.g+1.1*gAlb.g))*(0.3+0.7*vMi.x); /* gold in the stone, a breath of it on the boots; the deck itself is opaque */ { vec3 bp=(uBlade*vec4(vWPos,1.0)).xyz, bn=mat3(uBlade)*(mat3(uInvView)*nV); float E=exp(-max(bp.y-0.02,0.0)/0.26)*(0.30+0.70*saturate(0.45-0.55*bn.y)); outgoingLight+=uGoldE*vec3(1.0,0.92,0.75)*E*(0.035+gAlb*(1.0-gMet)*1.5+gMet*0.35)*(0.42+0.30*uRide.x+0.40*uRide.y+0.10*uBeat.x+1.2*uRide.w)*0.16*mix(1.0,0.4,r_noon())*vMi.x; } outgoingLight=mix(outgoingLight,outgoingLight*0.45+rim.rgb*(gMet>0.5?R_GOLD*1.15:mix(vec3(0.92),vec3(1.06,1.02,0.95),saturate(gAlb.r*2.0))),rim.w); }`,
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
