import * as THREE from 'three';
import type { CineShot, CineState, Ctx } from '../core/types';
import { clamp, damp, lerp, smooth, smoother, noise1, Spring } from '../core/math';

const V = () => new THREE.Vector3(); const a = V(), b = V(), c = V(), push = V(); const UP = new THREE.Vector3(0, 1, 0); const m = new THREE.Matrix4(); const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

/** critically damped, solved exactly: the same curve at 30 and at 144 frames per second */
class Ease { v = 0; constructor(public x = 0, private w = 6) {} step(goal: number, dt: number) { const e = Math.exp(-this.w * dt), a = this.x - goal, b = this.v + this.w * a; this.x = goal + (a + b * dt) * e; this.v = (b - this.w * (a + b * dt)) * e; return this.x; } set(x: number) { this.x = x; this.v = 0; return x; } }

/**
 * Third-person camera, composed like a shot. The picture is decided first (how tall she stands in it, where, how much sky)
 * and the lens is put where that picture is. It never lags in steady motion: only a change of speed pulls it, so a surge
 * stretches away from it and a stop presses into it. Fast means low, wide and close: the world tears open around him while he
 * keeps his size, his head stands against the sky, and he makes room to one side so that the way ahead stays free. A turn opens
 * the side he is turning to.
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
  private fovS = new Spring(60, 1.5, 0.85); private punchS = new Spring(0, 1.7, 0.55); private dipS = new Spring(0, 2.1, 0.5); private was = V(); private pace = 1; private lag = new Ease(0, 4.4); private drop = new Ease(0, 6.2); private side = new Ease(0, 4.6); private tilt = new Ease(0, 3); private land = new Ease(0, 3.1); private tip = new Ease(0, 4.2); private lift = new Ease(0, 7); private berth = new Ease(0, 4.2); private under = new Ease(0, 5); private lee = -1; private l = 0; private r = 0; private off = 0; private clear = 1; private trauma = 0; private shakeT = 0; private idleK = 0; private idleYaw = 0; private quiet = calmed();
  readonly state: CineState = { pos: V(), target: V(), fov: 60, roll: 0 }; private game: CineState = { pos: V(), target: V(), fov: 60, roll: 0 };
  constructor(private ctx: Ctx) { this.axes(); }

  axes() { const cp = Math.cos(this.pitch); this.gaze.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); this.flatGaze.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  /** 0..1 shake energy, decays by itself */
  kick(t: number) { this.trauma = clamp(this.trauma + t * 0.8, 0, 1); }
  dip(speed: number) { this.dipS.v -= clamp(speed * 0.11, 0, 3.4); }
  punch(f: number) { this.punchS.v += f * 60; }
  /** start a camera move. Resolves when it finishes (or is replaced) */
  play(s: CineShot): Promise<void> { this.shotDone?.(); this.shot = s; this.shotT = 0; if (!s.blendIn) this.cut = true; return new Promise(r => (this.shotDone = r)); }
  stop(blend = 0.8) { if (!this.shot) return; const s = this.shot; if (this.shotT < s.duration - blend) { this.shot = { ...s, duration: this.shotT + blend, blendOut: blend }; } }
  snap() { const p = this.ctx.player; this.was.copy(p.vel); this.pace = p.speed01; for (const e of [this.lag, this.drop, this.side, this.land, this.tip, this.lift]) e.set(0); this.berth.set(0); this.under.set(0); this.l = this.r = this.off = 0; this.tilt.set(this.low()); this.dipS.x = this.dipS.v = this.punchS.x = this.punchS.v = 0; this.idleK = this.idleYaw = this.swing = 0; this.cut = true; this.clear = 1; this.fovS.x = this.wide(); this.fovS.v = 0; this.axes(); }
  /** 1 on an upright phone, 0 in a wide frame */
  private upright() { return smooth(1.15, 0.62, this.ctx.camera.aspect || 1.78); }
  private wide() { const u = this.upright(), s = this.pace, q = this.quiet ? 0.5 : 1; const v = this.fovBase + q * (lerp(7, 4, u) * smooth(0.1, 1.1, s) + lerp(17, 9, u) * smooth(1.05, 2.5, s)); return Math.min(v, (Math.atan(Math.tan(59 * RAD) / Math.max(this.ctx.camera.aspect || 1.78, 0.4)) * 2) / RAD); } // never wider than 118 degrees across
  /** how far the lens looks up at speed: that is what brings it down to the ground */
  private low() { return lerp(0.31, 0.24, this.upright()) * smooth(0.05, 2, this.pace); }

  /**
   * The way ahead stays free of his mantle. The cloth that hangs at the height of the point he flies to covers a stretch of the
   * picture, seen from where he stands; he takes the nearest place at which that point lies outside of it, and while he is still
   * on his way there he sinks a little under it. `want`: where the turn would like to have him. All in half heights of the picture.
   */
  private room(dt: number, want: number, k: number, u: number): number {
    const { ctx } = this, p = ctx.player, R = ctx.rider as any, c = R?.cape, /* places of the cloth, four numbers each, counted from his root */ P: Float32Array | undefined = c?.d, o = R?.root?.position, E = ctx.camera.matrixWorld.elements, C = ctx.camera.position, tv = Math.tan((ctx.camera.fov * RAD) / 2); let sink = 0, goal = want;
    const v = p.speed > 3 ? push.copy(p.vel).divideScalar(p.speed) : push.copy(this.gaze), deep = -(v.x * E[8] + v.y * E[9] + v.z * E[10]);
    if (P && o && k > 0.01 && deep > 0.25 && !this.shot && !this.override && !this.photo.on) {
      const wx = (v.x * E[0] + v.y * E[1] + v.z * E[2]) / deep / tv, wy = (v.x * E[4] + v.y * E[5] + v.z * E[6]) / deep / tv, nx: number = c.nx, ny: number = c.ny, N = Math.min(NET, Math.ceil(nx / 2)), M = Math.min(NET, Math.ceil(ny / 2)); const see = (x: number, y: number, z: number, i: number) => { const d = -(x * E[8] + y * E[9] + z * E[10]); net[i + 2] = d; const q = 1 / Math.max(d, 0.2) / tv; net[i] = (x * E[0] + y * E[1] + z * E[2]) * q; net[i + 1] = (x * E[4] + y * E[5] + z * E[6]) * q - wy; };
      see(p.body.x + p.up.x - C.x, p.body.y + p.up.y - C.y, p.body.z + p.up.z - C.z, 0); const hx = net[0]; for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = (Math.min(ny - 1, j * 2) * nx + Math.min(nx - 1, i * 2)) * 4; see(P[q] + o.x - C.x, P[q + 1] + o.y - C.y, P[q + 2] + o.z - C.z, (j * N + i) * 3); }
      // how far the cloth reaches to both sides at that height, and how high it stands before the point itself
      let l = -0.05, r = 0.05, top = -9; const edge = (A: number, B: number) => { if (net[A + 2] < 0.3 || net[B + 2] < 0.3) return; const x0 = net[A], y0 = net[A + 1], x1 = net[B], y1 = net[B + 1]; if ((y0 > -BAND || y1 > -BAND) && (y0 < BAND || y1 < BAND)) { const dy = y1 - y0, t0 = Math.abs(dy) < 1e-5 ? 0 : clamp((-BAND - y0) / dy), t1 = Math.abs(dy) < 1e-5 ? 1 : clamp((BAND - y0) / dy), a = x0 + (x1 - x0) * t0 - hx, b = x0 + (x1 - x0) * t1 - hx; l = Math.min(l, a, b); r = Math.max(r, a, b); } if (Math.abs((x0 + x1) / 2 - wx) < DISC) top = Math.max(top, Math.max(y0, y1)); };
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const q = (j * N + i) * 3; if (i < N - 1) edge(q, q + 3); if (j < M - 1) edge(q, q + N * 3); }
      /* it flutters: its reach grows at once and is forgotten slowly */ this.l += (l - this.l) * damp(dt, l < this.l ? 0.04 : 0.8); this.r += (r - this.r) * damp(dt, r > this.r ? 0.04 : 0.8); this.off += (clamp(hx - this.berth.x, -0.12, 0.12) - this.off) * damp(dt, 0.25); const left = wx - DISC - this.r - this.off, right = wx + DISC - this.l - this.off;
      if (want > left && want < right) { /* the shorter way from where he is now; changing sides means crossing the way */ const at = this.berth.x, a = Math.abs(left - at) + 0.5 * (want - left), b = Math.abs(right - at) + 0.5 * (right - want); if (this.lee < 0 ? a > b + 0.06 : b > a + 0.06) this.lee = -this.lee; goal = lerp(want, this.lee < 0 ? left : right, k); } else this.lee = want >= right ? 1 : -1;
      if (hx + l < wx + DISC * 0.7 && hx + r > wx - DISC * 0.7) sink = clamp(top + DISC * 0.7, 0, 0.16) * k;
    }
    const max = lerp(0.44, 0.115, u); this.under.step(sink, dt); return this.berth.step(clamp(goal, -max, max), dt);
  }

  /** before the player: turn the head */
  look(dt: number) {
    const inp = this.ctx.input, p = this.ctx.player; if ((this.shot && !this.shot.playable) || this.photo.on || this.ctx.timeScale < 0.01) { this.axes(); return; }
    if (this.idleYaw && inp.idle < 0.3) { this.yaw += this.idleYaw * this.idleK; this.pitch = lerp(this.pitch, -0.1, this.idleK); this.idleYaw = this.idleK = 0; } // whoever wakes up goes where the picture is looking
    this.yaw += inp.look.x + p.turn(dt); this.pitch = clamp(this.pitch + inp.look.y, -1.32, 1.32); this.zoom = clamp(this.zoom * Math.exp(inp.zoom), 0.55, 2.6); if (inp.pitchTo === inp.pitchTo) this.pitch += (inp.pitchTo - this.pitch) * damp(dt, 0.2);
    // one hand is enough: when nobody looks around, the view comes round to the way by itself
    let swing = 0; const auto = inp.device !== 'mouse' || (!inp.locked && !inp.cursorSteer) || inp.lookIdle > 6; if (auto && p.speed > 5 && !p.frozen) { const k = smooth(0.9, 2.4, inp.lookIdle) * clamp(p.thrust + Math.abs(p.carve)); if (k > 0) { if (Math.abs(p.carve) < 0.35) { const d = Math.atan2(-p.vel.x, -p.vel.z) - this.yaw; swing = clamp(Math.atan2(Math.sin(d), Math.cos(d)) / 1.3, -1.1, 1.1) * k; } if (p.mode === 'ride' || (p.mode === 'air' && Math.abs(this.pitch) < 0.12)) this.pitch += (-0.05 - this.pitch) * damp(dt, 1.6) * k; } }
    this.swing += (swing - this.swing) * damp(dt, 0.24); this.yaw += this.swing * dt; this.axes();
  }
  private swing = 0;

  /** after the player: place the lens */
  update(dt: number) {
    const { ctx } = this, p = ctx.player, r = ctx.realm; const G = this.game, inp = ctx.input; if (!r) return; dt *= Math.min(1, ctx.timeScale); // a frozen world has a frozen camera
    const sg = p.surge, u = this.upright(), kind = this.quiet ? 0.45 : 1; this.pace += (p.speed01 - this.pace) * damp(dt, 0.4); const s = this.pace;
    // only a change of speed moves it: along the way, and up and down
    if (dt > 0) { const v0 = this.was.length(), v1 = p.vel.length(); if (Math.abs(v1 - v0) < 90) { this.lag.v -= (v1 - v0) * kind; this.drop.v -= p.vel.y - this.was.y; } this.was.copy(p.vel); } this.lag.step(0, dt); this.drop.step(0, dt); this.dipS.step(0, dt); const pull = lerp(1.9, 1.25, smooth(1, 2.2, this.pace)) * /* a narrow picture has no room for a small figure */ lerp(1, 0.5, u) * Math.tanh(this.lag.x / 1.9), fall = 1.5 * Math.tanh((this.drop.x * 0.62) / 1.5);
    // the shape of the ground ahead, at the pace it arrives
    let hill = 0; if (p.ground && p.height < 9 && p.vel.lengthSq() > 9) { const v = Math.hypot(p.vel.x, p.vel.z), L = clamp(v * 0.6, 5, 38); if (v > 2) { const g = r.ground(c.set(p.pos.x + (p.vel.x / v) * L, p.pos.y, p.pos.z + (p.vel.z / v) * L)); if (g) hill = clamp(Math.atan((g.y - p.ground.y) / L) * 0.62, -0.36, 0.3) * (1 - smooth(3, 9, p.height)); } }
    this.land.step(hill, dt); this.tilt.step(this.low() * (p.mode === 'dive' ? 0.3 : 1), dt); this.side.step(p.carve * smooth(0.15, 0.8, p.speed01), dt);
    // nobody there: a slow, curious orbit
    const wantIdle = inp.idle > 16 && !this.photo.on && !this.shot && !this.quiet && p.speed < 3 && !p.frozen ? 1 : 0; this.idleK += (wantIdle - this.idleK) * damp(dt, wantIdle ? 4 : 0.5); if (this.idleK > 0.002) this.idleYaw += dt * 0.075 * this.idleK; else this.idleYaw = 0;
    // --- the picture: her height in it, her place in it, what the lens looks at
    const e0 = smooth(0, 1, s), e1 = smooth(1, 2.5, s), size = lerp(lerp(lerp(0.285, 0.25, u), lerp(0.228, 0.241, u), e0), lerp(0.297, 0.28, u), e1); this.fov = this.fovS.step(this.wide(), dt) + this.punchS.step(0, dt) * kind;
    const tv = Math.tan((this.fov * RAD) / 2), th = tv * (ctx.camera.aspect || 1.78), z = this.zoom > 1 ? Math.pow(this.zoom, 0.72) : this.zoom, d = (this.distance = (TALL / (2 * tv * size)) * z * lerp(1, 1.12, this.idleK)); const as = ctx.camera.aspect || 1.78, sx = this.room(dt, -lerp(0.17, 0.12, e1) * this.side.x * lerp(1, 0.7, u) * as, smooth(0.12, 0.7, s), u) / as, sy = lerp(lerp(-0.15, -0.13, e1), -0.09, u) - this.under.x;
    const yaw = this.yaw + this.idleYaw - 0.085 * this.side.x, pit = clamp(lerp(this.pitch, -0.1 + 0.05 * Math.sin(ctx.time * 0.11), this.idleK) + this.tilt.x + this.land.x, -1.46, 1.46), cp = Math.cos(pit); a.set(-Math.sin(yaw) * cp, Math.sin(pit), -Math.cos(yaw) * cp); rx.set(Math.cos(yaw), 0, -Math.sin(yaw)); uy.crossVectors(rx, a);
    const pivot = b.copy(p.body).addScaledVector(UP, TALL * 0.5 + this.dipS.x * 0.2); pivot.x += p.up.x * 0.5; pivot.z += p.up.z * 0.5;
    G.pos.copy(pivot).addScaledVector(a, -d).addScaledVector(rx, -sx * d * th).addScaledVector(uy, -sy * d * tv); G.pos.y += fall; if (p.speed > 1) G.pos.addScaledVector(c.copy(p.vel).divideScalar(p.speed), pull);
    // --- keep it out of the world: a wall pulls it in, the ground lifts it and she stays where she is in the picture
    const under = !p.submerged && p.ground ? r.ground(G.pos) : null, buried = !!under && under.y - G.pos.y > 0.8; const free = (k: number) => { c.lerpVectors(pivot, G.pos, k); if (buried) { const g = r.ground(c); if (g && g.y - c.y > 0.8) return false; } return !(r.collide(c, 0.32, push.set(0, 0, 0)) && push.lengthSq() > 1e-6); }; let clear = 1; for (let i = 1; i <= 6; i++) if (!free(i / 6)) { let lo = (i - 1) / 6, hi = i / 6; for (let q = 0; q < 3; q++) { const m = (lo + hi) / 2; if (free(m)) lo = m; else hi = m; } clear = Math.max(0.16, lo - 0.03); break; }
    this.clear += (clear - this.clear) * damp(dt, clear < this.clear ? (buried ? 0.13 : 0.06) : 0.6); if (this.clear < 0.995) G.pos.lerpVectors(pivot, G.pos, this.clear);
    let over = 0; if (!p.submerged) { const g = r.ground(G.pos); if (g) { const min = g.y + (g.kind === 'water' ? 0.34 : 0.4), h = G.pos.y - min, K = 1.1; const to = h >= K ? h : h <= -K ? 0 : ((h + K) * (h + K)) / (4 * K); over = to - h; G.pos.y += over; } }
    G.target.copy(G.pos).addScaledVector(a, 14); this.lift.step(2.4 * Math.tanh(over / 2.4), dt); G.target.y -= this.lift.x * (14 / Math.max(d * this.clear, 2)) * 0.8;
    G.roll = this.quiet ? 0 : this.tip.step(clamp(-p.bank * 0.075, -0.068, 0.068) * smooth(0.1, 1, s), dt); G.fov = this.fov; G.focus = d; G.dof = 0;
    // shot blending
    const S = this.state; S.pos.copy(G.pos); S.target.copy(G.target); S.fov = G.fov; S.roll = G.roll; S.focus = G.focus; S.dof = 0; this.look2(S, qa); let lb = 0; this.shotWeight = 0;
    if (this.shot) {
      const sh = this.shot; this.shotT += dt; const T = Math.min(this.shotT, sh.duration); const C = this.cine; C.dof = 0; C.focus = undefined; C.roll = 0; C.fov = 50; sh.eval(T, C); const wi = sh.blendIn ? smoother(0, sh.blendIn, T) : 1, wo = sh.blendOut ? 1 - smoother(sh.duration - sh.blendOut, sh.duration, T) : 1; const w = this.shotWeight = Math.min(wi, wo); this.look2(C, qb); lb = (sh.letterbox ?? 1) * w;
      S.pos.lerpVectors(G.pos, C.pos, w); qa.slerp(qb, w); S.fov = lerp(G.fov, C.fov, w); S.focus = lerp(G.focus!, C.focus ?? C.pos.distanceTo(C.target), w); S.dof = (C.dof ?? 0) * w;
      if (this.shotT >= sh.duration) { const done = this.shotDone; this.shot = null; this.shotDone = null; if (!sh.blendOut) this.cut = true; done?.(); }
    }
    this.letterbox += (lb - this.letterbox) * (this.cut ? 1 : damp(dt, 0.35)); this.focus = S.focus!; this.dof = S.dof!;
    if (this.override) { this.override(S, dt); this.look2(S, qa); this.dof = S.dof ?? 0; this.focus = S.focus ?? 10; }
    if (this.photo.k > 0) this.photoLens(S, qa);
    if (this.veil > 0.002) { this.dof = Math.max(this.dof, this.veil * 1.7); this.focus = lerp(this.focus, 0.25, Math.min(1, this.veil * 2)); }
    // handheld breath + trauma shake (rotational, so the horizon never tears)
    this.trauma = Math.max(0, this.trauma - dt * 1.5); const T2 = this.quiet ? 0 : this.trauma * this.trauma; this.shakeT += dt * (1 + T2 * 16); const breathe = this.photo.k > 0 || this.quiet ? 0 : 0.0016 + 0.0016 * sg; const st = this.shakeT, amp = breathe + T2 * 0.028; qb.setFromEuler(eu.set(noise1(st * 1.1, 1) * amp, noise1(st * 0.9, 2) * amp, noise1(st * 0.8, 3) * amp * 1.3)); qa.multiply(qb);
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
const pr = V(), pu = V(), pp = V(), rx = V(), uy = V(), RAD = Math.PI / 180, TALL = 2.1, NET = 24, net = new Float32Array(NET * NET * 3), /** the point ahead: its radius in half heights, and the height of the band that is looked at */ DISC = 0.18, BAND = 0.13; function calmed() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } } const eu = new THREE.Euler(), qr = new THREE.Quaternion(), ZP = new THREE.Vector3(0, 0, 1);

/** Builds a shot from keyframes with Catmull-Rom motion and eased time. `at` is seconds. */
export interface Key { at: number; pos: [number, number, number]; target: [number, number, number]; fov?: number; roll?: number; focus?: number; dof?: number }
export function keyShot(keys: Key[], o: Partial<CineShot> & { ease?: 'linear' | 'smooth' } = {}): CineShot {
  const P = keys.map(k => new THREE.Vector3(...k.pos)), T = keys.map(k => new THREE.Vector3(...k.target)); const dur = o.duration ?? keys[keys.length - 1].at;
  const cr = (p: THREE.Vector3[], i: number, t: number, out: THREE.Vector3) => { const p1 = p[i], p2 = p[i + 1], p0 = p[Math.max(0, i - 1)], p3 = p[Math.min(p.length - 1, i + 2)]; const dt1 = keys[i + 1].at - keys[i].at, dt0 = Math.max(keys[i].at - keys[Math.max(0, i - 1)].at, 1e-3), dt2 = Math.max(keys[Math.min(p.length - 1, i + 2)].at - keys[i + 1].at, 1e-3); const t2 = t * t, t3 = t2 * t; for (const ax of ['x', 'y', 'z'] as const) { const m1 = i === 0 ? (o.ease === 'smooth' ? 0 : p2[ax] - p1[ax]) : (dt1 * (p2[ax] - p0[ax])) / (dt1 + dt0), m2 = i + 2 >= p.length ? (o.ease === 'smooth' ? 0 : p2[ax] - p1[ax]) : (dt1 * (p3[ax] - p1[ax])) / (dt1 + dt2); out[ax] = (2 * t3 - 3 * t2 + 1) * p1[ax] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[ax] + (t3 - t2) * m2; } };
  return { blendIn: 0, blendOut: 0, letterbox: 1, ...o, duration: dur, eval(t, s) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1].at) i++; const A = keys[i], B = keys[i + 1] ?? A; const u = clamp((t - A.at) / Math.max(B.at - A.at, 1e-4)); if (keys.length === 1) { s.pos.copy(P[0]); s.target.copy(T[0]); } else { cr(P, i, u, s.pos); cr(T, i, u, s.target); } const e = u * u * (3 - 2 * u); s.fov = lerp(A.fov ?? 45, B.fov ?? A.fov ?? 45, e); s.roll = lerp(A.roll ?? 0, B.roll ?? 0, e); if (A.focus !== undefined || B.focus !== undefined) s.focus = lerp(A.focus ?? B.focus!, B.focus ?? A.focus!, e); s.dof = lerp(A.dof ?? 0, B.dof ?? 0, e); } };
}
