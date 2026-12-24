import { loadBytes } from '../../core/bytes';

export interface Sculpt { pos: Float32Array; nor: Float32Array; aux: Uint8Array; idx: Uint32Array }
/** reads the format written by tools/sea/forge.cpp; aux = occlusion, cavity, material, weight */
export async function loadSculpt(url: string, scale = 1): Promise<Sculpt> {
  const b = await loadBytes(url), d = new DataView(b), n = d.getUint32(0, true), m = d.getUint32(4, true), lo = [8, 12, 16].map(o => d.getFloat32(o, true)), hi = [20, 24, 28].map(o => d.getFloat32(o, true)); const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), aux = new Uint8Array(n * 4), u8 = new Uint8Array(b); let o = 32;
  for (let i = 0; i < n; i++, o += 12) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = (lo[k] + ((hi[k] - lo[k]) * d.getUint16(o + k * 2, true)) / 65535) * scale; let x = (u8[o + 6] / 255) * 2 - 1, y = (u8[o + 7] / 255) * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = Math.hypot(x, y, z) || 1; nor[i * 3] = x / l; nor[i * 3 + 1] = y / l; nor[i * 3 + 2] = z / l; for (let k = 0; k < 4; k++) aux[i * 4 + k] = u8[o + 8 + k]; }
  return { pos, nor, aux, idx: new Uint32Array(b.slice(o, o + m * 4)) };
}
