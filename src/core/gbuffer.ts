import * as THREE from 'three';
import { COMMON, SHARED_UNIFORMS, BRDF, TEXNOISE, PULSE, SDF, depthGLSL } from './glsl';
import type { SharedUniforms } from './uniforms';

/**
 * G-buffer layout (opaque pass, 3 colour attachments)
 *   0  RGBA16F  lit radiance rgb, a = ambient fraction (how much of it AO may darken)
 *   1  RGBA16F  world normal (octahedral xy), extra screen velocity (zw, uv units)
 *   2  RGBA8    albedo (sqrt encoded), a = roughness/metal packed
 *
 * Built-in three.js materials write all of it automatically once `installChunks`
 * has run. Hand written ShaderMaterials do
 *
 *     #include <lucy_gbuffer>
 *     void main(){ ... lucyOut(color, ambientFraction, normalW, albedo, rough, metal); }
 *
 * and sky/background shaders call lucySky(color).
 */
const GBUFFER_PARS = /* glsl */ `
#ifndef LUCY_GBUF
#define LUCY_GBUF
layout(location = 1) out highp vec4 gNrmVel;
layout(location = 2) out lowp vec4 gAlbRM;
vec2 lucyOctEnc(vec3 n){ n/=(abs(n.x)+abs(n.y)+abs(n.z)+1e-9); vec2 e=n.z>=0.0?n.xy:(1.0-abs(n.yx))*vec2(n.x>=0.0?1.0:-1.0,n.y>=0.0?1.0:-1.0); return e; }
/* nothing invalid may enter the frame: one NaN here would be smeared by every later pass and remembered for ever (comparisons with NaN are false) */
float lucyFin(float x){ return x>0.0 ? min(x,6.0e4) : 0.0; }
/* the sky may carry a negative number on purpose (a mirror's "nothing here"): only what is not a number is stopped */
float lucyNum(float x){ return x<6.0e4 ? (x>-6.0e4 ? x : 0.0) : (x>0.0 ? 6.0e4 : 0.0); }
vec3 lucySafe(vec3 c){ return vec3(lucyFin(c.x),lucyFin(c.y),lucyFin(c.z)); }
vec2 lucySafeN(vec2 e){ return vec2(abs(e.x)<=1.0?e.x:0.0,abs(e.y)<=1.0?e.y:0.0); }
float lucyPackRM(float r, float m){ return m>0.5 ? 0.502+clamp(r,0.0,1.0)*0.498 : clamp(r,0.0,1.0)*0.498; }
#ifdef LUCY_MOVING
uniform mat4 uMotion; /* current world -> previous world, rigid */
uniform highp mat4 uPrevViewProj_g;
vec2 lucyExtraVel(vec3 wp){ vec4 a=uPrevViewProj_g*vec4(wp,1.0); vec4 b=uPrevViewProj_g*(uMotion*vec4(wp,1.0)); return clamp((b.xy/b.w-a.xy/a.w)*0.5,-1.0,1.0); }
#endif
#endif
`;

const GBUFFER_CUSTOM = /* glsl */ `
#include <lucy_gbuffer_pars>
#ifndef LUCY_GBUF_FN
#define LUCY_GBUF_FN
/** color: final lit radiance. ambient: 0..1 share of it that is indirect light. */
void lucyOut(vec3 color, float ambient, vec3 nW, vec3 albedo, float rough, float metal){
  gl_FragColor=vec4(lucySafe(color), min(lucyFin(ambient),1.0)); gNrmVel=vec4(lucySafeN(lucyOctEnc(nW)),0.0,0.0); gAlbRM=vec4(sqrt(min(lucySafe(albedo),1.0)),lucyPackRM(lucyFin(rough),metal)); }
#ifdef LUCY_MOVING
void lucyOutMoving(vec3 color, float ambient, vec3 nW, vec3 albedo, float rough, float metal, vec3 worldPos){ lucyOut(color,ambient,nW,albedo,rough,metal); gNrmVel.zw=lucyExtraVel(worldPos); }
#endif
void lucySky(vec3 color){ gl_FragColor=vec4(lucyNum(color.x),lucyNum(color.y),lucyNum(color.z),0.0); gNrmVel=vec4(0.0); gAlbRM=vec4(0.0); }
#endif
`;

const OPAQUE_FRAGMENT = /* glsl */ `
#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
#if defined( OPAQUE )
  #if defined( STANDARD )
    float lucyAmb = clamp( dot( reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular, vec3(0.2126,0.7152,0.0722) ) / max( dot( outgoingLight, vec3(0.2126,0.7152,0.0722) ), 1e-4 ), 0.0, 1.0 );
    gl_FragColor = vec4( lucySafe( outgoingLight ), min( lucyFin( lucyAmb ), 1.0 ) );
    gNrmVel = vec4( lucySafeN( lucyOctEnc( inverseTransformDirection( normal, viewMatrix ) ) ), 0.0, 0.0 );
    #ifdef LUCY_MOVING
      gNrmVel.zw = lucyExtraVel( ( uInvView_g * vec4( -vViewPosition, 1.0 ) ).xyz );
    #endif
    gAlbRM = vec4( sqrt( min( lucySafe( diffuseColor.rgb ), 1.0 ) ), lucyPackRM( lucyFin( roughnessFactor ), metalnessFactor ) );
  #else
    gl_FragColor = vec4( lucySafe( outgoingLight ), 0.0 );
    gNrmVel = vec4( 0.0 ); gAlbRM = vec4( 0.0 );
  #endif
#else
  gl_FragColor = vec4( outgoingLight, diffuseColor.a );
#endif
`;

let installed = false;
/** Registers LUCY's shader chunks with three.js and teaches built-in materials to write the G-buffer. */
export function installChunks(U: SharedUniforms, reversed: boolean) {
  if (installed) return; installed = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.lucy_common = COMMON;
  C.lucy_shared = SHARED_UNIFORMS;
  C.lucy_depth = depthGLSL(reversed);
  C.lucy_brdf = BRDF;
  C.lucy_noise = TEXNOISE;
  C.lucy_pulse = PULSE;
  C.lucy_sdf = SDF;
  C.lucy_lib = COMMON + SHARED_UNIFORMS + TEXNOISE + PULSE + depthGLSL(reversed);
  C.lucy_gbuffer_pars = GBUFFER_PARS;
  C.lucy_gbuffer = GBUFFER_CUSTOM;
  C.clipping_planes_pars_fragment = `#include <lucy_gbuffer_pars>\n#ifdef LUCY_MOVING\nuniform highp mat4 uInvView_g;\n#endif\n` + C.clipping_planes_pars_fragment;
  C.opaque_fragment = OPAQUE_FRAGMENT;

  // every built-in material can see the uniforms LUCY_MOVING needs
  (THREE.Material.prototype as any).onBeforeCompile = function (shader: any) { bindMotion(this, shader, U); };
}

function bindMotion(mat: any, shader: any, U: SharedUniforms) {
  shader.uniforms.uPrevViewProj_g = U.uPrevViewProj;
  shader.uniforms.uInvView_g = U.uInvView;
  shader.uniforms.uMotion = mat.userData.uMotion ?? (mat.userData.uMotion = { value: new THREE.Matrix4() });
}

/** Marks a built-in or custom material as moving so TAA and motion blur track it.
 *  `motion.value` must hold prevWorldMatrix * inverse(worldMatrix) of the object's root, updated every frame. */
export function markMoving(mat: THREE.Material, motion: { value: THREE.Matrix4 }, U: SharedUniforms) {
  mat.defines = { ...(mat.defines ?? {}), LUCY_MOVING: '' };
  mat.userData.uMotion = motion;
  if ((mat as any).isShaderMaterial) {
    const u = (mat as THREE.ShaderMaterial).uniforms;
    u.uMotion = motion as any; u.uPrevViewProj_g = U.uPrevViewProj as any; u.uInvView_g = U.uInvView as any;
  }
  mat.needsUpdate = true;
  return mat;
}

/** Tracks a root Object3D and produces the rigid world delta for `markMoving`. */
export class MotionTracker {
  readonly motion = { value: new THREE.Matrix4() };
  private prev = new THREE.Matrix4(); private inv = new THREE.Matrix4(); private first = true;
  constructor(public root: THREE.Object3D) {}
  /** call once per frame after the root's world matrix is final */
  update() {
    this.root.updateWorldMatrix(true, false);
    if (this.first) { this.prev.copy(this.root.matrixWorld); this.first = false; }
    this.inv.copy(this.root.matrixWorld).invert();
    this.motion.value.copy(this.prev).multiply(this.inv);
    this.prev.copy(this.root.matrixWorld);
  }
  reset() { this.first = true; }
}

export interface SurfaceHooks {
  /** extra uniforms (shared ones are always bound) */
  uniforms?: Record<string, { value: any }>;
  defines?: Record<string, any>;
  /** GLSL before main() */
  vertexPars?: string; fragmentPars?: string;
  /** after <beginnormal_vertex>: may edit `objectNormal` (and objectTangent) */
  vertexNormal?: string;
  /** after <begin_vertex>: may edit `transformed` (object space) */
  vertexTransform?: string;
  /** after colour maps: edit diffuseColor.rgb */
  albedo?: string;
  /** edit roughnessFactor / metalnessFactor */
  roughMetal?: string;
  /** edit view space `normal` (use l_toView(worldNormal) to go from world) */
  normal?: string;
  /** edit totalEmissiveRadiance */
  emissive?: string;
  /** after direct lights: edit reflectedLight.* / irradiance (vec3) / radiance / iblIrradiance */
  indirect?: string;
  /** last chance: edit outgoingLight */
  output?: string;
  /** cache key when the GLSL text alone does not identify the variant */
  key?: string;
}

/**
 * Extends a built-in three.js material with GLSL snippets and gives every snippet
 * vWPos (world position), vWNrm (world geometric normal), all shared uniforms and the
 * LUCY noise/colour library.
 */
export function surface<T extends THREE.Material>(mat: T, U: SharedUniforms, h: SurfaceHooks): T {
  if (h.defines) mat.defines = { ...(mat.defines ?? {}), ...h.defines };
  mat.onBeforeCompile = (shader: any) => {
    bindMotion(mat, shader, U);
    for (const k in U) if (!(k in shader.uniforms)) shader.uniforms[k] = (U as any)[k];
    Object.assign(shader.uniforms, h.uniforms ?? {});
    const lib = '\n#include <lucy_lib>\n';
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${lib}varying vec3 vWPos; varying vec3 vWNrm;\n${h.vertexPars ?? ''}\nvoid main() {`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${h.vertexNormal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${h.vertexTransform ?? ''}`)
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        { vec4 lw = vec4( transformed, 1.0 ); vec3 ln = objectNormal;
        #ifdef USE_BATCHING
          lw = batchingMatrix * lw; ln = mat3( batchingMatrix ) * ln;
        #endif
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw; ln = mat3( instanceMatrix ) * ln;
        #endif
        vWPos = ( modelMatrix * lw ).xyz; vWNrm = normalize( mat3( modelMatrix ) * ln ); }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${lib}varying vec3 vWPos; varying vec3 vWNrm;\nvec3 l_toView(vec3 w){ return normalize( ( viewMatrix * vec4( w, 0.0 ) ).xyz ); }\nvec3 l_toWorld(vec3 v){ return normalize( ( vec4( v, 0.0 ) * viewMatrix ).xyz ); }\n${h.fragmentPars ?? ''}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${h.albedo ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${h.roughMetal ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${h.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${h.emissive ?? ''}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${h.indirect ?? ''}`)
      .replace('#include <opaque_fragment>', `${h.output ?? ''}\n#include <opaque_fragment>`);
  };
  const key = (h.key ?? '') + hash([h.vertexPars, h.vertexNormal, h.vertexTransform, h.fragmentPars, h.albedo, h.roughMetal, h.normal, h.emissive, h.indirect, h.output].join('|'));
  mat.customProgramCacheKey = () => key;
  return mat;
}
function hash(s: string) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0) + ':' + s.length; }
