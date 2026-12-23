/**
 * Faces. One head as a distance field, in units of its own height: chin at y = 0, crown at 1, it looks along +z, x to its left.
 * The text between the marks is GLSL and, with tools/eye/sculpt.cpp around it, C++: `node tools/eye/sculpt.mjs` shows it without a GPU.
 * who: 0 the mother, 1 the old one, 2 the child. gOpen: how far the eyes are open.
 */
export const FACE_GLSL = /* glsl */ `
//<<<
float gWho, gOpen; /* set before use */
float fSq(float x){ return x*x; }
float fMin(float a, float b, float k){ float h=max(k-abs(a-b),0.0)/k; return min(a,b)-h*h*k*0.25; }
float fMax(float a, float b, float k){ return -fMin(-a,-b,k); }
float fBall(vec3 p, vec3 c, float r){ return length(p-c)-r; }
float fEll(vec3 p, vec3 c, vec3 r){ vec3 q=p-c; float k0=length(q/r), k1=length(q/(r*r)); return k0*(k0-1.0)/max(k1,0.0001); }
float fCap(vec3 p, vec3 a, vec3 b, float ra, float rb){ vec3 pa=p-a, ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*h)-mix(ra,rb,h); }
float fBump(float x, float w){ x=x/w; return exp(-x*x); }
/* one value per person */
float fP(float a, float b, float c){ return gWho<0.5?a:gWho<1.5?b:c; }
/* the lids: around the ball, as angles a (sideways) and b (up). x lower edge, y upper edge */
vec2 fLids(float a){ float k=clamp(1.0-fSq(a/0.76),0.0,1.0); float lo=-0.045-0.225*k; float up=lo+gOpen*(0.14+0.50*pow(k,0.50))*step(0.0001,k); return vec2(lo,up); }
vec3 fEye(){ return vec3(fP(0.139,0.137,0.144),fP(0.482,0.500,0.448),fP(0.264,0.262,0.262)); }
float fEyeR(){ return fP(0.104,0.095,0.112); }
/* d: distance to the skin. m: 0 skin, 1 cloth, 2 hair */
float fHead(vec3 p, bool cloth){
  float x=abs(p.x); vec3 q=vec3(x,p.y,p.z); float ch=step(1.5,gWho), old=step(0.5,gWho)*(1.0-ch);
  /* skull and the masses of the face */
  float d=fEll(p,vec3(0.0,fP(0.640,0.640,0.640),-0.055),vec3(fP(0.330,0.335,0.365),fP(0.372,0.372,0.375),fP(0.432,0.440,0.440)));
  d=fMin(d,fEll(p,vec3(0.0,0.400,0.085),vec3(fP(0.262,0.272,0.292),0.385,fP(0.292,0.290,0.292))),0.10);
  d=fMin(d,fEll(p,vec3(0.0,fP(0.170,0.165,0.190),0.095),vec3(fP(0.186,0.226,0.222),fP(0.146,0.155,0.150),fP(0.232,0.240,0.225))),0.10);
  d=fMin(d,fBall(p,vec3(0.0,fP(0.070,0.058,0.082),fP(0.272,0.280,0.262)),fP(0.064,0.084,0.066)),0.09);
  d=fMin(d,fEll(p,vec3(0.0,0.700,0.175),vec3(0.235,0.170,0.200)),0.12);
  d=fMin(d,fBall(q,vec3(fP(0.172,0.180,0.176),fP(0.392,0.400,0.352),fP(0.232,0.232,0.215)),fP(0.104,0.092,0.112)),0.11);
  d=fMin(d,fBall(q,vec3(fP(0.128,0.128,0.150),0.250,0.232),fP(0.098,0.080,0.118)),0.10);
  if(old>0.5) d=fMax(d,-fBall(q,vec3(0.205,0.262,0.330),0.075),0.10); /* hollow cheeks */
  /* muzzle */
  d=fMin(d,fEll(p,vec3(0.0,0.185,0.262),vec3(0.128,0.115,0.130)),0.09);
  /* brow, then the sockets sink */
  d=fMin(d,fCap(q,vec3(0.035,fP(0.602,0.585,0.590),fP(0.336,0.352,0.332)),vec3(0.205,fP(0.612,0.600,0.600),0.252),fP(0.028,0.050,0.026),fP(0.024,0.030,0.022)),0.085); d=fMin(d,fBall(p,vec3(0.0,0.592,0.330),0.052),0.06);
  vec3 E=fEye(); float R=fEyeR(); d=fMax(d,-fEll(q,vec3(E.x-0.004,E.y+0.012,0.405),vec3(0.088,fP(0.052,0.052,0.056),fP(0.056,0.070,0.054))),0.085);
  d=fMax(d,-fBall(q,vec3(0.062,E.y-0.004,0.415),0.040),0.05); /* inner corner */
  /* nose */
  float nl=fP(0.0,0.004,0.022), nz=fP(0.0,0.010,-0.030); d=fMin(d,fCap(p,vec3(0.0,0.560,0.352),vec3(0.0,0.345+nl,0.452+nz),0.026,fP(0.040,0.044,0.036)),0.055);
  float ns=fEll(p,vec3(0.0,0.326+nl,0.456+nz),vec3(fP(0.047,0.056,0.046),fP(0.040,0.046,0.038),0.050)); ns=fMin(ns,fEll(q,vec3(fP(0.063,0.074,0.058),0.306+nl,0.404+nz),vec3(fP(0.034,0.043,0.031),0.032,0.048)),0.034); ns=fMin(ns,fCap(p,vec3(0.0,0.300+nl,0.448+nz),vec3(0.0,0.278+nl,0.380+nz),0.013,0.018),0.026); d=fMin(d,ns,0.030);
  d=fMax(d,-fEll(q,vec3(0.034,0.277+nl,0.432+nz),vec3(0.019,0.017,0.030)),0.012);
  /* the eye in its lids */
  { vec3 e=q-E; float r=length(e); float a=atan(e.x,max(e.z,0.0001)), b=asin(clamp(e.y/max(r,0.0001),-1.0,1.0)); vec2 L=fLids(a-0.03); float front=smoothstep(0.0,0.05,e.z); float th=0.0125; float in_=smoothstep(-0.028,0.028,b-L.x)*smoothstep(-0.024,0.024,L.y-b)*smoothstep(0.0,0.12,gOpen)*smoothstep(0.76,0.62,abs(a-0.03)); float lid=R+th*(1.0-in_);
    /* the upper lid lies over the lower one, its fold follows above */ lid=lid+0.0055*fBump(b-L.y-0.030,0.045)*smoothstep(L.x-0.05,L.x+0.01,b)*smoothstep(0.76,0.45,abs(a-0.02)); lid=lid-0.010*fBump(b-(L.x+L.y)*0.5+0.004,0.022)*(1.0-smoothstep(0.02,0.25,gOpen))*smoothstep(0.76,0.60,abs(a-0.03)); float cr=L.y+mix(0.40,0.20,gOpen)-0.10*fSq(a/0.8); lid=lid-0.0070*fBump(b-cr,0.052)*smoothstep(0.80,0.42,abs(a)); lid=lid-0.004*fBump(b-L.x+0.24,0.075)*fP(0.5,1.6,0.5)*smoothstep(0.8,0.4,abs(a));
    float de=(r-lid)+(1.0-front)*0.05+0.060*fSq(smoothstep(0.56,1.10,abs(a-0.02))); d=fMin(d,de,0.034); }
  /* mouth: a drawn line, two bows, full lips */
  { float mw=fP(0.101,0.114,0.088), my=fP(0.184,0.180,0.200); float u=x/mw, k=max(1.0-u*u,0.0); float ym=my+fP(0.012,0.003,0.017)*u*u-0.0045*fBump(x,0.022); float L=fP(1.06,0.80,0.84); float yt=ym+0.0008+0.040*L*pow(k,0.62)+0.0065*fBump(x-0.023,0.016)*L-0.0040*fBump(x,0.012), yb=ym-0.0008-0.054*L*pow(k,0.60); float up=clamp((p.y-ym)/max(yt-ym,0.0005),0.0,1.0), lo=clamp((ym-p.y)/max(ym-yb,0.0005),0.0,1.0); float hu=pow(max(sin(3.14159*min(up*0.80+0.20,1.0)),0.0),0.80)*step(0.0,p.y-ym), hl=pow(max(sin(3.14159*min(lo*0.80+0.20,1.0)),0.0),0.85)*step(0.0,ym-p.y); float kk=pow(k,0.60); float h=(0.0285*L*hu+0.0350*L*hl)*kk; h-=0.013*fBump(p.y-ym,0.0060)*smoothstep(1.10,0.72,u); h-=0.012*fBump(length(vec2(x-mw*1.04,p.y-ym+0.002)),0.022); /* philtrum, and the shadow under the lower lip */ h-=0.0060*fBump(x,0.0115)*smoothstep(yt,yt+0.012,p.y)*smoothstep(0.285,0.262,p.y); h-=0.018*fBump(p.y-yb+0.018,0.020)*fBump(x,0.080); d-=h*smoothstep(0.18,0.30,p.z); }
  if(old>0.5){ /* a life */ float wr=0.0; wr+=0.0042*fBump(abs(fract((p.y+0.030*fSq(p.x/0.2))*21.0)-0.5),0.16)*smoothstep(0.640,0.690,p.y)*smoothstep(0.83,0.79,p.y)*smoothstep(0.24,0.12,x); wr+=0.0060*fBump(abs(x-0.085-(0.30-p.y)*0.32),0.010)*smoothstep(0.17,0.20,p.y)*smoothstep(0.315,0.285,p.y); vec2 cf=vec2(x-0.225,p.y-E.y); float an=atan(cf.y,cf.x); wr+=0.0035*fBump(abs(fract(an*1.9)-0.5),0.17)*smoothstep(0.012,0.03,length(cf))*smoothstep(0.075,0.045,length(cf))*smoothstep(1.2,0.7,abs(an)); wr+=0.004*fBump(abs(x-0.018),0.006)*smoothstep(0.565,0.590,p.y)*smoothstep(0.645,0.620,p.y); d+=wr*smoothstep(0.1,0.2,p.z); }
  /* ear */
  { vec3 e=q-vec3(fP(0.322,0.330,0.352),0.425,-0.045); e=vec3(e.x*0.94+e.z*0.34,e.y,e.z*0.94-e.x*0.34); float ea=fEll(e,vec3(0.0,0.0,0.0),vec3(0.036,0.118,0.070)); ea=fMax(ea,-fEll(e,vec3(0.030,0.006,0.006),vec3(0.026,0.082,0.043)),0.016); ea=fMin(ea,fCap(e,vec3(0.012,0.050,-0.012),vec3(0.014,-0.055,0.010),0.012,0.012),0.018); if(gWho>0.5) d=fMin(d,ea,0.022); }
  /* neck and shoulders */
  float nr=fP(0.172,0.200,0.158); d=fMin(d,fCap(p,vec3(0.0,0.200,-0.085),vec3(0.0,fP(-0.50,-0.46,-0.30),-0.165),nr,nr*1.10),0.085); d=fMin(d,fCap(q,vec3(0.225,0.240,-0.120),vec3(0.045,fP(-0.440,-0.400,-0.270),0.055),0.034,0.030),0.070);
  float sh=fP(-0.62,-0.58,-0.42), sw=fP(0.74,0.92,0.52); d=fMin(d,fCap(q,vec3(0.10,sh+0.17,-0.17),vec3(sw,sh-0.05,-0.16),0.135,fP(0.175,0.205,0.135)),0.20); d=fMin(d,fEll(p,vec3(0.0,sh-0.50,-0.10),vec3(sw*0.92,0.72,fP(0.40,0.45,0.32))),0.16); d=fMin(d,fCap(q,vec3(0.04,sh+0.135,0.02),vec3(sw*0.86,sh+0.09,-0.06),0.030,0.036),0.07);
  if(!cloth) return d; return d; }
/* what is worn: a wound cloth, short hair and a beard, a child's curls */
float fWear(vec3 p, vec4 n){
  float x=abs(p.x); vec3 q=vec3(x,p.y,p.z); float d=1.0;
  if(gWho<0.5){ /* a veil: it lies on the crown, frames the face and falls over the shoulders, one end thrown across */
    float ph=atan(p.x,p.z+0.10); float dn=max(0.640-p.y,0.0); float wx=0.404+0.090*smoothstep(0.42,-0.30,p.y)+0.62*pow(max(-0.20-p.y,0.0),0.80), wz=0.505+0.045*smoothstep(0.30,-0.30,p.y)+0.30*pow(max(-0.20-p.y,0.0),0.85); float cz=-0.092-0.020*dn; float up=max(p.y-0.640,0.0); vec3 e=vec3(p.x/wx,up/0.425,(p.z-cz)/wz); float sh=(length(e)-1.0)*min(wx,0.408)*0.80;
    /* folds gather at the crown and open on the way down */ float f=ph*9.0+1.5*sin(ph*2.0+0.6)+p.y*(1.3+0.8*sin(ph*3.0)); float fo=pow(0.5+0.5*sin(f),1.6)*0.60+pow(0.5+0.5*sin(f*2.17+1.0+p.y*3.0),2.0)*0.28; float amp=0.004+0.030*smoothstep(0.62,-0.25,p.y)+0.050*smoothstep(-0.25,-1.0,p.y); d=sh+amp*(fo-0.35)*smoothstep(0.02,0.30,abs(p.x)+0.25*smoothstep(0.7,0.3,p.y));
    /* thrown across the chest: slanting folds */ float ac=smoothstep(-0.16,-0.34,p.y)*smoothstep(0.02,0.22,p.z); float sl=p.y*1.0+p.x*0.62; d+=ac*0.026*(pow(0.5+0.5*sin(sl*31.0+1.2*sin(p.x*5.0)),1.5)-0.45);
    float oy=clamp((p.y+0.34)/1.115,0.0,1.0); float o=0.306*pow(sin(3.14159*pow(oy,0.80)),0.62)-0.012; float op=max(x-o-0.010*sin(p.y*9.0+2.0*step(0.0,p.x)),max(p.y-0.775+0.16*x*x/0.09,-0.300-p.y)); op=max(op,-(p.z+0.06)); d=fMax(d,-op,0.030); /* the hem has weight */ d-=0.012*fBump(op-0.006,0.016)*smoothstep(-0.30,-0.10,p.y); }
  else if(gWho<1.5){ /* close cropped, a short beard */ float cap=fEll(p,vec3(0.0,0.648,-0.060),vec3(0.350,0.392,0.458)); float hl=0.812-0.36*smoothstep(0.17,-0.05,p.z)*smoothstep(0.10,0.30,x)+0.035*fBump(x-0.17,0.07); cap=fMax(cap,hl-p.y,0.022); d=cap+0.010*(n.x-0.5); float bd=fEll(p,vec3(0.0,0.100,0.150),vec3(0.246,0.205,0.262)); bd=fMax(bd,p.y-(0.128+0.36*smoothstep(0.115,0.265,x)),0.028); bd=fMax(bd,-fEll(p,vec3(0.0,0.172,0.395),vec3(0.118,0.062,0.075)),0.022); d=min(d,bd+0.012*(n.y-0.5)); float mu=fCap(q,vec3(0.012,0.244,0.392),vec3(0.128,0.176,0.318),0.021,0.012); d=min(d,mu+0.008*(n.x-0.5));
    float ph=atan(p.x,p.z); float r0=0.330+0.90*pow(max(-0.215-p.y,0.0),0.80); float sr=length(vec3(p.x*0.80,0.0,(p.z+0.13)*1.15))-r0; float sl=max(sr*0.70+0.022*(sin(ph*13.0+p.y*5.0)*0.5+0.5)*smoothstep(-0.30,-0.70,p.y),p.y+0.330+0.10*smoothstep(0.0,0.3,p.z)); d=min(d,sl); }
  else { /* curls */ float c=fEll(p,vec3(0.0,0.690,-0.075),vec3(0.430,0.400,0.500)); float hl=0.790-0.42*smoothstep(0.16,-0.06,p.z)*smoothstep(0.12,0.32,x); c=fMax(c,hl-p.y,0.035); d=c+0.052*(n.z-0.40); float ph=atan(p.x,p.z); float r0=0.240+0.72*pow(max(-0.150-p.y,0.0),0.85); float sr=length(vec3(p.x*0.84,0.0,(p.z+0.13)*1.20))-r0; d=min(d,max(sr*0.70+0.012*(sin(ph*15.0+p.y*6.0)*0.5+0.5)*smoothstep(-0.18,-0.45,p.y),p.y+0.205+0.06*smoothstep(0.0,0.3,p.z))); }
  return d; }
//>>>

//<<HAND
/* An open hand, palm up, fingers along +z, in units of the head above. Slightly cupped: something is being offered */
float hFinger(vec3 p, vec3 b, float len, float r, float side, float curl){ vec3 a=b; float an=0.10, d=9.0; float cr=1.0; for(int i=0;i<3;i++){ float l=len*(i==0?0.44:i==1?0.31:0.25); an+=curl*(i==0?0.35:i==1?1.0:0.85); vec3 c=a+vec3(side*cos(an)*l,sin(an)*l,cos(an)*l); float ra=r*(i==0?1.0:i==1?0.93:0.84), rb=r*(i==0?0.90:i==1?0.82:0.70); d=fMin(d,fCap(p,a,c,ra,rb),0.014); if(i>0){ float q=length(p-a-vec3(0.0,r*0.9,0.0)); cr=min(cr,1.0); d+=0.0035*fBump(q,r*0.55); } a=c; } return d; }
float fHand(vec3 p){
  float d=fEll(p,vec3(0.0,-0.012,0.150),vec3(0.186,0.070,0.232)); d=fMin(d,fEll(p,vec3(-0.010,-0.010,0.285),vec3(0.176,0.058,0.110)),0.06);
  d=fMin(d,fEll(p,vec3(0.106,0.030,0.060),vec3(0.082,0.058,0.150)),0.055); d=fMin(d,fEll(p,vec3(-0.112,0.022,0.075),vec3(0.066,0.050,0.160)),0.055); d=fMax(d,-fBall(p,vec3(-0.005,0.345,0.165),0.305),0.050);
  d=fMin(d,hFinger(p,vec3(0.128,-0.004,0.335),0.345,0.0455,0.080,0.20),0.030); d=fMin(d,hFinger(p,vec3(0.040,-0.006,0.362),0.385,0.0470,0.018,0.24),0.030); d=fMin(d,hFinger(p,vec3(-0.048,-0.004,0.350),0.355,0.0450,-0.045,0.29),0.030); d=fMin(d,hFinger(p,vec3(-0.128,0.002,0.315),0.275,0.0385,-0.125,0.34),0.030);
  /* thumb */ vec3 a=vec3(0.128,0.018,0.030), b=vec3(0.250,0.062,0.150), c=vec3(0.302,0.104,0.265), e=vec3(0.318,0.142,0.350); d=fMin(d,fCap(p,a,b,0.066,0.052),0.050); d=fMin(d,fCap(p,b,c,0.052,0.046),0.020); d=fMin(d,fCap(p,c,e,0.046,0.034),0.016);
  /* wrist and forearm */ vec3 w=vec3(p.x,p.y*1.32,p.z); d=fMin(d,fCap(w,vec3(0.0,-0.030,-0.020),vec3(0.0,-0.090,-0.620),0.104,0.128)*0.86,0.080);
  /* lines of the palm */ float l1=abs(length(vec2(p.x-0.165,p.z+0.030))-0.150), l2=abs(length(vec2(p.x+0.140,p.z+0.110))-0.330), l3=abs(length(vec2(p.x+0.190,p.z-0.020))-0.265); float in_=smoothstep(0.02,0.05,p.y+0.055)*smoothstep(-0.02,0.03,p.z)*smoothstep(0.345,0.300,p.z); d+=0.0060*in_*(fBump(l1,0.0055)*step(p.x,0.150)+fBump(l2,0.0050)*step(-0.130,p.x)*step(p.x,0.140)+fBump(l3,0.0050)*step(-0.165,p.x)*step(p.x,0.080));
  return d; }
//HAND>>
`;
