import * as THREE from 'three';
import { loadBytes } from '../../core/bytes';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';
import { gbufferMaterial } from '../../core/scene-kit';
import { AXIS, EYE_GLSL } from './glsl';
import { grid } from './arch';
import { FACE_GLSL } from './face';
import { T, clamp, lerp, smooth, smoother, zAt } from './time';

/**
 * Who has been in here all along. Three faces and an open hand, twenty metres high, woven of the same thread as everything else.
 * Each head is baked once from its distance field: radius and normal around a vertical axis, eyes closed and eyes open. Its meridians are the threads.
 */
const MAP = /* glsl */ `
const float Z0=-0.06; float gA(float u){ float s=u*2.0-1.0; return 3.14159265*(0.42*s+0.58*s*s*s*s*s); }
float gY(float v){ float s=v*2.0-1.0, a=abs(s); return s<0.0?0.40-1.75*(0.36*a+0.64*a*a*a):0.40+0.76*(0.829*a+0.171*a*a*a); }
vec2 gOct(vec3 n){ n/=(abs(n.x)+abs(n.y)+abs(n.z)); vec2 e=n.z>=0.0?n.xy:(1.0-abs(n.yx))*vec2(n.x>=0.0?1.0:-1.0,n.y>=0.0?1.0:-1.0); return e; }
vec3 gDec(vec2 e){ vec3 n=vec3(e,1.0-abs(e.x)-abs(e.y)); float t=max(-n.z,0.0); n.x+=n.x>=0.0?-t:t; n.y+=n.y>=0.0?-t:t; return normalize(n); }
`;
const BAKE = /* glsl */ `
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform float uWho;
uint gh(ivec3 p){ uvec3 v=uvec3(p+ivec3(32768))*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; return v.x; }
float gn(vec3 x){ vec3 i=floor(x), f=x-i; f=f*f*(3.0-2.0*f); ivec3 c=ivec3(i); float r=0.0; for(int k=0;k<8;k++){ ivec3 o=ivec3(k&1,(k>>1)&1,(k>>2)&1); vec3 w=mix(1.0-f,f,vec3(o)); r+=float(gh(c+o))*(1.0/4294967296.0)*w.x*w.y*w.z; } return r; }
${FACE_GLSL}${MAP}
float wearN; vec4 noiseAt(vec3 p){ if(uWho<0.5) return vec4(0.0); return vec4(gn(p*34.0),gn(p*vec3(60.0,22.0,60.0)),gn(p*15.0)*0.7+gn(p*33.0)*0.3,0.0); }
float mapS(vec3 p){ if(uWho>8.5) return fHand(p); float a=fHead(p,false); wearN=fWear(p,noiseAt(p)); return min(a,wearN); }
vec4 shoot(vec3 ro, vec3 rd, float far, out vec3 n, out float ao){ float t=0.0, d=1.0; for(int i=0;i<110;i++){ d=mapS(ro+rd*t); if(d<0.0006||t>far) break; t+=d*0.66; } vec3 p=ro+rd*t; float w=wearN; n=vec3(0.0); for(int i=0;i<4;i++){ vec3 e=vec3(i==0||i==3?1.0:-1.0,i==1||i==3?1.0:-1.0,i==2||i==3?1.0:-1.0); n+=e*mapS(p+e*0.0014); } n=normalize(n+1e-9); ao=1.0; for(int i=1;i<5;i++){ float h=0.014*float(i*i); ao-=max(h-mapS(p+n*h),0.0)/(0.02+h)*0.30; } return vec4(p,t>far||d>0.02?-1.0:w<fHead(p,false)+0.002&&uWho<8.5?1.0:0.0); }
void main(){ gWho=uWho>8.5?0.0:uWho; gOpen=0.0; vec3 n; float ao;
  float th=gA(vUv.x), y=gY(vUv.y); vec3 dir=vec3(sin(th),0.0,cos(th)); vec3 ro=vec3(0.0,y,Z0)+dir*1.75; vec4 a=shoot(ro,-dir,1.72,n,ao); float r=dot(a.xyz-vec3(0.0,y,Z0),dir); vec2 on=gOct(n); float r1=r; vec2 o2=on;
  if(y>0.20&&y<0.74&&abs(th)<1.25){ gOpen=1.0; vec3 m; float ab; vec4 b=shoot(ro,-dir,1.72,m,ab); r1=dot(b.xyz-vec3(0.0,y,Z0),dir); o2=gOct(m); }
  o0=vec4(a.w<0.0?0.0:r,a.w<0.0?0.0:r1,ao,max(a.w,0.0)); o1=vec4(on,o2); }
`;

interface Giant { del: THREE.Vector3; q?: THREE.Quaternion; mesh: THREE.Group; u: THREE.Vector4; look: THREE.Vector4; who: number; t: number; yaw: number; pitch: number; roll: number }
export class Giants {
  readonly group = new THREE.Group(); private all: Giant[] = []; private rts: THREE.WebGLRenderTarget[] = [];
  static async make(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const g = new Giants(); const w = tier ? 640 : 288, h = tier ? 960 : 432; const pass = new Pass(BAKE, { uWho: { value: 0 } }, { name: 'eyeFaces' }); await pass.compile(ctx.renderer).catch(() => {});
    for (const who of [0, 1, 2]) { const rt = makeRT(w, h, { count: 2, mips: true, name: 'eyeFace' + who }); for (const t of rt.textures) { t.generateMipmaps = true; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; } const old = ctx.renderer.getRenderTarget(); pass.set('uWho', who); pass.render(ctx.renderer, rt); ctx.renderer.setRenderTarget(old); g.rts.push(rt); await ctx.breathe(); } pass.dispose();
    g.hand = await Giants.cut(); g.build(ctx, E, tier); return g;
  }
  private hand: THREE.BufferGeometry | null = null; private palm: Giant | null = null; private seen = false;
  /** the open hand: a mesh cut by tools/eye/sculpt.mjs --hand */
  private static async cut() {
    const b = await loadBytes((import.meta as any).env.BASE_URL + 'eye/hand.bin').catch(() => null); if (!b || new DataView(b).getUint32(0, true) !== 0x48455945) return null; const h = new Uint32Array(b, 0, 3), box = new Float32Array(b, 12, 6), v = new Int16Array(b, 36, h[1] * 6), ix = new Uint16Array(b.slice(36 + h[1] * 12, 36 + h[1] * 12 + h[2] * 2)); const P = new Float32Array(h[1] * 3), N = new Float32Array(h[1] * 3);
    for (let i = 0; i < h[1]; i++) { for (let k = 0; k < 3; k++) P[i * 3 + k] = box[k] + (v[i * 6 + k] / 32767) * box[3 + k]; for (let k = 0; k < 3; k++) N[i * 3 + k] = v[i * 6 + 3 + k] / 32767; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aN', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  }
  private build(ctx: Ctx, E: Record<string, { value: any }>, tier: number) {
    const geo = grid(tier ? 150 : 72, tier ? 230 : 110); const COMMON = /* glsl */ `${EYE_GLSL}${FACE_GLSL}${MAP} uniform sampler2D tG0,tG1; uniform vec4 uGi; /* x eyes, y awake, z who, w metres per unit */ uniform vec3 uGd; /* moved since the last picture */ uniform vec4 uGl; /* where they look (sideways, up), z breath, w which sheet */ `;
    const make = (k: number, who: number): Giant => {
      const u = new THREE.Vector4(0, 0, who, 24), look = new THREE.Vector4(), del = new THREE.Vector3(); const hand = who === 9; const mk = () => { const l = look; const m = gbufferMaterial(ctx.U, { name: 'eyeGiant', side: THREE.DoubleSide, defines: hand ? { HAND: 1 } : {}, uniforms: { ...E, tG0: { value: this.rts[k]?.textures[0] ?? null }, tG1: { value: this.rts[k]?.textures[1] ?? null }, uGi: { value: u }, uGl: { value: l }, uGd: { value: del } }, vertex: /* glsl */ `${COMMON} varying vec3 vW,vP; varying vec4 vG;
        #ifdef HAND
        attribute vec3 aN; void main(){ vec3 p=position; vP=p; vG=vec4(aN,0.0); vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; gl_Position=uViewProjJ*w; }
        #else
        void main(){ vec2 uv=position.xy; vec4 a=textureLod(tG0,uv,0.0); float r=mix(a.x,a.y,uGi.x), th=gA(uv.x), y=gY(uv.y); vec3 p=vec3(sin(th)*r,y,Z0+cos(th)*r); vP=p; vG=vec4(uv,1.0,0.0); vec4 w=modelMatrix*vec4(p,1.0); vW=w.xyz; gl_Position=uViewProjJ*w; }
        #endif`, fragment: /* glsl */ `${COMMON} varying vec3 vW,vP; varying vec4 vG;
        /* threads: as many as the eye can hold, finer ones appear in between as she comes closer; where they get too fine they become an even glow */
        float threads(float x, float w, float fw){ float pit=max(4.2,uRes.y/185.0), lv=log2(max(1.0/max(fw*pit,1e-6),1.0)), l0=floor(lv), f=smoothstep(0.30,1.0,fract(lv)); float s=0.0; for(int i=0;i<2;i++){ float n=exp2(l0+float(i)); float d=abs(fract(x*n)-0.5), e=fw*n*0.80; float k=i==0?1.0:f; float ww=w*(i==0?1.0:0.80); float cov=smoothstep(ww+e,max(ww-e,-0.02),d); s=max(s,k*mix(cov,ww*1.7,smoothstep(0.22,0.50,e))); } return s; }
        void main(){ gWho=uGi.z>8.5?0.0:uGi.z; gOpen=uGi.x; vec3 p=vP;
        #ifdef HAND
          vec4 a=vec4(0.0,0.0,vG.z,1.0); vec3 nl=gDec(vG.xy); float phase=atan(p.x,p.z+0.62)*60.0/6.2831853; float cloth=0.0, end=smoothstep(-0.62,-0.30,p.z);
        #else
          vec2 uv=vG.xy; vec4 a=texture(tG0,uv), q=texture(tG1,uv); float r=mix(a.x,a.y,uGi.x); if(r<0.012) discard; vec3 nl=normalize(mix(gDec(q.xy),gDec(q.zw),uGi.x)); float phase=atan(p.x,p.z-Z0)*48.0/6.2831853; float cloth=smoothstep(0.4,0.6,a.w), end=smoothstep(-1.30,-0.62,p.y);
        #endif
          float fw=max(length(vec2(dFdx(phase),dFdy(phase))),1e-5); if(fw>3.0) fw=0.02; if(end*1.05<l_ign(gl_FragCoord.xy+fract(uFrame*0.618)*64.0)*1.0) discard; mat3 M=mat3(modelMatrix); vec3 n=normalize(M*nl), v=normalize(uCam-vW); if(dot(n,v)<0.0) n=normalize(n-v*dot(n,v)*1.02); float ao=clamp(a.z,0.0,1.0);
          /* she is the light they see: she shines on them as she passes; from ahead a softer one, from the web, and the edge of the dark */
          vec3 d=uPlayer+vec3(0.0,1.5,2.0)-vW; float r2=dot(d,d); vec3 l=d*inversesqrt(r2+1e-3); float I=980.0/(r2+300.0); float key=max(dot(n,l)*0.92+0.08,0.0)*I; vec3 l2=normalize(vec3(-vW.x*0.02,0.45,-0.65)); float side=max(dot(n,l2),0.0)*0.42; float rim=pow(1.0-max(dot(n,v),0.0),4.0)*max(dot(n,normalize(vec3(-sign(vW.x+0.01)*0.4,0.5,-1.0)))+0.25,0.0)*1.6; float E0=(key+side)*mix(0.35,1.0,ao)*ao;
          /* a breath of light rises through the threads, from the web up to the crown */ float up=p.y; float br=fract(uT*0.16+uGi.z*0.31); float wave=exp(-l_sq((up-mix(-1.6,1.9,br))*2.6))*0.55*(1.0-uGi.x*0.4);
          float dst=distance(vW,uCam), far=smoothstep(34.0,120.0,dst); /* they breathe: every strand swells and thins on its own */ float bre=textureLod(tNoise2,vec2(floor(phase*4.0)*0.037,p.y*0.55-uT*0.055),0.0).x; float w=clamp((0.040+0.25*E0/(1.0+E0*0.45)+0.09*wave+0.09*rim)*(0.62+0.76*bre)*mix(1.0,0.62,far),0.022,0.36); float th=threads(phase,w,fw);
        #ifndef HAND
          { float rad=abs(dot(nl,normalize(vec3(p.x,0.0,p.z-Z0)+1e-6))); th*=mix(1.0,smoothstep(0.12,0.46,rad),smoothstep(0.30,0.02,p.y)); }
        #endif
           vec3 warm=mix(vec3(1.0,0.46,0.13),vec3(1.0,0.80,0.52),smoothstep(0.05,1.1,E0)), pale=mix(vec3(0.62,0.52,0.86),vec3(1.0,0.93,0.86),smoothstep(0.05,1.0,E0)); vec3 col=mix(warm,pale,cloth*0.75);
          vec3 c=col*th*(0.045+1.45*E0/(1.0+E0*0.30)+0.75*wave+0.8*rim)*mix(1.0,0.72,far); /* the body between the threads: dark skin, dark cloth, wet with light */ vec3 alb=mix(vec3(0.060,0.032,0.018),vec3(0.022,0.020,0.030),cloth); float rough=mix(0.36,0.62,cloth); c+=alb*E0*0.9*(1.0-th)+col*0.010*ao; vec3 h=normalize(l+v); float sp=pow(max(dot(n,h),0.0),mix(46.0,14.0,cloth))*mix(0.55,0.12,cloth)*I*ao; c+=vec3(1.0,0.86,0.68)*sp*(0.35+0.65*th);
        #ifndef HAND
          { /* eyes */ vec3 E=fEye(), e=vec3(abs(p.x)-E.x,p.y-E.y,p.z-E.z); float rr=length(e), aa=atan(e.x,max(e.z,1e-4)), bb=asin(clamp(e.y/max(rr,1e-4),-1.0,1.0)); vec2 L=fLids(aa-0.03); float in_=smoothstep(-0.004,0.022,bb-L.x)*smoothstep(-0.004,0.030,L.y-bb)*smoothstep(0.03,0.20,gOpen)*step(rr,0.16)*step(0.0,e.z)*step(abs(aa-0.03),0.76); float sx=p.x>0.0?1.0:-1.0; vec2 g=vec2(aa*sx-uGl.x,bb-uGl.y+0.02); float ir=length(g*vec2(1.0,1.06)), ia=atan(g.y,g.x); float px=max(fwidth(ir),1e-4); float iris=smoothstep(0.465+px,0.465-px,ir), pup=smoothstep(0.205+px*2.0,0.185-px,ir); float fib=0.55+0.45*sin(ia*46.0+sin(ia*7.0)*2.0); float shade=smoothstep(0.0,0.20,L.y-bb)*0.85+0.15; vec3 ec=vec3(0.105,0.090,0.078)*(0.25+1.1*E0)*(1.0-0.55*smoothstep(0.35,0.75,abs(aa))); vec3 ic=mix(vec3(0.16,0.062,0.020),vec3(0.80,0.42,0.13),fib*smoothstep(0.18,0.40,ir)*(0.45+0.55*smoothstep(0.35,-0.45,g.y)))*(0.40+0.65*E0/(1.0+0.5*E0))*smoothstep(0.475,0.385,ir); ec=mix(ec,ic,iris); ec=mix(ec,vec3(0.004),pup); ec*=shade; /* she is in there: a star, and its thread */ vec2 gl2=g-vec2(-0.055,0.075); ec+=vec3(1.0,0.90,0.74)*(exp(-dot(gl2,gl2)*1100.0)*5.5+exp(-dot(gl2,gl2)*130.0)*0.35)*smoothstep(0.3,0.9,gOpen); c=mix(c,ec,in_); /* lashes, tear line */ c*=1.0-0.75*exp(-l_sq((bb-L.y)/0.026))*smoothstep(0.1,0.4,gOpen)*step(rr,0.15)*step(0.0,e.z)*step(abs(aa),0.70); c+=vec3(1.0,0.74,0.46)*0.45*exp(-l_sq((bb-L.x-0.012)/0.014))*(0.3+E0)*step(rr,0.15)*step(0.0,e.z)*step(abs(aa),0.62); rough=mix(rough,0.12,in_); }
        #endif
          c*=uGi.y*smoothstep(0.0,0.35,end)*mix(0.14,1.0,smoothstep(3.0,30.0,dst)); lucyOut(c,0.35,n,alb,rough,0.0); vec4 pa=uPrevViewProj*vec4(vW,1.0), pb=uPrevViewProj*vec4(vW-uGd,1.0); gNrmVel.zw=clamp((pb.xy/pb.w-pa.xy/pa.w)*0.5,-1.0,1.0); }` }); const o = new THREE.Mesh(hand ? this.hand! : geo, m); o.frustumCulled = false; o.name = 'giant' + who; return o; };
      const mesh = new THREE.Group(); mesh.add(mk()); this.group.add(mesh); return { mesh, u, look, del, who, t: 0, yaw: 0, pitch: 0, roll: 0 };
    };
    /* where they are: x, height of the chin, metres ahead of her at second t, how tall a head is, how they are turned */
    const put = (g: Giant, t: number, x: number, y: number, ahead: number, s: number, yaw: number, pitch = 0, roll = 0) => { g.t = t; g.yaw = yaw; g.pitch = pitch; g.roll = roll; g.u.w = s; g.mesh.position.set(x, y, zAt(t) - ahead); g.mesh.scale.setScalar(s); g.mesh.rotation.set(-pitch, yaw, roll, 'YXZ'); this.all.push(g); };
put(make(0, 0), 113, -20.5, 4.5, 25, 25, 0.62, 0.03, -0.05); put(make(1, 1), 115.6, 24, 3.0, 26, 28, -0.66, 0.0, 0.05); put(make(2, 2), 118.6, -11.5, 0.5, 24, 17.5, 0.50, 0.26, -0.10);
    if (this.hand) { /* a palm held out to her from below, and very close a hand that shelters her as one shelters a flame */ const a = make(3, 9), b = make(3, 9), c = make(3, 9); put(a, 111.4, 0, -30, 0, 22, Math.PI); this.palm = a; const turn = (g: Giant, y: THREE.Vector3, z: THREE.Vector3) => { const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z).normalize(), y, z); g.q = new THREE.Quaternion().setFromRotationMatrix(m); }; put(b, 113, 12.4, 4.6, 2.2, 17, 0); { const z = new THREE.Vector3(-0.20, 0.93, -0.30).normalize(), y = new THREE.Vector3(-0.92, -0.12, 0.36); y.addScaledVector(z, -y.dot(z)).normalize(); turn(b, y, z); } put(c, 116.7, -12.6, 6.5, 2.0, 15, 0); { const z = new THREE.Vector3(0.10, 0.90, 0.42).normalize(), y = new THREE.Vector3(0.95, -0.05, 0.30); y.addScaledVector(z, -y.dot(z)).normalize(); turn(c, y, z); } }
  }
  /** they were always there; one sees them when she comes near. Then they open their eyes */
  update(t: number, player: THREE.Vector3, dt: number, G: THREE.Vector4[]) {
    const on = t > T.calm - 0.6 && t < T.notice + 1; this.group.visible = on; G.forEach((q, i) => { const a = this.all[i]; if (a && on) q.set(a.mesh.position.x, a.mesh.position.y + (a.who === 9 ? 0.1 : 0.42) * a.u.w, a.mesh.position.z, a.u.w * (a.who === 9 ? 0.45 : 0.80)); else q.set(0, -1e5, 0, 1); }); if (!on) return; for (const g of this.all) { const d = player.z - g.mesh.position.z; if (g === this.palm) { /* it rises under her, carries her a little way, lets her go */ const up = smoother(109.3, 111.0, t) * (1 - smoother(112.7, 114.6, t)), away = smoother(112.6, 114.8, t), px = g.mesh.position.x, py = g.mesh.position.y, pz = g.mesh.position.z; const x = player.x * 0.82 + 0.9, y = lerp(player.y - 30, player.y - 4.4 + 0.35 * Math.sin(t * 1.7), up), z = player.z - 1.4 + 16 * away; const lag = dt > 0 && this.seen ? 1 - Math.exp(-dt / 0.35) : 1; const nx = px + (x - px) * lag, ny = this.seen && dt > 0 ? py + (y - py) * (1 - Math.exp(-dt / 0.12)) : y; g.mesh.position.set(nx, ny, z); if (dt > 0 && this.seen) g.del.set(nx - px, ny - py, z - pz); else g.del.set(0, 0, 0); this.seen = true; g.mesh.rotation.set(0.10 + 0.05 * Math.sin(t * 0.9) - 0.30 * away, Math.PI - 0.05, 0.05 * Math.sin(t * 0.7) + (player.x - nx) * 0.02, 'YXZ'); g.u.y = 0.62 * smooth(109.2, 110.4, t) * (1 - smooth(113.6, 114.8, t)); g.mesh.visible = up > 0.002; continue; } g.mesh.visible = d > (g.who === 9 ? -22 : -40) && d < 190; const near = smoother(105, 46, d); g.u.y = near * smooth(T.calm - 0.6, T.calm + 1.6, t); g.u.x = g.who === 2 ? 0.80 * smoother(74, 50, d) : g.who === 9 ? 0 : smoother(g.who ? 46 : 44, 21, d) * (g.who ? 0.56 : 0.60); /* their gaze goes with her */ const p = g.mesh.position, s = g.u.w; const dx = player.x - p.x, dy = player.y + 1 - (p.y + 0.48 * s), dz = Math.max(d, 2); const yaw = Math.atan2(dx, dz) - g.yaw, pit = Math.atan2(dy, Math.hypot(dx, dz)) - g.pitch; { /* the lids first, then the eyes, as if from very far away */ const k = dt > 0 ? 1 - Math.exp(-dt / 0.75) : 1, tx = clamp(yaw, -0.36, 0.36) * smooth(0.25, 0.75, g.u.x / 0.6), ty = clamp(pit, -0.16, 0.20); g.look.x += (tx - g.look.x) * k; g.look.y += (ty - g.look.y) * k; } const sw = Math.sin(t * 0.5 + g.who); if (g.q) { g.mesh.quaternion.copy(g.q); g.mesh.rotateX(0.05 * Math.sin(t * 0.6 + g.t)); } else g.mesh.rotation.set(-g.pitch - 0.012 * sw, g.yaw + (g.who === 9 ? 0 : 0.10 * smooth(60, 10, d) * Math.sign(yaw || 1)) + 0.012 * Math.sin(t * 0.37 + g.who * 2), g.roll, 'YXZ'); }
  }
}
void AXIS;
