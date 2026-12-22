import type { Ctx } from '../core/types';
import type { Zone } from '../play/input';
import { clamp, damp, smooth, Spring, TAU } from '../core/math';
import { GOLD, INK, calm, el, sheet, svg } from './dom';

/** The glass: a ring that blooms under the thumb, a dot on a spring, an arc that ignites, two whispers on the edge. */
export class Touch {
  private sh; private k = 0; private x = 0; private y = 0; private sx = new Spring(0, 8.5, 0.62); private sy = new Spring(0, 8.5, 0.62); private hot = 0; private lit = false; private boom = 1; private mag = 0; private ang = 0; private pool: HTMLElement[] = []; private pi = 0;
  private btn: { z: Zone; e: HTMLElement; warm: number }[] = []; private shown = false; private side = { r: 0, l: 0, b: 0 }; private probe: HTMLElement;
  constructor(private parent: HTMLElement, private ctx: Ctx) {
    this.sh = sheet(220, 220, 'stick', parent); this.probe = el('div', 'probe', parent); for (let i = 0; i < 6; i++) this.pool.push(el('i', 'ripple', parent));
    const mk = (id: 'sing' | 'rise', body: string) => { const e = el('div', 'edge', parent); svg('0 0 40 40', body, '', e); this.btn.push({ z: { id, x: 0, y: 0, r: 32, on: false }, e, warm: 7 }); };
    mk('sing', '<circle cx="20" cy="20" r="2" class="fill"/><circle cx="20" cy="20" r="6.500"/><path d="M10.800 12.300a12 12 0 0 0 0 15.400M29.200 12.300a12 12 0 0 1 0 15.400"/>'); mk('rise', '<path d="M12 23.500l8-8 8 8"/><circle cx="20" cy="27.500" r="1.500" class="fill"/>');
    ctx.input.onTouch = (kind, x, y) => { if (kind === 'sing' || kind === 'rise') { const b = this.btn.find(q => q.z.id === kind)!; b.warm = 5; } this.ripple(x, y, kind === 'sing' || kind === 'tap' ? 34 : 24); }; addEventListener('resize', () => this.layout()); this.layout();
  }
  /** a small ring of light under a finger */
  ripple(x: number, y: number, r = 30) { const e = this.pool[this.pi++ % this.pool.length]; const s = r / 20; e.animate([{ transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s * 0.22})`, opacity: 0.85 }, { transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s})`, opacity: 0 }], { duration: calm() ? 320 : 620, easing: 'cubic-bezier(.12,.7,.25,1)' }); }
  layout() {
    const c = getComputedStyle(this.probe); this.side = { r: parseFloat(c.paddingRight) || 0, l: parseFloat(c.paddingLeft) || 0, b: parseFloat(c.paddingBottom) || 0 }; const W = innerWidth, H = innerHeight, left = this.ctx.input.lefty, m = 30; const x = left ? this.side.l + m : W - this.side.r - m; const y0 = H > W ? H * 0.52 : H * 0.47;
    this.btn.forEach((b, i) => { b.z.x = x; b.z.y = y0 + (i ? -33 : 33); b.e.style.transform = `translate3d(${b.z.x - 20}px,${b.z.y - 20}px,0)`; });
  }
  /** buttons announce themselves for a few seconds */
  wake() { for (const b of this.btn) b.warm = Math.max(b.warm, 7); }
  update(dt: number, allowed: boolean) {
    const i = this.ctx.input, on = allowed && i.device === 'touch'; if (on !== this.shown) { this.shown = on; for (const b of this.btn) b.e.classList.toggle('on', on); const Z = i.zones as Zone[]; Z.length = 0; if (on) { Z.push(...this.btn.map(b => b.z)); this.layout(); this.wake(); } }
    if (on) for (const b of this.btn) { if (b.z.on) b.warm = 5; b.warm -= dt; const o = b.z.on ? 1 : 0.06 + 0.5 * smooth(0, 2.4, b.warm); const s = o.toFixed(2); if (b.e.dataset.o !== s) { b.e.dataset.o = s; b.e.style.opacity = s; } b.e.classList.toggle('hot', b.z.on); }
    this.stick(dt, on && i.stick.on);
  }
  private stick(dt: number, on: boolean) {
    const s = this.ctx.input.stick, { c, g, w } = this.sh; if (on && this.k < 0.02) { this.sx.x = this.sy.x = 0; this.sx.v = this.sy.v = 0; } if (on) { this.x = s.x; this.y = s.y; } this.k += ((on ? 1 : 0) - this.k) * damp(dt, on ? 0.075 : 0.12); if (this.k < 0.004) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; this.lit = false; return; } c.style.visibility = 'visible';
    const R = s.r, tx = on ? s.dx : 0, ty = on ? s.dy : 0; const dx = this.sx.step(tx, dt), dy = this.sy.step(ty, dt); const l = Math.hypot(tx, ty), m = clamp(l / R); this.mag += (m - this.mag) * damp(dt, 0.05); if (l > 5) this.ang = Math.atan2(ty, tx); const hot = on ? s.surge : 0; this.hot += (hot - this.hot) * damp(dt, 0.06); const lit = hot > 0.5; if (lit && !this.lit) { this.boom = 0; this.ctx.input.rumble(0.3, 0.6, 60); } this.lit = lit; this.boom = Math.min(1, this.boom + dt * 2.1);
    c.style.transform = `translate3d(${(this.x - w / 2).toFixed(1)}px,${(this.y - w / 2).toFixed(1)}px,0)`; g.clearRect(0, 0, w, w); const o = w / 2, k = this.k, grow = on ? 0.55 + 0.45 * (1 - Math.pow(1 - k, 2)) : 0.9 + 0.1 * k; g.lineCap = 'round'; const a = this.ang, r = R * grow;
    const line = (rad: number, a0: number, a1: number, col: string, al: number, lw: number) => { if (al < 0.004) return; g.beginPath(); g.arc(o, o, rad, a0, a1); g.strokeStyle = `rgba(${col},${al.toFixed(3)})`; g.lineWidth = lw; g.stroke(); };
    // a breath of shade first, so that the hairline holds on sand and snow
    line(r, 0, TAU, '0,0,0', 0.16 * k, 3); line(r, 0, TAU, INK, 0.34 * k, 1); const M = this.mag; for (let i = 0; i < 5; i++) { const w2 = 0.95 - i * 0.18; line(r, a - w2, a + w2, INK, 0.13 * M * k, 1.1); }
    const R2 = R * 1.33, near = smooth(0.62, 1, M), sw = 0.3 + 0.34 * near + 0.42 * this.hot; line(R2, a - sw, a + sw, '0,0,0', 0.14 * near * k, 3); line(R2, a - sw, a + sw, this.hot > 0.05 ? GOLD : INK, k * (0.3 * near + 0.7 * this.hot), 1 + 0.9 * this.hot); if (this.hot > 0.02) line(R2, a - sw, a + sw, GOLD, 0.16 * this.hot * k, 7);
    if (this.boom < 1) { const e = 1 - Math.pow(1 - this.boom, 3); line(R2 + 26 * e, a - 0.9 - 0.7 * e, a + 0.9 + 0.7 * e, GOLD, 0.6 * (1 - this.boom) * k, 1); }
    if (M > 0.05) { const q = g.createLinearGradient(o, o, o + dx, o + dy); q.addColorStop(0, `rgba(${INK},0)`); q.addColorStop(1, `rgba(${INK},${(0.3 * k * M).toFixed(3)})`); g.beginPath(); g.moveTo(o, o); g.lineTo(o + dx, o + dy); g.strokeStyle = q; g.lineWidth = 1; g.stroke(); }
    const gx = o + dx, gy = o + dy, col = this.hot > 0.3 ? GOLD : INK, q = g.createRadialGradient(gx, gy, 0, gx, gy, 17); q.addColorStop(0, `rgba(${col},${(0.4 * k).toFixed(3)})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.beginPath(); g.arc(gx, gy, 17, 0, TAU); g.fill(); g.fillStyle = `rgba(${INK},${(0.95 * k).toFixed(3)})`; g.beginPath(); g.arc(gx, gy, 3.3 + this.hot * 0.9, 0, TAU); g.fill();
  }
}
