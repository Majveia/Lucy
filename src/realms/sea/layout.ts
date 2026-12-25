import * as THREE from 'three';

/**
 * The map of the Mirror Sea. Everything is laid out along one axis: `a` metres towards the moon, `c` metres to its right.
 *   0 spawn · 230-470 the drowned nave · 560 the rose · 600-1000 the leaping swells · 1050-1600 the canyon of water
 *   1700 the wall of the storm · 2250 the eye, where the pod sleeps upright
 * The sea's large shape (`seaAmp`, `seaCanyon`) exists twice, here and in GLSL below, and must stay identical.
 */
export const RAD = Math.PI / 180;
export const MOON = { az: 8.5 * RAD, el: 7 * RAD, r: 8.2 * RAD };
export const FX = Math.sin(MOON.az), FZ = -Math.cos(MOON.az), RX = Math.cos(MOON.az), RZ = Math.sin(MOON.az);
export const at = (a: number, c: number, y = 0) => new THREE.Vector3(FX * a + RX * c, y, FZ * a + RZ * c);
export const arr = (a: number, c: number, y = 0): [number, number, number] => at(a, c, y).toArray() as any;
export const HEART_A = 2250, HEART = at(HEART_A, 0, 1.4);
export const CAN0 = 1040, CAN1 = 1600;

/** live state of the sea shared by CPU and GPU: x front radius of the glass, y its width, z swell left on it, w chop left on it */
export const glass = new THREE.Vector4(0, 60, 0.05, 0.02);
/** x dome over the rising back, y radius of the ring wave, z its height, w its width */
export const rise = new THREE.Vector4(0, 0, 0, 38); const EC = Math.cos(20 * RAD), ES = Math.sin(20 * RAD); export const AXIS = { x: FX * EC + RX * ES, z: FZ * EC + RZ * ES };
/** rings from her breathing: height, wave number, frequency */
export const ring = new THREE.Vector4(0, Math.PI * 2 / 82, Math.sqrt(9.81 * Math.PI * 2 / 82), 0);
/** the swell she sends to him: direction xz, half length of its peak, share of its height that runs all around her. A ring (`rise` y z w) steeper in front than behind */
export const swell = new THREE.Vector4(0, 1, 44, 1);
/** the calm he brings: centre xz, radius, strength. Inside it the wind is gone; a long breath of swell stays, and the glass */
export const calm = new THREE.Vector4(0, 0, 0, 0);
/** rings on the glass. A: centre xz, birth, height; B: wave number, speed, length of the train, width of its front. He rides them: `seaRings` exists here and in GLSL and must stay identical */
export const NRG = 6, RGA = Array.from({ length: NRG }, () => new THREE.Vector4(0, 0, -1e4, 0)), RGB = Array.from({ length: NRG }, () => new THREE.Vector4(0.28, 24, 46, 5));
const rg = { y: 0, x: 0, z: 0 };
/** height and slope of all rings at a rest position */
export function seaRings(x: number, z: number, t: number) {
  rg.y = rg.x = rg.z = 0; for (let i = 0; i < NRG; i++) { const A = RGA[i]; if (A.w === 0) continue; const s = t - A.z; if (s <= 0) continue; const B = RGB[i], dx = x - A.x, dz = z - A.y, r = Math.hypot(dx, dz), r0 = 4 * B.w, F = r0 + B.y * s, q = r - F, L = B.z * (1 + 0.05 * s); if (q > 3 * B.w || q < -2.6 * L || F > 950) continue;
    const k = B.x / (1 + 0.03 * s); let h: number, d: number; if (q > 0) { h = Math.exp(-(q / B.w) * (q / B.w)); d = -2 * q / (B.w * B.w) * h; } else { const e = Math.exp(-(q / L) * (q / L)), f = k * q * (1 - 0.35 * q / L), c = Math.cos(f); h = e * c; d = e * (-2 * q / (L * L) * c - k * (1 - 0.7 * q / L) * Math.sin(f)); }
    const a = A.w * (1 - Math.exp(-s * 2.2)) / Math.sqrt(1 + r / 26) * (1 - ss(500, 950, F)), g = r * r / (r * r + r0 * r0), gd = 2 * r * r0 * r0 / ((r * r + r0 * r0) * (r * r + r0 * r0)), v = a * (d * g + h * gd) / Math.max(r, 1e-3); rg.y += a * g * h; rg.x += v * dx; rg.z += v * dz; } return rg;
}
export function seaRise(x: number, z: number, t = 0): number { if (!rise.x && !rise.z && !ring.x) return 0; const dx = x - HEART.x, dz = z - HEART.z, al = (dx * AXIS.x + dz * AXIS.z - 60) / 190, cr = (dx * -AXIS.z + dz * AXIS.x) / 105; let y = rise.x * Math.exp(-al * al - cr * cr); const d = Math.hypot(dx, dz); if (rise.z) { const q = (d - rise.y) / (rise.w * (d > rise.y ? 0.84 : 1.3)), k = (dx * swell.y - dz * swell.x) / swell.z; y += rise.z * Math.exp(-q * q) * (swell.w + (1 - swell.w) * (dx * swell.x + dz * swell.y > 0 ? Math.exp(-k * k) : 0)); } if (ring.x) y += ring.x * Math.cos(ring.y * d - ring.z * t) * Math.exp(-d / 560) * ss(70, 150, d); return y; }
export const layoutUniforms = { uRise: { value: rise }, uSwl: { value: swell }, uRing: { value: ring }, uAx: { value: new THREE.Vector4(FX, FZ, RX, RZ) }, uHeartP: { value: new THREE.Vector4(HEART.x, HEART.z, HEART_A, 0) }, uGlass: { value: glass }, uCalm: { value: calm }, uRgA: { value: RGA }, uRgB: { value: RGB } };

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const calmAt = (x: number, z: number) => calm.w * (1 - ss(calm.z * 0.5, calm.z, Math.hypot(x - calm.x, z - calm.y)));
export function seaAmp(x: number, z: number): number {
  const a = x * FX + z * FZ, c = x * RX + z * RZ, dh = Math.hypot(x - HEART.x, z - HEART.z); const eye = ss(210, 470, dh); let q = (dh - 570) / 180; const storm = Math.exp(-q * q); q = (a - 820) / 210; const leap = Math.exp(-q * q);
  const can = ss(960, 1080, a) * (1 - ss(1540, 1660, a)) * (1 - ss(90, 190, Math.abs(c))); const w = calmAt(x, z), s = (0.78 + (0.11 - 0.78) * w + (0.8 - 0.14 * w) * leap + (1.15 - 0.25 * w) * storm) * eye * (1 - 0.86 * can); const g = 1 - ss(glass.x - glass.y, glass.x, dh); return s + (glass.z - s) * g;
}
export function seaChop(x: number, z: number): number { const dh = Math.hypot(x - HEART.x, z - HEART.z); let s = 0.10 + 0.9 * ss(210, 470, dh); const q = (dh - 570) / 180; s += (CHOP0 - s) * calmAt(x, z) * (1 - 0.85 * Math.exp(-q * q)); const g = 1 - ss(glass.x - glass.y, glass.x, dh); return s + (glass.w - s) * g; }
/** what is left of the small waves when the wind has died */ const CHOP0 = 0.026;
/** walls of standing water; writes dx, dy, dz */
export function seaCanyon(x: number, z: number, t: number, o: { x: number; y: number; z: number }) {
  const a = x * FX + z * FZ; const w = ss(CAN0, 1200, a) * (1 - ss(1470, CAN1, a)); o.x = o.y = o.z = 0; if (w <= 0) return; const c = x * RX + z * RZ - 7 * Math.sin((a - CAN0) * 0.0105); const r = Math.abs(c); const k = (r - 33) / (r < 33 ? 15 : 52);
  const f = (ss(5, 27, r) * 1) / (1 + k * k); const open = 1 - ss(glass.x - glass.y, glass.x, HEART_A - a); const H = 22 * w * (0.88 + 0.12 * Math.sin(a * 0.019 + t * 0.31)) * (1 - 0.72 * open); const f2 = f * f, lip = -Math.sign(c) * 6.5 * w * f2 * f2 * (1 - open); o.y = H * f; o.x = RX * lip; o.z = RZ * lip;
}

export const LAYOUT_GLSL = /* glsl */ `
uniform vec4 uAx,uHeartP,uGlass,uCalm;
float seaGlassK(float dh){ return 1.0-smoothstep(uGlass.x-uGlass.y,uGlass.x,dh); }
float seaCalm(vec2 p){ return uCalm.w*(1.0-smoothstep(uCalm.z*0.5,uCalm.z,distance(p,uCalm.xy))); }
/* x swell gain, y chop gain */
vec2 seaAmp(vec2 p){ float a=dot(p,uAx.xy), c=dot(p,uAx.zw), dh=distance(p,uHeartP.xy); float eye=smoothstep(210.0,470.0,dh); float storm=exp(-l_sq((dh-570.0)/180.0)), leap=exp(-l_sq((a-820.0)/210.0));
  float can=smoothstep(960.0,1080.0,a)*(1.0-smoothstep(1540.0,1660.0,a))*(1.0-smoothstep(90.0,190.0,abs(c))); float w=seaCalm(p), s=(mix(0.78,0.11,w)+(0.8-0.14*w)*leap+(1.15-0.25*w)*storm)*eye*(1.0-0.86*can), h=0.10+0.9*eye; h=mix(h,0.026,w*(1.0-0.85*storm)); float g=seaGlassK(dh); return mix(vec2(s,h),uGlass.zw,g); }
uniform vec4 uRise,uRing,uSwl;
float seaSwell(vec2 d, float r){ float k=(d.x*uSwl.y-d.y*uSwl.x)/uSwl.z; return uRise.z*exp(-l_sq((r-uRise.y)/(uRise.w*(r>uRise.y?0.84:1.3))))*(uSwl.w+(1.0-uSwl.w)*(dot(d,uSwl.xy)>0.0?exp(-k*k):0.0)); }
float seaRise(vec2 p){ vec2 d=p-uHeartP.xy, e=uAx.xy*0.9396926+uAx.zw*0.3420201; float al=(dot(d,e)-60.0)/190.0, cr=dot(d,vec2(-e.y,e.x))/105.0; float r=length(d); return uRise.x*exp(-al*al-cr*cr)+(uRise.z>0.001?seaSwell(d,r):0.0)+uRing.x*cos(uRing.y*r-uRing.z*uTime)*exp(-r/560.0)*smoothstep(70.0,150.0,r); }
uniform vec4 uRgA[6],uRgB[6];
/* rings: x height, yz slope */
vec3 seaRings(vec2 p){ vec3 o=vec3(0.0); for(int i=0;i<6;i++){ vec4 A=uRgA[i]; if(A.w==0.0) continue; float s=uTime-A.z; if(s<=0.0) continue; vec4 B=uRgB[i]; vec2 d=p-A.xy; float r=length(d), r0=4.0*B.w, F=r0+B.y*s, q=r-F, L=B.z*(1.0+0.05*s); if(q>3.0*B.w||q<-2.6*L||F>950.0) continue;
  float k=B.x/(1.0+0.03*s), h, g1; if(q>0.0){ h=exp(-l_sq(q/B.w)); g1=-2.0*q/(B.w*B.w)*h; } else { float e=exp(-l_sq(q/L)), f=k*q*(1.0-0.35*q/L), c=cos(f); h=e*c; g1=e*(-2.0*q/(L*L)*c-k*(1.0-0.7*q/L)*sin(f)); }
  float a=A.w*(1.0-exp(-s*2.2))/sqrt(1.0+r/26.0)*(1.0-smoothstep(500.0,950.0,F)), rr=r*r+r0*r0, g=r*r/rr, gd=2.0*r*r0*r0/(rr*rr); o+=vec3(a*g*h,a*(g1*g+h*gd)/max(r,1e-3)*d); } return o; }
/* where a ring carries foam: a thread along its front, older rings lose it */
float ringFoam(vec2 p, float wide){ float o=0.0; for(int i=0;i<6;i++){ vec4 A=uRgA[i]; if(A.w<0.6) continue; float s=uTime-A.z; if(s<=0.0||s>16.0) continue; vec4 B=uRgB[i]; float r=distance(p,A.xy), q=r-4.0*B.w-B.y*s; if(abs(q)>B.w*2.0+40.0) continue; float wd=B.w*0.16+wide; o=max(o,(exp(-l_sq((q-B.w*0.25)/wd))+0.5*exp(-l_sq((q+B.w*0.9)/(wd*3.0))))*min(A.w/2.2,1.0)*exp(-s*0.20)*smoothstep(10.0,6.0,B.w)*(B.w*0.16/wd)); } return o; }
/* xyz displacement, w = 0..1 height inside the wall */
vec4 seaCanyon(vec2 p, float t){ float a=dot(p,uAx.xy); float w=smoothstep(1040.0,1200.0,a)*(1.0-smoothstep(1470.0,1600.0,a)); if(w<=0.0) return vec4(0.0); float c=dot(p,uAx.zw)-7.0*sin((a-1040.0)*0.0105), r=abs(c), k=(r-33.0)/(r<33.0?15.0:52.0);
  float f=smoothstep(5.0,27.0,r)/(1.0+k*k); float open=seaGlassK(uHeartP.z-a); float H=22.0*w*(0.88+0.12*sin(a*0.019+t*0.31))*(1.0-0.72*open); float f2=f*f, lip=-sign(c)*6.5*w*f2*f2*(1.0-open); return vec4(uAx.z*lip,H*f,uAx.w*lip,f*w*(1.0-0.85*open)); }
`;
