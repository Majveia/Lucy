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
    /* down the nave in one long swing, so that it lies beside him and not behind him, between the fallen vaults, up the steps to the heart. It never leaves the floor */
    const main: Course = { ...P[0], points: V([[0, 0.6, -3], [-1.3, 0.6, -14], [-1.5, 0.6, -28], [1.2, 0.6, -42], [3.7, 0.6, -55], [2.2, 0.6, -66], [-2.0, 0.6, -77], [-3.0, 0.6, -92], [-0.2, 0.6, -110], [2.8, 0.6, -128], [3.0, 0.6, -144], [1.0, 0.6, -162], [0, 0.6, -176], [0, 0.9, -184], [0, 2.1, -193], [0, 3.0, -197]]), tail: 6 };
    return [main, ...P.slice(1)];
  }
  if (r.id === 'deep') {
    /* the road to the Eye begins under his feet: one groove from the place where he wakes to where the world has laid its own */
    const road = P[P.length - 1], a = r.spawn.position, b = road.points[0], d = b.clone().sub(a), L = Math.hypot(d.x, d.z), f = new THREE.Vector3(d.x / L, 0, d.z / L), n = Math.round(L / 110), pts: THREE.Vector3[] = []; let y = a.y; for (let i = 0; i < n; i++) { const t = 18 + (i / n) * (L - 18), w = 9 * Math.sin(t * 0.0125) * Math.min(1, t / 160) + 14 * Math.sin(t * 0.0047 + 1) * Math.min(1, t / 700), p = new THREE.Vector3(a.x + f.x * t - f.z * w, y + 40, a.z + f.z * t + f.x * w), g = r.ground(p); y = g ? g.y : y; p.y = y + 1; pts.push(p); }
    return [...P.slice(0, -1), { ...road, points: [...pts, ...road.points], count: road.count + Math.round(L / 60) }];
  }
  /* elsewhere the first path begins a little way off: the light comes to meet him where he wakes */
  const a = r.spawn.position, b = P[0].points[0], c = P[0].points[1] ?? b, L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 9 || L > 170 || r.id === 'between' || !r.ground(a)) return P;
  const f = new THREE.Vector3(-Math.sin(r.spawn.yaw), 0, -Math.cos(r.spawn.yaw)), t = c.clone().sub(b).setY(0).normalize(), n = Math.max(2, Math.round(L / 14)), pts: THREE.Vector3[] = []; for (let i = 0; i < n; i++) { const k = (i + 0.35) / n, h1 = k * k * (3 - 2 * k), h2 = k * (1 - k) * (1 - k) * L * 0.9, h3 = k * k * (k - 1) * L * 0.9, /* it swings out to both sides, so that he sees it beside himself and not only under his feet */ w = Math.min(4, L * 0.05) * Math.sin(k * Math.PI) * Math.sin(k * Math.PI * 2 * Math.max(1, Math.round(L / 120))), p = new THREE.Vector3(a.x + (b.x - a.x) * h1 + f.x * h2 + t.x * h3 - f.z * w, a.y + 2, a.z + (b.z - a.z) * h1 + f.z * h2 + t.z * h3 + f.x * w), g = r.ground(p); p.y = (g ? g.y : b.y) + 0.8; pts.push(p); }
  return [{ ...P[0], points: [...pts, ...P[0].points], count: P[0].count + Math.round(L / 8) }, ...P.slice(1)];
}
