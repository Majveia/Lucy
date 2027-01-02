import * as THREE from 'three';
import type { Ctx, Realm, RiderAPI } from '../core/types';
import { MotionTracker } from '../core/gbuffer';
import { clamp, damp, smooth } from '../core/math';
import { loadRider, type Pin, type RiderMesh } from './mesh';
import { BONE, Rig } from './rig';
import { bodyMaterial } from './body';
import { riderUniforms } from './glsl';
import { Capsules, GridCloth, type Air } from './cloth';
import { Mantle } from './mantle';
import { capeGeometry, capeMaterial, loadCosmos } from './cape';
import { haloGeometry, haloMaterial } from './halo';
import { boardGeometry, boardMaterial } from './board';
import { Contact, Embers, type Earth } from './trail';
import { Backlight } from './back';
import { shield } from './shield';
import { Wake } from './wake';
import { Sash } from './sash';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(); const v0 = V(), v1 = V(), v2 = V(), v3 = V(), q0 = Q(), q1 = Q(), GOLD = new THREE.Vector3(1.15, 0.70, 0.30), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** The rider: a star-mantled surfer-saint. Skeleton, cloth, halo, blade, and the light he leaves behind. */
export class Rider implements RiderAPI {
  readonly object = new THREE.Group(); readonly fx = new THREE.Group();
  /** milliseconds of script per frame, smoothed; for budgets */
  ms = 0;
  /** strength of the light he leaves on the ground behind him, 0..1; a new realm starts at 1 */
  wake = 1;
  private root = new THREE.Group(); private cloth = new THREE.Group(); private meshes: THREE.Object3D[] = []; private lamp = new THREE.PointLight(0xffcb95, 8, 16, 2); private back: Backlight; private boardM = { value: new THREE.Matrix4() }; private wakeK = 1;
  private U; private R = riderUniforms(); private rig: Rig | null = null; private mesh: RiderMesh | null = null; private prevRoot = { value: new THREE.Matrix4() }; private prevCloth = { value: new THREE.Matrix4() }; private headInv = { value: new THREE.Matrix3() }; private anchor = { value: V() };
  private cape: GridCloth | null = null; private mantle!: Mantle; private low = 0; /** the ground under him, his own copy: realms hand out one shared object, and whoever asks next (camera, landing) overwrites it */ private earth: Earth = { on: false, y: 0, n: new THREE.Vector3(0, 1, 0), kind: '', h: 1e6 }; private pins: Pin[] = []; private cut = { value: new THREE.Vector4(1.4, 1.4, 1.4, 0) }; /** share of the cloth that is torn: standing only the hem, in the air a third */ private torn = { value: 0.1 }; private cosmos: { value: THREE.Texture | null } = { value: null }; private caps = new Capsules(11); private air: Air;
  private board!: THREE.Mesh; private track!: MotionTracker; private halo!: THREE.Mesh; private rings = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ringsP = Array.from({ length: 4 }, () => new THREE.Matrix3()); private ang = [0, 0, 0, 0]; private angV = [0, 0, 0, 0]; private haloQ = Q(); private haloP = V(); private haloV = V(); /** which side of it the lens sees, and how far it has turned there */ private face = 1; private faceK = 0; private prevHalo = { value: new THREE.Matrix4() }; private haloM = { value: new THREE.Matrix4() };
  private embers!: Embers; private contact!: Contact; private trail!: Wake; private sash!: Sash; private spark = { value: new THREE.Color(1, 0.62, 0.3) }; private snap = true; private shown = true; private pulseT = 9; private lampK = 1; private spray = 0; private level = 0.24; private acc1 = new THREE.Vector3(); private acc2 = new THREE.Vector3(); private lifted = 0; private turn = 0;
  constructor(private ctx: Ctx) {
    this.U = ctx.U; this.back = new Backlight(ctx); Object.assign(this.R, this.back.u); this.root.name = 'rider'; this.lamp.position.set(0, 1.62, 0.34); this.lamp.castShadow = false; this.root.add(this.lamp); this.object.add(this.root, this.cloth); this.air = { gx: 0, gy: 0, gz: 0, drag: 8, caps: this.caps, sub: 5, floor: { on: false, x: 0, y: 1, z: 0, h: 0 } };
    this.embers = new Embers(ctx, this.R, this.spark); this.contact = new Contact(ctx, this.R, this.boardM); this.trail = new Wake(ctx, this.R, this.contact.u); this.fx.add(this.contact.mesh, this.embers.mesh, this.trail.mesh);
    ctx.events.on('pulse', () => { this.pulseT = 0; }); ctx.events.on('land', e => { if (!this.rig) return; const k = clamp(e.speed / 22, 0.15, 1); this.contact.land(k); this.burst(Math.round(70 * k * ctx.quality.density), 3 + 5 * k, 5); }); ctx.events.on('surge', e => { if (e.on && this.rig) this.burst(Math.round(46 * ctx.quality.density), 5, 3.4); }); ctx.events.on('trickLanded', () => this.burst(Math.round(40 * ctx.quality.density), 5, 6));
  }
  private add(parent: THREE.Object3D, m: THREE.Mesh, depth?: THREE.Material) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (depth) m.customDepthMaterial = depth; parent.add(m); this.meshes.push(m); return m; }

  async init() {
    const { ctx, U, R } = this, lv = ctx.quality.level; let M: RiderMesh; try { const sky = loadCosmos(`${ctx.base}rider/cosmos.bin`).then(t => { this.cosmos.value = t; }, e => console.error('[rider] sky', e)); M = await loadRider(`${ctx.base}rider/rider${lv >= 2 ? 0 : 1}.bin`); await sky; } catch (e) { console.error('[rider]', e); return; } this.mesh = M;
    const rig = (this.rig = new Rig(ctx, M.bind, M.parent)); const own = { tBones: { value: rig.tex }, uPrevModel: this.prevRoot, uHeadInv: this.headInv }; const b = bodyMaterial(U, R, own, lv); this.add(this.root, new THREE.Mesh(M.geo, b.mat), b.depth).name = 'riderBody';
    /* the mantle: sewn on round his left shoulder, from its front over the back to the right shoulder blade */
    const [cx, cy, K] = [[11, 24, 4], [13, 28, 5], [15, 33, 5], [17, 38, 6], [17, 38, 6]][lv], [gu, gv] = [[30, 34], [40, 44], [60, 62], [76, 72], [100, 96]][lv]; this.pins = M.pins(cx, K); this.cape = new GridCloth(cx, cy, K); this.mantle = new Mantle(ctx, this.cape);
    const own2 = { tCl: { value: this.cape.tex }, uClN: { value: new THREE.Vector2(cx, cy) }, uPrevCloth: this.prevCloth, uAnchor: this.anchor, uCut: this.cut, uTorn: this.torn, tCosmos: this.cosmos }, c = capeMaterial(U, R, own2, lv); this.add(this.cloth, new THREE.Mesh(capeGeometry(gu, gv, cy), c.mat), c.depth).name = 'riderCape';
    this.sash = new Sash(U, R); this.add(this.cloth, this.sash.mesh, this.sash.depth);
    /* blade */
    this.board = new THREE.Mesh(boardGeometry(lv)); this.track = new MotionTracker(this.board); this.board.material = boardMaterial(U, R, this.track.motion); this.add(this.root, this.board).name = 'riderBoard';
    /* halo */
    const h = haloMaterial(U, R, { uRg: { value: this.rings }, uRgP: { value: this.ringsP }, uPrevHalo: this.prevHalo, uHaloM: this.haloM }); this.halo = this.add(this.root, new THREE.Mesh(haloGeometry(lv), h.mat), h.depth) as THREE.Mesh; this.halo.name = 'riderHalo'; this.halo.castShadow = false; /* wires of two millimetres fall between the texels of any shadow map */ await this.back.warm(); this.setVisible(this.shown); this.snap = true;
  }
  attach(r: Realm) { const c = r.paths?.[0]?.color; this.spark.value.set(c ?? 0xffb35c); const l = Math.max(this.spark.value.r, this.spark.value.g, this.spark.value.b, 1e-3); this.spark.value.multiplyScalar(1 / l); this.wake = this.wakeK = 1; shield(r, { lin: this.contact.u.tLinC, blade: this.R.uBlade }); this.teleport(); }
  teleport() { this.snap = true; this.rig?.teleport(); this.track?.reset(); this.embers.clear(); this.trail.clear(); }
  /** hides the figure but keeps the lamp in the scene: a changing light count would recompile every material */
  setVisible(v: boolean) { this.shown = v; for (const m of this.meshes) m.visible = v; this.fx.visible = v; }

  private burst(n: number, speed: number, cone: number) { if (!this.shown || !this.rig) return; const p = this.ctx.player; v0.set(0, 0.35, 0.6).applyQuaternion(this.root.quaternion); v1.set(0, 0, 0.55).applyQuaternion(this.root.quaternion).add(this.root.position); this.embers.emit(n, this.U.uTime.value, v1, 0.6, p.vel, 0.92, v0, speed, cone); }

  update(dt: number) {
    const t0 = performance.now(); const { ctx, U, root, rig } = this, pl = ctx.player, R = this.R; if (!rig || !this.cape) { root.position.copy(pl.body); root.quaternion.copy(pl.quat); this.object.updateMatrixWorld(); return; } const snap = this.snap, still = dt <= 0 && !snap; this.back.update(root.position, pl.fwd, snap || ctx.rig.cut);
    this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld);
    root.quaternion.copy(pl.quat);
    /* the player leans up to sixty-four degrees, and keeps leaning in the air. A body that does the same lies on its side: he takes a fifth of it back on the ground, more than half of it aloft */
    { const k = pl.trick ? 0 : pl.mode === 'air' ? 0.62 : pl.mode === 'ride' ? 0.24 : 0.15; this.level += (k - this.level) * (snap ? 1 : damp(dt, 0.14)); root.quaternion.premultiply(q0.setFromAxisAngle(pl.fwd, -pl.bank * this.level)); rig.bank = pl.bank * (1 - this.level); rig.quat.copy(root.quaternion); } this.signals(dt);
    /* a blade that floats knee-high belongs to nothing. He rides a hand's breadth above the ground; the higher he jumps the less is taken away, so nothing pops when he leaves or lands */
    { const E = this.earth, g = pl.ground && ctx.realm && (pl.mode === 'ride' || pl.mode === 'air') ? ctx.realm.ground(pl.body) : null; E.on = !!g; if (g) { E.y = g.y; E.n.copy(g.n).normalize(); E.kind = g.kind; E.h = pl.height; } const f = Math.max(0.4, pl.up.dot(E.n)), d = g ? (pl.body.y - E.y) * E.n.y : 0, c = this.clear(); let k = g && pl.height < 3 ? (Math.max(0, d - c) / f) * (1 - smooth(0.05, 1.7, pl.height)) : 0; if (snap) this.low = k; else { this.low += (k - this.low) * damp(dt, 0.05); /* never into the ground, whatever the springs say */ if (g) this.low = Math.min(this.low, (d - c * 0.90) / f); } this.low = Math.max(0, this.low); k = this.low; root.position.copy(pl.body).addScaledVector(pl.up, -k); this.cloth.position.copy(root.position);
      /* the blade lies on the ground as it is there, not across it: height over the ground at nose, tail and both rails, and the turn that makes them equal. Standing, all of it and the tail a little deeper, his weight is on the back foot; on the way half of the pitch, for the lean belongs to him */
      const rest = g ? 1 - smooth(1, 7, pl.speed) : 0, low = g && pl.height < 1.4 ? 1 : 0; let sink = 0, cant = 0; if (low && ctx.realm) { const q = root.quaternion, over = (x: number, z: number) => { v0.set(x, 0, z).applyQuaternion(q).add(root.position); const y = v0.y, t = ctx.realm!.ground(v0); return t ? (y - t.y) * E.n.y : NaN; }; const N = over(0, -0.92), T = over(0, 0.78); const w = rest + (1 - rest) * 0.5 * clamp(1 - Math.abs(rig.bank) * 1.6); if (N === N && T === T) { const even = Math.asin(clamp((T - N) / 1.70, -0.45, 0.45)), tail = E.kind === 'sand' ? Math.asin(clamp((T - 0.045) / 0.78, -0.10, 0.24)) : even; sink = (clamp((even * 180) / Math.PI, -18, 18) * w * (1 - rest) + ((tail * 180) / Math.PI) * rest); } if (rest > 0.02) { const l = over(-0.23, 0.15), r = over(0.23, 0.15); if (l === l && r === r) cant = clamp((Math.asin(clamp((r - l) / 0.46, -0.5, 0.5)) * 180) / Math.PI, -24, 24) * rest; } /* the shared answer belongs to the player again */ ctx.realm.ground(pl.body); } const ks = snap ? 1 : damp(dt, rest > 0.5 ? 0.16 : 0.07); rig.sink += (sink - rig.sink) * ks; rig.cant += (cant - rig.cant) * ks; }
    rig.update(snap && dt <= 0 ? 1 / 60 : dt); this.board.position.copy(rig.boardP); this.board.quaternion.copy(rig.boardQ); this.placeHalo(dt, snap);
    this.object.updateMatrixWorld(true); this.haloM.value.copy(this.halo.matrixWorld); if (snap || still) { this.prevRoot.value.copy(root.matrixWorld); this.prevCloth.value.copy(this.cloth.matrixWorld); this.prevHalo.value.copy(this.halo.matrixWorld); }
    this.track.update(); q0.copy(root.quaternion).multiply(rig.R[BONE.HEAD]).invert(); this.headInv.value.setFromMatrix4(_m.makeRotationFromQuaternion(q0)); this.anchor.value.copy(root.position);
    if (still) { this.cape.keep(); this.sash.keep(); } else this.simulate(dt, snap);
    this.light(dt, still); this.snap = false; const e = performance.now() - t0; this.ms += (e - this.ms) * 0.05;
  }
  /** how high the board's middle lies above the ground; its sole is six centimetres lower. In sand it is pressed in a finger deep, on the way it skims, in a lean the loaded rail stays two fingers deep in it. Over stone and water it hangs a hand above them, and its shadow says so; over grass it floats on the blades */
  private clear() { const k0 = this.earth.kind, k = k0 === 'ice' || k0 === 'light' ? 'stone' : k0; const b = Math.min(1.2, Math.abs(this.rig?.bank ?? 0)), run = smooth(1, 9, this.ctx.player.speed), soft = k === 'stone' ? 0 : 1; return (k === 'grass' ? 0.17 + 0.06 * run : k === 'stone' ? 0.175 - 0.015 * run : k === 'water' ? 0.13 - 0.03 * run : 0.050 + 0.030 * run) + (0.235 - 0.015 * soft) * Math.sin(b) * (k === 'stone' ? 0.8 : 1); }
  /** one place for everything the light does */
  private signals(dt: number) {
    const { U } = this, pl = this.ctx.player, R = this.R; this.pulseT += dt; const s = pl.speed01, fl = pl.flow; R.uGoldE.value.copy(GOLD); R.uCosmos.value = 0.85; R.uSeam.value.set(0.22 + 0.30 * smooth(0.05, 1.2, s) + 0.45 * fl + 0.5 * pl.surge, (0.25 + 0.9 * fl) * (1 - 0.6 * U.uBeat.value.w), this.pulseT * 2.9, this.pulseT < 3 ? 3.4 * Math.exp(-this.pulseT * 1.3) : 0); R.uRide.value.set(clamp(s, 0, 1.6), clamp(pl.surge), Math.abs(pl.carve) * smooth(0.1, 0.7, s), this.pulseT < 3 ? Math.exp(-this.pulseT * 3.4) : 0);
  }
  private light(dt: number, still: boolean) {
    const pl = this.ctx.player, R = this.R.uRide.value, U = this.U; const k = 0.62 + 0.30 * clamp(R.x) + 0.45 * pl.flow + 0.45 * R.y + 0.22 * U.uBeat.value.x * (0.4 + pl.flow) + 2.0 * R.w; this.lampK += (k - this.lampK) * (still ? 0 : damp(Math.max(dt, 1e-3), R.w > 0.5 ? 0.02 : 0.08)); /* under a strong sun his lamp is only a breath: a pool of light on noon sand has no reason */ const sc = U.uSunCol.value as any, day = smooth(3, 8, ((sc.r ?? sc.x) + (sc.g ?? sc.y) + (sc.b ?? sc.z)) / 3); const I = this.shown ? 8.5 * this.lampK * (1 - 0.78 * day) : 0; this.lamp.intensity = I; const c = this.lamp.color; U.uRiderLight.value.set((c.r * I) / Math.PI, (c.g * I) / Math.PI, (c.b * I) / Math.PI, 16);
    this.boardM.value.copy(this.board.matrixWorld); this.R.uBlade.value.copy(this.board.matrixWorld).invert(); this.rig!.soles(this.R.uSole.value); this.wakeK = this.snap ? this.wake : this.wakeK + (clamp(this.wake) - this.wakeK) * (still ? 0 : damp(Math.max(dt, 1e-3), 0.4));
    if (still || !this.shown) { this.contact.update(0, this.root.position, this.root.quaternion, this.earth); return; }
    if (this.earth.on && pl.mode === 'ride') { this.lifted += dt * 34 * R.z * this.ctx.quality.density; const k = Math.floor(this.lifted); if (k > 0) { this.lifted -= k; for (let i = 0; i < Math.min(k, 6); i++) { const a = (this.turn += 2.39996), c = Math.cos(a), t = Math.sin(a); v0.set(c * 0.24, 0, t * 0.72).applyQuaternion(this.root.quaternion).add(this.root.position); v0.y = this.earth.y + 0.10; v3.set(c, 0.55, t).applyQuaternion(this.root.quaternion); this.embers.emit(1, U.uTime.value, v0, 0.10, pl.vel, 0.30, v3, 1.7, 0.5); } } }
    this.embers.flush(); this.contact.update(dt, this.root.position, this.root.quaternion, this.earth);
  }
  private placeHalo(dt: number, snap: boolean) {
    const { ctx } = this, rig = this.rig!, pl = ctx.player, H = this.halo; const hq = rig.R[BONE.HEAD]; v0.set(0, 0.182, -0.255).applyQuaternion(hq).add(rig.X[BONE.HEAD]); // centre, behind the hood
    const still = dt <= 0; if (snap) { this.haloP.copy(v0); this.haloV.set(0, 0, 0); this.haloQ.copy(hq); } else if (!still) { const w = 27, n = Math.max(1, Math.ceil(dt * w)), h = dt / n; for (let i = 0; i < n; i++) { v1.copy(v0).sub(this.haloP).multiplyScalar(w * w).addScaledVector(this.haloV, -1.35 * w); this.haloV.addScaledVector(v1, h); this.haloP.addScaledVector(this.haloV, h); } v1.copy(this.haloP).sub(v0); if (v1.length() > 0.05) this.haloP.copy(v0).addScaledVector(v1, 0.05 / v1.length()); this.haloQ.slerp(hq, damp(dt, 0.075)); }
    H.position.copy(this.haloP); H.quaternion.copy(this.haloQ).multiply(q1.setFromAxisAngle(Y, Math.PI));
    /* seen from the side it would be a rope over his shoulder: it opens towards the lens and never closes to less than 35 degrees. Which face it shows is decided late, so it does not flicker on the edge */
    { const c = v2.copy(ctx.camera.position).sub(this.root.position).applyQuaternion(q0.copy(this.root.quaternion).invert()).sub(H.position).normalize(), n = v3.copy(Z).applyQuaternion(H.quaternion), d = clamp(n.dot(c), -1, 1); if (snap || Math.abs(d) > 0.10) this.face = Math.sign(d) || 1; this.faceK += (this.face - this.faceK) * (snap || this.faceK === 0 ? 1 : still ? 0 : damp(dt, 0.12)); const S = Math.sin((36 * Math.PI) / 180), to = this.faceK * Math.sqrt(S * S + (1 - S * S) * d * d), x = v1.crossVectors(n, c); if (x.lengthSq() > 1e-6 && Math.abs(to) > Math.abs(d)) { const a = Math.acos(d) - Math.acos(clamp(to, -1, 1)); H.quaternion.premultiply(q0.setFromAxisAngle(x.normalize(), a)); } } for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
    if (!still || snap) { const s = clamp(pl.speed01, 0, 2), b = this.U.uBeat.value, k = 1 + 2.2 * this.R.uRide.value.w; const want = [0.05 + 0.05 * s, -(0.11 + 0.22 * s + 0.35 * pl.surge) * k, 0.035 + 0.05 * s, 0]; for (let i = 0; i < 3; i++) { this.angV[i] += (want[i] - this.angV[i]) * (snap ? 1 : damp(dt, 0.5)); this.ang[i] += this.angV[i] * dt; } const dial = -1.9 + 1.55 * s + 0.05 * b.x; this.ang[3] += (dial - this.ang[3]) * (snap ? 1 : damp(dt, 0.22)); // the rule reads his speed
      const t = this.ctx.time; const set = (i: number, tx: number, ty: number) => this.rings[i].setFromMatrix4(_m.makeRotationFromEuler(_e.set(tx, ty, -this.ang[i], 'XYZ'))); set(0, 0, 0); set(1, 0.10 * Math.sin(t * 0.31), 0.12 * Math.sin(t * 0.23 + 1)); set(2, 0, 0); set(3, 0.16 * Math.sin(t * 0.27 + 2), 0.13 * Math.sin(t * 0.37)); }
    if (still || snap) for (let i = 0; i < 4; i++) this.ringsP[i].copy(this.rings[i]);
  }
  private simulate(dt: number, snap: boolean) {
    const { air, caps, ctx } = this, cape = this.cape!, rig = this.rig!, pl = this.ctx.player, q = this.root.quaternion, X = rig.X, B = BONE, lv = this.ctx.quality.level;
    /* everything the cloth may lie on, turned into the rider's non-rotating frame. The left forearm is not among it: at rest the mantle hangs outside it, on the way it comes out from under it */
    caps.begin(); const W = (i: number, a: THREE.Vector3, b: THREE.Vector3, r: number) => caps.set(i, v2.copy(a).applyQuaternion(q), v3.copy(b).applyQuaternion(q), r), at = (b: number, x: number, y: number, z: number, o: THREE.Vector3) => o.set(x, y, z).applyQuaternion(rig.R[b]).add(X[b]);
    W(0, X[1], at(3, 0, 0.06, -0.005, v1), 0.136); W(1, X[B.ARM], X[B.ARM + 16], 0.098); W(2, X[B.THIGH], X[B.THIGH + 6], 0.120); W(3, X[B.ARM], X[B.FORE], 0.056); W(4, X[B.ARM + 16], X[B.FORE + 16], 0.056); W(5, X[B.FORE + 16], X[B.HAND + 16], 0.050); for (let s = 0; s < 2; s++) { W(6 + s * 2, X[B.THIGH + s * 6], X[B.SHIN + s * 6], 0.086); W(7 + s * 2, X[B.SHIN + s * 6], X[B.FOOT + s * 6], 0.058); } W(10, v0.set(0, -0.060, -0.90).applyQuaternion(rig.boardQ), v1.set(0, -0.060, 0.80).applyQuaternion(rig.boardQ), 0.085); caps.end(snap);
    /* the sewn part */
    for (let i = 0; i < this.pins.length; i++) { const p = this.pins[i]; rig.skin(p.p, p.b, p.w, v0); rig.skin(p.n, p.b, p.w, v1, true).normalize(); v0.addScaledVector(v1, 0.011).applyQuaternion(q).toArray(cape.pin, i * 3); }
    /* the blows he takes, as far as heavy cloth feels them: only those that last */
    v1.copy(pl.accel); { const a = v1.length(); if (a > 60) v1.multiplyScalar(60 / a); const k = snap ? 1 : damp(dt, 0.055); this.acc1.lerp(v1, k); this.acc2.lerp(this.acc1, k); v1.copy(this.acc2); if (snap) { this.acc1.set(0, 0, 0); this.acc2.set(0, 0, 0); v1.set(0, 0, 0); } } const g = pl.mode === 'dive' ? 0.15 : 0.34; air.gx = -v1.x * g; air.gy = -v1.y * g; air.gz = -v1.z * g; air.drag = pl.mode === 'dive' ? 10 : 7.5; air.sub = clamp(Math.round(dt / (lv >= 2 ? 1 / 240 : 1 / 180)), 2, lv >= 2 ? 6 : 4);
    /* never into the ground: its plane under him, in the frame of the cloth */
    { const F = air.floor, e = this.earth, o = this.cloth.position; F.on = e.on && pl.height < 3; if (F.on) { F.x = e.n.x; F.y = e.n.y; F.z = e.n.z; F.h = (pl.body.x - o.x) * e.n.x + (e.y - o.y) * e.n.y + (pl.body.z - o.z) * e.n.z + (e.kind === 'grass' ? 0.16 : 0.055); /* standing, the plane is that of the place where the train lies: on a crest it falls away from the one under his feet */ if (this.mantle.go < 0.4 && ctx.realm) { const c = this.mantle.pool, at = (x: number, z: number) => { v0.set(o.x + c.x + x, o.y + 0.5, o.z + c.z + z); return ctx.realm!.ground(v0)?.y ?? e.y; }, y0 = at(0, 0), nx = -(at(0.35, 0) - y0) / 0.35, nz = -(at(0, 0.35) - y0) / 0.35, l = 1 / Math.hypot(nx, 1, nz); F.x = nx * l; F.y = l; F.z = nz * l; F.h = c.x * F.x + (y0 - o.y) * F.y + c.z * F.z + (e.kind === 'grass' ? 0.10 : 0.022); ctx.realm.ground(pl.body); } } }
    const wd = this.U.uWind.value, s = v0.set(wd.x, wd.y, wd.z).sub(pl.vel).length(); this.mantle.update(dt, snap, q, s, rig, air.floor); this.sash.update(dt, snap, rig, q, v0.set(wd.x, wd.y, wd.z).sub(pl.vel), this.cloth.position, air.floor, ctx.time); if (snap) cape.settle(); else cape.step(dt, air); cape.write(dt, snap); this.trail.update(snap ? 0 : dt, cape, this.cloth.position, this.board.matrixWorld, pl.up, this.earth, pl.body, this.wakeK, pl.speed); { const m = this.mantle; this.cut.value.set(cape.total[0], cape.total[1], cape.total[2], m.go); this.torn.value = 0.022; } rig.capeLift = 0;
  }
}
const _m = new THREE.Matrix4(), _e = new THREE.Euler(); void Z;
export function createRider(ctx: Ctx): RiderAPI { return new Rider(ctx); }
