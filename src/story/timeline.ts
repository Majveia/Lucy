import * as THREE from 'three';
import type { CineState, Ctx, Realm, RealmId } from '../core/types';
import { clamp } from '../core/math';

/** Keys are [seconds, value, ease]; the ease belongs to the segment that arrives at its key. */
export type Ease = 'line' | 'in' | 'out' | 'io' | 'soft' | 'hold';
export type K = [number, number, Ease?];
const EASE: Record<Ease, (x: number) => number> = { line: x => x, in: x => x * x * x, out: x => 1 - (1 - x) ** 3, io: x => x * x * (3 - 2 * x), soft: x => x * x * x * (x * (x * 6 - 15) + 10), hold: () => 0 };
export const track = (...k: K[]) => (t: number) => { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t < k[i][0]) { const a = k[i - 1], b = k[i]; return a[1] + (b[1] - a[1]) * EASE[b[2] ?? 'io']((t - a[0]) / (b[0] - a[0])); } return k[k.length - 1][1]; };
/** 0..1 ramp */
export const ramp = (a: number, b: number, ease: Ease = 'io') => (t: number) => EASE[ease](clamp((t - a) / (b - a)));

/** A camera path: position, target, fov, roll, focus, dof keyed together; Catmull-Rom through the points, eased by key. */
export interface Cam { at: number; pos: [number, number, number]; target: [number, number, number]; fov: number; roll?: number; focus?: number; dof?: number; ease?: Ease }
export function camera(keys: Cam[]) {
  const mono = (get: (k: Cam) => number, t: number, i: number, u: number) => { // monotone cubic: glides through keys, never overshoots
    const n = keys.length, a = keys[i], b = keys[Math.min(i + 1, n - 1)]; void t; const y0 = get(a), y1 = get(b), h = Math.max(b.at - a.at, 1e-4), d = (y1 - y0) / h; const slope = (j: number) => { if (j <= 0 || j >= n - 1) return 0; const l = keys[j - 1], c = keys[j], r = keys[j + 1]; const s0 = (get(c) - get(l)) / Math.max(c.at - l.at, 1e-4), s1 = (get(r) - get(c)) / Math.max(r.at - c.at, 1e-4); return s0 * s1 <= 0 ? 0 : (2 * s0 * s1) / (s0 + s1); };
    let m0 = slope(i), m1 = slope(i + 1); if (d === 0) m0 = m1 = 0; const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * m1; };
  return (t: number, s: CineState) => { let i = 0; while (i < keys.length - 2 && t >= keys[i + 1].at) i++; const A = keys[i], B = keys[i + 1] ?? A; const u = B === A ? 0 : clamp((t - A.at) / Math.max(B.at - A.at, 1e-4)); const g = (f: (k: Cam) => number) => mono(f, t, i, u);
    s.pos.set(g(k => k.pos[0]), g(k => k.pos[1]), g(k => k.pos[2])); s.target.set(g(k => k.target[0]), g(k => k.target[1]), g(k => k.target[2])); s.fov = g(k => k.fov); s.roll = g(k => k.roll ?? 0); s.dof = g(k => k.dof ?? 0); s.focus = g(k => k.focus ?? 10); };
}

/**
 * One reel. `apply(t)` is a pure function of time (plus whatever the player steers), so that every frame can be
 * scrubbed to. Cues fire once while playing and never while scrubbing; a hold keeps time from passing a mark
 * until something (a realm, a line) is ready.
 */
export abstract class Film {
  abstract readonly name: string; abstract readonly duration: number; t = 0; playing = false; over = false;
  protected cues: { at: number; fn: () => void }[] = []; protected holds: { at: number; ok: () => boolean }[] = [];
  constructor(protected stage: Stage) {}
  /** which world is on stage at t */
  abstract realmAt(t: number): RealmId;
  abstract apply(t: number, dt: number): void;
  /** hand everything back */
  abstract finish(): void;
  protected cue(at: number, fn: () => void) { this.cues.push({ at, fn }); this.cues.sort((a, b) => a.at - b.at); }
  protected hold(at: number, ok: () => boolean) { this.holds.push({ at, ok }); }
  waiting = false;
  update(dt: number) {
    if (this.over) return; if (this.playing && dt > 0) { const t0 = this.t; let t1 = t0 + dt; this.waiting = false; for (const h of this.holds) if (t0 <= h.at && t1 > h.at && !h.ok()) { t1 = h.at; this.waiting = true; } this.t = Math.min(t1, this.duration); for (const c of this.cues) if (c.at > t0 && c.at <= this.t) { try { c.fn(); } catch (e) { console.error('[film]', e); } } }
    this.apply(this.t, this.playing ? dt : 0); if (this.playing && this.t >= this.duration) { this.over = true; this.finish(); }
  }
}

/** What a film may touch: the engine behind the story, the camera, the look of the realm on stage. */
export class Stage {
  private base = new WeakMap<Realm, { exposure: number; letterbox: number; bloom: number; saturation: number }>(); readonly cam: CineState = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 45, roll: 0, dof: 0, focus: 10 }; private give = 0; private active = false; /** what goes on for a while after a film has let go; called every frame until it returns false */ tails: ((dt: number) => boolean)[] = [];
  constructor(public ctx: Ctx, public say: (id: string) => void) {}
  get engine(): any { return (window as any).__LUCY__?.engine ?? null; }
  has(id: RealmId) { return !!this.engine?.has(id); }
  /** put a realm on stage without any transition */
  async enter(id: RealmId) { if (this.ctx.realm?.id === id) return true; if (!this.has(id)) return false; try { await this.engine.enter(id); return this.ctx.realm?.id === id; } catch (e) { console.error('[story] could not enter', id, e); return false; } }
  private made = new Map<RealmId, 'busy' | 'ok' | 'fail'>();
  prepare(id: RealmId) { if (this.made.get(id) === 'busy' || this.made.get(id) === 'ok') return; if (!this.has(id)) { this.made.set(id, 'fail'); return; } this.made.set(id, 'busy'); const e = this.engine; Promise.resolve(e.prepare ? e.prepare(id) : this.ctx.preload(id)).then(() => this.made.set(id, 'ok')).catch(err => { this.made.set(id, 'fail'); console.error('[story] prepare', id, err); }); }
  /** built and uploaded, or never going to be */
  settled(id: RealmId) { const m = this.made.get(id); return this.ctx.realm?.id === id || m === 'ok' || m === 'fail' || !this.has(id); }
  /** the film owns the lens; `give` 0..1 lets the gameplay camera take over without a cut */
  lens(give = 0) {
    this.give = give; const rig = this.ctx.rig; if (give >= 1) { this.free(); return; } if (this.active) return; this.active = true; rig.override = s => { const c = this.cam, g = this.give * this.give * (3 - 2 * this.give); s.pos.lerpVectors(c.pos, s.pos, g); s.target.lerpVectors(c.target, s.target, g); s.fov = c.fov + (s.fov - c.fov) * g; s.roll = c.roll * (1 - g) + s.roll * g; s.dof = (c.dof ?? 0) * (1 - g); s.focus = c.focus ?? 10; }; }
  /** the light between two worlds (the engine's own): it breaks out of the point the rider flies to; k = 0..1 how much of the frame it holds */
  burst(k: number, opening: boolean, color?: [number, number, number]) { const e = this.engine, T = this.ctx.pipeline?.transition; if (!e || !T || typeof e.transV !== 'number') return false; if (color) T.uTransCol.value.setRGB(...color); e.transV = clamp(k); e.transGoal = opening || k <= 0 ? 0 : 1; e.transRate = 1e-6; if (k <= 0) { e.transV = 0; e.transRate = 1; } return true; }
  free() { if (this.active) { this.active = false; this.ctx.rig.override = null; } }
  cut() { this.ctx.rig.cut = true; }
  look(o: { exposure?: number; letterbox?: number; black?: number; tint?: [number, number, number]; bloom?: number; saturation?: number }) { const r = this.ctx.realm; if (!r) return; let b = this.base.get(r); if (!b) this.base.set(r, (b = { exposure: r.look.exposure, letterbox: r.look.letterbox, bloom: r.look.bloom, saturation: r.look.saturation })); r.look.saturation = b.saturation * (o.saturation ?? 1); r.look.exposure = b.exposure * (o.exposure ?? 1); r.look.letterbox = o.letterbox ?? b.letterbox; r.look.bloom = b.bloom * (o.bloom ?? 1); for (let i = 0; i < 3; i++) r.look.fade[i] = o.tint?.[i] ?? 0; r.look.fade[3] = o.black ?? 0; }
  /** the rider waits outside the picture */
  bench(on: boolean) { const { player, rider, input } = this.ctx; player.frozen = on; rider.setVisible(!on); input.enabled = !on; if (on) { player.pos.set(0, -4000, 0); player.prevPos.copy(player.pos); player.body.copy(player.pos); player.vel.set(0, 0, 0); player.accel.set(0, 0, 0); } }
}

/** The star on black: the loader, the invitation, the first and the last image. Same element as #boot in index.html, same breath, same phase. */
export class LoneStar {
  private el: HTMLElement | null = null; private o = -1; private dressed = false;
  set(opacity: number) {
    if (typeof document === 'undefined') return; if (!this.dressed) { this.dressed = true; const s = document.createElement('style'); s.textContent = /* the gate has the same middle as the film: 48.6 % of the height (realms/night/ring.ts) */ '#ui .ask{margin-top:-1.4vh}#lonestar{position:fixed;inset:0;transform:translateY(-1.4%);display:grid;place-items:center;pointer-events:none;z-index:40}#lonestar i{width:5px;height:5px;border-radius:50%;background:#ffe9c4;box-shadow:0 0 18px 4px #ffb65a88,0 0 70px 18px #ff9a3c33;animation:lonestar 3.4s ease-in-out infinite}@keyframes lonestar{0%,100%{transform:scale(.7);opacity:.45}50%{transform:scale(1.25);opacity:1}}'; document.head.appendChild(s); } if (!this.el) { if (opacity <= 0) return; this.el = document.createElement('div'); this.el.id = 'lonestar'; this.el.innerHTML = '<i></i>'; document.body.appendChild(this.el); try { const a = document.querySelector('#boot i')?.getAnimations?.()[0], b = this.el.firstElementChild!.getAnimations?.()[0]; if (a && b && a.startTime != null) b.startTime = a.startTime; } catch { /* phase may differ by a breath */ } }
    const v = Math.round(clamp(opacity) * 200) / 200; if (v !== this.o) { this.o = v; this.el.style.opacity = String(v); this.el.style.display = v > 0 ? 'grid' : 'none'; }
  }
}
