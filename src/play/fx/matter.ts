import type { RealmId } from '../../core/types';

/**
 * What each world does with the light that is written into its ground. The mechanism (way.ts) is the same everywhere:
 * a pixel of the finished ground asks how far it stands from the line and how alight the line is there.
 * Here is only the matter: molten gold in the joints of the cathedral, a crest of sand, plankton under the swell,
 * grass that glows from its roots, a groove in the ice.
 */
export type Matter = 'seams' | 'crest' | 'swell' | 'grass' | 'ice' | 'air';
export interface Kind {
  matter: Matter;
  /** half width of the bright core, how far its light falls to the side (m) */
  core: number; spill: number;
  /** the ground that may be touched: metres below and above the line */
  box: [number, number];
  /** a path that stands higher than this over the ground leaps; below it lies down */
  leap: number;
  /** how large a metre is here: 1 on land, more on the ring */
  scale: number;
  /** how far the light runs ahead: metres at rest, seconds of his speed */
  lead: [number, number];
  /** as far from the path as this he still writes; from here on the path does not know him */
  wide: number; reach: number;
  /** metres between two samples */
  step: number;
  /** the colour of the light where it leaves the ground, and of its spray */
  tone: [number, number, number];
  /** spray: how many, size (m), how high they hop (m) */
  spray: [number, number, number];
}
const LAND = { spill: 3.4, scale: 1, lead: [66, 0.8] as [number, number], wide: 22, reach: 150 };
export const KINDS: Partial<Record<RealmId, Kind>> = {
  nave: { ...LAND, matter: 'seams', lead: [92, 1.7], core: 0.66, box: [0.4, 2.4], leap: 3.4, wide: 9.5, reach: 70, step: 1, tone: [1, 0.55, 0.16], spray: [900, 0.013, 0.8] },
  dunes: { ...LAND, matter: 'crest', core: 0.72, box: [0.9, 1.5], leap: 2.6, step: 1.6, tone: [1, 0.62, 0.22], spray: [2200, 0.010, 0.75] },
  sea: { ...LAND, matter: 'swell', core: 0.17, spill: 1.3, box: [2.4, 2.4], leap: 4.6, reach: 220, step: 1.6, tone: [0.11, 0.47, 0.74], spray: [1400, 0.014, 0.7] },
  garden: { ...LAND, matter: 'grass', core: 0.5, box: [0.5, 1.7], leap: 3.0, reach: 220, lead: [120, 1.2], step: 1.4, tone: [1, 0.74, 0.30], spray: [1200, 0.016, 1.2] },
  deep: { ...LAND, matter: 'ice', core: 0.19, spill: 1.0, box: [0.9, 1.4], leap: 9, scale: 2.4, lead: [170, 0.9], wide: 60, reach: 1500, step: 4, tone: [0.92, 0.66, 0.36], spray: [1100, 0.016, 0.7] },
  eye: { ...LAND, matter: 'air', core: 0.66, box: [1, 1], leap: 0, wide: 12, reach: 420, lead: [90, 0.8], step: 1.5, tone: [1, 0.62, 0.24], spray: [900, 0.02, 1.2] },
  between: { ...LAND, matter: 'air', core: 0.6, box: [1, 1], leap: 0, wide: 14, reach: 900, lead: [150, 0.5], step: 3, tone: [1, 0.70, 0.36], spray: [500, 0.03, 1.4] },
};
export const kindOf = (id: RealmId): Kind => KINDS[id] ?? { ...KINDS.garden!, matter: 'crest', tone: [1, 0.7, 0.3] };

/** shared by all: what a fragment knows about its place on the way */
export const PLACE = /* glsl */ `
struct Q { vec3 P,N,V,G,alb,lit; float s,d,h,fw,fs,px,dist,run,on,hot,live,wid,u,gnd; vec2 X,T; };
float w_ln(float d, float hw, float f){ float w=max(hw,0.55*f); return smoothstep(w+0.6*f,max(w-0.6*f,0.0),d)*min(1.0,hw/(0.55*f+1e-5)); }
/* gold between red heat and white heat */
vec3 w_gold(float k){ k=clamp(k,0.0,1.6); return mix(vec3(0.20,0.040,0.004),vec3(0.98,0.42,0.066),smoothstep(0.0,0.62,k))+vec3(5.0,2.9,0.95)*l_sq(max(k-0.50,0.0))*1.25; }
/* the line as a lamp for whatever stands beside it or rides over it */
vec3 w_spill(Q q, vec3 c, float back){ vec3 r=-vec3(q.X.x*q.d,q.h-0.05*q.u,q.X.y*q.d)/q.u; float r2=dot(r,r); return c*(q.alb+0.012)*max(dot(q.N,r/sqrt(r2+1e-3))*(1.0-back)+back,0.0)*uCore*q.wid/(r2+0.35); }
`;

export const MATTER: Record<Exclude<Matter, 'air'>, string> = {
  /* the floor of the cathedral was broken once and is healed with gold: it runs through the joints and the old cracks */
  seams: /* glsl */ `
    /* the same slabs as src/realms/nave/floor.ts */
    vec2 n_joint(vec2 p){ vec2 sz=vec2(1.5,2.1); float row=floor(p.x/sz.x); float off=(fract(row*0.5)+0.21*(l_hash12(vec2(row,5.0))-0.5))*sz.y; vec2 f=vec2(fract(p.x/sz.x),fract((p.y+off)/sz.y)); return min(f,1.0-f)*sz; }
    /* distance to the nearest crack */
    float n_crack(vec2 p){ vec2 c=floor(p), f=p-c; vec2 m=vec2(0.0); float a=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 r=g+0.12+0.76*l_hash22(c+g)-f; float d=dot(r,r); if(d<a){ a=d; m=r; } } float e=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 r=g+0.12+0.76*l_hash22(c+g)-f; vec2 k=r-m; float l=dot(k,k); if(l>1e-4) e=min(e,dot(0.5*(m+r),k/sqrt(l))); } return e; }
    vec4 matter(Q q){
      vec2 p=q.P.xz; float ad=abs(q.d), w=uCore*q.wid, skin=smoothstep(0.20,0.08,abs(q.h))*smoothstep(0.55,0.8,q.N.y)*q.gnd;
      vec4 fl=l_n2(vec2(q.s*0.029-uTime*0.040,q.d*0.09+0.37),0.0), fs=l_n2(vec2(q.s*0.11-uTime*0.22,q.d*0.27),0.0);
      float bed=w*(0.75+0.8*fl.r), inb=smoothstep(bed*1.45,bed*0.25,ad), nearb=smoothstep(w*3.8,w*0.7,ad);
      vec2 vh=normalize(q.V.xz+1e-5); float nv=max(q.V.y,0.03); vec2 f2=q.px*sqrt(vec2(vh.y*vh.y,vh.x*vh.x)+vh*vh/(nv*nv));
      vec2 jd=n_joint(p); float sw=0.007+0.062*nearb*nearb*(0.40+1.0*fs.r); float jx=w_ln(jd.x,sw,f2.x)*nearb, jz=w_ln(jd.y,sw,f2.y)*nearb*smoothstep(w*3.0,w*1.2,ad);
      /* the slabs of the way are cracked, and every crack is a vein; where veins meet in the middle the metal stands in a pool */
      float det=smoothstep(0.55,0.10,q.fs), cr=0.0, cd=0.25, wc=0.0; if(inb>0.004&&det>0.004&&skin>0.0){ vec2 wp=(l_n2(p*0.31,0.0).rg-0.5)*0.70+(l_n2(p*1.9,0.0).rg-0.5)*0.12; cd=n_crack((p+wp)*vec2(2.5,1.9))/2.2; wc=inb*(0.006+0.026*fs.g*fs.g*2.0); cr=w_ln(cd,wc,max(q.px*1.2,min(q.fs,0.10)*0.5))*smoothstep(0.0,0.22,inb); }
      float far=0.17*inb, gold=max(max(jx,jz),mix(far,cr,det));
      /* metal: it moves slowly under a thin dark skin, burns where it is deep, and mirrors the windows */
      vec4 sk=l_n2(vec2(q.s*0.23-uTime*0.16,q.d*0.9+fs.r*0.4),0.0); float deep1=smoothstep(0.0,0.07,max(wc-cd,sw-min(jd.x,jd.y))), vein=pow(sk.g,3.0); float heat=0.36+0.34*(fs.r-0.3)+0.16*deep1+0.50*vein*(0.3+0.7*deep1)+0.17*q.hot+0.07*q.live; heat=mix(0.60+0.30*(fs.r-0.3)+0.16*q.hot,heat,det); vec3 M=w_gold(heat);
      float F=0.075+0.925*pow(1.0-clamp(q.V.y,0.0,1.0),5.0); vec3 rf=min(q.lit/max(F,0.10),vec3(3.0)); M+=rf*vec3(1.0,0.62,0.20)*0.12;
      /* the stone between the veins: its rims take the light, its hollows keep the dark */
      float e=max(min(cd-wc,min(jd.x,jd.y)-sw),0.0); vec3 st=(q.alb*0.9+0.040)*(exp(-e/0.045)*2.6+0.16)*max(inb,0.6*nearb*nearb)*M*mix(0.6,1.0,det);
      gold*=skin; return vec4(M*gold+st*skin*(1.0-gold)+w_spill(q,vec3(1.0,0.46,0.10)*(2.6+2.6*q.hot),0.06)*(1.0-0.7*inb*skin),gold*0.96); }`,

  /* the sand rises to a crest as sharp as a knife; the light stands in its edge and runs down its flank */
  crest: /* glsl */ `
    float c_mid(float s){ return 0.22*sin(s*0.21)+0.13*sin(s*0.53+1.7); }
    float c_top(float s){ return 0.62+0.12*sin(s*0.17+0.6)+0.06*sin(s*0.71); }
    /* windward a long back, on the lee side the sand slides at its own angle */
    float c_h(float d, float H){ float a=d<0.0?1.0+d/2.1:1.0-d/0.95; a=clamp(a,0.0,1.0); return H*(d<0.0?a*a*(1.35-0.35*a):a*(0.86+0.14*a)); }
    vec4 matter(Q q){
      float up=clamp(q.run/9.0,0.0,1.0); up=up*up*(3.0-2.0*up); float w=q.wid, H=c_top(q.s)*up*w; vec3 V=q.V; float vx=dot(V.xz,q.X)-V.y*0.0, vs=dot(V.xz,q.T), vy=max(dot(V,q.G),0.02); float d0=q.d-c_mid(q.s), h0=max(q.h,-0.1);
      /* from the lens down to the ground: does the look meet the crest before the sand behind it? */
      float tm=max(H-h0,0.0)/vy, hit=-1.0, t0=tm; float d=d0, hh=h0; for(int i=1;i<=10;i++){ float t=tm*(1.0-float(i)/10.0), dd=d0+vx*t+c_mid(q.s)-c_mid(q.s+vs*t); if(h0+vy*t<c_h(dd,H)){ float a=t, b=t0; for(int k=0;k<4;k++){ float m=0.5*(a+b), dm=d0+vx*m+c_mid(q.s)-c_mid(q.s+vs*m); if(h0+vy*m<c_h(dm,H)) a=m; else b=m; } hit=a; break; } t0=t; }
      bool open1=hit<0.0; if(open1&&(q.gnd<0.5||q.h>0.30)) return vec4(w_spill(q,vec3(1.0,0.50,0.14)*3.2*up*(1.0+q.hot),0.10),0.0); if(open1) hit=0.0; d=d0+vx*hit+c_mid(q.s)-c_mid(q.s+vs*hit); hh=h0+vy*hit; float s=q.s+vs*hit, on=step(-2.1,d)*step(d,0.95)*step(0.002,H);
      float px=max(q.fw,0.004), sl=d<0.0?H*(1.0/2.1)*1.35:-H*1.05; sl*=smoothstep(-2.1,-1.2,d)*smoothstep(0.98,0.80,d); vec3 X3=vec3(q.X.x,0.0,q.X.y), T3=vec3(q.T.x,0.0,q.T.y);
      vec4 g1=l_n2(vec2(s*0.55,d*1.9),0.0), g2=l_n2(vec2(s*0.06-uTime*0.05,d*0.45-uTime*0.12*step(0.0,d)),0.0); float rip=sin(d*46.0+3.0*g2.r*6.0+s*2.0)*smoothstep(0.10,0.03,px)*(d<0.0?0.16:0.0);
      vec3 N=normalize(q.G-X3*(sl+rip*0.6)+T3*(g1.r-0.5)*0.35); vec3 S=uSunDir; float a0=max(dot(q.N,S),0.0), a1=max(dot(N,S),0.0); float ls=l_max3(uSunCol); vec3 amb=vec3(0.16)*ls; vec3 col=q.lit*(uSunCol*a1+amb)/(uSunCol*a0+amb); float shade=d>0.0?mix(1.0,0.26,smoothstep(0.0,0.05,d)*smoothstep(1.15,0.55,d)):1.0; col*=mix(1.0,shade,up);
      /* light: the edge itself, the thin sand under it that lets light through, streams on the slip face */
      float edge=exp(-l_sq(d/max(0.030,px*0.9))), thin=exp(-max(H-hh,0.0)/0.11)*smoothstep(-0.9,-0.05,d+0.0), slip=step(0.0,d)*smoothstep(0.95,0.05,d)*pow(l_n2(vec2(s*0.42,d*0.10-uTime*0.10),0.0).g,3.0)*2.2, back=smoothstep(-1.15,-0.05,d)*step(d,0.0);
      float note=0.75+0.25*sin(s*3.2-uTime*9.0)*uBeat.x; float k=(0.85+0.35*q.hot+0.15*q.live); vec3 A=vec3(1.0,0.42,0.075), B=vec3(1.0,0.60,0.20); float bs=max(1.0,l_luma(q.lit)*1.9); vec3 em=(B*edge*2.6+A*thin*1.5+A*slip*1.1+A*back*back*0.55*(0.6+0.8*g2.r))*k*note*bs*up;
      float far=smoothstep(0.25,0.8,px); em=mix(em,A*2.4*bs*k*exp(-l_sq(d0/max(0.55,px*0.8)))*min(1.0,0.75/px),far); on*=1.0-far;
      float r=length(vec2(d0,0.5)); vec3 sp=q.alb*A*(1.5*k*bs*up)/(1.0+r*r*2.2)*(1.0-on); return vec4(col*on+em+sp,on); }`,

  /* the light stands under the water: a river of plankton that the swell bends and the crests let through */
  swell: /* glsl */ `
    vec4 matter(Q q){
      vec3 V=q.V, N=q.N; float nv=max(dot(N,V),0.0), F=0.02+0.98*pow(1.0-nv,5.0); vec3 R=refract(-V,N,0.75); if(dot(R,R)<0.1) R=-V; R/=max(-R.y,0.30); vec2 r2=vec2(dot(R.xz,q.X),dot(R.xz,q.T)); float w=uCore*q.wid; vec3 L=vec3(0.0); float bl=l_blue(gl_FragCoord.xy,uFrame).x; float lift=smoothstep(-0.6,0.9,q.P.y), px=max(q.fw,q.fs*0.35);
      float det=smoothstep(0.9,0.12,q.fs);
      for(int i=0;i<5;i++){ float z=(float(i)+bl)*0.36+0.03, d=q.d+r2.x*z, s=q.s+r2.y*z; float sway=0.55*sin(s*0.11+uTime*0.22)+0.25*sin(s*0.31-uTime*0.35); d+=sway*0.5; vec4 a=l_n2(vec2(s*0.036-uTime*0.045,d*0.20+z*0.13),0.0), b=l_n2(vec2(s*0.15-uTime*0.10,d*0.55+z*0.31),0.0); float hw=w*(0.62+0.75*a.r)+px*0.4, body=exp(-l_sq(d/hw))*exp(-l_sq((z-0.42)/0.70)), heart=exp(-l_sq(d/(hw*0.42)))*exp(-l_sq((z-0.45)/0.45)); float fil=mix(0.55,pow(b.g,3.0)*2.8+0.12,det); vec3 T=exp(-z*vec3(1.6,0.36,0.16)); L+=T*(mix(vec3(0.004,0.13,0.80),vec3(0.05,0.62,1.0),clamp(body*fil,0.0,1.0))*body*fil*0.85+vec3(0.06,0.58,0.95)*heart*(0.25+fil)*0.95); }
      L*=0.34; /* single lights, at two depths, so that they slide against each other */
      vec3 K=vec3(0.0); if(det>0.02) for(int i=0;i<3;i++){ float z=0.10+0.42*float(i); vec2 c=vec2(q.s+r2.y*z-uTime*(0.25+0.1*float(i)),q.d+r2.x*z)*(3.1-0.5*float(i)); vec2 id=floor(c), f=c-id; vec2 h=l_hash22(id+17.0*float(i)), e=(f-0.2-0.6*h)/(3.1-0.5*float(i)); float dd=(id.y+0.5)/(3.1-0.5*float(i)); float tw=pow(0.5+0.5*sin(uTime*(1.2+3.0*h.x)+h.y*60.0),5.0); vec2 ax=vec2(max(q.fs*0.55,0.010),max(q.fw*0.75,0.010)); float en=min(1.0,0.010/ax.x)*min(1.0,0.010/ax.y); K+=vec3(0.35,0.95,1.0)*exp(-dot(e/ax,e/ax))*(0.10+tw)*exp(-l_sq(dd/(w*3.6)))*pow(en,0.50)*step(h.x*0.9+0.1,mix(0.95,0.42,smoothstep(w*1.0,w*4.0,abs(dd))))*exp(-z*0.5); }
      if(q.gnd<0.5) return vec4(w_spill(q,vec3(0.06,0.55,1.0)*3.0*(1.0+q.hot),0.15),0.0); float k=(1.0+1.3*q.hot+0.25*q.live)*(0.62+0.85*lift); vec3 o=(L*1.7+K*8.5)*k; o+=vec3(0.30,0.85,0.98)*l_sq(max(l_luma(L)*2.6-0.40,0.0))*0.5*k; return vec4(o*mix(1.0-F,0.75,smoothstep(20.0,70.0,q.dist)),0.0); }`,

  /* the meadow glows from its roots; a blade lets the light through, its tip keeps it */
  grass: /* glsl */ `
    vec4 matter(Q q){
      float w=uCore*q.wid, h=clamp(q.h/0.75,0.0,1.3), ad=abs(q.d); vec4 a=l_n2(vec2(q.s*0.045-uTime*0.035,q.d*0.16),0.0), b=l_n2(q.P.xz*0.9,0.0); float body=exp(-l_sq(ad/(w*(0.85+0.5*a.r)+q.fw*0.5))), wide=exp(-l_sq(ad/(w*2.6)));
      vec3 al=q.alb/max(l_max3(q.alb),0.02); float L0=l_luma(q.lit), bs=max(0.55,L0*2.4); vec3 A=vec3(1.0,0.60,0.12), B=vec3(1.0,0.84,0.46), C=vec3(0.80,0.78,0.10);
      float tip=smoothstep(0.25,1.0,h), root=exp(-h*3.0); vec3 g=mix(al,vec3(1.0),0.72); float heart=exp(-l_sq(ad/(w*0.45+q.fw*0.5))); vec3 em=g*((A*root*1.0+A*0.40+B*tip*1.5)*body*(0.45+1.0*b.r)+mix(A,B,0.35)*heart*1.5)*bs; em+=mix(al,vec3(1.0),0.3)*A*0.26*wide*bs*(0.3+0.7*tip);
      float k=0.95+1.0*q.hot+0.2*q.live; if(q.gnd<0.5) return vec4(w_spill(q,vec3(1.0,0.62,0.20)*3.0*k,0.12),0.0); return vec4(em*k,0.0); }`,

  /* a groove cut into the ice of the ring: it is lit from within, and what is frozen in it throws shadows */
  ice: /* glsl */ `
    float i_plane(vec2 p, float sc){ p*=sc; vec2 c=floor(p), f=p-c; float a=9.0, b=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 r=g+l_hash22(c+g)-f; float d=dot(r,r); if(d<a){ b=a; a=d; } else b=min(b,d); } return sqrt(b)-sqrt(a); }
    vec4 matter(Q q){
      float u=q.u, w=uCore*u*q.wid, D=0.85*u; vec3 V=q.V; float vx=dot(V.xz,q.X), vs=dot(V.xz,q.T), vy=max(dot(V,q.G),0.05); vec4 a=l_n2(vec2(q.s*0.010/u*2.4,q.d*0.05/u),0.0); float wob=0.18*u*(a.r-0.5); float d0=q.d+wob, ad=abs(d0), open=w*(0.75+0.35*a.g); float top=smoothstep(open+max(q.fw,0.02*u),open-max(q.fw,0.02*u),ad); float skin=smoothstep(0.55*u,0.2*u,abs(q.h));
      /* below the lip the look goes on until it meets the wall */
      float d=d0, z=0.0, s=q.s; if(top>0.0){ float t=0.0; for(int i=0;i<7;i++){ float wl=open*(1.0-0.72*clamp(z/D,0.0,1.0)); float e=max(min(D-z,(wl-abs(d))*1.2),0.0); t+=max(e,0.015*u)*0.9; d=d0-vx*t; z=vy*t; s=q.s-vs*t; if(e<0.01*u) break; } }
      float dep=clamp(z/D,0.0,1.0); float det=smoothstep(0.7*u,0.10*u,q.fs); float f1=det>0.01?i_plane(vec2(s,d*1.4+z*1.7),0.9/u):0.3, f2=det>0.01?i_plane(vec2(s*0.6+z,d-z*0.6)+7.0,2.6/u):0.3; float frac=mix(0.55,0.28+0.72*smoothstep(0.0,0.22,f1)+0.8*exp(-f1*26.0),det), fine=mix(0.8,0.6+0.5*smoothstep(0.0,0.3,f2),det);
      /* the disc's own gold, not a colder light of its own */ vec3 deep1=vec3(0.46,0.17,0.035), mid=vec3(0.95,0.60,0.26), wh=vec3(1.0,0.90,0.72); float k=0.62+0.55*q.hot+0.15*q.live; float pit=dep*dep; vec3 gl=mix(deep1*0.55,mid,smoothstep(0.05,0.55,dep))*(0.10+0.75*frac*fine)+wh*pit*pit*(0.6+1.6*frac)*1.7; float lip=exp(-l_sq((ad-open)/max(0.030*u,q.fw*0.7)))*(0.35+0.65*smoothstep(0.35,0.75,a.r+0.3*fine));
      /* the ice beside it carries the light a hand's breadth, along its cracks a little further */
      float side=max(ad-open,0.0)/u, crk=exp(-f1*30.0)*det; vec3 sub=deep1*(0.50*exp(-side*7.0)+0.95*crk*exp(-side*2.6));
      /* starlight: single points that flash, thick at the lip and few further out */
      vec3 st=vec3(0.0); if(q.fs<0.9*u) for(int i=0;i<2;i++){ float sc=(i==0?4.2:2.3)/u; vec2 c=vec2(q.s,d0)*sc, id=floor(c); vec2 h=l_hash22(id+float(i)*31.0), e=(c-id-0.2-0.6*h)/sc; float dd=abs((id.y+0.5)/sc)/u; vec2 ax=vec2(max(q.fs*0.60,0.012*u),max(q.fw*0.80,0.012*u)); float en=pow(min(1.0,l_sq(0.012*u)/(ax.x*ax.y)),0.45), tw=pow(0.5+0.5*sin(uTime*(1.0+3.5*h.x)+h.y*61.0),7.0); st+=mix(vec3(0.70,0.88,1.0),vec3(1.0,0.84,0.62),step(0.7,fract(h.x*7.0)))*exp(-dot(e/ax,e/ax))*en*(0.25+3.6*tw)*exp(-dd*1.9)*step(h.y,0.75); }
      vec3 o=mix(sub,gl,top)+wh*lip*0.95+st*2.6; return vec4(o*k*mix(0.0,1.0,skin),top*0.97*skin); }`,
};
/** where the ground itself is drawn by a strip of its own, the boxes only shine on what stands there */
export const LAMP = /* glsl */ `vec4 matter(Q q){ return vec4(w_spill(q,uTone*3.4*(1.0+q.hot),0.12),0.0); }`;
