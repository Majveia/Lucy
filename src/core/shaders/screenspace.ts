/**
 * Screen-space lighting. Everything here runs at half the internal resolution on a regular lattice:
 * texel (i,j) stands for the full-res pixel (2i,2j)+uHOff, and uHOff walks through the 2x2 block from
 * frame to frame. Positions are therefore exact, so a plane can never occlude or reflect itself.
 *
 *  HALF         source radiance (last frame's finished image, reprojected), depth + normals, motion
 *  AO_GI        visibility bitmask GTAO + one bounce of diffuse light. The 32 sectors are laid out along the
 *               cosine weighted visibility integral, so open ground is exactly 1 and AO + GI conserve energy
 *  AO_TEMPORAL  reprojected accumulation with per-pixel age, AO_BLUR plane-aware blur that shrinks with age
 *  HIZ          closest-depth pyramid (odd levels in one atlas, even levels in the other: no feedback loops)
 *  SSR_*        hierarchical tracing, narrowed GGX lobe + cone footprint, reflection-point reprojection
 *  COMPOSITE    joint bilateral upsampling, occlusion, bounce light, reflections *instead of* the environment
 */
export const SPACE = /* glsl */ `
uniform vec4 uVR;      /* uv -> view ray: xy scale, zw offset (jittered) */
uniform vec2 uHOff;    /* which pixel of the 2x2 block the half-res lattice shows this frame */
vec3 vp(vec2 uv, float z){ return vec3((uv*uVR.xy+uVR.zw)*z,-z); }
vec2 huv(ivec2 p){ return (vec2(p*2)+uHOff+0.5)/uRes; }
/* two 12 bit octahedral coordinates in one exactly representable float */
float packN(vec3 n){ vec2 e=floor(clamp(l_octEnc(n)*0.5+0.5,0.0,1.0)*4095.0+0.5); return e.x*4096.0+e.y; }
vec3 unpackN(float f){ float x=floor(f/4096.0); return l_octDec(vec2(x,f-x*4096.0)/4095.0*2.0-1.0); }
float roughOf(float a){ return a>0.5?clamp((a-0.502)/0.498,0.0,1.0):a/0.498; }
`;

export const HALF = SPACE + /* glsl */ `
uniform sampler2D tColor,tLin,tNV,tAlb,tHist; uniform float uHasHist;
layout(location=0) out vec4 c;  /* radiance to gather, a = roughness or -1 (nothing to reflect) */
layout(location=1) out vec4 g;  /* linear depth, shading normal, geometric normal (view space), motion length */
layout(location=2) out vec4 v;  /* uv motion to the previous frame, depth it had there */
void main(){ ivec2 m=ivec2(uRes)-1, p=min(ivec2(gl_FragCoord.xy)*2+ivec2(uHOff),m); vec2 uv=(vec2(p)+0.5)/uRes; float z=texelFetch(tLin,p,0).r; vec4 nv=texelFetch(tNV,p,0), alb=texelFetch(tAlb,p,0); bool sky=z>9e8; vec3 P=vp(uv,min(z,1e6));
  vec4 w=sky?vec4(mat3(uInvView)*P,0.0):uInvView*vec4(P,1.0); vec4 a=uPrevViewProj*w, b=uViewProj*w; vec2 mv=(a.xy/a.w-b.xy/b.w)*0.5+nv.zw; v=vec4(a.w>0.0?mv:vec2(9.0),min(a.w,6e4),0.0);
  /* last frame's image carries every bounce, fog and glow; the raw lit colour steps in where it cannot be used */
  vec2 h=uv+v.xy; vec3 s; if(uHasHist>0.5&&all(greaterThan(h,vec2(0.0)))&&all(lessThan(h,vec2(1.0)))){ vec2 q=0.5/uRes; s=0.25*(textureLod(tHist,h+q,0.0).rgb+textureLod(tHist,h-q,0.0).rgb+textureLod(tHist,h+vec2(q.x,-q.y),0.0).rgb+textureLod(tHist,h+vec2(-q.x,q.y),0.0).rgb); } else s=texelFetch(tColor,p,0).rgb;
  float l=l_luma(s); c=vec4(s*min(1.0,60.0/max(l,1e-3)),(alb.a+l_max3(alb.rgb)>0.0)?roughOf(alb.a):-1.0);
  vec3 n=mat3(uViewMat)*l_octDec(nv.xy), gn=n; if(!sky){ /* geometric normal from the flatter neighbour on each axis */ ivec2 e=ivec2(1,0); float zl=texelFetch(tLin,max(p-e.xy,ivec2(0)),0).r, zr=texelFetch(tLin,min(p+e.xy,m),0).r, zd=texelFetch(tLin,max(p-e.yx,ivec2(0)),0).r, zu=texelFetch(tLin,min(p+e.yx,m),0).r; vec2 t=1.0/uRes; bool L=abs(zl-z)<abs(zr-z), D=abs(zd-z)<abs(zu-z);
    vec3 dx=L?P-vp(uv-vec2(t.x,0.0),zl):vp(uv+vec2(t.x,0.0),zr)-P, dy=D?P-vp(uv-vec2(0.0,t.y),zd):vp(uv+vec2(0.0,t.y),zu)-P; vec3 k=cross(dx,dy); float kl=length(k); if(kl>1e-12&&p.x>0&&p.y>0&&p.x<m.x&&p.y<m.y) gn=k/kl; if(dot(gn,P)>0.0) gn=-gn; }
  g=vec4(z,packN(n),packN(gn),0.0); }`;

export const AO_GI = SPACE + /* glsl */ `
uniform sampler2D tHalfC,tHalfG; uniform vec4 uParams; /* radius m, thickness m, gi reach, contact length m */ uniform vec4 uProjS; uniform float uGI,uContact;
layout(location=0) out vec4 o; layout(location=1) out vec4 o1; /* contact shadow in g, share of directions with known bounce light in b */
uint bitsIn(uint v){ v=v-((v>>1u)&0x55555555u); v=(v&0x33333333u)+((v>>2u)&0x33333333u); return (((v+(v>>4u))&0x0F0F0F0Fu)*0x01010101u)>>24u; }
uint span(float a, float b){ int i=int(clamp(a,0.0,32.0)), n=int(clamp(b,0.0,32.0))-i; if(n<=0) return 0u; return (n>=32?0xFFFFFFFFu:((1u<<uint(n))-1u))<<uint(i); }
void main(){
  ivec2 ip=ivec2(gl_FragCoord.xy), hm=textureSize(tHalfG,0)-1; vec4 g=texelFetch(tHalfG,ip,0); float z=g.x; o=vec4(0.0,0.0,0.0,1.0); o1=vec4(0.0,1.0,0.0,1.0); if(z>5e4) return;
  vec3 P=vp(huv(ip),z), V=-normalize(P), Ng=unpackN(g.z); vec4 bn=l_blue(gl_FragCoord.xy,uFrame);
  if(uContact>0.0){ /* a short march towards the sun */ vec3 L=normalize(mat3(uViewMat)*uSunDir); float nl=dot(Ng,L); if(nl>0.0&&z<90.0){ float len=uParams.w*(0.6+0.05*z), hit=0.0; vec3 q0=P+Ng*(0.0012*z+0.001); for(int i=0;i<10;i++){ float t=(float(i)+bn.w)/10.0; t*=t; vec3 q=q0+L*len*t; if(q.z>-0.05) break; vec2 u=(q.xy/-q.z-uVR.zw)/uVR.xy; if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0) break; ivec2 k=ivec2(u*uRes*0.5); float d=-q.z-texelFetch(tHalfG,clamp(k,ivec2(0),hm),0).x; if(d>0.0015*z&&d<0.04+0.25*len){ hit=1.0-t*t; break; } } o1.g=1.0-hit*smoothstep(90.0,50.0,z); } }
  float rp=uParams.x*uProjS.x/z; float fade=smoothstep(0.9,3.5,rp); if(fade<=0.0) return;
  float reach=max(uGI*uParams.z,1.0), rpx=clamp(rp*reach,4.0,uProjS.y), R=rpx*z/uProjS.x/reach, thick=uParams.y*(1.0+z*0.02);
  vec3 N=Ng; if(dot(N,V)<0.001) N=normalize(N+V*(0.001-dot(N,V))); P+=N*z*2e-4; float vis=0.0, W=0.0, known=0.0, far=0.0; /* the shading normal would let a bumpy plane shade itself */ vec3 gi=vec3(0.0);
  for(int s=0;s<SLICES;s++){
    float ph=(float(s)+bn.x)*L_PI/float(SLICES); vec2 om=vec2(cos(ph),sin(ph)); vec3 dir=vec3(om,0.0), orth=dir-V*dot(dir,V), axis=normalize(cross(dir,V)), pn=N-axis*dot(N,axis); float pl=length(pn)+1e-6, n=(dot(orth,pn)<0.0?-1.0:1.0)*acos(clamp(dot(pn,V)/pl,-1.0,1.0)), sn=sin(n), cn=cos(n);
    /* T = visibility of the whole slice, A0 = its part below the view vector */ float T=max(cn+n*sn,1e-4), A0=0.25*(2.0*cn-(L_PI-2.0*n)*sn); uint oa=0u, og=0u; vec3 sl=(axis-N*dot(axis,N))/max(pl*pl,0.0025);
    for(int side=0;side<2;side++){ float sd=side==0?-1.0:1.0, lim=L_PI*0.5+sd*n; float jt=side==0?bn.y:fract(bn.y+0.5); vec3 on=normalize(orth)*sd;
      for(int j=0;j<STEPS;j++){
        float t=(float(j)+jt)/float(STEPS); vec2 of=om*sd*(1.0+t*t*rpx); ivec2 sp=ip+ivec2(floor(of+0.5)); if(any(lessThan(sp,ivec2(0)))||any(greaterThan(sp,hm))) break; if(sp==ip) continue;
        vec4 sg=texelFetch(tHalfG,sp,0); if(sg.x>5e4) continue; vec3 d=vp(huv(sp),sg.x)-P; d-=sl*dot(d,axis); /* back into the slice, along the surface: a plane stays a plane */ if(dot(d,orth)*sd<=0.0) continue; float dl=length(d)+1e-6; vec3 dh=d/dl, ng=unpackN(sg.z);
        vec4 c=uGI>0.0?textureLod(tHalfC,(vec2(sp)+0.5)/vec2(hm+1),0.0):vec4(0.0); bool lamp=c.a<-0.5;
        /* every sample stands for the stretch of surface up to its neighbours, so walls tile without gaps and thin lamps keep their power */
        vec3 fp=(on-V*clamp(dot(on,ng)/max(dot(V,ng),0.05),-8.0,8.0))*((0.5+t*rpx/float(STEPS))*sg.x/uProjS.x), lo=d-fp, hi=d+fp;
        vec4 a=min(acos(clamp(vec4(dot(dh,V),dot(normalize(d-V*thick),V),dot(lo,on)>0.0?dot(normalize(lo),V):1.0,dot(hi,on)>0.0?dot(normalize(hi),V):1.0),-1.0,1.0)),vec4(lim)); a=(A0+sd*0.25*(cn-cos(2.0*a-sd*n)+2.0*a*sd*sn))/T; vec2 ar=vec2(min(a.z,a.w),max(a.z,a.w)), ao=lamp?ar:vec2(min(a.x,a.y),max(a.x,a.y));
        float rnd=fract(bn.w+float(j)*0.618034+float(side)*0.37); /* reach ends in a dither, not in an edge */ if(rnd<smoothstep(1.25,0.5,dl/R)) oa|=span(ao.x*32.0+bn.z,ao.y*32.0+bn.z);
        if(uGI>0.0&&rnd<smoothstep(1.2,0.6,dl/(R*reach))){ uint fr=span(ar.x*32.0+bn.z,ar.y*32.0+bn.z)&~og; og|=fr; if(fr!=0u){ float k=float(bitsIn(fr))*pl*T*(lamp?1.0:clamp(dot(ng,-dh)*5.0+0.4,0.0,1.0)); gi+=c.rgb*k; known+=k; far+=k*float(bitsIn(fr&~oa))/float(bitsIn(fr)); } } /* beyond the occlusion radius bounce light replaces the ambient it hides, so nothing is counted twice */
      } }
    vis+=(1.0-float(bitsIn(oa))/32.0)*pl*T; W+=pl*T;
  }
  o=vec4(gi/(32.0*W)*fade,mix(1.0,clamp((vis-far/32.0)/W,0.0,1.0),fade)); o1.b=known/(32.0*W)*fade;
}`;

/** shared by AO and SSR: bilinear history fetch that only trusts texels showing the same surface */
const HISTORY = /* glsl */ `
uniform sampler2D tPrevG;
float reachOf(vec3 P, vec3 n){ vec2 s=2.0*uVR.xy/uRes; return min(-P.z*(abs(n.x)*s.x+abs(n.y)*s.y)/max(abs(dot(n,P/P.z)),1e-4)*1.6,-0.5*P.z); } /* how much depth a tilted surface covers between texels */
bool keep(vec2 h, float zp, float slope, out ivec2 b, out vec4 w){ b=ivec2(0); w=vec4(0.0); if(h.x<=0.0||h.y<=0.0||h.x>=1.0||h.y>=1.0) return false; ivec2 r=textureSize(tPrevG,0); vec2 p=h*vec2(r)-0.5; b=ivec2(floor(p)); vec2 f=p-vec2(b); vec4 bw=vec4((1.0-f.x)*(1.0-f.y),f.x*(1.0-f.y),(1.0-f.x)*f.y,f.x*f.y); float tol=0.03*zp+0.04+slope;
  for(int i=0;i<4;i++){ ivec2 q=clamp(b+ivec2(i&1,i>>1),ivec2(0),r-1); w[i]=bw[i]*step(abs(min(texelFetch(tPrevG,q,0).x,6e4)-zp),tol*(1.0+float(zp>5.9e4)*1e4)); } float s=w.x+w.y+w.z+w.w; if(s<0.02) return false; w/=s; return true; }
vec4 grab(sampler2D t, ivec2 b, vec4 w){ ivec2 m=textureSize(t,0)-1; vec4 s=vec4(0.0); for(int i=0;i<4;i++) s+=texelFetch(t,clamp(b+ivec2(i&1,i>>1),ivec2(0),m),0)*w[i]; return s; }
`;

export const AO_TEMPORAL = SPACE + HISTORY + /* glsl */ `
uniform sampler2D tCur,tCur1,tOld,tOld1,tHalfG,tHalfV; uniform float uReset,uMaxN,uExact; layout(location=0) out vec4 o; layout(location=1) out vec4 o1; /* age/255, contact shadow */
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tCur,0)-1; vec4 c=texelFetch(tCur,p,0); vec2 k=texelFetch(tCur1,p,0).gb; vec4 v=texelFetch(tHalfV,p,0), g=texelFetch(tHalfG,p,0);
  ivec2 b; vec4 w; float n=0.0; vec4 h=c; vec2 kh=k; if(uReset<0.5&&keep(vUv+v.xy,v.z,g.x<5e4?reachOf(vp(huv(p),g.x),unpackN(g.z)):0.0,b,w)){ h=grab(tOld,b,w); vec4 h1=grab(tOld1,b,w); n=floor(h1.r*255.0+0.5); kh=h1.gb; }
  if(uExact<0.5&&n>0.5){ vec4 a=vec4(0.0), q=vec4(0.0); float a1=0.0; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 s=clamp(p+ivec2(x,y)*2,ivec2(0),m); vec4 t=texelFetch(tCur,s,0); a+=t; q+=t*t; a1+=texelFetch(tCur1,s,0).g; } a/=9.0; a1/=9.0; vec4 sd=sqrt(max(q/9.0-a*a,0.0)); float mv=length(v.xy*uRes); vec4 e=sd*mix(2.0,1.1,clamp(mv*0.1,0.0,1.0))+0.012; h=clamp(h,a-e,a+e); kh.x=clamp(kh.x,a1-0.3,a1+0.3); }
  n=min(n,uMaxN-1.0); float al=1.0/(n+1.0); o=mix(h,c,al); o1=vec4((n+1.0)/255.0,mix(kh,k,al),1.0); }`;

export const AO_BLUR = SPACE + /* glsl */ `
uniform sampler2D tSrc,tSrc1,tHalfG; uniform float uExact; layout(location=0) out vec4 o; layout(location=1) out vec4 o1;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tSrc,0)-1; vec4 g=texelFetch(tHalfG,p,0); vec4 s=texelFetch(tSrc,p,0); vec4 s1=texelFetch(tSrc1,p,0); o1=s1; o=s; if(g.x>5e4) return; vec3 n=unpackN(g.z), P=vp(huv(p),g.x); float age=s1.r*255.0, r=uExact>0.5?6.0*smoothstep(48.0,4.0,age):mix(7.0,4.5,smoothstep(1.0,14.0,age)); if(r<0.7) return;
  vec2 k=s1.gb; float w=1.0, wa=1.0, ka=1.0/l_sq(r*0.45), rot=l_blue(gl_FragCoord.xy,uFrame).w*L_TAU, tol=1.0/(0.006*g.x+0.004); vec2 cs=vec2(cos(rot),sin(rot)); /* bounce light takes the wide kernel, occlusion the inner part of it */
  for(int i=0;i<8;i++){ float a=float(i)*2.39996323, q=sqrt((float(i)+0.7)/8.0)*r; vec2 d=vec2(cos(a),sin(a))*q; d=vec2(d.x*cs.x-d.y*cs.y,d.x*cs.y+d.y*cs.x); ivec2 t=clamp(p+ivec2(floor(d+0.5)),ivec2(0),m); vec4 gg=texelFetch(tHalfG,t,0); float kw=exp(-abs(dot(n,vp(huv(t),gg.x)-P))*tol)*l_sq(max(dot(unpackN(gg.z),n),0.0)), kn=kw*exp(-q*q*ka); vec4 c=texelFetch(tSrc,t,0); vec2 c1=texelFetch(tSrc1,t,0).gb; s+=vec4(c.rgb*kw,c.a*kn); k+=vec2(c1.x*kn,c1.y*kw); w+=kw; wa+=kn; }
  o=s/vec4(w,w,w,wa); o1=vec4(s1.r,k/vec2(wa,w),1.0); }`;

export const HIZ = /* glsl */ `
uniform sampler2D tSrc; uniform vec4 uFrom; uniform vec2 uTo; layout(location=0) out vec4 o; /* uFrom: atlas offset + size of the finer level, uTo: atlas offset of this one */
float s(ivec2 q){ return texelFetch(tSrc,min(q,ivec2(uFrom.zw)-1)+ivec2(uFrom.xy),0).r; }
void main(){ ivec2 p=(ivec2(gl_FragCoord.xy)-ivec2(uTo))*2; o=vec4(min(min(s(p),s(p+ivec2(1,0))),min(s(p+ivec2(0,1)),s(p+ivec2(1,1)))),0.0,0.0,1.0); }`;

export const SSR_TRACE = SPACE + /* glsl */ `
uniform sampler2D tHalfC,tHalfG,tHizA,tHizB; uniform vec4 uHiz[7]; uniform vec4 uProjS; uniform mat4 uProj; uniform float uCone;
layout(location=0) out vec4 o; layout(location=1) out vec4 o1; /* premultiplied radiance + confidence ; hit distance */
vec3 vndf(vec3 v, float a, vec2 u){ vec3 h=normalize(vec3(a*v.xy,v.z)); float ph=L_TAU*u.x, z=(1.0-u.y)*(1.0+h.z)-h.z, s=sqrt(clamp(1.0-z*z,0.0,1.0)); vec3 k=vec3(s*cos(ph),s*sin(ph),z)+h; return normalize(vec3(a*k.xy,max(k.z,1e-4))); }
float hz(ivec2 c, int l){ c=clamp(c,ivec2(0),ivec2(uHiz[l].zw)-1); if(l==0) return texelFetch(tHalfG,c,0).x; ivec2 a=c+ivec2(uHiz[l].xy); return (l&1)==1?texelFetch(tHizA,a,0).r:texelFetch(tHizB,a,0).r; }
vec2 toHalf(vec3 v){ vec2 uv=(v.xy/-v.z-uVR.zw)/uVR.xy; return (uv*uRes-uHOff-0.5)*0.5+0.5; } /* continuous half-res pixel coordinates */
void main(){ o=vec4(0.0); o1=vec4(0.0); ivec2 ip=ivec2(gl_FragCoord.xy); vec4 g=texelFetch(tHalfG,ip,0); float z=g.x, rough=texelFetch(tHalfC,ip,0).a; if(z>5e4||rough<0.0||rough>0.7) return;
  vec2 hr=uHiz[0].zw; vec3 P=vp(huv(ip),z), V=-normalize(P), N=unpackN(g.y), Ng=unpackN(g.z); float nv=dot(N,V); if(nv<0.01) N=normalize(N+V*(0.01-nv)); vec4 bn=l_blue(gl_FragCoord.xy,uFrame);
  float a=max(rough*rough,1e-3); vec3 t,b; l_basis(N,t,b); vec3 H=vndf(vec3(dot(V,t),dot(V,b),dot(V,N)),a,vec2(bn.x,bn.y*uCone)); vec3 R=reflect(-V,normalize(t*H.x+b*H.y+N*H.z)); float rn=dot(R,Ng); if(rn<0.02) R=normalize(R+Ng*(0.02-rn)); 
  vec3 Q=P+Ng*(z*0.0006+0.001); float zq=-Q.z; vec3 s0=vec3(toHalf(Q),1.0/zq), e; bool far=R.z<-1e-3; if(far) e=vec3(toHalf(R),0.0); else { float tm=min((zq-uCamNF.x*1.5)/max(R.z,1e-3),zq*3.0+30.0)*0.98; vec3 X=Q+R*tm; e=vec3(toHalf(X),1.0/-X.z); }
  vec3 d=e-s0; float px=max(abs(d.x),abs(d.y)); if(px<1.0) return; vec2 inv=1.0/(mix(vec2(-1.0),vec2(1.0),step(0.0,d.xy))*max(abs(d.xy),vec2(1e-5))); vec2 tb=(step(0.0,d.xy)*hr-s0.xy)*inv; float tEnd=min(1.0,min(tb.x,tb.y)), eps=0.02/px; vec2 up=step(0.0,d.xy);
  float u=1.2/px, hit=-1.0; int l=1; for(int i=0;i<ITER;i++){ if(u>=tEnd) break; float cs=float(1<<l); ivec2 cell=ivec2(floor((s0.xy+d.xy*u)/cs)); float zs=hz(cell,l); vec2 tx=((vec2(cell)+up)*cs-s0.xy)*inv; float ux=min(min(tx.x,tx.y)+eps,tEnd), i0=s0.z+d.z*u, i1=s0.z+d.z*ux, near=1.0/max(i0,1e-7), deep=1.0/max(min(i0,i1),1e-7);
    if(deep<zs){ u=ux; l=min(l+1,6); continue; } if(l>0){ if(near<zs&&d.z<-1e-9) u=max(u,(1.0/zs-s0.z)/d.z); l--; continue; }
    /* finest level: is this a real surface in front of the ray, and not the one it started from? */
    vec3 S=vp(huv(cell),zs); float th=0.12+0.035*zs+(deep-near)*0.6; if(near-zs<th&&dot(S-P,Ng)>0.0025*z+0.004&&zs<5e4){ hit=near<zs?clamp((1.0/zs-s0.z)/d.z,u,ux):u; break; } u=ux; }
  vec2 h; float ht, conf=1.0, zh; if(hit>=0.0){ h=s0.xy+d.xy*hit; zh=1.0/max(s0.z+d.z*hit,1e-7); vec3 X=vp((((h-0.5)*2.0+0.5+uHOff)/uRes),zh); ht=length(X-P); vec3 nh=unpackN(texelFetch(tHalfG,clamp(ivec2(h),ivec2(0),ivec2(hr)-1),0).z); conf=smoothstep(0.25,-0.05,dot(nh,R)); }
  else { /* nothing in the way: the sky itself, if it is on screen */ if(!far||tEnd<1.0) return; h=e.xy; if(hz(ivec2(h),0)<5e4) return; ht=5e4; zh=5e4; }
  vec2 uvh=h/hr, eg=smoothstep(vec2(0.0),vec2(0.07),uvh)*smoothstep(vec2(1.0),vec2(0.93),uvh); conf*=eg.x*eg.y*smoothstep(0.7,0.5,rough); if(conf<=0.0) return;
  float cw=ht*a*1.1*uProjS.x/zh; float mip=clamp(log2(max(cw,1.0)),0.0,6.0); vec3 c=textureLod(tHalfC,uvh,mip).rgb; o=vec4(c*conf,conf); o1=vec4(ht,0.0,0.0,1.0); }`;

export const SSR_RESOLVE = SPACE + HISTORY + /* glsl */ `
uniform sampler2D tCur,tCur1,tOld,tOld1,tHalfC,tHalfG,tHalfV; uniform float uReset,uMaxN,uExact; layout(location=0) out vec4 o; layout(location=1) out vec4 o1; /* hit distance, age */
void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tCur,0)-1; vec4 g=texelFetch(tHalfG,p,0); float rough=texelFetch(tHalfC,p,0).a; o=vec4(0.0); o1=vec4(0.0); if(g.x>5e4||rough<0.0||rough>0.7) return;
  vec2 uv=huv(p); vec3 P=vp(uv,g.x), n=unpackN(g.y); float tol=1.0/(0.008*g.x+0.004), pw=mix(64.0,6.0,min(rough*2.0,1.0)); vec4 s=vec4(0.0), q=vec4(0.0); float w=0.0, hd=0.0, hw=0.0; int st=rough>0.28&&uExact<0.5?2:1;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 k=clamp(p+ivec2(x,y)*st,ivec2(0),m); vec4 c=texelFetch(tCur,k,0), gg=texelFetch(tHalfG,k,0); float kw=exp(-abs(dot(n,vp(huv(k),gg.x)-P))*tol)*pow(max(dot(unpackN(gg.y),n),0.0),pw)*((x|y)==0?1.0:mix(0.25,0.85,min(rough*2.5,1.0)))+((x|y)==0?1e-3:0.0); s+=c*kw; q+=c*c*kw; w+=kw; float hk=texelFetch(tCur1,k,0).r; if(c.a>0.0){ hd+=min(hk,4e3)*kw*c.a; hw+=kw*c.a; } }
  s/=w; vec4 sd=sqrt(max(q/w-s*s,0.0)); hd=hw>0.0?hd/hw:0.0; vec4 v=texelFetch(tHalfV,p,0); vec2 h=uv+v.xy;
  /* a mirror image moves with the thing reflected, not with the mirror */ if(rough<0.3&&hd>0.0){ vec3 X=P+normalize(P)*hd; vec4 c=uPrevViewProj*(uInvView*vec4(X,1.0)); if(c.w>0.0){ vec4 e=uViewProj*(uInvView*vec4(X,1.0)); h=mix(uv+(c.xy/c.w-e.xy/e.w)*0.5,h,smoothstep(0.12,0.3,rough)); } }
  ivec2 b; vec4 bw; float a=0.0; vec4 hs=s; if(uReset<0.5&&keep(h,v.z,reachOf(P,unpackN(g.z)),b,bw)){ hs=grab(tOld,b,bw); a=grab(tOld1,b,bw).g; if(uExact<0.5){ vec4 e=sd*1.5+0.004+s*0.05; hs=clamp(hs,s-e,s+e); } } a=min(a,uMaxN-1.0); o=max(mix(hs,s,1.0/(a+1.0)),0.0); o1=vec4(hd,a+1.0,0.0,1.0); }`;

/** full-resolution lighting composite. `aerial` is spliced in front, volume compositing is part of it */
export const COMPOSITE = SPACE + /* glsl */ `
uniform sampler2D tColor,tNV,tAlb,tAO,tAO1,tHalfG,tLin,tSSR,tSSR1,tHist; uniform vec4 uAOGI,uSW; /* ao, gi, ssr, any half-res input ; contact, has history, _, _ */ layout(location=0) out vec4 o;
void main(){ ivec2 p=ivec2(gl_FragCoord.xy); vec4 c=texelFetch(tColor,p,0); float z=texelFetch(tLin,p,0).r; bool sky=z>9e8; vec3 rd=l_rayDir(vUv,uInvViewProj,uCam), col=c.rgb; float dist=1e9; vec3 wp=uCam+rd*1e6;
  if(!sky){ vec3 vpos=vp(vUv,z); wp=(uInvView*vec4(vpos,1.0)).xyz; dist=length(vpos); vec4 alb=texelFetch(tAlb,p,0);
    if(uAOGI.w>0.5&&alb.a+c.a+l_max3(alb.rgb)>0.0){ vec3 n=l_octDec(texelFetch(tNV,p,0).xy), nv=mat3(uViewMat)*n; vec3 A=alb.rgb*alb.rgb; bool met=alb.a>0.5; float rough=roughOf(alb.a);
      /* one set of bilateral weights serves every half-res input */ vec2 hp=(gl_FragCoord.xy-0.5-uHOff)*0.5; ivec2 b=ivec2(floor(hp)), m=textureSize(tHalfG,0)-1; vec2 f=hp-vec2(b); vec4 ag=vec4(0.0), sr=vec4(0.0); vec2 k1=vec2(0.0); float w=0.0, ht=0.0, best=-1.0, tol=1.0/(0.005*z+0.003);
      for(int i=0;i<4;i++){ ivec2 k=ivec2(i&1,i>>1), q=clamp(b+k,ivec2(0),m); vec4 g=texelFetch(tHalfG,q,0); float bw=(k.x==1?f.x:1.0-f.x)*(k.y==1?f.y:1.0-f.y)+0.02, dn=max(dot(unpackN(g.y),nv),0.0); float kw=bw*(exp(-abs(dot(nv,vp(huv(q),g.x)-vpos))*tol)*(0.05+dn*dn*dn*dn)+1e-4*float(g.x<5e4)+1e-7);
        ag+=texelFetch(tAO,q,0)*kw; k1+=texelFetch(tAO1,q,0).gb*kw; w+=kw; if(uAOGI.z>0.0&&rough<0.7){ vec4 s=texelFetch(tSSR,q,0); sr+=s*kw; if(kw*s.a>best){ best=kw*s.a; ht=texelFetch(tSSR1,q,0).r; } } }
      ag/=w; sr/=w; k1/=w; float ao=mix(1.0,ag.a,uAOGI.x), nve=max(dot(n,-rd),1e-3); vec3 f0=met?A:vec3(0.04), F=l_envBRDF(f0,rough,nve), amb=c.rgb*c.a, dir=c.rgb-amb;
      /* how much of the indirect light is a reflection: exact for an even surround */ float Fl=l_luma(F), sp=met?1.0:Fl/(Fl+(1.0-Fl)*l_luma(A)+1e-4); float so=clamp(pow(nve+ao,exp2(-16.0*rough-1.0))-1.0+ao,0.0,1.0);
      vec3 mb=max(vec3(ao),((ao*(2.0404*A-0.3324)+(-4.7951*A+0.6417))*ao+(2.7552*A+0.6903))*ao); mb=mix(vec3(ao),mb,1.0-clamp(k1.y*uAOGI.y/max(1.0-ag.a,0.02),0.0,1.0)); /* coloured multi-bounce where the real bounce light is not known */
      if(uSW.x>0.0&&k1.x<0.999){ vec3 e=uSunCol*max(dot(n,uSunDir),0.0)*A*(met?0.0:1.0/L_PI); float el=l_luma(e), dl=l_luma(dir); dir*=1.0-(1.0-k1.x)*uSW.x*smoothstep(0.2,0.6,dl/max(el,1e-5))*min(1.0,el/max(dl,1e-5)); }
      dir*=mix(1.0,ao,0.125*uAOGI.x); vec3 spec=amb*sp*so; col=dir+amb*(1.0-sp)*mb; if(!met) col+=A*ag.rgb*uAOGI.y; else spec+=A*ag.rgb*uAOGI.y*(uAOGI.z>0.0?smoothstep(0.45,0.8,rough):1.0);
      if(sr.a>0.001){ if(rough<0.24&&uSW.y>0.5){ /* sharp mirrors: borrow only the distance, look the image up per pixel */ vec3 r=reflect(rd,n); vec4 q=uPrevViewProj*vec4(wp+r*min(ht,2e4),1.0); vec2 h=q.xy/q.w*0.5+0.5; if(q.w>0.0&&all(greaterThan(h,vec2(0.0)))&&all(lessThan(h,vec2(1.0)))) sr.rgb=mix(textureLod(tHist,h,0.0).rgb*sr.a,sr.rgb,smoothstep(0.10,0.24,rough)); }
        float k=uAOGI.z; spec=spec*(1.0-sr.a*k)+sr.rgb*F*k; }
      col+=spec; } }
  col=aerial(col,wp,uCam,rd,dist,sky); o=vec4(max(col,0.0),1.0); }`;
