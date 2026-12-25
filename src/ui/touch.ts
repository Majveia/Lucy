import type { Ctx } from '../core/types';
import type { Zone } from '../play/input';
import { clamp, damp, smooth, Spring, TAU } from '../core/math';
import type { Act } from './glyphs';
import { saveSettings, type Settings } from './settings';
import { disc } from './icons';
import { GOLD, INK, calm, edges, el, sheet, svg } from './dom';

interface Btn { z: Zone; e: HTMLElement; fill: SVGCircleElement; word: HTMLElement; warm: number; p: number; t: number; o: string; f: string; used: number }

/** The glass. The ring opens under the thumb, its hand stands where the thumb pulls and past the edge its ticks catch fire; two rings rest where the other thumb falls. */
export class Touch {
  private sh; private k = 0; private x = 0; private y = 0; private sx = new Spring(0, 9, 0.66); private sy = new Spring(0, 9, 0.66); private hot = 0; private lit = false; private boom = 1; private mag = 0; private ang = -Math.PI / 2; private spin = 0; private pool: HTMLElement[] = []; private pi = 0; private show = 0;
  private btn: Btn[] = []; private shown = false;
  constructor(private parent: HTMLElement, private ctx: Ctx, private S: Settings) {
    this.sh = sheet(220, 220, 'stick', parent); for (let i = 0; i < 6; i++) this.pool.push(el('i', 'ripple', parent));
    const mk = (id: 'sing' | 'rise', word: string) => { const e = el('div', 'key ' + id, parent); const s = svg('-40 -40 80 80', disc(id === 'sing' ? 'sing' : 'leap', 29, 32), '', e); this.btn.push({ z: { id, x: 0, y: 0, r: 41, on: false }, e, fill: s.querySelector('.fill')!, word: el('span', 'tag', e, word), warm: 9, p: 0, t: 0, o: '', f: '', used: 0 }); }; mk('sing', 'sing'); mk('rise', 'leap');
    ctx.input.onTouch = (kind, x, y) => { if (kind === 'sing' || kind === 'rise') { const b = this.btn.find(q => q.z.id === kind)!; b.warm = 6; b.t = 0; b.used++; if (b.used === 3 && !this.S.known.includes(kind)) { this.S.known.push(kind); if (!ctx.shot) saveSettings(this.S); } this.ripple(x, y, 46); } else this.ripple(x, y, kind === 'tap' ? 34 : 24); }; addEventListener('resize', () => this.layout()); this.layout();
  }
  /** a small ring of light under a finger */
  ripple(x: number, y: number, r = 30) { const e = this.pool[this.pi++ % this.pool.length]; const s = r / 20; e.animate([{ transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s * 0.3})`, opacity: 0.95 }, { transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s})`, opacity: 0 }], { duration: calm() ? 320 : 640, easing: 'cubic-bezier(.12,.7,.25,1)' }); }
  /** both on one arc around the lower corner, the same reach for a resting thumb, clear of notch and home bar */
  layout() {
    const e = edges(), W = innerWidth, H = innerHeight, left = this.ctx.input.lefty, tall = H > W, mx = Math.max(tall ? 20 : 59, left ? e.l : e.r) + 32, my = e.b + 23 + 32; const P: Record<string, [number, number]> = { rise: [mx + 61, my], sing: [mx + 1, my + 79] };
    for (const b of this.btn) { const [dx, dy] = P[b.z.id]; b.z.x = left ? dx : W - dx; b.z.y = H - dy; b.e.style.transform = `translate3d(${b.z.x - 40}px,${b.z.y - 40}px,0)`; b.e.classList.toggle('mirror', left); }
  }
  /** buttons announce themselves for a few seconds */
  wake() { for (const b of this.btn) b.warm = Math.max(b.warm, 9); }
  update(dt: number, allowed: boolean, calling: Act | null) {
    const i = this.ctx.input, on = allowed && i.device === 'touch'; if (on !== this.shown) { this.shown = on; for (const b of this.btn) b.e.classList.toggle('on', on); const Z = i.zones as Zone[]; Z.length = 0; if (on) { Z.push(...this.btn.map(b => b.z)); this.layout(); this.wake(); } }
    if (on) for (const b of this.btn) {
      const call = calling === (b.z.id === 'sing' ? 'sing' : 'leap'); if (call) b.warm = Math.max(b.warm, 3); if (b.z.on) { b.warm = 6; b.t += dt; } else b.t = 0; b.warm -= dt;
      // held: the ring fills. A held note sings again each time the ring closes, a held leap keeps rising
      const T = b.z.id === 'sing' ? 1.15 : 0.7; if (b.z.on && b.z.id === 'sing' && b.t >= T) { b.t = 0; b.p = 0; this.ctx.player.pulse(); this.ripple(b.z.x, b.z.y, 46); } const want = b.z.on ? clamp(b.t / T) : 0; b.p = b.z.on ? want : b.p + (0 - b.p) * damp(dt, 0.1);
      const known = this.S.known.includes(b.z.id), low = known ? 0.6 : 0.88, o = (b.z.on ? 1 : low + (1 - low) * smooth(0, 1.6, b.warm)).toFixed(2), f = (1 - b.p).toFixed(3); if (b.o !== o) { b.o = o; b.e.style.opacity = o; } if (b.f !== f) { b.f = f; b.fill.style.strokeDashoffset = f; } b.e.classList.toggle('hot', b.z.on); b.e.classList.toggle('call', call); b.e.classList.toggle('named', call || !known);
    }
    // while the hint speaks about the ring and no thumb is down, the ring shows itself how it is done
    const demo = on && !i.stick.on && (calling === 'move' || calling === 'surge'); this.show = demo ? this.show + dt : 0; this.stick(dt, on && i.stick.on, demo ? calling! : null);
  }
  private stick(dt: number, live: boolean, demo: Act | null) {
    const s = this.ctx.input.stick, { c, g, w } = this.sh, on = live || !!demo; if (on && this.k < 0.02) { this.sx.x = this.sy.x = 0; this.sx.v = this.sy.v = 0; this.spin = 0; } let tx = 0, ty = 0, hot = 0; const R = s.r;
    if (live) { this.x = s.x; this.y = s.y; tx = s.dx; ty = s.dy; hot = s.surge; } else if (demo) { const W = innerWidth, H = innerHeight, wide = W > H; this.x = wide ? (this.ctx.input.lefty ? W - W * 0.17 : W * 0.17) : W * 0.36; this.y = wide ? H * 0.68 : H * 0.72; const t = this.show % 3.2; if (demo === 'move') { const a = t * (TAU / 3.2); tx = Math.sin(a) * R * 0.62; ty = -R * (0.42 + 0.2 * Math.cos(a)); } else { const u = smooth(0.35, 1.15, t) * (1 - smooth(2.5, 2.9, t)); ty = -R * (0.35 + 1.12 * u); hot = smooth(0.7, 1, u); } }
    this.k += ((on ? 1 : 0) - this.k) * damp(dt, on ? 0.07 : 0.12); if (this.k < 0.004) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; this.lit = false; return; } c.style.visibility = 'visible';
    const dx = this.sx.step(tx, dt), dy = this.sy.step(ty, dt), l = Math.hypot(tx, ty), m = clamp(l / R); this.mag += (m - this.mag) * damp(dt, 0.05); if (l > 5) { const a = Math.atan2(ty, tx); this.ang += Math.atan2(Math.sin(a - this.ang), Math.cos(a - this.ang)) * damp(dt, 0.035); } this.hot += (hot - this.hot) * damp(dt, 0.055); const lit = hot > 0.5; if (lit && !this.lit) { this.boom = 0; if (live) this.ctx.input.rumble(0.3, 0.6, 60); } this.lit = lit; this.boom = Math.min(1, this.boom + dt * 2.1); if (!calm()) this.spin += dt * (0.05 + 0.5 * this.hot);
    c.style.transform = `translate3d(${(this.x - w / 2).toFixed(1)}px,${(this.y - w / 2).toFixed(1)}px,0)`; g.clearRect(0, 0, w, w); const o = w / 2, k = this.k * (demo ? 0.8 : 1), e = 1 - Math.pow(1 - this.k, 2), r = R * (on ? 0.5 + 0.5 * e : 0.9 + 0.1 * this.k), M = this.mag, H = this.hot, a = this.ang, turn = this.spin - (1 - e) * 0.7; g.lineCap = 'round';
    const arc = (rad: number, a0: number, a1: number, col: string, al: number, lw: number) => { if (al < 0.004) return; g.beginPath(); g.arc(o, o, rad, a0, a1); g.strokeStyle = `rgba(${col},${al.toFixed(3)})`; g.lineWidth = lw; g.stroke(); }; const spoke = (q: number, r0: number, r1: number) => { const x = Math.cos(q), y = Math.sin(q); g.moveTo(o + x * r0, o + y * r0); g.lineTo(o + x * r1, o + y * r1); }; const near = (q: number, wide: number) => { const d = Math.atan2(Math.sin(q - a), Math.cos(q - a)); return Math.exp(-(d * d) / (2 * wide * wide)); };
    // a breath of shade, so that the figure holds on sand and snow
    const sh = g.createRadialGradient(o, o, r * 0.3, o, o, r * 1.42); sh.addColorStop(0, `rgba(0,0,0,${(0.1 * k).toFixed(3)})`); sh.addColorStop(0.62, `rgba(0,0,0,${(0.2 * k).toFixed(3)})`); sh.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = sh; g.beginPath(); g.arc(o, o, r * 1.42, 0, TAU); g.fill();
    arc(r, 0, TAU, '0,0,0', 0.22 * k, 3.6); arc(r, 0, TAU, INK, 0.9 * k, 1.5); if (M > 0.05) arc(r, a - 0.95, a + 0.95, H > 0.3 ? GOLD : INK, k * M * (0.35 + 0.65 * H), 1.35 + 1.1 * H); if (H > 0.02) arc(r, a - 0.95, a + 0.95, GOLD, 0.2 * H * k, 8);
    // engraving: it lights up where the thumb pulls
    for (let i = 0; i < 60; i++) { const q = (i / 60) * TAU + turn * 0.35, n = near(q, 0.42) * M; g.beginPath(); spoke(q, r * (i % 5 ? 0.945 : 0.9), r * 0.985); g.strokeStyle = `rgba(${H > 0.4 && n > 0.2 ? GOLD : INK},${(k * (0.26 + 0.7 * n)).toFixed(3)})`; g.lineWidth = 1; g.stroke(); }
    // past the ring the engraving breaks out and burns; short of it the hand stands there
    if (H > 0.02) for (let j = -6; j <= 6; j++) { const f = H * Math.exp(-(j * j) / 11), q = a + j * 0.112; g.beginPath(); spoke(q, r * 1.07, r * (1.08 + 0.36 * f)); g.strokeStyle = `rgba(${GOLD},${(k * Math.min(1, 1.2 * f)).toFixed(3)})`; g.lineWidth = 1.2 + 1.1 * f; g.stroke(); }
    const nib = k * Math.min(1, M * 1.7) * (1 - H); if (nib > 0.02) { const p = (rad: number, x = 0): [number, number] => [o + Math.cos(a) * rad - Math.sin(a) * x, o + Math.sin(a) * rad + Math.cos(a) * x]; g.beginPath(); g.moveTo(...p(r - 11)); g.lineTo(...p(r + 2)); g.strokeStyle = `rgba(${GOLD},${nib.toFixed(3)})`; g.lineWidth = 2; g.stroke(); g.beginPath(); g.moveTo(...p(r + 1.5)); g.lineTo(...p(r + 8, 4.3)); g.lineTo(...p(r + 13)); g.lineTo(...p(r + 8, -4.3)); g.closePath(); g.fillStyle = `rgba(${GOLD},${nib.toFixed(3)})`; g.fill(); }
    if (this.boom < 1) { const b = 1 - Math.pow(1 - this.boom, 3); arc(Math.min(r * 1.3 + 30 * b, w / 2 - 2), a - 0.8 - 0.8 * b, a + 0.8 + 0.8 * b, GOLD, 0.7 * (1 - this.boom) * k, 1.2); }
    // the rule of the astrolabe, and the star the thumb carries
    if (M > 0.05) { const q = g.createLinearGradient(o, o, o + dx, o + dy); q.addColorStop(0, `rgba(${INK},0)`); q.addColorStop(1, `rgba(${INK},${(0.55 * k * M).toFixed(3)})`); g.beginPath(); g.moveTo(o, o); g.lineTo(o + dx, o + dy); g.strokeStyle = q; g.lineWidth = 1.2; g.stroke(); }
    const gx = o + dx, gy = o + dy, col = H > 0.3 ? GOLD : INK, q = g.createRadialGradient(gx, gy, 0, gx, gy, 19); q.addColorStop(0, `rgba(${col},${(0.5 * k).toFixed(3)})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.beginPath(); g.arc(gx, gy, 19, 0, TAU); g.fill(); g.fillStyle = `rgba(${INK},${k.toFixed(3)})`; g.beginPath(); g.arc(gx, gy, 4 + H, 0, TAU); g.fill();
  }
}
