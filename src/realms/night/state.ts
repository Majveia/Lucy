import * as THREE from 'three';

/** Everything a film can ask of the night. All of it is a pure function of time to the shaders. */
export interface NightState {
  /** seconds: wind, waves, twinkling and breath all read this clock */ clock: number;
  /** 0 = blind, 1 = eyes used to the dark */ adapt: number;
  /** 0..1 the front that lights the stars, horizon to zenith */ ignite: number;
  /** 0..1 her face lifts */ head: number; /** 0..1 her hand rises */ hand: number;
  /** 0 night .. 1 sunrise */ dawn: number; mist: number;
  /** reflectance of the water looking straight down */ glass: number;
  /** the light that moves; degrees, azimuth 0 = straight across the lake, positive = right */ wander: { az: number; alt: number; i: number };
  /** 0..1 while a meteor falls */ meteor: number;
  /** x, z, time of impact on the clock, strength */ drops: [number, number, number, number][];
  /** height of the falling drop, <0 = none */ fall: number; fallAt: THREE.Vector3;
  /** 0..1 the door over the water */ gate: number;
}
export const freshState = (): NightState => ({ clock: 40, adapt: 1, ignite: 1, head: 0.35, hand: 0, dawn: 0, mist: 1, glass: 0.2, wander: { az: 15.5, alt: 37.5, i: 1 }, meteor: -1, drops: [], fall: -1, fallAt: new THREE.Vector3(), gate: 1 });
