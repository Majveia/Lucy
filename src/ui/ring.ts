import type * as THREE from 'three';
import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { TAU, clamp, damp, lerp, smooth } from '../core/math';
import { PETAL, bead, beadOf, cut, edge, petal } from './halo';
import { GOLD, INK, calm, edges, el, sheet } from './dom';

/** where the instrument is: the mark in the corner, the open menu, the menu beside one of its pages, the scale under a photo */
export type Pose = 'rest' | 'menu' | 'page' | 'photo';
/** what is engraved on the edge in photo mode */
export interface Scale { min: number; max: number; /** px for one unit */ px: number; tick: number; major: number; marks: [number, string][]; stops?: string[] }
/** the mark: its radius, and how far its middle is from both edges of the picture (16 px of air) */
export const REST = 20, CORNER = 36, STEP = TAU / 6;
const DARK = '7,4,2', LEAF = 24, FADE = 0.1, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), near = (a: number, from: number) => from + wrap(a - from), back = (q: number) => 1 + 2.1 * (q - 1) ** 3 + 1.1 * (q - 1) ** 2;
const SHAPE = petal(0), FLOWER = Array.from({ length: LEAF + 1 }, (_, i) => { const t = (i / LEAF - 0.5) * (Math.PI / 2), r = Math.cos(2 * t); return [r * Math.sin(t), -r * Math.cos(t)] as [number, number]; });

/** a damped spring solved exactly: the same curve at every frame rate, and it may be sent somewhere else at any moment */
class Glide {
  v = 0; g: number; private s: number;
  constructor(public x: number, private eps: number, private w = 13, private z = 0.8, private soft = 0.026) { this.g = this.s = x; }
  step(dt: number) { if (dt <= 0) return; this.s += (this.g - this.s) * damp(dt, this.soft); const { w, z, v } = this, d = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), y = this.x - this.s; this.x = this.s + e * (y * c + ((v + z * w * y) / d) * s); this.v = e * (v * c - ((z * w * v + w * w * y) / d) * s); if (this.still) { this.x = this.s = this.g; this.v = 0; } }
  set(x: number) { this.x = this.g = this.s = x; this.v = 0; }
  get still() { return Math.abs(this.x - this.g) < this.eps && Math.abs(this.v) < this.eps * 8; }
}

/**
 * The one instrument: a ring with an engraved edge and a bead of gold on it. Small and closed it is the menu's mark, and its bead
 * shows where the heart of this place lies. Opened, it comes to the middle, and once it is there the bead goes round and deals out
 * six petals. For a photo the petals go out first, and then only the ring travels: it grows and sinks until its upper edge looks
 * over the lower edge of the picture, as the scale. Always this ring, these ticks, this bead (halo.ts).
 */
export class Ring {
  readonly dim: HTMLElement; readonly foot: HTMLElement; readonly mark: HTMLButtonElement; pose: Pose = 'rest';
  /** centre x, top edge and radius of every pose, filled in by whoever owns it */
  readonly at: Record<Pose, { x: number; top: number; r: number }> = { rest: { x: 0, top: 0, r: REST }, menu: { x: 0, top: 0, r: 190 }, page: { x: 0, top: 0, r: 190 }, photo: { x: 0, top: 0, r: 1000 } };
  private x = new Glide(0, 0.04); private top = new Glide(0, 0.04); private rr = new Glide(Math.sqrt(REST), 0.004); private dial = new Glide(0, 0.0015); private hand = new Glide(0, 0.002, 14, 0.76); private show = new Glide(1, 0.01, 22, 0.95, 0.001); private grow = new Glide(1, 0.004, 24, 0.6, 0.001);
  private glow = [0, 0, 0, 0, 0, 0]; private sel = -1; private big; private small; private flying = false; private drawn: number[] = []; private notch = 0; private clicked = 0; private lit = 0; private slip = 0; private born = 1; private far = 0;
  /** petals: how far the bead has dealt them (an angle), how much of them is to be seen; `wait`: they are still going out and the ring stands still */
  private dealt = -STEP; private fade = 1; private stay = 1; private due = false; private base = 0; private wait = 0; /** how much of the photo's scale is on the edge: it goes out before the ring leaves, as the petals do */ private told = 0;
  /** 0..1: a value of the open page, told by the ticks */
  gauge = 0; scale: Scale | null = null; value = 0; /** half the width of the words under the bead; numbers make room for them */ room = 0; /** numbers end this far from the bead, and stand this far below the edge */ reach = 160; deep = 31; /** photo: hands are on the picture */ quiet = false; /** seconds the mark still says its name */ call = 8;
  constructor(parent: HTMLElement, private ctx: Ctx) {
    this.dim = el('div', 'dim', parent); this.foot = el('div', 'foot', parent); this.big = sheet(8, 8, 'ring', parent); this.big.c.style.visibility = 'hidden';
    const b = (this.mark = el('button', 'dot', parent)); b.type = 'button'; b.setAttribute('aria-label', 'menu'); this.small = sheet(88, 88, '', b); el('span', 'tag soft', b, 'menu'); for (const [e, k] of [['pointerenter', 1.09], ['pointerleave', 1], ['focus', 1.09], ['blur', 1]] as const) b.addEventListener(e, () => { this.grow.g = k; });
    addEventListener('resize', () => this.layout()); this.layout();
  }
  layout() { const e = edges(), W = innerWidth, x = W - e.sr - CORNER, y = e.st + CORNER; this.place('rest', x, y - REST, REST); this.mark.style.transform = `translate3d(${x - 24}px,${y - 24}px,0)`; if (this.flying) this.big.size(W, innerHeight); this.drawn.length = 0; }
  place(p: Pose, x: number, top: number, r: number) { Object.assign(this.at[p], { x, top, r }); if (p !== this.pose || this.wait > 0) return; this.aim(); if (p === 'rest' && !this.flying) for (const g of [this.x, this.top, this.rr]) g.set(g.g); }
  private aim() { const p = this.at[this.pose]; this.x.g = p.x; this.top.g = p.top; this.rr.g = Math.sqrt(p.r); this.dial.g = this.pose === 'photo' ? 1 : 0; }
  /** send it there from wherever it is just now */
  go(pose: Pose) {
    const was = this.pose; if (pose === was) return; const open = pose === 'menu' || pose === 'page'; this.pose = pose; if (!this.flying) this.fly(true);
    if (open) { this.stay = 1; this.wait = this.told > 0.05 ? FADE * this.told : 0; if (was === 'rest' || was === 'photo') { if (this.fade > 0.05 && this.dealt > 0) this.due = this.dealt < TAU - 0.05; else { this.dealt = -STEP; this.fade = 1; this.due = true; } } }
    // the petals go out first; what travels afterwards is the bare ring
    else { this.stay = 0; this.wait = Math.max(this.dealt > 0 && this.fade > 0.05 ? FADE : 0, FADE * this.told); this.due = false; if (pose === 'rest') this.sel = -1; }
    if (this.wait <= 0) this.aim(); this.notch = Math.round(this.hand.x / STEP);
    if (calm()) { this.wait = 0; this.told = pose === 'photo' ? 1 : 0; this.aim(); this.fade = this.stay; this.dealt = open ? TAU : -STEP; this.due = false; this.base = 0; this.hand.g = this.goal(); for (const g of [this.x, this.top, this.rr, this.dial, this.hand]) g.set(g.g); this.show.x = 0; }
  }
  /** where the bead wants to be: at the chosen petal, over the value of a scale, or towards the heart of this place */
  private goal() { const H = this.hand; return this.pose === 'rest' && this.told < 0.02 ? this.bearing() : this.pose === 'photo' || this.told > 0.02 ? near(0, H.g) : this.due ? near(-STEP, H.g) : near(Math.max(0, this.sel) * STEP, H.g); }
  /** turn the bead to a petal, on from where it is already going */
  select(i: number) { this.sel = i; if (calm()) this.hand.set((this.hand.g = this.goal())); }
  /** another engraving: the old one runs out to the side, the new one runs in */
  engrave(s: Scale, side = 0) { this.scale = s; this.slip = calm() ? 0 : side * 74; this.born = side ? 0 : 1; }
  get still() { return this.pose === 'rest' ? !this.flying : !this.due && this.wait <= 0 && this.fade === this.stay && this.told === (this.pose === 'photo' ? 1 : 0) && [this.x, this.top, this.rr, this.dial].every(g => g.still) && (this.pose === 'photo' || this.dealt >= TAU - 0.05); }
  /** where a petal is at this moment: its middle on the glass, its size against the open menu, and how much of its word may be read */
  petal(i: number) { const { a, q, r } = this.leafAt(i), R = this.rr.x ** 2, m = (PETAL.mid / 100) * r * back(q); return { x: this.x.x + m * Math.sin(a), y: this.top.x + R - m * Math.cos(a), s: (r / this.at.menu.r) * (0.7 + 0.3 * q), k: smooth(0.45, 1, q) * this.fade ** 1.5 * clamp(this.show.x) }; }
  /** a petal opens in its own place as the bead goes by */
  private leafAt(i: number) { return { a: i * STEP, q: clamp((this.dealt - (i - 1) * STEP) / STEP), r: this.rr.x ** 2 }; }
  /** where the heart of this place lies, up being straight ahead; when it is awake, the way out */
  private bearing() {
    const { ctx } = this, r = ctx.realm, p = ctx.player.pos; if (!r) return this.hand.g; let t: THREE.Vector3 | null = r.heart && r.awaken < 0.5 ? r.heart.position : null; if (!t) { let best = Infinity; for (const g of r.gates) { if ((g.open && !g.open()) || (r.id === 'deep' && ctx.story.awakened.has(g.to as any))) continue; const d = g.position.distanceToSquared(p); if (d < best) { best = d; t = g.position; } } }
    if (!t) return near(0, this.hand.g); const dx = t.x - p.x, dz = t.z - p.z, y = ctx.rig.yaw; return dx * dx + dz * dz < 9 ? this.hand.g : near(Math.atan2(dx * Math.cos(y) - dz * Math.sin(y), -dx * Math.sin(y) - dz * Math.cos(y)), this.hand.g);
  }
  private click(gain: number) { const t = this.lit; if (t - this.clicked < 0.045) return; this.clicked = t; this.ctx.input.rumble(0, 0.35, 7, true); if (gain) try { this.ctx.audio.play('ui', { gain }); } catch { /* silent */ } }
  private fly(on: boolean) { this.flying = on; if (on && this.big.w !== innerWidth || on && this.big.h !== innerHeight) this.big.size(innerWidth, innerHeight); if (on) this.show.x = this.mark.classList.contains('on') ? 1 : 0; this.big.c.style.visibility = on ? 'visible' : 'hidden'; this.small.c.style.visibility = on ? 'hidden' : 'visible'; this.drawn.length = 0; }
  update(dt: number) {
    this.lit += dt; const rest = this.pose === 'rest', H = this.hand, on = this.mark.classList.contains('on'); if (this.wait > 0 && (this.wait -= dt) <= 0) this.aim(); this.fade += clamp(this.stay - this.fade, -dt / FADE, dt / FADE); if (this.fade <= 0 && !this.stay) this.dealt = -STEP; this.told = clamp(this.told + (this.pose === 'photo' && this.dial.x > 0.55 ? dt / 0.22 : -dt / FADE));
    // the ring has all but arrived: the bead goes round once and the petals open behind it
    if (this.due && this.wait <= 0 && this.told < 0.02 && Math.abs(this.rr.x - this.rr.g) < 0.14 * this.rr.g && Math.hypot(this.x.x - this.x.g, this.top.x - this.top.g) < 40) { this.due = false; const m = Math.round((H.x + STEP) / TAU); this.base = TAU * (m + 1); H.g = this.base; } H.g = this.goal(); this.show.g = this.pose === 'photo' && this.quiet ? 0.16 : rest && !on ? 0 : 1;
    for (const g of [this.x, this.top, this.rr, this.dial, H, this.show, this.grow]) g.step(dt); if (!rest && this.pose !== 'photo' && !this.due) this.dealt = Math.min(TAU, Math.max(this.dealt, H.x - this.base + TAU)); for (let i = 0; i < 6; i++) this.glow[i] += ((i === this.sel ? 1 : 0) - this.glow[i]) * damp(dt, 0.05); this.slip *= 1 - damp(dt, 0.07); this.born += (1 - this.born) * damp(dt, 0.06); this.far += (this.gauge - this.far) * damp(dt, 0.09);
    if (on && this.call > 0) this.call -= dt; this.mark.classList.toggle('named', this.call > 0);
    // a soft catch at every petal, and at every long tick of a scale
    const n = this.pose === 'photo' && this.scale ? Math.round(this.value / (this.scale.tick * this.scale.major)) : Math.round(H.x / STEP); if (n !== this.notch) { this.notch = n; if (!rest) this.click(this.still ? 0.3 : 0.12); }
    if (this.flying && rest && this.wait <= 0 && [this.x, this.top, this.rr, this.dial].every(g => g.still)) this.fly(false); if (!this.flying && this.show.g === 0 && this.show.x < 0.02) return;
    const S = [this.x.x, this.top.x, this.rr.x * 8, this.dealt * 20, this.fade * 60, this.told * 60, this.dial.x * 40, H.x * 40, this.flying ? this.show.x * 60 : 0, this.grow.x * 60, this.far * 60, this.value * 60, this.slip, this.born * 40, this.room, ...this.glow.map(g => g * 20), this.ctx.story.awakened.size]; if (this.drawn.length === S.length && S.every((v, i) => Math.abs(v - this.drawn[i]) < 0.02)) return; this.drawn = S;
    const s = this.flying ? this.big : this.small, r = this.at.rest; s.clear(); s.g.save(); if (!this.flying) s.g.translate(44 - r.x, 44 - r.top - REST); this.paint(s.g, this.flying ? innerHeight : 1e5); s.g.restore();
  }

  // ------------------------------------------------------------------ the drawing, the same at every size
  private paint(g: CanvasRenderingContext2D, H: number) {
    const R = this.rr.x ** 2 * (this.pose === 'rest' && !this.flying ? this.grow.x : 1), cx = this.x.x, cy = this.top.x + (this.flying ? R : REST), D = clamp(this.dial.x), h = this.hand.x, open = smooth(24, 130, R), P = (r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    g.globalAlpha = this.flying ? clamp(this.show.x) : 1; g.lineCap = g.lineJoin = 'round'; const stroke = (c: string, a: number, w: number) => { g.strokeStyle = `rgba(${c},${a.toFixed(3)})`; g.lineWidth = w; g.stroke(); };
    // the plate: a breath of shade, so that it holds on snow and in beams
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = `rgba(${DARK},${lerp(lerp(0.46, 0.26, open), 0.56, smooth(0.2, 1, D)).toFixed(3)})`; g.fill();
    // closed: three engraved lines say what it is
    const shut = 1 - smooth(REST + 1.5, REST * 1.9, R); if (shut > 0.01) { const k = R / REST; for (const [y, w] of [[-5.6, 6], [0, 8.6], [5.6, 6]]) { g.beginPath(); g.moveTo(cx - w * k, cy + y * k); g.lineTo(cx + w * k, cy + y * k); stroke('0,0,0', 0.4 * shut, 4); stroke(INK, shut, 2); } }
    // petals of dark glass; the chosen one is lit from behind
    if (this.fade > 0.01 && this.dealt > -STEP + 0.01) for (let i = 0; i < 6; i++) {
      const { a, q, r } = this.leafAt(i); if (q < 0.02) continue; const by = wrap(a - h), sun = Math.exp(-(by * by) / 0.4), k = (r / 100) * back(q), c = Math.cos(a), s = Math.sin(a), L = clamp(this.glow[i]), al = this.fade * smooth(0, 0.4, q); g.beginPath(); SHAPE.forEach(([x, y], n) => { const u = cx + (x * c - y * s) * k, v = cy + (x * s + y * c) * k; if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath();
      g.fillStyle = `rgba(${DARK},${(0.7 * al).toFixed(3)})`; g.fill(); if (L > 0.01) { const f = g.createRadialGradient(...P(r * 0.92, a), 0, ...P(r * 0.92, a), r * 0.74); f.addColorStop(0, `rgba(255,222,170,${(0.98 * L * al).toFixed(3)})`); f.addColorStop(0.5, `rgba(247,190,114,${(0.94 * L * al).toFixed(3)})`); f.addColorStop(1, `rgba(196,118,48,${(0.78 * L * al).toFixed(3)})`); g.fillStyle = f; g.fill(); }
      stroke(INK, lerp(0.6, 0.86, sun) * al * (1 - L), 1.5); if (L > 0.02) stroke('255,232,192', al * L, 1.6);
    }
    // in the middle four leaves, one for every song; a leaf fills when its song is awake
    const fl = this.fade * smooth(-STEP * 0.6, STEP, this.dealt); if (fl > 0.01) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, r = R * 0.165 * lerp(0.5, 1, fl), c = Math.cos(a) * r, s = Math.sin(a) * r; g.beginPath(); FLOWER.forEach(([x, y], n) => { const u = cx + x * c - y * s, v = cy + x * s + y * c; if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath(); if (this.ctx.story.awakened.has(SONGS[i])) { g.fillStyle = `rgba(${GOLD},${(0.92 * fl).toFixed(3)})`; g.fill(); } stroke('0,0,0', 0.34 * fl, 3.6); stroke(GOLD, fl, 1.9); }
    // the edge and its engraving: finer ticks come out as it grows, the ones beside the bead catch its light
    edge(g, cx, cy, R, 1, h, 0.95); const nib = clamp(R / 130, 0.46, 1); cut(g, cx, cy, R, 1 - smooth(0, 0.7, this.told), h, 0.95, -1.5 * (1 - open) - STEP * D, this.pose === 'page' ? this.far : -1);
    // photo: the same edge as a scale; the numbers pass under the bead
    const line = (a: number, len: number, al: number, c = INK, w = 1.1) => { if (al < 0.012) return; g.beginPath(); g.moveTo(...P(R - 4 * nib, a)); g.lineTo(...P(R - (4 + len) * nib, a)); stroke(c, al, w); };
    const d = this.scale, e = smooth(0, 1, this.told); if (d && e > 0.01) {
      const v = this.value, lim = Math.min(Math.acos(clamp((cy - H) / R, -1, 1)), Math.PI / 2), px = d.px, A = (t: number) => h + ((t - v) * px + this.slip) / R, i0 = Math.round((v - this.slip / px) / d.tick), n = Math.ceil((lim * R) / (px * d.tick)) + 1, m2 = d.major % 2 === 0 ? d.major / 2 : 0, mod = (i: number, m: number) => ((i % m) + m) % m === 0;
      for (let i = i0 - n; i <= i0 + n; i++) { const t = i * d.tick, a = A(t), o = Math.abs(a - h) / lim; if (o >= 1) continue; const long = mod(i, d.major), inside = t > d.min - 1e-6 && t < d.max + 1e-6; line(a, long ? 11 : m2 && mod(i, m2) ? 7.5 : 5, e * smooth(0, 0.2, 1 - o) * (inside ? (long ? 0.95 : 0.7) * lerp(0.4, 1, this.born) : 0.2), INK, long ? 1.6 : 1.15); }
      // a number is there or it is not: nothing half faded
      const text = (s: string, t: number) => { const a = A(t), x = Math.abs(a - h) * R, o = 0.94 * e * this.born * (this.room ? smooth(this.room + 10, this.room + 18, x) : 1) * (1 - smooth(this.reach - 5, this.reach + 5, x)); if (o < 0.012) return; g.save(); g.translate(...P(R - this.deep, a)); g.rotate(a); g.strokeStyle = `rgba(${DARK},${(o * 0.8).toFixed(3)})`; g.lineWidth = 3.4; g.strokeText(s, 0, 0); g.fillStyle = `rgba(${INK},${o.toFixed(3)})`; g.fillText(s, 0, 0); g.restore(); }; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (d.stops) { g.font = '700 16px "Lucy Voice",Georgia,serif'; d.stops.forEach((s, i) => text(s, i)); } else { g.font = '500 13.5px "Lucy Tools",sans-serif'; for (const [t, s] of d.marks) text(s, t); }
    }
    // the bead, and the tick it stands on
    if (open > 0.02) { g.beginPath(); g.moveTo(...P(R - 15.5 * nib, h)); g.lineTo(...P(R, h)); stroke('0,0,0', 0.42 * open, 5); stroke(GOLD, open, 2.3); } bead(g, ...P(R, h), beadOf(R));
  }
}
