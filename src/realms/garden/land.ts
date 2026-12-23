import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { COMMON } from '../../core/glsl';
import { Pass, makeRT } from '../../core/pass';
import { gbufferMaterial, sunShadowUniforms } from '../../core/scene-kit';
import { MOUND_GLSL, HEART, POOL_Y, TREE_Y, mound } from './treeform';
import { FAR, GARDEN, KEY_Y, LIT, NEAR, Shared } from './shared';
import { DRIFT } from './field';

/** The brook: from the old stump's spring down to the lowlands. x, z, water level, half width */
const COURSE: [number, number, number, number][] = [
  [42, 128, 27.4, 1.2], [58, 158, 21.5, 1.6], [22, 200, 17.2, 2.0], [-46, 236, 14.2, 2.4], [-70, 292, 12.2, 2.8], [-8, 338, 10.6, 3.2], [58, 384, 9.2, 3.4], [44, 440, 8.0, 3.8], [-36, 474, 7.0, 4.2], [-104, 520, 6.1, 5.0],
  [-92, 580, 5.2, 6.4], [-20, 618, 4.5, 5.2], [18, 668, 3.9, 5.0], [-48, 716, 3.3, 5.4], [-150, 744, 2.7, 6.0], [-236, 806, 2.1, 6.4], [-270, 900, 1.4, 6.8], [-362, 980, 0.7, 7.4], [-430, 1110, 0.0, 8.0], [-560, 1230, -0.8, 8.6], [-640, 1420, -1.8, 9.0], [-860, 1620, -3.0, 10.0], [-1300, 1900, -5.0, 11.0]];
/** the same course as water would draw it: no corners */
export const BROOK: [number, number, number, number][] = COURSE.flatMap((b, i) => { if (i === COURSE.length - 1) return [b]; const p = COURSE[Math.max(0, i - 1)], c = COURSE[i + 1], q = COURSE[Math.min(COURSE.length - 1, i + 2)]; return [0, 1 / 3, 2 / 3].map(t => { const m = (k: 0 | 1) => 0.5 * (2 * b[k] + (c[k] - p[k]) * t + (2 * p[k] - 5 * b[k] + 4 * c[k] - q[k]) * t * t + (3 * b[k] - p[k] - 3 * c[k] + q[k]) * t * t * t), l = (k: 2 | 3) => b[k] + (c[k] - b[k]) * t; return [m(0), m(1), l(2), l(3)] as [number, number, number, number]; }); });
export const SPAWN = { x: 6, z: 852 };

const HEIGHT = COMMON + MOUND_GLSL + /* glsl */ `
uniform vec4 uBr[${BROOK.length}];
vec2 gg(vec2 i){ vec2 h=l_hash22(i)*2.0-1.0; return h/(length(h)+1e-3)*1.1; }
float gn(vec2 p){ vec2 i=floor(p), f=p-i; vec2 u=f*f*f*(f*(f*6.0-15.0)+10.0); return mix(mix(dot(gg(i),f),dot(gg(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(gg(i+vec2(0,1)),f-vec2(0,1)),dot(gg(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y); }
/* a tableland: concave talus, a wall, a terrace, a second wall, a top that is never quite level; gullies bite into every rim */
float amba(vec2 p, vec2 c, float r, float h, float seed){ vec2 q0=p-c; float d0=length(q0); if(d0>r*2.1) return 0.0; float a=atan(q0.y,q0.x); vec4 f=fract(seed*vec4(1.731,2.917,4.133,5.771));
  float w=0.17*sin(a*2.0+seed*1.7)+0.10*sin(a*5.0+seed*2.3)+0.36*gn(p*0.0019+seed)+0.17*gn(p*0.0061+seed*3.1); float gul=abs(gn(p*0.0135+seed*5.0)); w+=0.17*max(0.30-gul,0.0); float q=1.0-d0/r-w;
  float h1=mix(0.15,0.36,f.x), h2=h1+mix(0.12,0.36,f.y), q2=mix(0.26,0.52,f.z); float s=h1*pow(smoothstep(-0.62,0.09,q),1.5)+(h2-h1)*smoothstep(0.085,0.135,q)+0.05*smoothstep(0.13,q2,q)+(0.90-h2)*smoothstep(q2,q2+0.055,q)+0.05*smoothstep(q2,1.0,q);
  return (s+0.10*gn(p*0.0011+seed*7.0)*smoothstep(0.0,0.5,q))*h; }
float height(vec2 p, bool fine){
  float r=length(p); vec2 w=vec2(gn(p*0.0021+3.1),gn(p*0.0021+17.7));
  float roll=20.0*gn(p*0.00155+5.3)+9.0*gn(p*0.0039+2.2)+8.5;
  /* surf: warped, lopsided crests lying across the way to the tree */
  float ph=(dot(p,vec2(0.27,0.963))+w.x*120.0)*0.0455+w.y*1.7; float env=clamp(0.62+0.75*gn(p*0.0046+9.0),0.12,1.25); float surf=6.4*sin(ph+0.45*sin(ph))*env;
  float small=0.75*gn(p*0.031+1.7)+0.28*gn(p*0.083+4.0);
  float h=roll+(fine?surf+small:surf*smoothstep(5000.0,2500.0,r));
  /* the hill you arrive on, falling away towards the tree */
  vec2 s=p-vec2(${SPAWN.x.toFixed(1)},${(SPAWN.z + 26).toFixed(1)}); float hill=exp(-(s.x*s.x/(210.0*210.0)+s.y*s.y/(s.y<0.0?118.0*118.0:230.0*230.0))); h=mix(h,41.0+0.12*small,hill*smoothstep(0.0,0.75,hill));
  /* far country: the rim rises, open towards the sun; flat-topped ambas stand in the haze */
  float az=dot(p/max(r,1.0),vec2(-0.2334,-0.9724)); float rim=smoothstep(1500.0,6500.0,r); h+=rim*(110.0*gn(p*0.0006+1.0)+85.0+38.0*gn(p*0.0019))*mix(1.0,0.16,smoothstep(0.93,0.995,az));
  if(r>1300.0) h+=amba(p,vec2(-2350.0,-1850.0),760.0,430.0,1.0)+amba(p,vec2(-1500.0,-3300.0),620.0,300.0,2.7)+amba(p,vec2(1750.0,-2700.0),820.0,520.0,4.1)+amba(p,vec2(3300.0,-1500.0),900.0,460.0,5.9)+amba(p,vec2(-3700.0,-400.0),900.0,390.0,7.7)+amba(p,vec2(2700.0,1700.0),760.0,350.0,8.4)+amba(p,vec2(-2500.0,2500.0),700.0,330.0,9.9)+amba(p,vec2(600.0,-4700.0),700.0,240.0,11.0)+amba(p,vec2(-2980.0,-2830.0),230.0,300.0,12.3)+amba(p,vec2(-1010.0,-2380.0),150.0,190.0,13.1)+amba(p,vec2(2620.0,-3620.0),210.0,340.0,14.6)+amba(p,vec2(1010.0,-2240.0),120.0,150.0,15.2)+amba(p,vec2(-3300.0,-3700.0),420.0,360.0,16.9)+amba(p,vec2(3050.0,-650.0),170.0,210.0,17.4);
  /* and behind them, an hour's flight away, the second range */ if(r>4200.0) h+=amba(p,vec2(-5200.0,-4600.0),1250.0,980.0,21.0)+amba(p,vec2(-3300.0,-6900.0),1150.0,900.0,22.7)+amba(p,vec2(-350.0,-8000.0),1000.0,520.0,24.3)+amba(p,vec2(2300.0,-6900.0),1250.0,960.0,25.8)+amba(p,vec2(5200.0,-4900.0),1400.0,1080.0,27.2)+amba(p,vec2(7200.0,-1700.0),1300.0,700.0,28.6)+amba(p,vec2(-7300.0,-1200.0),1350.0,720.0,30.1)+amba(p,vec2(-6600.0,3400.0),1300.0,620.0,31.7)+amba(p,vec2(6300.0,3900.0),1300.0,640.0,33.0)+amba(p,vec2(300.0,7300.0),1400.0,560.0,34.9)+amba(p,vec2(-900.0,-6100.0),330.0,420.0,36.1)+amba(p,vec2(3700.0,-6300.0),300.0,520.0,37.3);
  /* the tree's own ground */
  h=mix(g_mound(p),h,smoothstep(262.0,430.0,r));
  /* a bank of grass leans against the old stump: it can be ridden from every side */
  { float rs=distance(p,vec2(${HEART.x.toFixed(2)},${HEART.z.toFixed(2)})); if(rs<72.0){ float sk=32.7-max(rs-27.5,0.0)*0.30, e=h-sk; h=mix(h,0.5*(h+sk+sqrt(e*e+1.6)),smoothstep(72.0,52.0,rs)); } }
  h=mix(h,min(h,26.5),smoothstep(26.0,23.0,distance(p,vec2(${HEART.x.toFixed(2)},${HEART.z.toFixed(2)}))));
  /* the brook cuts its valley */
  float bd=1e5, lv=0.0, hw=2.0; for(int i=0;i<${BROOK.length - 1};i++){ vec2 a=uBr[i].xy,b=uBr[i+1].xy; vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); float d=length(pa-ba*t); if(d<bd){ bd=d; lv=mix(uBr[i].z,uBr[i+1].z,t); hw=mix(uBr[i].w,uBr[i+1].w,t); } }
  bd+=(gn(p*0.05)*1.6+gn(p*0.021+4.0)*2.0)*smoothstep(0.5,4.0,bd); float bank=lv+0.35+(bd-hw)*0.045+pow(max(bd-hw,0.0)*0.055,2.0)*1.4; float bed=lv-1.1*(1.0-l_sq(clamp(bd/hw,0.0,1.0))); float val=bd<hw?bed:bank; float k=smoothstep(hw+2.0,hw+75.0,bd); if(r>150.0||bd<hw+14.0) h=min(h,mix(val,h,k)); if(bd<hw+26.0) h=mix(val,h,smoothstep(hw+7.0,hw+26.0,bd));
  return h; }
`;

const LEVELS = 8, LEAF = 64, GRID = 32; const RANGE = [120, 250, 520, 1080, 2250, 4700, 9800, 1e9];

/** Rolling country: baked height maps shared by pixels and physics, drawn with a morphing quadtree. */
export class Land {
  readonly mesh: THREE.Mesh; private hN!: Float32Array; private hF!: Float32Array; private nN = 2048; private nF = 1024; private sh: THREE.WebGLRenderTarget; private shF: THREE.WebGLRenderTarget; private site: Pass; private rts: THREE.WebGLRenderTarget[] = []; private inst: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry; private mm = new Float32Array(0); private mmN = 0; readonly sunAt = new THREE.Vector3(9, 9, 9);
  private frus = new THREE.Frustum(); private box = new THREE.Box3(); private pm = new THREE.Matrix4(); count = 0;
  constructor(private ctx: Ctx, private G: Shared, sun: any) {
    this.nN = ctx.quality.level >= 2 ? 2048 : 1024; this.nF = ctx.quality.level >= 2 ? 1024 : 640; const g = this.geo = new THREE.InstancedBufferGeometry(); const P: number[] = [], I: number[] = []; for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) P.push(i / GRID, 0, j / GRID); for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const a = j * (GRID + 1) + i; I.push(a, a + GRID + 1, a + 1, a + 1, a + GRID + 1, a + GRID + 2); } g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(4 * 400), 4); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iN', this.inst); g.instanceCount = 0;
    const m = gbufferMaterial(ctx.U, { name: 'garden.land', uniforms: { ...G.u, ...sunShadowUniforms(sun) }, vertex: GARDEN + /* glsl */ `
      attribute vec4 iN; varying vec3 vW; varying vec3 vN;
      void main(){ vec2 g=position.xz; float R=iN.w; vec2 p=iN.xy+g*iN.z; float d=distance(p,uCam.xz); float k=clamp((d/R-0.68)/0.26,0.0,1.0); vec2 f=fract(g*${(GRID / 2).toFixed(1)})*${(2 / GRID).toFixed(6)}; p-=f*iN.z*k; vec4 h=g_hn(p); vW=vec3(p.x,h.x,p.y); vN=h.yzw; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`, fragment: LIT + DRIFT + /* glsl */ `
      varying vec3 vW; varying vec3 vN;
      void main(){ vec2 p=vW.xz; float ps=sqrt(length(dFdx(p))*length(dFdy(p))+1e-8); g_key(vW); vec4 h=g_hn(p); vec3 n=normalize(h.yzw); vec3 V=normalize(uCam-vW); float d=distance(uCam,vW); vec4 s=g_site(p); vec3 v=g_vary(p); vec3 w=g_wind(p); float root=g_root(p); vec4 det=texture(tNoise2,p*0.31), det2=texture(tNoise2,p*0.047);
        float up=mix(0.0,0.75,smoothstep(30.0,200.0,d)); float vis; if(uKey.x<0.5) vis=smoothstep(s.x-0.25,s.x+1.1,up)*g_crown(vW+vec3(0.0,0.6,0.0),6.0); else { float pen=mix(1.6,34.0,smoothstep(900.0,2600.0,length(p))); vis=smoothstep(s.y-pen*0.6,s.y+pen,up); vis*=mix(1.0,g_streak(p),0.84*s.w*smoothstep(3500.0,900.0,d)); } vec3 lamp=g_lamp(vW,n,up+0.3,s.y);
        /* far: a field. near: what lies between the stems */
        vec4 lw=textureLod(tNoise2,p*0.0071+0.37,0.0); vec2 wd=normalize(uWindD.xy); vec2 pc=p+(lw.rg-0.5)*74.0+(det2.rg-0.5)*9.0; vec2 q1=vec2(dot(pc,wd),dot(pc,vec2(-wd.y,wd.x))); vec4 comb=texture(tNoise2,q1*vec2(0.0155,0.0660)), tuft=texture(tNoise2,q1*vec2(0.0430,0.1710)+0.31); float grain=1.0+(0.95*(comb.r-0.45)+1.15*(tuft.r-0.45)+0.9*(comb.b-0.45)*(tuft.g+0.3))*mix(1.0,0.55,smoothstep(150.0,600.0,d)); grain=clamp(grain*0.80,0.2,1.7); vec3 nc=normalize(n+vec3(comb.g-0.5,0.0,tuft.g-0.5)*0.55); vec3 alb; float af; vec3 far=g_canopy(vW,nc,V,v,vis,w.z,lamp,alb,af)*mix(1.0,grain,smoothstep(1500.0,250.0,d)*0.85); { float fk=smoothstep(100.0,230.0,d)*s.w*(1.0-uNight); if(fk>0.0){ float mu=max(dot(nc,kL)+0.05,0.0), fv=mu/(mu+max(dot(nc,V),0.03)); float f0=g_drift0(p), f1=g_drift1(p); vec3 pet=vec3(1.0,0.77,0.42)*g_dabs(p,ps,f0*0.62,3.0)*0.30+vec3(0.46,0.22,0.98)*g_dabs(p+7.7,ps,f1*0.70,11.0)*0.42; far+=pet*(kC*vis*fv*0.42+g_amb(n)*0.85+lamp*0.4)*fk; } } float slope=1.0-n.y; float rock=smoothstep(0.30,0.55,slope+(det2.g-0.5)*0.25);
        vec3 soil=mix(vec3(0.020,0.016,0.010),vec3(0.052,0.046,0.020),det.r*det.r); soil=mix(soil,vec3(0.018,0.040,0.012),smoothstep(0.45,0.7,det2.r)); vec3 bump=normalize(n+vec3(det.r-0.5,0.0,det.g-0.5)*0.9);
        float wet=smoothstep(2.6,0.2,abs(s.w)<0.02?0.0:3.0)*0.0; float cover=s.w; float k=mix(smoothstep(14.0,170.0,d),0.0,1.0-smoothstep(0.02,0.35,cover)); float sh=d<150.0?l_sunShadow(vW):1.0; float nl=max(dot(bump,kL),0.0); float inGrass=mix(1.0,0.16,cover);
        vec3 amb=g_amb(bump)*soil*mix(0.9,0.30,cover)*smoothstep(-0.6,2.6,root); vec3 near=amb+(kC*nl*vis*sh*inGrass+lamp*mix(1.0,0.45,cover)*0.32+l_riderGlow(vW,bump)+g_board(vW,bump))*soil/L_PI*2.2; near+=soil*0.0;
        /* walls of the tablelands: fluted, layered stone; the low sun rakes along them and every ledge holds a line of light */
        if(rock>0.01){ vec2 hd=normalize(n.xz+1e-4); vec3 tg=vec3(-hd.y,0.0,hd.x); float us=dot(p,tg.xz); vec4 f1=texture(tNoise2,vec2(us*0.0046,vW.y*0.0013)), f2=texture(tNoise2,vec2(us*0.0170+0.3,vW.y*0.0052)), bd=texture(tNoise2,vec2(vW.y*0.0172,us*0.00055)), b2=texture(tNoise2,vec2(vW.y*0.061,us*0.0016+0.4)); float ledge=smoothstep(0.52,0.66,bd.g)*0.7+smoothstep(0.55,0.7,b2.g)*0.3;
          vec3 rn=normalize(n+tg*((f1.r-0.5)*2.1+(f2.r-0.5)*1.5)+vec3(0.0,1.0,0.0)*((bd.r-0.5)*0.9+(b2.r-0.5)*0.7+ledge*0.35)); vec3 ra=mix(vec3(0.066,0.044,0.046),vec3(0.190,0.112,0.066),smoothstep(0.3,0.7,bd.r))*(0.50+0.85*f1.g)*(0.7+0.6*b2.b); ra=mix(ra,vec3(0.030,0.052,0.022),ledge*smoothstep(0.2,0.7,rn.y)*0.7); float cav=smoothstep(0.24,0.55,f1.r)*0.65+0.35*smoothstep(0.3,0.6,f2.r);
          float nr=max(dot(rn,kL),0.0); if(uKey.x>0.5) nr=mix(nr,sqrt(max(dot(normalize(n*vec3(1.0,0.35,1.0)),kL),0.0)),0.62); float  sk=max(dot(-V,kL),0.0); vec3 rc=ra*(kC*nr*vis*(uKey.x<0.5?0.55:2.6)+g_amb(rn)*(0.35+0.75*cav)+lamp*0.3)+kC*vis*vec3(1.0,0.62,0.30)*pow(1.0-max(dot(rn,V),0.0),4.0)*(0.004+0.030*sk*sk*sk)*(0.3+0.7*ledge); far=mix(far,rc,rock); near=mix(near,rc,rock); alb=mix(alb,ra,rock); }
        vec3 c=mix(near,far,k); float a=mix(l_luma(amb)/max(l_luma(near),1e-4),af,k); vec2 bl=g_bloom(p); vec4 sp=texture(tNoise2,p*0.93); float spec=smoothstep(0.45,0.78,sp.b); c+=vec3(1.0,0.58,0.20)*bl.y*(0.10+0.95*spec)*k*cover; if(bl.x>0.0&&uNight>0.0){ vec2 man=g_mandala(p); float px=length(fwidth(p)); float sh2=mix(spec*spec*2.2,0.20+2.5*g_dabs(p,ps,0.62,5.0),smoothstep(0.25,0.9,px)); c+=(g_petalcol(man.y)*man.x*(0.10+1.15*sh2)+vec3(1.0,0.62,0.36)*0.07*sh2*smoothstep(0.55,0.75,v.y))*bl.x*uNight*(1.0-0.70*uKey.x)*mix(0.35,1.0,k)*cover*(1.0+0.6*uGoldF.w*uBeat.x); } vec4 so=g_song(vW); c+=vec3(1.0,0.66,0.28)*so.z*0.10*mix(0.4,1.0,k); c+=vec3(1.0,0.58,0.20)*g_veins(p)*(0.25+0.75*k)*(1.0-rock)*(0.55+0.9*spec);
        lucyOut(c,clamp(a,0.0,1.0)*mix(1.0,0.5,k),mix(bump,n,k),mix(soil,alb,k),0.92,0.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.name = 'land';
    this.sh = makeRT(1024, 1024, { type: THREE.HalfFloatType, name: 'garden.site' }); this.shF = makeRT(640, 640, { type: THREE.HalfFloatType, name: 'garden.sitefar' }); this.rts.push(this.sh, this.shF);
    this.site = new Pass(COMMON + /* glsl */ `uniform highp sampler2D tH,tHF; uniform vec3 uSun; uniform float uFar; layout(location=0) out vec4 o; uniform vec4 uBr[${BROOK.length}];
      float h(vec2 p){ vec2 a=abs(p); vec4 t=max(a.x,a.y)<${(NEAR - 8).toFixed(1)}?textureLod(tH,p/${(NEAR * 2).toFixed(1)}+0.5,0.0):textureLod(tHF,p/${(FAR * 2).toFixed(1)}+0.5,0.0); return t.x+t.y; }
      void main(){ if(uFar>0.5){ vec2 p=(vUv-0.5)*${(FAR * 2).toFixed(1)}; float h0=h(p); vec2 s=normalize(uSun.xz); float te=uSun.y/max(length(uSun.xz),1e-4); float c=-20.0; float j=l_ign(gl_FragCoord.xy); for(int i=0;i<40;i++){ float t=(float(i)+0.4+0.6*j)/40.0; t=24.0+t*t*5200.0; vec2 q=p+s*t; if(max(abs(q.x),abs(q.y))>${(FAR - 40).toFixed(1)}) break; c=max(c,h(q)-t*te-h0); } vec2 e=vec2(30.0,0.0); float sl=length(vec2(h(p+e.xy)-h(p-e.xy),h(p+e.yx)-h(p-e.yx)))/60.0; float D=length(p), L=-20.0; vec2 dl=-p/max(D,1.0); for(int i=0;i<40;i++){ float t=(float(i)+0.3+0.7*j)/40.0; t=24.0+t*t*max(D-60.0,0.0)*0.97; float f=t/max(D,30.0); if(f>0.96) break; L=max(L,(h(p+dl*t)-${KEY_Y.toFixed(1)}*f)/(1.0-f)-h0); } o=vec4(clamp(c,-20.0,900.0),clamp(L,-20.0,900.0),0.0,0.75*smoothstep(0.75,0.45,sl)); return; }
        vec2 p=(vUv-0.5)*${(NEAR * 2).toFixed(1)}; float h0=h(p); vec2 s=normalize(uSun.xz); float te=uSun.y/max(length(uSun.xz),1e-4); float c=-20.0; float j=l_ign(gl_FragCoord.xy); for(int i=0;i<52;i++){ float t=(float(i)+0.5+0.5*j)/52.0; t=6.0+t*t*3600.0; c=max(c,h(p+s*t)-t*te-h0); }
        float D=length(p), L=-20.0; vec2 dl=-p/max(D,1.0); for(int i=0;i<30;i++){ float t=(float(i)+0.5+0.5*j)/30.0; t=t*t*min(D*0.8,900.0)+4.0; float f=t/max(D,5.0); if(f>0.9) break; L=max(L,(h(p+dl*t)-${KEY_Y.toFixed(1)}*f)/(1.0-f)-h0); }
        float m=0.0; for(int i=0;i<16;i++){ float a=float(i)*2.39996, r=18.0+float(i)*9.0; m+=h(p+vec2(cos(a),sin(a))*r); } m=m/16.0-h0;
        float bd=1e5,hw=2.0; for(int i=0;i<${BROOK.length - 1};i++){ vec2 a=uBr[i].xy,b=uBr[i+1].xy; vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); float d=length(pa-ba*t)-mix(uBr[i].w,uBr[i+1].w,t); bd=min(bd,d); } float g=smoothstep(0.6,3.4,bd); g*=smoothstep(${(HEART.r + 1).toFixed(1)},${(HEART.r + 6).toFixed(1)},distance(p,vec2(${HEART.x.toFixed(2)},${HEART.z.toFixed(2)}))); vec2 e=vec2(4.0,0.0); float sl=length(vec2(h(p+e.xy)-h(p-e.xy),h(p+e.yx)-h(p-e.yx)))/8.0; g*=smoothstep(0.85,0.55,sl);
        o=vec4(clamp(c,-20.0,300.0),clamp(L,-20.0,300.0),m,g); }`, { tH: { value: null }, tHF: { value: null }, uFar: { value: 0 }, uSun: { value: new THREE.Vector3() }, uBr: { value: BROOK.map(b => new THREE.Vector4(...b)) } }, { name: 'garden.site' });
  }
  async bake() {
    const r = this.ctx.renderer, uBr = { value: BROOK.map(b => new THREE.Vector4(...b)) }; const one = async (n: number, half: number, fine: boolean) => {
      const raw = makeRT(n, n, { type: THREE.FloatType, filter: THREE.NearestFilter, name: 'garden.h' }); const p = new Pass(HEIGHT + `layout(location=0) out vec4 o; void main(){ o=vec4(height((vUv-0.5)*${(half * 2).toFixed(1)},${fine}),0.0,0.0,1.0); }`, { uBr }, { name: 'garden.height' }); p.render(r, raw); p.dispose(); await this.ctx.breathe();
      const H = new Float32Array(n * n), rows = 128, tmp = new Float32Array(n * rows * 4); for (let y = 0; y < n; y += rows) { r.readRenderTargetPixels(raw, 0, y, n, rows, tmp); for (let i = 0, k = y * n; i < n * rows; i++) H[k + i] = tmp[i * 4]; if (y % 512 === 0) await this.ctx.breathe(); }
      const rt = makeRT(n, n, { type: THREE.HalfFloatType, name: 'garden.hn' }); const q = new Pass(/* glsl */ `uniform highp sampler2D tR; layout(location=0) out vec4 o; void main(){ ivec2 p=ivec2(gl_FragCoord.xy), m=textureSize(tR,0)-1; float h=texelFetch(tR,p,0).r; float a=floor(h*0.25+0.5)*4.0; float e=${((half * 2) / n).toFixed(4)}; float x=texelFetch(tR,clamp(p+ivec2(1,0),ivec2(0),m),0).r-texelFetch(tR,clamp(p-ivec2(1,0),ivec2(0),m),0).r, z=texelFetch(tR,clamp(p+ivec2(0,1),ivec2(0),m),0).r-texelFetch(tR,clamp(p-ivec2(0,1),ivec2(0),m),0).r; vec3 n=normalize(vec3(-x,2.0*e,-z)); o=vec4(a,h-a,n.x,n.z); }`, { tR: { value: raw.texture } }, { name: 'garden.normal' }); q.render(r, rt); q.dispose(); raw.dispose(); this.rts.push(rt); return [H, rt.texture] as const; };
    const [hN, tN] = await one(this.nN, NEAR, true), [hF, tF] = await one(this.nF, FAR, false); this.hN = hN; this.hF = hF; this.G.u.tGH.value = tN; this.G.u.tGF.value = tF; this.G.u.tGS.value = this.sh.texture; this.G.u.tGT.value = this.shF.texture; r.setRenderTarget(null);
    // coarse min/max for culling
    const c = 64, M = this.mmN = Math.round((FAR * 2) / c / 1); this.mm = new Float32Array(M * M * 2); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { let lo = 1e9, hi = -1e9; const x0 = -FAR + i * c, z0 = -FAR + j * c; const st = Math.max(Math.abs(x0), Math.abs(z0)) < NEAR ? 4 : 2; for (let b = 0; b <= st; b++) for (let a = 0; a <= st; a++) { const h = this.h(x0 + (a / st) * c, z0 + (b / st) * c); lo = Math.min(lo, h); hi = Math.max(hi, h); } this.mm[(j * M + i) * 2] = lo - 2; this.mm[(j * M + i) * 2 + 1] = hi + 3; }
  }
  /** shadow heights for the current sun; cheap enough to follow a sinking sun */
  relight(sun: THREE.Vector3) { if (this.sunAt.distanceTo(sun) < 0.004) return false; this.sunAt.copy(sun); const s = this.site; s.u.tH.value = this.G.u.tGH.value; s.u.tHF.value = this.G.u.tGF.value; s.u.uSun.value.copy(sun); const r = this.ctx.renderer, o = r.getRenderTarget(); s.u.uFar.value = 0; s.render(r, this.sh); s.u.uFar.value = 1; s.render(r, this.shF); r.setRenderTarget(o); return true; }
  /** bilinear height, same texels as the GPU */
  h(x: number, z: number) { const near = Math.max(Math.abs(x), Math.abs(z)) < NEAR - 8; const n = near ? this.nN : this.nF, H = near ? this.hN : this.hF, half = near ? NEAR : FAR; const u = Math.min(n - 1.001, Math.max(0, ((x + half) / (2 * half)) * n - 0.5)), v = Math.min(n - 1.001, Math.max(0, ((z + half) / (2 * half)) * n - 0.5)); const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * n + i; return (H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + n] * (1 - f) + H[k + n + 1] * f) * g; }
  normal(x: number, z: number, out: THREE.Vector3) { const e = 1.6; return out.set(this.h(x - e, z) - this.h(x + e, z), 2 * e, this.h(x, z - e) - this.h(x, z + e)).normalize(); }
  range(x0: number, z0: number, s: number, o: THREE.Box3) { const M = this.mmN, c = 64; const i0 = Math.max(0, Math.floor((x0 + FAR) / c)), i1 = Math.min(M - 1, Math.floor((x0 + s - 0.01 + FAR) / c)), j0 = Math.max(0, Math.floor((z0 + FAR) / c)), j1 = Math.min(M - 1, Math.floor((z0 + s - 0.01 + FAR) / c)); const st = Math.max(1, (i1 - i0 + 1) >> 3); let lo = 1e9, hi = -1e9; for (let j = j0; j <= j1; j += st) for (let i = i0; i <= i1; i += st) { const k = (j * M + i) * 2; if (this.mm[k] < lo) lo = this.mm[k]; if (this.mm[k + 1] > hi) hi = this.mm[k + 1]; } if (st > 1) { lo -= 60; hi += 60; } o.min.set(x0, lo, z0); o.max.set(x0 + s, hi, z0 + s); return o; }
  update(cam: THREE.PerspectiveCamera) {
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frus.setFromProjectionMatrix(this.pm, cam.coordinateSystem, (cam as any).reversedDepth); this.count = 0; const cx = cam.position.x, cz = cam.position.z; const root = LEAF << (LEVELS - 1); for (let j = -Math.ceil(FAR / root); j < FAR / root; j++) for (let i = -Math.ceil(FAR / root); i < FAR / root; i++) this.visit(i * root, j * root, root, LEVELS - 1, cx, cz); this.geo.instanceCount = this.count; this.inst.needsUpdate = true;
  }
  private visit(x: number, z: number, s: number, l: number, cx: number, cz: number) {
    if (x >= FAR || z >= FAR || x + s <= -FAR || z + s <= -FAR) return; if (!this.frus.intersectsBox(this.range(x, z, s, this.box))) return; const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s); const d = Math.hypot(dx, dz); if (l > 0 && d < RANGE[l - 1]) { const h = s / 2; this.visit(x, z, h, l - 1, cx, cz); this.visit(x + h, z, h, l - 1, cx, cz); this.visit(x, z + h, h, l - 1, cx, cz); this.visit(x + h, z + h, h, l - 1, cx, cz); return; } if (this.count >= 400) return; this.inst.setXYZW(this.count++, x, z, s, RANGE[l]);
  }
  dispose() { this.rts.forEach(t => t.dispose()); this.site.dispose(); }
}
void POOL_Y; void TREE_Y; void mound;
