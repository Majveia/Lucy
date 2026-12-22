// The drowned moon: a crater history painted in order of age on a sphere seen from far away.
//   g++ -O3 -march=native -ffast-math -pthread moon.cpp -o moon && ./moon moon.u8 1024
// Output: N, then 3 N*N byte planes: albedo, normal.x, normal.y (0.5 = flat), disc fills the square
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <vector>
#include <algorithm>
#include <cstdint>
using namespace std; typedef float F; const F PI=3.14159265f;
struct R_{uint64_t s;F u(){s^=s<<13;s^=s>>7;s^=s<<17;return(s>>40)/16777216.f;}F r(F a,F b){return a+(b-a)*u();}};
static F h2(int x,int y,int z){uint32_t h=x*374761393u+y*668265263u+z*2147483647u;h=(h^(h>>13))*1274126177u;h^=h>>16;h*=0x85ebca6bu;h^=h>>13;return(h&0xffffff)/16777215.f;}
static F vn(F x,F y,F z){int X=floorf(x),Y=floorf(y),Z=floorf(z);F a=x-X,b=y-Y,c=z-Z;a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);auto L=[](F p,F q,F t){return p+(q-p)*t;};return L(L(L(h2(X,Y,Z),h2(X+1,Y,Z),a),L(h2(X,Y+1,Z),h2(X+1,Y+1,Z),a),b),L(L(h2(X,Y,Z+1),h2(X+1,Y,Z+1),a),L(h2(X,Y+1,Z+1),h2(X+1,Y+1,Z+1),a),b),c);}
static F fbm(F x,F y,F z,int o){F s=0,a=.5f,n=0;for(int i=0;i<o;i++){s+=a*vn(x,y,z);n+=a;a*=.5f;x=x*2.03f+7;y=y*2.03f+3;z=z*2.03f+5;}return s/n;}
static F sm(F a,F b,F x){F t=min(1.f,max(0.f,(x-a)/(b-a)));return t*t*(3-2*t);}
int main(int c,char**v){int N=c>2?atoi(v[2]):1024;vector<F> h(N*N,0),al(N*N,0),X(N*N),Y(N*N),Z(N*N);R_ R{88172645463325252ull};
 for(int j=0;j<N;j++)for(int i=0;i<N;i++){F x=(i+.5f)/N*2-1,y=1-(j+.5f)/N*2;F r2=x*x+y*y;F z=sqrtf(max(0.f,1-r2));int k=j*N+i;X[k]=x;Y[k]=y;Z[k]=z;h[k]=.030f*(fbm(x*3+9,y*3,z*3,6)-.5f)+.006f*(fbm(x*22,y*22+4,z*22,4)-.5f);al[k]=.66f+.26f*(fbm(x*5,y*5+31,z*5,6)-.5f)+.12f*(fbm(x*40,y*40+31,z*40,3)-.5f);}
 auto crater=[&](F cx,F cy,F r,F fresh,bool ray){F cz=sqrtf(max(0.f,1-cx*cx-cy*cy));F ext=r*(ray?14.f:2.6f);int i0=max(0,(int)((cx-ext+1)*.5f*N)),i1=min(N-1,(int)((cx+ext+1)*.5f*N)+1),j0=max(0,(int)((1-cy-ext)*.5f*N)),j1=min(N-1,(int)((1-cy+ext)*.5f*N)+1);F dep=r*.17f*powf(min(1.f,.045f/max(r,.004f)),.45f)*(.35f+.65f*fresh);F ph=R.u()*50;
  for(int j=j0;j<=j1;j++)for(int i=i0;i<=i1;i++){int k=j*N+i;if(X[k]*X[k]+Y[k]*Y[k]>1)continue;F dx=X[k]-cx,dy=Y[k]-cy,dz=Z[k]-cz;F d=sqrtf(dx*dx+dy*dy+dz*dz)/r;if(d>ext/r)continue;F an=atan2f(dy,dx+dz*.5f);F wob=1+.10f*(vn(an*2.2f+ph,r*99,3)-.5f)+.06f*(vn(an*7+ph,r*77,5)-.5f);d*=wob;
   if(d<1.02f){F fl=sm(.62f,1.0f,d);F bowl=-dep+(dep*1.32f)*fl*fl;if(r>.03f){bowl+=dep*.42f*expf(-d*d*46)*fresh;F te=sm(.72f,.76f,d)*.12f+sm(.85f,.88f,d)*.1f;bowl+=dep*(te-.1f*fl);}F keep=r>.02f?.12f:.25f;h[k]=h[k]*(keep+(1-keep)*sm(.9f,1.02f,d))+bowl*(1-sm(1.0f,1.02f,d))+dep*.32f*sm(1.0f,1.02f,d)*0;al[k]+=fresh*(.07f*sm(.6f,1,d)+.02f);}
   if(d>=1.0f&&d<2.6f){F e=powf(1/d,4.2f);h[k]+=dep*.32f*e*(.75f+.5f*vn(an*9+ph,d*2,1));al[k]+=.045f*fresh*e;}
   if(ray&&d>1.0f){F s=powf(vn(an*8+ph,2,7)*.62f+vn(an*23+ph,4,2)*.38f,3.f)*2.6f;al[k]+=.30f*fresh*s*powf(1/d,1.05f)*(1-sm(ext/r*.45f,ext/r,d));}}};
 auto field=[&](int n,F a,F b,F f0,F f1){vector<F> rs(n);for(auto&q:rs){F u=R.u();q=1/sqrtf((1-u)/(a*a)+u/(b*b));}sort(rs.rbegin(),rs.rend());for(int i=0;i<n;i++){F z=R.r(.03f,1),p=R.u()*2*PI,s=sqrtf(1-z*z);crater(s*cosf(p),s*sinf(p),rs[i],R.r(f0,f1),false);}};
 field(2600,.0075f,.15f,.05f,.45f);
 // seas of basalt: overlapping basins, flooded and dark
 F B[13][3]={{-.34f,.42f,.36f},{-.55f,.05f,.33f},{-.30f,-.18f,.24f},{.10f,.34f,.23f},{.34f,.20f,.25f},{.52f,-.02f,.17f},{.64f,.30f,.13f},{-.62f,.38f,.22f},{-.12f,.08f,.17f},{-.42f,-.40f,.17f},{.30f,-.20f,.12f},{.02f,.62f,.13f},{-.05f,-.36f,.10f}};
 for(int k=0;k<N*N;k++){if(X[k]*X[k]+Y[k]*Y[k]>1)continue;F w=.16f*(fbm(X[k]*4+3,Y[k]*4,Z[k]*4,6)-.5f)*2+.05f*(fbm(X[k]*18+3,Y[k]*18,Z[k]*18,4)-.5f)*2;F d=9;for(auto&b:B){F q=hypotf(X[k]-b[0],Y[k]-b[1])-b[2]*.92f;d=min(d,q)-0;}F m=1-sm(-.035f,.03f,d+w);if(m>0){F lv=-.012f+.003f*fbm(X[k]*9,Y[k]*9,3,4)+.0022f*powf(fabsf(fbm(X[k]*7+5,Y[k]*7,8,4)-.5f)*2,.35f);h[k]=h[k]*(1-m*.93f)+lv*m*.93f;al[k]=al[k]*(1-m)+m*(.30f+.17f*(fbm(X[k]*6+1,Y[k]*6,2,6)-.5f)*2+.1f*(al[k]-.66f));}}
 field(5200,.0032f,.045f,.35f,1.f);
 crater(-.12f,-.68f,.034f,1.f,true);crater(-.30f,.13f,.030f,.9f,true);crater(-.60f,.14f,.018f,.95f,true);crater(.70f,.52f,.015f,.95f,true);crater(.38f,-.52f,.02f,.8f,true);crater(-.73f,-.16f,.012f,.9f,true);crater(.12f,.80f,.012f,.9f,true);
 vector<uint8_t> o(3*N*N,128);for(int j=0;j<N;j++)for(int i=0;i<N;i++){int k=j*N+i;auto H=[&](int a,int b){a=min(N-1,max(0,a));b=min(N-1,max(0,b));int q=b*N+a;return X[q]*X[q]+Y[q]*Y[q]>1?h[k]:h[q];};F gx=(H(i+1,j)-H(i-1,j))*N*.25f,gy=(H(i,j-1)-H(i,j+1))*N*.25f;o[k]=(uint8_t)min(255.f,max(0.f,al[k]*255+R.u()));o[N*N+k]=(uint8_t)min(255.f,max(0.f,128-gx*230+R.u()-.5f));o[2*N*N+k]=(uint8_t)min(255.f,max(0.f,128-gy*230+R.u()-.5f));}
 FILE*f=fopen(v[1],"wb");fwrite(o.data(),1,o.size(),f);fclose(f);}
