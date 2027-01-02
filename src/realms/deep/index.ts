import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, makeSun } from '../../core/scene-kit';
import { clamp, damp, smooth } from '../../core/math';
import { lead } from '../../play/fx/lead';
import { Eye } from './eye';
import { DeepSky, FAR_SKY } from './sky';
import { Rings } from './rings';
import { AIR_GLSL, Giant } from './giant';
import { Life } from './life';
import { Doors } from './doors';
import { Stones } from './stones';
import { Curtain } from './curtain';
import { DEEP_GLSL, EYE_D, GAZE, onRiver, R0, TH0, DUNES, EYE, GARDEN, NAVE, RP, RS, SEA, from, ringHeight, RIN, ROUT } from './layout';

const SX = R0 * Math.cos(TH0), SZ = R0 * Math.sin(TH0); const H = ringHeight(SX, SZ, { h: 0, r: 0, s: 0 }).h;
/** irradiance of the disc at the road, asleep: amber, and nothing else in this world shines */
const KEY = [7.4, 3.95, 1.45];
/** how far the lens stands off in flight and on the ice */
const AIR = 0.80, ICE = 0.80;
const gp = (x: number, z: number, h = 1): [number, number, number] => [x, ringHeight(x, z, { h: 0, r: 0, s: 0 }).h + h, z];
/** a place above the river: radius in the profile, metres of travel, height; and the look along it */
const river = (r: number, t: number, h: number): [number, number, number] => { const q = onRiver(r, t); return gp(q.x, q.z, h); };
const GA = (GAZE * Math.PI) / 180, GX = Math.sin(GA), GZ = -Math.cos(GA);
const FW = new THREE.Vector3(), TO = new THREE.Vector3();
export default class DeepRealm extends Realm {
  readonly id = 'deep' as const; readonly D: Record<string, { value: any }> = { uIgn: { value: 1 }, uTurn: { value: new THREE.Vector4() }, uWhA: { value: new THREE.Vector4(0, -1e5, 0, 1) }, uWhB: { value: new THREE.Vector4(0, -1e5, 1, 0) }, uWhC: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -1e5, 0, 0)) }, uWhL: { value: new THREE.Vector4() } }; eye!: Eye; sky!: DeepSky; rings!: Rings; giant!: Giant; life!: Life; doors!: Doors; stones!: Stones; curtain!: Curtain; private sun!: any; private env!: EnvBaker; private zoom0 = 1;
  /** 0 = everything stopped and nearly dark, 1 = the hub as it is */
  get ignite() { return this.eye?.ignite ?? 1; } set ignite(v: number) { if (this.eye) this.eye.ignite = v; this.D.uIgn.value = v; }
  /** for the opening film: where the Eye is and how large its mass */
  readonly eyePosition = EYE.clone(); readonly eyeRadius = RS;
  async build() {
    const { ctx, D } = this, U = ctx.U; const at = new THREE.Vector3(SX, H + 1.2, SZ);
    /* he comes out of the film standing on the road, on the crest of the great wave, in the giant's shadow; two seconds later he rides down into the light */ this.spawn = { position: new THREE.Vector3(SX + 26 * GX, ringHeight(SX + 26 * GX, SZ + 26 * GZ, { h: 0, r: 0, s: 0 }).h + 1.0, SZ + 26 * GZ), yaw: -GA, pitch: -0.03, speed: 46 }; this.near = 0.15; this.far = 60000; this.physics = { ...this.physics, gravity: 18, cruise: 90, surge: 420, hover: 0.7, center: new THREE.Vector3(4900, 800, -4200), radius: 9800 };
    this.look = defaultLook({ exposure: 1, autoExposure: 0.85, autoMin: 0.3, autoMax: 1.15, autoKey: 0.1, saturation: 1, bloom: 0.1, motionBlur: 0.28 }); U.uSunDir.value.copy(EYE).sub(at).normalize(); U.uSunCol.value.set(KEY[0], KEY[1], KEY[2]);
    this.sun = makeSun(ctx, { reach: 64, intensity: 1 }); this.sun.position.copy(U.uSunDir.value); this.scene.add(this.sun);
    this.stones = new Stones(ctx, D); Object.assign(D, this.stones.U); this.eye = new Eye(ctx, D, at); this.sky = new DeepSky(ctx, D); this.rings = new Rings(ctx, D, this.sun); this.giant = new Giant(ctx, D); this.fx.add(this.eye.build()); await this.sky.bake(); this.scene.add(this.sky.dome); this.fx.add(this.sky.stars); await ctx.breathe();
    this.rings.build(this.scene, this.fx); this.stones.build(this.scene); await ctx.breathe(); this.curtain = new Curtain(ctx, D, this.rings.U); await this.curtain.build(this.fx); await ctx.breathe(); await this.giant.build(this.scene, this.fx, this.rings.U);
    // she comes when he comes; her courses are written in his frame (whale.ts). At the door of the sea lives a shoal
    this.life = new Life(ctx, D, at); const ring = (r: number, c: THREE.Vector3, ry: number, n = 9) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return new THREE.Vector3(c.x + Math.cos(a) * r, c.y + Math.sin(a * 2 + 1) * ry, c.z + Math.sin(a) * r * 0.8); });
    await this.life.build(this.scene, this.fx, [{ path: ring(260, SEA, 60), n: 360, size: 1.8, spread: 26, t0: 0, v: 22, color: new THREE.Color(0.25, 0.85, 1) }]); await ctx.breathe();
    this.doors = new Doors(ctx, D); this.doors.nave(this.scene, this.fx, NAVE, at); await ctx.breathe(); this.doors.sea(this.scene, this.fx, SEA, at); await ctx.breathe(); this.doors.garden(this.scene, this.fx, GARDEN, at); await ctx.breathe(); this.doors.dunes(this.scene, this.fx, DUNES, at); this.stones.isles(this.scene, this.doors.places()); await ctx.breathe();
    // the doors: each looks back at the place where the rider wakes up
    const door = (to: any, p: THREE.Vector3, radius: number, o: any = {}) => ({ to, position: p.clone(), normal: at.clone().sub(p).normalize(), radius, ...o }); this.gates = [door('nave', NAVE, 30, { normal: this.doors.naveN.clone() }), door('sea', SEA, 26), door('garden', GARDEN, 24), door('dunes', DUNES, 34), door('eye', EYE, 40, { open: () => ctx.story.awakened.size >= 4, style: 'bare' })];
    // strings of star dust from the first look to every door that has a world behind it (src/play/fx/lead.ts)
    this.paths = this.gates.filter(g => g.to !== 'eye').map((g, i) => lead(at, g, (x, z) => { const r = Math.hypot(x, z); return r > RIN && r < ROUT ? ringHeight(x, z, { h: 0, r: 0, s: 0 }).h : undefined; }, i));
    // and one that is the road itself: down the wave and along the river, from ringlet to ringlet, into the hole
    const road: THREE.Vector3[] = []; /* it begins where the great stones end: before that the road itself is the way */ for (let i = 0; i <= 12; i++) road.push(new THREE.Vector3(...river(3200 + 46 * Math.sin(i * 1.1), 3080 + i * 150, 2 + 9 * Math.max(0, Math.sin(i * 1.7)))));
    this.paths.push({ points: road, count: 48, color: 0xffc46a });
    this.aerial = { glsl: DEEP_GLSL + AIR_GLSL + 'vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ vec3 L,T; air(ro,rd,sky?1e6:d,l_blue(gl_FragCoord.xy,uFrame).x,L,T); return c*T+L; }', uniforms: D };
    // what the rider and the ice reflect: the galaxy, the banded wall of the giant with its blue air, the road below, and the Eye
    this.env = new EnvBaker(ctx.renderer, U, DEEP_GLSL + FAR_SKY + /* glsl */ `uniform vec3 uAt, uKey; vec3 env(vec3 d){ vec3 c=skyFar(d)*1.2; vec3 Ld=LDIR(uAt); float s=-dot(uAt,d); vec3 q=uAt+d*s; float b=length(q)-RP; if(s>0.0){ if(b<0.0){ float t=s-sqrt(max(RP*RP-l_sq(b+RP),0.0)); vec3 n=normalize(uAt+d*t); c=uKey*vec3(0.30,0.24,0.22)*0.14*max(dot(n,LDIR(n*RP)),0.0)*(0.6+0.4*sin(n.y*22.0))+vec3(0.0012,0.0030,0.0075); } c+=vec3(0.05,0.16,0.42)*0.16*exp(-l_sq((b-40.0)/70.0)); } if(d.y<0.0){ float t=uAt.y/max(-d.y,0.02); c=uKey*vec3(0.62,0.66,0.72)*(0.020+0.16*pow(max(dot(d,Ld)*0.5+0.5,0.0),6.0))+vec3(0.004,0.010,0.024); } float e=acos(clamp(dot(d,Ld),-1.0,1.0)); c+=uKey*(0.55*exp(-l_sq((e-0.15)/0.055))+0.012*exp(-e*2.2)); return c; }`, { ...D, uAt: { value: at }, uKey: { value: new THREE.Vector3(...KEY) }, uGal: this.sky.U.uGal }); this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 1;
    const E = EYE; const by = (p: THREE.Vector3, k: number, side: number, up: number): [number, number, number] => { const d = at.clone().sub(p).normalize(), r = new THREE.Vector3(0, 1, 0).cross(d).normalize(); return p.clone().addScaledVector(d, k).addScaledVector(r, side).add(new THREE.Vector3(0, up, 0)).toArray() as any; }; this.views = {
      nave: { pos: by(NAVE, 900, -240, -150), target: by(NAVE, 0, 40, -40), fov: 54, bare: true }, sea: { pos: by(SEA, 560, 190, 30), target: by(SEA, -140, -20, -70), fov: 54, bare: true }, garden: { pos: by(GARDEN, 640, 230, -40), target: by(GARDEN, -60, 10, 10), fov: 56, bare: true }, dunes: { pos: by(DUNES, 860, -330, -40), target: by(DUNES, -60, 20, -190), fov: 54, bare: true },
      spawn: {}, wide: { pos: [SX + 1500, 1900, SZ + 2600], target: [2400, 300, -1500], fov: 60, bare: true }, eye: { pos: from(GAZE, 6, 900).toArray() as any, target: [E.x, E.y - 300, E.z], fov: 60, bare: true }, eyeClose: this.afar(river(2860, 1180, 262)), stream: { pos: from(GAZE + 30, 12, 1500).toArray() as any, target: river(3300, 3300, 200), fov: 60, bare: true },
      whale: this.meeting(), giant: { pos: [SX - 200, 700, SZ + 200], target: [500, 300, -700], fov: 60, bare: true }, rings: { player: { pos: river(3200, 1480, 1), yaw: onRiver(3200, 1480).yaw + 0.02, pitch: -0.02, speed: 90 }, t: 1.2 }, road: { player: { pos: river(3200, 420, 1), yaw: onRiver(3200, 420).yaw, pitch: -0.03, speed: 90 }, t: 1 }, above: { pos: [SX, 620, SZ + 260], target: river(3200, 1500, 0), fov: 60, bare: true },
    };
  }
  /** the whole of it from a height over the road, and she, far out, a sickle of blue before the blade */
  private afar(c: [number, number, number]) { const C = new THREE.Vector3(...c), F = EYE.clone().sub(C).normalize(), yaw = Math.atan2(-F.x, -F.z), f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), r = new THREE.Vector3(-f.z, 0, f.x), a = 0.24, d = 2350; /* where she is at that second, seen from him: 26 right, 68 up, 378 ahead */ const P = C.clone().addScaledVector(f, d * Math.cos(a) - 378).addScaledVector(r, d * Math.sin(a) - 26); P.y += d * (F.y + 0.022) - 68; return { player: { pos: P.toArray() as [number, number, number], yaw, pitch: 0, speed: 0 }, t: 15, pos: c, target: [EYE.x + 260, EYE.y + 140, EYE.z + 120] as [number, number, number], fov: 70, bare: true }; }
  /** the whale before the disc, and he a small figure under her, on the road that she lights */
  private meeting() { const q = onRiver(3200, 1240), y = ringHeight(q.x, q.z, { h: 0, r: 0, s: 0 }).h, yaw = q.yaw + 0.02, fx = -Math.sin(yaw), fz = -Math.cos(yaw), at = (f: number, r: number, h: number): [number, number, number] => [q.x + fx * f - fz * r, y + h, q.z + fz * f + fx * r]; return { player: { pos: at(0, 0, 1), yaw, pitch: -0.02, speed: 90 }, t: 15, pos: at(-27, 8, 7.0), target: at(300, -12, 38), fov: 54 }; }
  private low = 0; private lit = 1;
  /** what the great stones and the whale leave of the light where the rider is: he rides through their shadows */
  private shade(p: THREE.Vector3, dt: number) { const s = Math.min(this.stones.shade(p.x, p.y + 0.6, p.z), this.life.whale.shade(p)); this.lit = dt > 0 ? this.lit + (s - this.lit) * damp(dt, 0.035) : s; return 0.02 + 0.98 * this.lit; }
  enter() { this.zoom0 = this.ctx.rig.zoom; this.ctx.rig.zoom = AIR; this.low = 0; this.rings.teleport(); this.life.whale.reset(); } exit() { this.ctx.rig.zoom = this.zoom0; }
  update(dt: number, t: number) {
    const { ctx } = this, a = ctx.story.awakened, U = ctx.U, p = ctx.player.pos; this.eye.update(dt, t, [a.has('nave'), a.has('sea'), a.has('garden'), a.has('dunes')]); this.giant.update(t); this.rings.update(dt); this.life.update(dt, t); this.curtain.update(dt, t); this.stones.near(ctx.camera.position); this.turn(dt); this.life.whale.opens(this.D.uWhA.value, this.D.uWhB.value, this.D.uWhC.value);
    /* while she passes for the first time nothing else draws lines into the picture: the string through the air waits until she has gone */ const way = this.fx.getObjectByName('wayAir'); if (way) way.layers.mask = this.life.whale.first ? 0 : 1;
    // the disc is the only light: its direction from where the rider is, its colour as the giant's air leaves it there
    const dx = EYE.x - p.x, dy = EYE.y - p.y, dz = EYE.z - p.z, D2 = Math.max(dx * dx + dy * dy + dz * dz, 1), dl = Math.sqrt(D2), sd = U.uSunDir.value as THREE.Vector3; sd.set(dx / dl, dy / dl, dz / dl); this.sun.position.copy(sd); const key = this.eye.key; U.uSunCol.value.set(KEY[0] * key, KEY[1] * key * (1 + 0.25 * this.eye.wake), KEY[2] * key * (1 + 0.9 * this.eye.wake));
    const s = p.dot(sd), qx = p.x - sd.x * s, qy = p.y - sd.y * s, qz = p.z - sd.z * s; const k = Math.exp(-clamp((Math.hypot(qx, qy, qz) - RP) / 50, -7, 30)), w = 1 - smooth(-90, 90, s), fall = Math.min((EYE_D * EYE_D) / D2, 3.4); const T = (b: number) => (1 + (Math.exp(-b * k) - 1) * w) * fall; const c = (U.uSunCol.value as THREE.Color | THREE.Vector3).toArray(), ig = this.D.uIgn.value; this.sun.color.setRGB(c[0] * T(0.5) * ig, c[1] * T(1.45) * ig, c[2] * T(4) * ig); this.sun.intensity = this.shade(p, dt);
    const h = p.y - this.rings.height(p.x, p.z); const tau = this.rings.matterAt(p.x, p.z);
    /* on the ice the lens comes closer; whatever the player does with the wheel stays his */ const lk = this.low + ((h < 7 && h > -8 && tau > 0.09 ? 1 : 0) - this.low) * damp(dt, 0.7); ctx.rig.zoom *= Math.pow(ICE / AIR, lk - this.low); this.low = lk; /* the first ride stays on the road: it holds him a little harder until she has passed */ const hold = 1 - smooth(16, 22, t); this.rings.hold = hold > 0; this.physics.gravity = h > (hold > 0 ? -24 : -8) && (tau > 0.09 || (hold > 0 && h < 60)) ? (20 + 20 * hold) * (1 - smooth(14 + 30 * hold, 90 + 40 * hold, h)) : 0;
  }
  /** the doors are quiet until somebody turns towards them or stands before them */
  private turn(dt: number) { const c = this.ctx.camera, w = this.D.uTurn.value as THREE.Vector4; c.getWorldDirection(FW); for (let i = 0; i < 4; i++) { const g = this.gates[i]; if (!g) continue; TO.copy(g.position).sub(c.position); const d = TO.length(), on = Math.max(smooth(0.74, 0.93, TO.dot(FW) / Math.max(d, 1)), 1 - smooth(350, 700, d)); w.setComponent(i, dt === 0 && w.getComponent(i) === 0 ? on : w.getComponent(i) + (on - w.getComponent(i)) * damp(dt, 0.5)); } }
  ground(p: THREE.Vector3): GroundHit | null { return this.rings.ground(p); }
  /** every door is a free passage through whatever it is set in: a drop of ocean, a small planet, a wall of glass */
  private passage(p: THREE.Vector3) { for (const g of this.gates) { const dx = p.x - g.position.x, dy = p.y - g.position.y, dz = p.z - g.position.z, R = g.radius, s = dx * g.normal.x + dy * g.normal.y + dz * g.normal.z; if (s < R * 5 && s > -R * 16 && dx * dx + dy * dy + dz * dz - s * s < R * R * 1.6) return true; } return false; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { const a = this.giant.collide(p, r, push), b = this.rings.collide(p, r, push), c = this.life.whale.collide(p, r, push) || this.stones.collide(p, r, push), d = !this.passage(p) && this.doors.collide(p, r, push); return a || b || c || d; }
  /** Silence, the sleeping Eye dead centre; at 6.2 s it ignites, the lens is thrown back over the crest and finds the rider. The caller drives nothing: `ignite` follows the clock. */
  titleShot(): CineShot {
    const S = this.spawn.position, up = new THREE.Vector3(0, 1, 0), f = EYE.clone().sub(S).normalize(), flat = f.clone().setY(0).normalize(), right = flat.clone().cross(up).normalize(); const a = new THREE.Vector3(), drop = 6.2, self = this;
    return { duration: 14, blendIn: 0, blendOut: 2, letterbox: 1, eval(t, s) { const k = clamp((t - drop) / 5.4), e = 1 - Math.pow(1 - k, 3), pre = smooth(0, drop, t); self.ignite = t < drop ? 0 : clamp((t - drop) / 2.6); s.pos.copy(S).addScaledVector(flat, 2 * pre - 26 * e).addScaledVector(right, 9 * e * Math.sin(k * 2.2)).addScaledVector(up, 22 + 7 * e); s.target.copy(s.pos).addScaledVector(f, 100); a.copy(S).addScaledVector(flat, 90).addScaledVector(up, 14); s.target.lerp(a, 0.55 * smooth(0.15, 1, k)); s.fov = 30 + 30 * e; s.roll = 0.05 * Math.sin(k * Math.PI); s.dof = 0; } };
  }
  dispose() { super.dispose(); this.stones.dispose(); this.curtain.dispose(); this.sky.dispose(); this.rings.dispose(); this.env.dispose(); }
}
