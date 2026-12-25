// The Mirror Sea: offline cloud cathedral.
// Builds cumulonimbus towers from recursive puffs, displaces them with billowy worley noise, lights them with
// (a) exact single scattering from the moon with short and long range self shadowing,
// (b) Monte Carlo multiple scattering (reduced medium) per light: moon, sky, dawn, three lightning channels,
// and renders one panorama seen from the sea. Every light is its own channel, so the realm can relight it live.
//   g++ -O3 -march=native -ffast-math -pthread clouds.cpp -o clouds && ./clouds out.f32 4096 1024 [spp] [quality]
//   ./clouds collar out.f32 1024 640 [spp] [quality]   four torn clouds for the collar around the leviathan, each lit from six sides (right, left, top, bottom, behind, front), alpha, depth
// Output: W,H then 8 float planes: moon, alpha, sky, dawn, boltA, boltB, boltC, shaft
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <thread>
#include <atomic>
#include <algorithm>
#include <functional>
#include <cstdint>
#include <cstring>
#include <string>
using namespace std;
typedef float F; const F PI=3.14159265f;
struct V{F x,y,z;}; static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} static inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};} static inline V operator*(V a,F s){return{a.x*s,a.y*s,a.z*s};} static inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline F len(V a){return sqrtf(dot(a,a));} static inline V nrm(V a){return a*(1.f/max(len(a),1e-9f));}
struct Rng{uint64_t s; Rng(uint64_t k=1){s=k*0x9E3779B97F4A7C15ull+0x1234567ull; for(int i=0;i<4;i++)u();} inline F u(){s^=s<<13;s^=s>>7;s^=s<<17;return (s>>40)*(1.f/16777216.f);} F r(F a,F b){return a+(b-a)*u();} V dir(){F z=u()*2-1,p=u()*2*PI,r=sqrtf(max(0.f,1-z*z));return{r*cosf(p),z,r*sinf(p)};}};
static inline F sm(F a,F b,F x){F t=min(1.f,max(0.f,(x-a)/(b-a)));return t*t*(3-2*t);} static inline F cl(F x,F a=0,F b=1){return min(b,max(a,x));}
static int NT=2;
template<class Fn> void par(int n,Fn f){atomic<int> i(0);vector<thread> t;for(int k=0;k<NT;k++)t.emplace_back([&]{int j;while((j=i++)<n)f(j);});for(auto&x:t)x.join();}
// ---- tileable billow noise ------------------------------------------------------------------------------------
static inline uint32_t h3(int x,int y,int z,int s){uint32_t h=x*374761393u+y*668265263u+z*2147483647u+s*1274126177u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=0x85ebca6bu;return h^(h>>13);}
static F worley(F x,F y,F z,int per,int seed){int ix=floorf(x),iy=floorf(y),iz=floorf(z);F m=9;for(int c=-1;c<=1;c++)for(int b=-1;b<=1;b++)for(int a=-1;a<=1;a++){int X=ix+a,Y=iy+b,Z=iz+c;uint32_t h=h3((X%per+per)%per,(Y%per+per)%per,(Z%per+per)%per,seed);F dx=X+(h&1023)/1023.f-x,dy=Y+((h>>10)&1023)/1023.f-y,dz=Z+((h>>20)&1023)/1023.f-z;m=min(m,dx*dx+dy*dy+dz*dz);}return 1-min(1.f,sqrtf(m));}
struct Noise{int n;vector<uint8_t> d;void make(int N,const int*fr,const F*w,int k,int seed){n=N;d.resize(size_t(N)*N*N);par(N,[&](int z){for(int y=0;y<N;y++)for(int x=0;x<N;x++){F s=0;for(int i=0;i<k;i++)s+=w[i]*worley((x+.5f)/N*fr[i],(y+.5f)/N*fr[i],(z+.5f)/N*fr[i],fr[i],seed+i*7);d[(size_t(z)*N+y)*N+x]=(uint8_t)cl(s*255.f,0,255);}});}
 inline F at(V p)const{p=p*F(n);p.x-=.5f;p.y-=.5f;p.z-=.5f;F fx=floorf(p.x),fy=floorf(p.y),fz=floorf(p.z);F ax=p.x-fx,ay=p.y-fy,az=p.z-fz;int x0=((int)fx%n+n)%n,y0=((int)fy%n+n)%n,z0=((int)fz%n+n)%n;int x1=x0+1==n?0:x0+1,y1=y0+1==n?0:y0+1,z1=z0+1==n?0:z0+1;auto g=[&](int X,int Y,int Z){return(F)d[(size_t(Z)*n+Y)*n+X];};
  F a=g(x0,y0,z0)*(1-ax)+g(x1,y0,z0)*ax,b=g(x0,y1,z0)*(1-ax)+g(x1,y1,z0)*ax,c=g(x0,y0,z1)*(1-ax)+g(x1,y0,z1)*ax,e=g(x0,y1,z1)*(1-ax)+g(x1,y1,z1)*ax;return((a*(1-ay)+b*ay)*(1-az)+(c*(1-ay)+e*ay)*az)*(1/255.f);}};
static Noise NA,NB;
// ---- clouds ---------------------------------------------------------------------------------------------------
struct Blob{V c;F r;V s;};
struct Grid{V o;V h;int nx,ny,nz;vector<F> d;void init(V lo,V hi,F H){o=lo;h={H,H,H};nx=max(4,(int)ceilf((hi.x-lo.x)/H)+1);ny=max(4,(int)ceilf((hi.y-lo.y)/H)+1);nz=max(4,(int)ceilf((hi.z-lo.z)/H)+1);d.assign(size_t(nx)*ny*nz,0);}
 inline size_t ix(int x,int y,int z)const{return(size_t(z)*ny+y)*nx+x;}
 inline F at(V p,F out)const{F x=(p.x-o.x)/h.x,y=(p.y-o.y)/h.y,z=(p.z-o.z)/h.z;if(x<0||y<0||z<0||x>=nx-1||y>=ny-1||z>=nz-1)return out;int X=x,Y=y,Z=z;F ax=x-X,ay=y-Y,az=z-Z;const F*q=&d[ix(X,Y,Z)];size_t dy=nx,dz=size_t(nx)*ny;F a=q[0]*(1-ax)+q[1]*ax,b=q[dy]*(1-ax)+q[dy+1]*ax,c=q[dz]*(1-ax)+q[dz+1]*ax,e=q[dz+dy]*(1-ax)+q[dz+dy+1]*ax;return(a*(1-ay)+b*ay)*(1-az)+(c*(1-ay)+e*ay)*az;}
 V pos(int x,int y,int z)const{return{o.x+x*h.x,o.y+y*h.y,o.z+z*h.z};}};
struct Obj{int kind;F q,sig,base;V lo,hi;vector<Blob> b;Grid sdf,rho,tau,flu[6];vector<V> bolt[3];V wind;};
static vector<Obj*> O; static V MOON,DAWN; static vector<V> LX; /* collar mode: six directional lights */
static inline F amp(const Obj&o){return o.kind==1?620.f*o.q:o.kind==2?390.f:300.f*o.q;}
static inline F density(const Obj&o,V p,F d,bool fine,F&dn){ if(o.kind==1){V a={p.x*.30f,p.y*1.5f,p.z*.55f};F n=NA.at(a*(1/3600.f)),m=fine?NB.at(a*(1/900.f)):.5f;dn=d-560*o.q*(n-.5f)-170*o.q*(m-.5f);return cl(-dn/(620*o.q))*(.45f+.75f*n);}
 if(o.kind==2){V a={p.x*.4f,p.y*2.2f,p.z*.5f};F n=NA.at(a*(1/3100.f)),m=fine?NB.at(a*(1/820.f)):.5f,h=NB.at(V{p.x*.16f,p.y*.5f,p.z*.2f}*(1/2300.f));dn=d-520*(n-.5f)-210*(m-.5f)+900*max(0.f,h-.50f);return cl(-dn/330.f)*(.25f+.9f*n);}
 F t=3600*o.q,n=NA.at(p*(1/t)),m=fine?NB.at(p*(1/(700*o.q))):.5f;F bl=sm(o.base-60*o.q,o.base+420*o.q,p.y);dn=d-(560*(n-.5f)+(fine?118*(m-.5f):0))*o.q*(.35f+.65f*bl);return cl(-dn/(115*o.q)); }
static void puffs(Rng&R,vector<Blob>&b,size_t from,int levels,int kids,F ratio){size_t a=from;for(int l=0;l<levels;l++){size_t e=b.size();for(size_t i=a;i<e;i++){Blob p=b[i];int n=kids+(int)(R.u()*3);for(int k=0;k<n;k++){V d=R.dir();d.y=d.y*.75f+.28f;d=nrm(d);if(d.y<-.35f)continue;F r=p.r*ratio*R.r(.72f,1.25f);b.push_back({p.c+d*(p.r*R.r(.72f,.98f)),r,{1,1,1}});}}a=e;}}
static Obj* tower(uint64_t seed,F az,F D,F R0,F H,int spires,F shear,F base=430){Rng R(seed);Obj*o=new Obj();o->kind=0;o->q=cl(R0/2600.f,.16f,1.f);o->sig=.020f/powf(o->q,.55f);o->base=base;V c={sinf(az)*D,base,cosf(az)*D};V rt={cosf(az),0,-sinf(az)};
 int n=max(3,(int)(H/(R0*.42f)));for(int i=0;i<n;i++){F t=(i+.5f)/n;F w=(1-.50f*powf(t,1.4f))*(1+.16f*sinf(i*2.1f+seed));V p=c+rt*(shear*H*t*t+R.r(-.12f,.12f)*R0)+V{0,H*t*(1-.35f*R0/H)+R0*.25f,R.r(-.15f,.15f)*R0};o->b.push_back({p,R0*w*.86f,{1,1,1}});}
 for(int s=0;s<spires;s++){F a=2*PI*(s+R.r(-.3f,.3f))/spires,d=R0*R.r(.85f,1.55f),hh=H*(s%3==0?R.r(.55f,.86f):R.r(.22f,.55f)),r=R0*R.r(.26f,.44f);V p=c+V{cosf(a)*d,0,sinf(a)*d};int m=max(2,(int)(hh/(r*.7f)));for(int i=0;i<m;i++){F t=(i+.5f)/m;o->b.push_back({p+V{(c.x-p.x)*.30f*t+rt.x*shear*hh*t*t,hh*t,(c.z-p.z)*.30f*t+rt.z*shear*hh*t*t},r*(1-.62f*powf(t,1.3f))*R.r(.9f,1.12f),{1,1,1}});}}
 puffs(R,o->b,0,H>4000?3:2,H>4000?6:5,.46f);
 for(int k=0;k<3;k++){F t0=k==0?.2f:k==1?.42f:.64f;V p=c+V{R.r(-.3f,.3f)*R0,H*t0,-R0*(k==1?.42f:.30f)};if(k==2)p=p+rt*(.35f*R0);for(int i=0;i<16;i++){o->bolt[k].push_back(p);p=p+V{R.r(-1,1)*R0*.11f,(k&1?1:-1)*H*.012f*R.r(.3f,1.6f),R.r(-1,1)*R0*.08f};}}
 O.push_back(o);return o;}
static void anvil(uint64_t seed,F az,F D,F y,F side,F lenX,F thick){Rng R(seed);Obj*o=new Obj();o->kind=1;o->q=1;o->sig=.0046f;o->base=y;V rt={cosf(az),0,-sinf(az)};V c={sinf(az)*D,y,cosf(az)*D};for(int i=0;i<16;i++){F t=(i+.5f)/16;V p=c+rt*(side*(t*1.18f-.18f)*lenX)+V{0,thick*.28f*t+R.r(-.12f,.12f)*thick,0}+V{-rt.z,0,rt.x}*(R.r(-.5f,.5f)*lenX*.20f);o->b.push_back({p,1,{lenX*(.24f-.05f*t),thick*(.62f-.40f*t),lenX*(.22f+.05f*t)}});}O.push_back(o);}
static void wisp(uint64_t seed,F az0,F az1,F D,F y0,F y1,F th){Rng R(seed);Obj*o=new Obj();o->kind=2;o->q=1;o->sig=.0042f;o->base=y0;const int n=15;F ph=R.r(0,6);for(int i=0;i<n;i++){F t=(i+.5f)/n,az=az0+(az1-az0)*t;F w=sinf(PI*t);F y=y0+(y1-y0)*t+th*(1.1f*sinf(t*7.3f+ph)+.6f*sinf(t*15.1f+ph*2));F k=(.35f+1.25f*powf(R.u(),1.6f))*powf(w,.55f);F W=D*fabsf(az1-az0)/n;V c={sinf(az)*D,y,cosf(az)*D};if(R.u()<.12f)continue;o->b.push_back({c,1,{W*R.r(.9f,1.7f),th*k,W*.9f}});}O.push_back(o);}
static void build(Obj&o,F voxel,F light){V lo={1e9,1e9,1e9},hi=lo*-1;for(auto&b:o.b){V e=o.kind?b.s:V{b.r,b.r,b.r};lo={min(lo.x,b.c.x-e.x),min(lo.y,b.c.y-e.y),min(lo.z,b.c.z-e.z)};hi={max(hi.x,b.c.x+e.x),max(hi.y,b.c.y+e.y),max(hi.z,b.c.z+e.z)};}F m=amp(o)*1.1f+voxel;lo=lo-V{m,m,m};hi=hi+V{m,m,m};if(o.kind==0)lo.y=max(lo.y,o.base-260*o.q);o.lo=lo;o.hi=hi;o.sdf.init(lo,hi,voxel);Grid&g=o.sdf;fill(g.d.begin(),g.d.end(),1e5f);
 for(auto&b:o.b){V e=o.kind?b.s:V{b.r,b.r,b.r};F pad=o.kind?m*1.2f:max(b.r*1.0f,m*1.4f);int x0=max(0,(int)((b.c.x-e.x-pad-g.o.x)/voxel)),x1=min(g.nx-1,(int)((b.c.x+e.x+pad-g.o.x)/voxel)+1),y0=max(0,(int)((b.c.y-e.y-pad-g.o.y)/voxel)),y1=min(g.ny-1,(int)((b.c.y+e.y+pad-g.o.y)/voxel)+1),z0=max(0,(int)((b.c.z-e.z-pad-g.o.z)/voxel)),z1=min(g.nz-1,(int)((b.c.z+e.z+pad-g.o.z)/voxel)+1);F k=o.kind?300.f:b.r*.26f;
  for(int z=z0;z<=z1;z++)for(int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){V p=g.pos(x,y,z)-b.c;F d;if(o.kind){V q={p.x/e.x,p.y/e.y,p.z/e.z};F l=len(q);d=(l-1)*min(e.x,min(e.y,e.z))*(l<1?1.f:1.f);}else d=len(p)-b.r;F&c=g.d[g.ix(x,y,z)];F h=max(k-fabsf(c-d),0.f)/k;c=min(c,d)-h*h*k*.25f;}}
 for(size_t i=0;i<g.d.size();i++){if(g.d[i]>9e4f)g.d[i]=amp(o)*1.5f;}
 if(o.kind==0)for(int z=0;z<g.nz;z++)for(int y=0;y<g.ny;y++)for(int x=0;x<g.nx;x++){F&c=g.d[g.ix(x,y,z)];c=max(c,(o.base-(g.o.y+y*voxel)));}
 o.rho.init(lo,hi,light);Grid&r=o.rho;par(r.nz,[&](int z){for(int y=0;y<r.ny;y++)for(int x=0;x<r.nx;x++){F s=0;for(int k=0;k<4;k++){V p=r.pos(x,y,z)+V{((k&1)-.5f)*.5f*light,((k>>1)-.5f)*.5f*light,((k^(k>>1))&1?-.25f:.25f)*light};F d=g.at(p,1e4f),dn;if(d<amp(o))s+=density(o,p,d,false,dn);}r.d[r.ix(x,y,z)]=s*.25f*o.sig;}});}
static inline bool box(const Obj&o,V p,V d,F&a,F&b){a=0;b=1e9;for(int k=0;k<3;k++){F P=k==0?p.x:k==1?p.y:p.z,Dd=k==0?d.x:k==1?d.y:d.z,l=k==0?o.lo.x:k==1?o.lo.y:o.lo.z,h=k==0?o.hi.x:k==1?o.hi.y:o.hi.z;if(fabsf(Dd)<1e-7f){if(P<l||P>h)return false;continue;}F t0=(l-P)/Dd,t1=(h-P)/Dd;if(t0>t1)swap(t0,t1);a=max(a,t0);b=min(b,t1);}return b>a;}
static F tauTo(V p,V L,F st){F s=0;for(auto*o:O){F a,b;if(!box(*o,p,L,a,b))continue;F ds=st*max(o->q,.35f);for(F t=a+ds*.5f;t<b&&s<30;t+=ds)s+=o->rho.at(p+L*t,0)*ds;}return s;}
// Monte Carlo multiple scattering in the similarity-reduced medium
static void photons(Obj&o,int light,int N,uint64_t seed){Grid&r=o.rho;Grid&f=o.flu[light];f=r;fill(f.d.begin(),f.d.end(),0.f);const F red=.16f;F mx=0;for(F v:r.d)mx=max(mx,v);mx*=red;if(mx<=0)return;V C=(o.lo+o.hi)*.5f;F Rb=len(o.hi-o.lo)*.5f;F vol=r.h.x*r.h.y*r.h.z;vector<vector<F>> acc(NT,vector<F>());
 atomic<int> T(0);vector<thread> th;for(int k=0;k<NT;k++)th.emplace_back([&,k]{vector<F>&A=acc[k];A.assign(r.d.size(),0);Rng R(seed+k*991+light*77);int n=N/NT;for(int i=0;i<n;i++){V p,d;F w;
   if(LX.size()||light==0||light==2){V L=LX.size()?LX[light]:light==0?MOON:DAWN;V t=nrm(fabsf(L.y)<.9f?V{L.z,0,-L.x}:V{1,0,0});V b={L.y*t.z-L.z*t.y,L.z*t.x-L.x*t.z,L.x*t.y-L.y*t.x};F a=2*PI*R.u(),q=Rb*sqrtf(R.u());p=C+L*Rb*1.01f+t*(q*cosf(a))+b*(q*sinf(a));d=L*-1;w=PI*Rb*Rb/n;}
   else if(light==1){V L=R.dir();L.y=fabsf(L.y);V t=nrm(fabsf(L.y)<.9f?V{L.z,0,-L.x}:V{1,0,0});V b={L.y*t.z-L.z*t.y,L.z*t.x-L.x*t.z,L.x*t.y-L.y*t.x};F a=2*PI*R.u(),q=Rb*sqrtf(R.u());p=C+L*Rb*1.01f+t*(q*cosf(a))+b*(q*sinf(a));d=L*-1;w=2*PI*PI*Rb*Rb/n*(.45f+.55f*L.y);}
   else{auto&B=o.bolt[light-3];if(B.size()<2)return;F u=R.u()*(B.size()-1.001f);int j=u;p=B[j]+(B[j+1]-B[j])*(u-j);d=R.dir();w=1.f/n*Rb*Rb;}
   F a,b;if(LX.size()||light<3){if(!box(o,p,d,a,b))continue;p=p+d*(a+1e-2f);}
   for(int s=0;s<900;s++){p=p+d*(-logf(max(1e-9f,R.u()))/mx);F x=(p.x-r.o.x)/r.h.x,y=(p.y-r.o.y)/r.h.y,z=(p.z-r.o.z)/r.h.z;if(x<0||y<0||z<0||x>=r.nx-1||y>=r.ny-1||z>=r.nz-1)break;int X=x+R.u(),Y=y+R.u(),Z=z+R.u();size_t q=r.ix(X,Y,Z);F sg=r.d[q]*red;if(R.u()*mx<sg){A[q]+=w/(sg*vol);d=R.dir();w*=.9995f;}}}});for(auto&t:th)t.join();
 for(auto&A:acc)if(A.size())for(size_t i=0;i<A.size();i++)f.d[i]+=A[i];
 for(int pass=0;pass<2;pass++){vector<F> s=f.d;par(f.nz,[&](int z){for(int y=0;y<f.ny;y++)for(int x=0;x<f.nx;x++){F a=0,w=0;for(int c=-1;c<=1;c++)for(int b=-1;b<=1;b++)for(int e=-1;e<=1;e++){int X=x+e,Y=y+b,Z=z+c;if(X<0||Y<0||Z<0||X>=f.nx||Y>=f.ny||Z>=f.nz)continue;size_t q=f.ix(X,Y,Z);if(r.d[q]<=o.sig*.02f)continue;F k=(e?1:2)*(b?1:2)*(c?1:2);a+=s[q]*k;w+=k;}f.d[f.ix(x,y,z)]=w>0?a/w:0;}});}}
static inline F hg(F c,F g){F g2=g*g;return(1-g2)/(4*PI*powf(max(1e-4f,1+g2-2*g*c),1.5f));}
static Obj* clump(uint64_t seed,int type,F&X,F&Y){Rng R(seed);Obj*o=new Obj();o->kind=0;o->base=-1e5f;if(type<3){X=1180;Y=X/1.6f;o->q=.44f;o->sig=.0105f;int n=type==1?8:13;for(int i=0;i<n;i++){F t=(i+R.r(.2f,.8f))/n*2-1,e=sqrtf(max(0.f,1-t*t));F r=(type==1?250.f:170.f)*(.40f+.70f*e)*R.r(.45f,1.45f);V p={t*(type==1?640.f:900.f),(R.r(-.5f,.5f)*330+(type==0?90*sinf(t*4.1f):0))*e+(type==2?t*230:-90.f*t*t),R.r(-.5f,.5f)*460*e};o->b.push_back({p,r,{1,1,1}});
   if(R.u()<.6f){F q=r;V g=p;int m=2+(int)(R.u()*3);for(int j=0;j<m;j++){g=g+V{R.r(-.5f,.5f)*q,q*R.r(.6f,.95f),R.r(-.4f,.4f)*q};q*=R.r(.62f,.84f);o->b.push_back({g,q,{1,1,1}});}}
   if(R.u()<.5f){F q=r*.6f;V g=p;for(int j=0;j<3;j++){g=g+V{R.r(-1.1f,1.1f)*q,-q*R.r(.7f,1.2f),R.r(-.4f,.4f)*q};q*=.66f;o->b.push_back({g,q,{1,1,1}});}}}
  puffs(R,o->b,0,2,4,.46f);}
 else{o->kind=2;o->q=1;o->sig=.0020f;X=5200;Y=X/1.6f;for(int k=0;k<3;k++){F y0=R.r(-900,900),ph=R.r(0,6);for(int i=0;i<13;i++){F t=(i+.5f)/13*2-1,e=sqrtf(max(0.f,1-t*t));if(R.u()<.18f)continue;o->b.push_back({{t*3600+R.r(-200,200),y0+420*sinf(t*2.4f+ph)+160*sinf(t*7+ph),R.r(-700,700)},1,{R.r(380,820),(150+430*powf(R.u(),1.7f))*(.3f+.7f*e),R.r(400,800)}});}}}
 return o;}
static int collar(int c,char**v){const char*out=v[2];int W=c>3?atoi(v[3]):1024,H=c>4?atoi(v[4]):640,spp=c>5?atoi(v[5]):8;F Q=c>6?atof(v[6]):1.f;if(getenv("NT"))NT=atoi(getenv("NT"));{int f[3]={5,10,21};F w[3]={.56f,.28f,.16f};NA.make(192,f,w,3,11);int g[3]={6,13,28};F u[3]={.5f,.3f,.2f};NB.make(192,g,u,3,91);}
 const F t=.18f;LX={nrm({1,t,.0f}),nrm({-1,t,.0f}),{0,1,0},{0,-1,0},nrm({0,t,1}),nrm({0,t,-1})};const F cm[6]={0,0,0,0,.93f,-.93f};vector<F> px(size_t(W)*H*8,0.f);int w=W/2,h=H/2;
 for(int k=0;k<4;k++){O.clear();F X,Y;Obj*o=clump(301+k*7,k,X,Y);O.push_back(o);build(*o,(o->kind?48.f:13.f)/min(Q,1.3f),o->kind?110.f:42.f);Grid ta[6];for(int l=0;l<6;l++){ta[l]=o->rho;Grid&g=ta[l];par(g.nz,[&](int z){for(int y=0;y<g.ny;y++)for(int x=0;x<g.nx;x++)g.d[g.ix(x,y,z)]=tauTo(g.pos(x,y,z)+LX[l]*(g.h.x*.5f),LX[l],o->kind?120:60);});photons(*o,l,(int)(900000*Q),7+l*31+k);}
  F z0=o->lo.z,z1=o->hi.z;par(h,[&](int y){Rng R(y*77+3+k*999);for(int x=0;x<w;x++){F a8[8]={0};for(int s=0;s<spp;s++){V o0={((x+R.u())/w*2-1)*X,((y+R.u())/h*2-1)*Y,z0-10},d={0,0,1};F T=1,t=R.u()*20,L[6]={0},zd=0;while(T>.004f&&t<z1-z0+20){V p=o0+d*t;F q=o->sdf.at(p,1e4f),am=amp(*o);if(q>am){t+=min(400.f,q-am+6);continue;}F dn,r=density(*o,p,q,true,dn);if(r<=0){t+=max(4.f,min(200.f,dn*.55f));continue;}F sg=r*o->sig,ds=o->kind?40.f:7.f,st=expf(-sg*ds),g=T*(1-st);for(int l=0;l<6;l++){F tau=0,sp=o->kind?40.f:7.f,tt=sp*R.r(.4f,1.f);for(int j=0;j<5;j++){V m=p+LX[l]*tt;F q2=o->sdf.at(m,1e4f),dm;if(q2<am)tau+=density(*o,m,q2,true,dm)*o->sig*sp;tt+=sp;sp*=1.75f;}tau+=ta[l].at(p+LX[l]*tt,0);F S=0;F wt[3]={1,.55f,.30f},ex[3]={1,.32f,.1f};for(int i=0;i<3;i++){F gg=powf(.62f,i);S+=wt[i]*(.8f*hg(cm[l],.86f*gg)+.2f*hg(cm[l],-.15f*gg))*expf(-ex[i]*tau);}L[l]+=g*(S+o->flu[l].at(p,0)*(1/(4*PI)));}zd+=g*(t/(z1-z0));T*=st;t+=ds;}
     for(int l=0;l<6;l++)a8[l]+=L[l]/spp;a8[6]+=(1-T)/spp;a8[7]+=zd/spp;}
    for(int j=0;j<8;j++)px[size_t(j)*W*H+size_t(y+(k/2)*h)*W+x+(k%2)*w]=j==7?(a8[6]>1e-4f?a8[7]/a8[6]:.5f):a8[j];}});fprintf(stderr,"clump %d\n",k);}
 FILE*f=fopen(out,"wb");int hd[2]={W,H};fwrite(hd,4,2,f);fwrite(px.data(),4,px.size(),f);fclose(f);return 0;}
int main(int c,char**v){if(c>2&&string(v[1])=="collar")return collar(c,v);const char*out=c>1?v[1]:"clouds.f32";int W=c>2?atoi(v[2]):2048,H=c>3?atoi(v[3]):512,spp=c>4?atoi(v[4]):1;F Q=c>5?atof(v[5]):1.f;if(getenv("NT"))NT=atoi(getenv("NT"));const F D2=PI/180;
 F el=7*D2;MOON={0,sinf(el),cosf(el)};{F a=64*D2,e=3*D2;DAWN={sinf(a)*cosf(e),sinf(e),cosf(a)*cosf(e)};}
 {int f[3]={5,10,21};F w[3]={.56f,.28f,.16f};NA.make(192,f,w,3,11);int g[3]={6,13,28};F u[3]={.5f,.3f,.2f};NB.make(192,g,u,3,91);}fprintf(stderr,"noise\n");
 // ---- the skyline: az in degrees from the moon, distance, radius, height
 // one cathedral per frame (right of the moon, far left, behind), every other formation under half its size and far off in the haze
 tower(21,33*D2,27000,4700,15200,13,-.04f);tower(11,-30*D2,43000,2500,6000,8,.05f);tower(23,16.5f*D2,46000,1200,3200,5,-.04f);tower(83,-15*D2,48000,1300,2900,4,.02f);
 tower(31,-84*D2,30000,4300,13800,11,.05f);tower(81,-52*D2,46000,2300,5400,7,.03f);tower(41,72*D2,45000,2700,6600,8,-.05f);tower(85,55*D2,50000,2000,4600,7,0);
 tower(51,122*D2,36000,3000,8800,8,.04f);tower(61,-138*D2,31000,4300,13200,11,.03f);tower(71,172*D2,42000,2600,6800,8,.05f);
 {Rng R(5);for(int i=0;i<44;i++){F a=(i+R.u())*360/44.f;if(a>180)a-=360;if(fabsf(a)<11.f)continue;F d=R.r(38000,66000),r=R.r(420,1050);tower(100+i,a*D2,d,r,r*R.r(1.2f,2.7f),3+(int)(R.u()*3),R.r(-.08f,.1f),R.r(380,900));}}
 int big=0;for(auto*o:O){F vx=o->kind==1?(110):o->kind==2?70:max(26.f,62*o->q),lt=o->kind==1?300:o->kind==2?170:max(50.f,165*o->q);build(*o,vx/min(Q,1.3f),lt);big++;}fprintf(stderr,"built %d\n",big);
 for(size_t i=0;i<O.size();i++){Obj&o=*O[i];Grid&g=o.tau;g=o.rho;par(g.nz,[&](int z){for(int y=0;y<g.ny;y++)for(int x=0;x<g.nx;x++)g.d[g.ix(x,y,z)]=tauTo(g.pos(x,y,z)+MOON*(g.h.x*.5f),MOON,150);});int n=(int)((o.kind==0?(o.q>.5f?1500000:150000):500000)*Q);for(int l=0;l<6;l++){if(l>=3&&(o.kind||o.q<.5f))continue;photons(o,l,l>=3?n/2:n,7+i);}}fprintf(stderr,"lit\n");
 vector<F> px(size_t(W)*H*8,0.f);const F C=2.f,e0=-1.5f*D2,e1=45*D2;atomic<int> rows(0);
 par(H,[&](int y){Rng R(y*77+3);for(int x=0;x<W;x++){F a8[8]={0};for(int s=0;s<spp;s++){F u=(x+(spp>1?R.u():.5f))/W,vv=(y+(spp>1?R.u():.5f))/H;F t2=tanf((u-.5f)*PI)/C;F az=2*atanf(t2);F e=e0+(e1-e0)*vv;V d={sinf(az)*cosf(e),sinf(e),cosf(az)*cosf(e)};V o0={0,8,0};struct Hh{F a,b;Obj*o;};Hh h[24];int n=0;for(auto*o:O){F a,b;if(n<24&&box(*o,o0,d,a,b))h[n++]={a,b,o};}if(!n)continue;
   F T=1,t=1e9;for(int i=0;i<n;i++)t=min(t,h[i].a);F r8[8]={0};F cm=dot(d,MOON),cd=dot(d,DAWN);F ph[3],pd=.7f*hg(cd,.75f)+.3f*hg(cd,-.1f);for(int i=0;i<3;i++){F g=powf(.62f,i);ph[i]=.8f*hg(cm,.86f*g)+.2f*hg(cm,-.15f*g);}t+=R.u()*30;int guard=0;
   while(T>.004f&&guard++<1400){F nx=1e9;bool any=false;F best=1e9;F rho[24];F sg=0;for(int i=0;i<n;i++){rho[i]=0;if(t>=h[i].b)continue;if(t<h[i].a){nx=min(nx,h[i].a);continue;}any=true;V p=o0+d*t;F q=h[i].o->sdf.at(p,1e4f);F am=amp(*h[i].o);if(q>am){best=min(best,q-am+8);continue;}F dn;F r=density(*h[i].o,p,q,true,dn);if(r<=0){best=min(best,max(14.f*h[i].o->q+4,dn*.55f));continue;}rho[i]=r*h[i].o->sig;sg+=rho[i];best=min(best,h[i].o->kind?(h[i].o->kind==1?170.f:60.f):max(9.f,24*h[i].o->q));}
     if(!any){if(nx>9e8f)break;t=nx+R.u()*15;continue;}F ds=min(best,1200.f);if(sg>0){V p=o0+d*t;F tau=0;for(int i=0;i<n;i++)if(rho[i]>0){Obj&o=*h[i].o;if(o.kind==0){F st=22*o.q,tt=st*R.r(.4f,1.f);for(int k=0;k<5;k++){V m=p+MOON*tt;F q=o.sdf.at(m,1e4f),dn;if(q<amp(o))tau+=density(o,m,q,true,dn)*o.sig*st;tt+=st;st*=1.75f;}tau+=o.tau.at(p+MOON*tt,0);}else tau+=o.tau.at(p,0);}
       F st=expf(-sg*ds),g=T*(1-st);F S=ph[0]*expf(-tau)+.55f*ph[1]*expf(-.32f*tau)+.30f*ph[2]*expf(-.1f*tau);F hz=0;{V q=p;F Y=max(q.y,1.f)/2600.f;hz=expf(-(powf(t/52000.f,1.6f))*(1-expf(-Y))/Y*1.15f);}
       F L[6]={0};for(int i=0;i<n;i++)if(rho[i]>0){F w=rho[i]/sg;for(int l=0;l<6;l++)if(h[i].o->flu[l].d.size())L[l]+=w*h[i].o->flu[l].at(p,0)*(1/(4*PI));}
       r8[0]+=g*(S+L[0])*hz;r8[2]+=g*L[1]*hz;r8[3]+=g*(L[2]+pd*.6f*expf(-tau*.2f)*.2f)*hz;r8[4]+=g*L[3]*hz;r8[5]+=g*L[4]*hz;r8[6]+=g*L[5]*hz;T*=st;}
     t+=ds;}
   r8[1]=1-T;for(int k=0;k<8;k++)a8[k]+=r8[k]/spp;}
  for(int k=0;k<7;k++)px[size_t(k)*W*H+size_t(y)*W+x]=a8[k];}int r=++rows;if(r%128==0)fprintf(stderr,"row %d/%d\n",r,H);});
 // crepuscular rays: how much of the lit haze along each view ray the moon can see
 int w2=W/4,h2=H/4;vector<F> sh(w2*h2);par(h2,[&](int y){for(int x=0;x<w2;x++){F u=(x+.5f)/w2,vv=(y+.5f)/h2;F az=2*atanf(tanf((u-.5f)*PI)/C),e=e0+(e1-e0)*vv;V d={sinf(az)*cosf(e),sinf(e),cosf(az)*cosf(e)};F s=0,w=0;if(fabsf(az)<100*D2)for(int i=0;i<44;i++){F t=powf((i+.5f)/44,1.6f)*52000;V p={d.x*t,8+d.y*t,d.z*t};F r=expf(-max(p.y,0.f)/1900.f)*expf(-t/60000.f)*powf(t+300,.375f);s+=r*expf(-min(6.f,.5f*tauTo(p,MOON,420)));w+=r;}sh[y*w2+x]=w>0?s/w:1;}});
 for(int y=0;y<H;y++)for(int x=0;x<W;x++){F fx=(x+.5f)/4-.5f,fy=(y+.5f)/4-.5f;int X=cl(floorf(fx),0,w2-2),Y=cl(floorf(fy),0,h2-2);F ax=cl(fx-X),ay=cl(fy-Y);px[size_t(7)*W*H+size_t(y)*W+x]=(sh[Y*w2+X]*(1-ax)+sh[Y*w2+X+1]*ax)*(1-ay)+(sh[(Y+1)*w2+X]*(1-ax)+sh[(Y+1)*w2+X+1]*ax)*ay;}
 FILE*f=fopen(out,"wb");int hd[2]={W,H};fwrite(hd,4,2,f);fwrite(px.data(),4,px.size(),f);fclose(f);fprintf(stderr,"done\n");}
