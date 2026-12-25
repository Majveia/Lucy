import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial, gbufferMaterial } from '../../core/scene-kit';
import { loadBytes } from '../../core/bytes';
import { RAMPS, WHEEL, onFloor, rampAt } from './gen/plan';
import { NAVE_LIB, type NU } from './light';

/**
 * The company of the woken Nave: people in white handspun cotton, hooded, their veils trailing. They have been standing there in the dark all along;
 * the window finds them. Nothing on them shines: they take the colour of the light they step into, throw a shadow, and lie mirrored in the floor.
 * Bodies and cloth come simulated out of tools/nave/company.cpp: five dances of eight beats, every vertex in every sixty-fourth of the loop.
 */
const TW = 2048;
interface Pack { V: number; FR: number; rows: number; pieces: number[][]; free: Uint8Array; clips: { K: number; q: [number, number]; mean: Int16Array; co: Float32Array; at: number; n: number }[]; raw: Uint8Array; cloth: number }
function unpack(b: ArrayBuffer): Pack | null {
  const i = new Int32Array(b, 0, 5); if (i[0] !== 0x3243564e) return null; const [, C, V, FR, NP] = i; let o = 20; const pieces: number[][] = []; for (let k = 0; k < NP; k++, o += 20) pieces.push([...new Int32Array(b, o, 5)]); const free = new Uint8Array(b, o, V); o += (V + 3) & ~3; const clips: Pack['clips'] = [];
  for (let c = 0; c < C; c++) { const q = new Float32Array(b, o, 2), h = new Int32Array(b, o + 8, 2); o += 16; const mean = new Int16Array(b, o, V * 3); o += (V * 6 + 3) & ~3; const co = new Float32Array(b, o, h[0] * FR); o += h[0] * FR * 4; clips.push({ K: h[0], q: [q[0], q[1]], mean, co, at: o, n: h[1] }); o += (h[1] + 3) & ~3; }
  return { V, FR, rows: Math.ceil(V / TW), pieces, free, clips, raw: new Uint8Array(b), cloth: pieces.filter(p => p[0] > 1 && p[0] < 5).reduce((a, p) => Math.max(a, p[1] + p[2] * p[3]), 0) };
}

/** one of them. ring >= 0: walks round the wheel, s metres along its ring; ring < 0: stands free */
interface One { ring: number; s: number; x: number; y: number; z: number; yaw: number; clip: number; ahead: number; size: number; tone: number; /* what the rider does to it: pushed aside, turned after him */ ox: number; oz: number; ty: number; /* where it is now, and a frame ago */ px: number; pz: number; py: number; qx: number; qz: number }
const UP = { set() { /* only the height is wanted */ } };
const one = (x: number, z: number, clip: number, ahead: number, size: number, yaw: number, tone: number, ring = -1, s = 0): One => ({ ring, s, x, y: ring < 0 ? Math.max(0, rampAt(x, z, UP) - 0.03) : 0, z, yaw, clip, ahead, size, tone, ox: 0, oz: 0, ty: 0, px: x, pz: z, py: Math.PI + yaw, qx: x, qz: z });
/**
 * The wheel of people. Its rings are the rings of the window, laid on the floor by the light when it stands still: radius (1 = rim of the glass), metres from one to the
 * next, metres per beat (sign = which way round), waves of the canon that run round it, dance, look (0 to the pupil, 1 along the way, 2 to the window), half width between the piers
 */
type Ring = [r: number, gap: number, go: number, waves: number, clip: number, look: number, half: number];
const RINGS: Ring[] = [[0.335, 2.0, 0.26, 3, 5, 0, 20], [0.60, 2.0, -0.34, 5, 3, 1, 20], [0.845, 1.9, 0.40, 9, 4, 1, 9.4], [1.09, 1.9, -0.36, 11, 0, 0, 10.7]];
const TRACK = RINGS.map(([r, , , , , , half]) => { const n = 512, x = new Float32Array(n + 1), z = new Float32Array(n + 1), l = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { const p = onFloor(r, (i / n) * Math.PI * 2), t = p[0] / half; x[i] = p[0] / Math.pow(1 + t * t * t * t, 0.25); z[i] = p[1]; if (i) l[i] = l[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); } return { n, x, z, l, len: l[n] }; });
/** place and direction s metres along a ring */
function along(k: number, s: number, o: { x: number; z: number; tx: number; tz: number }) { const T = TRACK[k]; s -= Math.floor(s / T.len) * T.len; let a = 0, b = T.n; while (b - a > 1) { const m = (a + b) >> 1; if (T.l[m] <= s) a = m; else b = m; } const d = T.l[b] - T.l[a] || 1e-3, f = (s - T.l[a]) / d; o.x = T.x[a] + (T.x[b] - T.x[a]) * f; o.z = T.z[a] + (T.z[b] - T.z[a]) * f; o.tx = (T.x[b] - T.x[a]) / d; o.tz = (T.z[b] - T.z[a]) / d; }
const wreck = (x: number, z: number) => RAMPS.some(q => Math.abs(x - q.x) < q.w / 2 + 0.9 && z < q.z + 0.9 && z > q.z - q.l - 1.6);
/** composed for the views: x, z, dance, beats ahead, size, turn from the window, tone of the cloth */
const NEAR: [number, number, number, number, number, number, number][] = [[4.75, -77.9, 0, 2, 1.06, 0.25, 0.10], [6.4, -78.2, 0, 6, 1.08, -0.1, 0.30], [8.4, -77.0, 3, 4, 1.04, 0.15, 0.05], /* and the two next to whoever stands in the crowd */ [-0.95, -96.3, 0, 2.7, 1.06, 0.15, 0.12], [2.05, -96.8, 5, 5.9, 1.08, 1.22, 0.22]];
function company(density: number): One[] {
  const out: One[] = NEAR.map(q => one(...q)); let s = 7; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  RINGS.forEach(([, gap, , waves, clip], k) => { const L = TRACK[k].len, n = Math.round((L / gap) * density); for (let i = 0; i < n; i++) { const at = ((i + (r() - 0.5) * 0.34) / n) * L; if (r() < 0.05) continue; out.push(one(0, 0, r() < 0.14 ? 1 : r() < 0.12 ? 2 : clip, ((i / n) * waves * 8 + (r() - 0.5) * 0.9 + 80) % 8, 0.96 + 0.14 * r(), (r() - 0.5) * 0.5, r(), k, at)); } });
  /* those who have not stepped in yet: they stand between the door and the wheel, dark against it */
  const n = Math.round(30 * density); for (let i = 0; i < n; i++) { let best: [number, number] | null = null, bd = -1; for (let k = 0; k < 16; k++) { const x = (r() < 0.5 ? -1 : 1) * (1.8 + 8.6 * r()), z = -64 - 15 * r(); if (wreck(x, z)) continue; let d = 1e9; for (const o of out) if (o.ring < 0) d = Math.min(d, Math.hypot(o.x - x, (o.z - z) * 0.8)); if (d > bd) { bd = d; best = [x, z]; } } if (best) out.push(one(best[0], best[1], [0, 5, 2, 3, 1][Math.floor(r() * 4.4)], r() * 8, 0.97 + 0.13 * r(), (r() - 0.5) * 0.9, r())); }
  return out;
}

const VAT = /* glsl */ `
#ifndef VID
#define VID position.x
attribute vec2 aM;
#endif
attribute vec4 iP,iQ; uniform highp sampler2D tPos; uniform sampler2D tNor; uniform vec2 uBt; uniform vec3 uVat; /* vertices per row, rows per frame, frames */
ivec2 c_at(float f){ int id=int(VID+0.5), w=int(uVat.x); return ivec2(id%w,(int(iQ.x+0.5)*int(uVat.z)+int(f))*int(uVat.y)+id/w); }
vec3 c_turn(vec3 p){ float c=cos(iP.w), s=sin(iP.w); return vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c); }
void c_frame(float beat,out float a,out float b,out float t){ float f=fract((beat+iQ.y)*0.125)*uVat.z; a=min(floor(f),uVat.z-1.0); t=f-a; b=a+1.0>uVat.z-0.5?0.0:a+1.0; }
vec3 c_pos(float beat){ float a,b,t; c_frame(beat,a,b,t); vec3 p=mix(texelFetch(tPos,c_at(a),0).xyz,texelFetch(tPos,c_at(b),0).xyz,t); return iP.xyz+c_turn(p*vec3(1.0,1.05,1.0)*iQ.z); }
`;
const VERT = VAT + /* glsl */ `
attribute vec2 iV; /* where it stood a frame ago */
vec3 c_gust(vec3 p,float f){ vec3 d=p-uPlayer-vec3(0.0,0.8,0.0); float r2=dot(d,d), sp=length(uPlayerVel), g=min(sp,34.0)*exp(-r2*0.085)*f; return (uPlayerVel/(sp+1.0)*0.030+d/(sqrt(r2)+0.4)*0.012+vec3(0.0,0.006,0.0))*g*(0.8+0.2*sin(uTime*11.0+p.y*6.0+p.x*3.0)); }
varying vec3 vW,vN,vO; varying vec4 vU,vI;
void main(){ float a,b,t; c_frame(uBt.x,a,b,t); vW=c_pos(uBt.x); vO=c_pos(uBt.y); vec3 gu=c_gust(vW,aM.y); vW+=gu; vO+=gu+vec3(iV.x,0.0,iV.y); vec4 n0=texelFetch(tNor,c_at(a),0), n1=texelFetch(tNor,c_at(b),0), n=mix(n0,n1,t)*2.0-1.0; vN=c_turn(n.xyz); vU=vec4(position.yz,aM); vI=vec4(iQ.w,n.w,(vW.y-iP.y)/iQ.z,iQ.y+iP.x); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.0); }`;
const FRAG = NAVE_LIB + /* glsl */ `
varying vec3 vW,vN,vO; varying vec4 vU,vI; uniform highp mat4 uPrevVP;
/* the woven border of a holiday cloth: lines of gold thread and a row of lozenges. d = metres from the edge, a = metres along it */
float c_hem(float d,float a,float px){ float w=0.0035+px; float l=max(max(1.0-smoothstep(0.004,0.004+w,abs(d-0.016)),1.0-smoothstep(0.003,0.003+w,abs(d-0.028))),max(1.0-smoothstep(0.004,0.004+w,abs(d-0.118)),1.0-smoothstep(0.003,0.003+w,abs(d-0.106)))); vec2 q=vec2(abs(fract(a/0.074)-0.5)*0.074,abs(d-0.067)); float z=q.x*0.9+q.y; l=max(l,1.0-smoothstep(0.0,w,abs(z-0.026)-0.006)); l=max(l,1.0-smoothstep(0.0,w,z-0.009)); return l*step(d,0.14); }
void main(){
  vec3 V=uCam-vW; float dist=length(V); V/=dist; vec3 N=normalize(vN+1e-6); float side=dot(N,V)<0.0?-1.0:1.0; N*=side; float cav=smoothstep(0.04,0.80,-vI.y*side*1.5); int m=int(vU.z+0.5); float fly=vU.w, tone=vI.x, px=dist*0.0012, near=1.0-smoothstep(5.0,13.0,dist);
  bool cloth=m>=2&&m<=4; vec2 uv=vU.xy; vec3 alb; float ro=0.72, me=0.0, thin=0.0; vec4 n2_=vec4(0.5);
  if(m==0||m==5){ alb=mix(vec3(0.150,0.080,0.050),vec3(0.240,0.135,0.082),fract(tone*7.3)); ro=0.38; if(m==5&&dist<16.0){ float ph=(vU.x-0.25)*6.2832; ph-=floor(ph/6.2832+0.5)*6.2832; float fa=ph-0.45*sin(ph), fs=sin(fa), y=-cos(3.14159*vU.y), as=abs(fs); if(abs(fa)<1.4){ float lid=(1.0-smoothstep(0.012,0.030,abs(y+0.015+0.25*(as-0.37)*(as-0.37))))*smoothstep(0.19,0.24,as)*smoothstep(0.54,0.48,as), br=(1.0-smoothstep(0.012,0.034,abs(y-0.185+0.35*(as-0.34)*(as-0.34))))*smoothstep(0.13,0.2,as)*smoothstep(0.62,0.5,as), lip=smoothstep(0.26,0.20,as)*smoothstep(0.10,0.06,abs(y+0.485)); alb*=1.0-0.75*max(lid,br*0.8); alb=mix(alb,vec3(0.17,0.052,0.046),lip*0.75); alb*=1.0-0.6*lip*(1.0-smoothstep(0.006,0.018,abs(y+0.488))); } } }
  else { /* undyed cotton, now and then a cloth that has seen indigo or madder */
    alb=mix(vec3(0.60,0.565,0.50),vec3(0.46,0.40,0.32),fract(tone*3.7)); if(tone>0.76) alb=vec3(0.050,0.070,0.150); else if(tone>0.66) alb=vec3(0.235,0.045,0.034); if(m==1) alb*=0.62; vec2 sz=m==2?vec2(3.4,1.0):(m==3?vec2(0.6,0.7):vec2(1.0,2.6)); vec2 q=uv*sz; vec4 n1=texture(tNoise2,q*0.9+tone*3.1), n2=texture(tNoise2,q*vec2(9.0,2.3)+tone); n2_=n2; alb*=0.74+0.52*n1.r; alb*=1.0-0.30*smoothstep(0.55,0.85,n1.g)*smoothstep(0.55,0.05,vI.z); /* the hem has swept many floors */
    if(near>0.01){ vec2 th=q*vec2(420.0,420.0); vec3 up=normalize(cross(N,vec3(0.31,0.05,0.95))+1e-4), si=cross(up,N); N=normalize(N+(si*(n2.r-0.5)+up*(n2.b-0.5))*0.34*near); alb*=1.0-0.16*near*(0.5+0.5*sin(th.x))*(0.5+0.5*sin(th.y))*smoothstep(0.0022,0.0006,px); }
    float d=9.0,a=0.0; if(m==2){ d=(1.0-uv.y)*1.0; a=uv.x*3.4; } else if(m==3){ d=(1.0-uv.y)*0.72; a=uv.x*0.6; } else if(m==4){ d=(1.0-uv.y)*2.5; a=uv.x*1.1; float e=min(uv.x,1.0-uv.x)*1.05+0.012; if(e<d){ d=e*2.6; a=uv.y*2.5; } } float h=(m==1?0.0:c_hem(d,a,px*1.4))*(1.0-smoothstep(12.0,30.0,dist)); h*=0.55+0.45*n2.g; alb=mix(alb,vec3(0.95,0.60,0.20),h); me=h*0.85; ro=mix(ro,0.36,h);
    thin=cloth?mix(0.05,1.0,smoothstep(0.08,0.62,fly))*(1.0-0.7*h)*(1.0-0.25*cav):0.0; }
  alb*=1.0-0.20*cav;
  float nv=max(dot(N,V),0.02); thin*=mix(1.0,0.30,smoothstep(0.25,0.95,nv)); vec3 col=vec3(0.0), amb=vec3(0.0); vec3 L=normalize(uStar.xyz-vW); float nl=dot(N,L);
  { vec3 s=n_star(vW,0.03); if(s.r+s.g+s.b>0.0005) s*=n_castb(vW,1.5); float g=pow(1.0-nv,mix(3.0,1.7,smoothstep(12.0,55.0,dist)));
    vec3 a=alb*(1.0-me)/L_PI*max(nl*0.84+0.16,0.0)*s*0.80; /* cloth scatters: it never goes black between front and back light */
    /* light that comes through: the thread keeps the deep half of the colour, every fold is a second and a third layer */
    a+=alb*mix(vec3(1.0),alb*1.5,0.55)/L_PI*(thin*(0.45+1.1*n2_.r)*(1.0-0.55*cav)+(cloth?mix(0.045,0.17,smoothstep(8.0,24.0,dist)):0.0))*pow(clamp(0.20-nl*0.86,0.0,1.0),mix(1.9,0.8,smoothstep(8.0,24.0,dist)))*s*mix(2.1,1.45,smoothstep(8.0,24.0,dist)); /* near by one sees the body, dark inside the bright cloth */
    a+=l_brdf(N,V,L,mix(vec3(0.04),alb,me),max(ro,0.30),me)*s*(cloth||m==1?0.65:1.5)*smoothstep(-0.10,0.06,nl);
    /* the nap of the cloth and the down on the skin catch it along every edge */
    a+=(alb*0.55+0.05)*g*smoothstep(-0.95,0.10,nl)*s*0.50+(alb*0.6+0.12)*pow(1.0-nv,8.0)*smoothstep(-0.6,0.2,nl)*s*1.3; col+=a/(1.0+l_max3(a)*0.62); }
  { float nr=dot(N,normalize(vec3(0.0,N_RY,N_ZG)-vW)); /* outside the picture they are cut out of the dark: the lit floor under them, and the window along one edge */ amb=alb*(1.0-me)/L_PI*(n_glow(vW,N)*0.065*(0.30+0.70*smoothstep(1.3,0.1,vI.z))+uRoseGlow*0.006*max(nr,0.0))*(1.0-0.6*cav)+(alb*0.5+0.08)*vec3(1.0,0.80,0.72)*uRoseGlow*(0.10*pow(1.0-nv,mix(5.0,2.0,smoothstep(8.0,45.0,dist)))+0.16*pow(1.0-nv,12.0))*smoothstep(-0.45,0.25,nr); } col+=amb;
  { vec3 l=uPlayer+vec3(0.0,1.1,0.0)-vW; float r2=dot(l,l), k=clamp(1.0-r2/(uRiderLight.w*uRiderLight.w),0.0,1.0); if(k>0.0) col+=alb/L_PI*max(dot(N,l/sqrt(r2+1e-4))*0.7+0.3,0.0)*uRiderLight.rgb*(k*k/(r2+0.6))*2.0; }
  col+=alb*vec3(1.0,0.62,0.26)*l_pulse(vW,34.0,1.3)*0.6;
  lucyOut(col,clamp(l_luma(amb)/max(l_luma(col),1e-5),0.0,1.0),N,alb,ro,me); { vec4 a=uPrevVP*vec4(vW,1.0), b=uPrevVP*vec4(vO,1.0); gNrmVel.zw=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }
}`;

/* the night is cold: every four beats a breath leaves the hood, hangs there and is only seen where the light goes through it */
const BREATH_V = `#define VID uHead\nuniform float uHead;` + NAVE_LIB + VAT + /* glsl */ `varying vec2 vP; varying vec4 vC; void main(){ float k=position.z, b=uBt.x+iQ.y, ph=fract(b*0.25+k*0.5+iQ.w), age=ph*4.0, sec=age*0.508; vec3 fw=c_turn(vec3(0.0,0.0,1.0)); vec3 p=c_pos(uBt.x-age)+fw*(0.06+0.34*(1.0-exp(-sec*2.2)))+vec3(0.03*sin(iQ.w*40.0+sec*2.0),0.05*sec*sec+0.02*sec,0.0); float r=0.035+0.20*(1.0-exp(-sec*1.3)); vec3 V=normalize(uCam-p), S=normalize(uStar.xyz-p); float d=distance(uCam,p); vec3 rt=vec3(viewMatrix[0].x,viewMatrix[1].x,viewMatrix[2].x), up=vec3(viewMatrix[0].y,viewMatrix[1].y,viewMatrix[2].y); float a=smoothstep(0.0,0.18,sec)*exp(-sec*1.5)*(1.0-smoothstep(9.0,15.0,d))*smoothstep(0.7,1.3,d); vC=vec4(n_star(p,0.10)*n_castb(p,1.5)*l_hg(dot(-V,S),0.62)*a+uRoseGlow*a*0.0015,iQ.w+k); vP=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(p+(rt*position.x+up*position.y)*r,1.0); }`;
const BREATH_F = /* glsl */ `varying vec2 vP; varying vec4 vC; void main(){ float l=dot(vP,vP); if(l>1.0) discard; float n=texture(tNoise2,vP*0.16+vC.w*3.1+vec2(0.0,-uTime*0.02)).r, m=texture(tNoise2,vP*0.45+vC.w*1.7).g; float a=pow(1.0-l,1.5)*smoothstep(0.28,0.85,n*0.65+m*0.45); gl_FragColor=vec4(vC.rgb*a*0.55,1.0); }`;

type Set_ = { g: THREE.InstancedBufferGeometry; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; v: THREE.InstancedBufferAttribute; n: number };
export class Company {
  readonly group = new THREE.Group(); readonly mirrorGroup = new THREE.Group(); /** coarse figures for the shadow map */ readonly shadow: THREE.BufferGeometry[] = [];
  readonly uni = { tPos: { value: null as THREE.Texture | null }, tNor: { value: null as THREE.Texture | null }, uBt: { value: new THREE.Vector2() }, uVat: { value: new THREE.Vector3(TW, 1, 64) } };
  static readonly GLSL = VAT;
  private P: Pack | null = null; private work: Generator<void> | null = null; private main: Set_[] = []; private aux: Set_[] = []; private spots: One[] = []; private at = { x: 0, z: 0, tx: 0, tz: 0 }; private fr = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private ball = new THREE.Sphere(); private own: { dispose(): void }[] = []; private beats = 0;
  constructor(private ctx: Ctx, private U: NU) { this.group.name = 'company'; this.mirrorGroup.name = 'company-mirror'; this.group.visible = this.mirrorGroup.visible = false; }
  get ready() { return !!this.uni.tPos.value; }
  private breath: { g: THREE.InstancedBufferGeometry; p: THREE.InstancedBufferAttribute; q: THREE.InstancedBufferAttribute; m: THREE.Mesh } | null = null; private head = { value: 0 };
  async build(scene: THREE.Scene, fx: THREE.Scene) {
    try { this.P = unpack(await loadBytes(this.ctx.base + 'nave/company.bin')); } catch { this.P = null; } const P = this.P; if (!P) return; const lv = this.ctx.quality.level; this.spots = company(lv >= 3 ? 1 : lv >= 1 ? 0.6 : 0.36); this.uni.uVat.value.set(TW, P.rows, P.FR);
    const pos = new Float32Array(P.V * 3), am = new Uint8Array(P.V * 4); for (const [mat, off, nu, nv, closed] of P.pieces) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = off + j * nu + i; pos.set([v, i / (closed ? nu : nu - 1), j / (nv - 1)], v * 3); am[v * 4] = mat; am[v * 4 + 1] = P.free[v]; }
    const idx = (step: number, fingers: boolean) => { const I: number[] = []; for (const [mat, off, nu, nv, closed] of P.pieces) { const cloth = mat > 1 && mat < 5; const tiny = nu === 6; if ((tiny && !fingers) || (step > 4 && mat === 0 && nu === 8 && nv === 9)) continue; const cap = step > 4 ? 4 : 2; let s = cloth ? step : tiny ? 1 : Math.min(step, nu <= 8 ? 2 : cap); while (s > 1 && (nu - (closed ? 0 : 1)) % s) s >>= 1; let t = cloth ? step : tiny ? 1 : Math.min(step, cap); while (t > 1 && (nv - 1) % t) t >>= 1; for (let j = 0; j + t < nv; j += t) for (let i = 0; i < (closed ? nu : nu - 1); i += s) { const a = off + j * nu + i, b = off + j * nu + ((i + s) % nu), c = a + t * nu, d = b + t * nu; I.push(a, b, c, b, d, c); } } return new THREE.BufferAttribute(new Uint16Array(I), 1); };
    const ap = new THREE.BufferAttribute(pos, 3), a2 = new THREE.BufferAttribute(new Float32Array(P.V * 2), 2); for (let v = 0; v < P.V; v++) a2.setXY(v, am[v * 4], am[v * 4 + 1] / 255);
    const set = (I: THREE.BufferAttribute): Set_ => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', ap); g.setAttribute('aM', a2); g.setIndex(I); const n = this.spots.length, p = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), q = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), v = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); for (const a of [p, q, v]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', p); g.setAttribute('iQ', q); g.setAttribute('iV', v); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); this.own.push(g); return { g, p, q, v, n: 0 }; };
    const L0 = idx(1, true), L1 = idx(2, true), L2 = idx(4, false), L3 = idx(8, false); this.main = [set(L0), set(L1), set(L2), set(L3)]; this.aux = [set(L1), set(L2), set(L3)]; for (const a of this.aux) this.shadow.push(a.g);
    const mat = gbufferMaterial(this.ctx.U, { name: 'nave-company', side: THREE.DoubleSide, uniforms: { ...this.U, ...this.uni, uPrevVP: (this.ctx.U as any).uPrevViewProj } as any, vertex: VERT, fragment: FRAG }); this.own.push(mat); const put = (s: Set_, to: THREE.Group) => { const m = new THREE.Mesh(s.g, mat); m.frustumCulled = false; m.name = 'dancers'; to.add(m); }; this.main.forEach(s => put(s, this.group)); this.aux.forEach(s => put(s, this.mirrorGroup)); scene.add(this.group, this.mirrorGroup); this.work = this.decode();
    { const h = P.pieces.find(p => p[0] === 5)!; this.head.value = h[1] + Math.round((h[3] - 1) * 0.335) * h[2] + Math.round(h[2] / 4); const g = new THREE.InstancedBufferGeometry(), V: number[] = [], I: number[] = []; for (const k of [0, 1]) { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) V.push(x, y, k); I.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(V, 3)); g.setIndex(I); const p = new THREE.InstancedBufferAttribute(new Float32Array(48 * 4), 4), q = new THREE.InstancedBufferAttribute(new Float32Array(48 * 4), 4); p.setUsage(THREE.DynamicDrawUsage); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', p); g.setAttribute('iQ', q); g.instanceCount = 0; const bm = fxMaterial(this.ctx.U, { name: 'nave-breath', uniforms: { ...this.U, ...this.uni, uHead: this.head } as any, vertex: BREATH_V, fragment: BREATH_F, blend: 'add' }); const m = new THREE.Mesh(g, bm); m.frustumCulled = false; m.visible = false; m.renderOrder = 4; m.name = 'breath'; fx.add(m); this.breath = { g, p, q, m }; this.own.push(g, bm); }
  }
  /** movements back into places, one frame of one dance at a time, so that the evening never stutters */
  private *decode(): Generator<void> {
    const P = this.P!, { V, FR, rows, cloth } = P, H = P.clips.length * FR * rows, pt = new Uint16Array(TW * H * 4), nt = new Uint8Array(TW * H * 4), half = THREE.DataUtils.toHalfFloat; const nb = [0, 1, 2, 3].map(() => new Int32Array(V)); for (const [, off, nu, nv, closed] of P.pieces) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = off + j * nu + i; nb[0][v] = off + j * nu + (closed ? (i + nu - 1) % nu : Math.max(0, i - 1)); nb[1][v] = off + j * nu + (closed ? (i + 1) % nu : Math.min(nu - 1, i + 1)); nb[2][v] = off + Math.max(0, j - 1) * nu + i; nb[3][v] = off + Math.min(nv - 1, j + 1) * nu + i; }
    const Y = new Float32Array(V * 3), X = new Float32Array(V * 3), M = new Float32Array(V * 3); for (let c = 0; c < P.clips.length; c++) {
      const C = P.clips[c], B: Float32Array[] = []; let o = C.at; for (let k = 0; k < C.K; k++) { const b = new Float32Array(V * 3); for (let a = 0; a < 3; a++) { let last = 0; for (let v = 0; v < V; v++) { let z = 0, s = 0, e = 0; do { e = P.raw[o++]; z |= (e & 127) << s; s += 7; } while (e & 128); if (v === cloth) last = 0; last += (z >>> 1) ^ -(z & 1); b[v * 3 + a] = last * C.q[v < cloth ? 0 : 1]; } } B.push(b); if (k % 8 === 7) yield; } for (let i = 0; i < V * 3; i++) M[i] = C.mean[i] / 8192;
      for (let f = 0; f < FR; f++) { X.set(M); for (let k = 0; k < C.K; k++) { const w = C.co[k * FR + f], b = B[k]; if (Math.abs(w) < 0.004) continue; for (let i = 0; i < V * 3; i++) X[i] += w * b[i]; } for (let pass = 0; pass < 2; pass++) { Y.set(X); for (let v = 0; v < cloth; v++) { const i = v * 3, a = nb[0][v] * 3, b = nb[1][v] * 3, e = nb[2][v] * 3, g = nb[3][v] * 3; for (let q = 0; q < 3; q++) X[i + q] = Y[i + q] * 0.44 + 0.14 * (Y[a + q] + Y[b + q] + Y[e + q] + Y[g + q]); } }
        const at = (c * FR + f) * rows * TW * 4;
        for (let v = 0; v < V; v++) { const i0 = nb[0][v] * 3, i1 = nb[1][v] * 3, j0 = nb[2][v] * 3, j1 = nb[3][v] * 3, i = v * 3; const ax = X[i1] - X[i0], ay = X[i1 + 1] - X[i0 + 1], az = X[i1 + 2] - X[i0 + 2], bx = X[j1] - X[j0], by = X[j1 + 1] - X[j0 + 1], bz = X[j1 + 2] - X[j0 + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9); nx *= l; ny *= l; nz *= l; const h = ((X[i0] + X[i1] + X[j0] + X[j1]) * 0.25 - X[i]) * nx + ((X[i0 + 1] + X[i1 + 1] + X[j0 + 1] + X[j1 + 1]) * 0.25 - X[i + 1]) * ny + ((X[i0 + 2] + X[i1 + 2] + X[j0 + 2] + X[j1 + 2]) * 0.25 - X[i + 2]) * nz;
          const q = at + v * 4; pt[q] = half(X[i]); pt[q + 1] = half(X[i + 1]); pt[q + 2] = half(X[i + 2]); nt[q] = nx * 127 + 128; nt[q + 1] = ny * 127 + 128; nt[q + 2] = nz * 127 + 128; nt[q + 3] = Math.min(255, Math.max(0, 128 - (h / Math.sqrt(ax * ax + ay * ay + az * az + 1e-9)) * 500)); } yield; } }
    const tex = (d: any, type: THREE.TextureDataType) => { const t = new THREE.DataTexture(d, TW, H, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; this.own.push(t); return t; }; this.uni.tPos.value = tex(pt, THREE.HalfFloatType); this.uni.tNor.value = tex(nt, THREE.UnsignedByteType); this.P = null;
  }
  /** k = awakening. The work of unpacking is spread over the evening; if the light is about to come it is finished at once */
  update(k: number, beats: number, cut: boolean, dt: number) {
    if (this.work) { const all = k > 0.27, t0 = performance.now(); while (!this.work.next().done) if (!all && performance.now() - t0 > (k > 0.01 ? 5 : 1.6)) break; if (this.ready) this.work = null; }
    const jump = cut || Math.abs(beats - this.beats) > 0.5; this.uni.uBt.value.set(beats, jump ? beats : this.beats); this.beats = beats; this.group.visible = this.ready && k > 0.28; if (this.breath && !this.group.visible) this.breath.m.visible = false; if (!this.group.visible) return;
    // everyone takes one step on every beat. Whoever the rider passes turns after him and makes room
    const ph = beats - Math.floor(beats), f = Math.min(1, Math.max(0, (ph - 0.12) / 0.8)), step = Math.floor(beats) + f * f * (3 - 2 * f), at = this.at, P = this.ctx.player, R = P?.pos, vx = P?.vel?.x ?? 0, vz = P?.vel?.z ?? 0, sp = Math.hypot(vx, vz), low = !!R && R.y < 4;
    for (const o of this.spots) {
      let x = o.x, z = o.z, yaw = Math.PI + o.yaw; if (o.ring >= 0) { const g = RINGS[o.ring]; along(o.ring, o.s + g[2] * step, at); x = at.x; z = at.z; const d = Math.sign(g[2]); yaw = (g[5] === 0 ? Math.atan2(-x, WHEEL.z - z) : g[5] === 1 ? Math.atan2(at.tx * d, at.tz * d) : Math.PI) + o.yaw; }
      let ty = 0, ox = 0, oz = 0; if (low) { const dx = x - R!.x, dz = z - R!.z, d = Math.hypot(dx, dz); if (d < 9) { const w = 1 - Math.min(1, Math.max(0, (d - 3.5) / 5.5)); let a = Math.atan2(-dx, -dz) - yaw; a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2; ty = a * w * 0.85; if (d < 3.4) { let nx = dx, nz = dz; if (sp > 2) { const q = (dx * vz - dz * vx) / (sp * sp); nx = vz * (q || 0.01); nz = -vx * (q || 0.01); } const l = Math.hypot(nx, nz) || 1, m = (3.4 - d) * 0.62; ox = (nx / l) * m; oz = (nz / l) * m; } } }
      const e = 1 - Math.exp(-dt * 7), e2 = 1 - Math.exp(-dt * (Math.abs(ox) + Math.abs(oz) > 0.01 ? 9 : 1.3)), e3 = 1 - Math.exp(-dt * (ty !== 0 ? 5 : 0.9)); void e; o.ox += (ox - o.ox) * e2; o.oz += (oz - o.oz) * e2; o.ty += (ty - o.ty) * e3; if (cut) o.ox = o.oz = o.ty = 0;
      o.qx = o.px; o.qz = o.pz; o.px = x + o.ox; o.pz = z + o.oz; o.py = yaw + o.ty; if (jump || Math.hypot(o.px - o.qx, o.pz - o.qz) > 1) { o.qx = o.px; o.qz = o.pz; }
    }
  }
  /** level of detail for the eye; the mirror and the shadow map take the coarse figures */
  cull(cam: THREE.PerspectiveCamera, k: number) {
    if (!this.group.visible) return; this.fr.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as any).reversedDepth); for (const s of [...this.main, ...this.aux]) s.n = 0; const c = cam.position; const add = (s: Set_, o: One) => { const n = s.n++, i = n * 4, p = s.p.array, q = s.q.array, v = s.v.array; p[i] = o.px; p[i + 1] = o.y; p[i + 2] = o.pz; p[i + 3] = o.py; q[i] = o.clip; q[i + 1] = o.ahead; q[i + 2] = o.size; q[i + 3] = o.tone; v[n * 2] = o.qx - o.px; v[n * 2 + 1] = o.qz - o.pz; };
    for (const o of this.spots) { if (o.ring >= 0 && wreck(o.px, o.pz)) continue; const d = Math.hypot(o.px - c.x, c.y - 1, o.pz - c.z) / k; add(this.aux[d < 14 ? 0 : d < 34 ? 1 : 2], o); this.ball.center.set(o.px, o.y + 1.1, o.pz); this.ball.radius = 2.1; if (this.fr.intersectsSphere(this.ball)) add(this.main[d < 11 ? 0 : d < 26 ? 1 : d < 52 ? 2 : 3], o); }
    { const b = this.breath!, near = this.main[0], mid = this.main[1]; let n = 0; for (const s of [near, mid]) for (let i = 0; i < s.n && n < 48; i++, n++) { (b.p.array as Float32Array).set((s.p.array as Float32Array).subarray(i * 4, i * 4 + 4), n * 4); (b.q.array as Float32Array).set((s.q.array as Float32Array).subarray(i * 4, i * 4 + 4), n * 4); } b.g.instanceCount = n; b.p.needsUpdate = b.q.needsUpdate = true; b.m.visible = n > 0 && this.group.visible; }
    for (const s of [...this.main, ...this.aux]) { s.g.instanceCount = s.n; s.p.needsUpdate = s.q.needsUpdate = s.v.needsUpdate = true; }
  }
  mirror(on: boolean) { const v = this.group.visible || this.mirrorGroup.visible; this.mirrorGroup.visible = on && v; this.group.visible = !on && v; }
  dispose() { this.own.forEach(o => o.dispose()); }
}
