import type * as THREE from 'three';
import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { TAU, clamp, damp, lerp, smooth } from '../core/math';
import { PETAL, bead, beadOf, flame, heart, pane, petal, rim } from './halo';
import { Glide, type Spot } from './plate';
import { GOLD, INK, V, calm, el, sheet } from './dom';

/** where the instrument is: the emblem over the name of a place, the mark in the corner, under a thumb, the open menu, the menu beside one of its pages, the scale under a photo */
export type Pose = 'title' | 'rest' | 'thumb' | 'menu' | 'page' | 'photo';
/** what is engraved on the edge in photo mode */
export interface Scale { min: number; max: number; /** px for one unit */ px: number; tick: number; major: number; marks: [number, string][]; stops?: string[] }
/** a thumb on it: how far the bead has left the edge (0..1), where it is from the middle in px, the way it points, its light on the edge, how hot it burns, and what a lesson needs */
export interface Pull { off: number; x: number; y: number; aim: number; lit: number; hot: number; spin: number; wave: number; b: number; /** the edge glows where the thumb has to go */ call: number; trail?: number }
/** the radius of the mark */
export const REST = 22, STEP = TAU / 6;
const DARK = '7,4,2', FADE = 0.1, SMALL = 62, HALF = 116, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), near = (a: number, from: number) => from + wrap(a - from), back = (q: number) => 1 + 2.1 * (q - 1) ** 3 + 1.1 * (q - 1) ** 2;
const SHAPE = petal(0), AT = () => ({ x: 0, top: 0, r: 190 });
/** the flower: large in a small ring, the oculus of the open rose */
export const core = (R: number) => R * lerp(0.54, 0.165, smooth(24, 130, R));

/**
 * The one instrument, and the whole interface: a ring with an engraved edge, a bead of gold on it, a flower in its middle. It stands over the name of a place, settles
 * in the corner as the mark of the menu, comes to the thumb that glides, opens into the rose of six petals and rolls down under a photo as its scale. It is always sent
 * on from where it is; nothing is ever shown in two places. What else is needed slides out of it and back into it (plate.ts). Its bead is the player: it points to the
 * heart of this place, it is pulled, it chooses, it measures.
 */
export class Ring {
  readonly dim: HTMLElement; readonly foot: HTMLElement; pose: Pose = 'rest';
  /** centre x, top edge and radius of every pose, filled in by whoever owns it */
  readonly at: Record<Pose, { x: number; top: number; r: number }> = { title: AT(), rest: { x: 0, top: 0, r: REST }, thumb: { x: 0, top: 0, r: 50 }, menu: AT(), page: AT(), photo: { x: 0, top: 0, r: 1000 } };
  /** 0..1: how bright it is behind it */ noon = 0;
  readonly pull: Pull = { off: 0, x: 0, y: 0, aim: 0, lit: 0, hot: 0, spin: 0, wave: 0, b: 8.4, call: 0 };
  /** how much of it is to be seen under a thumb; whether the corner shows it when it is home */ al = 1; seat = false;
  private x = new Glide(0, 0.04); private top = new Glide(0, 0.04); private rr = new Glide(Math.sqrt(REST), 0.004); private dial = new Glide(0, 0.0015); private hand = new Glide(0, 0.002, 14, 0.76); private show = new Glide(0, 0.004, 22, 0.95, 0.001);
  private glow = [0, 0, 0, 0, 0, 0]; private sel = -1; private big; private small; private drawn: number[] = []; private sheet = 0; private notch = 0; private clicked = 0; private lit = 0; private slip = 0; private born = 1; private far = 0; private birth = 1; private core = 1;
  /** petals: how far the bead has dealt them (an angle), how much of them is to be seen; `wait`: they are still going out and the ring stands still */
  private dealt = -STEP; private fade = 1; private stay = 1; private due = false; private base = 0; private wait = 0; /** how much of the photo's scale is on the edge: it goes out before the ring leaves, as the petals do */ private told = 0;
  /** 0..1: a value of the open page, told by the ticks */
  gauge = 0; scale: Scale | null = null; value = 0; /** half the width of the words under the bead; numbers make room for them */ room = 0; /** numbers end this far from the bead, and stand this far below the edge */ reach = 160; deep = 29; /** photo: hands are on the picture */ quiet = false;
  constructor(parent: HTMLElement, private ctx: Ctx) { this.dim = el('div', 'dim', parent); this.foot = el('div', 'foot', parent); this.big = sheet(8, 8, 'ring', parent); this.small = sheet(2 * HALF, 2 * HALF, 'ring', parent); this.big.c.style.visibility = this.small.c.style.visibility = 'hidden'; addEventListener('resize', () => { this.small.size(2 * HALF, 2 * HALF); this.drawn.length = 0; }); }
  place(p: Pose, x: number, top: number, r: number) { const a = this.at[p]; if (a.x === x && a.top === top && a.r === r) return; Object.assign(a, { x, top, r }); if (p !== this.pose || this.wait > 0) return; const was = this.home || (p === 'title' && Math.hypot(this.x.x - x, this.top.x - top) < 5); this.aim(); if (was) for (const g of [this.x, this.top, this.rr]) g.set(g.g); }
  private aim() { const p = this.at[this.pose]; this.x.g = p.x; this.top.g = p.top; this.rr.g = Math.sqrt(p.r); this.dial.g = this.pose === 'photo' ? 1 : 0; }
  /** how briskly it goes: a thumb does not wait, a title takes its leave */
  tempo(x: number, y = x, r = x) { this.x.w = x; this.top.w = y; this.rr.w = r; }
  /** send it there from wherever it is just now */
  go(pose: Pose) {
    const was = this.pose; if (pose === was) return; this.going = null; const open = pose === 'menu' || pose === 'page', wide = was === 'menu' || was === 'page'; this.pose = pose; if (was === 'title') this.tempo(8, 6.2, 7); else this.tempo(13); this.hand.w = pose === 'title' ? 5 : 14;
    if (open) { this.stay = 1; this.wait = this.told > 0.05 ? FADE * this.told : 0; if (!wide) { if (this.fade > 0.05 && this.dealt > 0) this.due = this.dealt < TAU - 0.05; else { this.dealt = -STEP; this.fade = 1; this.due = true; } } }
    // the petals go out first; what travels afterwards is the bare ring. Its heart goes ahead: as the flower to the corner, as the shutter to the other hand
    else { this.stay = 0; this.wait = Math.max(this.dealt > 0 && this.fade > 0.05 ? FADE : 0, FADE * this.told); this.due = false; if (pose !== 'photo') this.sel = -1; if (pose === 'photo' || (pose === 'thumb' && was === 'title')) this.core = 0; }
    if (this.wait <= 0) this.aim(); this.notch = Math.round(this.hand.x / STEP);
    if (calm()) { this.wait = 0; this.told = pose === 'photo' ? 1 : 0; this.aim(); this.fade = this.stay; this.dealt = open ? TAU : -STEP; this.due = false; this.base = 0; this.hand.g = this.goal(); for (const g of [this.x, this.top, this.rr, this.dial, this.hand]) g.set(g.g); this.show.x = 0; this.core = pose === 'photo' || pose === 'thumb' ? 0 : 1; }
  }
  /** the name of a place comes up, and the ring over it: from where it is, or out of nothing when nobody saw it, and then its bead goes round once */
  title(x: number, top: number, r: number) { const unseen = this.show.x < 0.05 || this.home; this.place('title', x, top, r); this.go('title'); if (unseen) { this.wait = 0; this.aim(); for (const g of [this.x, this.top, this.rr, this.dial]) g.set(g.g); this.show.set(1); this.birth = calm() ? 1 : 0; this.core = 1; if (!calm()) this.hand.set(-TAU); } }
  /** it goes out where it is, and the next time it starts from `pose` */
  fadeTo(pose: Pose) { this.going = pose; } private going: Pose | null = null;
  private vanish(pose: Pose) { this.go(pose); this.wait = 0; this.aim(); for (const g of [this.x, this.top, this.rr, this.dial]) g.set(g.g); this.show.set(0); }
  /** where the bead wants to be: at the chosen petal, over the value of a scale, or towards the heart of this place */
  private goal() { const H = this.hand, p = this.pose; return (p === 'rest' || p === 'thumb') && this.told < 0.02 ? this.bearing() : p === 'photo' || p === 'title' || this.told > 0.02 ? near(0, H.g) : this.due ? near(-STEP, H.g) : near(Math.max(0, this.sel) * STEP, H.g); }
  /** turn the bead to a petal, on from where it is already going */
  select(i: number) { this.sel = i; if (calm()) this.hand.set((this.hand.g = this.goal())); }
  /** another engraving: the old one runs out to the side, the new one runs in */
  engrave(s: Scale, side = 0) { this.scale = s; this.slip = calm() ? 0 : side * 74; this.born = side ? 0 : 1; }
  /** it has come home: from here on the corner shows it */
  get home() { return this.pose === 'rest' && this.wait <= 0 && this.told === 0 && [this.x, this.top, this.rr, this.dial].every(g => g.still); }
  get still() { return this.pose === 'rest' ? this.home : this.pose === 'thumb' || this.pose === 'title' ? this.x.still && this.top.still : !this.due && this.wait <= 0 && this.fade === this.stay && this.told === (this.pose === 'photo' ? 1 : 0) && [this.x, this.top, this.rr, this.dial].every(g => g.still) && (this.pose === 'photo' || this.dealt >= TAU - 0.05); }
  /** where it is, and where it is going */
  get spot(): Spot { const r = this.rr.x ** 2; return { x: this.x.x, y: this.top.x + r, r }; } get aimed(): Spot { const p = this.at[this.pose]; return { x: p.x, y: p.top + p.r, r: p.r }; }
  /** the way the bead points */ get angle() { return this.hand.x; }
  /** the flower is back in the middle of the open rose */ get hearted() { return this.core > 0.5; }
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
  update(dt: number) {
    this.lit += dt; const p = this.pose, H = this.hand, wide = p === 'menu' || p === 'page'; if (this.wait > 0 && (this.wait -= dt) <= 0) this.aim(); this.fade += clamp(this.stay - this.fade, -dt / FADE, dt / FADE); if (this.fade <= 0 && !this.stay) this.dealt = -STEP; this.told = clamp(this.told + (p === 'photo' && this.dial.x > 0.55 ? dt / 0.22 : -dt / FADE)); this.birth = Math.min(1, this.birth + dt / 1.1);
    // the ring has all but arrived: the bead goes round once and the petals open behind it
    if (this.due && this.wait <= 0 && this.told < 0.02 && Math.abs(this.rr.x - this.rr.g) < 0.14 * this.rr.g && Math.hypot(this.x.x - this.x.g, this.top.x - this.top.g) < 40) { this.due = false; const m = Math.round((H.x + STEP) / TAU); this.base = TAU * (m + 1); H.g = this.base; } H.g = this.goal(); const home = this.home; if (this.going && this.show.x < 0.01) { this.vanish(this.going); return; } this.show.g = this.going ? 0 : p === 'photo' && this.quiet ? 0.16 : p === 'thumb' ? this.al : p === 'rest' && !this.seat ? 0 : 1;
    for (const g of [this.x, this.top, this.rr, this.dial, H, this.show]) g.step(dt); if (wide && !this.due) this.dealt = Math.min(TAU, Math.max(this.dealt, H.x - this.base + TAU)); for (let i = 0; i < 6; i++) this.glow[i] += ((i === this.sel ? 1 : 0) - this.glow[i]) * damp(dt, 0.05); this.slip *= 1 - damp(dt, 0.07); this.born += (1 - this.born) * damp(dt, 0.06); this.far += (this.gauge - this.far) * damp(dt, 0.09);
    const c = p === 'thumb' || p === 'photo' ? 0 : this.due ? this.core : 1; this.core += (c - this.core) * damp(dt, 0.09); const u = this.pull; if (p !== 'thumb' && u.off > 0) u.off *= 1 - damp(dt, 0.05);
    // a soft catch at every petal, and at every long tick of a scale
    const n = p === 'photo' && this.scale ? Math.round(this.value / (this.scale.tick * this.scale.major)) : Math.round(H.x / STEP); if (n !== this.notch) { this.notch = n; if (wide || p === 'photo') this.click(this.still ? 0.3 : 0.12); }
    const R = this.rr.x ** 2, want = home || this.show.x < 0.006 ? 0 : R > SMALL ? 2 : 1; if (want !== this.sheet) { this.sheet = want; this.big.c.style.visibility = want === 2 ? 'visible' : 'hidden'; this.small.c.style.visibility = want === 1 ? 'visible' : 'hidden'; this.drawn.length = 0; if (want === 2 && (this.big.w !== V.w || this.big.h !== V.h)) this.big.size(V.w, V.h); } if (!want) return;
    const x = this.x.x, y = this.top.x + R; if (want === 1) this.small.c.style.transform = `translate3d(${(x - HALF).toFixed(1)}px,${(y - HALF).toFixed(1)}px,0)`; else if (this.big.w !== V.w || this.big.h !== V.h) { this.big.size(V.w, V.h); this.drawn.length = 0; }
    const S = [want === 2 ? x : 0, want === 2 ? y : 0, this.rr.x * 8, this.dealt * 20, this.fade * 60, this.told * 60, this.dial.x * 40, H.x * 40, this.show.x * 60, this.far * 60, this.value * 60, this.slip, this.born * 40, this.room, this.birth * 40, this.core * 40, u.off * 40, u.x * u.off, u.y * u.off, u.aim * 40 * u.off, u.lit * 40, u.hot * 40, u.spin * 40, u.wave * 60, u.call * 40, this.noon * 9, ...this.glow.map(g => g * 20), this.ctx.story.awakened.size]; if (this.drawn.length === S.length && S.every((v, i) => Math.abs(v - this.drawn[i]) < 0.02)) return; this.drawn = S;
    const s = want === 2 ? this.big : this.small; s.clear(); s.g.save(); if (want === 1) s.g.translate(HALF - x, HALF - y); this.paint(s.g, want === 2 ? V.h : 1e5); s.g.restore();
  }

  // ------------------------------------------------------------------ the drawing, the same at every size
  private paint(g: CanvasRenderingContext2D, H: number) {
    const B = 1 - (1 - this.birth) ** 3, R = this.rr.x ** 2 * lerp(0.62, 1, B), cx = this.x.x, cy = this.top.x + this.rr.x ** 2, D = clamp(this.dial.x), h = this.hand.x, open = smooth(24, 130, R), U = this.pull, P = (r: number, a: number): [number, number] => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
    g.globalAlpha = clamp(this.show.x) * smooth(0, 0.35, this.birth); g.lineCap = g.lineJoin = 'round'; const stroke = (c: string, a: number, w: number) => { g.strokeStyle = `rgba(${c},${a.toFixed(3)})`; g.lineWidth = w; g.stroke(); };
    // the plate of glass: a breath of shade, so that it holds on snow and in beams
    if (R > SMALL) { g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fillStyle = `rgba(${DARK},${lerp(lerp(0.4, 0.28, open), 0.56, smooth(0.2, 1, D)).toFixed(3)})`; g.fill(); } else pane(g, cx, cy, R, lerp(0.56, 0.36, smooth(30, 50, R)) + 0.2 * this.noon);
    // petals of dark glass; the chosen one is lit from behind
    if (this.fade > 0.01 && this.dealt > -STEP + 0.01) for (let i = 0; i < 6; i++) {
      const { a, q, r } = this.leafAt(i); if (q < 0.02) continue; const by = wrap(a - h), sun = Math.exp(-(by * by) / 0.4), k = (r / 100) * back(q), c = Math.cos(a), s = Math.sin(a), L = clamp(this.glow[i]), al = this.fade * smooth(0, 0.4, q); g.beginPath(); SHAPE.forEach(([x, y], n) => { const u = cx + (x * c - y * s) * k, v = cy + (x * s + y * c) * k; if (n) g.lineTo(u, v); else g.moveTo(u, v); }); g.closePath();
      g.fillStyle = `rgba(${DARK},${(0.74 * al).toFixed(3)})`; g.fill(); if (L > 0.01) { const f = g.createRadialGradient(...P(r * 0.92, a), 0, ...P(r * 0.92, a), r * 0.74); f.addColorStop(0, `rgba(255,222,170,${(0.98 * L * al).toFixed(3)})`); f.addColorStop(0.5, `rgba(247,190,114,${(0.94 * L * al).toFixed(3)})`); f.addColorStop(1, `rgba(196,118,48,${(0.78 * L * al).toFixed(3)})`); g.fillStyle = f; g.fill(); }
      stroke(INK, lerp(0.6, 0.86, sun) * al * (1 - L), 1.5); if (L > 0.02) stroke('255,232,192', al * L, 1.6);
    }
    // in the middle the flower, a leaf for every song; a leaf is full when its song is awake
    if (this.core > 0.01) heart(g, cx, cy, core(R) * lerp(0.5, 1, this.core), { al: this.core, full: SONGS.map(s => this.ctx.story.awakened.has(s)) });
    // the edge and its engraving: finer ticks come out as it grows, the ones beside the bead catch its light. Under a thumb the bead leaves the edge
    const off = clamp(U.off), on = off < 0.5, l = Math.hypot(U.x, U.y) / Math.max(R, 1); rim(g, cx, cy, { r: R, a: on ? h : U.aim, d: l, ba: 0, lit: on ? 0.95 * (1 - 2 * off) : U.lit * (2 * off - 1), plate: 0, cut: 1 - smooth(0, 0.7, this.told), turn: -1.5 * (1 - open) - STEP * D - 1.2 * (1 - B) + U.spin, gauge: this.pose === 'page' ? this.far : -1, hot: U.hot * off, wave: U.wave, trail: U.trail === undefined || on ? undefined : U.trail }); if (U.call > 0.02) flame(g, cx, cy, R, U.aim, U.call, 1); const nib = clamp(R / 130, 0.46, 1);
    // photo: the same edge as a scale; the numbers pass under the bead
    const line = (a: number, len: number, al: number, c = INK, w = 1.1) => { if (al < 0.012) return; g.beginPath(); g.moveTo(...P(R - 4 * nib, a)); g.lineTo(...P(R - (4 + len) * nib, a)); stroke(c, al, w); };
    const d = this.scale, e = smooth(0, 1, this.told); if (d && e > 0.01) {
      const v = this.value, lim = Math.min(Math.acos(clamp((cy - H) / R, -1, 1)), Math.PI / 2), px = d.px, A = (t: number) => h + ((t - v) * px + this.slip) / R, i0 = Math.round((v - this.slip / px) / d.tick), n = Math.ceil((lim * R) / (px * d.tick)) + 1, m2 = d.major % 2 === 0 ? d.major / 2 : 0, mod = (i: number, m: number) => ((i % m) + m) % m === 0;
      for (let i = i0 - n; i <= i0 + n; i++) { const t = i * d.tick, a = A(t), o = Math.abs(a - h) / lim; if (o >= 1) continue; const long = mod(i, d.major), inside = t > d.min - 1e-6 && t < d.max + 1e-6; line(a, long ? 11 : m2 && mod(i, m2) ? 7.5 : 5, e * smooth(0, 0.2, 1 - o) * (inside ? (long ? 0.95 : 0.7) * lerp(0.4, 1, this.born) : 0.2), INK, long ? 1.6 : 1.15); }
      // a number is there or it is not: nothing half faded
      const text = (s: string, t: number) => { const a = A(t), x = Math.abs(a - h) * R, o = 0.94 * e * this.born * (this.room ? smooth(this.room + 38, this.room + 42, x) : 1) * (1 - smooth(this.reach - 1.5, this.reach + 1.5, x)); if (o < 0.012) return; g.save(); g.translate(...P(R - this.deep, a)); g.rotate(a); g.strokeStyle = `rgba(${DARK},${(o * 0.8).toFixed(3)})`; g.lineWidth = 3.4; g.strokeText(s, 0, 0); g.fillStyle = `rgba(${INK},${o.toFixed(3)})`; g.fillText(s, 0, 0); g.restore(); }; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      if (d.stops) { g.font = '700 16px "Lucy Voice",Georgia,serif'; d.stops.forEach((s, i) => text(s, i)); } else { g.font = '500 13.5px "Lucy Tools",sans-serif'; for (const [t, s] of d.marks) text(s, t); }
    }
    // the bead, and the tick it stands on
    const stand = open * (1 - e); if (stand > 0.02) { g.beginPath(); g.moveTo(...P(R - 15.5 * nib, h)); g.lineTo(...P(R, h)); stroke('0,0,0', 0.42 * stand, 5); stroke(GOLD, stand, 2.3); } const [ex, ey] = P(R, h); bead(g, lerp(ex, cx + U.x, off), lerp(ey, cy + U.y, off), lerp(beadOf(R), U.b, off), 1, U.hot * off, U.aim);
  }
}
