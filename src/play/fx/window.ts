import * as THREE from 'three';
import type { Ctx, RealmId } from '../../core/types';
import { loadBytes } from '../../core/bytes';

/**
 * The other world as it really looks: light and distance seen from the place where the rider will arrive, baked by
 * tools/threads/bake.sh into public/threads/<world>.bin. The doors look into it with true parallax, the tunnel is woven out of it.
 * File: six floats (version, bytes of colour, bytes of depth, Z0, tangent of half the field of view, exposure), a webp (log2 light), a png (Z0/(Z0+z)).
 */
export interface Picture { t: { value: THREE.Texture }; z: { value: THREE.Texture }; /** Z0, tan(fov/2), 1 once it is there, metres of that world per radius of a door */ w: { value: THREE.Vector4 } }
const dot = (v: number) => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
const all = new Map<RealmId, Picture>(), HAVE: RealmId[] = ['deep', 'nave', 'sea', 'garden', 'dunes', 'night'];
/** uniforms of a picture; they fill themselves as soon as the file is there */
export function picture(ctx: Ctx, id: RealmId): Picture {
  const old = all.get(id); if (old) return old; const p: Picture = { t: { value: dot(0) }, z: { value: dot(20) }, w: { value: new THREE.Vector4(20, 1.19175, 0, id === 'deep' ? 2.6 : 1.7) } }; all.set(id, p); if (!HAVE.includes(id)) return p;
  void (async () => { const b = await loadBytes(`${ctx.base}threads/${id}.bin`), h = new Float32Array(b, 0, 6), n = h[1], small = ctx.quality.level < 1; const img = (from: number, len: number, type: string, size?: number) => createImageBitmap(new Blob([new Uint8Array(b, from, len)], { type }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...(size ? { resizeWidth: size, resizeHeight: size } : {}) });
    const [c, d] = await Promise.all([img(24, n, 'image/webp', small ? 512 : undefined), img(24 + n, h[2], 'image/png')]); const T = (i: ImageBitmap, mip: boolean) => { const t = new THREE.Texture(i as any); t.flipY = false; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; }; p.t.value = T(c, true); p.z.value = T(d, false); p.w.value.set(h[3], h[4], 1, p.w.value.w); })().catch(e => console.warn('picture', id, e));
  return p;
}
/** GLSL for one picture; `n` is a letter, so that a shader can hold two of them */
export const pictureUniforms = (p: Picture, n: string) => ({ ['tPic' + n]: p.t, ['tPicZ' + n]: p.z, ['uPic' + n]: p.w });
export const pictureGLSL = (n: string) => /* glsl */ `
uniform sampler2D tPic${n}, tPicZ${n}; uniform vec4 uPic${n};
vec3 pic${n}(vec2 uv, float lod){ return (exp2(textureLod(tPic${n},uv,lod).rgb*11.00070)-1.0)*0.03125; }
float picZ${n}(vec2 uv){ return uPic${n}.x*(1.0/max(textureLod(tPicZ${n},uv,0.0).r,0.0039)-1.0); }
vec2 picUV${n}(vec3 q){ vec2 e=q.xy/(max(-q.z,1e-3)*uPic${n}.y); return clamp(0.5+0.5*e,0.002,0.998); }
/* stands at o (metres, 0 is the eye of the picture) and looks along d (-z ahead) */
vec3 look${n}(vec3 o, vec3 d, float lod){ float iz=1.0/max(-d.z,0.12), t=picZ${n}(picUV${n}(d))*iz; for(int i=0;i<6;i++){ float z=picZ${n}(picUV${n}(o+d*t)); t=mix(t,max(z+o.z,0.05)*iz,0.85); } vec3 q=o+d*t; vec2 uv=picUV${n}(q); vec2 e=abs(uv-0.5)*2.0; return pic${n}(uv,lod)*uPic${n}.z*smoothstep(1.0,0.90,max(e.x,e.y)); }
`;
