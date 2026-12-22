import * as THREE from 'three';
import type { CineShot, CineState, Ctx } from '../core/types';
import { clamp, damp, lerp, smooth, smoother, noise1, Spring, TAU } from '../core/math';

const V = () => new THREE.Vector3(); const a = V(), b = V(), c = V(), push = V(); const UP = new THREE.Vector3(0, 1, 0); const m = new THREE.Matrix4(); const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

/**
 * Third-person camera with weight. It never lags in steady motion; only
 * acceleration displaces it, so surges stretch away from the lens and brakes
 * press into it. Carves bank the horizon a little and slide the rider to the
 * outside of the turn so you always see where you are going.
 */
export class CameraRig {
  yaw = 0; pitch = -0.06; zoom = 1; fovBase = 60;
  readonly gaze = new THREE.Vector3(0, 0, -1); readonly flatGaze = new THREE.Vector3(0, 0, -1); readonly right = new THREE.Vector3(1, 0, 0);
  /** set when this frame has no relation to the last one */
  cut = true;
  letterbox = 0; focus = 6; dof = 0; roll = 0; fov = 60; distance = 5;
  /** gameplay camera can be handed over entirely (photo mode / debug) */
  override: ((s: CineState, dt: number) => void) | null = null;
  shot: CineShot | null = null; private shotT = 0; private shotDone: (() => void) | null = null; shotWeight = 0;
  /** photo mode: a free lens around `pivot`. x, y slide it along its own axes; `k` blends it over whatever else owns the camera */
  readonly photo = { on: false, k: 0, yaw: 0, pitch: 0, dist: 5, fov: 45, roll: 0, x: 0, y: 0, focus: 5, dof: 0, pivot: new THREE.Vector3() };
  /** 0..1: the pause veil pulls the focus out of the world */
  veil = 0;
  private off = V(); private offV = V(); private fovS = new Spring(60, 1.5, 0.8); private rollS = new Spring(0, 1.2, 0.9); private dipS = new Spring(0, 2.1, 0.5); private side = 0; private dist = 5; private clear = 1; private trauma = 0; private shakeT = 0; private idleK = 0; private idleYaw = 0; private lookPitch = 0; private wasCine = false;
  readonly state: CineState = { pos: V(), target: V(), fov: 60, roll: 0 }; private game: CineState = { pos: V(), target: V(), fov: 60, roll: 0 };
  constructor(private ctx: Ctx) { this.axes(); }

  axes() { const cp = Math.cos(this.pitch); this.gaze.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); this.flatGaze.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  /** 0..1 shake energy, decays by itself */
  kick(t: number) { this.trauma = clamp(this.trauma + t * 0.8, 0, 1); }
  dip(speed: number) { this.dipS.v -= clamp(speed * 0.11, 0, 3.4); }
  punch(f: number) { this.fovS.v += f * 40; }
  /** start a camera move. Resolves when it finishes (or is replaced) */
  play(s: CineShot): Promise<void> { this.shotDone?.(); this.shot = s; this.shotT = 0; if (!s.blendIn) this.cut = true; return new Promise(r => (this.shotDone = r)); }
  stop(blend = 0.8) { if (!this.shot) return; const s = this.shot; if (this.shotT < s.duration - blend) { this.shot = { ...s, duration: this.shotT + blend, blendOut: blend }; } }
  snap() { this.off.set(0, 0, 0); this.offV.set(0, 0, 0); this.cut = true; this.dist = this.wantDist(); this.fovS.x = this.fovBase; this.fovS.v = 0; this.clear = 1; this.axes(); }
  private wantDist() { const p = this.ctx.player; return (4.4 + 2.5 * smooth(0.2, 2.2, p.speed01) + (p.mode === 'fly' || p.mode === 'air' ? 0.7 : 0)) * this.zoom; }

  /** before the player: turn the head */
  look(dt: number) {
    const inp = this.ctx.input, p = this.ctx.player; if ((this.shot && !this.shot.playable) || this.photo.on || this.ctx.timeScale < 0.01) { this.axes(); return; }
    this.yaw += inp.look.x; this.pitch = clamp(this.pitch + inp.look.y, -1.32, 1.32); this.zoom = clamp(this.zoom * Math.exp(inp.zoom), 0.55, 2.6);
    // carving turns the head with the body so one hand is enough
    if (!this.photo.on) { this.yaw -= p.carve * lerp(1.5, 0.92, clamp(p.speed01 * 0.6)) * dt * smooth(0, 0.25, p.speed01 + p.thrust);
      // gentle self-alignment when the player leaves the look control alone
      const auto = inp.device !== 'mouse' || (!inp.locked && !inp.cursorSteer); if (auto && p.speed > 5) { const k = smooth(0.9, 2.4, inp.lookIdle) * clamp(p.thrust + Math.abs(p.carve)); if (k > 0) { const vy = Math.atan2(-p.vel.x, -p.vel.z); let d = vy - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * damp(dt, 1.3) * k; const vp = p.mode === 'ride' ? -0.1 + Math.asin(clamp(p.vel.y / Math.max(p.speed, 1), -1, 1)) * 0.5 : this.pitch; this.pitch += (vp - this.pitch) * damp(dt, 1.8) * k; } } }
    this.axes();
  }

  /** after the player: place the lens */
  update(dt: number) {
    const { ctx } = this, p = ctx.player, r = ctx.realm; const G = this.game, inp = ctx.input; if (!r) return; dt *= Math.min(1, ctx.timeScale); // a frozen world has a frozen camera
    const s01 = p.speed01, sg = p.surge;
    // acceleration-only lag
    if (dt > 0) { const w = 2.0 * TAU * 0.62, n = Math.max(1, Math.ceil(dt * 60)); const h = dt / n; for (let i = 0; i < n; i++) { c.copy(p.accel).clampLength(0, 160).multiplyScalar(-1); c.addScaledVector(this.off, -w * w).addScaledVector(this.offV, -2 * 0.92 * w); this.offV.addScaledVector(c, h); this.off.addScaledVector(this.offV, h); } this.off.clampLength(0, 3.2 + s01); }
    this.dist += (this.wantDist() - this.dist) * damp(dt, 0.45); this.side += (-p.carve * 0.75 * clamp(s01 + 0.3) - this.side) * damp(dt, 0.5); this.dipS.step(0, dt); this.lookPitch += (this.pitch - this.lookPitch) * damp(dt, 0.05);
    // idle: the camera becomes a slow, curious orbit
    const wantIdle = inp.idle > 26 && !this.photo.on && !this.shot && p.speed < 25 ? 1 : 0; this.idleK += (wantIdle - this.idleK) * damp(dt, wantIdle ? 3.5 : 0.35); if (this.idleK > 0.002) this.idleYaw += dt * 0.07; else this.idleYaw = 0;
    const yaw = this.yaw + this.idleYaw, pit = lerp(this.pitch, -0.12 + 0.1 * Math.sin(ctx.time * 0.11), this.idleK); const cp = Math.cos(pit); a.set(-Math.sin(yaw) * cp, Math.sin(pit), -Math.cos(yaw) * cp); const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const pivot = b.copy(p.body).addScaledVector(UP, 0.95 + this.dipS.x * 0.35).add(this.off);
    let d = this.dist * lerp(1, 1.25, this.idleK); let fov = this.fovBase + 13 * smooth(0.5, 1.6, s01) + 12 * sg * smooth(0.6, 2, s01);
    this.fov = this.fovS.step(fov, dt);
    // look down on the rider slightly when level, straighten when steep
    const lift = lerp(0.62, 0.15, clamp(Math.abs(pit) * 1.2)); G.pos.copy(pivot).addScaledVector(a, -d); G.pos.y += lift; G.pos.x += rx * this.side * 0.55; G.pos.z += rz * this.side * 0.55;
    // keep the lens out of the world
    let clear = 1; for (let i = 1; i <= 6; i++) { const k = i / 6; c.lerpVectors(pivot, G.pos, k); if (r.collide(c, 0.32, push.set(0, 0, 0)) && push.lengthSq() > 1e-6) { clear = Math.max(0.16, k - 0.17); break; } } this.clear += (clear - this.clear) * damp(dt, clear < this.clear ? 0.045 : 0.5); if (this.clear < 0.995) G.pos.lerpVectors(pivot, G.pos, this.clear);
    if (!p.submerged) { const g = r.ground(G.pos); if (g) { const min = g.y + (g.kind === 'water' ? 0.34 : 0.42); if (G.pos.y < min) G.pos.y = min; else if (G.pos.y < min + 0.6) { const u = (G.pos.y - min) / 0.6; G.pos.y = min + 0.6 * (u * u * 0.5 + u * 0.5); } } }
    G.target.copy(pivot).addScaledVector(a, 14); G.target.x += rx * -this.side * 0.9; G.target.z += rz * -this.side * 0.9; G.target.y += 0.35;
    G.roll = this.rollS.step(-p.bank * 0.17 * smooth(0.1, 1, s01), dt); G.fov = this.fov; G.focus = d; G.dof = 0;
    // shot blending
    const S = this.state; S.pos.copy(G.pos); S.target.copy(G.target); S.fov = G.fov; S.roll = G.roll; S.focus = G.focus; S.dof = 0; this.look2(S, qa); let lb = 0; this.shotWeight = 0;
    if (this.shot) {
      const sh = this.shot; this.shotT += dt; const T = Math.min(this.shotT, sh.duration); const C = this.cine; C.dof = 0; C.focus = undefined; C.roll = 0; C.fov = 50; sh.eval(T, C); const wi = sh.blendIn ? smoother(0, sh.blendIn, T) : 1, wo = sh.blendOut ? 1 - smoother(sh.duration - sh.blendOut, sh.duration, T) : 1; const w = this.shotWeight = Math.min(wi, wo); this.look2(C, qb); lb = (sh.letterbox ?? 1) * w;
      S.pos.lerpVectors(G.pos, C.pos, w); qa.slerp(qb, w); S.fov = lerp(G.fov, C.fov, w); S.focus = lerp(G.focus!, C.focus ?? C.pos.distanceTo(C.target), w); S.dof = (C.dof ?? 0) * w;
      if (this.shotT >= sh.duration) { const done = this.shotDone; this.shot = null; this.shotDone = null; if (!sh.blendOut) this.cut = true; this.wasCine = true; done?.(); }
    }
    this.letterbox += (lb - this.letterbox) * (this.cut ? 1 : damp(dt, 0.35)); this.focus = S.focus!; this.dof = S.dof!;
    if (this.override) { this.override(S, dt); this.look2(S, qa); this.dof = S.dof ?? 0; this.focus = S.focus ?? 10; }
    if (this.photo.k > 0) this.photoLens(S, qa);
    if (this.veil > 0.002) { this.dof = Math.max(this.dof, this.veil * 1.7); this.focus = lerp(this.focus, 0.25, Math.min(1, this.veil * 2)); }
    // handheld breath + trauma shake (rotational, so the horizon never tears)
    this.trauma = Math.max(0, this.trauma - dt * 1.5); const T2 = this.trauma * this.trauma; this.shakeT += dt * (1 + T2 * 16); const breathe = this.photo.k > 0 ? 0 : 0.0016 + 0.0016 * sg; const st = this.shakeT, amp = breathe + T2 * 0.028; qb.setFromEuler(eu.set(noise1(st * 1.1, 1) * amp, noise1(st * 0.9, 2) * amp, noise1(st * 0.8, 3) * amp * 1.3)); qa.multiply(qb);
    const cam = ctx.camera; cam.position.copy(S.pos); cam.quaternion.copy(qa); if (Math.abs(cam.fov - S.fov) > 1e-4) { cam.fov = clamp(S.fov, 4, 118); cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  }
  /** take the current picture over into photo mode without moving it by a pixel */
  photoFrom(pivot: THREE.Vector3) {
    const F = this.photo, cam = this.ctx.camera; eu.setFromQuaternion(cam.quaternion, 'YXZ'); F.yaw = eu.y; F.pitch = eu.x; F.roll = eu.z; F.fov = cam.fov; F.pivot.copy(pivot);
    a.set(0, 0, -1).applyQuaternion(cam.quaternion); c.copy(pivot).sub(cam.position); F.dist = Math.max(0.6, c.dot(a)); b.copy(cam.position).addScaledVector(a, F.dist).sub(pivot); this.photoAxes(); F.x = b.dot(pr); F.y = b.dot(pu); F.focus = F.dist; F.dof = 0; F.on = true; F.k = 1;
  }
  private photoAxes() { const F = this.photo, cp = Math.cos(F.pitch); a.set(-Math.sin(F.yaw) * cp, Math.sin(F.pitch), -Math.cos(F.yaw) * cp); pr.set(Math.cos(F.yaw), 0, -Math.sin(F.yaw)); pu.crossVectors(pr, a); }
  private photoLens(S: CineState, q: THREE.Quaternion) {
    const F = this.photo, r = this.ctx.realm!; this.photoAxes(); const P = pp.copy(F.pivot).addScaledVector(pr, F.x).addScaledVector(pu, F.y).addScaledVector(a, -F.dist);
    if (r.collide(P, 0.3, push.set(0, 0, 0))) P.add(push); if (!this.ctx.player.submerged) { const g = r.ground(P); if (g && P.y < g.y + 0.16 && P.y > g.y - 30) P.y = g.y + 0.16; }
    qb.setFromEuler(eu.set(F.pitch, F.yaw, F.roll, 'YXZ')); const k = smoother(0, 1, F.k); S.pos.lerp(P, k); q.slerp(qb, k); S.fov = lerp(S.fov, F.fov, k); this.focus = lerp(this.focus, F.focus, k); this.dof = lerp(this.dof, F.dof, k); this.letterbox *= 1 - k; eu.order = 'XYZ';
  }
  private cine: CineState = { pos: V(), target: V(), fov: 50, roll: 0 };
  private look2(s: CineState, q: THREE.Quaternion) { m.lookAt(s.pos, s.target, UP); q.setFromRotationMatrix(m); if (s.roll) q.multiply(qr.setFromAxisAngle(ZP, s.roll)); }
}
const pr = V(), pu = V(), pp = V(); const eu = new THREE.Euler(), qr = new THREE.Quaternion(), ZP = new THREE.Vector3(0, 0, 1);

/** Builds a shot from keyframes with Catmull-Rom motion and eased time. `at` is seconds. */
export interface Key { at: number; pos: [number, number, number]; target: [number, number, number]; fov?: number; roll?: number; focus?: number; dof?: number }
export function keyShot(keys: Key[], o: Partial<CineShot> & { ease?: 'linear' | 'smooth' } = {}): CineShot {
  const P = keys.map(k => new THREE.Vector3(...k.pos)), T = keys.map(k => new THREE.Vector3(...k.target)); const dur = o.duration ?? keys[keys.length - 1].at;
  const cr = (p: THREE.Vector3[], i: number, t: number, out: THREE.Vector3) => { const p1 = p[i], p2 = p[i + 1], p0 = p[Math.max(0, i - 1)], p3 = p[Math.min(p.length - 1, i + 2)]; const dt1 = keys[i + 1].at - keys[i].at, dt0 = Math.max(keys[i].at - keys[Math.max(0, i - 1)].at, 1e-3), dt2 = Math.max(keys[Math.min(p.length - 1, i + 2)].at - keys[i + 1].at, 1e-3); const t2 = t * t, t3 = t2 * t; for (const ax of ['x', 'y', 'z'] as const) { const m1 = i === 0 ? (o.ease === 'smooth' ? 0 : p2[ax] - p1[ax]) : (dt1 * (p2[ax] - p0[ax])) / (dt1 + dt0), m2 = i + 2 >= p.length ? (o.ease === 'smooth' ? 0 : p2[ax] - p1[ax]) : (dt1 * (p3[ax] - p1[ax])) / (dt1 + dt2); out[ax] = (2 * t3 - 3 * t2 + 1) * p1[ax] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[ax] + (t3 - t2) * m2; } };
  return { blendIn: 0, blendOut: 0, letterbox: 1, ...o, duration: dur, eval(t, s) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1].at) i++; const A = keys[i], B = keys[i + 1] ?? A; const u = clamp((t - A.at) / Math.max(B.at - A.at, 1e-4)); if (keys.length === 1) { s.pos.copy(P[0]); s.target.copy(T[0]); } else { cr(P, i, u, s.pos); cr(T, i, u, s.target); } const e = u * u * (3 - 2 * u); s.fov = lerp(A.fov ?? 45, B.fov ?? A.fov ?? 45, e); s.roll = lerp(A.roll ?? 0, B.roll ?? 0, e); if (A.focus !== undefined || B.focus !== undefined) s.focus = lerp(A.focus ?? B.focus!, B.focus ?? A.focus!, e); s.dof = lerp(A.dof ?? 0, B.dof ?? 0, e); } };
}
