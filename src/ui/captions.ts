import type { Ctx } from '../core/types';
import { clamp } from '../core/math';
import VO from '../story/vo.json';
import { calm, el } from './dom';

interface Line { dur: number; text: string; words: { w: string; s: number; e: number }[] }
const LINES = VO as unknown as Record<string, Line>;

/** Her words, arriving as she says them: each one comes into focus on its own breath. */
export class Captions {
  enabled = true; private box: HTMLElement; private live: HTMLElement | null = null;
  constructor(parent: HTMLElement, private ctx: Ctx) { this.box = el('div', 'caps', parent); }
  get active() { return !!this.live; }
  show(id: string) {
    const L = LINES[id]; this.clear(); if (!L || !this.enabled) return; const p = el('p', 'cap', this.box); this.live = p; const soft = calm();
    let last = 0; L.words.forEach((w, i) => {
      if (i) p.append(' '); const s = el('span', 'w', p, w.w); last = Math.max(last, w.e); const to = { opacity: 1, filter: 'blur(0px)', transform: 'none' }; const from = soft ? { opacity: 0 } : { opacity: 0, filter: 'blur(6px)', transform: 'translate3d(0,.12em,0)' };
      const a = s.animate([from, soft ? { opacity: 1 } : to], { delay: Math.max(0, w.s - 0.07) * 1000, duration: clamp((w.e - w.s) * 950, 300, 640), easing: 'cubic-bezier(.2,.65,.2,1)', fill: 'both' }); a.onfinish = () => { s.style.opacity = '1'; a.cancel(); };
    });
    const out = p.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: soft ? 'blur(0px)' : 'blur(3px)' }], { delay: (Math.max(L.dur, last) + 0.6) * 1000, duration: 850, easing: 'ease-in', fill: 'forwards' }); out.onfinish = () => { p.remove(); if (this.live === p) this.live = null; }; this.place(p);
  }
  /** inside the black bar of a letterboxed shot when it is tall enough, else over the picture */
  private place(p: HTMLElement) {
    const W = innerWidth, H = innerHeight, k = Math.max(this.ctx.rig.letterbox, this.ctx.realm?.look.letterbox ?? 0), bar = H * 0.5 * k * Math.max(0, 1 - W / H / 2.39), h = p.offsetHeight; if (bar > h + 14) p.style.bottom = Math.max(bar > H * 0.24 ? bar - h - 26 : (bar - h) / 2, 14) + 'px';
  }
  clear() { const p = this.live; if (!p) return; this.live = null; const a = p.animate([{ opacity: getComputedStyle(p).opacity }, { opacity: 0 }], { duration: 260, fill: 'forwards', easing: 'ease-out' }); a.onfinish = () => p.remove(); }
  hold(on: boolean) { for (const a of this.box.getAnimations({ subtree: true })) if (on) a.pause(); else if (a.playState === 'paused') a.play(); }
}
