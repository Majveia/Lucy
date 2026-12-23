import * as THREE from 'three';
import type { Ctx, Realm, RiderAPI } from '../core/types';
import { MotionTracker } from '../core/gbuffer';
import { clamp, damp, smooth } from '../core/math';
import { loadRider, type Pin, type RiderMesh } from './mesh';
import { BONE, Rig } from './rig';
import { bodyMaterial } from './body';
import { riderUniforms } from './glsl';
import { Capsules, ClothTexture, GridCloth, windPush, type Air, type Guide } from './cloth';
import { capeGeometry, capeMaterial, cutWidth } from './cape';
import { haloGeometry, haloMaterial } from './halo';
import { boardGeometry, boardMaterial } from './board';
import { Contact, Embers, HEMS, Trail } from './trail';
import { Backlight } from './back';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); const v0 = V(), v1 = V(), v2 = V(), v3 = V(), q0 = Q(), q1 = Q(), GOLD = new THREE.Vector3(1.15, 0.70, 0.30), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/**
 * The composition of the mantle, in his own frame (x right, y up, z back). Three directions the cloth takes, at the shoulders, half way and at the hem (3 x 3); half width in the middle and at the tip;
 * how far it turns over as a whole (radians); length in metres; height of the wave that travels down; how far its lower edge curls over (radians: there the lining shows).
 * At speed it is one huge curve: out from both shoulders, past him on one side, up again at the tip. Never in front of him, never at the lens.
 */
export const FORM = {
  rest: [-0.06, -1, 0.16, -0.16, -1, 0.06, -0.22, -1, 0.02, 0.50, 0.60, 0, 1.32, 0.012, 0.35],
  cruise: [-0.40, -0.74, 0.46, -0.90, -0.14, 0.42, -0.44, 0.68, 0.58, 0.98, 0.46, 0.10, 3.70, 0.14, 1.35],
  rush: [-0.36, -0.36, 0.84, -0.74, 0.04, 0.66, -0.52, 0.34, 0.80, 0.90, 0.46, 0.25, 4.20, 0.19, 1.60],
  air: [-0.52, -0.20, 0.62, -0.84, 0.32, 0.46, -0.50, 0.84, 0.40, 1.02, 0.62, 2.20, 3.60, 0.17, 0.60],
  dive: [-0.22, -0.25, 0.95, -0.52, 0.06, 0.86, -0.42, 0.22, 0.88, 0.90, 0.50, 1.20, 3.60, 0.24, 0.60],
};
/** springs of the fifteen: the shoulders answer first, the tip last */
const NF = 15, TEMPER = [1.5, 1.5, 1.5, 1.0, 1.0, 1.0, 0.72, 0.72, 0.72, 0.8, 0.8, 0.65, 0.55, 0.8, 0.8];

/** The rider: a star-mantled surfer-saint. Skeleton, cloth, halo, blade, and the light he leaves behind. */
export class Rider implements RiderAPI {
  readonly object = new THREE.Group(); readonly fx = new THREE.Group();
  /** milliseconds of script per frame, smoothed; for budgets */
  ms = 0;
  /** length of the trail that leaves the hem of his mantle: 1 = three board lengths, 0 = only a breath of light. Eased; set it every frame or once, a new realm starts at 1 */
  wake = 1;
  private root = new THREE.Group(); private cloth = new THREE.Group(); private meshes: THREE.Object3D[] = []; private lamp = new THREE.PointLight(0xffcb95, 8, 16, 2); private back: Backlight; private boardM = { value: new THREE.Matrix4() }; private wakeK = 1;
  private U; private R = riderUniforms(); private rig: Rig | null = null; private mesh: RiderMesh | null = null; private prevRoot = { value: new THREE.Matrix4() }; private prevCloth = { value: new THREE.Matrix4() }; private headInv = { value: new THREE.Matrix3() }; private anchor = { value: V() };
  private cape: GridCloth | null = null; private capeTex!: ClothTexture; private pins: Pin[] = []; private cut = { value: new THREE.Vector4(1.2, 0, 0, 0) }; private hem = new Float32Array(HEMS * 3); private caps = new Capsules(13); private air: Air;
  private board!: THREE.Mesh; private track!: MotionTracker; private halo!: THREE.Mesh; private rings = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ringsP = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ang = [0, 0, 0, 0]; private angV = [0, 0, 0, 0]; private haloQ = Q(); private haloP = V(); private haloV = V(); private prevHalo = { value: new THREE.Matrix4() }; private haloM = { value: new THREE.Matrix4() };
  private trail!: Trail; private embers!: Embers; private contact!: Contact; private spark = { value: new THREE.Color(1, 0.62, 0.3) }; private snap = true; private shown = true; private pulseT = 9; private lampK = 1; private spray = 0; private lift = 0; private acc1 = new THREE.Vector3(); private acc2 = new THREE.Vector3(); private guide!: Guide; private line = new Float64Array(NF); private lineV = new Float64Array(NF); private want = new Float64Array(NF); private wave = 0; private kAir = 0; private kDive = 0; private hold = 1; private odd = 0; private weight = 1; private aloft = new THREE.Vector3(0, 1, 0);
  constructor(private ctx: Ctx) {
    this.U = ctx.U; this.back = new Backlight(ctx); Object.assign(this.R, this.back.u); this.root.name = 'rider'; this.lamp.position.set(0, 1.62, 0.34); this.lamp.castShadow = false; this.root.add(this.lamp); this.object.add(this.root, this.cloth); this.air = { gx: 0, gy: 0, gz: 0, wx: 0, wy: 0, wz: 1, push: 0, ph: 0, fl: 0, drag: 1.5, caps: this.caps, sub: 5 };
    this.trail = new Trail(ctx, this.R); this.embers = new Embers(ctx, this.R, this.spark); this.contact = new Contact(ctx, this.R, this.boardM); this.fx.add(this.contact.mesh, this.trail.mesh, this.embers.mesh);
    ctx.events.on('pulse', () => { this.pulseT = 0; }); ctx.events.on('land', e => { if (!this.rig) return; const k = clamp(e.speed / 22, 0.15, 1); this.contact.land(k); this.burst(Math.round(70 * k * ctx.quality.density), 3 + 5 * k, 5); }); ctx.events.on('surge', e => { if (e.on && this.rig) this.burst(Math.round(46 * ctx.quality.density), 5, 3.4); }); ctx.events.on('trickLanded', () => this.burst(Math.round(40 * ctx.quality.density), 5, 6));
  }
  private add(parent: THREE.Object3D, m: THREE.Mesh, depth?: THREE.Material) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (depth) m.customDepthMaterial = depth; parent.add(m); this.meshes.push(m); return m; }

  async init() {
    const { ctx, U, R } = this, lv = ctx.quality.level; let M: RiderMesh; try { M = await loadRider(`${ctx.base}rider/rider${lv >= 2 ? 0 : 1}.bin`); } catch (e) { console.error('[rider]', e); return; } this.mesh = M;
    const rig = (this.rig = new Rig(ctx, M.bind, M.parent)); const own = { tBones: { value: rig.tex }, uPrevModel: this.prevRoot, uHeadInv: this.headInv }; const b = bodyMaterial(U, R, own, lv); this.add(this.root, new THREE.Mesh(M.geo, b.mat), b.depth).name = 'riderBody';
    /* the mantle: sewn on along both shoulders */
    const [cx, cy] = [[13, 19], [17, 23], [21, 29], [25, 35], [25, 35]][lv]; this.pins = M.pins(cx, 1.62, 0.125); this.cape = new GridCloth(cx, cy, cutWidth, { light: 1, bend: 0.10, shear: 0.35, skin: 0.014, flutter: 1, phase: 0 }); this.guide = { c: new Float32Array(cy * 3), w: new Float32Array(cy * 3), n: new Float32Array(cy * 3), r: new Float32Array(cy * 3), right: 1, left: 0, k: 0 }; this.capeTex = new ClothTexture([this.cape]); const [gu, gv] = [[24, 34], [32, 48], [48, 68], [64, 92], [76, 110]][lv];
    const c = capeMaterial(U, R, { tCl: { value: this.capeTex.tex }, uClN: { value: new THREE.Vector2(cx, cy) }, uPrevCloth: this.prevCloth, uAnchor: this.anchor, uCut: this.cut }, lv); this.add(this.cloth, new THREE.Mesh(capeGeometry(gu, gv), c.mat), c.depth).name = 'riderCape';
    /* blade */
    this.board = new THREE.Mesh(boardGeometry(lv)); this.track = new MotionTracker(this.board); this.board.material = boardMaterial(U, R, this.track.motion); this.add(this.root, this.board).name = 'riderBoard';
    /* halo */
    const h = haloMaterial(U, R, { uRg: { value: this.rings }, uRgP: { value: this.ringsP }, uPrevHalo: this.prevHalo, uHaloM: this.haloM }); this.halo = this.add(this.root, new THREE.Mesh(haloGeometry(lv), h.mat), h.depth) as THREE.Mesh; this.halo.name = 'riderHalo'; this.halo.castShadow = false; /* wires of two millimetres fall between the texels of any shadow map */ await this.back.warm(); this.setVisible(this.shown); this.snap = true;
  }
  attach(r: Realm) { const c = r.paths?.[0]?.color; this.spark.value.set(c ?? 0xffb35c); const l = Math.max(this.spark.value.r, this.spark.value.g, this.spark.value.b, 1e-3); this.spark.value.multiplyScalar(1 / l); this.wake = this.wakeK = 1; this.teleport(); }
  teleport() { this.snap = true; this.rig?.teleport(); this.track?.reset(); this.trail.clear(); this.embers.clear(); }
  /** hides the figure but keeps the lamp in the scene: a changing light count would recompile every material */
  setVisible(v: boolean) { this.shown = v; for (const m of this.meshes) m.visible = v; this.fx.visible = v; }

  private burst(n: number, speed: number, cone: number) { if (!this.shown || !this.rig) return; const p = this.ctx.player; v0.set(0, 0.35, 0.6).applyQuaternion(this.root.quaternion); v1.set(0, 0, 0.55).applyQuaternion(this.root.quaternion).add(this.root.position); this.embers.emit(n, this.U.uTime.value, v1, 0.6, p.vel, 0.92, v0, speed, cone); }

  update(dt: number) {
    const t0 = performance.now(); const { ctx, U, root, rig } = this, pl = ctx.player, R = this.R; if (!rig || !this.cape) { root.position.copy(pl.body); root.quaternion.copy(pl.quat); this.object.updateMatrixWorld(); return; } const snap = this.snap, still = dt <= 0 && !snap; this.back.update(root.position, pl.fwd, snap || ctx.rig.cut);
    this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld);
    root.position.copy(pl.body); root.quaternion.copy(pl.quat); this.cloth.position.copy(pl.body); this.signals(dt);
    rig.update(snap && dt <= 0 ? 1 / 60 : dt); this.board.position.copy(rig.boardP); this.board.quaternion.copy(rig.boardQ); this.placeHalo(dt, snap);
    this.object.updateMatrixWorld(true); this.haloM.value.copy(this.halo.matrixWorld); if (snap || still) { this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld); }
    this.track.update(); q0.copy(root.quaternion).multiply(rig.R[BONE.HEAD]).invert(); this.headInv.value.setFromMatrix4(_m.makeRotationFromQuaternion(q0)); this.anchor.value.copy(root.position);
    if (still) this.capeTex.hold(); else this.simulate(dt, snap);
    this.light(dt, still); this.snap = false; const e = performance.now() - t0; this.ms += (e - this.ms) * 0.05;
  }
  /** one place for everything the light does */
  private signals(dt: number) {
    const { U } = this, pl = this.ctx.player, R = this.R; this.pulseT += dt; const s = pl.speed01, fl = pl.flow; R.uGoldE.value.copy(GOLD); R.uCosmos.value = 0.85; R.uSeam.value.set(0.22 + 0.30 * smooth(0.05, 1.2, s) + 0.45 * fl + 0.5 * pl.surge, (0.25 + 0.9 * fl) * (1 - 0.6 * U.uBeat.value.w), this.pulseT * 2.9, this.pulseT < 3 ? 3.4 * Math.exp(-this.pulseT * 1.3) : 0); R.uRide.value.set(clamp(s, 0, 1.6), clamp(pl.surge), Math.abs(pl.carve) * smooth(0.1, 0.7, s), this.pulseT < 3 ? Math.exp(-this.pulseT * 3.4) : 0);
  }
  private light(dt: number, still: boolean) {
    const pl = this.ctx.player, R = this.R.uRide.value, U = this.U; const k = 0.62 + 0.30 * clamp(R.x) + 0.45 * pl.flow + 0.45 * R.y + 0.22 * U.uBeat.value.x * (0.4 + pl.flow) + 2.0 * R.w; this.lampK += (k - this.lampK) * (still ? 0 : damp(Math.max(dt, 1e-3), R.w > 0.5 ? 0.02 : 0.08)); const I = this.shown ? 8.5 * this.lampK : 0; this.lamp.intensity = I; const c = this.lamp.color; U.uRiderLight.value.set((c.r * I) / Math.PI, (c.g * I) / Math.PI, (c.b * I) / Math.PI, 16);
    this.boardM.value.copy(this.board.matrixWorld); this.wakeK = this.snap ? this.wake : this.wakeK + (clamp(this.wake) - this.wakeK) * (still ? 0 : damp(Math.max(dt, 1e-3), 0.4)); this.trail.shape(this.wakeK, smooth(5, 17, pl.speed) * (0.35 + 0.65 * this.wakeK), clamp(0.8 * R.z + 0.5 * R.y + 0.5 * R.w));
    if (still || !this.shown) { this.contact.update(0, this.root.position, this.root.quaternion); return; }
    /* light that leaves the hem */
    { const c = this.cape!, o = this.cloth.position, r = (c.ny - 1) * c.nx; for (let i = 0; i < HEMS; i++) { const k = (r + Math.round((i * (c.nx - 1)) / (HEMS - 1))) * 3; this.hem[i * 3] = c.show[k] + o.x; this.hem[i * 3 + 1] = c.show[k + 1] + o.y; this.hem[i * 3 + 2] = c.show[k + 2] + o.z; } } this.trail.update(dt, U.uTime.value, this.hem);
    this.spray += dt * (110 * R.z * R.z + 60 * R.y + 58 * this.wakeK) * smooth(4, 18, pl.speed) * this.ctx.quality.density + dt * 1.6; const n = Math.floor(this.spray); if (n > 0) { this.spray -= n; this.odd = (this.odd + 5) % HEMS; const k = this.odd * 3; v0.set(this.hem[k], this.hem[k + 1], this.hem[k + 2]); v3.set(0, 0.25, 0.4).applyQuaternion(this.root.quaternion); this.embers.emit(Math.min(n, 20), U.uTime.value, v0, 0.30, pl.vel, 0.80, v3, 0.8 + 2 * R.z, 1.1 + 1.2 * R.z); } this.embers.flush(); this.contact.update(dt, this.root.position, this.root.quaternion);
  }
  private placeHalo(dt: number, snap: boolean) {
    const rig = this.rig!, pl = this.ctx.player, H = this.halo; const hq = rig.R[BONE.HEAD]; v0.set(0, 0.182, -0.255).applyQuaternion(hq).add(rig.X[BONE.HEAD]); // centre, behind the hood
    const still = dt <= 0; if (snap) { this.haloP.copy(v0); this.haloV.set(0, 0, 0); this.haloQ.copy(hq); } else if (!still) { const w = 27, n = Math.max(1, Math.ceil(dt * w)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(v0).sub(this.haloP).multiplyScalar(w * w).addScaledVector(this.haloV, -1.35 * w); this.haloV.addScaledVector(v1, h); this.haloP.addScaledVector(this.haloV, h); } v1.copy(this.haloP).sub(v0); if (v1.length() > 0.05) this.haloP.copy(v0).addScaledVector(v1, 0.05 / v1.length()); this.haloQ.slerp(hq, damp(dt, 0.075)); }
    H.position.copy(this.haloP); H.quaternion.copy(this.haloQ).multiply(q1.setFromAxisAngle(Y, Math.PI)); for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
    if (!still || snap) { const s = clamp(pl.speed01, 0, 2), b = this.U.uBeat.value, k = 1 + 2.2 * this.R.uRide.value.w; const want = [0.05 + 0.05 * s, -(0.11 + 0.22 * s + 0.35 * pl.surge) * k, 0.035 + 0.05 * s, 0]; for (let i = 0; i < 3; i++) { this.angV[i] += (want[i] - this.angV[i]) * (snap ? 1 : damp(dt, 0.5)); this.ang[i] += this.angV[i] * dt; } const dial = -1.9 + 1.55 * s + 0.05 * b.x; this.ang[3] += (dial - this.ang[3]) * (snap ? 1 : damp(dt, 0.22)); // the rule reads his speed
      const t = this.ctx.time; const set = (i: number, tx: number, ty: number) => this.rings[i].setFromMatrix4(_m.makeRotationFromEuler(_e.set(tx, ty, -this.ang[i], 'XYZ'))); set(0, 0, 0); set(1, 0.10 * Math.sin(t * 0.31), 0.12 * Math.sin(t * 0.23 + 1)); set(2, 0, 0); set(3, 0.16 * Math.sin(t * 0.27 + 2), 0.13 * Math.sin(t * 0.37)); }
    if (still || snap) for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
  }
  /** writes the guide line of the mantle for this moment (see FORM) */
  private compose(dt: number, snap: boolean, s: number, q: THREE.Quaternion) {
    const G = this.guide, pl = this.ctx.player, X = this.line, U = this.lineV, T = this.want, t = this.ctx.time; const go = smooth(2, 20, Math.max(pl.speed, 0.55 * s)), rush = clamp(Math.max(pl.surge * smooth(30, 60, s), smooth(58, 130, s) * 0.8)); const e = (tau: number) => (snap ? 1 : damp(dt, tau));
    this.kAir += ((pl.mode === 'air' ? smooth(0.05, 0.45, pl.airTime) : 0) - this.kAir) * e(0.16); this.kDive += ((pl.mode === 'dive' ? 1 : 0) - this.kDive) * e(0.3); const mix = (F: number[], k: number) => { if (k > 0.0005) for (let i = 0; i < NF; i++) T[i] += (F[i] - T[i]) * k; }; T.set(FORM.rest); mix(FORM.cruise, go); mix(FORM.rush, rush); mix(FORM.air, this.kAir * (0.25 + 0.75 * go)); mix(FORM.dive, this.kDive);
    /* falling lifts it, climbing presses it down; a right turn throws it higher and opens it, in a left turn it goes over to the other side */
    v0.copy(pl.vel).applyQuaternion(q0.copy(q).invert()); const vy = clamp(-v0.y * 0.05, -0.35, 0.60), c = clamp(pl.carve * 0.6 + pl.bank * 0.5, -1, 1), cr = Math.max(0, c), side = 1 - 2 * smooth(0.28, 0.85, -c); T[1] += 0.3 * vy; T[4] += vy + 0.26 * cr * go; T[7] += 0.8 * vy + 0.22 * cr * go; T[9] += 0.12 * Math.abs(c) * go; T[11] += 0.45 * Math.abs(c) * go; T[4] += (0.07 * Math.sin(t * 0.71) + 0.04 * Math.sin(t * 1.33 + 1)) * go; T[7] += 0.13 * Math.sin(t * 0.93 + 2) * go; T[6] += 0.03 * Math.sin(t * 0.52) * (1 - go); /* it only grows once it is off the ground */ T[12] = FORM.rest[12] + (T[12] - FORM.rest[12]) * smooth(0.22, 0.92, go); T[0] *= side; T[3] *= side; T[6] *= side; T[11] *= side; G.right += (Math.max(0, side) - G.right) * e(0.25); G.left += (Math.max(0, -side) - G.left) * e(0.25);
    for (let i = 0; i < NF; i++) { if (snap) { X[i] = T[i]; U[i] = 0; continue; } const w = TEMPER[i] * Math.PI * 2, z = i === 12 ? 2 : 1.25, n = Math.max(1, Math.ceil(dt * w * 2)), h = dt / n; for (let j = 0; j < n; j++) { U[i] += (w * w * (T[i] - X[i]) - z * w * U[i]) * h; X[i] += U[i] * h; } }
    this.hold += ((pl.trick ? 0.35 : 1) - this.hold) * e(pl.trick ? 0.05 : 0.25); G.k = 62 * this.hold; this.wave += dt * Math.PI * 2 * (0.32 + 0.42 * go + 0.40 * rush); const L = (this.cape!.len = Math.max(0.9, X[12])), ny = G.c.length / 3, step = L / (ny - 1); this.cut.value.set(L, 1.35 * smooth(1.55, 3.4, L), go, 0);
    /* a frame that travels down the curve without spinning, then the one turn it is meant to make */
    let x = 0, y = 0, z = 0; const pn = this.cape!.pin, last = pn.length - 3; v3.set(pn[last] - pn[0], pn[last + 1] - pn[1], pn[last + 2] - pn[2]).applyQuaternion(q0).normalize(); const a = v0, b = v1, W = v3; let first = true;
    for (let j = 0; j < ny; j++) { const v = j / (ny - 1), m = v < 0.5 ? smooth(0, 1, v * 2) : smooth(0, 1, v * 2 - 1), o = v < 0.5 ? 0 : 3; b.set(X[o] + (X[o + 3] - X[o]) * m, X[o + 1] + (X[o + 4] - X[o + 1]) * m, X[o + 2] + (X[o + 5] - X[o + 2]) * m).normalize(); if (first) { W.addScaledVector(b, -W.dot(b)).normalize(); first = false; } else { const k = b.dot(W) / (1 + a.dot(b)); W.addScaledVector(a, -k).addScaledVector(b, -k); W.addScaledVector(b, -W.dot(b)).normalize(); x += b.x * step; y += b.y * step; z += b.z * step; /* a train, not an anchor: it never hangs below the blade */ if (y < -1.24) y = -1.24; } a.copy(b);
      const tw = X[11] * smooth(0.16, 0.92, v), ct = Math.cos(tw), st = Math.sin(tw); v2.crossVectors(b, W); /* outward */ const hw = v < 0.5 ? 0.34 + (X[9] - 0.34) * m : X[9] + (X[10] - X[9]) * m, ph = (Math.PI * 2 * v * L) / 2.1 - this.wave, up = X[13] * Math.pow(v, 1.15) * Math.sin(ph), sw = X[13] * 0.5 * v * Math.sin(ph * 0.83 + 1.1); _c.set(x, y, z).addScaledVector(v2, up).addScaledVector(W, sw).applyQuaternion(q).toArray(G.c, j * 3); _c.copy(W).multiplyScalar(ct).addScaledVector(v2, st).multiplyScalar(hw).applyQuaternion(q).toArray(G.w, j * 3); _c.copy(v2).multiplyScalar(ct).addScaledVector(W, -st); /* the face, turned */ const fold = X[14] * smooth(0.06, 0.80, v), nx = _c.x, ny2 = _c.y, nz = _c.z; _c.multiplyScalar(0.16 * hw * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.08)) * (0.5 + 0.5 * go)).applyQuaternion(q).toArray(G.n, j * 3);
      /* the lower edge rolls up like a leaf: arc length stays, so it comes in by what it gains in height */ const o1 = fold > 0.02 ? (hw * (1 - Math.cos(fold))) / fold : 0, o2 = fold > 0.02 ? hw * (1 - Math.sin(fold) / fold) : 0, sg = G.right >= G.left ? 1 : -1; _c.set(nx, ny2, nz).multiplyScalar(o1).addScaledVector(W, -sg * o2 * ct).addScaledVector(v2, -sg * o2 * st).applyQuaternion(q).toArray(G.r, j * 3); }
  }
  private simulate(dt: number, snap: boolean) {
    const { U, air, caps, cape } = this, rig = this.rig!, pl = this.ctx.player, q = this.root.quaternion, X = rig.X, B = BONE; const lv = this.ctx.quality.level;
    /* everything the cloth may touch, turned into the rider's non-rotating frame */
    caps.begin(); const W = (i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => caps.set(i, v2.copy(a).applyQuaternion(q), v3.copy(b).applyQuaternion(q), r); const at = (b: number, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyQuaternion(rig.R[b]).add(X[b]);
    W(0, X[1], at(3, 0, 0.06, -0.005, v1), 0.122); W(1, X[B.ARM], X[B.ARM + 16], 0.082); W(2, X[B.THIGH], X[B.THIGH + 6], 0.120); W(3, at(5, 0, 0.05, -0.050, v0), at(5, 0, 0.15, -0.045, v1), 0.128); for (let s = 0; s < 2; s++) { W(4 + s * 4, X[B.ARM + s * 16], X[B.FORE + s * 16], 0.056); W(5 + s * 4, X[B.FORE + s * 16], X[B.HAND + s * 16], 0.046); W(6 + s * 4, X[B.THIGH + s * 6], X[B.SHIN + s * 6], 0.086); W(7 + s * 4, X[B.SHIN + s * 6], X[B.FOOT + s * 6], 0.058); } W(12, v0.set(0, -0.045, -0.85).applyQuaternion(rig.boardQ), v1.set(0, -0.045, 0.72).applyQuaternion(rig.boardQ), 0.075); caps.end(snap);
    /* pins */
    const k = this.pins.length; for (let i = 0; i < k; i++) { const p = this.pins[i]; rig.skin(p.p, p.b, p.w, v0); rig.skin(p.n, p.b, p.w, v1, true).normalize(); v0.addScaledVector(v1, 0.0075).applyQuaternion(q); v0.toArray(cape!.pin, i * 3); }
    /* air: strong, but it saturates, so that 400 m/s is only a little wilder than 60 */
    const wd = U.uWind.value; v0.set(wd.x, wd.y, wd.z).sub(pl.vel); const s = v0.length(); if (s > 1e-3) v0.divideScalar(s); air.wx = v0.x; air.wy = v0.y; air.wz = v0.z; const dive = pl.mode === 'dive', fly = pl.mode === 'fly'; const t = this.ctx.time; const gust = 1 + 0.35 * wd.w * Math.sin(t * 1.7 + 0.8 * Math.sin(t * 0.63)); air.push = windPush(s) * (dive ? 1.1 : 1);
    /* on the surface the cape keeps its weight: it hangs in a curve at cruising speed and streams only when he surges, so that from behind it reads as a cape and not as a tablecloth */
    this.weight += ((pl.mode === 'ride' ? 1 : fly ? 0.6 : 0) - this.weight) * (snap ? 1 : damp(dt, 0.3)); const most = 7.5 + 4 * smooth(26, 90, s) + 10 * clamp(pl.surge), heavy = most * (1 - Math.exp(-air.push / most)); air.push = (air.push + (heavy - air.push) * this.weight) * gust; const G = 9.8 * (dive ? 0.06 : fly ? 0.80 : 1); /* rough ground jolts him every frame; the cloth only feels the blows that last */ v1.copy(pl.accel); { const a = v1.length(); if (a > 60) v1.multiplyScalar(60 / a); const k = snap ? 1 : damp(dt, 0.055); this.acc1.lerp(v1, k); this.acc2.lerp(this.acc1, k); v1.copy(this.acc2); } const al = v1.length(); if (al > 42) v1.multiplyScalar(42 / al); /* down is where the world is, except on walls and ceilings (the tunnel), where it is where the board is */ const A = this.aloft.set(0, 1, 0).lerp(pl.up, 1 - smooth(0.55, 0.92, pl.up.y)).normalize(); const lift = -0.6 * v1.dot(A), fall = Math.min(lift - G, -(0.35 + 0.55 * this.weight) * G) - lift; /* in a jump it may float, on a surface it keeps its weight */ air.gx = -v1.x * 0.6 + A.x * fall; air.gy = -v1.y * 0.6 + A.y * fall; /* a wind from behind presses the cape to the back, it does not throw it over the head */ { v2.set(0, 0, -1).applyQuaternion(q); const tail = Math.max(0, v0.dot(v2)) * (1 - smooth(14, 40, s)); air.push *= 1 - 0.7 * tail; air.wy = Math.min(air.wy, 0.2 + 0.8 * smooth(6, 20, s)); } air.gz = -v1.z * 0.6 + A.z * fall; if (fly) { v2.copy(pl.up).multiplyScalar(-G * 0.5); air.gx += v2.x; air.gy += v2.y + G * 0.5; air.gz += v2.z; }
    const hz = dive ? 0.45 : 0.55 + 2.3 * smooth(1, 60, s); air.ph += dt * Math.PI * 2 * hz; air.fl = (0.5 + 0.40 * air.push) * (dive ? 0.5 : 1); air.push *= 0.6; air.drag = dive ? 4 : 2.6 + 1.0 * smooth(10, 120, s); const hs = lv >= 2 ? 1 / 240 : 1 / 180; air.sub = clamp(Math.round(dt / hs), 2, lv >= 2 ? 8 : 5);
    if (snap) { const D = this.aloft; air.gx = -D.x * G; air.gy = -D.y * G; air.gz = -D.z * G; air.sub = 5; /* laid straight through a leaning body the cloth is thrown out by the limbs: let it come to rest before anyone sees it */ this.compose(dt, true, s, q); cape!.settle(this.guide); const dr = air.drag; for (let i = 0; i < 48; i++) { air.drag = i < 36 ? 14 : dr; air.ph += 0.12; this.compose(1 / 60, false, s, q); cape!.step(1 / 60, air, this.guide); } air.drag = dr; }
    else { this.compose(dt, false, s, q); cape!.step(dt, air, this.guide); }
    cape!.render(dt, snap); this.capeTex.write(snap);
    /* how far has it lifted off his back: the mantle opens beneath it */
    const c = cape!, m = (c.nx >> 1) * 3, j = Math.max(1, Math.round((0.30 / c.len) * (c.ny - 1))) * c.nx * 3 + m; v0.set(c.p[j] - c.p[m], c.p[j + 1] - c.p[m + 1], c.p[j + 2] - c.p[m + 2]).applyQuaternion(q0.copy(q).multiply(rig.R[3]).invert()); const l = clamp(Math.atan2(-v0.z, -v0.y), 0, 1.3); this.lift += (l - this.lift) * (snap ? 1 : damp(dt, 0.05)); rig.capeLift = this.lift;
  }
}
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _c = new THREE.Vector3(); void Z;
export function createRider(ctx: Ctx): RiderAPI { return new Rider(ctx); }
