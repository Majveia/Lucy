import * as THREE from 'three';
import type { Gate, SparkPath } from '../../core/types';
import { clamp, lerp, smooth, TAU } from '../../core/math';

/**
 * A string from the place where the rider wakes up to a door: at first low over the ground like a road one is already on,
 * then it lifts off in one long bend, and the last stretch runs straight into the middle of the door.
 * `ground` gives the height of the land where there is land (undefined elsewhere).
 */
export function lead(at: THREE.Vector3, gate: Gate, ground: (x: number, z: number) => number | undefined, k = 0, apart = 45): SparkPath {
  const end = gate.position, n = gate.normal.clone().normalize(), flat = end.clone().sub(at).setY(0).normalize(), side = new THREE.Vector3(-flat.z, 0, flat.x), L = at.distanceTo(end), P: THREE.Vector3[] = [], N = Math.max(14, Math.round(L / 75)), s = k % 2 ? -1 : 1;
  const a = at.clone().addScaledVector(flat, 85).addScaledVector(side, s * 14), b = at.clone().addScaledVector(flat, L * 0.36).addScaledVector(side, s * L * 0.055), c = end.clone().addScaledVector(n, Math.max(gate.radius * 6, L * 0.30)), d = end.clone().addScaledVector(n, gate.radius * 0.8);
  for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t, q = a.clone().multiplyScalar(u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t); const free = smooth(0, 0.16, t) * (1 - smooth(0.70, 0.90, t)), w = t * TAU * 1.5 + k * 1.7; q.addScaledVector(side, Math.sin(w) * L * 0.020 * free); q.y += Math.cos(w * 0.8) * L * 0.010 * free;
    const g = ground(q.x, q.z); if (g !== undefined) { const road = g + 5 + 3 * Math.sin(t * 40 + k); q.y = Math.max(lerp(road, q.y, smooth(0.10, 0.34, t)), t < 0.75 ? g + 5 : -1e9); } P.push(q); }
  return { points: P, count: clamp(Math.round(L / apart), 12, 90), color: 0xffb35c };
}
