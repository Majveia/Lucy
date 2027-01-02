import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { FX, FZ } from './layout';
import { SKIN_GLSL, type Ocean } from './ocean';

/**
 * The one line his board draws on the glass: a hair of foam, warm where he stands, cold light where he was. It follows his true path
 * (rest space of the waves, so swells and rings carry it), runs together to nothing, opening into two faint edges like the wake of a swan, and gone within a second and a half.
 */
const N = 150, STEP = 0.85, LIFE = 6.5;
export class Line {
  readonly mesh: THREE.Mesh; private p = new Float32Array(N * 2 * 4); private q = new Float32Array(N * 2 * 4); private A: THREE.BufferAttribute; private B: THREE.BufferAttribute; private h: { x: number; z: number; t: number; s: number; k: number }[] = []; private s = 0;
  constructor(private ctx: Ctx, ocean: Ocean) {
    const g = new THREE.BufferGeometry(), I: number[] = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } this.A = new THREE.BufferAttribute(this.p, 4); this.B = new THREE.BufferAttribute(this.q, 4); this.A.setUsage(THREE.DynamicDrawUsage); this.B.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setAttribute('aA', this.A); g.setAttribute('aB', this.B); g.setIndex(I);
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'sea.line', blend: 'premul', side: THREE.DoubleSide, uniforms: ocean.uniforms, vertex: SKIN_GLSL + /* glsl */ `attribute vec4 aA,aB; /* rest xz, side vector | born, metres along, strength, side */ varying vec4 vC; varying float vW1; varying vec3 vP;
void main(){ float W=1.50; vec2 p=aA.xy+aA.zw*W; Sea S; vec3 d=seaSkin(p,0.3,S); vec3 w=vec3(p.x,0.0,p.y)+d; vec3 v=uCam-w; float D=length(v); w+=v/D*min(0.10+0.012*D,D*0.4); vC=vec4(aB.w*W,aB.y,uTime-aB.x,aB.z); vW1=D*2.0*uCamNF.z/uRes.y; vP=w; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`,
      fragment: /* glsl */ `uniform sampler2D tWater; uniform vec3 uMoonE; uniform vec4 uAx; varying vec4 vC; varying float vW1; varying vec3 vP;
void main(){ float x=vC.x, s=vC.y, t=vC.z, k=vC.w*smoothstep(${LIFE.toFixed(1)},${(LIFE * 0.45).toFixed(1)},t); if(k<=0.003) discard; vec4 n=textureLod(tNoise2,vec2(s*0.031,0.37),0.0), m=textureLod(tNoise2,vec2(s*0.21,x*0.9+0.1),0.0); vec4 w=texture(tWater,vec2(x*0.42+0.5,s*0.16));
  x+=(n.r-0.5)*0.10*min(t,1.5); float px=vW1*0.75; /* the seam */ float D=distance(uCam,vP), w0=(0.0058+0.0026*t)*mix(0.42,1.0,smoothstep(2.0,9.0,D)), wd=sqrt(w0*w0+px*px), c=exp(-l_sq(x/wd))*min(w0/wd*2.2,1.0); float bead=mix(1.0,0.06+1.55*smoothstep(0.38,0.66,m.r*0.62+w.r*0.38),smoothstep(0.0,0.10,t)); float foam=c*bead*exp(-t*1.1)*0.75; /* towards the lens it goes out: a line that runs out of the picture is a ruler */ k*=mix(0.05,1.0,smoothstep(3.0,8.5,D));
  /* foam that still boils under his heel */ float hl=exp(-t*5.0)*smoothstep(0.17,0.02,abs(x)+0.12*(m.g-0.5))*(0.35+0.9*w.r); /* two edges of the cut, opening like a slow pair of compasses */ float e0=0.035+0.95*t, w1=0.007+0.010*t, wf=sqrt(w1*w1+px*px), ed=exp(-l_sq((abs(x)-e0)/wf))*w1/wf*exp(-t*1.5)*smoothstep(0.02,0.16,t)*(0.35+0.9*m.r);
  float fr=clamp(foam+hl*0.9+ed*0.35,0.0,1.0); vec3 V=normalize(uCam-vP); float to=max(dot(-V,vec3(uAx.x,0.0,uAx.y)),0.0); vec3 lit=vec3(0.86,0.93,1.0)*uMoonE*(0.10+0.16*to*to*to); vec3 cold=mix(vec3(0.05,0.55,1.0),vec3(0.35,0.95,1.0),c), warm=vec3(1.0,0.78,0.46); float ember=exp(-t*2.2); vec3 gl=mix(cold,warm,ember)*(c*(0.20*exp(-t*0.9)+0.34*ember)*bead+0.018*exp(-abs(x)/0.09)*exp(-t*1.2)+ed*0.10);
  vec3 L=lit*fr+gl*0.62; gl_FragColor=vec4(L*k,fr*0.75*k); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.name = 'line';
  }
  /** x, z: where his board touches (rest space); k: how firmly it touches */
  update(dt: number, x: number, z: number, k: number) {
    const h = this.h, T = this.ctx.U.uTime.value; let l = h[h.length - 1]; if (dt > 0) { const d = l ? Math.hypot(x - l.x, z - l.z) : 1e9; if (d > 40) h.length = 0; if (d > STEP || !l) { this.s = (this.s + Math.min(d, STEP * 2)) % 4096; h.push({ x, z, t: T, s: this.s, k }); if (h.length > N - 2) h.shift(); } while (h.length > 2 && T - h[1].t > LIFE) h.shift(); }
    /* a still puts him down somewhere: then the line he would have drawn is laid behind him, a long calm curve */ if (dt === 0 && this.ctx.shot && (!l || Math.hypot(x - l.x, z - l.z) > 12)) { const f = this.ctx.player.fwd, v = Math.max(8, this.ctx.player.speed); h.length = 0; let px = x, pz = z, an = Math.atan2(-f.x, -f.z); const o: typeof h = []; const M = 17; for (let i = 1; i < M; i++) { an += 0.018; px += Math.sin(an) * STEP; pz += Math.cos(an) * STEP; o.push({ x: px, z: pz, t: T - (i * STEP) / v, s: 2000 - i * STEP, k: 1 - (i / M) ** 2 }); } for (let i = o.length - 1; i >= 0; i--) h.push(o[i]); this.s = 2000; l = h[h.length - 1]; }
    /* the head of the line stands under his heel */ const n = h.length, P = this.p, Q = this.q; let dx = FX, dz = FZ; for (let i = 0; i < N; i++) { const live = i <= n, a = i < n ? h[i] : null, X = a ? a.x : x, Z = a ? a.z : z, b = i > 0 && i - 1 < n ? h[i - 1] : a, c = i + 1 < n ? h[i + 1] : null; const ex = (c ? c.x : x) - (b ? b.x : X), ez = (c ? c.z : z) - (b ? b.z : Z), L = Math.hypot(ex, ez); if (L > 1e-3) { dx = ex / L; dz = ez / L; } const t = a ? a.t : T, s = a ? a.s : this.s + (l ? Math.hypot(x - l.x, z - l.z) : 0), kk = live && n > 1 ? (a ? a.k : k) : 0; for (let j = 0; j < 2; j++) { const o = (i * 2 + j) * 4, sd = j ? 1 : -1; P[o] = X; P[o + 1] = Z; P[o + 2] = -dz * sd; P[o + 3] = dx * sd; Q[o] = t; Q[o + 1] = s; Q[o + 2] = kk; Q[o + 3] = sd; } } this.A.needsUpdate = this.B.needsUpdate = true; this.mesh.visible = n > 1;
  }
  dispose() { this.mesh.geometry.dispose(); }
}
