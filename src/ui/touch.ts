import type { Ctx } from '../core/types';
import type { Zone } from '../play/input';
import { clamp, damp, smooth, Spring, TAU } from '../core/math';
import { play, type Act } from './glyphs';
import { beadOf } from './halo';
import type { Seat } from './hints';
import { icon } from './icons';
import { Plate } from './plate';
import type { Ring } from './ring';
import { saveSettings, type Settings } from './settings';
import { V, calm, edges, el } from './dom';

type Asked = { act: Act; t: number; done: boolean } | null;
interface Btn { z: Zone; act: 'sing' | 'leap'; p: Plate; x: number; y: number; warm: number; t: number; run: number; hot: number }
const KEY = 32, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The glass. The one ring lies where the left thumb falls and comes to it as soon as it is down; the bead leaves the edge, is pulled, and burns past it. Two plates
 * slide out of the ring to the other thumb. A name stands under each until it has been used once. Idle they step back to 45 %; whoever holds still for eight
 * seconds sees everything again, with its name.
 */
export class Touch {
  private tag: HTMLElement; private x = 0; private y = 0; private sx = new Spring(0, 9, 0.66); private sy = new Spring(0, 9, 0.66); private hot = 0; private lit = false; private boom = 1; private mag = 0; private ang = 0; private spin = 0; private pool: HTMLElement[] = []; private pi = 0; private tagged = ''; private home = { x: 0, y: 0 }; private pushed = 0; private warm = 0;
  private btn: Btn[] = []; private shown = false; /** radius of the ring under the thumb */ private r = 50;
  constructor(private parent: HTMLElement, private ctx: Ctx, private S: Settings, private ring: Ring) {
    this.tag = el('span', 'tag soft', parent, 'glide'); for (let i = 0; i < 6; i++) this.pool.push(el('i', 'ripple', parent));
    const mk = (id: 'sing' | 'rise', act: 'sing' | 'leap', delay: number) => { const b: Btn = { z: { id, x: 0, y: 0, r: 41, on: false }, act, p: new Plate(parent, 'key ' + id, (g, x, y) => icon(g, act, x, y, 31 * (1 - 0.08 * b.hot), 1, b.hot), KEY, [act], false), x: 0, y: 0, warm: 0, t: 0, run: 0, hot: 0 }; b.p.delay = delay; this.btn.push(b); }; mk('sing', 'sing', 0.05); mk('rise', 'leap', 0);
    ctx.input.onTouch = (kind, x, y) => { if (kind === 'sing' || kind === 'rise') { const b = this.btn.find(q => q.z.id === kind)!; b.warm = 1.4; b.t = 0; this.learn(kind); this.ripple(b.x, b.y, 46); } else this.ripple(x / V.s, y / V.s, kind === 'tap' ? 34 : 24); }; addEventListener('resize', () => this.layout()); this.layout();
  }
  /** used once: its name goes, and only comes back when somebody waits for it */
  private learn(id: string) { if (this.S.known.includes(id)) return; this.S.known.push(id); if (!this.ctx.shot) saveSettings(this.S); }
  /** a small ring of light under a finger */
  ripple(x: number, y: number, r = 30) { const e = this.pool[this.pi++ % this.pool.length]; const s = r / 20; e.animate([{ transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s * 0.3})`, opacity: 0.95 }, { transform: `translate3d(${x - 20}px,${y - 20}px,0) scale(${s})`, opacity: 0 }], { duration: calm() ? 320 : 640, easing: 'cubic-bezier(.12,.7,.25,1)' }); }
  /** the plates on one arc around the lower corner, the same reach for a resting thumb; the ring lies opposite, all names clear of notch and home bar */
  layout() {
    const e = edges(), W = V.w, H = V.h, left = this.ctx.input.lefty, tall = H > W, mx = (left ? e.l : e.r) + KEY + 2, my = Math.max(e.b, 21) + 26 + KEY; const P: Record<string, [number, number]> = { rise: [mx + 61, my], sing: [mx + 1, my + 90] };
    for (const b of this.btn) { const [dx, dy] = P[b.z.id]; b.x = left ? dx : W - dx; b.y = H - dy; b.z.x = b.x * V.s; b.z.y = b.y * V.s; b.z.r = 41 * V.s; b.p.place(b.x, b.y); }
    this.ctx.input.stick.r = 50 * V.s; const R = this.r, hx = (left ? e.r : e.l) + R + (tall ? 4 : 2); this.home = { x: left ? W - hx : hx, y: H - Math.max(e.b, 21) - 31 - R }; if (!this.ctx.input.stick.on) { this.x = this.home.x; this.y = this.home.y; this.ring.place('thumb', this.x, this.y - R, R); }
  }
  /** every ring looks at the light behind it */
  light(f: (x: number, y: number, r?: number) => number) { for (const b of this.btn) b.p.light(f(b.x, b.y)); }
  /** in a new place everything shows itself for a moment */
  wake() { this.warm = Math.max(this.warm, 3); for (const b of this.btn) b.warm = Math.max(b.warm, 3); }
  /** which ring shows this, and where there is room for the words */
  seat(act: Act): Seat | null {
    const W = V.w, b = this.btn.find(q => q.act === act); if (b) return { x: b.x, y: b.y, r: KEY, side: b.x > W / 2 ? -1 : 1 };
    return act === 'move' || act === 'surge' || act === 'dive' ? { x: this.x, y: this.y, r: this.r, side: this.x < W / 2 ? 1 : -1 } : null;
  }
  /** `allowed`: the world is in the hands of the player. `still`: seconds since anything was touched */
  update(dt: number, allowed: boolean, asked: Asked, still: number) {
    const i = this.ctx.input, ring = this.ring, on = allowed && i.device === 'touch'; if (on !== this.shown) { this.shown = on; const Z = i.zones as Zone[]; Z.length = 0; if (on) { Z.push(...this.btn.map(b => b.z)); this.layout(); this.wake(); } } const again = still > 8;
    for (const b of this.btn) {
      const q = asked?.act === b.act ? asked : null; if (b.z.on) { b.warm = 1.4; b.t += dt; } else b.t = 0; b.warm -= dt;
      // held: the bead goes round and leaves gold behind. A held note sings again each time the ring closes, a held leap keeps rising
      const T = b.act === 'sing' ? 1.15 : 0.7; if (on && b.z.on && b.act === 'sing' && b.t >= T) { b.t = 0; b.run = 0; this.ctx.player.pulse(); this.ripple(b.x, b.y, 46); } b.run = b.z.on ? clamp(b.t / T) : b.run * (1 - damp(dt, 0.09)); b.hot += ((b.z.on ? 1 : 0) - b.hot) * damp(dt, b.z.on ? 0.02 : 0.12);
      const known = this.S.known.includes(b.z.id), p = b.p; p.want = on; p.al = b.z.on || q ? 1 : !known || again || b.warm > 0 ? 0.94 : 0.45; p.named = on && !q && (!known || again); p.key = b.hot.toFixed(1); p.e.classList.toggle('hot', b.z.on); p.e.style.setProperty('--p', b.run.toFixed(3));
      const m = q && !b.z.on ? play(b.act, 'touch', q.t) : null; Object.assign(p.rim, m ? { r: KEY * (1 - 0.07 * m.press), a: m.a, d: m.d, fill: q!.done ? 1 : m.fill, wave: q!.done ? 0 : m.wave, b: beadOf(KEY) + 1.2, ba: 1, lit: 0.9 } : { r: KEY * (1 - 0.06 * b.hot), a: b.run * TAU, d: 1, fill: b.run > 0.01 ? b.run : 0, wave: 0, b: beadOf(KEY) + 0.8 * b.hot, ba: b.hot, lit: 0.9 * b.hot }); p.update(dt, ring.spot, ring.aimed);
    }
    this.stick(dt, on, on && i.stick.on, asked && (asked.act === 'move' || asked.act === 'surge' || asked.act === 'dive') ? asked : null, again);
  }
  /** the ring under the thumb: this only says where it is and what the bead does, ring.ts draws it */
  private stick(dt: number, on: boolean, live: boolean, asked: Asked, again: boolean) {
    const { ring, ctx } = this, s = ctx.input.stick, R = this.r, u = ring.pull, known = this.S.known.includes('glide'), demo = on && !live && !!asked, here = ring.pose === 'thumb';
    if (live) { this.pushed += dt * smooth(0.3, 0.7, this.mag); this.warm = 1.4; if (this.pushed > 0.5) this.learn('glide'); } else this.warm -= dt;
    const to = live ? { x: s.x / V.s, y: s.y / V.s } : this.home; this.x = to.x; this.y = to.y; if (here) ring.tempo(live ? 46 : 11, live ? 46 : 11, 13); ring.place('thumb', this.x, this.y - R, R); ring.al = !on ? 0 : live || demo ? 1 : !known || again || this.warm > 0 ? 0.94 : 0.45;
    const name = on && here && ring.still && !live && !asked && (!known || again) ? 1 : 0, at = `translate3d(${this.x.toFixed(1)}px,${(this.y + R + 9).toFixed(1)}px,0) translateX(-50%)`; if (name + at !== this.tagged) { this.tagged = name + at; this.tag.style.opacity = String(name); this.tag.style.transitionDuration = name ? '' : '.1s'; this.tag.style.transform = at; }
    // where the bead wants to be: under the thumb, where the lesson takes it, or back on the edge
    let tx = 0, ty = 0, hot = 0; if (live) { tx = s.dx / V.s; ty = s.dy / V.s; hot = s.surge; } else if (demo) { const m = play(asked!.act, 'touch', asked!.t); tx = Math.sin(m.a) * R * m.d; ty = -Math.cos(m.a) * R * m.d; hot = m.hot; }
    const up = live || demo; if (up && u.off < 0.02) { this.sx.x = this.sy.x = this.sx.v = this.sy.v = 0; } u.off += ((up ? 1 : 0) - u.off) * damp(dt, up ? 0.03 : 0.11); if (!here) return;
    const dx = this.sx.step(tx, dt), dy = this.sy.step(ty, dt), l = Math.hypot(dx, dy); this.mag += (clamp(Math.hypot(tx, ty) / R) - this.mag) * damp(dt, 0.05); if (l > 5) this.ang += wrap(Math.atan2(dx, -dy) - this.ang) * damp(dt, 0.03); this.hot += (hot - this.hot) * damp(dt, 0.055); const lit = hot > 0.5; if (lit && !this.lit) { this.boom = 0; if (live) ctx.input.rumble(0.3, 0.6, 60); } this.lit = lit; this.boom = Math.min(1, this.boom + dt * 1.9); if (!calm()) this.spin += dt * 0.5 * this.hot;
    // the thumb is already down while the lesson runs: the place where it has to go glows
    Object.assign(u, { x: dx, y: dy, aim: this.ang, lit: 0.95 * smooth(0.12, 0.85, this.mag), hot: this.hot, spin: this.spin, wave: this.boom < 1 ? this.boom : 0, b: 8.4 + 1.4 * smooth(0.1, 0.6, this.mag) * (1 - this.hot), trail: demo && asked!.act !== 'move' ? 0 : undefined, call: live && asked?.act === 'surge' && this.hot < 0.5 ? (0.34 + 0.24 * Math.sin(asked.t * 5)) * (1 - 2 * this.hot) : 0 });
  }
}
