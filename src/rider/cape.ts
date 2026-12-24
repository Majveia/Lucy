import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { smooth } from '../core/math';
import { loadBytes } from '../core/bytes';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/**
 * THE MANTLE. Black satin outside, the night sky inside, a trim of gold along both edges, a rose on the back.
 * At rest it falls to the calf in deep folds. With speed it grows to twice his height, and its hem comes undone: the embroidery unravels into threads of light,
 * and the same threads, at the same places across the cloth, run on in the air as the trail (trail.ts).
 */
/** width as it was cut, in metres, shoulders to hem: far more than is ever needed, the rest stands in folds */
export const cutWidth = (v: number) => 0.74 + 1.52 * smooth(0, 0.34, v);
/** The hem and the trail are one drawing: cape.ts and trail.ts call the same r_hem, one on the cloth, the other on the air behind it. */
export const CUT_GLSL = /* glsl */ `
/* x length m, y how far up from the hem it is unravelled m, z 0 at rest .. 1 flying, w energy */
uniform vec4 uCut;
float r_cut(float v){ return 0.74+1.52*smoothstep(0.0,0.34,v); }
/* how the hem comes undone: seven tongues of silk, each splits into three strands, each strand ends as one thread.
   u across 0..1, t 0 where it begins .. 1 at the hem .. and on into the air, w footprint in u. returns coverage, place across the strand (0 middle, 1 edge), two dice of the strand */
vec4 r_hem(float u, float t, float w){
  float x=clamp(u,0.0,0.99999)*7.0, id=floor(x); vec3 r=l_hash33(vec3(id,3.0,11.0)); float t0=0.34*r.x, k=saturate((t-t0)/(1.0+0.24*r.y-t0));
  float hw=mix(0.5,0.15,pow(k,1.25)), c=(r.z-0.5)*0.46*k*k+0.045*k*sin(t*6.0+r.x*40.0), y=((fract(x)-0.5-c)/hw*0.5+0.5)*3.0, sid=clamp(floor(y),0.0,2.0); vec3 s=l_hash33(vec3(id,sid,29.0));
  float s0=0.40+0.36*s.x, ks=saturate((t-s0)/(0.98+0.26*s.y-s0)), sh=mix(0.5,0.10,pow(ks,1.1))+0.11*smoothstep(1.0,1.35,t), P=2.0*hw/21.0, d=abs(y-sid-0.5-(s.z-0.5)*0.55*ks*ks)*P, H=sh*P+0.6*w*(1.0-smoothstep(0.0,0.10,ks)); float h=max(H,w*0.5);
  float cov=(1.0-smoothstep(h-w*0.5,h+w*0.5+1e-7,d))*min(1.0,H/h); cov=mix(cov,4.0*sh*hw,smoothstep(0.7,1.5,w/P)); return vec4(cov,d/max(H,1e-6),s.xy); }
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
attribute vec2 aUV; attribute vec4 aCord;
void r_cape(int off, out vec3 P, out vec3 U, out vec3 V){ int bx,by; vec4 wx,dx,wy,dy; r_bs(aUV.x*float(uClN.x-1),uClN.x,bx,wx,dx); r_bs(aUV.y*float(uClN.y-1),uClN.y,by,wy,dy); P=vec3(0.0); U=P; V=P;
  for(int j=0;j<4;j++){ vec3 a=vec3(0.0), b=vec3(0.0); for(int i=0;i<4;i++){ vec3 q=texelFetch(tCl,ivec2(bx+i,by+j+off),0).xyz; a+=q*wx[i]; b+=q*dx[i]; } P+=a*wy[j]; U+=b*wy[j]; V+=a*dy[j]; } }
/* four or five deep folds that fall from the shoulders, a finer ripple between them. Their depth is what the cloth is held narrower than it was cut. F: height -1..1, amplitude */
void r_capeAt(int off, out vec3 P, out vec3 N, out vec2 F){ vec3 U,V; r_cape(off,P,U,V); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1), dV=V*float(uClN.y-1); float u=aUV.x, v=aUV.y, wr=r_cut(v); float lu=max(length(dU),0.05), lv=max(length(dV),0.05), slack=clamp(1.0-lu/wr,0.0,0.7);
  float A=min(0.012+lu*sqrt(slack)*0.088,0.085)*smoothstep(0.0,0.26,v)*(1.0-0.45*uCut.z*smoothstep(0.55,1.0,v)); float q=v*2.1+u*2.6+1.0, ph=L_TAU*(4.3*u+0.34*sin(5.3*u+0.7)+0.14*sin(11.9*u+2.1))+1.3*sin(q), am=0.66+0.34*sin(7.7*u+1.3+1.2*v), h0=sin(ph)+0.26*sin(2.0*ph+0.7)+0.10*sin(5.0*ph+2.0), d=cos(ph)+0.52*cos(2.0*ph+0.7)+0.50*cos(5.0*ph+2.0), h=am*h0;
  float hu=A*(am*d*(L_TAU*(4.3+1.802*cos(5.3*u+0.7)+1.666*cos(11.9*u+2.1))+3.38*cos(q))+2.618*cos(7.7*u+1.3+1.2*v)*h0), hv=A*am*d*2.73*cos(q);
  vec3 M=N-dU*(hu/(lu*lu))-dV*(hv/(lv*lv)); P+=N*A*h; N=M/max(length(M),1e-9); F=vec2(h*0.78,A);
  /* a cord is sewn into the edge; never thinner than a pixel */
  if(aCord.w>0.5){ vec3 o=U*(aCord.z>1.5?aCord.z-3.0:0.0)+V*(aCord.z<1.5?aCord.z:0.0); o-=N*dot(o,N); o/=max(length(o),1e-9); vec3 r=N*aCord.x+o*aCord.y; float px=2.0*uCamNF.z*distance((modelMatrix*vec4(P,1.0)).xyz,uCam)/uRes.y, R=max(0.0050,px*0.50); P+=r*R; N=r; F.y=0.0050/R; } }
`;
/** The sky inside: a cloud of lit gas and dust, marched once by tools/rider/cosmos.cpp into an octahedral map (light in sqrt / 2, alpha: what is left of the stars behind it). Loaded once. */
export async function loadCosmos(url: string): Promise<THREE.Texture> {
  const bmp = await createImageBitmap(new Blob([await loadBytes(url)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); const t = new THREE.Texture(bmp as any); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.name = 'riderCosmos'; t.needsUpdate = true; return t;
}
/** It is seen along the view ray, so it never sticks to the cloth. The map is the far sky, structure finer than its texels comes from noise, a second look at its dust hangs nearer, three shells of stars drift each by their own amount when the camera moves. */
const COSMOS = /* glsl */ `
uniform sampler2D tCosmos;
vec4 r_sky(vec3 d, float px){ /* turned so that the richest part lies where he usually rides */ d=vec3(-0.7071*d.x+0.7071*d.z,d.y,-0.7071*d.x-0.7071*d.z); d/=abs(d.x)+abs(d.y)+abs(d.z); vec2 o=d.z>=0.0?d.xy:(1.0-abs(d.yx))*vec2(d.x>=0.0?1.0:-1.0,d.y>=0.0?1.0:-1.0); float R=float(textureSize(tCosmos,0).x); return textureLod(tCosmos,(o*0.5+0.5)*(1.0-24.0/R)+12.0/R,clamp(log2(max(px*R*0.29,1e-4)),0.0,3.0)); }
vec3 r_cosmos(vec3 rd, vec3 off, float px){
  vec3 w=l_curl(rd*1.9+off*0.012); vec4 a=r_sky(rd+off*0.004+w*0.0045,px); vec3 c=a.rgb*a.rgb*2.0; float dim=r_sky((rd+off*0.030).yzx,px*2.0).a; float f=l_fbm3(rd*3.4+off*0.020+w*0.05); c*=(0.62+0.76*smoothstep(0.34,0.66,f))*mix(0.40,1.0,dim); float T=a.a*a.a*mix(0.5,1.0,dim);
  for(int i=0;i<3;i++){ float R=float(i)*15.0+17.0; vec3 s=rd*R+off*(0.60-0.24*float(i))+float(i)*7.31; vec3 k=floor(s), h=l_hash33(k+float(i)*31.0); vec3 e3=s-(k+0.25+0.5*h); float r=length(e3-rd*dot(e3,rd)); /* its depth in the shell does not matter, it is a star */ float z=max(0.026,px*R*0.58); float e=exp(-r*r/(z*z)); float m=pow(h.x*0.999,11.0)*4.6+0.014+0.075*h.y*h.y*h.y; float tw=0.8+0.2*sin(uTime*(1.0+3.0*h.y)+h.z*40.0); vec3 t=mix(vec3(0.62,0.76,1.0),vec3(1.0,0.80,0.54),smoothstep(0.35,0.95,h.y)); c+=t*(e+0.06*step(0.965,h.x)*exp(-r/(z*2.2)))*m*tw*step(0.42,h.z)*min(1.0,0.0014/(z*z))*4.6*(0.12+0.88*T); }
  return c; }
`;
const FRAG = /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}\n${CUT_GLSL}\n${COSMOS}
varying vec2 vCuv; varying float vCord; varying vec3 vPrevW; varying vec2 vFold; uniform vec3 uAnchor; uniform float uClear; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO;
void capeMat(bool outside, float nv){
  float u=vCuv.x, v=vCuv.y, L=uCut.x, W=r_cut(v); vec2 m=vec2((u-0.5)*W,v*L); float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6, wu=max(fwidth(u),1e-6); float es=(0.5-abs(u-0.5))*W, eb=(1.0-v)*L, F=uCut.y; float glow=r_seam(0.35+m.y*0.5), far=r_far(w);
  vec4 n=l_n3(vec3(m*2.3,0.37)), n2=l_n3(vec3(m*17.0,0.71)); float fo=outside?vFold.x:-vFold.x; /* 1 on the crest of a fold as seen from this side, -1 in its valley */
  gAO=mix(0.26,1.0,smoothstep(-0.95,0.55,fo)); gMet=0.0; gSpec=1.0; gWin=0.0; gEmi=vec3(0.0);
  if(outside){ /* black satin: it is the sky in its folds that shows its shape */
    gAlb=mix(vec3(0.0085,0.0080,0.0108),vec3(0.0150,0.0135,0.0175),n.r)*(0.85+0.3*n2.r); gRou=0.36+0.10*n2.g; gSpec=1.15; gShe=vec3(0.013,0.013,0.019); gH=0.00016*r_twill(m*520.0,w*520.0)+0.00012*n2.r;
    vec2 q=(m-vec2(0.0,0.60))/1.5; float r=length(q), wq=w/1.5, a=atan(q.x,q.y), k=L_TAU/12.0, b=abs(mod(a+k*0.5,k)-k*0.5); vec2 c=vec2(sin(b),cos(b))*r; float t=max(max(r_ln(r-0.060,0.0030,wq),r_ln(r-0.150,0.0030,wq)),r_ln(r-0.212,0.0046,wq)); t=max(t,r_ln(length(c-vec2(0.0,0.105))-0.0270,0.0028,wq)); t=max(t,r_ln(length(c-vec2(0.0,0.181))-0.0180,0.0026,wq)); t=max(t,r_ln(r-0.020,0.0040,wq)); t=max(t,0.8*r_ln(r-0.1665,0.0012,wq)); float in1=step(0.075,es); t*=in1*(1.0-0.55*far); float st=0.80+0.20*cos((q.x*0.8+q.y)*L_TAU/0.0016)*(1.0-smoothstep(0.0004,0.0011,wq)); gRou=mix(gRou,0.40,t); gAlb=mix(gAlb,R_GOLD*0.52*st,t); gMet=mix(gMet,0.95,t); gShe*=1.0-0.8*t; gH+=0.0011*t; gEmi+=uGoldE*t*1.2*uRide.w; }
  else { gAlb=vec3(0.0100,0.0095,0.0280)*(0.75+0.5*n.r); gRou=0.38; gShe=vec3(0.060,0.055,0.150); gH=0.00014*r_weave(m*700.0,w*700.0); gWin=smoothstep(0.044,0.050,es)*smoothstep(0.06,0.50,nv)*mix(0.30,1.0,smoothstep(-0.95,0.35,fo))*mix(0.45,1.0,smoothstep(0.02,0.30,v)); }
  /* the trim: three fingers of interlaced metal along both edges, at rest around the hem as well. It has no light of its own: it shines where it looks into the light and is brown where it does not */
  float ebr=eb+4.0*smoothstep(0.0,0.10,F), e=min(es,ebr), s=ebr<es?m.x:m.y; vec2 hg=r_harag(vec2(s,e-0.003),w,1.06); float solid=smoothstep(0.047,0.043,e)*smoothstep(0.0015,0.004,e); hg=mix(hg,vec2(solid*0.80,0.5*solid),max(far,F>0.02?smoothstep(1.0,0.75,eb/F):0.0)); float st2=0.84+0.16*cos((s*0.7+e)*L_TAU/0.0013)*(1.0-smoothstep(0.0003,0.0009,w)); gAlb=mix(gAlb,R_GOLD*0.90*st2,hg.x); gMet=mix(gMet,1.0,hg.x); gRou=mix(gRou,0.30+0.12*n2.b,hg.x); gShe*=1.0-hg.x; gSpec=mix(gSpec,1.0,hg.x); gWin*=1.0-hg.x; gH+=0.0013*hg.y*hg.x; gEmi+=uGoldE*hg.x*0.9*uRide.w;
  if(vCord>0.5){ gAlb=R_GOLD*0.95; gMet=1.0; gRou=0.26; gEmi=uGoldE*0.9*uRide.w; gShe=vec3(0.0); gWin=0.0; gSpec=1.0; gAO=1.0; gH=0.0005*sin((m.x+m.y)*L_TAU/0.007)*(1.0-smoothstep(0.0014,0.0035,w)); if(vCord>1.5&&F>0.04) discard; }
  /* the hem comes undone: silk, then gold, then light */
  if(F>0.02&&eb<F*1.02){ float t=saturate(1.0-eb/F); vec4 hm=r_hem(u,t,wu); if(hm.x<l_blue(gl_FragCoord.xy,uFrame).y*0.98+0.01) discard;
    float g=smoothstep(0.34+0.30*hm.z,0.92+0.10*hm.z,t), no=r_noon(); gAlb=mix(gAlb,vec3(0.72,0.40,0.12),g); gMet=mix(gMet,0.9,g); gRou=mix(gRou,0.50,g); gWin*=1.0-smoothstep(0.0,0.7,g); gShe*=1.0-g; gSpec=mix(gSpec,1.0,g); gAO=mix(gAO,1.0,g); gEmi=mix(gEmi,uGoldE*vec3(1.0,0.80,0.55)*mix(1.35,0.34,no)*(0.25+0.95*t*t)*(0.70+0.6*hm.w+0.35*glow+1.2*uRide.w),g*g); }
}`;

export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, level: number) {
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.35, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderMantle', uniforms, vertexPars: `${VERT}\nvarying vec2 vCuv; varying float vCord; varying vec3 vPrevW; varying vec2 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec2 cF; r_capeAt(0,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: 'transformed=cP; vCuv=aUV; vCord=aCord.w>0.5?(aCord.z<1.5?2.0:1.0):0.0; { vec3 pP,pN; vec2 pF; r_capeAt(textureSize(tCl,0).y/2,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: FRAG,
    albedo: /* glsl */ `vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)), px=length(fwidth(cV)); capeMat(gl_FrontFacing,nv); if(gWin>0.003) gEmi+=r_cosmos(-cV,uCam-uAnchor,px)*uCosmos*gWin*(1.0+1.4*uRide.w+0.25*uBeat.x); } gAlb*=1.0-0.8*gWin; gShe*=1.0-0.6*gWin; gSpec*=1.0-0.6*gWin; diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.35);',
    output: /* glsl */ `{ /* it never hides the way: in the rare moment when it swings across, the cloth is gauze there */ vec2 e=(gl_FragCoord.xy/uRes-uAhead2)*vec2(uRes.x/uRes.y,1.0); if(uClear*0.58*(1.0-smoothstep(0.040,0.115,length(e)))*smoothstep(0.28,0.42,vCuv.y)>l_blue(gl_FragCoord.xy+vec2(17.0,5.0),uFrame).z) discard; } { float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.5); outgoingLight+=r_around(nV,was,2.2)*mix(vec3(0.020+0.20*g),R_GOLD*0.75,gMet)*gAO*(1.0-gWin); vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.35,wr); vec3 gl=r_glint(nV,was,mix(26.0,30.0,gMet)); outgoingLight+=(wr*0.055*(1.0-gMet)+gl*mix(vec3(0.050,0.049,0.054),R_GOLD*1.15,gMet))*gAO*(1.0-0.7*gWin); /* no line around the gaps of the torn hem */ outgoingLight+=rim.rgb*rim.w*mix(vec3(0.42,0.41,0.44),R_GOLD*0.85,gMet)*(1.0-0.85*gWin)*smoothstep(-0.12,-0.30,uCut.y>0.02?1.0-(1.0-vCuv.y)*uCut.x/uCut.y:-1.0); }`,
  });
  finish(mat, { key: 'mantle',
    lights: /* glsl */ `material.specularColorBlended*=mix(gSpec,1.0,gMet); material.specularF90=mix(0.42*min(gSpec,1.0),1.0,gMet); /* satin glows at its edges, it is no window pane */
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=0.42;
      #endif`,
    // the stars inside are at infinity: they follow the camera's rotation, not the cloth
    vel: /* glsl */ `{ vec2 vb=r_vel(vWPos,vPrevW); vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(uCam+(vWPos-uCam)*4000.0,1.0); vec2 vs=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); gNrmVel.zw=mix(vb,vs,step(0.5,gWin)); }` });
  const depth = depthTwin(U, uniforms, VERT, '{ vec3 cP,cN; vec2 cF; r_capeAt(0,cP,cN,cF); transformed=cP; }', 'mantle', THREE.DoubleSide); return { mat, depth };
}
/** uv grid plus a gold cord sewn around the open edges */
export function capeGeometry(U: number, V: number) {
  const uv: number[] = [], cord: number[] = [], ix: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { uv.push(i / U, j / V); cord.push(0, 0, 0, 0); } const at = (i: number, j: number) => j * (U + 1) + i; for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
  const K = 5, path = (pts: [number, number][], dir: number, flip: boolean) => { const s = uv.length / 2; pts.forEach(([x, y]) => { for (let k = 0; k <= K; k++) { const t = (k / K) * Math.PI * 2; uv.push(x, y); cord.push(Math.cos(t), Math.sin(t), dir, 1); } }); for (let p = 0; p < pts.length - 1; p++) for (let k = 0; k < K; k++) { const a = s + p * (K + 1) + k, b = a + 1, c = a + K + 1, d = c + 1; if (flip) ix.push(a, c, b, b, c, d); else ix.push(a, b, c, b, d, c); } };
  // dir: 1 = along +v (hem), 2 = along -u, 4 = along +u
  const L = (n: number, f: (t: number) => [number, number]) => Array.from({ length: n + 1 }, (_, k) => f(k / n)); path(L(V, t => [0, t]), 2, false); path(L(U, t => [t, 1]), 1, false); path(L(V, t => [1, t]), 4, true);
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = uv.length / 2; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCord', new THREE.Float32BufferAttribute(cord, 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 7); return g;
}
