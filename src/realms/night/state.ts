import * as THREE from 'three';

/** Everything a film can ask of the night. All of it is a pure function of time to the shaders. */
export interface NightState {
  /** seconds: wind, waves, twinkling and breath all read this clock */ clock: number;
  /** 0 = blind, 1 = eyes used to the dark */ adapt: number;
  /** 0..1 the front that lights the stars, horizon to zenith */ ignite: number;
  /** 0..1 her face lifts */ head: number; /** 0..1 she bows over the water */ bow: number; /** 0..1 her hand rises */ hand: number;
  /** 0 night .. 1 sunrise */ dawn: number; mist: number;
  /** reflectance of the water looking straight down */ glass: number;
  /** the light that moves; degrees, azimuth 0 = straight across the lake, positive = right */ wander: { az: number; alt: number; i: number };
  /** 0..1 while a meteor falls */ meteor: number;
  /** x, z, time of impact on the clock, strength */ drops: [number, number, number, number][];
  /** height of the falling drop, <0 = none */ fall: number; fallAt: THREE.Vector3;
  /** 0..1 the door over the water */ gate: number; /** the tongue of mud she came by is there */ mud: boolean;
  /** the arch of the galaxy: tilt of its axis below the horizon and radius in degrees, longitude at the crown, thickness */ arch: { tilt: number; r: number; l0: number; k: number };
  /** the dark centre on the horizon: radius in degrees, light of its ring, fire outside it, presence, mist inside it, height of its centre in degrees */ hole: { r: number; ring: number; fire: number; on: number; mist: number; alt: number; az: number };
  /** a bead of light running along the ring: angle from the top (rad), strength */ bead: { a: number; i: number };
  /** the sky turning about the centre: angle and length of the trails (rad), 0 points .. 1 trails */ turn: { a: number; trail: number; m: number };
  /** gain of the stars and of the galaxy */ points: number; band: number; /** how much the water moves */ breeze: number; /** 0..0.06 how far the wander star is drawn out on the water */ streak: number; /** the fallen light running outward on the water: centre, radius in metres, strength */ halo: { x: number; z: number; r: number; i: number }; /** a light with a rim: direction in degrees, radius in rad, strength */ lamp: { az: number; alt: number; r: number; i: number };
  /** her body turned about the vertical, her face turned further (degrees, positive = to her right), where the raised palm looks (0 = away from us, 90 = to her left) */ turned: number; look: number; palm: number;
  /** 1 = the arm stretched to the sky, 0 = the hand held up before her own face */ reach: number;
  /** 0..1 both hands come to rest on her breast */ hold: number; /** 0..1 the raised hand is held out beside her, open, to feel a light */ offer: number; /** how much of the sky her eyes give back */ shine: number;
  /** 0..1 the raised hand goes in front of the light; 0..1 it closes */ cover: number; fist: number;
  /** 0..1 the raised hand points: the first finger out, the others folded in */ point: number; /** where the pad of that finger lies (world); null = wherever the arm brings it */ tip: THREE.Vector3 | null; /** with `tip`: the way the hand runs and the way its palm looks (world) */ along: THREE.Vector3; pad: THREE.Vector3; /** where the elbow hangs (body) */ elbow: THREE.Vector3;
  /** where her eyes look off the axis of her face: degrees to her right, degrees up */ gaze: { x: number; y: number };
  /** the sky opens from behind her finger: centre and radius in degrees, what is left of it outside */ open: { az: number; alt: number; r: number; dark: number };
  /** breath in cold air: when it left her mouth (clock), how much of it */ puffs: [number, number][];
  /** a low light in thin mist, seen past whatever stands in its way: direction in degrees, strength, its radius (rad), how far off a thing no longer throws a shadow (m) */ shaft: { az: number; alt: number; i: number; r: number; z: number };
   /** where she stands */ at: THREE.Vector3;
  /** a small light among mist: place, strength; her hand throws its shadow */ /** 0..1 the heart of the lamp goes dark until only its rim is left */ core: number; beam: { p: THREE.Vector3; i: number }; /** a light the gap between her first two fingers must cover (world), null = none */ veil: THREE.Vector3 | null;
  /** the drop shines this much more than the night around it; how large she stands in it */ ballGain: number; ballHer: number; /** a thread of light along the far edge of the water */ glint: number;
  /** gain of the light that falls on the visitor */ visitor: number;
  /** a reflector for her close-ups: gain of the light on her */ fill: number; /** 0..1 her coat is wet from the lake: it lies, in locks */ wet: number;
  /** a light one can touch */ gem: { p: THREE.Vector3; i: number };
  /** the falling drop as a world of its own: centre, radius in metres (0 = none), how far it is stretched */ bead3: { p: THREE.Vector3; r: number; s: number };
}
export const freshState = (): NightState => ({ clock: 40, adapt: 1, ignite: 1, head: 0.35, bow: 0, hand: 0, dawn: 0, mist: 1, glass: 0.2, wander: { az: 15.5, alt: 37.5, i: 1 }, meteor: -1, drops: [], fall: -1, fallAt: new THREE.Vector3(), gate: 1, mud: true, arch: { tilt: 16, r: 49, l0: 24.15, k: 1 }, hole: { r: 12, ring: 0, fire: 0, on: 0, mist: 1, alt: 0, az: 0 }, bead: { a: 0, i: 0 }, turn: { a: 0, trail: 0, m: 0 }, points: 1, band: 1, breeze: 1, streak: 0.028, halo: { x: 0, z: 0, r: 1, i: 0 }, lamp: { az: 0, alt: 0, r: 0.1, i: 0 }, turned: 0, look: 0, palm: 8, reach: 1, cover: 0, fist: 0, point: 0, tip: null, along: new THREE.Vector3(0, 1, 0), pad: new THREE.Vector3(0, 0, -1), elbow: new THREE.Vector3(0.34, -1, 0.04), gaze: { x: 0, y: 0 }, open: { az: 0, alt: 0, r: 200, dark: 0.1 }, puffs: [], shaft: { az: 0, alt: 0, i: 0, r: 0.006, z: 3 }, at: new THREE.Vector3(), core: 0, veil: null, beam: { p: new THREE.Vector3(), i: 0 }, ballGain: 1, ballHer: 1, glint: 0, visitor: 1, hold: 0, offer: 0, shine: 0.5, fill: 1, wet: 0, gem: { p: new THREE.Vector3(), i: 0 }, bead3: { p: new THREE.Vector3(), r: 0, s: 0 } });
