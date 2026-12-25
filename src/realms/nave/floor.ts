import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { PlanarMirror, gbufferMaterial } from '../../core/scene-kit';
import { AIR_LIB, FLOOR_LM, LM_LIB, NAVE_LIB, g1, type NU } from './light';
import { AIS, crossZ, HW, RAMPS, ZX0, ZX1 } from './gen/plan';

const DISC = [[-30.25, 7.9], [-63.25, 7.9], [-96.25, 7.9], [crossZ[0] - HW, 10.7], [-172, 7.9]] as const;
/** black water-polished stone with a gold astrolabe let into it */
export const INLAY = /* glsl */ `
float n_line(float d,float w){ return abs(d)-w; }
/* signed distance to the gold (negative inside); rr = 0..1 radius inside a disc, for the bass */
float n_inlay(vec2 p,out float rr,out vec2 dc){ float ax=abs(p.x); float d=min(n_line(ax-9.62,0.035),n_line(ax-10.28,0.035)); { float s=0.66; float f=mod(p.y,s)-s*0.5; vec2 q=vec2(ax-9.95,f); float k=mod(floor(p.y/s),3.0); float loz=(abs(q.x)*0.9+abs(q.y))-0.20; float cr=min(max(abs(q.x)-0.035,abs(q.y)-0.17),max(abs(q.y)-0.035,abs(q.x)-0.17)); d=min(d,k<0.5?min(cr,length(abs(q)-0.13)-0.035):abs(loz)-0.022); if(k>0.5) d=min(d,length(q)-0.045); }
  rr=2.0; dc=vec2(0.0); float md=0.0,R=1.0; ${DISC.map(([z, r]) => `{ float e=p.y-(${g1(z)}); if(abs(e)<${g1(r + 0.6)}){ md=${g1(z)}; R=${g1(r)}; } }`).join(' ')}
  /* the meridian: a brass scale from the door to the altar, as in churches that keep time by the sun */
  float line=n_line(ax-0.20,0.009); { float t=abs(fract(p.y/0.55+0.5)-0.5)*0.55; line=min(line,max(t-0.007,abs(ax-0.165)-0.035)); float t5=abs(mod(p.y+1.375,2.75)-1.375); line=min(line,max(t5-0.009,abs(ax-0.27)-0.07)); line=min(line,ax*1.4+t5-0.055); } if(md==0.0) return min(d,line);
  vec2 q=vec2(p.x,p.y-md); float r=length(q); rr=r/R; dc=q; if(r>R+0.55) return min(d,line);
  float a=atan(q.x,q.y); float g=min(n_line(r-R,0.055),min(n_line(r-R+0.42,0.022),n_line(r-R*0.80,0.03))); { float n=120.0; float f=(fract(a/6.283185*n)-0.5)*6.283185*r/n; float lg=mod(floor(a/6.283185*n),10.0)<0.5?0.36:0.16; g=min(g,max(abs(f)-0.013,abs(r-R+0.03+lg*0.5)-lg*0.5)); }
  { /* a wheel of eyes */ float n=16.0; float k=(fract(a/6.283185*n+uTime*0.0011)-0.5)*6.283185*R*0.875/n; vec2 e=vec2(k,r-R*0.875); float ew=6.283185*R*0.875/n*0.44; float vr=(ew*ew+0.085*R*0.085*R*0.36)/(2.0*0.6*0.085*R); float ey=length(vec2(e.x,abs(e.y)+vr-0.6*0.085*R))-vr; g=min(g,abs(ey)-0.016); g=min(g,abs(length(e)-0.15)-0.014); g=min(g,length(e)-0.055); }
  { /* the rete: an eccentric sky that turns */ vec2 s=n_rot2(q,uTime*0.006+uKb.w*uClock.w*0.02); vec2 c=vec2(0.0,R*0.20); g=min(g,n_line(length(s-c)-R*0.52,0.045)); g=min(g,n_line(length(s-c)-R*0.47,0.014)); g=min(g,n_line(length(s)-R*0.76,0.016)); float n=9.0; float b=atan(s.x,s.y); float id=floor(b/6.283185*n); float h=l_hash12(vec2(id,md)); float an=(id+0.3+0.4*h)/n*6.283185; vec2 u=vec2(sin(an),cos(an)); float r0=R*(0.36+0.34*h); vec2 v=s-u*r0; float al=dot(v,u), ac=dot(v,vec2(u.y,-u.x)); float w=0.09*R*smoothstep(0.17*R,-0.02*R,al)*0.4; float fl=max(abs(ac-0.06*sin(al*4.0))-w,max(-al-0.02*R,al-0.16*R)); g=min(g,abs(fl)-0.013); g=min(g,fl+0.022*R); }
  { /* star polygon and heart */ float n=8.0; float s=0.0; vec2 c=n_rot2(q,-uTime*0.004); float b=atan(c.x,c.y); float f=(fract(b/6.283185*n)-0.5)*6.283185/n; vec2 e=r*vec2(sin(f),cos(f)); float sr=R*0.30; g=min(g,abs(dot(vec2(abs(e.x),e.y),vec2(0.80,0.60))-sr*0.66)-0.02); g=min(g,n_line(r-sr*1.12,0.02)); g=min(g,n_line(r-R*0.115,0.03)); float pt=(fract(b/6.283185*12.0)-0.5)*6.283185/12.0; vec2 pe=r*vec2(sin(pt),cos(pt)); g=min(g,abs(length(vec2(pe.x*2.3,pe.y-R*0.066))-R*0.040)-0.013); g=min(g,length(vec2(pe.x*2.3,pe.y-R*0.066))-R*0.012); g=min(g,length(q)-0.12); }
  return min(d,min(g,r>R*0.80?line:9.0)); }
`;
const FRAG = NAVE_LIB + LM_LIB + '\n#define AIR_N 9\n#define AIR_CHEAP\n' + AIR_LIB + INLAY + /* glsl */ `
varying vec3 vW; uniform sampler2D tMirror; uniform mat4 uMirrorM; uniform vec2 uFloorLm; uniform vec4 uWake[16];
void main(){
  vec3 w=vW; vec2 p=w.xz; vec3 V=uCam-w; float dist=length(V); V/=dist; float nv=max(V.y,0.004); float px=dist*0.0012/max(nv,0.02); float near=1.0-smoothstep(7.0,26.0,dist);
  /* slabs of a step and a half in broken bond, each a hair out of true, each polished by other feet. Joints across and along the view have their own sharpness */
  vec2 sz=vec2(1.5,2.1); float row=floor(p.x/sz.x); float off=(fract(row*0.5)+0.21*(l_hash12(vec2(row,5.0))-0.5))*sz.y; vec2 id=vec2(row,floor((p.y+off)/sz.y)); vec2 f=vec2(fract(p.x/sz.x),fract((p.y+off)/sz.y)); vec2 dj=min(f,1.0-f)*sz, sg=sign(f-0.5); vec2 pj=vec2(dist*0.0012+px*0.10,px); vec4 nj=texture(tNoise2,p*0.61); float wj=0.004+0.012*nj.g*nj.g+0.010*smoothstep(0.62,0.85,nj.r); /* open, trodden joints with chipped lips */ vec2 jl=(1.0-smoothstep(vec2(wj),vec2(wj*1.35+0.002)+pj,dj))*clamp(vec2(wj*2.4)/(pj+wj),0.0,1.0); float joint=max(jl.x,jl.y); vec4 hs=vec4(l_hash22(id+7.0),l_hash22(id+31.0)); vec2 tilt=(hs.xy-0.5)*0.0085; vec2 ch=(1.0-smoothstep(0.004,0.022,dj))*sg*0.05*near;
  vec4 n0=texture(tNoise2,p*0.031), n1=texture(tNoise2,p*0.17), n2=texture(tNoise2,p*0.93); float rr; vec2 dc; float g=n_inlay(p,rr,dc); float gold=clamp(0.5-g/max(px*1.2,0.004),0.0,1.0); if(px>0.05) gold*=clamp(0.05/px,0.25,1.0);
  float wear=smoothstep(0.62,0.80,n1.r*0.6+n2.r*0.45); gold*=1.0-0.75*wear*near; if(gold>0.003) gold*=mix(0.12,mix(0.62,0.30,uKb.w),smoothstep(0.03,0.30,l_luma(n_star(w,0.35))/max(uKey.x,1.0)))*smoothstep(0.30,0.62,n1.g*0.6+n0.g*0.3+n2.g*0.25)*1.25; float rim=(1.0-smoothstep(0.0,0.010+px,abs(g)))*near;
  vec2 dn=tilt+ch; dn+=(n0.rg-0.5)*vec2(0.0050,0.0030); dn+=(n2.rb-0.5)*0.0022*near;
  float scr=0.0; if(dist<14.0){ float k=1.0-smoothstep(5.0,14.0,dist); for(int i=0;i<3;i++){ float a=float(i)*1.13+0.4; vec2 q=n_rot2(p,a); float s=textureLod(tNoise2,vec2(q.x*0.09+n0.r*0.2,q.y*3.1)+float(i)*0.37,clamp(log2(px*3.1*1024.0*0.3),0.0,6.0)).g; scr+=smoothstep(0.80,0.97,s)*k; } }
  /* rings and wake of the rider: a film of water */
  float glow=0.0; for(int i=0;i<16;i++){ vec4 k=uWake[i]; float age=uTime-k.z; if(k.w<=0.0||age<0.0||age>3.5) continue; vec2 d=p-k.xy; float r=length(d)+1e-4; float x=r-age*3.1-0.25; float env=exp(-x*x*3.2)*exp(-age*1.25)*k.w; float s=sin(x*8.5); dn+=d/r*s*env*0.055; glow+=env*(0.55+0.45*s); }
  float rl=length(p-uPlayer.xz); float ph=uPlayer.y-w.y; if(ph<4.0&&ph>-0.5){ float k=smoothstep(4.0,0.6,ph); float s=sin(rl*9.0-uTime*11.0)*exp(-rl*0.9)*k*min(length(uPlayerVel)*0.05+0.25,1.0); dn+=(p-uPlayer.xz)/(rl+0.1)*s*0.030; glow+=exp(-rl*rl*0.5)*k*0.4; }
  for(int i=0;i<4;i++){ float age=uTime-uPulse[i].w; if(uPulse[i].w<0.0||age<0.0||age>5.0) continue; vec2 d=p-uPulse[i].xz; float r=length(d)+1e-4; float x=(r-age*34.0)/(1.0+age); dn+=d/r*cos(x*2.4)*exp(-x*x*0.7)*exp(-age*0.9)*0.05; }
  vec3 N=normalize(vec3(dn.x,1.0,dn.y));
  float rough=0.075+0.17*hs.z*hs.z+0.15*smoothstep(0.42,0.78,n0.r*0.6+n1.r*0.5)+0.06*n2.r+0.10*min(scr,1.0)-0.05*exp(-p.x*p.x*0.10); float fall=0.0; ${RAMPS.map(r => `{ vec2 d=abs(p-vec2(${g1(r.x)},${g1(r.z - r.l / 2)}))-vec2(${g1(r.w / 2 + 0.45)},${g1(r.l / 2 + 0.2)}); fall=max(fall,exp(-max(length(max(d,0.0))+min(max(d.x,d.y),0.0)*0.0,0.0)*1.25)); }`).join(' ')} float under=smoothstep(0.22,0.80,fall); fall=smoothstep(0.20,0.95,fall*(0.62+0.9*n1.r)+0.25*(n2.g-0.5)); /* the dust of the fall was never swept */ float dusty=smoothstep(9.0,12.5,abs(p.x))*0.4+smoothstep(0.55,0.8,n1.r)*0.18; rough+=0.16*dusty; rough=mix(rough,0.26+0.2*n2.r,gold);
  vec3 alb=vec3(0.010,0.0105,0.012)+vec3(0.016,0.014,0.012)*smoothstep(0.5,0.85,n1.g)*0.6+vec3(0.035,0.031,0.028)*dusty; float vein=smoothstep(0.965,0.995,1.0-abs(fract(n0.r*3.1+n1.r*0.35)-0.5)*2.0)*near; alb+=vec3(0.05,0.045,0.04)*vein; alb*=0.72+0.65*hs.w; alb*=1.0-0.8*joint; alb=mix(alb,vec3(1.0,0.68,0.27)*(0.75+0.4*n2.r),gold); alb*=1.0-0.55*rim*(1.0-gold); float me=gold; alb=mix(alb,vec3(0.135,0.118,0.100)*(0.6+0.8*n2.r),fall*0.85); me*=1.0-fall*0.8; gold*=1.0-fall*0.8; rough=mix(rough,0.85,fall);
  vec3 E,D; float vis; vec2 lm=uFloorLm+vec2(1.5+(${g1(FLOOR_LM.z0)}-w.z)/${g1(FLOOR_LM.lz)}*1117.0,1.5+(w.x/${g1(FLOOR_LM.x)}*0.5+0.5)*357.0); n_lm(lm,w,E,D,vis);
  vec4 q=uMirrorM*vec4(w,1.0); vec2 muv=q.xy/max(q.w,1e-4); vec2 wob=dn*vec2(1.0,1.0)*(0.9+2.2*(1.0-nv)); muv+=vec2(wob.x*uViewMat[0].x+wob.y*uViewMat[2].x, wob.x*uViewMat[0].z+wob.y*uViewMat[2].z)*vec2(0.6,1.0); /* rough stone at a flat angle draws every light out into a streak: seven looks up and down */ float al=rough*rough, ext=al*1.75, sy=float(textureSize(tMirror,0).y); float lod=clamp(log2(max(1.0,ext*sy*0.30)),0.0,5.0); float jy=l_blue(gl_FragCoord.xy,uFrame).x-0.5; vec3 rf=vec3(0.0); float rw=0.0; for(int i=0;i<7;i++){ float a=(float(i)-3.0+jy*0.9)/3.0; float g_=exp(-a*a*2.0); rf+=textureLod(tMirror,clamp(muv+vec2(a*ext*0.06,a*ext),0.002,0.998),lod).rgb*g_; rw+=g_; } rf/=rw;
  /* the shafts in the mirror */
  vec3 R=reflect(-V,N); float ad; float jit=l_blue(gl_FragCoord.xy,uFrame).y; float tm=min(R.y>0.02?60.0/R.y:200.0,200.0); vec4 air=n_air(w,R,tm,jit,ad); rf=rf*air.a+air.rgb;
  float F=0.075+0.925*pow(1.0-nv,5.0); F=mix(F,1.0,0.0); vec3 Fc=mix(vec3(F),alb*(0.72+0.28*F),gold); Fc*=1.0-0.88*joint; Fc*=(1.0-0.35*dusty)*(1.0-0.88*fall);
  vec3 dif=(alb+vec3(0.030,0.027,0.024)*(0.5+n2.g)*(1.0-gold)*(1.0-0.8*joint))*(1.0-me)*E/L_PI; vec3 col=dif+rf*Fc; if(gold>0.01){ /* leaf beaten into the groove by hand: dented, worn thin on the ridges, dark along the edge */ vec4 n5=texture(tNoise2,p*7.1), n6=texture(tNoise2,p*2.3+0.4); vec3 Ng=normalize(N+vec3(n5.r-0.5,0.0,n5.b-0.5)*0.55*near); float st=mix(1.0,n_studio(reflect(-V,Ng),0.26,w.z*0.21),0.80); float dent=mix(0.45,0.10+1.05*n5.g*n6.r+0.35*n5.b*n5.b,near); vec3 le=n_gild(E,1.0)/L_PI; le/=1.0+l_max3(le)*0.55; col+=alb*gold*le*st*dent*(1.0-0.55*smoothstep(-0.012,0.0,g)*near); }
  /* the window lies on the floor: a film of dust and water takes the picture, the polish throws a little of it on */
  { vis=mix(vis,n_arcade(w),uKey.w); if(vis>0.004&&uKey.x>0.001){ vec3 L=normalize(uStar.xyz-w), s=n_star(w,0.012*uKb.w)*vis; if(s.r+s.g+s.b>0.001) s*=n_castb(w,0.04)*(1.0-0.92*under*uKb.w); /* the light comes in low: every cushioned edge, hollow and stroke of the chisel takes it or loses it, and no two slabs hold it alike. Polished ones let it slide off, trodden ones drink it */
    vec4 n7=texture(tNoise2,n_rot2(p,hs.x*6.2832)*vec2(0.55,2.9)+hs.yz); float matte=smoothstep(0.34,0.70,n0.r*0.55+n1.r*0.35+0.35*(hs.z-0.4)); vec2 re=ch*7.0+(n2.rb-0.5)*0.34+(n1.gr-0.5)*0.22+(n7.rg-0.5)*0.30*near+tilt*9.0; float nl=max(dot(normalize(vec3(re.x,1.0,re.y)),L),0.0);
    float slab=mix(0.34,1.30,hs.w*hs.w*0.6+0.4*hs.y); vec3 film=vec3(mix(0.070,0.150,uKb.w))*(0.30+1.35*n1.r)*(0.45+1.1*n2.g)*mix(vec3(1.0),vec3(slab*mix(0.42,1.25,matte)*(0.62+0.76*n7.g)),mix(0.5,1.0,uKb.w))*(1.0-0.93*joint);
    col+=((alb*(1.0-me)+film*(1.0-gold))/L_PI*n_rake(nl)+l_brdf(normalize(N+vec3(re.x,0.0,re.y)*0.10),V,L,alb+0.03,max(rough,0.27),me)*(mix(0.10,0.16*(1.0-0.6*matte),uKb.w)+0.35*gold)*(1.0-0.9*joint))*s; } }
  { vec3 l=uPlayer+vec3(0.0,1.1,0.0)-w; float r2=dot(l,l); float k=clamp(1.0-r2/(uRiderLight.w*uRiderLight.w),0.0,1.0); if(k>0.0) col+=(l_brdf(N,V,l/sqrt(r2+1e-4),alb,max(rough,0.22),me)*2.0+alb*(1.0-me)*0.6)*uRiderLight.rgb*(k*k/(r2+0.6)); }
  col+=mix(vec3(1.0,0.60,0.22),vec3(0.35,0.5,1.0),0.25)*glow*glow*0.16; float pl=l_pulse(w,34.0,0.9); col+=vec3(1.0,0.62,0.26)*pl*(0.05+1.3*gold);
  lucyOut(col,clamp(l_luma(dif)/max(l_luma(col),1e-5),0.0,1.0)*0.8,N,mix(alb,vec3(0.0),0.0),max(rough,0.05),me);
}`;

export class Floor {
  readonly mesh: THREE.Mesh; readonly mirror: PlanarMirror; readonly wake = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) }; private wi = 0; private last = new THREE.Vector3(1e9, 0, 0); readonly lm = { value: new THREE.Vector2() };
  constructor(ctx: Ctx, U: NU) {
    this.mirror = new PlanarMirror(ctx, 0, ctx.quality.level >= 4 ? 1 : ctx.quality.level >= 2 ? 0.75 : 0.5); const g = new THREE.BufferGeometry(); const P: number[] = [], I: number[] = []; const rect = (x0: number, x1: number, a: number, b: number) => { const o = P.length / 3; P.push(x0, 0, a, x1, 0, a, x1, 0, b, x0, 0, b); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const w = AIS.pipeX + 0.02; rect(-w, w, FLOOR_LM.z0, FLOOR_LM.z0 - FLOOR_LM.lz); for (const s of [-1, 1]) rect(s < 0 ? -FLOOR_LM.x : w, s < 0 ? -w : FLOOR_LM.x, ZX0 - 0.4, ZX1 + 0.4); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, gbufferMaterial(ctx.U, { name: 'nave-floor', uniforms: { ...U, ...this.mirror.uniforms, uFloorLm: this.lm, uWake: this.wake } as any, vertex: 'varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.0)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }', fragment: FRAG })); this.mesh.name = 'floor'; this.mesh.frustumCulled = false;
  }
  /** drops a ring into the film of water behind the rider */
  trace(p: THREE.Vector3, h: number, speed: number, t: number) { if (h > 2.2 || speed < 1) { this.last.set(1e9, 0, 0); return; } const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); if (d < 2.2 + speed * 0.05) return; this.last.copy(p); this.ring(p, Math.min(1, 0.3 + speed * 0.022) * (1 - h / 2.4), t); }
  ring(p: THREE.Vector3, a: number, t: number) { this.wake.value[this.wi].set(p.x, p.z, t, a); this.wi = (this.wi + 1) & 15; }
  dispose() { this.mirror.dispose(); }
}
