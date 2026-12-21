import * as THREE from 'three';
import type { PipelineQuality } from './pipeline';

export type Tier = 'mobile' | 'low' | 'medium' | 'high' | 'ultra';
export class Quality {
  tier: Tier; mobile: boolean;
  /** 0 mobile .. 4 ultra: multiply particle/instance counts with `density` */
  level: number; density: number; shadow: number; maxPixels: number; scale = 1; minScale: number; maxScale = 1; dynamic = true; target = 60;
  pipe: PipelineQuality;
  constructor(r: THREE.WebGLRenderer, params: URLSearchParams) {
    const ua = navigator.userAgent; const touch = matchMedia?.('(pointer: coarse)').matches ?? false;
    this.mobile = params.has('mobile') || (touch && /Android|iPhone|iPad|Mobile/i.test(ua)) || (touch && Math.min(screen.width, screen.height) < 820);
    const gl = r.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); const gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    let t: Tier = 'high';
    if (this.mobile) t = /Apple GPU|Adreno \(TM\) (7[3-9]|8)|Immortalis|Xclipse/i.test(gpu) ? 'low' : 'mobile';
    else if (/RTX (40[789]|50[789]|3090|3080)|RX (69|79|90)|M[2-9] (Max|Ultra)|M[1-9] Ultra/i.test(gpu)) t = 'ultra';
    else if (/RTX|RX (5[67]|6|7|9)|GTX 1080|GTX 16|Arc|Apple M|Radeon Pro/i.test(gpu)) t = 'high';
    else if (/GTX|RX|Radeon|Iris|Xe|GeForce/i.test(gpu)) t = 'medium';
    else if (/Intel|UHD|HD Graphics|SwiftShader|llvmpipe|Basic Render/i.test(gpu)) t = 'low';
    t = (params.get('q') as Tier) ?? t; this.tier = t;
    const i = this.level = ['mobile', 'low', 'medium', 'high', 'ultra'].indexOf(t);
    this.density = [0.3, 0.45, 0.7, 1, 1.4][i]; this.shadow = [1024, 1536, 2048, 3072, 4096][i];
    this.maxPixels = [1.6e6, 2.4e6, 3.7e6, 8.4e6, 8.4e6][i]; this.minScale = [0.5, 0.5, 0.5, 0.5, 0.58][i]; this.scale = [0.72, 0.7, 0.75, 0.8, 1][i];
    this.pipe = { ao: i >= 1, gi: i >= 2, aoSlices: [1, 1, 2, 2, 3][i], aoSteps: [4, 5, 6, 7, 8][i], ssr: i >= 3, volumeScale: [0.6, 0.7, 0.8, 1, 1][i], motionBlur: i >= 1, bloomMips: [5, 6, 7, 7, 8][i], taaSamples: [10, 12, 14, 16, 18][i] };
    if (params.has('scale')) { this.scale = +params.get('scale')!; this.dynamic = false; }
  }
  private acc = 0; private n = 0; private cool = 2; private over = 0;
  /** feed real frame time; returns true when the render scale should change */
  sample(ms: number): boolean {
    if (!this.dynamic || ms > 250) return false; this.acc += ms; this.n++; if (this.acc < 700) return false;
    const avg = this.acc / this.n; this.acc = 0; this.n = 0; if (this.cool > 0) { this.cool--; return false; }
    const goal = 1000 / this.target; const s = this.scale;
    if (avg > goal * 1.14) { this.over++; if (this.over >= 1) this.scale = Math.max(this.minScale, s * Math.max(0.8, Math.sqrt(goal / avg))); }
    else { this.over = 0; if (avg < goal * 0.72 && s < this.maxScale) this.scale = Math.min(this.maxScale, s * 1.07); }
    this.scale = Math.round(this.scale * 50) / 50; const ch = Math.abs(this.scale - s) > 0.015; if (ch) this.cool = 2; return ch;
  }
}
