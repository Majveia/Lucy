import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { makeSun } from '../../core/scene-kit';
import { keyShot } from '../../play/camera';
import { CAN0, CAN1, FX, FZ, HEART, HEART_A, RX, RZ, at, arr, glass } from './layout';
import { Waves } from './waves';
import { Sky } from './sky';
import { Wake } from './wake';
import { Ocean } from './ocean';
import { Whales } from './whales';
import { Temple, ROSE_A } from './temple';
import { Shoal, Spray, makeBirds, makeDrop, makePipes, makeSnow } from './fx';
import { makeAerial, makeVolume, mediaUniforms } from './under';

const ss = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;

/** THE MIRROR SEA. "We came up out of this water, you and I. It still knows us." */
export default class SeaRealm extends Realm {
  readonly id = 'sea' as const; dropAt = 0.5; beats: { id: string; position: THREE.Vector3; radius: number }[] = [];
  waves!: Waves; sky!: Sky; wake!: Wake; ocean!: Ocean; whales!: Whales; temple!: Temple; spray!: Spray; shoal!: Shoal; private birds!: ReturnType<typeof makeBirds>; private drop!: ReturnType<typeof makeDrop>; private snow!: THREE.Points; private pipes!: THREE.Mesh; private mfx = new THREE.Scene(); sun!: any; media = mediaUniforms();
  private busy = false; private hit: GroundHit = { y: 0, n: new THREE.Vector3(0, 1, 0), kind: 'water' }; private pr = new THREE.Vector2(NaN, NaN); private envK = -1; private off: (() => void)[] = []; private mirY = 0; private tick = 0; private wet = false; private fell = false; private crowned = false; private vm = new THREE.Vector3();
  async build() {
    const { ctx } = this; this.near = 0.15; this.far = 60000; this.awakenDuration = 18; this.look = defaultLook({ exposure: 1.0, bloom: 0.10, bloomScatter: 0.74, halation: 0.3, vignette: 0.24, grain: 0.018, sharpen: 0.35, motionBlur: 0.5, ao: 0.9, gi: 0.6, saturation: 1.05 });
    this.physics = { gravity: 17, cruise: 30, surge: 78, hover: 0.55, center: at(1100, 0), radius: 2700, ceiling: 700, water: 0 }; this.spawn = { position: at(0, 0, 3), yaw: -0.05, pitch: -0.05, speed: 20 }; this.heart = { position: HEART.clone(), radius: 17 };
    this.waves = new Waves(ctx); await ctx.breathe(); this.sky = new Sky(ctx); await this.sky.load(); await ctx.breathe(); this.wake = new Wake(ctx, this.waves); this.ocean = new Ocean(ctx, this.waves, this.sky, this.wake); this.spray = new Spray(ctx, this.sky); await ctx.breathe();
    this.whales = new Whales(ctx, this.sky, this.waves, this.wake, this.spray, this.ocean); await ctx.breathe(); this.temple = new Temple(ctx); await ctx.breathe(); this.shoal = new Shoal(ctx, this.sky); this.birds = makeBirds(ctx, this.sky); this.drop = makeDrop(ctx, this.sky); this.snow = makeSnow(ctx); this.pipes = makePipes(ctx, this.sky);
    this.scene.add(this.sky.dome, this.ocean.mesh, this.ocean.coverMesh, this.whales.mesh, this.temple.group, this.shoal.fish, this.shoal.mantas, this.birds.mesh, this.drop.mesh); this.fx.add(this.spray.huge.mesh, this.spray.fine.mesh, this.pipes, this.snow); const tw = new THREE.Mesh(this.pipes.geometry, this.pipes.material); tw.frustumCulled = false; this.mfx.add(tw); this.ocean.mirror.hide = [this.sky.dome, this.ocean.mesh, this.shoal.mantas, this.birds.mesh];
    this.sun = makeSun(ctx, { reach: 240, normalBias: 0.08, size: Math.min(2048, ctx.quality.shadow) }); this.scene.add(this.sun); this.aerial = makeAerial(this.sky, this.media); this.volume = makeVolume(ctx, this.sky, this.sun, this.media);
    this.sky.update(0, this.awaken); this.scene.environment = this.sky.bakeEnv(); this.scene.environmentIntensity = 1; this.scene.onBeforeRender = (_r: any, _s: any, cam: any) => this.prepass(cam); this.layout();
  }
  private layout() {
    const line = (l: [number, number, number][]) => l.map(q => at(q[0], q[1], q[2])); this.paths = [
      { points: line([[34, 0, 2.4], [80, 5, 2.6], [130, -7, 2.4], [185, -4, 2.8], [240, 3, 3.2], [310, -5, 3.4], [380, 4, 3.4], [450, 0, 3.6], [ROSE_A - 40, 0, 4], [ROSE_A, 0, 4.4]]), count: 84, color: 0xffd9a0 },
      { points: line([[620, 6, 3.6], [680, -12, 6], [740, 8, 5], [800, 18, 8], [860, -10, 6], [920, -16, 8], [985, 4, 4]]), count: 48, color: 0xffd9a0 },
      { points: Array.from({ length: 15 }, (_, i) => { const a = CAN0 + 30 + (i / 14) * (CAN1 - CAN0 - 40), k = Math.sin(i * 1.15), c = 7 * Math.sin((a - CAN0) * 0.0105) + k * 23, r = Math.abs(k * 23), f = ss(r, 5, 27) / (1 + ((r - 33) / 15) ** 2); return at(a, c, 3 + 21 * f); }), count: 96, color: 0xbfeaff },
      { points: line([[1650, 6, 4], [1740, -20, 6], [1830, 14, 6], [1930, 10, 4], [2030, -8, 3], [2120, -4, 2.6], [2215, 0, 2.6]]), count: 60, color: 0xffd9a0 },
      { points: Array.from({ length: 25 }, (_, i) => { const g = (i / 24) * Math.PI * 2; return at(HEART_A + Math.cos(g) * 58, Math.sin(g) * 58, 2.4 + 0.8 * Math.sin(g * 6)); }), count: 48, closed: true, color: 0x9fe8ff }];
    const n = at(1, 0).sub(at(0, 0)).normalize(); this.gates = [{ to: 'deep', position: at(-70, 6, 7), normal: n.clone(), radius: 5.5 }, { to: 'deep', position: at(HEART_A + 150, 0, 8), normal: n.clone(), radius: 6.5, open: () => this.awaken > 0.95 }]; this.beats = [{ id: 'sea_2', position: at(CAN0 - 60, 0, 6), radius: 120 }];
    // low cameras float: heights are read from the living surface, the diver's camera hangs below the companion
    const W = this.waves, up = (a: number, c: number, h: number): [number, number, number] => { const p = at(a, c); return [p.x, W.height(p.x, p.z) + h, p.z]; }; const wh = (j: number, f: number, r: number, y: number, top: number): [number, number, number] => { const P = this.whales.list[1].P; return [P[j * 3] + FX * f + RX * r, Math.min(top, P[j * 3 + 1] + y), P[j * 3 + 2] + FZ * f + RZ * r]; };
    this.views = {
      spawn: { t: 6 }, moonroad: { get pos() { return up(12, -9, 1.35); }, target: arr(120, 2, 7), fov: 50, bare: true, t: 7.5 }, clouds: { pos: arr(0, 0, 9), target: arr(100, -28, 28), fov: 60, bare: true, t: 3.4 }, crest: { get pos() { return up(30, 7, 0.75); }, target: arr(62, 2, 1.6), fov: 40, bare: true, t: 9 }, whale: { get pos() { return up(74, 139, 3.4); }, target: arr(170, 116, 13), fov: 54, bare: true, t: 4.7 }, breach: { get pos() { return up(590, 46, 3.2); }, target: arr(700, 72, 34), fov: 56, bare: true, t: 9.4 },
      under: { get pos() { return wh(9, -34, -17, -22, -9); }, get target() { return wh(7, 10, 3, 3, 2); }, fov: 72, bare: true, t: 9 }, arch: { get pos() { return up(168, -9, 3.6); }, target: arr(420, 1, 34), fov: 62, t: 5, bare: true }, canyon: { player: { pos: arr(1120, 2, 4), yaw: -0.15, speed: 34 }, t: 3 }, heart: { player: { pos: arr(HEART_A - 92, -6, 2), yaw: -0.15, speed: 8 }, t: 2 }, bloom: { pos: arr(HEART_A - 262, -10, 7), target: arr(HEART_A, 0, 44), fov: 62, awaken: 0.68, t: 3, bare: true }, awakened: { pos: arr(HEART_A - 300, -12, 7), target: arr(HEART_A, 0, 36), fov: 60, awaken: 1, t: 9, bare: true }, mirror: { player: { pos: arr(HEART_A - 170, 10, 1), yaw: -0.2, speed: 14 }, awaken: 1, t: 6 },
    };
  }
  introShot(): CineShot | null { if (this.awaken > 0.5) return null; return keyShot([{ at: 0, pos: arr(-34, 13, 1.7), target: arr(60, 3, 3.6), fov: 38, roll: 0.02 }, { at: 3.2, pos: arr(-20, 9, 2.6), target: arr(120, 6, 9), fov: 42 }, { at: 6.4, pos: arr(-4, 5, 9), target: arr(200, 8, 20), fov: 54 }, { at: 8.6, pos: arr(6, 1, 4.6), target: arr(140, 2, 7), fov: 60 }] as any, { ease: 'smooth', blendIn: 0, blendOut: 1.8, letterbox: 1 } as any); }
  awakenShot(): CineShot | null { const H = HEART_A; return keyShot([{ at: 0, pos: arr(H - 21, 7, 2.2), target: arr(H, 0, 3.4), fov: 38 }, { at: 1.7, pos: arr(H - 24, 6, 2.6), target: arr(H, 0, 1.2), fov: 40 }, { at: 5.2, pos: arr(H - 120, -10, 26), target: arr(H + 60, 0, 6), fov: 56 }, { at: 8.6, pos: arr(H - 236, -12, 8), target: arr(H, 0, 24), fov: 58 }, { at: 13.2, pos: arr(H - 262, -10, 6.5), target: arr(H, 0, 44), fov: 62 }, { at: 18, pos: arr(H - 285, -4, 13), target: arr(H + 40, 0, 40), fov: 58 }] as any, { ease: 'smooth', blendIn: 0.9, blendOut: 2.4, letterbox: 1 } as any); }
  ground(p: THREE.Vector3): GroundHit { const s = this.waves.sample(p.x, p.z), h = this.hit; h.y = s.y; h.n.set(s.nx, s.ny, s.nz); return h; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { push.set(0, 0, 0); let hit = this.temple.collide(p, r, push); if (p.y < -140 + r) { push.y += -140 + r - p.y; hit = true; } return hit; }
  enter() {
    const ev = this.ctx.events as any, S = this.spray; if (this.ctx.story?.awakened?.has('sea')) this.awaken = 1; this.pr.set(NaN, NaN); this.envK = -1; this.applyLight(); this.off.forEach(f => f());
    const crown = (k: number) => { const p = this.ctx.player.pos, v = this.ctx.player.vel, s = this.waves.sample(p.x, p.z); for (let i = 0; i < 4; i++) S.small(p.x, s.y + 0.1, p.z, v.x * 0.3, (4 + 7 * k) * (0.6 + 0.2 * i), v.z * 0.3, 0.45 + 0.25 * i, 0.10 + 0.05 * i, 1.6 + 0.7 * k, 1, 0); this.wake.mark(true, s.rx, s.rz, s.rx + 1.6, s.rz, -0.9, 0.35 * k, 0.9, 1.4); this.wake.mark(true, s.rx, s.rz, s.rx, s.rz, 1.6, -0.5 * k, 1, 1.6); };
    this.off = [ev.on('land', (e: any) => { if (e?.kind === 'water' || e?.kind === undefined) crown(Math.min(1.4, (e?.speed ?? 8) / 16)); }), ev.on('pulse', () => this.whales.answer(this.ctx.player.pos))].filter(f => typeof f === 'function');
  }
  exit() { this.off.forEach(f => f()); this.off = []; }
  private applyLight() { const U = this.ctx.U, s = this.sky; U.uSunDir.value.copy(s.moon); if (s.moon.y < 0.05) { U.uSunDir.value.y = 0.05; U.uSunDir.value.normalize(); } U.uSunCol.value.setRGB(2.3, 2.08, 1.72).multiplyScalar(s.gain); U.uWind.value.set(-2.4, 0, 3.2, 0.5); this.sun.position.copy(U.uSunDir.value); this.sun.color.setRGB(1, 0.905, 0.75); this.sun.intensity = 2.4 * s.gain; }
  onAwaken(k: number) { if (k > 0.055 && k < 0.2 && !this.fell) { this.fell = true; this.ctx.audio?.play?.('ripple', { gain: 1 }); this.wake.mark(false, HEART.x, HEART.z, HEART.x + 5, HEART.z, -2, 0.8, 0.4, 1.2); } if (k > 0.52 && k < 0.8 && !this.crowned) { this.crowned = true; this.ctx.audio?.play?.('impact', { gain: 0.9, rate: 0.5 }); } }
  update(dt: number) {
    const { ctx } = this, a = this.awaken, p = ctx.player, W = this.waves; this.tick++;
    const front = ss(a, 0.055, 0.44), sw = ss(a, 0.84, 1); glass.set(front <= 0 ? -200 : 10 + 6400 * front ** 3, 8 + 260 * front, 0.10 * sw, 0.010 + 0.035 * sw); this.sky.update(dt, a); this.applyLight(); const s = W.sample(p.pos.x, p.pos.z), sx = s.rx, sz = s.rz, sy = s.y; this.physics.water = sy; this.mirY = lerp(this.mirY, sy, dt > 0 ? 0.25 : 1); W.keepFresh();
    if (dt > 0) {
      const sp = Math.hypot(p.vel.x, p.vel.z), con = 1 - ss(Math.abs(p.pos.y - sy), 0.9, 2.4), k = con * Math.min(1, sp / 26), cv = Math.max(-1, Math.min(1, (p as any).carve ?? 0)), ac = Math.abs(cv); if (isNaN(this.pr.x) || Math.hypot(sx - this.pr.x, sz - this.pr.y) > 30) this.pr.set(sx, sz);
      if (k > 0.01) { this.wake.mark(true, this.pr.x, this.pr.y, sx, sz, 0.55, -0.034 * k * (1 + ac), 0.55 * k + 0.4 * ac * k, 0.95 * k * (0.7 + 0.5 * ac)); this.wake.mark(false, this.pr.x, this.pr.y, sx, sz, 2.1, 0, 0.34 * k, 0.55 * k); }
      if (k > 0.25 && sp > 8) { const ux = p.vel.x / sp, uz = p.vel.z / sp, rx = -uz, rz = ux; if (ac > 0.22 && this.tick % 2 === 0) { const o = Math.sign(cv) * -1, w = ac * (0.5 + 0.5 * Math.min(1, sp / 45)); this.spray.small(p.pos.x + rx * o * 0.5 - ux * 0.6, sy + 0.12, p.pos.z + rz * o * 0.5 - uz * 0.6, p.vel.x * 0.42 + rx * o * (4 + 10 * w), 2.4 + 7.5 * w, p.vel.z * 0.42 + rz * o * (4 + 10 * w), 0.35, 0.055 + 0.10 * w, 1.1 + 0.8 * w, Math.min(1, 0.35 + w), 3); } else if (this.tick % 5 === 0) { const o = this.tick % 10 ? 1 : -1; this.spray.small(p.pos.x + rx * o * 0.35, sy + 0.08, p.pos.z + rz * o * 0.35, p.vel.x * 0.5 + rx * o * 2.6, 1.4 + sp * 0.03, p.vel.z * 0.5 + rz * o * 2.6, 0.2, 0.045, 0.8, 0.45 * k, 3); } }
      if (this.wet !== !!(p as any).submerged) { this.wet = !!(p as any).submerged; const g = Math.min(1.3, 0.5 + Math.abs(p.vel.y) / 18); for (let i = 0; i < 5; i++) this.spray.small(p.pos.x, sy + 0.1, p.pos.z, p.vel.x * 0.4, (5 + 9 * g) * (0.5 + 0.18 * i), p.vel.z * 0.4, 0.5 + 0.2 * i, 0.10 + 0.05 * i, 2.1, 1, 0); this.wake.mark(true, sx, sz, sx + 2, sz, -1.1, 0.4, 1, 1.6); }
      if (this.tick % 4 === 0) { let n = 0; for (const f of this.temple.feet) { if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 330 && (n++ + (this.tick >> 2)) % 5 === 0) this.wake.mark(false, f.x, f.z, f.x, f.z, 4.2, 0.05 * Math.sin(this.tick * 0.11 + n), 0.42, 0.10); } }
      this.pr.set(sx, sz); this.wake.update(dt, sx, sz);
    }
    this.whales.update(dt, a, p.pos, p.vel); this.shoal.update(dt, p.pos, p.vel, (x, z) => W.height(x, z), p.mode === 'ride', (x, y, z, up) => { this.spray.small(x, W.height(x, z), z, 0, up, 0, 0.12, 0.05, 0.9, 0.35, 0); void y; });
    const ra = p.pos.x * FX + p.pos.z * FZ, fa = a > 0.5 ? HEART_A + 40 : Math.min(HEART_A, Math.max(300, ra + 210)); this.vm.copy(at(fa, 4, a > 0.5 ? 78 : 42)); this.birds.centre.set(this.vm.x, this.vm.y, this.vm.z, a > 0.5 ? 120 : 46);
    const D = this.drop.state, fall = ss(a, 0.004, 0.055); D.y = 3.3 + 0.16 * Math.sin(ctx.U.uTime.value * 0.8) - 5.4 * fall * fall; D.w = a > 0.06 ? 0 : 1; this.drop.mesh.visible = a <= 0.06; const near = 1 - ss(Math.hypot(p.pos.x - HEART.x, p.pos.z - HEART.z), 40, 420); this.ocean.ht.set((0.10 + 0.30 * near) * (1 - ss(a, 0.3, 0.5)) + 0.30 * ss(a, 0.5, 0.6), glass.x, ss(a, 0.055, 0.07) * (1 - ss(a, 0.30, 0.44)), 0); this.pipes.visible = a > 0.5 && a < 0.995; this.mfx.visible = this.pipes.visible;
    const inn = 1 - ss(a, 0.1, 0.4); this.media.uSea.value.set(lerp(11000, 16000, front), inn, 0.0042 * inn, 0); this.look.dof.amount = 0;
    const kk = Math.round(a * 8); if (kk !== this.envK) { this.envK = kk; this.scene.environment = this.sky.bakeEnv(); } if (this.sky.thunder > 0 && ctx.U.uTime.value > this.sky.thunder) { this.sky.thunder = 0; ctx.audio?.play?.('thunder', { gain: 0.22, rate: 0.7 }); }
  }
  private prepass(cam: THREE.PerspectiveCamera) { if (this.busy || !cam.isPerspectiveCamera) return; this.busy = true; const r = this.ctx.renderer, old = r.getRenderTarget(), c = this.vm.setFromMatrixPosition(cam.matrixWorld), q = this.waves.sample(c.x, c.z); this.media.uWl.value.set(q.y, -q.nx / q.ny, -q.nz / q.ny, Math.abs(c.y - q.y)); this.snow.visible = c.y < q.y + 0.4; this.waves.render(); this.sky.render(); this.ocean.renderMirror(this.mfx.visible ? [this.scene, this.mfx] : [this.scene], this.mirY); this.ocean.select(cam); r.setRenderTarget(old); this.busy = false; }
  dispose() { this.off.forEach(f => f()); this.scene.onBeforeRender = () => {}; this.waves?.dispose(); this.sky?.dispose(); this.wake?.dispose(); this.ocean?.dispose(); this.whales?.dispose(); this.spray?.dispose(); super.dispose(); }
}
