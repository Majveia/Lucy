import type { Ctx } from '../core/types';
import type { Zone } from '../play/input';
import { clamp, damp, smooth, Spring, TAU } from '../core/math';
import { play, type Act } from './glyphs';
import { beadOf, flame, rim, type Rim } from './halo';
import type { Seat } from './hints';
import { ICON } from './icons';
import { saveSettings, type Settings } from './settings';
import { calm, edges, el, sheet, svg } from './dom';

type Sheet = ReturnType<typeof sheet>; type Asked = { act: Act; t: number; done: boolean } | null;
interface Btn { z: Zone; act: 'sing' | 'leap'; e: HTMLElement; s: Sheet; warm: number; t: number; p: number; hot: number; k: number; used: number; o: string; was: string }
const KEY = 32, PAD = 122, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The glass. The same ring as everywhere: large under the thumb, where the bead is pulled and burns past the edge, and twice small
 * where the other thumb falls. It lies in its place with its name until it is known; then it only opens where a thumb comes down.
 */
export class Touch {
  private sh: Sheet; private tag: HTMLElement; private k = 0; private x = 0; private y = 0; private sx = new Spring(0, 9, 0.66); private sy = new Spring(0, 9, 0.66); private hot = 0; private lit = false; private boom = 1; private mag = 0; private ang = 0; private spin = 0; private pool: HTMLElement[] = []; private pi = 0; private was = ''; private tagged = ''; private home = { x: 0, y: 0 }; private pushed = 0; private held = false; private grip = 0;
  private btn: Btn[] = []; private shown = false;
  constructor(private parent: HTMLElement, private ctx: Ctx, private S: Settings) {
    this.sh = sheet(232, 232, 'stick', parent); this.tag = el('span', 'tag soft', parent, 'glide'); for (let i = 0; i < 6; i++) this.pool.push(el('i', 'ripple', parent));
    const mk = (id: 'sing' | 'rise', act: 'sing' | 'leap') => { const e = el('div', 'key ' + id, parent), s = sheet(PAD, PAD, '', e); svg('0 0 24 24', ICON[act], 'pic', e); el('span', 'tag soft', e, act); this.btn.push({ z: { id, x: 0, y: 0, r: 41, on: false }, act, e, s, warm: 9, t: 0, p: 0, hot: 0, k: 0, used: 0, o: '', was: '' }); }; mk('sing', 'sing'); mk('rise', 'leap');
    ctx.input.onTouch = (kind, x, y) => { if (kind === 'sing' || kind === 'rise') { const b = this.btn.find(q => q.z.id === kind)!; b.warm = 6; b.t = 0; if (++b.used === 3) this.learn(kind); this.ripple(x, y, 46); } else this.ripple(x, y, kind === 'tap' ? 34 : 24); }; addEventListener('resize', () => this.layout()); this.layout();
  }
  /** used three times: it needs no name any more */
  private learn(id: string) { if (this.S.known.includes(id)) return; this.S.known.push(id); if (!this.ctx.shot) saveSettings(this.S); }
  /** a small ring of light under a finger */
  ripple(x: number, y: number, r = 30) { const e = this.pool[this.pi++ % this.pool.length]; const s = r / 20; e.animate([{ transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s * 0.3})`, opacity: 0.95 }, { transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s})`, opacity: 0 }], { duration: calm() ? 320 : 640, easing: 'cubic-bezier(.12,.7,.25,1)' }); }
  /** the small ones on one arc around the lower corner, the same reach for a resting thumb; the large one lies opposite, all names clear of notch and home bar */
  layout() {
    const e = edges(), W = innerWidth, H = innerHeight, left = this.ctx.input.lefty, tall = H > W, mx = Math.max(tall ? 20 : 59, left ? e.l : e.r) + KEY, my = e.b + 26 + KEY; const P: Record<string, [number, number]> = { rise: [mx + 61, my], sing: [mx + 1, my + 88] };
    for (const b of this.btn) { const [dx, dy] = P[b.z.id]; b.z.x = left ? dx : W - dx; b.z.y = H - dy; b.e.style.transform = `translate3d(${b.z.x - 40}px,${b.z.y - 40}px,0)`; }
    const R = this.ctx.input.stick.r, hx = Math.max(tall ? 20 : 52, left ? e.r : e.l) + R + (tall ? 8 : 6); this.home = { x: left ? W - hx : hx, y: H - e.b - 32 - R }; this.was = '';
  }
  /** buttons announce themselves for a few seconds */
  wake() { for (const b of this.btn) b.warm = Math.max(b.warm, 9); }
  /** which ring shows this, and where there is room for the words */
  seat(act: Act): Seat | null {
    const W = innerWidth, R = this.ctx.input.stick.r, b = this.btn.find(q => q.act === act); if (b) return { x: b.z.x, y: b.z.y, r: KEY, side: b.z.x > W / 2 ? -1 : 1 };
    return act === 'move' || act === 'surge' || act === 'dive' ? { x: this.k < 0.02 ? this.home.x : this.x, y: this.k < 0.02 ? this.home.y : this.y, r: R, side: (this.k < 0.02 ? this.home.x : this.x) < W / 2 ? 1 : -1 } : null;
  }
  update(dt: number, allowed: boolean, asked: Asked) {
    const i = this.ctx.input, on = allowed && i.device === 'touch'; if (on !== this.shown) { this.shown = on; for (const b of this.btn) b.e.classList.toggle('on', on); const Z = i.zones as Zone[]; Z.length = 0; if (on) { Z.push(...this.btn.map(b => b.z)); this.layout(); this.wake(); } }
    if (on) for (const b of this.btn) {
      const q = asked?.act === b.act ? asked : null; if (q) b.warm = Math.max(b.warm, 3); if (b.z.on) { b.warm = 6; b.t += dt; } else b.t = 0; b.warm -= dt;
      // held: the bead goes round and leaves gold behind. A held note sings again each time the ring closes, a held leap keeps rising
      const T = b.act === 'sing' ? 1.15 : 0.7; if (b.z.on && b.act === 'sing' && b.t >= T) { b.t = 0; b.p = 0; this.ctx.player.pulse(); this.ripple(b.z.x, b.z.y, 46); } b.p = b.z.on ? clamp(b.t / T) : b.p * (1 - damp(dt, 0.09)); b.hot += ((b.z.on ? 1 : 0) - b.hot) * damp(dt, b.z.on ? 0.02 : 0.12);
      const known = this.S.known.includes(b.z.id), low = known ? 0.62 : 0.92, o = (b.z.on || q ? 1 : low + (1 - low) * smooth(0, 1.6, b.warm)).toFixed(2); if (b.o !== o) { b.o = o; b.e.style.opacity = o; } b.e.classList.toggle('hot', b.z.on); b.e.classList.toggle('named', !known && !q); b.e.style.setProperty('--p', b.p.toFixed(3));
      const m = q && !b.z.on ? play(b.act, 'touch', q.t) : null, s: Rim = m ? { r: KEY * (1 - 0.07 * m.press), a: m.a, d: m.d, fill: q!.done ? 1 : m.fill, wave: q!.done ? 0 : m.wave, b: beadOf(KEY) + 1.2 } : { r: KEY * (1 - 0.06 * b.hot), a: b.p * TAU, fill: b.p, b: beadOf(KEY) + 0.8 * b.hot }; s.plate = 0.42; this.put(b, s);
    }
    this.stick(dt, on, on && i.stick.on, asked && (asked.act === 'move' || asked.act === 'surge' || asked.act === 'dive') ? asked : null);
  }
  /** drawn again only when something about it has changed */
  private put(b: Btn, s: Rim) { const k = [s.r, s.a, s.d, s.fill, s.wave, s.b].map(v => (v ?? 0).toFixed(2)).join(); if (k === b.was) return; b.was = k; b.s.clear(); rim(b.s.g, PAD / 2, PAD / 2, s); }
  private stick(dt: number, on: boolean, live: boolean, asked: Asked) {
    const s = this.ctx.input.stick, { c, g, w } = this.sh, R = s.r, known = this.S.known.includes('glide'), demo = on && !live && !!asked, up = on && (live || demo || !known);
    // three real pulls, and it needs neither its place nor its name any more
    if (live) { this.pushed += dt * smooth(0.3, 0.7, this.mag); this.held = true; } else if (this.held) { this.held = false; if (this.pushed > 0.6) { this.pushed = 0; if (++this.grip === 3) this.learn('glide'); } }
    if (up && this.k < 0.02) { this.sx.x = this.sy.x = 0; this.sx.v = this.sy.v = 0; this.x = live ? s.x : this.home.x; this.y = live ? s.y : this.home.y; } const to = live ? s : this.home, f = damp(dt, live ? 0.022 : 0.09); if (up) { this.x += (to.x - this.x) * f; this.y += (to.y - this.y) * f; if (Math.hypot(to.x - this.x, to.y - this.y) < 0.3) { this.x = to.x; this.y = to.y; } }
    this.k += ((up ? 1 : 0) - this.k) * damp(dt, up ? 0.07 : 0.12); if (up && this.k > 0.995) this.k = 1; const word = (up && !known && !asked ? smooth(0.4, 1, this.k) : 0).toFixed(2), at = `translate3d(${this.x.toFixed(1)}px,${(this.y + R + 9).toFixed(1)}px,0) translateX(-50%)`; if (word + at !== this.tagged) { this.tagged = word + at; this.tag.style.opacity = word; this.tag.style.transform = at; }
    if (this.k < 0.004) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; this.lit = false; this.was = ''; return; } c.style.visibility = 'visible';
    // where the bead wants to be: under the thumb, or where the lesson takes it
    let tx = 0, ty = 0, hot = 0; if (live) { tx = s.dx; ty = s.dy; hot = s.surge; } else if (demo) { const m = play(asked!.act, 'touch', asked!.t); tx = Math.sin(m.a) * R * m.d; ty = -Math.cos(m.a) * R * m.d; hot = m.hot; }
    const dx = this.sx.step(tx, dt), dy = this.sy.step(ty, dt), l = Math.hypot(dx, dy); this.mag += (clamp(Math.hypot(tx, ty) / R) - this.mag) * damp(dt, 0.05); if (l > 5) this.ang += wrap(Math.atan2(dx, -dy) - this.ang) * damp(dt, 0.03); this.hot += (hot - this.hot) * damp(dt, 0.055); const lit = hot > 0.5; if (lit && !this.lit) { this.boom = 0; if (live) this.ctx.input.rumble(0.3, 0.6, 60); } this.lit = lit; this.boom = Math.min(1, this.boom + dt * 1.9); if (!calm()) this.spin += dt * 0.5 * this.hot;
    c.style.transform = `translate3d(${(this.x - w / 2).toFixed(1)}px,${(this.y - w / 2).toFixed(1)}px,0)`; const key = [l < 0.3 ? 0 : dx, l < 0.3 ? 0 : dy, this.hot, this.mag, this.boom, this.spin, this.k, live].map(v => Number(v).toFixed(2)).join(); if (key === this.was && !(live && asked)) return; this.was = key;
    const o = w / 2, open = 1 - (1 - this.k) ** 2, r = R * (0.72 + 0.28 * open); g.clearRect(0, 0, w, w); rim(g, o, o, { r, al: this.k * (live || demo ? 1 : 0.94), a: this.ang, d: l / R, b: 8.4 + 1.4 * smooth(0.1, 0.6, this.mag) * (1 - this.hot), lit: 0.95 * smooth(0.12, 0.85, this.mag), hot: this.hot, turn: this.spin, plate: 0.34, wave: this.boom < 1 && this.boom > 0 ? this.boom : 0, trail: demo && asked!.act !== 'move' ? 0 : undefined });
    // the thumb is already down while the lesson runs: the place where it has to go glows
    if (live && asked && asked.act === 'surge' && this.hot < 0.5) flame(g, o, o, r, this.mag > 0.2 ? this.ang : 0, 1, (0.34 + 0.24 * Math.sin(asked.t * 5)) * (1 - 2 * this.hot));
  }
}
