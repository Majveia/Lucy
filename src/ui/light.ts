import * as THREE from 'three';
import type { Ctx } from '../core/types';

/**
 * How bright is the picture behind a line of text? Reads the smallest bloom level a few times per second through a
 * pixel buffer, so the GPU never has to wait, and says which ink will hold: warm white on night, near black on noon.
 */
export class Light {
  private w = 0; private h = 0; private L: Float32Array | null = null; private busy = false; private t = 0; private buf: Uint16Array | null = null;
  constructor(private ctx: Ctx) {}
  /** darkest and brightest relative luminance (15th and 85th percentile) inside a box, in fractions of the frame from the top left */
  range(x0: number, y0: number, x1: number, y1: number): [number, number] {
    const { L, w, h } = this; if (!L) return [0.02, 0.05]; const v: number[] = []; for (let y = 0; y < h; y++) { const fy = 1 - (y + 0.5) / h; if (fy < y0 - 0.5 / h || fy > y1 + 0.5 / h) continue; for (let x = 0; x < w; x++) { const fx = (x + 0.5) / w; if (fx >= x0 && fx <= x1) v.push(L[y * w + x]); } }
    if (!v.length) return [0.02, 0.05]; v.sort((a, b) => a - b); return [v[Math.floor((v.length - 1) * 0.15)], v[Math.ceil((v.length - 1) * 0.85)]];
  }
  /** > 1 when dark ink is easier to read there than light ink (ratio of the worst contrasts) */
  noon(x0: number, y0: number, x1: number, y1: number) { const [lo, hi] = this.range(x0, y0, x1, y1); return ((lo + 0.05) / 0.054) / (0.95 / (hi + 0.05)); }
  update(dt: number, wanted: boolean) {
    this.t -= dt; if (this.busy || this.t > (wanted ? 0 : -0.7)) return; const p = this.ctx.pipeline as any, B: THREE.WebGLRenderTarget[] = p.bloom; const rt = B?.[Math.min(B.length - 2, 8)]; if (!rt || !this.ctx.realm) return; this.t = 0.34; this.busy = true;
    const w = rt.width, h = rt.height, n = w * h * 4; if (!this.buf || this.buf.length !== n) this.buf = new Uint16Array(n); const buf = this.buf, S = this.ctx.realm.look, ex = S.exposure;
    Promise.resolve((this.ctx.renderer as any).readRenderTargetPixelsAsync(rt, 0, 0, w, h, buf)).then(() => { const f = THREE.DataUtils.fromHalfFloat, o = new Float32Array(w * h); for (let i = 0; i < w * h; i++) { const l = (f(buf[i * 4]) * 0.2126 + f(buf[i * 4 + 1]) * 0.7152 + f(buf[i * 4 + 2]) * 0.0722) * ex; o[i] = Math.min(1, l * (1 + l * 0.12) / (1 + l * 0.62)); } this.L = o; this.w = w; this.h = h; }).catch(() => { this.t = 5; }).finally(() => { this.busy = false; });
  }
}
