// void-and-cluster blue noise, 128x128, 4 independent channels -> raw RGBA8
#include <cstdio>
#include <vector>
#include <cmath>
#include <random>
#include <algorithm>
#include <thread>
using namespace std;
const int N=128,M=N*N; const double S=1.9; 
static vector<float> K;
static void add(vector<double>&e,int p,double s){int px=p%N,py=p/N;for(int y=-10;y<=10;y++)for(int x=-10;x<=10;x++){int q=((py+y+N)%N)*N+((px+x+N)%N);e[q]+=s*K[(y+10)*21+x+10];}}
static void gen(int seed,vector<unsigned char>&out){mt19937 r(seed);vector<int>b(M,0);vector<double>e(M,0);vector<int>rank(M,0);int n1=M/10;
 {vector<int>i(M);for(int k=0;k<M;k++)i[k]=k;shuffle(i.begin(),i.end(),r);for(int k=0;k<n1;k++){b[i[k]]=1;add(e,i[k],1);}}
 auto tight=[&](){int p=-1;double m=-1e9;for(int k=0;k<M;k++)if(b[k]&&e[k]>m){m=e[k];p=k;}return p;};
 auto voidp=[&](){int p=-1;double m=1e9;for(int k=0;k<M;k++)if(!b[k]&&e[k]<m){m=e[k];p=k;}return p;};
 for(int it=0;it<20000;it++){int c=tight();b[c]=0;add(e,c,-1);int v=voidp();b[v]=1;add(e,v,1);if(v==c)break;}
 vector<int>b0=b;vector<double>e0=e;
 for(int k=n1-1;k>=0;k--){int c=tight();b[c]=0;add(e,c,-1);rank[c]=k;}
 b=b0;e=e0;for(int k=n1;k<M;k++){int v=voidp();b[v]=1;add(e,v,1);rank[v]=k;}
 out.resize(M);for(int k=0;k<M;k++)out[k]=(unsigned char)min(255,(int)((rank[k]+0.5)*256.0/M));}
int main(int c,char**v){K.resize(441);for(int y=-10;y<=10;y++)for(int x=-10;x<=10;x++)K[(y+10)*21+x+10]=exp(-(x*x+y*y)/(2*S*S));
 vector<unsigned char>o[4];thread t[4];for(int i=0;i<4;i++)t[i]=thread(gen,1234+i*77,ref(o[i]));for(auto&x:t)x.join();
 FILE*f=fopen(v[1],"wb");for(int k=0;k<M;k++)for(int i=0;i<4;i++)fputc(o[i][k],f);fclose(f);}
