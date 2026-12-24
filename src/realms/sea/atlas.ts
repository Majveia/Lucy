import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Pass, makeRT } from '../../core/pass';

/** Skin and water, baked by tools/sea/atlas.py, tileable. tHide: mottling, scars, relief, colonies. tWater: foam lace, bubbles, caustic net, strands. */
export class Atlas {
  readonly uniforms: Record<string, { value: any }> = { tHide: { value: null }, tWater: { value: null } }; private rts: THREE.WebGLRenderTarget[] = [];
  async load(ctx: Ctx) {
    const L = new THREE.TextureLoader(), r = ctx.renderer; const p = new Pass(/* glsl */ `uniform sampler2D tI; layout(location=0) out vec4 o; void main(){ ivec2 q=ivec2(gl_FragCoord.xy); o=vec4(texelFetch(tI,q+ivec2(0,3072),0).r,texelFetch(tI,q+ivec2(0,2048),0).r,texelFetch(tI,q+ivec2(0,1024),0).r,texelFetch(tI,q,0).r); }`, { tI: { value: null } }, { name: 'sea.atlas' });
    for (const n of ['hide', 'water']) { const t = await L.loadAsync(ctx.base + `sea/${n}.webp`); t.format = THREE.RedFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.NoColorSpace; const rt = makeRT(1024, 1024, { type: THREE.UnsignedByteType, mips: true, wrap: THREE.RepeatWrapping, name: 'sea.' + n }); rt.texture.anisotropy = ctx.quality.level >= 2 ? 4 : 1; const old = r.getRenderTarget(); p.set('tI', t).render(r, rt); r.setRenderTarget(old); t.dispose(); this.rts.push(rt); this.uniforms[n === 'hide' ? 'tHide' : 'tWater'].value = rt.texture; } p.dispose();
  }
  dispose() { this.rts.forEach(r => r.dispose()); }
}
/** shared by whales and leviathan: biplanar skin lookup, relief from height, pleats, light under water */
export const HIDE_GLSL = /* glsl */ `
uniform sampler2D tHide,tWater;
vec4 hide(vec3 q, float top, float tile, vec2 o){ return mix(texture(tHide,q.zy/tile+o),texture(tHide,q.zx/tile+o.yx+0.37),top); }
/* relief from a height in metres, without extra fetches */
vec3 bump(vec3 n, vec3 w, float h, float k){ vec3 dx=dFdx(w), dy=dFdy(w); vec3 a=cross(dy,n), b=cross(n,dx); float d=dot(dx,a); vec3 g=sign(d)*(dFdx(h)*a+dFdy(h)*b); return normalize(abs(d)*n-k*g+1e-9*n); }
/* gradient on the surface of anything that varies smoothly over it */
vec3 sgrad(vec3 n, vec3 w, float h){ vec3 dx=dFdx(w), dy=dFdy(w); vec3 a=cross(dy,n), b=cross(n,dx); float d=dot(dx,a); return (dFdx(h)*a+dFdy(h)*b)*sign(d)/max(abs(d),1e-9); }
/* the real net of light, two layers: 0.4 in the cells, about 4 on the threads */
float caustic(vec3 w, vec3 L, float tile){ vec2 q=(w.xz-L.xz/L.y*w.y)/tile; float a=texture(tWater,q+uTime*vec2(0.0031,0.0017)).b, b=texture(tWater,q.yx*0.83+uTime*vec2(-0.0023,0.0029)+0.4).b; return 0.16+4.2*pow(a,2.7)*(0.30+1.5*b)+2.0*pow(min(a,b),1.9); }
/* light inside the sea at w for a surface n. Refraction lifts the low moon: the net falls almost from above and breaks over backs and shoulders */
vec3 deepLight(vec3 alb, vec3 n, vec3 V, vec3 w, float tile, float gloss, float ao){ float dep=max(-w.y,0.0); vec3 L=normalize(vec3(uMoonD.x*0.42,0.90,uMoonD.z*0.42)); float ca=caustic(w,L,tile), nl=max(dot(n,L)*0.90+0.10,0.0); vec3 key=uMoonE*vec3(0.30,0.86,1.0)*exp(-vec3(0.060,0.020,0.0125)*dep); float up=n.y*0.5+0.5; vec3 c=alb*key*nl*ca*6.2*mix(0.5,1.0,ao); c+=alb*ao*mix(vec3(0.013,0.078,0.128),vec3(0.055,0.300,0.400),pow(up,1.5))*exp(-dep*0.012)*uMoonE.g; vec3 h=normalize(L+V); c+=key*gloss*(pow(max(dot(n,h),0.0),30.0)*0.20+pow(max(dot(n,h),0.0),5.0)*0.036)*ca*step(0.0,dot(n,L)); return c; }
`;
