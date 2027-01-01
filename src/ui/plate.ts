import { clamp, damp, lerp, smooth } from '../core/math';
import { V, calm, el, sheet } from './dom';
import { rim, type Rim } from './halo';

/** a damped spring solved exactly: the same curve at every frame rate, and it may be sent somewhere else at any moment */
export class Glide {
  v = 0; g: number; private s: number;
  constructor(public x: number, private eps: number, public w = 13, private z = 0.8, private soft = 0.026) { this.g = this.s = x; }
  step(dt: number) { if (dt <= 0) return; this.s += (this.g - this.s) * damp(dt, this.soft * Math.min(1, 13 / this.w)); const { w, z, v } = this, d = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt), y = this.x - this.s; this.x = this.s + e * (y * c + ((v + z * w * y) / d) * s); this.v = e * (v * c - ((z * w * v + w * w * y) / d) * s); if (this.still) { this.x = this.s = this.g; this.v = 0; } }
  set(x: number) { this.x = this.g = this.s = x; this.v = 0; }
  get still() { return Math.abs(this.x - this.g) < this.eps && Math.abs(this.v) < this.eps * 8; }
}
/** a ring on the glass: its middle and its radius */
export interface Spot { x: number; y: number; r: number }
/** what stands in the middle of a dial */
export type Glyph = (g: CanvasRenderingContext2D, x: number, y: number) => void;

/**
 * A plate of the astrolabe: a small ring with the same edge, the same engraving, the same bead. Closed, all plates lie inside the one ring (ring.ts). When hands
 * need them they slide out of it, from wherever it is at that moment, and when they are done they go back into it. None of them ever simply appears.
 */
export class Plate {
  readonly e: HTMLElement; /** out of the ring, or inside it */ want = false; /** its name is to be read */ named = false; /** how clearly it is to be seen: the ring itself, the sign in it stays a little clearer. `faint`: both together */ al = 1; faint = 1; /** moments it waits before it follows the ring */ delay = 0; /** it is a part that was to be seen before: it comes out as it is, neither small nor faint */ whole = false;
  /** what its ring shows; `key` is anything the glyph depends on */ readonly rim: Partial<Rim> = {}; key = ''; /** 0 inside .. 1 in its place */ readonly k = new Glide(0, 0.002, 11, 0.84, 0.01);
  private px = new Glide(0, 0.05, 11, 0.86, 0.01); private py = new Glide(0, 0.05, 9, 0.9, 0.01); private s; private x = 0; private y = 0; private o = 1; private f = 0; private hot = 0; private over = false; private wait = 0; private was = ''; private css = ''; private lit = false; private shown = false; private read = false;
  /** 0..1: it lies before something bright and needs darker glass */ private noon = 0;
  light(d: number) { d = Math.round(d * 8) / 8; if (d === this.noon) return; this.noon = d; this.e.style.setProperty('--d', String(d)); }
  constructor(parent: Element, cls: string, private glyph: Glyph, readonly r: number, words: string[] = [], button = true) {
    const e = (this.e = el(button ? 'button' : 'div', 'plate ' + cls, parent)), w = 2 * Math.ceil(r * 1.44 + 11), d = Math.max(52, 2 * r + 12); if (button) (e as HTMLButtonElement).type = 'button'; Object.assign(e.style, { width: d + 'px', height: d + 'px', margin: `${-d / 2}px 0 0 ${-d / 2}px` }); this.s = sheet(w, w, '', e); this.s.c.style.left = this.s.c.style.top = (d - w) / 2 + 'px';
    for (const t of words) { const n = el('span', `tag soft is-${t}`, e, t); n.style.top = d / 2 + r + 9 + 'px'; }
    addEventListener('resize', () => { this.s.size(w, w); this.was = ''; });
    if (button) for (const [k, v] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]] as const) e.addEventListener(k, v && k === 'pointerenter' ? ev => { this.over = (ev as PointerEvent).pointerType === 'mouse'; } : () => { this.over = v; });
  }
  place(x: number, y: number) { const moved = Math.hypot(x - this.x, y - this.y) > 0.5; this.x = x; this.y = y; if (this.want && moved && this.k.still && this.k.x > 0.99) { this.px.set(x); this.py.set(y); } }
  /** it is there without a way: the ring has just arrived and becomes this plate */
  settle() { this.want = true; this.k.set(1); this.px.set(this.x); this.py.set(this.y); this.f = this.faint; this.o = this.al; this.wait = 0; this.lit = true; }
  get spot(): Spot { return { x: this.px.x, y: this.py.x, r: this.r * lerp(0.45, 1, clamp(this.k.x)) }; }
  get out() { return this.k.x; }
  redraw() { this.was = ''; }
  /** `ring`: where the ring is now; `goal`: where it is going */
  update(dt: number, ring: Spot, goal: Spot = ring) {
    const { k, px, py } = this, still = calm(); if (this.want !== this.lit) { this.lit = this.want; if (this.want) { this.wait = still ? 0 : this.delay; if (k.x < 0.02) { px.set(still ? this.x : ring.x); py.set(still ? this.y : ring.y); } } k.w = this.want ? 11 : 17; px.w = this.want ? 11 : 13; py.w = this.want ? 9 : 12; }
    if (this.wait > 0) { this.wait -= dt; if (k.x < 0.02) { px.set(ring.x); py.set(ring.y); } } const go = this.want && this.wait <= 0; k.g = go ? 1 : 0; k.step(dt); if (!still) { px.g = go ? this.x : goal.x; py.g = go ? this.y : goal.y; px.step(dt); py.step(dt); }
    const on = k.x > 0.01 || go; if (on !== this.shown) { this.shown = on; this.e.classList.toggle('on', on); } if (!on) { this.f = this.whole ? this.faint : 0; this.o = this.al; return; }
    this.o += (this.al - this.o) * damp(dt, this.al > this.o ? 0.07 : 0.3); if (Math.abs(this.al - this.o) < 0.004) this.o = this.al; this.f += (this.faint - this.f) * damp(dt, 0.07); const press = this.e.matches('.press,:active') ? 1 : 0; this.hot += ((this.over || press ? 1 : 0) - this.hot) * damp(dt, 0.07); const s = (this.whole ? 1 : lerp(0.45, 1, k.x)) * (1 - 0.07 * press), o = clamp(this.f * (this.whole ? 1 : smooth(0.04, 0.42, k.x)));
    const css = `translate3d(${px.x.toFixed(1)}px,${py.x.toFixed(1)}px,0) scale(${s.toFixed(3)})|${o.toFixed(2)}`; if (css !== this.css) { this.css = css; const [t, a] = css.split('|'); this.e.style.transform = t; this.e.style.opacity = a; }
    const read = this.named && k.x > 0.9; if (read !== this.read) { this.read = read; this.e.classList.toggle('named', read); }
    const q: Rim = { r: this.r, ba: 0, lit: 0, plate: 0.46 + 0.24 * this.noon, ...this.rim }; q.al = (q.al ?? 1) * this.o; if (!q.fill && this.hot > 0.02) { q.fill = this.hot; q.from = 0; } const key = [q.r, q.a, q.d, q.ba, q.lit, q.fill, q.wave, q.hot, q.b, q.al].map(v => (v ?? 0).toFixed(2)).join() + this.key + V.s + this.noon; if (key === this.was) return; this.was = key; this.s.clear(); const c = this.s.w / 2; rim(this.s.g, c, c, q); this.s.g.globalAlpha = 0.45 + 0.55 * this.o; this.glyph(this.s.g, c, c); this.s.g.globalAlpha = 1;
  }
}
