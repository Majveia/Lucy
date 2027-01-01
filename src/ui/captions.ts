import type { Ctx } from '../core/types';
import VO from '../story/vo.json';
import { V, calm, edges, el } from './dom';

interface Line { dur: number; text: string; words: { w: string; s: number; e: number }[] }
interface Row { text: string; at: number }
const LINES = VO as unknown as Record<string, Line>;

/** Her words, sentence by sentence: a whole line comes up as she begins it and stays until she has moved on. */
export class Captions {
  enabled = true; private box: HTMLElement; private live: HTMLElement | null = null; private g = document.createElement('canvas').getContext('2d')!;
  constructor(parent: HTMLElement, private ctx: Ctx) { this.box = el('div', 'caps', parent); }
  get active() { return !!this.live; }
  /** sentences become rows, long ones break where she would breathe; two rows share a page (three on a narrow screen) */
  private pages(L: Line, em: number): Row[][] {
    const W = V.w, tall = V.h > W, max = Math.min(W * 0.84, em * 27, !tall && this.ctx.input.device === 'touch' ? W - 2 * (Math.max(edges().l, edges().r) + 141) : 1e9) /* between the two thumbs */, cap = tall ? 3 : 2; this.g.font = `700 ${em}px "Lucy Voice",Georgia,serif`; const wide = (t: string) => this.g.measureText(t).width;
    const say: { w: string[]; at: number }[] = []; let cur: string[] = [], at = 0; L.words.forEach((w, i) => { if (!cur.length) at = w.s; cur.push(w.w); const next = L.words[i + 1]?.w ?? ''; if (!next || /[.?!]["”’]?$/.test(w.w) || (/…$/.test(w.w) && /^["“‘]?\p{Lu}/u.test(next) && next !== 'I')) { say.push({ w: cur, at }); cur = []; } });
    const out: Row[][] = []; let page: Row[] = [];
    for (const s of say) {
      const all = wide(s.w.join(' ')), k = Math.max(1, Math.ceil(all / max)); let best: string[] = [s.w.join(' ')], cost = Infinity;
      if (k > 1) { const n = s.w.length, tryAt = (cuts: number[]) => { const rows: string[] = []; let a = 0; for (const c of [...cuts, n]) { rows.push(s.w.slice(a, c).join(' ')); a = c; } let q = 0; for (const r of rows) { const w = wide(r); q += Math.abs(w - all / rows.length) / all + (w > max ? 4 : 0); } for (const c of cuts) q -= /[,;:…]$/.test(s.w[c - 1]) ? 0.22 : 0; if (q < cost) { cost = q; best = rows; } }; for (let a = 1; a < n; a++) { if (k === 2) tryAt([a]); else for (let b = a + 1; b < n; b++) tryAt([a, b]); } }
      const rows = best.map(text => ({ text, at: s.at })); if (page.length && page.length + rows.length > cap) { out.push(page); page = []; } page.push(...rows);
    }
    if (page.length) out.push(page); return out;
  }
  show(id: string) {
    const L = LINES[id]; this.clear(); if (!L?.words?.length || !this.enabled) return; const p = el('div', 'cap', this.box); this.live = p; const em = parseFloat(getComputedStyle(p).fontSize) || 24, P = this.pages(L, em), last = Math.max(L.dur, L.words[L.words.length - 1].e) + 0.7;
    P.forEach((rows, i) => {
      const e = el('p', 'page', p), under = el('span', 'under', e); under.setAttribute('aria-hidden', 'true'); /* all shades first, then all words: a shade must never lie on the line above it */ for (const cls of ['ls soft', 'ln']) for (const r of rows) el('span', cls, cls === 'ln' ? e : under, r.text).animate([{ opacity: 0 }, { opacity: 1 }], { delay: Math.max(0, r.at - 0.12) * 1000, duration: 400, easing: 'ease-out', fill: 'both' });
      const end = i < P.length - 1 ? Math.max(rows[rows.length - 1].at + 0.5, P[i + 1][0].at - 0.4) : last; const a = e.animate([{ opacity: 1 }, { opacity: 0 }], { delay: end * 1000, duration: i < P.length - 1 ? 240 : calm() ? 300 : 600, easing: 'ease-in', fill: 'forwards' }); a.onfinish = () => { if (i < P.length - 1) { e.remove(); return; } p.remove(); if (this.live === p) this.live = null; };
    });
    this.place(p);
  }
  /** inside the black bar of a letterboxed shot when it is tall enough, else over the picture */
  private place(p: HTMLElement) {
    const W = V.w, H = V.h, k = Math.max(this.ctx.rig.letterbox, this.ctx.realm?.look.letterbox ?? 0), bar = H * 0.5 * k * Math.max(0, 1 - W / H / 2.39), h = Math.max(...[...p.children].map(c => (c as HTMLElement).offsetHeight)); if (bar > h + 14) p.style.bottom = Math.max(bar > H * 0.24 ? bar - h - 26 : (bar - h) / 2, 14) + 'px';
  }
  clear() { const p = this.live; if (!p) return; this.live = null; const a = p.animate([{ opacity: getComputedStyle(p).opacity }, { opacity: 0 }], { duration: 260, fill: 'forwards', easing: 'ease-out' }); a.onfinish = () => p.remove(); }
  hold(on: boolean) { for (const a of this.box.getAnimations({ subtree: true })) if (on) a.pause(); else if (a.playState === 'paused') a.play(); }
}
