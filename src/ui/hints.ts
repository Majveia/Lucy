import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { clamp, damp, lerp, smooth, smoother } from '../core/math';
import { haloOnGlass } from './flow';
import { ACT, TEACH, play, sign, type Act, type Lesson } from './glyphs';
import { circle, leaf, rim, ticks } from './halo';
import type { Spot } from './plate';
import { GOLD, V, calm, el, sheet, svg } from './dom';

/** four leaves inside the ring. `full`: songs awake, `part` 0..1: how much of a world has been gathered */
export const songs = (full: boolean[], part: number[], fresh = -1) => `<path d="${circle(100)}" class="thin"/><path d="${ticks(60, 0, 59, 10, 5)}" class="thin"/>${[0, 1, 2, 3].map(i => { const d = leaf(88, (i * Math.PI) / 2); return `<path d="${d}" class="thin"/>${full[i] ? `<path d="${d}" class="gild${i === fresh ? ' fresh' : ''}"/>` : part[i] > 0.01 ? `<path d="${d}" pathLength="1" class="gold" stroke-dasharray="${Math.min(1, part[i]).toFixed(3)} 1"/>` : ''}`; }).join('')}`;
/** a control that can show a lesson itself: its middle, its radius, the side where there is room for the words */
export interface Seat { x: number; y: number; r: number; side: 1 | -1 }
interface Cur { e: HTMLElement; say: HTMLElement | null; act: Act | null; left: number; done: number; text: string; t: number; /** its own plate: it comes out of the one ring and goes back there */ s: ReturnType<typeof sheet> | null; L: Lesson | null; seat: boolean; foot: boolean; k: number; away: number; x: number; y: number; side: 1 | -1; w: number }

/**
 * One lesson at a time, drawn on the thing itself. Under a thumb the ring there shows it; for keys and pads a plate slides out of the one ring, comes to his side with
 * the key inside and goes back when the thing has been done. Lines without an act stand quietly at the foot of the picture.
 */
export class Hints {
  private box: HTMLElement; private cur: Cur | null = null; private old: Cur[] = []; private next: { text: string; s: number; t: number } | null = null; private ask: HTMLElement | null = null; private gone = 0; private moved = 0; private seen = 0;
  /** unique sparks gathered per realm */
  private got = new Map<string, Set<number>>(); quiet = false;
  constructor(private parent: HTMLElement, private ctx: Ctx, private busy: () => boolean, private seat: (a: Act) => Seat | null, private source: () => Spot) {
    this.box = el('div', 'hints', parent); this.box.setAttribute('role', 'status'); const E = ctx.events; const did = (a: Act) => { if (this.cur?.act === a && this.cur.done < 0) this.cur.done = 0.5; if (this.next && this.kind(this.next.text) === a) this.next = null; };
    E.on('surge', e => { if (e.on) did('surge'); }); E.on('pulse', () => did('sing')); E.on('jump', () => did('leap')); E.on('trick', () => did('roll')); E.on('photo', () => did('photo')); this.did = did;
    E.on('spark', e => { const id = ctx.realm?.id ?? ''; let s = this.got.get(id); if (!s) this.got.set(id, (s = new Set())); s.add(e.index); }); E.on('sparkPathDone', () => this.rose(3.4)); E.on('awakenDone', e => this.rose(4.2, SONGS.indexOf(e.id as any)));
  }
  private did: (a: Act) => void; private kind(t: string): Act | null { return ACT.find(([r]) => r.test(t))?.[1] ?? null; }
  /** what is being asked for right now, for how long already, and whether it has just been done: the control shows it */
  get asked(): { act: Act; t: number; done: boolean } | null { const c = this.cur; return c?.act && c.seat ? { act: c.act, t: c.t, done: c.done >= 0 } : null; }
  /** '' clears; a hint that lasts for hours is an invitation and gets the middle of the stage */
  show(text: string, seconds = 6) {
    const t = (text ?? '').trim(); if (!t) { this.next = null; this.fade(); this.prompt(''); return; } if (seconds > 600) { this.prompt(t); return; } if (this.cur?.text === t) { this.cur.left = seconds; return; }
    if (/\bskip\b/i.test(t)) { this.put(t, seconds); return; } this.next = { text: t, s: seconds, t: 0 };
  }
  private put(text: string, seconds: number) {
    this.fade(); const e = el('div', 'hint', this.box), dev = this.ctx.input.device, act = this.kind(text), L = act ? TEACH[act][dev] : null, seat = !!act && dev === 'touch' && !!this.seat(act); let say: HTMLElement | null = null, s: Cur['s'] = null;
    if (L) { if (!seat) s = sheet(232, 232, 'lesson', e); say = el('div', 'tell pool', e); el('b', '', say, L.name); /* upright the words stand in two short lines */ if (L.how) { const h = L.how, m = h.length >> 1, cut = V.h > V.w && h.length > 9 ? [...h].map((c, i) => (c === ' ' ? i : -99)).reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), -99) : -99; for (const t of cut > 0 ? [h.slice(0, cut), h.slice(cut + 1)] : [h]) el('em', '', say, t); } e.setAttribute('aria-label', L.how ? `${L.name}: ${L.how}` : text); }
    else { e.classList.add('line'); if (/\bawake$/i.test(text)) svg('-112 -112 224 224', this.petals(-1), 'mark', e); el('span', 'soft', e, text); }
    void e.offsetWidth; e.classList.add('on'); this.cur = { e, say, act, left: seconds, done: -1, text, t: 0, s, L, seat, foot: act === 'skip', k: 0, away: 0, x: -1, y: 0, side: 1, w: say?.offsetWidth ?? 0 }; this.moved = this.seen = 0;
  }
  private petals(fresh: number) { const { ctx } = this; const full = SONGS.map((s, i) => ctx.story.awakened.has(s) || i === fresh); const part = SONGS.map(s => { const r = ctx.realm; if (r?.id !== s) return this.got.get(s)?.size ? 0.5 : 0; const n = r.paths.reduce((a, p) => a + p.count, 0); return n ? (this.got.get(s)?.size ?? 0) / n : 0; }); return songs(full, part, fresh); }
  /** four leaves, for a moment */
  rose(seconds: number, fresh = -1) { if (this.cur || this.quiet) return; const e = el('div', 'hint line', this.box); svg('-112 -112 224 224', this.petals(fresh), 'mark', e); void e.offsetWidth; e.classList.add('on'); this.cur = { e, say: null, act: null, left: seconds, done: -1, text: '\u0000rose', t: 0, s: null, L: null, seat: false, foot: false, k: 0, away: 0, x: 0, y: 0, side: 1, w: 0 }; }
  private fade() { const c = this.cur; if (!c) return; this.cur = null; this.gone = 0.45; /* a ring of its own flies home; everything else simply goes out */ if (c.s && !c.foot) { this.old.push(c); return; } c.e.classList.remove('on'); c.e.classList.add('off'); setTimeout(() => c.e.remove(), 900); }
  /** the invitation: the ring opens around a star, its bead goes round. "begin". Drawn with the frames of the game: an endless css animation would run on while a slow frame is computed, and pile up */
  private stage: ReturnType<typeof sheet> | null = null; private round = 0;
  prompt(text: string) {
    const old = this.ask; if (!text) { if (old) { this.ask = null; old.classList.remove('on'); old.classList.add('off'); this.stage = null; setTimeout(() => old.remove(), 1400); } return; } if (old) { old.querySelector('span')!.textContent = text; return; }
    const b = (this.ask = el('button', 'ask', this.parent)); b.type = 'button'; const S = clamp(V.h * 0.19, 118, 176); this.stage = sheet(S, S, '', b); this.round = 0; this.invite(0); el('span', '', b, text); void b.offsetWidth; b.classList.add('on');
    // assistive technology clicks without a pointer: hand that on as the touch everyone is waiting for
    b.addEventListener('click', e => { if (e.detail === 0 && this.ask === b) dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })); });
  }
  /** light runs out from the star to the edge, and the bead goes round in seven seconds */
  private invite(dt: number) {
    const s = this.stage; if (!s) return; if (calm()) { if (this.round) return; this.round = 7; } else this.round += dt; const t = this.round, o = s.w / 2, r = (s.w * 100) / 268, g = s.g; s.clear();
    if (!calm()) for (const at of [t, t - 2]) { const k = at < 0 ? -1 : (at % 4) / 4; if (k < 0) continue; const e = 1 - (1 - k) ** 2.2; g.beginPath(); g.arc(o, o, r * (0.05 + 0.93 * e), 0, 2 * Math.PI); g.strokeStyle = `rgba(${GOLD},${(0.85 * smooth(0, 0.18, k) * (1 - k)).toFixed(3)})`; g.lineWidth = 1.2; g.stroke(); }
    rim(g, o, o, { r, a: (t / 7) * 2 * Math.PI, plate: 0 });
  }
  light(f: (x: number, y: number, r?: number) => number) { const c = this.cur; if (c?.say) c.say.style.setProperty('--d', f(c.x + c.side * 90, c.y, 80).toFixed(2)); }
  get asking() { return !!this.ask; }
  get active() { return !!this.cur || !!this.ask; }
  update(dt: number) {
    const { ctx } = this, i = ctx.input; this.invite(dt); if (this.gone > 0) this.gone -= dt; const n = this.next; if (n) { n.t += dt; const words = this.busy(); if (!words && this.gone <= 0 && !this.quiet) { this.next = null; this.put(n.text, n.s); } else if (n.t > 14) this.next = null; }
    for (let j = this.old.length - 1; j >= 0; j--) { const c = this.old[j]; c.away += dt; if (c.away > (calm() ? 0.25 : 0.58)) { c.e.remove(); this.old.splice(j, 1); } else this.draw(c, dt); }
    const c = this.cur; if (!c) return; c.t += dt; if (c.say) this.draw(c, dt); this.seen += Math.hypot(i.look.x, i.look.y);
    if (c.act === 'move') { if (i.move.lengthSq() > 0.1) this.moved += dt; if (this.moved > 1.3) this.did('move'); } if (c.act === 'look' && this.seen > 0.7) this.did('look'); if (c.act === 'dive' && (ctx.player.submerged || i.rise < -0.5)) this.did('dive');
    if (c.done >= 0) { c.e.classList.add('done'); c.done -= dt; if (c.done <= 0) { const more = c.act === 'move' && i.lookIdle > 4; this.fade(); if (more && !this.next) this.next = { text: 'look', s: 6, t: 0 }; } return; } c.left -= dt; if (c.left <= 0) this.fade();
  }
  /** words beside the ring that shows it; a ring of its own when there is none */
  private draw(c: Cur, dt: number) {
    const W = V.w, H = V.h, still = calm(), say = c.say!; let x = 0, y = 0, r = 0;
    if (c.seat) { const q = this.seat(c.act!); if (!q) return; x = c.x = q.x; y = c.y = q.y; r = q.r; c.side = q.side; c.k = smooth(0.05, 0.3, c.t); }
    else {
      const four = c.L!.keys.length === 4, R = clamp(Math.min(W, H) * 0.056, 34, 54) * (four ? 1.24 : 1), h = haloOnGlass(this.ctx), near = this.ctx.player.visible && h.z > 0.5 && h.x > 0 && h.x < W && !c.foot;
      // like a second halo beside the first: on the outer side, level with her head, so that neither the way ahead nor the mantle lies behind it. Upright there is only room above her; while a film runs, at the foot of the picture
      const tall = H > W; if (near) { if (c.x < 0) c.side = tall || h.x > W / 2 ? 1 : -1; const gap = Math.max(H * 0.1, h.r * 2.6) + R, gx = tall ? (W - c.w - 17) / 2 : clamp(h.x + c.side * gap, R + c.w + 40, W - R - c.w - 40), gy = tall ? H * 0.27 : clamp(h.y - H * 0.012, H * 0.2, H * 0.66), k = c.x < 0 ? 1 : damp(dt, 0.4); if (c.x < 0) c.x = c.y = 0; c.x += (gx - c.x) * k; c.y += (gy - c.y) * k; }
      else { const y = H - (tall ? 264 : Math.max(40, H * 0.075)) - R - (this.busy() ? (tall ? 104 : H * 0.17) : 0), k = c.x < 0 ? 1 : damp(dt, 0.12); c.x = (W - c.w - 17) / 2; c.y += (y - c.y) * k; }
      c.k = still ? smooth(0, 0.25, c.t) : smoother(0, near ? 0.6 : 0.35, c.t); const out = c.away / 0.5, go = near && !still ? c.k * (1 - smoother(0, 1, out)) : 1, al = near && !still ? smooth(0, 0.12, c.t) * (1 - smooth(0.7, 1, out)) : c.k * (1 - smooth(0, 0.6, out)); const from = this.source(); x = lerp(near ? from.x : c.x, c.x, go); y = lerp(near ? from.y : c.y, c.y, go) - (near ? Math.sin(Math.PI * clamp(go)) * 26 : 0); r = lerp(near ? Math.min(R, from.r) : R, R, go);
      const p = play(c.act!, this.ctx.input.device, Math.max(0, c.t - 0.35)); /* a flick goes away from the words */ if (c.act === 'roll' && !c.L!.keys.length) p.a *= -c.side; const done = c.done >= 0 || c.away > 0, { g, w } = c.s!; c.s!.clear(); const o = w / 2, rr = r * (1 - 0.06 * p.press); c.s!.c.style.transform = `translate3d(${(x - o).toFixed(1)}px,${(y - o).toFixed(1)}px,0)`;
      rim(g, o, o, { r: rr, al, a: p.a, d: p.d, hot: p.hot, fill: done ? 1 : p.fill, wave: done && c.done >= 0 ? clamp(1 - c.done / 0.5) : p.wave, plate: 0.62, b: p.twin ? 7 : undefined, trail: c.act === 'roll' && !c.L!.keys.length ? -0.6 : undefined }); if (p.twin) rim(g, o, o, { r: rr, al, a: -p.a, d: p.d, b: 7, plate: 0, cut: 0, lit: 0 }); sign(g, o, o, r, c.L!.keys, done ? { ...p, press: 1, key: -1 } : p, al * smooth(0.45, 0.95, go));
    }
    say.style.opacity = (c.away > 0 ? Math.max(0, 1 - c.away / 0.14) : c.k * (c.seat ? 1 : smooth(0.55, 1, c.k))).toFixed(2); say.classList.toggle('left', c.side < 0); say.style.transform = `translate3d(${(x + c.side * (r + 17)).toFixed(1)}px,${y.toFixed(1)}px,0) translate(${c.side < 0 ? -100 : 0}%,-50%)`;
  }
}
