import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';

export type Trick = { type: 'roll' | 'flip' | 'spin'; dir: number };
/** a place on the glass that acts like a button. The UI places and draws it; a finger may slide off it into a look */
export interface Zone { id: 'sing' | 'rise'; x: number; y: number; r: number; on: boolean }
type Role = 'stick' | 'look' | 'pair' | 'spent';
interface Finger { id: number; x: number; y: number; sx: number; sy: number; t: number; role: Role; far: number; path: number[]; zone: Zone | null; tx: number; ty: number }

const WASD = ['KeyW', 'KeyA', 'KeyS', 'KeyD'], ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
const now = () => performance.now();
/** when it happened, not when a busy page got round to it */
const when = (e: Event) => { const t = e.timeStamp, n = now(); return t > 0 && t <= n + 5 && n - t < 4000 ? t : n; };

/**
 * One vocabulary for every device.
 *   move  x strafe/carve, y forward        look  radians this frame
 *   surge 0..1 (held)                      rise  -1..1 (dive..climb)
 *   edges: jump, pulse, trick(dir), photo, menu
 *
 * Desktop : mouse steers (pointer lock when the page may have it, cursor steering when not); W A S D, Shift = surge,
 *           Space = leap / rise, C = dive, click or F = sing, Q/E = roll, R = flip, X = spin, P = photo, Esc = pause.
 *           One hand on the mouse: hold the left button to go, the right one to surge.
 *           One hand on the keyboard: W A S D or the arrows alone; next to W A S D the arrows look around.
 *           Trackpad: two fingers look, pinch = distance.
 * Touch   : a stick appears under the thumb, pushing past its ring surges; the other thumb looks; tap = sing,
 *           double tap = leap (hold it to rise), flick = trick, pinch = distance, two resting fingers = photo
 * Gamepad : sticks, RT surge, LT dive, A leap / rise, X or B sing, bumpers roll, Y flip, Start pause, Back photo
 */
export class Input {
  readonly move = new THREE.Vector2(); readonly look = new THREE.Vector2();
  surge = 0; rise = 0; zoom = 0; device: 'mouse' | 'touch' | 'pad' = 'mouse';
  jump = false; pulse = false; trick: Trick | null = null; photo = false; menu = false; any = false;
  /** seconds since the player last touched anything / last looked around */
  idle = 0; lookIdle = 0;
  enabled = true; locked = false; sens = 1; invertY = false;
  /** drawn by the UI: floating stick state in CSS px */
  readonly stick = { on: false, x: 0, y: 0, dx: 0, dy: 0, r: 50, surge: 0 };
  /** cursor in -1..1 while the page may not lock the pointer; `pitchTo` is the pitch it asks for (NaN = nothing) */
  readonly cursor = new THREE.Vector2(); cursorSteer = false; pitchTo = NaN;
  /** left-handed glass: the stick lives on the right */
  lefty = false; haptics = true;
  /** an overlay owns the devices: the game gets nothing, the overlay reads `nav` and `held` */
  blocked = false;
  /** for overlays: edges (x, y, ok, back) and analog values from the pad */
  readonly nav = { x: 0, y: 0, ok: false, back: false, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, lb: false, rb: false };
  readonly zones: Zone[] = [];
  /** the UI answers fingers with light */
  onTouch: ((kind: 'tap' | 'leap' | 'sing' | 'rise' | 'flick', x: number, y: number) => void) | null = null;
  /** the interface sees every press before anybody else does; true = nobody else will */
  guard: ((e: PointerEvent | KeyboardEvent) => boolean) | null = null;
  /** virtual input for tests and for cinematics that steer the rider */
  script: ((t: number, i: Input) => void) | null = null; private st = 0;

  private keys = new Set<string>(); private rawLook = new THREE.Vector2(); private smoothLook = new THREE.Vector2(); private glide = new THREE.Vector2(); private undo = new THREE.Vector2(); private turn = new THREE.Vector2(); private wasd = 99;
  private fingers = new Map<number, Finger>(); private pair: { d: number; t: number; mode: 'wait' | 'pinch' } | null = null; private lastTap = -1e9; private tapX = 0; private tapY = 0; private climb = -1;
  private btn: boolean[] = []; private padOk = true; private edge = 0; private repeat = 0; private navDir = 0;
  private lockTried = -1e9; private everLocked = false; private lockFails = 0; private letting = false; private lostAt = -1e9; private drag = false; private lmb = -1; private avg = 8; private moved = false; private wheelPad = 0;
  private post: (() => void)[] = [];

  constructor(private el: HTMLElement) {
    try { if (matchMedia('(hover: none) and (pointer: coarse)').matches) this.device = 'touch'; } catch { /* a mouse, then */ }
    addEventListener('keydown', e => { this.keydown(e); if (this.guard?.(e)) e.stopImmediatePropagation(); }, true); addEventListener('pointerdown', e => { if (this.guard?.(e)) e.stopImmediatePropagation(); }, true); addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code.startsWith('Meta')) this.keys.clear(); });
    addEventListener('blur', () => this.letGo()); document.addEventListener('visibilitychange', () => { if (document.hidden) this.letGo(); });
    el.addEventListener('pointerdown', e => this.down(e)); addEventListener('pointermove', e => this.moveEv(e)); addEventListener('pointerup', e => this.up(e, false)); addEventListener('pointercancel', e => this.up(e, true));
    el.addEventListener('wheel', e => this.wheel(e), { passive: false });
    // the page must never scroll, zoom, select or open a menu under a thumb
    const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); }; const NP = { passive: false } as AddEventListenerOptions;
    for (const k of ['touchstart', 'touchmove', 'contextmenu', 'dblclick', 'dragstart', 'selectstart']) el.addEventListener(k, stop, NP); for (const k of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(k, stop, NP);
    // nor may anything that lies over the picture move the page: petals, plates, the cross. Only a page longer than the glass, a slider and a picture that is held keep their own ways
    document.addEventListener('touchmove', e => { if (!(e.target as HTMLElement)?.closest?.('.panel,.sheet,input')) stop(e); }, NP); document.addEventListener('wheel', e => { if (e.ctrlKey) stop(e); }, NP);
    document.addEventListener('gesturechange', (e: any) => { if (e.scale && this.device !== 'touch') { this.zoom -= Math.log(e.scale / (this.scale0 || 1)); this.scale0 = e.scale; } }); document.addEventListener('gesturestart', () => { this.scale0 = 1; });
    // browsers sometimes swallow a pointerup: when no finger is left on the glass, none is left here. Only those that were known at that moment: on a busy page the next one may land before the timer runs
    const none = (e: any) => { if (!e.touches || e.touches.length) return; const ghosts = [...this.fingers.values()]; if (ghosts.length) setTimeout(() => { for (const f of ghosts) if (this.fingers.get(f.id) === f) this.drop(f); }, 0); }; addEventListener('touchend', none, { passive: true }); addEventListener('touchcancel', none, { passive: true });
    document.addEventListener('pointerlockchange', () => this.lockChange()); document.addEventListener('pointerlockerror', () => this.lockFail()); document.addEventListener('mouseleave', () => { this.cursor.set(0, 0); this.moved = false; });
  }
  private scale0 = 1;
  /** run once, right after this frame has been drawn (the canvas can be read there) */
  after(f: () => void) { this.post.push(f); }
  held(...c: string[]) { return c.some(k => this.keys.has(k)); }
  /** drop everything that is being held */
  letGo() { this.keys.clear(); this.drag = false; this.lmb = -1; this.climb = -1; for (const f of [...this.fingers.values()]) this.drop(f); }

  // ------------------------------------------------------------------ keyboard
  private keydown(e: KeyboardEvent) {
    const c = e.code, tag = (e.target as HTMLElement)?.tagName; if (e.metaKey || e.ctrlKey || e.altKey) return; if (tag === 'TEXTAREA') return;
    if (!this.blocked && (c === 'Space' || c === 'Tab' || ARROWS.includes(c))) e.preventDefault(); if (e.repeat) return;
    this.any = true; this.idle = 0; this.keys.add(c); if (this.device !== 'pad' || !this.blocked) this.device = 'mouse'; if (WASD.includes(c)) this.wasd = 0;
    const a = ARROWS.indexOf(c); if (a >= 0) this.keyDir = a + 1; if (c === 'KeyP') this.photo = true; if (c === 'Escape' || (c === 'Tab' && !this.blocked)) this.menu = true; if (this.blocked) return;
    if (c === 'Space') this.jump = true; if (c === 'KeyF' || c === 'Enter') this.pulse = true;
    if (c === 'KeyQ') this.trick = { type: 'roll', dir: -1 }; if (c === 'KeyE') this.trick = { type: 'roll', dir: 1 }; if (c === 'KeyR') this.trick = { type: 'flip', dir: 1 }; if (c === 'KeyX') this.trick = { type: 'spin', dir: 1 };
  }

  // ------------------------------------------------------------------ mouse and trackpad
  /** call from a click; falls back to cursor steering where the page may not lock the pointer */
  requestLock() {
    if (this.locked || this.device === 'touch' || this.blocked) return; const n = now(); if (n - this.lockTried < 250) return; this.lockTried = n; const el = this.el as any; if (!el.requestPointerLock) { this.lockFail(); return; }
    try { const p = el.requestPointerLock(); p?.catch?.(() => this.lockFail()); } catch { this.lockFail(); }
    setTimeout(() => { if (!this.locked && !this.cursorSteer && !this.blocked && this.lockTried === n) this.lockFail(); }, 700); // some hosts say neither yes nor no
  }
  releaseLock() { if (!this.locked) return; this.letting = true; try { document.exitPointerLock?.(); } catch { /* already free */ } }
  private lockChange() { const was = this.locked; this.locked = document.pointerLockElement === this.el; if (this.locked) { this.everLocked = true; this.lockFails = 0; this.cursorSteer = false; this.pitchTo = NaN; this.drag = false; } else if (was) { this.lostAt = now(); this.lmb = -1; this.keys.delete('Mouse2'); if (!this.letting) this.menu = true; } this.letting = false; }
  private lockFail() {
    const n = now(); if (this.locked) return; if (n - this.lostAt < 1400 && this.everLocked) { setTimeout(() => { if (!this.blocked) { this.lockTried = -1e9; this.requestLock(); } }, 1450 - (n - this.lostAt)); return; } // browsers refuse for a second after Esc
    this.lockFails++; if (!this.everLocked || this.lockFails > 1) { this.cursorSteer = true; this.moved = false; }
  }
  private wheel(e: WheelEvent) {
    e.preventDefault(); if (this.blocked) return; this.idle = 0; if (e.ctrlKey) { this.zoom += clamp(e.deltaY, -40, 40) * 0.011; return; }
    const fine = e.deltaMode === 0 && (Math.abs(e.deltaX) > 0.5 || Math.abs(e.deltaY) < 34 || e.deltaY % 1 !== 0); this.wheelPad = clamp(this.wheelPad + (fine ? 1 : -3), -6, 6);
    if (this.wheelPad > 1) { const k = 0.0026 * this.sens; this.rawLook.x += clamp(e.deltaX, -120, 120) * k; this.rawLook.y += clamp(e.deltaY, -120, 120) * k * 0.8; this.lookIdle = 0; } else this.zoom += clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -160, 160) * 0.0012;
  }
  private down(e: PointerEvent) {
    this.any = true; this.idle = 0;
    if (e.pointerType === 'mouse') { this.device = 'mouse'; if (e.button === 0) { if (this.locked || this.cursorSteer) this.pulse = true; this.lmb = now(); this.drag = !this.locked && !this.cursorSteer; if (!this.locked && (!this.cursorSteer || this.everLocked)) this.requestLock(); } if (e.button === 2) this.keys.add('Mouse2'); return; }
    this.touch(e);
  }
  private moveEv(e: PointerEvent) {
    if (e.pointerType === 'mouse') {
      const mx = e.movementX || 0, my = e.movementY || 0; if (!mx && !my) return; this.device = 'mouse'; this.cursor.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); this.moved = true;
      const l = Math.hypot(mx, my); if (l > 180 && l > this.avg * 9 + 60) return; this.avg += (l - this.avg) * 0.12; // a locked pointer sometimes jumps by half a screen
      if (this.locked || this.drag) { const k = 0.0021 * this.sens; this.rawLook.x -= mx * k; this.rawLook.y -= my * k; this.lookIdle = 0; this.idle = 0; } else if (this.cursorSteer) this.idle = 0; return;
    }
    const f = this.fingers.get(e.pointerId); if (f) this.slide(f, e.clientX, e.clientY, when(e));
  }
  private up(e: PointerEvent, cancelled: boolean) {
    if (e.pointerType === 'mouse') { if (e.button === 2) this.keys.delete('Mouse2'); else { this.drag = false; this.lmb = -1; } return; }
    const f = this.fingers.get(e.pointerId); if (f) this.lift(f, cancelled, when(e));
  }

  // ------------------------------------------------------------------ touch
  private touch(e: PointerEvent) {
    this.device = 'touch'; const x = e.clientX, y = e.clientY, t = when(e); const f: Finger = { id: e.pointerId, x, y, sx: x, sy: y, t, role: 'look', far: 0, path: [t, x, y], zone: null, tx: 0, ty: 0 }; this.glide.set(0, 0);
    if (this.blocked) return; const old = this.fingers.get(f.id); if (old) this.drop(old); const others = [...this.fingers.values()].filter(q => q.role !== 'spent'); this.fingers.set(f.id, f);
    f.zone = this.zones.reduce<Zone | null>((b, z) => { const d = Math.hypot(z.x - x, z.y - y); return d < z.r && (!b || d < Math.hypot(b.x - x, b.y - y)) ? z : b; }, null); if (f.zone) { f.zone.on = true; this.onTouch?.(f.zone.id, f.zone.x, f.zone.y); if (f.zone.id === 'sing') this.pulse = true; else this.jump = true; return; }
    // two fingers of one hand landing together are a gesture, not two thumbs
    const q = others.find(o => o.zone === null && t - o.t < 170 && o.far < 14 && Math.hypot(o.x - x, o.y - y) < Math.min(330, Math.max(innerWidth, innerHeight) * 0.42)); if (q && others.length === 1) { this.endStick(q); q.role = f.role = 'pair'; this.pair = { d: Math.hypot(q.x - x, q.y - y), t, mode: 'wait' }; return; }
    const wide = innerWidth > innerHeight; const mine = wide ? x < innerWidth * 0.5 !== this.lefty : y > innerHeight * 0.38; if (mine && !others.some(o => o.role === 'stick')) this.startStick(f);
    // the second tap leaps on touch-down, and keeps rising while it is held
    if (t - this.lastTap < 300 && Math.hypot(x - this.tapX, y - this.tapY) < 90) { this.jump = true; this.climb = f.id; this.lastTap = -1e9; this.onTouch?.('leap', x, y); }
  }
  private startStick(f: Finger) { f.role = 'stick'; Object.assign(this.stick, { on: true, x: f.sx, y: f.sy, dx: 0, dy: 0, surge: 0 }); }
  private endStick(f: Finger) { if (f.role === 'stick') { this.stick.on = false; this.stick.dx = this.stick.dy = this.stick.surge = 0; } }
  private slide(f: Finger, x: number, y: number, t: number) {
    const dx = x - f.x, dy = y - f.y; f.x = x; f.y = y; f.far = Math.max(f.far, Math.hypot(x - f.sx, y - f.sy)); f.path.push(t, x, y); while (f.path.length > 6 && t - f.path[0] > 90) f.path.splice(0, 3); this.idle = 0;
    if (f.role === 'pair' && this.pair) {
      const two = [...this.fingers.values()].filter(q => q.role === 'pair'); if (two.length < 2) return; const d = Math.hypot(two[0].x - two[1].x, two[0].y - two[1].y); const P = this.pair;
      if (P.mode === 'pinch') { this.zoom -= Math.log(Math.max(d, 20) / Math.max(P.d, 20)) * 1.1; P.d = d; return; }
      if (Math.abs(d - P.d) > 16 && Math.min(two[0].far, two[1].far) > 5) { P.mode = 'pinch'; P.d = d; return; }
      if (Math.max(two[0].far, two[1].far) > 15) { this.pair = null; const [a, b] = two[0].sx < two[1].sx !== this.lefty ? two : [two[1], two[0]]; this.startStick(a); b.role = 'look'; } else return; // they were thumbs after all
    }
    if (f.role === 'stick') { const s = this.stick; let ox = x - s.x, oy = y - s.y; const l = Math.hypot(ox, oy), m = s.r * 1.62; if (l > m) { const k = 1 - m / l; s.x += ox * k; s.y += oy * k; ox *= m / l; oy *= m / l; } s.dx = ox; s.dy = oy; }
    else if (f.role === 'look' && (!f.zone || f.far > 12)) { const v = Math.hypot(dx, dy) / Math.max(4, t - (f.path[f.path.length - 6] ?? t - 16)); const k = this.touchGain() * (0.78 + 0.5 * smooth(0.15, 1.6, v)); f.tx += dx * k; f.ty += dy * k * 0.85; this.rawLook.x -= dx * k; this.rawLook.y -= dy * k * 0.85; this.lookIdle = 0; }
  }
  private touchGain() { return 0.0052 * this.sens * (900 / Math.max(500, Math.min(innerWidth, innerHeight) * 1.6)); }
  private lift(f: Finger, cancelled: boolean, t: number) {
    const age = t - f.t, p = f.path; const span = Math.max(12, p[p.length - 3] - p[0]), late = t - p[p.length - 3] > 60; const vx = late ? 0 : (f.x - p[1]) / span, vy = late ? 0 : (f.y - p[2]) / span, v = Math.hypot(vx, vy); const role = f.role, zone = f.zone; this.drop(f); if (cancelled || zone || this.blocked) return;
    if (age < 230 && f.far < 13) { this.pulse = true; this.lastTap = t; this.tapX = f.x; this.tapY = f.y; this.onTouch?.('tap', f.x, f.y); return; }
    if ((role === 'look' || role === 'stick') && age < (role === 'look' ? 280 : 190) && v > 0.85 && f.far > 26) { this.trick = Math.abs(vx) > Math.abs(vy) ? { type: 'roll', dir: Math.sign(vx) } : { type: 'flip', dir: -Math.sign(vy) }; this.undo.set(f.tx * 0.85, f.ty * 0.85); this.onTouch?.('flick', f.x, f.y); return; } // the view returns what the flick has turned
    if (role === 'look' && v > 0.12) { const k = this.touchGain() * 1000 * 0.62; this.glide.set(-vx * k, -vy * k * 0.7).clampLength(0, 3.4); }
  }
  private drop(f: Finger) { this.fingers.delete(f.id); if (f.zone) f.zone.on = false; if (this.climb === f.id) this.climb = -1; if (f.role === 'pair') { this.pair = null; for (const q of this.fingers.values()) if (q.role === 'pair') q.role = 'spent'; } this.endStick(f); }

  // ------------------------------------------------------------------ gamepad
  private pad(dt: number) {
    if (!this.padOk) return; let p: Gamepad | null | undefined; try { p = navigator.getGamepads?.().find(g => g && g.connected && g.axes.length >= 2); } catch { this.padOk = false; return; } if (!p) return;
    const stick = (x = 0, y = 0, pow: number) => { const l = Math.hypot(x, y); if (l < 0.13) return [0, 0]; const m = Math.pow(clamp((l - 0.13) / 0.83), pow); return [(x / l) * m, (y / l) * m]; };
    const [lx, ly] = stick(p.axes[0], p.axes[1], 1.25), [rx, ry] = stick(p.axes[2], p.axes[3], 1.7); const val = (i: number) => p!.buttons[i]?.value ?? 0, b = p.buttons.map(x => x.pressed || x.value > 0.4); if (lx || ly || rx || ry || b.some(Boolean)) { this.device = 'pad'; this.idle = 0; this.any = true; }
    const hit = (i: number) => b[i] && !this.btn[i]; const N = this.nav; if (hit(9)) this.menu = true; if (hit(8)) this.photo = true;
    if (this.blocked) { N.ok = hit(0); N.back = hit(1); N.lx = lx; N.ly = ly; N.rx = rx; N.ry = ry; N.lt = val(6); N.rt = val(7); N.lb = b[4]; N.rb = b[5]; if (b[12]) this.navDir = 1; else if (b[13]) this.navDir = 2; else if (b[14]) this.navDir = 3; else if (b[15]) this.navDir = 4; }
    else if (this.device === 'pad') {
      this.move.set(lx, -ly); this.edge = Math.hypot(rx, ry) > 0.93 ? Math.min(this.edge + dt, 0.6) : 0; const fast = 1 + 0.45 * smooth(0.25, 0.6, this.edge); this.rawLook.x -= rx * 2.7 * fast * dt * this.sens; this.rawLook.y -= ry * 1.9 * dt * this.sens; if (rx || ry) this.lookIdle = 0;
      this.surge = Math.max(this.surge, smooth(0.06, 0.92, val(7))); if (b[0]) this.rise = 1; if (val(6) > 0.12) this.rise = -val(6);
      if (hit(0)) this.jump = true; if (hit(2) || hit(1)) this.pulse = true; if (hit(4)) this.trick = { type: 'roll', dir: -1 }; if (hit(5)) this.trick = { type: 'roll', dir: 1 }; if (hit(3)) this.trick = { type: 'flip', dir: 1 };
    }
    this.btn = b;
  }
  /** `ui`: the interface itself asks, so a blocked game is no reason to stay still */
  rumble(strong: number, weak: number, ms: number, ui = false) {
    if (!this.haptics || (this.blocked && !ui)) return;
    try { if (this.device === 'pad' && this.padOk) { const p: any = navigator.getGamepads?.().find(g => g && g.connected); p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(strong), weakMagnitude: clamp(weak) })?.catch?.(() => {}); } else if (this.device === 'touch' && (navigator as any).userActivation?.hasBeenActive !== false) navigator.vibrate?.(Math.round(clamp(ms * 0.16 * (0.5 + strong + weak * 0.6), 4, 26))); } catch { /* no motor */ }
  }

  // ------------------------------------------------------------------ frame
  /** call once per frame before gameplay */
  begin(dt: number) {
    this.idle += dt; this.lookIdle += dt; this.wasd += dt; const k = this.keys, h = (...c: string[]) => (c.some(x => k.has(x)) ? 1 : 0); if (k.size) this.idle = 0; if (h(...WASD)) this.wasd = 0;
    let x = h('KeyD') - h('KeyA'), y = h('KeyW') - h('KeyS'); const ax = h('ArrowRight') - h('ArrowLeft'), ay = h('ArrowUp') - h('ArrowDown'); const arrowsLook = this.wasd < 8;
    if (!arrowsLook) { x += ax; y += ay; } this.turn.x += ((arrowsLook ? ax : 0) - this.turn.x) * damp(dt, 0.07); this.turn.y += ((arrowsLook ? ay : 0) - this.turn.y) * damp(dt, 0.07);
    if (this.turn.lengthSq() > 1e-4) { this.rawLook.x -= this.turn.x * 2.2 * dt * this.sens; this.rawLook.y += this.turn.y * 1.4 * dt * this.sens; if (ax || ay) this.lookIdle = 0; } else this.turn.set(0, 0);
    if (this.lmb > 0 && now() - this.lmb > 220 && (this.locked || this.cursorSteer)) { y = Math.max(y, 1); this.idle = 0; }
    this.move.set(clamp(x, -1, 1), clamp(y, -1, 1)); if (this.move.lengthSq() > 1) this.move.normalize();
    this.surge = h('ShiftLeft', 'ShiftRight', 'Mouse2'); this.rise = h('Space') - h('KeyC'); if (this.climb >= 0 || this.zones.some(z => z.on && z.id === 'rise')) this.rise = 1;
    if (this.stick.on) {
      const s = this.stick, l = Math.hypot(s.dx, s.dy), m = Math.pow(clamp((l - 6) / (s.r - 6)), 1.15); const a = Math.atan2(s.dx, -s.dy), d = 0.13, b = Math.sign(a) * Math.max(0, Math.abs(a) - d) * (Math.PI / (Math.PI - d)); // a little calm around straight ahead
      this.move.set(Math.sin(b) * m, Math.cos(b) * m); s.surge = smooth(s.r * 1.16, s.r * 1.5, l); this.surge = Math.max(this.surge, s.surge); this.idle = 0;
    }
    if (this.surge > 0.2 && this.move.lengthSq() < 0.02) this.move.y = 1;
    if (this.fingers.size) this.idle = 0; if (this.pair?.mode === 'wait' && now() - this.pair.t > 560) { this.pair = null; for (const f of this.fingers.values()) f.role = 'spent'; this.photo = true; this.rumble(0, 0.4, 60); }
    // where the pointer cannot be locked, its distance from the centre is the turn and its height is the pitch
    if (this.cursorSteer && !this.locked && this.device === 'mouse' && !this.blocked) { const f = (v: number, d: number, p: number) => Math.sign(v) * Math.pow(Math.max(0, Math.abs(v) - d) / (1 - d), p); const cx = this.moved ? f(clamp(this.cursor.x, -1, 1), 0.07, 1.7) : 0; this.turnC += (cx - this.turnC) * damp(dt, 0.09); this.rawLook.x -= this.turnC * 2.5 * dt * this.sens; this.pitchTo = this.moved ? -f(clamp(this.cursor.y, -1, 1), 0.06, 1.25) * 0.95 * (this.invertY ? -1 : 1) : NaN; if (Math.abs(cx) > 0.02) this.lookIdle = 0; } else { this.pitchTo = NaN; this.turnC = 0; }
    if (this.glide.lengthSq() > 1e-5) { const q = damp(dt, 0.15) * 0.15; this.rawLook.addScaledVector(this.glide, q); this.glide.multiplyScalar(Math.exp(-dt / 0.15)); } if (this.undo.lengthSq() > 1e-8) { const q = damp(dt, 0.13); this.rawLook.addScaledVector(this.undo, q); this.undo.multiplyScalar(1 - q); }
    this.nav.x = this.nav.y = 0; this.nav.ok = this.nav.back = false; this.navDir = 0; this.pad(dt); if (this.script) { this.st += dt; this.script(this.st, this); } else this.st = 0;
    // fingers arrive in uneven beats: a whisper of smoothing, too short to feel
    if (this.device === 'touch') { this.smoothLook.copy(this.rawLook).multiplyScalar(damp(dt, 0.012)); this.look.copy(this.smoothLook); this.rawLook.sub(this.smoothLook); } else { this.look.copy(this.rawLook); this.rawLook.set(0, 0); }
    if (this.invertY) this.look.y *= -1;
    if (this.blocked) this.overlay(dt); if (!this.blocked) this.keyDir = 0; if (!this.enabled || this.blocked) { this.move.set(0, 0); this.look.set(0, 0); this.surge = this.rise = 0; this.jump = this.pulse = false; this.trick = null; this.pitchTo = NaN; if (this.blocked) this.zoom = 0; }
  }
  private turnC = 0;
  /** arrows, d-pad and stick become steps with repeat */
  private overlay(dt: number) {
    const N = this.nav, k = this.keys; let d = this.navDir || this.keyDir; this.keyDir = 0; if (!d) { if (k.has('ArrowUp')) d = 1; else if (k.has('ArrowDown')) d = 2; else if (k.has('ArrowLeft')) d = 3; else if (k.has('ArrowRight')) d = 4; else if (Math.abs(N.ly) > 0.55) d = N.ly < 0 ? 1 : 2; else if (Math.abs(N.lx) > 0.55) d = N.lx < 0 ? 3 : 4; }
    if (d !== this.lastDir) { this.lastDir = d; this.repeat = 0.36; } else if (d) { this.repeat -= dt; if (this.repeat > 0) return; this.repeat = 0.085; } if (!d) return; if (d < 3) N.y = d === 1 ? -1 : 1; else N.x = d === 3 ? -1 : 1;
  }
  private lastDir = 0; private keyDir = 0;
  /** clear one-frame edges; whatever wanted to see the finished frame runs first */
  end() { if (this.post.length) { const p = this.post; this.post = []; for (const f of p) { try { f(); } catch (e) { console.error(e); } } } this.jump = this.pulse = this.photo = this.menu = this.any = false; this.trick = null; this.zoom = 0; }
}
