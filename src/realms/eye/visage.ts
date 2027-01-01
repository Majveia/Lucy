import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { FACE_GLSL } from './face';

/**
 * The face of everybody. The sculpted heads of `face.ts` (mother, old one, child), once with closed and once with open eyes, seen from the front and laid down in one small sheet:
 * 0: normal xy, hollows, eye; 1: what is dark (brows, lashes, the line of the mouth), lips, iris, height. The people wear it over their coarse heads, so that a hundred faces cost one picture.
 */
const TW = 160, TH = 200, N = 6;
const SHEET = /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
${FACE_GLSL}
float mapF(vec3 p){ return fHead(p,false); }
void main(){ float tx=vUv.x*${N.toFixed(1)}, id=floor(tx); gWho=mod(id,3.0); gOpen=id<2.5?0.0:1.0; vec2 xy=vec2((fract(tx)-0.5)*0.84,-0.06+1.06*vUv.y); float t=0.0, d=1.0; for(int i=0;i<70;i++){ d=mapF(vec3(xy,0.72-t)); if(d<0.0008||t>1.0) break; t+=d*0.72; }
  vec3 p=vec3(xy,0.72-t), n=vec3(0.0); for(int i=0;i<4;i++){ vec3 e=vec3(i==0||i==3?1.0:-1.0,i==1||i==3?1.0:-1.0,i==2||i==3?1.0:-1.0); n+=e*mapF(p+e*0.0030); } n=normalize(n+1e-9); float ao=1.0; for(int i=1;i<6;i++){ float h=0.010*float(i*i); ao-=max(h-mapF(p+n*h),0.0)/(0.02+h)*0.30; } if(t>1.0){ n=vec3(0.0,0.0,1.0); ao=1.0; }
  float x=abs(p.x), front=smoothstep(0.10,0.20,p.z), mw=fP(0.101,0.114,0.088), my=fP(0.184,0.180,0.200), u=x/mw, k=max(1.0-u*u,0.0), ym=my+fP(0.021,0.020,0.024)*u*u, LL=fP(1.06,0.80,0.84), yt=ym+0.040*LL*pow(k+1e-4,0.62), yb=ym-0.054*LL*pow(k+1e-4,0.60);
  float lip=smoothstep(yb-0.008,yb+0.004,p.y)*smoothstep(yt+0.008,yt-0.004,p.y)*step(u,1.0)*front, dark=0.85*exp(-fSq((p.y-ym)/0.0085))*smoothstep(1.10,0.80,u)*front;
  vec3 E=fEye(); float bx=clamp((x-0.045)/0.185,0.0,1.0), by=E.y+fP(0.118,0.106,0.128)+0.030*sin(bx*2.5)-0.024*bx*bx, bw=fP(0.0150,0.0195,0.0125)*(1.0-0.55*bx)*smoothstep(-0.02,0.10,bx); dark=max(dark,smoothstep(bw*1.5,bw*0.4,abs(p.y-by))*step(0.035,x)*smoothstep(0.255,0.215,x)*front*0.90);
  vec3 e=vec3(x-E.x,p.y-E.y,p.z-E.z); float rr=length(e), aa=atan(e.x,max(e.z,1e-4)), bb=asin(clamp(e.y/max(rr,1e-4),-1.0,1.0)); vec2 L=fLids(aa-0.03); float at=step(rr,0.16)*step(0.0,e.z)*step(abs(aa-0.03),0.78), in_=smoothstep(-0.02,0.03,bb-L.x)*smoothstep(-0.02,0.04,L.y-bb)*gOpen*at; vec2 g=vec2(aa-0.03,bb+0.02); float iris=smoothstep(0.50,0.42,length(g))*in_;
  /* the lashes: a dark line above the open eye, the line of sleep on the closed one */ dark=max(dark,0.95*exp(-fSq((bb-L.y+0.01)/mix(0.050,0.070,gOpen)))*at); o0=vec4(n.xy*0.5+0.5,clamp(ao,0.0,1.0),in_); o1=vec4(clamp(dark,0.0,1.0),lip,iris,clamp(p.z/0.6,0.0,1.0)); }
`;
let sheet: THREE.Texture[] | null = null;
export async function visage(ctx: Ctx): Promise<THREE.Texture[]> {
  if (sheet) return sheet; const pass = new Pass(SHEET, {}, { name: 'eyeVisage' }); await pass.compile(ctx.renderer).catch(() => {}); const rt = makeRT(TW * N, TH, { count: 2, mips: true, type: THREE.UnsignedByteType, name: 'eyeVisage' } as any); for (const t of rt.textures) { t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
  const old = ctx.renderer.getRenderTarget(); pass.render(ctx.renderer, rt); ctx.renderer.setRenderTarget(old); pass.dispose(); return (sheet = rt.textures);
}
/** for the fragment of whoever has a head. vH: place on the head (chin 0, crown 1, looks along +z), w how much of a head it is; vHx, vHy: its left and its up in the world */
export const VISAGE_GLSL = /* glsl */ `
uniform sampler2D tF0,tF1; uniform vec3 uFace; /* size of the head, whose face, what hides the brow */
/* x dark lines, y lips, z white of the eye, w iris. n and ao are carved */
vec4 pFace(inout vec3 n, inout float ao, vec4 h, vec3 X, vec3 Y, float skin, float px, float open){ if(h.w<0.45||skin<0.25) return vec4(0.0); float fr=smoothstep(0.03,0.15,h.z)*smoothstep(0.37,0.30,abs(h.x))*smoothstep(-0.01,0.05,h.y)*smoothstep(0.97,0.90,h.y)*skin*smoothstep(0.45,0.75,h.w); if(fr<=0.002) return vec4(0.0);
  vec2 uv=vec2((clamp(h.x/0.84+0.5,0.05,0.95)+uFace.y+(open>0.5?3.0:0.0))/${N.toFixed(1)},(h.y+0.06)/1.06); float lod=clamp(log2(px*${(TH / 1.06).toFixed(1)}),0.0,4.0); vec4 a=textureLod(tF0,uv,lod), b=textureLod(tF1,uv,lod); vec2 m=a.xy*2.0-1.0; m*=1.12; vec3 Z=cross(X,Y), t=normalize(X*m.x+Y*m.y+Z*sqrt(max(1.0-dot(m,m),0.03))); n=normalize(mix(n,t,fr)); ao*=mix(1.0,a.z*a.z,fr); return vec4(b.x,b.y,a.w,b.z)*fr; }
`;
