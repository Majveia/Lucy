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
uniform vec4 uChA, uChB; /* n, k, (a,b) of the plate; two figures */ uniform vec4 uCh; /* mix, amplitude, front radius, glow */
/* low swells, nine metres long, that die on steep ground: value, gradient */
vec3 und(vec2 p, vec2 gR){ float s=dot(gR,gR); float m=1.0-smoothstep(0.05,0.17,s); if(m<=0.0) return vec3(0.0); float w1=dot(p,vec2(0.031,-0.047)), w2=dot(p,vec2(-0.057,-0.021)), w3=dot(p,vec2(0.013,0.019)); float ph=dot(p,vec2(0.34,0.52))+2.4*sin(w1)+1.7*sin(w2+1.0)+2.0*sin(w3); vec2 g=vec2(0.34,0.52)+2.4*cos(w1)*vec2(0.031,-0.047)+1.7*cos(w2+1.0)*vec2(-0.057,-0.021)+2.0*cos(w3)*vec2(0.013,0.019); float am=0.17*m*(0.55+0.45*sin(w3*1.7+w1*0.6)); return vec3(am*(sin(ph)+0.25*sin(2.0*ph+0.9)), am*(cos(ph)+0.5*cos(2.0*ph+0.9))*g); }
/* the rose court: distance to its carved lines */
float courtD(vec2 q){ float r=length(q); if(r>64.0) return 9.0; float a=atan(q.x,q.y); const float k=0.5235987756; float b=a-k*floor(a/k+0.5); vec2 c=vec2(sin(b),cos(b))*r; float d=abs(r-55.0)-2.6; d=min(d, max(abs(length(c-vec2(0.0,40.0))-9.6)-0.75, 28.0-r)); d=min(d,abs(r-27.5)-1.3); float b2=a-k*(floor(a/k)+0.5); vec2 e=vec2(sin(b2),cos(b2))*r; d=min(d,max(abs(length(e-vec2(0.0,20.5))-5.2)-0.55,13.0-r)); d=min(d,abs(r-12.6)-0.9); d=min(d,length(e-vec2(0.0,49.0))-1.5); return min(d,r-5.4); }
float courtH(vec2 p){ vec2 q=p-vec2(0.0,-355.0); float r=length(q); if(r>64.0) return 0.0; float d=courtD(q); return 0.42*smoothstep(0.35,-0.35,d)+0.45*smoothstep(5.6,5.2,r)+0.35*smoothstep(3.7,3.3,r); }
/* cymatics: a drum skin around the heart, square plates beyond. value f, gradient */
vec3 chMode(vec2 q, vec4 m){ float r=length(q)+1e-4; vec2 er=q/r; vec3 A=vec3(0.0), B=vec3(0.0); float w=smoothstep(78.0,132.0,r);
  if(w<1.0){ float th=atan(q.x,-q.y); float x=m.y*r/(m.x+0.6); float q4=x*x*x*x; float env=q4/(1.0+q4); float dn=4.0*x*x*x*m.y/(m.x+0.6)/((1.0+q4)*(1.0+q4)); float cr=cos(m.y*r-m.x*1.5708), sr=sin(m.y*r-m.x*1.5708), ct=cos(m.x*th), st=sin(m.x*th); float R=env*cr; A=vec3(R*ct, er*((dn*cr-env*m.y*sr)*ct)+vec2(-er.y,er.x)*(R*m.x*st/r)); }
  if(w>0.0){ vec2 c1=cos(q*m.z), s1=sin(q*m.z), c2=cos(q*m.w), s2=sin(q*m.w); B=vec3(c1.x*c2.y+c2.x*c1.y, -m.z*s1.x*c2.y-m.w*s2.x*c1.y, -m.w*c1.x*s2.y-m.z*c2.x*s1.y)*0.62; }
  float dw=0.0; { float t=clamp((r-78.0)/54.0,0.0,1.0); dw=6.0*t*(1.0-t)/54.0; } return vec3(mix(A.x,B.x,w), mix(A.yz,B.yz,w)+(B.x-A.x)*dw*er); }
/* sand gathers where the plate is still: height, gradient, brightness of the line */
vec4 chladni(vec2 p, float slope2){ if(uCh.y<=0.0005) return vec4(0.0); vec2 q=p-vec2(0.0,-355.0); float r=length(q); float am=uCh.y*(1.0-smoothstep(uCh.z-46.0,uCh.z,r))*(1.0-smoothstep(0.34,0.70,slope2))*smoothstep(58.0,66.0,r); if(r>1500.0||am<=0.0) { if(r<66.0&&r>5.0){ vec3 g0=chMode(q,uChA); if(uCh.x>0.0) g0=mix(g0,chMode(q,uChB),uCh.x); return vec4(0.0,0.0,0.0,exp(-g0.x*g0.x*42.0)*step(r,uCh.z)); } return vec4(0.0); } vec3 f=chMode(q,uChA); if(uCh.x>0.0) f=mix(f,chMode(q,uChB),uCh.x); float e=exp(-f.x*f.x*26.0); return vec4(am*(e-0.34), am*e*(-52.0*f.x)*f.yz, e*am/max(uCh.y,1e-4)); }
`;
export const LIGHT_GLSL = /* glsl */ `
uniform highp sampler2D tGsm, tGsmB; uniform sampler2D tTer; uniform vec4 uGs; /* cos, sin of the sun's height, on, radius per metre */ uniform vec3 uSunC, uMoonD, uMoonC; uniform sampler2D tAmb; uniform float uNight; uniform vec4 uGw; /* shadow window: offset, height; moon shadows, light of the heart */
vec3 gsQ(vec3 w){ return vec3((380.0-w.x)/800.0,(w.y*uGs.x+w.z*uGs.y+uGw.x)/uGw.y,w.z*uGs.x-w.y*uGs.y); }
bool gsOff(){ return uGs.z<0.5&&uGw.z<=0.0; }
float giantSh(vec3 w, float rnd, float bias){ vec3 q=gsQ(w); if(q.x<0.004||q.x>0.996||q.y<0.004||q.y>0.996||gsOff()) return 1.0; float b=textureLod(tGsmB,q.xy,0.0).r; if(q.z<b+bias) return 1.0; float rad=clamp((q.z-b)*uGs.w,0.10,7.0); float s=0.0; for(int i=0;i<6;i++){ float a=6.2831853*(rnd+float(i)*0.381966), r=sqrt((float(i)+0.5)/6.0)*rad; s+=step(q.z,textureLod(tGsm,q.xy+vec2(cos(a),sin(a))*r/vec2(800.0,uGw.y),0.0).r+bias); } return s/6.0; }
float giantSh1(vec3 w){ vec3 q=gsQ(w); if(q.x<0.004||q.x>0.996||q.y<0.004||q.y>0.996||gsOff()) return 1.0; if(q.z<textureLod(tGsmB,q.xy,0.0).r) return 1.0; return step(q.z,textureLod(tGsm,q.xy,0.0).r+0.5); }
vec4 terTx(vec2 p){ return textureLod(tTer,(p*0.2+0.5)/1024.0,0.0); }
float terSh(vec4 t, float above){ float s=t.x-above, w=0.28+t.y*0.007; return uGs.z<0.5?0.0:1.0-smoothstep(-0.25*w,w,s-0.10); }
float moonSh(vec3 w, vec4 t, float rnd){ if(uGw.z<=0.0) return 1.0; float s=1.0-smoothstep(-0.4,0.9+t.y*0.012,t.w-w.y-0.2); if(s>0.01) s*=giantSh(w,rnd,1.2); return mix(1.0,s,uGw.z); }
/* once awake, the heart is the lamp of the night */
vec3 heartL(vec3 w, vec3 n){ vec3 d=vec3(0.0,-25.0,-355.0)-w; float r2=dot(d,d); return vec3(1.0,0.50,0.17)*uGw.w*max(dot(n,d)/sqrt(r2)*0.92+0.08,0.0)/(1.0+r2/6500.0); }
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
