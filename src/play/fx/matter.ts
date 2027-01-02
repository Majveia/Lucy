import type { RealmId } from '../../core/types';

/**
 * His song, written ahead of him. One signature in every world: a thread of warm white gold that lies on the ground from his board to
 * the landmark, and on it the notes, each one stroke of a hand that conducts. The mechanism (way.ts) is the same everywhere: a pixel of the
 * finished ground asks how far it stands from the line and from the stroke. Here is the matter: a note he has crossed stays alight
 * in the matter of its world. A flagstone turns to glass, sand rises to a crest whose edge glows, plankton keeps a ring, flowers open,
 * light runs through the cracks of the ice.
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
  nave: { ...LAND, matter: 'seams', lead: [92, 1.7], core: 0.9, spill: 1.6, box: [0.4, 1.2], leap: 3.4, wide: 9.5, reach: 70, step: 1, tone: [1, 0.76, 0.39], spray: [320, 0.010, 0.5] },
  dunes: { ...LAND, matter: 'crest', core: 0.9, spill: 1.6, box: [0.9, 1.0], leap: 2.6, step: 1.6, lead: [420, 2], tone: [1, 0.76, 0.39], spray: [700, 0.009, 0.5] },
  sea: { ...LAND, matter: 'swell', core: 0.9, spill: 1.6, box: [1.6, 1.6], leap: 4.6, reach: 220, step: 1.6, lead: [480, 2], tone: [1, 0.76, 0.39], spray: [420, 0.010, 0.5] },
  garden: { ...LAND, matter: 'grass', core: 0.8, spill: 1.4, box: [0.5, 1.5], leap: 3.0, reach: 220, lead: [620, 1.5], step: 1.4, tone: [1, 0.76, 0.39], spray: [420, 0.012, 1.0] },
  deep: { ...LAND, matter: 'ice', core: 0.9, spill: 1.5, box: [0.9, 1.2], leap: 9, scale: 2.4, lead: [1500, 2], wide: 60, reach: 1500, step: 4, tone: [1, 0.76, 0.39], spray: [420, 0.012, 0.6] },
  eye: { ...LAND, matter: 'air', core: 0.66, box: [1, 1], leap: 0, wide: 12, reach: 420, lead: [90, 0.8], step: 1.5, tone: [1, 0.62, 0.24], spray: [900, 0.02, 1.2] },
  between: { ...LAND, matter: 'air', core: 0.6, box: [1, 1], leap: 0, wide: 14, reach: 900, lead: [150, 0.5], step: 3, tone: [1, 0.70, 0.36], spray: [500, 0.03, 1.4] },
};
export const kindOf = (id: RealmId): Kind => KINDS[id] ?? { ...KINDS.garden!, matter: 'crest', tone: [1, 0.7, 0.3] };

/** shared by all: what a fragment knows about its place on the way, the thread, and the five strokes */
export const PLACE = /* glsl */ `
struct Q { vec3 P,N,V,G,alb,lit3; float s,d,h,fw,fs,px,dist,run,on,hot,live,wid,u,gnd; vec2 X,T;
  /* the note next to it: its place, the pixel seen from there (side, along, in metres of this world), metres to the stroke (negative within), which note, seconds since he crossed it (-1: still to come), 0..1 how alight its ground is, 1 just after, how much of its light is left */ vec2 C,m; float sd,num,age,lit,lit0,burst,keep,near,size,grace,go; /* go: 1 where the line still lies ahead of him; near: a fifth right before the lens; size: smaller there */
  /* the thread: cover and light; the stroke: cover; how bright light has to be here to be light */ float fil,pulse,str,bs; };
const vec3 WG=vec3(1.0,0.76,0.39);
float w_ln(float d, float hw, float f){ float w=max(hw,0.55*f); return smoothstep(w+0.6*f,max(w-0.6*f,0.0),d)*min(1.0,hw/(0.55*f+1e-5)); }
vec2 w_rot(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }
/* an arc of radius r, opening a to either side of +y; x = distance, y = where along it, -1..1 */
vec2 g_arc(vec2 p, float r, float a){ float k=clamp(atan(p.x,p.y)/a,-1.0,1.0); return vec2(length(p-r*vec2(sin(k*a),cos(k*a))),k); }
/* the hand presses in the middle of a stroke and lifts at its ends */
float g_pen(vec2 q, float w){ return q.x-w*(0.22+0.78*sqrt(max(1.0-q.y*q.y,0.0))); }
/* five gestures, none of them a letter: the curl, the breath with its dot, the water, the echo, the comet */
float g_sign(vec2 p, float k){ float n=mod(k*3.0+floor(k/5.0),5.0);
  if(n<0.5){ float r=length(p), a=atan(p.x,-p.y), b=0.078, t=a+6.28318*floor((r/b-a)/6.28318+0.5), u=clamp((t-0.9)/7.9,0.0,1.0); return t<0.9||t>8.8?0.5:abs(r-b*t)-0.060*pow(max(sin(3.1416*pow(u,0.75)),0.0),0.7); }
  if(n<1.5){ vec2 q=w_rot(p,-0.85); return min(g_pen(g_arc(q-vec2(0.0,-0.10),0.58,1.25),0.062),length(q-vec2(0.05,0.02))-0.090); }
  if(n<2.5){ float x=clamp(p.x,-0.72,0.72), h=0.15-0.06*x, c=h*sin(x*4.7+0.5), g=4.7*h*cos(x*4.7+0.5); return g_pen(vec2(length(vec2((p.y-c)/sqrt(1.0+g*g),p.x-x)),x/0.74),0.060); }
  if(n<3.5) return min(g_pen(g_arc(w_rot(p-vec2(-1.02,-0.04),1.5708),0.86,0.66),0.062),g_pen(g_arc(w_rot(p-vec2(-0.60,0.12),1.5708),0.84,0.42),0.050));
  vec2 q=w_rot(p-vec2(0.02,-0.24),0.62), a=g_arc(q,0.62,1.30); return min(a.x-0.066*pow(clamp(0.5-0.5*a.y,0.0,1.0),0.8),length(q-0.62*vec2(-sin(1.30),cos(1.30)))-0.112); }
/* relief that is only light: the slope of h on the screen turns the normal */
vec3 w_bump(vec3 P, vec3 N, float h){ vec3 dx=dFdx(P), dy=dFdy(P), a=cross(dy,N), b=cross(N,dx); float e=dot(dx,a); vec3 g=sign(e)*(clamp(dFdx(h),-0.5,0.5)*a+clamp(dFdy(h),-0.5,0.5)*b); return normalize(abs(e)*N-g+N*1e-7); }
/* how much a stroke covers: what has gone dim is gone, it does not stay as dull paint */
float w_cov(Q q){ return q.str*min(1.0,1.7*q.near*q.keep); }
/* the joint beside the thread */
float w_lip(Q q){ return smoothstep(0.15*max(1.0,0.5*q.u)+1.6*q.fw,0.045+0.5*q.fw,abs(q.d))*(1.0-min(q.fil,1.0))*q.go*0.72; }
/* what the thread gives to whatever lies beside it: a hand's breadth */
vec3 w_spill(Q q, vec3 c, float back){ vec3 r=-vec3(q.X.x*q.d,q.h-0.05*q.u,q.X.y*q.d)/q.u; float r2=dot(r,r); return c*(q.alb+0.012)*max(dot(q.N,r/sqrt(r2+1e-3))*(1.0-back)+back,0.0)*0.16/(r2+0.10); }
/* thread and stroke as light: white gold, the heart of it almost white */
/* gold at every strength: dim it is ember (dim white gold would be olive), strong it is white gold, by day more golden than sand */
vec3 w_tone(float I, float day){ return mix(vec3(1.0,0.56,0.18),mix(WG,vec3(1.0,0.64,0.22),0.8*day),smoothstep(0.45,1.70,I))*I; }
/* the thread: two stops above the ground near him, one stop far away. the stroke: lit in its bed, ember at its rim */
vec3 w_light(Q q){ float day=smoothstep(1.2,2.8,q.bs), far=smoothstep(12.0,48.0,q.dist/q.u), d=clamp(-q.sd/(0.055*q.size),0.0,1.0); float I=q.pulse*mix(2.3,1.25,far)*mix(1.0,0.52,day)*q.bs, J=mix(0.50,1.45,d*d*(3.0-2.0*d))*mix(1.0,0.60,day)*q.near*q.keep*(1.0+1.3*q.burst)*q.bs; return w_tone(I,day)*q.fil+w_tone(J,day)*q.str; }
`;

export const MATTER: Record<Exclude<Matter, 'air'>, string> = {
  /* the cathedral: a flagstone whose note has sounded is glass, leaded like the rose, with the light under it */
  seams: /* glsl */ `
    /* the same slabs as src/realms/nave/floor.ts: which one, and where in it */
    vec2 n_slab(vec2 p, out vec2 l){ vec2 sz=vec2(1.5,2.1); float row=floor(p.x/sz.x); float off=(fract(row*0.5)+0.21*(l_hash12(vec2(row,5.0))-0.5))*sz.y; vec2 c=vec2(p.x/sz.x,(p.y+off)/sz.y), id=floor(c); l=(c-id-0.5)*sz; return id; }
    vec3 n_pane(float h){ return h<0.34?vec3(0.72,0.018,0.030):h<0.66?vec3(0.022,0.070,0.62):h<0.82?vec3(0.95,0.33,0.030):h<0.96?vec3(0.26,0.022,0.50):vec3(0.030,0.34,0.26); }
    vec4 matter(Q q){ float skin=smoothstep(0.20,0.08,abs(q.h))*smoothstep(0.55,0.8,q.N.y)*q.gnd; vec3 o=w_light(q)*skin; /* an inlay: a dark joint on both sides, so that gold stays gold where the windows lie on the floor */ float a=max(min(max(q.fil,w_cov(q)),1.0)*0.9,max(w_lip(q),smoothstep(0.075,0.0,q.sd)*(1.0-q.str)*0.55*q.near*q.keep))*skin;
      if(q.lit0>0.003){ vec2 l,l0; vec2 id=n_slab(q.P.xz,l), i0=n_slab(q.C,l0); vec2 sc2=vec2((id.x+0.5)*1.5,q.P.z-l.y), e0=abs(sc2-q.C); bool in1=e0.x<1.10&&e0.y<1.62; float r0=length(q.P.xz-q.C), jd=min(0.75-abs(l.x),1.05-abs(l.y)); float px=max(q.fw,q.fs*0.7);
        if(in1){ vec2 e=l/vec2(1.0,1.40); float r=length(e), an=atan(e.y,e.x)/6.28318; float ring=r<0.17?0.0:r<0.44?1.0:r<0.70?2.0:3.0, M=ring<0.5?1.0:ring<1.5?8.0:ring<2.5?16.0:4.0, sc=an*M+(ring>1.5&&ring<2.5?0.0:0.5), si=floor(sc), sf=abs(fract(sc)-0.5)*2.0; float rl=min(min(abs(r-0.17),abs(r-0.44)),abs(r-0.70)), ra=(1.0-sf)*3.1416/M*r; /* petals: the lead of the second ring is an arch */ float arch=ring>0.5&&ring<1.5?abs(r-0.44+0.10*sf*sf*1.6):9.0; float ld=min(min(rl,M>1.5?ra:9.0),arch); float cell=si+ring*23.0+(arch<9.0&&r>0.44-0.16*sf*sf?50.0:0.0); float h=l_hash12(vec2(cell,id.x*7.0+id.y*13.0)); vec3 pn=ring<0.5?vec3(1.0,0.50,0.10):n_pane(h);
          vec4 cl=l_n2(q.P.xz*0.35+vec2(0.0,uTime*0.02),0.0); float rise=smoothstep(0.0,0.5,q.lit0*3.4-r0*0.95); /* the light stands under the middle of the slab; the glass is old: streaks, bubbles, no two panes alike */ vec4 st=l_n2(q.P.xz*vec2(1.9,0.55)+h*7.0,0.0), sb=l_n2(q.P.xz*3.7+h*3.0,0.0); float un=(0.16+1.25*exp(-r*r*2.9))*(0.45+1.1*cl.r)*(0.35+1.05*fract(h*13.0))*(0.45+0.80*st.r+0.45*sb.g*sb.g); float lead=smoothstep(0.007+px*0.6,0.019+px*0.6,min(ld,jd-0.012)); vec3 gl=pn*(0.80*un+0.35*q.burst*exp(-r*r*2.0)); gl*=mix(0.10,1.0,lead)*rise*mix(0.50,1.0,q.keep)*mix(0.80,1.0,q.near); /* glass is no lamp: it may stay, also near by */ /* the leads catch what the glass gives */ gl+=pn*(1.0-lead)*0.05*rise; float F=0.05+0.5*pow(1.0-clamp(q.V.y,0.0,1.0),5.0); o=mix(gl*(1.0-F)+q.lit3*(0.16+F*0.6),o,a); a=max(a,rise*0.96*skin); o*=skin; }
        else { /* and some of it leaks out of the joints onto the stone beside it */ vec2 w=q.P.xz-q.C; float e=max(length(w*vec2(1.0,0.72))-1.25,0.0); vec3 pn=n_pane(l_hash12(vec2(floor(atan(w.y,w.x)*1.9),q.num)))*0.6+WG*0.4; o+=pn*(q.alb*1.6+0.03)*(exp(-e*6.0)*1.1+exp(-e*1.9)*0.22)*q.lit0*q.keep*q.near*(1.0+2.0*q.burst)*skin; } }
      return vec4(o+w_spill(q,WG*(0.9+0.9*q.pulse),0.10)*(1.0-a),a); }`,

  /* the desert: the thread lies in a furrow a finger has drawn; a note that has sounded stands as a crest, and its edge keeps the light */
  crest: /* glsl */ `
    vec4 matter(Q q){ float t=max(1.0-abs(q.sd)/0.20,0.0), r=length(q.m*vec2(1.0,0.52)), an=atan(q.m.x,q.m.y*0.52), gp=smoothstep(-0.25,0.75,sin(an*2.0+q.num*1.7)), rg=max(1.0-abs(q.sd-0.42)/0.15,0.0)*gp, rg2=max(1.0-abs(q.sd-0.74)/0.13,0.0)*gp*0.8; float in1=smoothstep(2.6,1.9,r); float fl=exp(-l_sq(q.d/(0.16+1.3*q.fw)))*q.go, h=mix(-0.055*smoothstep(0.12,-0.03,q.sd),0.21*t+0.14*rg+0.09*rg2*(0.6+0.4*q.burst),q.lit)*in1*mix(0.3,1.0,q.near)-0.030*fl*(1.0-t*q.lit);
      float fade=smoothstep(0.55,0.10,max(q.fw,q.fs*0.35))*q.gnd*smoothstep(0.35,0.12,abs(q.h)); vec3 N=w_bump(q.P,q.N,h*fade), S=uSunDir; float ls=l_max3(uSunCol); vec3 amb=vec3(0.15,0.16,0.19)*ls; float cr=max(max(t*t,rg*rg*0.9),rg2*rg2*0.6)*q.lit*in1; vec3 col=q.lit3*(uSunCol*max(dot(N,S),0.0)+amb)/(uSunCol*max(dot(q.N,S),0.0)+amb)*(1.0-0.70*fl-0.45*smoothstep(0.14,0.0,q.sd)*(1.0-q.lit)*q.near*q.keep); float cov=fade*clamp(max(fl,smoothstep(0.26,0.10,q.sd)+max(rg,rg2)*q.lit)*in1+fl,0.0,1.0);
      /* the edge: as thin as light through a blade of sand */ float px=max(q.fw,q.fs*0.4), ed=exp(-l_sq(q.sd/max(0.030,px*0.8)))+(0.40*exp(-l_sq((q.sd-0.42)/max(0.020,px*0.7)))+0.22*exp(-l_sq((q.sd-0.74)/max(0.016,px*0.7))))*gp; vec3 em=mix(vec3(1.0,0.50,0.13),WG,0.30)*(ed*0.95+cr*0.22)*q.lit*q.keep*q.near*(1.0+1.6*q.burst)*min(q.bs,2.4)*in1; Q p=q; p.bs=min(q.bs,2.0); p.burst*=0.4; p.str*=(1.0-q.lit)*0.85; p.fil*=mix(0.55,1.0,q.live); float as=min(max(p.fil,p.str),1.0)*fade*0.9; return vec4(col*cov*(1.0-as)+(em+w_light(p))*fade+w_spill(q,WG*1.2*q.pulse,0.12)*(1.0-cov),max(cov,as)); }`,

  /* the sea: the thread floats; what lives in the water keeps a ring around every note he has sung */
  swell: /* glsl */ `
    vec4 matter(Q q){ float nv=max(dot(q.N,q.V),0.0), F=0.02+0.98*pow(1.0-nv,5.0); /* it never lies over the image of the moon */ float moon=1.0-0.92*smoothstep(0.16,0.55,l_luma(q.lit3)); if(q.gnd<0.5) return vec4(w_spill(q,WG*1.4*q.pulse,0.15),0.0);
      vec3 R=refract(-q.V,q.N,0.75); if(dot(R,R)<0.1) R=-q.V; R/=max(-R.y,0.30); vec3 o=vec3(0.0); if(q.lit>0.003){ vec2 X=vec2(-q.T.y,q.T.x); for(int i=0;i<3;i++){ float z=0.10+0.30*float(i); vec2 m=q.m+vec2(dot(R.xz,X),dot(R.xz,q.T))*z; float r=length(m*vec2(1.0,0.55)); vec4 n=l_n2(m*0.16+vec2(uTime*0.02,q.num*0.37+z),0.0); float wv=1.22+0.10*(n.r-0.5); float ring=exp(-l_sq((r-wv)/0.15))+0.45*exp(-l_sq((r-wv*1.42)/0.13))+0.55*exp(-r*r*3.2); float fil=0.25+1.5*n.g*n.g; o+=exp(-z*vec3(1.6,0.36,0.16))*mix(vec3(0.004,0.10,0.42),vec3(0.05,0.62,0.86),clamp(ring*fil,0.0,1.0))*ring*fil*0.42;
          vec2 c=m*(4.2-0.7*float(i)), id=floor(c), h=l_hash22(id+17.0*float(i)+q.num*7.0), e=(c-id-0.2-0.6*h)/(4.2-0.7*float(i)); vec2 ax=vec2(max(q.fw*0.75,0.011),max(q.fs*0.60,0.011)); float tw=0.30+0.70*pow(0.5+0.5*sin(uTime*(1.2+3.0*h.x)+h.y*60.0),3.0), en=pow(min(1.0,l_sq(0.011)/(ax.x*ax.y)),0.5); vec2 ic=(id+0.5)/(4.2-0.7*float(i)); float rc=length(ic*vec2(1.0,0.55)), rb=exp(-l_sq((rc-1.22)/0.26))+0.5*exp(-l_sq((rc-1.73)/0.22))+0.3*exp(-rc*rc); o+=vec3(0.42,0.95,1.0)*exp(-dot(e/ax,e/ax))*tw*en*rb*step(0.25,h.x)*5.5; }
        o*=0.55*q.lit*q.keep*mix(0.22,1.0,q.near)*(1.0+0.6*q.burst)*max(1.0-F,0.35)*smoothstep(0.0,0.5,q.lit*2.2-length(q.m)*0.45); }
      Q p=q; if(q.fil>0.0){ float b=l_n2(vec2(q.s*0.21-uTime*0.05,uTime*0.035),0.0).r; p.fil*=(0.45+0.80*smoothstep(0.36,0.56,b+dot(q.N.xz,q.X)*0.9))*mix(0.75,1.0,max(1.0-F,0.3)); } if(q.str>0.0){ vec4 n=l_n2(q.m*0.42+vec2(uTime*0.03,q.num*0.3),0.0); p.str*=mix(0.9,0.6,q.lit)*(0.20+1.5*n.g*n.g+0.25*n.r); } return vec4((o+w_light(p)*0.95+w_spill(q,WG*0.8*q.pulse,0.2))*moon,min(q.fil+p.str,1.0)*0.5*moon); }`,

  /* the meadow: blades that stand on the line hold the light in their tips; flowers do the rest (meadow.ts) */
  grass: /* glsl */ `
    vec4 matter(Q q){ float h=clamp(q.h/0.55,0.0,1.4), tip=smoothstep(0.30,0.95,h), low=exp(-h*3.5); if(q.gnd<0.5) return vec4(w_spill(q,WG*1.6*q.pulse,0.12),0.0); vec3 al=q.alb/max(l_max3(q.alb),0.02), g=mix(al,vec3(1.0),0.80); float k=0.30*low+0.95*tip; vec3 o=w_light(q)*g*k*0.85; float r=length(q.m*vec2(1.0,0.60)); /* under a wreath the grass is warm */ o+=mix(al,vec3(1.0),0.35)*WG*exp(-r*r*0.9)*q.lit*q.keep*(0.12+0.5*q.burst)*q.bs*(0.3+0.7*tip); return vec4(o+w_spill(q,WG*0.9*q.pulse,0.12),0.0); }`,

  /* the ring: the stroke is cut into the ice; when it has sounded, light runs out from it through every crack */
  ice: /* glsl */ `
    /* distance to the nearest crack (m), and to the heart of its plate */
    float i_crack(vec2 p, out float id){ vec2 c=floor(p), f=p-c, mr=vec2(0.0), mg=vec2(0.0); float a=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)), r=g+0.1+0.8*l_hash22(c+g)-f; float d=dot(r,r); if(d<a){ a=d; mr=r; mg=c+g; } } float e=9.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)), r=g+0.1+0.8*l_hash22(c+g)-f, k=r-mr; float l=dot(k,k); if(l>1e-4) e=min(e,dot(0.5*(mr+r),k/sqrt(l))); } id=l_hash12(mg); return e; }
    vec4 matter(Q q){ float u=q.u, skin=smoothstep(0.55*u,0.2*u,abs(q.h)); vec3 o=w_light(q); float a=max(min(max(q.fil,w_cov(q)),1.0)*0.8,w_lip(q)), px=max(q.fw,q.fs*0.5)/u; /* the lip of the cut, dark, so that the light lies in it */ float lip=smoothstep(0.10+px,0.02,q.sd)*(1.0-q.str); a=max(a,lip*0.6);
      if(q.lit>0.003){ float r=length(q.m*vec2(1.0,0.72)), run=q.lit*3.6, in1=smoothstep(run,run-0.7,r)*smoothstep(3.3,0.5,r), id; vec2 w=(l_n2(q.P.xz*0.05/u,0.0).rg-0.5)*1.1; float d=i_crack((q.P.xz/u+w)*0.95,id)/0.95, wd=0.010+0.030*exp(-r*1.1); float c=w_ln(d,wd,px), gl=exp(-d/0.10)*0.30+exp(-d/0.32)*0.08; vec3 amb=vec3(1.0,0.58,0.22); o+=(mix(amb,WG,0.6+0.4*exp(-r))*c*2.3+amb*gl*(0.6+0.8*id))*in1*q.keep*q.near*(1.0+1.8*q.burst)*q.bs; a=max(a,c*in1*0.8); }
      return vec4(o*skin,a*skin); }`,
};
/** where the ground itself is drawn by a strip of its own, the boxes only shine on what stands there */
export const LAMP = /* glsl */ `vec4 matter(Q q){ return vec4(w_spill(q,WG*1.8*q.pulse,0.12),0.0); }`;
