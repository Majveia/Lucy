import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { clamp, damp, smooth, TAU } from '../core/math';
import { GOLD, INK, V, sheet } from './dom';

const v = new THREE.Vector3(), n = new THREE.Vector3(), _f = new THREE.Vector3(), N = 24;
/** where her halo is on the glass: centre and radius in px, z in metres */
export function haloOnGlass(ctx: Ctx) { const cam = ctx.camera, p = ctx.player; v.copy(p.body).addScaledVector(p.up, 1.52); n.copy(v).sub(cam.position); const z = n.dot(cam.getWorldDirection(_f)); v.project(cam); return { x: (v.x * 0.5 + 0.5) * V.w, y: (0.5 - v.y * 0.5) * V.h, z, r: (0.3 * V.h) / (2 * Math.tan((cam.fov * Math.PI) / 360) * Math.max(z, 0.3)) }; }

/** Light gathered in one breath: every spark engraves one more tick around her halo, from the foot upwards; the ring that closes flies off. */
export class Flow {
  private sh; private chain = 0; private left = 0; private a = 0; private lit = new Float32Array(N); private burst = 1; private r = 60; private fresh = true;
  constructor(parent: HTMLElement, private ctx: Ctx) { this.sh = sheet(360, 360, 'arc', parent); this.sh.c.style.visibility = 'hidden'; addEventListener('resize', () => this.sh.size(360, 360)); ctx.events.on('spark', e => { this.chain = e.chain; this.left = 2.4; if (e.chain % N === 0) this.burst = 0; }); ctx.events.on('realm', () => { this.left = 0; }); }
  /** for captures */
  set(chain: number) { this.chain = chain; this.left = 2.4; }
  update(dt: number, allowed: boolean) {
    const { ctx } = this, g2 = dt * Math.min(1, ctx.timeScale); this.left = Math.max(0, this.left - g2); const live = allowed && this.left > 0 && this.chain > 1 ? 1 : 0; this.a += (live * smooth(0, 0.9, this.left) - this.a) * damp(dt, live ? 0.12 : 0.35); this.burst = Math.min(1, this.burst + dt * 1.6); const { c, g, w } = this.sh; if (this.a < 0.004) { if (c.style.visibility !== 'hidden') c.style.visibility = 'hidden'; this.lit.fill(0); this.fresh = true; return; }
    const h = haloOnGlass(ctx); if (h.z < 0.3) { c.style.visibility = 'hidden'; return; } c.style.visibility = 'visible'; const want = clamp(h.r * 2.5, 30, 150); this.r += (want - this.r) * (this.fresh ? 1 : damp(dt, 0.1)); this.fresh = false; c.style.transform = `translate3d(${(h.x - w / 2).toFixed(1)}px,${(h.y - w / 2).toFixed(1)}px,0)`; g.clearRect(0, 0, w, w);
    const o = w / 2, A = this.a, r = this.r, have = Math.min(N, this.chain % N || N); g.lineCap = 'round';
    for (let i = 0; i < N; i++) { const side = i % 2 ? -1 : 1, q = Math.PI / 2 + side * ((i >> 1) + 0.5) * (TAU / N), on = i < have ? 1 : 0; this.lit[i] += (on - this.lit[i]) * damp(dt, on ? 0.09 : 0.3); const L = this.lit[i]; if (L < 0.01) continue; const pop = on && L < 0.96 ? 1 - L : 0, x = Math.cos(q), y = Math.sin(q), r0 = r * (1 - 0.02 * L), r1 = r * (1.06 + 0.03 * (i % 6 === 0 ? 1 : 0) + 0.16 * pop); g.beginPath(); g.moveTo(o + x * r0, o + y * r0); g.lineTo(o + x * r1, o + y * r1); g.strokeStyle = `rgba(0,0,0,${(0.28 * A * L).toFixed(3)})`; g.lineWidth = 3.4; g.stroke(); g.strokeStyle = `rgba(${pop > 0.2 ? INK : GOLD},${(A * L * (0.62 + 0.38 * pop)).toFixed(3)})`; g.lineWidth = 1.5 + pop; g.stroke(); }
    if (this.burst < 1) { const e = 1 - Math.pow(1 - this.burst, 3); g.beginPath(); g.arc(o, o, Math.min(r * 1.05 + 30 * e, w / 2 - 2), 0, TAU); g.lineWidth = 1.4; g.strokeStyle = `rgba(${GOLD},${(0.75 * (1 - this.burst) * A).toFixed(3)})`; g.stroke(); }
  }
}
