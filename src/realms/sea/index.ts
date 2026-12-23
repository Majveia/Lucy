import * as THREE from 'three';
import { Realm, type CineShot, type CineState, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { makeSun } from '../../core/scene-kit';
import { keyShot } from '../../play/camera';
import { CAN0, CAN1, FX, FZ, HEART, HEART_A, RX, RZ, at, arr, glass, ring, rise } from './layout';
import { Waves } from './waves';
import { Sky } from './sky';
import { Wake } from './wake';
import { Ocean } from './ocean';
import { Whales } from './whales';
import { Temple } from './temple';
import { Rocks } from './rocks';
import { Leviathan } from './leviathan';
import { Shoal, Spray, makeBirds, makeDrop, makeSnow } from './fx';
import { makeAerial, makeVolume, mediaUniforms } from './under';

const ss = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const lerp = THREE.MathUtils.lerp; const DUR = 30;
/** where the sea puts the witness down, (a, c) from the heart */
const WIT: [number, number] = [-228, 153], CAM: [number, number] = [-290, 157];

/** THE MIRROR SEA. "We came up out of this water, you and I. It still knows us." */
export default class SeaRealm extends Realm {
  readonly id = 'sea' as const; dropAt = 0.38; beats: { id: string; position: THREE.Vector3; radius: number }[] = [];
  waves!: Waves; sky!: Sky; wake!: Wake; ocean!: Ocean; whales!: Whales; temple!: Temple; rocks = new Rocks(); lev!: Leviathan; spray!: Spray; shoal!: Shoal; private birds!: ReturnType<typeof makeBirds>; private drop!: ReturnType<typeof makeDrop>; private snow!: THREE.Points; private mfx = new THREE.Scene(); sun!: any; media = mediaUniforms();
  private busy = false; private hit: GroundHit = { y: 0, n: new THREE.Vector3(0, 1, 0), kind: 'water' }; private pr = new THREE.Vector2(NaN, NaN); private envK = -1; private off: (() => void)[] = []; private mirY = 0; private tick = 0; private wet = false; private cue = 0; private vm = new THREE.Vector3(); private from: THREE.Vector3 | null = null; private f0 = new THREE.Vector3();
  async build() {
    const { ctx } = this; this.near = 0.15; this.far = 60000; this.awakenDuration = DUR; this.look = defaultLook({ exposure: 1.0, bloom: 0.10, bloomScatter: 0.74, halation: 0.3, vignette: 0.24, grain: 0.018, sharpen: 0.35, motionBlur: 0.5, ao: 0.9, gi: 0.6, saturation: 1.05 });
    this.physics = { gravity: 17, cruise: 30, surge: 78, hover: 0.55, center: at(1100, 0), radius: 2700, ceiling: 700, water: 0 }; this.spawn = { position: at(0, 0, 3), yaw: -0.05, pitch: -0.05, speed: 20 }; this.heart = { position: HEART.clone(), radius: 17 };
    this.waves = new Waves(ctx); await ctx.breathe(); this.sky = new Sky(ctx); await this.sky.load(); await ctx.breathe(); this.wake = new Wake(ctx, this.waves); this.spray = new Spray(ctx, this.sky); this.lev = new Leviathan(ctx, this.sky, this.waves, this.wake, this.spray); this.ocean = new Ocean(ctx, this.waves, this.sky, this.wake, this.lev, this.rocks); await ctx.breathe();
    this.whales = new Whales(ctx, this.sky, this.waves, this.wake, this.spray, this.ocean); this.ocean.mirr.push(this.whales.mirr); await ctx.breathe(); await this.lev.load(); await ctx.breathe(); await this.rocks.load(ctx, this.sky, this.lev.uniforms); await ctx.breathe(); this.temple = new Temple(ctx); await ctx.breathe(); this.shoal = new Shoal(ctx, this.sky); this.birds = makeBirds(ctx, this.sky); this.drop = makeDrop(ctx, this.sky); this.snow = makeSnow(ctx);
    this.scene.add(this.sky.dome, this.ocean.mesh, this.ocean.coverMesh, this.whales.mesh, this.temple.group, this.rocks.group, this.lev.group, this.shoal.fish, this.shoal.mantas, this.birds.mesh, this.drop.mesh); this.fx.add(this.lev.water, this.spray.huge.mesh, this.spray.fine.mesh, this.snow); const tw = new THREE.Mesh(this.lev.water.geometry, this.lev.water.material); tw.frustumCulled = false; this.mfx.add(tw); this.ocean.mirror.hide = [this.sky.dome, this.ocean.mesh, this.shoal.mantas, this.birds.mesh];
    this.sun = makeSun(ctx, { reach: 240, normalBias: 0.08, size: Math.min(2048, ctx.quality.shadow) }); this.scene.add(this.sun); (this.media as any).uLvH = this.lev.uniforms.uLvH; this.aerial = makeAerial(this.sky, this.media); this.volume = makeVolume(ctx, this.sky, this.sun, this.media);
    this.sky.update(0, this.awaken); this.scene.environment = this.sky.bakeEnv(); this.scene.environmentIntensity = 1; this.scene.onBeforeRender = (_r: any, _s: any, cam: any) => this.prepass(cam); this.layout();
  }
  private layout() {
    const line = (l: [number, number, number][]) => l.map(q => at(q[0], q[1], q[2])); this.paths = [
      { points: line([[34, 0, 2.4], [80, 5, 2.6], [130, -7, 2.4], [185, -4, 2.8], [240, 3, 3.2], [310, -5, 3.4], [380, 4, 3.4], [450, 0, 3.6], [520, 8, 4], [566, 6, 4.4]]), count: 84, color: 0xffd9a0 },
      { points: line([[620, 6, 3.6], [680, -12, 6], [740, 8, 5], [800, 18, 8], [860, -10, 6], [920, -16, 8], [985, 4, 4]]), count: 48, color: 0xffd9a0 },
      { points: Array.from({ length: 15 }, (_, i) => { const a = CAN0 + 30 + (i / 14) * (CAN1 - CAN0 - 40), k = Math.sin(i * 1.15), c = 7 * Math.sin((a - CAN0) * 0.0105) + k * 23, r = Math.abs(k * 23), f = ss(r, 5, 27) / (1 + ((r - 33) / 15) ** 2); return at(a, c, 3 + 21 * f); }), count: 96, color: 0xbfeaff },
      { points: line([[1650, 6, 4], [1740, -20, 6], [1830, 4, 6], [1920, -20, 4], [2010, -62, 3], [2090, -62, 2.6], [2160, -34, 2.6], [2212, -12, 2.6], [2240, -3, 2.6]]), count: 60, color: 0xffd9a0 },
      { points: Array.from({ length: 21 }, (_, i) => { const g = (100 + i * 9.5) * Math.PI / 180, r = 205 + 26 * Math.sin(i * 0.7); return at(HEART_A + Math.cos(g) * r, Math.sin(g) * r, 2.4 + 0.8 * Math.sin(i)); }), count: 48, color: 0x9fe8ff }];
    const n = at(1, 0).sub(at(0, 0)).normalize(); this.gates = [{ to: 'deep', position: at(-70, 6, 7), normal: n.clone(), radius: 5.5 }, { to: 'deep', position: at(HEART_A - 150, 262, 8), normal: at(0.72, 0.69).sub(at(0, 0)).normalize(), radius: 6.5, open: () => this.awaken > 0.95 }]; this.beats = [{ id: 'sea_2', position: at(CAN0 - 60, 0, 6), radius: 120 }];
    // low cameras float: heights are read from the living surface
    const W = this.waves, up = (a: number, c: number, h: number): [number, number, number] => { const p = at(a, c); return [p.x, W.height(p.x, p.z) + h, p.z]; }, H = HEART_A, wit = { pos: arr(H + WIT[0], WIT[1], 1.2), yaw: -0.36, speed: 0 };
    this.views = {
      spawn: { t: 6 }, moonroad: { get pos() { return up(12, -9, 1.35); }, target: arr(120, 2, 7), fov: 50, bare: true, t: 7.5 }, clouds: { pos: arr(0, 0, 9), target: arr(100, -28, 28), fov: 60, bare: true, t: 3.4 }, crest: { get pos() { return up(30, 7, 0.75); }, target: arr(62, 2, 1.6), fov: 40, bare: true, t: 9 }, whale: { get pos() { return up(82, 140, 3.6); }, target: arr(300, 98, 32), fov: 52, bare: true, t: 9.8 }, breach: { get pos() { return up(196, 158, 3.0); }, target: arr(300, 120, 32), fov: 50, bare: true, t: 10.6 },
      under: { pos: arr(6, -30, -41), target: arr(60, -30, -6), fov: 58, bare: true, t: 12 }, arch: { get pos() { return up(168, -9, 3.6); }, target: arr(420, 1, 34), fov: 62, t: 5, bare: true }, canyon: { player: { pos: arr(1120, 2, 4), yaw: -0.15, speed: 34 }, t: 3 }, heart: { player: { pos: arr(H - 205, -62, 2), yaw: -0.32, speed: 8 }, t: 2 }, rise: { pos: arr(H + CAM[0], CAM[1], 6.5), target: arr(H + CAM[0] + 100, CAM[1] - 29.6, 25), fov: 53, player: wit, awaken: 0.60, t: 14 }, awakened: { pos: arr(H + CAM[0], CAM[1], 6.5), target: arr(H + CAM[0] + 100, CAM[1] - 29.6, 30.5), fov: 53, player: wit, awaken: 1, t: 22 }, eye: { pos: arr(H - 44, 92, 74), target: arr(H + 75, 96, 80), fov: 26, player: wit, awaken: 1, t: 24 }, mirror: { player: { pos: arr(H - 330, 120, 1), yaw: -0.2, speed: 14 }, awaken: 1, t: 6 },
    } as any;
  }
  introShot(): CineShot | null { if (this.awaken > 0.5) return null; return keyShot([{ at: 0, pos: arr(-34, 13, 1.7), target: arr(60, 3, 3.6), fov: 38, roll: 0.02 }, { at: 3.2, pos: arr(-20, 9, 2.6), target: arr(120, 6, 9), fov: 42 }, { at: 6.4, pos: arr(-4, 5, 9), target: arr(200, 8, 20), fov: 54 }, { at: 8.6, pos: arr(6, 1, 4.6), target: arr(140, 2, 7), fov: 60 }] as any, { ease: 'smooth', blendIn: 0, blendOut: 1.8, letterbox: 1 } as any); }
  /** one event, five looks: the drop, the chest that breathes, the rise from the witness' side, the eye, the breath */
  awakenShot(): CineShot | null {
    const H = HEART_A, k = (l: any[]) => keyShot(l as any, { ease: 'smooth' } as any), L = this.lev, cuts = [0, 3.3, 7.6, 22.6, 26.3], eye = new THREE.Vector3(), side = new THREE.Vector3(); let cur = 0; const w = (a: number, c: number, y: number) => arr(H + a, c, y);
    const seg = [k([{ at: 0, pos: w(-17, 7, 2.0), target: w(0, 0, 3.6), fov: 40 }, { at: 1.5, pos: w(-15, 7, 1.9), target: w(0, 0, 1.6), fov: 40 }, { at: 3.4, pos: w(-20, 9, 2.6), target: w(8, 2, 14), fov: 52 }]), k([{ at: 0, pos: w(-150, -74, 2.6), target: w(20, 4, 30), fov: 50 }, { at: 4.4, pos: w(-168, -84, 5), target: w(20, 4, 34), fov: 50 }]), k([{ at: 0, pos: w(-262, 146, 3.2), target: w(-162, 112, 14), fov: 50 }, { at: 4.2, pos: w(-274, 151, 4.0), target: w(-174, 118, 17), fov: 51 }, { at: 10, pos: w(-286, 156, 5.6), target: w(-186, 126.5, 25), fov: 53 }, { at: 15.1, pos: w(-292, 158, 6.6), target: w(-192, 129, 31), fov: 53 }]), null, k([{ at: 0, pos: w(-262, 158, 3.4), target: w(-162, 128, 26), fov: 58 }, { at: 3.7, pos: w(-300, 164, 9), target: w(-200, 134, 34), fov: 55 }])];
    return { duration: DUR + 1.2, blendIn: 0.8, blendOut: 2.6, letterbox: 1, eval: (t: number, s: CineState) => { let i = 0; while (i < cuts.length - 1 && t >= cuts[i + 1]) i++; if (i !== cur) { cur = i; (this.ctx.rig as any).cut = true; } const q = t - cuts[i], S = seg[i]; if (S) { S.eval(Math.min(q, S.duration), s); return; } /* eye to eye */ L.at(46.8, -19, 196, eye); L.at(150, -34, 182, side); const e = ss(q, 0, 3.7); s.pos.copy(side).lerp(eye, 0.10 + 0.13 * e); s.target.copy(eye); s.target.y += 1.2 - 1.2 * e; s.fov = 20 - 3.5 * e; s.roll = 0.03; } };
  }
  ground(p: THREE.Vector3): GroundHit { const s = this.waves.sample(p.x, p.z), h = this.hit; h.y = s.y; h.n.set(s.nx, s.ny, s.nz); return h; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { push.set(0, 0, 0); let hit = this.temple.collide(p, r, push); if (this.lev.collide(p, r, push)) hit = true; if (this.rocks.collide(p, r, push)) hit = true; if (p.y < -140 + r) { push.y += -140 + r - p.y; hit = true; } return hit; }
  enter() {
    const ev = this.ctx.events as any, S = this.spray; if (this.ctx.story?.awakened?.has('sea')) { this.awaken = 1; this.lev.after = 60; } this.pr.set(NaN, NaN); this.envK = -1; this.applyLight(); this.off.forEach(f => f());
    const crown = (k: number) => { const p = this.ctx.player.pos, v = this.ctx.player.vel, s = this.waves.sample(p.x, p.z); for (let i = 0; i < 4; i++) S.small(p.x, s.y + 0.1, p.z, v.x * 0.3, (4 + 7 * k) * (0.6 + 0.2 * i), v.z * 0.3, 0.45 + 0.25 * i, 0.10 + 0.05 * i, 1.6 + 0.7 * k, 1, 0); this.wake.mark(true, s.rx, s.rz, s.rx + 1.6, s.rz, -0.9, 0.35 * k, 0.9, 1.4); this.wake.mark(true, s.rx, s.rz, s.rx, s.rz, 1.6, -0.5 * k, 1, 1.6); };
    this.off = [ev.on('land', (e: any) => { if (e?.kind === 'water' || e?.kind === undefined) crown(Math.min(1.4, (e?.speed ?? 8) / 16)); }), ev.on('pulse', () => this.whales.answer(this.ctx.player.pos))].filter(f => typeof f === 'function');
  }
  exit() { this.off.forEach(f => f()); this.off = []; }
  private applyLight() { const U = this.ctx.U, s = this.sky; U.uSunDir.value.copy(s.moon); if (s.moon.y < 0.05) { U.uSunDir.value.y = 0.05; U.uSunDir.value.normalize(); } U.uSunCol.value.setRGB(2.3, 2.08, 1.72).multiplyScalar(s.gain); U.uWind.value.set(-2.4, 0, 3.2, 0.5); this.sun.position.copy(U.uSunDir.value); this.sun.color.setRGB(1, 0.905, 0.75); this.sun.intensity = 2.4 * s.gain; }
  /** sounds and marks that happen once, in order */
  onAwaken(k: number) {
    const t = k * DUR, C: [number, () => void][] = [[1.6, () => { this.ctx.audio?.play?.('ripple', { gain: 1 }); this.wake.mark(false, HEART.x, HEART.z, HEART.x + 5, HEART.z, -2, 0.8, 0.4, 1.2); }], [6.0, () => this.ctx.audio?.play?.('subdrop', { gain: 0.4, rate: 0.6 })], [9.2, () => this.ctx.audio?.play?.('impact', { gain: 0.5, rate: 0.45 })], [12.2, () => this.ctx.audio?.play?.('impact', { gain: 0.9, rate: 0.5 })], [23.2, () => this.ctx.audio?.play?.('choirSwell', { gain: 0.8 })], [24.0, () => this.ctx.audio?.play?.('whale', { gain: 1, rate: 0.45, pos: this.lev.at(0, 0, 120) })]];
    if (k >= 0.999) { this.cue = C.length; return; } while (this.cue < C.length && t >= C[this.cue][0]) { const c = C[this.cue++]; if (t - c[0] < 0.6) c[1](); }
  }
  /** the sea carries him out of the chest before it lifts, and sets him down as its witness */
  private carry(dt: number, a: number) {
    const p = this.ctx.player, t = a * DUR; if (a <= 0 || a >= 0.999 || !(p as any).frozen) { if (a <= 0 || a >= 0.999) this.from = null; return; } if (!this.from) { this.from = p.pos.clone(); this.f0.copy(p.fwd); }
    const x = Math.min(1, Math.max(0, (t - 1.6) / 7.8)), k = x * x * x * (x * (x * 6 - 15) + 10), to = at(HEART_A + WIT[0], WIT[1]), ox = p.pos.x, oz = p.pos.z; p.pos.x = lerp(this.from.x, to.x, k); p.pos.z = lerp(this.from.z, to.z, k); p.pos.y = this.waves.height(p.pos.x, p.pos.z) + this.physics.hover; if (dt > 0) p.vel.set((p.pos.x - ox) / dt, 0, (p.pos.z - oz) / dt); const d = this.vm.copy(this.lev.at(0, 0, 230)).sub(p.pos).setY(0).normalize(); p.fwd.copy(this.f0).setY(0).normalize().lerp(d, ss(t, 0.8, 5)).normalize();
  }
  update(dt: number) {
    const { ctx } = this, a = this.awaken, t = a * DUR, p = ctx.player, W = this.waves; this.tick++;
    const front = ss(a, 0.055, 0.31), sw = ss(a, 0.60, 1); glass.set(front <= 0 ? -200 : 10 + 6400 * front ** 3, 8 + 260 * front, 0.42 * sw, 0.008 + 0.24 * sw); rise.set(8.5 * ss(t, 5.6, 10.6) * (1 - ss(t, 11.6, 15.5)), 40 + Math.max(0, t - 11.2) * 27, a < 0.999 ? 6.2 * ss(t, 11.2, 12.6) * Math.exp(-Math.max(0, t - 13) * 0.11) * (1 - ss(t, 24, 29)) : 0, 36); ring.x = 1.25 * ss(t, 16, 27);
    /* at the strike the song's great rose is drawn at the heart; here nothing may stand before her, so it opens behind the lens */ { const x = t - DUR * this.dropAt, h = this.heart!.position; if (a > 0 && a < 0.999 && Math.abs(x) < 0.5) { const c = ctx.camera; h.set(0, 0, 14).applyQuaternion(c.quaternion).add(c.position); } else if (h.x !== HEART.x) h.copy(HEART); }
    this.sky.update(dt, a); this.applyLight(); this.lev.update(dt, a, DUR, p.pos); this.carry(dt, a); const s = W.sample(p.pos.x, p.pos.z), sx = s.rx, sz = s.rz, sy = s.y; this.physics.water = sy; this.mirY = lerp(this.mirY, sy, dt > 0 ? 0.25 : 1); W.keepFresh();
    if (dt > 0) {
      const sp = Math.hypot(p.vel.x, p.vel.z), con = 1 - ss(Math.abs(p.pos.y - sy), 0.9, 2.4), k = con * Math.min(1, sp / 24), cv = Math.max(-1, Math.min(1, (p as any).carve ?? 0)), ac = Math.abs(cv); if (isNaN(this.pr.x) || Math.hypot(sx - this.pr.x, sz - this.pr.y) > 30) this.pr.set(sx, sz);
      if (k > 0.01) { /* a narrow trail of lace, and two arms that open behind the board */ this.wake.mark(true, this.pr.x, this.pr.y, sx, sz, 0.36, -0.060 * k * (1 + ac), 0.72 * k, 0.62 * k * (0.6 + 0.6 * ac)); this.wake.mark(false, this.pr.x, this.pr.y, sx, sz, 1.5, 0, 0.34 * k, 0.10 * k); if (sp > 6) { const ux = p.vel.x / sp, uz = p.vel.z / sp, tn = 0.30, L = [0.8, 5, 12, 23], F = [0.95, 0.70, 0.42]; for (const sd of [1, -1]) for (let i = 0; i < 3; i++) { const q = (l: number): [number, number] => { const o = sd * (0.35 + l * tn); return [sx - ux * l - uz * o, sz - uz * l + ux * o]; }, A = q(L[i]), B = q(L[i + 1]); this.wake.mark(true, A[0], A[1], B[0], B[1], 0.20 + 0.07 * i, 0.020 * k * F[i], [0.60, 0.53, 0.485][i] * Math.min(1, k * 1.1) * (sd * cv > 0.1 ? 1.12 : 1), 0.16 * k * F[i]); } } }
      if (k > 0.25 && sp > 8) { const ux = p.vel.x / sp, uz = p.vel.z / sp, rx = -uz, rz = ux; if (ac > 0.22 && this.tick % 2 === 0) { const o = Math.sign(cv) * -1, w = ac * (0.5 + 0.5 * Math.min(1, sp / 45)); this.spray.small(p.pos.x + rx * o * 0.5 - ux * 0.6, sy + 0.12, p.pos.z + rz * o * 0.5 - uz * 0.6, p.vel.x * 0.42 + rx * o * (4 + 10 * w), 2.4 + 7.5 * w, p.vel.z * 0.42 + rz * o * (4 + 10 * w), 0.35, 0.055 + 0.10 * w, 1.1 + 0.8 * w, Math.min(1, 0.35 + w), 3); } else if (this.tick % 4 === 0) { const o = this.tick % 8 ? 1 : -1; this.spray.small(p.pos.x + rx * o * 0.35, sy + 0.08, p.pos.z + rz * o * 0.35, p.vel.x * 0.5 + rx * o * 3.0, 1.6 + sp * 0.04, p.vel.z * 0.5 + rz * o * 3.0, 0.2, 0.05, 0.8, 0.55 * k, 3); } }
      if (this.wet !== !!(p as any).submerged) { this.wet = !!(p as any).submerged; const g = Math.min(1.3, 0.5 + Math.abs(p.vel.y) / 18); for (let i = 0; i < 5; i++) this.spray.small(p.pos.x, sy + 0.1, p.pos.z, p.vel.x * 0.4, (5 + 9 * g) * (0.5 + 0.18 * i), p.vel.z * 0.4, 0.5 + 0.2 * i, 0.10 + 0.05 * i, 2.1, 1, 0); this.wake.mark(true, sx, sz, sx + 2, sz, -1.1, 0.4, 1, 1.6); }
      if (this.tick % 4 === 0) { let n = 0; for (const f of this.temple.feet) { if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 330 && (n++ + (this.tick >> 2)) % 5 === 0) this.wake.mark(false, f.x, f.z, f.x, f.z, 6.5, 0.05 * Math.sin(this.tick * 0.11 + n), 0.55, 0.05); } }
      this.pr.set(sx, sz); this.wake.update(dt, sx, sz);
    }
    this.whales.update(dt, a, p.pos, p.vel); this.shoal.update(dt, p.pos, p.vel, (x, z) => W.height(x, z), p.mode === 'ride', (x, y, z, up) => { this.spray.small(x, W.height(x, z), z, 0, up, 0, 0.12, 0.05, 0.9, 0.35, 0); void y; });
    const ra = p.pos.x * FX + p.pos.z * FZ, woke = a > 0.75, fa = woke ? HEART_A + 40 : Math.min(HEART_A, Math.max(300, ra + 210)); this.vm.copy(at(fa, woke ? 60 : 4, woke ? 150 : 42)); this.birds.centre.set(this.vm.x, this.vm.y, this.vm.z, woke ? 150 : 46);
    const D = this.drop.state, fall = ss(a, 0.004, 0.053); D.y = 3.3 + 0.16 * Math.sin(ctx.U.uTime.value * 0.8) - 5.4 * fall * fall; D.w = a > 0.056 ? 0 : 1; this.drop.mesh.visible = a <= 0.056; this.ocean.ht.set(0, glass.x, ss(a, 0.055, 0.07) * (1 - ss(a, 0.22, 0.31)), 0);
    const M = this.media, near = Math.hypot(p.pos.x - HEART.x, p.pos.z - HEART.z) < 1300 ? 1 : 0, A = this.lev.at(0, 0, 300, this.vm); M.uLvA.value.set(A.x, A.y, A.z, 56); const B = this.lev.at(0, 0, 20, this.vm); M.uLvB.value.set(B.x, B.y, B.z, 0); M.uLvM.value.set(near * ss(t, 7, 13) * (1 - 0.35 * ss(t, 24, 30)), 0, 0, 0); this.mfx.visible = this.lev.water.visible;
    const inn = 1 - ss(a, 0.05, 0.3); this.media.uSea.value.set(lerp(6800, 9000, front), inn, 0.0042 * inn + 0.0016 * sw, 0); this.look.dof.amount = 0;
    const kk = Math.round(a * 8); if (kk !== this.envK) { this.envK = kk; this.scene.environment = this.sky.bakeEnv(); } if (this.sky.thunder > 0 && ctx.U.uTime.value > this.sky.thunder) { this.sky.thunder = 0; ctx.audio?.play?.('thunder', { gain: 0.22, rate: 0.7 }); }
  }
  private prepass(cam: THREE.PerspectiveCamera) { if (this.busy || !cam.isPerspectiveCamera) return; this.busy = true; const r = this.ctx.renderer, old = r.getRenderTarget(), c = this.vm.setFromMatrixPosition(cam.matrixWorld), q = this.waves.sample(c.x, c.z); this.media.uWl.value.set(q.y, -q.nx / q.ny, -q.nz / q.ny, Math.abs(c.y - q.y)); this.snow.visible = c.y < q.y + 0.4; this.waves.render(); this.sky.render(); this.ocean.renderMirror(this.mfx.visible ? [this.scene, this.mfx] : [this.scene], this.mirY); this.ocean.select(cam); r.setRenderTarget(old); this.busy = false; }
  dispose() { this.off.forEach(f => f()); this.scene.onBeforeRender = () => {}; this.waves?.dispose(); this.sky?.dispose(); this.wake?.dispose(); this.ocean?.dispose(); this.whales?.dispose(); this.spray?.dispose(); this.lev?.dispose(); super.dispose(); }
}
