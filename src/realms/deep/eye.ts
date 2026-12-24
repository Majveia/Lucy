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

/* two overlapping windows of differential rotation, each reborn with a new seed: it shears for ever and never repeats.
   Every octave is drawn out along the orbit (20:1 and more) before the shear begins, and fades before it gets thinner than a pixel. */
vec3 smoke(float rho, float ph, float y, float px){
  const float TP=30.0; float om=EOM*pow(rho,-1.5); vec3 s=vec3(0.0); float w0=0.0, w1=0.0; vec4 v=1.0-smoothstep(vec4(0.10,0.045,0.020,0.009),vec4(0.24,0.11,0.050,0.022),vec4(px));
  for(int i=0;i<2;i++){ float u=uEyeT.x/TP+0.5*float(i), k=floor(u), fr=u-k; float w=1.0-abs(2.0*fr-1.0); w=w*w*(3.0-2.0*w); if(i==0) w0=w; else w1=w; if(w<0.004) continue;
    float a=(ph-om*(fr+0.70)*TP)/L_TAU; vec3 sd=fract(vec3(k)*vec3(0.618034,0.754878,0.569840)+float(i)*vec3(0.5,0.31,0.17));
    float n0=l_n3(vec3(a,rho*0.30,y*0.03)+sd.yxz).r, n1=l_n3(vec3(a,rho*0.95+n0*0.10,y*0.05)+sd).r, n2=v.y>0.0?l_n3(vec3(a*2.0,rho*2.4+n1*0.14,y*0.09)+sd.yzx).r:0.5, n3=v.z>0.0?l_n3(vec3(a*4.0,rho*5.9+n2*0.18,y*0.16)+sd.zxy).r:0.5, n4=v.w>0.0?l_n3(vec3(a*9.0,rho*14.0+n3*0.20,y*0.22)+sd.yxz).r:0.5;
    float r1=1.0-abs(2.0*n1-1.0), r2=1.0-abs(2.0*n2-1.0), r3=1.0-abs(2.0*n3-1.0), r4=1.0-abs(2.0*n4-1.0); s+=w*vec3((n1-0.5)*0.55*v.x+(r2-0.62)*0.42*v.y+(r3-0.62)*0.36*v.z+(r4-0.62)*0.26*v.w,n0,r1*0.5+r2*0.5); }
  float n=w0+w1; s/=n; float k=n/sqrt(w0*w0+w1*w1); s.x=0.5+s.x*k*1.35; s.yz=(s.yz-0.5)*k+0.5; return clamp(s,0.0,1.0); }

/* half thickness of the disc: a blade, thickest where it is hottest, nothing at its rim */
float blade(float rho){ return (0.0125*rho+0.016)*(1.0-0.90*smoothstep(3.0,RO-0.1,rho))+0.0035; }
/* emission and density of the disc at q; l = direction of the light that will reach us */
void disc(vec3 q, vec3 l, float px, out vec3 em, out float dn){
  em=vec3(0.0); dn=0.0; float rho=length(q.xz); float ph=atan(q.z,q.x); float env=smoothstep(RI-0.06,RI+0.30,rho)*(1.0-smoothstep(RO-1.5,RO,rho)); if(env<0.002) return;
  /* wisps lift off the blade: its edge is never a ruler */ float ap=atan(q.z,q.x)/L_TAU; float hh=blade(rho)*(0.55+1.5*l_sq(l_n3(vec3(ap*3.0-uEyeT.x*0.004,rho*0.42,0.3)).r)+0.5*l_n3(vec3(ap*11.0-uEyeT.x*0.010,rho*1.3,0.7)).g), y=q.y/hh, v=exp(-y*y*0.7); if(v<0.01) return;
  vec3 sm=smoke(rho,ph,y*(1.0+1.4*smoothstep(3.2,4.8,rho)),px); float fil=smoothstep(0.18,0.86,sm.x), hot=fil*fil*fil; /* long bright and empty lanes, so the disc is made of threads and not of paint */ float lane=smoothstep(0.30,0.70,sm.y); /* broad dark lanes, wide enough to be seen from a low eye */ float gapl=smoothstep(0.36,0.62,l_n3(vec3(ap+0.37*rho-uEyeT.x*0.0016,rho*0.62,0.15)).g); env*=mix(1.0,0.22+0.55*lane+0.45*gapl,smoothstep(2.85,3.5,rho));
  /* the outer edge frays into threads */ env*=smoothstep(0.0,0.35,sm.x-0.80*smoothstep(RO-1.7,RO-0.1,rho)+0.30);
  /* Kepler, Doppler, redshift */
  float be=min(sqrt(0.5/(rho-1.0)),0.62); vec3 vel=vec3(-q.z,0.0,q.x)/rho*be; float g=sqrt(1.0-1.0/rho)*sqrt(1.0-be*be)/(1.0-dot(vel,l)); /* the eye forgives a bright flank, not a dark one: two to one from side to side */ float gs=mix(1.0,g,0.34);
  float wake=uEyeS.y, ig=smoothstep(rho-0.35,rho+0.55,uEyeT.z); float heat=mix(0.80,1.0,uEyeS.z);
  float fall=pow(RI/rho,mix(2.1,2.3,wake)); float T=mix(4900.0,7000.0,wake)*pow(RI/rho,1.45)*gs; float I=mix(0.62*heat,1.6,wake*wake)*fall*pow(gs,3.6);
  float pane; vec3 ro=rose(RI+(rho-RI)*3.15,ph-uEyeT.y,pane); /* an awakened quarter dyes the threads themselves; neighbours run into each other like wet ink */
  const vec3 PC[4]=vec3[4](vec3(0.40,0.10,1.0),vec3(0.03,0.26,1.0),vec3(0.10,0.80,0.24),vec3(1.0,0.34,0.03)); float qa=fract((ph-uEyeT.y)/L_TAU)*4.0+0.10*(sm.y-0.5); qa=mod(qa,4.0); int qi=int(qa); float qf=qa-float(qi), kn=0.5*smoothstep(0.66,1.0,qf), kp=0.5*(1.0-smoothstep(0.0,0.34,qf)); int qn=(qi+1)%4, qp=(qi+3)%4;
  float wq=uPetal[qi]*(1.0-kn-kp), wn=uPetal[qn]*kn, wp=uPetal[qp]*kp, pet=wq+wn+wp; vec3 pc=(PC[qi]*wq+PC[qn]*wn+PC[qp]*wp)/max(pet,1e-3); pc=mix(pc,vec3(1.0,0.72,0.26),(qi==2?0.45:0.0)*smoothstep(0.45,0.75,sm.y)*uPetal.z);
  vec3 bb=l_kelvin(max(T,1000.0));
  vec3 fire=bb*I*(0.02+4.2*hot*fil+0.55*fil*fil)*(0.10+0.80*lane+0.95*gapl); float dye=pet*smoothstep(2.9,4.4,rho); em=mix(fire,pc*(l_luma(fire)*2.3+0.05*fil*fil*fall*8.0)*(0.86+0.28*ro.y)+fire*0.06,dye*0.90);
  /* the inner rim is where matter lets go: a hard thread of white on the side that comes towards us */ em+=l_kelvin(max(T*1.25,1500.0))*I*exp(-l_sq((rho-RI-0.20)/0.13))*(0.8+1.1*fil);
  /* lead glows like wire in a kiln, glass lets its own colour through, once the songs are awake */
  float lead=ro.x*fil*fil*max(pet,wake); em+=vec3(1.0,0.76,0.46)*lead*mix(0.30,0.9,wake)*fall*gs*gs*1.6;
  /* ignition: a front of white fire running outwards */
  float fr=exp(-l_sq((rho-uEyeT.z)/0.42)); em=em*ig+vec3(1.0,0.70,0.42)*fr*uEyeT.w*(0.4+2.0*hot)*9.0;
  em*=env*v; dn=env*v*(0.34+0.30*sm.y+0.50*fil); }

/* resolved stars for paths that wind around the mass */
vec3 farStars(vec3 d, float w){ vec2 e=l_octEnc(d)*88.0; vec2 c=floor(e); vec3 o=vec3(0.0); vec3 h=l_hash32(c+300.0); if(h.z<0.90) return o; vec2 sp=c+0.15+0.7*h.xy; vec3 s=l_octDec(sp/88.0); float a=length(d-s); float F=pow((h.z-0.90)*10.0,4.0)*0.9+0.03; o=mix(vec3(1.0,0.75,0.5),vec3(0.6,0.75,1.0),fract(h.z*37.0))*F*exp(-a*a/(w*w)); return o; }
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
        float px=De*length(fwidth(rw)); vec3 h=cross(p,v); float h2=dot(h,h); vec3 L=vec3(0.0); float T=1.0; float gone=0.0; float jit=0.35+0.65*bn.x;
        for(int i=0;i<NSTEP;i++){
          float r2=dot(p,p), r=sqrt(r2); if(r<1.02){ gone=1.0; break; } if(r>RO+0.8&&dot(p,v)>0.0) break; if(T<0.012) break;
          float ds=(0.150*r+0.02*max(r-6.0,0.0))*jit; jit=1.0; /* the photon sphere wants patience */ ds*=mix(0.55,1.0,smoothstep(0.0,1.6,abs(r-1.5)));
          vec3 v1=v-p*(0.75*h2*ds/(r2*r2*r)); vec3 pn=p+v1*ds; float n2=dot(pn,pn), nr=sqrt(n2); vec3 v2=v1-pn*(0.75*h2*ds/(n2*n2*nr));
          /* does this stretch of path touch the slab of the disc? */
          float H=3.4*max(blade(r),blade(nr))+0.003; float y0=p.y, y1=pn.y, lo=min(y0,y1), hi=max(y0,y1);
          if(lo<H&&hi>-H&&min(r,nr)<RO&&max(r,nr)>RI-0.2){ float dy=y1-y0; float a=0.0, c=1.0; if(abs(dy)>1e-4){ float ta=(-H-y0)/dy, tc=(H-y0)/dy; a=clamp(min(ta,tc),0.0,1.0); c=clamp(max(ta,tc),0.0,1.0); }
            if(c>a){ float len=(c-a)*length(pn-p)/float(NSUB); vec3 l=-normalize(v1);
              for(int j=0;j<NSUB;j++){ float t=mix(a,c,(float(j)+fract(bn.y+float(i)*0.618034))/float(NSUB)); vec3 em; float dn; disc(mix(p,pn,t),l,px,em,dn); /* nearly opaque: from a low eye one sees the lit surface with its threads, not the average of everything behind it */ float tr=exp(-dn*len*15.0); L+=T*em/max(dn,0.02)*(1.0-tr)*0.62; T*=tr; } } }
          p=pn; v=v2; }
        vec3 dirL=normalize(v); if(gone<0.5&&dot(p,v)<=0.0) gone=1.0; /* still circling: it will never come back to us */
        float fade=1.0-smoothstep(RB*0.72,RB*0.985,b);
        float w=clamp(length(fwidth(dirL))*0.9,0.0007,0.02);
        if(gone<0.5){ float s=dot(p,dirL); float bb=length(p-dirL*s); vec3 dl=turn(dirL,p,max(1.0/max(bb,2.0)*2.0*0.5-bendPart(max(s,0.0),max(bb,1.0)),0.0)); vec3 dw=normalize(M*dl); float bE=sqrt(2.0*De); vec3 bg=textureLod(tSkyC,dw,0.0).rgb*uSkyK; bg+=farStars(dw,w)*uSkyK*step(b,bE*0.98); L+=T*fade*bg; }
        else { /* the pupil */ float k=b/2.598; float og=uEyeS.w; if(og>0.0){ float rr=k*1.15; float ringz=0.5+0.5*cos(log(max(rr,0.02))*9.0+uTime*0.5); L+=T*vec3(1.0,0.74,0.42)*og*(exp(-rr*rr*15.0)*2.6+exp(-rr*3.2)*0.55+ringz*ringz*exp(-rr*2.4)*0.40); } T*=0.0; }
        /* photon ring: light that has circled the mass once, twice, ... piles up in one thread */
        float dd=b/sqrt(max(1.0-b*b/(De*De*De),0.05))-2.598; /* the ring sits where the integrator puts the edge of the dark, also for an eye that stands close */ float th=0.016+0.6*De*length(fwidth(rw)); float ring=dd>0.0?exp(-dd/0.022)+0.12*exp(-dd/0.10):exp(dd/0.010); ring*=smoothstep(0.0,1.0,De-2.5); vec3 side=normalize(cp+1e-6); float dop=1.0+0.55*dot(side,normalize(cross(vec3(0.0,1.0,0.0),rw*M)+1e-6));
        float heat=mix(0.55,1.0,uEyeS.z); vec3 rc=mix(vec3(1.0,0.66,0.36),vec3(1.0,0.86,0.66),uEyeS.y); L+=rc*ring*dop*mix(0.10,1.0,uEyeS.x)*mix(2.6*heat,9.0,uEyeS.y)*(gone>0.5?1.0:max(T,0.25)); L+=rc*exp(-abs(dd)*2.2)*0.009*mix(1.0,14.0,uEyeS.y)*uEyeS.x*step(0.0,dd);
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
