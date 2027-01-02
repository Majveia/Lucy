import * as THREE from 'three';
import type { Ctx, Realm } from '../../core/types';
import type { Course } from './course';
import { clamp, smooth } from '../../core/math';
import { fxMaterial } from '../../core/scene-kit';
import { BESIDE, depthUniform, frameUniform, T_GLSL } from './glsl';
import { kindOf, LAMP, MATTER, PLACE, type Kind } from './matter';
import { Meadow } from './meadow';
import { HIM, himUniforms } from './him';

/**
 * The ground itself is the path. A path is laid on the ground of its world and cut into short boxes; every pixel of the finished
 * picture that lies in such a box asks the depth buffer which piece of ground it is, how far it stands from the line and how
 * alight the line is there, and answers with the matter of its world (matter.ts). So there is one mechanism for stone, sand,
 * water, grass and ice, nothing floats, and every bump of the ground carries its own light.
 * The light runs ahead of the rider. Where he rides, the line bends to his board, and that line stays: `ink` keeps for every
 * sample how far to the side he was, when, and how hard he pressed. It belongs to the journey (sparks.ts keeps it per world).
 * Where a path leaves the ground it rises as a wave of light with a veil under it, and lands again.
 */
const COLS = 512, HEADS = 3;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3();

/** one path, measured and laid on its ground */
export class Line {
  readonly len: number; readonly M: number; readonly ds: number;
  /** x, height of the ground, z */ readonly P: Float32Array; /** height above it */ readonly A: Float32Array; /** side x z, slope x z */ readonly S: Float32Array;
  readonly first: number; readonly span: number;
  /** where he is on it, how far away, which way he goes; how much of it is awake and how far its front has run */
  s = 0; d = 1e9; dir = 1; want = 1; on = 0; F = 0; off = 0; last = -1; run = 0;
  constructor(readonly path: Course, readonly index: number, readonly base: number, readonly from: number, realm: Realm, k: Kind) {
    const c = new THREE.CatmullRomCurve3(path.points, !!path.closed); c.arcLengthDivisions = Math.min(4000, path.points.length * 24); this.len = c.getLength(); const M = (this.M = clamp(Math.ceil(this.len / k.step), 8, 1800)); this.ds = this.len / M;
    const P = (this.P = new Float32Array((M + 1) * 3)), A = (this.A = new Float32Array(M + 1)), S = (this.S = new Float32Array((M + 1) * 4));
    for (let i = 0; i <= M; i++) { c.getPointAt(Math.min(1, i / M), _a); const g = k.leap > 0 ? realm.ground(_a) : null; P[i * 3] = _a.x; P[i * 3 + 2] = _a.z; if (g) { P[i * 3 + 1] = g.y; A[i] = Math.max(0, _a.y - g.y - k.leap) * 1.15; const y = Math.max(g.n.y, 0.3); S[i * 4 + 2] = clamp(g.n.x / y, -1.6, 1.6); S[i * 4 + 3] = clamp(g.n.z / y, -1.6, 1.6); } else { P[i * 3 + 1] = _a.y - 1e3 * k.scale; A[i] = 1e3 * k.scale; } }
    /* a leap is one wave: it leaves the ground and comes back to it without a corner */ const B = A.slice(), r = Math.max(1, Math.round((5 * k.scale) / this.ds)); if (k.leap > 0) for (let i = 0; i <= M; i++) if (B[i] < 900) { let v = 0, n = 0; for (let j = -r; j <= r; j++) { const q = B[clamp(i + j, 0, M)]; if (q < 900) { v += q; n++; } } A[i] = Math.abs(v / n) < 0.12 ? 0 : v / n; }
    for (let i = 0; i <= M; i++) { const a = Math.max(0, i - 1) * 3, b = Math.min(M, i + 1) * 3; let x = P[b] - P[a], z = P[b + 2] - P[a + 2]; const l = Math.hypot(x, z) || 1; x /= l; z /= l; S[i * 4] = -z; S[i * 4 + 1] = x; }
    this.span = (this.len - (path.tail ?? 0)) / Math.max(1, path.count); this.first = path.closed ? 0 : this.span * 0.5;
  }
  at(s: number, o: THREE.Vector3) { const x = clamp(s / this.ds, 0, this.M - 1e-3), i = Math.floor(x), f = x - i, k = i * 3, P = this.P, A = this.A, y0 = P[k + 1] + A[i], y1 = P[k + 4] + A[i + 1]; return o.set(P[k] + (P[k + 3] - P[k]) * f, y0 + (y1 - y0) * f, P[k + 2] + (P[k + 5] - P[k + 2]) * f); }
  air(s: number) { return this.A[clamp(Math.round(s / this.ds), 0, this.M)]; }
  /** metres along the path of the place nearest to p; the distance is left in `d` */
  near(p: THREE.Vector3) {
    const P = this.P, A = this.A; let b = 0, best = 1e18; for (let i = 0; i <= this.M; i++) { const k = i * 3, x = P[k] - p.x, y = P[k + 1] + A[i] - p.y, z = P[k + 2] - p.z, d = x * x + y * y + z * z; if (d < best) { best = d; b = i; } }
    const i = Math.min(b, this.M - 1), k = i * 3, tx = P[k + 3] - P[k], tz = P[k + 5] - P[k + 2], l2 = tx * tx + tz * tz || 1; const f = clamp(((p.x - P[k]) * tx + (p.z - P[k + 2]) * tz) / l2, b > 0 ? -1 : 0, 1); this.d = Math.sqrt(best); return clamp((i + f) * this.ds, 0, this.len);
  }
}

const GLSL = /* glsl */ `
uniform highp sampler2D tWay,tInk,tS; uniform vec4 uHd[${HEADS}]; uniform float uHf[${HEADS}]; uniform float uCore,uSpill,uU,uDir; uniform vec2 uBox; uniform vec3 uTone;
ivec2 w_px(float i){ int k=int(i+0.5); return ivec2(k&${COLS - 1},k>>9); }
/* one sample: its place on the ground, moved to where he wrote it; its height above; side xz, slope xz; the ink */
void w_get(float i, out vec3 g, out float air, out vec4 fr, out vec4 ink){ ivec2 q=w_px(i); vec4 a=texelFetch(tWay,ivec2(q.x,q.y*2),0); fr=texelFetch(tWay,ivec2(q.x,q.y*2+1),0); ink=texelFetch(tInk,q,0); air=a.w; g=vec3(a.x+fr.x*ink.x,ink.w,a.z+fr.y*ink.x); }
vec2 w_nz(vec2 v, vec2 d){ float l=length(v); return l>1e-4?v/l:d; }
/* metres behind the running front, how much, heat, breadth; live 1 where he has not been yet */
vec4 w_state(float line, float s, vec4 ink, out float live){ float run=-60.0*uU, on=0.0, hot=0.0, wid=1.0; live=1.0;
  for(int j=0;j<${HEADS};j++){ vec4 H=uHd[j]; if(H.w<0.004||abs(H.x-line)>0.5) continue; float x=(s-H.y)*H.z, F=uHf[j]; run=x<0.0?F+x*max(F,10.0*uU)/(7.0*uU):F-x; on=H.w; hot=0.75*exp(-l_sq(run/(7.0*uU)))*step(0.0,run)*H.w; }
  if((ink.y>=0.0||ink.y<-50.0)&&ink.z>0.02){ float age=ink.y>=0.0?max(uTime-ink.y,0.0):1e3, q=smoothstep(0.02,0.40,ink.z); run=max(run,mix(-3.0,60.0,q)*uU); on=max(on,q); hot=max(hot,exp(-age*0.8)*q); wid=mix(wid,ink.z,q); live=1.0-q; }
  return vec4(run,on,hot,wid); }
/* metres ahead of him along the line; far lines: everything lies ahead */
float w_ahead(float line, float s){ for(int j=0;j<${HEADS};j++) if(uHd[j].w>0.004&&abs(uHd[j].x-line)<0.5) return (s-uHd[j].y)*uHd[j].z; return 1e3; }
/* the state of a note: -1 still there, below -50 long ago, else the time it was taken */
float w_note(float i){ int k=int(i+0.5); return texelFetch(tS,ivec2(k&255,(k>>8)*2),0).x; }
`;

const GROUND_V = /* glsl */ `${T_GLSL}${GLSL}
  attribute vec4 iSeg,iInf,iNote; flat varying vec4 vA,vB,vT,vN,vIa,vIb,vNt,vCt,vNk; flat varying vec4 vLv; varying vec3 vW;
  void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vW=vec3(0.0); vA=vB=vT=vN=vIa=vIb=vNt=vCt=vNk=vLv=vec4(0.0);
    vec3 g0,g1,g2,g3; float a0,a1,a2,a3,l1,l2; vec4 f0,f1,f2,f3,k0,k1,k2,k3; w_get(iSeg.y,g1,a1,f1,k1); w_get(iSeg.z,g2,a2,f2,k2); vec4 s1=w_state(iInf.z,iInf.x,k1,l1), s2=w_state(iInf.z,iInf.y,k2,l2);
    s1.y*=smoothstep(1.5*uU,0.1*uU,a1); s2.y*=smoothstep(1.5*uU,0.1*uU,a2); if(max(s1.y,s2.y)<0.004||max(s1.x,s2.x)<0.0) return; w_get(iSeg.x,g0,a0,f0,k0); w_get(iSeg.w,g3,a3,f3,k3);
    vec2 db=w_nz(g2.xz-g1.xz,vec2(0.0,1.0)), ta=w_nz(w_nz(g1.xz-g0.xz,db)+db,db), tb=w_nz(w_nz(g3.xz-g2.xz,db)+db,db); bool B=position.z>0.5; vec3 g=B?g2:g1; vec2 t=B?tb:ta, X=vec2(-t.y,t.x), n=B?f2.zw:f1.zw;
    float dist=distance(uCam,0.5*(g1+g2)), px=2.0*uCamNF.z/uRes.y*dist, near=smoothstep(110.0*uU,40.0*uU,dist);
    float W=(uCore*(1.9*max(s1.w,s2.w)+0.3)+uSpill*(0.12+0.88*near))*uU+px*2.0, e=px*2.0+0.004*dist; vec2 o=X*position.x*W/max(dot(t,db),0.45);
    vec3 w=vec3(g.x+o.x,g.y-dot(o,n)+(position.y>0.5?mix(uBox.y*0.45,uBox.y,near)*uU+e:-uBox.x*uU-e),g.z+o.y); w.xz+=db*(B?0.03:-0.03)*uU;
    #ifdef FLAT
      w.y=g.y-dot(o,n);
    #endif
    vW=w; vA=vec4(g1,iInf.x); vB=vec4(g2,iInf.y); vT=vec4(ta,tb); vN=vec4(f1.zw,f2.zw); vIa=s1; vIb=s2; vNt=iNote; vLv=vec4(l1,l2,w_ahead(iInf.z,iInf.x),w_ahead(iInf.z,iInf.y)); gl_Position=uViewProjJ*vec4(w,1.0);
    if(iNote.z>0.5){ float ds=max(iInf.y-iInf.x,1e-3), sm=0.5*(iInf.x+iInf.y), k=clamp(floor((sm-iNote.x)/iNote.y+0.5),0.0,iNote.z-1.0), sk=iNote.x+k*iNote.y; if(abs(sk-sm)<6.5*uU+ds){ float fi=iSeg.y+(sk-iInf.x)/ds, i0=floor(fi+1e-3), e0,e1; vec3 c0,c1; vec4 h0,h1,j0,j1; w_get(i0,c0,e0,h0,j0); w_get(i0+1.0,c1,e1,h1,j1); vCt=vec4(mix(c0.xz,c1.xz,fi-i0),w_nz(c1.xz-c0.xz,vec2(0.0,1.0))); float st=w_note(iNote.w+k); vNk=vec4(k,1.0,st<-50.0?1e3:st<0.0?-1.0:max(uTime-st,0.0),w_ahead(iInf.z,sk)); } }
    #ifdef FLAT
      /* it stays in its place and only its depth leans towards the lens */ vec3 tc=uCam-w; float ld=length(tc); vec4 q=uViewProjJ*vec4(w+tc/ld*min(0.45*uU+0.014*ld+0.030*max(ld-90.0,0.0),0.5*ld),1.0); if(gl_Position.w>0.05&&q.w>0.01) gl_Position.z=q.z/q.w*gl_Position.w;
    #endif
  }`;

/* the sea writes one albedo for its water and foam; nothing else in the world has it */
const WATER = 'q.gnd=abs(q.alb.b-q.alb.r-0.015)<0.009&&q.alb.r>0.014&&q.N.y>0.3?1.0:0.0; /* it lies in the water: the swell bends it */ bend=q.N.xz*0.30+0.055*vec2(sin(q.s*0.62+uTime*1.1),cos(q.s*0.47-uTime*0.9));';
const ground = (matter: string, water: string) => /* glsl */ `${T_GLSL}${GLSL}${PLACE}${HIM}
  uniform highp sampler2D tLinC; uniform sampler2D tLit,tNrm,tAlb,tPrev; uniform float uFoot; flat varying vec4 vA,vB,vT,vN,vIa,vIb,vNt,vCt,vNk; flat varying vec4 vLv; varying vec3 vW;
  ${matter}
  void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); 
    #ifdef FLAT
      vec3 P=vW; float z=1.0/gl_FragCoord.w; { /* the strip leans towards the lens: never over his board */ float z1=texelFetch(tLinC,ip,0).r; if(z1<60.0&&z1<z+4.0){ vec3 w1=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z1,uProjInv),1.0)).xyz; if(w_deck(w1)||w_cloth(w1)) discard; } }
    #else
      float z=texelFetch(tLinC,ip,0).r; if(z>3e5) discard; vec3 P=uCam+(vW-uCam)*(z*gl_FragCoord.w);
    #endif
    float da=dot(P.xz-vA.xz,vT.xy), db=dot(vB.xz-P.xz,vT.zw); if(da<0.0||db<0.0) discard; float t=da/max(da+db,1e-4); vec3 C=mix(vA.xyz,vB.xyz,t); Q q; q.u=uU; q.T=normalize(mix(vT.xy,vT.zw,t)); q.X=vec2(-q.T.y,q.T.x); vec2 n=mix(vN.xy,vN.zw,t); vec2 pc=P.xz-C.xz; q.d=dot(pc,q.X); q.s=mix(vA.w,vB.w,t); q.h=P.y-(C.y-dot(pc,n));
    vec4 I=mix(vIa,vIb,t); vec3 V=uCam-P; q.dist=length(V); V/=q.dist; q.V=V; q.G=normalize(vec3(n.x,1.0,n.y)); q.px=2.0*uCamNF.z/uRes.y*z; float reach=(uCore*(1.9*I.w+0.3)+uSpill)*uU+q.px*2.0; if(abs(q.d)>reach||q.h>uBox.y*uU+0.01*q.dist||q.h<-uBox.x*uU-0.01*q.dist) discard;
    vec2 vh=V.xz/max(length(V.xz),1e-3); float nv=max(abs(dot(q.G,V)),0.03), cx=dot(q.X,vh), c2=cx*cx; q.fw=q.px*sqrt(1.0-c2+c2/(nv*nv)); q.fs=q.px*sqrt(c2+(1.0-c2)/(nv*nv));
    q.P=P;
    #ifdef FLAT
      q.N=q.G; q.alb=vec3(0.30); q.lit3=vec3(0.35);
    #else
      q.N=l_octDec(texelFetch(tNrm,ip,0).xy); q.alb=texelFetch(tAlb,ip,0).rgb; q.alb*=q.alb; q.lit3=min(texelFetch(tLit,ip,0).rgb,vec3(60.0));
    #endif
    /* he himself, his board and his cloak are not ground: the line only shines on them */ vec3 me=P-uPlayer; float sp=length(uPlayerVel.xz); vec2 bk=sp>1.0?-uPlayerVel.xz/sp:q.T; float al=clamp(dot(me.xz,bk),0.0,5.5); q.gnd=w_deck(P)||(w_cloth(P)&&q.h>0.12*uU)||(length(me.xz-bk*al)<1.7+0.10*al&&me.y>-0.45&&q.h>0.20*uU)?0.0:1.0; /* his own things take no light from it at all */ if(w_deck(P)) discard; vec2 bend=vec2(0.0); ${water}
    #ifdef FLAT
      q.gnd=1.0;
    #endif
    q.on=I.y; q.hot=I.z; q.wid=clamp(I.w,0.15,1.5); q.live=mix(vLv.x,vLv.y,t);
    float tg=abs(q.d)*1.5+3.0*uU*l_n2(vec2(q.s*0.05,q.d*0.21)/uU,0.0).r; q.run=I.x-tg; float ig=smoothstep(0.0,3.5*uU,q.run)*q.on*smoothstep(reach,reach*0.70,abs(q.d)); if(ig<0.002) discard;
    /* the thread: six centimetres of light that begin at the nose of his board and run forward; a slow swell goes ahead along it. Behind him there is none */ float ah=mix(vLv.z,vLv.w,t)/uU, hw=0.038*max(1.0,0.5*uU), pw=max(q.fw,1e-4), h2=max(hw,max(0.80,0.90*uRes.y/720.0)*pw); q.fil=smoothstep(h2+0.55*pw,max(h2-0.55*pw,0.0),abs(q.d+bend.x*q.X.x+bend.y*q.X.y)); q.go=smoothstep(1.0,2.6,ah*uU)*q.live; q.fil*=q.go; float sw=fract(q.s/(46.0*uU)-uTime*0.42*uDir); q.pulse=0.62+0.70*exp(-l_sq((sw-0.5)*7.0)); { /* how bright the finished picture is beside the line: light here is always so many stops above it, in every world and at every hour */ vec2 su=gl_FragCoord.xy/uRes, se=max(9.0,uRes.y/80.0)/uRes; float l1=l_luma(textureLod(tPrev,su+vec2(se.x,0.0),0.0).rgb), l2=l_luma(textureLod(tPrev,su-vec2(se.x,0.0),0.0).rgb), l3=l_luma(textureLod(tPrev,su+vec2(0.0,se.y),0.0).rgb), l4=l_luma(textureLod(tPrev,su-vec2(0.0,se.y),0.0).rgb); q.bs=clamp(0.25*(l1+l2+l3+l4)*2.4,
      #ifdef FLAT
        0.48
      #else
        0.26
      #endif
      ,5.0); }
    /* the note: still to come it waits quietly; crossed, its ground is alight, and sinks within some seconds to a quarter, and stays */ q.C=vCt.xy; q.num=vNk.x+vNt.w; { float dn=distance(uCam,vec3(vCt.x,C.y,vCt.y)), dr=max(distance(uCam,uPlayer),2.0*uU); q.near=mix(0.20,1.0,smoothstep(4.5,9.0,dn/uU)); q.size=clamp(1.05*dn/dr,0.25,1.0)/max(0.85*uU,1.0); /* a sign is as wide as he is tall, also where the metres are larger */ } q.sd=9.0; q.m=vec2(99.0); q.age=-1.0; q.lit=q.lit0=q.burst=q.str=q.grace=0.0; q.keep=1.0; if(vNk.y>0.5){ vec2 e=P.xz-vCt.xy+bend; q.m=vec2(dot(e,vec2(-vCt.w,vCt.z)),dot(e,vCt.zw))/uU; { vec2 m1=q.m/(1.02*q.size); q.sd=abs(m1.x)<1.5&&abs(m1.y)<2.6?g_sign(vec2(m1.x,m1.y/2.15),q.num)*1.02*q.size:9.0; } /* where notes stand closer than a sign is long, every second one is a grace note: a dot, and its ground stays as it is */ if(vNt.y<5.4*uU&&mod(vNk.x,2.0)>0.5){ q.grace=1.0; q.sd=length(vec2(q.m.x,q.m.y/1.7))-0.085*q.size; }
      q.age=vNk.z; if(q.age>=0.0){ /* at thirty metres a second what he has crossed is behind the lens a fifth of a second later: it ignites at once */ q.lit=smoothstep(0.0,0.42,q.age+0.04); q.burst=exp(-q.age*1.5)*smoothstep(-0.02,0.08,q.age); q.keep=0.25+0.75*exp(-max(q.age-0.8,0.0)*0.26); } else { float an=vNk.w/uU; q.keep=smoothstep(-7.0,-1.0,an)*(0.75+0.75*smoothstep(46.0,20.0,an)); } q.lit0=q.age<0.0?0.0:smoothstep(0.0,0.26,q.age+0.05); if(q.grace>0.5) q.lit*=0.0; } float fd=clamp(fwidth(q.sd),1e-4,0.5); if(q.sd<1.0) q.str=smoothstep(0.6*fd,-0.6*fd,q.sd)*smoothstep(0.9,0.2,fd);
    #ifdef FLAT
      /* nothing in the depth hides the strip behind a swell of the ring: what is seen along its skin or from behind is not seen */ ig*=smoothstep(0.03,0.10,dot(q.G,V));
    #endif
    vec4 o=matter(q); gl_FragColor=vec4(max(o.rgb,0.0)*ig,clamp(o.a*ig,0.0,1.0)); }`;

/** a leap: the line itself as a road of strands, and a veil that hangs from it like the face of a wave */
const AIR_V = /* glsl */ `${T_GLSL}${BESIDE}${GLSL}
  attribute vec4 iSeg,iInf,iNote; varying vec4 vC,vK; varying vec3 vI; flat varying vec4 vNt;
  void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vK=vNt=vec4(0.0); vI=vec3(0.0); vec3 g0,g1,g2,g3; float a0,a1,a2,a3,l1,l2; vec4 f0,f1,f2,f3,k0,k1,k2,k3; w_get(iSeg.y,g1,a1,f1,k1); w_get(iSeg.z,g2,a2,f2,k2); vec4 s1=w_state(iInf.z,iInf.x,k1,l1), s2=w_state(iInf.z,iInf.y,k2,l2);
    if(max(s1.y,s2.y)<0.004||max(s1.x,s2.x)<0.0) return; w_get(iSeg.x,g0,a0,f0,k0); w_get(iSeg.w,g3,a3,f3,k3);
    #ifdef LIFT
      a0+=LIFT; a1+=LIFT; a2+=LIFT; a3+=LIFT;
    #endif
    g0.y+=a0; g1.y+=a1; g2.y+=a2; g3.y+=a3; bool B=position.z>0.5; vec3 g=B?g2:g1, T=normalize((B?g3-g1:g2-g0)+vec3(1e-5,0.0,0.0)), T0=normalize(g1-g0+T*1e-3), T1=normalize(g3-g2+T*1e-3); float s=B?iInf.y:iInf.x, air=B?a2:a1; vec4 I=B?s2:s1;
    vec3 up=vec3(0.0,1.0,0.0), X=normalize(cross(T,up)+vec3(1e-5,0.0,0.0)); float bank=clamp(dot(T1-T0,X)*1.6,-0.5,0.5); vec3 X1=normalize(X+up*(-bank+0.10*sin(s*0.045/uU))), Y=cross(X1,T); float w=uCore*uU*clamp(I.w,0.5,1.3), u=position.x, v=position.y; float hang=min(air,3.4*uU); vec3 p=g+up*0.05*uU;
    #ifdef LAND
      if(v>0.0) return; w=0.034*uU;
    #endif
   
    if(v<=0.0) p+=X1*u*w+Y*(u*u*0.16*w); else p+=X*(0.10*sin(s*0.31/uU+uTime*1.3)+0.22*v*sin(s*0.13/uU-uTime*0.7))*uU*v-up*hang*v;
    vec4 q=uViewProjJ*vec4(p,1.0); if(q.w<0.3) return; float dist=distance(p,uCam); if(v<=0.0){ /* never thinner than a hair */ float pw=w*t_ppm(q.w); if(pw<0.9){ vec4 q2=uViewProjJ*vec4(g+up*0.05*uU,1.0); vec4 q3=uViewProjJ*vec4(g+up*0.05*uU+T,1.0); q=t_push(q2,q3,u*0.9); } }
    float me=smoothstep(1.2,4.5,dist); vC=vec4(uTone,beside(q,10.0)); vK=vec4(u,v,s,air);
    #ifdef LAND
      /* it begins at the nose of his board; behind him there is none */ float ah=w_ahead(iInf.z,s)/uU, lv=B?l2:l1; vK.w=lv*smoothstep(1.0,2.6,ah*uU)*mix(1.0,0.22,smoothstep(90.0,300.0,dist/uU)); /* far across the meadow it is a hair */
    #endif
    vI=vec3(I.x,I.y*smoothstep(0.05*uU,
    #ifdef LIFT
      0.3
    #else
      1.2
    #endif
      *uU,air)*me,I.z); vNt=iNote; gl_Position=q; }`;
const AIR_F = /* glsl */ `${T_GLSL}${BESIDE}${GLSL} varying vec4 vC,vK; varying vec3 vI; flat varying vec4 vNt;
  void main(){ float u=vK.x, v=vK.y, s=vK.z/uU, ig=smoothstep(0.0,5.0,vI.x/uU-1.5*abs(u))*vI.y; if(ig<0.003) discard;
    #ifdef LAND
      float sw=fract(s/46.0-uTime*0.42*uDir), y=exp(-u*u*2.2)*(0.62+0.85*exp(-l_sq((sw-0.5)*7.0))); if(vNt.z>0.5){ float k=clamp(floor((vK.z-vNt.x)/vNt.y+0.5),0.0,vNt.z-1.0), e=(vK.z-vNt.x-k*vNt.y)/uU, nt=w_note(vNt.w+k); y*=1.0+1.4*exp(-e*e*2.5); } y*=vK.w; vec4 o1=leaf(vec3(1.0,0.74,0.36)*1.5,y*ig,vC.a); gl_FragColor=vec4(o1.rgb,o1.a*0.8); return;
    #endif
    float fu=max(fwidth(u),1e-3); vec3 W=mix(vC.rgb,vec3(1.0,0.93,0.82),0.55); vec4 a=l_n2(vec2(s*0.017-uTime*0.10,u*0.33+0.21),0.0), b=l_n2(vec2(s*0.055-uTime*0.24,u*0.9),0.0); float x;
    if(v<=0.0){ float lip=exp(-l_sq((abs(u)-0.93)/max(0.05,fu*0.8))), core=exp(-l_sq(u/max(0.20,fu))), st=pow(a.g,2.5)*1.6+pow(b.g,4.0)*1.4; x=(lip*0.50+core*1.25+st*(1.0-u*u)*1.0+0.012)*smoothstep(1.02,0.96,abs(u)); if(vNt.z>0.5){ float k=clamp(floor((vK.z-vNt.x)/vNt.y+0.5),0.0,vNt.z-1.0), q=(vK.z-vNt.x-k*vNt.y)/uU, nt=w_note(vNt.w+k); float r=length(vec2(q,u*uCore)), age=nt<0.0?0.0:uTime-nt; if(nt>-50.0&&age<1.0){ float R=0.42*(1.0+2.0*(1.0-exp(-age*3.0))); x+=(exp(-l_sq((r-R)/max(0.03,fwidth(r))))*2.4+exp(-r*r*22.0)*2.2)*(nt<0.0?1.0:exp(-age*3.5)*2.5); } } }
    else { float d=v; vec4 c=l_n2(vec2(s*0.11,d*0.05-uTime*0.03),0.0); x=(0.10+1.1*pow(c.g,3.5))*exp(-d*3.4)*smoothstep(1.0,0.55,d)*0.75; }
    x*=ig*(0.9+1.4*vI.z); vec4 o=leaf(mix(vC.rgb,W,clamp(x*0.35,0.0,1.0))*1.5,x,vC.a); gl_FragColor=vec4(o.rgb,o.a*0.8); }`;

/** the spray: few, fine, low. It lives where the front runs and where he rides, and what he has touched leaps up to him */
const SPRAY_V = /* glsl */ `${T_GLSL}${BESIDE}${GLSL}
  attribute vec4 iR; uniform vec4 uLn,uSp; uniform vec3 uUp,uFw; uniform vec4 uNl; varying vec4 vC; varying vec2 vQ;
  void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vQ=vec2(0.0); vec4 H=uHd[0]; float F=uHf[0]; if(H.w<0.01||uLn.y<=0.0) return; float u=uU, back=26.0*u, L=back+min(F,64.0*u)+4.0*u, x=mod(iR.x*L-H.z*H.y+uTime*0.7*u*(iR.w-0.3),L)-back, s=H.y+H.z*x; if(s<0.0||s>uLn.w) return;
    float fi=s/uLn.y, i0=floor(fi), f=fi-i0; vec3 a,b; float h0,h1,l0; vec4 r0,r1,k0,k1; w_get(uLn.x+min(i0,uLn.z),a,h0,r0,k0); w_get(uLn.x+min(i0+1.0,uLn.z),b,h1,r1,k1); vec4 I=w_state(H.x,s,f<0.5?k0:k1,l0); float ig=smoothstep(0.0,3.0*u,I.x)*I.y; if(ig<0.02) return; vec3 X=vec3(r0.x,0.0,r0.y), c=mix(a,b,f)+vec3(0.0,mix(h0,h1,f),0.0);
    float life=fract(uTime*(0.55+0.65*iR.z)+iR.w*17.0), hop=4.0*life*(1.0-life), tip=exp(-l_sq((F-x)/(7.0*u))), him=exp(-l_sq((x+2.0*u)/(7.0*u))), e=0.22+0.9*tip+0.8*him; float lane=(iR.y*2.0-1.0); lane*=abs(lane); vec3 p=c+X*lane*uCore*1.15*u; float d2=dot(p.xz-c.xz,r0.zw); p.y+=-d2+(0.03+hop*uSp.z*(0.10+iR.z*iR.z*iR.z)*e)*u; p+=(uWind.xyz*0.10+X*(iR.w-0.5)*0.5)*life*u*(0.4+e*0.6);
    /* the note he has just taken: its light leaves the ground, turns once around him and joins what follows him */
    float k=clamp(floor((s-uNl.x)/uNl.y+0.5),0.0,uNl.z-1.0), nt=w_note(uNl.w+k), age=nt<0.0?9.0:uTime-nt, q=abs(s-uNl.x-k*uNl.y)/uNl.y, joy=0.0; if(age<1.3&&q<0.5){ float g=smoothstep(0.0,0.95,age-iR.z*0.25); vec3 sd=normalize(cross(uFw,uUp)); float an=iR.y*6.28+age*7.0; vec3 him1=uPlayer+uUp*(0.7+0.5*iR.w)+(sd*cos(an)+uUp*sin(an)*0.6)*(1.1-0.7*g)-uFw*(0.6+3.0*iR.x*g); p=mix(p,him1,g); joy=smoothstep(1.3,0.8,age)*1.8; }
    vec4 g=uViewProjJ*vec4(p,1.0); if(g.w<0.6) return; float dc=distance(p,uCam), tw=0.35+0.65*pow(0.5+0.5*sin(uTime*(2.0+5.0*iR.z)+iR.w*61.0),3.0); float pr=uSp.y*u*(0.6+1.1*iR.z*iR.z)*t_ppm(g.w)*(1.0+joy*0.5), dpr=clamp(uRes.y/720.0,0.6,2.4), mr=1.0*dpr, r=clamp(pr,mr,4.5*dpr), en=pow(min(1.0,pr/mr),0.8);
    float kk=ig*en*tw*(0.35+1.3*tip+0.9*him+joy*1.6)*smoothstep(1.6,4.5,dc)*smoothstep(1.0,0.75,life+joy); if(kk<0.01) return; vC=vec4(mix(uTone,vec3(1.0,0.92,0.80),0.25+0.4*tw)*kk*2.6*beside(g,7.0),0.0); vQ=position.xy; g.xy+=position.xy*r*2.0*2.0/uRes*g.w; gl_Position=g; }`;
const SPRAY_F = `varying vec4 vC; varying vec2 vQ; void main(){ gl_FragColor=vec4(vC.rgb*exp(-dot(vQ,vQ)*4.2),0.0); }`;

/** eight corners, faces turned outwards for a frame that is (side, up, along) */
function box() {
  const v: number[] = []; for (let i = 0; i < 8; i++) v.push(i & 1 ? 1 : -1, i & 2 ? 1 : 0, i & 4 ? 1 : 0); const ix: number[] = []; const quad = (a: number, b: number, c: number, d: number) => { /* side = +x, up = +y, along = -z */ const p = (i: number) => new THREE.Vector3(v[i * 3], v[i * 3 + 1] - 0.5, -(v[i * 3 + 2] - 0.5)); const n = p(b).sub(p(a)).cross(p(c).sub(p(a))), m = p(a).add(p(c)); if (n.dot(m) < 0) ix.push(a, c, b, a, d, c); else ix.push(a, b, c, a, c, d); };
  quad(0, 1, 3, 2); quad(4, 5, 7, 6); quad(0, 1, 5, 4); quad(2, 3, 7, 6); quad(0, 2, 6, 4); quad(1, 3, 7, 5); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); return g;
}
/** a strip of ground: the same corners without a body */
function slab() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 0, 1, 1, 0, 1]), 3)); g.setIndex([0, 1, 2, 1, 3, 2]); return g; }
/** the cross section of a wave: a road of four strips and a veil of three */
function wave() {
  const v: number[] = [], ix: number[] = [], strip = (P: [number, number][]) => { const b = v.length / 3; for (const [x, y] of P) v.push(x, y, 0, x, y, 1); for (let i = 0; i < P.length - 1; i++) { const a = b + i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } };
  strip([[-1, 0], [-0.5, 0], [0, 0], [0.5, 0], [1, 0]]); strip([[0, 1e-3], [0, 0.18], [0, 0.45], [0, 1]]); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); return g;
}

export class Way {
  readonly kind: Kind; readonly lines: Line[] = []; readonly objs: THREE.Mesh[] = []; readonly U: Record<string, { value: any }>;
  /** what he has written: per sample offset to the side, time (-1 never, -100 on an earlier visit), pressure, height of the ground there */
  ink: Float32Array; readonly N: number; private tInk: THREE.DataTexture; private tWay: THREE.DataTexture; private way: Float32Array;
  private hd = Array.from({ length: HEADS }, () => new THREE.Vector4(-1, 0, 1, 0)); private hf = [0, 0, 0]; private ln = new THREE.Vector4(0, 0, 0, 0); private nl = new THREE.Vector4(0, 1, 1, 0); private row: Line[] = [];
  /** flowers, where the ground is a meadow; they are real things and belong to the scene */ meadow: Meadow | null = null;
  mine: Line | null = null; cold = true; private aim: Line | null = null; private aimA = 0; private aimB = -1;
  constructor(private ctx: Ctx, private realm: Realm, paths: Course[], uniforms: Record<string, { value: any }>, old?: Float32Array) {
    const k = (this.kind = kindOf(realm.id)), lv = ctx.quality.level; let base = 0, from = 0; paths.forEach((p, i) => { const l = new Line(p, i, base, from, realm, k); this.lines.push(l); base += p.count; from += l.M + 1; }); const N = (this.N = from), rows = Math.max(1, Math.ceil(N / COLS)); this.row = this.lines.slice();
    const W = (this.way = new Float32Array(COLS * rows * 2 * 4)), I = (this.ink = new Float32Array(COLS * rows * 4)); const seg: number[] = [], inf: number[] = [], note: number[] = [], sA: number[] = [], iA: number[] = [], nA: number[] = [];
    for (const l of this.lines) for (let i = 0; i <= l.M; i++) { const g = l.from + i, c = g & (COLS - 1), r = g >> 9, a = (r * 2 * COLS + c) * 4, b = ((r * 2 + 1) * COLS + c) * 4; W[a] = l.P[i * 3]; W[a + 1] = l.P[i * 3 + 1]; W[a + 2] = l.P[i * 3 + 2]; W[a + 3] = l.A[i]; W.set(l.S.subarray(i * 4, i * 4 + 4), b); I[g * 4 + 1] = -1; I[g * 4 + 3] = l.P[i * 3 + 1];
      if (i < l.M) { const s = [Math.max(0, i - 1) + l.from, g, g + 1, Math.min(l.M, i + 2) + l.from], f = [i * l.ds, (i + 1) * l.ds, l.index, 0], n = [l.first, l.span, l.path.count, l.base], lo = Math.min(l.A[i], l.A[i + 1]), hi = Math.max(l.A[i], l.A[i + 1]); if (lo < 1.5 * k.scale && k.matter !== 'air') { seg.push(...s); inf.push(...f); note.push(...n); } if (hi > 0.05 * k.scale || k.matter === 'grass') { sA.push(...s); iA.push(...f); nA.push(...n); } } }
    if (old && old.length === I.length) { I.set(old); for (let i = 0; i < N; i++) if (I[i * 4 + 1] >= 0) I[i * 4 + 1] = -100; else if (I[i * 4 + 1] === -1) { I[i * 4] = 0; I[i * 4 + 3] = W[((i >> 9) * 2 * COLS + (i & 511)) * 4 + 1]; } }
    const tex = (d: Float32Array, h: number) => { const t = new THREE.DataTexture(d, COLS, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }; this.tWay = tex(W, rows * 2); this.tInk = tex(I, rows);
    const gb = (i: number) => ({ get value() { return (ctx.pipeline as any)?.gbuf?.textures?.[i] ?? null; }, set value(_v: any) {} });
    this.U = { ...uniforms, ...himUniforms(ctx), tWay: { value: this.tWay }, tInk: { value: this.tInk }, uHd: { value: this.hd }, uHf: { value: this.hf }, uCore: { value: k.core }, uSpill: { value: k.spill }, uU: { value: k.scale }, uDir: { value: 1 }, uBox: { value: new THREE.Vector2(...k.box) }, uTone: { value: new THREE.Vector3(...k.tone) }, tPrev: frameUniform(ctx), tLinC: depthUniform(ctx), tLit: gb(0), tNrm: gb(1), tAlb: gb(2), uFoot: { value: Math.min(0.45, (realm.physics.hover ?? 0.6) * 0.6) }, uLn: { value: this.ln }, uNl: { value: this.nl }, uSp: { value: new THREE.Vector4(k.spray[0], k.spray[1], k.spray[2], 0) } };
    const put = (g: THREE.InstancedBufferGeometry, A: Record<string, number[] | Float32Array>, n: number, m: THREE.ShaderMaterial, order: number, name: string) => { for (const a in A) g.setAttribute(a, new THREE.InstancedBufferAttribute(A[a] instanceof Float32Array ? (A[a] as Float32Array) : new Float32Array(A[a] as number[]), 4)); g.instanceCount = n; const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = order; o.name = name; this.objs.push(o); return o; };
    if (seg.length && k.matter !== 'air') { /* the sheet of the ring is drawn as a veil and is not in the depth buffer: there the groove is a strip of its own, and the boxes only light what stands beside it */ const flat = k.matter === 'ice'; if (flat) put(slab(), { iSeg: seg, iInf: inf, iNote: note }, seg.length / 4, fxMaterial(ctx.U, { name: 'wayFlat', blend: 'premul', uniforms: this.U, defines: { FLAT: '' }, vertex: GROUND_V, fragment: ground(MATTER.ice, '') }), 11, 'wayFlat');
      const m = fxMaterial(ctx.U, { name: 'wayGround', blend: 'premul', side: THREE.BackSide, uniforms: this.U, vertex: GROUND_V, fragment: ground(flat ? LAMP : MATTER[k.matter], k.matter === 'swell' ? WATER : '') }); /* the ground that lies in front of the back of the box is ours; what is hidden costs nothing */ m.depthFunc = THREE.GreaterDepth; put(box(), { iSeg: seg, iInf: inf, iNote: note }, seg.length / 4, m, 12, 'wayGround'); }
    if (sA.length) put(wave(), { iSeg: sA, iInf: iA, iNote: nA }, sA.length / 4, fxMaterial(ctx.U, { name: 'wayAir', blend: 'premul', defines: k.matter === 'air' ? {} : k.matter === 'grass' ? { LAND: '', LIFT: '0.74' } : { LAND: '' }, uniforms: this.U, vertex: AIR_V, fragment: AIR_F }), 19, 'wayAir');
    if (k.matter === 'grass') this.meadow = new Meadow(ctx, realm, this, GLSL);
    const n = Math.round(k.spray[0] * (lv >= 2 ? 1 : lv === 1 ? 0.6 : 0.35)), R = new Float32Array(n * 4); let r = 77; for (let i = 0; i < n * 4; i++) R[i] = (r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    put(g, { iR: R }, n, fxMaterial(ctx.U, { name: 'waySpray', blend: 'add', uniforms: this.U, vertex: SPRAY_V, fragment: SPRAY_F }), 20, 'waySpray');
  }
  /** place of note i of a line */
  note(l: Line, i: number, o: THREE.Vector3) { return l.at(l.first + i * l.span, o); }
  private tangent(l: Line, s: number, o: THREE.Vector3) { l.at(s + l.ds * 0.6, o); l.at(s - l.ds * 0.6, _c); return o.sub(_c).normalize(); }
  /** height of the ground beside a sample: near by its slope, further out by asking */
  private under(l: Line, i: number, off: number) { const P = l.P, S = l.S, x = S[i * 4] * off, z = S[i * 4 + 1] * off, y = P[i * 3 + 1] - S[i * 4 + 2] * x - S[i * 4 + 3] * z; if (Math.abs(off) < 2.5 * this.kind.scale || l.A[i] > 1) return y; /* the slope is a poor guide far out: ask from his own height, or a ring that only knows what is above it says nothing and the line gets teeth */ const g = this.realm.ground(_a.set(P[i * 3] + x, Math.max(y + 1.6, this.ctx.player.pos.y), P[i * 3 + 2] + z)); return g ? g.y : y; }
  /** writes one sample for good */
  write(l: Line, i: number, off: number, time: number, press: number) { const I = this.ink, g = (l.from + i) * 4; if (I[g + 1] === -1 || I[g + 2] < 0.2) { I[g] = l.A[i] > 0.6 ? 0 : off; I[g + 3] = this.under(l, i, I[g]); I[g + 2] = press; } else I[g + 2] = Math.max(I[g + 2], press); I[g + 1] = time; this.tInk.needsUpdate = true; }
  update(dt: number) {
    const { ctx, kind: k, lines, ink: I } = this, p = ctx.player, sp = p.speed, u = k.scale, now = ctx.U.uTime.value; let best: Line | null = null, bd = 1e18;
    for (const l of lines) { l.s = l.near(p.pos); const w = l.d * (l === this.mine ? 0.7 : 1); if (w < bd) { bd = w; best = l; } } if (best && best.d > k.reach) best = null; if (best !== this.mine) { this.mine = best; if (best) best.last = -1; }
    for (const l of lines) {
      const mine = l === best, near = smooth(k.reach, k.reach * 0.55, l.d), left = (l.dir > 0 ? l.len - l.s : l.s) / u; this.tangent(l, l.s, _b); if (sp > 3) { const a = _b.dot(p.vel) / sp; if (a > 0.35) l.want = 1; else if (a < -0.35) l.want = -1; } if (this.cold) l.dir = l.want; const flip = l.want !== l.dir && left > 4;
      const on = (mine ? 1 : 0.45 * smooth(60 * u, 30 * u, l.d)) * near; l.on = this.cold ? on : l.on + clamp(on - l.on, -dt * 1.5, dt * 1.5); const high = Math.min(Math.max(0, p.pos.y - l.P[Math.round(l.s / l.ds) * 3 + 1] - 6 * u), 90 * u); /* from high up he sees only what lies far ahead: the light reaches there */ const goal = flip ? 0 : (k.lead[0] + k.lead[1] * sp + high * 11) * (mine ? 1 : 0.6); if (this.cold) l.F = 14 * u + high * 8; else l.F += clamp((goal - l.F) * Math.min(1, dt * 2.4), -dt * 150 * u, dt * (52 * u + sp * 0.8 + goal * 0.5)); if (flip && l.F < 3 * u) { l.dir = l.want; l.last = -1; }
    }
    const O = this.row; for (let i = 1; i < O.length; i++) { const l = O[i]; let j = i - 1; while (j >= 0 && O[j].on < l.on) { O[j + 1] = O[j]; j--; } O[j + 1] = l; } for (let j = 0; j < HEADS; j++) { const l = O[j]; if (l && l.on > 0.004) { this.hd[j].set(l.index, l.s, l.dir, l.on); this.hf[j] = l.F; } else this.hd[j].set(-1, 0, 1, 0); }
    if (O[0]) { const l = O[0]; this.U.uDir.value = l.dir; this.ln.set(l.from, l.ds, l.M, l.len); this.nl.set(l.first, l.span, Math.max(1, l.path.count), l.base); }
    /* worlds answer with one shared object: what the player knows of his ground is put back afterwards */ const G = p.ground, gy = G ? G.y : 0, gk = G?.kind; if (G) _n.copy(G.n); if (best) this.hand(best, dt, now); else this.rest(); if (G) { G.y = gy; G.n.copy(_n); G.kind = gk!; } this.cold = false; if (dt > 0) this.meadow?.bow();
  }
  /** his hand: the line under his board is written, the line in front of him bends over to it */
  private hand(l: Line, dt: number, now: number) {
    const { kind: k, ink: I } = this, p = this.ctx.player, u = k.scale, i = clamp(Math.round(l.s / l.ds), 0, l.M), sx = l.S[i * 4], sz = l.S[i * 4 + 1]; l.at(l.s, _b); const off = (p.pos.x - _b.x) * sx + (p.pos.z - _b.z) * sz, up = p.pos.y - _b.y; l.off = off; const lost = Math.hypot(p.pos.x - _b.x - sx * off, p.pos.z - _b.z - sz * off);
    const q = smooth(k.wide, k.wide * 0.6, Math.abs(off)) * smooth(7 * u, 3.2 * u, Math.abs(up)) * smooth(5 * u, 1.5 * u, lost) * (p.speed > 1.5 ? 1 : 0);
    if (dt > 0 && q > 0.03 && !p.frozen) { const a = l.last, far = Math.abs(i - a) * l.ds > Math.max(12 * u, p.speed * dt * 3); if (a < 0 || far) { l.run = 0; l.last = i; } else if (i !== a) { const st = i > a ? 1 : -1, o0 = this.lastOff; for (let j = a + st; ; j += st) { l.run += l.ds; const f = (j - a) / (i - a), pen = q * smooth(0, 9 * u, l.run) * (0.80 + 0.45 * Math.min(1, Math.abs(p.carve))); this.write(l, j, o0 + (off - o0) * f, now, pen); if (q > 0.5 && l.path.count) { const n = Math.round((j * l.ds - l.first) / l.span); if (n >= 0 && n < l.path.count && Math.abs(j * l.ds - l.first - n * l.span) <= l.ds * 0.51) this.cross?.(l.base + n); } if (j === i) break; } l.last = i; } } else if (q <= 0.03) l.last = -1; this.lastOff = off;
    // the light in front of him starts at his board and finds back to the path
    const bend = clamp(Math.abs(off) * 3.2, 26 * u, 130 * u), n = Math.ceil(bend / l.ds), a = l.dir > 0 ? i : Math.max(0, i - n), b = l.dir > 0 ? Math.min(l.M, i + n) : i, reachable = Math.abs(off) < 90 * u, lean = smooth(10 * u, 4 * u, Math.abs(up)); /* high in the air he has no line under him: it lies where it was laid, and leans to him as he comes down */ if (this.aim && (this.aim !== l || a > this.aimA || b < this.aimB)) { const pen = q > 0.03; /* only while he writes does the line keep the place where he passed it */ this.rest(this.aim === l ? (pen && l.dir > 0 ? 0 : a) : 1, this.aim === l ? (pen && l.dir < 0 ? l.M : b) : 0); } const step = Math.max(1, Math.round(n / 14)); let y0 = 0, y1 = 0, from = a - 1; let any = false;
    for (let j = a; j <= b; j++) { const g = (l.from + j) * 4; if (I[g + 1] !== -1) continue; const x = Math.abs(j - i) * l.ds, o = reachable && l.A[j] < 0.6 ? off * lean * (1 - smooth(0, bend, x)) : 0; I[g] = o; if (Math.abs(o) < 2.5 * u) I[g + 3] = this.under(l, j, o); else { /* asked only now and then */ if (j > from || from < a) { const e = Math.min(b, j + step), oe = off * lean * (1 - smooth(0, bend, Math.abs(e - i) * l.ds)); y0 = from < a ? this.under(l, j, o) : y1; y1 = this.under(l, e, oe); this.y0 = j; from = e; } const f = from > this.y0 ? (j - this.y0) / (from - this.y0) : 0; I[g + 3] = y0 + (y1 - y0) * f; } any = true; }
    if (any) this.tInk.needsUpdate = true; this.aim = l; this.aimA = a; this.aimB = b;
  }
  private lastOff = 0; private y0 = 0; /** he has crossed note i (number in the whole world) */ cross: ((i: number) => void) | null = null;
  /** what was only bent and never ridden goes back to the path, except between a and b */
  private rest(a = 1, b = 0) { const l = this.aim; if (!l) return; const I = this.ink; for (let j = this.aimA; j <= this.aimB; j++) if (j < a || j > b) { const g = (l.from + j) * 4; if (I[g + 1] === -1) { I[g] = 0; I[g + 3] = l.P[j * 3 + 1]; } } this.aim = null; this.tInk.needsUpdate = true; }
  dispose() { this.meadow?.dispose(); this.tWay.dispose(); this.tInk.dispose(); for (const o of this.objs) { o.removeFromParent(); o.geometry.dispose(); (o.material as THREE.Material).dispose(); } this.objs.length = 0; }
}
