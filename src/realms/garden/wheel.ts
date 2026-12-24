import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { fxMaterial } from '../../core/scene-kit';
import { GARDEN, Shared, WHEEL } from './shared';

/**
 * The wheel: what the garden wakes to. Two rings and twelve petals of light that rise out of the earth around the tree.
 * It stands upright through the trunk and turns with the eye, so that from anywhere it is the same figure; its feet always
 * stand on the print it leaves in the meadow (`g_print`). It is the key light of the woken garden, not an ornament.
 */
export class Wheel {
  readonly mesh: THREE.Mesh; private n = new THREE.Vector2(Math.cos(1.3352), Math.sin(1.3352)); private fresh = true;
  constructor(ctx: Ctx, private G: Shared) {
    const w = WHEEL.r2 + 330, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-w, -70, 0, w, -70, 0, w, WHEEL.y + w, 0, -w, WHEEL.y + w, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.mesh = new THREE.Mesh(g, fxMaterial(ctx.U, { name: 'garden.wheel', uniforms: { ...G.u }, vertex: GARDEN + /* glsl */ `varying vec2 vQ; void main(){ vec2 n=uWheel.xy; vec3 p=vec3(-n.x*W_BACK+n.y*position.x,position.y,-n.y*W_BACK-n.x*position.x); vQ=vec2(position.x,position.y-W_C); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0); }`, fragment: GARDEN + /* glsl */ `varying vec2 vQ; void main(){ vec2 e=fwidth(vQ); gl_FragColor=vec4(g_wheelAt(vQ,max(max(e.x,e.y),1e-3)),0.0); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'wheel';
  }
  /** it faces the eye; close to the trunk, where "facing" means nothing, it keeps still */
  update(cam: THREE.Vector3, dt: number) {
    const v = this.G.u.uWheel.value as THREE.Vector4; this.mesh.visible = v.z > 0.001; const r = Math.hypot(cam.x, cam.z); if (r > 30) { const x = cam.x / r, z = cam.z / r, far = Math.min(1, Math.max(0, (r - 60) / 160)); const d = x * this.n.x + z * this.n.y; const k = this.fresh || dt <= 0 || (far > 0.99 && d < 0.6) ? 1 : 1 - Math.exp(-dt * 6 * far); this.n.x += (x - this.n.x) * k; this.n.y += (z - this.n.y) * k; const l = Math.hypot(this.n.x, this.n.y) || 1; this.n.x /= l; this.n.y /= l; } this.fresh = false; v.x = this.n.x; v.y = this.n.y;
  }
}
