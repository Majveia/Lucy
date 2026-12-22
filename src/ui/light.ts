import * as THREE from 'three';
import type { Ctx } from '../core/types';

/**
 * How bright is the picture behind a line of text? Reads the smallest bloom level a few times per second through a
 * pixel buffer, so the GPU never has to wait. 0 = black, 1 = white.
 */
export class Light {
  /** rows from the bottom of the frame to the top */
  private rows: number[] = []; private busy = false; private t = 0; private buf: Uint16Array | null = null; k = 0.4;
  constructor(private ctx: Ctx) {}
  /** mean brightness of a horizontal band, a and b measured from the top of the frame */
  band(a: number, b: number) { const n = this.rows.length; if (!n) return 0.35; let s = 0, c = 0; for (let i = 0; i < n; i++) { const y = 1 - (i + 0.5) / n; if (y >= a - 0.5 / n && y <= b + 0.5 / n) { s += this.rows[i]; c++; } } return c ? s / c : 0.35; }
  update(dt: number, wanted: boolean) {
    this.t -= dt; if (!wanted || this.busy || this.t > 0) return; const p = this.ctx.pipeline as any, B: THREE.WebGLRenderTarget[] = p.bloom; const rt = B?.[Math.min(B.length - 2, 8)]; if (!rt || !this.ctx.realm) return; this.t = 0.34; this.busy = true;
    const w = rt.width, h = rt.height, n = w * h * 4; if (!this.buf || this.buf.length !== n) this.buf = new Uint16Array(n); const buf = this.buf, L = this.ctx.realm.look, ex = L.exposure;
    Promise.resolve((this.ctx.renderer as any).readRenderTargetPixelsAsync(rt, 0, 0, w, h, buf)).then(() => { const f = THREE.DataUtils.fromHalfFloat; const x0 = Math.floor(w * 0.18), x1 = Math.ceil(w * 0.82); this.rows = []; for (let y = 0; y < h; y++) { let s = 0; for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; const l = (f(buf[i]) * 0.2126 + f(buf[i + 1]) * 0.7152 + f(buf[i + 2]) * 0.0722) * ex; s += Math.pow(l / (l + 0.62), 0.55); } this.rows.push(s / (x1 - x0)); } }).catch(() => { this.t = 5; }).finally(() => { this.busy = false; });
  }
}
