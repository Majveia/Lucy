import * as THREE from 'three';

/** Uniform objects shared by reference across every material in the game. */
export function createSharedUniforms() {
  return {
    uTime: { value: 0 }, uDt: { value: 1 / 60 }, uFrame: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }, uOutRes: { value: new THREE.Vector2(1, 1) },
    uCam: { value: new THREE.Vector3() }, uCamNF: { value: new THREE.Vector4(0.1, 1000, 1, 1) },
    uViewProjJ: { value: new THREE.Matrix4() }, uViewProj: { value: new THREE.Matrix4() },
    uPrevViewProj: { value: new THREE.Matrix4() }, uInvViewProj: { value: new THREE.Matrix4() },
    uViewMat: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() },
    uPlayer: { value: new THREE.Vector3() }, uPlayerVel: { value: new THREE.Vector3() },
    uPulse: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, -1)) },
    uFlow: { value: 0 }, uAwaken: { value: 0 },
    /** light the rider carries: linear rgb * intensity, range in metres */
    uRiderLight: { value: new THREE.Vector4(1.0, 0.62, 0.30, 16).multiplyScalar(1) },
    /** xyz direction * speed (m/s), w gustiness 0..1. Realms set it; cloth, grass, sand and spray obey */
    uWind: { value: new THREE.Vector4(1.5, 0, 0.6, 0.4) },
    uBeat: { value: new THREE.Vector4() }, uSpectrum: { value: new THREE.Vector4() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
    tBlue: { value: null as THREE.Texture | null },
    tNoise2: { value: null as THREE.Texture | null },
    tNoise3: { value: null as THREE.Texture | null },
    tCurl: { value: null as THREE.Texture | null },
  };
}
export type SharedUniforms = ReturnType<typeof createSharedUniforms>;
