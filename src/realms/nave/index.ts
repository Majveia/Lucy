import * as THREE from 'three';
import { Realm, type CineShot, type GroundHit } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker } from '../../core/scene-kit';
import { keyShot } from '../../play/camera';
import { clamp, lerp, smooth } from '../../core/math';
import { assembleSteps, type Module } from './gen/build';
import { AIS, AX, BAY, DAIS, HALOS, HEART, HW, LEDGE, NB, RAMPS, ROSE, RUN, STAR_A, VLT, WHEEL, XT, ZC, ZE, ZW, ZX0, ZX1, crossZ, daisY, pierZ, pupilOf, rampAt, reachedAt, runX, runZ, starFor, stepOf, turnOf } from './gen/plan';
import { NAVE_LIB, Probes, VOLUME, loadLight, naveUniforms, type Tex } from './light';
import { Stone } from './stone';
import { Floor } from './floor';
import { buildGlass, buildSky } from './glass';
import { DOOR, Life } from './life';
import { Caster } from './cast';
import { Company } from './company';
import { HERO, Hero } from './hero';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z); const ZM = (ZX0 + ZX1) / 2; const ss = (a: number, b: number, x: number) => smooth(a, b, x);

/** THE NAVE: stone that was stacked to hold the light, and that wants to dance. */
export default class Nave extends Realm {
  readonly id = 'nave' as const; private U = naveUniforms(); private stone!: Stone; private floor!: Floor; private life!: Life; private company!: Company; private hero!: Hero; private heroK = 0.63; private seen = -1; private cast!: Caster; private tex!: Tex; private glass!: THREE.Mesh; private sky!: THREE.Object3D; private env!: EnvBaker; private envK = -1; private sunL!: THREE.DirectionalLight; private hemi!: THREE.HemisphereLight; private probeL!: THREE.DirectionalLight; private probes = new Probes(); private pw = new Float32Array(5); private hit: GroundHit = { y: 0, n: new THREE.Vector3(0, 1, 0), kind: 'stone' }; private lastBeat = 0; private nBeat = 0; private lastBar = 0; private spin = new THREE.Vector4(); private frame = -1; private dance: [number, number, number] = starFor(0, WHEEL.z); private fired = 0; private mirCam = new THREE.PerspectiveCamera(); private m4 = new THREE.Matrix4(); private own: { dispose(): void }[] = [];
  beats_ = 0; dropAt = 0.4;
  beats: { id: string; position: THREE.Vector3; radius: number }[] = [];

  async build() {
    const { ctx } = this, U = ctx.U; this.near = 0.12; this.far = 900;
    this.look = defaultLook({ exposure: 1.0, contrast: 1.04, saturation: 1.1, bloom: 0.13, bloomScatter: 0.76, halation: 0.32, ao: 1, aoRadius: 1.4, gi: 0.35, ssr: 0, vignette: 0.26, grain: 0.022, aberration: 0.3, sharpen: 0.4, motionBlur: 0.5 });
    this.physics = { gravity: 15, cruise: 24, surge: 62, hover: 0.65, center: V(0, 0, (ZW + ZE) / 2), radius: 140, ceiling: 54 }; this.spawn = { position: V(0, 0.7, 2), yaw: 0, pitch: 0.02, speed: 10 }; U.uWind.value.set(0, 0, 0.7, 0.25);
    this.stone = new Stone(ctx, this.U); const it = assembleSteps([0, 1, 2]); let mods: Module[] = [], atlasH = 0, key = 0; for (;;) { const r = it.next(); if (r.done) { mods = r.value.mods; atlasH = r.value.atlasH; key = r.value.key; break; } await ctx.breathe(); }
    for (const m of mods) { this.stone.add(m); await ctx.breathe(); }
    this.tex = await loadLight(ctx, { w: 2048, h: atlasH, key }); const n = this.U; n.tGlass.value = this.tex.glass.texture; n.tRose.value = this.tex.rose; n.tLm.value = this.tex.lm.texture; n.tLd.value = this.tex.ld.texture; n.uLmK.value = this.tex.k; n.uLmSize.value.set(2048, atlasH); this.own.push(this.tex.glass, this.tex.lm, this.tex.ld, (this.tex as any).roseRT);
    await this.probes.load(ctx, this.tex.ok); this.floor = new Floor(ctx, n); const fm = mods.find(m => m.name === 'floor')!, fc = fm.charts.list[0]; this.floor.lm.value.set(fm.inst[0].lx + fc.x, fm.inst[0].ly + fc.y); this.glass = buildGlass(ctx, n); this.sky = buildSky(ctx, n); this.scene.add(this.stone.group, this.stone.mirrorGroup, this.floor.mesh, this.glass, this.sky); this.floor.mirror.hide = [this.stone.group, this.floor.mesh]; await ctx.breathe();
    this.life = new Life(ctx, n, mods); await this.life.build(this.scene, this.fx, this.floor.mirror); this.company = new Company(ctx, n); await this.company.build(this.scene, this.fx); this.hero = new Hero(ctx, n); await this.hero.build(this.scene, this.fx, this.company.homes); this.heroK = reachedAt(...HERO.face); { const pw = [1, 0, 0, 1, 1], q = V(0, 0, 0), c = V(1, 1, 1); this.company.settle((x, y, z, e) => { if (this.probes.at(q.set(x, y, z), pw, c)) { const E = this.probes.E, D = this.probes.D; e[0] = E.x; e[1] = E.y; e[2] = E.z; e[3] = D.x; e[4] = D.y; e[5] = D.z; } }); if (this.probes.at(q.set(HERO.at[0], 1.3, HERO.at[2]), pw, c)) { const E = this.probes.E, D = this.probes.D; this.hero.uni.uHE.value.set(E.x, E.y, E.z, 0); this.hero.uni.uHD.value.copy(D); } } this.cast = new Caster(ctx, n, this.company, this.stone.wreck, this.hero); await ctx.breathe();
    // light for everything that is not of stone
    this.sunL = new THREE.DirectionalLight(0xffc070, 1); this.hemi = new THREE.HemisphereLight(0x2c3870, 0xff8a3a, 0.4); this.probeL = new THREE.DirectionalLight(0xffffff, 0); for (const l of [this.sunL, this.probeL]) { this.scene.add(l, l.target); } this.scene.add(this.hemi);
    this.env = new EnvBaker(ctx.renderer, U, NAVE_LIB + 'vec3 env(vec3 d){ vec3 p=vec3(0.0,3.0,-60.0); vec3 c=n_refl(p,d,0.12); float k=clamp(1.0-uKb.w,0.0,1.0); c+=mix(vec3(0.010,0.012,0.022),vec3(0.05,0.028,0.012),smoothstep(0.35,-0.05,abs(d.y)))*(0.35+0.65*k); float b=smoothstep(0.10,0.0,abs(d.y+0.03))*smoothstep(0.1,0.5,abs(d.x)); c+=vec3(1.0,0.45,0.13)*b*0.55*uKa.x; return c; }', n as any);
    if (ctx.story?.awakened?.has('nave')) this.awaken = 1; this.apply(0, 0); this.bakeEnv();
    const S = (a: number[][], count: number, color?: number) => ({ points: a.map(p => V(p[0], p[1], p[2])), count, color });
    this.paths = [S([[-6.6, 2.3, -49.5], [-6.3, 3.6, -53], [-6.2, 6.2, -59], [-8.5, 15, -70], [-10.6, 27.4, -84], [-10.8, 27.4, -106], [-10.6, 27.6, -124], [-5, 30, -138], [6, 28, -150], [10.6, 27.4, -158], [10.8, 27.4, -176], [6, 16, -186], [0, 6.5, -194]], 66, 0xffc46a), S([[-15, 1.5, -66], [-20.5, 1.8, -78], [-23.6, 4.8, -89], [-20.5, 1.8, -100], [-17, 1.4, -110], [-21, 2.3, -121]], 28, 0xff9a4a), S([[17.2, 1.4, -20], [20.5, 1.8, -32], [23.6, 4.4, -44], [20.5, 1.8, -56], [17, 1.3, -70], [21, 2.0, -86], [23.8, 5, -98], [19, 1.4, -112]], 44, 0x86a0ff)];
    this.gates = [{ to: 'deep', position: V(0, 4.4, 11.5), normal: V(0, 0, -1), radius: 3.6 }, { to: 'deep', position: V(DOOR[0], DOOR[1], DOOR[2]), normal: V(0, 0, 1), radius: DOOR[3], style: 'bare', open: () => this.awaken > 0.95 }];
    this.heart = { position: V(HEART[0], HEART[1], HEART[2] + 5), radius: 11 };
    this.beats = [{ id: 'nave_1', position: V(0, 3, -26), radius: 16 }, { id: 'nave_2', position: V(0, 3, -84), radius: 16 }, { id: 'nave_3', position: V(0, 3, ZM), radius: 16 }];
    const eye = 1.05, off = { pos: [-6, 0.7, 12] as [number, number, number], yaw: 0, pitch: 0, speed: 0 }; this.views = {
      spawn: { awaken: 0, player: { pos: [0, 0.7, -6], yaw: 0, pitch: 0.05, speed: 18 }, t: 1.2 },
      nave: { pos: [0, eye, -13], target: [0, 15.5, -120], fov: 58, t: 2, awaken: 0, bare: true, player: off }, rose: { pos: [0, 9, -150], target: [0, 33, -208], fov: 46, t: 2, awaken: 0, bare: true, player: off },
      shafts: { pos: [9.2, 2.0, -34], target: [-7, 19, -96], fov: 64, t: 2, awaken: 0, bare: true, player: off }, floor: { pos: [7.7, 0.34, -22.6], target: [9.9, 0.30, -30.5], fov: 44, t: 2, awaken: 0, bare: true, player: off, dof: 0.3, focus: 3.6 },
      vault: { pos: [0, 2, -49.4], target: [0, 60, -50.6], fov: 68, t: 2, awaken: 0, bare: true, player: off }, candle: { pos: [10.22, 0.33, -25.95], target: [9.90, 0.235, -27.35], fov: 32, t: 2, awaken: 0, bare: true, player: off, dof: 0.7, focus: 1.3 },
      awakened: { pos: [0, 28.5, -64], target: [0, 7.0, -119], fov: 60, t: 32.7, awaken: 1, bare: true, player: off }, dance: { pos: [0.9, 1.75, -90.8], target: [-0.3, 9.6, -153], fov: 46, t: 38.18, awaken: 1, bare: true, player: off },
      edge: { pos: [6.72, 1.34, -85.3], target: [6.72 + 10 * Math.sin(0.2793), 1.34 + 10 * Math.tan(0.0698), -85.3 - 10 * Math.cos(0.2793)], fov: 48, t: 20.3, awaken: this.heroK, bare: true, player: off },
      opened: { pos: [0, 1.6, -98], target: [0, 56, -128], fov: 74, t: 5.24, awaken: 1, bare: true, player: off },
      aisle: { pos: [15.5, 1.6, -16], target: [22.5, 5.2, -46], fov: 60, t: 2, awaken: 0, bare: true, player: off }, crossing: { pos: [-9, 3, -124], target: [9, 26, -152], fov: 62, t: 2, awaken: 0, bare: true, player: off }, gallery: { pos: [-10.6, 28, -66], target: [-5, 25, -120], fov: 58, t: 2, awaken: 0, bare: true, player: off }, cloth: { pos: [-0.5, 14.5, -27], target: [9.4, 19.6, -33.4], fov: 48, t: 2, awaken: 0, bare: true, player: off }, pier: { pos: [7.6, 1.9, -32], target: [12.5, 2.6, -39], fov: 46, t: 2, awaken: 0, bare: true, player: off }, altar: { pos: [0, 2.6, -180], target: [0, 9.5, -207], fov: 54, t: 2, awaken: 0, bare: true, player: off }, play: { player: { pos: [1, 0.7, -40], yaw: 0.05, pitch: 0.04, speed: 30 }, t: 1 },
    };
    this.volume = { glsl: NAVE_LIB + (ctx.quality.level >= 4 ? VOLUME : VOLUME.replace('AIR_N 34', 'AIR_N 28')), uniforms: this.U as any, temporal: 0.92 };
  }
  private bakeEnv() { const k = this.awaken > 0.5 ? 1 : 0; if (k === this.envK) return; this.envK = k; const lo = this.U.uLow.value; this.scene.environment = this.env.bake(0.02); this.U.uLow.value = lo; }
  enter() { this.frame = -1; this.seen = -1; }

  /** the awakening as a pure function of k: everything the shaders need to know */
  private apply(dt: number, t: number) {
    const k = this.awaken, u = this.U, b = this.ctx.U.uBeat.value; const D = this.dropAt;
    // one clock: the score when it plays, a quiet 118 bpm of our own when it does not
    const live = this.ctx.audio?.unlocked; const own = t * (118 / 60); const ph = live ? b.w : own % 1, bar = live ? b.z : (own / 4) % 1; if (ph < this.lastBeat - 0.5) this.nBeat++; this.lastBeat = ph; void bar; const kick = Math.max(live ? b.x : 0, Math.exp(-ph * 5.5) * (live ? 0.6 : 1)); const beats = live ? this.nBeat + ph : own; this.beats_ = beats;
    const dim = 1 - ss(0.05, 0.28, k), club = ss(D + 0.02, D + 0.3, k); const breath = 0.13 * ss(D, 0.8, k);
    const flick = 1 + 0.02 * Math.sin(t * 0.31); void breath; /* no candle burns in a hall that has been asleep for centuries: only those the rider passes catch fire for a moment */ u.uKa.value.set(dim * flick, k < 0.01 ? -400 : lerp(-215, 30, ss(0.05, 0.3, k)), -400, 0); u.uFig.value.set(ss(D - 0.01, D + 0.05, k), ss(D + 0.05, D + 0.17, k));
    u.uKb.value.set(0, ss(D - 0.004, D + 0.012, k) * lerp(1.5, 1, ss(D, D + 0.2, k)), ss(D + 0.10, D + 0.44, k), club); u.uClock.value.set(ph, (beats / 4) % 1, kick, beats);
    // the star: at vespers it stands to the right behind the rose. In the club it is far and high, and the picture of the window wanders over the floor:
    // it rests on every beat and goes on just before the following one. (cx, cz) is where the pupil of the rose lies
    const on = u.uKb.value.y, near = ss(0.28, D - 0.02, k), step = stepOf(beats), hand = (step * Math.PI) / 64, [dx, dz_] = pupilOf(beats);
    // the run of the edge: the picture slides out from under the window, grows down the nave to the door, and swings back to where they dance
    const run = (k - RUN.k0) / (RUN.k1 - RUN.k0), back = ss(RUN.k1, 1, k), cx = lerp(runX(clamp(run)), dx, back), cz = lerp(runZ(clamp(run)), dz_, back); this.dance = starFor(dx, dz_); u.uRun.value = k < RUN.k0 ? 0 : 1 - back; { const W = starFor(runX(Math.max(0, run)), runZ(Math.max(0, run))); u.uWave.value.set(W[0], W[1], W[2], k < RUN.k0 ? 0 : k < 0.9995 ? 1 : 2); }
    const st = u.uStar.value; if (near < 0.5) st.set(STAR_A[0], STAR_A[1], STAR_A[2], 0); else { const S = starFor(cx, cz); st.set(S[0], S[1], S[2], 0); }
    // the iris: a pinhole before the strike, thrown wide open by it. Every eighth bar the window breathes in and bursts again
    const bt = ((beats % 32) + 32) % 32; const open = lerp(0.20, 1.18, ss(D - 0.004, D + 0.014, k)) + (0.05 * Math.exp(-ph * 4) + 0.34 * Math.exp(-bt * 1.2) - 0.62 * ss(27.5, 31.7, bt)) * club; if (near >= 0.5) st.w = open; u.uPool.value.set(cx, hand * 2 + 3.64, cz, 13 * on * Math.min(1, open));
    const vesper = 50 * dim * flick, night = 44 * on * (1 + 0.45 * (1 - back)); u.uKey.value.set(vesper + night, 0.80 * vesper + 0.90 * night, 0.52 * vesper + 0.78 * night, near < 0.5 ? 0 : 1); const beat = 0.60 + 0.95 * Math.exp(-ph * 3.6);
    u.uGlow.value.set(0.75, 0.85, 1.25).multiplyScalar(0.52 * Math.max(dim, 0.04) + 0.48 * club); u.uRoseGlow.value.set(1.25, 1.0, 0.82).multiplyScalar(2.7 * Math.max(dim, 0.05) + 2.3 * on * (0.25 + 0.75 * beat) + on * (1 - back) * (1.2 + 5 * Math.exp(-Math.max(0, k - D) * 16)));
    { /* one wheel. While the hall holds its breath its rings run against each other like the discs of a lock; with the strike they fall into place, and from then on window, picture and people turn as one */ const q = ss(0.08, 0.30, k) * (1 - ss(D - 0.12, D + 0.004, k)), A = -turnOf(beats) * ss(D, D + 0.25, k); u.uRoseRot.value.set(A + 2.6 * q, A - 1.3 * q, A + 0.9 * q, A - 0.6 * q); }
    this.look.exposure = 1; this.look.streak = 0.02 * club; this.look.bloom = lerp(0.13, 0.14, club); this.physics.ceiling = u.uKb.value.z > 0.8 ? 60 : 54;
    // the same star on whoever rides here: does the line to it pass through the rose?
    const p = this.ctx.player?.pos ?? this.spawn.position, S = u.uStar.value; if (this.sunL) { const dz = p.z - ROSE.z, d = ROSE.z - S.z, f = d / (d + Math.max(dz, 0)), qx = S.x + (p.x - S.x) * f, qy = S.y + (p.y + 1 - S.y) * f - ROSE.y; const seen = dz > 0 && Math.abs(p.x) < 11.6 ? smooth(1.04, 0.86, Math.hypot(qx, qy) / ROSE.r) : 0; const run = lerp(1, 0.60 + 0.95 * Math.exp(-(((ph - dz * 0.0012) % 1) + 1) % 1 * 3.6), club); this.sunL.position.set(S.x - p.x, S.y - p.y, S.z - p.z).normalize().multiplyScalar(50); this.sunL.color.setRGB(1, lerp(0.58, 0.66, club), lerp(0.24, 0.42, club)); this.sunL.intensity = seen * f * run * (6.5 * dim + 8.5 * on) + 0.12 * dim; this.hemi.intensity = 0.24 * dim + 0.06; this.fromProbes(p, run); }
    if (this.scene.environment) this.scene.environmentIntensity = 0.35 + 0.65 * Math.max(dim, club);
  }
  /** what the baked light does to someone who passes through it */
  private fromProbes(p: THREE.Vector3, run: number) {
    const u = this.U, a = u.uKa.value, b = u.uKb.value, w = this.pw, x = clamp((p.z - ZE) / 224); w[0] = a.x + 0.16 * b.w; w[1] = 0; w[2] = 0; w[3] = a.x + 0.12 * b.y * run; w[4] = a.x + b.y * run * (0.045 + 0.62 * Math.exp((ROSE.z - p.z) * 0.017)); void x;
    if (!this.probes.at(p, w, u.uColC.value)) return; const E = this.probes.E, D = this.probes.D, k = Math.min(0.9, D.length()), m = Math.max(E.x, E.y, E.z, 1e-4); this.probeL.color.setRGB(E.x / m, E.y / m, E.z / m); this.probeL.intensity = m * k * 1.7; if (k > 0.02) this.probeL.position.copy(D).multiplyScalar(50 / D.length()); this.hemi.color.copy(this.probeL.color); this.hemi.groundColor.copy(this.probeL.color); this.hemi.intensity = m * (1 - k) + 0.04;
  }
  update(dt: number, t: number) {
    const { ctx } = this; this.apply(dt, t); this.bakeEnv(); const pl = ctx.player, cam = ctx.camera; const g = this.ground(pl.pos); this.floor.trace(pl.pos, pl.pos.y - (g?.y ?? 0) - this.physics.hover + 0.2, pl.speed, ctx.U.uTime.value); this.life.update(dt, t, this.awaken, this.beats_); this.company.update(this.awaken, this.beats_, this.seen < 0, dt, this.dance); this.hero.update(this.awaken, this.heroK); this.seen = 1;
    // while the harness only simulates, nothing needs to be drawn into the mirror
    const f = ctx.renderer.info.render.frame; if (ctx.shot && dt > 0 && f === this.frame) return; cam.updateMatrixWorld(); const k = ctx.quality.level >= 3 ? 1 : ctx.quality.level >= 1 ? 0.7 : 0.45; this.stone.cull(cam, cam.position, 0, k); this.company.cull(cam, k); this.hero.cull(cam.position); this.cast.render(this.U.uKey.value.w > 0.5 && this.U.uKb.value.y > 0.01);
    if (this.awaken > 0.28 && cam.position.y > 0.01 && this.floorSeen(cam)) { /* ash mirrors nothing */ this.stone.cull(this.reflected(cam), cam.position, 1, k); this.stone.mirrorGroup.visible = true; this.U.uLow.value = 1; this.life.mirror(true); this.company.mirror(true); this.hero.mirror(true, cam.position); try { this.floor.mirror.render([this.scene, this.life.fxMirror]); } finally { this.stone.mirrorGroup.visible = false; this.U.uLow.value = 0; this.life.mirror(false); this.company.mirror(false); this.hero.mirror(false, cam.position); } }
    this.frame = ctx.renderer.info.render.frame;
  }
  /** a frustum for the world below the floor: the real camera sees it unmirrored, so mirror the boxes and keep the camera */
  private reflected(c: THREE.PerspectiveCamera) { return c; }
  private floorSeen(c: THREE.PerspectiveCamera) { const e = c.matrixWorld.elements; const fy = -e[9]; const half = THREE.MathUtils.degToRad(c.fov * 0.5) * 1.25 + 0.1; return Math.asin(clamp(fy, -1, 1)) - half < 0; }
  onAwaken(k: number) {
    const { ctx } = this; const at = (i: number, x: number, f: () => void) => { if (k >= x && !(this.fired & (1 << i))) { this.fired |= 1 << i; f(); } }; if (k < 0.02) this.fired = 0; const D = this.dropAt, c = V(HEART[0], HEART[1], HEART[2]);
    at(0, 0.03, () => { ctx.audio.play('bell', { pos: c, gain: 0.9 }); }); at(1, D - 0.12, () => ctx.audio.play('riser', { gain: 0.7 })); at(2, D, () => { ctx.hitStop(70); ctx.audio.play('impact', { gain: 1 }); ctx.audio.play('subdrop', { gain: 0.9 }); ctx.rig.kick(0.8); this.floor.ring(V(0, 0, ZM), 1, ctx.U.uTime.value); }); at(3, D + 0.12, () => ctx.audio.play('choirSwell', { gain: 0.8 }));
    // while the camera is still elsewhere the music carries the rider back into the nave: the whole wheel in front of him, the window at its end
    at(4, 0.92, () => { if (ctx.shot && !ctx.story) return; ctx.rig.yaw = 0; ctx.rig.pitch = 0.04; ctx.rig.axes(); ctx.player.teleport(V(0, 0.7, -66), 0, 12, 0.04); ctx.rider?.teleport?.(); });
  }

  // ------------------------------------------------------------------ the ride
  ground(p: THREE.Vector3): GroundHit {
    const h = this.hit, ax = Math.abs(p.x); h.kind = 'stone'; h.n.set(0, 1, 0); h.y = 0; const inArm = p.z < ZX0 - 1.2 && p.z > ZX1 + 1.2;
    if (p.y > 24.6 && ax > LEDGE.x0 - 0.3 && ax < LEDGE.x1 && !inArm) { h.y = LEDGE.y; return h; }
    if (ax > AIS.pipeX && !inArm) { const R = AIS.pipeR, d = Math.min(ax - AIS.pipeX, R * 0.985), y = R - Math.sqrt(R * R - d * d); h.y = y; const s = Math.sign(p.x); h.n.set(-s * d, R - y, 0).normalize(); if (h.n.y < 0.2) h.n.set(-s * 0.98, 0.2, 0).normalize(); return h; }
    if (ax < 12) { const y = rampAt(p.x, p.z, h.n); if (y > 0 && y < p.y + 1.1) { h.y = y; return h; } h.n.set(0, 1, 0); if (p.z < DAIS.z0) { h.y = daisY(p.z); h.n.set(0, 1, p.z > DAIS.z1 ? DAIS.y / (DAIS.z0 - DAIS.z1) : 0).normalize(); } }
    return h;
  }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3): boolean {
    let x = p.x, z = p.z; const y = p.y, y0 = y; let Y = y; const s = x < 0 ? -1 : 1; let ax = Math.abs(x); const solid = (cx: number, cz: number, R: number) => { const dx = ax - cx, dz = z - cz, d2 = dx * dx + dz * dz, m = R + r; if (d2 < m * m) { const d = Math.sqrt(d2) || 1e-3; ax = cx + (dx / d) * m; z = cz + (dz / d) * m; } };
    // the broken flanks and the back of the fallen vaults are walls for whoever comes from below
    if (y < 5) for (const q of RAMPS) { const dx = x - q.x, hw = q.w / 2 + r; if (Math.abs(dx) < hw && z < q.z && z > q.z - q.l - r) { const u = Math.min(1, (q.z - z) / q.l); if (q.h * u * u * (1.55 - 0.55 * u) > y + 1.0) { const out = hw - Math.abs(dx), back = z - (q.z - q.l - r); if (back < out) z = q.z - q.l - r; else { x = q.x + (dx < 0 ? -hw : hw); ax = Math.abs(x); } } } }
    const cross = z < ZX0 && z > ZX1, body = y < 40; if (body) { for (let i = 0; i < pierZ.length; i++) if (Math.abs(z - pierZ[i]) < 3.5) solid(HW, pierZ[i], y < 1.2 ? 1.95 : y < 5.4 && ax < HW ? 2.32 : 1.72); for (let i = 0; i < crossZ.length; i++) if (Math.abs(z - crossZ[i]) < 4.5) solid(HW, crossZ[i], y < 1.6 ? 2.5 : 2.25); }
    const arm = z < ZX0 - 1.2 && z > ZX1 + 1.2; const inner = ax < HW;
    if (!arm) { // arcade wall above the arches, gallery front, clerestory, outer walls
      const zi = (z > ZX0 ? (ZW - z) / BAY : (ZX1 - z) / BAY); const u = Math.abs(zi - Math.floor(zi) - 0.5) * BAY; const R = 8.4; const top = u < 3.9 ? 15.2 + Math.sqrt(Math.max(0, R * R - (u + R - 3.9) ** 2)) : 15.2; const wallFrom = z > ZC ? top : 0;
      if (y > wallFrom - r && y < 25.2 && ax > HW - 1.2 - r && ax < HW + 1.2 + r) { if (y < wallFrom + 0.6 && u < 3.7 && z > ZC) Y = Math.min(Y, wallFrom - r); else ax = inner ? HW - 1.2 - r : HW + 1.2 + r; } if (y >= 25.2 && inner && ax > HW - 1.3 - r) ax = HW - 1.3 - r;
      if (y > 24.9 - r && y < 25.8 && ax > LEDGE.x0 - r * 0.5 && ax < HW) { if (y < 25.35) Y = Math.min(Y, 24.9 - r); } if (ax > HW + 1.5) { ax = Math.min(ax, AX - r); if (y > AIS.crown - 2.4 - r) Y = Math.min(Y, AIS.crown - 2.4 - r); }
    } else { ax = Math.min(ax, XT - 0.2 - r); if (ax > HW) { const lim = HW - 1.4 - r, dz = z - ZM; if (Math.abs(dz) > lim) z = ZM + Math.sign(dz) * lim; } }
    void cross; z = clamp(z, ZE + 1.6 + r, ZW - 0.6 - r); if (z < -195) { const dx = ax, dz = z - HEART[2]; if (y < 4.2) { const d = Math.hypot(dx, dz); if (d < 1.7 + r) { const k = (1.7 + r) / (d || 1e-3); ax = dx * k; z = HEART[2] + dz * k; } } if (ax > 3.6 - r && y < 9.6 && z < -202.6 + r) z = -202.6 + r; }
    if (this.U.uKb.value.z < 0.8) { const c = VLT.spring + (56.5 - VLT.spring) * Math.sqrt(Math.max(0, 1 - (Math.min(ax, 11.4) / 11.6) ** 2)); if (y > c - r) Y = Math.min(Y, c - r); }
    push.set(ax * s - p.x, Y - y0, z - p.z); return push.lengthSq() > 1e-10;
  }

  introShot(): CineShot { return keyShot([{ at: 0, pos: [0, 0.5, -30], target: [0, 1.0, -44], fov: 40 }, { at: 3.4, pos: [0, 1.2, -20], target: [0, 9, -90], fov: 46 }, { at: 7.0, pos: [0, 4.2, -5], target: [0, 17, -120], fov: 58 }, { at: 9.4, pos: [0, 2.6, 6.5], target: [0, 6, -60], fov: 60 }], { blendOut: 1.6, letterbox: 1, ease: 'smooth' }); }
  awakenShot(): CineShot {
    return keyShot([{ at: 0, pos: [3.4, 3.2, -188], target: [0, 5.4, -200.5], fov: 40 }, { at: 1.6, pos: [0, 4.4, -181], target: [0, 9, -201], fov: 44 }, { at: 4.4, pos: [0, 7, -160], target: [0, 26, -207], fov: 52 }, { at: 6.0, pos: [0, 8.5, -152], target: [0, 33, -207], fov: 54 }, /* the strike. From here the camera flees down the nave before the edge, which comes after it along the floor */ { at: 7.0, pos: [0.3, 7.4, -136], target: [0, 25, -202], fov: 64 }, { at: 8.4, pos: [3.2, 3.9, -105], target: [0.6, 11.5, -168], fov: 62 }, /* and waits beside the one who raises her hand until it has run across her face */ { at: 9.6, pos: [6.62, 1.40, -85.5], target: [9.4, 2.05, -95.0], fov: 50 }, { at: 11.3, pos: [6.80, 1.32, -85.15], target: [9.4, 2.10, -94.8], fov: 46 }, { at: 13.6, pos: [2.2, 6.2, -75], target: [0.5, 5.5, -122], fov: 60 }, { at: 16.5, pos: [0, 4.0, -62], target: [0, 8.5, -140], fov: 60 }], { blendIn: 0.9, blendOut: 1.4, letterbox: 1 });
  }
  awakenDuration = 16;
  dispose() { this.floor?.dispose(); this.cast?.dispose(); this.life?.dispose(); this.company?.dispose(); this.hero?.dispose(); this.env?.dispose(); this.own.forEach(o => o.dispose()); super.dispose(); }
}
void NB; void HALOS;
