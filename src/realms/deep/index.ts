import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, makeSun } from '../../core/scene-kit';
import { clamp, smooth } from '../../core/math';
import { Eye } from './eye';
import { DeepSky, FAR_SKY, sunCard } from './sky';
import { Rings } from './rings';
import { AIR_GLSL, Giant } from './giant';
import { Life } from './life';
import { Doors } from './doors';
import { DEEP_GLSL, R0, TH0, SUN, DUNES, EYE, GARDEN, NAVE, RP, SEA, from, ringHeight } from './layout';

const SX = R0 * Math.cos(TH0), SZ = R0 * Math.sin(TH0); const H = ringHeight(SX, SZ, { h: 0, r: 0, s: 0 }).h;
const gp = (x: number, z: number, h = 1): [number, number, number] => [x, ringHeight(x, z, { h: 0, r: 0, s: 0 }).h + h, z];
export default class DeepRealm extends Realm {
  readonly id = 'deep' as const; readonly D: Record<string, { value: any }> = { uIgn: { value: 1 } }; eye!: Eye; sky!: DeepSky; rings!: Rings; giant!: Giant; life!: Life; doors!: Doors; private sun!: any; private env!: EnvBaker; private zoom0 = 1; private flash = new THREE.Color();
  /** 0 = everything stopped and nearly dark, 1 = the hub as it is */
  get ignite() { return this.eye?.ignite ?? 1; } set ignite(v: number) { if (this.eye) this.eye.ignite = v; this.D.uIgn.value = v; }
  async build() {
    const { ctx, D } = this, U = ctx.U; const at = new THREE.Vector3(SX, H + 1.2, SZ);
    this.spawn = { position: at, yaw: 0, pitch: 0.03, speed: 0 }; this.near = 0.15; this.far = 42000; this.physics = { ...this.physics, gravity: 18, cruise: 90, surge: 420, hover: 0.7, center: new THREE.Vector3(2900, 500, -900), radius: 7000 };
    this.look = defaultLook({ exposure: 1, autoExposure: 0.85, autoMin: 0.3, autoMax: 1.15, autoKey: 0.1, saturation: 1, bloom: 0.1, motionBlur: 0.6 }); U.uSunDir.value.copy(SUN); U.uSunCol.value.set(7.0, 6.7, 6.3);
    this.sun = makeSun(ctx, { reach: 150, intensity: 1 }); this.sun.position.copy(SUN); this.scene.add(this.sun);
    this.eye = new Eye(ctx, D, at); this.sky = new DeepSky(ctx, D); this.rings = new Rings(ctx, D, this.sun); this.giant = new Giant(ctx, D); this.fx.add(this.eye.build()); await this.sky.bake(); this.scene.add(this.sky.dome); this.fx.add(this.sky.stars, sunCard(ctx, D)); await ctx.breathe();
    this.rings.build(this.scene, this.fx); await ctx.breathe(); await this.giant.build(this.scene, this.fx, this.rings.U);
    // the whales go round between us and the Eye; the first one starts to the right of it
    this.life = new Life(ctx, D, at); const ring = (r: number, c: THREE.Vector3, ry: number, n = 9) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector3(c.x + Math.cos(a) * r, c.y + Math.sin(a * 2 + 1) * ry, c.z + Math.sin(a) * r * 0.8); }); const over = (r: number, x: number, z: number, h: number, n = 10) => Array.from({ length: n }, (_, i) => { const a = -(i / n) * Math.PI * 2; const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r * 1.5; return new THREE.Vector3(X, ringHeight(X, Z, { h: 0, r: 0, s: 0 }).h + h * (1 + 0.6 * Math.sin(a * 3)), Z); });
    this.life.build(this.scene, this.fx, [from(25, 19, 1750), from(15, 16.5, 1650), from(5, 14, 1700), from(-5, 15, 2050), from(-9, 22, 2900), from(6, 31, 3500), from(26, 32, 3300), from(38, 27, 2500)], [
      { path: over(210, SX + 230, SZ - 430, 26), n: 420, size: 1.5, spread: 24, t0: 14, v: 24, color: new THREE.Color(0.45, 0.78, 1) }, { path: ring(520, from(14, 17, 1700), 90), n: 420, size: 2.4, spread: 40, t0: 0, v: 30, color: new THREE.Color(0.62, 0.6, 1) }, { path: ring(260, SEA, 60), n: 360, size: 1.8, spread: 26, t0: 0, v: 22, color: new THREE.Color(0.25, 0.85, 1) }]); await ctx.breathe();
    this.doors = new Doors(ctx, D); this.doors.nave(this.scene, this.fx, NAVE, at); await ctx.breathe(); this.doors.sea(this.scene, this.fx, SEA, at); await ctx.breathe(); this.doors.garden(this.scene, this.fx, GARDEN, at); await ctx.breathe(); this.doors.dunes(this.scene, this.fx, DUNES, at); await ctx.breathe();
    // the doors: each looks back at the place where the rider wakes up
    const door = (to: any, p: THREE.Vector3, radius: number, o: any = {}) => ({ to, position: p.clone(), normal: at.clone().sub(p).normalize(), radius, ...o }); this.gates = [door('nave', NAVE, 30), door('sea', SEA, 26), door('garden', GARDEN, 24), door('dunes', DUNES, 34), door('eye', EYE, 40, { open: () => ctx.story.awakened.size >= 4, style: 'bare' })];
    this.aerial = { glsl: DEEP_GLSL + AIR_GLSL + 'vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ vec3 L,T; air(ro,rd,sky?1e6:d,l_blue(gl_FragCoord.xy,uFrame).x,L,T); return c*T+L; }', uniforms: D };
    // what the rider and the ice reflect: the galaxy, the bright limb with the sun behind it, the lit road below, the Eye
    this.env = new EnvBaker(ctx.renderer, U, DEEP_GLSL + FAR_SKY + /* glsl */ `uniform vec3 uAt; vec3 env(vec3 d){ vec3 c=skyFar(d)*1.4+vec3(0.0035,0.0055,0.011); float s=-dot(uAt,d); vec3 q=uAt+d*s; float b=length(q)-RP; if(s>0.0){ if(b<0.0) c=vec3(0.002,0.003,0.006); float g=max(dot(normalize(q),uSunDir),0.0); c+=vec3(1.0,0.62,0.30)*4.5*exp(-abs(b)/70.0)*pow(g,10.0)+vec3(0.35,0.55,1.0)*0.6*exp(-l_sq((b-60.0)/60.0))*pow(g,3.0); } if(d.y<0.0){ float t=uAt.y/max(-d.y,0.02); vec3 p=uAt+d*min(t,4000.0); c=vec3(0.42,0.47,0.55)*dSunT(p)*(0.34+0.7*pow(max(dot(d,uSunDir),0.0),3.0)); } float e=acos(clamp(dot(d,normalize(uEye.xyz-uAt)),-1.0,1.0)); c+=vec3(1.0,0.45,0.16)*0.35*exp(-l_sq((e-0.16)/0.05)); return c; }`, { ...D, uAt: { value: at }, uGal: this.sky.U.uGal }); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 1;
    const E = EYE; const by = (p: THREE.Vector3, k: number, side: number, up: number): [number, number, number] => { const d = at.clone().sub(p).normalize(), r = new THREE.Vector3(0, 1, 0).cross(d).normalize(); return p.clone().addScaledVector(d, k).addScaledVector(r, side).add(new THREE.Vector3(0, up, 0)).toArray() as any; }; this.views = {
      nave: { pos: by(NAVE, 620, -230, -60), target: [NAVE.x, NAVE.y + 40, NAVE.z], fov: 55, bare: true }, sea: { pos: by(SEA, 380, 150, 40), target: by(SEA, -140, 0, 0), fov: 58, bare: true }, garden: { pos: by(GARDEN, 460, 190, 60), target: by(GARDEN, -60, 0, 60), fov: 60, bare: true }, dunes: { pos: by(DUNES, 560, -260, 10), target: by(DUNES, -60, 0, -130), fov: 58, bare: true },
      spawn: {}, wide: { pos: [SX + 900, 1500, SZ + 1500], target: [900, 0, -900], fov: 60, bare: true }, eye: { pos: [SX + 200, 500, 200], target: [E.x, E.y, E.z], fov: 38, bare: true }, eyeClose: { pos: [E.x - 300, E.y + 260, E.z + 2300], target: [E.x, E.y, E.z], fov: 60, bare: true },
      whale: { pos: from(30, 15.5, 1420).toArray() as any, target: from(23, 18.6, 1760).toArray() as any, fov: 50, bare: true }, giant: { pos: [SX - 400, 620, SZ + 300], target: [300, 300, -900], fov: 60, bare: true }, rings: { player: { pos: gp(SX + 420, SZ - 760), yaw: -0.2, pitch: -0.05, speed: 90 }, t: 1.2 }, above: { pos: [SX, 420, SZ + 60], target: [SX + 200, 0, SZ - 900], fov: 60, bare: true },
    };
  }
  enter() { this.zoom0 = this.ctx.rig.zoom; this.ctx.rig.zoom = 2; this.rings.teleport(); } exit() { this.ctx.rig.zoom = this.zoom0; }
  update(dt: number, t: number) {
    const { ctx } = this, a = ctx.story.awakened, U = ctx.U, p = ctx.player.pos; this.eye.update(dt, t, [a.has('nave'), a.has('sea'), a.has('garden'), a.has('dunes')]); this.giant.update(t); this.rings.update(dt); this.life.update(dt, t);
    // the key light of the rider: the sun as the giant's air leaves it at this very place
    const s = p.dot(SUN), qx = p.x - SUN.x * s, qy = p.y - SUN.y * s, qz = p.z - SUN.z * s; const k = Math.exp(-clamp((Math.hypot(qx, qy, qz) - RP) / 50, -7, 30)), w = 1 - smooth(-90, 90, s); const T = (b: number) => 1 + (Math.exp(-b * k) - 1) * w; const c = (U.uSunCol.value as THREE.Color | THREE.Vector3).toArray(), ig = this.D.uIgn.value; this.sun.color.setRGB(c[0] * T(0.5) * ig, c[1] * T(1.45) * ig, c[2] * T(4) * ig); this.sun.intensity = 1;
    const h = p.y - this.rings.height(p.x, p.z); const tau = this.rings.tau(Math.hypot(p.x, p.z)); this.physics.gravity = h > -8 && tau > 0.09 ? 20 * (1 - smooth(14, 90, h)) : 0;
  }
  ground(p: THREE.Vector3): GroundHit | null { return this.rings.ground(p); }
  /** every door is a free passage through whatever it is set in: a drop of ocean, a small planet, a wall of glass */
  private passage(p: THREE.Vector3) { for (const g of this.gates) { const dx = p.x - g.position.x, dy = p.y - g.position.y, dz = p.z - g.position.z, R = g.radius, s = dx * g.normal.x + dy * g.normal.y + dz * g.normal.z; if (s < R * 5 && s > -R * 16 && dx * dx + dy * dy + dz * dz - s * s < R * R * 1.6) return true; } return false; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { const a = this.giant.collide(p, r, push), b = this.rings.collide(p, r, push), c = this.life.collide(p, r, push), d = !this.passage(p) && this.doors.collide(p, r, push); return a || b || c || d; }
  titleShot(): CineShot | null { return null; }
  dispose() { super.dispose(); this.sky.dispose(); this.rings.dispose(); this.env.dispose(); }
}
