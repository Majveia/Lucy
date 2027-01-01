import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { damp, smooth, TAU } from '../../core/math';
import { DEEP_GLSL, EYE, EYE_AXES, RS } from './layout';

/**
 * The Eye. Light paths around a Schwarzschild mass obey u'' + u = 3/2 u^2, which is the orbit of a particle under
 * a = -3/2 h^2 p / r^5 (units: Schwarzschild radius = 1). Every pixel integrates that orbit backwards with a
 * leapfrog, gathers the thin disc in a few jittered samples whenever the path runs through its slab, and whatever
 * escapes looks up the real sky in its bent direction. The disc is a rose window: tracery and four panes of glass
 * drift through Keplerian smoke.
 */
export const EYE_GLSL = /* glsl */ `
uniform samplerCube tSkyC; uniform vec4 uEyeT; /* flow time, rose angle, ignition front, flash */ uniform float uSkyK;
#define RI 2.72
#define RO 4.9
#define EOM 0.52
#define NM 0.56   /* middle of the noise */
/* how much light: body, hairs, arm, last orbit, haze */
#define DB 1.45
#define DH 1.6
#define DA 1.2
#define DR 2.60
#define DZ 0.042
/* lead lines (x), glass (y) and pane index (z) of the rose, in polar coordinates */
float rLine(float d, float w){ return 1.0-smoothstep(w*0.45,w*1.55,abs(d)); }
vec3 rose(float rho, float ph, out float pane){
  float t=ph/L_TAU; float l=0.0;
  l=max(l,rLine(rho-3.55,0.045)); l=max(l,rLine(rho-4.75,0.050)); l=max(l,rLine(rho-7.15,0.055)); l=max(l,rLine(rho-8.85,0.060)*0.8);
  float q=(fract(t*4.0)-0.5); l=max(l,rLine((0.5-abs(q))*L_TAU*0.25*rho,0.060)*smoothstep(3.3,3.6,rho));
  float cell=0.0, g=0.0;
  if(rho<4.75){ float n=t*24.0; float a=(fract(n)-0.5)*L_TAU/24.0*rho; float y=clamp((rho-3.55)/1.2,0.0,1.0); float w=0.43*sqrt(max(1.0-l_sq(smoothstep(0.35,1.0,y)),0.0)); l=max(l,rLine(abs(a)-w,0.030)*step(3.55,rho)); cell=floor(n); g=1.0-smoothstep(w-0.12,w,abs(a)); }
  else if(rho<7.15){ float n=t*12.0; float a=(fract(n)-0.5)*L_TAU/12.0*rho; float y=(rho-4.75)/2.4; float w=1.42*pow(max(sin(L_PI*clamp(y*0.86+0.10,0.0,1.0)),0.0),0.8); l=max(l,rLine(abs(a)-w,0.042)); float w2=w*0.52; l=max(l,rLine(abs(a)-w2,0.026)*0.6*step(0.12,y)); cell=40.0+floor(n)+step(abs(a),w2)*13.0; g=1.0-smoothstep(w-0.16,w,abs(a)); }
  else { float n=t*24.0; vec2 c=vec2((fract(n)-0.5)*L_TAU/24.0*rho,rho-8.0); float d=length(c)-0.66; l=max(l,rLine(d,0.036)); float n4=atan(c.y,c.x); l=max(l,rLine(length(c)-0.36-0.13*cos(n4*4.0),0.024)*0.55); cell=90.0+floor(n); g=1.0-smoothstep(-0.14,0.0,d); }
  pane=l_hash12(vec2(cell,floor(t*4.0)+3.0)); float qi=mod(floor(t*4.0),4.0); return vec3(l,g,qi); }

/* Threads. x = fibres around zero, y = broad lanes 0..1, z = sparse hairs. Two overlapping windows of differential rotation, each
   reborn with a new seed: they shear for ever and never repeat. Every octave is drawn out along the orbit before the shear begins,
   and fades before it gets thinner than a pixel (fp = the pixel measured across the orbits). */
vec4 smoke(float rho, float ph, float fp, out float knot){ knot=0.0;
  const float TP=30.0; float om=EOM*pow(rho,-1.5); vec4 s=vec4(0.0); float w0=0.0, w1=0.0; vec4 v=1.0-smoothstep(vec4(0.072,0.024,0.0092,0.0036),vec4(0.180,0.062,0.0235,0.0092),vec4(fp));
  for(int i=0;i<2;i++){ float u=uEyeT.x/TP+0.5*float(i), k=floor(u), fr=u-k; float w=1.0-abs(2.0*fr-1.0); w=w*w*(3.0-2.0*w); if(i==0) w0=w; else w1=w; if(w<0.004) continue;
    float a=(ph-om*(fr+0.70)*TP)/L_TAU; vec3 sd=fract(vec3(k)*vec3(0.618034,0.754878,0.569840)+float(i)*vec3(0.5,0.31,0.17));
    vec4 N0=l_n3(vec3(a,rho*0.36,0.0)+sd.yxz), K0=l_n3(vec3(a*3.0,rho*0.62+(N0.g-0.5)*0.30,0.0)+sd.zxy); /* K0: knots a hand wide on the arch; where they sit the threads are drawn aside, bunch up on one flank and leave a gap on the other */ float rk=rho+(K0.r-NM)*0.62+(K0.g-0.5)*0.17; vec4 N1=v.x>0.0?l_n3(vec3(a,rk*1.10+N0.r*0.10,0.0)+sd):vec4(NM), N2=v.y>0.0?l_n3(vec3(a*2.0,rk*3.1+N1.r*0.14,0.0)+sd.yzx):vec4(NM); knot+=w*((K0.r-NM)*4.6+(K0.b-0.5)*1.5+(N0.a-0.5)*1.3); float n0=N0.r, n1=N1.r, n2=N2.r; /* threads come in bundles: where the fine ones gather the light is hair, between them lies soft gas 10 to 40 pixels wide */ float bun=smoothstep(0.30,0.72,N1.g*0.55+N0.b*0.45), fz=mix(0.10,1.75,bun), fw=mix(0.05,2.1,bun*bun), cl=(N2.g-0.5)*0.9*v.y;
    float n3=v.z>0.0?l_n3(vec3(a*3.0,rk*8.3+n2*0.18,0.0)+sd.zxy).r:NM, n4=v.w>0.0?l_n3(vec3(a*6.0,rk*21.0+n3*0.20,0.0)+sd.yxz).r:NM;
    float h3=max(1.0-abs(n3-NM)*9.0,0.0); s+=w*vec4((n1-NM)*1.15*v.x+(n2-NM)*mix(0.70,1.15,bun)*v.y+(n3-NM)*0.85*fz*v.z+(n4-NM)*0.70*fw*v.w+cl*0.055,n0,h3*h3*v.z*fz*0.8*smoothstep(NM-0.02,NM+0.10,n1),(n2-NM)*0.8*v.y+(n3-NM)*1.0*v.z+(n4-NM)*0.9*v.w); }
  float n=w0+w1; s/=n; float k=n/sqrt(w0*w0+w1*w1); knot=clamp(knot/n*k,-1.7,1.5); s.xw*=k*3.5/max(v.x+0.95*v.y+0.85*v.z+0.70*v.w,1.25)*mix(0.80,1.0,v.w); /* what is too fine for the pixel leaves its share of the contrast to the rest */ s.y=clamp((s.y-NM)*k+NM,0.0,1.0); return s; }

/* half thickness of the disc: a blade, thickest where it is hottest, nothing at its rim */
float blade(float rho){ return (0.0125*rho+0.016)*(1.0-0.90*smoothstep(3.0,RO-0.1,rho))+0.0035; }
/* Kepler, Doppler, redshift, softened: the eye forgives a bright flank, not a dark one. Two to one from side to side */
float beam(vec3 q, float rho, vec3 l){ float be=min(sqrt(0.5/max(rho-1.0,0.6)),0.62); vec3 vel=vec3(-q.z,0.0,q.x)/rho*be; return mix(1.0,sqrt(max(1.0-1.0/rho,0.0))*sqrt(1.0-be*be)/(1.0-dot(vel,l)),0.47); }
/* What the eye reads as the disc is a skin on the plane of the orbits, so that a thread stays a thread however low one looks.
   l = direction of the light that will reach us, fp = the pixel across the orbits, a = what it hides */
void skin(vec3 q, vec3 l, float fp, out vec3 em, out float al){
  em=vec3(0.0); al=0.0; float rho=length(q.xz); if(rho<1.03||rho>RO+0.35) return; float ph=atan(q.z,q.x), wake=uEyeS.y, heat=mix(0.80,1.0,uEyeS.z), gs=beam(q,rho,l);
  float ig=smoothstep(rho-0.35,rho+0.55,uEyeT.z);
  /* what has let go of the disc falls: a few long threads that wind down over the gap into the dark */
  if(rho<RI+0.05){ float k=clamp((RI-rho)/(RI-1.0),0.0,1.0), pt=ph+2.4*k*k+1.2*k-EOM*0.223*uEyeT.x; float n=l_n3(vec3(pt/L_TAU*2.0,k*0.30,0.37)).r, m=l_n3(vec3(pt/L_TAU*5.0,k*0.55+n*0.1,0.71)).r; float th=l_sq(max(1.0-abs(n-NM)*13.0,0.0))+0.6*l_sq(max(1.0-abs(m-NM)*11.0,0.0))*smoothstep(NM-0.05,NM+0.1,n); float f=th*exp(-k*2.6)*smoothstep(0.98,0.80,k)*ig; em=l_kelvin(mix(3300.0,1500.0,k))*f*1.25*heat*gs*gs; al=clamp(f*0.55,0.0,0.7); if(rho<RI-0.08) return; }
  float knot; vec4 sm=smoke(rho,ph,fp,knot); float lane=smoothstep(NM-0.14,NM+0.10,sm.y);
  /* the outer edge frays into threads, the inner one is where matter lets go */
  float env=smoothstep(RI-0.03,RI+0.10,rho)*smoothstep(0.0,0.60,(RO-0.42-rho)+2.3*sm.w*smoothstep(3.6,RO,rho)+1.2*(sm.y-NM)); if(env<0.004) return;
  /* three bands with two dark lanes between them, each with its own speed */
  float gap=1.0-0.75*exp(-l_sq((rho-3.23-0.16*(sm.y-NM))/0.045))-0.70*exp(-l_sq((rho-3.98-0.30*(sm.y-NM))/0.060));
  /* the inner third is white-hot; outwards it cools to umber and its threads lie softer: near is near, far is far */ float ou=smoothstep(3.30,4.55,rho)*(1.0-0.7*wake), hot=1.0-smoothstep(2.80,3.42,rho); float fall=pow(RI/rho,mix(3.1,2.4,wake))*mix(1.0,0.60,ou)*(1.0+0.55*hot), T=(1.0+0.20*hot)*mix(4700.0,7000.0,wake)*pow(RI/rho,1.35)*gs, I=mix(0.62*heat,1.6,wake*wake)*fall*pow(gs,2.9);
  float fib=exp(clamp(sm.x*mix(9.0,7.0,ou)*(0.72+0.28*smoothstep(-0.6,0.8,knot))+0.80*knot-0.30,-3.8,2.3)); /* contrast in stops, as light has it */
  /* the road runs on: one arm of brighter threads from the place where it arrives, once round the hole and down */
  float ch=mod(ph-1.75,L_TAU), arm=exp(-l_sq((rho-(RO-0.45-0.285*ch))/(0.07+0.030*ch)))*smoothstep(0.0,0.5,ch)*(1.0-0.75*ch/L_TAU);
  float pane; vec3 ro=rose(RI+(rho-RI)*3.15,ph-uEyeT.y,pane); /* an awakened quarter dyes the threads themselves; neighbours run into each other like wet ink */
  const vec3 PC[4]=vec3[4](vec3(0.40,0.10,1.0),vec3(0.03,0.26,1.0),vec3(0.10,0.80,0.24),vec3(1.0,0.34,0.03)); float qa=fract((ph-uEyeT.y)/L_TAU)*4.0+0.10*(sm.y-0.5); qa=mod(qa,4.0); int qi=int(qa); float qf=qa-float(qi), kn=0.5*smoothstep(0.66,1.0,qf), kp=0.5*(1.0-smoothstep(0.0,0.34,qf)); int qn=(qi+1)%4, qp=(qi+3)%4;
  float wq=uPetal[qi]*(1.0-kn-kp), wn=uPetal[qn]*kn, wp=uPetal[qp]*kp, pet=wq+wn+wp; vec3 pc=(PC[qi]*wq+PC[qn]*wn+PC[qp]*wp)/max(pet,1e-3); pc=mix(pc,vec3(1.0,0.72,0.26),(qi==2?0.45:0.0)*smoothstep(0.45,0.75,sm.y)*uPetal.z);
  float body=fib*(0.16+0.84*lane)*gap; vec3 bb=l_kelvin(clamp(T*(0.86+0.10*min(fib,3.0)),1000.0,9000.0)); bb=mix(bb,vec3(1.0,0.36,0.105)*l_luma(bb)*1.9,0.62*ou);
  vec3 fire=bb*I*(DB*body+DH*sm.z*fall+DA*arm*(0.35+fib)); float dye=pet*smoothstep(2.9,4.4,rho); em+=mix(fire,pc*(l_luma(fire)*2.3+0.05*min(fib,3.0)*fall*2.0)*(0.86+0.28*ro.y)+fire*0.06,dye*0.90);
  /* the last orbit: a hard thread of white, brighter on the side that comes towards us */ em+=l_kelvin(max(T*1.25,1500.0))*I*exp(-l_sq((rho-RI-0.075)/max(0.030,fp*0.8)))*min(0.030/max(fp*0.8,1e-3),1.0)*DR*(0.5+0.5*min(fib,2.0));
  /* lead glows like wire in a kiln, glass lets its own colour through, once the songs are awake */
  float lead=ro.x*min(fib,2.0)*0.5*max(pet,wake); em+=vec3(1.0,0.76,0.46)*lead*mix(0.30,0.9,wake)*fall*gs*gs*1.6;
  /* ignition: a front of white fire running outwards */
  float fr=exp(-l_sq((rho-uEyeT.z)/0.42)); em=em*ig+vec3(1.0,0.70,0.42)*fr*uEyeT.w*(0.4+0.8*min(fib,3.0))*4.0;
  em*=mix(1.0,0.42,smoothstep(4.1,4.85,rho)); float cov=env*clamp(0.30+0.36*lane*gap+0.26*min(fib,2.0)*gap,0.0,0.985); em*=env; al=max(al,cov); }
/* above and below the skin hangs what the heat lifts off: wisps, never a ruler's edge */
void haze(vec3 q, vec3 l, out vec3 em, out float dn){ em=vec3(0.0); dn=0.0; float rho=length(q.xz); float env=smoothstep(RI-0.02,RI+0.30,rho)*(1.0-smoothstep(3.1,4.15,rho)); if(env<0.004) return; float a=atan(q.z,q.x)/L_TAU, om=EOM*pow(rho,-1.5)/L_TAU; vec3 c=vec3(a*3.0-0.09*uEyeT.x*om*3.0,rho*0.9,0.3); float n=l_n3(c).r, m=l_n3(vec3(a*13.0-uEyeT.x*0.012,rho*2.6+n*0.2,0.7)).r; float hh=blade(rho)*(0.25+2.6*l_sq(max(n-NM+0.18,0.0)/0.36)*(0.35+1.3*m)); float y=q.y/hh, v=exp(-y*y); if(v<0.01) return;
  float gs=beam(q,rho,l), ig=smoothstep(rho-0.35,rho+0.55,uEyeT.z), fall=pow(RI/rho,2.4); em=l_kelvin(3300.0*pow(RI/rho,1.2)*gs)*mix(0.62*mix(0.80,1.0,uEyeS.z),1.6,uEyeS.y*uEyeS.y)*fall*pow(gs,2.9)*ig*env*v*DZ*(0.3+1.4*m); dn=env*v*(0.09+0.28*m); }

/* resolved stars for paths that wind around the mass: a point seen through this lens is a hair along the circle. J1, J2 = change of the direction per pixel, across and along the circle */
vec3 farStars(vec3 d, vec3 J1, vec3 J2, float dens){ vec2 e=l_octEnc(d)*120.0; vec2 c=floor(e); vec3 h=l_hash32(c+300.0); if(h.z<dens) return vec3(0.0); vec2 sp=c+0.15+0.7*h.xy; vec3 s=l_octDec(sp/120.0)-d; float a=dot(J1,J1), b=dot(J1,J2), g=dot(J2,J2), D=max(a*g-b*b,1e-14), x=dot(J1,s), y=dot(J2,s); vec2 o=vec2(g*x-b*y,a*y-b*x)/D; float len=clamp(0.0016/sqrt(max(g,1e-12)),0.6,7.0); float F=0.05+1.5*pow((h.z-dens)/(1.0-dens),7.0); return mix(vec3(1.0,0.78,0.52),vec3(0.62,0.76,1.0),fract(h.z*37.0))*F*exp(-o.x*o.x*2.6-l_sq(o.y/len)); }
`;

export class Eye {
  readonly mesh: THREE.Mesh; readonly basis = new THREE.Matrix3(); readonly axis = new THREE.Vector3();
  /** 0 = everything stopped and dark, 1 = the hub as it is */ ignite = 1;
  /** strength of the light the disc sends into the world, 1 = asleep */ key = 1;
  wake = 0; gate = 0; private flow = 40; private rose = 0.35; private flash = 0; private lastIgnite = 1;
  readonly T = new THREE.Vector4(); private petals = new THREE.Vector4();
  constructor(private ctx: Ctx, private D: Record<string, { value: any }>, view: THREE.Vector3) {
void view; const { x: X, y: Y, z: Z } = EYE_AXES; this.axis.copy(Y); this.basis.set(X.x, Y.x, Z.x, X.y, Y.y, Z.y, X.z, Y.z, Z.z); D.uEyeM = { value: this.basis }; D.uEye = { value: new THREE.Vector4(EYE.x, EYE.y, EYE.z, RS) }; D.uEyeS = { value: new THREE.Vector4(1, 0, 0.5, 0) }; D.uPetal = { value: this.petals }; D.uEyeCol = { value: new THREE.Vector3() }; D.uEyeT = { value: this.T };
  }
  build() {
    const { ctx, D } = this; const steps = [44, 52, 60, 70, 84][ctx.quality.level]; const sub = [2, 3, 4, 4, 6][ctx.quality.level];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = fxMaterial(ctx.U, { name: 'deep.eye', blend: 'premul', defines: { NSTEP: steps, NSUB: sub }, uniforms: D, vertex: DEEP_GLSL + /* glsl */ `
      varying vec3 vW; void main(){ vec3 f=uEye.xyz-uCam; float De=length(f); f/=De; vec3 r=normalize(cross(f,vec3(0.0,1.0,0.0))+1e-5), u=cross(r,f); float R=15.0*uEye.w; float S=De>R*1.03?De*tan(asin(R/De)):De*14.0; vW=uEye.xyz+(r*position.x+u*position.y)*S; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: DEEP_GLSL + EYE_GLSL + /* glsl */ `
      varying vec3 vW;
      float bendPart(float s, float b){ float r2=b*b+s*s, r=sqrt(r2); return 0.5*b*s/(r2*r)+s/(b*r); }
      vec3 turn(vec3 v, vec3 p, float a){ /* rotate v towards the mass at the origin */ vec3 n=normalize(cross(v,-p)+1e-7); return v*cos(a)+cross(n,v)*sin(a); }
      void main(){
        vec3 rw=normalize(vW-uCam); mat3 M=uEyeM; vec3 o=((uCam-uEye.xyz)/uEye.w)*M, v=rw*M; float De=length(o); float tb=-dot(o,v); vec3 cp=o+v*tb; float b=length(cp); const float RB=15.0; if(b>RB||(De>RB&&tb<0.0)) discard;
        vec4 bn=l_blue(gl_FragCoord.xy,uFrame); vec3 p=o; float sIn=0.0;
        if(De>RB){ float s=sqrt(RB*RB-b*b); p=cp-v*s; v=turn(v,p,max(bendPart(-s,b)-bendPart(-tb,b),0.0)); }
        float px=De*length(fwidth(rw)); vec3 h=cross(p,v); float h2=dot(h,h); vec3 L=vec3(0.0); float T=1.0, Tf=0.0; float gone=0.0; float jit=0.35+0.65*bn.x;
        for(int i=0;i<NSTEP;i++){
          float r2=dot(p,p), r=sqrt(r2); if(r<1.02){ gone=1.0; break; } if(r>RO+0.8&&dot(p,v)>0.0) break; if(T<0.012) break;
          float ds=(0.150*r+0.02*max(r-6.0,0.0))*jit; jit=1.0; /* the photon sphere wants patience */ ds*=mix(0.55,1.0,smoothstep(0.0,1.6,abs(r-1.5)));
          vec3 v1=v-p*(0.75*h2*ds/(r2*r2*r)); vec3 pn=p+v1*ds; float n2=dot(pn,pn), nr=sqrt(n2); vec3 v2=v1-pn*(0.75*h2*ds/(n2*n2*nr));
          /* does this stretch of path touch the slab of the disc? */
          float H=3.4*max(blade(r),blade(nr))+0.003; float y0=p.y, y1=pn.y, lo=min(y0,y1), hi=max(y0,y1);
          if(lo<H&&hi>-H&&min(r,nr)<RO+0.35&&max(r,nr)>1.03){ float dy=y1-y0; float a=0.0, c=1.0; if(abs(dy)>1e-4){ float ta=(-H-y0)/dy, tc=(H-y0)/dy; a=clamp(min(ta,tc),0.0,1.0); c=clamp(max(ta,tc),0.0,1.0); } vec3 l=-normalize(v1); bool cut=y0*y1<0.0; float tm=cut?y0/(y0-y1):2.0;
            for(int j=0;j<NSUB;j++){ if(c<=a||max(r,nr)<RI) break; float t=mix(a,c,(float(j)+fract(bn.y+float(i)*0.618034))/float(NSUB)); if(cut&&t>tm&&T<0.2) break; vec3 em; float dn; haze(mix(p,pn,t),l,em,dn); float tr=exp(-dn*(c-a)*length(pn-p)/float(NSUB)*5.0); L+=T*em/max(dn,0.02)*(1.0-tr); T*=tr; }
            if(cut){ vec3 q=mix(p,pn,tm); q.y=0.0; vec2 er=normalize(q.xz), lp=normalize(l.xz+1e-6); float ca=dot(er,lp), ly=max(abs(l.y),0.02); /* the pixel laid on the plane, across the orbits; paths that come round the mass are squeezed */ float fp=px*mix(1.0,3.2,step(0.0,dot(p,v)))*length(q-o)/De*sqrt(ca*ca/(ly*ly)+1.0-ca*ca); vec3 em; float al; skin(q,l,fp,em,al); L+=T*em; T*=1.0-al; } }
          p=pn; v=v2; }
        vec3 dirL=normalize(v); if(gone<0.5&&dot(p,v)<=0.0) gone=1.0; /* still circling: it will never come back to us */
        float fade=1.0-smoothstep(RB*0.72,RB*0.985,b);
        vec2 sr; vec3 dX=dFdx(dirL), dY=dFdy(dirL); { vec3 g=vec3(dFdx(b),dFdy(b),0.0); sr=normalize(g.xy+vec2(1e-9,0.0)); } vec3 J1=dX*sr.x+dY*sr.y, J2=dY*sr.x-dX*sr.y;
        if(gone<0.5){ float s=dot(p,dirL); float bb=length(p-dirL*s); vec3 dl=turn(dirL,p,max(1.0/max(bb,2.0)*2.0*0.5-bendPart(max(s,0.0),max(bb,1.0)),0.0)); vec3 dw=normalize(M*dl); float bE=sqrt(2.0*De); vec3 bg=textureLod(tSkyC,dw,0.0).rgb*uSkyK; bg+=farStars(dw,M*J1,M*J2,b<bE?0.84:0.972)*uSkyK*mix(1.0,0.35,smoothstep(bE*0.98,bE*1.02,b)); L+=T*fade*bg; }
        else { Tf=T; /* the pupil */ float k=b/2.598; float og=uEyeS.w; if(og>0.0){ float rr=k*1.15; float ringz=0.5+0.5*cos(log(max(rr,0.02))*9.0+uTime*0.5); L+=T*vec3(1.0,0.74,0.42)*og*(exp(-rr*rr*15.0)*2.6+exp(-rr*3.2)*0.55+ringz*ringz*exp(-rr*2.4)*0.40); } T*=0.0; }
        /* photon ring: light that has circled the mass once, twice, ... piles up in one thread */
        float dd=b/sqrt(max(1.0-b*b/(De*De*De),0.05))-2.598; /* the ring sits where the integrator puts the edge of the dark, also for an eye that stands close */ float th=0.016+0.6*De*length(fwidth(rw)); float pw=De*length(fwidth(rw))*0.62, hw=max(pw*0.78,0.0030); float ring=1.25*exp(-l_sq((dd-0.004)/hw))*min(0.012/hw,1.0)+0.30*exp(-l_sq((dd-0.055)/max(pw,0.004)))*min(0.008/max(pw,0.004),1.0)+(dd>0.0?0.050*exp(-dd/0.075):0.0); ring*=smoothstep(0.0,1.0,De-2.5); vec3 side=normalize(cp+1e-6); float dop=1.0+0.55*dot(side,normalize(cross(vec3(0.0,1.0,0.0),rw*M)+1e-6));
        float heat=mix(0.55,1.0,uEyeS.z); vec3 rc=mix(vec3(1.0,0.66,0.36),vec3(1.0,0.86,0.66),uEyeS.y); L+=rc*ring*dop*mix(0.10,1.0,uEyeS.x)*mix(2.6*heat,9.0,uEyeS.y)*(gone>0.5?Tf:T); L+=rc*exp(-abs(dd)*2.2)*0.009*mix(1.0,14.0,uEyeS.y)*uEyeS.x*step(0.0,dd);
        float cover=gone>0.5?1.0:1.0-T*(1.0-fade); vec3 air=dAir(uCam,rw); L*=air; cover*=air.g; gl_FragColor=vec4(max(L,0.0),clamp(cover,0.0,1.0)); gl_FragDepth=(gone>0.5||T<0.5)?gl_FragCoord.z:LUCY_FAR_Z; }` });
    m.depthWrite = true; (this as any).mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -100; this.mesh.name = 'eye'; return this.mesh;
  }
  /** `songs` in the order nave, sea, garden, dunes */
  update(dt: number, t: number, songs: [boolean, boolean, boolean, boolean]) {
    const p = this.petals, k = damp(dt, 2.8); const step = (v: number, on: boolean) => v + ((on ? 1 : 0) - v) * k; p.set(step(p.x, songs[0]), step(p.y, songs[1]), step(p.z, songs[2]), step(p.w, songs[3]));
    const sum = p.x + p.y + p.z + p.w; const goal = 0.16 * Math.min(sum, 3) / 1 * 0.55 + Math.pow(smooth(2.6, 4, sum), 1.5) * 0.74; this.wake += (goal - this.wake) * damp(dt, 1.6); this.gate = smooth(3.55, 3.98, sum);
    const ig = this.ignite; const rate = dt > 0 ? Math.max(0, ig - this.lastIgnite) / dt : 0; this.flash += (Math.min(1, rate * 1.6) - this.flash) * damp(dt, rate > 0 ? 0.08 : 0.7); this.lastIgnite = ig;
    this.flow += dt * (0.02 + 0.98 * ig) * (1 + 1.3 * this.wake); this.rose += dt * 0.011 * ig; const br = 0.5 - 0.5 * Math.cos((t / 9) * TAU); const breath = Math.pow(br, 1.4);
    this.T.set(this.flow, this.rose % TAU, 1.6 + 4.4 * ig, this.flash); this.D.uEyeS.value.set(ig, this.wake, breath * ig, this.gate); this.D.uEyeCol.value.set(0, 0, 0); this.key = (0.90 + 0.10 * breath + 0.55 * this.wake) * (0.03 + 0.97 * ig);
  }
}
