import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { LIB } from '../../core/glsl';
import { Pass, PingPong } from '../../core/pass';
import { WAVE_GLSL, type Waves } from './waves';

/**
 * What the water remembers. Two moving windows in the rest space of the waves (so nothing swims):
 *   fine   96 m around the rider: wave equation, foam, bioluminescence
 *   coarse 960 m: whales, ruins, whitecaps, long wakes
 * rgba = height, previous height, foam, glow. Anything may leave a mark with `mark()`.
 */
const NS = 20, STEP = 1 / 60;
const SIM = (caps: boolean) => LIB + (caps ? WAVE_GLSL + 'uniform sampler2D tD0,tD1; uniform vec4 uCas[4]; uniform float uHalf;' : '') + /* glsl */ `
uniform sampler2D tP; uniform vec4 uWin; /* centre, size, texel uv */ uniform vec2 uShift; uniform vec4 uK; /* c2, height damp, foam keep, glow keep */ uniform vec4 uSA[${NS}],uSB[${NS}]; uniform int uN; layout(location=0) out vec4 o;
vec4 S(vec2 u){ vec2 k=step(vec2(0.0),u)*step(u,vec2(1.0)); return textureLod(tP,u,0.0)*k.x*k.y; }
void main(){ vec2 u=vUv+uShift; float e=uWin.w; vec4 c=S(u), n=S(u+vec2(0,e)), s=S(u-vec2(0,e)), r=S(u+vec2(e,0)), l=S(u-vec2(e,0)); float di=S(u+e).x+S(u-e).x+S(u+vec2(e,-e)).x+S(u+vec2(-e,e)).x; float lap=(4.0*(n.x+s.x+r.x+l.x)+di-20.0*c.x)/6.0;
  float h=c.x+(c.x-c.y)*uK.y+uK.x*lap; h*=0.9985; vec2 avg=(n.zw+s.zw+r.zw+l.zw)*0.25; float f=mix(c.z,avg.x,0.05)*uK.z, g=mix(c.w,avg.y,0.06)*uK.w; vec2 p=uWin.xy+(vUv-0.5)*uWin.z;
  for(int i=0;i<${NS};i++){ if(i>=uN) break; vec4 A=uSA[i], B=uSB[i]; vec2 pa=p-A.xy, ba=A.zw-A.xy; float t=clamp(dot(pa,ba)/max(dot(ba,ba),1e-6),0.0,1.0), d=length(pa-ba*t); float w; if(B.x<0.0){ float R=length(ba); d=abs(length(pa)-R); w=exp(-l_sq(d/-B.x)); } else w=exp(-l_sq(d/B.x)); if(w<0.002) continue; h+=B.y*w; f=max(f,B.z*w); g=max(g,B.w*w); }
  ${caps ? '' : 'f=max(f,smoothstep(0.030,0.115,h)*0.80); f=max(f,smoothstep(0.05,0.16,abs(c.x-c.y)*9.0)*0.35);'}
  ${caps ? /* glsl */ `{ Sea q=seaBase(p,uWin.z*uWin.w); vec4 a=uCas[0], b=uCas[1]; float j0=textureLod(tD0,vec2(p.x*a.x+p.y*a.y,-p.x*a.y+p.y*a.x)+uHalf,1.0).a, j1=textureLod(tD1,vec2(p.x*b.x+p.y*b.y,-p.x*b.y+p.y*b.x)+uHalf,2.0).a; float J=q.J+(j0-1.0)*q.amp.y*1.1+(j1-1.0)*q.amp.y*0.6; f=max(f,smoothstep(0.34,0.02,J)*0.95); f=max(f,q.wall*smoothstep(0.93,1.0,q.wall)*0.55*l_n2(p*0.02+uTime*0.01,0.0).r); }` : ''}
  vec2 b2=abs(vUv-0.5)*2.0; float ed=smoothstep(1.0,0.90,max(b2.x,b2.y)); h*=mix(0.9,1.0,ed); f*=mix(0.8,1.0,ed); g*=mix(0.8,1.0,ed); o=vec4(clamp(h,-4.0,4.0),clamp(c.x,-4.0,4.0),clamp(f,0.0,1.5),clamp(g,0.0,3.0)); }`;
interface Mark { ax: number; az: number; bx: number; bz: number; r: number; h: number; f: number; g: number }
class Window_ {
  pp: PingPong; pass: Pass; win = new THREE.Vector4(); marks: Mark[] = []; private A = Array.from({ length: NS }, () => new THREE.Vector4()); private B = Array.from({ length: NS }, () => new THREE.Vector4()); private set = false; every = 1; private n = 0;
  constructor(private ctx: Ctx, public size: number, public res: number, c: number, foam: number, glow: number, caps: Waves | null) {
    const type = ctx.renderer.extensions.has('OES_texture_float_linear') && ctx.renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType; this.pp = new PingPong(res, res, { type }); this.every = caps ? 2 : 1; const dt = STEP * this.every, k = Math.min(0.5, ((c * dt) / (size / res)) ** 2);
    const w = caps ? { ...caps.uniforms, uHalf: { value: 0.5 / caps.N } } : {}; this.pass = new Pass(SIM(!!caps), { ...ctx.U, ...w, tP: { value: null }, uWin: { value: this.win }, uShift: { value: new THREE.Vector2() }, uK: { value: new THREE.Vector4(k, caps ? 0.994 : 0.991, Math.pow(0.5, dt / foam), Math.pow(0.5, dt / glow)) }, uSA: { value: this.A }, uSB: { value: this.B }, uN: { value: 0 } }, { name: 'sea.sim' }); this.win.set(0, 0, size, 1 / res);
  }
  step(x: number, z: number) {
    if (++this.n % this.every) return; const tx = this.size / this.res, cx = Math.round(x / tx) * tx, cz = Math.round(z / tx) * tx; const s = this.pass.u.uShift.value as THREE.Vector2; if (!this.set) { s.set(9, 9); this.set = true; } else s.set((cx - this.win.x) / this.size, (cz - this.win.y) / this.size); this.win.x = cx; this.win.y = cz;
    const m = this.marks, n = Math.min(NS, m.length); for (let i = 0; i < n; i++) { const q = m[i]; this.A[i].set(q.ax, q.az, q.bx, q.bz); this.B[i].set(q.r, q.h, q.f, q.g); } m.length = 0; this.pass.set('uN', n).set('tP', this.pp.read.texture).render(this.ctx.renderer, this.pp.write); this.pp.swap();
  }
  dispose() { this.pp.dispose(); this.pass.dispose(); }
}
export class Wake {
  fine: Window_; coarse: Window_; readonly uniforms: Record<string, { value: any }>; private acc = 0;
  constructor(private ctx: Ctx, waves: Waves) {
    const lv = ctx.quality.level; this.fine = new Window_(ctx, 96, lv >= 2 ? 512 : 320, 7.2, 3.4, 1.25, null); this.coarse = new Window_(ctx, 960, lv >= 2 ? 512 : 256, 13, 7.5, 3.2, waves); const f = this.fine, c = this.coarse;
    this.uniforms = { tRip: { get value() { return f.pp.read.texture; }, set value(_v) {} } as any, tRip2: { get value() { return c.pp.read.texture; }, set value(_v) {} } as any, uRip: { value: f.win }, uRip2: { value: c.win } };
  }
  /** a stroke from a to b (rest space): radius (negative = ring of that thickness, radius |ab|), height push, foam, glow */
  mark(fine: boolean, ax: number, az: number, bx: number, bz: number, r: number, h: number, f: number, g: number) { const w = fine ? this.fine : this.coarse; if (w.marks.length < NS) w.marks.push({ ax, az, bx, bz, r, h, f, g }); }
  update(dt: number, x: number, z: number) { this.acc = Math.min(this.acc + dt, STEP * 3.5); if (this.acc < STEP) return; const r = this.ctx.renderer, old = r.getRenderTarget(); while (this.acc >= STEP) { this.acc -= STEP; this.fine.step(x, z); this.coarse.step(x, z); } r.setRenderTarget(old); }
  dispose() { this.fine.dispose(); this.coarse.dispose(); }
}
