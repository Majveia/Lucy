/**
 * Screen-space lighting.
 *  AO_GI      visibility-bitmask GTAO + single bounce diffuse GI (Therrien et al. 2023): 32 sectors per slice, thickness aware
 *  AO_TEMPORAL reprojected accumulation with neighbourhood clamp
 *  AO_BLUR    joint bilateral a-trous
 *  SSR_*      stochastic GGX screen-space reflections with ray reuse
 * tHalfG = (linear depth, octN.xy), tHalfC = lit radiance.
 */
const BITS = /* glsl */ `
uint l_bits(uint v){ v=v-((v>>1u)&0x55555555u); v=(v&0x33333333u)+((v>>2u)&0x33333333u); return (((v+(v>>4u))&0x0F0F0F0Fu)*0x01010101u)>>24u; }
uint l_sector(float a, float b){ uint s=uint(clamp(a,0.0,1.0)*31.999); uint n=uint(clamp(ceil((b-a)*32.0),0.0,32.0)); uint m=n>0u?(0xFFFFFFFFu>>(32u-n)):0u; return m<<s; }
`;

export const AO_GI = BITS + /* glsl */ `
uniform sampler2D tHalfC,tHalfG; uniform vec4 uParams; uniform float uGI; /* radius m, thickness m */
layout(location=0) out vec4 o;
void main(){
  vec2 hr=vec2(textureSize(tHalfG,0)); ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=texelFetch(tHalfG,ip,0); float z=g.x;
  if(z>5e4){ o=vec4(0.0,0.0,0.0,1.0); return; }
  vec3 P=l_viewFromLin(vUv,z,uProjInv), V=normalize(-P), N=normalize(mat3(uViewMat)*l_octDec(g.yz));
  P+=N*z*0.0008;
  float projS=0.5*hr.y/uCamNF.z; float rpx=clamp(uParams.x*projS/z, 3.0, hr.y*0.28); float thick=uParams.y*(1.0+z*0.02);
  vec4 bn=l_blue(gl_FragCoord.xy,uFrame); float vis=0.0; vec3 gi=vec3(0.0);
  for(int s=0;s<SLICES;s++){
    float phi=(float(s)+bn.x)*L_PI/float(SLICES); vec2 om=vec2(cos(phi),sin(phi));
    vec3 dirV=vec3(om,0.0); vec3 orth=dirV-V*dot(dirV,V); vec3 axis=normalize(cross(dirV,V)); vec3 pn=N-axis*dot(N,axis); float pl=length(pn)+1e-5;
    /* signed so that a flat, tilted plane never occludes itself */ float n=-sign(dot(orth,pn))*acos(clamp(dot(pn,V)/pl,-1.0,1.0)); uint occ=0u;
    for(int side=0;side<2;side++){ float sd=side==0?-1.0:1.0;
      for(int j=0;j<STEPS;j++){
        float t=(float(j)+bn.y)/float(STEPS); t=t*t; vec2 off=om*sd*(1.0+t*rpx); vec2 suv=vUv+off/hr; if(suv.x<0.0||suv.y<0.0||suv.x>1.0||suv.y>1.0) break;
        vec4 sg=textureLod(tHalfG,suv,0.0); if(sg.x>5e4) continue; vec3 S=l_viewFromLin(suv,sg.x,uProjInv); vec3 d=S-P; float dl=length(d)+1e-5; vec3 dh=d/dl; vec3 db=normalize(d-V*thick);
        vec2 fb=acos(clamp(vec2(dot(dh,V),dot(db,V)),-1.0,1.0)); fb=clamp((sd*-fb-n+L_PI*0.5)/L_PI,0.0,1.0); if(sd>0.0) fb=fb.yx;
        uint b=l_sector(fb.x,fb.y); uint fresh=b&~occ; occ|=b;
        if(uGI>0.5&&fresh!=0u){ vec3 sn=normalize(mat3(uViewMat)*l_octDec(sg.yz)); float cw=max(dot(N,dh),0.0)*max(dot(sn,-dh)*0.8+0.2,0.0); vec3 c=textureLod(tHalfC,suv,0.0).rgb; c/=1.0+l_luma(c)*0.08; gi+=c*(float(l_bits(fresh))/32.0)*cw*smoothstep(uParams.x*6.0,uParams.x*0.5,dl); }
      } }
    vis+=1.0-float(l_bits(occ))/32.0;
  }
  vis/=float(SLICES); gi*=2.0/float(SLICES); float far=smoothstep(180.0,900.0,z); o=vec4(gi*(1.0-far),mix(clamp(vis*1.06,0.0,1.0),1.0,far));
}`;

export const AO_TEMPORAL = /* glsl */ `
uniform sampler2D tCur,tHist,tHalfG; uniform float uReset; layout(location=0) out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tCur,0)-1; vec4 c=texelFetch(tCur,p,0); float z=texelFetch(tHalfG,p,0).x;
  vec4 a=vec4(0.0), q=vec4(0.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec4 k=texelFetch(tCur,clamp(p+ivec2(x,y)*2,ivec2(0),m),0); a+=k; q+=k*k; } a/=9.0; vec4 sd=sqrt(max(q/9.0-a*a,0.0));
  vec3 wp=(uInvView*vec4(l_viewFromLin(vUv,min(z,1e6),uProjInv),1.0)).xyz; vec4 cp=uPrevViewProj*vec4(wp,1.0); vec2 h=cp.xy/cp.w*0.5+0.5; bool ok=uReset<0.5&&cp.w>0.0&&all(greaterThan(h,vec2(0.0)))&&all(lessThan(h,vec2(1.0)));
  vec4 hs=clamp(textureLod(tHist,h,0.0),a-sd*1.8-0.01,a+sd*1.8+0.01); o=ok?mix(c,hs,0.93):a; }`;

export const AO_BLUR = /* glsl */ `
uniform sampler2D tSrc,tHalfG; uniform float uStep; layout(location=0) out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tSrc,0)-1; vec4 g=texelFetch(tHalfG,p,0); vec3 n=l_octDec(g.yz); vec4 s=vec4(0.0); float w=0.0;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ ivec2 q=clamp(p+ivec2(x,y)*int(uStep),ivec2(0),m); vec4 k=texelFetch(tHalfG,q,0); float kw=exp(-float(x*x+y*y)*0.22)*exp(-abs(k.x-g.x)/(0.03*g.x+0.02))*pow(max(dot(l_octDec(k.yz),n),0.0),8.0)+1e-5; s+=texelFetch(tSrc,q,0)*kw; w+=kw; } o=s/w; }`;

export const SSR_TRACE = /* glsl */ `
uniform sampler2D tHalfC,tHalfG,tAlb,tLin,tNV; layout(location=0) out vec4 o;
vec3 ggxVNDF(vec3 Ve, float a, vec2 u){ vec3 Vh=normalize(vec3(a*Ve.x,a*Ve.y,Ve.z)); float ph=L_TAU*u.x; float z=(1.0-u.y)*(1.0+Vh.z)-Vh.z; float st=sqrt(clamp(1.0-z*z,0.0,1.0)); vec3 h=vec3(st*cos(ph),st*sin(ph),z)+Vh; return normalize(vec3(a*h.x,a*h.y,max(h.z,0.0))); }
void main(){ ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=texelFetch(tHalfG,ip,0); float z=g.x; o=vec4(0.0); if(z>5e4) return; vec4 alb=texelFetch(tAlb,min(ip*2,ivec2(uRes)-1),0); float rough=alb.a>0.5?(alb.a-0.502)/0.498:alb.a/0.498; if(rough>0.55||alb.a==0.0&&l_max3(alb.rgb)==0.0) return;
  vec3 P=l_viewFromLin(vUv,z,uProjInv), V=normalize(-P), N=normalize(mat3(uViewMat)*l_octDec(g.yz)); vec4 bn=l_blue(gl_FragCoord.xy,uFrame); vec3 t,b; l_basis(N,t,b); vec3 Vt=vec3(dot(V,t),dot(V,b),dot(V,N)); vec3 H=ggxVNDF(Vt,max(rough*rough,0.001),vec2(bn.x,bn.y*0.8)); vec3 R=reflect(-V,normalize(t*H.x+b*H.y+N*H.z)); if(dot(R,N)<=0.0) return;
  P+=N*z*0.002; float maxT=min(z*2.5+20.0, 400.0); if(R.z>0.0) maxT=min(maxT,(-P.z-uCamNF.x)/max(R.z,1e-4)*0.95);
  mat4 pj=uViewProjJ*uInvView; vec4 c0=pj*vec4(P,1.0), c1=pj*vec4(P+R*maxT,1.0); vec3 a=vec3(c0.xy/c0.w*0.5+0.5,1.0/c0.w), e=vec3(c1.xy/c1.w*0.5+0.5,1.0/c1.w); vec3 dl=e-a; const int S=28; float st=0.0; float hit=-1.0; float pt=0.0;
  for(int i=0;i<S;i++){ float u=(float(i)+bn.z)/float(S); u=u*u; vec3 q=a+dl*u; if(q.x<0.0||q.y<0.0||q.x>1.0||q.y>1.0) break; float rz=1.0/q.z; float sz=textureLod(tHalfG,q.xy,0.0).x; float df=rz-sz; if(df>0.0&&df<max(0.35,rz*0.06)+abs(rz-1.0/(a.z+dl.z*pt))*1.2){ hit=u; break; } pt=u; }
  if(hit<0.0) return; float lo=pt, hi=hit; for(int i=0;i<5;i++){ float m=(lo+hi)*0.5; vec3 q=a+dl*m; if(1.0/q.z>textureLod(tHalfG,q.xy,0.0).x) hi=m; else lo=m; } vec2 h=(a+dl*hi).xy; vec3 c=textureLod(tHalfC,h,0.0).rgb; c/=1.0+l_luma(c)*0.05;
  vec2 eg=smoothstep(vec2(0.0),vec2(0.12),h)*smoothstep(vec2(1.0),vec2(0.88),h); o=vec4(c,eg.x*eg.y*smoothstep(0.55,0.35,rough)); }`;

export const SSR_RESOLVE = /* glsl */ `
uniform sampler2D tCur,tHist,tHalfG,tAlb; uniform float uReset; layout(location=0) out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tCur,0)-1; vec4 g=texelFetch(tHalfG,p,0); vec4 s=vec4(0.0),q=vec4(0.0); float w=0.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 k=clamp(p+ivec2(x,y),ivec2(0),m); vec4 c=texelFetch(tCur,k,0); c.rgb*=c.a; float kw=exp(-abs(texelFetch(tHalfG,k,0).x-g.x)/(0.05*g.x+0.02)); s+=c*kw; q+=c*c*kw; w+=kw; } s/=w; vec4 sd=sqrt(max(q/w-s*s,0.0));
  vec3 wp=(uInvView*vec4(l_viewFromLin(vUv,min(g.x,1e6),uProjInv),1.0)).xyz; vec4 cp=uPrevViewProj*vec4(wp,1.0); vec2 h=cp.xy/cp.w*0.5+0.5; bool ok=uReset<0.5&&cp.w>0.0&&all(greaterThan(h,vec2(0.0)))&&all(lessThan(h,vec2(1.0))); vec4 hs=textureLod(tHist,h,0.0); hs.rgb*=hs.a; hs=clamp(hs,s-sd*2.0-0.01,s+sd*2.0+0.01); s=ok?mix(s,hs,0.9):s; o=vec4(s.rgb/max(s.a,1e-4),s.a); }`;
