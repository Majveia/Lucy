import type * as THREE from 'three';
import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { TAU, clamp, damp, lerp, smooth } from '../core/math';
import { PETAL, petal } from './halo';
import { GOLD, INK, calm, edges, el, sheet } from './dom';

/** where the instrument is: the mark in the corner, the open menu, the menu beside one of its pages, the scale under a photo */
export type Pose = 'rest' | 'menu' | 'page' | 'photo';
/** what is engraved on the edge in photo mode */
export interface Scale { min: number; max: number; /** px for one unit */ px: number; tick: number; major: number; marks: [number, string][]; stops?: string[] }
export const REST = 14, STEP = TAU / 6;
const DARK = '7,4,2', LEAF = 24, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), near = (a: number, from: number) => from + wrap(a - from), back = (q: number) => 1 + 2.3 * (q - 1) ** 3 + 1.3 * (q - 1) ** 2;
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
 * The one instrument: a ring with an engraved edge and a gold hand. Small, it rests in the corner and its hand shows where the
 * heart of this place lies. Opened, the hand goes round once and deals out six petals. For a photo it rolls down until only its
 * upper edge looks over the lower edge of the picture: that is the scale. Always this ring, this stroke, these ticks, this hand;
 * whatever does not turn, point or measure is not here. It hangs from its top, like the astrolabe it is.
 */
export class Ring {
  readonly dim: HTMLElement; readonly foot: HTMLElement; readonly mark: HTMLButtonElement; pose: Pose = 'rest';
  /** centre x, top edge and radius of every pose, filled in by whoever owns it */
  readonly at: Record<Pose, { x: number; top: number; r: number }> = { rest: { x: 0, top: 0, r: REST }, menu: { x: 0, top: 0, r: 190 }, page: { x: 0, top: 0, r: 190 }, photo: { x: 0, top: 0, r: 1000 } };
  private x = new Glide(0, 0.04); private top = new Glide(0, 0.04); private rr = new Glide(Math.sqrt(REST), 0.004); private bloom = new Glide(0, 0.002); private dial = new Glide(0, 0.0015); private hand = new Glide(0, 0.002, 14, 0.74); private show = new Glide(1, 0.01, 22, 0.95, 0.001); private grow = new Glide(1, 0.004, 24, 0.6, 0.001);
  private glow = [0, 0, 0, 0, 0, 0]; private sel = -1; private big; private small; private flying = false; private drawn: number[] = []; private notch = 0; private clicked = 0; private lit = 0; private slip = 0; private born = 1; private far = 0;
  /** 0..1: a value of the open page, told by the ticks */
  gauge = 0; scale: Scale | null = null; value = 0; /** half the width of the words under the hand; numbers make room for them */ room = 0; /** numbers fade out this far from the hand */ reach = 160; /** photo: hands are on the picture */ quiet = false;
  constructor(parent: HTMLElement, private ctx: Ctx) {
    this.dim = el('div', 'dim', parent); this.foot = el('div', 'foot', parent); this.big = sheet(8, 8, 'ring', parent); this.big.c.style.visibility = 'hidden';
    const b = (this.mark = el('button', 'dot', parent)); b.type = 'button'; b.setAttribute('aria-label', 'menu'); this.small = sheet(48, 48, '', b); for (const [e, k] of [['pointerenter', 1.12], ['pointerleave', 1], ['focus', 1.12], ['blur', 1]] as const) b.addEventListener(e, () => { this.grow.g = k; });
    addEventListener('resize', () => this.layout()); this.layout();
  }
  layout() { const e = edges(), W = innerWidth; this.place('rest', W - e.r - REST, e.t + 1, REST); this.mark.style.transform = `translate3d(${W - e.r - REST - 24}px,${e.t + 1 + REST - 24}px,0)`; if (this.flying) this.big.size(W, innerHeight); this.drawn.length = 0; }
  place(p: Pose, x: number, top: number, r: number) { Object.assign(this.at[p], { x, top, r }); if (p !== this.pose) return; this.aim(); if (p === 'rest' && !this.flying) for (const g of [this.x, this.top, this.rr]) g.set(g.g); }
  private aim() { const p = this.at[this.pose]; this.x.g = p.x; this.top.g = p.top; this.rr.g = Math.sqrt(p.r); }
  /** send it there from wherever it is just now */
  go(pose: Pose) {
    const was = this.pose; if (pose === was) return; const open = pose === 'menu' || pose === 'page', H = this.hand, B = this.bloom; this.pose = pose; if (!this.flying) this.fly(true);
    if (open) { if (was === 'photo' && this.dial.x > 0.5) B.set(this.bloom.g); else if (B.x < 0.05) { H.set(-STEP); H.g = TAU; } B.g = 1; }
    else if (pose === 'rest') { if (this.dial.x > 0.5) B.set(0); else if (B.x > 0.05) { let a = H.x % TAU; if (a < 0) a += TAU; if (a < 0.4) a += TAU; const v = H.v; H.set(a); H.v = v; H.g = -STEP; } B.g = 0; this.sel = -1; }
    else H.g = near(0, H.x);
    this.dial.g = pose === 'photo' ? 1 : 0; this.aim(); this.notch = Math.round(H.x / STEP);
    if (calm()) { for (const g of [this.x, this.top, this.rr, B, this.dial, H]) g.set(g.g); this.show.x = 0; }
  }
  /** turn the hand to a petal, on from where it is already going */
  select(i: number) { this.sel = i; if (i >= 0) this.hand.g = near(i * STEP, this.hand.g); if (calm()) this.hand.set(this.hand.g); }
  /** another engraving: the old one runs out to the side, the new one runs in */
  engrave(s: Scale, side = 0) { this.scale = s; this.slip = calm() ? 0 : side * 74; this.born = side ? 0 : 1; }
  get still() { return this.pose === 'rest' ? !this.flying : [this.x, this.top, this.rr, this.bloom, this.dial].every(g => g.still); }
  /** where a petal is at this moment: its middle on the glass, its size against the open menu, and how much of its word may be read */
  petal(i: number) { const { a, q, r } = this.leafAt(i), R = this.rr.x ** 2, m = (PETAL.mid / 100) * r * back(q); return { x: this.x.x + m * Math.sin(a), y: this.top.x + R - m * Math.cos(a), s: (r / this.at.menu.r) * (0.4 + 0.6 * q), k: smooth(0.55, 1, q) * (1 - smooth(0.02, 0.22, this.dial.x)) * clamp(this.show.x) }; }
  /** a petal rides with the hand until it has reached its place */
  private leafAt(i: number) { const S = lerp(-STEP, TAU, this.bloom.x), R = this.rr.x ** 2, m = this.at.menu.r; return { a: Math.min(S, i * STEP) - STEP * this.dial.x, q: clamp((S - (i - 1) * STEP) / STEP), r: R > m ? m + (R - m) * 0.22 : R }; }
  /** where the heart of this place lies, up being straight ahead; when it is awake, the way out */
  private bearing() {
    const { ctx } = this, r = ctx.realm, p = ctx.player.pos; if (!r) return this.hand.g; let t: THREE.Vector3 | null = r.heart && r.awaken < 0.5 ? r.heart.position : null; if (!t) { let best = Infinity; for (const g of r.gates) { if ((g.open && !g.open()) || (r.id === 'deep' && ctx.story.awakened.has(g.to as any))) continue; const d = g.position.distanceToSquared(p); if (d < best) { best = d; t = g.position; } } }
    if (!t) return near(0, this.hand.g); const dx = t.x - p.x, dz = t.z - p.z, y = ctx.rig.yaw; return dx * dx + dz * dz < 9 ? this.hand.g : near(Math.atan2(dx * Math.cos(y) - dz * Math.sin(y), -dx * Math.sin(y) - dz * Math.cos(y)), this.hand.g);
  }
  private click(gain: number) { const t = this.lit; if (t - this.clicked < 0.045) return; this.clicked = t; this.ctx.input.rumble(0, 0.35, 7, true); if (gain) try { this.ctx.audio.play('ui', { gain }); } catch { /* silent */ } }
  private fly(on: boolean) { this.flying = on; if (on && this.big.w !== innerWidth || on && this.big.h !== innerHeight) this.big.size(innerWidth, innerHeight); if (on) this.show.x = this.mark.classList.contains('on') ? 0.85 : 0; this.big.c.style.visibility = on ? 'visible' : 'hidden'; this.small.c.style.visibility = on ? 'hidden' : 'visible'; this.drawn.length = 0; }
  update(dt: number) {
    this.lit += dt; const rest = this.pose === 'rest', H = this.hand; if (rest && this.bloom.x < 0.03) H.g = this.bearing(); this.show.g = this.pose === 'photo' && this.quiet ? 0.16 : rest && !this.mark.classList.contains('on') ? 0 : 1;
    for (const g of [this.x, this.top, this.rr, this.bloom, this.dial, H, this.show, this.grow]) g.step(dt); for (let i = 0; i < 6; i++) this.glow[i] += ((i === this.sel ? 1 : 0) - this.glow[i]) * damp(dt, 0.05); this.slip *= 1 - damp(dt, 0.07); this.born += (1 - this.born) * damp(dt, 0.06); this.far += (this.gauge - this.far) * damp(dt, 0.09);
    // a soft catch at every petal, and at every long tick of a scale
    const n = this.pose === 'photo' && this.scale ? Math.round(this.value / (this.scale.tick * this.scale.major)) : Math.round(H.x / STEP); if (n !== this.notch) { this.notch = n; if (!rest) this.click(this.still ? 0.3 : 0.12); }
    if (this.flying && rest && [this.x, this.top, this.rr, this.bloom, this.dial].every(g => g.still)) this.fly(false); if (!this.flying && this.show.g === 0 && this.show.x < 0.02) return;
    const S = [this.x.x, this.top.x, this.rr.x * 8, this.bloom.x * 40, this.dial.x * 40, H.x * 40, this.flying ? this.show.x * 60 : 0, this.grow.x * 60, this.far * 60, this.value * 60, this.slip, this.born * 40, this.room, ...this.glow.map(g => g * 20), this.ctx.story.awakened.size]; if (this.drawn.length === S.length && S.every((v, i) => Math.abs(v - this.drawn[i]) < 0.02)) return; this.drawn = S;
    const s = this.flying ? this.big : this.small, r = this.at.rest; s.clear(); s.g.save(); if (!this.flying) s.g.translate(24 - r.x, 24 - r.top - REST); this.paint(s.g, this.flying ? innerHeight : 1e5); s.g.restore();
  }

  // ------------------------------------------------------------------ the drawing, the same at every size
  private paint(g: CanvasRenderingContext2D, H: number) {
    const R = this.rr.x ** 2 * (this.pose === 'rest' && !this.flying ? this.grow.x : 1), cx = this.x.x, cy = this.top.x + (this.flying ? R : REST), D = clamp(this.dial.x), h = this.hand.x - 0.085 * Math.sin(6 * this.hand.x) * (1 - D) * smooth(0.2, 1, this.bloom.x), open = smooth(30, 150, R), P = (r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    g.globalAlpha = this.flying ? clamp(this.show.x) : 1; g.lineCap = g.lineJoin = 'round'; const stroke = (c: string, a: number, w: number) => { g.strokeStyle = `rgba(${c},${a.toFixed(3)})`; g.lineWidth = w; g.stroke(); };
    // the plate: a breath of shade, so that it holds on snow and in beams
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = `rgba(${DARK},${lerp(lerp(0.34, 0.24, open), 0.5, smooth(0.2, 1, D)).toFixed(3)})`; g.fill();
    // petals of glass, lit from where the hand stands
    const veil = 1 - smooth(0.45, 0.9, D); if (veil > 0.01) for (let i = 0; i < 6; i++) {
      const { a, q, r } = this.leafAt(i); if (q < 0.02) continue; const by = wrap(a - h), sun = Math.exp(-(by * by) / 0.5), k = (r / 100) * back(q), c = Math.cos(a), s = Math.sin(a), L = clamp(this.glow[i] * 0.7 + sun * 0.3), al = veil * smooth(0, 0.35, q); g.beginPath(); SHAPE.forEach(([x, y], n) => { const u = cx + (x * c - y * s) * k, v = cy + (x * s + y * c) * k; if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath();
      const [x0, y0] = P(r * 0.24, a), [x1, y1] = P(r * 0.9, a), f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, `rgba(${DARK},${(0.58 * al).toFixed(3)})`); f.addColorStop(1, `rgba(${lerp(20, 74, L).toFixed(0)},${lerp(12, 42, L).toFixed(0)},${lerp(6, 14, L).toFixed(0)},${(lerp(0.46, 0.66, L) * al).toFixed(3)})`); g.fillStyle = f; g.fill();
      if (L > 0.02) { const w = g.createRadialGradient(...P(r * 0.95, a), 0, ...P(r * 0.95, a), r * 0.62); w.addColorStop(0, `rgba(${GOLD},${(0.42 * L * al).toFixed(3)})`); w.addColorStop(1, `rgba(${GOLD},0)`); g.fillStyle = w; g.fill(); }
      stroke(INK, (0.5 + 0.3 * sun) * al * (1 - L), 1.25); if (L > 0.02) stroke(GOLD, al * L, 1.6);
    }
    // four leaves, one for every song, in the same gold line as the hand; a leaf fills when its song is awake
    const lf = R > this.at.menu.r ? 0 : lerp(0.68, 0.165, smooth(0, 0.8, clamp(this.bloom.x))); if (veil > 0.01) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2, r = lf ? R * lf : this.at.menu.r * 0.165, c = Math.cos(a) * r, s = Math.sin(a) * r; g.beginPath(); FLOWER.forEach(([x, y], n) => { const u = cx + x * c - y * s, v = cy + x * s + y * c; if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath(); if (this.ctx.story.awakened.has(SONGS[i])) { g.fillStyle = `rgba(${GOLD},${(0.9 * veil).toFixed(3)})`; g.fill(); } stroke('0,0,0', 0.3 * veil, 3.4); stroke(GOLD, veil, lerp(1.5, 1.9, open)); }
    // the edge
    const nib = clamp(R / 130, 0.46, 1); g.beginPath(); g.arc(cx, cy, R, 0, TAU); stroke('0,0,0', 0.16, 6); stroke('0,0,0', 0.24, 3.4); stroke(INK, 0.94, 1.5);
    // its engraving: finer ticks come out as it grows; the ones beside the hand catch the light
    const line = (a: number, len: number, al: number, c = INK, w = 1.1) => { if (al < 0.012) return; g.beginPath(); g.moveTo(...P(R - 4 * nib, a)); g.lineTo(...P(R - (4 + len) * nib, a)); stroke(c, al, w); };
    const plain = 1 - smooth(0.25, 0.8, D), gap = (R * TAU) / 120, turn = -2.2 * (1 - clamp(this.bloom.x)) - STEP * D; if (plain > 0.01) for (let i = 0; i < 120; i++) { const long = i % 10 === 0, half = i % 5 === 0, a = (i / 120) * TAU + turn, lod = smooth(3.4, 7.4, half ? gap * 5 : gap); if (lod < 0.01) continue; const d = wrap(a - h), sun = Math.exp(-(d * d) / 0.03), on = this.pose === 'page' && i < this.far * 120 - 0.5; line(a, long ? 11 : half ? 7.5 : 5, lod * plain * (on ? 0.95 : 0.35 + 0.6 * sun), on ? GOLD : INK, on ? 1.7 : 1.1 + 0.4 * sun); }
    // photo: the same edge as a scale. What is asked for stands under the hand, large, as text of the page
    const d = this.scale, e = smooth(0.35, 0.95, D); if (d && e > 0.01) {
      const v = this.value, lim = Math.min(Math.acos(clamp((cy - H) / R, -1, 1)), Math.PI / 2), px = d.px, A = (t: number) => h + ((t - v) * px + this.slip) / R, i0 = Math.round((v - this.slip / px) / d.tick), n = Math.ceil((lim * R) / (px * d.tick)) + 1, m2 = d.major % 2 === 0 ? d.major / 2 : 0, mod = (i: number, m: number) => ((i % m) + m) % m === 0;
      for (let i = i0 - n; i <= i0 + n; i++) { const t = i * d.tick, a = A(t), o = Math.abs(a - h) / lim; if (o >= 1) continue; const long = mod(i, d.major), inside = t > d.min - 1e-6 && t < d.max + 1e-6; line(a, long ? 11 : m2 && mod(i, m2) ? 7.5 : 5, e * smooth(0, 0.3, 1 - o) * (inside ? (long ? 0.95 : 0.6) * lerp(0.4, 1, this.born) : 0.2), INK, long ? 1.5 : 1.1); }
      const text = (s: string, t: number, al: number) => { const a = A(t), x = Math.abs(a - h) * R, o = al * e * this.born * smooth(this.room + 13, this.room + 31, x) * (1 - smooth(this.reach * 0.86, this.reach * 1.12, x)); if (o < 0.012) return; g.save(); g.translate(...P(R - 33, a)); g.rotate(a); g.strokeStyle = `rgba(${DARK},${(o * 0.7).toFixed(3)})`; g.lineWidth = 3.2; g.strokeText(s, 0, 0); g.fillStyle = `rgba(${INK},${o.toFixed(3)})`; g.fillText(s, 0, 0); g.restore(); }; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (d.stops) { g.font = 'italic 700 17px "Lucy Voice",Georgia,serif'; d.stops.forEach((s, i) => text(s, i, 0.85)); } else { g.font = '500 12.5px "Lucy Tools",sans-serif'; for (const [t, s] of d.marks) text(s, t, 0.92); }
    }
    // the hand: a nib outside the edge, a line through the ticks
    const q = (r: number, x = 0): [number, number] => [cx + r * Math.sin(h) + x * Math.cos(h), cy - r * Math.cos(h) + x * Math.sin(h)]; g.beginPath(); g.moveTo(...q(R - 15 * nib)); g.lineTo(...q(R + 3 * nib)); stroke('0,0,0', 0.4 * open, 5); stroke(GOLD, 1, lerp(1.8, 2.2, open)); g.beginPath(); g.moveTo(...q(R + 1.5 * nib)); g.lineTo(...q(R + 8.5 * nib, 4.6 * nib)); g.lineTo(...q(R + 14 * nib)); g.lineTo(...q(R + 8.5 * nib, -4.6 * nib)); g.closePath(); stroke('0,0,0', 0.34, 3); g.fillStyle = `rgb(${GOLD})`; g.fill();
  }
}
