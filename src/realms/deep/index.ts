import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, makeSun } from '../../core/scene-kit';
import { clamp, smooth } from '../../core/math';
import { lead } from '../../play/fx/lead';
import { Eye } from './eye';
import { DeepSky, FAR_SKY } from './sky';
import { Rings } from './rings';
import { AIR_GLSL, Giant } from './giant';
import { Life } from './life';
import { Doors } from './doors';
import { DEEP_GLSL, R0, TH0, tornLeft, DUNES, EYE, GARDEN, NAVE, RP, RS, SEA, from, ringHeight, RIN, ROUT } from './layout';

const SX = R0 * Math.cos(TH0), SZ = R0 * Math.sin(TH0); const H = ringHeight(SX, SZ, { h: 0, r: 0, s: 0 }).h;
/** irradiance of the disc at the road, asleep: amber, and nothing else in this world shines */
const KEY = [7.4, 3.95, 1.45];
const gp = (x: number, z: number, h = 1): [number, number, number] => [x, ringHeight(x, z, { h: 0, r: 0, s: 0 }).h + h, z];
/** a place above the torn ringlets */
const onStream = (r: number, a: number, h: number): [number, number, number] => gp(r * Math.cos(a), r * Math.sin(a), h);
export default class DeepRealm extends Realm {
  readonly id = 'deep' as const; readonly D: Record<string, { value: any }> = { uIgn: { value: 1 } }; eye!: Eye; sky!: DeepSky; rings!: Rings; giant!: Giant; life!: Life; doors!: Doors; private sun!: any; private env!: EnvBaker; private zoom0 = 1; private shy: THREE.Object3D[] = []; private hushed = false;
  /** 0 = everything stopped and nearly dark, 1 = the hub as it is */
  get ignite() { return this.eye?.ignite ?? 1; } set ignite(v: number) { if (this.eye) this.eye.ignite = v; this.D.uIgn.value = v; }
  /** for the opening film: where the Eye is and how large its mass */
  readonly eyePosition = EYE.clone(); readonly eyeRadius = RS;
  async build() {
    const { ctx, D } = this, U = ctx.U; const at = new THREE.Vector3(SX, H + 1.2, SZ);
    /* he drops in: over the lip of the wave, the whole road below him */ this.spawn = { position: new THREE.Vector3(SX, ringHeight(SX, SZ - 26, { h: 0, r: 0, s: 0 }).h + 21, SZ - 26), yaw: 0, pitch: 0.015, speed: 22 }; this.near = 0.15; this.far = 42000; this.physics = { ...this.physics, gravity: 18, cruise: 90, surge: 420, hover: 0.7, center: new THREE.Vector3(2900, 500, -900), radius: 7000 };
    this.look = defaultLook({ exposure: 1, autoExposure: 0.85, autoMin: 0.3, autoMax: 1.15, autoKey: 0.1, saturation: 1, bloom: 0.1, motionBlur: 0.6 }); U.uSunDir.value.copy(EYE).sub(at).normalize(); U.uSunCol.value.set(KEY[0], KEY[1], KEY[2]);
    this.sun = makeSun(ctx, { reach: 150, intensity: 1 }); this.sun.position.copy(U.uSunDir.value); this.scene.add(this.sun);
    this.eye = new Eye(ctx, D, at); this.sky = new DeepSky(ctx, D); this.rings = new Rings(ctx, D, this.sun); this.giant = new Giant(ctx, D); this.fx.add(this.eye.build()); await this.sky.bake(); this.scene.add(this.sky.dome); this.fx.add(this.sky.stars); await ctx.breathe();
    this.rings.build(this.scene, this.fx); await ctx.breathe(); await this.giant.build(this.scene, this.fx, this.rings.U);
    // the whales go round between us and the Eye; the first one starts to the right of it
    const nS = this.scene.children.length, nF = this.fx.children.length; this.life = new Life(ctx, D, at); const ring = (r: number, c: THREE.Vector3, ry: number, n = 9) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector3(c.x + Math.cos(a) * r, c.y + Math.sin(a * 2 + 1) * ry, c.z + Math.sin(a) * r * 0.8); }); const over = (r: number, x: number, z: number, h: number, n = 10) => Array.from({ length: n }, (_, i) => { const a = -(i / n) * Math.PI * 2; const X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r * 1.5; return new THREE.Vector3(X, ringHeight(X, Z, { h: 0, r: 0, s: 0 }).h + h * (1 + 0.6 * Math.sin(a * 3)), Z); });
    this.life.build(this.scene, this.fx, [from(25, -11.5, 1000), from(14, -5.5, 1160), from(5, 2, 1400), from(-3, 7, 1850), from(-9, 5, 2400), from(-10, -8, 2900), from(6, -20, 2700), from(26, -26, 1900), from(37, -19, 1200)], [
      { path: over(250, SX + 250, SZ - 520, 34), n: 380, size: 2.0, spread: 62, t0: 6, v: 24, color: new THREE.Color(0.45, 0.78, 1) }, { path: ring(300, from(23, -6, 980), 60), n: 420, size: 2.4, spread: 40, t0: 0, v: 30, color: new THREE.Color(0.62, 0.6, 1) }, { path: ring(260, SEA, 60), n: 360, size: 1.8, spread: 26, t0: 0, v: 22, color: new THREE.Color(0.25, 0.85, 1) }]); await ctx.breathe();
    this.doors = new Doors(ctx, D); this.doors.nave(this.scene, this.fx, NAVE, at); await ctx.breathe(); this.doors.sea(this.scene, this.fx, SEA, at); await ctx.breathe(); this.doors.garden(this.scene, this.fx, GARDEN, at); await ctx.breathe(); this.doors.dunes(this.scene, this.fx, DUNES, at); await ctx.breathe();
    /* whales and doors stay out of the opening film (ctx.story.film) */ this.shy = [...this.scene.children.slice(nS), ...this.fx.children.slice(nF)];
    // the doors: each looks back at the place where the rider wakes up
    const door = (to: any, p: THREE.Vector3, radius: number, o: any = {}) => ({ to, position: p.clone(), normal: at.clone().sub(p).normalize(), radius, ...o }); this.gates = [door('nave', NAVE, 30), door('sea', SEA, 26), door('garden', GARDEN, 24), door('dunes', DUNES, 34), door('eye', EYE, 40, { open: () => ctx.story.awakened.size >= 4, style: 'bare' })];
    // strings of star dust from the first look to every door that has a world behind it (src/play/fx/lead.ts)
    this.paths = this.gates.filter(g => g.to !== 'eye').map((g, i) => lead(at, g, (x, z) => { const r = Math.hypot(x, z); return r > RIN && r < ROUT ? ringHeight(x, z, { h: 0, r: 0, s: 0 }).h : undefined; }, i));
    // and one that is the road itself: down the wave, along the ringlet, over a gap and up the torn stream towards the Eye
    const on = (r: number, a: number, h: number) => new THREE.Vector3(...gp(r * Math.cos(a), r * Math.sin(a), h)); const road: THREE.Vector3[] = []; for (let i = 0; i <= 7; i++) road.push(on(3236 + 26 * Math.sin(i * 1.3), TH0 - 0.05 - i * 0.075, 1.6 + (i % 3 === 2 ? 9 : 0))); road.push(on(3345, -0.10, 34), on(3620, -0.19, 60), on(3900, -0.28, 14)); for (let i = 0; i <= 9; i++) road.push(on(3905 + i * 14, -0.36 - i * 0.092, 2.2 + 5 * Math.max(0, Math.sin(i * 1.9))));
    this.paths.push({ points: road, count: 96, color: 0xffc46a });
    this.aerial = { glsl: DEEP_GLSL + AIR_GLSL + 'vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ vec3 L,T; air(ro,rd,sky?1e6:d,l_blue(gl_FragCoord.xy,uFrame).x,L,T); return c*T+L; }', uniforms: D };
    // what the rider and the ice reflect: the galaxy, the banded wall of the giant with its blue air, the road below, and the Eye
    this.env = new EnvBaker(ctx.renderer, U, DEEP_GLSL + FAR_SKY + /* glsl */ `uniform vec3 uAt, uKey; vec3 env(vec3 d){ vec3 c=skyFar(d)*1.2; vec3 Ld=LDIR(uAt); float s=-dot(uAt,d); vec3 q=uAt+d*s; float b=length(q)-RP; if(s>0.0){ if(b<0.0){ float t=s-sqrt(max(RP*RP-l_sq(b+RP),0.0)); vec3 n=normalize(uAt+d*t); c=uKey*vec3(0.30,0.24,0.22)*0.14*max(dot(n,LDIR(n*RP)),0.0)*(0.6+0.4*sin(n.y*22.0))+vec3(0.0012,0.0030,0.0075); } c+=vec3(0.05,0.16,0.42)*0.16*exp(-l_sq((b-40.0)/70.0)); } if(d.y<0.0){ float t=uAt.y/max(-d.y,0.02); c=uKey*vec3(0.62,0.66,0.72)*(0.020+0.16*pow(max(dot(d,Ld)*0.5+0.5,0.0),6.0))+vec3(0.004,0.010,0.024); } float e=acos(clamp(dot(d,Ld),-1.0,1.0)); c+=uKey*(0.55*exp(-l_sq((e-0.15)/0.055))+0.012*exp(-e*2.2)); return c; }`, { ...D, uAt: { value: at }, uKey: { value: new THREE.Vector3(...KEY) }, uGal: this.sky.U.uGal }); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 1;
    const E = EYE; const by = (p: THREE.Vector3, k: number, side: number, up: number): [number, number, number] => { const d = at.clone().sub(p).normalize(), r = new THREE.Vector3(0, 1, 0).cross(d).normalize(); return p.clone().addScaledVector(d, k).addScaledVector(r, side).add(new THREE.Vector3(0, up, 0)).toArray() as any; }; this.views = {
      nave: { pos: by(NAVE, 620, -230, -60), target: [NAVE.x, NAVE.y + 40, NAVE.z], fov: 55, bare: true }, sea: { pos: by(SEA, 380, 150, 40), target: by(SEA, -140, 0, 0), fov: 58, bare: true }, garden: { pos: by(GARDEN, 460, 190, 60), target: by(GARDEN, -60, 0, 60), fov: 60, bare: true }, dunes: { pos: by(DUNES, 560, -260, 10), target: by(DUNES, -60, 0, -130), fov: 58, bare: true },
      spawn: {}, wide: { pos: [SX + 900, 1500, SZ + 1500], target: [900, 0, -900], fov: 60, bare: true }, eye: { pos: [SX + 200, 700, 200], target: [E.x, E.y, E.z], fov: 40, bare: true }, eyeClose: { pos: onStream(4150, -0.70, 70), target: [E.x, E.y - 120, E.z], fov: 62, bare: true }, stream: { pos: from(16, -1, 2300).toArray() as any, target: from(-2, 6, 6200).toArray() as any, fov: 58, bare: true },
      whale: { pos: from(29, -3, 470).toArray() as any, target: from(17, -5, 1080).toArray() as any, fov: 58, bare: true }, giant: { pos: [SX - 400, 620, SZ + 300], target: [300, 300, -900], fov: 60, bare: true }, rings: { player: { pos: gp(SX + 420, SZ - 760), yaw: -0.2, pitch: -0.05, speed: 90 }, t: 1.2 }, road: { player: { pos: gp(R0 * Math.cos(0.16), R0 * Math.sin(0.16)), yaw: -0.16, pitch: -0.04, speed: 90 }, t: 1 }, above: { pos: [SX, 420, SZ + 60], target: [SX + 200, 0, SZ - 900], fov: 60, bare: true },
    };
  }
  enter() { this.zoom0 = this.ctx.rig.zoom; this.ctx.rig.zoom = 2; this.rings.teleport(); } exit() { this.ctx.rig.zoom = this.zoom0; }
  update(dt: number, t: number) {
    const { ctx } = this, a = ctx.story.awakened, U = ctx.U, p = ctx.player.pos; this.eye.update(dt, t, [a.has('nave'), a.has('sea'), a.has('garden'), a.has('dunes')]); this.giant.update(t); this.rings.update(dt); this.life.update(dt, t); { const hush = !!(ctx.story as any).film; if (hush || this.hushed) { this.hushed = hush; for (const o of this.shy) o.visible = !hush; } } this.life.opens(this.rings.U.uWhA.value, this.rings.U.uWhB.value);
    // the disc is the only light: its direction from where the rider is, its colour as the giant's air leaves it there
    const dx = EYE.x - p.x, dy = EYE.y - p.y, dz = EYE.z - p.z, D2 = Math.max(dx * dx + dy * dy + dz * dz, 1), dl = Math.sqrt(D2), sd = U.uSunDir.value as THREE.Vector3; sd.set(dx / dl, dy / dl, dz / dl); this.sun.position.copy(sd); const key = this.eye.key; U.uSunCol.value.set(KEY[0] * key, KEY[1] * key * (1 + 0.25 * this.eye.wake), KEY[2] * key * (1 + 0.9 * this.eye.wake));
    const s = p.dot(sd), qx = p.x - sd.x * s, qy = p.y - sd.y * s, qz = p.z - sd.z * s; const k = Math.exp(-clamp((Math.hypot(qx, qy, qz) - RP) / 50, -7, 30)), w = 1 - smooth(-90, 90, s), fall = Math.min((7600 * 7600) / D2, 3.4); const T = (b: number) => (1 + (Math.exp(-b * k) - 1) * w) * fall; const c = (U.uSunCol.value as THREE.Color | THREE.Vector3).toArray(), ig = this.D.uIgn.value; this.sun.color.setRGB(c[0] * T(0.5) * ig, c[1] * T(1.45) * ig, c[2] * T(4) * ig); this.sun.intensity = 1;
    const h = p.y - this.rings.height(p.x, p.z); const tau = this.rings.tau(Math.hypot(p.x, p.z)) * tornLeft(Math.hypot(p.x, p.z), Math.atan2(p.z, p.x)); this.physics.gravity = h > -8 && tau > 0.09 ? 20 * (1 - smooth(14, 90, h)) : 0;
  }
  ground(p: THREE.Vector3): GroundHit | null { return this.rings.ground(p); }
  /** every door is a free passage through whatever it is set in: a drop of ocean, a small planet, a wall of glass */
  private passage(p: THREE.Vector3) { for (const g of this.gates) { const dx = p.x - g.position.x, dy = p.y - g.position.y, dz = p.z - g.position.z, R = g.radius, s = dx * g.normal.x + dy * g.normal.y + dz * g.normal.z; if (s < R * 5 && s > -R * 16 && dx * dx + dy * dy + dz * dz - s * s < R * R * 1.6) return true; } return false; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { const a = this.giant.collide(p, r, push), b = this.rings.collide(p, r, push), c = this.life.collide(p, r, push), d = !this.passage(p) && this.doors.collide(p, r, push); return a || b || c || d; }
  /** Silence, the sleeping Eye dead centre; at 6.2 s it ignites, the lens is thrown back over the crest and finds the rider. The caller drives nothing: `ignite` follows the clock. */
  titleShot(): CineShot {
    const S = this.spawn.position, up = new THREE.Vector3(0, 1, 0), f = EYE.clone().sub(S).normalize(), flat = f.clone().setY(0).normalize(), right = flat.clone().cross(up).normalize(); const a = new THREE.Vector3(), drop = 6.2, self = this;
    return { duration: 14, blendIn: 0, blendOut: 2, letterbox: 1, eval(t, s) { const k = clamp((t - drop) / 5.4), e = 1 - Math.pow(1 - k, 3), pre = smooth(0, drop, t); self.ignite = t < drop ? 0 : clamp((t - drop) / 2.6); s.pos.copy(S).addScaledVector(flat, 2 * pre - 26 * e).addScaledVector(right, 9 * e * Math.sin(k * 2.2)).addScaledVector(up, 22 + 7 * e); s.target.copy(s.pos).addScaledVector(f, 100); a.copy(S).addScaledVector(flat, 90).addScaledVector(up, 14); s.target.lerp(a, 0.55 * smooth(0.15, 1, k)); s.fov = 30 + 30 * e; s.roll = 0.05 * Math.sin(k * Math.PI); s.dof = 0; } };
  }
  dispose() { super.dispose(); this.sky.dispose(); this.rings.dispose(); this.env.dispose(); }
}
