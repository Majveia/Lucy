import * as THREE from 'three';
import { clamp, damp, smooth } from '../core/math';

/**
 * One vocabulary for every device.
 *   move  x strafe/carve, y forward        look  radians this frame
 *   surge 0..1 (held)                      rise  -1..1 (dive..climb)
 *   edges: jump, pulse, trick(dir), photo, menu
 *
 * Desktop : mouse steers (pointer lock when the page may have it, cursor-offset steering when not),
 *           W A S D, Shift = surge, Space = rise / hop, C or Ctrl = dive, click or F = sing, Q/E = roll, R = flip, P = photo
 * Touch   : left thumb = floating stick, pushing past its ring surges; right thumb = look;
 *           tap = sing, double tap = hop, flick = roll, pinch = distance
 * Gamepad : sticks, RT surge, LT dive, A hop/rise, X sing, bumpers roll, Y flip
 */
export class Input {
  readonly move = new THREE.Vector2(); readonly look = new THREE.Vector2();
  surge = 0; rise = 0; zoom = 0; device: 'mouse' | 'touch' | 'pad' = 'mouse';
  jump = false; pulse = false; trick: { type: 'roll' | 'flip' | 'spin'; dir: number } | null = null; photo = false; menu = false; any = false;
  /** seconds since the player last touched anything / last looked around */
  idle = 0; lookIdle = 0;
  enabled = true; locked = false; sens = 1; invertY = false;
  /** drawn by the UI: floating stick state in CSS px */
  readonly stick = { on: false, x: 0, y: 0, dx: 0, dy: 0, r: 46, surge: 0 };
  readonly cursor = new THREE.Vector2(); cursorSteer = false;
  private keys = new Set<string>(); private rawLook = new THREE.Vector2(); private smoothLook = new THREE.Vector2();
  private touches = new Map<number, { x: number; y: number; sx: number; sy: number; t: number; role: 'stick' | 'look'; moved: number; vx: number; vy: number; lt: number }>();
  private lastTap = 0; private pinch = 0; private btn: boolean[] = []; private lockTried = 0; private drag = false; private jumpHeld = false;
  /** virtual input for tests and for cinematics that steer the rider */
  script: ((t: number, i: Input) => void) | null = null; private st = 0;

  constructor(private el: HTMLElement) {
    addEventListener('keydown', e => { if (e.repeat || (e.target as HTMLElement)?.tagName === 'INPUT') return; this.key(e.code, true); if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => this.key(e.code, false)); addEventListener('blur', () => { this.keys.clear(); this.drag = false; });
    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => this.down(e)); addEventListener('pointermove', e => this.moveEv(e)); addEventListener('pointerup', e => this.up(e)); addEventListener('pointercancel', e => this.up(e));
    el.addEventListener('wheel', e => { this.zoom += e.deltaY * 0.0012; e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (this.locked) this.cursorSteer = false; });
    document.addEventListener('mouseleave', () => { this.cursor.set(0, 0); });
  }
  private key(c: string, d: boolean) {
    this.any = this.any || d; this.idle = 0; if (d) { this.keys.add(c); this.device = 'mouse'; } else this.keys.delete(c);
    if (!d) return;
    if (c === 'Space') this.jump = true; if (c === 'KeyF' || c === 'Enter') this.pulse = true;
    if (c === 'KeyQ') this.trick = { type: 'roll', dir: -1 }; if (c === 'KeyE') this.trick = { type: 'roll', dir: 1 }; if (c === 'KeyR') this.trick = { type: 'flip', dir: 1 }; if (c === 'KeyX') this.trick = { type: 'spin', dir: 1 };
    if (c === 'KeyP') this.photo = true; if (c === 'Escape') this.menu = true;
  }
  requestLock() { if (this.locked || this.device === 'touch') return; const n = performance.now(); if (n - this.lockTried < 1200) return; this.lockTried = n; try { const p = (this.el as any).requestPointerLock?.({ unadjustedMovement: true }); p?.catch?.(() => { try { const q = (this.el as any).requestPointerLock?.(); q?.catch?.(() => { this.cursorSteer = true; }); } catch { this.cursorSteer = true; } }); if (!p) setTimeout(() => { if (!this.locked) this.cursorSteer = true; }, 400); } catch { this.cursorSteer = true; } }
  private down(e: PointerEvent) {
    this.any = true; this.idle = 0;
    if (e.pointerType === 'mouse') { this.device = 'mouse'; if (e.button === 0) { if (this.locked || this.cursorSteer) this.pulse = true; if (this.enabled) this.requestLock(); this.drag = !this.locked; } if (e.button === 2) this.keys.add('Mouse2'); return; }
    this.device = 'touch'; const left = e.clientX < innerWidth * 0.45; const hasStick = [...this.touches.values()].some(t => t.role === 'stick');
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), role: left && !hasStick ? 'stick' : 'look', moved: 0, vx: 0, vy: 0, lt: performance.now() });
    if (left && !hasStick) Object.assign(this.stick, { on: true, x: e.clientX, y: e.clientY, dx: 0, dy: 0, surge: 0 });
  }
  private moveEv(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.device = 'mouse'; this.cursor.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1); const k = 0.0021 * this.sens; if (this.locked || this.drag) { this.rawLook.x -= e.movementX * k; this.rawLook.y -= e.movementY * k; this.lookIdle = 0; this.idle = 0; } return; }
    const t = this.touches.get(e.pointerId); if (!t) return; const dx = e.clientX - t.x, dy = e.clientY - t.y, n = performance.now(); const h = Math.max(8, n - t.lt); t.vx = t.vx * 0.6 + (dx / h) * 0.4; t.vy = t.vy * 0.6 + (dy / h) * 0.4; t.lt = n; t.x = e.clientX; t.y = e.clientY; t.moved += Math.abs(dx) + Math.abs(dy); this.idle = 0;
    const looks = [...this.touches.values()].filter(q => q.role === 'look');
    if (looks.length === 2) { const d = Math.hypot(looks[0].x - looks[1].x, looks[0].y - looks[1].y); if (this.pinch) this.zoom -= (d - this.pinch) * 0.006; this.pinch = d; return; }
    if (t.role === 'look') { const k = 0.0052 * this.sens * (900 / Math.max(500, Math.min(innerWidth, innerHeight) * 1.6)); this.rawLook.x -= dx * k; this.rawLook.y -= dy * k * 0.85; this.lookIdle = 0; }
    else { const r = this.stick.r; let ox = t.x - this.stick.x, oy = t.y - this.stick.y; const l = Math.hypot(ox, oy); const max = r * 1.75; if (l > max) { this.stick.x += ox * (1 - max / l); this.stick.y += oy * (1 - max / l); ox *= max / l; oy *= max / l; } this.stick.dx = ox; this.stick.dy = oy; }
  }
  private up(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.drag = false; if (e.button === 2) this.keys.delete('Mouse2'); return; }
    const t = this.touches.get(e.pointerId); if (!t) return; this.touches.delete(e.pointerId); this.pinch = 0; const n = performance.now(), age = n - t.t;
    if (t.role === 'stick') { this.stick.on = false; this.stick.dx = this.stick.dy = this.stick.surge = 0; if (age < 220 && t.moved < 12) this.pulse = true; return; }
    if (age < 260 && t.moved < 14) { if (n - this.lastTap < 320) { this.jump = true; this.lastTap = 0; } else { this.pulse = true; this.lastTap = n; } }
    else if (age < 240 && Math.hypot(t.vx, t.vy) > 1.1) this.trick = Math.abs(t.vx) > Math.abs(t.vy) ? { type: 'roll', dir: Math.sign(t.vx) } : { type: 'flip', dir: Math.sign(t.vy) };
  }
  private pad(dt: number) {
    const p = navigator.getGamepads?.().find(g => g && g.connected); if (!p) return; const dz = (v: number) => { const a = Math.abs(v); return a < 0.14 ? 0 : Math.sign(v) * Math.pow((a - 0.14) / 0.86, 1.5); };
    const lx = dz(p.axes[0]), ly = dz(p.axes[1]), rx = dz(p.axes[2]), ry = dz(p.axes[3]); const b = p.buttons.map(x => x.value > 0.4); if (lx || ly || rx || ry || b.some(Boolean)) { this.device = 'pad'; this.idle = 0; this.any = true; }
    if (this.device !== 'pad') return; this.move.set(lx, -ly); this.rawLook.x -= rx * 2.9 * dt * this.sens; this.rawLook.y -= ry * 2.1 * dt * this.sens; if (rx || ry) this.lookIdle = 0; this.surge = Math.max(this.surge, p.buttons[7]?.value ?? 0); if (b[0]) this.rise = 1; if ((p.buttons[6]?.value ?? 0) > 0.2) this.rise = -(p.buttons[6].value);
    const hit = (i: number) => b[i] && !this.btn[i]; if (hit(0)) this.jump = true; if (hit(2) || hit(1)) this.pulse = true; if (hit(4)) this.trick = { type: 'roll', dir: -1 }; if (hit(5)) this.trick = { type: 'roll', dir: 1 }; if (hit(3)) this.trick = { type: 'flip', dir: 1 }; if (hit(9)) this.menu = true; if (hit(8)) this.photo = true; this.btn = b;
  }
  rumble(strong: number, weak: number, ms: number) { try { const p: any = navigator.getGamepads?.().find(g => g && g.connected); p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }); if (this.device === 'touch') navigator.vibrate?.(Math.min(30, ms * 0.3)); } catch {} }
  /** call once per frame before gameplay */
  begin(dt: number) {
    this.idle += dt; this.lookIdle += dt; const k = this.keys, h = (...c: string[]) => c.some(x => k.has(x));
    this.move.set((h('KeyD', 'ArrowRight') ? 1 : 0) - (h('KeyA', 'ArrowLeft') ? 1 : 0), (h('KeyW', 'ArrowUp') ? 1 : 0) - (h('KeyS', 'ArrowDown') ? 1 : 0)); if (this.move.lengthSq() > 1) this.move.normalize();
    this.surge = h('ShiftLeft', 'ShiftRight', 'Mouse2') ? 1 : 0; this.rise = (h('Space') ? 1 : 0) - (h('KeyC', 'ControlLeft') ? 1 : 0); if (k.size) this.idle = 0;
    if (this.surge && this.move.lengthSq() === 0) this.move.y = 1;
    if (this.stick.on) { const r = this.stick.r, l = Math.hypot(this.stick.dx, this.stick.dy), m = clamp((l - 5) / (r - 5)); if (l > 1) this.move.set((this.stick.dx / l) * m, (-this.stick.dy / l) * m); this.stick.surge = smooth(r * 1.12, r * 1.6, l); this.surge = Math.max(this.surge, this.stick.surge); }
    if (this.cursorSteer && !this.locked && this.device === 'mouse' && !this.drag) { const f = (v: number) => { const a = Math.max(0, Math.abs(v) - 0.12) / 0.88; return Math.sign(v) * a * a; }; const x = f(this.cursor.x), y = f(this.cursor.y); this.rawLook.x -= x * 2.3 * dt * this.sens; this.rawLook.y -= y * 1.6 * dt * this.sens; if (x || y) this.lookIdle = 0; }
    this.pad(dt); if (this.script) { this.st += dt; this.script(this.st, this); } else this.st = 0;
    // a whisper of smoothing: removes sensor jitter, adds no perceptible lag
    this.smoothLook.lerp(this.rawLook, this.device === 'mouse' ? 1 : damp(dt, 0.03)); this.look.copy(this.smoothLook); if (this.invertY) this.look.y *= -1; if (this.device === 'mouse') this.rawLook.set(0, 0); else this.rawLook.sub(this.smoothLook);
    if (this.device !== 'mouse') this.smoothLook.multiplyScalar(0.0);
    if (!this.enabled) { this.move.set(0, 0); this.look.set(0, 0); this.surge = this.rise = 0; this.jump = this.pulse = false; this.trick = null; }
  }
  /** clear one-frame edges */
  end() { this.jump = this.pulse = this.photo = this.menu = this.any = false; this.trick = null; this.zoom = 0; }
}
