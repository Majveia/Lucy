import * as THREE from 'three';
import { Realm, type CineShot, type Ctx } from '../../core/types';
import { defaultLook } from '../../core/post-types';
import { damp } from '../../core/math';
import { Arch } from './arch';
import { AXIS, EYE_GLSL, SHAFT_GLSL } from './glsl';
import { Giants } from './giants';
import { Iris } from './iris';
import { Lives, makeMotes, makeStar } from './lights';
import { Panes } from './panes';
import { Rose, Shards } from './rose';
import { makeSky } from './sky';
import { Web, pathTexture, webTexture } from './web';
import { calm } from '../../ui/dom';
import { BAR, BEAT, CRUISE, LEAD, NAVE_END, PANES, T, ZN, Z_IRIS, breath, clamp, lerp, smooth, smoother, speedAt, squeeze, zAt } from './time';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const STAR = V(0, AXIS, zAt(T.end) - 2600);

/** INSIDE THE EYE. A cathedral made of time: one number, `time`, is the whole film */
export default class EyeRealm extends Realm {
  readonly id = 'eye' as const; time = 0; done = false;
  private E: Record<string, { value: any }> = { uAhead: { value: new THREE.Vector4() }, uPaneP: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uNave: { value: new THREE.Vector4() }, uT: { value: 0 }, uRing: { value: new THREE.Vector4() }, uInf: { value: new THREE.Vector4() }, uDome: { value: new THREE.Vector4() }, uLampA: { value: new THREE.Vector4() }, uRide: { value: new THREE.Vector4(0, 3, 1, 1) }, tWeb: { value: null }, tPath: { value: null } };
  private arch!: Arch; private web!: Web; private giants!: Giants; private rose!: Rose; private shards!: Shards; private soft = false; private panes!: Panes; private gate!: Iris; private iris!: Iris; private lives!: Lives; private motes!: THREE.Mesh; private star!: THREE.Mesh; private tmp = new THREE.Vector3(); private lat = new THREE.Vector2(); private last = -1; private jumped = true; private trick: any = null; private final: CineShot | null = null; private fov0 = 60; private ready = true; private waited = 0; private beatN = 0; private lines: THREE.Object3D | null = null;

  async build() {
    const { ctx } = this, U = ctx.U, q = ctx.quality.level, E = this.E; const tier = ctx.quality.tier === 'mobile' || q <= 1 ? 0 : q >= 4 ? 2 : 1;
    this.look = defaultLook({ exposure: 1, autoExposure: 0, contrast: 1.10, saturation: 1.06, bloom: 0.13, bloomScatter: 0.74, halation: 0.35, vignette: 0.24, grain: 0.018, aberration: 0.35, sharpen: 0.4, motionBlur: 0.45, ao: 1, aoRadius: 2.2, gi: 0.6, ssr: 0.8 });
    this.physics = { ...this.physics, gravity: 0, cruise: 30, surge: 38, radius: 1e9, ceiling: 1e9 }; this.spawn = { position: V(0, AXIS, zAt(0)), yaw: 0, pitch: 0, speed: 26 }; this.awakenDuration = T.end;
    E.tWeb.value = webTexture(); this.makePaths(); E.tPath.value = pathTexture(this.paths.slice(0, 5)); this.scene.add(makeSky(ctx, E)); await ctx.breathe();
    this.arch = new Arch(ctx, E, tier === 0 ? { rib: [40, 16], web: [28, 12], ahead: 10 } : tier === 1 ? { rib: [72, 40], web: [48, 26], ahead: 15 } : { rib: [96, 56], web: [64, 36], ahead: 16 }); this.scene.add(this.arch.group); this.web = new Web(ctx, E, tier > 0); this.fx.add(this.web.group); await ctx.breathe();
    this.panes = await Panes.make(ctx, E, tier > 0); this.scene.add(this.panes.solid); await ctx.breathe();
    this.gate = new Iris(ctx, E, V(0, AXIS + 3, ZN + 7), 62, tier ? 1 : 0.6); this.iris = new Iris(ctx, E, V(0, AXIS, Z_IRIS), 470, tier ? 1 : 0.6); for (const i of [this.gate, this.iris]) { this.scene.add(i.solid); this.fx.add(i.light); } await ctx.breathe();
    this.lives = new Lives(ctx, E, tier === 0 ? [14, 14, 14] : tier === 1 ? [24, 24, 22] : [28, 28, 26]); this.fx.add(this.lives.group); this.rose = await Rose.make(ctx, E, tier); this.scene.add(this.rose.solid); for (const i of [this.gate, this.iris]) i.cells(this.rose.rts.map(t => t.texture), this.rose.rts[0].width); this.shards = new Shards(ctx, E, tier ? 420 : 160); this.scene.add(this.shards.mesh); this.fx.add(this.rose.light); await ctx.breathe(); this.giants = await Giants.make(ctx, E, tier); this.scene.add(this.giants.group); await ctx.breathe();
    this.motes = makeMotes(ctx, E, tier === 0 ? 350 : 1100); this.fx.add(this.motes); this.star = makeStar(ctx, E, STAR); this.fx.add(this.star); this.lives.U.uStar.value.copy(STAR);
    this.aerial = { uniforms: E, glsl: /* glsl */ `${EYE_GLSL}${SHAFT_GLSL}
#define ENDZ ${(NAVE_END - 60).toFixed(1)}
      /* air: every bay fills it with its own colour, the light ahead scatters forward through all of them */
      uniform vec4 uDome; /* x light of the mist, y how thick, z shafts */ uniform vec4 uLampA;
      vec3 eMist(vec3 c, vec3 ro, vec3 rd, float d, bool sky){ float D=min(sky?1400.0:d,1400.0); float T=exp(-D*uDome.y); vec3 l=normalize(uLampA.xyz-ro); float th=acos(clamp(dot(rd,l),-1.0,1.0)); float an=atan(rd.y-l.y,rd.x-l.x)/L_TAU+0.5; float ray=textureLod(tNoise2,vec2(an*4.0,0.21+uT*0.012),0.0).x*0.6+textureLod(tNoise2,vec2(an*9.0,0.63-uT*0.015),0.0).x*0.4; ray=pow(clamp(ray*1.8-0.35,0.0,1.0),2.0); float x=clamp(uDome.x*0.4,0.0,1.0); vec3 m=mix(mix(vec3(0.95,0.36,0.10),vec3(1.0,0.66,0.34),exp(-th*2.2)),vec3(1.0,0.94,0.86),x)*uDome.x*mix(0.16+1.5*exp(-th*2.6)*(0.65+0.9*ray),1.0,x); return c*T+m*(1.0-T); }
      vec3 aerial(vec3 c, vec3 w, vec3 ro, vec3 rd, float d, bool sky){ if(uDome.y>0.0) return eMist(c,ro,rd,d,sky); if(uNave.x<=0.001) return c; float D=min(sky?1e5:d,1100.0); if(rd.z<-0.02) D=min(D,max((ENDZ-ro.z)/rd.z,0.0)); else if(ro.z<ENDZ) return c; if(D<=0.0) return c; float far=exp(-uAhead.w*D); vec3 L=vec3(0.0); float f=max(-rd.z,0.0); float th=length(rd.xy); float an=atan(rd.y,rd.x)/L_TAU+0.5; float ray=textureLod(tNoise2,vec2(an*3.0,0.13+uT*0.004),1.0).x*0.6+textureLod(tNoise2,vec2(an*7.0,0.57-uT*0.006),0.0).x*0.4; ray=pow(clamp(ray*1.7-0.25,0.0,1.0),2.0); float ph=0.10+0.75*pow(f,14.0)+1.7*exp(-th*th*260.0)+(0.35+3.2*ray)*exp(-th*11.0)*0.9; L+=uAhead.rgb*ph*0.024*(1.0-far)*uNave.x*0.8; float Dn=min(D,210.0), dt=Dn/10.0, T=1.0, a=exp(-uAhead.w*1.5*dt); for(int i=0;i<10;i++){ float t=(float(i)+0.5)*dt; vec3 p=ro+rd*t; float b=eBar(p.z); float hy=0.25+0.75*smoothstep(-6.0,46.0,p.y); vec3 s=(eCol(eLead(b))+eWoven(b)*eCol(vec4(0.30,0.24,0.22,0.24)))*0.0085*hy*smoothstep(0.0,110.0,t); L+=T*(1.0-a)*s*eLit(p.z); T*=a; } T=far; return c*mix(T,1.0,smoothstep(1200.0,2400.0,d)*0.8)+L+eShafts(ro,rd,D)*0.0024; }` };
    this.makeViews(); this.fov0 = ctx.rig.fovBase; ctx.events.on('realm', e => { if ((e as any)?.id === 'eye' && !this.ready) { this.ready = true; /* whoever steered while the screen was still black starts on the axis all the same */ this.place(0); } }); void U;
  }

  // ------------------------------------------------------------------ the fall
  enter() { /* the clock starts with the first picture, not with the first line of shader code */ this.ready = false; this.waited = 0; this.time = 0; this.last = -1; this.done = false; this.awaken = 0; this.lat.set(0, 0); this.jumped = true; this.final = null; this.fov0 = this.ctx.rig.fovBase; this.apply(0); }
  exit() { (this.ctx.rider as any).wake = 1; this.lines?.layers.set(0); this.lines = null; this.ctx.rig.fovBase = this.fov0; if (this.final && this.ctx.rig.shot === this.final) this.ctx.rig.stop(0.01); this.final = null; this.ctx.rider.setVisible(true); }

  /** rider and camera on the axis at this moment, everything at rest */
  private place(t: number) { const { ctx } = this, v = speedAt(t); this.soft = calm(); ctx.rig.fovBase = this.lens(t); this.lat.set(0, 0); this.jumped = true; this.physics.cruise = Math.max(v, 8); ctx.rig.yaw = 0; ctx.rig.pitch = 0.03; ctx.rig.axes(); ctx.player.teleport(V(0, AXIS, zAt(t)), 0, v, 0); ctx.rider.teleport(); ctx.rig.snap(); }
  /** put the whole film at second s: the harness scrubs with this */
  seek(s: number) {
    const { ctx } = this; this.ready = true; this.time = clamp(s, 0, T.end); this.last = this.time; this.done = this.time >= T.end; this.place(this.time); if (this.final) { ctx.rig.shot = null; this.final = null; } if (this.time > T.fall + 2) this.farewell(true); this.apply(0); return this.time;
  }

  update(dt: number) {
    const { ctx } = this, p = ctx.player, rig = ctx.rig; if (!this.ready) { this.waited += dt; if (this.waited > 45) this.ready = true; else dt = 0; } if (dt > 0) {
      // the clock: falling is certain, surging hurries it, the music holds it by the hand
      const free = this.time < T.build - 0.6 || (this.time > T.drop + 4 && this.time < T.notice - 2); let rate = 1 + (free ? 0.25 * p.surge : 0); const a = ctx.audio; if (a.unlocked && this.time > 2 && this.time < T.drop && p.surge < 0.1) { let e = a.beat.w - (((this.time - LEAD) / BEAT) % 1); e -= Math.round(e); if (Math.abs(e) > 0.012) rate += clamp(e * 0.35, -0.06, 0.06); }
      const t0 = this.time, t1 = (this.time = Math.min(T.end, t0 + dt * rate)); this.cues(t0, t1); this.carry(dt, t1, rate); if (t1 > T.fall && !this.final) this.farewell(false); if (t1 >= T.end) this.done = true; rig.fovBase = this.lens(t1);
      /* the last bars are felt in the body: one blow per beat, none while the eye is shut */ const n = Math.floor((t1 - LEAD) / BEAT); if (n !== this.beatN) { this.beatN = n; const k = clamp((t1 - T.build) / (T.drop - T.build)); if (k > 0.15 && t1 < T.drop - 1.7 && !this.soft) { rig.kick(0.10 + 0.42 * k * k); ctx.input.rumble(0.08 + 0.35 * k * k, 0.05 + 0.2 * k, 80); } }
    }
    this.apply(dt);
  }

  private cues(a: number, b: number) {
    const au = this.ctx.audio, at = (t: number) => this.last < t && b >= t; if (this.last < 0) au.cue('eye.enter'); if (at(T.build)) au.cue('eye.build', { seconds: T.drop - T.build }); if (at(T.drop)) { au.cue('eye.drop'); if (!this.soft) { this.ctx.hitStop(60); this.ctx.rig.kick(0.35); this.ctx.input.rumble(0.8, 0.6, 420); } } if (at(T.silence)) au.cue('eye.silence'); this.last = b; void a;
  }

  /** the lens: draws in with the walls, flies open in the void, holds its breath before the eye, and after the pupil sees everything at once */
  private lens(t: number) { return this.fov0 - 9 * smooth(T.build, T.open - 1.2, t) * (1 - smooth(T.open - 0.5, T.open + 1.8, t)) + 11 * smooth(T.open - 0.3, T.open + 2.4, t) * (1 - smooth(T.drop - 1.7, T.drop - 0.7, t)) - 13 * smooth(T.drop - 1.7, T.drop - 0.5, t) * (t < T.drop ? 1 : 0) + (t >= T.drop ? 26 * (1 - smooth(T.drop + 1.2, T.calm, t)) : 0); }

  /** the current takes the rider along the axis; the player owns the other two directions */
  private carry(dt: number, t: number, rate: number) {
    const { ctx } = this, p = ctx.player, rig = ctx.rig, inp = ctx.input; const v = speedAt(t) * rate, P = this.physics; P.cruise = Math.max(speedAt(t), 8); P.surge = P.cruise * 1.25; if (inp.idle > 20) inp.idle = 20;
    const open = smooth(T.drop, T.drop + 3, t) + smooth(T.nave, T.nave - 3, t), agile = lerp(1, 0.55, clamp(open)); const gx = rig.gaze.x, gy = rig.gaze.y; const wx = (inp.move.x * 14 + gx * 38) * agile, wy = (inp.rise * 16 + (gy - 0.03) * 40) * agile + (inp.device === 'mouse' ? 0 : inp.move.y * 9 * agile); const k = damp(dt, 0.26); this.lat.x += (wx - this.lat.x) * k; this.lat.y += (wy - this.lat.y) * k; if (p.trick && p.trick !== this.trick && p.trick.type === 'roll') this.lat.x += p.trick.dir * 22; this.trick = p.trick;
    // soft wall: an ellipse the rider slides around instead of stopping
    const sq = t < T.open + 0.4 ? squeeze(zAt(t)) : 1, last = smooth(T.notice, T.fall + 2, t), among = smooth(T.calm - 1, T.calm + 2, t) * (1 - smooth(T.notice - 5, T.notice - 1, t)), rx = lerp(13.6 * sq, 26, clamp(open)) * lerp(1, 0.12, last) * lerp(1, 0.34, among), ry = lerp(10.2 * sq, 20, clamp(open)) * lerp(1, 0.12, last) * lerp(1, 0.36, among), cy = AXIS + 1.2 * (1 - last); let x = p.prevPos.x + this.lat.x * dt, y = p.prevPos.y + this.lat.y * dt; const ex = x / rx, ey = (y - cy) / ry, e = Math.hypot(ex, ey); if (e > 0.72) { let nx = ex / rx, ny = ey / ry; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const out = this.lat.x * nx + this.lat.y * ny, s = smooth(0.72, 1.04, e); if (out > 0) { this.lat.x -= nx * out * s; this.lat.y -= ny * out * s; } const back = smooth(0.9, 1.25, e) * 26 * dt; x -= nx * back; y -= ny * back; }
    // home for those who let go, slowly
    if (Math.abs(inp.move.x) < 0.05 && inp.lookIdle > 2.5) { x += (0 - x) * damp(dt, 5); y += (AXIS - y) * damp(dt, 5); } const z = zAt(t) - this.ahead(t);
    const dx = x - p.pos.x, dy = y - p.pos.y, dz = z - p.pos.z; p.pos.set(x, y, z); p.vel.set(this.lat.x, this.lat.y, -v); p.body.x += dx; p.body.y += dy; p.body.z += dz; ctx.U.uPlayer.value.set(ctx.U.uPlayer.value.x + dx, ctx.U.uPlayer.value.y + dy, ctx.U.uPlayer.value.z + dz); ctx.U.uPlayerVel?.value.copy(p.vel); if (!this.final) { ctx.camera.position.x += dx; ctx.camera.position.y += dy; ctx.camera.position.z += dz; } ctx.camera.updateMatrixWorld();
    // the gaze may wander, but the way is forward
    const calm = smooth(0.15, 1.4, inp.lookIdle); rig.yaw += p.carve * lerp(1.5, 0.92, clamp(p.speed01 * 0.6)) * dt * smooth(0, 0.25, p.speed01 + p.thrust); /* steering leans into the curve, it does not turn us away from the end */ const lean = -0.20 * p.carve; rig.yaw += (lean - rig.yaw) * damp(dt, lerp(6, 0.8, Math.max(calm, Math.min(1, Math.abs(p.carve) * 1.4)))); rig.pitch += (0.03 - rig.pitch) * damp(dt, lerp(8, 1.3, calm)); rig.yaw = clamp(rig.yaw, -1.15, 1.15); rig.pitch = clamp(rig.pitch, -0.8, 0.9);
  }
  /** at the very end the rider is the last light that falls into the star */
  private ahead(t: number) { const u = clamp((t - (T.silence - 4.2)) / 4.1); return 2500 * u * u * u * u; }

  private farewell(now: boolean) {
    const self = this; this.final = { duration: 60, blendIn: now ? 0 : 5, letterbox: 0, playable: true, eval(_t, s) { const t = self.time; s.pos.set(0, AXIS + 3.4, zAt(t) + 6.6); s.target.copy(STAR); s.fov = 60; s.roll = 0; } }; void this.ctx.rig.play(this.final);
  }

  /** everything the picture needs, from `time` alone */
  private apply(dt: number) {
    const { ctx } = this, t = this.time, E = this.E, L = this.look, cam = ctx.camera.position; if (!ctx.rig.override && !ctx.rig.photo.on) { /* the way ahead is never hidden behind the rider */ { const o = 1 - ctx.rig.shotWeight; cam.y += 1.0 * o; cam.z += 1.9 * o; } ctx.camera.updateMatrixWorld(); } const cz = this.jumped ? zAt(t) + 7 : cam.z; const still = this.jumped || dt <= 0; this.awaken = clamp(t / T.end); E.uT.value = t;
    const bp = ((t - LEAD) / BEAT + 1000) % 1, kick = t < T.drop ? Math.exp(-bp * 4.5) : 0, k = clamp((t - T.build) / (T.drop - T.build)), nave = t > T.rose && t < T.drop ? 1 : 0;
    // 1 the ring
    const r = 0.47 * Math.exp(-Math.pow(t / 6, 2.4)); E.uRing.value.set(Math.max(r, 0.0016), t < T.gone ? 1.15 * (1 - smooth(T.point - 0.3, T.gone, t)) * smooth(-0.5, 1.6, t) : 0, lerp(1.7, 8, smooth(0, 7, t)), 0);
    // 2 the nave
    const come = smoother(T.rose + 0.2, T.nave + 0.1, t); E.uNave.value.set(nave * smooth(T.rose + 1.05, T.rose + 1.9, t), cz - 720 + come * 900, smooth(T.nave, T.nave + 4, t), kick); const A = nave * smooth(T.rose, T.nave, t) * (1 + 0.10 * kick) * (1 + 1.1 * k * k); { const u = A * lerp(0.26, 2.0, smooth(0.25, 0.65, k)); E.uAhead.value.set(1.0 * u * 1.5, 0.74 * u * 1.5, 0.46 * u * 1.5, lerp(0.0042, 0.0022, smooth(0, 0.6, k))); }
    { const zr = this.jumped ? zAt(t) : ctx.player.pos.z; E.uRide.value.set(zr, lerp(0.2, 3, smooth(T.rose + 0.9, T.nave - 0.2, t)) + 5 * k, 1, 1); this.web.group.visible = nave > 0; }
    const strings = t > T.nave - 1.0 && t < T.drop; for (const g of [this.scene, this.fx]) for (const o of g.children) if (o.name.startsWith('spark')) o.visible = strings;
    /* at this speed a wake of silk would run through the lens: here it is only a breath of light at the tail */ const quiet = t < T.nave - 1 || t > T.drop; (ctx.rider as any).wake = 0;
    /* no speed lines in the black and none in the stillness */ if (!this.lines) ctx.realm?.fx?.traverse?.((o: any) => { if (o.name === 'fxStreaks') this.lines = o; }); this.lines?.layers.set(quiet ? 31 : 0);
    this.arch.update(cz, nave > 0); this.panes.update(t, cz, nave * smooth(T.rose + 1, T.nave, t), E.uPaneP.value);
    // 3 the gate, and the iris it promises
    const g = clamp((t - T.rose) / (T.nave - T.rose)); this.gate.set(t > T.rose && t < T.nave + 0.6, 0.02 + 0.40 * smoother(0.25, 1, g), t * 0.9, 1.3 * smooth(0, 0.12, g), smooth(0, 0.7, g), 0, lerp(0.35, 1, smooth(0, 0.8, g)), still);
    /* the eye shuts, everything holds its breath, and it tears open */ const shut = t < T.drop ? smoother(T.drop - 1.78, T.drop - 1.06, t) : 0, tear = smooth(T.drop - 0.17, T.drop - 0.01, t), tc = Math.min(t, T.drop - 1.75), bc = ((tc - LEAD) / BEAT + 1000) % 1; const tick = (tc - LEAD) / BEAT - bc + smoother(0, 0.42, bc); const ap = lerp((lerp(0.17, 0.060, smooth(0, 0.55, k)) + 0.012 * kick * k + 0.30 * Math.pow(k, 6)) * (1 - shut), 0.55, tear * tear), press = shut * smooth(T.drop - 1.15, T.drop - 0.2, t);
    this.iris.set(t > T.nave - 1 && t < T.drop + 0.1, Math.max(ap, 0.0004), tick * lerp(0.10, 0.26, k), (0.05 * smooth(T.nave - 1, T.nave + 3, t) + smooth(0, 0.30, k) * (0.85 + 0.95 * k)) * (1 - 0.75 * shut * (1 - tear)), 1, (this.soft ? 0.5 : 5) * tear * tear, 1, still, this.soft ? 0.62 * press : press);
    this.shards.set(t > T.drop - 3.4 && t < T.drop ? smooth(T.drop - 3.4, T.drop - 2.0, t) : 0, t, still ? 0 : dt, 0.10 + 0.25 * k * (1 - shut) + 1.3 * press * press);
    const M = (this.motes.material as any).uniforms.uMo.value; M.set(nave * (1 - shut) * lerp(0.30, 1.0, k) * smooth(T.rose + 1.5, T.nave, t) * (1 + 2.6 * k), 900 * k * k * k, 0.007 + 0.015 * k, 3.4 * k * k); this.motes.visible = nave > 0;
    // 4, 5 the lives, the wave that comes back as gold, the flow
    this.giants.update(t, this.jumped ? this.tmp.set(0, AXIS, zAt(t)) : ctx.player.pos, still ? 0 : dt, this.lives.U.uGia.value); const S = this.lives.U, lib = t > T.drop - 0.05 && t < T.silence + 0.1; this.lives.group.visible = lib; const gold = smooth(T.notice, T.notice + 3.5, t); { const lit = t > T.drop + 9.2, u = clamp((t - T.drop - 4.2) / 4.9, 0, 1.05), r = 9 * (Math.exp(u * 6.0) - 1); S.uIg.value.set(lit ? 1e6 : r, lit ? 1 : 3 + 0.22 * r); } S.uLb.value.set(lib ? 1 : 0, gold, 1 / 24, smooth(T.drop + 2, T.drop + 8, t) * (1 - smooth(T.fall - 1, T.fall + 2, t))); S.uOrg.value.set(0, AXIS, zAt(Math.min(t, T.notice))); const wv = (i: number, a: number, m: number, b: number, s: number, au: number) => { const out = clamp((t - a) / (m - a)), back = clamp((t - m) / (b - m)); const far = (x: number) => 460 * Math.pow(x, 1.35) + 2600 * Math.pow(x, 7), rad = t < m ? far(out) : far(1 - back); const on = t > a && t < b ? smooth(a, a + 0.3, t) * smooth(b, b - 0.35, t) : 0; S.uWv.value[i].set(rad, 7 + rad * 0.15, on * s, t > m ? au : 0); }; wv(0, T.calm - 2.2, T.calm + 3.2, T.calm + 8, 1, 0); wv(1, T.calm + 8.2, T.calm + 13.2, T.notice, 1.15, 1);
    E.uInf.value.set(lib ? Math.max(1e-3, smooth(T.drop + 6.4, T.drop + 9.4, t) * (1 - smooth(T.fall + 1, T.silence - 3, t))) : 0, gold, 0, 0);
    /* out of the white: a mist of light that thins from near to far, and the wheels of the rose come out of it one by one */
    { const d = t - T.drop; this.rose.update(t, ctx.player.pos, E.uLampA.value); const on = lib && d >= 0 && d < 9; E.uDome.value.set(on ? (this.soft ? /* for those who asked for calm: no white, a warm mist that comes and goes slowly */ 0.42 * smoother(0, 1.4, d) * Math.exp(-d * 0.5) : 5.0 * Math.exp(-d * 3.4) + 0.62 * Math.exp(-d * 0.62)) : 0, on ? 0.0006 + 0.060 * Math.exp(-d * 4.2) + 0.0060 * Math.exp(-d * 0.95) : 0, 0, 0); if (d >= 9) E.uDome.value.set(0, 0, 0, 0); }
    // 6 one star, breathing at the pace of the very first frame
    const css = ctx.pipeline.h / Math.max(1, typeof innerHeight === 'number' && innerHeight > 0 && !ctx.shot ? innerHeight : ctx.pipeline.h); const br = 0.5 - 0.5 * Math.cos(((t - T.silence) / 3.4) * Math.PI * 2 + Math.PI), born = smooth(T.fall + 2, T.silence - 0.5, t), after = smooth(T.silence, T.silence + 0.9, t); (this.star.material as any).uniforms.uSt.value.set(t > T.fall ? born * lerp(1, lerp(0.45, 1, br), after) : 0, lerp(0.7 + 1.5 * born, lerp(0.7, 1.25, br), after), css, (1 - after) * born * born * 0.45); this.star.visible = t > T.fall;
    // the eye of the camera: white at the drop, then slowly used to the dark
    const w = this.soft ? 0.44 * smoother(T.drop - 1.5, T.drop, t) * (1 - smoother(T.drop + 0.4, T.drop + 3.0, t)) : t < T.drop ? Math.pow(clamp((t - (T.drop - 0.05)) / 0.05), 2) : 1 - smooth(T.drop + 0.14, T.drop + 0.62, t); L.fade[0] = 1; L.fade[1] = this.soft ? 0.74 : 0.97; L.fade[2] = this.soft ? 0.44 : 0.92; L.fade[3] = t > T.drop - 1.6 && t < T.drop + 3.1 ? w : 0; L.exposure = nave ? lerp(1.0, 1.12, k) : 1; L.bloom = nave ? 0.13 + 0.05 * k : t < T.rose ? 0.12 : 0.10; L.motionBlur = lerp(0.45, 0.30, k); L.vignette = nave ? 0.24 : 0.08; L.grain = nave ? 0.016 : 0.006;
    if (t > T.silence - 0.15) ctx.rider.setVisible(false); else if (t < T.silence - 0.15 && this.jumped) ctx.rider.setVisible(true); this.jumped = false;
  }

  // ------------------------------------------------------------------ lights to follow, cameras to judge with
  private makePaths() {
    const seg = (b0: number, b1: number, n: number, f: (u: number, i: number) => [number, number], color: number) => { const pts: THREE.Vector3[] = []; for (let i = 0; i <= n; i++) { const u = i / n, b = lerp(b0, b1, u), [x, y] = f(u, i); pts.push(V(x, y, zAt(T.nave + b * BAR))); } return pts.length ? { points: pts, count: Math.round((b1 - b0) * 13), color } : null!; }; const S = Math.sin, C = Math.cos;
    this.paths = [seg(0.6, 6.4, 24, u => [11 * S(u * 13), 12 + 6 * S(u * 9 + 1)], 0xb9a0ff), seg(7.2, 12.2, 24, u => [12 * S(u * 17), 9 + 8 * Math.abs(S(u * 12))], 0x5fb8ff), seg(13.0, 18.2, 24, u => [10 * C(u * 19), 13 + 8 * S(u * 19)], 0xa8ff8a), seg(19.0, 23.4, 24, u => [12.5 * S(u * 12), 8 + 9 * S(u * 6.28) * S(u * 6.28)], 0xffb44a), seg(24.4, 30.4, 40, u => [11 * C(u * 31), 13 + 9 * S(u * 31)], 0xffd9a0), seg(32, 37, 40, u => [8 * C(u * 44), 13 + 7.5 * S(u * 44)], 0xfff0d8)];
  }
  private makeViews() {
    const self = this, at = (t: number, v: any = {}) => ({ t: 0, ...v, get awaken() { self.seek(t); return t / T.end; } }); const cam = (t: number, p: [number, number, number], q: [number, number, number], v: any = {}) => { const z = zAt(t); return at(t, { pos: [p[0], p[1], z + p[2]], target: [q[0], q[1], z + q[2]], fov: 60, ...v }); }; const pn = PANES[1], tp = pn.t - 0.86;
    this.views = { ring: at(3.2), black: at(13.3), gate: at(16.2), naveBay: at(T.nave + 4.35 * BAR), waveBay: at(T.nave + 9.3 * BAR), branchBay: at(T.nave + 15.3 * BAR), duneBay: at(T.nave + 21.3 * BAR), woven: at(T.nave + 26.3 * BAR), drawing: { ...cam(tp, [-6, 17, 0], [-26, 23, -64], { bare: true, fov: 52 }) }, iris: at(T.drop - 5.2), pupil: at(T.drop - 2.3), shut: at(T.drop - 0.45), opening: at(T.drop + 3.1), faces: at(113), old: at(115.6), childface: at(118.4), library: at(T.calm + 1.5), wave: at(T.calm + 9.75), gathering: at(T.fall + 6.4), star: at(T.silence + 1.8), bay: cam(T.nave + 4.35 * BAR, [0, 14, 6], [0, 22, -100], { bare: true }), child: { ...cam(PANES[PANES.length - 1].t - 0.86, [6, 17, 0], [26, 23, -64], { bare: true, fov: 52 }) } };
    // the drawing views must seek too: keep the getter that the spread has flattened
    for (const n of ['drawing', 'child']) { const v: any = this.views[n], s = n === 'child' ? PANES[PANES.length - 1].t - 0.86 : tp; delete v.awaken; Object.defineProperty(v, 'awaken', { enumerable: true, get() { self.seek(s); return s / T.end; } }); }
  }
}
void CRUISE; export type EyeCtx = Ctx;
