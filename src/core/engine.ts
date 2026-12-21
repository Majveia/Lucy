import * as THREE from 'three';
import type { Ctx, Realm, RealmId, View } from './types';
import { createSharedUniforms } from './uniforms';
import { installChunks } from './gbuffer';
import { Pipeline } from './pipeline';
import { bakeSharedTextures } from './textures';
import { Quality } from './quality';
import { Emitter } from './events';
import { Input } from '../play/input';
import { Player } from '../play/player';
import { CameraRig } from '../play/camera';
import { Sparks } from '../play/sparks';
import { Gates } from '../play/gates';
import { defaultLook, type Look } from './post-types';
import { clamp, damp, smoother } from './math';
import { stubAudio, stubRider, stubStory, stubUI } from './stubs';

/* realms register themselves by living in src/realms/<id>/index.ts (default export: class extends Realm) */
const REALMS = import.meta.glob('../realms/*/index.ts') as Record<string, () => Promise<any>>;

export class Engine {
  ctx!: Ctx; canvas: HTMLCanvasElement; r!: THREE.WebGLRenderer; pipeline!: Pipeline; quality!: Quality; sparks!: Sparks; gates!: Gates;
  private realms = new Map<RealmId, Realm>(); private building = new Map<RealmId, Promise<Realm>>(); realmTime = 0; private frameLook: Look = defaultLook(); private hit = 0; private last = 0; private running = false; private busy = false; private cssW = 0; private cssH = 0; private transV = 0; private transGoal = 0; fps = 60; gpuInfo = '';
  onError: (e: any) => void = e => console.error(e);

  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; }

  async init(params: URLSearchParams) {
    const shot = params.has('shot'); const U = createSharedUniforms();
    const attrs: any = { canvas: this.canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', reversedDepthBuffer: !params.has('noreverse'), preserveDrawingBuffer: shot };
    const r = this.r = new THREE.WebGLRenderer(attrs); const reversed = (r.state as any).buffers.depth.getReversed();
    installChunks(U, reversed); r.autoClear = false; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.debug.checkShaderErrors = shot || params.has('debug') || (import.meta as any).env?.DEV;
    r.debug.onShaderError = (gl, prog, vs, fs) => { const why = (s: WebGLShader) => { if (gl.getShaderParameter(s, gl.COMPILE_STATUS)) return ''; const log = gl.getShaderInfoLog(s) ?? ''; const src = (gl.getShaderSource(s) ?? '').split('\n'); const lines = [...log.matchAll(/ERROR: \d+:(\d+)/g)].slice(0, 4).map(m => { const n = +m[1]; return src.slice(Math.max(0, n - 2), n + 1).map((l, i) => `${n - 1 + i}: ${l.slice(0, 400)}`).join('\n'); }); return log.slice(0, 1500) + '\n' + lines.join('\n--\n'); }; const msg = '[SHADER] ' + (gl.getProgramInfoLog(prog) ?? '').slice(0, 300) + '\nVS ' + why(vs) + '\nFS ' + why(fs); console.error(msg); (window as any).__shaderErrors = ((window as any).__shaderErrors ?? 0) + 1; };
    const gl = r.getContext() as any; this.gpuInfo = (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })();
    this.quality = new Quality(r, params); const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 30000);
    this.pipeline = new Pipeline(r, U, this.quality.pipe, reversed);
    try { if (matchMedia('(color-gamut: p3)').matches && 'drawingBufferColorSpace' in gl && !params.has('srgb')) { gl.drawingBufferColorSpace = 'display-p3'; this.pipeline.p3 = gl.drawingBufferColorSpace === 'display-p3'; } } catch { /* stays sRGB */ }
    const self = this;
    const ctx = this.ctx = {
      renderer: r, pipeline: this.pipeline, U, quality: this.quality, camera, events: new Emitter(), realm: null, time: 0, timeScale: 1, base: './', shot, params,
      travel: (id: RealmId, o: any) => self.travel(id, o), preload: async (id: RealmId) => { await self.build(id); }, hitStop: (ms: number) => { self.hit = Math.max(self.hit, ms / 1000); }, breathe: () => new Promise<void>(r => setTimeout(r, 0)),
    } as any as Ctx;
    ctx.input = new Input(this.canvas); ctx.audio = stubAudio(U); ctx.ui = stubUI(); ctx.story = stubStory(ctx); ctx.rider = stubRider(ctx); ctx.player = new Player(ctx); ctx.rig = new CameraRig(ctx);
    await bakeSharedTextures(r, U, ctx.base);
    this.sparks = new Sparks(ctx); this.gates = new Gates(ctx);
    this.resize(); addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.running = false; this.onError(new Error('The graphics context was lost. Reload to continue.')); });
    return ctx;
  }

  resize(force?: { w: number; h: number; dpr: number }) {
    const w = this.cssW = force?.w ?? innerWidth, h = this.cssH = force?.h ?? innerHeight; let dpr = force?.dpr ?? Math.min(devicePixelRatio || 1, 3); const mp = this.quality.maxPixels; const px = w * h * dpr * dpr; if (px > mp && !force) dpr *= Math.sqrt(mp / px);
    const ow = Math.max(2, Math.round(w * dpr)), oh = Math.max(2, Math.round(h * dpr)); if (this.canvas.width !== ow || this.canvas.height !== oh) { this.r.setPixelRatio(1); this.r.setSize(ow, oh, false); } this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.pipeline.setSize(ow, oh, this.quality.scale); const c = this.ctx.camera; c.aspect = ow / oh; c.updateProjectionMatrix(); this.ctx.rig.fovBase = c.aspect < 0.8 ? 74 : c.aspect < 1.2 ? 66 : 60;
  }

  // ------------------------------------------------------------------ realms
  has(id: RealmId) { return !!REALMS[`../realms/${id}/index.ts`]; }
  private build(id: RealmId): Promise<Realm> {
    const old = this.realms.get(id); if (old) return Promise.resolve(old); let p = this.building.get(id); if (p) return p;
    p = (async () => { const load = REALMS[`../realms/${id}/index.ts`]; if (!load) throw new Error(`realm "${id}" does not exist yet`); const mod = await load(); const realm: Realm = new mod.default(this.ctx); await realm.build(); this.realms.set(id, realm); this.building.delete(id); return realm; })();
    this.building.set(id, p); p.catch(() => this.building.delete(id)); return p;
  }
  async enter(id: RealmId) {
    const { ctx } = this; const realm = await this.build(id); const prev = ctx.realm;
    if (prev && prev !== realm) { prev.exit(); prev.scene.remove(ctx.rider.object); prev.fx.remove(ctx.rider.fx); this.sparks.detach(); this.gates.detach(); if (this.quality.level <= 1 && prev.id !== 'deep') { this.realms.delete(prev.id); if (prev.volume) this.pipeline.forgetVolume(prev.volume); prev.dispose(); } }
    ctx.realm = realm; this.realmTime = 0; const c = ctx.camera; c.near = realm.near; c.far = realm.far; c.updateProjectionMatrix();
    realm.scene.add(ctx.rider.object); realm.fx.add(ctx.rider.fx); this.sparks.attach(realm); this.gates.attach(realm);
    const s = realm.spawn; ctx.rig.yaw = s.yaw; ctx.rig.pitch = s.pitch; ctx.rig.axes(); ctx.player.teleport(s.position, s.yaw, s.speed, s.pitch); realm.enter(); ctx.rider.attach(realm); ctx.rider.teleport(); ctx.rig.snap(); ctx.audio.setRealm(id);
    ctx.camera.updateMatrixWorld(); realm.update(0, 0); await this.pipeline.warm({ scene: realm.scene, fx: realm.fx, camera: ctx.camera, volume: realm.volume, aerial: realm.aerial }); this.pipeline.resetHistory(); ctx.events.emit('realm', { id }); ctx.story.onRealmReady(realm);
  }
  /** through the light: whiteout in the gate's colour, swap behind it, bloom out */
  async travel(id: RealmId, o: { silent?: boolean; color?: THREE.ColorRepresentation } = {}) {
    if (this.busy) return; this.busy = true; const tr = this.pipeline.transition; tr.uTransCol.value.set((o.color ?? 0xffd9a0) as any); this.transGoal = 1; if (!o.silent) this.ctx.audio.play('gate'); const pre = this.build(id).catch(e => e);
    await this.until(() => this.transV > 0.995); const res = await pre; if (res instanceof Error) { this.transGoal = 0; this.busy = false; this.onError(res); return; }
    await this.enter(id); this.transGoal = 0; this.busy = false;
  }
  private waits: { f: () => boolean; r: () => void }[] = [];
  private until(f: () => boolean) { return new Promise<void>(r => this.waits.push({ f, r })); }

  // ------------------------------------------------------------------ frame
  tick(dt: number, render = true) {
    const { ctx } = this, U = ctx.U, realm = ctx.realm; if (this.hit > 0) { this.hit -= dt; } const ts = this.hit > 0 ? 0.04 : ctx.timeScale; const g = dt * ts;
    ctx.time += g; U.uTime.value += g; U.uDt.value = g; ctx.input.begin(dt); ctx.story.update(dt);
    const t = this.transGoal; this.transV += (t > this.transV ? 1 : -1) * Math.min(Math.abs(t - this.transV), dt / (t > this.transV ? 0.95 : 1.5)); const tv = this.pipeline.transition.uTrans.value; tv.x = t > 0.5 ? smoother(0, 1, this.transV) : this.transV * this.transV * (3 - 2 * this.transV); tv.y = t; for (let i = this.waits.length - 1; i >= 0; i--) if (this.waits[i].f()) { const w = this.waits.splice(i, 1)[0]; w.r(); }
    if (realm) {
      ctx.rig.look(dt); ctx.player.update(g); ctx.rig.update(dt); U.uAwaken.value = realm.awaken; this.realmTime += g; realm.update(g, this.realmTime); ctx.rider.update(g); this.sparks.update(g); this.gates.update(g);
    }
    ctx.audio.update(dt); ctx.ui.update(dt); U.uBeat.value.copy(ctx.audio.beat); U.uSpectrum.value.copy(ctx.audio.spectrum);
    if (render && realm) { this.pipeline.render({ scene: realm.scene, fx: realm.fx, camera: ctx.camera, volume: realm.volume, aerial: realm.aerial, look: this.look(realm), dt: Math.max(g, 1e-4), cut: ctx.rig.cut }); ctx.rig.cut = false; }
    ctx.input.end();
  }
  private look(realm: Realm): Look {
    const L = this.frameLook, S = realm.look, p = this.ctx.player, rig = this.ctx.rig; Object.assign(L, S); L.dof = { ...S.dof }; const s = clamp(p.surge * p.speed01 * 0.5);
    L.motionBlur = S.motionBlur * (1 + 0.6 * s); L.aberration = S.aberration + s * 0.5; L.bloom = S.bloom * (1 + 0.12 * p.flow); L.letterbox = Math.max(S.letterbox, rig.letterbox); if (rig.dof > 0.01) L.dof = { amount: rig.dof, focus: rig.focus, range: Math.max(rig.focus * 0.35, 0.4) }; return L;
  }
  start() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = (now: number) => { if (!this.running) return; requestAnimationFrame(loop); const raw = now - this.last; this.last = now; if (document.hidden) return; this.fps += (1000 / Math.max(raw, 1) - this.fps) * 0.05; this.r.info.reset(); try { this.tick(Math.min(raw / 1000, 1 / 15)); } catch (e) { this.running = false; this.onError(e); throw e; } if (this.quality.sample(raw)) this.resize(); }; requestAnimationFrame(loop); }
  stop() { this.running = false; }

  // ------------------------------------------------------------------ harness
  applyView(v: View) {
    const { ctx } = this, realm = ctx.realm!; if (v.awaken !== undefined) realm.awaken = v.awaken; if (v.player) { const p = v.player; ctx.rig.yaw = p.yaw ?? 0; ctx.rig.pitch = p.pitch ?? -0.06; ctx.rig.axes(); ctx.player.teleport(new THREE.Vector3(...p.pos), p.yaw ?? 0, p.speed ?? 0, p.pitch ?? 0); ctx.rider.teleport(); ctx.rig.snap(); }
    ctx.rider.setVisible(!v.bare); if (v.pos && v.target) { const P = new THREE.Vector3(...v.pos), T = new THREE.Vector3(...v.target); ctx.rig.override = s => { s.pos.copy(P); s.target.copy(T); s.fov = v.fov ?? 50; s.roll = v.roll ?? 0; s.dof = v.dof ?? 0; s.focus = v.focus ?? P.distanceTo(T); }; } else ctx.rig.override = null; ctx.rig.cut = true;
  }
}
void damp;
