// LUCY · First Night · the Milky Way, integrated.
//
// A small physical model of the Galaxy seen from inside: exponential old disc, clumpy young spiral arms,
// triaxial bulge/bar, H II regions, and a fractal, filamentary dust layer that reddens and hides them.
// Every pixel is a line of sight marched through 3D, so rifts, star clouds and dark globules are
// parallax-correct instead of painted.
//
//   g++ -Ofast -march=native -o galaxy tools/night/galaxy.cpp -lpthread
//   ./galaxy out.f32 W H l0 l1 B [threads]      -> raw float32 RGB, linear radiance
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#include <thread>
#include <atomic>
#include <algorithm>
#include <cstdint>
struct V { float x,y,z; };
static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} static inline V operator*(V a,float s){return{a.x*s,a.y*s,a.z*s};}
static uint8_t P[512]; static V G[256];
static void initNoise(uint32_t s){ auto r=[&]{ s^=s<<13; s^=s>>17; s^=s<<5; return s; }; uint8_t t[256]; for(int i=0;i<256;i++)t[i]=i; for(int i=255;i>0;i--)std::swap(t[i],t[r()%(i+1)]); for(int i=0;i<512;i++)P[i]=t[i&255];
  for(int i=0;i<256;i++){ float z=1-2*(i+.5f)/256, a=i*2.39996323f, q=sqrtf(1-z*z); G[i]={q*cosf(a),q*sinf(a),z}; } }
static inline float fade(float t){return t*t*t*(t*(t*6-15)+10);} static inline float mix(float a,float b,float t){return a+(b-a)*t;} static inline float sm(float a,float b,float x){float t=std::clamp((x-a)/(b-a),0.f,1.f);return t*t*(3-2*t);}
static inline float gn(V p){ int X=(int)floorf(p.x),Y=(int)floorf(p.y),Z=(int)floorf(p.z); float x=p.x-X,y=p.y-Y,z=p.z-Z; X&=255;Y&=255;Z&=255; float u=fade(x),v=fade(y),w=fade(z); int A=P[X]+Y,B=P[X+1]+Y; int AA=P[A&511]+Z,AB=P[(A+1)&511]+Z,BA=P[B&511]+Z,BB=P[(B+1)&511]+Z;
  auto g=[&](int h,float a,float b,float c){const V&k=G[P[h&511]];return k.x*a+k.y*b+k.z*c;};
  return 1.55f*mix(mix(mix(g(AA,x,y,z),g(BA,x-1,y,z),u),mix(g(AB,x,y-1,z),g(BB,x-1,y-1,z),u),v),mix(mix(g(AA+1,x,y,z-1),g(BA+1,x-1,y,z-1),u),mix(g(AB+1,x,y-1,z-1),g(BB+1,x-1,y-1,z-1),u),v),w); }
static const float R0=8.2f; static float BOOST=0.20f, KD=1.7f; static const V sun={0,0,0.017f};
// ---- dust: lognormal turbulence, folded into filaments, thin layer; foot = pixel size at this distance (kpc)
struct Cx{ V c; float r,k,sz; }; static std::vector<Cx> cx; // nearby molecular complexes: the Great Rift is a chain of them
static void initClouds(){ auto add=[&](float l,float b,float d,float r,float k,float sz){ l*=M_PI/180; b*=M_PI/180; cx.push_back({{d*cosf(b)*cosf(l),d*cosf(b)*sinf(l),d*sinf(b)+0.017f},r,k,sz}); };
  add(-3,7,.15,.030,16,1); add(6,4.5,.17,.030,12,.8); add(14,2.2,.24,.042,9,.7); add(22,4.4,.25,.040,11,.7); add(29,3.0,.27,.046,12,.7); add(36,1.0,.30,.050,10,.6); add(44,-1.6,.36,.055,9,.6); add(52,.8,.42,.060,8,.55); add(60,2.6,.50,.060,8,.6); add(68,1.0,.56,.066,8,.6); add(76,-.6,.62,.075,8,.6); add(84,2.4,.60,.075,8,.6); add(92,4.5,.50,.060,7,.7); add(101,3.4,.40,.05,7,.7); add(110,10.5,.30,.036,8,.8); add(118,1.5,.6,.07,5,.6);
  add(26,-7.5,.22,.026,7,.8); add(40,-9,.26,.026,5,.8); add(-12,3.4,.16,.026,9,.8); add(-20,8.5,.15,.024,8,.8); add(9,-3.6,.6,.05,6,.5); add(33,9.0,.24,.022,5,.9); add(64,-7,.4,.035,4,.8); add(-28,-1.0,.19,.03,9,.6); }
static float turb(V p,float foot){ // mean ~1, long tail, filamentary
  V q=p*(1/0.21f); V w={gn(q+V{3.1f,9.2f,4.7f}),gn(q+V{17.7f,2.3f,8.1f}),gn(q+V{5.5f,21.1f,1.9f})}; V s=p+w*0.050f; V w2=s*(1/0.06f); V ww={gn(w2+V{31,7,2}),gn(w2+V{11,41,6}),gn(w2+V{23,5,37})}; s=s+ww*0.0135f; if(foot<0.008f){ V w3=s*(1/0.017f); V v3={gn(w3+V{3,7,2}),gn(w3+V{1,4,6}),gn(w3+V{2,5,37})}; s=s+v3*0.0036f; } s.z*=1.5f;
  float n=0,a=1,f=1/0.25f,r=0,ra=1e-4f; for(int o=0;o<14;o++){ float l=1/f; if(l<foot*1.4f) break; float g=gn(s*f+V{o*7.3f,o*3.1f,o*5.7f}); float fd=sm(foot*1.4f,foot*2.8f,l); n+=a*g*fd; if(o>1){ float k=1-fabsf(g)*2.4f; r+=a*k*fd; ra+=a; } a*=0.70f; f*=2.03f; }
  r/=ra; float ln=2.9f*n+1.9f*(r-0.40f); return std::min(expf(ln),30.f)*0.52f; }
static float dust(V p,float foot){ float dx=p.x-R0,R=sqrtf(dx*dx+p.y*p.y); if(fabsf(p.z)>0.62f) return 0; float dd=sqrtf(p.x*p.x+p.y*p.y+p.z*p.z); float bubble=sm(0.055f,0.125f,dd); if(bubble<=0) return 0; // we live inside the Local Bubble
  V c=p*(1/0.75f); c.z=0; float z=p.z-0.045f*gn(c+V{4.4f,1.7f,0.5f})-0.024f*gn(p*(1/0.24f)+V{9.4f,3.7f,2.5f}); float az=fabsf(z);
  float prof=expf(-(R-R0)/4.2f)*(0.80f*expf(-az/0.056f)+0.20f*expf(-az/0.12f)); if(R<2.6f) prof*=sm(0.2f,2.6f,R)*0.8f+0.2f;
  float boost=0; if(dd<1.0f) for(auto&k:cx){ float ex=p.x-k.c.x,ey=p.y-k.c.y,ez=(p.z-k.c.z)/k.sz; float e2=(ex*ex+ey*ey+ez*ez)/(k.r*k.r); if(e2<7) boost+=k.k*expf(-e2*0.8f); } prof+=boost*BOOST; if(prof<8e-4f) return 0;
  return prof*bubble*turb(p,foot); }
// ---- light: rgb emissivity per kpc
static void light(V p,float foot,float*o){ float dx=p.x-R0,R=sqrtf(dx*dx+p.y*p.y),az=fabsf(p.z); float th=atan2f(p.y,-dx);
  float thin=expf(-(R-R0)/2.7f)*(R<2.2f?R/2.2f:1)*(0.90f*expf(-az/0.21f)+0.035f*expf(-az/0.8f)); float warp=0;(void)warp;
  // bar and bulge
  float ba=27*M_PI/180, bx=dx*cosf(ba)+p.y*sinf(ba)*-1.f, by=dx*sinf(ba)+p.y*cosf(ba); float rb=powf(powf(fabsf(bx)/1.65f,2)+powf(fabsf(by)/0.72f,2),1.f); rb=powf(rb*rb+powf(az/0.52f,4),0.25f); float bul=expf(-rb*1.15f)*58.f*sm(4.6f,2.2f,R);
  // four logarithmic arms, 12.8 degree pitch
  float arm=0; float ps=1/tanf(12.8f*M_PI/180); for(int k=0;k<4;k++){ float t0=k*(float)M_PI/2+0.52f; float ph=th-t0-logf(std::max(R,1.f)/R0)*ps; ph=ph-2*(float)M_PI*floorf(ph/(2*(float)M_PI)+0.5f); float d=fabsf(ph)*R*sinf(12.8f*M_PI/180); arm+=expf(-(d*d)/(0.36f*0.36f))*(k&1?1.0f:0.72f); } arm*=expf(-(R-R0)/3.6f)*sm(2.6f,4.2f,R);
  float cl=gn(p*(1/0.55f)+V{2,3,5})*0.6f+(foot<0.09f?gn(p*(1/0.19f)+V{7,1,9})*0.45f:0)+(foot<0.03f?gn(p*(1/0.06f)+V{1,8,3})*0.3f:0); float clump=expf(cl*1.9f-0.35f); float young=(0.18f*expf(-(R-R0)/3.2f)+0.9f*arm)*expf(-az/0.085f)*clump;
  float h2=0; if(az<0.16f&&foot<0.12f){ float g=gn(p*(1/0.23f)+V{40,12,7})+0.5f*gn(p*(1/0.08f)+V{4,2,17}); h2=arm*expf(-az/0.05f)*powf(std::max(0.f,g-0.62f),1.6f)*7.f; }
  const float cT[3]={1.00f,0.80f,0.585f}, cB[3]={1.02f,0.735f,0.455f}, cY[3]={0.70f,0.845f,1.08f}, cH[3]={1.0f,0.20f,0.30f};
  for(int c=0;c<3;c++) o[c]=thin*cT[c]*0.92f+bul*cB[c]*0.060f+young*cY[c]*0.62f+h2*cH[c]*0.35f; }
int main(int n,char**a){ const char*out=a[1]; int W=atoi(a[2]),H=atoi(a[3]); float l0=atof(a[4]),l1=atof(a[5]),B=atof(a[6]); int T=n>7?atoi(a[7]):2; initNoise(n>8?atoi(a[8]):90210); initClouds(); if(n>9) KD=atof(a[9]); if(n>10) BOOST=atof(a[10]); { double m=0; int N=60000; uint32_t h=7; auto r=[&]{ h^=h<<13; h^=h>>17; h^=h<<5; return (h&0xffffff)/16777216.f; }; std::vector<float> v; for(int i=0;i<N;i++){ float t=turb({r()*40,r()*40,r()*2},0.0004f); m+=t; v.push_back(t); } std::sort(v.begin(),v.end()); fprintf(stderr,"turb mean %.3f p10 %.3f p50 %.3f p90 %.3f p99 %.3f\n",m/N,v[N/10],v[N/2],v[N*9/10],v[N*99/100]); }
  std::vector<float> im(size_t(W)*H*3); std::atomic<int> row{0}; const float D=M_PI/180; float pix=(l1-l0)*D/W; const float ext[3]={0.76f,1.0f,1.30f};
  auto work=[&]{ for(;;){ int y=row++; if(y>=H) break; if(y%256==0) fprintf(stderr,"%d/%d\n",y,H); float b=(B-(y+.5f)/H*2*B)*D; for(int x=0;x<W;x++){ float l=(l1+(l0-l1)*(x+.5f)/W)*D; V d={cosf(b)*cosf(l),cosf(b)*sinf(l),sinf(b)}; float tau=0; float L[3]={0,0,0}; uint32_t h=(x*73856093u)^(y*19349663u); h^=h>>13; h*=0x5bd1e995; h^=h>>15; float j=(h&0xffff)/65536.f; float s=0.030f;
      for(int i=0;i<330&&s<17;i++){ float ds=s<1.1f?0.0022f+0.0135f*s:0.0171f+0.034f*(s-1.1f); float sj=s+ds*j; V p=sun+d*sj; float foot=sj*pix; if(fabsf(p.z)>3) break; float e[3]; light(p,foot,e); float k=dust(p,foot)*KD; float dt=k*ds; for(int c=0;c<3;c++){ float t0=expf(-tau*ext[c]); float a1=dt*ext[c]; float trap=a1>1e-3f?(1-expf(-a1))/a1:1; L[c]+=e[c]*ds*t0*trap; /* starlight scattered by the grains: dark clouds are never paint-black */ L[c]+=t0*(1-expf(-a1))*(c==0?0.018f:c==1?0.022f:0.028f)*expf(-fabsf(p.z)/0.3f); } tau+=dt; s+=ds; if(tau>9) break; }
      float*q=&im[(size_t(y)*W+x)*3]; q[0]=L[0]; q[1]=L[1]; q[2]=L[2]; } } };
  std::vector<std::thread> th; for(int i=0;i<T;i++) th.emplace_back(work); for(auto&t:th) t.join(); FILE*f=fopen(out,"wb"); fwrite(im.data(),4,im.size(),f); fclose(f); }
