import * as THREE from 'three';
import type { Realm, SparkPath } from '../../core/types';

/** a path may end in a tail without notes: metres of light that nobody has to ride */
export interface Course extends SparkPath { tail?: number }
const V = (a: number[][]) => a.map(p => new THREE.Vector3(p[0], p[1], p[2]));

/**
 * The paths as they are ridden. Mostly the ones the world has laid; where a world lays its way through the air although
 * there is a floor that leads to the same place, the floor wins.
 */
export function course(r: Realm): Course[] {
  const P = r.paths as Course[]; if (!P.length) return P;
  if (r.id === 'nave') {
    /* down the middle of the nave, between the fallen vaults, over the steps to the heart; there the gold rises into the rose */
    const main: Course = { ...P[0], points: V([[0, 0.6, -3], [0.9, 0.6, -14], [2.1, 0.6, -30], [1.5, 0.6, -46], [-0.8, 0.6, -62], [-2.2, 0.6, -80], [-1.6, 0.6, -98], [0.7, 0.6, -116], [2.0, 0.6, -134], [1.2, 0.6, -152], [0.1, 0.6, -170], [0, 0.9, -184], [0, 2.1, -193], [0, 4.2, -198], [0, 10, -204], [0, 21, -209.5], [0, 34.5, -213]]), tail: 46 };
    return [main, ...P.slice(1)];
  }
  if (r.id === 'deep') {
    /* the road to the Eye begins under his feet: one groove from the place where he wakes to where the world has laid its own */
    const road = P[P.length - 1], a = r.spawn.position, b = road.points[0], d = b.clone().sub(a), L = Math.hypot(d.x, d.z), f = new THREE.Vector3(d.x / L, 0, d.z / L), n = Math.round(L / 110), pts: THREE.Vector3[] = []; let y = a.y; for (let i = 0; i < n; i++) { const t = 18 + (i / n) * (L - 18), w = 9 * Math.sin(t * 0.0125) * Math.min(1, t / 160) + 14 * Math.sin(t * 0.0047 + 1) * Math.min(1, t / 700), p = new THREE.Vector3(a.x + f.x * t - f.z * w, y + 40, a.z + f.z * t + f.x * w), g = r.ground(p); y = g ? g.y : y; p.y = y + 1; pts.push(p); }
    return [...P.slice(0, -1), { ...road, points: [...pts, ...road.points], count: road.count + Math.round(L / 60) }];
  }
  return P;
}
