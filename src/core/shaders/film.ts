/** Lens, exposure and film. */
export const BLOOM_DOWN = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst; layout(location=0) out vec4 o;
vec3 s(vec2 d){ return min(textureLod(tSrc,vUv+d*uTexel,0.0).rgb,vec3(2000.0)); }
vec3 k(vec3 a,vec3 b,vec3 c,vec3 d){ if(uFirst<0.5) return (a+b+c+d)*0.25; vec4 w=1.0/(1.0+vec4(l_luma(a),l_luma(b),l_luma(c),l_luma(d))); return (a*w.x+b*w.y+c*w.z+d*w.w)/dot(w,vec4(1.0)); }
void main(){ vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2)),j=s(vec2(-1,1)),l=s(vec2(1,1)),m=s(vec2(-1,-1)),n=s(vec2(1,-1));
  o=vec4(k(j,l,m,n)*0.5+(k(a,b,d,e)+k(b,c,e,f)+k(d,e,g,h)+k(e,f,h,i))*0.125,1.0); }`;

export const BLOOM_UP = /* glsl */ `
uniform sampler2D tSrc,tLow; uniform vec2 uTexel; uniform float uScatter; layout(location=0) out vec4 o;
void main(){ vec3 l=vec3(0.0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.0-abs(float(x)))*(2.0-abs(float(y)))/16.0; l+=textureLod(tLow,vUv+vec2(x,y)*uTexel,0.0).rgb*w; } o=vec4(mix(textureLod(tSrc,vUv,0.0).rgb,l,uScatter),1.0); }`;

export const STREAK = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uStep,uFirst; layout(location=0) out vec4 o;
void main(){ vec3 c=vec3(0.0); float w=0.0; for(int i=-3;i<=3;i++){ float k=exp(-float(i*i)*0.18); vec3 s=textureLod(tSrc,vUv+vec2(float(i)*uStep*uTexel.x,0.0),0.0).rgb; if(uFirst>0.5) s=max(s-1.4,0.0); c+=s*k; w+=k; } o=vec4(c/w,1.0); }`;

export const ADAPT = /* glsl */ `
uniform sampler2D tSrc,tPrev; uniform float uKey,uReset; uniform vec2 uRange; layout(location=0) out vec4 o;
void main(){ float s=0.0,w=0.0; for(int y=0;y<9;y++)for(int x=0;x<16;x++){ vec2 u=(vec2(x,y)+0.5)/vec2(16.0,9.0); vec2 d=u-0.5; float k=exp(-dot(d,d)*3.0); s+=log2(max(l_luma(textureLod(tSrc,u,0.0).rgb),1e-4))*k; w+=k; }
  float e=clamp(uKey/exp2(s/w),uRange.x,uRange.y); float p=texelFetch(tPrev,ivec2(0),0).r; float sp=e>p?1.1:2.6; o=vec4(uReset>0.5||p<=0.0?e:exp2(mix(log2(p),log2(e),1.0-exp(-uDt*sp))),0.0,0.0,1.0); }`;

export const MOTION_BLUR = /* glsl */ `
uniform sampler2D tColor,tDepth,tNV; uniform float uAmount; layout(location=0) out vec4 o;
vec2 velAt(vec2 uv, out float z){ ivec2 q=ivec2(uv*uRes); z=texelFetch(tDepth,q,0).r; vec4 wp=l_isSky(z)?vec4(l_rayDir(uv,uInvViewProj,uCam),0.0):vec4(l_worldFromDepth(uv,z,uInvViewProj),1.0); vec4 a=uPrevViewProj*wp,b=uViewProj*wp; return (b.xy/b.w-a.xy/a.w)*0.5-texelFetch(tNV,q,0).zw; }
void main(){ vec3 c=textureLod(tColor,vUv,0.0).rgb; float z0; vec2 v=velAt(vUv,z0)*uAmount; float l=length(v*uOutRes); if(l<0.75){ o=vec4(c,1.0); return; } v*=min(1.0,uOutRes.y*0.045/l);
  float j=l_blue(gl_FragCoord.xy,uFrame).z-0.5; vec3 s=c*1.0; float w=1.0; const int N=10; for(int i=0;i<N;i++){ float t=(float(i)+0.5+j)/float(N)-0.5; vec2 u=vUv+v*t; if(u.x<0.0||u.y<0.0||u.x>1.0||u.y>1.0) continue; float z; vec2 sv=velAt(u,z)*uAmount; float sl=length(sv*uOutRes); float k=clamp(sl/(l*0.6+1.0),0.0,1.0); s+=textureLod(tColor,u,0.0).rgb*k; w+=k; } o=vec4(s/w,1.0); }`;

export const DOF_GATHER = /* glsl */ `
uniform sampler2D tColor,tLin; uniform vec4 uDof; layout(location=0) out vec4 o; /* amount, focus, range */
float coc(float z){ float d=(z-uDof.y)/max(uDof.z,0.01); return clamp(d/(1.0+max(d,0.0)*0.25),-1.0,1.6); }
void main(){ float z=textureLod(tLin,vUv,0.0).r; float c0=coc(min(z,1e5)); float R=uDof.x*uOutRes.y*0.014; vec3 s=textureLod(tColor,vUv,0.0).rgb; float w=1.0; float rot=l_blue(gl_FragCoord.xy,uFrame).x*L_TAU; const int N=42;
  for(int i=1;i<=N;i++){ float r=sqrt(float(i)/float(N)); float a=float(i)*2.39996+rot; vec2 d=vec2(cos(a),sin(a))*r; vec2 u=vUv+d*R/uOutRes; float zs=textureLod(tLin,u,0.0).r; float cs=coc(min(zs,1e5)); float reach=zs<z?abs(cs):min(abs(cs),abs(c0)); float k=smoothstep(r-0.12,r+0.12,reach+0.02); vec3 c=textureLod(tColor,u,0.0).rgb; k*=1.0+min(l_luma(c),8.0)*0.35*smoothstep(0.6,1.0,r); s+=c*k; w+=k; } o=vec4(s/w,1.0); }`;

export const FINAL = /* glsl */ `
uniform sampler2D tColor,tBloom,tHal,tStreak,tAdapt; uniform float uExposure,uAuto,uLetter,uP3,uPeak; uniform vec4 uCS,uBloomP,uLens,uFadeC,uTrans; uniform vec3 uLift,uGamma,uGain,uBloomTint,uStreakTint,uTransCol; layout(location=0) out vec4 o;
/* Gran-Turismo style curve: true black at 0, long shoulder */
float curve(float x){ const float a=1.02,m=0.20,l=0.36,c=1.28; float P=uPeak; float l0=((P-m)*l)/a, S0=m+l0, S1=m+a*l0, C2=(a*P)/(P-S1), CP=-C2/P; float w0=1.0-smoothstep(0.0,m,x), w2=step(m+l0,x), w1=1.0-w0-w2; float T=m*pow(max(x,0.0)/m,c), S=P-(P-S1)*exp(CP*(x-S0)), L=m+a*(x-m); return T*w0+L*w1+S*w2; }
vec3 film(vec3 c){ float pk=max(l_max3(c),1e-6); vec3 per=vec3(curve(c.r),curve(c.g),curve(c.b)); float tp=curve(pk); vec3 ratio=c/pk; float hot=1.0-exp(-max(pk-1.0,0.0)*0.11/uPeak); ratio=mix(ratio,vec3(1.0),hot*hot*0.96); vec3 hue=ratio*tp; return mix(per,hue,0.55); }
vec3 rcas(vec2 uv, float amt){ vec2 t=1.0/uOutRes; vec3 e=textureLod(tColor,uv,0.0).rgb; if(amt<=0.0) return e; vec3 b=textureLod(tColor,uv+vec2(0,-t.y),0.0).rgb,d=textureLod(tColor,uv+vec2(-t.x,0),0.0).rgb,f=textureLod(tColor,uv+vec2(t.x,0),0.0).rgb,h=textureLod(tColor,uv+vec2(0,t.y),0.0).rgb;
  float k=1.0/(1.0+max(l_max3(e),max(max(l_max3(b),l_max3(d)),max(l_max3(f),l_max3(h))))); e*=k;b*=k;d*=k;f*=k;h*=k; vec3 mn=min(min(min(b,d),f),h),mx=max(max(max(b,d),f),h); vec3 hitMin=mn/(4.0*mx+1e-5),hitMax=(1.0-mx)/(4.0*mn-4.0); vec3 lb=max(-hitMin,hitMax); float lobe=max(-0.1875,min(l_max3(lb),0.0))*amt; return max((lobe*(b+d+f+h)+e)/(4.0*lobe+1.0),0.0)/k; }
vec3 srgb(vec3 c){ return mix(12.92*c,1.055*pow(max(c,1e-8),vec3(1.0/2.4))-0.055,step(0.0031308,c)); }
void main(){ vec2 uv=vUv, q=uv-0.5; float asp=uOutRes.x/uOutRes.y; float r2=dot(q*vec2(asp,1.0),q*vec2(asp,1.0));
  /* transition: x progress 0..1, y mode (1 closing, 0 opening), zw the point the rider flies to, from the middle of the screen */
  if(uTrans.x>0.0){ vec2 d=uv-0.5-uTrans.zw; float pull=uTrans.x*uTrans.x; uv=clamp(0.5+uTrans.zw+d*(1.0-pull*0.55*exp(-dot(d,d)*3.0)),0.0,1.0); }
  vec3 c=rcas(uv,uCS.z); float ca=uLens.z*r2; if(ca>0.002){ vec2 off=q*ca*0.0065; c.r=mix(c.r,textureLod(tColor,uv+off,0.0).r,0.9); c.b=mix(c.b,textureLod(tColor,uv-off,0.0).b,0.9); }
  vec3 bl=textureLod(tBloom,uv,0.0).rgb; c=mix(c,bl*uBloomTint,uBloomP.x);
  if(uBloomP.y>0.0){ vec3 h=textureLod(tHal,uv,0.0).rgb; float hl=l_luma(h); c+=vec3(1.0,0.28,0.08)*max(hl-0.6,0.0)*0.035*uBloomP.y/(1.0+0.12*hl); }
  if(uBloomP.z>0.0) c+=textureLod(tStreak,uv,0.0).rgb*uStreakTint*uBloomP.z;
  if(uCS.w>0.0){ vec3 g=vec3(0.0); vec2 f=vec2(1.0)-uv; vec2 dir=(vec2(0.5)-f); for(int i=0;i<5;i++){ float s=float(i)*0.38-0.35; vec2 gu=f+dir*s; float m=smoothstep(0.75,0.1,length(gu-0.5)); vec3 t=max(textureLod(tHal,gu,0.0).rgb-1.2,0.0); g+=t*m*l_spectrum(fract(float(i)*0.27+0.1)); } c+=g*0.02*uCS.w; }
  float ex=uExposure*mix(1.0,texelFetch(tAdapt,ivec2(0),0).r,uAuto); c*=ex;
  float vg=smoothstep(0.12,1.15,r2*1.15); c*=1.0-uLens.x*vg;
  /* grade */
  float L=l_luma(c); c=max(mix(vec3(L),c,uCS.y),0.0); c=c*uGain+uLift*(1.0-clamp(c,0.0,1.0))*step(1e-5,L); c=pow(max(c,0.0),1.0/max(uGamma,vec3(0.01))); c=0.18*pow(c/0.18,vec3(uCS.x));
  c=film(max(c,0.0));
  /* grain lives in the mids, never in black */
  float gl=l_luma(c); vec4 bn=l_blue(gl_FragCoord.xy,uFrame); float gr=(bn.x+bn.y-1.0); c+=gr*uLens.y*sqrt(clamp(gl,0.0,1.0))*(1.0-0.6*clamp(gl,0.0,1.0))*smoothstep(0.0,0.02,gl);
  /* the light between two worlds: it breaks out of the point the rider flies to, streams past in long fibres and is deep at the edge of the eye; on the way out it tears open in that same point */
  if(uTrans.x>0.0){ vec2 d=(vUv-0.5-uTrans.zw)*vec2(asp,1.0); float x=uTrans.x, fr=length(d), fa=atan(d.y,d.x)*0.1591549, run=log(fr+0.04)*0.16-uTime*0.21; float f1=textureLod(tNoise2,vec2(fa*3.0,run*0.62),2.5).g, f2=textureLod(tNoise2,vec2(fa*11.0+0.31,run*1.7+0.4),2.0).g, fib=clamp(f1*0.62+f2*0.48,0.0,1.0), e=fr*(1.25-0.85*fib);
    float a=uTrans.y>0.5?max(smoothstep(0.0,0.42,x*1.6-e),smoothstep(0.78,1.0,x)):(1.0-smoothstep(0.0,0.46,(1.0-x)*1.75-e))*smoothstep(0.0,0.22,x);
    /* gold in its heart, the colour of the world ahead round it, nearly night at the edge */ vec3 deep=uTransCol*(mix(1.75,0.26,smoothstep(0.0,0.92,fr))*(0.30+1.25*fib))+vec3(1.0,0.70,0.36)*l_max3(uTransCol)*(2.7*exp(-fr*fr*30.0)*(0.45+0.9*f1)+0.55*fib*fib*exp(-fr*4.2)); deep/=1.0+0.40*l_max3(deep); c=mix(c,deep,a); }
  c=mix(c,uFadeC.rgb,uFadeC.a);
  if(uLetter>0.0){ float bar=uLetter*0.5*max(0.0,1.0-asp/2.39); if(vUv.y<bar||vUv.y>1.0-bar) c=vec3(0.0); }
  if(uP3>0.5){ /* sRGB -> P3, then lean into the wider gamut for saturated colour */ vec3 p=vec3(dot(c,vec3(0.8225,0.1774,0.0)),dot(c,vec3(0.0332,0.9669,0.0)),dot(c,vec3(0.0171,0.0724,0.9108))); float mx=l_max3(c), mn=min(c.r,min(c.g,c.b)); float s=mx>0.0?(mx-mn)/mx:0.0; c=mix(p,c,s*s*0.55); }
  c=uPeak>1.01?sign(c)*srgb(abs(c)):srgb(clamp(c,0.0,1.0)); c+=(bn.z+bn.w-1.0)/255.0*step(0.0008,l_max3(c)); o=vec4(c,1.0); }`;
