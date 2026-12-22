import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { LIB, BRDF, depthGLSL } from './glsl';
import type { SharedUniforms } from './uniforms';
import type { Ctx } from './types';

/**
 * Building blocks every realm shares: sky domes, image based light, cascaded sun,
 * shadow lookups for volumetrics, planar mirrors and hand written materials.
 */

/** Fullscreen opaque background. `glsl` defines `vec3 sky(vec3 rd, vec2 uv)`; it is written into the G-buffer as sky. */
export function skyDome(U: SharedUniforms, glsl: string, uniforms: Record<string, { value: any }> = {}) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const m = new THREE.ShaderMaterial({
    name: 'sky', uniforms: { ...U, ...uniforms }, depthWrite: false, depthTest: true, blending: THREE.NoBlending,
    vertexShader: `#include <lucy_depth>\nvarying vec2 vUv2; void main(){ vUv2=position.xy*0.5+0.5; gl_Position=vec4(position.xy,LUCY_FAR_Z,1.0); }`,
    fragmentShader: `#include <lucy_lib>\n#include <lucy_gbuffer>\nvarying vec2 vUv2;\n${glsl}\nvoid main(){ vec2 uv=gl_FragCoord.xy/uRes; vec3 rd=l_rayDir(uv,uInvViewProj,uCam); lucySky(sky(rd,uv)); }`,
  });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 1e6; o.name = 'sky'; return o;
}

/** Prefiltered environment (IBL) from a GLSL radiance function `vec3 env(vec3 d)`, or from a scene. */
export class EnvBaker {
  private pmrem: THREE.PMREMGenerator; private scene = new THREE.Scene(); private mesh: THREE.Mesh; private rt: THREE.WebGLRenderTarget | null = null;
  constructor(private r: THREE.WebGLRenderer, U: SharedUniforms, glsl: string, uniforms: Record<string, { value: any }> = {}) {
    this.pmrem = new THREE.PMREMGenerator(r);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(5, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { ...U, ...uniforms }, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }', fragmentShader: `#include <lucy_lib>\nvarying vec3 vD;\n${glsl}\nvoid main(){ gl_FragColor=vec4(max(env(normalize(vD)),0.0),1.0); }` }));
    this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  /** returns the PMREM texture for `scene.environment` */
  bake(blur = 0): THREE.Texture { const ac = this.r.autoClear, tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; const n = this.pmrem.fromScene(this.scene, blur, 0.1, 100); this.r.autoClear = ac; this.r.toneMapping = tm; this.rt?.dispose(); this.rt = n; return n.texture; }
  dispose() { this.rt?.dispose(); this.pmrem.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
export function envFromScene(r: THREE.WebGLRenderer, scene: THREE.Scene, position: THREE.Vector3, near = 0.1, far = 2000, blur = 0) { const p = new THREE.PMREMGenerator(r); const ac = r.autoClear; const t = p.fromScene(scene, blur, near, far, { position } as any); r.autoClear = ac; p.dispose(); return t; }

/** Cascaded sun (2 cascades, blended, texel-stable). `reach` = shadow distance in metres. */
export function makeSun(ctx: Ctx, o: { color?: THREE.ColorRepresentation; intensity?: number; reach?: number; size?: number; bias?: number; normalBias?: number; radius?: number } = {}) {
  const s = new SunLight(o.color ?? 0xffffff, o.intensity ?? 3) as any; s.castShadow = true; const n = o.size ?? ctx.quality.shadow; s.shadow.mapSize.set(Math.min(n, 4096), Math.min(n, 4096)); s.shadow.camera.far = o.reach ?? 180; s.shadow.camera.near = 0.5; s.shadow.bias = o.bias ?? -0.0004; s.shadow.normalBias = o.normalBias ?? 0.04; s.shadow.radius = o.radius ?? 2.2; return s as THREE.Light & { shadow: any };
}
/** Lets volumetrics and FX sample the sun's cascades: spread `.uniforms`, paste `SUN_SHADOW_GLSL`, call l_sunShadow(worldPos). */
export function sunShadowUniforms(sun: any) { return { tSunSh: { get value() { return sun.shadow.map?.depthTexture ?? null; }, set value(_v) {} }, uSunShM: { get value() { return sun.shadow._matrices; }, set value(_v) {} }, uSunShC: { get value() { return sun.shadow._cascadeData; }, set value(_v) {} } }; }
export const SUN_SHADOW_GLSL = /* glsl */ `
uniform highp sampler2DShadow tSunSh; uniform mat4 uSunShM[2]; uniform vec4 uSunShC[2];
float l_sunShadow(vec3 w){ float z=-(uViewMat*vec4(w,1.0)).z; if(z<0.0||z>uSunShC[1].y) return 1.0; int c=z<uSunShC[0].y?0:1; vec4 p=(c==0?uSunShM[0]:uSunShM[1])*vec4(w,1.0); vec3 q=p.xyz/p.w; if(q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0) return 1.0; return textureLod(tSunSh,q,0.0); }
`;

/** three declares modelMatrix for vertex shaders only, but sets it for whichever stage uses it */
const own = (f: string) => (/\bmodelMatrix\b/.test(f) && !/uniform[^;]*\bmodelMatrix\b/.test(f) ? 'uniform mat4 modelMatrix;\n' : '') + f;
/** Hand written lit material writing the G-buffer. GLSL bodies get the LUCY library + BRDF. */
export function gbufferMaterial(U: SharedUniforms, o: { vertex: string; fragment: string; uniforms?: Record<string, { value: any }>; defines?: Record<string, any>; side?: THREE.Side; name?: string }) {
  return new THREE.ShaderMaterial({ name: o.name ?? 'gbuffer', uniforms: { ...U, ...(o.uniforms ?? {}) }, defines: o.defines ?? {}, side: o.side ?? THREE.FrontSide, blending: THREE.NoBlending, vertexShader: `#include <lucy_lib>\n${o.vertex}`, fragmentShader: `#include <lucy_lib>\n#include <lucy_brdf>\n#include <lucy_gbuffer>\n${own(o.fragment)}` });
}
/** Transparent/additive FX material for `realm.fx`. */
export function fxMaterial(U: SharedUniforms, o: { vertex: string; fragment: string; uniforms?: Record<string, { value: any }>; defines?: Record<string, any>; side?: THREE.Side; blend?: 'add' | 'alpha' | 'premul'; depthTest?: boolean; name?: string }) {
  const m = new THREE.ShaderMaterial({ name: o.name ?? 'fx', uniforms: { ...U, ...(o.uniforms ?? {}) }, defines: o.defines ?? {}, side: o.side ?? THREE.DoubleSide, transparent: true, depthWrite: false, depthTest: o.depthTest ?? true, vertexShader: `#include <lucy_lib>\n${o.vertex}`, fragmentShader: `#include <lucy_lib>\n#include <lucy_brdf>\n${own(o.fragment)}` });
  if (o.blend === 'alpha') m.blending = THREE.NormalBlending; else { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = o.blend === 'premul' ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; } return m;
}

/** True mirror of a horizontal plane. Call `render([scene])` at the end of `Realm.update`. Sample with
 *  `vec4 q = uMirrorM * vec4(worldPos, 1.0); vec3 r = textureLod(tMirror, q.xy/q.w + wobble, lod).rgb;` */
export class PlanarMirror {
  readonly texture: THREE.Texture; readonly matrix = new THREE.Matrix4(); private rt: THREE.WebGLRenderTarget; private cam = new THREE.PerspectiveCamera(); hide: THREE.Object3D[] = [];
  constructor(private ctx: Ctx, public y = 0, public scale = 0.5) { this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); this.texture = this.rt.texture; }
  /** uniforms: tMirror (mipmapped: use textureLod for roughness) and uMirrorM (world -> uvq) */
  get uniforms() { return { tMirror: { value: this.texture }, uMirrorM: { value: this.matrix } }; }
  render(scenes: THREE.Scene[]) {
    const { renderer: r, camera: c, U, pipeline } = this.ctx; const w = Math.max(8, Math.round(pipeline.w * this.scale)), h = Math.max(8, Math.round(pipeline.h * this.scale)); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h); c.updateMatrixWorld(); if (c.position.y <= this.y) return;
    const k = this.cam, N = new THREE.Vector3(0, 1, 0); k.near = c.near; k.far = c.far; const M = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1)); M.elements[13] = 2 * this.y;
    // reflected position and look direction, mirrored up: a proper (non-flipped) camera
    const p = c.position.clone(); p.y = 2 * this.y - p.y; const f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion).reflect(N), u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion).reflect(N); k.position.copy(p); k.up.copy(u); k.lookAt(p.clone().add(f)); k.updateMatrixWorld(); const pm = k.projectionMatrix.copy(c.projectionMatrix); pm.elements[8] *= -1; k.projectionMatrixInverse.copy(pm).invert(); const rev = (r.state as any).buffers.depth.getReversed(); (k as any)._reversedDepth = rev;
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(pm).multiply(k.matrixWorldInverse);
    // oblique near plane = the mirror itself
    const pl = new THREE.Plane(N, -(this.y - 0.02)).applyMatrix4(k.matrixWorldInverse); const C = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant); const e = pm.elements; const Q = new THREE.Vector4((Math.sign(C.x) + e[8]) / e[0], (Math.sign(C.y) + e[9]) / e[5], -1, 0);
    if (rev) { Q.w = 1 / c.far; const a = 1 / C.dot(Q); /* row3 = row4 - a*C with row4=(0,0,-1,0) */ e[2] = -a * C.x; e[6] = -a * C.y; e[10] = -1 - a * C.z; e[14] = -a * C.w; } else { Q.w = (1 + e[10]) / e[14]; C.multiplyScalar(2 / C.dot(Q)); e[2] = C.x; e[6] = C.y; e[10] = C.z + 1; e[14] = C.w; }
    const save = { cam: U.uCam.value.clone(), v: U.uViewMat.value.clone(), iv: U.uInvView.value.clone(), ip: U.uInvViewProj.value.clone(), vp: U.uViewProj.value.clone(), res: U.uRes.value.clone() }; U.uCam.value.copy(k.position); U.uViewMat.value.copy(k.matrixWorldInverse); U.uInvView.value.copy(k.matrixWorld); U.uViewProj.value.multiplyMatrices(pm, k.matrixWorldInverse); U.uRes.value.set(w, h); const pinv = new THREE.Matrix4().copy(k.projectionMatrixInverse); U.uInvViewProj.value.multiplyMatrices(k.matrixWorld, pinv);
    const vis = this.hide.map(o => o.visible); this.hide.forEach(o => (o.visible = false)); const su = r.shadowMap.autoUpdate; const ot = r.getRenderTarget(); r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); const near = k.projectionMatrixInverse; void near; for (const s of scenes) { const u0 = s.matrixWorldAutoUpdate; r.render(s, k); s.matrixWorldAutoUpdate = u0; } r.setRenderTarget(ot); r.shadowMap.autoUpdate = su; this.hide.forEach((o, i) => (o.visible = vis[i]));
    U.uCam.value.copy(save.cam); U.uViewMat.value.copy(save.v); U.uInvView.value.copy(save.iv); U.uInvViewProj.value.copy(save.ip); U.uViewProj.value.copy(save.vp); U.uRes.value.copy(save.res);
  }
  dispose() { this.rt.dispose(); }
}
export { LIB, BRDF, depthGLSL };
