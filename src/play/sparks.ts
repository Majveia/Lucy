import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../core/types';
import { damp } from '../core/math';
import { shareSong } from './fx/glsl';
import { kindOf, Shoal, starsMaterial, type Line } from './fx/shoal';

/** the light of the notes that are still far away, per world */
const TONE: Partial<Record<RealmId, [number, number, number]>> = { nave: [1, 0.60, 0.26], sea: [0.30, 0.78, 1], garden: [1, 0.80, 0.44], dunes: [1, 0.76, 0.42], deep: [1, 0.84, 0.64], eye: [1, 0.72, 0.38], between: [1, 0.80, 0.52] };
/** in open space the reach of the hand is larger */
const WIDE: Partial<Record<RealmId, number>> = { deep: 2.6 };
const CELL = 24, key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
const q = new THREE.Vector3();

/** The way of light: a shoal that swims ahead and writes the path (fx/shoal.ts). Here are its notes: riding through one joins it to the rider's trail, and the scale climbs. */
export class Sparks {
  chain = 0; total = 0; collected = 0; private hush = false;
  private realm: Realm | null = null; private objs: THREE.Object3D[] = []; private shoal: Shoal | null = null; private pos: THREE.Vector3[] = []; private path: number[] = []; private left: number[] = []; private taken: Float32Array = new Float32Array(0); private cell = new Map<number, number[]>(); private stash = new Map<string, Float32Array>(); private chainT = 0;
  private data: Float32Array = new Float32Array(0); private state: THREE.DataTexture | null = null;
  private uni = { tS: { value: null as THREE.Texture | null }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uFw: { value: new THREE.Vector3(0, 0, -1) } };
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.collected = 0; this.total = 0; this.chain = 0; this.chainT = 0; if (!r.paths.length) return;
    const S = (this.shoal = new Shoal(this.ctx, r, r.paths, this.uni)), P: number[] = [], D: number[] = [];
    S.lines.forEach((l: Line, i) => { this.left[i] = l.path.count; for (let k = 0; k < l.path.count; k++) { const v = S.note(l, k, new THREE.Vector3()); P.push(v.x, v.y, v.z); D.push(l.first + k * l.span, i, l.base + k, (k * 0.61803398875 + i * 0.37) % 1); this.pos.push(v); this.path.push(i); } });
    const n = (this.total = this.pos.length); for (let i = 0; i < n; i++) { const v = this.pos[i], k = key(Math.floor(v.x / CELL), Math.floor(v.y / CELL), Math.floor(v.z / CELL)), l = this.cell.get(k); if (l) l.push(i); else this.cell.set(k, [i]); }
    const old = r.id === 'between' ? undefined : this.stash.get(r.id), t = (this.taken = old && old.length === n ? old : new Float32Array(n).fill(-1)); if (r.id !== 'between') this.stash.set(r.id, t);
    const rows = Math.ceil(n / 256) * 2; this.data = new Float32Array(256 * rows * 4); for (let i = 0; i < n; i++) { if (t[i] >= 0 || t[i] <= -50) { t[i] = -100; this.left[this.path[i]]--; this.collected++; } this.data[this.at(i)] = t[i]; }
    const tex = (this.state = new THREE.DataTexture(this.data, 256, rows, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; this.uni.tS.value = tex;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(P), 3)); g.setAttribute('iDat', new THREE.InstancedBufferAttribute(new Float32Array(D), 4)); g.instanceCount = n;
    const stars = new THREE.Mesh(g, starsMaterial(this.ctx, S.kind, S.U, TONE[r.id] ?? [1, 0.8, 0.5])); stars.name = 'sparkStars'; stars.frustumCulled = false; stars.renderOrder = 21; this.objs = [S.mesh, stars]; for (const o of this.objs) { o.visible = !this.hush; r.fx.add(o); }
  }
  detach() { for (const o of this.objs) o.removeFromParent(); const s = this.objs[1] as THREE.Mesh | undefined; s?.geometry.dispose(); (s?.material as THREE.Material | undefined)?.dispose(); this.shoal?.dispose(); this.shoal = null; this.objs = []; this.state?.dispose(); this.state = null; this.uni.tS.value = null; this.pos = []; this.path = []; this.left = []; this.cell.clear(); this.realm = null; }
  private at(i: number) { return ((i >> 8) * 2 * 256 + (i & 255)) * 4; }
  update(dt: number) {
    /* while a world wakes, and in the films, nothing of the way is seen */
    const hush = !!(this.ctx.story as any)?.rite || !!(this.ctx as any).fx?.quiet; if (hush !== this.hush) { this.hush = hush; for (const o of this.objs) o.visible = !hush; }
    const S = this.shoal; if (!this.realm || !S) return; const p = this.ctx.player; this.chainT -= dt; if (this.chainT <= 0) this.chain = 0; S.heat += ((this.chainT > 0 ? Math.min(1, this.chain / 24) : 0) - S.heat) * damp(dt, 0.6);
    this.uni.uUp.value.copy(p.up); this.uni.uFw.value.copy(p.fwd); S.update(dt);
    const n = Math.max(1, Math.ceil((p.speed * dt) / 3)), R = (2.7 + Math.min(p.speed * 0.022, 2.6)) * (WIDE[this.realm.id] ?? 1), R2 = R * R, t = this.taken;
    for (let s = 1; s <= n; s++) { q.lerpVectors(p.prevPos, p.pos, s / n); q.y += 0.8; const x = Math.floor(q.x / CELL), y = Math.floor(q.y / CELL), z = Math.floor(q.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = this.cell.get(key(x + a, y + b, z + c)); if (l) for (let k = 0; k < l.length; k++) { const i = l[k]; if (t[i] === -1 && this.pos[i].distanceToSquared(q) < R2) this.take(i); } } }
  }
  private take(i: number) {
    const { ctx } = this, P = ctx.player, now = ctx.U.uTime.value, d = this.data, o = this.at(i), v = this.pos[i], p = this.path[i]; this.taken[i] = now; this.chain++; this.chainT = 2.4; this.collected++; this.left[p]--; d[o] = now; d[o + 1] = this.chain; if (this.state) this.state.needsUpdate = true;
    P.addFlow(0.018); ctx.events.emit('spark', { chain: this.chain, index: i }); ctx.audio.play('spark', { note: this.chain, pos: v }); if (this.chain % 8 === 0) ctx.input.rumble(0, 0.35, 40);
    if (this.left[p] === 0) { ctx.events.emit('sparkPathDone', { index: p }); ctx.audio.play('shimmer'); P.addFlow(0.25); }
  }
}
