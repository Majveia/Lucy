import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { depthUniform, T_GLSL } from './glsl';
import { Rosette } from './rosette';
import { HIM, himUniforms } from './him';

/**
 * The song is cymatics: sound made visible. He sings, the picture holds its breath, then a wave runs out from him and the ground
 * it has passed stands in the standing wave of that world: a Chladni figure with him at its centre. Nothing is drawn on top. The pass
 * takes the finished picture, asks for every pixel of ground where the look meets the ground as it stands now (a relief, marched),
 * fetches the matter from where it lay before, and lights it again: ridges throw shadows, a polished floor swings its mirror images.
 * What is not ground takes the light of the passing shell in its own colour; glass keeps it for a while, pane by pane.
 * One figure for all worlds: u = cos(K r) + A cos(M a). A < 1 gives rings that wave, A = 1 a guilloche, A > 1 spokes.
 */
const N = 3, BREATH = 0.15;
export interface Figure { /** symmetry */ fold: number; /** waves per metre (2 pi / wavelength), from where on petals have room (m), weight of the petals */ K: number; r0: number; A: number; /** height of the relief (m), half width of a ridge (m) */ H: number; w: number; /** how large a metre is here */ u: number; def: string; tone: [number, number, number]; /** grains: how many, size (m), first leap (m) */ grains: [number, number, number] }
export const FIGURES: Partial<Record<RealmId, Figure>> = {
  nave: { fold: 12, K: 2.15, r0: 2.6, A: 0.90, H: 0.10, w: 0, u: 1, def: 'SKIN', tone: [1, 0.66, 0.30], grains: [500, 0.010, 0.7] },
  sea: { fold: 8, K: 1.75, r0: 2.6, A: 0.90, H: 0.20, w: 0, u: 1, def: 'SEA', tone: [0.22, 0.72, 1], grains: [900, 0.016, 0.9] },
  garden: { fold: 5, K: 1.55, r0: 1.9, A: 1.0, H: 0.3, w: 0.42, u: 1, def: 'GRASS', tone: [1, 0.80, 0.42], grains: [500, 0.014, 1.4] },
  dunes: { fold: 16, K: 1.95, r0: 3.0, A: 0.97, H: 0.36, w: 0.34, u: 1, def: 'SAND', tone: [1, 0.66, 0.30], grains: [2600, 0.009, 0.45] },
  deep: { fold: 7, K: 1.15, r0: 1.5, A: 1.0, H: 0.30, w: 0.34, u: 1.3, def: 'ICE', tone: [1, 0.80, 0.55], grains: [0, 0.014, 0.9] },
};
/** the rose in the meadow: how far a whorl reaches (m), half its number of petals, turned by half a petal or not */
export const WHORLS = [[4.4, 2.5, 0], [9.5, 2.5, 1], [17, 5, 0], [27, 5, 1]]; const vec3 = (a: number[]) => `vec3(${a.map(x => x.toFixed(3)).join(',')})`;
const OTHER: Figure = { fold: 12, K: 2.0, r0: 2.6, A: 0.95, H: 0.1, w: 0.4, u: 1, def: 'NONE', tone: [1, 0.72, 0.38], grains: [0, 0.01, 0.5] };
const POW: Record<number, string> = { 5: 'vec2 b=c_m(e,e); return c_m(c_m(b,b),e);', 7: 'vec2 b=c_m(c_m(e,e),e); return c_m(c_m(b,b),e);', 8: 'vec2 b=c_m(e,e); b=c_m(b,b); return c_m(b,b);', 12: 'vec2 b=c_m(c_m(e,e),e); b=c_m(b,b); return c_m(b,b);', 16: 'vec2 b=c_m(e,e); b=c_m(b,b); b=c_m(b,b); return c_m(b,b);' };
const f = (x: number) => x.toFixed(4);

/** the figure of a world and the state of the songs; shared with the grains and the garden's flowers */
export const figureGLSL = (F: Figure) => /* glsl */ `
#define S_N ${N}
float UU=1.0; /* how large a metre is in this figure: the song he sings high above the ring is as large as the distance */
#define KK (${f(F.K)}/UU)
#define FR (${f(F.r0)}*UU)
#define HH (${f(F.H)}*UU)
#define RW (${f(Math.max(F.w, 0.2))}*UU)
const float AA=${f(F.A)}, FOLD=${f(F.fold)};
uniform vec4 uAt[S_N],uSt[S_N],uRo[S_N]; vec2 RO=vec2(1.0,0.0); /* uRo = (cos, sin) of his way: the figure looks where he looks. uAt, uSt = (centre, metres the front has run) (scale, 0 = silent; born; seconds the figure stands; seconds the front runs); the newest first */
vec2 c_m(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
vec2 c_pow(vec2 e){ ${POW[F.fold]} }
/* the standing wave and its slope */
float s_fig(vec2 p, float r, out vec2 g){ vec2 e=p/r, z=c_pow(vec2(dot(e,RO),e.y*RO.x-e.x*RO.y)); float a=AA*smoothstep(0.45*FR,1.15*FR,r), kr=KK*r; g=-e*KK*sin(kr)-vec2(-e.y,e.x)*(a*FOLD*z.y/r); return cos(kr)+a*z.x; }
/* seconds since the front passed a place r metres from the centre */
float s_since(int i, float r){ return (1.0-r/max(uAt[i].w,0.05))*uSt[i].w; }
/* it leaps up, stands, sinks back */
float s_env(float tau, float stand){ float a=smoothstep(0.0,0.14,tau), o=1.0+0.55*exp(-tau*4.0)*sin(min(tau,1.2)*15.0); return a*o*(1.0-smoothstep(stand,stand+3.0,tau)); }
${F.def === 'GRASS' ? /* glsl */ `/* a rose lying in the grass: whorls of 5, 5, 10 and 10 petals, each turned by half a petal, the inner ones on top of the outer ones. x = metres to the rim of the petal that lies on top, y = 1 inside it, z = 0 at its foot .. 1 at its tip */
vec3 s_petal(vec2 p, float r){ vec2 e=p/r; float a=atan(e.y*RO.x-e.x*RO.y,dot(e,RO)), R0=0.0; for(int j=0;j<4;j++){ vec3 W=j==0?${vec3(WHORLS[0])}:j==1?${vec3(WHORLS[1])}:j==2?${vec3(WHORLS[2])}:${vec3(WHORLS[3])}; float R1=W.x*UU, t=a*W.y+W.z*1.5707963; t=abs(t-3.1415927*floor(t/3.1415927+0.5)); float x=min(r/R1,0.9995), c=pow(x,1.613), F=acos(c)-t, fr=1.613*c/(x*R1*sqrt(max(1.0-c*c,1e-4))), d=F>0.0?F/sqrt(fr*fr+l_sq(W.y/r)):F*r/W.y; if(r>R1) d=-length(vec2(r-R1,r*t/W.y)); if(d>-0.5*UU) return vec3(abs(d),smoothstep(0.0,0.5*UU,d),clamp((r-R0*0.75)/(R1-R0*0.75),0.0,1.0)); R0=R1; } return vec3(9.0,0.0,0.0); }` : ''}
`;

export class Song {
  readonly mesh: THREE.Mesh; readonly objs: THREE.Mesh[] = []; readonly F: Figure; private at = Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 0)); private st = Array.from({ length: N }, () => new THREE.Vector4(0, -100, 2.5, 0)); private ro = Array.from({ length: N }, () => new THREE.Vector4(1, 0, 0, 0)); private v = [0, 0, 0]; private off = [0, 0, 0]; private plane = new THREE.Vector4(0, 1, 0, 0);
  private held = false; /** the heart of the world sings, not he: no breath is held */ private deep = false; private dim = { value: 0 }; private ring = { value: 1 }; private pic = { value: null as THREE.Texture | null }; private rosette: Rosette | null = null;
  constructor(private ctx: Ctx, private realm: Realm) {
    const F = (this.F = FIGURES[realm.id] ?? OTHER), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const gb = (i: number) => ({ get value() { return (ctx.pipeline as any)?.gbuf?.textures?.[i] ?? null; }, set value(_v: any) {} });
    const U = { ...himUniforms(ctx), tLinC: depthUniform(ctx), tLit: gb(0), tNrm: gb(1), tAlb: gb(2), tPic: this.pic, uAt: { value: this.at }, uSt: { value: this.st }, uRo: { value: this.ro }, uPl: { value: this.plane }, uTn: { value: new THREE.Vector3(...F.tone) }, uDim: this.dim, uRing: this.ring, uFoot: { value: Math.min(0.45, (realm.physics.hover ?? 0.6) * 0.6) } };
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'fxSong', blend: 'premul', depthTest: false, defines: { [F.def]: '' }, uniforms: U, vertex: 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }', fragment: /* glsl */ `${T_GLSL}${HIM}
      uniform highp sampler2D tLinC; uniform sampler2D tLit,tNrm,tAlb,tPic; uniform vec4 uPl; uniform vec3 uTn; uniform float uDim,uFoot,uRing;
      ${figureGLSL(F)}
      #if defined(SAND)||defined(ICE)
        #define NS 20
      #else
        #define NS 11
      #endif
      float gS, gB, gFar; int gI;
      /* height of the ground above where it lay, and its slope, at p (from the centre) */
      #ifdef ICE
        /* density: waves of it, never drawn with a compass */ float s_ice(vec2 p, out float pile){ vec2 c=uAt[gI].xz, w=(l_n2((p+c)*0.045/UU,0.0).rg-0.5)*1.5*UU+(l_n2((p+c)*0.16/UU,0.0).rg-0.5)*0.7*UU, q=p+w; float r=length(q)+1e-3, a=r/UU; vec2 e=q/r, z=c_pow(vec2(dot(e,RO),e.y*RO.x-e.x*RO.y)), z2=c_m(z,z), z4=c_m(z2,z2), z8=c_m(z4,z4);
          /* seven spokes; further out, where they would stand too far apart, each parts in two, and again, like the leads of a rose window; a ring every seven metres */ float x=mix(z.x,z2.x,smoothstep(9.0,12.0,a)); x=mix(x,z4.x,smoothstep(19.0,24.0,a)); x=mix(x,z8.x,smoothstep(38.0,47.0,a)); float sp=smoothstep(-0.15,0.85,x)*smoothstep(1.0,3.5,a), b=0.5+0.5*cos(0.8976*(a-5.6)), rg=b*b*b*smoothstep(1.5,4.0,a)+exp(-a*a*0.30); pile=sp*rg; return sp*0.78+rg*0.62+pile*0.55; }
        float s_grain(vec2 w){ vec4 a=l_n2(w*0.55/UU,0.0), b=l_n2(w*2.3/UU,0.0); return 0.45+1.0*a.g+0.75*b.g*b.g; }
      #endif
      float s_h(vec2 p, out vec2 g){ float r=length(p)+1e-3; float R=uAt[gI].w, tau=s_since(gI,r), k=s_env(tau,gS)*gFar*smoothstep(0.35*UU,1.3*UU,r); vec2 e=p/r, d; float u=s_fig(p,r,d); float h;
        #if defined(SKIN)||defined(SEA)
          /* a skin of water: it stands, and breathes a little where it stands */ float m=HH*0.55*k*(0.86+0.14*gB); h=u*m; g=d*m;
        #else
          /* sand gathers where nothing moves, and lies there as sharp as a dune: steep at the crest, running out at the foot */ float G=sqrt(dot(d,d)+0.05*KK*KK), q=abs(u)/G, w=RW*(0.85+0.30*l_n2((p+uAt[gI].xz)*0.13,0.0).r), m=HH*k*(0.72+0.56*l_n2((p+uAt[gI].xz)*0.047,0.0).g); h=m*exp(-q/w); g=-d/G*sign(u)*(h/w)*smoothstep(0.0,0.03,q);
        #endif
        /* the front itself: one wave, as long as he is tall */ float x=(r-R+0.9*UU)/(0.62*UU), c=exp(-x*x)*gFar*HH*(0.9+0.5*exp(-R/(9.0*UU)))*step(0.05,R); h+=c; g-=e*c*2.0*x/(0.62*UU); return h; }
      vec3 s_wp(vec2 u){ float zz=textureLod(tLinC,u,0.0).r; return (uInvView*vec4(l_viewFromLin(u,min(zz,4.0e3),uProjInv),1.0)).xyz; }
      /* the finished picture where a point of the ground was seen; if something stands before it, the picture here */
      vec3 s_pic(sampler2D T, vec3 X, vec2 uv0){ vec4 q=uViewProjJ*vec4(X,1.0); vec2 u=q.xy/max(q.w,1e-3)*0.5+0.5; vec2 m=min(u,1.0-u); float ok=step(0.0,min(m.x,m.y))*step(0.1,q.w); float z=textureLod(tLinC,clamp(u,0.001,0.999),0.0).r; ok*=step(abs(z-q.w),0.35*UU+0.05*q.w); return min(textureLod(T,mix(uv0,u,ok),0.0).rgb,vec3(60.0)); }
      void main(){ vec2 uv=gl_FragCoord.xy/uRes; ivec2 ip=ivec2(gl_FragCoord.xy); float z=texelFetch(tLinC,ip,0).r; vec3 rd=l_rayDir(uv,uInvViewProj,uCam), P=(uInvView*vec4(l_viewFromLin(uv,min(z,4.0e3),uProjInv),1.0)).xyz; bool sky=z>9e8, sheet=false, deck=!sky&&z<60.0&&w_deck(P); float dist=sky?1e9:distance(P,uCam);
        #ifdef ICE
          /* the sheet of the ring is not in the depth: it is the plane under his board */ float den=dot(rd,uPl.xyz); if(den<-1e-3){ float tp=(uPl.w-dot(uCam,uPl.xyz))/den; if(tp>0.0&&tp<dist+2.5&&tp<1600.0&&!deck&&!w_cloth(P)){ dist=tp; P=uCam+rd*tp; sky=false; sheet=true; } }
        #endif
        vec3 G=cross(dFdx(P),dFdy(P)); { float l=length(G); G=l>1e-12?G/l:vec3(0.0,1.0,0.0); if(G.y<0.0) G=-G; }
        gI=-1; float q=1e9; if(!sky) for(int i=0;i<S_N;i++) if(uSt[i].x>0.0){ float d=distance(P,uAt[i].xyz); if(d<uAt[i].w+1.6*uSt[i].x){ gI=i; q=d; break; } } UU=uSt[max(gI,0)].x; RO=uRo[max(gI,0)].xy;
        float dim=sky||distance(P,uAt[0].xyz)>uAt[0].w?uDim:uDim*0.25; if(gI<0){ if(dim<0.004) discard; gl_FragColor=vec4(0.0,0.0,0.0,dim); return; }
        vec3 V=-rd, n=l_octDec(texelFetch(tNrm,ip,0).xy); vec4 a4=texelFetch(tAlb,ip,0); vec3 alb=a4.rgb*a4.rgb; vec3 here=min(texelFetch(tPic,ip,0).rgb,vec3(60.0)); vec3 C=uAt[gI].xyz; float R=uAt[gI].w; gS=uSt[gI].z; gB=sin(uTime*11.0);
        /* he himself, his board and his cloak are not ground */ vec3 me=P-uPlayer; float sp=length(uPlayerVel.xz); vec2 bk=sp>1.0?-uPlayerVel.xz/sp:vec2(0.0); float al=clamp(dot(me.xz,bk),0.0,5.5); bool him=w_cloth(P)||(length(me.xz-bk*al)<1.7+0.10*al&&me.y>-uFoot);
        #if defined(SAND)
          /* downhill the sand behind him stands higher than his feet: sand is light and warm, he is dark */ if(l_max3(alb)>0.20&&alb.r>alb.b*1.30&&n.y>0.5) him=false;
        #elif defined(GRASS)
          /* blades are greener than they are blue and never as red as gold; cloth is neither */ if(alb.g>alb.b*1.22&&alb.g>alb.r*0.72&&l_max3(alb)>0.03) him=false;
        #endif
        if(deck) him=true; if(sheet) him=false; /* where the sheet is seen he does not stand before it */
        bool gnd=!him;
        #if defined(SKIN)
          gnd=gnd&&n.y>0.80&&G.y>0.9&&P.y<0.25; G=vec3(0.0,1.0,0.0);
        #elif defined(SEA)
          gnd=abs(alb.b-alb.r-0.015)<0.009&&alb.r>0.014&&n.y>0.3; G=vec3(0.0,1.0,0.0);
        #elif defined(SAND)
          if(!sky){ /* the slope over a wider step: the dune is made of triangles, its look must not be */ vec2 a=vec2(14.0,0.0)/uRes, b=vec2(0.0,5.0)/uRes; vec3 p0=s_wp(uv+a)-s_wp(uv-a), p1=s_wp(uv+b)-s_wp(uv-b), g1=cross(p0,p1); float l=length(g1); if(l>1e-9&&length(p0)<0.25*dist+0.5&&length(p1)<0.9*dist+0.5){ g1/=l; if(g1.y<0.0) g1=-g1; G=normalize(g1+n*0.7); } else G=n; }
          gnd=gnd&&n.y>0.55&&G.y>0.6;
        #elif defined(ICE)
          /* powder, grains and stones alike: whatever lies lower than he is tall belongs to the ring and goes with it */ if(sheet){ n=uPl.xyz; G=n; } else { gnd=gnd&&abs(dot(P,uPl.xyz)-uPl.w)<2.0*uSt[gI].x+0.02*dist; G=uPl.xyz; }
        #elif defined(GRASS)
          gnd=gnd&&P.y<uPlayer.y+2.0&&dist<170.0; /* the meadow is not a plane */
        #else
          gnd=false;
        #endif
        vec3 o=vec3(0.0); float cover=0.0; vec2 p=P.xz-C.xz; float r=length(p), px=2.0*uCamNF.z/uRes.y*dist;
        if(gnd){ /* ---------------------------------------------------------------- the ground */
          float asc=max(dot(V,G),0.02)/G.y, fs=px/max(dot(V,G),0.03); gFar=smoothstep(2.6,0.9,fs*KK)*smoothstep(95.0*UU,45.0*UU,r);
          #if defined(ICE)
            /* no line anywhere: the ice itself gathers, in seven broad spokes and three rings; between them the ring is swept bare */ float tau=s_since(gI,r), k=s_env(tau,gS)*gFar*smoothstep(0.0,3.2*UU,R-r), fr=exp(-l_sq((r-R+2.4*UU)/(2.0*UU)))*gFar; vec3 S=uSunDir; float pile, D=s_ice(p,pile), D2=s_ice(p-S.xz/max(length(S.xz),1e-3)*0.75*UU,pile); pile=s_grain(P.xz);
            float lum=l_luma(here)+l_luma(textureLod(tPic,uv+vec2(3.0,0.0)/uRes,0.0).rgb)+l_luma(textureLod(tPic,uv-vec2(3.0,0.0)/uRes,0.0).rgb)+l_luma(textureLod(tPic,uv+vec2(0.0,3.0)/uRes,0.0).rgb)+l_luma(textureLod(tPic,uv-vec2(0.0,3.0)/uRes,0.0).rgb), ring=max(smoothstep(0.02,0.16,lum),sheet?uRing:1.0); /* only where there is ring: from high above its picture tells, riding on it everything is ring, black ice too */
            k=min(k,1.15)*ring; float amt=0.07+1.18*D*mix(1.0,pile,smoothstep(0.2,0.9,D)), lit=clamp(1.0+1.1*(D-D2),0.35,1.9); float kk=min(k,1.0); vec3 c=here*mix(1.0,min(amt,1.25)*lit,kk); /* frost in heaps: it covers the black ice, warm where the disc strikes it */ float heap=clamp(D*(0.55+0.55*pile)-0.42,0.0,1.0); vec3 fro=vec3(1.0,0.53,0.18)*clamp(l_max3(uSunCol)*0.100,0.24,0.85)*lit*(0.25+0.50*pile*pile); c=mix(c,max(fro,c),heap*0.85*kk); c*=1.0+fr*ring*0.7; o=c; cover=1.0;
          #elif defined(GRASS)
            vec3 pt=s_petal(p,r+1e-3); float tau=s_since(gI,r), k=min(s_env(tau,gS),1.15)*gFar*smoothstep(0.5,1.5,r), rim=exp(-l_sq(pt.x/(0.28+0.35*min(fs,1.2)))), in1=pt.y*(1.0-rim), fr=exp(-l_sq((r-R+0.9)/0.9))*gFar; float L=l_luma(here), E=clamp(l_max3(uSunCol)*0.045,0.045,0.26), bl=clamp(0.45+5.5*l_max3(alb),0.5,1.6)*(0.75+0.5*l_hash12(floor(P.xz*23.0)));
            /* the blades lie down in the petals and mirror the evening, more towards the tip, and the foot of every petal lies in the shade of the one on top of it; along the rim they show their pale undersides; between the petals the meadow is dark */ float gr=mix(0.10,1.45,pt.z*pt.z*(3.0-2.0*pt.z)); vec3 al=alb/max(l_max3(alb),0.02); vec3 c=here*(1.0-k*(0.45*(1.0-in1)*(1.0-rim)+0.35*in1*(1.0-pt.z))); c+=(al*0.55+0.45)*vec3(0.88,0.82,0.42)*(E*0.62+L*1.1)*bl*gr*in1*k; float fl=smoothstep(0.26,0.40,l_max3(alb)); c=mix(c,here,fl); c=mix(c,mix(vec3(0.86,0.90,0.46),al,0.30)*(E*1.45+L*1.5)*bl,min(rim*k*0.88,0.90)*(1.0-fl)); c*=1.0+fr*1.3; c+=(al*0.6+0.4)*uTn*fr*E*0.5; o=c; cover=1.0;
          #else
            vec2 g; float top=HH*(1.12+1.0*exp(-l_sq((r-R+0.9*UU)/(2.2*UU))))*gFar, tA=min(top/asc,
            #if defined(SKIN)||defined(SEA)
              5.0
            #else
              3.4
            #endif
            *UU), lo=
            #if defined(SKIN)||defined(SEA)
              -0.8;
            #else
              0.0;
            #endif
            /* from the lens down: where does the look meet the ground as it stands now? */ float ta=tA, tb=tA, hit=0.0; bool got=false; float jt=l_blue(gl_FragCoord.xy,uFrame).x; for(int i=0;i<NS;i++){ float t=mix(tA,tA*lo,(float(i)+jt)/float(NS)); if(asc*t<s_h(p+V.xz*t,g)){ ta=t; got=true; break; } tb=t; } if(!got) ta=tA*lo; for(int i=0;i<4;i++){ float m=0.5*(ta+tb); if(asc*m<s_h(p+V.xz*m,g)) ta=m; else tb=m; } hit=ta;
            vec3 X=P+V*hit; vec2 pp=X.xz-C.xz; float h=s_h(pp,g); vec3 Xg=X-vec3(0.0,h,0.0); float rr=length(pp)+1e-3, tau=s_since(gI,rr), k=s_env(tau,gS)*gFar, fr=exp(-l_sq((rr-R+0.9*UU)/(0.62*UU)))*gFar; vec2 d; float u=s_fig(pp,rr,d); vec3 N1=normalize(vec3(n.x-g.x*n.y,n.y,n.z-g.y*n.y)), base=
            #if defined(SKIN)||defined(SEA)
              s_pic(tPic,Xg,uv);
            #else
              here; /* sand is sand: its colour may stay where it is, only its light moves */
            #endif
            vec3 S=uSunDir;
            #if defined(SKIN)||defined(SEA)
              /* the mirror image that this slope shows lies elsewhere on the flat floor: fetch it there */ vec3 Nw=normalize(vec3(-g.x,1.0,-g.y)), Rv=reflect(rd,Nw); vec3 dr=normalize(mix(rd,vec3(Rv.x,-max(Rv.y,0.03),Rv.z),
              #ifdef SEA
                0.55
              #else
                0.42
              #endif
              )); dr.y=min(dr.y,-0.012); vec3 Xr=uCam+dr*min((uCam.y-Xg.y)/(-dr.y),900.0); vec3 rf=s_pic(tLit,Xr,uv); float foc=u/(1.0+AA), F=0.04+0.96*pow(1.0-max(dot(Nw,V),0.0),5.0);
              #ifdef SEA
                vec3 c=mix(base,rf,0.94); /* the moon on every crest */ vec3 hv=normalize(S+V); c+=uSunCol*pow(max(dot(Nw,hv),0.0),420.0)*3.0*k; /* and under every crest what lives in the water wakes */ vec4 cl4=l_n2((pp+C.xz)*0.11+vec2(0.0,uTime*0.015),0.0); float cr=max(foc,0.0)*smoothstep(0.6,2.6,rr), body=cr*cr*cr*(0.25+1.6*cl4.g), net=exp(-abs(u)/0.10); vec3 life=vec3(0.0); for(int i=0;i<2;i++){ float sc=i==0?3.3:7.1; vec2 cl=(pp+C.xz)*sc, id=floor(cl); vec2 h2=l_hash22(id+float(i)*19.0), ee=(cl-id-0.15-0.7*h2)/sc; float pr=max(px*0.95,0.010), tw=0.15+0.85*pow(0.5+0.5*sin(uTime*(3.0+5.0*h2.x)+h2.y*40.0),4.0); life+=mix(vec3(0.10,0.75,1.0),vec3(0.65,0.98,0.92),h2.y*h2.y)*exp(-dot(ee,ee)/(pr*pr))*min(1.0,l_sq(0.020/pr))*tw*step(0.30+0.5*(1.0-cl4.r),h2.x)*(0.3+1.7*h2.y); } c+=mix(vec3(0.003,0.060,0.22),vec3(0.02,0.40,0.58),body)*(body*0.60+0.16*net)*(1.0-F)*k+life*(body*1.3+net*0.9+0.05+fr*1.5)*(k+fr)*7.0; c*=1.0+fr*0.8;
              #else
                /* a buckled skin gathers light where it is hollow towards it and starves it beside */ float net=exp(-abs(u)/0.13); vec3 c=mix(base,rf,0.70); c*=max(1.0+min(k,1.2)*(0.55*foc+2.3*net-0.42),0.2)+fr*1.5; vec3 hv=normalize(S+V); c+=uSunCol*(F*0.9+0.03)*pow(max(dot(Nw,hv),0.0),180.0)*k;
              #endif
              o=c; cover=1.0;
            #else
              /* light and shadow, again */ float sh=1.0, sy=S.y-dot(S.xz,-G.xz/G.y), hs=h; vec2 sd=S.xz; float sl=length(sd)+1e-3; sd/=sl; sy=max(sy/sl,0.52); vec2 gg; for(int i=1;i<=7;i++){ float s=(float(i)-0.6+0.4*jt)*0.20*UU; sh=min(sh,1.0-smoothstep(-0.005,0.030,(s_h(pp+sd*s,gg)-hs-sy*s)/UU)); }
              float a0=max(dot(n,S),0.0), a1=max(dot(N1,S),0.0)*sh, ls=l_max3(uSunCol); vec3 amb=vec3(0.15,0.16,0.19)*ls;
              /* the light goes round every ridge: one side lit, one shaded, and the sharp edge between them stands in the sun */ float w0=l_sq(dot(n,S)*0.5+0.5), w1=l_sq(max(dot(N1,S)*0.5+0.5,0.0))*mix(1.0,0.45+0.55*sh,0.75), am=0.045; float ra=(w1+am)/(w0+am); ra=ra>1.0?1.0+(ra-1.0)/(1.0+0.38*(ra-1.0)):ra; vec3 tint=mix(vec3(0.86,0.62,0.52),vec3(1.0),smoothstep(0.15,0.9,ra)); vec3 c=here*mix(vec3(1.0),ra*tint,min(k*1.3+fr,1.0)); float e1=smoothstep(0.80,0.97,h/(HH*max(k,0.2)))*min(k,1.0); c+=(here*0.7+alb*uSunCol*0.10)*vec3(1.0,0.76,0.44)*e1*(0.45+1.1*pow(max(dot(rd,S),0.0),2.0)); float gr=l_hash12(floor(pp*58.0)); c*=1.0+(0.12*(gr-0.5)+0.6*step(0.985,gr))*min(h/HH*3.0,1.0)*smoothstep(0.05,0.015,px); c*=1.0+fr*0.35;
              o=c; cover=1.0;
            #endif
          #endif
        } else { /* ---------------------------------------------------------- what stands on it: a thin shell of light passes over it, in its own colour */
          vec3 d=(C-P)/max(q,0.05); float x=R-q, tau=s_since(gI,q), far=exp(-q/(120.0*UU)), band=smoothstep(-0.35*UU,0.10*UU,x)*exp(-max(x,0.0)/(1.15*UU)), rest=step(0.0,x)*exp(-tau*2.2); float L=l_luma(here), ls=clamp(l_max3(uSunCol)*0.35,0.35,2.2);
          vec3 own=alb/max(l_max3(alb),0.03)*(l_max3(alb)*0.9+0.05); float face=max(dot(n,d),0.0); o=own*(face*(band*2.6+rest*0.30)+band*0.25)*far*ls+here*band*0.9*far; /* stone stays stone: warm grey and gold, never more than a stop */ 
          #ifdef SKIN
            o=min(l_luma(o),L*1.0+0.010)*mix(vec3(1.0,0.84,0.62),here/max(L,1e-3),0.45);
          #else
            o=min(o,here*1.2+own*0.5);
          #endif
          if(him) o*=0.22;
          /* glass and whatever shines by itself answers with its own light, pane by pane */ float mx=l_max3(here), sat=(mx-min(here.r,min(here.g,here.b)))/max(mx,1e-3), em=smoothstep(0.10,0.5,mx)*smoothstep(0.35,0.75,sat)*smoothstep(0.35,0.05,l_max3(alb)*0.0+abs(n.y)); vec3 cell=floor(P*2.2/UU+0.01); float ph=l_hash13(cell), t1=tau-ph*0.45, on=smoothstep(0.0,0.10,t1)*(0.35+0.65*exp(-max(t1,0.0)*1.1))*(1.0-smoothstep(gS,gS+3.0,tau)); o+=here*em*on*(1.1+2.2*ph)*far*(him?0.0:1.0);
        }
        /* outside the front the picture still holds its breath */ o*=1.0-dim*cover; gl_FragColor=vec4(max(o,0.0),max(cover,dim)); }` }));
    this.mesh.onBeforeRender = (r) => { /* the picture as it stands, before the ground moves */ const rt = r.getRenderTarget(); if (!rt) return; let t = this.pic.value as THREE.FramebufferTexture | null; if (!t || t.image.width !== rt.width || t.image.height !== rt.height) { t?.dispose(); t = new THREE.FramebufferTexture(rt.width, rt.height); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; this.pic.value = t; } r.copyFramebufferToTexture(t); };
    this.flare(); this.grains(U); if (this.flares) this.objs.push(this.flares); this.objs.push(this.mesh); this.mesh.renderOrder = 400; for (const o of this.objs) { o.frustumCulled = false; o.visible = false; } this.mesh.name = 'fxSong'; if (realm.id === 'garden') this.rosette = new Rosette(ctx, realm, F, { uAt: U.uAt, uSt: U.uSt, uRo: U.uRo });
  }
  /** grains leap when the front passes and hop along the lines as long as the tone stands */
  private grains(U: Record<string, { value: any }>) {
    const F = this.F, lv = this.ctx.quality.level, n = Math.round(F.grains[0] * (lv >= 2 ? 1 : lv === 1 ? 0.6 : 0.35)); if (!n) return; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const R = new Float32Array(n * 4); let s = 4711; for (let i = 0; i < R.length; i++) R[i] = (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff; g.setAttribute('iR', new THREE.InstancedBufferAttribute(R, 4)); g.instanceCount = n;
    const m = new THREE.Mesh(g, fxMaterial(this.ctx.U, { name: 'fxGrains', blend: 'premul', defines: { [F.def]: '' }, uniforms: U, vertex: /* glsl */ `${T_GLSL}${figureGLSL(F)}
      attribute vec4 iR; uniform highp sampler2D tLinC; uniform vec4 uPl; uniform vec3 uTn; varying vec4 vC; varying vec2 vQ;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vC=vec4(0.0); vQ=position.xy; vec4 S=uSt[0]; float R=uAt[0].w; if(S.x<0.004||R<0.3) return; UU=S.x; RO=uRo[0].xy; float r=(0.9+25.0*pow(iR.x,0.72))*UU, an=iR.y*6.28318; vec2 p=r*vec2(cos(an),sin(an)), g; for(int i=0;i<4;i++){ float u=s_fig(p,length(p)+1e-3,g); p-=u*g/(dot(g,g)+0.10*KK*KK); } p+=(iR.zw-0.5)*0.22*UU; r=length(p); float tau=s_since(0,r); if(tau<0.0||tau>S.z+2.0) return; float k=s_env(tau,S.z);
        vec2 w=p+uAt[0].xz; float y=(uPl.w-uPl.x*w.x-uPl.z*w.y)/max(uPl.y,0.3);
        #ifdef SAND
          /* the dune is not a plane: ask the depth where the ground is */ for(int i=0;i<3;i++){ vec4 q=uViewProjJ*vec4(w.x,y,w.y,1.0); if(q.w<0.3) return; vec2 uv=q.xy/q.w*0.5+0.5; if(min(min(uv.x,uv.y),min(1.0-uv.x,1.0-uv.y))<0.0) return; float z=textureLod(tLinC,uv,0.0).r; vec3 X=(uInvView*vec4(l_viewFromLin(uv,min(z,4.0e3),uProjInv),1.0)).xyz; if(length(X.xz-w)<4.0) y=mix(y,X.y,0.85); }
        #endif
        /* one leap with the front, then small hops, each grain in its own time */ float per=0.30+0.34*iR.z, life=fract(tau/per+iR.w), first=exp(-tau*2.6), hop=4.0*life*(1.0-life), up=UU*(${f(F.grains[2])}*first*(0.25+0.75*iR.z*iR.w*2.0)+0.13*iR.w)*hop*k+HH*k*0.6; vec3 X=vec3(w.x,y+up,w.y); X.xz+=p/r*first*hop*0.35*UU;
        vec4 q=uViewProjJ*vec4(X,1.0); if(q.w<0.5) return; float dc=distance(X,uCam), pm=t_ppm(q.w), dpr=clamp(uRes.y/720.0,0.6,2.4), pr=${f(F.grains[1])}*UU*(0.6+1.1*iR.z*iR.z)*pm, mr=0.95*dpr, rr=clamp(pr,mr,4.0*dpr), en=pow(min(1.0,pr/mr),0.8), tw=0.4+0.6*pow(0.5+0.5*sin(uTime*(6.0+9.0*iR.z)+iR.w*61.0),2.0); vec3 me=X-uPlayer; float kk=en*tw*k*smoothstep(0.02,0.2,hop+first)*smoothstep(1.2,3.5,dc)*smoothstep(0.35,1.1,length(me-vec3(0.0,0.6,0.0))); if(kk<0.01) return;
        #ifdef SAND
          /* sand, not snow: as warm as the crest it leaves, lit from behind */ vec3 c=vec3(1.0,0.56,0.22)*(0.10+0.42*pow(max(dot(normalize(X-uCam),uSunDir),0.0),2.0))*min(l_max3(uSunCol),3.0); vC=vec4(c*kk,kk*0.85);
        #else
          vC=vec4(mix(uTn,vec3(1.0,0.95,0.88),0.25+0.4*tw)*kk*2.6,0.0);
        #endif
        q.xy+=position.xy*rr*2.0*2.0/uRes*q.w; gl_Position=q; }`, fragment: 'varying vec4 vC; varying vec2 vQ; void main(){ gl_FragColor=vC*exp(-dot(vQ,vQ)*4.2); }' })); m.renderOrder = 410; m.name = 'fxGrains'; this.objs.push(m);
  }
  /** every candle of the world stands up when a ring passes it, and sinks back within a breath */
  flares: THREE.Mesh | null = null;
  private flare() {
    const src = this.realm.fx.getObjectByName('flames') as THREE.Mesh | undefined, sg = src?.geometry as THREE.InstancedBufferGeometry | undefined, iC = sg?.attributes?.iC as THREE.InstancedBufferAttribute | undefined, iD = sg?.attributes?.iD as THREE.InstancedBufferAttribute | undefined; if (!iC || iC.itemSize !== 4 || !iD || iD.itemSize !== 4) return;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iC', iC.clone()); g.setAttribute('iD', iD.clone()); g.instanceCount = iC.count;
    this.flares = new THREE.Mesh(g, fxMaterial(this.ctx.U, { name: 'fxFlare', uniforms: { uAt: { value: this.at }, uSt: { value: this.st } }, vertex: /* glsl */ `${T_GLSL} attribute vec4 iC,iD; uniform vec4 uAt[${N}],uSt[${N}]; varying vec4 vF; varying vec2 vQ;
      void main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vF=vec4(0.0); vQ=vec2(0.0); if(iD.z>4.5) return; vec3 b=iC.xyz; float k=0.0; for(int i=0;i<${N};i++){ vec4 S=uSt[i]; float q=distance(b,uAt[i].xyz), s=uAt[i].w-q; if(S.x<0.004||s<0.0) continue; float tau=(1.0-q/max(uAt[i].w,0.1))*S.w; k=max(k,smoothstep(0.0,0.10,tau)*(0.30+0.70*exp(-tau*1.6))*smoothstep(S.z+3.0,S.z,tau)); } if(k<0.02) return;
        float n=fract(iD.y*7.31+0.13), H=(0.22+0.34*n)*k, W=0.060+0.055*k; vec4 g=uViewProjJ*vec4(b+vec3(0.0,H*0.55,0.0),1.0); if(g.w<0.4) return; float pm=t_ppm(g.w); vec2 r=max(vec2(W,H)*pm,vec2(1.3,1.8)); r*=2.6; vF=vec4(k,min(1.0,H*pm/1.8),iD.y,H); vQ=position.xy; g.xy+=vec2(position.x*r.x+position.y*r.y*0.10*sin(uTime*9.0+iD.y*40.0)*k,position.y*r.y)*2.0/uRes*g.w; gl_Position=g; }`,
      fragment: /* glsl */ `varying vec4 vF; varying vec2 vQ; void main(){ vec2 p=vQ*2.6; float y=p.y*0.5+0.5, w=mix(0.95,0.10,smoothstep(0.0,1.05,y))*smoothstep(-0.12,0.22,y); float body=exp(-l_sq(p.x/max(w,0.05))*1.6)*smoothstep(1.35,0.7,y)*smoothstep(-0.10,0.12,y); float halo=exp(-dot(p*vec2(0.62,0.80),p*vec2(0.62,0.80))*0.85)*smoothstep(2.6,1.7,length(p)); gl_FragColor=vec4((mix(vec3(1.0,0.40,0.08),vec3(1.0,0.82,0.50),body)*body*6.5+vec3(1.0,0.46,0.12)*halo*0.55)*vF.x*vF.y,0.0); }` }));
    this.flares.frustumCulled = false; this.flares.renderOrder = 29; this.flares.name = 'fxFlare'; this.flares.visible = false;
  }
  /** is the note still being held? the event only says that it began */
  private holding() { const i = this.ctx.input as any; try { return !!(i.keys?.has?.('KeyF') || i.keys?.has?.('Enter') || (i.device === 'mouse' && i.lmb > 0) || i.zones?.some?.((z: any) => z.on && z.id === 'sing') || i.singHeld); } catch { return false; } }
  /** he sings; or, at the hour of an awakening, the heart of a world does, and that is heard everywhere */
  born(from?: THREE.Vector3) {
    const p = this.ctx.player, u = this.F.u, at = this.at, st = this.st; for (let i = N - 1; i > 0; i--) { at[i].copy(at[i - 1]); st[i].copy(st[i - 1]); this.ro[i].copy(this.ro[i - 1]); this.v[i] = this.v[i - 1]; this.off[i] = this.off[i - 1]; }
    let sc = u, t0 = false, fast = 0, l0 = 0; if (from) at[0].set(from.x, from.y, from.z, 0); else { /* he rides into the middle of his own figure; high above the ground it opens where his flight points, and as large as the distance */
      const x0 = p.pos.x, z0 = p.pos.z, sp = Math.hypot(p.vel.x, p.vel.z), fl = Math.hypot(p.fwd.x, p.fwd.z) || 1, dx = sp > 1 ? p.vel.x / sp : p.fwd.x / fl, dz = sp > 1 ? p.vel.z / sp : p.fwd.z / fl, v = new THREE.Vector3(); /* who rides faster than the wave runs has it run faster, or the figure would stand behind him */ { const f1 = THREE.MathUtils.smoothstep(sp, 40, 90); fast = sp * 0.62 * f1; l0 = sp * 0.28 * f1; } const l = Math.min(sp * 0.42, 13 * u) + l0; this.ro[0].set(dx, dz, 0, 0); const g0 = this.realm.ground(v.set(x0, p.pos.y, z0));
      let cx = x0 + dx * l, cz = z0 + dz * l, far = false;
      if (g0 && p.pos.y - g0.y > 9 * u) { /* from high up: where the eye meets the ground, a little below the middle of the picture. A ring has gaps: there the last height is good enough */ far = t0 = true; let gy = g0.y; const n = g0.n.clone(), c = this.ctx.camera as THREE.PerspectiveCamera, o = c.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(0, -0.46, 0.5).unproject(c).sub(o).normalize(), /* as he will see it in half a second */ w0 = o.addScaledVector(p.vel, 0.55), w = new THREE.Vector3(); let t = 20 * u; for (let k = 0; k < 70; k++) { v.copy(w0).addScaledVector(d, t); const g = this.realm.ground(w.set(v.x, Math.min(v.y, gy + 100 * u), v.z)); if (g) { gy = g.y; n.copy(g.n); } if (v.y <= gy || t > 900 * u) break; t += Math.max(3 * u, (v.y - gy) * 0.6); }
        cx = v.x; cz = v.z; sc = Math.max(sc, t / 44); this.plane.set(n.x, n.y, n.z, n.x * cx + n.y * gy + n.z * cz); at[0].set(cx, gy, cz, 0); }
      if (!far) { at[0].set(cx, p.pos.y, cz, 0); const g = this.realm.ground(new THREE.Vector3(cx, p.pos.y, cz)); if (g) { this.plane.set(g.n.x, g.n.y, g.n.z, g.n.x * cx + g.n.y * g.y + g.n.z * cz); at[0].y = g.y + (this.realm.id === 'deep' ? 0 : 1); } else at[0].y = p.pos.y + p.vel.y * l * 0.5; } }
    this.v[0] = (from ? 60 : 30) * sc + fast; this.off[0] = t0 ? 6.5 * sc : fast * 0.25; this.ring.value = t0 ? 0 : 1; st[0].set(sc, this.ctx.U.uTime.value, 2.5, 0); this.held = !from; this.deep = !!from; for (const o of this.objs) o.visible = true; this.rosette?.born();
  }
  update(dt: number) {
    const now = this.ctx.U.uTime.value, p = this.ctx.player, u = this.F.u; let any = false; if (this.held && !this.holding()) this.held = false;
    /* the ground is taken as the plane under him, wherever he is by now: a ring bends, and the plane of the place where he sang would soon float over his head */ if (this.st[0].x > 0) { const g = this.realm.ground(p.pos); if (g && p.pos.y - g.y < 9 * u) this.plane.set(g.n.x, g.n.y, g.n.z, g.n.x * p.pos.x + g.n.y * g.y + g.n.z * p.pos.z); }
    for (let i = 0; i < N; i++) { const a = this.at[i], s = this.st[i]; if (s.x <= 0) continue; const age = now - s.y, t = Math.max(0, age - BREATH); if (i === 0 && this.held && age > 0.4) s.z += dt; s.w = t; a.w = this.v[i] * t + 6 * s.x * t * t + this.off[i] * Math.min(1, t / 0.12); if (t > s.z + 9 || age < 0) s.x = 0; else any = true; }
    const a = this.st[0].x > 0 ? now - this.st[0].y : 9; this.dim.value = this.deep ? 0 : 0.5 * Math.min(1, Math.max(0, a) / 0.05) * (1 - THREE.MathUtils.smoothstep(a, 0.34, 1.0));
    for (const o of this.objs) o.visible = any; if (!any && this.pic.value) { this.pic.value.dispose(); this.pic.value = null; } this.rosette?.update(any);
  }
  dispose() { this.rosette?.dispose(); this.pic.value?.dispose(); for (const m of this.objs) { m.removeFromParent(); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
