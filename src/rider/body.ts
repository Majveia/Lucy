import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { SOFT_GLSL } from './back';
import { RIDER_GLSL, BUMP_GLSL, FACE_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

const SKIN_PARS = /* glsl */ `
uniform highp sampler2D tBones; attribute vec4 aBi; attribute vec4 aBw;
void r_skin(int row, out vec4 a, out vec4 b, out vec4 c){ a=vec4(0.0); b=a; c=a; ivec4 id=ivec4(aBi+0.5); for(int k=0;k<4;k++){ float w=aBw[k]; if(w<0.002) continue; int x=id[k]*3; a+=w*texelFetch(tBones,ivec2(x,row),0); b+=w*texelFetch(tBones,ivec2(x+1,row),0); c+=w*texelFetch(tBones,ivec2(x+2,row),0); } }
`;
const FRAG = /* glsl */ `
${RIDER_GLSL}
${SOFT_GLSL}
${BUMP_GLSL}
${FACE_GLSL}
uniform mat3 uHeadInv; uniform mat4 uBlade;
varying vec3 vRest; varying vec3 vRestN; varying vec4 vFd; varying vec3 vMi; varying vec2 vUvm; flat varying float vMat; varying vec3 vPrevW;
vec3 gAlb, gEmi, gShe; float gShade=1.0, gSoft=0.025; float gRou, gMet, gCC, gCCR, gSheR, gSpec, gH, gFar;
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
    if(m==6){ float tip=e-0.0072-0.0035*(nB.g-0.4); float dip=0.0; ck*=0.8*(1.0-dip); se=r_ln(s0,0.00055,wF.x)*(1.0-dip)*smoothstep(0.0,0.02,uv.y-0.012); gAlb=mix(gAlb,R_GOLD*0.9,dip); gMet=mix(gMet,1.0,dip); gRou=mix(gRou,0.27+0.1*nB.r,dip); gCC*=1.0-dip; gEmi+=uGoldE*dip*(0.05+0.22*glow); }
    gH-=0.0005*ck; gAlb*=1.0-0.5*ck; /* the break in the plate is a scar, not a drawing: gold sits on the edges only */ if(m==6) seam(se,0.20+1.2*glow); else if(vRest.x>0.385) strip(e-0.0062,0.0046,wF.w,0.03+0.20*glow); else { /* thigh and knee: a bevel of the same stone */ float l=r_ln(e-0.0055,0.0042,wF.w); gH+=0.0022*l; gAlb=mix(gAlb,vec3(0.050,0.046,0.046),l*0.6); gRou=mix(max(gRou,0.34),0.30,l); gCC*=0.35; gCCR=max(gCCR,0.22); } if(vRest.y>0.70&&vRest.y<1.10&&m!=6){ /* on the hip it is only the same leather, laid double */ gAlb=mix(vec3(0.0078,0.0072,0.0078),vec3(0.0120,0.0110,0.0115),nA.g); gRou=0.66; gCC=0.0; gSpec=0.7; gShe=vec3(0.020,0.019,0.021); gH*=0.3; } if(m==1&&vRest.y>1.10&&abs(vRest.x)<0.17){ /* the cuirass has a dull face: only shoulder, shin and blade are black glass */ { /* and over it he is bound in black cloth, band over band, aslant from the right hip to the left shoulder */ float v=(vRest.y-0.30*vRest.x+0.006*sin(vRest.x*19.0+vRest.z*11.0))/0.0270, t=fract(v), id=floor(v), ok=1.0-smoothstep(0.006,0.013,wP), r=l_hash12(vec2(id,4.0)); gRou=0.74; gCC=0.0; gSpec=0.45; gShe=vec3(0.010,0.0092,0.0094); gAlb=vec3(0.0078,0.0070,0.0072)*(0.75+0.5*r)*mix(1.0,mix(0.22,1.0,smoothstep(0.0,0.30,t)),ok)*(0.85+0.3*nA.g); gSoft=0.050*mix(1.0,smoothstep(0.10,0.55,t)*(1.0-smoothstep(0.80,1.0,t)),ok); gH=ok*(0.0042*smoothstep(0.0,0.45,t)*(1.0-smoothstep(0.86,1.0,t))+0.0010*nB.r); return; } } else if(m==2&&vRest.y>0.42&&vRest.y<0.64){ /* the knee is padded cloth, no disc */ gRou=0.74; gCC=0.0; gSpec=0.4; gShe=vec3(0.007,0.0063,0.0064); gAlb=vec3(0.0078,0.0071,0.0073)*(0.8+0.4*nA.g); gH=0.0; } else if(m==1&&vRest.y>1.10){ gRou=max(gRou,0.24); gCC*=0.55; gCCR=max(gCCR,0.14); }
  }
  else if(m==3||m==10){ /* mantle, lining */
    if(m==3){ float fz=nB.r*0.6+l_n3(vRest*31.0).r*0.4; gAlb=vec3(0.0060,0.0054,0.0053)*(0.7+0.6*fz); gRou=0.74; gShe=vec3(0.0070,0.0062,0.0060)*(0.6+0.8*fz); gSheR=0.42; vec2 q=vec2(uv.x,e)*520.0; gH=0.00022*r_twill(q,wU*520.0)+0.00010*fz; }
    else { gAlb=vec3(0.010,0.009,0.021); gRou=0.44; gShe=vec3(0.05,0.045,0.12); gSheR=0.3; vec2 c=floor(uv*26.0); vec3 h=l_hash32(c); vec2 q=(fract(uv*26.0)-0.25-0.5*h.xy)/26.0; float st=r_ln(length(q),0.0011*step(0.45,h.z),wU); inlay(st*0.0,0.0); }
    if(m==3&&s1>-0.1){ vec3 B=r_band(vec2(uv.x,e),max(wF.w,1e-5)); gAlb=mix(gAlb,R_GOLD*mix(0.34,0.96,B.z),B.x); gMet=mix(gMet,1.0,B.x); gRou=mix(gRou,mix(0.46,0.19,B.z),B.x); gShe*=1.0-B.x; gH=mix(gH,B.y,B.x); gEmi+=uGoldE*B.x*(0.03+0.10*glow)*mix(1.0,0.10,r_day()); return; }
    /* the stroke begins here: the edge of the hood carries the same band as the mantle */ if(m==3){ vec3 B=r_band(vec2(uv.x,e),max(wF.w,1e-5)); gAlb=mix(gAlb,R_GOLD*mix(0.34,0.96,B.z),B.x); gMet=B.x; gRou=mix(gRou,mix(0.46,0.19,B.z),B.x); gShe*=1.0-B.x; gH=mix(gH,B.y,B.x); gEmi+=uGoldE*B.x*(0.03+0.10*glow)*mix(1.0,0.10,r_day()); }
  }
  else if(m==0){ /* knitted under-suit */
    float k=430.0; float h=r_weave(vRest.xy*k,wP*k)*an.z+r_weave(vRest.zy*k,wP*k)*an.x+r_weave(vRest.xz*k,wP*k)*an.y; gH=0.00020*h+0.0045*l_n3(vec3(vRest.x*2.2,vRest.y*0.9+vRest.x*1.2,vRest.z*2.2)).r; gAlb=vec3(0.0080,0.0073,0.0078)*(0.85+0.5*h); gRou=0.90; gShe=vec3(0.011,0.010,0.0105); gSheR=0.5; gSpec=0.5;
    float rib=r_ln(abs(s0)-0.0045,0.0007,wF.x)+r_ln(s1,0.0010,wF.y); gH-=0.0004*min(rib,1.0); gAlb*=1.0-0.4*min(rib,1.0); gH-=0.0006*r_ln(s0,0.0016,wF.x);
  }
  else if(m==4){ /* trousers */
    vec2 q=vec2(uv.x,uv.y)*560.0; float t=r_twill(q,wU*560.0); float slub=l_n3(vec3(uv.x*7.0,uv.y*1.2,0.3)).r; /* wide cloth drawn together at the ankle: long creases that run round and down the leg, from hip and knee */ float c1=l_n3(vec3(vRest.x*1.5+vRest.y*0.80,vRest.y*0.46,vRest.z*1.5-vRest.y*0.62)).r; { float a=atan(vRest.z+0.01,abs(vRest.x)-0.10), y=vRest.y, f=0.5+0.5*sin(a*5.0+y*13.0+1.1*sin(y*9.0+a*2.0)); f*=smoothstep(0.97,0.80,y)*smoothstep(0.29,0.37,y); gH=0.00006*t+0.009*c1+0.016*f; gAlb*=mix(0.45,1.25,f); gSoft=0.020+0.100*f*f; } /* satin leather, the second of his blacks: it has a sheen where the wool has none */ gAlb=mix(vec3(0.0060,0.0055,0.0057),vec3(0.0098,0.0089,0.0090),slub)*(0.92+0.16*t); gRou=0.66+0.08*nB.r; gShe=vec3(0.0070,0.0063,0.0064); gSheR=0.5; gSpec=0.40;
    float st=r_ln(abs(s0)-0.0060,0.0005,wF.x)*step(0.3,fract(uv.y*170.0)); gH-=0.0004*st;
  }
  else if(m==11){ /* the sash: black silk, wound tight */
    float sl=l_n3(vec3(uv.x*3.0,uv.y*46.0,0.2)).r; gAlb=vec3(0.0100,0.0090,0.0098)*(0.7+0.6*sl)*mix(0.45,1.0,smoothstep(-0.25,0.10,cur+0.1)); gRou=0.40; gShe=vec3(0.018,0.016,0.018); gSheR=0.45; gSpec=1.2; gH=0.0030*sl; gSoft=0.16*smoothstep(0.25,0.75,sl);
  }
  else if(m==5){ float t=r_weave(uv*620.0,wU*620.0), sl=l_n3(vec3(uv.x*4.0,uv.y*38.0,0.2)).r, in1=smoothstep(-0.28,0.12,cur+0.10*(sl-0.5));
    if(vRest.x>0.385){ /* ONE forearm is gold, the one that leads: a band of beaten metal wound round it, bright on its backs, black in its grooves */ float old=smoothstep(0.35,0.75,nB.r*0.6+nA.g*0.5), edge=smoothstep(0.0,0.0050,e); gAlb=mix(vec3(0.060,0.026,0.008),mix(R_GOLD,vec3(0.80,0.43,0.13),old*0.6)*0.95,in1*edge); gMet=1.0; gRou=mix(0.50,mix(0.17,0.34,old),in1*edge); gH=0.0009*edge+0.00035*nB.g; gEmi+=uGoldE*in1*edge*(0.03+0.10*glow)*mix(1.0,0.08,r_day()); }
    else { /* everywhere else dark cloth, the colour of smoke */ gAlb=mix(vec3(0.024,0.020,0.018),vec3(0.012,0.0105,0.0100),smoothstep(0.35,0.75,nA.r*0.7+nB.b*0.45))*(0.80+0.28*t+0.22*sl)*mix(0.45,1.0,in1); gRou=0.86; gShe=vec3(0.014,0.013,0.012); gSheR=0.6; gH=0.00026*t+0.0003*sl; }
  }
  else if(m==7){ /* the face: dark bronze, asleep. Two thirds of it lie in the shadow of the hood, mouth and jaw in the light the gold at his throat throws up */
    gH=r_face(vRest.xy); float pat=smoothstep(0.40,0.72,nB.r*0.6+nA.b*0.45), up=smoothstep(1.718,1.772,vRest.y+0.16*abs(vRest.x)-0.35*max(r_face(vRest.xy)-0.008,0.0)); gShade=mix(1.0,0.035,up)*mix(1.0,0.25,smoothstep(0.038,0.070,abs(vRest.x))); gAlb=mix(vec3(0.300,0.150,0.062),vec3(0.120,0.085,0.055),pat*0.7); gMet=0.92; gRou=mix(0.34,0.50,pat); gSpec=1.0;
    gEmi+=uGoldE*vec3(1.0,0.80,0.52)*(1.0-up)*(0.030+0.030*smoothstep(1.735,1.690,vRest.y)+0.05*glow*0.4)*smoothstep(0.070,0.030,abs(vRest.x));
  }
  else if(m==8){ /* split-toe boots */
    float k=600.0; float h=r_weave(uv*k,wU*k); gAlb=mix(vec3(0.046,0.038,0.032),vec3(0.085,0.068,0.052),smoothstep(0.40,0.75,nA.g*0.6+nB.b*0.4))*(0.9+0.4*h); gRou=0.62; gShe=vec3(0.035,0.032,0.030); /* scuffed leather: on black glass a black shoe is no shoe */ gH=0.00015*h; float sole=smoothstep(0.0145,0.0135,e); gAlb=mix(gAlb,vec3(0.010),sole); gRou=mix(gRou,0.5,sole); 
  }
  else { gAlb=R_GOLD*0.94*mix(0.12,1.0,smoothstep(-0.35,0.15,cur)); gMet=1.0; gRou=0.20+0.14*nB.r; gEmi=uGoldE*(0.015+0.10*glow)*smoothstep(-0.2,0.3,cur)*mix(1.0,0.05,r_day()); }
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
    output: /* glsl */ `{ float zz; outgoingLight*=gShade; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float fr=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),3.5); outgoingLight+=r_around(nV,was,1.5+4.5*gRou)*((0.05+0.95*fr)*(0.75*gCC+0.8*gMet*R_GOLD)+gShe*1.6*fr)*(0.35+0.65*vMi.x); outgoingLight+=gAlb*(1.0-gMet)*r_back(vec2(0.5,0.6),4.5)*0.85*uRim.w*vMi.x; { vec3 kc; float q=r_soft(nV,was,kc); outgoingLight+=kc*gSoft*q*q*q*(0.25+0.75*vMi.x)*(1.0-gMet); } vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.0,wr); if(gMet>0.5) outgoingLight+=r_glint(nV,was,14.0)*R_GOLD*(gAlb.r*gAlb.r)*1.7; outgoingLight+=wr*(gMet>0.5?R_GOLD*gAlb.r*0.8:vec3(0.20+0.55*gCC+3.0*gShe.g+1.1*gAlb.g))*(0.3+0.7*vMi.x); /* gold in the stone, a breath of it on the boots; the deck itself is opaque */ { vec3 bp=(uBlade*vec4(vWPos,1.0)).xyz, bn=mat3(uBlade)*(mat3(uInvView)*nV); float E=exp(-max(bp.y-0.02,0.0)/0.26)*(0.30+0.70*saturate(0.45-0.55*bn.y)); outgoingLight+=uGoldE*vec3(1.0,0.92,0.75)*E*(0.035+gAlb*(1.0-gMet)*1.5+gMet*0.35)*(0.42+0.30*uRide.x+0.40*uRide.y+0.10*uBeat.x+1.2*uRide.w)*0.16*mix(1.0,0.4,r_noon())*vMi.x; } outgoingLight=mix(outgoingLight,outgoingLight*0.45+rim.rgb*(gMet>0.5?R_GOLD*1.15:mix(vec3(0.92),vec3(1.06,1.02,0.95),saturate(gAlb.r*2.0))),rim.w); }`,
    indirect: /* glsl */ `{ float ao=vMi.x*gShade; float nv=saturate(dot(normal,normalize(vViewPosition))); float so=saturate(pow(nv+ao,exp2(-16.0*gRou-1.0))-1.0+ao); irradiance*=ao; radiance*=so;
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
