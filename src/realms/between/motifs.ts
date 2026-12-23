import type { RealmId } from '../../core/types';

type C3 = [number, number, number];
/** what each world lends to the tunnel: number of its pattern, colours of thread, glow and ground, foils and depth of its rings */
export interface World { k: number; c: [C3, C3, C3]; ring: [number, number] }
export const WORLDS: Record<RealmId, World> = {
  test: { k: 0, c: [[1, 0.70, 0.36], [0.72, 0.85, 1], [0.03, 0.03, 0.05]], ring: [0, 0] },
  between: { k: 0, c: [[1, 0.70, 0.36], [0.72, 0.85, 1], [0.03, 0.03, 0.05]], ring: [0, 0] },
  nave: { k: 1, c: [[1, 0.52, 0.20], [0.92, 0.12, 0.52], [0.10, 0.015, 0.09]], ring: [8, 0.085] },
  sea: { k: 2, c: [[0.70, 0.86, 1], [0.12, 0.62, 0.80], [0.008, 0.045, 0.085]], ring: [3, 0.03] },
  garden: { k: 3, c: [[1, 0.72, 0.28], [0.62, 0.86, 0.22], [0.045, 0.055, 0.012]], ring: [5, 0.05] },
  dunes: { k: 4, c: [[1, 0.62, 0.24], [1, 0.34, 0.10], [0.10, 0.042, 0.012]], ring: [2, 0.02] },
  deep: { k: 5, c: [[1, 0.62, 0.24], [1, 0.31, 0.06], [0.016, 0.008, 0.007]], ring: [0, 0] },
  night: { k: 6, c: [[0.82, 0.88, 1], [1, 0.72, 0.42], [0.022, 0.018, 0.016]], ring: [0, 0] },
  eye: { k: 7, c: [[1, 0.88, 0.70], [1, 0.62, 0.26], [0.07, 0.045, 0.02]], ring: [12, 0.03] },
};

/**
 * Patterns on the wall of the tunnel. q = (turns around, metres along), X and Y = change of q per pixel to the right and
 * up, a c g = colours of thread, glow and ground. Everything is a line with a known gradient, so it stays a hairline near
 * and settles into its mean far away. Whatever is long is long in the direction of travel: that is what survives speed.
 */
export const MOTIF_GLSL = /* glsl */ `
#define CIRC 56.549
/* a line where f = 0. d = change of f per pixel, w = width in units of f */
float hr(float f, vec2 d, float w){ float k=max(length(d),1e-7), p=w/k, s=max(p*0.5,0.64), e=f/k; return exp(-min(e*e/(s*s),40.0))*min(1.0,p*0.88); }
/* a comb of such lines, one in the middle of every unit */
float cmb(float u, vec2 d, float w){ return mix(hr(fract(u)-0.5,d,w),w,smoothstep(0.30,0.75,length(d))); }
float n2(vec2 p){ return textureLod(tNoise2,p,0.0).r; }
/* one star per cell, some empty. N = cells around, cells per metre */
float str(vec2 q, vec2 X, vec2 Y, vec2 N, float keep, float size, out vec3 h){ vec2 g=q*N, id=floor(g); id.x=mod(id.x,N.x); h=l_hash32(id+N); if(h.z>keep) return 0.0; vec2 e=(fract(g)-0.5-(h.xy-0.5)*0.6)/N; float D=X.x*Y.y-X.y*Y.x; if(abs(D)<1e-12) return 0.0; vec2 p=vec2(e.x*Y.y-e.y*Y.x,X.x*e.y-X.y*e.x)/D; float m=size/max(max(length(X*vec2(CIRC,1.0)),length(Y*vec2(CIRC,1.0))),1e-6); return exp(-min(dot(p,p)/max(0.55,m*m*0.25),40.0))*clamp(m,0.05,1.0); }
/* pointed arch that opens along y: distance and gradient */
vec3 arc(vec2 p, float w, float y){ float x=abs(p.x), s=p.x<0.0?-1.0:1.0; if(p.y<y) return vec3(x-w,s,0.0); vec2 e=vec2(x+w,p.y-y); float l=length(e); return vec3(l-2.0*w,e.x*s/l,e.y/l); }

vec3 mNave(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ const float N=10.0, H=12.0; const vec2 M=vec2(CIRC,1.0); vec2 dx=X*M, dy=Y*M; vec2 id=vec2(floor(q.x*N),floor(q.y/H)); vec2 p=vec2((fract(q.x*N)-0.5)*CIRC/N,fract(q.y/H)*H); float hw=l_hash12(id+3.0), fp=max(length(dx),length(dy));
  #define G2(v) vec2(dot(v,dx),dot(v,dy))
  vec3 o=arc(p,2.42,6.4); float ln=hr(o.x,G2(o.yz),0.050)*1.6+hr(o.x+0.17,G2(o.yz),0.022)*0.8; float sd=p.x<0.0?-1.0:1.0; vec3 l=arc(vec2(abs(p.x)-1.21,p.y),1.06,5.0); vec2 lg=vec2(l.y*sd,l.z); ln+=hr(l.x,G2(lg),0.034); vec2 e=p-vec2(0.0,7.75); float r=length(e); vec2 rg=e/max(r,1e-3); ln+=hr(r-0.98,G2(rg),0.034); float an=atan(e.y,e.x); vec2 f=vec2(cos((fract(an/L_TAU*6.0)-0.5)*L_TAU/6.0),sin((fract(an/L_TAU*6.0)-0.5)*L_TAU/6.0))*r-vec2(0.58,0.0); ln+=hr(length(f)-0.31,vec2(fp*0.7),0.024)*step(r,0.98);
  /* glass between the leads */ vec2 k=vec2(p.x+p.y*0.42,p.x-p.y*0.42)/0.74; vec2 ki=floor(k); float h=l_hash12(ki+id*17.0), aa=fp/0.74; vec2 ed=0.5-abs(fract(k)-0.5); float lead=mix(smoothstep(0.02,0.05+aa,min(ed.x,ed.y)),0.80,smoothstep(0.25,0.7,aa)); vec3 gl=h<0.30?vec3(1.0,0.045,0.075):h<0.62?vec3(0.11,0.15,1.0):h<0.86?vec3(0.62,0.07,0.95):vec3(1.0,0.48,0.10); gl=mix(gl,vec3(0.60,0.11,0.60),smoothstep(0.3,0.9,aa)); float in1=smoothstep(fp,-fp,l.x+0.04)*step(0.35,p.y), in2=smoothstep(fp,-fp,length(f)-0.29)*step(r,0.95); vec3 rs=mix(vec3(1.0,0.10,0.30),vec3(0.20,0.22,1.0),step(0.5,fract(an/L_TAU*3.0)));
  float lit=0.10+1.5*hw*hw; return a*ln*(0.75+0.9*hw)+(gl*in1*lead*(0.35+0.9*l_sq(fract(h*13.7)))+rs*in2)*lit; }

vec3 mSea(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ vec3 o=vec3(0.0); for(int i=0;i<2;i++){ float k=i==0?1.0:2.0; vec2 s1=vec2(3.0*k,k/92.0), s2=vec2(2.0*k,k/61.0), t1=vec2(uTime*0.010,-uTime*0.05), t2=vec2(0.37-uTime*0.012,uTime*0.04);
  #define SW(p) (textureLod(tNoise2,(p)*s1+t1,lo).r-textureLod(tNoise2,(p)*s2+t2,lo).r)
  float lo=max(0.0,log2(max(length(X*s1),length(Y*s1))*512.0)-0.3); float f=SW(q), fx=SW(q+X)-f, fy=SW(q+Y)-f; vec2 d=vec2(fx,fy); float far=smoothstep(0.03,0.16,length(d)); o+=(a*mix(hr(f,d,0.0075),0.05,far)*1.7+c*exp(-abs(f)*26.0)*0.20)*(i==0?1.0:0.5); }
  float sw=n2(vec2(q.x*2.0,q.y/210.0-uTime*0.03)); return o*(0.35+1.5*smoothstep(0.35,0.7,sw))+c*0.05*sw; }

vec3 mGarden(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ const float N=30.0; vec2 gi=floor(vec2(q.x*5.0,q.y/95.0)); vec3 h=l_hash32(vec2(mod(gi.x,5.0),gi.y)+7.0); vec2 ce=(gi+0.5+(h.xy-0.5)*0.35)/vec2(5.0,1.0/95.0);
  #define GR(p,v) { vec2 e_=((p)-ce)*vec2(CIRC,1.0/8.0); v=(p).x*N+3.4*n2(vec2((p).x*2.0,(p).y/170.0))+(h.z-0.35)*13.0*exp(-dot(e_,e_)/7.0); }
  float f,fx,fy; GR(q,f) GR(q+X,fx) GR(q+Y,fy) vec2 d=vec2(fx,fy)-f; float id=mod(floor(f),N), w=l_hash11(id+2.0); float ln=cmb(f,d,0.040)*(0.5+2.2*w*w)+cmb(f*3.0,d*3.0,0.05)*0.30; float b=fract(f+0.5); b=mix(b*b,0.33,smoothstep(0.3,0.8,length(d))); vec3 s; float gl=str(q,X,Y,vec2(70.0,0.16),0.16,0.05,s); return a*ln+c*b*0.075*(0.4+w)+mix(a,c,s.x)*gl*5.0; }

vec3 mDunes(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ const float N=46.0;
  #define DN(p) ((p).x*N+(p).y/17.0+4.6*n2(vec2((p).x*2.0,(p).y/150.0))+0.9*n2(vec2((p).x*5.0,(p).y/37.0)))
  float f=DN(q); vec2 d=vec2(DN(q+X),DN(q+Y))-f; float k=length(d), r=fract(f+0.5); float lee=smoothstep(0.70-k,0.74+k,r)*smoothstep(1.0,0.97-k,r), sl=r*0.42; float s=mix(sl*0.35+lee,0.32,smoothstep(0.35,0.9,k)); float big=n2(vec2(q.x*2.0+0.3,q.y/230.0)); vec3 h; float gl=str(q,X,Y,vec2(260.0,0.9),0.10,0.02,h); return mix(c,a,0.35+0.65*big)*s*(0.05+0.62*l_sq(big))+a*hr(r-0.985,d,0.030)*0.9*big+a*gl*6.0*big; }

/* inside the ring: golden ringlets with true gaps between them and stars behind the gaps, all of it running to one point.
   Their bends are computed, not looked up: fine grooves show every step of an 8 bit texture */
float ringlet(vec2 p, out vec2 g){ vec4 k=vec4(1.0,2.0,3.0,5.0), w=vec4(0.0130,-0.0210,0.0340,-0.0570), A=vec4(0.44,0.27,0.15,0.07), t=p.x*L_TAU*k+p.y*w+vec4(0.0,1.7,4.0,2.2); vec4 c=cos(t); g=vec2(16.0+L_TAU*dot(A*k,c),dot(A*w,c)); return p.x*16.0+dot(A,sin(t)); }
vec3 mDeep(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ const float N=16.0, K=9.0; vec2 gr0; float f=ringlet(q,gr0); vec2 d=vec2(dot(gr0,X),dot(gr0,Y)); float k=max(length(d),1e-5), id=mod(floor(f),N); vec2 h=l_hash22(vec2(id,5.0)); float x=fract(f)-0.5, wd=0.15+0.31*h.x, m=mix(smoothstep(wd+k*0.6,wd-k*0.6,abs(x)),wd*2.0,smoothstep(0.5,1.2,k));
  /* every ringlet is spun of grooves, few of them bright */ float t=f*K, h2=l_hash11(mod(floor(t),N*K)+3.0), h3=l_hash11(mod(floor(t*3.0),N*K*3.0)+31.0); float ln=cmb(t,d*K,0.12)*(0.08+3.4*h2*h2*h2)+cmb(t*3.0,d*K*3.0,0.20)*(0.05+1.0*h3*h3*h3);
  float sl=smoothstep(0.32,0.68,n2(vec2(q.x*2.0+0.2,q.y/230.0))), dust=textureLod(tNoise2,vec2(f*0.31,q.y/55.0),max(log2(k*320.0),1.5)).g, key=0.07+1.35*sl*sl;
  vec3 deep=mix(c*0.30,a,0.15+0.85*h2), o=(deep*(0.030+0.13*dust*dust+0.10*h.y*smoothstep(0.35,0.75,dust))+mix(c,mix(a,vec3(1.0,0.86,0.62),h2*h2),0.35+0.65*h2)*ln*0.72)*m*key*(0.45+1.0*h.y); o+=mix(a,vec3(1.0,0.90,0.70),0.4)*hr(abs(x)-wd,d*sign(x),0.016)*(0.05+1.5*sl*sl);
  vec3 s,u; float s1=str(q,X,Y,vec2(96.0,0.22),0.24,0.05,s), ic=str(q,X,Y,vec2(260.0,0.9),0.06,0.02,u); return o+mix(T_COOL,vec3(1.0,0.72,0.46),step(0.72,s.x))*s1*(1.0-m)*(1.4+7.0*pow(fract(s.z*37.0),4.0))+vec3(1.0,0.84,0.58)*ic*m*sl*4.0; }

vec3 mNight(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ vec3 h,h2; float s1=str(q,X,Y,vec2(120.0,0.30),0.20,0.04,h), s2=str(q+vec2(0.017,1.3),X,Y,vec2(260.0,0.8),0.12,0.025,h2); vec3 o=mix(a,c,step(0.6,h.x))*s1*(1.6+7.0*pow(fract(h.z*41.0),4.0))+a*s2*1.8; const float N=11.0, H=26.0; float i=floor(q.x*N), y=q.y/H, j=floor(y), v=fract(y); i=mod(i,N); float x0=l_hash12(vec2(i,j))-0.5, x1=l_hash12(vec2(i,j+1.0))-0.5; float on=step(0.42,l_hash12(vec2(i+40.0,j))); float cx=mix(x0,x1,v)*0.8; float f=fract(q.x*N)-0.5-cx; vec2 d=vec2(X.x,Y.x)*N-(x1-x0)*0.8/H*vec2(X.y,Y.y); o+=mix(a,c,0.35)*hr(f,d,0.0045)*on*0.8*smoothstep(0.0,0.05,v)*smoothstep(1.0,0.95,v);
  vec2 e=vec2(f*CIRC/N,(v<0.5?v:v-1.0)*H); vec2 M=vec2(CIRC,1.0); float D=X.x*Y.y-X.y*Y.x; e/=M; vec2 p=abs(D)<1e-12?vec2(99.0):vec2(e.x*Y.y-e.y*Y.x,X.x*e.y-X.y*e.x)/D; o+=c*exp(-min(dot(p,p)*0.5,40.0))*6.0; float du=n2(vec2(q.x+q.y*0.0011,q.y/420.0)); return o+(g*5.0+c*0.10)*l_sq(du)*0.7*smoothstep(0.35,0.75,n2(vec2(q.x*4.0,q.y/90.0))); }

vec3 mEye(vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ float w=n2(vec2(q.x*4.0,q.y/70.0)); vec3 o=vec3(0.0); for(int i=0;i<2;i++){ float s=i==0?1.0:-1.0; float u=q.x*64.0+s*(0.9*sin(q.y*0.085)+1.4*w); vec2 d=64.0*vec2(X.x,Y.x)+s*0.9*0.085*cos(q.y*0.085)*vec2(X.y,Y.y); float h=l_hash11(mod(floor(u),64.0)+float(i)*70.0); o+=mix(a,c,h)*cmb(u,d,0.050)*(0.25+2.2*h*h*h); } float y=q.y/58.0, z=(fract(y)-0.5)*58.0+(abs(fract(q.x*28.0)-0.5)*2.0-0.5)*3.6; vec2 dz=vec2(X.y,Y.y)+(fract(q.x*28.0)<0.5?-1.0:1.0)*201.6*vec2(X.x,Y.x); o+=a*(hr(z,dz,0.09)*2.4+hr(z-1.6,dz,0.05)*0.9); return o+c*0.10*w*w+a*exp(-abs(z)*0.35)*0.10; }

vec3 motif(int k, vec2 q, vec2 X, vec2 Y, vec3 a, vec3 c, vec3 g){ if(k==1) return mNave(q,X,Y,a,c,g); if(k==2) return mSea(q,X,Y,a,c,g); if(k==3) return mGarden(q,X,Y,a,c,g); if(k==4) return mDunes(q,X,Y,a,c,g); if(k==5) return mDeep(q,X,Y,a,c,g); if(k==6) return mNight(q,X,Y,a,c,g); if(k==7) return mEye(q,X,Y,a,c,g); return a*cmb(q.x*40.0,40.0*vec2(X.x,Y.x),0.04)*0.6; }
`;
