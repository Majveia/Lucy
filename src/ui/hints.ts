import type { Ctx } from '../core/types';
import { SONGS } from '../core/types';
import { GLYPH, rose, type Act } from './glyphs';
import { el, svg } from './dom';

const ACT: [RegExp, Act][] = [[/\bsurge\b/i, 'surge'], [/\bdive\b/i, 'dive'], [/\b(leap|jump|hop)\b/i, 'leap'], [/\bsing\b/i, 'sing'], [/\b(roll|flip|trick)\b/i, 'roll'], [/\bphoto\b/i, 'photo'], [/\b(fly|steer|ride|move|glide)\b/i, 'move']];

/** One quiet line at a time. It leaves when the thing has been done. */
export class Hints {
  private box: HTMLElement; private cur: { e: HTMLElement; act: Act | null; left: number; done: number; text: string } | null = null; private next: { text: string; s: number; t: number } | null = null; private ask: HTMLElement | null = null; private gone = 0; private moved = 0;
  /** unique sparks gathered per realm */
  private got = new Map<string, Set<number>>(); private roseT = 0; quiet = false;
  constructor(private parent: HTMLElement, private ctx: Ctx, private busy: () => boolean) {
    this.box = el('div', 'hints', parent); this.box.setAttribute('role', 'status'); const E = ctx.events; const did = (a: Act) => { if (this.cur?.act === a && this.cur.done < 0) this.cur.done = 0.55; if (this.next && this.kind(this.next.text) === a) this.next = null; };
    E.on('surge', e => { if (e.on) did('surge'); }); E.on('pulse', () => did('sing')); E.on('jump', () => did('leap')); E.on('trick', () => did('roll')); E.on('photo', () => did('photo')); this.did = did;
    E.on('spark', e => { const id = ctx.realm?.id ?? ''; let s = this.got.get(id); if (!s) this.got.set(id, (s = new Set())); s.add(e.index); }); E.on('sparkPathDone', () => this.rose(3.4)); E.on('awakenDone', e => this.rose(4.2, SONGS.indexOf(e.id as any)));
  }
  private did: (a: Act) => void; private kind(t: string): Act | null { return ACT.find(([r]) => r.test(t))?.[1] ?? null; }
  /** '' clears; a hint that lasts for hours is an invitation and gets the middle of the stage */
  show(text: string, seconds = 6) {
    const t = (text ?? '').trim(); if (!t) { this.next = null; this.fade(); this.prompt(''); return; } if (seconds > 600) { this.prompt(t); return; } if (this.cur?.text === t) { this.cur.left = seconds; return; }
    if (/\bskip\b/i.test(t)) { this.put(t, seconds); return; } this.next = { text: t, s: seconds, t: 0 };
  }
  private put(text: string, seconds: number) {
    this.fade(); const e = el('div', 'hint', this.box); const act = this.kind(text), songs = /\bawake$/i.test(text); if (songs) svg('0 0 64 40', this.petals(-1), 'glyph rose', e); else if (act) svg('0 0 64 40', GLYPH[act][this.ctx.input.device], 'glyph', e); el('span', '', e, text); void e.offsetWidth; e.classList.add('on'); this.cur = { e, act, left: seconds, done: -1, text }; this.moved = 0;
  }
  private petals(fresh: number) { const { ctx } = this; const full = SONGS.map((s, i) => ctx.story.awakened.has(s) || i === fresh); const part = SONGS.map(s => { const r = ctx.realm; if (r?.id !== s) return this.got.get(s)?.size ? 0.5 : 0; const n = r.paths.reduce((a, p) => a + p.count, 0); return n ? (this.got.get(s)?.size ?? 0) / n : 0; }); return rose(full, part, fresh); }
  /** four petals, for a moment */
  rose(seconds: number, fresh = -1) { if (this.cur || this.quiet) return; const e = el('div', 'hint', this.box); svg('0 0 64 40', this.petals(fresh), 'glyph rose', e); void e.offsetWidth; e.classList.add('on'); this.cur = { e, act: null, left: seconds, done: -1, text: '\u0000rose' }; }
  private fade() { const c = this.cur; if (!c) return; this.cur = null; this.gone = 0.35; c.e.classList.remove('on'); c.e.classList.add('off'); setTimeout(() => c.e.remove(), 900); }
  /** an invitation in the lower third: "begin" */
  prompt(text: string) {
    const old = this.ask; if (!text) { if (old) { this.ask = null; old.classList.remove('on'); old.classList.add('off'); setTimeout(() => old.remove(), 1400); } return; } if (old) { old.querySelector('span')!.textContent = text; return; }
    const b = (this.ask = el('button', 'ask', this.parent)); b.type = 'button'; const g = el('i', '', b); el('b', '', g); el('b', '', g); el('b', '', g); el('span', '', b, text); void b.offsetWidth; b.classList.add('on');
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
