import type * as THREE from 'three';

/** Per-realm look. Everything is animatable; the pipeline reads it every frame. */
export interface Look {
  /** linear exposure multiplier applied before the film curve */
  exposure: number;
  /** 0 = manual only, 1 = full eye adaptation around `exposure` */
  autoExposure: number; autoMin: number; autoMax: number; autoKey: number;
  contrast: number; saturation: number;
  /** additive in shadows / power on mids / multiply on highlights, per channel. Lift must stay ~0 for true OLED black */
  lift: [number, number, number]; gamma: [number, number, number]; gain: [number, number, number];
  bloom: number; bloomScatter: number; bloomTint: [number, number, number];
  /** warm film halation around hot edges */
  halation: number;
  /** anamorphic streaks */
  streak: number; streakTint: [number, number, number];
  /** screen-space lens ghosts */
  flare: number;
  vignette: number; grain: number; aberration: number; sharpen: number; motionBlur: number;
  ao: number; aoRadius: number; gi: number; ssr: number;
  /** contact shadows towards uSunDir, 0..1 (default 0) and their length in metres (default 0.5) */
  contact?: number; contactLength?: number;
  dof: { amount: number; focus: number; range: number };
  letterbox: number;
  /** rgb + amount, applied after everything */
  fade: [number, number, number, number];
}
export const defaultLook = (o: Partial<Look> = {}): Look => ({
  exposure: 1, autoExposure: 0.0, autoMin: 0.4, autoMax: 2.5, autoKey: 0.18, contrast: 1.0, saturation: 1.08,
  lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1],
  bloom: 0.1, bloomScatter: 0.72, bloomTint: [1, 1, 1], halation: 0.25, streak: 0, streakTint: [0.5, 0.7, 1.0], flare: 0,
  vignette: 0.22, grain: 0.02, aberration: 0.35, sharpen: 0.35, motionBlur: 0.5,
  ao: 1, aoRadius: 1.6, gi: 1, ssr: 0, dof: { amount: 0, focus: 10, range: 10 }, letterbox: 0, fade: [0, 0, 0, 0], ...o,
});

/** Half-resolution raymarched medium. The engine supplies jitter, temporal accumulation and depth-aware upsampling. */
export interface VolumeSpec {
  /**
   * GLSL defining:
   *   void volume(vec3 ro, vec3 rd, float tMax, vec4 blue, vec2 uv, out vec3 L, out float T, out float dist)
   * L = in-scattered radiance, T = transmittance 0..1, dist = representative distance (for reprojection).
   * Shared uniforms, noise and depth helpers are already included. tMax is distance to the opaque surface (1e9 for sky).
   */
  glsl: string;
  uniforms?: Record<string, { value: any }>;
  /** resolution relative to the internal render size, default 0.5 */
  scale?: number;
  /** history weight, default 0.92 */
  temporal?: number;
  enabled?: () => boolean;
}

/**
 * Per-pixel aerial perspective/fog evaluated at full resolution in the lighting composite.
 *   vec3 aerial(vec3 color, vec3 wpos, vec3 ro, vec3 rd, float dist, bool sky)
 */
export interface AerialSpec { glsl: string; uniforms?: Record<string, { value: any }> }

export interface FrameInput {
  scene: THREE.Scene; fx: THREE.Scene | null; camera: THREE.PerspectiveCamera;
  volume: VolumeSpec | null; aerial: AerialSpec | null; look: Look; dt: number; cut: boolean;
}
