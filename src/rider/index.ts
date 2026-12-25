import * as THREE from 'three';
import type { Ctx, Realm, RiderAPI } from '../core/types';
import { MotionTracker } from '../core/gbuffer';
import { clamp, damp, smooth } from '../core/math';
import { loadRider, type Pin, type RiderMesh } from './mesh';
import { BONE, Rig } from './rig';
import { bodyMaterial } from './body';
import { riderUniforms } from './glsl';
import { Capsules, GridCloth, windPush, type Air } from './cloth';
import { Drape } from './drape';
import { TRAIN, capeGeometry, capeMaterial, cutWidth, loadCosmos, veilMaterial } from './cape';
import { Train } from './train';
import { haloGeometry, haloMaterial } from './halo';
import { boardGeometry, boardMaterial } from './board';
import { Contact, Embers, type Earth } from './trail';
import { Backlight } from './back';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); const v0 = V(), v1 = V(), v2 = V(), v3 = V(), q0 = Q(), q1 = Q(), GOLD = new THREE.Vector3(1.15, 0.70, 0.30), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** The rider: a star-mantled surfer-saint. Skeleton, cloth, halo, blade, and the light he leaves behind. */
export class Rider implements RiderAPI {
  readonly object = new THREE.Group(); readonly fx = new THREE.Group();
  /** milliseconds of script per frame, smoothed; for budgets */
  ms = 0;
  /** length of the train his mantle lays over the way he came: 1 = three body lengths, 0 = the cloth alone. Eased; set it every frame or once, a new realm starts at 1 */
  wake = 1;
  private root = new THREE.Group(); private cloth = new THREE.Group(); private meshes: THREE.Object3D[] = []; private lamp = new THREE.PointLight(0xffcb95, 8, 16, 2); private back: Backlight; private boardM = { value: new THREE.Matrix4() }; private wakeK = 1;
  private U; private R = riderUniforms(); private rig: Rig | null = null; private mesh: RiderMesh | null = null; private prevRoot = { value: new THREE.Matrix4() }; private prevCloth = { value: new THREE.Matrix4() }; private headInv = { value: new THREE.Matrix3() }; private anchor = { value: V() };
  private cape: GridCloth | null = null; private train!: Train; private veil: THREE.Mesh | null = null; private low = 0; /** the ground under him, his own copy: realms hand out one shared object, and whoever asks next (camera, landing) overwrites it */ private earth: Earth = { on: false, y: 0, n: new THREE.Vector3(0, 1, 0), kind: '', h: 1e6 }; private pins: Pin[] = []; private cut = { value: new THREE.Vector4(1.2, 0, 0, 0) }; private cosmos: { value: THREE.Texture | null } = { value: null }; private caps = new Capsules(13); private air: Air;
  private board!: THREE.Mesh; private track!: MotionTracker; private halo!: THREE.Mesh; private rings = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ringsP = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ang = [0, 0, 0, 0]; private angV = [0, 0, 0, 0]; private haloQ = Q(); private haloP = V(); private haloV = V(); private prevHalo = { value: new THREE.Matrix4() }; private haloM = { value: new THREE.Matrix4() };
  private embers!: Embers; private contact!: Contact; private spark = { value: new THREE.Color(1, 0.62, 0.3) }; private snap = true; private shown = true; private pulseT = 9; private lampK = 1; private spray = 0; private lift = 0; private acc1 = new THREE.Vector3(); private acc2 = new THREE.Vector3(); private drape!: Drape; private odd = 0; private lifted = 0; private turn = 0; private weight = 1; private aloft = new THREE.Vector3(0, 1, 0);
  constructor(private ctx: Ctx) {
    this.U = ctx.U; this.back = new Backlight(ctx); Object.assign(this.R, this.back.u); this.root.name = 'rider'; this.lamp.position.set(0, 1.62, 0.34); this.lamp.castShadow = false; this.root.add(this.lamp); this.object.add(this.root, this.cloth); this.air = { gx: 0, gy: 0, gz: 0, wx: 0, wy: 0, wz: 1, push: 0, ph: 0, fl: 0, drag: 1.5, caps: this.caps, sub: 5 };
    this.embers = new Embers(ctx, this.R, this.spark); this.contact = new Contact(ctx, this.R, this.boardM); this.fx.add(this.contact.mesh, this.contact.fan, this.embers.mesh);
    ctx.events.on('pulse', () => { this.pulseT = 0; }); ctx.events.on('land', e => { if (!this.rig) return; const k = clamp(e.speed / 22, 0.15, 1); this.contact.land(k); this.burst(Math.round(70 * k * ctx.quality.density), 3 + 5 * k, 5); }); ctx.events.on('surge', e => { if (e.on && this.rig) this.burst(Math.round(46 * ctx.quality.density), 5, 3.4); }); ctx.events.on('trickLanded', () => this.burst(Math.round(40 * ctx.quality.density), 5, 6));
  }
  private add(parent: THREE.Object3D, m: THREE.Mesh, depth?: THREE.Material) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (depth) m.customDepthMaterial = depth; parent.add(m); this.meshes.push(m); return m; }

  async init() {
    const { ctx, U, R } = this, lv = ctx.quality.level; let M: RiderMesh; try { const sky = loadCosmos(`${ctx.base}rider/cosmos.bin`).then(t => { this.cosmos.value = t; }, e => console.error('[rider] sky', e)); M = await loadRider(`${ctx.base}rider/rider${lv >= 2 ? 0 : 1}.bin`); await sky; } catch (e) { console.error('[rider]', e); return; } this.mesh = M;
    const rig = (this.rig = new Rig(ctx, M.bind, M.parent)); const own = { tBones: { value: rig.tex }, uPrevModel: this.prevRoot, uHeadInv: this.headInv }; const b = bodyMaterial(U, R, own, lv); this.add(this.root, new THREE.Mesh(M.geo, b.mat), b.depth).name = 'riderBody';
    /* the mantle: sewn on along both shoulders */
    const [cx, cy] = [[13, 19], [17, 23], [21, 29], [25, 35], [25, 35]][lv]; this.pins = M.pins(cx, 1.62, 0.125); this.cape = new GridCloth(cx, cy, cutWidth, { light: 1, bend: 0.10, shear: 0.35, skin: 0.014, flutter: 1, phase: 0 }); this.drape = new Drape(ctx, cy); this.train = new Train(this.cape, [16, 20, 28, 36, 36][lv]); const [gu, gv, gt] = [[20, 26, 18], [28, 34, 24], [44, 52, 36], [50, 57, 40], [72, 80, 60]][lv];
    const own2 = { tCl: { value: this.train.tex }, uClN: { value: new THREE.Vector2(cx, this.train.rows) }, uPrevCloth: this.prevCloth, uAnchor: this.anchor, uCut: this.cut, tCosmos: this.cosmos }, c = capeMaterial(U, R, own2, lv); { const v = (this.veil = new THREE.Mesh(capeGeometry(gu, gv, gt, cy, this.train.rows, true), veilMaterial(U, R, own2))); v.frustumCulled = false; v.renderOrder = 2; v.name = 'riderVeil'; v.matrixAutoUpdate = false; this.fx.add(v); } this.add(this.cloth, new THREE.Mesh(capeGeometry(gu, gv, gt, cy, this.train.rows), c.mat), c.depth).name = 'riderCape';
    /* blade */
    this.board = new THREE.Mesh(boardGeometry(lv)); this.track = new MotionTracker(this.board); this.board.material = boardMaterial(U, R, this.track.motion); this.add(this.root, this.board).name = 'riderBoard';
    /* halo */
    const h = haloMaterial(U, R, { uRg: { value: this.rings }, uRgP: { value: this.ringsP }, uPrevHalo: this.prevHalo, uHaloM: this.haloM }); this.halo = this.add(this.root, new THREE.Mesh(haloGeometry(lv), h.mat), h.depth) as THREE.Mesh; this.halo.name = 'riderHalo'; this.halo.castShadow = false; /* wires of two millimetres fall between the texels of any shadow map */ await this.back.warm(); this.setVisible(this.shown); this.snap = true;
  }
  attach(r: Realm) { const c = r.paths?.[0]?.color; this.spark.value.set(c ?? 0xffb35c); const l = Math.max(this.spark.value.r, this.spark.value.g, this.spark.value.b, 1e-3); this.spark.value.multiplyScalar(1 / l); this.wake = this.wakeK = 1; this.teleport(); }
  teleport() { this.snap = true; this.rig?.teleport(); this.track?.reset(); this.train?.clear(); this.embers.clear(); }
  /** hides the figure but keeps the lamp in the scene: a changing light count would recompile every material */
  setVisible(v: boolean) { this.shown = v; for (const m of this.meshes) m.visible = v; this.fx.visible = v; }

  private burst(n: number, speed: number, cone: number) { if (!this.shown || !this.rig) return; const p = this.ctx.player; v0.set(0, 0.35, 0.6).applyQuaternion(this.root.quaternion); v1.set(0, 0, 0.55).applyQuaternion(this.root.quaternion).add(this.root.position); this.embers.emit(n, this.U.uTime.value, v1, 0.6, p.vel, 0.92, v0, speed, cone); }

  update(dt: number) {
    const t0 = performance.now(); const { ctx, U, root, rig } = this, pl = ctx.player, R = this.R; if (!rig || !this.cape) { root.position.copy(pl.body); root.quaternion.copy(pl.quat); this.object.updateMatrixWorld(); return; } const snap = this.snap, still = dt <= 0 && !snap; this.back.update(root.position, pl.fwd, snap || ctx.rig.cut);
    this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld);
    root.quaternion.copy(pl.quat); this.signals(dt);
    /* a blade that floats knee-high belongs to nothing. He rides a hand's breadth above the ground; the higher he jumps the less is taken away, so nothing pops when he leaves or lands */
    { const E = this.earth, g = pl.ground && ctx.realm && (pl.mode === 'ride' || pl.mode === 'air') ? ctx.realm.ground(pl.body) : null; E.on = !!g; if (g) { E.y = g.y; E.n.copy(g.n).normalize(); E.kind = g.kind; E.h = pl.height; } const f = Math.max(0.4, pl.up.dot(E.n)), d = g ? (pl.body.y - E.y) * E.n.y : 0, c = this.clear(); let k = g && pl.height < 3 ? (Math.max(0, d - c) / f) * (1 - smooth(0.05, 1.7, pl.height)) : 0; if (snap) this.low = k; else { this.low += (k - this.low) * damp(dt, 0.05); /* never into the ground, whatever the springs say */ if (g) this.low = Math.min(this.low, (d - c * 0.55) / f); } this.low = Math.max(0, this.low); k = this.low; root.position.copy(pl.body).addScaledVector(pl.up, -k); this.cloth.position.copy(root.position); }
    rig.update(snap && dt <= 0 ? 1 / 60 : dt); this.board.position.copy(rig.boardP); this.board.quaternion.copy(rig.boardQ); this.placeHalo(dt, snap);
    this.object.updateMatrixWorld(true); this.haloM.value.copy(this.halo.matrixWorld); if (snap || still) { this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld); }
    this.track.update(); q0.copy(root.quaternion).multiply(rig.R[BONE.HEAD]).invert(); this.headInv.value.setFromMatrix4(_m.makeRotationFromQuaternion(q0)); this.anchor.value.copy(root.position);
    if (still) this.train.hold(); else this.simulate(dt, snap); if (this.veil) { this.veil.matrix.copy(this.cloth.matrixWorld); this.veil.matrixWorldNeedsUpdate = true; this.veil.visible = this.train.len > 0.08; }
    this.light(dt, still); this.snap = false; const e = performance.now() - t0; this.ms += (e - this.ms) * 0.05;
  }
  /** how high the board floats: over grass it must stay above the blades it bends */
  private clear() { const k = this.earth.kind; return (k === 'grass' ? 0.26 : k === 'water' ? 0.085 : 0.10) + 0.13 * Math.min(1, Math.abs(this.ctx.player.bank)) + 0.10 * (1 - smooth(1, 9, this.ctx.player.speed)); /* at rest it floats a little higher */ }
  /** one place for everything the light does */
  private signals(dt: number) {
    const { U } = this, pl = this.ctx.player, R = this.R; this.pulseT += dt; const s = pl.speed01, fl = pl.flow; R.uGoldE.value.copy(GOLD); R.uCosmos.value = 0.85; R.uSeam.value.set(0.22 + 0.30 * smooth(0.05, 1.2, s) + 0.45 * fl + 0.5 * pl.surge, (0.25 + 0.9 * fl) * (1 - 0.6 * U.uBeat.value.w), this.pulseT * 2.9, this.pulseT < 3 ? 3.4 * Math.exp(-this.pulseT * 1.3) : 0); R.uRide.value.set(clamp(s, 0, 1.6), clamp(pl.surge), Math.abs(pl.carve) * smooth(0.1, 0.7, s), this.pulseT < 3 ? Math.exp(-this.pulseT * 3.4) : 0);
  }
  private light(dt: number, still: boolean) {
    const pl = this.ctx.player, R = this.R.uRide.value, U = this.U; const k = 0.62 + 0.30 * clamp(R.x) + 0.45 * pl.flow + 0.45 * R.y + 0.22 * U.uBeat.value.x * (0.4 + pl.flow) + 2.0 * R.w; this.lampK += (k - this.lampK) * (still ? 0 : damp(Math.max(dt, 1e-3), R.w > 0.5 ? 0.02 : 0.08)); /* under a strong sun his lamp is only a breath: a pool of light on noon sand has no reason */ const sc = U.uSunCol.value as any, day = smooth(3, 8, ((sc.r ?? sc.x) + (sc.g ?? sc.y) + (sc.b ?? sc.z)) / 3); const I = this.shown ? 8.5 * this.lampK * (1 - 0.78 * day) : 0; this.lamp.intensity = I; const c = this.lamp.color; U.uRiderLight.value.set((c.r * I) / Math.PI, (c.g * I) / Math.PI, (c.b * I) / Math.PI, 16);
    this.boardM.value.copy(this.board.matrixWorld); this.R.uBlade.value.copy(this.board.matrixWorld).invert(); this.rig!.soles(this.R.uSole.value); this.wakeK = this.snap ? this.wake : this.wakeK + (clamp(this.wake) - this.wakeK) * (still ? 0 : damp(Math.max(dt, 1e-3), 0.4));
    if (still || !this.shown) { this.contact.update(0, this.root.position, this.root.quaternion, this.earth); return; }
    /* where the train thins out its stars come loose and stay lying on his way */
    this.spray += dt * (170 + 120 * R.y + 60 * R.z) * smooth(5, 18, pl.speed) * this.wakeK * this.ctx.quality.density; const n = Math.min(12, Math.floor(this.spray)); if (n > 0) { this.spray = Math.min(1, this.spray - n); const T = this.train, nx = this.cape!.nx, first = this.cape!.ny + 2, all = T.rows - first; v3.set(0, 0.25, 0); for (let i = 0; i < n; i++) { this.odd = (this.odd + 0.6180339887) % 1; const u = (this.odd * 37.7) % 1, row = first + Math.min(all - 1, Math.floor(all * Math.pow(this.odd, 0.7))), k = (row * nx + Math.min(nx - 1, Math.floor(u * nx))) * 4; v0.set(T.d[k], T.d[k + 1], T.d[k + 2]).add(this.cloth.position); this.embers.emit(1, U.uTime.value, v0, 0.16, pl.vel, 0.02, v3, 0.3, 0.35, true); } }
    if (this.earth.on && pl.mode === 'ride') { this.lifted += dt * (9 + 34 * smooth(2, 16, pl.speed) + 40 * R.z) * this.ctx.quality.density; const k = Math.floor(this.lifted); if (k > 0) { this.lifted -= k; for (let i = 0; i < Math.min(k, 6); i++) { const a = (this.turn += 2.39996), c = Math.cos(a), t = Math.sin(a); v0.set(c * 0.24, 0, t * 0.72).applyQuaternion(this.root.quaternion).add(this.root.position); v0.y = this.earth.y + 0.10; v3.set(c, 0.55, t).applyQuaternion(this.root.quaternion); this.embers.emit(1, U.uTime.value, v0, 0.10, pl.vel, 0.30, v3, 1.7, 0.5); } } }
    this.embers.flush(); this.contact.update(dt, this.root.position, this.root.quaternion, this.earth);
  }
  private placeHalo(dt: number, snap: boolean) {
    const rig = this.rig!, pl = this.ctx.player, H = this.halo; const hq = rig.R[BONE.HEAD]; v0.set(0, 0.182, -0.255).applyQuaternion(hq).add(rig.X[BONE.HEAD]); // centre, behind the hood
    const still = dt <= 0; if (snap) { this.haloP.copy(v0); this.haloV.set(0, 0, 0); this.haloQ.copy(hq); } else if (!still) { const w = 27, n = Math.max(1, Math.ceil(dt * w)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(v0).sub(this.haloP).multiplyScalar(w * w).addScaledVector(this.haloV, -1.35 * w); this.haloV.addScaledVector(v1, h); this.haloP.addScaledVector(this.haloV, h); } v1.copy(this.haloP).sub(v0); if (v1.length() > 0.05) this.haloP.copy(v0).addScaledVector(v1, 0.05 / v1.length()); this.haloQ.slerp(hq, damp(dt, 0.075)); }
    H.position.copy(this.haloP); H.quaternion.copy(this.haloQ).multiply(q1.setFromAxisAngle(Y, Math.PI)); for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
    if (!still || snap) { const s = clamp(pl.speed01, 0, 2), b = this.U.uBeat.value, k = 1 + 2.2 * this.R.uRide.value.w; const want = [0.05 + 0.05 * s, -(0.11 + 0.22 * s + 0.35 * pl.surge) * k, 0.035 + 0.05 * s, 0]; for (let i = 0; i < 3; i++) { this.angV[i] += (want[i] - this.angV[i]) * (snap ? 1 : damp(dt, 0.5)); this.ang[i] += this.angV[i] * dt; } const dial = -1.9 + 1.55 * s + 0.05 * b.x; this.ang[3] += (dial - this.ang[3]) * (snap ? 1 : damp(dt, 0.22)); // the rule reads his speed
      const t = this.ctx.time; const set = (i: number, tx: number, ty: number) => this.rings[i].setFromMatrix4(_m.makeRotationFromEuler(_e.set(tx, ty, -this.ang[i], 'XYZ'))); set(0, 0, 0); set(1, 0.10 * Math.sin(t * 0.31), 0.12 * Math.sin(t * 0.23 + 1)); set(2, 0, 0); set(3, 0.16 * Math.sin(t * 0.27 + 2), 0.13 * Math.sin(t * 0.37)); }
    if (still || snap) for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
  }
  /** the line the mantle should fall in now */
  private hang(dt: number, snap: boolean, s: number, q: THREE.Quaternion) { const D = this.drape, c = this.cape!, P = c.pin, pl = this.ctx.player; D.floor = this.earth.on && pl.height < 0.6 ? 0.09 - this.clear() - P[(c.nx >> 1) * 3 + 1] : -9; D.update(dt, snap, s, q, P); c.len = D.len; this.cut.value.x = D.len; this.cut.value.z = D.go; }
  private simulate(dt: number, snap: boolean) {
    const { U, air, caps, cape } = this, rig = this.rig!, pl = this.ctx.player, q = this.root.quaternion, X = rig.X, B = BONE; const lv = this.ctx.quality.level;
    /* everything the cloth may touch, turned into the rider's non-rotating frame */
    caps.begin(); const W = (i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => caps.set(i, v2.copy(a).applyQuaternion(q), v3.copy(b).applyQuaternion(q), r); const at = (b: number, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyQuaternion(rig.R[b]).add(X[b]);
    W(0, X[1], at(3, 0, 0.06, -0.005, v1), 0.136); W(1, X[B.ARM], X[B.ARM + 16], 0.098); W(2, X[B.THIGH], X[B.THIGH + 6], 0.120); W(3, at(5, 0, 0.05, -0.050, v0), at(5, 0, 0.15, -0.045, v1), 0.128); for (let s = 0; s < 2; s++) { W(4 + s * 4, X[B.ARM + s * 16], X[B.FORE + s * 16], 0.056); W(5 + s * 4, X[B.FORE + s * 16], /* as far as the fingers reach */ v1.copy(X[B.HAND + s * 16]).sub(X[B.FORE + s * 16]).multiplyScalar(0.50).add(X[B.HAND + s * 16]), 0.056); W(6 + s * 4, X[B.THIGH + s * 6], X[B.SHIN + s * 6], 0.086); W(7 + s * 4, X[B.SHIN + s * 6], X[B.FOOT + s * 6], 0.058); } W(12, v0.set(0, -0.045, -0.85).applyQuaternion(rig.boardQ), v1.set(0, -0.045, 0.72).applyQuaternion(rig.boardQ), 0.075); caps.end(snap);
    /* pins */
    const k = this.pins.length; for (let i = 0; i < k; i++) { const p = this.pins[i]; rig.skin(p.p, p.b, p.w, v0); rig.skin(p.n, p.b, p.w, v1, true).normalize(); v0.addScaledVector(v1, 0.0075).applyQuaternion(q); v0.toArray(cape!.pin, i * 3); }
    /* air: strong, but it saturates, so that 400 m/s is only a little wilder than 60 */
    const wd = U.uWind.value; v0.set(wd.x, wd.y, wd.z).sub(pl.vel); const s = v0.length(); if (s > 1e-3) v0.divideScalar(s); air.wx = v0.x; air.wy = v0.y; air.wz = v0.z; const dive = pl.mode === 'dive', fly = pl.mode === 'fly'; const t = this.ctx.time; const gust = 1 + 0.35 * wd.w * Math.sin(t * 1.7 + 0.8 * Math.sin(t * 0.63)); air.push = windPush(s) * (dive ? 1.1 : 1);
    /* on the surface the cape keeps its weight: it hangs in a curve at cruising speed and streams only when he surges, so that from behind it reads as a cape and not as a tablecloth */
    this.weight += ((pl.mode === 'ride' ? 1 : fly ? 0.6 : 0) - this.weight) * (snap ? 1 : damp(dt, 0.3)); const most = 7.5 + 4 * smooth(26, 90, s) + 10 * clamp(pl.surge), heavy = most * (1 - Math.exp(-air.push / most)); air.push = (air.push + (heavy - air.push) * this.weight) * gust; const G = 9.8 * (dive ? 0.06 : fly ? 0.80 : 1); /* rough ground jolts him every frame; the cloth only feels the blows that last */ v1.copy(pl.accel); { const a = v1.length(); if (a > 60) v1.multiplyScalar(60 / a); const k = snap ? 1 : damp(dt, 0.055); this.acc1.lerp(v1, k); this.acc2.lerp(this.acc1, k); v1.copy(this.acc2); } const al = v1.length(); if (al > 42) v1.multiplyScalar(42 / al); /* down is where the world is, except on walls and ceilings (the tunnel), where it is where the board is */ const A = this.aloft.set(0, 1, 0).lerp(pl.up, 1 - smooth(0.55, 0.92, pl.up.y)).normalize(); const lift = -0.4 * v1.dot(A), fall = Math.min(lift - G, -(0.35 + 0.55 * this.weight) * G) - lift; /* in a jump it may float, on a surface it keeps its weight */ air.gx = -v1.x * 0.4 + A.x * fall; air.gy = -v1.y * 0.4 + A.y * fall; /* a wind from behind presses the cape to the back, it does not throw it over the head */ { v2.set(0, 0, -1).applyQuaternion(q); const tail = Math.max(0, v0.dot(v2)) * (1 - smooth(14, 40, s)); air.push *= 1 - 0.7 * tail; air.wy = Math.min(air.wy, 0.2 + 0.8 * smooth(6, 20, s)); } air.gz = -v1.z * 0.4 + A.z * fall; if (fly) { v2.copy(pl.up).multiplyScalar(-G * 0.5); air.gx += v2.x; air.gy += v2.y + G * 0.5; air.gz += v2.z; }
    const hz = dive ? 0.45 : 0.55 + 2.3 * smooth(1, 60, s); air.ph += dt * Math.PI * 2 * hz; air.fl = (0.5 + 0.40 * air.push) * (dive ? 0.5 : 1); air.push *= 0.6; air.drag = dive ? 5 : 3.0 + 3.0 * smooth(4, 30, s); const hs = lv >= 2 ? 1 / 240 : 1 / 180; air.sub = clamp(Math.round(dt / hs), 2, lv >= 2 ? 8 : 5);
    if (snap) { const D = this.aloft; air.gx = -D.x * G; air.gy = -D.y * G; air.gz = -D.z * G; air.sub = 5; /* laid straight through a leaning body the cloth is thrown out by the limbs: let it come to rest before anyone sees it */ this.hang(dt, true, s, q); cape!.settle(this.drape.guide); const dr = air.drag; for (let i = 0; i < 48; i++) { air.drag = i < 36 ? 14 : dr; air.ph += 0.12; this.hang(1 / 60, false, s, q); cape!.step(1 / 60, air, this.drape.guide); } air.drag = dr; }
    else { this.hang(dt, false, s, q); cape!.step(dt, air, this.drape.guide); }
    cape!.render(dt, snap);
    /* from the hem on it lies along his way */
    { const g = this.earth, near = g.on && pl.height < 3, hug = near ? 1 - smooth(0.25, 1.6, pl.height) : pl.mode === 'ride' ? 1 : 0, o = this.cloth.position; if (near) /* the foot of the perpendicular on the ground, not the point below him: he leans, slopes lean too */ v0.copy(o).addScaledVector(g.n, (pl.body.x - o.x) * g.n.x + (g.y - o.y) * g.n.y + (pl.body.z - o.z) * g.n.z); else v0.copy(o).addScaledVector(pl.up, pl.mode === 'ride' ? -0.1 : 0); v1.copy(near ? g.n : pl.up); const lift = 0.055 + (g.kind === 'grass' ? 0.30 : g.kind === 'water' ? 0.05 : 0), want = (TRAIN * smooth(5, 21, pl.speed) + 1.4 * clamp(pl.surge) * smooth(24, 60, pl.speed)) * (1 - 0.66 * this.drape.kAir * (1 - clamp(pl.surge))) * this.wakeK;
      this.train.write(dt, snap, o, pl.vel, v0, v1, hug, lift, want, this.drape.guide.left > this.drape.guide.right ? -1 : 1, Math.max(this.drape.kAir, 0.6 * clamp(pl.surge)), clamp(pl.surge)); const S = cape!.len + this.train.len; this.cut.value.y = this.train.len; this.cut.value.w = Math.min(4.6, 0.64 * S) * smooth(0.6, 2.0, this.train.len); }
    /* how far has it lifted off his back: the mantle opens beneath it */
    const c = cape!, m = (c.nx >> 1) * 3, j = Math.max(1, Math.round((0.30 / c.len) * (c.ny - 1))) * c.nx * 3 + m; v0.set(c.p[j] - c.p[m], c.p[j + 1] - c.p[m + 1], c.p[j + 2] - c.p[m + 2]).applyQuaternion(q0.copy(q).multiply(rig.R[3]).invert()); const l = clamp(Math.atan2(-v0.z, -v0.y), 0, 1.3); this.lift += (l - this.lift) * (snap ? 1 : damp(dt, 0.05)); rig.capeLift = this.lift;
  }
}
const _m = new THREE.Matrix4(), _e = new THREE.Euler(); void Z;
export function createRider(ctx: Ctx): RiderAPI { return new Rider(ctx); }
