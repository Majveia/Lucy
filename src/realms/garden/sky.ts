import { ATMOSPHERE_GLSL } from '../../core/atmosphere';
import { GARDEN } from './shared';

/** The rose the woken flock writes across the sky: three wheels of petals, each wider than the last, turning against each other.
 *  Its centre is always the light in the tree as you see it, like a halo; its unit is the width of the crown. */
export const SKYROSE = /* glsl */ `
const vec4 RS_0=vec4(1.06,1.46,12.0,0.0105), RS_1=vec4(1.54,2.16,12.0,-0.0074), RS_2=vec4(2.26,3.20,18.0,0.0052); /* foot, tip, petals, turn */
vec4 rs_ring(int j){ return j==0?RS_0:j==1?RS_1:RS_2; }
float rs_unit(){ return clamp(atan(262.0/max(distance(uCam,vec3(0.0,G_TREEY+190.0,0.0)),1.0)),0.27,0.56); }
/* how high a petal stands at x (-1..1 across it) */
float rs_petal(float x, float sharp){ x=min(abs(x),1.0); return pow(max(1.0-pow(x,1.0+sharp),0.0),0.55); }
void rs_axes(out vec3 D, out vec3 X, out vec3 Y){ D=normalize(vec3(0.0,G_TREEY+176.0,0.0)-uCam); X=normalize(vec3(-D.z,0.0,D.x)+vec3(1e-4,0.0,0.0)); Y=cross(X,D); if(Y.y<0.0) Y=-Y; }
`;

/** Evening air: atmosphere, high ice clouds combed by the wind, and the stars that wait behind them. */
export const HEAVEN = SKYROSE + /* glsl */ `
/* light that stays in the air where the sparks fly */
vec3 g_rose(vec3 d){ if(uSpark.y<=0.0) return vec3(0.0); vec3 D,X,Y; rs_axes(D,X,Y); float U=rs_unit(), th=acos(clamp(dot(d,D),-1.0,1.0))/U; if(th>3.6||th<0.8) return vec3(0.0); float a=atan(dot(d,Y),dot(d,X)); vec3 o=vec3(0.0); for(int j=0;j<3;j++){ vec4 R=rs_ring(j); float open=smoothstep(0.0,1.0,uSpark.x*2.1-float(j)*0.42); if(open<=0.0) continue; float x=fract((a+uTime*R.w)*R.z/L_TAU+(j==1?0.5:0.0))*2.0-1.0; float r=th/mix(0.55,1.0,open); float e=R.x+(R.y-R.x)*rs_petal(x,0.7), e2=R.x+(R.y-R.x)*0.60*rs_petal(x*1.55,0.4)*step(abs(x),0.645); float w=0.020+0.012*float(j); float n=0.45+1.1*textureLod(tNoise2,vec2(a*0.32+float(j)*0.3,r*0.5-uTime*0.004),0.0).r; float body=smoothstep(e,e-(R.y-R.x)*0.9,r)*smoothstep(R.x-0.02,R.x+0.03,r); float m=textureLod(tNoise2,vec2(a*0.95+float(j)*0.21,uTime*0.006+float(j)*0.5),1.5).r, k1=smoothstep(0.30,0.68,m); float q=clamp((r-R.x)/max(e-R.x,1e-3),0.0,1.0); /* veins run up the veil of each petal */ float vn=0.55+0.45*cos(x*14.0*(1.0-0.45*q)+sin(r*9.0)*0.5); float veil=smoothstep(e+0.01,e-0.05,r)*smoothstep(R.x-0.02,R.x+0.03,r)*(0.12+0.88*q*q)*vn; o+=mix(vec3(1.0,0.50,0.16),vec3(1.0,0.64,0.32),float(j)*0.4)*open*n*(0.100*k1*exp(-l_sq((r-e)/(w*(0.7+0.9*k1))))+0.060*k1*exp(-l_sq((r-e2)/(w*0.9)))+0.055*k1*exp(-l_sq((r-R.x)/(w*0.7)))+0.062*veil*(1.0-0.22*float(j))); } return o*uSpark.y*(1.0+uGoldF.w*(0.5*uBeat.x+0.4*uSpectrum.y)); }

vec3 g_stars(vec3 d){ vec3 o=vec3(0.0); vec3 a=abs(d); float m=max(a.x,max(a.y,a.z)); vec3 q=d/m; vec2 f; float s; if(m==a.x){ f=q.yz; s=q.x*3.0; } else if(m==a.y){ f=q.xz; s=q.y*5.0; } else { f=q.xy; s=q.z*7.0; }
  for(int L=0;L<2;L++){ float N=L==0?30.0:88.0; vec2 g=f*N+s*17.0, id=floor(g); vec3 h=l_hash32(id+float(L)*91.0); vec2 c=0.2+0.6*h.xy; float r=length(g-id-c)/N; float b=pow(h.z,L==0?24.0:14.0)*(L==0?2.4:0.42); float px=0.8/uRes.y; float w=max(px,0.00055); float tw=0.72+0.28*sin(uTime*(1.0+3.0*h.x)+h.y*50.0); o+=b*tw*exp(-r*r/(w*w))*l_sq(0.00055/w)*2.0*mix(vec3(1.0,0.72,0.45),vec3(0.62,0.78,1.0),h.x); }
  return o; }
vec4 g_cirrus(vec3 d){ if(d.y<0.006) return vec4(0.0); float k=1.0/(d.y+0.055); vec2 p=d.xz*k; vec2 dr=vec2(0.0045,0.0031)*uTime; vec2 w=(textureLod(tNoise2,p*0.045+dr*0.4,0.0).rg-0.5); mat2 R=mat2(0.80,-0.60,0.60,0.80); vec2 q=R*(p+w*1.5)+dr; float a=textureLod(tNoise2,q*vec2(0.022,0.085)+0.2,0.0).r; float b=textureLod(tNoise2,q*vec2(0.055,0.31)+w*0.1,0.0).r; float c=textureLod(tNoise2,q*vec2(0.16,0.95)+w*0.25,0.0).r; float cover=textureLod(tNoise2,p*0.017+0.63+dr*0.2,0.0).r; float n=a*0.55+b*0.30+c*0.15; float den=smoothstep(0.44,0.80,n+0.55*(cover-0.5)); den*=smoothstep(0.006,0.10,d.y); return vec4(den,n,c,cover); }
vec3 g_heaven(vec3 d, bool disc){
  vec3 c=atmSky(vec3(d.x,max(d.y,-0.02),d.z)); float mu=dot(d,aSun), s=max(mu,0.0); vec3 sc=uKey.x<0.5?uSunCol:vec3(0.0);
  /* the hush: press the blue down into teal, let the gold stand */ float lum=l_luma(c); float warm0=smoothstep(0.35,1.0,mu)*smoothstep(0.55,0.0,d.y); c=mix(vec3(lum),c,mix(1.45,1.12,warm0)); c=max(c,0.0)*mix(vec3(0.42,0.80,0.92),vec3(1.10,0.92,0.66),warm0); c*=mix(0.58,1.0,smoothstep(-0.2,0.95,mu)); c*=mix(1.0,0.55,smoothstep(0.10,0.75,d.y)); float y=max(d.y,0.0); if(uNight>0.0){ vec2 az=normalize(d.xz+1e-5), sz=normalize(aSun.xz+1e-5); c+=uNight*(mix(vec3(0.015,0.050,0.112),vec3(0.0016,0.0090,0.043),smoothstep(0.0,0.60,y))+vec3(0.20,0.070,0.018)*exp(-y*11.0)*pow(max(dot(az,sz)*0.5+0.5,0.0),7.0)*(1.0-0.6*uKey.x)); }
  c+=sc*vec3(1.0,0.86,0.62)*(0.020*pow(s,5.0)+0.060*pow(s,22.0)+0.20*pow(s,130.0))*smoothstep(-0.10,0.02,aSun.y+0.06); vec4 ci=g_cirrus(d); vec3 au=g_aura(uCam,d,3.0e4); if(ci.x>0.0){ vec3 lit=sc*(0.030+0.11*pow(s,5.0)+0.55*pow(s,48.0)); vec3 warm=mix(vec3(0.95,0.52,0.42),vec3(1.0,0.86,0.62),smoothstep(0.2,0.95,mu)); vec3 cl=lit*warm+c*0.72+uAmbUp*0.10; c=mix(c,cl,ci.x*0.66); /* high ice catches the tree's light from below */ if(uKey.x>0.5) c+=vec3(1.0,0.52,0.20)*ci.x*uKey.y*0.011*exp(-y*1.6)*smoothstep(400.0,5200.0,uKey.z); }
  vec3 st=g_stars(d)*uNight*(1.0-ci.x*0.8)*smoothstep(0.0,0.22,d.y); c+=st*1.2*exp(-l_luma(au)*9.0); c+=au+g_rose(d);
  if(disc) c+=atmSun(d)*(1.0-0.75*ci.x)*0.16; return c; }
`;
export const SKY = ATMOSPHERE_GLSL + GARDEN + HEAVEN + 'vec3 sky(vec3 rd, vec2 uv){ return g_heaven(rd,true); }';
export const ENV = ATMOSPHERE_GLSL + GARDEN + HEAVEN + 'vec3 env(vec3 d){ vec3 c=g_heaven(vec3(d.x,abs(d.y),d.z),false); if(uKey.x>0.5) c+=vec3(1.0,0.66,0.30)*uKey.y*(0.9*pow(max(dot(d,uSunDir),0.0),40.0)+0.10*pow(max(dot(d,uSunDir),0.0),5.0)); return d.y<0.0?mix(c*0.08,uAmbDn,smoothstep(0.0,-0.2,d.y)):c; }';
export const AERIAL = ATMOSPHERE_GLSL + GARDEN + /* glsl */ `
vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ if(sky) return c; vec4 a=atmAerial(vUv,d); float mu=dot(rd,aSun); vec3 t=mix(vec3(0.62,0.82,0.92),vec3(1.08,0.98,0.82),smoothstep(0.4,1.0,mu)); float w0=smoothstep(0.0,0.95,mu); c=c*a.a+a.rgb*t*mix(0.40,0.85,w0);
  /* night air is not empty: indigo gathers with every hundred metres, and near the woken tree it is gold */
  if(uNight>0.0){ float f=1.0-exp(-max(d-80.0,0.0)*0.00021*exp(-max(min(ro.y,w.y)-30.0,0.0)/420.0)); c=mix(c,vec3(0.0115,0.0255,0.058),f*uNight*0.88); }
  /* in the evening the plains between the tablelands fill with bright mist: every range stands on its own light */
  if(d>1000.0){ float H=52.0, b0=16.0, b1=16.0+95.0*smoothstep(1500.0,6500.0,length(w.xz)); float y0=ro.y+rd.y*1000.0-b0, y1=w.y-b1; float e0=exp(-max(y0,0.0)/H), e1=exp(-max(y1,0.0)/H), dy=y1-y0; float I=(abs(dy)<2.0?0.5*(e0+e1):clamp(H*(e0-e1)/dy,min(e0,e1),max(e0,e1)))*(d-1000.0); float n=textureLod(tNoise2,w.xz*0.00017+vec2(uTime*0.0005,w.y*0.0006),0.0).r; float f=1.0-exp(-I*0.00075*(0.35+1.3*n)); vec3 m=a.rgb/max(1.0-a.a,0.06)*t*mix(0.52,0.98,w0); m+=vec3(0.020,0.042,0.090)*uNight; if(uKey.x>0.5){ /* the mist drinks the tree's light where it has arrived */ float rw=length(w.xz); vec2 dn=g_dawn(w.xz*0.8); m+=vec3(1.0,0.50,0.18)*uKey.y*0.040*dn.x*(1.0+2.0*dn.y)/(1.0+pow(rw/2100.0,1.6)); } c=mix(c,m,f*0.88); }
  c+=g_aura(ro,rd,d); return c; }`;
export const VOLUME = GARDEN + /* glsl */ `
void volume(vec3 ro, vec3 rd, float tMax, vec4 b, vec2 uv, out vec3 L, out float T, out float dist){
  float m=min(tMax,1500.0); L=vec3(0.0); T=1.0; dist=m*0.45; bool tree=uKey.x>0.5; float mu=dot(rd,uSunDir); float ph=l_hg(mu,0.70)*1.25+l_hg(mu,0.2)*0.45; float far=smoothstep(200.0,1500.0,m); float wd=0.0, ws=0.0; vec3 amb=mix(uAmbUp,uAmbDn,0.25)*0.55;
  for(int i=0;i<27;i++){ float a=(float(i)+b.x)/27.0, a0=float(i)/27.0, a1=float(i+1)/27.0; float t=a*a*m, dt=(a1*a1-a0*a0)*m; vec3 p=ro+rd*t; vec4 h=g_hn(p.xz); vec4 s=g_site(p.xz); float up=p.y-h.x; 
    float n=textureLod(tNoise2,p.xz*0.0031+vec2(uTime*0.0011,p.y*0.006),0.0).r; float hol=smoothstep(3.0,22.0,s.z); float d=0.000085*exp(-max(up,0.0)*0.005)*(0.4+1.2*n)+exp(-max(up,0.0)/(2.2+9.0*hol))*(0.0003+0.0070*hol)*smoothstep(0.30,0.72,n+0.22*hol); vec2 hq=p.xz-G_HEART*0.55; d+=0.0016*exp(-dot(hq,hq)/9000.0)*exp(-max(up,0.0)/16.0)*(0.35+1.3*n)+uHush*0.00005; if(tree) d+=0.00011*exp(-max(up,0.0)*0.022)*(0.3+1.4*n); float st=exp(-d*dt);
    g_key(p); float vis; if(tree){ vis=smoothstep(s.y-1.0,s.y+6.0,up); float m2=dot(rd,kL); ph=l_hg(m2,0.62)*0.95+0.05; } else vis=smoothstep(s.x-0.5,s.x+5.0,up)*g_crown(p,0.0); vec3 ld=G_LAMP-p; float r2=dot(ld,ld); float lk=17000.0/(r2+17000.0); vec3 lp=uLampCol*uLamp.w*lk*lk*4.6; vec3 S=kC*vis*ph+amb+lp; float k=T*(1.0-st); L+=k*S; wd+=k*t; ws+=k; T*=st; }
  dist=ws>1e-5?wd/ws:dist; }`;
