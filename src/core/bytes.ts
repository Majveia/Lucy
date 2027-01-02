/**
 * Binary assets (meshes, tables, volumes). Hosts that serve pages to the public often refuse unknown file types, so the
 * production build wraps every public/**\/*.bin and *.gz in a small JSON file (deflated, base64) and this reads either form.
 * Always load binaries through here: `const buf = await loadBytes(ctx.base + 'garden/tree.bin')`.
 */
export async function loadBytes(url: string): Promise<ArrayBuffer> {
  const packed = import.meta.env.PROD; const r = await fetch(packed ? url + '.json' : url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  let b = packed ? await inflate(fromBase64((await r.json()).d), 'deflate-raw') : await r.arrayBuffer();
  const h = new Uint8Array(b, 0, Math.min(2, b.byteLength)); if (h[0] === 0x1f && h[1] === 0x8b) b = await inflate(new Uint8Array(b), 'gzip'); return b;
}
/** 'deflate-raw' | 'deflate' | 'gzip' */
export const inflate = (b: Uint8Array | ArrayBuffer, format: string): Promise<ArrayBuffer> => new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream(format as CompressionFormat))).arrayBuffer();
function fromBase64(s: string): Uint8Array {
  const f = (Uint8Array as any).fromBase64; if (f) return f.call(Uint8Array, s); const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out;
}
