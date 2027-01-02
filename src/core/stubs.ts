import * as THREE from 'three';
import type { AudioAPI, Ctx, RiderAPI, StoryAPI, UIAPI } from './types';
import type { SharedUniforms } from './uniforms';

/** Silent stand-ins so that any part can be developed and captured without the others. */
export const stubAudio = (U: SharedUniforms): AudioAPI => { let t = 0; const beat = new THREE.Vector4(), spectrum = new THREE.Vector4(0.3, 0.25, 0.2, 0.15); void U; return { unlocked: false, async unlock() {}, setRealm() {}, awaken() {}, play() {}, say: () => Promise.resolve(), stopVoice() {}, cue() {}, setMaster() {}, setMusic() {}, beat, spectrum, update(dt) { t += dt; const b = (t * 92) / 60; const f = b % 1; beat.set(Math.exp(-f * 5), Math.exp(-((b + 1) % 2) * 6), (b / 4) % 1, f); } }; };
export const stubUI = (): UIAPI => ({ caption() {}, clearCaption() {}, hint() {}, chapter() {}, setVisible() {}, update() {} });
export const stubStory = (ctx: Ctx): StoryAPI => ({ async say() {}, awakened: new Set(), awakenRealm() { if (ctx.realm) ctx.realm.awaken = 1; }, busy: false, async start() {}, onRealmReady() {}, update() {} });
export const stubRider = (ctx: Ctx): RiderAPI => {
  const object = new THREE.Group(), fx = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: 0x15131a, roughness: 0.35, metalness: 0.6 }); const g = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb45a, emissiveIntensity: 5 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.05, 8, 20), m); body.position.y = 0.95; const board = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.5, 6, 18), m); board.rotation.x = Math.PI / 2; board.scale.set(1.3, 1, 0.22); const halo = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.012, 10, 72), g); halo.position.set(0, 1.55, 0.18); const lamp = new THREE.PointLight(0xffa860, 9, 16, 2); lamp.position.set(0, 1.1, 0); object.add(body, board, halo, lamp); object.traverse(o => { o.castShadow = o.receiveShadow = true; });
  return { object, fx, async init() {}, attach() {}, teleport() {}, setVisible(v) { object.visible = v; fx.visible = v; }, update() { object.position.copy(ctx.player.body); object.quaternion.copy(ctx.player.quat); object.updateMatrixWorld(); } };
};
