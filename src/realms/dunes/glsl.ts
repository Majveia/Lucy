/** Shared between vertex shaders, fragment shaders and passes. The functions `und`, `courtH` and `chladni` have exact twins in ground.ts. */
export const SAND_GLSL = /* glsl */ `
uniform highp sampler2D tSand;
vec4 bsW(float t){ float u=1.0-t, t2=t*t; return vec4(u*u*u, 3.0*t2*t-6.0*t2+4.0, -3.0*t2*t+3.0*t2+3.0*t+1.0, t2*t)/6.0; }
vec4 bsD(float t){ float u=1.0-t, t2=t*t; return vec4(-0.5*u*u, 1.5*t2-2.0*t, -1.5*t2+t+0.5, 0.5*t2); }
void sandRK(vec2 p, out vec2 rk, out vec2 gR, out vec2 gK){
  vec2 u=p*0.4, i0=floor(u), f=u-i0; ivec2 i=ivec2(i0); vec4 wx=bsW(f.x), wz=bsW(f.y), dx=bsD(f.x), dz=bsD(f.y); rk=vec2(0.0); vec2 gx=vec2(0.0), gz=vec2(0.0);
  for(int b=0;b<4;b++){ vec2 r=vec2(0.0), rd=vec2(0.0); for(int a=0;a<4;a++){ vec2 s=texelFetch(tSand,(i+ivec2(a-1,b-1))&2047,0).rg; r+=s*wx[a]; rd+=s*dx[a]; } rk+=r*wz[b]; gx+=rd*wz[b]; gz+=r*dz[b]; }
  gR=vec2(gx.x,gz.x)*0.4; gK=vec2(gx.y,gz.y)*0.4; }
`;
export const FORM_GLSL = /* glsl */ `
uniform vec4 uChA, uChB; /* n, k, second ringing k, its weight; two figures */ uniform vec4 uCh; /* mix, amplitude, front radius, glow */ uniform vec4 uRing; /* radius of the wave, its light, its height, embers behind it */
#define HC vec2(0.0,-355.0)
/* low swells, nine metres long, that die on steep ground: value, gradient */
vec3 und(vec2 p, vec2 gR){ float s=dot(gR,gR); float m=1.0-smoothstep(0.05,0.17,s); if(m<=0.0) return vec3(0.0); float w1=dot(p,vec2(0.031,-0.047)), w2=dot(p,vec2(-0.057,-0.021)), w3=dot(p,vec2(0.013,0.019)); float ph=dot(p,vec2(0.34,0.52))+2.4*sin(w1)+1.7*sin(w2+1.0)+2.0*sin(w3); vec2 g=vec2(0.34,0.52)+2.4*cos(w1)*vec2(0.031,-0.047)+1.7*cos(w2+1.0)*vec2(-0.057,-0.021)+2.0*cos(w3)*vec2(0.013,0.019); float am=0.17*m*(0.55+0.45*sin(w3*1.7+w1*0.6)); return vec3(am*(sin(ph)+0.25*sin(2.0*ph+0.9)), am*(cos(ph)+0.5*cos(2.0*ph+0.9))*g); }
/* the rose court: distance to its carved lines */
float courtD(vec2 q){ float r=length(q); if(r>64.0) return 9.0; float a=atan(q.x,q.y); const float k=0.5235987756; float b=a-k*floor(a/k+0.5); vec2 c=vec2(sin(b),cos(b))*r; float d=abs(r-55.0)-2.6; d=min(d, max(abs(length(c-vec2(0.0,40.0))-9.6)-0.75, 28.0-r)); d=min(d,abs(r-27.5)-1.3); float b2=a-k*(floor(a/k)+0.5); vec2 e=vec2(sin(b2),cos(b2))*r; d=min(d,max(abs(length(e-vec2(0.0,20.5))-5.2)-0.55,13.0-r)); d=min(d,abs(r-12.6)-0.9); d=min(d,length(e-vec2(0.0,49.0))-1.5); return min(d,r-5.4); }
/* the tracery stands out of the sand; sand has come over the wall and lies on a third of the rim, a tongue of it leads to the middle */
float courtT(vec2 q){ float r=length(q); if(r>64.0) return 0.0; return 1.20*smoothstep(0.80,-0.80,courtD(q))+0.45*smoothstep(5.6,5.0,r)+0.35*smoothstep(3.7,3.1,r); }
float courtS(vec2 q){ float r=length(q), s=dot(q,vec2(0.574,0.819))+4.0*sin(q.x*0.11-q.y*0.07+1.3)+2.5*sin(q.y*0.19-q.x*0.05); float a=1.85*smoothstep(16.0,54.0,s)*(1.0-smoothstep(62.0,96.0,r)); float al=dot(q,vec2(0.981,0.193)), l=(q.y*0.981-q.x*0.193+1.6*sin(al*0.13))/(4.5+0.07*al); float b=1.55*exp(-l*l)*smoothstep(3.0,11.0,al)*(1.0-smoothstep(58.0,96.0,r)); return max(a,b)-0.30; }
float courtH(vec2 p){ vec2 q=p-HC; if(dot(q,q)>9216.0) return 0.0; float a=courtT(q), b=courtS(q), h=max(0.30-abs(a-b),0.0); return max(a,b)+h*h/1.2; }
/* cymatics: the skin of a drum around the heart, one ringing in the other: value f, gradient */
vec3 chMode(vec2 q, vec4 m){ float r=length(q)+1e-4; vec2 er=q/r; float th=atan(q.x,-q.y), u=m.y*r-m.x*1.5708, ct=cos(m.x*th), st=sin(m.x*th), v=m.z*r, cu=cos(u); return vec3(cu*ct+m.w*cos(v), er*(-m.y*sin(u)*ct-m.w*m.z*sin(v))-vec2(-er.y,er.x)*(cu*m.x*st/r)); }
/* sand gathers where the skin is still, close around her and nowhere else: height, gradient, brightness of the line */
vec4 chladni(vec2 p, float slope2){ if(uCh.y<=0.0005) return vec4(0.0); vec2 q=p-HC; float r=length(q); if(r>140.0||r<58.0) return vec4(0.0); float am=uCh.y*(1.0-smoothstep(uCh.z-46.0,uCh.z,r))*(1.0-smoothstep(0.34,0.70,slope2))*smoothstep(58.0,68.0,r)*(1.0-smoothstep(82.0,140.0,r)); if(am<=0.0) return vec4(0.0); vec3 f=chMode(q,uChA); if(uCh.x>0.0) f=mix(f,chMode(q,uChB),uCh.x); float e=exp(-f.x*f.x*26.0); return vec4(am*(e-0.34), am*e*(-52.0*f.x)*f.yz, e*am/max(uCh.y,1e-4)); }
/* one wave of sand runs out from the heart, two smaller ones after it: height, slope along the radius */
vec2 wave(float r){ float x=r-uRing.x; if(uRing.z<=0.0||x>20.0||x<-56.0) return vec2(0.0); vec3 a=vec3(x/5.5,(x+16.0)/6.5,(x+33.0)/7.5), e=exp(-a*a)*vec3(1.0,0.46,0.20)*uRing.z*smoothstep(62.0,92.0,r); return vec2(e.x+e.y+e.z,-2.0*(e.x*a.x/5.5+e.y*a.y/6.5+e.z*a.z/7.5)); }
`;
export const LIGHT_GLSL = /* glsl */ `
uniform highp sampler2D tGsm, tGsmB; uniform sampler2D tTer; uniform vec4 uGs; /* cos, sin of the sun's height, on, radius per metre */ uniform vec3 uSunC, uMoonD, uMoonC; uniform sampler2D tAmb; uniform float uNight; uniform vec4 uGw; /* shadow window: offset, height; moon shadows, _ */ uniform vec4 uRing2; /* radius of the wave, its light */
vec3 gsQ(vec3 w){ return vec3((380.0-w.x)/800.0,(w.y*uGs.x+w.z*uGs.y+uGw.x)/uGw.y,w.z*uGs.x-w.y*uGs.y); }
bool gsOff(){ return uGs.z<0.5&&uGw.z<=0.0; }
float giantSh(vec3 w, float rnd, float bias){ vec3 q=gsQ(w); if(q.x<0.004||q.x>0.996||q.y<0.004||q.y>0.996||gsOff()) return 1.0; float b=textureLod(tGsmB,q.xy,0.0).r; if(q.z<b+bias) return 1.0; float rad=clamp((q.z-b)*uGs.w,0.10,7.0); float s=0.0; for(int i=0;i<6;i++){ float a=6.2831853*(rnd+float(i)*0.381966), r=sqrt((float(i)+0.5)/6.0)*rad; s+=step(q.z,textureLod(tGsm,q.xy+vec2(cos(a),sin(a))*r/vec2(800.0,uGw.y),0.0).r+bias); } return s/6.0; }
float giantSh1(vec3 w){ vec3 q=gsQ(w); if(q.x<0.004||q.x>0.996||q.y<0.004||q.y>0.996||gsOff()) return 1.0; if(q.z<textureLod(tGsmB,q.xy,0.0).r) return 1.0; return step(q.z,textureLod(tGsm,q.xy,0.0).r+0.5); }
vec4 terTx(vec2 p){ return textureLod(tTer,(p*0.2+0.5)/1024.0,0.0); }
float terSh(vec4 t, float above){ float s=t.x-above, w=0.28+t.y*0.007; return uGs.z<0.5?0.0:1.0-smoothstep(-0.25*w,w,s-0.10); }
float moonSh(vec3 w, vec4 t, float rnd){ if(uGw.z<=0.0) return 1.0; float s=1.0-smoothstep(-0.4,0.9+t.y*0.012,t.w-w.y-0.2); if(s>0.01) s*=giantSh(w,rnd,1.2); return mix(1.0,s,uGw.z); }
/* the heart in the court is a lamp close to the ground: height over the floor, power, 1 / reach^2, how far the gold has run through the tracery */
uniform vec4 uHrt; uniform vec4 uWit; /* the one who waits: her feet, lifted arms */
#define LAMP vec3(0.0,uHrt.x-36.0,-355.0)
#define GOLD vec3(1.0,0.585,0.235)
/* white gold close by, amber far out */ vec3 goldAt(float r2){ return mix(vec3(1.0,0.70,0.38),vec3(1.0,0.47,0.135),clamp(sqrt(r2)*0.0085,0.0,1.0)); }
vec3 heartL(vec3 w, vec3 n){ vec3 d=LAMP-w; float r2=dot(d,d); return goldAt(r2)*uHrt.y*max(dot(n,d)/sqrt(r2)*0.94+0.06,0.0)/(1.0+r2*uHrt.z); }
float land5(vec2 p){ return textureLod(tTer,(p*0.2+0.5)/1024.0,0.0).z; }
/* the running wave throws its light flat over the ground: direction and strength at a point */
vec4 ringD(vec3 w, float gy){ vec2 q=w.xz-vec2(0.0,-355.0); float r=length(q)+1e-3; vec3 d=vec3(q/r*(uRing2.x-r),gy+3.2-w.y); d=d.xzy; float s=length(d); return vec4(d/s,uRing2.y/(1.0+s*0.22+s*s*0.0011)); }
vec3 ringL(vec3 w, vec3 n, float gy){ if(uRing2.y<=0.001) return vec3(0.0); vec4 k=ringD(w,gy); return vec3(1.0,0.60,0.25)*k.w*max(dot(n,k.xyz)*0.92+0.08,0.0); }
/* her outline, in metres: a robe, a scarf, two lifted arms */
float seg2(vec2 p, vec2 a, vec2 b, float r0, float r1){ vec2 q=p-a, d=b-a; float t=clamp(dot(q,d)/dot(d,d),0.0,1.0); return length(q-d*t)-mix(r0,r1,t); }
float outline(vec2 u){ float x=abs(u.x), d=length((u-vec2(0.0,1.640))*vec2(1.0,0.90))-0.115; d=min(d,seg2(vec2(x,u.y),vec2(0.0,1.30),vec2(0.0,1.52),0.075,0.06)); d=min(d,max((x-mix(0.360,0.170,smoothstep(0.0,0.92,u.y))-0.05*smoothstep(1.02,1.30,u.y)+0.10*smoothstep(1.30,1.46,u.y))*0.95,max(-u.y,u.y-1.44))); float k=uWit.w; vec2 el=mix(vec2(0.30,1.10),vec2(0.45,1.46),k), ha=mix(vec2(0.26,0.86),vec2(0.60,1.98),k); d=min(d,seg2(vec2(x,u.y),vec2(0.17,1.37),el,0.075,0.062)); d=min(d,seg2(vec2(x,u.y),el,ha,0.060,0.030)); return d; }
/* light from a small lamp makes giants of us: how much of it she takes from a point */
float witSh(vec3 w){ vec3 L=LAMP; L.y=mix(L.y,-36.98,uNight); vec3 r=w-L; vec2 a=uWit.xz-L.xz; float D=length(a); a/=D; float k=dot(r.xz,a); if(k<D) return 0.0; float t=D/k, u=dot(r.xz,vec2(-a.y,a.x))*t; if(abs(u)>1.45) return 0.0; float v=L.y+r.y*t-uWit.y; if(v>2.9) return 0.0; float s=min(v>-0.05?outline(vec2(u,v)*mix(vec2(1.0),vec2(0.60,0.79),uNight)):9.0,max(abs(u)-0.78,v-0.10)), p=0.016+0.034*(1.0-t); return smoothstep(p,-p,s); }
/* and the rider, when she comes near it at night */
float ridSh(vec3 w){ vec3 L=LAMP, r=w-L; vec2 a=uPlayer.xz-L.xz; float D=length(a); if(D<6.0||D>110.0||uNight<0.01) return 0.0; a/=D; float k=dot(r.xz,a); if(k<D+0.4) return 0.0; float t=D/k, u=dot(r.xz,vec2(-a.y,a.x))*t; if(abs(u)>1.4) return 0.0; float v=L.y+r.y*t-uPlayer.y; if(v>2.3||v<-0.5) return 0.0; float s=min(seg2(vec2(u,v),vec2(0.0,0.5),vec2(0.0,1.45),0.30,0.24),length(vec2(u,v-1.80))-0.17); s=min(s,seg2(vec2(abs(u),v),vec2(0.0,0.12),vec2(0.85,0.16),0.07,0.02)); return smoothstep(0.07,-0.07,s)*uNight*smoothstep(110.0,70.0,D)*smoothstep(6.0,9.0,D); }
/* a low sun in dust is a wide lamp: the glow around it reaches into every shadow that is not too deep */
float glowV(vec4 t, float y){ return 1.0-0.92*smoothstep(0.13,0.62,uGs.y/uGs.x+max(t.w-y,0.0)/max(t.y,6.0)); }
vec3 glowC(){ return texelFetch(tAmb,ivec2(1,0),0).rgb*uGs.z; }
float glowN(vec3 n, float var){ float c=dot(n,vec3(0.0,0.2873,-0.9578))*0.94+0.06; return 0.5*(c+sqrt(c*c+0.5*var+1e-5)); }
/* rows of small lamps at the feet of the keepers: middle xz, direction xz */
uniform vec4 uLamps[7]; uniform float uLampI;
vec3 lampL(vec3 w, vec3 n, float y0){ float s=0.0; for(int i=0;i<7;i++){ vec2 d=w.xz-uLamps[i].xy; float q=dot(d,d); if(q>2600.0) continue; float t=clamp(dot(d,uLamps[i].zw),-7.5,7.5); vec3 e=vec3(uLamps[i].x+uLamps[i].z*t-w.x,y0+0.8-w.y,uLamps[i].y+uLamps[i].w*t-w.z); float r2=dot(e,e)+0.5; float k=max(1.0-r2/2600.0,0.0); s+=k*k*(0.18+max(dot(n,e)/sqrt(r2),0.0))/(r2+5.0); } return vec3(1.0,0.47,0.15)*s*uLampI; }
/* sky light on a normal: three broad regions taken from the real sky */
vec3 skyAmb(vec3 n){ vec3 uSkyUp=texelFetch(tAmb,ivec2(0,0),0).rgb, uSkyHz=texelFetch(tAmb,ivec2(1,0),0).rgb, uSkyBk=texelFetch(tAmb,ivec2(2,0),0).rgb; float up=0.5+0.5*n.y; float s=0.5-0.5*n.z; vec3 h=mix(uSkyBk,uSkyHz,s*s*(3.0-2.0*s)); return mix(h*0.5,mix(h,uSkyUp,0.62),up); }
/* the lit dunes answer from below, on the sunward right */
vec3 bounce(vec3 n){ float b=max(0.36+0.64*dot(n,vec3(0.50,-0.46,0.733)),0.0); return uSunC*vec3(0.60,0.43,0.31)*0.034*b*b*uGs.z; }
vec3 shade(vec3 n, vec3 w, vec4 tt){ return skyAmb(n)*0.75+glowC()*glowV(tt,w.y)*glowN(n,0.02)*0.8+bounce(n); }
`;
