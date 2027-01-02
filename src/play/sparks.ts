import * as THREE from 'three';
import type { Ctx, Realm, RealmId } from '../core/types';
import { shareSong } from './fx/glsl';
import { Way, type Line } from './fx/way';
import { course } from './fx/course';

/** in open space the reach of the hand is larger */
const WIDE: Partial<Record<RealmId, number>> = { deep: 2.6 };
const CELL = 24, key = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) | 0;
const q = new THREE.Vector3();

/**
 * The way of light and its notes. The way itself is written into the ground of the world (fx/way.ts); here lie the notes on it:
 * riding through one joins its light to the rider's trail, and the scale climbs. What he has taken and what he has written
 * belong to the journey: both are kept per world and are there when he comes back.
 */
export class Sparks {
  chain = 0; total = 0; collected = 0; private hush = false;
  private realm: Realm | null = null; private objs: THREE.Object3D[] = []; /** the lines of the world that is loaded, and what is written on them */ way: Way | null = null; private pos: THREE.Vector3[] = []; private path: number[] = []; private left: number[] = []; private taken: Float32Array = new Float32Array(0); private cell = new Map<number, number[]>(); private stash = new Map<string, { taken: Float32Array; ink: Float32Array }>(); private chainT = 0;
  private data: Float32Array = new Float32Array(0); private state: THREE.DataTexture | null = null;
  private uni = { tS: { value: null as THREE.Texture | null }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uFw: { value: new THREE.Vector3(0, 0, -1) } };
  constructor(private ctx: Ctx) { shareSong(ctx.U); }
  attach(r: Realm) {
    this.detach(); this.realm = r; this.collected = 0; this.total = 0; this.chain = 0; this.chainT = 0; const paths = course(r); if (!paths.length) return;
    const mine = r.id !== 'between', old = mine ? this.stash.get(r.id) : undefined, S = (this.way = new Way(this.ctx, r, paths, this.uni, old?.ink)); S.lines.forEach((l: Line, i) => { this.left[i] = l.path.count; for (let k = 0; k < l.path.count; k++) { this.pos.push(S.note(l, k, new THREE.Vector3())); this.path.push(i); } });
    S.cross = i => { if (this.taken[i] === -1) this.take(i); }; const n = (this.total = this.pos.length); for (let i = 0; i < n; i++) { const v = this.pos[i], k = key(Math.floor(v.x / CELL), Math.floor(v.y / CELL), Math.floor(v.z / CELL)), l = this.cell.get(k); if (l) l.push(i); else this.cell.set(k, [i]); }
    const t = (this.taken = old && old.taken.length === n ? old.taken : new Float32Array(n).fill(-1)); if (mine) this.stash.set(r.id, { taken: t, ink: S.ink });
    const rows = Math.max(1, Math.ceil(n / 256)) * 2; this.data = new Float32Array(256 * rows * 4); for (let i = 0; i < n; i++) { if (t[i] >= 0 || t[i] <= -50) { t[i] = -100; this.left[this.path[i]]--; this.collected++; } this.data[this.at(i)] = t[i]; }
    const tex = (this.state = new THREE.DataTexture(this.data, 256, rows, THREE.RGBAFormat, THREE.FloatType)); tex.needsUpdate = true; this.uni.tS.value = tex; this.objs = S.objs.slice(); for (const o of this.objs) { o.visible = !this.hush; r.fx.add(o); } if (S.meadow) { S.meadow.mesh.visible = !this.hush; r.scene.add(S.meadow.mesh); this.objs.push(S.meadow.mesh); }
  }
  detach() { this.way?.dispose(); this.way = null; this.objs = []; this.state?.dispose(); this.state = null; this.uni.tS.value = null; this.pos = []; this.path = []; this.left = []; this.cell.clear(); this.realm = null; }
  private at(i: number) { return ((i >> 8) * 2 * 256 + (i & 255)) * 4; }
  update(dt: number) {
    /* while a world wakes, and in the films, nothing of the way is seen */
    const hush = !!(this.ctx.story as any)?.rite || !!(this.ctx as any).fx?.quiet; if (hush !== this.hush) { this.hush = hush; for (const o of this.objs) o.visible = !hush; }
    const S = this.way; if (!this.realm || !S) return; const p = this.ctx.player; this.chainT -= dt; if (this.chainT <= 0) this.chain = 0;
    this.uni.uUp.value.copy(p.up); this.uni.uFw.value.copy(p.fwd); S.update(dt);
    const n = Math.max(1, Math.ceil((p.speed * dt) / 3)), R = (2.7 + Math.min(p.speed * 0.022, 2.6)) * (WIDE[this.realm.id] ?? 1), R2 = R * R, t = this.taken;
    for (let s = 1; s <= n; s++) { q.lerpVectors(p.prevPos, p.pos, s / n); const x = Math.floor(q.x / CELL), y = Math.floor(q.y / CELL), z = Math.floor(q.z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const l = this.cell.get(key(x + a, y + b, z + c)); if (l) for (let k = 0; k < l.length; k++) { const i = l[k]; if (t[i] === -1 && this.pos[i].distanceToSquared(q) < R2) this.take(i); } } }
  }
  private take(i: number) {
    const { ctx } = this, P = ctx.player, now = ctx.U.uTime.value, d = this.data, o = this.at(i), v = this.pos[i], p = this.path[i]; this.taken[i] = now; this.chain++; this.chainT = 2.4; this.collected++; this.left[p]--; d[o] = now; d[o + 1] = this.chain; if (this.state) this.state.needsUpdate = true;
    P.addFlow(0.018); ctx.events.emit('spark', { chain: this.chain, index: i }); ctx.audio.play('spark', { note: this.chain, pos: v }); if (this.chain % 8 === 0) ctx.input.rumble(0, 0.35, 40);
    if (this.left[p] === 0) { ctx.events.emit('sparkPathDone', { index: p }); ctx.audio.play('shimmer'); P.addFlow(0.25); }
  }
}
