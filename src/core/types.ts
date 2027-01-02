import * as THREE from 'three';
import type { SharedUniforms } from './uniforms';
import type { Pipeline } from './pipeline';
import type { Look, VolumeSpec, AerialSpec } from './post-types';
import { defaultLook } from './post-types';
import type { Emitter } from './events';
import type { Player } from '../play/player';
import type { CameraRig } from '../play/camera';
import type { Input } from '../play/input';
import type { Quality } from './quality';

export type RealmId = 'night' | 'deep' | 'nave' | 'sea' | 'garden' | 'dunes' | 'eye' | 'between' | 'test';
/** the four realms that carry a song */
export const SONGS = ['nave', 'sea', 'garden', 'dunes'] as const;
export type SongId = (typeof SONGS)[number];

export type GroundKind = 'water' | 'sand' | 'stone' | 'grass' | 'ice' | 'light';
export interface GroundHit { y: number; n: THREE.Vector3; kind: GroundKind }

export interface RealmPhysics {
  /** pull towards the ground while gliding, m/s^2. 0 = open space (free 6-dof flight) */
  gravity: number;
  /** comfortable speed and full-surge speed, m/s */
  cruise: number; surge: number;
  /** ride height of the board above ground */
  hover: number;
  /** soft play volume; beyond `radius` the current gently carries the rider home */
  center: THREE.Vector3; radius: number; ceiling: number;
  /** y of a water surface the rider may dive through (hold dive while riding it) */
  water?: number;
}

/** A named camera for the capture harness, blind comparisons and photo spots. */
export interface View {
  pos?: [number, number, number]; target?: [number, number, number]; fov?: number; roll?: number; focus?: number; dof?: number;
  /** realm seconds to simulate first */ t?: number; /** 0..1 awakening */ awaken?: number;
  /** put the rider somewhere (gameplay camera if pos is omitted) */ player?: { pos: [number, number, number]; yaw?: number; pitch?: number; speed?: number };
  /** hide the rider */ bare?: boolean;
}

/** A ribbon of collectable lights. Points are world positions of a Catmull-Rom spline. */
export interface SparkPath { points: THREE.Vector3[]; count: number; closed?: boolean; color?: THREE.ColorRepresentation }

/** A door. `open` (default always) can hide it until the realm has awakened: `open: () => this.awaken > 0.95`.
 *  `style: 'bare'` when the realm draws its own door and only wants the crossing logic. */
export interface Gate { to: RealmId; position: THREE.Vector3; normal: THREE.Vector3; radius: number; open?: () => boolean; style?: 'ring' | 'bare' }

/**
 * One world. Subclass it, build into `scene` (opaque, G-buffer lit) and `fx`
 * (transparent/additive, drawn after AO/GI/fog/volumetrics), tune `look`,
 * and drive everything from `update`.
 */
export abstract class Realm {
  abstract readonly id: RealmId;
  readonly scene = new THREE.Scene();
  readonly fx = new THREE.Scene();
  look: Look = defaultLook();
  volume: VolumeSpec | null = null;
  aerial: AerialSpec | null = null;
  physics: RealmPhysics = { gravity: 0, cruise: 42, surge: 170, hover: 0.7, center: new THREE.Vector3(), radius: 4000, ceiling: 1e9 };
  /** where the rider appears; yaw in radians (0 = looking down -Z), pitch positive = up */
  spawn = { position: new THREE.Vector3(0, 2, 0), yaw: 0, pitch: 0, speed: 0 };
  near = 0.15; far = 30000;
  paths: SparkPath[] = [];
  gates: Gate[] = [];
  /** cameras for the harness: name them after what they judge ("wide", "water", "heart", "macro"...) */
  views: Record<string, View> = {};
  /** the thing to reach; awakening starts when the rider comes within `radius` */
  heart: { position: THREE.Vector3; radius: number } | null = null;
  /** 0..1, animated by the story once the heart is touched; mirrored in U.uAwaken */
  awaken = 0;
  /** seconds the awakening choreography takes */
  awakenDuration = 14;
  constructor(public ctx: Ctx) {}
  /** create everything; may be slow, runs behind the transition */
  abstract build(): Promise<void>;
  enter(): void {}
  /** dt is game time (may be 0 while a still is accumulating). t = seconds since enter */
  abstract update(dt: number, t: number): void;
  exit(): void {}
  /** ground under a point, or null in open space */
  ground(_p: THREE.Vector3): GroundHit | null { return null; }
  /** push a sphere out of solid geometry. Return true and write the displacement into `push` */
  collide(_p: THREE.Vector3, _r: number, _push: THREE.Vector3): boolean { return false; }
  /** called with 0..1 while `awaken` animates, for one-off triggers */
  onAwaken(_k: number): void {}
  /** opening camera move when entering; return null for none */
  introShot(): CineShot | null { return null; }
  /** camera move that frames the awakening; return null to stay in gameplay */
  awakenShot(): CineShot | null { return null; }
  /** frees geometry, materials and every texture that is not shared; override (and call super) for render targets of your own */
  dispose(): void {
    const shared = new Set<any>(Object.values(this.ctx.U).map((u: any) => u.value)); const tex = (v: any) => { if (v?.isTexture && !shared.has(v)) v.dispose(); };
    const mat = (m: any) => { if (!m) return; for (const k in m) tex(m[k]); if (m.uniforms) for (const k in m.uniforms) tex(m.uniforms[k]?.value); m.dispose(); };
    const kill = (o: THREE.Object3D) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); (o as any).shadow?.dispose?.(); const mt = m.material as any; if (Array.isArray(mt)) mt.forEach(mat); else mat(mt); };
    this.scene.traverse(kill); this.fx.traverse(kill); tex(this.scene.environment); tex(this.scene.background); for (const s of [this.volume, this.aerial]) if (s?.uniforms) for (const k in s.uniforms) tex(s.uniforms[k]?.value);
  }
}

/** The Between: the tunnel of light that carries the rider while the next world is being built. */
export interface TransitRealm extends Realm {
  /** called before every entry: where from, where to, in which colour */
  route(from: RealmId | null, to: RealmId, color: THREE.Color): void;
  /** 0..1, written by the engine: how far the destination is prepared (1 = it may open) */
  ready: number;
  /** true once the ride has lasted long enough, `ready` is 1 and the light at the end fills the view */
  readonly done: boolean;
  /** colour that floods the frame at the exit */
  readonly exitColor: THREE.Color;
}

export interface CineState { pos: THREE.Vector3; target: THREE.Vector3; fov: number; roll: number; focus?: number; dof?: number }
/** A camera move. `eval` writes the state for time t (seconds since the shot began). */
export interface CineShot { duration: number; blendIn?: number; blendOut?: number; letterbox?: number; /** player may steer during the shot */ playable?: boolean; eval(t: number, s: CineState): void }

export type SfxName =
  | 'pulse' | 'spark' | 'surge' | 'surgeEnd' | 'land' | 'jump' | 'roll' | 'gate' | 'gateLoop' | 'heart' | 'awaken' | 'title' | 'plunge' | 'ripple'
  | 'whale' | 'whoosh' | 'impact' | 'shimmer' | 'ui' | 'photo' | 'thunder' | 'bell' | 'choirSwell' | 'riser' | 'subdrop';

export interface AudioAPI {
  /** must be called from a user gesture */
  unlock(): Promise<void>;
  readonly unlocked: boolean;
  setRealm(id: RealmId, crossfade?: number): void;
  /** called when a song has been awakened: its layer joins the score everywhere */
  awaken(id: SongId): void;
  play(name: SfxName, o?: { pos?: THREE.Vector3; gain?: number; rate?: number; note?: number }): void;
  /** plays a narration line with ducking; resolves when it ends */
  say(id: string): Promise<void>;
  stopVoice(): void;
  /** score cues used by the cinematics */
  cue(name: string, o?: any): void;
  setMaster(v: number): void; setMusic(v: number): void;
  /** analysis for visuals; also mirrored into U.uBeat / U.uSpectrum */
  readonly beat: THREE.Vector4; readonly spectrum: THREE.Vector4;
  update(dt: number): void;
}

export interface UIAPI {
  /** timed caption for a narration line */
  caption(id: string): void; clearCaption(): void;
  /** one quiet line of help; auto fades */
  hint(text: string, seconds?: number): void;
  /** big realm name */
  chapter(title: string, sub?: string): void;
  setVisible(v: boolean): void;
  update(dt: number): void;
}

export interface StoryAPI {
  /** narration + caption, once per session unless `again` */
  say(id: string, again?: boolean): Promise<void>;
  readonly awakened: Set<SongId>;
  awakenRealm(): void;
  /** true while a cinematic owns the camera or input */
  readonly busy: boolean;
  start(): Promise<void>;
  onRealmReady(r: Realm): void;
  update(dt: number): void;
}

/** Visual body of the player. */
export interface RiderAPI {
  /** length of the wake, 0 none .. 1 full; eased by the rider */
  wake?: number;
  readonly object: THREE.Object3D; readonly fx: THREE.Object3D;
  init(): Promise<void>;
  /** the realm changed: adapt lights, reset cloth and trails */
  attach(r: Realm): void;
  teleport(): void;
  update(dt: number): void;
  setVisible(v: boolean): void;
}

export interface Ctx {
  renderer: THREE.WebGLRenderer; pipeline: Pipeline; U: SharedUniforms; quality: Quality;
  camera: THREE.PerspectiveCamera; rig: CameraRig; player: Player; input: Input;
  audio: AudioAPI; ui: UIAPI; story: StoryAPI; rider: RiderAPI; events: Emitter;
  realm: Realm | null;
  /** seconds since boot (game time) */
  time: number; timeScale: number;
  /** public asset base url, ends with a slash */
  base: string;
  /** deterministic capture mode: no RAF, no autoplay */
  shot: boolean;
  params: URLSearchParams;
  /** fly to another realm through the light */
  travel(id: RealmId, o?: { silent?: boolean; color?: THREE.ColorRepresentation }): Promise<void>;
  /** build a realm in the background so that `travel` is seamless */
  preload(id: RealmId): Promise<void>;
  /** freeze time for a few milliseconds */
  hitStop(ms: number): void;
  /** yield to the browser inside long builds: `await ctx.breathe()` every ~8 ms of work */
  breathe(): Promise<void>;
}
