import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, smooth, TAU } from '../core/math';
import { GOLD, INK, sheet } from './dom';

const v = new THREE.Vector3(), n = new THREE.Vector3();
/** While sparks are being gathered in one breath, a hairline of light closes around the rider's halo. */
export class Flow {
  private sh; private chain = 0; private left = 0; private a = 0; private sweep = 0; private glint = 0; private burst = 1; private r = 60; private last = 0;
  constructor(parent: HTMLElement, private ctx: Ctx) { this.sh = sheet(360, 360, 'arc', parent); this.sh.c.style.visibility = 'hidden'; ctx.events.on('spark', e => { this.chain = e.chain; this.left = 2.4; this.glint = 1; if (e.chain % 24 === 0) this.burst = 0; }); ctx.events.on('realm', () => { this.left = 0; }); }
  /** for captures */
  set(chain: number) { this.chain = chain; this.left = 2.4; this.glint = 1; }
  update(dt: number, allowed: boolean) {
    const { ctx } = this, g2 = dt * Math.min(1, ctx.timeScale); this.left = Math.max(0, this.left - g2); const live = allowed && this.left > 0 && this.chain > 1 ? 1 : 0; this.a += (live * smooth(0, 0.9, this.left) - this.a) * damp(dt, live ? 0.12 : 0.35); this.glint *= Math.exp(-dt / 0.16); this.burst = Math.min(1, this.burst + dt * 1.6); const { c, g, w } = this.sh; if (this.a < 0.004) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; this.sweep = 0; return; }
    const cam = ctx.camera, p = ctx.player; v.copy(p.body).addScaledVector(p.up, 1.45); n.copy(v).sub(cam.position); const z = n.dot(cam.getWorldDirection(_f)); v.project(cam); if (z < 0.3) { c.style.visibility = 'hidden'; return; } c.style.visibility = 'visible';
    const f = innerHeight / (2 * Math.tan((cam.fov * Math.PI) / 360)); const want = clamp((1.08 * f) / z, 34, 160); this.r += (want - this.r) * (this.sweep === 0 ? 1 : damp(dt, 0.1)); const goal = clamp(this.chain / 24) * Math.PI * (0.25 + 0.75 * Math.sqrt(this.left / 2.4)); this.sweep += (Math.max(0.12, goal) - this.sweep) * damp(dt, 0.12);
    const x = (v.x * 0.5 + 0.5) * innerWidth, y = (0.5 - v.y * 0.5) * innerHeight; c.style.transform = `translate3d(${(x - w / 2).toFixed(1)}px,${(y - w / 2).toFixed(1)}px,0)`; g.clearRect(0, 0, w, w); const o = w / 2, A = this.a, r = this.r * (1 + 0.1 * (1 - smooth(0, 1.2, this.left)) * (1 - live)), full = clamp(this.chain / 24);
    g.lineCap = 'round'; const seg = 22, col = (q: number) => (q > 0.82 ? INK : GOLD); for (let s = -1; s <= 1; s += 2) for (let i = 0; i < seg; i++) { const a0 = (i / seg) * this.sweep, a1 = ((i + 1.15) / seg) * this.sweep, q = i / (seg - 1); g.beginPath(); g.arc(o, o, r, -Math.PI / 2 + s * a0, -Math.PI / 2 + s * a1, s < 0); g.lineWidth = 0.9 + 0.5 * q * this.glint; g.strokeStyle = `rgba(${col(q)},${(A * (0.16 + 0.5 * q * q + 0.3 * full) * (1 - 0.0 * i)).toFixed(3)})`; g.stroke(); }
    for (let s = -1; s <= 1; s += 2) { const a = -Math.PI / 2 + s * this.sweep, hx = o + Math.cos(a) * r, hy = o + Math.sin(a) * r, R = 5 + 7 * this.glint; const q = g.createRadialGradient(hx, hy, 0, hx, hy, R); q.addColorStop(0, `rgba(${INK},${(A * (0.55 + 0.45 * this.glint)).toFixed(3)})`); q.addColorStop(0.25, `rgba(${GOLD},${(A * 0.3).toFixed(3)})`); q.addColorStop(1, `rgba(${GOLD},0)`); g.fillStyle = q; g.beginPath(); g.arc(hx, hy, R, 0, TAU); g.fill(); }
    if (this.burst < 1) { const e = 1 - Math.pow(1 - this.burst, 3); g.beginPath(); g.arc(o, o, Math.min(r + 26 * e, w / 2 - 2), 0, TAU); g.lineWidth = 1; g.strokeStyle = `rgba(${GOLD},${(0.5 * (1 - this.burst) * A).toFixed(3)})`; g.stroke(); } void this.last;
  }
}
const _f = new THREE.Vector3();
