import * as THREE from 'three';
import { Realm, type CineShot, type Ctx, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { Atmosphere } from '../../core/atmosphere';
import { EnvBaker, makeSun, skyDome } from '../../core/scene-kit';
import { clamp, lerp, smooth as smoothstep } from '../../core/math';
import { keyShot } from '../../play/camera';
import { HEART, HEART_ANG, HEART_DIST, POOL_Y, poolR, ROSE, TREE_OUT, TREE_TOP, TREE_Y, coord, gradTree, sdTree, strands, stump, type Hit } from './treeform';
import { KEY_Y, Shared } from './shared';
import { BRINK, Land, SPAWN } from './land';
import { Tree } from './tree';
import { AERIAL, ENV, SKY, VOLUME } from './sky';
import { Presence, Trail } from './field';
import { Grass } from './grass';
import { Flowers } from './flowers';
import { Birds } from './birds';
import { Water } from './water';
import { Life } from './life';
import { Hollow } from './hollow';
import { Wheel } from './wheel';
import { Far } from './far';
import { Range } from './range';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z); const OUT2 = TREE_OUT * TREE_OUT;
/** the moment the tree becomes the sun, as a share of the awakening: the music drops here */
const IGNITE = 0.42;
/** from where one sees the whole flower: over the brink of the headland, as high as a rider jumps from it */
const EYE = { x: 13, y: 126, z: 868, look: 122 };

/** THE GARDEN. The last ten minutes of an evening on a world that never had a war. */
export default class Garden extends Realm {
  readonly id = 'garden' as const; readonly dropAt = IGNITE; override awakenDuration = 18;
  private atm = new Atmosphere({ aerialScale: 3, mie: 2.0e-3, mieAbs: 0.3e-3, sunColor: new THREE.Color(7.5, 7.5, 7.5) }); private G: Shared; private sun: any; private env!: EnvBaker; private land!: Land; private tree!: Tree; private hits: GroundHit[] = []; private hi = 0; private gr: [number, number, number] = [0, 1, 0]; private envAt = -1; private stillT = 0; private trail!: Trail; private grass!: Grass; private flowers!: Flowers; private birds!: Birds; private water!: Water; private far_!: Far; private hollow!: Hollow; private wheel!: Wheel; private frus = new THREE.Frustum(); private pm = new THREE.Matrix4();
  constructor(ctx: Ctx) { super(ctx); this.G = new Shared(ctx, this.atm); for (let i = 0; i < 16; i++) this.hits.push({ y: 0, n: V(0, 1, 0), kind: 'grass' }); }

  // ---------------------------------------------------------------- ground and wood
  private wood(x: number, y: number, z: number) { if (x * x + z * z > OUT2 || y > TREE_TOP) return 1e3; return sdTree(x, y - TREE_Y, z); }
  ground(p: THREE.Vector3): GroundHit {
    const o = this.hits[(this.hi = (this.hi + 1) & 15)]; const gy = this.floor(p.x, p.z); o.y = gy; o.kind = 'grass'; this.land.normal(p.x, p.z, o.n); const pool = Math.hypot(p.x - HEART.x, p.z - HEART.z); if (pool < poolR(Math.atan2(p.z - HEART.z, p.x - HEART.x)) * 1.03) { o.y = Math.max(gy, POOL_Y); o.kind = 'water'; o.n.set(0, 1, 0); } else if (pool < HEART.r + 17) { if (pool < HEART.r + 1) o.kind = 'stone'; const e = 0.9; o.n.set(this.floor(p.x - e, p.z) - this.floor(p.x + e, p.z), 2 * e, this.floor(p.x, p.z - e) - this.floor(p.x, p.z + e)).normalize(); }
    if (p.x * p.x + p.z * p.z < OUT2 && p.y > gy - 6) { let y = p.y + 1.2; let d = this.wood(p.x, y, p.z); for (let i = 0; i < 10 && d < 0.02; i++) { y += Math.max(0.12, -d); d = this.wood(p.x, y, p.z); if (y > p.y + 2.8) break; } if (d >= 0.02) { for (let i = 0; i < 60 && y > o.y; i++) { if (d < 0.025) break; y -= Math.min(Math.max(0.02, d * 0.96), 5); d = this.wood(p.x, y, p.z); } if (d < 0.05 && y > o.y) { gradTree(p.x, y - TREE_Y, p.z, this.gr, 0.25); if (this.gr[1] > 0.5 * Math.hypot(this.gr[0], this.gr[1], this.gr[2])) { o.y = y; o.n.set(this.gr[0], this.gr[1], this.gr[2]).normalize(); o.kind = 'stone'; } } } }
    return o;
  }
  private floor(x: number, z: number) { const s = stump(x, z), h = this.land.h(x, z), r = Math.hypot(x - HEART.x, z - HEART.z); /* where the spring leaves the stump, an unseen ramp */ const w = r > HEART.r - 2 && r < HEART.r + 16 ? Math.max(h, 32.9 - Math.max(0, r - HEART.r) * 0.42) : h; return s > -500 ? Math.max(s, r > HEART.r - 2 ? w : -1e3) : w; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { const d = this.wood(p.x, p.y, p.z); if (d >= r) return false; gradTree(p.x, p.y - TREE_Y, p.z, this.gr, 0.2); const l = Math.hypot(this.gr[0], this.gr[1], this.gr[2]) || 1; push.set(this.gr[0], this.gr[1], this.gr[2]).multiplyScalar((r - d) / l); return true; }

  async build() {
    const { ctx, G } = this, U = ctx.U; this.look = defaultLook({ exposure: 1, contrast: 1.12, saturation: 1.06, bloom: 0.07, halation: 0.3, vignette: 0.3, grain: 0.02, ao: 1, gi: 0.8, ssr: 0.35, motionBlur: 0.5, contact: 0.6, contactLength: 0.35 });
    this.physics = { gravity: 15, cruise: 24, surge: 70, hover: 0.7, center: V(0, 0, 250), radius: 1500, ceiling: 760 };
    this.time(0); this.sun = makeSun(ctx, { reach: 130, radius: 2.6 }); this.sun.intensity = 1; this.scene.add(this.sun); this.edge = new THREE.PointLight(0x9fb8ff, 0, 9, 2); this.edge.position.set(0, -50, 0); this.scene.add(this.edge); this.atm.update(ctx.renderer, ctx.camera, false);
    this.land = new Land(ctx, G, this.sun); await this.land.bake(); await ctx.breathe(); this.tree = new Tree(ctx, G, this.sun); await this.tree.build(); await ctx.breathe();
    this.trail = new Trail(ctx, G.u.tTrail); this.land.relight(this.atm.sun); const pres = new Presence(); pres.bake(ctx, G.u); await ctx.breathe(); this.grass = new Grass(ctx, G, this.sun, pres); await ctx.breathe(); this.flowers = new Flowers(ctx, G, this.sun, this.grass.eye, pres); await ctx.breathe(); this.scene.add(this.grass.group, this.flowers.group, this.land.mesh, this.tree.solid); this.fx.add(this.tree.glow); const su = { ...G.u, ...this.atm.uniforms }; this.scene.add(skyDome(U, SKY, su)); this.env = new EnvBaker(ctx.renderer, U, ENV, su);
    this.aerial = { glsl: AERIAL, uniforms: su }; this.volume = { glsl: VOLUME, uniforms: { ...G.u }, scale: 0.5, temporal: 0.92 } as any;
    this.water = new Water(ctx, G, this.atm.uniforms, this.sun); this.scene.add(this.water.group); this.hollow = new Hollow(ctx, G, this.sun, this.grass.eye); this.scene.add(this.hollow.group); this.wheel = new Wheel(ctx, G); this.fx.add(this.wheel.mesh); const life = new Life(ctx, G); this.scene.add(life.solid); this.fx.add(life.glow); await ctx.breathe(); this.far_ = new Far(ctx, G, this.atm.uniforms, this.land); this.scene.add(this.far_.solid); this.fx.add(this.far_.fx); const range = new Range(ctx, G); await range.build(); this.scene.add(range.group); await ctx.breathe(); this.birds = new Birds(ctx, G, this.atm.uniforms); this.fx.add(this.birds.mesh); await this.birds.warm(() => ctx.breathe()); this.water.mirror.hide = [this.grass.group, this.flowers.group, this.water.group, life.solid];
    this.place(); this.dusk(this.awaken); this.relight(); await ctx.breathe();
  }
  private place() {
    const f = (x: number, z: number) => this.floor(x, z), at = (x: number, z: number, up: number): [number, number, number] => [x, f(x, z) + up, z]; const { x, z } = SPAWN; this.spawn = { position: V(x, f(x, z) + 0.9, z), yaw: 0.2, pitch: 0.05, speed: 0 }; this.heart = { position: V(HEART.x, POOL_Y + 1.2, HEART.z), radius: 14 }; /* he often hops the rim and crosses the pool in the air */
    const hc = Math.cos(HEART_ANG), hs = Math.sin(HEART_ANG); const main: THREE.Vector3[] = []; /* down the way of light that falls through the gate */ for (const [a, b, u] of [[-20, 740, 1.6], [-24, 672, 1.6], [2, 600, 1.6], [16, 530, 2.4], [9, 460, 1.8], [-6, 396, 2.2], [5, 336, 1.7], [-5, 280, 1.7], [-3, 232, 1.8], [HEART.x + 1, HEART.z + 31, 1.6]]) main.push(V(a, f(a, b) + u, b));
    const ramp = strands().find(s => s.kind === 'ramp'); const climb: THREE.Vector3[] = []; if (ramp) { const n = ramp.p.length; for (let i = 2; i < n; i += Math.max(1, Math.floor(n / 90))) { const p = ramp.p[i] as any, u = ramp.up[i] as any, r = ramp.r[i]; const k = 0.18 * r + 1.6; const cx = p[0] + u[0] * k, cz = p[2] + u[2] * k; climb.push(V(cx, Math.max(p[1] + TREE_Y + u[1] * k, f(cx, cz) + 1.5), cz)); } const e = climb[climb.length - 1]; for (let i = 1; i <= 5; i++) { const t = i / 5; climb.push(V(e.x + 60 * i, lerp(e.y, f(e.x + 300, e.z + 300) + 6, t * t), e.z + 60 * i)); } }
    this.paths = [{ points: main, count: 120, color: 0xffc46a }]; if (climb.length > 4) this.paths.push({ points: climb, count: 190, color: 0xffd9a0 });
    const gx = x + 30, gz = z + 70; this.gates = [{ to: 'deep', position: V(gx, f(gx, gz) + 9, gz), normal: V(-0.2, 0, -1).normalize(), radius: 8 }, { to: 'deep', position: V(hc * 222 - hs * 74, f(hc * 222 - hs * 74, hs * 222 + hc * 74) + 8.5, hs * 222 + hc * 74), normal: V(hs * 0.75 - hc * 0.66, 0, -hc * 0.75 - hs * 0.66).normalize(), radius: 7, open: () => this.awaken > 0.95 }];
    const S = this.atm.sun; void S; const T = (d: number, a: number, up: number): [number, number, number] => { const ang = HEART_ANG + a; return at(Math.cos(ang) * d, Math.sin(ang) * d, up); };
    this.views = {
      spawn: {}, meadow: { pos: at(-26, 566, 0.85), target: [-120, f(-26, 566) + 14, 330], fov: 52, focus: 7, dof: 0.12 }, tree: { pos: [30, f(30, 626) + 27, 626], target: [-52, 186, 0], fov: 64 }, bark: { pos: [0, 0, 0], target: [0, 0, 0], fov: 45 }, crown: { pos: [78, TREE_Y + 286, 150], target: [-40, TREE_Y + 330, -90], fov: 66 }, macro: { pos: at(-20, 640, 0.95), target: [-20.1, f(-20, 640) + 0.93, 639.6], fov: 40 },
      murmuration: { pos: at(-40, 610, 3), target: [-300, 236, 230], fov: 60, t: 5 }, pool: { pos: [hc * (HEART_DIST + 15.2), POOL_Y + 1.45, hs * (HEART_DIST + 15.2)], target: [0, TREE_Y + 34, 0], fov: 68 }, awakened: { pos: [EYE.x, EYE.y, EYE.z], target: [0, EYE.look, 0], fov: 66, awaken: 1, t: 3, player: { pos: [EYE.x - 4.6, EYE.y - 3.9, EYE.z - 9.6], yaw: 0.10, speed: 24 } }, dancing: { pos: [hc * 214 + hs * 12, POOL_Y + 7.5, hs * 214 - hc * 12], target: [0, TREE_Y + 104, 0], fov: 76, awaken: 1, t: 4 }, wake: { player: { pos: at(30, 520, 1), yaw: 0.2, speed: 24 } }, rose: { pos: [Math.cos(ROSE.ang) * 118, TREE_Y + ROSE.y - 6, Math.sin(ROSE.ang) * 118], target: [Math.cos(ROSE.ang) * ROSE.out, TREE_Y + ROSE.y, Math.sin(ROSE.ang) * ROSE.out], fov: 40 },
    };
    const mur = this.views.murmuration; Object.defineProperty(this.views, 'murmuration', { enumerable: true, configurable: true, get: () => ({ ...mur, target: this.birds.where().toArray() }) });
    // the flower moves with the wind: look for it when asked
    const mac = this.views.macro; Object.defineProperty(this.views, 'macro', { enumerable: true, configurable: true, get: () => { let h: ReturnType<Flowers['hero']> = null; for (const [x, z] of [[44, 752], [70, 720], [40, 790], [-30, 800]]) if ((h = this.flowers.hero(x, z))) break; if (!h) return mac; const s = this.atm.sun; const d = V(-s.x, 0, -s.z).normalize(), side = V(d.z, 0, -d.x); const p = h.head.clone().addScaledVector(d, 0.36).addScaledVector(side, 0.17); p.y += 0.045; return { pos: p.toArray(), target: [h.head.x - 0.03, h.head.y + 0.035, h.head.z], fov: 44, focus: 0.4, dof: 0.16, t: 0 }; } });
    // a metre from the bark, where the evening light rakes over leaf gold
    const L = strands(), Q: number[][] = [], C: number[][] = [], H: Hit = { d: 0, id: 0, id2: 0, seg: 0, t: 0 }; for (let a = 0; a < 46; a++) for (let y = 7; y < 72; y += 1.3) { const an = HEART_ANG + Math.PI + (a % 2 ? 1 : -1) * (0.40 + a * 0.024); let r = 62; for (let i = 0; i < 90; i++) { const d = this.wood(Math.cos(an) * r, TREE_Y + y, Math.sin(an) * r); if (d < 0.04) break; r -= Math.min(Math.max(d * 0.95, 0.03), 4); if (r < 5) break; } if (r < 5 || r > 34) continue; const x0 = Math.cos(an) * r, z0 = Math.sin(an) * r; sdTree(x0, y, z0, H); const st = L[H.id]; if (!st || st.kind === 'ramp' || st.kind === 'stub') continue; const c = coord(st, H.seg, H.t, x0, y, z0), rad = st.r[H.seg]; if (rad < 1.4) continue; gradTree(x0, y, z0, this.gr, 0.4); const g = this.gr, lit = g[0] * this.atm.sun.x + g[1] * this.atm.sun.y + g[2] * this.atm.sun.z; if (lit < 0.10 || lit > 0.80) continue; let free = true; const sv = this.atm.sun; for (let q = 1.2; q < 90 && free; ) { const e = this.wood(x0 + g[0] * 0.3 + sv.x * q, TREE_Y + y + g[1] * 0.3 + sv.y * q, z0 + g[2] * 0.3 + sv.z * q); if (e < 0.05) free = false; q += Math.min(Math.max(e, 0.3), 4.4); } if (!free) continue; Q.push([c.u * Math.PI * 2 * rad, c.v, rad, g[1] * 0.8 + 0.26 * smoothstep(95, 8, y)]); C.push([x0, y + TREE_Y, z0, g[0], g[1], g[2]]); }
    if (Q.length) { const b = this.tree.probe(Q); let k = 0; for (let i = 0; i < Q.length; i++) if (b[i * 4] > b[k * 4]) k = i; const c = C[k]; const n = V(c[3], c[4], c[5]), s = V(-n.z, 0, n.x).normalize(); const p = V(c[0], c[1], c[2]).addScaledVector(n, 1.5).addScaledVector(s, 0.55); this.views.bark = { pos: p.toArray(), target: [c[0], c[1] + 0.1, c[2]], fov: 58, focus: 1.6, dof: 0.05 }; }
  }

  // ---------------------------------------------------------------- the evening
  /** sun and air for a moment of the awakening; every value is a continuous function of k.
   *  0-.20 the sun goes down behind the trunk, .13 a ring in the pool, .16-.37 the gold climbs, .37-.42 nothing breathes,
   *  .42 the tree becomes the sun: its light runs out through the ground, ring after ring, reaches the headland at .61, the first cliffs at .72, the last range at .90 */
  private time(k: number) {
    const el = k < 0.22 ? lerp(7.4, -2.4, smoothstep(0, 0.22, k)) : lerp(-2.4, -8.5, smoothstep(0.22, 0.6, k)); const e = (el * Math.PI) / 180, a = HEART_ANG + Math.PI; this.atm.sun.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).normalize(); const U = this.ctx.U; U.uSunDir.value.copy(this.atm.sun); this.atm.sunlight(U.uSunCol.value); if (el < 0.6) U.uSunCol.value.multiplyScalar(smoothstep(-2.2, 0.6, el)); return el;
  }
  private dusk(k: number) {
    const { ctx, G } = this, U = ctx.U, u = G.u; const el = this.time(k), on = k >= 0.30, lit = smoothstep(IGNITE, 0.50, k), x = clamp((k - IGNITE) / 0.50);
    // the tree as the sun: a flash, then a steady light; how far it has come
    const reach = k >= 0.92 ? 1e5 : k > IGNITE ? 26 * smoothstep(IGNITE, 0.44, k) + 12000 * Math.pow(x, 2.7) : 0, power = 7.8 * lit * (1 + 0.6 * Math.exp(-(((k - 0.468) / 0.030) ** 2))); u.uKey.value.set(on ? 1 : 0, power, reach, 12 + 0.13 * Math.min(reach, 14000));
    if (this.sun) { this.sun.position.copy(this.atm.sun); if (this.atm.sun.y < 0.01) this.sun.position.y = 0.01; if (on) { const c = ctx.camera.position, d = V(-c.x, KEY_Y - c.y, -c.z), r = Math.max(1, d.length()); d.divideScalar(r); const f = smoothstep(0, u.uKey.value.w, reach - Math.hypot(c.x, c.z) * 0.97) * 0.92 * power / (1 + Math.pow(r / 1500, 1.3)); U.uSunDir.value.copy(d); U.uSunCol.value.setRGB(f, 0.68 * f, 0.32 * f); this.sun.position.copy(d); if (d.y < 0.03) this.sun.position.y = 0.03; } this.sun.color.copy(U.uSunCol.value); }
    const day = smoothstep(-5, 6, el), night = smoothstep(0.10, 0.40, k), hush = smoothstep(0, 0.12, k) * (1 - smoothstep(IGNITE, 0.50, k)); u.uNight.value = night; u.uHush.value = hush; const mix = (o: THREE.Vector3, d: number[], n: number[]) => o.set(lerp(n[0], d[0], day), lerp(n[1], d[1], day), lerp(n[2], d[2], day));
    mix(u.uAmbUp.value, [0.13, 0.27, 0.36], [0.022 - 0.0135 * lit, 0.056 - 0.0435 * lit, 0.112 - 0.080 * lit]); mix(u.uAmbDn.value, [0.022, 0.050, 0.040], [0.004 - 0.001 * lit, 0.010 - 0.0072 * lit, 0.018 - 0.0125 * lit]); mix(u.uAmbSun.value, [0.26, 0.145, 0.045], [0.018 + 0.020 * lit, 0.016 + 0.002 * lit, 0.026 - 0.016 * lit]);
    // the ring in the pool, then the bloom that travels with the light
    if (k < IGNITE) u.uBloomF.value.set(k > 0.13 ? 1 + 27 * smoothstep(0.13, 0.30, k) : 0, smoothstep(0.13, 0.17, k) * (1 - 0.75 * smoothstep(0.30, 0.39, k)), 0, 0); else u.uBloomF.value.set(Math.min(reach, 9000), 1 - smoothstep(0.86, 0.97, k), smoothstep(0.62, 0.9, k), smoothstep(0.44, 0.62, k));
    // the sap: climbs, sinks to embers, burns
    const embers = 1 - 0.88 * smoothstep(0.365, 0.405, k) * (1 - smoothstep(IGNITE, 0.445, k)); u.uGoldF.value.set(k > 0.16 ? 640 * Math.pow(clamp((k - 0.16) / 0.21), 1.25) + 1.5 : 0, smoothstep(0.15, 0.20, k) * embers, clamp((k - 0.414) / 0.09), smoothstep(0.82, 1, k)); u.uLamp.value.set(0, 0, 0, 0.07 * lit);
    u.uSpark.value.set(smoothstep(IGNITE, 0.60, k), 1.15 * smoothstep(IGNITE, 0.50, k) * (1 - 0.55 * smoothstep(0.78, 0.98, k)), k >= 0.92 ? 1e5 : k > 0.27 ? 34 + 400 * Math.pow(smoothstep(0.27, IGNITE, k), 1.3) + 1.4 * reach : 0, smoothstep(0.43, 0.84, k)); /* the arch climbs out of the ground once the light has passed its feet */ u.uWheel.value.z = k > 0.515 ? 860 * Math.pow(clamp((k - 0.515) / 0.345), 1.15) + 800 * smoothstep(0.86, 0.91, k) : 0; u.uWheel.value.w = smoothstep(0.515, 0.55, k) * (1 - 0.66 * smoothstep(0.78, 0.98, k)); /* the arch is the echo, the meadow the event */ const gale = smoothstep(IGNITE, 0.47, k) * (1 - smoothstep(0.62, 0.85, k)); u.uWindD.value.z = lerp(1, 0.02, hush) + 0.55 * gale; this.look.bloom = lerp(0.07, 0.10, night); this.look.exposure = 1; this.look.contactLength = lerp(0.35, 1.1, lit); this.look.contact = lerp(0.6, 0.8, lit); ctx.U.uAwaken.value = k;
  }
  private relight() { const s = this.atm.sun.clone(); if (s.y < 0.012) s.y = 0.012; s.normalize(); this.land.relight(s); this.tree.relight(s); if (Math.abs(this.envAt - this.awaken) > 0.07 || (this.awaken === 1 && this.envAt !== 1) || (this.awaken === 0 && this.envAt !== 0)) { this.envAt = this.awaken; this.scene.environment = this.env.bake(); this.scene.environmentIntensity = 1; } }

  enter() { if ((this.ctx as any).story?.awakened?.has?.('garden')) { this.awaken = 1; } }
  update(dt: number, _t: number) {
    const { ctx } = this, cam = ctx.camera; this.stillT += dt; ctx.U.uWind.value.set(this.G.u.uWindD.value.x * 6, 0, this.G.u.uWindD.value.y * 6, this.G.u.uWindD.value.z * 0.6); this.dusk(this.awaken); this.relight(); this.cords(); this.atm.update(ctx.renderer, cam); cam.updateMatrixWorld(); this.land.update(cam); this.tree.update(cam); this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frus.setFromProjectionMatrix(this.pm, cam.coordinateSystem, (cam as any).reversedDepth); for (const p of this.frus.planes) p.constant += 0.6; const eye = Math.max(0, cam.position.y - this.land.h(cam.position.x, cam.position.z)); this.grass.eye.value.set(eye, (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, ctx.U.uRes.value.y), 0, 0); for (const f of this.grass.fields) f.update(cam.position, eye, this.frus, this.land); for (const f of this.flowers.fields) f.update(cam.position, eye, this.frus, this.land); this.birds.update(dt, this.awaken); this.far_.update(ctx.U.uTime.value, this.land); this.hollow.update(cam.position); this.wheel.update(cam.position, dt); this.water.update(cam, this.frus, [this.scene]); const pl = ctx.U.uPlayer.value; { const K = this.G.u.uKey.value, r = Math.hypot(pl.x, pl.z) + 1, a = K.x > 0.5 ? smoothstep(0, K.w, K.z - r) * Math.min(1, K.y / 7.8) : 0; this.edge.intensity = 150 * a; this.edge.position.set(pl.x - (pl.x / r) * 1.9 - (pl.z / r) * 1.5, pl.y + 2.7, pl.z - (pl.z / r) * 1.9 + (pl.x / r) * 1.5); } this.trail.update(dt, pl, pl.y - this.floor(pl.x, pl.z));
  }

  /** the strings of light, the engine's own rose at the heart and its ring of song step back while the garden wakes: the tree is the one event.
   *  Layers, not `visible`: their owners set that themselves on every frame */
  private cords() { const c = this.ctx.camera.position; /* and whoever looks down on the burning meadow from the air sees nothing but the meadow */ const on = !(this.awaken > 0.12 && (this.awaken < 1 || this.ctx.rig?.shot || c.y - this.land.h(c.x, c.z) > 30)); if (on === this.strung) return; this.strung = on; for (const g of [this.fx, this.scene]) for (const o of g.children) if (/^(spark|fxFigures|fxSong)/.test(o.name)) o.layers.mask = on ? 1 : 0; }
  private strung = true; /** what the woken tree does to him: a burning edge, drawn from the side of the light */ private edge!: THREE.PointLight;

  introShot(): CineShot | null {
    const f = (x: number, z: number) => this.floor(x, z); return keyShot([{ at: 0, pos: [-22, f(-22, 700) + 0.7, 700], target: [-60, f(-22, 700) + 6, 560], fov: 46 }, { at: 0.55, pos: [-6, f(-6, 790) + 7, 790], target: [-20, 90, 300], fov: 52 }, { at: 1, pos: [4, f(4, 860) + 5, 862], target: [-10, 150, 0], fov: 58 }].map(k => ({ ...k, at: k.at * 9 })) as any, { duration: 9, blendIn: 0, blendOut: 1.6, letterbox: 1, playable: false, ease: 'smooth' } as any);
  }
  awakenShot(): CineShot | null {
    const D = this.awakenDuration, CUT = 0.372 * D, rig = this.ctx.rig as any; const hc = Math.cos(HEART_ANG), hs = Math.sin(HEART_ANG), P = (d: number, y: number, s = 0): [number, number, number] => [hc * d - hs * s, y, hs * d + hc * s], M = (d: number, up: number, s = 0): [number, number, number] => { const q = P(d, 0, s); q[1] = this.floor(q[0], q[2]) + up; return q; };
    const a = keyShot([{ at: 0, pos: P(136, POOL_Y + 5.6, 5), target: P(20, TREE_Y + 19), fov: 58 }, { at: 0.19 * D, pos: P(128, POOL_Y + 3.4, 2), target: P(14, TREE_Y + 21), fov: 50 }, { at: 0.30 * D, pos: P(110, POOL_Y + 8, -9), target: P(2, TREE_Y + 62), fov: 58 }, { at: CUT, pos: P(104, POOL_Y + 12, -14), target: P(0, TREE_Y + 116), fov: 64 }], { ease: 'smooth' });
    const K = (k: number) => (k - 0.372) * D; /* from above, to see the light come; then down into the grass to meet it */ const b = keyShot([{ at: 0, pos: M(566, 47, 44), target: P(0, 118), fov: 60 }, { at: K(0.445), pos: M(552, 41, 42), target: P(0, 116), fov: 59 }, { at: K(0.535), pos: M(508, 8, 37), target: P(0, 138), fov: 57 }, { at: K(0.575), pos: M(494, 2.1, 34), target: P(0, 160), fov: 56 }, { at: K(0.64), pos: M(512, 6, 40), target: P(0, 168), fov: 58 }, { at: K(0.78), pos: [90, 82, 640], target: P(0, 176), fov: 60 }, { at: K(0.91), pos: [52, 118, 790], target: [1, 182, 0], fov: 57 }, { at: K(1), pos: [EYE.x, EYE.y, EYE.z], target: [0, EYE.look, 0], fov: 66 }], { ease: 'smooth' });
    let last = 0; return { duration: D, blendIn: 1.2, blendOut: 2, letterbox: 1, playable: false, eval: (t: number, o: any) => { if (last < CUT && t >= CUT && rig) rig.cut = true; last = t; if (t < CUT) a.eval(t, o); else b.eval(t - CUT, o); } } as CineShot;
  }
  override dispose() { super.dispose(); this.birds?.dispose(); this.grass?.dispose(); this.water?.dispose(); this.trail?.dispose(); this.land?.dispose(); this.tree?.dispose(); this.env?.dispose(); this.atm.dispose(); }
}
