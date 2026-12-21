/**
 * Temporal super-resolution: jittered low-res samples are splatted with a
 * sub-pixel aware kernel into an output-resolution history. Variance clipping in
 * YCoCg, Catmull-Rom history, closest-depth motion, confidence driven blend.
 * history.a stores the accumulated sample count.
 */
export const TAA = /* glsl */ `
uniform sampler2D tColor,tDepth,tNV,tHist; uniform vec2 uJit; uniform float uReset,uMaxN; layout(location=0) out vec4 o;
vec3 toY(vec3 c){ return vec3(dot(c,vec3(0.25,0.5,0.25)),dot(c,vec3(0.5,0.0,-0.5)),dot(c,vec3(-0.25,0.5,-0.25))); }
vec3 toR(vec3 c){ float t=c.x-c.z; return vec3(t+c.y,c.x+c.z,t-c.y); }
vec3 tm(vec3 c){ return c/(1.0+l_max3(c)); } vec3 itm(vec3 c){ return c/max(1.0-l_max3(c),1e-3); }
vec4 cat(sampler2D t, vec2 uv, vec2 r){ vec2 s=uv*r, c=floor(s-0.5)+0.5, f=s-c; vec2 w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f); vec2 w12=w1+w2, p0=(c-1.0)/r, p3=(c+2.0)/r, p12=(c+w2/w12)/r;
  vec4 k=vec4(0.0); float w=0.0,q; q=w12.x*w0.y; k+=textureLod(t,vec2(p12.x,p0.y),0.0)*q; w+=q; q=w0.x*w12.y; k+=textureLod(t,vec2(p0.x,p12.y),0.0)*q; w+=q; q=w12.x*w12.y; k+=textureLod(t,vec2(p12.x,p12.y),0.0)*q; w+=q; q=w3.x*w12.y; k+=textureLod(t,vec2(p3.x,p12.y),0.0)*q; w+=q; q=w12.x*w3.y; k+=textureLod(t,vec2(p12.x,p3.y),0.0)*q; w+=q; return max(k/w,0.0); }
void main(){
  vec2 p=vUv*uRes; ivec2 m=ivec2(uRes)-1; ivec2 ci=ivec2(floor(p+uJit)); vec3 acc=vec3(0.0), m1=vec3(0.0), m2=vec3(0.0), mn=vec3(1e9), mx=vec3(-1e9); float ws=0.0, wm=0.0; float bd=-1.0; ivec2 bq=ci; float conf=0.0;
  float k=mix(2.2,1.35,clamp((uRes.x/uOutRes.x-0.5)*2.0,0.0,1.0));
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 q=clamp(ci+ivec2(x,y),ivec2(0),m); vec2 d=(vec2(ci+ivec2(x,y))+0.5-uJit)-p; float d2=dot(d,d); float w=exp(-d2*k*1.6); vec3 c=toY(tm(min(texelFetch(tColor,q,0).rgb,vec3(4000.0)))); acc+=c*w; ws+=w; conf=max(conf,w); float b=exp(-d2*0.7); m1+=c*b; m2+=c*c*b; wm+=b; mn=min(mn,c); mx=max(mx,c);
    float z=texelFetch(tDepth,q,0).r; float near=LUCY_REVERSED==1?z:1.0-z; if(near>bd){ bd=near; bq=q; } }
  vec3 cur=acc/ws; m1/=wm; vec3 sd=sqrt(max(m2/wm-m1*m1,0.0));
  /* motion of the closest surface */
  float z=texelFetch(tDepth,bq,0).r; vec2 buv=(vec2(bq)+0.5)/uRes; vec4 wp; if(l_isSky(z)) wp=vec4(l_rayDir(buv,uInvViewProj,uCam),0.0); else wp=vec4(l_worldFromDepth(buv,z,uInvViewProj),1.0);
  vec4 cp=uPrevViewProj*wp, cn=uViewProj*wp; vec2 vel=(cp.xy/cp.w-cn.xy/cn.w)*0.5+texelFetch(tNV,bq,0).zw; vec2 huv=vUv+vel; float spd=length(vel*uOutRes);
  bool ok=uReset<0.5&&huv.x>0.0&&huv.y>0.0&&huv.x<1.0&&huv.y<1.0; if(!ok){ o=vec4(max(itm(toR(cur)),0.0),1.0); return; }
  vec4 hs=cat(tHist,huv,uOutRes); vec3 h=toY(tm(hs.rgb)); float g=mix(1.35,0.95,clamp(spd*0.06,0.0,1.0)); vec3 lo=max(mn,m1-g*sd), hi=min(mx,m1+g*sd); lo=min(lo,cur); hi=max(hi,cur);
  vec3 ctr=(lo+hi)*0.5, ext=(hi-lo)*0.5+1e-4, dv=h-ctr, ma=abs(dv/ext); float mm=l_max3(ma); vec3 hc=mm>1.0?ctr+dv/mm:h; float clipped=clamp((mm-1.0)*0.6,0.0,1.0);
  float n=min(hs.a,uMaxN); n=mix(n,min(n,4.0),clipped*clamp(0.35+spd*0.2,0.0,1.0)); n=mix(n,min(n,9.0),clamp(spd*0.02,0.0,1.0)); float a=clamp(conf*1.15,0.15,1.0)/(n+1.0); a=max(a,1.0/(uMaxN+1.0)*clamp(conf*1.2,0.12,1.0));
  vec3 r=mix(hc,cur,a); o=vec4(max(itm(toR(r)),0.0),min(n+clamp(conf*1.2,0.2,1.0),uMaxN)); }`;
