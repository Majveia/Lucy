// The Mirror Sea: sculptor. Bodies as signed distance fields -> surface nets -> occlusion -> small binaries.
//   g++ -O3 -march=native -ffast-math -pthread forge.cpp -o forge
//   ./forge leviathan out.bin [cell] [preview.ppm]     ./forge rockA|rockB|rockC out.bin [cell] [preview.ppm]
// File: u32 verts, u32 indices, f32 min[3], f32 max[3]; per vertex u16 pos[3], u8 oct[2], u8 ao, u8 cavity, u8 material, u8 jaw (12 bytes); u32 indices
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cstring>
#include <string>
#include <vector>
#include <thread>
#include <atomic>
#include <algorithm>
#include <functional>
#include <cstdint>
using namespace std; typedef float F; const F PI=3.14159265f,TAU=2*PI;
struct V{F x,y,z;}; static inline V operator+(V a,V b){return{a.x+b.x,a.y+b.y,a.z+b.z};} static inline V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};} static inline V operator*(V a,F s){return{a.x*s,a.y*s,a.z*s};} static inline F dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;} static inline V crs(V a,V b){return{a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};} static inline F len(V a){return sqrtf(dot(a,a));} static inline V nrm(V a){return a*(1.f/max(len(a),1e-9f));}
static inline F cl(F x,F a=0,F b=1){return min(b,max(a,x));} static inline F sm(F a,F b,F x){F t=cl((x-a)/(b-a));return t*t*(3-2*t);} static inline F mix(F a,F b,F t){return a+(b-a)*t;} static inline F sq(F x){return x*x;} static inline F ga(F x){return expf(-x*x);}
static inline F smin(F a,F b,F k){if(k<=0)return min(a,b);F h=max(k-fabsf(a-b),0.f)/k;return min(a,b)-h*h*k*.25f;} static inline F smax(F a,F b,F k){return -smin(-a,-b,k);}
static inline uint32_t hh(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=0x85ebca6bu;return h^(h>>13);} static inline F h1(int x,int y=0,int z=0){return(hh(x,y,z)&0xffffff)/16777215.f;}
static F vn(F x,F y,F z){int X=floorf(x),Y=floorf(y),Z=floorf(z);F a=x-X,b=y-Y,c=z-Z;a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);return mix(mix(mix(h1(X,Y,Z),h1(X+1,Y,Z),a),mix(h1(X,Y+1,Z),h1(X+1,Y+1,Z),a),b),mix(mix(h1(X,Y,Z+1),h1(X+1,Y,Z+1),a),mix(h1(X,Y+1,Z+1),h1(X+1,Y+1,Z+1),a),b),c);}
static F fbm(F x,F y,F z,int o){F s=0,a=.5f,n=0;for(int i=0;i<o;i++){s+=a*vn(x,y,z);n+=a;a*=.5f;x=x*2.03f+7.1f;y=y*2.03f+3.7f;z=z*2.03f+5.3f;}return s/n-.5f;}
typedef vector<pair<F,F>> Tab; static F cur(const Tab&t,F s){int n=t.size(),i=0;if(s<=t[0].first)return t[0].second;if(s>=t[n-1].first)return t[n-1].second;while(i<n-2&&s>t[i+1].first)i++;auto&a=t[max(0,i-1)],&b=t[i],&c=t[i+1],&d=t[min(n-1,i+2)];F h=c.first-b.first,x=(s-b.first)/h,m0=(c.second-a.second)/max(1e-6f,c.first-a.first)*h,m1=(d.second-b.second)/max(1e-6f,d.first-b.first)*h,x2=x*x,x3=x2*x;return(2*x3-3*x2+1)*b.second+(x3-2*x2+x)*m0+(-2*x3+3*x2)*c.second+(x3-x2)*m1;}
struct Q{F d;F m,j;}; // distance, material, jaw weight
// ================================================================ LEVIATHAN (x right, y up, z = metres from the tip of the jaw to the tail)
static const F S_EYE=196,Y_EYE=-19,S_TH=418,RIB_D=30; static F X_EYE=50;
static const Tab wU={{0,2.5},{5,9},{14,14.5},{30,20},{60,27},{100,33.5},{140,40},{180,47},{220,53},{260,57}}, yT={{0,2.5},{6,6.5},{16,9},{35,12},{65,16},{100,21.5},{135,28},{160,34},{178,36.5},{200,37.5},{230,41},{270,45}}, yM={{0,-.5},{20,2.6},{50,5.2},{80,5.6},{105,2.8},{130,-4.2},{152,-14},{172,-25.5},{190,-33}}, wL={{0,3},{4,11},{12,18.5},{28,27},{60,37},{100,45.5},{140,51.5},{180,55},{220,57},{260,59}}, yB={{0,-4},{5,-10},{14,-17.5},{30,-27},{60,-39},{100,-50},{140,-57.5},{180,-61.5},{220,-63},{260,-63}};
static const Tab wB={{150,44},{200,52},{250,57.5},{310,61},{380,63},{450,61},{520,54},{590,43},{660,31},{730,20},{790,12.5},{830,9.5},{862,8},{880,5}}, tB={{150,30},{200,37.5},{250,43.5},{310,47},{380,48},{450,47},{520,45},{590,40},{660,33},{730,24.5},{790,16},{830,10},{862,6.5},{880,3}}, bB={{150,57},{200,62},{250,63},{310,62},{380,59},{450,54},{520,46},{590,37},{660,28.5},{730,21},{790,14.5},{830,9.5},{862,6.5},{880,3}};
static inline F tube(F ax,F y,F w,F t,F b,F n){F q=y>=0?y/t:-y/b,p=ax/w;F r=powf(powf(p,n)+powf(q,n),1/n);F rho=sqrtf(ax*ax+y*y);return r<1e-4f?-min(w,min(t,b)):rho*(1-1/r);}
struct Bump{F s,x,y,r;}; static vector<Bump> tub;
static F gapAt(F s){return max(0.f,(176-s))*.095f;}
static Q lev(V p){F s=p.z,y=p.y,ax=fabsf(p.x);Q o;o.m=0;o.j=0;F lum=1.25f*fbm(p.x/41+3,y/41,s/52,3)*2+.5f*fbm(p.x/12,y/12+9,s/14,2)*2;
 F d=1e3;
 // trunk
 {F w=cur(wB,s),t=cur(tB,s),b=cur(bB,s);F e=tube(ax,y,w,t,b,2.25f);e=max(e,s-880);e=max(e,(158-s)*.8f);d=e;}
 F ym=cur(yM,s),g=gapAt(s);
 if(s<262){ // two jaws
  F wu=cur(wU,s),yt=cur(yT,s),yc=ym+(yt-ym)*.16f;F up=tube(ax,y-yc,wu,yt-yc,yc-ym+1.5f,y>yc?1.85f:2.6f);up-=3.4f*ga(ax/4.6f)*sm(4,22,s)*(1-sm(120,150,s))*(y>0?1:0);up=max(up,-s);
  F wl=cur(wL,s),yb=cur(yB,s),yl=ym-g,yk=yl-(yl-yb)*.30f;F lo=tube(ax,y-yk,wl,yl-yk+3,yk-yb,y>yk?3.2f:2.15f);lo=smax(lo,y-yl+1.2f*ga((ax-wl+5)/5)*-1.4f,5);lo=max(lo,-(s-3));
  F k=sm(140,214,s);F jaw=smin(up,lo,k*34+.01f);F jw=(lo<up?1.f:0.f)*(1-sm(150,226,s));
  // whalebone: an inner wall between the lips
  F wb=wu-3.2f;F bal=max(max(ax-wb,y-(ym+3)),(yl-7)-y);bal=max(bal,max(7-s,s-178.f));bal=max(bal,-(ax-wb+6.f));F dj=min(jaw,bal);if(bal<jaw&&s<176){o.m=2;}
  o.j=jw;d=s<158?dj:smin(dj,d,mix(3,30,sm(158,214,s)));
  // rows of knuckles on rostrum and lip
  if(s<190)for(auto&b:tub){F ds=s-b.s;if(fabsf(ds)>b.r*2.2f)continue;F dx=ax-b.x,dy=y-b.y;F e=sqrtf(ds*ds+dx*dx+dy*dy)-b.r;if(e<6)d=smin(d,e,3.4f);}
  // brow, blowholes
  {F e=sqrtf(sq((s-172)/22)+sq(ax/13)+sq((y-33)/10.5f));d=smin(d,(e-1)*9.5f,9);F sl=max(fabsf(ax-4.6f-(s-176)*.10f)-1.5f,max(fabsf(s-175)-9,34-y));d=smax(d,-sl,2.2f);}
 }
 // folds of the neck and throat
 if(s>205&&s<330){d+=1.1f*cosf((s+y*.35f)*TAU/19)*sm(205,240,s)*(1-sm(290,330,s))*sm(30,-10,y);}
 // pleats from chin to belly
 {F yb=cur(s<240?yB:bB,s),wl=cur(s<240?wL:wB,s);F th=atan2f(ax/wl,-(y)/max(1.f,-(-fabsf(yb))));F arc=th*(wl+fabsf(yb))*.5f;F top=s<200?ym-g-7:mix(-34,-14,sm(200,300,s));F mk=sm(9,24,s)*(1-sm(470,545,s))*sm(top+5,top-7,y);if(mk>0&&o.m<1){F c=.5f+.5f*cosf(arc*TAU/(6.6f+1.2f*sm(60,200,s)));F gr=powf(c,5.f);d+=mk*(1.9f*gr-.5f);o.m=max(o.m,mk*(.55f+.44f*(1-gr)));}}
 // open chest: rim, sockets of the ribs, a spine in the hollow
 if(s>270&&s<560){F e=powf(powf(fabsf((s-S_TH)/119),4)+powf(ax/45,2.5f)+powf(fabsf((y-51)/47),2.5f),1/2.5f);F hol=(e-1)*40;F rag=3*fbm(p.x/16,y/16,s/16,3)*2;F before=d;d=smax(d,-(hol+rag),9);if(d>before+.5f)o.m=max(o.m,.02f);
  for(int k=0;k<7;k++){F sk=S_TH+(k-3)*RIB_D;F e2=sqrtf(sq((s-sk)/8.6f)+sq((ax-51.5f)/9.5f)+sq((y-31)/12.f));d=smin(d,(e2-1)*8.5f,8);}
  F vs=S_TH+roundf((s-S_TH)/13)*13;if(fabsf(vs-S_TH)<112){F e3=sqrtf(sq((s-vs)/5.4f)+sq(ax/8)+sq((y-5)/6.5f));F e4=sqrtf(sq((s-vs-2)/2.6f)+sq(ax/2.6f)+sq((y-12)/8));F b=min((e3-1)*5.5f,(e4-1)*2.6f);if(b<d+1)o.m=3;d=smin(d,b,3);}}
 // knuckled ridge and a small fin
 if(s>530&&s<800){for(int k=0;k<11;k++){F sk=548+k*22,r=8.5f-k*.45f;F e=len({p.x*1.3f,y-cur(tB,sk)+1.5f,s-sk})-r;d=smin(d,e,8);}F fh=26*(1-sq((s-640)/30));if(fabsf(s-640)<34){F hgt=cur(tB,s)+max(0.f,30*sm(612,652,s)*(1-sm(652,664,s)));F e=max(ax-3.2f*(1-cl((y-cur(tB,s))/32))-.8f,y-hgt);e=max(e,cur(tB,s)-8-y);d=smin(d,e,5);}(void)fh;}
 // flukes
 if(s>790){F a=ax/138;F le=822+10*a+72*powf(max(a,1e-4f),1.75f),te=880-17*ga(ax/6.5f)+44*powf(max(a,1e-4f),.9f)-9*sinf(PI*min(1.f,a*1.05f));if(a<1.02f){F c=(s-le)/max(1.f,te-le);F e2=max(max(le-s,s-te),(a-1)*138);F th=9.5f*(1-.88f*a)*sqrtf(cl(c))*(1-cl(c))*2.6f;F e=max(fabsf(y-10*a*a)-max(th,.7f),e2);d=smin(d,e,9);}else d=min(d,(a-1)*138+2);}
 // socket and lids: a shell with an almond opening
 {V c={X_EYE-3.0f,Y_EYE,S_EYE};V q={ax-c.x,y-c.y,s-c.z};F r=len(q);if(r<46){d+=.85f*cosf((r-9.5f)*.88f)*ga((r-17)/8)*sm(9,12,r)*(q.x>-6?1:0);F br=sqrtf(sq(q.x+1)+sq((q.y-9.5f-.02f*q.z*q.z*-1)*1.0f)+sq(q.z*.42f))-3.8f;d=smin(d,br,5);d=smax(d,-(r-8.5f),2.4f);F alm=fabsf(q.y+.6f)-5.1f*(1-sq(q.z/9.6f));F lid=max(fabsf(r-8.6f)-.95f,-alm);lid=max(lid,-(q.x+3));d=smin(d,lid,1.6f);if(r<20)o.m=min(o.m,.0f);}}
 if(o.m!=2)d+=lum*(o.m==3?.3f:1)*mix(.35f,1,sm(10,60,s))*(1-.8f*ga((len({ax-X_EYE,y-Y_EYE,s-S_EYE}))/16));
 o.d=d*.8f;return o;}
static void levInit(){F lo=0,hi=90;for(int i=0;i<40;i++){F m=(lo+hi)/2;F w=cur(wB,S_EYE),t=cur(tB,S_EYE),b=cur(bB,S_EYE);if(tube(m,Y_EYE,w,t,b,2.25f)<0)lo=m;else hi=m;}X_EYE=lo;
 auto top=[&](F s,F x){F wu=cur(wU,s),yt=cur(yT,s),ym=cur(yM,s),yc=ym+(yt-ym)*.16f;F p=cl(x/wu);return yc+(yt-yc)*powf(max(0.f,1-powf(p,1.85f)),1/1.85f);};
 for(int i=0;i<13;i++){F s=9+i*9.3f+h1(i,1)*3;tub.push_back({s,0,top(s,0)+2.2f,2.5f+h1(i,2)*1.0f});}
 for(int i=0;i<15;i++){F s=8+i*9.6f+h1(i,3)*4,x=cur(wU,s)*(.62f+.06f*h1(i,4));tub.push_back({s,x,top(s,x),2.5f+h1(i,5)*1.3f});}
 for(int i=0;i<14;i++){F s=11+i*10+h1(i,6)*4,x=cur(wU,s)*(.90f+.03f*h1(i,7));tub.push_back({s,x,top(s,x)-.5f,2.2f+h1(i,8)*1.2f});}
 for(int i=0;i<15;i++){F s=7+i*10+h1(i,9)*4;F yl=cur(yM,s)-gapAt(s);tub.push_back({s,cur(wL,s)-1.0f,yl-9-h1(i,10)*3,2.3f+h1(i,11)*1.5f});}
 for(int i=0;i<12;i++){F s=5+h1(i,12)*40,x=cur(wL,s)*(.3f+.6f*h1(i,13));F yb=cur(yB,s);tub.push_back({s,x,yb*sqrtf(max(0.f,1-sq(x/cur(wL,s))))*.97f,2.1f+h1(i,14)*1.6f});}}
// ================================================================ ROCKS (y up, water at 0)
static F ridge(F x,F y,F z){F n=fbm(x,y,z,4);return 1-fabsf(n)*3.4f;}
static F strata(F y,F t,int seed,F&hard){F u=y/t;int i=floorf(u);F f=u-i;F a=h1(i,seed),b=h1(i+1,seed);hard=a;F e=sm(.78f,1.f,f);return mix(a,b,e);} // recess of each bed
static F mass(V p,F cx,F cz,F rx,F rz,F h,F lean,F sharp,int seed){F t=cl(p.y/h,-.3f,1.4f);F x=p.x-cx-lean*h*t*t,z=p.z-cz;F an=atan2f(z/rz,x/rx);F wob=1+.20f*sinf(an*2+seed)+.13f*sinf(an*3+seed*2.1f+t*1.7f)+.07f*sinf(an*5+seed*.7f);F tp=t<0?1-.35f*t:powf(max(0.f,1-powf(t,sharp)),.62f);tp=max(tp,.0f)*(1+.10f*sinf(t*7+seed));F r=sqrtf(sq(x/rx)+sq(z/rz));F R=wob*tp;F m=min(rx,rz);return max((r-R)*m*.8f,(p.y-h)*.8f);}
static Q rock(V p,int kind){Q o;o.j=0;o.m=0;F S=kind==0?55:kind==1?136:275;F u=S/100;V q=p;q.x+=u*9*fbm(p.x/(40*u),p.y/(60*u),p.z/(40*u)+7,3)*2;q.z+=u*9*fbm(p.x/(40*u)+11,p.y/(60*u),p.z/(40*u),3)*2;F d;
 if(kind==0){d=mass(q,-20,0,56,30,46,.02f,5.5f,3);d=smin(d,mass(q,34,6,30,22,56,-.05f,4.0f,5),9);d=smin(d,mass(q,-68,-8,17,15,17,0,3,8),7);V a={q.x-8,q.y-6,q.z};F hol=max(sqrtf(sq(a.x/12.5f)+sq(max(a.y,0.f)/22))-1,-(a.y+30)/20)*11;(void)hol;F ar=sqrtf(sq((q.x-9)/12)+sq(max(q.y-2,0.f)/23))-1;d=smax(d,-ar*11,5);}
 else if(kind==1){d=mass(q,0,0,33,27,136,.055f,2.7f,11);d=smin(d,mass(q,34,-10,20,19,82,.10f,3.2f,13),7);d=smin(d,mass(q,-30,12,24,18,41,-.03f,3.6f,17),8);d=smin(d,mass(q,62,6,9,8,22,.1f,2.4f,19),4);}
 else {d=mass(q,0,0,72,54,275,.03f,1.9f,23);d=smin(d,mass(q,82,14,52,44,196,-.05f,2.3f,29),14);d=smin(d,mass(q,-86,-6,58,46,152,.05f,2.6f,31),16);d=smin(d,mass(q,156,-12,40,34,88,-.04f,3.0f,37),12);d=smin(d,mass(q,-150,18,34,30,58,.02f,3.2f,41),10);d=smin(d,mass(q,-18,52,38,30,118,.0f,2.4f,43),10);}
 F tl=p.x*.045f+p.z*.03f+6*u*fbm(p.x/(70*u),0,p.z/(70*u),2)*2;F hd;F s1=strata(p.y+tl,6.2f*u,kind*7+1,hd),h2;F s2=strata(p.y+tl*1.02f+3,2.1f*u,kind*7+2,h2);F cr=ridge(p.x/(19*u),p.y/(88*u),p.z/(19*u)),cr2=ridge(p.x/(7*u)+5,p.y/(30*u),p.z/(7*u));
 d+=u*(4.6f*(s1-.42f)+1.5f*(s2-.5f))*sm(-6*u,8*u,p.y);d+=u*(6.5f*sm(.62f,1.f,cr)*(.4f+.6f*hd)+2.0f*sm(.66f,1.f,cr2));d+=u*1.3f*fbm(p.x/(5*u),p.y/(5*u),p.z/(5*u),3)*2;
 d+=u*7.5f*ga((p.y-3.2f*u)/(4.6f*u))*(.55f+.45f*vn(p.x/(12*u),0,p.z/(12*u))); // the sea eats a notch
 for(int i=0;i<16;i++){F a=h1(i,kind,5)*TAU,r=(kind==0?74:kind==1?58:178)*(.72f+.5f*h1(i,kind,6)),R=u*(3.2f+6.5f*sq(h1(i,kind,7)));V c={cosf(a)*r*(kind==0?1.1f:1),-R*.25f,sinf(a)*r*(kind==2?.55f:.72f)};F e=len({p.x-c.x,(p.y-c.y)*1.25f,p.z-c.z})-R*(1+.45f*fbm(p.x/(3.5f*u)+i,p.y/(3.5f*u),p.z/(3.5f*u),2)*2);d=smin(d,e,1.2f*u);}
 o.d=d*.62f;o.m=hd;return o;}
// ================================================================ surface nets
struct Mesh{vector<V> p,n;vector<F> ao,cv,m,j;vector<uint32_t> i;};
static int NT=2; template<class Fn> static void par(int n,Fn f){atomic<int> i(0);vector<thread> t;for(int k=0;k<NT;k++)t.emplace_back([&]{int j;while((j=i++)<n)f(j);});for(auto&x:t)x.join();}
static Mesh nets(function<Q(V)> f,V lo,V hi,F h){Mesh M;int nx=(hi.x-lo.x)/h+2,ny=(hi.y-lo.y)/h+2,nz=(hi.z-lo.z)/h+2;vector<F> g(size_t(nx)*ny*nz,1e3f);const int B=6;auto ix=[&](int x,int y,int z){return(size_t(z)*ny+y)*nx+x;};auto P=[&](int x,int y,int z){return V{lo.x+x*h,lo.y+y*h,lo.z+z*h};};
 par(nz/B+1,[&](int bz){for(int by=0;by<=ny/B;by++)for(int bx=0;bx<=nx/B;bx++){V c=P(bx*B+B/2,by*B+B/2,bz*B+B/2);F d=f(c).d;bool far=fabsf(d)>h*B*1.5f+7;for(int z=bz*B;z<min(nz,(bz+1)*B);z++)for(int y=by*B;y<min(ny,(by+1)*B);y++)for(int x=bx*B;x<min(nx,(bx+1)*B);x++)g[ix(x,y,z)]=far?d:f(P(x,y,z)).d;}});
 vector<int32_t> id(g.size(),-1);for(int z=0;z<nz-1;z++)for(int y=0;y<ny-1;y++)for(int x=0;x<nx-1;x++){F v[8];int s=0;for(int k=0;k<8;k++){v[k]=g[ix(x+(k&1),y+((k>>1)&1),z+(k>>2))];s+=v[k]<0;}if(s==0||s==8)continue;V c={0,0,0};int n=0;static const int E[12][2]={{0,1},{2,3},{4,5},{6,7},{0,2},{1,3},{4,6},{5,7},{0,4},{1,5},{2,6},{3,7}};for(auto&e:E){F a=v[e[0]],b=v[e[1]];if((a<0)==(b<0))continue;F t=a/(a-b);V A={F(e[0]&1),F((e[0]>>1)&1),F(e[0]>>2)},Bb={F(e[1]&1),F((e[1]>>1)&1),F(e[1]>>2)};c=c+A+(Bb-A)*t;n++;}c=c*(1.f/n);id[ix(x,y,z)]=M.p.size();M.p.push_back({lo.x+(x+c.x)*h,lo.y+(y+c.y)*h,lo.z+(z+c.z)*h});}
 auto quad=[&](int a,int b,int c,int d,bool fl){if(a<0||b<0||c<0||d<0)return;V pa=M.p[a],pb=M.p[b],pc=M.p[c],pd=M.p[d];bool alt=len(pa-pc)>len(pb-pd);uint32_t q[6]={(uint32_t)a,(uint32_t)b,(uint32_t)c,(uint32_t)a,(uint32_t)c,(uint32_t)d};if(alt){uint32_t r[6]={(uint32_t)a,(uint32_t)b,(uint32_t)d,(uint32_t)b,(uint32_t)c,(uint32_t)d};memcpy(q,r,sizeof q);}for(int k=0;k<6;k+=3){M.i.push_back(q[k]);M.i.push_back(q[fl?k+2:k+1]);M.i.push_back(q[fl?k+1:k+2]);}};
 for(int z=1;z<nz-1;z++)for(int y=1;y<ny-1;y++)for(int x=1;x<nx-1;x++){F a=g[ix(x,y,z)];F b=g[ix(x+1,y,z)];if((a<0)!=(b<0))quad(id[ix(x,y-1,z-1)],id[ix(x,y,z-1)],id[ix(x,y,z)],id[ix(x,y-1,z)],a>=0);b=g[ix(x,y+1,z)];if((a<0)!=(b<0))quad(id[ix(x-1,y,z-1)],id[ix(x-1,y,z)],id[ix(x,y,z)],id[ix(x,y,z-1)],a>=0);b=g[ix(x,y,z+1)];if((a<0)!=(b<0))quad(id[ix(x-1,y-1,z)],id[ix(x,y-1,z)],id[ix(x,y,z)],id[ix(x-1,y,z)],a>=0);}
 // keep only the largest pieces
 {vector<int> r(M.p.size());for(size_t k=0;k<r.size();k++)r[k]=k;function<int(int)> fd=[&](int a){while(r[a]!=a)a=r[a]=r[r[a]];return a;};for(size_t k=0;k<M.i.size();k+=3){int a=fd(M.i[k]),b=fd(M.i[k+1]),c=fd(M.i[k+2]);r[b]=a;r[fd(c)]=a;}vector<int> cnt(r.size(),0);for(size_t k=0;k<r.size();k++)cnt[fd(k)]++;vector<int> nw(r.size(),-1);vector<V> p2;for(size_t k=0;k<r.size();k++)if(cnt[fd(k)]>220){nw[k]=p2.size();p2.push_back(M.p[k]);}vector<uint32_t> i2;for(size_t k=0;k<M.i.size();k+=3)if(nw[M.i[k]]>=0)for(int c=0;c<3;c++)i2.push_back(nw[M.i[k+c]]);M.p=p2;M.i=i2;}
 int n=M.p.size();M.n.resize(n);M.ao.resize(n);M.cv.resize(n);M.m.resize(n);M.j.resize(n);F S=len(hi-lo);par(n/512+1,[&](int b){for(int k=b*512;k<min(n,(b+1)*512);k++){V p=M.p[k];F e=h*.55f;V N={f({p.x+e,p.y,p.z}).d-f({p.x-e,p.y,p.z}).d,f({p.x,p.y+e,p.z}).d-f({p.x,p.y-e,p.z}).d,f({p.x,p.y,p.z+e}).d-f({p.x,p.y,p.z-e}).d};N=nrm(N);M.n[k]=N;Q q=f(p);M.m[k]=q.m;M.j[k]=q.j;F oc=0,w=0;V t=nrm(fabsf(N.y)<.9f?crs(N,{0,1,0}):crs(N,{1,0,0})),bb=crs(N,t);for(int r=0;r<9;r++){F a=r*2.39996f,c=r==0?1:.62f;V dd=nrm(N*c+(t*cosf(a)+bb*sinf(a))*sqrtf(1-c*c));for(int s=0;s<4;s++){F l=h*2.2f*powf(2.1f,s);F v=f(p+dd*l).d/.75f;F ww=1.f/(1+s*.35f);oc+=ww*cl(v/(l*c*.8f));w+=ww;}}M.ao[k]=oc/w;F cv=0;for(int a=0;a<4;a++){V o=(a<2?t:bb)*(a&1?-h*2.f:h*2.f);cv+=f(p+o).d;}M.cv[k]=cl(.5f+cv/(4*h)*.55f);}});(void)S;return M;}
static void save(const Mesh&M,const char*fn){V lo={1e9,1e9,1e9},hi=lo*-1;for(auto&p:M.p){lo={min(lo.x,p.x),min(lo.y,p.y),min(lo.z,p.z)};hi={max(hi.x,p.x),max(hi.y,p.y),max(hi.z,p.z)};}FILE*f=fopen(fn,"wb");uint32_t h[2]={(uint32_t)M.p.size(),(uint32_t)M.i.size()};fwrite(h,4,2,f);fwrite(&lo,4,3,f);fwrite(&hi,4,3,f);for(size_t k=0;k<M.p.size();k++){uint16_t q[3]={(uint16_t)((M.p[k].x-lo.x)/(hi.x-lo.x)*65535+.5f),(uint16_t)((M.p[k].y-lo.y)/(hi.y-lo.y)*65535+.5f),(uint16_t)((M.p[k].z-lo.z)/(hi.z-lo.z)*65535+.5f)};fwrite(q,2,3,f);V n=M.n[k];F s=fabsf(n.x)+fabsf(n.y)+fabsf(n.z);F ex=n.x/s,ey=n.y/s;if(n.z<0){F a=(1-fabsf(ey))*(ex>=0?1:-1),b=(1-fabsf(ex))*(ey>=0?1:-1);ex=a;ey=b;}uint8_t b[6]={(uint8_t)cl((ex*.5f+.5f)*255+.5f,0,255),(uint8_t)cl((ey*.5f+.5f)*255+.5f,0,255),(uint8_t)cl(M.ao[k]*255,0,255),(uint8_t)cl(M.cv[k]*255,0,255),(uint8_t)cl(M.m[k]*64,0,255),(uint8_t)cl(M.j[k]*255,0,255)};fwrite(b,1,6,f);}fwrite(M.i.data(),4,M.i.size(),f);fclose(f);fprintf(stderr,"%zu verts %zu tris %.2f MB\n",M.p.size(),M.i.size()/3,(32+M.p.size()*12.+M.i.size()*4.)/1e6);}
// ================================================================ preview: z-buffer, key from behind, a moon
struct Cam{V o,f,r,u;F t;}; static Cam look(V o,V at,F fov){Cam c;c.o=o;c.f=nrm(at-o);c.r=nrm(crs(c.f,{0,1,0}));c.u=crs(c.r,c.f);c.t=tanf(fov*PI/360);return c;}
static void draw(vector<F>&zb,vector<V>&im,int W,int H,const vector<V>&P,const vector<V>&N,const Mesh&M,Cam c,V L,F amb,bool open=false){for(size_t k=0;k<M.i.size();k+=3){F x[3],y[3],z[3];bool bad=false;for(int a=0;a<3;a++){V q=P[M.i[k+a]]-c.o;z[a]=dot(q,c.f);if(z[a]<1)bad=true;x[a]=(dot(q,c.r)/z[a]/c.t*H/W*.5f+.5f)*W;y[a]=(.5f-dot(q,c.u)/z[a]/c.t*.5f)*H;}if(bad)continue;F ar=(x[1]-x[0])*(y[2]-y[0])-(x[2]-x[0])*(y[1]-y[0]);if(fabsf(ar)<1e-6f)continue;int x0=max(0.f,floorf(min({x[0],x[1],x[2]}))),x1=min(W-1.f,ceilf(max({x[0],x[1],x[2]}))),y0=max(0.f,floorf(min({y[0],y[1],y[2]}))),y1=min(H-1.f,ceilf(max({y[0],y[1],y[2]})));for(int j=y0;j<=y1;j++)for(int i=x0;i<=x1;i++){F px=i+.5f,py=j+.5f;F b=((px-x[0])*(y[2]-y[0])-(x[2]-x[0])*(py-y[0]))/ar,g=((x[1]-x[0])*(py-y[0])-(px-x[0])*(y[1]-y[0]))/ar,a=1-b-g;if(a<-1e-4f||b<-1e-4f||g<-1e-4f)continue;F iz=a/z[0]+b/z[1]+g/z[2];if(iz<=zb[j*W+i])continue;zb[j*W+i]=iz;V n=nrm(N[M.i[k]]*a+N[M.i[k+1]]*b+N[M.i[k+2]]*g),w=P[M.i[k]]*a+P[M.i[k+1]]*b+P[M.i[k+2]]*g;V v=nrm(c.o-w);if(dot(n,v)<0&&open)n=n*-1;F ao=M.ao[M.i[k]]*a+M.ao[M.i[k+1]]*b+M.ao[M.i[k+2]]*g,m=M.m[M.i[k]];F nl=max(0.f,dot(n,L)),rim=powf(1-max(0.f,dot(n,v)),3.f);F al=m>=2.9f?.55f:m>=1.9f?.4f:mix(.16f,.34f,cl(m));F s=al*(nl*1.5f+amb*(.35f+.65f*ao*ao)*(.6f+.4f*n.y))+rim*.10f*ao;im[j*W+i]={s*1.f,s*1.02f,s*1.08f};}}}
static void ppm(const char*fn,const vector<V>&im,int W,int H){FILE*f=fopen(fn,"wb");fprintf(f,"P6\n%d %d\n255\n",W,H);for(auto&c:im){uint8_t b[3]={(uint8_t)(255*powf(cl(c.x),1/2.2f)),(uint8_t)(255*powf(cl(c.y),1/2.2f)),(uint8_t)(255*powf(cl(c.z),1/2.2f))};fwrite(b,1,3,f);}fclose(f);}
int main(int c,char**v){string k=v[1];F cell=c>3?atof(v[3]):2;if(getenv("NT"))NT=atoi(getenv("NT"));Mesh M;if(k=="leviathan"){levInit();fprintf(stderr,"eye x %.1f\n",X_EYE);M=nets(lev,{-146,-72,-4},{146,72,934},cell);}else{int r=k.back()-'A';F S=r==0?55:r==1?136:275;V e={r==0?110.f:r==1?100.f:225.f,0,r==0?62.f:r==1?80.f:130.f};M=nets([r](V p){return rock(p,r);},{-e.x,-S*.16f,-e.z},{e.x,S*1.18f,e.z},cell);}
 save(M,v[2]);if(c>4){int W=1500,H=844;vector<V> im(W*H,V{.012f,.016f,.026f});vector<F> zb(W*H,0);auto sub=[&](int X,int Y,int w,int h,Cam cm,V L,F amb){vector<V> a(w*h,V{.012f,.016f,.026f});vector<F> z(w*h,0);draw(z,a,w,h,M.p,M.n,M,cm,nrm(L),amb);for(int j=0;j<h;j++)for(int i=0;i<w;i++)im[(Y+j)*W+X+i]=a[j*w+i];};
  if(k=="leviathan"){sub(0,0,1500,300,look({900,40,440},{0,-5,440},14.f),{.5f,.8f,-.3f},.9f);sub(0,300,750,544,look({330,40,-40},{10,-8,118},38),{.2f,.9f,-.5f},.9f);sub(750,300,750,272,look({95,-10,150},{45,-19,196},46),{.2f,.9f,-.5f},.9f);sub(750,572,750,272,look({260,190,560},{0,10,420},36),{-.3f,.8f,-.5f},.9f);}
  else{F S=k=="rockA"?55:k=="rockB"?136:275;sub(0,0,750,844,look({S*.8f,S*.25f,S*3.2f},{0,S*.42f,0},36),{-.6f,.45f,-.4f},.7f);sub(750,0,750,844,look({-S*2.9f,S*.18f,-S*1.4f},{0,S*.42f,0},36),{-.6f,.45f,.5f},.7f);}
  ppm(v[4],im,W,H);}}
