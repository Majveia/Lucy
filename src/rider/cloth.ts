import * as THREE from 'three';
import type { SharedUniforms } from '../core/uniforms';
import { surface } from '../core/gbuffer';
import { clamp } from '../core/math';
import { RIDER_GLSL, BUMP_GLSL, finish, depthTwin, type RiderUniforms } from './glsl';

/** Moving capsules the cloth slides over, in the cloth frame (origin = rider, axes = world). */
export class Capsules {
  readonly a: Float32Array; readonly b: Float32Array; readonly pa: Float32Array; readonly pb: Float32Array; readonly r: Float32Array; private first = true;
  constructor(readonly n: number) { this.a = new Float32Array(n * 3); this.b = new Float32Array(n * 3); this.pa = new Float32Array(n * 3); this.pb = new Float32Array(n * 3); this.r = new Float32Array(n); }
  begin() { this.pa.set(this.a); this.pb.set(this.b); }
  set(i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) { const k = i * 3; this.a[k] = a.x; this.a[k + 1] = a.y; this.a[k + 2] = a.z; this.b[k] = b.x; this.b[k + 1] = b.y; this.b[k + 2] = b.z; this.r[i] = r; }
  end(snap: boolean) { if (snap || this.first) { this.begin(); this.first = false; } }
}
/** Air and forces of one frame, shared by all cloth. */
export interface Air { gx: number; gy: number; gz: number; /** unit direction the air moves, relative to the rider */ wx: number; wy: number; wz: number; /** acceleration a surface square to the wind gets, m/s^2 */ push: number; /** flutter phase and strength */ ph: number; fl: number; drag: number; caps: Capsules; sub: number }
/** The line a cape is meant to fall in, row by row in the cloth frame: centre, half width, billow. The cloth is drawn to it softly: wind, blows and turns may disturb the shape, but it never loses it. */
export interface Guide { c: Float32Array; w: Float32Array; n: Float32Array; /** pull, 1/s^2 */ k: number }

/** Position based cloth on a grid. Row 0 is sewn on, tethers keep it from ever stretching away, whatever the speed. */
export class GridCloth {
  readonly n: number; readonly p: Float32Array; /** what is drawn: the cloth without its shiver */ readonly show: Float32Array; private calm: Float32Array; private q: Float32Array; private v: Float32Array; private a: Float32Array; readonly nr: Float32Array; readonly pin: Float32Array; private pin0: Float32Array;
  private lh: Float32Array; private lv: Float32Array; private lmax: Float32Array; private cand: Int16Array; private frame = 0; private bend: number; private shear: number; private nw: Float32Array;
  constructor(readonly nx: number, readonly ny: number, width: (v: number) => number, length: (u: number) => number, private o: { light: number; bend: number; shear: number; skin: number; flutter: number; phase: number }) {
    const n = (this.n = nx * ny); this.p = new Float32Array(n * 3); this.show = new Float32Array(n * 3); this.calm = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.a = new Float32Array(n * 3); this.nr = new Float32Array(n * 3); this.pin = new Float32Array(nx * 3); this.pin0 = new Float32Array(nx * 3); this.lh = new Float32Array(ny); this.lv = new Float32Array(nx); this.lmax = new Float32Array(n); this.cand = new Int16Array(n * 3).fill(-1); this.bend = o.bend; this.shear = o.shear; this.nw = new Float32Array(n * 3);
    for (let j = 0; j < ny; j++) this.lh[j] = width(j / (ny - 1)) / (nx - 1); for (let i = 0; i < nx; i++) this.lv[i] = length(i / (nx - 1)) / (ny - 1); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.lmax[j * nx + i] = this.lv[i] * j * 1.012;
  }
  /** lays the cloth out from its pins along a direction */
  reset(dx: number, dy: number, dz: number, sx: number, sy: number, sz: number) { const { nx, ny, p, pin } = this; this.pin0.set(pin); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = this.lv[i] * j, w = (i - (nx - 1) / 2) * (this.lh[j] - this.lh[0]) * 0.8; p[k] = pin[i * 3] + dx * l + sx * w; p[k + 1] = pin[i * 3 + 1] + dy * l + sy * w; p[k + 2] = pin[i * 3 + 2] + dz * l + sz * w; } this.v.fill(0); this.q.set(p); this.normals(); }
  private normals() { const { nx, ny, p, nr } = this; for (let j = 0; j < ny; j++) { const u = (j > 0 ? j - 1 : j) * nx, d = (j < ny - 1 ? j + 1 : j) * nx; for (let i = 0; i < nx; i++) { const l = (j * nx + (i > 0 ? i - 1 : i)) * 3, r = (j * nx + (i < nx - 1 ? i + 1 : i)) * 3, a = (u + i) * 3, b = (d + i) * 3; const ux = p[r] - p[l], uy = p[r + 1] - p[l + 1], uz = p[r + 2] - p[l + 2], vx = p[b] - p[a], vy = p[b + 1] - p[a + 1], vz = p[b + 2] - p[a + 2]; const x = vy * uz - vz * uy, y = vz * ux - vx * uz, z = vx * uy - vy * ux; const s = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9), k = (j * nx + i) * 3; nr[k] = x * s; nr[k + 1] = y * s; nr[k + 2] = z * s; } } }

  /** where the guide wants particle i of row j */
  private aim(G: Guide, i: number, j: number, o: Float32Array) { const { nx, ny, pin } = this, v = j / (ny - 1), e = (2 * i) / (nx - 1) - 1, m = (nx >> 1) * 3, r = j * 3, a = i * 3; let t = v / 0.32; t = t > 1 ? 1 : t; t = t * t * (3 - 2 * t); const b = 1 - e * e; for (let k = 0; k < 3; k++) { const own = pin[a + k] + G.c[r + k], line = pin[m + k] + G.c[r + k] + G.w[r + k] * e + G.n[r + k] * b; o[k] = own + (line - own) * t; } }
  /** lays the cloth into its guide */
  settle(G: Guide) { const { nx, ny, p } = this, o = new Float32Array(3); this.pin0.set(this.pin); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { this.aim(G, i, j, o); p.set(o, (j * nx + i) * 3); } this.v.fill(0); this.q.set(p); this.normals(); }
  private tmp = new Float32Array(3);
  /** Two short low passes in a row take away what is faster than about eight a second. The sewn edge is not delayed, further down it costs a twentieth of a second, which cloth has anyway. */
  render(dt: number, snap: boolean) { const { nx, n, p, show, calm, ny } = this; if (snap) { calm.set(p); show.set(p); return; } for (let j = 0, k = 0; j < ny; j++) { const v = j / (ny - 1), t = 0.036 * Math.min(1, v * 3.2), a = t > 1e-4 ? 1 - Math.exp(-dt / t) : 1; for (const e = (j + 1) * nx * 3; k < e; k++) { calm[k] += (p[k] - calm[k]) * a; show[k] += (calm[k] - show[k]) * a; } } void n; }

  step(dt: number, E: Air, G: Guide | null = null) {
    const { nx, ny, n, p, q, v, a, nr, pin, pin0, lmax, cand, lh, lv } = this; const C = E.caps, skin = this.o.skin; this.normals(); /* the wind feels the sail, not every wrinkle in it: a crease that catches wind makes itself bigger */ if (nx > 2) { const w = this.nw, R = nx * 3; for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let e = 0; e < 3; e++, k++) w[k] = nr[k] * 0.32 + 0.17 * (nr[i > 0 ? k - 3 : k] + nr[i < nx - 1 ? k + 3 : k] + nr[j > 0 ? k - R : k] + nr[j < ny - 1 ? k + R : k]); nr.set(w); } const { wx, wy, wz } = E, push = E.push * this.o.light, fl = E.fl * this.o.flutter, T = this.tmp;
    /* air: pressure on the face of the cloth, a little skin friction, and the travelling wave every flag has */
    for (let j = 1; j < ny; j++) { const s = j / (ny - 1); for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, x = nr[k], y = nr[k + 1], z = nr[k + 2]; const c = x * wx + y * wy + z * wz, ac = c < 0 ? -c : c; const u = i / (nx - 1); const along = push * (0.42 + 0.30 * ac) * (0.55 + 0.45 * s), lift = push * 0.55 * c * ac; const w1 = Math.sin(s * 7.4 * lv[i] * (ny - 1) - E.ph + u * 2.6 + this.o.phase), w2 = Math.sin(s * 11.3 - E.ph * 1.37 - u * 5.3 + this.o.phase * 2.1); const f = lift + fl * s * (0.78 * w1 + 0.24 * w2); a[k] = E.gx + wx * along + x * f; a[k + 1] = E.gy + wy * along + y * f; a[k + 2] = E.gz + wz * along + z * f; if (G) { this.aim(G, i, j, T); const g = G.k * (0.45 + 0.55 * s); let dx = T[0] - p[k], dy = T[1] - p[k + 1], dz = T[2] - p[k + 2]; const l = Math.sqrt(dx * dx + dy * dy + dz * dz), m = l > 0.6 ? (0.6 / l) * g : g; a[k] += dx * m; a[k + 1] += dy * m; a[k + 2] += dz * m; } } }
    /* which limbs are near: half of the cloth each frame */
    this.frame ^= 1; const reach = 0.13; for (let i = nx + ((this.frame + nx) & 1); i < n; i += 2) { const k = i * 3, x = p[k], y = p[k + 1], z = p[k + 2]; let c = 0; for (let m = 0; m < C.n && c < 3; m++) { const o = m * 3, ax = C.a[o], ay = C.a[o + 1], az = C.a[o + 2], bx = C.b[o] - ax, by = C.b[o + 1] - ay, bz = C.b[o + 2] - az, px = x - ax, py = y - ay, pz = z - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, R = C.r[m] + reach; if (dx * dx + dy * dy + dz * dz < R * R) cand[k + c++] = m; } while (c < 3) cand[k + c++] = -1; }
    const S = E.sub, h = dt / S, ih = 1 / h, kd = Math.exp(-E.drag * h), vm = 16, ks = 1, sh = this.shear, be = this.bend;
    for (let s = 1; s <= S; s++) {
      const w = s / S; for (let i = 0; i < nx * 3; i++) p[i] = pin0[i] + (pin[i] - pin0[i]) * w;
      for (let k = nx * 3; k < n * 3; k += 3) { let x = (v[k] + a[k] * h) * kd, y = (v[k + 1] + a[k + 1] * h) * kd, z = (v[k + 2] + a[k + 2] * h) * kd; const l = x * x + y * y + z * z; if (l > vm * vm) { const m = vm / Math.sqrt(l); x *= m; y *= m; z *= m; } q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; p[k] += x * h; p[k + 1] += y * h; p[k + 2] += z * h; }
      for (let j = 1; j < ny; j++) { const row = j * nx, L = lh[j], L1 = (lh[j] + lh[j - 1]) * 0.5; const wa = j === 1 ? 0 : 0.42 * ks, wb = j === 1 ? 1 : 0.58 * ks;
        for (let i = 0; i < nx; i++) { const b = (row + i) * 3, t = b - nx * 3; link(p, t, b, lv[i], wa, wb); if (i > 0) { const Ls = Math.sqrt(L1 * L1 + lv[i] * lv[i]); link(p, t - 3, b, Ls, j === 1 ? 0 : 0.5 * sh, (j === 1 ? 1 : 0.5) * sh); link(p, t, b - 3, Ls, j === 1 ? 0 : 0.5 * sh, (j === 1 ? 1 : 0.5) * sh); } }
        if (s & 1) for (let i = 1; i < nx; i++) link(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5); else for (let i = nx - 1; i > 0; i--) link(p, (row + i - 1) * 3, (row + i) * 3, L, 0.5, 0.5);
        if (be > 0) { if (j > 1) for (let i = 0; i < nx; i++) prop(p, (row + i - 2 * nx) * 3, (row + i) * 3, 2 * lv[i], j === 2 ? 0 : 0.5 * be, (j === 2 ? 1 : 0.5) * be); for (let i = 2; i < nx; i++) prop(p, (row + i - 2) * 3, (row + i) * 3, 2 * L, 0.5 * be, 0.5 * be); }
      }
      for (let i = nx; i < n; i++) { const k = i * 3, o = (i % nx) * 3, L = lmax[i]; const dx = p[k] - p[o], dy = p[k + 1] - p[o + 1], dz = p[k + 2] - p[o + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > L * L) { const m = L / Math.sqrt(d2); p[k] = p[o] + dx * m; p[k + 1] = p[o + 1] + dy * m; p[k + 2] = p[o + 2] + dz * m; }
        for (let c = 0; c < 3; c++) { const m = cand[k + c]; if (m < 0) break; const e = m * 3; const ax = C.pa[e] + (C.a[e] - C.pa[e]) * w, ay = C.pa[e + 1] + (C.a[e + 1] - C.pa[e + 1]) * w, az = C.pa[e + 2] + (C.a[e + 2] - C.pa[e + 2]) * w, bx = C.pb[e] + (C.b[e] - C.pb[e]) * w - ax, by = C.pb[e + 1] + (C.b[e + 1] - C.pb[e + 1]) * w - ay, bz = C.pb[e + 2] + (C.b[e + 2] - C.pb[e + 2]) * w - az; const px = p[k] - ax, py = p[k + 1] - ay, pz = p[k + 2] - az; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const nxx = px - bx * t, nyy = py - by * t, nzz = pz - bz * t, dd = nxx * nxx + nyy * nyy + nzz * nzz, R = C.r[m] + skin; if (dd < R * R && dd > 1e-10) { const d = Math.sqrt(dd), g = (R - d) / d; p[k] += nxx * g; p[k + 1] += nyy * g; p[k + 2] += nzz * g; q[k] += (p[k] - q[k]) * 0.18; q[k + 1] += (p[k + 1] - q[k + 1]) * 0.18; q[k + 2] += (p[k + 2] - q[k + 2]) * 0.18; } } }
      for (let k = nx * 3; k < n * 3; k++) v[k] = (p[k] - q[k]) * ih;
    }
    /* neighbours share their velocity a little: heavy cloth does not tremble */
    if (nx > 2) for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, l = i > 0 ? k - 3 : k, r = i < nx - 1 ? k + 3 : k, u = k - nx * 3, d = j < ny - 1 ? k + nx * 3 : k; for (let e = 0; e < 3; e++) v[k + e] += ((v[l + e] + v[r + e] + v[u + e] + v[d + e]) * 0.25 - v[k + e]) * 0.34; }
    pin0.set(pin); if (!(p[n * 3 - 1] < 1e4 && p[n * 3 - 1] > -1e4)) this.reset(0, -1, 0, 0, 0, 0);
  }
}
function link(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 < 1e-12) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }
/** only pushes: keeps folds round */
function prop(p: Float32Array, a: number, b: number, L: number, wa: number, wb: number) { const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d2 = x * x + y * y + z * z; if (d2 >= L * L || d2 < 1e-12) return; const k = 1 - L / Math.sqrt(d2), ka = k * wa, kb = k * wb; p[a] += x * ka; p[a + 1] += y * ka; p[a + 2] += z * ka; p[b] -= x * kb; p[b + 1] -= y * kb; p[b + 2] -= z * kb; }

/** Grid positions of one or more cloths in a float texture: columns side by side, current rows then previous rows. */
export class ClothTexture {
  readonly tex: THREE.DataTexture; private d: Float32Array; private w: number; private h: number; readonly origin0 = new THREE.Vector3();
  constructor(readonly cloths: GridCloth[]) { this.h = Math.max(...cloths.map(c => c.ny)); this.w = cloths.reduce((s, c) => s + c.nx, 0); this.d = new Float32Array(this.w * this.h * 2 * 4); this.tex = new THREE.DataTexture(this.d, this.w, this.h * 2, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; }
  hold() { this.d.copyWithin(this.w * this.h * 4, 0, this.w * this.h * 4); this.tex.needsUpdate = true; }
  write(snap: boolean) { this.hold(); let c0 = 0; for (const c of this.cloths) { for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++) { const s = (j * c.nx + i) * 3, o = (j * this.w + c0 + i) * 4; this.d[o] = c.show[s]; this.d[o + 1] = c.show[s + 1]; this.d[o + 2] = c.show[s + 2]; } c0 += c.nx; } if (snap) this.hold(); this.tex.needsUpdate = true; }
}

const SPLINE = /* glsl */ `
uniform highp sampler2D tCl; uniform ivec2 uClN; uniform mat4 uPrevCloth;
/* cubic b-spline weights with linear end extrapolation: the surface is C2 and still passes through its border */
void r_bs(float x, int n, out int b, out vec4 w, out vec4 d){ float k=clamp(floor(x),0.0,float(n-2)); float t=x-k, t2=t*t, t3=t2*t; vec4 W=vec4(1.0-3.0*t+3.0*t2-t3,4.0-6.0*t2+3.0*t3,1.0+3.0*t+3.0*t2-3.0*t3,t3)/6.0; vec4 D=vec4(-0.5+t-0.5*t2,-2.0*t+1.5*t2,0.5+t-1.5*t2,0.5*t2);
  if(k<0.5){ b=0; w=vec4(W.y+2.0*W.x,W.z-W.x,W.w,0.0); d=vec4(D.y+2.0*D.x,D.z-D.x,D.w,0.0); } else if(k>float(n)-2.5){ b=n-4; w=vec4(0.0,W.x,W.y-W.w,W.z+2.0*W.w); d=vec4(0.0,D.x,D.y-D.w,D.z+2.0*D.w); } else { b=int(k)-1; w=W; d=D; } }
`;
type Cut = { w0: number; w1: number; len: number; tail: number };
const capeVert = (c: Cut) => /* glsl */ `
${SPLINE}
attribute vec2 aUV; attribute vec4 aCord;
void r_cape(int off, out vec3 P, out vec3 U, out vec3 V){ int bx,by; vec4 wx,dx,wy,dy; r_bs(aUV.x*float(uClN.x-1),uClN.x,bx,wx,dx); r_bs(aUV.y*float(uClN.y-1),uClN.y,by,wy,dy); P=vec3(0.0); U=P; V=P;
  for(int j=0;j<4;j++){ vec3 a=vec3(0.0), b=vec3(0.0); for(int i=0;i<4;i++){ vec3 q=texelFetch(tCl,ivec2(bx+i,by+j+off),0).xyz; a+=q*wx[i]; b+=q*dx[i]; } P+=a*wy[j]; U+=b*wy[j]; V+=a*dy[j]; } }
/* gathers: where the cloth is held narrower than it was cut, the surplus stands up in folds that fall from the shoulders. F: height -1..1, amplitude */
void r_capeAt(int off, out vec3 P, out vec3 N, out vec2 F){ vec3 U,V; r_cape(off,P,U,V); N=cross(V,U); N/=max(length(N),1e-9); vec3 dU=U*float(uClN.x-1), dV=V*float(uClN.y-1); float u=aUV.x, v=aUV.y, wr=mix(${c.w0.toFixed(3)},${c.w1.toFixed(3)},pow(max(v,1e-4),0.8)); float lu=max(length(dU),0.05), lv=max(length(dV),0.05), slack=clamp(1.0-lu/wr,0.0,0.6);
  float A=min(0.0105+wr*sqrt(slack)*0.043,0.046)*smoothstep(0.02,0.30,v); /* no two folds are alike: their spacing and depth wander across the cloth */ float q=v*2.7+u*3.0+1.0, ph=L_TAU*(5.2*u+0.42*sin(5.9*u+0.7)+0.20*sin(13.7*u+2.1))+1.5*sin(q), am=0.60+0.40*sin(9.7*u+1.3+1.4*v), h0=sin(ph)+0.24*sin(2.0*ph+0.7), d=cos(ph)+0.48*cos(2.0*ph+0.7), h=am*h0; float hu=A*(am*d*(L_TAU*(5.2+2.478*cos(5.9*u+0.7)+2.74*cos(13.7*u+2.1))+4.5*cos(q))+3.88*cos(9.7*u+1.3+1.4*v)*h0), hv=A*am*d*4.05*cos(q);
  vec3 M=N-dU*(hu/(lu*lu))-dV*(hv/(lv*lv)); P+=N*A*h; N=M/max(length(M),1e-9); F=vec2(h*0.8,A);
  /* the cord of the hem draws the outline of the cape: it is never thinner than a pixel */
  if(aCord.w>0.5){ vec3 o=U*(aCord.z>1.5?aCord.z-3.0:0.0)+V*(aCord.z<1.5?aCord.z:0.0); o-=N*dot(o,N); o/=max(length(o),1e-9); vec3 r=N*aCord.x+o*aCord.y; float px=2.0*uCamNF.z*distance((modelMatrix*vec4(P,1.0)).xyz,uCam)/uRes.y, R=max(0.0040,px*0.52); P+=r*R; N=r; F.y=0.0040/R; } }
`;
/** The sky inside: seen along the view ray, so it never sticks to the cloth. A far glow, filaments in front of it, black dust in front of those, three shells of stars: each drifts by its own amount when the camera moves. */
const COSMOS = /* glsl */ `
vec3 r_cosmos(vec3 rd, vec3 off){
  vec3 p=rd*0.62+off*0.006+vec3(0.13,0.37,0.71), w=l_curl(p*1.1); p+=0.11*w; float a=l_fbm3(p*0.95), g=smoothstep(0.42,0.72,a);
  vec3 q=rd*1.30+off*0.032+vec3(0.6,0.2,0.4); q+=0.075*l_curl(q*1.7); float f=l_fbm3(q), ri=pow(saturate(1.0-abs(f*2.0-1.02)*3.0),3.0); float du=smoothstep(0.44,0.66,l_fbm3(rd*2.2+off*0.090+vec3(0.3,0.8,0.1)+0.05*w));
  vec3 c=vec3(0.0025,0.0040,0.0150)+vec3(0.012,0.034,0.135)*g*g; c+=ri*mix(vec3(0.030,0.105,0.330),vec3(0.460,0.085,0.190),smoothstep(0.47,0.66,a))*(0.10+0.90*g); c+=vec3(1.0,0.47,0.14)*pow(saturate(g*f*2.0-0.66),2.0)*2.2; c*=mix(1.0,0.05,du); { float l=max(c.r,max(c.g,c.b)); c/=1.0+1.35*l; }
  float px=length(fwidth(rd));
  for(int i=0;i<3;i++){ float R=float(i)*15.0+17.0; vec3 s=rd*R+off*(0.60-0.24*float(i))+float(i)*7.31; vec3 k=floor(s), h=l_hash33(k+float(i)*31.0); float r=length(s-(k+0.25+0.5*h)); float z=max(0.030,px*R*0.62); float e=exp(-r*r/(z*z)); float m=pow(h.x*0.999,9.0)*3.4+0.05; float tw=0.8+0.2*sin(uTime*(1.0+3.0*h.y)+h.z*40.0); vec3 t=mix(vec3(0.62,0.76,1.0),vec3(1.0,0.80,0.55),h.y); c+=t*e*m*tw*step(0.42,h.z)*min(1.0,0.0011/(z*z))*4.2*mix(1.0,0.45,du); }
  return c; }
`;

/** Black outside with a gold interlace hem and a tone-on-tone rose. Inside heavy midnight silk, first of all cloth, lit along its folds; where one looks into it squarely, deep space. */
export function capeMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>, size: Cut, level: number) {
  const CAPE_VERT = capeVert(size);
  const mat = new THREE.MeshPhysicalMaterial({ name: 'cape', color: 0xffffff, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, ...(level >= 1 ? { sheen: 1, sheenColor: new THREE.Color(1, 1, 1), sheenRoughness: 0.45 } : {}) }); const uniforms = { ...R, ...own }; const f = (x: number) => x.toFixed(4);
  surface(mat, U, {
    key: 'riderCape', uniforms,
    vertexPars: `${CAPE_VERT}\nvarying vec2 vCuv; varying float vCord; varying vec3 vPrevW; varying vec2 vFold;`,
    vertexNormal: 'vec3 cP,cN; vec2 cF; r_capeAt(0,cP,cN,cF); objectNormal=cN; vFold=cF;',
    vertexTransform: /* glsl */ `transformed=cP; vCuv=aUV; vCord=aCord.w; { vec3 pP,pN; vec2 pF; r_capeAt(textureSize(tCl,0).y/2,pP,pN,pF); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }`,
    fragmentPars: /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}\n${COSMOS}
      varying vec2 vCuv; varying float vCord; varying vec3 vPrevW; varying vec2 vFold; uniform vec3 uAnchor; vec3 gAlb,gEmi,gShe; float gRou,gMet,gH,gSpec,gWin,gAO;
      void capeMat(bool outside, float nv){ float fo=outside?vFold.x:-vFold.x; /* 1 on the crest of a fold as seen from this side, -1 in its valley */ gAO=mix(0.30,1.0,smoothstep(-0.95,0.60,fo)); float u=vCuv.x, v=vCuv.y; float W=mix(${f(size.w0)},${f(size.w1)},pow(v,0.8)), L=${f(size.len)}+${f(size.tail)}*pow(abs(2.0*u-1.0),1.4); vec2 m=vec2((u-0.5)*W,v*L); float dl=u*W, dr=(1.0-u)*W, db=(1.0-v)*L; float e=min(min(dl,dr),db); float s=db<min(dl,dr)?m.x:m.y; float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6; float glow=r_seam(0.35+m.y);
        vec4 n=l_n3(vec3(m*7.0,0.37)), n2=l_n3(vec3(m*31.0,0.71)); gMet=0.0; gSpec=1.0; gWin=0.0; gH=0.0;
        vec3 c0=vec3(0.0105,0.0098,0.0112); gAlb=c0*(0.7+0.7*n2.r); gRou=0.90; gShe=vec3(0.092,0.086,0.096)*(0.55+0.9*n.r); gH=0.00022*r_twill(m*480.0,w*480.0)+0.00012*n2.r;
        if(outside){
          /* a rose window embroidered on his back in old gold thread, one ring of it alive */
          vec2 q=m-vec2(0.0,0.47); float r=length(q), a=atan(q.x,q.y); float k=L_TAU/12.0, b=abs(mod(a+k*0.5,k)-k*0.5); vec2 c=vec2(sin(b),cos(b))*r; float t=max(max(r_ln(r-0.060,0.0035,w),r_ln(r-0.150,0.0035,w)),r_ln(r-0.212,0.0050,w)); t=max(t,r_ln(length(c-vec2(0.0,0.105))-0.0270,0.0032,w)); t=max(t,r_ln(length(c-vec2(0.0,0.181))-0.0180,0.0030,w)); t=max(t,r_ln(length(q)-0.020,0.0045,w)); float in1=step(0.062,e); t*=in1*(1.0-0.75*r_far(w)); float th=0.80+0.20*cos((q.x*0.8+q.y)*L_TAU/0.0016)*(1.0-smoothstep(0.0004,0.0011,w)); gRou=mix(gRou,0.46,t); gAlb=mix(gAlb,R_GOLD*0.30*th,t); gMet=mix(gMet,0.9,t); gShe*=1.0-0.8*t; gH+=0.0009*t; gEmi+=uGoldE*t*(0.006+0.05*glow);
          float g=r_ln(r-0.1665,0.0011,w)*in1*(1.0-0.8*r_far(w)); gAlb=mix(gAlb,R_GOLD*0.9,g); gMet=mix(gMet,1.0,g); gRou=mix(gRou,0.36,g); gEmi+=uGoldE*g*(0.05+0.7*glow); }
        else { gAlb=vec3(0.0085,0.0090,0.0240)*(0.75+0.5*n.r); gRou=0.40; gShe=vec3(0.085,0.090,0.19); gH=0.00014*r_weave(m*700.0,w*700.0); gWin=smoothstep(0.0115,0.0165,e)*smoothstep(0.14,0.78,nv)*mix(0.14,1.0,smoothstep(-0.9,0.45,fo))*mix(0.35,1.0,smoothstep(0.04,0.42,v))*mix(1.0,0.50,r_far(w)); }
        float fr=r_far(w); vec2 hg=(outside?r_harag(vec2(s,e-0.004),w,1.42):vec2(r_ln(e-0.0085,0.0016,w)))*mix(1.0,0.42,fr); float st=0.84+0.16*cos((s*0.7+e)*L_TAU/0.0013)*(1.0-smoothstep(0.0003,0.0009,w)); gAlb=mix(gAlb,R_GOLD*0.92*st,hg.x); gMet=mix(gMet,1.0,hg.x); gRou=mix(gRou,0.38,hg.x); gShe*=1.0-hg.x; gH+=0.0013*hg.y*hg.x; gEmi+=uGoldE*hg.x*(0.035+0.12*glow)*mix(1.0,0.3,fr);
        if(vCord>0.5){ gAlb=R_GOLD*0.95; gMet=1.0; gRou=0.30; gEmi=uGoldE*vec3(1.0,1.08,1.22)*(0.10+0.50*glow)*mix(0.55,1.0,vFold.y); gShe=vec3(0.0); gWin=0.0; gAO=1.0; gH=0.0004*sin((m.x+m.y)*L_TAU/0.006)*(1.0-smoothstep(0.0012,0.003,w)); } }`,
    albedo: /* glsl */ `gEmi=vec3(0.0); vec3 cV=normalize(uCam-vWPos); { float nv=abs(dot(normalize(vWNrm),cV)); vec3 sky=r_cosmos(-cV,uCam-uAnchor); capeMat(gl_FrontFacing,nv); gEmi+=sky*uCosmos*gWin*(1.0+1.4*uRide.w+0.25*uBeat.x); } gAlb*=1.0-0.8*gWin; gShe*=1.0-0.6*gWin; gSpec=1.0-0.8*gWin; diffuseColor.rgb=gAlb;`,
    roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH*(1.0-gWin),faceDirection);', emissive: 'totalEmissiveRadiance=gEmi*r_glow();', indirect: 'irradiance*=gAO; radiance*=mix(gAO,1.0,0.25);',
    output: /* glsl */ `{ float zz; vec2 was=r_was(vPrevW,zz); vec3 nV=normalize(normal); float g=pow(1.0-saturate(dot(nV,normalize(vViewPosition))),2.0); outgoingLight+=r_around(nV,was,3.0)*(gShe*5.0*(0.12+0.88*g)+0.6*gMet*R_GOLD)*gAO; vec3 wr; vec4 rim=r_rim(vPrevW,nV,0.5,wr); outgoingLight+=wr*(0.16+3.6*gShe.g)*gAO; outgoingLight=mix(outgoingLight,outgoingLight*0.5+rim.rgb*(vCord>0.5?R_GOLD*1.15:vec3(0.92,0.90,0.90)),rim.w); }`,
  });
  finish(mat, { key: 'cape',
    lights: /* glsl */ `material.specularColorBlended*=gSpec; material.specularF90*=gSpec;
      #ifdef USE_SHEEN
        material.sheenColor=gShe; material.sheenRoughness=0.42;
      #endif`,
    // the stars inside are at infinity: they follow the camera's rotation, not the cloth
    vel: /* glsl */ `{ vec2 vb=r_vel(vWPos,vPrevW); vec4 a=uPrevViewProj*vec4(vWPos,1.0), b=uPrevViewProj*vec4(uCam+(vWPos-uCam)*4000.0,1.0); vec2 vs=clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); gNrmVel.zw=mix(vb,vs,step(0.5,gWin)); }` });
  const depth = depthTwin(U, uniforms, CAPE_VERT, '{ vec3 cP,cN; vec2 cF; r_capeAt(0,cP,cN,cF); transformed=cP; }', 'cape', THREE.DoubleSide); return { mat, depth };
}
/** uv grid plus a gold cord sewn around the open edges */
export function capeGeometry(U: number, V: number) {
  const uv: number[] = [], cord: number[] = [], ix: number[] = []; for (let j = 0; j <= V; j++) for (let i = 0; i <= U; i++) { uv.push(i / U, j / V); cord.push(0, 0, 0, 0); } const at = (i: number, j: number) => j * (U + 1) + i; for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) { const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1); if ((i + j) & 1) ix.push(a, c, b, b, c, d); else ix.push(a, c, d, a, d, b); }
  const K = 6, path = (pts: [number, number][], dir: number, flip: boolean) => { const s = uv.length / 2; pts.forEach(([x, y]) => { for (let k = 0; k <= K; k++) { const t = (k / K) * Math.PI * 2; uv.push(x, y); cord.push(Math.cos(t), Math.sin(t), dir, 1); } }); for (let p = 0; p < pts.length - 1; p++) for (let k = 0; k < K; k++) { const a = s + p * (K + 1) + k, b = a + 1, c = a + K + 1, d = c + 1; if (flip) ix.push(a, c, b, b, c, d); else ix.push(a, b, c, b, d, c); } };
  // dir: 1 = along +v (hem), 2 = along -u, 4 = along +u
  const L = (n: number, f: (t: number) => [number, number]) => Array.from({ length: n + 1 }, (_, k) => f(k / n)); path(L(V, t => [0, t]), 2, false); path(L(U, t => [t, 1]), 1, false); path(L(V, t => [1, t]), 4, true);
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = uv.length / 2; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCord', new THREE.Float32BufferAttribute(cord, 4)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4); return g;
}

const RIB_VERT = /* glsl */ `
${SPLINE}
attribute vec4 aRib; /* column, along 0..1, across -1..1, length */
void r_rib(int off, out vec3 P, out vec3 N){ int b; vec4 w,d; r_bs(aRib.y*float(uClN.y-1),uClN.y,b,w,d); int c=int(aRib.x+0.5); vec3 A=vec3(0.0), B=A, dA=A, dB=A; for(int j=0;j<4;j++){ vec3 a=texelFetch(tCl,ivec2(c,b+j+off),0).xyz, e=texelFetch(tCl,ivec2(c+1,b+j+off),0).xyz; A+=a*w[j]; B+=e*w[j]; dA+=a*d[j]; dB+=e*d[j]; } float t=aRib.z*0.5+0.5; P=mix(A,B,t); N=cross(mix(dA,dB,t),B-A); N/=max(length(N),1e-9); P+=N*0.006*(1.0-aRib.z*aRib.z); vec3 X=normalize(B-A+1e-9); N=normalize(N+X*aRib.z*0.35); }
`;
/** Linen strips with a gold hem; thin enough to let the sun through. */
export function ribbonMaterial(U: SharedUniforms, R: RiderUniforms, own: Record<string, { value: any }>) {
  const mat = new THREE.MeshStandardMaterial({ name: 'ribbon', color: 0xffffff, roughness: 0.86, metalness: 0, side: THREE.DoubleSide }); const uniforms = { ...R, ...own };
  surface(mat, U, {
    key: 'riderRibbon', uniforms, vertexPars: `${RIB_VERT}\nattribute float aHalf; varying vec4 vRib; varying vec3 vPrevW;`,
    vertexNormal: 'vec3 cP,cN; r_rib(0,cP,cN); objectNormal=cN;', vertexTransform: 'transformed=cP; vRib=vec4(aRib.z*aHalf,aRib.y*aRib.w,aHalf,aRib.w); { vec3 pP,pN; r_rib(textureSize(tCl,0).y/2,pP,pN); vPrevW=(uPrevCloth*vec4(pP,1.0)).xyz; }',
    fragmentPars: /* glsl */ `${RIDER_GLSL}\n${BUMP_GLSL}\nvarying vec4 vRib; varying vec3 vPrevW; vec3 gAlb,gEmi; float gRou,gMet,gH;
      void ribMat(){ vec2 m=vRib.xy; float w=max(length(dFdx(m)),length(dFdy(m)))+1e-6; float e=vRib.z-abs(m.x), end=vRib.w-m.y; float sl=l_n3(vec3(m.x*8.0,m.y*3.0,0.4)).r; float t=r_weave(m*640.0,w*640.0); gAlb=mix(vec3(0.60,0.545,0.455),vec3(0.50,0.435,0.345),sl)*(0.85+0.25*t); gRou=0.88; gMet=0.0; gH=0.00022*t; float glow=r_seam(0.3+m.y);
        float g=max(r_ln(e-0.0030,0.0010,w),0.8*r_ln(e-0.0060,0.0004,w)); float z=step(end,0.16)*step(0.03,end); g=max(g,z*max(r_ln(fract(end*32.0)/32.0-0.0156,0.0011,w),r_ln((abs(fract(end*32.0+0.5)-0.5)*2.0-abs(m.x)/max(vRib.z,1e-3)*0.8)*0.010,0.0009,w)));
        g*=mix(1.0,0.4,r_far(w)); gAlb=mix(gAlb,R_GOLD*0.92,g); gMet=g; gRou=mix(gRou,0.36,g); gEmi=uGoldE*g*(0.03+0.16*glow); }`,
    albedo: 'ribMat(); diffuseColor.rgb=gAlb;', roughMetal: 'roughnessFactor=gRou; metalnessFactor=gMet;', normal: 'normal=r_bump(normal,vViewPosition,gH,faceDirection);',
    emissive: /* glsl */ `{ vec3 N=normalize(vWNrm)*faceDirection; float back=max(-dot(N,uSunDir),0.0); totalEmissiveRadiance=gEmi*r_glow()+gAlb*uSunCol*back*(1.0-gMet)*0.055; }`,
    output: /* glsl */ `{ vec3 wr; vec4 rim=r_rim(vPrevW,normalize(normal),0.7,wr); float zz; vec2 was=r_was(vPrevW,zz); /* linen lets the light behind it through */ outgoingLight+=gAlb*(1.0-gMet)*r_back(was,3.0)*0.16; outgoingLight=mix(outgoingLight,outgoingLight*0.5+rim.rgb*0.9,rim.w); }`,
  });
  finish(mat, { key: 'ribbon', vel: 'gNrmVel.zw=r_vel(vWPos,vPrevW);' }); const depth = depthTwin(U, uniforms, RIB_VERT, '{ vec3 cP,cN; r_rib(0,cP,cN); transformed=cP; }', 'ribbon', THREE.DoubleSide); return { mat, depth };
}
export function ribbonGeometry(strips: { len: number; half: number }[], seg: number, cross: number) {
  const a: number[] = [], h: number[] = [], ix: number[] = []; strips.forEach((s, c) => { const o = a.length / 4; for (let j = 0; j <= seg; j++) for (let i = 0; i <= cross; i++) { const v = j / seg; a.push(c * 2, v, (i / cross) * 2 - 1, s.len); h.push(s.half * (1 - 0.35 * v)); } for (let j = 0; j < seg; j++) for (let i = 0; i < cross; i++) { const p = o + j * (cross + 1) + i, q = p + cross + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); } });
  const g = new THREE.BufferGeometry(); g.setIndex(ix); const n = h.length; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aRib', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('aHalf', new THREE.Float32BufferAttribute(h, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4); return g;
}
export const windPush = (s: number) => (46 * s) / (s + 34); export { clamp };
