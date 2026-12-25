import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { ACT, HINT, type Act } from './glyphs';
import { circle, hand, leaf, ticks } from './halo';
import { el, svg } from './dom';

/** four leaves inside the ring. `full`: songs awake, `part` 0..1: how much of a world has been gathered */
export const songs = (full: boolean[], part: number[], fresh = -1) => `<path d="${circle(100)}" class="thin"/><path d="${ticks(40, 0, 39, 10, 5)}" class="thin"/>${[0, 1, 2, 3].map(i => { const d = leaf(88, (i * Math.PI) / 2); return `<path d="${d}" class="thin"/>${full[i] ? `<path d="${d}" class="gild${i === fresh ? ' fresh' : ''}"/>` : part[i] > 0.01 ? `<path d="${d}" pathLength="1" class="gold" stroke-dasharray="${Math.min(1, part[i]).toFixed(3)} 1"/>` : ''}`; }).join('')}`;

/** One quiet line at a time, with the button itself inside the sentence. It leaves when the thing has been done. */
export class Hints {
  private box: HTMLElement; private cur: { e: HTMLElement; act: Act | null; left: number; done: number; text: string } | null = null; private next: { text: string; s: number; t: number } | null = null; private ask: HTMLElement | null = null; private gone = 0; private moved = 0;
  /** unique sparks gathered per realm */
  private got = new Map<string, Set<number>>(); quiet = false;
  constructor(private parent: HTMLElement, private ctx: Ctx, private busy: () => boolean) {
    this.box = el('div', 'hints', parent); this.box.setAttribute('role', 'status'); const E = ctx.events; const did = (a: Act) => { if (this.cur?.act === a && this.cur.done < 0) this.cur.done = 0.6; if (this.next && this.kind(this.next.text) === a) this.next = null; };
    E.on('surge', e => { if (e.on) did('surge'); }); E.on('pulse', () => did('sing')); E.on('jump', () => did('leap')); E.on('trick', () => did('roll')); E.on('photo', () => did('photo')); this.did = did;
    E.on('spark', e => { const id = ctx.realm?.id ?? ''; let s = this.got.get(id); if (!s) this.got.set(id, (s = new Set())); s.add(e.index); }); E.on('sparkPathDone', () => this.rose(3.4)); E.on('awakenDone', e => this.rose(4.2, SONGS.indexOf(e.id as any)));
  }
  private did: (a: Act) => void; private kind(t: string): Act | null { return ACT.find(([r]) => r.test(t))?.[1] ?? null; }
  /** what is being asked for right now: the button answers by itself */
  get calling(): Act | null { return this.cur && this.cur.done < 0 ? this.cur.act : null; }
  /** '' clears; a hint that lasts for hours is an invitation and gets the middle of the stage */
  show(text: string, seconds = 6) {
    const t = (text ?? '').trim(); if (!t) { this.next = null; this.fade(); this.prompt(''); return; } if (seconds > 600) { this.prompt(t); return; } if (this.cur?.text === t) { this.cur.left = seconds; return; }
    if (/\bskip\b/i.test(t)) { this.put(t, seconds); return; } this.next = { text: t, s: seconds, t: 0 };
  }
  private put(text: string, seconds: number) {
    this.fade(); const e = el('div', 'hint', this.box); const act = this.kind(text), song = /\bawake$/i.test(text);
    if (song) { svg('-112 -112 224 224', this.petals(-1), 'mark', e); el('span', '', e, text); }
    else if (act) { for (const t of HINT[act][this.ctx.input.device]) if (typeof t === 'string') { const l = el('span', '', e); t.split('*').forEach((w, i) => (i % 2 ? el('b', '', l, w) : l.append(w))); } else { const s = svg(`0 0 ${t.w} ${t.h}`, t.b, 'sign', e); s.style.height = t.em + 'em'; s.style.width = ((t.em * t.w) / t.h).toFixed(3) + 'em'; } e.setAttribute('aria-label', text); }
    else el('span', '', e, text);
    void e.offsetWidth; e.classList.add('on'); this.cur = { e, act, left: seconds, done: -1, text }; this.moved = 0;
  }
  private petals(fresh: number) { const { ctx } = this; const full = SONGS.map((s, i) => ctx.story.awakened.has(s) || i === fresh); const part = SONGS.map(s => { const r = ctx.realm; if (r?.id !== s) return this.got.get(s)?.size ? 0.5 : 0; const n = r.paths.reduce((a, p) => a + p.count, 0); return n ? (this.got.get(s)?.size ?? 0) / n : 0; }); return songs(full, part, fresh); }
  /** four leaves, for a moment */
  rose(seconds: number, fresh = -1) { if (this.cur || this.quiet) return; const e = el('div', 'hint', this.box); svg('-112 -112 224 224', this.petals(fresh), 'mark', e); void e.offsetWidth; e.classList.add('on'); this.cur = { e, act: null, left: seconds, done: -1, text: '\u0000rose' }; }
  private fade() { const c = this.cur; if (!c) return; this.cur = null; this.gone = 0.35; c.e.classList.remove('on'); c.e.classList.add('off'); setTimeout(() => c.e.remove(), 900); }
  /** the invitation: the ring opens around a star, its hand goes round. "begin" */
  prompt(text: string) {
    const old = this.ask; if (!text) { if (old) { this.ask = null; old.classList.remove('on'); old.classList.add('off'); setTimeout(() => old.remove(), 1400); } return; } if (old) { old.querySelector('span')!.textContent = text; return; }
    const b = (this.ask = el('button', 'ask', this.parent)); b.type = 'button'; svg('-134 -134 268 268', `<path d="${ticks(120)}" class="cut"/><path d="${circle(100)}" class="line"/><g class="turn">${hand(1.15)}</g><path d="${circle(100)}" class="wave"/><path d="${circle(100)}" class="wave late"/>`, '', b); el('span', '', b, text); void b.offsetWidth; b.classList.add('on');
    // assistive technology clicks without a pointer: hand that on as the touch everyone is waiting for
    b.addEventListener('click', e => { if (e.detail === 0 && this.ask === b) dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse' })); });
  }
  get asking() { return !!this.ask; }
  get active() { return !!this.cur || !!this.ask; }
  update(dt: number) {
    const { ctx } = this, i = ctx.input; if (this.gone > 0) this.gone -= dt; const n = this.next; if (n) { n.t += dt; const words = this.busy(); if (!words && this.gone <= 0 && !this.quiet) { this.next = null; this.put(n.text, n.s); } else if (n.t > 14) this.next = null; }
    const c = this.cur; if (!c) return; if (c.act === 'move') { if (i.move.lengthSq() > 0.1) this.moved += dt; if (this.moved > 1.3) this.did('move'); } if (c.act === 'dive' && (ctx.player.submerged || i.rise < -0.5)) this.did('dive');
    if (c.done >= 0) { c.e.classList.add('done'); c.done -= dt; if (c.done <= 0) this.fade(); return; } c.left -= dt; if (c.left <= 0) this.fade();
  }
}
