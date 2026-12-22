import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp } from '../core/math';
import { calm, el } from './dom';

const GEEZ = ['', '፩', '፪', '፫', '፬', '፭', '፮', '፯', '፰', '፱']; const f = new THREE.Vector3();

/** The name of a place, hung in the distance like weather: it stays where it is while the lens turns, then it is gone. */
export class Chapter {
  private card: HTMLElement | null = null; private yaw = 0; private pitch = 0; private x = 0; private y = 0;
  constructor(private parent: HTMLElement, private ctx: Ctx) {}
  get active() { return !!this.card; }
  private dir() { this.ctx.camera.getWorldDirection(f); return [Math.atan2(-f.x, -f.z), Math.asin(clamp(f.y, -1, 1))]; }
  /** `order`: which place this is on the player's own journey. */
  show(title: string, sub = '', order = 0) {
    this.clear(); const soft = calm(), W = innerWidth, H = innerHeight, tall = H > W; const all = title.trim().toUpperCase(); const m = /^((?:INSIDE\s+)?THE)\s+(.+)$/.exec(all), small = m ? m[1] : '', big = m ? m[2] : all;
    const card = this.card = el('div', 'card', this.parent); card.setAttribute('role', 'status'); card.setAttribute('aria-label', title + (sub ? ', ' + sub : '')); const D = 4000;
    const life = (e: HTMLElement, at: number, rise: Keyframe, out = 2850) => { e.animate([{ opacity: 0, ...rise }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { delay: at, duration: 1350, easing: 'cubic-bezier(.16,.7,.2,1)', fill: 'both' }); e.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: soft ? 'blur(0px)' : 'blur(9px)' }], { delay: out, duration: D - out - 80, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }); };
    const fog = soft ? {} : { filter: 'blur(10px)' }; if (order && GEEZ[order]) life(el('div', 'num', card, GEEZ[order]), 80, { ...fog, transform: 'translateY(-6px)' }, 2700); if (small) life(el('div', 'the', card, small), 220, fog, 2760);
    const lines = tall && big.includes(' ') ? big.split(/\s+/) : [big]; const n = Math.max(...lines.map(l => l.length)); const px = Math.min(H * (tall ? 0.115 : 0.185), (W * 0.86) / (n * 0.98), 176); const name = el('div', 'name', card); name.style.fontSize = px.toFixed(1) + 'px';
    for (const l of lines) { const row = el('div', 'line', name); const c = (l.length - 1) / 2; [...l].forEach((ch, i) => { const s = el('span', '', row, ch === ' ' ? ' ' : ch); const o = i - c; const at = 160 + Math.abs(o) * 95 + ((i * 7919) % 5) * 28; life(s, at, soft ? {} : { filter: 'blur(16px)', transform: `translateX(${(-o * 0.1).toFixed(3)}em) scale(1.12)` }, 2780 + ((i * 104729) % 7) * 42); if (!soft) s.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${(o * 0.03).toFixed(3)}em)` }], { duration: D, composite: 'add', fill: 'forwards', easing: 'linear' }); }); }
    if (sub) life(el('div', 'sub', card, sub), 1050, fog, 2700); [this.yaw, this.pitch] = this.dir(); this.x = this.y = 0; const end = card.animate([{ opacity: 1 }, { opacity: 1 }], { duration: D }); end.onfinish = () => { card.remove(); if (this.card === card) this.card = null; };
  }
  hold(on: boolean) { for (const a of this.card?.getAnimations({ subtree: true }) ?? []) if (on) a.pause(); else if (a.playState === 'paused') a.play(); }
  clear() { const c = this.card; if (!c) return; this.card = null; c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).onfinish = () => c.remove(); }
  update(dt: number) {
    if (!this.card || calm()) return; const [yaw, pitch] = this.dir(); const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), F = innerHeight / (2 * Math.tan((this.ctx.camera.fov * Math.PI) / 360)); const lim = (v: number, m: number) => m * Math.tanh(v / m);
    const tx = lim(Math.tan(clamp(d, -1.2, 1.2)) * F * 0.55, innerWidth * 0.2), ty = lim(Math.tan(clamp(pitch - this.pitch, -1, 1)) * F * 0.55, innerHeight * 0.12); const k = damp(dt, 0.06); this.x += (tx - this.x) * k; this.y += (ty - this.y) * k;
    this.card.style.transform = `perspective(900px) translate3d(${this.x.toFixed(2)}px,${this.y.toFixed(2)}px,0) rotateY(${lim(d * 26, 16).toFixed(2)}deg)`;
  }
}
