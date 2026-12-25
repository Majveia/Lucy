import * as THREE from 'three';
import type { RealmId } from '../../core/types';

/** The colours of the worlds behind the doors. The worlds themselves are pictures now: fx/window.ts. */
/** the light such a view throws on whatever stands around it (linear) */
export const GLOW: Record<RealmId, [number, number, number]> = { nave: [0.80, 0.18, 0.55], sea: [0.42, 0.50, 0.62], garden: [1.05, 0.72, 0.26], dunes: [1.15, 0.66, 0.30], deep: [0.95, 0.42, 0.16], night: [0.34, 0.28, 0.20], eye: [1.2, 0.95, 0.66], between: [1, 1, 1], test: [0.8, 0.8, 0.8] };
export const glowOf = (to: RealmId) => new THREE.Vector3(...(GLOW[to] ?? GLOW.test));
/** the light that floods the frame on the way, exactly as it is shown: deep and full, never pastel */
const FLOOD: Partial<Record<RealmId, [number, number, number]>> = { nave: [0.20, 0.022, 0.105], sea: [0.070, 0.155, 0.24], garden: [0.50, 0.27, 0.05], dunes: [0.52, 0.22, 0.05], deep: [0.27, 0.075, 0.014], night: [0.030, 0.026, 0.028], eye: [0.66, 0.50, 0.32] };
export const floodOf = (to: RealmId) => new THREE.Color(...(FLOOD[to] ?? [0.45, 0.34, 0.20]));
