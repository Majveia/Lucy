import type { Ctx } from '../core/types';

/**
 * Is his hand there? He sings as he has sung through the whole journey: click, tap (on glass anywhere), F or Enter, X or B.
 * Everything that can lose a release (another window, a swallowed pointerup, a pad that is pulled out, a menu) lets go.
 */
export class Hand {
  private points = new Map<number, string>(); private keys = new Set<string>(); private off: (() => void)[] = []; private pad = false; private miss = 0; private calm = 0;
  constructor(private ctx: Ctx) {
    if (typeof addEventListener === 'undefined') return; const on = (t: EventTarget, n: string, f: (e: any) => void) => { t.addEventListener(n, f, true); this.off.push(() => t.removeEventListener(n, f, true)); };
    on(window, 'pointerdown', (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; this.points.set(e.pointerId ?? -1, e.pointerType || 'mouse'); this.miss = 0; this.calm = Math.max(this.calm, performance.now() + 250); });
    const up = (e: PointerEvent) => { this.points.delete(e.pointerId ?? -1); }; on(window, 'pointerup', up); on(window, 'pointercancel', up);
    // a button that was let go outside the window, a finger the browser forgot
    // (when the page takes the pointer it sends moves without buttons although one is held, and while it has it no release can be lost: three in a row, and not then)
    on(document, 'pointerlockchange', () => { this.calm = performance.now() + 500; }); on(window, 'pointermove', (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; if (e.buttons & 1 || document.pointerLockElement || performance.now() < this.calm) this.miss = 0; else if (++this.miss > 2) this.points.delete(e.pointerId); }); const none = (e: TouchEvent) => { if (!e.touches?.length) for (const [id, k] of this.points) if (k === 'touch') this.points.delete(id); }; on(window, 'touchend', none); on(window, 'touchcancel', none);
    on(window, 'keydown', (e: KeyboardEvent) => { if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.code === 'KeyF' || e.code === 'Enter')) this.keys.add(e.code); }); on(window, 'keyup', (e: KeyboardEvent) => { this.keys.delete(e.code); if (e.code.startsWith('Meta')) this.keys.clear(); });
    on(window, 'blur', () => this.clear()); on(document, 'visibilitychange', () => { if (document.hidden) this.clear(); });
  }
  clear() { this.points.clear(); this.keys.clear(); this.pad = false; }
  /** once a frame */
  get down() {
    if (this.ctx.input.blocked) { this.clear(); return false; } this.pad = false; try { for (const g of navigator.getGamepads?.() ?? []) if (g?.connected && (g.buttons[1]?.pressed || g.buttons[2]?.pressed)) this.pad = true; } catch { /* no pads here */ }
    return this.points.size > 0 || this.keys.size > 0 || this.pad;
  }
  dispose() { this.off.forEach(f => f()); this.off = []; this.clear(); }
}
