import * as THREE from 'three';
import type { Ctx, GroundHit, Realm } from '../core/types';
import { clamp, damp, lerp, smooth, smoother, lookQuat, Spring, TAU } from '../core/math';

export type Mode = 'fly' | 'ride' | 'air' | 'dive';
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const t0 = V(), t1 = V(), t2 = V(), t3 = V(), wish = V(), hv = V();

/**
 * The body of light. One continuous motion model:
 *
 *   ride  board on a surface: suspension, slope gravity, drifting grip, launches off crests
 *   air   between surface and sky: steer with the gaze, look up + forward climbs, dive drops
 *   fly   open space: six directions, momentum, long carves
 *   dive  below a water surface
 *
 * There is no fail state and no hard stop; every surface returns speed.
 */
export class Player {
  readonly pos = V(); readonly vel = V(); readonly prevPos = V(); readonly accel = V();
  readonly quat = new THREE.Quaternion();
  /** smoothed travel direction and body up (before banking) */
  readonly fwd = new THREE.Vector3(0, 0, -1); readonly up = new THREE.Vector3(0, 1, 0);
  mode: Mode = 'fly'; ground: GroundHit | null = null;
  /** metres above ride height; large when nothing is below */
  height = 1e6; speed = 0;
  /** 0 at rest, 1 at cruise, ~2 at full surge */
  speed01 = 0;
  /** smoothed inputs and derived signals for animation, camera, audio */
  surge = 0; carve = 0; thrust = 0; brake = 0; flow = 0; bank = 0; lean = 0; slope = 0;
  airTime = 0; rideTime = 0; lastImpact = 0;
  readonly squash = new Spring(0, 2.6, 0.42);
  /** current trick; `angle` is the eased body rotation to apply */
  trick: { type: 'roll' | 'flip' | 'spin'; dir: number; t: number; dur: number; angle: number } | null = null;
  /** when set, physics is paused and cinematics own the transform */
  frozen = false; visible = true; steerAssist = 0; submerged = false;
  /** visual hover bob, already applied to `body` */
  readonly body = V();
  private bankS = new Spring(0, 1.35, 0.72); private coyote = 0; private jumpBuf = 0; private pulseCd = 0; private lastTurn = 0; private pulseI = 0; private hoverY = 0; private vyGround = 0; private pump = 0; private lastCarveSign = 0; private soar = 0; private brakeIdle = 0;
  constructor(private ctx: Ctx) {}

  teleport(p: THREE.Vector3, yaw: number, speed = 0, pitch = 0) {
    this.pos.copy(p); this.prevPos.copy(p); this.body.copy(p); this.fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize(); this.vel.copy(this.fwd).multiplyScalar(speed); this.up.set(0, 1, 0);
    this.trick = null; this.bankS.x = this.bankS.v = 0; this.bank = 0; this.airTime = 0; this.submerged = false; this.accel.set(0, 0, 0);
    const g = this.ctx.realm?.ground(p) ?? null; this.ground = g; const h = this.ctx.realm?.physics.hover ?? 1; this.mode = !this.ctx.realm || this.ctx.realm.physics.gravity <= 0.01 ? 'fly' : g && p.y - g.y - h < 1.2 ? 'ride' : 'air';
    lookQuat(this.fwd, UP, this.quat); this.publish(0);
  }
  addFlow(x: number) { this.flow = clamp(this.flow + x); }
  impulse(v: THREE.Vector3) { this.vel.add(v); if (this.mode === 'ride' && v.y > 2) this.leave(); }
  /** sing: emits the light pulse everything answers to */
  pulse(quiet = false) {
    const U = this.ctx.U; U.uPulse.value[this.pulseI].set(this.pos.x, this.pos.y, this.pos.z, U.uTime.value); this.pulseI = (this.pulseI + 1) % 4; this.pulseCd = 0.22; this.addFlow(0.04);
    this.ctx.events.emit('pulse', { x: this.pos.x, y: this.pos.y, z: this.pos.z }); if (!quiet) { this.ctx.audio.play('pulse', { pos: this.pos }); this.ctx.input.rumble(0.1, 0.45, 90); }
  }
  doTrick(type: 'roll' | 'flip' | 'spin', dir: number) {
    if (this.trick && this.trick.t < this.trick.dur * 0.62) return; const dur = type === 'roll' ? 0.72 : type === 'flip' ? 0.86 : 0.8; this.trick = { type, dir, t: 0, dur, angle: 0 };
    if (this.mode === 'ride' && type !== 'spin') { this.vel.y += 6.2; this.leave(); }
    if (type === 'roll') this.vel.addScaledVector(this.ctx.rig.right, dir * lerp(7, 24, clamp(this.speed01)));
    this.addFlow(0.08); this.ctx.events.emit('trick', { type, dir }); this.ctx.audio.play('roll', { rate: type === 'flip' ? 0.85 : 1 });
  }
  private leave() { this.mode = 'air'; this.airTime = 0; this.coyote = 0; }

  update(dt: number) {
    const { ctx } = this, r = ctx.realm; if (!r) return; const inp = ctx.input, rig = ctx.rig, P = r.physics;
    this.prevPos.copy(this.pos); const v0 = t3.copy(this.vel);
    if (dt <= 0) return;
    if (this.frozen) { this.speed = this.vel.length(); this.speed01 = this.speed / P.cruise; this.pose(dt); this.publish(dt); return; }
    // --- smoothed intent -------------------------------------------------
    const steer = inp.move.x; const fwdIn = Math.max(0, inp.move.y), back = Math.max(0, -inp.move.y);
    this.carve += (steer - this.carve) * damp(dt, 0.11); this.thrust += (fwdIn - this.thrust) * damp(dt, 0.09); this.brake += (back - this.brake) * damp(dt, 0.08);
    const wantSurge = inp.surge * (fwdIn > 0.05 || inp.device !== 'mouse' ? 1 : 1); const ps = this.surge; this.surge += (wantSurge - this.surge) * damp(dt, wantSurge > this.surge ? 0.16 : 0.5);
    if (ps < 0.35 && this.surge >= 0.35) { ctx.events.emit('surge', { on: true }); ctx.audio.play('surge'); rig.kick(0.55); inp.rumble(0.35, 0.5, 160); } if (ps > 0.3 && this.surge <= 0.3 && wantSurge < 0.1) ctx.events.emit('surge', { on: false });
    this.pulseCd -= dt; if (inp.pulse && this.pulseCd <= 0) this.pulse(); if (inp.trick) this.doTrick(inp.trick.type, inp.trick.dir);
    if (inp.jump) this.jumpBuf = 0.15; this.jumpBuf -= dt; this.coyote -= dt;
    // --- integrate with sub-steps so surges never tunnel ---------------------
    const n = clamp(Math.ceil((this.vel.length() * dt) / 1.6), 1, 6), h = dt / n; for (let i = 0; i < n; i++) this.step(h, r, steer, inp.rise);
    this.home(dt, r);
    this.speed = this.vel.length(); this.speed01 = this.speed / P.cruise;
    this.accel.copy(this.vel).sub(v0).divideScalar(dt);
    // --- flow ---------------------------------------------------------------
    const cs = Math.sign(Math.abs(this.carve) > 0.45 ? this.carve : 0); if (cs && cs !== this.lastCarveSign) { if (this.pump > 0.25 && this.pump < 1.6 && this.speed > 8) { this.addFlow(0.05); if (this.mode === 'ride') this.vel.multiplyScalar(1.035); } this.pump = 0; this.lastCarveSign = cs; } this.pump += dt;
    const low = this.mode === 'air' && this.height < 5 && this.speed01 > 0.8 ? 0.16 : 0; const goal = clamp(0.62 * smooth(0.1, 1.5, this.speed01) + 0.14 * Math.abs(this.carve) * clamp(this.speed01) + low + (this.trick ? 0.12 : 0)); this.flow += (goal - this.flow) * damp(dt, goal > this.flow ? 2.2 : 6.5);
    this.pose(dt); this.publish(dt);
  }

  private step(dt: number, r: Realm, steer: number, rise: number) {
    const P = r.physics, rig = this.ctx.rig, g = P.gravity, vel = this.vel, pos = this.pos; const dive = P as any;
    let gr = this.submerged ? null : r.ground(pos); if (gr) gr.n.normalize(); this.ground = gr; const h = gr ? pos.y - gr.y - P.hover : 1e6; this.height = h;
    // water: hold dive to slip under, surface again with a breach
    if (dive.water !== undefined) {
      if (!this.submerged && gr?.kind === 'water' && rise < -0.5 && h < 1.5) { this.submerged = true; this.mode = 'dive'; vel.y = Math.min(vel.y, -7 - this.speed * 0.12); this.ctx.audio.play('plunge', { pos }); this.ctx.events.emit('land', { speed: 14, kind: 'water' }); }
      else if (this.submerged && pos.y > dive.water + 0.2) { this.submerged = false; this.mode = 'air'; this.airTime = 0; vel.y = Math.max(vel.y, 4) * 1.18 + 2.5; this.ctx.audio.play('ripple', { pos }); this.addFlow(0.12); this.ctx.rig.kick(0.3); }
    }
    const surgeK = this.surge, top = lerp(P.cruise, P.surge, surgeK) * (this.submerged ? 0.62 : 1) * (1 + 0.08 * this.flow);

    if (this.mode === 'ride' && gr && g > 0.01) {
      // ---- surface riding ------------------------------------------------
      const N = gr.n; this.airTime = 0; this.coyote = 0.13; this.rideTime += dt;
      const need = -(N.x * vel.x + N.z * vel.z) / Math.max(N.y, 0.2); // vertical speed that would follow the surface
      const vy0 = vel.y;
      if ((h > 0.55 || (h > 0.28 && vy0 - need > 1.4)) && this.speed > P.cruise * 0.3) { this.leave(); this.addFlow(0.03); }
      else {
        // tangent frame
        hv.copy(rig.flatGaze); hv.addScaledVector(N, -hv.dot(N)); if (hv.lengthSq() < 1e-6) hv.copy(this.fwd); hv.normalize();
        const vn = vel.dot(N); vel.addScaledVector(N, -vn); const sp = vel.length(); this.slope = N.y;
        // gravity along the slope: full downhill, forgiving uphill
        t0.set(0, -g, 0).addScaledVector(N, g * N.y); const down = t0.dot(vel) >= 0; vel.addScaledVector(t0, dt * (down ? 1.15 : 0.5) * (sp < 1.5 && this.thrust < 0.1 ? smooth(0.04, 0.2, 1 - N.y) : 1));
        // carving grip: bleed sideways speed into forward speed, looser when surging
        const f = vel.dot(hv); t1.copy(vel).addScaledVector(hv, -f); const lat = t1.length(); const grip = damp(dt, lerp(0.2, 0.52, surgeK) * lerp(1, 1.5, clamp(sp / P.surge))); const steerable = this.thrust > 0.05 || Math.abs(steer) > 0.05 || sp < 2 ? 1 : 0.35;
        if (lat > 1e-4) { vel.addScaledVector(t1, -grip * steerable); vel.addScaledVector(hv, lat * grip * steerable * 0.82 * Math.sign(f || 1)); }
        // engine
        const s1 = vel.length(); if (this.thrust > 0.02) { const goal = top * this.thrust; if (s1 < goal) vel.addScaledVector(hv, (goal - s1) * damp(dt, lerp(0.85, 0.6, surgeK))); else vel.multiplyScalar(1 - damp(dt, 6.5) * (1 - goal / Math.max(s1, 1e-3))); }
        else vel.multiplyScalar(1 - damp(dt, sp > 4 ? 5.5 : 1.3));
        if (this.brake > 0.02) vel.multiplyScalar(1 - damp(dt, 0.5) * this.brake);
        // suspension: spring towards the surface, but never pulled down faster than gravity could
        const vyT = need - h * (h > 0 ? 7 : 20); if (vyT < vy0) vel.y = Math.max(vyT, vy0 - g * 1.7 * dt); else vel.y = vy0 + (vyT - vy0) * damp(dt, 0.028); if (h < -0.08) pos.y += (-h - 0.08) * damp(dt, 0.035);
        this.vyGround = need;
        if (this.jumpBuf > 0) this.jump(N);
        // looking up while pushing forward lifts off by itself: one-thumb take off
        if (this.thrust > 0.6 && rig.pitch > 0.34 && sp > P.cruise * 0.35) { this.leave(); vel.y += 3.2; }
      }
      this.up.lerp(N, damp(dt, 0.09)).normalize();
    } else {
      // ---- flight ----------------------------------------------------------
      this.airTime += dt; this.rideTime = 0; const space = g <= 0.01; const water = this.submerged; if (space) this.mode = 'fly'; else if (water) this.mode = 'dive'; else if (this.mode !== 'air') this.mode = 'air';
      if (!space && !water && this.jumpBuf > 0) { if (this.coyote > 0) this.jump(gr?.n ?? UP); else if (this.airTime > 0.12) { vel.y = Math.max(vel.y, 0) + 7.5; vel.addScaledVector(this.fwd, 4); this.jumpBuf = 0; this.ctx.audio.play('jump', { rate: 1.2 }); this.squash.v += 5; this.addFlow(0.03); } }
      wish.set(0, 0, 0); if (this.thrust > 0.01) wish.addScaledVector(rig.gaze, this.thrust); wish.addScaledVector(rig.right, steer * (this.thrust > 0.1 ? 0.34 : 0.8)); wish.addScaledVector(UP, rise * (space || water ? 0.8 : 0.35)); const wl = Math.min(1, wish.length()); const sp = vel.length();
      if (wl > 0.02) {
        wish.normalize(); const goal = top * wl; const tau = space ? lerp(0.95, 0.62, surgeK) : lerp(1.15, 0.7, surgeK);
        // turn: rotate momentum towards intent, tighter when slow, longer lines when fast
        const turn = damp(dt, lerp(0.16, 0.5, smooth(0.2, 1.6, sp / P.cruise)) * lerp(1, 0.75, Math.abs(steer))); t0.copy(vel); if (sp > 0.5) { t0.divideScalar(sp).lerp(wish, turn).normalize().multiplyScalar(sp * lerp(1, 0.997, turn)); vel.copy(t0); }
        const along = vel.dot(wish); if (along < goal) vel.addScaledVector(wish, (goal - along) * damp(dt, tau)); else if (sp > goal) vel.multiplyScalar(1 - damp(dt, space ? 4.2 : 5) * (1 - goal / sp));
      } else vel.multiplyScalar(1 - damp(dt, space ? 6.5 : water ? 1.6 : 4.5));
      if (this.brake > 0.02) vel.multiplyScalar(1 - damp(dt, 0.42) * this.brake);
      this.soar += ((this.thrust > 0.1 ? 1 : 0) - this.soar) * damp(dt, 0.25);
      if (!space) { const lift = clamp(this.soar * smooth(0.12, 0.55, sp / P.cruise)); const ge = water ? -0.6 : g * lerp(0.82, 0.1, lift); vel.y -= ge * dt; if (rise > 0) vel.y += rise * (water ? 14 : 17) * dt; if (rise < 0) vel.y += rise * (water ? 12 : 30) * dt; if (!water && vel.y < -58) vel.y += (-58 - vel.y) * damp(dt, 0.4); }
      else if (rise) vel.y += rise * 16 * dt * (1 - wl * 0.6);
      this.up.lerp(UP, damp(dt, 0.35)).normalize();
      // touch down
      if (gr && h < 0.02 && (vel.dot(gr.n) < 0.5 || h < -0.3) && !water && (g > 0.01 || h < 0)) this.touch(gr, P.cruise);
    }
    pos.addScaledVector(vel, dt);
    if (r.collide(pos, 0.75, t0.set(0, 0, 0))) { pos.add(t0); const l = t0.length(); if (l > 1e-5) { t0.divideScalar(l); const into = vel.dot(t0); if (into < 0) { const e = -into; vel.addScaledVector(t0, e * 1.12); if (e > 9) { this.ctx.rig.kick(clamp(e / 60, 0.1, 0.7)); this.ctx.audio.play('impact', { gain: clamp(e / 50) }); this.squash.v -= clamp(e * 0.12, 0, 5); } } } }
  }
  private jump(n: THREE.Vector3) { this.vel.addScaledVector(n, 4.2).addScaledVector(UP, 5.4 + this.speed * 0.035); this.jumpBuf = 0; this.leave(); this.squash.v += 7; this.addFlow(0.02); this.ctx.audio.play('jump'); this.ctx.events.emit('jump', {}); this.ctx.input.rumble(0.1, 0.3, 60); }
  private touch(gr: GroundHit, cruise: number) {
    const v = this.vel, vn = -v.dot(gr.n), sp = v.length(); v.addScaledVector(gr.n, Math.max(0, vn)); const smoothK = 1 - clamp(vn / Math.max(sp, 6)); // 1 = perfectly along the slope
    if (sp > 6) { const keep = v.length(); v.multiplyScalar(clamp((keep + vn * 0.35 * smoothK) / Math.max(keep, 1e-3), 1, 1.18)); }
    const long = this.airTime; this.mode = 'ride'; this.lastImpact = vn; this.squash.v -= clamp(vn * 0.42, 0.5, 9); if (this.pos.y < gr.y + 0.1) this.pos.y = gr.y + 0.1;
    if (long > 0.25) { this.ctx.events.emit('land', { speed: vn, kind: gr.kind }); this.ctx.audio.play('land', { gain: clamp(vn / 22, 0.15, 1) }); this.ctx.rig.dip(vn); if (vn > 12) this.ctx.rig.kick(clamp(vn / 90, 0, 0.5)); if (smoothK > 0.72 && long > 0.7) this.addFlow(0.12); if (this.trick) { this.ctx.events.emit('trickLanded', {}); this.addFlow(0.1); } this.ctx.input.rumble(clamp(vn / 30), 0.3, 120); }
    this.airTime = 0; if (this.jumpBuf > 0) this.jump(gr.n);
  }
  /** the current that carries you home at the edge of the world */
  private home(dt: number, r: Realm) {
    const P = r.physics; t0.copy(this.pos).sub(P.center); const space = P.gravity <= 0.01; if (!space) t0.y = 0; const d = t0.length(); const k = smooth(P.radius * 0.86, P.radius * 1.04, d);
    if (k > 0) { t0.divideScalar(d); const out = this.vel.dot(t0); if (out > 0) this.vel.addScaledVector(t0, -out * damp(dt, lerp(3, 0.35, k))); t1.crossVectors(this.ctx.rig.gaze, t0); const yawTo = Math.atan2(t0.x, t0.z); let dy = yawTo - this.ctx.rig.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.ctx.rig.yaw += dy * damp(dt, lerp(4, 1.1, k)) * clamp(this.speed01 + 0.2); this.vel.addScaledVector(t0, -k * P.cruise * 0.9 * dt); }
    const c = smooth(P.ceiling * 0.9, P.ceiling * 1.02, this.pos.y); if (c > 0 && this.vel.y > 0) this.vel.y -= this.vel.y * damp(dt, lerp(2, 0.2, c));
  }
  private pose(dt: number) {
    const sp = this.vel.length(); const rig = this.ctx.rig; if (sp > 0.8) { t0.copy(this.vel).divideScalar(sp); const k = smooth(0.8, 5, sp); t1.copy(this.fwd); this.fwd.lerp(t0, damp(dt, this.mode === 'ride' ? 0.06 : 0.085) * k).normalize(); // signed yaw rate -> centripetal lean
      const yr = Math.asin(clamp(t1.x * this.fwd.z - t1.z * this.fwd.x, -1, 1)) / Math.max(dt, 1e-4); this.lastTurn += (yr - this.lastTurn) * damp(dt, 0.1); } else { t0.copy(rig.flatGaze); this.fwd.lerp(t0, damp(dt, 0.5) * (this.ctx.input.idle < 3 ? 1 : 0.1)).normalize(); this.lastTurn *= 1 - damp(dt, 0.1); }
    const lean = Math.atan2(this.lastTurn * Math.min(sp, 60) * 0.62, 9.8) * 0.85 + this.carve * 0.34 * clamp(this.speed01 + 0.25); this.bank = this.bankS.step(clamp(lean, -1.15, 1.15), dt); this.lean = this.bank;
    let roll = this.bank, flip = 0, spin = 0; const T = this.trick; if (T) { T.t += dt; const u = clamp(T.t / T.dur); const e = u < 0.12 ? -0.05 * Math.sin((u / 0.12) * Math.PI) : smoother(0, 1, (u - 0.12) / 0.88); T.angle = e * TAU * T.dir; if (T.type === 'roll') roll += T.angle; else if (T.type === 'flip') flip = -T.angle; else spin = -T.angle; if (u >= 1) this.trick = null; }
    lookQuat(this.fwd, this.up, _q); _r.setFromAxisAngle(_z, roll); _q.multiply(_r); if (flip) _q.multiply(_r.setFromAxisAngle(_x, flip)); if (spin) _q.multiply(_r.setFromAxisAngle(_y, spin)); this.quat.copy(_q); this.squash.step(0, dt);
    const t = this.ctx.time, idle = 1 - smooth(1, 14, sp); this.hoverY = (Math.sin(t * 1.35) * 0.07 + Math.sin(t * 0.83 + 1) * 0.04) * idle + Math.sin(t * 2.1) * 0.012; this.body.copy(this.pos).addScaledVector(this.up, this.hoverY + this.squash.x * 0.12);
  }
  private publish(_dt: number) { const U = this.ctx.U; U.uPlayer.value.copy(this.pos); U.uPlayerVel.value.copy(this.vel); U.uFlow.value = this.flow; }
}
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, -1);
void t2; void UP;
