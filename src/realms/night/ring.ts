import * as THREE from 'three';
import type { CineState } from '../../core/types';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';

/**
 * ONE CIRCLE THAT NEVER MOVES. From the first star to the first flight one round thing stands in the picture, always in
 * the same place and always as large: the ring at the gate, the vault of the galaxy, her iris, her pupil, the drop, the
 * black sun, the corona behind her name, the sun, the shadow of the hole. Every lens of the film is composed for a wide
 * picture and aims at the centre of that circle; `frame` is the last thing that happens to it.
 */
export const RING = { /** centre, in shares of the picture, from the upper left */ x: 0.5, y: 0.486, /** diameter in shares of the height */ d: 0.583, /** in an upright picture: of the width */ wide: 0.8 } as const;
const D2R = Math.PI / 180, UP = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _r = new THREE.Vector3();
/** its radius in halves of the height of the picture */
export const span = (aspect: number) => Math.min(RING.d, RING.wide * aspect);
/** how large it is in the sky, in degrees, for a lens with this field */
export const inSky = (fov: number) => Math.atan(RING.d * Math.tan(fov * D2R / 2)) / D2R;
/** put what the lens aims at into the centre of the circle, and in an upright picture open the lens until the circle fits */
export function frame(c: CineState, aspect: number) {
  const t = Math.tan(c.fov * D2R / 2) * RING.d / span(aspect); c.fov = 2 * Math.atan(t) / D2R; const f = _f.subVectors(c.target, c.pos), d = f.length(); if (d < 1e-6) return; f.divideScalar(d); _r.crossVectors(f, UP).normalize(); f.applyAxisAngle(_r, -Math.atan((1 - 2 * RING.y) * t)); c.target.copy(c.pos).addScaledVector(f, d);
}

/** What the picture does with the circle: outside of it everything falls to true black; the ring of the gate; the one star before there is a sky */
export interface RingState { /** 0..1 how black it is outside, from where to where (radii) */ dark: number; from: number; to: number; /** 0..1 everything is black */ all: number; /** a drawn ring: radius (1 = the circle), light */ r: number; i: number; /** the star in the middle */ star: number }
export const freshRing = (): RingState => ({ dark: 0, from: 1.5, to: 3, all: 0, r: 1, i: 0, star: 0 });
export function makeRing(ctx: Ctx) {
  const A = { value: new THREE.Vector4() }, B = { value: new THREE.Vector4() }, C = { value: 1 };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxMaterial(ctx.U, { name: 'ring', blend: 'premul', depthTest: false, uniforms: { uRA: A, uRB: B, uRC: C }, vertex: 'void main(){ gl_Position=vec4(position.xy,0.0,1.0); }', fragment: /* glsl */ `uniform vec4 uRA,uRB; uniform float uRC; /* A: radius in halves of the height, dark, from, to; B: all black, radius of the drawn ring, its light, the star */
    void main(){ vec2 p=(gl_FragCoord.xy/uRes-vec2(${RING.x.toFixed(4)},${(1 - RING.y).toFixed(4)}))*vec2(uRes.x/uRes.y,1.0)*2.0; float q=length(p), r=q/uRA.x, px=2.0/uRes.y; float m=1.0-smoothstep(uRA.z,uRA.w,r); m=mix(1.0,m*m,uRA.y)*(1.0-uRB.x); vec3 c=vec3(0.0);
      if(uRB.z>0.0004){ float w=max(px*0.85,0.0030)/uRA.x, e=(r-uRB.y)/w, x=r-uRB.y; c+=vec3(1.0,0.90,0.74)*uRB.z*min(1.0,0.0030/px+0.35)*(exp(-e*e)+0.040*exp(-abs(x)*26.0)+0.010*exp(-abs(x)*6.0)); }
      if(uRB.w>0.0004){ float s=max(px,0.0026)*uRC*1.35; c+=uRB.w*(vec3(1.0,0.92,0.78)*3.2*exp(-0.5*q*q/(s*s))+vec3(1.0,0.72,0.38)*(0.16/(1.0+q*q/(s*s)*0.055)*exp(-q*16.0)+0.016*exp(-q*11.0))); }
      gl_FragColor=vec4(c,1.0-m); }` }));
  m.frustumCulled = false; m.name = 'ring'; m.renderOrder = 90;
  return { mesh: m, set(s: RingState, aspect: number) { A.value.set(span(aspect), s.dark, s.from, Math.max(s.to, s.from + 0.01)); B.value.set(s.all, s.r, s.i, s.star); C.value = 1 + 0.2 * s.star; m.visible = s.dark > 0.001 || s.all > 0.001 || s.i > 0.0004 || s.star > 0.0004; } };
}
