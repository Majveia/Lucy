import * as THREE from 'three';
import type { Ctx, RealmId } from '../../core/types';

/**
 * The matter doors and tunnel are made of. tools/threads/matter.py bakes it into public/threads/doors:
 * matter.webp (nine grey tiles, see TILE) and windows.webp (eight windows of the Nave); the rose is the Nave's own.
 * Everything loads by itself the first time it is asked for and is black (or flat) until then.
 */
export const TILE = { water: 0, foam: 1, fall: 2, net: 3, sand: 4, stone: 5, bark: 6, ice: 7, leaf: 8 } as const;
type Slot = { value: THREE.Texture };
const flat = (v: number) => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
const S: Record<'tMat' | 'tWin' | 'tRose', Slot> = { tMat: { value: flat(128) }, tWin: { value: flat(0) }, tRose: { value: flat(0) } }, asked = new Set<string>();
const FILE: Record<keyof typeof S, [string, number]> = { tMat: ['threads/doors/matter.webp', 0], tWin: ['threads/doors/windows.webp', 1536], tRose: ['nave/rose.webp', 1024] };

function load(ctx: Ctx, k: keyof typeof S) {
  if (asked.has(k)) return; asked.add(k); const [file, w] = FILE[k], small = ctx.quality.level < 1;
  void (async () => {
    const r = await fetch(ctx.base + file); if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); const blob = await r.blob(), o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    if (w && (small || k === 'tRose')) { o.resizeWidth = small ? w / 2 : w; o.resizeQuality = 'high'; }
    const b = await createImageBitmap(blob, o), t = new THREE.Texture(b as any); t.flipY = false; t.colorSpace = THREE.NoColorSpace; if (k === 'tMat') t.format = THREE.RedFormat; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = ctx.quality.level >= 2 ? 4 : 1; t.name = 'doors.' + k;
    t.onUpdate = () => { b.close(); t.onUpdate = null; }; /* on the card now: give its memory back */ t.needsUpdate = true; const old = S[k].value; S[k].value = t; old.dispose();
  })().catch(e => { asked.delete(k); console.warn('matter', k, e); });
}
/** uniforms of all matter; `worlds` says whose matter is needed now */
export function matter(ctx: Ctx, ...worlds: (RealmId | null)[]) { load(ctx, 'tMat'); if (worlds.includes('nave')) { load(ctx, 'tWin'); load(ctx, 'tRose'); } return S; }

export const MATTER_GLSL = /* glsl */ `
uniform sampler2D tMat;
/* tile k (see TILE): p in tiles, lod for 512 px a tile. 0..1 */
float mt(int k, vec2 p, float lod){ return textureLod(tMat,(vec2(float(k%3),float(k/3))*576.0+32.0+fract(p)*512.0)/1728.0,clamp(lod,0.0,4.6)).r; }
/* height and its slope (per tile), e = step in tiles */
vec3 mt3(int k, vec2 p, float lod, float e){ float h=mt(k,p,lod); return vec3(h,(mt(k,p+vec2(e,0.0),lod)-h)/e,(mt(k,p+vec2(0.0,e),lod)-h)/e); }
`;
