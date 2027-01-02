import * as THREE from 'three';
import type { Realm } from '../core/types';
import { HULL_GLSL } from './board';

/**
 * What others throw must not lie on his deck. The sand that flies from the rails finds the ground in the depth buffer, and a blade that skims it at a hand's height was ground to it, so it was painted over board and boots.
 * Here every one of those shaders first asks whether the picture shows the blade at this pixel, up to the knee of what stands on it. (The path of light has a mask of its own in way.ts.)
 */
const KNOWN = ['dunes.wing', 'dunes.spray'];
export function shield(r: Realm, u: { lin: { value: any }; blade: { value: THREE.Matrix4 } }) {
  r.fx?.traverse(o => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (!m || !KNOWN.includes(m.name) || m.userData.shield) return; m.userData.shield = true; Object.assign(m.uniforms, { tShL: u.lin, uShB: u.blade });
    const own = /* glsl */ `uniform highp sampler2D tShL; uniform mat4 uShB; ${HULL_GLSL.replace(/b_half/g, 'sh_half')}
      bool sh_him(){ float z=texelFetch(tShL,ivec2(gl_FragCoord.xy),0).r; if(z>60.0) return false; vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz, b=(uShB*vec4(w,1.0)).xyz; float hz=sh_half(b.z); return b.y>-0.058&&b.y<0.62&&b.z>-1.15&&b.z<1.08&&abs(b.x)<hz+0.012+(b.y>0.03?0.16*smoothstep(0.75,0.6,abs(b.z)):0.0); }\n`;
    m.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, x => `${own}${x} if(sh_him()) discard;`); m.needsUpdate = true; });
}
