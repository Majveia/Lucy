import type { Ctx } from '../core/types';
/** Holds the world's breath. The story's clock is held with it, whoever owns the story. */
export class Freeze {
  held = false; private base = 1; private k = 1; private goal = 1; private rate = 1; private undo: (() => void) | null = null;
  constructor(private ctx: Ctx) {}
  hold(seconds = 0) {
    if (!this.held) { if (this.k >= 1) this.base = this.ctx.timeScale || 1; this.held = true; const s = this.ctx.story as any, own = Object.prototype.hasOwnProperty.call(s, 'update'), f = s.update; s.update = () => f.call(s, 0); this.undo = () => { if (own) s.update = f; else delete s.update; }; try { this.ctx.audio.cue('pause', { on: true }); } catch { /* keeps playing */ } }
    this.goal = 0; this.rate = 1 / Math.max(seconds, 1e-3); if (seconds <= 0) { this.k = 0; this.ctx.timeScale = 0; }
  }
  release(seconds = 0.4) { if (!this.held) return; this.held = false; this.undo?.(); this.undo = null; this.goal = 1; this.rate = 1 / Math.max(seconds, 1e-3); try { this.ctx.audio.cue('pause', { on: false }); } catch { /* kept playing */ } }
  update(dt: number) { if (this.k === this.goal) return; const d = this.goal - this.k; this.k = Math.abs(d) <= dt * this.rate ? this.goal : this.k + Math.sign(d) * dt * this.rate; this.ctx.timeScale = this.base * this.k * this.k * (3 - 2 * this.k); }
}
