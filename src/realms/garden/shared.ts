import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Atmosphere } from '../../core/atmosphere';
import { SUN_SHADOW_GLSL } from '../../core/scene-kit';
import { GATE, HEART, HEART_ANG, SHADE, TREE_Y } from './treeform';

/** Everything the garden's shaders have in common: height, masks, light, wind, the wake and the awakening. */
export const NEAR = 2048, FAR = 9216;      // half sizes of the two height maps, metres
export const TRAIL = 88;                   // side of the wake map around the rider, metres
export const TREE_R = 470, TREE_D = 480;   // half side and half depth of the tree's shadow projection
export const LAMP_Y = TREE_Y + 350;        // where the crown's soft light seems to come from
export const KEY_Y = TREE_Y + 158;         // where the woken garden's light stands: low, so that it rakes the meadow
/** the wheel of light: height of its middle, inner ring, outer ring, petals, how far it stands behind the trunk */
export const WHEEL = { y: TREE_Y + 292, r1: 412, r2: 742, n: 12, back: 70 };
/** the same rings where they pass through the ground */
const foot = (r: number) => Math.sqrt(r * r - (WHEEL.y - 14) ** 2);

export class Shared {
  readonly u: Record<string, { value: any }>;
  constructor(readonly ctx: Ctx, readonly atm: Atmosphere) {
    const n = (v: any = null) => ({ value: v }); const V4 = (x = 0, y = 0, z = 0, w = 0) => n(new THREE.Vector4(x, y, z, w)), V3 = (x = 0, y = 0, z = 0) => n(new THREE.Vector3(x, y, z));
    this.u = {
      tGH: n(), tGF: n(), tGS: n(), tGT: n(), tGR: n(), tTrail: n(), tLeafSh: n(), tWoodSh: n(), tShade: n(), tBloom: n(), tGB: n(), uTreeM: n(new THREE.Matrix4()),
      uAmbUp: V3(), uAmbDn: V3(), uAmbSun: V3(), uLamp: V4(), uLampCol: V3(1, 0.62, 0.24),
      uBloomF: V4(0, 0, 0, 0) /* front radius, front glow, open everywhere, petals rising */, uGoldF: V4(0, 0, 0, 0) /* sap front m, glow, crown ignition, dance */, uNight: n(0), uHush: n(0), uWindD: V4(0.78, 0.62, 1, 0),
      uKey: V4(0, 0, 0, 1) /* the tree as the sun: on, radiance, how far its light has come (m), depth of the front (m) */, uSpark: V4(0, 0, 0, 0) /* the birds as sparks: how many have caught fire, their glow; how far the sap has run under the meadow (m); how far the spiral has climbed */,
      uWheel: V4(Math.cos(HEART_ANG), Math.sin(HEART_ANG), 0, 0) /* the wheel of light: which way it faces, how high it has risen (m above ground), its power */,
    };
  }
}

export const GARDEN = /* glsl */ `
uniform highp sampler2D tGH,tGF,tGS,tGT,tTrail,tLeafSh,tWoodSh; uniform sampler2D tGR,tShade,tBloom,tGB; uniform mat4 uTreeM; uniform vec3 uAmbUp,uAmbDn,uAmbSun,uLampCol; uniform vec4 uLamp,uBloomF,uGoldF,uWindD; uniform float uNight,uHush; uniform vec4 uKey,uSpark,uWheel;
const vec2 G_HEART=vec2(${HEART.x.toFixed(3)},${HEART.z.toFixed(3)}); const float G_TREEY=${TREE_Y.toFixed(1)}; const vec3 G_LAMP=vec3(0.0,${LAMP_Y.toFixed(1)},0.0), G_SUN=vec3(0.0,${KEY_Y.toFixed(1)},0.0);
const float LA_W=${SHADE.w.toFixed(1)}, LA_0=${SHADE.s0.toFixed(1)}, LA_L=${(SHADE.s1 - SHADE.s0).toFixed(1)}; const vec2 LA_A=vec2(${Math.cos(HEART_ANG).toFixed(5)},${Math.sin(HEART_ANG).toFixed(5)});
/* ---- the key light. by day the sun; once the garden is awake the tree itself, seen from wherever you are ---- */
vec3 kL=vec3(0.0,1.0,0.0), kC=vec3(0.0); float kE=0.0; /* towards it, its colour here, the crest of its first front */
/* that front is no circle: it runs down the way the tree's shadow lay, towards whoever stands on the headland, and spreads from there */
float g_arrive(vec2 p){ float r=length(p); vec2 q=vec2(p.x*LA_A.y-p.y*LA_A.x,dot(p,LA_A)); float to=exp(-l_sq(q.x/(38.0+0.42*max(q.y,0.0))))*smoothstep(-40.0,120.0,q.y); vec4 n=textureLod(tNoise2,p*0.0037+0.21,0.0), m=textureLod(tNoise2,p*0.0121+0.5,0.0); return r*(1.18-0.30*to)+(n.r-0.5)*min(r*0.20,46.0)+(m.g-0.5)*min(r*0.09,18.0); }
vec2 g_dawn(vec2 p){ if(uKey.z>3.0e4) return vec2(1.0,0.0); float d=uKey.z-g_arrive(p), w=uKey.w; return vec2(smoothstep(0.0,w,d),exp(-l_sq((d-w*0.5)/(w*0.6)))); }
void g_keyTree(vec3 w){ vec3 d=G_SUN-w; float r=sqrt(dot(d,d)+1.0); kL=d/r; float rh=length(w.xz)+1.0, a=atan(w.z,w.x+1e-5)/L_TAU; /* limbs and masses of leaves stand before it: their shadows fall over the whole land, all away from the trunk */ float lr=log2(rh+40.0)*0.055-uTime*0.0013; float b0=textureLod(tNoise2,vec2(a*3.0,lr),1.0).r, b1=textureLod(tNoise2,vec2(a*11.0+0.37,lr*1.7),1.0).r; /* no limb stands before the way that leads from the meadow to the heart */ float lane=exp(-l_sq((a*L_TAU-${HEART_ANG.toFixed(4)})/0.105)); float fan=max(smoothstep(0.40,0.50,b0+0.03),lane)*0.86+0.14; fan*=mix(mix(0.45,1.25,smoothstep(0.41,0.56,b1)),1.12,lane*0.7); /* limbs and hanging roots are tall: each throws one straight spoke of shadow, out to the horizon */ float sp=abs(textureLod(tNoise2,vec2(a*7.0,0.83+uTime*0.00035),2.6).r-0.5); fan=mix(0.42,1.0,fan)*mix(0.40,1.0,smoothstep(0.006,0.034,sp)); fan=mix(fan,0.85,smoothstep(330.0,190.0,rh)); vec2 f=g_dawn(w.xz); kE=f.y; float fall=1.0/(1.0+pow(r/900.0,2.2)); kC=mix(vec3(1.0,0.63,0.225),vec3(1.0,0.50,0.150),smoothstep(300.0,3000.0,r))*(uKey.y*fall*fan*f.x*(1.0+1.7*f.y)); }
void g_key(vec3 w){ if(uKey.x<0.5){ kL=uSunDir; kC=uSunCol; } else g_keyTree(w); }
/* for fragments whose vertex already gathered the colour */
void g_keyV(vec3 w, inout vec3 lamp){ if(uKey.x<0.5){ kL=uSunDir; kC=uSunCol; } else { kL=normalize(G_SUN-w); kC=lamp; lamp=vec3(0.0); } }
/* ---- the wheel ---- */
const float W_C=${WHEEL.y.toFixed(1)}, W_1=${WHEEL.r1.toFixed(1)}, W_2=${WHEEL.r2.toFixed(1)}, W_N=${WHEEL.n.toFixed(1)}, W_BACK=${WHEEL.back.toFixed(1)}, W_F1=${foot(WHEEL.r1).toFixed(1)}, W_F2=${foot(WHEEL.r2).toFixed(1)};
/* a line that is light: x a white hot heart as thin as the eye allows, y what falls off around it */
vec2 w_ray(float d, float px, float w){ float c=max(w,px*0.80); d=abs(d); return vec2(exp(-d*d/(c*c))*min(1.0,w*1.25/c),0.110/(1.0+l_sq(d/(w*2.6)))); }
/* how wide a stroke is, metres: broad where it leaves the earth, a hair at its crown. k: 0 inner ring, 1 petals, 2 outer ring */
float w_width(float up, float k){ return mix(k<0.5?3.3:k<1.5?2.1:2.9,k<1.5?0.85:0.75,pow(clamp(up/(k<0.5?500.0:k<1.5?640.0:760.0),0.0,1.0),0.42)); }
/* and how bright: every layer that stands further out is dimmer, and all of them pale as they climb */
float w_dim(float up, float k){ return (k<0.5?1.0:k<1.5?0.50:0.36)*(0.40+0.85*exp(-max(up,0.0)/210.0)); }
/* twelve petals between two rings. returns the distance to their edge */
float w_petal(float r, float a, float r1, float r2){ float x=fract(a*W_N/L_TAU+0.5)*2.0-1.0, u=pow(abs(x),1.7), m=max(1.0-u,0.003); float rho=r1+(r2-r1)*pow(m,0.55); float dr=(r2-r1)*0.55*pow(m,-0.45)*1.7*pow(max(abs(x),1e-3),0.7)*2.0*W_N/L_TAU; return (r-rho)/sqrt(1.0+l_sq(dr/max(r,1.0))); }
/* the arch as water and metal see it. q: metres on its plane from the middle; px: metres per pixel */
vec3 g_wheelAt(vec2 q, float px){ float up=q.y+W_C-20.0; if(up<-60.0||up>uWheel.z+40.0) return vec3(0.0); float r=length(q), a=atan(q.x,q.y+1e-4); if(r>W_2+90.0||r<W_1-90.0) return vec3(0.0); vec2 l1=w_ray(r-W_1,px,w_width(up,0.0)*0.7)*w_dim(up,0.0), l2=w_ray(r-W_2,px,w_width(up,2.0)*0.7)*w_dim(up,2.0), p=w_ray(w_petal(r,a,W_1,W_2),px,w_width(up,1.0)*0.7)*w_dim(up,1.0)*smoothstep(W_1-3.0,W_1+5.0,r)*smoothstep(W_2+5.0,W_2-3.0,r); vec2 o=(l1+l2+p)*smoothstep(uWheel.z+10.0,uWheel.z-60.0,up); return (vec3(1.0,0.80,0.47)*o.x*2.6+vec3(1.0,0.43,0.095)*o.y)*uWheel.w*(1.0+uGoldF.w*(0.35*uBeat.x+0.30*uSpectrum.x)); }
/* the wheel as a ray meets it: for water and metal */
vec3 g_wheelRay(vec3 ro, vec3 rd, float blur){ if(uWheel.z<1.0) return vec3(0.0); vec2 n=uWheel.xy; float k=dot(rd.xz,n); if(k>-1e-3) return vec3(0.0); float t=(-W_BACK-dot(ro.xz,n))/k; if(t<=0.0) return vec3(0.0); vec3 p=ro+rd*t; return g_wheelAt(vec2(p.x*n.y-p.z*n.x,p.y-W_C),max(t*blur,0.4)); }
/* where the strokes of the arch leave the earth they spill light on everything around */
float g_spill(vec2 p){ if(uWheel.z<1.0) return 0.0; float u=abs(p.x*uWheel.y-p.y*uWheel.x), v=dot(p,uWheel.xy)+W_BACK; float d1=l_sq(u-W_F1)+v*v, d2=l_sq(u-W_F2)+v*v; float a=1.0/(1.0+d1/70.0)+0.30/(1.0+d1/900.0), b=1.0/(1.0+d2/70.0)+0.30/(1.0+d2/900.0); return (max(a-0.012,0.0)+max(b-0.012,0.0)*0.62)*uWheel.w*smoothstep(0.0,60.0,uWheel.z); }
/* ---- the shadow and the flower ---- one map (tools/garden/bake-shade.mjs): the tree laid down on its meadow. by day it is dark; at night the light runs through the very same limbs and every one of them opens into a petal */
float g_open(float a){ return 1.0+max(a-90.0,0.0)/${SHADE.open.toFixed(1)}; }
/* x across the line from the sun to the heart, y along it, metres on the flat; what stands higher is met later */
vec2 g_laid(vec3 w){ float a=dot(w.xz,LA_A); vec2 q=vec2(w.x*LA_A.y-w.z*LA_A.x,a+(w.y-G_TREEY)*${SHADE.cot.toFixed(2)}); /* and it opens towards whoever comes, as if the sun stood just behind the trunk */ q.x/=g_open(a); return q; }
/* what is left of the sun on the meadow. between the leaves it paints its own image, again and again */
float g_shadow(vec3 w, float lod){ if(uKey.x>0.5) return 1.0; vec2 q=g_laid(w), uv=vec2(q.x/LA_W+0.5,(q.y-LA_0)/LA_L); if(uv.x<=0.0||uv.y<=0.0||uv.x>=1.0||uv.y>=1.0) return 1.0; vec2 m=textureLod(tShade,uv,lod).rg; if(m.g<0.98){ vec4 n=textureLod(tNoise2,vec2(q.x*0.0155,q.y*0.0062)+0.3,0.0), k=textureLod(tNoise2,vec2(q.x*0.052,q.y*0.021)+0.7,0.0); float f=smoothstep(0.50,0.66,n.r*0.62+k.g*0.38)*(0.45+0.9*smoothstep(0.40,0.62,n.g)); m.g=max(m.g,min(f,1.0)*0.80); } /* and down the middle, brighter than the open meadow, what the gate lets through */ return m.r*m.g*(1.0+1.15*exp(-l_sq(q.x/11.0))*smoothstep(20.0,70.0,q.y)*smoothstep(520.0,360.0,q.y)); }
/* g: a place on the ground, px: metres one pixel covers there, across the line of sight and along it. x the burning rims, y the flesh, z ribs and veins, w how open the light may fall here */
vec4 g_lotus(vec3 g, vec2 px){ if(uKey.x<0.5||uSpark.z<1.0) return vec4(0.0,0.0,0.0,1.0); vec2 q=g_laid(g), uv=vec2(q.x/LA_W+0.5,(q.y-LA_0)/LA_L); if(uv.x<=0.0||uv.y<=0.0||uv.x>=1.0||uv.y>=1.0) return vec4(0.0,0.0,0.0,1.0); float r=length(g.xz), at=g_arrive(g.xz), w=uKey.w, d=uKey.z-at, lead=smoothstep(0.0,10.0+0.12*uSpark.z,uSpark.z-at); if(lead<=0.0) return vec4(0.0,0.0,0.0,1.0);
  float on=smoothstep(0.0,w*0.8,d), grow=smoothstep(0.0,w*1.6,d), mg=g_open(dot(g.xz,LA_A)); vec4 m=textureLod(tBloom,uv,clamp(log2(px.x/(1.9*mg)),0.0,2.0)); vec4 y=textureLod(tNoise2,g.xz*0.0310+0.6,0.0), z=textureLod(tNoise2,g.xz*0.0062+0.2,0.0);
  /* petals unfold from their ribs. a rim is grass on fire, not a line: a stroke as broad as a pen on this page, that flares and fails along its length and lights what stands beside it */
  float D=(m.r-0.5)*96.0+(y.b-0.5)*2.4-(1.0-grow)*46.0, in_=smoothstep(-1.0,1.5,D), fp=(px.x+px.y*0.14)/mg, wr=0.9+1.0*z.g, W=max(wr,fp*1.25), rim=(exp(-D*D/(W*W))*pow(wr/W,0.40)+0.15*exp(-abs(D)/(2.5+W*2.2)))*(0.35+1.35*smoothstep(0.30,0.72,y.g*0.55+z.b*0.45));
  float flesh=in_*(0.050+0.60*exp(-max(D,0.0)/9.0)+0.42*exp(-m.b*m.b*18.0))*(0.25+1.35*smoothstep(0.32,0.66,y.r))*(0.45+0.75*m.g);
  float v=m.g*24.0-m.b*1.7+(z.r-0.5)*0.7, dv=abs(fract(v)-0.5)*26.0, w2=0.75, W2=max(w2,(px.x*0.7+px.y*0.40)/mg*1.05), vein=exp(-dv*dv/(W2*W2))*pow(w2/W2,0.45)*in_*smoothstep(1.0,0.70,m.b)*(0.30+1.0*y.g); /* the limbs themselves: rivers with a white heart */ float nearer=smoothstep(2.0,0.35,px.x), sap=(1.15*pow(m.a+1e-4,mix(1.5,5.0,nearer))+0.28*m.a)*(0.45+1.05*y.r);
  float crest=uKey.z>3.0e4?0.0:exp(-l_sq((d-w*0.5)/(w*0.7))), run=uKey.z>3.0e4?0.0:lead*exp(-max(uSpark.z-at,0.0)/(30.0+uSpark.z*0.30)); /* it answers the beat from the trunk outwards */ float br=1.0+uGoldF.w*(0.35*uBeat.x+0.55*pow(0.5+0.5*cos((q.y*0.0052-uTime*0.21)*L_TAU),5.0)*(0.5+0.8*uSpectrum.x)); float nr=smoothstep(64.0,92.0,r), edge=smoothstep(1.0,0.9,uv.y)*smoothstep(0.0,0.05,uv.x)*smoothstep(1.0,0.95,uv.x);
  return vec4(vec3(rim*(on*0.95+2.2*crest),flesh*(on*0.90+1.9*crest),(sap*1.05+0.62*vein)*(lead*0.80+2.2*run+1.2*crest)*mix(3.0,1.0,smoothstep(0.0,260.0,uKey.z)))*br*nr*edge*(0.80+0.9*exp(-r/300.0)),mix(1.0,0.055+0.24*in_,on*edge)); }
/* px for g_lotus from a place on the ground: a angle of one pixel */
vec2 g_foot(vec3 w, float a){ vec3 v=uCam-w; float d=length(v), s=clamp(v.y/d,0.03,1.0); return d*a*vec2(1.0,1.0/s); }
vec3 g_lotusCol(vec4 l){ return vec3(1.0,0.68,0.30)*l.x*2.7+vec3(1.0,0.44,0.100)*l.y*0.66+mix(vec3(1.0,0.46,0.110),vec3(1.0,0.74,0.38),clamp(l.z*0.6,0.0,1.0))*l.z*1.15; }
/* behind every tall tuft lies its shadow: strokes that all point away from the tree */
float g_streak(vec2 p){ float r=length(p)+1.0, a=atan(p.y,p.x+1e-5)/L_TAU; vec4 w=textureLod(tNoise2,p*0.0047+0.13,1.0), c=textureLod(tNoise2,p*0.0190+0.61,1.0); a+=(w.r-0.5)*5.0/(L_TAU*r); float l=log2(L_TAU*r/9.0), l0=floor(l), k=smoothstep(0.25,0.75,l-l0); float rr=r*0.0105+w.g*0.7; float n=mix(textureLod(tNoise2,vec2(a*exp2(l0),rr),3.4).r,textureLod(tNoise2,vec2(a*exp2(l0+1.0),rr),3.4).r,k); return mix(1.0,smoothstep(0.41,0.545,n),smoothstep(0.30,0.56,c.r*0.6+w.b*0.4)); }
/* height and normal: the CPU reads the very same texels */
vec4 g_hn(vec2 p){ vec2 a=abs(p); float m=max(a.x,a.y); vec4 t; if(m<${(NEAR - 8).toFixed(1)}) t=textureLod(tGH,p/${(NEAR * 2).toFixed(1)}+0.5,0.0); else t=textureLod(tGF,p/${(FAR * 2).toFixed(1)}+0.5,0.0); return vec4(t.x+t.y,t.z,sqrt(max(1.0-t.z*t.z-t.w*t.w,0.05)),t.w); }
/* x: metres above ground needed to see the sun, y: same for the crown's lamp, z: hollow depth, w: how well grass grows */
vec4 g_site(vec2 p){ vec2 a=abs(p); if(max(a.x,a.y)>${(NEAR - 10).toFixed(1)}) return max(a.x,a.y)<${(FAR - 20).toFixed(1)}?textureLod(tGT,p/${(FAR * 2).toFixed(1)}+0.5,0.0):vec4(-4.0,0.0,0.0,0.7); return textureLod(tGS,p/${(NEAR * 2).toFixed(1)}+0.5,0.0); }
/* distance to the nearest root at ground level, metres (0..9) */
float g_root(vec2 p){ vec2 a=abs(p); if(max(a.x,a.y)>399.0) return 9.0; return textureLod(tGR,p/800.0+0.5,0.0).r*9.0; }
/* metres from the edge of the brook, negative on the water */
float g_bank(vec2 p){ vec2 a=abs(p); if(max(a.x,a.y)>${(NEAR - 20).toFixed(1)}) return 40.0; return textureLod(tGB,p/${(NEAR * 2).toFixed(1)}+0.5,0.0).r; }
/* metres above ground from where the key light is seen */
float g_clear(vec4 s){ return uKey.x<0.5?s.x:s.y; }
/* metres outside (or, negative, inside) the outline of the gate; the same as gate() in treeform.ts */
float g_gate(vec3 w){ float s=dot(w.xz,LA_A), l=abs(w.x*LA_A.y-w.z*LA_A.x), y=w.y-G_TREEY, f=min(1.6,l_sq(s/62.0)), W=${GATE.w.toFixed(1)}+3.4*f, Y=${GATE.y.toFixed(1)}+2.5*f; return y<Y?l-W:length(vec2(l+${GATE.c.toFixed(1)},y-Y))-(W+${GATE.c.toFixed(1)}); }
/* sunlight left after crown and wood; bias keeps wood from shading itself */
float g_crown(vec3 w, float bias){ if(uKey.x>0.5) return 1.0; vec3 q=(uTreeM*vec4(w,1.0)).xyz; if(abs(q.x)>0.998||abs(q.y)>0.998) return 1.0; vec2 uv=q.xy*0.5+0.5; vec4 l=textureLod(tLeafSh,uv,0.0); float T=1.0; if(l.x>0.002){ float mu=l.y/l.x, s=sqrt(max(l.z/l.x-mu*mu,0.0006))*1.6; T=exp(-l.x*clamp((q.z-mu+s)/(2.0*s),0.0,1.0)); } vec4 k=textureLod(tWoodSh,uv,0.0); if(k.y>0.01) T*=1.0-k.y*smoothstep(bias,bias+5.0,(q.z-k.x/k.y)*${TREE_D.toFixed(1)}); return T; }
float g_sunVis(vec3 w, float up, float clear){ return uKey.x<0.5?smoothstep(clear-0.25,clear+1.1,up)*g_shadow(w,0.0):smoothstep(clear-0.7,clear+2.2,up); }
/* the woken crown lights the land like a lamp the size of a mountain */
vec3 g_lamp(vec3 w, vec3 n, float up, float clear){ vec3 d=G_LAMP-w; float r2=dot(d,d), r=sqrt(r2); float s=270000.0/(r2+95000.0); float c=dot(n,d)/r; return (uLampCol*uLamp.w*s+uAmbSun*vec3(0.42,1.60,4.2)*s*s*(1.0-uNight)*(1.0-uNight))*(0.18+0.82*clamp(c*0.75+0.25,0.0,1.0))*mix(0.22,1.0,smoothstep(clear-0.6,clear+2.5,up)); }
vec3 g_amb(vec3 n){ float s=max(dot(n,normalize(vec3(kL.x,0.12,kL.z)+1e-4))*0.5+0.5,0.0); return mix(uAmbDn,uAmbUp,n.y*0.5+0.5)+uAmbSun*s*s; }
/* the same for things that stand upright: half the sky's light comes from the side that faces the evening's back, so bark and stone keep their relief in the shade */
vec3 g_ambR(vec3 n){ float f=dot(n,vec3(-0.506,0.520,0.688))*0.5+0.5; return g_amb(n)*0.62+uAmbUp*0.78*f*f*f; }
/* 1 inside the cone between the lens and the rider: nothing may cover him */
float g_between(vec3 p){ vec3 r=uPlayer+vec3(0.0,0.95,0.0)-uCam; float L2=dot(r,r); if(L2>300.0||L2<0.3) return 0.0; vec3 q=p-uCam; float t=dot(q,r)/L2; if(t<0.0||t>0.98) return 0.0; float rad=mix(0.30,1.35,t); return smoothstep(rad*1.4,rad,length(q-r*t)); }
/* the shadow that ties him to the meadow: dark where the board all but touches, gone when he flies */
float g_tread(vec3 w){ vec3 d=w-uPlayer; float r2=dot(d.xz,d.xz); if(r2>(uKey.x>0.5?1300.0:9.0)) return 1.0; vec2 f=length(uPlayerVel.xz)>1.0?normalize(uPlayerVel.xz):vec2(0.0,1.0); float h=max(-d.y,0.0), b=0.16+0.30*h; vec2 q=vec2(dot(d.xz,f)/(0.92+b),dot(d.xz,vec2(-f.y,f.x))/(0.30+b)); float o=1.0-0.80*exp(-dot(q,q)*1.25)*smoothstep(3.4,0.5,h); /* and by the tree's light his own long shadow, towards whoever looks at the tree */ if(uKey.x>0.5&&uKey.y>0.05){ vec2 e=normalize(uPlayer.xz+1e-3); float al=dot(d.xz,e), ac=abs(dot(d.xz,vec2(-e.y,e.x))), el=max((G_SUN.y-uPlayer.y)/(length(uPlayer.xz)+1.0),0.02); float top=2.0-al*el; o*=1.0-0.90*smoothstep(0.62,0.26,ac/(1.0+al*0.030))*smoothstep(-0.2,0.5,al)*smoothstep(0.0,0.5,top-max(d.y,0.0)); } return o; }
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
float g_eve(vec2 p, float clear){ return max(uNight,0.62*smoothstep(420.0,220.0,length(p))*smoothstep(0.2,2.5,clear)); }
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
  float dry=smoothstep(0.50,0.78,vary.x)*0.75+(vary.y-0.5)*0.5; vec3 tr=mix(G_TRANS,G_GOLD,clamp(0.34+dry*0.8+0.35*gust,0.0,1.0)); alb=mix(G_LEAF*1.25,G_TIP*1.05,clamp(0.25+dry*0.7+gust*0.25,0.0,1.0))*(0.72+0.56*vary.z); if(uKey.x>0.5){ tr=mix(tr,vec3(0.95,0.56,0.15),0.70); alb=mix(alb,vec3(0.085,0.056,0.020),0.60); }
  vec3 sun=kC*vis*(tr*ph*0.30+alb*0.10)*f*2.0*(0.45+1.0*gust)*(0.45+1.1*vary.z*vary.y*2.0); vec3 amb=g_amb(n)*alb*(0.42+0.30*vary.y+0.25*gust); vec3 lp=lamp*(mix(alb,vec3(0.008,0.070,0.082),0.72)*0.44+mix(tr,G_GOLD,0.6)*0.040*(0.2+1.5*vary.z*vary.y*2.0))*(0.45+0.85*gust)*(0.5+vary.z); vec3 o=sun+amb+lp; ambF=l_luma(amb)/max(l_luma(o),1e-4); return o; }
`;
export const LIT = SUN_SHADOW_GLSL + GARDEN + /* glsl */ `
/* near shadows. the woken light stands in the fork of the tree: the cascades, which know only a far sun, would let the trunk hide it from everything at its foot */
float g_shade(vec3 w){ return uKey.x>0.5&&dot(w.xz,w.xz)<90000.0?1.0:l_sunShadow(w); }
`;
