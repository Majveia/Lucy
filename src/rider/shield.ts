import * as THREE from 'three';
import type { Realm } from '../core/types';
import { HULL_GLSL } from './board';

/**
 * What others paint on the ground must stop at his board. The path of light, the sand that flies from the rails: they find the ground in the depth buffer, and a deck that skims it at a hand's height
 * was ground to them, so they painted over blade and boots. Here every one of those shaders first asks whether the picture shows him at this pixel, measured in the space of the blade.
 * 1: also his body and the cloth, for light that lies on the ground. 0: only what stands on the deck up to the knee, so that sand may still fly before him.
 */
const KNOWN: Record<string, number> = { wayGround: 1, 'dunes.wing': 0, 'dunes.spray': 0 };
export function shield(r: Realm, u: { lin: { value: any }; blade: { value: THREE.Matrix4 }; ground: { value: THREE.Matrix4 } }) {
  r.fx?.traverse(o => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial; if (!m || !(m.name in KNOWN) || m.userData.shield) return; m.userData.shield = true; const all = KNOWN[m.name]; Object.assign(m.uniforms, { tShL: u.lin, uShB: u.blade, uShG: u.ground });
    /* the path has a mask of its own for him, a horizontal cut through the dune: its edge was a shard of light on every slope */ if (m.uniforms.uFoot) m.uniforms.uFoot.value = -1e3;
    const own = /* glsl */ `uniform highp sampler2D tShL; uniform mat4 uShB, uShG; ${HULL_GLSL.replace(/b_half/g, 'sh_half')}
      bool sh_him(){ float z=texelFetch(tShL,ivec2(gl_FragCoord.xy),0).r; if(z>60.0) return false; vec3 w=(uInvView*vec4(l_viewFromLin(gl_FragCoord.xy/uRes,z,uProjInv),1.0)).xyz, b=(uShB*vec4(w,1.0)).xyz; float hz=sh_half(b.z); if(b.y>-0.058&&b.y<0.62&&b.z>-1.15&&b.z<1.08&&abs(b.x)<hz+0.012+(b.y>0.03?0.16*smoothstep(0.75,0.6,abs(b.z)):0.0)) return true;
        ${all ? 'vec3 g=(uShG*vec4(w,1.0)).xyz; if(g.y>0.20&&length(g.xz-vec2(0.0,clamp(g.z,0.0,3.2)))<1.5) return true;' : ''} return false; }\n`;
    m.fragmentShader = m.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, x => `${own}${x} if(sh_him()) discard;`); m.needsUpdate = true; });
}
