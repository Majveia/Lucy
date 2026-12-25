import * as THREE from 'three';
import { Realm, type GroundHit, type View } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { EnvBaker, fxMaterial, skyDome } from '../../core/scene-kit';
import { clamp, rng, smooth } from '../../core/math';
import { NIGHT_GLSL, nightUniforms } from './sky';
import { Lake, MAX_DROPS, waterUniforms } from './water';
import { height, Land, makeLife, LAKE } from './land';
import { makeBall } from './ball';
import { Her } from './figure';
import { freshState, type NightState } from './state';

const D2R = Math.PI / 180, _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _d = new THREE.Vector3();
/** First Night. Hadar, 3.2 million years ago: a lake, a sky, and someone who looks up. */
export default class Night extends Realm {
  readonly id = 'night' as const;
  /** set by a cinematic: everything obeys it. null: the night lives by itself */
  film: NightState | null = null; /** how far the morning has come in free play */ dawn = 0; readonly her: Her; private free = freshState(); private sky = nightUniforms(); private wat = waterUniforms(); private lake!: Lake; private land!: Land; private dropU = { value: new THREE.Vector4(0, 1, 0, 0) }; private trail: THREE.Vector4[] = []; private lastDrop = new THREE.Vector3(); private meteor = { at: 24, k: 0 }; private r = rng(1974);
  constructor(ctx: any) { super(ctx); this.her = new Her(this.ctx, this.sky); }
  fresh(): NightState { return freshState(); }

  async build() {
    const { ctx } = this, U = ctx.U, lv = ctx.quality.level; const layers = lv >= 2 ? 6 : lv >= 1 ? 5 : 4;
    this.look = defaultLook({ exposure: 1, contrast: 1.04, saturation: 0.92, bloom: 0.09, halation: 0.12, vignette: 0.30, grain: 0.017, ao: 0.7, gi: 0, ssr: 0, motionBlur: 0.35 } as any); this.near = 0.012; this.physics = { ...this.physics, gravity: 15, cruise: 24, surge: 72, hover: 0.55, center: new THREE.Vector3(LAKE.x, 0, LAKE.z), radius: 900, ceiling: 260 }; this.spawn = { position: new THREE.Vector3(6.5, 0.9, 26), yaw: 0.16, pitch: 0.06, speed: 0 };
    const tex = await new THREE.TextureLoader().loadAsync(ctx.base + (lv >= 2 ? 'night/band.webp' : 'night/band-s.webp')).catch(e => { console.error('[night] band', e); return new THREE.Texture(); }); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = THREE.MirroredRepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; this.sky.tBand.value = tex; await ctx.breathe();
    const dome = skyDome(U, `#define N_LAYERS ${layers}\n#define NIGHT_DERIV\n` + NIGHT_GLSL + `vec3 sky(vec3 rd, vec2 uv){ return rd.y<-0.02?vec3(0.0):nSky(rd); }`, this.sky as any); this.scene.add(dome); this.lake = new Lake(ctx, this.sky, this.wat, layers, lv >= 3 ? 1 : lv >= 2 ? 0.75 : 0.45); await ctx.breathe();
    this.land = new Land(ctx, this.sky, this.wat, layers); await this.land.build(); this.scene.add(this.land.group); await this.her.load().catch(e => console.error('[night] figure', e)); this.scene.add(this.her.group); const life = makeLife(ctx, this.sky, this.dropU); this.fx.add(life.fireflies, life.drop, life.comet, this.door()); this.trailOf = life.trail; this.ball = makeBall(ctx, this.sky, this.ballU, this.strU, this.gainU, Math.min(5, layers)); this.scene.add(this.ball); this.lake.attach(this.scene, dome);
    // what a visitor's armour sees here: a dark lake, a dark sky, and one ring of light standing before him
    this.env = new EnvBaker(ctx.renderer, U, `vec3 env(vec3 d){ vec3 c=vec3(0.010,0.012,0.016)*(0.4+0.6*max(d.y,0.0)); vec3 e=vec3(d.x,abs(d.y),d.z); float a=acos(clamp(-e.z,-1.0,1.0)); c+=vec3(1.0,0.90,0.74)*(1.6*exp(-pow((a-0.42)/0.10,2.0))+0.10*exp(-max(a-0.42,0.0)*2.4))*step(0.30,a)*(d.y<0.0?0.4:1.0); return c; }`); this.scene.environment = this.env.bake(); this.key = new THREE.DirectionalLight(0xffe6c4, 0); this.key.position.set(0.25, 0.55, -1); this.scene.add(this.key, this.key.target);
    // mist: a hand's breadth over the far water, thinner than you think, and distance itself
    this.aerial = { glsl: NIGHT_GLSL + /* glsl */ `vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ float D=sky?9000.0:d; if(uFan.x>0.001) c+=nFan(rd,false)*mix(uFan.y,1.0,smoothstep(-0.012,0.002,rd.y))*mix(0.05,1.0,smoothstep(-0.035,0.06,D-length(uBeam.xyz-ro)))*(!sky&&D>18.0&&rd.y>-0.001?0.50:1.0); else if(uBeam.w>0.0005) c+=nAir(ro,rd,D,l_blue(gl_FragCoord.xy,uFrame).x); if(D<18.0) return c; float rich; vec3 h=normalize(vec3(rd.x,0.035,rd.z)+vec3(1e-5,0.0,0.0)); vec3 E=nGlow(h,0.5,rich); float ry=abs(rd.y)<1e-4?1e-4:rd.y; float H=1.25; float y0=max(ro.y,0.0), y1=max(ro.y+rd.y*D,0.0); float I=H*(exp(-y0/H)-exp(-y1/H))/ry; float far=abs(I); float e=min(D,700.0); vec2 p1=ro.xz+rd.xz*e*0.35, p2=ro.xz+rd.xz*e*0.8; float n=l_n2(p1*0.0046+uNight.x*0.0006,1.0).x*0.6+l_n2(p2*0.0031-uNight.x*0.0004,1.0).x*0.7; float dn=smoothstep(0.38,0.86,n)*uMist*smoothstep(18.0,110.0,D); float T=exp(-min(far,460.0)*0.0036*dn); if(sky) return mix(E*0.92,c,T); /* two veils: one over the far shore, one between the hills; each lies in its valley */ float hy=ro.y+rd.y*D; float v1=(1.0-exp(-max(D-240.0,0.0)/900.0))*exp(-max(hy-2.0,0.0)/26.0), v2=(1.0-exp(-max(D-1200.0,0.0)/1500.0))*exp(-max(hy-24.0,0.0)/110.0); c=mix(c,E*0.52*mix(1.0,0.30,uHoleB.w),clamp(0.62*v1+0.70*v2+0.10*(1.0-exp(-D/2600.0)),0.0,0.92)*(0.75+0.25*n)); return mix(E*0.92,c,T); }`, uniforms: { ...this.sky, uMist: this.mist } as any }; this.aerial.glsl = this.aerial.glsl.replace('vec3 aerial(', 'uniform float uMist; vec3 aerial(');
    this.gates = [{ to: 'deep', position: new THREE.Vector3(0, 0, -74), normal: new THREE.Vector3(0, 0, 1), radius: 11, style: 'bare', open: () => this.doorK > 0.5 }]; this.makeViews();
  }
  private key: THREE.DirectionalLight | null = null; private env: EnvBaker | null = null; private ballU = { value: new THREE.Vector4() }; private strU = { value: 0 }; private gainU = { value: 1 }; private ball: THREE.Mesh | null = null; private mist = { value: 1 }; /** the light on its way: a film gives a function of age, null = none */ trailOf: (at: ((age: number) => THREE.Vector3 | null) | null, gain?: number, size?: number) => void = () => {}; private doorK = 0;
  private door() { const g = new THREE.PlaneGeometry(34, 17); g.translate(0, 8.5, -74); const m = new THREE.Mesh(g, fxMaterial(this.ctx.U, { name: 'door', uniforms: this.sky as any, blend: 'add', vertex: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }', fragment: NIGHT_GLSL + 'varying vec3 vP; void main(){ if(uDoor.w<0.002) discard; float px=length(uCam-vP)*2.0*uCamNF.z/uRes.y; gl_FragColor=vec4(nDoor(vec2(vP.x-uDoor.x,vP.y),px),0.0); }' })); m.frustumCulled = false; m.name = 'door'; return m; }

  /** photographs of the film for the harness; asking for a view poses the night */
  private makeViews() {
    const v = (o: Partial<NightState>, view: View): View => { const pos = view.pos!; const V: any = { bare: true, t: 0, ...view }; Object.defineProperty(V, 'pos', { enumerable: true, get: () => { this.film = { ...freshState(), clock: 52, gate: 0, ...o }; return pos; } }); return V; };
    this.views = {
      shore: v({ head: 0.8, wander: { az: 15.5, alt: 37.5, i: 1 } }, { pos: [0, 0.62, 9.1], target: [0, 0.95, 0], fov: 70 }),
      figure: v({ head: 0.9, hand: 0 }, { pos: [0.35, 0.95, 3.0], target: [0.02, 0.72, 0], fov: 34 }),
      hand: v({ head: 1, hand: 0.95, wander: { az: 13, alt: 39, i: 1.2 } }, { pos: [0.10, 0.76, 0.80], target: [0.17, 1.22, -0.22], fov: 38, focus: 1.0, dof: 0.6 }),
      sky: v({ head: 1 }, { pos: [0, 0.6, 9], target: [0, 5.3, 0], fov: 62 }),
      reflection: v({ head: 1, drops: [[0.06, -0.66, 50.3, 1], [0.06, -0.66, 51.2, 0.6]], glass: 0.62, wander: { az: -4, alt: 73, i: 3 } }, { pos: [0.06, 0.95, -0.42], target: [0.06, 0, -0.66], fov: 48 }),
      reeds: v({ head: 0.6 }, { pos: [-2.6, 0.55, 9.3], target: [-3.6, 0.75, 5.2], fov: 42, focus: 3, dof: 0.3 }),
      epilogue: v({ head: 1, hand: 0.6, dawn: 0.5, gate: 0, wander: { az: 6, alt: 30, i: 4 } }, { pos: [0, 0.92, 8.4], target: [0, 1.75, 0], fov: 60 }),
      dawn: v({ head: 0.8, dawn: 0.8, gate: 0 }, { pos: [0, 1.7, 11.2], target: [0, 2.7, 0], fov: 60 }), above: v({}, { pos: [40, 95, 60], target: [0, 0, -120], fov: 60 }), mud: v({}, { pos: [2.6, 0.85, 5.2], target: [1.6, 0, 2.2], fov: 44 }), acacia: v({}, { pos: [-20, 1.2, -20], target: [-61, 4.5, -63], fov: 30 }),
      play: { player: { pos: [6.5, 0.9, 26], yaw: 0.16, pitch: 0.06 } },
    };
  }
  enter() { if (!this.film) this.dawn = this.awaken > 0.5 ? 0.62 : this.dawn; }
  ground(p: THREE.Vector3): GroundHit { const h = height(p.x, p.z); if (h <= 0.002) return { y: 0, n: new THREE.Vector3(0, 1, 0), kind: 'water' }; const e = 0.4; return { y: h, n: new THREE.Vector3(height(p.x - e, p.z) - height(p.x + e, p.z), 2 * e, height(p.x, p.z - e) - height(p.x, p.z + e)).normalize(), kind: 'sand' }; }
  collide(p: THREE.Vector3, r: number, push: THREE.Vector3) { // nobody runs into her
    const near = (x: number, z: number, R: number, top: number) => { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), m = R + r; if (d >= m || p.y > top) return false; const k = (m - d) / Math.max(d, 1e-3); push.set(dx * k, 0, dz * k); return true; }; if (near(0, 0, 0.55, 1.5)) return true; for (const t of this.land?.trunks ?? []) if (near(t.x, t.z, t.y, 6)) return true; return false;
  }

  /** the night when nobody directs it */
  private live(dt: number, t: number): NightState {
    const s = this.free, p = this.ctx.player; s.clock = 40 + t; const c = (t % 74) / 74; s.head = 0.35 + 0.65 * smooth(0.05, 0.16, c) * (1 - smooth(0.80, 0.95, c)); s.hand = smooth(0.30, 0.42, c) * (1 - smooth(0.60, 0.74, c)); s.dawn = this.dawn; const w = t * 0.011; s.wander.az = 28 * Math.sin(w * 1.7 + 0.6); s.wander.alt = 36 + 12 * Math.sin(w * 2.3 + 0.2); s.wander.i = 1.1;
    if (dt > 0) { if (this.meteor.at < t) { this.meteor.k = t; this.meteor.at = t + 18 + 40 * this.r(); } const m = (t - this.meteor.k) / 0.75; s.meteor = this.meteor.k > 0 && m < 1.6 ? m : -1;
      // the rider touches the water: every crossing is a new ring, the wake is their sum
      const d = p.pos.distanceTo(this.lastDrop), low = p.pos.y < 1.6 && height(p.pos.x, p.pos.z) < 0; const gap = 0.5 + p.speed * 0.045; if (low && d > gap && !p.frozen) { this.lastDrop.copy(p.pos); this.trail.push(new THREE.Vector4(p.pos.x, p.pos.z, s.clock - 0.12, 0.55 + clamp(p.speed / 50) * 0.7)); if (this.trail.length > MAX_DROPS) this.trail.shift(); } }
    s.gate = 1; s.drops = this.trail.filter(q => s.clock - q.z < 20).map(q => [q.x, q.y, q.z, q.w]); return s;
  }
  update(dt: number, t: number) {
    if (!this.lake) return; const s = this.film ?? this.live(dt, t), S = this.sky, W = this.wat; S.uNight.value.set(s.clock, s.adapt, s.ignite, s.dawn); const dir = (az: number, alt: number, v: THREE.Vector4) => { const a = az * D2R, e = alt * D2R; v.x = Math.sin(a) * Math.cos(e); v.y = Math.sin(e); v.z = -Math.cos(a) * Math.cos(e); }; dir(s.wander.az, s.wander.alt, S.uWan.value); S.uWan.value.w = s.wander.i;
    const m = s.meteor; if (m > 0 && m < 1.6) { const h = clamp(m), q = clamp(m - 0.35); const P = (k: number, v: THREE.Vector4) => dir(-33 + 17 * k, 47 - 21 * k, v); P(q, S.uMetA.value); P(h, S.uMetB.value); S.uMetA.value.w = (1 - smooth(0.9, 1.6, m)) * smooth(0, 0.12, m); } else S.uMetA.value.w = 0;
    W.uGlass.value = s.glass; const n = Math.min(MAX_DROPS, s.drops.length); W.uDropN.value = n; for (let i = 0; i < n; i++) { const d = s.drops[s.drops.length - n + i]; W.uDrops.value[i].set(d[0], d[1], d[2], d[3]); } this.dropU.value.set(s.fallAt.x, Math.max(0, s.fall), s.fallAt.z, s.fall >= 0 ? 1 : 0); S.uArch.value.set(s.arch.tilt * D2R, s.arch.r, s.arch.l0, s.arch.k); const H = s.hole; S.uHole.value.set(Math.sin(H.az * D2R) * Math.cos(H.alt * D2R), Math.sin(H.alt * D2R), -Math.cos(H.az * D2R) * Math.cos(H.alt * D2R), Math.max(H.r, 0.2) * D2R); S.uHoleB.value.set(1.35, H.ring, H.fire, H.on); S.uHoleC.value.set(s.bead.a, s.bead.i, H.mist, s.points); S.uTurn.value.set(s.turn.a, s.turn.trail, s.turn.m, s.band); S.uGem.value.set(s.gem.p.x, s.gem.p.y, s.gem.p.z, s.gem.i); W.uBreeze.value = s.breeze; S.uFill.value = s.fill; W.uStreak.value = s.streak; W.uHalo.value.set(s.halo.x, s.halo.z, s.halo.r, s.halo.i); { const L = s.lamp, a = L.az * D2R, e = L.alt * D2R; S.uLamp.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e), L.r); S.uLampI.value = L.i; S.uLampC.value = s.core; } if (this.key) { this.key.intensity = s.hole.on * (0.35 * s.hole.ring + 0.9 * s.hole.fire) * s.visitor; this.scene.environmentIntensity = 0.12 + s.hole.on * (0.25 * s.hole.ring + 0.6 * s.hole.fire) * s.visitor; } this.mist.value = s.mist; this.doorK = s.gate; S.uDoor.value.w = s.gate; this.her.pose(s); this.ballU.value.set(s.bead3.p.x, s.bead3.p.y, s.bead3.p.z, s.bead3.r); this.strU.value = s.bead3.s; this.gainU.value = s.ballGain; S.uHerS.value = s.ballHer; S.uGlint.value = s.glint; S.uBeam.value.set(s.beam.p.x, s.beam.p.y, s.beam.p.z, s.beam.i); S.uFan.value.set(s.fan.i, s.fan.front, s.fan.lake, s.fan.spread); if (s.beam.i > 0 && this.her.ready) { this.her.capsules(S.uCapA.value, S.uCapB.value); if (s.fan.i > 0) this.rays(clamp(s.cover)); } if (this.ball) this.ball.visible = s.bead3.r > 0; const cam = this.ctx.camera, h = this.ctx.pipeline.h; this.her.lod(cam, h, 0.4); this.lake.render(this.scene); this.her.lod(cam, h);
  }
  /** where the lens sees her fingertips round the light: from each of them a shadow runs outward */
  private rays(over: number) {
    const S = this.sky, L = S.uBeam.value, C = this.ctx.camera.position, f = _f.set(L.x - C.x, L.y - C.y, L.z - C.z).normalize(), r = _r.set(-f.z, 0, f.x).normalize(), u = _u.crossVectors(r, f); const see = (p: THREE.Vector4, i: number, R: number, dark: number, soft = 0) => { const d = _d.set(p.x - C.x, p.y - C.y, p.z - C.z), z = Math.max(d.dot(f), 0.05), x = d.dot(r) / z, y = d.dot(u) / z, q = Math.hypot(x, y); S.uRay.value[i].set(Math.atan2(y, x), Math.min(Math.atan2(R / z, q), 1.1), dark, soft); };
    [1, 2, 3, 4, 0].forEach((k, i) => see(S.uCapB.value[k], i, S.uCapA.value[k].w * 1.05, 0.72 + 0.21 * over, 0.5 * (1 - over))); see(S.uCapA.value[5], 5, 0.021, 0.30 + 0.55 * over, 1 - 0.75 * over);
  }
  dispose() { this.env?.dispose(); this.lake?.dispose(); this.her.dispose(); super.dispose(); }
}
