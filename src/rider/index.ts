import * as THREE from 'three';
import type { Ctx, Realm, RiderAPI } from '../core/types';
import { MotionTracker } from '../core/gbuffer';
import { clamp, damp, smooth } from '../core/math';
import { loadRider, MAT, type Pin, type RiderMesh } from './mesh';
import { BONE, Rig } from './rig';
import { bodyMaterial } from './body';
import { riderUniforms } from './glsl';
import { Capsules, ClothTexture, GridCloth, capeGeometry, capeMaterial, ribbonGeometry, ribbonMaterial, windPush, type Air, type Guide } from './cloth';
import { haloGeometry, haloMaterial } from './halo';
import { boardGeometry, boardMaterial, TAIL } from './board';
import { Contact, Embers, Trail } from './trail';
import { Backlight } from './back';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); const v0 = V(), v1 = V(), v2 = V(), v3 = V(), q0 = Q(), q1 = Q(), GOLD = new THREE.Vector3(1.15, 0.70, 0.30), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const CAPE = { w0: 0.40, w1: 1.12, len: 1.10, tail: 0.24 };
const STRIPS = [{ len: 0.82, half: 0.0230 }, { len: 0.66, half: 0.0200 }, { len: 0.98, half: 0.0310 }, { len: 0.76, half: 0.0270 }];

/** The rider: a star-mantled surfer-saint. Skeleton, cloth, halo, blade, and the light he leaves behind. */
export class Rider implements RiderAPI {
  readonly object = new THREE.Group(); readonly fx = new THREE.Group();
  /** milliseconds of script per frame, smoothed; for budgets */
  ms = 0;
  /** length of the wake: 1 = three seconds of silk, 0 = only a breath of light at the tail. Eased; set it every frame or once, a new realm starts at 1 */
  wake = 1;
  private root = new THREE.Group(); private cloth = new THREE.Group(); private meshes: THREE.Object3D[] = []; private lamp = new THREE.PointLight(0xffcb95, 8, 16, 2); private back: Backlight; private boardM = { value: new THREE.Matrix4() }; private wakeK = 1;
  private U; private R = riderUniforms(); private rig: Rig | null = null; private mesh: RiderMesh | null = null; private prevRoot = { value: new THREE.Matrix4() }; private prevCloth = { value: new THREE.Matrix4() }; private headInv = { value: new THREE.Matrix3() }; private anchor = { value: V() };
  private cape: GridCloth | null = null; private strips: GridCloth[] = []; private capeTex!: ClothTexture; private stripTex!: ClothTexture; private pins: Pin[] = []; private stripPins: { bone: number; p: THREE.Vector3; w: THREE.Vector3 }[] = []; private caps = new Capsules(13); private air: Air;
  private board!: THREE.Mesh; private track!: MotionTracker; private halo!: THREE.Mesh; private rings = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ringsP = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ang = [0, 0, 0, 0]; private angV = [0, 0, 0, 0]; private haloQ = Q(); private haloP = V(); private haloV = V(); private prevHalo = { value: new THREE.Matrix4() }; private haloM = { value: new THREE.Matrix4() };
  private trail!: Trail; private embers!: Embers; private contact!: Contact; private spark = { value: new THREE.Color(1, 0.62, 0.3) }; private snap = true; private shown = true; private pulseT = 9; private lampK = 1; private spray = 0; private lift = 0; private acc1 = new THREE.Vector3(); private acc2 = new THREE.Vector3(); private guide!: Guide; private line = new Float64Array(6); private lineV = new Float64Array(6); private hold = 1; private odd = false; private weight = 1; private aloft = new THREE.Vector3(0, 1, 0);
  constructor(private ctx: Ctx) {
    this.U = ctx.U; this.back = new Backlight(ctx); Object.assign(this.R, this.back.u); this.root.name = 'rider'; this.lamp.position.set(0, 1.62, 0.34); this.lamp.castShadow = false; this.root.add(this.lamp); this.object.add(this.root, this.cloth); this.air = { gx: 0, gy: 0, gz: 0, wx: 0, wy: 0, wz: 1, push: 0, ph: 0, fl: 0, drag: 1.5, caps: this.caps, sub: 5 };
    this.trail = new Trail(ctx, this.R, this.spark); this.embers = new Embers(ctx, this.R, this.spark); this.contact = new Contact(ctx, this.R, this.boardM); this.fx.add(this.contact.mesh, this.trail.mesh, this.embers.mesh);
    ctx.events.on('pulse', () => { this.pulseT = 0; }); ctx.events.on('land', e => { if (!this.rig) return; const k = clamp(e.speed / 22, 0.15, 1); this.contact.land(k); this.burst(Math.round(70 * k * ctx.quality.density), 3 + 5 * k, 5); }); ctx.events.on('surge', e => { if (e.on && this.rig) this.burst(Math.round(46 * ctx.quality.density), 5, 3.4); }); ctx.events.on('trickLanded', () => this.burst(Math.round(40 * ctx.quality.density), 5, 6));
  }
  private add(parent: THREE.Object3D, m: THREE.Mesh, depth?: THREE.Material) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (depth) m.customDepthMaterial = depth; parent.add(m); this.meshes.push(m); return m; }

  async init() {
    const { ctx, U, R } = this, lv = ctx.quality.level; let M: RiderMesh; try { M = await loadRider(`${ctx.base}rider/rider${lv >= 2 ? 0 : 1}.bin`); } catch (e) { console.error('[rider]', e); return; } this.mesh = M;
    const rig = (this.rig = new Rig(ctx, M.bind, M.parent)); const own = { tBones: { value: rig.tex }, uPrevModel: this.prevRoot, uHeadInv: this.headInv }; const b = bodyMaterial(U, R, own, lv); this.add(this.root, new THREE.Mesh(M.geo, b.mat), b.depth).name = 'riderBody';
    /* cape: sewn under the hood, over the shoulders of the mantle */
    const [cx, cy] = [[13, 17], [17, 21], [21, 27], [25, 33], [25, 33]][lv]; this.pins = M.pins(cx, 1.42, 0.052); this.cape = new GridCloth(cx, cy, v => CAPE.w0 + (CAPE.w1 - CAPE.w0) * Math.pow(v, 0.8), u => CAPE.len + CAPE.tail * Math.pow(Math.abs(2 * u - 1), 1.4), { light: 1, bend: 0.10, shear: 0.35, skin: 0.012, flutter: 1, phase: 0 }); this.guide = { c: new Float32Array(cy * 3), w: new Float32Array(cy * 3), n: new Float32Array(cy * 3), k: 0 }; this.capeTex = new ClothTexture([this.cape]); const [gu, gv] = [[20, 32], [28, 44], [40, 60], [52, 76], [60, 92]][lv];
    const c = capeMaterial(U, R, { tCl: { value: this.capeTex.tex }, uClN: { value: new THREE.Vector2(cx, cy) }, uPrevCloth: this.prevCloth, uAnchor: this.anchor }, CAPE, lv); this.add(this.cloth, new THREE.Mesh(capeGeometry(gu, gv), c.mat), c.depth).name = 'riderCape';
    /* ribbons: two from the hood, two from the knot of the sash */
    const hood = (x: number, y: number) => { const p = M.geo.attributes.position, mi = M.geo.attributes.aMi; let best = 1e9; const o = V().set(x, y, -0.15); for (let i = 0; i < p.count; i++) { if (Math.round(mi.getW(i) * 255) !== MAT.MANTLE || p.getZ(i) > -0.05) continue; const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2; if (d < best) { best = d; o.set(p.getX(i), p.getY(i), p.getZ(i)); } } return o; };
    this.stripPins = [{ bone: BONE.HEAD, p: hood(0.062, 1.715), w: V().set(0.10, 1, 0) }, { bone: BONE.HEAD, p: hood(-0.060, 1.705), w: V().set(-0.10, 1, 0) }, { bone: 0, p: V().set(0.112, 1.030, -0.128), w: V().set(0.2, 1, 0.1) }, { bone: 0, p: V().set(0.096, 1.018, -0.136), w: V().set(-0.3, 1, 0) }]; this.stripPins.forEach((s, i) => s.w.normalize().multiplyScalar(STRIPS[i].half));
    const rn = lv >= 2 ? 20 : 13; this.strips = STRIPS.map((s, i) => new GridCloth(2, rn, v => s.half * 2 * (1 - 0.35 * v), () => s.len, { light: 1.35 + 0.12 * i, bend: 0.05, shear: 0.6, skin: 0.022, flutter: 1.7, phase: i * 1.9 })); this.stripTex = new ClothTexture(this.strips); const r = ribbonMaterial(U, R, { tCl: { value: this.stripTex.tex }, uClN: { value: new THREE.Vector2(8, rn) }, uPrevCloth: this.prevCloth }); this.add(this.cloth, new THREE.Mesh(ribbonGeometry(STRIPS, lv >= 2 ? 56 : 28, lv >= 2 ? 4 : 2), r.mat), r.depth).name = 'riderRibbons';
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
    if (still) { this.capeTex.hold(); this.stripTex.hold(); } else this.simulate(dt, snap);
    this.light(dt, still); this.snap = false; const e = performance.now() - t0; this.ms += (e - this.ms) * 0.05;
  }
  /** one place for everything the light does */
  private signals(dt: number) {
    const { U } = this, pl = this.ctx.player, R = this.R; this.pulseT += dt; const s = pl.speed01, fl = pl.flow; R.uGoldE.value.copy(GOLD); R.uCosmos.value = 0.85; R.uSeam.value.set(0.22 + 0.30 * smooth(0.05, 1.2, s) + 0.45 * fl + 0.5 * pl.surge, (0.25 + 0.9 * fl) * (1 - 0.6 * U.uBeat.value.w), this.pulseT * 2.9, this.pulseT < 3 ? 3.4 * Math.exp(-this.pulseT * 1.3) : 0); R.uRide.value.set(clamp(s, 0, 1.6), clamp(pl.surge), Math.abs(pl.carve) * smooth(0.1, 0.7, s), this.pulseT < 3 ? Math.exp(-this.pulseT * 3.4) : 0);
  }
  private light(dt: number, still: boolean) {
    const pl = this.ctx.player, R = this.R.uRide.value, U = this.U; const k = 0.62 + 0.30 * clamp(R.x) + 0.45 * pl.flow + 0.45 * R.y + 0.22 * U.uBeat.value.x * (0.4 + pl.flow) + 2.0 * R.w; this.lampK += (k - this.lampK) * (still ? 0 : damp(Math.max(dt, 1e-3), R.w > 0.5 ? 0.02 : 0.08)); const I = this.shown ? 8.5 * this.lampK : 0; this.lamp.intensity = I; const c = this.lamp.color; U.uRiderLight.value.set((c.r * I) / Math.PI, (c.g * I) / Math.PI, (c.b * I) / Math.PI, 16);
    this.boardM.value.copy(this.board.matrixWorld); this.wakeK = this.snap ? this.wake : this.wakeK + (clamp(this.wake) - this.wakeK) * (still ? 0 : damp(Math.max(dt, 1e-3), 0.4)); this.trail.shape(this.wakeK, pl.speed, this.ctx.camera.position.distanceTo(this.root.position));
    if (still || !this.shown) { this.contact.update(0, this.root.position, this.root.quaternion); return; }
    /* light torn from the tail */
    const q = this.board.matrixWorld; v0.copy(TAIL[0]).applyMatrix4(q); v1.copy(TAIL[1]).applyMatrix4(q); v2.set(0, 1, 0).applyQuaternion(this.root.quaternion); const en = clamp(0.95 * R.z + 0.35 * R.y + 0.4 * R.w); this.trail.update(dt, U.uTime.value, v0, v1, v2, en);
    const near = pl.mode === 'ride' ? 1 : 0.35; this.spray += dt * (170 * R.z * R.z * near + 46 * R.y + 64 * this.wakeK) * smooth(4, 18, pl.speed) * this.ctx.quality.density; const n = Math.floor(this.spray); if (n > 0) { this.spray -= n; const inner = Math.abs(pl.carve) < 0.12 ? ((this.odd = !this.odd) ? v0 : v1) : pl.carve > 0 ? v1 : v0; v3.set(-Math.sign(pl.carve) * 0.55 * smooth(0.05, 0.4, Math.abs(pl.carve)), 0.45, 0.35).applyQuaternion(this.root.quaternion); this.embers.emit(Math.min(n, 24), U.uTime.value, inner, 0.10, pl.vel, 0.94 - 0.16 * (1 - R.z), v3, 1.1 + 6 * R.z, 1.5 + 0.9 * R.z); } this.embers.flush(); this.contact.update(dt, this.root.position, this.root.quaternion);
  }
  private placeHalo(dt: number, snap: boolean) {
    const rig = this.rig!, pl = this.ctx.player, H = this.halo; const hq = rig.R[BONE.HEAD]; v0.set(0, 0.182, -0.255).applyQuaternion(hq).add(rig.X[BONE.HEAD]); // centre, behind the hood
    const still = dt <= 0; if (snap) { this.haloP.copy(v0); this.haloV.set(0, 0, 0); this.haloQ.copy(hq); } else if (!still) { const w = 27, n = Math.max(1, Math.ceil(dt * w)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(v0).sub(this.haloP).multiplyScalar(w * w).addScaledVector(this.haloV, -1.35 * w); this.haloV.addScaledVector(v1, h); this.haloP.addScaledVector(this.haloV, h); } v1.copy(this.haloP).sub(v0); if (v1.length() > 0.05) this.haloP.copy(v0).addScaledVector(v1, 0.05 / v1.length()); this.haloQ.slerp(hq, damp(dt, 0.075)); }
    H.position.copy(this.haloP); H.quaternion.copy(this.haloQ).multiply(q1.setFromAxisAngle(Y, Math.PI)); for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
    if (!still || snap) { const s = clamp(pl.speed01, 0, 2), b = this.U.uBeat.value, k = 1 + 2.2 * this.R.uRide.value.w; const want = [0.05 + 0.05 * s, -(0.11 + 0.22 * s + 0.35 * pl.surge) * k, 0.035 + 0.05 * s, 0]; for (let i = 0; i < 3; i++) { this.angV[i] += (want[i] - this.angV[i]) * (snap ? 1 : damp(dt, 0.5)); this.ang[i] += this.angV[i] * dt; } const dial = -1.9 + 1.55 * s + 0.05 * b.x; this.ang[3] += (dial - this.ang[3]) * (snap ? 1 : damp(dt, 0.22)); // the rule reads his speed
      const t = this.ctx.time; const set = (i: number, tx: number, ty: number) => this.rings[i].setFromMatrix4(_m.makeRotationFromEuler(_e.set(tx, ty, -this.ang[i], 'XYZ'))); set(0, 0, 0); set(1, 0.10 * Math.sin(t * 0.31), 0.12 * Math.sin(t * 0.23 + 1)); set(2, 0, 0); set(3, 0.16 * Math.sin(t * 0.27 + 2), 0.13 * Math.sin(t * 0.37)); }
    if (still || snap) for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
  }
  /**
   * The composition of the cape, in his own frame (x right, y up, z back): it hangs at rest, sweeps past him on the left at speed so that it is a shape of its own from behind,
   * lies long on a surge, changes sides in a left turn, lifts when he falls. Two directions, at the shoulders and at the hem, each on a lazy spring.
   */
  private compose(dt: number, snap: boolean, s: number, q: THREE.Quaternion) {
    const G = this.guide, pl = this.ctx.player, X = this.line, U = this.lineV, t = this.ctx.time; const air = pl.mode === 'air', dive = pl.mode === 'dive', go = smooth(1.5, 20, s), rush = clamp(Math.max(pl.surge * smooth(30, 60, s), smooth(58, 130, s) * 0.8)); v0.copy(pl.vel).applyQuaternion(q0.copy(q).invert()); const vy = clamp(-v0.y * (air ? 0.085 : 0.03), -0.4, 0.95), c = clamp(pl.carve * 0.6 + pl.bank * 0.5, -1, 1), side = 1 - 1.75 * smooth(0.12, 0.75, -c) + 0.25 * Math.max(0, c);
    const L = (a: number, b: number, r: number) => { const m = a + (b - a) * go; return m + (r - m) * rush; }; const w1 = 0.10 * Math.sin(t * 0.83) + 0.05 * Math.sin(t * 1.9 + 1), w2 = 0.08 * Math.sin(t * 1.13 + 2);
    const T = dive ? [-0.10 * side, -0.28, 0.95, -0.34 * side, -0.05, 0.92] : [L(-0.05, -0.24, -0.26) * side, L(-1, -0.86, -0.50) + 0.55 * vy, L(0.24, 0.40, 0.80), (L(-0.04, -0.66, -0.80) + w1 * go) * side, L(-1, -0.62, -0.24) + vy + w2 * go, L(0.05, 0.36, 0.55)];
    for (let i = 0; i < 6; i++) { if (snap) { X[i] = T[i]; U[i] = 0; continue; } const w = (i < 3 ? 1.5 : 0.95) * Math.PI * 2, n = Math.max(1, Math.ceil(dt * w * 2)), h = dt / n; for (let j = 0; j < n; j++) { U[i] += (w * w * (T[i] - X[i]) - 1.15 * w * U[i]) * h; X[i] += U[i] * h; } }
    this.hold += ((pl.trick ? 0.10 : air ? 0.55 : 1) - this.hold) * (snap ? 1 : damp(dt, pl.trick ? 0.05 : 0.22)); G.k = 46 * this.hold; const ny = G.c.length / 3, step = (CAPE.len + 0.10) / (ny - 1); let x = 0, y = 0, z = 0;
    for (let j = 0; j < ny; j++) { const v = j / (ny - 1), e = Math.pow(v, 0.85); v1.set(X[0] + (X[3] - X[0]) * e, X[1] + (X[4] - X[1]) * e, X[2] + (X[5] - X[2]) * e).normalize(); if (j) { x += v1.x * step; y += v1.y * step; z += v1.z * step; } /* the width lies across the fall and turns its face to whoever follows him */ v2.set(1, 0, -0.16).addScaledVector(v1, -(v1.x - 0.16 * v1.z)).normalize(); v3.crossVectors(v1, v2); if (v3.z < 0) v3.negate(); const hw = 0.5 * (CAPE.w0 + (CAPE.w1 * 0.88 - CAPE.w0) * Math.pow(v, 0.8)); v2.multiplyScalar(hw).applyQuaternion(q).toArray(G.w, j * 3); v3.multiplyScalar(0.11 * Math.sin(Math.PI * Math.min(1, v * 0.8 + 0.1)) * (0.5 + 0.5 * go)).applyQuaternion(q).toArray(G.n, j * 3); v0.set(x, y, z).applyQuaternion(q).toArray(G.c, j * 3); }
  }
  private simulate(dt: number, snap: boolean) {
    const { U, air, caps, cape } = this, rig = this.rig!, pl = this.ctx.player, q = this.root.quaternion, X = rig.X, B = BONE; const lv = this.ctx.quality.level;
    /* everything the cloth may touch, turned into the rider's non-rotating frame */
    caps.begin(); const W = (i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => caps.set(i, v2.copy(a).applyQuaternion(q), v3.copy(b).applyQuaternion(q), r); const at = (b: number, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyQuaternion(rig.R[b]).add(X[b]);
    W(0, X[1], at(3, 0, 0.06, -0.005, v1), 0.122); W(1, X[B.ARM], X[B.ARM + 16], 0.082); W(2, X[B.THIGH], X[B.THIGH + 6], 0.120); W(3, at(5, 0, 0.05, -0.050, v0), at(5, 0, 0.15, -0.045, v1), 0.128); for (let s = 0; s < 2; s++) { W(4 + s * 4, X[B.ARM + s * 16], X[B.FORE + s * 16], 0.056); W(5 + s * 4, X[B.FORE + s * 16], X[B.HAND + s * 16], 0.046); W(6 + s * 4, X[B.THIGH + s * 6], X[B.SHIN + s * 6], 0.086); W(7 + s * 4, X[B.SHIN + s * 6], X[B.FOOT + s * 6], 0.058); } W(12, v0.set(0, -0.045, -0.85).applyQuaternion(rig.boardQ), v1.set(0, -0.045, 0.72).applyQuaternion(rig.boardQ), 0.075); caps.end(snap);
    /* pins */
    const k = this.pins.length; for (let i = 0; i < k; i++) { const p = this.pins[i]; rig.skin(p.p, p.b, p.w, v0); rig.skin(p.n, p.b, p.w, v1, true).normalize(); v0.addScaledVector(v1, 0.0075).applyQuaternion(q); v0.toArray(cape!.pin, i * 3); }
    this.strips.forEach((s, i) => { const p = this.stripPins[i]; for (let j = 0; j < 2; j++) { v0.copy(p.p).addScaledVector(p.w, j ? 1 : -1).sub(rig.bind[p.bone]).applyQuaternion(rig.R[p.bone]).add(X[p.bone]).applyQuaternion(q); v0.toArray(s.pin, j * 3); } });
    /* air: strong, but it saturates, so that 400 m/s is only a little wilder than 60 */
    const wd = U.uWind.value; v0.set(wd.x, wd.y, wd.z).sub(pl.vel); const s = v0.length(); if (s > 1e-3) v0.divideScalar(s); air.wx = v0.x; air.wy = v0.y; air.wz = v0.z; const dive = pl.mode === 'dive', fly = pl.mode === 'fly'; const t = this.ctx.time; const gust = 1 + 0.35 * wd.w * Math.sin(t * 1.7 + 0.8 * Math.sin(t * 0.63)); air.push = windPush(s) * (dive ? 1.1 : 1);
    /* on the surface the cape keeps its weight: it hangs in a curve at cruising speed and streams only when he surges, so that from behind it reads as a cape and not as a tablecloth */
    this.weight += ((pl.mode === 'ride' ? 1 : fly ? 0.6 : 0) - this.weight) * (snap ? 1 : damp(dt, 0.3)); const most = 7.5 + 4 * smooth(26, 90, s) + 10 * clamp(pl.surge), heavy = most * (1 - Math.exp(-air.push / most)); air.push = (air.push + (heavy - air.push) * this.weight) * gust; const G = 9.8 * (dive ? 0.06 : fly ? 0.80 : 1); /* rough ground jolts him every frame; the cloth only feels the blows that last */ v1.copy(pl.accel); { const a = v1.length(); if (a > 60) v1.multiplyScalar(60 / a); const k = snap ? 1 : damp(dt, 0.055); this.acc1.lerp(v1, k); this.acc2.lerp(this.acc1, k); v1.copy(this.acc2); } const al = v1.length(); if (al > 42) v1.multiplyScalar(42 / al); /* down is where the world is, except on walls and ceilings (the tunnel), where it is where the board is */ const A = this.aloft.set(0, 1, 0).lerp(pl.up, 1 - smooth(0.55, 0.92, pl.up.y)).normalize(); const lift = -0.6 * v1.dot(A), fall = Math.min(lift - G, -(0.35 + 0.55 * this.weight) * G) - lift; /* in a jump it may float, on a surface it keeps its weight */ air.gx = -v1.x * 0.6 + A.x * fall; air.gy = -v1.y * 0.6 + A.y * fall; /* a wind from behind presses the cape to the back, it does not throw it over the head */ { v2.set(0, 0, -1).applyQuaternion(q); const tail = Math.max(0, v0.dot(v2)) * (1 - smooth(14, 40, s)); air.push *= 1 - 0.7 * tail; air.wy = Math.min(air.wy, 0.2 + 0.8 * smooth(6, 20, s)); } air.gz = -v1.z * 0.6 + A.z * fall; if (fly) { v2.copy(pl.up).multiplyScalar(-G * 0.5); air.gx += v2.x; air.gy += v2.y + G * 0.5; air.gz += v2.z; }
    const hz = dive ? 0.45 : 0.55 + 2.3 * smooth(1, 60, s); air.ph += dt * Math.PI * 2 * hz; air.fl = (0.5 + 0.40 * air.push) * (dive ? 0.5 : 1); air.push *= 0.6; air.drag = dive ? 4 : 2.6 + 1.0 * smooth(10, 120, s); const hs = lv >= 2 ? 1 / 240 : 1 / 180; air.sub = clamp(Math.round(dt / hs), 2, lv >= 2 ? 8 : 5);
    if (snap) { const D = this.aloft; air.gx = -D.x * G; air.gy = -D.y * G; air.gz = -D.z * G; const f = smooth(1, 25, s); v2.copy(D).negate().lerp(v0, 0.72 * f).normalize(); v3.set(1, 0, 0).applyQuaternion(q); v3.set(0, 0, 1).applyQuaternion(q0.copy(q).multiply(rig.R[3])); v1.copy(v3).cross(Y).normalize(); for (const r of this.strips) r.reset(v2.x - v3.x * 0.1, v2.y, v2.z - v3.z * 0.1, 0, 0, 0); air.sub = 5; /* laid straight through a leaning body the cloth is thrown out by the limbs: let it come to rest before anyone sees it */ this.compose(dt, true, s, q); cape!.settle(this.guide); const dr = air.drag; for (let i = 0; i < 48; i++) { air.drag = i < 36 ? 14 : dr; air.ph += 0.12; cape!.step(1 / 60, air, this.guide); for (const r of this.strips) r.step(1 / 60, air); } }
    else { this.compose(dt, false, s, q); cape!.step(dt, air, this.guide); const sub = air.sub; air.sub = Math.max(2, sub - 1); for (const r of this.strips) r.step(dt, air); air.sub = sub; }
    cape!.render(dt, snap); for (const r of this.strips) r.render(dt, snap); this.capeTex.write(snap); this.stripTex.write(snap);
    /* how far has it lifted off his back: the mantle opens beneath it */
    const c = cape!, m = (c.nx >> 1) * 3, j = Math.round((0.30 / CAPE.len) * (c.ny - 1)) * c.nx * 3 + m; v0.set(c.p[j] - c.p[m], c.p[j + 1] - c.p[m + 1], c.p[j + 2] - c.p[m + 2]).applyQuaternion(q0.copy(q).multiply(rig.R[3]).invert()); const l = clamp(Math.atan2(-v0.z, -v0.y), 0, 1.3); this.lift += (l - this.lift) * (snap ? 1 : damp(dt, 0.05)); rig.capeLift = this.lift;
  }
}
const _m = new THREE.Matrix4(), _e = new THREE.Euler(); void Z;
export function createRider(ctx: Ctx): RiderAPI { return new Rider(ctx); }
