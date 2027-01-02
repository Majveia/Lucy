import * as THREE from 'three';
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
/** frame-rate independent approach: fraction to move this frame for a time constant tau */
export const damp = (dt: number, tau: number) => 1 - Math.exp(-dt / Math.max(tau, 1e-5));
export const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutBack = (t: number, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const TAU = Math.PI * 2;
/** small deterministic RNG */
export function rng(seed: number) { let a = seed >>> 0; const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return Object.assign(f, { range: (a: number, b: number) => a + (b - a) * f(), int: (n: number) => Math.floor(f() * n), pick: <T>(l: T[]) => l[Math.floor(f() * l.length)], gauss: () => Math.sqrt(-2 * Math.log(Math.max(f(), 1e-9))) * Math.cos(TAU * f()), dir: (o = new THREE.Vector3()) => { const z = f() * 2 - 1, p = f() * TAU, r = Math.sqrt(1 - z * z); return o.set(r * Math.cos(p), r * Math.sin(p), z); } }); }
/** critically damped-ish spring for scalars */
export class Spring { v = 0; constructor(public x = 0, public freq = 3, public zeta = 1) {} step(target: number, dt: number) { const w = this.freq * TAU, n = Math.max(1, Math.ceil(dt * w)); const h = dt / n; for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * this.zeta * w * this.v) * h; this.x += this.v * h; } return this.x; } }
export class Spring3 { v = new THREE.Vector3(); constructor(public x = new THREE.Vector3(), public freq = 3, public zeta = 1) {} step(target: THREE.Vector3, dt: number) { const w = this.freq * TAU, n = Math.max(1, Math.ceil(dt * w)); const h = dt / n; for (let i = 0; i < n; i++) { this.v.x += (w * w * (target.x - this.x.x) - 2 * this.zeta * w * this.v.x) * h; this.v.y += (w * w * (target.y - this.x.y) - 2 * this.zeta * w * this.v.y) * h; this.v.z += (w * w * (target.z - this.x.z) - 2 * this.zeta * w * this.v.z) * h; this.x.addScaledVector(this.v, h); } return this.x; } }
/** rotation whose -Z looks along f with the given up hint */
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function lookQuat(f: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion) { _z.copy(f).negate().normalize(); _x.crossVectors(up, _z); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(_z, _x); _m.makeBasis(_x, _y, _z); return out.setFromRotationMatrix(_m); }
/** smooth 1D value noise for camera breathing etc. */
export function noise1(x: number, seed = 0) { const h = (n: number) => { const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return s - Math.floor(s); }; const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h(i), h(i + 1), u) * 2 - 1; }
