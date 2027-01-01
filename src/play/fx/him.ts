import * as THREE from 'three';
import { HULL_GLSL } from '../../rider/board';

/**
 * Where the picture shows him. What the song moves and what the path writes finds its ground in the depth buffer, and a deck that skims
 * the ground at a hand's height looks like ground there. So every such pixel is first asked in the space of his blade (rider/index.ts:
 * R.uBlade, the inverse of the board's matrix) and in the frame of the ground under him (contact.u.uInvC). The G-buffer has no mask of him.
 * Without a rider, or if he ever names these things differently, both tests are silent and the capsule of the caller remains.
 */
const I = new THREE.Matrix4();
export const himUniforms = (ctx: any) => { const b = () => ctx.rider?.R?.uBlade?.value as THREE.Matrix4 | undefined, g = () => ctx.rider?.contact?.u?.uInvC?.value as THREE.Matrix4 | undefined; return {
  uHimB: { get value() { return b() ?? I; }, set value(_v: any) {} }, uHimG: { get value() { return g() ?? I; }, set value(_v: any) {} }, uHimOn: { get value() { return b() && g() ? 1 : 0; }, set value(_v: any) {} } }; };
export const HIM = /* glsl */ `uniform mat4 uHimB,uHimG; uniform float uHimOn; ${HULL_GLSL.replace(/b_half/g, 'w_half')}
/* the board, what stands on it, his body above it */
bool w_deck(vec3 w){ if(uHimOn<0.5) return false; vec3 b=(uHimB*vec4(w,1.0)).xyz; if(b.y>-0.058&&b.y<0.62&&b.z>-1.15&&b.z<1.08&&abs(b.x)<w_half(b.z)+0.012+(b.y>0.03?0.16*smoothstep(0.75,0.6,abs(b.z)):0.0)) return true; return b.y>0.62+0.8*abs(b.x)&&b.y<2.8&&length(b.xz)<1.25; }
/* the cloth that flies behind him, seen from the ground under him */
bool w_cloth(vec3 w){ if(uHimOn<0.5) return false; vec3 g=(uHimG*vec4(w,1.0)).xyz; return g.y>0.20&&g.y<4.0&&length(g.xz-vec2(0.0,clamp(g.z,0.0,3.2)))<1.5; }
`;
