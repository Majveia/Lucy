/**
 * THE NAVE · every dimension of the building.
 * Pure data and maths: shared by the runtime, the offline path tracer, the shaders and the collision.
 * Metres. The rider enters at the west (+Z) and looks down -Z towards the rose.
 */
export const BAY = 11;            // pier axis to pier axis
export const HW = 13;             // pier axis from the centre line
export const AX = 25;             // inner face of the aisle wall
export const ZW = 16.5;           // west wall, inner face
export const NB = 13;             // nave bays
export const ZX0 = ZW - NB * BAY; // -126.5 west crossing piers
export const XS = 2 * HW;         // crossing is square
export const ZX1 = ZX0 - XS;      // -152.5 east crossing piers
export const CB = 3;              // choir bays
export const ZC = ZX1 - CB * BAY; // -185.5 end of the choir
export const ZE = ZC - 18;        // -203.5 east wall, inner face (glass plane of the rose sits 0.9 m behind)
export const TB = 2;              // transept bays per arm
export const XT = HW + TB * BAY;  // 35 end walls of the transept

/** half thickness of the arcade wall */
export const WT = 1.2;
/** arcade */
export const ARC = { a: 3.9, spring: 15.2, rise: 7.1, impost: 13.9 };
/** triforium gallery */
export const TRI = { y0: 26, y1: 34.2, rail: 27.15, spring: 30.5, rise: 1.75, back: 2.3, n: 4 };
/** clerestory window: outer arch */
export const CLR = { a: 3.7, sill: 35.4, spring: 44.6, rise: 7.2, glass: 0.55 };
/** vault */
export const VLT = { spring: 41, crown: 61, boss: 61.7, wall: 57.6, sx: 11.45 };
/** aisle */
export const AIS = { spring: 14.6, crown: 21.6, boss: 21.9, pipeX: 19.4, pipeR: 5.6 };
export const AWN = { a: 2.55, sill: 6.0, spring: 12.4, rise: 4.9, glass: 0.75 };
/** the rose: the Eye */
export const ROSE = { y: 38.6, r: 12, z: ZE - 0.9 };
/** key light: a small golden sun standing exactly behind the rose as seen from the entrance */
export const SUN_A_ELEV = 0.176; // rad, 10.1 deg
export const sunA: [number, number, number] = [0, Math.sin(SUN_A_ELEV), -Math.cos(SUN_A_ELEV)];
/** cold star, high on the right and ahead: its shafts fall through the south windows to the left, towards the viewer */
const nb = (x: number, y: number, z: number): [number, number, number] => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
export const sunB = nb(0.50, 0.92, -0.40);

/** two-centred arch: radius for half span a and rise h */
export const archR = (a: number, h: number) => (h * h + a * a) / (2 * a);
/** intrados height above the springing at distance x from the axis (|x| <= a) */
export function archY(x: number, a: number, h: number) { const R = archR(a, h), d = Math.abs(x) + (R - a); return Math.sqrt(Math.max(R * R - d * d, 0)); }
/** inverse: half width at height y above springing */
export function archX(y: number, a: number, h: number) { const R = archR(a, h); return Math.sqrt(Math.max(R * R - y * y, 0)) - (R - a); }

/** z of every free-standing pier on one side */
export const pierZ: number[] = (() => { const o: number[] = []; for (let k = 0; k < NB; k++) o.push(ZW - k * BAY); for (let k = 1; k <= CB; k++) o.push(ZX1 - k * BAY); return o; })();
/** z of every bay centre on one side (nave then choir) */
export const bayZ: number[] = (() => { const o: number[] = []; for (let k = 0; k < NB; k++) o.push(ZW - (k + 0.5) * BAY); for (let k = 0; k < CB; k++) o.push(ZX1 - (k + 0.5) * BAY); return o; })();
/** corners of the crossing */
export const crossZ = [ZX0, ZX1];

/** materials */
export const MAT = { basalt: 0, obsidian: 1, gold: 2, floor: 3, glass: 4, lead: 5, pipe: 6, web: 7, tuff: 8, wax: 9, cloth: 10, dark: 11 } as const;
/** light sets, in shipping order */
export const SETS = ['day', 'candle', 'column', 'rib', 'rose'] as const;
