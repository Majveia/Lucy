/**
 * Headless numeric bench for the feel of LUCY. No rendering: synthetic worlds, real DOM events into the real
 * Input, the real Player and the real CameraRig, ticked in the engine's order. Bundled and run by sim.mjs.
 */
import * as THREE from 'three';
import { createSharedUniforms } from '../../src/core/uniforms';
import { Emitter } from '../../src/core/events';

export interface Mods { Input: any; Player: any; CameraRig: any }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// ------------------------------------------------------------------ a window made of nothing
export class FakeWindow {
  el: any; pads: any[] = []; reduced = false; w = 1920; h = 1080; private g: any = globalThis;
  constructor() {
    const g = this.g; const bus = new EventTarget(); const doc: any = new EventTarget(); this.el = new EventTarget();
    for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) { g[k] = (bus as any)[k].bind(bus); }
    g.window = g; g.document = doc; g.innerWidth = this.w; g.innerHeight = this.h; doc.hidden = false; doc.pointerLockElement = null; doc.hasFocus = () => true; doc.body = {}; doc.documentElement = {}; doc.visibilityState = 'visible';
    doc.exitPointerLock = () => { doc.pointerLockElement = null; doc.dispatchEvent(new Event('pointerlockchange')); };
    this.el.requestPointerLock = () => { doc.pointerLockElement = this.el; doc.dispatchEvent(new Event('pointerlockchange')); return Promise.resolve(); };
    this.el.setPointerCapture = () => {}; this.el.getBoundingClientRect = () => ({ left: 0, top: 0, width: this.w, height: this.h }); this.el.style = {};
    g.matchMedia = (q: string) => ({ matches: /reduced-motion/.test(q) ? this.reduced : false, addEventListener() {}, removeEventListener() {} });
    try { Object.defineProperty(g.navigator, 'getGamepads', { value: () => this.pads, configurable: true }); } catch { /* read only */ }
    g.screen = { width: this.w, height: this.h }; g.location = { search: '' };
  }
  size(w: number, h: number) { this.w = w; this.h = h; this.g.innerWidth = w; this.g.innerHeight = h; }
  key(code: string, down: boolean) { this.g.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup', { cancelable: true }), { code, key: code, repeat: false, ctrlKey: false, metaKey: false, altKey: false })); }
  lock(on = true) { this.g.document.pointerLockElement = on ? this.el : null; this.g.document.dispatchEvent(new Event('pointerlockchange')); }
  mouse(dx: number, dy: number) { this.g.dispatchEvent(Object.assign(new Event('pointermove'), { pointerType: 'mouse', pointerId: 1, movementX: dx, movementY: dy, clientX: this.w / 2, clientY: this.h / 2, buttons: 0 })); }
  touch(type: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number) { const e = Object.assign(new Event('pointer' + type, { cancelable: true }), { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, movementX: 0, movementY: 0, button: 0, buttons: type === 'up' ? 0 : 1, isPrimary: id === 1 }); (type === 'down' ? this.el : this.g).dispatchEvent(e); }
}

// ------------------------------------------------------------------ worlds
type G = { y: number; n: THREE.Vector3; kind: string } | null;
const base = () => ({ gravity: 16, cruise: 26, surge: 70, hover: 0.7, center: V(), radius: 1e5, ceiling: 1e9 } as any);
function field(h: (x: number, z: number) => number, kind = 'sand') { return (p: THREE.Vector3): G => { const e = 0.3, y = h(p.x, p.z); return { y, n: V(h(p.x - e, p.z) - h(p.x + e, p.z), 2 * e, h(p.x, p.z - e) - h(p.x, p.z + e)).normalize(), kind }; }; }
const none = () => false;
export const worlds: Record<string, () => any> = {
  flat: () => ({ id: 'test', physics: base(), ground: field(() => 0), collide: none, paths: [], gates: [] }),
  /** the lead's test realm: gentle irregular dunes */
  test: () => { const a = 6; return { id: 'test', physics: base(), ground: field((x, z) => Math.sin(x * 0.03) * Math.cos(z * 0.025) * a + Math.sin(x * 0.011 + z * 0.017) * a * 1.4), collide: none, paths: [], gates: [] }; },
  /** long swells across the line of travel: 9 m high, 110 m apart */
  dunes: () => ({ id: 'test', physics: base(), ground: field((_x, z) => 4.5 * Math.cos((z / 110) * Math.PI * 2)), collide: none, paths: [], gates: [] }),
  /** short choppy dunes: 5 m high, 52 m apart */
  chop: () => ({ id: 'test', physics: base(), ground: field((_x, z) => 2.5 * Math.cos((z / 52) * Math.PI * 2)), collide: none, paths: [], gates: [] }),
  ripple: () => ({ id: 'test', physics: base(), ground: field((x, z) => 0.05 * Math.sin(z * 2.1) + 0.04 * Math.sin(x * 2.7 + z)), collide: none, paths: [], gates: [] }),
  slope: () => ({ id: 'test', physics: base(), ground: field((_x, z) => z * 0.36), collide: none, paths: [], gates: [] }),
  /** a pipe along -Z: 14 m radius walls that reach 72 degrees, then a deck */
  pipe: () => { const R = 14, a = 1.25; const lip = R * (1 - Math.cos(a)), wx = R * Math.sin(a); return { id: 'test', physics: base(), ground: field(x => { const u = Math.max(0, Math.abs(x) - 5); return u < wx ? R - Math.sqrt(R * R - u * u) : lip; }), collide: none, paths: [], gates: [] }; },
  space: () => ({ id: 'test', physics: { ...base(), gravity: 0, cruise: 42, surge: 170 }, ground: () => null, collide: none, paths: [], gates: [] }),
  sea: () => ({ id: 'test', physics: { ...base(), gravity: 14, cruise: 30, surge: 78, water: 0 }, ground: field((x, z) => 0.35 * Math.sin(z * 0.09) + 0.25 * Math.sin(x * 0.07 + z * 0.05), 'water'), collide: none, paths: [], gates: [] }),
  /** a wall across the way at z = -60, 40 m high */
  wall: () => ({ id: 'test', physics: base(), ground: field(() => 0, 'stone'), collide: (p: THREE.Vector3, r: number, o: THREE.Vector3) => { const d = p.z - r + 60; if (d < 0 && p.y < 40 && p.z > -64) { o.set(0, 0, -d); return true; } return false; }, paths: [], gates: [] }),
  /** a forest of columns, 1.6 m thick, 11 m apart */
  columns: () => ({ id: 'test', physics: base(), ground: field(() => 0, 'stone'), collide: (p: THREE.Vector3, r: number, o: THREE.Vector3) => { if (p.z > -20) return false; const s = 11, cx = Math.round(p.x / s) * s, cz = Math.round(p.z / s) * s; const dx = p.x - cx, dz = p.z - cz, l = Math.hypot(dx, dz), R = 0.8 + r; if (l < R && p.y < 30) { const k = (R - l) / Math.max(l, 1e-4); o.set(dx * k, 0, dz * k); return true; } return false; }, paths: [], gates: [] }),
  /** a corner that closes: two walls meeting at 60 degrees */
  corner: () => ({ id: 'test', physics: base(), ground: field(() => 0, 'stone'), collide: (p: THREE.Vector3, r: number, o: THREE.Vector3) => { let hit = false; const q = p.clone(); for (let k = 0; k < 2; k++) for (const s of [-1, 1]) { const n = V(-s * Math.cos(0.52), 0, Math.sin(0.52)); const d = q.clone().sub(V(0, 0, -60)).dot(n) - r; if (d < 0 && p.y < 30) { q.addScaledVector(n, -d); hit = true; } } if (hit) o.copy(q.sub(p)); return hit; }, paths: [], gates: [] }),
  /** a small island of play: the edge must bend the way, not stop it */
  edge: () => ({ id: 'test', physics: { ...base(), radius: 260 }, ground: field(() => 0), collide: none, paths: [], gates: [] }),
  ceiling: () => ({ id: 'test', physics: { ...base(), ceiling: 60 }, ground: field(() => 0), collide: none, paths: [], gates: [] }),
};

// ------------------------------------------------------------------ one run
/** [time, what, ...]: 'down'/'up' key, 'mouse' dx dy over s seconds, 'pad' axes/buttons, 'touch', or a function */
export type Step = [number, string | ((r: Run) => void), ...any[]];
export interface Scenario { world: string; seconds: number; steps: Step[]; speed?: number; pos?: [number, number, number]; yaw?: number; pitch?: number; device?: 'keys' | 'mouse' | 'pad' | 'touch'; size?: [number, number]; settle?: number; physics?: any; reduced?: boolean }
export interface Series { t: number[]; [k: string]: number[] }
export interface Run { win: FakeWindow; ctx: any; input: any; player: any; rig: any; realm: any; events: [number, string, any][]; s: Series }

const fovBaseFor = (a: number) => (a < 0.8 ? 74 : a < 1.2 ? 66 : 60); // as in engine.resize
const q0 = new THREE.Quaternion();
/** head, nose, tail and shoulders of the rider (board frame), as the visual body shows them */
const KEY = [V(0, 1.95, 0), V(0, 0.05, -0.85), V(0, 0.05, 0.85), V(0.28, 1.35, 0), V(-0.28, 1.35, 0)];

export function simulate(M: Mods, sc: Scenario, dtOf: (i: number) => number): Run {
  const win = new FakeWindow(); win.reduced = !!sc.reduced; const [W, H] = sc.size ?? [1920, 1080]; win.size(W, H);
  const U = createSharedUniforms(); const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 30000); const events = new Emitter(); const log: [number, string, any][] = [];
  const realm = worlds[sc.world](); if (sc.physics) Object.assign(realm.physics, sc.physics); let hit = 0;
  const ctx: any = { U, camera, events, realm, time: 0, timeScale: 1, shot: false, params: new URLSearchParams(), quality: { level: 3, density: 1 }, pipeline: {}, story: { busy: false }, ui: {}, rider: {}, audio: { play() {}, cue() {}, beat: new THREE.Vector4(), spectrum: new THREE.Vector4() }, hitStop: (ms: number) => { hit = Math.max(hit, ms / 1000); } };
  ctx.input = new M.Input(win.el); ctx.player = new M.Player(ctx); ctx.rig = new M.CameraRig(ctx); ctx.rig.fovBase = fovBaseFor(W / H); const { input, player, rig } = ctx;
  if (sc.device === 'mouse') win.lock(true);
  const p0 = V(...(sc.pos ?? [0, 0, 0])); const g0 = realm.ground(p0); if (!sc.pos && g0) p0.y = g0.y + realm.physics.hover; rig.yaw = sc.yaw ?? 0; rig.pitch = sc.pitch ?? -0.06; rig.axes(); player.teleport(p0, sc.yaw ?? 0, sc.speed ?? 0, 0); rig.snap();
  const s: Series = { t: [], x: [], y: [], z: [], speed: [], height: [], head: [], yaw: [], bank: [], pitch: [], mode: [], cx: [], cy: [], frac: [], top: [], bot: [], fov: [], dist: [], lens: [], roll: [], qx: [], qy: [], qz: [], qw: [], flow: [], camx: [], camy: [], camz: [], gz: [], vy: [], surge: [], carve: [] };
  for (let i = 0; i < KEY.length; i++) { s['kx' + i] = []; s['ky' + i] = []; } for (let i = 0; i < 6; i++) { s['wx' + i] = []; s['wy' + i] = []; }
  const run: Run = { win, ctx, input, player, rig, realm, events: log, s };
  for (const e of ['land', 'jump', 'trick', 'trickLanded', 'surge', 'pulse'] as const) events.on(e as any, (d: any) => log.push([ctx.time, e, d]));
  const settle = sc.settle ?? 0.5; const marks: THREE.Vector3[] = [];
  const steps = sc.steps.map(x => ({ at: x[0] + settle, what: x[1], a: x.slice(2), left: 1 })); const glide: { until: number; from: number; dx: number; dy: number }[] = [];
  let t = 0; const T = sc.seconds + settle; const P = V(), F = V(), Hd = V();
  const project = (p: THREE.Vector3) => { P.copy(p).project(camera); return P; };
  for (let i = 0; t < T; i++) {
    const dt = Math.min(dtOf(i), 1 / 15);
    // events arrive between frames: everything due before this frame begins is delivered now
    for (const st of steps) if (st.left && st.at <= t + 1e-9) {
      st.left = 0; const a = st.a; if (typeof st.what === 'function') st.what(run);
      else if (st.what === 'down') win.key(a[0], true); else if (st.what === 'up') win.key(a[0], false); else if (st.what === 'mouse') glide.push({ from: st.at, until: st.at + (a[2] ?? 0.001), dx: a[0], dy: a[1] });
      else if (st.what === 'touch') win.touch(a[0], a[1], a[2], a[3]); else if (st.what === 'pad') win.pads = [a[0]];
    }
    for (const g of glide) { const a = Math.max(t, g.from), b = Math.min(t + dt, g.until); if (b > a) { const k = (b - a) / (g.until - g.from); win.mouse(g.dx * k, g.dy * k); } }
    if (hit > 0) hit -= dt; const gdt = dt * (hit > 0 ? 0.04 : ctx.timeScale); ctx.time += gdt; U.uTime.value += gdt; U.uDt.value = gdt;
    input.begin(dt); rig.look(dt); player.update(gdt); rig.update(dt); input.end(); t += dt;
    // ---- record
    const e = camera; e.updateMatrixWorld(); if (!marks.length && t > settle * 0.6) { for (const [x, z] of [[-3, -8], [3, -8], [-9, -30], [9, -30], [-2, 1], [2, 1]]) { const m = V(x, 0, z).applyAxisAngle(UP, sc.yaw ?? 0).add(player.pos); const g = realm.ground(m); if (g) m.y = g.y; marks.push(m); } }
    s.t.push(t - settle); s.x.push(player.pos.x); s.y.push(player.pos.y); s.z.push(player.pos.z); s.speed.push(player.speed); s.vy.push(player.vel.y); const g = realm.ground(player.pos); s.gz.push(g ? g.y : NaN); s.height.push(g ? player.pos.y - g.y - realm.physics.hover : NaN);
    s.head.push(Math.atan2(-player.vel.x, -player.vel.z)); s.yaw.push(rig.yaw); s.pitch.push(rig.pitch); s.bank.push(player.bank); s.mode.push(['fly', 'ride', 'air', 'dive'].indexOf(player.mode)); s.flow.push(player.flow); s.surge.push(player.surge); s.carve.push(player.carve);
    F.copy(player.body); Hd.copy(player.body).addScaledVector(UP, 2.1); const a = project(F).clone(), b = project(Hd).clone(); const c = project(Hd.copy(player.body).addScaledVector(UP, 1.05)).clone();
    s.cx.push(c.x); s.cy.push(c.y); s.frac.push(Math.abs(b.y - a.y) / 2); s.top.push(b.y); s.bot.push(a.y); s.fov.push(camera.fov); s.dist.push(camera.position.distanceTo(Hd)); s.lens.push(camera.position.y - (realm.ground(camera.position)?.y ?? 0)); s.camx.push(camera.position.x); s.camy.push(camera.position.y); s.camz.push(camera.position.z);
    q0.copy(camera.quaternion); s.qx.push(q0.x); s.qy.push(q0.y); s.qz.push(q0.z); s.qw.push(q0.w); const r = V(1, 0, 0).applyQuaternion(q0); s.roll.push(Math.asin(Math.max(-1, Math.min(1, r.y))));
    for (let k = 0; k < KEY.length; k++) { const v = project(V().copy(KEY[k]).applyQuaternion(player.quat).add(player.body)); s['kx' + k].push(v.x * W * 0.5); s['ky' + k].push(v.y * H * 0.5); }
    for (let k = 0; k < 6; k++) { const v = marks[k] ? project(marks[k]) : P.set(0, 0, 0); s['wx' + k].push(v.x * W * 0.5); s['wy' + k].push(v.y * H * 0.5); }
  }
  return run;
}

// ------------------------------------------------------------------ measuring
export const at = (s: Series, k: string, t: number) => { const T = s.t; if (t <= T[0]) return s[k][0]; let lo = 0, hi = T.length - 1; if (t >= T[hi]) return s[k][hi]; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } const u = (t - T[lo]) / (T[hi] - T[lo]); return s[k][lo] + (s[k][hi] - s[k][lo]) * u; };
export const slice = (s: Series, k: string, a: number, b: number) => s[k].filter((_, i) => s.t[i] >= a && s.t[i] <= b);
export const unwrap = (a: number[]) => { const o = [a[0]]; for (let i = 1; i < a.length; i++) { let d = a[i] - a[i - 1]; d = Math.atan2(Math.sin(d), Math.cos(d)); o.push(o[i - 1] + d); } return o; };
export const diff = (t: number[], a: number[]) => a.map((v, i) => (i === 0 ? 0 : (v - a[i - 1]) / Math.max(t[i] - t[i - 1], 1e-6)));
/** angular velocity (rad/s), acceleration and jerk of the lens, smoothed over three frames like the eye does */
export function lens(s: Series) {
  const n = s.t.length, w: THREE.Vector3[] = []; const a = new THREE.Quaternion(), b = new THREE.Quaternion();
  for (let i = 0; i < n; i++) { if (!i) { w.push(V()); continue; } a.set(s.qx[i - 1], s.qy[i - 1], s.qz[i - 1], s.qw[i - 1]); b.set(s.qx[i], s.qy[i], s.qz[i], s.qw[i]); const d = b.clone().multiply(a.clone().invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w); const ang = 2 * Math.acos(Math.min(1, d.w)); const l = Math.hypot(d.x, d.y, d.z); w.push(l < 1e-9 ? V() : V(d.x, d.y, d.z).multiplyScalar(ang / l / Math.max(s.t[i] - s.t[i - 1], 1e-6))); }
  const sm = (v: THREE.Vector3[]) => v.map((_, i) => { const o = V(); let c = 0; for (let k = -1; k <= 1; k++) if (v[i + k]) { o.add(v[i + k]); c++; } return o.divideScalar(c); });
  const d = (v: THREE.Vector3[]) => v.map((x, i) => (i ? x.clone().sub(v[i - 1]).divideScalar(Math.max(s.t[i] - s.t[i - 1], 1e-6)) : V()));
  const w1 = sm(w), al = sm(d(w1)), jk = sm(d(al)); return { w: w1.map(v => v.length()), a: al.map(v => v.length()), j: jk.map(v => v.length()) };
}
export const max = (a: number[]) => a.reduce((m, v) => (Number.isFinite(v) ? Math.max(m, v) : m), -Infinity);
export const min = (a: number[]) => a.reduce((m, v) => (Number.isFinite(v) ? Math.min(m, v) : m), Infinity);
export const mean = (a: number[]) => { let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += v; n++; } return s / Math.max(1, n); };
export const HZ = (hz: number) => () => 1 / hz;

/**
 * Press-to-picture. The same run with and without the event; the first frame whose picture differs by `px` pixels
 * (rider outline or ground, 1080p) counts. The event is delivered just after a frame began, the worst case, so one
 * whole frame of waiting is included.
 */
export function reaction(M: Mods, sc: Scenario, ev: Step[], t0: number, hz = 60, px = 4) {
  const A = simulate(M, { ...sc, steps: [...sc.steps, ...ev.map(e => [e[0] + t0, ...e.slice(1)] as Step)] }, HZ(hz)).s, B = simulate(M, sc, HZ(hz)).s; const scale = 1080 / (sc.size?.[1] ?? 1080);
  for (let i = 0; i < A.t.length; i++) { if (A.t[i] <= t0) continue; let d = 0; for (let k = 0; k < 5; k++) d = Math.max(d, Math.hypot(A['kx' + k][i] - B['kx' + k][i], A['ky' + k][i] - B['ky' + k][i])); for (let k = 0; k < 6; k++) { if (Math.abs(B['wx' + k][i]) > 1200 || Math.abs(B['wy' + k][i]) > 700) continue; d = Math.max(d, Math.hypot(A['wx' + k][i] - B['wx' + k][i], A['wy' + k][i] - B['wy' + k][i])); } if (d * scale >= px) return (A.t[i] - t0 + 1 / hz) * 1000; }
  return Infinity;
}
