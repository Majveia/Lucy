import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Atmosphere } from '../../core/atmosphere';
import { SUN_SHADOW_GLSL } from '../../core/scene-kit';
import { HEART, TREE_Y } from './treeform';

/** Everything the garden's shaders have in common: height, masks, light, wind, the wake and the awakening. */
export const NEAR = 2048, FAR = 9216;      // half sizes of the two height maps, metres
export const TRAIL = 88;                   // side of the wake map around the rider, metres
export const TREE_R = 336;                 // half side of the tree's shadow projection
export const LAMP_Y = TREE_Y + 236;        // where the crown's soft light seems to come from
export const KEY_Y = TREE_Y + 158;         // the heart of the crown: here the light stands once the tree has become the sun

export class Shared {
  readonly u: Record<string, { value: any }>;
  constructor(readonly ctx: Ctx, readonly atm: Atmosphere) {
    const n = (v: any = null) => ({ value: v }); const V4 = (x = 0, y = 0, z = 0, w = 0) => n(new THREE.Vector4(x, y, z, w)), V3 = (x = 0, y = 0, z = 0) => n(new THREE.Vector3(x, y, z));
    this.u = {
      tGH: n(), tGF: n(), tGS: n(), tGT: n(), tGR: n(), tTrail: n(), tLeafSh: n(), tWoodSh: n(), uTreeM: n(new THREE.Matrix4()),
      uAmbUp: V3(), uAmbDn: V3(), uAmbSun: V3(), uLamp: V4(), uLampCol: V3(1, 0.62, 0.24),
      uBloomF: V4(0, 0, 0, 0) /* front radius, front glow, open everywhere, petals rising */, uGoldF: V4(0, 0, 0, 0) /* sap front m, glow, crown ignition, dance */, uNight: n(0), uHush: n(0), uWindD: V4(0.78, 0.62, 1, 0),
      uKey: V4(0, 0, 0, 1) /* the tree as the sun: on, radiance, how far its light has come (m), depth of the front (m) */, uSpark: V4(0, 0, 0, 0) /* the birds as sparks: how far the rose in the sky has opened, its glow */,
    };
  }
}

export const GARDEN = /* glsl */ `
uniform highp sampler2D tGH,tGF,tGS,tGT,tTrail,tLeafSh,tWoodSh; uniform sampler2D tGR; uniform mat4 uTreeM; uniform vec3 uAmbUp,uAmbDn,uAmbSun,uLampCol; uniform vec4 uLamp,uBloomF,uGoldF,uWindD; uniform float uNight,uHush; uniform vec4 uKey,uSpark;
const vec2 G_HEART=vec2(${HEART.x.toFixed(3)},${HEART.z.toFixed(3)}); const float G_TREEY=${TREE_Y.toFixed(1)}; const vec3 G_LAMP=vec3(0.0,${LAMP_Y.toFixed(1)},0.0), G_SUN=vec3(0.0,${KEY_Y.toFixed(1)},0.0);
/* ---- the key light. by day the sun; once the garden is awake the tree itself, seen from wherever you are ---- */
vec3 kL=vec3(0.0,1.0,0.0), kC=vec3(0.0); float kE=0.0; /* towards it, its colour here, the crest of its first front */
/* that front is no circle: it runs along the roots first, some of it is always ahead */
float g_arrive(vec2 p){ float r=length(p), a=atan(p.y,p.x+1e-5)/L_TAU; float n=textureLod(tNoise2,vec2(a*2.0,0.37),0.0).r, m=textureLod(tNoise2,p*0.0037+0.21,0.0).r; return r*(1.20-0.46*smoothstep(0.36,0.66,n))+(m-0.5)*min(r*0.45,70.0); }
vec2 g_dawn(vec2 p){ if(uKey.z>3.0e4) return vec2(1.0,0.0); float d=uKey.z-g_arrive(p), w=uKey.w; return vec2(smoothstep(0.0,w,d),exp(-l_sq((d-w*0.5)/(w*0.6)))); }
void g_keyTree(vec3 w){ vec3 d=G_SUN-w; float r=sqrt(dot(d,d)+1.0); kL=d/r; float rh=length(w.xz)+1.0, a=atan(w.z,w.x+1e-5)/L_TAU; /* limbs and masses of leaves stand before it: their shadows fall over the whole land, all away from the trunk */ float lr=log2(rh+40.0)*0.055-uTime*0.0013; float b0=textureLod(tNoise2,vec2(a*3.0,lr),1.0).r, b1=textureLod(tNoise2,vec2(a*11.0+0.37,lr*1.7),1.0).r; float fan=smoothstep(0.38,0.50,b0+0.06)*0.72+0.28; fan*=mix(0.62,1.22,smoothstep(0.40,0.57,b1)); /* limbs and hanging roots are tall: each throws one straight spoke of shadow, out to the horizon */ float sp=abs(textureLod(tNoise2,vec2(a*7.0,0.83+uTime*0.00035),2.6).r-0.5); fan*=mix(0.16,1.0,smoothstep(0.006,0.034,sp)); fan=mix(fan,0.95,smoothstep(130.0,30.0,rh)); vec2 f=g_dawn(w.xz); kE=f.y; float fall=1.0/(1.0+pow(r/1900.0,1.4)); kC=mix(vec3(1.0,0.70,0.33),vec3(1.0,0.55,0.22),smoothstep(300.0,5200.0,r))*(uKey.y*fall*fan*f.x*(1.0+1.7*f.y)); }
void g_key(vec3 w){ if(uKey.x<0.5){ kL=uSunDir; kC=uSunCol; } else g_keyTree(w); }
/* for fragments whose vertex already gathered the colour */
void g_keyV(vec3 w, inout vec3 lamp){ if(uKey.x<0.5){ kL=uSunDir; kC=uSunCol; } else { kL=normalize(G_SUN-w); kC=lamp; lamp=vec3(0.0); } }
/* the glow the tree leaves in the air between the eye and a distance d */
vec3 g_aura(vec3 ro, vec3 rd, float d){ if(uKey.x<0.5) return vec3(0.0); vec3 q=vec3(0.0,G_TREEY+200.0,0.0)-ro; float b=dot(q,rd), h=sqrt(max(dot(q,q)-b*b,0.0)), H=sqrt(h*h+5600.0); float I=(atan((d-b)/H)+atan(b/H))/H; float y=ro.y+rd.y*clamp(b,0.0,d); return mix(vec3(1.0,0.46,0.13),vec3(1.0,0.66,0.32),exp(-h/170.0))*(I*exp(-max(y-80.0,0.0)/420.0)*(0.045+0.955*exp(-h/185.0))*smoothstep(h*0.6,h*1.5+60.0,uKey.z)*uKey.y*1.65); }
/* the roots go on under the meadow, much further than the wood: light runs out through them ahead of the day, and a little of it stays */
float g_veins(vec2 p){ if(uKey.x<0.5||uKey.z<1.0) return 0.0; float r=length(p)+1.0, a=atan(p.y,p.x+1e-5)/L_TAU, l=log2(r); vec2 q=vec2(a*4.0+0.10*sin(l*5.0),l*0.55); float n=textureLod(tNoise2,q,3.2).r-0.5, m=textureLod(tNoise2,q*vec2(3.0,1.7)+0.37,3.0).r-0.5; float v=smoothstep(0.016,0.0,abs(n))+0.55*smoothstep(0.022,0.0,abs(m))*smoothstep(0.10,0.02,abs(n)); float d=uKey.z*1.35-g_arrive(p), w=uKey.w*1.6; float ahead=uKey.z>3.0e4?0.0:smoothstep(-0.2,0.4,d/w)*exp(-max(d,0.0)/(w*2.6)); float stay=smoothstep(0.0,w*3.0,d)*exp(-r/420.0)*(0.055+0.05*uGoldF.w*pow(0.5+0.5*sin(l*9.0-uTime*1.6),6.0)*(0.5+uBeat.x)); return v*smoothstep(26.0,60.0,r)*(ahead*1.5+stay); }
/* behind every tall tuft lies its shadow: strokes that all point away from the tree */
float g_streak(vec2 p){ float r=length(p)+1.0, a=atan(p.y,p.x+1e-5)/L_TAU; vec4 w=textureLod(tNoise2,p*0.0047+0.13,1.0), c=textureLod(tNoise2,p*0.0190+0.61,1.0); a+=(w.r-0.5)*5.0/(L_TAU*r); float l=log2(L_TAU*r/9.0), l0=floor(l), k=smoothstep(0.25,0.75,l-l0); float rr=r*0.0105+w.g*0.7; float n=mix(textureLod(tNoise2,vec2(a*exp2(l0),rr),3.4).r,textureLod(tNoise2,vec2(a*exp2(l0+1.0),rr),3.4).r,k); return mix(1.0,smoothstep(0.41,0.545,n),smoothstep(0.30,0.56,c.r*0.6+w.b*0.4)); }
/* height and normal: the CPU reads the very same texels */
vec4 g_hn(vec2 p){ vec2 a=abs(p); float m=max(a.x,a.y); vec4 t; if(m<${(NEAR - 8).toFixed(1)}) t=textureLod(tGH,p/${(NEAR * 2).toFixed(1)}+0.5,0.0); else t=textureLod(tGF,p/${(FAR * 2).toFixed(1)}+0.5,0.0); return vec4(t.x+t.y,t.z,sqrt(max(1.0-t.z*t.z-t.w*t.w,0.05)),t.w); }
/* x: metres above ground needed to see the sun, y: same for the crown's lamp, z: hollow depth, w: how well grass grows */
vec4 g_site(vec2 p){ vec2 a=abs(p); if(max(a.x,a.y)>${(NEAR - 10).toFixed(1)}) return max(a.x,a.y)<${(FAR - 20).toFixed(1)}?textureLod(tGT,p/${(FAR * 2).toFixed(1)}+0.5,0.0):vec4(-4.0,0.0,0.0,0.7); return textureLod(tGS,p/${(NEAR * 2).toFixed(1)}+0.5,0.0); }
/* distance to the nearest root at ground level, metres (0..9) */
float g_root(vec2 p){ vec2 a=abs(p); if(max(a.x,a.y)>279.0) return 9.0; return textureLod(tGR,p/560.0+0.5,0.0).r*9.0; }
/* metres above ground from where the key light is seen */
float g_clear(vec4 s){ return uKey.x<0.5?s.x:s.y; }
/* sunlight left after crown and wood; bias keeps wood from shading itself */
float g_crown(vec3 w, float bias){ if(uKey.x>0.5) return 1.0; vec3 q=(uTreeM*vec4(w,1.0)).xyz; if(abs(q.x)>0.998||abs(q.y)>0.998) return 1.0; vec2 uv=q.xy*0.5+0.5; vec4 l=textureLod(tLeafSh,uv,0.0); float T=1.0; if(l.x>0.002){ float mu=l.y/l.x, s=sqrt(max(l.z/l.x-mu*mu,0.0006))*1.6; T=exp(-l.x*clamp((q.z-mu+s)/(2.0*s),0.0,1.0)); } vec4 k=textureLod(tWoodSh,uv,0.0); if(k.y>0.01) T*=1.0-k.y*smoothstep(bias,bias+5.0,(q.z-k.x/k.y)*300.0); return T; }
float g_sunVis(vec3 w, float up, float clear){ return uKey.x<0.5?smoothstep(clear-0.25,clear+1.1,up)*g_crown(w,6.0):smoothstep(clear-0.7,clear+2.2,up); }
/* the woken crown lights the land like a lamp the size of a mountain */
vec3 g_lamp(vec3 w, vec3 n, float up, float clear){ vec3 d=G_LAMP-w; float r2=dot(d,d), r=sqrt(r2); float s=270000.0/(r2+95000.0); float c=dot(n,d)/r; return (uLampCol*uLamp.w*s+uAmbSun*vec3(0.42,1.60,4.2)*s*s*(1.0-uNight)*(1.0-uNight))*(0.18+0.82*clamp(c*0.75+0.25,0.0,1.0))*mix(0.22,1.0,smoothstep(clear-0.6,clear+2.5,up)); }
vec3 g_amb(vec3 n){ float s=max(dot(n,normalize(vec3(kL.x,0.12,kL.z)+1e-4))*0.5+0.5,0.0); return mix(uAmbDn,uAmbUp,n.y*0.5+0.5)+uAmbSun*s*s; }
/* the same for things that stand upright: half the sky's light comes from the side that faces the evening's back, so bark and stone keep their relief in the shade */
vec3 g_ambR(vec3 n){ float f=dot(n,vec3(-0.506,0.520,0.688))*0.5+0.5; return g_amb(n)*0.62+uAmbUp*0.78*f*f*f; }
/* 1 inside the cone between the lens and the rider: nothing may cover him */
float g_between(vec3 p){ vec3 r=uPlayer+vec3(0.0,0.95,0.0)-uCam; float L2=dot(r,r); if(L2>300.0||L2<0.3) return 0.0; vec3 q=p-uCam; float t=dot(q,r)/L2; if(t<0.0||t>0.98) return 0.0; float rad=mix(0.30,1.35,t); return smoothstep(rad*1.4,rad,length(q-r*t)); }
/* what spills from under the board onto everything that grows there */
vec3 g_board(vec3 w, vec3 n){ vec3 d=uPlayer+vec3(0.0,0.05,0.0)-w; float r2=dot(d,d); float k=max(1.0-r2/11.0,0.0); return uRiderLight.rgb*(k*k*0.55/(r2+0.16))*(0.35+0.65*max(dot(n,d)*inversesqrt(r2+1e-4),0.0)); }
/* gusts: fronts of moving air that travel, curl and overtake each other. xy lean, z strength */
vec3 g_wind(vec2 p){ vec2 d=uWindD.xy; float t=uTime; vec2 w=textureLod(tNoise2,p*0.0011+vec2(t*0.0021,-t*0.0013),0.0).rg-0.5; vec2 q=p*0.0036-d*t*0.034+w*0.42; float a=textureLod(tNoise2,q,0.0).r, b=textureLod(tNoise2,q*3.1-d*t*0.041+0.37,0.0).r; float g=smoothstep(0.40,0.74,a)*1.05+(b-0.5)*0.75+0.12; g=max(g,0.0)*uWindD.z; vec2 l=d*g+vec2(-d.y,d.x)*(w.x*1.5+(b-0.5)*0.5)*g; return vec3(l,g); }
/* xy push, z press, w wake memory for flowers */
vec4 g_trail(vec2 p){ vec2 a=abs(p-uPlayer.xz); if(max(a.x,a.y)>${(TRAIL / 2 - 1).toFixed(1)}) return vec4(0.0); return textureLod(tTrail,p/${TRAIL.toFixed(1)},0.0)*smoothstep(${(TRAIL / 2 - 1).toFixed(1)},${(TRAIL / 2 - 9).toFixed(1)},max(a.x,a.y)); }
/* song rings: xy outward push, z light, w memory (flowers stay open behind the ring) */
vec4 g_song(vec3 w){ vec4 o=vec4(0.0); for(int i=0;i<4;i++){ float age=uTime-uPulse[i].w; if(uPulse[i].w<0.0||age<0.0||age>16.0) continue; vec2 d=w.xz-uPulse[i].xz; float r=length(d)+1e-3; float R=age*27.0; float k=(r-R)/(1.5+age*1.4); float e=exp(-k*k)*exp(-age*0.55)*smoothstep(0.0,0.1,age); o.xy+=d/r*e; o.z+=e; float since=age-r/27.0; o.w=max(o.w,smoothstep(0.0,0.7,since)*exp(-max(since,0.0)*0.16)*smoothstep(120.0,60.0,r)); } return o; }
/* the bloom front of the awakening. x: behind the front 0..1, y: the crest itself */
vec2 g_bloom(vec2 p){ if(uKey.x>0.5){ vec2 f=g_dawn(p); return vec2(f.x,f.y*uBloomF.y)*step(0.5,uKey.z); } float r=length(p-G_HEART); r+=18.0*(textureLod(tNoise2,p*0.0031,0.0).r-0.5); float d=uBloomF.x-r; float w=10.0+uBloomF.x*0.05; return vec2(smoothstep(0.0,w,d),uBloomF.y*(exp(-(d*d)/(w*w*0.35))+0.32*step(0.0,d)*exp(-max(d,0.0)/(w*5.0))))*step(0.5,uBloomF.x); }
/* the rose the hills write when they bloom: rings of petals around the heart, each wider than the last. x light, y which flower */
vec2 g_mandala(vec2 p){ vec2 q=p-G_HEART; float r=length(q), a=atan(q.y,q.x+1e-4); vec4 z=textureLod(tNoise2,p*0.0042+0.2,0.0), y=textureLod(tNoise2,p*0.021+0.6,0.0), u=textureLod(tNoise2,p*0.083,0.0); r+=((z.r-0.5)*0.060+(y.r-0.5)*0.022)*min(r,520.0); a+=(z.g-0.5)*0.035+(y.g-0.5)*0.012; float x=log2(max(r,25.0)/25.0)*1.55, n=floor(x), f=x-n; float k=6.0*exp2(min(floor(n/3.0),4.0)); float c=abs(cos(a*k+n*1.5708)); float e=0.16+0.70*pow(c,0.65)-f; float in_=smoothstep(0.0,0.16,e), rim=exp(-e*e/0.0034); float rib=smoothstep(0.93,1.0,c)*in_; float clump=smoothstep(0.36,0.62,y.b*0.35+u.r*0.65); return vec2((in_*0.13*clump*clump+rim*(0.55+0.75*clump)+rib*0.30*clump+0.05*smoothstep(0.6,0.75,u.b))*smoothstep(25.0,34.0,r)*smoothstep(1500.0,420.0,r),mod(n,3.0)); }
/* in the tree's shade it is already evening: here the first lights are awake */
float g_eve(vec2 p, float clear){ return max(uNight,0.62*smoothstep(330.0,170.0,length(p))*smoothstep(0.2,2.5,clear)); }
/* Klimt's meadow: dabs of colour that stay a few pixels wide however far the eye is. ps: metres per pixel */
float g_dab(vec2 p, float per, float dens, float seed){ vec2 q=p/per, i=floor(q), f=q-i; vec3 h=l_hash32(i+seed); float r=0.17+0.27*fract(h.z*7.31); return step(h.z,dens)*smoothstep(r,r*0.45,length(f-0.5-(h.xy-0.5)*0.5))*(0.45+1.1*fract(h.x*5.13)); }
float g_dabs(vec2 p, float ps, float dens, float seed){ float s=log2(max(ps*3.4,0.30)), l=floor(s); return mix(g_dab(p,exp2(l),dens,seed),g_dab(p,exp2(l+1.0),dens,seed),smoothstep(0.3,0.7,s-l)); }
vec3 g_petalcol(float k){ return k<0.5?vec3(1.0,0.64,0.22):k<1.5?vec3(0.56,0.42,1.0):vec3(1.0,0.74,0.46); }
/* field variation: x large species drift, y clump, z fine */
vec3 g_vary(vec2 p){ return vec3(textureLod(tNoise2,p*0.0014+0.11,0.0).r,textureLod(tNoise2,p*0.0125+0.53,0.0).r,textureLod(tNoise2,p*0.061+0.29,0.0).r); }
/* where water threads run the ground turns wet and grass gives way to reed */
const vec3 G_LEAF=vec3(0.016,0.074,0.036), G_TIP=vec3(0.075,0.140,0.034), G_TRANS=vec3(0.13,0.50,0.075), G_GOLD=vec3(1.0,0.70,0.19);
/* grass canopy as a turbid medium (Lommel-Seeliger): what the field looks like when blades become smaller than pixels */
vec3 g_canopy(vec3 w, vec3 n, vec3 V, vec3 vary, float vis, float gust, vec3 lamp, out vec3 alb, out float ambF){
  float mu=max(dot(n,kL)+0.05,0.0), nv=max(dot(n,V),0.03); float f=mu/(mu+nv); vec3 rd=-V; float c=max(dot(rd,kL),0.0); float ph=0.07+0.16*c*c+1.35*pow(c,12.0);
  float dry=smoothstep(0.50,0.78,vary.x)*0.75+(vary.y-0.5)*0.5; vec3 tr=mix(G_TRANS,G_GOLD,clamp(0.34+dry*0.8+0.35*gust,0.0,1.0)); alb=mix(G_LEAF*1.25,G_TIP*1.05,clamp(0.25+dry*0.7+gust*0.25,0.0,1.0))*(0.72+0.56*vary.z);
  vec3 sun=kC*vis*(tr*ph*0.30+alb*0.10)*f*2.0*(0.45+1.0*gust)*(0.45+1.1*vary.z*vary.y*2.0); vec3 amb=g_amb(n)*alb*(0.42+0.30*vary.y+0.25*gust); vec3 lp=lamp*(mix(alb,vec3(0.008,0.070,0.082),0.72)*0.44+mix(tr,G_GOLD,0.6)*0.040*(0.2+1.5*vary.z*vary.y*2.0))*(0.45+0.85*gust)*(0.5+vary.z); vec3 o=sun+amb+lp; ambF=l_luma(amb)/max(l_luma(o),1e-4); return o; }
`;
export const LIT = SUN_SHADOW_GLSL + GARDEN;
