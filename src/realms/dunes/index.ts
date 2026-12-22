import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { makeSun } from '../../core/scene-kit';
import { keyShot } from '../../play/camera';
import { COURT, HEART, loadGiants, loadSand } from './data';
import { Ground } from './ground';
import { Terrain } from './terrain';
import { Giants } from './giants';
import { Sky } from './sky';
import { AERIAL, volumeGlsl } from './air';
import { FORM_GLSL } from './glsl';
import { Spray, Trail, motes, plumes } from './dust';
import { Rose, birds, witnesses } from './witness';

const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const E0 = 0.1081; // the sun stands 6.2 degrees high, inside the rose behind her head
/** the way through: crest, drowned face, ribs, hands, under the walker, the canyon of arms, over the rim, the court */
const WAY: number[][][] = [
  [[0, 426], [-12, 394], [-38, 346], [-78, 294], [-122, 250], [-172, 226], [-226, 216], [-280, 196], [-322, 158], [-342, 110], [-350, 58], [-343, 0], [-335, -60], [-322, -112], [-290, -146], [-246, -152]],
  [[-206, -146], [-176, -130], [-150, -104], [-128, -48], [-112, -2], [-86, 8], [-42, -14], [0, -26], [56, -27], [108, -28], [142, -12], [157, 18], [160, 48], [164, 84], [182, 114], [214, 122]],
  [[242, 104], [258, 66], [265, 24], [276, -92], [289, -205], [287, -246], [262, -274], [218, -291], [170, -306], [120, -324], [66, -342], [16, -353]],
];
/** drum skins and plates, one figure per bar: n, k (rad/m), plate a, b */
const FIGURES: number[][] = [[6, 0.150, 0.098, 0.176], [12, 0.205, 0.059, 0.216], [4, 0.235, 0.137, 0.157], [8, 0.175, 0.078, 0.255], [5, 0.262, 0.118, 0.196], [12, 0.150, 0.176, 0.216], [7, 0.222, 0.039, 0.196], [10, 0.250, 0.098, 0.275]];

export default class DunesRealm extends Realm {
  readonly id = 'dunes' as const; awakenDuration = 18; dropAt = 0.42;
  private g!: Ground; private terrain!: Terrain; private giants!: Giants; private sky!: Sky; private sun!: any; private trail!: Trail; private wide!: Trail; private spray!: Spray; private rose!: Rose; private off: (() => void)[] = [];
  private uGs = new THREE.Vector4(1, 0, 1, 0.0045); private uSunC = new THREE.Color(); private uMoonD = V3(0, 0.5, -0.86); private uMoonC = new THREE.Color(); private uNight = { value: 0 }; private misc = new THREE.Vector4(0, 0, 0, 0); private uAir = new THREE.Vector4(0.0010, 1500, 0, 0); private tLin = { value: null as THREE.Texture | null }; private hit: GroundHit = { y: 0, n: V3(0, 1, 0), kind: 'sand' };
  private lastE = -9; private vis = 1; private still = 0; private bar = -1; private fig = 0; private mixT = 1; private land = 0; private ti = 0; private kSeen = 0; private acc = 0; private tmp = V3(); private tmp2 = V3(); private sunBase = new THREE.Color(); private river: THREE.DataTexture | null = null; private front = 0; private rnd = 1;
  private r() { this.rnd = (this.rnd * 16807) % 2147483647; return this.rnd / 2147483647; }
  h(x: number, z: number) { return this.g.at(x, z); }
  ground(p: THREE.Vector3): GroundHit { const g = this.g; this.hit.y = g.at(p.x, p.z); this.hit.n.set(-g.gx, 1, -g.gz).normalize(); return this.hit; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { return this.giants ? this.giants.collide(p, r, push) : false; }

  async build() {
    const { ctx } = this, U = ctx.U; const [sand, data] = await Promise.all([loadSand(ctx), loadGiants(ctx)]); this.g = new Ground(sand); await ctx.breathe();
    this.look = defaultLook({ exposure: 0.92, contrast: 1.04, saturation: 1.06, bloom: 0.13, bloomScatter: 0.74, bloomTint: [1, 0.86, 0.7], halation: 0.3, streak: 0.0, flare: 0, vignette: 0.26, grain: 0.018, aberration: 0.3, sharpen: 0.3, motionBlur: 0.5, ao: 1, aoRadius: 2.2, gi: 0.8, ssr: 0 });
    this.physics = { ...this.physics, gravity: 19, cruise: 30, surge: 95, hover: 0.7, center: V3(0, 0, -60), radius: 1900, ceiling: 420 }; this.near = 0.15; this.far = 26000;
    const sky = this.sky = new Sky(ctx); this.scene.add(sky.mesh); const v = (x: any) => ({ value: x });
    const uni: Record<string, { value: any }> = { uGs: v(this.uGs), uSunC: v(this.uSunC), uMoonD: v(this.uMoonD), uMoonC: v(this.uMoonC), uNight: this.uNight, tAmb: v(sky.amb.texture), uChA: v(this.g.chA), uChB: v(this.g.chB), uCh: v(this.g.ch), uMisc: v(this.misc), tGsm: v(null), tGsmB: v(null), tTer: v(null), tTrail: v(null), tTrail2: v(null), uTr: v(null), uTr2: v(null), tRiver: v(null), uFoot: v(1) };
    this.trail = new Trail(ctx, 72, ctx.quality.level >= 2 ? 512 : 384, 1); this.wide = new Trail(ctx, 700, 512, 2.3); uni.tTrail = this.trail.tex; uni.tTrail2 = this.wide.tex; uni.uTr = this.trail.win as any; uni.uTr2 = this.wide.win as any;
    this.giants = new Giants(ctx, data, uni, (x, z) => this.h(x, z)); uni.tGsm.value = this.giants.map.texture; uni.tGsmB.value = this.giants.block.texture; this.scene.add(this.giants.group); await ctx.breathe();
    // the way: ground heights, thrown into the air where a crest would throw you
    this.paths = WAY.map((w, k) => { const c = new THREE.CatmullRomCurve3(w.map(q => V3(q[0], 0, q[1])), false, 'centripetal'); const L = c.getLength(), n = Math.round(L / 5), pts = c.getSpacedPoints(n); let y = -1e9, vy = 0; const dt = 5 / 42; pts.forEach(p => { const gy = this.h(p.x, p.z) + 1.7; if (y < -1e8) { y = gy; vy = 0; } vy -= 19 * dt; const ny = y + vy * dt; if (ny <= gy) { vy = THREE.MathUtils.clamp((gy - y) / dt, -30, 11); y = gy; } else y = ny; p.y = y; }); return { points: pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1), count: Math.round(L / 11), color: new THREE.Color(1, 0.72, 0.34), closed: false } as any; });
    { const S = 512, d = new Uint8Array(S * S * 4), m = 1400 / S; let run = 0; const all: THREE.Vector3[] = []; this.paths.forEach(p => all.push(...p.points)); for (let i = 1; i < all.length; i++) { const a = all[i - 1], b = all[i], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 2); for (let q = 0; q < n; q++) { const t = q / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, s = run + l * t; const cx = (x / 1400 + 0.5) * S - 0.5, cy = (z / 1400 + 0.5) * S - 0.5; for (let j = Math.floor(cy - 15); j <= cy + 15; j++) for (let k = Math.floor(cx - 15); k <= cx + 15; k++) { if (j < 0 || k < 0 || j >= S || k >= S) continue; const D = Math.max(0, 1 - Math.hypot(k - cx, j - cy) * m / 40) * 255, o = (j * S + k) * 4; if (D > d[o]) { d[o] = D; d[o + 1] = (s / 1400 % 1) * 255; } } } run += l; } const t = this.river = new THREE.DataTexture(d, S, S, THREE.RGBAFormat, THREE.UnsignedByteType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; uni.tRiver.value = t; } await ctx.breathe();
    this.terrain = new Terrain(ctx, this.g, uni); uni.tTer.value = this.terrain.shadow.texture; this.scene.add(this.terrain.mesh); await ctx.breathe();
    this.scene.add(witnesses(ctx, this.giants, uni, (x, z) => this.h(x, z)), birds(ctx, uni)); this.rose = new Rose(ctx, uni, HEART.clone()); this.scene.add(this.rose.mesh); await ctx.breathe();
    this.fx.add(plumes(ctx, this.g, uni, this.tLin)); this.spray = new Spray(ctx, uni, this.tLin); this.fx.add(this.spray.mesh); this.fx.add(motes(ctx, uni, FORM_GLSL)); await ctx.breathe();
    this.sun = makeSun(ctx, { reach: 90, normalBias: 0.03, radius: 2 }); this.scene.add(this.sun); if (this.sun.target) this.scene.add(this.sun.target);
    const q = ctx.quality.level; this.volume = { glsl: volumeGlsl([14, 18, 24, 30, 40][q] ?? 24), uniforms: { ...uni, uAir: v(this.uAir) } } as any; this.aerial = { glsl: AERIAL, uniforms: sky.uniforms };
    const y = (x: number, z: number, o = 0) => this.h(x, z) + o; let zc = 446, best = -1e9; for (let z = 450; z > 405; z -= 0.25) { const q2 = this.h(3, z); if (q2 > best) { best = q2; zc = z; } } const sp = V3(3, y(3, zc + 0.8, 0.7), zc + 0.8); this.spawn = { position: sp, yaw: -0.15, pitch: -0.05, speed: 0 };
    this.heart = { position: HEART.clone(), radius: 7.5 }; this.gates = [{ to: 'deep', position: V3(-14, y(-14, 508, 9), 508), normal: V3(0.05, 0, -1).normalize(), radius: 8 } as any, { to: 'deep', position: V3(-92, y(-92, -318, 9), -318), normal: V3(0.92, 0, -0.38).normalize(), radius: 8, open: () => this.awaken >= 0.995 }];
    const cr = V3(103, 0, 303); cr.y = y(cr.x, cr.z); const mp = V3(214, 0, 352); mp.y = y(mp.x, mp.z);
    this.views = {
      spawn: { player: { pos: [sp.x, sp.y, sp.z], yaw: -0.15, pitch: -0.05, speed: 0 } },
      crest: { pos: [90, y(90, 344, 1.5), 344], target: [128, y(124, 262, 7), 226], fov: 42 },
      sand: { pos: [mp.x, mp.y + 0.5, mp.z], target: [mp.x - 0.75, mp.y - 0.02, mp.z - 1.3], fov: 48, bare: true }, avenue: { pos: [9, y(9, 318, 5), 318], target: [0, 52, -520], fov: 34 },
      giant: { pos: [46, 136, -424], target: [2, 151, -520], fov: 40 }, hand: { pos: [-133, y(-133, 40, 9), 40], target: [-128, 52, -60], fov: 62 }, storm: { pos: [160, 74, 330], target: [900, 104, 196], fov: 46 },
      carve: { player: { pos: [-8, y(-8, 250, 0.7), 250], yaw: 0.25, pitch: -0.04, speed: 48 } }, stride: { pos: [96, y(96, 150, 3), 150], target: [166, 84, 40], fov: 58 }, drowned: { pos: [-150, y(-150, 268, 2.4), 268], target: [-172, 26, 150], fov: 56 }, ribs: { pos: [-338, y(-338, 52, 3), 52], target: [-341, 12, -60], fov: 66 }, mother: { pos: [-186, y(-186, -96, 2.5), -96], target: [-236, 78, -212], fov: 66 }, rim: { pos: [12, y(12, -158, 4), -158], target: [0, 70, -520], fov: 56 }, planet: { pos: [40, 62, 300], target: [30, 190, 900], fov: 52 }, court: { pos: [0, 24, -290], target: [0, -36, -358], fov: 60 },
      awakened: { pos: [34, y(34, -236, 3.5), -236], target: [6, 78, -520], fov: 62, awaken: 1 }, chladni: { pos: [0, 205, -230], target: [0, -36, -352], fov: 62, awaken: 1 },
    } as any;
    this.off.push(ctx.events.on('land', (e: any) => { this.land = Math.min(1.6, 0.35 + (e.speed ?? 6) * 0.055); })); if ((ctx as any).story?.awakened?.has?.('dunes')) { this.awaken = 1; this.kSeen = 1; } this.figure(0, 1); this.refresh(true); await ctx.breathe();
  }
  private figure(i: number, m: number) { const a = FIGURES[((i - 1) % 8 + 8) % 8], b = FIGURES[i % 8]; this.g.chA.set(a[0], a[1], a[2], a[3]); this.g.chB.set(b[0], b[1], b[2], b[3]); this.g.ch.x = m; }
  /** sun, sky and both world shadows from the state of the awakening */
  private refresh(force = false) {
    const k = this.awaken, U = this.ctx.U; const e = THREE.MathUtils.lerp(E0, 0.030, ss(0.03, 0.225, k)), lid = ss(0.215, 0.325, k), day = 1 - ss(0.235, 0.34, k); this.sky.day.set(day, ss(0.20, 0.3, k) * (1 - 0.8 * ss(0.5, 0.95, k)), lid, 0); const c = Math.cos(e), s = Math.sin(e); this.uGs.set(c, s, day > 0.002 && lid < 0.995 ? 1 : 0, 0.0045); this.sky.atm.sun.set(0, s, -c);
    const deep = e - 0.32 * ss(0.33, 0.55, k); this.sky.sunT.set(0, Math.sin(deep), -Math.cos(deep)); const night = ss(0.27, 0.37, k); this.uNight.value = night; this.sky.place(ss(0.43, 0.93, k), k >= 0.93 ? Math.sin(this.ti * 0.006) * 5 : 0);
    if (force || Math.abs(e - this.lastE) > 0.0032 && this.uGs.z > 0) { this.lastE = e; this.giants.setSun(c, s); this.terrain.setSun(s / c); } this.sky.update(this.scene);
    const q = this.sunBase.copy(this.sky.sunLight); const l = q.r * 0.2126 + q.g * 0.7152 + q.b * 0.0722; this.uSunC.setRGB(q.r * 0.78 + l * 0.30, q.g * 0.86 + l * 0.10, q.b * 0.95 + l * 0.02).multiplyScalar(2.75 * day * (1 - lid)); const mw = night * (0.10 + 0.9 * ss(0.5, 0.95, k)); this.uMoonD.copy(this.sky.plD); this.uMoonC.setRGB(0.60, 0.74, 1.0).multiplyScalar(0.62 * mw); U.uSunDir.value.copy(this.uGs.z > 0 ? this.sky.atm.sun : this.uMoonD); U.uSunCol.value.copy(this.uGs.z > 0 ? this.uSunC : this.uMoonC);
  }
  /** how much of the sun reaches a point: marched through dunes and stone */
  private sunAt(p: THREE.Vector3) { if (this.uGs.z < 0.5) return 0; const c = this.uGs.x, s = this.uGs.y; let v = 1, t = 2.5; for (let i = 0; i < 26 && v > 0; i++) { this.g.spline(p.x, p.z - c * t); const h = this.g.r - Math.abs(this.g.k), d = p.y + s * t - h; v = Math.min(v, THREE.MathUtils.clamp(d / (0.012 * t + 0.25) + 0.5, 0, 1)); t += Math.max(2, d * 2.2, t * 0.16); if (t > 1500) break; } t = 1.5; for (let i = 0; i < 90 && v > 0 && t < 900; i++) { const d = this.giants.field(p.x, p.y + s * t, p.z - c * t); v = Math.min(v, THREE.MathUtils.clamp(d / (0.006 * t + 0.3) + 0.5, 0, 1)); t += Math.max(1.2, d * 0.95); } return v; }

  update(dt: number, t: number) {
    const { ctx } = this, U = ctx.U, p = ctx.player, k = this.awaken; this.ti = t; const beat = U.uBeat.value as THREE.Vector4; this.refresh();
    // figures change on the bar, and the sand takes a moment to follow
    const bar = Math.floor(t / 2.4); const phase = beat.z ?? 0; if (phase < this.acc - 0.5 || (beat.x === 0 && beat.z === 0 && bar !== this.bar)) { this.bar = bar; if (k > 0.44) { this.fig++; this.mixT = 0; } } this.acc = phase; this.mixT = Math.min(1, this.mixT + dt / 0.75); this.figure(this.fig + 1, k > 0.44 ? 1 - Math.pow(1 - this.mixT, 3) : 1);
    this.front = k < 0.415 ? 0 : 30 + 1500 * Math.pow(ss(0.415, 0.93, k), 1.35); const on = ss(0.415, 0.44, k); this.g.ch.y = on * (0.36 + 0.10 * (beat.x ?? 0) + 0.7 * Math.exp(-Math.pow((k - 0.43) / 0.03, 2))); this.g.ch.z = this.front + 46; this.g.ch.w = on * (0.75 + 0.55 * (beat.x ?? 0));
    this.giants.update(THREE.MathUtils.clamp((k - 0.47) / 0.40, 0, 1.0), THREE.MathUtils.clamp((k - 0.62) / 0.34, 0, 1)); this.rose.update(t, ss(0.02, 0.10, k) * 0.35 + ss(0.41, 0.6, k) * 0.65);
    // the rider in the sun or out of it
    this.tmp.copy(p.pos); this.tmp.y += 0.9; const vis = this.sunAt(this.tmp); this.vis += (vis - this.vis) * (dt > 0 ? 1 - Math.exp(-dt * 14) : 1); const L = this.sun; if (this.uGs.z > 0.5) { L.position.copy(this.sky.atm.sun); L.color.copy(this.uSunC); L.intensity = this.vis; } else { L.position.copy(this.uMoonD); L.color.copy(this.uMoonC); L.intensity = 1.6; } this.scene.environmentIntensity = 1;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.083 + 1); this.misc.w = gust; U.uWind.value.set(-0.574 * 6, 0, -0.819 * 6, gust);
    this.still = p.speed < 0.6 && p.mode === 'ride' ? this.still + dt : Math.max(0, this.still - dt * 3); this.misc.x = ss(6, 16, this.still); if (this.still < 0.5 || this.misc.x < 0.01) { this.misc.y = p.pos.x; this.misc.z = p.pos.z; }
    // furrow, rooster tails, landings
    const near = p.mode === 'ride' && p.height < 1.0; const sp = p.speed, c = p.carve, ac = Math.abs(c); const q = near ? Math.min(1, sp / 16) : 0; const crater = this.land > 0 && near ? this.land : 0; const w = 0.24 + 0.26 * ac; this.trail.step(dt, p.pos.x, p.pos.z, q * (0.12 + 0.16 * ac), w, -c * 0.8, q, crater * 1.5, crater); this.wide.step(dt, p.pos.x, p.pos.z, q * 0.3, w, 0, q, 0, 0);
    if (dt > 0) this.throwSand(dt, near, sp, c, ac, crater); this.terrain.update(ctx.camera); const lin = (ctx.pipeline as any).lin; if (lin) this.tLin.value = lin.texture;
    if (this.sky.flash(dt, t)) { this.tmp.set(Math.sin(1.75 + this.sky.storm.x), 0.05, -Math.cos(1.75 + this.sky.storm.x)).multiplyScalar(600).add(p.pos); (ctx.audio as any)?.play?.('thunder', { pos: this.tmp.clone(), gain: 0.22, rate: 0.7 }); }
  }
  private throwSand(dt: number, near: boolean, sp: number, c: number, ac: number, crater: number) {
    const { ctx } = this, p = ctx.player, S = this.spray, now = ctx.U.uTime.value as number, lit = this.vis, den = ctx.quality.density, g = this.g; const f = this.tmp.copy(p.vel); f.y = 0; const fl = f.length() || 1; f.divideScalar(fl); const sx = -f.z, sz = f.x; // right of travel
    if (near && sp > 5) { const out = c > 0 ? -1 : 1; const n = (dt * den * (sp * 0.9 + ac * ac * sp * 13)); let m = Math.floor(n + this.r()); m = Math.min(m, 90); for (let i = 0; i < m; i++) { const u = this.r(), b = u * dt, side = this.r() < 0.12 + 0.86 * ac ? out : (this.r() < 0.5 ? -1 : 1); const x = p.pos.x - f.x * (0.75 + sp * b) + sx * side * 0.25, z = p.pos.z - f.z * (0.75 + sp * b) + sz * side * 0.25; const y = g.at(x, z); const pw = (0.25 + ac * 1.05) * (0.35 + 0.65 * this.r()), grain = this.r() < 0.62; const out1 = side * pw * (2.2 + sp * 0.115), upv = pw * (1.6 + sp * 0.105) * (0.5 + 0.7 * this.r()); const carry = 0.10 + 0.42 * this.r(); S.emit(now - b, x, y + 0.06, z, p.vel.x * carry + sx * out1 + (this.r() - 0.5) * 1.6, upv + p.vel.y * 0.3, p.vel.z * carry + sz * out1 + (this.r() - 0.5) * 1.6, grain ? 0.010 + 0.016 * this.r() : 0.32 + 0.62 * this.r() + ac * 0.5, grain ? 0.55 + 0.8 * this.r() : 0.8 + 1.5 * this.r(), grain, lit); } }
    if (crater > 0) { const m = Math.round(170 * crater * den); for (let i = 0; i < m; i++) { const a = this.r() * 6.283, r = 0.3 + this.r() * 0.6, v = (2.2 + 7.5 * this.r()) * crater, grain = this.r() < 0.55; const x = p.pos.x + Math.cos(a) * r, z = p.pos.z + Math.sin(a) * r; S.emit(now, x, g.at(x, z) + 0.08, z, Math.cos(a) * v + p.vel.x * 0.35, (1.2 + 5.2 * this.r()) * crater, Math.sin(a) * v + p.vel.z * 0.35, grain ? 0.012 + 0.018 * this.r() : 0.5 + 0.9 * this.r(), grain ? 0.7 + 0.9 * this.r() : 1.2 + 1.7 * this.r(), grain, lit); } } if (near) this.land = 0; S.flush();
  }
  onAwaken(k: number) { const a = this.ctx.audio as any; const at = (x: number) => this.kSeen < x && k >= x; if (at(0.31)) a?.play?.('subdrop', { gain: 0.7 }); if (at(0.42)) { a?.play?.('impact', { gain: 0.9 }); this.fig++; this.mixT = 0; } if (at(0.62)) a?.play?.('choirSwell', { gain: 0.7 }); this.kSeen = Math.max(this.kSeen, k); }
  introShot(): CineShot { const y = (x: number, z: number, o: number) => this.h(x, z) + o, s = this.spawn.position; return keyShot([{ at: 0, pos: [30, y(30, 412, 0.42), 412], target: [6, y(6, 424, 0.5), 424], fov: 34, dof: 0.6, focus: 6 }, { at: 3.6, pos: [22, y(22, 420, 1.2), 420], target: [-10, y(0, 400, 8), 330], fov: 38 }, { at: 7.4, pos: [6, y(6, 446, 4.2), 448], target: [0, 60, -300], fov: 50 }, { at: 9.5, pos: [s.x, s.y + 2.1, s.z + 6.0], target: [s.x, s.y + 2.4, s.z - 30], fov: 60 }] as any, { duration: 9.5, blendOut: 1.6, letterbox: 1, ease: 'smooth' } as any); }
  awakenShot(): CineShot { const y = (x: number, z: number, o: number) => this.h(x, z) + o; return keyShot([{ at: 0, pos: [5.5, -33.4, -345], target: [0, -32.4, -356], fov: 46 }, { at: 1.5, pos: [20, 30, -230], target: [0, 90, -520], fov: 50 }, { at: 2.9, pos: [24, y(24, -150, 7), -150], target: [0, 128, -600], fov: 40 }, { at: 5.6, pos: [22, y(22, -146, 8.5), -146], target: [0, 86, -600], fov: 34 }, { at: 7.2, pos: [4, 128, -286], target: [0, -36, -352], fov: 58 }, { at: 8.6, pos: [2, 150, -292], target: [0, -36, -355], fov: 60 }, { at: 11.0, pos: [-10, 214, -230], target: [0, -30, -360], fov: 62 }, { at: 13.4, pos: [-64, 96, -330], target: [0, 140, -510], fov: 50 }, { at: 16.4, pos: [-38, 70, -372], target: [0, 160, -520], fov: 54 }, { at: 19.5, pos: [30, 2, -240], target: [6, 96, -520], fov: 62 }] as any, { duration: 19.5, blendIn: 0.8, blendOut: 2.2, letterbox: 1, ease: 'smooth' } as any); }
  dispose() { this.off.forEach(f => f()); this.off = []; this.giants?.dispose(); this.terrain?.dispose(); this.sky?.dispose(); this.trail?.dispose(); this.wide?.dispose(); this.river?.dispose(); super.dispose(); }
}
export { COURT };
