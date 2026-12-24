import * as THREE from 'three';
import type { Ctx, GroundHit, Realm } from '../core/types';
import { clamp, damp, lerp, smooth, smoother, lookQuat, Spring, TAU } from '../core/math';

export type Mode = 'fly' | 'ride' | 'air' | 'dive';
const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3();
const v0 = V(), t0 = V(), t1 = V(), N = V(), vt = V(), dir = V(), aim = V(), cr = V(), push = V(), old = V();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The body of light. One continuous motion model, no switches that can be felt:
 *
 *   heading   a speed and a direction. The hand turns the direction, the engine changes the speed; neither eats the other,
 *             so a carve never costs momentum
 *   surface   `contact` fades with the distance to it. Near it a suspension carries the board and slopes push; a crest that
 *             falls away faster than the board can follow lets it go, softly
 *   air       level gaze: a long, forgiving arc back to the ground. Look up and push: climb. Press: stoop, and take the speed along
 *   open      space and water: the same model with the gaze's pitch in full command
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
  /** 0 in the air .. 1 on a surface, and how hard that surface pushes back (in g, smoothed) */
  contact = 0; load = 0;
  readonly squash = new Spring(0, 2.6, 0.42);
  /** current trick; `angle` is the eased body rotation to apply */
  trick: { type: 'roll' | 'flip' | 'spin'; dir: number; t: number; dur: number; angle: number } | null = null;
  /** when set, physics is paused and cinematics own the transform */
  frozen = false; visible = true; steerAssist = 0; submerged = false;
  /** visual hover bob, already applied to `body` */
  readonly body = V();
  private bankS = new Spring(0, 2.55, 0.8); private nod = new Spring(0, 2.4, 0.62); private coyote = 0; private jumpBuf = 0; private pulseCd = 0; private lastTurn = 0; private pulseI = 0; private hoverY = 0; private pump = 0; private lastCarveSign = 0; private hops = 0;
  private hand = 0; private steer = 0; private cv = 0; private lock = 0; private T = 0; private B = 0; private yawSeen = 0; private yawAdd = 0; private gift = 0; private boost = 0; private rev = 0; private dodge = V(); private wallN = V(); private wallK = 0; private wallDir = V(); private jam = 0; private aid = 1; private aidT = 0; private surgeTo = 0; private held = 0; private bend = 0; private bent = 0; private pB = 0; private pT = 0; private pS = 0;
  constructor(private ctx: Ctx) {}

  teleport(p: THREE.Vector3, yaw: number, speed = 0, pitch = 0) {
    this.pos.copy(p); this.prevPos.copy(p); this.body.copy(p); this.fwd.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)).normalize(); this.vel.copy(this.fwd).multiplyScalar(speed); this.up.set(0, 1, 0);
    this.trick = null; this.bankS.x = this.bankS.v = 0; this.nod.x = this.nod.v = 0; this.bank = 0; this.airTime = 0; this.submerged = false; this.accel.set(0, 0, 0); this.gift = this.boost = this.rev = this.wallK = this.jam = this.bend = this.bent = this.held = 0; this.dodge.set(0, 0, 0); this.load = 0; this.aid = 1; this.speed = speed; this.yawSeen = this.ctx.rig?.yaw ?? yaw;
    const r = this.ctx.realm, g = r?.ground(p) ?? null; this.ground = g; const h = r?.physics.hover ?? 1; this.height = g ? p.y - g.y - h : 1e6; this.mode = !r || r.physics.gravity <= 0.01 ? 'fly' : g && this.height < 1.2 ? 'ride' : 'air'; this.speed01 = r ? speed / r.physics.cruise : 0;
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
    if (!this.frozen) { if (type !== 'spin' && this.mode === 'ride') { this.vel.y += 5.6; this.leave(); } else if (type === 'flip' && this.mode === 'air') this.vel.y = Math.max(this.vel.y, 0) + 2.5; if (type === 'roll') this.dodge.copy(this.ctx.rig.right).multiplyScalar(dir * lerp(9, 19, clamp(this.speed01 * 0.6))); }
    this.addFlow(0.08); this.ctx.events.emit('trick', { type, dir }); this.ctx.audio.play('roll', { rate: type === 'flip' ? 0.85 : 1 });
  }
  private leave() { this.mode = 'air'; this.airTime = 0; this.hops = 0; this.aidT = 0; this.aid = 1; }

  /**
   * The hand becomes a turn. Called by the lens before anything moves: advances `carve` and returns how far the view
   * turns this frame, integrated exactly, so that 30 and 144 frames per second carve the same line.
   */
  turn(dt: number) {
    const r = this.ctx.realm, m = this.ctx.input.move, l = Math.min(1, Math.hypot(m.x, m.y)); if (!r || this.frozen) return 0; this.hand = l > 0.001 ? clamp((m.x / l) * 1.25, -1, 1) * l : 0;
    const w = 9.6, e = Math.exp(-w * dt), A = this.carve - this.hand, B = this.cv + w * A, was = this.carve; this.carve = this.hand + (A + B * dt) * e; this.cv = (B - w * (A + B * dt)) * e; const area = this.hand * dt + (A * (1 - e)) / w + (B * (1 - e * (1 + w * dt))) / (w * w); void was;
    // a carve that is held digs in
    this.lock += ((Math.abs(this.hand) > 0.6 && Math.sign(this.hand) === Math.sign(this.carve) ? 1 : 0) - this.lock) * damp(dt, 0.8); const s = this.speed01, gate = smooth(0, 0.25, s + this.thrust);
    if (r.id === 'eye') return -this.carve * lerp(1.5, 0.92, clamp(s * 0.6)) * dt * gate; // the way through the Eye takes exactly this turn back
    return -area * (0.5 + 1.8 / (1 + 1.55 * s)) * (1 + 0.24 * this.lock + 0.5 * this.brake) * gate;
  }

  update(dt: number) {
    const { ctx } = this, r = ctx.realm; if (!r) return; const inp = ctx.input, rig = ctx.rig, P = r.physics;
    this.prevPos.copy(this.pos); old.copy(this.vel); if (dt <= 0) return;
    if (this.frozen) { this.speed = this.vel.length(); this.speed01 = this.speed / P.cruise; this.yawSeen = rig.yaw; this.gift = this.boost = 0; this.pose(dt); this.publish(dt); return; }
    // --- what the hands want: forward and sideways both mean go, only straight back means stop ----------------
    const m = inp.move, l = Math.min(1, Math.hypot(m.x, m.y)), a = l > 0.001 ? m.y / Math.hypot(m.x, m.y) : 0; this.T = l * smooth(-0.75, -0.25, a); this.B = l * smooth(-0.3, -0.85, a);
    const ps = this.surge;
    // the body answers in the frame the key goes down: nose up for go, down for stop
    this.nod.v += (this.T - this.pT) * 2.7 - (this.B - this.pB) * 3.4 + Math.max(0, inp.surge - this.pS) * 2.2; if (inp.surge > this.pS && this.T > 0.02) this.boost += (inp.surge - this.pS) * 0.13 * (P.surge - P.cruise) * clamp(1.6 - this.speed / P.surge, 0, 1); this.pT = this.T; this.pB = this.B; this.pS = inp.surge;
    const n = clamp(Math.ceil(dt * 120 - 1e-4), 1, 10), h = dt / n; { let q = this.surge; for (let i = 0; i < n; i++) q += (inp.surge - q) * damp(h, inp.surge > q ? 0.1 : 0.45); this.surgeTo = q; }
    if (ps < 0.35 && this.surgeTo >= 0.35) { ctx.events.emit('surge', { on: true }); ctx.audio.play('surge'); rig.kick(0.42); rig.punch(0.55); inp.rumble(0.35, 0.5, 160); } if (ps > 0.3 && this.surgeTo <= 0.3 && inp.surge < 0.1) ctx.events.emit('surge', { on: false });
    this.pulseCd -= dt; if (inp.pulse && this.pulseCd <= 0) this.pulse(); if (inp.trick) this.doTrick(inp.trick.type, inp.trick.dir); if (inp.jump) this.jumpBuf = 0.18;
    // --- 120 steps per second, whatever the screen does; the view's turn is spread over them -------------------
    const turned = wrap(rig.yaw - this.yawSeen), y0 = this.yawSeen; this.yawAdd = 0; for (let i = 0; i < n; i++) this.step(h, r, y0 + (turned * (i + 0.5)) / n + this.yawAdd, inp.rise);
    if (this.yawAdd) { rig.yaw += this.yawAdd; rig.axes(); } this.yawSeen = rig.yaw; if (!Number.isFinite(this.pos.x + this.pos.y + this.pos.z + this.vel.x + this.vel.y + this.vel.z)) { this.pos.copy(this.prevPos); this.vel.copy(ZERO); }
    this.speed = this.vel.length(); this.speed01 = this.speed / P.cruise; this.accel.copy(this.vel).sub(old).divideScalar(dt);
    // --- flow ---------------------------------------------------------------------------------------------------
    const cs = Math.sign(Math.abs(this.carve) > 0.45 ? this.carve : 0); if (cs && cs !== this.lastCarveSign) { if (this.pump > 0.25 && this.pump < 1.7 && this.speed > 8) { this.addFlow(0.05); if (this.mode === 'ride') this.gift += Math.min(0.035 * this.speed, 2); } this.pump = 0; this.lastCarveSign = cs; } this.pump += dt;
    const low = this.mode === 'air' && this.height < 5 && this.speed01 > 0.8 ? 0.16 : 0; const goal = clamp(0.62 * smooth(0.1, 1.5, this.speed01) + 0.14 * Math.abs(this.carve) * clamp(this.speed01) + low + (this.trick ? 0.12 : 0)); this.flow += (goal - this.flow) * damp(dt, goal > this.flow ? 2.2 : 6.5);
    this.pose(dt); this.publish(dt);
  }

  private step(dt: number, r: Realm, yaw: number, rise: number) {
    { const sg = this.ctx.input.surge; this.thrust += (this.T - this.thrust) * damp(dt, 0.05); this.brake += (this.B - this.brake) * damp(dt, 0.05); this.steer += (this.hand - this.steer) * damp(dt, 0.04); this.surge += (sg - this.surge) * damp(dt, sg > this.surge ? 0.1 : 0.45); }
    const P = r.physics, g = P.gravity, { vel, pos, ctx } = this, rig = ctx.rig, water = (P as any).water as number | undefined, heavy = smooth(0.2, 7, g), up = Math.max(0, rise), press = Math.max(0, -rise);
    const gr = this.submerged ? null : r.ground(pos); if (gr) gr.n.normalize(); this.ground = gr; const h = gr ? pos.y - gr.y - P.hover : 1e6; this.height = h; if (this.jumpBuf > 0) this.jumpBuf -= dt; this.coyote -= dt; this.wallK *= Math.exp(-dt / 0.32); this.held = Math.max(0, this.held - dt * 0.5);
    // --- under water and out again: pressing slips below, and what goes down comes up
    if (water !== undefined) {
      if (!this.submerged && gr?.kind === 'water' && h < 0.9 && (press > 0.5 || (vel.y < -17 && rig.pitch < -0.35))) { this.submerged = true; this.mode = 'dive'; vel.y = Math.min(vel.y * 0.8, -7 - this.speed * 0.12); ctx.audio.play('plunge', { pos }); ctx.events.emit('land', { speed: 14, kind: 'water' }); }
      else if (this.submerged && pos.y > water + 0.2 && vel.y > 0) { this.submerged = false; this.mode = 'air'; this.airTime = 0; this.aid = 1; vel.y = Math.max(vel.y, 4) * 0.9 + 1.4; ctx.audio.play('ripple', { pos }); this.addFlow(0.12); rig.kick(0.2); }
    }
    const wet = this.submerged, c = gr && !wet ? (1 - smooth(0.12, 1.1, h)) * heavy : 0; this.contact = c; if (c > 0) N.copy(UP).lerp(gr!.n, c).normalize(); else N.copy(UP);
    // --- speed and direction, in the plane of the surface
    let vn = vel.dot(N); vt.copy(vel).addScaledVector(N, -vn); let s = vt.length(); const s01 = s / P.cruise;
    aim.set(-Math.sin(yaw), 0, -Math.cos(yaw)); if (Math.abs(this.steer) > 1e-3) { const q = -this.steer * lerp(0.24, 0.13, clamp(s01 * 0.5)), C = Math.cos(q), S = Math.sin(q), x = aim.x; aim.x = x * C + aim.z * S; aim.z = -x * S + aim.z * C; }
    if (this.wallK > 0.02) { const into = aim.dot(this.wallN); if (into < 0.05) { t0.copy(aim).addScaledVector(this.wallN, -into + 0.08); if (t0.lengthSq() < 0.16) t0.addScaledVector(this.wallDir, 0.8); t0.y = 0; aim.lerp(t0.normalize(), clamp(this.wallK * 1.5)); const q = clamp(wrap(Math.atan2(-t0.x, -t0.z) - yaw), -1, 1); this.bend += clamp(q * 2.4, -1.4, 1.4) * this.wallK * smooth(0.06, 0.3, this.held) * this.T; } }
    aim.addScaledVector(N, -aim.dot(N)); if (aim.lengthSq() < 1e-5) aim.copy(this.fwd).addScaledVector(N, -this.fwd.dot(N)); aim.normalize(); if (s > 0.25) dir.copy(vt).divideScalar(s); else dir.copy(aim);
    const T = this.thrust, B = this.brake, free = 1 - heavy, will = Math.min(1, Math.max(T, Math.abs(this.steer), free * Math.abs(rise)) * 1.6), q = 0.2 + 0.8 * will; const back = B > 0.3 && (s < 1.6 || this.rev > 0.5) && T < 0.2; this.rev = back ? 1 : 0;
    if (back) { const go = 0.2 * P.cruise * B, k = damp(dt, 0.4); vt.addScaledVector(aim, -0).lerp(t0.copy(aim).multiplyScalar(-go), k); s = vt.length(); if (s > 1e-4) dir.copy(vt).divideScalar(s); }
    else {
      const err = Math.atan2(cr.crossVectors(dir, aim).dot(N), dir.dot(aim)), rate = (0.72 + 2.7 / (1 + 1.1 * s01)) * lerp(0.86, 1, c) * (1 + 0.9 * B) + 9 * (1 - smooth(0.8, 6, s)), dq = clamp(err * damp(dt, 0.1), -rate * dt, rate * dt) * q; if (dq) dir.applyAxisAngle(N, dq); s *= 1 - Math.abs(dq) * 0.13 * smooth(0.4, 1.3, Math.abs(err)); // only a hard slide costs a little
    }
    const room = P.ceiling - pos.y, lid = room > 80 ? 1e9 : room * (room > 0 ? 0.9 : 0.5);
    // --- how much the gaze's pitch commands: all of it in the open, near a surface only when it is meant
    const climb = heavy * T * smooth(0.15, 0.42, rig.pitch), stoop = heavy * (1 - c) * T * smooth(0.32, 0.8, -rig.pitch), kp = wet ? 1 : Math.max(free, climb, stoop); let S = Math.hypot(s, kp * vn), f = Math.atan2(vn, Math.max(s, 1e-6));
    const top = lerp(P.cruise, P.surge, this.surge) * (wet ? 0.66 : 1) * (1 + 0.08 * this.flow), go = Math.max(T, (free || wet ? 1 : 0) * Math.abs(rise) * 0.6);
    if (kp > 0) { let want = go > T + 0.05 ? Math.sign(rise) * 1.35 : clamp(rig.pitch + rise * (wet ? 0.75 : 0.6 * free) + (wet ? 0.62 * (1 - press) * smooth(-0.5, -0.15, rig.pitch) : 0), -1.45, 1.45); if (lid < 1e8) want = Math.min(want, Math.asin(clamp(lid / Math.max(S, 1), -0.5, 1))); if (S < 0.6 && go > 0.02) f = want; else f += clamp((want - f) * damp(dt, 0.12), -2.3 * dt, 2.3 * dt) * kp * (go > T ? 1 : q); }
    // --- the engine: strong at first, gentle towards its goal; above it speed fades slowly, because it was earned
    const S0 = S; if (go > 0.02 && !back) { const goal = Math.max(top * go, 0.5), tau = lerp(0.62, 1.12, this.surge) * lerp(1.35, 1, Math.max(c, free)); if (S < goal) S = goal * Math.tanh(Math.atanh(Math.min(S / goal, 0.9999)) + dt / tau); else S = goal + (S - goal) * Math.exp(-dt / lerp(4.4, 5.2, c)); }
    else if (!back) { S *= Math.exp(-dt / (wet ? 1.8 : free > 0.5 ? 6.5 : lerp(7, 5.5, c))); if (c > 0.5 && S < 1.3 && Math.abs(this.hand) < 0.05 && N.y > 0.86) S *= Math.exp(-dt / 0.16); }
    if (B > 0.01 && !back) S *= Math.exp((-dt * B) / 0.5); for (const k of ['gift', 'boost'] as const) if (this[k] > 1e-3) { const add = this[k] * damp(dt, k === 'gift' ? 0.16 : 0.06); this[k] -= add; S += add; }
    if (kp > 0) { const k = S / Math.max(S0, 1e-4); if (S0 < 0.6) { s = S * Math.cos(f); vn = lerp(vn, S * Math.sin(f), kp); } else { const s1 = S * Math.cos(f), n1 = S * Math.sin(f); s = lerp(s * k, s1, kp); vn = lerp(vn, n1, kp); } } else s = S;
    vel.copy(dir).multiplyScalar(s);
    // --- slopes push down more than they hold back; whoever presses on the way down is paid for it
    if (c > 0) { const rest = T < 0.02 && B < 0.02 && s < 1.5 && gr!.n.y > 0.86 && Math.abs(this.hand) < 0.05; if (!rest) { t0.set(0, -g, 0).addScaledVector(N, g * N.y); const along = t0.dot(dir), k = along > 0 ? lerp(1, 1.22, T) + 2 * press : lerp(1, 0.45, T) + 0.45 * press; vel.addScaledVector(dir, along * k * c * dt); vel.addScaledVector(t0.addScaledVector(dir, -along), lerp(0.9, 0.16, will) * c * dt); } }
    // --- up and down: gravity, suspension, wings
    const hang = 1 - 0.3 * Math.exp(-(vn * vn) / 9) * (1 - c), tall = 1 + (1 - c) * (0.95 * smooth(1.3, 2.5, s01) + 0.7 * smooth(3, 15, h < 1e5 ? h : 0) + 1.1 * smooth(8, 20, vn) * smooth(1.6, 0.5, s01)), fall = lerp(0.95, 0.57, T) * hang * tall * lerp(this.aid, 1, c) + 1.75 * press + 0.45 * stoop; let G = g * (wet ? -0.34 * (1 - press) : fall * (1 - 0.9 * Math.max(climb, up))); if (free > 0.99 && !wet) G = 0;
    let an = -G * N.y; if (up > 0 && !wet && heavy > 0) an += heavy * up * clamp((Math.min(0.3 * P.cruise + 2.5, lid) - vn) / 0.3, 0, 26); if (climb > 0 && c > 0) an += climb * 14 * c; const loose = an;
    if (c > 0) { const d = h * gr!.n.y, w = d < 0 ? 25 * (1 + 1.4 * clamp(-d / 0.35, 0, 1)) : 15, z = d < 0 ? 0.82 : 0.95; let as = -w * w * d - 2 * z * w * vn; if (d > 0.05 && as > 22) as = 22; an = Math.max(as, an); }
    vn += an * dt; if (heavy > 0 && c < 0.01 && vn < -54) vn = -54; this.load += ((c > 0 ? (an - loose) / Math.max(g, 1) : 0) - this.load) * damp(dt, 0.1); vel.addScaledVector(N, vn);
    // --- the edge of the world bends the way home, its ceiling levels the flight
    this.home(dt, P, free);
    pos.addScaledVector(vel, dt); if (this.dodge.lengthSq() > 0.01) { pos.addScaledVector(this.dodge, dt); this.dodge.multiplyScalar(Math.exp(-dt / 0.22)); }
    if (gr && !wet && heavy > 0) { const deep = -(P.hover * 0.8) - h; if (deep > 0) pos.y += deep * damp(dt, 0.03); } else if (gr && free > 0.5 && h < 0) { pos.y -= h * damp(dt, 0.05); const into = vel.dot(gr.n); if (into < 0) vel.addScaledVector(gr.n, -into); }
    this.walls(dt, r); this.bent += (this.bend - this.bent) * damp(dt, 0.16); this.bend = 0; if (Math.abs(this.bent) > 1e-4) this.yawAdd += this.bent * dt;
    // --- names for what is happening: nothing above depends on them
    if (heavy <= 0.01) { this.mode = 'fly'; this.airTime += dt; this.rideTime = 0; }
    else if (wet) { this.mode = 'dive'; this.airTime += dt; this.rideTime = 0; }
    else if (this.mode === 'ride') { this.rideTime += dt; this.airTime = 0; this.coyote = 0.16; this.slope = gr ? gr.n.y : 1; if (this.jumpBuf > 0 && c > 0.3) this.jump(gr!.n); else if (!gr || h > 0.42 || (h > 0.16 && vn > 1.7)) { this.leave(); this.addFlow(0.03); } }
    else { this.mode = 'air'; this.airTime += dt; this.rideTime = 0; if (this.jumpBuf > 0) { if (this.coyote > 0) this.jump(gr && h < 2 ? gr.n : UP); else if (this.airTime > 0.14 && h > 0.5) this.hop(); } if (gr && h < 0.06 && vel.dot(gr.n) < 0.4) this.touch(gr); else if (this.airTime > 0.1) this.guide(dt, r, G); }
    this.up.lerp(N, damp(dt, c > 0.5 ? 0.09 : 0.3)).normalize();
  }
  /** a leap takes the slope and the spring of the board along */
  private jump(n: THREE.Vector3) { const k = clamp(this.load * 0.5); this.vel.addScaledVector(n, 2.4 + 1.2 * k); this.vel.y += 5.7 + Math.min(this.speed * 0.03, 2) + 1.8 * k - Math.min(0, this.vel.y) * 0.6; this.jumpBuf = 0; this.coyote = 0; this.leave(); this.squash.v += 7; this.nod.v += 0.9; this.addFlow(0.02); this.ctx.audio.play('jump'); this.ctx.events.emit('jump', {}); this.ctx.input.rumble(0.1, 0.3, 60); }
  /** and in the air one more beat of the wings, each a little weaker */
  private hop() { const k = 1 / (1 + 0.35 * this.hops++); this.vel.y = Math.max(this.vel.y, 0) * 0.6 + 6.8 * k; this.gift += 2 * k; this.jumpBuf = 0; this.ctx.audio.play('jump', { rate: 1.2 }); this.squash.v += 5; this.nod.v += 0.6; this.addFlow(0.03); this.ctx.events.emit('jump', {}); this.aidT = 0; }
  /** landing: what falls along the slope runs on as speed */
  private touch(gr: GroundHit) {
    const v = this.vel, all = v.length(), into = Math.max(0, -v.dot(gr.n)), flat = Math.hypot(v.x, v.z), left = Math.sqrt(Math.max(0, all * all - into * into)), clean = smooth(0.62, 0.2, into / Math.max(all, 8)), down = clamp(-(gr.n.x * v.x + gr.n.z * v.z) / Math.max(flat, 1) / Math.max(gr.n.y, 0.2) * -4), long = this.airTime;
    this.mode = 'ride'; this.lastImpact = into; this.squash.v -= clamp(into * 0.42, 0.5, 9); if (all > 6) this.gift += smooth(0.12, 0.45, long) * Math.max((all - left) * (0.22 + 0.72 * clean) + clean * down * Math.min(0.07 * all, 3), 0.76 * flat - left);
    if (long > 0.25) { const { ctx } = this; ctx.events.emit('land', { speed: into, kind: gr.kind }); ctx.audio.play('land', { gain: clamp(into / 22, 0.15, 1) }); ctx.rig.dip(into); if (into > 12) ctx.rig.kick(clamp(into / 95, 0, 0.45)); if (clean > 0.5 && long > 0.7) this.addFlow(0.12); if (this.trick) { ctx.events.emit('trickLanded', {}); this.addFlow(0.1); } ctx.input.rumble(clamp(into / 30), 0.3, 120); }
    this.airTime = 0; this.rideTime = 0; this.aid = 1; if (this.jumpBuf > 0) this.jump(gr.n);
  }
  /**
   * An invisible hand for those who just hold forward: a little more or less weight, so that the arc ends on the way down
   * of a slope and not against the next one. Never more than half, never when the player steers the fall himself.
   */
  private guide(dt: number, r: Realm, G: number) {
    this.aidT -= dt; const { pos, vel } = this, rig = this.ctx.rig; if (this.aidT <= 0) {
      this.aidT = 1 / 15; const flat = Math.hypot(vel.x, vel.z); if (flat < 9 || rig.pitch > 0.15 || Math.abs(this.ctx.input.rise) > 0.2 || r.physics.gravity <= 1) this.aidGoal = 1;
      else { const g0 = Math.max(G / Math.max(this.aid, 0.2), 1); let sum = 0, W = 0; for (const k of [0.72, 1, 1.32, 1.7]) { let hit = 0.12, T1 = 0, h1 = 0; const look = (T: number) => { const y = pos.y + vel.y * T - 0.5 * g0 * k * T * T, e = r.ground(t1.set(pos.x + vel.x * T, y, pos.z + vel.z * T)); return e ? { e, h: y - e.y - r.physics.hover } : null; }; for (let i = 1; i <= 9; i++) { let T = 0.05 + i * i * 0.045, o = look(T); if (!o) continue; if (o.h < 0) { if (T1) { T = T1 + ((T - T1) * h1) / Math.max(h1 - o.h, 1e-3); o = look(T) ?? o; } const e = o.e, vy = vel.y - g0 * k * T, L = Math.hypot(flat, vy), n = e.n, l = n.length() || 1, q = -(vel.x * n.x + vy * n.y + vel.z * n.z) / (L * l); hit = smooth(0.6, 0.12, q); break; } T1 = T; h1 = o.h; } const w = Math.exp(hit * 7 - Math.abs(Math.log(k)) * 1.6); sum += w * k; W += w; } this.aidGoal = sum / W; }
    }
    this.aid += (this.aidGoal - this.aid) * damp(dt, 0.12);
  }
  private aidGoal = 1;

  /** walls give way: the way turns along them, speed stays, and nobody is ever held */
  private walls(dt: number, r: Realm) {
    const { pos, vel, ctx } = this; push.set(0, 0, 0); const hit = r.collide(pos, 0.75, push), l = push.length();
    if (hit && l > 1e-5) {
      pos.add(push); push.divideScalar(l); const into = -vel.dot(push); if (into > 0) {
        const all = vel.length(); t0.copy(vel).addScaledVector(push, into); const st = t0.length(), graze = st / Math.max(all, 1e-3); if (graze > 0.22) this.wallDir.copy(t0).divideScalar(st); else { this.wallDir.crossVectors(push, UP); if (this.wallDir.lengthSq() < 0.04) this.wallDir.copy(ctx.rig.flatGaze).addScaledVector(push, -ctx.rig.flatGaze.dot(push)); this.wallDir.normalize(); const side = this.wallDir.dot(t0) + 0.6 * this.wallDir.dot(ctx.rig.right) * (this.steer || 0.12); if (side < 0) this.wallDir.negate(); }
        const keep = all * lerp(0.62, 1, smooth(0.05, 0.75, graze)); vel.copy(this.wallDir).multiplyScalar(keep); this.wallN.copy(push); this.wallN.y = 0; if (this.wallN.lengthSq() > 0.05) { this.wallN.normalize(); this.wallK = 1; this.held = Math.min(0.6, this.held + dt * 1.5); }
        if (into > 9 && this.jam < 0.1) { ctx.rig.kick(clamp(into / 70, 0.08, 0.5)); ctx.audio.play('impact', { gain: clamp(into / 50) }); this.squash.v -= clamp(into * 0.1, 0, 4); ctx.input.rumble(clamp(into / 40), 0.2, 90); }
      }
      // two walls that close: turn round instead of pressing on
      this.jam = Math.min(1, this.jam + dt * (this.T > 0.1 ? 1.6 : 0)); if (this.jam > 0.55) { this.wallDir.copy(push); this.wallDir.y = 0; if (this.wallDir.lengthSq() > 0.01) { this.wallDir.normalize(); const q = wrap(Math.atan2(-this.wallDir.x, -this.wallDir.z) - ctx.rig.yaw - this.yawAdd); this.bend += clamp(q * 3, -2.2, 2.2); } }
    } else this.jam = Math.max(0, this.jam - dt * 0.9);
    // and a hand's breadth ahead of them the board already leans away
    const s = vel.length(); if (s > 9 && this.wallK < 0.4) { const L = Math.min(s * 0.3, 14); t1.copy(pos).addScaledVector(vel, L / s); push.set(0, 0, 0); if (r.collide(t1, 1.15, push)) { t0.copy(vel).divideScalar(s); push.addScaledVector(t0, -push.dot(t0)); push.y *= 0.3; const k = push.length(); if (k > 0.02) { push.divideScalar(k); vel.addScaledVector(push, s * clamp(k * 1.6, 0, 1) * 1.5 * dt).setLength(s); } } }
  }

  /** the current that carries you home at the edge of the world */
  private home(dt: number, P: Realm['physics'], free: number) {
    const { vel, pos } = this; t0.copy(pos).sub(P.center); if (free < 0.5) t0.y = 0; const d = t0.length(), k = smooth(P.radius * 0.84, P.radius * 1.0, d);
    if (k > 0) { t0.divideScalar(d); const s = vel.length(); if (s > 0.5) { const out = vel.dot(t0) / s, away = smooth(-0.5, 0.35, out); const h = Math.atan2(-vel.x, -vel.z), home = Math.atan2(t0.x, t0.z); let q = wrap(home - h); if (Math.abs(q) > 2.9) q = Math.abs(q) * (this.steer > 0.1 ? -1 : 1); const w = Math.min(1.12, k * (0.35 + (7.5 * s) / P.radius)) * away, dq = Math.sign(q) * Math.min(Math.abs(q), w * dt); vel.applyAxisAngle(UP, dq); this.bend += dq / dt; if (free > 0.5 && out > 0) vel.addScaledVector(t0, -Math.max(0, vel.dot(t0)) * damp(dt, lerp(3, 0.6, k)) * Math.abs(t0.y)); } const over = smooth(P.radius, P.radius * 1.12, d); if (over > 0) vel.addScaledVector(t0, -over * P.cruise * 1.4 * dt); }
    const room = P.ceiling - pos.y; if (room < 80) { const lim = room * (room > 0 ? 1 : 0.5); if (vel.y > lim) vel.y += (lim - vel.y) * damp(dt, 0.16); }
  }

  private pose(dt: number) {
    const sp = this.vel.length(), rig = this.ctx.rig; if (sp > 0.8 && !this.rev) { t0.copy(this.vel).divideScalar(sp); if (this.mode === 'air') t0.y *= 0.8; const k = smooth(0.8, 5, sp); t1.copy(this.fwd); this.fwd.lerp(t0, damp(dt, this.mode === 'ride' ? 0.05 : 0.075) * k).normalize(); // signed yaw rate -> centripetal lean
      const yr = Math.asin(clamp(t1.x * this.fwd.z - t1.z * this.fwd.x, -1, 1)) / Math.max(dt, 1e-4); this.lastTurn += (yr - this.lastTurn) * damp(dt, 0.09); } else { t0.copy(rig.flatGaze); this.fwd.lerp(t0, damp(dt, 0.4) * (this.ctx.input.idle < 3 ? 1 : 0.1)).normalize(); this.lastTurn *= 1 - damp(dt, 0.1); }
    const hand = this.frozen ? this.carve : this.steer, lean = Math.atan2(this.lastTurn * Math.min(sp, 60) * 0.56, 9.8) * 0.8 + hand * lerp(0.2, 0.36, clamp(this.speed01)); this.bank = this.bankS.step(clamp(lean, -1.12, 1.12), dt); this.lean = this.bank;
    const along = this.speed > 0.5 ? this.accel.dot(this.vel) / Math.max(sp, 1) : 0, nod = this.nod.step(this.frozen ? 0 : clamp(along * 0.0022, -0.09, 0.08), dt);
    let roll = this.bank, flip = nod, spin = 0; const T = this.trick; if (T) { T.t += dt; const u = clamp(T.t / T.dur); const e = u < 0.12 ? -0.05 * Math.sin((u / 0.12) * Math.PI) : smoother(0, 1, (u - 0.12) / 0.88); T.angle = e * TAU * T.dir; if (T.type === 'roll') roll += T.angle; else if (T.type === 'flip') flip -= T.angle; else spin = -T.angle; if (u >= 1) this.trick = null; }
    lookQuat(this.fwd, this.up, _q); _r.setFromAxisAngle(_z, roll); _q.multiply(_r); if (flip) _q.multiply(_r.setFromAxisAngle(_x, flip)); if (spin) _q.multiply(_r.setFromAxisAngle(_y, spin)); this.quat.copy(_q); this.squash.step(0, dt);
    const t = this.ctx.time, idle = 1 - smooth(1, 14, sp); this.hoverY = (Math.sin(t * 1.35) * 0.07 + Math.sin(t * 0.83 + 1) * 0.04) * idle + Math.sin(t * 2.1) * 0.012; this.body.copy(this.pos).addScaledVector(this.up, this.hoverY + this.squash.x * 0.12);
  }
  private publish(_dt: number) { const U = this.ctx.U; U.uPlayer.value.copy(this.pos); U.uPlayerVel.value.copy(this.vel); U.uFlow.value = this.flow; }
}
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0), _y = new THREE.Vector3(0, 1, 0), _z = new THREE.Vector3(0, 0, -1);
void v0;
