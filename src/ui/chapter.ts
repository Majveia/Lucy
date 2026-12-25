import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { TAU, clamp, damp } from '../core/math';
import { haloOnGlass } from './flow';
import { circle, pearl, ticks } from './halo';
import { calm, el, svg } from './dom';

const GEEZ = ['', '፩', '፪', '፫', '፬', '፭', '፮', '፯', '፰', '፱']; const f = new THREE.Vector3();

/** The name of a place: sister of the title in the film. A ring of light runs outward from its middle and writes it; it never touches her. */
export class Chapter {
  private card: HTMLElement | null = null; private yaw = 0; private pitch = 0; private x = 0; private y = 0; private lift = 0; private foot = 0; private top = 0; private size = 1; private slack = 0;
  constructor(private parent: HTMLElement, private ctx: Ctx) {}
  get active() { return !!this.card; }
  private dir() { this.ctx.camera.getWorldDirection(f); return [Math.atan2(-f.x, -f.z), Math.asin(clamp(f.y, -1, 1))]; }
  /** the lowest line a letter may reach: a little above her halo */
  private floor() { const H = innerHeight, p = this.ctx.player; if (!p.visible || this.ctx.rig.shotWeight > 0.5 || this.ctx.rig.override) return H * 0.46; const h = haloOnGlass(this.ctx); if (h.z < 0.5 || h.x < 0 || h.x > innerWidth) return H * 0.46; return clamp(h.y - h.r * 1.4 - 18, H * 0.2, H * 0.46); }
  /** `order`: which place this is on the player's own journey */
  show(title: string, sub = '', order = 0) {
    this.clear(); const soft = calm(), W = innerWidth, H = innerHeight, tall = H > W; const all = title.trim().toUpperCase(); const m = /^((?:INSIDE\s+)?THE)\s+(.+)$/.exec(all), small = m ? m[1] : '', big = m ? m[2] : all;
    const card = this.card = el('div', 'card', this.parent); card.setAttribute('role', 'status'); card.setAttribute('aria-label', title + (sub ? ', ' + sub : '')); const D = 4000;
    const life = (e: Element, at: number, from: Keyframe, long = 900, out = 2950) => { e.animate([{ opacity: 0, ...from }, { opacity: 1, filter: 'none', transform: 'none' }], { delay: at, duration: long, easing: 'cubic-bezier(.16,.7,.2,1)', fill: 'both' }); e.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: soft ? 'blur(0px)' : 'blur(7px)' }], { delay: out, duration: D - out - 60, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }); };
    el('i', 'shade', card).animate([{ opacity: 0 }, { opacity: 1, offset: 0.16 }, { opacity: 1, offset: 0.74 }, { opacity: 0 }], { duration: D, fill: 'both' });
    if (order && GEEZ[order]) { const n = el('div', 'num', card); svg('-134 -134 268 268', `<path d="${circle(100)}"/><path d="${ticks(60, 0, 59, 10, 5)}" class="cut"/>${pearl(11, ((order - 1) / 6) * TAU)}`, '', n); el('span', '', n, GEEZ[order]); life(n, 60, soft ? {} : { transform: 'rotate(-60deg) scale(.6)' }, 1200, 2850); }
    if (small) life(el('div', 'the', card, small), 260, {}, 700);
    // the letters stand as wide as half the screen, never higher than an eighth of it
    const lines = tall && big.includes(' ') ? big.split(/\s+/) : [big], TR = 0.25; const g = document.createElement('canvas').getContext('2d')!; g.font = '700 100px "Lucy Voice",Georgia,serif'; const wide = Math.max(...lines.map(l => g.measureText(l).width / 100 + (l.length - 1) * TR)); const px = Math.min((W * (tall ? 0.76 : 0.52)) / wide, H * (tall ? 0.076 : 0.135), 156); const name = el('div', 'name', card); name.style.fontSize = px.toFixed(1) + 'px';
    for (const l of lines) { const row = el('div', 'line', name), c = (l.length - 1) / 2; [...l].forEach((ch, i) => { const s = el('span', '', row, ch), o = i - c; life(s, 220 + Math.abs(o) * 82, soft ? {} : { filter: 'blur(9px) brightness(2.6)', transform: 'scale(1.09)' }, 820, 2900 + Math.abs(o) * 30); if (!soft) s.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${(o * 0.022).toFixed(3)}em)` }], { duration: D, composite: 'add', fill: 'forwards', easing: 'linear' }); }); }
    if (sub) life(el('div', 'sub soft', card, sub), 1000, {}, 800);
    const limit = this.floor(), min = H * 0.035; this.size = clamp((limit - min) / card.offsetHeight, 0.55, 1); card.style.setProperty('--size', this.size.toFixed(3)); /* the last word keeps its size when the rest has to shrink */ const h = card.offsetHeight; this.size = clamp((limit - min) / h, 0.55, this.size); const hh = h * this.size; this.top = Math.max(min, Math.min(H * (tall ? 0.27 : 0.25) - hh / 2, limit - hh)); this.foot = this.top + hh; this.slack = Math.max(0, (W - px * (wide + TR) * this.size) / 2 - W * 0.05); card.style.top = this.top.toFixed(1) + 'px'; card.style.transform = `scale(${this.size.toFixed(3)})`;
    [this.yaw, this.pitch] = this.dir(); this.x = this.y = this.lift = 0; const end = card.animate([{ opacity: 1 }, { opacity: 1 }], { duration: D }); end.onfinish = () => { card.remove(); if (this.card === card) this.card = null; };
  }
  hold(on: boolean) { for (const a of this.card?.getAnimations({ subtree: true }) ?? []) if (on) a.pause(); else if (a.playState === 'paused') a.play(); }
  clear() { const c = this.card; if (!c) return; this.card = null; c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).onfinish = () => c.remove(); }
  update(dt: number) {
    if (!this.card) return; const [yaw, pitch] = this.dir(), still = calm() ? 0 : 1; const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), F = innerHeight / (2 * Math.tan((this.ctx.camera.fov * Math.PI) / 360)); const lim = (v: number, m: number) => m * Math.tanh(v / m);
    // it hangs in the distance and drifts a little when the lens turns, but gives way as soon as she rises
    const tx = still * lim(Math.tan(clamp(d, -1.2, 1.2)) * F * 0.4, Math.max(1, Math.min(innerWidth * 0.1, this.slack))), ty = still * lim(Math.tan(clamp(pitch - this.pitch, -1, 1)) * F * 0.4, innerHeight * 0.05); const k = damp(dt, 0.08); this.x += (tx - this.x) * k; this.y += (ty - this.y) * k; const over = Math.max(0, this.foot + this.y - this.floor()); this.lift += (Math.min(over, this.top * 0.9) - this.lift) * damp(dt, 0.12);
    this.card.style.transform = `translate3d(${this.x.toFixed(2)}px,${(this.y - this.lift).toFixed(2)}px,0) scale(${this.size.toFixed(3)})`;
  }
}
